<script setup lang="ts">
import { useDoReMiPlaySequence } from '@/components/do-re-mi/useDoReMiPlaySequence'
import { VOICE_RANGES } from '@/constants/voiceRanges'
import type { RecordResult } from '@/stores/useHighScoreStore'
import {
  NOTE_NAMES,
  frequencyToCents,
  midiToFrequency,
} from '@/utils/noteUtils'
import { useLocalStorage } from '@vueuse/core'
import SingToneChart from './SingToneChart.vue'
import SingToneSettingsRow from './SingToneSettingsRow.vue'
import type { singToneResult } from './useSingTone'
import { TOO_LOW_OR_HIGH_HINT_MS } from './useSingTone'

type Props = {
  game: singToneResult
  overridePreviewMidi?: number | null
  overridePreviewNoteLabel?: string | null
  overridePreviewFrequency?: number | null
  overridePreviewLevel?: number
  disableIdlePreview?: boolean
}

const props = defineProps<Props>()

const rangeIndex = defineModel<number>('rangeIndex', { required: true })
const durationSec = defineModel<number>('durationSec', { required: true })
const totalRounds = defineModel<number>('totalRounds', { required: true })

const { t } = useI18n()

const {
  targetMidi,
  targetFrequency,
  targetNoteLabel,
  completedCount,
  skippedCount,
  totalRounds: gameTotalRounds,
  noteInfo,
  currentFrequency,
  voiceLevel,
  centsFromTarget,
  holdProgress,
  tooLowMs,
  tooHighMs,
  elapsedMs,
  isComplete,
  gameState,
  isSingingCorrectNote,
  isDeaf,
  isSkipAvailable,
  isListening,
  error,
  midiMin,
  midiMax,
  start,
  stop,
  reset,
  skip,
  setHoldDuration,
  setTotalRounds,
  setMidiRange,
  triggerDeafPeriod,
  targetTonePlayCount,
} = props.game

const currentMidi = computed(() => noteInfo.value?.midiNote ?? null)

const isGameActive = computed(() => isListening.value || isComplete.value)

const { isPlayingSequence, currentPlayingIndex, playSequence, stopSequence } =
  useDoReMiPlaySequence()

const { isPreviewEnabled, isGameCentsEnabled } = useSettings()
const showSingToneTarget = useLocalStorage('syng.showSingToneTarget', true)
/* Display only: scoring's ±50¢ window already is the nearest-note rule, so
 * the snapped view reads on-target/0¢ exactly when the note counts. */
const { isPitchSnapEnabled } = usePitchSnap()

/* Force-disable idle preview (and the mic it would open) in simulated test pages */
const effectivePreviewEnabled = computed(
  () => !props.disableIdlePreview && isPreviewEnabled.value,
)

const {
  previewMidi,
  previewFrequency,
  rawLevel: previewLevel,
  micPermission,
  triggerDeafPeriod: triggerIdleDeafPeriod,
} = useIdlePreview({
  isGameActive,
  isPlayingSequence,
  isEnabled: effectivePreviewEnabled,
})

const chartCurrentMidi = computed(() => {
  if (isListening.value) {
    /* Prepare phase: while the game is in the deaf window after playing the
     * target tone, hide the singer line so the user listens instead of being
     * distracted by the mic picking up the speaker's own output. */
    if (isDeaf.value) return null

    return currentMidi.value
  }

  const midi = props.overridePreviewMidi ?? previewMidi.value
  if (midi === null) return null

  /*
   * Pass through the midi value so out-of-range notes render as a clamped line
   * at the chart boundary. Hide only when more than 12 semitones (1 octave)
   * outside the range — matching the DoReMi tolerance.
   */
  if (midi < midiMin.value - 12 || midi > midiMax.value + 12) return null

  return midi
})

const chartCurrentFrequency = computed(() => {
  /* Snap to the labelled note rather than Math.round: the label's note has
   * the detector's hysteresis, so line and label never disagree. */
  if (isPitchSnapEnabled.value && chartCurrentMidi.value !== null) {
    return midiToFrequency(chartCurrentMidi.value)
  }

  if (isListening.value) {
    if (isDeaf.value) return null

    return currentFrequency.value ?? null
  }

  return props.overridePreviewFrequency ?? previewFrequency.value
})

/* 0 while no line is drawn: the mic's level changes every frame, also in a
 * quiet room, and each change would re-render the page. */
const chartVoiceLevel = computed(() => {
  if (chartCurrentMidi.value === null) return 0
  if (isListening.value) return voiceLevel.value

  return props.overridePreviewLevel ?? previewLevel.value
})

/* The overlay's Hz and cents, snapped to the detected note when Snap is on —
 * cents then read 0 on the right note and ±100·n off it. The too-low /
 * too-high arrows keep the raw pitch. */
const displayedFrequency = computed(() => {
  if (
    !isPitchSnapEnabled.value ||
    currentFrequency.value === null ||
    currentMidi.value === null
  )
    return currentFrequency.value

  return midiToFrequency(currentMidi.value)
})

const displayedCentsFromTarget = computed(() => {
  if (
    !isPitchSnapEnabled.value ||
    centsFromTarget.value === null ||
    displayedFrequency.value === null ||
    targetFrequency.value === null
  )
    return centsFromTarget.value

  return frequencyToCents(displayedFrequency.value, targetFrequency.value)
})

/* With Snap on the pitch sits on the note at 0¢, so the name stands alone */
const shouldShowPreviewCents = computed(
  () =>
    gameState.value === 'idle' &&
    isGameCentsEnabled.value &&
    !isPitchSnapEnabled.value,
)

const selectedRange = computed(() => VOICE_RANGES[rangeIndex.value])

const { fireConfetti, fireFireworks } = useConfettiStore()

/* The preview plays only the range's ends, lowest then highest — every grid
 * note in a row is too much. The grid always includes both ends. */
const previewNotes = computed(() => {
  const notes = chartRef.value?.gridNotes ?? []
  if (notes.length === 0) return []

  return [notes[0], notes[notes.length - 1]]
})

const rangeNotes = computed(() =>
  previewNotes.value.map((n) => ({
    solfege: '',
    note: n.note,
    octave: n.octave,
  })),
)

const highlightedMidi = computed(() => {
  const index = currentPlayingIndex.value
  const notes = previewNotes.value
  if (index < 0 || index >= notes.length) return null

  const n = notes[index]
  const noteIndex = NOTE_NAMES.indexOf(n.note)

  return (n.octave + 1) * 12 + noteIndex
})

const matchedCount = computed(() => completedCount.value - skippedCount.value)

const elapsedSeconds = computed(() => (elapsedMs.value / 1000).toFixed(1))
/* Whole seconds while playing — a ticking tenths digit is stressful to watch; the complete screen keeps the decimal */
const liveElapsedSeconds = computed(() => Math.floor(elapsedMs.value / 1000))

const showSingHigherArrow = computed(
  () => tooLowMs.value >= TOO_LOW_OR_HIGH_HINT_MS,
)
const showSingLowerArrow = computed(
  () => tooHighMs.value >= TOO_LOW_OR_HIGH_HINT_MS,
)

watch(
  durationSec,
  (sec) => {
    setHoldDuration(sec * 1000)
  },
  { immediate: true },
)

watch(
  totalRounds,
  (n) => {
    setTotalRounds(n)
  },
  { immediate: true },
)

watch(
  rangeIndex,
  () => {
    const range = selectedRange.value
    setMidiRange(range.midiMin, range.midiMax)
  },
  { immediate: true },
)

const { recordScore } = useHighScoreStore()
const recordResult = ref<RecordResult | null>(null)

watch(isComplete, (complete) => {
  if (!complete) return

  recordResult.value = recordScore({
    game: 'singTone',
    config: { rounds: gameTotalRounds.value, holdSec: durationSec.value },
    correct: matchedCount.value,
    total: gameTotalRounds.value,
    elapsedMs: elapsedMs.value,
  })

  if (recordResult.value.isNewRecord) fireFireworks()
  else fireConfetti()
})

const chartRef = ref<InstanceType<typeof SingToneChart> | null>(null)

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

function toggleSequence() {
  if (isPlayingSequence.value) {
    stopSequence()
  } else {
    triggerIdleDeafPeriod()
    playSequence(rangeNotes.value)
  }
}

function handleTonePlayed() {
  triggerDeafPeriod()
  triggerIdleDeafPeriod()
}

/* Re-arm the deaf window when the sequence finishes so the preview doesn't
 * flash immediately after the last note — the 1000ms timer started at
 * sequence-begin has already expired by the time the sequence ends. */
watch(isPlayingSequence, (playing, wasPlaying) => {
  if (wasPlaying && !playing) {
    triggerIdleDeafPeriod()
  }
})

/* The game auto-plays the target tone at round start and on each advance.
 * Re-arm the idle preview's deaf window so the mic doesn't catch the
 * target tone's tail and flash the orange preview line. */
watch(targetTonePlayCount, () => {
  triggerIdleDeafPeriod()
})

/* Scroll to page bottom when gameplay starts */
watch(gameState, (state) => {
  if (state !== 'playing') return

  setTimeout(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }, 0)
})

onUnmounted(() => {
  stopSequence()
  stop()
})
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4 pb-4"
    data-testid="sing-tone-game-display"
    :data-state="gameState"
  >
    <ProgramHeader
      programKey="singTone"
      :subtitle="t('singTone.subtitle')"
      :isSubtitleHidden="gameState === 'complete'"
    />
    <p
      v-if="gameState === 'idle'"
      class="text-sm text-(--p-text-muted-color) md:hidden"
    >
      {{
        t(
          'singTone.settingsSummary',
          { rounds: totalRounds, holdDuration: durationSec },
          totalRounds,
        )
      }}
    </p>

    <slot />

    <!-- State: idle -->
    <div
      v-if="gameState === 'idle'"
      class="flex w-full flex-col items-center gap-4 sm:mb-4"
    >
      <SingToneSettingsRow
        v-model:rangeIndex="rangeIndex"
        v-model:durationSec="durationSec"
        v-model:totalRounds="totalRounds"
      />

      <div class="flex w-full flex-wrap items-center justify-center gap-2">
        <PrimeButton
          class="min-w-20"
          severity="success"
          size="small"
          rounded
          @click="handleStart"
        >
          {{ t('singTone.play') }}
        </PrimeButton>

        <PrimeButton
          class="min-w-20"
          :severity="isPlayingSequence ? 'warn' : 'secondary'"
          :aria-label="isPlayingSequence ? undefined : t('generic.listen')"
          size="small"
          rounded
          @click="toggleSequence"
        >
          <template v-if="isPlayingSequence">
            {{ t('generic.muteButton') }}
          </template>
          <NoteIcon v-else class="size-5" />
        </PrimeButton>

        <ToggleIconButton
          v-model="isPreviewEnabled"
          control="seeMyVoice"
          :disabled="micPermission === 'denied'"
        />

        <ToggleIconButton
          v-model="showSingToneTarget"
          control="showNoteTarget"
        />

        <ToggleIconButton v-model="isPitchSnapEnabled" control="snap" />
      </div>

      <p v-if="error" class="text-sm text-(--app-red-text)">{{ error }}</p>
    </div>

    <!-- State: playing -->
    <div
      v-else-if="gameState === 'playing'"
      class="flex flex-col items-center gap-2 sm:mb-4"
    >
      <div class="pt-4"></div>
      <div class="flex items-center gap-2">
        <PrimeButton
          class="min-w-20"
          severity="danger"
          size="small"
          rounded
          @click="handleStop"
        >
          {{ t('generic.stop') }}
        </PrimeButton>
        <PrimeButton
          class="min-w-20"
          :class="{ invisible: !isSkipAvailable }"
          severity="secondary"
          size="small"
          rounded
          data-testid="sing-tone-skip"
          @click="skip"
        >
          {{ t('generic.skip') }}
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
        <PrimeTag severity="secondary" rounded
          >{{ completedCount }}/{{ gameTotalRounds }}</PrimeTag
        >
      </div>
    </div>

    <!-- State: complete -->
    <div
      v-else-if="gameState === 'complete'"
      class="mb-4 flex w-full flex-col items-center gap-4 sm:min-h-72"
    >
      <h2 class="text-3xl font-bold text-(--app-green-text)">
        {{ t('generic.congratulations') }}
      </h2>
      <div class="flex flex-col items-center gap-1">
        <PrimeTag
          v-if="skippedCount > 0"
          severity="secondary"
          rounded
          data-testid="sing-tone-matched-count"
          >{{ matchedCount }}/{{ gameTotalRounds }}</PrimeTag
        >
        <p v-else class="text-(--p-surface-400) dark:text-(--p-surface-300)">
          {{
            t(
              'singTone.congratulationsMessage',
              {
                rounds: gameTotalRounds,
                seconds: elapsedSeconds,
                holdDuration: durationSec,
              },
              gameTotalRounds,
            )
          }}
        </p>
        <p class="text-(--p-surface-400) dark:text-(--p-surface-300)">
          {{ t(selectedRange.labelKey) }} ({{ selectedRange.noteRange }})
        </p>
      </div>
      <p class="text-lg text-(--p-text-muted-color)">
        {{ t('doReMi.time') }}
        <span class="font-mono text-(--p-text-color)"
          >{{ elapsedSeconds }}s</span
        >
      </p>
      <HighScoreBadge :result="recordResult" />
      <GameEndActions @playAgain="handleStart" @settings="handleReset" />
    </div>

    <!-- Static target note chart -->
    <SingToneChart
      v-if="gameState !== 'complete'"
      ref="chartRef"
      :targetMidi="targetMidi"
      :currentMidi="chartCurrentMidi"
      :currentFrequency="chartCurrentFrequency"
      :voiceLevel="chartVoiceLevel"
      :midiMin="midiMin"
      :midiMax="midiMax"
      :isSingingCorrectNote="isSingingCorrectNote"
      :holdProgress="holdProgress"
      :isDeaf="isDeaf"
      :matchedCount="matchedCount"
      :highlightedMidi="highlightedMidi"
      :onTonePlayed="handleTonePlayed"
      :shouldColorByCents="gameState === 'idle'"
      :shouldShowCents="shouldShowPreviewCents"
      :showOverlay="
        gameState === 'playing' && showSingToneTarget && !!targetNoteLabel
      "
      :overlayTargetNoteLabel="targetNoteLabel"
      :overlayCentsFromTarget="displayedCentsFromTarget"
      :overlayTargetFrequency="targetFrequency"
      :overlayCurrentFrequency="displayedFrequency"
      :overlayShowSingHigherArrow="showSingHigherArrow"
      :overlayShowSingLowerArrow="showSingLowerArrow"
    />
  </div>
</template>
