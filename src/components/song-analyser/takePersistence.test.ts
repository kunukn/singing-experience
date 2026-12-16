import { beforeEach, describe, expect, test, vi } from 'vitest'

import { delMany, get, set } from 'idb-keyval'

import { deleteSavedTake, loadTake, saveTake } from './takePersistence'
import type { Take } from './useVoiceRecorder'

const database = new Map<string, unknown>()

vi.mock('idb-keyval', () => ({
  createStore: vi.fn(() => 'store'),
  get: vi.fn(),
  set: vi.fn(),
  delMany: vi.fn(),
}))

const createTake = (overrides: Partial<Take> = {}): Take => ({
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }),
  mimeType: 'audio/webm',
  recordedAt: new Date(2026, 10, 4, 15, 30),
  stopReason: 'interrupted',
  hasAutoGain: false,
  source: 'recorded',
  ...overrides,
})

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
  vi.mocked(delMany)
    .mockReset()
    .mockImplementation(async (keys) => {
      for (const key of keys) database.delete(key as string)
    })
})

describe('takePersistence', () => {
  test('should bring back a saved take', async () => {
    const take = createTake()

    await saveTake(0, take)
    const loaded = await loadTake(0)

    expect(loaded?.mimeType).toBe('audio/webm')
    expect(loaded?.recordedAt).toEqual(take.recordedAt)
    expect(loaded?.blob.size).toBe(3)
    expect(loaded?.blob.type).toBe('audio/webm')
  })

  test('should not repeat why the take stopped when it is reopened', async () => {
    await saveTake(0, createTake({ stopReason: 'interrupted' }))

    expect((await loadTake(0))?.stopReason).toBe('user')
  })

  test('should remember that a take was uploaded', async () => {
    await saveTake(0, createTake({ source: 'uploaded' }))

    expect((await loadTake(0))?.source).toBe('uploaded')
  })

  test('should treat a take saved before uploads existed as recorded', async () => {
    database.set('current', {
      bytes: new ArrayBuffer(3),
      mimeType: 'audio/webm',
      recordedAtMs: 0,
      hasAutoGain: false,
    })

    expect((await loadTake(0))?.source).toBe('recorded')
  })

  test('should return null when nothing is saved', async () => {
    expect(await loadTake(0)).toBeNull()
  })

  test('should forget a deleted take', async () => {
    await saveTake(0, createTake())
    await deleteSavedTake(0)

    expect(await loadTake(0)).toBeNull()
  })

  test('should not let a slow save undo a delete made right after it', async () => {
    const slowTake = createTake()
    vi.spyOn(slowTake.blob, 'arrayBuffer').mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(new ArrayBuffer(3)), 20),
        ),
    )

    const saving = saveTake(0, slowTake)
    await deleteSavedTake(0)
    await saving

    expect(await loadTake(0)).toBeNull()
  })

  test('should throw out a saved record it does not recognise', async () => {
    database.set('current', { bytes: 'not audio' })

    expect(await loadTake(0)).toBeNull()
    expect(database.has('current')).toBe(false)
  })

  describe('when storage fails', () => {
    const failure = new DOMException('blocked', 'SecurityError')

    test('should not throw when saving fails', async () => {
      vi.mocked(set).mockRejectedValue(failure)

      await expect(saveTake(0, createTake())).resolves.toBeUndefined()
    })

    test('should report no take when loading fails', async () => {
      vi.mocked(get).mockRejectedValue(failure)

      await expect(loadTake(0)).resolves.toBeNull()
    })

    test('should not throw when deleting fails', async () => {
      vi.mocked(delMany).mockRejectedValue(failure)

      await expect(deleteSavedTake(0)).resolves.toBeUndefined()
    })

    test('should handle a browser whose storage calls throw straight away', async () => {
      vi.mocked(set).mockImplementation(() => {
        throw new ReferenceError('indexedDB is not defined')
      })
      vi.mocked(get).mockImplementation(() => {
        throw new ReferenceError('indexedDB is not defined')
      })

      await expect(saveTake(0, createTake())).resolves.toBeUndefined()
      await expect(loadTake(0)).resolves.toBeNull()
    })

    test('should keep working after an earlier failure', async () => {
      vi.mocked(set).mockRejectedValueOnce(failure)

      await saveTake(0, createTake())
      await saveTake(0, createTake())

      expect((await loadTake(0))?.blob.size).toBe(3)
    })

    test('should keep the take when the browser refuses to persist', async () => {
      const persist = vi.fn(() => Promise.reject(failure))
      vi.stubGlobal('navigator', { storage: { persist } })
      /* The browser is asked once per page load, and an earlier test's save
       * has already asked: only a fresh copy of the module asks again. */
      vi.resetModules()
      const freshPage = await import('./takePersistence')

      await freshPage.saveTake(0, createTake())
      vi.unstubAllGlobals()

      expect(persist).toHaveBeenCalledOnce()
      expect((await freshPage.loadTake(0))?.blob.size).toBe(3)
    })
  })
})
