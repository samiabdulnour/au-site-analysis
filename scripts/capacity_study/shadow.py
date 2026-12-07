"""Cast the winter sun over the 3D tiles' surface and draw what it shows: how long each part of a block lies in shadow
on the day asked, how much of that a named group of buildings casts (the William Street buildings), and the shadows
hour by hour.

    python3 scripts/capacity_study/shadow.py <shadow.json> <out-dir>

Reads <out-dir>/surface.f32, green.u8, ground.f32, surface.json, buildings.json and sun.json (scripts/shadow_study.ts
writes them),
the ownership file the shadow file names (its holdings and its anchor), and the cadastre (fetched once into
<out-dir>/data). Writes shadow.html (the hours in shadow, lot by lot), shadow-hours.html (the hourly shadows) and
shadow.json (the figures). Needs numpy, Pillow and shapely.

With `model: footprints` (the default where buildings.json is there) every mapped building is a prism of its outline at
its height off the tiles, a tower in its steps, and the shadows are exact shapes: each prism's outline swept along the
sun's ray, onto the ground and onto every lower roof of another building. With `model: mesh` the test below is run on
the tiles' surface cell by cell.

The test is the sun's own: a cell of the surface is in shadow at a moment when anything of the surface between it
and the sun rises above the ray from it to the sun, by more than SHADOW_EPS_M. It is run three ways: against
everything that stands; against everything but the group's buildings (the group's own lots taken down to the
ground), so that what is in shadow only because of them can be counted; and against the group's buildings alone, so
that the shadow they throw can be drawn whatever else stands in it. What a cell receives is the surface as it is:
a roof, a yard, a street. Walls are not counted (the surface is read from above).
"""
import base64, html as H, io, json, math, os, re, sys, urllib.parse, urllib.request
import numpy as np
from PIL import Image, ImageDraw

CONFIG, OUT = sys.argv[1], sys.argv[2]
cfg = json.load(open(CONFIG))
own = json.load(open(os.path.join(os.path.dirname(CONFIG), cfg['ownership'])))
os.makedirs(f'{OUT}/data', exist_ok=True)
FONT = "Arial, 'Liberation Sans', Helvetica, sans-serif"
SHADOW_EPS_M = 1.0      # how far above the ray to the sun the surface must stand to cast a shadow on a cell
GROUND_EPS_M = 0.5      # the same, on the ground
LOW_M = 2.5             # on the ground, nothing lower than this casts: fences, cars, low walls and kerbs
BUILT_M = 3.0           # how far above the ground the surface must stand, off the trees, to be a building
SITE_COLOUR, INK, MUTED = '#8B1E3F', '#1E1E1E', '#6F6F6F'
CASTER = '#5B3F99'        # the group (William Street): violet, kept apart from the heatmap's reds
CASTER_SHADOW = '#9B86CF'
FOCUS = '#F2A900'
BADGE_R, BADGE_FS = 2.25, 2.0  # every badge one size, its number one size
HOURS_FS = 2.6                # the hours in shadow on each holding, plain black type

meta = json.load(open(f'{OUT}/surface.json'))
sun = json.load(open(f'{OUT}/sun.json'))
R, C, CELL = meta['rows'], meta['cols'], meta['cell']
X0, Y0 = meta['x0'], meta['y0']
fr = meta['frame']
surf = np.fromfile(f'{OUT}/surface.f32', dtype=np.float32).reshape(R, C)
green = np.fromfile(f'{OUT}/green.u8', dtype=np.uint8).reshape(R, C).astype(bool)
dem = np.fromfile(f'{OUT}/ground.f32', dtype=np.float32).reshape(R, C)

# the two datums set one on the other where the ground shows: the commonest difference, which the streets and yards make
d = (surf - dem)[np.isfinite(surf) & np.isfinite(dem)]
hist, edges = np.histogram(d, bins=np.arange(d.min(), d.max() + 0.25, 0.25))
datum = float(edges[hist.argmax()] + 0.125)
ground = np.where(np.isfinite(dem), dem + datum, np.nan)
ground = np.where(np.isfinite(ground), ground, np.nanmedian(ground)).astype(np.float32)
surf = np.where(np.isfinite(surf), surf, ground).astype(np.float32)
ground = np.minimum(ground, surf)
height = surf - ground


def xy(lon, lat):
    """Lon/lat to the surface's frame: metres east and north of its centre."""
    return ((lon - fr['lon0']) * fr['mPerDegE'], (lat - fr['lat0']) * fr['mPerDegN'])


# ---- the cadastre over the surface
PORTAL = 'https://portal.spatial.nsw.gov.au/server/rest/services'
LAYERS = {'props': f'{PORTAL}/NSW_Land_Parcel_Property_Theme/FeatureServer/12',
          'lots': f'{PORTAL}/NSW_Land_Parcel_Property_Theme/FeatureServer/8',
          'roads': f'{PORTAL}/NSW_Transport_Theme/FeatureServer/5'}
W_LON = fr['lon0'] + X0 / fr['mPerDegE']; E_LON = fr['lon0'] + (X0 + C * CELL) / fr['mPerDegE']
S_LAT = fr['lat0'] + Y0 / fr['mPerDegN']; N_LAT = fr['lat0'] + (Y0 + R * CELL) / fr['mPerDegN']


def fetch(name):
    path = f'{OUT}/data/{name}.json'
    if os.path.exists(path):
        return json.load(open(path))
    feats, offset = [], 0
    while True:
        q = {'geometry': f'{W_LON},{S_LAT},{E_LON},{N_LAT}', 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326,
             'spatialRel': 'esriSpatialRelIntersects', 'outFields': '*', 'outSR': 4326, 'f': 'geojson',
             'resultOffset': offset, 'resultRecordCount': 2000}
        dd = json.load(urllib.request.urlopen(f'{LAYERS[name]}/query?{urllib.parse.urlencode(q)}', timeout=180))
        feats += dd['features']
        if not dd.get('exceededTransferLimit') or not dd['features']:
            break
        offset += len(dd['features'])
    fc = {'type': 'FeatureCollection', 'features': feats}
    json.dump(fc, open(path, 'w'))
    return fc


def rings_of(g):
    if not g:
        return []
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
    return [[xy(*p) for p in r] for poly in polys for r in poly]


def lines_of(g):
    if not g:
        return []
    ls = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []
    return [[xy(*p) for p in l] for l in ls]


def area(r):
    return abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2


def centroid(r):
    a = sx = sy = 0
    for i in range(len(r)):
        (x0, y0), (x1, y1) = r[i - 1], r[i]
        k = x0 * y1 - x1 * y0
        a += k; sx += (x0 + x1) * k; sy += (y0 + y1) * k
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
                    dd = min(seg_dist((x, y), r[i - 1], r[i]) for i in range(len(r)))
                    if dd > bd:
                        bd, best = dd, (x, y)
                y += step
            x += step
        x0, x1, y0, y1 = best[0] - 2 * step, best[0] + 2 * step, best[1] - 2 * step, best[1] + 2 * step
        step /= 4
    return best


props_fc, lots_fc, roads_fc = fetch('props'), fetch('lots'), fetch('roads')
by_shape = {}
for f in props_fc['features']:
    by_shape.setdefault(f['properties']['shapeuuid'], []).append(f)
by_address = {}
for fs in by_shape.values():
    for f in fs:
        by_address.setdefault(f['properties']['address'], fs[0])
suburb = own['suburb']

holdings = []
for i, h in enumerate(own['holdings']):
    parts, uuids = [], []
    for a in h['addresses']:
        f = by_address.get(f'{a} {suburb}')
        if not f:
            sys.exit(f'not in the property register: {a} {suburb}')
        parts.append(rings_of(f['geometry'])); uuids.append(f['properties']['shapeuuid'])
    holdings.append({**h, 'id': i + 1, 'parts': parts, 'rings': [r for p in parts for r in p], 'uuids': uuids})
block_pts = [p for h in holdings for r in h['rings'] for p in r]
BX0, BX1 = min(p[0] for p in block_pts), max(p[0] for p in block_pts)
BY0, BY1 = min(p[1] for p in block_pts), max(p[1] for p in block_pts)
BCX, BCY = (BX0 + BX1) / 2, (BY0 + BY1) / 2

# the group: every property on the street the file names, within reach of the block
cas = cfg['casters']
group = []
for u, fs in by_shape.items():
    addrs = sorted({f['properties']['address'] for f in fs})
    # the group named property by property (`addresses`, as the register writes them), or by a match on the address
    if 'addresses' in cas:
        if not any(a in cas['addresses'] for a in addrs):
            continue
    elif not any(cas['addressMatch'] in f' {a} ' for a in addrs):
        continue
    rings = rings_of(fs[0]['geometry'])
    if not rings:
        continue
    cx, cy = centroid(rings[0])
    if math.hypot(cx - BCX, cy - BCY) > cas.get('reachM', 320):
        continue
    principal = ([a for a in addrs if '/' not in a] or addrs)[0]
    group.append({'uuid': u, 'address': principal, 'rings': rings})
group_uuids = {g['uuid'] for g in group}


# ---- rasters on the surface's grid: row 0 the south, col 0 the west, a cell's centre at (X0 + col, Y0 + row)
def raster(polys, values=None, mode='1'):
    img = Image.new('I' if values else '1', (C, R), 0)
    dr = ImageDraw.Draw(img)
    for k, rings in enumerate(polys):
        for r in rings[:1]:
            dr.polygon([((x - X0) / CELL + 0.5, (y - Y0) / CELL + 0.5) for x, y in r], fill=values[k] if values else 1)
    a = np.array(img)
    return a.astype(np.int32) if values else a.astype(bool)


group_mask = raster([g['rings'] for g in group])
hold_ids = raster([h['rings'] for h in holdings], [h['id'] for h in holdings])
lots_mask = raster([rings_of(f['geometry']) for f in lots_fc['features']])
built = (height > BUILT_M) & ~green
group_built = group_mask & built
GLASS = cfg.get('surface', 'roofs') == 'ground'
# buildings alone cast, as shadow diagrams draw them (the meshes hold the trees in leaf, and many of these streets'
# trees are bare in June), and nothing lower than LOW_M; `"treesCast": true` keeps the surface whole
TREES = cfg.get('treesCast', False)
standing = surf if TREES else np.where((height < LOW_M) | green, ground, surf).astype(np.float32)
occ_all = standing
occ_without = np.where(group_built, ground, standing).astype(np.float32)      # the group taken down
occ_only = np.where(group_built, standing, ground).astype(np.float32)         # the group alone on bare ground

# ---- the window the sheets show and the sun is cast over: the block, and north of it the group's tall buildings
SCALE_A = cfg.get('scale', 1000)
MAPW, MAPH = 286, 297                                                          # mm, the sheet's map frame
win_w, win_h = MAPW * SCALE_A / 1000, MAPH * SCALE_A / 1000
WCX, WCY = BCX + cfg.get('shift', [0, 0])[0], BY0 + win_h / 2 - cfg.get('southMarginM', 14)
wx0, wx1, wy0, wy1 = WCX - win_w / 2, WCX + win_w / 2, WCY - win_h / 2, WCY + win_h / 2
c0, c1 = max(0, int((wx0 - X0) / CELL)), min(C, int(math.ceil((wx1 - X0) / CELL)) + 1)
r0, r1 = max(0, int((wy0 - Y0) / CELL)), min(R, int(math.ceil((wy1 - Y0) / CELL)) + 1)
PAD = 900
# `surface: roofs` (the default) reads the shadow on what stands, roofs and open ground, as seen from above.
# `surface: ground` reads it on the ground, every building taken as glass for its own lot: it casts its shadow on the
# others, and lets theirs through to its own ground, so each lot reads as if cleared to build on.
recv = (ground if GLASS else standing)[r0:r1, c0:c1]
if GLASS:
    # a cell's own lot: the block's holdings as the ownership file joins them, every other property as registered
    props_list = list(by_shape.values())
    lot_id = raster([rings_of(fs[0]['geometry']) for fs in props_list], list(range(1, len(props_list) + 1)))
    lot_id = np.where(hold_ids > 0, hold_ids + len(props_list) + 1, lot_id).astype(np.int32)
    if cfg['focus'].get('asOneSite'):
        # the claim's lots as the one site they would be developed as: each glass to all the others
        fids = [h['id'] for h in holdings if any(a in cfg['focus']['addresses'] for a in h['addresses'])]
        lot_id = np.where(np.isin(hold_ids, fids), len(props_list) + 1 + fids[0], lot_id).astype(np.int32)
    big_id = np.pad(lot_id, PAD, constant_values=0)
    big_built = np.pad(built, PAD, constant_values=False)
    big_ground = np.pad(ground, PAD, constant_values=-1e6)
    rid = lot_id[r0:r1, c0:c1]
    own_lot = rid > 0
_padded = {}


def cast(occ, alt, az, rv=None, glass=None):
    """The window's cells in shadow under a sun at `alt`, `az` (degrees, the azimuth from north), cast from `occ`
    onto `rv` (the study's receiving surface unless given), each lot's own buildings glass to it where `glass`."""
    rv = recv if rv is None else rv
    glass = GLASS if glass is None else glass
    if alt <= 0.5:
        return np.ones(rv.shape, bool)
    tan = math.tan(math.radians(alt))
    dr, dc = math.cos(math.radians(az)), math.sin(math.radians(az))   # towards the sun: north is +row, east +col
    if id(occ) not in _padded:
        _padded[id(occ)] = np.pad(occ, PAD, constant_values=-1e6)
    big = _padded[id(occ)]
    top = float(occ.max())
    shade = np.zeros(rv.shape, bool)
    need = rv + (GROUND_EPS_M if glass else SHADOW_EPS_M)
    seen = set()
    t = 1.0
    T = min(PAD - 2, (top - float(rv.min())) / tan + 2)
    while t < T:
        o = (int(round(t * dr)), int(round(t * dc)))
        if o not in seen:
            seen.add(o)
            sl = (slice(PAD + r0 + o[0], PAD + r1 + o[0]), slice(PAD + c0 + o[1], PAD + c1 + o[1]))
            s = big[sl]
            if glass:
                # the receiving cell's own lot's buildings are glass to it
                s = np.where((big_id[sl] == rid) & big_built[sl] & own_lot, big_ground[sl], s)
            shade |= s - t * tan > need
        t += 0.5
    return shade


# ---- what casts: `model: footprints` (the default, where buildings.json is there) casts from the buildings as they are
# mapped, each a prism of its outline at its height off the tiles (a tower in its steps), exact shadows on the ground
# and on every lower roof; `model: mesh` casts from the tiles' surface itself, cell by cell
MODEL = cfg.get('model', 'footprints') if os.path.exists(f'{OUT}/buildings.json') else 'mesh'
VEC = {}
if MODEL == 'footprints':
    from shapely.geometry import Polygon, MultiPolygon, GeometryCollection, box
    from shapely.ops import unary_union
    from shapely.strtree import STRtree
    from shapely import affinity
    import shapely
    ROOF_EPS_M = SHADOW_EPS_M
    GRID = 0.02   # an overlay GEOS cannot node is done again snapped to 2 cm (the footprints' shared walls)

    def areal(g):
        """The polygons of a result alone: an overlay on a snapped grid can leave lines and points."""
        ps = [q for q in polys_of(g) if q.area > 1e-4]
        return ps[0] if len(ps) == 1 else MultiPolygon(ps) if ps else Polygon()

    def g_union(gs):
        gs = [areal(g) for g in gs if g is not None and not g.is_empty]
        gs = [g for g in gs if not g.is_empty]
        if not gs:
            return Polygon()
        try:   # the plain union, fast; snapped to the grid only where GEOS finds the inputs too close to call
            return areal(shapely.union_all(gs))
        except shapely.errors.GEOSException:
            return areal(shapely.union_all(gs, grid_size=GRID))

    def g_diff(a, b):
        a, b = areal(a), areal(b)
        if a.is_empty or b.is_empty:
            return a
        try:
            return areal(shapely.difference(a, b))
        except shapely.errors.GEOSException:
            return areal(shapely.difference(a, b, grid_size=GRID))

    def g_inter(a, b):
        a, b = areal(a), areal(b)
        if a.is_empty or b.is_empty:
            return Polygon()
        try:
            return areal(shapely.intersection(a, b))
        except shapely.errors.GEOSException:
            return areal(shapely.intersection(a, b, grid_size=GRID))

    def polys_of(g):
        if g is None or g.is_empty:
            return []
        if isinstance(g, Polygon):
            return [g]
        return [q for part in getattr(g, 'geoms', []) for q in polys_of(part)]

    win_box = box(wx0 - 5, wy0 - 5, wx1 + 5, wy1 + 5)

    GAP = cfg.get('tileGaps', {})
    GAP_MIN_SQM, GAP_MIN_H, GAP_ON_LOT, GAP_FLAT_M = GAP.get('minSqm', 20), GAP.get('minHeightM', 3.0), GAP.get('onLot', 0.6), GAP.get('flatM', 2.0)
    # a tree the meshes do not colour: green in the aerial over a fifth of it, or green meshes over a quarter of the 5 m
    # round it (a canopy in a park or a leafy yard, which in shade reads dark in the aerial)
    GAP_AERIAL_GREEN, GAP_RING_GREEN = GAP.get('aerialGreen', 0.2), GAP.get('ringGreen', 0.25)

    def aerial():
        """The NSW aerial over the surface at 0.5 m, fetched once into data/aerial.png; None where it cannot be had."""
        path = f'{OUT}/data/aerial.png'
        if not os.path.exists(path):
            try:
                ll = lambda x, y: (fr['lon0'] + x / fr['mPerDegE'], fr['lat0'] + y / fr['mPerDegN'])
                merc = lambda lon, lat: (lon * 20037508.34 / 180, math.log(math.tan((90 + lat) * math.pi / 360)) / (math.pi / 180) * 20037508.34 / 180)
                (mx0, my0), (mx1, my1) = merc(*ll(X0 - CELL / 2, Y0 - CELL / 2)), merc(*ll(X0 + (C - 0.5) * CELL, Y0 + (R - 0.5) * CELL))
                q = {'bbox': f'{mx0},{my0},{mx1},{my1}', 'bboxSR': 3857, 'imageSR': 3857, 'size': f'{C * 2},{R * 2}', 'format': 'png', 'f': 'image'}
                url = 'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?' + urllib.parse.urlencode(q)
                Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=180).read())).convert('RGB').save(path)
            except Exception as e:
                print(f'WARN the aerial: {e}', file=sys.stderr)
                return None
        a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
        return (2 * a[..., 1] - a[..., 0] - a[..., 2]) / (a.sum(-1) + 1) > 0.06

    def share_in(mask, P, scale, x0_, y1_):
        img = Image.new('1', (mask.shape[1], mask.shape[0]), 0)
        dr = ImageDraw.Draw(img)
        for q in polys_of(P):
            dr.polygon([((x - x0_) * scale, (y1_ - y) * scale) for x, y in q.exterior.coords], fill=1)
            for h_ in q.interiors:
                dr.polygon([((x - x0_) * scale, (y1_ - y) * scale) for x, y in h_.coords], fill=0)
        mk = np.array(img).astype(bool)
        return float(mask[mk].mean()) if mk.any() else 0.0

    AIR = aerial() if GAP.get('aerialCheck', True) else None

    def tile_gaps(mapped):
        """What the 3D tiles hold where the map draws nothing: a building or a part of one OpenStreetMap lacks. The
        surface standing 3 m over the ground (not green) outside every mapped outline grown 2 m, opened by a cell, in
        pieces; a piece is a building where most of it stands on a lot (a street tree stands on the road) and its roof is
        flat (a plane through it within GAP_FLAT_M) or it abuts a mapped building (a wing or a tower's end the outline
        stops short of). Its outline is its cells cut to the lot lines; its height the roof's 80th percentile."""
        fpm = raster([[list(q.exterior.coords)] for P in mapped for q in polys_of(P)])
        mapped_all = g_union(mapped)
        for _ in range(2):
            pd = np.pad(fpm, 1); fpm = fpm | pd[:-2, 1:-1] | pd[2:, 1:-1] | pd[1:-1, :-2] | pd[1:-1, 2:]
        gm = (height > 3.0) & ~green & ~fpm
        pd = np.pad(gm, 1); er = gm & pd[:-2, 1:-1] & pd[2:, 1:-1] & pd[1:-1, :-2] & pd[1:-1, 2:]
        pd = np.pad(er, 1); gm = er | pd[:-2, 1:-1] | pd[2:, 1:-1] | pd[1:-1, :-2] | pd[1:-1, 2:]
        ra, rb = max(0, r0 - 30), min(R, r1 + 30)
        ca, cb = max(0, c0 - 30), min(C, c1 + 30)
        lab = np.zeros(gm.shape, np.int32)
        lot_polys = g_union([Polygon(r).buffer(0) for f in lots_fc['features'] for r in rings_of(f['geometry'])[:1] if len(r) >= 4])
        found, dropped = [], []
        for ra_ in range(ra, rb):
            for cc_ in np.nonzero(gm[ra_, ca:cb] & (lab[ra_, ca:cb] == 0))[0] + ca:
                if lab[ra_, cc_]:
                    continue
                lab[ra_, cc_] = len(found) + 1
                st, cells = [(ra_, cc_)], []
                while st:
                    r_, c_ = st.pop(); cells.append((r_, c_))
                    for a_, b_ in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        rr_, cc2 = r_ + a_, c_ + b_
                        if ra <= rr_ < rb and ca <= cc2 < cb and gm[rr_, cc2] and not lab[rr_, cc2]:
                            lab[rr_, cc2] = 1; st.append((rr_, cc2))
                found.append(cells)
        gaps = []
        for cells in found:
            if len(cells) < GAP_MIN_SQM:
                continue
            rs = np.array([q[0] for q in cells]); cs = np.array([q[1] for q in cells])
            hh = height[rs, cs]
            h80 = float(np.percentile(hh, 80))
            on_lot = float(lots_mask[rs, cs].mean())
            A_ = np.c_[cs, rs, np.ones(len(cs))]
            res = hh - A_ @ np.linalg.lstsq(A_, hh, rcond=None)[0]
            near = np.zeros(gm.shape, bool); near[rs, cs] = True
            pd = np.pad(near, 1); near = near | pd[:-2, 1:-1] | pd[2:, 1:-1] | pd[1:-1, :-2] | pd[1:-1, 2:]
            abuts = bool((near & fpm).any())
            keep = on_lot >= GAP_ON_LOT and h80 >= GAP_MIN_H and (res.std() <= GAP_FLAT_M or abuts)
            if not keep:
                continue
            cellbox = g_union([box(X0 + c_ * CELL - CELL / 2, Y0 + r_ * CELL - CELL / 2, X0 + c_ * CELL + CELL / 2, Y0 + r_ * CELL + CELL / 2) for r_, c_ in cells])
            # grown back the 2 m the search kept off the mapped walls, cut to the lot and off the mapped buildings, and
            # squared where it is near enough a rectangle
            raw = g_inter(cellbox, lot_polys)
            P = g_diff(g_inter(cellbox.buffer(2.0, join_style='mitre'), lot_polys), mapped_all) if abuts else raw
            rect = P.minimum_rotated_rectangle if not P.is_empty else P
            if not P.is_empty and P.area >= 0.72 * rect.area:
                P = g_diff(g_inter(rect, lot_polys), mapped_all)
            else:
                P = P.simplify(1.0)
            P = g_union([q for q in polys_of(P) if q.area >= 12])
            if P.is_empty:
                continue
            # the tree test on the piece as the tiles hold it, before it is grown or squared
            ring_green = share_in(np.flipud(green), raw.buffer(5).difference(raw.buffer(0.5)), 1 / CELL, X0 - CELL / 2, Y0 + (R - 0.5) * CELL)
            air_green = share_in(AIR, raw, 2 / CELL, X0 - CELL / 2, Y0 + (R - 0.5) * CELL) if AIR is not None else 0.0
            gp = {'poly': P, 'heightM': h80, 'groundZ': float(np.median(ground[rs, cs])), 'sqm': round(P.area),
                  'flat': round(float(res.std()), 2), 'abuts': abuts, 'ringGreen': round(ring_green, 2), 'aerialGreen': round(air_green, 2)}
            (dropped if air_green >= GAP_AERIAL_GREEN or ring_green >= GAP_RING_GREEN else gaps).append(gp)
        return gaps, dropped

    def build_model():
        """The buildings as prisms (a tower in its steps) and the roofs they can shade, in the surface's frame."""
        bjs = json.load(open(f'{OUT}/buildings.json'))
        group_area = g_union([Polygon(r).buffer(0) for g in group for r in g['rings'][:1]])
        fps, solids, receivers = [], [], []
        for bi, b in enumerate(bjs['buildings']):
            rr = [[xy(*q) for q in r] for r in b['rings']]
            try:
                fp = Polygon(rr[0], [r for r in rr[1:] if len(r) >= 4]).buffer(0)
            except Exception:
                continue
            if fp.is_empty or fp.area < 4:
                continue
            isg = bool(group_area.contains(fp.representative_point()))
            h, g0 = b.get('heightM'), b.get('groundZ')
            fps.append({'poly': fp, 'group': isg, 'casts': bool(h and h >= LOW_M)})
            if not h or h < LOW_M or g0 is None:
                continue
            # the prism, or its steps: the lowest the outline itself, each above it the tier's traced outline in the outline
            steps_ = [(fp, h)]
            if b.get('tiers'):
                steps_ = []
                for k, t in enumerate(b['tiers']):
                    P = fp if k == 0 else g_inter(g_union([Polygon([xy(*q) for q in r]).buffer(0) for r in t['rings'] if len(r) >= 3]), fp)
                    # a step is a storey's worth of building, not the meshes' noise: simplified, the slivers dropped
                    P = g_union([q.simplify(0.8) for q in polys_of(P) if q.area >= 25])
                    if not P.is_empty:
                        steps_.append((P, float(t['z1'])))
                if not steps_:
                    steps_ = [(fp, h)]
                elif steps_[-1][1] < h - 0.5:
                    steps_.append((steps_[-1][0], h))
                # a step the one over it covers casts nothing that one does not, and has no roof: dropped
                kept_ = [steps_[-1]]
                for P, top in reversed(steps_[:-1]):
                    if g_diff(P, kept_[-1][0].buffer(0.3, join_style=2)).area >= 2:
                        kept_.append((P, top))
                steps_ = kept_[::-1]
            for k, (P, top) in enumerate(steps_):
                solids.append({'poly': P, 'top': top, 'abs': g0 + top, 'group': isg, 'bid': bi})
                above = steps_[k + 1][0] if k + 1 < len(steps_) and steps_[k + 1][1] > top else None
                reg = g_diff(P, above) if above is not None else P
                if reg.intersects(win_box) and reg.area >= 2:
                    receivers.append({'poly': reg, 'E': g0 + top, 'group': isg, 'bid': bi})
        # the buildings the map lacks, from the tiles
        gaps, dropped = tile_gaps([f['poly'] for f in fps])
        bjs['gapsDropped'] = dropped
        for gp in gaps:
            fp, h, g0 = gp['poly'], gp['heightM'], gp['groundZ']
            isg = bool(group_area.contains(fp.representative_point()))
            gp['group'] = isg
            fps.append({'poly': fp, 'group': isg, 'casts': True, 'tiles': True})
            bi = len(bjs['buildings']) + len(fps)
            solids.append({'poly': fp, 'top': h, 'abs': g0 + h, 'group': isg, 'bid': bi})
            if fp.intersects(win_box):
                receivers.append({'poly': fp, 'E': g0 + h, 'group': isg, 'bid': bi})
        bjs['gaps'] = gaps
        # the author's own: a building neither the map nor the tiles hold (built since, or too low for the meshes),
        # by its property's address and its storeys or height, standing on the part of the property nothing mapped covers
        mapped_now = g_union([f['poly'] for f in fps])
        bjs['byHand'] = []
        for eb in cfg.get('extraBuildings', []):
            f = by_address.get(f"{eb['address']} {suburb}")
            if not f:
                sys.exit(f"extraBuildings: not in the property register: {eb['address']} {suburb}")
            lot = g_union([Polygon(r).buffer(0) for r in rings_of(f['geometry'])[:1] if len(r) >= 4])
            fp = g_union([q for q in polys_of(g_diff(lot, mapped_now)) if q.area >= 12])
            if fp.is_empty:
                continue
            h = float(eb['heightM']) if 'heightM' in eb else float(eb['storeys']) * 3.1
            mk = raster([[list(q.exterior.coords)] for q in polys_of(fp)])
            g0 = float(np.median(ground[mk])) if mk.any() else float(np.median(ground))
            bi = len(bjs['buildings']) + len(fps) + 1
            fps.append({'poly': fp, 'group': False, 'casts': True, 'hand': True})
            solids.append({'poly': fp, 'top': h, 'abs': g0 + h, 'group': False, 'bid': bi})
            if fp.intersects(win_box):
                receivers.append({'poly': fp, 'E': g0 + h, 'group': False, 'bid': bi})
            bjs['byHand'].append({'address': eb['address'], 'heightM': h, 'sqm': round(fp.area), 'note': eb.get('note')})
        return bjs, fps, solids, receivers

    bjs, fps, solids, receivers = build_model()
    cast_fp_all = g_union([f['poly'] for f in fps if f['casts']])
    cast_fp_ng = g_union([f['poly'] for f in fps if f['casts'] and not f['group']])
    VEC.update(fps=fps, solids=solids, receivers=receivers, source=bjs.get('source'), gaps=bjs['gaps'], gapsDropped=bjs['gapsDropped'], byHand=bjs['byHand'])
    print(f'the 3D tiles add {len(bjs["gaps"])} buildings or parts the map lacks, {sum(gp["sqm"] for gp in bjs["gaps"])} m² '
          f'({len(bjs["gapsDropped"])} more pieces taken for trees)', file=sys.stderr)
    print(f'footprints: {len(fps)} buildings ({bjs.get("source")}), {len(solids)} prisms, {len(receivers)} roofs in the window', file=sys.stderr)

    # a prism's shadow is its outline swept along the sun's ray; an outline cut into convex pieces once, each piece's
    # sweep is the hull of it and its moved copy, and the pieces' sweeps together are the outline's
    def convex_pieces(P):
        out = []
        for q in polys_of(P):
            if not q.interiors and q.convex_hull.area <= q.area * 1.002:
                out.append(np.asarray(q.exterior.coords)[:-1])
            else:
                for tri in polys_of(shapely.constrained_delaunay_triangles(q)):
                    if tri.area > 1e-3:
                        out.append(np.asarray(tri.exterior.coords)[:-1])
        return out

    for so in solids:
        so['pieces'] = convex_pieces(so['poly'])
        so['bounds'] = so['poly'].bounds

    def swept(so, hh, d):
        """The hulls of a prism's pieces swept `hh` metres of height along `d`."""
        v = np.array([d[0] * hh, d[1] * hh])
        if math.hypot(*v) < 0.05:
            return [Polygon(pc) for pc in so['pieces']]
        stacks = [np.vstack([pc, pc + v]) for pc in so['pieces']]
        idx = np.repeat(np.arange(len(stacks)), [len(st) for st in stacks])
        return list(shapely.convex_hull(shapely.multipoints(shapely.points(np.vstack(stacks)), indices=idx)))

    def sweep(P, hh, d):
        """One outline's sweep, as a shape."""
        return g_union(swept({'pieces': convex_pieces(P)}, hh, d))

    def reach_box(so, hh, d):
        x0_, y0_, x1_, y1_ = so['bounds']
        vx, vy = d[0] * hh, d[1] * hh
        return box(min(x0_, x0_ + vx), min(y0_, y0_ + vy), max(x1_, x1_ + vx), max(y1_, y1_ + vy))

    def vshade(alt, az):
        """The shadow at a sun, as shapes: (everything's, the group's, everything's but the group's with it taken down)."""
        if alt <= 0.5:
            return win_box, win_box, win_box
        L = 1 / math.tan(math.radians(alt))
        d = (-math.sin(math.radians(az)) * L, -math.cos(math.radians(az)) * L)
        reach = [reach_box(so, so['top'], d) for so in solids]
        keep = [i for i, rb in enumerate(reach) if rb.intersects(win_box)]
        hulls = {i: swept(solids[i], solids[i]['top'], d) for i in keep}
        g_all = g_diff(g_union([h for i in keep for h in hulls[i]]), cast_fp_all)
        g_grp = g_diff(g_union([h for i in keep if solids[i]['group'] for h in hulls[i]]), cast_fp_all)
        g_ng = g_diff(g_union([h for i in keep if not solids[i]['group'] for h in hulls[i]]), cast_fp_ng)
        tree = STRtree([reach[i] for i in keep])
        r_all, r_grp, r_ng = [], [], []
        for rc in receivers:
            parts = {'all': [], 'grp': [], 'ng': []}
            for j in tree.query(rc['poly']):
                so = solids[keep[j]]
                rel = so['abs'] - rc['E']
                # a roof is shaded by the other buildings: a building's own steps, traced off the meshes, are left out
                if rel <= ROOF_EPS_M or so['bid'] == rc['bid']:
                    continue
                hs = swept(so, rel, d)
                parts['all'] += hs
                if so['group']:
                    parts['grp'] += hs
                elif not rc['group']:
                    parts['ng'] += hs
            for key, acc in (('all', r_all), ('grp', r_grp), ('ng', r_ng)):
                if parts[key]:
                    piece = g_inter(g_union(parts[key]), rc['poly'])
                    if not piece.is_empty and piece.area >= 0.2:
                        acc.append(piece)
        cut = lambda g: g_inter(g, win_box)
        return (cut(g_union([g_all] + r_all)), cut(g_union([g_grp] + r_grp)), cut(g_union([g_ng] + r_ng)))

    def rast(g):
        img = Image.new('1', (c1 - c0, r1 - r0), 0)
        dr = ImageDraw.Draw(img)
        px = lambda cs: [((x - X0) / CELL - c0 + 0.5, (y - Y0) / CELL - r0 + 0.5) for x, y in cs]
        for q in polys_of(g):
            dr.polygon(px(q.exterior.coords), fill=1)
            for hole in q.interiors:
                dr.polygon(px(hole.coords), fill=0)
        return np.array(img).astype(bool)


def masks(s_):
    """The window's cells in shadow at a sun: everything's, the group's alone, and everything's with the group down."""
    if MODEL == 'footprints':
        if s_['clockMin'] not in VEC.get('shapes', {}):
            VEC.setdefault('shapes', {})[s_['clockMin']] = vshade(s_['altitudeDeg'], s_['azimuthDeg'])
        ga, go, gw = VEC['shapes'][s_['clockMin']]
        return rast(ga), rast(go), rast(gw)
    return (cast(occ_all, s_['altitudeDeg'], s_['azimuthDeg']), cast(occ_only, s_['altitudeDeg'], s_['azimuthDeg']),
            cast(occ_without, s_['altitudeDeg'], s_['azimuthDeg']))


steps = sun['steps']
if MODEL == 'footprints':
    # every sun's shapes at once, one process a core: each step is a few seconds of GEOS
    import multiprocessing as mp_
    suns = {x['clockMin']: x for x in steps + sun['hours']}

    def _one(cm):
        return cm, vshade(suns[cm]['altitudeDeg'], suns[cm]['azimuthDeg'])

    with mp_.get_context('fork').Pool(max(1, min(8, os.cpu_count() or 1))) as pool_:
        VEC['shapes'] = dict(pool_.map(_one, sorted(suns)))
STEP_H = sun['stepMin'] / 60
hrs = {k: np.zeros(recv.shape, np.float32) for k in ('all', 'only', 'net')}
by_step = []
for s in steps:
    a, o, w = masks(s)
    net = a & ~w
    hrs['all'] += a * STEP_H; hrs['only'] += o * STEP_H; hrs['net'] += net * STEP_H
    by_step.append((s, a, o, net))
hourly = []
for s in sun['hours']:
    a, o, w = masks(s)
    hourly.append((s, a, o, a & ~w))
DAY_H = len(steps) * STEP_H

# ---- the figures: the block's lots that receive (all but the group's own and the lanes), lot by lot and in all
ids = hold_ids[r0:r1, c0:c1]
gmask = group_mask[r0:r1, c0:c1]
receiving = (ids > 0) if GLASS else (ids > 0) & ~gmask
focus_ids = {h['id'] for h in holdings if any(a in cfg['focus']['addresses'] for a in h['addresses'])}
focus = np.isin(ids, list(focus_ids))
A_rec = int(receiving.sum())
tot = {k: float(hrs[k][receiving].sum()) for k in hrs}
fig = {
    'receivingSqm': A_rec, 'dayH': DAY_H,
    'meanShadowH': tot['all'] / A_rec, 'shareInShadow': tot['all'] / (A_rec * DAY_H),
    'groupCastH': tot['only'] / A_rec, 'groupNetH': tot['net'] / A_rec,
    'groupNetShareOfShadow': tot['net'] / tot['all'] if tot['all'] else 0,
    'groupCastShareOfShadow': tot['only'] / tot['all'] if tot['all'] else 0,
    'shadowSqmH': tot['all'], 'groupNetSqmH': tot['net'], 'groupCastSqmH': tot['only'],
}
A_f = int(focus.sum())
fig['focus'] = {
    'sqm': A_f,
    'meanShadowH': float(hrs['all'][focus].sum() / A_f), 'meanSunH': DAY_H - float(hrs['all'][focus].sum() / A_f),
    'groupNetH': float(hrs['net'][focus].sum() / A_f), 'groupCastH': float(hrs['only'][focus].sum() / A_f),
    'sunWithoutH': DAY_H - float((hrs['all'] - hrs['net'])[focus].sum() / A_f),
    'share2hNow': float(((DAY_H - hrs['all'])[focus] >= 2).mean()),
    'share2hWithout': float(((DAY_H - hrs['all'] + hrs['net'])[focus] >= 2).mean()),
}
rows = []
for h in holdings:
    m = (ids == h['id']) & ~gmask
    n = int(m.sum())
    if not n:
        h['stats'] = None
        continue
    st = {'sqm': n, 'shadowH': float(hrs['all'][m].mean()), 'netH': float(hrs['net'][m].mean()), 'castH': float(hrs['only'][m].mean())}
    st['sunH'] = DAY_H - st['shadowH']; st['sunWithoutH'] = st['sunH'] + st['netH']
    h['stats'] = st
    rows.append(h)
fig['byHour'] = [{'clock': s['clockMin'], 'alt': s['altitudeDeg'], 'az': s['azimuthDeg'],
                  'all': float(a[receiving].mean()), 'groupCast': float(o[receiving].mean()), 'groupNet': float(n[receiving].mean()),
                  'focusAll': float(a[focus].mean()), 'focusGroupNet': float(n[focus].mean()), 'focusGroupCast': float(o[focus].mean())} for s, a, o, n in hourly]

# the group's buildings: their height off the surface, for the labels
for g in group:
    m = raster([g['rings']]) & built
    g['heightM'] = float(np.percentile(height[m], 90)) if m.sum() > 20 else 0.0
    g['builtSqm'] = int(m.sum())
    g['at'] = label_point(g['rings'])
fig['group'] = sorted([{'address': g['address'], 'heightM': round(g['heightM'], 1)} for g in group if g['heightM'] >= 6], key=lambda g: -g['heightM'])
fig['datumM'] = datum
fig['byHand'] = VEC.get('byHand', [])
if MODEL == 'footprints':
    fig['tileGaps'] = [{'x': round(gp['poly'].representative_point().x, 1), 'y': round(gp['poly'].representative_point().y, 1), 'sqm': gp['sqm'],
                        'heightM': round(gp['heightM'], 1), 'group': gp['group'], 'ringGreen': gp['ringGreen'], 'aerialGreen': gp['aerialGreen'],
                        'rings': [[[round(x, 2), round(y, 2)] for x, y in q.exterior.coords] for q in polys_of(gp['poly'])]} for gp in VEC['gaps']]
    fig['tileGapsTakenForTrees'] = [{'x': round(gp['poly'].representative_point().x, 1), 'y': round(gp['poly'].representative_point().y, 1), 'sqm': gp['sqm'],
                                     'heightM': round(gp['heightM'], 1), 'ringGreen': gp['ringGreen'], 'aerialGreen': gp['aerialGreen'],
                                     'rings': [[[round(x, 2), round(y, 2)] for x, y in q.exterior.coords] for q in polys_of(gp['poly'])]} for gp in VEC['gapsDropped']]
json.dump({'figures': fig, 'lots': [{'addresses': h['addresses'], **h['stats']} for h in rows]}, open(f'{OUT}/shadow.json', 'w'), indent=1)


# ---- drawing
def clock_min(t):
    h, m = t.split(':')
    return int(h) * 60 + int(m)


def fmt_clock(m):
    h, mm = divmod(int(round(m)), 60)
    return f'{(h - 1) % 12 + 1}{":%02d" % mm if mm else ""} {"am" if h < 12 else "pm"}'


def title_addr(a):
    a = a.replace(' DARLINGHURST', '').replace(' WOOLLOOMOOLOO', '').replace(' POTTS POINT', '').replace(' SYDNEY', '')
    return a.replace(' STREET', ' St').replace(' LANE', ' Ln').title().replace(' St', ' St').replace('-', '–')


def png_uri(rgba):
    buf = io.BytesIO(); Image.fromarray(rgba, 'RGBA').save(buf, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()


class Map:
    """A map frame on the sheet: (x, y) metres in the surface's frame to sheet mm, north up."""
    def __init__(self, fx, fy, fw, fh, scale, cx, cy):
        self.fx, self.fy, self.fw, self.fh, self.mm = fx, fy, fw, fh, 1000 / scale
        self.cx, self.cy = cx, cy

    def X(self, x): return self.fx + self.fw / 2 + (x - self.cx) * self.mm
    def Y(self, y): return self.fy + self.fh / 2 - (y - self.cy) * self.mm
    def pts(self, r): return ' '.join(f'{self.X(x):.2f},{self.Y(y):.2f}' for x, y in r)
    def path(self, rings): return ' '.join('M' + ' L'.join(f'{self.X(x):.2f},{self.Y(y):.2f}' for x, y in r) + ' Z' for r in rings)

    def image(self, rgba):
        """A raster on the window's cells, placed on its ground."""
        x_w, y_s = X0 + c0 * CELL - CELL / 2, Y0 + r0 * CELL - CELL / 2
        w, h = (c1 - c0) * CELL, (r1 - r0) * CELL
        return (f'<image href="{png_uri(np.flipud(rgba))}" x="{self.X(x_w):.3f}" y="{self.Y(y_s + h):.3f}" '
                f'width="{w * self.mm:.3f}" height="{h * self.mm:.3f}" preserveAspectRatio="none"/>')


ROAD_NAMES = {}
for f in roads_fc['features']:
    p = f['properties']
    name = f"{p.get('roadnamebase') or ''} {p.get('roadnametype') or ''}".strip()
    for l in lines_of(f['geometry']):
        ROAD_NAMES.setdefault(name, []).append(l)
ANCHOR = xy(*own['anchor'])


def street_labels(mp, size=2.6, spacing=0.55, only=None, fill='#8E8E8A'):
    out = []
    for s in own.get('streets', []) + cfg.get('streets', []):
        if only and s['name'] not in only:
            continue
        # the ownership file's `near` is metres east and south of its anchor
        near = (ANCHOR[0] + s['near'][0], ANCHOR[1] - s['near'][1]) if 'nearSouth' not in s else s['near']
        best = None
        for l in ROAD_NAMES.get(s['name'], []):
            for i in range(1, len(l)):
                dd = seg_dist(near, l[i - 1], l[i])
                if best is None or dd < best[0]:
                    best = (dd, l[i - 1], l[i])
        if not best:
            continue
        _, a, b = best
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0, min(1, ((near[0] - a[0]) * dx + (near[1] - a[1]) * dy) / (dx * dx + dy * dy or 1)))
        px, py = a[0] + t * dx, a[1] + t * dy
        X, Y = mp.X(px), mp.Y(py)
        if not (mp.fx + 8 < X < mp.fx + mp.fw - 8 and mp.fy + 5 < Y < mp.fy + mp.fh - 5):
            continue
        ang = -math.degrees(math.atan2(dy, dx))
        if ang > 90: ang -= 180
        if ang < -90: ang += 180
        out.append(f'<text x="{X:.2f}" y="{Y:.2f}" transform="rotate({ang:.1f} {X:.2f} {Y:.2f})" font-size="{size}" letter-spacing="{spacing}" '
                   f'fill="{fill}" text-anchor="middle" dominant-baseline="central">{H.escape(s["name"])}</text>')
    return out


# hours in shadow, in whole hours, from the sun's warm paper to a winter blue
RAMP = ['#F1F6FB', '#D9E8F5', '#B7D3EC', '#8DB9E0', '#6A9FD3', '#E4705C', '#A31621']
# where the reds begin: more than 4 of the 6 hours in shadow leaves under 2 hours of sun, the ADG's mid-winter test
# for Sydney (4A-1), so a new building there could not meet it
THRESHOLD_CLASS = 5
RAMP_NAMES = ['in sun all day', 'under 1 hour', '1–2 hours', '2–3 hours', '3–4 hours', '4–5 hours', '5–6 hours']


def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def hours_rgba(hours, mask):
    cls = np.where(hours <= 0.01, 0, np.minimum(6, np.ceil(hours - 1e-6))).astype(int)
    lut = np.array([hex_rgb(c) + (255,) for c in RAMP], np.uint8)
    rgba = lut[cls]
    rgba[~mask] = 0
    return rgba


# ---- shadows as drawn shapes: a mask on the window's cells traced (marching squares) and simplified
SEGS = {1: [(3, 2)], 2: [(2, 1)], 3: [(3, 1)], 4: [(0, 1)], 5: [(3, 2), (0, 1)], 6: [(0, 2)], 7: [(0, 3)],
        8: [(0, 3)], 9: [(0, 2)], 10: [(0, 3), (2, 1)], 11: [(0, 1)], 12: [(3, 1)], 13: [(1, 2)], 14: [(3, 2)]}


def _simplify(pts, tol):
    if len(pts) < 4:
        return pts
    keep = np.zeros(len(pts), bool); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    P = np.array(pts)
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        seg = P[b] - P[a]; L = math.hypot(*seg)
        v = P[a + 1:b] - P[a]
        d = np.abs(seg[0] * v[:, 1] - seg[1] * v[:, 0]) / L if L else np.hypot(v[:, 0], v[:, 1])
        k = int(d.argmax())
        if d[k] > tol:
            keep[a + 1 + k] = True
            stack += [(a, a + 1 + k), (a + 1 + k, b)]
    return [pts[i] for i in range(len(pts)) if keep[i]]


DISK = [(dy, dx) for dy in range(-1, 2) for dx in range(-1, 2)]


def _dilate(m):
    p = np.pad(m, 1); H_, W_ = m.shape
    out = np.zeros_like(m)
    for dy, dx in DISK:
        out |= p[1 + dy: 1 + dy + H_, 1 + dx: 1 + dx + W_]
    return out


def smooth(m):
    """A mask's specks and pinholes taken out: closed, then opened, by a cell."""
    m = ~_dilate(~_dilate(m))          # close
    return _dilate(~_dilate(~m))       # open


def fill_holes(m):
    """A mask with the gaps it closes round filled: what the outside cannot reach."""
    img = Image.fromarray(np.pad(m, 1).astype(np.uint8) * 255, 'L').copy()   # its own pixels, not the array's
    ImageDraw.floodfill(img, (0, 0), 128)
    return (np.array(img) != 128)[1:-1, 1:-1]


def trace(mask, tol=0.6, min_area=6.0):
    """The outlines of a mask on the window's cells, as rings in the surface's frame (fill them even-odd)."""
    m = np.pad(mask.astype(np.uint8), 1)
    case = m[:-1, :-1] * 8 + m[:-1, 1:] * 4 + m[1:, 1:] * 2 + m[1:, :-1]
    nbr = {}
    for i, j in zip(*np.nonzero((case > 0) & (case < 15))):
        e = ((i, j + 0.5), (i + 0.5, j + 1), (i + 1, j + 0.5), (i + 0.5, j))   # the cell's edges' middles
        for u, v in SEGS[int(case[i, j])]:
            nbr.setdefault(e[u], []).append(e[v]); nbr.setdefault(e[v], []).append(e[u])
    rings, seen = [], set()
    for start in nbr:
        if start in seen:
            continue
        ring, prev, cur = [start], None, start
        seen.add(start)
        while True:
            nxt = [q for q in nbr[cur] if q != prev and (q not in seen or (q == start and len(ring) > 2))]
            if not nxt or nxt[0] == start:
                break
            prev, cur = cur, nxt[0]
            seen.add(cur); ring.append(cur)
        pts = [(X0 + (c0 + c - 1) * CELL, Y0 + (r0 + r - 1) * CELL) for r, c in ring]
        if len(pts) >= 3 and area(pts) >= min_area:
            pts = _simplify(pts + [pts[0]], tol)[:-1]
            if len(pts) >= 3:
                rings.append(pts)
    return rings


win_lots = lots_mask[r0:r1, c0:c1]
win_built_group = group_built[r0:r1, c0:c1]
lot_rings = [rings_of(f['geometry'])[0] for f in lots_fc['features'] if rings_of(f['geometry'])]


def sheet(body, title):
    return ('<!doctype html><html><head><meta charset="utf-8"><title>' + H.escape(title) + '</title><style>'
            '@page{size:420mm 297mm;margin:0}html,body{margin:0;background:#fff}'
            'svg{display:block;width:100vw;height:100vh}@media print{svg{width:420mm;height:297mm}}'
            '</style></head><body>' + body + '</body></html>')


def svg_open():
    return [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" font-family="{FONT}">',
            '<rect width="420" height="297" fill="#FFFFFF"/>']


def wrap(text, width):
    # a figure keeps its unit (4 m, 21 June)
    text = re.sub(r'(\d) (m|h|%|June)\b', '\\1\u00a0\\2', text)
    words, lines, line = text.split(' '), [], ''
    for w in words:
        if line and len(line) + 1 + len(w) > width:
            lines.append(line); line = w
        else:
            line = (line + ' ' + w).strip()
    return lines + ([line] if line else [])


# ======== sheet 1: the hours in shadow
mp = Map(0, 0, MAPW, MAPH, SCALE_A, WCX, WCY)
S = svg_open()
add = S.append
add(f'<defs><clipPath id="mapA"><rect x="0" y="0" width="{MAPW}" height="{MAPH}"/></clipPath>'
    f'<pattern id="cast" width="1.3" height="1.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    f'<line x1="0" y1="0" x2="0" y2="1.3" stroke="#FFFFFF" stroke-width="0.35" stroke-opacity="0.7"/></pattern></defs>')
add('<g clip-path="url(#mapA)">')
add(f'<rect width="{MAPW}" height="{MAPH}" fill="#FFFFFF"/>')
VECTOR = cfg.get('style', 'vector') == 'vector'
SHADE, SHADE_OP = '#2C3A52', 0.12      # one colour for every shadow; laid hour on hour, the darker the more hours
BUILDING, GROUP_FILL = '#E3E3E0', '#D3C9EE'
OUTLINE_INK, OUTLINE_W = '#55554F', 0.16   # every building's outline, over the shadows
# the group in violet on the overall plan too (fill, shadow outlines, tags), or there drawn as every other building
# and left to the hourly sheet
ACCENT = cfg['casters'].get('accentOnPlan', False)
ACC = CASTER if ACCENT else INK
win_standing = ((height > LOW_M) & ~green)[r0:r1, c0:c1]
OUTLINE_AT = [clock_min(t) for t in cfg['casters'].get('outlineAt', ['09:00', '12:00', '15:00'])]
if MODEL == 'footprints':
    # the buildings as mapped and their shadows as cast, exact shapes
    def rings_of_geom(g, min_area=0.5):
        return [list(q.exterior.coords)[:-1] for q in polys_of(g) if q.area >= min_area] + \
               [list(h.coords)[:-1] for q in polys_of(g) if q.area >= min_area for h in q.interiors]
    near = box(wx0 - 40, wy0 - 40, wx1 + 40, wy1 + 40)
    bld_rings = [r for f in VEC['fps'] if not f['group'] and f['poly'].intersects(near) for r in rings_of_geom(f['poly'])]
    grp_rings = [r for f in VEC['fps'] if f['group'] and f['poly'].intersects(near) for r in rings_of_geom(f['poly'])]
    # outlines: the mapped buildings' solid, the ones read off the tiles dashed
    map_rings = [r for f in VEC['fps'] if not f.get('tiles') and not f.get('hand') and f['poly'].intersects(near) for r in rings_of_geom(f['poly'])]
    hand_rings = [r for f in VEC['fps'] if f.get('hand') and f['poly'].intersects(near) for r in rings_of_geom(f['poly'])]
    tile_rings = [r for f in VEC['fps'] if f.get('tiles') and f['poly'].intersects(near) for r in rings_of_geom(f['poly'])]
    shadow_rings = [(s, rings_of_geom(VEC['shapes'][s['clockMin']][0], 1.0)) for s, a, o, n in hourly]
    # the group's shadow as a site's own is outlined: on flat ground, whatever it falls across
    group_shadow = {}
    for s_, a_, o_, n_ in hourly:
        if s_['altitudeDeg'] <= 0.5:
            continue
        L = 1 / math.tan(math.radians(s_['altitudeDeg']))
        d = (-math.sin(math.radians(s_['azimuthDeg'])) * L, -math.cos(math.radians(s_['azimuthDeg'])) * L)
        gs = g_inter(g_union([h for so in VEC['solids'] if so['group'] for h in swept(so, so['top'], d)]), near)
        group_shadow[s_['clockMin']] = [list(q.exterior.coords)[:-1] for q in polys_of(gs) if q.area >= 30]
else:
    bld_rings = trace(smooth(win_standing & ~win_built_group), tol=0.6, min_area=10)
    grp_rings = trace(smooth(win_built_group), tol=0.6, min_area=10)
    map_rings, tile_rings, hand_rings = bld_rings + grp_rings, [], []
    shadow_rings = [(s, trace(smooth(a), tol=0.9, min_area=15)) for s, a, o, n in hourly]
    # the group's shadow as a site's own is outlined: on flat ground, whatever it falls across
    ground_w = ground[r0:r1, c0:c1]
    group_shadow = {s['clockMin']: trace(fill_holes(smooth(cast(occ_only, s['altitudeDeg'], s['azimuthDeg'], rv=ground_w, glass=False))), tol=1.0, min_area=60)
                    for s, a, o, n in hourly}
if VECTOR:
    # what stands, pale; the shadow at each whole hour over it, one translucent layer each
    add(f'<path d="{mp.path(bld_rings)}" fill="{BUILDING}" fill-rule="evenodd"/>')
    add(f'<path d="{mp.path(grp_rings)}" fill="{GROUP_FILL if ACCENT else BUILDING}" fill-rule="evenodd"/>')
    for s_, rings_ in shadow_rings:
        add(f'<path d="{mp.path(rings_)}" fill="{SHADE}" fill-opacity="{SHADE_OP}" fill-rule="evenodd"/>')
    add(f'<path d="{mp.path(map_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W}" stroke-linejoin="round"/>')
    add(f'<path d="{mp.path(tile_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 1.6:.2f}" stroke-dasharray="0.9 0.6" stroke-linejoin="round"/>')
    add(f'<path d="{mp.path(hand_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 2:.2f}" stroke-dasharray="0.25 0.45" stroke-linecap="round" stroke-linejoin="round"/>')
else:
    # the hours in shadow over all of it, streets and lanes too
    add(mp.image(hours_rgba(hrs['all'], np.ones(recv.shape, bool))))
add(f'<g fill="none" stroke="{INK}" stroke-opacity="0.3" stroke-width="0.12">' + ''.join(f'<polygon points="{mp.pts(r)}"/>' for r in lot_rings) + '</g>')
add(f'<g fill="none" stroke="{INK}" stroke-opacity="0.75" stroke-width="0.25">' + ''.join(f'<path d="{mp.path(h["rings"])}"/>' for h in holdings) + '</g>')
# the group's buildings: their lots outlined, their height named
tall = [g for g in group if g['heightM'] >= cfg['casters'].get('labelOverM', 12) and g['builtSqm'] >= 60]
if not VECTOR:
    add(f'<g fill="none" stroke="{CASTER}" stroke-width="0.7" stroke-linejoin="round">' + ''.join(f'<path d="{mp.path(g["rings"])}"/>' for g in tall) + '</g>')
# the group's shadow at a few hours, outlined and named, as a site's own shadow is drawn
gx_ = np.mean([p[0] for g in tall for r in g['rings'] for p in r]); gy_ = np.mean([p[1] for g in tall for r in g['rings'] for p in r])
for s_ in [h[0] for h in hourly if h[0]['clockMin'] in OUTLINE_AT] if VECTOR and ACCENT else []:
    rings_ = group_shadow.get(s_['clockMin'], [])
    add(f'<path d="{mp.path(rings_)}" fill="none" stroke="{CASTER}" stroke-width="0.45" stroke-linejoin="round" fill-rule="evenodd"/>')
    away = (-math.sin(math.radians(s_['azimuthDeg'])), -math.cos(math.radians(s_['azimuthDeg'])))
    cand = [p for r in rings_ for p in r if 10 < mp.X(p[0]) < MAPW - 14 and 10 < mp.Y(p[1]) < MAPH - 10]
    if cand:
        p = max(cand, key=lambda q: (q[0] - gx_) * away[0] + (q[1] - gy_) * away[1])
        X, Y = mp.X(p[0] - away[0] * 4), mp.Y(p[1] - away[1] * 4)
        add(f'<text x="{X:.2f}" y="{Y:.2f}" font-size="2.6" font-weight="700" fill="{CASTER}" text-anchor="middle" dominant-baseline="central">{fmt_clock(s_["clockMin"]).upper()}</text>')
# the site, and the lots the claim is about
site = next(h for h in holdings if h.get('site'))
add(f'<path d="{mp.path(site["rings"])}" fill="none" stroke="{INK}" stroke-width="0.9" stroke-linejoin="round"/>')
focus_h = [h for h in holdings if h['id'] in focus_ids]
MARK_FOCUS = cfg['focus'].get('mark', True)   # the claim's lots outlined and named on the plans, or left plain
if MARK_FOCUS:
    add(f'<g fill="none" stroke="{FOCUS}" stroke-width="1.1" stroke-linejoin="round">' + ''.join(f'<path d="{mp.path(h["rings"])}"/>' for h in focus_h) + '</g>')
S.extend(street_labels(mp, fill=INK))
# the group's buildings named, with their height (the name dropped where it will not fit the building)
NAMES = cfg['casters'].get('names', {})
for g in sorted(group, key=lambda g: -g['heightM']):
    if g['heightM'] < cfg['casters'].get('labelOverM', 12) or g['builtSqm'] < 60:
        continue
    X, Y = mp.X(g['at'][0]), mp.Y(g['at'][1])
    if not (6 < X < MAPW - 6 and 6 < Y < MAPH - 6):
        continue
    name = NAMES.get(g['address'], g['address'].split(' ')[0].replace('-', '–'))
    text = f'{name} · {g["heightM"]:.0f} m'
    if ACCENT:
        # a solid violet tag, white type: legible on the reds and the blues alike
        w = 0.56 * 2.3 * len(text) + 2.4
        add(f'<rect x="{X - w / 2:.2f}" y="{Y - 2.1:.2f}" width="{w:.2f}" height="4.2" rx="2.1" fill="{CASTER}"/>'
            f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="2.3" font-weight="700" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">{H.escape(text)}</text>')
    else:
        # the address and height in ink, as the street names are
        add(f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="2.4" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">{H.escape(text)}</text>')
# the hours on each lot of the block
for h in rows:
    st = h['stats']
    if st['sqm'] < 30:
        continue
    A = sum(area(r) for r in h['rings'])
    lx = sum(area(r) * centroid(r)[0] for r in h['rings']) / A
    ly = sum(area(r) * centroid(r)[1] for r in h['rings']) / A
    if not any(inside((lx, ly), r) for r in h['rings']):
        lx, ly = label_point(h['rings'])
    X, Y = mp.X(lx), mp.Y(ly)
    v = st['shadowH']
    txt = f'{v:.1f}'
    add(f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="{HOURS_FS}" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">{txt}</text>')
# the claim's lots, named
fx = [mp.X(p[0]) for h in focus_h for r in h['rings'] for p in r]; fy = [mp.Y(p[1]) for h in focus_h for r in h['rings'] for p in r]
lx, ly = max(fx) + 2.5, min(fy) + 3
if MARK_FOCUS:
    add(f'<text x="{lx:.2f}" y="{ly:.2f}" font-size="3.0" font-weight="700" fill="{INK}">{H.escape(cfg["focus"]["name"].upper())}</text>')
add('</g>')

# -- the panel
PX, PW_ = 298, 410
y = 24
add(f'<text x="{PX}" y="{y}" font-size="8.6" font-weight="700" fill="{INK}">{H.escape(cfg["title"])}</text>')
y += 8
add(f'<text x="{PX}" y="{y}" font-size="4.0" fill="{INK}">{H.escape(cfg["subtitle"])}</text>')
y += 5.2
span = f'{fmt_clock(steps[0]["clockMin"] - sun["stepMin"] / 2)} and {fmt_clock(steps[-1]["clockMin"] + sun["stepMin"] / 2)}'
sub = (f'Hours in shadow on the ground, {span.replace(" and ", " to ")}, mid-winter. Each building casts its shadow and, as glass, '
       f'lets the others’ through to its own lot.' if GLASS else
       f'Hours in shadow on roofs and open ground, {span.replace(" and ", " to ")}, mid-winter, every building as it stands.')
for line in wrap(sub, 74):
    add(f'<text x="{PX}" y="{y}" font-size="3.0" fill="{MUTED}">{H.escape(line)}</text>'); y += 4.0
y += 5
fg = fig['focus']
figs = [(f'{fg["meanShadowH"]:.1f} h', f'in shadow at {cfg["focus"]["name"]}', f'(the block: {fig["meanShadowH"]:.1f} h of 6)'),
        (f'{fg["groupCastH"]:.1f} h', f'of it under the shadow', f'of the {cas["name"]}'),
        (f'{100 * fig["groupCastShareOfShadow"]:.0f} %', 'of all shadow on the block', f'is {cas["short"]} shadow')]
for i, (v, a, b) in enumerate(figs):
    x = PX + i * 38
    add(f'<text x="{x}" y="{y + 9}" font-size="10.5" font-weight="700" fill="{INK}">{H.escape(v)}</text>'
        f'<text x="{x}" y="{y + 14.5}" font-size="2.7" fill="{MUTED}">{H.escape(a)}</text><text x="{x}" y="{y + 17.9}" font-size="2.7" fill="{MUTED}">{H.escape(b)}</text>')
y += 26
add(f'<line x1="{PX}" y1="{y}" x2="{PW_}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
y += 8
if VECTOR:
    add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Shadow at each hour, 9 am to 3 pm, laid one over another</text>')
    y += 3.5
    n_l = len(hourly); sw = (PW_ - PX) / n_l
    for i in range(n_l):
        op = 1 - (1 - SHADE_OP) ** (i + 1)
        add(f'<rect x="{PX + i * sw:.2f}" y="{y}" width="{sw:.2f}" height="5" fill="{SHADE}" fill-opacity="{op:.3f}"/>'
            f'<text x="{PX + i * sw + sw / 2:.2f}" y="{y + 8.6}" font-size="2.7" fill="{INK}" text-anchor="middle">{i + 1}</text>')
    add(f'<text x="{PX}" y="{y + 13.4}" font-size="2.6" fill="{MUTED}">of the {n_l} hours in shadow: the darker, the more shadowed</text>')
    y += 19
else:
    add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Hours in shadow, 9 am to 3 pm</text>')
    y += 3.5
sw = (PW_ - PX) / 7
for i, (c, n) in enumerate(zip(RAMP, ['0', '< 1', '1–2', '2–3', '3–4', '4–5', '5–6']) if not VECTOR else []):
    add(f'<rect x="{PX + i * sw:.2f}" y="{y}" width="{sw:.2f}" height="5" fill="{c}"/>'
        f'<text x="{PX + i * sw + sw / 2:.2f}" y="{y + 8.6}" font-size="2.7" fill="{INK}" text-anchor="middle">{n}</text>')
if not VECTOR:
    tx = PX + THRESHOLD_CLASS * sw
    add(f'<line x1="{tx:.2f}" y1="{y - 1.5}" x2="{tx:.2f}" y2="{y + 15}" stroke="{INK}" stroke-width="0.4"/>'
        f'<text x="{tx - 1.2:.2f}" y="{y + 13.6}" font-size="2.6" fill="{INK}" text-anchor="end">2 h of sun or more: fit to develop</text>'
        f'<text x="{tx + 1.2:.2f}" y="{y + 13.6}" font-size="2.6" font-weight="700" fill="{RAMP[-1]}">too little sun</text>')
    y += 19
outline_names = ', '.join(fmt_clock(m) for m in OUTLINE_AT)
sym = ([('building', 'Buildings')] if VECTOR else []) + ([('tiles', 'Building the map lacks, read off the 3D tiles')] if VECTOR and tile_rings else []) + ([('hand', 'Building added by hand')] if VECTOR and hand_rings else []) + ([('caster', f'{cas["name"]}, their height')] if ACCENT or not VECTOR else []) + (
      [('outline', f'Their shadow at {outline_names}')] if VECTOR and ACCENT else []) + ([('focus', cfg['focus']['name'])] if MARK_FOCUS else []) + [
       ('site', 'Subject site, 70–76 Riley Street'), ('badge', 'Average hours in shadow on the holding' + ('’s ground' if GLASS else ''))]
for kind, text in sym:
    if kind == 'hand':
        add(f'<rect x="{PX + 0.2}" y="{y + 0.2}" width="8.6" height="5.0" fill="{BUILDING}" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 2:.2f}" stroke-dasharray="0.25 0.45" stroke-linecap="round"/>')
    elif kind == 'tiles':
        add(f'<rect x="{PX + 0.2}" y="{y + 0.2}" width="8.6" height="5.0" fill="{BUILDING}" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 1.6:.2f}" stroke-dasharray="0.9 0.6"/>')
    elif kind == 'building':
        add(f'<rect x="{PX + 0.1}" y="{y + 0.1}" width="8.8" height="5.2" fill="{BUILDING}" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W}"/>')
    elif kind == 'outline':
        add(f'<path d="M{PX + 0.4},{y + 4.8} L{PX + 3},{y + 0.8} L{PX + 8.6},{y + 1.8} L{PX + 7.4},{y + 5}" fill="none" stroke="{CASTER}" stroke-width="0.45"/>')
    elif kind == 'caster' and VECTOR:
        add(f'<rect x="{PX}" y="{y}" width="9" height="5.4" fill="{GROUP_FILL}"/>'
            f'<rect x="{PX + 14}" y="{y + 0.6}" width="13" height="4.2" rx="2.1" fill="{CASTER}"/><text x="{PX + 20.5}" y="{y + 2.75}" font-size="2.3" font-weight="700" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">17 m</text>')
    elif kind == 'caster':
        add(f'<rect x="{PX + 0.4}" y="{y + 0.4}" width="8.2" height="4.6" fill="{RAMP[1]}" stroke="{CASTER}" stroke-width="0.7"/>'
            f'<rect x="{PX + 14}" y="{y + 0.6}" width="13" height="4.2" rx="2.1" fill="{CASTER}"/><text x="{PX + 20.5}" y="{y + 2.75}" font-size="2.3" font-weight="700" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">17 m</text>')
    elif kind == 'focus':
        add(f'<rect x="{PX + 0.5}" y="{y + 0.5}" width="8" height="4.4" fill="{"#FFFFFF" if VECTOR else RAMP[4]}" stroke="{FOCUS}" stroke-width="1"/>')
    elif kind == 'site':
        add(f'<rect x="{PX + 0.5}" y="{y + 0.5}" width="8" height="4.4" fill="{"#FFFFFF" if VECTOR else RAMP[2]}" stroke="{INK}" stroke-width="0.9"/>')
    else:
        add(f'<text x="{PX + 4.5}" y="{y + 2.75}" font-size="{HOURS_FS}" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">4.2</text>')
    add(f'<text x="{PX + (30 if kind == "caster" else 12)}" y="{y + 3.9}" font-size="3.1" fill="{INK}">{H.escape(text)}</text>')
    y += 7
y += 1
add(f'<line x1="{PX}" y1="{y}" x2="{PW_}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
y += 8
# the claim's lots, one by one
add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">{H.escape(cfg["focus"]["name"])}: hours in shadow</text>')
y += 5.5
cols = [(PX + 50, 'in all'), (PX + 80, f'under {cas["short"]} shadow'), (PW_, f'only from {cas["short"]}')]
for x, t in cols:
    add(f'<text x="{x}" y="{y}" font-size="2.5" fill="{MUTED}" text-anchor="end">{H.escape(t)}</text>')
y += 4.6
order = [h for a in cfg['focus']['addresses'] for h in rows if h['addresses'][0] == a]
for h in order:
    st = h['stats']
    add(f'<text x="{PX}" y="{y}" font-size="2.9" fill="{INK}">{H.escape(", ".join(title_addr(a) for a in h["addresses"]))}</text>'
        f'<text x="{cols[0][0]}" y="{y}" font-size="2.9" fill="{INK}" text-anchor="end">{st["shadowH"]:.1f}</text>'
        f'<text x="{cols[1][0]}" y="{y}" font-size="2.9" font-weight="700" fill="{ACC}" text-anchor="end">{st["castH"]:.1f}</text>'
        f'<text x="{cols[2][0]}" y="{y}" font-size="2.9" fill="{INK}" text-anchor="end">{st["netH"]:.1f}</text>')
    y += 4.5
add(f'<line x1="{PX}" y1="{y - 2.6}" x2="{PW_}" y2="{y - 2.6}" stroke="#D9D7D2" stroke-width="0.2"/>')
y += 1.2
add(f'<text x="{PX}" y="{y}" font-size="2.9" font-weight="700" fill="{INK}">All of them, by area</text>'
    f'<text x="{cols[0][0]}" y="{y}" font-size="2.9" font-weight="700" fill="{INK}" text-anchor="end">{fg["meanShadowH"]:.1f}</text>'
    f'<text x="{cols[1][0]}" y="{y}" font-size="2.9" font-weight="700" fill="{ACC}" text-anchor="end">{fg["groupCastH"]:.1f}</text>'
    f'<text x="{cols[2][0]}" y="{y}" font-size="2.9" font-weight="700" fill="{INK}" text-anchor="end">{fg["groupNetH"]:.1f}</text>')
y += 5.2
verdict = ('below' if fg['meanSunH'] < 2 <= fg['sunWithoutH'] else 'and would be below' if fg['sunWithoutH'] < 2 else 'above')
add(f'<text x="{PX}" y="{y}" font-size="2.9" font-weight="700" fill="{INK}">{fg["meanSunH"]:.1f} h of sun today, {fg["sunWithoutH"]:.1f} h without the {H.escape(cas["name"])}:</text>')
y += 3.9
add(f'<text x="{PX}" y="{y}" font-size="2.9" font-weight="700" fill="{INK}">' + H.escape(
    f'they put {cfg["focus"]["name"]} under the 2-hour line.' if verdict == 'below' else
    f'{cfg["focus"]["name"]} is under the 2-hour line with or without them.' if fg['sunWithoutH'] < 2 else
    f'{cfg["focus"]["name"]} keeps 2 hours with them.') + '</text>')
y += 4.6
for line in wrap(f'“Only from” is shadow that would go if the {cas["name"]} were taken down; the rest of their shadow falls where something else shades too. '
                 f'{100 * fg["share2hNow"]:.0f} % of this land has 2 hours of sun or more today, {100 * fg["share2hWithout"]:.0f} % would without them.', 80):
    add(f'<text x="{PX}" y="{y}" font-size="2.6" fill="{MUTED}">{H.escape(line)}</text>'); y += 3.4
y += 3
add(f'<line x1="{PX}" y1="{y}" x2="{PW_}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
y += 8
# north, scale and the method
fy_ = PH_ = 297
fy_ = 297 - 41
add(f'<g transform="translate({PX + 4} {fy_ + 1})"><path d="M0,-6 L3,4 L0,2.2 L-3,4 Z" fill="{INK}"/>'
    f'<text x="0" y="9.2" font-size="3.2" font-weight="700" fill="{INK}" text-anchor="middle">N</text></g>')
bar = [0, 10, 20, 50]
x0b = PX + 16
for i in range(len(bar) - 1):
    add(f'<rect x="{x0b + bar[i] * mp.mm:.2f}" y="{fy_}" width="{(bar[i + 1] - bar[i]) * mp.mm:.2f}" height="1.6" fill="{INK if i % 2 == 0 else "#FFFFFF"}" stroke="{INK}" stroke-width="0.25"/>')
for v in bar:
    add(f'<text x="{x0b + v * mp.mm:.2f}" y="{fy_ + 5.4}" font-size="2.6" fill="{INK}" text-anchor="middle">{v}{" m" if v == bar[-1] else ""}</text>')
add(f'<text x="{x0b}" y="{fy_ + 10.4}" font-size="2.6" fill="{MUTED}">1:{SCALE_A} at A3</text>')
SRC = {'osm': 'OpenStreetMap', 'overture': 'Overture Maps'}.get(VEC.get('source'), 'the mapped')
method = ((f'Shadows cast from the buildings as {SRC} outlines them, each at its height off Google’s 3D tiles (meshes to '
           f'{meta["errorM"]:.0f} m), a tower in its 3 m steps, with what the tiles hold and the map lacks added (dashed), onto the ground and onto every lower roof, by the sun on ') if MODEL == 'footprints' else
          (f'Shadows cast from the buildings{" and trees" if TREES else ""} as Google’s 3D tiles model them (a surface of heights a metre apart, '
           f'meshes to {meta["errorM"]:.0f} m), on the ground from the NSW 5 m elevation model, by the sun on ')) + (
          f'{int(cfg["date"][2])} June, Sydney standard time, every {sun["stepMin"]} minutes. ' + (
          'Shadow is measured on the ground: each lot’s own buildings are taken as glass, casting their shadow on the '
          'others but letting theirs through, so each lot reads as if cleared to build on' + (
          f' ({cfg["focus"]["name"]} as one site)' if cfg['focus'].get('asOneSite') else '') +
          f'; buildings alone cast, trees and anything under {LOW_M:g} m (fences, cars) do not. ' if GLASS else
          'Shadow is measured on roofs and open ground as seen from above; walls and windows are not counted' + (
          '. ' if TREES else f'; buildings alone cast, trees and anything under {LOW_M:g} m (fences, cars) do not. ')) + f'The {cas["name"]} are {cas.get("definition", "every building whose address matches")}' + (
          '' if 'addresses' in cas else f' within {cas.get("reachM", 320)} m') + f'; “only from” them is the shadow that goes when they are taken down. Read {own["date"]}.')
yy = 297 - 25
for line in wrap(method, 82):
    add(f'<text x="{PX}" y="{yy}" font-size="2.25" fill="{MUTED}">{H.escape(line)}</text>'); yy += 3.0
add(f'<line x1="{MAPW}" y1="0" x2="{MAPW}" y2="297" stroke="#D9D7D2" stroke-width="0.3"/>')
add('</svg>')
open(f'{OUT}/shadow.html', 'w').write(sheet('\n'.join(S), cfg['title']))

# ======== sheet 2: the shadows hour by hour
S = svg_open()
add = S.append
n_h = len(hourly)
cols_n, rows_n = 4, 2
gx0, gy0, gw, gh, gap = 8, 30, 98, 124, 4
scale_b = cfg.get('scaleHours', 2500)
for i, (s, a, o, netm) in enumerate(hourly):
    col, row = i % cols_n, i // cols_n
    fx_, fy_ = gx0 + col * (gw + gap), gy0 + row * (gh + gap + 6)
    m2 = Map(fx_, fy_, gw, gh - 12, scale_b, WCX, WCY - 10)
    add(f'<clipPath id="h{i}"><rect x="{fx_}" y="{fy_}" width="{gw}" height="{gh - 12}"/></clipPath><g clip-path="url(#h{i})">')
    add(f'<rect x="{fx_}" y="{fy_}" width="{gw}" height="{gh - 12}" fill="#FFFFFF"/>')
    add(f'<path d="{m2.path(bld_rings)}" fill="{BUILDING}" fill-rule="evenodd"/>')
    add(f'<path d="{m2.path(grp_rings)}" fill="{GROUP_FILL}" fill-rule="evenodd"/>')
    add(f'<path d="{m2.path(shadow_rings[i][1])}" fill="{SHADE}" fill-opacity="0.42" fill-rule="evenodd"/>')
    add(f'<path d="{m2.path(map_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.1" stroke-linejoin="round"/>')
    add(f'<path d="{m2.path(tile_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.14" stroke-dasharray="0.6 0.4" stroke-linejoin="round"/>')
    add(f'<path d="{m2.path(hand_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.16" stroke-dasharray="0.2 0.35" stroke-linecap="round" stroke-linejoin="round"/>')
    add(f'<path d="{m2.path(group_shadow.get(s["clockMin"], []))}" fill="none" stroke="{CASTER}" stroke-width="0.35" stroke-linejoin="round"/>')
    add(f'<g fill="none" stroke="{INK}" stroke-opacity="0.25" stroke-width="0.08">' + ''.join(f'<polygon points="{m2.pts(r)}"/>' for r in lot_rings) + '</g>')
    add(f'<path d="{m2.path([r for h in holdings for r in h["rings"]])}" fill="none" stroke="{INK}" stroke-width="0.12" stroke-opacity="0.6"/>')
    if MARK_FOCUS:
        add(f'<g fill="none" stroke="{FOCUS}" stroke-width="0.7">' + ''.join(f'<path d="{m2.path(h["rings"])}"/>' for h in focus_h) + '</g>')
    add(f'<path d="{m2.path(site["rings"])}" fill="none" stroke="{INK}" stroke-width="0.6"/>')
    add('</g>')
    add(f'<rect x="{fx_}" y="{fy_}" width="{gw}" height="{gh - 12}" fill="none" stroke="#D9D7D2" stroke-width="0.25"/>')
    sa, sn, so = float(a[receiving].mean()), float(netm[receiving].mean()), float(o[receiving].mean())
    fa, fn = float(a[focus].mean()), float(netm[focus].mean())
    add(f'<text x="{fx_}" y="{fy_ + gh - 6.5}" font-size="4.2" font-weight="700" fill="{INK}">{fmt_clock(s["clockMin"])}</text>'
        f'<text x="{fx_ + gw}" y="{fy_ + gh - 6.5}" font-size="2.5" fill="{MUTED}" text-anchor="end">sun {s["altitudeDeg"]:.0f}° up, {s["azimuthDeg"]:.0f}° from north</text>'
        f'<text x="{fx_}" y="{fy_ + gh - 1.8}" font-size="2.6" fill="{INK}">In shadow: block {100 * sa:.0f} % ({100 * so:.0f} % {H.escape(cas["short"])}) · {H.escape(cfg["focus"]["name"])} {100 * fa:.0f} % ({100 * float(o[focus].mean()):.0f} % {H.escape(cas["short"])})</text>')
# the eighth cell: the legend and the day's figures
i = n_h
col, row = i % cols_n, i // cols_n
lx, ly = gx0 + col * (gw + gap) + 2, gy0 + row * (gh + gap + 6) + 6
leg = [(BUILDING, 1.0, 'Buildings'), (GROUP_FILL, 1.0, f'{cas["name"]}'), (SHADE, 0.42, 'Shadow')]
for c, op, t in leg:
    edge = f' stroke="{OUTLINE_INK}" stroke-width="0.12"' if t == 'Buildings' else ''
    add(f'<rect x="{lx}" y="{ly}" width="8" height="4.8" fill="{c}" fill-opacity="{op}"{edge}/><text x="{lx + 11}" y="{ly + 3.6}" font-size="3.0" fill="{INK}">{H.escape(t)}</text>')
    ly += 7
add(f'<path d="M{lx + 0.4},{ly + 4.4} L{lx + 2.6},{ly + 0.8} L{lx + 7.6},{ly + 1.6} L{lx + 6.6},{ly + 4.6}" fill="none" stroke="{CASTER}" stroke-width="0.45"/>'
    f'<text x="{lx + 11}" y="{ly + 3.6}" font-size="3.0" fill="{INK}">The shadow of the {H.escape(cas["name"])}</text>')
ly += 7
if MARK_FOCUS:
    add(f'<rect x="{lx + 0.4}" y="{ly + 0.4}" width="7.2" height="4" fill="none" stroke="{FOCUS}" stroke-width="0.8"/><text x="{lx + 11}" y="{ly + 3.6}" font-size="3.0" fill="{INK}">{H.escape(cfg["focus"]["name"])}</text>')
    ly += 7
add(f'<rect x="{lx + 0.4}" y="{ly + 0.4}" width="7.2" height="4" fill="none" stroke="{INK}" stroke-width="0.7"/><text x="{lx + 11}" y="{ly + 3.6}" font-size="3.0" fill="{INK}">Subject site</text>')
ly += 11
for line in wrap(f'Over the day, the {cas["name"]} cast {fig["groupCastH"]:.1f} hours of shadow on the average square metre of the block; '
                 f'{fig["groupNetH"]:.1f} hours of it falls where nothing else would shade. '
                 f'{cfg["focus"]["name"]} is in shadow {fg["meanShadowH"]:.1f} of the 6 hours; for {fg["groupCastH"]:.1f} of them it lies under the {cas["name"]}’ shadow, '
                 f'and {fg["groupNetH"]:.1f} hours would be sun without them.', 52):
    add(f'<text x="{lx}" y="{ly}" font-size="2.8" fill="{INK}">{H.escape(line)}</text>'); ly += 3.8
ly += 3
add(f'<text x="{lx}" y="{ly}" font-size="2.5" fill="{MUTED}">Each plan 1:{scale_b} at A3, north up.</text>')
add(f'<text x="8" y="16" font-size="8.0" font-weight="700" fill="{INK}">Shadows hour by hour, {int(cfg["date"][2])} June</text>'
    f'<text x="8" y="23" font-size="3.6" fill="{INK}">{H.escape(cfg["subtitle"])} — the {H.escape(cas["name"])} in violet, their shadow outlined</text>')
ly += 6
for line in wrap(method, 62):
    add(f'<text x="{lx}" y="{ly}" font-size="2.2" fill="{MUTED}">{H.escape(line)}</text>'); ly += 2.9
add('</svg>')
open(f'{OUT}/shadow-hours.html', 'w').write(sheet('\n'.join(S), 'Shadows hour by hour'))

# ======== the panel: the hours for a page's own frame, at its size, no title or legend (the page has its own)
# seven plans and the day together in a 4 x 2 grid, cropped to the towers, the site and Crown Street, each with
# its time large and a bar of the claim's lots in shadow, the towers' share of it in violet
PANEL = cfg.get('panel')
if PANEL and VECTOR:
    PWm, PHm = PANEL.get('widthMm', 294), PANEL.get('heightMm', 187)
    pc, pr = PANEL.get('cols', 4), PANEL.get('rows', 2)
    gapx, gapy, capH = PANEL.get('gapMm', 3.5), PANEL.get('rowGapMm', 4), PANEL.get('captionMm', 9)
    cw = (PWm - gapx * (pc - 1)) / pc
    ch = (PHm - gapy * (pr - 1)) / pr - capH
    # the crop: a box in the surface's frame (metres east and north of its centre) the plans fill, or by default the
    # towers, the site and the claim's lots with a margin; the scale follows from the cell
    # `focus: "interest"`: the plans framed on the ownership file's area of interest, its outline drawn red and dashed
    # as the ownership sheet draws it and the rest a little paler, each hour's figures for it; else on the claim's lots
    P_INT = []
    if PANEL.get('focus') == 'interest' and MODEL == 'footprints':
        P_INT = [h for h in holdings if any(a in (own.get('interest') or {}).get('addresses', []) for a in h['addresses'])]
    if P_INT:
        _close, _grow = PANEL.get('bridgeM', 24.0), 3.0
        _g = g_union([Polygon(r).buffer(0) for h in P_INT for r in h['rings'] if len(r) >= 3])
        _g = _g.buffer(_close, join_style=2, mitre_limit=3).buffer(-_close, join_style=2, mitre_limit=3).buffer(_grow, join_style=2, mitre_limit=3).simplify(0.3)
        int_rings = [list(q.exterior.coords)[:-1] for q in polys_of(_g)]
        int_ids = {h['id'] for h in P_INT}
        p_focus = np.isin(ids, list(int_ids)) & ~gmask
        p_name = PANEL.get('focusName', 'Area of interest')
    else:
        int_rings, p_focus, p_name = [], focus, cfg['focus']['name']
    if 'box' in PANEL:
        bx0, by0, bx1, by1 = PANEL['box']
    else:
        if int_rings:
            # across, the area of interest and a margin; up, as far as the group's buildings, so they stay in the frame
            ip_ = [p_ for r in int_rings for p_ in r]
            bx0, bx1 = min(p_[0] for p_ in ip_) - 12, max(p_[0] for p_ in ip_) + 12
            by0 = min(p_[1] for p_ in ip_) - 12
            by1 = max(max(p_[1] for p_ in ip_) + 12, max(p_[1] for g in tall for r in g['rings'] for p_ in r) + 6)
        else:
            pts_ = [p_ for g in tall for r in g['rings'] for p_ in r] + [p_ for h in focus_h + [site] for r in h['rings'] for p_ in r]
            bx0, bx1 = min(p_[0] for p_ in pts_) - 15, max(p_[0] for p_ in pts_) + 15
            by0, by1 = min(p_[1] for p_ in pts_) - 15, max(p_[1] for p_ in pts_) + 10
    sc = max((bx1 - bx0) * 1000 / cw, (by1 - by0) * 1000 / ch)
    sc = math.ceil(sc / 100) * 100
    pcx, pcy = (bx0 + bx1) / 2, (by0 + by1) / 2
    if PANEL.get('scale', 0) > sc:
        # drawn smaller than it need be: the frame slides towards the group as far as it can with the area of
        # interest (or the focus) still in it, `marginM` clear of the edge
        sc = PANEL['scale']
        W_, H_ = cw * sc / 1000, ch * sc / 1000
        fp_ = [p_ for r in (int_rings or [r for h in focus_h for r in h['rings']]) for p_ in r]
        gp_ = [p_ for g in tall for r in g['rings'] for p_ in r] or fp_
        mg_ = PANEL.get('marginM', 8)
        ax0, ax1 = min(p_[0] for p_ in fp_), max(p_[0] for p_ in fp_)
        ay0, ay1 = min(p_[1] for p_ in fp_), max(p_[1] for p_ in fp_)
        ux = (min(ax0, min(p_[0] for p_ in gp_)) + max(ax1, max(p_[0] for p_ in gp_))) / 2
        uy = (min(ay0, min(p_[1] for p_ in gp_)) + max(ay1, max(p_[1] for p_ in gp_))) / 2
        pcx = min(max(ux, ax1 + mg_ - W_ / 2), ax0 - mg_ + W_ / 2)
        pcy = min(max(uy, ay1 + mg_ - H_ / 2), ay0 - mg_ + H_ / 2)
    P_ = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PWm} {PHm}" font-family="{FONT}">', f'<rect width="{PWm}" height="{PHm}" fill="#FFFFFF"/>']
    pa = P_.append
    BAR_W = cw * 0.42

    def plan(k, fx_, fy_, shade_sets, outline=None):
        m3 = Map(fx_, fy_, cw, ch, sc, pcx, pcy)
        pa(f'<clipPath id="p{k}"><rect x="{fx_:.2f}" y="{fy_:.2f}" width="{cw:.2f}" height="{ch:.2f}"/></clipPath><g clip-path="url(#p{k})">')
        pa(f'<rect x="{fx_:.2f}" y="{fy_:.2f}" width="{cw:.2f}" height="{ch:.2f}" fill="#FFFFFF"/>')
        pa(f'<path d="{m3.path(bld_rings)}" fill="{BUILDING}" fill-rule="evenodd"/>')
        pa(f'<path d="{m3.path(grp_rings)}" fill="{GROUP_FILL}" fill-rule="evenodd"/>')
        for rings_, op in shade_sets:
            pa(f'<path d="{m3.path(rings_)}" fill="{SHADE}" fill-opacity="{op}" fill-rule="evenodd"/>')
        pa(f'<path d="{m3.path(map_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.1" stroke-linejoin="round"/>')
        pa(f'<path d="{m3.path(tile_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.13" stroke-dasharray="0.5 0.35" stroke-linejoin="round"/>')
        pa(f'<path d="{m3.path(hand_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.15" stroke-dasharray="0.18 0.3" stroke-linecap="round" stroke-linejoin="round"/>')
        if outline:
            pa(f'<path d="{m3.path(outline)}" fill="none" stroke="{CASTER}" stroke-width="0.35" stroke-linejoin="round"/>')
        if int_rings:
            pa(f'<path d="M{fx_:.2f},{fy_:.2f} h{cw:.2f} v{ch:.2f} h{-cw:.2f} Z {m3.path(int_rings)}" fill="#FFFFFF" fill-opacity="{PANEL.get("fade", 0.4)}" fill-rule="evenodd"/>')
        pa(f'<path d="{m3.path(site["rings"])}" fill="none" stroke="{INK}" stroke-width="0.55" stroke-linejoin="round"/>')
        if int_rings:
            pa(f'<path d="{m3.path(int_rings)}" fill="none" stroke="#D7261E" stroke-width="0.5" stroke-dasharray="2.0 1.1" stroke-linejoin="round"/>')
        # the group's storeys (`casters.storeys`, or the height over 3.2 m; `storeysEstimated` marks them ≈) and height
        for g in tall if PANEL.get('storeys', True) else []:
            X_, Y_ = m3.X(g['at'][0]), m3.Y(g['at'][1])
            if not (fx_ + 4 < X_ < fx_ + cw - 4 and fy_ + 3 < Y_ < fy_ + ch - 3):
                continue
            n_ = cas.get('storeys', {}).get(g['address'])
            est_ = n_ is None or cas.get('storeysEstimated', False)
            n_ = n_ if n_ is not None else round(g['heightM'] / 3.2)
            pa(f'<text x="{X_:.2f}" y="{Y_ - 0.9:.2f}" font-size="1.7" font-weight="700" fill="{INK}" text-anchor="middle">{"≈ " if est_ else ""}{n_} storeys</text>'
               f'<text x="{X_:.2f}" y="{Y_ + 1.3:.2f}" font-size="1.7" fill="{INK}" text-anchor="middle">{g["heightM"]:.0f} m</text>')
        pa('</g>')
        pa(f'<rect x="{fx_:.2f}" y="{fy_:.2f}" width="{cw:.2f}" height="{ch:.2f}" fill="none" stroke="#D9D7D2" stroke-width="0.2"/>')

    def bar(x, y, total, part, w=BAR_W):
        pa(f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="1.8" fill="#ECEBE8"/>'
           f'<rect x="{x:.2f}" y="{y:.2f}" width="{w * total:.2f}" height="1.8" fill="{SHADE}" fill-opacity="0.55"/>'
           f'<rect x="{x:.2f}" y="{y:.2f}" width="{w * part:.2f}" height="1.8" fill="{CASTER}"/>')

    for k, (s_, a_, o_, n_) in enumerate(hourly):
        col, row = k % pc, k // pc
        fx_, fy_ = col * (cw + gapx), row * (ch + capH + gapy)
        plan(k, fx_, fy_, [(shadow_rings[k][1], 0.42)], group_shadow.get(s_['clockMin'], []))
        ty = fy_ + ch + 4.6
        fa_, fo_ = float(a_[p_focus].mean()), float(o_[p_focus].mean())
        pa(f'<text x="{fx_:.2f}" y="{ty:.2f}" font-size="4.2" font-weight="700" fill="{INK}">{fmt_clock(s_["clockMin"])}</text>')
        bx = fx_ + cw - BAR_W
        bar(bx, ty - 3.2, fa_, fo_)
        pa(f'<text x="{fx_ + cw:.2f}" y="{ty + 2.6:.2f}" font-size="2.2" fill="{MUTED}" text-anchor="end">{H.escape(p_name)} {100 * fa_:.0f} % in shadow, {100 * fo_:.0f} % {H.escape(cas["short"])}</text>')
    # the last cell: the day together, every hour laid over the last
    k = len(hourly)
    col, row = k % pc, k // pc
    fx_, fy_ = col * (cw + gapx), row * (ch + capH + gapy)
    plan(k, fx_, fy_, [(rings_, SHADE_OP * 1.6) for s_, rings_ in shadow_rings])
    ty = fy_ + ch + 4.6
    pa(f'<text x="{fx_:.2f}" y="{ty:.2f}" font-size="4.2" font-weight="700" fill="{INK}">9 am – 3 pm</text>')
    nl = len(shadow_rings); sw_ = BAR_W / nl; bx = fx_ + cw - BAR_W
    for j in range(nl):
        pa(f'<rect x="{bx + j * sw_:.2f}" y="{ty - 3.2:.2f}" width="{sw_:.2f}" height="1.8" fill="{SHADE}" fill-opacity="{1 - (1 - SHADE_OP * 1.6) ** (j + 1):.3f}"/>')
    pa(f'<text x="{fx_ + cw:.2f}" y="{ty + 2.6:.2f}" font-size="2.2" fill="{MUTED}" text-anchor="end">every hour laid together: the darker, the more hours</text>')
    pa('</svg>')
    open(f'{OUT}/shadow-hours-panel.html', 'w').write(
        '<!doctype html><html><head><meta charset="utf-8"><title>Shadows hour by hour, panel</title><style>'
        f'@page{{size:{PWm}mm {PHm}mm;margin:0}}html,body{{margin:0;background:#fff}}'
        f'svg{{display:block;width:100vw;height:100vh}}@media print{{svg{{width:{PWm}mm;height:{PHm}mm}}}}'
        '</style></head><body>' + '\n'.join(P_) + '</body></html>')
    json.dump({'widthMm': PWm, 'heightMm': PHm, 'scale': sc}, open(f'{OUT}/shadow-hours-panel.json', 'w'))

# ======== the sun on the height-of-buildings plane: where the file asks (`plane`), a level plane over each lot of the
# area of interest at the height the LEP allows it with the in-fill affordable housing bonus (its height of building,
# off the NSW planning map, times `uplift`, 1.3 for the 30 %), over the ground the lot stands on, and the sun on it
# 9 am to 3 pm with and without the named group: what a building built to that height would get on its roof, and what
# the group takes from it. What casts is what stands outside the area of interest; the plane itself casts nothing.
PLANE = cfg.get('plane')
if PLANE and MODEL == 'footprints':
    from shapely.geometry import Point
    LAYERS['hob'] = 'https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/5'
    UPLIFT = PLANE.get('uplift', 1.3)
    # `heightM`: the plane at that height over the ground everywhere in place of the LEP's; 0 reads the ground itself,
    # the area cleared of its buildings, everything outside it standing
    FIXED_M = PLANE.get('heightM')
    GROUND = FIXED_M is not None and float(FIXED_M) == 0
    PW = 'ground' if GROUND else 'plane'
    TIER_SAY = f'{cfg.get("tierM", 3):g} m'      # the towers' steps, as shadow_study.ts cut them
    PLANE_EPS_M = PLANE.get('epsM', 0.5)        # how far over the plane a building must stand to shade it
    RES = PLANE.get('cellM', 0.5)               # the heatmap's cell
    LORIKEET = ['#141B70', '#3440BC', '#8590EE', '#4F9A1E', '#FFE04A', '#FFA01E', '#FF5A3D']   # the yield study's bands
    BAND_NAMES = ['none', 'under 1 h', '1–2 h', '2–3 h', '3–4 h', '4–5 h', '5 h and over']
    # `"palette": "shadow"`: the hours drawn as the shadow maps draw them, one colour laid on for every hour in shadow,
    # continuous, in place of the seven bands
    PALETTE = PLANE.get('palette', 'bands')
    SHADE_PER_H = PLANE.get('shadePerHour', 0.18)
    LIGHT_TEXT = {0, 1, 2, 3}                   # white type on the dark bands, ink on the light

    def geom_polys(g):
        ps = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
        return [Polygon([xy(*p) for p in poly[0]], [[xy(*p) for p in r] for r in poly[1:]]).buffer(0) for poly in ps]

    hob_zones = []
    for f in fetch('hob')['features']:
        p = f['properties']
        if p.get('MAX_B_H') and str(p.get('UNITS', '')).strip() == 'm':
            hob_zones += [(q, float(p['MAX_B_H'])) for q in geom_polys(f['geometry']) if not q.is_empty]
    area_addrs = PLANE.get('addresses') or (own.get('interest') or {}).get('addresses', [])
    area_h = [h for h in holdings if any(a in area_addrs for a in h['addresses'])]
    for h in area_h:
        h['poly'] = g_union([Polygon(r).buffer(0) for r in h['rings'] if len(r) >= 3])
    area_poly = g_union([h['poly'] for h in area_h])
    # `hobM`: one height of building over the whole area in place of the map's zones, so that the plane does not step
    # where the control does
    if PLANE.get('hobM'):
        hob_zones = [(area_poly.buffer(5, join_style=2), float(PLANE['hobM']))]
    if FIXED_M is not None:
        hob_zones, UPLIFT = [(area_poly.buffer(5, join_style=2), float(FIXED_M))], 1.0
    # the plane: in each block of the area (the lots between its streets), one level for each height zone, the zone's
    # ground in that block (the median of the elevation model over it) plus its height with the bonus, so that it steps
    # only where the height control does; `"level": "lot"` sets each lot at its own ground instead
    # `"level": "terrain"`: the plane follows the ground at every point, the elevation model plus the height, in
    # `binM` steps (0.25 m), so that no lot or block line sets it, only the height control
    LEVEL = PLANE.get('level', 'block')
    if LEVEL == 'lot':
        units = [h['poly'] for h in area_h]
    elif LEVEL == 'terrain':
        units = [area_poly]
    else:
        units = [g_inter(area_poly, b) for b in polys_of(g_union([h['poly'].buffer(1.0, join_style=2) for h in area_h]))]
    pieces = []
    for U in units:
        for zq, hob in hob_zones:
            if not zq.intersects(U):
                continue
            P = g_union([q for q in polys_of(g_inter(U, zq)) if q.area >= 2])
            if P.is_empty:
                continue
            mk = raster([[list(q.exterior.coords)] for q in polys_of(P)])
            g0 = float(np.median(ground[mk])) if mk.any() else float(np.median(ground))
            pieces.append({'poly': P, 'hob': hob, 'planeM': hob * UPLIFT, 'E': g0 + hob * UPLIFT, 'g0': g0, 'sqm': P.area})
    for h in area_h:
        on_ = [pc for pc in pieces if g_inter(pc['poly'], h['poly']).area >= 2]
        h['planeM'] = sorted({round(pc['planeM'], 1) for pc in on_})
        h['hobM'] = sorted({pc['hob'] for pc in on_})
    # what casts: every prism outside the area of interest (inside it, the plane is what would stand)
    inside_area = area_poly.buffer(0.5)
    psolids = [so for so in VEC['solids'] if not inside_area.contains(so['poly'].representative_point())]
    _over = [(so['bid'], round(g_inter(so['poly'], area_poly).area)) for so in psolids if g_inter(so['poly'], area_poly).area >= 2]
    print(f'the plane: {len(VEC["solids"]) - len(psolids)} prisms inside the area left out, {len(psolids)} outside casting'
          + (f'; reaching into the area: {_over}' if _over else ', none reaching into it'), file=sys.stderr)
    # a proposal read on its own: a tower `heightM` over its lot drawn in `insetM` from every boundary, on a podium
    # `podiumM` over the whole lot; its lot is then the tower's, not the plane's
    # `"existing": true` reads instead the building on the lot as it stands: its prisms (inside the area they are
    # otherwise the plane's), and over its roof whatever the surface holds higher still (a plant room, a lift overrun),
    # which the prisms leave out as they do everywhere
    PROPS = []
    for k, pp in enumerate(PLANE.get('proposals', [])):
        h = next((h for h in holdings if pp['address'] in h['addresses']), None)
        if h is None:
            sys.exit(f'plane.proposals: not a holding of the ownership file: {pp["address"]}')
        lot = g_union([Polygon(r).buffer(0) for r in h['rings'] if len(r) >= 3])
        mk = raster([[list(q.exterior.coords)] for q in polys_of(lot)])
        g0 = float(np.median(ground[mk]))
        if pp.get('existing'):
            sos = [so for so in VEC['solids'] if lot.buffer(0.5).contains(so['poly'].representative_point())]
            if not sos:
                sys.exit(f'plane.proposals: no building stands on {pp["address"]}')
            tower = g_union([so['poly'] for so in sos])
            roof = max(so['abs'] for so in sos)
            topM = max(so['top'] for so in sos)
            fm = raster([[list(q.exterior.coords)] for q in polys_of(tower)]) & (surf > roof + 1.5)
            rr_, cc_ = np.nonzero(fm)
            over = g_union([box(X0 + (c_ - 0.5) * CELL, Y0 + (r_ - 0.5) * CELL, X0 + (c_ + 0.5) * CELL, Y0 + (r_ + 0.5) * CELL) for r_, c_ in zip(rr_, cc_)])
            over = g_union([q.simplify(0.5) for q in polys_of(over) if q.area >= 6]) if not over.is_empty else over
            pp = {**pp, 'existingM': round(topM, 1), 'roofRL': round(roof, 1), 'groundRL': round(g0, 1)}
            if not over.is_empty:
                top_rl = float(np.median(surf[raster([[list(q.exterior.coords)] for q in polys_of(over)])]))
                so = {'poly': over, 'top': top_rl - (roof - topM), 'abs': top_rl, 'group': False, 'bid': -100 - 10 * k}
                so.update(pieces=convex_pieces(over), bounds=over.bounds)
                sos = sos + [so]
                pp.update(plantSqm=round(over.area), plantM=round(so['top'], 1), plantRL=round(top_rl, 1))
            pp.setdefault('label', f'{pp["existingM"]:g} m')
        else:
            tower = lot.buffer(-pp.get('insetM', 3.0), join_style=2)
            sos = [{'poly': tower, 'top': float(pp['heightM'])}] + ([{'poly': lot, 'top': float(pp['podiumM'])}] if pp.get('podiumM') else [])
            for j, so in enumerate(sos):
                so.update({'abs': g0 + so['top'], 'group': False, 'bid': -100 - 10 * k - j, 'pieces': convex_pieces(so['poly']), 'bounds': so['poly'].bounds})
        PROPS.append({**pp, 'hid': h['id'], 'lot': lot, 'tower': tower, 'solids': sos})
    SETS = {'all': psolids, 'ng': [so for so in psolids if not so['group']]}
    if PROPS:
        SETS['pr'] = psolids + [so for p_ in PROPS for so in p_['solids']]
    print(f'the plane: {len(pieces)} pieces ({LEVEL}) over {len(area_h)} holdings, {area_poly.area:.0f} m², '
          f'heights {sorted({round(pc["planeM"], 1) for pc in pieces})} m; {len(psolids)} prisms outside it cast'
          + (f'; with {", ".join(p_["name"] for p_ in PROPS)}' if PROPS else ''), file=sys.stderr)

    # the heatmap's grid over the plane, row 0 the north
    PBX0, PBY0, PBX1, PBY1 = [v + dv for v, dv in zip(area_poly.bounds, (-2, -2, 2, 2))]
    PWc, PHc = int(math.ceil((PBX1 - PBX0) / RES)), int(math.ceil((PBY1 - PBY0) / RES))

    def prast(g):
        img = Image.new('1', (PWc, PHc), 0)
        dr = ImageDraw.Draw(img)
        f_ = lambda cs: [((x - PBX0) / RES, (PBY1 - y) / RES) for x, y in cs]
        for q in polys_of(g):
            dr.polygon(f_(q.exterior.coords), fill=1)
            for hole in q.interiors:
                dr.polygon(f_(hole.coords), fill=0)
        return np.array(img).astype(bool)

    on_plane = prast(area_poly)

    if LEVEL == 'terrain':
        cxs_ = PBX0 + (np.arange(PWc) + 0.5) * RES
        cys_ = PBY1 - (np.arange(PHc) + 0.5) * RES
        Gp = ground[np.ix_(np.clip(np.floor((cys_ - Y0) / CELL + 0.5).astype(int), 0, R - 1),
                           np.clip(np.floor((cxs_ - X0) / CELL + 0.5).astype(int), 0, C - 1))]
        Ep = np.full((PHc, PWc), np.nan)
        for pc in pieces:
            m_ = prast(pc['poly']) & on_plane
            Ep[m_] = Gp[m_] + pc['planeM']
        TBIN = PLANE.get('binM', 0.25)
        kb = np.floor(np.where(np.isfinite(Ep), Ep, 0) / TBIN)
        kb[~np.isfinite(Ep)] = np.nan
        TBINS = []
        for kv in np.unique(kb[np.isfinite(kb)]):
            m_ = kb == kv
            rr_, cc_ = np.nonzero(m_)
            r0_, r1_, c0_, c1_ = int(rr_.min()), int(rr_.max()) + 1, int(cc_.min()), int(cc_.max()) + 1
            TBINS.append({'E': (kv + 0.5) * TBIN, 'mask': m_[r0_:r1_, c0_:c1_], 'win': (r0_, r1_, c0_, c1_),
                          'box': box(PBX0 + c0_ * RES, PBY1 - r1_ * RES, PBX0 + c1_ * RES, PBY1 - r0_ * RES)})
        print(f'the plane follows the ground: {len(TBINS)} steps of {TBIN:g} m, RL {np.nanmin(Ep):.1f} to {np.nanmax(Ep):.1f}', file=sys.stderr)

    # the sun every `stepMin` minutes (2 unless set), between the positions shadow_study.ts gives (every 10 minutes and
    # each hour), so that the edge of a moving shadow leaves no comb of 10-minute steps on the plane
    PSTEP = PLANE.get('stepMin', 2)
    known = sorted({x['clockMin']: x for x in steps + sun['hours']}.values(), key=lambda x: x['clockMin'])
    T0, T1 = clock_min(cfg['from']), clock_min(cfg['to'])

    def sun_at(cm):
        i = max(0, min(len(known) - 2, max(j for j in range(len(known)) if known[j]['clockMin'] <= cm) if cm >= known[0]['clockMin'] else 0))
        a, b = known[i], known[i + 1]
        f = (cm - a['clockMin']) / (b['clockMin'] - a['clockMin'])
        daz = (b['azimuthDeg'] - a['azimuthDeg'] + 180) % 360 - 180
        return {'clockMin': cm, 'altitudeDeg': a['altitudeDeg'] + f * (b['altitudeDeg'] - a['altitudeDeg']), 'azimuthDeg': (a['azimuthDeg'] + f * daz) % 360}

    psteps = [sun_at(T0 + PSTEP / 2 + k * PSTEP) for k in range(int(round((T1 - T0) / PSTEP)))]
    PSUNS = {s_['clockMin']: s_ for s_ in psteps}

    def plane_shade(alt, az):
        """The plane in shadow at a sun, from each set of casters: everything outside the area, that with the group
        taken down, and (with a proposal) that with the proposal standing."""
        if alt <= 0.5:
            return {k_: area_poly for k_ in SETS}
        L = 1 / math.tan(math.radians(alt))
        d = (-math.sin(math.radians(az)) * L, -math.cos(math.radians(az)) * L)
        out = {}
        for key, sols in SETS.items():
            tree = STRtree([reach_box(so, so['top'], d) for so in sols])
            got = []
            for pc in pieces:
                acc = []
                for j in tree.query(pc['poly']):
                    so = sols[j]
                    rel = so['abs'] - pc['E']
                    if rel > PLANE_EPS_M:
                        acc += swept(so, rel, d)
                if acc:
                    got.append(g_inter(g_union(acc), pc['poly']))
            out[key] = g_union(got)
        return out

    def plane_shade_terrain(alt, az):
        """As plane_shade, on the plane that follows the ground: each step of it shaded at its own height, as cells."""
        if alt <= 0.5:
            return {k_: np.packbits(on_plane) for k_ in SETS}
        L = 1 / math.tan(math.radians(alt))
        d = (-math.sin(math.radians(az)) * L, -math.cos(math.radians(az)) * L)
        out = {}
        for key, sols in SETS.items():
            tree = STRtree([reach_box(so, so['top'], d) for so in sols])
            sh = np.zeros((PHc, PWc), bool)
            for tb in TBINS:
                r0_, r1_, c0_, c1_ = tb['win']
                img = Image.new('1', (c1_ - c0_, r1_ - r0_), 0)
                dr = ImageDraw.Draw(img)
                n_ = 0
                for j in tree.query(tb['box']):
                    so = sols[j]
                    rel = so['abs'] - tb['E']
                    if rel <= PLANE_EPS_M or not reach_box(so, rel, d).intersects(tb['box']):
                        continue
                    for hq in swept(so, rel, d):
                        a_ = np.asarray(hq.exterior.coords)
                        dr.polygon(np.column_stack([(a_[:, 0] - PBX0) / RES - c0_, (PBY1 - a_[:, 1]) / RES - r0_]).ravel().tolist(), fill=1)
                        n_ += 1
                if n_:
                    sh[r0_:r1_, c0_:c1_] |= np.array(img).astype(bool) & tb['mask']
            out[key] = np.packbits(sh)
        return out

    def _plane_one(cm):
        if LEVEL == 'terrain':
            return cm, plane_shade_terrain(PSUNS[cm]['altitudeDeg'], PSUNS[cm]['azimuthDeg'])
        return cm, plane_shade(PSUNS[cm]['altitudeDeg'], PSUNS[cm]['azimuthDeg'])

    with mp_.get_context('fork').Pool(max(1, min(8, os.cpu_count() or 1))) as pool_:
        PSH = dict(pool_.map(_plane_one, sorted(PSUNS)))

    # what a building read on its own (`siteLevelsM` on it) takes from the subject site at each of those heights over
    # the site's ground, a level across the whole lot, with everything else as it stands today, the site's own aside
    SITE_PROFILE = []
    site_poly = g_union([Polygon(r).buffer(0) for r in site['rings'] if len(r) >= 3])
    LEVELS_ = sorted({float(L) for p_ in PROPS for L in p_.get('siteLevelsM', [])})
    if PROPS and LEVELS_:
        sg0 = float(np.median(ground[raster([[list(q.exterior.coords)] for q in polys_of(site_poly)])]))
        site_lv = next((max(h['planeM']) for h in area_h if h['id'] == site['id'] and h.get('planeM')), None)
        if site_lv is not None:
            LEVELS_ = sorted(set(LEVELS_) | {round(site_lv, 1)})
        prop_lots = g_union([p_['lot'] for p_ in PROPS]).buffer(0.5)
        own_ = site_poly.buffer(0.5)
        base_ = [so for so in VEC['solids'] if not own_.contains(so['poly'].representative_point()) and not prop_lots.contains(so['poly'].representative_point())]
        add_ = [so for p_ in PROPS for so in p_['solids']]

        def _site_one(cm):
            s_ = PSUNS[cm]
            if s_['altitudeDeg'] <= 0.5:
                return cm, [0.0] * len(LEVELS_)
            L_ = 1 / math.tan(math.radians(s_['altitudeDeg']))
            d = (-math.sin(math.radians(s_['azimuthDeg'])) * L_, -math.cos(math.radians(s_['azimuthDeg'])) * L_)
            out = []
            for lv in LEVELS_:
                E = sg0 + lv

                def shade(sols):
                    acc = []
                    for so in sols:
                        rel = so['abs'] - E
                        if rel > PLANE_EPS_M and reach_box(so, rel, d).intersects(site_poly):
                            acc += swept(so, rel, d)
                    return g_inter(g_union(acc), site_poly) if acc else Polygon()
                s_add = shade(add_)
                out.append(g_diff(s_add, shade(base_)).area / site_poly.area if not s_add.is_empty else 0.0)
            return cm, out

        with mp_.get_context('fork').Pool(max(1, min(8, os.cpu_count() or 1))) as pool_:
            SP_ = dict(pool_.map(_site_one, sorted(PSUNS)))
        for j, lv in enumerate(LEVELS_):
            shares = [(cm, SP_[cm][j]) for cm in sorted(SP_)]
            hit = [cm for cm, v in shares if v > 0.01]
            SITE_PROFILE.append({'levelM': lv, 'rl': round(sg0 + lv, 1), 'takenH': sum(v for _, v in shares) * PSTEP / 60,
                                 'fromMin': min(hit) - PSTEP / 2 if hit else None, 'toMin': max(hit) + PSTEP / 2 if hit else None,
                                 'plane': site_lv is not None and abs(lv - site_lv) < 0.05})
        print('the site, by height: ' + '; '.join(f'{r["levelM"]:g} m {r["takenH"]:.2f} h' for r in SITE_PROFILE), file=sys.stderr)

    on_plane_pr = on_plane & ~prast(g_union([p_['lot'] for p_ in PROPS])) if PROPS else on_plane
    NS = {k_: np.zeros((PHc, PWc), np.int32) for k_ in SETS}   # steps in sun, by set of casters
    for cm in PSUNS:
        for k_ in SETS:
            NS[k_] += on_plane & ~(np.unpackbits(PSH[cm][k_], count=PHc * PWc).reshape(PHc, PWc).astype(bool) if LEVEL == 'terrain' else prast(PSH[cm][k_]))
    n_all, n_ng = NS['all'], NS['ng']
    n_pr = NS.get('pr')
    SPH = round(60 / PSTEP)                     # steps an hour

    def band_of(n):
        """The band of a count of steps in sun: none, under 1 h, then each hour, 5 h and over (a boundary in the band above)."""
        return np.where(n <= 0, 0, np.minimum(6, n // SPH + 1)).astype(int)

    DAY_H = (T1 - T0) / 60

    def shade_alpha(n):
        """How dark the shadow colour lies for a count of steps in sun: one coat for every hour in shadow."""
        return 1 - (1 - SHADE_PER_H) ** np.clip(DAY_H - np.asarray(n, float) / SPH, 0, None)

    def shade_hex(sun_h):
        a = float(shade_alpha(sun_h * SPH))
        return '#' + ''.join(f'{int(round(255 * (1 - a) + c_ * a)):02X}' for c_ in hex_rgb(SHADE))

    def band_rgba(n, mask):
        if PALETTE == 'shadow':
            a = shade_alpha(n)[..., None]
            rgb = (255 * (1 - a) + np.array(hex_rgb(SHADE), float) * a).round().astype(np.uint8)
            rgba = np.concatenate([rgb, np.full(rgb.shape[:2] + (1,), 255, np.uint8)], axis=2)
        else:
            lut = np.array([hex_rgb(c_) + (255,) for c_ in LORIKEET], np.uint8)
            rgba = lut[band_of(n)]
        rgba[~mask] = 0
        return rgba

    def sun_legend(emit, x0, y0, w, h, fs, mark_fs, gid):
        """The hours of sun as a key: the seven bands, or the shadow's colour running from none to the whole day."""
        if PALETTE == 'shadow':
            stops = ''.join(f'<stop offset="{k / 24:.3f}" stop-color="{shade_hex(DAY_H * k / 24)}"/>' for k in range(25))
            emit(f'<defs><linearGradient id="{gid}" x1="0" x2="1" y1="0" y2="0">{stops}</linearGradient></defs>'
                 f'<rect x="{x0:.2f}" y="{y0}" width="{w:.2f}" height="{h}" fill="url(#{gid})" stroke="#D9D7D2" stroke-width="0.2"/>')
            for k in range(int(DAY_H) + 1):
                xk = x0 + w * k / DAY_H
                emit(f'<line x1="{xk:.2f}" y1="{y0 + h}" x2="{xk:.2f}" y2="{y0 + h + 1.2}" stroke="{INK}" stroke-width="0.2"/>'
                     f'<text x="{xk:.2f}" y="{y0 + h + 3.9}" font-size="{fs}" fill="{INK}" text-anchor="middle">{k}{" h" if k == int(DAY_H) else ""}</text>')
            return x0 + w * 2 / DAY_H
        sw = w / 7
        for i, (c_, n_) in enumerate(zip(LORIKEET, BAND_NAMES)):
            emit(f'<rect x="{x0 + i * sw:.2f}" y="{y0}" width="{sw:.2f}" height="{h}" fill="{c_}"/>'
                 f'<text x="{x0 + i * sw + sw / 2:.2f}" y="{y0 + h + 3.6}" font-size="{fs}" fill="{INK}" text-anchor="middle">{n_.replace(" h", "") if gid == "plsun" else n_}</text>')
        return x0 + 3 * sw

    TK_RAMP = ['#FFFFFF', '#E6DFF5', '#C9BBEA', '#A78FDA', '#8463C6', '#5B3F99', '#3A2570']

    def taken_rgba(n, mask):
        """Hours taken, in whole hours, a sequential violet: none white, then deeper with every hour."""
        if PALETTE == 'shadow':   # the towers' shadow itself: one coat for every hour they take
            return band_rgba(DAY_H * SPH - np.clip(n, 0, None), mask)
        cls = np.where(n <= 0, 0, np.minimum(6, (n - 1) // SPH + 1)).astype(int)
        lut = np.array([hex_rgb(c_) + (255,) for c_ in TK_RAMP], np.uint8)
        rgba = lut[cls]
        rgba[~mask] = 0
        return rgba

    def fmt_h(v):
        """Hours to a tenth; a little that rounds to nothing is said as under a tenth."""
        return '< 0.1' if 0.004 < v < 0.05 else f'{v:.1f}'

    pid = np.zeros((PHc, PWc), np.int32)
    for h in area_h:
        pid[prast(h['poly']) & on_plane] = h['id']
    prop_hids = {p_['hid'] for p_ in PROPS}
    P_ROWS = []
    for h in area_h:
        m = pid == h['id']
        if not m.any():
            continue
        a_, w_ = n_all[m] / SPH, n_ng[m] / SPH
        h['plane'] = {'sqm': round(float(m.sum()) * RES * RES), 'sunH': float(a_.mean()), 'sunWithoutH': float(w_.mean()),
                      'takenH': float((w_ - a_).mean()), 'share2h': float((n_all[m] >= 2 * SPH).mean()),
                      'share2hWithout': float((n_ng[m] >= 2 * SPH).mean()), 'planeM': h['planeM'], 'hobM': h['hobM']}
        if PROPS and h['id'] not in prop_hids:
            r_ = n_pr[m] / SPH
            h['plane'].update(sunWithProposalH=float(r_.mean()), takenByProposalH=float((a_ - r_).mean()), share2hWithProposal=float((n_pr[m] >= 2 * SPH).mean()))
        P_ROWS.append(h)
    pa_, pw_ = n_all[on_plane] / SPH, n_ng[on_plane] / SPH
    PFIG = {'sqm': round(float(on_plane.sum()) * RES * RES), 'sunH': float(pa_.mean()), 'sunWithoutH': float(pw_.mean()),
            'takenH': float((pw_ - pa_).mean()), 'share2h': float((n_all[on_plane] >= 2 * SPH).mean()),
            'share2hWithout': float((n_ng[on_plane] >= 2 * SPH).mean()), 'uplift': UPLIFT, 'level': LEVEL, 'stepMin': PSTEP,
            'heights': sorted({(pc['hob'], round(pc['planeM'], 1)) for pc in pieces}),
            'planes': [{'hobM': pc['hob'], 'planeM': round(pc['planeM'], 1), 'groundM': round(pc['g0'] - min(q['g0'] for q in pieces), 2), 'sqm': round(pc['sqm'])} for pc in pieces]}
    if PROPS:
        a2, r2 = n_all[on_plane_pr] / SPH, n_pr[on_plane_pr] / SPH
        PFIG['proposal'] = {'names': [p_['name'] for p_ in PROPS], 'sunH': float(a2.mean()), 'sunWithH': float(r2.mean()), 'takenH': float((a2 - r2).mean()),
                            'share2h': float((n_all[on_plane_pr] >= 2 * SPH).mean()), 'share2hWith': float((n_pr[on_plane_pr] >= 2 * SPH).mean()),
                            'existing': [{k_: p_[k_] for k_ in ('address', 'existingM', 'roofRL', 'groundRL', 'plantSqm', 'plantM', 'plantRL') if k_ in p_} for p_ in PROPS if p_.get('existing')],
                            'siteLevels': SITE_PROFILE}
    json.dump({'figures': PFIG, 'lots': [{'addresses': h['addresses'], **h['plane']} for h in P_ROWS]}, open(f'{OUT}/shadow-plane.json', 'w'), indent=1)
    print(json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in PFIG.items() if k != 'planes'}), file=sys.stderr)

    def pimage(m_, rgba):
        return (f'<image href="{png_uri(rgba)}" x="{m_.X(PBX0):.3f}" y="{m_.Y(PBY1):.3f}" width="{(PBX1 - PBX0) * m_.mm:.3f}" '
                f'height="{(PBY1 - PBY0) * m_.mm:.3f}" preserveAspectRatio="none" style="image-rendering:pixelated"/>')

    def hold_label_at(h):
        A = sum(area(r) for r in h['rings'])
        lx = sum(area(r) * centroid(r)[0] for r in h['rings']) / A
        ly = sum(area(r) * centroid(r)[1] for r in h['rings']) / A
        if not any(inside((lx, ly), r) for r in h['rings']):
            lx, ly = label_point(h['rings'])
        return lx, ly

    def band_at(n, x, y):
        c_, r_ = int((x - PBX0) / RES), int((PBY1 - y) / RES)
        v_ = np.array(n[max(0, min(PHc - 1, r_)), max(0, min(PWc - 1, c_))])
        if PALETTE == 'shadow':        # white type where the shadow lies dark
            return 0 if float(shade_alpha(v_)) > 0.5 else 6
        return int(band_of(v_))

    def base_plan(m_, emit, lot_w=0.12):
        """What stands round the plane, pale, the group a shade darker, the outlines over."""
        emit(f'<path d="{m_.path(bld_rings)}" fill="{BUILDING}" fill-rule="evenodd"/>')
        emit(f'<path d="{m_.path(grp_rings)}" fill="#C9C9C5" fill-rule="evenodd"/>')
        emit(f'<path d="{m_.path(map_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 0.8:.2f}" stroke-linejoin="round"/>')
        emit(f'<path d="{m_.path(tile_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 1.2:.2f}" stroke-dasharray="0.9 0.6" stroke-linejoin="round"/>')
        emit(f'<path d="{m_.path(hand_rings)}" fill="none" stroke="{OUTLINE_INK}" stroke-width="{OUTLINE_W * 1.6:.2f}" stroke-dasharray="0.25 0.45" stroke-linecap="round" stroke-linejoin="round"/>')
        emit(f'<g fill="none" stroke="{INK}" stroke-opacity="0.25" stroke-width="{lot_w}">' + ''.join(f'<polygon points="{m_.pts(r)}"/>' for r in lot_rings) + '</g>')

    _clips = [0]

    def plane_over(m_, emit, rgba, numbers=None, fs=HOURS_FS, n_for_colour=None):
        """The plane's heatmap (cut to the lots' own outlines), its lots outlined, the site in its heavy line, a figure on each lot."""
        _clips[0] += 1
        emit(f'<clipPath id="pl{_clips[0]}"><path d="{m_.path(rings_of_geom(area_poly))}" clip-rule="evenodd"/></clipPath>'
             f'<g clip-path="url(#pl{_clips[0]})">' + pimage(m_, rgba) + '</g>')
        emit(f'<g fill="none" stroke="{INK}" stroke-opacity="0.55" stroke-width="0.18">' + ''.join(f'<path d="{m_.path(h["rings"])}"/>' for h in area_h) + '</g>')
        emit(f'<path d="{m_.path(rings_of_geom(area_poly))}" fill="none" stroke="{INK}" stroke-width="0.35" stroke-linejoin="round"/>')
        emit(f'<path d="{m_.path(site["rings"])}" fill="none" stroke="{INK}" stroke-width="0.8" stroke-linejoin="round"/>')
        for h in P_ROWS if numbers else []:
            if h['plane']['sqm'] < 30:
                continue
            txt = numbers(h)
            if txt is None:
                continue
            lx, ly = hold_label_at(h)
            b_ = band_at(n_for_colour, lx, ly) if n_for_colour is not None else 6
            col = '#FFFFFF' if b_ in LIGHT_TEXT else INK
            emit(f'<text x="{m_.X(lx):.2f}" y="{m_.Y(ly) + 0.05:.2f}" font-size="{fs}" font-weight="700" fill="{col}" text-anchor="middle" dominant-baseline="central">{H.escape(txt)}</text>')

    def group_names(m_, emit, fs=2.4, x_lo=6, x_hi=MAPW - 6, y_lo=6, y_hi=MAPH - 6):
        for g in sorted(group, key=lambda g: -g['heightM']):
            if g['heightM'] < cas.get('labelOverM', 12) or g['builtSqm'] < 60:
                continue
            X, Y = m_.X(g['at'][0]), m_.Y(g['at'][1])
            if not (x_lo < X < x_hi and y_lo < Y < y_hi):
                continue
            name = NAMES.get(g['address'], g['address'].split(' ')[0].replace('-', '–'))
            text = f'{name} · {g["heightM"]:.0f} m'
            emit(f'<text x="{X:.2f}" y="{Y + 0.05:.2f}" font-size="{fs}" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">{H.escape(text)}</text>')

    hts = PFIG['heights']
    ht_say = ', '.join(f'{hob:g} m to {pm:g} m' for hob, pm in hts) + (', over the whole area' if PLANE.get('hobM') else '')
    p_title = PLANE.get('title', 'Sun on the LEP + 30 % plane')

    # ---- sheet: the plane with everything standing, big, and the panel
    S = svg_open()
    add = S.append
    add(f'<defs><clipPath id="mapP"><rect x="0" y="0" width="{MAPW}" height="{MAPH}"/></clipPath></defs><g clip-path="url(#mapP)">')
    add(f'<rect width="{MAPW}" height="{MAPH}" fill="#FFFFFF"/>')
    base_plan(mp, add)
    plane_over(mp, add, band_rgba(n_all, on_plane), numbers=lambda h: fmt_h(h["plane"]["sunH"]), n_for_colour=n_all)
    S.extend(street_labels(mp, fill=INK))
    group_names(mp, add)
    add('</g>')
    PX, PW_ = 298, 410
    y = 24
    add(f'<text x="{PX}" y="{y}" font-size="8.0" font-weight="700" fill="{INK}">{H.escape(p_title)}</text>')
    y += 8
    add(f'<text x="{PX}" y="{y}" font-size="4.0" fill="{INK}">{H.escape(cfg["subtitle"])}</text>')
    y += 5.2
    sub = (f'Hours of sun, 9 am to 3 pm in mid-winter, on {"a plane following the ground" if LEVEL == "terrain" else "a level plane"} over the area of interest at the height '
           f'the LEP allows it with the 30 % in-fill affordable housing bonus ({ht_say}): what a building built to that height would '
           f'get on its top floor. What stands outside the area casts on it, the {cas["name"]} with it.')
    if GROUND:
        sub = (f'Hours of sun, 9 am to 3 pm in mid-winter, on the ground of the area of interest with every building on it taken down. '
               f'Everything outside the area stands and casts on it, the {cas["name"]} with it.')
    for line in wrap(sub, 74):
        add(f'<text x="{PX}" y="{y}" font-size="3.0" fill="{MUTED}">{H.escape(line)}</text>'); y += 4.0
    y += 5
    figs = [(f'{PFIG["sunH"]:.1f} h', f'of sun on the {PW}', 'on average, today'),
            (f'{PFIG["sunWithoutH"]:.1f} h', f'without the', f'{cas["name"]}'),
            (f'{PFIG["takenH"]:.1f} h', 'taken by them,', 'on average')]
    for i, (v, a, b) in enumerate(figs):
        x = PX + i * 38
        add(f'<text x="{x}" y="{y + 9}" font-size="10.5" font-weight="700" fill="{INK}">{H.escape(v)}</text>'
            f'<text x="{x}" y="{y + 14.5}" font-size="2.7" fill="{MUTED}">{H.escape(a)}</text><text x="{x}" y="{y + 17.9}" font-size="2.7" fill="{MUTED}">{H.escape(b)}</text>')
    y += 26
    add(f'<line x1="{PX}" y1="{y}" x2="{PW_}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
    y += 8
    add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Hours of sun on the {PW}, 9 am to 3 pm</text>')
    y += 3.5
    tx = sun_legend(add, PX, y, PW_ - PX, 5, 2.5, 2.6, 'plsun')
    add(f'<line x1="{tx:.2f}" y1="{y - 1.5}" x2="{tx:.2f}" y2="{y + 15}" stroke="{INK}" stroke-width="0.4"/>'
        f'<text x="{tx + 1.2:.2f}" y="{y + 13.6}" font-size="2.6" fill="{INK}">2 h or more, the ADG’s mid-winter test (4A-1)</text>')
    y += 19
    for kind, text in [('site', 'Subject site, 70–76 Riley Street'), ('area', 'The ground, lot by lot: the area of interest, cleared' if GROUND else 'The plane, lot by lot: the area of interest'),
                       ('badge', f'Average hours of sun on the lot’s {PW}')]:
        if kind == 'site':
            add(f'<rect x="{PX + 0.5}" y="{y + 0.5}" width="8" height="4.4" fill="none" stroke="{INK}" stroke-width="0.8"/>')
        elif kind == 'area':
            add(''.join(f'<rect x="{PX + 0.3 + i * 2.8:.2f}" y="{y + 0.3}" width="2.8" height="4.8" fill="{shade_hex(2 + 2 * i) if PALETTE == "shadow" else LORIKEET[4 + i]}"/>' for i in range(3)) +
                f'<rect x="{PX + 0.3}" y="{y + 0.3}" width="8.4" height="4.8" fill="none" stroke="{INK}" stroke-width="0.35"/>')
        else:
            add(f'<text x="{PX + 4.5}" y="{y + 2.75}" font-size="{HOURS_FS}" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">2.4</text>')
        add(f'<text x="{PX + 12}" y="{y + 3.9}" font-size="3.1" fill="{INK}">{H.escape(text)}</text>')
        y += 7
    y += 1
    add(f'<line x1="{PX}" y1="{y}" x2="{PW_}" y2="{y}" stroke="#D9D7D2" stroke-width="0.3"/>')
    y += 7
    add(f'<text x="{PX}" y="{y}" font-size="3.3" font-weight="700" fill="{INK}">Lot by lot: hours of sun on the {PW}</text>')
    y += 5.2
    cols = [(PX + 52, 'level' if GROUND else 'plane'), (PX + 70, 'today'), (PX + 91, f'without {cas["short"]}'), (PW_, 'taken')]
    for x, t in cols:
        add(f'<text x="{x}" y="{y}" font-size="2.4" fill="{MUTED}" text-anchor="end">{H.escape(t)}</text>')
    y += 4.2
    order = [h for a in area_addrs for h in P_ROWS if h['addresses'][0] == a] or P_ROWS
    for h in order:
        st = h['plane']
        nm = ', '.join(title_addr(a) for a in h['addresses'])
        nm = nm if len(nm) <= 34 else nm[:32] + '…'
        add(f'<text x="{PX}" y="{y}" font-size="2.6" fill="{INK}">{H.escape(nm)}</text>'
            f'<text x="{cols[0][0]}" y="{y}" font-size="2.6" fill="{MUTED}" text-anchor="end">{"ground" if GROUND else " / ".join(f"{v:g}" for v in st["planeM"]) + " m"}</text>'
            f'<text x="{cols[1][0]}" y="{y}" font-size="2.6" font-weight="700" fill="{INK}" text-anchor="end">{st["sunH"]:.1f}</text>'
            f'<text x="{cols[2][0]}" y="{y}" font-size="2.6" fill="{INK}" text-anchor="end">{st["sunWithoutH"]:.1f}</text>'
            f'<text x="{cols[3][0]}" y="{y}" font-size="2.6" font-weight="700" fill="{CASTER}" text-anchor="end">{fmt_h(st["takenH"])}</text>')
        y += 3.7
    add(f'<line x1="{PX}" y1="{y - 2.2}" x2="{PW_}" y2="{y - 2.2}" stroke="#D9D7D2" stroke-width="0.2"/>')
    y += 1
    add(f'<text x="{PX}" y="{y}" font-size="2.6" font-weight="700" fill="{INK}">{"The whole area" if GROUND else "The whole plane, by area"}</text>'
        f'<text x="{cols[1][0]}" y="{y}" font-size="2.6" font-weight="700" fill="{INK}" text-anchor="end">{PFIG["sunH"]:.1f}</text>'
        f'<text x="{cols[2][0]}" y="{y}" font-size="2.6" font-weight="700" fill="{INK}" text-anchor="end">{PFIG["sunWithoutH"]:.1f}</text>'
        f'<text x="{cols[3][0]}" y="{y}" font-size="2.6" font-weight="700" fill="{CASTER}" text-anchor="end">{PFIG["takenH"]:.1f}</text>')
    y += 4.6
    for line in wrap(f'{100 * PFIG["share2h"]:.0f} % of the {PW} has 2 hours of sun or more today; {100 * PFIG["share2hWithout"]:.0f} % would without the {cas["name"]}.', 80):
        add(f'<text x="{PX}" y="{y}" font-size="2.7" font-weight="700" fill="{INK}">{H.escape(line)}</text>'); y += 3.6
    fy_ = 297 - 41
    add(f'<g transform="translate({PX + 4} {fy_ + 1})"><path d="M0,-6 L3,4 L0,2.2 L-3,4 Z" fill="{INK}"/>'
        f'<text x="0" y="9.2" font-size="3.2" font-weight="700" fill="{INK}" text-anchor="middle">N</text></g>')
    bar_ = [0, 10, 20, 50]
    x0b = PX + 16
    for i in range(len(bar_) - 1):
        add(f'<rect x="{x0b + bar_[i] * mp.mm:.2f}" y="{fy_}" width="{(bar_[i + 1] - bar_[i]) * mp.mm:.2f}" height="1.6" fill="{INK if i % 2 == 0 else "#FFFFFF"}" stroke="{INK}" stroke-width="0.25"/>')
    for v in bar_:
        add(f'<text x="{x0b + v * mp.mm:.2f}" y="{fy_ + 5.4}" font-size="2.6" fill="{INK}" text-anchor="middle">{v}{" m" if v == bar_[-1] else ""}</text>')
    add(f'<text x="{x0b}" y="{fy_ + 10.4}" font-size="2.6" fill="{MUTED}">1:{SCALE_A} at A3</text>')
    lvl_say = {'block': 'one level for each height zone in each block, over the zone’s ground there (the NSW 5 m elevation model, its median)',
               'terrain': f'over the ground at every point (the NSW 5 m elevation model), in {PLANE.get("binM", 0.25):g} m steps'}.get(
        LEVEL, 'each lot level over its own ground (the NSW 5 m elevation model, its median)')
    p_method = (f'The plane: the area of interest at its height of building on the Sydney LEP 2012 map times {UPLIFT:g}, {lvl_say}. The sun on it every {PSTEP} minutes on {int(cfg["date"][2])} June, Sydney standard '
                f'time, the hours counted whether or not they run together. What casts: the buildings outside the area as {SRC} outlines them, '
                f'each at its height off Google’s 3D tiles, a tower in its {TIER_SAY} steps; the plane itself casts nothing, and what stands inside it '
                f'today is taken as under it. The {cas["name"]} are {cas.get("definition", "")}; “taken” is the sun that comes back when they '
                f'are taken down. Read {own["date"]}.')
    if GROUND:
        p_method = (f'The ground: the area of interest with every building on it taken down, read {lvl_say}. The sun on it every {PSTEP} minutes on {int(cfg["date"][2])} June, '
                    f'Sydney standard time, the hours counted whether or not they run together. What casts: every building outside the area as {SRC} '
                    f'outlines it, at its height off Google’s 3D tiles, a tower in its {TIER_SAY} steps; nothing inside the area casts. The {cas["name"]} are '
                    f'{cas.get("definition", "")}; “taken” is the sun that comes back when they are taken down. Read {own["date"]}.')
    yy = 297 - 25
    for line in wrap(p_method, 82):
        add(f'<text x="{PX}" y="{yy}" font-size="2.25" fill="{MUTED}">{H.escape(line)}</text>'); yy += 3.0
    add(f'<line x1="{MAPW}" y1="0" x2="{MAPW}" y2="297" stroke="#D9D7D2" stroke-width="0.3"/>')
    add('</svg>')
    open(f'{OUT}/shadow-plane.html', 'w').write(sheet('\n'.join(S), p_title))

    # ---- sheets of three plans side by side: a reading, another, and the hours between them
    gx0_, gap_ = 8, 6
    cw3 = (420 - 2 * gx0_ - 2 * gap_) / 3
    ch3 = 188
    pts_ = [p_ for g in tall for r in g['rings'] for p_ in r] + [p_ for h in area_h for r in h['rings'] for p_ in r]
    bx0, bx1 = min(p_[0] for p_ in pts_) - 12, max(p_[0] for p_ in pts_) + 12
    by0, by1 = min(p_[1] for p_ in pts_) - 12, max(p_[1] for p_ in pts_) + 8
    sc3 = math.ceil(max((bx1 - bx0) * 1000 / cw3, (by1 - by0) * 1000 / ch3) / 100) * 100

    def prop_draw(m_, emit, fill, fs):
        for p_ in PROPS:
            emit(f'<path d="{m_.path(rings_of_geom(p_["lot"]))}" fill="{BUILDING}" stroke="{OUTLINE_INK}" stroke-width="0.12" fill-rule="evenodd"/>')
            emit(f'<path d="{m_.path(rings_of_geom(p_["tower"]))}" fill="{fill}" stroke="{OUTLINE_INK}" stroke-width="0.2" fill-rule="evenodd"/>')
            for so in p_['solids'] if p_.get('existing') else []:   # what stands over its roof, dashed
                if so['bid'] <= -100:
                    emit(f'<path d="{m_.path(rings_of_geom(so["poly"]))}" fill="none" stroke="{OUTLINE_INK}" stroke-width="0.2" stroke-dasharray="0.6 0.4"/>')
            c_ = p_['tower'].representative_point()
            over_ = [so['poly'] for so in p_['solids'] if so['bid'] <= -100] if p_.get('existing') else []
            if over_:   # the figure clear of what stands over the roof
                free_ = polys_of(g_diff(p_['tower'], g_union(over_).buffer(1.0)))
                if free_:
                    from shapely.ops import polylabel
                    c_ = polylabel(max(free_, key=lambda q: q.area), tolerance=0.3)
            emit(f'<text x="{m_.X(c_.x):.2f}" y="{m_.Y(c_.y):.2f}" font-size="{fs}" font-weight="700" fill="{INK}" text-anchor="middle" dominant-baseline="central">{H.escape(p_.get("label", p_["name"]))}</text>')

    def three_plans(fname, head, subhead, plans, note, taken_label):
        S_ = svg_open()
        emit = S_.append
        gy0_ = 30
        for k, pl in enumerate(plans):
            fx_ = gx0_ + k * (cw3 + gap_)
            m3 = Map(fx_, gy0_, cw3, ch3, sc3, (bx0 + bx1) / 2, (by0 + by1) / 2)
            emit(f'<clipPath id="c3{k}"><rect x="{fx_:.2f}" y="{gy0_}" width="{cw3:.2f}" height="{ch3}"/></clipPath><g clip-path="url(#c3{k})">')
            emit(f'<rect x="{fx_:.2f}" y="{gy0_}" width="{cw3:.2f}" height="{ch3}" fill="#FFFFFF"/>')
            base_plan(m3, emit, lot_w=0.08)
            mode = pl['mode']
            if mode == 'no_group':     # the group taken down: its lots left empty, outlined dashed
                emit(f'<path d="{m3.path(grp_rings)}" fill="#FFFFFF" stroke="{OUTLINE_INK}" stroke-width="0.2" stroke-dasharray="0.8 0.6" fill-rule="evenodd"/>')
            if mode == 'taken_group':  # the group in violet, as the hours it takes
                emit(f'<path d="{m3.path(grp_rings)}" fill="{GROUP_FILL}" fill-rule="evenodd"/>')
            plane_over(m3, emit, pl['rgba'], numbers=pl['num'], fs=1.75, n_for_colour=pl['ncol'])
            if mode in ('proposal', 'taken_proposal'):
                prop_draw(m3, emit, '#9C9C97' if mode == 'proposal' else '#A78FDA', 1.9)
            S_.extend(street_labels(m3, size=2.0, spacing=0.4, fill=INK))
            if mode != 'no_group':
                group_names(m3, emit, fs=2.0, x_lo=fx_ + 6, x_hi=fx_ + cw3 - 6, y_lo=gy0_ + 4, y_hi=gy0_ + ch3 - 4)
            emit('</g>')
            emit(f'<rect x="{fx_:.2f}" y="{gy0_}" width="{cw3:.2f}" height="{ch3}" fill="none" stroke="#D9D7D2" stroke-width="0.25"/>')
            emit(f'<text x="{fx_:.2f}" y="{gy0_ + ch3 + 7:.2f}" font-size="4.0" font-weight="700" fill="{INK}">{H.escape(pl["title"])}</text>'
                 f'<text x="{fx_:.2f}" y="{gy0_ + ch3 + 12:.2f}" font-size="2.8" fill="{MUTED}">{H.escape(pl["foot"])}</text>')
        # the legends: the plane's bands under the first two, the hours taken under the third
        ly_ = gy0_ + ch3 + 20
        _clips[0] += 1
        tx_ = sun_legend(emit, gx0_, ly_, 2 * cw3 + gap_, 4.5, 2.6, 2.5, f'plsun3{_clips[0]}')
        emit(f'<line x1="{tx_:.2f}" y1="{ly_ - 1.5}" x2="{tx_:.2f}" y2="{ly_ + 13}" stroke="{INK}" stroke-width="0.4"/>'
             f'<text x="{tx_ + 1.2:.2f}" y="{ly_ + 12.4}" font-size="2.5" fill="{INK}">2 h or more, the ADG’s mid-winter test</text>')
        fx_ = gx0_ + 2 * (cw3 + gap_)
        sw3 = cw3 / 7
        if PALETTE == 'shadow':   # hours taken, the same shadow running from none to 3 h
            stops = ''.join(f'<stop offset="{k / 12:.3f}" stop-color="{shade_hex(DAY_H - 3 * k / 12)}"/>' for k in range(13))
            emit(f'<defs><linearGradient id="pltk3{_clips[0]}" x1="0" x2="1" y1="0" y2="0">{stops}</linearGradient></defs>'
                 f'<rect x="{fx_:.2f}" y="{ly_}" width="{cw3:.2f}" height="4.5" fill="url(#pltk3{_clips[0]})" stroke="#D9D7D2" stroke-width="0.2"/>')
            for k in range(4):
                xk = fx_ + cw3 * k / 3
                emit(f'<line x1="{xk:.2f}" y1="{ly_ + 4.5}" x2="{xk:.2f}" y2="{ly_ + 5.7}" stroke="{INK}" stroke-width="0.2"/>'
                     f'<text x="{xk:.2f}" y="{ly_ + 8.4}" font-size="2.6" fill="{INK}" text-anchor="middle">{k}{" h" if k == 3 else ""}</text>')
        for i, (c_, n_) in enumerate(zip(TK_RAMP, ['none', 'under 1', '1–2', '2–3', '3–4', '4–5', '5 h +']) if PALETTE != 'shadow' else []):
            emit(f'<rect x="{fx_ + i * sw3:.2f}" y="{ly_}" width="{sw3:.2f}" height="4.5" fill="{c_}" stroke="#D9D7D2" stroke-width="{0.2 if i == 0 else 0}"/>'
                 f'<text x="{fx_ + i * sw3 + sw3 / 2:.2f}" y="{ly_ + 8}" font-size="2.6" fill="{INK}" text-anchor="middle">{n_}</text>')
        emit(f'<text x="{fx_:.2f}" y="{ly_ + 12.4}" font-size="2.5" fill="{INK}">{H.escape(taken_label)}</text>')
        emit(f'<text x="8" y="16" font-size="8.0" font-weight="700" fill="{INK}">{H.escape(head)}</text>'
             f'<text x="8" y="23" font-size="3.6" fill="{INK}">{H.escape(subhead)}</text>')
        yy_ = ly_ + 20
        for line in wrap(note + f' Each plan 1:{sc3} at A3, north up. ' + p_method, 190):
            emit(f'<text x="8" y="{yy_}" font-size="2.4" fill="{MUTED}">{H.escape(line)}</text>'); yy_ += 3.2
        emit('</svg>')
        open(f'{OUT}/{fname}.html', 'w').write(sheet('\n'.join(S_), head))

    sub_ = f'{cfg["subtitle"]} — hours of sun, 9 am to 3 pm, on the plane at the LEP height with the 30 % bonus ({ht_say})'
    if GROUND:
        sub_ = f'{cfg["subtitle"]} — hours of sun, 9 am to 3 pm, on the ground of the area of interest, every building on it taken down'
    three_plans('shadow-plane-compare', f'{p_title}: the {cas["name"]}', sub_, [
        dict(title=f'With the {cas["name"]}, as today', rgba=band_rgba(n_all, on_plane), num=lambda h: fmt_h(h['plane']['sunH']), ncol=n_all,
             foot=f'{PFIG["sunH"]:.1f} h of sun on average', mode='today'),
        dict(title=f'Without the {cas["name"]}', rgba=band_rgba(n_ng, on_plane), num=lambda h: fmt_h(h['plane']['sunWithoutH']), ncol=n_ng,
             foot=f'{PFIG["sunWithoutH"]:.1f} h of sun on average', mode='no_group'),
        dict(title=f'The hours the {cas["name"]} take', rgba=taken_rgba(n_ng - n_all, on_plane), num=lambda h: fmt_h(h['plane']['takenH']), ncol=None,
             foot=f'{PFIG["takenH"]:.1f} h taken on average', mode='taken_group')],
        f'{100 * PFIG["share2h"]:.0f} % of the {PW} has 2 hours of sun or more today; {100 * PFIG["share2hWithout"]:.0f} % would without the {cas["name"]}.',
        f'hours of sun the {cas["short"]} towers take')
    if PROPS:
        pf = PFIG['proposal']
        pn = ' and '.join(p_['name'] for p_ in PROPS)
        ps = ' and '.join(p_.get('short', p_['name']) for p_ in PROPS)
        site_row = next((h for h in P_ROWS if h.get('site')), None)
        site_say = (f' On the subject site’s plane: {site_row["plane"]["sunH"]:.1f} h today, {site_row["plane"]["sunWithProposalH"]:.1f} h with it, '
                    f'{fmt_h(site_row["plane"]["takenByProposalH"])} h taken.' if site_row and 'sunWithProposalH' in site_row['plane'] else '')
        is_ex = all(p_.get('existing') for p_ in PROPS)
        ex_say = ''
        if is_ex:
            site_E = next((pc['E'] for pc in pieces if g_inter(pc['poly'], site_poly).area > 2), None)
            for p_ in PROPS:
                ex_say += (f' Its roof is at RL {p_["roofRL"]:.1f}, {p_["existingM"]:g} m over its ground'
                           + (f', with a plant room of about {p_["plantSqm"]} m² to {p_["plantM"]:.0f} m (RL {p_["plantRL"]:.1f}) on it' if 'plantSqm' in p_ else '')
                           + f'; the plane stands at RL {min(pc["E"] for pc in pieces):.1f} to {max(pc["E"] for pc in pieces):.1f}'
                           + (f', over the subject site at RL {site_E:.1f}' if site_E is not None else '') + '.')

        def lv_say(r):
            nm = 'at ground' if r['levelM'] == 0 else (f'at the plane ({r["levelM"]:g} m)' if r['plane'] else f'at {r["levelM"]:g} m')
            if r['takenH'] < 0.004:
                return f'none {nm}'
            return f'{fmt_h(r["takenH"])} h {nm} ({fmt_clock(r["fromMin"])} to {fmt_clock(r["toMin"])})'
        prof_say = (' On the subject site, a level across the whole lot, everything else as it stands today, it takes '
                    + ', '.join(lv_say(r) for r in SITE_PROFILE) + '.') if SITE_PROFILE else ''
        three_plans('shadow-plane-proposal', f'{p_title}: {pn}', sub_ + f', the {cas["name"]} standing in both', [
            dict(title=f'Without {ps}' if is_ex else 'Today, the William Street towers standing', rgba=band_rgba(n_all, on_plane), num=lambda h: fmt_h(h['plane']['sunH']), ncol=n_all,
                 foot=f'{pf["sunH"]:.1f} h of sun on average, its lot left out', mode='today'),
            dict(title=f'With {ps} as it stands' if is_ex else f'With {ps}', rgba=band_rgba(n_pr, on_plane_pr), num=lambda h: fmt_h(h['plane']['sunWithProposalH']) if 'sunWithProposalH' in h['plane'] else None,
                 ncol=n_pr, foot=f'{pf["sunWithH"]:.1f} h of sun on average', mode='proposal'),
            dict(title=f'The hours {ps} takes', rgba=taken_rgba(n_all - n_pr, on_plane_pr), num=lambda h: fmt_h(h['plane']['takenByProposalH']) if 'takenByProposalH' in h['plane'] else None,
                 ncol=None, foot=f'{fmt_h(pf["takenH"])} h taken on average', mode='taken_proposal')],
            f'{pn}: {"; ".join(p_.get("definition", "") for p_ in PROPS)}.' + ex_say
            + f' Its lot is the {"building" if is_ex else "tower"}’s, not the plane’s. {100 * pf["share2h"]:.0f} % of the rest of the plane has 2 hours of sun or more without it; '
            f'{100 * pf["share2hWith"]:.0f} % with it.' + site_say + prof_say,
            f'hours of sun {ps} takes')

print(json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in fig.items() if k not in ('byHour', 'group', 'focus')}))
print(json.dumps({k: round(v, 3) for k, v in fig['focus'].items()}))
print(json.dumps(fig['group'][:10]))
