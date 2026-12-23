import { readMediaDuration } from '@/components/song-analyser/uploadedTake'

import {
  COPY_TARGETS,
  type CopiedTake,
  type CopyErrorKey,
  type CopyProgram,
  copyTake,
  isLongerThan,
} from './copyTake'

export type CopySource = CopiedTake & {
  program: CopyProgram
  /* The spot or track it is in, counted from 0 */
  index: number
  /* How much of it is kept. null until it is known, or when the browser can't
   * tell. */
  lengthMs: number | null
  isTooLong: boolean
}

/* In the order the menu lists them */
const PROGRAMS: readonly CopyProgram[] = [
  'voiceEffects',
  'choirMaker',
  'songAnalyser',
]

/* Read once for each sound. null: the browser can't tell. */
const durationByBlob = new WeakMap<Blob, Promise<number | null>>()

function readDurationMs(blob: Blob) {
  let duration = durationByBlob.get(blob)
  if (!duration) {
    duration = readMediaDuration(blob).then(
      (seconds) => (Number.isFinite(seconds) ? seconds * 1000 : null),
      () => null,
    )
    durationByBlob.set(blob, duration)
  }

  return duration
}

/* A program's takes, for the others to copy. Read from its store, not from
 * storage: with Save recordings off they are only in memory. */
function openTakes(program: CopyProgram): () => readonly (CopiedTake | null)[] {
  if (program === 'voiceEffects') {
    const store = useVoiceEffectsStore()
    void store.restore()

    return () => store.spots
  }

  if (program === 'choirMaker') {
    const store = useChoirMakerStore()
    void store.restore()

    return () => store.tracks
  }

  const store = useVoiceTakeStore()
  void store.restore()

  return () => store.spots.map((spot) => spot && { ...spot, trim: null })
}

/*
 * Copies recordings from the other programs into this one. Opening their
 * stores also brings back what they saved, so a recording can be copied from a
 * program not opened since the page loaded.
 */
export function useCopyFrom(target: CopyProgram) {
  const { maxMs } = COPY_TARGETS[target]
  const programs = PROGRAMS.filter((program) => program !== target).map(
    (program) => ({ program, takes: openTakes(program) }),
  )

  const isCopying = ref(false)
  const errorKey = ref<CopyErrorKey | null>(null)
  let isDisposed = false

  const durations = shallowRef<ReadonlyMap<Blob, number | null>>(new Map())
  const found = computed(() =>
    programs.flatMap(({ program, takes }) =>
      takes().flatMap((content, index) =>
        content
          ? [{ program, index, take: content.take, trim: content.trim }]
          : [],
      ),
    ),
  )

  /* A trim says how much is kept by itself */
  watch(
    () => found.value.filter(({ trim }) => !trim).map(({ take }) => take.blob),
    async (blobs) => {
      const read = await Promise.all(
        blobs.map(async (blob) => [blob, await readDurationMs(blob)] as const),
      )
      durations.value = new Map([...durations.value, ...read])
    },
    { immediate: true },
  )

  const sources = computed<CopySource[]>(() =>
    found.value.map((source) => {
      const { take, trim } = source
      const lengthMs = trim
        ? trim.endMs - trim.startMs
        : (durations.value.get(take.blob) ?? null)

      return {
        ...source,
        lengthMs,
        isTooLong: lengthMs !== null && isLongerThan(lengthMs, maxMs),
      }
    }),
  )

  onScopeDispose(() => (isDisposed = true))

  /* `add` puts the copy in its place. It isn't called once the page is left:
   * by then a recording may be on its way to the same place. */
  async function copy(source: CopySource, add: (copied: CopiedTake) => void) {
    if (isCopying.value) return

    errorKey.value = null
    isCopying.value = true
    const result = await copyTake(source, COPY_TARGETS[target])
    isCopying.value = false
    if (isDisposed) return

    if ('errorKey' in result) errorKey.value = result.errorKey
    else add(result)
  }

  return {
    sources,
    isCopying: readonly(isCopying),
    errorKey,
    copy,
  }
}
