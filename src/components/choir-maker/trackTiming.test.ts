// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import {
  keptSpan,
  moveTrack,
  TIMELINE_PARTS,
  timelineLengthMs,
  trimTrack,
} from './trackTiming'

const DURATION_MS = 10_000
const untrimmed = { offsetMs: 0, trim: null }
const trimmed = { offsetMs: 0, trim: { startMs: 2000, endMs: 6000 } }

describe('moveTrack', () => {
  test('should move the sound and keep the trim', () => {
    const moved = moveTrack(trimmed, DURATION_MS, 500)

    expect(moved.trim).toEqual(trimmed.trim)
    expect(keptSpan(moved, DURATION_MS)).toEqual({ startMs: 2500, endMs: 6500 })
  })

  /* The quiet before the singing may go off the edge, the singing may not */
  test('should stop when the kept part reaches 0:00', () => {
    const moved = moveTrack(trimmed, DURATION_MS, -9000)

    expect(keptSpan(moved, DURATION_MS).startMs).toBe(0)
  })

  test('should not start the kept part later than one minute', () => {
    const moved = moveTrack(trimmed, DURATION_MS, 500_000)

    expect(keptSpan(moved, DURATION_MS).startMs).toBe(60_000)
  })
})

describe('trimTrack', () => {
  test('should leave the sound where it is on the timeline', () => {
    const timing = { offsetMs: 1000, trim: null }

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
