import { isHarmonicOf } from '@/utils/duetBandSplit'

/*
 * Combine the spectrum's tones with the band split's two lanes, for a duet.
 *
 * The two methods fail in mirror image (docs/research/two-voice-detection-
 * 2026-12-12.md). The spectrum separates close intervals but hears notes at a
 * whole-number ratio as one: the upper voice's partials are all already in the
 * lower voice's series, so C3 + C4 reports C3. The band split filters the
 * signal into a low and a high band and detects one pitch in each, so an
 * octave or a twelfth is exactly what it separates best.
 *
 * So the spectrum stays in charge, and the band split may only fill the
 * spectrum's one blind spot: a single tone, with a second voice at 2, 3 or 4
 * times its frequency. Anything else the band split reports, the spectrum
 * would have heard itself if it were real, and is ignored — including the
 * common-subharmonic lock an autocorrelation detector falls into on two
 * voices (C3 + E4 read as C2).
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

const centsBetween = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b))

export function mergeDuetTones(
  spectralHz: readonly number[],
  lanes: BandSplitReading,
): number[] {
  if (spectralHz.length !== 1) return [...spectralHz]

  const [toneHz] = spectralHz
  const { lowHz, highHz } = lanes
  if (lowHz === null || highHz === null) return [toneHz]

  /* The band split must hear the spectrum's tone in its low lane, or the two
   * are not describing the same pair of voices. */
  if (centsBetween(lowHz, toneHz) > SAME_VOICE_TOLERANCE_CENTS) return [toneHz]
  if (!isHarmonicOf(highHz, toneHz)) return [toneHz]

  return [toneHz, highHz]
}
