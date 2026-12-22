import { describe, expect, test, vi } from 'vitest'
import {
  clampPitchY,
  drawPitchLine,
  pitchLineColors,
  resolveEffectiveMidi,
} from './pitchLineRenderer'
import {
  cleanPitchColor,
  cleanPitchTextColor,
  directionalTextColor,
  OFF_CENTS,
} from './pitchColors'
import { OUT_OF_RANGE_OVERFLOW_PX } from '@/constants/chartStyles'

/* On target the line is the theme's clean green, whatever shade that is. The
 * alphas are the renderer's own: line 0.3, dot 0.8. The label is text, so it
 * has the green for text. */
const onTargetColors = (isDark: boolean) => ({
  line: cleanPitchColor(isDark, 0.3),
  dot: cleanPitchColor(isDark, 0.8),
  label: cleanPitchTextColor(isDark),
})

/* The fixed palettes, each pinned once in 'pitchLineColors' below. Every other
 * test only asks which palette won. */
const OUT_OF_RANGE_COLORS = pitchLineColors({ isOutOfRange: true })
const IN_RANGE_COLORS = pitchLineColors({ isOutOfRange: false })
const HIGH_LANE_COLORS = pitchLineColors({
  isOutOfRange: false,
  isHighLane: true,
})

describe('resolveEffectiveMidi', () => {
  test('returns fractional MIDI from a valid frequency (A4 = 440 Hz → 69)', () => {
    expect(resolveEffectiveMidi(50, 440)).toBeCloseTo(69, 10)
  })

  test('falls back when frequency is missing or non-positive', () => {
    expect(resolveEffectiveMidi(57, null)).toBe(57)
    expect(resolveEffectiveMidi(57)).toBe(57)
    expect(resolveEffectiveMidi(57, 0)).toBe(57)
    expect(resolveEffectiveMidi(57, -10)).toBe(57)
  })
})

describe('clampPitchY', () => {
  /* The renderer pads 16 px top and bottom unless told otherwise, so at this
   * height the padded band is [16, 84]. An off-chart line stops
   * OUT_OF_RANGE_OVERFLOW_PX past either edge of it. */
  const HEIGHT = 100
  const DEFAULT_PADDING = 16

  test('in-range Y passes through unchanged', () => {
    const result = clampPitchY(50, HEIGHT)
    expect(result.isOutOfRange).toBe(false)
    expect(result.clampedY).toBe(50)
  })

  test('above the top padding is out of range and clamped to the overflow edge', () => {
    const result = clampPitchY(-100, HEIGHT)
    expect(result.isOutOfRange).toBe(true)
    expect(result.clampedY).toBe(DEFAULT_PADDING - OUT_OF_RANGE_OVERFLOW_PX)
  })

  test('below the bottom padding is out of range and clamped to the overflow edge', () => {
    const result = clampPitchY(500, HEIGHT)
    expect(result.isOutOfRange).toBe(true)
    expect(result.clampedY).toBe(
      HEIGHT - DEFAULT_PADDING + OUT_OF_RANGE_OVERFLOW_PX,
    )
  })

  test('honors custom paddings', () => {
    const result = clampPitchY(5, HEIGHT, 0, 0)
    expect(result.isOutOfRange).toBe(false)
    expect(result.clampedY).toBe(5)
  })
})

describe('pitchLineColors', () => {
  test('correct (on target) wins over out-of-range → green', () => {
    /* No theme given: the dark theme's green */
    const colors = pitchLineColors({ isOutOfRange: true, isCorrect: true })
    expect(colors).toEqual(onTargetColors(true))
  })

  test("correct uses the light theme's green in light mode", () => {
    const colors = pitchLineColors({
      isOutOfRange: false,
      isCorrect: true,
      isDark: false,
    })
    expect(colors).toEqual(onTargetColors(false))
    expect(colors).not.toEqual(onTargetColors(true))
  })

  test('out-of-range (not correct) → red', () => {
    const colors = pitchLineColors({ isOutOfRange: true })
    expect(colors).toEqual({
      line: 'rgba(239, 68, 68, 0.25)',
      dot: 'rgba(239, 68, 68, 0.7)',
      label: 'rgb(248, 113, 113)',
    })
  })

  test('in range and not correct → orange', () => {
    const colors = pitchLineColors({ isOutOfRange: false })
    expect(colors).toEqual({
      line: 'rgba(251, 146, 60, 0.25)',
      dot: 'rgba(251, 146, 60, 0.7)',
      label: 'rgb(251, 146, 60)',
    })
  })

  test('duet high lane in range → violet', () => {
    const colors = pitchLineColors({ isOutOfRange: false, isHighLane: true })
    expect(colors).toEqual({
      line: 'rgba(167, 139, 250, 0.25)',
      dot: 'rgba(167, 139, 250, 0.7)',
      label: 'rgb(167, 139, 250)',
    })
  })

  test('out-of-range beats the high lane hue → red', () => {
    const colors = pitchLineColors({ isOutOfRange: true, isHighLane: true })
    expect(colors).toEqual(OUT_OF_RANGE_COLORS)
  })

  test('on target beats the high lane hue → green', () => {
    const colors = pitchLineColors({
      isOutOfRange: false,
      isCorrect: true,
      isHighLane: true,
    })
    expect(colors).toEqual(onTargetColors(true))
  })
})

describe('drawPitchLine - cents colour', () => {
  /* A4 sung 30¢ sharp — 1200 cents per octave. */
  const A4_30_CENTS_SHARP = 440 * 2 ** (30 / 1200)

  /* Records the colour in effect when the line, dot and label are painted. */
  function createColorRecordingContext() {
    const recorded = {
      line: null as string | null,
      dot: null as string | null,
      label: null as string | null,
    }
    const ctx = {
      strokeStyle: '',
      fillStyle: '',
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      setLineDash: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(() => {
        recorded.line = ctx.strokeStyle
      }),
      fill: vi.fn(() => {
        recorded.dot = ctx.fillStyle
      }),
      fillText: vi.fn(() => {
        recorded.label = ctx.fillStyle
      }),
    }

    return { ctx: ctx as unknown as CanvasRenderingContext2D, recorded }
  }

  /* Height 100 keeps y 50 inside the padded band and y -100 outside it. */
  function drawColors(options: {
    isOutOfRange?: boolean
    isHighLane?: boolean
    colorForCents?: (cents: number, opacity: number) => string
  }) {
    const { ctx, recorded } = createColorRecordingContext()
    drawPitchLine(ctx, {
      midi: 69,
      frequency: A4_30_CENTS_SHARP,
      height: 100,
      midiToY: () => (options.isOutOfRange ? -100 : 50),
      lineX0: 0,
      lineX1: 100,
      dotX: 50,
      isDark: true,
      isHighLane: options.isHighLane,
      colorForCents: options.colorForCents,
    })

    return recorded
  }

  test('colours an in-range line, dot and label by its cents offset', () => {
    const colorForCents = vi.fn(
      (cents: number, opacity: number) => `cents ${cents} @ ${opacity}`,
    )

    expect(drawColors({ colorForCents })).toEqual({
      line: 'cents 30 @ 0.25',
      dot: 'cents 30 @ 0.7',
      label: directionalTextColor(30, true),
    })
  })

  /* Height 100 with 16px paddings: y -100 is above the chart, y 300 below */
  test.each([
    { side: 'above', y: -100, cents: OFF_CENTS },
    { side: 'below', y: 300, cents: -OFF_CENTS },
  ])(
    'colours an off-chart line $side by direction when asked',
    ({ y, cents }) => {
      const { ctx, recorded } = createColorRecordingContext()
      drawPitchLine(ctx, {
        midi: 69,
        frequency: A4_30_CENTS_SHARP,
        height: 100,
        midiToY: () => y,
        lineX0: 0,
        lineX1: 100,
        dotX: 50,
        isDark: true,
        colorForCents: (c, opacity) => `cents ${c} @ ${opacity}`,
        colorOffChartByDirection: true,
      })

      expect(recorded.dot).toBe(`cents ${cents} @ 0.7`)
    },
  )

  test('keeps the orange palette without a measured frequency', () => {
    const { ctx, recorded } = createColorRecordingContext()
    const colorForCents = vi.fn(() => 'cents-colour')
    drawPitchLine(ctx, {
      midi: 69,
      frequency: null,
      height: 100,
      midiToY: () => 50,
      lineX0: 0,
      lineX1: 100,
      dotX: 50,
      isDark: true,
      colorForCents,
    })

    expect(recorded.dot).toBe(IN_RANGE_COLORS.dot)
    expect(colorForCents).not.toHaveBeenCalled()
  })

  test('keeps the high lane violet', () => {
    const colorForCents = vi.fn(() => 'cents-colour')

    expect(drawColors({ isHighLane: true, colorForCents })).toEqual(
      HIGH_LANE_COLORS,
    )
    expect(colorForCents).not.toHaveBeenCalled()
  })
})

describe('drawPitchLine - cents in the label', () => {
  /* C3 (MIDI 48) sung 20¢ flat — 1200 cents per octave. */
  const C3_20_CENTS_FLAT = 440 * 2 ** ((48 - 69) / 12 - 20 / 1200)

  /* Height 100 with 16px paddings: y 50 is on the chart, y 300 below it */
  test.each([
    { place: 'on the chart', y: 50, isOffChartShown: false, label: 'C3 -20¢' },
    { place: 'below it', y: 300, isOffChartShown: false, label: 'C3' },
    {
      place: 'below it, when asked',
      y: 300,
      isOffChartShown: true,
      label: 'C3 -20¢',
    },
  ])('writes "$label" $place', ({ y, isOffChartShown, label }) => {
    const fillText = vi.fn()
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      setLineDash: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillText,
    } as unknown as CanvasRenderingContext2D
    drawPitchLine(ctx, {
      midi: 48,
      frequency: C3_20_CENTS_FLAT,
      height: 100,
      midiToY: () => y,
      lineX0: 0,
      lineX1: 100,
      dotX: 50,
      isDark: true,
      shouldShowCents: true,
      shouldShowCentsOffChart: isOffChartShown,
    })

    expect(fillText.mock.calls[0][0]).toBe(label)
  })
})

describe('drawPitchLine - side of the label', () => {
  /* 'start' and 'end' swap sides when the page is right to left, which wrote
   * the Arabic label over the dot. Only 'left' and 'right' mean the same on
   * every page. */
  test.each([
    { side: 'right', isRtl: false, x: 70, textAlign: 'left' },
    { side: 'left', isRtl: true, x: 30, textAlign: 'right' },
  ])(
    'runs away from the dot on its $side side, whatever the page direction',
    ({ isRtl, x, textAlign }) => {
      const labels: { x: number; textAlign: string }[] = []
      const ctx = {
        textAlign: '',
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        setLineDash: vi.fn(),
        arc: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        fillText(_text: string, labelX: number) {
          labels.push({ x: labelX, textAlign: this.textAlign })
        },
      }
      drawPitchLine(ctx as unknown as CanvasRenderingContext2D, {
        midi: 48,
        frequency: null,
        height: 100,
        midiToY: () => 50,
        lineX0: 0,
        lineX1: 100,
        dotX: 50,
        labelOffset: 20,
        isDark: true,
        isRtl,
      })

      expect(labels).toEqual([{ x, textAlign }])
    },
  )
})

describe('pitchLineColors - cents colour', () => {
  const colorForCents = (cents: number, opacity: number) =>
    `cents ${cents} @ ${opacity}`

  test('uses the cents colour for a plain in-range line', () => {
    expect(
      pitchLineColors({ isOutOfRange: false, cents: -12, colorForCents }),
    ).toEqual({
      line: 'cents -12 @ 0.25',
      dot: 'cents -12 @ 0.7',
      label: directionalTextColor(-12, true),
    })
  })

  test.each([
    { state: { isCorrect: true }, expected: onTargetColors(true) },
    { state: { isOutOfRange: true }, expected: OUT_OF_RANGE_COLORS },
    { state: { isHighLane: true }, expected: HIGH_LANE_COLORS },
  ])('ranks below $state', ({ state, expected }) => {
    const colors = pitchLineColors({
      isOutOfRange: false,
      ...state,
      cents: 0,
      colorForCents,
    })

    expect(colors).toEqual(expected)
  })

  test('colours off-chart by offChartCents, still below on-target', () => {
    expect(
      pitchLineColors({
        isOutOfRange: true,
        offChartCents: -OFF_CENTS,
        colorForCents,
      }).dot,
    ).toBe(`cents ${-OFF_CENTS} @ 0.7`)
    expect(
      pitchLineColors({
        isOutOfRange: true,
        isCorrect: true,
        offChartCents: -OFF_CENTS,
        colorForCents,
      }).dot,
    ).toBe(onTargetColors(true).dot)
  })
})

describe('drawPitchLine as a sound wave', () => {
  const PITCH_Y = 50
  const AMPLITUDE = 5

  function traceLine(phase: number) {
    const points: { x: number; y: number }[] = []
    const ignore = () => {}
    const ctx = {
      save: ignore,
      restore: ignore,
      beginPath: ignore,
      setLineDash: ignore,
      closePath: ignore,
      stroke: ignore,
      arc: ignore,
      fill: ignore,
      fillText: ignore,
      moveTo: (x: number, y: number) => points.push({ x, y }),
      lineTo: (x: number, y: number) => points.push({ x, y }),
    } as unknown as CanvasRenderingContext2D
    drawPitchLine(ctx, {
      midi: 69,
      frequency: 440,
      height: 100,
      midiToY: () => PITCH_Y,
      lineX0: 40,
      lineX1: 340,
      dotX: 190,
      isDark: true,
      wave: {
        wavelength: 60,
        phase,
        shapeAt: () => ({ amplitude: AMPLITUDE, thickness: 0 }),
      },
    })

    return points
  }

  /* Height means pitch on a chart, so the wave may not wander off the note */
  test.each([0, 1, 4])('stays close to the pitch at phase %s', (phase) => {
    const offsets = traceLine(phase).map((point) => point.y - PITCH_Y)

    expect(Math.max(...offsets)).toBeLessThanOrEqual(AMPLITUDE)
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(-AMPLITUDE)
    // It does swing to both sides
    expect(Math.max(...offsets)).toBeGreaterThan(AMPLITUDE / 2)
    expect(Math.min(...offsets)).toBeLessThan(-AMPLITUDE / 2)
  })

  test('meets both chart edges at the exact pitch', () => {
    const points = traceLine(1)
    const edgePoints = points.filter(({ x }) => x === 40 || x === 340)

    expect(edgePoints.length).toBeGreaterThanOrEqual(2)
    for (const point of edgePoints) expect(point.y).toBeCloseTo(PITCH_Y, 10)
  })
})
