import { createTuningHold } from '@/utils/tuningHold'
import { useRafFn, useTimeoutFn } from '@vueuse/core'
import type { MaybeRefOrGetter } from 'vue'

/* How long the confirmation ("Start tone: C3") stays up after a tune */
const RESULT_VISIBLE_MS = 2500

/* exact: the setting took the sung note. tooLow / tooHigh: the sung note was
 * past the picker's options, so the nearest one was taken. */
export type TuningReach = 'exact' | 'tooLow' | 'tooHigh'

type NoteTuningOptions = {
  /* Fractional MIDI of the live sung pitch, or null for silence */
  sungMidi: MaybeRefOrGetter<number | null>
  /* Applies the held note to the setting and says how well it fitted */
  onHeld: (heldMidi: number) => TuningReach
}

/**
 * Pick a setting by singing it: the singer holds a note until the hold
 * completes, then onHeld gets that semitone, once. Samples once per animation
 * frame rather than watching the pitch, for the reason useFocusTone gives: a
 * perfectly steady tone never changes the ref, so a watcher would stall the
 * hold.
 */
export function useNoteTuning({ sungMidi, onHeld }: NoteTuningOptions) {
  const hold = createTuningHold()

  const isTuning = ref(false)
  const candidateMidi = ref<number | null>(null)
  const progress = ref(0)
  const lastReach = ref<TuningReach | null>(null)

  const { start: startResultTimer, stop: stopResultTimer } = useTimeoutFn(
    () => {
      lastReach.value = null
    },
    RESULT_VISIBLE_MS,
    { immediate: false },
  )

  const { pause, resume } = useRafFn(
    ({ timestamp }) => {
      hold.push(toValue(sungMidi), timestamp)
      candidateMidi.value = hold.candidateMidi
      progress.value = hold.progress

      if (hold.heldMidi !== null) finish(hold.heldMidi)
    },
    { immediate: false },
  )

  function finish(heldMidi: number) {
    stopTuning()
    lastReach.value = onHeld(heldMidi)
    startResultTimer()
  }

  function stopTuning() {
    pause()
    isTuning.value = false
    candidateMidi.value = null
    progress.value = 0
  }

  function start() {
    stopResultTimer()
    lastReach.value = null
    hold.reset()
    isTuning.value = true
    resume()
  }

  return {
    isTuning: readonly(isTuning),
    candidateMidi: readonly(candidateMidi),
    progress: readonly(progress),
    lastReach: readonly(lastReach),
    start,
    cancel: stopTuning,
  }
}
