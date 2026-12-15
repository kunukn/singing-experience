import { describe, expect, test } from 'vitest'

import {
  createRecordSurface,
  RECORD_TURN_SECONDS,
  skipGroove,
} from './recordSurface'
import { AMOUNT_MAX, AMOUNT_MIN, AMOUNT_STEP } from './voiceEffects'

const SAMPLE_RATE = 8000
/* The rate the app renders at. At 8 kHz a pop is only 8 samples of noise, and
 * some come out faint by chance. */
const SURFACE_SAMPLE_RATE = 48000
const TURN_LENGTH = Math.round(RECORD_TURN_SECONDS * SAMPLE_RATE)
/* The first level where the needle gets stuck: level 6 of 10 */
const FIRST_SKIP_AMOUNT = 60

/* A tone that keeps rising, so no two moments of the take are alike */
function createRisingTake(seconds: number) {
  const samples = Float32Array.from(
    { length: Math.round(seconds * SAMPLE_RATE) },
    (_, i) => {
      const time = i / SAMPLE_RATE

      return 0.5 * Math.sin(2 * Math.PI * (200 + 5 * time) * time)
    },
  )

  return { samples, sampleRate: SAMPLE_RATE }
}

/* A fifth of the loudest pop: over the hiss, at under a tenth of it. Measured
 * from the pops, so it counts them the same at every loudness. */
function popThreshold(samples: Float32Array) {
  return samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0) / 5
}

/* The share of turns with a pop at the same place, for the place in the turn
 * where they are most regular: near 1 is a tick you can count along to */
function steadiestTick(samples: Float32Array) {
  /* 60 s / 45 turns = 1.3333 s */
  const turnLength = Math.round(1.3333 * SURFACE_SAMPLE_RATE)
  const turnCount = Math.floor(samples.length / turnLength)
  /* 10 ms, a few times a pop's length */
  const placeLength = SURFACE_SAMPLE_RATE * 0.01
  const threshold = popThreshold(samples)
  let steadiest = 0
  for (let place = 0; place < turnLength; place += placeLength) {
    let turnsWithPop = 0
    for (let turn = 0; turn < turnCount; turn++) {
      const start = turn * turnLength + place
      const part = samples.subarray(start, start + placeLength)
      if (part.some((sample) => Math.abs(sample) > threshold)) turnsWithPop++
    }
    steadiest = Math.max(steadiest, turnsWithPop / turnCount)
  }

  return steadiest
}

function countPops(samples: Float32Array) {
  const threshold = popThreshold(samples)
  /* Longer than a pop, so each counts once */
  const gapLength = SURFACE_SAMPLE_RATE * 0.004
  let count = 0
  let lastLoud = -Infinity
  samples.forEach((sample, i) => {
    if (Math.abs(sample) <= threshold) return

    if (i - lastLoud > gapLength) count++
    lastLoud = i
  })

  return count
}

/* Stretches where the take no longer plays what was sung there */
function countSkips(before: Float32Array, after: Float32Array) {
  let count = 0
  let lastChanged = -Infinity
  after.forEach((sample, i) => {
    if (sample === before[i]) return

    if (i - lastChanged > TURN_LENGTH / 2) count++
    lastChanged = i
  })

  return count
}

describe('createRecordSurface', () => {
  test.each([AMOUNT_MIN, AMOUNT_MAX])(
    'should tick at the same places every turn of a 45 rpm record at amount %i',
    (amount) => {
      const surface = createRecordSurface(SURFACE_SAMPLE_RATE, amount)

      expect(steadiestTick(surface)).toBeGreaterThan(0.9)
    },
  )

  test('should have more pops, not only louder ones, the stronger it is', () => {
    const light = createRecordSurface(SURFACE_SAMPLE_RATE, AMOUNT_MIN)
    const strong = createRecordSurface(SURFACE_SAMPLE_RATE, AMOUNT_MAX)

    expect(countPops(strong)).toBeGreaterThan(countPops(light) * 1.5)
  })
})

describe('skipGroove', () => {
  test('should keep every word below level 6', () => {
    const take = createRisingTake(30)
    const { samples } = skipGroove(take, FIRST_SKIP_AMOUNT - AMOUNT_STEP)

    expect(countSkips(take.samples, samples)).toBe(0)
  })

  test('should skip from level 6, and more often at the strongest', () => {
    const take = createRisingTake(30)
    const countAt = (amount: number) =>
      countSkips(take.samples, skipGroove(take, amount).samples)

    expect(countAt(FIRST_SKIP_AMOUNT)).toBeGreaterThan(0)
    expect(countAt(AMOUNT_MAX)).toBeGreaterThan(countAt(FIRST_SKIP_AMOUNT))
  })

  test('should play the last turn again, then go on where the song would be', () => {
    const take = createRisingTake(5)
    const { samples } = skipGroove(take, AMOUNT_MAX)
    const start = samples.findIndex((sample, i) => sample !== take.samples[i])
    /* Between the needle's clicks, which last a few ms */
    const margin = SAMPLE_RATE * 0.02

    expect(samples.length).toBe(take.samples.length)
    expect(samples.slice(start + margin, start + TURN_LENGTH - margin)).toEqual(
      take.samples.slice(start + margin - TURN_LENGTH, start - margin),
    )
    expect(samples.slice(start + TURN_LENGTH + margin)).toEqual(
      take.samples.slice(start + TURN_LENGTH + margin),
    )
  })

  test('should skip in the singing, not in a pause', () => {
    const take = createRisingTake(10)
    /* Sung for the first half only */
    take.samples.fill(0, take.samples.length / 2)
    const { samples } = skipGroove(take, FIRST_SKIP_AMOUNT)
    const start = samples.findIndex((sample, i) => sample !== take.samples[i])

    expect(start).toBeLessThan(take.samples.length / 2 + TURN_LENGTH)
  })

  test('should leave the cached take as it was', () => {
    const take = createRisingTake(30)
    const asSung = take.samples.slice()
    skipGroove(take, AMOUNT_MAX)

    expect(countSkips(asSung, take.samples)).toBe(0)
  })

  test.each([0, 0.5, 2])('should leave a %s s take whole', (seconds) => {
    const take = createRisingTake(seconds)

    expect(skipGroove(take, AMOUNT_MAX).samples).toEqual(take.samples)
  })
})
