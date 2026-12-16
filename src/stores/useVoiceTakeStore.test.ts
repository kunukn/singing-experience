// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import type { TakeAnalysis } from '@/components/song-analyser/analyzeTake'
import {
  deleteSavedTake,
  loadTake,
  saveTake,
} from '@/components/song-analyser/takePersistence'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import { DEFAULT_SAVE_RECORDINGS, useSettings } from '@/composables/useSettings'

import { useVoiceTakeStore } from './useVoiceTakeStore'

vi.mock('@/components/song-analyser/takePersistence', () => ({
  saveTake: vi.fn(),
  loadTake: vi.fn(),
  deleteSavedTake: vi.fn(),
}))

const createTake = (): Take => ({
  blob: new Blob(['take']),
  mimeType: 'audio/webm',
  recordedAt: new Date(),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
})
const analysis = { durationMs: 1000 } as TakeAnalysis

const { isSaveRecordingsEnabled } = useSettings()

/* Only the first spot has a saved take */
const saveInFirstSpot = (saved: Take) =>
  vi
    .mocked(loadTake)
    .mockImplementation(async (spot) => (spot === 0 ? saved : null))

/* The setting is a module-level ref every store watches, so each test's store
 * is disposed afterwards: a store left over from an earlier test must not
 * react to the switch and make a later test pass. */
beforeEach(() => {
  localStorage.clear()
  isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
})

afterEach(() => {
  useVoiceTakeStore().$dispose()
})

describe('useVoiceTakeStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(saveTake).mockReset().mockResolvedValue()
    vi.mocked(deleteSavedTake).mockReset().mockResolvedValue()
    vi.mocked(loadTake).mockReset().mockResolvedValue(null)
  })

  test('should drop the old analysis when a new take arrives', () => {
    const store = useVoiceTakeStore()

    store.setTake(createTake())
    store.setAnalysis(analysis)
    store.setTake(createTake())

    expect(store.analysis).toBeNull()
  })

  test('should save a new take, then drop it and its analysis on clear', () => {
    const store = useVoiceTakeStore()
    const take = createTake()

    store.setTake(take)
    store.setAnalysis(analysis)
    expect(saveTake).toHaveBeenCalledWith(0, take)

    store.clear()
    expect(deleteSavedTake).toHaveBeenCalledTimes(1)
    expect(store.take).toBeNull()
    expect(store.analysis).toBeNull()
  })

  test('should keep the take in memory when saving never finishes', () => {
    vi.mocked(saveTake).mockReturnValue(new Promise(() => {}))
    const store = useVoiceTakeStore()
    const take = createTake()

    store.setTake(take)

    expect(store.take).toBe(take)
  })

  test('should restore a saved take', async () => {
    const saved = createTake()
    saveInFirstSpot(saved)
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.take).toBe(saved)
  })

  test('should only restore once per page load', async () => {
    const store = useVoiceTakeStore()

    await store.restore()
    const loadCount = vi.mocked(loadTake).mock.calls.length
    await store.restore()

    expect(loadTake).toHaveBeenCalledTimes(loadCount)
  })

  test('should not let a slow restore overwrite a new take', async () => {
    let finishLoading: (take: Take) => void = () => {}
    vi.mocked(loadTake).mockImplementation((spot) =>
      spot === 0
        ? new Promise((resolve) => {
            finishLoading = resolve
          })
        : Promise.resolve(null),
    )
    const store = useVoiceTakeStore()
    const newTake = createTake()

    const restoring = store.restore()
    store.setTake(newTake)
    finishLoading(createTake())
    await restoring

    expect(store.take).toBe(newTake)
  })

  test('should not let a slow restore bring back a cleared take', async () => {
    let finishLoading: (take: Take) => void = () => {}
    vi.mocked(loadTake).mockImplementation((spot) =>
      spot === 0
        ? new Promise((resolve) => {
            finishLoading = resolve
          })
        : Promise.resolve(null),
    )
    const store = useVoiceTakeStore()

    const restoring = store.restore()
    store.clear()
    finishLoading(createTake())
    await restoring

    expect(store.take).toBeNull()
  })
})

describe('useVoiceTakeStore - spots', () => {
  const rated = (level: string) =>
    ({ durationMs: 1000, rating: { level } }) as TakeAnalysis

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(saveTake).mockReset().mockResolvedValue()
    vi.mocked(deleteSavedTake).mockReset().mockResolvedValue()
    vi.mocked(loadTake).mockReset().mockResolvedValue(null)
  })

  test('should keep each take with its own analysis', () => {
    const store = useVoiceTakeStore()
    store.setTake(createTake())
    store.setAnalysis(rated('leadSinger'))

    store.selectedSpot = 1
    store.setTake(createTake())
    expect(store.analysis).toBeNull()
    /* Too little singing to rate */
    store.setAnalysis({ durationMs: 500, rating: null } as TakeAnalysis)

    expect(store.spotLevels).toEqual(['leadSinger', null, null])
    store.selectedSpot = 0
    expect(store.analysis).toEqual(rated('leadSinger'))
  })

  test('should bring the old take back with its analysis when both are kept', () => {
    const store = useVoiceTakeStore()
    const oldTake = createTake()
    const newTake = createTake()
    store.setTake(oldTake)
    store.setAnalysis(rated('warmingUp'))
    store.setTake(newTake)
    store.setAnalysis(rated('pitchPerfect'))

    store.keepBoth()

    expect(store.take).toBe(newTake)
    expect(store.spotLevels).toEqual(['warmingUp', 'pitchPerfect', null])
    expect(saveTake).toHaveBeenCalledWith(1, newTake)
    expect(saveTake).toHaveBeenLastCalledWith(0, oldTake)
  })

  test('should restore the takes in every spot', async () => {
    const saved = [createTake(), createTake(), createTake()]
    vi.mocked(loadTake).mockImplementation(async (spot) => saved[spot])
    localStorage.setItem('syng.songAnalyserSpot', '2')
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.filledSpots).toEqual([true, true, true])
    expect(store.take).toBe(saved[2])
  })
})

describe('useVoiceTakeStore - Save recordings off', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(saveTake).mockReset().mockResolvedValue()
    vi.mocked(deleteSavedTake).mockReset().mockResolvedValue()
    vi.mocked(loadTake).mockReset().mockResolvedValue(null)
  })

  test('should keep a new take in memory only', () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceTakeStore()
    const take = createTake()

    store.setTake(take)

    expect(store.take).toBe(take)
    expect(saveTake).not.toHaveBeenCalled()
  })

  test('should not bring back a saved take', async () => {
    isSaveRecordingsEnabled.value = false
    vi.mocked(loadTake).mockResolvedValue(createTake())
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.take).toBeNull()
    expect(loadTake).not.toHaveBeenCalled()
  })

  test('should keep the take on screen when switched off', async () => {
    const store = useVoiceTakeStore()
    const take = createTake()
    store.setTake(take)

    isSaveRecordingsEnabled.value = false
    await nextTick()

    expect(store.take).toBe(take)
  })

  test('should save the take on screen when switched back on', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceTakeStore()
    const take = createTake()
    store.setTake(take)

    isSaveRecordingsEnabled.value = true
    await nextTick()

    expect(saveTake).toHaveBeenCalledExactlyOnceWith(0, take)
  })
})
