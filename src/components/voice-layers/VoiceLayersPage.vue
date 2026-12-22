<script setup lang="ts">
import type { RecordingStopReason } from '@/components/song-analyser/useVoiceRecorder'

import { useLayerRecording } from './useLayerRecording'
import { useLayersPlayer } from './useLayersPlayer'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'

const store = useVoiceLayersStore()
const { layers, isRestoring, shouldHearTracks, bpm, shouldHearBeat } =
  storeToRefs(store)
void store.restore()

const stopReason = ref<RecordingStopReason | null>(null)
const player = useLayersPlayer(() => layers.value)
const recording = useLayerRecording({
  tracks: () => player.tracks.value,
  shouldHearTracks: () => shouldHearTracks.value,
  bpm: () => bpm.value,
  shouldHearBeat: () => shouldHearBeat.value,
  onTake: (slotIndex, take, trim) => {
    stopReason.value = take.stopReason
    store.setTake(slotIndex, take, trim)
  },
})

/* A new take starts at 0:00, so the playhead goes there too */
function handleRecord(slotIndex: number) {
  stopReason.value = null
  if (player.isPlaying.value) player.pause()
  player.seekTo(0)
  void recording.start(slotIndex)
}
</script>

<template>
  <VoiceLayersDisplay
    v-model:shouldHearTracks="shouldHearTracks"
    v-model:bpm="bpm"
    v-model:shouldHearBeat="shouldHearBeat"
    :layers="layers"
    :isRestoring="isRestoring"
    :player="player"
    :recording="recording"
    :stopReason="stopReason"
    @record="handleRecord"
    @update="store.updateLayer"
    @remove="store.removeLayer"
  />
</template>
