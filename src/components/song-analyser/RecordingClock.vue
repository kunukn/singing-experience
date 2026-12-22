<script setup lang="ts">
import { MAX_RECORDING_MS } from '@/components/song-analyser/useVoiceRecorder'

import { formatClock } from './recorderFormat'

/* From here on the clock turns orange, so the stop at the limit is no surprise */
const WARN_FROM_MS = MAX_RECORDING_MS - 10_000

const props = defineProps<{
  elapsedMs: number
}>()

const { t } = useI18n()

const elapsedMs = computed(() =>
  Math.min(MAX_RECORDING_MS, Math.max(0, props.elapsedMs)),
)
const isNearLimit = computed(() => elapsedMs.value >= WARN_FROM_MS)
const label = computed(() =>
  t('songAnalyser.recordingTime', {
    elapsed: formatClock(elapsedMs.value),
    max: formatClock(MAX_RECORDING_MS),
  }),
)
</script>

<template>
  <span
    role="timer"
    class="flex items-center gap-2 text-sm tabular-nums"
    :class="
      isNearLimit ? 'text-(--app-orange-text)' : 'text-(--p-text-muted-color)'
    "
    :data-near-limit="isNearLimit"
  >
    <span
      class="size-2.5 rounded-full bg-(--p-red-500) motion-safe:animate-pulse"
      aria-hidden="true"
    />
    {{ label }}
  </span>
</template>
