import { describe, expect, test } from 'vitest'

import {
  createFrameTracker,
  createPitchTrack,
} from '@/components/song-analyser/pitchTrack'

import {
  findPitchTrack,
  findRetuneTargets,
  planCartoonShift,
  retune,
  type RetuneOptions,
} from './autotune'

/* Two rates, like the app: the pitch is found at one and the take retuned at
 * another, so a mix-up between the two would show. */
const TRACK_RATE = 11025
const SOURCE_RATE = 16000

function createTone(hz: number, seconds: number, sampleRate: number) {
  return {
    samples: Float32Array.from(
      { length: Math.round(seconds * sampleRate) },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / sampleRate),
    ),
    sampleRate,
  }
}

/* The loudest frequency in the middle half, scanning a DFT 1 Hz at a time */
function measureHz(samples: Float32Array, sampleRate: number) {
  const middle = samples.subarray(
    Math.floor(samples.length / 4),
    Math.floor((samples.length * 3) / 4),
  )
  let loudestHz = 0
  let loudestPower = 0
  for (let hz = 300; hz <= 600; hz++) {
    let real = 0
    let imaginary = 0
    for (let i = 0; i < middle.length; i++) {
      const phase = (2 * Math.PI * hz * i) / sampleRate
      real += middle[i] * Math.cos(phase)
      imaginary += middle[i] * Math.sin(phase)
    }
    const power = real * real + imaginary * imaginary
    if (power > loudestPower) {
      loudestPower = power
      loudestHz = hz
    }
  }

  return loudestHz
}

const AUTOTUNE: RetuneOptions = { isAutotuneOn: true, transpose: 0 }

function retuneTone(hz: number, options: RetuneOptions = AUTOTUNE) {
  return retune(
    createTone(hz, 1, SOURCE_RATE),
    findPitchTrack(createTone(hz, 1, TRACK_RATE)),
    options,
  )
}

describe('autotune', () => {
  test.each([
    { sungHz: 452, expectedHz: 440 }, // A4 a little sharp
    { sungHz: 430, expectedHz: 440 }, // A4 a little flat
    { sungHz: 503, expectedHz: 493.9 }, // B4 sharp
  ])(
    'snaps $sungHz Hz to the nearest note, $expectedHz Hz',
    ({ sungHz, expectedHz }) => {
      const tuned = retuneTone(sungHz)

      expect(Math.abs(measureHz(tuned, SOURCE_RATE) - expectedHz)).toBeLessThan(
        2,
      )
    },
  )

  /* Not sample for sample: the tracker reads 440 Hz as 439.8 or so, and
   * PSOLA then repeats a grain now and then. To the ear it's the same note. */
  test('leaves a note sung in tune almost as it was', () => {
    const sung = createTone(440, 1, SOURCE_RATE).samples
    const tuned = retuneTone(440)
    let product = 0
    let sungEnergy = 0
    let tunedEnergy = 0
    for (let i = 0; i < sung.length; i++) {
      product += sung[i] * tuned[i]
      sungEnergy += sung[i] * sung[i]
      tunedEnergy += tuned[i] * tuned[i]
    }

    expect(product / Math.sqrt(sungEnergy * tunedEnergy)).toBeGreaterThan(0.98)
  })

  test('keeps the timing: same length, silence stays silent', () => {
    const silence = new Float32Array(SOURCE_RATE / 2)
    const note = createTone(452, 1, SOURCE_RATE).samples
    const source = new Float32Array(silence.length + note.length)
    source.set(note, silence.length)
    const trackNote = createTone(452, 1, TRACK_RATE).samples
    const track = new Float32Array(TRACK_RATE / 2 + trackNote.length)
    track.set(trackNote, TRACK_RATE / 2)

    const tuned = retune(
      { samples: source, sampleRate: SOURCE_RATE },
      findPitchTrack({ samples: track, sampleRate: TRACK_RATE }),
      { isAutotuneOn: true, transpose: -3 },
    )

    expect(tuned).toHaveLength(source.length)
    expect(
      Math.max(...tuned.subarray(0, silence.length - 400).map(Math.abs)),
    ).toBe(0)
  })
})

describe('retune - transpose', () => {
  test.each([
    { transpose: 3, expectedHz: 523.3 }, // A4 up a minor third to C5
    { transpose: -5, expectedHz: 329.6 }, // A4 down a fourth to E4
  ])(
    'moves 440 Hz by $transpose semitones to $expectedHz Hz',
    ({ transpose, expectedHz }) => {
      const moved = retuneTone(440, { isAutotuneOn: false, transpose })

      expect(Math.abs(measureHz(moved, SOURCE_RATE) - expectedHz)).toBeLessThan(
        2,
      )
    },
  )

  /* Without autotune the note keeps how far off it was: 452 Hz is about 47
   * cents sharp of A4, so two semitones up stays 47 cents sharp of B4 */
  test('keeps the sung tuning when autotune is off', () => {
    const moved = retuneTone(452, { isAutotuneOn: false, transpose: 2 })

    expect(Math.abs(measureHz(moved, SOURCE_RATE) - 507.4)).toBeLessThan(2)
  })

  test('snaps to the nearest note and then moves it when autotune is on', () => {
    const moved = retuneTone(452, { isAutotuneOn: true, transpose: 2 })

    expect(Math.abs(measureHz(moved, SOURCE_RATE) - 493.9)).toBeLessThan(2)
  })
})

describe('findRetuneTargets', () => {
  /* 452 Hz is A4 (MIDI 69) about 47 cents sharp */
  test('pairs each sung frame with the semitone it is snapped to', () => {
    const tone = createTone(452, 1, TRACK_RATE)
    const track = createPitchTrack(tone)
    createFrameTracker(tone, track)(0, track.frameCount)

    const { sungMidi, targetMidi } = findRetuneTargets(track)
    const middle = Math.floor(track.frameCount / 2)

    expect(targetMidi[middle]).toBe(69)
    expect(sungMidi[middle]).toBeCloseTo(69.47, 1)
  })

  test('marks silence as not sung', () => {
    const silence = {
      samples: new Float32Array(TRACK_RATE),
      sampleRate: TRACK_RATE,
    }
    const track = createPitchTrack(silence)
    createFrameTracker(silence, track)(0, track.frameCount)

    const { sungMidi, targetMidi } = findRetuneTargets(track)

    expect(sungMidi.every(Number.isNaN)).toBe(true)
    expect(targetMidi.every(Number.isNaN)).toBe(true)
  })
})

describe('planCartoonShift', () => {
  /* A second of silence, then a second of A4 */
  function createSilenceThenTone() {
    const tone = createTone(440, 1, TRACK_RATE)
    const samples = new Float32Array(2 * TRACK_RATE)
    samples.set(tone.samples, TRACK_RATE)

    return findPitchTrack({ samples, sampleRate: TRACK_RATE })
  }

  const at = (
    { hopMs, semitones }: { hopMs: number; semitones: Float32Array },
    ms: number,
  ) => semitones[Math.round(ms / hopMs)]

  /* The retune leaves what isn't sung alone, so Voice must too, or the
   * shifter would move its pitch with nothing to take it back */
  test('should move by Voice only where a note is sung', () => {
    const curve = planCartoonShift(createSilenceThenTone(), {
      keySemitones: 0,
      voiceColour: 3,
      startMs: 0,
      durationMs: 2000,
    })

    expect(at(curve, 500)).toBe(0)
    expect(at(curve, 1500)).toBe(3)
  })

  test('should move everything by a cartoon key change, Voice on top', () => {
    const curve = planCartoonShift(createSilenceThenTone(), {
      keySemitones: 5,
      voiceColour: -2,
      startMs: 0,
      durationMs: 2000,
    })

    expect(at(curve, 500)).toBe(5)
    expect(at(curve, 1500)).toBe(3)
  })

  test('should line up with the part kept, not the start of the take', () => {
    const curve = planCartoonShift(createSilenceThenTone(), {
      keySemitones: 0,
      voiceColour: 3,
      startMs: 1000,
      durationMs: 1000,
    })

    expect(at(curve, 500)).toBe(3)
  })

  test('should leave a take with no pitch found to the key alone', () => {
    const track = findPitchTrack({
      samples: new Float32Array(TRACK_RATE),
      sampleRate: TRACK_RATE,
    })
    const curve = planCartoonShift(track, {
      keySemitones: 0,
      voiceColour: 4,
      startMs: 0,
      durationMs: 1000,
    })

    expect(curve.semitones.every((semitones) => semitones === 0)).toBe(true)
  })
})
