import { fillPitchTrack } from '@/components/song-analyser/analyzeTake'
import { decodeTake } from '@/components/song-analyser/decodeTake'
import type { MapNote } from '@/components/song-analyser/melodyMapGeometry'
import {
  createPitchTrack,
  type PitchTrack,
} from '@/components/song-analyser/pitchTrack'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { findRetuneTargets } from './autotune'
import { buildAutotuneNotes } from './autotuneNotes'

export type AutotuneMapStatus = 'idle' | 'tracking' | 'ready' | 'failed'

/* What the notes map draws for one take */
export type AutotuneMap = {
  durationMs: number
  track: PitchTrack
  /* The pitch sung, per frame, as MIDI against A440; NaN when not sung */
  sungMidi: Float32Array
  /* The pitch autotune moves each frame to, as MIDI; NaN when not sung */
  targetMidi: Float32Array
  /* Where autotune moves each note */
  autotuneNotes: MapNote[]
}

/*
 * The notes sung in a take, and where autotune moves them. Found only once
 * the map is opened, like the Song Analyser's on-tap analysis, then kept for
 * the take.
 *
 * The pitch is found here the same way the autotune worker finds it, from the
 * same decode, so the blocks show exactly where the sound was moved. The
 * render finds it again in the pitch worker for the sound: the map's search
 * runs here in steps so it can show progress and stop for a new take.
 */
export function useAutotuneMap(
  take: Readonly<Ref<Take | null>>,
  isOpen: Readonly<Ref<boolean>>,
) {
  const status = ref<AutotuneMapStatus>('idle')
  const progress = ref(0)
  const map = shallowRef<AutotuneMap | null>(null)

  const mapsByTake = new WeakMap<Take, AutotuneMap>()
  let controller: AbortController | null = null

  async function buildMap(currentTake: Take) {
    const current = new AbortController()
    controller = current
    status.value = 'tracking'
    progress.value = 0

    try {
      const source = await decodeTake(currentTake.blob)
      current.signal.throwIfAborted()

      const track = createPitchTrack(source)
      await fillPitchTrack(source, track, {
        signal: current.signal,
        onProgress: (ratio) => {
          progress.value = ratio
        },
      })
      current.signal.throwIfAborted()

      const targets = findRetuneTargets(track)
      const result: AutotuneMap = {
        durationMs: (source.samples.length / source.sampleRate) * 1000,
        track,
        sungMidi: targets.sungMidi,
        targetMidi: targets.targetMidi,
        autotuneNotes: buildAutotuneNotes(track, targets),
      }
      mapsByTake.set(currentTake, result)
      map.value = result
      status.value = 'ready'
    } catch {
      /* A file the browser can't decode: playback says so too */
      if (!current.signal.aborted) status.value = 'failed'
    } finally {
      if (controller === current) controller = null
    }
  }

  /* Registered first, so a new take is set up before it is tracked */
  watch(
    take,
    (currentTake) => {
      controller?.abort()
      controller = null
      progress.value = 0
      map.value = currentTake ? (mapsByTake.get(currentTake) ?? null) : null
      status.value = map.value ? 'ready' : 'idle'
    },
    { immediate: true },
  )

  /* Closing the map lets a running search finish; opening it again after a
   * failure tries again. */
  watch(
    [take, isOpen],
    ([currentTake, isMapOpen]) => {
      if (!currentTake || !isMapOpen || map.value || controller) return

      void buildMap(currentTake)
    },
    { immediate: true },
  )

  onScopeDispose(() => controller?.abort())

  return {
    status: readonly(status),
    progress: readonly(progress),
    map: shallowReadonly(map),
  }
}
