<script setup lang="ts">
import type { PianoPreviewLaneId } from '@/components/piano/pianoPreview'
import type { DuetLane } from '@/composables/useDuetPitchDetection'
import type { RecordResult } from '@/stores/useHighScoreStore'
import type { NoteInfo } from '@/utils/noteUtils'
import { programControls } from '@/constants/programControls'
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import {
  frequencyToMidi,
  midiToFrequency,
  midiToNoteLabel,
  snapFrequencyToSemitone,
  toAccidentalGlyph,
} from '@/utils/noteUtils'
import { isOnPitch } from '@/utils/pitchMatch'
import { useMediaQuery, useWindowSize } from '@vueuse/core'
import SingTheKeysLane from './SingTheKeysLane.vue'
import SingTheKeysSettingsRow from './SingTheKeysSettingsRow.vue'
import {
  SONGS,
  sungMidiRange,
  tonicMidiForRange,
  type SongId,
  type SpeedOption,
} from './singTheKeysSongs'
import {
  aimedNoteIndicesAt,
  beatFlashAt,
  KEYBOARD_MIN_SEMITONE_UNIT,
  lookaheadMsFor,
  SCORE_LAG_MS,
  songMidiRange,
} from './singTheKeysTimeline'
import { useMetronomeMask } from './useMetronomeMask'
import { useSingTheKeys } from './useSingTheKeys'
import { useSongTuning } from './useSongTuning'

type PitchDetectionInput = {
  frequency: Readonly<Ref<number | null>>
  noteInfo: Readonly<Ref<NoteInfo | null>>
  clarity: Readonly<Ref<number>>
  isListening: Readonly<Ref<boolean>>
  isClean: Readonly<Ref<boolean>>
  error: Readonly<Ref<string | null>>
  start: () => void | Promise<void>
  stop: () => void
}

type Props = {
  /* The microphone source for a run: scoring and the sung-pitch line read it.
   * The real page passes usePitchDetection; the test page passes a simulated
   * detector. */
  detection: PitchDetectionInput
  titleSuffix?: string
  /* Test pages: route the idle "See your voice" preview through `detection`
   * instead of opening the real mic via useIdlePreview. */
  simulateIdlePreview?: boolean
}

const props = defineProps<Props>()

const songId = defineModel<SongId>('songId', { required: true })
const rangeOffset = defineModel<number>('rangeOffset', { required: true })
const speed = defineModel<SpeedOption>('speed', { required: true })
/* Pulse lines falling with the blocks, so the beat is visible with the
 * metronome off. Visual only, so it can be flipped mid-run. */
const isBeatLinesEnabled = defineModel<boolean>('isBeatLinesEnabled', {
  required: true,
})
/* A short tick on every beat line, in a scored run and a preview alike. Queued
 * a frame at a time (see useSingTheKeys), so it too can be flipped mid-run. */
const isMetronomeEnabled = defineModel<boolean>('isMetronomeEnabled', {
  required: true,
})
/* Snap: the sung line and note chip sit on the nearest key instead of drifting
 * with the cents — child friendly, a slightly flat G3 shows as G3. Visual only,
 * like the lines. */
const isPitchSnapEnabled = defineModel<boolean>('isPitchSnapEnabled', {
  required: true,
})
/* Light and sparks on the hit line when a note is collected. Visual only, so
 * it can be flipped mid-run; off, the lane behaves as if it had none. */
const isHitEffectsEnabled = defineModel<boolean>('isHitEffectsEnabled', {
  required: true,
})
/* The computer-key chips on the piano keys. Display only, like on the piano
 * page: the keys play from the keyboard whether or not the chips are drawn. */
const areKeyboardHintsVisible = defineModel<boolean>(
  'areKeyboardHintsVisible',
  { required: true },
)

/* The chips are only drawn where a physical keyboard exists (see keyChar in
 * PianoDisplay), so on touch the toggle would be a no-op control. */
const isCoarsePointer = useMediaQuery('(pointer: coarse)')

/* The note currently due, for a test page that wants to sing along by itself. */
const emit = defineEmits<{ targetChange: [midi: number | null] }>()

const { t } = useI18n()

const { isListening, error, start, stop } = props.detection

const song = computed(() => SONGS[songId.value])
const tonicMidi = computed(() =>
  tonicMidiForRange(song.value, rangeOffset.value),
)
/* Keyboard span: the transposed song plus a semitone of margin, on white keys. */
const range = computed(() => songMidiRange(song.value, tonicMidi.value))

/* The same spelling the piano page uses, so a singer who set D♭ there sees D♭
 * on the blocks here too. */
const accidentalStyle = useAccidentalStyle('syng.pianoAccidentals', 'sharp')

/* Lane height follows the viewport so the keyboard stays on screen under it:
 * 40% of the height, never shorter than 240px nor taller than 360px. */
const LANE_MIN_HEIGHT = 240
const LANE_MAX_HEIGHT = 360
const LANE_VIEWPORT_FRACTION = 0.4
const { height: windowHeight } = useWindowSize()
const laneHeight = computed(() =>
  Math.round(
    Math.min(
      LANE_MAX_HEIGHT,
      Math.max(LANE_MIN_HEIGHT, windowHeight.value * LANE_VIEWPORT_FRACTION),
    ),
  ),
)

/* Blocks fall at the same px speed on every screen: a taller lane looks
 * further ahead instead of moving faster. */
const lookaheadMs = computed(() => lookaheadMsFor(laneHeight.value))

const game = useSingTheKeys({ isMetronomeEnabled, lookaheadMs })
const {
  isPlaying,
  isDone,
  timeline,
  elapsedMs,
  isShowingEnding,
  isEndingSettled,
  laneElapsedMs,
  activeNoteIndex,
  scoredNoteIndex,
  noteDurationsMs,
  laneScrollMaxMs,
  canScrollLane,
  isMetronomeSounding,
} = game

/* The run's pitch, with the metronome's tick kept out of it: anything the mic
 * reports off the keyboard while a tick sounds is the tick, not the singer. */
const { frequency, noteInfo, isClean } = useMetronomeMask(
  props.detection,
  isMetronomeSounding,
  () => midiToFrequency(range.value.midiMin),
  () => midiToFrequency(range.value.midiMax),
)

/* Drives the result panel + the green blocks. Set when the song finishes on its
 * own; cleared on a fresh start and when the singer changes song/key/speed at
 * the result screen. */
const showResult = ref(false)

/* Re-lay the tune whenever a setting changes while idle, so the still preview
 * in the lane (and the keyboard span) always match the selects. */
watch(
  [song, tonicMidi, speed],
  () => {
    showResult.value = false
    game.preview(song.value, tonicMidi.value, speed.value)
  },
  { immediate: true },
)

const targetMidi = computed(() => {
  if (activeNoteIndex.value === null) return null

  return timeline.value.notes[activeNoteIndex.value]?.midi ?? null
})

watch(targetMidi, (midi) => emit('targetChange', midi))

/* The pitch the scorer wants right now. Not targetMidi's: the detected pitch
 * runs SCORE_LAG_MS behind the voice, so it is held against the note that was
 * due then, while the keys and lane show the one due now. */
const scoredFrequency = computed(() => {
  if (scoredNoteIndex.value === null) return null

  const midi = timeline.value.notes[scoredNoteIndex.value]?.midi

  return midi === undefined ? null : midiToFrequency(midi)
})

const isOnPitchForScore = computed(() => {
  if (frequency.value === null || scoredFrequency.value === null) return false

  return isOnPitch(
    frequency.value,
    scoredFrequency.value,
    SCORE_TOLERANCE_CENTS,
  )
})

/* Whether the current (or last) run is scored, fixed when it starts: Start is
 * a scored run, ♪ a preview that plays the melody. The two never mix — the
 * melody is the exact target pitch inside the exact scoring window: with echo
 * cancellation off it scores itself, and with echo cancellation on the
 * canceller damps the singer's own sustained tone as well, so neither mic
 * profile gives an honest number. A preview keeps the lane and key wash, but
 * has no tally, result or confetti, and the lane paints passed blocks from
 * this so its unsung notes never turn red. */
const isRunScored = ref(true)
const isScoring = computed(() => isPlaying.value && isRunScored.value)

/* The idle preview is cents-coloured like every program's; with Snap on the
 * pitch sits on the key at 0¢, so it reads green. During a run the line
 * keeps the neutral orange, so only the green "hit" says a note counted. */
const isPreviewColoredByCents = computed(() => !isPlaying.value)

const startLabel = computed(() =>
  showResult.value ? t('generic.playAgain') : t('generic.start'),
)

const {
  reachedThreshold,
  reset: resetScore,
  onPitchRatio,
  correctNoteIndices,
} = useDwellSingScore({
  isPlaying: isScoring,
  isOnPitch: isOnPitchForScore,
  activeNoteIndex: scoredNoteIndex,
  noteDurationsMs,
})

const scorePercent = computed(() => Math.round(onPitchRatio.value * 100))

/* Live tally beside the Stop button, so the end score is never a surprise.
 * A note is missed once its scoring window has closed without a hit — that is
 * SCORE_LAG_MS after it passed the hit line, the same rule the lane uses to
 * paint a block red. */
const hitCount = computed(() => correctNoteIndices.value.length)
const missCount = computed(() => {
  const hit = new Set(correctNoteIndices.value)

  return timeline.value.notes.filter(
    (note) =>
      !hit.has(note.index) &&
      note.startMs + note.durationMs + SCORE_LAG_MS <= elapsedMs.value,
  ).length
})

/* Early praise: the due block and the next one coming turn a lighter blue while
 * the singer is on their pitch, before any point is collected. Scored runs
 * only — a ♪ preview has no mic. Same pitch and tolerance as the scorer, so a
 * lit block is one that would score. */
const aimedNoteIndices = computed(() =>
  isScoring.value
    ? aimedNoteIndicesAt(
        timeline.value.notes,
        elapsedMs.value,
        frequency.value,
        SCORE_TOLERANCE_CENTS,
      )
    : [],
)

/* Green blocks live while singing and on the result screen; none while idle
 * so a stale map never sits over a re-laid tune. */
const resultNoteIndices = computed(() =>
  showResult.value || isPlaying.value ? correctNoteIndices.value : [],
)

/* Only while playing: idle sits at elapsedMs 0, where a song without a pickup
 * has a line, and the hit line would glow on the still preview. */
const beatFlash = computed(() =>
  isPlaying.value && isBeatLinesEnabled.value
    ? beatFlashAt(timeline.value.beatLines, laneElapsedMs.value)
    : null,
)

const isTargetCorrect = computed(
  () =>
    activeNoteIndex.value !== null &&
    correctNoteIndices.value.includes(activeNoteIndex.value),
)

const { isPreviewEnabled } = useSettings()

/* "Tune": the singer holds their lowest comfortable note and the song moves so
 * its lowest note is that one. sungMidi is read lazily, once per frame while
 * tuning — it is declared below, after the preview mic it reads from. */
const tuning = useSongTuning({
  sungMidi: () => sungMidi.value,
  song,
  onTuned: (offset) => {
    rangeOffset.value = offset
  },
})
const { isTuning } = tuning

/* "See your voice" — the live pitch while idle, so the singer can find the
 * first key before pressing Start. Drawn only while no run is playing, the
 * same split as Grace Kelly "Sing live": during a run the scoring mic draws the
 * line, and in a ♪ preview nothing does. The setter keeps the shared setting
 * writable, so useIdlePreview can flip it off when permission is denied; the
 * getter is always false on a simulated page, so the real mic never opens. */
const isRealIdlePreviewEnabled = computed({
  /* Tuning listens through the same mic, even with "See your voice" off */
  get: () =>
    (isPreviewEnabled.value || isTuning.value) && !props.simulateIdlePreview,
  set: (enabled: boolean) => {
    isPreviewEnabled.value = enabled
  },
})

/* The idle mic stays open through a run, scored or ♪ preview, and is only not
 * drawn from (see isIdleSource). It is echo-cancelled, and opening or closing
 * such a stream stalls the sound output: at once on opening, a second later on
 * closing — heard as a note played twice, seen as a hitch in the lane. The
 * run's raw mic opens and closes beside it without a stall. iOS still closes
 * it for the run, or a preview's melody would play at call level. */
const isIdleMicClosed = computed(
  () => isPlaying.value && isPlaybackQuietWhileMicOpen(),
)

const {
  rawFrequency: idleFrequency,
  rawNoteInfo: idleNoteInfo,
  rawIsClean: idleIsClean,
  isPreviewListening: isIdleListening,
  micPermission,
} = useIdlePreview({
  isGameActive: isIdleMicClosed,
  isEnabled: isRealIdlePreviewEnabled,
})

/* The pitch the lines are drawn from: the idle preview between runs, the run's
 * detector while playing. A simulated page has only the one detector. */
const isIdleSource = computed(
  () => !isPlaying.value && !props.simulateIdlePreview,
)
/* A permission prompt answered "no" while tuning ends the tune. */
watch(micPermission, (permission) => {
  if (permission === 'denied') tuning.cancel()
})

const isTuneDisabled = computed(
  () =>
    isPlaying.value ||
    (!props.simulateIdlePreview && micPermission.value === 'denied'),
)

function toggleTuning() {
  if (isTuning.value) tuning.cancel()
  else tuning.start()
}

const preferFlats = computed(() => accidentalStyle.value === 'flat')
const tuningNoteLabel = computed(() =>
  tuning.candidateMidi.value === null
    ? '–'
    : midiToNoteLabel(tuning.candidateMidi.value, {
        preferFlats: preferFlats.value,
      }).label,
)
/* The song's lowest–highest sung note, as the Song range select shows it */
const songRangeLabel = computed(() => {
  const { lowestMidi, highestMidi } = sungMidiRange(song.value, tonicMidi.value)
  const label = (midi: number) =>
    midiToNoteLabel(midi, { preferFlats: preferFlats.value }).label

  return `${label(lowestMidi)} – ${label(highestMidi)}`
})
const tuningResultText = computed(() => {
  switch (tuning.lastReach.value) {
    case 'exact':
      return t('singTheKeys.tuned', { range: songRangeLabel.value })
    case 'tooLow':
      return t('singTheKeys.tuneTooLow', { range: songRangeLabel.value })
    case 'tooHigh':
      return t('singTheKeys.tuneTooHigh', { range: songRangeLabel.value })
    default:
      return null
  }
})

const rawLiveFrequency = computed(() =>
  isIdleSource.value ? idleFrequency.value : frequency.value,
)
/* Snapped to the equal-tempered pitch of the nearest semitone. Scoring keeps
 * the raw pitch: its ±50 cent window is already the nearest-key rule, so the
 * key the snapped line lands on is the key that scores. */
const liveFrequency = computed(() => {
  const hz = rawLiveFrequency.value
  if (hz === null || !isPitchSnapEnabled.value) return hz

  return snapFrequencyToSemitone(hz)
})
const liveNoteInfo = computed(() =>
  isIdleSource.value ? idleNoteInfo.value : noteInfo.value,
)
const isLiveClean = computed(() =>
  isIdleSource.value ? idleIsClean.value : isClean.value,
)
const isLiveListening = computed(() =>
  isIdleSource.value ? isIdleListening.value : isListening.value,
)

/* Continuous MIDI of the singer's live pitch for the lane and key-track lines;
 * null when nothing clean is detected. */
const sungMidi = computed(() => {
  if (
    !isLiveListening.value ||
    !isLiveClean.value ||
    liveFrequency.value === null
  )
    return null

  return frequencyToMidi(liveFrequency.value)
})

/* One lane through the keyboard's own preview pipeline — the dashed line and
 * note chip on the keys, same as the piano page's single-voice mode. */
const previewLanes = computed<Array<DuetLane & { laneId: PianoPreviewLaneId }>>(
  () => {
    const info = liveNoteInfo.value
    const isVisible = sungMidi.value !== null && info !== null

    return [
      {
        previewMidi: isVisible ? info.midiNote : null,
        previewFrequency: isVisible ? liveFrequency.value : null,
        previewNoteLabel: isVisible
          ? toAccidentalGlyph(`${info.note}${info.octave}`)
          : null,
        laneId: 'low',
      },
    ]
  },
)

/* A scored run opens the mic first, so a permission prompt never eats the
 * lead-in, then launches the timeline without the melody. A preview plays it
 * and draws no voice line: with the speaker playing, the detected line whips
 * between the melody, the voice and their echo and only confuses — and
 * nothing is scored. It also skips the lead-in: that is get-ready time for a
 * singer, and a listener wants the melody at once. */
async function startRun(isScored: boolean) {
  showResult.value = false
  resetScore()
  isRunScored.value = isScored
  if (isScored) {
    await start()
    if (!isListening.value) return
  }

  await game.start({
    song: song.value,
    tonicMidi: tonicMidi.value,
    speed: speed.value,
    isMelodyGuideEnabled: !isScored,
    hasLeadIn: isScored,
  })
}

function startSinging() {
  return startRun(true)
}

function startPreview() {
  return startRun(false)
}

function stopSinging() {
  game.stop()
}

/* The mic closes whenever the timeline leaves playing — manual stop or the song
 * finishing on its own. */
watch(isPlaying, (playing) => {
  if (!playing) stop()
})

/* Simulated idle preview: the one detector runs between runs while the toggle
 * is on. Declared after the watcher above so a run ending stops, then restarts
 * it. A scored run keeps the detector it just started; a preview closes it
 * like the real mic. */
const isSimulatedIdlePreviewOn = computed(
  () =>
    !!props.simulateIdlePreview &&
    (isPreviewEnabled.value || isTuning.value) &&
    !isPlaying.value,
)
watch(
  isSimulatedIdlePreviewOn,
  (isOn) => {
    if (isOn) void start()
    else if (!isScoring.value) stop()
  },
  { immediate: true },
)

const { fireConfetti, fireFireworks } = useConfettiStore()
const { recordScore } = useHighScoreStore()
const recordResult = ref<RecordResult | null>(null)

/* Reveal the result on a natural finish (never a manual stop) and celebrate
 * when enough notes were correct: confetti from the threshold up, fireworks
 * for every note or a new best. */
watch(isDone, (done) => {
  if (!done || !isRunScored.value) return

  showResult.value = true
  recordResult.value = recordScore({
    game: 'singTheKeys',
    config: { songId: songId.value, speed: speed.value },
    correct: hitCount.value,
    total: timeline.value.notes.length,
    /* The song sets the run length, so time isn't the singer's speed */
    elapsedMs: null,
  })

  if (onPitchRatio.value === 1 || recordResult.value.isNewRecord) {
    fireFireworks()
  } else if (reachedThreshold.value) fireConfetti()
})

onUnmounted(() => {
  stop()
})
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4 pb-4"
    data-testid="sing-the-keys-display"
  >
    <ProgramHeader
      programKey="singTheKeys"
      :subtitle="t('singTheKeys.subtitle')"
      :titleSuffix="titleSuffix"
    />

    <SingTheKeysSettingsRow
      v-model:songId="songId"
      v-model:rangeOffset="rangeOffset"
      v-model:speed="speed"
      :song="song"
      :accidentalStyle="accidentalStyle"
      :isRunning="isPlaying || isTuning"
      :isTuning="isTuning"
      :isTuneDisabled="isTuneDisabled"
      @tune="toggleTuning"
    />

    <div
      v-if="isTuning || tuningResultText"
      class="flex w-full max-w-sm flex-col items-center gap-2 rounded-lg border border-(--p-content-border-color) bg-(--p-content-background) p-3"
      data-testid="sing-the-keys-tuning"
      :data-tuning="isTuning"
    >
      <template v-if="isTuning">
        <p class="text-center text-sm">🎤 {{ t('singTheKeys.tunePrompt') }}</p>
        <div class="flex w-full items-center gap-3">
          <!--
            PrimeVue's 1 s width transition is switched off inline (a Tailwind
            class loses to its unlayered style): progress already moves every
            frame, and the transition made the bar trail the real hold, never
            visibly full, and drain on reset.
          -->
          <PrimeProgressBar
            class="h-2 flex-1"
            :value="Math.round(tuning.progress.value * 100)"
            :showValue="false"
            :pt="{ value: { style: { transition: 'none' } } }"
          />
          <span
            class="min-w-10 text-end font-semibold tabular-nums"
            dir="ltr"
            data-testid="sing-the-keys-tuning-note"
            >{{ tuningNoteLabel }}</span
          >
        </div>
        <PrimeButton
          severity="secondary"
          size="small"
          rounded
          text
          @click="tuning.cancel"
        >
          {{ t('singTheKeys.tuneCancel') }}
        </PrimeButton>
      </template>
      <p
        v-else
        class="text-sm font-medium"
        :class="
          tuning.lastReach.value === 'exact'
            ? 'text-(--p-green-400)'
            : 'text-(--p-orange-400)'
        "
        data-testid="sing-the-keys-tuning-result"
        :data-reach="tuning.lastReach.value"
      >
        {{ tuningResultText }}
      </p>
    </div>

    <div v-if="showResult" class="flex flex-col items-center gap-1">
      <p
        class="text-3xl font-bold tabular-nums"
        :class="
          reachedThreshold ? 'text-(--p-green-400)' : 'text-(--p-text-color)'
        "
        data-testid="sing-the-keys-result"
      >
        {{ t('generic.scoreCorrect', { percent: scorePercent }) }}
      </p>
      <HighScoreBadge :result="recordResult" />
    </div>

    <!-- Centred, with a little top padding: the scroller clips vertically too,
         and a focus ring on the toggle would otherwise lose its top edge. The
         Start/Stop buttons take the toggle's 35px height so the row is even. -->
    <EdgeFadeScroller
      class="flex max-w-full min-w-50 items-center justify-center-safe gap-2 pt-1 pb-2"
    >
      <!-- Each button stops what it started, in its own spot: Start turns into
           Stop for a scored run, ♪ into Mute for a preview (the app's ♪
           toggle, as in Grace Kelly and Warm Up), and the other one
           waits. The ♪ spot holds the tally in a scored run, so the row keeps
           its width from state to state. One element per spot also keeps
           keyboard focus on it, so the key that started a run can stop it. -->
      <PrimeButton
        class="min-w-20"
        :severity="isScoring ? 'danger' : 'success'"
        size="small"
        rounded
        :disabled="!isScoring && (isTuning || isPlaying)"
        @click="isScoring ? stopSinging() : startSinging()"
      >
        {{ isScoring ? t('generic.stop') : startLabel }}
      </PrimeButton>

      <!-- Symbols and digits only, so nothing here needs translating. -->
      <span
        v-if="isScoring"
        class="flex min-w-20 items-center justify-center gap-2 text-sm font-semibold tabular-nums"
        data-testid="sing-the-keys-tally"
        :data-hits="hitCount"
        :data-misses="missCount"
      >
        <span class="text-(--p-green-400)">✓ {{ hitCount }}</span>
        <span class="text-(--p-red-400)">✗ {{ missCount }}</span>
      </span>

      <PrimeButton
        v-else
        class="min-w-20"
        :severity="isPlaying ? 'warn' : 'secondary'"
        size="small"
        rounded
        :aria-label="isPlaying ? undefined : t('singTheKeys.preview')"
        :title="isPlaying ? undefined : t('singTheKeys.preview')"
        :disabled="isTuning"
        @click="isPlaying ? stopSinging() : startPreview()"
      >
        <template v-if="isPlaying">{{ t('generic.muteButton') }}</template>
        <NoteIcon v-else class="size-5" />
      </PrimeButton>

      <PreviewToggle
        v-model="isPreviewEnabled"
        :disabled="
          isPlaying || (!simulateIdlePreview && micPermission === 'denied')
        "
      />

      <ToggleIconButton
        v-model="isBeatLinesEnabled"
        :iconOn="programControls.lines.icon"
        :iconOff="programControls.lines.icon"
        :label="t(programControls.lines.labelKey)"
      />

      <ToggleIconButton
        v-model="isMetronomeEnabled"
        :iconOn="programControls.beat.icon"
        :iconOff="programControls.beat.icon"
        :label="t(programControls.beat.labelKey)"
      />

      <ToggleIconButton
        v-model="isPitchSnapEnabled"
        :iconOn="programControls.snap.icon"
        :iconOff="programControls.snap.icon"
        :label="t(programControls.snap.labelKey)"
      />

      <ToggleIconButton
        v-model="isHitEffectsEnabled"
        :iconOn="programControls.sparkles.icon"
        :iconOff="programControls.sparkles.icon"
        :label="t(programControls.sparkles.labelKey)"
      />

      <KeyboardHintsToggle
        v-if="!isCoarsePointer"
        v-model="areKeyboardHintsVisible"
      />
    </EdgeFadeScroller>

    <p v-if="error" class="text-sm text-(--p-red-400)">{{ error }}</p>

    <slot />

    <!-- Only the keyboard widens (up to 1600px), matching the piano page. -->
    <div class="mx-auto w-full max-w-400">
      <PianoDisplay
        :midiMin="range.midiMin"
        :midiMax="range.midiMax"
        :previewLanes="previewLanes"
        :isPreviewEnabled="true"
        :shouldColorByCents="isPreviewColoredByCents"
        toneLabelMode="simple"
        :isOctaveShownOnC="true"
        :accidentalStyle="accidentalStyle"
        :areKeyboardHintsVisible="areKeyboardHintsVisible"
        :targetMidi="targetMidi"
        :isTargetCorrect="isTargetCorrect"
        :isPressGlowBlockShaped="true"
        :minSemitoneUnit="KEYBOARD_MIN_SEMITONE_UNIT"
      >
        <template #lane="{ layout, playKey }">
          <SingTheKeysLane
            :notes="timeline.notes"
            :layout="layout"
            :laneHeight="laneHeight"
            :lookaheadMs="lookaheadMs"
            :elapsedMs="laneElapsedMs"
            :isShowingEnding="isShowingEnding"
            :isEndingSettled="isEndingSettled"
            :areBlocksPressable="!isPlaying && !isTuning"
            :activeNoteIndex="activeNoteIndex"
            :correctNoteIndices="resultNoteIndices"
            :aimedNoteIndices="aimedNoteIndices"
            :accidentalStyle="accidentalStyle"
            :sungMidi="sungMidi"
            :sungFrequency="liveFrequency"
            :shouldColorByCents="isPreviewColoredByCents"
            :isScored="isRunScored"
            :scoreLagMs="SCORE_LAG_MS"
            :beatLines="isBeatLinesEnabled ? timeline.beatLines : []"
            :beatFlash="beatFlash"
            :isPlaying="isPlaying"
            :isOnPitch="isOnPitchForScore"
            :isHitEffectsEnabled="isHitEffectsEnabled"
            :isScrollable="canScrollLane"
            :scrollMaxMs="laneScrollMaxMs"
            @blockPress="playKey"
            @scrollTo="game.scrollLaneTo"
          />
        </template>
      </PianoDisplay>
    </div>
  </div>
</template>
