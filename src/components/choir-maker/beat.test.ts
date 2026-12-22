import { describe, expect, test } from 'vitest'

import { beatGrid, beatInBar, isAllowedBpm, NO_BEAT } from './beat'

describe('isAllowedBpm', () => {
  test.each([
    { bpm: 95, isAllowed: true },
    { bpm: 40, isAllowed: true },
    { bpm: 200, isAllowed: true },
    { bpm: NO_BEAT, isAllowed: true },
    { bpm: 39, isAllowed: false },
    { bpm: 201, isAllowed: false },
    { bpm: 95.5, isAllowed: false },
    { bpm: NaN, isAllowed: false },
  ])('returns $isAllowed for $bpm', ({ bpm, isAllowed }) => {
    expect(isAllowedBpm(bpm)).toBe(isAllowed)
  })
})

describe('beatInBar', () => {
  /* At 120 BPM a beat lasts half a second */
  test.each([
    { seconds: -2, beat: 1 },
    { seconds: -0.1, beat: 4 },
    { seconds: 0, beat: 1 },
    { seconds: 0.6, beat: 2 },
    { seconds: 1.9, beat: 4 },
    { seconds: 2, beat: 1 },
  ])('counts beat $beat at $seconds s', ({ seconds, beat }) => {
    expect(beatInBar(seconds, 120)).toBe(beat)
  })
})

describe('beatGrid', () => {
  test('marks every beat when there is room, and which ones start a bar', () => {
    expect(beatGrid(60, 6000)).toEqual({
      barsMs: [0, 4000],
      beatsMs: [1000, 2000, 3000, 5000, 6000],
    })
  })

  test('keeps to whole bars, few enough to tell apart, on a long timeline', () => {
    const { barsMs, beatsMs } = beatGrid(160, 120_000)

    expect(beatsMs).toEqual([])
    /* A bar at 160 BPM lasts 1.5 s, and an 80-bar timeline shows every other */
    expect(barsMs.slice(0, 3)).toEqual([0, 3000, 6000])
  })

  test('is empty without a tempo', () => {
    expect(beatGrid(NO_BEAT, 10_000)).toEqual({ barsMs: [], beatsMs: [] })
  })
})
