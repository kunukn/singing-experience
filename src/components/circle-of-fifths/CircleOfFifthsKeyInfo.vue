<script setup lang="ts">
import { CIRCLE_KEYS } from './circleOfFifths'

/* Roman numerals of the I – IV – V – I cadence, in play order */
const CADENCE_NUMERALS = ['I', 'IV', 'V', 'I'] as const

const { keyIndex, chordIndex = -1 } = defineProps<{
  keyIndex: number | null
  chordIndex?: number
}>()

const { t } = useI18n()

const key = computed(() =>
  keyIndex === null ? null : (CIRCLE_KEYS[keyIndex] ?? null),
)

const signatureLabel = computed(() => {
  if (!key.value?.accidentalType) return t('circleOfFifths.noAccidentals')

  const notes = key.value.signatureNotes.join(' ')

  return key.value.accidentalType === 'sharp'
    ? t('circleOfFifths.signatureSharps', { notes })
    : t('circleOfFifths.signatureFlats', { notes })
})
</script>

<template>
  <p
    v-if="!key"
    class="flex items-center gap-[1cqi] text-[4.4cqi] font-semibold text-(--app-green-text)"
    data-testid="circle-tap-cta"
  >
    <PointingHandIcon class="cta-hand size-[1.2em]" />
    {{ t('circleOfFifths.tapAKey') }}
  </p>
  <div
    v-else
    class="flex flex-col items-center gap-[0.6cqi] leading-tight"
    data-testid="circle-key-info"
  >
    <span class="text-[7cqi] font-bold">
      {{ key.label }}
      <span
        v-if="chordIndex >= 0"
        class="text-[4cqi] text-(--app-green-text)"
        >{{ CADENCE_NUMERALS[chordIndex] }}</span
      >
    </span>
    <!-- 30cqi keeps the 5–6 note signatures off the round edge of the 36cqi hub -->
    <span
      class="max-w-[30cqi] text-[3.2cqi] text-balance text-(--p-text-muted-color)"
      >{{ signatureLabel }}</span
    >
    <span class="text-[3.2cqi] text-(--app-purple-text)">{{
      t('circleOfFifths.relativeMinor', { key: key.minorLabel })
    }}</span>
  </div>
</template>

<style scoped>
/* A gentle tap-tap: small enough to read as a hint, not an alarm */
.cta-hand {
  animation: cta-hand-bob 1.6s ease-in-out infinite;
}

@keyframes cta-hand-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-15%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cta-hand {
    animation: none;
  }
}
</style>
