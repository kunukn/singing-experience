<script setup lang="ts">
import {
  createSyntheticTake,
  type SyntheticPresetName,
} from '@/components/song-analyser/syntheticTake'
import { encodeWav } from '@/components/song-analyser/wavEncoder'

import { DEFAULT_LAYER_SETTINGS, type Layer, MAX_LAYERS } from './layers'
import { useLayersPlayer } from './useLayersPlayer'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'

/* What Record puts in each slot, in place of a voice */
const PRESETS: SyntheticPresetName[] = [
  'steadyScale',
  'vibrato',
  'tooShort',
  'staccato',
  'portamento',
  'drift',
]
/* Short enough to see a drag on a ten-second timeline */
const TAKE_SECONDS = 6

const layers = shallowRef<readonly (Layer | null)[]>(
  Array.from({ length: MAX_LAYERS }, () => null),
)
const shouldHearTracks = ref(true)
const bpm = ref(90)
const shouldHearBeat = ref(false)
const player = useLayersPlayer(() => layers.value)

function createLayer(slotIndex: number): Layer {
  const { samples, sampleRate } = createSyntheticTake(PRESETS[slotIndex])
  const blob = encodeWav(
    samples.subarray(0, TAKE_SECONDS * sampleRate),
    sampleRate,
  )

  return {
    ...DEFAULT_LAYER_SETTINGS,
    take: {
      blob,
      mimeType: blob.type,
      recordedAt: new Date(),
      stopReason: 'user',
      hasAutoGain: false,
      source: 'recorded',
    },
  }
}

function setLayer(slotIndex: number, layer: Layer | null) {
  layers.value = layers.value.with(slotIndex, layer)
}

setLayer(0, createLayer(0))
setLayer(1, createLayer(1))
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="voice-layers-test-page">
    <ProgramHeader programKey="voiceLayers" titleSuffix="(Test)" />
    <p class="text-center text-sm text-(--p-text-muted-color)">
      Record adds a made-up take. No microphone.
    </p>
    <VoiceLayersDisplay
      v-model:shouldHearTracks="shouldHearTracks"
      v-model:bpm="bpm"
      v-model:shouldHearBeat="shouldHearBeat"
      :layers="layers"
      :player="player"
      @record="(slotIndex) => setLayer(slotIndex, createLayer(slotIndex))"
      @update="
        (slotIndex, changes) =>
          setLayer(slotIndex, { ...layers[slotIndex]!, ...changes })
      "
      @remove="(slotIndex) => setLayer(slotIndex, null)"
    />
  </div>
</template>
