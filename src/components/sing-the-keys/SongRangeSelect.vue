<script setup lang="ts">
import type { AccidentalStyle } from '@/composables/accidentalStyle'
import { midiToNoteLabel, START_TONE_GROUPS } from '@/utils/noteUtils'
import type Select from 'primevue/select'
import {
  sungMidiBounds,
  sungMidiRange,
  tonicMidiForRange,
  type Song,
} from './singTheKeysSongs'
import { useRecommendedRangeOffset } from './useRecommendedRangeOffset'

/* Picks where the song sits in the voice. Each option reads as the song's
 * lowest–highest sung note, so the singer sees what they will have to reach;
 * the value is the range offset tonicMidiForRange turns into a tonic. Built on
 * the start-tone options, so the voice-tier groups and the high-to-low order
 * (by range midpoint) come with them. */
type Props = {
  song: Song
  accidentalStyle: AccidentalStyle
  disabled?: boolean
  /* Hides the "Sing low note" footer action — no tuning without the mic */
  isTuneDisabled?: boolean
}

const props = defineProps<Props>()

/* The footer's "Sing low note": the same tune as the button beside the
 * select, offered where the singer is staring at note names wondering which
 * range is theirs. */
const emit = defineEmits<{ tune: [] }>()

const rangeOffset = defineModel<number>('rangeOffset', { required: true })

const { t } = useI18n()

const { recommendedRangeOffset, hasFoundVoiceRange } =
  useRecommendedRangeOffset()

const selectRef = ref<InstanceType<typeof Select> | null>(null)

function tuneFromList() {
  selectRef.value?.hide()
  emit('tune')
}

function noteLabel(midi: number): string {
  return midiToNoteLabel(midi, {
    preferFlats: props.accidentalStyle === 'flat',
  }).label
}

function rangeLabel(offset: number): string {
  const { lowestMidi, highestMidi } = sungMidiRange(
    props.song,
    tonicMidiForRange(props.song, offset),
  )

  return `${noteLabel(lowestMidi)} – ${noteLabel(highestMidi)}`
}

const rangeGroups = computed(() =>
  START_TONE_GROUPS.map((group) => ({
    voiceTier: group.voiceTier,
    items: group.items.map(({ offset }) => ({
      offset,
      label: rangeLabel(offset),
    })),
  })),
)

/* Every note name the picker can show, in any song, for the sizer in the
 * template: each end of "low – high" reserves room for the widest of them. */
const { lowestMidi, highestMidi } = sungMidiBounds()
const allNoteLabels = computed(() =>
  Array.from({ length: highestMidi - lowestMidi + 1 }, (_, index) =>
    noteLabel(lowestMidi + index),
  ),
)
</script>

<template>
  <!-- As wide as the widest label any song can give, so picking a song or a
       range never resizes it and shifts the row. The #value slot below sizes
       the label from a hidden "widest note – widest note". -->
  <PrimeSelect
    ref="selectRef"
    v-model="rangeOffset"
    :options="rangeGroups"
    optionLabel="label"
    optionValue="offset"
    optionGroupLabel="voiceTier"
    optionGroupChildren="items"
    size="small"
    scrollHeight="370px"
    :disabled="props.disabled"
    :ariaLabel="t('singTheKeys.songRange')"
  >
    <template #header>
      <div class="p-3 text-sm font-medium">
        {{ t('singTheKeys.pickRangeHeader') }}
      </div>
    </template>
    <template #value="{ value }">
      <span class="grid" dir="ltr">
        <span class="[grid-area:1/1]">{{ rangeLabel(value) }}</span>
        <span class="invisible flex [grid-area:1/1]" aria-hidden="true">
          <template v-for="end in ['low', 'high']" :key="end">
            <span v-if="end === 'high'">&nbsp;–&nbsp;</span>
            <span class="grid">
              <span
                v-for="label in allNoteLabels"
                :key="label"
                class="[grid-area:1/1]"
                >{{ label }}</span
              >
            </span>
          </template>
        </span>
      </span>
    </template>
    <template #optiongroup="{ index, option }">
      <div
        class="song-range-option-group flex items-center"
        :class="{ 'mt-4': index !== 0 }"
      >
        <VoiceTierIcon :tier="option.voiceTier" class="me-1.5 size-[1.6em]" />
        {{ t(`doReMi.voiceTier.${option.voiceTier}`) }}
      </div>
    </template>
    <template #option="{ option }">
      <div class="flex items-center font-medium">
        <span dir="ltr">{{ option.label }}</span>
        <RecommendedStar
          v-if="option.offset === recommendedRangeOffset"
          class="ms-1.5"
        />
      </div>
    </template>
    <template #footer>
      <div
        class="p-3 text-xs text-(--p-text-muted-color)"
        data-testid="song-range-select-footer"
      >
        <i18n-t
          :keypath="
            hasFoundVoiceRange
              ? 'singTheKeys.pickRangeFooterMyRange'
              : 'singTheKeys.pickRangeFooter'
          "
          tag="span"
          scope="global"
          class="flex items-center gap-[0.3em]"
        >
          <template #star><RecommendedStar /></template>
        </i18n-t>
      </div>
      <button
        v-if="!props.isTuneDisabled"
        type="button"
        class="block w-full cursor-pointer border-t border-(--p-content-border-color) px-3 py-2 text-start text-sm text-(--p-primary-color)"
        data-testid="song-range-select-tune"
        @click="tuneFromList"
      >
        <i class="pi pi-microphone me-1 text-[1em]!" aria-hidden="true" />{{
          t('singTheKeys.singLowNote')
        }}
      </button>
    </template>
  </PrimeSelect>
</template>

<style scoped>
.song-range-option-group {
  color: var(--p-primary-color);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
</style>
