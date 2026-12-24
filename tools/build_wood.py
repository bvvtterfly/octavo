#!/usr/bin/env python3
"""Draws the walnut of the Old Library: assets/walnut.webp, a seamless tile. Usage: python3 tools/build_wood.py (numpy, pillow)"""
import os
import numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets'); rng = np.random.default_rng(1770)
H, W = 360, 720
def noise(lo_y, hi_y, lo_x, hi_x):
    """Seamless noise with its own wavelengths along (x) and across (y) the grain."""
    f = np.fft.fft2(rng.standard_normal((H, W))); y = np.abs(np.fft.fftfreq(H))[:, None]; x = np.abs(np.fft.fftfreq(W))[None, :]
    m = np.exp(-(y * lo_y) ** 2 * 2) * np.exp(-(x * lo_x) ** 2 * 2) * (1 - np.exp(-((y * hi_y) ** 2 + (x * hi_x) ** 2) * 2)); v = np.real(np.fft.ifft2(f * m)); return (v - v.mean()) / v.std()
warp = noise(60, 500, 150, 2000); y = np.arange(H)[:, None]
rings = .5 + .5 * np.sin(2 * np.pi * (y / H * 15 + 1.15 * warp + .16 * noise(12, 90, 120, 900)))                 # growth rings, bent by the board's figure
streak = noise(1.1, 14, 70, 900); fine = noise(.7, 4, 26, 300); pores = np.clip(noise(.8, 5, 9, 90) - 1.7, 0, 2); cloud = noise(80, 700, 160, 1400)
v = .42 + .15 * (rings ** 2.2 - .4) + .055 * streak + .03 * fine + .05 * cloud - .11 * pores
v = np.clip(v, 0, 1)[..., None]; dark, mid, light = np.array([30, 16, 9.]), np.array([66, 38, 22.]), np.array([116, 72, 42.])
rgb = np.where(v < .5, dark + (mid - dark) * v * 2, mid + (light - mid) * (v - .5) * 2) + rng.uniform(-.6, .6, (H, W, 1))
p = os.path.join(OUT, 'walnut.webp'); Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(p, 'WEBP', quality=76, method=6); print(os.path.getsize(p) // 1024, 'kB')
