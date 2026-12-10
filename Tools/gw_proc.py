"""Convert Bruxelles Environnement groundwater data into GroundwaterData.ts (same floor frame as SenneData.ts).

Usage:
  python3 -I Tools/gw_proc.py <nominatim.json> <isobaths.json> <shallow_zone.json> <stations.json> <series_dir> <out.ts> [plot.png]

Thread roots cover the whole map (4.6 cm grid). Depth at each root: harmonic (Laplace) interpolation between
the 2 m contours, with the shallow zone held at 1 m, so the depth changes smoothly between contour lines.

Inputs (all CC-BY, Bruxelles Environnement / Leefmilieu Brussel):
  isobaths.json     OGC API ows.environnement.brussels/geology/wfs3/collections/groundwater_model_phreatic_depth/items
                    (CRS84; gw_depth = depth to the phreatic water table, m, May 2013, BPSM v1.0 model)
  shallow_zone.json WFS ows.environnement.brussels/water typeName=flood_groundwatertabel (EPSG:31370;
                    zone where the water table is within ~2 m of the ground)
  stations.json     geodata.environnement.brussels/api/geodata/water/ground/layer/quantity (EPSG:31370)
  series_dir        ts_<id_ouvrage>_1.json from .../ground/timeserie/quantity/<id>/1
                    (rows [ISO time, depth below ground (negative m), flag])
"""
import glob
import json
import math
import os
import sys

import numpy as np
from matplotlib.path import Path
from scipy.ndimage import map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

nomi, iso_f, zone_f, st_f, series_dir, out_ts = sys.argv[1:7]
plot_png = sys.argv[7] if len(sys.argv) > 7 else None

# ---- the floor frame: identical to water_proc.py ----
parts = json.load(open(nomi))[0]['geojson']['coordinates']
LAT0, LON0 = 50.8483, 4.3497  # Bourse
kx = math.cos(math.radians(LAT0)) * 111320.0
ky = 110540.0
L72_BOURSE = (148658.0, 170878.0)  # Lambert 72 of the Bourse (fitted, < 1 m)


def m(p):  # lon/lat -> metres east/north of the Bourse
    return ((p[0] - LON0) * kx, (p[1] - LAT0) * ky)


# m() uses a spherical metres-per-degree; true Lambert 72 metres are a little shorter in that frame. Scale
# fitted on 36,849 vertex pairs of the same BPSM contours exported in both CRS (off-diagonal ~1e-4).
L72_TO_M = (0.99803, 0.99365)


def m72(p):  # Lambert 72 -> metres east/north of the Bourse, in the frame of m()
    return ((p[0] - L72_BOURSE[0]) * L72_TO_M[0], (p[1] - L72_BOURSE[1]) * L72_TO_M[1])


main = [m(p) for p in parts[1]]
HALF = 1300.0
cum = [0.0]
for a, b in zip(main, main[1:]):
    cum.append(cum[-1] + math.dist(a, b))
c = min(range(len(main)), key=lambda i: math.hypot(*main[i]))
crop = [p for p, s in zip(main, cum) if cum[c] - HALF <= s <= cum[c] + HALF]
ang = math.atan2(crop[-1][1] - crop[0][1], crop[-1][0] - crop[0][0])
ca, sa = math.cos(-ang), math.sin(-ang)
SCALE = 1000.0 / 1500.0 / 10.0


def loc(p):
    x = p[0] * ca - p[1] * sa
    y = p[0] * sa + p[1] * ca
    return (x * SCALE, -y * SCALE)


mc = [loc(p) for p in crop]
cx = (mc[0][0] + mc[-1][0]) / 2
cz = sum(p[1] for p in mc) / len(mc)
mc = [(x - cx, z - cz) for x, z in mc]
bx, bz = -cx, -cz
R, FEATHER = 160.0, 30.0
VIEWER = (0.0, 190.0)  # start spot in floor coords (distance input of FabricCurtain)


def floor(pm):
    x, z = loc(pm)
    return (x - cx, z - cz)


def fade(x, z):
    return max(0.0, min(1.0, (R - math.hypot(x - bx, z - bz)) / FEATHER))


def dist_main(x, z):
    best = 1e9
    for (ax, az), (qx, qz) in zip(mc, mc[1:]):
        dx, dz = qx - ax, qz - az
        L = dx * dx + dz * dz
        t = 0 if L == 0 else max(0, min(1, ((x - ax) * dx + (z - az) * dz) / L))
        best = min(best, math.hypot(x - ax - dx * t, z - az - dz * t))
    return best


def simplify(pts, tol):  # Douglas-Peucker on [(x, z), ...]
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dz) or 1e-9
    idx, dmax = 0, -1
    for i in range(1, len(pts) - 1):
        d = abs(dz * (pts[i][0] - a[0]) - dx * (pts[i][1] - a[1])) / L
        if d > dmax:
            idx, dmax = i, d
    if dmax <= tol:
        return [a, b]
    return simplify(pts[: idx + 1], tol)[:-1] + simplify(pts[idx:], tol)


# ---- 1. water-table depth isobaths ----
isobaths = []
raw_lines = []  # full-resolution contours a little past the map edge, for the depth field
PAD = 25.0
for ft in json.load(open(iso_f))['features']:
    d = float(ft['properties']['gw_depth'])
    g = ft['geometry']
    lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    for line in lines:
        fl = [floor(m(p)) for p in line]
        if any(math.hypot(x - bx, z - bz) <= R + PAD for x, z in fl):
            raw_lines.append((d, fl))
        seg = []
        for p in line:
            x, z = floor(m(p))
            if math.hypot(x - bx, z - bz) <= R:
                seg.append((x, z))
            else:
                if len(seg) > 1:
                    isobaths.append((d, seg))
                seg = []
        if len(seg) > 1:
            isobaths.append((d, seg))
isobaths = [(d, simplify(s, 0.25)) for d, s in isobaths]
isobaths = [(d, s) for d, s in isobaths if sum(math.dist(a, b) for a, b in zip(s, s[1:])) > 1.0]

# ---- 2. shallow water table zone -> grid of thread roots ----
zone = json.load(open(zone_f))['features'][0]['geometry']
rings = []
for poly in zone['coordinates'] if zone['type'] == 'MultiPolygon' else [zone['coordinates']]:
    for ring in poly:
        rings.append(np.array([floor(m72(p)) for p in ring]))
STEP = 4.6
gx, gz = np.meshgrid(np.arange(bx - R, bx + R, STEP), np.arange(bz - R, bz + R, STEP))
rng = np.random.default_rng(7)
P = np.stack([gx.ravel(), gz.ravel()], 1) + rng.uniform(-1.1, 1.1, (gx.size, 2))
keep = np.hypot(P[:, 0] - bx, P[:, 1] - bz) <= R
P = P[keep]
inside = np.zeros(len(P), bool)
for r in rings:  # even-odd over all rings handles holes and multipolygons
    if len(r) < 3:
        continue
    lo, hi = r.min(0), r.max(0)
    box = (P[:, 0] >= lo[0]) & (P[:, 0] <= hi[0]) & (P[:, 1] >= lo[1]) & (P[:, 1] <= hi[1])
    if box.any():
        hit = np.zeros(len(P), bool)
        hit[box] = Path(r).contains_points(P[box])
        inside ^= hit

# ---- 2b. depth to the water table everywhere: Laplace interpolation between the contours ----
CELL = 1.5
gx0, gz0 = bx - R - PAD, bz - R - PAD
N = int(math.ceil(2 * (R + PAD) / CELL)) + 1
acc = np.zeros((N, N))
cnt = np.zeros((N, N))
for d, line in raw_lines:
    for (ax, az), (qx, qz) in zip(line, line[1:]):
        steps = max(1, int(math.hypot(qx - ax, qz - az) / (CELL * 0.4)))
        for k in range(steps + 1):
            t = k / steps
            i = int(round((az + (qz - az) * t - gz0) / CELL))
            j = int(round((ax + (qx - ax) * t - gx0) / CELL))
            if 0 <= i < N and 0 <= j < N:
                acc[i, j] += d
                cnt[i, j] += 1
cj, ci = np.meshgrid(np.arange(N) * CELL + gx0, np.arange(N) * CELL + gz0)
C = np.stack([cj.ravel(), ci.ravel()], 1)
cell_in = np.zeros(len(C), bool)
for r in rings:
    if len(r) < 3:
        continue
    lo, hi = r.min(0), r.max(0)
    box = (C[:, 0] >= lo[0]) & (C[:, 0] <= hi[0]) & (C[:, 1] >= lo[1]) & (C[:, 1] <= hi[1])
    if box.any():
        hit = np.zeros(len(C), bool)
        hit[box] = Path(r).contains_points(C[box])
        cell_in ^= hit
cell_in = cell_in.reshape(N, N)
fixed = cnt > 0
fval = np.where(fixed, acc / np.maximum(cnt, 1), 0.0)
zone_only = cell_in & ~fixed
fixed |= zone_only
fval[zone_only] = 1.0  # the shallow zone: water within ~2 m of the ground
unk = np.flatnonzero(~fixed.ravel())
idx = -np.ones(N * N, int)
idx[unk] = np.arange(len(unk))
rows, cols, vals = [], [], []
b = np.zeros(len(unk))
fv = fval.ravel()
for n_, cell in enumerate(unk):
    i, j = divmod(int(cell), N)
    deg = 0
    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        a, c2 = i + di, j + dj
        if 0 <= a < N and 0 <= c2 < N:  # border: no-flux (only the neighbours that exist)
            deg += 1
            nb = a * N + c2
            if idx[nb] >= 0:
                rows.append(n_)
                cols.append(idx[nb])
                vals.append(-1.0)
            else:
                b[n_] += fv[nb]
    rows.append(n_)
    cols.append(n_)
    vals.append(float(deg))
A = coo_matrix((vals, (rows, cols)), shape=(len(unk), len(unk))).tocsr()
field = fval.ravel().copy()
field[unk] = spsolve(A, b)
field = field.reshape(N, N)


def depth_at(x, z):
    return float(map_coordinates(field, [[(z - gz0) / CELL], [(x - gx0) / CELL]], order=1, mode='nearest')[0])


roots = []  # every grid point on the map: (x, z, depth m, edge fade)
for (x, z), zin in zip(P, inside):
    if dist_main(x, z) < 5:  # the curtain stands there
        continue
    if math.hypot(x - VIEWER[0], z - VIEWER[1]) < 25:  # not inside the viewer
        continue
    d = depth_at(x, z)
    if zin:
        d = min(d, 2.0)
    roots.append((float(x), float(z), max(0.5, d), fade(x, z)))

if plot_png:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(9, 9))
    im = ax.imshow(field, origin='lower', extent=(gx0, gx0 + (N - 1) * CELL, gz0, gz0 + (N - 1) * CELL), cmap='viridis_r', vmin=0, vmax=32)
    for d, s_ in isobaths:
        a_ = np.array(s_)
        ax.plot(a_[:, 0], a_[:, 1], 'w-', lw=0.5)
    rr = np.array(roots)
    ax.scatter(rr[:, 0], rr[:, 1], c=rr[:, 2], cmap='viridis_r', vmin=0, vmax=32, s=6, edgecolors='k', linewidths=0.2)
    ax.add_patch(plt.Circle((bx, bz), R, fill=False, color='r'))
    ax.plot(*zip(*mc), 'c-', lw=2)
    fig.colorbar(im, ax=ax, label='depth to water table (m)')
    ax.set_aspect('equal')
    fig.savefig(plot_png, dpi=90)

# ---- 3. monitoring wells with yearly mean depth ----
stations = json.load(open(st_f))['features']
wells = []
for ft in stations:
    p = ft['properties']
    sid = p['id_ouvrage']
    fn = os.path.join(series_dir, 'ts_%s_1.json' % sid)
    if not os.path.exists(fn):
        continue
    X, Y = ft['geometry']['coordinates'][:2]
    x, z = floor(m72((X, Y)))
    if math.hypot(x - bx, z - bz) > R:
        continue
    for w in wells:  # two wells at one spot (different aquifers): set them apart a little
        if math.hypot(w['x'] - x, w['z'] - z) < 1.5:
            x += 2.0
    rows = json.load(open(fn))
    per = {}
    for t, v, *_ in rows:
        if v is None:
            continue
        per.setdefault(int(t[:4]), []).append(-float(v))
    years = sorted(per)
    if len(years) < 2:
        continue
    depth = [sum(per[y]) / len(per[y]) for y in years]
    name = p['nom'].split('_', 1)[-1].strip()
    wells.append({
        'id': sid,
        'name': name,
        'aquifer': (p.get('nom_gw_ref') or '').split(' ', 1)[-1].strip(),
        'x': x,
        'z': z,
        'years': years,
        'depth': depth,
    })


def f1(v):
    return ('%.1f' % v).rstrip('0').rstrip('.') if abs(v) >= 0.05 else '0'


with open(out_ts, 'w') as f:
    f.write('// Groundwater under central Brussels, Bruxelles Environnement / Leefmilieu Brussel (CC-BY 4.0).\n')
    f.write('// Same floor frame as SenneData.ts: cm at 1:1500, x = left->right for the viewer, z = towards the viewer.\n')
    f.write('// Generated by Tools/gw_proc.py.\n\n')
    f.write('// Depth to the phreatic water table (BPSM v1.0 model, May 2013), contours every 2 m. pts = flat [x, z, edgeFade, ...].\n')
    f.write('export const GW_ISOBATHS: {d: number; pts: number[]}[] = [\n')
    for d, s in isobaths:
        f.write('  {d: %s, pts: [%s]},\n' % (f1(d), ', '.join('%s, %s, %.2f' % (f1(x), f1(z), fade(x, z)) for x, z in s)))
    f.write(']\n\n')
    f.write('// Thread roots over the whole map, flat [x, z, depth to the water table (m), edgeFade, ...].\n')
    f.write('// Depth: Laplace interpolation between the contours; <= 2 inside the shallow zone (flood_groundwatertabel).\n')
    f.write('export const GW_ROOTS: number[] = [%s]\n\n' % ', '.join('%s, %s, %s, %.2f' % (f1(x), f1(z), f1(d), e) for x, z, d, e in roots))
    f.write('// Monitoring wells: measured depth of the water below ground (m), yearly mean (BruWater).\n')
    f.write('export const GW_WELLS: {name: string; aquifer: string; x: number; z: number; years: number[]; depth: number[]}[] = [\n')
    for w in wells:
        f.write('  {name: %s, aquifer: %s, x: %s, z: %s, years: [%s], depth: [%s]},\n' % (
            json.dumps(w['name']), json.dumps(w['aquifer']), f1(w['x']), f1(w['z']),
            ', '.join(str(y) for y in w['years']), ', '.join('%.2f' % v for v in w['depth'])))
    f.write(']\n')

npts = sum(len(s) for _, s in isobaths)
print('isobaths', len(isobaths), 'points', npts, 'depths', sorted(set(d for d, _ in isobaths)))
dd = np.array([r[2] for r in roots])
print('roots', len(roots), 'depth min %.1f median %.1f max %.1f' % (dd.min(), np.median(dd), dd.max()),
      '<=2m', int((dd <= 2).sum()), '2-6', int(((dd > 2) & (dd <= 6)).sum()), '6-15', int(((dd > 6) & (dd <= 15)).sum()), '>15', int((dd > 15).sum()))
for w in wells:
    print('well', w['id'], w['name'], round(w['x'], 1), round(w['z'], 1), w['years'][0], '%.1f' % w['depth'][0], '->', w['years'][-1], '%.1f' % w['depth'][-1])
