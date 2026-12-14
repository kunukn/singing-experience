import type { TakeSource } from '@/components/song-analyser/pitchTrack'

import type { TrimWindow } from './voiceEffects'

/* Long enough that a cut mid-wave doesn't click, too short to hear as a fade */
const TRIM_FADE_MS = 10

/*
 * The part of the take between the trim handles, as a copy: the decoded and
 * autotuned takes are cached and shared, so they are never changed here. Each
 * cut edge fades in or out, so starting or stopping mid-wave doesn't click.
 */
export function trimSamples(source: TakeSource, trim: TrimWindow): TakeSource {
  const { samples, sampleRate } = source
  const toIndex = (ms: number) =>
    Math.min(samples.length, Math.max(0, Math.round((ms / 1000) * sampleRate)))
  const startIndex = toIndex(trim.startMs)
  const endIndex = Math.max(startIndex, toIndex(trim.endMs))
  const trimmed = samples.slice(startIndex, endIndex)

  const fadeLength = Math.min(
    Math.round((TRIM_FADE_MS / 1000) * sampleRate),
    Math.floor(trimmed.length / 2),
  )
  for (let i = 0; i < fadeLength; i++) {
    const gain = i / fadeLength
    if (startIndex > 0) trimmed[i] *= gain
    if (endIndex < samples.length) trimmed[trimmed.length - 1 - i] *= gain
  }

  return { samples: trimmed, sampleRate }
}
