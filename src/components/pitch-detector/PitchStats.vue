<script setup lang="ts">
type Props = {
  frequency: number | null
  clarity: number
  isListening: boolean
  /* Duet fits two readouts where one used to sit, so the units collapse onto
   * the numbers and "Clarity" drops away — the % sign already says it. */
  isCompact?: boolean
}

const props = withDefaults(defineProps<Props>(), { isCompact: false })

const { t } = useI18n()

/* Clarity is measured for every frame, room noise included, so with nobody
 * singing it wandered (61%, 58%, 64% …) beside a "- Hz". It blanks with the
 * Hz: frequency is null exactly when there is no clean pitch. */
const clarityLabel = computed(() =>
  props.frequency != null ? `${Math.round(props.clarity * 100)}` : '-',
)
</script>

<template>
  <!-- Fixed width, right-aligned: the reading swings between "-" and four
       digits, and a block that resizes with it would shove the note beside it
       back and forth. The widest case ("1500 Hz", the detector's ceiling)
       measures 64 px, so 68 leaves a little slack for wider digit glyphs. -->
  <div
    v-if="isCompact"
    v-show="isListening"
    class="flex w-17 flex-col items-end whitespace-nowrap text-(--p-text-muted-color) tabular-nums"
  >
    <span>
      {{ frequency != null ? Math.round(frequency) : '-' }}
      <span class="text-(--p-surface-500)">{{ t('generic.hz') }}</span>
    </span>
    <span>{{ clarityLabel }}%</span>
  </div>

  <!-- Baseline, not centre: a long label breaks at its soft hyphen on a phone
       (Greenlandic "Paatsin-naaneq"), and the number belongs beside its first
       line, not floating between the two. The label alone is leading-tight so
       its two halves read as one word; one-line rows keep their height from
       the number beside it. Not leading-none: Devanagari and Bengali marks
       would touch the next line. -->
  <div
    v-else
    v-show="isListening"
    class="grid grid-cols-[auto_auto] items-baseline gap-x-1 text-(--p-text-muted-color) tabular-nums"
  >
    <span class="min-w-12 text-end tabular-nums">{{
      frequency != null ? Math.round(frequency) : '-'
    }}</span>
    <span class="text-(--p-surface-500)">{{ t('generic.hz') }}</span>

    <span class="text-end tabular-nums">{{ clarityLabel }}%</span>
    <span class="leading-tight text-(--p-surface-500)">{{
      t('pitchDetector.clarity')
    }}</span>
  </div>
</template>
