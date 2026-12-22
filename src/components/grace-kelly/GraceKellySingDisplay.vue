<script setup lang="ts">
import type { PitchDetection } from '@/composables/detectionTypes'
import type { RecordResult } from '@/stores/useHighScoreStore'
import {
  frequencyToMidi,
  midiToFrequency,
  midiToNoteLabel,
} from '@/utils/noteUtils'
import { isOnPitch as isWithinTolerance } from '@/utils/pitchMatch'
import GraceKellySettingsRow from './GraceKellySettingsRow.vue'
import GraceKellySingSheet from './GraceKellySingSheet.vue'
import { VOZ_LABEL_KEYS } from './graceKellyConstants'
import {
  GRACE_KELLY_LYRIC_ABC,
  GRACE_KELLY_SYLLABLES,
} from './graceKellyLyrics'
import { VOZ_MELODIES } from './graceKellyMelodies'
import type { GraceKellyResult } from './useGraceKelly'
import { useStableSungLabel } from './useStableSungLabel'

type Props = {
  /* A silent game instance (useGraceKelly({ silent: true })) — drives the sheet
   * timeline with no playback so the singer supplies the sound. */
  game: GraceKellyResult
  /* An audible instance — the ♪/Mute toggle plays the melody out loud so the
   * singer can hear it first. Never active at the same time as `game`. */
  previewGame: GraceKellyResult
  /* Replaces the microphone, for the debug page: a simulated singer. With it
   * the "See your voice" preview stays off too, so the page never asks for
   * the mic. */
  detection?: PitchDetection
  /* False while another tab is shown: the panel stays mounted behind it */
  isActive: boolean
}

const props = defineProps<Props>()

const vozIndex = defineModel<number>('vozIndex', { required: true })
const startToneMidi = defineModel<number>('startToneMidi', { required: true })
const bpm = defineModel<number>('bpm', { required: true })
const isMetronomeEnabled = defineModel<boolean>('isMetronomeEnabled', {
  required: true,
})
const isMelodyGuideEnabled = defineModel<boolean>('isMelodyGuideEnabled', {
  required: true,
})
const isBarHighlightEnabled = defineModel<boolean>('isBarHighlightEnabled', {
  required: true,
})
const areToneLabelsShown = defineModel<boolean>('areToneLabelsShown', {
  required: true,
})

const { t } = useI18n()

const {
  isPlaying,
  isPaused,
  isDone: singIsDone,
  activeNoteIndex: singActiveNoteIndex,
  start,
  pause,
  resume,
  stop,
} = props.game

/* Audible ♪/Mute melody preview — its own non-silent timeline, never running
 * at the same time as the silent sing timeline above. */
const {
  isPlaying: isPreviewPlaying,
  isDone: isPreviewDone,
  activeNoteIndex: previewActiveNoteIndex,
  start: startPreview,
  stop: stopPreview,
} = props.previewGame

/* The sheet reads one timeline at a time; surface whichever is active. The two
 * are mutually exclusive, so a simple coalesce / OR is unambiguous. */
const activeNoteIndex = computed(
  () => previewActiveNoteIndex.value ?? singActiveNoteIndex.value,
)
const isDone = computed(() => singIsDone.value || isPreviewDone.value)

function togglePreview() {
  if (isPreviewPlaying.value) {
    stopPreview()

    return
  }

  void startPreview(startToneMidi.value, vozIndex.value, bpm.value)
}

/* Expected sung range in Hz — the selected part's melody span ±1 semitone, so a
 * stray octave/harmonic misdetection bypasses the detector's EMA smoothing (it
 * still shows on the pitch line). 1 semitone of buffer keeps everything within
 * the 40¢ scoring tolerance smoothed. */
const melodyBandFrequencies = computed(() => {
  const offsets = VOZ_MELODIES[vozIndex.value].notes.map(
    (note) => note.midiOffset,
  )

  return {
    min: midiToFrequency(startToneMidi.value + Math.min(...offsets) - 1),
    max: midiToFrequency(startToneMidi.value + Math.max(...offsets) + 1),
  }
})

/* Live microphone pitch — its own AudioContext, independent of the (muted)
 * Tone engine driving the timeline. */
const {
  frequency,
  isClean,
  isListening,
  error,
  start: startMic,
  stop: stopMic,
} = props.detection ??
usePitchDetection({
  /* No onset debounce — fast melodies re-articulate many short notes, and even
   * a small re-onset lag eats a meaningful slice of an eighth's dwell window. */
  onsetDebounceMs: 0,
  /* Between the 0.90 default and SingFly's 0.50 — admits softer / decaying notes
   * so they still register during the fast melody; tunable. */
  clarityThreshold: 0.6,
  /* Raw stream — the browser's default noise suppression / AGC gate sustained
   * sung tones; the "Sing live" timeline plays no melody, so there's no echo
   * of one to cancel. */
  rawAudio: true,
  /* The metronome does sound while the mic listens: a tick at 4186 Hz. The
   * low-pass at the detector's own 1500 Hz ceiling takes it out of the signal
   * before detection and leaves the voice alone. */
  lowPassHz: 1500,
  bandMinFrequency: () => melodyBandFrequencies.value.min,
  bandMaxFrequency: () => melodyBandFrequencies.value.max,
})

/* True while a sequence is playing or paused — the part/tone/tempo selects stay
 * locked for both so the running timeline can't be changed underneath it. */
const isRunning = computed(() => isPlaying.value || isPaused.value)

/* Either timeline busy — locks the selects/lyrics so the part/tone/tempo can't
 * change underneath a running sing OR an audible preview. */
const isBusy = computed(() => isRunning.value || isPreviewPlaying.value)

/* Clicking a note plays it — skipped while either timeline is busy so it can't
 * clash with the melody preview or sound over a sing run. */
const playNote = useNoteClickTone(isBusy)

const { isPreviewEnabled } = useSettings()

/* "See your voice" idle preview — listens only while NOT running, so it never
 * competes with the sing-flow mic above for the stream. Toggling the button on
 * requests mic permission; if denied, useIdlePreview flips isPreviewEnabled
 * back off and micPermission disables the toggle. isPlayingSequence is
 * deliberately NOT passed: the singer's line should stay visible while the ♪
 * preview plays the melody, so they can hum along (the preview mic keeps echo
 * cancellation on, which damps the speaker leaking back as a line). */
const {
  previewMidi,
  rawFrequency: previewFrequency,
  micPermission,
} = useIdlePreview({
  isGameActive: isRunning,
  isEnabled: props.detection ? ref(false) : isPreviewEnabled,
})

/* The mic first: the song must neither run while the permission prompt is up
 * nor play to the end for a singer it can't hear. */
async function startSinging() {
  if (!(await startMic())) return

  /* The melody preview may have been started while the mic opened */
  stopPreview()
  showResult.value = false
  resetSingScore()
  await start(startToneMidi.value, vozIndex.value, bpm.value)
}

function stopSinging() {
  stop()
  stopMic()
}

/* Stop listening whenever the timeline leaves the running state (manual stop or
 * the song finishing on its own); the mic keeps listening through a pause. */
watch(isRunning, (running) => {
  if (!running) stopMic()
})

/* Also cancels a mic that is still opening, so the song can't start behind
 * another tab */
watch(
  () => props.isActive,
  (isActive) => {
    if (!isActive) stopMic()
  },
)

onUnmounted(() => {
  stopMic()
})

const sheetRef = ref<{
  scrollToSyllable: (index: number) => void
} | null>(null)

/* Lyric syllables are tappable only when idle or done — during playback the sheet
 * auto-scrolls to the active note, so a tap would fight it. */
function scrollSheetToSyllable(flatIndex: number) {
  sheetRef.value?.scrollToSyllable(flatIndex)
}

/* Sounding pitch of the note currently highlighted (the start tone transposes
 * the melody, so the target pitch is startTone + offset). */
const currentToneLabel = computed(() => {
  if (activeNoteIndex.value === null) return null

  const note = VOZ_MELODIES[vozIndex.value].notes[activeNoteIndex.value]
  if (!note) return null

  return midiToNoteLabel(startToneMidi.value + note.midiOffset).label
})

/* Target frequency of the active note, against which the sung pitch is judged. */
const targetFrequency = computed(() => {
  if (activeNoteIndex.value === null) return null

  const note = VOZ_MELODIES[vozIndex.value].notes[activeNoteIndex.value]
  if (!note) return null

  return midiToFrequency(startToneMidi.value + note.midiOffset)
})

/* Continuous MIDI of the singer's live pitch (raw, not rounded), for the pitch
 * line's vertical position; null when no clean pitch is detected. */
const sungMidi = computed(() => {
  if (isRunning.value) {
    if (!isListening.value || !isClean.value || frequency.value === null)
      return null

    return frequencyToMidi(frequency.value)
  }

  /* "See your voice" — covers both idle and the audible ♪ preview (hum along
   * while the melody plays). previewMidi is null while the toggle is off or
   * during the deaf window, which hides the pitch line. */
  if (previewMidi.value === null || previewFrequency.value === null) return null

  return frequencyToMidi(previewFrequency.value)
})

/* True when the sung pitch is within tolerance of the active note — turns the
 * pitch line green. */
const isOnPitch = computed(() => {
  if (frequency.value === null || targetFrequency.value === null) return false

  return isWithinTolerance(frequency.value, targetFrequency.value)
})

/* Scoring uses the wider SCORE_TOLERANCE_CENTS (±50¢) — distinct from the ±20¢
 * `isOnPitch` that drives the visual pitch line. */
const isOnPitchForScore = computed(() => {
  if (frequency.value === null || targetFrequency.value === null) return false

  return isWithinTolerance(
    frequency.value,
    targetFrequency.value,
    SCORE_TOLERANCE_CENTS,
  )
})

/* Sounding duration of each note in ms — the per-note dwell thresholds and the
 * score denominator derive from this. 6/8: a dotted-quarter beat split in 3. */
const noteDurationsMs = computed(() => {
  const eighthMs = (60 / bpm.value / 3) * 1000

  return VOZ_MELODIES[vozIndex.value].notes.map(
    (note) => note.eighthNotes * eighthMs,
  )
})

/* Score the run note by note — each notehead is correct once the singer held
 * its target pitch for a minimum dwell. Gates the end-of-song confetti, drives
 * the result percentage, and surfaces which notes to color green. Scored
 * against the SING timeline's active note (singActiveNoteIndex), not the
 * preview's. */
const {
  reachedThreshold,
  reset: resetSingScore,
  onPitchRatio,
  correctNoteIndices,
} = useDwellSingScore({
  isPlaying,
  isOnPitch: isOnPitchForScore,
  activeNoteIndex: singActiveNoteIndex,
  noteDurationsMs,
})

const scorePercent = computed(() => Math.round(onPitchRatio.value * 100))

/* Drives the result panel + the green noteheads. Set when the song finishes on
 * its own; cleared on a fresh sing and when the singer changes part/tone/tempo
 * at the result screen (so a stale green map never sits over a new melody). */
const showResult = ref(false)

/* Correct-note indices to paint green — live while singing (each notehead turns
 * green the moment its dwell is reached, confirming the capture window is in
 * sync with the highlight) and on the result panel. Empty when idle. */
const resultNoteIndices = computed(() =>
  showResult.value || isRunning.value ? correctNoteIndices.value : [],
)

const { fireConfetti, fireFireworks } = useConfettiStore()
const { recordScore } = useHighScoreStore()
const recordResult = ref<RecordResult | null>(null)

/* Reveal the result on a natural finish (singIsDone, never a manual stop) and
 * celebrate when enough notes were correct, bigger for a new best. */
watch(singIsDone, (done) => {
  if (!done) return

  showResult.value = true
  recordResult.value = recordScore({
    game: 'graceKelly',
    config: {
      vozIndex: vozIndex.value,
      bpm: bpm.value,
      /* The guide leaks into the mic and helps the score, so it splits records */
      melodyGuide: isMelodyGuideEnabled.value,
    },
    correct: correctNoteIndices.value.length,
    total: noteDurationsMs.value.length,
    /* The tempo sets the run length, so time isn't the singer's speed */
    elapsedMs: null,
  })

  if (recordResult.value.isNewRecord) fireFireworks()
  else if (reachedThreshold.value) fireConfetti()
})

watch([vozIndex, startToneMidi, bpm], () => {
  showResult.value = false
})

/* The singer's own de-flickered note label, stacked above the target tone
 * label on the sheet. Driven by the same `sungMidi` (so it inherits its
 * idle/preview/running null-gating); held 50ms before showing to avoid strobe. */
const { stableSungLabel, stableSungCents } = useStableSungLabel({ sungMidi })

/* Flat reading-order index of the syllable currently being sung — the last
 * syllable whose starting tone has been reached. Held/tied tones keep the
 * previous syllable lit (the final "like" sustains over tones 32–33). -1 when
 * idle, so all syllables render in the default color. */
const activeSyllableIndex = computed(() => {
  if (activeNoteIndex.value === null) return -1

  let active = -1
  for (let index = 0; index < GRACE_KELLY_SYLLABLES.length; index++) {
    if (GRACE_KELLY_SYLLABLES[index].noteIndex <= activeNoteIndex.value) {
      active = index
    } else {
      break
    }
  }

  return active
})

const vozLabel = computed(() =>
  t(`graceKelly.vozLabels.${VOZ_LABEL_KEYS[vozIndex.value]}`),
)
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4 pb-4"
    data-testid="grace-kelly-sing-display"
  >
    <GraceKellySettingsRow
      v-model:vozIndex="vozIndex"
      v-model:startToneMidi="startToneMidi"
      v-model:bpm="bpm"
      v-model:areToneLabelsShown="areToneLabelsShown"
      :isRunning="isBusy"
      :showToneLabelToggle="true"
    />

    <div v-if="showResult" class="flex flex-col items-center gap-1">
      <p
        class="text-3xl font-bold tabular-nums"
        :class="
          reachedThreshold ? 'text-(--app-green-text)' : 'text-(--p-text-color)'
        "
      >
        {{ t('generic.scoreCorrect', { percent: scorePercent }) }}
      </p>
      <HighScoreBadge :result="recordResult" />
    </div>

    <EdgeFadeScroller
      class="flex min-w-50 items-center justify-center-safe gap-2 pb-2"
    >
      <PrimeButton
        v-if="isRunning"
        severity="danger"
        size="small"
        rounded
        class="min-w-20"
        @click="stopSinging"
      >
        {{ t('generic.stop') }}
      </PrimeButton>

      <PrimeButton
        v-if="isPlaying"
        class="min-w-20"
        severity="warn"
        size="small"
        rounded
        @click="pause"
      >
        {{ t('generic.pause') }}
      </PrimeButton>
      <PrimeButton
        v-if="isPaused"
        class="min-w-20"
        severity="success"
        size="small"
        rounded
        @click="resume"
      >
        {{ t('generic.resume') }}
      </PrimeButton>
      <PrimeButton
        v-if="!isRunning"
        class="min-w-20"
        severity="success"
        size="small"
        rounded
        :disabled="isPreviewPlaying"
        @click="startSinging"
      >
        {{ showResult ? t('generic.playAgain') : t('generic.sing') }}
      </PrimeButton>

      <PrimeButton
        v-if="!isRunning"
        class="min-w-20"
        :severity="isPreviewPlaying ? 'warn' : 'secondary'"
        :aria-label="isPreviewPlaying ? undefined : t('generic.listen')"
        size="small"
        rounded
        @click="togglePreview"
      >
        <template v-if="isPreviewPlaying">
          {{ t('generic.muteButton') }}
        </template>
        <NoteIcon v-else class="size-5" />
      </PrimeButton>

      <ToggleIconButton
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        :disabled="!!detection || micPermission === 'denied' || isBusy"
      />

      <ToggleIconButton
        v-model="isMetronomeEnabled"
        control="beat"
        :disabled="isBusy"
      />

      <ToggleIconButton
        v-model="isBarHighlightEnabled"
        control="barHighlight"
      />

      <ToggleIconButton
        v-model="isMelodyGuideEnabled"
        control="melodyGuide"
        :disabled="isBusy"
      />
    </EdgeFadeScroller>

    <p v-if="error" class="text-sm text-(--app-red-text)">{{ error }}</p>

    <div class="w-full max-w-full">
      <div class="mb-1 flex items-center justify-center gap-2">
        <p>{{ t('graceKelly.subtitle') }}:</p>
        <h2 class="text-lg font-semibold text-(--p-text-color)">
          {{ vozLabel }}
        </h2>
      </div>

      <GraceKellySingSheet
        ref="sheetRef"
        :melody="VOZ_MELODIES[vozIndex]"
        :vozLabel="vozLabel"
        :startToneMidi="startToneMidi"
        :bpm="bpm"
        :activeNoteIndex="activeNoteIndex"
        :isDone="isDone"
        :correctNoteIndices="resultNoteIndices"
        :lyrics="GRACE_KELLY_LYRIC_ABC"
        :activeSyllableIndex="activeSyllableIndex"
        :currentToneLabel="currentToneLabel"
        :sungToneLabel="stableSungLabel"
        :sungToneCents="stableSungCents"
        :sungMidi="sungMidi"
        :isOnPitch="isOnPitch"
        :shouldColorByCents="!isRunning"
        :showToneLabels="areToneLabelsShown"
        :showBarHighlight="isBarHighlightEnabled"
        @noteClick="playNote"
      />
    </div>

    <GraceKellyLyrics
      :activeSyllableIndex="activeSyllableIndex"
      :isInteractive="!isBusy"
      @syllableClick="scrollSheetToSyllable"
    />
  </div>
</template>
