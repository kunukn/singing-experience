"""
Builds src/assets/fonts/accidentals.woff2: a variable font (wght 100-900) that
holds only the music sharp, flat and natural signs (U+266F, U+266D, U+266E).

Why: no system UI font draws these alike. Roboto (Android) has none, so Chrome
falls back to Noto Music, whose sharp is an engraving glyph centred on a staff
line that hangs a quarter of an em below the baseline. SF Pro (iOS) draws its
own, bold and sitting on the baseline. style.css loads this font first, behind
a unicode-range, so every platform draws the same glyphs at the text's weight.

The glyphs are drawn here, not taken from another font: the open fonts that
have them are either staff-centred too (Noto Music, Noto Sans Math, Andika) or
only come in one hairline weight (DejaVu Sans).

Run after changing a glyph (the .woff2 is committed, so nobody else needs to):

    python3 -m venv .temp/font-venv
    .temp/font-venv/bin/pip install fonttools brotli
    .temp/font-venv/bin/python scripts/build-accidentals-font.py
"""

from pathlib import Path

from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.varLib import build as build_variable_font

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "src" / "assets" / "fonts" / "accidentals.woff2"
FAMILY = "Accidentals"

UNITS_PER_EM = 1000
# Roboto's and SF Pro's line metrics, so the font never grows a line box
ASCENT = 928
DESCENT = -244
SIDE_BEARING = 40

# Stroke thickness at the two ends of the weight axis. Linear in between: 400
# lands on ~76 and 700 on ~111. Lighter than a letter's stem, as in SF Pro: a
# sign this dense, drawn at the letters' weight, reads as a blot.
STEM_THIN = 40  # wght 100
STEM_BLACK = 135  # wght 900

# The height the signs span, from a little above the baseline to the cap
# height, so a sharp reads as an accidental beside the letter, not as a "#"
BOTTOM = 70
TOP = 710

# Every straight stroke climbs to the right at this rise per unit of x, the way
# engravers slant a sharp's bars; stem ends are cut along the same line
SLOPE = 0.19


def parallelogram(pen, x_start, x_end, y_bottom, y_top):
    """Upright sides at x_start and x_end; bottom and top edges follow SLOPE"""
    climb = (x_end - x_start) * SLOPE
    pen.moveTo((x_start, y_bottom))
    pen.lineTo((x_start, y_top))
    pen.lineTo((x_end, y_top + climb))
    pen.lineTo((x_end, y_bottom + climb))
    pen.closePath()


def draw_sharp(pen, stem):
    """
    Two upright stems crossed by two bars that climb to the right. The bars
    overhang the stems on both sides; the counters shrink as the strokes grow
    so the sign keeps its footprint across weights.
    """
    overhang = 45 + stem * 0.1
    counter_x = 190 - stem * 0.45
    counter_y = 170 - stem * 0.35
    width = overhang * 2 + stem * 2 + counter_x
    left = SIDE_BEARING
    right = left + width

    stem_bottom = BOTTOM
    stem_top = TOP - width * SLOPE  # so the right stem's tip lands on TOP
    for x in (left + overhang, right - overhang - stem):
        y_offset = (x - left) * SLOPE
        parallelogram(pen, x, x + stem, stem_bottom + y_offset, stem_top + y_offset)

    # Bars centred on the stems' slanted midline, one counter apart
    middle = (stem_bottom + stem_top) / 2
    for bar_bottom in (
        middle - counter_y / 2 - stem,
        middle + counter_y / 2,
    ):
        parallelogram(pen, left, right, bar_bottom, bar_bottom + stem)

    return right + SIDE_BEARING


def draw_flat(pen, stem):
    """
    A tall stem with a teardrop bowl on its lower right: round at the top,
    tapering into the stem near the bottom.
    """
    left = SIDE_BEARING + 20
    stem_right = left + stem
    stem_middle = left + stem / 2
    top = TOP - stem * SLOPE
    parallelogram(pen, left, stem_right, BOTTOM, top)

    bowl_top = 500 + stem * 0.2
    bowl_right = stem_right + 170 + stem * 0.55
    bowl_middle = (stem_right + bowl_right) / 2
    tip = BOTTOM + 30

    # Outer edge, clockwise: from inside the stem over the top, round the
    # right side and down to the tip, which also lies inside the stem
    pen.moveTo((stem_middle, bowl_top - 100))
    pen.qCurveTo((stem_right + 20, bowl_top), (bowl_middle, bowl_top))
    pen.qCurveTo((bowl_right, bowl_top), (bowl_right, bowl_top - 150))
    pen.qCurveTo((bowl_right, tip + 120), (stem_middle, tip))
    pen.closePath()

    # Counter, anticlockwise to cut a hole: its left edge is the stem's right
    # edge, so it never bites into the stem. The bowl's stroke is heavier on
    # the right, as in print.
    side = stem * 1.05
    cap = stem * 0.8
    inner_right = bowl_right - side
    inner_top = bowl_top - cap
    inner_bottom = tip + 40 + stem * 1.1
    inner_middle = (stem_right + inner_right) / 2
    pen.moveTo((stem_right, inner_top - 90))
    pen.lineTo((stem_right, inner_bottom))
    pen.qCurveTo((inner_right, inner_bottom + 60), (inner_right, inner_top - 110))
    pen.qCurveTo((inner_right, inner_top), (inner_middle, inner_top))
    pen.qCurveTo((stem_right, inner_top), (stem_right, inner_top - 90))
    pen.closePath()

    return bowl_right + SIDE_BEARING


def draw_natural(pen, stem):
    """
    The left stem rises from the lower bar to the cap height, the right one
    drops from the upper bar to the bottom; two climbing bars join them.
    """
    counter_x = 150 - stem * 0.3
    counter_y = 150 - stem * 0.3
    left = SIDE_BEARING + 20
    width = stem * 2 + counter_x
    right = left + width
    climb = (width - stem) * SLOPE

    lower_bar = (BOTTOM + TOP) / 2 - climb / 2 - counter_y / 2 - stem
    upper_bar = lower_bar + stem + counter_y
    parallelogram(pen, left, left + stem, lower_bar, TOP - stem * SLOPE)
    parallelogram(pen, right - stem, right, BOTTOM, upper_bar + climb + stem - stem * SLOPE)
    for bar_bottom in (lower_bar, upper_bar):
        parallelogram(pen, left, right, bar_bottom, bar_bottom + stem)

    return right + SIDE_BEARING + 20


GLYPHS = {
    "sharp": (0x266F, draw_sharp),
    "flat": (0x266D, draw_flat),
    "natural": (0x266E, draw_natural),
}


def build_master(stem, path):
    glyph_order = [".notdef", *GLYPHS]
    builder = FontBuilder(UNITS_PER_EM, isTTF=True)
    builder.setupGlyphOrder(glyph_order)
    builder.setupCharacterMap({code: name for name, (code, _) in GLYPHS.items()})

    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (0, 0)}
    for name, (_, draw) in GLYPHS.items():
        pen = TTGlyphPen(None)
        advance = round(draw(pen, stem))
        glyph = pen.glyph()
        glyph.recalcBounds(None)
        # Contours overlap (stems under bars); the flag tells rasterisers so
        glyph.flags[0] |= 0x40
        glyphs[name] = glyph
        metrics[name] = (advance, glyph.xMin)

    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)
    builder.setupNameTable({"familyName": FAMILY, "styleName": "Regular"})
    builder.setupOS2(
        sTypoAscender=ASCENT,
        sTypoDescender=DESCENT,
        usWinAscent=ASCENT,
        usWinDescent=-DESCENT,
        sCapHeight=TOP,
    )
    builder.setupPost()
    builder.save(path)


def main():
    work = ROOT / ".temp" / "accidentals-font"
    work.mkdir(parents=True, exist_ok=True)

    document = DesignSpaceDocument()
    axis = AxisDescriptor()
    axis.tag, axis.name = "wght", "Weight"
    axis.minimum, axis.default, axis.maximum = 100, 400, 900
    document.addAxis(axis)

    # The default must be a master, so 400 is one: its stem is the line's value
    masters = {100: STEM_THIN, 400: STEM_THIN + (STEM_BLACK - STEM_THIN) * 3 / 8, 900: STEM_BLACK}
    for weight, stem in masters.items():
        path = work / f"master-{weight}.ttf"
        build_master(stem, path)
        source = SourceDescriptor()
        source.path = str(path)
        source.location = {"Weight": weight}
        document.addSource(source)

    font, _, _ = build_variable_font(document)
    font.flavor = "woff2"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUTPUT)
    print(f"{OUTPUT.relative_to(ROOT)}: {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
