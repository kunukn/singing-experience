<script setup lang="ts">
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import { frequencyToNote } from '@/utils/noteUtils'
import {
  createUploadedTake,
  type UploadErrorKey,
} from '@/components/song-analyser/uploadedTake'
import { useVoiceRecorder } from '@/components/song-analyser/useVoiceRecorder'

import { useAutotuneMap } from './useAutotuneMap'
import { useEffectRender } from './useEffectRender'
import VoiceEffectsDisplay from './VoiceEffectsDisplay.vue'

const store = useVoiceEffectsStore()
const {
  take,
  effect,
  amount,
  room,
  roomAmount,
  isAutotuneOn,
  transpose,
  isCartoonOn,
  voiceColour,
  bass,
  treble,
  trim,
  isNotesMapOpen,
  settings,
} = storeToRefs(store)
const recorder = useVoiceRecorder({ onTake: store.setTake })
const { rendered, isRendering, hasFailed, durationMs, waveform } =
  useEffectRender(take, settings)
const notesMap = useAutotuneMap(take, isNotesMapOpen)

const { isPreviewEnabled } = useSettings()

const isTakeRestored = ref(false)
const isOpeningFile = ref(false)
const uploadErrorKey = ref<UploadErrorKey | null>(null)
const isPreparingToRecord = ref(false)
/* Set as recording starts: whether the preview's mic stays as it is through the
 * take, see handleRecord. */
const isPreviewMicKeptThroughTake = ref(false)

void store.restore().finally(() => {
  isTakeRestored.value = true
})

/* "See my voice" before recording, as in the Song Analyser. A shown take keeps
 * the mic closed: on iOS an open mic plays it at quiet call level, and the mic
 * would hear the playback. Waiting for the restore stops the mic opening for a
 * moment before a saved take arrives. */
const { previewFrequency, previewMidi } = useIdlePreview({
  isGameActive: computed(() => {
    if (!isTakeRestored.value || take.value !== null) return true

    const isRecording =
      isPreparingToRecord.value || recorder.status.value !== 'idle'

    return isRecording && !isPreviewMicKeptThroughTake.value
  }),
  isEnabled: isPreviewEnabled,
})

const previewNote = computed(() =>
  previewFrequency.value === null
    ? null
    : frequencyToNote(previewFrequency.value, previewMidi.value ?? undefined),
)

/*
 * Recording again replaces the take without asking, as in the Song Analyser:
 * most takes are quick tries. The old take, with its trim, stays until the new
 * one arrives, so Keep old take can bring it back.
 *
 * The preview's mic is handed over the same way as there (see
 * SongAnalyserPage.handleRecord): on iOS it closes before the recorder's
 * opens; elsewhere it stays as it is through the take, because opening or
 * closing an echo-cancelled mic stalls the raw one recording
 * (docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md).
 */
async function handleRecord() {
  uploadErrorKey.value = null
  isPreviewMicKeptThroughTake.value =
    !isPlaybackQuietWhileMicOpen() && take.value === null
  isPreparingToRecord.value = true
  await nextTick()
  await recorder.start()
  isPreparingToRecord.value = false
}

/* A file that can't be used leaves the current take alone. A recording
 * started while the file was checked wins. */
async function handleUpload(file: File) {
  uploadErrorKey.value = null
  isOpeningFile.value = true
  const result = await createUploadedTake(file)
  isOpeningFile.value = false

  if ('errorKey' in result) {
    uploadErrorKey.value = result.errorKey

    return
  }

  if (recorder.status.value === 'idle') store.setTake(result.take)
}
</script>

<template>
  <VoiceEffectsDisplay
    v-model:effect="effect"
    v-model:amount="amount"
    v-model:room="room"
    v-model:roomAmount="roomAmount"
    v-model:isAutotuneOn="isAutotuneOn"
    v-model:transpose="transpose"
    v-model:isCartoonOn="isCartoonOn"
    v-model:voiceColour="voiceColour"
    v-model:bass="bass"
    v-model:treble="treble"
    v-model:trim="trim"
    v-model:isNotesMapOpen="isNotesMapOpen"
    :status="recorder.status.value"
    :elapsedMs="recorder.elapsedMs.value"
    :take="take"
    :errorKey="uploadErrorKey ?? recorder.errorKey.value"
    :isOpeningFile="isOpeningFile"
    :liveStream="recorder.liveStream.value"
    :rendered="rendered"
    :isRendering="isRendering"
    :hasRenderFailed="hasFailed"
    :durationMs="durationMs"
    :waveform="waveform"
    :previewNote="previewNote"
    :notesMap="notesMap.map.value"
    :notesMapStatus="notesMap.status.value"
    :notesMapProgress="notesMap.progress.value"
    @record="handleRecord"
    @stop="recorder.stop()"
    @cancel="recorder.cancel()"
    @upload="handleUpload"
    @clear="store.clear()"
  />
</template>
