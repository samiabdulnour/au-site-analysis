"""The mid-winter sun on the new buildings round us, read and drawn as our own facades are (future_facade_sun.py): each
new building's walls, podium and tower, cut into cells about 3 m wide and a storey high, each read at its middle a metre
over its floor, every FACADE_STEP_MIN minutes from 9 to 3 on 21 June (1 here unless set: to the minute), a cell having
the sun where the sun stands more than 5 degrees off its wall and nothing stands between; a wall on a party edge holds
no window. Each building's figures whole, and its podium and its tower apart. For each building a sheet: its massing from
the south-west and the north-east, its faces cell by cell in the yield study's bands, its faces unfolded, and its
figures, at 5 degrees and at a second --angle (0 unless set: the sun counted until it is parallel to the wall); a second sheet, the scene as the sun sees it at each whole hour
from 9 to 3, framed on it, its facade lit where the sun reaches it; and a first sheet comparing them with ours.

    LORIINI=/path/to/loriini python3 -I scripts/capacity_study/future_neighbour_sun.py out/capacity/<slug> --scene 9 \
        --scenarios <file> [--angle 0]

Writes future-neighbours-<n>.json and .csv, future-neighbours-<n>.html (the comparison), future-neighbour-<n>-<key>.html
(a sheet a building), future-neighbour-<n>-<key>-sun.html (its view from the sun at each whole hour) and
future-neighbour-<n>-<key>-one.html (the two on one sheet) beside the scene, and prints the HTML files in order, the one-sheets unless --pair; scripts/print_sheets.ts prints and binds them.
"""
import csv
import html as H
import json
import math
import os
import re
import sys

import numpy as np
from shapely.geometry import Polygon

os.environ.setdefault('FACADE_STEP_MIN', '1')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import future_facade_sun as ff  # noqa: E402  (its run is guarded; it lends its readings and drawings)

args = sys.argv[1:]
flag = lambda name, d=None: args[args.index(name) + 1] if name in args else d
OUT = args[0]
NO = int(flag('--scene', '9'))
# the second reading beside the 5 degrees: 0 unless --angle sets another, the sun counted right up to the wall's plane
STRICT = float(flag('--angle', '0'))
MAIN = ff.MIN_ANGLE                                               # the first reading's angle: FACADE_MIN_ANGLE, 5 unless set
HAS_ALT = STRICT != MAIN
MAIN_SAY = ('wherever the sun is on its side of the wall, counted until it is parallel to it (0°)' if MAIN == 0
            else f'where the sun stands more than {MAIN:g}° off its wall')
ALT_COL = 'at 0°' if STRICT == 0 else f'over {STRICT:g}°'
ALT_TD = lambda x: f'<td class="r">{x}</td>' if HAS_ALT else ''
ALT_TH = lambda x: f'<th class="r">{x}</th>' if HAS_ALT else ''
ALT_SAY = 'Counting the sun until it is parallel to the wall (0°)' if STRICT == 0 else f'Counting only sun more than {STRICT:g}° off the wall'
MM, PT = ff.MM, ff.PT

scene = json.load(open(os.path.join(OUT, f'future-scene-{NO}.json')))
scen_all = json.load(open(flag('--scenarios')))['scenarios'] if flag('--scenarios') else []
scn = scen_all[NO - 1] if len(scen_all) >= NO else {}
LAST = len(scen_all) or NO
title = scn.get('title', f'Scenario {NO}')
pnames = {pc['key']: pc['name'] for pc in scn.get('parcels', [])}
solar = json.load(open(os.path.join(OUT, f'future-solar-{NO}.json'))) if os.path.exists(os.path.join(OUT, f'future-solar-{NO}.json')) else {'buildings': {}}

occ = ff.meshes_of(scene)
suns = ff.sun_vectors(scene)
WHOLE = ff.whole_hour_suns(scene)                                  # the sun at 9, 10 … 3, as the view from the sun is drawn
STEP_WORD = ff.STEP_WORD
SIDES = ('N', 'E', 'S', 'W')
SIDE_WORD = dict(N='north', E='east', S='south', W='west')
FILLS, SUN_LIT, SUN_SHADE = ff.FILLS, ff.SUN_LIT, ff.SUN_SHADE
PANEL = 97 / 124                # a view of the sun's-eye sheet, four across and two down: its width to its height


def read_both(faces):
    """Each cell's hours at FACADE_MIN_ANGLE (5 degrees unless set) off its wall ('with') and at the second angle, --angle ('strict'), and whether it is in sun
    at each whole hour ('hourly'), as the view from the sun shows it."""
    ff.read_hourly(faces, occ, WHOLE, 'hourly')
    ff.read_hours(faces, occ, suns, 'with')
    keep = ff.FACING
    ff.FACING = math.sin(math.radians(STRICT))
    try:
        ff.read_hours(faces, occ, suns, 'strict')
    finally:
        ff.FACING = keep


NUM = {1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six'}


def tier_of(f):
    """A face's tier: the podium (the ground floor with it), or what stands over it, the tower; a building with no
    podium is all tower."""
    return 'podium' if f.get('homes') in ('none', 'podium') else 'tower'


def figures(faces, key, sides=None, tier=None):
    a = two = none = hsum = 0.0
    for f in faces:
        if f['blank'] or (sides and f['compass'] not in sides) or (tier and tier_of(f) != tier):
            continue
        w = f['length'] / max(1, round(f['length'] / ff.CELL_M))
        for c in f['cells']:
            ar = w * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
            a += ar
            hsum += ar * c[key]
            two += ar * (c[key] >= 2 - 1e-9)
            none += ar * (c[key] <= 1e-9)
    return dict(area=a, two=two / a if a else None, none=none / a if a else None, mean=hsum / a if a else None)


pct = lambda x: '—' if x is None else f'{x * 100:.0f}%'


def tag(key):
    """A building's name as the drawings write it on its roof: its letter in a black ring, ours in red."""
    return (f'<span class="tg ours">{ff.OURS_WORD}</span>' if key == 'ours' else f'<span class="tg">{H.escape(key)}</span>')


def css():
    return ff.sf.css() + f'''@page{{size:{ff.PAGE_W}px {ff.PAGE_H}px;margin:0}} *{{box-sizing:border-box}} html,body{{margin:0;background:#fff}}
body{{width:{ff.PAGE_W}px;height:{ff.PAGE_H}px;font-family:{ff.sf.STACK};color:#111;position:relative;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
svg text{{font-family:{ff.sf.STACK}}}
.hd{{position:absolute;left:{10 * MM:.0f}px;top:{9 * MM:.0f}px;width:{400 * MM:.0f}px}}
.kick{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a2ea6}}
h1{{font-size:{17 * PT:.1f}px;line-height:1.1;margin:{1.5 * MM:.0f}px 0 {1 * MM:.0f}px;font-weight:700;letter-spacing:-.01em}}
.hor{{font-size:{7.4 * PT:.1f}px;color:#555}}
.axs{{position:absolute;left:{10 * MM:.0f}px;top:{34 * MM:.0f}px;width:{196 * MM:.0f}px;height:{250 * MM:.0f}px;display:flex;flex-direction:column;gap:{4 * MM:.0f}px}}
.ax{{flex:1;display:flex;flex-direction:column;min-height:0}} .axb{{flex:1;min-height:0}}
.cap{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:{1.2 * MM:.0f}px}}
.rt{{position:absolute;left:{214 * MM:.0f}px;top:{34 * MM:.0f}px;width:{196 * MM:.0f}px;font-size:{7.2 * PT:.1f}px;line-height:1.4}}
.wide{{position:absolute;left:{10 * MM:.0f}px;top:{34 * MM:.0f}px;width:{400 * MM:.0f}px;font-size:{7.4 * PT:.1f}px;line-height:1.45}}
.lead{{font-size:{8.6 * PT:.1f}px;line-height:1.4;margin:0 0 {3 * MM:.0f}px}}
.big{{font-size:{44 * PT:.1f}px;font-weight:800;line-height:1;margin:0 0 {1 * MM:.0f}px}}
.key{{display:flex;flex-wrap:wrap;gap:{1.2 * MM:.0f}px {3.2 * MM:.0f}px;font-size:{6.4 * PT:.1f}px;margin:0 0 {4 * MM:.0f}px}}
.kb{{display:inline-flex;align-items:center;gap:{1.2 * MM:.0f}px}} .kb i{{display:inline-block;width:{6 * MM:.0f}px;height:{3.6 * MM:.0f}px}}
.elv{{margin:0 0 {1 * MM:.0f}px}} .sl{{font-size:{6.4 * PT:.1f}px;margin:0 0 {4 * MM:.0f}px;color:#333}}
.bar{{display:flex;height:{2.2 * MM:.0f}px;margin:0 0 {1 * MM:.0f}px}} .bar i{{display:block;height:100%}}
table{{border-collapse:collapse;width:100%;font-size:{7 * PT:.1f}px;font-variant-numeric:tabular-nums}}
th{{text-align:left;font-weight:600;border-bottom:{.3 * MM:.1f}px solid #111;padding:{.9 * MM:.1f}px {.6 * MM:.1f}px;vertical-align:bottom}}
td{{border-bottom:{.15 * MM:.1f}px solid #ccc;padding:{.9 * MM:.1f}px {.6 * MM:.1f}px}} td.r,th.r{{text-align:right}}
.ass{{font-size:{6 * PT:.1f}px;line-height:1.45;color:#444;margin-top:{3 * MM:.0f}px}}
.tg{{display:inline-flex;align-items:center;justify-content:center;min-width:{4.6 * MM:.0f}px;height:{4.6 * MM:.0f}px;padding:0 {1 * MM:.0f}px;border-radius:{2.3 * MM:.0f}px;background:#111;color:#fff;font-weight:800;margin-right:{1.6 * MM:.0f}px;vertical-align:middle}}
.tg.ours{{background:#fff;color:#c0161c;border:{.35 * MM:.1f}px solid #c0161c}}'''


def head(kicker, sub):
    if ff.FRAME_MM:                                                   # in a frame: a line of heading (the mark-up of 7 December)
        return f'<div class="hd"><h1>Scenario {NO} of {LAST}</h1><div class="tl">{H.escape(title)} · {H.escape(kicker)}</div></div>'
    return (f'<div class="hd"><div class="kick">Future context · {H.escape(kicker)}</div><h1>Scenario {NO} of {LAST}</h1>'
            f'<div class="hor"><b style="color:#111">{H.escape(title)}.</b> {H.escape(sub)}</div></div>')


HOW = (f'Read as our facades are read, and as the yield study reads a scheme\'s: each wall, podium and tower, cut into cells about {ff.CELL_M:g} m wide and a storey '
       f'high, each read at its middle {ff.SILL_M:g} m over its floor, every {STEP_WORD} from 9 am to 3 pm on 21 June (AEST); a cell has the sun {MAIN_SAY} '
       f'and nothing stands between, the hours added whether or not they run together. The podium '
       f'is read with the tower, its ground floor with it, as ours is; a wall on a party edge holds no window. ' + (f'Facing east on this grid, a wall can have the sun from 9:00 to 10:59 at most, 1 h 59 min, before the sun comes within 5° of it (it is behind the wall from 11:19). ' if MAIN == 5 else
       'Facing east on this grid, a wall can have the sun from 9:00 until the sun comes round behind it at 11:19, 2 h 19 min at most. ' if MAIN == 0 else '') + 'Indicative: a test of the massing.')


def band_key():
    return ''.join(f'<span class="kb"><i style="background:{c}"></i>{H.escape(l)}</span>' for c, l in zip(ff.LORIKEET, ff.LABELS))


label_of = ff.label_of


def sun_eye_svg(subject, faces, hour, s, reach=62.0, tall=1.05, panel=None):
    """The scene as the sun sees it at a whole hour, framed on the building `subject` (ff.sun_eye_view)."""
    return ff.sun_eye_view(scene, subject, faces, s, hour - 9, reach=reach, tall=tall, panel=panel)

def hourly_share(faces):
    """The share of a building's facade (its party walls aside) in sun at each whole hour, by area."""
    out = []
    for hi in range(len(WHOLE)):
        a = lit = 0.0
        for f in faces:
            if f['blank']:
                continue
            w = f['length'] / max(1, round(f['length'] / ff.CELL_M))
            for c in f['cells']:
                ar = w * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
                a += ar
                lit += ar * (c.get('hourly', '')[hi:hi + 1] == '1')
        out.append(lit / a if a else 0.0)
    return out


def eye_views(b, faces, panel=None):
    """The building's views from the sun at each whole hour from 9 to 3, each in its panel with its title."""
    views = ''
    for hour, s in zip(range(9, 16), WHOLE):
        if s is None:
            continue
        alt = math.degrees(math.asin(s[2]))
        az = (math.degrees(math.atan2(s[0], s[1])) + 360) % 360
        views += f'<div class="sv"><div class="svt">{hour}:00 <span>sun at {az:.0f}°, {alt:.0f}° up</span></div>{sun_eye_svg(b["id"], faces, hour, s, panel=panel)}</div>'
    return views


SUN_KEY = (f'<span style="background:{SUN_LIT}"></span>its facade in sun at that hour<br><span style="background:{SUN_SHADE}"></span>its facade in shadow<br>'
           f'<span style="background:{FILLS["new"]};border-color:#111"></span>its party walls, not read<br>'
           f'<span style="background:{FILLS["new"]}"></span>the other new buildings, named on their roofs<br>'
           f'<span style="background:{FILLS["site"]};border-color:#c0161c"></span>our building')


def sun_eye_sheet(b, faces, name, a5, aS):
    """A building's view from the sun: the scene as the sun sees it at each whole hour from 9 to 3, framed on it, its
    facade lit where the sun reaches it, and its figures."""
    views = eye_views(b, faces)
    shares = hourly_share(faces)
    hrs = ''.join(f'<tr><td>{h}:00</td><td class="r">{v * 100:.0f}%</td></tr>' for h, v in zip(range(9, 16), shares))
    result = (f'<div class="sv res"><div class="rbig">{pct(a5["two"])}</div>'
              f'<div class="rl">of its facade has two hours of sun or more, 9 to 3 on 21 June.</div>'
              f'<div class="rs">No sun at all on {pct(a5["none"])} of it; on average {a5["mean"]:.1f} h.</div>'
              + (f'<div class="rs">{ALT_SAY}: {pct(aS["two"])}.</div>' if HAS_ALT else '')
              + f''
              f'<div class="rs">Read cell by cell, as its facade sheet reads it, every face, podium and tower, but its party walls, timed to the {STEP_WORD}{", at 0°: the sun counted until it is parallel to the wall" if MAIN == 0 else ""}. '
              f'The views are the whole hours; the figures add the sun between them.</div>'
              f'<table class="rt2"><tr><th>At</th><th class="r">facade in sun</th></tr>{hrs}</table>'
              f'<div class="rkey"><span style="background:{SUN_LIT}"></span>its facade in sun at that hour<br><span style="background:{SUN_SHADE}"></span>its facade in shadow<br>'
              f'<span style="background:{FILLS["new"]};border-color:#111"></span>its party walls, not read<br>'
              f'<span style="background:{FILLS["new"]}"></span>the other new buildings, named on their roofs<br>'
              f'<span style="background:{FILLS["site"]};border-color:#c0161c"></span>{ff.OURS_WORD.lower()}</div></div>')
    body = (head(f'the view from the sun on {name}', f'{name}: mid-winter, 21 June, each whole hour from 9 to 3. What the sun sees is in sun, what it cannot see is in shadow.')
            + f'<div class="views">{views}{result}</div>')
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}{eye_css()}</style></head><body>{body}</body></html>'


def eye_css():
    return (f'.views{{position:absolute;left:{10 * MM:.0f}px;top:{27 * MM:.0f}px;width:{400 * MM:.0f}px;height:{262 * MM:.0f}px;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:1fr 1fr;gap:{4 * MM:.0f}px {4 * MM:.0f}px}}'
            f'.sv{{min-width:0;min-height:0;display:flex;flex-direction:column}} .sv svg{{flex:1;min-height:0;width:100%}}'
            f'.svt{{font-size:{9 * PT:.1f}px;font-weight:700;margin-bottom:{1 * MM:.0f}px}} .svt span{{font-weight:400;color:#666}}'
            f'.res{{justify-content:center;padding:0 {6 * MM:.0f}px}} .rbig{{font-size:{64 * PT:.1f}px;font-weight:800;line-height:1}}'
            f'.rl{{font-size:{10 * PT:.1f}px;font-weight:600;margin:{2 * MM:.0f}px 0 {4 * MM:.0f}px}} .rs{{font-size:{8.5 * PT:.1f}px;color:#333;margin-bottom:{1.2 * MM:.0f}px}}'
            f'.rt2{{width:60%;margin-top:{3 * MM:.0f}px;font-size:{7.5 * PT:.1f}px}}'
            f'.rkey{{font-size:{7.5 * PT:.1f}px;color:#444;margin-top:{4 * MM:.0f}px;line-height:1.9}} .rkey span{{display:inline-block;width:{4 * MM:.0f}px;height:{2.6 * MM:.0f}px;margin-right:{2 * MM:.0f}px;vertical-align:middle;border:{.25 * MM:.1f}px solid #777}}')


def building_sheet(b, faces, total):
    key = b['id'].split('-', 1)[1]
    name = pnames.get(key, b['name'])
    ring = min(b['parts'], key=lambda q: q['z0'])['ring']
    cx, cy = sum(x for x, _ in ring) / len(ring), sum(y for _, y in ring) / len(ring)
    views = [((-0.7071, -0.7071), 'From the south-west'), ((0.7071, 0.7071), 'From the north-east')]
    axos = ''.join(f'<div class="ax"><div class="cap">{cap}</div><div class="axb">{ff.axo_svg(scene, faces, "with", v, subject=b["id"], centre=(cx, cy))}</div></div>' for v, cap in views)
    a5, aS = figures(faces, 'with'), figures(faces, 'strict')
    storeys = max(c['storey'] for f in faces for c in f['cells'])
    t5, _ = ff.stats(faces, 'with')
    bar = '<div class="bar">' + ''.join(f'<i style="background:{ff.LORIKEET[i]};width:{t5["bands"][i] / t5["area"] * 100:.2f}%"></i>' for i in range(7) if t5['area'] and t5['bands'][i] > 0) + '</div>'
    trs = ''
    for side in SIDES:
        f5, fS = figures(faces, 'with', {side}), figures(faces, 'strict', {side})
        if not f5['area']:
            continue
        streets = sorted({f['street'] for f in faces if f['compass'] == side and f['street'] and not f['blank']})
        trs += (f'<tr><td>{SIDE_WORD[side]}{(" · " + H.escape(", ".join(streets))) if streets else ""}</td><td class="r">{f5["area"]:.0f} m²</td>'
                f'<td class="r">{f5["mean"]:.1f} h</td><td class="r"><b>{pct(f5["two"])}</b></td><td class="r">{pct(f5["none"])}</td>{ALT_TD(pct(fS["two"]))}</tr>')
    apts = ((solar['buildings'].get(b['id']) or {}).get('apts') or {}).get('planned')
    lead = (f'{pct(a5["two"])} of its facade has two hours of sun or more on 21 June, {pct(a5["none"])} none; on average {a5["mean"]:.1f} h. '
            + (f'{ALT_SAY}, {pct(aS["two"])}.' if HAS_ALT else '')
            + (f' The plan sheet\'s apartment reading of its tower, on an assumed plan, gives {pct(apts["share"])}.' if apts else ''))
    pod5, tow5, podS, towS = figures(faces, 'with', tier='podium'), figures(faces, 'with', tier='tower'), figures(faces, 'strict', tier='podium'), figures(faces, 'strict', tier='tower')
    span = lambda tier: [c['storey'] for f in faces if tier_of(f) == tier for c in f['cells']]
    row = lambda label, f5, fS, sts: (f'<tr><td>{label}, {ff.level_name(min(sts))} to {ff.level_name(max(sts))}</td><td class="r">{f5["area"]:.0f} m²</td><td class="r">{f5["mean"]:.1f} h</td>'
                                      f'<td class="r"><b>{pct(f5["two"])}</b></td><td class="r">{pct(f5["none"])}</td>{ALT_TD(pct(fS["two"]))}</tr>') if sts else ''
    pod_st, tow_st = span('podium'), span('tower')
    tiers = row('podium', pod5, podS, pod_st) + row('tower' if pod_st else 'the whole building', tow5, towS, tow_st)
    if pod_st:
        lead += f' Its podium, {ff.level_name(min(pod_st))} to {ff.level_name(max(pod_st))}: {pct(pod5["two"])}; its tower: {pct(tow5["two"])}.'
    form = (f'its tower over a {NUM.get(max(pod_st), max(pod_st))}-storey podium' if pod_st else 'one block from the ground, no podium')
    body = (head(f'sun on {name}, 21 June', f'{name}: {storeys} storeys, {form}. All its walls, podium and tower, cell by cell.')
            + f'<div class="axs">{axos}</div><div class="rt"><div class="big">{pct(a5["two"])}</div><p class="lead">{H.escape(lead)}</p>'
            + f'<div class="key">{band_key()}<span class="kb"><i style="background:{ff.BLANK}"></i>party wall, no window</span></div>'
            + ff.elevation_svg(faces, 'with', 196, 'Unfolded · podium and tower', total) + f'<div class="sl">{bar}</div>'
            + f'<table><tr><th>Its faces, the way they look</th><th class="r">facade</th><th class="r">mean</th><th class="r">2 h or more</th><th class="r">none</th>{ALT_TH("2 h+, " + ALT_COL)}</tr>{trs}'
            + f'<tr><th colspan="{6 if HAS_ALT else 5}" style="padding-top:{3 * MM:.0f}px">Its podium and its tower</th></tr>{tiers}</table>'
            + f'<div class="ass">{H.escape(HOW)}</div></div>')
    # the same on one sheet with its views from the sun: the figures, the massing and the facade unfolded on the left,
    # the seven hours on the right, three by three, their hourly shares and key in the last two places
    elev = ff.elevation_svg(faces, 'with', 196, 'Unfolded · podium and tower', total)
    vb = [float(x) for x in re.search(r'viewBox="([^"]+)"', elev).group(1).split()]
    elev_mm = 196 * vb[3] / vb[2]
    n_rows = trs.count('<tr>') + tiers.count('<tr>')
    # what the left half holds besides the massing: the figure and lead, the key, the strip, its bar and the tables
    axo_mm = max(70.0, min(150.0, 262 - (17 + 8 + 5 + elev_mm + 5 + 10 + 4.3 * n_rows + 10)))
    one_axos = ''.join(f'<div class="oax"><div class="cap">{cap}</div><div class="oaxb">{ff.axo_svg(scene, faces, "with", v, subject=b["id"], centre=(cx, cy), aspect=96 / (axo_mm - 5), labels=False)}</div></div>' for v, cap in views)
    hrs = ''.join(f'<tr><td>{h}:00</td><td class="r">{v * 100:.0f}%</td></tr>' for h, v in zip(range(9, 16), hourly_share(faces)))
    one = (f'<div class="hd"><div class="kick">Future context · scenario {NO} of {LAST} · sun on the new buildings round us, 21 June</div>'
           f'<h1 class="who"><span class="badge">{H.escape(key)}</span>{H.escape(name)}</h1>'
           f'<div class="hor"><b style="color:#111">Scenario {NO}: {H.escape(title)}.</b> {storeys} storeys, {form}. All its walls, podium and tower, cell by cell; and the scene as the sun sees it, each whole hour from 9 to 3.</div></div>'
           + f'<div class="L"><div class="top"><div class="big">{pct(a5["two"])}</div><p class="lead">{H.escape(lead)}</p></div>'
           + f'<div class="oaxs" style="height:{axo_mm * MM:.0f}px">{one_axos}</div>'
           + f'<div class="key">{band_key()}<span class="kb"><i style="background:{ff.BLANK}"></i>party wall, no window</span></div>'
           + elev + f'<div class="sl">{bar}</div>'
           + f'<table><tr><th>Its faces, the way they look</th><th class="r">facade</th><th class="r">mean</th><th class="r">2 h or more</th><th class="r">none</th>{ALT_TH("2 h+, " + ALT_COL)}</tr>{trs}'
           + f'<tr><th colspan="{6 if HAS_ALT else 5}" style="padding-top:{2 * MM:.0f}px">Its podium and its tower</th></tr>{tiers}</table></div>'
           + f'<div class="R">{eye_views(b, faces, panel=ONE_PANEL)}'
           + f'<div class="sv res2"><div class="ch">The view from the sun</div><table class="rt2"><tr><th>At</th><th class="r">facade in sun</th></tr>{hrs}</table>'
           + '<div class="rs">The views are the whole hours; the figures add the sun between them.</div></div>'
           + f'<div class="sv res2"><div class="rkey">{SUN_KEY}</div><div class="ass">{H.escape(HOW)}</div></div></div>')
    return dict(key=key, name=name, storeys=storeys, all=a5, strict=aS, apts=apts, sides={s: figures(faces, 'with', {s}) for s in SIDES}, podium=pod5, tower=tow5,
                html=f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}</style></head><body>{body}</body></html>',
                one=f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}{eye_css()}{one_css()}</style></head><body>{one}</body></html>')


ONE_AXO = 96 / 82               # a massing view on the one-sheet, two across the left half
ONE_PANEL = 63 / 80             # a view from the sun on the one-sheet, three by three on the right half


def one_css():
    """The one-sheet's own layout over the facade sheet's and the view-from-the-sun sheet's."""
    return (f'h1.who{{font-size:{22 * PT:.1f}px;display:flex;align-items:center;gap:{3 * MM:.0f}px;margin:{1.2 * MM:.0f}px 0 {1 * MM:.0f}px}}'
            f'.badge{{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:{11 * MM:.0f}px;box-sizing:border-box;padding:0 {2 * MM:.0f}px;height:{11 * MM:.0f}px;border-radius:{5.5 * MM:.0f}px;background:#111;color:#fff;font-size:{17 * PT:.1f}px;font-weight:800}}'
            f'.L{{position:absolute;left:{10 * MM:.0f}px;top:{30 * MM:.0f}px;width:{196 * MM:.0f}px;height:{259 * MM:.0f}px;font-size:{6.8 * PT:.1f}px;line-height:1.35}}'
            f'.top{{display:flex;gap:{4 * MM:.0f}px;align-items:center;margin:0 0 {2 * MM:.0f}px}} .top .big{{font-size:{34 * PT:.1f}px;margin:0;flex:none}} .top .lead{{font-size:{7.4 * PT:.1f}px;margin:0}}'
            f'.oaxs{{display:flex;gap:{4 * MM:.0f}px;height:{86 * MM:.0f}px;margin:0 0 {3 * MM:.0f}px}} .oax{{flex:1;display:flex;flex-direction:column;min-width:0}} .oaxb{{flex:1;min-height:0}}'
            f'.L .key{{margin:0 0 {2 * MM:.0f}px}} .L .sl{{margin:0 0 {2 * MM:.0f}px}} .L table{{font-size:{6.4 * PT:.1f}px}} .L td,.L th{{padding:{.6 * MM:.1f}px {.5 * MM:.1f}px}}'
            f'.R{{position:absolute;left:{214 * MM:.0f}px;top:{30 * MM:.0f}px;width:{196 * MM:.0f}px;height:{259 * MM:.0f}px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:{3 * MM:.0f}px}}'
            f'.R .svt{{font-size:{7 * PT:.1f}px;margin-bottom:{.6 * MM:.1f}px}}'
            f'.res2{{justify-content:flex-start;padding:{1 * MM:.0f}px {2 * MM:.0f}px 0}} .res2 .ch{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:{1.5 * MM:.0f}px}}'
            f'.res2 .rt2{{width:100%;margin-top:0;font-size:{6.8 * PT:.1f}px}} .res2 .rs{{font-size:{6.4 * PT:.1f}px;margin-top:{2 * MM:.0f}px}}'
            f'.res2 .rkey{{margin-top:0;font-size:{6.6 * PT:.1f}px;line-height:1.8}} .res2 .ass{{font-size:{5.2 * PT:.1f}px;line-height:1.4;margin-top:{2 * MM:.0f}px}}')


rows, files = [], []
painted, strips = {}, {}                                         # every building's faces and unfolding, for the heat page
for b in scene['buildings']:
    if b['kind'] != 'new':
        continue
    faces = ff.faces_of(b)                                       # every wall, podium and tower
    if not faces:
        continue
    read_both(faces)
    total = ff.unfold(faces)
    r = building_sheet(b, faces, total)
    painted[b['id']] = faces
    strips[r['key']] = (faces, total)
    path = os.path.join(OUT, f'future-neighbour-{NO}-{r["key"]}.html')
    open(path, 'w').write(r['html'])
    if '--pair' in args or '--one' in args:                       # the sheets a building, where asked
        eye = os.path.join(OUT, f'future-neighbour-{NO}-{r["key"]}-sun.html')
        open(eye, 'w').write(sun_eye_sheet(b, faces, r['name'], r['all'], r['strict']))
        one = os.path.join(OUT, f'future-neighbour-{NO}-{r["key"]}-one.html')
        open(one, 'w').write(r['one'])
        files += [path, eye] if '--pair' in args else [one]
    rows.append(r)

# ours, read the same way, for the comparison: every wall that can hold a window, podium and ground floor with it
site = next(b for b in scene['buildings'] if b['kind'] == 'site')
ours = ff.our_faces(site)
read_both(ours)
ours_row = dict(key='ours', name='70-76 Riley St', storeys=max(c['storey'] for f in ours for c in f['cells']), all=figures(ours, 'with'), strict=figures(ours, 'strict'),
                apts=None, sides={s: figures(ours, 'with', {s}) for s in SIDES}, podium=figures(ours, 'with', tier='podium'), tower=figures(ours, 'with', tier='tower'))

painted['site'] = ours
strips['ours'] = (ours, ff.unfold(ours))


def fit_strip(faces, total, w_mm, h_mm):
    """A building's facade unfolded, as large as fits w_mm by h_mm, its title left to the cell's own."""
    svg = ff.elevation_svg(faces, 'with', w_mm, '', total, numbers=True).replace('<div class="cap"></div>', '')
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    w_ = min(w_mm, h_mm * vb[2] / vb[3])
    return re.sub(r'style="width:[\d.]+px"', f'style="width:{w_ * MM:.0f}px"', svg, count=1)


# the every-building sheet's two columns, left, top, width and height in mm: the views with the key under them, and the
# buildings' strips; in a frame, its own (SHEET_FRAME, the mark-up of 7 December)
if ff.FRAME_MM:
    HX = (3, 12, 140, ff.FRAME_MM[1] - 12 - 9)
    HG = (148, 12, ff.FRAME_MM[0] - 151, ff.FRAME_MM[1] - 14)
else:
    HX, HG = (10, 27, 196, 252), (214, 27, 196, 262)
HX_ASPECT = HX[2] / ((HX[3] - 3) / 2 - 5) if ff.FRAME_MM else 196 / 118


def heat_sheet():
    """One sheet a scenario, every building's sun together: the scene from the south-west and the north-east with ours
    and every new building cell by cell in its hours, and each one's facade unfolded beside, with its figures."""
    cs_ = [Polygon(min(b['parts'], key=lambda q: q['z0'])['ring']).centroid for b in scene['buildings'] if b['id'] in painted]
    centre = (sum(c.x for c in cs_) / len(cs_), sum(c.y for c in cs_) / len(cs_))
    views = [((-0.7071, -0.7071), 'From the south-west'), ((0.7071, 0.7071), 'From the north-east')]
    axos = ''.join(f'<div class="hx"><div class="cap">{cap}</div><div class="hxb">{ff.axo_svg(scene, ours, "with", v, centre=centre, frame=14.0, aspect=HX_ASPECT, painted=painted, labels=True)}</div></div>' for v, cap in views)
    order = [ours_row] + rows
    n = len(order)
    per_row = 1 if n <= 4 else 2                                  # a full row each where there are few, long strips flat else
    nrows = (n + per_row - 1) // per_row
    cell_h = (HG[3] - 4 * (nrows - 1)) / nrows
    # one scale for every strip: the metres a millimetre the largest needs to fit its cell, wide or tall
    cw_ = HG[2] if per_row == 1 else (HG[2] - 4) / 2
    ch_ = cell_h - 15
    k_ = 0.0
    for r in order:
        faces_, (L_, _f) = strips[r['key']]
        zmax_ = max(ff.H_of(max(f['storeys'])) for f in faces_)
        k_ = max(k_, (L_ + 15) / cw_, (zmax_ + 12) / ch_, (zmax_ + 3) / (ch_ - 8.8))
    cells = ''
    for r in order:
        faces_, total_ = strips[r['key']]
        a, pod, tow = r['all'], r.get('podium') or {}, r.get('tower') or {}
        tiers_ = (f' · podium {pct(pod.get("two"))} / tower {pct(tow.get("two"))}' if pod.get('area') else '')
        cells += (f'<div class="hc"><div class="hn">{tag(r["key"])}<b>{H.escape(r["name"])}</b><span class="hp">{pct(a["two"])}</span></div>'
                  f'<div class="hf"><b>{pct(a["two"])}</b> of its facade with 2 h or more · none {pct(a["none"])}{tiers_}; under each face, its share with 2 h or more</div>'
                  f'<div class="hs">{ff.elevation_svg(faces_, "with", (total_[0] + 15) / k_, "", total_, numbers=True).replace(chr(60) + "div class=" + chr(34) + "cap" + chr(34) + "></div>", "")}</div></div>')
    key_ = f'<div class="key hk">{band_key()}<span class="kb"><i style="background:{ff.BLANK}"></i>party wall, no window</span></div>'
    hcss = (f'.hxs{{position:absolute;left:{HX[0] * MM:.0f}px;top:{HX[1] * MM:.0f}px;width:{HX[2] * MM:.0f}px;height:{HX[3] * MM:.0f}px;display:flex;flex-direction:column;gap:{3 * MM:.0f}px}}'
            f'.hx{{flex:1;display:flex;flex-direction:column;min-height:0}} .hxb{{flex:1;min-height:0}}'
            f'.hk{{position:absolute;left:{HX[0] * MM:.0f}px;top:{(HX[1] + HX[3] + 3) * MM:.0f}px;margin:0}}'
            + (ff.frame_head_css() if ff.FRAME_MM else '') +
            f'.hg{{position:absolute;left:{HG[0] * MM:.0f}px;top:{HG[1] * MM:.0f}px;width:{HG[2] * MM:.0f}px;height:{HG[3] * MM:.0f}px;display:grid;grid-template-columns:repeat({per_row},1fr);grid-template-rows:repeat({nrows},1fr);gap:{4 * MM:.0f}px}}'
            f'.hc{{min-width:0;min-height:0;border-top:{.3 * MM:.1f}px solid #111;padding-top:{1.5 * MM:.0f}px}} .hn{{font-size:{7.6 * PT:.1f}px;display:flex;align-items:center}}'
            f'.hp{{margin-left:auto;font-size:{18 * PT:.1f}px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums}}'   # its share with 2 h or more, at a glance
            f'.hf{{font-size:{6.6 * PT:.1f}px;color:#333;margin:{1 * MM:.0f}px 0 {2 * MM:.0f}px}} .hs .elv{{margin:0}}')
    body = (head('sun on every building, 21 June', 'Ours and every new building round us, cell by cell in their hours of sun, from the south-west and the north-east; '
                 'each one\'s facade unfolded beside at one scale, its figures over it.')
            + f'<div class="hxs">{axos}</div>{key_}<div class="hg">{cells}</div>')
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}{hcss}</style></head><body>{body}</body></html>'


def ours_sheet():
    """Our design on one sheet, as the facade sheet and the view from the sun read it (future-facade-<n>.json): its
    figure against the baseline, its massing from the south-west and the north-east cell by cell, its facade unfolded
    in the baseline and with the scenario, each face's figure on it, its faces in a table; and on the right the scene as
    the sun sees it at each whole hour, our west and east faces cell by cell."""
    fac = json.load(open(os.path.join(OUT, f'future-facade-{NO}.json')))
    faces = fac['faces']
    total = ff.unfold(faces)
    has_today = any('today' in c for f in faces for c in f['cells'])
    we = lambda k_: figures(faces, k_, {'W', 'E'})
    w_, t_ = we('with'), (we('today') if has_today else None)
    a_ = figures(faces, 'with')
    base = 'today round us'                                    # not "the baseline" (the mark-up of 7 December)
    lead = (f'of our west and east facades with two hours of sun or more on 21 June' + (f', against {pct(t_["two"])} {base}' if t_ else '') + '. '
            f'The whole facade: {pct(a_["two"])}, no sun on {pct(a_["none"])}, on average {a_["mean"]:.1f} h.')
    views = [((-0.7071, -0.7071), 'From the south-west'), ((0.7071, 0.7071), 'From the north-east')]
    axos = ''.join(f'<div class="oax"><div class="cap">{cap}</div><div class="oaxb">{ff.axo_svg(scene, faces, "with", v, aspect=94 / 92, labels=True)}</div></div>' for v, cap in views)
    def strip(k_, cap):
        svg = ff.elevation_svg(faces, k_, 94, '', total, numbers=True).replace('<div class="cap"></div>', '')
        vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
        w_mm = min(94, 46 * vb[2] / vb[3])
        return f'<div class="ost"><div class="cap">{cap}</div>' + re.sub(r'style="width:[\d.]+px"', f'style="width:{w_mm * MM:.0f}px"', svg, count=1) + '</div>'
    strips_ = (strip('today', f'Unfolded · {base}') if has_today else '') + strip('with', 'Unfolded · with the scenario')
    tw, rw = ff.stats(faces, 'with')
    tt, rt = ff.stats(faces, 'today') if has_today else (None, {})
    trs = ''
    for d in ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']:
        if d not in rw:
            continue
        r_ = rw[d]
        q_ = rt.get(d) if rt else None
        st = ', '.join(sorted(r_['street']))
        trs += (f'<tr><td>{ff.COMPASS_WORD[d]}{(" · " + H.escape(st)) if st else ""}</td><td class="r">{r_["area"]:.0f} m²</td>'
                + (f'<td class="r">{pct(q_["two"] / q_["area"]) if q_ and q_["area"] else ""}</td>' if has_today else '')
                + f'<td class="r"><b>{pct(r_["two"] / r_["area"])}</b></td><td class="r">{r_["hours"] / r_["area"]:.1f} h</td></tr>')
    table = (f'<table><tr><th>Our faces, the way they look</th><th class="r">facade</th>' + (f'<th class="r">{base}, 2 h+</th>' if has_today else '')
             + f'<th class="r">with it, 2 h+</th><th class="r">mean</th></tr>{trs}</table>')
    key_ = f'<div class="key">{band_key()}<span class="kb"><i style="background:{ff.BLANK}"></i>party wall, no window</span></div>'
    eyes = ''
    hrs = ''
    for hour, s_ in zip(range(9, 16), WHOLE):
        if s_ is None:
            continue
        alt = math.degrees(math.asin(s_[2]))
        az = (math.degrees(math.atan2(s_[0], s_[1])) + 360) % 360
        eyes += (f'<div class="sv"><div class="svt">{hour}:00 <span>sun at {az:.0f}°, {alt:.0f}° up</span></div>'
                 + ff.sun_eye_view(scene, 'site', faces, s_, hour - 9, key='hourly', sides=('W', 'E'), panel=ONE_PANEL, clip='ou') + '</div>')
        lit = ar = 0.0
        for f in faces:
            if f['blank'] or f['compass'] not in ('W', 'E'):
                continue
            w__ = f['length'] / max(1, round(f['length'] / ff.CELL_M))
            for c in f['cells']:
                a__ = w__ * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
                ar += a__
                lit += a__ * (c.get('hourly', '')[hour - 9:hour - 8] == '1')
        hrs += f'<tr><td>{hour}:00</td><td class="r">{lit / ar * 100:.0f}%</td></tr>' if ar else ''
    right = (f'<div class="R">{eyes}<div class="sv res2"><div class="ch">The view from the sun</div><table class="rt2"><tr><th>At</th><th class="r">west and east in sun</th></tr>{hrs}</table>'
             '<div class="rs">The views are the whole hours; the figures add the sun between them. Our west and east faces are drawn in cells, as the figure reads them.</div></div>'
             f'<div class="sv res2"><div class="rkey"><span style="background:{SUN_LIT}"></span>our facade in sun at that hour<br><span style="background:{SUN_SHADE}"></span>our facade in shadow<br>'
             f'<span style="background:{FILLS["new"]}"></span>the new buildings round us<br><span style="background:{FILLS["context"]}"></span>what stands</div>'
             f'<div class="ass">{H.escape(HOW)}</div></div></div>')
    body = (f'<div class="hd"><div class="kick">Future context · scenario {NO} of {LAST} · sun on our building, 21 June</div>'
            f'<h1 class="who"><span class="badge ours">{ff.OURS_WORD}</span>70-76 Riley St</h1>'
            f'<div class="hor"><b style="color:#111">Scenario {NO}: {H.escape(title)}.</b> Its facade cell by cell, every wall that can hold a window, and the scene as the sun sees it, each whole hour from 9 to 3.</div></div>'
            f'<div class="L"><div class="top"><div class="big">{pct(w_["two"])}</div><p class="lead">{H.escape(lead)}</p></div>'
            f'<div class="oaxs" style="height:{98 * MM:.0f}px">{axos}</div>{key_}<div class="osts">{strips_}</div>{table}</div>{right}')
    ocss = (f'.badge.ours{{width:auto;padding:0 {2.4 * MM:.0f}px;border-radius:{5.5 * MM:.0f}px;background:#fff;color:#c0161c;border:{.5 * MM:.1f}px solid #c0161c;font-size:{13 * PT:.1f}px}}'
            f'.osts{{display:flex;gap:{4 * MM:.0f}px;margin:0 0 {2 * MM:.0f}px}} .ost{{flex:1;min-width:0}} .ost .elv{{margin:0}}')
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}{eye_css()}{one_css()}{ocss}</style></head><body>{body}</body></html>'


oursp = os.path.join(OUT, f'future-ours-{NO}.html')
open(oursp, 'w').write(ours_sheet())

heat = os.path.join(OUT, f'future-heat-{NO}.html')
open(heat, 'w').write(heat_sheet())
files = files if ('--pair' in args or '--one' in args) else [heat]

table = ''
for r in [ours_row] + rows:
    sides = ''.join(f'<td class="r">{pct(r["sides"][s]["two"])}</td>' for s in SIDES)
    table += (f'<tr><td>{tag(r["key"])}<b>{H.escape(r["name"])}</b></td><td class="r">{r["storeys"]}</td><td class="r">{r["all"]["area"]:.0f} m²</td>'
              f'<td class="r"><b>{pct(r["all"]["two"])}</b></td><td class="r">{pct(r["all"]["none"])}</td><td class="r">{r["all"]["mean"]:.1f} h</td>'
              f'<td class="r">{pct(r["podium"]["two"])}</td><td class="r">{pct(r["tower"]["two"])}</td>'
              f'{ALT_TD(pct(r["strict"]["two"]))}{sides}<td class="r">{pct(r["apts"]["share"]) if r["apts"] else "—"}</td></tr>')
summary = (head('sun on every new building, 21 June', 'Every new building round us, and ours, read the same way: the share of its facade with two hours of sun or more.')
           + f'<div class="wide"><table><tr><th>Building</th><th class="r">storeys</th><th class="r">facade</th><th class="r">2 h or more</th><th class="r">none</th>'
           + f'<th class="r">mean</th><th class="r">podium, 2 h+</th><th class="r">tower, 2 h+</th>{ALT_TH("2 h+, " + ALT_COL)}' + ''.join(f'<th class="r">{SIDE_WORD[s]}, 2 h+</th>' for s in SIDES)
           + f'<th class="r">apartments, plan sheet</th></tr>{table}</table>'
           + f'<div class="ass" style="margin-top:{6 * MM:.0f}px;font-size:{7 * PT:.1f}px">{H.escape(HOW)} Every building, ours with them, is read on every wall that can hold a window, its podium and ground floor with them; the podium columns are the storeys under each tower, ground floor up; a building with no podium has none. '
           + 'The plan sheet\'s apartment column reads each neighbour on an assumed plan (bays along its long walls, corner apartments on both their walls) at the whole hours, '
           + 'as three hourly views of the sun show it; it is not a facade figure.</div>'
           + '<div style="margin-top:8mm">' + '</div></div>')
spath = os.path.join(OUT, f'future-neighbours-{NO}.html')
open(spath, 'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{css()}</style></head><body>{summary}</body></html>')

json.dump(dict(scene=NO, step_min=ff.STEP_MIN, angle=MAIN, strict=STRICT if HAS_ALT else None, rows=[{k: v for k, v in r.items() if k not in ('html', 'one')} for r in [ours_row] + rows]),
          open(os.path.join(OUT, f'future-neighbours-{NO}.json'), 'w'), indent=1, default=float)
with open(os.path.join(OUT, f'future-neighbours-{NO}.csv'), 'w', newline='') as fh:
    w = csv.writer(fh)
    w.writerow(['key', 'building', 'storeys', 'facade m2', f'2h+ ({MAIN:g}deg)', 'none', 'mean h', 'podium 2h+', 'tower 2h+'] + ([f'2h+ ({STRICT:g}deg)'] if HAS_ALT else []) + [f'{SIDE_WORD[s]} 2h+' for s in SIDES] + [f'{SIDE_WORD[s]} mean h' for s in SIDES] + ['apartments, plan sheet'])
    for r in [ours_row] + rows:
        w.writerow([r['key'], r['name'], r['storeys'], round(r['all']['area']), pct(r['all']['two']), pct(r['all']['none']), f"{r['all']['mean']:.1f}", pct(r['podium']['two']), pct(r['tower']['two'])] + ([pct(r['strict']['two'])] if HAS_ALT else [])
                   + [pct(r['sides'][s]['two']) for s in SIDES] + [f"{r['sides'][s]['mean']:.1f}" if r['sides'][s]['mean'] is not None else '' for s in SIDES]
                   + [pct(r['apts']['share']) if r['apts'] else ''])
print('\n'.join([spath] + files))
