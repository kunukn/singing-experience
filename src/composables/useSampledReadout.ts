import { refThrottled } from '@vueuse/core'
import type { MaybeRefOrGetter } from 'vue'

/* About 20 samples a second: slow enough to read the Hz and % digits, and
 * shorter than the cents bars' duration-100 transition, so each sample
 * retargets a bar mid-glide and it moves without steps. */
export const READOUT_SAMPLE_MS = 50

/**
 * A live pitch reading, sampled for a readout people read rather than watch.
 *
 * Detection runs every animation frame (60–120×/s), too fast to read digits.
 * Pass the whole reading in one getter, not field by field, so the note,
 * cents, Hz and % on screen always come from the same frame: a note crossing
 * F#→G can't show G beside F#'s Hz. Leading and trailing edges are both on:
 * an onset shows at once, and silence never sticks.
 *
 * Only for what is shown. Anything that judges the pitch (an in-tune bell,
 * scoring, recording, a chart) keeps reading every frame.
 */
export function useSampledReadout<T>(reading: MaybeRefOrGetter<T>) {
  return refThrottled(
    computed(() => toValue(reading)),
    READOUT_SAMPLE_MS,
  )
}
