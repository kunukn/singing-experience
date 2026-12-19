import { frequencyToMidi } from '@/utils/noteUtils'

/*
 * Two-singer ("duet") preview: split the mic signal at a crossover frequency
 * and run one monophonic pitch detector per band, so a low voice and a high
 * voice can be tracked at the same time.
 *
 * Every tunable in that scheme lives here, as a plain function over numbers,
 * so the behaviour is unit-testable without a Web Audio graph. The graph
 * itself is in @/composables/useDuetPitchDetection.
 *
 * The hard problem this file exists to solve: a voice singing C3 has strong
 * energy at C4, G4, C5… — its own harmonics. A highpass at C4 therefore passes
 * the SOLO singer's 2nd harmonic at nearly full strength, and the high-band
 * detector happily reports a confident C4 that nobody sang. Rejecting every
 * harmonically-related pitch would also reject the real male+female octave
 * duet, which is the whole point of the feature. So the gate is energy-aware:
 * a harmonic is only suppressed when the high band is also much quieter than
 * the low one. A second singer contributes real energy; a harmonic does not.
 *
 * The same overtones hide the second singer altogether when the low voice is
 * bright, as a sung vowel is: see cancelHarmonics, which takes them out of the
 * high band before it is read.
 *
 * What this can and can't separate, measured and estimated, next to the Tone
 * Detector's approach: docs/research/two-voice-detection-2026-12-12.md
 */

/* Biquads cascaded per band. One is -12 dB/oct — too gentle to separate voices
 * an octave apart. Three in series give -36 dB/oct, so a fundamental one octave
 * below the crossover lands ~36 dB down in the high band instead of ~12. */
export const BAND_FILTER_STAGES = 3

/* Cents — how close to an exact integer ratio counts as "harmonic of the low
 * voice" rather than "second singer". A singer holds pitch to roughly ±20¢, so
 * ±35¢ catches genuine harmonics without swallowing a deliberately sung note. */
export const HARMONIC_MATCH_TOLERANCE_CENTS = 35

/* dB — a harmonically-related high-band pitch must be at least this loud
 * relative to the low band to count as a real second singer. After the
 * crossover filters, a voice's own 2nd harmonic sits well under -12 dB of its
 * fundamental; an actual second singer lands within a few dB. */
export const HARMONIC_ENERGY_FLOOR_DB = -12

/* RMS — below this the band is room tone, not a voice. */
export const BAND_SILENCE_RMS = 0.005

/* Harmonics tested against the low lane. Above the 4th the ratios crowd close
 * enough together that the tolerance window starts catching real notes. */
const TESTED_HARMONICS = [2, 3, 4]

/*
 * Semitones of slack at the crossover before a pitch is judged to be in the
 * wrong band. Needed because the filters are not brick walls — a voice sitting
 * right on the crossover leaks into both bands and can be detected a few cents
 * either side of it.
 */
const BAND_EDGE_MARGIN_SEMITONES = 1

/*
 * Where the split rests before, and between, duets: the midpoint of the
 * selected voice range. For the "Men & Women" range (C3–C5, midi 48–72) that
 * lands exactly on C4, the boundary between a comfortable male and a
 * comfortable female octave. stepCrossover moves the split away from here
 * while two voices are heard.
 */
export function restCrossoverMidi(midiMin: number, midiMax: number): number {
  return (midiMin + midiMax) / 2
}

/*
 * Semitones — the closest two lanes may be for the split to move between them.
 * Below a minor third the filters can't separate the voices wherever the split
 * sits. It also catches one voice read by both lanes because it sits right on
 * the split (see BAND_EDGE_MARGIN_SEMITONES). Chasing that would keep the
 * split parked on the solo voice.
 */
export const CROSSOVER_MIN_GAP_SEMITONES = 3

/* ms — time constant of the split's glide toward its target. Long enough that
 * a single-frame misread barely moves it, short enough to follow a new pair of
 * notes within about a second (three time constants ≈ 95 %). */
export const CROSSOVER_GLIDE_MS = 300

/* ms — how long the split holds its place after the duet stops before it
 * glides back to rest. Longer than a breath between phrases, so a singer
 * breathing doesn't send the split back to where it fails for this pair. */
export const CROSSOVER_RELAX_AFTER_MS = 2000

export type AdaptiveCrossover = {
  /* Fractional MIDI note, so the split can sit between two semitones */
  midi: number
  /* ms since both lanes last held voices far enough apart to split between */
  msSinceDuet: number
}

export type CrossoverStepInput = {
  /* The lanes' pitches after every gate, so an artefact never moves the split */
  lowHz: number | null
  highHz: number | null
  /* restCrossoverMidi of the selected range */
  restMidi: number
  elapsedMs: number
}

/*
 * Halfway between the two voices, in semitones, or null when there aren't two
 * voices far enough apart. Halfway in MIDI is the geometric mean in Hz, which
 * puts each voice the same number of semitones from the split, so each band
 * attenuates the other voice by the same amount.
 */
function duetMidpointMidi(
  lowHz: number | null,
  highHz: number | null,
): number | null {
  if (lowHz === null || highHz === null) return null

  const lowMidi = frequencyToMidi(lowHz)
  const highMidi = frequencyToMidi(highHz)
  if (highMidi - lowMidi < CROSSOVER_MIN_GAP_SEMITONES) return null

  return (lowMidi + highMidi) / 2
}

/*
 * One frame of the adaptive split.
 *
 * A fixed split at the middle of the range only works when the voices sit on
 * either side of it, about an octave apart. A man on C4 and a woman on G4
 * fail: the man sits on the split itself, so he is just as loud in the high
 * band as in the low one. Centring the split between the two voices gives each
 * band the most separation that interval allows.
 *
 * The split only moves once both lanes already report a voice, so it can't
 * rescue a pair the rest position never hears. It refines a duet the bands
 * can already roughly tell apart, which is the common case: one lane
 * flickering while the other holds.
 */
export function stepCrossover(
  current: AdaptiveCrossover,
  input: CrossoverStepInput,
): AdaptiveCrossover {
  const duetMidi = duetMidpointMidi(input.lowHz, input.highHz)
  const msSinceDuet =
    duetMidi === null ? current.msSinceDuet + input.elapsedMs : 0

  let target = duetMidi
  if (target === null) {
    target =
      msSinceDuet >= CROSSOVER_RELAX_AFTER_MS ? input.restMidi : current.midi
  }

  /* Exponential glide that depends on elapsed time, so the speed is the same
   * at 60 Hz and 120 Hz frame rates */
  const glide = 1 - Math.exp(-input.elapsedMs / CROSSOVER_GLIDE_MS)

  return {
    midi: current.midi + (target - current.midi) * glide,
    msSinceDuet,
  }
}

/*
 * Removes every harmonic of one voice from a frame and leaves whatever else is
 * sounding: one singer taken out of the band the other singer is read in.
 *
 * Mostly the high band needs it: the crossover filters remove the low voice's
 * fundamental from the high band, but not its overtones. A sung "ah" puts most
 * of its energy into those overtones (its formants sit around 700–1200 Hz),
 * so the high band stays periodic at the LOW voice's period. pitchy then reads
 * the low voice, or the two voices' common subharmonic, never the high one,
 * and isPitchInBand rightly drops it. Measured with a real second singer and
 * with formant-shaped test tones: A3 + C5 read A3 in the low lane and nothing
 * in the high lane, frame after frame. The low band can need it the other way
 * round: a high voice close to the split leaks into it, and the detector
 * locks onto the pair's common subharmonic (G3 + E4 read as C2).
 *
 * The fix is de Cheveigné's harmonic cancellation: subtract the signal
 * delayed by one period of the voice to remove, y[n] = x[n] − x[n − T]. That
 * comb filter has a zero at every multiple of 1/T, so that voice's whole
 * harmonic series cancels at once, while a second voice at an unrelated pitch
 * passes (gain 2·|sin(π·f·T)|, up to +6 dB). The period is rarely a whole
 * number of samples, so the delayed sample is interpolated linearly; cubic
 * interpolation measured no better on voices.
 *
 * What it can't do: a second voice on an exact multiple of the first (an
 * octave, a twelfth) cancels with it. Real singers escape that partly, since
 * each has their own vibrato; steady oscillators don't. So the caller only
 * cancels when the unprocessed frame gives nothing usable.
 *
 * `output` is filled from the newest end of `source`: source must hold at
 * least one period more history than output is long. Returns false, leaving
 * output untouched, when it doesn't. Allocation-free, since this runs on every
 * animation frame.
 */
export function cancelHarmonics(
  source: Float32Array,
  fundamentalHz: number,
  sampleRate: number,
  output: Float32Array,
): boolean {
  const periodSamples = sampleRate / fundamentalHz
  const offset = source.length - output.length
  if (!(periodSamples > 0) || offset - periodSamples < 0) return false

  for (let i = 0; i < output.length; i++) {
    const delayed = offset + i - periodSamples
    const index = Math.floor(delayed)
    const fraction = delayed - index
    const delayedSample =
      source[index] + fraction * (source[index + 1] - source[index])

    output[i] = source[offset + i] - delayedSample
  }

  return true
}

/* Loudness of one time-domain frame. */
export function rootMeanSquare(buffer: Float32Array): number {
  if (buffer.length === 0) return 0

  let sumOfSquares = 0
  for (let i = 0; i < buffer.length; i++) {
    sumOfSquares += buffer[i] * buffer[i]
  }

  return Math.sqrt(sumOfSquares / buffer.length)
}

/* The buffer's loudest sample, 0–1: at 1 the mic has cut the sound off. */
export function findPeak(buffer: Float32Array): number {
  let peak = 0
  for (const sample of buffer) peak = Math.max(peak, Math.abs(sample))

  return peak
}

/* Amplitude ratio in dB. -Infinity when there is no reference signal at all. */
export function relativeEnergyDb(
  bandRms: number,
  referenceRms: number,
): number {
  if (referenceRms <= 0) return bandRms > 0 ? Infinity : -Infinity
  if (bandRms <= 0) return -Infinity

  // 20·log₁₀ — amplitude ratio, not power, since RMS is an amplitude
  return 20 * Math.log10(bandRms / referenceRms)
}

/* True when candidateHz sits on the 2nd, 3rd or 4th harmonic of fundamentalHz,
 * within the tolerance window. */
export function isHarmonicOf(
  candidateHz: number,
  fundamentalHz: number,
): boolean {
  if (candidateHz <= 0 || fundamentalHz <= 0) return false

  return TESTED_HARMONICS.some((harmonic) => {
    // 1200·log₂ ratio = the interval between the two pitches, in cents
    const cents = Math.abs(
      1200 * Math.log2(candidateHz / (fundamentalHz * harmonic)),
    )

    return cents <= HARMONIC_MATCH_TOLERANCE_CENTS
  })
}

/*
 * Whether a detected pitch plausibly belongs to the band it was found in.
 *
 * This is the gate that makes band-splitting work at all, and it is not
 * optional. Filtering removes a voice's FUNDAMENTAL from the other band but
 * cannot remove its harmonics, which are spread across the whole spectrum — and
 * an autocorrelation detector reconstructs the fundamental from those harmonics
 * alone (the "missing fundamental" effect). So a man singing C3 makes the HIGH
 * band report C3, not silence. Measured, not theorised: without this check a
 * solo singer draws two lines on the same note.
 *
 * The mirror case is a solo high voice leaving a faint but still-periodic
 * residue in the low band, which reports the high voice's own pitch.
 *
 * A pitch below the crossover cannot be a high-band voice, and one above it
 * cannot be a low-band voice. That single constraint kills both artefacts.
 */
export function isPitchInBand(
  pitchHz: number,
  crossoverHz: number,
  band: 'low' | 'high',
): boolean {
  if (pitchHz <= 0) return false

  const margin = Math.pow(2, BAND_EDGE_MARGIN_SEMITONES / 12)

  return band === 'low'
    ? pitchHz <= crossoverHz * margin
    : pitchHz >= crossoverHz / margin
}

export type HighLaneGateInput = {
  highHz: number | null
  lowHz: number | null
  highRms: number
  lowRms: number
}

/*
 * Whether the high band's detected pitch is a real second singer worth drawing.
 *
 * An unrelated pitch is always shown — two people singing a fifth apart is
 * unambiguous. A harmonically-related pitch is shown only when the high band
 * carries comparable energy, which is what separates "a woman is singing C4"
 * from "a man singing C3 has a bright 2nd harmonic".
 */
export function shouldShowHighLane(input: HighLaneGateInput): boolean {
  const { highHz, lowHz, highRms, lowRms } = input
  if (highHz === null) return false

  /* Nothing but room tone up there. */
  if (highRms < BAND_SILENCE_RMS) return false

  /* No low voice to be a harmonic of, so it stands on its own. */
  if (lowHz === null) return true

  if (!isHarmonicOf(highHz, lowHz)) return true

  return relativeEnergyDb(highRms, lowRms) >= HARMONIC_ENERGY_FLOOR_DB
}
