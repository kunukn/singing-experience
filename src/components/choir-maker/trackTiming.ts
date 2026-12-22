import { MAX_RECORDING_MS } from '@/components/song-analyser/useVoiceRecorder'
import {
  MIN_TRIM_MS,
  type TrimWindow,
} from '@/components/voice-effects/voiceEffects'

import type { TrackTiming } from './tracks'

/* Two voices sound together within about 20 ms, so a nudge is half of that */
export const NUDGE_MS = 10
export const LARGE_NUDGE_MS = 100

/* A track can't start later than a take can last, which bounds the timeline */
const LATEST_START_MS = MAX_RECORDING_MS
const LATEST_END_MS = LATEST_START_MS + MAX_RECORDING_MS

/* The least that is heard of each part of a split track, so none disappears
 * behind the next one */
const MIN_PART_MS = 100

/* Lengths the timeline can have. Fixed lengths, so a small move doesn't
 * rescale every lane, and each splits into TIMELINE_PARTS whole seconds. */
const TIMELINE_LENGTHS_MS = [10, 20, 30, 40, 60, 90, 120].map(
  (seconds) => seconds * 1000,
)
export const TIMELINE_PARTS = 5
/* Kept free after the last sound, so there is room to drag a track later */
const TIMELINE_ROOM = 1.1

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/* The part of the take that plays, in ms of the take */
export function keptWindow(
  trim: TrimWindow | null,
  durationMs: number,
): TrimWindow {
  const endMs = Math.min(trim?.endMs ?? durationMs, durationMs)

  return { startMs: clamp(trim?.startMs ?? 0, 0, endMs), endMs }
}

/* A stretch of the take, in ms of the take. `offsetMs` more is its place on the
 * timeline. */
export type TrackPart = TrimWindow & { offsetMs: number }

/*
 * What is heard of the take, one part for each side of a split. A part moved
 * earlier covers the end of the one before it, so they never overlap.
 */
export function trackParts(
  { offsetMs, trim, splits }: TrackTiming,
  durationMs: number,
): TrackPart[] {
  const window = keptWindow(trim, durationMs)
  const parts: TrackPart[] = [{ ...window, offsetMs }]

  for (const { takeMs, shiftMs } of splits) {
    const before = parts.at(-1)!
    before.endMs = Math.max(before.startMs, takeMs + Math.min(0, shiftMs))
    parts.push({
      startMs: takeMs,
      endMs: window.endMs,
      offsetMs: before.offsetMs + shiftMs,
    })
  }

  return parts
}

/* The parts to play. A split that hasn't been moved is left out: the fades on
 * either side of it would be heard as a dip. */
export function soundingParts(
  timing: TrackTiming,
  durationMs: number,
): TrackPart[] {
  return trackParts(
    { ...timing, splits: timing.splits.filter(({ shiftMs }) => shiftMs !== 0) },
    durationMs,
  )
}

/* From the first sound to the last, in ms of the timeline */
export function keptSpan(timing: TrackTiming, durationMs: number): TrimWindow {
  const parts = trackParts(timing, durationMs)
  const first = parts[0]
  const last = parts.at(-1)!

  return {
    startMs: first.offsetMs + first.startMs,
    endMs: last.offsetMs + last.endMs,
  }
}

/* What moving a part changes: where the take starts for the first one, and for
 * a later one how far it is from the part before it */
export function partPosition(timing: TrackTiming, partIndex: number): number {
  return partIndex === 0
    ? timing.offsetMs
    : timing.splits[partIndex - 1].shiftMs
}

/* How far a part can be moved, as partPosition counts */
export function partRange(
  timing: TrackTiming,
  durationMs: number,
  partIndex: number,
): { min: number; max: number } {
  const position = partPosition(timing, partIndex)
  const span = keptSpan(timing, durationMs)
  const latest = position + LATEST_END_MS - span.endMs
  if (partIndex === 0) {
    const min = position - span.startMs

    return { min, max: Math.max(min, Math.min(latest, min + LATEST_START_MS)) }
  }

  const before = trackParts(timing, durationMs)[partIndex - 1]
  const min = before.startMs + MIN_PART_MS - timing.splits[partIndex - 1].takeMs

  return { min, max: Math.max(min, latest) }
}

/* Moves a part, and all that comes after it. The first part takes the whole
 * track along. */
export function movePart(
  timing: TrackTiming,
  durationMs: number,
  partIndex: number,
  position: number,
): TrackTiming {
  const { min, max } = partRange(timing, durationMs, partIndex)
  const moved = Math.round(clamp(position, min, max))
  if (partIndex === 0) return { ...timing, offsetMs: moved }

  const splitIndex = partIndex - 1
  const split = { ...timing.splits[splitIndex], shiftMs: moved }

  return { ...timing, splits: timing.splits.with(splitIndex, split) }
}

/* Splits the track at a place on the timeline, without moving anything. The new
 * part is the one after it. null where there is no sound, or too little of it
 * on either side. */
export function splitTrack(
  timing: TrackTiming,
  durationMs: number,
  timelineMs: number,
): { timing: TrackTiming; partIndex: number } | null {
  const parts = trackParts(timing, durationMs)
  const index = parts.findIndex(({ startMs, endMs, offsetMs }) => {
    const takeMs = Math.round(timelineMs - offsetMs)

    return takeMs - startMs >= MIN_PART_MS && endMs - takeMs >= MIN_PART_MS
  })
  if (index === -1) return null

  const takeMs = Math.round(timelineMs - parts[index].offsetMs)

  return {
    timing: {
      ...timing,
      splits: timing.splits.toSpliced(index, 0, { takeMs, shiftMs: 0 }),
    },
    partIndex: index + 1,
  }
}

/* Takes away the split before a part, which goes back to where it was sung */
export function joinPart(
  timing: TrackTiming,
  durationMs: number,
  partIndex: number,
): TrackTiming {
  let joined: TrackTiming = {
    ...timing,
    splits: timing.splits.toSpliced(partIndex - 1, 1),
  }
  /* Going back can push the last sound past the end of the timeline. Moving a
   * part to where it is takes it back inside, as far as that part can go. */
  for (let index = joined.splits.length; index >= 0; index--) {
    joined = movePart(joined, durationMs, index, partPosition(joined, index))
  }

  return joined
}

/* The whole take is stored as null, so it reads as untrimmed */
function toTrim(window: TrimWindow, durationMs: number): TrimWindow | null {
  const startMs = Math.round(window.startMs)
  const endMs = Math.round(window.endMs)

  return startMs <= 0 && endMs >= Math.round(durationMs)
    ? null
    : { startMs, endMs }
}

export function canTrimTrack(durationMs: number) {
  return durationMs > MIN_TRIM_MS
}

/* Moves one end of the kept part to a place in the take, up to the nearest
 * split. The sound stays where it is on the timeline. */
export function trimTrack(
  timing: TrackTiming,
  durationMs: number,
  edge: 'start' | 'end',
  takeMs: number,
): TrackTiming {
  if (!canTrimTrack(durationMs)) return timing

  const window = keptWindow(timing.trim, durationMs)
  const parts = trackParts(timing, durationMs)
  const last = parts.at(-1)!
  const isSplit = parts.length > 1
  if (edge === 'start') {
    window.startMs = clamp(
      takeMs,
      Math.max(0, -timing.offsetMs),
      Math.min(
        window.endMs - MIN_TRIM_MS,
        LATEST_START_MS - timing.offsetMs,
        isSplit ? parts[0].endMs - MIN_PART_MS : Infinity,
      ),
    )
  } else {
    window.endMs = clamp(
      takeMs,
      Math.max(
        window.startMs + MIN_TRIM_MS,
        isSplit ? last.startMs + MIN_PART_MS : 0,
      ),
      Math.min(durationMs, LATEST_END_MS - last.offsetMs),
    )
  }

  return { ...timing, trim: toTrim(window, durationMs) }
}

/* The timeline that fits sound ending at `endMs` */
export function timelineLengthMs(endMs: number): number {
  return (
    TIMELINE_LENGTHS_MS.find((length) => length >= endMs * TIMELINE_ROOM) ??
    TIMELINE_LENGTHS_MS.at(-1)!
  )
}
