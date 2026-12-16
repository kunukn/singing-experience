import { describe, expect, test } from 'vitest'

import { stretchTime } from './timeStretch'

const SAMPLE_RATE = 8000

function createSine(hz: number, seconds: number) {
  return Float32Array.from(
    { length: seconds * SAMPLE_RATE },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
  )
}

/* The loudest frequency in the middle half, away from the edges where fewer
 * grains overlap, by scanning a DFT 1 Hz at a time (as in pitchShift.test) */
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

describe('stretchTime', () => {
  test.each([0.5, 0.75, 1.5, 2])(
    'should play %s times as fast and keep 220 Hz',
    (speed) => {
      const sine = createSine(220, 2)

      const stretched = stretchTime(sine, SAMPLE_RATE, speed)

      expect(stretched.length).toBe(Math.round(sine.length / speed))
      expect(measureHz(stretched)).toBeCloseTo(220, -1)
    },
  )

  test('should keep the level of the voice', () => {
    const stretched = stretchTime(createSine(220, 2), SAMPLE_RATE, 0.5)
    const middle = stretched.subarray(SAMPLE_RATE, SAMPLE_RATE * 3)
    const peak = middle.reduce(
      (max, sample) => Math.max(max, Math.abs(sample)),
      0,
    )

    expect(peak).toBeGreaterThan(0.45)
    expect(peak).toBeLessThan(0.55)
  })

  /* A grain may line up a whole period on instead of in place, which on a
   * sine that doesn't fit the samples exactly moves it a fraction of one */
  test('should leave a take at its own speed nearly as it was', () => {
    const sine = createSine(220, 1)

    const stretched = stretchTime(sine, SAMPLE_RATE, 1)

    for (let i = SAMPLE_RATE / 4; i < (SAMPLE_RATE * 3) / 4; i++) {
      expect(Math.abs(stretched[i] - sine[i])).toBeLessThan(0.05)
    }
  })
})
