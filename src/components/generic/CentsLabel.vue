<script setup lang="ts">
const { cents, color } = defineProps<{
  /* null = no pitch; the label keeps its space so neighbours hold still */
  cents: number | null
  /* Overrides the preview colour, for a readout coloured by its own rule
   * (Do-Re-Mi's green inside the allowed range) */
  color?: string
}>()

const { locale } = useI18n()
const { textColorForCents } = usePitchPreviewColor()

const centsFormat = computed(
  () =>
    new Intl.NumberFormat(locale.value, {
      signDisplay: 'exceptZero',
      maximumFractionDigits: 0,
    }),
)

function formatCents(value: number): string {
  return `${centsFormat.value.format(value)}¢`
}

/* No pitch shows the placeholder invisibly, so the label keeps a real width */
const centsText = computed(() => (cents === null ? null : formatCents(cents)))

/*
 * The widest readings a pitch can give, ±50¢ from its nearest semitone, as CSS
 * strings for the hidden sizers. The label is never narrower than these, and
 * the reading sits at its end, so the ¢ and the last digit hold still while
 * the count of digits changes (+4¢ → +20¢). A wider value, such as distance
 * from a target note, just grows the label.
 *
 * The sizers are the label's ::before and ::after, hidden and in the reading's
 * grid cell, so they add width but no text for tests or screen readers.
 */
const sizerStyle = computed(() => ({
  '--cents-sizer-sharp': JSON.stringify(formatCents(50)),
  '--cents-sizer-flat': JSON.stringify(formatCents(-50)),
}))
</script>

<template>
  <span
    class="inline-grid whitespace-nowrap tabular-nums before:invisible before:content-(--cents-sizer-sharp) before:[grid-area:1/1] after:invisible after:content-(--cents-sizer-flat) after:[grid-area:1/1]"
    :class="{ invisible: centsText === null }"
    dir="ltr"
    :style="{
      ...sizerStyle,
      color: cents === null ? undefined : (color ?? textColorForCents(cents)),
    }"
    :data-cents="cents ?? 'none'"
    ><span class="justify-self-end [grid-area:1/1]">{{
      centsText ?? '+0¢'
    }}</span></span
  >
</template>
