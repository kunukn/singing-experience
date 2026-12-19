import { describe, expect, test } from 'vitest'

import {
  CLIPPING_LEVEL,
  createVolumeMeter,
  GOOD_ZONE_END,
  GOOD_ZONE_START,
} from './voiceVolume'

const SILENCE = { rms: 0, peak: 0, isSinging: false }
/* -50 dB, -26 dB and -10 dB, with the peaks a sung note has at each */
const QUIET = { rms: 0.00316, peak: 0.01, isSinging: true }
const GOOD = { rms: 0.05, peak: 0.2, isSinging: true }
const LOUD = { rms: 0.3, peak: 0.9, isSinging: true }
const CUT_OFF = { ...LOUD, peak: CLIPPING_LEVEL }

const FRAME_MS = 20

/* Feeds the same sound frame by frame, as the mic does */
function createSinger() {
  const meter = createVolumeMeter()
  let nowMs = 0

  return function sing(sound: typeof GOOD, durationMs = FRAME_MS) {
    let reading = meter.update(sound, (nowMs += FRAME_MS))
    for (let ms = FRAME_MS; ms < durationMs; ms += FRAME_MS) {
      reading = meter.update(sound, (nowMs += FRAME_MS))
    }

    return reading
  }
}

describe('createVolumeMeter - bar', () => {
  test('puts quiet singing below the good zone and loud singing inside it', () => {
    expect(createSinger()(SILENCE).ratio).toBe(0)
    expect(createSinger()(QUIET).ratio).toBeLessThan(GOOD_ZONE_START)

    const good = createSinger()(GOOD).ratio
    const loud = createSinger()(LOUD).ratio

    expect(good).toBeGreaterThan(GOOD_ZONE_START)
    expect(loud).toBeGreaterThan(good)
    expect(loud).toBeLessThanOrEqual(GOOD_ZONE_END)
  })

  test('leaves the good zone only when the mic cuts the sound off', () => {
    expect(createSinger()(CUT_OFF).ratio).toBe(1)
  })

  test('rises at once and falls slowly', () => {
    const sing = createSinger()
    sing(SILENCE)
    const top = sing(LOUD).ratio

    expect(top).toBe(createSinger()(LOUD).ratio)

    const justAfter = sing(SILENCE).ratio

    expect(justAfter).toBeLessThan(top)
    expect(justAfter).toBeGreaterThan(top * 0.9)
    expect(sing(SILENCE, 3000).ratio).toBe(0)
  })
})

describe('createVolumeMeter - advice', () => {
  test('asks for more only once quiet singing has lasted', () => {
    const sing = createSinger()

    expect(sing(QUIET, 400).advice).toBeNull()
    expect(sing(QUIET, 1000).advice).toBe('tooQuiet')
    expect(sing(GOOD).advice).toBeNull()
  })

  test('never asks for more in silence', () => {
    expect(createSinger()(SILENCE, 10_000).advice).toBeNull()
    expect(createSinger()({ ...QUIET, isSinging: false }, 10_000).advice).toBe(
      null,
    )
  })

  test('ignores the quiet ends of notes sung loud enough', () => {
    const sing = createSinger()
    for (let note = 0; note < 10; note++) {
      sing(GOOD, 400)

      expect(sing(QUIET, 200).advice).toBeNull()
    }
  })

  test('does not take a breath after good singing for quiet singing', () => {
    const sing = createSinger()
    sing(GOOD, 1000)

    /* Long enough for the hint, too short to count as having stopped */
    expect(sing(SILENCE, 1200).advice).toBeNull()
  })

  test('keeps the hint through a breath and drops it when singing stops', () => {
    const sing = createSinger()
    sing(QUIET, 1500)

    expect(sing(SILENCE, 500).advice).toBe('tooQuiet')
    expect(sing(SILENCE, 2000).advice).toBeNull()
  })

  test('keeps "too loud" up long enough to read, then drops it', () => {
    const sing = createSinger()

    expect(sing(CUT_OFF).advice).toBe('tooLoud')
    expect(sing(GOOD, 1000).advice).toBe('tooLoud')
    expect(sing(GOOD, 1000).advice).toBeNull()
  })

  test('does not count the gap of a hidden tab as quiet singing', () => {
    const meter = createVolumeMeter()
    meter.update(QUIET, 0)

    expect(meter.update(QUIET, 60_000).advice).toBeNull()
  })
})
