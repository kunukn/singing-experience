<script setup lang="ts">
/*
 * "Listening" with its dots counting up, 0 → 1 → 2 → 3, one step every 600 ms,
 * so an idle mic reads as working rather than stuck. CSS only: no timer to
 * clean up, and the browser pauses it in a background tab.
 *
 * The translations end in "..." or "…"; that ending is cut and drawn here
 * instead, so no locale changes. Dots not yet shown are transparent, not
 * removed, so the label keeps one width and the columns beside it stay put.
 * Reduced motion shows all three, still.
 */
const { t } = useI18n()

const word = computed(() => t('generic.listening').replace(/(\.{3}|…)$/u, ''))
</script>

<template>
  <span class="whitespace-nowrap">
    {{ word }}<span aria-hidden="true" class="listening-dot-1">.</span
    ><span aria-hidden="true" class="listening-dot-2">.</span
    ><span aria-hidden="true" class="listening-dot-3">.</span>
  </span>
</template>

<style scoped>
/* One cycle is four 600 ms steps, 0 → 1 → 2 → 3 dots: dot n shows from the
 * nth step to the end of the cycle */
.listening-dot-1 {
  animation: listening-dot-1 2.4s infinite step-end;
}

.listening-dot-2 {
  animation: listening-dot-2 2.4s infinite step-end;
}

.listening-dot-3 {
  animation: listening-dot-3 2.4s infinite step-end;
}

/* Here, not as a Tailwind motion-reduce utility: utilities sit in a cascade
 * layer, which this unlayered scoped rule would always beat */
@media (prefers-reduced-motion: reduce) {
  .listening-dot-1,
  .listening-dot-2,
  .listening-dot-3 {
    animation: none;
  }
}

@keyframes listening-dot-1 {
  0% {
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
}

@keyframes listening-dot-2 {
  0% {
    opacity: 0;
  }
  50% {
    opacity: 1;
  }
}

@keyframes listening-dot-3 {
  0% {
    opacity: 0;
  }
  75% {
    opacity: 1;
  }
}
</style>
