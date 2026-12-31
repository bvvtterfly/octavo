#!/usr/bin/env python3
"""Builds fonts/*.woff2, css/fonts.css and js/data/fonts.js from the full font files.

    python3 tools/build_fonts.py <folder with the original .ttf files>

The originals are the variable fonts of the Google Fonts repository (OFL). Each face is cut into scripts, so that a
page downloads only what its text needs. Weight, optical size, small capitals, old-style figures and ligatures stay.
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = lambda *p: {c for a in p for c in (range(a[0], a[1] + 1) if isinstance(a, tuple) else [a])}
LATIN = R((0x20, 0x7e), (0xa0, 0xff), 0x131, 0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, (0x2bb, 0x2bf), 0x2c6, 0x2c7, 0x2c9, 0x2cb, 0x2d8, 0x2d9, 0x2da, 0x2db, 0x2dc, 0x2dd,
          (0x300, 0x304), (0x306, 0x30c), 0x323, 0x325, 0x327, 0x328, 0x32e, 0x331, (0x2000, 0x200b), (0x2010, 0x2027), 0x202f, (0x2030, 0x203a), 0x203b, 0x203f, 0x2042, 0x2044, 0x205f, 0x2070, (0x2074, 0x208e), 0x20ac, 0x2116, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2215, 0x2219, 0x221e, 0x2248, 0x2260, 0x2264, 0x2265, 0x25cc, (0xfb00, 0xfb06))
EXT = R((0x100, 0x24f), (0x250, 0x2ff), (0x305, 0x305), (0x30d, 0x36f), (0x1d00, 0x1dbf), (0x1e00, 0x1eff), (0x20a0, 0x20cf), (0x2100, 0x214f), (0x2150, 0x218f), (0x2c60, 0x2c7f), (0xa720, 0xa7ff)) - LATIN
GREEK = R((0x370, 0x3ff), (0x1f00, 0x1fff)); CYR = R((0x400, 0x52f), (0x2de0, 0x2dff), (0xa640, 0xa69f))
ARAB = R((0x600, 0x6ff), (0x750, 0x77f), (0x8a0, 0x8ff), (0xfb50, 0xfdff), (0xfe70, 0xfeff), (0x200c, 0x200f), 0x2e41); HEB = R((0x591, 0x5f4), (0xfb1d, 0xfb4f), 0x20aa)
SETS = {'latin': LATIN, 'ext': EXT, 'greek': GREEK, 'cyrillic': CYR, 'arabic': ARAB, 'hebrew': HEB}
KEEP = 'kern liga clig calt ccmp locl mark mkmk smcp c2sc onum lnum pnum tnum dlig hlig case init medi fina isol rlig curs rclt rvrn sups ordn'.split()

# id, name, kind, roman, italic, axes, sets, what it is like
F = [
    ('garamond', 'EB Garamond', 'serif', 'EBGaramond', 'EBGaramond-Italic', {}, 'latin ext greek cyrillic', 'Claude Garamont’s roman of the 1550s. Light, quick and at home in any long book.'),
    ('caslon', 'Libre Caslon', 'serif', 'LibreCaslonText', 'LibreCaslonText-Italic', {}, 'latin ext', 'After William Caslon, London, 1730s. Sturdy and warm, the English book face.'),
    ('baskerville', 'Libre Baskerville', 'serif', 'LibreBaskerville', 'LibreBaskerville-Italic', {}, 'latin ext', 'Wide, bright and generous. Easy at small sizes.'),
    ('crimson', 'Crimson Pro', 'serif', 'CrimsonPro', 'CrimsonPro-Italic', {'wght': (300, 800)}, 'latin ext', 'A quiet old-style in the manner of Jan Tschichold’s Sabon.'),
    ('sourceserif', 'Source Serif', 'serif', 'SourceSerif4', 'SourceSerif4-Italic', {'wght': (300, 800), 'opsz': (8, 48)}, 'latin ext greek cyrillic', 'Transitional and even-tempered. Made for scholarship and long documents.'),
    ('newsreader', 'Newsreader', 'serif', 'Newsreader', 'Newsreader-Italic', {'wght': (300, 800)}, 'latin ext', 'Drawn for reading essays on a screen, with a lively italic.'),
    ('literata', 'Literata', 'serif', 'Literata', 'Literata-Italic', {'wght': (300, 800), 'opsz': (7, 36)}, 'latin ext greek cyrillic', 'The book face of an e-reader: large letters, firm on any screen.'),
    ('spectral', 'Spectral', 'serif', None, None, {}, 'latin ext cyrillic', 'Elegant and French, from Production Type in Paris. Best with some air.'),
    ('lora', 'Lora', 'serif', 'Lora', 'Lora-Italic', {}, 'latin ext cyrillic', 'Brushed curves and a steady rhythm. A good companion for fiction.'),
    ('alegreya', 'Alegreya', 'serif', 'Alegreya', 'Alegreya-Italic', {'wght': (400, 800)}, 'latin ext greek cyrillic', 'Dynamic and calligraphic, drawn for literature. Fine in the dark.'),
    ('fell', 'IM Fell English', 'serif', 'IMFellEnglish', 'IMFellEnglish-Italic', {}, 'latin', 'The Fell types of Oxford, 1672, with all the marks of the press.'),
    ('gentium', 'Gentium Book', 'serif', None, None, {}, 'latin ext greek cyrillic', 'Nearly every accent there is: Greek, transliteration, phonetics.'),
    ('atkinson', 'Atkinson Hyperlegible', 'sans', 'AtkinsonNext', 'AtkinsonNext-Italic', {'wght': (300, 800)}, 'latin ext', 'From the Braille Institute. No two letters can be confused.'),
    ('sourcesans', 'Source Sans', 'sans', 'SourceSans3', 'SourceSans3-Italic', {'wght': (300, 800)}, 'latin ext greek cyrillic', 'Plain, clear and modest.'),
    ('dyslexic', 'OpenDyslexic', 'sans', None, None, {}, 'latin', 'Weighted letters that some readers with dyslexia prefer.'),
    ('bodoni', 'Bodoni Moda', 'display', 'BodoniModa', 'BodoniModa-Italic', {'wght': (400, 800)}, 'latin ext', 'Parma, 1790s: hairlines and black strokes. For titles.'),
    ('caslondisplay', 'Libre Caslon Display', 'display', 'LibreCaslonDisplay', None, {}, 'latin', 'Caslon cut fine, for large sizes only.'),
    ('amiri', 'Amiri', 'arabic', None, None, {}, 'arabic', 'The Bulaq Press naskh of Cairo, 1905. The classical page for Arabic and Persian.'),
    ('vazirmatn', 'Vazirmatn', 'arabic', 'Vazirmatn', None, {'wght': (300, 800)}, 'arabic', 'A clear contemporary face for Persian and Arabic.'),
    ('frankruhl', 'Frank Ruhl Libre', 'hebrew', 'FrankRuhlLibre', None, {'wght': (300, 800)}, 'hebrew', 'The Hebrew book face since 1908.'),
]
STATIC = {
    'spectral': [('Spectral-Light', 300, 0), ('Spectral-Regular', 400, 0), ('Spectral-Medium', 500, 0), ('Spectral-Bold', 700, 0), ('Spectral-Italic', 400, 1), ('Spectral-BoldItalic', 700, 1)],
    'gentium': [('GentiumBookPlus', 400, 0), ('GentiumBookPlus-Bold', 700, 0), ('GentiumBookPlus-Italic', 400, 1)],
    'amiri': [('Amiri-Regular', 400, 0), ('Amiri-Bold', 700, 0)],
    'dyslexic': [('opendyslexic-latin-400-normal', 400, 0), ('opendyslexic-latin-700-normal', 700, 0), ('opendyslexic-latin-400-italic', 400, 1)],
}

# faces whose licence reserves the name: see fonts/LICENSES.txt
RESERVED = {'lora': 'Octavo Book L', 'sourceserif': 'Octavo Book S', 'sourcesans': 'Octavo Plain S', 'fell': 'Octavo Book F', 'gentium': 'Octavo Book G', 'dyslexic': 'Octavo Plain D'}

def cut(job):
    src, dst, cps, axes, _ = job
    if os.path.exists(dst) and '--fresh' not in sys.argv: return dst, os.path.getsize(dst), sorted(set(TTFont(dst).getBestCmap()))
    f = TTFont(src); have = set(f.getBestCmap()); want = have & cps
    if len(want) < 8: return None
    o = subset.Options(); o.layout_features = KEEP; o.flavor = 'woff2'; o.hinting = False; o.notdef_outline = True; o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]; o.drop_tables += ['DSIG', 'STAT', 'MVAR', 'meta']; o.glyph_names = False
    if axes:
        live = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in f['fvar'].axes}
        lim = {t: (max(lo, live[t][0]), max(lo, min(hi, live[t][1])), min(hi, live[t][2])) for t, (lo, hi) in axes.items() if t in live}
        s = subset.Subsetter(o); s.populate(unicodes=want); s.subset(f)          # first smaller, then the axes: much faster
        f = instancer.instantiateVariableFont(f, lim, overlap=instancer.OverlapMode.KEEP_AND_DONT_SET_FLAGS)
    else:
        s = subset.Subsetter(o); s.populate(unicodes=want); s.subset(f)
    own, sub = RESERVED.get(os.path.basename(dst).split('-')[0]), f['name'].getDebugName(2) or 'Regular'
    for n in f['name'].names:                      # a changed font may not carry a reserved name
        if n.nameID in (1, 3, 4, 6): n.string = (own if n.nameID == 1 else f'{own} {sub}' if n.nameID != 6 else f'{own}-{sub}'.replace(' ', '')) if own else ('Octavo ' if n.nameID != 6 else 'Octavo-') + str(n).replace('Octavo', '').strip()
    f.flavor = 'woff2'; f.save(dst)
    return dst, os.path.getsize(dst), sorted(want)

def ranges(cps):
    out = []; cps = sorted(cps); i = 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] - cps[j] <= 3: j += 1
        out.append(f'U+{cps[i]:X}' + (f'-{cps[j]:X}' if j > i else '')); i = j + 1
    return ', '.join(out)

def metrics(path):
    f = TTFont(path); u = f['head'].unitsPerEm; os2 = f['OS/2']; hh = f['hhea']; typo = os2.fsSelection & 128; gs = f.getGlyphSet(); cm = f.getBestCmap()
    from fontTools.pens.boundsPen import BoundsPen
    def top(c):
        if ord(c) not in cm: return 0
        b = BoundsPen(gs); gs[cm[ord(c)]].draw(b); return b.bounds[3] / u if b.bounds else 0
    r = lambda v: round(v, 4)
    text = {' ': 18, 'e': 12.7, 't': 9.1, 'a': 8.2, 'o': 7.5, 'i': 7, 'n': 6.7, 's': 6.3, 'h': 6.1, 'r': 6, 'd': 4.3, 'l': 4, 'c': 2.8, 'u': 2.8, 'm': 2.4, 'w': 2.4, 'f': 2.2, 'g': 2, 'y': 2, 'p': 1.9, 'b': 1.5, 'v': 1, 'k': .8, ',': 1.2, '.': 1.1}
    if ord('e') not in cm: text = {c: 1 for c in 'ابتجحدرسعفکلمنوهی ' if ord(c) in cm} or {c: 1 for c in 'אבגדהוזחטילמנ ' if ord(c) in cm}
    avg = sum(f['hmtx'][cm[ord(c)]][0] * w for c, w in text.items()) / sum(text.values()) / u
    asc, desc = (os2.sTypoAscender, os2.sTypoDescender) if typo else (hh.ascent, hh.descent)
    return {'asc': r(asc / u), 'desc': r(-desc / u), 'cap': r(top('H')), 'xh': r(top('x')), 'avg': r(avg)}

def main(src):
    out = os.path.join(HERE, 'fonts'); os.makedirs(out, exist_ok=True)
    jobs = []
    for id_, name, kind, rom, ita, axes, sets, _ in F:
        faces = [(rom, 'var', 0), (ita, 'var', 1)] if rom else STATIC[id_]
        for file, wt, it in faces:
            if not file: continue
            p = next((q for q in (os.path.join(src, file + e) for e in ('.ttf', '.otf', '.woff2')) if os.path.exists(q)), None)
            if not p: sys.exit(f'missing: {file}')
            for s in sets.split(): jobs.append((p, os.path.join(out, f'{id_}-{"i" if it else "r"}{"" if wt == "var" else wt}-{s}.woff2'), SETS[s], axes, (id_, wt, it, s)))
    css, table, total = [], [], 0
    with ProcessPoolExecutor() as ex: done = list(ex.map(cut, jobs))
    by = {}
    for j, d in zip(jobs, done):
        if d: by.setdefault(j[4][0], []).append((j, d)); total += d[1]
    for id_, name, kind, rom, ita, axes, sets, note in F:
        weights = set(); feats = set()
        for (p, dst, cps, ax, (i, wt, it, s)), (path, size, want) in by[id_]:
            f = TTFont(path); w = [a for a in f['fvar'].axes if a.axisTag == 'wght'] if 'fvar' in f else []
            span = f'{int(w[0].minValue)} {int(w[0].maxValue)}' if w else str(wt if wt != 'var' else 400); weights |= {int(x) for x in span.split()}
            if s in ('latin', 'arabic', 'hebrew') and not it and 'GSUB' in f: feats |= {r.FeatureTag for r in f['GSUB'].table.FeatureList.FeatureRecord}
            css.append(f"@font-face{{font-family:'O8 {name}';font-style:{'italic' if it else 'normal'};font-weight:{span};font-display:swap;src:url(../fonts/{os.path.basename(path)}) format('woff2');unicode-range:{ranges(want)}}}")
        m = metrics(by[id_][0][0][0])
        table.append({'id': id_, 'name': name, 'kind': kind, 'w': [min(weights), max(weights)], 'fixed': sorted(weights) if not rom or not axes and len(weights) > 1 and id_ in STATIC else None, 'italic': any(j[4][2] for j, _ in by[id_]), 'sc': 'smcp' in feats, 'os': 'onum' in feats, 'dlig': 'dlig' in feats or 'hlig' in feats, 'sets': sorted({j[4][3] for j, _ in by[id_]}), **m, 'note': note})
        print(id_.ljust(14), ' '.join(f'{j[4][3]}{"/i" if j[4][2] else ""}:{d[1] // 1024}k' for j, d in by[id_]), m)
    open(os.path.join(HERE, 'css', 'fonts.css'), 'w').write('/* Generated by tools/build_fonts.py. Families are prefixed "O8" so that a font installed on the device never replaces them. */\n' + '\n'.join(css) + '\n')
    for t in table: t = {k: v for k, v in t.items() if v is not None}
    open(os.path.join(HERE, 'js', 'data', 'fonts.js'), 'w').write('/* Generated by tools/build_fonts.py: faces, their weights and the measurements that drop capitals and optical sizing need. */\nexport const FACES = [\n' + ''.join('  ' + json.dumps({k: v for k, v in t.items() if v is not None}, ensure_ascii=False) + ',\n' for t in table) + '];\n')
    print(len(css), 'files', total // 1024, 'kB')

if __name__ == '__main__': main(sys.argv[1])
