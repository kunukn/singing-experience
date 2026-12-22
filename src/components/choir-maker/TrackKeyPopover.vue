<script setup lang="ts">
import { useTransposeLabels } from '@/components/voice-effects/useTransposeLabels'
import { OWN_VOICE_TRANSPOSE_LIMIT } from '@/components/voice-effects/voiceEffects'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'

/*
 * Moves a track up or down in the singer's own voice, to sing harmony with the
 * track it was copied from. Opened from the track's menu.
 */
type Props = {
  /* "Track 1: change key" */
  title: string
  /* Nothing here can be used, as while recording */
  disabled: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{ hide: [] }>()

const transpose = defineModel<number>({ required: true })

const { t } = useI18n()
const { formatTranspose, formatInterval, describeTranspose } =
  useTransposeLabels()

const MIN = -OWN_VOICE_TRANSPOSE_LIMIT
const MAX = OWN_VOICE_TRANSPOSE_LIMIT

const popover = ref<{
  show: (event: Event, target: HTMLElement) => void
  hide: () => void
}>()
defineExpose({
  show: (event: Event, target: HTMLElement) =>
    popover.value?.show(event, target),
})

const interval = computed(() => formatInterval(transpose.value))
const sliderPt = computed(() => ({
  handle: { 'aria-valuetext': describeTranspose(transpose.value) },
}))

function step(direction: -1 | 1) {
  transpose.value = Math.min(MAX, Math.max(MIN, transpose.value + direction))
}

/* Recording can start from the keyboard with the panel open */
watch(
  () => props.disabled,
  (isDisabled) => {
    if (isDisabled) popover.value?.hide()
  },
)
</script>

<template>
  <PrimePopover ref="popover" :aria-label="title" @hide="emit('hide')">
    <div class="flex w-60 flex-col gap-3" data-testid="track-key-panel">
      <div class="text-sm font-medium text-(--p-text-muted-color)">
        {{ title }}
      </div>

      <div class="flex items-center justify-between gap-2">
        <PrimeButton
          icon="pi pi-minus"
          severity="secondary"
          rounded
          size="small"
          :pt="LARGE_SMALL_BUTTON_ICON_PT"
          :disabled="disabled || transpose <= MIN"
          :aria-label="t('voiceEffects.transposeLower')"
          :title="t('voiceEffects.transposeLower')"
          data-testid="track-key-down"
          @click="step(-1)"
        />
        <!-- min-h-11 = both lines, so the slider stays put at Same key -->
        <div
          class="flex min-h-11 flex-col items-center justify-center text-center tabular-nums"
          aria-live="polite"
          data-testid="track-key-value"
        >
          <span class="font-semibold">{{ formatTranspose(transpose) }}</span>
          <span v-if="interval" class="text-xs text-(--p-text-muted-color)">{{
            interval
          }}</span>
        </div>
        <PrimeButton
          icon="pi pi-plus"
          severity="secondary"
          rounded
          size="small"
          :pt="LARGE_SMALL_BUTTON_ICON_PT"
          :disabled="disabled || transpose >= MAX"
          :aria-label="t('voiceEffects.transposeHigher')"
          :title="t('voiceEffects.transposeHigher')"
          data-testid="track-key-up"
          @click="step(1)"
        />
      </div>

      <!-- Room around it for the handle, which is bigger than the track -->
      <SteppedSlider
        v-model="transpose"
        class="mx-2.5 my-1"
        :min="MIN"
        :max="MAX"
        :step="1"
        :disabled="disabled"
        :ariaLabel="title"
        :pt="sliderPt"
      />

      <p class="text-xs text-(--p-text-muted-color)">
        {{ t('choirMaker.keyHint') }}
      </p>
    </div>
  </PrimePopover>
</template>
