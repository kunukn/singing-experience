<script setup lang="ts">
import { useSettledDraft } from '@/components/voice-effects/useSettledDraft'
import { useSpeedLabels } from '@/components/voice-effects/useSpeedLabels'
import {
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
} from '@/components/voice-effects/voiceEffects'

/* How fast all the tracks play, on the same notes. It can be changed while they
 * play. */
type Props = {
  /* The tracks still sound at the speed before */
  isChanging: boolean
  disabled: boolean
}

const props = defineProps<Props>()

/* Percent of the speed sung */
const speed = defineModel<number>({ required: true })

const { t } = useI18n()
const { formatSpeed, speedSizers } = useSpeedLabels()

const draftSpeed = useSettledDraft(speed)
const readout = computed(() => formatSpeed(draftSpeed.value))
const label = computed(() => t('choirMaker.speed', { speed: readout.value }))
const sliderPt = computed(() => ({
  handle: { 'aria-valuetext': readout.value },
}))

function step(direction: 1 | -1) {
  draftSpeed.value = Math.min(
    SPEED_MAX,
    Math.max(SPEED_MIN, draftSpeed.value + direction * SPEED_STEP),
  )
}

const popover = useTemplateRef('popover')
/* A take can start from the keyboard with the panel open */
watch(
  () => props.disabled,
  (isDisabled) => {
    if (isDisabled) popover.value?.hide()
  },
)
</script>

<template>
  <PrimeButton
    severity="secondary"
    variant="outlined"
    size="small"
    rounded
    aria-haspopup="dialog"
    :aria-label="label"
    :aria-busy="isChanging"
    :disabled="disabled"
    data-testid="speed-picker"
    :data-speed="speed"
    @click="popover?.toggle($event)"
  >
    <!-- As wide as the widest speed, so a pick moves nothing. Dimmed while the
         tracks are made ready, but not for a wait too short to notice. -->
    <span
      class="grid tabular-nums transition-opacity"
      :class="{ 'opacity-50 delay-300': isChanging }"
    >
      <span
        v-for="sizer in speedSizers"
        :key="sizer"
        class="invisible [grid-area:1/1]"
        aria-hidden="true"
        >{{ t('choirMaker.speed', { speed: sizer }) }}</span
      >
      <span class="[grid-area:1/1]">{{ label }}</span>
    </span>
  </PrimeButton>

  <PrimePopover ref="popover" :aria-label="t('voiceEffects.speed')">
    <div class="flex w-60 flex-col gap-3" data-testid="speed-panel">
      <div class="flex items-center justify-between gap-2">
        <PrimeButton
          icon="pi pi-minus"
          severity="secondary"
          rounded
          size="small"
          :disabled="draftSpeed <= SPEED_MIN"
          :aria-label="t('voiceEffects.speedSlower')"
          :title="t('voiceEffects.speedSlower')"
          data-testid="speed-slower"
          @click="step(-1)"
        />
        <div
          class="text-center text-xl leading-8 font-bold tabular-nums"
          aria-live="polite"
          data-testid="speed-value"
        >
          {{ readout }}
        </div>
        <PrimeButton
          icon="pi pi-plus"
          severity="secondary"
          rounded
          size="small"
          :disabled="draftSpeed >= SPEED_MAX"
          :aria-label="t('voiceEffects.speedFaster')"
          :title="t('voiceEffects.speedFaster')"
          data-testid="speed-faster"
          @click="step(1)"
        />
      </div>

      <!-- Room around it for the handle, which is bigger than the track -->
      <SteppedSlider
        v-model="draftSpeed"
        class="mx-2.5 my-1"
        :min="SPEED_MIN"
        :max="SPEED_MAX"
        :step="SPEED_STEP"
        :ariaLabel="t('voiceEffects.speed')"
        :pt="sliderPt"
      />

      <p class="text-xs text-(--p-text-muted-color)">
        {{ t('choirMaker.speedHint') }}
      </p>
    </div>
  </PrimePopover>
</template>
