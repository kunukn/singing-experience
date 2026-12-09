<script setup lang="ts">
import type { FocusLevel } from './focusLevel'

/*
 * One line icon per focus level on a 24×24 grid, at the stroke weight of
 * PrimeIcons. The pictures follow the level names as a journey: a sprout, a
 * note, a thumbs up, a mic, a star, a gem. Each has its own colour, close to
 * the emoji it replaced, with a light fill of that colour in its closed
 * shapes. Decorative; the level name carries the meaning. Sized by class
 * (e.g. size-[1.15em] beside text), like NoteIcon and ToneModeIcon.
 */
defineProps<{ level: FocusLevel }>()
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="focus-level-icon shrink-0"
    :data-icon="level"
  >
    <!-- Sprout: a small low leaf, a larger high one, on a mound of soil -->
    <template v-if="level === 'warmingUp'">
      <path d="M12 20V12" />
      <path class="tint" d="M12 15.5c-3.5 0-6-2-6-5.5 3.5 0 6 2 6 5.5Z" />
      <path class="tint" d="M12 12c0-4.2 2.6-7 7-7 0 4.2-2.6 7-7 7Z" />
      <path d="M7 20.5c1.5-1 3.2-1.5 5-1.5s3.5.5 5 1.5" />
    </template>

    <!-- Eighth note: a tilted head, its stem and flag -->
    <template v-else-if="level === 'findingIt'">
      <ellipse
        class="tint"
        cx="9"
        cy="17.5"
        rx="3"
        ry="2.4"
        transform="rotate(-20 9 17.5)"
      />
      <path d="M11.8 16.5V4c1.2 2.6 5.2 3 5.2 7.2" />
    </template>

    <!-- Thumbs up: the cuff, then the hand -->
    <template v-else-if="level === 'niceAndClose'">
      <path class="tint" d="M7.5 11v9h-3a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" />
      <path
        class="tint"
        d="M7.5 11l3.6-6.3a1.8 1.8 0 0 1 3.2 1.4L13.6 10h5a2 2 0 0 1 2 2.3l-1.1 6.1a2 2 0 0 1-2 1.6H7.5Z"
      />
    </template>

    <!-- Microphone: capsule, cradle, stand -->
    <template v-else-if="level === 'stageReady'">
      <rect class="tint" x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21M9 21h6" />
    </template>

    <!-- Five-point star: outer radius 9, inner 4.2, centred on (12, 12.5) -->
    <path
      v-else-if="level === 'leadSinger'"
      class="tint"
      d="M12 3.5l2.47 5.6 6.09.62-4.57 4.08 1.3 5.98L12 16.7l-5.29 3.08 1.3-5.98-4.57-4.08 6.09-.62Z"
    />

    <!-- Cut gem: outline, girdle, facets -->
    <template v-else>
      <path class="tint" d="M7 4h10l4 5-9 11L3 9Z" />
      <path d="M3 9h18M9.5 4 8 9l4 11 4-11-1.5-5" />
    </template>
  </svg>
</template>

<style scoped>
/*
 * A colour per rung, so the ladder reads as a little rainbow: green sprout,
 * violet note, amber thumb, pink mic, gold star, sky gem. The stroke draws in
 * currentColor; closed shapes take a light fill of it. Dark mode uses a
 * lighter shade so the lines stay visible.
 */
.focus-level-icon {
  color: var(--focus-level-light);
}

.p-dark .focus-level-icon {
  color: var(--focus-level-dark);
}

.tint {
  fill: color-mix(in oklab, currentColor 25%, transparent);
}

[data-icon='warmingUp'] {
  --focus-level-light: var(--p-green-600);
  --focus-level-dark: var(--p-green-400);
}

[data-icon='findingIt'] {
  --focus-level-light: var(--p-violet-500);
  --focus-level-dark: var(--p-violet-400);
}

[data-icon='niceAndClose'] {
  --focus-level-light: var(--p-amber-500);
  --focus-level-dark: var(--p-amber-400);
}

[data-icon='stageReady'] {
  --focus-level-light: var(--p-pink-500);
  --focus-level-dark: var(--p-pink-400);
}

[data-icon='leadSinger'] {
  --focus-level-light: var(--p-yellow-500);
  --focus-level-dark: var(--p-yellow-400);
}

[data-icon='pitchPerfect'] {
  --focus-level-light: var(--p-sky-500);
  --focus-level-dark: var(--p-sky-400);
}
</style>
