import { beforeEach, describe, expect, test, vi } from 'vitest'

import { del, delMany, get, set } from 'idb-keyval'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { OCTAVE, TRACK_KEY_LIMIT } from './trackKey'
import { DEFAULT_TRACK_SETTINGS, type Track, MAX_TRACKS } from './tracks'
import {
  deleteAllSavedTracks,
  deleteSavedTrack,
  loadTrack,
  saveTrackSettings,
  saveTrackTake,
} from './tracksPersistence'

const database = new Map<string, unknown>()

vi.mock('idb-keyval', () => ({
  createStore: vi.fn(() => 'store'),
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
  delMany: vi.fn(),
}))

let nextRecordedAtMs = Date.UTC(2026, 11, 14, 15, 30)

/* Every take is recorded at its own moment, as in the app */
const createTrack = (settings: Partial<Track> = {}): Track => ({
  ...DEFAULT_TRACK_SETTINGS,
  take: {
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' }),
    mimeType: 'audio/wav',
    recordedAt: new Date(nextRecordedAtMs++),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  } satisfies Take,
  ...settings,
})

async function save(slot: number, track: Track) {
  await saveTrackTake(slot, track.take)
  await saveTrackSettings(slot, track)
}

const changed = {
  offsetMs: -250,
  trim: { startMs: 300, endMs: 1400 },
  splits: [
    { takeMs: 600, shiftMs: -80 },
    { takeMs: 900, shiftMs: 40 },
  ],
  volume: 0.4,
  isOn: false,
  transpose: -5,
  isAutotuneOn: true,
}

beforeEach(() => {
  database.clear()
  vi.mocked(get).mockImplementation(
    async (key) => database.get(key as string) as never,
  )
  vi.mocked(set).mockImplementation(async (key, value) => {
    database.set(key as string, value)
  })
  vi.mocked(del).mockImplementation(async (key) => {
    database.delete(key as string)
  })
  vi.mocked(delMany).mockImplementation(async (keys) => {
    for (const key of keys) database.delete(key as string)
  })
})

describe('tracksPersistence', () => {
  test('should load every track with its own settings', async () => {
    const tracks = Array.from({ length: MAX_TRACKS }, (_, slot) =>
      createTrack({ ...changed, offsetMs: slot * 100 }),
    )
    for (const [slot, track] of tracks.entries()) await save(slot, track)

    for (const [slot, track] of tracks.entries()) {
      const { take, ...settings } = (await loadTrack(slot))!
      expect(settings).toEqual({ ...changed, offsetMs: slot * 100 })
      expect(take.recordedAt).toEqual(track.take.recordedAt)
    }
  })

  test('should keep the tempo a track was recorded to', async () => {
    await save(0, createTrack({ bpm: 90 }))
    /* Saved before tempos were, and one out of range */
    await save(1, createTrack(changed))
    await save(2, createTrack({ ...changed, bpm: 201 }))

    expect((await loadTrack(0))!.bpm).toBe(90)
    for (const slot of [1, 2]) {
      const track = (await loadTrack(slot))!
      expect(track.bpm).toBeUndefined()
      expect(track).toMatchObject(changed)
    }
  })

  test('should open a track saved before it could be split', async () => {
    const { splits: _, ...older } = createTrack(changed)
    await save(0, older as Track)

    expect(await loadTrack(0)).toMatchObject({ ...changed, splits: [] })
  })

  test('should open a track saved before its key could change', async () => {
    const { transpose: _, ...older } = createTrack(changed)
    await save(0, older as Track)

    expect(await loadTrack(0)).toMatchObject({ ...changed, transpose: 0 })
  })

  test('should open a track saved before it could be autotuned', async () => {
    const { isAutotuneOn: _, ...older } = createTrack(changed)
    await save(0, older as Track)

    expect(await loadTrack(0)).toMatchObject({
      ...changed,
      isAutotuneOn: false,
    })
  })

  test.each([-OCTAVE, -TRACK_KEY_LIMIT, TRACK_KEY_LIMIT, OCTAVE])(
    'should keep a key changed by %i semitones',
    async (transpose) => {
      await save(0, createTrack({ transpose }))

      expect((await loadTrack(0))!.transpose).toBe(transpose)
    },
  )

  test('should not use the settings of an earlier take', async () => {
    await save(0, createTrack(changed))
    await saveTrackTake(0, createTrack().take)

    expect(await loadTrack(0)).toMatchObject(DEFAULT_TRACK_SETTINGS)
  })

  test.each([
    { volume: 7 },
    { offsetMs: Number.NaN },
    { trim: { startMs: 900, endMs: 100 } },
    { isOn: 'yes' },
    /* Between the slider's end and the octave, then past it */
    { transpose: TRACK_KEY_LIMIT + 1 },
    { transpose: OCTAVE + 1 },
    { transpose: 1.5 },
    { transpose: '3' },
    { splits: 'none' },
    { splits: [null] },
    { splits: [{ takeMs: 600, shiftMs: Number.NaN }] },
    /* Out of order, then outside the trim */
    {
      splits: [
        { takeMs: 900, shiftMs: 0 },
        { takeMs: 600, shiftMs: 0 },
      ],
    },
    { splits: [{ takeMs: 200, shiftMs: 0 }] },
    { splits: [{ takeMs: 1500, shiftMs: 0 }] },
  ])('should open the take as recorded when settings hold %o', async (bad) => {
    const track = createTrack(changed)
    await save(0, { ...track, ...bad } as Track)

    expect(await loadTrack(0)).toMatchObject(DEFAULT_TRACK_SETTINGS)
  })

  test('should delete only the removed track', async () => {
    await save(0, createTrack())
    await save(3, createTrack())

    await deleteSavedTrack(0)

    expect(await loadTrack(0)).toBeNull()
    expect(await loadTrack(3)).not.toBeNull()
  })

  /* More tracks than takeStorage's other users have spots */
  test('should leave nothing behind when all are deleted', async () => {
    for (let slot = 0; slot < MAX_TRACKS; slot++) {
      await save(slot, createTrack(changed))
    }

    await deleteAllSavedTracks()

    expect([...database.keys()]).toEqual([])
  })
})
