#!/usr/bin/env python3
"""Builds fonts/ornaments.woff2: printers' flowers, dividers, a repeating vine and a set of 26 foliated initials.

    python3 tools/build_ornaments.py        (needs fonttools, brotli, skia-pathops, pillow)

Sources, all under the SIL Open Font License: EB Garamond (G. Duffner), Junicode (P. S. Baker), Linux Libertine
(P. H. Poll), Noto Sans Symbols 2 (Google). EB Garamond has foliated initials for ten letters only; the others are made here by
fitting its capitals into the best matching foliage and cutting a clean edge around them. The vine is drawn by this script.
"""
import math, os, sys
import pathops
from fontTools.ttLib import TTFont
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageChops, ImageDraw

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAR = '/usr/share/fonts/opentype/ebgaramond/'; LIB = '/usr/share/fonts/opentype/linux-libertine/LinLibertine_R.otf'; JUN = '/usr/share/fonts/opentype/junicode/Junicode-Regular.otf'
NOTO = sys.argv[1] if len(sys.argv) > 1 else 'noto-sans-symbols-2-symbols-400-normal.woff2'
fonts = {}
def font(p):
    if p not in fonts: f = TTFont(p); fonts[p] = (f, f.getGlyphSet(), f.getBestCmap())
    return fonts[p]
def path_of(p, cp):
    f, gs, cm = font(p); out = pathops.Path(); pen = out.getPen(glyphSet=gs); gs[cm[cp] if isinstance(cp, int) else cp].draw(pen); out.simplify(fix_winding=True); return out
def moved(path, a, b, c, d, e, f):
    out = pathops.Path(); path.draw(TransformPen(out.getPen(), (a, b, c, d, e, f))); return out
def fit(path, h, base=0, x=0, mirror=False):
    """Scales to height h standing on base, left edge at x."""
    l, b, r, t = path.bounds; s = h / (t - b); return moved(path, -s if mirror else s, 0, 0, s, x + (r * s if mirror else -l * s), base - b * s)
def grow(path, w):
    e = pathops.Path(path); e.stroke(w * 2, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4); e.convertConicsToQuads(); return pathops.op(path, e, pathops.PathOp.UNION, fix_winding=True)
minus = lambda a, b: pathops.op(a, b, pathops.PathOp.DIFFERENCE, fix_winding=True)
plus = lambda a, b: pathops.op(a, b, pathops.PathOp.UNION, fix_winding=True)

# ---------- foliated initials ----------
EM = 1000
def raster(path, n=120):
    im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im); acc = im
    class P(BoundsPen): pass
    from fontTools.pens.basePen import BasePen
    polys = []
    class Flat(BasePen):
        def _moveTo(s, p): polys.append([p])
        def _lineTo(s, p): polys[-1].append(p)
        def _curveToOne(s, a, b, c):
            q = polys[-1][-1]
            for i in range(1, 9): t = i / 8; u = 1 - t; polys[-1].append((u**3*q[0]+3*u*u*t*a[0]+3*u*t*t*b[0]+t**3*c[0], u**3*q[1]+3*u*u*t*a[1]+3*u*t*t*b[1]+t**3*c[1]))
        def _closePath(s): pass
        def _endPath(s): pass
    path.draw(Flat(None)); k = n / EM
    for p in polys:
        if len(p) < 3: continue
        m = Image.new('L', (n, n), 0); ImageDraw.Draw(m).polygon([(x * k, n - y * k) for x, y in p], fill=255); acc = ImageChops.difference(acc, m)      # even-odd
    return acc
area = lambda im: sum(im.histogram()[128:])
F1, F2, REG = GAR + 'EBGaramond-InitialsF1.otf', GAR + 'EBGaramond-InitialsF2.otf', GAR + 'EBGaramond12-Regular.otf'
grounds = {}
for c in 'AFGLNOQTV':
    g = path_of(F1, ord(c)); l, b, r, t = g.bounds; sx, sy = EM / (r - l), EM / (t - b); grounds[c] = (moved(g, sx, 0, 0, sy, -l * sx, -b * sy), (l, b, sx, sy))
def capital(c):
    """The capital standing on the optical centre of the square; J keeps its descender inside the frame."""
    q = fit(path_of(REG, ord(c)), 790 if c == 'J' else 700, 105 if c == 'J' else 150); l, b, r, t = q.bounds; w = r - l
    if w > 860: q = moved(q, 860 / w, 0, 0, 1, 0, 0); l, b, r, t = q.bounds; w = r - l
    return moved(q, 1, 0, 0, 1, (EM - w) / 2 - l, 0)
initials, used = {}, {}
for i in range(26):
    c = chr(65 + i)
    if c in grounds:
        l, b, sx, sy = grounds[c][1]; letter = moved(path_of(F2, ord(c)), sx, 0, 0, sy, -l * sx, -b * sy); initials[c] = (grounds[c][0], letter, c, 0); continue
    letter = capital(c); halo = raster(grow(letter, 26)); solid = raster(letter); best = None
    for g, (path, _) in grounds.items():
        if (c, g) in {('K', 'L'), ('K', 'F')}: continue       # their upper border runs into the letter
        for flip in (0, 1):
            q = moved(path, -1, 0, 0, 1, EM, 0) if flip else path; r = raster(q)
            cut = area(ImageChops.multiply(r, halo)); left = area(r) - cut
            # what remains should be plentiful, and little of it cut through
            score = (left - 0.9 * cut) * (1 - 0.035 * used.get(g, 0))
            if best is None or score > best[0]: best = (score, g, flip, q)
    used[best[1]] = used.get(best[1], 0) + 1; ground = minus(best[3], grow(letter, 24)); initials[c] = (ground, letter, best[1], best[2])

def crumbs(path, least):
    """Drops the splinters that cutting leaves behind."""
    out = pathops.Path(); pen = out.getPen()
    for c in path.contours:
        l, b, r, t = c.bounds
        if (r - l) * (t - b) >= least: c.draw(pen)
    return out

# ---------- a vine that repeats ----------
def blade(p, q, bend, fat):
    """A leaf from p to q."""
    (x0, y0), (x1, y1) = p, q; dx, dy = x1 - x0, y1 - y0; nx, ny = -dy, dx; out = pathops.Path(); pen = out.getPen()
    pen.moveTo(p); pen.curveTo((x0 + dx * .25 + nx * (bend + fat), y0 + dy * .25 + ny * (bend + fat)), (x0 + dx * .7 + nx * (bend + fat * .8), y0 + dy * .7 + ny * (bend + fat * .8)), q)
    pen.curveTo((x0 + dx * .75 + nx * (bend - fat * .5), y0 + dy * .75 + ny * (bend - fat * .5)), (x0 + dx * .3 + nx * (bend - fat * .55), y0 + dy * .3 + ny * (bend - fat * .55)), p); pen.closePath(); return out
def ribbon(pts, w):
    """A stroke whose width follows w(t)."""
    n = len(pts); L, R_ = [], []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; m = math.hypot(dx, dy) or 1; h = w(i / (n - 1)) / 2; L.append((x - dy / m * h, y + dx / m * h)); R_.append((x + dy / m * h, y - dx / m * h))
    out = pathops.Path(); pen = out.getPen(); pen.moveTo(L[0]); [pen.lineTo(p) for p in L[1:]]; [pen.lineTo(p) for p in reversed(R_)]; pen.closePath(); return out
def disc(x, y, r):
    out = pathops.Path(); pen = out.getPen(); k = .5523 * r; pen.moveTo((x + r, y)); pen.curveTo((x + r, y + k), (x + k, y + r), (x, y + r)); pen.curveTo((x - k, y + r), (x - r, y + k), (x - r, y)); pen.curveTo((x - r, y - k), (x - k, y - r), (x, y - r)); pen.curveTo((x + k, y - r), (x + r, y - k), (x + r, y)); pen.closePath(); return out
def vine(W=1000, H=500):
    """One period of a rinceau: a stem that swings up and down and throws a flowering spiral into every hollow."""
    mid, amp = H / 2, H * .36; stem = lambda x: mid + amp * math.sin(2 * math.pi * x / W); shoot = []
    cx, cy = W * .245, mid - H * .125; x0 = W * .425; dx, dy = x0 - cx, stem(x0) - cy; a0, r0, turns, core = math.atan2(dy, dx), math.hypot(dx, dy), 1.36, 34
    pts = []
    for i in range(121):
        t = i / 120; r = core + (r0 - core) * (1 - t) ** .86; a = a0 - turns * 2 * math.pi * t; pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    shoot.append(ribbon(pts, lambda t: 21 - 11 * t))
    shoot.append(disc(cx, cy, 13))
    for m in range(5): b = 2 * math.pi * m / 5 + .35; shoot.append(blade((cx, cy), (cx + 47 * math.cos(b), cy + 47 * math.sin(b)), 0, .5)); shoot.append(disc(cx + 33 * math.cos(b), cy + 33 * math.sin(b), 13))
    def leaf(i, size, side, turn=.74):
        (x, y), (u, v) = pts[i], pts[i + 1]; dx, dy = u - x, v - y; m = math.hypot(dx, dy); dx, dy = dx / m, dy / m; ox, oy = (-dy, dx) if side > 0 else (dy, -dx)
        shoot.append(blade((x, y), (x + size * (dx * math.sqrt(1 - turn * turn) + turn * ox), y + size * (dy * math.sqrt(1 - turn * turn) + turn * oy)), -.12 * side, .46))
    def spray(i, size, side): leaf(i, size, side, .52); leaf(i + 1, size * .78, side, .97)      # two leaves from one node
    for i, size, side in ((11, 118, 1), (29, 108, 1), (47, 98, 1), (64, 78, 1)): spray(i, size, side)
    for i, size in ((20, 88), (38, 80), (56, 62), (76, 44)): leaf(i, size, -1, .8)
    one = shoot[0]
    for q in shoot[1:]: one = plus(one, q)
    out = ribbon([(x * W / 160, stem(x * W / 160)) for x in range(-2, 163)], lambda t: 23)
    out = plus(out, one); out = plus(out, moved(one, 1, 0, 0, -1, W / 2, H)); out = plus(out, moved(one, 1, 0, 0, -1, -W / 2, H))
    for x, up in ((.10, 1), (.60, -1)):                # a leaf on the outer side of each rise
        x *= W; y = stem(x); g = math.atan(2 * math.pi * amp / W * math.cos(2 * math.pi * x / W)); 
        for turn, size in ((.62, 120), (1.25, 90)): d = g + up * turn; out = plus(out, blade((x, y), (x + size * math.cos(d), y + size * math.sin(d)), -.12 * up, .44))
    box = pathops.Path(); pen = box.getPen(); pen.moveTo((0, -80)); pen.lineTo((W, -80)); pen.lineTo((W, H + 80)); pen.lineTo((0, H + 80)); pen.closePath()
    return pathops.op(out, box, pathops.PathOp.INTERSECTION, fix_winding=True)

# ---------- the font ----------
glyphs, cmap, adv = {}, {}, {}
def put(cp, name, path, width=None, side=40):
    l, b, r, t = path.bounds; w = width
    if w is None: path = moved(path, 1, 0, 0, 1, side - l, 0); w = r - l + 2 * side
    tt = TTGlyphPen(None); path.draw(Cu2QuPen(tt, 1.0, reverse_direction=True)); glyphs[name] = tt.glyph(); cmap[cp] = name; adv[name] = round(w)
tt = TTGlyphPen(None); glyphs['.notdef'] = tt.glyph(); adv['.notdef'] = 500; glyphs['space'] = TTGlyphPen(None).glyph(); adv['space'] = 300; cmap[32] = 'space'
def flower(cp, name, src, g, h=620, base=20, mirror=False): put(cp, name, fit(path_of(src, g), h, base, mirror=mirror))
flower(0xE001, 'hedera.left', REG, 0x2619, 440, 110); flower(0xE002, 'hedera.right', REG, 0x2767, 440, 110); flower(0xE003, 'hedera.down', REG, 0x2766, 700, 0)
flower(0xE004, 'vine.left', REG, 0xE001, 560, 60); flower(0xE005, 'vine.right', REG, 0xE002, 560, 60)
flower(0xE006, 'lozenge', LIB, 0x2619, 700, 0); flower(0xE007, 'lozenge.end', LIB, 0x2767, 700, 0); flower(0xE008, 'lozenge.start', LIB, 0x2767, 700, 0, True)
flower(0xE009, 'asterism', LIB, 0x2042, 560, 60); flower(0xE00A, 'asterism.fine', JUN, 0x2042, 560, 60); flower(0xE00B, 'palm', JUN, 0x2E19, 760, -40); flower(0xE00C, 'palm.left', JUN, 0x2E19, 760, -40, True)
for i, cp in enumerate(range(0x1F658, 0x1F660)): flower(0xE010 + i, f'flourish.{i}', NOTO, cp, 420, 120)
for i, cp in enumerate(range(0x1F660, 0x1F668)): flower(0xE018 + i, f'scroll.{i}', NOTO, cp, 500, 80)
for i, cp in enumerate((0x1F668, 0x1F669, 0x1F66A, 0x1F66B)): p = path_of(NOTO, cp); p = fit(p, 1000); l, b, r, t = p.bounds; put(0xE020 + i, f'lattice.{i}', moved(p, 1000 / (r - l), 0, 0, 1, 0, 0), 1000)
for i, cp in enumerate((0x2740, 0x2741, 0x2742, 0x2743, 0x2747, 0x274A, 0x274B, 0x2756)): flower(0xE028 + i, f'floret.{i}', NOTO, cp, 620, 20)
flower(0xE030, 'rosette', JUN, 0x2740, 620, 20); flower(0xE031, 'moon', LIB, 0x263D, 700, 0); flower(0xE032, 'sun', LIB, 0x263C, 700, 0); flower(0xE033, 'fist', REG, 0x261E, 420, 110); flower(0xE034, 'fist.left', REG, 0x261C, 420, 110)
put(0xE040, 'vine', moved(vine(), 1, 0, 0, 1, 0, 80), 1000)
for c, (g, l, src, flip) in initials.items(): put(0xE100 + ord(c) - 65, f'ground.{c}', crumbs(g, 260), EM); put(0xE120 + ord(c) - 65, f'initial.{c}', l, EM)

fb = FontBuilder(1000, isTTF=True); order = list(glyphs); fb.setupGlyphOrder(order); fb.setupCharacterMap(cmap); fb.setupGlyf(glyphs)
gl = fb.font['glyf']; fb.setupHorizontalMetrics({n: (adv[n], getattr(gl[n], 'xMin', 0) or 0) for n in order}); fb.setupHorizontalHeader(ascent=1000, descent=0)
fb.setupNameTable({'familyName': 'Octavo Ornaments', 'styleName': 'Regular', 'copyright': 'Drawn from EB Garamond (c) 2010-2013 Georg Duffner; Junicode (c) 1998-2023 Peter S. Baker; Linux Libertine (c) 2003-2012 Philipp H. Poll; Noto (c) Google. Vine and further initials (c) Octavo.', 'licenseDescription': 'SIL Open Font License 1.1'})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=100, sCapHeight=700, sxHeight=450); fb.setupPost(keepGlyphNames=False)
fb.font.flavor = 'woff2'; out = os.path.join(HERE, 'fonts', 'ornaments.woff2'); fb.save(out); print(len(order), 'glyphs', os.path.getsize(out) // 1024, 'kB', ' '.join(f'{c}<{v[2]}{"*" if v[3] else ""}' for c, v in initials.items() if v[2] != c))
