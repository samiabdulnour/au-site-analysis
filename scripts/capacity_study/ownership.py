"""Draw who owns a city block: an A3 landscape sheet, the block's holdings over the NSW cadastre, each filled by the
number of its owners, that number in a badge on it, the titles one owner holds together outlined in black, the key
sites in orange and the subject site hatched; a panel on the right with the legend, the figures and the lists.

    python3 -I scripts/capacity_study/ownership.py <ownership.json> <out-dir> [--refetch]

The ownership file is the author's (see examples/capacity_study/*.ownership.json): each holding names the properties
it is made of by their address as the cadastre's property register writes it, without the suburb
("85-91 WILLIAM STREET"), and gives its number of owners (null where it is not recorded). The cadastre's lots and
properties and the road network's named segments are fetched once into <out-dir>/data and read from there after.
Writes <out-dir>/ownership.html; scripts/ownership.ts prints it to ownership.png (300 dpi) and ownership.pdf (A3).
Standard library only, like render.py beside it; shapely, where it is installed, draws the area of interest and the
amalgamations round the holdings they name (their convex hull without it).

Over the owners, the file may mark what can develop: `interest` names the holdings of the area of interest, drawn in a
red dashed line, the rest of the map paler; a holding's `tick` marks it capable of development through the HDA
pathway, its `cross` (true, or a note such as "Consented DA") marks it not a redevelopment site; `amalgamations` lists
the holdings that could develop together, each group in a red dashed loop.
"""
import html as H, json, math, os, sys, urllib.parse, urllib.request
try:
    from shapely.geometry import Polygon as _Poly
    from shapely.ops import unary_union as _union
except ImportError:  # the standard library alone: a group's outline is its convex hull
    _Poly = None

CONFIG, OUT = sys.argv[1], sys.argv[2]
REFETCH = '--refetch' in sys.argv
cfg = json.load(open(CONFIG))
os.makedirs(f'{OUT}/data', exist_ok=True)

PORTAL = 'https://portal.spatial.nsw.gov.au/server/rest/services'
LAYERS = {
    'props': f'{PORTAL}/NSW_Land_Parcel_Property_Theme/FeatureServer/12',
    'lots': f'{PORTAL}/NSW_Land_Parcel_Property_Theme/FeatureServer/8',
    'roads': f'{PORTAL}/NSW_Transport_Theme/FeatureServer/5',
}
FONT = "Arial, 'Liberation Sans', Helvetica, sans-serif"

# ---- the ground: local metres east (x) and south (y) of the anchor, so the sheet's y runs down the page
LON0, LAT0 = cfg['anchor']
phi = math.radians(LAT0)
M_LAT = 111132.954 - 559.822 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
M_LON = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi) + 0.118 * math.cos(5 * phi)
REACH = 260  # metres round the anchor fetched


def to_xy(p):
    return ((p[0] - LON0) * M_LON, -(p[1] - LAT0) * M_LAT)


def fetch(name):
    path = f'{OUT}/data/{name}.json'
    if os.path.exists(path) and not REFETCH:
        return json.load(open(path))
    dlon, dlat = REACH / M_LON, REACH / M_LAT
    feats, offset = [], 0
    while True:
        q = {'geometry': f'{LON0 - dlon},{LAT0 - dlat},{LON0 + dlon},{LAT0 + dlat}', 'geometryType': 'esriGeometryEnvelope',
             'inSR': 4326, 'spatialRel': 'esriSpatialRelIntersects', 'outFields': '*', 'outSR': 4326, 'f': 'geojson',
             'resultOffset': offset, 'resultRecordCount': 2000}
        d = json.load(urllib.request.urlopen(f'{LAYERS[name]}/query?{urllib.parse.urlencode(q)}', timeout=180))
        feats += d['features']
        if not d.get('exceededTransferLimit') or not d['features']:
            break
        offset += len(d['features'])
    fc = {'type': 'FeatureCollection', 'features': feats}
    json.dump(fc, open(path, 'w'))
    print(f'fetched {name}: {len(feats)}', file=sys.stderr)
    return fc


def rings_of(g):
    if not g:
        return []
    if g['type'] == 'Polygon':
        return [[to_xy(p) for p in r] for r in g['coordinates']]
    if g['type'] == 'MultiPolygon':
        return [[to_xy(p) for p in r] for poly in g['coordinates'] for r in poly]
    return []


def lines_of(g):
    if not g:
        return []
    if g['type'] == 'LineString':
        return [[to_xy(p) for p in g['coordinates']]]
    if g['type'] == 'MultiLineString':
        return [[to_xy(p) for p in l] for l in g['coordinates']]
    return []


def area(r):
    return abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2


def centroid(r):
    a = sx = sy = 0
    for i in range(len(r)):
        x0, y0 = r[i - 1]; x1, y1 = r[i]
        c = x0 * y1 - x1 * y0
        a += c; sx += (x0 + x1) * c; sy += (y0 + y1) * c
    return (sx / (3 * a), sy / (3 * a)) if a else r[0]


def inside(p, r):
    x, y = p; c = False
    for i in range(len(r)):
        (x0, y0), (x1, y1) = r[i - 1], r[i]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            c = not c
    return c


def seg_dist(p, a, b):
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def label_point(rings):
    """The point deepest inside the largest ring (a coarse-to-fine search for the pole of inaccessibility)."""
    r = max(rings, key=area)
    xs, ys = [p[0] for p in r], [p[1] for p in r]
    best, bd = centroid(r), -1
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    step = max(x1 - x0, y1 - y0) / 24
    for _ in range(4):
        x = x0
        while x <= x1:
            y = y0
            while y <= y1:
                if inside((x, y), r):
                    d = min(seg_dist((x, y), r[i - 1], r[i]) for i in range(len(r)))
                    if d > bd:
                        bd, best = d, (x, y)
                y += step
            x += step
        x0, x1, y0, y1 = best[0] - 2 * step, best[0] + 2 * step, best[1] - 2 * step, best[1] + 2 * step
        step /= 4
    return best, bd


# ---- the data
props_fc, lots_fc, roads_fc = fetch('props'), fetch('lots'), fetch('roads')
suburb = cfg['suburb']
by_shape = {}
for f in props_fc['features']:
    by_shape.setdefault(f['properties']['shapeuuid'], []).append(f)
by_address = {}
for fs in by_shape.values():
    for f in fs:
        by_address.setdefault(f['properties']['address'], fs[0])

holdings = []
used = set()
for h in cfg['holdings']:
    parts = []
    for a in h['addresses']:
        f = by_address.get(f'{a} {suburb}')
        if not f:
            sys.exit(f'not in the property register: {a} {suburb}')
        parts.append(rings_of(f['geometry']))
        used.add(f['properties']['shapeuuid'])
    holdings.append({**h, 'parts': parts, 'rings': [r for p in parts for r in p]})

lots = [r for f in lots_fc['features'] for r in rings_of(f['geometry'])[:1]]

# ---- the sheet: A3 landscape in millimetres, the map on the left at the stated scale, the panel on the right
PW, PH = 420, 297
MX0, MY0, MX1, MY1 = 0, 0, 286, 297  # the map's frame, bled to three edges
SCALE = cfg.get('scale', 800)
MM = 1000 / SCALE  # sheet mm a ground metre
allp = [p for h in holdings for r in h['rings'] for p in r]
bx0, bx1 = min(p[0] for p in allp), max(p[0] for p in allp)
by0, by1 = min(p[1] for p in allp), max(p[1] for p in allp)
cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2
if (bx1 - bx0) * MM > (MX1 - MX0) - 30 or (by1 - by0) * MM > (MY1 - MY0) - 24:
    print(f'warning: the block ({bx1 - bx0:.0f} x {by1 - by0:.0f} m) is tight at 1:{SCALE}', file=sys.stderr)
OX, OY = (MX0 + MX1) / 2 - cx * MM + cfg.get('nudge', [0, 0])[0], (MY0 + MY1) / 2 - cy * MM + cfg.get('nudge', [0, 0])[1]


def sx(x):
    return OX + x * MM


def sy(y):
    return OY + y * MM


def pts(r):
    return ' '.join(f'{sx(x):.2f},{sy(y):.2f}' for x, y in r)


def path(rings):
    return ' '.join('M' + ' L'.join(f'{sx(x):.2f},{sy(y):.2f}' for x, y in r) + ' Z' for r in rings)


# the owners' scale: few owners cool and quiet, many warm and loud
BINS = [(1, 1, '#9FD3B4', '1 owner'), (2, 5, '#F7D272', '2–5 owners'), (6, 10, '#F29B52', '6–10 owners'), (11, 10**6, '#D8473F', '11 or more owners')]
BADGE_R, BADGE_FS = 2.05, 2.6  # every badge one size, its number one size
INK, MUTED, SITE, KEY, ROAD, GROUND = '#1E1E1E', '#6F6F6F', '#8B1E3F', '#E3A21A', '#FFFFFF', '#E9E7E2'


def fill_of(n):
    return next(c for lo, hi, c, _ in BINS if lo <= n <= hi)


def short(a):
    return a.partition(' ')[0].replace('-', '–')


svg = []
add = svg.append
add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PW} {PH}" font-family="{FONT}">')
add('<defs>'
    f'<clipPath id="map"><rect x="{MX0}" y="{MY0}" width="{MX1 - MX0}" height="{MY1 - MY0}"/></clipPath>'
    f'<pattern id="hatch-site" width="1.6" height="1.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    f'<rect width="1.6" height="1.6" fill="#FFFFFF"/><line x1="0" y1="0" x2="0" y2="1.6" stroke="{SITE}" stroke-width="0.45"/></pattern>'
    f'<pattern id="hatch-none" width="1.4" height="1.4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">'
    f'<rect width="1.4" height="1.4" fill="#F6F6F4"/><line x1="0" y1="0" x2="0" y2="1.4" stroke="#B9B9B5" stroke-width="0.25"/></pattern>'
    '</defs>')
add(f'<rect width="{PW}" height="{PH}" fill="#FFFFFF"/>')

# -- the map
add('<g clip-path="url(#map)">')
add(f'<rect x="{MX0}" y="{MY0}" width="{MX1 - MX0}" height="{MY1 - MY0}" fill="{ROAD}"/>')
# the blocks round about: every lot, quiet
add(f'<g fill="{GROUND}" stroke="#FFFFFF" stroke-width="0.25" stroke-linejoin="round">')
for r in lots:
    add(f'<polygon points="{pts(r)}"/>')
for u, fs in by_shape.items():
    if u in used:
        continue
    for r in rings_of(fs[0]['geometry'])[:1]:
        add(f'<polygon points="{pts(r)}"/>')
add('</g>')

# the holdings, filled by their owners
for h in holdings:
    if h.get('site'):
        fill = 'url(#hatch-site)'
    elif h.get('owners') is None:
        fill = 'url(#hatch-none)'
    else:
        fill = fill_of(h['owners'])
    h['fill'] = fill
    add(f'<path d="{path(h["rings"])}" fill="{fill}"/>')

# several properties in one holding: a heavy black line round the lot of them, not between them (drawn wide, the
# fills laid back over its inner half and over the edges inside)
groups = [h for h in holdings if len(h['addresses']) > 1]
add(f'<g fill="none" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round">' + ''.join(f'<path d="{path(h["rings"])}"/>' for h in groups) + '</g>')
for h in groups:
    add(f'<path d="{path(h["rings"])}" fill="{h["fill"]}"/>')

# the lots inside a holding: faint dotted lines, so they never read as a holding's edge
holding_rings = [r for h in holdings for r in h['rings']]
add(f'<g fill="none" stroke="{INK}" stroke-opacity="0.35" stroke-width="0.16" stroke-dasharray="0.35 0.55">')
for r in lots:
    c = centroid(r)
    if any(inside(c, hr) for hr in holding_rings):
        add(f'<polygon points="{pts(r)}"/>')
for h in groups:
    for part in h['parts']:
        add(f'<path d="{path(part)}"/>')
add('</g>')

# every other holding's edge, a fine dark line
add(f'<g fill="none" stroke="#2E2E2E" stroke-width="0.32" stroke-linejoin="round">' + ''.join(f'<path d="{path(h["rings"])}"/>' for h in holdings if h not in groups) + '</g>')

# key sites and the subject site: a line just inside their edge
for i, h in enumerate(holdings):
    if h.get('key') or h.get('site'):
        colour, w = (SITE, 2.0) if h.get('site') else (KEY, 1.8)
        add(f'<clipPath id="in{i}"><path d="{path(h["rings"])}"/></clipPath>')
        add(f'<path d="{path(h["rings"])}" fill="none" stroke="{colour}" stroke-width="{w}" stroke-linejoin="round" clip-path="url(#in{i})"/>')

# the streets' names, along them
road_lines = {}
for f in roads_fc['features']:
    p = f['properties']
    name = f"{p.get('roadnamebase') or ''} {p.get('roadnametype') or ''}".strip()
    for l in lines_of(f['geometry']):
        road_lines.setdefault(name, []).append(l)
for s in cfg.get('streets', []):
    best = None
    for l in road_lines.get(s['name'], []):
        for i in range(1, len(l)):
            d = seg_dist(s['near'], l[i - 1], l[i])
            if best is None or d < best[0]:
                best = (d, l[i - 1], l[i])
    if not best:
        print(f'warning: no road named {s["name"]}', file=sys.stderr)
        continue
    _, a, b = best
    ax, ay, bx_, by_ = *a, *b
    dx, dy = bx_ - ax, by_ - ay
    t = max(0, min(1, ((s['near'][0] - ax) * dx + (s['near'][1] - ay) * dy) / (dx * dx + dy * dy or 1)))
    px, py = ax + t * dx, ay + t * dy
    ang = math.degrees(math.atan2(dy, dx))
    if ang > 90: ang -= 180
    if ang < -90: ang += 180
    if 'angle' in s: ang = s['angle']
    size = s.get('size', 2.6)
    add(f'<text x="{sx(px):.2f}" y="{sy(py):.2f}" transform="rotate({ang:.1f} {sx(px):.2f} {sy(py):.2f})" font-size="{size}" '
        f'letter-spacing="0.55" fill="#8E8E8A" text-anchor="middle" dominant-baseline="central">{H.escape(s["name"])}</text>')

# the badges: the number of owners on each holding, its address under it
for h in holdings:
    # the middle of the site: the centroid of all its land, or the point deepest inside it where that falls outside
    A = sum(area(r) for r in h['rings'])
    lx = sum(area(r) * centroid(r)[0] for r in h['rings']) / A
    ly = sum(area(r) * centroid(r)[1] for r in h['rings']) / A
    if not any(inside((lx, ly), r) for r in h['rings']):
        (lx, ly), _ = label_point(h['rings'])
    if 'at' in h:
        lx, ly = h['at']
    X, Y = sx(lx), sy(ly)
    h['_at'] = (X, Y)
    label = h.get('label') or ' + '.join(short(a) for a in h['addresses'])
    side = h.get('text', 'below')
    if side == 'below' and not h.get('site'):
        Y -= 1.15  # the badge and the address under it, centred together
    if side == 'right':
        X -= (0.7 + 0.56 * 2.15 * len(label)) / 2  # the badge and the address beside it, centred together
    if h.get('site'):
        add(f'<g text-anchor="middle" fill="{SITE}"><rect x="{X - 17}" y="{Y - 6.2}" width="34" height="12.4" rx="1.2" fill="#FFFFFF" stroke="{SITE}" stroke-width="0.5"/>'
            f'<text x="{X:.2f}" y="{Y - 1.2:.2f}" font-size="3.4" font-weight="700" letter-spacing="0.3">SUBJECT SITE</text>'
            f'<text x="{X:.2f}" y="{Y + 3.6:.2f}" font-size="3.0">70–76 Riley St</text></g>')
        continue
    n = h.get('owners')
    r = BADGE_R
    if n is None:
        add(f'<circle cx="{X:.2f}" cy="{Y:.2f}" r="{r:.2f}" fill="#9A9A96"/>'
            f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="{BADGE_FS}" font-weight="700" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">?</text>')
    else:
        add(f'<circle cx="{X:.2f}" cy="{Y:.2f}" r="{r:.2f}" fill="{INK}"/>'
            f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="{BADGE_FS}" font-weight="700" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">{n}</text>')
    if side == 'none':
        continue
    tx, ty, anchor = {'below': (X, Y + r + 2.3, 'middle'), 'above': (X, Y - r - 0.9, 'middle'),
                      'right': (X + r + 0.7, Y + 0.8, 'start'), 'left': (X - r - 0.7, Y + 0.8, 'end')}[side]
    add(f'<text x="{tx:.2f}" y="{ty:.2f}" font-size="2.15" fill="#2A2A2A" text-anchor="{anchor}">{H.escape(label)}</text>')
    h['_side'] = side

# -- what can develop, over the owners: the area of interest (the rest of the map paler) and the crosses in red, the
# amalgamations in blue, the ticks in green
MARK = '#D7261E'
TICK = '#1F8A3B'        # capable of development: green
AMALG = '#2563A8'       # the amalgamations: a blue apart from the area of interest's red


def holding_of(a):
    return next((h for h in holdings if a in h['addresses']), None)


def hull(points):
    pts_ = sorted(set(points))
    if len(pts_) < 3:
        return pts_
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts_:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts_):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def outline(hs, grow, close=0.0):
    """The land of these holdings as rings in ground metres, grown by `grow` (negative to draw it in), the gaps narrower
    than twice `close` between them bridged; their convex hull, grown, without shapely."""
    if _Poly is not None:
        g = _union([_Poly(r).buffer(0) for h in hs for r in h['rings'] if len(r) >= 3])
        if close:
            g = g.buffer(close, join_style=2, mitre_limit=3).buffer(-close, join_style=2, mitre_limit=3)
        g = g.buffer(grow, join_style=2, mitre_limit=3).simplify(0.3)
        return [list(q.exterior.coords) for q in getattr(g, 'geoms', [g]) if not q.is_empty]
    ring = hull([p for h in hs for r in h['rings'] for p in r])
    c_ = (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
    return [[(c_[0] + (x - c_[0]) * (1 + grow / max(1.0, math.dist((x, y), c_))), c_[1] + (y - c_[1]) * (1 + grow / max(1.0, math.dist((x, y), c_)))) for x, y in ring]]


interest = [h for h in (holding_of(a) for a in (cfg.get('interest') or {}).get('addresses', [])) if h]
if interest:
    area_rings = outline(interest, 3.0, close=cfg['interest'].get('bridge', 24.0))  # 3 m out into the streets round it, the streets across it bridged
    fade = (cfg.get('interest') or {}).get('fade', 0.6)
    add(f'<path d="M{MX0},{MY0} H{MX1} V{MY1} H{MX0} Z {path(area_rings)}" fill="#FFFFFF" fill-opacity="{fade}" fill-rule="evenodd"/>')
for grp in cfg.get('amalgamations', []):
    hs = [h for h in (holding_of(a) for a in grp) if h]
    if hs:
        add(f'<path d="{path(outline(hs, -1.6))}" fill="none" stroke="{AMALG}" stroke-width="0.95" stroke-dasharray="2.4 1.4" stroke-linejoin="round"/>')
        # a blue question mark inside the loop, where it is farthest from every badge and its address
        keep_off = [q for h in holdings if '_at' in h for q in (h['_at'], (h['_at'][0], h['_at'][1] + BADGE_R + 2.2))]
        cand = []
        for r in outline(hs, -4.2):
            pts_ = [(sx(x), sy(y)) for x, y in r]
            cand += pts_ + [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(pts_, pts_[1:] + pts_[:1])]
        if cand:
            qx, qy = max(cand, key=lambda c: min((math.dist(c, k) for k in keep_off), default=99))
            add(f'<text x="{qx:.2f}" y="{qy:.2f}" font-size="5.2" font-weight="700" fill="{AMALG}" text-anchor="middle" dominant-baseline="central">?</text>')
if interest:
    add(f'<path d="{path(area_rings)}" fill="none" stroke="{MARK}" stroke-width="0.7" stroke-dasharray="3.2 1.8" stroke-linejoin="round"/>')
for h in holdings:
    if '_at' not in h:
        continue
    X, Y = h['_at']
    if h.get('tick'):                                        # capable of development, beside its badge
        tx, ty = X + BADGE_R + 1.0, Y - BADGE_R - 0.6
        add(f'<path d="M{tx:.2f},{ty + 1.7:.2f} L{tx + 1.5:.2f},{ty + 3.3:.2f} L{tx + 4.4:.2f},{ty - 0.7:.2f}" fill="none" stroke="{TICK}" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>')
    if h.get('cross'):                                       # not a redevelopment site, its note under its address
        cx_, cy_, k = X - BADGE_R - 2.6, Y, 1.5
        add(f'<path d="M{cx_ - k:.2f},{cy_ - k:.2f} L{cx_ + k:.2f},{cy_ + k:.2f} M{cx_ - k:.2f},{cy_ + k:.2f} L{cx_ + k:.2f},{cy_ - k:.2f}" fill="none" stroke="{MARK}" stroke-width="0.8" stroke-linecap="round"/>')
        if isinstance(h['cross'], str):
            ny_ = Y + BADGE_R + (5.0 if h.get('_side', 'below') == 'below' else 2.6)
            add(f'<text x="{X:.2f}" y="{ny_:.2f}" font-size="2.15" font-weight="700" fill="{MARK}" text-anchor="middle">{H.escape(h["cross"])}</text>')
add('</g>')

# -- the panel
PX = 298
known = [h for h in holdings if not h.get('site') and h.get('owners') is not None]
single = [h for h in known if h['owners'] == 1]
multi = sorted([h for h in known if h['owners'] > 1], key=lambda h: -h['owners'])
owners_total = sum(h['owners'] for h in known)
unknown = [h for h in holdings if not h.get('site') and h.get('owners') is None]
add(f'<rect x="{MX1}" y="0" width="{PW - MX1}" height="{PH}" fill="#FFFFFF"/>')
add(f'<line x1="{MX1}" y1="0" x2="{MX1}" y2="{PH}" stroke="#D9D7D2" stroke-width="0.3"/>')
y = 24
add(f'<text x="{PX}" y="{y}" font-size="9.2" font-weight="700" fill="{INK}">{H.escape(cfg["title"])}</text>')
y += 8
add(f'<text x="{PX}" y="{y}" font-size="4.0" fill="{INK}">{H.escape(cfg["subtitle"])}</text>')
y += 5.2
add(f'<text x="{PX}" y="{y}" font-size="3.0" fill="{MUTED}">{H.escape(cfg["bounds"])}</text>')
y += 9

# the figures
figs = [(len(known), 'holdings with', 'owners recorded'), (len(single), 'have a single', 'owner'), (owners_total, 'owners across', 'the block')]
for i, (v, a, b) in enumerate(figs):
    x = PX + i * 38
    add(f'<text x="{x}" y="{y + 9}" font-size="12" font-weight="700" fill="{INK}">{v}</text>'
        f'<text x="{x}" y="{y + 14.5}" font-size="2.7" fill="{MUTED}">{a}</text><text x="{x}" y="{y + 17.9}" font-size="2.7" fill="{MUTED}">{b}</text>')
y += 27
add(f'<line x1="{PX}" y1="{y}" x2="{PW - 10}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
y += 8

# the legend
add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Owners per holding</text>')
y += 4
for lo, hi, c, name in BINS:
    k = sum(1 for h in known if lo <= h['owners'] <= hi)
    add(f'<rect x="{PX}" y="{y}" width="9" height="5.4" fill="{c}"/>'
        f'<text x="{PX + 12}" y="{y + 3.9}" font-size="3.1" fill="{INK}">{name}</text>'
        f'<text x="{PW - 10}" y="{y + 3.9}" font-size="3.1" fill="{MUTED}" text-anchor="end">{k} holding{"s" if k != 1 else ""}</text>')
    y += 7
y += 3
sym = [
    ('badge', 'Number of owners of the holding'),
    ('group', 'Several properties in one holding'),
    *([('key', 'Key site')] if any(h.get('key') for h in holdings) else []),
    ('site', 'Subject site, 70–76 Riley Street'),
    ('none', 'Owners not recorded'),
]
for kind, text in sym:
    cxs, cys = PX + 4.5, y + 2.7
    if kind == 'badge':
        add(f'<circle cx="{cxs}" cy="{cys}" r="{BADGE_R}" fill="{INK}"/><text x="{cxs}" y="{cys + 0.05}" font-size="{BADGE_FS}" font-weight="700" fill="#FFF" text-anchor="middle" dominant-baseline="central">n</text>')
    elif kind == 'group':
        add(f'<rect x="{PX + 0.5}" y="{y + 0.5}" width="8" height="4.4" fill="{BINS[0][2]}" stroke="{INK}" stroke-width="1.0"/>'
            f'<line x1="{PX + 4.5}" y1="{y + 0.5}" x2="{PX + 4.5}" y2="{y + 4.9}" stroke="{INK}" stroke-opacity="0.35" stroke-width="0.16" stroke-dasharray="0.35 0.55"/>')
    elif kind == 'key':
        add(f'<rect x="{PX + 0.45}" y="{y + 0.45}" width="8.1" height="4.5" fill="{BINS[0][2]}" stroke="{KEY}" stroke-width="0.9"/>')
    elif kind == 'site':
        add(f'<rect x="{PX + 0.5}" y="{y + 0.5}" width="8" height="4.4" fill="url(#hatch-site)" stroke="{SITE}" stroke-width="1"/>')
    else:
        add(f'<rect x="{PX}" y="{y}" width="9" height="5.4" fill="url(#hatch-none)"/>'
            f'<circle cx="{cxs}" cy="{cys}" r="{BADGE_R}" fill="#9A9A96"/><text x="{cxs}" y="{cys + 0.05}" font-size="{BADGE_FS}" font-weight="700" fill="#FFF" text-anchor="middle" dominant-baseline="central">?</text>')
    add(f'<text x="{PX + 12}" y="{y + 3.9}" font-size="3.1" fill="{INK}">{H.escape(text)}</text>')
    y += 7
dev = []
if cfg.get('interest'):
    dev.append(('interest', cfg['interest'].get('label') or 'Area of interest'))
if cfg.get('amalgamations'):
    dev.append(('amalg', 'Potential amalgamation'))
if any(h.get('tick') for h in holdings):
    dev.append(('tick', 'Capable of development (HDA)'))
if any(h.get('cross') for h in holdings):
    dev.append(('cross', 'Not a redevelopment site'))
for i, (kind, text) in enumerate(dev):                       # in the symbols' column, under them
    x_, y_ = PX, y + i * 7
    if kind == 'interest':
        add(f'<rect x="{x_ + 0.5}" y="{y_ + 0.6}" width="8" height="4.2" fill="none" stroke="{MARK}" stroke-width="0.6" stroke-dasharray="1.8 1.1"/>')
    elif kind == 'amalg':
        add(f'<rect x="{x_ + 0.5}" y="{y_ + 0.6}" width="8" height="4.2" fill="none" stroke="{AMALG}" stroke-width="0.6" stroke-dasharray="1.8 1.1"/>'
            f'<text x="{x_ + 4.5}" y="{y_ + 2.75}" font-size="2.9" font-weight="700" fill="{AMALG}" text-anchor="middle" dominant-baseline="central">?</text>')
    elif kind == 'tick':
        add(f'<path d="M{x_ + 2.2:.2f},{y_ + 2.9:.2f} L{x_ + 3.8:.2f},{y_ + 4.5:.2f} L{x_ + 6.8:.2f},{y_ + 0.6:.2f}" fill="none" stroke="{TICK}" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>')
    else:
        add(f'<path d="M{x_ + 3:.2f},{y_ + 1.2:.2f} L{x_ + 6:.2f},{y_ + 4.2:.2f} M{x_ + 3:.2f},{y_ + 4.2:.2f} L{x_ + 6:.2f},{y_ + 1.2:.2f}" fill="none" stroke="{MARK}" stroke-width="0.8" stroke-linecap="round"/>')
    add(f'<text x="{x_ + 12}" y="{y_ + 3.9}" font-size="3.1" fill="{INK}">{H.escape(text)}</text>')
y += 7 * len(dev)
y += 2
add(f'<line x1="{PX}" y1="{y}" x2="{PW - 10}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
y += 8


def full(h):
    names = [a.replace(' STREET', ' St').replace(' LANE', ' Ln').title().replace(' St', ' St').replace('-', '–') for a in h['addresses']]
    return ', '.join(names)


if cfg.get('multiOwnerList', True):      # `"multiOwnerList": false` leaves the list out, the badges telling it
    add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Holdings with more than one owner</text>')
    add(f'<text x="{PW - 10}" y="{y}" font-size="2.6" fill="{MUTED}" text-anchor="end">owners</text>')
    y += 6
    for h in multi:
        add(f'<circle cx="{PX + 2}" cy="{y - 1.1}" r="1.6" fill="{fill_of(h["owners"])}"/>'
            f'<text x="{PX + 6}" y="{y}" font-size="3.0" fill="{INK}">{H.escape(full(h))}</text>'
            f'<text x="{PW - 10}" y="{y}" font-size="3.0" font-weight="700" fill="{INK}" text-anchor="end">{h["owners"]}</text>')
        y += 5.2
    add(f'<text x="{PX}" y="{y + 0.6}" font-size="2.7" fill="{MUTED}">{sum(h["owners"] for h in multi)} owners in {len(multi)} holdings; every other holding has one owner.</text>')
    y += 9
add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Several properties in one holding</text>')
add(f'<text x="{PW - 10}" y="{y}" font-size="2.6" fill="{MUTED}" text-anchor="end">owners</text>')
y += 6
for h in groups:
    add(f'<text x="{PX}" y="{y}" font-size="3.0" fill="{INK}">{H.escape(full(h))}</text>'
        f'<text x="{PW - 10}" y="{y}" font-size="3.0" font-weight="700" fill="{INK}" text-anchor="end">{h["owners"]}</text>')
    y += 5.0
y += 3
add(f'<line x1="{PX}" y1="{y}" x2="{PW - 10}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')

# north and the scale, at the foot of the panel
fy = PH - 38
nx, ny = PX + 4, fy + 1
add(f'<g transform="translate({nx} {ny})"><path d="M0,-6 L3,4 L0,2.2 L-3,4 Z" fill="{INK}"/>'
    f'<text x="0" y="9.2" font-size="3.2" font-weight="700" fill="{INK}" text-anchor="middle">N</text></g>')
bar = [0, 10, 20, 50]
x0 = PX + 16
for i in range(len(bar) - 1):
    add(f'<rect x="{x0 + bar[i] * MM:.2f}" y="{fy}" width="{(bar[i + 1] - bar[i]) * MM:.2f}" height="1.6" fill="{INK if i % 2 == 0 else "#FFFFFF"}" stroke="{INK}" stroke-width="0.25"/>')
for v in bar:
    add(f'<text x="{x0 + v * MM:.2f}" y="{fy + 5.4}" font-size="2.6" fill="{INK}" text-anchor="middle">{v}{" m" if v == bar[-1] else ""}</text>')
add(f'<text x="{x0}" y="{fy + 10.4}" font-size="2.6" fill="{MUTED}">1:{SCALE} at A3</text>')

src = [cfg['ownersSource'],
       'Boundaries: NSW Spatial Services cadastre, lots and property register; streets: NSW road segments; read ' + cfg['date'] + '.',
       'A holding is the land held by one owner or one set of co-owners. Dotted lines are the lots inside a holding.']
yy = PH - 20
for s in src:
    words, line = s.split(), ''
    for w in words:
        if len(line + ' ' + w) > 78:
            add(f'<text x="{PX}" y="{yy}" font-size="2.35" fill="{MUTED}">{H.escape(line.strip())}</text>'); yy += 3.2; line = ''
        line += ' ' + w
    add(f'<text x="{PX}" y="{yy}" font-size="2.35" fill="{MUTED}">{H.escape(line.strip())}</text>'); yy += 3.6
add('</svg>')

page = ('<!doctype html><html><head><meta charset="utf-8"><title>' + H.escape(cfg['title']) + '</title><style>'
        '@page{size:420mm 297mm;margin:0}html,body{margin:0;background:#fff}'
        'svg{display:block;width:100vw;height:100vh}@media print{svg{width:420mm;height:297mm}}'
        '</style></head><body>' + '\n'.join(svg) + '</body></html>')
open(f'{OUT}/ownership.html', 'w').write(page)
print(json.dumps({'holdings': len(holdings), 'known': len(known), 'single': len(single), 'owners': owners_total,
                  'multi': [(full(h), h['owners']) for h in multi], 'unknown': [full(h) for h in unknown]}))
