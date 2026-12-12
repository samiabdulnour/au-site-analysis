/**
 * What truly stands in front, against what a 3D drawing painted in front: the check of one drawing's record
 * (render/audit.ts: AxoRecord, and the floors page's FloorsRecord over its town). It knows nothing of how the drawing
 * orders what it paints (it does not read render/occlusion.ts): it casts the eye's ray through a fine grid of points
 * of the drawing's box and compares, at each, the thing the ray truly meets first with the thing painted last there
 * (Z. 2026-12, of a tree in the notch of an L-shaped neighbour drawn over the wing in front of it: "the tree here is
 * wrong. the overlaing issues. please try to solve it once for all. its reaccuring").
 *
 *   truth    a prism (a building, what is built, a vehicle's block, a tier, a hedge, a fence) by an exact ray cast
 *            through its extruded footprint z0..z1, holes and all; a tree's trunk as an upright line at its foot, its
 *            crown by the model asked (`crown`: 'card' an upright at its foot, as the drawing stands it; 'disc' square
 *            to the eye at the crown's middle; 'ball' the crown's own round front); a person, a bike, a shrub or a
 *            tuft as an upright at its foot; a hill of Flamingo's busy ground as an upright at the middle of its oval,
 *            as wide as its oval and as high as its dome (what crosses its oval in front of its middle stands before
 *            it, what crosses behind its middle behind it; a fence wholly, by the dome, half an ellipsoid over the
 *            oval, where the fence's line passes the middle: before it where the line passes before the middle and
 *            the fence's top stands above the dome there, behind it where the top is under the dome there or the line
 *            passes behind the middle; a picture whose foot is on its oval before it); on the floors page a
 *            dimension's figure and line on the level of its height, a tier's number on its wall, a lift, a witness or
 *            a foot line upright, each line as stroked, within its cut; a dimension's tick a mark on the end it
 *            measures to: where that end is seen, not hidden by the walls it lies on (a solid within 0.15 m of it),
 *            though half of the tick runs into them; the envelope a tier is built within a faint line under what the
 *            page writes, a dimension over it no fault.
 *   painter  the last thing painted whose drawn shape covers the point, inside its cut where it was cut (`clip`): a
 *            prism's walls and roof as painted, a tree's, a figure's and a plant's own picture as drawn.
 * A point is wrong where the two differ and the truth is nearer than what was painted over it by more than `eps`
 * metres of height along the ray. Within one prism group a farther face painted over a nearer one is a fault too.
 * The wrong points are gathered by pair (the thing in front, the thing wrongly painted over it), each with its area
 * on paper (mm²), its middle and its extent in page millimetres.
 *
 * A pair is `tangled` where neither can be wholly in front of the other: a crown that runs into a solid, or two
 * footprints that overlap at heights they share. A tangled tree and solid are right when the tree is drawn whole on
 * its trunk's side (`trunkSide`: true where it is, false where it is not, null where the line of sight through the
 * trunk meets the footprint on both sides of it or on neither, or the trunk is in it). Two tangled solids have no
 * such leave: each can be cut exactly where the other stands nearer.
 *
 * A fence is seen through: it stands in front, and is painted over what stands behind it, only where it draws, its
 * rails and posts as stroked in its own SVG. Through its panel what stands behind it is seen: a glass's tint and its
 * line, a hill's dome, a tree.
 *
 * The same check as the study's checker (check.mjs), as a library: the same pairs, the same areas, on the same
 * records, with the crown model 'ball' and the defaults.
 */
import type { XY } from '../../src/lib/geo.js';
import type { AxoRecord, FloorsRecord, AuditPrism } from '../../src/render/audit.js';

export type CrownModel = 'ball' | 'disc' | 'card';
export interface OracleOptions {
  /** The grid's pitch on paper, millimetres. */
  step?: number;
  /** How much nearer the truth must be to count, metres of height along the ray. */
  eps?: number;
  /** The least area of a pair to list, mm². */
  min?: number;
  crown?: CrownModel;
  /** Look only within r mm of (x, y) on the page. */
  near?: [number, number, number] | null;
  /** Keep the wrong points of each pair (page mm). */
  points?: boolean;
  /**
   * Millimetres on paper: a point where the thing truly in front was cut, within this of its cut's edge, is not
   * counted. A cut is grown by the half width of the line of what stands in front, and that line covers the rim; the
   * truth here has no lines. And its mirror: a point where a solid is painted over what stands in front of it, within
   * this of the edge of the solid's cut and within the solid's own line of an edge of its own faces (its cut held back
   * there for that line, which covers the point): half the widest stroke the solid's own SVG draws (its record's
   * `drawn`), and HELD_TOL; a solid that records no SVG is let off nothing. 0, the default, counts every point.
   */
  rim?: number;
}
export type Kind = 'building' | 'scheme' | 'tier' | 'vehicle' | 'tree' | 'person' | 'bike' | 'hedge' | 'fence' | 'shrub' | 'tuft' | 'hill' | 'badge' | 'dimFigure' | 'dimLine' | 'lift' | 'witness' | 'envelope' | 'glass';
export type FaultClass = 'standing' | 'planting' | 'annotation' | 'tint';
export interface Pair {
  front: string; frontKind: Kind; over: string; overKind: Kind | 'missing';
  keys?: [number, number]; spans?: [number[] | undefined, number[] | undefined];
  areaMm2: number; at: [number, number]; extent: [number, number, number, number];
  points?: [number, number][];
  class: FaultClass;
  tangled?: boolean;
  trunkSide?: boolean | null;
  /**
   * A glass's tint over a picture (class 'tint'): of all the paper where both are seen, the glass painted once over or
   * once under it and never cut by it, the area it stands in front of the picture and the area it stands behind it
   * (mm²): one paint is right at most over one of the two, and at best wrong over the smaller.
   */
  over2?: { front: number; back: number };
}
export interface FaceFault { item: string; kind: Kind; areaMm2: number; at: [number, number]; extent: [number, number, number, number]; points?: [number, number][] }
export interface DrawingReport {
  id: string; box: AxoRecord['box']; k: number; items: number; ground: number; samples: number; covered: number; step: number; eps: number;
  pairs: Pair[]; faces: FaceFault[]; census: Record<string, { pairs: number; areaMm2: number }>;
}

// ---------- SVG shapes (what the drawing wrote for a tree, a figure, a plant), in the drawing's own units ----------
type Pt = [number, number];
const attrsOf = (s: string) => { const a: Record<string, string> = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a; };
/** An SVG path's sub-paths as point lists: M L H V Q C Z absolute and relative, an arc as a line to its end. */
export function flatten(d: string): { pts: Pt[]; closed: boolean }[] {
  const toks = d.match(/[MLHVQCZAmlhvqcza]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const subs: { pts: Pt[]; closed: boolean }[] = [];
  let cur: { pts: Pt[]; closed: boolean } | null = null, x = 0, y = 0, sx = 0, sy = 0, cmd: string | null = null, i = 0;
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    if (cmd === null) { i++; continue; }
    const c0: string = cmd, rel = c0 === c0.toLowerCase(), C = c0.toUpperCase();
    if (C === 'Z') { if (cur) { cur.closed = true; x = sx; y = sy; } cmd = null; continue; }
    if (C === 'M') { const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0); cur = { pts: [[nx, ny]], closed: false }; subs.push(cur); x = sx = nx; y = sy = ny; cmd = rel ? 'l' : 'L'; continue; }
    if (!cur) { cur = { pts: [[x, y]], closed: false }; subs.push(cur); }
    if (C === 'L') { x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); cur.pts.push([x, y]); }
    else if (C === 'H') { x = num() + (rel ? x : 0); cur.pts.push([x, y]); }
    else if (C === 'V') { y = num() + (rel ? y : 0); cur.pts.push([x, y]); }
    else if (C === 'Q') { const cx = num() + (rel ? x : 0), cy = num() + (rel ? y : 0), ex = num() + (rel ? x : 0), ey = num() + (rel ? y : 0); for (let t = 1; t <= 6; t++) { const u = t / 6; cur.pts.push([(1 - u) ** 2 * x + 2 * (1 - u) * u * cx + u * u * ex, (1 - u) ** 2 * y + 2 * (1 - u) * u * cy + u * u * ey]); } x = ex; y = ey; }
    else if (C === 'C') { const c1x = num() + (rel ? x : 0), c1y = num() + (rel ? y : 0), c2x = num() + (rel ? x : 0), c2y = num() + (rel ? y : 0), ex = num() + (rel ? x : 0), ey = num() + (rel ? y : 0); for (let t = 1; t <= 8; t++) { const u = t / 8, w = 1 - u; cur.pts.push([w ** 3 * x + 3 * w * w * u * c1x + 3 * w * u * u * c2x + u ** 3 * ex, w ** 3 * y + 3 * w * w * u * c1y + 3 * w * u * u * c2y + u ** 3 * ey]); } x = ex; y = ey; }
    else if (C === 'A') { num(); num(); num(); num(); num(); x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); cur.pts.push([x, y]); }
    else i++;
  }
  return subs;
}
type Model = { m: 'plane'; z: number } | { m: 'disc'; p: XY; z: number; crown?: boolean; cx?: number; cy?: number; a?: number; b?: number } | { m: 'column'; p: XY; figure?: boolean; crown?: boolean };
type BB = { x0: number; y0: number; x1: number; y1: number };
type Shape = ({ t: 'poly'; rings: Pt[][] } | { t: 'circle'; cx: number; cy: number; r: number; ring: number } | { t: 'stroke'; pts: Pt[]; hw: number }) & { model: Model; bb?: BB };
/** The shapes of an SVG fragment: filled polygons, discs, stroked lines; `role(tag, attrs)` names each one's depth model (none: not a shape). */
export function shapesOf(svg: string, role: (tag: string, a: Record<string, string>) => Model | null): Shape[] {
  const out: Shape[] = [];
  for (const m of svg.matchAll(/<(line|path|circle|rect|use)\b([^>]*?)\/?>/g)) {
    const tag = m[1], a = attrsOf(m[2]), model = role(tag, a);
    if (!model) continue;
    const sw = a['stroke-width'] && !/@@/.test(a['stroke-width']) ? Number(a['stroke-width']) : 0, stroked = a.stroke !== 'none' && sw > 0;
    const filled = (a.fill ?? '#000') !== 'none';
    if (tag === 'line') out.push({ t: 'stroke', pts: [[+a.x1, +a.y1], [+a.x2, +a.y2]], hw: Math.max(sw, 0.05) / 2, model });
    else if (tag === 'circle') out.push({ t: 'circle', cx: +a.cx, cy: +a.cy, r: +a.r + (stroked ? sw / 2 : 0), ring: !filled ? Math.max(0, +a.r - sw / 2) : 0, model });
    else if (tag === 'rect') { const x = +a.x, y = +a.y, w = +a.width, h = +a.height; out.push({ t: 'poly', rings: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], model }); }
    else if (tag === 'use') {
      // (a stamp at a radius of one, or a figure on its foot: a disc of its scale, or a figure's box)
      const tr = /translate\(([-\d.]+)[ ,]([-\d.]+)\)\s*scale\(([-\d.]+)(?:[ ,]([-\d.]+))?\)/.exec(a.transform ?? '');
      if (!tr) continue;
      const x = +tr[1], y = +tr[2], s = Math.abs(+tr[3]), sy = Math.abs(+(tr[4] ?? tr[3]));
      if ('figure' in model && model.figure) out.push({ t: 'poly', rings: [[[x - 0.3 * s, y], [x + 0.3 * s, y], [x + 0.3 * s, y - 1.85 * sy], [x - 0.3 * s, y - 1.85 * sy]]], model });
      else out.push({ t: 'circle', cx: x, cy: y, r: s, ring: 0, model });
    } else {
      const subs = flatten(a.d ?? '');
      if (filled) out.push({ t: 'poly', rings: subs.filter((sp) => sp.pts.length >= 3).map((sp) => sp.pts), model });
      if (stroked || !filled) for (const sp of subs) if (sp.pts.length >= 2) out.push({ t: 'stroke', pts: sp.closed ? [...sp.pts, sp.pts[0]] : sp.pts, hw: Math.max(sw, 0.05) / 2, model });
    }
  }
  return out;
}

// ---------- geometry ----------
export const inRings = (x: number, y: number, rings: Pt[][]) => { let c = false; for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const inXY = (x: number, y: number, rings: XY[][]) => { let c = false; for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const segD2 = (x: number, y: number, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)); const ex = a[0] + t * dx - x, ey = a[1] + t * dy - y; return ex * ex + ey * ey; };
const bboxOf = (pts: Pt[]): BB => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; };
const signedArea = (rg: XY[]) => { let s = 0; for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; s += u.x * v.y - v.x * u.y; } return s; };
const dSeg = (p: XY, a: XY, b: XY) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y); };
/** Whether two segments cross properly (not merely touch). */
const crosses = (a: XY, b: XY, c: XY, e: XY) => {
  const o = (p: XY, q: XY, r: XY) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, e, a), d2 = o(c, e, b), d3 = o(a, b, c), d4 = o(a, b, e), t = 1e-9;
  return ((d1 > t && d2 < -t) || (d1 < -t && d2 > t)) && ((d3 > t && d4 < -t) || (d3 < -t && d4 > t));
};
/** Whether two footprints (each an outline and its holes) share ground: an edge of one crossing an edge of the other, or a corner of one well inside the other. */
export function footprintsMeet(A: XY[][], B: XY[][], tol = 1e-3): boolean {
  for (const ra of A) for (let i = 0; i < ra.length; i++) for (const rb of B) for (let j = 0; j < rb.length; j++) if (crosses(ra[i], ra[(i + 1) % ra.length], rb[j], rb[(j + 1) % rb.length])) return true;
  const wellIn = (p: XY, R: XY[][]) => inXY(p.x, p.y, R) && R.every((rg) => rg.every((a, i) => dSeg(p, a, rg[(i + 1) % rg.length]) > tol));
  // (a corner inside, or the middle of an edge, where two footprints share corners)
  const probes = (R: XY[][]) => R.flatMap((rg) => rg.flatMap((p, i) => { const q = rg[(i + 1) % rg.length]; return [p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }]; }));
  return probes(A).some((p) => wellIn(p, B)) || probes(B).some((p) => wellIn(p, A));
}
/** Whether the half-line from p along u meets the outline (a convex one). */
const rayMeets = (p: XY, u: XY, rg: XY[]) => rg.some((a, i) => {
  const b = rg[(i + 1) % rg.length], fx = b.x - a.x, fy = b.y - a.y, den = u.x * fy - u.y * fx;
  if (Math.abs(den) < 1e-12) return false;
  const t = ((a.x - p.x) * fy - (a.y - p.y) * fx) / den, s = ((a.x - p.x) * u.y - (a.y - p.y) * u.x) / den;
  return t > 0 && s >= 0 && s <= 1;
});

const PLANT = new Set<Kind | 'missing'>(['hedge', 'fence', 'shrub', 'tuft', 'hill']), NOTE = new Set<Kind | 'missing'>(['badge', 'dimFigure', 'dimLine', 'lift', 'witness', 'envelope']);
/** What kind of fault a pair is: 'standing' (two things that stand), 'planting' (the planting against itself or what stands), 'annotation' (the floors page's figures, lines and numbers), 'tint' (a glass's tint lost over what stands behind it, or laid over what stands in front of it). */
export const classOf = (a: Kind | 'missing', b: Kind | 'missing'): FaultClass => (NOTE.has(a) || NOTE.has(b) ? 'annotation' : a === 'glass' || b === 'glass' ? 'tint' : PLANT.has(a) || PLANT.has(b) ? 'planting' : 'standing');

type Face = { pi: number; kind: 'wall' | 'roof'; ri?: number; ei?: number; a?: XY; b?: XY; z0?: number; z1: number; poly: Pt[][]; bb: BB };
type Solid = AuditPrism & { clipRings?: Pt[][]; src: AuditPrism };
interface Item {
  kind: Kind; label: string; order: number; bb: BB;
  prism?: boolean; solids?: Solid[]; faces?: Face[];
  shapes?: Shape[]; clipRings?: Pt[][];
  p?: XY; key?: number; span?: [number, number]; nb?: number; li?: number; own?: number;
  /** A crown, or a figure: where it reaches across the ground from its trunk or its foot, and the heights it spans (metres). */
  crownAt?: { p: XY; reach: number; z0: number; z1: number };
  /** A dimension's tick: the end it marks, and how much nearer the eye than it a thing must be to hide it (metres up the line of sight). */
  end?: { p: XY; z: number; eps: number };
  /** Not drawn (render/audit.ts): truly where it stands, painted nowhere. */
  unseen?: boolean;
  /** Where a thing seen through draws, read from what it drew: a fence's rails and posts. Between them, its panel, what stands behind it is seen. */
  lines?: Shape[];
  /** A hill: the half width (`a`) and half depth (`c`, metres along the line of sight) of its oval about `p`, read from the oval's arc it drew, and the height of its dome (`h`, metres), read from the bell it drew over the oval (its top three quarters of the way from its foot to its control points). */
  oval?: { a: number; c: number; h: number };
  /** Where a solid drawn within its blocks draws, read from what it drew: a vehicle's faces, sides and wheels. Past them, within its box, what stands behind it is seen. */
  draws?: Shape[];
  /** A solid's own line: half the widest stroke its own SVG draws (the record's `drawn`), the drawing's units. */
  pen?: number;
}
/** A tick's end: read this many of the tick's half widths nearer the eye, as the floors page reads it; a wall or a roof's edge within this of it (metres) is one it lies on. */
const TICK_EYE = 3, TICK_ON = 0.15;
/**
 * Millimetres on paper past a solid's own line that the rim's mirror still lets off: a cut is written to the hundredth
 * of the drawing's unit (0.009 mm at Lidcombe's 1.85 mm to the metre) and grown by a polygon round each corner, not a
 * circle (8% of the line's half width over it at most, 0.007 mm for Kingfisher's 0.08). Past this a solid's fill shows
 * beside its own line, over what stands in front of it.
 */
const HELD_TOL = 0.02;
/** Half the widest stroke an SVG fragment draws (stroke-width on an element whose stroke is not none), its own units; 0 for none. */
export function penOfSvg(svg: string | undefined): number {
  let w = 0;
  for (const m of (svg ?? '').matchAll(/<[a-zA-Z]+\b([^>]*?)\/?>/g)) {
    const sw = /\bstroke-width="([^"]+)"/.exec(m[1]);
    if (!sw || /\bstroke="none"/.test(m[1]) || /@@/.test(sw[1])) continue;
    const v = Number(sw[1]);
    if (Number.isFinite(v) && v / 2 > w) w = v / 2;
  }
  return w;
}
const clipRingsOf = (d?: string): Pt[][] | undefined => (d ? flatten(d).filter((sp) => sp.pts.length >= 3).map((sp) => sp.pts) : undefined);

/** The check of one drawing (and, for a floors page's town, of what the page drew over it). */
export function checkDrawing(R: AxoRecord, F: FloorsRecord | null = null, o: OracleOptions = {}): DrawingReport {
  const STEP = o.step ?? 0.2, EPS = o.eps ?? 0.1, MIN = o.min ?? 0.04, CROWN = o.crown ?? 'ball', NEAR = o.near ?? null, POINTS = !!o.points, RIM = o.rim ?? 0;
  const { d, r, sinE, cosE, k, tx, ty } = R, cot = cosE / sinE;
  const P = (p: XY, z: number): Pt => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  const pd = (p: XY) => p.x * d.x + p.y * d.y, acr = (p: XY) => p.x * r.x + p.y * r.y;
  const fromPage = ([px, py]: Pt): Pt => [(px - tx) / k, (py - ty) / k];
  // (nearness along the ray through screen (X, Y): the height at which it meets the thing; higher is nearer)
  const zEq = (m: Model, X: number, Y: number) => {
    if (m.m === 'plane') return m.z;
    if (m.m === 'disc') {
      const D = pd(m.p) * cosE - m.z * sinE;
      // (a ball: its front nearer than the disc through its middle by its half-depth there)
      const front = m.a ? m.a * Math.sqrt(Math.max(0, 1 - ((X - m.cx!) / m.a) ** 2 - ((Y - m.cy!) / m.b!) ** 2)) : 0;
      return -(D - front + Y * cot) * sinE;
    }
    const zb = (-Y - pd(m.p) * sinE) / cosE, D = pd(m.p) * cosE - zb * sinE;
    return -(D + Y * cot) * sinE;
  };
  const items: Item[] = [];
  const add = (it: Omit<Item, 'order'>): Item => { const x = it as Item; x.order = items.length; items.push(x); return x; };
  // (a prism group: its faces in the order painted, the walls turned to the eye farthest first and then the roof, or
  // as the drawing recorded them; its solids for the ray)
  // (`glass`, where given: the group's glass alone, painted at that place in the order, kept apart from what stands)
  const prismItem = (kind: Kind, label: string, group: AuditPrism[], extra: Partial<Item> = {}, glass?: { order: number }) => {
    const solids: Solid[] = group.filter((pr) => !pr.ghost === !glass && pr.rings?.some((rg) => rg.length >= 3)).map((pr) => ({ ...pr, src: pr, rings: pr.rings.filter((rg) => rg.length >= 3), clipRings: clipRingsOf(pr.clip) }));
    if (!solids.length) return null;
    const faces: Face[] = [];
    solids.forEach((pr, pi) => {
      // (the ring's place among all its rings, as the drawing counts them)
      const src = pr.src;
      const walls: Face[] = [];
      pr.rings.forEach((rg) => {
        const ri = src.rings.indexOf(rg), sa = signedArea(rg);
        const fs0 = rg.map((p, i) => {
          const q = rg[(i + 1) % rg.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
          const m = sa > 0 ? { x: dy / l, y: -dx / l } : { x: -dy / l, y: dx / l };
          return { i, p, q, m, mid: pd({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }) };
        }).filter((f) => f.m.x * d.x + f.m.y * d.y < 0).sort((f, g) => g.mid - f.mid);
        for (const f of fs0) { const quad: Pt[] = [P(f.p, pr.z0), P(f.q, pr.z0), P(f.q, pr.z1), P(f.p, pr.z1)]; walls.push({ pi, kind: 'wall', ri: ri < 0 ? 0 : ri, ei: f.i, a: f.p, b: f.q, z0: pr.z0, z1: pr.z1, poly: [quad], bb: bboxOf(quad) }); }
      });
      if (pr.faces) {
        // (the walls as the drawing painted them, where it said)
        const at = new Map(walls.map((w) => [`${w.ri}/${w.ei}`, w]));
        for (const [ri, ei] of pr.faces) {
          const w = at.get(`${ri}/${ei}`);
          if (w) faces.push(w);
          else {
            const rg = src.rings[ri], p = rg?.[ei], q = rg?.[(ei + 1) % rg.length];
            if (p && q) { const quad: Pt[] = [P(p, pr.z0), P(q, pr.z0), P(q, pr.z1), P(p, pr.z1)]; faces.push({ pi, kind: 'wall', ri, ei, a: p, b: q, z0: pr.z0, z1: pr.z1, poly: [quad], bb: bboxOf(quad) }); }
          }
        }
      } else faces.push(...walls);
      const roof = pr.rings.map((rg) => rg.map((p) => P(p, pr.z1)));
      faces.push({ pi, kind: 'roof', z1: pr.z1, poly: roof, bb: bboxOf(roof.flat()) });
    });
    const all = solids.flatMap((pr) => pr.rings.flatMap((rg) => rg.flatMap((p) => [P(p, pr.z0), P(p, pr.z1)])));
    if (glass) { const g = { kind, label, prism: true, solids, faces, bb: bboxOf(all), ...extra, order: glass.order } as Item; glasses.push(g); return g; }
    return add({ kind, label, prism: true, solids, faces, bb: bboxOf(all), ...extra });
  };
  // (the neighbours' futures: glass, painted with their group, hiding nothing; each tints what stands behind it)
  const glasses: Item[] = [];
  const shapeItem = (kind: Kind, label: string, shapes: Shape[], extra: Partial<Item> = {}) => {
    shapes = shapes.filter((s) => s.t !== 'poly' || s.rings.length);
    if (!shapes.length) return null;
    for (const s of shapes) s.bb = s.t === 'circle' ? { x0: s.cx - s.r, y0: s.cy - s.r, x1: s.cx + s.r, y1: s.cy + s.r } : s.t === 'poly' ? bboxOf(s.rings.flat()) : (() => { const b = bboxOf(s.pts); return { x0: b.x0 - s.hw, y0: b.y0 - s.hw, x1: b.x1 + s.hw, y1: b.y1 + s.hw }; })();
    const bb = { x0: Math.min(...shapes.map((s) => s.bb!.x0)), y0: Math.min(...shapes.map((s) => s.bb!.y0)), x1: Math.max(...shapes.map((s) => s.bb!.x1)), y1: Math.max(...shapes.map((s) => s.bb!.y1)) };
    return add({ kind, label, shapes, bb, ...extra });
  };
  const fmt = (p: XY) => `(${p.x.toFixed(1)},${p.y.toFixed(1)})`;
  const hedgeRing = (run: XY[]) => {
    const rg: XY[] = [];
    const off = (i: number, s: number) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: run[i].x - ((b.y - a.y) / l) * s, y: run[i].y + ((b.x - a.x) / l) * s }; };
    for (let i = 0; i < run.length; i++) rg.push(off(i, 0.12));
    for (let i = run.length - 1; i >= 0; i--) rg.push(off(i, -0.12));
    return rg;
  };
  // the planting, laid on the ground before anything stands
  const plantOrder = { hedge: 0, tuft: 1, shrub: 2 } as const;
  for (const pl of [...(R.plant ?? [])].sort((a, b) => plantOrder[a.kind] - plantOrder[b.kind])) {
    if (pl.kind === 'hedge') prismItem('hedge', `hedge${fmt(pl.run[0])}`, [{ rings: [hedgeRing(pl.run)], z0: 0, z1: pl.h }]);
    else shapeItem(pl.kind, `${pl.kind}${fmt(pl.p)}`, shapesOf(pl.svg, () => ({ m: 'column', p: pl.p })), { p: pl.p });
  }
  const groundEnd = items.length;
  for (const it of R.items) {
    const n0 = items.length, g0 = glasses.length;
    if (it.kind === 'prisms') {
      const nb = it.nb ?? -1, g = it.prisms.filter((pr) => !pr.ghost);
      const c = g[0]?.rings?.[0] ? g[0].rings[0].reduce((t, p, _, a) => ({ x: t.x + p.x / a.length, y: t.y + p.y / a.length }), { x: 0, y: 0 }) : { x: 0, y: 0 };
      prismItem(it.built ? 'scheme' : 'building', `${it.built ? 'scheme' : `building#${nb}`}${fmt(c)} h${Math.max(0, ...g.map((pr) => pr.z1)).toFixed(1)}${(g[0]?.rings?.[0]?.length ?? 0) > 5 ? ` ${g[0].rings[0].length}-gon` : ''}`, it.prisms, { nb, clipRings: clipRingsOf(it.clip), pen: penOfSvg(it.drawn) });
      // (its glass painted with it, after what was painted before it: at its place, or between it and the next)
      const gl = it.prisms.filter((pr) => pr.ghost), gc = gl[0]?.rings?.[0] ? gl[0].rings[0].reduce((t, p, _, a) => ({ x: t.x + p.x / a.length, y: t.y + p.y / a.length }), { x: 0, y: 0 }) : null;
      if (gc) prismItem('glass', `glass${nb >= 0 ? `#${nb}` : ''}${fmt(gc)} h${Math.max(...gl.map((pr) => pr.z1)).toFixed(1)}`, it.prisms, { nb, clipRings: clipRingsOf(it.clip) }, { order: items.length > n0 ? n0 : n0 - 0.5 });
    } else if (it.kind === 'tree') {
      const [, Yf] = P(it.p, 0);
      const shapes = shapesOf(it.svg, (tag, a): Model => {
        if (a['data-tree-bar'] !== undefined) return { m: 'plane', z: 0 };
        if (tag === 'line' || a['data-tree'] !== undefined) return { m: 'column', p: it.p };
        return { m: 'disc', p: it.p, z: 0, crown: true };
      });
      // (the crown's middle, from where it is drawn; and how far it reaches and the heights it spans)
      const crown = shapes.filter((s) => 'crown' in s.model && s.model.crown);
      let crownAt: Item['crownAt'];
      if (crown.length) {
        const bb = bboxOf(crown.flatMap((s): Pt[] => (s.t === 'circle' ? [[s.cx - s.r, s.cy - s.r], [s.cx + s.r, s.cy + s.r]] : s.t === 'poly' ? s.rings.flat() : s.pts)));
        const zc = (Yf - (bb.y0 + bb.y1) / 2) / cosE;
        const model: Model = CROWN === 'card' ? { m: 'column', p: it.p, crown: true } : { m: 'disc', p: it.p, z: zc, crown: true, ...(CROWN === 'ball' ? { cx: (bb.x0 + bb.x1) / 2, cy: (bb.y0 + bb.y1) / 2, a: (bb.x1 - bb.x0) / 2, b: (bb.y1 - bb.y0) / 2 } : {}) };
        for (const s of crown) s.model = model;
        crownAt = { p: it.p, reach: (bb.x1 - bb.x0) / 2, z0: (Yf - bb.y1) / cosE, z1: (Yf - bb.y0) / cosE };
      }
      shapeItem('tree', `tree${fmt(it.p)} r${it.r.toFixed(1)}`, shapes, { p: it.p, crownAt, clipRings: clipRingsOf(it.clip) });
    } else if (it.kind === 'person' || it.kind === 'bike') {
      // (a figure runs into a solid as a crown does, its card's plane across the solid within its half width, at the
      // heights it is drawn: tangled, and held to its foot's side)
      const [, Yf] = P(it.c, 0), shapes = shapesOf(it.svg, (tag) => ({ m: 'column', p: it.c, figure: tag === 'use' }));
      const bb = shapes.length ? bboxOf(shapes.flatMap((s): Pt[] => (s.t === 'circle' ? [[s.cx - s.r, s.cy - s.r], [s.cx + s.r, s.cy + s.r]] : s.t === 'poly' ? s.rings.flat() : s.pts))) : null;
      shapeItem(it.kind, `${it.kind}${fmt(it.c)}`, shapes, { p: it.c, clipRings: clipRingsOf(it.clip), ...(bb ? { crownAt: { p: it.c, reach: (bb.x1 - bb.x0) / 2, z0: 0, z1: (Yf - bb.y0) / cosE } } : {}) });
    } else if (it.kind === 'vehicle') {
      // (drawn as its side profile carried across its width, within the box it is read by: where it draws, read from what
      // it drew, but the pale patch on the road under it, which lies on the ground)
      prismItem('vehicle', `${it.vk}${fmt(it.c)}`, it.blocks, { clipRings: clipRingsOf(it.clip), pen: penOfSvg(it.drawn), ...(it.drawn ? { draws: shapesOf(it.drawn.replace(/<path data-vehicle-patch\b[^>]*\/>/g, ''), () => ({ m: 'plane', z: 0 })) } : {}) });
    } else if (it.kind === 'insert') {
      if (it.rings) prismItem('tier', `tier${it.li}(${it.z0! > 0 ? 'lifted' : 'ground'}) z${it.z0!.toFixed(1)}-${it.z1!.toFixed(1)}`, [{ rings: it.rings, z0: it.z0!, z1: it.z1! }], { li: it.li, clipRings: clipRingsOf(it.clip), pen: penOfSvg(it.drawn) });
    } else if (it.kind === 'tuft' || it.kind === 'shrub' || it.kind === 'hill') {
      // (the planting among what stands, where the drawing orders it so; a hill by its dome, upright at its oval's middle)
      const arc = it.kind === 'hill' ? /A(-?[\d.]+)[, ](-?[\d.]+) 0 0 1 /.exec(it.svg) : null, bell = it.kind === 'hill' ? /M-?[\d.]+,(-?[\d.]+)C-?[\d.]+,(-?[\d.]+) /.exec(it.svg) : null;
      shapeItem(it.kind, `${it.kind}${fmt(it.p)}`, shapesOf(it.svg, () => ({ m: 'column', p: it.p })), { p: it.p, clipRings: clipRingsOf(it.clip), ...(arc && bell ? { oval: { a: Number(arc[1]), c: Number(arc[2]) / sinE, h: (0.75 * (Number(bell[1]) - Number(bell[2]))) / cosE } } : {}) });
    } else if (it.kind === 'hedge') {
      const blocks = it.blocks ?? (it.run ? [{ rings: [hedgeRing(it.run)], z0: 0, z1: it.h ?? 1 }] : []);
      if (blocks.length) prismItem('hedge', `hedge${fmt(blocks[0].rings[0][0])}`, blocks, { clipRings: clipRingsOf(it.clip), pen: penOfSvg(it.drawn) });
    } else if (it.kind === 'fence') {
      // (a fence: a thin solid along its run, as high as its posts; seen through between its rails and posts, the
      // lines it drew)
      if (it.blocks.length) prismItem('fence', `fence${fmt(it.run[0])}`, it.blocks, { clipRings: clipRingsOf(it.clip), pen: penOfSvg(it.drawn), ...(it.drawn ? { lines: shapesOf(it.drawn, () => ({ m: 'plane', z: 0 })).filter((sh) => sh.t === 'stroke') } : {}) });
    }
    // (a thing not drawn, all its cut leaves of it outside the frame: truly where it stands, painted nowhere)
    if (it.unseen) for (const x of [...items.slice(n0), ...glasses.slice(g0)]) x.unseen = true;
    if (items.length > n0) {
      const x = items[items.length - 1];
      x.key = it.key;
      const at = 'at' in it ? it.at : 'c' in it ? it.c : undefined;
      const pts = x.solids ? x.solids.flatMap((pr) => pr.rings.flat()) : [x.p ?? at].filter((q): q is XY => !!q);
      if (pts.length) { const ds = pts.map(pd); x.span = [Math.min(...ds), Math.max(...ds)]; }
    }
  }
  // the floors page: what it draws over the town, in its order: its lines (a line upright where its two ends are one
  // point of the ground, else lying on the level of its height), each with its cut; its figures, lying on the level of
  // their heights; its tiers' numbers. Its tiers stand in the town, among its items.
  if (F) {
    const kindOf = { dim: 'dimLine', tick: 'dimLine', lift: 'lift', witness: 'witness', foot: 'witness', envelope: 'envelope' } as const;
    for (const nt of F.notes) {
      if (nt.kind === 'figure') { shapeItem('dimFigure', `dim "${nt.label}" z${nt.z.toFixed(1)}`, [{ t: 'poly', rings: [nt.fig.map(fromPage)], model: { m: 'plane', z: nt.z } }]); continue; }
      const upright = Math.hypot(nt.b.x - nt.a.x, nt.b.y - nt.a.y) < 1e-6;
      const label = nt.of === 'dim' || nt.of === 'tick' ? `${nt.of === 'dim' ? 'dimline' : 'tick'} "${nt.label ?? ''}" z${nt.za.toFixed(1)}` : `${nt.of}${fmt(nt.a)}`;
      shapeItem(kindOf[nt.of], label, [{ t: 'stroke', pts: [P(nt.a, nt.za), P(nt.b, nt.zb)], hw: nt.hw / k, model: upright ? { m: 'column', p: nt.a } : { m: 'plane', z: nt.za } }],
        { ...(nt.clip ? { clipRings: clipRingsOf(nt.clip)!.map((rg) => rg.map(fromPage)) } : {}), ...(nt.own != null ? { own: nt.own } : {}),
          ...(nt.of === 'tick' ? { end: { p: { x: (nt.a.x + nt.b.x) / 2, y: (nt.a.y + nt.b.y) / 2 }, z: (nt.za + nt.zb) / 2, eps: ((TICK_EYE * nt.hw) / k) * sinE } } : {}) });
    }
    for (const bd of F.badges) {
      const c = fromPage(bd.c);
      shapeItem('badge', `badge${bd.n}(${bd.on})`, [{ t: 'circle', cx: c[0], cy: c[1], r: bd.r / k, ring: 0, model: bd.on === 'wall' ? { m: 'disc', p: bd.q!, z: bd.z! } : { m: 'plane', z: 1e6 } }], { own: bd.n - 1 });
    }
  }

  // ---------- the rays ----------
  const ray0 = (X: number, Y: number) => ({ x: r.x * X - (d.x * Y) / sinE, y: r.y * X - (d.y * Y) / sinE });
  const vz = { x: (-d.x * cosE) / sinE, y: (-d.y * cosE) / sinE };   // (how the ray's ground point moves a metre up)
  // (the highest point at which the ray meets a solid, and which face, or null)
  const hitSolid = (pr: Solid, X: number, Y: number): { z: number; face: string } | null => {
    const o0 = ray0(X, Y), A = { x: o0.x + vz.x * pr.z1, y: o0.y + vz.y * pr.z1 }, B = { x: o0.x + vz.x * pr.z0, y: o0.y + vz.y * pr.z0 };
    if (inXY(A.x, A.y, pr.rings)) return { z: pr.z1, face: 'roof' };
    let best = Infinity, bf: string | null = null;
    const ex = B.x - A.x, ey = B.y - A.y;
    pr.rings.forEach((rg, ri) => rg.forEach((a, i) => {
      const b = rg[(i + 1) % rg.length], fx = b.x - a.x, fy = b.y - a.y, den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-12) return;
      const t = ((a.x - A.x) * fy - (a.y - A.y) * fx) / den, u = ((a.x - A.x) * ey - (a.y - A.y) * ex) / den;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) { best = t; bf = `${ri}/${i}`; }
    }));
    return bf ? { z: pr.z1 - best * (pr.z1 - pr.z0), face: bf } : null;
  };
  const zOnWall = (f: Face, X: number, Y: number) => {
    const o0 = ray0(X, Y), n = { x: -(f.b!.y - f.a!.y), y: f.b!.x - f.a!.x }, vn = vz.x * n.x + vz.y * n.y;
    if (Math.abs(vn) < 1e-12) return (f.z0! + f.z1) / 2;
    return ((f.a!.x - o0.x) * n.x + (f.a!.y - o0.y) * n.y) / vn;
  };
  const covers = (s: Shape, X: number, Y: number) => {
    const b = s.bb!;
    if (X < b.x0 || X > b.x1 || Y < b.y0 || Y > b.y1) return false;
    if (s.t === 'poly') return inRings(X, Y, s.rings);
    if (s.t === 'circle') { const dd = Math.hypot(X - s.cx, Y - s.cy); return dd <= s.r && dd >= s.ring; }
    const h2 = Math.max(s.hw, STEP / 2 / k) ** 2;
    for (let i = 1; i < s.pts.length; i++) if (segD2(X, Y, s.pts[i - 1], s.pts[i]) <= h2) return true;
    return false;
  };
  type Probe = { paint: Face | boolean | null; truth: { z: number; face?: string; pi?: number } | null; zPaint: number | null };
  // (per item at a point: drawn on top there (the painter: which face), and truly met (the truth: how near))
  const probe = (it: Item, X: number, Y: number): Probe | null => {
    // (a thing seen through is there only where it draws: through a fence's panel, between its rails and posts, what
    // stands behind it is seen, and it is painted over nothing)
    if (it.lines && !drawsAt(it, X, Y)) return null;
    const cut = !!it.unseen || (!!it.clipRings && !inRings(X, Y, it.clipRings));
    if (it.prism) {
      let paint: Face | null = null;
      if (!cut) for (let fi = it.faces!.length - 1; fi >= 0; fi--) {
        const f = it.faces![fi], cr = it.solids![f.pi].clipRings;
        if (X >= f.bb.x0 && X <= f.bb.x1 && Y >= f.bb.y0 && Y <= f.bb.y1 && inRings(X, Y, f.poly) && (!cr || inRings(X, Y, cr))) { paint = f; break; }
      }
      let truth: Probe['truth'] = null;
      it.solids!.forEach((pr, pi) => { const h = hitSolid(pr, X, Y); if (h && (!truth || h.z > truth.z)) truth = { ...h, pi }; });
      return { paint, truth, zPaint: paint ? (paint.kind === 'roof' ? paint.z1 : zOnWall(paint, X, Y)) : null };
    }
    let z = -Infinity, hit = false;
    for (const s of it.shapes!) if (covers(s, X, Y)) { hit = true; const zz = zEq(s.model, X, Y); if (zz > z) z = zz; }
    return hit ? { paint: !cut, truth: { z }, zPaint: z } : null;
  };

  // ---------- the grid ----------
  const box = R.box, frame = R.frame;
  const bx0 = Math.max(box.x, frame.x0 * k + tx), by0 = Math.max(box.y, frame.y0 * k + ty), bx1 = Math.min(box.x + box.w, frame.x1 * k + tx), by1 = Math.min(box.y + box.h, frame.y1 * k + ty);
  const CELL = 2; // mm, the buckets
  const nx = Math.max(0, Math.ceil((bx1 - bx0) / CELL)), ny = Math.max(0, Math.ceil((by1 - by0) / CELL)), buckets: Item[][] = Array.from({ length: nx * ny }, () => []);
  const gBuckets: Item[][] = Array.from({ length: nx * ny }, () => []);
  for (const [list, into] of [[items, buckets], [glasses, gBuckets]] as const) for (const it of list) {
    const x0 = Math.floor((it.bb.x0 * k + tx - bx0) / CELL), x1 = Math.floor((it.bb.x1 * k + tx - bx0) / CELL), y0 = Math.floor((it.bb.y0 * k + ty - by0) / CELL), y1 = Math.floor((it.bb.y1 * k + ty - by0) / CELL);
    for (let j = Math.max(0, y0); j <= Math.min(ny - 1, y1); j++) for (let i = Math.max(0, x0); i <= Math.min(nx - 1, x1); i++) into[j * nx + i].push(it);
  }
  type Group = { n: number; sx: number; sy: number; x0: number; y0: number; x1: number; y1: number; pts?: [number, number][] };
  const pairs = new Map<string, Group & { front: Item; over: Item | null; alt?: string }>(), faceFaults = new Map<string, Group & { item: Item }>();
  // (a glass and what is painted under it: the points where the glass stands in front of it, and behind it)
  const tintAlt = new Map<string, { front: number; back: number }>();
  const note = <G extends Group>(map: Map<string, G>, key: string, mk: () => Omit<G, keyof Group>, px: number, py: number) => {
    let g = map.get(key);
    if (!g) { g = { ...mk(), n: 0, sx: 0, sy: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity } as G; map.set(key, g); }
    g.n++; if (POINTS && (g.pts ??= []).length < 6000) g.pts.push([+px.toFixed(2), +py.toFixed(2)]);
    g.sx += px; g.sy += py; g.x0 = Math.min(g.x0, px); g.y0 = Math.min(g.y0, py); g.x1 = Math.max(g.x1, px); g.y1 = Math.max(g.y1, py);
  };
  // (within RIM of the edge of a cut that took the point from the thing in front: the line over the rim covers it)
  const onCutRim = (it: Item, res: Probe, X: number, Y: number) => {
    if (RIM <= 0) return false;
    const solidCut = it.prism && res.truth?.pi != null ? it.solids![res.truth.pi].clipRings : undefined;
    const rings = it.clipRings && !inRings(X, Y, it.clipRings) ? it.clipRings : solidCut && !inRings(X, Y, solidCut) ? solidCut : null;
    if (!rings) return false;
    const r2 = (RIM / k) ** 2;
    return rings.some((rg) => rg.some((a, i) => segD2(X, Y, a, rg[(i + 1) % rg.length]) <= r2));
  };
  // (the rim's mirror: within RIM of the edge of the cut of the solid painted over the point, where that cut was held
  // back from it, and within the solid's own line of an edge of one of its own faces: half the widest stroke its own
  // SVG draws, and HELD_TOL. A solid painted after one that stands in front of it is cut where that one stands nearer,
  // less where a piece of its own stands nearer still, that less grown by its own line's half width, so its line along
  // that piece's edge shows whole (render/occlusion.ts, the cuts). Where another piece of it lies behind the edge, its
  // fill is left there under that line: the line covers the point, and the truth here has no lines. Lidcombe's #87,
  // painted after #58 across their party wall: 0.25 mm² under #87's own roof edge, 0.03 mm from it, the band of its
  // line 0.16 mm wide. Past its own line its fill is seen over what stands in front: let off as far as RIM, a cut
  // held back 0.21 mm, its fill 0.13 mm past a line 0.08 mm wide each side, passed the gate, and so did a hole 0.5 mm
  // square in the cut at its edge, 0.25 mm² of its fill)
  const heldBack = (it: Item | null, X: number, Y: number) => {
    if (RIM <= 0 || !it?.prism || !it.pen) return false;
    const rc = RIM / k, rl = it.pen + HELD_TOL / k;
    const nearCut = (rg: Pt[]) => rg.some((a, i) => segD2(X, Y, a, rg[(i + 1) % rg.length]) <= rc * rc), onLine = (rg: Pt[]) => rg.some((a, i) => segD2(X, Y, a, rg[(i + 1) % rg.length]) <= rl * rl);
    const cuts = [it.clipRings, ...it.solids!.map((s) => s.clipRings)].filter((c): c is Pt[][] => !!c);
    if (!cuts.some((c) => c.some(nearCut))) return false;
    return it.faces!.some((f) => X >= f.bb.x0 - rl && X <= f.bb.x1 + rl && Y >= f.bb.y0 - rl && Y <= f.bb.y1 + rl && f.poly.some(onLine));
  };
  // (a tick's end: seen where nothing that stands is nearer the eye there; and whether a thing's solid reaches to it,
  // its wall or its roof's edge within a hand of it)
  const seenEnd = new Map<Item, boolean>();
  const endSeen = (it: Item): boolean => {
    let got = seenEnd.get(it);
    if (got === undefined) {
      const e = it.end!, [Xe, Ye] = P(e.p, e.z);
      got = !items.some((o) => !NOTE.has(o.kind) && Xe >= o.bb.x0 && Xe <= o.bb.x1 && Ye >= o.bb.y0 && Ye <= o.bb.y1 && (probe(o, Xe, Ye)?.truth?.z ?? -Infinity) > e.z + e.eps);
      seenEnd.set(it, got);
    }
    return got;
  };
  const carries = (it: Item, e: { p: XY; z: number }): boolean => (it.solids ?? []).some((pr) => e.z >= pr.z0 - TICK_ON && e.z <= pr.z1 + TICK_ON
    && (inXY(e.p.x, e.p.y, pr.rings) || pr.rings.some((rg) => rg.some((a, i) => segD2(e.p.x, e.p.y, [a.x, a.y], [rg[(i + 1) % rg.length].x, rg[(i + 1) % rg.length].y]) <= TICK_ON ** 2))));
  const drawsAt = (it: Item, X: number, Y: number) => it.lines!.some((sh) => sh.t === 'stroke' && sh.pts.some((q, i) => i > 0 && segD2(X, Y, sh.pts[i - 1], q) <= sh.hw * sh.hw));
  const paintsAt = (it: Item, X: number, Y: number) => it.draws!.some((sh) => (sh.t === 'poly' ? inRings(X, Y, sh.rings) : sh.t === 'circle' ? Math.hypot(X - sh.cx, Y - sh.cy) <= sh.r : sh.pts.some((q, i) => i > 0 && segD2(X, Y, sh.pts[i - 1], q) <= sh.hw * sh.hw)));
  // (a hill and a fence: where the fence's line, along its bay's long side through the bay's middle, passes the hill's
  // middle across the paper, v half depths of the oval from it (less than 0 nearer the eye), the dome, half an
  // ellipsoid over the oval, rises to h·√(1 − v²). The fence stands wholly in front of the hill where it passes before
  // the middle and its top stands above the dome there; wholly behind it where its top is under the dome there (it
  // runs into the hill) or it passes behind the middle. A picture (a tree, a person, a bike, a shrub or a tuft) whose
  // foot is on the hill's oval stands on the hill, in front of it. Whether `a` stands in front of `b`, or null for any
  // other two)
  const fenceFirst = new Map<string, boolean>();
  const fenceBefore = (f: Item, h: Item): boolean => {
    const id = `${f.order}|${h.order}`, got = fenceFirst.get(id);
    if (got != null) return got;
    const rg = f.solids![0].rings[0], q = rg.length > 1 && rg[0].x === rg[rg.length - 1].x && rg[0].y === rg[rg.length - 1].y ? rg.slice(0, -1) : rg, m = h.p!;
    let a = q[0], b = q[1 % q.length], l0 = -1;
    q.forEach((p, e) => { const o = q[(e + 1) % q.length], l = Math.hypot(o.x - p.x, o.y - p.y); if (l > l0) { l0 = l; a = p; b = o; } });
    const c = { x: q.reduce((t, p) => t + p.x, 0) / q.length, y: q.reduce((t, p) => t + p.y, 0) / q.length }, u = { x: b.x - a.x, y: b.y - a.y };
    const across = (v: XY) => v.x * r.x + v.y * r.y, su = across(u), t = Math.abs(su) > 1e-9 * (l0 || 1) ? (across(m) - across(c)) / su : 0;
    const off = pd(c) + t * pd(u) - pd(m), v = h.oval ? off / h.oval.c : Math.sign(off), top = f.solids![0].z1;
    const before = v < 0 && (!h.oval || v * v + (top / h.oval.h) ** 2 > 1);
    fenceFirst.set(id, before);
    return before;
  };
  const onOval = (it: Item, h: Item) => (it.kind === 'tree' || it.kind === 'person' || it.kind === 'bike' || it.kind === 'shrub' || it.kind === 'tuft') && !!it.p && !!h.oval
    && ((acr(it.p) - acr(h.p!)) / h.oval.a) ** 2 + ((pd(it.p) - pd(h.p!)) / h.oval.c) ** 2 <= 1;
  const hillFence = (a: Item, b: Item): boolean | null => (a.kind === 'fence' && b.kind === 'hill' && a.solids?.length && b.p ? fenceBefore(a, b) : a.kind === 'hill' && b.kind === 'fence' && b.solids?.length && a.p ? !fenceBefore(b, a)
    : b.kind === 'hill' && onOval(a, b) ? true : a.kind === 'hill' && onOval(b, a) ? false : null);
  let samples = 0, covered = 0;
  for (let py = by0 + STEP / 2; py < by1; py += STEP) for (let px = bx0 + STEP / 2; px < bx1; px += STEP) {
    if (NEAR && Math.hypot(px - NEAR[0], py - NEAR[1]) > NEAR[2]) continue;
    samples++;
    const cell = Math.floor((py - by0) / CELL) * nx + Math.floor((px - bx0) / CELL), cand = buckets[cell];
    if (!cand.length) continue;
    const X = (px - tx) / k, Y = (py - ty) / k;
    let pTop: Item | null = null, pRes: Probe | null = null, tTop: Item | null = null, tRes: Probe | null = null;
    for (const it of cand) {
      if (X < it.bb.x0 || X > it.bb.x1 || Y < it.bb.y0 || Y > it.bb.y1) continue;
      const res = probe(it, X, Y);
      if (!res) continue;
      if (res.paint && (!pTop || it.order > pTop.order)) { pTop = it; pRes = res; }
      if (res.truth && (!tTop || res.truth.z > tRes!.truth!.z)) { tTop = it; tRes = res; }
    }
    // (a tier's number is stuck on its own tier's wall, a foot line drawn down into its own floor looked into: what
    // matters is whether anything else is nearer)
    if (pTop?.own != null && tTop?.kind === 'tier' && tTop.li === pTop.own) {
      tTop = pTop; tRes = pRes;
      for (const it of cand) {
        if (it === pTop || it.li === pTop.own || X < it.bb.x0 || X > it.bb.x1 || Y < it.bb.y0 || Y > it.bb.y1) continue;
        const res = probe(it, X, Y);
        if (res?.truth && res.truth.z > tRes!.truth!.z) { tTop = it; tRes = res; }
      }
    }
    // (a dimension's tick is a mark on the end it measures to: where that end is seen, drawn whole over the walls the
    // end lies on, though half of it runs into them; cut where anything else stands in front of it)
    if (tTop?.solids) for (const it of cand) {
      if (!it.end || X < it.bb.x0 || X > it.bb.x1 || Y < it.bb.y0 || Y > it.bb.y1 || !carries(tTop, it.end)) continue;
      const res = probe(it, X, Y);
      if (!res?.truth || !endSeen(it)) continue;
      tTop = it; tRes = res;
      for (const o of cand) {
        if (o === it || (o.solids && carries(o, it.end)) || X < o.bb.x0 || X > o.bb.x1 || Y < o.bb.y0 || Y > o.bb.y1) continue;
        const r2 = probe(o, X, Y);
        if (r2?.truth && r2.truth.z > tRes.truth!.z) { tTop = o; tRes = r2; }
      }
      break;
    }
    // (a hill and a fence both there: the one in front by the fence's line at the hill's middle; a hill and what stands
    // on its oval: that, the nearest of them where more than one)
    if (tTop && (tTop.kind === 'hill' || tTop.kind === 'fence')) {
      const h = tTop;
      let best: Item | null = null, bRes: Probe | null = null;
      for (const it of cand) {
        if (it === h || X < it.bb.x0 || X > it.bb.x1 || Y < it.bb.y0 || Y > it.bb.y1 || !hillFence(it, h)) continue;
        const res = probe(it, X, Y);
        if (res?.truth && (!best || res.truth.z > bRes!.truth!.z)) { best = it; bRes = res; }
      }
      if (best) { tTop = best; tRes = bRes; }
    }
    if (!tTop && !pTop) continue;
    covered++;
    // (an envelope's faint line is drawn under what the page writes: a dimension over it is no fault)
    if (tTop?.kind === 'envelope' && pTop && NOTE.has(pTop.kind)) { tTop = pTop; tRes = pRes; }
    if (tTop && pTop !== tTop) {
      const zOver = pTop ? (pRes!.truth ? pRes!.truth.z : pRes!.zPaint!) : -Infinity, hf = pTop ? hillFence(tTop, pTop) : null;
      if ((hf ?? tRes!.truth!.z > zOver + EPS) && !onCutRim(tTop, tRes!, X, Y) && !heldBack(pTop, X, Y)) note(pairs, `${tTop.order}|${pTop ? pTop.order : -1}`, () => ({ front: tTop!, over: pTop }), px, py);
    } else if (tTop && tTop.prism && pRes!.paint && tRes!.truth) {
      const pf = pRes!.paint as Face, tf = tRes!.truth, same = pf.pi === tf.pi && (pf.kind === 'roof' ? tf.face === 'roof' : tf.face === `${pf.ri}/${pf.ei}`);
      if (!same && tf.z > pRes!.zPaint! + EPS) note(faceFaults, `${tTop.order}`, () => ({ item: tTop! }), px, py);
    }
    // (the glass: its tint over what it stands in front of where that is painted, and over nothing that stands in
    // front of it; not against what is written on the drawing, nor against its own group)
    if (pTop && pRes && !NOTE.has(pTop.kind)) {
      const zOver = pRes.truth ? pRes.truth.z : pRes.zPaint!;
      for (const g of gBuckets[cell]) {
        if (g.order === pTop.order || X < g.bb.x0 || X > g.bb.x1 || Y < g.bb.y0 || Y > g.bb.y1) continue;
        const res = probe(g, X, Y);
        if (!res?.truth) continue;
        const over = !!res.paint && g.order > pTop.order, gi = glasses.indexOf(g), alt = `${gi}|${pTop.order}`, at = tintAlt.get(alt) ?? tintAlt.set(alt, { front: 0, back: 0 }).get(alt)!;
        if (res.truth.z > zOver + EPS) at.front++; else if (res.truth.z < zOver - EPS) at.back++;
        if (res.truth.z > zOver + EPS && !over && !onCutRim(g, res, X, Y)) note(pairs, `G${gi}|${pTop.order}`, () => ({ front: g, over: pTop, alt }), px, py);
        // (a thing seen through stands in front of the glass only where it draws: through a fence's panel, between its
        // rails and posts, the glass behind it is seen, its tint and its line. So does a vehicle, drawn within its box:
        // past its bonnet, where only the road shows, the glass behind it is seen)
        else if (over && res.truth.z < zOver - EPS && (!pTop.lines || drawsAt(pTop, X, Y)) && (!pTop.draws || paintsAt(pTop, X, Y))) note(pairs, `${pTop.order}|G${gi}`, () => ({ front: pTop!, over: g, alt }), px, py);
      }
    }
  }

  // ---------- what cannot be wholly in front ----------
  const solidOf = (it: Item) => (it.prism ? it.solids! : null);
  const tangle = (a: Item, b: Item | null): { tangled?: boolean; trunkSide?: boolean | null } => {
    if (!b) return {};
    // (glass: a crown runs through it as through air; a solid that runs into it, at heights both reach, is tangled)
    if (a.kind === 'glass' || b.kind === 'glass') return a.prism && b.prism && a.solids!.some((p) => b.solids!.some((q) => p.z1 > q.z0 && p.z0 < q.z1 && footprintsMeet(p.rings, q.rings))) ? { tangled: true } : {};
    const [tree, solid] = a.crownAt && b.prism ? [a, b] : b.crownAt && a.prism ? [b, a] : [null, null];
    if (tree && solid) {
      const c = tree.crownAt!;
      const meets = solid.solids!.filter((pr) => pr.z1 > c.z0 && pr.z0 < c.z1 && (inXY(c.p.x, c.p.y, pr.rings) || pr.rings.some((rg) => rg.some((q, i) => dSeg(c.p, q, rg[(i + 1) % rg.length]) < c.reach))));
      if (!meets.length) return {};
      // (the trunk's side, by the solid's whole footprint, any shape: where the line of sight through the trunk meets
      // it only behind the trunk, the tree is drawn over it, and a pair is right only where the tree is painted over
      // it; only before the trunk, under it, and right only where the solid is painted over the tree. Null where the
      // line meets it on both sides (a notch, a courtyard) or neither, or the trunk is in it)
      let side: boolean | null = null;
      if (!solid.solids!.some((pr) => inXY(c.p.x, c.p.y, pr.rings))) {
        const behind = solid.solids!.some((pr) => pr.rings.some((rg) => rayMeets(c.p, d, rg))), before = solid.solids!.some((pr) => pr.rings.some((rg) => rayMeets(c.p, { x: -d.x, y: -d.y }, rg)));
        if (behind !== before) side = behind ? b === tree : b === solid;
      }
      return { tangled: true, trunkSide: side };
    }
    const sa = solidOf(a), sb = solidOf(b);
    if (sa && sb && sa.some((p) => sb.some((q) => p.z1 > q.z0 && p.z0 < q.z1 && footprintsMeet(p.rings, q.rings)))) return { tangled: true };
    return {};
  };
  const area = (g: Group) => g.n * STEP * STEP;
  const fmtG = (g: Group) => ({ areaMm2: +area(g).toFixed(2), at: [+(g.sx / g.n).toFixed(1), +(g.sy / g.n).toFixed(1)] as [number, number], extent: [+g.x0.toFixed(1), +g.y0.toFixed(1), +g.x1.toFixed(1), +g.y1.toFixed(1)] as [number, number, number, number], ...(g.pts ? { points: g.pts } : {}) });
  const list: Pair[] = [...pairs.values()].filter((g) => area(g) >= MIN).sort((a, b) => b.n - a.n).map((g) => {
    const frontKind = g.front.kind, overKind = g.over ? g.over.kind : 'missing' as const;
    return {
      front: g.front.label, frontKind, over: g.over ? g.over.label : '(nothing: a face not drawn)', overKind,
      ...(g.front.key != null && g.over?.key != null ? { keys: [+g.front.key.toFixed(2), +g.over.key.toFixed(2)] as [number, number], spans: [g.front.span?.map((v) => +v.toFixed(1)), g.over.span?.map((v) => +v.toFixed(1))] as Pair['spans'] } : {}),
      ...fmtG(g), class: classOf(frontKind, overKind), ...tangle(g.front, g.over),
      ...(g.alt && !(g.front.prism && g.over?.prism) ? { over2: { front: +(tintAlt.get(g.alt)!.front * STEP * STEP).toFixed(2), back: +(tintAlt.get(g.alt)!.back * STEP * STEP).toFixed(2) } } : {}),
    };
  });
  const faces: FaceFault[] = [...faceFaults.values()].filter((g) => area(g) >= MIN).sort((a, b) => b.n - a.n).map((g) => ({ item: g.item.label, kind: g.item.kind, ...fmtG(g) }));
  const census: DrawingReport['census'] = {};
  for (const p of list) { const key = `[${p.class}] ${p.frontKind} in front, ${p.overKind} painted over it`; census[key] ??= { pairs: 0, areaMm2: 0 }; census[key].pairs++; census[key].areaMm2 = +(census[key].areaMm2 + p.areaMm2).toFixed(2); }
  return { id: R.id, box, k: +k.toFixed(4), items: items.length, ground: groundEnd, samples, covered, step: STEP, eps: EPS, pairs: list, faces, census };
}

/** A drawing's cards (render/audit.ts, AuditCard), each a picture's own box on paper: every tree's, figure's and plant's drawn picture inside its card, `pen` (drawing units) to spare. Each one out of it, by its label. */
export function cardsHold(R: AxoRecord, pen: number): string[] {
  const bad: string[] = [];
  const P = (p: XY, z: number): Pt => [p.x * R.r.x + p.y * R.r.y, -((p.x * R.d.x + p.y * R.d.y) * R.sinE + z * R.cosE)];
  for (const it of R.items) {
    if (!it.card || !('svg' in it) || !it.svg) continue;
    // (a figure's picture placed with a <use>: the box its def covers, as the drawing wrote it on it, data-box)
    const boxed = [...it.svg.matchAll(/<use\b[^>]*data-box="([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)"/g)].flatMap((m): Pt[] => [[+m[1], +m[2]], [+m[3], +m[4]]]);
    const [X, Y] = P(it.card.p, 0), pts = [...boxed, ...shapesOf(it.svg.replace(/<use\b[^>]*data-box="[^"]*"[^>]*\/>/g, ''), () => ({ m: 'plane', z: 0 })).flatMap((s): Pt[] => (s.t === 'poly' ? s.rings.flat() : s.t === 'circle' ? [[s.cx - s.r, s.cy - s.r], [s.cx + s.r, s.cy + s.r]] : s.pts))];
    if (!pts.length) continue;
    const bb = bboxOf(pts);
    if (bb.x0 < X - it.card.half - pen || bb.x1 > X + it.card.half + pen || bb.y0 < Y - it.card.top - pen || bb.y1 > Y + (it.card.below ?? 0) + pen) bad.push(`${it.kind}#${it.order}`);
  }
  return bad;
}

// ---------- a made-up scene, ordered by anything (test/occlusion.mts) ----------
/**
 * A thing of a made-up scene, the drawing's units the camera's metres: a solid's blocks, or a picture's card (half its
 * width and its height on the paper; `reach` a crown's radius on the ground). `lines`, a solid seen through (a fence):
 * where it draws on the paper, each line from point to point, `hw` half its stroke's width; it is met by the line of
 * sight, and painted, only there, as checkDrawing reads a fence by the lines it drew. Between them, its panel, what
 * stands behind it is seen.
 */
export interface OracleThing { blocks?: { rings: XY[][]; z0: number; z1: number; glass?: boolean }[]; card?: { p: XY; half: number; top: number; below?: number; reach?: number }; lines?: { paths: Pt[][]; hw: number }; tag?: string }
export interface SceneReport {
  samples: number;
  /** Points painted wrong, not within `tol` of an edge, but for a crown that runs into a solid. */
  wrong: number;
  /** The same, by pair: "front | painted over it" → points. */
  pairs: Map<string, number>;
  /** Points of tangled pairs drawn off the trunk's side. */
  offSide: number;
  /**
   * Points where two pictures run across one solid, each on its own trunk's side of it: the true front a picture cut
   * there by a solid it is tangled with and taken behind (its trunk behind the solid), the one painted there a farther
   * picture painted over that solid, tangled with it and taken in front of it (its trunk before the solid). Each is
   * right of the solid, and the farther shows through the nearer's cut: a ring no line that is drawn can break (a
   * card is never cut by a card, a picture is cut only along a drawn line), counted with the tangled, not as wrong.
   */
  across: number;
  /** The same, by pair: "nearer picture | farther picture over it (the solid)" → points. */
  acrossPairs: Map<string, number>;
  /** The pairs that are tangled: a crown into a solid, two solids into each other. */
  tangled: string[];
  /** Points where a glass's tint is wrong, not within `tol` of an edge: lost over what it stands in front of, or laid over what stands in front of it. */
  tint: number;
  /**
   * The same, by pair ("glass | what is painted under it"): the points wrong, and of all the points where both are
   * seen, those where the glass stands in front and those where it stands behind (one paint of the glass, never cut
   * by a picture, can be right at most at one of the two over a picture); `card`, whether what is under it is a picture.
   */
  tints: Map<string, { wrong: number; front: number; back: number; card: boolean }>;
  /** A wrong point, for a message. */
  first?: { X: number; Y: number; truth: string; painter: string };
}
const inRegion = (X: number, Y: number, rg: Pt[][][] | null) => !!rg && rg.some((pg) => inRings(X, Y, pg));
/** The lines of sight of a made-up scene under a camera: how high each meets thing i at a point of the paper (null where it misses), and each thing's box on the paper. */
export function sceneRays(things: OracleThing[], cam: { d: XY; r: XY; sinE: number; cosE: number }) {
  const { d, r, sinE, cosE } = cam;
  const P = (p: XY, z: number): Pt => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  const pd = (p: XY) => p.x * d.x + p.y * d.y;
  const ray0 = (X: number, Y: number) => ({ x: r.x * X - (d.x * Y) / sinE, y: r.y * X - (d.y * Y) / sinE });
  const vz = { x: (-d.x * cosE) / sinE, y: (-d.y * cosE) / sinE };
  const hit = (b: { rings: XY[][]; z0: number; z1: number }, o: XY): number | null => {
    const A = { x: o.x + vz.x * b.z1, y: o.y + vz.y * b.z1 }, B = { x: o.x + vz.x * b.z0, y: o.y + vz.y * b.z0 };
    if (inXY(A.x, A.y, b.rings)) return b.z1;
    let best = Infinity;
    const ex = B.x - A.x, ey = B.y - A.y;
    for (const rg of b.rings) for (let i = 0; i < rg.length; i++) {
      const a = rg[i], c = rg[(i + 1) % rg.length], fx = c.x - a.x, fy = c.y - a.y, den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - A.x) * fy - (a.y - A.y) * fx) / den, u = ((a.x - A.x) * ey - (a.y - A.y) * ex) / den;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    return best < Infinity ? b.z1 - best * (b.z1 - b.z0) : null;
  };
  // (the face of a block the line of sight meets first: its roof, or the wall on the edge it crosses, and how high)
  const faceHit = (b: { rings: XY[][]; z0: number; z1: number }, o: XY): { z: number; roof: boolean; a?: XY; c?: XY } | null => {
    const A = { x: o.x + vz.x * b.z1, y: o.y + vz.y * b.z1 }, B = { x: o.x + vz.x * b.z0, y: o.y + vz.y * b.z0 };
    if (inXY(A.x, A.y, b.rings)) return { z: b.z1, roof: true };
    let best = Infinity, ea: XY | undefined, ec: XY | undefined;
    const ex = B.x - A.x, ey = B.y - A.y;
    for (const rg of b.rings) for (let i = 0; i < rg.length; i++) {
      const a = rg[i], c = rg[(i + 1) % rg.length], fx = c.x - a.x, fy = c.y - a.y, den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - A.x) * fy - (a.y - A.y) * fx) / den, u = ((a.x - A.x) * ey - (a.y - A.y) * ex) / den;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) { best = t; ea = a; ec = c; }
    }
    return best < Infinity ? { z: b.z1 - best * (b.z1 - b.z0), roof: false, a: ea, c: ec } : null;
  };
  const boxes = things.map((th): BB => {
    if (th.card) { const [x, y] = P(th.card.p, 0); return { x0: x - th.card.half, y0: y - th.card.top, x1: x + th.card.half, y1: y + (th.card.below ?? 0) }; }
    return bboxOf(th.blocks!.flatMap((b) => b.rings.flatMap((rg) => rg.flatMap((p) => [P(p, b.z0), P(p, b.z1)]))));
  });
  const glassy = things.map((th) => !!th.blocks?.length && th.blocks.every((b) => b.glass));
  // (how high the line of sight meets thing i, or null)
  const zOf = (i: number, X: number, Y: number, o: XY): number | null => {
    const b = boxes[i], th = things[i];
    if (X < b.x0 || X > b.x1 || Y < b.y0 || Y > b.y1) return null;
    if (th.card) return (pd(th.card.p) - pd(o)) / pd(vz);
    if (th.lines && !th.lines.paths.some((pl) => pl.some((q, k) => k > 0 && segD2(X, Y, pl[k - 1], q) <= th.lines!.hw ** 2))) return null;
    let z: number | null = null;
    for (const bk of th.blocks!) { if (bk.glass && !glassy[i]) continue; const h = hit(bk, o); if (h != null && (z == null || h > z)) z = h; }
    return z;
  };
  // (the face of solid i the line of sight meets first: its block, roof or wall)
  const faceOf = (i: number, o: XY): { bk: { rings: XY[][]; z0: number; z1: number }; roof: boolean; a?: XY; c?: XY } | null => {
    let best: { bk: { rings: XY[][]; z0: number; z1: number }; z: number; roof: boolean; a?: XY; c?: XY } | null = null;
    for (const bk of things[i].blocks ?? []) { if (bk.glass) continue; const h = faceHit(bk, o); if (h && (!best || h.z > best.z)) best = { bk, ...h }; }
    return best;
  };
  return { P, pd, ray0, boxes, glassy, zOf, faceOf };
}
/** What the line of sight through a point of the paper truly meets first, glass left out: its index (-1 none) and how high. */
export function truthAt(things: OracleThing[], cam: { d: XY; r: XY; sinE: number; cosE: number }): (X: number, Y: number) => { i: number; z: number } {
  const { ray0, glassy, zOf } = sceneRays(things, cam);
  return (X, Y) => { const o = ray0(X, Y); let i = -1, z = -Infinity; for (let k = 0; k < things.length; k++) { if (glassy[k]) continue; const h = zOf(k, X, Y, o); if (h != null && h > z) { z = h; i = k; } } return { i, z }; };
}
/**
 * The check of a made-up scene painted in `order`, each thing cut where `hide` says: at each point of a grid over it
 * (`step`, paper units), what the line of sight truly meets first (an exact ray cast through every block, holes and
 * all, and every card's plane) against what was painted last there. Glass hides nothing: left out of both, and read
 * on its own, its tint against what is painted under it (`tint`, `tints`). Points within `tol` of an edge of what is in
 * front or what is painted (the pens' widths) are not counted.
 *
 * A picture that runs into a solid is let off drawn whole on its trunk's side. Where the line of sight across the
 * ground through its trunk meets the solid both before and behind the trunk (a notch, a courtyard, a thin oblique bar),
 * or the trunk stands in the footprint, the side is the face's: at a point where one of the two is painted over the
 * other that truly stands in front, by the face of the solid the line of sight meets there, by the rule the module
 * states, worked out here from the footprint alone (a wall stands before the trunk where the foot is on its inner
 * side; a roof where it covers the trunk on the paper below its height; else the solid stands before the trunk where
 * its outline nearest the foot is nearer the eye than the foot). Not where the face's side differs a pen's width off.
 */
export function sceneFaults(things: OracleThing[], cam: { d: XY; r: XY; sinE: number; cosE: number }, order: number[], hide: (Pt[][][] | null)[], step: number, tol: number): SceneReport {
  const { d, cosE } = cam, { P, pd, ray0, boxes, glassy, zOf, faceOf } = sceneRays(things, cam);
  const pos = new Array<number>(things.length).fill(-1);
  order.forEach((i, k) => { pos[i] = k; });
  const top = (X: number, Y: number) => {
    const o = ray0(X, Y);
    let t = -1, tz = -Infinity, p = -1, pz = -Infinity, g = -1;
    const gl: { i: number; z: number; shown: boolean }[] = [];
    for (let i = 0; i < things.length; i++) {
      const z = zOf(i, X, Y, o);
      if (z == null) continue;
      const shown = !inRegion(X, Y, hide[i]);
      if (glassy[i]) { gl.push({ i, z, shown }); if (shown && (g < 0 || pos[i] > pos[g])) g = i; continue; }
      if (z > tz) { tz = z; t = i; }
      if (shown && (p < 0 || pos[i] > pos[p])) { p = i; pz = z; }
    }
    return { t, tz, p, pz, g: g >= 0 && pos[g] > (p >= 0 ? pos[p] : -1) ? g : -1, gl };
  };
  // (tangled pairs: a picture into a solid at heights it spans, two footprints that share ground at heights both reach;
  // of these only the picture is let off, drawn whole on its trunk's side: two solids are cut exactly where one stands
  // nearer, and every point of them is counted. A picture runs into a solid where the solid comes within its reach of
  // its foot: a crown's radius; any other card's half its width, since a flat figure whose plane crosses a wall within
  // its box cannot be drawn right but by a cut down that plane, a line drawn nowhere. Its trunk's side by its foot)
  const tangledWith = new Set<string>(), sideOf = new Map<string, number>(), round = new Set<string>(), solidTangles: string[] = [];
  for (let i = 0; i < things.length; i++) for (let j = 0; j < things.length; j++) {
    if (i === j) continue;
    const A = things[i], B = things[j];
    if (A.card && B.blocks && !glassy[j]) {
      const c = A.card, ht = c.top / cosE, reach = c.reach ?? c.half;
      const meets = B.blocks.filter((b) => b.z1 > 0 && b.z0 < ht && (inXY(c.p.x, c.p.y, b.rings) || b.rings.some((rg) => rg.some((q, k) => dSeg(c.p, q, rg[(k + 1) % rg.length]) < reach))));
      if (!meets.length) continue;
      tangledWith.add(`${i}|${j}`); tangledWith.add(`${j}|${i}`);
      // (the trunk's side, by the solid's whole footprint: see checkDrawing's tangle)
      if (!B.blocks.some((b) => inXY(c.p.x, c.p.y, b.rings))) {
        const behind = B.blocks.some((b) => b.rings.some((rg) => rayMeets(c.p, d, rg))), before = B.blocks.some((b) => b.rings.some((rg) => rayMeets(c.p, { x: -d.x, y: -d.y }, rg)));
        if (behind !== before) sideOf.set(`${i}|${j}`, behind ? i : j);
      }
      if (!sideOf.has(`${i}|${j}`)) round.add(`${i}|${j}`);
    } else if (A.blocks && B.blocks && i < j && A.blocks.some((a) => B.blocks!.some((b) => a.z1 > b.z0 + 1e-6 && b.z1 > a.z0 + 1e-6 && footprintsMeet(a.rings, b.rings)))) solidTangles.push(`${A.tag ?? i} | ${B.tag ?? j}`);
  }
  const all = boxes.reduce((t, b) => ({ x0: Math.min(t.x0, b.x0), y0: Math.min(t.y0, b.y0), x1: Math.max(t.x1, b.x1), y1: Math.max(t.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  // (two pictures across one solid: at a point where the nearer, Y, is truly in front and the farther, X, is painted:
  // Y cut there, by a solid S tangled with it, its trunk behind S (S taken over it); X over S there, tangled with it,
  // its trunk before S (it taken over S))
  const want = (a: number, b: number) => sideOf.get(`${a}|${b}`) ?? sideOf.get(`${b}|${a}`);
  // (round the trunk: which of the two is painted over the other at a point, by the face of the solid met there)
  const solidBefore = (ci: number, si: number, X: number, Y: number): boolean | undefined => {
    const f = faceOf(si, ray0(X, Y)), p = things[ci].card!.p;
    if (!f) return undefined;
    if (!f.roof) {
      const a = f.a!, c = f.c!, l = Math.hypot(c.x - a.x, c.y - a.y) || 1, m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
      let n = { x: (c.y - a.y) / l, y: -(c.x - a.x) / l };
      if (inXY(m.x + n.x * 1e-3, m.y + n.y * 1e-3, f.bk.rings)) n = { x: -n.x, y: -n.y };
      return (p.x - a.x) * n.x + (p.y - a.y) * n.y < 0;
    }
    const [x, y0] = P(p, 0), y1 = P(p, f.bk.z1 * (1 - 1e-9))[1], up = f.bk.rings.map((rg) => rg.map((q) => P(q, f.bk.z1)));
    for (let k = 0; k <= 64; k++) if (inRings(x, y0 + ((y1 - y0) * k) / 64, up)) return true;
    let best: XY | null = null, bd = Infinity;
    for (const bk of things[si].blocks!) if (!bk.glass) for (const rg of bk.rings) for (let k = 0; k < rg.length; k++) {
      const a = rg[k], c = rg[(k + 1) % rg.length], dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1e-12, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)), q = { x: a.x + u * dx, y: a.y + u * dy }, dd = Math.hypot(q.x - p.x, q.y - p.y);
      if (dd < bd) { bd = dd; best = q; }
    }
    return !!best && pd(best) < pd(p) - 1e-6;
  };
  const wantRound = (a: number, b: number, X: number, Y: number): number | undefined => {
    const [ci, si] = things[a].card ? [a, b] : [b, a];
    if (!round.has(`${ci}|${si}`)) return undefined;
    const at = solidBefore(ci, si, X, Y);
    if (at === undefined) return undefined;
    for (let k = 0; k < 8; k++) if (solidBefore(ci, si, X + tol * Math.cos((k * Math.PI) / 4), Y + tol * Math.sin((k * Math.PI) / 4)) !== at) return undefined;
    return at ? si : ci;
  };
  const across = (Yi: number, Xi: number, X: number, Y: number, o: XY): number => {
    if (Xi < 0 || !things[Yi].card || !things[Xi].card || !inRegion(X, Y, hide[Yi])) return -1;
    for (let S = 0; S < things.length; S++) {
      if (!things[S].blocks || glassy[S] || zOf(S, X, Y, o) == null || pos[Xi] < pos[S]) continue;
      if (tangledWith.has(`${Yi}|${S}`) && tangledWith.has(`${Xi}|${S}`) && want(Yi, S) === S && want(Xi, S) === Xi) return S;
    }
    return -1;
  };
  const rep: SceneReport = { samples: 0, wrong: 0, pairs: new Map(), offSide: 0, across: 0, acrossPairs: new Map(), tint: 0, tints: new Map(), tangled: [...[...tangledWith].filter((k) => { const [a, b] = k.split('|').map(Number); return a < b; }).map((k) => { const [a, b] = k.split('|').map(Number); return `${things[a].tag ?? a} | ${things[b].tag ?? b}`; }), ...solidTangles] };
  const glassKey = (gl: { i: number; shown: boolean }[]) => gl.map((q) => `${q.i}${q.shown ? '' : '-'}`).join(' ');
  const nearEdge = (X: number, Y: number, c: { t: number; p: number; g: number; gl: { i: number; shown: boolean }[] }) => {
    const gk = glassKey(c.gl);
    for (let k = 0; k < 16; k++) { const a = (k / 16) * 2 * Math.PI, q = top(X + Math.cos(a) * tol, Y + Math.sin(a) * tol); if (q.t !== c.t || q.p !== c.p || q.g !== c.g || glassKey(q.gl) !== gk) return true; }
    return false;
  };
  const name = (i: number) => (i < 0 ? '(nothing)' : things[i].tag ?? String(i));
  for (let Y = all.y0 + step / 2; Y < all.y1; Y += step) for (let X = all.x0 + step / 2; X < all.x1; X += step) {
    rep.samples++;
    const c = top(X, Y);
    let bad = false, off = false, ring = -1;
    if (c.t >= 0 && c.t !== c.p && c.tz > (c.p >= 0 ? c.pz : -Infinity) + 1e-6) {
      const key = `${c.t}|${c.p}`;
      if (tangledWith.has(key)) { const w = want(c.t, c.p) ?? wantRound(c.t, c.p, X, Y); off = w !== undefined && w !== c.p; }
      else if ((ring = across(c.t, c.p, X, Y, ray0(X, Y))) < 0) bad = true;
    } else if (c.p >= 0 && c.t >= 0 && c.t !== c.p && tangledWith.has(`${c.t}|${c.p}`)) {
      const w = want(c.t, c.p);
      off = w !== undefined && w !== c.p;
    }
    if (ring >= 0 && !nearEdge(X, Y, c)) { rep.across++; const key = `${name(c.t)} | ${name(c.p)} (${name(ring)})`; rep.acrossPairs.set(key, (rep.acrossPairs.get(key) ?? 0) + 1); }
    // (glass: its tint over what is painted here where it stands in front of it, and only there)
    if (c.p >= 0) for (const q of c.gl) {
      const over = q.shown && pos[q.i] > pos[c.p], front = q.z > c.pz + 1e-6, behind = q.z < c.pz - 1e-6, key = `${name(q.i)} | ${name(c.p)}`;
      const tp = rep.tints.get(key) ?? rep.tints.set(key, { wrong: 0, front: 0, back: 0, card: !!things[c.p].card }).get(key)!;
      if (front) tp.front++;
      if (behind) tp.back++;
      if (((front && !over) || (behind && over)) && !nearEdge(X, Y, c)) { tp.wrong++; rep.tint++; }
    }
    if ((bad || off) && nearEdge(X, Y, c)) continue;
    if (off) rep.offSide++;
    if (!bad) continue;
    rep.wrong++;
    const key = `${name(c.t)} | ${name(c.p)}`;
    rep.pairs.set(key, (rep.pairs.get(key) ?? 0) + 1);
    rep.first ??= { X, Y, truth: name(c.t), painter: name(c.p) };
  }
  return rep;
}
