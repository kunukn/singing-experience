import { PitchDetector } from 'pitchy'
import { describe, expect, it, test } from 'vitest'
import { midiToFrequency } from '@/utils/noteUtils'
import {
  BAND_SILENCE_RMS,
  cancelHarmonics,
  CROSSOVER_GLIDE_MS,
  CROSSOVER_MIN_GAP_SEMITONES,
  CROSSOVER_RELAX_AFTER_MS,
  type AdaptiveCrossover,
  type CrossoverStepInput,
  HARMONIC_ENERGY_FLOOR_DB,
  HARMONIC_MATCH_TOLERANCE_CENTS,
  isHarmonicOf,
  isPitchInBand,
  relativeEnergyDb,
  restCrossoverMidi,
  rootMeanSquare,
  shouldShowHighLane,
  stepCrossover,
} from './duetBandSplit'

const C3 = midiToFrequency(48)
const C4 = midiToFrequency(60)
/* A whole tone above C3's 2nd harmonic — 200 cents clear of every overtone, so
 * it can only be a second singer. (G4 would NOT do: it is C3's 3rd harmonic.) */
const D4 = midiToFrequency(62)

/* A frame loud enough to clear BAND_SILENCE_RMS in the gate tests. */
const AUDIBLE_RMS = 0.08

describe('restCrossoverMidi', () => {
  test('splits the "Men & Women" duet range at C4', () => {
    /* C3–C5 (48–72) — the midpoint is exactly C4, the boundary between a
     * comfortable male and a comfortable female octave. */
    expect(restCrossoverMidi(48, 72)).toBe(60)
  })

  test('splits the choir range at its midpoint', () => {
    /* E2–C6 (40–84) — midpoint 62 = D4. */
    expect(restCrossoverMidi(40, 84)).toBe(62)
  })

  test('lands between semitones for a span with no middle note', () => {
    /* Alto–Soprano F3–C6 (53–84) — a quarter tone above G♯4. */
    expect(restCrossoverMidi(53, 84)).toBe(68.5)
  })
})

describe('rootMeanSquare', () => {
  it('is zero for silence', () => {
    expect(rootMeanSquare(new Float32Array(64))).toBe(0)
  })

  it('is the amplitude for a constant signal', () => {
    expect(rootMeanSquare(new Float32Array(64).fill(0.5))).toBeCloseTo(0.5, 6)
  })

  it('ignores sign', () => {
    expect(
      rootMeanSquare(new Float32Array([0.5, -0.5, 0.5, -0.5])),
    ).toBeCloseTo(0.5, 6)
  })

  it('is zero for an empty buffer', () => {
    expect(rootMeanSquare(new Float32Array(0))).toBe(0)
  })
})

describe('relativeEnergyDb', () => {
  it('is 0 dB for equal levels', () => {
    expect(relativeEnergyDb(0.08, 0.08)).toBeCloseTo(0, 6)
  })

  it('is -6 dB for half the amplitude', () => {
    expect(relativeEnergyDb(0.04, 0.08)).toBeCloseTo(-6.02, 1)
  })

  it('is -Infinity when the band is silent', () => {
    expect(relativeEnergyDb(0, 0.08)).toBe(-Infinity)
  })

  it('is -Infinity when both are silent', () => {
    expect(relativeEnergyDb(0, 0)).toBe(-Infinity)
  })
})

describe('isHarmonicOf', () => {
  it('matches the 2nd, 3rd and 4th harmonics', () => {
    expect(isHarmonicOf(C3 * 2, C3)).toBe(true)
    expect(isHarmonicOf(C3 * 3, C3)).toBe(true)
    expect(isHarmonicOf(C3 * 4, C3)).toBe(true)
  })

  test('tolerates a slightly flat or sharp singer', () => {
    /* 5 cents inside HARMONIC_MATCH_TOLERANCE_CENTS, on either side */
    const inside = HARMONIC_MATCH_TOLERANCE_CENTS - 5

    expect(isHarmonicOf(C3 * 2 * Math.pow(2, inside / 1200), C3)).toBe(true)
    expect(isHarmonicOf(C3 * 2 * Math.pow(2, -inside / 1200), C3)).toBe(true)
  })

  test('rejects a pitch just outside the tolerance window', () => {
    /* 5 cents past HARMONIC_MATCH_TOLERANCE_CENTS */
    const outside = HARMONIC_MATCH_TOLERANCE_CENTS + 5

    expect(isHarmonicOf(C3 * 2 * Math.pow(2, outside / 1200), C3)).toBe(false)
  })

  it('rejects a non-harmonic interval', () => {
    /* A major seventh above the 2nd harmonic — a real second voice, not an
     * overtone of the first. */
    expect(isHarmonicOf(midiToFrequency(71), C3)).toBe(false)
  })

  it('rejects the unison — only overtones count', () => {
    expect(isHarmonicOf(C3, C3)).toBe(false)
  })

  it('rejects non-positive frequencies', () => {
    expect(isHarmonicOf(0, C3)).toBe(false)
    expect(isHarmonicOf(C4, 0)).toBe(false)
  })
})

describe('isPitchInBand', () => {
  /* The "Men & Women" range splits at C4. */
  const crossover = midiToFrequency(restCrossoverMidi(48, 72))

  it('accepts a pitch on its own side of the crossover', () => {
    expect(isPitchInBand(C3, crossover, 'low')).toBe(true)
    expect(isPitchInBand(midiToFrequency(72), crossover, 'high')).toBe(true)
  })

  it('rejects the low voice reconstructed in the high band', () => {
    /* The measured failure this gate exists for: a man singing C3 makes the
     * highpassed band report C3, rebuilt from harmonics the filter cannot
     * remove. Without this, a solo singer draws two lines on the same note. */
    expect(isPitchInBand(C3, crossover, 'high')).toBe(false)
  })

  it('rejects the high voice leaking into the low band', () => {
    /* Mirror case: a solo C5 leaves a faint but periodic residue below the
     * crossover, which the low detector happily reports as C5. */
    expect(isPitchInBand(midiToFrequency(72), crossover, 'low')).toBe(false)
  })

  it('allows a semitone of slack at the crossover itself', () => {
    /* The filters are not brick walls, so a voice sitting on C4 is detectable
     * a little either side of it in both bands. */
    expect(isPitchInBand(midiToFrequency(61), crossover, 'low')).toBe(true)
    expect(isPitchInBand(midiToFrequency(59), crossover, 'high')).toBe(true)
    expect(isPitchInBand(midiToFrequency(62), crossover, 'low')).toBe(false)
    expect(isPitchInBand(midiToFrequency(58), crossover, 'high')).toBe(false)
  })

  it('rejects non-positive frequencies', () => {
    expect(isPitchInBand(0, crossover, 'low')).toBe(false)
    expect(isPitchInBand(-1, crossover, 'high')).toBe(false)
  })
})

describe('shouldShowHighLane', () => {
  it('hides the lane when the high band has no pitch', () => {
    expect(
      shouldShowHighLane({
        highHz: null,
        lowHz: C3,
        highRms: AUDIBLE_RMS,
        lowRms: AUDIBLE_RMS,
      }),
    ).toBe(false)
  })

  it('hides the lane when the high band is only room tone', () => {
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: null,
        highRms: BAND_SILENCE_RMS / 2,
        lowRms: 0,
      }),
    ).toBe(false)
  })

  it('shows a high pitch when nobody is singing low', () => {
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: null,
        highRms: AUDIBLE_RMS,
        lowRms: 0,
      }),
    ).toBe(true)
  })

  it('shows a non-harmonic interval regardless of level', () => {
    /* D4 sits 200 cents off C3's every overtone, so no amount of quietness
     * makes it explainable as a harmonic — it is a second singer. */
    expect(
      shouldShowHighLane({
        highHz: D4,
        lowHz: C3,
        highRms: 0.01,
        lowRms: AUDIBLE_RMS,
      }),
    ).toBe(true)
  })

  it('still treats a twelfth as a harmonic — G4 is C3’s 3rd overtone', () => {
    /* The interval a duet is most likely to be mistaken on after the octave. */
    expect(
      shouldShowHighLane({
        highHz: midiToFrequency(67),
        lowHz: C3,
        highRms: 0.01,
        lowRms: AUDIBLE_RMS,
      }),
    ).toBe(false)
  })

  it('shows an octave duet sung at comparable loudness', () => {
    /* A man on C3 and a woman on C4, -2.6 dB apart: the high band carries real
     * energy, so it is a second singer rather than an overtone. */
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: C3,
        highRms: 0.061,
        lowRms: 0.082,
      }),
    ).toBe(true)
  })

  it('hides a solo singer’s own 2nd harmonic', () => {
    /* Same pitches, but the high band sits ~16 dB down — that is C3's overtone
     * leaking past the crossover, not a person. */
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: C3,
        highRms: 0.014,
        lowRms: 0.09,
      }),
    ).toBe(false)
  })

  test('holds the line exactly at the energy floor', () => {
    /* dB to an amplitude ratio is 10^(dB/20), so this is the high-band level
     * sitting exactly HARMONIC_ENERGY_FLOOR_DB under a 0.09 low band. */
    const atFloor = 0.09 * Math.pow(10, HARMONIC_ENERGY_FLOOR_DB / 20)
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: C3,
        highRms: atFloor,
        lowRms: 0.09,
      }),
    ).toBe(true)
    expect(
      shouldShowHighLane({
        highHz: C4,
        lowHz: C3,
        highRms: atFloor * 0.9,
        lowRms: 0.09,
      }),
    ).toBe(false)
  })
})

describe('cancelHarmonics', () => {
  const SAMPLE_RATE = 44100
  /* The duet composable's analysis window, and the history it keeps behind it */
  const FRAME = 2048
  const HISTORY = 4096
  const A3 = midiToFrequency(57)
  const C5 = midiToFrequency(72)

  /* A bright, sawtooth-like voice: twenty harmonics falling at 1/k, the way a
   * vowel's overtones carry more energy than a sine's (none) do. Band-limited,
   * so no harmonic aliases. */
  function brightVoice(hz: number, length = HISTORY): Float32Array {
    const samples = new Float32Array(length)
    for (let harmonic = 1; harmonic <= 20; harmonic++) {
      const step = (2 * Math.PI * hz * harmonic) / SAMPLE_RATE
      for (let i = 0; i < length; i++) {
        samples[i] += Math.sin(step * i) / harmonic
      }
    }

    return samples
  }

  function mix(a: Float32Array, b: Float32Array): Float32Array {
    return a.map((sample, i) => sample + b[i])
  }

  test('cancels a bright voice whose period is not a whole number of samples', () => {
    /* A3 lasts 200.45 samples at 44.1 kHz: skipping the interpolation and
     * delaying a whole 200 leaves its upper harmonics standing. */
    const voice = brightVoice(A3)
    const output = new Float32Array(FRAME)

    expect(cancelHarmonics(voice, A3, SAMPLE_RATE, output)).toBe(true)

    const levelDb = relativeEnergyDb(
      rootMeanSquare(output),
      rootMeanSquare(voice.subarray(HISTORY - FRAME)),
    )
    expect(levelDb).toBeLessThan(-40)
  })

  test('lets the second singer through, so the detector hears them', () => {
    /* The duet that read A3 alone in the Voice Tuner: both voices bright, and
     * the low one's overtones hiding the high one. */
    const output = new Float32Array(FRAME)
    cancelHarmonics(
      mix(brightVoice(A3), brightVoice(C5)),
      A3,
      SAMPLE_RATE,
      output,
    )

    const [pitch, clarity] = PitchDetector.forFloat32Array(FRAME).findPitch(
      output,
      SAMPLE_RATE,
    )
    const cents = 1200 * Math.log2(pitch / C5)
    expect(Math.abs(cents)).toBeLessThan(10)
    expect(clarity).toBeGreaterThan(0.9)
  })

  test('leaves the output alone when the history is shorter than one period', () => {
    /* 100 samples of history behind the frame, half of A3's period */
    const output = new Float32Array(FRAME).fill(0.25)

    expect(
      cancelHarmonics(brightVoice(A3, FRAME + 100), A3, SAMPLE_RATE, output),
    ).toBe(false)
    expect(output.every((sample) => sample === 0.25)).toBe(true)
  })
})

describe('stepCrossover', () => {
  /* ~60 Hz animation frames */
  const FRAME_MS = 16

  /* The "Men & Women" range rests at C4. */
  const REST_MIDI = restCrossoverMidi(48, 72)
  const G4 = midiToFrequency(67)

  const atRest: AdaptiveCrossover = { midi: REST_MIDI, msSinceDuet: 0 }

  function runFrames(
    start: AdaptiveCrossover,
    durationMs: number,
    lanes: Pick<CrossoverStepInput, 'lowHz' | 'highHz'>,
  ): AdaptiveCrossover {
    let crossover = start
    for (let elapsed = 0; elapsed < durationMs; elapsed += FRAME_MS) {
      crossover = stepCrossover(crossover, {
        ...lanes,
        restMidi: REST_MIDI,
        elapsedMs: FRAME_MS,
      })
    }

    return crossover
  }

  test('settles halfway between a man on C4 and a woman on G4', () => {
    /* The case the fixed split fails: the man sits on C4, the split itself.
     * Halfway between midi 60 and 67 is 63.5, a quarter tone above D♯4. */
    const settled = runFrames(atRest, 3000, { lowHz: C4, highHz: G4 })

    expect(settled.midi).toBeCloseTo(63.5, 2)
  })

  test('glides rather than jumping on a single frame', () => {
    const afterOneFrame = runFrames(atRest, FRAME_MS, {
      lowHz: C4,
      highHz: G4,
    })

    expect(afterOneFrame.midi).toBeGreaterThan(REST_MIDI)
    expect(afterOneFrame.midi).toBeLessThan(REST_MIDI + 0.5)
  })

  test('is about two-thirds of the way there after one glide time constant', () => {
    /* Halfway between C4 and G4 is 3.5 semitones above rest; 1 − 1/e ≈ 63 % */
    const afterGlide = runFrames(atRest, CROSSOVER_GLIDE_MS, {
      lowHz: C4,
      highHz: G4,
    })

    expect(afterGlide.midi - REST_MIDI).toBeCloseTo(3.5 * 0.632, 1)
  })

  test('holds its place while one singer breathes', () => {
    const adapted = runFrames(atRest, 3000, { lowHz: C4, highHz: G4 })
    const duringBreath = runFrames(adapted, CROSSOVER_RELAX_AFTER_MS - 100, {
      lowHz: C4,
      highHz: null,
    })

    expect(duringBreath.midi).toBeCloseTo(adapted.midi, 6)
  })

  test('returns to rest once the duet has stopped', () => {
    const adapted = runFrames(atRest, 3000, { lowHz: C4, highHz: G4 })
    const afterDuet = runFrames(adapted, CROSSOVER_RELAX_AFTER_MS + 3000, {
      lowHz: null,
      highHz: null,
    })

    expect(afterDuet.midi).toBeCloseTo(REST_MIDI, 2)
  })

  test('starts the relax countdown again when the second voice returns', () => {
    const adapted = runFrames(atRest, 3000, { lowHz: C4, highHz: G4 })
    const almostRelaxed = runFrames(adapted, CROSSOVER_RELAX_AFTER_MS - 100, {
      lowHz: C4,
      highHz: null,
    })
    const rejoined = runFrames(almostRelaxed, FRAME_MS, {
      lowHz: C4,
      highHz: G4,
    })
    const nextBreath = runFrames(rejoined, CROSSOVER_RELAX_AFTER_MS - 100, {
      lowHz: C4,
      highHz: null,
    })

    expect(nextBreath.midi).toBeCloseTo(adapted.midi, 2)
  })

  test('stays put when both lanes hear one voice on the split', () => {
    /* A solo voice on C4 passes both bands' semitone of slack; following that
     * "pair" would park the split on the solo voice. */
    const held = runFrames(atRest, 3000, {
      lowHz: C4,
      highHz: midiToFrequency(60 + CROSSOVER_MIN_GAP_SEMITONES - 1),
    })

    expect(held.midi).toBe(REST_MIDI)
  })

  test('follows voices exactly the minimum gap apart', () => {
    const settled = runFrames(atRest, 3000, {
      lowHz: C4,
      highHz: midiToFrequency(60 + CROSSOVER_MIN_GAP_SEMITONES),
    })

    expect(settled.midi).toBeCloseTo(60 + CROSSOVER_MIN_GAP_SEMITONES / 2, 2)
  })

  test('moves at the same speed regardless of frame rate', () => {
    /* 120 Hz and 30 Hz frames over the same 300 ms */
    const step = (elapsedMs: number, frames: number) => {
      let crossover = atRest
      for (let i = 0; i < frames; i++) {
        crossover = stepCrossover(crossover, {
          lowHz: C4,
          highHz: G4,
          restMidi: REST_MIDI,
          elapsedMs,
        })
      }

      return crossover.midi
    }

    expect(step(300 / 36, 36)).toBeCloseTo(step(300 / 9, 9), 6)
  })
})
