import { createStore, del, delMany, get, set } from 'idb-keyval'

import {
  fromSavedTake,
  isSavedTake,
  toSavedTake,
} from '@/components/song-analyser/takePersistence'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { MIN_TRIM_MS, type TrimWindow } from './voiceEffects'

/*
 * Keeps Voice Effects' takes and their trims across reloads, as a best-effort
 * extra, like the Song Analyser's (takePersistence.ts). Nothing here may throw
 * or be awaited by the UI: memory is what the page uses.
 *
 * The raw take is saved, never the trimmed or processed one, so the handles
 * can always open back out to the whole take.
 *
 * A database of its own: idb-keyval only creates a store when the database is
 * first created, so a new store in the Song Analyser's would never appear for
 * anyone who already has that database.
 */

const DATABASE_NAME = 'syng-voice-effects'
const STORE_NAME = 'takes'
/* How many takes a singer can keep, one in each spot */
export const MAX_TAKES = 3

/*
 * The trim has a key of its own: every handle move would otherwise rewrite the
 * audio. The first spot's keys have no number: they are from when there was
 * only one take, so a take saved back then opens in the first spot.
 */
function keysFor(spot: number) {
  const suffix = spot === 0 ? '' : `-${spot + 1}`

  return { take: `current${suffix}`, trim: `trim${suffix}` }
}

/* Tagged with the take it was made on, so a trim left behind by an earlier
 * take is never laid over a new one. */
type SavedTrim = TrimWindow & { recordedAtMs: number }

export type SavedEffectsTake = {
  take: Take
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* Opens nothing until first used, so a browser without IndexedDB fails inside
 * the try blocks below instead of at import. */
const takeStore = createStore(DATABASE_NAME, STORE_NAME)

/* Runs one at a time, so a Clear straight after a save can't finish first and
 * then have the save bring the cleared take back. */
let queue: Promise<unknown> = Promise.resolve()

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation)
  queue = result

  return result
}

let hasRequestedPersistence = false

/* Asks the browser not to evict us. It may say no, which changes nothing. */
async function requestPersistence() {
  if (hasRequestedPersistence) return

  hasRequestedPersistence = true
  await navigator.storage?.persist?.()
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

/* Spots count from 0 here and in the store; the singer sees them from 1. */
export function saveEffectsTake(spot: number, take: Take): Promise<void> {
  return enqueue(async () => {
    try {
      await set(keysFor(spot).take, await toSavedTake(take), takeStore)
      await requestPersistence()
    } catch {
      /* No IndexedDB, private browsing or a full disk: memory still has it. */
    }
  })
}

export function saveEffectsTrim(
  spot: number,
  take: Take,
  trim: TrimWindow | null,
): Promise<void> {
  return enqueue(async () => {
    try {
      if (trim === null) {
        await del(keysFor(spot).trim, takeStore)

        return
      }

      const saved: SavedTrim = {
        startMs: trim.startMs,
        endMs: trim.endMs,
        recordedAtMs: take.recordedAt.getTime(),
      }
      await set(keysFor(spot).trim, saved, takeStore)
    } catch {
      /* The take still opens whole next time. */
    }
  })
}

export function loadEffectsTake(
  spot: number,
): Promise<SavedEffectsTake | null> {
  return enqueue(async () => {
    const keys = keysFor(spot)
    try {
      const saved: unknown = await get(keys.take, takeStore)
      if (saved === undefined) return null

      if (!isSavedTake(saved)) {
        await delMany([keys.take, keys.trim], takeStore)

        return null
      }

      return {
        take: fromSavedTake(saved),
        trim: await loadTrim(keys.trim, saved),
      }
    } catch {
      return null
    }
  })
}

/* A trim that can't be read only costs the handles: the take still opens. */
async function loadTrim(trimKey: string, take: { recordedAtMs: number }) {
  try {
    const saved: unknown = await get(trimKey, takeStore)
    if (saved === undefined) return null

    if (!isSavedTrim(saved) || saved.recordedAtMs !== take.recordedAtMs) {
      await del(trimKey, takeStore)

      return null
    }

    return { startMs: saved.startMs, endMs: saved.endMs }
  } catch {
    return null
  }
}

function deleteSpots(spots: number[]): Promise<void> {
  return enqueue(async () => {
    try {
      await delMany(
        spots.flatMap((spot) => Object.values(keysFor(spot))),
        takeStore,
      )
    } catch {
      /* Nothing could be saved in that case either. */
    }
  })
}

export function deleteSavedEffectsTake(spot: number): Promise<void> {
  return deleteSpots([spot])
}

export function deleteAllSavedEffectsTakes(): Promise<void> {
  return deleteSpots(Array.from({ length: MAX_TAKES }, (_, spot) => spot))
}
