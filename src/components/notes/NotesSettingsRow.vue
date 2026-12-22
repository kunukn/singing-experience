<script setup lang="ts">
import type { ToneMode } from '@/composables/toneEngine'
import { CLEF_LABEL_KEYS, NOTES_TEMPO } from './notesConstants'

type Props = {
  /* True while a sequence is playing or paused — the selects stay locked so the
   * running timeline can't be changed underneath it. */
  isRunning: boolean
}

const props = defineProps<Props>()

const clefIndex = defineModel<number>('clefIndex', { required: true })
const bpm = defineModel<number>('bpm', { required: true })

const { t } = useI18n()

const clefOptions = computed(() =>
  CLEF_LABEL_KEYS.map((key, index) => ({
    label: t(`notes.clefLabels.${key}`),
    clef: key,
    value: index,
  })),
)

/* The tempo picker's Listen: the beat on its own, before the notes */
const beatPreview = useBeatPreview(() => bpm.value, NOTES_TEMPO.beatsPerBar)

const { setToneMode, warmUp } = useTonePlayer()
const { toneMode: storedToneMode } = storeToRefs(useToneModeStore())
const toneMode = computed<ToneMode>({
  get: () => storedToneMode.value,
  set: (mode) => {
    storedToneMode.value = mode
    setToneMode(mode)
    void warmUp().catch((error) =>
      debugLog('[Notes] warmUp on tone-mode change failed', error),
    )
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
    :class="{
      'mask-start': canScrollStart,
      'mask-end': canScrollEnd,
    }"
  >
    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('generic.clef')
      }}</label>
      <PrimeSelectButton
        v-model="clefIndex"
        :options="clefOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        :disabled="props.isRunning"
        size="small"
        :aria-label="t('generic.clef')"
      >
        <template #option="{ option }">
          <ClefOption :clef="option.clef" :label="option.label" />
        </template>
      </PrimeSelectButton>
    </div>

    <div class="settings-item">
      <label class="hidden text-sm text-(--p-text-muted-color) md:block">{{
        t('generic.tempo')
      }}</label>
      <TempoPicker
        v-model="bpm"
        :options="NOTES_TEMPO"
        :beatPreview="beatPreview"
        :disabled="props.isRunning"
        @listen="beatPreview.start"
      />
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

/* One row from md up: 6 columns so all three items (each col-span-2) sit side by side. */
.settings-row {
  @apply md:grid-cols-[repeat(6,auto)];
}
</style>
