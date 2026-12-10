<script setup lang="ts">
type Props = {
  /* Sound waves beside the speaker: 1 for quiet, 2 for loud. 0 is silent and
   * draws a cross where the waves would be. */
  waves?: 0 | 1 | 2
}

const { waves = 2 } = defineProps<Props>()
</script>

<template>
  <!--
    A speaker, outlined on a 24×24 grid: a box (x 4–7.5) opening into a cone
    (to x 12), with one or two arcs for sound. The inner arc spans y 9.5–14.5,
    the outer y 6.5–17.5. With no waves a cross takes their place: as tall as
    the inner arc and ending at x 21, where the outer arc does. Not mirrored
    in RTL: speaker icons aren't, by convention. Decorative; sized by class.
  -->
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
  >
    <path d="M4 9H7.5L12 5V19L7.5 15H4Z" />
    <path v-if="waves === 0" d="M16 9.5L21 14.5M21 9.5L16 14.5" />
    <path v-else d="M15.5 9.5A3.5 3.5 0 0 1 15.5 14.5" />
    <path v-if="waves === 2" d="M18.5 6.5A7.5 7.5 0 0 1 18.5 17.5" />
  </svg>
</template>
