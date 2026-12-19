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
// starts and the way it runs, each building's number where there are several; every axonometry at one scale, half the
// strips' or smaller. Each row is a name over its axonometry, the storeys and the page under the name on lines of
// their own, and beside them its strips from one left edge. Every strip is drawn at one scale for the page, the
// largest at which every strip of every row stands whole on its line (a row of several buildings may take a second
// line) and the rows fit the height (solarLayout): in a column a page, the first half of the rows on the left page,
// the rest on the right, nothing across the fold, where that holds the strips whole at a scale as large as across the
// spread; else across the spread. Where no scale keeps every strip whole, the largest at which the rows fit, a strip
// longer than its line wrapped onto the next at a fold rather than shrunk. The rows stand on one steady pitch down the
// page, level from page to page, so the paths compare.

import { FRAME, WIDE, frameOn, onLayout } from './slideFrame.js';
import { esc } from './chrome.js';
import { terse } from './terse.js';
import { tpl } from './template.js';
import { ELEV_DEG, kfLine } from './axonometric.js';
import { standingOrder, wallOrder, wrapCut, clipOf, viewOfCamera, clipFailures, refusedShapes, type Region, type BB } from './occlusion.js';
import { auditSink, type AxoRecord, type AuditItem, type SolarCapture } from './audit.js';
import { INK } from './atlasKit.js';
import type { Slide } from './slides.js';
import { storeyLevels, existingSummary, type XY, type FeasibilityResult } from '../lib/feasibility.js';
import type { FacadeFace } from '../lib/solarAccess.js';
import { unfold, bandOf, sunBands, sunBandKey, compass, type Placed } from './facadeElevation.js';
import { sunHatched, cellParting, sunHatches, sunOverlay, sunBandIndex, sunGridInk, hatchField, sunHatchKey, SUN_HATCH_KEY_W, SUN_HATCH_KEY_H, SUN_GRID_MM, SUN_JOINT_MM, SUN_LINE, type HatchBox } from './sunHatch.js';
import {
  comparedPaths, pathDash, PAGE_X, PAGE_W, TEST_NAME, scaleWords, studyFor, sunRule, sunNote, subtitleOf, inks, SAYS_INK, okMark, hasHomes, pctOf, fmt, m1, siteLineInk, tied,
  type FeasibilityBundle, type FeasibilityStudy, type Path, type PathSun, type Scenario,
} from './feasibilitySheet.js';

/** A drawn path in the deck's order, with the page its spread takes and, where it was tested, its sun (deckOrder's entries). */
export type SolarEntry = { p: Path; page: number; test?: { p: Path; ps: PathSun } };

/**
 * What stands, in the grey the shadow page draws what is on the site in: its swatch and the rule over its name. Left
 * grey in Kingfisher's line look too, where the drawing has no black (sunHatch.ts SUN_LINE): the shadow compliance,
 * the sun eye views and this page key what stands alike. The line look does have an ink for what stands, the firm
 * blue line its page of existing buildings outlines it in (axonometric.ts KF_FIRM); the swatch does not take it.
 */
const STANDS_INK = '#9e9e9e';
/** The page's greys: its second lines (a row's storeys and its page), its notes, and the heads over its columns. */
const GREY = { second: '#6f6f6f', note: '#8a8a8a', head: '#878787' };
/**
 * The inks a row's drawings are ruled and lettered in, the hours of sun apart: `frame`, each wall's outline in a strip,
 * each step's, and the edges of an axonometry's walls and roofs; `ink`, a strip's ground and the ticks at its corners,
 * the dot and arrow where it starts, a number's ring and the north point, and the drawing's letters with them (the
 * way a wall looks, a number, the north point's N; and a cell's hours where they are written in the line look's
 * hatches, which the looks that colour the cells write in the band's own ink); `small`, the letters
 * under those (a wall's share, a courtyard's word); `more`, the mark of a strip that goes on; `head`, the view and
 * the scales over the columns. The page's black and its greys; in Kingfisher's line look inks of its own, no black
 * and no grey among them, its frames `wide` times as wide (sunHatch.ts SUN_LINE).
 */
const drawingInks = (): typeof SUN_LINE => (kfLine() ? SUN_LINE : { frame: tpl().ink, wide: 1, ink: tpl().ink, small: GREY.second, more: GREY.note, head: GREY.head });
/** A frame's width, millimetres, as an attribute writes it: `mm` in the page's black, `wide` times it in a look's own ink. */
const frameMm = (mm: number, wide: number) => String(Math.round(mm * wide * 1000) / 1000);
/**
 * A cell no apartment looks out of: a blank wall on a boundary, or a wall against another part of the scheme. A pale
 * grey; in Heron, whose hours are a ramp of greys up to a pale one (facadeElevation.ts HERON_GREY), the paper's white,
 * inside the face's frame, as Kingfisher's line look leaves it.
 */
const notCounted = () => (tpl().id === 'heron' ? '#ffffff' : '#d9d9d6');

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
  id: Scenario['id']; key: string; name: string; page: number; ink: string; stands: boolean; /** Its hatch's angle and its line's dashes, as the shadow page draws the path (pathLook). */ angle: number; dash: number[]; /** Its swatch its colour, flat, where the style draws its paths so (pathLook's fill); its rule and its lines stay its ink, the darker tone of it. */ fill?: string;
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
      angle: look.get(id)?.angle ?? 45, dash: look.get(id)?.dash ?? [1.7, 0.9], ...(look.get(id)?.fill ? { fill: look.get(id)!.fill } : {}),
      ps, total: ap?.total ?? 0, meeting: ap?.meeting ?? 0, none: ap?.none ?? 0, ...(ap?.future ? { future: { meeting: ap.future.meeting, none: ap.future.none } } : {}),
      share: facadeShare(ps.y, ps.facades, h, internal), strips, internal, footprints, buildings };
  });
}

/** Whether the deck has a solar analysis to draw: a tested path with apartments. */
export const hasSolarAnalysis = (entries: SolarEntry[]) => entries.some((e) => e.test && hasHomes(e.test.ps));

// ---- the page's measure -------------------------------------------------------------------

/**
 * The spread's rows, millimetres. The rows stand in a column a page, the left page's rows and then the right's, each
 * page's from its margin to its margin and nothing over the fold, where every strip stands whole in them; across the
 * spread in one column where only that keeps them whole at a larger scale (`solarLayout`). In a column, each row's
 * name over its axonometry, and its strips from one left edge after them to the column's right margin, its figures
 * over them.
 */
const G = {
  rowsTop: 71, rowsFoot: 291,
  /** Under the heading, what the page says and its note, from and to: over the columns' heads. */
  saysTop: 39, saysFoot: 59.4,
  /** A page's margins, its text and its drawings this far in from its edge and from the fold. */
  margin: 12,
  /** Over an axonometry its path's name, storeys and page: this much room (the name on two lines at most), the axonometry this far under it. */
  nameH: 12.6, axoGap: 1.2,
  /** Between the axonometries' column and the strips: a strip's number, where a row has several. */
  numGap: 2.5,
  /** Over a strip, its figures: the line's top this far over the strip's top. */
  fig: 4.4,
  /** Under a line of strips: its ground, the folds' ticks, the way each face looks and its share with the hours. */
  label: 6.2, lineGap: 3.2,
  /** Between rows, at the least. */
  rowGap: 5,
  /** Between two buildings' strips on a line: room for the second's number. */
  stripGap: 6,
  /** The old footprint key's height, where keyNumbers keeps a number within unless told otherwise. */
  keyH: 16.5,
};
/** The two pages' columns and the spread's (read when asked: this module and the deck's import each other, so the deck's measure is not there yet when this one loads). */
// (the frame's: the halves of the whole sheet and the whole of it, margin to margin, as the booklet's (Sami 2026-12-15,
// "same as on booklet"), a gap each side of the middle where the booklet folds; its rows from under the band of words)
const pageColumns = () => (frameOn() ? [{ x: FRAME.left, right: 210 - FRAME.gap }, { x: 210 + FRAME.gap, right: FRAME.right }] : [{ x: G.margin, right: PAGE_X - G.margin }, { x: PAGE_X + G.margin, right: PAGE_X + PAGE_W - G.margin }]);
const spreadColumn = () => (frameOn() ? { x: FRAME.left, right: FRAME.right } : { x: G.margin, right: PAGE_X + PAGE_W - G.margin });
// (in the frame the rows start under the lead, as the shadow page's plans do, their heads over WIDE.top, and end
// over the keys at the page's foot)
const SOLAR_KEY_ROOM = 21;
onLayout((frame) => { G.rowsTop = frame ? WIDE.top + 12.2 : 71; G.rowsFoot = frame ? FRAME.base - SOLAR_KEY_ROOM : 291; });
/** A strip's number before it: its circle's radius and how far its middle stands before the strip, within G.numGap. */
const NUM = { r: 1, at: 1.35 };
/** The scales a page may take, the largest first: one for every strip on it. */
const SCALES = [500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000];
/** The scales the axonometries may take, the largest first: one for every axonometry on the page, at half the strips' scale or smaller. */
const AXO_SCALES = [1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000];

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

/** Whether every strip of a row stands whole on a line: no building broken at a fold, though several may take a line each. */
const wholeOn = (lines: Line[]) => lines.every((l) => l.segs.every((g) => g.from < 1e-6 && g.to > g.strip.lengthM - 1e-6));

/**
 * A row's height, its top the top of its figures and of its name. Under the figures its first line of strips, its
 * ground `ground` under the row's top, the faces' words under it and each line after; under the name its
 * axonometry, `upMm` high. Whichever reaches lower is the row's foot.
 */
export function rowLayout(lines: Line[], k: number, upMm = 0): { ground: number; height: number } {
  const ground = G.fig + (lines[0]?.topM ?? 0) * k;
  const strips = ground + G.label + lines.slice(1).reduce((t, l) => t + G.lineGap + l.topM * k + G.label, 0);
  return { ground, height: Math.max(strips, G.nameH + (upMm ? G.axoGap + upMm : 0)) };
}

/** A column of rows on the page: its left (the names and the axonometries), where its strips start, its right margin, and its rows. */
export interface SolarColumn { x: number; stripX: number; right: number; rows: number[] }
/** How the page sets its rows: in a column a page or one across the spread; the strips' scale and the axonometries'; each row's lines, ground, height and top. */
export interface SolarLayout {
  kind: 'pages' | 'spread'; scale: number; k: number; axoScale: number; kA: number; axoW: number;
  cols: SolarColumn[]; lines: Line[][]; grounds: number[]; heights: number[]; tops: number[];
}

/**
 * How the page sets its rows (Z. 2026-12, of it as it was before: "the layout looks very messy"). Two ways: in a
 * column a page, the first half of the rows on the left page and the rest on the right, each page's strips from one
 * left edge to its margin, nothing over the fold; or in one column across the spread. Each tried at every scale of
 * SCALES for the strips and of AXO_SCALES for the axonometries (half the strips' or smaller: they are the key to the
 * strips, little beside them), the axonometries' column as wide as they are at it (`frameW`, metres) and the strips
 * after it. The page takes the largest scale for the strips at which every strip stands whole on its line (a row of
 * several buildings may take a line each) and the rows fit the height; a column a page where that is as large as
 * across the spread, so both pages carry the rows; then the largest axonometries. Where no scale keeps every strip
 * whole, the largest at which they fit, across the spread, a strip longer than its line wrapped onto the next at a
 * fold rather than shrunk. The rows stand at a steady pitch, the page's height shared between the most rows a column
 * holds, a row at the top of its share, the two pages' rows level; where a row is too tall for that, each column's
 * rows evenly apart.
 */
export function solarLayout(rows: { strips: SolarStrip[]; axoUpM?: number }[], frameW = 0, axoScales: number[] = AXO_SCALES): SolarLayout {
  const room = G.rowsFoot - G.rowsTop, half = Math.ceil(rows.length / 2), all = rows.map((_, i) => i);
  const ways: { kind: SolarLayout['kind']; cols: { x: number; right: number; rows: number[] }[] }[] = [
    ...(rows.length > 1 ? [{ kind: 'pages' as const, cols: pageColumns().map((c, ci) => ({ ...c, rows: all.filter((i) => (ci ? i >= half : i < half)) })) }] : []),
    { kind: 'spread', cols: [{ ...spreadColumn(), rows: all }] },
  ];
  type Try = { kind: SolarLayout['kind']; cols: SolarColumn[]; scale: number; axoScale: number; k: number; kA: number; axoW: number; lines: Line[][]; lay: { ground: number; height: number }[]; fits: boolean; whole: boolean };
  const tries: Try[] = [];
  for (const way of ways) for (const scale of SCALES) {
    const axos = frameW ? axoScales.filter((a) => a >= 2 * scale - 1e-9) : [0];
    for (const axoScale of axos.length ? axos : [axoScales[axoScales.length - 1]]) {
      const k = 1000 / scale, kA = axoScale ? 1000 / axoScale : 0, axoW = frameW * kA;
      const cols = way.cols.map((c) => ({ ...c, stripX: c.x + axoW + G.numGap }));
      const w = cols[0].right - cols[0].stripX;
      if (w < 30) continue;
      const lines = rows.map((r) => stripLines(r.strips, k, w)), lay = rows.map((r, i) => rowLayout(lines[i], k, (r.axoUpM ?? 0) * kA));
      const fits = cols.every((c) => c.rows.reduce((t, i) => t + lay[i].height, 0) + Math.max(0, c.rows.length - 1) * G.rowGap <= room + 1e-6);
      tries.push({ kind: way.kind, cols, scale, axoScale, k, kA, axoW, lines, lay, fits, whole: lines.every(wholeOn) });
    }
  }
  // (the first of: every strip whole and the rows fitting, a column a page before one across the spread; then the
  // rows fitting, wrapped, across the spread; then, where nothing fits, the smallest)
  const order = (t: Try) => (t.fits && t.whole ? 0 : t.fits ? 1 : 2);
  const pick = [...tries].sort((p, q) => order(p) - order(q) || (order(p) < 2 ? p.scale - q.scale : q.scale - p.scale)
    || (order(p) === 0 ? Number(p.kind !== 'pages') - Number(q.kind !== 'pages') : Number(p.kind !== 'spread') - Number(q.kind !== 'spread'))
    || (order(p) < 2 ? p.axoScale - q.axoScale : q.axoScale - p.axoScale))[0];
  // the rows at a steady pitch, the page's height shared between the most rows a column holds, both pages' level;
  // where a row would run into the next's, each column's rows evenly apart in its height
  const heights = pick.lay.map((l) => l.height), tops: number[] = new Array(rows.length).fill(G.rowsTop);
  const pitch = room / Math.max(1, ...pick.cols.map((c) => c.rows.length));
  const steady = pick.cols.every((c) => c.rows.every((ri, j) => G.rowsTop + j * pitch + heights[ri] <= (j < c.rows.length - 1 ? G.rowsTop + (j + 1) * pitch - G.rowGap : G.rowsFoot) + 1e-6));
  for (const c of pick.cols) {
    const used = c.rows.reduce((t, i) => t + heights[i], 0), gap = c.rows.length > 1 ? G.rowGap + Math.max(0, room - used - (c.rows.length - 1) * G.rowGap) / (c.rows.length - 1) : 0;
    c.rows.forEach((ri, j) => { tops[ri] = steady ? G.rowsTop + j * pitch : j ? tops[c.rows[j - 1]] + heights[c.rows[j - 1]] + gap : G.rowsTop; });
  }
  return { kind: pick.kind, scale: pick.scale, k: pick.k, axoScale: pick.axoScale, kA: pick.kA, axoW: pick.axoW, cols: pick.cols, lines: pick.lines, grounds: pick.lay.map((l) => l.ground), heights, tops };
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
function axoSvg(row: SolarRow, v: AxoView, kA: number, at: { x: number; y: number }, site: XY[], bounds: { x0: number; x1: number; y0: number; y1: number }, h = 2, top = 0): string {
  const y = row.ps.y;
  // (Kingfisher's line look: each wall cell in the hatch of its hours, sunHatch.ts; a blank wall and the roofs white)
  const hatched = sunHatched(), scale = hatched ? sunHatches(h) : [], over = hatched ? [] : sunOverlay(h), origin = { x: 0, y: top }, D = drawingInks();
  let fieldN = 0;
  const P = (q: XY, z: number): [number, number] => { const [px, py] = axoPoint(v, q, z); return [at.x + px * kA, at.y + py * kA]; };
  const d = (pts: [number, number][]) => `M${pts.map((q) => `${n2(q[0])},${n2(q[1])}`).join('L')}Z`;
  const depth = (q: XY) => q.x * v.d.x + q.y * v.d.y;
  const zOf = (f: FacadeFace) => storeyLevels(y, y.tiers[f.tier]);
  const faceAt = new Map(row.ps.facades.map((f) => [`${f.tier}/${f.ring}/${f.edge}`, f]));
  const out: string[] = [];
  out.push(`<path data-axo-site="1" d="${d(site.map((q) => P(q, 0)))}" fill="none" stroke="${siteLineInk()}" stroke-width="0.22" stroke-dasharray="1.2 0.4 0.3 0.4" stroke-linejoin="round"/>`);
  // where each strip starts, at its wall's foot, a little out from it on the ground: a dot, and an arrow the way it
  // runs; on the ground, under what stands, which covers it where it stands before it
  const starts = row.strips.map((st) => {
    const f0 = st.placed.find((p) => p.base)!.face, off = 0.9 / kA, run = Math.min(f0.lengthM * 0.7, 3.6 / kA);
    const g = (m: number): XY => ({ x: st.start.x + st.dir.x * m + f0.normal.x * off, y: st.start.y + st.dir.y * m + f0.normal.y * off });
    const [sx, sy] = P(g(0), 0), [tx, ty] = P(g(run), 0), L = Math.hypot(tx - sx, ty - sy) || 1, ux = (tx - sx) / L, uy = (ty - sy) / L;
    return { sx, sy, tx, ty, ux, uy };
  });
  starts.forEach(({ sx, sy, tx, ty, ux, uy }, i) => {
    const head = `M${n2(tx)},${n2(ty)}L${n2(tx - ux * 0.8 - uy * 0.42)},${n2(ty - uy * 0.8 + ux * 0.42)}L${n2(tx - ux * 0.8 + uy * 0.42)},${n2(ty - uy * 0.8 - ux * 0.42)}Z`;
    out.push(`<g data-strip-start="${i + 1}"><line x1="${n2(sx)}" y1="${n2(sy)}" x2="${n2(tx - ux * 0.7)}" y2="${n2(ty - uy * 0.7)}" stroke="${D.ink}" stroke-width="0.22"/><path d="${head}" fill="${D.ink}"/><circle cx="${n2(sx)}" cy="${n2(sy)}" r="0.42" fill="${D.ink}"/></g>`);
  });
  // what stands: each tier of each building a solid from its floor to its roof, in the one order of what stands
  // (solarStanding): each after what stands behind it, its walls turned to the eye in the order they stand, its roof
  // over them. By the depth of each building's middle, a tier of one was painted over a nearer tier of another.
  const tiers = row.buildings.flatMap((b) => b.tiers).map((ti) => ({ ti, t: tierOf(y, ti) })).filter(({ t }) => t.plate.length && t.z1 > t.z0);
  const cap: SolarCapture = { id: `solar-${row.key}`, v: { az: v.az, d: v.d, r: v.r, sinE: v.sinE, cosE: v.cosE }, kA, at, box: { x: bounds.x0, y: bounds.y0, w: bounds.x1 - bounds.x0, h: bounds.y1 - bounds.y0 }, tiers: tiers.map(({ t }) => ({ rings: t.plate, z0: t.z0, z1: t.z1 })) };
  const st = solarStanding(cap, tpl().id);
  const page = (rg: Region): Region => rg.map((pg) => pg.map((ring) => ring.map(([x, yy]): [number, number] => [at.x + x * kA, at.y + yy * kA])));
  let cutN = 0;
  // (each tier as painted, for the sink: its walls and roof as emitted, and its cut as emitted)
  const painted: { svg: string; clip?: string }[] = [];
  for (const i of st.order) {
    const { ti, t } = tiers[i];
    const walls = st.walls[i].map(([ri, ei]) => {
      const rg = t.plate[ri], p = rg[ei], q = rg[(ei + 1) % rg.length];
      const quad = [P(p, t.z0), P(q, t.z0), P(q, t.z1), P(p, t.z1)];
      const f = faceAt.get(`${ti}/${ri}/${ei}`);
      let cells = '';
      if (f) {
        const z = zOf(f);
        const at2 = (t: number): XY => ({ x: f.a.x + (f.b.x - f.a.x) * t, y: f.a.y + (f.b.y - f.a.y) * t });
        const cellQuad = (t0: number, t1: number, storey: number) => [P(at2(t0), z.bottom(storey)), P(at2(t1), z.bottom(storey)), P(at2(t1), z.top(storey)), P(at2(t0), z.top(storey))];
        cells = f.cells.map((c) => {
          const dead = f.blank || row.internal(f, c);
          if (hatched) return `<path data-axo-h="${dead ? 'blank' : c.hours}" d="${d(cellQuad(c.t0, c.t1, c.storey))}" fill="none"${dead ? '' : ` stroke="${sunGridInk(scale[sunBandIndex(c.hours)])}" stroke-width="${SUN_GRID_MM.axo}"`}/>`;
          return `<path data-axo-h="${dead ? 'blank' : c.hours}" d="${d(cellQuad(c.t0, c.t1, c.storey))}" fill="${dead ? notCounted() : bandOf(c.hours).fill}" stroke="${(!dead && cellParting(bandOf(c.hours).fill)) || '#ffffff'}" stroke-width="0.04"/>`;
        }).join('');
        // (Heron's hatches over its greys, a band's cells side by side on a storey one field, as Kingfisher's below)
        if (over.length) {
          const fields: [number, number][][][] = over.map(() => []);
          for (const run of cellRuns(f.cells.filter((c) => !(f.blank || row.internal(f, c))).map((c) => ({ row: c.storey, from: c.t0, to: c.t1, band: sunBandIndex(c.hours) })))) fields[run.band].push(cellQuad(run.from, run.to, run.row));
          cells += fields.map((quads, bi) => (quads.length ? hatchField(over, bi, quads.map(d).join(''), boxOfPts(quads.flat()), `solar-over-${row.key}-a${fieldN++}`, origin) : '')).join('');
        }
        // (its hatches over its cells' fine lines: a band's cells side by side on a storey one field, cut to the wall)
        if (hatched) {
          const fields: [number, number][][][] = scale.map(() => []);
          for (const run of cellRuns(f.cells.filter((c) => !(f.blank || row.internal(f, c))).map((c) => ({ row: c.storey, from: c.t0, to: c.t1, band: sunBandIndex(c.hours) })))) fields[run.band].push(cellQuad(run.from, run.to, run.row));
          cells += fields.map((quads, bi) => (quads.length ? hatchField(scale, bi, quads.map(d).join(''), boxOfPts(quads.flat()), `solar-hatch-${row.key}-a${fieldN++}`, origin) : '')).join('');
        }
      }
      // (a wall too short for the sun study to read, under a metre: plain, in the grey that does not count)
      return `<g data-axo-wall="${ti}/${ri}/${ei}"><path d="${d(quad)}" fill="${hatched ? '#ffffff' : notCounted()}"/>${cells}<path d="${d(quad)}" fill="none" stroke="${D.frame}" stroke-width="${frameMm(0.1, D.wide)}" stroke-linejoin="round"/></g>`;
    }).join('');
    const svg = walls + `<path data-axo-roof="${ti}" d="${t.plate.map((rg) => d(rg.map((q) => P(q, t.z1)))).join('')}" fill="${hatched ? '#ffffff' : ROOF}" fill-rule="evenodd" stroke="${D.frame}" stroke-width="${frameMm(0.1, D.wide)}" stroke-linejoin="round"/>`;
    const h = st.hide[i], bx = st.cutBoxes[i], made: { d?: string } = {};
    out.push(wrapCut(svg, h && page(h), bx && { x0: at.x + bx.x0 * kA, y0: at.y + bx.y0 * kA, x1: at.x + bx.x1 * kA, y1: at.y + bx.y1 * kA }, `solar-cut-${row.key}-${cutN}`, made));
    painted.push({ svg, ...(made.d ? { clip: made.d } : {}) });
    if (made.d) cutN++;
  }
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
      out.push(`<g data-axo-number="${si + 1}" data-on="${roofs ? (onRoof[si] ? 'roof' : 'court') : 'beside'}"><circle cx="${n2(m.x)}" cy="${n2(m.y)}" r="${R}" fill="#ffffff" stroke="${D.ink}" stroke-width="0.18"/><text x="${n2(m.x)}" y="${n2(m.y + 0.58)}" text-anchor="middle" font-size="1.65" font-weight="700">${si + 1}</text></g>`);
    });
  }
  const drawn = `<g data-solar-axo="${row.key}" data-axo-scale="${n2(1000 / kA)}" data-axo-view="${v.az}">${out.join('')}</g>`;
  // (for a check's sink, where one is open (render/audit.ts): what stands in it, as it is painted. Each tier's walls
  // and roof the string emitted, in the drawing's units (axoPoint's metres) through the inverse of the page's placing
  // of them; its cut as emitted, taken back to those units. Built afresh from its solids beside the painting, the
  // record had no cells and no white lines between them: a check of where the cuts run read a copy, not the drawing)
  const sink = auditSink();
  if (sink) {
    const back = `matrix(${1 / kA} 0 0 ${1 / kA} ${-at.x / kA} ${-at.y / kA})`;
    const units = (dd: string) => dd.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_m, x: string, yy: string) => `${((Number(x) - at.x) / kA).toFixed(4)},${((Number(yy) - at.y) / kA).toFixed(4)}`);
    const items = st.rec.items.map((it, n): AuditItem => {
      const { clip: _ordered, ...rest } = it, p = painted[n];
      return { ...rest, drawn: `<g transform="${back}">${p.svg}</g>`, ...(p.clip ? { clip: units(p.clip) } : {}) } as AuditItem;
    });
    sink.drawings.push({ ...st.rec, items, n: sink.drawings.length, bytes: drawn.length });
    sink.solar?.push(cap);
  }
  return drawn;
}

/**
 * The order a sun axonometry paints what stands in (occlusion.ts): each tier a solid from its floor to its roof (`cap`,
 * render/audit.ts), each after what stands behind it on the page, the farther first where nothing decides; one painted
 * before something that stands before it (two that hold each other) cut there (`hide`, in the box `cutBoxes`). And each
 * tier's walls turned to the eye, [ring, edge], in the order painted (wallOrder), its roof after them. In the drawing's
 * units (axoPoint: metres, `at` + kA of them on the page). With the check's record of it, its cuts in the same units.
 */
export function solarStanding(cap: SolarCapture, theme: string): { order: number[]; hide: (Region | null)[]; cutBoxes: (BB | null)[]; walls: [number, number][][]; rec: AxoRecord } {
  const { v, kA, at, box } = cap, away = { x: -v.d.x, y: -v.d.y }, view = viewOfCamera(away, v.r, v.sinE, v.cosE), failed0 = clipFailures(), refused0 = refusedShapes();
  // (an outline 0.1 mm wide on the page, the page's black; a cut is grown by its half width. Kingfisher's line look
  // draws the outline a quarter wider, sunHatch.ts SUN_LINE.wide, and a cut there is grown by this still, 0.0125 mm
  // short of that line's half width: the capture this is replayed from carries no width)
  const pen = 0.05 / kA, key = (rings: XY[][]) => { const c = centreOf(rings.flat()); return c.x * away.x + c.y * away.y; };
  const ord = standingOrder(cap.tiers.map((t) => ({ key: key(t.rings), blocks: [{ rings: t.rings, z0: t.z0, z1: t.z1 }], pen })), view);
  const walls = cap.tiers.map((t) => {
    const ws: { ri: number; ei: number; p: XY; q: XY }[] = [];
    t.rings.forEach((rg, ri) => rg.forEach((p, ei) => {
      const q = rg[(ei + 1) % rg.length], L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-6) return;
      // (the way the wall looks: away from the plate, whichever way its ring runs)
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L;
      const out1 = inRings({ x: mid.x + nx * 0.05, y: mid.y + ny * 0.05 }, t.rings) ? -1 : 1;
      if ((nx * v.d.x + ny * v.d.y) * out1 > 1e-6) ws.push({ ri, ei, p, q });
    }));
    return wallOrder(ws, view).map((i): [number, number] => [ws[i].ri, ws[i].ei]);
  });
  const cutBoxes = ord.boxes.map((b) => b && { x0: b.x0 - pen - 0.6, y0: b.y0 - pen - 0.6, x1: b.x1 + pen + 0.6, y1: b.y1 + pen + 0.6 });
  // (each tier drawn again from its solids alone, in the drawing's units, for a check of where its cuts run in a
  // replay from the capture (test/overlap-decks.mts), which has no cells: its walls turned to the eye, in their order,
  // each filled and outlined 0.1 mm wide, and its roof over them. The page records each tier as it paints it instead,
  // axoSvg)
  const u = (q: XY, z: number) => { const [x, y] = axoPoint(cap.v as AxoView, q, z); return `${x.toFixed(4)},${y.toFixed(4)}`; };
  const line = ` stroke="currentColor" stroke-width="${(0.1 / kA).toFixed(4)}" stroke-linejoin="round"`;
  const drawnOf = (i: number) => {
    const t = cap.tiers[i];
    return walls[i].map(([ri, ei]) => {
      const rg = t.rings[ri], p = rg[ei], q = rg[(ei + 1) % rg.length], dq = `M${[u(p, t.z0), u(q, t.z0), u(q, t.z1), u(p, t.z1)].join('L')}Z`;
      return `<path d="${dq}" fill="${notCounted()}"/><path d="${dq}" fill="none"${line}/>`;
    }).join('') + `<path d="${t.rings.map((rg) => `M${rg.map((q) => u(q, t.z1)).join('L')}Z`).join('')}" fill="${ROOF}" fill-rule="evenodd"${line}/>`;
  };
  const items: AuditItem[] = ord.order.map((i, n) => {
    const t = cap.tiers[i], h = ord.hide[i], c = h && cutBoxes[i] ? clipOf(h, cutBoxes[i]!, (x) => x.toFixed(4)) : null;
    return { order: n, kind: 'prisms', built: true, nb: -1, key: key(t.rings), prisms: [{ rings: t.rings, z0: t.z0, z1: t.z1, faces: walls[i] }], ...(c ? { clip: c.d } : {}), drawn: drawnOf(i) };
  });
  const rec: AxoRecord = {
    id: cap.id, n: 0, box, k: kA, tx: at.x, ty: at.y, d: away, r: v.r, sinE: v.sinE, cosE: v.cosE,
    frame: { x0: (box.x - at.x) / kA, y0: (box.y - at.y) / kA, x1: (box.x + box.w - at.x) / kA, y1: (box.y + box.h - at.y) / kA },
    camera: { azimuthDeg: v.az, elevationDeg: ELEV_DEG }, fitGiven: true, theme, items, plant: [], stats: { ...ord.stats, clipFailures: clipFailures() - failed0, refused: refusedShapes() - refused0 }, bytes: 0,
  };
  return { order: ord.order, hide: ord.hide, cutBoxes, walls, rec };
}

/** A small north point for the axonometries: an arrow on their ground, pointing north as the view turns it, and its letter past its tip. */
function axoNorth(v: AxoView): string {
  const [nx, ny] = axoPoint(v, { x: 0, y: 1 }, 0), L = Math.hypot(nx, ny) || 1, ux = nx / L, uy = ny / L;
  const c = [3, 1.2], len = 2.6, b = [c[0] - (ux * len) / 2, c[1] - (uy * len) / 2], t = [c[0] + (ux * len) / 2, c[1] + (uy * len) / 2];
  const head = `M${n2(t[0])},${n2(t[1])}L${n2(t[0] - ux * 1.1 - uy * 0.5)},${n2(t[1] - uy * 1.1 + ux * 0.5)}L${n2(t[0] - ux * 1.1 + uy * 0.5)},${n2(t[1] - uy * 1.1 - ux * 0.5)}Z`, D = drawingInks();
  return `<svg data-axo-north="1" width="7.4mm" height="3.2mm" viewBox="0 0 7.4 3.2" style="display:block;flex:none;overflow:visible" fill="${D.ink}" font-family="${tpl().font}">`
    + `<line x1="${n2(b[0])}" y1="${n2(b[1])}" x2="${n2(t[0] - ux * 0.9)}" y2="${n2(t[1] - uy * 0.9)}" stroke="${D.ink}" stroke-width="0.25"/><path d="${head}"/>`
    + `<text x="${n2(t[0] + ux * 1.3 + 0.3)}" y="${n2(Math.min(3.15, t[1] + uy * 1.3 + 0.75))}" text-anchor="middle" font-size="2.1" font-weight="700">N</text></svg>`;
}

// ---- drawing ------------------------------------------------------------------------------

const n2 = (v: number) => v.toFixed(2);
const n3 = (v: number) => v.toFixed(3);
const hoursText = (h: number) => (h % 1 ? h.toFixed(2).replace(/0$/, '') : h.toFixed(0));

/**
 * A row's strips, from `stripX` on: each line's cells, outlines, ground, folds, and under each face the way it looks
 * and its share with `h` hours or more. The first line's ground stands `first` under the row's top.
 */
function stripsSvg(row: SolarRow, lines: Line[], k: number, clip: string, first: number, h: number, stripX: number, top = 0): string {
  const out: string[] = [];
  // (Kingfisher's line look: each cell in the hatch of its hours, sunHatch.ts; a blank wall white)
  const hatched = sunHatched(), scale = hatched ? sunHatches(h) : [], over = hatched ? [] : sunOverlay(h), origin = { x: 0, y: top }, D = drawingInks();
  let fieldN = 0;
  // (each face at its tier's levels: what stands at its measured height, storeyLevels)
  const zOf = (f: FacadeFace) => storeyLevels(row.ps.y, row.ps.y.tiers[f.tier]);
  // each cell's hours written in it at 1:500 and larger, where a cell has room for them, and on none at a smaller
  // scale: a few cells of the page numbered and the rest not read as though those few mattered more
  const numbered = k >= 2 - 1e-9;
  const many = row.strips.length > 1;
  const shares = new Map(row.strips.map((st) => [st, faceShares(row.ps.y, st, h, row.internal)]));
  let ground = first;
  lines.forEach((line, li) => {
    if (li) ground += G.label + G.lineGap + line.topM * k;
    const top = ground - line.topM * k;
    line.segs.forEach((seg, gi) => {
      const X = (m: number) => stripX + seg.x + (m - seg.from) * k, Z = (m: number) => ground - m * k;
      const id = `${clip}-${li}-${gi}`, x0 = X(seg.from), x1 = X(seg.to);
      out.push(`<clipPath id="${id}"><rect x="${n2(x0 - 0.2)}" y="${n2(top - 1)}" width="${n2(x1 - x0 + 0.4)}" height="${n2(ground - top + G.label + 1)}"/></clipPath><g clip-path="url(#${id})">`);
      // the lowest tier's cells first, so a face stepped back stands over them
      for (const p of [...seg.strip.placed].sort((a, b) => Number(!a.base) - Number(!b.base))) {
        // (a face that only meets the piece at a fold is the next line's, or was the last's)
        if (p.x1 <= seg.from + 1e-6 || p.x0 >= seg.to - 1e-6) continue;
        const f = p.face, wM = p.x1 - p.x0, z = zOf(f);
        if (hatched) {
          // its wall white, a fine line between its cells; over them its hatches, a band's cells side by side on a
          // storey one field; and a cell's hours, where they are written, in a gap of the hatch as a dimension's
          // figure stands in a gap of its line (no white drawn round the letters)
          const live: { row: number; from: number; to: number; band: number }[] = [], grid: string[] = [], figures: string[] = [], gaps: string[][] = scale.map(() => []);
          out.push(`<rect data-face-ground="1" x="${n2(X(p.x0))}" y="${n2(Z(z.top(f.to)))}" width="${n2(X(p.x1) - X(p.x0))}" height="${n2(Z(z.bottom(f.from)) - Z(z.top(f.to)))}" fill="#ffffff"/>`);
          for (const c of f.cells) {
            const cx0 = X(p.x0 + c.t0 * wM), cx1 = X(p.x0 + c.t1 * wM), cy0 = Z(z.top(c.storey)), cy1 = Z(z.bottom(c.storey));
            const dead = f.blank || row.internal(f, c), band = sunBandIndex(c.hours);
            grid.push(`<rect data-h="${dead ? 'blank' : c.hours}" x="${n2(cx0)}" y="${n2(cy0)}" width="${n2(cx1 - cx0)}" height="${n2(cy1 - cy0)}" fill="none"${dead ? '' : ` stroke="${sunGridInk(scale[band])}" stroke-width="${Math.min(SUN_GRID_MM.strip, (cx1 - cx0) * 0.05).toFixed(3)}"`}/>`);
            if (dead) continue;
            live.push({ row: c.storey, from: c.t0, to: c.t1, band });
            if (numbered && cx1 - cx0 >= 3.8) {
              // (the gap as wide as the figure and a little over, within its cell)
              const words = hoursText(c.hours), w = Math.min(words.length * 0.95 + 0.7, cx1 - cx0 - 0.3), mx = (cx0 + cx1) / 2, my = (cy0 + cy1) / 2;
              gaps[band].push(`M${n2(mx - w / 2)},${n2(my - 1)}H${n2(mx + w / 2)}V${n2(my + 1)}H${n2(mx - w / 2)}Z`);
              figures.push(`<text data-hours-in="${band}" x="${n2(mx)}" y="${n2(my + 0.55)}" text-anchor="middle" font-size="1.6">${words}</text>`);
            }
          }
          const fields: HatchBox[][] = scale.map(() => []);
          for (const run of cellRuns(live)) fields[run.band].push({ x0: X(p.x0 + run.from * wM), y0: Z(z.top(run.row)), x1: X(p.x0 + run.to * wM), y1: Z(z.bottom(run.row)) });
          out.push(...grid);
          fields.forEach((boxes, bi) => { if (boxes.length) out.push(hatchField(scale, bi, boxes.map((b) => `M${n2(b.x0)},${n2(b.y0)}H${n2(b.x1)}V${n2(b.y1)}H${n2(b.x0)}Z`).join('') + gaps[bi].join(''), boxOfPts(boxes.flatMap((b) => [[b.x0, b.y0], [b.x1, b.y1]])), `${id}-h${fieldN++}`, origin)); });
          // a hair of white paper between the wall's hatches and its frame (sunHatch.ts SUN_JOINT_MM): from its outline
          // in, over its hatches and under its frame and its figures, none of it outside the wall; a fifth of the
          // wall's shorter side at most, so a sliver of a wall keeps its hatch
          const fx = X(p.x0), fy = Z(z.top(f.to)), fw = X(p.x1) - fx, fh = Z(z.bottom(f.from)) - fy, j = Math.min(SUN_JOINT_MM, Math.min(fw, fh) / 5);
          out.push(`<rect data-face-joint="1" x="${n3(fx + j / 2)}" y="${n3(fy + j / 2)}" width="${n3(fw - j)}" height="${n3(fh - j)}" fill="none" stroke="#ffffff" stroke-width="${n3(j)}"/>`);
          out.push(...figures);
        } else {
        // (Heron's hatches over its greys: a band's cells side by side on a storey one field, a figure in a gap of it)
        const live: { row: number; from: number; to: number; band: number }[] = [], gaps: string[][] = over.map(() => []), figures: string[] = [];
        for (const c of f.cells) {
          const cx0 = X(p.x0 + c.t0 * wM), cx1 = X(p.x0 + c.t1 * wM), cy0 = Z(z.top(c.storey)), cy1 = Z(z.bottom(c.storey));
          const dead = f.blank || row.internal(f, c), band = bandOf(c.hours);
          if (over.length && !dead) {
            live.push({ row: c.storey, from: c.t0, to: c.t1, band: sunBandIndex(c.hours) });
            if (numbered && cx1 - cx0 >= 3.8) { const w = Math.min(hoursText(c.hours).length * 0.95 + 0.7, cx1 - cx0 - 0.3), mx = (cx0 + cx1) / 2, my = (cy0 + cy1) / 2; gaps[sunBandIndex(c.hours)].push(`M${n2(mx - w / 2)},${n2(my - 1)}H${n2(mx + w / 2)}V${n2(my + 1)}H${n2(mx - w / 2)}Z`); }
          }
          // (the white between cells no wider than a twentieth of a narrow cell, so a sliver of a face keeps its colour)
          out.push(`<rect data-h="${dead ? 'blank' : c.hours}" x="${n2(cx0)}" y="${n2(cy0)}" width="${n2(cx1 - cx0)}" height="${n2(cy1 - cy0)}" fill="${dead ? notCounted() : band.fill}" stroke="${(!dead && cellParting(band.fill)) || '#ffffff'}" stroke-width="${(cellParting(band.fill) ? Math.min(0.06, (cx1 - cx0) * 0.05) : Math.min(0.12, (cx1 - cx0) * 0.05)).toFixed(3)}"/>`);
          if (!dead && numbered && cx1 - cx0 >= 3.8) figures.push(`<text x="${n2((cx0 + cx1) / 2)}" y="${n2((cy0 + cy1) / 2 + 0.55)}" text-anchor="middle" font-size="1.6" fill="${band.ink}">${hoursText(c.hours)}</text>`);
        }
        if (over.length) {
          const fields: HatchBox[][] = over.map(() => []);
          for (const run of cellRuns(live)) fields[run.band].push({ x0: X(p.x0 + run.from * wM), y0: Z(z.top(run.row)), x1: X(p.x0 + run.to * wM), y1: Z(z.bottom(run.row)) });
          fields.forEach((boxes, bi) => { if (boxes.length) out.push(hatchField(over, bi, boxes.map((b) => `M${n2(b.x0)},${n2(b.y0)}H${n2(b.x1)}V${n2(b.y1)}H${n2(b.x0)}Z`).join('') + gaps[bi].join(''), boxOfPts(boxes.flatMap((b) => [[b.x0, b.y0], [b.x1, b.y1]])), `${id}-o${fieldN++}`, origin)); });
        }
        out.push(...figures);
        }
        out.push(`<rect x="${n2(X(p.x0))}" y="${n2(Z(z.top(f.to)))}" width="${n2(X(p.x1) - X(p.x0))}" height="${n2(Z(z.bottom(f.from)) - Z(z.top(f.to)))}" fill="none" stroke="${D.frame}" stroke-width="${frameMm(0.18, D.wide)}"/>`);
      }
      // the ground, a tick at each fold, and under each face of the lowest tier the way it looks and, small under
      // that, its share with the hours
      out.push(`<line x1="${n2(x0)}" y1="${n2(ground)}" x2="${n2(x1)}" y2="${n2(ground)}" stroke="${D.ink}" stroke-width="0.3"/>`);
      for (const fd of seg.strip.folds) if (fd >= seg.from - 1e-6 && fd <= seg.to + 1e-6) out.push(`<line x1="${n2(X(fd))}" y1="${n2(ground)}" x2="${n2(X(fd))}" y2="${n2(ground + 1.1)}" stroke="${D.ink}" stroke-width="0.18"/>`);
      for (const p of seg.strip.placed.filter((q) => q.base)) {
        const mid = (p.x0 + p.x1) / 2, wMm = (p.x1 - p.x0) * k;
        if (mid < seg.from || mid > seg.to || wMm < (compass(p.face.bearing).length > 2 ? 6 : 4.4)) continue;
        out.push(`<text data-face="${esc(compass(p.face.bearing))}" x="${n2(X(mid))}" y="${n2(ground + 3)}" text-anchor="middle" font-size="2" font-weight="700">${esc(compass(p.face.bearing))}</text>`);
        const sh = shares.get(seg.strip)?.get(p);
        if (sh !== null && sh !== undefined && wMm >= 5) out.push(`<text data-face-share="${sh.toFixed(4)}" x="${n2(X(mid))}" y="${n2(ground + 5.3)}" text-anchor="middle" font-size="1.6" fill="${D.small}">${Math.round(sh * 100)}%</text>`);
      }
      out.push('</g>');
      // a strip broken at a fold goes on at the start of the next line
      if (seg.to < seg.strip.lengthM - 1e-6) out.push(`<text x="${n2(x1 + 0.7)}" y="${n2(ground - 0.6)}" font-size="3" fill="${D.more}">›</text>`);
      if (seg.from > 1e-6) out.push(`<text x="${n2(x0 - 2)}" y="${n2(ground - 0.6)}" font-size="3" fill="${D.more}">›</text>`);
      // its number, where a row has more than one strip, as its axonometry has it: in the narrow room before it, the
      // axonometries' column's edge on its left
      if (seg.strip.courtyard && seg.from < 1e-6) out.push(`<text x="${n2(x0)}" y="${n2(Z(seg.strip.topM) - 0.7)}" font-size="1.7" letter-spacing="0.15" fill="${D.small}">COURTYARD</text>`);
      if (many && seg.from < 1e-6) out.push(`<g data-strip-number="${seg.si + 1}"><circle cx="${n2(x0 - NUM.at)}" cy="${n2(ground - 1.6)}" r="${NUM.r}" fill="#ffffff" stroke="${D.ink}" stroke-width="0.18"/><text x="${n2(x0 - NUM.at)}" y="${n2(ground - 1.03)}" text-anchor="middle" font-size="1.6" font-weight="700">${seg.si + 1}</text></g>`);
    });
  });
  return out.join('');
}

/** The cells of a face a band at a time: those of one band side by side on one storey as one run, from where to where along the face. */
function cellRuns(cells: { row: number; from: number; to: number; band: number }[]): { row: number; from: number; to: number; band: number }[] {
  const runs: { row: number; from: number; to: number; band: number }[] = [];
  for (const c of [...cells].sort((p, q) => p.row - q.row || p.from - q.from)) {
    const last = runs[runs.length - 1];
    if (last && last.row === c.row && last.band === c.band && Math.abs(last.to - c.from) < 1e-9) last.to = c.to;
    else runs.push({ ...c });
  }
  return runs;
}
const boxOfPts = (pts: number[][]): HatchBox => ({ x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) });

/** A path's hatch, as the shadow page draws it: the dashed hatch in its ink, at its angle (45° but in Heron), over the pale blue, a dashed outline in its ink. */
const hatchDef = (id: string, ink: string, angle = 45) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${angle})"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;
/** A path's dashed line round its swatch, in its ink, as the shadow page's legend draws it. */
const swatchLine = (row: SolarRow) => `<rect x="0.3" y="0.3" width="5" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(row.dash, 0.7)}"/>`;
/**
 * A row's swatch, as the shadow page's legend draws the path: hatched in its ink, its dashed line round it; where the
 * style draws its paths flat, a block of its colour and its dashed line, in the darker tone of it, running on past
 * the block; what stands solid grey. The flat swatch was the block alone, and on this page a plain block of colour is
 * a band of hours: the lilac blue of the path within the controls read as the band of one to two hours, the pale
 * yellow of low and mid-rise as that of three to four (each 15 or more from its band by measure, and one colour with
 * it to the eye across the page). With its line it is the path's mark, the one its shadow has in the page before.
 */
const rowSwatch = (row: SolarRow) => `<svg width="5.6mm" height="3.4mm" viewBox="0 0 5.6 3.4" style="flex:none;margin-top:0.25mm">${row.stands
  ? `<rect x="0.3" y="0.3" width="5" height="2.8" fill="${STANDS_INK}"/>`
  : row.fill ? `${swatchLine(row)}<rect data-solar-chip="${row.key}" x="0.3" y="0.3" width="3.05" height="2.8" fill="${row.fill}"/>`
  : `<defs>${hatchDef(`solar-chip-${row.key}`, row.ink, row.angle)}</defs><rect x="0.3" y="0.3" width="5" height="2.8" fill="${INK.blue.light}"/><rect x="0.3" y="0.3" width="5" height="2.8" fill="url(#solar-chip-${row.key})"/>${swatchLine(row)}`}</svg>`;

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
      // (two strips of one building, its outside and its courtyard, share its outline: neither is nearer the other's)
      && prints.every((other, j) => j === i || other === rg || !other.length || ptsDist([b.x, b.y], other) > ptsDist([b.x, b.y], rg) + 0.4);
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
  // the axonometries: one view for the page; their scale and the strips', and how the rows are set, solarLayout's
  const view = axoView(rows);
  const frame = axoFrame(view, s.ring, rows), frameW = frame.maxX - frame.minX;
  const L = solarLayout(rows.map((r, i) => ({ strips: r.strips, axoUpM: frame.up[i] })), frameW);
  const { scale, k, axoScale, kA, lines } = L;
  const font = tpl().font, ink = tpl().ink, grey = GREY.second, small = GREY.note;
  // (Kingfisher's line look: the hours as hatches, sunHatch.ts, in the drawings, the key and the words; and the
  // drawings' lines and letters in its own inks, none black: the page's words keep the page's ink)
  const hatched = sunHatched(), D = drawingInks();
  // (what stands by the figures pages 01 and 03 give it, existingSummary's: its tallest building's storeys and its
  // measured height; it gave the study's model of it rebuilt, 7.7 m for a house measured at 4.9 m)
  const ex = existingSummary(b.existing ?? []);
  const storeysOf = (row: SolarRow) => {
    const n = row.stands ? ex?.storeys : row.ps.y.storeys, hM = row.stands ? ex?.heightM : row.ps.y.heightM;
    return [n ? `${row.stands ? '~' : ''}${n} ${n === 1 ? 'storey' : 'storeys'}` : '', hM ? m1(Math.round(hM * 10) / 10) : ''].filter(Boolean).join(', ');
  };
  const colOf = (ri: number) => L.cols.find((c) => c.rows.includes(ri))!;

  const left: string[] = [], figures: string[] = [];
  // each column's heads, their feet on one line just over its first row: over the axonometries the view, their
  // scale and a north point; over the strips their scale
  const headFoot = G.rowsTop - 3.2;
  const headStyle = `font-family:${font};font-size:6pt;line-height:1.2;letter-spacing:0.09em;text-transform:uppercase;color:${D.head}`;
  L.cols.forEach((c, ci) => {
    left.push(`<div class="abs" data-strips-head="${ci + 1}" style="left:${n2(c.stripX)}mm;top:${n2(headFoot - 2.6)}mm;width:${n2(c.right - c.stripX)}mm;white-space:nowrap;${headStyle}">${esc(`Unfolded elevations · ${scaleWords(scale)} · figures above`)}</div>`);
    // (the view and the scale on a line where the column is wide enough, else the scale and the north point under the view)
    left.push(`<div class="abs" data-axo-head="${ci + 1}" style="left:${n2(c.x)}mm;top:${n2(headFoot - 9)}mm;width:${n2(L.axoW)}mm;height:9mm;display:flex;flex-wrap:wrap;align-content:flex-end;align-items:flex-end;column-gap:1.6mm;row-gap:0.3mm;${headStyle}">`
      + `<div style="white-space:nowrap">${esc(view.words)}</div><div style="display:flex;align-items:flex-end;gap:1mm;white-space:nowrap"><span data-axo-scale-words="1">${esc(scaleWords(axoScale))}</span>${axoNorth(view)}</div></div>`);
  });

  rows.forEach((row, ri) => {
    const c = colOf(ri), y0 = L.tops[ri], rh = L.heights[ri], ground = L.grounds[ri];
    // the name, its storeys and its page over its axonometry, level with the figures over its strips; a short rule in
    // the path's ink over it. (The storeys and the page on two lines, the page's word and number held together: in
    // a narrow column the page's number was left on a line of its own, "7 storeys, 23.2m · page" over "04", and
    // "Low and mid-" over "rise".)
    left.push(`<div class="abs" style="top:${n2(y0 - 1.8)}mm;left:${n2(c.x)}mm;width:${n2(L.axoW)}mm;height:0;border-top:0.35mm solid ${row.ink}"></div>`);
    left.push(`<div class="abs" data-solar-name="${row.key}" style="left:${n2(c.x)}mm;top:${n2(y0)}mm;width:${n2(L.axoW)}mm;font-family:${font};color:${ink}">`
      + `<div style="display:flex;gap:1.4mm;align-items:flex-start">${rowSwatch(row)}<div style="font-size:7pt;font-weight:700;line-height:1.2">${esc(tied(row.name)).replace(/-/g, '\u2011')}</div></div>`
      + `<div data-solar-storeys="1" style="font-size:6pt;line-height:1.3;margin-top:0.8mm;color:${grey};white-space:nowrap">${esc(storeysOf(row))}</div>`
      + `<div data-solar-page="1" style="font-size:6pt;line-height:1.3;color:${grey};white-space:nowrap">page\u00a0${page(row.page)}</div></div>`);
    // its axonometry under its name, at the head of its column, and its strips from the column's one left edge
    const up = frame.up[ri] * kA;
    const at = { x: c.x - frame.minX * kA, y: G.nameH + G.axoGap + up - frame.bottom * kA };
    const svg = `${stripsSvg(row, lines[ri], k, `solar-${row.key}`, ground, h, c.stripX, y0)}${axoSvg(row, view, kA, at, s.ring, { x0: c.x - 0.5, x1: c.x + L.axoW + 0.5, y0: G.nameH + 0.2, y1: G.nameH + G.axoGap + up + 1.5 }, h, y0)}`;
    left.push(`<svg class="abs" data-solar-strips="${row.key}" data-scale="${scale}" data-column="${L.cols.indexOf(c) + 1}" style="left:0mm;top:${n2(y0)}mm;overflow:visible" width="${PAGE_X + PAGE_W}mm" height="${n2(rh)}mm" viewBox="0 0 ${PAGE_X + PAGE_W} ${n2(rh)}" xmlns="http://www.w3.org/2000/svg" font-family="${font}" fill="${D.ink}">${svg}</svg>`);

    // its figures, small, over its strips: the apartments, 4A-1 and 4A-2 (bold, the figures the ADG tests), built out,
    // the facade; what stands, not apartments, its facade alone
    const m = adgMarks(row.total, row.meeting, row.none);
    const later = row.future ? adgMarks(row.total, row.future.meeting, row.future.none) : undefined;
    const dot = `<span style="color:${small}">&nbsp;· </span>`;
    const facade = `facade with ${h} h or more ${Math.round(row.share * 100)}%`;
    const words = row.stands
      ? [`facade for reference, not apartments`, esc(facade)]
      : [
        esc(`${fmt(row.total)} ${row.total === 1 ? 'apartment' : 'apartments'}`),
        `${esc(`${h} h${unbroken} or more`)} <b>${esc(pctOf(row.meeting, row.total))}</b> (${fmt(row.meeting)})${mark('4A-1', m.sun)}`,
        `no sun <b>${esc(pctOf(row.none, row.total))}</b> (${fmt(row.none)})${mark('4A-2', m.noSun)}`,
        row.future && later ? `built out ${esc(pctOf(row.future.meeting, row.total))}${mark('4A-1 built out', later.sun)} / ${esc(pctOf(row.future.none, row.total))}${mark('4A-2 built out', later.noSun)}` : 'built out: not drawn',
        esc(facade),
      ];
    figures.push(`<div class="abs" data-solar-row="${row.id}" data-ink="${row.ink}"${row.stands ? '' : ` data-total="${row.total}" data-meeting="${row.meeting}" data-none="${row.none}"`}${row.future ? ` data-future-meeting="${row.future.meeting}" data-future-none="${row.future.none}"` : ''} data-share="${row.share.toFixed(4)}" style="left:${n2(c.stripX)}mm;top:${n2(y0)}mm;font-family:${font};font-size:6.5pt;line-height:1.2;white-space:nowrap;color:${ink}">`
      + words.join(dot) + `</div>`);
  });

  // what it says, under the heading: which paths meet 4A-1 and 4A-2, which do not, and built out; what stands, not
  // apartments, left out of it
  // (an option's name as its row prints it, its capital kept; the existing buildings' row has no apartments and is never tested)
  const word = (r: SolarRow) => r.name;
  const list = (rs: SolarRow[]) => { const ws = rs.map(word); return ws.length > 1 ? `${ws.slice(0, -1).join(', ')} and ${ws[ws.length - 1]}` : ws[0] ?? ''; };
  const verb = (rs: SolarRow[], one: string, many: string) => (rs.length === 1 ? one : many);
  const tested = rows.filter((r) => !r.stands);
  const both = tested.filter((r) => { const mk = adgMarks(r.total, r.meeting, r.none); return mk.sun && mk.noSun; });
  const short1 = tested.filter((r) => !adgMarks(r.total, r.meeting, r.none).sun), short2 = tested.filter((r) => !adgMarks(r.total, r.meeting, r.none).noSun);
  const laterShort = tested.filter((r) => { if (!r.future) return false; const now = adgMarks(r.total, r.meeting, r.none), then = adgMarks(r.total, r.future.meeting, r.future.none); return (now.sun && !then.sun) || (now.noSun && !then.noSun); });
  const pcts = (rs: SolarRow[], f: (r: SolarRow) => number) => { const ps = rs.map((r) => pctOf(f(r), r.total)); return `${ps.length > 1 ? `${ps.slice(0, -1).join(', ')} and ${ps[ps.length - 1]}` : ps[0]} of ${verb(rs, 'its', 'their')} apartments`; };
  const pc = (r: SolarRow) => pctOf(r.meeting, r.total);
  const every = tested.length > 2 ? 'All options meet' : tested.length === 2 ? 'Both options meet' : `${tested[0] ? word(tested[0]) : 'The option'} meets`;
  const says = !tested.length ? 'No option has apartments to test.'
    : [
      both.length === tested.length
        ? terse() ? `${every} ADG 4A-1 and 4A-2.` : `${every} ADG 4A-1 and 4A-2: at least 70% of apartments get ${h} hours of${unbroken} sun at mid winter, at most 15% get none.`
        : [both.length ? `${list(both)} ${verb(both, 'meets', 'meet')} ADG 4A-1 and 4A-2.` : '',
          short1.length ? `${list(short1)} ${verb(short1, 'falls', 'fall')} short of 4A-1: ${pcts(short1, (r) => r.meeting)} get ${h} hours of sun (70% required).` : '',
          short2.length ? `${list(short2)} ${verb(short2, 'falls', 'fall')} short of 4A-2: ${pcts(short2, (r) => r.none)} get no sun (15% at most).` : ''].filter(Boolean).join(' '),
      laterShort.length ? `With the neighbours built out, ${list(laterShort)} would fall short.` : '',
      // (of two options, one has a higher share than the other, not "the highest" and "the lowest")
      ((rs) => {
        if (rs.length < 2) return '';
        const by = [...rs].sort((p, q) => q.meeting / q.total - p.meeting / p.total), hi = by[0], lo = by[by.length - 1];
        return pc(hi) === pc(lo) ? `${rs.length === 2 ? 'Both options give' : 'All options give'} ${pc(hi)} of apartments ${h} hours.`
          : rs.length === 2 ? `${word(hi)} has a higher share of apartments with ${h} hours (${pc(hi)}) than ${word(lo)} (${pc(lo)}).`
          : `${word(hi)} has the highest share with ${h} hours, ${pc(hi)}. ${word(lo)} has the lowest, ${pc(lo)}.`;
      })(tested),
    ].filter(Boolean).join(' ');
  const noteWords = terse() ? `Indicative. Assumptions: page ${page(last)}.` : `Each row is one option: a small axonometric ${view.words} at ${scaleWords(axoScale)}, and its facades unfolded at ${scaleWords(scale)}. Each strip is a building's walls laid flat in order round it, storey by storey. Each cell is about 3 m wide and a storey high, ${hatched ? 'hatched' : sunOverlay(h).length ? 'shaded and hatched' : 'coloured'} by its hours of sun. Indicative, for a solar access study to confirm. All assumptions are on page ${page(last)}.`;

  // the keys at the head of the right page, over its column of rows: the hours, how a row reads, what the ADG asks
  const anyDead = rows.some((r) => r.ps.facades.some((f) => f.cells.some((c) => f.blank || r.internal(f, c))));
  // (an hour's unit kept in lower case in the key's capitals, "2 h" as the rows write it, not "2 H")
  const unit = (t: string) => esc(t).replace(/\b(\d+(?:\.\d+)?) h\b/g, '$1 <span style="text-transform:none">h</span>');
  const keyRow = (sw: string, words: string) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.4mm"><svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none">${sw}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.3;padding-top:0.3mm">${unit(words)}</span></div>`;
  const title = (t: string) => `<div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">${esc(t)}</div>`;
  // (a little building as the axonometries draw it, from the north-east as they are: its north wall, at the lower
  // right, in the colour of five hours and over, its east wall at the lower left in one of fewer; its roof pale; the
  // dot at its near corner where a strip starts and the arrow along the north wall the way it runs. It was the mirror
  // of the drawings, its sunny wall at the lower left.)
  const bd = sunBands();
  // (in Kingfisher's line look its two walls in the hatches of those hours, its roof white)
  const keyWall = (name: string, dd: string, band: number, box: HatchBox) => (hatched ? `<path data-key-wall="${name}" d="${dd}" fill="#ffffff"/>${hatchField(sunHatches(h), band, dd, box, `solar-key-wall-${name}`)}` : `<path data-key-wall="${name}" d="${dd}" fill="${bd[band].fill}"/>${hatchField(sunOverlay(h), band, dd, box, `solar-key-wall-${name}`)}`);
  const sample = `${keyWall('east', 'M0.6,1.4L3,2.3L3,3.3L0.6,2.4Z', 3, { x0: 0.6, y0: 1.4, x1: 3, y1: 3.3 })}${keyWall('north', 'M3,2.3L5.4,1.4L5.4,2.4L3,3.3Z', 6, { x0: 3, y0: 1.4, x1: 5.4, y1: 3.3 })}<path d="M0.6,1.4L3,0.5L5.4,1.4L3,2.3Z" fill="${hatched ? '#ffffff' : ROOF}" stroke="${D.frame}" stroke-width="${frameMm(0.12, D.wide)}"/>`
    + `<path d="M0.6,1.4L3,2.3L5.4,1.4M3,2.3V3.3M0.6,1.4V2.4L3,3.3L5.4,2.4V1.4" fill="none" stroke="${D.frame}" stroke-width="${frameMm(0.12, D.wide)}"/>`
    + `<line x1="3.3" y1="3.5" x2="4.55" y2="3.03" stroke="${D.ink}" stroke-width="0.16"/><path d="M5.1,2.82L4.42,2.86L4.62,3.38Z" fill="${D.ink}"/><circle cx="3.1" cy="3.55" r="0.3" fill="${D.ink}"/>`;
  const hoursKey = `${title(`Hours of sun on the facades, 9 am – 3 pm, 21 June`)}`
    + (hatched
      ? `<svg data-sun-key="1" width="${SUN_HATCH_KEY_W}mm" height="${SUN_HATCH_KEY_H}mm" viewBox="0 0 ${SUN_HATCH_KEY_W} ${SUN_HATCH_KEY_H}" style="display:block;margin-top:1.6mm" font-family="${font}" fill="${ink}">${sunHatchKey(0, 0.3, h)}</svg>`
      : `<svg data-sun-key="1" width="122mm" height="3.6mm" viewBox="0 0 122 3.6" style="display:block;margin-top:1.6mm" font-family="${font}" fill="${ink}">${sunBandKey(0, 0.2)}${sunOverlay(h).map((_, i) => hatchField(sunOverlay(h), i, `M${i * 17},0.2h4v3h-4Z`, { x0: i * 17, y0: 0.2, x1: i * 17 + 4, y1: 3.2 }, `solar-key-over-${i}`)).join('')}</svg>`);
  const readRows = (anyDead ? keyRow(hatched ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="#ffffff" stroke="${D.frame}" stroke-width="${frameMm(0.18, D.wide)}"/>` : `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${notCounted()}"${tpl().id === 'heron' ? ` stroke="${D.frame}" stroke-width="${frameMm(0.18, D.wide)}"` : ''}/>`, terse() ? 'Blank wall: not counted' : 'Blank wall (no windows) on a boundary or against another part of the building: not counted') : '')
    + keyRow(sample, terse() ? `Axonometric ${view.words}. Dot and arrow: start of each strip` : `Axonometric ${view.words}, walls ${hatched ? 'hatched by hours, roofs white' : sunOverlay(h).length ? `in ${tpl().id === 'heron' ? 'greys' : 'colours'} and hatches by hours, roofs pale` : 'coloured by hours, roofs pale'}. Dot and arrow: start and direction of each strip${rows.some((r) => r.strips.length > 1) ? '. Strips numbered' : ''}`)
    // (drawn as the strips draw it: the ground, a tick down from it at each corner, the face's way centred under it)
    + keyRow(`<g data-face-key="1"><line x1="0.4" y1="0.5" x2="5.6" y2="0.5" stroke="${D.ink}" stroke-width="0.3"/><line x1="0.4" y1="0.5" x2="0.4" y2="1.4" stroke="${D.ink}" stroke-width="0.18"/><line x1="5.6" y1="0.5" x2="5.6" y2="1.4" stroke="${D.ink}" stroke-width="0.18"/><text x="3" y="3.25" text-anchor="middle" font-size="1.9" font-weight="700" fill="${D.ink}">N</text></g>`, terse() ? `Under each wall: orientation, share with ${h} h or more` : `Under each wall: its orientation and share with ${h} h or more. Ticks mark corners`)
    + (terse() ? '' : `<div style="font-size:6pt;line-height:1.35;margin-top:1.6mm;color:${small}">${esc(`${sunNote(b)} Built-out figures add the neighbours' future: feasible footprints on the lots around, under each option's rule. Facade figures count walls with windows, by area.`)}</div>`);
  const adg = `${title('Apartment Design Guide')}`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.4mm">${esc(tied(terse() ? `4A-1: at least 70% of apartments get ${h} h of sun${unbroken}, 9 am – 3 pm, mid winter.` : `4A-1: at least 70% of apartments get ${h} hours or more of direct sun${unbroken} on their windows, 9 am – 3 pm at mid winter (${rule.where}).`))}</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm">4A-2: at most 15% get no direct sun.</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm;display:flex;align-items:center;gap:1mm">${okMark(true)}<span>meets it</span><span style="width:2mm"></span>${okMark(false)}<span>falls short</span></div>`
    + (terse() ? '' : `<div style="font-size:6pt;line-height:1.35;margin-top:1.4mm;color:${small}">${esc(tied(`Figures above each strip: apartments, share with ${h} h or more, share with none (counts in brackets), both shares built out, and facade share with ${h} h or more.`))}</div>`);
  // (in the frame, as on the shadow page, the keys along the page's foot in four columns: the hours over two of them,
  // how a row reads in the third, the guide in the fourth; Sami: "good. apply this scheme")
  const band = frameOn()
    ? `<div class="abs" data-solar-band="1" style="left:${FRAME.left}mm;bottom:${(297 - FRAME.base).toFixed(2)}mm;width:${FRAME.right - FRAME.left}mm;display:grid;grid-template-columns:repeat(4, 1fr);column-gap:${FRAME.gap}mm;align-items:end;font-family:${font};color:${ink}">`
      + `<div data-solar-legend="1" style="grid-column:span 2;min-width:0;align-self:start">${hoursKey}</div><div data-solar-reading="1" style="min-width:0;align-self:start">${readRows.replace('margin-top:1.4mm', 'margin-top:0')}</div><div data-solar-adg="1" style="min-width:0;align-self:start">${adg}</div></div>`
    : `<div class="abs" data-solar-band="1" style="left:${PAGE_X + G.margin}mm;top:9mm;width:${PAGE_W - 2 * G.margin}mm;display:flex;gap:5mm;align-items:flex-start;font-family:${font};color:${ink}">`
      + `<div data-solar-legend="1" style="flex:1;min-width:0">${hoursKey}${readRows}</div><div data-solar-adg="1" style="flex:0 0 50mm">${adg}</div></div>`;
  // (each in a box that ends over the columns' heads, its type set a little smaller where it has more to say than the
  // box holds: a long list of paths short of the tests ran its sentence into the heads)
  // (the note under the key in the frame's right column; what the page says is its lead)
  const headingFrame = '';
  const headingSpread = `<div class="abs" data-fit data-solar-note="1" style="left:12mm;top:${G.saysTop}mm;width:58mm;height:${n2(G.saysFoot - G.saysTop)}mm;overflow:hidden"><div data-solar-says="1" style="font-size:6pt;line-height:1.35;color:${small};font-family:${font}">${esc(tied(noteWords))}</div></div>`
    + `<div class="abs" data-fit data-solar-note="2" style="left:75.3mm;top:${G.saysTop}mm;width:122mm;height:${n2(G.saysFoot - G.saysTop)}mm;overflow:hidden"><div data-solar-says="2" style="font-size:9pt;font-weight:700;line-height:1.25;color:${SAYS_INK};font-family:${font}">${esc(says)}</div></div>`;
  const heading = frameOn() ? headingFrame : headingSpread;

  return { id: `${page(n)}_solar_analysis`, title: 'Solar analysis', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: heading + band + left.join('') + figures.join(''), full: true, wide: 'right', headNote: frameOn() ? tied(noteWords) : undefined, narrative: frameOn() ? says : undefined, accent: inks().accent, sources: '' };
}
