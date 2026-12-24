#!/usr/bin/env python3
"""Draws the paper textures: assets/paper-<name>-{day,night}.webp. Seamless tiles, black (or white) with a faint alpha.

    python3 tools/build_textures.py        (needs numpy and pillow)
"""
import os, sys
import numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets'); rng = np.random.default_rng(1501)      # the year of the Aldine octavo

def noise(n, lo, hi, aniso=(1, 1)):
    """Seamless band-passed noise, wavelengths lo..hi pixels."""
    f = np.fft.fft2(rng.standard_normal((n, n))); y = np.fft.fftfreq(n)[:, None] * aniso[0]; x = np.fft.fftfreq(n)[None, :] * aniso[1]; r = np.hypot(x, y)
    m = np.exp(-(r * lo) ** 2 * 2) * (1 - np.exp(-(r * hi) ** 2 * 2)); v = np.real(np.fft.ifft2(f * m)); return (v - v.mean()) / v.std()
def fibres(n, count, length, seed):
    """Short curved hairs, wrapped around the edges."""
    a = np.zeros((n * 2, n * 2)); g = np.random.default_rng(seed)
    for _ in range(count):
        x, y, t, k = g.uniform(0, n * 2), g.uniform(0, n * 2), g.uniform(0, 6.283), g.normal(0, .05); s = g.uniform(.35, 1)
        for _ in range(int(g.uniform(.4, 1) * length)):
            a[int(y) % (n * 2), int(x) % (n * 2)] = max(a[int(y) % (n * 2), int(x) % (n * 2)], s); x += .5 * np.cos(t); y += .5 * np.sin(t); t += k
    return a.reshape(n, 2, n, 2).mean((1, 3))
def save(name, dark, light=None):
    for kind, v, c in (('day', dark, 0), ('night', dark if light is None else light, 255)):
        a = np.clip(v, 0, 1); rgba = np.zeros((*a.shape, 4), np.uint8); rgba[..., :3] = (60, 38, 14) if c == 0 else (255, 236, 205); d = rng.uniform(-.5, .5, a.shape); rgba[..., 3] = np.clip(np.round(a * 255 + d), 0, 255)
        p = os.path.join(OUT, f'paper-{name}-{kind}.webp'); Image.fromarray(rgba, 'RGBA').save(p, 'WEBP', lossless=False, quality=60, alpha_quality=70, method=6); print(os.path.basename(p), os.path.getsize(p) // 1024, 'kB')
os.makedirs(OUT, exist_ok=True); n = 420; y, x = np.mgrid[0:n, 0:n]
grain = noise(n, 1.6, 7); cloud = noise(n, 40, 400); mid = noise(n, 9, 60)
wove = .030 + .011 * grain + .010 * mid + .006 * cloud + .05 * fibres(n, 260, 46, 3); save('wove', wove, wove * .8)
lines = .5 + .5 * np.cos(2 * np.pi * y / 3.5 + .35 * noise(n, 30, 200, (1, .2))); chain = np.exp(-(((x + 1.2 * noise(n, 40, 300)) % 84 - 42) / 1.6) ** 2)
laid = .012 + .034 * lines + .036 * chain + .007 * grain + .008 * mid; save('laid', laid, laid * .8)
blot = np.clip(noise(n, 60, 420), -1.4, 2.2); fleck = np.clip(noise(n, 3.5, 24) - 1.15, 0, 2); vein = np.exp(-(np.abs(noise(n, 30, 220)) / .05)); parch = .034 + .011 * blot + .012 * vein + .011 * grain + .008 * mid + .022 * fleck + .035 * fibres(n, 130, 30, 8); save('parchment', parch, parch * .7)
t = 6; warp = np.abs(np.sin(np.pi * x / t)) ** .6; weft = np.abs(np.sin(np.pi * y / t)) ** .6; over = ((x // t + y // t) % 2); linen = .02 + .042 * np.where(over, 1 - warp, 1 - weft) + .012 * noise(n, 2, 60, (.15, 1)) + .012 * noise(n, 2, 60, (1, .15)); save('linen', linen, linen * .8)
