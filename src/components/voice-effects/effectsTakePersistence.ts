import { del, get, set } from 'idb-keyval'

import {
  createTakeStorage,
  spotKey,
} from '@/components/song-analyser/takeStorage'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { MIN_TRIM_MS, type TrimWindow } from './voiceEffects'

/*
 * Keeps Voice Effects' takes and their trims across reloads. The raw take is
 * saved, never the trimmed or processed one, so the handles can always open
 * back out to the whole take.
 */

/* Saved apart from the take: every handle move would otherwise rewrite the
 * audio. */
const TRIM_NAME = 'trim'

const storage = createTakeStorage('syng-voice-effects', [TRIM_NAME])

/* Tagged with the take it was made on, so a trim left behind by an earlier
 * take is never laid over a new one. */
type SavedTrim = TrimWindow & { recordedAtMs: number }

export type SavedEffectsTake = {
  take: Take
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* The take's length isn't known until it is decoded; the render clamps an end
 * past it, so only a window that could never have come from the handles is
 * thrown out here. */
function isSavedTrim(value: unknown): value is SavedTrim {
  if (typeof value !== 'object' || value === null) return false

  const saved = value as Partial<SavedTrim>

  return (
    Number.isFinite(saved.recordedAtMs) &&
    Number.isFinite(saved.startMs) &&
    Number.isFinite(saved.endMs) &&
    saved.startMs! >= 0 &&
    saved.endMs! - saved.startMs! >= MIN_TRIM_MS
  )
}

export const saveEffectsTake = storage.saveTake
export const deleteSavedEffectsTake = storage.deleteTake
export const deleteAllSavedEffectsTakes = storage.deleteAllTakes

/* A trim that isn't saved only means the take opens whole next time. */
export function saveEffectsTrim(
  spot: number,
  take: Take,
  trim: TrimWindow | null,
): Promise<void> {
  return storage.attempt(async () => {
    const key = spotKey(TRIM_NAME, spot)
    if (trim === null) {
      await del(key, storage.store)

      return
    }

    const saved: SavedTrim = {
      startMs: trim.startMs,
      endMs: trim.endMs,
      recordedAtMs: take.recordedAt.getTime(),
    }
    await set(key, saved, storage.store)
  }, undefined)
}

export function loadEffectsTake(
  spot: number,
): Promise<SavedEffectsTake | null> {
  return storage.attempt(async () => {
    const take = await storage.readTake(spot)

    return take && { take, trim: await readTrim(spot, take) }
  }, null)
}

/* A trim that can't be read only costs the handles: the take still opens. */
async function readTrim(spot: number, take: Take): Promise<TrimWindow | null> {
  const key = spotKey(TRIM_NAME, spot)
  try {
    const saved: unknown = await get(key, storage.store)
    if (saved === undefined) return null

    if (
      !isSavedTrim(saved) ||
      saved.recordedAtMs !== take.recordedAt.getTime()
    ) {
      await del(key, storage.store)

      return null
    }

    return { startMs: saved.startMs, endMs: saved.endMs }
  } catch {
    return null
  }
}
