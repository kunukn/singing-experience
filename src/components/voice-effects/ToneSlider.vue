<script setup lang="ts">
/*
 * One row of the Tone box: label, slider, readout and the names of its ends,
 * laid on the sliders' shared grid (it is a subgrid of it). Flat in the
 * middle; the readout counts steps from there, +2 or -1, so it reads the
 * same for decibels and semitones. The count rides over the handle too, as
 * the other sliders' values do.
 */
import SliderTicks from './SliderTicks.vue'

type Props = {
  /* Ties the label to the slider */
  id: string
  label: string
  min: number
  max: number
  step: number
  lowLabel: string
  highLabel: string
}

const props = defineProps<Props>()
const value = defineModel<number>({ required: true })

const { t, locale } = useI18n()

const signedFormat = computed(
  () => new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }),
)

function formatSteps(sliderValue: number) {
  if (sliderValue === 0) return t('voiceEffects.toneNormal')

  return signedFormat.value.format(sliderValue / props.step)
}

const readout = computed(() => formatSteps(value.value))
/* Over the handle: the count alone, 0 in the middle as on the Key */
const current = computed(() => ({
  value: value.value,
  label: signedFormat.value.format(value.value / props.step),
}))
/* Every width the readout can take, stacked, so it never changes width */
const readoutSizers = computed(() => [0, props.min, props.max].map(formatSteps))
const sliderPt = computed(() => ({
  handle: { 'aria-valuetext': readout.value },
}))
</script>

<template>
  <div class="col-span-3 grid grid-cols-subgrid items-center gap-y-2">
    <span :id="id" class="text-sm max-md:col-span-3 max-md:mb-6">{{
      label
    }}</span>
    <div class="relative col-start-2">
      <SliderTicks :min="min" :max="max" :step="step" :current="current" />
      <SteppedSlider
        v-model="value"
        :min="min"
        :max="max"
        :step="step"
        :ariaLabelledby="id"
        :pt="sliderPt"
      />
    </div>
    <!-- Last when stacked, under the ends, as the other sliders' are -->
    <span
      class="grid text-sm text-(--p-text-muted-color) tabular-nums max-md:order-1 max-md:col-start-2"
    >
      <span
        v-for="sizer in readoutSizers"
        :key="sizer"
        class="invisible col-start-1 row-start-1"
        aria-hidden="true"
      >
        {{ sizer }}
      </span>
      <span class="col-start-1 row-start-1" data-testid="tone-slider-readout">
        {{ readout }}
      </span>
    </span>
    <!-- The readout already says how far; these only name the ends -->
    <span
      class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
      aria-hidden="true"
    >
      <span>{{ lowLabel }}</span>
      <span>{{ highLabel }}</span>
    </span>
  </div>
</template>
