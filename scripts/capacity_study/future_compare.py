"""The future-context scenarios side by side: one A3 sheet with each scenario's plan, the sun on our facade (the whole of
it, the headline, and its west and east faces, against today round us) and on every new building round us (whole,
podium and tower, and the precinct, all of them together), read off the sheets' own figures: future-facade-<n>.json, which
future_facade_sun.py writes, and future-neighbours-<n>.json, which future_neighbour_sun.py writes.

    python3 -I scripts/capacity_study/future_compare.py out/capacity/<slug> --scenarios <file> [--scenes 1,2,3,4]

Writes future-compare.html beside them and prints its path.
"""
import base64
import html as H
import io
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import future_facade_sun as ff  # noqa: E402

args = sys.argv[1:]
flag = lambda name, d=None: args[args.index(name) + 1] if name in args else d
OUT = args[0]
scen = json.load(open(flag('--scenarios')))['scenarios']
NOS = [int(x) for x in (flag('--scenes') or ','.join(str(i) for i in range(1, len(scen) + 1))).split(',')]
MM, PT = ff.MM, ff.PT
# --booklet [WxH]: the sheet for a booklet's frame, W by H mm (420x330 unless given), the scenarios alone, no heading and
# no note, each plan whole and the massing taking what height is left
# SHEET_FRAME=WxH (mm) draws it as that frame, as the other sheets (the mark-up of 7 December)
BOOKLET = '--booklet' in args or bool(ff.FRAME_MM)
_bk = (args[args.index('--booklet') + 1] if '--booklet' in args and args.index('--booklet') + 1 < len(args) and 'x' in args[args.index('--booklet') + 1]
       else ('x'.join(f'{v:g}' for v in ff.FRAME_MM) if ff.FRAME_MM else '420x330'))
PAGE_MM = tuple(float(v) for v in _bk.split('x')) if BOOKLET else (420.0, 297.0)
PW, PH = round(PAGE_MM[0] * MM), round(PAGE_MM[1] * MM)
pct = lambda x: '—' if x is None else f'{x * 100:.0f}%'


def facade(no):
    """Our facade's figures off its JSON: west and east, and the whole, with the scenario and in the baseline."""
    fac = json.load(open(os.path.join(OUT, f'future-facade-{no}.json')))
    out = {'angle': fac.get('min_angle', 5)}
    for key in ('with', 'today'):
        for name, sides in (('we', {'W', 'E'}), ('all', None)):
            a = two = none = hrs = 0.0
            for f in fac['faces']:
                if f['blank'] or (sides and f.get('compass') not in sides):
                    continue
                w = f['length'] / max(1, round(f['length'] / fac.get('cell_m', 3.0)))
                for c in f['cells']:
                    if key not in c:
                        continue
                    ar = w * (ff.H_of(c['storey']) - ff.storey_bottom(c['storey']))
                    a += ar
                    two += ar * (c[key] >= 2 - 1e-9)
                    none += ar * (c[key] <= 1e-9)
                    hrs += ar * c[key]
            out[(key, name)] = dict(two=two / a, none=none / a, mean=hrs / a) if a else None
    return out


def plan_thumb(no):
    """The scenario's plan: the plan of the whole that its plan sheet's run writes, small, the strings across the blocks
    alone (future-plan-<n>.svg, the mark-up of 7 December); else cut from its plan sheet."""
    svg_ = os.path.join(OUT, f'future-plan-{no}.svg')
    if os.path.exists(svg_):
        return open(svg_).read().replace('<svg ', '<svg style="display:block;width:100%;height:auto" ', 1)
    from PIL import Image
    path = os.path.join(OUT, f'future-option-{no}.png')
    if not os.path.exists(path):
        return ''
    im = Image.open(path).convert('RGB')
    w, h = im.size
    box_ = None
    html_ = os.path.join(OUT, f'future-option-{no}.html')
    if os.path.exists(html_):                                         # the plan's own box on its sheet, whole
        m = re.search(r'\.oplan\{position:absolute;left:([\d.]+)px;top:([\d.]+)px;width:([\d.]+)px;height:([\d.]+)px', open(html_).read())
        if m:
            l_, t_, w_, h_ = (float(v) for v in m.groups())
            box_ = (int(l_), int(t_), int(l_ + w_), int(t_ + h_))
    im = im.crop(box_ or (int(w * 0.02), int(h * 0.075), int(w * 0.79), int(h * 0.985)))
    im.thumbnail((2400, 2400) if BOOKLET else (1300, 1300))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=88 if BOOKLET else 82)
    return f'<img src="data:image/jpeg;base64,{base64.b64encode(buf.getvalue()).decode()}">'


def overall(rows, part):
    """The share with two hours or more of the new buildings' walls together, whole, podium or tower, each by its area."""
    got = [(r.get(part) or {}) for r in rows]
    a = sum(g.get('area') or 0 for g in got)
    return sum((g.get('area') or 0) * (g.get('two') or 0) for g in got) / a if a else None


def massing(no):
    """The scenario's massing as its plan sheet draws it, storeys on each building and ours in red, small."""
    path = os.path.join(OUT, f'future-axo-{no}.svg')
    if not os.path.exists(path):
        return ''
    svg_ = open(path).read()
    if BOOKLET:                                                       # the study alone, larger, its context cut at the edge (the mark-up of 8 December)
        svg_ = re.sub(r'viewBox="[^"]*"(\s+)data-focus="([^"]*)"', r'viewBox="\2"\1', svg_, count=1)
    return svg_.replace('<svg ', '<svg style="width:100%;height:100%;overflow:hidden" ', 1)

cols = []
for no in NOS:
    s = scen[no - 1]
    fa = facade(no)
    nb = json.load(open(os.path.join(OUT, f'future-neighbours-{no}.json')))
    rows = [r for r in nb['rows'] if r['key'] != 'ours']
    ours = next(r for r in nb['rows'] if r['key'] == 'ours')
    w_we, t_we, w_all, t_all = fa[('with', 'we')], fa[('today', 'we')], fa[('with', 'all')], fa[('today', 'all')]
    # the address alone in the table, the storeys in their column and the rest in the title (the mark-up of 8 December)
    short = lambda n: re.sub(r'\s*\([^)]*\)', '', n).split(',')[0].strip()
    trs = ''.join(f'<tr><td><span class="tg">{H.escape(r["key"])}</span>{H.escape(short(r["name"]))}</td><td class="r">{r["storeys"]}</td><td class="r"><b>{pct(r["all"]["two"])}</b></td>'
                  f'<td class="r">{pct((r.get("podium") or {}).get("two"))}</td><td class="r">{pct((r.get("tower") or {}).get("two"))}</td></tr>' for r in rows)
    if not rows:                                                      # the baseline itself: nothing round us is rebuilt
        trs = '<tr><td colspan="5">Nothing round us is rebuilt: every neighbour as it stands today.</td></tr>'
    if rows:                                                          # the new buildings together, their walls weighed by area
        trs += (f'<tr class="ov"><td>Precinct</td><td></td><td class="r"><b>{pct(overall(rows, "all"))}</b></td>'
                f'<td class="r">{pct(overall(rows, "podium"))}</td><td class="r">{pct(overall(rows, "tower"))}</td></tr>')
    # the subject site's figure is its whole facade with two hours or more, and beside it the precinct's, the new buildings
    # round us together; no today round us where the scenario shows none (the mark-up of 8 December)
    show_today = s.get('facadeToday', True) and t_all is not None
    td = lambda v: f'<td class="r">{v}</td>' if show_today else ''
    prec = (f'<div class="fg"><div class="big">{pct(overall(rows, "all"))}</div><div class="bl"><b>Precinct</b><br>new buildings round us, 2 h or more</div></div>' if rows
            else '<div class="fg"><div class="bl nil"><b>Precinct</b><br>nothing round us is rebuilt</div></div>')
    cols.append(f'''<div class="col"><div class="no">{no}</div><div class="tt">{H.escape(s["title"])}</div><div class="th">{plan_thumb(no)}</div><div class="mx">{massing(no)}</div>
<div class="lo"><div class="figs"><div class="fg"><div class="big">{pct(w_all["two"])}</div><div class="bl"><b>Subject site</b><br>whole facade, 2 h or more</div></div>{prec}</div>
<table><tr><th><span class="tg ours">{ff.OURS_WORD}</span>70-76 Riley St</th><th class="r">scenario</th>{'<th class="r">today round us</th>' if show_today else ''}</tr>
<tr><td>whole facade, 2 h+</td><td class="r"><b>{pct(w_all["two"])}</b></td>{td(pct(t_all["two"]) if t_all else "—")}</tr>
<tr><td>whole facade, no sun</td><td class="r">{pct(w_all["none"])}</td>{td(pct(t_all["none"]) if t_all else "—")}</tr>
<tr><td>west and east, 2 h+</td><td class="r">{pct(w_we["two"])}</td>{td(pct(t_we["two"]) if t_we else "—")}</tr>
<tr><td>podium / tower, 2 h+</td><td class="r">{pct(ours["podium"]["two"])} / {pct(ours["tower"]["two"])}</td>{td("")}</tr></table>
<table class="nb"><tr><th>New building round us</th><th class="r">st</th><th class="r">2 h+</th><th class="r">podium</th><th class="r">tower</th></tr>{trs}</table></div></div>''')

angle = facade(NOS[0])['angle']
# the William Street towers: taken away in every scenario read, or standing, as the scenarios file says
gone = all(any('WILLIAM' in a.upper() for a in scen[no - 1].get('removed', [])) for no in NOS)
towers = 'the William Street towers taken away' if gone else 'the William Street towers standing, as they do today'
angle_say = ('the sun counted on a wall until it is parallel to it (0°)' if angle == 0 else f'the sun counted on a wall from {angle:g}° off it')
css = ff.sf.css() + f'''@page{{size:{PW}px {PH}px;margin:0}} *{{box-sizing:border-box}} html,body{{margin:0;background:#fff}}
body{{width:{PW}px;height:{PH}px;font-family:{ff.sf.STACK};color:#111;position:relative;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.hd{{position:absolute;left:{10 * MM:.0f}px;top:{9 * MM:.0f}px;width:{400 * MM:.0f}px}}
.kick{{font-size:{6.6 * PT:.1f}px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5a2ea6}}
h1{{font-size:{17 * PT:.1f}px;line-height:1.1;margin:{1.5 * MM:.0f}px 0 {1 * MM:.0f}px;font-weight:700;letter-spacing:-.01em}}
.hor{{font-size:{7.4 * PT:.1f}px;color:#555}}
.cols{{position:absolute;left:{10 * MM:.0f}px;top:{30 * MM:.0f}px;width:{400 * MM:.0f}px;display:grid;grid-template-columns:repeat({len(NOS)},1fr);column-gap:{6 * MM:.0f}px}}
.col{{min-width:0;display:flex;flex-direction:column;height:{240 * MM:.0f}px}}
.mx{{height:{66 * MM:.0f}px;margin-top:{1.5 * MM:.0f}px}} .no{{font-size:{22 * PT:.1f}px;font-weight:800;line-height:1}} .tt{{font-size:{8 * PT:.1f}px;font-weight:700;min-height:{9 * MM:.0f}px;margin:{1 * MM:.0f}px 0 {2 * MM:.0f}px}}
.th img{{width:100%;height:{68 * MM:.0f}px;object-fit:cover;display:block;border:{.2 * MM:.1f}px solid #ccc}}
.figs{{display:flex;gap:{5 * MM:.0f}px;margin:{3 * MM:.0f}px 0 {3 * MM:.0f}px}} .fg{{flex:1;min-width:0}}
.big{{font-size:{(40 if len(NOS) <= 3 else 32) * PT:.1f}px;font-weight:800;line-height:1;margin:0 0 {1 * MM:.0f}px}} .bl{{font-size:{7.2 * PT:.1f}px;color:#333;line-height:1.3}} .bl.nil{{color:#777;padding-top:{2 * MM:.0f}px}}
table{{border-collapse:collapse;width:100%;font-size:{(7 if len(NOS) <= 3 else 6.4) * PT:.1f}px;font-variant-numeric:tabular-nums;margin-bottom:{4 * MM:.0f}px}}
th{{text-align:left;font-weight:600;border-bottom:{.3 * MM:.1f}px solid #111;padding:{.8 * MM:.1f}px {.5 * MM:.1f}px;vertical-align:bottom}}
td{{border-bottom:{.15 * MM:.1f}px solid #ccc;padding:{.8 * MM:.1f}px {.5 * MM:.1f}px}} td.r,th.r{{text-align:right}}
.tg{{display:inline-flex;align-items:center;justify-content:center;min-width:{4.4 * MM:.0f}px;height:{4.4 * MM:.0f}px;padding:0 {1 * MM:.0f}px;border-radius:{2.2 * MM:.0f}px;background:#111;color:#fff;font-weight:800;margin-right:{1.4 * MM:.0f}px;vertical-align:middle}}
.tg.ours{{background:#fff;color:#c0161c;border:{.35 * MM:.1f}px solid #c0161c}}
tr.ov td{{border-top:{.3 * MM:.1f}px solid #111;border-bottom:none;font-weight:600}}
.ass{{position:absolute;left:{10 * MM:.0f}px;bottom:{8 * MM:.0f}px;width:{400 * MM:.0f}px;font-size:{6.4 * PT:.1f}px;color:#444;line-height:1.45}}'''
body = (f'<div class="hd"><div class="kick">Future context · the scenarios side by side</div><h1>Sun on 21 June, {len(NOS)} scenarios{"" if gone else ", the William Street towers standing"}</h1>'
        f'<div class="hor">Each scenario\'s plan, the share of our facade with two hours of sun or more between 9 and 3 against today round us, and the same for '
        f'every new building round us, {H.escape(angle_say)}.</div></div><div class="cols">{"".join(cols)}</div>'
        f'<div class="ass">Read cell by cell: every wall that can hold a window cut into cells about {ff.CELL_M:g} m wide and a storey high, each read at its middle '
        f'{ff.SILL_M:g} m over its floor, every minute from 9 am to 3 pm on 21 June (AEST), {H.escape(angle_say)}, the minutes added whether or not they run together; '
        f'party walls hold no window. Today round us: every neighbour as it stands, with ours as each scenario draws it, {towers}. '
        'Our headline is the whole facade; the precinct\'s, the new buildings round us together, on all their walls, podium and tower. '
        'Each scenario\'s sheets follow: its plan, the view from the sun, our facades, and each new building. Indicative: a test of the massing, not a solar access report.</div>')
def plan_aspect():
    """The small plan's height to its width: the plan of the whole's, else its plan sheet's box."""
    svg_ = os.path.join(OUT, f'future-plan-{NOS[0]}.svg')
    if os.path.exists(svg_):
        vb_ = re.search(r'viewBox="([-\d. ]+)"', open(svg_).read())
        if vb_:
            w_, h_ = (float(v) for v in vb_.group(1).split()[2:])
            return h_ / w_
    html_ = os.path.join(OUT, f'future-option-{NOS[0]}.html')
    m_ = re.search(r'\.oplan\{position:absolute;left:[\d.]+px;top:[\d.]+px;width:([\d.]+)px;height:([\d.]+)px', open(html_).read()) if os.path.exists(html_) else None
    return float(m_.group(2)) / float(m_.group(1)) if m_ else 0.75


css += f'.th svg{{border:{.2 * MM:.1f}px solid #ccc}}'
if not BOOKLET and os.path.exists(os.path.join(OUT, f'future-plan-{NOS[0]}.svg')):
    # on A3 the plan of the whole at the column's width, the massing what is left of the height it had beside the cut
    a3_col = (400 - 6 * (len(NOS) - 1)) / len(NOS)
    css += f'.mx{{height:{max(30.0, 66 + 68 - a3_col * plan_aspect()) * MM:.0f}px}}'
if BOOKLET:
    # each plan whole at the column's width, its shape off its sheet's own box; the massing what height is left, the same
    # in every column, so the figures line up
    gap_ = 5.0
    col_w = (PAGE_MM[0] - 6 - gap_ * (len(NOS) - 1)) / len(NOS)
    plan_h = col_w * plan_aspect()
    css += (f'.cols{{left:{3 * MM:.0f}px;top:{3 * MM:.0f}px;width:{(PAGE_MM[0] - 6) * MM:.0f}px;column-gap:{gap_ * MM:.0f}px}} .col{{height:{(PAGE_MM[1] - 6) * MM:.0f}px}}'
            f'.th img{{height:auto;object-fit:contain}} .mx{{height:{max(34.0, PAGE_MM[1] - 6 - 19 - plan_h - 104) * MM:.0f}px}}')
    # the massing takes what height the column leaves, the same in every column so the figures line up: measured once
    # the page is laid out, the tallest column's figures and tables under it
    fit = ('<script>(function(){function fit(){var cs=[].slice.call(document.querySelectorAll(".col"));if(!cs.length)return;'
           'var H=cs[0].clientHeight,top=0,lo=0;cs.forEach(function(c){var m=c.querySelector(".mx"),l=c.querySelector(".lo");'
           'top=Math.max(top,m.offsetTop-c.offsetTop);lo=Math.max(lo,l.offsetHeight+parseFloat(getComputedStyle(l).marginTop))});'
           f'var h=Math.max({34 * MM:.0f},H-top-lo-{2 * MM:.0f}),want=0.6*cs[0].clientWidth;'
           # a wide column's plan is tall: it gives up a little width, centred, so the massing is no less than 0.6 of the
           # column's width high (the mark-up of 8 December: the massing larger)
           'if(h<want){var d=want-h;cs.forEach(function(c){var s=c.querySelector(".th svg");if(!s)return;var r=s.getBoundingClientRect();'
           's.style.width=(r.width*(r.height-d)/r.height)+"px";s.style.margin="0 auto"});h=want}'
           'cs.forEach(function(c){c.querySelector(".mx").style.height=h+"px"})}'
           'fit();if(document.fonts)document.fonts.ready.then(fit);})();</script>')
    body = f'<div class="cols">{"".join(cols)}</div>{fit}'
path = os.path.join(OUT, 'future-compare-booklet.html' if BOOKLET else 'future-compare.html')
open(path, 'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>{body}</body></html>')
print(path)
