<script setup lang="ts">
import { BEATS_PER_BAR } from './beat'

/* The beat to see while recording, for a singer without headphones */
defineProps<{ beat: number | null }>()
</script>

<template>
  <div
    class="flex items-center gap-1.5 max-xs:gap-1"
    aria-hidden="true"
    data-testid="track-beat"
    :data-beat="beat"
  >
    <!-- No transition: a dot that fades in looks late. Beat 1 is bigger. -->
    <span
      v-for="number in BEATS_PER_BAR"
      :key="number"
      class="rounded-full"
      :class="[
        number === 1 ? 'size-4' : 'size-3',
        number === beat
          ? 'bg-(--p-primary-color)'
          : 'bg-(--p-content-border-color)',
      ]"
    />
  </div>
</template>
