<script setup lang="ts">
import PitchReadoutRow from '@/components/pitch-detector/PitchReadoutRow.vue'
import type { PitchLaneDetection } from '@/components/pitch-detector/pitchLanes'
import { programControls } from '@/constants/programControls'
import { VOICE_RANGES } from '@/constants/voiceRanges'

/*
 * The pitch detector's readout and nothing else: a quick "which note am I
 * singing?" check on a phone. No Start button — "See my voice" is the switch,
 * and both toggles share their stored state with every other page.
 */

const { t } = useI18n()

const { isPreviewEnabled } = useSettings()
const { isDuetEnabled } = useDuetMode()

/* Two singers splits the mic at the middle of a range, and there is no range
 * to pick here: "Men & Women" (C3–C5) splits at C4, between a comfortable male
 * and a comfortable female octave. */
const DUET_RANGE = VOICE_RANGES.find(
  (range) => range.labelKey === 'voiceRanges.duet',
)!

const isDuetActive = computed(
  () => isDuetEnabled.value && isPreviewEnabled.value,
)

/* Exactly one detector holds the microphone, as on the pitch detector */
const isSinglePreviewEnabled = computed(
  () => isPreviewEnabled.value && !isDuetEnabled.value,
)

const isDuetMicEnabled = computed({
  get: () => isDuetActive.value,
  /* useDuetPitchDetection writes false back here when permission is denied */
  set: (enabled) => {
    if (!enabled) isDuetEnabled.value = false
  },
})

const {
  micPermission: singleMicPermission,
  rawNoteInfo,
  rawIsClean,
  rawFrequency,
  rawClarity,
} = useIdlePreview({
  isGameActive: computed(() => false),
  isEnabled: isSinglePreviewEnabled,
})

const {
  lowDetection,
  highDetection,
  micPermission: duetMicPermission,
} = useDuetPitchDetection({
  isEnabled: isDuetMicEnabled,
  midiMin: DUET_RANGE.midiMin,
  midiMax: DUET_RANGE.midiMax,
  /* Same noise-spike guard as the pitch detector's duet */
  rejectSpikes: true,
})

const micPermission = computed(() =>
  isDuetActive.value ? duetMicPermission.value : singleMicPermission.value,
)

const laneDetections = computed<PitchLaneDetection[]>(() => {
  if (isDuetActive.value) {
    return [
      { ...lowDetection.value, laneId: 'low' },
      { ...highDetection.value, laneId: 'high' },
    ]
  }

  return [
    {
      laneId: 'low',
      noteInfo: rawNoteInfo.value,
      frequency: rawFrequency.value,
      clarity: rawClarity.value,
      isClean: rawIsClean.value,
    },
  ]
})

const isReadoutVisible = computed(
  () => isPreviewEnabled.value && micPermission.value === 'granted',
)

/* A blocked mic disables both toggles, so the hint can't point at them then */
const hint = computed(() =>
  micPermission.value === 'denied'
    ? t('errors.microphoneDenied')
    : t('generic.turnOnPreview', {
        toggle: t(programControls.seeMyVoice.labelKey),
      }),
)
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-8"
    data-testid="voice-tuner"
  >
    <div class="flex flex-wrap items-center justify-center gap-2 sm:gap-4">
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
    </div>

    <!-- The hint and the readouts share one cell, and the readouts hide with
         `invisible`, so turning "See my voice" on moves nothing -->
    <div class="grid w-full max-w-md place-items-center">
      <PitchReadoutRow
        class="[grid-area:1/1]"
        :class="isReadoutVisible ? 'visible' : 'invisible'"
        :laneDetections="laneDetections"
        :isVisible="isReadoutVisible"
        isStacked
      />
      <p
        v-if="!isReadoutVisible"
        class="text-center text-(--p-text-muted-color) [grid-area:1/1]"
      >
        {{ hint }}
      </p>
    </div>
  </div>
</template>
