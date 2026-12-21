<script setup lang="ts">
import type { NoteInfo } from '@/utils/noteUtils'
import NoteRushPitchHistoryChart from './NoteRushPitchHistoryChart.vue'
import type { GameTarget } from './useNoteRush'

type Props = {
  noteInfo: NoteInfo | null
  isClean: boolean
  isListening: boolean
  midiMin?: number
  midiMax?: number
  previewMidi?: number | null
  previewNoteLabel?: string | null
  previewFrequency?: number | null
  /* How loud the singer is, RMS 0–1 */
  voiceLevel?: number
  highlightedMidi?: number | null
  targets?: GameTarget[]
  hitToleranceCents: number
  simplifyChart?: boolean
  isReviewable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  midiMin: 36,
  midiMax: 96,
  previewMidi: null,
  previewNoteLabel: null,
  previewFrequency: null,
  voiceLevel: 0,
  highlightedMidi: null,
  targets: () => [],
  simplifyChart: false,
  isReviewable: false,
})

const emit = defineEmits<{
  tonePlayed: []
}>()

const chartRef = ref<InstanceType<typeof NoteRushPitchHistoryChart> | null>(
  null,
)

function getTargetViewportOrigin(id: number) {
  return chartRef.value?.getTargetViewportOrigin(id) ?? null
}

defineExpose({ getTargetViewportOrigin })
</script>

<template>
  <div class="flex w-full flex-1 flex-col gap-4">
    <NoteRushPitchHistoryChart
      ref="chartRef"
      :noteInfo="noteInfo"
      :isListening="isListening"
      :isClean="isClean"
      :midiMin="props.midiMin"
      :midiMax="props.midiMax"
      :previewMidi="props.previewMidi"
      :previewNoteLabel="props.previewNoteLabel"
      :previewFrequency="props.previewFrequency"
      :voiceLevel="props.voiceLevel"
      :highlightedMidi="props.highlightedMidi"
      :targets="props.targets"
      :hitToleranceCents="props.hitToleranceCents"
      :simplifyChart="props.simplifyChart"
      :isReviewable="props.isReviewable"
      @tonePlayed="emit('tonePlayed')"
    />
  </div>
</template>

<style scoped lang="css"></style>
