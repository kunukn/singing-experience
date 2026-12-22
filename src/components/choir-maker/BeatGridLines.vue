<script setup lang="ts">
import { beatGrid } from './beat'

/* Beat and bar lines behind a track, to see whether it is in time */
type Props = {
  bpm: number
  timelineMs: number
}

const props = defineProps<Props>()

const toPath = (positions: number[]) =>
  positions.map((ms) => `M${ms} 0V1`).join('')
const paths = computed(() => {
  const { barsMs, beatsMs } = beatGrid(props.bpm, props.timelineMs)

  return { bars: toPath(barsMs), beats: toPath(beatsMs) }
})
</script>

<template>
  <!-- One unit wide for each ms. The strokes keep their width when stretched. -->
  <svg
    class="pointer-events-none absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
    :viewBox="`0 0 ${timelineMs} 1`"
    preserveAspectRatio="none"
    aria-hidden="true"
    data-testid="track-beat-grid"
  >
    <path
      :d="paths.beats"
      vector-effect="non-scaling-stroke"
      class="stroke-(--p-surface-200) dark:stroke-(--p-surface-700)"
    />
    <path
      :d="paths.bars"
      vector-effect="non-scaling-stroke"
      class="stroke-(--p-surface-400) dark:stroke-(--p-surface-500)"
    />
  </svg>
</template>
