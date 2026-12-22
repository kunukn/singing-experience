// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  DEFAULT_LAYER_SETTINGS,
  type Layer,
} from '@/components/voice-layers/layers'
import {
  deleteSavedLayer,
  loadLayer,
  saveLayerSettings,
  saveLayerTake,
} from '@/components/voice-layers/layersPersistence'
import { DEFAULT_SAVE_RECORDINGS, useSettings } from '@/composables/useSettings'

import { useVoiceLayersStore } from './useVoiceLayersStore'

vi.mock('@/components/voice-layers/layersPersistence', () => ({
  saveLayerTake: vi.fn(),
  saveLayerSettings: vi.fn(),
  loadLayer: vi.fn(),
  deleteSavedLayer: vi.fn(),
}))

const createTake = (): Take => ({
  blob: new Blob(['take']),
  mimeType: 'audio/wav',
  recordedAt: new Date(),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
})
const createLayer = (): Layer => ({
  ...DEFAULT_LAYER_SETTINGS,
  take: createTake(),
})

const { isSaveRecordingsEnabled } = useSettings()

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
  isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  vi.mocked(saveLayerTake).mockReset().mockResolvedValue()
  vi.mocked(saveLayerSettings).mockReset().mockResolvedValue()
  vi.mocked(deleteSavedLayer).mockReset().mockResolvedValue()
  vi.mocked(loadLayer).mockReset().mockResolvedValue(null)
})

/* The setting is a module-level ref every store watches: a store left over
 * from an earlier test must not react to it. */
afterEach(() => {
  useVoiceLayersStore().$dispose()
  vi.useRealTimers()
})

describe('useVoiceLayersStore', () => {
  test('should not tick through a take until the singer asks for it', () => {
    expect(useVoiceLayersStore().shouldHearBeat).toBe(false)
  })

  test('should put a take in its own slot, on and where it was sung', () => {
    const store = useVoiceLayersStore()
    const take = createTake()
    const trim = { startMs: 200, endMs: 1400 }

    store.setTake(2, take, trim)

    expect(store.layers.flatMap((layer) => layer?.take ?? [])).toEqual([take])
    expect(store.layers[2]!.take).toBe(take)
    expect(store.layers[2]).toMatchObject({ offsetMs: 0, isOn: true, trim })
    expect(saveLayerTake).toHaveBeenCalledWith(2, take)
  })

  test('should save settings once a slider settles, not the audio again', () => {
    const store = useVoiceLayersStore()
    store.setTake(0, createTake(), null)
    vi.mocked(saveLayerTake).mockClear()
    vi.mocked(saveLayerSettings).mockClear()

    for (const volume of [0.9, 0.8, 0.7]) store.updateLayer(0, { volume })
    vi.advanceTimersByTime(1000)

    expect(store.layers[0]!.volume).toBe(0.7)
    expect(saveLayerSettings).toHaveBeenCalledOnce()
    expect(saveLayerSettings).toHaveBeenCalledWith(0, store.layers[0])
    expect(saveLayerTake).not.toHaveBeenCalled()
  })

  test('should delete the saved copy of a removed track', () => {
    const store = useVoiceLayersStore()
    store.setTake(1, createTake(), null)

    store.removeLayer(1)

    expect(store.layers[1]).toBeNull()
    expect(deleteSavedLayer).toHaveBeenCalledWith(1)
  })

  test('should not let a slow restore overwrite a new recording', async () => {
    const saved = [createLayer(), createLayer()]
    vi.mocked(loadLayer).mockImplementation(async (slot) => saved[slot] ?? null)
    const store = useVoiceLayersStore()
    const take = createTake()

    const restored = store.restore()
    store.setTake(0, take, null)
    await restored

    expect(store.layers[0]!.take).toBe(take)
    expect(store.layers[1]).toEqual(saved[1])
  })

  test('should save nothing while Save recordings is off', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceLayersStore()
    await store.restore()
    store.setTake(0, createTake(), null)
    store.updateLayer(0, { isOn: false })
    vi.advanceTimersByTime(1000)

    expect(loadLayer).not.toHaveBeenCalled()
    expect(saveLayerTake).not.toHaveBeenCalled()
    expect(saveLayerSettings).not.toHaveBeenCalled()

    isSaveRecordingsEnabled.value = true
    await nextTick()
    expect(saveLayerTake).toHaveBeenCalledOnce()
    expect(saveLayerSettings).toHaveBeenCalledOnce()
  })
})
