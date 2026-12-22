<script setup lang="ts">
import { useElementSize } from '@vueuse/core'

import {
  contentWidthFor,
  pitchRangeFor,
  timeTickStepMs,
} from '@/components/song-analyser/melodyMapGeometry'
import { formatClock } from '@/components/song-analyser/recorderFormat'
import { getGridMidis } from '@/utils/chartGrid'
import { midiToNoteLabel } from '@/utils/noteUtils'

import { NO_BEAT } from './beat'
import BeatGridLines from './BeatGridLines.vue'
import type { PlacedSlide, PlacedUnclear, StripedNote } from './choirHarmony'

/*
 * All tracks' notes on one chart, high notes at the top, each in its track's
 * colour. A slide is a slanted line, and sound with no clear pitch a thin faint
 * one, so an empty place means silence.
 *
 * It has a time scale of its own: at the lanes' scale a note of a long
 * song would be a few pixels wide, so this one scrolls sideways instead.
 *
 * Plain elements rather than a canvas: the browser mirrors them for RTL, and a
 * moving playhead redraws nothing else.
 */
type Props = {
  notes: readonly StripedNote[]
  slides: readonly PlacedSlide[]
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
const HEARD_OPACITY = 0.9
const SILENT_OPACITY = 0.2
/* Sound with no clear pitch, compared with a note of the same track */
const UNCLEAR_OPACITY = 0.5
const SLIDE_WIDTH_PX = 4
const UNCLEAR_WIDTH_PX = 2
/* Turning the page leaves this share of it behind the playhead */
const PAGE_LEAD_IN = 1 / 8

const isRtl = useIsRtl()

const scroller = useTemplateRef<HTMLElement>('scroller')
const plot = useTemplateRef<HTMLElement>('plot')
const playhead = useTemplateRef<HTMLElement>('playhead')
const { width: plotWidth } = useElementSize(plot)

/* From every track, on or off, so the chart holds still as they are toggled */
const range = computed(() =>
  pitchRangeFor(
    [
      ...props.notes.map(({ midi }) => midi),
      ...props.slides.flatMap(({ midi, endMidi }) => [midi, endMidi]),
    ].map(Math.round),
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
  props.heardSlots[slot] ? HEARD_OPACITY : SILENT_OPACITY

const blocks = computed(() =>
  props.notes.map(
    ({ slot, midi, startMs, endMs, stripeIndex, stripeCount }) => {
      const stripeHeight = (semitonePercent.value * BLOCK_FILL) / stripeCount
      const rowTop = topPercentOf(midi + BLOCK_FILL / 2)

      return {
        slot,
        style: {
          insetInlineStart: startPercentOf(startMs),
          width: startPercentOf(endMs - startMs),
          top: `${rowTop + stripeIndex * stripeHeight}%`,
          height: `${stripeHeight}%`,
          backgroundColor: props.colors[slot],
          opacity: opacityOf(slot),
        },
      }
    },
  ),
)

const lines = computed(() => {
  /* A track with no clear pitch anywhere has none to be placed at */
  const middleMidi = (range.value.midiMin + range.value.midiMax) / 2

  return [
    ...props.unclear.map(({ midi, ...stretch }) => ({
      ...stretch,
      kind: 'unclear',
      midi: midi ?? middleMidi,
      endMidi: midi ?? middleMidi,
      width: UNCLEAR_WIDTH_PX,
      opacity: opacityOf(stretch.slot) * UNCLEAR_OPACITY,
    })),
    ...props.slides.map((slide) => ({
      ...slide,
      kind: 'slide',
      width: SLIDE_WIDTH_PX,
      opacity: opacityOf(slide.slot),
    })),
  ].map((line) => ({
    kind: line.kind,
    slot: line.slot,
    x1: startPercentOf(line.startMs),
    x2: startPercentOf(line.endMs),
    y1: `${topPercentOf(line.midi)}%`,
    y2: `${topPercentOf(line.endMidi)}%`,
    style: {
      stroke: props.colors[line.slot],
      strokeWidth: `${line.width}px`,
      opacity: line.opacity,
    },
  }))
})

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

function handleClick(event: MouseEvent) {
  if (props.isLocked || !plot.value) return

  const { left, right, width } = plot.value.getBoundingClientRect()
  const distance = isRtl.value ? right - event.clientX : event.clientX - left
  const share = Math.min(1, Math.max(0, distance / width))
  emit('seek', share * props.durationMs)
}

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

    <div
      ref="scroller"
      role="img"
      tabindex="0"
      :aria-label="label"
      class="min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-lg bg-(--p-surface-100) dark:bg-(--p-surface-800)"
      :class="{ 'cursor-pointer': !isLocked }"
      data-testid="choir-chart"
      @click="handleClick"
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
            v-memo="[gridLines, blocks, lines, bpm, durationMs]"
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
                v-for="(line, index) in lines"
                :key="index"
                :x1="line.x1"
                :x2="line.x2"
                :y1="line.y1"
                :y2="line.y2"
                :style="line.style"
                :data-kind="line.kind"
                :data-slot="line.slot"
                data-testid="choir-chart-line"
              />
            </svg>
          </div>
          <div
            v-if="playheadMs <= durationMs"
            ref="playhead"
            class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-(--p-text-color) rtl:translate-x-1/2"
            :style="{ insetInlineStart: startPercentOf(playheadMs) }"
            data-testid="choir-chart-playhead"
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
  </div>
</template>
