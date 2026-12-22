import { beforeEach, describe, expect, test, vi } from 'vitest'

import { del, delMany, get, set } from 'idb-keyval'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { DEFAULT_LAYER_SETTINGS, type Layer, MAX_LAYERS } from './layers'
import {
  deleteAllSavedLayers,
  deleteSavedLayer,
  loadLayer,
  saveLayerSettings,
  saveLayerTake,
} from './layersPersistence'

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
const createLayer = (settings: Partial<Layer> = {}): Layer => ({
  ...DEFAULT_LAYER_SETTINGS,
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

async function save(slot: number, layer: Layer) {
  await saveLayerTake(slot, layer.take)
  await saveLayerSettings(slot, layer)
}

const changed = {
  offsetMs: -250,
  trim: { startMs: 300, endMs: 1400 },
  volume: 0.4,
  isOn: false,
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

describe('layersPersistence', () => {
  test('should load every track with its own settings', async () => {
    const layers = Array.from({ length: MAX_LAYERS }, (_, slot) =>
      createLayer({ ...changed, offsetMs: slot * 100 }),
    )
    for (const [slot, layer] of layers.entries()) await save(slot, layer)

    for (const [slot, layer] of layers.entries()) {
      const { take, ...settings } = (await loadLayer(slot))!
      expect(settings).toEqual({ ...changed, offsetMs: slot * 100 })
      expect(take.recordedAt).toEqual(layer.take.recordedAt)
    }
  })

  test('should keep the tempo a track was recorded to', async () => {
    await save(0, createLayer({ bpm: 90 }))
    /* Saved before tempos were, and one the app doesn't offer */
    await save(1, createLayer(changed))
    await save(2, createLayer({ ...changed, bpm: 91 }))

    expect((await loadLayer(0))!.bpm).toBe(90)
    for (const slot of [1, 2]) {
      const layer = (await loadLayer(slot))!
      expect(layer.bpm).toBeUndefined()
      expect(layer).toMatchObject(changed)
    }
  })

  test('should not use the settings of an earlier take', async () => {
    await save(0, createLayer(changed))
    await saveLayerTake(0, createLayer().take)

    expect(await loadLayer(0)).toMatchObject(DEFAULT_LAYER_SETTINGS)
  })

  test.each([
    { volume: 7 },
    { offsetMs: Number.NaN },
    { trim: { startMs: 900, endMs: 100 } },
    { isOn: 'yes' },
  ])('should open the take as recorded when settings hold %o', async (bad) => {
    const layer = createLayer(changed)
    await save(0, { ...layer, ...bad } as Layer)

    expect(await loadLayer(0)).toMatchObject(DEFAULT_LAYER_SETTINGS)
  })

  test('should delete only the removed track', async () => {
    await save(0, createLayer())
    await save(3, createLayer())

    await deleteSavedLayer(0)

    expect(await loadLayer(0)).toBeNull()
    expect(await loadLayer(3)).not.toBeNull()
  })

  /* More tracks than takeStorage's other users have spots */
  test('should leave nothing behind when all are deleted', async () => {
    for (let slot = 0; slot < MAX_LAYERS; slot++) {
      await save(slot, createLayer(changed))
    }

    await deleteAllSavedLayers()

    expect([...database.keys()]).toEqual([])
  })
})
