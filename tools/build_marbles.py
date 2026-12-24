"""Marbled papers for the covers, made the way marblers make them: drops of colour that push each other aside, then combs
drawn through them. Mathematical marbling after Aubrey Jaffer and Shufang Lu. Usage: python3 tools/build_marbles.py"""
import numpy as np
from PIL import Image, ImageFilter
from pathlib import Path

W, H, S = 400, 600, 2                                   # finished size, and oversampling
OUT = Path(__file__).resolve().parent.parent / 'assets'
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)

def grid():
    y, x = np.mgrid[0:H * S, 0:W * S]; return np.stack([x / S, y / S], -1).astype(np.float64)

def comb(p, angle, spacing, shift, sharp, phase=0.0, swing=True):
    """Undoes a comb of tines drawn through the bath in direction `angle`."""
    m = np.array([np.cos(angle), np.sin(angle)]); n = np.array([-m[1], m[0]]); d = p @ n + phase
    k = np.floor(d / spacing); r = d - (k + .5) * spacing; pull = shift * sharp / (np.abs(r) + sharp)
    if swing: pull = pull * np.where(k % 2 == 0, 1, -1)
    return p - pull[..., None] * m

def wave(p, angle, amp, length, phase=0.0):
    m = np.array([np.cos(angle), np.sin(angle)]); n = np.array([-m[1], m[0]]); return p - (amp * np.sin((p @ n) / length * 2 * np.pi + phase))[..., None] * m

def drops(p, seq, base):
    """Colours each point by the last drop that covers it, moving outward through the earlier ones."""
    shape = p.shape[:2]; q = p.reshape(-1, 2).copy(); col = np.tile(base, (len(q), 1)); todo = np.ones(len(q), bool)
    for (cx, cy, r, c) in reversed(seq):
        i = np.flatnonzero(todo); v = q[i] - (cx, cy); d2 = (v ** 2).sum(1); inside = d2 < r * r
        col[i[inside]] = c; todo[i[inside]] = False; o = i[~inside]; k = np.sqrt(1 - r * r / d2[~inside]); q[o] = (cx, cy) + v[~inside] * k[:, None]
    return col.reshape(*shape, 3)

def seq(rng, colours, rounds, size, margin=60, grow=1.0):
    out = []
    for c, n, s in zip(colours, rounds, size):
        for _ in range(n): out.append((rng.uniform(-margin, W + margin), rng.uniform(-margin, H + margin), s * rng.uniform(.6, 1.5) * grow, rgb(c) * rng.uniform(.96, 1.03)))
    return out

def finish(img, name, rng, tone=0):
    a = np.clip(img, 0, 255).astype(np.uint8); im = Image.fromarray(a).resize((W, H), Image.LANCZOS); a = np.asarray(im, float)
    g = np.asarray(Image.fromarray((rng.random((H, W)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7)), float) / 255 - .5
    a = a + g[..., None] * 22 + tone; Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(OUT / f'marble-{name}.webp', quality=74, method=6)
    print(name, (OUT / f'marble-{name}.webp').stat().st_size // 1000, 'kB')

def nonpareil():
    rng = np.random.default_rng(7); p = grid(); p = comb(p, 0, 11, 13, 2.6, swing=False); p = comb(p, np.pi / 2, 34, 62, 13); 
    s = seq(rng, ['#1d3b5c', '#e9dcc0', '#8c2f28', '#c99a3f', '#24303b', '#efe4cc', '#a8432f'], [46, 40, 44, 34, 40, 34, 30], [34, 26, 27, 19, 20, 15, 13]); finish(drops(p, s, rgb('#1d3b5c')), 'nonpareil', rng)

def stone():
    rng = np.random.default_rng(11); p = grid(); p = wave(p, .5, 3, 90)
    s = seq(rng, ['#7c2c26', '#d9b36a', '#efe3c6', '#2f4a45', '#7c2c26', '#c67f45', '#23211d'], [60, 60, 50, 74, 90, 80, 60], [30, 13, 12, 25, 15, 8, 5]); finish(drops(p, s, rgb('#7c2c26')), 'stone', rng)

def peacock():
    rng = np.random.default_rng(23); p = grid(); p = wave(p, np.pi / 2, 7, 52); p = comb(p, np.pi / 2, 26, 26, 5, phase=13); p = comb(p, 0, 13, 15, 3, swing=False); p = comb(p, np.pi / 2, 52, 70, 16)
    s = seq(rng, ['#21463f', '#e6d6af', '#3d6e63', '#c8963e', '#152a2b', '#efe3c4', '#7e9c7a'], [46, 40, 44, 32, 40, 34, 30], [34, 24, 27, 17, 20, 13, 13]); finish(drops(p, s, rgb('#21463f')), 'peacock', rng)

def gelgit():
    rng = np.random.default_rng(31); p = grid(); p = wave(p, .15, 5, 120); p = comb(p, np.pi / 2, 20, 46, 7); p = comb(p, 0, 48, 84, 18)
    s = seq(rng, ['#5b2a3a', '#ead9c0', '#8f5a6b', '#d5a85a', '#2b1d29', '#f0e4d2', '#b7788a'], [44, 38, 42, 28, 38, 34, 30], [34, 24, 27, 17, 20, 13, 13]); finish(drops(p, s, rgb('#5b2a3a')), 'gelgit', rng)

def spanish():
    rng = np.random.default_rng(43); p = grid(); q = wave(p, .62, 2.5, 60)
    s = seq(rng, ['#2f4b72', '#c8d2d3', '#8a3a2c', '#e8dabb', '#2f4b72', '#1f2b3c'], [60, 54, 50, 60, 90, 50], [30, 15, 16, 10, 14, 6]); a = drops(q, s, rgb('#2f4b72'))
    m = np.array([np.cos(.62), np.sin(.62)]); ph = (p @ m) / 38 * 2 * np.pi + 1.1 * np.sin((p @ np.array([-m[1], m[0]])) / 70 * 2 * np.pi); a = a * (1 + .20 * np.sin(ph))[..., None] + 12 * np.sin(ph)[..., None]; finish(a, 'spanish', rng)

def ochre():
    rng = np.random.default_rng(59); p = grid(); p = wave(p, 1.1, 6, 100); p = comb(p, .0, 60, 90, 22); p = comb(p, np.pi / 2, 17, 24, 4)
    s = seq(rng, ['#b9822f', '#f0e2bd', '#7a4a1e', '#dcb564', '#3b2616', '#f3e8cc', '#a23a26'], [46, 42, 42, 36, 32, 36, 16], [34, 26, 24, 20, 14, 14, 9]); finish(drops(p, s, rgb('#b9822f')), 'ochre', rng)

def _run(name): globals()[name]()

if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor() as pool: list(pool.map(_run, ['nonpareil', 'stone', 'peacock', 'gelgit', 'spanish', 'ochre']))
