import { isNaturalMidi } from '@/components/notes/notesScales'
import { withAlpha } from '@/utils/cssColor'
import { midiToNoteLabel } from '@/utils/noteUtils'

/* A band on every sharp note, like the black keys. The text colour at this
 * strength is a whisper in both themes. */
const SHARP_ROW_ALPHA = { light: 0.05, dark: 0.06 }
const C_LINE_ALPHA = 0.2
const C_LABEL_ALPHA = 0.45
/* px — thinner rows than this blur into a grey pattern on the widest ranges */
const MIN_ROW_HEIGHT_PX = 4

type PianoRowsParams = {
  /* px — where the rows start and end */
  left: number
  right: number
  midiMin: number
  midiMax: number
  /* Each chart keeps its own MIDI→Y mapping; pass it as a closure. */
  midiToY: (midi: number) => number
  /* Notes the axis already names */
  axisMidis: number[]
  /* The axis is on the right, so a C is named at the left end of its line */
  isAxisOnRight?: boolean
  textColor: string
  isDark: boolean
}

/** The rows of a piano roll, behind a game chart: a faint band on every sharp
 * note and a stronger line at each C, where the octaves begin. */
export function drawPianoRows(
  ctx: CanvasRenderingContext2D,
  params: PianoRowsParams,
) {
  const { left, right, midiMin, midiMax, midiToY, textColor, isDark } = params
  const isAxisOnRight = params.isAxisOnRight ?? false
  const top = midiToY(midiMax)
  const bottom = midiToY(midiMin)
  const rowHeight = (bottom - top) / (midiMax - midiMin)
  const hasRows = rowHeight >= MIN_ROW_HEIGHT_PX

  ctx.save()
  ctx.lineWidth = 1
  ctx.font = '11px monospace'
  ctx.textAlign = isAxisOnRight ? 'left' : 'right'
  ctx.textBaseline = 'bottom'

  for (let midi = midiMin; midi <= midiMax; midi++) {
    const y = midiToY(midi)

    if (hasRows && !isNaturalMidi(midi)) {
      /* Half a row either side of the note, cut off at the chart's ends */
      const rowTop = Math.max(top, y - rowHeight / 2)
      const rowBottom = Math.min(bottom, y + rowHeight / 2)
      ctx.fillStyle = withAlpha(
        textColor,
        isDark ? SHARP_ROW_ALPHA.dark : SHARP_ROW_ALPHA.light,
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

    if (params.axisMidis.includes(midi)) continue

    ctx.fillStyle = withAlpha(textColor, C_LABEL_ALPHA)
    ctx.fillText(
      midiToNoteLabel(midi).label,
      isAxisOnRight ? left : right,
      y - 2, // just above the line
    )
  }
  ctx.restore()
}
