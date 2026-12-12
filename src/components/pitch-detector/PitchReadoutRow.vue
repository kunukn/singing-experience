<script setup lang="ts">
import PitchReadout from './PitchReadout.vue'
import { PITCH_LANE_IDS, type PitchLaneDetection } from './pitchLanes'

type Props = {
  /* One entry per singing voice: one 'low' lane alone, both lanes in duet */
  laneDetections: PitchLaneDetection[]
  isVisible: boolean
  /* Duet voices one above the other at full size, high voice on top, for a
   * screen with nothing else on it. Off: side by side, each a step smaller. */
  isStacked?: boolean
  /* A thin frame round each duet readout, so a side-by-side pair reads as two
   * voices rather than one long row of numbers. Ignored for a single voice. */
  isFramed?: boolean
  /* A single voice a step smaller too, for a screen too short for the full
   * size. A side-by-side duet is always compact. */
  isCompact?: boolean
  /* Cents bar height for a single voice, passed on to PitchReadout. A duet
   * keeps the default sizes. */
  singleBarHeight?: string
}

const props = withDefaults(defineProps<Props>(), {
  isStacked: false,
  isFramed: false,
  isCompact: false,
  singleBarHeight: undefined,
})

/* Both lanes in one sample, so a duet's two readouts change together */
const sampledLanes = useSampledReadout(() => props.laneDetections)

/* Duet shows two readouts, so each says whose voice it is */
const isDuet = computed(() => sampledLanes.value.length > 1)

/* Stacked reads high at the top (Vertical Ordering in design-rules.md) */
const orderedLanes = computed(() =>
  props.isStacked
    ? sampledLanes.value.toSorted(
        (a, b) =>
          PITCH_LANE_IDS.indexOf(b.laneId) - PITCH_LANE_IDS.indexOf(a.laneId),
      )
    : sampledLanes.value,
)
</script>

<template>
  <!-- A side-by-side duet is two equal columns, each readout hugging the
       middle, so the gap sits on the centre line whatever each readout's width -->
  <div
    class="w-full items-center"
    :class="
      isStacked
        ? 'flex flex-col gap-6'
        : isDuet
          ? 'grid grid-cols-[1fr_1fr] gap-2 *:first:justify-self-end *:last:justify-self-start sm:gap-4'
          : 'flex justify-center'
    "
  >
    <PitchReadout
      v-for="lane in orderedLanes"
      :key="lane.laneId"
      :noteInfo="lane.noteInfo"
      :isClean="lane.isClean"
      :frequency="lane.frequency"
      :clarity="lane.clarity"
      :isVisible="isVisible"
      :laneId="isDuet ? lane.laneId : undefined"
      :isCompact="isCompact || (isDuet && !isStacked)"
      :barHeight="isDuet ? undefined : singleBarHeight"
      :class="
        isFramed &&
        isDuet &&
        'rounded-lg border border-(--p-content-border-color) p-1 pe-2 sm:px-3 sm:[@media(min-height:600px)]:py-2'
      "
    />
  </div>
</template>
