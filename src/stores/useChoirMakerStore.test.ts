// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import { SPEED_AS_SUNG } from '@/components/voice-effects/voiceEffects'
import { DEFAULT_MIX_ROOM } from '@/components/choir-maker/mixRoom'
import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
} from '@/components/choir-maker/tracks'
import {
  deleteSavedTrack,
  loadTrack,
  saveTrackSettings,
  saveTrackTake,
} from '@/components/choir-maker/tracksPersistence'
import { DEFAULT_SAVE_RECORDINGS, useSettings } from '@/composables/useSettings'

import { useChoirMakerStore } from './useChoirMakerStore'

vi.mock('@/components/choir-maker/tracksPersistence', () => ({
  saveTrackTake: vi.fn(),
  saveTrackSettings: vi.fn(),
  loadTrack: vi.fn(),
  deleteSavedTrack: vi.fn(),
}))

const BPM_KEY = 'syng.choirMakerBpm'

const createTake = (): Take => ({
  blob: new Blob(['take']),
  mimeType: 'audio/wav',
  recordedAt: new Date(),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
})
const createTrack = (): Track => ({
  ...DEFAULT_TRACK_SETTINGS,
  take: createTake(),
})

const { isSaveRecordingsEnabled } = useSettings()

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
  isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  vi.mocked(saveTrackTake).mockReset().mockResolvedValue()
  vi.mocked(saveTrackSettings).mockReset().mockResolvedValue()
  vi.mocked(deleteSavedTrack).mockReset().mockResolvedValue()
  vi.mocked(loadTrack).mockReset().mockResolvedValue(null)
})

/* The setting is a module-level ref every store watches: a store left over
 * from an earlier test must not react to it. */
afterEach(() => {
  useChoirMakerStore().$dispose()
  vi.useRealTimers()
})

describe('useChoirMakerStore', () => {
  test('should not tick through a take until the singer asks for it', () => {
    expect(useChoirMakerStore().shouldHearBeat).toBe(false)
  })

  test('should go back to no room when the saved one makes no sense', () => {
    localStorage.setItem('syng.choirMakerRoom', 'cathedral')
    localStorage.setItem('syng.choirMakerRoomAmount', '900')

    expect(useChoirMakerStore()).toMatchObject(DEFAULT_MIX_ROOM)
  })

  test('should go back to the speed sung when the saved one makes no sense', () => {
    localStorage.setItem('syng.choirMakerSpeed', '0')

    expect(useChoirMakerStore().speed).toBe(SPEED_AS_SUNG)
  })

  test('should put a take in its own slot, on and where it was sung', () => {
    const store = useChoirMakerStore()
    const take = createTake()
    const trim = { startMs: 200, endMs: 1400 }

    store.setTake(2, take, trim)

    expect(store.tracks.flatMap((track) => track?.take ?? [])).toEqual([take])
    expect(store.tracks[2]!.take).toBe(take)
    expect(store.tracks[2]).toMatchObject({ offsetMs: 0, isOn: true, trim })
    expect(saveTrackTake).toHaveBeenCalledWith(2, take)
  })

  test('should save settings once a slider settles, not the audio again', () => {
    const store = useChoirMakerStore()
    store.setTake(0, createTake(), null)
    vi.mocked(saveTrackTake).mockClear()
    vi.mocked(saveTrackSettings).mockClear()

    for (const volume of [0.9, 0.8, 0.7]) store.updateTrack(0, { volume })
    vi.advanceTimersByTime(1000)

    expect(store.tracks[0]!.volume).toBe(0.7)
    expect(saveTrackSettings).toHaveBeenCalledOnce()
    expect(saveTrackSettings).toHaveBeenCalledWith(0, store.tracks[0])
    expect(saveTrackTake).not.toHaveBeenCalled()
  })

  test('should copy a track with its settings, then leave each alone', () => {
    const store = useChoirMakerStore()
    store.setTake(0, createTake(), { startMs: 200, endMs: 1400 })
    store.updateTrack(0, { volume: 0.4, offsetMs: 120, transpose: 3 })
    const original = store.tracks[0]!

    store.copyTrack(0, 2)

    expect(store.tracks[2]).toEqual(original)
    expect(saveTrackTake).toHaveBeenCalledWith(2, original.take)
    expect(saveTrackSettings).toHaveBeenCalledWith(2, original)

    store.updateTrack(2, { transpose: -5 })
    expect(store.tracks[0]).toEqual(original)
  })

  test('should never copy over another track', async () => {
    const store = useChoirMakerStore()
    store.setTake(0, createTake(), null)
    store.setTake(1, createTake(), null)
    const other = store.tracks[1]

    store.copyTrack(0, 1)
    expect(store.tracks[1]).toBe(other)

    /* Nor one that is still coming in */
    const saved = createTrack()
    vi.mocked(loadTrack).mockImplementation(async (slot) =>
      slot === 2 ? saved : null,
    )
    const restored = store.restore()
    store.copyTrack(0, 2)
    await restored
    expect(store.tracks[2]).toEqual(saved)
  })

  test('should start a copied recording at 0:00, whatever was cut before it', () => {
    const store = useChoirMakerStore()
    const take = createTake()
    const trim = { startMs: 2000, endMs: 5000 }

    expect(store.addCopy(0, take, trim)).toBe(true)

    expect(store.tracks[0]).toMatchObject({ take, trim, offsetMs: -2000 })
    expect(saveTrackTake).toHaveBeenCalledWith(0, take)
  })

  test('should never put a copied recording over a track', async () => {
    const store = useChoirMakerStore()
    store.setTake(0, createTake(), null)
    const track = store.tracks[0]

    expect(store.addCopy(0, createTake(), null)).toBe(false)
    expect(store.tracks[0]).toBe(track)

    /* Nor one that is still coming in */
    const saved = createTrack()
    vi.mocked(loadTrack).mockImplementation(async (slot) =>
      slot === 1 ? saved : null,
    )
    const restored = store.restore()
    expect(store.addCopy(1, createTake(), null)).toBe(false)
    await restored
    expect(store.tracks[1]).toEqual(saved)
  })

  test('should delete the saved copy of a removed track', () => {
    const store = useChoirMakerStore()
    store.setTake(1, createTake(), null)

    store.removeTrack(1)

    expect(store.tracks[1]).toBeNull()
    expect(deleteSavedTrack).toHaveBeenCalledWith(1)
  })

  test('should not let a slow restore overwrite a new recording', async () => {
    const saved = [createTrack(), createTrack()]
    vi.mocked(loadTrack).mockImplementation(async (slot) => saved[slot] ?? null)
    const store = useChoirMakerStore()
    const take = createTake()

    const restored = store.restore()
    store.setTake(0, take, null)
    await restored

    expect(store.tracks[0]!.take).toBe(take)
    expect(store.tracks[1]).toEqual(saved[1])
  })

  test('should say when the saved tracks are all in place', async () => {
    const saved = [createTrack(), null, createTrack()]
    vi.mocked(loadTrack).mockImplementation(async (slot) => saved[slot] ?? null)
    const store = useChoirMakerStore()
    expect(store.isRestoring).toBe(false)

    const restored = store.restore()
    expect(store.isRestoring).toBe(true)
    await restored

    expect(store.isRestoring).toBe(false)
    expect(store.tracks.filter((track) => track !== null)).toHaveLength(2)
  })

  /* A track turning up later could land in the one being recorded */
  test('should give up on storage that hangs, for good', async () => {
    let answer = (_track: Track | null) => {}
    vi.mocked(loadTrack).mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    )
    const store = useChoirMakerStore()

    const restored = store.restore()
    /* Longer than any singer would wait */
    vi.advanceTimersByTime(60_000)
    expect(store.isRestoring).toBe(false)

    answer(createTrack())
    await restored
    expect(store.tracks.every((track) => track === null)).toBe(true)
  })

  test('should keep its tempo when another tab picks one', async () => {
    const store = useChoirMakerStore()
    store.bpm = 90
    await nextTick()
    store.setTake(0, createTake(), null)
    expect(saveTrackSettings).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ bpm: 90 }),
    )

    localStorage.setItem(BPM_KEY, '120')
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: BPM_KEY,
        newValue: '120',
        storageArea: localStorage,
      }),
    )
    await nextTick()

    expect(store.bpm).toBe(90)
  })

  test('should open saved tracks at the tempo they were recorded to', async () => {
    localStorage.setItem(BPM_KEY, '120')
    vi.mocked(loadTrack).mockImplementation(async (slot) =>
      slot === 1 ? { ...createTrack(), bpm: 90 } : null,
    )
    const store = useChoirMakerStore()

    await store.restore()

    expect(store.bpm).toBe(90)
  })

  test('should save nothing while Save recordings is off', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useChoirMakerStore()
    await store.restore()
    store.setTake(0, createTake(), null)
    store.updateTrack(0, { isOn: false })
    vi.advanceTimersByTime(1000)

    expect(loadTrack).not.toHaveBeenCalled()
    expect(saveTrackTake).not.toHaveBeenCalled()
    expect(saveTrackSettings).not.toHaveBeenCalled()

    isSaveRecordingsEnabled.value = true
    await nextTick()
    expect(saveTrackTake).toHaveBeenCalledOnce()
    expect(saveTrackSettings).toHaveBeenCalledOnce()
  })
})
