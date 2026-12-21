<script setup lang="ts">
import {
  NOTE_HEAD_RADIUS_X,
  NOTE_HEAD_RADIUS_Y,
  drawNoteBuddy,
  noteBuddyColors,
} from '@/components/note-rush/noteRushSprites'
import { isNaturalMidi } from '@/components/notes/notesScales'
import {
  CHART_LABEL_ACTIVE,
  CHART_LABEL_BASE,
  CHART_LABEL_INACTIVE,
} from '@/constants/chartStyles'
import { TONE_CLICK_HIGHLIGHT_DURATION_MS } from '@/constants/toneConstants'
import { getGridMidis } from '@/utils/chartGrid'
import { resolveCssColor, withAlpha } from '@/utils/cssColor'
import type { MidiNoteLabel, NoteName } from '@/utils/noteUtils'
import { midiToNoteLabel, noteToFrequency } from '@/utils/noteUtils'
import { cleanPitchColor } from '@/utils/pitchColors'
import {
  PITCH_LINE_STYLE,
  drawPitchLine,
  resolveEffectiveMidi,
  type PitchLineWave,
} from '@/utils/pitchLineRenderer'
import {
  DOT_SWELL_PX,
  HIT_NOTE_MS,
  LOUDNESS_EASE_MS,
  WAVE_PERIOD_MS,
  createVoiceTrail,
  easeToward,
  hitNoteScale,
  lineThickness,
  voiceStrength,
  waveAmplitude,
  wavelengthForMidi,
} from './singToneEffects'
import SingToneTargetFeedback from './SingToneTargetFeedback.vue'
import { SING_TONE_PREVIEW_DURATION_S } from './useSingTone'

type Props = {
  targetMidi: number | null
  currentMidi: number | null
  currentFrequency?: number | null
  /* How loud the singer is, RMS 0–1 */
  voiceLevel?: number
  midiMin: number
  midiMax: number
  isSingingCorrectNote: boolean
  holdProgress: number
  /* The target tone is sounding and the mic is ignored: not yet the singer's
   * turn, so the note waits instead of asking to be sung */
  isDeaf?: boolean
  /* Tones matched this round, skips left out. A rise sends the matched note
   * off with a "+1". */
  matchedCount?: number
  highlightedMidi?: number | null
  onTonePlayed?: () => void
  /* Cents-colour the singer's line — the idle preview only; with Snap on it sits
   * at 0¢ and reads green. During a game the line keeps the neutral
   * orange, so only the green "on target" says the note counts. */
  shouldColorByCents?: boolean
  /* Add the exact cents to the singer's label ("G3 -16¢"). The idle preview
   * only: during a game the overlay has the cents, measured from the target. */
  shouldShowCents?: boolean
  /* Note-target overlay props (only used while game is playing) */
  showOverlay?: boolean
  overlayTargetNoteLabel?: MidiNoteLabel | null
  overlayCentsFromTarget?: number | null
  overlayTargetFrequency?: number | null
  overlayCurrentFrequency?: number | null
  overlayShowSingHigherArrow?: boolean
  overlayShowSingLowerArrow?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  currentFrequency: null,
  voiceLevel: 0,
  isDeaf: false,
  matchedCount: 0,
  highlightedMidi: null,
  onTonePlayed: undefined,
  shouldColorByCents: false,
  shouldShowCents: false,
  showOverlay: false,
  overlayTargetNoteLabel: null,
  overlayCentsFromTarget: null,
  overlayTargetFrequency: null,
  overlayCurrentFrequency: null,
  overlayShowSingHigherArrow: false,
  overlayShowSingLowerArrow: false,
})

type GridNote = {
  midi: number
  label: string
  note: NoteName
  octave: number
}

/* px — half the size of the target's tap area, and the room the note's head
 * and hold ring take up */
const TARGET_RADIUS = 20
/* px — gap between the note's head and the hold ring around it */
const HOLD_RING_GAP = 5
/* The note's stem rises 30px above its centre, plus the idle bob and the
 * overshoot as it pops in: less room would cut it off on the highest note. */
const PADDING_TOP = 38
/* Clears the hold ring below the lowest note */
const PADDING_BOTTOM = 24
/* px — how far past the outermost notes the voice still counts as on the
 * chart, so the highest note sung a little sharp doesn't turn red. */
const VOICE_LINE_SLACK_PX = 6

/* Piano-key rows: a band on every sharp note, like the black keys. The text
 * colour at this strength is a whisper in both themes. */
const SHARP_ROW_ALPHA = { light: 0.05, dark: 0.06 }
const C_LINE_ALPHA = 0.2
const C_LABEL_ALPHA = 0.45
/* px — thinner rows than this blur into a grey pattern on the widest ranges */
const MIN_ROW_HEIGHT_PX = 4
const LABEL_WIDTH = 40
const PADDING_RIGHT = 16
/* When the overlay is shown, the target note is shifted left so the
 * feedback panel can sit alongside it on the right. On narrow charts
 * (e.g. ≤360 px Android) the note moves further left so the panel still
 * fits inside the chart's right edge. */
const NARROW_CHART_WIDTH_PX = 360
const DOT_X_FRACTION_WITH_OVERLAY = 0.3
const DOT_X_FRACTION_WITH_OVERLAY_NARROW = 0.18
const DOT_X_FRACTION_DEFAULT = 0.5
/* px between a note, or the singer's dot, and the name beside it */
const LABEL_GAP_PX = 6
/* px from the target note's centre to the overlay's left edge: clears the
 * flag on the note's stem. */
const OVERLAY_OFFSET_PX = 44
/* Keep the overlay slightly inset from the chart's vertical edges. */
const OVERLAY_EDGE_INSET_PX = 4

const { colorForCents } = usePitchPreviewColor()
const { isDark } = useDarkMode()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const containerHeight = ref(0)

const chartCenterXRef = ref(0)

let animationFrameId: number | null = null

const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches

/* When the current target appeared, for its pop-in */
let targetShownAt = performance.now()
/* The note matched last, kept on the chart for its send-off */
let hitNote: { midi: number; at: number } | null = null

watch(
  () => [props.matchedCount, props.targetMidi] as const,
  ([matchedCount, targetMidi], [previousMatchedCount, previousTargetMidi]) => {
    const now = performance.now()
    if (targetMidi !== previousTargetMidi) targetShownAt = now
    if (targetMidi === null) {
      hitNote = null
    } else if (
      matchedCount > previousMatchedCount &&
      previousTargetMidi !== null
    ) {
      hitNote = { midi: previousTargetMidi, at: now }
    }
  },
)

/* ms — a gap this short is a dropped reading, not the end of the note, so the
 * wave carries on where it was. */
const VOICE_GAP_MS = 300

/* The singer's voice right now, eased from frame to frame, and the trail it
 * leaves along the line. Null until the first note. */
let voice: {
  amplitude: number
  strength: number
  wavelength: number
  phase: number
  updatedAt: number
  trail: ReturnType<typeof createVoiceTrail>
} | null = null

/* Tracks whether the singer/preview line was drawn last frame, so we log
 * only on the first frame it becomes visible (not every animation tick). */
let wasSingerLineDrawn = false

function midiToY(midi: number, height: number): number {
  const usableHeight = height - PADDING_TOP - PADDING_BOTTOM
  const ratio = (midi - props.midiMin) / (props.midiMax - props.midiMin)

  return PADDING_TOP + usableHeight * (1 - ratio)
}

/*
 * Build grid reference notes at even intervals from midiMin.
 * Adaptive step: ~5 grid lines at default canvas height, ~9 at ≥ MEDIUM,
 * or ~13 at ≥ TALL (showing every semitone for small ranges like C3–C4).
 */
const gridNotes = computed<GridNote[]>(() => {
  const notes: GridNote[] = getGridMidis(
    props.midiMin,
    props.midiMax,
    containerHeight.value,
  ).map((midi) => {
    const info = midiToNoteLabel(midi)

    return { midi, label: info.label, note: info.note, octave: info.octave }
  })

  return notes
})

const labelPositions = computed(() => {
  if (!containerHeight.value) return []

  const height = containerHeight.value
  const usableHeight = height - PADDING_TOP - PADDING_BOTTOM

  return gridNotes.value.map((n) => {
    const ratio = (n.midi - props.midiMin) / (props.midiMax - props.midiMin)
    const y = PADDING_TOP + usableHeight * (1 - ratio)

    return Object.assign({}, n, { y })
  })
})

const { playTone } = useTonePlayer()

const clickedMidi = ref<number | null>(null)
let clickedTimer: ReturnType<typeof setTimeout> | null = null

const activeMidi = computed(() => props.highlightedMidi ?? clickedMidi.value)

const targetNoteInfo = computed(() => {
  if (props.targetMidi === null || !containerHeight.value) return null

  const info = midiToNoteLabel(props.targetMidi)

  return {
    midi: props.targetMidi,
    note: info.note,
    octave: info.octave,
    y: midiToY(props.targetMidi, containerHeight.value),
    x: chartCenterXRef.value,
  }
})

function handleLabelClick(note: NoteName, octave: number, midi: number) {
  if (clickedTimer) clearTimeout(clickedTimer)

  clickedMidi.value = midi
  playTone(noteToFrequency(note, octave), SING_TONE_PREVIEW_DURATION_S)
  props.onTonePlayed?.()

  clickedTimer = setTimeout(() => {
    clickedMidi.value = null
    clickedTimer = null
  }, TONE_CLICK_HIGHLIGHT_DURATION_MS)
}

/* The rows of a piano roll: a faint band on every sharp note and a stronger
 * line at each C, where the octaves begin. */
function drawPianoRows(
  ctx: CanvasRenderingContext2D,
  chart: { left: number; right: number; height: number; textColor: string },
) {
  const { left, right, height, textColor } = chart
  const top = midiToY(props.midiMax, height)
  const bottom = midiToY(props.midiMin, height)
  const rowHeight = (bottom - top) / (props.midiMax - props.midiMin)
  const hasRows = rowHeight >= MIN_ROW_HEIGHT_PX

  ctx.save()
  ctx.lineWidth = 1
  ctx.font = '11px monospace'
  ctx.textAlign = 'end'
  ctx.textBaseline = 'bottom'

  for (let midi = props.midiMin; midi <= props.midiMax; midi++) {
    const y = midiToY(midi, height)

    if (hasRows && !isNaturalMidi(midi)) {
      /* Half a row either side of the note, cut off at the chart's ends */
      const rowTop = Math.max(top, y - rowHeight / 2)
      const rowBottom = Math.min(bottom, y + rowHeight / 2)
      ctx.fillStyle = withAlpha(
        textColor,
        isDark.value ? SHARP_ROW_ALPHA.dark : SHARP_ROW_ALPHA.light,
      )
      ctx.fillRect(left, rowTop, right - left, rowBottom - rowTop)
    }

    // MIDI numbers every C as a multiple of 12
    if (midi % 12 !== 0) continue

    ctx.strokeStyle = withAlpha(textColor, C_LINE_ALPHA)
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(right, y)
    ctx.stroke()

    /* Named here only when the axis doesn't already do it */
    if (gridNotes.value.some((note) => note.midi === midi)) continue

    ctx.fillStyle = withAlpha(textColor, C_LABEL_ALPHA)
    ctx.fillText(midiToNoteLabel(midi).label, right, y - 2)
  }
  ctx.restore()
}

/* Advances the singer's wave to this frame. Its length follows the pitch, its
 * height how far off the note it is, and its thickness the loudness. */
function updateWave(currentMidi: number, now: number): PitchLineWave | null {
  if (prefersReducedMotion) return null

  const midi = resolveEffectiveMidi(currentMidi, props.currentFrequency)
  const wavelength = wavelengthForMidi(midi, props.midiMin, props.midiMax)
  /* A game measures from its target. The idle preview has none, so there the
   * nearest note counts, as it does for the line's colour. */
  const centsOff = (midi - (props.targetMidi ?? currentMidi)) * 100 // 100¢ per semitone

  if (voice === null || now - voice.updatedAt > VOICE_GAP_MS) {
    voice = {
      amplitude: 0,
      strength: 0,
      wavelength,
      phase: 0,
      updatedAt: now,
      trail: createVoiceTrail(),
    }
  }

  const { trail } = voice
  const dtMs = now - voice.updatedAt
  voice.updatedAt = now
  voice.amplitude = easeToward(voice.amplitude, waveAmplitude(centsOff), dtMs)
  voice.wavelength = easeToward(voice.wavelength, wavelength, dtMs)
  voice.strength = easeToward(
    voice.strength,
    voiceStrength(props.voiceLevel),
    dtMs,
    LOUDNESS_EASE_MS,
  )
  voice.phase =
    (voice.phase + (dtMs / WAVE_PERIOD_MS) * Math.PI * 2) % (Math.PI * 2)
  trail.push(
    {
      amplitude: voice.amplitude,
      thickness: lineThickness(voice.strength),
    },
    now,
  )

  return {
    wavelength: voice.wavelength,
    phase: voice.phase,
    shapeAt: (distance) => trail.shapeAt(distance, now),
  }
}

/* px from the singer's dot to their note's name, clear of the target note */
function getVoiceLabelOffset(): number {
  if (props.targetMidi === null) {
    return PITCH_LINE_STYLE.dotRadius + LABEL_GAP_PX
  }
  /* Beside the panel the name sits left of the note, close to its head: on a
   * 320px phone a name like "A♯4" only just fits before the axis labels. */
  if (props.showOverlay) return NOTE_HEAD_RADIUS_X + LABEL_GAP_PX

  return TARGET_RADIUS + LABEL_GAP_PX
}

/* The note matched last: celebrates in place, then shrinks away */
function drawHitNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  height: number,
  now: number,
) {
  if (hitNote === null || prefersReducedMotion) return

  const elapsedMs = now - hitNote.at
  if (elapsedMs >= HIT_NOTE_MS) {
    hitNote = null

    return
  }

  const scale = hitNoteScale(elapsedMs)
  ctx.save()
  ctx.translate(x, midiToY(hitNote.midi, height))
  ctx.scale(scale, scale)
  drawNoteBuddy(ctx, {
    x: 0,
    y: 0,
    label: midiToNoteLabel(hitNote.midi).label,
    phase: 'hit',
    colors: noteBuddyColors(isDark.value).hit,
    now,
    ageMs: Infinity,
    resolvedMs: elapsedMs,
    smileHoldMs: HIT_NOTE_MS,
    seed: 0,
    scoreText: '+1',
    isAnimated: true,
  })
  ctx.restore()
}

/* The note to sing: violet while its tone plays, pink when it is the singer's
 * turn, green while they hold it. */
function drawTargetNote(
  ctx: CanvasRenderingContext2D,
  targetMidi: number,
  chart: { x: number; height: number; textColor: string; now: number },
) {
  const { x, height, textColor, now } = chart
  const y = midiToY(targetMidi, height)
  const label = midiToNoteLabel(targetMidi).label
  const colors = noteBuddyColors(isDark.value)
  const isHeld = props.isSingingCorrectNote

  if (props.holdProgress > 0) {
    ctx.beginPath()
    /* From the top (-π/2) clockwise, by how much of the hold is done */
    ctx.ellipse(
      x,
      y,
      NOTE_HEAD_RADIUS_X + HOLD_RING_GAP,
      NOTE_HEAD_RADIUS_Y + HOLD_RING_GAP,
      0,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * props.holdProgress,
    )
    ctx.strokeStyle = isHeld
      ? cleanPitchColor(isDark.value, 0.6)
      : withAlpha(textColor, 0.2)
    ctx.lineWidth = 3
    ctx.stroke()
  }

  const waitingPhase = props.isDeaf ? 'approaching' : 'capturable'
  drawNoteBuddy(ctx, {
    x,
    y,
    label,
    phase: isHeld ? 'holding' : waitingPhase,
    colors: isHeld ? colors.hit : colors[waitingPhase],
    now,
    ageMs: now - targetShownAt,
    resolvedMs: Infinity,
    seed: 0,
    scoreText: '',
    isAnimated: !prefersReducedMotion,
  })

  /* The name on the note's head is small. The feedback panel repeats it in
   * large; without the panel it is written beside the note. */
  if (props.showOverlay) return

  ctx.font = 'bold 14px monospace'
  ctx.fillStyle = isHeld
    ? cleanPitchColor(isDark.value, 0.9)
    : withAlpha(textColor, 0.7)
  ctx.textAlign = 'end'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x - TARGET_RADIUS - LABEL_GAP_PX, y)
}

function drawChart() {
  const canvas = canvasRef.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const dpr = window.devicePixelRatio || 1
  const parent = canvas.parentElement
  if (!parent) return

  const rect = parent.getBoundingClientRect()
  const width = rect.width
  const height = rect.height

  canvas.width = width * dpr
  canvas.height = height * dpr
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  ctx.clearRect(0, 0, width, height)

  const chartLeft = LABEL_WIDTH
  const chartRight = width - PADDING_RIGHT
  /* Shift the note left when the overlay is shown to make room for the
   * feedback panel on its right. Narrow charts shift further left so
   * the panel still fits inside the chart's right edge. */
  const isNarrow = width < NARROW_CHART_WIDTH_PX
  const dotXFraction = props.showOverlay
    ? isNarrow
      ? DOT_X_FRACTION_WITH_OVERLAY_NARROW
      : DOT_X_FRACTION_WITH_OVERLAY
    : DOT_X_FRACTION_DEFAULT
  const chartCenterX = chartLeft + (chartRight - chartLeft) * dotXFraction
  chartCenterXRef.value = chartCenterX

  /* Resolve PrimeVue theme colors for canvas drawing */
  const textColor = resolveCssColor('--p-text-color', '#334155')
  const borderColor = resolveCssColor('--p-content-border-color', '#e2e8f0')

  drawPianoRows(ctx, { left: chartLeft, right: chartRight, height, textColor })

  /* Draw horizontal grid lines */
  ctx.lineWidth = 1
  const activeMidiValue = activeMidi.value
  const gridLineGrey = withAlpha(borderColor, 0.5)
  const gridLineGreen = cleanPitchColor(isDark.value, 0.5)
  for (const note of gridNotes.value) {
    const y = midiToY(note.midi, height)
    ctx.strokeStyle =
      note.midi === activeMidiValue ? gridLineGreen : gridLineGrey
    ctx.beginPath()
    ctx.moveTo(chartLeft, y)
    ctx.lineTo(chartRight, y)
    ctx.stroke()
  }

  const now = performance.now()

  /* Singer's current pitch indicator */
  if (props.currentMidi !== null) {
    if (!wasSingerLineDrawn) {
      debugLog(
        '[SingTone] orange preview line displayed',
        {
          midi: props.currentMidi,
        },
        Date.now(),
      )
    }
    wasSingerLineDrawn = true

    const wave = updateWave(props.currentMidi, now)

    /* The label is hidden when on target so it doesn't overlap the target
     * label. */
    drawPitchLine(ctx, {
      midi: props.currentMidi,
      frequency: props.currentFrequency ?? null,
      height,
      midiToY: (midi) => midiToY(midi, height),
      lineX0: chartLeft,
      lineX1: chartRight,
      dotX: chartCenterX,
      isDark: isDark.value,
      isCorrect: props.isSingingCorrectNote,
      /* On target the dot would sit on the note's face */
      showDot: !props.isSingingCorrectNote,
      hideLabelWhenCorrect: true,
      /* The label takes the side the feedback panel or the target's name
       * leaves free (isRtl puts it on the left) */
      labelOffset: getVoiceLabelOffset(),
      isRtl: props.targetMidi !== null && props.showOverlay,
      wave,
      /* The dot swells with the voice too */
      dotRadius:
        PITCH_LINE_STYLE.dotRadius +
        (wave && voice ? DOT_SWELL_PX * voice.strength : 0),
      paddingTop: PADDING_TOP - VOICE_LINE_SLACK_PX,
      paddingBottom: PADDING_BOTTOM - VOICE_LINE_SLACK_PX,
      shouldShowCents: props.shouldShowCents,
      colorForCents: props.shouldColorByCents ? colorForCents : null,
    })
  } else {
    wasSingerLineDrawn = false
  }

  /* The notes go over the voice line, so their faces stay clear */
  drawHitNote(ctx, chartCenterX, height, now)
  if (props.targetMidi !== null) {
    drawTargetNote(ctx, props.targetMidi, {
      x: chartCenterX,
      height,
      textColor,
      now,
    })
  }

  animationFrameId = requestAnimationFrame(drawChart)
}

function updateContainerHeight() {
  if (containerRef.value) {
    containerHeight.value = containerRef.value.getBoundingClientRect().height
  }
}

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  nextTick(() => {
    updateContainerHeight()
  })

  if (containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      updateContainerHeight()
    })
    resizeObserver.observe(containerRef.value)
  }

  animationFrameId = requestAnimationFrame(drawChart)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = null

  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }

  if (clickedTimer) {
    clearTimeout(clickedTimer)
    clickedTimer = null
  }
})

const gridNoteCount = computed(() => gridNotes.value.length)

/* --- Note-target overlay (mirrors DoReMi pattern) ---
 * Positioned absolutely inside the chart container; anchored 1.5 semitones
 * toward the chart center from the target note, flipping above/below as the
 * target crosses the midpoint. Height is measured live so the upper-half
 * placement can compute the overlay's top edge as (anchorY - overlayHeight). */
const overlayElement = ref<HTMLElement | null>(null)
const overlayHeight = ref(0)
let overlayResizeObserver: ResizeObserver | null = null

/* Suppress slide-in on first paint */
const hasOverlayInitialPositioned = ref(false)

const overlayStyle = computed<{ transform: string } | null>(() => {
  if (!props.showOverlay || props.targetMidi === null) return null

  const height = containerHeight.value
  if (!height) return null

  /* Vertical: centre overlay on the target's Y, then clamp to the chart
   * bounds so it never overflows top/bottom (e.g. for an extreme target).
   * On the very first render `overlayHeight` is 0 — the ResizeObserver
   * fires once the overlay is in the DOM and re-evaluates this style. */
  const targetY = midiToY(props.targetMidi, height)
  const halfOverlay = overlayHeight.value / 2
  const minTop = OVERLAY_EDGE_INSET_PX
  const maxTop = Math.max(
    OVERLAY_EDGE_INSET_PX,
    height - overlayHeight.value - OVERLAY_EDGE_INSET_PX,
  )
  const rawTop = targetY - halfOverlay
  const topPx = Math.max(minTop, Math.min(maxTop, rawTop))

  return { transform: `translateY(${topPx}px)` }
})

watch(overlayElement, (element, _previous, onCleanup) => {
  if (!element) return

  overlayResizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (!entry) return

    overlayHeight.value = entry.contentRect.height
  })
  overlayResizeObserver.observe(element)

  overlayHeight.value = element.offsetHeight
  requestAnimationFrame(() => {
    hasOverlayInitialPositioned.value = true
  })

  onCleanup(() => {
    overlayResizeObserver?.disconnect()
    overlayResizeObserver = null
    hasOverlayInitialPositioned.value = false
  })
})

defineExpose({ gridNotes, gridNoteCount })
</script>

<template>
  <div
    ref="containerRef"
    class="relative my-4 max-h-200 min-h-64 w-full max-w-4xl flex-1 overflow-clip"
  >
    <canvas ref="canvasRef" class="absolute inset-0 size-full" />
    <button
      v-for="pos in labelPositions"
      :key="pos.midi"
      :class="[
        CHART_LABEL_BASE,
        activeMidi === pos.midi ? CHART_LABEL_ACTIVE : CHART_LABEL_INACTIVE,
      ]"
      :style="{
        top: `${pos.y}px`,
        width: '36px',
        textAlign: 'right',
      }"
      :title="`Play ${pos.label}`"
      @click="handleLabelClick(pos.note, pos.octave, pos.midi)"
    >
      {{ pos.label }}
    </button>
    <button
      v-if="targetNoteInfo"
      class="absolute -translate-y-1/2 cursor-pointer rounded-full border-none bg-transparent"
      :class="{ 'target-note-playing': clickedMidi === targetNoteInfo.midi }"
      :style="{
        top: `${targetNoteInfo.y}px`,
        left: `${targetNoteInfo.x - TARGET_RADIUS}px`,
        width: `${TARGET_RADIUS * 2}px`,
        height: `${TARGET_RADIUS * 2}px`,
      }"
      :title="`Play ${midiToNoteLabel(targetNoteInfo.midi).label}`"
      @click="
        handleLabelClick(
          targetNoteInfo.note,
          targetNoteInfo.octave,
          targetNoteInfo.midi,
        )
      "
    />

    <div
      v-if="overlayStyle && overlayTargetNoteLabel"
      ref="overlayElement"
      class="pointer-events-none absolute top-0 z-10 will-change-transform"
      :class="
        hasOverlayInitialPositioned
          ? 'transition-transform duration-200 ease-out motion-reduce:transition-none'
          : ''
      "
      :style="[
        overlayStyle,
        {
          insetInlineStart: `${chartCenterXRef + OVERLAY_OFFSET_PX}px`,
        },
      ]"
    >
      <div
        class="max-w-45 rounded-lg border border-(--p-content-border-color)/60 bg-(--p-content-background)/20 px-3 py-2 shadow-sm backdrop-blur-sm"
      >
        <SingToneTargetFeedback
          :targetNoteLabel="overlayTargetNoteLabel"
          :isSingingCorrectNote="isSingingCorrectNote"
          :showSingHigherArrow="overlayShowSingHigherArrow"
          :showSingLowerArrow="overlayShowSingLowerArrow"
          :centsFromTarget="overlayCentsFromTarget"
          :targetFrequency="overlayTargetFrequency"
          :currentFrequency="overlayCurrentFrequency"
          :holdProgress="holdProgress"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.target-note-playing {
  box-shadow:
    0 0 0 3px var(--p-blue-400),
    0 0 12px 4px var(--p-blue-500);
  transition: box-shadow 0.15s ease;
}
</style>
