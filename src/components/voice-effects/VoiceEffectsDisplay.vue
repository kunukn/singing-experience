<script setup lang="ts">
import { useFileDialog, watchDebounced } from '@vueuse/core'

import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import { useShowLiveNotes } from '@/components/song-analyser/liveNotesSetting'
import LiveWaveform from '@/components/song-analyser/LiveWaveform.vue'
import {
  megabytesPerMinute,
  useRecordingBitDepth,
} from '@/components/song-analyser/recordingQuality'
import TakePlayer from '@/components/song-analyser/TakePlayer.vue'
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MS,
  type UploadErrorKey,
} from '@/components/song-analyser/uploadedTake'
import {
  MAX_RECORDING_MS,
  type RecorderErrorKey,
  type RecorderStatus,
  type Take,
} from '@/components/song-analyser/useVoiceRecorder'
import type { NoteInfo } from '@/utils/noteUtils'

import type { RenderedTake } from './useEffectRender'
import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  VOICE_EFFECTS,
  type VoiceEffect,
} from './voiceEffects'

/* Waits for the slider to rest, so a drag renders once, not at every step.
 * Also covers arrow keys, which fire no drag-end event. */
const AMOUNT_SETTLE_MS = 300

type Props = {
  status: RecorderStatus
  elapsedMs: number
  take: Take | null
  errorKey: RecorderErrorKey | UploadErrorKey | null
  /* A picked file is being checked before it replaces the take. */
  isOpeningFile?: boolean
  liveStream?: MediaStream | null
  /* The test page supplies takes itself and never touches the microphone. */
  isSimulated?: boolean
  /* The take with the effect on it, or the raw take for Original. */
  rendered: RenderedTake | null
  isRendering: boolean
  hasRenderFailed: boolean
  /* The note heard by "See my voice" before recording. */
  previewNote?: NoteInfo | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  record: []
  stop: []
  clear: []
  upload: [file: File]
}>()

const effect = defineModel<VoiceEffect>('effect', { required: true })
const amount = defineModel<number>('amount', { required: true })
const isAutotuneOn = defineModel<boolean>('isAutotuneOn', { required: true })

const { t } = useI18n()

const { isPreviewEnabled } = useSettings()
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

/* The slider moves this at once; the effect follows when it rests. */
const draftAmount = ref(amount.value)
watch(amount, (value) => {
  draftAmount.value = value
})
watchDebounced(
  draftAmount,
  (value) => {
    amount.value = value
  },
  { debounce: AMOUNT_SETTLE_MS },
)

const maxSeconds = MAX_RECORDING_MS / 1000
const maxUploadMinutes = MAX_UPLOAD_MS / 60_000
/* Only the upload errors use these; other messages ignore them. */
const errorParams = {
  minutes: maxUploadMinutes,
  megabytes: MAX_UPLOAD_BYTES / 1_000_000,
}
const hint = computed(() =>
  [
    t('voiceEffects.hint', { seconds: maxSeconds }),
    t('songAnalyser.upload.hint', { minutes: maxUploadMinutes }),
    t('songAnalyser.storage.memoryOnly'),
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
const showTake = computed(() => props.status === 'idle' && props.take !== null)
const canPreview = computed(
  () => !props.isSimulated && props.status === 'idle' && props.take === null,
)
const timeLeft = computed(() =>
  formatClock(Math.max(0, MAX_RECORDING_MS - props.elapsedMs)),
)
const stopMessageKey = computed(() => {
  if (props.take?.stopReason === 'limit') return 'songAnalyser.stopped.limit'
  if (props.take?.stopReason === 'interrupted') {
    return 'songAnalyser.stopped.interrupted'
  }

  return null
})

/* PrimeButton instances: their root element is the <button> */
type ButtonInstance = { $el: HTMLElement } | null
const recordButton = useTemplateRef<ButtonInstance>('recordButton')
const stopButton = useTemplateRef<ButtonInstance>('stopButton')
/* Record had focus when pressed, so the next key press should be able to
 * stop. Mouse presses in Safari don't focus a button, so focus stays put. */
let shouldFocusStop = false

function handleRecord() {
  shouldFocusStop = document.activeElement === recordButton.value?.$el
  emit('record')
}

/* Record disappears as recording starts and focus would fall back to the
 * page. 'post', so Stop is on screen to take it. A start that fails (mic
 * refused) goes back to idle and forgets the request. */
watch(
  () => props.status,
  (status) => {
    if (status === 'recording' && shouldFocusStop) {
      stopButton.value?.$el.focus()
    }
    if (status !== 'starting') shouldFocusStop = false
  },
  { flush: 'post' },
)

function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')

  return `${minutes}:${seconds}`
}
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4"
    data-testid="voice-effects-display"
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
        data-testid="effects-stop"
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
        :disabled="isBusy || isOpeningFile"
        data-testid="effects-record"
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
        data-testid="effects-quality"
      >
        <template #option="{ option }">
          <span :title="option.detail" aria-hidden="true">
            {{ option.label }}
          </span>
          <span class="sr-only">{{ option.label }}, {{ option.detail }}</span>
        </template>
      </PrimeSelectButton>
      <span
        v-if="isRecording"
        role="timer"
        class="flex items-center gap-2 text-sm text-(--p-text-muted-color) tabular-nums"
        data-testid="effects-time-left"
      >
        <span
          class="size-2.5 rounded-full bg-(--p-red-500) motion-safe:animate-pulse"
          aria-hidden="true"
        />
        {{ t('songAnalyser.timeLeft', { time: timeLeft }) }}
      </span>
      <ToggleIconButton
        v-if="isRecording"
        v-model="showLiveNotes"
        control="liveNotes"
        labelFrom="xs"
        data-testid="effects-live-notes"
      />
      <ToggleIconButton
        v-if="canPreview"
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        labelFrom="always"
        data-testid="effects-preview"
      />
      <PrimeButton
        v-if="!isRecording"
        :label="t('songAnalyser.upload.choose')"
        icon="pi pi-upload"
        size="small"
        severity="secondary"
        rounded
        :loading="isOpeningFile"
        :disabled="isBusy || isOpeningFile"
        data-testid="effects-upload"
        @click="fileDialog.open()"
      />
      <PrimeButton
        v-if="take && !isRecording && !isBusy"
        :label="t('generic.clear')"
        icon="pi pi-trash"
        size="small"
        severity="secondary"
        rounded
        data-testid="effects-clear"
        @click="emit('clear')"
      />
    </div>

    <LiveNoteReadout
      v-if="canPreview && isPreviewEnabled"
      :noteInfo="previewNote ?? null"
    />

    <LiveWaveform
      v-if="isRecording && liveStream"
      :stream="liveStream"
      :showNotes="showLiveNotes"
    />

    <p
      v-if="errorKey"
      class="text-sm text-(--p-red-400)"
      data-testid="effects-error"
    >
      {{ t(errorKey, errorParams) }}
    </p>

    <template v-if="showTake && take">
      <p
        v-if="stopMessageKey"
        class="text-sm text-(--p-text-muted-color)"
        data-testid="effects-stop-message"
      >
        {{ t(stopMessageKey) }}
      </p>

      <fieldset class="flex flex-col gap-3" data-testid="effect-picker">
        <legend class="mb-2 font-semibold">
          {{ t('voiceEffects.pickEffect') }}
        </legend>
        <div class="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          <div
            v-for="option in VOICE_EFFECTS"
            :key="option"
            class="flex items-center gap-2"
          >
            <PrimeRadioButton
              v-model="effect"
              :inputId="`voice-effect-${option}`"
              name="voice-effect"
              :value="option"
              :data-testid="`effect-${option}`"
            />
            <label :for="`voice-effect-${option}`" class="cursor-pointer">
              {{ t(`voiceEffects.effects.${option}`) }}
            </label>
          </div>
        </div>
      </fieldset>

      <!-- Stacks on any effect, Original included -->
      <div class="flex">
        <ToggleIconButton
          v-model="isAutotuneOn"
          control="autotune"
          labelFrom="always"
          data-testid="effects-autotune"
        />
      </div>

      <!-- Kept in place for Original, so the player doesn't jump -->
      <div
        class="flex items-center gap-4"
        :class="{ invisible: effect === 'original' }"
        data-testid="effect-amount"
      >
        <span id="voice-effect-amount" class="text-sm">
          {{ t('voiceEffects.amount') }}
        </span>
        <PrimeSlider
          v-model="draftAmount"
          :min="AMOUNT_MIN"
          :max="AMOUNT_MAX"
          :step="AMOUNT_STEP"
          ariaLabelledby="voice-effect-amount"
          class="max-w-80 flex-1"
        />
      </div>

      <p
        class="text-sm text-(--p-text-muted-color)"
        :class="{ invisible: !isRendering }"
        aria-live="polite"
        data-testid="effects-rendering"
        :data-rendering="isRendering"
      >
        {{ isRendering ? t('voiceEffects.rendering') : '' }}&nbsp;
      </p>

      <p
        v-if="hasRenderFailed"
        role="alert"
        class="text-sm text-(--p-red-400)"
        data-testid="effects-render-error"
      >
        {{ t('voiceEffects.renderFailed') }}
      </p>

      <TakePlayer
        v-if="rendered"
        :blob="rendered.blob"
        :mimeType="rendered.mimeType"
        :recordedAt="take.recordedAt"
        :fileNameSuffix="rendered.fileNameSuffix"
      />
    </template>
  </div>
</template>
