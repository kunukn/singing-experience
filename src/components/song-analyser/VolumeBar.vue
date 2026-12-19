<script setup lang="ts">
import { useRafFn } from '@vueuse/core'

import {
  createVolumeMeter,
  GOOD_ZONE_END,
  GOOD_ZONE_START,
  type SoundLevel,
  type VolumeAdvice,
} from './voiceVolume'

const {
  level,
  isSinging,
  isHintInline = false,
} = defineProps<{
  level: SoundLevel
  /* A note is heard, so a low level is quiet singing and not silence */
  isSinging: boolean
  /* The hint beside the bar instead of below it, for a screen with no height
   * to spare. The label and the hint get equal columns, so the bar stays on
   * the centre line. A narrow screen keeps the hint below: the bar needs the
   * width. */
  isHintInline?: boolean
}>()

const { t } = useI18n()
const labelId = useId()

const meter = createVolumeMeter()
const percent = ref(0)
const advice = ref<VolumeAdvice | null>(null)

/* Every frame, not on each new level: the bar also falls by itself */
useRafFn(() => {
  const reading = meter.update({ ...level, isSinging }, performance.now())
  /* 1 decimal, under a pixel of the bar, so a still bar doesn't render */
  percent.value = Math.round(reading.ratio * 1000) / 10
  advice.value = reading.advice
})

const adviceText = computed<Record<VolumeAdvice, string>>(() => ({
  tooQuiet: t('songAnalyser.volume.tooQuiet'),
  tooLoud: t('songAnalyser.volume.tooLoud'),
}))
const hint = computed(() =>
  advice.value ? adviceText.value[advice.value] : '',
)

/* The waveform's own colours, and the no-sound hint's orange. Not the pitch
 * colours: the cents meter right below uses those. */
const fillClass = computed(() => {
  if (advice.value === 'tooLoud') return 'bg-(--p-orange-400)'
  if (percent.value < GOOD_ZONE_START * 100) {
    return 'bg-(--p-text-muted-color)'
  }

  return 'bg-(--p-primary-color)'
})
const goodZoneStyle = {
  insetInlineStart: `${GOOD_ZONE_START * 100}%`,
  width: `${(GOOD_ZONE_END - GOOD_ZONE_START) * 100}%`,
}
</script>

<template>
  <div
    class="mx-auto grid w-full max-w-sm grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-sm"
    :class="
      isHintInline && 'sm:max-w-3xl sm:grid-cols-[1fr_minmax(0,12.5rem)_1fr]'
    "
    data-testid="volume-bar"
    :data-advice="advice ?? 'none'"
  >
    <span :id="labelId" :class="isHintInline && 'sm:text-end'">{{
      t('songAnalyser.volume.label')
    }}</span>
    <!-- Not a native <meter>: it can't show where the good zone is, and each
         browser draws it its own way -->
    <div
      class="relative h-3 overflow-hidden rounded-full bg-(--p-surface-200) dark:bg-(--p-surface-700)"
      role="meter"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(percent)"
      :aria-valuetext="hint || undefined"
      :aria-labelledby="labelId"
      data-testid="volume-bar-meter"
    >
      <span
        class="absolute inset-y-0 bg-(--p-primary-color)/25"
        :style="goodZoneStyle"
      />
      <span
        class="absolute inset-y-0 start-0"
        :class="fillClass"
        :style="{ width: `${percent}%` }"
      />
    </div>
    <!-- Not a live region: a screen reader would talk into the mic. Both
         hints are stacked out of sight, so the line keeps its height. -->
    <p
      class="col-span-2 grid text-center text-(--p-text-muted-color)"
      :class="isHintInline && 'sm:col-span-1 sm:text-start'"
    >
      <span
        v-for="sizer in adviceText"
        :key="sizer"
        class="invisible col-start-1 row-start-1"
        aria-hidden="true"
      >
        {{ sizer }}
      </span>
      <span class="col-start-1 row-start-1" data-testid="volume-bar-hint">
        {{ hint }}
      </span>
    </p>
  </div>
</template>
