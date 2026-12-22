/* The beat the tracks are recorded to. Every take starts at 0:00 on beat 1, so
 * a beat's place on the timeline follows from the tempo alone. */

/* In place of a tempo: a two-second countdown, then nothing to follow */
export const NO_BEAT = 0
export const ALLOWED_BPMS = [
  50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160,
] as const
/* 4/4 only, as in Melody Writer */
export const BEATS_PER_BAR = 4

/* More lines than this in a lane blur together on a phone */
const MAX_GRID_LINES = 40

export function isAllowedBpm(bpm: number): boolean {
  return bpm === NO_BEAT || (ALLOWED_BPMS as readonly number[]).includes(bpm)
}

/* 1–4. Times before 0 are the count-in, which leads up to beat 1. */
export function beatInBar(seconds: number, bpm: number): number {
  const beat = Math.floor((seconds * bpm) / 60) % BEATS_PER_BAR

  return ((beat + BEATS_PER_BAR) % BEATS_PER_BAR) + 1
}

type BeatGrid = {
  /* Timeline positions in ms. Bars are never listed as beats too. */
  barsMs: number[]
  beatsMs: number[]
}

/*
 * The lines to draw behind the tracks. When every beat would be too many, only
 * the bars are left, then every second bar, every fourth and so on.
 */
export function beatGrid(bpm: number, timelineMs: number): BeatGrid {
  const grid: BeatGrid = { barsMs: [], beatsMs: [] }
  if (bpm === NO_BEAT) return grid

  const beatMs = 60_000 / bpm
  let step = 1
  while (timelineMs / (step * beatMs) > MAX_GRID_LINES) {
    step = step === 1 ? BEATS_PER_BAR : step * 2
  }
  for (let beat = 0; beat * beatMs <= timelineMs; beat += step) {
    const isBar = beat % BEATS_PER_BAR === 0
    ;(isBar ? grid.barsMs : grid.beatsMs).push(beat * beatMs)
  }

  return grid
}
