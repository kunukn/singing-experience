<script setup lang="ts">
import type { PitchDetection } from '@/composables/detectionTypes'
import { useDoReMiPlaySequence } from '@/components/do-re-mi/useDoReMiPlaySequence'
import type { ToneMode } from '@/composables/toneEngine'
import type { Difficulty } from '@/constants/difficulty'
import { VOICE_RANGES } from '@/constants/voiceRanges'
import type { RecordResult } from '@/stores/useHighScoreStore'
import { midiToNoteLabel } from '@/utils/noteUtils'
import { streakTier } from '@/components/sing-the-keys/singTheKeysHitEffects'
import NoteRushPitchDisplay from './NoteRushPitchDisplay.vue'
import NoteRushCompletePanel from './NoteRushCompletePanel.vue'
import NoteRushIdlePanel from './NoteRushIdlePanel.vue'
import NoteRushPlayingPanel from './NoteRushPlayingPanel.vue'
import { useNoteRush } from './useNoteRush'

type Props = {
  detection: PitchDetection
  overridePreviewMidi?: number | null
  overridePreviewNoteLabel?: string | null
  overridePreviewFrequency?: number | null
  overridePreviewLevel?: number | null
  disableIdlePreview?: boolean
}

const props = defineProps<Props>()

const rangeIndex = defineModel<number>('rangeIndex', { required: true })
const holdDurationSec = defineModel<number>('holdDurationSec', {
  required: true,
})
const gameDurationSec = defineModel<number>('gameDurationSec', {
  required: true,
})
const difficulty = defineModel<Difficulty>('difficulty', { required: true })

const { t } = useI18n()

const { setToneMode, warmUp } = useTonePlayer()

const { toneMode: storedToneMode } = storeToRefs(useToneModeStore())
const toneMode = computed<ToneMode>({
  get: () => storedToneMode.value,
  set: (mode) => {
    storedToneMode.value = mode
    setToneMode(mode)
    /* Re-resume the AudioContext while we're still inside the user-gesture
     * frame from selecting a tone — iOS Safari can suspend the context when
     * an overlay opens, and a later setTimeout-driven resume is silently
     * refused. */
    void warmUp().catch((err) =>
      debugLog('[TonePlayer] warmUp on tone-mode change failed', err),
    )
  },
})
setToneMode(storedToneMode.value)

const {
  frequency,
  noteInfo,
  isListening,
  isClean,
  level: voiceLevel = ref(0),
  error,
  start,
  stop,
} = props.detection

const selectedRange = computed(() => VOICE_RANGES[rangeIndex.value])

const { isPreviewEnabled } = useSettings()

/* Force-disable idle preview (and the mic it would open) in simulated test pages */
const effectivePreviewEnabled = computed(
  () => !props.disableIdlePreview && isPreviewEnabled.value,
)

const gameMidiMin = computed(() => selectedRange.value.midiMin)
const gameMidiMax = computed(() => selectedRange.value.midiMax)
const holdDurationMs = computed(() => holdDurationSec.value * 1000)
const gameDurationMs = computed(() => gameDurationSec.value * 1000)

const {
  targets,
  score,
  streak,
  summary,
  gameState,
  elapsedMs,
  hitToleranceCents,
  startGame,
  stopGame,
  reset: resetGame,
} = useNoteRush({
  noteInfo,
  isClean,
  midiMin: gameMidiMin,
  midiMax: gameMidiMax,
  voiceRange: selectedRange,
  holdDurationMs,
  gameDurationMs,
  difficulty,
  onHit: (target) => {
    const origin = pitchDisplayRef.value?.getTargetViewportOrigin(target.id)
    /* A longer run of hits throws a bigger burst */
    fireMicroConfetti(origin ?? undefined, streakTier(target.streak))
  },
  onEnd: () => stop(),
})

const pitchDisplayRef = ref<InstanceType<typeof NoteRushPitchDisplay> | null>(
  null,
)
const { fireMicroConfetti } = useConfetti()
const { fireConfetti, fireFireworks } = useConfettiStore()
const { recordScore } = useHighScoreStore()
const recordResult = ref<RecordResult | null>(null)

const isGameActive = computed(() => gameState.value !== 'idle')

/* Snapshot of the live pitch at the moment the game ends, so the pickup line
 * and circle remain frozen on the Complete panel instead of vanishing. We
 * track the most recent clean note continuously because `stop()` runs inside
 * the same tick as the state transition and can clear `noteInfo` before the
 * gameState watcher fires. */
const frozenPreviewMidi = ref<number | null>(null)
const frozenPreviewNoteLabel = ref<string | null>(null)
const frozenPreviewFrequency = ref<number | null>(null)

const lastCleanMidi = ref<number | null>(null)
const lastCleanNoteLabel = ref<string | null>(null)
const lastCleanFrequency = ref<number | null>(null)

watch(
  () => [noteInfo.value, isClean.value] as const,
  ([info, clean]) => {
    if (!isGameActive.value) return
    if (!info || !clean) return

    lastCleanMidi.value = info.midiNote
    lastCleanNoteLabel.value = midiToNoteLabel(info.midiNote).label
    lastCleanFrequency.value = info.frequency
  },
)

watch(
  () => gameState.value,
  (state) => {
    if (state === 'complete') {
      /* Only a natural finish counts — a manual Stop must not fire confetti
       * or touch the best scores. */
      const finished = summary.value
      recordResult.value =
        finished?.endReason === 'natural'
          ? recordScore({
              game: 'noteRush',
              config: {
                difficulty: finished.difficulty,
                durationSec: finished.durationMs / 1000,
                holdSec: holdDurationSec.value,
              },
              correct: finished.score,
              total: finished.totalTargets,
              /* Targets arrive on a random schedule, so time isn't the singer's speed */
              elapsedMs: null,
            })
          : null

      if (recordResult.value?.isNewRecord) fireFireworks()
      else if (score.value >= 1 && finished?.endReason === 'natural') {
        fireConfetti()
      }

      frozenPreviewMidi.value = lastCleanMidi.value
      frozenPreviewNoteLabel.value = lastCleanNoteLabel.value
      frozenPreviewFrequency.value = lastCleanFrequency.value
    } else {
      /* Leaving complete — to idle, or straight to playing on Play again */
      frozenPreviewMidi.value = null
      frozenPreviewNoteLabel.value = null
      frozenPreviewFrequency.value = null
      lastCleanMidi.value = null
      lastCleanNoteLabel.value = null
      lastCleanFrequency.value = null
    }
  },
)

const { isPlayingSequence, currentPlayingIndex, playSequence, stopSequence } =
  useDoReMiPlaySequence()

const rangeNotes = computed(() => {
  const bottom = midiToNoteLabel(selectedRange.value.midiMin)
  const top = midiToNoteLabel(selectedRange.value.midiMax)

  return [
    { solfege: '', note: bottom.note, octave: bottom.octave },
    { solfege: '', note: top.note, octave: top.octave },
  ]
})

const highlightedMidi = computed(() => {
  const index = currentPlayingIndex.value
  if (index === 0) return selectedRange.value.midiMin
  if (index === 1) return selectedRange.value.midiMax

  return null
})

const {
  previewMidi: rawPreviewMidi,
  previewNoteLabel,
  previewFrequency: rawPreviewFrequency,
  rawLevel: previewLevel,
  micPermission,
  triggerDeafPeriod: triggerIdleDeafPeriod,
} = useIdlePreview({
  isGameActive,
  isPlayingSequence,
  isEnabled: effectivePreviewEnabled,
})

function toggleSequence() {
  if (isPlayingSequence.value) {
    stopSequence()
  } else {
    triggerIdleDeafPeriod()
    playSequence(rangeNotes.value)
  }
}

/* Re-arm the deaf window when the sequence finishes so the preview doesn't
 * flash immediately after the last note. */
watch(isPlayingSequence, (playing, wasPlaying) => {
  if (wasPlaying && !playing) {
    triggerIdleDeafPeriod()
  }
})

/*
 * Pass through the midi value so out-of-range notes render as a clamped line
 * at the chart boundary. On the Complete panel show the frozen snapshot so
 * the pickup line stays visible at the player's final pitch.
 */
const previewMidi = computed(() => {
  let midi: number | null

  if (gameState.value === 'complete') {
    midi = frozenPreviewMidi.value
  } else if (isListening.value) {
    midi = props.overridePreviewMidi ?? noteInfo.value?.midiNote ?? null
  } else {
    midi = props.overridePreviewMidi ?? rawPreviewMidi.value
  }

  if (midi === null) return null
  if (
    midi < selectedRange.value.midiMin - 12 ||
    midi > selectedRange.value.midiMax + 12
  )
    return null

  return midi
})

const effectivePreviewNoteLabel = computed(() => {
  if (previewMidi.value === null) return null

  if (gameState.value === 'complete') {
    return frozenPreviewNoteLabel.value
  }

  if (isListening.value) {
    if (props.overridePreviewNoteLabel) return props.overridePreviewNoteLabel
    if (!isClean.value) return null

    const info = noteInfo.value
    if (!info) return null

    /* The canonical label path, so this matches the sustained-note badges the
     * chart draws from midiToNoteLabel — building the string by hand here left
     * the live badge spelling it "C#4" while the badge beside it read "C♯4". */
    return midiToNoteLabel(info.midiNote).label
  }

  return props.overridePreviewNoteLabel ?? previewNoteLabel.value
})

const previewFrequency = computed(() => {
  if (previewMidi.value === null) return null

  if (gameState.value === 'complete') {
    return frozenPreviewFrequency.value
  }

  if (isListening.value) {
    return props.overridePreviewFrequency ?? frequency.value
  }

  return props.overridePreviewFrequency ?? rawPreviewFrequency.value
})

/* 0 while no voice is drawn, or it stands still on the Complete panel: the
 * mic's level changes every frame, also in a quiet room, and each change would
 * re-render the page. */
const chartVoiceLevel = computed(() => {
  if (previewMidi.value === null || gameState.value === 'complete') return 0
  if (isListening.value) return voiceLevel.value

  return props.overridePreviewLevel ?? previewLevel.value
})

const elapsedSeconds = computed(() => (elapsedMs.value / 1000).toFixed(1))
/* Whole seconds while playing — a ticking tenths digit is stressful to watch; the complete screen keeps the decimal */
const liveElapsedSeconds = computed(() => Math.floor(elapsedMs.value / 1000))

async function handleStart() {
  stopSequence()
  resetGame()
  await handlePlayAgain()
}

/* From the end screen, skip the up-front reset: the end panel stays up while
 * the mic reopens, and startGame() resets and STARTs in the same tick, so idle
 * never flashes in between. */
async function handlePlayAgain() {
  /* A refused mic stays on the screen it was pressed on */
  if (!(await start())) return

  startGame()
}

function handleStop() {
  stopGame('manual')
}

function handleReset() {
  stopSequence()
  resetGame()
}

function handleTonePlayed() {
  triggerIdleDeafPeriod()
}

onUnmounted(() => {
  stopSequence()
  stop()
})
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4"
    data-testid="note-rush-display"
  >
    <ProgramHeader
      programKey="noteRush"
      :subtitle="t('noteRush.subtitle')"
      :isSubtitleHidden="gameState === 'complete'"
    />
    <div class="flex min-h-40 w-full flex-col items-center justify-center">
      <NoteRushIdlePanel
        v-if="gameState === 'idle'"
        v-model:rangeIndex="rangeIndex"
        v-model:toneMode="toneMode"
        v-model:isPreviewEnabled="isPreviewEnabled"
        v-model:holdDurationSec="holdDurationSec"
        v-model:gameDurationSec="gameDurationSec"
        v-model:difficulty="difficulty"
        :rangeLabel="t('generic.voiceRange')"
        :micPermission="micPermission"
        :error="error"
        :isPlayingSequence="isPlayingSequence"
        @start="handleStart"
        @toggleSequence="toggleSequence"
      />

      <NoteRushPlayingPanel
        v-else-if="gameState === 'playing'"
        :score="score"
        :streak="streak"
        :totalTargets="targets.length"
        :elapsedSeconds="liveElapsedSeconds"
        @stop="handleStop"
      />

      <NoteRushCompletePanel
        v-else-if="gameState === 'complete' && summary"
        :score="summary.score"
        :totalTargets="summary.totalTargets"
        :bestStreak="summary.bestStreak"
        :durationSec="summary.durationMs / 1000"
        :difficulty="summary.difficulty"
        :elapsedSeconds="elapsedSeconds"
        :voiceRangeLabel="t(summary.voiceRangeLabelKey)"
        :voiceRangeNoteRange="summary.voiceRangeNoteRange"
        :endReason="summary.endReason"
        :recordResult="recordResult"
        @playAgain="handlePlayAgain"
        @settings="handleReset"
      />
    </div>

    <slot />

    <NoteRushPitchDisplay
      ref="pitchDisplayRef"
      :noteInfo="noteInfo"
      :isClean="isClean"
      :isListening="isListening"
      :midiMin="selectedRange.midiMin"
      :midiMax="selectedRange.midiMax"
      :previewMidi="previewMidi"
      :previewNoteLabel="effectivePreviewNoteLabel"
      :previewFrequency="previewFrequency"
      :voiceLevel="chartVoiceLevel"
      :highlightedMidi="highlightedMidi"
      :targets="targets"
      :hitToleranceCents="hitToleranceCents"
      :simplifyChart="gameState !== 'idle'"
      :isReviewable="gameState === 'complete'"
      @tonePlayed="handleTonePlayed"
    />
  </div>
</template>
