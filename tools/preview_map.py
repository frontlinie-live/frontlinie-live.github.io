"""Vorschau von data/map.json als PNG:  python preview_map.py map.json out.png [x0 y0 x1 y1]"""
import json, sys, hashlib
from PIL import Image, ImageDraw
m = json.load(open(sys.argv[1]))
q = m['q']
box = [float(v) for v in sys.argv[3:7]] if len(sys.argv) > 6 else [0, 0, m['w'], m['h']]
S = 2400 / (box[2] - box[0])
img = Image.new('RGB', (2400, int((box[3] - box[1]) * S)), (120, 150, 175))
d = ImageDraw.Draw(img)
def rings(r):
    for ring in r:
        x = y = 0; pts = []
        for i in range(0, len(ring), 2):
            x += ring[i]; y += ring[i + 1]
            pts.append(((x / q - box[0]) * S, (y / q - box[1]) * S))
        yield pts
for s in m['seas']:
    for pts in rings(s['r']):
        if len(pts) > 2: d.polygon(pts, outline=(100, 130, 160))
def col(t):
    h = hashlib.md5(t.encode()).digest()
    return (90 + h[0] % 140, 90 + h[1] % 140, 90 + h[2] % 140)
for p in m['provs']:
    for pts in rings(p['r']):
        if len(pts) > 2: d.polygon(pts, fill=col(p['o']), outline=(40, 40, 40))
for s in m['seas']:
    for a in s['a']:
        t = m['seas'][a[0]]
        if abs(t['x'] - s['x']) < 1800:
            d.line([((s['x'] - box[0]) * S, (s['y'] - box[1]) * S), ((t['x'] - box[0]) * S, (t['y'] - box[1]) * S)], fill=(0, 0, 150), width=1)
if S > 1.5:
    for p in m['provs']:
        d.text(((p['x'] - box[0]) * S, (p['y'] - box[1]) * S), p['n'][:14], fill=(0, 0, 0))
img.save(sys.argv[2])
print(img.size)
