import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import type { TrimWindow } from '@/components/voice-effects/voiceEffects'

/* Read by the app-wide saved recordings cleanup, so nothing that would pull
 * the recorder into the main bundle: that is in layerTiming.ts. */

/* How many tracks play together. Slots count from 0 in code; the singer sees
 * them from 1. At least one for each Grace Kelly part, so a singer can record
 * the whole harmony. */
export const MAX_LAYERS = 6

/*
 * Where a take sits on the shared timeline. The take itself is never cut, so
 * the trim can always open back out.
 */
export type LayerTiming = {
  /* Timeline position of the take's first sample. Below 0 when a trimmed take
   * is moved so that only its cut part falls before the start. */
  offsetMs: number
  /* null keeps the whole take */
  trim: TrimWindow | null
}

export type LayerSettings = LayerTiming & {
  /* 0–1, on the same loudness curve as the Sound volume setting */
  volume: number
  isOn: boolean
}

export type Layer = LayerSettings & {
  take: Take
  /* The tempo it was recorded to. Missing on tracks saved before it was kept. */
  bpm?: number
}

export const DEFAULT_LAYER_SETTINGS: Readonly<LayerSettings> = {
  offsetMs: 0,
  trim: null,
  volume: 1,
  isOn: true,
}
