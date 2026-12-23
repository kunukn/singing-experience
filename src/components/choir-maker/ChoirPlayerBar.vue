<script setup lang="ts">
import { formatClock } from '@/components/song-analyser/recorderFormat'

/* Plays all the tracks together. The slider that goes with it is the ruler
 * above the tracks, in line with them. */
type Props = {
  /* All tracks are playing, not one alone */
  isPlaying: boolean
  canPlay: boolean
  playheadMs: number
  /* Where the last sound ends */
  endMs: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  togglePlay: []
  playFromStart: []
}>()

const { t } = useI18n()

const timeLabel = computed(() =>
  t('songAnalyser.recordingTime', {
    elapsed: formatClock(props.playheadMs),
    /* A take can run past the other tracks while it is recorded */
    max: formatClock(Math.max(props.endMs, props.playheadMs)),
  }),
)
/* The triangle's weight sits left of its box: 1px right looks centred.
 * Physical, not logical: the icon points right in RTL too. */
const playIconClass = computed(() =>
  props.isPlaying ? undefined : 'translate-x-px',
)
</script>

<template>
  <div class="flex items-center gap-3">
    <PrimeButton
      :icon="isPlaying ? 'pi pi-pause' : 'pi pi-play'"
      :iconClass="playIconClass"
      :aria-label="t(isPlaying ? 'generic.pause' : 'generic.play')"
      :disabled="!canPlay"
      size="small"
      severity="success"
      rounded
      data-testid="choir-maker-play"
      :data-playing="isPlaying"
      @click="emit('togglePlay')"
    />
    <PrimeButton
      icon="pi pi-replay"
      :aria-label="t('songAnalyser.playFromStart')"
      :disabled="!canPlay"
      size="small"
      severity="secondary"
      text
      rounded
      class="-ms-2"
      data-testid="choir-maker-play-from-start"
      @click="emit('playFromStart')"
    />
    <span
      class="text-sm whitespace-nowrap text-(--p-text-muted-color) tabular-nums"
      data-testid="choir-maker-time"
      >{{ timeLabel }}</span
    >
  </div>
</template>
