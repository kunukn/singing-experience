import { waveformPeaks } from '@/components/voice-effects/waveformPeaks'

import type { Track } from './tracks'
import { MIX_SAMPLE_RATE, type MixTrack } from './mixDown'

/* One peak for this much sound: fine enough to line two tracks up by eye */
const PEAK_MS = 40

export type TrackSound = {
  buffer: AudioBuffer
  durationMs: number
  peaks: readonly number[]
}

/* Offline, so it needs no tap first. Recorded takes are mono. */
async function decodeTrack(blob: Blob): Promise<TrackSound> {
  const context = new OfflineAudioContext(1, 1, MIX_SAMPLE_RATE)
  const buffer = await context.decodeAudioData(await blob.arrayBuffer())
  const durationMs = buffer.duration * 1000

  return {
    buffer,
    durationMs,
    peaks: waveformPeaks(
      { samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate },
      Math.max(1, Math.ceil(durationMs / PEAK_MS)),
    ),
  }
}

/* The tracks' sound, ready to play and draw. Each take is read once, however
 * often its settings change. */
export function useTrackSounds(tracks: () => readonly (Track | null)[]) {
  /* By take, so a removed track's sound is let go. null: it can't be read. */
  const soundsByBlob = shallowRef(new Map<Blob, TrackSound | null>())
  const reading = new Set<Blob>()

  async function read(blob: Blob) {
    if (reading.has(blob) || soundsByBlob.value.has(blob)) return

    reading.add(blob)
    const sound = await decodeTrack(blob).catch(() => null)
    reading.delete(blob)
    if (!tracks().some((track) => track?.take.blob === blob)) return

    soundsByBlob.value = new Map(soundsByBlob.value).set(blob, sound)
  }

  watch(
    () => tracks().map((track) => track?.take.blob),
    (blobs) => {
      const kept = [...soundsByBlob.value].filter(([blob]) =>
        blobs.includes(blob),
      )
      if (kept.length < soundsByBlob.value.size) {
        soundsByBlob.value = new Map(kept)
      }
      for (const blob of blobs) if (blob) void read(blob)
    },
    { immediate: true },
  )

  const sounds = computed(() =>
    tracks().map((track) =>
      track ? (soundsByBlob.value.get(track.take.blob) ?? null) : null,
    ),
  )
  const failedSlots = computed(() =>
    tracks().map(
      (track) =>
        track !== null && soundsByBlob.value.get(track.take.blob) === null,
    ),
  )
  const isReading = computed(() =>
    tracks().some((track) => track && !soundsByBlob.value.has(track.take.blob)),
  )
  const mixTracks = computed<(MixTrack | null)[]>(() =>
    tracks().map((track, slot) => {
      const sound = sounds.value[slot]

      return track && sound ? { ...track, buffer: sound.buffer } : null
    }),
  )

  return { sounds, failedSlots, isReading, mixTracks }
}
