import { isHarmonicOf } from '@/utils/duetBandSplit'
import type { SeriesReading } from '@/utils/partialDrift'

/*
 * Combine the spectrum's tones with the two ways of finding a voice the
 * spectrum cannot hear, for a duet.
 *
 * The spectrum separates close intervals but hears notes at a whole-number
 * ratio as one: the upper voice's partials are all already in the lower
 * voice's series, so C3 + C4 reports C3 (docs/research/two-voice-detection-
 * 2026-12-12.md). So the spectrum stays in charge, and the others may only
 * fill that one blind spot: a second voice at 2, 3 or 4 times the lowest tone.
 *
 * 1. The series voice (partialDrift.ts): the upper voice found from the way its
 *    partials drift off the lower voice's exact multiples. Works for real,
 *    bright voices; blind to pure tones, which have no partials to measure.
 * 2. The band split's lanes: the signal filtered into a low and a high band
 *    with one pitch detected in each. Finds pure tones; a bright lower voice
 *    keeps the high band periodic at its own period, so it misses sung
 *    octaves. Worse, through a room a solo voice's 2nd partial sometimes
 *    passes its energy gate: a solo A4 showed A4 + A5 in most readings. So
 *    it is only asked when the series had too few partials to measure, which
 *    is the pure-tone case it exists for.
 *
 * Anything else they report, the spectrum would have heard itself if it were
 * real, and is ignored — including the common-subharmonic lock an
 * autocorrelation detector falls into on two voices (C3 + E4 read as C2).
 */

export type BandSplitReading = {
  lowHz: number | null
  /* Already through shouldShowHighLane, so a solo voice's own bright
   * harmonic is gone */
  highHz: number | null
}

/* Cents — how close a lane must be to the spectrum's tone to count as the
 * same voice. Wider than a held note's wobble, well under a semitone. */
const SAME_VOICE_TOLERANCE_CENTS = 50

/*
 * Cents — how close a spectral tone must sit to a partial of the lower voice
 * or the series voice to count as that partial, not a voice of its own. An
 * octave duet's blended partials stray this far as the two vibratos part, and
 * the sieve then reports the stray partial as a note (a C3 + C4 duet showed
 * C3 + G5: G5 is C4's 3rd partial).
 */
const PARTIAL_TOLERANCE_CENTS = 60

/* Partials checked by isPartialOf — the sieve's MAX_HARMONIC */
const MAX_PARTIAL = 16

const centsBetween = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b))

function isPartialOf(toneHz: number, fundamentalHz: number): boolean {
  const partial = Math.round(toneHz / fundamentalHz)

  return (
    partial >= 1 &&
    partial <= MAX_PARTIAL &&
    centsBetween(toneHz, partial * fundamentalHz) <= PARTIAL_TOLERANCE_CENTS
  )
}

const NO_SERIES: SeriesReading = { voiceHz: null, isMeasurable: false }

export function mergeDuetTones(
  spectralHz: readonly number[],
  lanes: BandSplitReading,
  series: SeriesReading = NO_SERIES,
): number[] {
  if (spectralHz.length === 0) return []

  const lowestHz = Math.min(...spectralHz)
  const seriesVoiceHz = series.voiceHz

  /* The series voice only counts when it and the lowest tone explain every
   * tone the spectrum hears. A tone neither explains is a second voice the
   * spectrum separated itself, and its partials are what drifted. */
  if (
    seriesVoiceHz !== null &&
    spectralHz.every(
      (hz) => isPartialOf(hz, lowestHz) || isPartialOf(hz, seriesVoiceHz),
    )
  ) {
    return [lowestHz, seriesVoiceHz]
  }

  if (spectralHz.length !== 1 || series.isMeasurable) return [...spectralHz]

  const [toneHz] = spectralHz
  const { lowHz, highHz } = lanes
  if (lowHz === null || highHz === null) return [toneHz]

  /* The band split must hear the spectrum's tone in its low lane, or the two
   * are not describing the same pair of voices. */
  if (centsBetween(lowHz, toneHz) > SAME_VOICE_TOLERANCE_CENTS) return [toneHz]
  if (!isHarmonicOf(highHz, toneHz)) return [toneHz]

  return [toneHz, highHz]
}
