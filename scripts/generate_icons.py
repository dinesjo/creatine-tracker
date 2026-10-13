"""Export the code-native Core mark with Pillow (pip install Pillow).

The mark is the same three cubic paths as CoreMark. Maskable icons use a
smaller scale and are checked against the central 40% radius safe area.
"""
import json
from math import hypot
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
MARK = json.loads((ROOT / 'src/assets/core-mark.json').read_text())
PATHS = MARK['paths']
BACKGROUND = '#2d5140'
FOREGROUND = '#f6f5f0'


def export(size, scale, name):
    factor = 4
    canvas = Image.new('RGB', (size * factor, size * factor), BACKGROUND)
    drawing = ImageDraw.Draw(canvas)
    stroke = MARK['strokeWidth'] / MARK['viewBox'] * size * factor * scale
    radius = stroke / 2
    for path in PATHS:
        points = []
        for step in range(201):
            t = step / 200
            point = [sum(path[i][axis] * coefficient for i, coefficient in enumerate([(1-t)**3, 3*(1-t)**2*t, 3*(1-t)*t*t, t**3])) for axis in [0, 1]]
            points.append(tuple(((coordinate-16)*scale/32*size+size/2)*factor for coordinate in point))
        # Overlapping disks avoid the cusps created by Pillow's dense polyline joins.
        for x, y in points:
            drawing.ellipse((x-radius, y-radius, x+radius, y+radius), fill=FOREGROUND)
    canvas = canvas.resize((size, size), Image.Resampling.LANCZOS)
    canvas.save(ROOT / 'public' / name)
    if 'maskable' in name:
        # Count mark pixels, excluding antialiasing fringes, with pixel tolerance.
        pixels = canvas.load()
        background = (45, 81, 64)
        maximum = max((hypot(x+.5-size/2, y+.5-size/2) for y in range(size) for x in range(size) if sum(abs(pixels[x,y][i]-background[i]) for i in range(3)) > 120), default=0)
        assert maximum <= size * .38, (name, maximum / size)
        print(f'{name}: mark radius {maximum / size:.1%}')


if __name__ == '__main__':
    paths = ''.join(f'<path d="M{p[0][0]} {p[0][1]}C' + ' '.join(f'{x} {y}' for x, y in p[1:]) + '"/>' for p in PATHS)
    (ROOT / 'public/favicon.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="{BACKGROUND}"/><g transform="translate(2.4 2.4) scale(.85)" fill="none" stroke="{FOREGROUND}" stroke-width="{MARK["strokeWidth"]}" stroke-linecap="round">{paths}</g></svg>\n')
    for size in [192, 512]:
        export(size, .85, f'icon-{size}.png')
        export(size, .68, f'icon-maskable-{size}.png')
    export(180, .85, 'apple-touch-icon.png')
