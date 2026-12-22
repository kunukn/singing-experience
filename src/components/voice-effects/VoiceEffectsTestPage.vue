<script setup lang="ts">
import {
  createSyntheticTake,
  SYNTHETIC_PRESET_NAMES,
  type SyntheticPresetName,
} from '@/components/song-analyser/syntheticTake'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import { encodeWav } from '@/components/song-analyser/wavEncoder'

import { useAutotuneMap } from './useAutotuneMap'
import { useEffectRender } from './useEffectRender'
import VoiceEffectsDisplay from './VoiceEffectsDisplay.vue'
import {
  DEFAULT_AMOUNT,
  SPEED_AS_SUNG,
  type EffectSettings,
  type Room,
  type TrimWindow,
  type VoiceEffect,
} from './voiceEffects'

const presetOptions = [...SYNTHETIC_PRESET_NAMES]
const presetName = ref<SyntheticPresetName>('steadyScale')
const take = shallowRef<Take | null>(null)
const effect = ref<VoiceEffect>('original')
const amount = ref(DEFAULT_AMOUNT)
const room = ref<Room>('none')
const roomAmount = ref(DEFAULT_AMOUNT)
const isAutotuneOn = ref(false)
const transpose = ref(0)
const fineTune = ref(0)
const isCartoonOn = ref(false)
const voiceColour = ref(0)
const bass = ref(0)
const treble = ref(0)
const speed = ref(SPEED_AS_SUNG)
const trim = shallowRef<TrimWindow | null>(null)
const settings = computed<EffectSettings>(() => ({
  effect: effect.value,
  amount: amount.value,
  room: room.value,
  roomAmount: roomAmount.value,
  isAutotuneOn: isAutotuneOn.value,
  transpose: transpose.value,
  fineTune: fineTune.value,
  isCartoonOn: isCartoonOn.value,
  voiceColour: voiceColour.value,
  bass: bass.value,
  treble: treble.value,
  speed: speed.value,
  trim: trim.value,
}))
const { rendered, isRendering, hasFailed, durationMs, waveform } =
  useEffectRender(take, settings)
const isNotesMapOpen = ref(false)
const notesMap = useAutotuneMap(take, isNotesMapOpen)
/* A new take starts whole */
watch(take, () => {
  trim.value = null
})

function createTake(blob: Blob): Take {
  return {
    blob,
    mimeType: blob.type,
    recordedAt: new Date(),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  }
}

function loadPreset(name: SyntheticPresetName) {
  const { samples, sampleRate } = createSyntheticTake(name)

  take.value = createTake(encodeWav(samples, sampleRate))
}

/* Real singing, with no microphone */
function handleFileSelect(event: { files: File[] }) {
  const [file] = event.files
  if (file) take.value = createTake(file)
}

watch(presetName, loadPreset, { immediate: true })
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col gap-2 p-4"
    data-testid="voice-effects-test-page"
  >
    <h1 class="text-2xl font-semibold">Voice Effects (Test)</h1>
    <div class="flex flex-wrap items-center gap-3">
      <PrimeSelect
        v-model="presetName"
        :options="presetOptions"
        size="small"
        data-testid="voice-effects-preset"
      />
      <PrimeFileUpload
        mode="basic"
        accept="audio/*"
        customUpload
        chooseLabel="Load a file"
        data-testid="voice-effects-file"
        @select="handleFileSelect"
      />
    </div>
    <VoiceEffectsDisplay
      v-model:effect="effect"
      v-model:amount="amount"
      v-model:room="room"
      v-model:roomAmount="roomAmount"
      v-model:isAutotuneOn="isAutotuneOn"
      v-model:transpose="transpose"
      v-model:fineTune="fineTune"
      v-model:isCartoonOn="isCartoonOn"
      v-model:voiceColour="voiceColour"
      v-model:bass="bass"
      v-model:treble="treble"
      v-model:speed="speed"
      v-model:trim="trim"
      v-model:isNotesMapOpen="isNotesMapOpen"
      status="idle"
      :elapsedMs="0"
      :take="take"
      :errorKey="null"
      isSimulated
      :rendered="rendered"
      :isRendering="isRendering"
      :hasRenderFailed="hasFailed"
      :durationMs="durationMs"
      :waveform="waveform"
      :notesMap="notesMap.map.value"
      :notesMapStatus="notesMap.status.value"
      :notesMapProgress="notesMap.progress.value"
    />
  </div>
</template>
