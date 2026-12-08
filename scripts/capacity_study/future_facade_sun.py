"""The mid-winter sun on our facades, cell by cell, as the yield study reads it (src/lib/solarAccess.ts facadeSun) and
draws it (src/render/facadeElevation.ts, the compliance sheet's massing): each face of our building cut into cells
about 3 m wide and a storey high, each read at its middle a metre over its floor (the ADG's 4A guidance measures the
sun on the living room's glass a metre above the floor) at the middles of the 24 quarter hours from 9 am to 3 pm on
21 June, AEST. A quarter hour in sun is 0.25 h, the hours counted whether or not they run together. A wall on a party
edge holds no window and is left blank; a face turned from the sun (within FACADE_MIN_ANGLE, 5 degrees unless set) is in its own shade. The cells
are coloured in the yield study's seven bands of hours, the rainbow lorikeet's: none, under 1, 1-2, 2-3, 3-4, 4-5,
5 and over.

Each scenario's cells are read twice: with the scenario standing, and with today's buildings, from the scenarios
file's scenario that rebuilds nothing (the scene with no new building in it). Where the file has none, today is the
scenario with its new buildings taken out, and the sheet says the buildings they replace are missing from it.

    LORIINI=/path/to/loriini python3 -I scripts/capacity_study/future_facade_sun.py out/capacity/<slug> --scenarios <file> [--scene n]

Reads the future-scene-<n>.json files future_context.py writes and the scenario titles in the scenarios file, and
writes future-facade-<n>.json and future-facade-<n>.html (an A3 sheet at the deck's size) beside each.
"""
import datetime as dt
import glob
import html as H
import json
import math
import os
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sheet_font as sf  # noqa: E402  (the sheets' typeface)
sys.path.insert(0, os.path.join(os.environ.get('LORIINI') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'loriini'), 'src'))
import numpy as np  # noqa: E402
from shapely.geometry import LineString, Point, Polygon  # noqa: E402
from shapely.geometry.polygon import orient  # noqa: E402
from shapely.ops import polylabel  # noqa: E402
from sun_study.core.geometry import TriangleMesh, prism  # noqa: E402
from sun_study.core.occlusion import Occluder  # noqa: E402
from sun_study.core.solar import solar_position  # noqa: E402

OUT = sys.argv[1]
ONLY = sys.argv[sys.argv.index('--scene') + 1] if '--scene' in sys.argv else None
# --redraw: the sheets drawn again from the hours future-facade-<n>.json already holds, nothing read afresh: for a change
# to the sheet alone, seconds where a reading takes minutes. A scene without its file is read as ever
REDRAW = '--redraw' in sys.argv

CELL_M, SILL_M, OFF_M = 3.0, 1.0, 0.05                    # as facadeSun has them
# a face has the sun where the sun stands at least this many degrees off the wall's plane: 5, as the yield study reads
# it; FACADE_MIN_ANGLE sets a stricter reading, so grazing sun is not counted
MIN_ANGLE = float(os.environ.get('FACADE_MIN_ANGLE', '5'))
# our building's name on the drawings, its roof and its tables, as the mark-up of 7 December has it
OURS_WORD = 'Subject site'
FACING = math.sin(math.radians(MIN_ANGLE))
# and a second reading beside it at FACADE_ALT_ANGLE, 0 unless set: the sun counted right up to the wall's plane; none
# where it is the first reading's own angle
ALT_ANGLE = float(os.environ.get('FACADE_ALT_ANGLE', '0'))
HAS_ALT = ALT_ANGLE != MIN_ANGLE
ANGLE_SAY = ('a cell has the sun wherever the sun is on its side of the wall, counted until it is parallel to it (0°)' if MIN_ANGLE == 0
             else f'a cell has the sun where the sun stands more than {MIN_ANGLE:g}° off its wall')
ALT_COL = 'at 0°' if ALT_ANGLE == 0 else f'over {ALT_ANGLE:g}°'


def read_hours_at(faces, occ, suns, key, angle):
    """read_hours with the sun counted from `angle` degrees off the wall."""
    global FACING
    keep, FACING = FACING, math.sin(math.radians(angle))
    try:
        read_hours(faces, occ, suns, key)
    finally:
        FACING = keep
PARTY_M = 0.6
# the instants read: the middles of the quarter hours from 9 to 3, as the yield study reads them, each standing for its
# 15 minutes; FACADE_STEP_MIN reads them finer (1: every minute), so a sun that comes or goes inside a quarter is timed
STEP_MIN = float(os.environ.get('FACADE_STEP_MIN', '15'))
QUARTERS = [9 * 60 + STEP_MIN / 2 + STEP_MIN * i for i in range(int(round(360 / STEP_MIN)))]
STEP_H = STEP_MIN / 60
STEP_WORD = 'quarter hour' if STEP_MIN == 15 else 'minute' if STEP_MIN == 1 else f'{STEP_MIN:g} minutes'
LORIKEET = ['#141B70', '#3440BC', '#8590EE', '#4F9A1E', '#FFE04A', '#FFA01E', '#FF5A3D']
LABELS = ['none', 'under 1 h', '1–2 h', '2–3 h', '3–4 h', '4–5 h', '5 h and over']
UP_TO = [0, 1, 2, 3, 4, 5, math.inf]
BLANK = '#d8d8d8'
C = dict(context='#e2e2e2', standing='#b9b9b9', podium='#dadada', tower='#b5b5b5', site='#f3d9d9')
# SHEET_FRAME=WxH (mm): the sheets drawn as a frame of that size, to be set at its true size in a page of A3 that keeps its
# own title, strip and footer (the mark-up of 7 December: 300 x 245); else A3
FRAME_MM = tuple(float(v) for v in os.environ['SHEET_FRAME'].split('x')) if os.environ.get('SHEET_FRAME') else None
MM = 4961 / 420
PAGE_W, PAGE_H = (round(FRAME_MM[0] * MM), round(FRAME_MM[1] * MM)) if FRAME_MM else (4961, 3508)
# the two columns of a sheet, the views and the figures: left, top, width and height, in mm
COL_L, COL_R = ((3, 12, 140, FRAME_MM[1] - 15), (148, 12, FRAME_MM[0] - 151, FRAME_MM[1] - 15)) if FRAME_MM else ((10, 34, 196, 250), (214, 34, 196, 250))
PT = MM * 25.4 / 72


def band(h):
    """The band an hour count falls in: half-open, the boundary in the band above (exactly two hours is 2-3 h)."""
    if h <= 1e-9:
        return 0
    return next((i for i in range(1, 7) if h < UP_TO[i] - 1e-9), 6)


def H_of(n):
    return 4.5 + 3.2 * (n - 1)


def storey_bottom(s):
    return 0.0 if s <= 1 else H_of(s - 1)


def storeys_in(z0, z1):
    """The storeys whose middles lie between two levels over our ground."""
    out, s = [], 1
    while storey_bottom(s) < z1 - 0.01 and s < 200:
        mid = (storey_bottom(s) + H_of(s)) / 2
        if z0 - 0.01 <= mid <= z1 + 0.01:
            out.append(s)
        s += 1
    return out


def level_name(s):
    return 'GF' if s == 1 else f'L{s - 1}'


def seg_dist(p, a, b):
    return LineString([a, b]).distance(Point(p))


def compass(nx, ny):
    az = (math.degrees(math.atan2(nx, ny)) + 360) % 360
    return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][int((az + 22.5) // 45) % 8]


COMPASS_WORD = dict(N='north', NE='north-east', E='east', SE='south-east', S='south', SW='south-west', W='west', NW='north-west')


# ---- the roads, to name the faces ----------------------------------------------------------------------------------
A_ = json.load(open(os.path.join(OUT, 'analysis.json')))
K_ = A_['k']
SITE_ = next(p for p in A_['props'].values() if p['isSite'])
CX_, CY_ = SITE_['centroid']
ROADS = {}
for r in A_['roads']:
    if not r.get('name'):
        continue
    for path in r['paths']:
        ROADS.setdefault(r['name'], []).append(LineString([((x - CX_) / K_, (y - CY_) / K_) for x, y in path]))


def street_of(mx, my, nx, ny):
    """The road a face looks onto: the nearest to a point a few metres out from it."""
    p = Point(mx + nx * 6, my + ny * 6)
    best = min(ROADS.items(), key=lambda kv: min(l.distance(p) for l in kv[1]), default=None)
    if not best or min(l.distance(p) for l in best[1]) > 14:
        return None
    nm = best[0].title()
    return re.sub(r'\bSt\b', 'Street', re.sub(r'\bLn\b', 'Lane', nm))


# ---- our faces and their cells -------------------------------------------------------------------------------------
def faces_of(bld, residential=False):
    """Each tier's faces of a building: the edges of its outline, outward, with their cells; a face on a party edge
    blank; lowest tier first, each part numbered as it stands in that order. Storeys are counted from the building's
    own ground, its lowest part's foot (`ground` on each face). With `residential`, a part holding no homes (a
    neighbour's podium) is left out."""
    faces = []
    ground = min(q['z0'] for q in bld['parts'])
    for k_part, part in enumerate(sorted(bld['parts'], key=lambda q: q['z0'])):
        if residential and part.get('homes') == 'none':
            continue
        ring = orient(Polygon(part['ring']), sign=1.0).exterior.coords[:-1]       # anticlockwise
        party = part.get('party', [])
        sts = storeys_in(part['z0'] - ground, part['z1'] - ground)
        if not sts:
            continue
        n = len(ring)
        for i in range(n):
            a, b = ring[i], ring[(i + 1) % n]
            L = math.dist(a, b)
            if L < 0.3:
                continue
            nx, ny = (b[1] - a[1]) / L, -(b[0] - a[0]) / L                         # outward, the ring anticlockwise
            blank = any(seg_dist(a, e[:2], e[2:]) < PARTY_M and seg_dist(b, e[:2], e[2:]) < PARTY_M for e in party)
            k = max(1, round(L / CELL_M))
            cells = [dict(storey=s, t0=j / k, t1=(j + 1) / k) for s in sts for j in range(k)]
            faces.append(dict(part=k_part, homes=part.get('homes'), edge=i, a=list(a), b=list(b), normal=[nx, ny], length=L, blank=blank, ground=ground,
                              compass=compass(nx, ny), street=street_of((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, nx, ny),
                              storeys=sts, cells=cells))
    return faces


def our_faces(site):
    """Our building's faces, every tier, from our ground."""
    return faces_of(site)


def meshes_of(scene, keep=lambda b: True, extra=()):
    ms = []
    for b in list(scene['buildings']) + list(extra):
        if not keep(b):
            continue
        for part in b['parts']:
            if len(part['ring']) >= 3 and part['z1'] > part['z0']:
                ms.append(prism(part['ring'], part['z0'], part['z1']))
    return Occluder(TriangleMesh.concatenate(ms))


def sun_vectors(scene):
    tz = ZoneInfo(scene['timezone'])
    t0 = dt.datetime(scene['year'], 6, 21, 0, 0, tzinfo=tz)
    times = [t0 + dt.timedelta(minutes=m) for m in QUARTERS]
    v = solar_position(times, scene['lat'], scene['lon']).unit_vectors_enu()
    return [vec for vec in np.asarray(v) if vec[2] > math.sin(math.radians(0.5))]


def whole_hour_suns(scene):
    """The sun at each whole hour from 9 to 3, as the view from the sun is drawn; None where it is not up."""
    tz = ZoneInfo(scene['timezone'])
    times = [dt.datetime(scene['year'], 6, 21, h, 0, tzinfo=tz) for h in range(9, 16)]
    v = np.asarray(solar_position(times, scene['lat'], scene['lon']).unit_vectors_enu())
    return [vec if vec[2] > math.sin(math.radians(0.5)) else None for vec in v]


def read_hourly(faces, occ, suns, key):
    """Each cell in sun or not at each whole hour, '1' or '0' an hour from 9, under `key`."""
    for f in faces:
        for c in f['cells']:
            c[key] = ['0'] * len(suns)
    origins, dirs, idx = [], [], []
    for fi, f in enumerate(faces):
        if f['blank']:
            continue
        (ax, ay), (bx, by), (nx, ny) = f['a'], f['b'], f['normal']
        for ci, c in enumerate(f['cells']):
            t = (c['t0'] + c['t1']) / 2
            p = (ax + (bx - ax) * t + nx * OFF_M, ay + (by - ay) * t + ny * OFF_M, f.get('ground', 0.0) + storey_bottom(c['storey']) + SILL_M)
            for hi, s in enumerate(suns):
                if s is None:
                    continue
                hl = math.hypot(s[0], s[1]) or 1.0
                if (s[0] / hl) * nx + (s[1] / hl) * ny <= FACING:
                    continue
                origins.append(p)
                dirs.append(s)
                idx.append((fi, ci, hi))
    if origins:
        hit = occ.any_hit(np.asarray(origins), np.asarray(dirs))
        for (fi, ci, hi), h in zip(idx, hit):
            if not h:
                faces[fi]['cells'][ci][key][hi] = '1'
    for f in faces:
        for c in f['cells']:
            c[key] = ''.join(c[key])


def read_hours(faces, occ, suns, key):
    """Each cell's quarter hours in sun with this occluder, as hours, under `key`."""
    origins, dirs, idx = [], [], []
    for fi, f in enumerate(faces):
        for c in f['cells']:
            c[key] = 0.0
        if f['blank']:
            continue
        (ax, ay), (bx, by), (nx, ny) = f['a'], f['b'], f['normal']
        for ci, c in enumerate(f['cells']):
            t = (c['t0'] + c['t1']) / 2
            p = (ax + (bx - ax) * t + nx * OFF_M, ay + (by - ay) * t + ny * OFF_M, f.get('ground', 0.0) + storey_bottom(c['storey']) + SILL_M)
            for s in suns:
                hl = math.hypot(s[0], s[1]) or 1.0
                if (s[0] / hl) * nx + (s[1] / hl) * ny <= FACING:
                    continue
                origins.append(p)
                dirs.append(s)
                idx.append((fi, ci))
    if origins:
        hit = occ.any_hit(np.asarray(origins), np.asarray(dirs))
        for (fi, ci), h in zip(idx, hit):
            if not h:
                faces[fi]['cells'][ci][key] += STEP_H


# ---- the facades unfolded -------------------------------------------------------------------------------------------
def unfold(faces):
    """Where each face goes along one strip: the lowest tier's outline walked round with its walls on the left, from
    the face that looks most nearly north, each face seen from outside; a face of a tier above stands over the face
    below that looks the same way, where it is in plan. Sets x0 and x1 (metres along the strip) on each face; returns
    the strip's length and its folds."""
    base_part = min(f['part'] for f in faces)
    base = [f for f in faces if f['part'] == base_part]
    same = lambda f, g: f['normal'][0] * g['normal'][0] + f['normal'][1] * g['normal'][1] > math.cos(math.radians(30))
    start = max(range(len(base)), key=lambda i: base[i]['normal'][1])
    # from where the run of faces looking that way begins, so the north faces stand together at the strip's start
    for _ in range(len(base)):
        prev = (start - 1) % len(base)
        if not same(base[prev], base[start]):
            break
        start = prev
    base = base[start:] + base[:start]
    x, folds = 0.0, []
    for i, f in enumerate(base):
        f['x0'], f['x1'] = x, x + f['length']
        x += f['length']
        if i + 1 < len(base) and not same(f, base[i + 1]):           # a fold only at a corner, not at a jog of the lot line
            folds.append(x)
    folds.append(x)
    for f in faces:
        if f['part'] == base_part:
            continue
        twin = next((g for g in base if math.dist(g['a'], f['a']) < 0.3 and math.dist(g['b'], f['b']) < 0.3), None)
        if twin:
            f['x0'], f['x1'] = twin['x0'], twin['x1']
            continue
        cands = [g for g in base if f['normal'][0] * g['normal'][0] + f['normal'][1] * g['normal'][1] > math.cos(math.radians(35))]
        if not cands:
            cands = base
        def along(g, p):
            (ax, ay), (bx, by) = g['a'], g['b']
            L = g['length'] or 1.0
            return ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / L
        def score(g):
            s0, s1 = sorted((along(g, f['a']), along(g, f['b'])))
            return min(s1, g['length']) - max(s0, 0)                             # its overlap with the base face
        g = max(cands, key=score)
        s0, s1 = along(g, f['a']), along(g, f['b'])
        # the base faces that look the same way run on round the corner: a face longer than its base face spills on
        f['x0'], f['x1'] = g['x0'] + s0, g['x0'] + s1
    return x, folds[:-1]


BOX_PAD, BOX_RULE = 3.5, 0.6                                   # mm: the scenario's box, its margin inside and its rule


def elevation_svg(faces, key, width_mm, title, total, numbers=False):
    """The strip of our facades, cells in their bands, at a scale that fits the width; storeys up the left. With
    `numbers`, each face's share with two hours or more written under its name."""
    L, folds = total
    zmax = max(H_of(max(f['storeys'])) for f in faces)
    k = (L + 15) / width_mm                                    # metres a millimetre, to set text in millimetres
    left = max(9.0, 6.4 * k)                                   # metres of margin for the storey names
    W = L + left + 6                                           # and room at the right for the last face's name
    k = W / width_mm
    bottom = max(9.0, (5.6 + (3.2 if numbers else 0)) * k)     # and for the face names, and their figures under them
    Hh = zmax + bottom + 3
    o = [f'<svg viewBox="{-left:.2f} {-zmax - 3:.2f} {W:.2f} {Hh:.2f}" xmlns="http://www.w3.org/2000/svg" style="width:{width_mm * MM:.0f}px">']
    fs = 2.3 * k
    for f in sorted(faces, key=lambda f: f['part']):
        x0, x1 = f['x0'], f['x1']
        for c in f['cells']:
            z0, z1 = storey_bottom(c['storey']), H_of(c['storey'])
            xa, xb = x0 + (x1 - x0) * c['t0'], x0 + (x1 - x0) * c['t1']
            fill = BLANK if f['blank'] else LORIKEET[band(c[key])]
            o.append(f'<rect x="{min(xa, xb):.2f}" y="{-z1:.2f}" width="{abs(xb - xa):.2f}" height="{z1 - z0:.2f}" fill="{fill}" stroke="#fff" stroke-width="{0.12 * k:.3f}"/>')
    for x in folds:
        o.append(f'<line x1="{x:.2f}" y1="0" x2="{x:.2f}" y2="{-zmax:.2f}" stroke="#111" stroke-width="{0.12 * k:.3f}" stroke-dasharray="{0.8 * k:.2f} {0.6 * k:.2f}"/>')
    o.append(f'<line x1="0" y1="0" x2="{L:.2f}" y2="0" stroke="#111" stroke-width="{0.3 * k:.3f}"/>')
    sts = sorted({s for f in faces for s in f['storeys']})
    every = max(1, math.ceil(fs * 1.15 / 3.2))                # a storey named where its name has room, else every other
    for s in sts:
        zm = (storey_bottom(s) + H_of(s)) / 2
        if (s - sts[0]) % every == 0:
            o.append(f'<text x="{-1.2 * k:.2f}" y="{-zm + 0.8 * k:.2f}" font-size="{fs:.2f}" text-anchor="end" fill="#555">{level_name(s)}</text>')
    # one name for each run of faces between two folds: the way it looks and the street it looks onto
    base_part = min(f['part'] for f in faces)
    base = sorted((f for f in faces if f['part'] == base_part), key=lambda f: f['x0'])
    edges = [0.0] + list(folds) + [L]
    for x0, x1 in zip(edges[:-1], edges[1:]):
        run = [f for f in base if f['x0'] >= x0 - 0.01 and f['x1'] <= x1 + 0.01]
        if not run or x1 - x0 < 4:
            continue
        top = max(run, key=lambda f: f['length'])
        blank = all(f['blank'] for f in run)
        nm = top['compass'] + (f' · {top["street"]}' if top['street'] and not blank else '') + (' · party wall' if blank else '')
        if len(nm) * fs * 0.55 > x1 - x0:
            nm = top['compass'] + (' · party' if blank else '')
        o.append(f'<text x="{(x0 + x1) / 2:.2f}" y="{4.2 * k:.2f}" font-size="{fs:.2f}" text-anchor="middle" font-weight="600" fill="#111">{H.escape(nm)}</text>')
        if numbers:                                            # a party-walled podium may carry a tower that reads
            # the run's share with two hours or more, by area, every tier of it, on it
            whole = [f for f in faces if not f['blank'] and f['x0'] >= x0 - 0.01 and f['x1'] <= x1 + 0.01]
            a_ = two_ = 0.0
            zs = []
            for f in whole:
                w_ = abs(f['x1'] - f['x0']) / max(1, len({(c['t0'], c['t1']) for c in f['cells']}))
                for c in f['cells']:
                    ar = w_ * (H_of(c['storey']) - storey_bottom(c['storey']))
                    a_ += ar
                    two_ += ar * (c[key] >= 2 - 1e-9)
                    zs += [storey_bottom(c['storey']), H_of(c['storey'])]
            if a_:                                             # under the face's name, the colours left clear
                wt, fill = ('400', '#888') if key == 'today' else ('700', '#111')   # today's figures kept quiet, the scenario's read
                o.append(f'<text x="{(x0 + x1) / 2:.2f}" y="{7.6 * k:.2f}" font-size="{fs:.2f}" text-anchor="middle" font-weight="{wt}" fill="{fill}">{two_ / a_ * 100:.0f}%</text>')
    o.append('</svg>')
    return f'<div class="elv"><div class="cap">{H.escape(title)}</div>' + ''.join(o) + '</div>'



def key_badge(x, cy, key, r, fs, dy):
    """A building's letter in its black badge at x, cy: a disc for one letter, a pill as long as the letters for an
    amalgamated site's (AB, CE: the mark-up of 8 December); its half width with it. As future_context's."""
    hw = r + max(0, len(key) - 1) * 0.62 * fs
    shape = (f'<circle cx="{x:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="#111"/>' if len(key) <= 1 else
             f'<rect x="{x - hw:.2f}" y="{cy - r:.2f}" width="{2 * hw:.2f}" height="{2 * r:.2f}" rx="{r:.2f}" fill="#111"/>')
    return (shape + f'<text x="{x:.2f}" y="{cy + dy:.2f}" font-size="{fs:.2f}" font-weight="700" text-anchor="middle" fill="#fff">{H.escape(key)}</text>', hw)


def compass_svg(proj, cx, cy, arm):
    """A compass rose for a projected view: N, E, S and W each drawn the way that bearing runs in the view
    (``proj`` turns a plan direction (east, north) into the view's x and y, y down), the longest arm ``arm`` long,
    round a white disc so it reads over any building."""
    dirs = [('N', (0.0, 1.0)), ('E', (1.0, 0.0)), ('S', (0.0, -1.0)), ('W', (-1.0, 0.0))]
    vs = [(w, proj(*g)) for w, g in dirs]
    k = arm / max(math.hypot(*v) for _, v in vs)
    o = [f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{arm * 1.75:.2f}" fill="#fff" fill-opacity=".88" stroke="#bbb" stroke-width="{arm * 0.03:.2f}"/>']
    for w, (u, v) in vs:
        ex, ey = cx + u * k, cy + v * k
        o.append(f'<line x1="{cx:.2f}" y1="{cy:.2f}" x2="{ex:.2f}" y2="{ey:.2f}" stroke="#111" stroke-width="{arm * (0.12 if w == "N" else 0.06):.2f}" stroke-linecap="round"/>')
        L = math.hypot(u, v) * k or 1.0
        lx, ly = cx + u * k * (1 + 0.42 * arm / L), cy + v * k * (1 + 0.42 * arm / L)
        o.append(f'<text x="{lx:.2f}" y="{ly:.2f}" font-size="{arm * 0.5:.2f}" font-weight="{800 if w == "N" else 600}" text-anchor="middle" dominant-baseline="middle" fill="#111">{w}</text>')
    return ''.join(o)



# ---- the view from the sun ------------------------------------------------------------------------------------------
FILLS = {'site': '#f3d9d9', 'new': '#c4c4c4', 'standing': '#dadada', 'context': '#e7e7e7'}   # as the deck's view from the sun
SUN_LIT, SUN_SHADE = '#f4c242', '#a9a9a9'


def label_of(b):
    return OURS_WORD if b['kind'] == 'site' else b['id'].split('-', 1)[1] if b['kind'] == 'new' else None


def sun_vectors_at(scene, clock):
    """The sun at each time of day in `clock` ('9:13' …) on 21 June, as unit vectors; None where it is not up."""
    tz = ZoneInfo(scene['timezone'])
    times = [dt.datetime(scene['year'], 6, 21, int(t.split(':')[0]), int(t.split(':')[1]), tzinfo=tz) for t in clock]
    v = np.asarray(solar_position(times, scene['lat'], scene['lon']).unit_vectors_enu())
    return [vec if vec[2] > math.sin(math.radians(0.5)) else None for vec in v]


def sun_eye_view(scene, subject, faces, s, idx, key='hourly', sides=None, reach=62.0, tall=1.05, panel=None, clip='sv', labels=False):
    """The scene as the sun sees it at `hour`, framed on the building `subject`: an orthographic projection along the
    sun's ray, every wall facing the sun and every roof drawn far to near, so whatever shows is in sun and whatever is
    hidden is in shadow. The building read is one group, tier by tier from its foot (each tier's walls, the cells on
    them lit or shaded as the engine finds them at that instant, `idx` into each cell's `key` string, then its roof); ours
    pink, outlined red. `sides` names the faces drawn in cells (compass points), all where none."""
    hi = idx
    s = np.asarray(s, dtype=float)
    fwd = -s
    right = np.cross(fwd, np.array([0.0, 0.0, 1.0]))
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)
    P = lambda x, y, z: (float(np.dot((x, y, z), right)), float(np.dot((x, y, z), up)), float(np.dot((x, y, z), fwd)))
    faces_toward = lambda nx, ny: nx * s[0] + ny * s[1] > 0
    names_ = labels
    items, labels, frame = [], [], []
    sub_b = None
    for b in scene['buildings']:
        if b['id'] == subject:
            sub_b = b
            continue
        fill = FILLS.get(b['kind'], FILLS['context'])
        stroke, sw = ('#c0161c', 0.3) if b['kind'] == 'site' else ('#8a8a8a', 0.2)
        for part in b['parts']:
            ring, z0, z1 = part['ring'], part['z0'], part['z1']
            if len(ring) < 3 or z1 <= z0:
                continue
            for p, q in zip(ring, ring[1:] + ring[:1]):
                nx, ny = q[1] - p[1], -(q[0] - p[0])
                if math.hypot(nx, ny) < 1e-6 or not faces_toward(nx, ny):
                    continue                                    # a wall the sun does not reach is not in its view
                quad = [P(p[0], p[1], z0), P(q[0], q[1], z0), P(q[0], q[1], z1), P(p[0], p[1], z1)]
                items.append((sum(c[2] for c in quad) / 4, quad, fill, stroke, sw))
            top = [P(x, y, z1) for x, y in ring]
            items.append((sum(c[2] for c in top) / len(top), top, fill, stroke, sw))
        if label_of(b):
            top_part = max(b['parts'], key=lambda q: q['z1'])
            r_ = top_part['ring']
            labels.append((label_of(b), P(sum(x for x, _ in r_) / len(r_), sum(y for _, y in r_) / len(r_), top_part['z1'])))
    group = []
    sub_fill, sub_ink = (FILLS['site'], '#c0161c') if sub_b['kind'] == 'site' else (FILLS['new'], '#111')
    by_part = {}
    for f in faces:
        by_part.setdefault(f['part'], []).append(f)
    for k_part, part in enumerate(sorted(sub_b['parts'], key=lambda q: q['z0'])):
        ring, z0, z1 = part['ring'], part['z0'], part['z1']
        frame += [P(x, y, z) for x, y in ring for z in (z0, z1)]
        for p, q in zip(ring, ring[1:] + ring[:1]):
            nx, ny = q[1] - p[1], -(q[0] - p[0])
            if math.hypot(nx, ny) < 1e-6 or not faces_toward(nx, ny):
                continue
            group.append(([P(p[0], p[1], z0), P(q[0], q[1], z0), P(q[0], q[1], z1), P(p[0], p[1], z1)], sub_fill, sub_ink, 0.3))
        for f in by_part.get(k_part, []):
            (ax, ay), (bx, by), (nx, ny) = f['a'], f['b'], f['normal']
            if f['blank'] or not faces_toward(nx, ny) or (sides and f.get('compass') not in sides):
                continue                                        # a party wall holds no window, a face not read stays plain
            g0 = f.get('ground', 0.0)
            for c in f['cells']:
                za, zb = g0 + storey_bottom(c['storey']), g0 + H_of(c['storey'])
                p0 = (ax + (bx - ax) * c['t0'], ay + (by - ay) * c['t0'])
                p1 = (ax + (bx - ax) * c['t1'], ay + (by - ay) * c['t1'])
                lit = c.get(key, '')[hi:hi + 1] == '1'
                group.append(([P(p0[0], p0[1], za), P(p1[0], p1[1], za), P(p1[0], p1[1], zb), P(p0[0], p0[1], zb)],
                              SUN_LIT if lit else SUN_SHADE, '#7a6a2a' if lit else '#777', 0.25))
        group.append(([P(x, y, z1) for x, y in ring], sub_fill, sub_ink, 0.3))
    pts_ = [c for poly_, *_ in group for c in poly_]
    items.append((sum(c[2] for c in pts_) / len(pts_), None, group, None, None))
    items.sort(key=lambda it: -it[0])                            # far first
    xs, ys = [c[0] for c in frame], [c[1] for c in frame]
    x0, x1, y0, y1 = min(xs) - reach, max(xs) + reach, min(ys) - reach * tall, max(ys) + reach * tall
    w_, h_ = x1 - x0, y1 - y0                                    # to the panel's proportions, so the view fills it
    k_ = panel or 97 / 124
    if w_ / h_ < k_:
        x0, x1 = (x0 + x1) / 2 - h_ * k_ / 2, (x0 + x1) / 2 + h_ * k_ / 2
    else:
        y0, y1 = (y0 + y1) / 2 - w_ / k_ / 2, (y0 + y1) / 2 + w_ / k_ / 2
    clip = f'{clip}-{subject}-{idx}'                             # what reaches past the view is cut at its edge
    svg = [f'<svg viewBox="{x0:.1f} {-y1:.1f} {x1 - x0:.1f} {y1 - y0:.1f}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">'
           f'<clipPath id="{clip}"><rect x="{x0:.1f}" y="{-y1:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}"/></clipPath>'
           f'<rect x="{x0:.1f}" y="{-y1:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" fill="#f7f6f3"/><g clip-path="url(#{clip})">']
    for depth, poly, fill, stroke, sw in items:
        for poly_, fill_, stroke_, sw_ in (fill if poly is None else [(poly, fill, stroke, sw)]):
            if max(c[0] for c in poly_) < x0 or min(c[0] for c in poly_) > x1 or max(c[1] for c in poly_) < y0 or min(c[1] for c in poly_) > y1:
                continue                                        # wholly outside the view
            svg.append(f'<polygon points="{" ".join(f"{c[0]:.2f},{-c[1]:.2f}" for c in poly_)}" fill="{fill_}" stroke="{stroke_}" stroke-width="{sw_}" stroke-linejoin="round"/>')
    # each new building and ours named on its roof, where the frame holds it, the one read in the middle of the frame
    sub_top = max(sub_b['parts'], key=lambda q: q['z1'])
    r_ = sub_top['ring']
    labels.append((label_of(sub_b), P(sum(x for x, _ in r_) / len(r_), sum(y for _, y in r_) / len(r_), sub_top['z1'])))
    fs = max(4.0, (x1 - x0) / 22)                                # the letters sized to the view, to be read at a glance
    for text, (lx, ly, _) in (labels if names_ else []):
        if x0 + fs < lx < x1 - fs and y0 + fs < ly < y1 - fs:
            svg.append(f'<text x="{lx:.1f}" y="{-ly:.1f}" font-size="{fs:.1f}" font-weight="800" text-anchor="middle" dominant-baseline="middle" '
                       f'fill="{"#c0161c" if text == OURS_WORD else "#111"}">{H.escape(text)}</text>')
    svg.append('</g></svg>')
    return ''.join(svg)


# ---- the massing, from the street corner and the opposite one ---------------------------------------------------------
GHOST = '#c4c4c4'                # the other new buildings in a massing view: grey, half see-through
AXO_ASPECT = 196 / 118          # a massing view's panel on the sheets, width to height
if FRAME_MM:                    # two down the frame's left column, less each caption
    AXO_ASPECT = COL_L[2] / ((COL_L[3] - 4) / 2 - 5)


def axo_svg(scene, faces, key, view, phi_deg=34.0, reach=160.0, subject='site', centre=(0.0, 0.0), frame=52.0, aspect=None, labels=False, painted=None):
    """The scenario's massing round a building (ours by default; `subject` names another by its id, `centre` the point
    the view is gathered round) from `view` (a unit vector in plan toward the viewer), its faces cell by cell in their
    bands, every other building within `reach` plain, ours pink. `painted`, {id: faces}, draws every building it names
    in its cells. The view is cut to the buildings read and `frame` metres round them, at the panel's proportions.

    Every wall and roof is its own piece, and the pieces are drawn in the order of what stands in front of what where
    they overlap on the page (the depth of each at a point they share), not building by building, so a long block is
    never drawn over one it stands behind. A building that stands in front of one read is drawn see-through, one
    even shade, so what it hides reads through it; with `labels`, each building read is named small on the part of its
    roof the view shows."""
    import shapely
    vx, vy = view
    dx, dy = -vx, -vy                                          # the way the viewer looks
    rx, ry = dy, -dx                                           # the viewer's right
    cphi, sphi = math.cos(math.radians(phi_deg)), math.sin(math.radians(phi_deg))

    def P(x, y, z):
        return (x * rx + y * ry, -(z * cphi + (x * dx + y * dy) * sphi))

    light = (-0.55, 0.75)                                      # the walls lit from the north-west
    painted = painted or {subject: faces}
    many = len(painted) > 1
    by_parts = {}
    for id_, fs_ in painted.items():
        for f in fs_:
            by_parts.setdefault(id_, {}).setdefault(f['part'], []).append(f)
    blds = []
    for b in scene['buildings']:
        allp = sorted(enumerate(sorted(b['parts'], key=lambda q: q['z0'])), key=lambda t: t[1]['z0'])
        parts = [(k, q) for k, q in allp if len(q['ring']) >= 3 and q['z1'] > q['z0'] and Polygon(q['ring']).distance(Point(*centre)) < reach]
        if parts:
            blds.append((b, parts))
    # the frame: the buildings read and `frame` round them, at the panel's proportions
    focus = [P(x, y, z) for b, parts in blds if b['id'] in painted for _, q in parts for x, y in q['ring'] for z in (q['z0'], q['z1'])]
    if focus and frame:
        us, vs = [c[0] for c in focus], [c[1] for c in focus]
        x0, x1, y0, y1 = min(us) - frame, max(us) + frame, min(vs) - frame * 0.5, max(vs) + frame * 0.5
        w_, h_ = x1 - x0, y1 - y0
        k_ = aspect or AXO_ASPECT
        if w_ / h_ < k_:
            x0, x1 = (x0 + x1) / 2 - h_ * k_ / 2, (x0 + x1) / 2 + h_ * k_ / 2
        else:
            y0, y1 = (y0 + y1) / 2 - w_ / k_ / 2, (y0 + y1) / 2 + w_ / k_ / 2
    else:
        allpts = [P(x, y, z) for b, parts in blds for _, q in parts for x, y in q['ring'] for z in (q['z0'], q['z1'])]
        x0, x1 = min(c[0] for c in allpts) - 3, max(c[0] for c in allpts) + 3
        y0, y1 = min(c[1] for c in allpts) - 3, max(c[1] for c in allpts) + 3
    view_box = shapely.box(x0, y0, x1, y1)
    pts_s = lambda ps: ' '.join(f'{u:.2f},{v:.2f}' for u, v in ps)
    # the pieces: each wall the viewer sees and each roof, with its plane, for the depth where pieces overlap
    units = []                                                 # (poly, plane, bid, kind, svg, fill-only, edge-only)
    for b, parts in blds:
        kind = b['kind']
        is_p = b['id'] in painted
        ink = '#c0161c' if kind == 'site' else '#111'
        by_part = by_parts.get(b['id'], {})
        for k_part, q in parts:
            ring = orient(Polygon(q['ring']), sign=1.0).exterior.coords[:-1]
            n = len(ring)
            if kind == 'new' and not is_p:
                base_col = GHOST
            elif kind == 'new':
                base_col = C['podium'] if q.get('homes') == 'none' else C['tower']
            else:
                base_col = C.get(kind, C['context'])
            for i in range(n):
                a, bb = ring[i], ring[(i + 1) % n]
                L = math.dist(a, bb)
                if L < 0.05:
                    continue
                nx, ny = (bb[1] - a[1]) / L, -(bb[0] - a[0]) / L
                if nx * vx + ny * vy <= 1e-6:
                    continue
                quad = [P(a[0], a[1], q['z0']), P(bb[0], bb[1], q['z0']), P(bb[0], bb[1], q['z1']), P(a[0], a[1], q['z1'])]
                poly = Polygon(quad)
                if poly.area < 1e-4 or not poly.intersects(view_box):
                    continue
                face = next((f for f in by_part.get(k_part, []) if f['edge'] == i), None) if is_p else None
                if is_p and face is not None:
                    if face['blank']:
                        svg = [f'<polygon points="{pts_s(quad)}" fill="{BLANK}" stroke="#888" stroke-width=".1"/>']
                    else:
                        g0 = face.get('ground', 0.0)
                        svg = []
                        for c in face['cells']:
                            z0, z1 = g0 + storey_bottom(c['storey']), g0 + H_of(c['storey'])
                            pa = (a[0] + (bb[0] - a[0]) * c['t0'], a[1] + (bb[1] - a[1]) * c['t0'])
                            pb = (a[0] + (bb[0] - a[0]) * c['t1'], a[1] + (bb[1] - a[1]) * c['t1'])
                            cq = [P(pa[0], pa[1], z0), P(pb[0], pb[1], z0), P(pb[0], pb[1], z1), P(pa[0], pa[1], z1)]
                            svg.append(f'<polygon points="{pts_s(cq)}" fill="{LORIKEET[band(c[key])]}" stroke="#fff" stroke-width=".07" stroke-linejoin="round"/>')
                        svg.append(f'<polygon points="{pts_s(quad)}" fill="none" stroke="{ink}" stroke-width=".22"/>')
                    units.append(dict(poly=poly, plane=('wall', a, bb), bid=b['id'], kind=kind, svg=svg, fill=None, edge=None))
                else:
                    col = shade(base_col, 0.8 + 0.2 * max(0.0, nx * light[0] + ny * light[1]))
                    edge_ = '#c0161c' if kind == 'site' else ink if is_p else '#8a8a8a'
                    sw = '.22' if kind == 'site' or is_p else '.1'
                    units.append(dict(poly=poly, plane=('wall', a, bb), bid=b['id'], kind=kind,
                                      svg=[f'<polygon points="{pts_s(quad)}" fill="{col}" stroke="{edge_}" stroke-width="{sw}"/>'],
                                      fill=f'<polygon points="{pts_s(quad)}" fill="{col}"/>',
                                      edge=f'<polygon points="{pts_s(quad)}" fill="none" stroke="#6f6f6f" stroke-width=".1" stroke-linejoin="round"/>'))
            roof = [P(x, y, q['z1']) for x, y in ring]
            poly = Polygon(roof)
            if not poly.is_valid:
                poly = poly.buffer(0)
            if poly.area < 1e-4 or not poly.intersects(view_box):
                continue
            if kind == 'site':
                rf, re_, rw = C['site'], '#c0161c', '.22'
            elif is_p:
                rf, re_, rw = shade(base_col, 1.04), ink, '.22'
            else:
                rf, re_, rw = shade(base_col, 1.04), '#8a8a8a', '.1'
            units.append(dict(poly=poly, plane=('roof', q['z1']), bid=b['id'], kind=kind,
                              svg=[f'<polygon points="{pts_s(roof)}" fill="{rf}" stroke="{re_}" stroke-width="{rw}"/>'],
                              fill=f'<polygon points="{pts_s(roof)}" fill="{shade(base_col, 1.04)}"/>',
                              edge=f'<polygon points="{pts_s(roof)}" fill="none" stroke="#6f6f6f" stroke-width=".1" stroke-linejoin="round"/>'))

    def depth(u_, pt):                                         # how far the piece lies at a point of the page
        uu, vv = pt
        if u_['plane'][0] == 'roof':
            z = u_['plane'][1]
            t = (-vv - z * cphi) / sphi
        else:
            a, bb = u_['plane'][1], u_['plane'][2]
            den = (bb[0] - a[0]) * rx + (bb[1] - a[1]) * ry
            sx = 0.5 if abs(den) < 1e-9 else min(1.0, max(0.0, (uu - (a[0] * rx + a[1] * ry)) / den))
            px, py = a[0] + (bb[0] - a[0]) * sx, a[1] + (bb[1] - a[1]) * sx
            t = px * dx + py * dy
            z = (-vv - t * sphi) / cphi
        return t * cphi - z * sphi

    n_ = len(units)
    polys = [u_['poly'] for u_ in units]
    tree = shapely.STRtree(polys)
    ia, ib = tree.query(polys, predicate='intersects')
    keep = ia < ib
    ia, ib = ia[keep], ib[keep]
    pa_ = shapely.intersection(np.array(polys, dtype=object)[ia], np.array(polys, dtype=object)[ib]) if len(ia) else []
    after = [[] for _ in range(n_)]                            # i -> the pieces drawn after it (nearer where they overlap)
    indeg = [0] * n_
    in_front_of_read = set()                                   # buildings that stand before a building read
    for i, j, g in zip(ia, ib, pa_):
        if g is None or g.is_empty or shapely.area(g) < 0.02:
            continue
        pt = shapely.point_on_surface(g)
        di, dj = depth(units[i], (pt.x, pt.y)), depth(units[j], (pt.x, pt.y))
        if abs(di - dj) < 1e-6:
            continue
        far, near = (i, j) if di > dj else (j, i)
        after[far].append(near)
        indeg[near] += 1
        if units[far]['bid'] in painted and units[near]['bid'] not in painted:
            in_front_of_read.add(units[near]['bid'])
    import heapq
    mean = [sum(depth(u_, (c[0], c[1])) for c in list(u_['poly'].exterior.coords)[:4]) / 4 if u_['poly'].geom_type == 'Polygon' else 0 for u_ in units]
    heap = [(-mean[i], i) for i in range(n_) if indeg[i] == 0]
    heapq.heapify(heap)
    done = [False] * n_
    order = []
    while len(order) < n_:
        if not heap:                                           # a cycle: the farthest left goes next
            i = max((k for k in range(n_) if not done[k]), key=lambda k: mean[k])
            heapq.heappush(heap, (-mean[i], i))
        _, i = heapq.heappop(heap)
        if done[i]:
            continue
        done[i] = True
        order.append(i)
        for j in after[i]:
            indeg[j] -= 1
            if indeg[j] <= 0 and not done[j]:
                heapq.heappush(heap, (-mean[j], j))
    # see-through: a building that stands before one read (any, with several read; with one, glass as before), and the
    # other new buildings where one is read alone; each drawn as one shade, where its last piece falls if it stands
    # before one read, else where its first does
    ghost = {}
    for u_ in units:
        bid = u_['bid']
        if bid in painted:
            continue
        if bid in in_front_of_read:
            ghost[bid] = '.2' if many else '.14'
        elif u_['kind'] == 'new' and not many:
            ghost[bid] = '.55'
    pos = {}
    for k, i in enumerate(order):
        bid = units[i]['bid']
        if bid in ghost:
            pos.setdefault(bid, [k, k])[1] = k
    emit_at = {bid: (pos[bid][1] if bid in in_front_of_read else pos[bid][0]) for bid in pos}
    o = []
    for k, i in enumerate(order):
        u_ = units[i]
        bid = u_['bid']
        if bid in ghost:
            if emit_at[bid] == k:
                mine = [units[j] for j in order if units[j]['bid'] == bid]
                o.append(f'<g opacity="{ghost[bid]}">' + ''.join(m['fill'] for m in mine if m['fill']) + '</g>' + ''.join(m['edge'] for m in mine if m['edge']))
            continue
        o += u_['svg']
    arm_ = (x1 - x0) * 0.035                                    # the compass, bottom left, as the view runs
    o.append(compass_svg(lambda gx, gy: (gx * rx + gy * ry, -(gx * dx + gy * dy) * sphi), x0 + arm_ * 2.3, y1 - arm_ * 2.3, arm_))
    if labels:                                                 # each building read named small, on the roof the view shows of it
        fs = (x1 - x0) / 48                                    # larger, as the plans' (the mark-up of 7 December)
        rank = {i: k for k, i in enumerate(order)}
        for b, parts in blds:
            if b['id'] not in painted and b['kind'] not in ('new', 'site'):
                continue
            if b['kind'] == 'site':                                # ours goes unnamed: its red edge says it (the mark-up of 7 December)
                continue
            word = OURS_WORD if b['kind'] == 'site' else b['id'].split('-', 1)[1]
            roofs = [i for i in range(n_) if units[i]['bid'] == b['id'] and units[i]['plane'][0] == 'roof']
            if not roofs:
                continue
            top = max(roofs, key=lambda i: units[i]['plane'][1])
            cover = [units[j]['poly'] for j in order[rank[top] + 1:] if units[j]['bid'] not in ghost]
            seen = units[top]['poly'].difference(shapely.union_all(cover)) if cover else units[top]['poly']
            seen = seen.intersection(view_box.buffer(-fs * 2))
            if seen.is_empty or seen.area < fs * fs:
                continue
            piece = max(getattr(seen, 'geoms', [seen]), key=lambda g: g.area)
            c = polylabel(piece, 0.1) if piece.geom_type == "Polygon" else piece.representative_point()
            if word == OURS_WORD:
                w_ = fs * (0.58 * len(word) + 0.8)                     # the pill as long as the name it holds
                o.append(f'<rect x="{c.x - w_ / 2:.2f}" y="{c.y - fs * 0.75:.2f}" width="{w_:.2f}" height="{fs * 1.5:.2f}" rx="{fs * 0.75:.2f}" fill="#fff" stroke="#c0161c" stroke-width="{fs * 0.1:.2f}"/>'
                         f'<text x="{c.x:.2f}" y="{c.y + fs * 0.36:.2f}" font-size="{fs:.2f}" font-weight="700" text-anchor="middle" fill="#c0161c">{H.escape(word)}</text>')
            else:
                o.append(key_badge(c.x, c.y, word, fs * 0.8, fs, fs * 0.36)[0])   # a pill for an amalgamated site's letters
    return f'<svg viewBox="{x0:.1f} {y0:.1f} {x1 - x0:.1f} {y1 - y0:.1f}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;overflow:hidden">' + ''.join(o) + '</svg>'

def in_view(poly_svg, x0, x1, y0, y1):
    """Whether a drawn polygon's points reach into the view at all, so what lies wholly outside it is left out."""
    found = re.findall(r'points="([^"]*)"', poly_svg)        # every polygon in it, a group's too
    if not found:
        return True
    pts = [tuple(map(float, q.split(','))) for m in found for q in m.split()]
    return not (max(u for u, _ in pts) < x0 or min(u for u, _ in pts) > x1 or max(v for _, v in pts) < y0 or min(v for _, v in pts) > y1)


def shade(hex_, k):
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    f = lambda v: max(0, min(255, round(v * k)))
    return f'#{f(r):02x}{f(g):02x}{f(b):02x}'


# ---- the figures --------------------------------------------------------------------------------------------------
def stats(faces, key):
    """Over the walls that can hold a window: the share of facade area in each band, the mean hours, the share with two
    hours or more; and the same for each way the faces look."""
    rows = {}
    tot = dict(area=0.0, hours=0.0, two=0.0, bands=[0.0] * 7)
    for f in faces:
        if f['blank']:
            continue
        w = f['length'] / max(1, round(f['length'] / CELL_M))
        r = rows.setdefault(f['compass'], dict(area=0.0, hours=0.0, two=0.0, street=set()))
        if f['street']:
            r['street'].add(f['street'])
        for c in f['cells']:
            a = w * (H_of(c['storey']) - storey_bottom(c['storey']))
            for t in (tot, r):
                t['area'] += a
                t['hours'] += a * c[key]
                t['two'] += a * (c[key] >= 2 - 1e-9)
            tot['bands'][band(c[key])] += a
    return tot, rows


def pct(x):
    return f'{x * 100:.0f}%'


def frame_head_css():
    """A frame's heading, one line of it: the scenario, and under it its name and what the sheet shows."""
    return (f'.hd{{left:{3 * MM:.0f}px;top:{2 * MM:.0f}px;width:{(FRAME_MM[0] - 6) * MM:.0f}px}} .hd h1{{margin:0;font-size:{13 * PT:.1f}px}}'
            f'.hd .tl{{font-size:{7.4 * PT:.1f}px;font-weight:700;margin-top:{.6 * MM:.1f}px}}')


def base_word():
    """The baseline as the sheets name it: a scenario of the file, or today where it is a scene of its own."""
    return 'today round us'                                    # not "the baseline" (the mark-up of 7 December)


def sheet(n, last, title, horizon, faces, has_today, today_from, total, show_today=True):
    keys = ['with', 'today'] if has_today else ['with']
    t_with, r_with = stats(faces, 'with')
    t_today, r_today = stats(faces, 'today') if has_today else (None, None)
    t_with_a, r_with_a = stats(faces, 'with_alt') if HAS_ALT else (None, {})
    t_today_a, r_today_a = stats(faces, 'today_alt') if has_today and HAS_ALT else (None, None)
    views = [((-0.7071, -0.7071), 'From the corner of Riley Street and Stanley Lane, south-west'),
             ((0.7071, 0.7071), 'From the opposite corner, north-east')]
    scene = json.load(open(os.path.join(OUT, f'future-scene-{n}.json')))
    axos = ''.join(f'<div class="ax"><div class="cap">{H.escape(cap)}</div><div class="axb">{axo_svg(scene, faces, "with", v, labels=True)}</div></div>' for v, cap in views)
    key = ''.join(f'<span class="kb"><i style="background:{c}"></i>{H.escape(l)}</span>' for c, l in zip(LORIKEET, LABELS)) + f'<span class="kb"><i style="background:{BLANK}"></i>party wall, no window</span>'
    bar = lambda t: '<div class="bar">' + ''.join(f'<i style="background:{LORIKEET[i]};width:{t["bands"][i] / t["area"] * 100:.2f}%"></i>' for i in range(7) if t['area'] and t['bands'][i] > 0) + '</div>'
    line = lambda t: f'{pct(t["two"] / t["area"])} of the facade has two hours or more; on average {t["hours"] / t["area"]:.1f} h'
    # under each unfolded facade, its whole facade's figure, big; no bar and no table: the faces' own figures are under them
    # (the mark-up of 7 December)
    # the scenario's strip and its figure together in one ruled box, so the result is not read for today's (the
    # mark-up of 7 December); today's strip set in by the box's margin, so the faces of the two strips line up
    inner = COL_R[2] - 2 * (BOX_PAD + BOX_RULE)
    boxed = lambda h: f'<div class="wb">{h}</div>'
    big = lambda t: (f'<div class="bg"><b>{pct(t["two"] / t["area"])}</b><span><i>With the scenario</i>of our facade has two hours of sun or more, 9 to 3 on 21 June</span></div>')   # no mean
    order = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    trs = ''
    for d in order:
        if d not in r_with:
            continue
        w = r_with[d]
        st = ', '.join(sorted(w['street']))
        tdy = r_today.get(d) if r_today else None
        tdy_a = r_today_a.get(d) if r_today_a else None
        w_a = r_with_a.get(d)
        alt_td = lambda r_: (f'<td class="r">{pct(r_["two"] / r_["area"]) if r_ and r_["area"] else ""}</td>' if HAS_ALT else '')
        tcells = (f'<td class="r">{tdy["hours"] / tdy["area"]:.1f} h</td><td class="r">{pct(tdy["two"] / tdy["area"])}</td>{alt_td(tdy_a)}'
                  if tdy and tdy['area'] else '<td></td><td></td>' + ('<td></td>' if HAS_ALT else '')) if has_today else ''
        trs += (f'<tr><td>{COMPASS_WORD[d]}{(" · " + H.escape(st)) if st else ""}</td><td class="r">{w["area"]:.0f} m²</td>{tcells}<td class="r"><b>{w["hours"] / w["area"]:.1f} h</b></td>'
                f'<td class="r"><b>{pct(w["two"] / w["area"])}</b></td>{alt_td(w_a)}</tr>')
    alt_th = lambda who: f'<th class="r">{who}2 h+ {ALT_COL}</th>' if HAS_ALT else ''
    th = ((f'<th class="r">today, mean</th><th class="r">today, 2 h+</th>{alt_th("today, ")}' if has_today else '')
          + (f'<th class="r">with it, mean</th><th class="r">with it, 2 h+</th>{alt_th("with it, ")}' if has_today else f'<th class="r">mean</th><th class="r">2 h+</th>{alt_th("")}'))
    table = f'<table><tr><th>Our faces, the way they look</th><th class="r">facade</th>{th}</tr>{trs}</table>'
    # today round us, its figure small; the scenario's big (the mark-up of 7 December)
    small = lambda t: f'<div class="sm">Today round us: <b>{pct(t["two"] / t["area"])}</b> of our facade has two hours of sun or more, 9 to 3 on 21 June</div>'
    if has_today and show_today:
        strips = ('<div class="tw">' + elevation_svg(faces, 'today', inner, f'Unfolded · {base_word()}', total, numbers=True) + small(t_today) + '</div>'
                  + boxed(elevation_svg(faces, 'with', inner, 'Unfolded · with the scenario', total, numbers=True) + big(t_with)))
        lead = (f'With the scenario standing, {pct(t_with["two"] / t_with["area"])} of our facade has two hours of sun or more on 21 June, '
                f'against {pct(t_today["two"] / t_today["area"])} in the baseline, {base_word()}; on average {t_with["hours"] / t_with["area"]:.1f} h against {t_today["hours"] / t_today["area"]:.1f} h.')
    else:                                                             # a scenario that shows no today (scenario 1, the mark-up)
        strips = boxed(elevation_svg(faces, 'with', inner, 'Unfolded · with the scenario' if has_today else 'Unfolded · today round us',
                                     total, numbers=True) + big(t_with))
        lead = f'In the baseline, {pct(t_with["two"] / t_with["area"])} of our facade has two hours of sun or more on 21 June; on average {t_with["hours"] / t_with["area"]:.1f} h.'
    # the headline the other sheets give: the west and east faces alone
    def we(rows):
        a_ = sum(rows[d]['area'] for d in ('W', 'E') if d in rows)
        return (sum(rows[d]['two'] for d in ('W', 'E') if d in rows) / a_) if a_ else None
    we_with, we_today = we(r_with), (we(r_today) if r_today else None)
    if we_with is not None:
        lead += f' Its west and east faces alone: {pct(we_with)} with two hours or more' + (f', against {pct(we_today)} in the baseline.' if we_today is not None else '.')
    # the second reading: the sun counted right up to the wall's plane (or from FACADE_ALT_ANGLE)
    alt_say = 'Counting the sun until it is parallel to the wall (0°)' if ALT_ANGLE == 0 else f'Counting only sun more than {ALT_ANGLE:g}° off the wall'
    if HAS_ALT:
        lead += (f' {alt_say}: {pct(t_with_a["two"] / t_with_a["area"])} of the facade' + (f' against {pct(t_today_a["two"] / t_today_a["area"])}' if has_today else '')
                 + f'; west and east alone {pct(we(r_with_a))}' + (f' against {pct(we(r_today_a))}' if has_today else '') + '.')
    elif MIN_ANGLE == 0:
        lead += ' Read at 0°: the sun counted until it is parallel to the wall.'
    today_note = '' if today_from != 'missing' else '<p><b>Today here is the scenario with its new buildings taken out: the buildings they replace are missing from it, so today is read with more sun than it has.</b></p>'
    css = sf.css() + f'''@page{{size:{PAGE_W}px {PAGE_H}px;margin:0}} *{{box-sizing:border-box}} html,body{{margin:0;background:#fff}}
body{{width:{PAGE_W}px;height:{PAGE_H}px;font-family:{sf.STACK};color:#111;position:relative;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
svg text{{font-family:{sf.STACK}}}
.hd{{position:absolute;left:{10 * MM:.0f}px;top:{9 * MM:.0f}px;width:{400 * MM:.0f}px}}
.kick{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a2ea6}}
h1{{font-size:{17 * PT:.1f}px;line-height:1.1;margin:{1.5 * MM:.0f}px 0 {1 * MM:.0f}px;font-weight:700;letter-spacing:-.01em}}
.hor{{font-size:{7.4 * PT:.1f}px;color:#555}}
.axs{{position:absolute;left:{COL_L[0] * MM:.0f}px;top:{COL_L[1] * MM:.0f}px;width:{COL_L[2] * MM:.0f}px;height:{COL_L[3] * MM:.0f}px;display:flex;flex-direction:column;gap:{4 * MM:.0f}px}}
.ax{{flex:1;display:flex;flex-direction:column;min-height:0}} .axb{{flex:1;min-height:0}}
.cap{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:{1.2 * MM:.0f}px}}
.rt{{position:absolute;left:{COL_R[0] * MM:.0f}px;top:{COL_R[1] * MM:.0f}px;width:{COL_R[2] * MM:.0f}px;font-size:{7.2 * PT:.1f}px;line-height:1.4}}
.lead{{font-size:{8.2 * PT:.1f}px;line-height:1.4;margin:0 0 {3 * MM:.0f}px}}
.key{{display:flex;flex-wrap:wrap;gap:{1.2 * MM:.0f}px {3.2 * MM:.0f}px;font-size:{6.4 * PT:.1f}px;margin:0 0 {4 * MM:.0f}px}}
.kb{{display:inline-flex;align-items:center;gap:{1.2 * MM:.0f}px}} .kb i{{display:inline-block;width:{6 * MM:.0f}px;height:{3.6 * MM:.0f}px}}
.elv{{margin:0 0 {1 * MM:.0f}px}}
.sl{{font-size:{6.4 * PT:.1f}px;margin:0 0 {4 * MM:.0f}px;color:#333}}
.wb{{border:{BOX_RULE * MM:.1f}px solid #111;border-radius:{1.5 * MM:.0f}px;padding:{3 * MM:.0f}px {BOX_PAD * MM:.0f}px {3 * MM:.0f}px;margin:{1 * MM:.0f}px 0 {4 * MM:.0f}px}}
.tw{{padding:0 {(BOX_PAD + BOX_RULE) * MM:.0f}px}}
.bg{{display:flex;align-items:center;gap:{4 * MM:.0f}px;margin:{1.5 * MM:.0f}px 0 0}}
.bg b{{font-size:{40 * PT:.1f}px;line-height:1;font-weight:700;letter-spacing:-.02em;white-space:nowrap}}
.bg span{{font-size:{7.2 * PT:.1f}px;line-height:1.3}} .bg span i{{display:block;font-style:normal;font-weight:700;font-size:{6.4 * PT:.1f}px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:{0.8 * MM:.0f}px}}
.sm{{font-size:{7.2 * PT:.1f}px;margin:{1 * MM:.0f}px 0 {6 * MM:.0f}px;color:#666}} .sm b{{font-weight:600;color:#444}}
.bar{{display:flex;height:{2.2 * MM:.0f}px;margin:0 0 {1 * MM:.0f}px}} .bar i{{display:block;height:100%}}
table{{border-collapse:collapse;width:100%;font-size:{6.2 * PT:.1f}px;font-variant-numeric:tabular-nums}}
th{{text-align:left;font-weight:600;border-bottom:{0.3 * MM:.1f}px solid #111;padding:{0.8 * MM:.1f}px {0.5 * MM:.1f}px;vertical-align:bottom}}
td{{border-bottom:{0.15 * MM:.1f}px solid #ccc;padding:{0.7 * MM:.1f}px {0.5 * MM:.1f}px}} td.r,th.r{{text-align:right}}
.ass{{font-size:{5.9 * PT:.1f}px;line-height:1.4;color:#444;margin-top:{3 * MM:.0f}px}} .ass p{{margin:0 0 {1.2 * MM:.0f}px}}'''
    head = (f'<div class="hd"><div class="kick">Future context · sun on our facades, 21 June</div>'
            f'<h1>Scenario {n} of {last}</h1><div class="hor"><b style="color:#111">{H.escape(title)}.</b> {H.escape(horizon)}</div></div>')
    if FRAME_MM:                                                      # in a frame: a line of heading
        css += frame_head_css()
        head = f'<div class="hd"><h1>Scenario {n} of {last}</h1><div class="tl">{H.escape(title)} · sun on our facades, 21 June</div></div>'
    ass = ('<div class="ass"><p><b>How it is read.</b> As the yield study reads a scheme\'s facades: each face of our building cut into cells about '
           f'{CELL_M:g} m wide and a storey high, each read at its middle {SILL_M:g} m over its floor, at the middle of every {STEP_WORD} from 9 am to 3 pm '
           f'on 21 June (AEST){" (the yield study reads it every quarter hour; timed to the minute here)" if STEP_MIN < 15 else ""}; {ANGLE_SAY}{"" if MIN_ANGLE == 5 else " (the yield study counts it from 5°)"}; the hours are counted whether or not they run together, and the colours are the yield study\'s '
           'seven bands. A face turned from the sun is in its own shade; a wall on our boundary with 66-68 Riley St is a party wall and holds no window. '
           'The massing is the scenario\'s; the buildings round it as they stand, their heights off Google\'s 3D tiles; a building in front of ours is drawn '
           'as glass so our faces read through it. Storeys at 4.5 m on the ground floor and 3.2 m above. Indicative: a test of the massing, not a solar '
           f'access report.</p>{today_note}</div>')
    # no running text and no table: the unfolded facades, their figures and the whole facade's, big (the mark-up of 7 December)
    body = (f'{head}<div class="axs">{axos}</div><div class="rt"><div class="key">{key}</div>{strips}</div>')
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>{body}</body></html>'


# ---- each scene ---------------------------------------------------------------------------------------------------
if __name__ == '__main__':                                     # run as a script; imported, it only lends its functions
    paths = sorted(glob.glob(os.path.join(OUT, 'future-scene-*.json')), key=lambda p: int(re.findall(r'(\d+)\.json$', p)[0]))
    scenes = {int(re.findall(r'(\d+)\.json$', p)[0]): json.load(open(p)) for p in paths}
    today_no = next((k for k, s in scenes.items() if not any(b['kind'] == 'new' for b in s['buildings'])), None)
    scen_file = sys.argv[sys.argv.index('--scenarios') + 1] if '--scenarios' in sys.argv else None
    meta, shows_today = {}, {}
    if scen_file and os.path.exists(scen_file):
        for i, s in enumerate(json.load(open(scen_file))['scenarios'], 1):
            meta[i] = (s['title'], s.get('horizon', ''))
            shows_today[i] = s.get('facadeToday', True)               # false: its facade sheet shows no today round us
    written = []
    today_scene = scenes[today_no] if today_no is not None else None
    for no, scene in scenes.items():
        if ONLY is not None and str(no) != str(ONLY):
            continue
        site = next((b for b in scene['buildings'] if b['kind'] == 'site'), None)
        if not site:
            continue
        has_today = no != today_no
        today_from = 'scene' if today_scene is not None else 'missing'
        kept = os.path.join(OUT, f'future-facade-{no}.json')
        if REDRAW and os.path.exists(kept):
            faces = json.load(open(kept))['faces']
        else:
            faces = None
        if faces is None:
            faces = our_faces(site)
            suns = sun_vectors(scene)
            occ_with = meshes_of(scene)
            read_hours(faces, occ_with, suns, 'with')
            if HAS_ALT:
                read_hours_at(faces, occ_with, suns, 'with_alt', ALT_ANGLE)        # the second reading, 0° unless set
            read_hourly(faces, occ_with, whole_hour_suns(scene), 'hourly')        # for the view from the sun
        kept_today = REDRAW and any('today' in c for f in faces for c in f['cells'])
        if REDRAW and has_today and not kept_today and os.path.exists(kept):
            has_today = False                                                     # the baseline as the reading kept it
        if has_today and not kept_today:
            # the baseline's buildings round us with our building as this scenario draws it: a scenario may build ours to
            # another height, and the baseline's own would stand in its place
            occ_today = (meshes_of(today_scene, lambda b: b['kind'] != 'site', extra=[site]) if today_scene is not None
                         else meshes_of(scene, lambda b: b['kind'] != 'new'))
            read_hours(faces, occ_today, suns, 'today')
            if HAS_ALT:
                read_hours_at(faces, occ_today, suns, 'today_alt', ALT_ANGLE)
        total = unfold(faces)
        title, horizon = meta.get(no, (f'Scenario {no}', ''))
        json.dump(dict(scene=no, today_scene=today_no, cell_m=CELL_M, sill_m=SILL_M, step_min=STEP_MIN, min_angle=MIN_ANGLE, alt_angle=ALT_ANGLE if HAS_ALT else None, bands=dict(colours=LORIKEET, labels=LABELS),
                       faces=faces), open(os.path.join(OUT, f'future-facade-{no}.json'), 'w'))
        open(os.path.join(OUT, f'future-facade-{no}.html'), 'w').write(sheet(no, len(meta) or len(scenes), title, horizon, faces, has_today, today_from, total, shows_today.get(no, True)))
        t_w, _ = stats(faces, 'with')
        t_wa, _ = stats(faces, 'with_alt') if HAS_ALT else (None, None)
        msg = (f'future-facade-{no}: {pct(t_w["two"] / t_w["area"])} of our facade with 2 h+ at {MIN_ANGLE:g}°' + (f' ({pct(t_wa["two"] / t_wa["area"])} {ALT_COL})' if HAS_ALT else '')
               + f', mean {t_w["hours"] / t_w["area"]:.1f} h')
        if has_today:
            t_t, _ = stats(faces, 'today')
            msg += f' (today {pct(t_t["two"] / t_t["area"])}, {t_t["hours"] / t_t["area"]:.1f} h)'
        written.append(msg)
    print('; '.join(written))
