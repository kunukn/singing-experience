<script setup lang="ts">
/*
 * A tick at every stop of a stepped slider, so it reads as discrete rather
 * than smooth. Placed before the slider in a `relative` wrapper: each tick
 * sits at the same percentage PrimeVue gives the handle, and the track paints
 * over its middle, so only stubs show above and below. The tick at 0 is
 * taller: there the sound is as sung. A landmark is taller too, with its label
 * above the track, where nothing else sits; the handle's own readout already
 * names the value, so the labels are hidden from screen readers with the rest.
 * The current value rides in the same row, over the handle, so the eye that
 * follows the handle reads it there, above a finger on a phone; a landmark it
 * would touch fades out until the handle moves on.
 */
import { useElementSize } from '@vueuse/core'

type Landmark = {
  value: number
  label: string
}

type Props = {
  min: number
  max: number
  step: number
  landmarks?: readonly Landmark[]
  current?: Landmark
}

const props = withDefaults(defineProps<Props>(), {
  landmarks: () => [],
  current: undefined,
})

/* Centre to centre, room for a three-character label either side and a gap */
const LABEL_CLEARANCE_PX = 24

const row = useTemplateRef<HTMLElement>('row')
const { width: rowWidth } = useElementSize(row)

const percentOf = (value: number) =>
  ((value - props.min) / (props.max - props.min)) * 100

const ticks = computed(() => {
  const count = Math.round((props.max - props.min) / props.step) + 1
  const landmarkValues = new Set(props.landmarks.map(({ value }) => value))

  return Array.from({ length: count }, (_, index) => {
    const value = props.min + index * props.step

    return {
      value,
      percent: percentOf(value),
      isZero: value === 0,
      isLandmark: landmarkValues.has(value),
    }
  })
})

const currentPercent = computed(() =>
  props.current ? percentOf(props.current.value) : null,
)

const landmarkLabels = computed(() =>
  props.landmarks.map(({ value, label }) => {
    const percent = percentOf(value)
    const distancePx =
      currentPercent.value === null
        ? Infinity
        : (Math.abs(percent - currentPercent.value) / 100) * rowWidth.value

    return {
      value,
      label,
      percent,
      isCovered: distancePx < LABEL_CLEARANCE_PX,
    }
  }),
)
</script>

<template>
  <div
    ref="row"
    class="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
    aria-hidden="true"
  >
    <span
      v-for="tick in ticks"
      :key="tick.value"
      class="absolute top-1/2 w-px -translate-1/2"
      :class="[
        tick.isZero || tick.isLandmark ? 'h-4' : 'h-2.5',
        tick.isLandmark
          ? 'bg-(--p-surface-400) dark:bg-(--p-surface-500)'
          : 'bg-(--p-surface-300) dark:bg-(--p-surface-600)',
      ]"
      :style="{ insetInlineStart: `${tick.percent}%` }"
      data-testid="slider-tick"
      :data-zero="tick.isZero"
      :data-landmark="tick.isLandmark"
    />
    <span
      v-for="landmark in landmarkLabels"
      :key="landmark.value"
      class="absolute bottom-3 -translate-x-1/2 text-xs leading-none text-(--p-text-muted-color) tabular-nums transition-opacity rtl:translate-x-1/2"
      :class="{ 'opacity-0': landmark.isCovered }"
      :style="{ insetInlineStart: `${landmark.percent}%` }"
      data-testid="slider-landmark"
      :data-covered="landmark.isCovered"
    >
      {{ landmark.label }}
    </span>
    <!-- No transition on the position: it must keep up with the handle -->
    <span
      v-if="current"
      class="absolute bottom-3 -translate-x-1/2 text-xs leading-none font-semibold text-(--p-text-color) tabular-nums rtl:translate-x-1/2"
      :style="{ insetInlineStart: `${currentPercent}%` }"
      data-testid="slider-current"
    >
      {{ current.label }}
    </span>
  </div>
</template>
