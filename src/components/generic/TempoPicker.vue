<script setup lang="ts">
import NoteIcon from '@/components/icons/NoteIcon.vue'
import type { BeatPreview } from '@/composables/useBeatPreview'
import { NO_BEAT, type TempoOptions } from '@/utils/tempo'

type Props = {
  options: TempoOptions
  beatPreview: BeatPreview
  /* The tempo can't change, but can still be heard */
  isLocked?: boolean
  /* Why it is locked */
  lockedHint?: string
  /* Nothing here can be used, as while singing */
  disabled: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{ listen: [] }>()

const bpm = defineModel<number>({ required: true })

const { t } = useI18n()

/* Neither changes identity while the page is open */
const { minBpm, maxBpm, defaultBpm, presets, beatsPerBar, hasNoBeat } =
  props.options
const { isPlaying, beat, stop } = props.beatPreview

const popover = ref<{ toggle: (event: Event) => void; hide: () => void }>()

/* What − and + bring back after No beat */
const lastBpm = ref(defaultBpm)
watch(
  bpm,
  (current) => {
    if (current !== NO_BEAT) lastBpm.value = current
  },
  { immediate: true },
)

const hasBeat = computed(() => bpm.value !== NO_BEAT)
const formatTempo = (value: number) =>
  value === NO_BEAT ? t('choirMaker.noBeat') : `${value} BPM`
const label = computed(() => formatTempo(bpm.value))
/* The button is as wide as the widest of these, so a pick moves nothing */
const labelSizers = computed(() =>
  (hasNoBeat ? [maxBpm, NO_BEAT] : [maxBpm]).map(formatTempo),
)

const sliderValue = computed({
  get: () => (hasBeat.value ? bpm.value : lastBpm.value),
  set: (value: number) => (bpm.value = value),
})

function stepTempo(change: 1 | -1) {
  bpm.value = hasBeat.value
    ? Math.min(maxBpm, Math.max(minBpm, bpm.value + change))
    : lastBpm.value
}

/* The singing can start from the keyboard with the panel open */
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
    :aria-label="`${t('generic.tempo')}: ${label}`"
    :disabled="disabled"
    data-testid="tempo-picker"
    :data-bpm="bpm"
    @click="popover?.toggle($event)"
  >
    <span class="grid tabular-nums">
      <span
        v-for="sizer in labelSizers"
        :key="sizer"
        class="invisible [grid-area:1/1]"
        aria-hidden="true"
        >{{ sizer }}</span
      >
      <span class="[grid-area:1/1]">{{ label }}</span>
    </span>
  </PrimeButton>

  <PrimePopover ref="popover" :aria-label="t('generic.tempo')" @hide="stop">
    <div class="flex w-60 flex-col gap-3" data-testid="tempo-panel">
      <div class="text-sm font-medium text-(--p-text-muted-color)">
        {{ t('generic.tempo') }}
      </div>

      <div class="flex items-center justify-between gap-2">
        <PrimeButton
          icon="pi pi-minus"
          severity="secondary"
          rounded
          size="small"
          :disabled="isLocked || bpm === minBpm"
          :aria-label="t('choirMaker.slower')"
          :title="t('choirMaker.slower')"
          data-testid="tempo-slower"
          @click="stepTempo(-1)"
        />
        <div class="flex flex-col items-center gap-2">
          <div
            class="text-center text-xl leading-8 font-bold tabular-nums"
            aria-live="polite"
            data-testid="tempo-value"
          >
            {{ label }}
          </div>
          <BeatDots :beat="beat" :beatsPerBar="beatsPerBar" />
        </div>
        <PrimeButton
          icon="pi pi-plus"
          severity="secondary"
          rounded
          size="small"
          :disabled="isLocked || bpm === maxBpm"
          :aria-label="t('choirMaker.faster')"
          :title="t('choirMaker.faster')"
          data-testid="tempo-faster"
          @click="stepTempo(1)"
        />
      </div>

      <!-- Room around it for the handle, which is bigger than the track -->
      <SteppedSlider
        v-model="sliderValue"
        class="mx-2.5 my-1"
        :min="minBpm"
        :max="maxBpm"
        :step="1"
        :disabled="isLocked"
        :ariaLabel="t('generic.tempo')"
      />

      <div class="grid grid-cols-4 gap-x-1.5 gap-y-3">
        <PrimeButton
          v-for="preset in presets"
          :key="preset"
          :label="String(preset)"
          :severity="bpm === preset ? 'primary' : 'secondary'"
          :variant="bpm === preset ? undefined : 'outlined'"
          size="small"
          rounded
          class="tabular-nums"
          :disabled="isLocked"
          :aria-pressed="bpm === preset"
          @click="bpm = preset"
        />
        <PrimeButton
          v-if="hasNoBeat"
          :label="t('choirMaker.noBeat')"
          :severity="hasBeat ? 'secondary' : 'primary'"
          :variant="hasBeat ? 'outlined' : undefined"
          size="small"
          rounded
          class="col-span-4"
          :disabled="isLocked"
          :aria-pressed="!hasBeat"
          data-testid="tempo-no-beat"
          @click="bpm = NO_BEAT"
        />
      </div>

      <p v-if="lockedHint" class="text-xs text-(--p-text-muted-color)">
        {{ lockedHint }}
      </p>

      <PrimeButton
        :severity="isPlaying ? 'danger' : 'secondary'"
        size="small"
        rounded
        :disabled="!hasBeat"
        data-testid="tempo-listen"
        :data-playing="isPlaying"
        @click="isPlaying ? stop() : emit('listen')"
      >
        <template v-if="isPlaying">{{ t('generic.stop') }}</template>
        <template v-else>
          <NoteIcon class="-my-1 size-5" />
          {{ t('generic.listen') }}
        </template>
      </PrimeButton>
    </div>
  </PrimePopover>
</template>
