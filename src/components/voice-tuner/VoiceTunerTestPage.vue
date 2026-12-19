<script setup lang="ts">
import type { PitchLaneDetection } from '@/components/pitch-detector/pitchLanes'
import type { SoundLevel } from '@/components/song-analyser/voiceVolume'
import VoiceTunerDisplay from './VoiceTunerDisplay.vue'

/* Developer harness for VoiceTunerPage: the same display, fed by simulated
 * singers instead of the microphone, so both readouts can be driven with no
 * mic, no permission prompt and no second singer in the room. */

/* The shared "See your voice" setting, kept as-is so the toggle behaves exactly
 * as it does on the live page. */
const { isPreviewEnabled } = useSettings()

/* A plain ref, not useDuetMode: the harness must not write syng.duetEnabled,
 * which every real page reads. */
const isDuetEnabled = ref(false)

/* The two starting notes straddle the C4 split the live page uses, so both
 * readouts fill as soon as "Two singers" goes on. */
const { visibleSingers } = useSimulatedSingers({
  isPreviewEnabled,
  isDuetEnabled,
  low: { label: 'Singer A (low)', note: 'G', octave: 3 },
  high: { label: 'Singer B (high)', note: 'D', octave: 5 },
})

/* As on the live page: two readouts only while "See your voice" is on too */
const laneDetections = computed<PitchLaneDetection[]>(() => {
  const singers = isPreviewEnabled.value
    ? visibleSingers.value
    : visibleSingers.value.slice(0, 1)

  return singers.map(({ laneId, detection }) => ({
    laneId,
    noteInfo: detection.noteInfo.value,
    frequency: detection.frequency.value,
    clarity: detection.clarity.value,
    isClean: detection.isClean.value,
  }))
})

/* A sine's peak over its RMS: √2 */
const SINE_CREST_FACTOR = Math.SQRT2

/* Two voices of different pitch add up by power, as one mic hears them */
const soundLevel = computed<SoundLevel>(() => {
  const rms = Math.hypot(
    ...visibleSingers.value.map(({ detection }) => detection.level.value),
  )

  return { rms, peak: rms * SINE_CREST_FACTOR }
})
</script>

<template>
  <div class="flex flex-1 flex-col items-center gap-8 pb-4">
    <VoiceTunerDisplay
      v-model:isPreviewEnabled="isPreviewEnabled"
      v-model:isDuetEnabled="isDuetEnabled"
      :laneDetections="laneDetections"
      :soundLevel="soundLevel"
      micPermission="granted"
    />

    <div class="flex w-full max-w-3xl flex-col gap-2">
      <SimulatedSingerControls
        v-for="singer in visibleSingers"
        :key="singer.laneId"
        :singer="singer"
      />
    </div>
  </div>
</template>
