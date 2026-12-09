<script setup lang="ts">
export type Instrument = 'guitar' | 'ukulele'

defineProps<{ instrument: Instrument }>()

/*
 * Silhouettes on a 24×24 grid: headstock, neck, then a body of two
 * overlapping circles (upper and lower bout). Drawn upright, shown tilted 45°
 * with the neck to the upper right, which fills the square better at text
 * size. Every outline runs clockwise so nonzero fill joins them; the sound
 * hole runs counter-clockwise to cut through. It sits below the upper bout so
 * only one layer covers it.
 *
 * Guitar: long neck, a deep waist (bouts r 3.6 and 5, 6 apart).
 * Ukulele: shorter neck, rounder body with a shallow waist (r 3.6 and 4.5,
 * 5 apart), so the pair still tells apart at text size.
 */
const PATHS: Record<Instrument, string> = {
  guitar:
    'M10.5 1H13.5V4.5H10.5Z' +
    'M11.25 4H12.75V9H11.25Z' +
    'M8.4 11.5A3.6 3.6 0 1 1 15.6 11.5A3.6 3.6 0 1 1 8.4 11.5Z' +
    'M7 17.5A5 5 0 1 1 17 17.5A5 5 0 1 1 7 17.5Z' +
    'M10.5 17A1.5 1.5 0 1 0 13.5 17A1.5 1.5 0 1 0 10.5 17Z',
  ukulele:
    'M10.5 4H13.5V7H10.5Z' +
    'M11.25 6.5H12.75V11H11.25Z' +
    'M8.4 13A3.6 3.6 0 1 1 15.6 13A3.6 3.6 0 1 1 8.4 13Z' +
    'M7.5 18A4.5 4.5 0 1 1 16.5 18A4.5 4.5 0 1 1 7.5 18Z' +
    'M10.7 18.1A1.3 1.3 0 1 0 13.3 18.1A1.3 1.3 0 1 0 10.7 18.1Z',
}
</script>

<template>
  <!-- Decorative: the label beside it names the instrument. Sized by class. -->
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    class="shrink-0"
    :data-instrument="instrument"
  >
    <path :d="PATHS[instrument]" transform="rotate(45 12 12)" />
  </svg>
</template>
