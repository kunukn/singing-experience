<script setup lang="ts">
import type { PitchLaneDetection } from '@/components/pitch-detector/pitchLanes'
import type { SoundLevel } from '@/components/song-analyser/voiceVolume'
import { VOICE_RANGES } from '@/constants/voiceRanges'
import VoiceTunerDisplay from './VoiceTunerDisplay.vue'

/*
 * The pitch detector's readout and how loud you sing: a quick "which note am I
 * singing?" check on a phone. No Start button — "See my voice" is the switch,
 * and both toggles share their stored state with every other page.
 */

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
  rawLevel: singleLevel,
  rawPeakLevel: singlePeakLevel,
} = useIdlePreview({
  isGameActive: computed(() => false),
  isEnabled: isSinglePreviewEnabled,
  /* Same noise-spike guard as the duet below. The readout samples only every
   * 50 ms (VoiceTunerDisplay), so an ungated spike frame that happened to be
   * sampled would stay on screen for the whole sample, not one frame. */
  rejectSpikes: true,
})

const {
  lowDetection,
  highDetection,
  rawLevel: duetLevel,
  rawPeakLevel: duetPeakLevel,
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

/* One microphone, so one level, also with two singers */
const soundLevel = computed<SoundLevel>(() =>
  isDuetActive.value
    ? { rms: duetLevel.value, peak: duetPeakLevel.value }
    : { rms: singleLevel.value, peak: singlePeakLevel.value },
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
</script>

<template>
  <VoiceTunerDisplay
    v-model:isPreviewEnabled="isPreviewEnabled"
    v-model:isDuetEnabled="isDuetEnabled"
    :laneDetections="laneDetections"
    :soundLevel="soundLevel"
    :micPermission="micPermission"
  />
</template>
