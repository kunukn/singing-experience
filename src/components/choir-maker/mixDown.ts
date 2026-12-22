import {
  limitPeak,
  peakLimitGain,
} from '@/components/voice-effects/renderEffect'

import type { TrackSettings } from './tracks'
import { keptSpan, soundingParts } from './trackTiming'

/* Every track is decoded at this rate, so they add up sample by sample. What
 * most mics record at. */
export const MIX_SAMPLE_RATE = 48000
/* Too short to hear as a fade, long enough that a cut edge doesn't click */
export const EDGE_FADE_SECONDS = 0.015

export type MixTrack = TrackSettings & { buffer: AudioBuffer }

const toSamples = (ms: number) => Math.round((ms / 1000) * MIX_SAMPLE_RATE)
const durationMsOf = ({ buffer }: MixTrack) => buffer.duration * 1000

export function trackGain({ isOn, volume }: TrackSettings): number {
  return isOn ? playbackVolumeToGain(volume) : 0
}

/* Where the last sound ends. Counts switched-off tracks too, so the length
 * holds still while they are toggled. */
export function mixEndMs(tracks: readonly MixTrack[]): number {
  return Math.max(
    0,
    ...tracks.map((track) => keptSpan(track, durationMsOf(track)).endMs),
  )
}

function addUp(tracks: readonly MixTrack[]): Float32Array {
  const audible = tracks.filter((track) => trackGain(track) > 0)
  const mix = new Float32Array(toSamples(mixEndMs(audible)))

  for (const track of audible) {
    const gain = trackGain(track)
    /* Read each time, never kept: a browser may detach the array once the
     * buffer has been played. */
    const samples = track.buffer.getChannelData(0)
    for (const part of soundingParts(track, durationMsOf(track))) {
      const from = toSamples(part.startMs)
      const count = Math.min(toSamples(part.endMs), samples.length) - from
      const mixStart = toSamples(part.offsetMs + part.startMs)
      const fadeSamples = Math.max(
        1,
        Math.min(EDGE_FADE_SECONDS * MIX_SAMPLE_RATE, Math.floor(count / 2)),
      )

      for (let i = 0; i < count && mixStart + i < mix.length; i++) {
        const fade = Math.min(1, i / fadeSamples, (count - 1 - i) / fadeSamples)
        mix[mixStart + i] += samples[from + i] * gain * fade
      }
    }
  }

  return mix
}

/*
 * Several voices can add up past full level, which would crackle. This turns the
 * whole mix down just enough, and leaves a quieter one alone. Used for both
 * playback and the download, so the file sounds like what was heard.
 */
export function mixGain(tracks: readonly MixTrack[]): number {
  return peakLimitGain(addUp(tracks))
}

/* The switched-on tracks as one sound, at MIX_SAMPLE_RATE */
export function mixDown(tracks: readonly MixTrack[]): Float32Array {
  return limitPeak(addUp(tracks))
}
