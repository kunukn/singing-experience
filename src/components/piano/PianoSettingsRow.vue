<script setup lang="ts">
import type { AccidentalStyle } from '@/composables/accidentalStyle'
import type { ToneMode } from '@/composables/toneEngine'
import type { ToneLabelMode } from '@/composables/toneLabelMode'
import { useMediaQuery } from '@vueuse/core'

type Props = {
  /* Both mic toggles lock out once permission was refused. Matches the shape of
   * useIdlePreview's micPermission — useMicrophonePermission keeps its own
   * alias private, so the union is spelled out here. */
  micPermission: PermissionState | null
}
defineProps<Props>()

const rangeIndex = defineModel<number>('rangeIndex', { required: true })
const toneLabelMode = defineModel<ToneLabelMode>('toneLabelMode', {
  required: true,
})
const accidentalStyle = defineModel<AccidentalStyle>('accidentalStyle', {
  required: true,
})
const isPreviewEnabled = defineModel<boolean>('isPreviewEnabled', {
  required: true,
})
const isDuetEnabled = defineModel<boolean>('isDuetEnabled', { required: true })
const areKeyboardHintsVisible = defineModel<boolean>(
  'areKeyboardHintsVisible',
  {
    required: true,
  },
)
const isNoteLogVisible = defineModel<boolean>('isNoteLogVisible', {
  required: true,
})

/* The chips are only ever drawn where a physical keyboard exists (see keyChar
 * in PianoDisplay), so on touch the toggle would be a no-op control. */
const isCoarsePointer = useMediaQuery('(pointer: coarse)')

/* The same switch the keyboard's ribbon reads — and the pitch detector's chart
 * ribbon with it, since the flag is one key across the app. */
const { isVoiceTypeRibbonVisible } = useVoiceTypeRibbon()

const { t } = useI18n()

const toneLabelModeOptions = useToneLabelModeOptions()

/* Tone-mode selector — mirrors PitchDetectorDisplay. Re-warm the AudioContext
 * inside the user-gesture frame so iOS Safari doesn't silently refuse a later
 * resume. */
const { setToneMode, warmUp } = useTonePlayer()
const { toneMode: storedToneMode } = storeToRefs(useToneModeStore())
const toneMode = computed<ToneMode>({
  get: () => storedToneMode.value,
  set: (mode) => {
    storedToneMode.value = mode
    setToneMode(mode)
    void warmUp().catch((error) =>
      debugLog('[TonePlayer] warmUp on tone-mode change failed', error),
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
    :class="{ 'mask-start': canScrollStart, 'mask-end': canScrollEnd }"
  >
    <div class="settings-item">
      <label
        class="hidden text-end text-sm text-(--p-text-muted-color) md:block"
        >{{ t('generic.voiceRange') }}</label
      >
      <VoiceRangeSelect v-model:rangeIndex="rangeIndex" />
    </div>

    <div class="settings-item">
      <label
        class="hidden text-end text-sm text-(--p-text-muted-color) md:block md:min-w-22.5"
        >{{ t('sounds.toneSound') }}</label
      >
      <ToneModeSelect v-model="toneMode" />
    </div>

    <div class="settings-item">
      <label
        class="hidden text-end text-sm text-(--p-text-muted-color) md:block"
        >{{ t('generic.toneLabels') }}</label
      >
      <PrimeSelectButton
        v-model="toneLabelMode"
        :options="toneLabelModeOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        size="small"
        :aria-label="t('generic.toneLabels')"
      />
    </div>

    <div class="settings-item">
      <label
        class="hidden text-end text-sm text-(--p-text-muted-color) md:block"
        >{{ t('notes.accidentals') }}</label
      >
      <PrimeSelectButton
        v-model="accidentalStyle"
        :options="ACCIDENTAL_STYLE_OPTIONS"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        size="small"
        :aria-label="t('notes.accidentals')"
        data-testid="piano-accidentals"
      />
    </div>

    <!-- The toggles share one item: ToggleIconButton prints its own label from
         md up (icon-only below), so the item's label track stays empty — the
         placeholder div keeps the subgrid pairs aligned with the other items.

         Three labelled toggles (plus the icon-only voice-types and note-log
         ones) are the widest thing in the row, and every item shares the
         subgrid's columns, so wherever the cluster sits it sizes those columns
         for every other row too. It comes last in the DOM so it can take the
         space the other four leave over:
         - md: its own full-width row, content from column 2. Sitting in one
           column pair pinned that column for the voice range and tone-label
           rows too — in the kl locale that pushed the row past the viewport
           at 768px.
         - lg: columns 3–6 of the second row, beside the accidentals. Spread
           over four narrow columns it barely widens them; in row 1 next to the
           two selects it overflowed the row at 1024px and squeezed the voice
           range label into wrapping. The placeholder goes, so the cluster
           starts under the tone-sound label. It may wrap (lg only — on the
           mobile scroller wrapping would stack every toggle): in kl the
           cluster alone is ~630px and the row still outgrew 1024px. -->
    <div class="settings-item md:col-span-full lg:col-span-4">
      <div class="lg:hidden" />
      <div
        class="flex items-center gap-2 md:col-[2/-1] md:justify-self-start lg:col-[1/-1] lg:flex-wrap"
      >
        <ToggleIconButton
          v-model="isPreviewEnabled"
          control="seeMyVoice"
          :disabled="micPermission === 'denied'"
        />

        <ToggleIconButton
          v-model="isDuetEnabled"
          control="duet"
          :disabled="!isPreviewEnabled || micPermission === 'denied'"
        />

        <ToggleIconButton
          v-if="!isCoarsePointer"
          v-model="areKeyboardHintsVisible"
          control="keyHints"
        />

        <ToggleIconButton
          v-model="isVoiceTypeRibbonVisible"
          control="voiceTypes"
        />

        <ToggleIconButton v-model="isNoteLogVisible" control="noteLog" />
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference '@/style.css';

/*
 * Four control items (each col-span-2) plus the toggle cluster, which fills
 * whatever the controls leave: 2 per row at md with the cluster on its own row,
 * 3 per row from lg with the cluster spanning the rest of row 2 (col-span-4).
 * Fitting more sooner would push the whole document into a horizontal
 * scrollbar — the piano's items are wider than the guitar row's, which manages
 * 4 per row at lg.
 *
 * There is deliberately no single-row layout on wide screens: all five items in
 * one line stretched the row far wider than the keyboard beneath it.
 *
 * Every track is `auto`, never `1fr`: the row is content-sized (md:w-auto), so a
 * grid of `1fr` tracks resolves one shared flex fraction from the widest control
 * and stretches all the others to match it — the narrow tone/accidental button
 * pairs would sit in columns as wide as the voice-range select, leaving a gap
 * between each control and the next item's label. `auto` still aligns a column
 * down the rows; it just stops columns matching each other.
 */
.settings-row {
  @apply md:grid-cols-[repeat(4,auto)];
  @apply lg:grid-cols-[repeat(6,auto)];
}
</style>
