<script setup lang="ts">
import { isPlaybackQuietWhileMicOpen } from '@/utils/microphoneStream'
import { frequencyToMidi, midiToNoteLabel } from '@/utils/noteUtils'
import {
  toneLabelModeToFlags,
  type ToneLabelMode,
} from '@/composables/toneLabelMode'
import { useStableSungLabel } from '@/components/grace-kelly/useStableSungLabel'
import NotesSettingsRow from './NotesSettingsRow.vue'
import NotesSheet from './NotesSheet.vue'
import { filterAccidentals, NOTE_SCALES } from './notesScales'
import type { NotesPlaybackResult } from './useNotesPlayback'

type Props = {
  game: NotesPlaybackResult
  /* True only while the "Listen" tab is active. PrimeTabs keeps every panel
   * mounted, so the idle preview mic is gated on this to avoid competing with
   * the "Sing live" tab's mic on a hidden tab. */
  isActive: boolean
}

const props = defineProps<Props>()

const clefIndex = defineModel<number>('clefIndex', { required: true })
const bpm = defineModel<number>('bpm', { required: true })
const toneLabelMode = defineModel<ToneLabelMode>('toneLabelMode', {
  required: true,
})
const includeAccidentals = defineModel<boolean>('includeAccidentals', {
  required: true,
})

const { t } = useI18n()

const toneLabelModeOptions = useToneLabelModeOptions()

/* Decompose the 3-way mode into the sheet's two boolean display flags. */
const labelFlags = computed(() => toneLabelModeToFlags(toneLabelMode.value))
const showOctave = computed(() => labelFlags.value.showOctave)

/* Naturals only unless the "Sharps & flats" toggle includes the accidental
 * notes. Drives both the sheet and what `start()` plays. */
const scale = computed(() => {
  const base = NOTE_SCALES[clefIndex.value]
  return {
    ...base,
    midis: filterAccidentals(base.midis, includeAccidentals.value),
  }
})

const {
  isPlaying,
  isPaused,
  isDone,
  activeNoteIndex,
  start,
  pause,
  resume,
  stop,
} = props.game

/* True while a sequence is playing or paused — the selects stay locked for both
 * so the running timeline can't be changed underneath it. */
const isRunning = computed(() => isPlaying.value || isPaused.value)

const { isPreviewEnabled } = useSettings()

/* "See your voice" idle preview — listens only while this tab is active, so it
 * never competes with the "Sing live" tab's mic on the (still-mounted) hidden
 * panel. The mic stays open while the timeline plays and is only not drawn
 * from (see sungMidi): closing it stalls the sound a second into the sequence
 * (docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md). iOS still
 * closes it, or the notes would play at call level. */
const {
  previewMidi,
  rawFrequency: previewFrequency,
  micPermission,
} = useIdlePreview({
  isGameActive: computed(
    () => (isRunning.value && isPlaybackQuietWhileMicOpen()) || !props.isActive,
  ),
  isEnabled: isPreviewEnabled,
})

/* Continuous MIDI of the previewed pitch (raw, not rounded), for the pitch line's
 * vertical position; null when no clean pitch is detected, and while the
 * timeline runs — the mic then hears the notes being played. */
const sungMidi = computed(() => {
  if (isRunning.value) return null
  if (previewMidi.value === null || previewFrequency.value === null) return null

  return frequencyToMidi(previewFrequency.value)
})

const { stableSungLabel, stableSungCents } = useStableSungLabel({
  sungMidi,
  showOctave,
})

/* Clicking a note plays it — skipped while the timeline runs so it can't clash
 * with the scheduled sequence. */
const playNote = useNoteClickTone(isRunning)

/* Sounding pitch of the note currently highlighted during playback. */
const currentToneLabel = computed(() => {
  if (activeNoteIndex.value === null) return null

  const midi = scale.value.midis[activeNoteIndex.value]
  if (midi === undefined) return null

  return midiToNoteLabel(midi, { showOctave: showOctave.value }).label
})
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4 pb-4"
    data-testid="notes-listen-display"
  >
    <NotesSettingsRow
      v-model:clefIndex="clefIndex"
      v-model:bpm="bpm"
      :isRunning="isRunning"
    />

    <div class="flex min-w-50 items-center gap-2">
      <PrimeButton
        v-if="isRunning"
        severity="danger"
        size="small"
        rounded
        class="min-w-20"
        @click="stop"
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
        @click="start(scale.midis, bpm)"
      >
        {{ t('generic.start') }}
      </PrimeButton>

      <PreviewToggle
        v-model="isPreviewEnabled"
        :disabled="micPermission === 'denied' || isRunning"
      />

      <div class="flex items-center gap-2">
        <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
          t('generic.toneLabels')
        }}</label>
        <PrimeSelectButton
          v-model="toneLabelMode"
          :options="toneLabelModeOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          size="small"
          :aria-label="t('generic.toneLabels')"
        />
      </div>

      <ToggleIconButton
        v-model="includeAccidentals"
        iconOn="pi pi-hashtag"
        iconOff="pi pi-hashtag"
        :label="t('notes.accidentals')"
        :disabled="isRunning"
      />
    </div>

    <div class="w-full max-w-full">
      <NotesSheet
        :midis="scale.midis"
        :clef="scale.clef"
        :bpm="bpm"
        :activeNoteIndex="activeNoteIndex"
        :isDone="isDone"
        :currentToneLabel="currentToneLabel"
        :sungMidi="sungMidi"
        :sungToneLabel="stableSungLabel"
        :sungToneCents="stableSungCents"
        :showToneLabels="labelFlags.showLabels"
        :showNoteNumbers="labelFlags.showOctave"
        @noteClick="playNote"
      />
    </div>
  </div>
</template>
