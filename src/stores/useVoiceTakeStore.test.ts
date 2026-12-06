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

/* The setting is a module-level ref every store watches, so each test's store
 * is disposed afterwards: a store left over from an earlier test must not
 * react to the switch and make a later test pass. */
beforeEach(() => {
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

  test('should keep the take and its analysis', () => {
    const store = useVoiceTakeStore()
    const take = createTake()

    store.setTake(take)
    store.setAnalysis(analysis)

    expect(store.take).toBe(take)
    expect(store.analysis).toBe(analysis)
  })

  test('should drop the old analysis when a new take arrives', () => {
    const store = useVoiceTakeStore()

    store.setTake(createTake())
    store.setAnalysis(analysis)
    store.setTake(createTake())

    expect(store.analysis).toBeNull()
  })

  test('should drop the take and its analysis on clear', () => {
    const store = useVoiceTakeStore()

    store.setTake(createTake())
    store.setAnalysis(analysis)
    store.clear()

    expect(store.take).toBeNull()
    expect(store.analysis).toBeNull()
  })

  test('should save a new take and delete it on clear', () => {
    const store = useVoiceTakeStore()
    const take = createTake()

    store.setTake(take)
    expect(saveTake).toHaveBeenCalledWith(take)

    store.clear()
    expect(deleteSavedTake).toHaveBeenCalledTimes(1)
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
    vi.mocked(loadTake).mockResolvedValue(saved)
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.take).toBe(saved)
  })

  test('should stay empty when there is nothing to restore', async () => {
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.take).toBeNull()
  })

  test('should only restore once per page load', async () => {
    const store = useVoiceTakeStore()

    await store.restore()
    await store.restore()

    expect(loadTake).toHaveBeenCalledTimes(1)
  })

  test('should not let a slow restore overwrite a new take', async () => {
    let finishLoading: (take: Take) => void = () => {}
    vi.mocked(loadTake).mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve
      }),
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
    vi.mocked(loadTake).mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve
      }),
    )
    const store = useVoiceTakeStore()

    const restoring = store.restore()
    store.clear()
    finishLoading(createTake())
    await restoring

    expect(store.take).toBeNull()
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

  test('should not bring back a saved take, and should delete it', async () => {
    isSaveRecordingsEnabled.value = false
    vi.mocked(loadTake).mockResolvedValue(createTake())
    const store = useVoiceTakeStore()

    await store.restore()

    expect(store.take).toBeNull()
    expect(loadTake).not.toHaveBeenCalled()
    expect(deleteSavedTake).toHaveBeenCalledOnce()
  })

  test('should delete the saved copy when switched off, keeping the take on screen', async () => {
    const store = useVoiceTakeStore()
    const take = createTake()
    store.setTake(take)

    isSaveRecordingsEnabled.value = false
    await nextTick()

    expect(deleteSavedTake).toHaveBeenCalledOnce()
    expect(store.take).toBe(take)
  })

  test('should save the take on screen when switched back on', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceTakeStore()
    const take = createTake()
    store.setTake(take)

    isSaveRecordingsEnabled.value = true
    await nextTick()

    expect(saveTake).toHaveBeenCalledExactlyOnceWith(take)
  })
})
