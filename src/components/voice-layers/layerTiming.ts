import { MAX_RECORDING_MS } from '@/components/song-analyser/useVoiceRecorder'
import {
  MIN_TRIM_MS,
  type TrimWindow,
} from '@/components/voice-effects/voiceEffects'

import type { LayerTiming } from './layers'

/* Two voices sound together within about 20 ms, so a nudge is half of that */
export const NUDGE_MS = 10
export const LARGE_NUDGE_MS = 100

/* A track can't start later than a take can last, which bounds the timeline */
const LATEST_START_MS = MAX_RECORDING_MS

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

/* The same part, in ms of the timeline */
export function keptSpan(
  { offsetMs, trim }: LayerTiming,
  durationMs: number,
): TrimWindow {
  const { startMs, endMs } = keptWindow(trim, durationMs)

  return { startMs: offsetMs + startMs, endMs: offsetMs + endMs }
}

/* Moves the sound: the kept part stays on the timeline */
export function moveLayer(
  timing: LayerTiming,
  durationMs: number,
  offsetMs: number,
): LayerTiming {
  const { startMs } = keptWindow(timing.trim, durationMs)

  return {
    trim: timing.trim,
    offsetMs: Math.round(clamp(offsetMs, -startMs, LATEST_START_MS - startMs)),
  }
}

/* The whole take is stored as null, so it reads as untrimmed */
function toTrim(window: TrimWindow, durationMs: number): TrimWindow | null {
  const startMs = Math.round(window.startMs)
  const endMs = Math.round(window.endMs)

  return startMs <= 0 && endMs >= Math.round(durationMs)
    ? null
    : { startMs, endMs }
}

export function canTrimLayer(durationMs: number) {
  return durationMs > MIN_TRIM_MS
}

/* Moves one end of the kept part to a place in the take. The sound stays where
 * it is on the timeline. */
export function trimLayer(
  timing: LayerTiming,
  durationMs: number,
  edge: 'start' | 'end',
  takeMs: number,
): LayerTiming {
  if (!canTrimLayer(durationMs)) return timing

  const window = keptWindow(timing.trim, durationMs)
  if (edge === 'start') {
    window.startMs = clamp(
      takeMs,
      Math.max(0, -timing.offsetMs),
      Math.min(window.endMs - MIN_TRIM_MS, LATEST_START_MS - timing.offsetMs),
    )
  } else {
    window.endMs = clamp(takeMs, window.startMs + MIN_TRIM_MS, durationMs)
  }

  return { offsetMs: timing.offsetMs, trim: toTrim(window, durationMs) }
}

/* The timeline that fits sound ending at `endMs` */
export function timelineLengthMs(endMs: number): number {
  return (
    TIMELINE_LENGTHS_MS.find((length) => length >= endMs * TIMELINE_ROOM) ??
    TIMELINE_LENGTHS_MS.at(-1)!
  )
}
