<script setup lang="ts">
import type { VoiceTier } from '@/utils/noteUtils'

defineProps<{ tier: VoiceTier }>()
</script>

<template>
  <!--
    Two voices on a pitch axis: high voices on top, low voices below. Each
    tier fills its own circle; "comfortable for all" fills the overlap,
    the notes both can sing. One shape for the middle tier instead of two
    people, and no guessing who looks like what. Decorative: the heading
    names the tier. Sized by class, like FocusLevelIcon.
  -->
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    aria-hidden="true"
    class="voice-tier-icon shrink-0"
    :data-tier="tier"
  >
    <!-- Both voices tinted, so the pair reads as two circles even small -->
    <circle cx="12" cy="8" r="7" class="tint" />
    <circle cx="12" cy="16" r="7" class="tint" />
    <circle v-if="tier === 'high'" cx="12" cy="8" r="7" class="fill" />
    <circle v-if="tier === 'low'" cx="12" cy="16" r="7" class="fill" />
    <!-- The lens where the circles meet, at y 12, x 12 ± √(7² − 4²) -->
    <path
      v-if="tier === 'mid'"
      d="M6.26 12A7 7 0 0 1 17.74 12A7 7 0 0 1 6.26 12Z"
      class="fill"
    />
    <circle cx="12" cy="8" r="7" />
    <circle cx="12" cy="16" r="7" />
  </svg>
</template>

<style scoped>
.tint {
  fill: color-mix(in oklab, currentColor 20%, transparent);
  stroke: none;
}

.fill {
  fill: currentColor;
  stroke: none;
}
</style>
