<script setup lang="ts">
import { useDoReMiPlaySequence } from '@/components/do-re-mi/useDoReMiPlaySequence'
import { frequencyToMidi, midiToNoteLabel } from '@/utils/noteUtils'
import {
  startOffsetForMidi,
  WARM_UP_HIGHEST_START_OFFSET,
  type WarmUpGameResult,
  type WarmUpPatternId,
} from './useWarmUpGame'
import WarmUpChart from './WarmUpChart.vue'
import WarmUpSettingsRow from './WarmUpSettingsRow.vue'

type Props = {
  game: WarmUpGameResult
  /* Test pages: the simulated pitch, always passed; it is only shown or tuned
   * to where the real preview would be. */
  overridePreviewMidi?: number | null
  overridePreviewNoteLabel?: string | null
  overridePreviewFrequency?: number | null
  disableIdlePreview?: boolean
}

const props = defineProps<Props>()

const durationSec = defineModel<number>('durationSec', { required: true })
const startOffset = defineModel<number>('startOffset', { required: true })
const sequenceCount = defineModel<number>('sequenceCount', { required: true })
const semitoneStep = defineModel<number>('semitoneStep', { required: true })
const patternId = defineModel<WarmUpPatternId>('patternId', { required: true })

const {
  phase,
  currentTranspositionIndex,
  currentNoteIndex,
  phraseNotesMidi,
  phraseGridMidis,
  targetMidi,
  startToneLabel,
  holdProgress,
  elapsedMs,
  isComplete,
  isPlayingSequence: gameIsPlayingSequence,
  currentPlayingIndex: gameCurrentPlayingIndex,
  isSingingCorrectNote,
  isListening,
  isDeaf: gameIsDeaf,
  triggerDeafPeriod,
  midiMin,
  midiMax,
  noteInfo,
  currentFrequency,
  error,
  start,
  stop,
  reset,
  setHoldDuration,
  setStartOffset,
  setSequenceCount,
  setSemitoneStep,
  setPattern,
} = props.game

const { isPlayingSequence, currentPlayingIndex, playSequence, stopSequence } =
  useDoReMiPlaySequence()

/* True whenever any reference phrase is sounding — either the game-driven
 * playback or the idle-state preview button. Used to mute the chart's
 * mic-driven preview line so we don't visualise the singer's voice while
 * they're meant to be listening. */
const isAnySequencePlaying = computed(
  () => isPlayingSequence.value || gameIsPlayingSequence.value,
)

const { t } = useI18n()

const { isPreviewEnabled } = useSettings()

/* "Sing": the singer holds a note and it becomes the start tone. The pitch is
 * read lazily, once per frame while tuning — it is declared below, after the
 * preview mic it reads from. */
const tuning = useNoteTuning({
  sungMidi: () =>
    idleFrequency.value === null ? null : frequencyToMidi(idleFrequency.value),
  onHeld: (heldMidi) => {
    const { offset, isClamped } = startOffsetForMidi(heldMidi)
    startOffset.value = offset
    if (!isClamped) return 'exact'

    return offset === WARM_UP_HIGHEST_START_OFFSET ? 'tooHigh' : 'tooLow'
  },
})
const { isTuning } = tuning

/* Tuning listens and draws the line even with "See my voice" off */
const isIdleVoiceShown = computed(
  () => isPreviewEnabled.value || isTuning.value,
)

/* Force-disable idle preview (and the mic it would open) in simulated test pages */
const effectivePreviewEnabled = computed({
  get: () => !props.disableIdlePreview && isIdleVoiceShown.value,
  /* useIdlePreview switches the setting off when permission is denied */
  set: (enabled: boolean) => {
    isPreviewEnabled.value = enabled
  },
})

const isGameActive = computed(() => isListening.value || isComplete.value)

const {
  previewMidi,
  previewFrequency,
  micPermission,
  triggerDeafPeriod: triggerIdleDeafPeriod,
} = useIdlePreview({
  isGameActive,
  isPlayingSequence: isAnySequencePlaying,
  isEnabled: effectivePreviewEnabled,
})

const idleMidi = computed(() =>
  isIdleVoiceShown.value
    ? (props.overridePreviewMidi ?? previewMidi.value)
    : null,
)
const idleFrequency = computed(() =>
  isIdleVoiceShown.value
    ? (props.overridePreviewFrequency ?? previewFrequency.value)
    : null,
)

/* A permission prompt answered "no" while tuning ends the tune. */
watch(micPermission, (permission) => {
  if (permission === 'denied') tuning.cancel()
})

const isTuneDisabled = computed(
  () => !props.disableIdlePreview && micPermission.value === 'denied',
)

function toggleTuning() {
  if (isTuning.value) {
    tuning.cancel()

    return
  }

  /* The phrase would be heard as the singer */
  if (isPlayingSequence.value) {
    stopSequence()
    triggerIdleDeafPeriod()
  }
  tuning.start()
}

const tuningNoteLabel = computed(() =>
  tuning.candidateMidi.value === null
    ? null
    : midiToNoteLabel(tuning.candidateMidi.value).label,
)

const tuningResultText = computed(() => {
  const note = startToneLabel.value

  switch (tuning.lastReach.value) {
    case 'exact':
      return t('warmUp.tuned', { note })
    case 'tooLow':
      return t('warmUp.tuneTooLow', { note })
    case 'tooHigh':
      return t('warmUp.tuneTooHigh', { note })
    default:
      return null
  }
})

const currentMidi = computed(() => noteInfo.value?.midiNote ?? null)

const chartCurrentMidi = computed(() => {
  if (isListening.value) {
    if (gameIsDeaf.value || isAnySequencePlaying.value) return null

    return currentMidi.value
  }

  const midi = idleMidi.value
  if (midi === null) return null

  /* Allow up to one octave outside range to render as a clamped edge line. */
  if (midi < midiMin.value - 12 || midi > midiMax.value + 12) return null

  return midi
})

const chartCurrentFrequency = computed(() => {
  if (isListening.value) {
    if (gameIsDeaf.value || isAnySequencePlaying.value) return null

    return currentFrequency.value ?? null
  }

  return idleFrequency.value
})

/* Highlight the note currently being played by the reference sequence */
const highlightedMidi = computed(() => {
  /* Game-driven phrase playback */
  if (gameIsPlayingSequence.value) {
    const idx = gameCurrentPlayingIndex.value
    if (idx < 0) return null

    const notes = phraseNotesMidi.value
    if (idx >= notes.length) return null

    return notes[idx]
  }

  /* User-triggered phrase preview from idle */
  const idx = currentPlayingIndex.value
  if (idx < 0) return null

  const previewNotes = phraseNotesMidi.value
  if (idx >= previewNotes.length) return null

  return previewNotes[idx]
})

type GameState = 'idle' | 'playing' | 'complete'

const gameState = computed<GameState>(() => {
  if (isComplete.value) return 'complete'
  if (phase.value !== 'idle') return 'playing'

  return 'idle'
})

const elapsedSeconds = computed(() => (elapsedMs.value / 1000).toFixed(1))
/* Whole seconds while playing — a ticking tenths digit is stressful to watch; the complete screen keeps the decimal */
const liveElapsedSeconds = computed(() => Math.floor(elapsedMs.value / 1000))

watch(
  durationSec,
  (sec) => {
    setHoldDuration(sec * 1000)
  },
  { immediate: true },
)

watch(
  startOffset,
  (offset) => {
    setStartOffset(offset)
  },
  { immediate: true },
)

watch(
  sequenceCount,
  (count) => {
    setSequenceCount(count)
  },
  { immediate: true },
)

watch(
  semitoneStep,
  (step) => {
    setSemitoneStep(step)
  },
  { immediate: true },
)

watch(
  patternId,
  (id) => {
    setPattern(id)
  },
  { immediate: true },
)

const { fireConfetti } = useConfettiStore()

watch(isComplete, (complete) => {
  if (complete) {
    fireConfetti()
  }
})

/* Re-arm the idle preview deaf window when our reference playback ends. */
watch(gameIsPlayingSequence, (playing, wasPlaying) => {
  if (wasPlaying && !playing) {
    triggerIdleDeafPeriod()
  }
})

watch(isPlayingSequence, (playing, wasPlaying) => {
  if (wasPlaying && !playing) {
    triggerIdleDeafPeriod()
  }
})

watch(isListening, (started) => {
  if (!started) return

  setTimeout(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }, 0)
})

watch(isAnySequencePlaying, (playing) => {
  if (!playing) return

  setTimeout(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }, 0)
})

function previewPhraseScaleSteps() {
  return phraseNotesMidi.value.map((midi) => {
    const info = midiToNoteLabel(midi)

    return { solfege: '', note: info.note, octave: info.octave }
  })
}

function handleStart() {
  stopSequence()
  start()
}

function handleStop() {
  stopSequence()
  stop()
}

function handleReset() {
  stopSequence()
  reset()
}

function togglePhrasePreview() {
  if (isPlayingSequence.value) {
    stopSequence()
  } else {
    triggerIdleDeafPeriod()
    playSequence(previewPhraseScaleSteps())
  }
}

function handleTonePlayed() {
  triggerDeafPeriod()
  triggerIdleDeafPeriod()
}

onUnmounted(() => {
  stopSequence()
  stop()
})
</script>

<template>
  <div
    class="warm-up-display flex flex-1 flex-col items-center gap-4 pb-4"
    data-testid="warm-up-display"
    :data-state="gameState"
  >
    <ProgramHeader
      programKey="warmUp"
      :subtitle="$t('warmUp.subtitle')"
      :isSubtitleHidden="gameState === 'complete'"
    />

    <!-- State: idle -->
    <div
      v-if="gameState === 'idle'"
      class="flex w-full flex-col items-center gap-4"
    >
      <WarmUpSettingsRow
        v-model:patternId="patternId"
        v-model:startOffset="startOffset"
        v-model:durationSec="durationSec"
        v-model:sequenceCount="sequenceCount"
        v-model:semitoneStep="semitoneStep"
        :isTuning="isTuning"
        :isTuneDisabled="isTuneDisabled"
        @tune="toggleTuning"
      />

      <NoteTuningCard
        :isTuning="isTuning"
        :progress="tuning.progress.value"
        :noteLabel="tuningNoteLabel"
        :reach="tuning.lastReach.value"
        :resultText="tuningResultText"
        @cancel="tuning.cancel"
      />

      <div class="flex w-full flex-wrap items-center justify-center gap-2">
        <PrimeButton
          class="min-w-20"
          severity="success"
          size="small"
          rounded
          :disabled="isTuning"
          @click="handleStart"
        >
          {{ $t('generic.start') }}
        </PrimeButton>

        <PrimeButton
          class="min-w-20"
          :severity="isPlayingSequence ? 'warn' : 'secondary'"
          :aria-label="isPlayingSequence ? undefined : $t('generic.listen')"
          :disabled="isTuning"
          size="small"
          rounded
          @click="togglePhrasePreview"
        >
          <template v-if="isPlayingSequence">
            {{ $t('generic.muteButton') }}
          </template>
          <NoteIcon v-else class="size-5" />
        </PrimeButton>

        <ToggleIconButton
          v-model="isPreviewEnabled"
          control="seeMyVoice"
          :disabled="micPermission === 'denied'"
        />
      </div>

      <p v-if="error" class="text-sm text-(--app-red-text)">{{ error }}</p>
    </div>

    <!-- State: playing -->
    <div
      v-else-if="gameState === 'playing'"
      class="flex w-full flex-col items-center gap-2"
    >
      <div class="flex items-center gap-2">
        <PrimeButton
          class="min-w-20"
          severity="danger"
          size="small"
          rounded
          @click="handleStop"
        >
          {{ $t('generic.stop') }}
        </PrimeButton>

        <PrimeButton
          class="min-w-20"
          :severity="isPlayingSequence ? 'warn' : 'secondary'"
          :aria-label="isPlayingSequence ? undefined : $t('generic.listen')"
          :disabled="gameIsPlayingSequence"
          size="small"
          rounded
          @click="togglePhrasePreview"
        >
          <template v-if="isPlayingSequence">
            {{ $t('generic.muteButton') }}
          </template>
          <NoteIcon v-else class="size-5" />
        </PrimeButton>
      </div>

      <div class="flex items-center gap-4">
        <p
          class="min-w-20 text-end font-mono text-lg text-(--p-text-muted-color) tabular-nums"
        >
          <i class="pi pi-clock me-1 text-[1em]!" aria-hidden="true" />{{
            liveElapsedSeconds
          }}s
        </p>
        <PrimeTag severity="secondary" rounded>
          <span class="tabular-nums">
            {{ currentTranspositionIndex + 1 }}/{{ sequenceCount }}
          </span>
        </PrimeTag>
        <PrimeTag rounded>
          <span class="tabular-nums">
            {{ currentNoteIndex + 1 }}/{{ phraseNotesMidi.length }}
          </span>
        </PrimeTag>
      </div>

      <p class="text-sm text-(--p-text-muted-color)">
        <span v-if="phase === 'playingReference'">{{
          $t('warmUp.listeningToReference')
        }}</span>
        <span v-else-if="phase === 'transitioning'">{{
          $t('warmUp.nextPhrase')
        }}</span>
        <span v-else>{{ $t('warmUp.singHighlightedNote') }}</span>
      </p>
    </div>

    <!-- State: complete -->
    <div
      v-else-if="gameState === 'complete'"
      class="flex w-full flex-col items-center gap-4 sm:min-h-72"
    >
      <h2 class="text-3xl font-bold text-(--app-green-text)">
        {{ $t('warmUp.done') }}
      </h2>
      <div class="flex flex-col items-center gap-1">
        <p
          class="text-(--p-surface-400) first-letter:uppercase dark:text-(--p-surface-300)"
        >
          {{ $t('warmUp.startToneInline') }}
          <!-- bdi: in Arabic, "G3 · 3" would otherwise join up and swap places -->
          <bdi class="font-mono">{{ startToneLabel }}</bdi>
          · {{ $t('warmUp.sequencesUnit', sequenceCount) }} ·
          <span class="font-mono">{{ durationSec }}s</span>
          {{ $t('warmUp.perTone') }} ·
          {{ $t('warmUp.semitonesUnit', semitoneStep) }}
        </p>
      </div>
      <p class="text-lg text-(--p-text-muted-color)">
        {{ $t('doReMi.time') }}
        <span class="font-mono text-(--p-text-color) tabular-nums">
          {{ elapsedSeconds }}s
        </span>
      </p>
      <GameEndActions @playAgain="handleStart" @settings="handleReset" />
    </div>

    <!-- Note chart (warm-up specific: only phrase notes labeled) -->
    <WarmUpChart
      v-if="gameState !== 'complete'"
      :targetMidi="phase === 'listening' ? targetMidi : null"
      :currentMidi="chartCurrentMidi"
      :currentFrequency="chartCurrentFrequency"
      :midiMin="midiMin"
      :midiMax="midiMax"
      :gridMidis="phraseGridMidis"
      :isSingingCorrectNote="isSingingCorrectNote"
      :holdProgress="holdProgress"
      :highlightedMidi="highlightedMidi"
      :shouldColorByCents="!isListening"
      :onTonePlayed="handleTonePlayed"
    />
  </div>
</template>
