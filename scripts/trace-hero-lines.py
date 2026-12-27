"""Hero landscape -> centreline strokes, used by HeroLand to draw it by pen.

Run from the repo root:  python scripts/trace-hero-lines.py [preview.png]
Needs numpy, scipy, scikit-image, pillow. Output: public/hero/hero-pejzaz-linije.json
{ w, h, lines: [[start, duration, x, y, width, dx, dy, width, ...], ...] }
"""
import json, math, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
from skimage.measure import approximate_polygon
from skimage.morphology import skeletonize

SRC = 'public/hero/hero-pejzaz-opt.webp'
OUT = 'public/hero/hero-pejzaz-linije.json'
N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

alpha = np.array(Image.open(SRC).convert('RGBA'))[..., 3]
ink = alpha > 90
H, W = ink.shape
dist = ndi.distance_transform_edt(ink)
skel = skeletonize(ink)
pts = set(map(tuple, np.argwhere(skel)))


def nbrs(p):
    """8-neighbours, minus diagonals already reachable through a straight step."""
    out = []
    for dy, dx in N8:
        q = (p[0] + dy, p[1] + dx)
        if q not in pts:
            continue
        if dy and dx and ((p[0] + dy, p[1]) in pts or (p[0], p[1] + dx) in pts):
            continue
        out.append(q)
    return out


adj = {p: nbrs(p) for p in pts}
nodes = {p for p in pts if len(adj[p]) != 2}
edges, used = [], set()


def walk(a, b):
    path = [a, b]
    used.add((a, b))
    while path[-1] not in nodes and path[-1] != path[0]:
        nxt = [q for q in adj[path[-1]] if q != path[-2]]
        if not nxt:
            break
        path.append(nxt[0])
    used.add((path[-1], path[-2]))
    return path


for n in nodes:
    for q in adj[n]:
        if (n, q) not in used:
            edges.append(walk(n, q))
seen = {p for e in edges for p in e} | nodes
for p in pts:  # closed loops have no node
    if p not in seen:
        e = walk(p, adj[p][0])
        edges.append(e)
        seen.update(e)

# Drop skeleton spurs: short dead ends that stay inside the stroke's own width.
edges = [
    e for e in edges
    if not (
        (len(adj[e[0]]) == 1) != (len(adj[e[-1]]) == 1)
        and len(e) < 1.2 * max(dist[e[0]], dist[e[-1]]) + 2
    )
]


# When the pen gets where. Ink distance is measured along the lines themselves,
# from the leftmost point of each drawing, and the pen may hop small gaps. So a
# hill is pulled left to right and its shrubs grow once the line reaches them.
HOP = 46
order = sorted(pts)
index = {p: i for i, p in enumerate(order)}
coords = np.array(order, float)
n = len(order)
rows, cols, cost = [], [], []
for p in order:
    for q in adj[p]:
        rows.append(index[p]); cols.append(index[q]); cost.append(math.dist(p, q))
_, comp = connected_components(coo_matrix((cost, (rows, cols)), shape=(n, n)), directed=False)
tips = [index[p] for p in order if len(adj[p]) <= 1]
gap, near = cKDTree(coords).query(coords[tips], k=200, distance_upper_bound=HOP)
for t, gs, js in zip(tips, gap, near):
    hopped = set()
    for g, j in zip(gs, js):
        if j < n and comp[j] != comp[t] and comp[j] not in hopped:
            hopped.add(comp[j])
            rows += [t, j]; cols += [j, t]; cost += [g, g]
_, group = connected_components(coo_matrix((cost, (rows, cols)), shape=(n, n)), directed=False)
seeds = {}
for i in range(n):
    if group[i] not in seeds or coords[i][1] < coords[seeds[group[i]]][1]:
        seeds[group[i]] = i
for i in seeds.values():  # virtual start node; later drawings wait their turn
    rows.append(n); cols.append(i); cost.append(1 + coords[i][1] * 0.8)
when = dijkstra(coo_matrix((cost, (rows, cols)), shape=(n + 1, n + 1)).tocsr(), indices=n)[:n]
total = when.max()

# Longest first; a crumb whose ink the longer strokes already cover is dropped.
edges.sort(key=len, reverse=True)
reached = np.zeros((H, W), bool)


def adds_ink(e):
    new = 0
    for y, x in e:
        r = int(dist[y, x] + 2)
        box = np.s_[max(0, y - r):min(H, y + r + 1), max(0, x - r):min(W, x + r + 1)]
        yy, xx = np.ogrid[box]
        disc = (yy - y) ** 2 + (xx - x) ** 2 <= r * r
        new += (disc & ink[box] & ~reached[box]).sum()
        reached[box] |= disc
    return new > 5


lines = []
for e in edges:
    if not adds_ink(e):
        continue
    t0, t1 = when[index[e[0]]], when[index[e[-1]]]
    if t0 > t1:
        e, t0 = e[::-1], t1
    a = np.array(e, float)
    length = np.hypot(*np.diff(a, axis=0).T).sum()
    width = np.array([dist[p] * 2 for p in e])
    if len(a) > 6:
        ends = a[[0, -1]].copy()
        a = ndi.uniform_filter1d(a, 5, axis=0, mode='nearest')
        a[[0, -1]] = ends
    simple = {tuple(p) for p in approximate_polygon(a, 0.7)}
    keep, last = [], 0
    for k, p in enumerate(a):
        if k in (0, len(a) - 1) or tuple(p) in simple or abs(width[k] - last) > 2.5:
            keep.append(k)
            last = width[k]
    # start, duration (both in thousandths of the whole drawing), then points
    flat = [round(t0 / total * 1000), max(1, round(length / total * 1000))]
    px = py = 0
    for k in keep:
        x, y = int(round(a[k][1])), int(round(a[k][0]))
        flat += [x - px, y - py, max(1, int(round(width[k])))]
        px, py = x, y
    lines.append(flat)

lines.sort(key=lambda f: f[0])
json.dump({'w': W, 'h': H, 'lines': lines}, open(OUT, 'w'), separators=(',', ':'))
print('latest finish', max(f[0] + f[1] for f in lines), 'groups', len(seeds), 'path px', round(total))
print('ink by time', np.histogram([f[0] for f in lines], 10, (0, 1000))[0])

# Report how much of the ink the pen reaches, with HeroLand's extra width.
mask = Image.new('L', (W, H))
d = ImageDraw.Draw(mask)
bare = Image.new('L', (W, H))
db = ImageDraw.Draw(bare)
for f in lines:
    x = y = 0
    prev = None
    for k in range(2, len(f), 3):
        x, y, w = x + f[k], y + f[k + 1], f[k + 2]
        for dr, extra in ((d, 4), (db, 0)):
            r = (w + extra) / 2
            dr.ellipse((x - r, y - r, x + r, y + r), fill=255)
            if prev:
                dr.line((prev[0], prev[1], x, y), fill=255, width=max(1, round(max(w, prev[2]) + extra)))
        prev = (x, y, w)
cov = (alpha * (np.array(mask) > 0)).sum() / alpha.sum()
print(f'{len(lines)} lines, {sum(len(f) for f in lines)//3} points, ink covered {cov:.2%}')
if len(sys.argv) > 1:
    Image.eval(bare, lambda v: 255 - v).save(sys.argv[1])
