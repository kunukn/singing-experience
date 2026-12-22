import { createStore, delMany, get, set } from 'idb-keyval'

import type { Take, TakeOrigin } from './useVoiceRecorder'

/*
 * Keeps a program's takes across reloads, as a best-effort extra. Nothing here
 * may throw or be awaited by the UI: the take in memory is what the app uses, so
 * when storage is missing, full, blocked or hanging, the take simply lasts until
 * the page reloads. Browsers can also delete this data on their own, so a
 * download remains the only copy a singer can rely on.
 */

/* How many takes a singer can keep in a program, one in each spot. Spots count
 * from 0 in code; the singer sees them from 1. */
export const MAX_TAKES = 3

const STORE_NAME = 'takes'
const TAKE_NAME = 'current'

/*
 * Bytes rather than a Blob, because older iOS versions had trouble keeping Blobs
 * in IndexedDB. No stopReason: "stopped early" describes the moment it happened,
 * not a take reopened later.
 */
type SavedTake = {
  bytes: ArrayBuffer
  mimeType: string
  recordedAtMs: number
  hasAutoGain: boolean
  /* Missing on takes saved before uploads existed: those were all recorded. */
  source?: TakeOrigin
}

function isSavedTake(value: unknown): value is SavedTake {
  if (typeof value !== 'object' || value === null) return false

  const saved = value as Partial<SavedTake>

  return (
    saved.bytes instanceof ArrayBuffer &&
    saved.bytes.byteLength > 0 &&
    typeof saved.mimeType === 'string' &&
    Number.isFinite(saved.recordedAtMs) &&
    typeof saved.hasAutoGain === 'boolean' &&
    (saved.source === undefined ||
      saved.source === 'recorded' ||
      saved.source === 'uploaded')
  )
}

async function toSavedTake(take: Take): Promise<SavedTake> {
  return {
    bytes: await take.blob.arrayBuffer(),
    mimeType: take.mimeType,
    recordedAtMs: take.recordedAt.getTime(),
    hasAutoGain: take.hasAutoGain,
    source: take.source,
  }
}

function fromSavedTake(saved: SavedTake): Take {
  return {
    blob: new Blob([saved.bytes], { type: saved.mimeType }),
    mimeType: saved.mimeType,
    recordedAt: new Date(saved.recordedAtMs),
    stopReason: 'user',
    hasAutoGain: saved.hasAutoGain,
    source: saved.source ?? 'recorded',
  }
}

let hasRequestedPersistence = false

/* Asks the browser not to evict us. It may say no, which changes nothing. */
async function requestPersistence() {
  if (hasRequestedPersistence) return

  hasRequestedPersistence = true
  await navigator.storage?.persist?.()
}

/* The first spot's keys have no number: they are from when a program kept only
 * one take, so a take saved back then opens in the first spot. */
export function spotKey(name: string, spot: number) {
  return spot === 0 ? name : `${name}-${spot + 1}`
}

/*
 * A database for each program: idb-keyval only creates a store when the
 * database is first created, so a new store in another program's would never
 * appear for anyone who already has that database.
 *
 * `extraNames` are what the program saves beside a take, deleted with it.
 * `spotCount` is for a program that keeps another number of takes.
 */
export function createTakeStorage(
  databaseName: string,
  extraNames: string[] = [],
  spotCount = MAX_TAKES,
) {
  /* Opens nothing until first used, so a browser without IndexedDB fails inside
   * attempt below instead of at import. */
  const store = createStore(databaseName, STORE_NAME)

  /*
   * Runs one at a time. Saving first waits to read the audio bytes, so without
   * this a Clear straight after a save could finish first and the save would
   * then bring the cleared take back.
   */
  let queue: Promise<unknown> = Promise.resolve()

  /* No IndexedDB, private browsing, a full disk: `fallback`, never an error */
  function attempt<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
    const result = queue.then(operation).catch(() => fallback)
    queue = result

    return result
  }

  async function deleteSpots(spots: number[]) {
    await delMany(
      spots.flatMap((spot) =>
        [TAKE_NAME, ...extraNames].map((name) => spotKey(name, spot)),
      ),
      store,
    )
  }

  /* Not queued: only for use inside attempt */
  async function readTake(spot: number): Promise<Take | null> {
    const saved: unknown = await get(spotKey(TAKE_NAME, spot), store)
    if (saved === undefined) return null

    if (!isSavedTake(saved)) {
      await deleteSpots([spot])

      return null
    }

    return fromSavedTake(saved)
  }

  return {
    store,
    attempt,
    readTake,
    saveTake: (spot: number, take: Take): Promise<void> =>
      attempt(async () => {
        await set(spotKey(TAKE_NAME, spot), await toSavedTake(take), store)
        await requestPersistence()
      }, undefined),
    loadTake: (spot: number): Promise<Take | null> =>
      attempt(() => readTake(spot), null),
    deleteTake: (spot: number): Promise<void> =>
      attempt(() => deleteSpots([spot]), undefined),
    deleteAllTakes: (): Promise<void> =>
      attempt(
        () => deleteSpots(Array.from({ length: spotCount }, (_, spot) => spot)),
        undefined,
      ),
  }
}
