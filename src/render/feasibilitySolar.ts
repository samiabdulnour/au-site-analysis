// SOLAR ANALYSIS — every path's apartments and their sun on one spread, the facades unfolded.
//
// Z. 2026-12, of the pages each path was tested on: "solar analysis - that one will be rearanged - the meaning is we
// want to condense information to reasonable ones . so maybe solar acces will be showed differently- maybe unfolded
// volumes? not sure right now". A path had a page of its own for its sun (a criteria table, the sun on each facade,
// the apartments storey by storey, two axonometrics with the facades coloured by hours); this one page stands for all
// of them, after the shadow page and laid out as it is: what it says under the heading, its keys over the right page,
// and under them a row a path that holds apartments to test, what stands first in grey. What stands is not apartments:
// its row is its facades and the share of them with the hours, for reference, with no apartment count and no ADG 4A
// marks (it was counted as the flats its floor area would hold, four in three houses, and said to meet 4A).
//
// A row is the path's facades unfolded (render/facadeElevation.ts unfold): every face laid flat side by side as one
// walks round the building, storey by storey, each cell in the band of its hours of sun at mid winter (sunBands), the
// way each face looks under it and, small, its share with the hours.
//
// Z. 2026-12, of this page as it was then, the figures in a column on the right page and a little plan of the site at
// each row's left: "not sure about the composition that numbers are on right side here. i think they should be kind of
// writen in diagram. smaller numbers maybe. the layout looks very messy. i like the little plan on left. maybe little
// axonometry on left would be even smarter". So the figures that decide a row, ADG 4A-1 and 4A-2, today and built out,
// and the share of the facade with the hours, are one small line over its strips, written as one reads them, the key
// figure bold; and the little plan is a little axonometry: the path's buildings from the view that sees more of their
// walls facing north (the north-east or the north-west, one for the page and said over the column), each wall cell in
// the colour of its hours, the same cells as its strip, the roofs pale, the site's line on the ground, where each strip
// starts and the way it runs, each building's number where there are several; every axonometry at one scale. The rows
// take the whole spread, in calm columns: the names, the axonometries, then the strips from one left edge. Every strip
// is drawn at one scale for the page, the largest at which every row's strips stand whole on one line across the
// spread and the rows fit its height (where none does, the largest at which they fit, a strip longer than its line
// wrapped onto the next at a fold rather than shrunk), so the paths compare.

import { esc } from './chrome.js';
import { tpl } from './template.js';
import { ELEV_DEG } from './axonometric.js';
import { INK } from './atlasKit.js';
import type { Slide } from './slides.js';
import { storeyLevels, existingSummary, type XY, type FeasibilityResult } from '../lib/feasibility.js';
import type { FacadeFace } from '../lib/solarAccess.js';
import { unfold, bandOf, sunBands, sunBandKey, compass, type Placed } from './facadeElevation.js';
import {
  comparedPaths, pathDash, PAGE_X, PAGE_W, TEST_NAME, studyFor, sunRule, sunNote, subtitleOf, inks, okMark, hasHomes, pctOf, fmt, m1, siteLineInk,
  type FeasibilityBundle, type FeasibilityStudy, type Path, type PathSun, type Scenario,
} from './feasibilitySheet.js';

/** A drawn path in the deck's order, with the page its spread takes and, where it was tested, its sun (deckOrder's entries). */
export type SolarEntry = { p: Path; page: number; test?: { p: Path; ps: PathSun } };

/** What stands, in the grey the shadow page draws what is on the site in. */
const STANDS_INK = '#9e9e9e';
/** A cell no apartment looks out of: a blank wall on a boundary, or a wall against another part of the scheme. */
const NOT_COUNTED = '#d9d9d6';

/**
 * Each path's ink, as the every-path pages share them (the shadow page's rule): the paths compared are those tested,
 * in deck order, what stands aside; each path in its own ink whatever is compared beside it, kept apart from the
 * colours the hours of sun are drawn in, so a path's rule cannot be read as a band of hours.
 */
export function pathInks(entries: SolarEntry[]): Map<Scenario['id'], string> {
  // (the deck's own rule, render/feasibilitySheet.ts comparedPaths, so the three every-path pages agree)
  return new Map(comparedPaths(entries).map((c) => [c.id, c.ink]));
}

/** ADG 4A-1 and 4A-2 of a count of apartments: at least 70% with the hours, at most 15% with none (each threshold met exactly is met). */
export function adgMarks(total: number, meeting: number, none: number): { sun: boolean; noSun: boolean } {
  return { sun: total > 0 && meeting >= 0.7 * total - 1e-9, noSun: total > 0 && none <= 0.15 * total + 1e-9 };
}

// ---- the facades, building by building --------------------------------------------------------

const inRings = (p: XY, rings: XY[][]): boolean => {
  let inside = false;
  for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    const a = rg[i], b = rg[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const centreOf = (rg: XY[]): XY => rg.reduce((t, q) => ({ x: t.x + q.x / rg.length, y: t.y + q.y / rg.length }), { x: 0, y: 0 });
const ringArea = (rg: XY[]) => Math.abs(rg.reduce((t, q, i) => { const r = rg[(i + 1) % rg.length]; return t + q.x * r.y - r.x * q.y; }, 0)) / 2;

/** One strip of a row: a building's outside (or a courtyard's walls) unfolded, its faces placed along it in metres. */
export interface SolarStrip {
  placed: Placed[];
  lengthM: number;
  /** The top of its highest face, metres over the ground. */
  topM: number;
  courtyard: boolean;
  /** Where it starts on the plan and the way it runs from there (the first face's), for the dot and arrow on the axonometry. */
  start: XY;
  dir: XY;
  /** Its folds, metres along it: where each face of its lowest tier starts and ends. */
  folds: number[];
  /** The footprint of its building (the outline of its lowest tier on the ground). */
  footprint: XY[];
  /** Its building, in the order solarStrips gives them (`buildings`): the axonometry writes the strip's number by it. */
  building?: number;
}

/**
 * A scheme's faces as strips, a building at a time. A tier that stands over another (its plate's middle inside the
 * outside of a tier whose storeys end below its own) is that building's; a tier that stands on the ground is a
 * building of its own, its outside a strip and each courtyard one, its upper tiers over the faces below them that
 * look the same way (unfold). The buildings run west to east. (unfold alone takes the lowest tier for the whole
 * scheme: two buildings side by side, the reshaped path's bars or what stands as several houses, laid the second's
 * faces over the first's.) A cell whose face stands against another tier of the scheme, at its storey, has no window
 * to have sun: `internal` says so, and it is drawn and counted as a blank wall is.
 */
export function solarStrips(y: FeasibilityResult, faces: FacadeFace[]): { strips: SolarStrip[]; internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean; footprints: XY[][]; buildings: { tiers: number[]; footprint: XY[] }[] } {
  // (each face at its tier's levels: what stands at its measured height)
  const zOf = (f: FacadeFace) => storeyLevels(y, y.tiers[f.tier]);
  const live = y.tiers.map((t, i) => ({ i, from: t.from, top: Math.min(t.to, y.storeys), plate: t.plate.filter((rg) => rg.length >= 3) }))
    .filter((t) => t.top >= t.from && t.plate.length);
  const outer = (t: (typeof live)[number]) => t.plate.reduce((m, rg) => (ringArea(rg) > ringArea(m) ? rg : m), t.plate[0]);
  const parent = new Map<number, number>();
  for (const t of live) {
    const mid = centreOf(outer(t));
    // (inside the lower tier's outside, courtyards and all: a tier round a courtyard over another has its middle in
    // the courtyard, and was a building of its own, its walls a strip apart from those under them)
    const under = live.filter((l) => l.i !== t.i && l.top < t.from && inRings(mid, [outer(l)])).sort((p, q) => q.top - p.top)[0];
    if (under) parent.set(t.i, under.i);
  }
  const rootOf = (i: number): number => { let r = i, guard = 0; while (parent.has(r) && guard++ < 50) r = parent.get(r)!; return r; };
  // (the buildings in the order they stand: west to east, or north to south where they stand one behind another)
  const mids = live.filter((t) => !parent.has(t.i)).map((t) => ({ t, c: centreOf(outer(t)) }));
  const spread = (f: (c: XY) => number) => Math.max(...mids.map((m) => f(m.c))) - Math.min(...mids.map((m) => f(m.c)));
  const across = spread((c) => c.x) >= spread((c) => c.y);
  const roots = mids.sort((p, q) => (across ? p.c.x - q.c.x : q.c.y - p.c.y)).map((m) => m.t);
  const strips: SolarStrip[] = [];
  roots.forEach((root, bi) => {
    const own = faces.filter((f) => rootOf(f.tier) === root.i);
    const { placed, strips: ss } = unfold(own);
    ss.forEach((st, si) => {
      const mine = placed.filter((p) => p.strip === si), base = mine.filter((p) => p.base);
      if (!base.length) return;
      const f0 = base[0].face, L = Math.max(1e-9, Math.hypot(f0.b.x - f0.a.x, f0.b.y - f0.a.y));
      strips.push({ placed: mine, lengthM: st.lengthM, topM: Math.max(...mine.map((p) => zOf(p.face).top(p.face.to))), courtyard: st.courtyard,
        start: f0.a, dir: { x: (f0.b.x - f0.a.x) / L, y: (f0.b.y - f0.a.y) / L }, folds: [...new Set(base.flatMap((p) => [p.x0, p.x1]))].sort((p, q) => p - q), footprint: outer(root), building: bi });
    });
  });
  // (each building's tiers, its own and those that stand on it, for the axonometry: drawn a building at a time)
  const buildings = roots.map((root) => ({ tiers: live.filter((t) => rootOf(t.i) === root.i).map((t) => t.i), footprint: outer(root) }));
  const internal = (f: FacadeFace, c: FacadeFace['cells'][number]) => {
    const t = (c.t0 + c.t1) / 2, p = { x: f.a.x + (f.b.x - f.a.x) * t + f.normal.x * 0.3, y: f.a.y + (f.b.y - f.a.y) * t + f.normal.y * 0.3 };
    return live.some((l) => l.i !== f.tier && c.storey >= l.from && c.storey <= l.top && inRings(p, l.plate));
  };
  return { strips, internal, footprints: roots.map(outer), buildings };
}

/** The share of a scheme's facade, by area, with `hours` of sun or more: its windowed cells, a blank wall's and an inside wall's left out. */
export function facadeShare(y: FeasibilityResult, faces: FacadeFace[], hours: number, internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean = () => false): number {
  let all = 0, ok = 0;
  for (const f of faces) {
    if (f.blank) continue;
    const z = storeyLevels(y, y.tiers[f.tier]);
    for (const c of f.cells) {
      if (internal(f, c)) continue;
      const a = (c.t1 - c.t0) * f.lengthM * (z.top(c.storey) - z.bottom(c.storey));
      all += a;
      if (c.hours >= hours - 1e-9) ok += a;
    }
  }
  return all ? ok / all : 0;
}

/**
 * The share of each face of a strip's lowest tier, by area, with `hours` of sun or more: its own windowed cells and
 * those of the faces stepped back over it (where the strip stands them), a blank wall's and an inside wall's left out;
 * null where the face and those over it have no window at all. Written small under the face's compass letter.
 */
export function faceShares(y: FeasibilityResult, strip: SolarStrip, hours: number, internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean = () => false): Map<Placed, number | null> {
  const out = new Map<Placed, number | null>();
  for (const p of strip.placed.filter((q) => q.base)) {
    // (a face stepped back stands over the base face its middle falls on, as stripsSvg draws it)
    const over = strip.placed.filter((q) => q === p || (!q.base && (q.x0 + q.x1) / 2 >= p.x0 - 1e-6 && (q.x0 + q.x1) / 2 <= p.x1 + 1e-6));
    let all = 0, ok = 0;
    for (const q of over) {
      if (q.face.blank) continue;
      const z = storeyLevels(y, y.tiers[q.face.tier]);
      for (const c of q.face.cells) {
        if (internal(q.face, c)) continue;
        const a = (c.t1 - c.t0) * q.face.lengthM * (z.top(c.storey) - z.bottom(c.storey));
        all += a;
        if (c.hours >= hours - 1e-9) ok += a;
      }
    }
    out.set(p, all ? ok / all : null);
  }
  return out;
}

// ---- the rows -----------------------------------------------------------------------------

interface SolarRow {
  id: Scenario['id']; key: string; name: string; page: number; ink: string; stands: boolean; /** Its hatch's angle and its line's dashes, as the shadow page draws the path (pathLook). */ angle: number; dash: number[];
  ps: PathSun; total: number; meeting: number; none: number; future?: { meeting: number; none: number };
  share: number; strips: SolarStrip[]; internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean; footprints: XY[][];
  /** Its buildings, each its tiers (solarStrips'): the axonometry draws them a building at a time. */
  buildings: { tiers: number[]; footprint: XY[] }[];
}

/**
 * The rows the page draws: every tested path holding apartments, and what stands first (it is first in the deck), its
 * facades alone: what stands is not apartments (pathSun counts none in it), so its row has no count and no ADG marks.
 */
export function solarRows(b: FeasibilityBundle, entries: SolarEntry[]): SolarRow[] {
  const look = new Map(comparedPaths(entries).map((c) => [c.id as Scenario['id'], c])), h = sunRule(b).hours;
  return entries.filter((e) => e.test && (hasHomes(e.test.ps) || (e.p.sc.id === 'standsToday' && e.test.ps.facades.length > 0))).map((e) => {
    const ps = e.test!.ps, ap = ps.apartments, id = e.p.sc.id;
    const { strips, internal, footprints, buildings } = solarStrips(ps.y, ps.facades);
    return { id, key: id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), name: TEST_NAME[id], page: e.page, ink: id === 'standsToday' ? STANDS_INK : look.get(id)?.ink ?? INK.blue.deep, stands: id === 'standsToday',
      angle: look.get(id)?.angle ?? 45, dash: look.get(id)?.dash ?? [1.7, 0.9],
      ps, total: ap?.total ?? 0, meeting: ap?.meeting ?? 0, none: ap?.none ?? 0, ...(ap?.future ? { future: { meeting: ap.future.meeting, none: ap.future.none } } : {}),
      share: facadeShare(ps.y, ps.facades, h, internal), strips, internal, footprints, buildings };
  });
}

/** Whether the deck has a solar analysis to draw: a tested path with apartments. */
export const hasSolarAnalysis = (entries: SolarEntry[]) => entries.some((e) => e.test && hasHomes(e.test.ps));

// ---- the page's measure -------------------------------------------------------------------

/**
 * The spread's rows, millimetres: across both pages, a column of names, a column of axonometries, and the strips from
 * one left edge (the heading's second column) to the right page's margin, each strip's figures over it.
 */
const G = {
  rowsTop: 68, rowsFoot: 291,
  nameX: 12, nameW: 23, axoX: 37, axoW: 33.5,
  stripX: 75.3,
  /** To the right page's margin (read when asked: this module and the deck's import each other, so the deck's measure is not there yet when this one loads). */
  get stripW() { return PAGE_X + PAGE_W - 12 - this.stripX; },
  /** Over a strip, its figures: the line's top this far over the strip's top. */
  fig: 4.4,
  /** Under a line of strips: its ground, the folds' ticks, the way each face looks and its share with the hours. */
  label: 6.2, lineGap: 3.2,
  /** Between rows, and at most where a short page has room to spare; a row no lower than its name needs. */
  rowGap: 5, rowGapMax: 20, rowMin: 14,
  /**
   * How far an axonometry may rise over its row's top, into the room under the row before: its column is empty there
   * (the row before's faces' words and the gap between are under its strips), and a little is kept clear of the
   * axonometry over it. The first row's rises no higher than its top: the columns' heads are over it.
   */
  get axoRise() { return this.label + this.rowGap - 2; },
  /** Between two buildings' strips on a line: room for the second's number. */
  stripGap: 6,
  /** The old footprint key's height, where keyNumbers keeps a number within unless told otherwise. */
  keyH: 16.5,
};
/** The scales a page may take, the largest first: one for every strip on it. */
const SCALES = [500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000];
/** The scales the axonometries may take, the largest first: one for every axonometry on the page. */
const AXO_SCALES = [1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000];

/** A piece of a strip on a line: from and to, metres along the strip; x, millimetres along the line. */
interface Seg { strip: SolarStrip; si: number; from: number; to: number; x: number }
interface Line { segs: Seg[]; topM: number }

/**
 * A row's strips on lines `w` millimetres long at `k` millimetres a metre: each after the last, a building that will
 * not fit what is left of a line on the next, and one longer than a line broken at the furthest fold that fits (in
 * a face only where no fold does), the rest on the line after.
 */
export function stripLines(strips: SolarStrip[], k: number, w: number, gap = G.stripGap): Line[] {
  const lines: Line[] = [];
  let line: Line = { segs: [], topM: 0 }, cursor = 0;
  const newLine = () => { if (line.segs.length) lines.push(line); line = { segs: [], topM: 0 }; cursor = 0; };
  strips.forEach((strip, si) => {
    let at = 0, guard = 0;
    while (at < strip.lengthM - 1e-6 && guard++ < 200) {
      const lead = line.segs.length ? gap : 0, room = (w - cursor - lead) / k, rest = strip.lengthM - at;
      const put = (to: number) => { line.segs.push({ strip, si, from: at, to, x: cursor + lead }); line.topM = Math.max(line.topM, strip.topM); cursor += lead + (to - at) * k; at = to; };
      if (rest <= room + 1e-6) { put(strip.lengthM); break; }
      if (line.segs.length && rest * k <= w + 1e-6) { newLine(); continue; }
      const fold = strip.folds.filter((f) => f > at + 0.5 && f <= at + room + 1e-6).pop();
      if (fold === undefined && line.segs.length) { newLine(); continue; }
      put(fold ?? at + room);
      newLine();
    }
  });
  newLine();
  return lines;
}

/**
 * A row's height and where its first ground stands under its top: over the ground the higher of its first line of
 * strips with the figures over it and its axonometry (`upMm`, which stands on the same ground, and may rise into the
 * room under the row before but in the `first` row); under it the faces' words, and each line after.
 */
export function rowLayout(lines: Line[], k: number, upMm = 0, first = true): { above: number; height: number } {
  const above = Math.max(G.fig + (lines[0]?.topM ?? 0) * k, upMm - (first ? 0 : G.axoRise));
  return { above, height: Math.max(G.rowMin, above + G.label + lines.slice(1).reduce((t, l) => t + G.lineGap + l.topM * k + G.label, 0)) };
}

/**
 * The page's scales: the strips' the largest of SCALES at which every row's strips stand on one line across the
 * spread and the rows fit its height; where no scale keeps every row on one line, the largest at which they fit,
 * wrapped. Each row may bring its axonometry's height over its ground (`axoUpM`, metres at 1:1), and the axonometries
 * take the first of `axoScales` that lets the rows fit at a scale, the strips' scale chosen first.
 */
export function solarScale(rows: { strips: SolarStrip[]; axoUpM?: number }[], axoScales: number[] = [0]): { scale: number; k: number; lines: Line[][]; axoScale: number; layout: { above: number; height: number }[] } {
  const room = G.rowsFoot - G.rowsTop;
  const at = (scale: number, axoScale: number) => {
    const k = 1000 / scale, kA = axoScale ? 1000 / axoScale : 0, lines = rows.map((r) => stripLines(r.strips, k, G.stripW));
    const layout = rows.map((r, i) => rowLayout(lines[i], k, (r.axoUpM ?? 0) * kA, i === 0));
    const total = layout.reduce((t, l) => t + l.height, 0) + Math.max(0, rows.length - 1) * G.rowGap;
    return { scale, k, lines, axoScale, layout, fits: total <= room + 1e-6, whole: lines.every((ls) => ls.length <= 1) };
  };
  const tries = SCALES.flatMap((scale) => axoScales.map((ax) => at(scale, ax)));
  const pick = tries.find((t) => t.fits && t.whole) ?? tries.find((t) => t.fits) ?? tries[tries.length - 1];
  return { scale: pick.scale, k: pick.k, lines: pick.lines, axoScale: pick.axoScale, layout: pick.layout };
}

// ---- the axonometries ---------------------------------------------------------------------

/** The view every axonometry on the page takes: the bearing the eye stands at from the site and its words, looking down ELEV_DEG. */
export interface AxoView { az: number; words: string; d: XY; r: XY; sinE: number; cosE: number }
const viewAt = (az: number, words: string): AxoView => {
  const a = (az * Math.PI) / 180, e = (ELEV_DEG * Math.PI) / 180;
  // (d the way to the eye; r the page's right, as the eye looks)
  return { az, words, d: { x: Math.sin(a), y: Math.cos(a) }, r: { x: -Math.cos(a), y: Math.sin(a) }, sinE: Math.sin(e), cosE: Math.cos(e) };
};
/** The two views the page chooses between: both see the walls that face north, which take the sun; each one side more. */
export const AXO_VIEWS = [viewAt(45, 'from the north-east'), viewAt(315, 'from the north-west')];
/** A point of the plan at a height, on the page at 1:1 (metres): x to the right, y down. */
export const axoPoint = (v: AxoView, p: XY, z: number): [number, number] => [p.x * v.r.x + p.y * v.r.y, (p.x * v.d.x + p.y * v.d.y) * v.sinE - z * v.cosE];

/**
 * The view for the page's axonometries: of the two, the one that sees more of the walls facing north (within 60° of
 * it), every row's together, by the area each shows the eye; the north-east where they see as much. The walls facing
 * north take the sun, so they are the faces that matter most; the strips hold the rest.
 */
export function axoView(rows: { ps: PathSun }[]): AxoView {
  const seen = (v: AxoView) => rows.reduce((t, r) => t + r.ps.facades.reduce((u, f) => {
    const toEye = f.normal.x * v.d.x + f.normal.y * v.d.y;
    if (toEye <= 0 || f.normal.y < 0.5) return u;
    const z = storeyLevels(r.ps.y, r.ps.y.tiers[f.tier]);
    return u + f.lengthM * (z.top(f.to) - z.bottom(f.from)) * toEye * f.normal.y;
  }, 0), 0);
  const [ne, nw] = AXO_VIEWS;
  return seen(nw) > seen(ne) * 1.02 ? nw : ne;
}

/** A tier's walls and roof: its plate's rings, from where to where it rises, metres. */
const tierOf = (y: FeasibilityResult, ti: number) => {
  const t = y.tiers[ti], z = storeyLevels(y, t), top = Math.min(t.to, y.storeys);
  return { plate: t.plate.filter((rg) => rg.length >= 3), z0: z.bottom(t.from), z1: z.top(top), from: t.from };
};

/** The frame every axonometry on the page shares: the site and every row's buildings, on the ground, at 1:1. */
export function axoFrame(v: AxoView, site: XY[], rows: SolarRow[]): { minX: number; maxX: number; bottom: number; up: number[] } {
  const ground = [...site, ...rows.flatMap((r) => r.buildings.flatMap((b) => b.tiers.flatMap((ti) => r.ps.y.tiers[ti].plate.flat())))].map((q) => axoPoint(v, q, 0));
  const minX = Math.min(...ground.map((q) => q[0])), maxX = Math.max(...ground.map((q) => q[0])), bottom = Math.max(...ground.map((q) => q[1]));
  // (each row's height over the site's nearest corner: its highest roof, or the site's far corner)
  const up = rows.map((r) => bottom - Math.min(...ground.map((q) => q[1]), ...r.buildings.flatMap((b) => b.tiers.flatMap((ti) => { const t = tierOf(r.ps.y, ti); return t.plate.flat().map((q) => axoPoint(v, q, t.z1)[1]); }))));
  return { minX, maxX, bottom, up };
}

const inPoly = (q: [number, number], rg: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > q[1]) !== (rg[j][1] > q[1]) && q[0] < ((rg[j][0] - rg[i][0]) * (q[1] - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) inside = !inside;
  return inside;
};
/** The convex hull of points on the page, a building's outline as the eye sees it. */
const hull = (pts: [number, number][]): [number, number][] => {
  const ps = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (ps.length < 3) return ps;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const p of ps) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...ps].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
};

/** A roof's colour: pale, a light grey in every style, so the walls in their hours are what the eye reads. */
const ROOF = '#f1f1f1';

/**
 * A row's axonometry: its buildings seen from the page's view at `kA` millimetres a metre, the site's nearest corner
 * at `at`. Each wall cell in the colour of its hours, the same cells as its strip (a blank wall's and a wall against
 * another part of the scheme in the grey that does not count); the roofs pale; the site's chain line on the ground;
 * where each strip starts a dot at its wall's foot and an arrow the way it runs; and each building's number where the
 * row has more than one. Drawn far to near: a building at a time, its lower tiers first, the walls turned from the eye
 * left out, each tier's roof over its walls; a dot and arrow at the depth of the ground they lie on.
 */
function axoSvg(row: SolarRow, v: AxoView, kA: number, at: { x: number; y: number }, site: XY[], bounds: { x0: number; x1: number; y0: number; y1: number }): string {
  const y = row.ps.y;
  const P = (q: XY, z: number): [number, number] => { const [px, py] = axoPoint(v, q, z); return [at.x + px * kA, at.y + py * kA]; };
  const d = (pts: [number, number][]) => `M${pts.map((q) => `${n2(q[0])},${n2(q[1])}`).join('L')}Z`;
  const depth = (q: XY) => q.x * v.d.x + q.y * v.d.y;
  const zOf = (f: FacadeFace) => storeyLevels(y, y.tiers[f.tier]);
  const faceAt = new Map(row.ps.facades.map((f) => [`${f.tier}/${f.ring}/${f.edge}`, f]));
  const out: string[] = [];
  out.push(`<path data-axo-site="1" d="${d(site.map((q) => P(q, 0)))}" fill="none" stroke="${siteLineInk()}" stroke-width="0.22" stroke-dasharray="1.2 0.4 0.3 0.4" stroke-linejoin="round"/>`);
  const items: { depth: number; svg: () => string }[] = [];
  // each building, its tiers lowest first
  row.buildings.forEach((b) => {
    items.push({ depth: depth(centreOf(b.footprint)), svg: () => {
      const parts: string[] = [];
      for (const ti of [...b.tiers].sort((p, q) => tierOf(y, p).from - tierOf(y, q).from)) {
        const t = tierOf(y, ti);
        if (!t.plate.length || t.z1 <= t.z0) continue;
        const walls: { depth: number; svg: string }[] = [];
        t.plate.forEach((rg, ri) => rg.forEach((p, ei) => {
          const q = rg[(ei + 1) % rg.length], L = Math.hypot(q.x - p.x, q.y - p.y);
          if (L < 1e-6) return;
          // (the way the wall looks: away from the plate, whichever way its ring runs)
          const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L;
          const out1 = inRings({ x: mid.x + nx * 0.05, y: mid.y + ny * 0.05 }, t.plate) ? -1 : 1;
          if ((nx * v.d.x + ny * v.d.y) * out1 <= 1e-6) return;
          const quad = [P(p, t.z0), P(q, t.z0), P(q, t.z1), P(p, t.z1)];
          const f = faceAt.get(`${ti}/${ri}/${ei}`);
          let cells = '';
          if (f) {
            const z = zOf(f);
            cells = f.cells.map((c) => {
              const A = { x: f.a.x + (f.b.x - f.a.x) * c.t0, y: f.a.y + (f.b.y - f.a.y) * c.t0 }, B = { x: f.a.x + (f.b.x - f.a.x) * c.t1, y: f.a.y + (f.b.y - f.a.y) * c.t1 };
              const dead = f.blank || row.internal(f, c);
              return `<path data-axo-h="${dead ? 'blank' : c.hours}" d="${d([P(A, z.bottom(c.storey)), P(B, z.bottom(c.storey)), P(B, z.top(c.storey)), P(A, z.top(c.storey))])}" fill="${dead ? NOT_COUNTED : bandOf(c.hours).fill}" stroke="#ffffff" stroke-width="0.04"/>`;
            }).join('');
          }
          // (a wall too short for the sun study to read, under a metre: plain, in the grey that does not count)
          walls.push({ depth: depth(mid), svg: `<g data-axo-wall="${ti}/${ri}/${ei}"><path d="${d(quad)}" fill="${NOT_COUNTED}"/>${cells}<path d="${d(quad)}" fill="none" stroke="${tpl().ink}" stroke-width="0.1" stroke-linejoin="round"/></g>` });
        }));
        parts.push(...walls.sort((p, q) => p.depth - q.depth).map((w) => w.svg));
        parts.push(`<path data-axo-roof="${ti}" d="${t.plate.map((rg) => d(rg.map((q) => P(q, t.z1)))).join('')}" fill="${ROOF}" fill-rule="evenodd" stroke="${tpl().ink}" stroke-width="0.1" stroke-linejoin="round"/>`);
      }
      return parts.join('');
    } });
  });
  // where each strip starts, at its wall's foot, a little out from it on the ground: a dot, and an arrow the way it runs
  const starts = row.strips.map((st) => {
    const f0 = st.placed.find((p) => p.base)!.face, off = 0.9 / kA, run = Math.min(f0.lengthM * 0.7, 3.6 / kA);
    const g = (m: number): XY => ({ x: st.start.x + st.dir.x * m + f0.normal.x * off, y: st.start.y + st.dir.y * m + f0.normal.y * off });
    const [sx, sy] = P(g(0), 0), [tx, ty] = P(g(run), 0), L = Math.hypot(tx - sx, ty - sy) || 1, ux = (tx - sx) / L, uy = (ty - sy) / L;
    return { sx, sy, tx, ty, ux, uy, depth: depth(g(run / 2)) };
  });
  starts.forEach(({ sx, sy, tx, ty, ux, uy, depth: dp }, i) => items.push({ depth: dp, svg: () => {
    const head = `M${n2(tx)},${n2(ty)}L${n2(tx - ux * 0.8 - uy * 0.42)},${n2(ty - uy * 0.8 + ux * 0.42)}L${n2(tx - ux * 0.8 + uy * 0.42)},${n2(ty - uy * 0.8 - ux * 0.42)}Z`;
    return `<g data-strip-start="${i + 1}"><line x1="${n2(sx)}" y1="${n2(sy)}" x2="${n2(tx - ux * 0.7)}" y2="${n2(ty - uy * 0.7)}" stroke="${tpl().ink}" stroke-width="0.22"/><path d="${head}" fill="${tpl().ink}"/><circle cx="${n2(sx)}" cy="${n2(sy)}" r="0.42" fill="${tpl().ink}"/></g>`;
  } }));
  for (const it of items.sort((p, q) => p.depth - q.depth)) out.push(it.svg());
  // each building's number, where the row has more than one strip: on a roof of its own, the place on it furthest from
  // the roof's edges, where the number fits clear of them and of the tiers over that roof and of any nearer building;
  // beside it otherwise, clear of every building, every start and the site's line (keyNumbers)
  if (row.strips.length > 1) {
    const R = 1.05;
    const tierHull = (ti: number) => { const t = tierOf(y, ti); return hull(t.plate.flat().flatMap((q) => [P(q, t.z0), P(q, t.z1)])); };
    const outline = row.buildings.map((b) => hull(b.tiers.flatMap((ti) => { const t = tierOf(y, ti); return t.plate.flat().flatMap((q) => [P(q, t.z0), P(q, t.z1)]); })));
    const order = row.buildings.map((b) => depth(centreOf(b.footprint)));
    const taken: { x: number; y: number }[] = [];
    const edgeDist = (q: [number, number], rg: [number, number][]) => Math.min(...rg.map((a, i) => segDist(q, a, rg[(i + 1) % rg.length])));
    const onRoof = row.strips.map((st, si) => {
      const bi = st.building ?? si, b = row.buildings[bi];
      if (!b || st.courtyard) return undefined;
      // (the roofs from the highest down; on each, a point a quarter of a millimetre apart, the clearest that is free)
      for (const ti of [...b.tiers].sort((p, q) => tierOf(y, q).z1 - tierOf(y, p).z1)) {
        const t = tierOf(y, ti), big = t.plate.reduce((m, rg) => (ringArea(rg) > ringArea(m) ? rg : m), t.plate[0]), roof = big.map((q) => P(q, t.z1));
        // (a courtyard's opening is no roof: a number in it is the courtyard's)
        const holes = t.plate.filter((rg) => rg !== big).map((rg) => rg.map((q) => P(q, t.z1)));
        const over = b.tiers.filter((o) => o !== ti && tierOf(y, o).z1 > t.z1 + 1e-6).map(tierHull);
        const xs = roof.map((q) => q[0]), ys = roof.map((q) => q[1]);
        let best: { x: number; y: number; c: number } | undefined;
        for (let gx = Math.min(...xs); gx <= Math.max(...xs); gx += 0.25) for (let gy = Math.min(...ys); gy <= Math.max(...ys); gy += 0.25) {
          const q: [number, number] = [gx, gy];
          if (!inPoly(q, roof) || holes.some((h) => inPoly(q, h))) continue;
          const c = Math.min(edgeDist(q, roof), ...holes.map((h) => edgeDist(q, h)), ...over.map((h) => (inPoly(q, h) ? 0 : edgeDist(q, h))));
          if (c < R + 0.2 || (best && c <= best.c)) continue;
          const nearer = row.buildings.some((_, oj) => oj !== bi && order[oj] > order[bi] && (inPoly(q, outline[oj]) || edgeDist(q, outline[oj]) < R + 0.2));
          if (nearer || taken.some((m) => Math.hypot(m.x - gx, m.y - gy) < 2 * R + 0.4)) continue;
          best = { x: gx, y: gy, c };
        }
        if (best) { taken.push(best); return { x: best.x, y: best.y }; }
      }
      return undefined;
    });
    // a courtyard's number in it: in the middle of its opening at the top of the walls round it, over its far walls,
    // where it fits clear of the opening's edges and no tier closes it over
    const inCourt = row.strips.map((st, si) => {
      const b = row.buildings[st.building ?? si], f0 = st.placed.find((p) => p.base)?.face, rg = f0 && y.tiers[f0.tier].plate[f0.ring];
      if (!st.courtyard || !b || !rg || rg.length < 3) return undefined;
      const mid = centreOf(rg), round = b.tiers.map((ti) => tierOf(y, ti)).filter((t) => inRings(mid, [t.plate.reduce((m, r) => (ringArea(r) > ringArea(m) ? r : m), t.plate[0])]));
      if (round.some((t) => inRings(mid, t.plate))) return undefined;
      const z = Math.max(...round.map((t) => t.z1)), hole = rg.map((q) => P(q, z)), c = P(mid, z);
      return inPoly(c, hole) && edgeDist(c, hole) >= R + 0.2 && !taken.some((m) => Math.hypot(m.x - c[0], m.y - c[1]) < 2 * R + 0.4) ? { x: c[0], y: c[1] } : undefined;
    });
    const beside = keyNumbers(row.strips.map((st, si) => outline[st.building ?? si] ?? []), starts, site.map((q) => P(q, 0)), { ...bounds, hw: R + 0.1, hh: R + 0.1 });
    // (all on their roofs, a courtyard's in it, or all beside: a row's numbers set one way, not some on a roof and the
    // next in the air)
    const roofs = row.strips.every((_, si) => onRoof[si] || inCourt[si]);
    row.strips.forEach((_, si) => {
      const m = roofs ? (onRoof[si] ?? inCourt[si])! : beside[si];
      out.push(`<g data-axo-number="${si + 1}" data-on="${roofs ? (onRoof[si] ? 'roof' : 'court') : 'beside'}"><circle cx="${n2(m.x)}" cy="${n2(m.y)}" r="${R}" fill="#ffffff" stroke="${tpl().ink}" stroke-width="0.18"/><text x="${n2(m.x)}" y="${n2(m.y + 0.58)}" text-anchor="middle" font-size="1.65" font-weight="700">${si + 1}</text></g>`);
    });
  }
  return `<g data-solar-axo="${row.key}" data-axo-scale="${n2(1000 / kA)}" data-axo-view="${v.az}">${out.join('')}</g>`;
}

/** A small north point for the axonometries: an arrow on their ground, pointing north as the view turns it, and its letter. */
function axoNorth(v: AxoView): string {
  const [nx, ny] = axoPoint(v, { x: 0, y: 1 }, 0), L = Math.hypot(nx, ny) || 1, ux = nx / L, uy = ny / L;
  const c = [2.5, 2.4], len = 3.2, b = [c[0] - (ux * len) / 2, c[1] - (uy * len) / 2], t = [c[0] + (ux * len) / 2, c[1] + (uy * len) / 2];
  const head = `M${n2(t[0])},${n2(t[1])}L${n2(t[0] - ux * 1.3 - uy * 0.6)},${n2(t[1] - uy * 1.3 + ux * 0.6)}L${n2(t[0] - ux * 1.3 + uy * 0.6)},${n2(t[1] - uy * 1.3 - ux * 0.6)}Z`;
  return `<svg data-axo-north="1" width="6.6mm" height="4.6mm" viewBox="0 0 6.6 4.6" style="display:block;flex:none;overflow:visible" fill="${tpl().ink}" font-family="${tpl().font}">`
    + `<line x1="${n2(b[0])}" y1="${n2(b[1])}" x2="${n2(t[0] - ux * 1.1)}" y2="${n2(t[1] - uy * 1.1)}" stroke="${tpl().ink}" stroke-width="0.25"/><path d="${head}"/>`
    + `<text x="${n2(t[0] + ux * 1.3 + 0.3)}" y="${n2(t[1] + uy * 1.3 + 0.75)}" text-anchor="middle" font-size="2.1" font-weight="700">N</text></svg>`;
}

// ---- drawing ------------------------------------------------------------------------------

const n2 = (v: number) => v.toFixed(2);
const scaleWords = (scale: number) => `1:${fmt(scale).replace(',', ' ')}`;
const hoursText = (h: number) => (h % 1 ? h.toFixed(2).replace(/0$/, '') : h.toFixed(0));

/**
 * A row's strips: each line's cells, outlines, ground, folds, and under each face the way it looks and its share with
 * `h` hours or more. The first line's ground stands `above` under the row's top.
 */
function stripsSvg(row: SolarRow, lines: Line[], k: number, clip: string, above: number, h: number): string {
  const out: string[] = [];
  // (each face at its tier's levels: what stands at its measured height, storeyLevels)
  const zOf = (f: FacadeFace) => storeyLevels(row.ps.y, row.ps.y.tiers[f.tier]);
  // each cell's hours written in it at 1:500 and larger, where a cell has room for them, and on none at a smaller
  // scale: a few cells of the page numbered and the rest not read as though those few mattered more
  const numbered = k >= 2 - 1e-9;
  const many = row.strips.length > 1;
  const shares = new Map(row.strips.map((st) => [st, faceShares(row.ps.y, st, h, row.internal)]));
  let ground = above;
  lines.forEach((line, li) => {
    if (li) ground += G.label + G.lineGap + line.topM * k;
    const top = ground - line.topM * k;
    line.segs.forEach((seg, gi) => {
      const X = (m: number) => G.stripX + seg.x + (m - seg.from) * k, Z = (m: number) => ground - m * k;
      const id = `${clip}-${li}-${gi}`, x0 = X(seg.from), x1 = X(seg.to);
      out.push(`<clipPath id="${id}"><rect x="${n2(x0 - 0.2)}" y="${n2(top - 1)}" width="${n2(x1 - x0 + 0.4)}" height="${n2(ground - top + G.label + 1)}"/></clipPath><g clip-path="url(#${id})">`);
      // the lowest tier's cells first, so a face stepped back stands over them
      for (const p of [...seg.strip.placed].sort((a, b) => Number(!a.base) - Number(!b.base))) {
        // (a face that only meets the piece at a fold is the next line's, or was the last's)
        if (p.x1 <= seg.from + 1e-6 || p.x0 >= seg.to - 1e-6) continue;
        const f = p.face, wM = p.x1 - p.x0, z = zOf(f);
        for (const c of f.cells) {
          const cx0 = X(p.x0 + c.t0 * wM), cx1 = X(p.x0 + c.t1 * wM), cy0 = Z(z.top(c.storey)), cy1 = Z(z.bottom(c.storey));
          const dead = f.blank || row.internal(f, c), band = bandOf(c.hours);
          // (the white between cells no wider than a twentieth of a narrow cell, so a sliver of a face keeps its colour)
          out.push(`<rect data-h="${dead ? 'blank' : c.hours}" x="${n2(cx0)}" y="${n2(cy0)}" width="${n2(cx1 - cx0)}" height="${n2(cy1 - cy0)}" fill="${dead ? NOT_COUNTED : band.fill}" stroke="#ffffff" stroke-width="${Math.min(0.12, (cx1 - cx0) * 0.05).toFixed(3)}"/>`);
          if (!dead && numbered && cx1 - cx0 >= 3.8) out.push(`<text x="${n2((cx0 + cx1) / 2)}" y="${n2((cy0 + cy1) / 2 + 0.55)}" text-anchor="middle" font-size="1.6" fill="${band.ink}">${hoursText(c.hours)}</text>`);
        }
        out.push(`<rect x="${n2(X(p.x0))}" y="${n2(Z(z.top(f.to)))}" width="${n2(X(p.x1) - X(p.x0))}" height="${n2(Z(z.bottom(f.from)) - Z(z.top(f.to)))}" fill="none" stroke="#1c1c1c" stroke-width="0.18"/>`);
      }
      // the ground, a tick at each fold, and under each face of the lowest tier the way it looks and, small under
      // that, its share with the hours
      out.push(`<line x1="${n2(x0)}" y1="${n2(ground)}" x2="${n2(x1)}" y2="${n2(ground)}" stroke="#1c1c1c" stroke-width="0.3"/>`);
      for (const fd of seg.strip.folds) if (fd >= seg.from - 1e-6 && fd <= seg.to + 1e-6) out.push(`<line x1="${n2(X(fd))}" y1="${n2(ground)}" x2="${n2(X(fd))}" y2="${n2(ground + 1.1)}" stroke="#1c1c1c" stroke-width="0.18"/>`);
      for (const p of seg.strip.placed.filter((q) => q.base)) {
        const mid = (p.x0 + p.x1) / 2, wMm = (p.x1 - p.x0) * k;
        if (mid < seg.from || mid > seg.to || wMm < (compass(p.face.bearing).length > 2 ? 6 : 4.4)) continue;
        out.push(`<text data-face="${esc(compass(p.face.bearing))}" x="${n2(X(mid))}" y="${n2(ground + 3)}" text-anchor="middle" font-size="2" font-weight="700">${esc(compass(p.face.bearing))}</text>`);
        const sh = shares.get(seg.strip)?.get(p);
        if (sh !== null && sh !== undefined && wMm >= 5) out.push(`<text data-face-share="${sh.toFixed(4)}" x="${n2(X(mid))}" y="${n2(ground + 5.3)}" text-anchor="middle" font-size="1.6" fill="#6f6f6f">${Math.round(sh * 100)}%</text>`);
      }
      out.push('</g>');
      // a strip broken at a fold goes on at the start of the next line
      if (seg.to < seg.strip.lengthM - 1e-6) out.push(`<text x="${n2(x1 + 0.7)}" y="${n2(ground - 0.6)}" font-size="3" fill="#8a8a8a">›</text>`);
      if (seg.from > 1e-6) out.push(`<text x="${n2(x0 - 2)}" y="${n2(ground - 0.6)}" font-size="3" fill="#8a8a8a">›</text>`);
      // its number, where a row has more than one strip, as its axonometry has it
      if (seg.strip.courtyard && seg.from < 1e-6) out.push(`<text x="${n2(x0)}" y="${n2(Z(seg.strip.topM) - 0.7)}" font-size="1.7" letter-spacing="0.15" fill="#6f6f6f">COURTYARD</text>`);
      if (many && seg.from < 1e-6) out.push(`<g data-strip-number="${seg.si + 1}"><circle cx="${n2(x0 - 2.7)}" cy="${n2(ground - 1.6)}" r="1.35" fill="#ffffff" stroke="${tpl().ink}" stroke-width="0.2"/><text x="${n2(x0 - 2.7)}" y="${n2(ground - 0.95)}" text-anchor="middle" font-size="1.9" font-weight="700">${seg.si + 1}</text></g>`);
    });
  });
  return out.join('');
}

/** A path's hatch, as the shadow page draws it: the dashed hatch in its ink, at its angle (45° but in Heron), over the pale blue, a dashed outline in its ink. */
const hatchDef = (id: string, ink: string, angle = 45) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${angle})"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;
/** A row's swatch, as the shadow page's legend draws the path: hatched in its ink; what stands solid grey. */
const rowSwatch = (row: SolarRow) => `<svg width="5.6mm" height="3.4mm" viewBox="0 0 5.6 3.4" style="flex:none;margin-top:0.25mm">${row.stands
  ? `<rect x="0.3" y="0.3" width="5" height="2.8" fill="${STANDS_INK}"/>`
  : `<defs>${hatchDef(`solar-chip-${row.key}`, row.ink, row.angle)}</defs><rect x="0.3" y="0.3" width="5" height="2.8" fill="${INK.blue.light}"/><rect x="0.3" y="0.3" width="5" height="2.8" fill="url(#solar-chip-${row.key})"/><rect x="0.3" y="0.3" width="5" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(row.dash, 0.7)}"/>`}</svg>`;

/** A box, its middle and its half sizes, millimetres. */
type Box = { x: number; y: number; hw: number; hh: number };
const boxesMeet = (a: Box, b: Box) => Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
const segDist = (q: [number, number], a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
};
/** How far a point is from a building's outline on the drawing, 0 inside it. */
const ptsDist = (q: [number, number], rg: [number, number][]) => (inPoly(q, rg) ? 0 : Math.min(...rg.map((a, i) => segDist(q, a, rg[(i + 1) % rg.length]))));
/** Whether a box touches an outline: a corner of either inside the other, or an edge of the outline across the box. */
const boxOnPts = (b: Box, rg: [number, number][]) => {
  const cs: [number, number][] = [[b.x - b.hw, b.y - b.hh], [b.x + b.hw, b.y - b.hh], [b.x + b.hw, b.y + b.hh], [b.x - b.hw, b.y + b.hh], [b.x, b.y]];
  return cs.some((c) => inPoly(c, rg)) || rg.some((p) => Math.abs(p[0] - b.x) <= b.hw && Math.abs(p[1] - b.y) <= b.hh)
    || rg.some((a, i) => segDist([b.x, b.y], a, rg[(i + 1) % rg.length]) < Math.min(b.hw, b.hh));
};

/**
 * Where each building's number goes beside it (millimetres, the middle of the number): beside its own outline, the
 * side away from its strip's start tried first, then the others, a little further out after; clear of every outline,
 * every start and arrow and the numbers set before; and nearer its own building than any other. Off the site's line
 * where a place is (`edge`, its ring on the drawing), on it where none is; where no side is clear at all, in the
 * outline itself. Within `within` (the drawing's room, and the number's half sizes), the old footprint key's where
 * it is not given.
 */
export function keyNumbers(prints: [number, number][][], starts: { sx: number; sy: number; tx: number; ty: number }[], edge: [number, number][] = [],
  within: { x0?: number; x1?: number; y0?: number; y1?: number; hw?: number; hh?: number } = {}): { x: number; y: number }[] {
  const hw = within.hw ?? 0.75, hh = within.hh ?? 0.85, pad = 0.25;
  const lim = { x0: within.x0 ?? -1, x1: within.x1 ?? Infinity, y0: within.y0 ?? 0, y1: within.y1 ?? G.keyH + 1.2 };
  // (a start's dot and its arrow, as a box each end and one along it)
  const marks: Box[] = starts.flatMap(({ sx, sy, tx, ty }) => [0, 0.5, 1].map((f) => ({ x: sx + (tx - sx) * f, y: sy + (ty - sy) * f, hw: 0.6 + Math.abs(tx - sx) / 4, hh: 0.6 + Math.abs(ty - sy) / 4 })));
  const set: Box[] = [];
  return prints.map((rg, i) => {
    if (!rg.length) return { x: (lim.x0 + Math.min(lim.x1, lim.x0 + 10)) / 2, y: lim.y0 + hh };
    const xs = rg.map((q) => q[0]), ys = rg.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const c = rg.reduce((t, q) => [t[0] + q[0] / rg.length, t[1] + q[1] / rg.length], [0, 0]);
    const st = starts[i] ? [starts[i].sx, starts[i].sy] : c;
    const away = [c[0] - st[0], c[1] - st[1]], al = Math.hypot(away[0], away[1]) || 1;
    const sides = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    const tries = [0.45, 1.5].flatMap((gap) => sides.map(([dx, dy]) => ({
      x: dx > 0 ? x1 + gap + hw : dx < 0 ? x0 - gap - hw : c[0], y: dy > 0 ? y1 + gap + hh : dy < 0 ? y0 - gap - hh : c[1],
      score: (dx * away[0] + dy * away[1]) / (al * Math.hypot(dx, dy)) - gap,
    }))).sort((p, q) => q.score - p.score);
    const clear = (b: Box) => b.x - b.hw > lim.x0 && b.x + b.hw < lim.x1 && b.y - b.hh > lim.y0 && b.y + b.hh < lim.y1
      && !prints.some((other) => other.length > 0 && boxOnPts({ ...b, hw: b.hw + pad, hh: b.hh + pad }, other))
      && !marks.some((m) => boxesMeet(b, m)) && !set.some((m) => boxesMeet({ ...b, hw: b.hw + 0.4, hh: b.hh + 0.4 }, m))
      && prints.every((other, j) => j === i || !other.length || ptsDist([b.x, b.y], other) > ptsDist([b.x, b.y], rg) + 0.4);
    // (the site's line through a number, a dash-dot one, crossed its figure: a box it runs through, sampled along it)
    const onEdge = (b: Box) => edge.some((a, j) => {
      const q = edge[(j + 1) % edge.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 0.2));
      return Array.from({ length: n + 1 }, (_, k) => [a[0] + ((q[0] - a[0]) * k) / n, a[1] + ((q[1] - a[1]) * k) / n]).some(([x, y]) => Math.abs(x - b.x) < b.hw && Math.abs(y - b.y) < b.hh);
    });
    const boxes = tries.map((t) => ({ x: t.x, y: t.y, hw, hh }));
    const hit = boxes.find((b) => clear(b) && !onEdge(b)) ?? boxes.find(clear) ?? { x: c[0], y: c[1], hw, hh };
    set.push(hit);
    return { x: hit.x, y: hit.y };
  });
}

/** A tick or a cross, small, beside a figure in a strip's line. */
const mark = (name: string, ok: boolean) => `<span data-mark="${name}" data-ok="${ok ? 1 : 0}" style="display:inline-block;margin-left:0.5mm;vertical-align:-0.5mm">${okMark(ok).replace('width="3.4mm" height="2.7mm"', 'width="2.9mm" height="2.3mm"')}</span>`;

/**
 * The solar analysis: every path with apartments to test, a row each, on one spread (see the head of this file).
 * `entries` are deckOrder's; `n` is the page's number and `last` the controls' and assumptions'.
 */
export function solarAnalysisSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entries: SolarEntry[], n: number, last: number): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const rule = sunRule(b), h = rule.hours, unbroken = rule.continuous ? ' unbroken' : '';
  const page = (k: number) => String(k).padStart(2, '0');
  const rows = solarRows(b, entries);
  // the axonometries: one view and one scale for the page, the largest at which the site and every row's buildings
  // fit their column (and the next smaller, where that lets the strips take a larger scale)
  const view = axoView(rows);
  const frame = axoFrame(view, s.ring, rows);
  const axoFit = Math.max(0, AXO_SCALES.findIndex((sc) => (frame.maxX - frame.minX) * (1000 / sc) <= G.axoW + 1e-6));
  const { scale, k, lines, axoScale, layout } = solarScale(rows.map((r, i) => ({ strips: r.strips, axoUpM: frame.up[i] })), AXO_SCALES.slice(axoFit, axoFit + 2));
  const kA = 1000 / axoScale;
  const font = tpl().font, ink = tpl().ink, grey = '#6f6f6f', small = '#8a8a8a';
  // (what stands by the figures pages 01 and 03 give it, existingSummary's: its tallest building's storeys and its
  // measured height; it gave the study's model of it rebuilt, 7.7 m for a house measured at 4.9 m)
  const ex = existingSummary(b.existing ?? []);
  const storeysOf = (row: SolarRow) => {
    const n = row.stands ? ex?.storeys : row.ps.y.storeys, hM = row.stands ? ex?.heightM : row.ps.y.heightM;
    return [n ? `${row.stands ? '~' : ''}${n} ${n === 1 ? 'storey' : 'storeys'}` : '', hM ? m1(Math.round(hM * 10) / 10) : ''].filter(Boolean).join(', ');
  };

  // the rows down the spread at a steady rhythm; what a short page has to spare shared between them (up to rowGapMax
  // apart), the rest left white at the foot
  const heights = layout.map((l) => l.height);
  const spare = Math.max(0, G.rowsFoot - G.rowsTop - heights.reduce((t, v) => t + v, 0) - Math.max(0, rows.length - 1) * G.rowGap);
  const gap = rows.length > 1 ? G.rowGap + Math.min(G.rowGapMax - G.rowGap, spare / (rows.length - 1)) : 0;
  const tops = heights.reduce<number[]>((t, v, i) => [...t, i ? t[i - 1] + heights[i - 1] + gap : G.rowsTop], []);

  const left: string[] = [], figures: string[] = [];
  // the columns' heads, their feet on one line just over the first row: the path; the view and the scale of every
  // axonometry, and a north point; the strips' scale
  const headFoot = G.rowsTop - 2.6;
  const head = (x: number, w: number, words: string) => `<div class="abs" style="left:${x}mm;top:${n2(headFoot - 2.6)}mm;width:${w}mm;font-family:${font};font-size:6pt;line-height:1.2;letter-spacing:0.09em;text-transform:uppercase;color:#878787">${esc(words)}</div>`;
  left.push(head(G.nameX, G.nameW, 'Path'), head(G.stripX, 200, `Its facades unfolded, storey by storey · ${scaleWords(scale)} · its figures over it`));
  left.push(`<div class="abs" data-axo-head="1" style="left:${G.axoX}mm;top:${n2(headFoot - 4.6)}mm;width:${G.stripX - 1 - G.axoX}mm;height:4.6mm;display:flex;gap:1.2mm;align-items:flex-end;font-family:${font};font-size:6pt;line-height:1.2;letter-spacing:0.09em;text-transform:uppercase;color:#878787">`
    + `<div style="white-space:nowrap">${esc(view.words)}</div>${axoNorth(view)}</div>`);

  rows.forEach((row, ri) => {
    const y0 = tops[ri], rh = heights[ri], { above } = layout[ri], line0 = lines[ri][0];
    const figTop = above - (line0?.topM ?? 0) * k - G.fig;
    // the name, its storeys and its page, level with the figures over its strip; a short rule in the path's ink over it
    left.push(`<div class="abs" style="top:${n2(y0 + figTop - 1.8)}mm;left:${G.nameX}mm;width:${G.nameW}mm;height:0;border-top:0.35mm solid ${row.ink}"></div>`);
    left.push(`<div class="abs" data-solar-name="${row.key}" style="left:${G.nameX}mm;top:${n2(y0 + figTop)}mm;width:${G.nameW}mm;font-family:${font};color:${ink}">`
      + `<div style="display:flex;gap:1.4mm;align-items:flex-start">${rowSwatch(row)}<div style="font-size:7pt;font-weight:700;line-height:1.2">${esc(row.name)}</div></div>`
      + `<div style="font-size:6pt;line-height:1.3;margin-top:0.8mm;color:${grey}">${esc(`${storeysOf(row)} · page ${page(row.page)}`)}</div></div>`);
    // its axonometry, on the ground its first line of strips stands on, and its strips
    const at = { x: G.axoX + (G.axoW - (frame.maxX - frame.minX) * kA) / 2 - frame.minX * kA, y: above - frame.bottom * kA };
    const svg = `${stripsSvg(row, lines[ri], k, `solar-${row.key}`, above, h)}${axoSvg(row, view, kA, at, s.ring, { x0: G.axoX - 1.5, x1: G.axoX + G.axoW + 1.5, y0: ri ? -G.axoRise : 0.2, y1: above + 1 })}`;
    left.push(`<svg class="abs" data-solar-strips="${row.key}" data-scale="${scale}" style="left:0mm;top:${n2(y0)}mm;overflow:visible" width="${PAGE_X + PAGE_W}mm" height="${n2(rh)}mm" viewBox="0 0 ${PAGE_X + PAGE_W} ${n2(rh)}" xmlns="http://www.w3.org/2000/svg" font-family="${font}" fill="${ink}">${svg}</svg>`);

    // its figures, small, over its strip: the apartments, 4A-1 and 4A-2 (bold, the figures the ADG tests), built out,
    // the facade; what stands, not apartments, its facade alone
    const m = adgMarks(row.total, row.meeting, row.none);
    const later = row.future ? adgMarks(row.total, row.future.meeting, row.future.none) : undefined;
    const dot = `<span style="color:${small}">&nbsp;· </span>`;
    const facade = `facade with ${h} h or more ${Math.round(row.share * 100)}%`;
    const words = row.stands
      ? [`not apartments: its facades alone, for reference`, esc(facade)]
      : [
        esc(`${fmt(row.total)} ${row.total === 1 ? 'apartment' : 'apartments'}`),
        `${esc(`${h} h${unbroken} or more`)} <b>${esc(pctOf(row.meeting, row.total))}</b> (${fmt(row.meeting)})${mark('4A-1', m.sun)}`,
        `no sun <b>${esc(pctOf(row.none, row.total))}</b> (${fmt(row.none)})${mark('4A-2', m.noSun)}`,
        row.future && later ? `built out ${esc(pctOf(row.future.meeting, row.total))}${mark('4A-1 built out', later.sun)} / ${esc(pctOf(row.future.none, row.total))}${mark('4A-2 built out', later.noSun)}` : 'built out: none drawn round it',
        esc(facade),
      ];
    figures.push(`<div class="abs" data-solar-row="${row.id}" data-ink="${row.ink}"${row.stands ? '' : ` data-total="${row.total}" data-meeting="${row.meeting}" data-none="${row.none}"`}${row.future ? ` data-future-meeting="${row.future.meeting}" data-future-none="${row.future.none}"` : ''} data-share="${row.share.toFixed(4)}" style="left:${G.stripX}mm;top:${n2(y0 + figTop)}mm;font-family:${font};font-size:6.5pt;line-height:1.2;white-space:nowrap;color:${ink}">`
      + words.join(dot) + `</div>`);
  });

  // what it says, under the heading: which paths meet 4A-1 and 4A-2, which do not, and built out; what stands, not
  // apartments, left out of it
  const word = (r: SolarRow) => (r.stands ? 'what stands' : r.name.toLowerCase());
  const list = (rs: SolarRow[]) => { const ws = rs.map(word); return ws.length > 1 ? `${ws.slice(0, -1).join(', ')} and ${ws[ws.length - 1]}` : ws[0] ?? ''; };
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const tested = rows.filter((r) => !r.stands);
  const both = tested.filter((r) => { const mk = adgMarks(r.total, r.meeting, r.none); return mk.sun && mk.noSun; });
  const short1 = tested.filter((r) => !adgMarks(r.total, r.meeting, r.none).sun), short2 = tested.filter((r) => !adgMarks(r.total, r.meeting, r.none).noSun);
  const laterShort = tested.filter((r) => { if (!r.future) return false; const now = adgMarks(r.total, r.meeting, r.none), then = adgMarks(r.total, r.future.meeting, r.future.none); return (now.sun && !then.sun) || (now.noSun && !then.noSun); });
  const pcts = (rs: SolarRow[], f: (r: SolarRow) => number) => rs.map((r) => pctOf(f(r), r.total)).join(', ');
  const every = tested.length > 2 ? 'Every path meets' : tested.length === 2 ? 'Both paths meet' : `${cap(word(tested[0] ?? ({ stands: false, name: 'the path' } as SolarRow)))} meets`;
  const says = !tested.length ? 'No path holds apartments to test.'
    : [
      both.length === tested.length
        ? `${every} ADG 4A-1 and 4A-2: ${h} hours of sun${unbroken} at mid winter for 70% of the apartments or more, none for 15% or fewer.`
        : `${both.length ? `${cap(list(both))} ${both.length === 1 ? 'meets' : 'meet'} ADG 4A-1 and 4A-2. ` : ''}${short1.length ? `${cap(list(short1))} ${short1.length === 1 ? 'falls' : 'fall'} short of 4A-1's 70% with ${h} hours (${pcts(short1, (r) => r.meeting)}). ` : ''}${short2.length ? `${cap(list(short2))} ${short2.length === 1 ? 'has' : 'have'} more than 4A-2's 15% with no sun (${pcts(short2, (r) => r.none)}).` : ''}`.trim(),
      laterShort.length ? `Built out, ${list(laterShort)} would fall short.` : '',
      // (of two paths, the one gives more than the other, not "the most" and "the fewest")
      ((paths) => {
        if (paths.length < 2) return '';
        const by = [...paths].sort((p, q) => q.meeting / q.total - p.meeting / p.total), hi = by[0], lo = by[by.length - 1];
        return pctOf(hi.meeting, hi.total) === pctOf(lo.meeting, lo.total) ? (paths.length === 2 ? `Both paths give ${pctOf(hi.meeting, hi.total)} of their apartments the hours.` : `Every path gives ${pctOf(hi.meeting, hi.total)} of its apartments the hours.`)
          : paths.length === 2 ? `${cap(word(hi))} gives more of its apartments the hours (${pctOf(hi.meeting, hi.total)}) than ${word(lo)} (${pctOf(lo.meeting, lo.total)}).`
          : `${cap(word(hi))} gives the most of its apartments the hours, ${pctOf(hi.meeting, hi.total)}; ${word(lo)} the fewest, ${pctOf(lo.meeting, lo.total)}.`;
      })(tested),
    ].filter(Boolean).join(' ');
  const noteWords = `A row is a path: its buildings ${view.words}, every one at ${scaleWords(axoScale)}, and beside them its facades unfolded, every face laid flat as one walks round it, storey by storey, a cell about 3 m wide and a storey high in the colour of its hours of sun. Every strip at ${scaleWords(scale)}. Indicative, for a solar access study to confirm. Every assumption is on page ${page(last)}.`;

  // the keys over the right page: the hours, how a row reads, what the ADG asks
  const anyDead = rows.some((r) => r.ps.facades.some((f) => f.cells.some((c) => f.blank || r.internal(f, c))));
  const keyRow = (sw: string, words: string) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.4mm"><svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none">${sw}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.3;padding-top:0.3mm">${esc(words)}</span></div>`;
  const title = (t: string) => `<div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">${esc(t)}</div>`;
  // (a little building as the axonometries draw it: a wall in an hour's colour, its roof pale, the dot and the arrow at its foot)
  const bd = sunBands();
  const sample = `<path d="M0.6,1.4L3,2.3L3,3.3L0.6,2.4Z" fill="${bd[6].fill}"/><path d="M3,2.3L5.4,1.4L5.4,2.4L3,3.3Z" fill="${bd[3].fill}"/><path d="M0.6,1.4L3,0.5L5.4,1.4L3,2.3Z" fill="${ROOF}" stroke="${tpl().ink}" stroke-width="0.12"/>`
    + `<path d="M0.6,1.4L3,2.3L5.4,1.4M3,2.3V3.3M0.6,1.4V2.4L3,3.3L5.4,2.4V1.4" fill="none" stroke="${tpl().ink}" stroke-width="0.12"/><circle cx="3" cy="3.3" r="0.32" fill="${tpl().ink}"/>`;
  const band = `<div class="abs" data-solar-band="1" style="left:${PAGE_X + 2}mm;top:9mm;width:${PAGE_W - 14}mm;display:flex;gap:6mm;align-items:flex-start;font-family:${font};color:${ink}">`
    + `<div data-solar-legend="1" style="flex:1;min-width:0">${title(`Hours of sun on the facades, 9 am – 3 pm, 21 June`)}`
    + `<svg data-sun-key="1" width="124mm" height="3.6mm" viewBox="0 0 124 3.6" style="display:block;margin-top:1.6mm" font-family="${font}" fill="${ink}">${sunBandKey(0, 0.2)}</svg>`
    + (anyDead ? keyRow(`<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${NOT_COUNTED}"/>`, 'A blank wall, on a boundary or against another part of the building: no window, not counted') : '')
    + keyRow(sample, `Its buildings ${view.words}, the walls in their hours, the roofs pale: the dot where its strip starts, the arrow the way it runs${rows.some((r) => r.strips.length > 1) ? '; numbered where it has more than one' : ''}`)
    // (drawn as the strips draw it: the ground, a tick down from it at each corner, the face's way centred under it)
    + keyRow(`<g data-face-key="1"><line x1="0.4" y1="0.5" x2="5.6" y2="0.5" stroke="${tpl().ink}" stroke-width="0.3"/><line x1="0.4" y1="0.5" x2="0.4" y2="1.4" stroke="${tpl().ink}" stroke-width="0.18"/><line x1="5.6" y1="0.5" x2="5.6" y2="1.4" stroke="${tpl().ink}" stroke-width="0.18"/><text x="3" y="3.25" text-anchor="middle" font-size="1.9" font-weight="700" fill="${tpl().ink}">N</text></g>`, `Under each face, the way it looks and its share with ${h} h or more; a tick at each corner`)
    + `</div><div data-solar-adg="1" style="flex:0 0 62mm">${title('Apartment Design Guide')}`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.4mm">4A-1: at least 70% of the apartments with ${h} hours or more of direct sun${unbroken} on their windows, 9 am – 3 pm at mid winter (${esc(rule.where)}).</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm">4A-2: at most 15% with no direct sun at all.</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm;display:flex;align-items:center;gap:1mm">${okMark(true)}<span>meets it</span><span style="width:2mm"></span>${okMark(false)}<span>falls short</span></div>`
    + `<div style="font-size:6pt;line-height:1.35;margin-top:1.4mm;color:${small}">${esc(`Over each strip its figures: its apartments; those with ${h} hours or more and those with none, their share and, in brackets, their count; the same built out; the share of its facade with the hours. ${sunNote(b, s)} Built out: the neighbours as feasible footprints on their lots, each path's by its own rule. The facade: its walls with windows, by area.`)}</div>`
    + `</div></div>`;
  const heading = `<div class="abs" data-solar-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:${small};font-family:${font}">${esc(noteWords)}</div>`
    + `<div class="abs" data-solar-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${inks().accent};font-family:${font}">${esc(says)}</div>`;

  return { id: `${page(n)}_solar_analysis`, title: 'Solar analysis', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: heading + band + left.join('') + figures.join(''), full: true, accent: inks().accent, sources: '' };
}
