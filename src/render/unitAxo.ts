// A unit of the office's library drawn as space, not as a plan laid on a slab (Z. 2026-12, of the library's plans
// set flat on each tier's floor, with two cut-away axonometrics beside them: "it has to be a bit more complicated
// than drawing on slab. Make it really axonometric spaces").
//
// The storey is cut a little over its floor and looked into. A unit's walls stand to the cut, their faces pale and
// their cut tops black, thinner than they are built so that the rooms read (WALL_THIN); what is built in (benches,
// robes) and what is loose (beds, sofas, tables) stand as the things they are (unitFurniture); doors, windows and
// rugs stay on the floor. The library holds plans, not models, so a height is a kind's, not a thing's.
//
// What hides what is the town's rule (occlusion.ts): each piece (each run of a wall's faces turned to the eye, each
// thing that stands) after every piece in front of whose lines of sight it stands, as the solids they are; where two
// hold each other, the one drawn after is cut where the other is truly in front. The walls' tops, the highest
// things there are, go last. Sorted by the height on the page of their middles, pair by pair, a chair pushed under a
// table's edge, or a thing beside a deeper one, could be drawn before what stood behind it.

import * as polyclip from 'polyclip-ts';
import { unitReach, type LibraryUnit } from '../lib/unitLibrary.js';
import { furnish, stitch, signedArea, middle, inside, FURNITURE_M, type P, type Shape, type Source, type Block } from './unitFurniture.js';
import { standingOrder, viewOfAffine, wrapCut, type Stand, type Block as Solid, type Region, type View } from './occlusion.js';

/** How high the storey is cut over its floor, metres. What stands in it is as high as its kind (FURNITURE_M). */
export const UNIT_CUT_M = 1.2;
/** How high a window's sill stands in a wall that is cut: the wall under its glass, metres. */
export const UNIT_SILL_M = 0.9;
/**
 * What stands and what stays on the floor: a closed outline between these areas is a thing, m². A room's outline is
 * larger; a tap or a handle smaller. The layer the doors and windows are drawn on also holds what stands on a
 * balcony, a table and its chairs: of its closed outlines only those under `table` and no thinner than `frame`
 * metres (a door's leaf, a window's frame), or under `large` and as wide as a table (`wide`), stand; and a larger
 * one only with chairs at it (furnish).
 */
const BLOCK_SQM = { min: 0.1, max: 4.5, table: 0.8, large: 2.6, frame: 0.2, wide: 0.6 };

/** A path of the library (M, L, C and Z, absolute) as polylines, a curve in four chords. */
function shapesOf(d: string): Shape[] {
  const out: Shape[] = [], toks = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let cur: P[] | null = null, cmd = '', i = 0;
  const end = (closed: boolean) => {
    if (cur && cur.length >= 2) {
      const a = cur[0], b = cur[cur.length - 1], same = Math.abs(a[0] - b[0]) < 0.011 && Math.abs(a[1] - b[1]) < 0.011;
      if (same && cur.length > 3) { cur.pop(); closed = true; }
      out.push({ pts: cur, closed: closed && cur.length >= 3 });
    }
    cur = null;
  };
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    const t = toks[i];
    if (/[MLCZ]/.test(t)) { cmd = t; i++; if (cmd === 'Z') { end(true); } continue; }
    if (cmd === 'M') { end(false); cur = [[num(), num()]]; cmd = 'L'; }
    else if (cmd === 'L') { const p: P = [num(), num()]; (cur ??= []).push(p); }
    else if (cmd === 'C') {
      const c1: P = [num(), num()], c2: P = [num(), num()], p: P = [num(), num()], a: P = cur?.[cur.length - 1] ?? p;
      for (let s = 1; s <= 4; s++) { const u = s / 4, v = 1 - u; (cur ??= []).push([v * v * v * a[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p[0], v * v * v * a[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p[1]]); }
    } else i++;
  }
  end(false);
  return out.filter((s) => s.pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
}
/**
 * How plain a unit's walls are drawn (Z. 2026-12, of walls drawn with every rebate of a door's frame and every post
 * of a window's: "some walls are to complex, too detailed and complicated, try to simplify them please"). A type
 * sheet is drawn to be read at 1:100; on a floor seen whole, a step of a few centimetres is a cluster of lines. So a
 * step or a fin of a wall's outline under `step` metres is taken out, and a nib (a fin as thin as a partition,
 * `nib.wide`, and shorter than `nib.long`: the return beside a door); a piece of wall under `sqm` (a frame's post)
 * and a void within a wall under `hole` are not drawn; of faces that run on from one another (the chords of a
 * round thing, `turn` the sine of the most they may turn) only the first and the last end in a line. What stands
 * on the floor is drawn as plainly: its outline's steps taken out, and a thing drawn within a larger one (a cushion
 * on its chair) linework on it, whatever its size.
 */
export const WALL_PLAIN = { step: 0.08, nib: { wide: 0.12, long: 0.25 }, sqm: 0.04, hole: 0.1, turn: 0.64 };

/**
 * A wall's outline made plain: the points that lie on a line between their neighbours dropped, and its steps and
 * its fins narrower than `tol` taken out, and its nibs, the narrowest first. Of the two walls a step joins the
 * longer stays where it is and the shorter moves onto its line; a fin (or a slot) is cut back to the root of its
 * shorter side. An outline that comes to nothing is returned empty.
 */
export function plainRing(ring: [number, number][], tol = WALL_PLAIN.step, nib = WALL_PLAIN.nib): [number, number][] {
  let r = ring.slice();
  const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tidy = () => {
    for (let i = 0; r.length >= 3 && i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], ac = len(a, c);
      const off = ac < 1e-6 ? 0 : Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / ac;
      if (len(a, b) < 1e-4 || off < 0.004) { r.splice(i, 1); i = Math.max(-1, i - 2); }
    }
  };
  for (let guard = 4 * ring.length; guard > 0; guard--) {
    tidy();
    const n = r.length;
    if (n < 5) break;
    let at = -1, short = Infinity;
    for (let i = 0; i < n; i++) {
      const p0 = r[(i + n - 1) % n], p1 = r[i], p2 = r[(i + 1) % n], p3 = r[(i + 2) % n], l = len(p1, p2), la = len(p0, p1), lb = len(p2, p3);
      if (l >= short) continue;
      // (its neighbours run the same way, or back: a step, a fin; a chord of a curve is neither)
      if (Math.abs((p1[0] - p0[0]) * (p3[1] - p2[1]) - (p1[1] - p0[1]) * (p3[0] - p2[0])) > 0.1 * la * lb) continue;
      const back = (p1[0] - p0[0]) * (p3[0] - p2[0]) + (p1[1] - p0[1]) * (p3[1] - p2[1]) < 0;
      if (!(l < tol || (back && l < nib.wide && Math.min(la, lb) < nib.long))) continue;
      at = i; short = l;
    }
    if (at < 0) break;
    const from = (at + n - 1) % n;
    r = [...r.slice(from), ...r.slice(0, from)];
    const [p0, p1, p2, p3] = r, la = len(p0, p1), lb = len(p2, p3), sx = p1[0] - p2[0], sy = p1[1] - p2[1];
    if ((p1[0] - p0[0]) * (p3[0] - p2[0]) + (p1[1] - p0[1]) * (p3[1] - p2[1]) > 0) {
      if (la >= lb) r[3] = [p3[0] + sx, p3[1] + sy]; else r[0] = [p0[0] - sx, p0[1] - sy];
      r.splice(1, 2);
    } else r.splice(1, 2, la <= lb ? [p0[0] - sx, p0[1] - sy] : [p3[0] + sx, p3[1] + sy]);
  }
  tidy();
  return r.length >= 3 && signedArea(r) * signedArea(ring) > 0 ? r : [];
}
/** A unit's walls made plain: each outline, then the pieces and the voids too small to draw left out. */
function plainWalls(walls: P[][][], as: Pick<typeof WALL_PLAIN, 'step' | 'nib' | 'sqm' | 'hole'> = WALL_PLAIN): P[][][] {
  const out: P[][][] = [];
  for (const pg of walls) {
    const outer = plainRing(pg[0], as.step, as.nib);
    if (outer.length < 3 || Math.abs(signedArea(outer)) < as.sqm) continue;
    out.push([outer, ...pg.slice(1).map((h) => plainRing(h, as.step, as.nib)).filter((h) => h.length >= 3 && Math.abs(signedArea(h)) >= as.hole)]);
  }
  return out;
}

/**
 * How thin a unit's walls are drawn (Z. 2026-12, of floors whose walls stood at the thickness their sheets draw:
 * "are you able to make internal wall thinner so the units are more visible"). A wall is drawn about its own
 * middle, thinner than it is built: one thicker than `thick` metres (a party wall, a corridor's wall) by `party` on
 * each face, any other (a partition) by `partition` on each face. So a 250 mm party wall is drawn 110 mm and a
 * 100 mm partition 60 mm, each where it stands, and the rooms between them are the wider for it. `plain` is how
 * plainly what is left is kept: a thinned partition is thinner than the step a sheet's wall is made plain by.
 */
export const WALL_THIN = { thick: 0.19, party: 0.07, partition: 0.02, plain: { step: 0.02, nib: { wide: 0.07, long: 0.25 }, sqm: 0.012, hole: 0.1 } };
type Mass = P[][][];
const shut = (pgs: Mass): Mass => pgs.map((pg) => pg.map((rg) => [...rg, rg[0]]));
const unshut = (pgs: Mass): Mass => pgs.map((pg) => pg.map((rg) => rg.slice(0, -1)).filter((rg) => rg.length >= 3)).filter((pg) => pg.length > 0);
/** What a box `dx` by `dy` about each point of a line from `a` to `b` sweeps: a rectangle about one that runs square, a hexagon about one that does not; nothing where it sweeps no area. */
function sweptBy(a: P, b: P, dx: number, dy: number): P[][] | null {
  const pts: P[] = [a, b].flatMap((q): P[] => [[q[0] - dx, q[1] - dy], [q[0] + dx, q[1] - dy], [q[0] + dx, q[1] + dy], [q[0] - dx, q[1] + dy]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const turn = (o: P, p: P, q: P) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = (from: P[]) => { const h: P[] = []; for (const q of from) { while (h.length >= 2 && turn(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop(); h.push(q); } return h.slice(0, -1); };
  const hull = [...half(pts), ...half(pts.slice().reverse())];
  return hull.length >= 3 && Math.abs(signedArea(hull)) > 1e-7 ? [[...hull, hull[0]]] : null;
}
const sidesOf = (m: Mass): [P, P][] => unshut(m).flatMap((pg) => pg.flatMap((rg) => rg.map((a, i): [P, P] => [a, rg[(i + 1) % rg.length]])));
const less = (m: Mass, sw: Mass): Mass => (m.length && sw.length ? (polyclip.difference(m as never, polyclip.union(sw as never) as never) as unknown as Mass) : m);
/** A mass worn back by `dx` and `dy` from its outline, or grown by them (both shut: each ring ends where it starts). */
const worn = (m: Mass, dx: number, dy: number): Mass => less(m, sidesOf(m).map(([a, b]) => sweptBy(a, b, dx, dy)).filter((sw): sw is P[][] => !!sw));
const grown = (m: Mass, dx: number, dy: number): Mass => { const sw = sidesOf(m).map(([a, b]) => sweptBy(a, b, dx, dy)).filter((x): x is P[][] => !!x); return m.length && sw.length ? (polyclip.union(m as never, sw as never) as unknown as Mass) : m; };
/**
 * A unit's walls drawn thin (WALL_THIN). The thick walls are what is left of the mass when all that is thinner than
 * `thick` is worn away and the rest grown back; the partitions are the rest of it. Each is worn back from its faces
 * by its own measure: about its middle, but a thick wall that stands with a face on an edge of the unit's module
 * (`edges`: the corridor's side, a side the next unit begins at) keeps that face and is worn from the other alone,
 * so that no strip of the unit's floor is left outside it. A partition that ran into a thick wall would then stop
 * short of the wall's new face, so it is run on along its own line, and no wider, until it meets it. The walls as
 * they were where the arithmetic fails.
 */
function thinWalls(walls: Mass, edges: { axis: 0 | 1; at: number }[] = []): Mass {
  const T = WALL_THIN, near = 0.012;
  try {
    const mass = shut(walls), r = T.thick / 2;
    const thick = grown(worn(mass, r, r), r, r);
    const fine = thick.length ? (polyclip.difference(mass as never, thick as never) as unknown as Mass) : mass;
    const lean = worn(mass, T.partition, T.partition);
    const body = fine.length ? (polyclip.intersection(lean as never, fine as never) as unknown as Mass) : [];
    const reach = 2 * T.party + near;
    const run = body.length && thick.length ? (polyclip.intersection(lean as never, polyclip.union(grown(body, reach, 0) as never, grown(body, 0, reach) as never) as never) as unknown as Mass) : body;
    // (a thick wall's sides: one that lies on an edge of the module stays; the side that faces it across the wall is worn twice over)
    const sides = sidesOf(thick), along = (e: [P, P], ax: 0 | 1): [number, number] => [Math.min(e[0][1 - ax], e[1][1 - ax]), Math.max(e[0][1 - ax], e[1][1 - ax])];
    const lies = (e: [P, P], ed: { axis: 0 | 1; at: number }) => Math.abs(e[0][ed.axis] - ed.at) <= near && Math.abs(e[1][ed.axis] - ed.at) <= near;
    const onEdge = edges.map((ed) => sides.filter((e) => lies(e, ed)).map((e) => along(e, ed.axis)));
    const sweeps: Mass = [];
    for (const e of sides) {
      if (edges.some((ed) => lies(e, ed))) continue;
      const ei = edges.findIndex((ed, k) => {
        const off = Math.abs(e[0][ed.axis] - ed.at);
        if (Math.abs(e[0][ed.axis] - e[1][ed.axis]) > near || off < 0.12 || off > 0.34) return false;
        const [lo, hi] = along(e, ed.axis), shared = onEdge[k].reduce((sum, [a, b]) => sum + Math.max(0, Math.min(hi, b) - Math.max(lo, a)), 0);
        return shared >= 0.5 * (hi - lo);
      });
      const twice = ei >= 0 ? edges[ei].axis : -1;
      const sw = sweptBy(e[0], e[1], T.party * (twice === 0 ? 2 : 1), T.party * (twice === 1 ? 2 : 1));
      if (sw) sweeps.push(sw);
    }
    const core = thick.length ? less(thick, sweeps) : [];
    const all = [core, run].filter((m) => m.length);
    if (!all.length) return walls;
    const out = unshut(polyclip.union(all[0] as never, ...(all.slice(1) as never[])) as unknown as Mass);
    // (a strip left beside a wall, thinner than any wall is drawn, is no wall)
    const girth = (rg: P[]) => rg.reduce((sum, q, i) => { const n = rg[(i + 1) % rg.length]; return sum + Math.hypot(n[0] - q[0], n[1] - q[1]); }, 0);
    const kept = plainWalls(out.filter((pg) => (2 * Math.abs(signedArea(pg[0]))) / Math.max(girth(pg[0]), 1e-6) >= 0.03), T.plain);
    return kept.length ? kept : walls;
  } catch { return walls; }
}

const dOf = (shapes: Shape[]): string => shapes.map((s) => `M${s.pts.map((p) => `${+p[0].toFixed(2)},${+p[1].toFixed(2)}`).join('L')}${s.closed ? 'Z' : ''}`).join('');

interface Prepared {
  /** The unit's walls as one mass, as its sheet draws them: polygons, each its outer ring and its holes, metres. */
  walls: P[][][];
  /** The walls as they are drawn standing: thinner than they are built (WALL_THIN). */
  thin: P[][][];
  /** What stands in it: a footprint, a height, and the linework on its top. */
  blocks: Block[];
  /** What stays on the floor, as paths in the unit's metres: its doors and windows, and its rugs and loose linework. */
  lines: string;
  rest: string;
}
const prepared = new WeakMap<LibraryUnit, Prepared>();
function prepare(u: LibraryUnit): Prepared {
  const had = prepared.get(u);
  if (had) return had;
  // the walls: every fill of them joined, so a wall of several skins and pieces is one mass with one outline
  const fills = shapesOf(u.walls).filter((s) => s.closed && Math.abs(signedArea(s.pts)) > 0.0015);
  let walls: P[][][] = fills.map((s) => [s.pts]);
  try {
    const joined = polyclip.union(fills.map((s) => [[...s.pts, s.pts[0]]]) as never) as unknown as P[][][];
    if (joined.length) walls = joined.map((pg) => pg.map((rg) => rg.slice(0, -1)).filter((rg) => rg.length >= 3)).filter((pg) => pg.length);
  } catch { /* the fills as they are */ }
  walls = plainWalls(walls);
  // what stands: a layer's strokes joined into the outlines they draw, and the closed outlines of a thing's size
  // read as the things they are (furnish); the rest stays on the floor
  const found: { ring: P[]; of: Source }[] = [], loose: (Shape & { of: Source })[] = [];
  const from = (of: Source, d: string) => {
    for (const s of stitch(shapesOf(d))) {
      const sqm = s.closed ? Math.abs(signedArea(s.pts)) : 0;
      // (what stands is as plain as a wall: an armchair's arms, a few centimetres proud of its seat, are not faces of their own)
      const plain = s.closed && sqm >= BLOCK_SQM.min ? plainRing(s.pts) : [], ring = plain.length >= 3 ? plain : s.pts;
      let stands = s.closed && sqm >= BLOCK_SQM.min && sqm <= BLOCK_SQM.max;
      if (stands && of === 'lines') {
        // (how wide a thing is whichever way it runs: its area over its longest side)
        let long = 0;
        ring.forEach((q, i) => { const n = ring[(i + 1) % ring.length]; long = Math.max(long, Math.hypot(n[0] - q[0], n[1] - q[1])); });
        const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]), reach = Math.max(long, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))), wide = sqm / Math.max(reach, 1e-6);
        stands = sqm <= BLOCK_SQM.table ? wide >= BLOCK_SQM.frame : sqm <= BLOCK_SQM.large && wide >= BLOCK_SQM.wide;
      }
      if (stands) found.push({ ring, of }); else loose.push({ ...s, of });
    }
  };
  from('fit', u.fit);
  from('fur', u.fur);
  from('lines', u.lines);
  const { blocks, floor } = furnish(found, loose, UNIT_CUT_M);
  // (a plain box, the lifts and stairs, has no module: it stands as it is)
  const thin = u.w > 0 ? thinWalls(walls, [{ axis: 1, at: 0 }, { axis: 0, at: 0 }, { axis: 0, at: u.w }]) : walls;
  const done: Prepared = { walls, thin, blocks, lines: dOf(floor.filter((s) => s.of === 'lines')), rest: dOf(floor.filter((s) => s.of !== 'lines')) };
  prepared.set(u, done);
  return done;
}

/**
 * What stands in a unit within a part of its plan (polygons in its metres, each its outer ring and its holes): its
 * walls cut to it, and the blocks whose middle lies in it. A unit set against the skin of a building stands inside
 * that skin: the wall the type draws along its facade is the skin's, and is not drawn twice.
 */
function within(p: Prepared, keep: P[][][]): Pick<Prepared, 'walls' | 'blocks'> {
  const closed = (pgs: P[][][]) => pgs.map((pg) => pg.map((rg) => [...rg, rg[0]]));
  let walls = p.thin;
  try {
    const cut = polyclip.intersection(closed(p.thin) as never, closed(keep) as never) as unknown as P[][][];
    // (a sliver of a facade's post left inside the skin's line is no wall)
    walls = plainWalls(cut.map((pg) => pg.map((rg) => rg.slice(0, -1))).filter((pg) => pg.length > 0 && pg[0].length >= 3), WALL_THIN.plain);
  } catch { /* the walls as they are */ }
  const kept = (c: P) => keep.some((pg) => pg.length > 0 && inside(c, pg[0]) && !pg.slice(1).some((hole) => inside(c, hole)));
  return { walls, blocks: p.blocks.filter((b) => kept(middle(b.ring))) };
}

/** The strokes of a unit's doors and windows, the long and the short: a pane of glass is drawn as lines along its wall, a balustrade as a row of ticks. */
const strokes = new WeakMap<LibraryUnit, { long: [number, number, number, number][]; ticks: P[] }>();
function strokesOf(u: LibraryUnit): { long: [number, number, number, number][]; ticks: P[] } {
  const had = strokes.get(u);
  if (had) return had;
  const out = { long: [] as [number, number, number, number][], ticks: [] as P[] };
  for (const s of shapesOf(u.lines)) {
    const m = s.closed ? s.pts.length : s.pts.length - 1;
    for (let i = 0; i < m; i++) {
      const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l >= 0.25) out.long.push([a[0], a[1], b[0], b[1]]); else if (l < 0.12) out.ticks.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    }
  }
  strokes.set(u, out);
  return out;
}
/** What a wall is along a line of a building's outside, by a unit's own drawing of it. */
export const SKIN = { none: 0, wall: 1, window: 2, loggia: 3, open: 4 } as const;
/** How far behind a building's line a type's glass is still its facade's (a ledge before a window), not a door at the back of a loggia, metres. */
export const SKIN_BACK_M = 1.5;
/** How far in from a building's line a balcony's back is looked for (the wall or the glass of the room behind it), metres. */
export const SKIN_DEEP_M = 4.5;
/** How many ticks a metre of a balustrade is drawn with, at the least: a window's frame has a few at its ends. */
const BALUSTRADE_TICKS = 18;
/** A balustrade read along a side a type has a neighbour on: the stretch its ticks are counted over, metres, the share of a balustrade's ticks that stretch must hold, and the shortest run of it that is a loggia's edge, metres. */
const BLIND_RAIL = { window: 0.5, share: 0.5, least: 0.9 };
/**
 * What a unit's own drawing has along a line of a building's outside (a to b in the unit's metres, the building
 * lying to `inward` of it), read at `n` places along it: none where the line is not the unit's, wall where its wall
 * stands within `skin` of its own outer line, loggia where a balustrade runs along it (a row of ticks: a balcony's
 * edge), window where it is glazed (lines of its doors and windows run along the opening), and open where nothing
 * of the unit is drawn there (its facade stands back from the line). The building's line and the unit's own are
 * not quite one (a plate is not quite the rectangle its floor is planned on): the unit is read along its own outer
 * line on that side, where the building's runs within `snap` of it. A type opens to its facade, and a corner type
 * to the side it says it is open on: its other sides it draws for a neighbour or a corridor, with half a wall or
 * none, and where one of them is a building's outside it is wall.
 */
export function unitSkin(u: LibraryUnit, a: [number, number], b: [number, number], inward: [number, number], n: number, skin = 0.3, snap = 0.8, back?: number[], deep?: number[]): number[] {
  const p = prepare(u), out = new Array<number>(n).fill(SKIN.none);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(len > 0) || n < 1) return out;
  const ex = (b[0] - a[0]) / len, ey = (b[1] - a[1]) / len, step = len / n;
  const x0 = Math.min(0, u.box[0]), x1 = Math.max(u.w, u.box[2]), y0 = Math.min(0, u.box[1]), y1 = Math.max(u.d, u.box[3]);
  // (the line runs along the unit's x, its facade or its corridor side, or along its y, a side of it)
  const alongX = Math.abs(ex) >= Math.abs(ey), inn = Math.sign(alongX ? inward[1] : inward[0]) || 1;
  const line = alongX ? (inn < 0 ? y1 : y0) : (inn < 0 ? x1 : x0), lo = alongX ? x0 : y0, hi = alongX ? x1 : y1, e = alongX ? ex : ey, from = alongX ? a[0] : a[1];
  const near = p.walls.flatMap((pg) => pg.map((ring) => ({ ring, bx: [Math.min(...ring.map((q) => q[0])), Math.min(...ring.map((q) => q[1])), Math.max(...ring.map((q) => q[0])), Math.max(...ring.map((q) => q[1]))] })));
  const walled = (x: number, y: number): boolean => {
    let inside2 = false;
    for (const w of near) if (x >= w.bx[0] && x <= w.bx[2] && y >= w.bx[1] && y <= w.bx[3] && inside([x, y], w.ring)) inside2 = !inside2;
    return inside2;
  };
  const depths = [0.03, 0.08, 0.15, 0.22].filter((s) => s < skin);
  // (a side the type does not open to: its corridor's, unless it runs through; a side it has a neighbour on)
  const blind = alongX ? inn > 0 && u.aspect !== 'through' : !(u.open ?? []).includes(inn > 0 ? 'left' : 'right');
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * step, mx = a[0] + ex * t, my = a[1] + ey * t, run = alongX ? mx : my, across = alongX ? my : mx;
    if (Math.abs(across - line) > snap || run < lo - 0.02 || run > hi + 0.02) continue;
    out[i] = depths.some((s) => (alongX ? walled(run, line + inn * s) : walled(line + inn * s, run))) ? SKIN.wall : SKIN.open;
  }
  // an opening is a balcony's edge where a balustrade's ticks run along it, and glazed where glass runs along the most of it
  const sk = strokesOf(u), tOf = (r: number) => (r - from) / e, off = (q: P) => ((alongX ? q[1] : q[0]) - line) * inn;
  const ticks = sk.ticks.filter((q) => off(q) >= -0.15 && off(q) <= skin + 0.15).map((q) => tOf(alongX ? q[0] : q[1]));
  if (blind) {
    // Such a side is wall where it is a building's outside, but for the end of a balcony (Z. 2026-12, of a balcony
    // at a building's corner shut by a wall along its end: "can you draw the lodgia all around?"). A type draws the
    // balustrade its balcony has toward a neighbour as it draws the one on its facade, a row of ticks: where they
    // run along the side, with no wall of the type's own beside them, the side is the loggia's, open over its
    // balustrade. A few ticks (a frame's) are not a balustrade, and a stretch too short to stand on is wall.
    const railed = (t: number) => ticks.filter((q) => Math.abs(q - t) <= BLIND_RAIL.window / 2).length >= BALUSTRADE_TICKS * BLIND_RAIL.window * BLIND_RAIL.share;
    for (let i = 0; i < n; i++) if (out[i] !== SKIN.none) out[i] = out[i] === SKIN.open && railed((i + 0.5) * step) ? SKIN.loggia : SKIN.wall;
    for (let i = 0; i < n; i++) {
      if (out[i] !== SKIN.loggia) continue;
      let j = i;
      while (j + 1 < n && out[j + 1] === SKIN.loggia) j++;
      if ((j - i + 1) * step < BLIND_RAIL.least) for (let k = i; k <= j; k++) out[k] = SKIN.wall;
      i = j;
    }
    return out;
  }
  const glass = sk.long.map(([gx0, gy0, gx1, gy1]) => {
    const along = alongX ? Math.abs(gx1 - gx0) : Math.abs(gy1 - gy0), cross = alongX ? Math.abs(gy1 - gy0) : Math.abs(gx1 - gx0), o = off([(gx0 + gx1) / 2, (gy0 + gy1) / 2]);
    if (cross > 0.12 * along || o < -0.12 || o > skin + 0.12) return null;
    const t0 = tOf(alongX ? gx0 : gy0), t1 = tOf(alongX ? gx1 : gy1);
    return [Math.min(t0, t1), Math.max(t0, t1)] as [number, number];
  }).filter((g): g is [number, number] => !!g);
  for (let i = 0; i < n; i++) {
    if (out[i] !== SKIN.open) continue;
    let j = i;
    while (j + 1 < n && out[j + 1] === SKIN.open) j++;
    const t0 = i * step, t1 = (j + 1) * step;
    let lit = 0;
    for (let k = i; k <= j; k++) { const t = (k + 0.5) * step; if (glass.some((g) => t >= g[0] && t <= g[1])) lit++; }
    const kind = ticks.filter((t) => t >= t0 && t <= t1).length >= BALUSTRADE_TICKS * (t1 - t0) ? SKIN.loggia : lit >= 0.5 * (j - i + 1) ? SKIN.window : SKIN.open;
    for (let k = i; k <= j; k++) out[k] = kind;
    // (an open stretch with glass a little way behind it: the type's facade stands back there, behind a ledge, its
    // balcony standing out past it; how far back, for whoever draws the glass standing. Glass is a pane drawn with
    // its two faces, two lines a few centimetres apart: one line alone is a door's leaf, or a shelf)
    if (kind === SKIN.open && back) {
      const deep = sk.long.map(([gx0, gy0, gx1, gy1]) => {
        const along = alongX ? Math.abs(gx1 - gx0) : Math.abs(gy1 - gy0), cross = alongX ? Math.abs(gy1 - gy0) : Math.abs(gx1 - gx0), o = off([(gx0 + gx1) / 2, (gy0 + gy1) / 2]);
        if (cross > 0.12 * along || o <= skin + 0.12 || o > SKIN_BACK_M) return null;
        const g0 = tOf(alongX ? gx0 : gy0), g1 = tOf(alongX ? gx1 : gy1);
        return { t0: Math.min(g0, g1), t1: Math.max(g0, g1), o };
      }).filter((g): g is { t0: number; t1: number; o: number } => !!g);
      const at: number[] = [];
      for (let k = i; k <= j; k++) {
        const t = (k + 0.5) * step, hit = deep.filter((g) => t >= g.t0 && t <= g.t1).map((g) => g.o).sort((p, q) => p - q);
        at.push(hit.find((o, h) => h + 1 < hit.length && hit[h + 1] - o < 0.15) ?? 0);
      }
      const found = at.filter((o) => o > 0).sort((p, q) => p - q);
      // (one line for the stretch, the one the most of its glass stands on: a pane's frame is a few lines, a few centimetres apart)
      if (found.length) { const o = found[Math.floor(found.length / 2)]; for (let k = i; k <= j; k++) if (at[k - i] > 0 && Math.abs(at[k - i] - o) < 0.3) back[k] = o; }
    }
    // (how deep a balcony is behind its edge: from the line in to the first of the type's walls or panes of glass
    // that stands across the way, for whoever turns the balcony round a corner of the building)
    if (deep && kind !== SKIN.window) {
      const panes = sk.long.map(([gx0, gy0, gx1, gy1]) => {
        const along = alongX ? Math.abs(gx1 - gx0) : Math.abs(gy1 - gy0), cross = alongX ? Math.abs(gy1 - gy0) : Math.abs(gx1 - gx0), o = off([(gx0 + gx1) / 2, (gy0 + gy1) / 2]);
        if (along < 0.6 || cross > 0.12 * along || o <= skin + 0.12 || o > SKIN_DEEP_M) return null;
        const g0 = tOf(alongX ? gx0 : gy0), g1 = tOf(alongX ? gx1 : gy1);
        return { t0: Math.min(g0, g1), t1: Math.max(g0, g1), o };
      }).filter((g): g is { t0: number; t1: number; o: number } => !!g);
      for (let k = i; k <= j; k++) {
        const t = (k + 0.5) * step, run = from + e * t;
        let wall = 0;
        for (let s = skin + 0.1; s <= SKIN_DEEP_M && !wall; s += 0.1) if (alongX ? walled(run, line + inn * s) : walled(line + inn * s, run)) wall = s;
        const pane = Math.min(...panes.filter((g) => t >= g.t0 && t <= g.t1).map((g) => g.o), Infinity);
        deep[k] = Math.min(wall || Infinity, pane) === Infinity ? 0 : Math.min(wall || Infinity, pane);
      }
    }
    i = j;
  }
  return out;
}

const notches = new WeakMap<LibraryUnit, { x0: number; x1: number; d: number } | null>();
/**
 * The stretch of corridor a type holds inside its module: a corner type drawn round the end of a corridor is set
 * out from the corridor's far side, so its module holds the corridor's last stretch, between the corridor's line
 * and the wall its door is in, and the rest of it reaches across to close the corridor's end. Read from its walls:
 * a run along the corridor's side of the module, from the side the type stands against its neighbour on (where
 * the corridor comes from), with no wall within 0.6 m of the line; `d` is how far back its wall then stands. Null
 * where a type has none: its corridor's wall runs the length of its module.
 */
export function unitNotch(u: LibraryUnit): { x0: number; x1: number; d: number } | null {
  if (notches.has(u)) return notches.get(u) ?? null;
  let got: { x0: number; x1: number; d: number } | null = null;
  if (u.aspect !== 'through') {
    const walls = prepare(u).walls, step = 0.1, n = Math.floor(u.w / step), from = Math.min(0, u.box[1]) + 0.02;
    const hit = (p: P) => walls.some((pg) => inside(p, pg[0]) && !pg.slice(1).some((h) => inside(p, h)));
    // (the first wall from the corridor's line, at each place along it)
    const first = Array.from({ length: n }, (_, i) => { for (let y = from; y <= 3; y += 0.05) if (hit([(i + 0.5) * step, y])) return y; return Infinity; });
    for (const left of [true, false]) {
      if ((u.open ?? []).includes(left ? 'left' : 'right')) continue;
      let c = 0;
      while (c < n && first[left ? c : n - 1 - c] >= 0.6) c++;
      // (a door's width of it is a door; all of it is a type whose corridor wall the sheet does not draw)
      if (c * step < 1.2 || c === n) continue;
      const back = (left ? first.slice(0, c) : first.slice(n - c)).filter((y) => Number.isFinite(y)).sort((a, b) => a - b);
      if (!back.length) continue;
      got = left ? { x0: 0, x1: c * step, d: back[Math.floor(back.length / 2)] } : { x0: u.w - c * step, x1: u.w, d: back[Math.floor(back.length / 2)] };
      break;
    }
  }
  notches.set(u, got);
  return got;
}
/** A type's own ground, a ring in its metres: its module, to as far as it reaches, less the stretch of corridor it holds. */
export function unitGround(u: LibraryUnit): [number, number][] {
  const reach = unitReach(u), nt = unitNotch(u);
  if (!nt) return [[0, 0], [u.w, 0], [u.w, reach], [0, reach]];
  return nt.x0 <= 0 ? [[nt.x1, 0], [u.w, 0], [u.w, reach], [0, reach], [0, nt.d], [nt.x1, nt.d]] : [[0, 0], [nt.x0, 0], [nt.x0, nt.d], [u.w, nt.d], [u.w, reach], [0, reach]];
}

/** What of a unit stays on its floor: paths in the unit's metres, for one symbol set by a matrix wherever the unit stands. */
export function unitFloor(u: LibraryUnit): { lines: string; rest: string } {
  const p = prepare(u);
  return { lines: p.lines, rest: p.rest };
}

/** How a unit is seen where it stands: the page's millimetres a metre of its x, of its y and of its height make. */
export interface UnitView { ux: number; uy: number; vx: number; vy: number; up: number }
export interface UnitInks {
  wall: string; shade: string; cut: string; line: string; block: string; blockShade: string; mark: string;
  /** The outline of what stands (joinery, furniture), where it is not the walls' line. */
  blockLine?: string;
  /** A thing's own colours by what it is (a chair, a bed, a counter): its top, its side to the light, its side turned from it, and the lines on its top where they are not `mark`. Unset, or for a thing it does not answer for, `block` and `blockShade`. */
  blockOf?: (kind: string | undefined) => { top: string; lit: string; shade: string; mark?: string } | undefined;
}
export const UNIT_INKS: UnitInks = { wall: '#ffffff', shade: '#e4e4e4', cut: '#111111', line: '#111111', block: '#ffffff', blockShade: '#dcdcdc', mark: '#6a6a6a' };

/** A piece of what stands in a unit: the solids it is, in the unit's metres, for what is drawn before what, and how it is drawn. */
interface Piece { blocks: Solid[]; svg: string }
/** How thick a run of a wall's faces is taken to be behind the face, for what is drawn before what, metres: thin, so it meets nothing that stands in the room, and as much short of each end, so two runs that meet at a corner do not hold each other. */
const FACE_M = 0.01;

/**
 * What stands in a unit, drawn about the corner of its module in the page's millimetres: the faces of its walls
 * and its blocks that are turned to the eye, each after what stands behind it (occlusion.ts), then the cut tops of
 * its walls. `cutId`, where given, names the cuts made where two pieces hold each other (each id it starts unique
 * in the page); with none, no cut is made.
 */
export function unitSolids(u: LibraryUnit, view: UnitView, inks: UnitInks = UNIT_INKS, cutM = UNIT_CUT_M, penMm = 0.06, keep?: [number, number][][][], cutId?: string): string {
  const { pieces, stands, v, tops } = unitPieces(u, view, inks, cutM, penMm, keep);
  const ord = standingOrder(stands, v, { cuts: !!cutId });
  const drawn = ord.order.map((i) => { const bx = ord.boxes[i], m = penMm + 0.2; return cutId ? wrapCut(pieces[i].svg, ord.hide[i], bx && { x0: bx.x0 - m, y0: bx.y0 - m, x1: bx.x1 + m, y1: bx.y1 + m }, `${cutId}-${i}`) : pieces[i].svg; });
  return `<g stroke="${inks.line}" stroke-width="${penMm}" stroke-linejoin="round">${drawn.join('')}<path d="${tops}" fill="${inks.cut}" fill-rule="evenodd"/></g>`;
}
/** What stands in a unit as the solids it is (each piece unitSolids draws), and the order and cuts it is drawn in: for a check against the true lines of sight. */
export function unitOrder(u: LibraryUnit, view: UnitView, cutM = UNIT_CUT_M, keep?: [number, number][][][]): { stands: Stand[]; order: number[]; hide: (Region | null)[] } {
  const { stands, v } = unitPieces(u, view, UNIT_INKS, cutM, 0.06, keep), ord = standingOrder(stands, v);
  return { stands, order: ord.order, hide: ord.hide };
}
function unitPieces(u: LibraryUnit, view: UnitView, inks: UnitInks, cutM: number, penMm: number, keep?: [number, number][][][]): { pieces: Piece[]; stands: Stand[]; v: View; tops: string } {
  const whole = prepare(u), p = keep ? within(whole, keep) : { walls: whole.thin, blocks: whole.blocks }, { ux, uy, vx, vy, up } = view, turned = Math.sign(ux * vy - uy * vx) || 1;
  const g = (q: P): P => [q[0] * ux + q[1] * vx, q[0] * uy + q[1] * vy];
  const f = (v: number) => String(+v.toFixed(2));
  const pieces: Piece[] = [];
  /**
   * The faces of a ring that are turned to the eye, in runs: the ground runs down the page toward the eye, so a face
   * is seen where the solid lies up the page of its edge; faces that run on from one another and are lit alike (the
   * chords of a round table, of a curved wall) are one run, drawn as one face with a line at its two ends only.
   * `src`, the run in the unit's metres.
   */
  const runs = (ring: P[], solidLeft: boolean, h: number): { pts: P[]; src: P[]; lit: boolean }[] => {
    const side = turned * (solidLeft ? 1 : -1), rg = ring.map(g), n = rg.length, out: { pts: P[]; src: P[]; lit: boolean }[] = [];
    if (h <= 0 || n < 3) return out;
    const lits = rg.map((a, i): boolean | null => { const b = rg[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1]; return Math.abs(ex) < 1e-4 || ex * side >= 0 ? null : ey * Math.sign(ex) > 0; });
    /** Whether a face runs on into the next: both seen, lit alike, and the outline turning little between them. */
    const on = (i: number): boolean => {
      const j = (i + 1) % n;
      if (lits[i] === null || lits[i] !== lits[j]) return false;
      const a = ring[i], b = ring[j], c = ring[(j + 1) % n], ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by = c[1] - b[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      return la > 0 && lb > 0 && ax * bx + ay * by > 0 && Math.abs(ax * by - ay * bx) < WALL_PLAIN.turn * la * lb;
    };
    let start = 0;
    while (start < n && on((start + n - 1) % n)) start++;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n, lit = lits[i], last = out[out.length - 1];
      if (lit === null) continue;
      if (k > 0 && last && on((i + n - 1) % n)) { last.pts.push(rg[(i + 1) % n]); last.src.push(ring[(i + 1) % n]); } else out.push({ pts: [rg[i], rg[(i + 1) % n]], src: [ring[i], ring[(i + 1) % n]], lit });
    }
    return out;
  };
  /** A run of faces as one face: its foot `z0` over the floor, its head `h` over it. All its faces are turned to the eye, so it runs one way across the page. */
  const faceD = (pts: P[], h: number, z0 = 0) => `M${pts.map((q) => `${f(q[0])},${f(q[1] - z0)}`).join('L')}L${pts.slice().reverse().map((q) => `${f(q[0])},${f(q[1] - h)}`).join('L')}Z`;
  /** A run of a wall's faces as the solid it fronts: each face a thin slab just behind it, toward the wall (FACE_M). */
  const slabs = (src: P[], solidLeft: boolean): Solid[] => src.slice(0, -1).flatMap((a, i) => {
    const b = src[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) return [];
    const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, s = solidLeft ? 1 : -1, nx = -ey * s * FACE_M, ny = ex * s * FACE_M, cut = L > 4 * FACE_M ? FACE_M : 0;
    const a1: P = [a[0] + ex * cut, a[1] + ey * cut], b1: P = [b[0] - ex * cut, b[1] - ey * cut];
    return [{ rings: [[a1, b1, [b1[0] + nx, b1[1] + ny], [a1[0] + nx, a1[1] + ny]].map(([x, y]) => ({ x, y }))], z0: 0, z1: cutM }];
  });
  const H = cutM * up;
  for (const pg of p.walls) pg.forEach((ring, ri) => {
    const solidLeft = (signedArea(ring) > 0) === (ri === 0);
    for (const run of runs(ring, solidLeft, H)) pieces.push({ blocks: slabs(run.src, solidLeft), svg: `<path d="${faceD(run.pts, H)}" fill="${run.lit ? inks.wall : inks.shade}"/>` });
  });
  for (const b of p.blocks) {
    if (b.z0 >= cutM - 1e-6) continue;
    // (a thing on legs is clear of the floor: its faces start at its foot, its legs are lines from the floor to it)
    const rg = b.ring.map(g), h = Math.min(b.h, cutM) * up, z0 = b.z0 * up;
    const far = (pts: P[]) => pts[0][1] + pts[pts.length - 1][1];
    const sides = runs(b.ring, signedArea(b.ring) > 0, h).sort((s, t) => far(s.pts) - far(t.pts));
    const top = `M${rg.map((q) => `${f(q[0])},${f(q[1] - h)}`).join('L')}Z`;
    const marks = b.marks.map((s) => `M${s.pts.map(g).map((q) => `${f(q[0])},${f(q[1] - h)}`).join('L')}${s.closed ? 'Z' : ''}`).join('');
    const legs = (b.legs ?? []).map(g).sort((s, t) => s[1] - t[1]).map((q) => `M${f(q[0])},${f(q[1])}V${f(q[1] - z0)}`).join('');
    // (a thing's legs are lines: where nothing has an outline they are drawn in the thing's own shade)
    const noLine = (inks.blockLine ?? inks.line) === 'none';
    const own = inks.blockOf?.(b.kind), inkTop = own?.top ?? inks.block, inkLit = own?.lit ?? inks.block, inkShade = own?.shade ?? inks.blockShade;
    // (as solids: the thing from its foot to its top, and each of its legs a post from the floor to its foot, so a
    // chair pushed under a table's top stands under it, and in front of its legs)
    const zTop = Math.min(b.h, cutM), post = FURNITURE_M.leg / 2;
    const blocks: Solid[] = [{ rings: [b.ring.map(([x, y]) => ({ x, y }))], z0: b.z0, z1: zTop }, ...(b.z0 > 1e-6 ? (b.legs ?? []).map(([x, y]): Solid => ({ rings: [[{ x: x - post, y: y - post }, { x: x + post, y: y - post }, { x: x + post, y: y + post }, { x: x - post, y: y + post }]], z0: 0, z1: b.z0 })) : [])];
    pieces.push({ blocks,
      svg: `<g${inks.blockLine ? ` stroke="${inks.blockLine}"` : ''} stroke-width="${+(penMm * 0.8).toFixed(3)}">${legs ? `<path d="${legs}" fill="none"${noLine ? ` stroke="${inkShade}"` : ''}/>` : ''}${sides.map((s) => `<path d="${faceD(s.pts, h, z0)}" fill="${s.lit ? inkLit : inkShade}"/>`).join('')}`
        + `<path d="${top}" fill="${inkTop}"/>${marks ? `<path d="${marks}" fill="none" stroke="${own?.mark ?? inks.mark}"/>` : ''}</g>` });
  }
  // the order: each piece after every piece it stands in front of, as the solids they are, seen as the page sees
  // the unit; the farther first where nothing decides (occlusion.ts)
  const v = viewOfAffine(ux, uy, vx, vy, up), depth = (q: { x: number; y: number }) => q.x * v.w.x + q.y * v.w.y;
  const mid = (bs: Solid[]) => { const pts = bs.flatMap((bk) => bk.rings[0]), n = pts.length || 1; return { x: pts.reduce((t, q) => t + q.x, 0) / n, y: pts.reduce((t, q) => t + q.y, 0) / n }; };
  const stands = pieces.map((pc): Stand => ({ blocks: pc.blocks, key: depth(mid(pc.blocks)), pen: penMm / 2 }));
  const tops = p.walls.map((pg) => pg.map((ring) => `M${ring.map(g).map((q) => `${f(q[0])},${f(q[1] - H)}`).join('L')}Z`).join('')).join('');
  return { pieces, stands, v, tops };
}

/** A plain box standing on the floor (the lifts and stairs; the walls round an apartment the library has no type for), as a unit's walls stand: its faces turned to the eye, then its top. */
export function boxSolids(rings: [number, number][][], view: UnitView, top: string, inks: UnitInks = UNIT_INKS, cutM = UNIT_CUT_M): string {
  const fake = { walls: rings.map((r) => `M${r.map((q) => `${q[0]},${q[1]}`).join('L')}Z`).join(''), lines: '', fit: '', fur: '' } as LibraryUnit;
  return unitSolids(fake, view, { ...inks, cut: top }, cutM);
}
