#!/usr/bin/env python3
"""An office's unit type sheets read into a unit library the yield deck plans its typical floors with.

    python3 scripts/unit_library/import_units.py <sheets.pdf | folder of sheets> [-o library/units.json]

A sheet is one apartment type as Archicad publishes it: an A3 page at 1:100, layered, the plan at the left in its
module (the dashed grid lines round it, its overall dimensions on them), an axonometric at the right, and a title
block naming the type (UT2.2A), its kind (2 BEDROOM) and its interior and external areas. Every sheet is drawn the
same way up: the corridor it is entered from along the top, its facade along the bottom, a party wall either side.

What is kept of a plan: its walls (black), its doors and windows, its fixtures and joinery, its loose furniture. What
is left: the floor finishes, the zones, the dimensions and notes. The shell (the walls round the unit, its windows,
its balcony) is on the notes layer with the dimensions, so a dimension is told by its ticks: a short stroke at 45
degrees, and the straight strokes that run through one.

Each unit is written in metres, x along the corridor from the module's left grid line and y from the corridor to
the facade, with its module (w, d), the box its linework reaches (a balcony may stand out past the module), its
areas, and its aspect: `single` where both sides are party walls, `corner` where one side is open as well as the
facade, `through` where the corridor side is open too. A sheet of a unit on two floors (two plans) is not read.

An adaptable type (one drawn with its adaptable layout: walls on the adaptable layers) is marked `adaptable`; a
type that is not keeps nothing of those layers, where a sheet has only a symbol.

Needs pypdf and pdfplumber. The library is the office's own work: it is not kept in this repository (library/ is
ignored); the deck reads library/units.json, or the file UNIT_LIBRARY names, where there is one.
"""
import argparse, collections, json, math, os, re, sys

import pdfplumber
from pypdf import PdfReader
from pypdf.generic import ContentStream, IndirectObject

PT_M = 72 / 25.4 * 10      # points to a metre at 1:100
# the layers a plan is read from, and what each holds (an adaptable unit keeps its fittings on the "PRE" layers)
KEEP = {'01 | Wall.Unit Internal': 'wall', '01 | Wall.Internal': 'wall', '09 | Adaptable PRE.Walls': 'wall',
        '02 | Fixtures': 'fit', '02 | Joinery': 'fit', '09 | Adaptable PRE': 'fit',
        '02 | Furniture.Loose': 'fur', '09 | Adaptable PRE.Furnitures': 'fur'}
SHELL = '05 | Dims/Notes.Unit Types'
BEDS = {'STUDIO': 'studio', '1 BEDROOM': 'one', '2 BEDROOM': 'two', '3 BEDROOM': 'three', '4 BEDROOM': 'four'}


# ---- a page's painted paths, each with the layer it was drawn on -------------------------------------------------

def _mul(m, n):
    # (a b c d e f) as PDF writes a matrix; m applied first, then n
    a, b, c, d, e, f = m
    A, B, C, D, E, F = n
    return (a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F)


def _at(m, x, y):
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def _layer(props, key):
    try:
        o = props[key]
        o = o.get_object() if isinstance(o, IndirectObject) else o
        return str(o.get('/Name') or key)
    except Exception:
        return str(key)


def page_paths(reader, pno):
    """The page's paths as dicts: layer, fill and stroke (rgb or None), width, subpaths.

    The content stream is read operator by operator, since the common extractors drop which layer (optional content
    group) an object is on. A subpath is a list of ('M', x, y) / ('L', x, y) / ('C', x1, y1, x2, y2, x, y) / ('Z',),
    in the page's points, y up.
    """
    page, out = reader.pages[pno], []

    def colour(v):
        v = [float(x) for x in v if isinstance(x, (int, float))]
        if len(v) == 1: return (v[0],) * 3
        if len(v) == 3: return tuple(v)
        if len(v) == 4: return tuple((1 - x) * (1 - v[3]) for x in v[:3])
        return None

    def run(stream, resources, ctm0, layers0):
        props = (resources.get('/Properties') or {}) if resources else {}
        xobjs = (resources.get('/XObject') or {}) if resources else {}
        st = {'ctm': ctm0, 'fill': (0.0, 0.0, 0.0), 'stroke': (0.0, 0.0, 0.0), 'w': 1.0}
        stack, layers = [], list(layers0)
        subs, cur, here, start = [], None, None, None

        def paint(fill, stroke):
            nonlocal subs, cur
            if cur: subs.append(cur)
            if subs:
                m = st['ctm']
                out.append({'layer': layers[-1] if layers else None, 'fill': st['fill'] if fill else None, 'stroke': st['stroke'] if stroke else None,
                            'width': st['w'] * abs(m[0] * m[3] - m[1] * m[2]) ** 0.5, 'subpaths': subs})
            subs, cur = [], None

        for operands, op in ContentStream(stream, reader).operations:
            op = op.decode('latin1') if isinstance(op, bytes) else op
            if op == 'q': stack.append(dict(st))
            elif op == 'Q':
                if stack: st = stack.pop()
            elif op == 'cm': st['ctm'] = _mul(tuple(float(x) for x in operands), st['ctm'])
            elif op == 'w': st['w'] = float(operands[0])
            elif op in ('rg', 'g', 'k', 'sc', 'scn'):
                c = colour(operands)
                if c: st['fill'] = c
            elif op in ('RG', 'G', 'K', 'SC', 'SCN'):
                c = colour(operands)
                if c: st['stroke'] = c
            elif op == 'm':
                if cur: subs.append(cur)
                here = start = _at(st['ctm'], float(operands[0]), float(operands[1]))
                cur = [('M',) + here]
            elif op == 'l' and cur is not None:
                here = _at(st['ctm'], float(operands[0]), float(operands[1])); cur.append(('L',) + here)
            elif op in ('c', 'v', 'y') and cur is not None:
                p = [float(x) for x in operands]
                if op == 'c': a, b, e = _at(st['ctm'], p[0], p[1]), _at(st['ctm'], p[2], p[3]), _at(st['ctm'], p[4], p[5])
                elif op == 'v': a, b, e = here, _at(st['ctm'], p[0], p[1]), _at(st['ctm'], p[2], p[3])
                else: a, e = _at(st['ctm'], p[0], p[1]), _at(st['ctm'], p[2], p[3]); b = e
                cur.append(('C',) + a + b + e); here = e
            elif op == 'h' and cur is not None:
                cur.append(('Z',)); here = start
            elif op == 're':
                if cur: subs.append(cur)
                x, y, w, h = (float(v) for v in operands)
                q = [_at(st['ctm'], x, y), _at(st['ctm'], x + w, y), _at(st['ctm'], x + w, y + h), _at(st['ctm'], x, y + h)]
                subs.append([('M',) + q[0], ('L',) + q[1], ('L',) + q[2], ('L',) + q[3], ('Z',)]); cur = None
            elif op in ('S', 's'):
                if op == 's' and cur: cur.append(('Z',))
                paint(False, True)
            elif op in ('f', 'F', 'f*'): paint(True, False)
            elif op in ('B', 'B*', 'b', 'b*'):
                if op in ('b', 'b*') and cur: cur.append(('Z',))
                paint(True, True)
            elif op == 'n': subs, cur = [], None
            elif op == 'BDC':
                named = str(operands[0]) == '/OC' and not isinstance(operands[1], dict)
                layers.append(_layer(props, operands[1]) if named else (layers[-1] if layers else None))
            elif op == 'BMC': layers.append(layers[-1] if layers else None)
            elif op == 'EMC':
                if layers: layers.pop()
            elif op == 'Do':
                xo = xobjs.get(operands[0])
                xo = xo.get_object() if xo is not None else None
                if xo is not None and xo.get('/Subtype') == '/Form':
                    m = tuple(float(v) for v in (xo.get('/Matrix') or (1, 0, 0, 1, 0, 0)))
                    oc = xo.get('/OC')
                    run(xo, xo.get('/Resources') or resources, _mul(m, st['ctm']), layers + ([str(oc.get_object().get('/Name'))] if oc is not None else []))

    run(page.get_contents(), page.get('/Resources'), (1, 0, 0, 1, 0, 0), [])
    return out


def bbox(subpaths):
    xs, ys = [], []
    for sp in subpaths:
        for seg in sp:
            xs.extend(seg[1::2]); ys.extend(seg[2::2])
    return (min(xs), min(ys), max(xs), max(ys)) if xs else None


def dark(c): return c is not None and max(c) < 0.3
def strokes(sp): return [s for s in sp if s[0] != 'Z']


# ---- a sheet ------------------------------------------------------------------------------------------------------

def title_block(page):
    """The type's number, its kind and its areas, each read under its label in the title block."""
    words = [w for w in page.extract_words() if w['top'] > page.height - 80]
    def under(label, x_back=4, x_on=70, after=None):
        hits = [w for w in words if w['text'] == label and (after is None or w['x0'] > after)]
        if not hits: return ''
        l = min(hits, key=lambda w: w['x0'])
        return ' '.join(w['text'] for w in sorted(words, key=lambda w: w['x0']) if 3 < w['top'] - l['top'] < 10 and l['x0'] - x_back <= w['x0'] <= l['x0'] + x_on)
    number = under('NUMBER', x_back=90, x_on=30)
    kind = under('TYPE', x_on=120)
    num = lambda s: float(m.group()) if (m := re.search(r'\d+(\.\d+)?', s)) else 0.0
    return {'id': number.split()[-1] if number else '', 'type': kind.strip(), 'inner': num(under('INTERIOR')), 'outer': num(under('EXTERNAL'))}


def plan_clusters(objs):
    """The sheet's drawings by their black walls: runs of them across the page, a gap of more than 1.2 m between two."""
    blacks = [(bbox(o['subpaths']), o) for o in objs if o['layer'] is not None and o['stroke'] is None and dark(o['fill'])]
    blacks = [(b, o) for b, o in blacks if b and (b[2] - b[0]) * (b[3] - b[1]) > 0.5]
    clusters = []
    for x0, x1 in sorted((b[0], b[2]) for b, _ in blacks):
        if clusters and x0 <= clusters[-1][1] + 1.2 * PT_M: clusters[-1][1] = max(clusters[-1][1], x1)
        else: clusters.append([x0, x1])
    return blacks, [c for c in clusters if c[1] - c[0] > 2.5 * PT_M]


def grid_lines(objs, x0, x1, y0, y1):
    """The module's grid: the lines of the notes layer drawn in dashes that overshoot the plan at both ends."""
    vert, horz = collections.defaultdict(list), collections.defaultdict(list)
    for o in objs:
        if o['layer'] != SHELL or o['stroke'] is None or o['fill'] is not None: continue
        for sp in o['subpaths']:
            s = strokes(sp)
            if len(s) != 2 or s[1][0] != 'L': continue
            (ax, ay), (bx, by) = s[0][1:3], s[1][1:3]
            if abs(ax - bx) < 0.05 and abs(ay - by) > 0.5: vert[round((ax + bx) / 2, 1)].append((min(ay, by), max(ay, by)))
            elif abs(ay - by) < 0.05 and abs(ax - bx) > 0.5: horz[round((ay + by) / 2, 1)].append((min(ax, bx), max(ax, bx)))
    def through(groups, lo, hi):
        return sorted(at for at, ds in groups.items() if len(ds) >= 5 and min(d[0] for d in ds) < lo - 3 and max(d[1] for d in ds) > hi + 3)
    return ([v for v in through(vert, y0, y1) if x0 - 2 * PT_M < v < x1 + 2 * PT_M], [h for h in through(horz, x0, x1) if y0 - 6 * PT_M < h < y1 + 6 * PT_M])


def covered(intervals, length):
    tot, end = 0.0, None
    for a, b in sorted(i for i in intervals if i[1] > i[0]):
        if end is None or a > end: tot += b - a; end = b
        elif b > end: tot += b - end; end = b
    return tot / length if length > 0 else 0


ADAPTABLE = '09 | Adaptable PRE'


def unit_of(reader, pno, meta):
    objs = page_paths(reader, pno)
    # an adaptable type draws its adaptable layout: walls of its own; another sheet has a symbol on the layer at most
    adaptable = any(o['layer'] == ADAPTABLE + '.Walls' for o in objs)
    blacks, clusters = plan_clusters(objs)
    if len(clusters) != 2: return None, f'{max(0, len(clusters) - 1)} plans on the sheet'
    c = clusters[0]
    bs = [b for b, _ in blacks if b[0] >= c[0] - 1 and b[2] <= c[1] + 1]
    by0, by1 = min(b[1] for b in bs), max(b[3] for b in bs)
    gv, gh = grid_lines(objs, c[0], c[1], by0, by1)
    if len(gv) != 2 or len(gh) != 2: return None, f'its grid is {len(gv)} by {len(gh)} lines'
    gx0, gx1, gy_top, gy_bot = gv[0], gv[1], max(gh), min(gh)
    W, D = (gx1 - gx0) / PT_M, (gy_top - gy_bot) / PT_M
    # the plan's own part of the sheet: its walls, and what its balcony reaches past them
    M = 0.06 * PT_M
    inside = lambda b: b is not None and b[0] >= c[0] - M and b[2] <= c[1] + M and b[1] >= by0 - M and b[3] <= by1 + M
    U = lambda x: (x - gx0) / PT_M
    V = lambda y: (gy_top - y) / PT_M
    walls, kept, ticks, shell = [], {'line': [], 'fit': [], 'fur': []}, [], []
    for o in objs:
        lay = o['layer']
        if lay is None or not inside(bbox(o['subpaths'])): continue
        if lay.startswith(ADAPTABLE) and not adaptable: continue
        if o['fill'] is not None and o['stroke'] is None:
            if dark(o['fill']) and (lay in KEEP or lay == SHELL): walls.extend(o['subpaths'])
            continue
        if not dark(o['stroke']): continue
        if lay in KEEP:
            if KEEP[lay] == 'wall' and o['width'] > 0.2: continue       # (a black wall's own outline)
            kept['line' if KEEP[lay] == 'wall' else KEEP[lay]].extend(o['subpaths'])
        elif lay == SHELL and o['width'] <= 0.2:
            for sp in o['subpaths']:
                s = strokes(sp)
                if len(s) == 2 and s[1][0] == 'L':
                    (ax, ay), (bx, by) = s[0][1:3], s[1][1:3]
                    dx, dy = abs(ax - bx), abs(ay - by)
                    if 2.5 <= math.hypot(dx, dy) <= 10 and min(dx, dy) > 0.6 * max(dx, dy): ticks.append(((ax + bx) / 2, (ay + by) / 2)); continue
                    if dx < 0.05 and (abs(ax - gx0) < 0.1 or abs(ax - gx1) < 0.1): continue      # (a dash of the grid)
                    if dy < 0.05 and (abs(ay - gy_top) < 0.1 or abs(ay - gy_bot) < 0.1): continue
                shell.append(sp)
    def dimension(sp):
        s = strokes(sp)
        if len(s) != 2 or s[1][0] != 'L': return False
        (ax, ay), (bx, by) = s[0][1:3], s[1][1:3]
        for tx, ty in ticks:
            if abs(ax - bx) < 0.05 and abs(tx - ax) < 0.4 and min(ay, by) - 0.6 <= ty <= max(ay, by) + 0.6: return True
            if abs(ay - by) < 0.05 and abs(ty - ay) < 0.4 and min(ax, bx) - 0.6 <= tx <= max(ax, bx) + 0.6: return True
        return False
    kept['line'].extend(sp for sp in shell if not dimension(sp))

    num = lambda v: ('%.2f' % v).rstrip('0').rstrip('.') if abs(v) >= 0.005 else '0'
    def d_of(subpaths, close=False):
        """An SVG path of the subpaths, metres to the centimetre: a stroke with no length or written already is left, one that follows on from the last is joined to it."""
        out, seen, last = [], set(), None
        for sp in subpaths:
            pts = [(s[0],) + tuple(round(f(v), 2) for v, f in zip(s[1:], (U, V) * 3)) for s in sp]
            body = [p for p in pts if p[0] != 'Z']
            if len(body) < 2 or all(p[-2:] == body[0][-2:] for p in body[1:]): continue
            straight = all(p[0] in 'ML' for p in body)
            key, back = tuple(pts), tuple(p[-2:] for p in reversed(body)) if straight else None
            if key in seen or (back and back in seen): continue
            seen.add(key)
            if straight: seen.add(tuple(p[-2:] for p in body))
            piece = []
            for p in pts:
                if p[0] == 'M': piece.append('' if (not close and last == p[1:3]) else f'M{num(p[1])},{num(p[2])}')
                elif p[0] == 'L': piece.append(f'L{num(p[1])},{num(p[2])}')
                elif p[0] == 'C': piece.append('C' + ' '.join(f'{num(p[i])},{num(p[i + 1])}' for i in (1, 3, 5)))
                else: piece.append('Z')
            if close and pts[-1][0] != 'Z': piece.append('Z')
            out.append(''.join(piece))
            last = None if (close or pts[-1][0] == 'Z') else body[-1][-2:]
        return ''.join(out)

    # how much of each side a thick wall covers: a party wall or a corridor wall is solid, a facade is not
    left, right, top = [], [], []
    for sp in walls:
        b = bbox([sp]); x0, x1, y0, y1 = U(b[0]), U(b[2]), V(b[3]), V(b[1])
        if x1 - x0 >= 0.15 and y1 - y0 >= 0.15 and x1 - x0 <= 0.6:
            if x0 <= 0.02 <= x1 + 0.04: left.append((max(0, y0), min(D, y1)))
            if x0 - 0.04 <= W - 0.02 and x1 >= W - 0.02: right.append((max(0, y0), min(D, y1)))
        if 0.12 <= y1 - y0 <= 0.6 and y0 >= -0.3 and y1 <= 2.6 and x1 - x0 >= 0.3: top.append((max(0, x0), min(W, x1)))
    sides = {'left': round(covered(left, D), 2), 'right': round(covered(right, D), 2), 'top': round(covered(top, W), 2)}
    open_sides = [s for s in ('left', 'right') if sides[s] < 0.5]
    aspect = 'through' if sides['top'] < 0.5 else 'corner' if open_sides else 'single'
    pts = [(U(x), V(y)) for sp in walls + kept['line'] + kept['fit'] + kept['fur'] for seg in sp for x, y in zip(seg[1::2], seg[2::2])]
    unit = {'id': meta['id'], 'beds': BEDS.get(meta['type'], ''), 'inner': meta['inner'], 'outer': meta['outer'], 'w': round(W, 3), 'd': round(D, 3),
            'box': [round(min(p[0] for p in pts), 2), round(min(p[1] for p in pts), 2), round(max(p[0] for p in pts), 2), round(max(p[1] for p in pts), 2)],
            'aspect': aspect, **({'open': open_sides} if aspect == 'corner' else {}), **({'adaptable': True} if adaptable else {}),
            'walls': d_of(walls, close=True), 'lines': d_of(kept['line']), 'fit': d_of(kept['fit']), 'fur': d_of(kept['fur'])}
    return unit, f"walls {len(walls)}, lines {len(kept['line'])} ({len(ticks)} dimension ticks), fittings {len(kept['fit'])}, furniture {len(kept['fur'])}, sides {sides}{', adaptable' if adaptable else ''}"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('source', help='a PDF of unit type sheets, or a folder of them')
    ap.add_argument('-o', '--out', default='library/units.json')
    args = ap.parse_args()
    if os.path.isdir(args.source):
        # (a folder: the sheets themselves, a type a file, not the catalogues or the check sheets beside them)
        files = sorted(os.path.join(args.source, f) for f in os.listdir(args.source) if re.fullmatch(r'UT[\w.]+\.pdf', f) and not f.endswith('_CHECK.pdf'))
    else:
        files = [args.source]
    units, skipped = {}, []
    for path in files:
        reader = PdfReader(path)
        with pdfplumber.open(path) as pdf:
            for pno, page in enumerate(pdf.pages):
                meta = title_block(page)
                if not meta['id'] or meta['id'] in units: continue
                if meta['type'] not in BEDS: skipped.append({'id': meta['id'], 'why': f"its kind reads '{meta['type']}'"}); continue
                unit, note = unit_of(reader, pno, meta)
                if unit is None:
                    skipped.append({'id': meta['id'], 'why': note}); print(f"{meta['id']:8s} not read: {note}"); continue
                units[unit['id']] = unit
                print(f"{unit['id']:8s} {unit['beds']:6s} {unit['w']:.2f} x {unit['d']:.2f} m, {unit['inner']:.0f} m2, {unit['aspect']:7s} | {note}")
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w') as f:
        json.dump({'source': os.path.basename(os.path.normpath(args.source)), 'scale': 100, 'units': list(units.values()), 'skipped': skipped}, f, separators=(',', ':'))
    print(f'{len(units)} units written to {args.out}' + (f', {len(skipped)} not read' if skipped else ''))


if __name__ == '__main__':
    sys.exit(main())
