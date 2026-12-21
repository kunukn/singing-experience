<script setup lang="ts">
import { G2_MIDI, midiToNoteLabel } from '@/utils/noteUtils'
import GraceKellySingDisplay from './GraceKellySingDisplay.vue'
import { DEFAULT_BPM } from './graceKellyConstants'
import { VOZ_MELODIES } from './graceKellyMelodies'
import { useGraceKelly } from './useGraceKelly'

/*
 * The "Sing live" tab with a simulated singer instead of the microphone. The
 * singer follows the melody note by note, so a whole run can be played through
 * without singing: the pitch line, the notes turning green, the score, the
 * result panel and the confetti. The other tabs only play sound, so they need
 * no debug page.
 */

const vozIndex = ref(VOZ_MELODIES.length - 1)
const startToneMidi = ref(G2_MIDI)
const bpm = ref(DEFAULT_BPM)
/* Off by default here: a debug run is usually watched, not sung along to */
const isMetronomeEnabled = ref(false)
const isMelodyGuideEnabled = ref(false)
const isBarHighlightEnabled = ref(true)
const areToneLabelsShown = ref(false)

const singGame = useGraceKelly({
  silent: () => !isMelodyGuideEnabled.value,
  metronomeEnabled: isMetronomeEnabled,
})
const singPreviewGame = useGraceKelly({ metronomeEnabled: isMetronomeEnabled })

/* Share of the notes the simulated singer gets right */
const hitPercent = ref(100)

/* A missed note is sung a whole tone (200¢) off: far outside the ±50¢ the
 * score allows, close enough to look like a real slip on the pitch line */
const MISS_SEMITONES = 2

/* Spreads the misses evenly through the song instead of bunching them at the
 * start: the golden ratio's fractional steps never repeat a pattern */
const GOLDEN_RATIO_FRACTION = 0.6180339887

function isNoteHit(noteIndex: number) {
  return (noteIndex * GOLDEN_RATIO_FRACTION) % 1 < hitPercent.value / 100
}

/* What the singer sings right now: the active note, or a slip off it */
const sungMidi = computed(() => {
  const noteIndex = singGame.activeNoteIndex.value
  if (noteIndex === null) return null

  const note = VOZ_MELODIES[vozIndex.value].notes[noteIndex]
  if (!note) return null

  const targetMidi = startToneMidi.value + note.midiOffset

  return isNoteHit(noteIndex) ? targetMidi : targetMidi + MISS_SEMITONES
})

/* Silent between runs; a held note reads as clean, like a steady voice */
const CLEAN_CLARITY = 0.95

const detection = useSimulatedPitchDetection({
  note: computed(() => midiToNoteLabel(sungMidi.value ?? 0).note),
  octave: computed(() => midiToNoteLabel(sungMidi.value ?? 0).octave),
  cents: ref(0),
  clarity: computed(() => (sungMidi.value === null ? 0 : CLEAN_CLARITY)),
  /* ±5¢ of wobble, well inside the ±20¢ that turns the pitch line green */
  jitter: ref(5),
})
</script>

<template>
  <div class="mx-auto flex w-full max-w-400 flex-col gap-4 pb-4">
    <div
      class="flex flex-col gap-1 rounded-lg bg-(--p-content-background) p-4"
      data-testid="simulated-singer"
    >
      <label
        for="grace-kelly-hit-percent"
        class="text-sm font-medium"
        data-testid="hit-percent-label"
      >
        Simulated singer: {{ hitPercent }}% of notes right
      </label>
      <input
        id="grace-kelly-hit-percent"
        v-model.number="hitPercent"
        type="range"
        min="0"
        max="100"
        step="5"
        class="w-full max-w-md"
      />
      <p class="text-xs text-(--p-text-muted-color)">
        The singer follows the melody and sings a missed note a whole tone high.
        Press Sing to play a run through.
      </p>
    </div>

    <GraceKellySingDisplay
      isActive
      :game="singGame"
      :previewGame="singPreviewGame"
      :detection="detection"
      v-model:vozIndex="vozIndex"
      v-model:startToneMidi="startToneMidi"
      v-model:bpm="bpm"
      v-model:isMetronomeEnabled="isMetronomeEnabled"
      v-model:isMelodyGuideEnabled="isMelodyGuideEnabled"
      v-model:isBarHighlightEnabled="isBarHighlightEnabled"
      v-model:areToneLabelsShown="areToneLabelsShown"
    />
  </div>
</template>
