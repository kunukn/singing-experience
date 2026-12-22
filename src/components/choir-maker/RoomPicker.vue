<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'

import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  type Room,
  ROOMS,
} from '@/components/voice-effects/voiceEffects'

/* The room all the tracks are heard in. It can be changed while they play. */
type Props = {
  disabled: boolean
}

const props = defineProps<Props>()

const room = defineModel<Room>('room', { required: true })
const roomAmount = defineModel<number>('roomAmount', { required: true })

const { t, locale } = useI18n()

/* Waits for the slider to rest: each step builds the room anew */
const SLIDER_SETTLE_MS = 300

const draftAmount = ref(roomAmount.value)
watch(roomAmount, (amount) => (draftAmount.value = amount))
watchDebounced(draftAmount, (amount) => (roomAmount.value = amount), {
  debounce: SLIDER_SETTLE_MS,
})

const popover = useTemplateRef('popover')

const describeRoom = (option: Room) =>
  t('choirMaker.room', { room: t(`voiceEffects.rooms.${option}`) })
const label = computed(() => describeRoom(room.value))

/* 1 to 10, as in Voice Effects */
const levelFormat = computed(() => new Intl.NumberFormat(locale.value))
const amountReadout = computed(() =>
  t('voiceEffects.amountLevel', {
    level: levelFormat.value.format(draftAmount.value / AMOUNT_STEP),
    max: levelFormat.value.format(AMOUNT_MAX / AMOUNT_STEP),
  }),
)
const amountSliderPt = computed(() => ({
  handle: { 'aria-valuetext': amountReadout.value },
}))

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
    :disabled="disabled"
    data-testid="room-picker"
    :data-room="room"
    @click="popover?.toggle($event)"
  >
    <!-- As wide as the widest room, so a pick moves nothing -->
    <span class="grid">
      <span
        v-for="option in ROOMS"
        :key="option"
        class="invisible [grid-area:1/1]"
        aria-hidden="true"
        >{{ describeRoom(option) }}</span
      >
      <span class="[grid-area:1/1]">{{ label }}</span>
    </span>
  </PrimeButton>

  <PrimePopover ref="popover" :aria-label="t('voiceEffects.pickRoom')">
    <div class="flex w-60 flex-col gap-3" data-testid="room-panel">
      <div class="text-sm font-medium text-(--p-text-muted-color)">
        {{ t('voiceEffects.pickRoom') }}
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        <PrimeButton
          v-for="option in ROOMS"
          :key="option"
          :label="t(`voiceEffects.rooms.${option}`)"
          :severity="room === option ? 'primary' : 'secondary'"
          :variant="room === option ? undefined : 'outlined'"
          size="small"
          rounded
          class="px-2"
          :aria-pressed="room === option"
          :data-testid="`room-${option}`"
          @click="room = option"
        />
      </div>

      <!-- Kept in place with no room, so the panel keeps its size -->
      <div
        class="flex flex-col gap-2 text-sm"
        :class="{ invisible: room === 'none' }"
        data-testid="room-amount"
      >
        <div class="flex justify-between gap-2">
          <span id="choir-room-amount">{{ t('voiceEffects.amount') }}</span>
          <span
            class="text-(--p-text-muted-color) tabular-nums"
            data-testid="room-amount-level"
            >{{ amountReadout }}</span
          >
        </div>
        <!-- Room around it for the handle, which is bigger than the track -->
        <SteppedSlider
          v-model="draftAmount"
          class="mx-2.5 my-1"
          :min="AMOUNT_MIN"
          :max="AMOUNT_MAX"
          :step="AMOUNT_STEP"
          ariaLabelledby="choir-room-amount"
          :pt="amountSliderPt"
        />
        <!-- The level already reads out; these only name the ends -->
        <div
          class="flex justify-between text-xs text-(--p-text-muted-color)"
          aria-hidden="true"
        >
          <span>{{ t('voiceEffects.amountLight') }}</span>
          <span>{{ t('voiceEffects.amountStrong') }}</span>
        </div>
      </div>
    </div>
  </PrimePopover>
</template>
