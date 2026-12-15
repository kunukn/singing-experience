import { describe, expect, test } from 'vitest'

import { boostQuietTake } from './boostQuietTake'

const SAMPLE_RATE = 1000

function buildTake(parts: { ms: number; amplitude: number }[]) {
  const samples: number[] = []
  for (const { ms, amplitude } of parts) {
    for (let i = 0; i < ms; i++) {
      samples.push(amplitude * Math.sin((2 * Math.PI * 100 * i) / 1000 + 1))
    }
  }

  return Float32Array.from(samples)
}

const boost = (take: Float32Array) => boostQuietTake(take, take, SAMPLE_RATE)

function peakBetween(samples: Float32Array, from: number, to: number) {
  return Math.max(...samples.subarray(from, to).map(Math.abs))
}

/* Levels from a real iPad take: room about -80 dB, voice about -50 dB */
const room = { ms: 1000, amplitude: 0.00014 }
const voice = { ms: 1000, amplitude: 0.0045 }
const softVoice = { ms: 1000, amplitude: 0.00225 }

describe('boostQuietTake', () => {
  test('raises a quiet voice and keeps loud and soft apart', () => {
    const boosted = boost(buildTake([room, voice, softVoice, room]))

    const loudPeak = peakBetween(boosted, 1000, 2000)
    /* -25 dB RMS is a sine with its peak at about 0.08 */
    expect(loudPeak).toBeCloseTo(0.08, 2)
    expect(loudPeak / peakBetween(boosted, 2000, 3000)).toBeCloseTo(2, 2)
  })

  test('leaves a take at a normal level alone', () => {
    const take = buildTake([room, { ms: 1000, amplitude: 0.5 }, room])

    expect(boost(take)).toBe(take)
  })

  test('leaves an empty room alone, also after a mic that starts on zeros', () => {
    const take = buildTake([{ ms: 500, amplitude: 0 }, room, room, room])

    expect(boost(take)).toBe(take)
  })

  test('never raises a loud moment into clipping', () => {
    const shout = { ms: 10, amplitude: 0.3 }
    const boosted = boost(buildTake([room, voice, shout, voice, room]))

    expect(peakBetween(boosted, 0, boosted.length)).toBeLessThan(0.9)
  })

  test('does not change the samples it was given', () => {
    const take = buildTake([room, voice, room])
    const original = take.slice()

    boost(take)

    expect(take).toEqual(original)
  })
})
