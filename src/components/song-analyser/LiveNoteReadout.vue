<script setup lang="ts">
import { midiToNoteLabel, type NoteInfo } from '@/utils/noteUtils'

const props = defineProps<{
  noteInfo: NoteInfo | null
}>()

const noteInfo = useSampledReadout(() => props.noteInfo)

const label = computed(() =>
  noteInfo.value ? midiToNoteLabel(noteInfo.value.midiNote).label : null,
)
const cents = computed(() => noteInfo.value?.cents ?? null)
</script>

<template>
  <!-- Fixed widths, sized for the widest note (D♯5) and reading (−50¢), so
    nothing shifts as the note changes or the singer takes a breath -->
  <div
    class="relative flex items-center justify-center gap-2 text-2xl font-semibold tabular-nums"
    data-testid="live-note"
  >
    <!-- Without a pitch the slot keeps its width and the dash covers the
      whole row, so it sits in the middle, not beside the hidden meter.
      The note starts at the slot's left edge, in Arabic too, so the letter
      holds still when a ♯ comes and goes (C3 → C♯3) -->
    <span
      class="w-[2em] text-start whitespace-nowrap"
      dir="ltr"
      data-testid="live-note-label"
      >{{ label
      }}<span
        v-if="label === null"
        class="absolute inset-0 flex items-center justify-center text-(--p-text-muted-color)"
        >–</span
      ></span
    >
    <CentsMeter :cents="cents" />
    <span class="min-w-[3.2em] text-start">
      <CentsLabel :cents="cents" data-testid="live-note-cents" />
    </span>
  </div>
</template>
