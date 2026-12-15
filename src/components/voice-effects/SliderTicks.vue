<script setup lang="ts">
/*
 * A tick at every stop of a stepped slider, so it reads as discrete rather
 * than smooth. Placed before the slider in a `relative` wrapper: each tick
 * sits at the same percentage PrimeVue gives the handle, and the track paints
 * over its middle, so only stubs show above and below. The tick at 0 is
 * taller: there the sound is as sung.
 */
type Props = {
  min: number
  max: number
  step: number
}

const props = defineProps<Props>()

const ticks = computed(() => {
  const count = Math.round((props.max - props.min) / props.step) + 1

  return Array.from({ length: count }, (_, index) => {
    const value = props.min + index * props.step

    return {
      value,
      percent: (index / (count - 1)) * 100,
      isZero: value === 0,
    }
  })
})
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
    aria-hidden="true"
  >
    <span
      v-for="tick in ticks"
      :key="tick.value"
      class="absolute top-1/2 w-px -translate-1/2 bg-(--p-surface-300) dark:bg-(--p-surface-600)"
      :class="tick.isZero ? 'h-4' : 'h-2.5'"
      :style="{ insetInlineStart: `${tick.percent}%` }"
      data-testid="slider-tick"
      :data-zero="tick.isZero"
    />
  </div>
</template>
