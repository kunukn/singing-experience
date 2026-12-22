<script setup lang="ts">
import {
  canTrimLayer,
  keptSpan,
  keptWindow,
  LARGE_NUDGE_MS,
  moveLayer,
  NUDGE_MS,
  trimLayer,
} from './layerTiming'
import type { LayerTiming } from './layers'
import { useLaneDrag } from './useLaneDrag'
import type { LayerSound } from './useLayerSounds'

/*
 * One track on the timeline: its waveform, a block around the part that plays,
 * and a handle at each end of it. Drag the block to move the sound, a handle to
 * trim it. The wave is drawn whole, with the cut parts greyed, so it shows what
 * the handles can open back up to.
 */
type Props = {
  timing: LayerTiming
  sound: LayerSound
  timelineMs: number
  color: string
  isOn: boolean
  isLocked: boolean
  /* "Track 1", to name the block */
  name: string
  formatSeconds: (ms: number) => string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /* On the way, while dragging */
  preview: [timing: LayerTiming]
  /* Where it was let go */
  commit: [timing: LayerTiming]
  /* The drag was called off */
  cancel: []
}>()

type Grip = 'move' | 'start' | 'end'

const { t } = useI18n()
const isRtl = useIsRtl()

const lane = useTemplateRef<HTMLElement>('lane')

const durationMs = computed(() => props.sound.durationMs)
const kept = computed(() => keptWindow(props.timing.trim, durationMs.value))
const span = computed(() => keptSpan(props.timing, durationMs.value))
const canTrim = computed(() => canTrimLayer(durationMs.value))

const percentOf = (ms: number, wholeMs: number) => `${(ms / wholeMs) * 100}%`

const waveStyle = computed(() => ({
  insetInlineStart: percentOf(props.timing.offsetMs, props.timelineMs),
  width: percentOf(durationMs.value, props.timelineMs),
}))
const blockStyle = computed(() => ({
  insetInlineStart: percentOf(span.value.startMs, props.timelineMs),
  width: percentOf(span.value.endMs - span.value.startMs, props.timelineMs),
  borderColor: props.color,
}))
/* Outside the block, so a short one keeps room to be grabbed by */
const handleStyle = computed(() => ({
  start: {
    insetInlineEnd: percentOf(
      props.timelineMs - span.value.startMs,
      props.timelineMs,
    ),
    backgroundColor: props.color,
  },
  end: {
    insetInlineStart: percentOf(span.value.endMs, props.timelineMs),
    backgroundColor: props.color,
  },
}))

/* The wave as one shape, mirrored around the middle: hundreds of bars would be
 * hundreds of elements. One unit wide for each peak, 100 high. */
const wavePath = computed(() => {
  const { peaks } = props.sound
  const top = peaks.map(
    (peak, index) => `${index + 0.5} ${50 - Math.max(1, peak * 42)}`,
  )
  const bottom = peaks
    .map((peak, index) => `${index + 0.5} ${50 + Math.max(1, peak * 42)}`)
    .toReversed()

  return `M0 50 L${top.join(' L')} L${peaks.length} 50 L${bottom.join(' L')} Z`
})
/* Physical sides: the whole drawing is flipped for RTL afterwards */
const keptClip = computed(
  () =>
    `inset(0 ${percentOf(durationMs.value - kept.value.endMs, durationMs.value)} 0 ${percentOf(kept.value.startMs, durationMs.value)})`,
)

/* The timing after moving a grip by `deltaMs` from where it was in `from` */
function shifted(from: LayerTiming, grip: Grip, deltaMs: number) {
  if (grip === 'move') {
    return moveLayer(from, durationMs.value, from.offsetMs + deltaMs)
  }

  const window = keptWindow(from.trim, durationMs.value)
  const edgeMs = grip === 'start' ? window.startMs : window.endMs

  return trimLayer(from, durationMs.value, grip, edgeMs + deltaMs)
}

function useGrip(grip: Grip) {
  /* The timing as the drag began, so clamping on the way never adds up */
  let from: LayerTiming | null = null

  const drag = useLaneDrag({
    lane: () => lane.value,
    onDrag: (share) => {
      from ??= props.timing
      emit('preview', shifted(from, grip, share * props.timelineMs))
    },
    onDrop: () => {
      from = null
      emit('commit', props.timing)
    },
    onCancel: () => {
      from = null
      emit('cancel')
    },
  })

  function handleKeydown(event: KeyboardEvent) {
    if (props.isLocked) return

    const isForward = event.key === (isRtl.value ? 'ArrowLeft' : 'ArrowRight')
    const isBack = event.key === (isRtl.value ? 'ArrowRight' : 'ArrowLeft')
    if (!isForward && !isBack) return

    event.preventDefault()
    const step = event.shiftKey ? LARGE_NUDGE_MS : NUDGE_MS
    emit('commit', shifted(props.timing, grip, isForward ? step : -step))
  }

  return {
    ...drag,
    pointerdown: (event: PointerEvent) => {
      if (!props.isLocked) drag.pointerdown(event)
    },
    keydown: handleKeydown,
  }
}

const moveListeners = useGrip('move')
const edges = [
  {
    edge: 'start',
    listeners: useGrip('start'),
    labelKey: 'voiceEffects.trimStart',
  },
  { edge: 'end', listeners: useGrip('end'), labelKey: 'voiceEffects.trimEnd' },
] as const
</script>

<template>
  <div
    ref="lane"
    class="absolute inset-0"
    :class="{ 'opacity-35': !isOn }"
    :data-on="isOn"
    data-testid="layer-sound"
  >
    <div class="pointer-events-none absolute inset-y-0" :style="waveStyle">
      <svg
        class="size-full rtl:-scale-x-100"
        :viewBox="`0 0 ${sound.peaks.length} 100`"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          :d="wavePath"
          class="fill-(--p-surface-300) dark:fill-(--p-surface-600)"
        />
      </svg>
      <svg
        class="absolute inset-0 size-full rtl:-scale-x-100"
        :style="{ clipPath: keptClip }"
        :viewBox="`0 0 ${sound.peaks.length} 100`"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path :d="wavePath" :fill="color" />
      </svg>
    </div>

    <div
      role="slider"
      :tabindex="isLocked ? -1 : 0"
      class="absolute inset-y-0 touch-pan-y border-y-2 select-none"
      :class="
        isLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
      "
      :style="blockStyle"
      :aria-label="t('voiceLayers.move', { track: name })"
      :aria-valuenow="timing.offsetMs"
      :aria-valuemin="-kept.startMs"
      :aria-valuemax="timelineMs"
      :aria-valuetext="formatSeconds(timing.offsetMs)"
      :aria-disabled="isLocked"
      data-testid="layer-block"
      v-on="moveListeners"
    />
    <template v-if="canTrim">
      <div
        v-for="{ edge, listeners, labelKey } in edges"
        :key="edge"
        role="slider"
        :tabindex="isLocked ? -1 : 0"
        class="absolute inset-y-0 grid w-3 touch-pan-y place-items-center select-none before:absolute before:inset-y-0"
        :class="[
          edge === 'start'
            ? 'rounded-s-md before:-start-3 before:end-0'
            : 'rounded-e-md before:start-0 before:-end-3',
          isLocked ? 'cursor-default' : 'cursor-ew-resize',
        ]"
        :style="handleStyle[edge]"
        :aria-label="`${name}: ${t(labelKey)}`"
        :aria-valuenow="Math.round(kept[`${edge}Ms`])"
        :aria-valuemin="0"
        :aria-valuemax="Math.round(durationMs)"
        :aria-valuetext="formatSeconds(kept[`${edge}Ms`])"
        :aria-disabled="isLocked"
        :data-testid="`layer-trim-${edge}`"
        v-on="listeners"
      >
        <span class="h-4 w-0.5 rounded-full bg-(--p-content-background)" />
      </div>
    </template>
  </div>
</template>
