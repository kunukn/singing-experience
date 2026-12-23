<script setup lang="ts">
import {
  type CopySource,
  useCopyFrom,
} from '@/components/copy-from/useCopyFrom'
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import { frequencyToNote } from '@/utils/noteUtils'

import { createUploadedTake, type UploadErrorKey } from './uploadedTake'
import SongAnalyserDisplay from './SongAnalyserDisplay.vue'
import { useVoiceRecorder } from './useVoiceRecorder'

const recorder = useVoiceRecorder()
const takeStore = useVoiceTakeStore()
const { isPreviewEnabled } = useSettings()

const isTakeRestored = ref(false)
const isPreparingToRecord = ref(false)
/* Set as recording starts: whether the preview's mic stays as it is through the
 * take, see handleRecord. */
const isPreviewMicKeptThroughTake = ref(false)
const isOpeningFile = ref(false)
const uploadErrorKey = ref<UploadErrorKey | null>(null)

const {
  sources: copySources,
  isCopying,
  errorKey: copyErrorKey,
  copy,
} = useCopyFrom('songAnalyser')

void takeStore.restore().finally(() => {
  isTakeRestored.value = true
})

/* A shown take keeps the mic closed: on iOS an open mic plays it at quiet call
 * level, and the mic would hear the playback. Waiting for the restore stops the
 * mic opening for a moment before a saved take arrives. */
const { previewFrequency, previewMidi, rawLevel, rawPeakLevel } =
  useIdlePreview({
    isGameActive: computed(() => {
      if (!isTakeRestored.value || takeStore.take !== null) return true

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
const previewLevel = computed(() => ({
  rms: rawLevel.value,
  peak: rawPeakLevel.value,
}))

/*
 * Recording again replaces the take in the picked spot without asking: most
 * takes are quick tries that nobody means to keep. The old take stays until the
 * new one arrives, so a misclick can be taken back with Keep old take, and a mic
 * that fails to open or an empty take loses nothing. After that, Keep both can
 * bring it back, while a spot is free.
 *
 * On iOS the preview's mic closes before the recorder's opens. Closing it while
 * the recorder's is still pending would leave no live stream, which moves iOS to
 * the 'playback' session and cuts capture. Closing it after would overlap two
 * streams with different constraints, and any resulting mute ends the take.
 *
 * Elsewhere the preview's mic stays as it is through the take, open or closed.
 * It is echo-cancelled, and the recorder's is raw: closing it as recording
 * starts stalled the capture a second in, and 40–115 ms of the take were lost;
 * opening one stalls it at once
 * (docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md). Chrome on macOS
 * fires no mute for the overlap, and nothing plays to cancel, so the take is
 * the same.
 */
async function handleRecord() {
  uploadErrorKey.value = null
  copyErrorKey.value = null
  isPreviewMicKeptThroughTake.value =
    !isPlaybackQuietWhileMicOpen() &&
    isTakeRestored.value &&
    takeStore.take === null
  isPreparingToRecord.value = true
  await nextTick()
  await recorder.start()
  isPreparingToRecord.value = false
}

/* A file that can't be used leaves the current take alone. A recording started
 * while the file was checked wins. The spot is the one picked as the file was:
 * the singer may leave and come back while it is checked. */
async function handleUpload(file: File) {
  const spot = takeStore.selectedSpot
  uploadErrorKey.value = null
  copyErrorKey.value = null
  isOpeningFile.value = true
  const result = await createUploadedTake(file)
  isOpeningFile.value = false

  if ('errorKey' in result) {
    uploadErrorKey.value = result.errorKey

    return
  }

  if (recorder.status.value === 'idle') {
    takeStore.setTake(result.take, spot)
  }
}

function handleCopyFrom(source: CopySource) {
  uploadErrorKey.value = null
  void copy(source, ({ take }) => takeStore.addCopy(take))
}
</script>

<template>
  <SongAnalyserDisplay
    v-model:selectedSpot="takeStore.selectedSpot"
    :filledSpots="takeStore.filledSpots"
    :spotLevels="takeStore.spotLevels"
    :canKeepBoth="takeStore.canKeepBoth"
    :status="recorder.status.value"
    :elapsedMs="recorder.elapsedMs.value"
    :take="takeStore.take"
    :errorKey="uploadErrorKey ?? copyErrorKey ?? recorder.errorKey.value"
    :isOpeningFile="isOpeningFile"
    :copySources="copySources"
    :isCopying="isCopying"
    :canCopy="isTakeRestored"
    :hasFreeSpot="takeStore.freeSpot !== null"
    :liveStream="recorder.liveStream.value"
    :savedAnalysis="takeStore.analysis"
    :previewNote="previewNote"
    :previewLevel="previewLevel"
    @record="handleRecord"
    @stop="recorder.stop()"
    @cancel="recorder.cancel()"
    @upload="handleUpload"
    @copyFrom="handleCopyFrom"
    @clear="takeStore.clear()"
    @keepBoth="takeStore.keepBoth()"
    @analyzed="takeStore.setAnalysis($event)"
  />
</template>
