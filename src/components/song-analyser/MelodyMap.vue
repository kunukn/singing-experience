<script setup lang="ts">
import { useEventListener, useResizeObserver, useTimeoutFn } from '@vueuse/core'

import { getGridMidis } from '@/utils/chartGrid'
import { resolveCssColor, withAlpha } from '@/utils/cssColor'
import { midiToNoteLabel } from '@/utils/noteUtils'
import {
  directionalCleanColor,
  directionalTextColor,
} from '@/utils/pitchColors'

import {
  contentWidthFor,
  contentXToTime,
  noteNameX,
  noteWithCentsLabel,
  pitchRangeForTake,
  scrollLeftToReveal,
  startScrollLeft,
  timeTickStepMs,
  timeToContentX,
  type MapNote,
  type MapWindow,
  type TimeAxis,
} from './melodyMapGeometry'
import { frameIndexAt, frameTimeMs, type PitchTrack } from './pitchTrack'

const MAP_HEIGHT_PX = 280
/* Space for the time labels, kept clear of the lowest notes. */
const TIME_AXIS_HEIGHT_PX = 22
const PADDING_TOP_PX = 8
/* Enough for "C#4" at the label size without touching the first note. */
const NOTE_LABEL_WIDTH_PX = 34
/* Half a "10:00" label, so the first and last labels aren't cut off at the edge. */
const TIME_LABEL_HALF_WIDTH_PX = 14
const TIME_TICK_MARK_HEIGHT_PX = 4
const NOTE_FILL_OPACITY = 0.6
const PITCH_LINE_WIDTH_PX = 1.5
/* A touch wider than the sung line, which is drawn over it, so the step shows
 * where the two meet. */
const TARGET_LINE_WIDTH_PX = 2.5
/* Blocks stay visible even in a wide range, where a semitone is only a few px. */
const MIN_NOTE_HEIGHT_PX = 4
const NOTE_CORNER_RADIUS_PX = 4
const LABEL_FONT = '11px system-ui, sans-serif'
const LABEL_HEIGHT_PX = 16
/* A note's name inside the chart, the same size as in ChoirChart */
const NOTE_NAME_FONT = '600 10px system-ui, sans-serif'
const NOTE_NAME_HEIGHT_PX = 10
const NOTE_NAME_GAP_PX = 2
/* Around each letter, so a name stays readable where a line runs through it. */
const NOTE_NAME_HALO_PX = 1.5
const LABEL_BACKING_OPACITY = 0.85
/* Dims a trimmed-off part enough to read as cut, not so much its notes vanish. */
const CUT_PART_OPACITY = 0.7
/* Gap between the pointer and the note label beside it. */
const HOVER_LABEL_GAP_PX = 8
/* Between the label's bottom and a mouse pointer: just above it. The label grows
 * upwards, so a two-line label clears the pointer too. */
const MOUSE_LABEL_GAP_Y_PX = 6
/* Clears a fingertip, which would otherwise cover a label beside the tap. */
const TOUCH_LABEL_GAP_Y_PX = 24
/* A fingertip is about 10 mm across, and note blocks can be 4 px tall, so a tap
 * this close to a note counts as on it. */
const TOUCH_HIT_TOLERANCE_PX = 16
/* A mouse this close to the target line counts as on it: a few px either side
 * of its stroke. */
const MOUSE_LINE_HIT_TOLERANCE_PX = 6
/* Long enough to read, gone before it gets in the way. */
const TAP_LABEL_MS = 3000

type Props = {
  durationMs: number
  /* Gives the time of each pitchLine frame */
  track: PitchTrack
  /* Pitch per track frame, as MIDI; NaN when unvoiced */
  pitchLine: Float32Array
  /* Where each frame is moved to, as MIDI; NaN where nothing is moved */
  targetLine?: Float32Array | null
  notes: MapNote[]
  playheadMs: number
  ariaLabel: string
  /* Shades the time outside it, for a take trimmed to this part */
  keepWindow?: MapWindow | null
  /* The label for a note under the pointer; one line per \n. Defaults to the
   * note and its cents, "G♯3 +7¢". */
  noteLabel?: (note: MapNote) => string
  /* Semitones added to the note names down the side, for a take played in
   * another key: the notes stay where they were sung, the names say what is
   * heard. */
  labelShift?: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  seek: [timeMs: number]
}>()

const { t } = useI18n()
const isRtl = useIsRtl()
const { isDark } = useDarkMode()

const scrollerElement = useTemplateRef<HTMLDivElement>('scrollerElement')
const canvasElement = useTemplateRef<HTMLCanvasElement>('canvasElement')

const viewportWidth = ref(0)
type NoteHit = { note: MapNote; x: number; y: number }
type Point = { x: number; y: number }

/* Touch has no hover, so a tap shows the label for a moment instead. */
const hover = shallowRef<(NoteHit & { isTouch: boolean }) | null>(null)
/* Read at pointerdown: Safari's click doesn't reliably say what was used. */
let lastPointerType = 'mouse'

const { start: startTapLabelTimer, stop: stopTapLabelTimer } = useTimeoutFn(
  () => {
    hover.value = null
  },
  TAP_LABEL_MS,
  { immediate: false },
)

const contentWidth = computed(() =>
  contentWidthFor(props.durationMs, viewportWidth.value),
)
const timeAxis = computed<TimeAxis>(() => ({
  durationMs: props.durationMs,
  contentWidth: contentWidth.value,
  isRtl: isRtl.value,
}))
const pitchRange = computed(() =>
  pitchRangeForTake(
    props.notes.map((note) => note.midi),
    props.pitchLine,
  ),
)

const hoverLabel = computed(() => {
  if (!hover.value) return ''

  const { note } = hover.value

  return (
    props.noteLabel?.(note) ?? noteWithCentsLabel(note.midi, note.centsFromGrid)
  )
})

/* The label flips to the left in the right half, so it stays inside the map:
 * past its edge it would widen the page and bring up a scrollbar. */
const hoverLabelStyle = computed(() => {
  if (!hover.value) return {}

  const { x, y, isTouch } = hover.value
  const isFlipped = x > viewportWidth.value / 2

  return {
    left: `${isFlipped ? x - HOVER_LABEL_GAP_PX : x + HOVER_LABEL_GAP_PX}px`,
    top: `${y - (isTouch ? TOUCH_LABEL_GAP_Y_PX : MOUSE_LABEL_GAP_Y_PX)}px`,
    transform: `translate(${isFlipped ? '-100%' : '0'}, -100%)`,
  }
})

function midiToY(midi: number): number {
  const { midiMin, midiMax } = pitchRange.value
  const plotHeight = MAP_HEIGHT_PX - TIME_AXIS_HEIGHT_PX - PADDING_TOP_PX

  return (
    PADDING_TOP_PX + plotHeight * (1 - (midi - midiMin) / (midiMax - midiMin))
  )
}

function semitoneHeight(): number {
  return Math.abs(midiToY(1) - midiToY(0))
}

function noteBlockHeight(): number {
  return Math.max(MIN_NOTE_HEIGHT_PX, semitoneHeight() - 2)
}

function formatTime(ms: number): string {
  const totalSeconds = Math.round(ms / 1000)
  const seconds = String(totalSeconds % 60).padStart(2, '0')

  return `${Math.floor(totalSeconds / 60)}:${seconds}`
}

let drawRequest: number | null = null

function requestDraw() {
  if (drawRequest !== null) return

  drawRequest = requestAnimationFrame(() => {
    drawRequest = null
    draw()
  })
}

function drawGrid(context: CanvasRenderingContext2D, width: number) {
  const { midiMin, midiMax } = pitchRange.value

  context.strokeStyle = resolveCssColor('--p-content-border-color', '#888888')
  context.lineWidth = 1

  for (const midi of getGridMidis(midiMin, midiMax, MAP_HEIGHT_PX)) {
    const y = midiToY(midi)

    context.beginPath()
    context.moveTo(0, y)
    context.lineTo(width, y)
    context.stroke()
  }
}

/* Kept inside the map at the very top */
function noteLabelY(midi: number): number {
  return Math.max(LABEL_HEIGHT_PX / 2, midiToY(midi))
}

/* Drawn after the notes, on a backing, so a long note can't hide its own label. */
function drawNoteLabels(context: CanvasRenderingContext2D, width: number) {
  const { midiMin, midiMax } = pitchRange.value
  const labelColor = resolveCssColor('--p-text-muted-color', '#888888')
  const backing = withAlpha(
    resolveCssColor('--p-content-background', '#ffffff'),
    LABEL_BACKING_OPACITY,
  )
  const labelLeft = isRtl.value ? width - NOTE_LABEL_WIDTH_PX : 0

  context.font = LABEL_FONT
  context.textBaseline = 'middle'
  context.textAlign = 'center'

  for (const midi of getGridMidis(midiMin, midiMax, MAP_HEIGHT_PX)) {
    const y = noteLabelY(midi)

    context.fillStyle = backing
    context.fillRect(
      labelLeft,
      y - LABEL_HEIGHT_PX / 2,
      NOTE_LABEL_WIDTH_PX,
      LABEL_HEIGHT_PX,
    )
    context.fillStyle = labelColor
    context.fillText(
      midiToNoteLabel(midi + (props.labelShift ?? 0)).label,
      labelLeft + NOTE_LABEL_WIDTH_PX / 2,
      y,
    )
  }
}

function drawTimeAxis(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
) {
  const axis = timeAxis.value
  const axisTop = MAP_HEIGHT_PX - TIME_AXIS_HEIGHT_PX
  const labelY = axisTop + TIME_AXIS_HEIGHT_PX / 2 + 2
  const step = timeTickStepMs(axis)

  context.fillStyle = resolveCssColor('--p-text-muted-color', '#888888')
  context.strokeStyle = resolveCssColor('--p-content-border-color', '#888888')
  context.lineWidth = 1
  context.font = LABEL_FONT
  context.textBaseline = 'middle'
  context.textAlign = 'center'

  for (let timeMs = 0; timeMs <= axis.durationMs; timeMs += step) {
    const x = timeToContentX(timeMs, axis) - scrollLeft
    if (x < -TIME_LABEL_HALF_WIDTH_PX || x > width + TIME_LABEL_HALF_WIDTH_PX) {
      continue
    }

    context.beginPath()
    context.moveTo(x, axisTop)
    context.lineTo(x, axisTop + TIME_TICK_MARK_HEIGHT_PX)
    context.stroke()

    context.fillText(
      formatTime(timeMs),
      Math.max(
        TIME_LABEL_HALF_WIDTH_PX,
        Math.min(width - TIME_LABEL_HALF_WIDTH_PX, x),
      ),
      labelY,
    )
  }
}

function drawNotes(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
) {
  const axis = timeAxis.value
  const height = noteBlockHeight()

  for (const note of props.notes) {
    const startX = timeToContentX(note.startMs, axis) - scrollLeft
    const endX = timeToContentX(note.endMs, axis) - scrollLeft
    const left = Math.min(startX, endX)
    const right = Math.max(startX, endX)
    if (right < 0 || left > width) continue

    context.fillStyle = directionalCleanColor(
      note.centsFromGrid,
      isDark.value,
      NOTE_FILL_OPACITY,
    )
    context.beginPath()
    context.roundRect(
      left,
      midiToY(note.midi) - height / 2,
      Math.max(2, right - left),
      height,
      NOTE_CORNER_RADIUS_PX,
    )
    context.fill()
  }
}

function drawLine(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
  line: Float32Array,
) {
  const { track } = props
  const axis = timeAxis.value
  const firstTime = contentXToTime(scrollLeft, axis)
  const lastTime = contentXToTime(scrollLeft + width, axis)
  const from = Math.max(
    0,
    frameIndexAt(track, Math.min(firstTime, lastTime)) - 1,
  )
  const to = Math.min(
    track.frameCount - 1,
    frameIndexAt(track, Math.max(firstTime, lastTime)) + 1,
  )

  context.lineJoin = 'round'
  context.beginPath()

  let isDrawing = false
  for (let frame = from; frame <= to; frame++) {
    const midi = line[frame]
    if (Number.isNaN(midi)) {
      isDrawing = false
      continue
    }

    const x = timeToContentX(frameTimeMs(track, frame), axis) - scrollLeft
    const y = midiToY(midi)
    if (isDrawing) {
      context.lineTo(x, y)
    } else {
      context.moveTo(x, y)
      isDrawing = true
    }
  }

  context.stroke()
}

/* Drawn after the lines, which would otherwise run through the names. */
function drawNoteNames(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
) {
  const axis = timeAxis.value
  const height = noteBlockHeight()
  const { midiMin, midiMax } = pitchRange.value
  const axisLabelYs = getGridMidis(midiMin, midiMax, MAP_HEIGHT_PX).map(
    noteLabelY,
  )

  context.font = NOTE_NAME_FONT
  context.textBaseline = 'alphabetic'
  context.textAlign = isRtl.value ? 'right' : 'left'
  context.strokeStyle = resolveCssColor('--p-content-background', '#ffffff')
  context.lineWidth = NOTE_NAME_HALO_PX * 2
  context.lineJoin = 'round'

  for (const note of props.notes) {
    const startX = timeToContentX(note.startMs, axis) - scrollLeft
    const endX = timeToContentX(note.endMs, axis) - scrollLeft
    const blockLeft = Math.min(startX, endX)
    const blockRight = Math.max(startX, endX)
    if (blockRight < 0 || blockLeft > width) continue

    const y = midiToY(note.midi) - height / 2 - NOTE_NAME_GAP_PX
    /* The labels down the side are drawn over the names, so a name keeps clear
     * of them. Between two labels it can use their column too. */
    const isBesideAxisLabel = axisLabelYs.some(
      (labelY) =>
        y > labelY - LABEL_HEIGHT_PX / 2 &&
        y - NOTE_NAME_HEIGHT_PX < labelY + LABEL_HEIGHT_PX / 2,
    )
    const inset = isBesideAxisLabel ? NOTE_LABEL_WIDTH_PX : NOTE_NAME_HALO_PX
    const { label } = midiToNoteLabel(note.midi + (props.labelShift ?? 0))
    const x = noteNameX({
      blockLeft,
      blockRight,
      plotLeft: isRtl.value ? 0 : inset,
      plotRight: isRtl.value ? width - inset : width,
      /* Measured, as "F3" fits blocks that "G♯3" doesn't */
      nameWidth: context.measureText(label).width,
      isRtl: isRtl.value,
    })
    if (x === null) continue

    context.strokeText(label, x, y)
    context.fillStyle = directionalTextColor(note.centsFromGrid, isDark.value)
    context.fillText(label, x, y)
  }
}

/* A wash over the time outside the kept part, so it reads as cut away while
 * its notes stay visible beneath. */
function drawCutParts(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
) {
  const kept = props.keepWindow
  if (!kept) return

  const axis = timeAxis.value
  const plotHeight = MAP_HEIGHT_PX - TIME_AXIS_HEIGHT_PX
  context.fillStyle = withAlpha(
    resolveCssColor('--p-content-background', '#ffffff'),
    CUT_PART_OPACITY,
  )

  for (const [fromMs, toMs] of [
    [0, kept.startMs],
    [kept.endMs, axis.durationMs],
  ]) {
    if (toMs <= fromMs) continue

    const fromX = timeToContentX(fromMs, axis) - scrollLeft
    const toX = timeToContentX(toMs, axis) - scrollLeft
    const left = Math.max(0, Math.min(fromX, toX))
    const right = Math.min(width, Math.max(fromX, toX))
    if (right > left) context.fillRect(left, 0, right - left, plotHeight)
  }
}

function drawPlayhead(
  context: CanvasRenderingContext2D,
  scrollLeft: number,
  width: number,
) {
  const x = timeToContentX(props.playheadMs, timeAxis.value) - scrollLeft
  /* The note labels are painted over the playhead, so inside their column it
   * would show only as short bars between the labels. */
  const plotLeft = isRtl.value ? 0 : NOTE_LABEL_WIDTH_PX
  const plotRight = isRtl.value ? width - NOTE_LABEL_WIDTH_PX : width
  if (x < plotLeft || x > plotRight) return

  context.strokeStyle = resolveCssColor('--p-primary-color', '#888888')
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(x, 0)
  context.lineTo(x, MAP_HEIGHT_PX - TIME_AXIS_HEIGHT_PX)
  context.stroke()
}

function draw() {
  const canvas = canvasElement.value
  const scroller = scrollerElement.value
  const context = canvas?.getContext('2d')
  if (!canvas || !scroller || !context) return

  const width = viewportWidth.value
  const dpr = window.devicePixelRatio || 1
  const pixelWidth = Math.round(width * dpr)
  const pixelHeight = Math.round(MAP_HEIGHT_PX * dpr)

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.clearRect(0, 0, width, MAP_HEIGHT_PX)

  const { scrollLeft } = scroller

  drawGrid(context, width)

  /* A rare reading outside the range stops at the plot's edge, so it can never
   * run through the time labels. */
  context.save()
  context.beginPath()
  context.rect(0, 0, width, MAP_HEIGHT_PX - TIME_AXIS_HEIGHT_PX)
  context.clip()
  drawNotes(context, scrollLeft, width)
  if (props.targetLine) {
    /* Violet says "what", not "how in tune", so it keeps off the pitch hues;
     * the darker shade on light surfaces, the lighter on dark. */
    context.strokeStyle = resolveCssColor(
      isDark.value ? '--p-violet-400' : '--p-violet-600',
      '#888888',
    )
    context.lineWidth = TARGET_LINE_WIDTH_PX
    drawLine(context, scrollLeft, width, props.targetLine)
  }
  context.strokeStyle = resolveCssColor('--p-text-color', '#888888')
  context.lineWidth = PITCH_LINE_WIDTH_PX
  drawLine(context, scrollLeft, width, props.pitchLine)
  drawNoteNames(context, scrollLeft, width)
  drawCutParts(context, scrollLeft, width)
  context.restore()

  drawTimeAxis(context, scrollLeft, width)
  drawPlayhead(context, scrollLeft, width)
  drawNoteLabels(context, width)
}

function pointerToContentX(event: MouseEvent): number {
  const scroller = scrollerElement.value!
  const bounds = scroller.getBoundingClientRect()

  return event.clientX - bounds.left + scroller.scrollLeft
}

/* The note nearest the pointer in pitch, among those within the given distances
 * of it in pitch and time. */
function findNoteAt(
  event: MouseEvent,
  tolerance: { pitchPx: number; timePx: number },
): NoteHit | null {
  const scroller = scrollerElement.value
  if (!scroller) return null

  const contentX = pointerToContentX(event)
  const timeMs = contentXToTime(contentX, timeAxis.value)
  const slackMs = Math.abs(
    contentXToTime(contentX + tolerance.timePx, timeAxis.value) - timeMs,
  )
  const bounds = scroller.getBoundingClientRect()
  const y = event.clientY - bounds.top

  let nearest: MapNote | null = null
  let nearestDistance = tolerance.pitchPx
  for (const candidate of props.notes) {
    if (
      timeMs < candidate.startMs - slackMs ||
      timeMs > candidate.endMs + slackMs
    ) {
      continue
    }

    const distance = Math.abs(midiToY(candidate.midi) - y)
    if (distance <= nearestDistance) {
      nearest = candidate
      nearestDistance = distance
    }
  }

  return nearest ? { note: nearest, x: event.clientX - bounds.left, y } : null
}

function distanceToSegment(
  point: Point,
  start: Point,
  end: Point,
): { distance: number; ratio: number } {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  /* How far along the segment the nearest point is, 0 at start, 1 at end */
  const ratio =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) /
              lengthSquared,
          ),
        )

  return {
    distance: Math.hypot(
      point.x - (start.x + ratio * dx),
      point.y - (start.y + ratio * dy),
    ),
    ratio,
  }
}

/* The note the target line is on, nearest the pointer. Its steps from one note
 * to the next run outside the blocks, so they need a hit test of their own; a
 * step belongs to whichever note the pointer is nearer. */
function findNoteOnTargetLine(
  event: MouseEvent,
  tolerancePx: number,
): NoteHit | null {
  const line = props.targetLine
  const scroller = scrollerElement.value
  if (!line || !scroller) return null

  const { track } = props
  const axis = timeAxis.value
  const bounds = scroller.getBoundingClientRect()
  const pointer = { x: pointerToContentX(event), y: event.clientY - bounds.top }
  const timeMs = contentXToTime(pointer.x, axis)
  const slackMs = Math.abs(
    contentXToTime(pointer.x + tolerancePx, axis) - timeMs,
  )
  const from = Math.max(0, frameIndexAt(track, timeMs - slackMs) - 1)
  const to = Math.min(
    track.frameCount - 1,
    frameIndexAt(track, timeMs + slackMs) + 1,
  )

  const framePoint = (frame: number): Point => ({
    x: timeToContentX(frameTimeMs(track, frame), axis),
    y: midiToY(line[frame]),
  })

  let nearestFrame = -1
  let nearestDistance = tolerancePx
  for (let frame = from; frame < to; frame++) {
    if (Number.isNaN(line[frame]) || Number.isNaN(line[frame + 1])) continue

    const { distance, ratio } = distanceToSegment(
      pointer,
      framePoint(frame),
      framePoint(frame + 1),
    )
    if (distance <= nearestDistance) {
      nearestDistance = distance
      nearestFrame = ratio < 0.5 ? frame : frame + 1
    }
  }
  if (nearestFrame < 0) return null

  const frameMs = frameTimeMs(track, nearestFrame)
  const note = props.notes.find(
    (candidate) =>
      candidate.midi === line[nearestFrame] &&
      frameMs >= candidate.startMs &&
      frameMs <= candidate.endMs,
  )

  return note ? { note, x: event.clientX - bounds.left, y: pointer.y } : null
}

function halfNoteRowPx(): number {
  return Math.max(MIN_NOTE_HEIGHT_PX, semitoneHeight()) / 2
}

function handlePointerDown(event: PointerEvent) {
  lastPointerType = event.pointerType
}

function handleClick(event: MouseEvent) {
  emit('seek', contentXToTime(pointerToContentX(event), timeAxis.value))

  if (lastPointerType !== 'touch') return

  const hit =
    findNoteAt(event, {
      pitchPx: Math.max(halfNoteRowPx(), TOUCH_HIT_TOLERANCE_PX),
      timePx: TOUCH_HIT_TOLERANCE_PX,
    }) ?? findNoteOnTargetLine(event, TOUCH_HIT_TOLERANCE_PX)
  if (!hit) {
    stopTapLabelTimer()
    hover.value = null

    return
  }

  /* Above the note's block rather than the fingertip, which may sit beside it. */
  hover.value = { ...hit, y: midiToY(hit.note.midi), isTouch: true }
  startTapLabelTimer()
}

function handlePointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch') return

  const hit =
    findNoteAt(event, { pitchPx: halfNoteRowPx(), timePx: 0 }) ??
    findNoteOnTargetLine(event, MOUSE_LINE_HIT_TOLERANCE_PX)
  hover.value = hit ? { ...hit, isTouch: false } : null
}

/* A finger "leaves" as it lifts, just before the tap's click. */
function handlePointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'touch') hover.value = null
}

function handleScroll() {
  requestDraw()
  /* The label is placed against the viewport, so it would drift off its note. */
  if (hover.value?.isTouch) {
    stopTapLabelTimer()
    hover.value = null
  }
}

useResizeObserver(scrollerElement, ([entry]) => {
  viewportWidth.value = entry.contentRect.width
  requestDraw()
})

useEventListener(scrollerElement, 'scroll', handleScroll, { passive: true })

onMounted(() => {
  const scroller = scrollerElement.value
  if (!scroller) return

  viewportWidth.value = scroller.clientWidth
  nextTick(() => {
    scroller.scrollLeft = startScrollLeft(
      contentWidth.value,
      viewportWidth.value,
      isRtl.value,
    )
    requestDraw()
  })
})

onBeforeUnmount(() => {
  if (drawRequest !== null) cancelAnimationFrame(drawRequest)
})

watch(
  () => props.playheadMs,
  (playheadMs) => {
    const scroller = scrollerElement.value
    if (scroller) {
      const target = scrollLeftToReveal(
        timeToContentX(playheadMs, timeAxis.value),
        scroller.scrollLeft,
        viewportWidth.value,
        isRtl.value,
      )
      if (target !== null) scroller.scrollLeft = target
    }

    requestDraw()
  },
)

watch(
  [
    () => props.durationMs,
    () => props.track,
    () => props.pitchLine,
    () => props.targetLine,
    () => props.notes,
    () => props.keepWindow,
    () => props.labelShift,
    isRtl,
    isDark,
  ],
  requestDraw,
)
</script>

<template>
  <div class="relative" data-testid="melody-map">
    <div
      ref="scrollerElement"
      dir="ltr"
      tabindex="0"
      role="img"
      :aria-label="ariaLabel"
      class="cursor-pointer overflow-x-auto overflow-y-hidden rounded-lg border border-(--p-content-border-color) bg-(--p-content-background)"
      @click="handleClick"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerleave="handlePointerLeave"
    >
      <div
        :style="{ width: `${contentWidth}px`, height: `${MAP_HEIGHT_PX}px` }"
      >
        <canvas
          ref="canvasElement"
          class="sticky start-0 block"
          :style="{ width: `${viewportWidth}px`, height: `${MAP_HEIGHT_PX}px` }"
        />
      </div>
    </div>
    <div
      v-if="hover"
      dir="auto"
      class="pointer-events-none absolute z-10 rounded bg-(--p-content-background) px-2 py-1 text-xs whitespace-pre text-(--p-text-color) shadow-md"
      :style="hoverLabelStyle"
      data-testid="melody-map-tooltip"
      :data-touch="hover.isTouch"
    >
      {{ hoverLabel }}
    </div>
  </div>
</template>
