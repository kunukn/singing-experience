<script setup lang="ts">
import type { AccidentalStyle } from '@/composables/accidentalStyle'
import { midiToNoteLabel, START_TONE_GROUPS } from '@/utils/noteUtils'
import type Select from 'primevue/select'
import { sungMidiRange, tonicMidiForRange, type Song } from './singTheKeysSongs'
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

const rangeGroups = computed(() => {
  const preferFlats = props.accidentalStyle === 'flat'
  const noteLabel = (midi: number) =>
    midiToNoteLabel(midi, { preferFlats }).label

  return START_TONE_GROUPS.map((group) => ({
    voiceTier: group.voiceTier,
    items: group.items.map(({ offset }) => {
      const { lowestMidi, highestMidi } = sungMidiRange(
        props.song,
        tonicMidiForRange(props.song, offset),
      )

      return {
        offset,
        label: `${noteLabel(lowestMidi)} – ${noteLabel(highestMidi)}`,
      }
    }),
  }))
})
</script>

<template>
  <!-- A fixed width, like the song select: each song gives its own label
       ("C3 – A3", "G♯3 – G♯4"), and a select sized to it shifted the row.
       8.5rem fits the widest, two sharps or flats. -->
  <PrimeSelect
    ref="selectRef"
    v-model="rangeOffset"
    class="w-34"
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
