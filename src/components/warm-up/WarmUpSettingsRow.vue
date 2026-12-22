<script setup lang="ts">
import type { ToneMode } from '@/composables/toneEngine'
import { C3_MIDI } from '@/utils/noteUtils'
import {
  DEFAULT_START_OFFSET,
  HOLD_DURATION_OPTIONS,
  PATTERN_SHORT_LABELS,
  SEMITONE_STEP_OPTIONS,
  SEQUENCE_COUNT_OPTIONS,
  WARM_UP_PATTERNS,
  WARM_UP_START_TONE_GROUPS,
  type WarmUpPatternId,
} from './useWarmUpGame'

type Props = {
  /* Listening for the singer's start tone — the Sing button reads pressed */
  isTuning: boolean
  /* No tuning without mic permission */
  isTuneDisabled: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{ tune: [] }>()

const startOffset = defineModel<number>('startOffset', { required: true })
const durationSec = defineModel<number>('durationSec', { required: true })
const sequenceCount = defineModel<number>('sequenceCount', { required: true })
const semitoneStep = defineModel<number>('semitoneStep', { required: true })
const patternId = defineModel<WarmUpPatternId>('patternId', { required: true })

const { t } = useI18n()

/* The star in the start-tone list: the bottom of the singer's own range once the
 * Voice Range Finder has one, the app default until then. */
const { myVoiceRange, hasFoundVoiceRange } = useMyVoiceRange()
const recommendedStartOffset = computed(() =>
  hasFoundVoiceRange.value
    ? myVoiceRange.value.midiMin - C3_MIDI
    : DEFAULT_START_OFFSET,
)

const patternGroups = computed(() => [
  {
    label: t('warmUp.patternGroups.basic'),
    items: WARM_UP_PATTERNS.filter((p) => p.group === 'basic').map((p) => ({
      label: t(`warmUp.patterns.${p.id}`),
      value: p.id,
    })),
  },
  {
    label: t('warmUp.patternGroups.playful'),
    items: WARM_UP_PATTERNS.filter((p) => p.group === 'playful').map((p) => ({
      label: t(`warmUp.patterns.${p.id}`),
      value: p.id,
    })),
  },
  {
    label: t('warmUp.patternGroups.advanced'),
    items: WARM_UP_PATTERNS.filter((p) => p.group === 'advanced').map((p) => ({
      label: t(`warmUp.patterns.${p.id}`),
      value: p.id,
    })),
  },
])

const durationOptions = [...HOLD_DURATION_OPTIONS].toReversed().map((sec) => ({
  label: `${sec}s`,
  value: sec,
}))
const sequenceCountOptions = [...SEQUENCE_COUNT_OPTIONS]
  .toReversed()
  .map((n) => ({
    label: `${n}`,
    value: n,
  }))
const semitoneStepOptions = [...SEMITONE_STEP_OPTIONS]
  .toReversed()
  .map((n) => ({
    label: `${n}`,
    value: n,
  }))

const { setToneMode } = useTonePlayer()
const { toneMode: storedToneMode } = storeToRefs(useToneModeStore())
const toneMode = computed<ToneMode>({
  get: () => storedToneMode.value,
  set: (mode) => {
    storedToneMode.value = mode
    setToneMode(mode)
  },
})
setToneMode(storedToneMode.value)

const rowRef = ref<HTMLElement | null>(null)
const { canScrollStart, canScrollEnd } = useScrollEdgeMask(rowRef)
</script>

<template>
  <div
    ref="rowRef"
    class="settings-row"
    :class="{ 'mask-start': canScrollStart, 'mask-end': canScrollEnd }"
  >
    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('warmUp.pattern')
      }}</label>
      <!-- Long patterns wrap, so the list never grows wider than a phone -->
      <PrimeSelect
        v-model="patternId"
        :options="patternGroups"
        optionGroupLabel="label"
        optionGroupChildren="items"
        optionLabel="label"
        optionValue="value"
        size="small"
        overlayClass="max-w-[calc(100vw-1rem)]"
        :pt="{ option: { class: 'whitespace-normal!' } }"
      >
        <template #value="{ value, placeholder }">
          <span v-if="value">{{
            PATTERN_SHORT_LABELS[value as WarmUpPatternId]
          }}</span>
          <span v-else>{{ placeholder }}</span>
        </template>
        <template #optiongroup="{ index, option }">
          <div
            class="select-warm-up-pattern-option-group flex items-center"
            :class="{ 'mt-4': index !== 0 }"
          >
            <div>{{ option.label }}</div>
          </div>
        </template>
        <template #header>
          <div
            class="px-3 py-2 text-xs font-medium text-(--p-text-muted-color)"
          >
            {{ t('warmUp.pattern') }}
          </div>
        </template>
      </PrimeSelect>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('doReMi.startTone')
      }}</label>
      <div class="flex items-center gap-1">
        <StartToneSelect
          v-model:startOffset="startOffset"
          :groups="WARM_UP_START_TONE_GROUPS"
          :defaultOffset="recommendedStartOffset"
          :disabled="props.isTuning"
        />
        <!-- A word rather than a mic: the mic icon means "See my voice"
             everywhere else -->
        <PrimeButton
          :label="t('generic.sing')"
          size="small"
          rounded
          :severity="props.isTuning ? 'primary' : 'secondary'"
          :disabled="props.isTuneDisabled"
          :aria-label="`${t('generic.sing')}: ${t('doReMi.startTone')}`"
          :aria-pressed="props.isTuning"
          data-testid="warm-up-tune"
          @click="emit('tune')"
        />
      </div>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('generic.holdDuration')
      }}</label>
      <PrimeSelect
        v-model="durationSec"
        :options="durationOptions"
        optionLabel="label"
        optionValue="value"
        size="small"
      >
        <template #header>
          <div
            class="px-3 py-2 text-xs font-medium text-(--p-text-muted-color)"
          >
            {{ t('generic.holdDuration') }}
          </div>
        </template>
      </PrimeSelect>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('warmUp.sequences')
      }}</label>
      <PrimeSelect
        v-model="sequenceCount"
        :options="sequenceCountOptions"
        optionLabel="label"
        optionValue="value"
        size="small"
      >
        <template #header>
          <div
            class="px-3 py-2 text-xs font-medium text-(--p-text-muted-color)"
          >
            {{ t('warmUp.sequences') }}
          </div>
        </template>
      </PrimeSelect>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('warmUp.semitoneStep')
      }}</label>
      <PrimeSelect
        v-model="semitoneStep"
        :options="semitoneStepOptions"
        optionLabel="label"
        optionValue="value"
        size="small"
      >
        <template #header>
          <div
            class="px-3 py-2 text-xs font-medium text-(--p-text-muted-color)"
          >
            {{ t('warmUp.semitoneStep') }}
          </div>
        </template>
      </PrimeSelect>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('sounds.toneSound')
      }}</label>
      <ToneModeSelect v-model="toneMode" />
    </div>
  </div>
</template>

<style scoped>
@reference '@/style.css';

/* 6 (label, control) pairs: 3 × 2 where the window has room, 2 × 3 on a
 * portrait tablet, where three across run off the screen in longer languages.
 * Auto columns still line the rows up, each sized to its widest control
 * instead of stretching to fill. */
.settings-row {
  @apply md:grid-cols-[repeat(4,auto)] lg:grid-cols-[repeat(6,auto)];
}

.select-warm-up-pattern-option-group {
  color: var(--p-primary-color);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
</style>
