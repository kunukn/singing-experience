// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import {
  joinPart,
  keptSpan,
  movePart,
  soundingParts,
  splitTrack,
  TIMELINE_PARTS,
  timelineLengthMs,
  trimTrack,
} from './trackTiming'
import type { TrackTiming } from './tracks'

const DURATION_MS = 10_000
const untrimmed: TrackTiming = { offsetMs: 0, trim: null, splits: [] }
const trimmed: TrackTiming = {
  ...untrimmed,
  trim: { startMs: 2000, endMs: 6000 },
}

/* Where each stretch of the take is heard, as [from, to, take from] */
const heard = (timing: TrackTiming) =>
  soundingParts(timing, DURATION_MS).map(({ startMs, endMs, offsetMs }) => [
    startMs + offsetMs,
    endMs + offsetMs,
    startMs,
  ])

/* Split where the singer would: at places on the timeline */
const splitAt = (timing: TrackTiming, ...places: number[]) =>
  places.reduce(
    (split, ms) => splitTrack(split, DURATION_MS, ms)!.timing,
    timing,
  )

describe('movePart - the whole track', () => {
  test('should move the sound and keep the trim', () => {
    const moved = movePart(trimmed, DURATION_MS, 0, 500)

    expect(moved.trim).toEqual(trimmed.trim)
    expect(keptSpan(moved, DURATION_MS)).toEqual({ startMs: 2500, endMs: 6500 })
  })

  /* The quiet before the singing may go off the edge, the singing may not */
  test('should stop when the kept part reaches 0:00', () => {
    const moved = movePart(trimmed, DURATION_MS, 0, -9000)

    expect(keptSpan(moved, DURATION_MS).startMs).toBe(0)
  })

  test('should not start the kept part later than one minute', () => {
    const moved = movePart(trimmed, DURATION_MS, 0, 500_000)

    expect(keptSpan(moved, DURATION_MS).startMs).toBe(60_000)
  })
})

describe('splitTrack', () => {
  test('should change nothing that is heard', () => {
    const split = splitAt({ ...trimmed, offsetMs: 500 }, 3000, 4000)

    expect(split.splits).toHaveLength(2)
    expect(heard(split)).toEqual([[2500, 6500, 2000]])
  })

  test('should give the part after the split', () => {
    const first = splitTrack(untrimmed, DURATION_MS, 6000)!
    const second = splitTrack(first.timing, DURATION_MS, 3000)!

    expect(first.partIndex).toBe(1)
    expect(second.partIndex).toBe(1)
    expect(second.timing.splits.map(({ takeMs }) => takeMs)).toEqual([
      3000, 6000,
    ])
  })

  test('should split what is heard there once parts have moved', () => {
    const moved = movePart(splitAt(untrimmed, 4000), DURATION_MS, 1, 1000)

    /* 7000 on the timeline is 6000 in the take */
    expect(splitAt(moved, 7000).splits.at(-1)!.takeMs).toBe(6000)
  })

  test.each([
    { place: 'before the sound', ms: 1000 },
    { place: 'after the sound', ms: 7000 },
    { place: 'on its very start', ms: 2000 },
    { place: 'on a split', ms: 4000 },
    { place: 'in the silence between two parts', ms: 4300 },
  ])('should refuse a split $place', ({ ms }) => {
    const gap = movePart(splitAt(trimmed, 4000), DURATION_MS, 1, 600)

    expect(splitTrack(gap, DURATION_MS, ms)).toBeNull()
  })
})

describe('movePart - after a split', () => {
  test('should cover the end of the part before when moved earlier', () => {
    const cut = movePart(splitAt(untrimmed, 4000), DURATION_MS, 1, -500)

    expect(heard(cut)).toEqual([
      [0, 3500, 0],
      [3500, 9500, 4000],
    ])
  })

  test('should leave a silence when moved later', () => {
    const late = movePart(splitAt(untrimmed, 4000), DURATION_MS, 1, 500)

    expect(heard(late)).toEqual([
      [0, 4000, 0],
      [4500, 10_500, 4000],
    ])
  })

  test('should take the parts after it along, and none before it', () => {
    const split = splitAt(untrimmed, 2000, 4000, 6000)
    const last = movePart(split, DURATION_MS, 3, 300)

    const moved = movePart(last, DURATION_MS, 2, 500)

    expect(heard(moved)).toEqual([
      [0, 4000, 0],
      [4500, 6500, 4000],
      [6800, 10_800, 6000],
    ])
  })

  test('should bring the covered sound back when moved back', () => {
    const split = splitAt(untrimmed, 4000)
    const cut = movePart(split, DURATION_MS, 1, -500)

    expect(heard(movePart(cut, DURATION_MS, 1, 0))).toEqual(heard(split))
  })

  test('should always leave some of the part before', () => {
    const split = splitAt(untrimmed, 2000, 4000)

    const [first, second] = heard(movePart(split, DURATION_MS, 2, -99_000))

    expect(first[0]).toBe(0)
    expect(second[0]).toBeGreaterThan(2000)
    expect(second[0]).toBeLessThan(2500)
  })

  test('should stay on the longest timeline', () => {
    const split = splitAt(untrimmed, 4000)
    const late = movePart(split, DURATION_MS, 1, 500_000)
    expect(keptSpan(late, DURATION_MS).endMs).toBe(120_000)

    /* No room is left to move the whole track later */
    expect(movePart(late, DURATION_MS, 0, 5000).offsetMs).toBe(0)
  })
})

describe('joinPart', () => {
  test('should put the part back, and those after it with it', () => {
    const split = splitAt(untrimmed, 2000, 4000)
    const moved = movePart(
      movePart(split, DURATION_MS, 1, -300),
      DURATION_MS,
      2,
      500,
    )

    expect(heard(joinPart(moved, DURATION_MS, 1))).toEqual([
      [0, 4000, 0],
      [4500, 10_500, 4000],
    ])
  })

  test('should not push the sound past the longest timeline', () => {
    const split = splitAt(untrimmed, 2000, 4000)
    const cut = movePart(split, DURATION_MS, 1, -1000)
    const full = movePart(cut, DURATION_MS, 2, 500_000)

    const joined = joinPart(full, DURATION_MS, 1)

    expect(keptSpan(joined, DURATION_MS)).toEqual({
      startMs: 0,
      endMs: 120_000,
    })
  })
})

describe('trimTrack', () => {
  test('should leave the sound where it is on the timeline', () => {
    const timing = { ...untrimmed, offsetMs: 1000 }

    const cut = trimTrack(timing, DURATION_MS, 'start', 3000)

    expect(cut.offsetMs).toBe(1000)
    expect(keptSpan(cut, DURATION_MS)).toEqual({ startMs: 4000, endMs: 11_000 })
  })

  test('should keep a part between the two ends', () => {
    const fromStart = trimTrack(trimmed, DURATION_MS, 'start', 9000).trim!
    const fromEnd = trimTrack(trimmed, DURATION_MS, 'end', 0).trim!

    expect(fromStart.startMs).toBeLessThan(fromStart.endMs)
    expect(fromStart.endMs).toBe(6000)
    expect(fromEnd.endMs).toBeGreaterThan(fromEnd.startMs)
    expect(fromEnd.startMs).toBe(2000)
  })

  test('should not open back up to before 0:00', () => {
    const timing = { ...trimmed, offsetMs: -1500 }

    const opened = trimTrack(timing, DURATION_MS, 'start', 0)

    expect(keptSpan(opened, DURATION_MS).startMs).toBe(0)
  })

  test('should stop at the nearest split', () => {
    const split = splitAt(untrimmed, 3000, 7000)
    const moved = movePart(split, DURATION_MS, 1, -500)

    const fromStart = trimTrack(moved, DURATION_MS, 'start', 9000)
    const fromEnd = trimTrack(moved, DURATION_MS, 'end', 0)

    /* What the second part covers doesn't count as left */
    expect(fromStart.trim!.startMs).toBeLessThan(2500)
    expect(fromStart.trim!.startMs).toBeGreaterThan(2000)
    expect(fromEnd.trim!.endMs).toBeGreaterThan(7000)
    expect(fromEnd.trim!.endMs).toBeLessThan(7500)
    expect(fromStart.splits).toEqual(moved.splits)
  })

  test('should read as untrimmed when both ends are fully open', () => {
    const cut = trimTrack(untrimmed, DURATION_MS, 'end', 5000)
    expect(cut.trim).not.toBeNull()

    expect(trimTrack(cut, DURATION_MS, 'end', DURATION_MS + 1).trim).toBeNull()
  })
})

describe('timelineLengthMs', () => {
  test('should leave room after the last sound, in whole-second parts', () => {
    for (let endMs = 0; endMs <= 109_000; endMs += 500) {
      const length = timelineLengthMs(endMs)

      expect(length).toBeGreaterThan(endMs)
      expect((length / TIMELINE_PARTS) % 1000).toBe(0)
    }
  })

  /* The latest start plus the longest take */
  test('should fit the latest a track can end', () => {
    expect(timelineLengthMs(120_000)).toBe(120_000)
  })
})
