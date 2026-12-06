// SUN EYE VIEWS — every path seen from the sun on one spread, laid out as the
// shadow page is (shadowHours in feasibilitySheet.ts).
//
// Z. 2026-12, of the deck's sun pages: "sun eye views, i am not very convinced if
// they should be there, if so - 1 for sun eye view for all options - same layout
// as shadow diagram. 8.th image in right bottom will show the building from south
// showing the sun path around probably".
//
// So the spread is the shadow page's: what it says under the title, its measure
// and its legend over the right page, and eight cells under them, four across and
// two down, a strip of words under each. The first seven are the views from the
// sun on 21 June, 9 am to 3 pm on the hour, each camera looking along the sun's
// rays as a path's own views from the sun look (massingScene with a sun camera):
// the town in the views' light grey, what stands on the site darker, and every
// path at once, each as the sun sees it, hatched in its ink over the pale fill
// and outlined, dashed, in its ink, the smaller laid over the larger as the
// shadow page lays its shadows. From the sun, what a path hides is what it
// shades. The eighth is the building from the south, every path in the same
// colours, and the sun's path round the site that day: the hours a sun each, the
// hour written in it, on an arc over the building, dashed to sunrise and sunset,
// its points on a dome of one radius round the site's middle, drawn in the same
// projection as the buildings; the equinox's and the summer solstice's fainter.

import turfUnion from '@turf/union';
import { featureCollection, polygon } from '@turf/helpers';
import { esc } from './chrome.js';
import { tpl, deckLook, mix } from './template.js';
import { INK } from './atlasKit.js';
import { drawAxonometric, cameraFitScale, kfLine, KF_LINE } from './axonometric.js';
import { sunBands } from './facadeElevation.js';
import { solarStrips, facadeShare } from './feasibilitySolar.js';
import type { Slide } from './slides.js';
import { civilToUtc, sunPosition } from '../lib/solar.js';
import { winterSun, MID_WINTER, ON_THE_HOUR } from '../lib/solarAccess.js';
import type { XY, FeasibilityResult } from '../lib/feasibility.js';
import {
  comparedPaths as deckCompared, studyFor, standingOf, siteLonLat, massingScene, storeyZ, sunRule, subtitleOf, ytable, inks, clock, m1, siteLineInk, siteDash, shadowKey, pathDash, pathChip,
  PAGE_X, PAGE_W, PAGE_H, SHADOW_FLAT, SOLAR_TOWN, TEST_NAME, UNKNOWN_HEIGHT_M,
  type FeasibilityBundle, type FeasibilityStudy, type PathSun, type Path, type Scenario,
} from './feasibilitySheet.js';

/** A drawn path and its place in the deck, as deckOrder hands the shadow page its paths. */
export type DeckEntry = { p: Path; page: number; test?: { p: Path; ps: PathSun } };

/** A path compared on the every-path pages, in its colours. */
export interface ComparedPath { id: Scenario['id']; key: string; page: number; y: FeasibilityResult; ps: PathSun; ink: string; fill: string; lead: boolean; /** The angle of its hatch, degrees, and the dashes of its line, mm (pathLook). */ angle: number; dash: number[] }

/**
 * The paths the every-path pages compare (shadow, sun eye, solar), each in its ink, by the one rule they share so the
 * pages agree: deckOrder's paths that have a test, in deck order, what stands left out; the lead is the path within
 * the controls where it is compared, else the first; each path in its own ink whatever is compared beside it, and in
 * Heron its own hatch and dashes (pathLook in feasibilitySheet.ts). Every path is hatched in its ink over the one
 * pale fill, outlined dashed in it, none solid (Z. 2026-12, of the shadow diagram: "you presented option with
 * hatches without blue fill - I like that one more than the current one").
 */
export function comparedPaths(entries: DeckEntry[]): ComparedPath[] {
  const compared = entries.filter((e) => e.test && e.p.sc.id !== 'standsToday');
  const lead = compared.find((e) => e.p.sc.id === 'withinControls') ?? compared[0];
  // (the looks the deck's own rule gives, render/feasibilitySheet.ts comparedPaths, so the three every-path pages agree)
  const lookOf = new Map(deckCompared(entries).map((c) => [c.id as Scenario['id'], c]));
  return compared.map((e) => {
    const { ink, angle, dash } = lookOf.get(e.p.sc.id)!;
    return { id: e.p.sc.id, key: e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), page: e.page, y: e.test!.ps.y, ps: e.test!.ps, ink, angle, dash, fill: INK.blue.light, lead: e === lead };
  });
}

/** The dashed hatch of the shadow page (hatchOf in shadowHours), in a path's ink, at its angle (45° but in Heron). */
const hatchOf = (pid: string, ink: string, angle = 45) => `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${angle})"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;

/** The grid the shadow page lays its eight plans on (shadowHours, on the every-path page: 67 mm down), so the two spreads stand alike. */
// (worked out when the page is drawn: this module and the deck's import each other, and the page's measures are the deck's)
const GRID = { cols: 4, top: 67, strip: 13.5, gap: 2.4 };
const gridOf = () => {
  const CW = (PAGE_X + PAGE_W) / GRID.cols, CH = (PAGE_H - GRID.top) / 2;
  return { CW, CH, CELL_W: CW - GRID.gap, CELL_H: CH - GRID.strip - 1, cellAt: (i: number) => ({ left: (i % GRID.cols) * CW + GRID.gap / 2, top: GRID.top + Math.floor(i / GRID.cols) * CH }) };
};

/** A view's frame: how much town round the site the views from the sun take in, metres, as a path's own take 5. */
const EYE_FOCUS_M = 6;
/** The view from the south: the camera due south, raised this far; at Sydney's latitude 25° keeps the winter arc clear of the summer's, which a camera along the earth's axis (34° up) would lay one over the other. */
const SOUTH = { azimuthDeg: 180, elevationDeg: 25 };
/** The sun's path: its line, its hours' suns and the hour written in each, the reference days' lines, on paper, mm. */
const SUN_PATH = { line: 0.45, dashed: 0.32, dash: [1.2, 0.8], ref: 0.25, dot: 1.6, words: 1.8, refWords: 1.9 };

interface Solid { rings: XY[][]; z0: number; z1: number }
interface Pt2 { x: number; y: number }
type Fit = { k: number; tx: number; ty: number };

const rad = (d: number) => (d * Math.PI) / 180;
const inRing = (p: XY, rg: XY[]): boolean => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if (rg[i].y > p.y !== rg[j].y > p.y && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) inside = !inside;
  return inside;
};
const touches = (a: Solid, b: Solid) => a.rings.some((ra) => b.rings.some((rb) => ra.some((p) => inRing(p, rb) || rb.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.05)) || rb.some((p) => inRing(p, ra))));
/** Solids that stand on one another, or touch, as one: a building's tiers, as drawAxonometric joins them. */
function joined<T extends { solids: Solid[] }>(items: T[]): T[][] {
  const part = items.map((_, i) => i);
  const root = (i: number): number => (part[i] === i ? i : (part[i] = root(part[i])));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (root(i) !== root(j) && items[i].solids.some((a) => items[j].solids.some((b) => touches(a, b)))) part[root(j)] = root(i);
  }
  const groups = new Map<number, T[]>();
  items.forEach((it, i) => { const r = root(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(it); });
  return [...groups.values()];
}

/** A path's tiers as solids, as massingScene builds them. */
const solidsOf = (y: FeasibilityResult): Solid[] => {
  const z = storeyZ(y);
  return y.tiers.flatMap((t) => {
    const top = Math.min(t.to, y.storeys), rings = t.plate.filter((rg) => rg.length >= 3);
    return top >= t.from && rings.length ? [{ rings, z0: z.bottom(t.from), z1: z.top(top) }] : [];
  });
};

/**
 * The projection drawAxonometric draws a view from a camera in: the camera at a bearing and a height over the horizon,
 * orthographic. `at` sets a point on the cell, millimetres, at the fit the scene is handed (AxoScene.fit), so what is
 * laid in the town here stands exactly where the town is drawn.
 */
function viewOf(cam: { azimuthDeg: number; elevationDeg: number }) {
  const c = { x: Math.sin(rad(cam.azimuthDeg)), y: Math.cos(rad(cam.azimuthDeg)) }, d = { x: -c.x, y: -c.y }, r = { x: d.y, y: -d.x };
  const sinE = Math.sin(rad(cam.elevationDeg)), cosE = Math.cos(rad(cam.elevationDeg));
  const P = (p: XY, z: number): [number, number] => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  return { d, P, depth: (p: XY) => p.x * d.x + p.y * d.y };
}
type View = ReturnType<typeof viewOf>;
/** The fit that sets `pts` (projected, metres) in the middle of a box, at `k` or the largest that holds them; to two and four places, as drawAxonometric takes it. */
function fitTo(pts: [number, number][], box: { x: number; y: number; w: number; h: number }, k?: number): Fit {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kk = k ?? Math.min(box.w / (x1 - x0 || 1), box.h / (y1 - y0 || 1));
  return { k: Number(kk.toFixed(4)), tx: Number((box.x + (box.w - (x1 - x0) * kk) / 2 - x0 * kk).toFixed(2)), ty: Number((box.y + (box.h - (y1 - y0) * kk) / 2 - y0 * kk).toFixed(2)) };
}
const onCell = (v: View, f: Fit) => (p: XY, z: number): Pt2 => { const [x, y] = v.P(p, z); return { x: x * f.k + f.tx, y: y * f.k + f.ty }; };
const dOf = (pts: Pt2[]) => `M${pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('L')}Z`;
const lineOf = (pts: Pt2[]) => `M${pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('L')}`;
const signed = (pts: Pt2[]) => pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p.x * q.y - q.x * p.y; }, 0) / 2;

/**
 * A solid's faces as the camera sees them, far first, and its roof: each wall turned to the camera, with how squarely
 * it turns (1 full to it), and the roof's rings.
 */
function facesOf(sol: Solid, v: View, at: (p: XY, z: number) => Pt2): { walls: { pts: Pt2[]; turn: number }[]; roof: Pt2[][] } {
  const walls: { pts: Pt2[]; turn: number; mid: number }[] = [];
  for (const rg of sol.rings) {
    let sa = 0;
    for (let i = 0; i < rg.length; i++) { const u = rg[i], w = rg[(i + 1) % rg.length]; sa += u.x * w.y - w.x * u.y; }
    const ring: { pts: Pt2[]; turn: number; mid: number }[] = [];
    rg.forEach((p, i) => {
      const q = rg[(i + 1) % rg.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
      const m = sa > 0 ? { x: dy / l, y: -dx / l } : { x: -dy / l, y: dx / l }, facing = m.x * v.d.x + m.y * v.d.y;
      if (facing >= 0) return;
      ring.push({ pts: [at(p, sol.z0), at(q, sol.z0), at(q, sol.z1), at(p, sol.z1)], turn: -facing, mid: v.depth({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }) });
    });
    walls.push(...ring.sort((f, g) => g.mid - f.mid));
  }
  return { walls, roof: sol.rings.map((rg) => rg.map((p) => at(p, sol.z1))) };
}

/** The outer edge of what faces cover on paper, joined, and the area inside it (mm²). */
function outlineOf(shapes: Pt2[][]): { d: string; area: number } {
  const polys = shapes.filter((pts) => pts.length >= 3 && Math.abs(signed(pts)) > 1e-4).map((pts) => polygon([[...pts.map((q) => [q.x, q.y]), [pts[0].x, pts[0].y]]]));
  if (!polys.length) return { d: '', area: 0 };
  try {
    const g = (polys.length === 1 ? polys[0] : (turfUnion(featureCollection(polys)) as any))?.geometry;
    const parts: number[][][][] = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    const rings = parts.map((pg) => pg.map((rg) => rg.slice(0, -1).map(([x, y]) => ({ x, y }))));
    return { d: rings.flat().map(dOf).join(''), area: rings.reduce((t, pg) => t + Math.abs(signed(pg[0])) - pg.slice(1).reduce((h, rg) => h + Math.abs(signed(rg)), 0), 0) };
  } catch { return { d: '', area: 0 }; }
}

/** What stands on the site, as the shadow page casts it: its recorded height, its storeys at 3.1 m, two storeys where neither is recorded. */
const standingSolids = (b: FeasibilityBundle, s: FeasibilityStudy): Solid[] =>
  standingOf(b, s).map((e) => ({ rings: e.rings, z0: 0, z1: e.heightM ?? (e.storeys ? e.storeys * 3.1 : UNKNOWN_HEIGHT_M) }));

/**
 * The buildings on the site in a view, as things set in the town (AxoScene.inserts), each group that touches in plan
 * one insert at its own middle, so a neighbour nearer the camera covers it and one farther lies under it: what stands
 * on the site in its darker grey under the paths; then each path as the camera sees it, the larger first and the
 * smaller over it, its faces in the pale fill under its hatch, its walls a breath of its ink; then every path's
 * outline, dashed in its ink, over them all, so how far each reaches reads over the one laid on it.
 */
function siteInserts(cps: ComparedPath[], standing: Solid[], v: View, at: (p: XY, z: number) => Pt2, cell: string): { inserts: { at: XY; svg: string }[]; defs: string; order: string[] } {
  type Item = { pi: number; solids: Solid[] };
  const items: Item[] = [...standing.map((sol) => ({ pi: -1, solids: [sol] })), ...cps.flatMap((cp, pi) => solidsOf(cp.y).map((sol) => ({ pi, solids: [sol] })))];
  const groups = joined(items);
  // each path's size as the camera sees it, all of it: the larger is laid first
  const faced = cps.map((_, pi) => items.filter((it) => it.pi === pi).flatMap((it) => it.solids).map((sol) => facesOf(sol, v, at)));
  const whole = faced.map((fs) => outlineOf(fs.flatMap((f) => [...f.walls.map((w) => w.pts), ...f.roof])).area);
  const order = cps.map((_, pi) => pi).sort((a, c) => whole[c] - whole[a]);
  const hid = (pi: number) => `sun-eye-${cell}-h-${cps[pi].key}`;
  const defs = cps.map((cp, pi) => hatchOf(hid(pi), cp.ink, cp.angle)).join('');
  const inserts = groups.map((group) => {
    const pts = group.flatMap((it) => it.solids.flatMap((sol) => sol.rings.flat()));
    const mid = pts.reduce((t, p) => ({ x: t.x + p.x / pts.length, y: t.y + p.y / pts.length }), { x: 0, y: 0 });
    // (a building's solids bottom first: a tier stands on the roof of the one under it)
    const of = (pi: number) => group.filter((it) => it.pi === pi).flatMap((it) => it.solids).sort((a, c) => a.z0 - c.z0 || a.z1 - c.z1).map((sol) => facesOf(sol, v, at));
    const stands = of(-1).map((f) => f.walls.map((w) => `<path d="${dOf(w.pts)}" fill="${mix(SHADOW_FLAT.onSite, SHADOW_FLAT.line, 0.08 + 0.14 * (1 - w.turn))}" stroke="${SHADOW_FLAT.line}" stroke-width="0.1" stroke-linejoin="round"/>`).join('')
      + `<path d="${f.roof.map(dOf).join('')}" fill="${SHADOW_FLAT.onSite}" fill-rule="evenodd" stroke="${SHADOW_FLAT.line}" stroke-width="0.1" stroke-linejoin="round"/>`).join('');
    const drawn = order.filter((pi) => group.some((it) => it.pi === pi)).map((pi) => {
      const cp = cps[pi], fs = of(pi), edge = mix(cp.ink, '#ffffff', 0.2), hatch = `url(#${hid(pi)})`;
      const face = (d: string, fill: string, rule = '') => `<path d="${d}" fill="${fill}"${rule}/><path d="${d}" fill="${hatch}"${rule}/><path d="${d}" fill="none" stroke="${edge}" stroke-width="0.12" stroke-linejoin="round"/>`;
      const body = fs.map((f) => f.walls.map((w) => face(dOf(w.pts), mix(cp.fill, cp.ink, 0.05 + 0.1 * (1 - w.turn)))).join('') + face(f.roof.map(dOf).join(''), cp.fill, ' fill-rule="evenodd"')).join('');
      return { pi, body, outline: outlineOf(fs.flatMap((f) => [...f.walls.map((w) => w.pts), ...f.roof])) };
    });
    const svg = (stands ? `<g data-sun-eye-standing="1">${stands}</g>` : '')
      + drawn.map(({ pi, body }) => `<g data-sun-eye-path="${cps[pi].key}" data-sun-eye-area="${Math.round(whole[pi])}">${body}</g>`).join('')
      + drawn.map(({ pi, outline }) => (outline.d ? `<path data-sun-eye-outline="${cps[pi].key}" d="${outline.d}" fill="none" stroke="${cps[pi].ink}" stroke-width="0.3" stroke-dasharray="${pathDash(cps[pi].dash)}" stroke-linejoin="round"/>` : '')).join('');
    return { at: mid, svg };
  });
  return { inserts, defs, order: order.map((pi) => cps[pi].key) };
}

/** A position of the sun on a dome of radius `R` round `c`, metres, the ground at 0. */
const onDome = (c: XY, R: number, azimuthDeg: number, altitudeDeg: number): { p: XY; z: number } => ({
  p: { x: c.x + R * Math.sin(rad(azimuthDeg)) * Math.cos(rad(altitudeDeg)), y: c.y + R * Math.cos(rad(azimuthDeg)) * Math.cos(rad(altitudeDeg)) }, z: R * Math.sin(rad(altitudeDeg)),
});
/** The sun through a day, every `step` minutes from midnight, below the horizon too (the middle of its circle is the mean of them all). */
const dayOf = (lat: number, lon: number, month: number, day: number, step = 10) => Array.from({ length: Math.round(1440 / step) }, (_, i) => {
  const min = i * step, q = sunPosition(lat, lon, civilToUtc(MID_WINTER.year, month, day, min, MID_WINTER.offsetHours));
  return { clockMin: min, altitudeDeg: q.altitudeDeg, azimuthDeg: q.azimuthDeg };
});

/**
 * Every path seen from the sun on one spread (Z. 2026-12: "1 for sun eye view for all options - same layout as shadow
 * diagram. 8.th image in right bottom will show the building from south showing the sun path around probably").
 * Laid out as the shadow page of every path is: what it says under the title; over the right page the share of each
 * path's facade in sun at 9 am, 12 pm and 3 pm and with the hours ADG 4A-1 asks, and the legend; then the seven views
 * from the sun on 21 June, 9 am to 3 pm, and the view from the south with the sun's path round the site.
 */
export function sunEyeSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entries: DeckEntry[], n: number, last: number): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const { CELL_W, CELL_H, cellAt } = gridOf();
  const page = (k: number) => String(k).padStart(2, '0');
  const { lat, lon } = siteLonLat(b);
  const suns = winterSun(lat, lon, ON_THE_HOUR);
  const cps = comparedPaths(entries);
  const standing = standingSolids(b, s);
  const top = Math.max(0, ...cps.flatMap((cp) => solidsOf(cp.y).map((sol) => sol.z1)), ...standing.map((sol) => sol.z1));
  const box = { x: 0, y: 0, w: CELL_W, h: CELL_H };
  const heron = deckLook().id === 'heron', kf = kfLine();

  // the cells: the drawing on white in a hairline frame, the words under it, as the shadow page's
  const cell = (i: number, name: string, inner: string) => `<svg class="abs" data-sun-eye-view="${name}" style="left:${cellAt(i).left.toFixed(2)}mm;top:${cellAt(i).top.toFixed(2)}mm" width="${CELL_W}mm" height="${CELL_H.toFixed(2)}mm" viewBox="0 0 ${CELL_W} ${CELL_H.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}">`
    + `<rect x="0" y="0" width="${CELL_W}" height="${CELL_H.toFixed(2)}" fill="#ffffff"/>${inner}<rect x="0.06" y="0.06" width="${(CELL_W - 0.12).toFixed(2)}" height="${(CELL_H - 0.12).toFixed(2)}" fill="none" stroke="#c9c9c9" stroke-width="0.12"/></svg>`;
  const strip = (i: number, name: string, words: string) => `<div class="abs" data-sun-eye-strip="${esc(name)}" style="left:${cellAt(i).left.toFixed(2)}mm;top:${(cellAt(i).top + CELL_H + 1.4).toFixed(2)}mm;width:${CELL_W}mm;display:flex;justify-content:space-between;align-items:flex-start;gap:4mm;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div style="font-size:13pt;font-weight:700;line-height:1;white-space:nowrap">${esc(name)}</div><div style="flex:0 0 58mm;text-align:right"><div style="font-size:6.5pt;line-height:1.3;margin-top:1mm;color:#6f6f6f">${esc(words)}</div></div></div>`;
  // the town as a path's views from the sun draw it: today's, bare, in the views' grey; the site's chain line
  const town = (cam: { azimuthDeg: number; elevationDeg: number }, fit: Fit, inserts: { at: XY; svg: string }[], id: string) =>
    drawAxonometric({ ...massingScene(b, s, { mono: true, facades: [], camera: cam, focusM: EYE_FOCUS_M }), fit, inserts }, box, id);

  // Cells 1 to 7: from the sun, one scale for the seven (the smallest any takes), so the buildings are the same size hour to hour
  const inBox = { x: 2, y: 2, w: CELL_W - 4, h: CELL_H - 4 };
  const eyeK = suns.length ? Math.min(...suns.map((sun) => cameraFitScale(s.ring, top, EYE_FOCUS_M, { azimuthDeg: sun.azimuthDeg, elevationDeg: sun.altitudeDeg }, inBox))) : 1;
  const xs0 = s.ring.map((p) => p.x), ys0 = s.ring.map((p) => p.y), m = EYE_FOCUS_M;
  const square = [{ x: Math.min(...xs0) - m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.max(...ys0) + m }, { x: Math.min(...xs0) - m, y: Math.max(...ys0) + m }];
  const views = suns.map((sun, i) => {
    const cam = { azimuthDeg: sun.azimuthDeg, elevationDeg: sun.altitudeDeg }, v = viewOf(cam);
    const fit = fitTo([...square.map((p) => v.P(p, 0)), ...s.ring.flatMap((p) => [v.P(p, 0), v.P(p, top)])], inBox, eyeK);
    const laid = siteInserts(cps, standing, v, onCell(v, fit), String(i));
    return cell(i, String(i), town(cam, fit, laid.inserts, `sun-eye-${i}`) + `<defs>${laid.defs}</defs>`)
      + strip(i, clock(sun.clockMin), `sun at ${Math.round(sun.azimuthDeg)}°, ${Math.round(sun.altitudeDeg)}° up`);
  }).join('');

  // Cell 8: from the south, the sun's path round the site on a dome over it
  const v8 = viewOf(SOUTH);
  const centre = s.ring.reduce((t, p) => ({ x: t.x + p.x / s.ring.length, y: t.y + p.y / s.ring.length }), { x: 0, y: 0 });
  const siteR = Math.max(...s.ring.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y)));
  // (the dome as small as keeps every hour of the winter arc 4 m off the buildings as the camera sees them: their
  // faces, not the box round them, so the arc may come down beside a tower that is narrower than its podium)
  const seen = [...cps.flatMap((cp) => solidsOf(cp.y)), ...standing].map((sol) => facesOf(sol, v8, (p, z) => { const [x, y] = v8.P(p, z); return { x, y }; }))
    .flatMap((f) => [...f.walls.map((w) => w.pts), ...f.roof]);
  const nearSeg = (q: Pt2, a: Pt2, c: Pt2) => { const dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)); return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy); };
  const onBuilding = (q: Pt2) => seen.some((pts) => inRing(q, pts) || pts.some((a, i) => nearSeg(q, a, pts[(i + 1) % pts.length]) < 4));
  let R = Math.max(24, siteR * 0.9);
  for (let tries = 0; tries < 40 && suns.some((sun) => { const d = onDome(centre, R, sun.azimuthDeg, sun.altitudeDeg), [x, y] = v8.P(d.p, d.z); return onBuilding({ x, y }); }); tries++) R *= 1.05;
  const june = winterSun(lat, lon, Array.from({ length: 1440 / 5 }, (_, i) => i * 5));
  const refs = [{ name: '21 March and September', month: 3, day: 20, dash: '0.5 0.5' }, { name: '21 December', month: 12, day: 21, dash: '' }].map((r) => ({ ...r, path: dayOf(lat, lon, r.month, r.day, 5).filter((q) => q.altitudeDeg > 0.5) }));
  const domePts = [...june, ...refs.flatMap((r) => r.path)].map((q) => { const d = onDome(centre, R, q.azimuthDeg, q.altitudeDeg); return v8.P(d.p, d.z); });
  const words = 4;
  const fit8 = fitTo([...domePts, ...s.ring.flatMap((p) => [v8.P(p, 0), v8.P(p, top)])], { x: words + 2, y: words + 1, w: CELL_W - 2 * words - 4, h: CELL_H - 2 * words - 2 });
  const at8 = onCell(v8, fit8);
  const laid8 = siteInserts(cps, standing, v8, at8, 'south');
  // the arcs as things set in the town too, a piece at a time at the depth of the ground under it, so a building
  // nearer the camera covers a piece behind it; the dashes run on from piece to piece
  const arcInk = heron ? '#1a1a1a' : '#3a3c41', refInk = '#a3a3a3';
  const arcPieces = (pts: { min: number; altitudeDeg: number; azimuthDeg: number }[], style: { w: number; ink: string; dash?: number[] }, tag: string) => {
    const dome = pts.map((q) => onDome(centre, R, q.azimuthDeg, q.altitudeDeg)), cellPts = dome.map((d) => at8(d.p, d.z));
    const out: { at: XY; svg: string }[] = [];
    const period = style.dash ? style.dash.reduce((t, v) => t + v, 0) : 0;
    let run = 0;
    for (let i = 0; i + 1 < cellPts.length; i += 3) {
      const piece = cellPts.slice(i, Math.min(cellPts.length, i + 4)), mid = dome[Math.min(dome.length - 1, i + 2)].p;
      out.push({ at: mid, svg: `<path ${tag} d="${lineOf(piece)}" fill="none" stroke="${style.ink}" stroke-width="${style.w}" stroke-linecap="${style.dash ? 'butt' : 'round'}"${style.dash ? ` stroke-dasharray="${style.dash.join(' ')}" stroke-dashoffset="${(run % period).toFixed(2)}"` : ''}/>` });
      run += piece.slice(1).reduce((t, q, j) => t + Math.hypot(q.x - piece[j].x, q.y - piece[j].y), 0);
    }
    return out;
  };
  const asPts = (qs: { clockMin: number; altitudeDeg: number; azimuthDeg: number }[]) => qs.map((q) => ({ min: q.clockMin, altitudeDeg: q.altitudeDeg, azimuthDeg: q.azimuthDeg }));
  const first = suns[0]?.clockMin ?? 540, lastMin = suns[suns.length - 1]?.clockMin ?? 900;
  const morning = asPts(june.filter((q) => q.clockMin <= first)), day = asPts(june.filter((q) => q.clockMin >= first && q.clockMin <= lastMin)), evening = asPts(june.filter((q) => q.clockMin >= lastMin));
  const arcs = [
    ...refs.flatMap((r) => arcPieces(asPts(r.path), { w: SUN_PATH.ref, ink: refInk, ...(r.dash ? { dash: r.dash.split(' ').map(Number) } : {}) }, `data-sun-path-ref="${r.name}"`)),
    ...arcPieces(morning, { w: SUN_PATH.dashed, ink: arcInk, dash: SUN_PATH.dash }, 'data-sun-path-dashed="morning"'),
    ...arcPieces(evening, { w: SUN_PATH.dashed, ink: arcInk, dash: SUN_PATH.dash }, 'data-sun-path-dashed="evening"'),
    ...arcPieces(day, { w: SUN_PATH.line, ink: arcInk }, 'data-sun-path="21 June"'),
  ];
  // the hours: a sun each in the sun's colour, its hour written in it. Set beside the arc, "12 pm" stood on the town
  // behind it, whose edges ran through the words: a white outline round them cut the drawing, and there is no clear
  // sky over the arc to set them in. In its own sun the hour reads on any ground, the sun's colour under it.
  const sunBand = sunBands()[4];
  const sunInk = heron ? '#ffffff' : sunBand.fill; // (Heron's white, in the arc's black edge: black, greys and its one colour, the site's)
  const hourInk = heron ? arcInk : sunBand.ink;
  const hourOf = (min: number) => String(((Math.floor(min / 60) + 11) % 12) + 1);
  const hours = suns.map((sun) => {
    const d = onDome(centre, R, sun.azimuthDeg, sun.altitudeDeg), q = at8(d.p, d.z);
    return `<circle data-sun-hour="${esc(clock(sun.clockMin))}" cx="${q.x.toFixed(2)}" cy="${q.y.toFixed(2)}" r="${SUN_PATH.dot}" fill="${sunInk}" stroke="${arcInk}" stroke-width="0.25"/>`
      + `<text data-sun-hour-words="${esc(clock(sun.clockMin))}" x="${q.x.toFixed(2)}" y="${q.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${SUN_PATH.words}" font-weight="700" fill="${hourInk}">${hourOf(sun.clockMin)}</text>`;
  }).join('');
  // the days told apart in a key of their own in the cell's corner, the near town under it: the arcs' ends crowd the cell's edges
  const keyRows = [
    { name: '21 June, the hours 9 am to 3 pm', sw: `<path d="M0.4,1.4H5.6" stroke="${arcInk}" stroke-width="${SUN_PATH.line}"/><circle cx="3" cy="1.4" r="1.2" fill="${sunInk}" stroke="${arcInk}" stroke-width="0.2"/><text x="3" y="1.4" text-anchor="middle" dominant-baseline="central" font-size="1.35" font-weight="700" fill="${hourInk}">12</text>` },
    { name: '21 June, to sunrise and sunset', sw: `<path d="M0.4,1.4H5.6" stroke="${arcInk}" stroke-width="${SUN_PATH.dashed}" stroke-dasharray="${SUN_PATH.dash.join(' ')}"/>` },
    ...refs.map((r) => ({ name: r.name, sw: `<path d="M0.4,1.4H5.6" stroke="${refInk}" stroke-width="${SUN_PATH.ref}"${r.dash ? ` stroke-dasharray="${r.dash}"` : ''}/>` })),
  ];
  const kx = 2.2, ky = CELL_H - 2.2 - keyRows.length * 3.1 - 1.2;
  const names = `<g data-sun-path-key="1"><rect x="${kx - 1}" y="${ky.toFixed(2)}" width="40" height="${(keyRows.length * 3.1 + 1.6).toFixed(2)}" fill="#ffffff" fill-opacity="0.92"/>`
    + keyRows.map((r, i) => `<g transform="translate(${kx},${(ky + 0.8 + i * 3.1).toFixed(2)})">${r.sw}<text x="7" y="1.4" dominant-baseline="central" font-size="${SUN_PATH.refWords}" fill="${arcInk}">${esc(r.name)}</text></g>`).join('') + `</g>`;
  const south = cell(suns.length, 'south', town(SOUTH, fit8, [...laid8.inserts, ...arcs], 'sun-eye-south') + `<defs>${laid8.defs}</defs><g data-sun-path-hours="1">${hours}${names}</g>`)
    + strip(suns.length, 'From the south', 'the sun\'s path round the site on 21 June; fainter, the equinox and 21 December');

  // the measure: each path's facade in sun at 9 am, 12 pm and 3 pm, and the share with the hours ADG 4A-1 asks over the
  // day. The facade is the solar analysis's: its windowed walls, by area, a blank wall on a boundary and a wall against
  // another part of the scheme left out (feasibilitySolar.ts facadeShare), so the share with the hours is the one
  // figure on both pages.
  const h = sunRule(b).hours;
  const measured = (cp: ComparedPath) => {
    const z = storeyZ(cp.y), { internal } = solarStrips(cp.y, cp.ps.facades);
    const counted = cp.ps.facades.map((fc) => fc.cells.map((cl) => (fc.blank || internal(fc, cl) ? 0 : (cl.t1 - cl.t0) * fc.lengthM * (z.top(cl.storey) - z.bottom(cl.storey)))));
    const all = counted.flat().reduce((t, a) => t + a, 0);
    // (at the hour, the cells its views from the sun see lit: pathSun's, read over the same walls)
    const at = (min: number) => {
      const mo = cp.ps.moments.find((m) => m.sun.clockMin === min);
      return mo && all > 0 ? counted.reduce((t, row, fi) => t + row.reduce((u, a, ci) => u + (mo.lit[fi]?.[ci] ? a : 0), 0), 0) / all : undefined;
    };
    return { at: [540, 720, 900].map(at), day: all > 0 ? facadeShare(cp.y, cp.ps.facades, h, internal) : undefined };
  };
  const pc = (k: number | undefined) => (k === undefined ? '—' : `${Math.round(k * 100)}%`);
  const rows = cps.map((cp) => ({ cp, ...measured(cp) }));
  const table = ytable([{ head: 'Facade in sun', w: '42mm' }, ...['9 am', '12 pm', '3 pm'].map((head) => ({ head, r: true })), { head: `${h} h or more`, r: true }],
    rows.map((r) => ({ cells: [`${pathChip(`sun-eye-chip-${r.cp.key}`, r.cp)}${esc(TEST_NAME[r.cp.id])}`, ...r.at.map((k) => esc(pc(k))), esc(pc(r.day))] })), true);
  // what the page says: the path that keeps the most of its facade in sun over the day, and the one that keeps the least
  const ranked = rows.filter((r) => r.day !== undefined).sort((p0, p1) => p1.day! - p0.day!);
  const most = ranked[0], least = ranked[ranked.length - 1];
  const nameIn = (id: Scenario['id']) => TEST_NAME[id].replace(/^([A-Z])(?![A-Z])/, (c) => c.toLowerCase());
  // (one path compared is named, as the shadow page and the solar analysis name it: "every path" is for two or more)
  const says = !most ? 'No path has a facade to read the sun on.'
    : ranked.length === 1 && cps.length === 1
      ? `${TEST_NAME[most.cp.id]} keeps ${h} hours or more of sun on ${pc(most.day)} of its facade, 9 am to 3 pm on 21 June.`
    : ranked.length === 1
      ? `${TEST_NAME[most.cp.id]} keeps ${h} hours or more of sun on ${pc(most.day)} of its facade, 9 am to 3 pm on 21 June; no other path has a facade to read the sun on.`
    : Math.round(most.day! * 100) === Math.round(least.day! * 100)
      ? `Every path keeps ${h} hours or more of sun on ${pc(most.day)} of its facade, 9 am to 3 pm on 21 June.`
      : `Of the ${cps.length} paths, ${nameIn(most.cp.id)} keeps the most of its facade in sun: ${h} hours or more on ${pc(most.day)} of it, 9 am to 3 pm on 21 June. ${TEST_NAME[least.cp.id]} keeps the least: ${pc(least.day)}.`;
  // paths that build the very same envelope: the views show only the last of them, so the page says so
  const shapeOf = (y: FeasibilityResult) => JSON.stringify(solidsOf(y).map((sol) => [sol.rings.map((rg) => rg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)), sol.z0.toFixed(1), sol.z1.toFixed(1)]));
  const alike = new Map<string, ComparedPath[]>();
  for (const cp of cps) { const k = shapeOf(cp.y); (alike.get(k) ?? alike.set(k, []).get(k)!).push(cp); }
  const twins = [...alike.values()].filter((g) => g.length > 1).map((g) => {
    const under = g.slice(0, -1).map((cp, i) => (i ? nameIn(cp.id) : TEST_NAME[cp.id])), over = nameIn(g[g.length - 1].id);
    return `${under.length > 1 ? `${under.slice(0, -1).join(', ')} and ${under[under.length - 1]} build` : `${under[0]} builds`} the same envelope as ${over}, which covers ${under.length > 1 ? 'them' : 'it'} in the views.`;
  }).join(' ');
  const note = `Each view looks along the sun's rays: what the sun sees is in sun; what a path hides from it is what it shades. A path's colour is what the sun sees of it, its dashed line its outline, the smaller of two over the larger; grey is what stands. Last, the building from the south and the sun's path round it. Mid winter, on the hour, AEST; recorded heights, two storeys where none is recorded; the ground flat, no trees. Indicative. Every assumption is on page ${page(last)}.`;
  // the legend: the town as the views draw it, what stands on the site, each path, the site
  const townSw = heron ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="#ffffff" stroke="#1a1a1a" stroke-width="0.2"/>`
    : kf ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${KF_LINE.wall}" stroke="${KF_LINE.edge}" stroke-width="0.2" stroke-dasharray="0.3 0.3"/>`
      : `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${SOLAR_TOWN}" stroke="#8f8f8f" stroke-width="0.15"/>`;
  const pathSw = (cp: ComparedPath) => `<defs>${hatchOf(`legend-sun-eye-${cp.key}`, cp.ink, cp.angle)}</defs><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${cp.fill}"/><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="url(#legend-sun-eye-${cp.key})"/>`
    + `<rect data-sun-eye-key="${cp.key}" x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${cp.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(cp.dash, 0.7)}"/>`;
  const storeysOf = (y: FeasibilityResult) => `${y.storeys} ${y.storeys === 1 ? 'storey' : 'storeys'}, ${m1(y.heightM)}`;
  const legend = `<div data-sun-eye-legend="1" style="flex:0 0 78mm"><div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Legend</div>`
    + shadowKey(townSw, 'Existing neighbouring buildings')
    + (standing.length ? shadowKey(`<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${SHADOW_FLAT.onSite}" stroke="${SHADOW_FLAT.line}" stroke-width="0.12"/>`, 'Existing structures within the site') : '')
    + cps.map((cp) => shadowKey(pathSw(cp), `${TEST_NAME[cp.id]}: envelope, ${storeysOf(cp.y)} · page ${page(cp.page)}`)).join('')
    + shadowKey(`<rect x="0.4" y="0.5" width="5.2" height="2.6" fill="none" stroke="${siteLineInk()}" stroke-width="0.4" stroke-dasharray="${siteDash(0.4).map((v) => Math.min(v, 1.3)).join(' ')}"/>`, `The site · the views from the sun at one scale`)
    + `</div>`;
  const band = `<div class="abs" data-sun-eye-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:#8a8a8a;font-family:${tpl().font}">${esc(note)}</div>`
    + `<div class="abs" data-sun-eye-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${inks().accent};font-family:${tpl().font}">${esc(says)}</div>`
    + `<div class="abs" data-sun-eye-band="1" style="left:${PAGE_X + 2}mm;top:9mm;width:${PAGE_W - 14}mm;display:flex;gap:8mm;align-items:flex-start;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div data-sun-eye-table="1" style="flex:1;min-width:0">${table}<div style="font-size:6pt;line-height:1.35;margin-top:1.8mm;color:#8a8a8a">The share of each path's windowed walls, by area, in sun on 21 June at the hour, as its views from the sun show it; and the share with ${h} hours or more between 9 am and 3 pm, as the solar analysis counts it. A blank wall, on a boundary or against another part of the building, is not counted.${twins ? ` ${esc(twins)}` : ''}</div></div>`
    + legend + `</div>`;
  return { id: `${page(n)}_sun_eye_views`, title: 'Sun eye views', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: band + views + south, full: true, accent: inks().accent, sources: '' };
}
