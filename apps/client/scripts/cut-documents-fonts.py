# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools[woff]==4.69.1", "skia-pathops==0.9.2"]
# ///
"""`uv run apps/client/scripts/cut-documents-fonts.py` cuts the new app's fonts for the iPad from the
web's: a TrueType file for each weight and slant, since iPadOS can't thicken or slant one itself."""

import math
from pathlib import Path

import pathops
from fontTools.misc.transform import Transform
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTS = Path(__file__).parent.parent / "assets/documents"
SLANT_DEGREES = 10
BOLD_STROKE_OF_SIZE = 0.55 / 16

WEIGHTS = {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700}


def main():
    for style, weight in WEIGHTS.items():
        cut("Gabarito", "Gabarito", style, weight, of_weight=weight)
    for style in ("SemiBold", "Bold"):
        weight = WEIGHTS[style]
        cut("Gabarito", "Gabarito", f"{style}Italic", weight, slanted=True, of_weight=weight)
    for style, bold, slanted in (
        ("Book", False, False),
        ("BookItalic", False, True),
        ("Bold", True, False),
        ("BoldItalic", True, True),
    ):
        weight = 700 if bold else 400
        cut("ShantellSans-Book", "Shantell Sans", style, weight, thickened=bold, slanted=slanted)


def cut(source, family, style, weight, thickened=False, slanted=False, of_weight=None):
    font = TTFont(FONTS / f"{source}.woff2", recalcTimestamp=False)
    if of_weight:
        font = instancer.instantiateVariableFont(font, {"wght": of_weight})
    font.flavor = None
    if thickened or slanted:
        redraw(font, thickened, slanted)
    name(font, family, style, weight, slanted)
    font.save(FONTS / f"{family.replace(' ', '')}-{style}.ttf")


def redraw(font, thickened, slanted):
    glyphs, outlines, widths = font.getGlyphSet(), font["glyf"], font["hmtx"]
    stroke = BOLD_STROKE_OF_SIZE * font["head"].unitsPerEm
    slant = math.tan(math.radians(SLANT_DEGREES)) if slanted else 0
    drawn = {}
    for glyph in font.getGlyphOrder():
        path = pathops.Path()
        glyphs[glyph].draw(path.getPen(glyphSet=glyphs))
        if not list(path):
            continue
        pen = TTGlyphPen(None)
        thick = thicken(path, stroke) if thickened else path
        thick.draw(TransformPen(pen, Transform(1, 0, slant, 1, 0, 0)))
        drawn[glyph] = pen.glyph()
    for glyph, outline in drawn.items():
        outlines[glyph] = outline
        outline.recalcBounds(outlines)
        widths[glyph] = (widths[glyph][0], outline.xMin)
    for hints in ("fpgm", "prep", "cvt ", "gasp"):
        if hints in font:
            del font[hints]


def thicken(path, stroke):
    edge = pathops.Path(path)
    edge.stroke(stroke, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    edge.convertConicsToQuads(0.25)
    edge.simplify(fix_winding=True)
    path.simplify(fix_winding=True)
    return pathops.op(path, edge, pathops.PathOp.UNION, fix_winding=True)


def name(font, family, style, weight, slanted):
    licence_and_credits = (0, 5, 8, 9, 11, 12, 13, 14)
    names = font["name"]
    names.names = [kept for kept in names.names if kept.nameID in licence_and_credits]
    file_name = f"{family.replace(' ', '')}-{style}"
    called = {
        1: f"{family} {style}",
        2: "Regular",
        3: file_name,
        4: f"{family} {style}",
        6: file_name,
        16: family,
        17: style,
    }
    for which, says in called.items():
        names.setName(says, which, 3, 1, 0x409)
    font["OS/2"].usWeightClass = weight
    regular, italic = 0b1000000, 0b0000001
    others = font["OS/2"].fsSelection & ~0b1100001
    font["OS/2"].fsSelection = others | (italic if slanted else regular)
    font["head"].macStyle = 0b10 if slanted else 0
    if slanted:
        font["post"].italicAngle = -SLANT_DEGREES
    if "STAT" in font:
        del font["STAT"]


main()
