// A unit of the office's library drawn as space, not as a plan laid on a slab (Z. 2026-12, of the library's plans
// set flat on each tier's floor, with two cut-away axonometrics beside them: "it has to be a bit more complicated
// than drawing on slab. Make it really axonometric spaces").
//
// The storey is cut a little over its floor and looked into. A unit's walls stand to the cut, their faces pale and
// their cut tops black; what is built in (benches, robes) and what is loose (beds, sofas, tables) stand as low
// blocks with their own linework on top; doors, windows and rugs stay on the floor. The library holds plans, not
// models, so a height is a kind's, not a thing's: a wall to the cut, joinery to a bench, furniture to a seat.
//
// Everything stands on one floor and is seen from one side, so what hides what is settled on the ground: of two
// things that share a line of sight, the one nearer the eye is drawn later. That order has no cycles among things
// that do not cross, so the pieces (each face of a wall, each block) are sorted by it, pair by pair; the walls'
// tops, the highest things there are, go last.

import * as polyclip from 'polyclip-ts';
import type { LibraryUnit } from '../lib/unitLibrary.js';

type P = [number, number];
interface Shape { pts: P[]; closed: boolean }

/** How high the storey is cut over its floor, and how high a kind of thing stands, metres. */
export const UNIT_CUT_M = 1.2;
const JOINERY_M = 0.9, SEAT_M = 0.45;
/** What stands and what stays on the floor: a closed outline between these areas is a block, m². A rug or a room's outline is larger; a tap or a handle smaller. */
const BLOCK_SQM = { min: 0.1, max: 4.5, bench: 0.55, table: 0.8 };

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
const signedArea = (r: P[]): number => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const middle = (r: P[]): P => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
function inside(p: P, r: P[]): boolean {
  let inn = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
  }
  return inn;
}
const dOf = (shapes: Shape[]): string => shapes.map((s) => `M${s.pts.map((p) => `${+p[0].toFixed(2)},${+p[1].toFixed(2)}`).join('L')}${s.closed ? 'Z' : ''}`).join('');

type Source = 'lines' | 'fit' | 'fur';
interface Block { ring: P[]; h: number; marks: Shape[]; of: Source }
interface Prepared {
  /** The unit's walls as one mass: polygons, each its outer ring and its holes, metres. */
  walls: P[][][];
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
  // what stands: the closed outlines of a thing's size, the largest first; one that lies in another is drawn on it
  // (the layer the doors and windows are drawn on also holds what stands on a balcony, a table and its chairs: of
  // its closed outlines only those of a table's size stand)
  const blocks: Block[] = [], loose: (Shape & { of: Source })[] = [];
  const from = (of: Source, d: string, height: (sqm: number) => number, max = BLOCK_SQM.max) => {
    for (const s of shapesOf(d)) {
      const sqm = s.closed ? Math.abs(signedArea(s.pts)) : 0;
      if (s.closed && sqm >= BLOCK_SQM.min && sqm <= max) blocks.push({ ring: s.pts, h: height(sqm), marks: [], of });
      else loose.push({ ...s, of });
    }
  };
  from('fit', u.fit, (sqm) => (sqm >= BLOCK_SQM.bench ? JOINERY_M : SEAT_M));
  from('fur', u.fur, () => SEAT_M);
  from('lines', u.lines, () => SEAT_M, BLOCK_SQM.table);
  blocks.sort((a, b) => Math.abs(signedArea(b.ring)) - Math.abs(signedArea(a.ring)));
  const standing: Block[] = [];
  for (const b of blocks) {
    const c = middle(b.ring), on = standing.find((s) => s.of === b.of && inside(c, s.ring) && Math.abs(signedArea(b.ring)) < 0.6 * Math.abs(signedArea(s.ring)));
    if (on) on.marks.push({ pts: b.ring, closed: true }); else standing.push(b);
  }
  const rest: Shape[] = [], lines: Shape[] = [];
  for (const s of loose) {
    const c = s.pts[Math.floor(s.pts.length / 2)], on = standing.find((b) => b.of === s.of && (inside(c, b.ring) || inside(middle(s.pts), b.ring)));
    if (on) on.marks.push(s); else (s.of === 'lines' ? lines : rest).push(s);
  }
  const done: Prepared = { walls, blocks: standing, lines: dOf(lines), rest: dOf(rest) };
  prepared.set(u, done);
  return done;
}

/** What of a unit stays on its floor: paths in the unit's metres, for one symbol set by a matrix wherever the unit stands. */
export function unitFloor(u: LibraryUnit): { lines: string; rest: string } {
  const p = prepare(u);
  return { lines: p.lines, rest: p.rest };
}

/** How a unit is seen where it stands: the page's millimetres a metre of its x, of its y and of its height make. */
export interface UnitView { ux: number; uy: number; vx: number; vy: number; up: number }
export interface UnitInks { wall: string; shade: string; cut: string; line: string; block: string; blockShade: string; mark: string }
export const UNIT_INKS: UnitInks = { wall: '#ffffff', shade: '#e4e4e4', cut: '#111111', line: '#111111', block: '#ffffff', blockShade: '#dcdcdc', mark: '#6a6a6a' };

interface Piece { x0: number; x1: number; y0: number; y1: number; h: number; cy: number; at: (x: number) => [number, number]; svg: string }

/**
 * What stands in a unit, drawn about the corner of its module in the page's millimetres: the faces of its walls
 * and its blocks that are turned to the eye, the further first, then the cut tops of its walls.
 */
export function unitSolids(u: LibraryUnit, view: UnitView, inks: UnitInks = UNIT_INKS, cutM = UNIT_CUT_M, penMm = 0.06): string {
  const p = prepare(u), { ux, uy, vx, vy, up } = view, turned = Math.sign(ux * vy - uy * vx) || 1;
  const g = (q: P): P => [q[0] * ux + q[1] * vx, q[0] * uy + q[1] * vy];
  const f = (v: number) => String(+v.toFixed(2));
  const pieces: Piece[] = [];
  /** The faces of a ring that are turned to the eye: the ground runs down the page toward it, so a face is seen where the solid lies up the page of its edge. */
  const faces = (ring: P[], solidLeft: boolean, h: number, each: (a: P, b: P, lit: boolean) => void) => {
    const side = turned * (solidLeft ? 1 : -1), rg = ring.map(g);
    rg.forEach((a, i) => {
      const b = rg[(i + 1) % rg.length], ex = b[0] - a[0], ey = b[1] - a[1];
      if (Math.abs(ex) < 1e-4 || ex * side >= 0 || h <= 0) return;
      each(a, b, ey * Math.sign(ex) > 0);
    });
  };
  const H = cutM * up;
  for (const pg of p.walls) pg.forEach((ring, ri) => {
    const solidLeft = (signedArea(ring) > 0) === (ri === 0);
    faces(ring, solidLeft, H, (a, b, lit) => {
      const lo = a[0] < b[0] ? a : b, hi = a[0] < b[0] ? b : a;
      pieces.push({ x0: lo[0], x1: hi[0], y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), h: H, cy: (a[1] + b[1]) / 2,
        at: (x) => { const t = (x - lo[0]) / (hi[0] - lo[0]), y = lo[1] + (hi[1] - lo[1]) * t; return [y, y]; },
        svg: `<path d="M${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}L${f(b[0])},${f(b[1] - H)}L${f(a[0])},${f(a[1] - H)}Z" fill="${lit ? inks.wall : inks.shade}"/>` });
    });
  });
  for (const b of p.blocks) {
    const rg = b.ring.map(g), h = Math.min(b.h, cutM) * up, xs = rg.map((q) => q[0]), ys = rg.map((q) => q[1]);
    const sides: { a: P; b: P; lit: boolean }[] = [];
    faces(b.ring, signedArea(b.ring) > 0, h, (a, c, lit) => sides.push({ a, b: c, lit }));
    sides.sort((s, t) => (s.a[1] + s.b[1]) - (t.a[1] + t.b[1]));
    const top = `M${rg.map((q) => `${f(q[0])},${f(q[1] - h)}`).join('L')}Z`;
    const marks = b.marks.map((s) => `M${s.pts.map(g).map((q) => `${f(q[0])},${f(q[1] - h)}`).join('L')}${s.closed ? 'Z' : ''}`).join('');
    pieces.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), h, cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      at: (x) => {
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < rg.length; i++) {
          const a = rg[i], c = rg[(i + 1) % rg.length];
          if ((a[0] - x) * (c[0] - x) > 0 || a[0] === c[0]) continue;
          const y = a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0]);
          lo = Math.min(lo, y); hi = Math.max(hi, y);
        }
        return lo <= hi ? [lo, hi] : [Math.min(...ys), Math.max(...ys)];
      },
      svg: `<g stroke-width="${+(penMm * 0.8).toFixed(3)}">${sides.map((s) => `<path d="M${f(s.a[0])},${f(s.a[1])}L${f(s.b[0])},${f(s.b[1])}L${f(s.b[0])},${f(s.b[1] - h)}L${f(s.a[0])},${f(s.a[1] - h)}Z" fill="${s.lit ? inks.block : inks.blockShade}"/>`).join('')}`
        + `<path d="${top}" fill="${inks.block}"/>${marks ? `<path d="${marks}" fill="none" stroke="${inks.mark}"/>` : ''}</g>` });
  }
  // the order: of two pieces that share a line of sight, the one further up the page (further from the eye) first
  const n = pieces.length, after: number[][] = Array.from({ length: n }, () => []), waits = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const A = pieces[i], B = pieces[j], xa = Math.max(A.x0, B.x0), xb = Math.min(A.x1, B.x1);
    if (xb - xa < 0.02 || A.y1 < B.y0 - B.h - 0.01 || B.y1 < A.y0 - A.h - 0.01) continue;
    const xm = (xa + xb) / 2, [al, ah] = A.at(xm), [bl, bh] = B.at(xm);
    const first = ah <= bl + 0.005 ? i : bh <= al + 0.005 ? j : al + ah === bl + bh ? -1 : al + ah < bl + bh ? i : j;
    if (first < 0) continue;
    const second = first === i ? j : i;
    after[first].push(second); waits[second]++;
  }
  const order: number[] = [], left = new Set<number>(pieces.map((_, i) => i));
  while (left.size) {
    let pick = -1, free = false;
    for (const i of left) {
      const ok = waits[i] === 0;
      if (pick < 0 || (ok && !free) || (ok === free && pieces[i].cy < pieces[pick].cy)) { pick = i; free = ok; }
    }
    left.delete(pick); order.push(pick);
    for (const j of after[pick]) waits[j]--;
  }
  const tops = p.walls.map((pg) => pg.map((ring) => `M${ring.map(g).map((q) => `${f(q[0])},${f(q[1] - H)}`).join('L')}Z`).join('')).join('');
  return `<g stroke="${inks.line}" stroke-width="${penMm}" stroke-linejoin="round">${order.map((i) => pieces[i].svg).join('')}<path d="${tops}" fill="${inks.cut}" fill-rule="evenodd"/></g>`;
}

/** A plain box standing on the floor (the lifts and stairs; the walls round an apartment the library has no type for), as a unit's walls stand: its faces turned to the eye, then its top. */
export function boxSolids(rings: [number, number][][], view: UnitView, top: string, inks: UnitInks = UNIT_INKS, cutM = UNIT_CUT_M): string {
  const fake = { walls: rings.map((r) => `M${r.map((q) => `${q[0]},${q[1]}`).join('L')}Z`).join(''), lines: '', fit: '', fur: '' } as LibraryUnit;
  return unitSolids(fake, view, { ...inks, cut: top }, cutM);
}
