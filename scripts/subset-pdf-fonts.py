"""Rebuilds public/fonts, the Noto fonts embedded in exported note PDFs.

Usage: python3 scripts/subset-pdf-fonts.py <folder with the static Noto TTFs>
(requires fonttools; Fedora ships the fonts in /usr/share/fonts/google-noto)

Glyphs are padded to 4 bytes because @pdf-lib/fontkit copies glyph data as-is
into a short-format loca table, which cannot address odd offsets.
"""
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

FONTS = ["NotoSerif-Regular", "NotoSerif-Bold", "NotoSerif-Italic", "NotoSerif-BoldItalic", "NotoSans-Bold", "NotoSans-BoldItalic", "NotoSansMono-Regular", "NotoSansMono-Bold"]
# Latin (with extensions and Vietnamese), Greek, Cyrillic, punctuation and common symbols.
UNICODES = "U+0000-024F,U+0259,U+02B0-02FF,U+0300-036F,U+0370-03FF,U+0400-04FF,U+1E00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2150-218F,U+2190-21FF,U+2200-22FF,U+2500-257F,U+25A0-25FF,U+FB00-FB06"

source = Path(sys.argv[1])
target = Path(__file__).parent.parent / "public" / "fonts"
for name in FONTS:
    options = subset.Options()
    options.layout_features = ["kern", "liga"]
    options.hinting = False
    font = TTFont(source / f"{name}.ttf")
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=subset.parse_unicodes(UNICODES))
    subsetter.subset(font)
    font["glyf"].padding = 4
    font.save(target / f"{name}.ttf")
