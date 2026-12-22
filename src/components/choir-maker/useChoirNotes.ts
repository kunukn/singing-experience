import {
  findSinging,
  type TakeSinging,
} from '@/components/song-analyser/analyzeTake'
import { decodeTake } from '@/components/song-analyser/decodeTake'

import { MAX_TRACKS } from './tracks'

const NOTHING: TakeSinging = {
  notes: [],
  slides: [],
  unclear: [],
  pitchLine: { startMs: 0, hopMs: 1, midi: new Float32Array() },
}

/* Kept for as long as the take itself, so coming back to the page doesn't
 * search again. A take that can't be read has nothing: its lane says why. */
const singingByBlob = new WeakMap<Blob, TakeSinging>()

/*
 * What is sung in each track, found one track at a time and only while
 * `isWanted`. It is in ms of the take, so moving, trimming or splitting a
 * track needs no new search.
 */
export function useChoirNotes(
  blobs: () => readonly (Blob | null)[],
  isWanted: () => boolean,
) {
  /* null: not found yet, or no track */
  const singing = shallowRef<readonly (TakeSinging | null)[]>([])
  const isFinding = ref(false)
  /* 0–1, over all tracks still to do */
  const progress = ref(0)
  let controller: AbortController | null = null

  function showFound() {
    singing.value = blobs().map(
      (blob) => (blob && singingByBlob.get(blob)) ?? null,
    )
  }

  async function findMissing() {
    controller?.abort()
    controller = null
    showFound()

    /* A copied track shares its take, which is searched once */
    const missing = [...new Set(blobs())].filter(
      (blob) => blob !== null && !singingByBlob.has(blob),
    ) as Blob[]
    isFinding.value = isWanted() && missing.length > 0
    progress.value = 0
    if (!isFinding.value) return

    const current = new AbortController()
    controller = current
    for (const [index, blob] of missing.entries()) {
      const found = await decodeTake(blob)
        .then((source) =>
          findSinging(source, {
            signal: current.signal,
            onProgress: (ratio) => {
              progress.value = (index + ratio) / missing.length
            },
          }),
        )
        .catch(() => NOTHING)
      if (current.signal.aborted) return

      singingByBlob.set(blob, found)
      showFound()
    }
    isFinding.value = false
  }

  /* A source for each slot: volume and moves replace the list of tracks, and
   * must not start the search over */
  watch(
    [
      isWanted,
      ...Array.from({ length: MAX_TRACKS }, (_, slot) => () => blobs()[slot]),
    ],
    () => void findMissing(),
    { immediate: true },
  )

  onScopeDispose(() => controller?.abort())

  return {
    singing: shallowReadonly(singing),
    isFinding: readonly(isFinding),
    progress: readonly(progress),
  }
}
