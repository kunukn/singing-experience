import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import type { TrimWindow } from '@/components/voice-effects/voiceEffects'

/* Read by the app-wide saved recordings cleanup, so nothing that would pull
 * the recorder into the main bundle: that is in trackTiming.ts. */

/* How many tracks play together. Slots count from 0 in code; the singer sees
 * them from 1. At least one for each Grace Kelly part, so a singer can record
 * the whole harmony. */
export const MAX_TRACKS = 6

/* A place in the take from which on the sound sits `shiftMs` later than the
 * part before it, or earlier when below 0 */
export type TrackSplit = { takeMs: number; shiftMs: number }

/*
 * Where a take sits on the shared timeline. The take itself is never cut, so
 * the trim can always open back out.
 */
export type TrackTiming = {
  /* Timeline position of the take's first sample. Below 0 when a trimmed take
   * is moved so that only its cut part falls before the start. */
  offsetMs: number
  /* null keeps the whole take */
  trim: TrimWindow | null
  /* In the order they come in the take, all inside the trim */
  splits: readonly TrackSplit[]
}

export type TrackSettings = TrackTiming & {
  /* 0–1, on the same loudness curve as the Sound volume setting */
  volume: number
  isOn: boolean
  /* Whole semitones up, or down when below 0, in the singer's own voice. 0 is
   * the key sung. See isAllowedTranspose for how far it goes. */
  transpose: number
  /* Snaps the voice to the nearest notes, so tracks fit each other */
  isAutotuneOn: boolean
}

export type Track = TrackSettings & {
  take: Take
  /* The tempo it was recorded to. Missing on tracks saved before it was kept. */
  bpm?: number
}

export const DEFAULT_TRACK_SETTINGS: Readonly<TrackSettings> = {
  offsetMs: 0,
  trim: null,
  splits: [],
  volume: 1,
  isOn: true,
  transpose: 0,
  isAutotuneOn: false,
}
