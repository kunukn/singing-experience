/*
 * Beamed notes on a 40×40 grid: two tilted oval heads plus one filled outline
 * for both stems and the beam. Drawn by NoteIcon, and as one path by the
 * confetti notes (NOTE_PATH).
 */
const HEAD_TILT_DEGREES = -20
const HEAD_RADIUS_X = 4
const HEAD_RADIUS_Y = 3
const HEAD_CENTERS = [
  { cx: 13.5, cy: 29.5 },
  { cx: 26.5, cy: 26.5 },
] as const

export const NOTE_HEADS = HEAD_CENTERS.map(({ cx, cy }) => ({
  cx,
  cy,
  rx: HEAD_RADIUS_X,
  ry: HEAD_RADIUS_Y,
  transform: `rotate(${HEAD_TILT_DEGREES} ${cx} ${cy})`,
}))

/*
 * Stems are 2.5 wide with their right edge on each head's rightmost point
 * (x 17.4 / 30.4); the beam keeps a −0.23 slope with vertical ends flush with
 * the stems. Each Q rounds a corner: radius 1 outside, 1.2 where a stem meets
 * the beam's underside. Stem bottoms end hidden inside the heads.
 */
export const NOTE_STEMS_BEAM_PATH =
  'M14.9 29.5V12.6Q14.9 11.6 15.87 11.37L29.43 8.23Q30.4 8 30.4 9V26.5H27.9V14.28Q27.9 13.08 26.73 13.35L18.57 15.25Q17.4 15.52 17.4 16.72V29.5Z'

/*
 * A tilted ellipse as two half arcs between the ends of its long axis. Sweep
 * 1 runs clockwise, as the stems outline does, so with the canvas's nonzero
 * fill the overlaps add up instead of cutting holes.
 */
function headPath({ cx, cy }: (typeof HEAD_CENTERS)[number]) {
  const radians = (HEAD_TILT_DEGREES * Math.PI) / 180
  const dx = HEAD_RADIUS_X * Math.cos(radians)
  const dy = HEAD_RADIUS_X * Math.sin(radians)
  const start = `${(cx - dx).toFixed(2)} ${(cy - dy).toFixed(2)}`
  const end = `${(cx + dx).toFixed(2)} ${(cy + dy).toFixed(2)}`
  const arc = `A${HEAD_RADIUS_X} ${HEAD_RADIUS_Y} ${HEAD_TILT_DEGREES} 1 1`

  return `M${start}${arc} ${end}${arc} ${start}Z`
}

/* Heads, stems and beam as one path, for a canvas (Path2D) */
export const NOTE_PATH =
  HEAD_CENTERS.map(headPath).join('') + NOTE_STEMS_BEAM_PATH

/*
 * The box around the drawn notes: x from the left head's edge (9.6) to the
 * right stem (30.4), y from the beam's top (8) to the left head's bottom
 * (32.6). NoteIcon's square viewBox is centred on the same point.
 */
export const NOTE_BOUNDS = { centerX: 20, centerY: 20.3, size: 24.6 } as const
