"""Our building as the sun sees it at the times asked, not the whole hours: one A3 sheet of views from the sun on 21 June
from --from to --to every --every minutes (seven by default, 9:13 to 11:13 every 20), our west and east faces cell by
cell lit or in shadow at each instant (read as the facade sheet reads them, FACADE_MIN_ANGLE off the wall, 5 unless
set), the new buildings lettered on their roofs, a compass in each; beside them the share of each face in sun at each
instant and the scenario's figure, against another reading of it where --compare names its facade JSON.

    LORIINI=/path/to/loriini python3 -I scripts/capacity_study/future_sun_times.py out/capacity/<slug> --scene 4 \
        --scenarios <file> [--from 9:13 --to 11:13 --every 20] [--compare other/future-facade-4.json --compare-label '…'] [--label '…']

Writes future-suntimes-<n>.html beside the scene and prints its path.
"""
import html as H
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import future_facade_sun as ff  # noqa: E402

args = sys.argv[1:]
flag = lambda name, d=None: args[args.index(name) + 1] if name in args else d
OUT = args[0]
NO = int(flag('--scene', '1'))
scen = json.load(open(flag('--scenarios')))['scenarios']
LAST = len(scen)
s_ = scen[NO - 1]
MM, PT = ff.MM, ff.PT
pct = lambda x: '—' if x is None else f'{x * 100:.0f}%'


def clock_times(a, b, every):
    t0 = int(a.split(':')[0]) * 60 + int(a.split(':')[1])
    t1 = int(b.split(':')[0]) * 60 + int(b.split(':')[1])
    return [f'{m // 60}:{m % 60:02d}' for m in range(t0, t1 + 1, every)]


CLOCK = clock_times(flag('--from', '9:13'), flag('--to', '11:13'), int(flag('--every', '20')))
scene = json.load(open(os.path.join(OUT, f'future-scene-{NO}.json')))
site = next(b for b in scene['buildings'] if b['kind'] == 'site')
faces = ff.our_faces(site)
suns = ff.sun_vectors_at(scene, CLOCK)
ff.read_hourly(faces, ff.meshes_of(scene), suns, 'when')


def lit_share(side, i):
    a = lit = 0.0
    for f in faces:
        if f['blank'] or f['compass'] != side:
            continue
        w = f['length'] / max(1, round(f['length'] / ff.CELL_M))
        for c in f['cells']:
            ar = w * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
            a += ar
            lit += ar * (c['when'][i:i + 1] == '1')
    return lit / a if a else None


def we_two(path):
    """The share of our west and east faces with two hours or more, off a facade sheet's JSON."""
    if not path or not os.path.exists(path):
        return None, None
    fac = json.load(open(path))
    out = []
    for key in ('with', 'today'):
        a = two = 0.0
        for f in fac['faces']:
            if f['blank'] or f.get('compass') not in ('W', 'E'):
                continue
            w = f['length'] / max(1, round(f['length'] / fac.get('cell_m', 3.0)))
            for c in f['cells']:
                if key in c:
                    ar = w * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
                    a += ar
                    two += ar * (c[key] >= 2 - 1e-9)
        out.append(two / a if a else None)
    return out


def named(s, svg):
    """The tall buildings that stand, named where the view shows them: the William Street towers, and any other over
    40 m, written on their face a little under their top or where it leaves the view."""
    vb = [float(x) for x in svg.split('viewBox="', 1)[1].split('"', 1)[0].split()]
    x0, y0, w, h = vb
    s = ff.np.asarray(s, dtype=float)
    fwd = -s
    right = ff.np.cross(fwd, ff.np.array([0.0, 0.0, 1.0]))
    right /= ff.np.linalg.norm(right)
    up = ff.np.cross(right, fwd)
    fs = w / 26
    out = []
    for b in scene['buildings']:
        if b['kind'] != 'context':
            continue
        g = min(q['z0'] for q in b['parts'])
        top = max(q['z1'] for q in b['parts'])
        if top - g < 40:
            continue
        part = max(b['parts'], key=lambda q: q['z1'])
        cx = sum(x for x, _ in part['ring']) / len(part['ring'])
        cy = sum(y for _, y in part['ring']) / len(part['ring'])
        for z in [top - (top - g) * k for k in (0.1, 0.3, 0.5, 0.7)]:
            u, v = float(ff.np.dot((cx, cy, z), right)), -float(ff.np.dot((cx, cy, z), up))
            if x0 + fs * 3 < u < x0 + w - fs * 3 and y0 + fs < v < y0 + h - fs:
                name = ff.re.sub(r' (DARLINGHURST|WOOLLOOMOOLOO)$', '', b['name']).title().replace(' Street', ' St')
                out.append(f'<text x="{u:.1f}" y="{v:.1f}" font-size="{fs * 0.75:.1f}" font-weight="700" text-anchor="middle" fill="#333" paint-order="stroke" '
                           f'stroke="#fff" stroke-width="{fs * 0.22:.2f}"><tspan x="{u:.1f}">{H.escape(name)}</tspan><tspan x="{u:.1f}" dy="{fs * 0.85:.1f}">{top - g:.0f} m</tspan></text>')
                break
    return ''.join(out)


angle = ff.MIN_ANGLE
angle_say = 'the sun counted on a wall until it is parallel to it (0°)' if angle == 0 else f'the sun counted on a wall from {angle:g}° off it'
views = ''
for i, (t, s) in enumerate(zip(CLOCK, suns)):
    if s is None:
        continue
    alt = ff.math.degrees(ff.math.asin(s[2]))
    az = (ff.math.degrees(ff.math.atan2(s[0], s[1])) + 360) % 360
    svg = ff.sun_eye_view(scene, "site", faces, s, i, key="when", sides=("W", "E"), reach=62.0, tall=1.05, panel=97 / 124, clip="st")
    svg = svg.replace('</g></svg>', named(s, svg) + '</g></svg>')
    views += f'<div class="sv"><div class="svt">{t} <span>sun at {az:.0f}°, {alt:.0f}° up</span></div>{svg}</div>'
here = we_two(os.path.join(OUT, f'future-facade-{NO}.json'))
there = we_two(flag('--compare'))
rows = ''.join(f'<tr><td>{t}</td><td class="r">{pct(lit_share("E", i))}</td><td class="r">{pct(lit_share("W", i))}</td></tr>' for i, t in enumerate(CLOCK))
label = flag('--label', 'this reading')
cmp_label = flag('--compare-label', 'the other reading')
result = (f'<div class="sv res"><div class="big">{pct(here[0])}</div>'
          f'<div class="rl">of our west and east facades with two hours of sun or more, 9 to 3 on 21 June, {H.escape(label)}.</div>'
          + (f'<div class="rs">{H.escape(cmp_label[0].upper() + cmp_label[1:])}: {pct(there[0])}.</div>' if there and there[0] is not None else '')
          + (f'<div class="rs">Today, the baseline: {pct(here[1])}.</div>' if here[1] is not None else '')
          + f'<table class="t"><tr><th>At</th><th class="r">east face in sun</th><th class="r">west face in sun</th></tr>{rows}</table>'
          f'<div class="rs">Every {int(flag("--every", "20"))} minutes from {CLOCK[0]} to {CLOCK[-1]}, {H.escape(angle_say)}. The figure above adds the sun minute by minute, 9 to 3.</div>'
          f'<div class="key"><span style="background:{ff.SUN_LIT}"></span>our facade in sun at that time<br><span style="background:{ff.SUN_SHADE}"></span>our facade in shadow<br>'
          f'<span style="background:{ff.FILLS["new"]}"></span>the new buildings round us, lettered<br><span style="background:{ff.FILLS["context"]}"></span>what stands, the William Street towers among it</div></div>')
css = f'''@page{{size:{ff.PAGE_W}px {ff.PAGE_H}px;margin:0}} *{{box-sizing:border-box}} html,body{{margin:0;background:#fff}}
body{{width:{ff.PAGE_W}px;height:{ff.PAGE_H}px;font-family:Inter,Helvetica,Arial,sans-serif;color:#111;position:relative;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
svg text{{font-family:Inter,Helvetica,Arial,sans-serif}}
.hd{{position:absolute;left:{10 * MM:.0f}px;top:{9 * MM:.0f}px;width:{400 * MM:.0f}px}}
.kick{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a2ea6}}
h1{{font-size:{17 * PT:.1f}px;line-height:1.1;margin:{1.5 * MM:.0f}px 0 {1 * MM:.0f}px;font-weight:700;letter-spacing:-.01em}}
.hor{{font-size:{7.4 * PT:.1f}px;color:#555}}
.views{{position:absolute;left:{10 * MM:.0f}px;top:{27 * MM:.0f}px;width:{400 * MM:.0f}px;height:{262 * MM:.0f}px;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:1fr 1fr;gap:{4 * MM:.0f}px}}
.sv{{min-width:0;min-height:0;display:flex;flex-direction:column}} .sv svg{{flex:1;min-height:0;width:100%}}
.svt{{font-size:{9 * PT:.1f}px;font-weight:700;margin-bottom:{1 * MM:.0f}px}} .svt span{{font-weight:400;color:#666}}
.res{{justify-content:center;padding:0 {5 * MM:.0f}px}} .big{{font-size:{56 * PT:.1f}px;font-weight:800;line-height:1}}
.rl{{font-size:{9.5 * PT:.1f}px;font-weight:600;margin:{2 * MM:.0f}px 0 {3 * MM:.0f}px}} .rs{{font-size:{8 * PT:.1f}px;color:#333;margin-bottom:{1.2 * MM:.0f}px}}
table.t{{border-collapse:collapse;width:100%;font-size:{7.6 * PT:.1f}px;font-variant-numeric:tabular-nums;margin:{2 * MM:.0f}px 0 {2 * MM:.0f}px}}
.t th{{text-align:left;font-weight:600;border-bottom:{.3 * MM:.1f}px solid #111;padding:{.7 * MM:.1f}px {.5 * MM:.1f}px}} .t td{{border-bottom:{.15 * MM:.1f}px solid #ccc;padding:{.7 * MM:.1f}px {.5 * MM:.1f}px}} .t .r{{text-align:right}}
.key{{font-size:{7.2 * PT:.1f}px;color:#444;margin-top:{3 * MM:.0f}px;line-height:1.9}} .key span{{display:inline-block;width:{4 * MM:.0f}px;height:{2.6 * MM:.0f}px;margin-right:{2 * MM:.0f}px;vertical-align:middle;border:{.15 * MM:.1f}px solid #777}}'''
head = (f'<div class="hd"><div class="kick">Future context · the view from the sun, {CLOCK[0]} to {CLOCK[-1]}</div><h1>Scenario {NO} of {LAST}, {H.escape(label)}</h1>'
        f'<div class="hor"><b style="color:#111">{H.escape(s_["title"])}.</b> Mid-winter, 21 June, every {int(flag("--every", "20"))} minutes from {CLOCK[0]} to {CLOCK[-1]}: '
        'what the sun sees is in sun, what it cannot see is in shadow; our west and east faces drawn cell by cell.</div></div>')
path = os.path.join(OUT, f'future-suntimes-{NO}.html')
open(path, 'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>{head}<div class="views">{views}{result}</div></body></html>')
print(path)
