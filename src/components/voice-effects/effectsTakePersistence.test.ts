import { beforeEach, describe, expect, test, vi } from 'vitest'

import { del, delMany, get, set } from 'idb-keyval'

import { MAX_TAKES } from '@/components/song-analyser/takeStorage'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import {
  deleteAllSavedEffectsTakes,
  deleteSavedEffectsTake,
  loadEffectsTake,
  saveEffectsTake,
  saveEffectsTrim,
} from './effectsTakePersistence'
import { MIN_TRIM_MS } from './voiceEffects'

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
const createTake = (overrides: Partial<Take> = {}): Take => ({
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }),
  mimeType: 'audio/webm',
  recordedAt: new Date(nextRecordedAtMs++),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
  ...overrides,
})

const trim = { startMs: 200, endMs: 1400 }

beforeEach(() => {
  database.clear()
  vi.mocked(get)
    .mockReset()
    .mockImplementation(async (key) => database.get(key as string) as never)
  vi.mocked(set)
    .mockReset()
    .mockImplementation(async (key, value) => {
      database.set(key as string, value)
    })
  vi.mocked(del)
    .mockReset()
    .mockImplementation(async (key) => {
      database.delete(key as string)
    })
  vi.mocked(delMany)
    .mockReset()
    .mockImplementation(async (keys) => {
      for (const key of keys) database.delete(key as string)
    })
})

describe('effectsTakePersistence', () => {
  test('should bring back a saved take, whole', async () => {
    const take = createTake({ source: 'uploaded' })

    await saveEffectsTake(0, take)
    const loaded = await loadEffectsTake(0)

    expect(loaded?.take.blob.size).toBe(3)
    expect(loaded?.take.mimeType).toBe('audio/webm')
    expect(loaded?.take.recordedAt).toEqual(take.recordedAt)
    expect(loaded?.take.source).toBe('uploaded')
    expect(loaded?.trim).toBeNull()
  })

  test('should bring back the trim handles with their take', async () => {
    const take = createTake()

    await saveEffectsTake(0, take)
    await saveEffectsTrim(0, take, trim)

    expect((await loadEffectsTake(0))?.trim).toEqual(trim)
  })

  test('should keep the raw take when trimmed, so the handles can open back out', async () => {
    const take = createTake()

    await saveEffectsTake(0, take)
    await saveEffectsTrim(0, take, trim)
    await saveEffectsTrim(0, take, null)
    const loaded = await loadEffectsTake(0)

    expect(loaded?.take.blob.size).toBe(3)
    expect(loaded?.trim).toBeNull()
  })

  test('should not lay an earlier take’s trim over a new take', async () => {
    const firstTake = createTake()
    const secondTake = createTake()

    await saveEffectsTake(0, firstTake)
    await saveEffectsTrim(0, firstTake, trim)
    await saveEffectsTake(0, secondTake)
    const loaded = await loadEffectsTake(0)

    expect(loaded?.take.recordedAt).toEqual(secondTake.recordedAt)
    expect(loaded?.trim).toBeNull()
  })

  /* Saved before there were several spots, under these very keys */
  test('should open a take saved by an older version in the first spot', async () => {
    const recordedAtMs = Date.UTC(2026, 11, 1)
    database.set('current', {
      bytes: new ArrayBuffer(3),
      mimeType: 'audio/wav',
      recordedAtMs,
      hasAutoGain: false,
      source: 'recorded',
    })
    database.set('trim', { ...trim, recordedAtMs })

    const loaded = await loadEffectsTake(0)

    expect(loaded?.take.recordedAt.getTime()).toBe(recordedAtMs)
    expect(loaded?.trim).toEqual(trim)
  })

  test('should keep each spot to itself, and leave the others when one is deleted', async () => {
    const takes = Array.from({ length: MAX_TAKES }, () => createTake())
    for (const [spot, take] of takes.entries()) {
      await saveEffectsTake(spot, take)
      await saveEffectsTrim(spot, take, { startMs: 0, endMs: 1000 + spot })
    }

    await deleteSavedEffectsTake(1)

    expect(await loadEffectsTake(1)).toBeNull()
    for (const spot of [0, 2]) {
      const loaded = await loadEffectsTake(spot)
      expect(loaded?.take.recordedAt).toEqual(takes[spot].recordedAt)
      expect(loaded?.trim).toEqual({ startMs: 0, endMs: 1000 + spot })
    }
  })

  test('should leave nothing behind when every take is deleted', async () => {
    for (let spot = 0; spot < MAX_TAKES; spot++) {
      const take = createTake()
      await saveEffectsTake(spot, take)
      await saveEffectsTrim(spot, take, trim)
    }

    await deleteAllSavedEffectsTakes()

    expect(database.size).toBe(0)
  })

  test('should return null when nothing is saved', async () => {
    expect(await loadEffectsTake(0)).toBeNull()
  })

  test('should forget a deleted take and its trim', async () => {
    const take = createTake()
    await saveEffectsTake(0, take)
    await saveEffectsTrim(0, take, trim)

    await deleteSavedEffectsTake(0)

    expect(await loadEffectsTake(0)).toBeNull()
    expect(database.size).toBe(0)
  })

  test('should not let a slow save undo a delete made right after it', async () => {
    const slowTake = createTake()
    vi.spyOn(slowTake.blob, 'arrayBuffer').mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(new ArrayBuffer(3)), 20),
        ),
    )

    const saving = saveEffectsTake(0, slowTake)
    await deleteSavedEffectsTake(0)
    await saving

    expect(await loadEffectsTake(0)).toBeNull()
  })

  test('should throw out a saved take it does not recognise, trim and all', async () => {
    const take = createTake()
    await saveEffectsTrim(0, take, trim)
    database.set('current', { bytes: 'not audio' })

    expect(await loadEffectsTake(0)).toBeNull()
    expect(database.size).toBe(0)
  })

  test.each([
    { name: 'not a window', saved: 'all of it' },
    { name: 'a start before the take', saved: { startMs: -100, endMs: 900 } },
    {
      name: 'a part shorter than the handles allow',
      saved: { startMs: 0, endMs: MIN_TRIM_MS - 1 },
    },
  ])(
    'should open the take whole when the saved trim is $name',
    async ({ saved }) => {
      const take = createTake()
      await saveEffectsTake(0, take)
      database.set(
        'trim',
        typeof saved === 'object'
          ? { ...saved, recordedAtMs: take.recordedAt.getTime() }
          : saved,
      )

      const loaded = await loadEffectsTake(0)

      expect(loaded?.take.blob.size).toBe(3)
      expect(loaded?.trim).toBeNull()
      expect(database.has('trim')).toBe(false)
    },
  )

  describe('when storage fails', () => {
    const failure = new DOMException('blocked', 'SecurityError')

    test('should not throw when saving fails', async () => {
      vi.mocked(set).mockRejectedValue(failure)
      const take = createTake()

      await expect(saveEffectsTake(0, take)).resolves.toBeUndefined()
      await expect(saveEffectsTrim(0, take, trim)).resolves.toBeUndefined()
    })

    test('should report no take when loading fails', async () => {
      vi.mocked(get).mockRejectedValue(failure)

      await expect(loadEffectsTake(0)).resolves.toBeNull()
    })

    test('should still open the take when only its trim cannot be read', async () => {
      const take = createTake()
      await saveEffectsTake(0, take)
      await saveEffectsTrim(0, take, trim)
      vi.mocked(get).mockImplementation(async (key) => {
        if (key === 'trim') throw failure

        return database.get(key as string) as never
      })

      const loaded = await loadEffectsTake(0)

      expect(loaded?.take.blob.size).toBe(3)
      expect(loaded?.trim).toBeNull()
    })

    test('should not throw when deleting fails', async () => {
      vi.mocked(delMany).mockRejectedValue(failure)

      await expect(deleteSavedEffectsTake(0)).resolves.toBeUndefined()
    })

    test('should keep working after an earlier failure', async () => {
      vi.mocked(set).mockRejectedValueOnce(failure)

      await saveEffectsTake(0, createTake())
      await saveEffectsTake(0, createTake())

      expect((await loadEffectsTake(0))?.take.blob.size).toBe(3)
    })
  })
})
