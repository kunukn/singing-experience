<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'

import type { CopyErrorKey } from '@/components/copy-from/copyTake'
import CopyFromButton from '@/components/copy-from/CopyFromButton.vue'
import type { CopySource } from '@/components/copy-from/useCopyFrom'
import type { FocusLevel } from '@/components/pitch-detector/focusLevel'
import type { NoteInfo } from '@/utils/noteUtils'

import type { TakeAnalysis } from './analyzeTake'
import ClearSingingProgress from './ClearSingingProgress.vue'
import LiveNoteReadout from './LiveNoteReadout.vue'
import RecordingClock from './RecordingClock.vue'
import LiveWaveform from './LiveWaveform.vue'
import { useShowLiveNotes } from './liveNotesSetting'
import { megabytesPerMinute, useRecordingBitDepth } from './recordingQuality'
import TakeAnalysisPanel from './TakeAnalysisPanel.vue'
import TakePlayer from './TakePlayer.vue'
import TakeSpotPicker from './TakeSpotPicker.vue'
import { MIN_RATED_VOICED_MS } from './takeRating'
import { useRecordStopFocus } from './useRecordStopFocus'
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MS,
  type UploadErrorKey,
} from './uploadedTake'
import {
  MAX_RECORDING_MS,
  type RecorderErrorKey,
  type RecorderStatus,
  type Take,
} from './useVoiceRecorder'
import type { SoundLevel } from './voiceVolume'
import VolumeBar from './VolumeBar.vue'

type Props = {
  status: RecorderStatus
  elapsedMs: number
  take: Take | null
  errorKey: RecorderErrorKey | UploadErrorKey | CopyErrorKey | null
  /* A picked file is being checked before it replaces the take. */
  isOpeningFile?: boolean
  /* Recordings in other programs. Left out on the test page. */
  copySources?: readonly CopySource[]
  /* One of them is on its way here */
  isCopying?: boolean
  /* Saved takes are in, so an empty spot is really empty */
  canCopy?: boolean
  hasFreeSpot?: boolean
  liveStream?: MediaStream | null
  /* The test page supplies takes itself and never touches the microphone. */
  isSimulated?: boolean
  /* Results from an earlier visit to the page, restored with the take. */
  savedAnalysis?: TakeAnalysis | null
  /* The note heard by "See my voice" before recording. */
  previewNote?: NoteInfo | null
  /* How loud the mic hears the singer before recording */
  previewLevel?: SoundLevel
  /* One per spot for a take: whether there is one in it, and how it did once
   * analysed. Left out on the test page, which keeps one take. */
  filledSpots?: readonly boolean[]
  spotLevels?: readonly (FocusLevel | null)[]
  /* The last take was recorded over another, and there is room for both */
  canKeepBoth?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  filledSpots: () => [],
  copySources: () => [],
})

const emit = defineEmits<{
  record: []
  stop: []
  /* Throw the new recording away and keep the take from before */
  cancel: []
  clear: []
  upload: [file: File]
  copyFrom: [source: CopySource]
  analyzed: [analysis: TakeAnalysis]
  keepBoth: []
}>()

/* Where the take on screen is, and where the next one goes */
const selectedSpot = defineModel<number>('selectedSpot', { default: 0 })

const { t } = useI18n()
const { isPreviewEnabled, isSaveRecordingsEnabled } = useSettings()

const playerElement =
  useTemplateRef<InstanceType<typeof TakePlayer>>('playerElement')
const playheadMs = ref(0)
const showLiveNotes = useShowLiveNotes()
const bitDepth = useRecordingBitDepth()
const qualityOptions = computed(() =>
  (
    [
      { value: 16, label: t('songAnalyser.quality.standard') },
      { value: 24, label: t('songAnalyser.quality.studio') },
    ] as const
  ).map((option) => ({
    ...option,
    detail: t('songAnalyser.quality.detail', {
      bits: option.value,
      megabytes: megabytesPerMinute(option.value),
    }),
  })),
)

watch(
  () => props.take,
  () => {
    playheadMs.value = 0
  },
)

const maxSeconds = MAX_RECORDING_MS / 1000
const ratedSeconds = MIN_RATED_VOICED_MS / 1000
const maxUploadMinutes = MAX_UPLOAD_MS / 60_000
/* Only the upload errors use these; other messages ignore them. */
const errorParams = {
  minutes: maxUploadMinutes,
  megabytes: MAX_UPLOAD_BYTES / 1_000_000,
}
const hint = computed(() =>
  [
    t('songAnalyser.hint', { seconds: maxSeconds, minSeconds: ratedSeconds }),
    t(
      isSaveRecordingsEnabled.value
        ? 'songAnalyser.storage.saved'
        : 'songAnalyser.storage.memoryOnly',
    ),
    t('songAnalyser.upload.hint', { minutes: maxUploadMinutes }),
  ].join('\n'),
)

/* The browser's own file picker; reset lets the same file be picked again. */
const fileDialog = useFileDialog({
  accept: 'audio/*',
  multiple: false,
  reset: true,
})
fileDialog.onChange((files) => {
  const file = files?.[0]
  if (file) emit('upload', file)
})
const isBusy = computed(() => props.status === 'starting')
const isRecording = computed(() => props.status === 'recording')
/* Clear singing heard in this recording, so singers know when a rating is
 * possible before they stop. */
const clearSingingSeconds = ref(0)

watch(isRecording, (recording) => {
  if (recording) clearSingingSeconds.value = 0
})
const showTake = computed(() => props.status === 'idle' && props.take !== null)
const canPreview = computed(
  () => !props.isSimulated && props.status === 'idle' && props.take === null,
)
const stopMessageKey = computed(() => {
  if (props.take?.stopReason === 'limit') return 'songAnalyser.stopped.limit'
  if (props.take?.stopReason === 'interrupted') {
    return 'songAnalyser.stopped.interrupted'
  }

  return null
})

const recordButton = useTemplateRef<{ $el: HTMLElement }>('recordButton')
const stopButton = useTemplateRef<{ $el: HTMLElement }>('stopButton')
const keepOldTakeButton = useTemplateRef<{ $el: HTMLElement }>(
  'keepOldTakeButton',
)
const { noteRecordPress } = useRecordStopFocus(
  () => props.status,
  recordButton,
  stopButton,
  keepOldTakeButton,
)

function handleRecord() {
  noteRecordPress()
  emit('record')
}
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4"
    data-testid="song-analyser-display"
    :data-status="status"
  >
    <p
      v-if="!isSimulated"
      class="text-sm whitespace-pre-line text-(--p-text-muted-color)"
    >
      {{ hint }}
    </p>

    <div v-if="!isSimulated" class="flex flex-wrap items-center gap-3">
      <PrimeButton
        v-if="isRecording"
        ref="stopButton"
        :label="t('generic.stop')"
        size="small"
        severity="danger"
        rounded
        data-testid="recorder-stop"
        @click="emit('stop')"
      />
      <PrimeButton
        v-else
        ref="recordButton"
        :label="t(take ? 'songAnalyser.recordAgain' : 'songAnalyser.record')"
        icon="pi pi-circle-fill"
        size="small"
        severity="danger"
        rounded
        :loading="isBusy"
        :disabled="isBusy || isOpeningFile || isCopying"
        data-testid="recorder-record"
        @click="handleRecord"
      />
      <!-- Next to Record: the quality applies only to the next recording -->
      <PrimeSelectButton
        v-if="status === 'idle'"
        v-model="bitDepth"
        :options="qualityOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        size="small"
        :aria-label="t('songAnalyser.quality.label')"
        data-testid="recorder-quality"
        :data-bit-depth="bitDepth"
      >
        <template #option="{ option }">
          <span :title="option.detail" aria-hidden="true">
            {{ option.label }}
          </span>
          <span class="sr-only" data-testid="recorder-quality-description">
            {{ option.label }}, {{ option.detail }}
          </span>
        </template>
      </PrimeSelectButton>
      <!-- Before the clock: a misclick on Record again is taken back right
           next to where it happened -->
      <PrimeButton
        v-if="isRecording && take"
        ref="keepOldTakeButton"
        :label="t('songAnalyser.keepOldTake')"
        icon="pi pi-undo"
        size="small"
        severity="secondary"
        rounded
        data-testid="recorder-keep-old-take"
        @click="emit('cancel')"
      />
      <RecordingClock
        v-if="isRecording"
        :elapsedMs="elapsedMs"
        data-testid="recorder-time-left"
      />
      <ClearSingingProgress
        v-if="isRecording && liveStream"
        :seconds="clearSingingSeconds"
        :targetSeconds="ratedSeconds"
      />
      <ToggleIconButton
        v-if="canPreview"
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        labelFrom="always"
        data-testid="recorder-preview"
      />
      <ToggleIconButton
        v-if="isRecording"
        v-model="showLiveNotes"
        control="liveNotes"
        labelFrom="xs"
        data-testid="recorder-live-notes"
      />
      <PrimeButton
        v-if="!isRecording"
        :label="t('songAnalyser.upload.choose')"
        icon="pi pi-upload"
        size="small"
        severity="secondary"
        rounded
        :loading="isOpeningFile"
        :disabled="isBusy || isOpeningFile || isCopying"
        data-testid="recorder-upload"
        @click="fileDialog.open()"
      />
      <CopyFromButton
        v-if="!isRecording && copySources.length > 0"
        :sources="copySources"
        :isFull="!hasFreeSpot"
        :isCopying="isCopying"
        :disabled="isBusy || isOpeningFile || !canCopy"
        @copyFrom="emit('copyFrom', $event)"
      />
      <PrimeButton
        v-if="take && !isRecording && !isBusy"
        :label="t('generic.clear')"
        icon="pi pi-trash"
        size="small"
        severity="secondary"
        rounded
        data-testid="recorder-clear"
        @click="emit('clear')"
      />
    </div>

    <!-- Below the buttons, so they stay put when the first take brings this
         in. Closer to them than the page's gap: it says where they act. -->
    <TakeSpotPicker
      v-model:selectedSpot="selectedSpot"
      class="-mt-4"
      :filledSpots="filledSpots"
      :levels="spotLevels"
      :canKeepBoth="canKeepBoth"
      :isLocked="status !== 'idle' || isOpeningFile || isCopying"
      @keepBoth="emit('keepBoth')"
    />

    <template v-if="canPreview && isPreviewEnabled">
      <VolumeBar
        v-if="previewLevel"
        :level="previewLevel"
        :isSinging="!!previewNote"
      />
      <LiveNoteReadout :noteInfo="previewNote ?? null" />
    </template>

    <LiveWaveform
      v-if="isRecording && liveStream"
      v-model:clearSingingSeconds="clearSingingSeconds"
      :stream="liveStream"
      :showNotes="showLiveNotes"
    />

    <p
      v-if="errorKey"
      class="text-sm text-(--app-red-text)"
      data-testid="recorder-error"
    >
      {{ t(errorKey, errorParams) }}
    </p>

    <template v-if="showTake && take">
      <p
        v-if="stopMessageKey"
        class="text-sm text-(--p-text-muted-color)"
        data-testid="recorder-stop-message"
      >
        {{ t(stopMessageKey) }}
      </p>
      <!-- Pinned while the results below scroll under it, so playing never
           means reaching back up past Record again. Not on phones: the
           downloads wrap there, and the pinned block would take a fifth of
           the screen -->
      <StickyBar isStaticOnPhone data-testid="recorder-player-bar">
        <TakePlayer
          ref="playerElement"
          :key="take.recordedAt.getTime()"
          :blob="take.blob"
          :mimeType="take.mimeType"
          :recordedAt="take.recordedAt"
          @playheadChange="playheadMs = $event"
        />
      </StickyBar>
      <TakeAnalysisPanel
        :key="`analysis-${take.recordedAt.getTime()}`"
        :blob="take.blob"
        :hasAutoGain="take.hasAutoGain"
        :source="take.source"
        :playheadMs="playheadMs"
        :showReadout="isSimulated"
        :savedAnalysis="savedAnalysis"
        @analyzed="emit('analyzed', $event)"
        @seek="playerElement?.seekTo($event)"
        @tonePlay="playerElement?.pause()"
      />
    </template>
  </div>
</template>
