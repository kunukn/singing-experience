import { describe, expect, test } from 'vitest'

import { shiftPitch } from './pitchShift'

const SAMPLE_RATE = 8000

function createSine(hz: number, seconds: number) {
  return Float32Array.from(
    { length: seconds * SAMPLE_RATE },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
  )
}

/* The loudest frequency in the middle second, away from the edges where
 * fewer grains overlap, by scanning a DFT 1 Hz at a time. Zero crossings
 * miscount where grains meet out of phase; the ear, like the DFT, hears the
 * strongest tone. */
function measureHz(samples: Float32Array) {
  const middle = samples.subarray(
    Math.floor(samples.length / 4),
    Math.floor((samples.length * 3) / 4),
  )
  let loudestHz = 0
  let loudestPower = 0
  for (let hz = 50; hz <= 1000; hz++) {
    let real = 0
    let imaginary = 0
    for (let i = 0; i < middle.length; i++) {
      const phase = (2 * Math.PI * hz * i) / SAMPLE_RATE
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

describe('shiftPitch', () => {
  test.each([
    { semitones: 12, expectedHz: 440 },
    { semitones: -12, expectedHz: 110 },
    { semitones: 7, expectedHz: 329.6 },
  ])(
    'moves 220 Hz by $semitones semitones to about $expectedHz Hz',
    ({ semitones, expectedHz }) => {
      const shifted = shiftPitch(createSine(220, 2), SAMPLE_RATE, semitones)

      expect(measureHz(shifted)).toBeGreaterThan(expectedHz * 0.97)
      expect(measureHz(shifted)).toBeLessThan(expectedHz * 1.03)
    },
  )

  test('keeps the timing: same length, and a late note stays late', () => {
    const samples = new Float32Array(2 * SAMPLE_RATE)
    samples.set(createSine(220, 0.5), 1.5 * SAMPLE_RATE)

    const shifted = shiftPitch(samples, SAMPLE_RATE, 12)
    const firstSoundIndex = shifted.findIndex(
      (sample) => Math.abs(sample) > 0.05,
    )

    expect(shifted).toHaveLength(samples.length)
    /* Within one grain (40 ms) of where the note was sung */
    expect(firstSoundIndex / SAMPLE_RATE).toBeGreaterThan(1.45)
  })

  /* Voice's curve: a grain takes the shift at its middle */
  test('follows a curve: each second at its own shift', () => {
    const curve = {
      hopMs: 10,
      semitones: Float32Array.from({ length: 201 }, (_, i) =>
        i < 100 ? 0 : 12,
      ),
    }

    const shifted = shiftPitch(createSine(220, 2), SAMPLE_RATE, curve)

    expect(measureHz(shifted.subarray(0, SAMPLE_RATE))).toBeCloseTo(220, -1)
    expect(measureHz(shifted.subarray(SAMPLE_RATE))).toBeCloseTo(440, -1)
  })
})
