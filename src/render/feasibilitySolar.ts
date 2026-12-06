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
// way each face looks under it; beside it, small, the footprint on the site, where the strip starts and the way it
// runs; on the right page the figures that decide it, ADG 4A-1 and 4A-2, today and built out, and the share of the
// facade with the hours. Every strip is drawn at one scale for the page, the largest at which every row fits, so the
// paths compare; a strip longer than its line is wrapped onto the next at a fold rather than shrunk.

import { esc } from './chrome.js';
import { tpl, deckLook } from './template.js';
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
  /** Where it starts on the plan and the way it runs from there (the first face's), for the footprint's key. */
  start: XY;
  dir: XY;
  /** Its folds, metres along it: where each face of its lowest tier starts and ends. */
  folds: number[];
  /** The footprint of its building (the outline of the tier on the ground), where the key writes its number. */
  footprint: XY[];
}

/**
 * A scheme's faces as strips, a building at a time. A tier that stands over another (its plate's middle inside the
 * plate of a tier whose storeys end below its own) is that building's; a tier that stands on the ground is a
 * building of its own, its outside a strip and each courtyard one, its upper tiers over the faces below them that
 * look the same way (unfold). The buildings run west to east. (unfold alone takes the lowest tier for the whole
 * scheme: two buildings side by side, the reshaped path's bars or what stands as several houses, laid the second's
 * faces over the first's.) A cell whose face stands against another tier of the scheme, at its storey, has no window
 * to have sun: `internal` says so, and it is drawn and counted as a blank wall is.
 */
export function solarStrips(y: FeasibilityResult, faces: FacadeFace[]): { strips: SolarStrip[]; internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean; footprints: XY[][] } {
  // (each face at its tier's levels: what stands at its measured height)
  const zOf = (f: FacadeFace) => storeyLevels(y, y.tiers[f.tier]);
  const live = y.tiers.map((t, i) => ({ i, from: t.from, top: Math.min(t.to, y.storeys), plate: t.plate.filter((rg) => rg.length >= 3) }))
    .filter((t) => t.top >= t.from && t.plate.length);
  const outer = (t: (typeof live)[number]) => t.plate.reduce((m, rg) => (ringArea(rg) > ringArea(m) ? rg : m), t.plate[0]);
  const parent = new Map<number, number>();
  for (const t of live) {
    const mid = centreOf(outer(t));
    const under = live.filter((l) => l.i !== t.i && l.top < t.from && inRings(mid, l.plate)).sort((p, q) => q.top - p.top)[0];
    if (under) parent.set(t.i, under.i);
  }
  const rootOf = (i: number): number => { let r = i, guard = 0; while (parent.has(r) && guard++ < 50) r = parent.get(r)!; return r; };
  // (the buildings in the order they stand: west to east, or north to south where they stand one behind another)
  const mids = live.filter((t) => !parent.has(t.i)).map((t) => ({ t, c: centreOf(outer(t)) }));
  const spread = (f: (c: XY) => number) => Math.max(...mids.map((m) => f(m.c))) - Math.min(...mids.map((m) => f(m.c)));
  const across = spread((c) => c.x) >= spread((c) => c.y);
  const roots = mids.sort((p, q) => (across ? p.c.x - q.c.x : q.c.y - p.c.y)).map((m) => m.t);
  const strips: SolarStrip[] = [];
  for (const root of roots) {
    const own = faces.filter((f) => rootOf(f.tier) === root.i);
    const { placed, strips: ss } = unfold(own);
    ss.forEach((st, si) => {
      const mine = placed.filter((p) => p.strip === si), base = mine.filter((p) => p.base);
      if (!base.length) return;
      const f0 = base[0].face, L = Math.max(1e-9, Math.hypot(f0.b.x - f0.a.x, f0.b.y - f0.a.y));
      strips.push({ placed: mine, lengthM: st.lengthM, topM: Math.max(...mine.map((p) => zOf(p.face).top(p.face.to))), courtyard: st.courtyard,
        start: f0.a, dir: { x: (f0.b.x - f0.a.x) / L, y: (f0.b.y - f0.a.y) / L }, folds: [...new Set(base.flatMap((p) => [p.x0, p.x1]))].sort((p, q) => p - q), footprint: outer(root) });
    });
  }
  const internal = (f: FacadeFace, c: FacadeFace['cells'][number]) => {
    const t = (c.t0 + c.t1) / 2, p = { x: f.a.x + (f.b.x - f.a.x) * t + f.normal.x * 0.3, y: f.a.y + (f.b.y - f.a.y) * t + f.normal.y * 0.3 };
    return live.some((l) => l.i !== f.tier && c.storey >= l.from && c.storey <= l.top && inRings(p, l.plate));
  };
  return { strips, internal, footprints: roots.map(outer) };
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

/** The same facade's area in each band of hours (sunBands' order), as shares of the whole. */
export function facadeBands(y: FeasibilityResult, faces: FacadeFace[], internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean = () => false): number[] {
  const bands = sunBands(), area = bands.map(() => 0);
  for (const f of faces) {
    if (f.blank) continue;
    const z = storeyLevels(y, y.tiers[f.tier]);
    for (const c of f.cells) if (!internal(f, c)) area[bands.indexOf(bandOf(c.hours))] += (c.t1 - c.t0) * f.lengthM * (z.top(c.storey) - z.bottom(c.storey));
  }
  const all = area.reduce((t, v) => t + v, 0);
  return area.map((v) => (all ? v / all : 0));
}

// ---- the rows -----------------------------------------------------------------------------

interface SolarRow {
  id: Scenario['id']; key: string; name: string; page: number; ink: string; stands: boolean; /** Its hatch's angle and its line's dashes, as the shadow page draws the path (pathLook). */ angle: number; dash: number[];
  ps: PathSun; total: number; meeting: number; none: number; future?: { meeting: number; none: number };
  share: number; bands: number[]; strips: SolarStrip[]; internal: (f: FacadeFace, c: FacadeFace['cells'][number]) => boolean; footprints: XY[][];
}

/**
 * The rows the page draws: every tested path holding apartments, and what stands first (it is first in the deck), its
 * facades alone: what stands is not apartments (pathSun counts none in it), so its row has no count and no ADG marks.
 */
export function solarRows(b: FeasibilityBundle, entries: SolarEntry[]): SolarRow[] {
  const look = new Map(comparedPaths(entries).map((c) => [c.id as Scenario['id'], c])), h = sunRule(b).hours;
  return entries.filter((e) => e.test && (hasHomes(e.test.ps) || (e.p.sc.id === 'standsToday' && e.test.ps.facades.length > 0))).map((e) => {
    const ps = e.test!.ps, ap = ps.apartments, id = e.p.sc.id;
    const { strips, internal, footprints } = solarStrips(ps.y, ps.facades);
    return { id, key: id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), name: TEST_NAME[id], page: e.page, ink: id === 'standsToday' ? STANDS_INK : look.get(id)?.ink ?? INK.blue.deep, stands: id === 'standsToday',
      angle: look.get(id)?.angle ?? 45, dash: look.get(id)?.dash ?? [1.7, 0.9],
      ps, total: ap?.total ?? 0, meeting: ap?.meeting ?? 0, none: ap?.none ?? 0, ...(ap?.future ? { future: { meeting: ap.future.meeting, none: ap.future.none } } : {}),
      share: facadeShare(ps.y, ps.facades, h, internal), bands: facadeBands(ps.y, ps.facades, internal), strips, internal, footprints };
  });
}

/** Whether the deck has a solar analysis to draw: a tested path with apartments. */
export const hasSolarAnalysis = (entries: SolarEntry[]) => entries.some((e) => e.test && hasHomes(e.test.ps));

// ---- the page's measure -------------------------------------------------------------------

/** The spread's rows: the left page's column of names and footprints, its strips, the right page's figures; millimetres. */
const G = {
  rowsTop: 70, rowsFoot: 292,
  nameX: 12, nameW: 33, stripX: 48, stripW: 153,
  /** The figures, in from the right page's edges (12 mm each side of the page's 210). */
  figIn: 12,
  /** Under a line of strips: its ground, the folds' ticks and the way each face looks. */
  label: 4.4, lineGap: 3.2, padTop: 3.6, padFoot: 2.4,
  /** A row no lower than its name, its storeys and its footprint need. */
  rowMin: 32, keyW: 31, keyH: 16.5,
  /** Between two buildings' strips on a line: room for the second's number. */
  stripGap: 6,
};
/** The scales a page may take, the largest first: one for every strip on it. */
const SCALES = [500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000];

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

const linesHeight = (lines: Line[], k: number) => lines.reduce((t, l, i) => t + l.topM * k + G.label + (i ? G.lineGap : 0), 0);
const rowHeight = (lines: Line[], k: number) => Math.max(G.rowMin, G.padTop + linesHeight(lines, k) + G.padFoot);

/** The page's scale: the largest of SCALES at which every row's strips, wrapped, fit the rows' room. */
export function solarScale(rows: { strips: SolarStrip[] }[]): { scale: number; k: number; lines: Line[][] } {
  const room = G.rowsFoot - G.rowsTop;
  for (const scale of SCALES) {
    const k = 1000 / scale, lines = rows.map((r) => stripLines(r.strips, k, G.stripW));
    if (lines.reduce((t, ls) => t + rowHeight(ls, k), 0) <= room + 1e-6 || scale === SCALES[SCALES.length - 1]) return { scale, k, lines };
  }
  throw new Error('unreachable');
}

// ---- drawing ------------------------------------------------------------------------------

const n2 = (v: number) => v.toFixed(2);
const scaleWords = (scale: number) => `1:${fmt(scale).replace(',', ' ')}`;
const hoursText = (h: number) => (h % 1 ? h.toFixed(2).replace(/0$/, '') : h.toFixed(0));

/** A row's strips on the left page: each line's cells, outlines, ground, folds and the way each face looks. */
function stripsSvg(row: SolarRow, lines: Line[], k: number, clip: string): string {
  const out: string[] = [];
  // (each face at its tier's levels: what stands at its measured height, storeyLevels)
  const zOf = (f: FacadeFace) => storeyLevels(row.ps.y, row.ps.y.tiers[f.tier]);
  // each cell's hours written in it at 1:500 and larger, where a cell has room for them, and on none at a smaller
  // scale: a few cells of the page numbered and the rest not read as though those few mattered more
  const numbered = k >= 2 - 1e-9;
  const many = row.strips.length > 1;
  let top = G.padTop;
  lines.forEach((line, li) => {
    const ground = top + line.topM * k;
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
      // the ground, a tick at each fold, and under each face of the lowest tier the way it looks
      out.push(`<line x1="${n2(x0)}" y1="${n2(ground)}" x2="${n2(x1)}" y2="${n2(ground)}" stroke="#1c1c1c" stroke-width="0.3"/>`);
      for (const fd of seg.strip.folds) if (fd >= seg.from - 1e-6 && fd <= seg.to + 1e-6) out.push(`<line x1="${n2(X(fd))}" y1="${n2(ground)}" x2="${n2(X(fd))}" y2="${n2(ground + 1.1)}" stroke="#1c1c1c" stroke-width="0.18"/>`);
      for (const p of seg.strip.placed.filter((q) => q.base)) {
        const mid = (p.x0 + p.x1) / 2, wMm = (p.x1 - p.x0) * k;
        if (mid < seg.from || mid > seg.to || wMm < (compass(p.face.bearing).length > 2 ? 6 : 4.4)) continue;
        out.push(`<text data-face="${esc(compass(p.face.bearing))}" x="${n2(X(mid))}" y="${n2(ground + 3.2)}" text-anchor="middle" font-size="2" font-weight="700">${esc(compass(p.face.bearing))}</text>`);
      }
      out.push('</g>');
      // a strip broken at a fold goes on at the start of the next line
      if (seg.to < seg.strip.lengthM - 1e-6) out.push(`<text x="${n2(x1 + 0.7)}" y="${n2(ground - 0.6)}" font-size="3" fill="#8a8a8a">›</text>`);
      if (seg.from > 1e-6) out.push(`<text x="${n2(x0 - 2)}" y="${n2(ground - 0.6)}" font-size="3" fill="#8a8a8a">›</text>`);
      // its number, where a row has more than one strip, as its footprint has it
      if (seg.strip.courtyard && seg.from < 1e-6) out.push(`<text x="${n2(x0)}" y="${n2(Z(seg.strip.topM) - 0.7)}" font-size="1.7" letter-spacing="0.15" fill="#6f6f6f">COURTYARD</text>`);
      if (many && seg.from < 1e-6) out.push(`<g data-strip-number="${seg.si + 1}"><circle cx="${n2(x0 - 2.7)}" cy="${n2(ground - 1.6)}" r="1.35" fill="#ffffff" stroke="${tpl().ink}" stroke-width="0.2"/><text x="${n2(x0 - 2.7)}" y="${n2(ground - 0.95)}" text-anchor="middle" font-size="1.9" font-weight="700">${seg.si + 1}</text></g>`);
    });
    top = ground + G.label + G.lineGap;
  });
  return out.join('');
}

/** A path's hatch, as the shadow page draws it: the dashed hatch in its ink, at its angle (45° but in Heron), over the pale blue, a dashed outline in its ink. */
const hatchDef = (id: string, ink: string, angle = 45) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${angle})"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;
/** A row's swatch, as the shadow page's legend draws the path: hatched in its ink; what stands solid grey. */
const rowSwatch = (row: SolarRow) => `<svg width="5.6mm" height="3.4mm" viewBox="0 0 5.6 3.4" style="flex:none;margin-top:0.25mm">${row.stands
  ? `<rect x="0.3" y="0.3" width="5" height="2.8" fill="${STANDS_INK}"/>`
  : `<defs>${hatchDef(`solar-chip-${row.key}`, row.ink, row.angle)}</defs><rect x="0.3" y="0.3" width="5" height="2.8" fill="${INK.blue.light}"/><rect x="0.3" y="0.3" width="5" height="2.8" fill="url(#solar-chip-${row.key})"/><rect x="0.3" y="0.3" width="5" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(row.dash, 0.7)}"/>`}</svg>`;

/** The plan's frame for every row's footprint: the site and every footprint, one scale for the page, north up. */
function keyFrame(site: XY[], rows: SolarRow[]): (q: XY) => [number, number] {
  const pts = [...site, ...rows.flatMap((r) => r.footprints.flat())];
  const x0 = Math.min(...pts.map((q) => q.x)), x1 = Math.max(...pts.map((q) => q.x)), y0 = Math.min(...pts.map((q) => q.y)), y1 = Math.max(...pts.map((q) => q.y));
  const k = Math.min((G.keyW - 2) / Math.max(1, x1 - x0), (G.keyH - 2) / Math.max(1, y1 - y0));
  return (q) => [G.keyW / 2 + (q.x - (x0 + x1) / 2) * k, G.keyH / 2 - (q.y - (y0 + y1) / 2) * k];
}

/** A box, its middle and its half sizes, millimetres. */
type Box = { x: number; y: number; hw: number; hh: number };
const boxesMeet = (a: Box, b: Box) => Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
const segDist = (q: [number, number], a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
};
const inPts = (q: [number, number], rg: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > q[1]) !== (rg[j][1] > q[1]) && q[0] < ((rg[j][0] - rg[i][0]) * (q[1] - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) inside = !inside;
  return inside;
};
/** How far a point is from a footprint on the key, 0 inside it. */
const ptsDist = (q: [number, number], rg: [number, number][]) => (inPts(q, rg) ? 0 : Math.min(...rg.map((a, i) => segDist(q, a, rg[(i + 1) % rg.length]))));
/** Whether a box touches a footprint: a corner of either inside the other, or an edge of the footprint across the box. */
const boxOnPts = (b: Box, rg: [number, number][]) => {
  const cs: [number, number][] = [[b.x - b.hw, b.y - b.hh], [b.x + b.hw, b.y - b.hh], [b.x + b.hw, b.y + b.hh], [b.x - b.hw, b.y + b.hh], [b.x, b.y]];
  return cs.some((c) => inPts(c, rg)) || rg.some((p) => Math.abs(p[0] - b.x) <= b.hw && Math.abs(p[1] - b.y) <= b.hh)
    || rg.some((a, i) => segDist([b.x, b.y], a, rg[(i + 1) % rg.length]) < Math.min(b.hw, b.hh));
};

/**
 * Where each building's number goes on the footprint key (millimetres, the middle of the number): beside its own
 * footprint, the side away from its strip's start tried first, then the others, a little further out after; clear of
 * every footprint, every start and arrow and the numbers set before; and nearer its own building than any other.
 * Off the site's line where a place is (`edge`, its ring on the key), on it where none is; where no side is clear at
 * all, in the footprint itself.
 */
export function keyNumbers(prints: [number, number][][], starts: { sx: number; sy: number; tx: number; ty: number }[], edge: [number, number][] = []): { x: number; y: number }[] {
  const hw = 0.75, hh = 0.85, pad = 0.25;
  // (a start's dot and its arrow, as a box each end and one along it)
  const marks: Box[] = starts.flatMap(({ sx, sy, tx, ty }) => [0, 0.5, 1].map((f) => ({ x: sx + (tx - sx) * f, y: sy + (ty - sy) * f, hw: 0.6 + Math.abs(tx - sx) / 4, hh: 0.6 + Math.abs(ty - sy) / 4 })));
  const set: Box[] = [];
  return prints.map((rg, i) => {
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
    const clear = (b: Box) => b.x - b.hw > -1 && b.y - b.hh > 0 && b.y + b.hh < G.keyH + 1.2
      && !prints.some((other) => boxOnPts({ ...b, hw: b.hw + pad, hh: b.hh + pad }, other))
      && !marks.some((m) => boxesMeet(b, m)) && !set.some((m) => boxesMeet({ ...b, hw: b.hw + 0.4, hh: b.hh + 0.4 }, m))
      && prints.every((other, j) => j === i || ptsDist([b.x, b.y], other) > ptsDist([b.x, b.y], rg) + 0.4);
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

/** A row's footprint on the site: the building in its look, a dot where each strip starts and an arrow the way it runs. */
function footprintSvg(row: SolarRow, site: XY[], P: (q: XY) => [number, number], at: { x: number; y: number }): string {
  const d = (rg: XY[]) => `M${rg.map((q) => P(q).map(n2).join(',')).join('L')}Z`, hid = `solar-key-${row.key}`;
  const look = row.stands ? `fill="${STANDS_INK}"` : `fill="url(#${hid})"`;
  const body = row.footprints.map((rg) => (row.stands ? '' : `<path d="${d(rg)}" fill="${INK.blue.light}"/>`) + `<path d="${d(rg)}" ${look}/><path d="${d(rg)}" fill="none" stroke="${row.ink}" stroke-width="0.25"${row.stands ? '' : ` stroke-dasharray="${pathDash(row.dash, 0.53)}"`} stroke-linejoin="round"/>`).join('');
  const many = row.strips.length > 1;
  const arrows = row.strips.map((st) => {
    const [sx, sy] = P(st.start), [ex, ey] = P({ x: st.start.x + st.dir.x, y: st.start.y + st.dir.y });
    const L = Math.hypot(ex - sx, ey - sy) || 1, ux = (ex - sx) / L, uy = (ey - sy) / L;
    // the arrow along its first face, at most 3.4 mm or most of the face
    const first = st.placed.find((p) => p.base)!, run = Math.min(3.4, Math.max(1.2, first.face.lengthM * L * 0.75));
    return { sx, sy, ux, uy, tx: sx + ux * run, ty: sy + uy * run };
  });
  const marks = arrows.map(({ sx, sy, ux, uy, tx, ty }, i) => {
    const head = `M${n2(tx)},${n2(ty)}L${n2(tx - ux * 0.85 - uy * 0.45)},${n2(ty - uy * 0.85 + ux * 0.45)}L${n2(tx - ux * 0.85 + uy * 0.45)},${n2(ty - uy * 0.85 - ux * 0.45)}Z`;
    return `<g data-strip-start="${i + 1}"><line x1="${n2(sx)}" y1="${n2(sy)}" x2="${n2(tx - ux * 0.8)}" y2="${n2(ty - uy * 0.7)}" stroke="${tpl().ink}" stroke-width="0.25"/><path d="${head}" fill="${tpl().ink}"/><circle cx="${n2(sx)}" cy="${n2(sy)}" r="0.45" fill="${tpl().ink}"/></g>`;
  }).join('');
  // each building's number, where a row has more than one, right beside its own footprint, with no leader and no dot
  // of its own: on the side away from where its strip starts, clear of every building, every start and arrow and the
  // numbers set before it, and nearer its own building than any other. Inside, a house a few millimetres long had its
  // number over its own start; in a column beside the site, the leaders ran through the other houses' starts and
  // arrows, and a leader's dot read as another start.
  const numbers = !many ? '' : keyNumbers(row.strips.map((st) => st.footprint.map((q) => P(q))), arrows, site.map((q) => P(q))).map((m, i) => `<text data-key-number="${i + 1}" x="${n2(m.x)}" y="${n2(m.y + 0.65)}" text-anchor="middle" font-size="1.9" font-weight="700">${i + 1}</text>`).join('');
  return `<g data-solar-key="${row.key}" transform="translate(${n2(at.x)},${n2(at.y)})">${row.stands ? '' : `<defs>${hatchDef(hid, row.ink, row.angle)}</defs>`}`
    + `<path d="${d(site)}" fill="none" stroke="${siteLineInk()}" stroke-width="0.25" stroke-dasharray="1.2 0.4 0.3 0.4" stroke-linejoin="round"/>${body}${marks}${numbers}</g>`;
}

/** A share as a bar 30 mm long, the ADG's line across it where it has one. */
const bar = (share: number, line?: number) => `<div data-bar="${Math.round(share * 100)}" style="position:relative;width:30mm;height:1.5mm;background:#e8e8e8;margin-top:1.5mm">`
  + `<div style="width:${(Math.min(1, share) * 100).toFixed(1)}%;height:100%;background:${deckLook().id === 'heron' ? '#1a1a1a' : '#5c5c5c'}"></div>`
  + (line !== undefined ? `<div data-bar-line="${Math.round(line * 100)}" style="position:absolute;left:${(line * 100).toFixed(1)}%;top:-0.75mm;width:0.3mm;margin-left:-0.15mm;height:3mm;background:${tpl().ink}"></div>` : '') + `</div>`;
/** A facade's hours as a bar 30 mm long, each band of hours its share of the walls, a line where the hours asked begin. */
const bandBar = (shares: number[], from: number) => `<div data-band-bar="1" style="position:relative;width:30mm;height:1.5mm;margin-top:1.5mm;display:flex">`
  + sunBands().map((bd, i) => `<div data-band-share="${(shares[i] ?? 0).toFixed(4)}" style="flex:0 0 ${((shares[i] ?? 0) * 100).toFixed(2)}%;height:100%;background:${bd.fill}"></div>`).join('')
  + `<div style="position:absolute;left:${(from * 100).toFixed(1)}%;top:-0.75mm;width:0.3mm;margin-left:-0.15mm;height:3mm;background:${tpl().ink}"></div></div>`;
/** A tick or a cross, larger than a table's, beside a figure. */
const mark = (name: string, ok: boolean) => `<span data-mark="${name}" data-ok="${ok ? 1 : 0}" style="display:inline-block;margin-left:1.4mm">${okMark(ok).replace('width="3.4mm" height="2.7mm"', 'width="4.4mm" height="3.5mm"')}</span>`;

/**
 * The solar analysis: every path with apartments to test, a row each, on one spread (see the head of this file).
 * `entries` are deckOrder's; `n` is the page's number and `last` the controls' and assumptions'.
 */
export function solarAnalysisSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entries: SolarEntry[], n: number, last: number): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const rule = sunRule(b), h = rule.hours, unbroken = rule.continuous ? ' unbroken' : '';
  const page = (k: number) => String(k).padStart(2, '0');
  const rows = solarRows(b, entries);
  const { scale, k, lines } = solarScale(rows);
  const font = tpl().font, ink = tpl().ink, grey = '#6f6f6f', small = '#8a8a8a';
  // (what stands by the figures pages 01 and 03 give it, existingSummary's: its tallest building's storeys and its
  // measured height; it gave the study's model of it rebuilt, 7.7 m for a house measured at 4.9 m)
  const ex = existingSummary(b.existing ?? []);
  const storeysOf = (row: SolarRow) => {
    const n = row.stands ? ex?.storeys : row.ps.y.storeys, hM = row.stands ? ex?.heightM : row.ps.y.heightM;
    return [n ? `${row.stands ? '~' : ''}${n} ${n === 1 ? 'storey' : 'storeys'}` : '', hM ? m1(Math.round(hM * 10) / 10) : ''].filter(Boolean).join(', ');
  };
  // (the right page's measure is the deck's, read here: this module and the deck's import each other)
  const figX = PAGE_X + G.figIn, figW = PAGE_W - 2 * G.figIn;

  // the rows' heights, and what is left over shared between them (up to 8 mm a row), so a short deck is not all at the top
  const heights = lines.map((ls) => rowHeight(ls, k));
  const spare = Math.max(0, G.rowsFoot - G.rowsTop - heights.reduce((t, v) => t + v, 0));
  const pad = rows.length ? Math.min(8, spare / rows.length) : 0;
  const tops = heights.reduce<number[]>((t, v, i) => [...t, i ? t[i - 1] + heights[i - 1] + pad : G.rowsTop], []);
  const P = keyFrame(s.ring, rows);

  const left: string[] = [], right: string[] = [];
  const head = (x: number, w: number, words: string, align = 'left') => `<div class="abs" style="left:${x}mm;top:${G.rowsTop - 4.6}mm;width:${w}mm;text-align:${align};font-family:${font};font-size:6pt;line-height:1.2;letter-spacing:0.09em;text-transform:uppercase;color:#878787">${esc(words)}</div>`;
  left.push(head(G.nameX, G.nameW, 'Path'), head(G.stripX, G.stripW, `Its facades unfolded, storey by storey · ${scaleWords(scale)}`));
  const COLS = [
    { w: 27, head: 'Apartments' },
    { w: 40, head: `${h} h or more · 4A-1, 70%` },
    { w: 40, head: 'No sun · 4A-2, 15%' },
    { w: 40, head: 'Neighbours built out' },
    { w: 39, head: `Facade with ${h} h or more` },
  ];
  let cx = figX;
  for (const c of COLS) { right.push(head(cx, c.w - 3, c.head)); cx += c.w; }

  rows.forEach((row, ri) => {
    const y0 = tops[ri], rh = heights[ri];
    const rule0 = `<div class="abs" style="top:${n2(y0)}mm;height:0;border-top:0.35mm solid ${row.ink}`;
    left.push(`${rule0};left:${G.nameX}mm;width:${PAGE_X - 10 - G.nameX}mm"></div>`, `${rule0};left:${figX}mm;width:${figW}mm"></div>`);
    // the name, its storeys and its page; under them its footprint
    left.push(`<div class="abs" data-solar-name="${row.key}" style="left:${G.nameX}mm;top:${n2(y0 + 2.2)}mm;width:${G.nameW}mm;font-family:${font};color:${ink}">`
      + `<div style="display:flex;gap:1.6mm;align-items:flex-start">${rowSwatch(row)}<div style="font-size:7.5pt;font-weight:700;line-height:1.2">${esc(row.name)}</div></div>`
      + `<div style="font-size:6pt;line-height:1.3;margin-top:0.8mm;color:${grey}">${esc(`${storeysOf(row)} · page ${page(row.page)}`)}</div></div>`);
    const svg = `<defs></defs>${stripsSvg(row, lines[ri], k, `solar-${row.key}`)}${footprintSvg(row, s.ring, P, { x: G.nameX, y: rh - G.padFoot - G.keyH })}`;
    left.push(`<svg class="abs" data-solar-strips="${row.key}" data-scale="${scale}" style="left:0mm;top:${n2(y0)}mm" width="${PAGE_X}mm" height="${n2(rh)}mm" viewBox="0 0 ${PAGE_X} ${n2(rh)}" xmlns="http://www.w3.org/2000/svg" font-family="${font}" fill="${ink}">${svg}</svg>`);

    // the figures: the apartments, 4A-1 and 4A-2 today, built out, the facade
    const m = adgMarks(row.total, row.meeting, row.none);
    const big = (v: string) => `<span style="font-size:14pt;font-weight:700;line-height:1;letter-spacing:-0.01em">${esc(v)}</span>`;
    const note = (v: string) => `<div style="font-size:6.5pt;line-height:1.3;margin-top:0.9mm;color:${grey}">${esc(v)}</div>`;
    const later = row.future ? adgMarks(row.total, row.future.meeting, row.future.none) : undefined;
    const dash = (words: string) => `<div style="font-size:14pt;font-weight:700;line-height:1;color:${small}">—</div>${note(words)}`;
    const cells = row.stands ? [
      dash('not apartments: its facades alone, for reference'), dash('not tested: no apartments'), dash('not tested: no apartments'),
      `<div style="font-size:10pt;font-weight:700;line-height:1;color:${small}">—</div>${note('none drawn round it')}`,
      `${big(`${Math.round(row.share * 100)}%`)}${note('of its windowed walls')}${bandBar(row.bands, 1 - row.share)}`,
    ] : [
      `${big(fmt(row.total))}${note(row.total === 1 ? 'apartment' : 'apartments')}`,
      `<div style="display:flex;align-items:center">${big(pctOf(row.meeting, row.total))}${mark('4A-1', m.sun)}</div>${note(`${fmt(row.meeting)} of ${fmt(row.total)} with ${h} h${unbroken} or more`)}${bar(row.meeting / row.total, 0.7)}`,
      `<div style="display:flex;align-items:center">${big(pctOf(row.none, row.total))}${mark('4A-2', m.noSun)}</div>${note(`${fmt(row.none)} of ${fmt(row.total)} with none`)}${bar(row.none / row.total, 0.15)}`,
      row.future && later
        ? `<div style="display:flex;align-items:center;font-size:10pt;font-weight:700;line-height:1">${esc(pctOf(row.future.meeting, row.total))}${mark('4A-1 built out', later.sun)}<span style="display:inline-block;width:3mm"></span>${esc(pctOf(row.future.none, row.total))}${mark('4A-2 built out', later.noSun)}</div>${note(`${h} h or more · none`)}`
        : `<div style="font-size:10pt;font-weight:700;line-height:1;color:${small}">—</div>${note('none drawn round it')}`,
      `${big(`${Math.round(row.share * 100)}%`)}${note('of its windowed walls')}${bandBar(row.bands, 1 - row.share)}`,
    ];
    cx = figX;
    right.push(`<div class="abs" data-solar-row="${row.id}" data-ink="${row.ink}"${row.stands ? '' : ` data-total="${row.total}" data-meeting="${row.meeting}" data-none="${row.none}"`}${row.future ? ` data-future-meeting="${row.future.meeting}" data-future-none="${row.future.none}"` : ''} data-share="${row.share.toFixed(4)}" style="left:${figX}mm;top:${n2(y0 + 2.6)}mm;width:${figW}mm;font-family:${font};color:${ink}">`
      + cells.map((c, i) => { const at = cx - figX; cx += COLS[i].w; return `<div style="position:absolute;left:${n2(at)}mm;top:0;width:${COLS[i].w - 3}mm">${c}</div>`; }).join('') + `</div>`);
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
  const noteWords = `A row is a path's facades unfolded: every face laid flat, side by side as one walks round the building with it on one's left, storey by storey, a cell about 3 m wide and a storey high in the colour of its hours of sun. Every strip at ${scaleWords(scale)}. Indicative, for a solar access study to confirm. Every assumption is on page ${page(last)}.`;

  // the keys over the right page: the hours, how a row reads, what the ADG asks
  const anyDead = rows.some((r) => r.ps.facades.some((f) => f.cells.some((c) => f.blank || r.internal(f, c))));
  const keyRow = (sw: string, words: string) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.4mm"><svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none">${sw}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.3;padding-top:0.3mm">${esc(words)}</span></div>`;
  const title = (t: string) => `<div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">${esc(t)}</div>`;
  const sample = `<rect x="1.4" y="0.6" width="3.4" height="2.4" fill="none" stroke="${tpl().ink}" stroke-width="0.25"/><line x1="4.8" y1="0.6" x2="2.6" y2="0.6" stroke="${tpl().ink}" stroke-width="0.3"/><path d="M2.1,0.6L2.9,0.2L2.9,1Z" fill="${tpl().ink}"/><circle cx="4.8" cy="0.6" r="0.5" fill="${tpl().ink}"/>`;
  const band = `<div class="abs" data-solar-band="1" style="left:${PAGE_X + 2}mm;top:9mm;width:${PAGE_W - 14}mm;display:flex;gap:6mm;align-items:flex-start;font-family:${font};color:${ink}">`
    + `<div data-solar-legend="1" style="flex:1;min-width:0">${title(`Hours of sun on the facades, 9 am – 3 pm, 21 June`)}`
    + `<svg data-sun-key="1" width="124mm" height="3.6mm" viewBox="0 0 124 3.6" style="display:block;margin-top:1.6mm" font-family="${font}" fill="${ink}">${sunBandKey(0, 0.2)}</svg>`
    + (anyDead ? keyRow(`<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${NOT_COUNTED}"/>`, 'A blank wall, on a boundary or against another part of the building: no window, not counted') : '')
    + keyRow(sample, `Its footprint on the site, north up: the dot where its strip starts, the arrow the way it runs${rows.some((r) => r.strips.length > 1) ? '; numbered where it has more than one' : ''}`)
    // (drawn as the strips draw it: the ground, a tick down from it at each corner, the face's way centred under it)
    + keyRow(`<g data-face-key="1"><line x1="0.4" y1="0.5" x2="5.6" y2="0.5" stroke="${tpl().ink}" stroke-width="0.3"/><line x1="0.4" y1="0.5" x2="0.4" y2="1.4" stroke="${tpl().ink}" stroke-width="0.18"/><line x1="5.6" y1="0.5" x2="5.6" y2="1.4" stroke="${tpl().ink}" stroke-width="0.18"/><text x="3" y="3.25" text-anchor="middle" font-size="1.9" font-weight="700" fill="${tpl().ink}">N</text></g>`, 'Under each face, the way it looks; a tick at each corner')
    + `</div><div data-solar-adg="1" style="flex:0 0 62mm">${title('Apartment Design Guide')}`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.4mm">4A-1: at least 70% of the apartments with ${h} hours or more of direct sun${unbroken} on their windows, 9 am – 3 pm at mid winter (${esc(rule.where)}).</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm">4A-2: at most 15% with no direct sun at all.</div>`
    + `<div style="font-size:6.5pt;line-height:1.35;margin-top:1.2mm;display:flex;align-items:center;gap:1mm">${okMark(true)}<span>meets it</span><span style="width:2mm"></span>${okMark(false)}<span>falls short</span></div>`
    + `<div style="font-size:6pt;line-height:1.35;margin-top:1.4mm;color:${small}">${esc(`${sunNote(b, s)} Built out: the neighbours as feasible footprints on their lots, each path's by its own rule. The facade: its walls with windows, by area.`)}</div>`
    + `</div></div>`;
  const heading = `<div class="abs" data-solar-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:${small};font-family:${font}">${esc(noteWords)}</div>`
    + `<div class="abs" data-solar-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${inks().accent};font-family:${font}">${esc(says)}</div>`;

  return { id: `${page(n)}_solar_analysis`, title: 'Solar analysis', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: heading + band + left.join('') + right.join(''), full: true, accent: inks().accent, sources: '' };
}
