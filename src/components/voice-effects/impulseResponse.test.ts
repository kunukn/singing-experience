import { describe, expect, test } from 'vitest'

import { createImpulseResponse } from './impulseResponse'

const SAMPLE_RATE = 8000

function rms(samples: Float32Array) {
  let energy = 0
  for (const sample of samples) energy += sample * sample

  return Math.sqrt(energy / samples.length)
}

describe('createImpulseResponse', () => {
  test('rings for the asked time and fades about 60 dB by the end', () => {
    const impulse = createImpulseResponse(SAMPLE_RATE, 2)
    const tenth = Math.floor(impulse.length / 10)
    const start = impulse.subarray(tenth, 2 * tenth)
    const end = impulse.subarray(impulse.length - tenth)
    const dropDb = 20 * Math.log10(rms(start) / rms(end))

    expect(impulse.length / SAMPLE_RATE).toBeGreaterThanOrEqual(2)
    expect(impulse.length / SAMPLE_RATE).toBeLessThan(2.1)
    expect(dropDb).toBeGreaterThan(40)
  })

  test('a longer hall rings longer', () => {
    const short = createImpulseResponse(SAMPLE_RATE, 1)
    const long = createImpulseResponse(SAMPLE_RATE, 3)
    const atOneSecond = (impulse: Float32Array) =>
      rms(impulse.subarray(SAMPLE_RATE, SAMPLE_RATE + SAMPLE_RATE / 10))

    expect(atOneSecond(long)).toBeGreaterThan(atOneSecond(short) * 10)
  })
})
