<script setup lang="ts">
import type { RecordingStopReason } from '@/components/song-analyser/useVoiceRecorder'
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import { frequencyToNote } from '@/utils/noteUtils'

import { useLayerRecording } from './useLayerRecording'
import { type LayersPlayer, useLayersPlayer } from './useLayersPlayer'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'

const store = useVoiceLayersStore()
const { layers, isRestoring, shouldHearTracks, bpm, shouldHearBeat } =
  storeToRefs(store)
void store.restore()

const stopReason = ref<RecordingStopReason | null>(null)
const layersPlayer = useLayersPlayer(() => layers.value)
const recording = useLayerRecording({
  tracks: () => layersPlayer.tracks.value,
  shouldHearTracks: () => shouldHearTracks.value,
  bpm: () => bpm.value,
  shouldHearBeat: () => shouldHearBeat.value,
  onTake: (slotIndex, take, trim) => {
    stopReason.value = take.stopReason
    store.setTake(slotIndex, take, trim)
  },
})

const { isPreviewEnabled } = useSettings()

/* Play or Record was pressed, and the preview's mic goes first */
const isHandingOver = ref(false)
/* Set as recording starts: whether the preview's mic stays open through the
 * take. If it was closed it stays closed, even when Record is what brings the
 * permission: opening it mid-take would stall the recording. */
const isPreviewMicKeptThroughTake = ref(false)

/*
 * "See my voice", to warm up and find the note before recording. Unlike in
 * Voice Effects it goes on once there are tracks: each new one needs it.
 *
 * On iOS an open mic plays the tracks at quiet call level, and must not overlap
 * with the recorder's, so there it closes for both. Elsewhere it stays open:
 * closing an echo-cancelled mic stalls the sound and the take a second later
 * (docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md). That also lets
 * the singer rehearse to the tracks, in headphones.
 */
const {
  previewFrequency,
  previewMidi,
  isPreviewListening,
  rawLevel,
  rawPeakLevel,
} = useIdlePreview({
  isGameActive: computed(() => {
    const isRecording = recording.status.value !== 'idle'
    if (isPlaybackQuietWhileMicOpen()) {
      return isHandingOver.value || isRecording || layersPlayer.isPlaying.value
    }

    return isRecording && !isPreviewMicKeptThroughTake.value
  }),
  isEnabled: isPreviewEnabled,
})

const previewNote = computed(() =>
  previewFrequency.value === null
    ? null
    : frequencyToNote(previewFrequency.value, previewMidi.value ?? undefined),
)
const previewLevel = computed(() => ({
  rms: rawLevel.value,
  peak: rawPeakLevel.value,
}))

/* Runs `begin` once a preview mic that has to close is closed. Only a tick
 * later, so iOS still counts it as started by the tap. */
async function handOverMic(begin: () => void | Promise<void>) {
  isHandingOver.value = true
  await nextTick()
  try {
    await begin()
  } finally {
    isHandingOver.value = false
  }
}

const player: LayersPlayer = {
  ...layersPlayer,
  play: () => void handOverMic(layersPlayer.play),
  playOnly: (slotIndex) =>
    void handOverMic(() => layersPlayer.playOnly(slotIndex)),
}

/* A new take starts at 0:00, so the playhead goes there too */
function handleRecord(slotIndex: number) {
  stopReason.value = null
  if (player.isPlaying.value) player.pause()
  player.seekTo(0)
  isPreviewMicKeptThroughTake.value = isPreviewListening.value
  void handOverMic(() => recording.start(slotIndex))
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
    :previewNote="previewNote"
    :previewLevel="previewLevel"
    @record="handleRecord"
    @update="store.updateLayer"
    @remove="store.removeLayer"
  />
</template>
