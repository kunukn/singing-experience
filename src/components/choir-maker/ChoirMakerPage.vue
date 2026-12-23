<script setup lang="ts">
import {
  type CopySource,
  useCopyFrom,
} from '@/components/copy-from/useCopyFrom'
import type { RecordingStopReason } from '@/components/song-analyser/useVoiceRecorder'
import type { BeatPreview } from '@/composables/useBeatPreview'
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import { frequencyToNote } from '@/utils/noteUtils'

import { BEATS_PER_BAR } from './beat'
import { useTrackRecording } from './useTrackRecording'
import { type TracksPlayer, useTracksPlayer } from './useTracksPlayer'
import ChoirMakerDisplay from './ChoirMakerDisplay.vue'

const store = useChoirMakerStore()
const {
  tracks,
  isRestoring,
  shouldHearTracks,
  bpm,
  shouldHearBeat,
  isChartOpen,
  room,
  roomAmount,
  speed,
} = storeToRefs(store)
void store.restore()

const stopReason = ref<RecordingStopReason | null>(null)
const tracksPlayer = useTracksPlayer(
  () => tracks.value,
  () => ({ room: room.value, roomAmount: roomAmount.value }),
  () => speed.value,
)
const tempoPreview = useBeatPreview(() => bpm.value, BEATS_PER_BAR)
const recording = useTrackRecording({
  tracks: () => tracksPlayer.mixTracks.value,
  shouldHearTracks: () => shouldHearTracks.value,
  bpm: () => bpm.value,
  shouldHearBeat: () => shouldHearBeat.value,
  onTake: (slotIndex, take, trim) => {
    stopReason.value = take.stopReason
    store.setTake(slotIndex, take, trim)
  },
})

const {
  sources: copySources,
  isCopying,
  errorKey: copyErrorKey,
  copy,
} = useCopyFrom('choirMaker')

const { isPreviewEnabled } = useSettings()

/* Play, Listen or Record was pressed, and the preview's mic goes first */
const isHandingOver = ref(false)
/* Set as recording starts: whether the preview's mic stays open through the
 * take. If it was closed it stays closed, even when Record is what brings the
 * permission: opening it mid-take would stall the recording. */
const isPreviewMicKeptThroughTake = ref(false)

/*
 * "See my voice", to warm up and find the note before recording. Unlike in
 * Voice Effects it goes on once there are tracks: each new one needs it.
 *
 * On iOS an open mic plays the tracks and the beat at quiet call level, and must not overlap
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
      return (
        isHandingOver.value ||
        isRecording ||
        tracksPlayer.isPlaying.value ||
        tempoPreview.isPlaying.value
      )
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

const player: TracksPlayer = {
  ...tracksPlayer,
  play: () => void handOverMic(tracksPlayer.play),
  playOnly: (slotIndex) =>
    void handOverMic(() => tracksPlayer.playOnly(slotIndex)),
}

const beatPreview: BeatPreview = {
  ...tempoPreview,
  start: () => void handOverMic(tempoPreview.start),
}

/* A new take starts at 0:00, so the playhead goes there too */
function handleRecord(slotIndex: number) {
  stopReason.value = null
  copyErrorKey.value = null
  beatPreview.stop()
  if (player.isPlaying.value) player.pause()
  player.seekTo(0)
  isPreviewMicKeptThroughTake.value = isPreviewListening.value
  void handOverMic(() => recording.start(slotIndex))
}

function handleCopyFrom(source: CopySource, slotIndex: number) {
  stopReason.value = null
  void copy(source, ({ take, trim }) => store.addCopy(slotIndex, take, trim))
}
</script>

<template>
  <ChoirMakerDisplay
    v-model:shouldHearTracks="shouldHearTracks"
    v-model:bpm="bpm"
    v-model:shouldHearBeat="shouldHearBeat"
    v-model:isChartOpen="isChartOpen"
    v-model:room="room"
    v-model:roomAmount="roomAmount"
    v-model:speed="speed"
    :tracks="tracks"
    :isRestoring="isRestoring"
    :player="player"
    :beatPreview="beatPreview"
    :recording="recording"
    :stopReason="stopReason"
    :previewNote="previewNote"
    :previewLevel="previewLevel"
    :copySources="copySources"
    :isCopying="isCopying"
    :copyErrorKey="copyErrorKey"
    @record="handleRecord"
    @update="store.updateTrack"
    @copy="store.copyTrack"
    @copyFrom="handleCopyFrom"
    @remove="store.removeTrack"
  />
</template>
