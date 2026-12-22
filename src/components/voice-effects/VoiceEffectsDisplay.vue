<script setup lang="ts">
import { useFileDialog, watchDebounced } from '@vueuse/core'

import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import { useShowLiveNotes } from '@/components/song-analyser/liveNotesSetting'
import LiveWaveform from '@/components/song-analyser/LiveWaveform.vue'
import MelodyMap from '@/components/song-analyser/MelodyMap.vue'
import {
  noteWithCentsLabel,
  type MapNote,
} from '@/components/song-analyser/melodyMapGeometry'
import RecordingClock from '@/components/song-analyser/RecordingClock.vue'
import {
  megabytesPerMinute,
  useRecordingBitDepth,
} from '@/components/song-analyser/recordingQuality'
import TakePlayer from '@/components/song-analyser/TakePlayer.vue'
import TakeSpotPicker from '@/components/song-analyser/TakeSpotPicker.vue'
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MS,
  type UploadErrorKey,
} from '@/components/song-analyser/uploadedTake'
import { useRecordStopFocus } from '@/components/song-analyser/useRecordStopFocus'
import {
  MAX_RECORDING_MS,
  type RecorderErrorKey,
  type RecorderStatus,
  type Take,
} from '@/components/song-analyser/useVoiceRecorder'
import type { SoundLevel } from '@/components/song-analyser/voiceVolume'
import VolumeBar from '@/components/song-analyser/VolumeBar.vue'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import { INTERVAL_KEYS } from '@/utils/intervals'
import { midiToNoteLabel, type NoteInfo } from '@/utils/noteUtils'

import { findSungNote } from './autotuneNotes'
import FineTuneSlider from './FineTuneSlider.vue'
import SliderTicks from './SliderTicks.vue'
import ToneSlider from './ToneSlider.vue'
import type { AutotuneMap, AutotuneMapStatus } from './useAutotuneMap'
import type { RenderedTake } from './useEffectRender'
import {
  AMOUNT_LANDMARKS,
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  isUnchanged,
  KEY_PRESETS,
  MIN_TRIM_MS,
  OWN_VOICE_TRANSPOSE_LIMIT,
  retuneTranspose,
  ROOMS,
  SOUND_AS_SUNG,
  SPEED_AS_SUNG,
  SPEED_LANDMARKS,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
  TONE_MAX,
  TONE_MIN,
  TONE_STEP,
  TRANSPOSE_LANDMARKS,
  TRANSPOSE_MAX,
  TRANSPOSE_MIN,
  TRIM_STEP_MS,
  VOICE_COLOUR_MAX,
  VOICE_COLOUR_MIN,
  VOICE_EFFECTS,
  type Room,
  type TrimWindow,
  type VoiceEffect,
} from './voiceEffects'

/* Waits for a slider to rest, so a drag renders once, not at every step.
 * Also covers arrow keys, which fire no drag-end event. */
const SLIDER_SETTLE_MS = 300
/* The loudest bar's height in the trim bar, leaving a gap inside the frame */
const WAVEFORM_HEIGHT_PERCENT = 70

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
  /* The take's length, known once it is decoded */
  durationMs: number | null
  /* The raw take's loudness, 0–1 per bar, drawn inside the trim bar */
  waveform?: readonly number[] | null
  /* The note heard by "See my voice" before recording. */
  previewNote?: NoteInfo | null
  /* How loud the mic hears the singer before recording */
  previewLevel?: SoundLevel
  /* The notes sung and where autotune moves them, once found */
  notesMap?: AutotuneMap | null
  notesMapStatus?: AutotuneMapStatus
  notesMapProgress?: number
  /* One per spot for a take: whether there is one in it. Left out where only
   * one take is kept, as on the test page. */
  filledSpots?: readonly boolean[]
  /* The last take was recorded over another, and there is room for both */
  canKeepBoth?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  notesMap: null,
  notesMapStatus: 'idle',
  notesMapProgress: 0,
  filledSpots: () => [],
})

const emit = defineEmits<{
  record: []
  stop: []
  /* Throw the new recording away and keep the take from before */
  cancel: []
  clear: []
  upload: [file: File]
  keepBoth: []
}>()

const effect = defineModel<VoiceEffect>('effect', { required: true })
const amount = defineModel<number>('amount', { required: true })
const room = defineModel<Room>('room', { required: true })
const roomAmount = defineModel<number>('roomAmount', { required: true })
const isAutotuneOn = defineModel<boolean>('isAutotuneOn', { required: true })
const transpose = defineModel<number>('transpose', { required: true })
const fineTune = defineModel<number>('fineTune', { required: true })
const isCartoonOn = defineModel<boolean>('isCartoonOn', { required: true })
const voiceColour = defineModel<number>('voiceColour', { required: true })
const bass = defineModel<number>('bass', { required: true })
const treble = defineModel<number>('treble', { required: true })
const speed = defineModel<number>('speed', { required: true })
const trim = defineModel<TrimWindow | null>('trim', { required: true })
const isNotesMapOpen = defineModel<boolean>('isNotesMapOpen', {
  default: false,
})

/* Where the take on screen is, and where the next one goes */
const selectedSpot = defineModel<number>('selectedSpot', { default: 0 })

const { t, locale } = useI18n()

const { isPreviewEnabled, isSaveRecordingsEnabled } = useSettings()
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

/* The slider moves the draft at once; the model follows when it rests. */
function useSettledDraft(model: Ref<number>) {
  const draft = ref(model.value)
  watch(model, (value) => {
    draft.value = value
  })
  watchDebounced(
    draft,
    (value) => {
      model.value = value
    },
    { debounce: SLIDER_SETTLE_MS },
  )

  return draft
}

const draftAmount = useSettledDraft(amount)
const draftRoomAmount = useSettledDraft(roomAmount)
const draftTranspose = useSettledDraft(transpose)
const draftFineTune = useSettledDraft(fineTune)
const draftVoiceColour = useSettledDraft(voiceColour)
const draftBass = useSettledDraft(bass)
const draftTreble = useSettledDraft(treble)
const draftSpeed = useSettledDraft(speed)

/* The amount as a level, 1 to 10, not a percentage: the lowest step is the
 * effect's lightest setting, which still sounds. */
const MAX_LEVEL = AMOUNT_MAX / AMOUNT_STEP
const levelFormat = computed(() => new Intl.NumberFormat(locale.value))

function formatLevel(amountValue: number) {
  return t('voiceEffects.amountLevel', {
    level: levelFormat.value.format(amountValue / AMOUNT_STEP),
    max: levelFormat.value.format(MAX_LEVEL),
  })
}

/* A tick's label: the level alone, the readout carries the "of 10" */
const levelTick = (amountValue: number) => ({
  value: amountValue,
  label: levelFormat.value.format(amountValue / AMOUNT_STEP),
})
const amountLandmarks = computed(() => AMOUNT_LANDMARKS.map(levelTick))
const amountCurrent = computed(() => levelTick(draftAmount.value))
const roomAmountCurrent = computed(() => levelTick(draftRoomAmount.value))

const amountReadout = computed(() => formatLevel(draftAmount.value))
/* The widest the readout gets, so it never changes width */
const amountReadoutSizer = computed(() => formatLevel(AMOUNT_MAX))
const amountSliderPt = computed(() => ({
  handle: { 'aria-valuetext': amountReadout.value },
}))
const roomAmountReadout = computed(() => formatLevel(draftRoomAmount.value))
const roomAmountSliderPt = computed(() => ({
  handle: { 'aria-valuetext': roomAmountReadout.value },
}))

/* +3 semitones, -2 semitones; the key sung has its own words */
const signedFormat = computed(
  () => new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }),
)

function formatTranspose(semitones: number) {
  if (semitones === 0) return t('voiceEffects.transposeNone')

  return t(
    'voiceEffects.transposeSteps',
    { count: signedFormat.value.format(semitones) },
    Math.abs(semitones),
  )
}

/* The name a singer knows a move by. The sign already says up or down. */
function formatInterval(semitones: number) {
  const key = INTERVAL_KEYS[Math.abs(semitones) - 1]
  return key ? t(`voiceEffects.intervals.${key}`) : ''
}

const transposeReadout = computed(() => formatTranspose(draftTranspose.value))
const transposeInterval = computed(() => formatInterval(draftTranspose.value))
/* Every width each line can take, stacked, so the readout never changes
 * width */
const transposeReadoutSizers = computed(() =>
  [0, TRANSPOSE_MIN, TRANSPOSE_MAX].map(formatTranspose),
)
const transposeIntervalSizers = computed(() =>
  INTERVAL_KEYS.map((_, index) => formatInterval(index + 1)),
)
/* -12, -7, 0, +7, +12: signed, as the readout is */
const transposeLandmarks = computed(() =>
  TRANSPOSE_LANDMARKS.map((value) => ({
    value,
    label: signedFormat.value.format(value),
  })),
)
/* Over the handle: the number only, the readout carries the unit */
const transposeCurrent = computed(() => ({
  value: draftTranspose.value,
  label: signedFormat.value.format(draftTranspose.value),
}))
const transposeSliderPt = computed(() => ({
  handle: {
    'aria-valuetext': transposeInterval.value
      ? t('voiceEffects.transposeWithInterval', {
          steps: transposeReadout.value,
          interval: transposeInterval.value,
        })
      : transposeReadout.value,
  },
}))

/* 0.75×, 1.5×: the speed as a multiple of the speed sung, as players show it */
const speedFormat = computed(
  () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }),
)

function formatSpeed(percent: number) {
  return t('voiceEffects.speedValue', {
    speed: speedFormat.value.format(percent / SPEED_AS_SUNG),
  })
}

const speedTick = (value: number) => ({ value, label: formatSpeed(value) })
const speedLandmarks = computed(() => SPEED_LANDMARKS.map(speedTick))
const speedCurrent = computed(() => speedTick(draftSpeed.value))
const speedReadout = computed(() => formatSpeed(draftSpeed.value))
/* Every width the readout can take, stacked, so it never changes width */
const speedReadoutSizers = computed(() =>
  Array.from({ length: (SPEED_MAX - SPEED_MIN) / SPEED_STEP + 1 }, (_, index) =>
    formatSpeed(SPEED_MIN + index * SPEED_STEP),
  ),
)
const speedSliderPt = computed(() => ({
  handle: { 'aria-valuetext': speedReadout.value },
}))

/* Follows the sliders at once, like the readout: a hint, nothing is held
 * back. The retune is what turns rough, and Voice adds to it. Fine tune is
 * too little to hear in that, and would show the hint right at the limit. */
const isOwnVoiceStretched = computed(
  () =>
    !isCartoonOn.value &&
    Math.abs(
      retuneTranspose({
        isCartoonOn: isCartoonOn.value,
        transpose: draftTranspose.value,
        fineTune: 0,
        voiceColour: draftVoiceColour.value,
      }),
    ) > OWN_VOICE_TRANSPOSE_LIMIT,
)
const ownVoiceHint = computed(() =>
  t('voiceEffects.transposeOwnVoiceHint', {
    count: levelFormat.value.format(OWN_VOICE_TRANSPOSE_LIMIT),
  }),
)

/* Through the slider's wait, so quick taps render once, at the last one */
function stepTranspose(direction: -1 | 1) {
  draftTranspose.value = Math.min(
    TRANSPOSE_MAX,
    Math.max(TRANSPOSE_MIN, draftTranspose.value + direction),
  )
}

/* Straight to the model, not through the slider's wait: a tap is one step.
 * The draft too, or a step still waiting would write over the preset. */
function applyKeyPreset(preset: (typeof KEY_PRESETS)[number]) {
  transpose.value = draftTranspose.value = preset.transpose
  isCartoonOn.value = true
}

/* Read from the sliders, so the button follows them at once. Only what can
 * be heard counts: the trim is left out, and amount on Original, room amount
 * with no room or Cartoon voice in the key sung change nothing. */
const isSoundAsSung = computed(() =>
  isUnchanged({
    effect: effect.value,
    amount: draftAmount.value,
    room: room.value,
    roomAmount: draftRoomAmount.value,
    isAutotuneOn: isAutotuneOn.value,
    transpose: draftTranspose.value,
    fineTune: draftFineTune.value,
    isCartoonOn: isCartoonOn.value,
    voiceColour: draftVoiceColour.value,
    bass: draftBass.value,
    treble: draftTreble.value,
    speed: draftSpeed.value,
    trim: null,
  }),
)

/*
 * "Back to original": every sound setting as sung, the trim kept. The drafts
 * are set too: a slider still settling would otherwise write its old value
 * back once it rests, and a model already at its reset value never tells its
 * draft.
 */
function resetSound() {
  effect.value = SOUND_AS_SUNG.effect
  amount.value = draftAmount.value = SOUND_AS_SUNG.amount
  room.value = SOUND_AS_SUNG.room
  roomAmount.value = draftRoomAmount.value = SOUND_AS_SUNG.roomAmount
  isAutotuneOn.value = SOUND_AS_SUNG.isAutotuneOn
  transpose.value = draftTranspose.value = SOUND_AS_SUNG.transpose
  fineTune.value = draftFineTune.value = SOUND_AS_SUNG.fineTune
  isCartoonOn.value = SOUND_AS_SUNG.isCartoonOn
  voiceColour.value = draftVoiceColour.value = SOUND_AS_SUNG.voiceColour
  bass.value = draftBass.value = SOUND_AS_SUNG.bass
  treble.value = draftTreble.value = SOUND_AS_SUNG.treble
  speed.value = draftSpeed.value = SOUND_AS_SUNG.speed
}

/* The trim handles, [start, end] in ms. Like the amount, the take is cut only
 * once they rest. */
const draftTrim = ref<number[]>([0, 0])
const canTrim = computed(
  () => props.durationMs !== null && props.durationMs > MIN_TRIM_MS,
)
watch(
  [trim, () => props.durationMs],
  ([window, duration]) => {
    draftTrim.value = window
      ? [window.startMs, window.endMs]
      : [0, duration ?? 0]
  },
  { immediate: true },
)

/* Set while PrimeVue handles a tap on the bar, not on a handle: noted on the
 * way down (capture), cleared once the click has passed the slider. */
let isBarTap = false

function noteTrimTap(event: MouseEvent) {
  isBarTap = !(event.target as Element).closest('[role="slider"]')
}

function endTrimTap() {
  isBarTap = false
}

/* iOS ends a touch drag that scrolled nothing with a tap where the drag
 * began. The handle has moved off that point, so PrimeVue takes the tap for
 * one on the bar and sends the handle back. Cancelling the handle's touchend
 * cancels the tap: docs/research/ios-drag-ends-in-tap-2026-12-16.md */
function endHandleTouch(event: TouchEvent) {
  if ((event.target as Element).closest('[role="slider"]')) {
    event.preventDefault()
  }
}

/* PrimeVue lets the handles pass each other: the one being moved stops
 * MIN_TRIM_MS short of the other. */
function handleTrimSlide(value: number | number[]) {
  if (!Array.isArray(value) || !canTrim.value) return

  const [previousStart, previousEnd] = draftTrim.value
  let [start, end] = value
  let isStartMoving = start !== previousStart
  /* PrimeVue sends a tap on the bar to the handle used last, or the end
   * handle before any: the nearer handle moves to the tap instead. */
  if (isBarTap) {
    const tapped = isStartMoving ? start : end
    isStartMoving =
      Math.abs(tapped - previousStart) <= Math.abs(tapped - previousEnd)
    ;[start, end] = isStartMoving
      ? [tapped, previousEnd]
      : [previousStart, tapped]
  }

  const duration = props.durationMs!
  if (end - start >= MIN_TRIM_MS) {
    draftTrim.value = [start, end]
  } else if (isStartMoving) {
    const pushedStart = Math.max(0, end - MIN_TRIM_MS)
    draftTrim.value = [pushedStart, pushedStart + MIN_TRIM_MS]
  } else {
    const pushedEnd = Math.min(duration, start + MIN_TRIM_MS)
    draftTrim.value = [pushedEnd - MIN_TRIM_MS, pushedEnd]
  }
}

/* Within half a step of an end counts as that end: the take's length is
 * rarely a whole number of steps. */
function isAtEdge(valueMs: number, edgeMs: number) {
  return Math.abs(valueMs - edgeMs) < TRIM_STEP_MS / 2
}

watchDebounced(
  draftTrim,
  ([start, end]) => {
    const duration = props.durationMs
    if (duration === null) return

    const next =
      isAtEdge(start, 0) && isAtEdge(end, duration)
        ? null
        : { startMs: Math.round(start), endMs: Math.round(end) }
    /* The same window again would only echo back and render nothing new */
    if (
      next?.startMs === trim.value?.startMs &&
      next?.endMs === trim.value?.endMs
    ) {
      return
    }

    trim.value = next
  },
  { debounce: SLIDER_SETTLE_MS },
)

const minutesFormat = computed(() => new Intl.NumberFormat(locale.value))
const secondsFormat = computed(
  () =>
    new Intl.NumberFormat(locale.value, {
      minimumIntegerDigits: 2,
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
)

/* 0:02.5, to the tenth of a second the handles move by */
function formatTrimTime(ms: number): string {
  const tenths = Math.round(ms / TRIM_STEP_MS)
  const minutes = Math.floor(tenths / 600)
  const seconds = (tenths % 600) / 10

  return `${minutesFormat.value.format(minutes)}:${secondsFormat.value.format(seconds)}`
}

const trimReadout = computed(
  () =>
    `${formatTrimTime(draftTrim.value[0])} – ${formatTrimTime(draftTrim.value[1])}`,
)
/* The widest the readout gets for this take, so it never changes width */
const trimReadoutSizer = computed(() => {
  const longest = formatTrimTime(props.durationMs ?? 0)

  return `${longest} – ${longest}`
})
/* Each bar is kept or cut by where its middle falls, so the colours follow
 * the handles as they move */
const waveformBars = computed(() => {
  const peaks = props.waveform ?? []
  const duration = props.durationMs ?? 0
  const [start, end] = draftTrim.value

  return peaks.map((peak, index) => {
    const middleMs = ((index + 0.5) / peaks.length) * duration

    return { peak, isKept: middleMs >= start && middleMs <= end }
  })
})
/* Each handle names itself and reads its time, not a count of ms */
const trimSliderPt = computed(() => ({
  startHandler: {
    class: 'trim-handle-start',
    'aria-label': t('voiceEffects.trimStart'),
    'aria-valuetext': formatTrimTime(draftTrim.value[0]),
  },
  endHandler: {
    class: 'trim-handle-end',
    'aria-label': t('voiceEffects.trimEnd'),
    'aria-valuetext': formatTrimTime(draftTrim.value[1]),
  },
}))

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
    t(
      isSaveRecordingsEnabled.value
        ? 'songAnalyser.storage.saved'
        : 'songAnalyser.storage.memoryOnly',
    ),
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

/* The blocks always show how far off each note was sung, so their colours
 * stay put when autotune is toggled; only the straight line it makes of the
 * voice comes and goes with it. The wavy line is always what was sung. */
const notesMapTargetLine = computed(() =>
  isAutotuneOn.value && props.notesMap ? props.notesMap.targetMidi : null,
)
/* The take's note, and with autotune on, the note it is moved to. Both in the
 * key the sliders set, like the note names down the map's side, so a note
 * reads the same as the line it sits on. Fine tune moves no names: an A is
 * still an A at 432 Hz. "Note", not "you sang": the key may
 * be moved, and an uploaded take may not be the singer's. */
function describeNote(note: MapNote): string {
  const sung = findSungNote(note)
  const noteLine = t('voiceEffects.notesMap.sungNote', {
    note: noteWithCentsLabel(sung.midi + draftTranspose.value, sung.cents),
  })
  if (!isAutotuneOn.value) return noteLine

  return [
    noteLine,
    t('voiceEffects.notesMap.autotuneNote', {
      note: midiToNoteLabel(note.midi + draftTranspose.value).label,
    }),
  ].join('\n')
}
const notesMapProgressPercent = computed(() =>
  Math.round(props.notesMapProgress * 100),
)

const takePlayer = useTemplateRef<InstanceType<typeof TakePlayer>>('takePlayer')
/* Below the pinned bar, so it holds the player alone */
const takeDownloads = useTemplateRef<HTMLElement>('takeDownloads')
/* Where the player is in the take it plays, which starts at the trim and
 * may run at another speed */
const playerMs = ref(0)
/* Of the version playing, not the slider: it holds until its render is in */
const playerSpeed = computed(() => props.rendered?.speed ?? 1)
watch(
  () => props.take,
  () => {
    playerMs.value = 0
  },
)

/* The kept part, in ms of the whole take */
const keptPart = computed(() => ({
  startMs: trim.value?.startMs ?? 0,
  endMs: trim.value?.endMs ?? props.notesMap?.durationMs ?? 0,
}))

/* The map shows the whole take. An echo rings on past the kept part, so the
 * playhead waits at its end. */
const notesMapPlayheadMs = computed(() =>
  Math.min(
    keptPart.value.endMs,
    keptPart.value.startMs + playerMs.value * playerSpeed.value,
  ),
)

function handleNotesMapSeek(timeMs: number) {
  const { startMs, endMs } = keptPart.value
  const takeMs = Math.min(endMs, Math.max(startMs, timeMs))

  takePlayer.value?.seekTo((takeMs - startMs) / playerSpeed.value)
}
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4"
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
        data-testid="effects-keep-old-take"
        @click="emit('cancel')"
      />
      <RecordingClock
        v-if="isRecording"
        :elapsedMs="elapsedMs"
        data-testid="effects-time-left"
      />
      <ToggleIconButton
        v-if="isRecording"
        v-model="showLiveNotes"
        control="liveNotes"
        labelFrom="always"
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

    <!-- Below the buttons, so they stay put when the first take brings this
         in. Closer to them than the page's gap: it says where they act. -->
    <TakeSpotPicker
      v-model:selectedSpot="selectedSpot"
      class="-mt-4"
      :filledSpots="filledSpots"
      :canKeepBoth="canKeepBoth"
      :isLocked="status !== 'idle' || isOpeningFile"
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
      :stream="liveStream"
      :showNotes="showLiveNotes"
    />

    <p
      v-if="errorKey"
      class="text-sm text-(--app-red-text)"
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

      <!-- Said, not shown: the player dims instead, so the spacing matches
           the Song Analyser. Only after half a second: most renders are
           quicker, and a dim for each one reads as a flicker. Always in the DOM, so the live region speaks. -->
      <p
        class="sr-only"
        aria-live="polite"
        data-testid="effects-rendering"
        :data-rendering="isRendering"
      >
        {{ isRendering ? t('voiceEffects.rendering') : '' }}
      </p>

      <p
        v-if="hasRenderFailed"
        role="alert"
        class="text-sm text-(--app-red-text)"
        data-testid="effects-render-error"
      >
        {{ t('voiceEffects.renderFailed') }}
      </p>

      <!-- Pinned while the settings below scroll under it, so playing never
           means reaching back up past Record again. Native sticky over the
           document scroller; the fade lets what scrolls under dissolve. The
           negative margins cancel the padding, so the spacing is unchanged.
           Only the player: the downloads sit in the row below, as on a phone
           they wrap under it and would pin a fifth of the screen -->
      <div
        v-if="rendered"
        class="sticky top-0 z-10 -mx-4 -my-2 bg-(--p-content-background) px-4 py-2 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-linear-to-b after:from-(--p-content-background) after:to-transparent"
        data-testid="effects-player-bar"
      >
        <TakePlayer
          ref="takePlayer"
          :key="take.recordedAt.getTime()"
          :blob="rendered.blob"
          :mimeType="rendered.mimeType"
          :recordedAt="take.recordedAt"
          :fileNameSuffix="rendered.fileNameSuffix"
          :isPending="isRendering"
          :startMs="rendered.startMs"
          :speed="rendered.speed"
          :downloadsTarget="takeDownloads"
          class="transition-opacity"
          :class="{ 'opacity-50 delay-500': isRendering }"
          :aria-busy="isRendering"
          @playheadChange="playerMs = $event"
        />
      </div>

      <!-- Half the page's gap: as tall as the bar's fade, so it clears the
           buttons -->
      <div
        v-show="rendered"
        ref="takeDownloads"
        class="-mt-4 flex flex-wrap items-center gap-3"
        data-testid="effects-take-downloads"
      />

      <!-- Greyed out, not hidden, when there is nothing to undo, so the
           picker below never jumps. Half the page's gap either side: a
           whole one each way set it adrift between player and picker -->
      <div class="-my-4 flex justify-end">
        <PrimeButton
          :label="t('voiceEffects.backToOriginal')"
          severity="secondary"
          variant="text"
          rounded
          size="small"
          :disabled="isSoundAsSung"
          data-testid="effects-back-to-original"
          @click="resetSound"
        />
      </div>

      <!-- One grid for all sliders, so they start and end together: label,
           slider, then the readout. The boxes are subgrids of it, so they
           share its columns. The slider takes the spare width, so a slider
           with many stops (Key) has room for each; the readout is as wide as
           its widest value, via its sizers. Below md they stack instead,
           label above and readout under, so both side columns are empty and
           the slider takes the box's full width. md, not the phone's xs: from
           there the side columns left a track of 88 px in German, and only at
           md is it wider than on the largest phone -->
      <div
        class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-8 max-md:gap-x-0"
      >
        <!-- Box: the effect, with its own How much under the choices, so the
             slider reads as the effect's and not as Autotune's. A div, as
             the room's box is: a fieldset's content can't be a subgrid. -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-6 rounded-lg border border-(--p-content-border-color) p-4"
          data-testid="effect-picker"
        >
          <fieldset class="col-span-3 flex flex-col gap-3">
            <legend id="voice-effect-legend" class="mb-3 font-semibold">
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

          <!-- Kept in place for Original, so the boxes below don't jump.
               Padded so the levels over the track clear the choices. -->
          <div
            class="col-span-3 grid grid-cols-subgrid items-center gap-y-2 pt-2"
            :class="{ invisible: effect === 'original' }"
            data-testid="effect-amount"
          >
            <span
              id="voice-effect-amount"
              class="text-sm max-md:col-span-3 max-md:mb-6"
            >
              {{ t('voiceEffects.amount') }}
            </span>
            <div class="relative col-start-2">
              <SliderTicks
                :min="AMOUNT_MIN"
                :max="AMOUNT_MAX"
                :step="AMOUNT_STEP"
                :landmarks="amountLandmarks"
                :current="amountCurrent"
              />
              <!-- Named with the effect's legend: the room has a How much too -->
              <SteppedSlider
                v-model="draftAmount"
                :min="AMOUNT_MIN"
                :max="AMOUNT_MAX"
                :step="AMOUNT_STEP"
                ariaLabelledby="voice-effect-legend voice-effect-amount"
                :pt="amountSliderPt"
              />
            </div>
            <!-- Last when stacked, under the ends, as the trim's times are -->
            <span
              class="grid text-sm text-(--p-text-muted-color) tabular-nums max-md:order-1 max-md:col-start-2"
            >
              <span
                class="invisible col-start-1 row-start-1"
                aria-hidden="true"
              >
                {{ amountReadoutSizer }}
              </span>
              <span
                class="col-start-1 row-start-1"
                data-testid="effect-amount-level"
              >
                {{ amountReadout }}
              </span>
            </span>
            <!-- The level already reads out; these only name the ends -->
            <span
              class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
              aria-hidden="true"
            >
              <span>{{ t('voiceEffects.amountLight') }}</span>
              <span>{{ t('voiceEffects.amountStrong') }}</span>
            </span>
          </div>
        </div>

        <!-- Box: what changes the sound -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-6 rounded-lg border border-(--p-content-border-color) p-4"
          data-testid="effect-sound"
        >
          <!-- Stack on any effect, Original included -->
          <div class="col-span-3 flex flex-wrap gap-2">
            <ToggleIconButton
              v-model="isAutotuneOn"
              control="autotune"
              labelFrom="always"
              data-testid="effects-autotune"
            />
            <ToggleIconButton
              v-model="isCartoonOn"
              control="cartoon"
              labelFrom="always"
              data-testid="effects-cartoon"
            />
          </div>

          <!-- Stacks on any effect, like Autotune. The quick buttons only set
             it, so nothing here stays picked when the slider moves on. -->
          <div
            class="col-span-3 grid grid-cols-subgrid items-center gap-y-2"
            data-testid="effect-transpose"
          >
            <span
              id="voice-effect-transpose"
              class="text-sm max-md:col-span-3 max-md:mb-6"
            >
              {{ t('voiceEffects.transpose') }}
            </span>
            <div class="relative col-start-2">
              <SliderTicks
                :min="TRANSPOSE_MIN"
                :max="TRANSPOSE_MAX"
                :step="1"
                :landmarks="transposeLandmarks"
                :current="transposeCurrent"
              />
              <SteppedSlider
                v-model="draftTranspose"
                :min="TRANSPOSE_MIN"
                :max="TRANSPOSE_MAX"
                :step="1"
                ariaLabelledby="voice-effect-transpose"
                :pt="transposeSliderPt"
              />
            </div>
            <span
              class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
              aria-hidden="true"
            >
              <span>{{ t('voiceEffects.transposeLower') }}</span>
              <span>{{ t('voiceEffects.transposeHigher') }}</span>
            </span>
            <!-- A semitone is a few pixels of track on a phone, too few for a
                 thumb. Under the slider at every width, not in the readouts'
                 column: buttons there would widen it and shorten every
                 slider. With room for one line, the presets end with the
                 track. -->
            <div
              class="col-start-2 mt-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div
                class="flex items-center gap-2"
                role="group"
                aria-labelledby="voice-effect-transpose"
              >
                <PrimeButton
                  icon="pi pi-minus"
                  severity="secondary"
                  rounded
                  size="small"
                  :pt="LARGE_SMALL_BUTTON_ICON_PT"
                  :disabled="draftTranspose <= TRANSPOSE_MIN"
                  :aria-label="t('voiceEffects.transposeLower')"
                  :title="t('voiceEffects.transposeLower')"
                  data-testid="effects-key-down"
                  @click="stepTranspose(-1)"
                />
                <span
                  class="grid text-center text-sm text-(--p-text-muted-color) tabular-nums"
                >
                  <span
                    v-for="sizer in transposeReadoutSizers"
                    :key="sizer"
                    class="invisible col-start-1 row-start-1"
                    aria-hidden="true"
                  >
                    {{ sizer }}
                  </span>
                  <!-- Alone at Same key: across both rows, centred on the
                       buttons; the sizers still hold the box's height -->
                  <span
                    class="col-start-1 row-start-1"
                    :class="{ 'row-span-2 self-center': !transposeInterval }"
                    aria-live="polite"
                    data-testid="effect-transpose-steps"
                  >
                    {{ transposeReadout }}
                  </span>
                  <!-- Its own row, kept at Same key too, so nothing moves -->
                  <span
                    v-for="sizer in transposeIntervalSizers"
                    :key="sizer"
                    class="invisible col-start-1 row-start-2 text-xs"
                    aria-hidden="true"
                  >
                    {{ sizer }}
                  </span>
                  <span
                    class="col-start-1 row-start-2 text-xs"
                    data-testid="effect-transpose-interval"
                  >
                    {{ transposeInterval }}
                  </span>
                </span>
                <PrimeButton
                  icon="pi pi-plus"
                  severity="secondary"
                  rounded
                  size="small"
                  :pt="LARGE_SMALL_BUTTON_ICON_PT"
                  :disabled="draftTranspose >= TRANSPOSE_MAX"
                  :aria-label="t('voiceEffects.transposeHigher')"
                  :title="t('voiceEffects.transposeHigher')"
                  data-testid="effects-key-up"
                  @click="stepTranspose(1)"
                />
              </div>
              <!-- Their own group, so they wrap together -->
              <div class="flex flex-wrap gap-2">
                <PrimeButton
                  v-for="preset in KEY_PRESETS"
                  :key="preset.name"
                  :label="t(`voiceEffects.keyPresets.${preset.name}`)"
                  severity="secondary"
                  rounded
                  size="small"
                  :data-testid="`effects-key-${preset.name}`"
                  @click="applyKeyPreset(preset)"
                />
              </div>
            </div>
            <!-- Kept in place when hidden, so the slider below doesn't jump.
                 Last, so its empty space reads as the box's bottom edge
                 rather than a gap above the buttons. -->
            <p
              class="col-span-2 col-start-2 text-xs leading-none text-(--p-text-muted-color)"
              :class="{ invisible: !isOwnVoiceStretched }"
              data-testid="effect-transpose-hint"
              :data-shown="isOwnVoiceStretched"
            >
              {{ ownVoiceHint }}
            </p>
          </div>

          <FineTuneSlider
            v-model="draftFineTune"
            data-testid="effect-fine-tune"
          />
        </div>

        <!-- Box: the room. Stacks on any effect, Original included, as
             rooms are the one thing that adds to every effect -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-6 rounded-lg border border-(--p-content-border-color) p-4"
          data-testid="effect-room"
        >
          <fieldset class="col-span-3 flex flex-col gap-3">
            <legend id="voice-room-legend" class="mb-3 text-sm">
              {{ t('voiceEffects.pickRoom') }}
            </legend>
            <div class="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div
                v-for="option in ROOMS"
                :key="option"
                class="flex items-center gap-2"
              >
                <PrimeRadioButton
                  v-model="room"
                  :inputId="`voice-room-${option}`"
                  name="voice-room"
                  :value="option"
                  :data-testid="`room-${option}`"
                />
                <label :for="`voice-room-${option}`" class="cursor-pointer">
                  {{ t(`voiceEffects.rooms.${option}`) }}
                </label>
              </div>
            </div>
          </fieldset>

          <!-- Kept in place with no room, so the boxes below don't jump.
               Padded so the levels over the track clear the choices. -->
          <div
            class="col-span-3 grid grid-cols-subgrid items-center gap-y-2 pt-2"
            :class="{ invisible: room === 'none' }"
            data-testid="room-amount"
          >
            <span
              id="voice-room-amount"
              class="text-sm max-md:col-span-3 max-md:mb-6"
            >
              {{ t('voiceEffects.amount') }}
            </span>
            <div class="relative col-start-2">
              <SliderTicks
                :min="AMOUNT_MIN"
                :max="AMOUNT_MAX"
                :step="AMOUNT_STEP"
                :landmarks="amountLandmarks"
                :current="roomAmountCurrent"
              />
              <!-- Named with the room's legend: the effect has a How much too -->
              <SteppedSlider
                v-model="draftRoomAmount"
                :min="AMOUNT_MIN"
                :max="AMOUNT_MAX"
                :step="AMOUNT_STEP"
                ariaLabelledby="voice-room-legend voice-room-amount"
                :pt="roomAmountSliderPt"
              />
            </div>
            <span
              class="grid text-sm text-(--p-text-muted-color) tabular-nums max-md:order-1 max-md:col-start-2"
            >
              <span
                class="invisible col-start-1 row-start-1"
                aria-hidden="true"
              >
                {{ amountReadoutSizer }}
              </span>
              <span
                class="col-start-1 row-start-1"
                data-testid="room-amount-level"
              >
                {{ roomAmountReadout }}
              </span>
            </span>
            <span
              class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
              aria-hidden="true"
            >
              <span>{{ t('voiceEffects.amountLight') }}</span>
              <span>{{ t('voiceEffects.amountStrong') }}</span>
            </span>
          </div>
        </div>

        <!-- Box: the voice's tone. Stacks on any effect, Original included.
             Voice keeps the note and moves only the vowels. Padded more on
             top beside the labels: the value over the first handle stands as
             far from the border as the last ends do from the bottom.
             Stacked, the label comes first, which needs no more -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-6 rounded-lg border border-(--p-content-border-color) p-4 pt-7.5 max-md:pt-4"
          data-testid="effect-tone"
        >
          <ToneSlider
            id="voice-effect-voice-colour"
            v-model="draftVoiceColour"
            :label="t('voiceEffects.voiceColour')"
            :min="VOICE_COLOUR_MIN"
            :max="VOICE_COLOUR_MAX"
            :step="1"
            :lowLabel="t('voiceEffects.voiceHeavier')"
            :highLabel="t('voiceEffects.voiceLighter')"
            data-testid="effect-voice-colour"
          />
          <ToneSlider
            id="voice-effect-bass"
            v-model="draftBass"
            :label="t('voiceEffects.bass')"
            :min="TONE_MIN"
            :max="TONE_MAX"
            :step="TONE_STEP"
            :lowLabel="t('voiceEffects.toneLess')"
            :highLabel="t('voiceEffects.toneMore')"
            data-testid="effect-bass"
          />
          <ToneSlider
            id="voice-effect-treble"
            v-model="draftTreble"
            :label="t('voiceEffects.treble')"
            :min="TONE_MIN"
            :max="TONE_MAX"
            :step="TONE_STEP"
            :lowLabel="t('voiceEffects.toneLess')"
            :highLabel="t('voiceEffects.toneMore')"
            data-testid="effect-treble"
          />
        </div>

        <!-- Box: the speed. Keeps the pitch, so it stacks on anything. Its
             own box: the Key box above moves the pitch, not the time -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-2 rounded-lg border border-(--p-content-border-color) p-4 pt-7.5 max-md:pt-4"
          data-testid="effect-speed"
        >
          <span
            id="voice-effect-speed"
            class="text-sm max-md:col-span-3 max-md:mb-6"
          >
            {{ t('voiceEffects.speed') }}
          </span>
          <div class="relative col-start-2">
            <SliderTicks
              :min="SPEED_MIN"
              :max="SPEED_MAX"
              :step="SPEED_STEP"
              :landmarks="speedLandmarks"
              :current="speedCurrent"
            />
            <SteppedSlider
              v-model="draftSpeed"
              :min="SPEED_MIN"
              :max="SPEED_MAX"
              :step="SPEED_STEP"
              ariaLabelledby="voice-effect-speed"
              :pt="speedSliderPt"
            />
          </div>
          <span
            class="grid text-sm text-(--p-text-muted-color) tabular-nums max-md:order-1 max-md:col-start-2"
          >
            <span
              v-for="sizer in speedReadoutSizers"
              :key="sizer"
              class="invisible col-start-1 row-start-1"
              aria-hidden="true"
            >
              {{ sizer }}
            </span>
            <span
              class="col-start-1 row-start-1"
              data-testid="effect-speed-readout"
            >
              {{ speedReadout }}
            </span>
          </span>
          <span
            class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
            aria-hidden="true"
          >
            <span>{{ t('voiceEffects.speedSlower') }}</span>
            <span>{{ t('voiceEffects.speedFaster') }}</span>
          </span>
        </div>

        <!-- Box: the part to keep. Kept in place until the take's length is
           known, so the notes map doesn't jump -->
        <div
          class="col-span-3 grid grid-cols-subgrid items-center gap-y-2 rounded-lg border border-(--p-content-border-color) p-4"
          :class="{ invisible: durationMs === null }"
          data-testid="effect-trim"
        >
          <span class="text-sm max-md:col-span-3">{{
            t('voiceEffects.trim')
          }}</span>
          <!-- A trim bar, not a plain slider: the take drawn inside, the cut
               parts greyed and [ ] handles, so it reads as cutting the sound.
               The padding leaves room for the half of each handle that
               reaches past its end. -->
          <div
            class="relative col-start-2 px-1.5"
            @click.capture="noteTrimTap"
            @click="endTrimTap"
            @touchend="endHandleTouch"
          >
            <div
              v-if="waveform"
              class="pointer-events-none absolute inset-x-1.5 inset-y-0 flex items-center gap-px"
              aria-hidden="true"
              data-testid="effect-trim-waveform"
            >
              <span
                v-for="(bar, index) in waveformBars"
                :key="index"
                class="min-h-0.5 flex-1 rounded-full"
                :class="
                  bar.isKept
                    ? 'bg-(--p-primary-color)'
                    : 'bg-(--p-surface-300) dark:bg-(--p-surface-600)'
                "
                :style="{ height: `${bar.peak * WAVEFORM_HEIGHT_PERCENT}%` }"
                :data-kept="bar.isKept"
              />
            </div>
            <PrimeSlider
              class="trim-slider"
              :modelValue="draftTrim"
              range
              :min="0"
              :max="durationMs ?? 0"
              :step="TRIM_STEP_MS"
              :disabled="!canTrim"
              :pt="trimSliderPt"
              @update:modelValue="handleTrimSlide"
            />
          </div>
          <span
            class="grid text-sm text-(--p-text-muted-color) tabular-nums max-md:col-start-2"
          >
            <span class="invisible col-start-1 row-start-1" aria-hidden="true">
              {{ trimReadoutSizer }}
            </span>
            <span
              class="col-start-1 row-start-1"
              data-testid="effect-trim-time"
            >
              {{ trimReadout }}
            </span>
          </span>
        </div>
      </div>

      <!-- Closed until asked for: finding the notes takes a moment on a long
           take -->
      <CollapsibleSection
        v-model:open="isNotesMapOpen"
        :title="t('voiceEffects.notesMap.title')"
        toggleTestId="effects-notes-map-toggle"
        data-testid="effects-notes-map"
        :data-status="notesMapStatus"
      >
        <div class="flex flex-col gap-2">
          <template v-if="notesMapStatus === 'tracking'">
            <p class="text-sm text-(--p-text-muted-color)">
              {{ t('voiceEffects.notesMap.tracking') }}
            </p>
            <PrimeProgressBar
              :value="notesMapProgressPercent"
              :showValue="false"
              class="h-2"
            />
          </template>
          <p
            v-else-if="notesMapStatus === 'failed'"
            class="text-sm text-(--app-red-text)"
            data-testid="effects-notes-map-error"
          >
            {{ t('voiceEffects.notesMap.failed') }}
          </p>
          <template v-else-if="notesMap">
            <MelodyMap
              :durationMs="notesMap.durationMs"
              :track="notesMap.track"
              :pitchLine="notesMap.sungMidi"
              :targetLine="notesMapTargetLine"
              :noteLabel="describeNote"
              :labelShift="draftTranspose"
              :notes="notesMap.autotuneNotes"
              :playheadMs="notesMapPlayheadMs"
              :ariaLabel="t('voiceEffects.notesMap.ariaLabel')"
              :keepWindow="trim"
              @seek="handleNotesMapSeek"
            />
            <p class="text-xs text-(--p-text-muted-color)">
              {{ t('voiceEffects.notesMap.hint') }}
            </p>
          </template>
        </div>
      </CollapsibleSection>
    </template>
  </div>
</template>

<style scoped>
/* PrimeVue's slider restyled as a trim bar. The root is the track and the
 * range is the kept part, so the range becomes a frame and each handle a
 * bracket at its edge. */
.trim-slider.p-slider-horizontal {
  height: 3rem;
  background: transparent;
}

.trim-slider :deep(.p-slider-range) {
  background: transparent;
  border-block: 2px solid var(--p-primary-color);
  border-radius: 0;
}

.trim-slider :deep(.p-slider-handle),
.trim-slider:not(.p-disabled) :deep(.p-slider-handle:hover) {
  width: 0.75rem;
  height: 100%;
  margin-block-start: 0;
  inset-block-start: 0;
  /* Centred on its time, half the width: PrimeVue puts the time under the
   * pointer, not where the handle was grabbed, so a bracket set beside its
   * time would jump by half its width as a drag starts. */
  margin-inline-start: -0.375rem;
  background: var(--p-primary-color);
  border-radius: 0;
}

/* Rounded on the outer side only, so the pair reads as [ ] */
.trim-slider :deep(.trim-handle-start) {
  border-start-start-radius: 0.375rem;
  border-end-start-radius: 0.375rem;
}

.trim-slider :deep(.trim-handle-end) {
  border-start-end-radius: 0.375rem;
  border-end-end-radius: 0.375rem;
}

/* A grip line in place of Aura's round knob */
.trim-slider :deep(.p-slider-handle)::before,
.trim-slider:not(.p-disabled) :deep(.p-slider-handle:hover)::before {
  width: 2px;
  height: 1rem;
  background: var(--p-primary-contrast-color);
  border-radius: 1px;
  box-shadow: none;
}
</style>
