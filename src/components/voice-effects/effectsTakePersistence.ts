import { createStore, del, delMany, get, set } from 'idb-keyval'

import {
  fromSavedTake,
  isSavedTake,
  toSavedTake,
} from '@/components/song-analyser/takePersistence'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { MIN_TRIM_MS, type TrimWindow } from './voiceEffects'

/*
 * Keeps Voice Effects' take and its trim across reloads, as a best-effort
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
const CURRENT_TAKE_KEY = 'current'
/* A key of its own: every handle move would otherwise rewrite the audio. */
const TRIM_KEY = 'trim'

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

export function saveEffectsTake(take: Take): Promise<void> {
  return enqueue(async () => {
    try {
      await set(CURRENT_TAKE_KEY, await toSavedTake(take), takeStore)
      await requestPersistence()
    } catch {
      /* No IndexedDB, private browsing or a full disk: memory still has it. */
    }
  })
}

export function saveEffectsTrim(
  take: Take,
  trim: TrimWindow | null,
): Promise<void> {
  return enqueue(async () => {
    try {
      if (trim === null) {
        await del(TRIM_KEY, takeStore)

        return
      }

      const saved: SavedTrim = {
        startMs: trim.startMs,
        endMs: trim.endMs,
        recordedAtMs: take.recordedAt.getTime(),
      }
      await set(TRIM_KEY, saved, takeStore)
    } catch {
      /* The take still opens whole next time. */
    }
  })
}

export function loadEffectsTake(): Promise<SavedEffectsTake | null> {
  return enqueue(async () => {
    try {
      const saved: unknown = await get(CURRENT_TAKE_KEY, takeStore)
      if (saved === undefined) return null

      if (!isSavedTake(saved)) {
        await delMany([CURRENT_TAKE_KEY, TRIM_KEY], takeStore)

        return null
      }

      return { take: fromSavedTake(saved), trim: await loadTrim(saved) }
    } catch {
      return null
    }
  })
}

/* A trim that can't be read only costs the handles: the take still opens. */
async function loadTrim(take: { recordedAtMs: number }) {
  try {
    const saved: unknown = await get(TRIM_KEY, takeStore)
    if (saved === undefined) return null

    if (!isSavedTrim(saved) || saved.recordedAtMs !== take.recordedAtMs) {
      await del(TRIM_KEY, takeStore)

      return null
    }

    return { startMs: saved.startMs, endMs: saved.endMs }
  } catch {
    return null
  }
}

export function deleteSavedEffectsTake(): Promise<void> {
  return enqueue(async () => {
    try {
      await delMany([CURRENT_TAKE_KEY, TRIM_KEY], takeStore)
    } catch {
      /* Nothing could be saved in that case either. */
    }
  })
}
