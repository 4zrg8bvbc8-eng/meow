"""Subset the bundled fonts to the characters the app uses.

Run after changing course text:  python3 tools/build-fonts.py
Needs: pip install fonttools brotli
Fonts are © their authors under the SIL Open Font License 1.1 (see www/licenses).
"""
import pathlib, re
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'fonts-src'
OUT = ROOT / 'www' / 'fonts'
OUT.mkdir(exist_ok=True)

text = ''.join(p.read_text(encoding='utf-8') for p in (ROOT / 'www').rglob('*') if p.suffix in ('.js', '.html', '.css') and 'data' not in p.parts and 'vendor' not in p.parts and 'lang' not in p.parts)
chars = set(c for c in text if ord(c) > 0x2000)
chars |= set(chr(c) for c in range(0x20, 0x7f))          # ASCII
chars |= set(chr(c) for c in range(0x3000, 0x3100))      # CJK punctuation + hiragana
chars |= set(chr(c) for c in range(0x30a0, 0x3100))      # katakana
chars |= set(chr(c) for c in range(0xa0, 0x180))       # Latin-1 + Latin Extended-A (Spanish, French, German, Portuguese)
chars |= set('…–—‘’“”•·×→←↑↓★☆♪○◯✕✓éèāīūēō°¥€£')
uni = ''.join(sorted(chars))

jobs = {
    'ZenMaruGothic-Medium.ttf': 'zen-maru-500.woff2',
    'ZenMaruGothic-Bold.ttf': 'zen-maru-700.woff2',
    'ZenMaruGothic-Black.ttf': 'zen-maru-900.woff2',
    'KleeOne-SemiBold.ttf': 'klee-one-600.woff2',
}
for src, dst in jobs.items():
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    font = subset.load_font(str(SRC / src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=uni)
    sub.subset(font)
    subset.save_font(font, str(OUT / dst), opts)
    print(dst, (OUT / dst).stat().st_size // 1024, 'KB')
print(len(uni), 'characters')
