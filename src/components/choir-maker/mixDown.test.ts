// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import { DEFAULT_TRACK_SETTINGS } from './tracks'
import {
  MIX_SAMPLE_RATE,
  mixEndMs,
  mixGain,
  mixDown,
  type MixTrack,
} from './mixDown'

/* A steady level, so a sample of the mix says which tracks are in it */
function createMixTrack(
  level: number,
  seconds: number,
  settings: Partial<MixTrack> = {},
): MixTrack {
  const samples = new Float32Array(seconds * MIX_SAMPLE_RATE).fill(level)

  return {
    ...DEFAULT_TRACK_SETTINGS,
    volume: 1,
    buffer: {
      duration: seconds,
      getChannelData: () => samples,
    } as unknown as AudioBuffer,
    ...settings,
  }
}

const levelAt = (mix: Float32Array, seconds: number) =>
  mix[Math.round(seconds * MIX_SAMPLE_RATE)]

const seconds = (mix: Float32Array) => mix.length / MIX_SAMPLE_RATE

describe('mixDown', () => {
  test('should add up tracks where they sit on the timeline', () => {
    const mix = mixDown([
      createMixTrack(0.2, 2),
      createMixTrack(0.3, 2, { offsetMs: 1000 }),
    ])

    expect(seconds(mix)).toBe(3)
    expect(levelAt(mix, 0.5)).toBeCloseTo(0.2)
    expect(levelAt(mix, 1.5)).toBeCloseTo(0.5)
    expect(levelAt(mix, 2.5)).toBeCloseTo(0.3)
  })

  test('should leave out what was trimmed, without moving the rest', () => {
    const mix = mixDown([
      createMixTrack(0.2, 4, { trim: { startMs: 1000, endMs: 3000 } }),
    ])

    expect(seconds(mix)).toBe(3)
    expect(levelAt(mix, 0.5)).toBe(0)
    expect(levelAt(mix, 2)).toBeCloseTo(0.2)
  })

  test('should start the take partway when its front is off the timeline', () => {
    const mix = mixDown([
      createMixTrack(0.2, 4, {
        offsetMs: -1000,
        trim: { startMs: 1000, endMs: 3000 },
      }),
    ])

    expect(seconds(mix)).toBe(2)
    expect(levelAt(mix, 1)).toBeCloseTo(0.2)
  })

  test('should leave a silence where a part of the track is moved later', () => {
    const mix = mixDown([
      createMixTrack(0.2, 4, { splits: [{ takeMs: 2000, shiftMs: 500 }] }),
    ])

    expect(seconds(mix)).toBe(4.5)
    expect(levelAt(mix, 1.9)).toBeCloseTo(0.2)
    expect(levelAt(mix, 2.25)).toBe(0)
    expect(levelAt(mix, 2.6)).toBeCloseTo(0.2)
  })

  /* Heard on top of each other, they would be twice as loud */
  test('should cut what a part moved earlier covers', () => {
    const mix = mixDown([
      createMixTrack(0.2, 4, { splits: [{ takeMs: 2000, shiftMs: -500 }] }),
    ])

    expect(seconds(mix)).toBe(3.5)
    expect(levelAt(mix, 1.4)).toBeCloseTo(0.2)
    expect(levelAt(mix, 1.75)).toBeCloseTo(0.2)
  })

  test('should not be heard where a split has not been moved', () => {
    const whole = mixDown([createMixTrack(0.2, 4)])
    const split = mixDown([
      createMixTrack(0.2, 4, { splits: [{ takeMs: 2000, shiftMs: 0 }] }),
    ])

    expect(levelAt(split, 2)).toBe(levelAt(whole, 2))
  })

  test('should leave out a switched-off track', () => {
    const mix = mixDown([
      createMixTrack(0.2, 1),
      createMixTrack(0.3, 2, { isOn: false }),
    ])

    expect(seconds(mix)).toBe(1)
    expect(levelAt(mix, 0.5)).toBeCloseTo(0.2)
  })

  test('should play a turned-down track quieter', () => {
    const mix = mixDown([createMixTrack(0.4, 1, { volume: 0.5 })])

    expect(levelAt(mix, 0.5)).toBeGreaterThan(0)
    expect(levelAt(mix, 0.5)).toBeLessThan(0.4)
  })

  test('should fade the edges, so a cut does not click', () => {
    const mix = mixDown([createMixTrack(0.5, 1)])

    expect(mix[0]).toBe(0)
    expect(mix.at(-1)).toBe(0)
  })

  test('should turn a mix that is too loud down to fit', () => {
    const tracks = [createMixTrack(0.8, 1), createMixTrack(0.8, 1)]

    const peak = Math.max(...mixDown(tracks).slice(20_000, 21_000))

    expect(peak).toBeLessThanOrEqual(1)
    /* Playback turns down by the same amount as the file */
    expect(1.6 * mixGain(tracks)).toBeCloseTo(peak)
  })

  test('should not turn a quiet mix up', () => {
    expect(mixGain([createMixTrack(0.1, 1)])).toBe(1)
    expect(mixGain([])).toBe(1)
  })
})

describe('mixEndMs', () => {
  test('should hold still while a track is switched off', () => {
    const short = createMixTrack(0.2, 1)
    const long = createMixTrack(0.2, 3)

    expect(mixEndMs([short, { ...long, isOn: false }])).toBe(3000)
    expect(mixEndMs([])).toBe(0)
  })
})
