import { describe, expect, test } from 'vitest'

import { findSoundSpan, trimSilence } from './trimSilence'

/* Low, so the sample counts below stay readable: 1 sample per ms. */
const SAMPLE_RATE = 1000
/*
 * In radians. The 100 Hz wave repeats every 10 samples, and cuts land on
 * multiples of 10: starting it at 0 would put a zero crossing under every cut,
 * so the ends would read 0 with or without a fade.
 */
const WAVE_PHASE = 1

function buildTake(parts: { ms: number; amplitude: number }[]) {
  const samples: number[] = []
  for (const { ms, amplitude } of parts) {
    for (let i = 0; i < ms; i++) {
      samples.push(
        amplitude *
          Math.sin((2 * Math.PI * 100 * i) / SAMPLE_RATE + WAVE_PHASE),
      )
    }
  }

  return Float32Array.from(samples)
}

const quiet = (ms: number) => ({ ms, amplitude: 0.001 })
const sung = (ms: number) => ({ ms, amplitude: 0.5 })

describe('trimSilence', () => {
  test('finds the singing with a lead-in before and a tail after', () => {
    const take = buildTake([quiet(2000), sung(1000), quiet(2000)])

    expect(findSoundSpan(take, SAMPLE_RATE)).toEqual({
      startSample: 2000 - 150,
      endSample: 3000 + 250,
    })
  })

  test('ignores a short tap before the singing', () => {
    const take = buildTake([quiet(500), sung(30), quiet(1500), sung(1000)])

    expect(findSoundSpan(take, SAMPLE_RATE)?.startSample).toBe(2030 - 150)
  })

  test('stops the padding at the edges of the take', () => {
    const take = buildTake([quiet(50), sung(1000), quiet(100)])

    expect(findSoundSpan(take, SAMPLE_RATE)).toEqual({
      startSample: 0,
      endSample: take.length,
    })
  })

  test('keeps the soft parts of a voice on a quiet mic', () => {
    /* Levels from a real iPad take: room -77 dB, voice -48 fading to -53 */
    const room = (ms: number) => ({ ms, amplitude: 0.0002 })
    const voice = { ms: 1000, amplitude: 0.0056 }
    const softVoice = { ms: 2000, amplitude: 0.0032 }
    const take = buildTake([
      room(2000),
      softVoice,
      voice,
      softVoice,
      room(2000),
    ])

    expect(findSoundSpan(take, SAMPLE_RATE)).toEqual({
      startSample: 2000 - 150,
      endSample: 7000 + 250,
    })
  })

  test('still trims a long take with only a little singing', () => {
    const take = buildTake([quiet(15000), sung(1000), quiet(4000)])

    expect(findSoundSpan(take, SAMPLE_RATE)).toEqual({
      startSample: 15000 - 150,
      endSample: 16000 + 250,
    })
  })

  test('keeps a take with no clear sound whole', () => {
    const take = buildTake([quiet(3000)])

    expect(trimSilence(take, SAMPLE_RATE)).toHaveLength(take.length)
  })

  test('fades both ends to zero so the cuts do not click', () => {
    const trimmed = trimSilence(
      buildTake([quiet(1000), sung(1000), quiet(1000)]),
      SAMPLE_RATE,
    )

    expect(trimmed).toHaveLength(1400)
    expect(trimmed[0]).toBeCloseTo(0, 6)
    expect(trimmed.at(-1)).toBeCloseTo(0, 6)
  })

  test('leaves the original samples untouched', () => {
    const take = buildTake([quiet(1000), sung(1000), quiet(1000)])
    const original = take.slice()

    trimSilence(take, SAMPLE_RATE)

    expect(take).toEqual(original)
  })
})
