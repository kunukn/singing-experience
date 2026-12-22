import { waveformPeaks } from '@/components/voice-effects/waveformPeaks'

import type { Layer } from './layers'
import { MIX_SAMPLE_RATE, type MixTrack } from './mixLayers'

/* One peak for this much sound: fine enough to line two tracks up by eye */
const PEAK_MS = 40

export type LayerSound = {
  buffer: AudioBuffer
  durationMs: number
  peaks: readonly number[]
}

/* Offline, so it needs no tap first. Recorded takes are mono. */
async function decodeLayer(blob: Blob): Promise<LayerSound> {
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
export function useLayerSounds(layers: () => readonly (Layer | null)[]) {
  /* By take, so a removed track's sound is let go. null: it can't be read. */
  const soundsByBlob = shallowRef(new Map<Blob, LayerSound | null>())
  const reading = new Set<Blob>()

  async function read(blob: Blob) {
    if (reading.has(blob) || soundsByBlob.value.has(blob)) return

    reading.add(blob)
    const sound = await decodeLayer(blob).catch(() => null)
    reading.delete(blob)
    if (!layers().some((layer) => layer?.take.blob === blob)) return

    soundsByBlob.value = new Map(soundsByBlob.value).set(blob, sound)
  }

  watch(
    () => layers().map((layer) => layer?.take.blob),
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
    layers().map((layer) =>
      layer ? (soundsByBlob.value.get(layer.take.blob) ?? null) : null,
    ),
  )
  const failedSlots = computed(() =>
    layers().map(
      (layer) =>
        layer !== null && soundsByBlob.value.get(layer.take.blob) === null,
    ),
  )
  const isReading = computed(() =>
    layers().some((layer) => layer && !soundsByBlob.value.has(layer.take.blob)),
  )
  const tracks = computed<(MixTrack | null)[]>(() =>
    layers().map((layer, slot) => {
      const sound = sounds.value[slot]

      return layer && sound ? { ...layer, buffer: sound.buffer } : null
    }),
  )

  return { sounds, failedSlots, isReading, tracks }
}
