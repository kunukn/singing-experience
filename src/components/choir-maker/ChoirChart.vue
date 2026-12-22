<script setup lang="ts">
import { useElementSize } from '@vueuse/core'

import {
  contentWidthFor,
  noteWithCentsLabel,
  pitchRangeForTake,
  timeTickStepMs,
} from '@/components/song-analyser/melodyMapGeometry'
import { formatClock } from '@/components/song-analyser/recorderFormat'
import { getGridMidis } from '@/utils/chartGrid'
import { midiToNoteLabel } from '@/utils/noteUtils'

import { NO_BEAT } from './beat'
import BeatGridLines from './BeatGridLines.vue'
import {
  BLOCK_OPACITY,
  CURVE_WIDTH_PX,
  UNCLEAR_DASH,
  UNCLEAR_OPACITY,
  UNCLEAR_WIDTH_PX,
} from './choirChartLines'
import {
  nameVoices,
  notesWithNames,
  type PlacedCurve,
  type PlacedNote,
  type PlacedSlide,
  type PlacedUnclear,
  soundingAt,
} from './choirHarmony'

/*
 * What all tracks sing on one chart, high notes at the top, each in its track's
 * colour: a curve for the voice itself, over a pale block for each note. Sound
 * with no clear pitch is a dotted line, so an empty place means silence.
 *
 * It has a time scale of its own: at the lanes' scale a note of a long
 * song would be a few pixels wide, so this one scrolls sideways instead.
 *
 * Plain elements rather than a canvas: the browser mirrors them for RTL, and a
 * moving playhead redraws nothing else.
 */
type Props = {
  notes: readonly PlacedNote[]
  /* Only to say what is sung there: the curves show them */
  slides: readonly PlacedSlide[]
  curves: readonly PlacedCurve[]
  unclear: readonly PlacedUnclear[]
  /* By slot */
  colors: readonly string[]
  /* By slot. Tracks that aren't heard step back. */
  heardSlots: readonly boolean[]
  durationMs: number
  playheadMs: number
  bpm: number
  label: string
  isLocked: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  seek: [ms: number]
}>()

const PLOT_HEIGHT_PX = 280
/* Share of its semitone a block fills, so notes a semitone apart stay apart */
const BLOCK_FILL = 0.85
const SILENT_OPACITY = 0.2
/* Fits "C♯4" at the size of a name, with a little air */
const NAME_WIDTH_PX = 24
const NAME_HEIGHT_PX = 12
/* Between the pointer and the label beside it */
const HOVER_LABEL_GAP_PX = 10
/* Turning the page leaves this share of it behind the playhead */
const PAGE_LEAD_IN = 1 / 8

const isRtl = useIsRtl()

const frame = useTemplateRef<HTMLElement>('frame')
const scroller = useTemplateRef<HTMLElement>('scroller')
const plot = useTemplateRef<HTMLElement>('plot')
const playhead = useTemplateRef<HTMLElement>('playhead')
const { width: plotWidth } = useElementSize(plot)

/* From every track, on or off, so the chart holds still as they are toggled */
const range = computed(() =>
  pitchRangeForTake(
    props.notes.map(({ midi }) => Math.round(midi)),
    Float32Array.from(props.curves.flatMap(({ midis }) => [...midis])),
  ),
)
const semitonePercent = computed(
  () => 100 / (range.value.midiMax - range.value.midiMin),
)
const topPercentOf = (midi: number) =>
  (range.value.midiMax - midi) * semitonePercent.value

const gridLines = computed(() =>
  getGridMidis(range.value.midiMin, range.value.midiMax, PLOT_HEIGHT_PX).map(
    (midi) => ({
      midi,
      label: midiToNoteLabel(midi).label,
      top: `${topPercentOf(midi)}%`,
    }),
  ),
)

const startPercentOf = (ms: number) => `${(ms / props.durationMs) * 100}%`

const opacityOf = (slot: number) =>
  props.heardSlots[slot] ? 1 : SILENT_OPACITY

const blocks = computed(() =>
  props.notes.map(({ slot, midi, startMs, endMs }) => ({
    slot,
    style: {
      insetInlineStart: startPercentOf(startMs),
      width: startPercentOf(endMs - startMs),
      top: `${topPercentOf(midi + BLOCK_FILL / 2)}%`,
      height: `${semitonePercent.value * BLOCK_FILL}%`,
      backgroundColor: props.colors[slot],
      opacity: opacityOf(slot) * BLOCK_OPACITY,
    },
  })),
)

const unclearLines = computed(() => {
  /* A track with no clear pitch anywhere has none to be placed at */
  const middleMidi = (range.value.midiMin + range.value.midiMax) / 2

  return props.unclear.map(({ slot, startMs, endMs, midi }) => ({
    slot,
    x1: startPercentOf(startMs),
    x2: startPercentOf(endMs),
    y: `${topPercentOf(midi ?? middleMidi)}%`,
    style: {
      stroke: props.colors[slot],
      strokeWidth: `${UNCLEAR_WIDTH_PX}px`,
      strokeDasharray: UNCLEAR_DASH,
      opacity: opacityOf(slot) * UNCLEAR_OPACITY,
    },
  }))
})

/* One unit wide for each ms and one high for each semitone. The strokes keep
 * their width when stretched. */
const curvesViewBox = computed(
  () => `0 0 ${props.durationMs} ${range.value.midiMax - range.value.midiMin}`,
)
const curvePaths = computed(() =>
  props.colors.flatMap((color, slot) => {
    const path = props.curves
      .filter((curve) => curve.slot === slot)
      .map(({ startMs, hopMs, midis }) => {
        const points = Array.from(midis, (midi, index) => {
          const x = startMs + index * hopMs
          const y = range.value.midiMax - midi

          return `${x.toFixed(0)} ${y.toFixed(2)}`
        })

        return `M${points.join('L')}`
      })
      .join('')
    if (!path) return []

    return {
      slot,
      path,
      style: {
        stroke: color,
        strokeWidth: `${CURVE_WIDTH_PX}px`,
        opacity: opacityOf(slot),
      },
    }
  }),
)

const names = computed(() =>
  notesWithNames(
    props.notes.filter(({ slot }) => props.heardSlots[slot]),
    {
      pxPerMs: plotWidth.value / props.durationMs,
      pxPerSemitone: (semitonePercent.value / 100) * PLOT_HEIGHT_PX,
      nameWidth: NAME_WIDTH_PX,
      nameHeight: NAME_HEIGHT_PX,
    },
  ).map(({ slot, midi, startMs }) => ({
    label: midiToNoteLabel(Math.round(midi)).label,
    style: {
      insetInlineStart: startPercentOf(startMs),
      top: `${topPercentOf(midi + BLOCK_FILL / 2)}%`,
      color: props.colors[slot],
    },
  })),
)

const ticks = computed(() => {
  const step = timeTickStepMs({
    durationMs: props.durationMs,
    contentWidth: plotWidth.value,
    isRtl: isRtl.value,
  })

  return Array.from(
    { length: Math.floor(props.durationMs / step) + 1 },
    (_, index) => index * step,
  )
})

function timeAt({ clientX }: MouseEvent) {
  const { left, right, width } = plot.value!.getBoundingClientRect()
  const distance = isRtl.value ? right - clientX : clientX - left
  const share = Math.min(1, Math.max(0, distance / width))

  return share * props.durationMs
}

function handleClick(event: MouseEvent) {
  if (!props.isLocked) emit('seek', timeAt(event))
}

/* Where a mouse or pen points: a moment, and a place inside the frame */
const hover = shallowRef<{
  ms: number
  x: number
  y: number
  isFlipped: boolean
} | null>(null)

/* A finger has no hover. Its tap moves the playhead, and the notes there are
 * named above the chart. */
function handlePointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch') return

  const { left, top, width } = frame.value!.getBoundingClientRect()
  const x = event.clientX - left
  hover.value = {
    ms: timeAt(event),
    x,
    y: event.clientY - top,
    isFlipped: x > width / 2,
  }
}

/* Highest first, as on the chart */
const hoverVoices = computed(() => {
  if (!hover.value) return []

  const isHeard = ({ slot }: { slot: number }) => props.heardSlots[slot]
  const voices = soundingAt(
    hover.value.ms,
    props.notes.filter(isHeard),
    props.slides.filter(isHeard),
    props.curves,
  )

  return nameVoices(voices)
    .toReversed()
    .map(({ slot, noteMidi, cents }) => ({
      slot,
      label: noteWithCentsLabel(noteMidi, cents),
    }))
})
/* In the far half it sits on the other side of the pointer, so it stays inside
 * the page */
const hoverLabelStyle = computed(() => {
  if (!hover.value) return {}

  const { x, y, isFlipped } = hover.value

  return {
    left: `${isFlipped ? x - HOVER_LABEL_GAP_PX : x + HOVER_LABEL_GAP_PX}px`,
    top: `${y - HOVER_LABEL_GAP_PX}px`,
    transform: `translate(${isFlipped ? '-100%' : '0'}, -100%)`,
  }
})

/* Turns the page once the playhead leaves it. Measured on screen, so it works
 * the same in both directions. */
function revealPlayhead() {
  if (!scroller.value || !playhead.value) return

  const page = scroller.value.getBoundingClientRect()
  const { left } = playhead.value.getBoundingClientRect()
  if (left >= page.left && left <= page.right) return

  const leadIn = page.width * PAGE_LEAD_IN
  const target = isRtl.value ? page.right - leadIn : page.left + leadIn
  scroller.value.scrollBy({ left: left - target })
}

watch(() => props.playheadMs, revealPlayhead, { flush: 'post' })
onMounted(revealPlayhead)
</script>

<template>
  <div class="flex gap-2 text-xs text-(--p-text-muted-color)">
    <div
      class="relative my-3 w-8 shrink-0 text-end"
      :style="{ height: `${PLOT_HEIGHT_PX}px` }"
      aria-hidden="true"
    >
      <span
        v-for="line in gridLines"
        :key="line.midi"
        class="absolute inset-x-0 -translate-y-1/2"
        :style="{ top: line.top }"
        >{{ line.label }}</span
      >
    </div>

    <div ref="frame" class="relative min-w-0 flex-1">
      <div
        ref="scroller"
        role="img"
        tabindex="0"
        :aria-label="label"
        class="overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-lg bg-(--p-surface-100) dark:bg-(--p-surface-800)"
        :class="{ 'cursor-pointer': !isLocked }"
        data-testid="choir-chart"
        @click="handleClick"
        @pointermove="handlePointerMove"
        @pointerleave="hover = null"
        @scroll.passive="hover = null"
      >
        <!-- The side padding fits half a time label -->
        <div class="px-4" :style="{ minWidth: 'max-content' }">
          <div
            ref="plot"
            class="relative my-3"
            :style="{
              height: `${PLOT_HEIGHT_PX}px`,
              minWidth: `${contentWidthFor(durationMs, 0)}px`,
            }"
          >
            <!-- Drawn again only when a note changes, not as the playhead moves -->
            <div
              v-memo="[
                gridLines,
                blocks,
                unclearLines,
                curvePaths,
                names,
                bpm,
                durationMs,
              ]"
              class="absolute inset-0"
            >
              <BeatGridLines
                v-if="bpm !== NO_BEAT"
                :bpm="bpm"
                :timelineMs="durationMs"
              />
              <div
                v-for="line in gridLines"
                :key="line.midi"
                class="absolute inset-x-0 h-px bg-(--p-surface-300) dark:bg-(--p-surface-600)"
                :style="{ top: line.top }"
              />
              <div
                v-for="(block, index) in blocks"
                :key="index"
                class="absolute min-h-0.5 rounded-xs"
                :style="block.style"
                :data-slot="block.slot"
                data-testid="choir-chart-note"
              />
              <svg
                class="pointer-events-none absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
                aria-hidden="true"
              >
                <line
                  v-for="(line, index) in unclearLines"
                  :key="index"
                  :x1="line.x1"
                  :x2="line.x2"
                  :y1="line.y"
                  :y2="line.y"
                  :style="line.style"
                  :data-slot="line.slot"
                  data-testid="choir-chart-unclear"
                />
              </svg>
              <svg
                class="pointer-events-none absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
                :viewBox="curvesViewBox"
                preserveAspectRatio="none"
                fill="none"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  v-for="curve in curvePaths"
                  :key="curve.slot"
                  :d="curve.path"
                  vector-effect="non-scaling-stroke"
                  :style="curve.style"
                  :data-slot="curve.slot"
                  data-testid="choir-chart-curve"
                />
              </svg>
              <span
                v-for="(name, index) in names"
                :key="index"
                class="choir-chart-name pointer-events-none absolute -translate-y-full text-[10px] leading-3 font-semibold whitespace-nowrap"
                :style="name.style"
                data-testid="choir-chart-name"
                >{{ name.label }}</span
              >
            </div>
            <div
              v-if="playheadMs <= durationMs"
              ref="playhead"
              class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-(--p-text-color) rtl:translate-x-1/2"
              :style="{ insetInlineStart: startPercentOf(playheadMs) }"
              data-testid="choir-chart-playhead"
            />
            <div
              v-if="hover"
              class="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-(--p-text-muted-color) rtl:translate-x-1/2"
              :style="{ insetInlineStart: startPercentOf(hover.ms) }"
            />
          </div>
          <div class="relative mb-2 h-4 tabular-nums" aria-hidden="true">
            <span
              v-for="ms in ticks"
              :key="ms"
              class="absolute -translate-x-1/2 rtl:translate-x-1/2"
              :style="{ insetInlineStart: startPercentOf(ms) }"
              >{{ formatClock(ms) }}</span
            >
          </div>
        </div>
      </div>
      <ul
        v-if="hoverVoices.length > 0"
        class="pointer-events-none absolute z-10 rounded bg-(--p-content-background) px-2 py-1 whitespace-nowrap text-(--p-text-color) tabular-nums shadow-md"
        :style="hoverLabelStyle"
        data-testid="choir-chart-hover"
      >
        <li
          v-for="{ slot, label: voiceLabel } in hoverVoices"
          :key="slot"
          class="flex items-center gap-2"
        >
          <span
            class="size-2 rounded-full"
            :style="{ backgroundColor: colors[slot] }"
          />
          <span dir="ltr">{{ voiceLabel }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
/* A halo in the chart's own colour, so a name stays readable where a curve or a
 * grid line runs through it. Several shadows, as one alone is too faint. */
.choir-chart-name {
  --halo: 0 0 2px var(--p-surface-100);
  text-shadow: var(--halo), var(--halo), var(--halo), var(--halo);
}

:global(.p-dark .choir-chart-name) {
  --halo: 0 0 2px var(--p-surface-800);
}
</style>
