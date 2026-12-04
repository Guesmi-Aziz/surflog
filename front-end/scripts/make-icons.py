"""PNG icons for the PWA, drawn from public/favicon.svg (the buoy). Needs Pillow.
Run: python3 scripts/make-icons.py"""
import math
from pathlib import Path
from PIL import Image, ImageDraw

INK, BUOY, SEA = (18, 59, 79), (255, 201, 31), (227, 239, 242)
OUT = Path(__file__).resolve().parent.parent / 'public' / 'icons'
SS = 4  # supersampling for smooth edges


def buoy(size, scale, background):
    """The 64-unit favicon drawn at `scale` of the canvas, centred."""
    n = size * SS
    img = Image.new('RGBA', (n, n), background or (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = n * scale / 64
    o = (n - 64 * u) / 2
    P = lambda x, y: (o + x * u, o + y * u)
    circle = lambda cx, cy, r, c: d.ellipse([*P(cx - r, cy - r), *P(cx + r, cy + r)], fill=c)
    circle(32, 32, 30, BUOY)
    circle(32, 32, 13, SEA)
    pts = [P(x, 40 - 4 * math.sin(math.pi * (x - 8) / 18)) for x in [8 + i * 0.25 for i in range(193)]]
    r = 2.5 * u  # stroke-width 5, round caps: a chain of discs
    for x, y in pts:
        d.ellipse([x - r, y - r, x + r, y + r], fill=INK)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for s in (192, 512):
    buoy(s, 1.0, None).save(OUT / f'icon-{s}.png')
# Maskable: full-bleed ink background, buoy inside the 80 % safe zone.
buoy(512, 0.62, INK + (255,)).save(OUT / 'maskable-512.png')
buoy(180, 0.78, INK + (255,)).save(OUT / 'apple-touch-icon.png')
print('icons written to', OUT)
