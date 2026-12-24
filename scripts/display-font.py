"""Rebuild Peak Display with fonttools[woff]==4.60.2 and the upstream Mona Sans variable TTF."""
import hashlib
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest() != 'fd6e79634b5ae804a45aac7e2e3c2a325b41291fba59034f4732b0135b8475b3':
    raise ValueError('Expected MonaSans[wdth,wght].ttf v2.000 from google/fonts/ofl/monasans')


def build(weights, widths, family, target):
    font = TTFont(source, recalcTimestamp=False)
    instantiateVariableFont(font, {'wght': weights, 'wdth': widths}, inplace=True)
    opts = subset.Options()
    opts.layout_features = ['calt', 'ccmp', 'kern', 'locl', 'liga', 'tnum', 'mark', 'mkmk', 'rvrn', 'rlig']
    opts.name_IDs += [13, 14]
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=[i for i in font.getBestCmap() if i < 0x250 or 0x2b0 <= i <= 0x36f
                           or 0x1e00 <= i <= 0x1eff or 0x2000 <= i <= 0x22ff or i in (0xFEFF, 0xFFFD)])
    sub.subset(font)
    # Use distinct family names for the OFL derivatives and for selection in resvg.
    postscript = family.replace(' ', '')
    for key, value in {1: family, 2: 'Regular', 3: '1.000;WP;' + postscript, 4: family, 6: postscript}.items():
        font['name'].setName(value, key, 3, 1, 0x409)
    if target.endswith('woff2'):
        font.flavor = 'woff2'
    font.save(root / target)


build((550, 900), (100, 125), 'Peak Display', 'src/ui/peak-display.woff2')
build(800, 115, 'Peak Wide', 'server/PeakWide.ttf')
build(750, 100, 'Peak Display', 'server/PeakDisplay.ttf')
