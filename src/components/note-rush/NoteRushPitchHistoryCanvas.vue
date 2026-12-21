<script setup lang="ts">
import { resolveCssColor, withAlpha } from '@/utils/cssColor'
import { streakTier } from '@/components/sing-the-keys/singTheKeysHitEffects'
import type { NoteInfo } from '@/utils/noteUtils'
import { formatNoteLabelWithCents, midiToNoteLabel } from '@/utils/noteUtils'
import {
  cleanPitchColor,
  directionalCleanColor,
  directionalCleanColorRgb,
} from '@/utils/pitchColors'
import type { PitchHistoryTimeScale } from '@/utils/pitchHistoryScroll'
import {
  clampPitchY,
  pitchLineColors,
  resolveEffectiveMidi,
} from '@/utils/pitchLineRenderer'

import {
  GAME_PICKUP_LINE_RATIO,
  HISTORY_RETENTION_MS,
  HISTORY_WINDOW_MS,
  PAUSE_GAP_MS,
} from './noteRushConstants'
import { STREAK_CALLOUT_MIN, currentStreak } from './noteRushEffects'
import { getReviewScrollableMs } from './noteRushReview'
import {
  NOTE_BUDDY_MARGIN,
  SINGER_AVATAR_RADIUS,
  drawNoteBuddy,
  drawSingerAvatar,
  type NoteBuddyColors,
  type NoteBuddyPhase,
} from './noteRushSprites'
import { LEAD_IN_MS, type GameTarget } from './useNoteRush'

type Props = {
  noteInfo: NoteInfo | null
  isListening: boolean
  isClean: boolean
  midiMin: number
  midiMax: number
  gridMidis: number[]
  activeMidi?: number | null
  replayProgress?: number | null
  previewMidi?: number | null
  previewNoteLabel?: string | null
  previewFrequency?: number | null
  isRtl?: boolean
  targets?: GameTarget[]
  /* How far off a target the sung pitch may be and still score, in cents */
  hitToleranceCents: number
  simplifyChart?: boolean
  /* How far back from the end of a finished round the chart is scrolled, in ms */
  viewOffsetMs?: number
}

export type PitchSample = {
  midiNote: number
  timestamp: number
  isClean: boolean
  cents: number
}

type NoteMarker = {
  midiNote: number
  timestamp: number
  label: string
  showLabel: boolean
}

type MarkerHitArea = {
  x: number
  y: number
  w: number
  h: number
  midiNote: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  markerClick: [midiNote: number]
  timeScaleChange: [timeScale: PitchHistoryTimeScale]
}>()

const LABEL_WIDTH = 40
const PADDING_TOP = 16
const PADDING_BOTTOM = 16
const PADDING_RIGHT = 16
const CHART_INSET_RIGHT = 16
/* Vertical grid line spacing — one marker every 250 ms for subtle time reference */
const TIME_MARKER_INTERVAL_MS = 250
/* How long a note must be held before a label marker appears on the chart */
const SUSTAINED_THRESHOLD_MS = 200
/* Shorter threshold after a quick note transition — feels more responsive during runs */
const SUSTAINED_PASSING_THRESHOLD_MS = 150

const { colorForCents } = usePitchPreviewColor()
const { isGameCentsEnabled } = useSettings()
const { isDark } = useDarkMode()

const canvasRef = ref<HTMLCanvasElement | null>(null)

let samples: PitchSample[] = []
let noteMarkers: NoteMarker[] = []
const markerHitAreas: MarkerHitArea[] = []
let animationFrameId: number | null = null

let pausedAt: number | null = null

const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches

/* A frozen chart shows every animation settled: the round's last notes are
 * resolved at the very moment it freezes, and would otherwise hang mid-pop. */
function isAnimated(): boolean {
  return !prefersReducedMotion && pausedAt === null
}

/* Recent heights of the singer's avatar, newest first — its tail */
let avatarTailYs: number[] = []
/* Beads in the tail with no streak, and how many each streak tier adds */
const AVATAR_TAIL_LENGTH = 5
const AVATAR_TAIL_LENGTH_PER_TIER = 3

/* Only a frozen chart can be scrolled — a live one always shows the present */
function getViewOffsetMs(): number {
  return pausedAt !== null ? (props.viewOffsetMs ?? 0) : 0
}

let sustainedMidi: number | null = null
let sustainedStartTime = 0
let lastMarkerTime = 0
let lastSampleTime = 0
let isFirstMarkerPending = true
let wasTransition = false

function midiToY(midi: number, height: number): number {
  const usableHeight = height - PADDING_TOP - PADDING_BOTTOM
  const ratio = (midi - props.midiMin) / (props.midiMax - props.midiMin)

  return PADDING_TOP + usableHeight * (1 - ratio)
}

type ChartGeometry = {
  /* Vertical axis position closest to the Y-axis label gutter. In LTR this
   * is the left axis; in RTL the right axis. Oldest data lands here. */
  labelAxisX: number
  /* Vertical axis on the live-data side. In LTR the right axis; in RTL the left. */
  farAxisX: number
  /* X coordinate where the newest sample is drawn — sits CHART_INSET_RIGHT
   * inside farAxisX so the head dot doesn't crowd the axis line. */
  nowEdgeX: number
  /* Min/max in absolute pixels for clip rects, gridlines, and preview indicators. */
  chartLeftX: number
  chartRightX: number
}

function computeGeometry(width: number, isRtl: boolean): ChartGeometry {
  const labelAxisX = isRtl ? width - LABEL_WIDTH : LABEL_WIDTH
  const farAxisX = isRtl ? PADDING_RIGHT : width - PADDING_RIGHT
  const nowEdgeX = isRtl
    ? PADDING_RIGHT + CHART_INSET_RIGHT
    : width - PADDING_RIGHT - CHART_INSET_RIGHT

  return {
    labelAxisX,
    farAxisX,
    nowEdgeX,
    chartLeftX: Math.min(labelAxisX, farAxisX),
    chartRightX: Math.max(labelAxisX, farAxisX),
  }
}

/* X coordinate of the pickup line / live-pitch circle. In game mode it sits
 * GAME_PICKUP_LINE_RATIO of the way from the label-axis side toward the live
 * edge; in idle preview it stays at the chart center. Anchoring to
 * labelAxisX/farAxisX preserves the correct orientation in both LTR and RTL. */
function pickupLineX(geom: ChartGeometry, isGameActive: boolean): number {
  if (isGameActive) {
    return (
      geom.labelAxisX +
      GAME_PICKUP_LINE_RATIO * (geom.farAxisX - geom.labelAxisX)
    )
  }

  return (geom.chartLeftX + geom.chartRightX) / 2
}

function timeToX(timestamp: number, now: number, geom: ChartGeometry): number {
  const age = now - timestamp
  const ratio = age / HISTORY_WINDOW_MS

  return geom.nowEdgeX + (geom.labelAxisX - geom.nowEdgeX) * ratio
}

function drawPickupLine(
  ctx: CanvasRenderingContext2D,
  geom: ChartGeometry,
  height: number,
) {
  if (!props.targets || props.targets.length === 0) return

  const lineX = pickupLineX(geom, true)
  ctx.save()
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)'
  ctx.lineWidth = 1
  ctx.setLineDash([2, 4])
  ctx.beginPath()
  ctx.moveTo(lineX, PADDING_TOP)
  ctx.lineTo(lineX, height - PADDING_BOTTOM)
  ctx.stroke()
  ctx.restore()
}

function drawTargets(
  ctx: CanvasRenderingContext2D,
  geom: ChartGeometry,
  height: number,
  now: number,
) {
  if (!props.targets || props.targets.length === 0) return

  /* Dark slate on every fill: the pale 300 shades and the clean green all
   * keep it readable in both themes. */
  const face = 'rgba(15, 23, 42, 0.95)'
  const celebrate = cleanPitchColor(isDark.value)
  /* Violet and pink say "a note to sing" without borrowing a pitch hue:
   * green is kept for a hit, blue and yellow → red for flat and sharp. */
  const colorsByPhase: Record<NoteBuddyPhase, NoteBuddyColors> = {
    /* Not yet catchable: violet, slightly see-through */
    approaching: {
      fill: withAlpha(resolveCssColor('--p-violet-300'), 0.8),
      stroke: resolveCssColor('--p-violet-500'),
      face,
      celebrate,
    },
    /* Past the pickup line: brightens to pink */
    capturable: {
      fill: resolveCssColor('--p-pink-300'),
      stroke: resolveCssColor('--p-pink-500'),
      face,
      celebrate,
    },
    hit: {
      fill: cleanPitchColor(isDark.value, 0.85),
      stroke: celebrate,
      /* The light theme's clean green is deep, so its face turns white */
      face: isDark.value ? face : 'rgba(255, 255, 255, 0.97)',
      celebrate,
    },
    missed: {
      fill: 'rgba(239, 68, 68, 0.35)',
      stroke: 'rgba(239, 68, 68, 0.6)',
      /* The fill is mostly see-through, so the face follows the theme's text */
      face: resolveCssColor('--p-text-color'),
      celebrate,
    },
  }

  for (const target of props.targets) {
    const x = timeToX(target.dueTime, now, geom)
    if (
      x < geom.chartLeftX - NOTE_BUDDY_MARGIN ||
      x > geom.chartRightX + NOTE_BUDDY_MARGIN
    ) {
      continue
    }

    /* Pending notes are 'approaching' until they cross the pickup line; only
     * then can they be caught. */
    let phase: NoteBuddyPhase = 'capturable'
    if (target.status !== 'pending') phase = target.status
    else if (now < target.dueTime + LEAD_IN_MS) phase = 'approaching'

    drawNoteBuddy(ctx, {
      x,
      y: midiToY(target.midi, height),
      label: midiToNoteLabel(target.midi).label,
      phase,
      colors: colorsByPhase[phase],
      now,
      ageMs: now - target.dueTime,
      resolvedMs:
        target.resolvedAt === null ? Infinity : now - target.resolvedAt,
      seed: target.id,
      scoreText:
        target.streak >= STREAK_CALLOUT_MIN ? `×${target.streak}` : '+1',
      isAnimated: isAnimated(),
    })
  }
}

function drawPreviewIndicator(
  ctx: CanvasRenderingContext2D,
  geom: ChartGeometry,
  height: number,
  now: number,
) {
  if (props.previewMidi == null || props.replayProgress != null) return
  /* The frozen dot is the last pitch sung, so it belongs to the round's final
   * moment only — scrolled back, it would sit among targets it never met. */
  if (getViewOffsetMs() > 0) return

  /* Fractional MIDI from Hz for sub-semitone positioning (game-snap below
   * may override). */
  let effectiveMidi = resolveEffectiveMidi(
    props.previewMidi,
    props.previewFrequency,
  )

  /* Game-active mode (simplifyChart=true) communicates the pickup zone
   * explicitly: solid blue from center → label-axis side, dashed orange from
   * center → live-edge side, and the center dot reacts to clean/unclean. */
  const isGameActive = props.simplifyChart === true

  /* When the sung pitch is within the game's hit tolerance of a target that
   * is currently in its capturable pickup zone, snap the dot exactly onto
   * that target's integer-MIDI row so it lines up with the green target
   * circle instead of floating a few cents above/below it. Mirrors the
   * hit-detection window in useNoteRush (same pickup zone and tolerance)
   * so the dot snaps precisely when — and only when — a hit can register. */
  if (isGameActive && props.targets) {
    let nearestTargetMidi: number | null = null
    let nearestCents = props.hitToleranceCents
    for (const target of props.targets) {
      if (target.status === 'missed') continue

      const inPickupZone =
        now >= target.dueTime + LEAD_IN_MS &&
        now <= target.dueTime + HISTORY_WINDOW_MS
      if (!inPickupZone) continue

      const centsDiff = Math.abs(effectiveMidi - target.midi) * 100
      if (centsDiff <= nearestCents) {
        nearestCents = centsDiff
        nearestTargetMidi = target.midi
      }
    }
    if (nearestTargetMidi != null) effectiveMidi = nearestTargetMidi
  }

  const previewY = midiToY(effectiveMidi, height)
  /* Red when clamped at boundary (out-of-range), orange when in-range */
  const { clampedY, isOutOfRange } = clampPitchY(
    previewY,
    height,
    PADDING_TOP,
    PADDING_BOTTOM,
  )
  /* 100 = cents per semitone, measured from the named note */
  const cents =
    props.previewFrequency != null
      ? Math.round(100 * (effectiveMidi - props.previewMidi))
      : undefined
  /* Shared orange/red palette for the approach line, label, and the
   * non-game-active dot; the blue pickup segment and the brighter
   * green/orange game-active dot stay local (game-specific cues). The idle
   * preview is cents-coloured like every other program's; in a game it stays
   * orange, so only the green "hit" says a note counted. */
  const baseColors = pitchLineColors({
    isOutOfRange,
    isDark: isDark.value,
    cents,
    colorForCents: isGameActive ? null : colorForCents,
  })
  const approachLineColor = baseColors.line
  const pickupLineColor = isOutOfRange
    ? 'rgba(239, 68, 68, 0.45)'
    : 'rgba(56, 189, 248, 0.7)'
  let dotColor: string
  if (isOutOfRange) {
    dotColor = baseColors.dot
  } else if (isGameActive && props.isClean) {
    /* The clean green of the hit targets */
    dotColor = cleanPitchColor(isDark.value, 0.9)
  } else if (isGameActive) {
    dotColor = 'rgba(251, 146, 60, 0.9)'
  } else {
    dotColor = baseColors.dot
  }
  const labelColor = baseColors.label

  const dotX = pickupLineX(geom, isGameActive)

  ctx.save()
  if (isGameActive) {
    /* Approach segment — pickup line to live-edge side: dashed orange */
    ctx.strokeStyle = approachLineColor
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(dotX, clampedY)
    ctx.lineTo(geom.farAxisX, clampedY)
    ctx.stroke()

    /* Pickup segment — pickup line to label-axis side: a blue beam, strong at
     * the avatar and fading out toward the labels */
    const beam = ctx.createLinearGradient(dotX, 0, geom.labelAxisX, 0)
    beam.addColorStop(0, pickupLineColor)
    beam.addColorStop(1, withAlpha(pickupLineColor, 0.08))
    ctx.strokeStyle = beam
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(dotX, clampedY)
    ctx.lineTo(geom.labelAxisX, clampedY)
    ctx.stroke()
  } else {
    /* Idle preview — single dashed orange line spanning the chart */
    ctx.strokeStyle = approachLineColor
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(geom.chartLeftX, clampedY)
    ctx.lineTo(geom.chartRightX, clampedY)
    ctx.stroke()
  }
  ctx.restore()

  /* Sits on the pickup line (or chart center in idle mode): the singer's
   * avatar in a game, a plain dot in the idle preview */
  const PREVIEW_RADIUS = isGameActive ? SINGER_AVATAR_RADIUS : 5
  if (isGameActive) {
    if (isAnimated()) {
      /* The tail grows with the run of hits */
      const tailLength =
        AVATAR_TAIL_LENGTH +
        AVATAR_TAIL_LENGTH_PER_TIER *
          streakTier(currentStreak(props.targets ?? []))
      avatarTailYs.unshift(clampedY)
      avatarTailYs.length = Math.min(avatarTailYs.length, tailLength)
    }
    drawSingerAvatar(ctx, {
      x: dotX,
      y: clampedY,
      color: dotColor,
      /* Faces the live edge, where the notes come from */
      facing: geom.farAxisX > geom.labelAxisX ? 1 : -1,
      tailYs: prefersReducedMotion ? [] : avatarTailYs,
    })
  } else {
    ctx.beginPath()
    ctx.arc(dotX, clampedY, PREVIEW_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = dotColor
    ctx.fill()
  }

  /* Note label sits next to the dot on the reading-trailing side, mirroring in RTL */
  if (props.previewNoteLabel) {
    ctx.font = 'bold 13px monospace'
    ctx.fillStyle = labelColor
    ctx.textAlign = props.isRtl ? 'end' : 'start'
    ctx.textBaseline = 'middle'
    const labelOffset = PREVIEW_RADIUS + 6
    const labelX = props.isRtl ? dotX - labelOffset : dotX + labelOffset
    /* Cents on the idle preview only, when the singer turned them on in
     * Settings. In a game the dot snaps onto its target, so they would be
     * wrong. */
    const shouldShowCents =
      isGameCentsEnabled.value && !isGameActive && !isOutOfRange
    const label =
      shouldShowCents && cents !== undefined
        ? formatNoteLabelWithCents(props.previewNoteLabel, cents)
        : props.previewNoteLabel
    ctx.fillText(label, labelX, clampedY)
  }
}

let reportedTimeScale: PitchHistoryTimeScale = { pxPerMs: 0, scrollableMs: 0 }

/*
 * Tells the chart how far a finished round can be scrolled back, and at what
 * scale. Reported from the draw, which owns the geometry, and only on change —
 * the render loop calls this every frame.
 */
function reportTimeScale(geom: ChartGeometry) {
  const pxPerMs = Math.abs(geom.labelAxisX - geom.nowEdgeX) / HISTORY_WINDOW_MS
  const scrollableMs = getReviewScrollableMs(props.targets ?? [], pausedAt)
  if (
    pxPerMs === reportedTimeScale.pxPerMs &&
    scrollableMs === reportedTimeScale.scrollableMs
  )
    return

  reportedTimeScale = { pxPerMs, scrollableMs }
  emit('timeScaleChange', reportedTimeScale)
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
  ctx.scale(dpr, dpr)

  ctx.clearRect(0, 0, width, height)

  /* Resolve PrimeVue theme colors once per frame */
  const borderColor = resolveCssColor('--p-content-border-color')
  const textColor = resolveCssColor('--p-text-color')
  const contentBg = resolveCssColor('--p-content-background')
  const gridLineColor = withAlpha(borderColor, 0.5)
  const gridLineActiveColor = cleanPitchColor(isDark.value, 0.5)
  const markerDotColor = textColor
  const markerLabelColor = textColor
  const labelBgColor = withAlpha(contentBg, 0.9)
  const headGlowColor = withAlpha(textColor, 0.25)

  const geom = computeGeometry(width, props.isRtl ?? false)
  reportTimeScale(geom)

  // Draw horizontal grid lines at octave boundaries
  ctx.lineWidth = 1
  const activeMidiValue = props.activeMidi

  for (let i = 0; i < props.gridMidis.length; i++) {
    const midi = props.gridMidis[i]
    const y = midiToY(midi, height)
    ctx.strokeStyle =
      midi === activeMidiValue ? gridLineActiveColor : gridLineColor
    ctx.beginPath()
    ctx.moveTo(geom.chartLeftX, y)
    ctx.lineTo(geom.chartRightX, y)
    ctx.stroke()
  }

  // Draw vertical axis lines (label-side and far-side)
  ctx.strokeStyle = gridLineColor
  ctx.beginPath()
  ctx.moveTo(geom.labelAxisX, PADDING_TOP)
  ctx.lineTo(geom.labelAxisX, height - PADDING_BOTTOM)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(geom.farAxisX, PADDING_TOP)
  ctx.lineTo(geom.farAxisX, height - PADDING_BOTTOM)
  ctx.stroke()

  /* During replay, drive the entire rendering pipeline off a virtual `now`
   * that advances from the oldest retained sample to the newest based on
   * replayProgress. The visible 5 s window then scrolls naturally over the
   * full retained history without any per-element replay logic. */
  const isReplaying = props.replayProgress != null && samples.length > 0
  const now = isReplaying
    ? samples[0].timestamp +
      (props.replayProgress as number) *
        (samples[samples.length - 1].timestamp - samples[0].timestamp)
    : (pausedAt ?? performance.now()) - getViewOffsetMs()

  // Scrolling vertical time markers — march away from the live edge toward the label edge
  {
    const usableWidth = geom.chartRightX - geom.chartLeftX
    const offsetMs =
      props.isListening || pausedAt !== null || isReplaying
        ? now % TIME_MARKER_INTERVAL_MS
        : 0
    const offsetPx = (offsetMs / HISTORY_WINDOW_MS) * usableWidth
    const stepPx = (TIME_MARKER_INTERVAL_MS / HISTORY_WINDOW_MS) * usableWidth
    /* sign === 1: stepping leftward (LTR — live edge on right);
     * sign === -1: stepping rightward (RTL — live edge on left) */
    const sign = geom.farAxisX > geom.labelAxisX ? 1 : -1

    ctx.lineWidth = 1
    for (
      let x = geom.farAxisX - sign * offsetPx;
      sign * (x - geom.labelAxisX) > 0;
      x -= sign * stepPx
    ) {
      // Skip lines that overlap the live-edge axis border
      if (Math.abs(x - geom.farAxisX) < 0.5) continue

      ctx.strokeStyle = gridLineColor
      ctx.beginPath()
      ctx.moveTo(x, PADDING_TOP)
      ctx.lineTo(x, height - PADDING_BOTTOM)
      ctx.stroke()
    }
  }

  /* Game pickup boundary and target notes. Targets render unclipped so circles
   * near the chart edges stay full (drawTargets already pre-culls anything
   * more than TARGET_RADIUS outside the chart bounds). */
  drawPickupLine(ctx, geom, height)
  if (props.targets && props.targets.length > 0) {
    drawTargets(ctx, geom, height, now)
  }

  if (samples.length === 0) {
    drawPreviewIndicator(ctx, geom, height, now)

    return
  }

  // Clip all pitch drawing to the chart area so lines never overlap the labels.
  ctx.save()
  ctx.beginPath()
  ctx.rect(
    geom.chartLeftX,
    PADDING_TOP,
    geom.chartRightX - geom.chartLeftX,
    height - PADDING_TOP - PADDING_BOTTOM,
  )
  ctx.clip()

  // Draw smooth Catmull-Rom spline with per-segment cents-based coloring
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  type ChartPoint = { x: number; y: number; cents: number }

  /*
   * Split samples into segments separated by singing pauses.
   * Each segment is an independent run of consecutive samples
   * with no gap exceeding PAUSE_GAP_MS between neighbours.
   */
  const segments: ChartPoint[][] = []
  let currentSegment: ChartPoint[] = []

  /* Off-chart samples are pinned to the edge. Unpinned, one far outlier
   * bends its on-pitch neighbours' spline tangents into a tall ghost spike
   * pointing the other way. */
  const topY = PADDING_TOP
  const bottomY = height - PADDING_BOTTOM

  for (let i = 0; i < samples.length; i++) {
    if (
      i > 0 &&
      samples[i].timestamp - samples[i - 1].timestamp > PAUSE_GAP_MS
    ) {
      if (currentSegment.length > 0) segments.push(currentSegment)
      currentSegment = []
    }
    currentSegment.push({
      x: timeToX(samples[i].timestamp, now, geom),
      y: Math.min(
        bottomY,
        Math.max(topY, midiToY(samples[i].midiNote, height)),
      ),
      cents: samples[i].cents,
    })
  }
  if (currentSegment.length > 0) segments.push(currentSegment)

  /* Draw each segment as an independent Catmull-Rom spline */
  for (const points of segments) {
    if (points.length >= 2) {
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)]
        const p1 = points[i]
        const p2 = points[i + 1]
        const p3 = points[Math.min(points.length - 1, i + 2)]

        // Catmull-Rom tangent: dividing by 6 gives ⅓ of the chord length,
        // producing a smooth spline without overshooting between points.
        const cp1x = p1.x + (p2.x - p0.x) / 6
        const cp1y = p1.y + (p2.y - p0.y) / 6
        const cp2x = p2.x - (p3.x - p1.x) / 6
        const cp2y = p2.y - (p3.y - p1.y) / 6

        /* Green when clean, warm when sharp, blue when flat. Where
         * nearest-note cents wrap (+49 → −49) an average would paint a green
         * blip, so the newer point wins. */
        const avgCents =
          Math.abs(p1.cents - p2.cents) > 50
            ? p2.cents
            : (p1.cents + p2.cents) / 2
        const [r, g, b] = directionalCleanColorRgb(avgCents, isDark.value)

        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y)
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.7)`
        ctx.stroke()
      }
    } else if (points.length === 1) {
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      ctx.lineTo(points[0].x, points[0].y)
      ctx.strokeStyle = directionalCleanColor(
        points[0].cents,
        isDark.value,
        0.7,
      )
      ctx.stroke()
    }
  }

  // Draw dots
  for (const sample of samples) {
    const x = timeToX(sample.timestamp, now, geom)
    const y = midiToY(sample.midiNote, height)
    const age = now - sample.timestamp
    // Fade old samples — 0.15 minimum so the oldest dots are still faintly visible
    const opacity = Math.max(0.15, 1 - age / HISTORY_WINDOW_MS)

    ctx.beginPath()
    // Clean samples: 2 px dot; unclean: 1.5 px — visual hint of signal quality
    ctx.arc(x, y, sample.isClean ? 2 : 1.5, 0, Math.PI * 2)
    // Unclean samples rendered at 60% opacity to dim them relative to clean ones
    ctx.fillStyle = sample.isClean
      ? directionalCleanColor(sample.cents, isDark.value, opacity)
      : `rgba(250, 204, 21, ${opacity * 0.6})`
    ctx.fill()
  }

  // Draw sustained-note markers (dot + label)
  markerHitAreas.length = 0
  for (const marker of noteMarkers) {
    const x = timeToX(marker.timestamp, now, geom)
    const y = midiToY(marker.midiNote, height)

    // Sustained marker dot: 4 px radius for visibility at chart scale
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fillStyle = markerDotColor
    ctx.fill()

    if (marker.showLabel) {
      ctx.font = '12px monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const labelX = x
      const labelY = y - 13
      const textMetrics = ctx.measureText(marker.label)
      const padH = 3
      const padV = 1
      const bgW = textMetrics.width + padH * 2
      const bgH = 12 + padV * 2
      const bgX = labelX - bgW / 2
      const bgY = labelY - bgH / 2
      const bgR = 3 // corner radius for the label background pill

      ctx.fillStyle = labelBgColor
      ctx.beginPath()
      ctx.roundRect(bgX, bgY, bgW, bgH, bgR)
      ctx.fill()

      ctx.fillStyle = markerLabelColor
      ctx.fillText(marker.label, labelX, labelY)

      markerHitAreas.push({
        x: bgX,
        y: bgY,
        w: bgW,
        h: bgH,
        midiNote: marker.midiNote,
      })
    }
  }

  /* Capture the "live-edge" sample before restoring the clip so the head dot
   * can be drawn unclipped. During replay, the live edge is the most recent
   * sample with timestamp <= virtual now. */
  let latestSample: PitchSample | null = null
  if (isReplaying) {
    for (let i = samples.length - 1; i >= 0; i--) {
      if (samples[i].timestamp <= now) {
        latestSample = samples[i]
        break
      }
    }
  } else {
    latestSample = samples[samples.length - 1] ?? null
  }

  ctx.restore()

  // Draw prominent head dot outside the clip so it is never cut off by the right boundary.
  if (latestSample && latestSample.isClean) {
    const headX = timeToX(latestSample.timestamp, now, geom)
    const headY = midiToY(latestSample.midiNote, height)
    const headColor = directionalCleanColor(latestSample.cents, isDark.value)

    // Head dot: outer glow ring (7 px) + solid color center (5 px)
    ctx.beginPath()
    ctx.arc(headX, headY, 7, 0, Math.PI * 2)
    ctx.fillStyle = headGlowColor
    ctx.fill()

    ctx.beginPath()
    ctx.arc(headX, headY, 5, 0, Math.PI * 2)
    ctx.fillStyle = headColor
    ctx.fill()
  }

  /* Idle preview indicator — orange circle + dashed line + optional note label */
  drawPreviewIndicator(ctx, geom, height, now)
}

function renderLoop() {
  drawChart()
  animationFrameId = requestAnimationFrame(renderLoop)
}

function startRendering() {
  if (animationFrameId !== null) return

  renderLoop()
}

function stopRendering() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }
}

function handleCanvasClick(event: MouseEvent) {
  if (props.isListening) return

  const { offsetX, offsetY } = event
  const hit = markerHitAreas.find(
    (area) =>
      offsetX >= area.x &&
      offsetX <= area.x + area.w &&
      offsetY >= area.y &&
      offsetY <= area.y + area.h,
  )
  if (!hit) return

  emit('markerClick', hit.midiNote)
}

watch(
  () => props.noteInfo,
  (info) => {
    if (!info || !props.isClean) return
    /* In simplify mode, skip the history pipeline entirely — the live cursor
     * is drawn directly from props.noteInfo each frame. */
    if (props.simplifyChart) return

    const now = performance.now()

    /*
     * Use fractional MIDI from the already-smoothed frequency to avoid
     * integer semitone staircase jumps caused by Math.round in frequencyToNote.
     * MIDI formula on the already-smoothed frequency for sub-semitone precision
     */
    const fractionalMidi = 12 * Math.log2(info.frequency / 440) + 69

    samples.push({
      midiNote: fractionalMidi,
      timestamp: now,
      isClean: props.isClean,
      cents: info.cents,
    })

    const isPause = lastSampleTime > 0 && now - lastSampleTime > PAUSE_GAP_MS
    lastSampleTime = now

    // Detect sustained note — only place markers after holding for threshold
    const roundedMidi = Math.round(fractionalMidi)
    if (roundedMidi !== sustainedMidi || isPause) {
      wasTransition =
        sustainedMidi !== null &&
        now - sustainedStartTime < SUSTAINED_THRESHOLD_MS
      sustainedMidi = roundedMidi
      sustainedStartTime = now
      lastMarkerTime = 0
      isFirstMarkerPending = true
    } else {
      const firstMarkerThreshold = wasTransition
        ? SUSTAINED_PASSING_THRESHOLD_MS
        : SUSTAINED_THRESHOLD_MS

      if (
        isFirstMarkerPending &&
        now - sustainedStartTime >= firstMarkerThreshold
      ) {
        const noteLabel = midiToNoteLabel(roundedMidi)
        noteMarkers.push({
          midiNote: roundedMidi,
          timestamp: now,
          label: noteLabel.label,
          showLabel: true,
        })
        lastMarkerTime = now
        isFirstMarkerPending = false
      } else if (
        !isFirstMarkerPending &&
        now - lastMarkerTime >= SUSTAINED_THRESHOLD_MS
      ) {
        const noteLabel = midiToNoteLabel(roundedMidi)
        noteMarkers.push({
          midiNote: roundedMidi,
          timestamp: now,
          label: noteLabel.label,
          showLabel: false,
        })
        lastMarkerTime = now
      }
    }

    // Prune old samples
    const cutoff = now - HISTORY_RETENTION_MS
    while (samples.length > 0 && samples[0].timestamp < cutoff) {
      samples.shift()
    }

    while (noteMarkers.length > 0 && noteMarkers[0].timestamp < cutoff) {
      noteMarkers.shift()
    }
  },
)

watch(
  () => [props.midiMin, props.midiMax],
  () => drawChart(),
)

watch(
  () => props.isRtl,
  () => drawChart(),
)

watch(
  () => props.activeMidi,
  () => drawChart(),
)

/* Scrolling a finished round, and Play again / Settings clearing its targets —
 * the render loop may be stopped by then, so repaint explicitly. */
watch(
  () => [props.viewOffsetMs, props.targets],
  () => drawChart(),
)

watch(
  () => props.isListening,
  (listening) => {
    if (listening) {
      pausedAt = null
      avatarTailYs = []
      samples = []
      noteMarkers = []
      sustainedMidi = null
      sustainedStartTime = 0
      lastMarkerTime = 0
      lastSampleTime = 0
      isFirstMarkerPending = true
      wasTransition = false
      startRendering()
    } else {
      pausedAt = performance.now()
      /* Game canvas never replays history — drop any in-flight samples so the
       * Complete-state freeze frame doesn't paint a stray trace or head dot. */
      samples = []
      noteMarkers = []
      drawChart()
      /* Keep rendering if the idle preview is active */
      if (props.previewMidi == null) {
        stopRendering()
      }
    }
  },
)

watch(
  () => props.replayProgress,
  (progress) => {
    if (progress != null) {
      startRendering()
    } else if (!props.isListening) {
      drawChart()
      stopRendering()
    }
  },
)

watch(
  () => props.previewMidi,
  (midi) => {
    if (props.isListening) return

    if (midi != null) {
      startRendering()
    } else if (props.replayProgress == null) {
      drawChart()
      stopRendering()
    }
  },
)

/* When previewMidi stays constant but the frequency or label moves (e.g. the
 * simulated cents slider on a test page) or cents are switched on in Settings,
 * the existing previewMidi watcher won't fire and the render loop may not be
 * running — repaint explicitly. */
watch(
  () => [
    props.previewFrequency,
    props.previewNoteLabel,
    isGameCentsEnabled.value,
  ],
  () => {
    if (props.isListening) return
    if (props.previewMidi == null) return

    drawChart()
  },
)

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  nextTick(() => {
    drawChart()
  })

  const canvas = canvasRef.value
  const parent = canvas?.parentElement
  if (parent) {
    resizeObserver = new ResizeObserver(() => {
      drawChart()
    })
    resizeObserver.observe(parent)
  }
})

function getSamples(): PitchSample[] {
  return [...samples]
}

function getTargetViewportOrigin(
  targetId: number,
): { x: number; y: number } | null {
  const canvas = canvasRef.value
  const parent = canvas?.parentElement
  if (!canvas || !parent) return null

  const target = props.targets?.find((t) => t.id === targetId)
  if (!target) return null

  const rect = parent.getBoundingClientRect()
  const now = pausedAt ?? performance.now()
  const geom = computeGeometry(rect.width, props.isRtl ?? false)
  const x = timeToX(target.dueTime, now, geom)
  const y = midiToY(target.midi, rect.height)

  return {
    x: (rect.left + x) / window.innerWidth,
    y: (rect.top + y) / window.innerHeight,
  }
}

defineExpose({ getSamples, getTargetViewportOrigin })

onUnmounted(() => {
  stopRendering()
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="absolute inset-0 h-full w-full rounded-lg bg-(--p-content-background) dark:bg-(--p-surface-900)/50"
    :class="!isListening ? 'cursor-pointer' : ''"
    @click="handleCanvasClick"
  />
</template>
