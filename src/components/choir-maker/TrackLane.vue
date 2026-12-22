<script setup lang="ts">
import {
  canTrimTrack,
  keptSpan,
  keptWindow,
  LARGE_NUDGE_MS,
  movePart,
  NUDGE_MS,
  partPosition,
  partRange,
  trackParts,
  trimTrack,
} from './trackTiming'
import type { TrackTiming } from './tracks'
import { useLaneDrag } from './useLaneDrag'
import type { TrackSound } from './useTrackSounds'

/*
 * One track on the timeline: its waveform, a block around the part that plays,
 * and a handle at each end of it. Drag the block to move the sound, a handle to
 * trim it. What the handles cut is drawn greyed, so it shows what they can open
 * back up to.
 *
 * A split track has a block for each part. Dragging one takes those after it
 * along.
 */
type Props = {
  timing: TrackTiming
  sound: TrackSound
  timelineMs: number
  color: string
  isOn: boolean
  isLocked: boolean
  /* The part the row's buttons move */
  selectedPart: number
  /* "Track 1", to name the handles */
  name: string
  /* "Track 1, part 2", to name a block */
  partName: (partIndex: number) => string
  formatSeconds: (ms: number) => string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /* On the way, while dragging */
  preview: [timing: TrackTiming]
  /* Where it was let go */
  commit: [timing: TrackTiming]
  /* The drag was called off */
  cancel: []
  selectPart: [partIndex: number]
}>()

type Grip = 'move' | 'start' | 'end'

const { t } = useI18n()
const isRtl = useIsRtl()

const lane = useTemplateRef<HTMLElement>('lane')

const durationMs = computed(() => props.sound.durationMs)
const kept = computed(() => keptWindow(props.timing.trim, durationMs.value))
const span = computed(() => keptSpan(props.timing, durationMs.value))
const parts = computed(() => trackParts(props.timing, durationMs.value))
const canTrim = computed(() => canTrimTrack(durationMs.value))

const percentOf = (ms: number, wholeMs: number) => `${(ms / wholeMs) * 100}%`

const blocks = computed(() =>
  parts.value.map(({ startMs, endMs, offsetMs }, index) => {
    const position = partPosition(props.timing, index)
    const range = partRange(props.timing, durationMs.value, index)
    const isSelected = parts.value.length > 1 && index === props.selectedPart

    return {
      position,
      min: Math.round(range.min),
      max: Math.round(range.max),
      isSelected,
      style: {
        insetInlineStart: percentOf(offsetMs + startMs, props.timelineMs),
        width: percentOf(endMs - startMs, props.timelineMs),
        borderColor: props.color,
        /* The line at a split. In the wave's colour it would be lost in it. */
        borderInlineStartColor: 'var(--p-text-color)',
        backgroundColor: isSelected
          ? `color-mix(in srgb, ${props.color} 25%, transparent)`
          : undefined,
      },
    }
  }),
)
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
/* The same wave for each stretch of the take, showing only that stretch: the
 * parts that play, and what is trimmed off before and after them */
const waves = computed(() => {
  const { startMs, endMs } = kept.value
  const stretches = [
    { ...parts.value[0], startMs: 0, endMs: startMs, isKept: false },
    {
      ...parts.value.at(-1)!,
      startMs: endMs,
      endMs: durationMs.value,
      isKept: false,
    },
    ...parts.value.map((part) => ({ ...part, isKept: true })),
  ]

  return stretches
    .filter((stretch) => stretch.endMs > stretch.startMs)
    .map((stretch) => ({
      isKept: stretch.isKept,
      style: {
        insetInlineStart: percentOf(stretch.offsetMs, props.timelineMs),
        width: percentOf(durationMs.value, props.timelineMs),
        /* Physical sides: the drawing is flipped for RTL afterwards */
        clipPath: `inset(0 ${percentOf(durationMs.value - stretch.endMs, durationMs.value)} 0 ${percentOf(stretch.startMs, durationMs.value)})`,
      },
    }))
})

/* The timing after moving a grip by `deltaMs` from where it was in `from` */
function shifted(
  from: TrackTiming,
  grip: Grip,
  partIndex: number,
  deltaMs: number,
) {
  if (grip === 'move') {
    return movePart(
      from,
      durationMs.value,
      partIndex,
      partPosition(from, partIndex) + deltaMs,
    )
  }

  const window = keptWindow(from.trim, durationMs.value)
  const edgeMs = grip === 'start' ? window.startMs : window.endMs

  return trimTrack(from, durationMs.value, grip, edgeMs + deltaMs)
}

/* Only the blocks say which part they are; the handles have no use for it */
const partOf = (element: HTMLElement) => Number(element.dataset.part ?? 0)

/* One grip for all blocks, so a redraw on the way can't lose the drag */
function useGrip(grip: Grip) {
  let pressedPart = 0
  /* The timing as the drag began, so clamping on the way never adds up */
  let from: TrackTiming | null = null

  const drag = useLaneDrag({
    lane: () => lane.value,
    onPress: (target) => (pressedPart = partOf(target)),
    onDrag: (share) => {
      if (!from) {
        from = props.timing
        if (grip === 'move') emit('selectPart', pressedPart)
      }
      emit(
        'preview',
        shifted(from, grip, pressedPart, share * props.timelineMs),
      )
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
    const partIndex = partOf(event.currentTarget as HTMLElement)
    if (grip === 'move') emit('selectPart', partIndex)
    emit(
      'commit',
      shifted(props.timing, grip, partIndex, isForward ? step : -step),
    )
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
    data-testid="track-sound"
  >
    <svg
      v-for="({ isKept, style }, index) in waves"
      :key="index"
      class="pointer-events-none absolute inset-y-0 h-full rtl:-scale-x-100"
      :style="style"
      :viewBox="`0 0 ${sound.peaks.length} 100`"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        :d="wavePath"
        :class="{
          'fill-(--p-surface-300) dark:fill-(--p-surface-600)': !isKept,
        }"
        :fill="isKept ? color : undefined"
      />
    </svg>

    <div
      v-for="({ position, min, max, isSelected, style }, index) in blocks"
      :key="index"
      role="slider"
      :tabindex="isLocked ? -1 : 0"
      class="absolute inset-y-0 touch-pan-y border-y-2 select-none"
      :class="[
        isLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing',
        { 'border-s-2': index > 0 },
      ]"
      :style="style"
      :aria-label="t('choirMaker.move', { track: partName(index) })"
      :aria-valuenow="position"
      :aria-valuemin="min"
      :aria-valuemax="max"
      :aria-valuetext="formatSeconds(position)"
      :aria-disabled="isLocked"
      :aria-current="isSelected || undefined"
      :data-part="index"
      data-testid="track-block"
      v-on="moveListeners"
      @click="!isLocked && emit('selectPart', index)"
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
        :data-testid="`track-trim-${edge}`"
        v-on="listeners"
      >
        <span class="h-4 w-0.5 rounded-full bg-(--p-content-background)" />
      </div>
    </template>
  </div>
</template>
