<script setup lang="ts">
/*
 * Fine tune: a touch flatter or sharper than the key, in cents, under the Key
 * slider and laid out like it (a subgrid of the same grid). The second line
 * of the readout is where A4 ends up, as the tuner names it. Only about: the
 * take may not have been sung to 440.
 */
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import { A4_FREQUENCY } from '@/utils/noteUtils'

import SliderTicks from './SliderTicks.vue'
import {
  FINE_TUNE_LANDMARKS,
  FINE_TUNE_MAX,
  FINE_TUNE_MIN,
  FINE_TUNE_TICK_STEP,
} from './voiceEffects'

/* The one other tuning singers know by its number */
const PRESET_HZ = 432

const cents = defineModel<number>({ required: true })

const { t, locale } = useI18n()

const signedFormat = computed(
  () => new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }),
)
/* Whole Hz: 32 cents down is 431.94, which nobody calls anything but 432 */
const hzFormat = computed(
  () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }),
)

function formatCents(value: number) {
  if (value === 0) return t('voiceEffects.toneNormal')

  return t(
    'voiceEffects.fineTuneCents',
    { count: signedFormat.value.format(value) },
    Math.abs(value),
  )
}

function formatReference(value: number) {
  return t('tuner.referencePitch.estimate', {
    hz: hzFormat.value.format(A4_FREQUENCY * 2 ** (value / 1200)),
  })
}

const readout = computed(() => formatCents(cents.value))
const reference = computed(() =>
  cents.value === 0 ? '' : formatReference(cents.value),
)
/* Every width each line can take, stacked, so the readout never changes
 * width */
const readoutSizers = computed(() =>
  [0, FINE_TUNE_MIN, FINE_TUNE_MAX].map(formatCents),
)
const referenceSizers = computed(() =>
  [FINE_TUNE_MIN, FINE_TUNE_MAX].map(formatReference),
)

const tick = (value: number) => ({
  value,
  label: signedFormat.value.format(value),
})
const landmarks = computed(() => FINE_TUNE_LANDMARKS.map(tick))
const current = computed(() => tick(cents.value))
const sliderPt = computed(() => ({
  handle: {
    'aria-valuetext': reference.value
      ? t('voiceEffects.transposeWithInterval', {
          steps: readout.value,
          interval: reference.value,
        })
      : readout.value,
  },
}))

function step(direction: -1 | 1) {
  cents.value = Math.min(
    FINE_TUNE_MAX,
    Math.max(FINE_TUNE_MIN, cents.value + direction),
  )
}

function applyPreset() {
  cents.value = centsFromConcertPitch(PRESET_HZ)
}
</script>

<template>
  <div class="col-span-3 grid grid-cols-subgrid items-center gap-y-2">
    <span
      id="voice-effect-fine-tune"
      class="text-sm max-md:col-span-3 max-md:mb-6"
    >
      {{ t('voiceEffects.fineTune') }}
    </span>
    <div class="relative col-start-2">
      <SliderTicks
        :min="FINE_TUNE_MIN"
        :max="FINE_TUNE_MAX"
        :step="FINE_TUNE_TICK_STEP"
        :landmarks="landmarks"
        :current="current"
      />
      <SteppedSlider
        v-model="cents"
        :min="FINE_TUNE_MIN"
        :max="FINE_TUNE_MAX"
        :step="1"
        ariaLabelledby="voice-effect-fine-tune"
        :pt="sliderPt"
      />
    </div>
    <span
      class="col-start-2 flex justify-between text-xs text-(--p-text-muted-color)"
      aria-hidden="true"
    >
      <span>{{ t('voiceEffects.fineTuneLower') }}</span>
      <span>{{ t('voiceEffects.fineTuneHigher') }}</span>
    </span>
    <!-- A cent is two or three pixels of track on a phone: the buttons are
         how a thumb gets an exact one -->
    <div
      class="col-start-2 mt-4 flex flex-wrap items-center justify-between gap-4"
    >
      <div
        class="flex items-center gap-2"
        role="group"
        aria-labelledby="voice-effect-fine-tune"
      >
        <PrimeButton
          icon="pi pi-minus"
          severity="secondary"
          rounded
          size="small"
          :pt="LARGE_SMALL_BUTTON_ICON_PT"
          :disabled="cents <= FINE_TUNE_MIN"
          :aria-label="t('voiceEffects.fineTuneLower')"
          :title="t('voiceEffects.fineTuneLower')"
          data-testid="effects-fine-tune-down"
          @click="step(-1)"
        />
        <span
          class="grid text-center text-sm text-(--p-text-muted-color) tabular-nums"
        >
          <span
            v-for="sizer in readoutSizers"
            :key="sizer"
            class="invisible col-start-1 row-start-1"
            aria-hidden="true"
          >
            {{ sizer }}
          </span>
          <!-- Alone at Normal: across both rows, as Same key is -->
          <span
            class="col-start-1 row-start-1"
            :class="{ 'row-span-2 self-center': !reference }"
            aria-live="polite"
            data-testid="effect-fine-tune-cents"
          >
            {{ readout }}
          </span>
          <span
            v-for="sizer in referenceSizers"
            :key="sizer"
            class="invisible col-start-1 row-start-2 text-xs"
            aria-hidden="true"
          >
            {{ sizer }}
          </span>
          <span
            class="col-start-1 row-start-2 text-xs"
            data-testid="effect-fine-tune-reference"
          >
            {{ reference }}
          </span>
        </span>
        <PrimeButton
          icon="pi pi-plus"
          severity="secondary"
          rounded
          size="small"
          :pt="LARGE_SMALL_BUTTON_ICON_PT"
          :disabled="cents >= FINE_TUNE_MAX"
          :aria-label="t('voiceEffects.fineTuneHigher')"
          :title="t('voiceEffects.fineTuneHigher')"
          data-testid="effects-fine-tune-up"
          @click="step(1)"
        />
      </div>
      <PrimeButton
        :label="`${hzFormat.format(PRESET_HZ)} ${t('generic.hz')}`"
        severity="secondary"
        rounded
        size="small"
        data-testid="effects-fine-tune-432"
        @click="applyPreset"
      />
    </div>
  </div>
</template>
