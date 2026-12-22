<script setup lang="ts">
import type { DetectionControls } from '@/composables/detectionTypes'
import TunerCentsDeviationBar from '@/components/tuner/TunerCentsDeviationBar.vue'
import TunerReferencePitch from '@/components/tuner/TunerReferencePitch.vue'
import { useBellHold } from '@/components/tuner/useBellHold'
import { useInTuneBell } from '@/components/tuner/useInTuneBell'
import {
  findNearestString,
  nearestStringBadge,
  nearestStringSemitones,
} from '@/components/tuner/nearestString'
import {
  PREVIEW_INTERVAL_MS,
  TUNER_IN_TUNE_CENTS,
} from '@/components/tuner/tunerConstants'
import {
  A4_FREQUENCY,
  noteToFrequency,
  toAccidentalGlyph,
  type NoteInfo,
  type NoteName,
} from '@/utils/noteUtils'
import {
  CLEAN_CENTS,
  directionalCleanColor,
  directionalTextColor,
  PITCH_CLEAN_COLOR,
} from '@/utils/pitchColors'
import { useUkuleleSampler } from './useUkuleleSampler'

type Props = {
  noteInfo: NoteInfo | null
  frequency: number | null
  clarity: number
  isClean: boolean
  isListening: boolean
  error: string | null
  start: DetectionControls['start']
  stop: () => void
}

const props = defineProps<Props>()

/* A4 in Hz the tuner measures against and the reference tones play at */
const referenceA4 = defineModel<number>('referenceA4', { required: true })

const { t, locale } = useI18n()
const { isDark } = useDarkMode()

/* The reading: live, except while the in-tune bell drowns the string */
const {
  noteInfo: heldNoteInfo,
  frequency: heldFrequency,
  isClean: isHeldClean,
  hold: holdBellReading,
  release: releaseBellReading,
} = useBellHold({
  noteInfo: () => props.noteInfo,
  frequency: () => props.frequency,
  isClean: () => props.isClean,
})

/* The reading on screen, sampled so the Hz and % can be read. The in-tune
 * bell below keeps every frame. */
const shownReading = useSampledReadout(() => ({
  noteInfo: heldNoteInfo.value,
  frequency: heldFrequency.value,
  isClean: isHeldClean.value,
  clarity: props.clarity,
}))
const shownNoteInfo = computed(() => shownReading.value.noteInfo)
const shownFrequency = computed(() => shownReading.value.frequency)
const isShownClean = computed(() => shownReading.value.isClean)
const shownClarity = computed(() => shownReading.value.clarity)

const formattedReferenceA4 = computed(() =>
  formatReferencePitch(referenceA4.value, locale.value),
)

const noteColor = computed(() =>
  shownNoteInfo.value && isShownClean.value
    ? directionalTextColor(shownNoteInfo.value.cents, isDark.value)
    : null,
)

type UkuleleString = { note: NoteName; octave: number }
type UkuleleTuning = 'highG' | 'lowG'

/*
 * Standard ukulele GCEA tuning. Only the G string differs between tunings:
 * highG = G4 (392 Hz) — standard soprano/concert tuning (re-entrant)
 * lowG  = G3 (196 Hz) — linear tuning, extends the low range
 */
const TUNING_STRINGS: Record<
  UkuleleTuning,
  { left: UkuleleString[]; right: UkuleleString[] }
> = {
  highG: {
    left: [
      { note: 'C', octave: 4 }, // string 3
      { note: 'G', octave: 4 }, // string 4 — G4 (re-entrant high G)
    ],
    right: [
      { note: 'E', octave: 4 }, // string 2
      { note: 'A', octave: 4 }, // string 1
    ],
  },
  lowG: {
    left: [
      { note: 'C', octave: 4 }, // string 3
      { note: 'G', octave: 3 }, // string 4 — G3 (linear low G)
    ],
    right: [
      { note: 'E', octave: 4 }, // string 2
      { note: 'A', octave: 4 }, // string 1
    ],
  },
}

const selectedTuning = ref<UkuleleTuning>('highG')

const leftStrings = computed(() => TUNING_STRINGS[selectedTuning.value].left)
const rightStrings = computed(() => TUNING_STRINGS[selectedTuning.value].right)

const tuningOptions = [
  { label: 'High G', value: 'highG' as UkuleleTuning },
  { label: 'Low G', value: 'lowG' as UkuleleTuning },
]

const { playBellFeedback } = useTonePlayer()
const {
  play: playUkuleleSample,
  stop: stopUkuleleSample,
  isPlaying,
} = useUkuleleSampler({ referenceA4 })

const sortedTuningStrings = computed(() => {
  const all = [...leftStrings.value, ...rightStrings.value]
  return all.sort(
    (a, b) =>
      noteToFrequency(a.note, a.octave) - noteToFrequency(b.note, b.octave),
  )
})

const isPlayingSequence = ref(false)
const sequenceActiveString = ref<string | null>(null)
let sequenceTimers: ReturnType<typeof setTimeout>[] = []

function stopSequence() {
  for (const timer of sequenceTimers) clearTimeout(timer)
  sequenceTimers = []
  isPlayingSequence.value = false
  sequenceActiveString.value = null
  stopUkuleleSample()
}

function playTuningSequence() {
  stopSequence()
  isPlayingSequence.value = true
  const steps = sortedTuningStrings.value
  steps.forEach((s, i) => {
    const timer = setTimeout(() => {
      sequenceActiveString.value = `${s.note}${s.octave}`
      playUkuleleSample(s.note, s.octave)
      if (i === steps.length - 1) {
        // let the last string ring before resetting the button state
        const endTimer = setTimeout(
          () => {
            isPlayingSequence.value = false
            sequenceActiveString.value = null
            stopUkuleleSample()
          },
          PREVIEW_INTERVAL_MS * 6, // ms — instrument decay before the button resets
        )
        sequenceTimers.push(endTimer)
      }
    }, i * PREVIEW_INTERVAL_MS)
    sequenceTimers.push(timer)
  })
}

function toggleTuningPreview() {
  if (isPlayingSequence.value) {
    stopSequence()
  } else {
    playTuningSequence()
  }
}

const activeString = ref<string | null>(null)
const BELL_DURATION_S = 0.5 // bell is held this long before its release tail

const {
  confirmedInTuneString,
  muteAfterTap,
  reset: resetInTuneBell,
} = useInTuneBell({
  strings: () => [...leftStrings.value, ...rightStrings.value],
  noteInfo: heldNoteInfo,
  isClean: isHeldClean,
  isListening: () => props.isListening,
  onBell: (string) => {
    holdBellReading((BELL_DURATION_S + TONE_MODE_RELEASE_S.bell) * 1000)
    playBellFeedback(
      noteToFrequency(string.note, string.octave, referenceA4.value),
      BELL_DURATION_S,
    )
  },
})

function playUkuleleString(note: NoteName, octave: number) {
  activeString.value = `${note}${octave}`
  muteAfterTap()
  playUkuleleSample(note, octave)
}

watch(isPlaying, (playing) => {
  if (!playing) activeString.value = null
})

/*
 * The string an off pitch is closest to, so the user sees which peg to turn and
 * which way even when far from any string (D4 → C4, two semitones sharp).
 * Within TUNER_IN_TUNE_CENTS the debounced green ring takes over instead.
 */
const guidedString = computed(() => {
  const noteInfo = shownNoteInfo.value
  if (!props.isListening || !isShownClean.value || !noteInfo) return null

  const nearest = findNearestString(
    [...leftStrings.value, ...rightStrings.value],
    noteInfo.frequency,
    referenceA4.value,
  )

  return nearest && Math.abs(nearest.cents) > TUNER_IN_TUNE_CENTS
    ? nearest
    : null
})

function isGuidedString(s: UkuleleString): boolean {
  return (
    guidedString.value?.string.note === s.note &&
    guidedString.value?.string.octave === s.octave
  )
}

/* Within CLEAN_CENTS but not yet TUNER_IN_TUNE_CENTS: close enough to play,
 * one more small turn for perfect. Pale-green ring, no bell. */
const isGuidedStringAlmost = computed(
  () =>
    guidedString.value != null &&
    Math.abs(guidedString.value.cents) <= CLEAN_CENTS,
)

const guidedStringRingColor = computed(() => {
  if (!guidedString.value) return undefined

  return isGuidedStringAlmost.value
    ? PITCH_CLEAN_COLOR
    : directionalCleanColor(guidedString.value.cents, isDark.value)
})

const guidedStringTextColor = computed(() =>
  guidedString.value
    ? directionalTextColor(guidedString.value.cents, isDark.value)
    : undefined,
)

onUnmounted(() => {
  stopSequence()
})

watch(selectedTuning, () => {
  stopSequence()
  releaseBellReading()
  resetInTuneBell()
})

watch(
  () => props.isListening,
  (listening) => {
    if (listening) stopSequence()
    else releaseBellReading()
  },
)
</script>

<template>
  <div class="flex flex-1 flex-col items-center gap-4 pb-8">
    <!-- pb-8: breathing room under the cents bar; the bar's flex row gives it up, not the page height -->
    <!-- flex-wrap: on the narrowest phones the reference pitch chip drops to its own line -->
    <div class="flex flex-wrap items-center justify-center gap-2">
      <label class="text-sm text-(--p-text-muted-color)">
        {{ t('tuner.tuning') }}
      </label>
      <PrimeSelect
        v-model="selectedTuning"
        :options="tuningOptions"
        optionLabel="label"
        optionValue="value"
        size="small"
        scrollHeight="370px"
        class="min-w-31.5"
      />
      <PrimeButton
        v-if="!isListening"
        severity="secondary"
        size="small"
        rounded
        :class="{ 'string-playing': isPlayingSequence }"
        :aria-label="t('generic.listen')"
        :title="t('generic.listen')"
        @click="toggleTuningPreview"
      >
        <!-- -my-1: the 20px glyph overhangs the padding, keeping the 35px row -->
        <template #icon><NoteIcon class="-my-1 size-5" /></template>
      </PrimeButton>
      <TunerReferencePitch
        v-model="referenceA4"
        :noteInfo="noteInfo"
        :isClean="isClean"
        :isListening="isListening"
        :start="start"
      />
    </div>

    <div>
      <PrimeButton
        v-if="!isListening"
        severity="success"
        size="small"
        rounded
        class="min-w-20"
        @click="start"
      >
        {{ t('generic.start') }}
      </PrimeButton>
      <PrimeButton
        v-else
        severity="danger"
        size="small"
        rounded
        class="min-w-20"
        @click="stop"
      >
        {{ t('generic.stop') }}
      </PrimeButton>
    </div>

    <!-- Instrument tuner -->
    <div class="flex items-stretch">
      <div
        class="instruments-string-buttons instrument-string-buttons-left relative flex flex-col"
      >
        <PrimeButton
          v-for="s in leftStrings"
          :key="`${s.note}${s.octave}`"
          severity="secondary"
          size="small"
          rounded
          :class="{
            'string-highlighted':
              confirmedInTuneString?.note === s.note &&
              confirmedInTuneString?.octave === s.octave,
            'string-playing':
              activeString === `${s.note}${s.octave}` ||
              sequenceActiveString === `${s.note}${s.octave}`,
            'string-near': isGuidedString(s),
            'string-almost': isGuidedString(s) && isGuidedStringAlmost,
          }"
          :style="
            isGuidedString(s)
              ? { '--string-near-color': guidedStringRingColor }
              : undefined
          "
          @click="playUkuleleString(s.note, s.octave)"
          ><NoteWithOctave :note="s.note" :octave="s.octave" />
          <span
            v-if="guidedString && isGuidedString(s)"
            class="string-near-badge"
            :style="{ color: guidedStringTextColor }"
            data-testid="nearest-string-badge"
            >{{ nearestStringBadge(guidedString.cents) }}</span
          >
        </PrimeButton>
      </div>
      <!--
        Head shrinks with the viewport so the cents bar fits above the fold under Safari's bars.
        12rem floor: string buttons are 2.625rem and sit ~24% of the head height apart, so below
        12rem they overlap. 30svh = height with the browser bars shown, so it never jumps on scroll.
      -->
      <div class="h-[clamp(12rem,30svh,16rem)] w-auto">
        <img
          src="@/assets/images/ukulele-head.png"
          alt=""
          class="h-7/8 w-auto"
          :class="{
            'instrument-is-dark': isDark,
            'instrument-is-light': !isDark,
          }"
        />
      </div>

      <div
        class="instruments-string-buttons instruments-string-buttons-right relative flex flex-col"
      >
        <PrimeButton
          v-for="s in rightStrings"
          :key="`${s.note}${s.octave}`"
          severity="secondary"
          size="small"
          rounded
          :class="{
            'string-highlighted':
              confirmedInTuneString?.note === s.note &&
              confirmedInTuneString?.octave === s.octave,
            'string-playing':
              activeString === `${s.note}${s.octave}` ||
              sequenceActiveString === `${s.note}${s.octave}`,
            'string-near': isGuidedString(s),
            'string-almost': isGuidedString(s) && isGuidedStringAlmost,
          }"
          :style="
            isGuidedString(s)
              ? { '--string-near-color': guidedStringRingColor }
              : undefined
          "
          @click="playUkuleleString(s.note, s.octave)"
          ><NoteWithOctave :note="s.note" :octave="s.octave" />
          <span
            v-if="guidedString && isGuidedString(s)"
            class="string-near-badge"
            :style="{ color: guidedStringTextColor }"
            data-testid="nearest-string-badge"
            >{{ nearestStringBadge(guidedString.cents) }}</span
          >
        </PrimeButton>
      </div>
    </div>

    <p v-if="error && !isListening" class="text-sm text-(--app-red-text)">
      {{ error }}
    </p>

    <!-- max-h-70 = bar track cap (max-h-60) + Sharp/Flat labels; keeps the row snug under the instrument -->
    <div
      v-if="isListening"
      class="flex max-h-70 w-full flex-1 items-center justify-center gap-4"
    >
      <TunerCentsDeviationBar
        :cents="shownNoteInfo && isShownClean ? shownNoteInfo.cents : null"
        :threshold="CLEAN_CENTS"
        :maxRange="100"
        :isVisible="true"
        :highLabel="t('pitchDetector.sharp')"
        :lowLabel="t('pitchDetector.flat')"
        class="self-stretch"
      />

      <div
        class="flex min-w-38 flex-col items-start justify-center max-xs:min-w-32"
      >
        <div
          v-if="shownNoteInfo && isShownClean"
          class="transition-colors duration-150"
          :style="{ color: noteColor ?? undefined }"
        >
          <span
            class="text-7xl font-bold tracking-tight max-xs:text-6xl md:text-8xl"
          >
            {{ toAccidentalGlyph(shownNoteInfo.note) }}
          </span>
          <span class="mt-2 inline-block align-top text-4xl font-light">
            {{ shownNoteInfo.octave }}
          </span>
        </div>
        <div v-else class="text-(--p-text-muted-color)">
          <p class="text-sm"><ListeningLabel /></p>
        </div>

        <div
          v-if="shownNoteInfo && isShownClean"
          class="mt-1 flex items-center text-xs"
        >
          <CentsLabel :cents="shownNoteInfo.cents" />
        </div>

        <div
          v-if="guidedString && nearestStringSemitones(guidedString.cents) > 0"
          class="mt-1 text-xs tabular-nums"
          :style="{ color: guidedStringTextColor }"
          data-testid="nearest-string-target"
        >
          →
          <NoteWithOctave
            :note="guidedString.string.note"
            :octave="guidedString.string.octave"
          />
          ·
          {{
            t(
              guidedString.cents > 0
                ? 'tuner.nearestString.tooHigh'
                : 'tuner.nearestString.tooLow',
              nearestStringSemitones(guidedString.cents),
            )
          }}
        </div>

        <div
          v-if="referenceA4 !== A4_FREQUENCY"
          class="mt-1 text-xs text-(--app-orange-text) tabular-nums"
          data-testid="reference-pitch-readout"
        >
          {{ t('tuner.referencePitch.readout', { hz: formattedReferenceA4 }) }}
        </div>
      </div>

      <div
        class="grid grid-cols-[auto_auto] items-center gap-x-1 text-(--p-text-muted-color) tabular-nums"
      >
        <span class="min-w-12 text-end tabular-nums">{{
          shownFrequency != null ? Math.round(shownFrequency) : '-'
        }}</span>
        <span class="text-(--p-surface-500)">{{ t('generic.hz') }}</span>

        <span class="text-end tabular-nums"
          >{{ Math.round(shownClarity * 100) }}%</span
        >
        <span class="text-(--p-surface-500)">{{
          t('pitchDetector.clarity')
        }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.instruments-string-buttons {
  width: 1px;

  > * {
    position: absolute;
    aspect-ratio: 1;
    width: 2.625rem;
  }

  > *:nth-child(1) {
    top: 14%;
  }

  > *:nth-child(2) {
    top: 38%;
  }
}

.instrument-string-buttons-left {
  > * {
    right: 4px;
  }
}

.instruments-string-buttons-right {
  > * {
    left: 4px;
  }
}

/* PrimeVue buttons clip their content; ripple is off, so let the badge overhang */
.instruments-string-buttons > * {
  overflow: visible;
}

/* Declared before the green and blue rings so those win when they apply */
.string-near {
  box-shadow:
    0 0 0 3px var(--string-near-color),
    0 0 12px 4px var(--string-near-color);
  transition: box-shadow 0.15s ease;
}

/* No glow: the almost tier must not read as the solid green in-tune ring */
.string-almost {
  box-shadow: 0 0 0 3px var(--string-near-color);
}

.string-near-badge {
  position: absolute;
  inset-block-start: -0.5rem;
  padding-inline: 0.25rem;
  border-radius: 9999px;
  background: var(--p-content-background);
  box-shadow: 0 0 0 1px var(--string-near-color);
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1rem;
  font-variant-numeric: tabular-nums;
}

/* Badge sits on the outer corner, away from the headstock */
.instrument-string-buttons-left .string-near-badge {
  inset-inline-start: -0.75rem;
}

.instruments-string-buttons-right .string-near-badge {
  inset-inline-end: -0.75rem;
}

.string-highlighted {
  box-shadow:
    0 0 0 3px var(--pitch-clean),
    0 0 12px 4px var(--pitch-clean);
  transition: box-shadow 0.15s ease;
}

.string-playing {
  box-shadow:
    0 0 0 3px var(--p-blue-400),
    0 0 12px 4px var(--p-blue-500);
  transition: box-shadow 0.15s ease;
}

.instrument-is-light {
  filter: invert(0.2); /* shifts pure black → dark grey (~rgb 51,51,51) */
}

.instrument-is-dark {
  filter: invert(1) brightness(0.4);
}
</style>
