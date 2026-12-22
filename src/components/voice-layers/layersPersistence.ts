import { get, set } from 'idb-keyval'

import {
  createTakeStorage,
  spotKey,
} from '@/components/song-analyser/takeStorage'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { isAllowedBpm } from './beat'
import {
  DEFAULT_LAYER_SETTINGS,
  type Layer,
  type LayerSettings,
  MAX_LAYERS,
} from './layers'

/*
 * Keeps Voice Layers' tracks across reloads: the raw take, and beside it where
 * it sits, its trim, its volume and whether it is on.
 */

/* Saved apart from the take: every move would otherwise rewrite the audio. */
const SETTINGS_NAME = 'settings'

const storage = createTakeStorage(
  'syng-voice-layers',
  [SETTINGS_NAME],
  MAX_LAYERS,
)

/* Tagged with the take they were made for, so settings left behind by an
 * earlier take are never used for a new one. */
type SavedSettings = LayerSettings &
  Pick<Layer, 'bpm'> & { recordedAtMs: number }

function isTrim(value: unknown): value is LayerSettings['trim'] {
  if (value === null) return true
  if (typeof value !== 'object') return false

  const { startMs, endMs } = value as { startMs?: number; endMs?: number }

  return (
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    startMs! >= 0 &&
    endMs! > startMs!
  )
}

function isSavedSettings(value: unknown): value is SavedSettings {
  if (typeof value !== 'object' || value === null) return false

  const saved = value as Partial<SavedSettings>

  return (
    Number.isFinite(saved.recordedAtMs) &&
    Number.isFinite(saved.offsetMs) &&
    Number.isFinite(saved.volume) &&
    saved.volume! >= 0 &&
    saved.volume! <= 1 &&
    typeof saved.isOn === 'boolean' &&
    isTrim(saved.trim)
  )
}

export const saveLayerTake = storage.saveTake
export const deleteSavedLayer = storage.deleteTake
export const deleteAllSavedLayers = storage.deleteAllTakes

/* Settings that aren't saved only mean the track opens as recorded. */
export function saveLayerSettings(slot: number, layer: Layer): Promise<void> {
  const saved: SavedSettings = {
    offsetMs: layer.offsetMs,
    trim: layer.trim,
    volume: layer.volume,
    isOn: layer.isOn,
    bpm: layer.bpm,
    recordedAtMs: layer.take.recordedAt.getTime(),
  }

  return storage.attempt(
    () => set(spotKey(SETTINGS_NAME, slot), saved, storage.store),
    undefined,
  )
}

/* Settings that can't be read only cost the settings: the take still opens. */
async function readSettings(
  slot: number,
  take: Take,
): Promise<Omit<Layer, 'take'>> {
  try {
    const saved: unknown = await get(
      spotKey(SETTINGS_NAME, slot),
      storage.store,
    )
    if (
      !isSavedSettings(saved) ||
      saved.recordedAtMs !== take.recordedAt.getTime()
    ) {
      return { ...DEFAULT_LAYER_SETTINGS }
    }

    const { offsetMs, trim, volume, isOn, bpm } = saved
    const settings = { offsetMs, trim, volume, isOn }

    return bpm !== undefined && isAllowedBpm(bpm)
      ? { ...settings, bpm }
      : settings
  } catch {
    return { ...DEFAULT_LAYER_SETTINGS }
  }
}

export function loadLayer(slot: number): Promise<Layer | null> {
  return storage.attempt(async () => {
    const take = await storage.readTake(slot)

    return take && { take, ...(await readSettings(slot, take)) }
  }, null)
}
