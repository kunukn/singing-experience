/* Shared renderer for the "singer pitch line / preview indicator" — the dashed
 * horizontal line + dot + note label drawn at the sung/preview pitch.
 *
 * Tier A (PitchHistoryCanvas, SingToneChart, WarmUpChart,
 * GraceKellyRollCanvas, and NoteRushPitchHistoryCanvas on its start screen)
 * call drawPitchLine for the whole thing. Tier B/C
 * (NoteRushPitchHistoryCanvas in a round, SingFlyCanvas) import only the
 * primitives for value-level sharing and keep their own bespoke draw
 * orchestration — see docs/plan for why a single function would become a
 * config monster. */

import { OUT_OF_RANGE_OVERFLOW_PX } from '@/constants/chartStyles'
import {
  formatNoteLabelWithCents,
  frequencyToMidi,
  midiToNoteLabel,
} from '@/utils/noteUtils'
import {
  cleanPitchColor,
  cleanPitchTextColor,
  directionalTextColor,
  OFF_CENTS,
} from '@/utils/pitchColors'

/* The one place to change the pitch line's stroke/dot geometry. Consumed by
 * every Tier-A chart; Tier B/C intentionally keep their own (different) values. */
export const PITCH_LINE_STYLE = {
  lineWidth: 3,
  dash: [4, 4] as const,
  dotRadius: 5,
} as const

/* Default chart paddings shared by the Tier-A charts (all use 16/16). */
const DEFAULT_PADDING_TOP = 16
const DEFAULT_PADDING_BOTTOM = 16

/* px between the dot edge and the label glyph (dotRadius + this). */
const LABEL_GAP_PX = 6

const LARGE_DOT_RADIUS = 8 // px — as big as Sing Tone's dot swells

/* A bigger dot for charts that draw it at a fixed size (Pitch Detector and
 * Warm Up), with the label moved out to keep the same gap. Spread it into the
 * drawPitchLine options. */
export const LARGE_PITCH_DOT = {
  dotRadius: LARGE_DOT_RADIUS,
  labelOffset: LARGE_DOT_RADIUS + LABEL_GAP_PX,
} as const

/* The single shared pitch-line palette, verified identical across Tier A:
 * green line 0.3 / red|orange line 0.25, dot 0.8 (correct) | 0.7. rgba
 * literals (not --p-* vars) because each element carries its own alpha —
 * matches the existing canvas convention. The on-target green is the themed
 * clean green, see correctColors; the labels are in LABEL_COLORS. */
const COLORS = {
  outOfRange: {
    line: 'rgba(239, 68, 68, 0.25)',
    dot: 'rgba(239, 68, 68, 0.7)',
  },
  inRange: {
    line: 'rgba(251, 146, 60, 0.25)',
    dot: 'rgba(251, 146, 60, 0.7)',
  },
  /* The second singer in duet mode. Two dashed lines in the same colour are
   * impossible to tell apart, so the high voice gets its own hue — the same
   * violet (--p-violet-400, #a78bfa) the piano and guitar boards give their
   * high lane. Not blue: blue means flat in every cents colour. Alphas mirror
   * inRange, which it stands in for. */
  highLane: {
    line: 'rgba(167, 139, 250, 0.25)',
    dot: 'rgba(167, 139, 250, 0.7)',
  },
} as const

/* Label text needs more contrast than a line, so it is opaque and has a shade
 * per theme: the same as --app-red-text, --voice-low-text and
 * --voice-high-text in style.css. Guarded by colouredTextContrast.test.ts. */
const LABEL_COLORS = {
  light: {
    outOfRange: 'rgb(185, 28, 28)', // red-700
    inRange: 'rgb(194, 65, 12)', // orange-700
    highLane: 'rgb(109, 40, 217)', // violet-700
  },
  dark: {
    outOfRange: 'rgb(248, 113, 113)', // red-400
    inRange: 'rgb(251, 146, 60)', // orange-400
    highLane: 'rgb(167, 139, 250)', // violet-400
  },
} as const

function fixedColors(palette: keyof typeof COLORS, isDark: boolean) {
  return {
    ...COLORS[palette],
    label: LABEL_COLORS[isDark ? 'dark' : 'light'][palette],
  }
}

/* On target: the app's clean green for the theme, so the line matches the
 * trail and the cents text beside it */
function correctColors(isDark: boolean) {
  return {
    line: cleanPitchColor(isDark, 0.3),
    dot: cleanPitchColor(isDark, 0.8),
    label: cleanPitchTextColor(isDark),
  }
}

/* Line and dot keep the in-range palette's alphas so a cents-coloured line
 * stays as faint as the orange one. */
const CENTS_COLOR_OPACITY = { line: 0.25, dot: 0.7 } as const

/**
 * Fractional MIDI from Hz for sub-semitone Y positioning; integer-MIDI
 * fallback when no usable frequency. Same math as frequencyToMidi
 * (12·log₂(f/440)+69) — reused so every chart agrees on the mapping.
 */
export function resolveEffectiveMidi(
  midi: number,
  frequency?: number | null,
): number {
  if (frequency != null && frequency > 0) return frequencyToMidi(frequency)

  return midi
}

/**
 * Out-of-range = the raw Y falls outside the chart's padded band. The clamped
 * Y is pulled back to that band plus OUT_OF_RANGE_OVERFLOW_PX so an
 * out-of-range pitch still pokes slightly past the edge as a visual cue.
 */
export function clampPitchY(
  y: number,
  height: number,
  paddingTop: number = DEFAULT_PADDING_TOP,
  paddingBottom: number = DEFAULT_PADDING_BOTTOM,
): { clampedY: number; isOutOfRange: boolean } {
  const isOutOfRange = y < paddingTop || y > height - paddingBottom
  const clampedY = Math.max(
    paddingTop - OUT_OF_RANGE_OVERFLOW_PX,
    Math.min(height - paddingBottom + OUT_OF_RANGE_OVERFLOW_PX, y),
  )

  return { clampedY, isOutOfRange }
}

/* Maps cents off the nearest note to a colour at the given opacity — in
 * practice usePitchPreviewColor's colorForCents. */
export type ColorForCents = (cents: number, opacity: number) => string

/**
 * The shared line/dot/label color triple. `isCorrect` (singer on target) wins
 * over `isOutOfRange`, matching the existing Tier-A ternaries.
 *
 * `isHighLane` only replaces the ordinary in-range orange: on target or off
 * the chart still reads green or red whichever singer produced it — those two
 * say something about the pitch, not about who sang it.
 *
 * `colorForCents` (with `cents`) is the idle preview's cents colouring and
 * ranks just above the plain orange, so it never hides any of the above.
 * Callers leave `cents` undefined when there is no measured frequency — a
 * made-up 0¢ would read as a perfect green.
 *
 * `offChartCents` (with `colorForCents`) replaces the fixed off-chart red
 * where the chart measures from one target (the Focus tab): off the bottom
 * is too low, so it must stay as blue as a flat line on the chart.
 */
export function pitchLineColors(state: {
  isOutOfRange: boolean
  isCorrect?: boolean
  isHighLane?: boolean
  cents?: number
  colorForCents?: ColorForCents | null
  offChartCents?: number
  /* Picks the shade of the on-target green and of the label */
  isDark?: boolean
}): { line: string; dot: string; label: string } {
  const isDark = state.isDark ?? true

  if (state.isCorrect) return correctColors(isDark)
  if (
    state.isOutOfRange &&
    state.colorForCents &&
    state.offChartCents !== undefined
  )
    return centsColors(state.colorForCents, state.offChartCents, isDark)
  if (state.isOutOfRange) return fixedColors('outOfRange', isDark)
  if (state.isHighLane) return fixedColors('highLane', isDark)
  if (state.colorForCents && state.cents !== undefined)
    return centsColors(state.colorForCents, state.cents, isDark)

  return fixedColors('inRange', isDark)
}

function centsColors(
  colorForCents: ColorForCents,
  cents: number,
  isDark: boolean,
) {
  return {
    line: colorForCents(cents, CENTS_COLOR_OPACITY.line),
    dot: colorForCents(cents, CENTS_COLOR_OPACITY.dot),
    /* Text has its own, darker shades on light surfaces */
    label: directionalTextColor(cents, isDark),
  }
}

/* px between two points of the wave: short enough that the curve looks smooth */
const WAVE_STEP_PX = 2
/* px from either end over which the wave grows to its full height */
const WAVE_TAPER_PX = 48

export type PitchLineWave = {
  /* px per full wave */
  wavelength: number
  /* rad; raise it over time to make the wave travel away from the dot */
  phase: number
  /* The line's shape `distance` px from the dot, on either side: the wave's
   * peak height and the line's thickness, in px */
  shapeAt: (distance: number) => { amplitude: number; thickness: number }
}

/* Traces the wave around `y` as a closed ribbon, since a stroke can't change
 * its thickness along the way. It spreads from the dot to both sides, and its
 * height tapers to nothing at both ends, so the line still meets the chart's
 * edges at the exact pitch. */
export function traceWave(
  ctx: CanvasRenderingContext2D,
  wave: PitchLineWave,
  line: { x0: number; x1: number; anchorX: number; y: number },
) {
  const lowerEdge: { x: number; y: number }[] = []

  const addPoint = (x: number) => {
    const edgeDistance = Math.min(x - line.x0, line.x1 - x)
    /* A quarter sine: 0 at the edge, levelling off at 1 */
    const taper = Math.sin(
      (Math.PI / 2) * Math.min(1, edgeDistance / WAVE_TAPER_PX),
    )
    const distance = Math.abs(x - line.anchorX)
    const angle = (distance / wave.wavelength) * Math.PI * 2 - wave.phase
    const { amplitude, thickness } = wave.shapeAt(distance)
    const centerY = line.y + amplitude * taper * Math.sin(angle)

    ctx.lineTo(x, centerY - thickness / 2)
    lowerEdge.push({ x, y: centerY + thickness / 2 })
  }

  for (let x = line.x0; x < line.x1; x += WAVE_STEP_PX) addPoint(x)
  addPoint(line.x1)
  for (const point of lowerEdge.toReversed()) ctx.lineTo(point.x, point.y)
  ctx.closePath()
}

type DrawPitchLineOptions = {
  /* Integer note used for the label (and the cents reference). */
  midi: number
  frequency: number | null
  height: number
  /* Each chart keeps its own MIDI→Y mapping; pass it as a closure. */
  midiToY: (midi: number) => number
  /* Horizontal extent of the dashed line (chartLeft → chartRight). */
  lineX0: number
  lineX1: number
  /* Dot + label anchor X. */
  dotX: number
  /* Required, so no chart can draw the other theme's green */
  isDark: boolean
  isCorrect?: boolean
  /* Draw this line as the duet high voice (blue) rather than the low/only one
   * (orange). See pitchLineColors. */
  isHighLane?: boolean
  /* Draw the note label at all. PitchHistory passes false when it has no
   * resolved preview label (matching its old `if (previewNoteLabel)` guard). */
  showLabel?: boolean
  /* Draw the dot at the anchor X. PitchHistory passes false while listening so
   * the dashed reference line stays but the redundant center dot is hidden. */
  showDot?: boolean
  dotRadius?: number
  hideLabelWhenCorrect?: boolean
  /* px from dotX to the label. Defaults to just past the pitch dot; WarmUp
   * passes more so the label clears its larger target dot. */
  labelOffset?: number
  /* Append the exact signed cents to the label ("A3 +2¢", "A3 0¢"). The games
   * pass the "Show cents in games" setting. */
  shouldShowCents?: boolean
  /* Keep the cents when the pitch is off the chart too. The line is parked at
   * the edge there, so the label is all that tells how in tune the note is.
   * Off for the Focus tab, whose off-chart colour means direction and would
   * contradict cents measured from the nearest note. */
  shouldShowCentsOffChart?: boolean
  /* Put the label to the left of the dot instead of the right */
  isRtl?: boolean
  /* Optional pre-resolved label string. Defaults to midiToNoteLabel(midi).
   * PitchHistory passes its own previewNoteLabel to preserve exact behavior. */
  noteLabel?: string | null
  /* Colour line, dot and label by how far the pitch sits from `midi` instead
   * of the flat orange — the idle preview's cents colouring. Ignored without a
   * frequency, and for out-of-range, on-target and high-lane lines. See
   * pitchLineColors. */
  colorForCents?: ColorForCents | null
  /* Off the chart, colour by direction through colorForCents (+OFF_CENTS
   * above, -OFF_CENTS below) instead of the fixed red. For charts measured
   * from one target, where off the bottom means too low. */
  colorOffChartByDirection?: boolean
  /* Draw the line as a solid sound wave that spreads from the dot,
   * instead of straight dashes */
  wave?: PitchLineWave | null
  paddingTop?: number
  paddingBottom?: number
}

/**
 * The consolidated Tier-A pitch indicator: dashed horizontal line + dot +
 * (optionally cents-annotated) note label. Caller owns the visibility guard
 * (preview/replay/listening state) — this only draws.
 */
export function drawPitchLine(
  ctx: CanvasRenderingContext2D,
  options: DrawPitchLineOptions,
): void {
  const {
    midi,
    frequency,
    height,
    midiToY,
    lineX0,
    lineX1,
    dotX,
    isDark,
    isCorrect = false,
    isHighLane = false,
    showLabel = true,
    showDot = true,
    dotRadius = PITCH_LINE_STYLE.dotRadius,
    hideLabelWhenCorrect = false,
    labelOffset = PITCH_LINE_STYLE.dotRadius + LABEL_GAP_PX,
    shouldShowCents = false,
    shouldShowCentsOffChart = false,
    isRtl = false,
    noteLabel = null,
    colorForCents = null,
    colorOffChartByDirection = false,
    wave = null,
    paddingTop,
    paddingBottom,
  } = options

  const effectiveMidi = resolveEffectiveMidi(midi, frequency)
  const rawY = midiToY(effectiveMidi)
  const { clampedY, isOutOfRange } = clampPitchY(
    rawY,
    height,
    paddingTop,
    paddingBottom,
  )
  /* 100 = cents per semitone; explains why the line sits off the named
   * note's integer-MIDI row. */
  const cents = Math.round(100 * (effectiveMidi - midi))
  const colors = pitchLineColors({
    isOutOfRange,
    isCorrect,
    isDark,
    isHighLane,
    cents: frequency != null ? cents : undefined,
    colorForCents,
    /* Clamping pulls an above-chart Y down, so a raw Y above the clamped one
     * means the pitch is too high (canvas Y grows downward) */
    offChartCents: colorOffChartByDirection
      ? rawY < clampedY
        ? OFF_CENTS
        : -OFF_CENTS
      : undefined,
  })

  ctx.save()

  /* Horizontal line across the chart: a wave, or dashes */
  ctx.beginPath()
  if (wave) {
    traceWave(ctx, wave, {
      x0: lineX0,
      x1: lineX1,
      anchorX: dotX,
      y: clampedY,
    })
    ctx.fillStyle = colors.line
    ctx.fill()
  } else {
    ctx.strokeStyle = colors.line
    ctx.lineWidth = PITCH_LINE_STYLE.lineWidth
    ctx.setLineDash([...PITCH_LINE_STYLE.dash])
    ctx.moveTo(lineX0, clampedY)
    ctx.lineTo(lineX1, clampedY)
    ctx.stroke()
    ctx.setLineDash([])
  }

  /* Dot at the anchor X. */
  if (showDot) {
    ctx.beginPath()
    ctx.arc(dotX, clampedY, dotRadius, 0, Math.PI * 2)
    ctx.fillStyle = colors.dot
    ctx.fill()
  }

  /* Note label — hidden when on target (the target label already covers it). */
  if (showLabel && !(hideLabelWhenCorrect && isCorrect)) {
    let displayLabel = noteLabel ?? midiToNoteLabel(midi).label
    if (
      shouldShowCents &&
      (!isOutOfRange || shouldShowCentsOffChart) &&
      frequency != null
    ) {
      displayLabel = formatNoteLabelWithCents(displayLabel, cents)
    }

    ctx.font = 'bold 13px monospace'
    ctx.fillStyle = colors.label
    /* left/right, not start/end: those follow the page's direction, and the
     * side is already picked here */
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      displayLabel,
      isRtl ? dotX - labelOffset : dotX + labelOffset,
      clampedY,
    )
  }

  ctx.restore()
}
