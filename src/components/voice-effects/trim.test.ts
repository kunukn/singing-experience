import { describe, expect, test } from 'vitest'

import { trimSamples } from './trim'

/* One sample per ms keeps the windows easy to read */
const SAMPLE_RATE = 1000

function steadyTake(lengthMs: number, level = 0.5) {
  return {
    samples: new Float32Array(lengthMs).fill(level),
    sampleRate: SAMPLE_RATE,
  }
}

describe('trimSamples', () => {
  test('should keep only the part between the handles', () => {
    const source = {
      samples: Float32Array.from({ length: 1000 }, (_, i) => i / 1000),
      sampleRate: SAMPLE_RATE,
    }

    const { samples } = trimSamples(source, { startMs: 200, endMs: 500 })

    expect(samples.length).toBe(300)
    /* Past the fade, the samples are the take's own: 350 ms in is index 150 */
    expect(samples[150]).toBeCloseTo(0.35)
  })

  test('should leave the cached take untouched', () => {
    const source = steadyTake(1000)

    trimSamples(source, { startMs: 200, endMs: 500 })

    expect(source.samples.every((sample) => sample === 0.5)).toBe(true)
  })

  test('should fade in and out at each cut so it does not click', () => {
    const { samples } = trimSamples(steadyTake(1000), {
      startMs: 200,
      endMs: 500,
    })

    expect(samples[0]).toBe(0)
    expect(samples.at(-1)).toBe(0)
    expect(samples[150]).toBe(0.5)
  })

  test('should not fade an end that was not cut', () => {
    const { samples } = trimSamples(steadyTake(1000), {
      startMs: 0,
      endMs: 1000,
    })

    expect(samples[0]).toBe(0.5)
    expect(samples.at(-1)).toBe(0.5)
  })
})
