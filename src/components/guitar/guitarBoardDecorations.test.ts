import { describe, expect, it, test } from 'vitest'
import {
  INLAY_DOT_SIZE,
  buildGuitarInlays,
  buildGuitarStringLines,
  guitarFretWireTop,
  guitarLabelTone,
  guitarLabelToneClass,
  guitarScaleDotClass,
  guitarScaleLabelClass,
  isGuitarAccidentalMidi,
  isGuitarSameTone,
} from './guitarBoardDecorations'
import {
  FRET_ROW_HEIGHT,
  FRET_WIRE_HEIGHT,
  GUITAR_FRET_ROW_COUNT,
  GUITAR_STRING_COUNT,
  SINGLE_INLAY_FRETS,
  buildGuitarLayout,
} from './guitarLayout'
import { GUITAR_TUNINGS } from '@/utils/guitarTunings'

/* A wire is centred on its fret boundary, so it rides this far above it. */
const WIRE_RISE = Math.floor(FRET_WIRE_HEIGHT / 2)

/* px — a round string width keeps the expected positions readable. */
const STRING_WIDTH = 40
const BOARD_HEIGHT = GUITAR_FRET_ROW_COUNT * FRET_ROW_HEIGHT // 690
/* The boundary between strings 4 and 3 — where every inlay is centred. */
const BOARD_CENTER = (GUITAR_STRING_COUNT / 2) * STRING_WIDTH // 120

describe('buildGuitarInlays', () => {
  it('marks every single-dot fret plus the 12th fret pair', () => {
    expect(buildGuitarInlays(STRING_WIDTH)).toHaveLength(
      SINGLE_INLAY_FRETS.length + 2,
    )
  })

  it('gives every dot a unique key', () => {
    const keys = buildGuitarInlays(STRING_WIDTH).map((dot) => dot.key)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('centres the single dots on the board centre line', () => {
    const singles = buildGuitarInlays(STRING_WIDTH).slice(
      0,
      SINGLE_INLAY_FRETS.length,
    )

    for (const dot of singles) {
      expect(dot.left).toBe(BOARD_CENTER)
    }
  })

  it('lands the 12th fret pair on the string 5/4 and 3/2 boundaries', () => {
    const pair = buildGuitarInlays(STRING_WIDTH).slice(
      SINGLE_INLAY_FRETS.length,
    )

    /* One whole column either side of centre, as on a real neck. */
    expect(pair[0].left).toBe(BOARD_CENTER - STRING_WIDTH)
    expect(pair[1].left).toBe(BOARD_CENTER + STRING_WIDTH)
    expect(pair[0].top).toBe(pair[1].top)
  })

  it('scales with the string width', () => {
    const wideInlays = buildGuitarInlays(STRING_WIDTH * 2)
    const [wide] = wideInlays

    expect(wide.left).toBe(BOARD_CENTER * 2)
    /* Rows are a fixed semitone unit, so the pitch axis must not move. */
    expect(wide.top).toBe(buildGuitarInlays(STRING_WIDTH)[0].top)

    /* The 12th fret spread is a share of the board, not a px constant, so the
     * pair keeps its proportions on a wider board rather than bunching up. */
    const pair = wideInlays.slice(SINGLE_INLAY_FRETS.length)
    expect(pair[0].left).toBe(BOARD_CENTER * 2 - STRING_WIDTH * 2)
    expect(pair[1].left).toBe(BOARD_CENTER * 2 + STRING_WIDTH * 2)
  })

  test('places the 12th fret pair on the octave row', () => {
    const pair = buildGuitarInlays(STRING_WIDTH).slice(
      SINGLE_INLAY_FRETS.length,
    )

    /* 12 is written out because it is the spec — the octave is the 12th fret
     * on any neck. A dot's centre sits half a row below the top of its row. */
    expect(pair[0].top + INLAY_DOT_SIZE / 2).toBe(12.5 * FRET_ROW_HEIGHT)
  })
})

describe('buildGuitarStringLines', () => {
  it('runs each line down the centre of its column, where the names sit', () => {
    const lines = buildGuitarStringLines(STRING_WIDTH)

    expect(lines.map((line) => line.left)).toEqual([20, 60, 100, 140, 180, 220])
  })

  it('tapers from the wound low E down to the thin high E', () => {
    const widths = buildGuitarStringLines(STRING_WIDTH).map(
      (line) => line.width,
    )

    expect(widths[0]).toBeCloseTo(2.5)
    expect(widths[GUITAR_STRING_COUNT - 1]).toBeCloseTo(1)

    for (let index = 1; index < widths.length; index++) {
      expect(widths[index]).toBeLessThan(widths[index - 1])
    }
  })
})

describe('guitarFretWireTop', () => {
  it('sits the wire at the bottom of its fret row', () => {
    expect(guitarFretWireTop(0, BOARD_HEIGHT)).toBe(FRET_ROW_HEIGHT - WIRE_RISE)
    expect(guitarFretWireTop(3, BOARD_HEIGHT)).toBe(
      4 * FRET_ROW_HEIGHT - WIRE_RISE,
    )
  })

  it('tucks the last wire inside the board', () => {
    const lastFret = GUITAR_FRET_ROW_COUNT - 1

    /* Unclamped it would land at exactly boardHeight and push its own height
     * past the box — a permanent scrollbar on a board that fits. */
    expect(guitarFretWireTop(lastFret, BOARD_HEIGHT)).toBe(
      BOARD_HEIGHT - FRET_WIRE_HEIGHT,
    )
  })

  test('keeps every wire inside the board, its own height included', () => {
    /* The top alone is not enough: a wire that starts a pixel above the bottom
     * edge still hangs its second pixel past the box. */
    for (let fret = 0; fret < GUITAR_FRET_ROW_COUNT; fret++) {
      expect(
        guitarFretWireTop(fret, BOARD_HEIGHT) + FRET_WIRE_HEIGHT,
      ).toBeLessThanOrEqual(BOARD_HEIGHT)
    }
  })
})

describe('at a resized row height', () => {
  const TALL_ROW = 38
  const TALL_BOARD = GUITAR_FRET_ROW_COUNT * TALL_ROW

  it('keeps the inlays centred in their taller rows', () => {
    const [firstSingle] = buildGuitarInlays(STRING_WIDTH, TALL_ROW)
    const [firstInlayFret] = SINGLE_INLAY_FRETS

    expect(firstSingle.top + INLAY_DOT_SIZE / 2).toBe(
      firstInlayFret * TALL_ROW + TALL_ROW / 2,
    )
  })

  it('keeps the wires on the taller row boundaries, last one still tucked in', () => {
    expect(guitarFretWireTop(0, TALL_BOARD, TALL_ROW)).toBe(
      TALL_ROW - WIRE_RISE,
    )
    expect(guitarFretWireTop(3, TALL_BOARD, TALL_ROW)).toBe(
      4 * TALL_ROW - WIRE_RISE,
    )
    expect(
      guitarFretWireTop(GUITAR_FRET_ROW_COUNT - 1, TALL_BOARD, TALL_ROW),
    ).toBe(TALL_BOARD - FRET_WIRE_HEIGHT)
  })
})

describe('scale highlight classes', () => {
  test('gives the root a different dot from the other scale tones', () => {
    expect(guitarScaleDotClass('root')).not.toBeNull()
    expect(guitarScaleDotClass('scale')).not.toBeNull()
    expect(guitarScaleDotClass('root')).not.toBe(guitarScaleDotClass('scale'))
  })

  it('leaves an unhighlighted cell bare', () => {
    expect(guitarScaleDotClass(null)).toBeNull()
    expect(guitarScaleLabelClass(null)).toBeNull()
  })

  test('steps the natural and the muted reading back by different amounts, leaving an emphasized name to the fret button', () => {
    expect(guitarLabelToneClass('emphasized')).toBeNull()
    expect(guitarLabelToneClass('natural')).not.toBeNull()
    expect(guitarLabelToneClass('muted')).not.toBeNull()
    expect(guitarLabelToneClass('natural')).not.toBe(
      guitarLabelToneClass('muted'),
    )
  })
})

describe('guitarLabelTone', () => {
  it('leaves a name in the scale emphasized, accidental or not', () => {
    expect(guitarLabelTone('emphasized', true, false)).toBe('emphasized')
    expect(guitarLabelTone('emphasized', true, true)).toBe('emphasized')
  })

  it('recedes every name outside the selected scale equally', () => {
    /* Promoting the out-of-scale naturals here would argue with the highlight
     * the singer just asked for — membership is the only figure worth reading
     * while a scale is on. */
    expect(guitarLabelTone('diminished', true, false)).toBe('muted')
    expect(guitarLabelTone('diminished', true, true)).toBe('muted')
  })

  it('splits naturals from accidentals once no scale is competing', () => {
    expect(guitarLabelTone('diminished', false, false)).toBe('natural')
    expect(guitarLabelTone('diminished', false, true)).toBe('muted')
  })
})

describe('isGuitarAccidentalMidi', () => {
  it('marks the five sharp/flat pitch classes and no others', () => {
    /* C4 = 60, so the octave from it covers every pitch class once. */
    const accidentals = Array.from({ length: 12 }, (_, index) => 60 + index)
      .filter(isGuitarAccidentalMidi)
      .map((midi) => midi - 60)

    expect(accidentals).toEqual([1, 3, 6, 8, 10])

    /* The same in every octave, including below middle C. E2 (40) is the low open string, F♯2 (42) the first accidental above it. */
    expect(isGuitarAccidentalMidi(40)).toBe(false)
    expect(isGuitarAccidentalMidi(41)).toBe(false) // F2 — a natural
    expect(isGuitarAccidentalMidi(42)).toBe(true)
    expect(isGuitarAccidentalMidi(0)).toBe(false)
  })
})

describe('isGuitarSameTone', () => {
  const { cells } = buildGuitarLayout(
    STRING_WIDTH,
    GUITAR_TUNINGS.standard.midi,
  )
  const C4 = 60

  it('rings every place C4 sits in standard tuning — one per string that reaches it', () => {
    const positions = cells
      .filter((cell) => isGuitarSameTone(cell.midi, C4))
      .map((cell) => [cell.stringIndex, cell.fret])

    /* stringIndex 0 is string 6 (low E). String 1 starts at E4, above C4. */
    expect(positions).toEqual([
      [0, 20],
      [1, 15],
      [2, 10],
      [3, 5],
      [4, 1],
    ])
  })

  it('rings nothing while no pitch is pinned', () => {
    expect(cells.some((cell) => isGuitarSameTone(cell.midi, null))).toBe(false)
  })
})
