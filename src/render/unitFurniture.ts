// What stands in a unit, recognised from its plan (Z. 2026-12, of a first cut-away whose furniture was a box for
// each closed outline: "chairs are missing", "couches are not nice enough", "3d toilet?"; and, beside a line
// axonometric of a library with every chair on its legs: "is it possible to draw couple more, or better furniture
// there?").
//
// A type sheet draws a thing as its plan symbol: a chair is a square with a line for its back, a sofa a rectangle
// with its back and arms marked off, a bed a rectangle with two pillows, a toilet a pan with a round end. A symbol
// is often drawn stroke by stroke, so the strokes are joined first (stitch); then each closed outline of a thing's
// size is read by its size, its shape and the lines within it, and stands as the parts a thing of that kind has: a
// chair as a seat on four legs with a back, a sofa as a seat between a back and two arms, a table as a top on legs,
// a bed as a base and a mattress with its pillows and a bedhead, a toilet as its pan. What is not recognised stands
// as it did, a block of its kind's height with its linework on top.
//
// Heights are a kind's, not a thing's: the sheets are plans.

export type P = [number, number];
export interface Shape { pts: P[]; closed: boolean }
export type Source = 'lines' | 'fit' | 'fur';
/**
 * A thing that stands, or a part of one: its footprint, standing from `z0` to `h` over the floor (metres), the
 * linework on its top, and the legs it stands on (drawn as lines from the floor to `z0`). `kind` says what it was
 * read as.
 */
export interface Block { ring: P[]; z0: number; h: number; marks: Shape[]; of: Source; legs?: P[]; kind?: string }

/** How high the kinds of furniture stand, metres. */
export const FURNITURE_M = {
  joinery: 0.9, block: 0.45,
  seat: 0.45, seatSlab: 0.04, chairBack: 0.86, backThick: 0.04,
  cushion: 0.42, sofaBack: 0.78, sofaArm: 0.58,
  table: 0.74, lowTable: 0.36, top: 0.04, leg: 0.06,
  bedBase: 0.28, mattress: 0.5, pillow: 0.62, bedhead: 0.95,
  side: 0.5, console: 0.45, screen: [0.5, 1.05] as [number, number], stool: 0.44,
  pan: 0.4, basin: [0.7, 0.86] as [number, number], bath: 0.55,
};

export const signedArea = (r: P[]): number => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const middle = (r: P[]): P => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
export function inside(p: P, r: P[]): boolean {
  let inn = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
  }
  return inn;
}
/** How far a point is from a ring's outline, metres. */
function ringDist(p: P, r: P[]): number {
  let best = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }
  return best;
}

/**
 * A layer's strokes joined into the outlines they draw: strokes that end at one point run on as one line (where
 * more than two end there, the two that run on straightest; never one doubling back on another), a line that comes
 * back to its start is closed, and a line that starts and ends on a closed outline's edge (the second seat of a
 * sofa, drawn against the first) is closed along it.
 */
export function stitch(shapes: Shape[], tol = 0.012): Shape[] {
  const out: Shape[] = shapes.filter((s) => s.closed);
  const chains = shapes.filter((s) => !s.closed && s.pts.length >= 2).map((s) => ({ pts: s.pts.slice(), alive: true }));
  if (!chains.length || chains.length > 6000) return shapes;
  const cell = (v: number) => Math.round(v / tol), grid = new Map<string, number>(), nodePts: P[] = [];
  const nodeOf = (p: P): number => {
    const cx = cell(p[0]), cy = cell(p[1]);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const id = grid.get(`${cx + dx},${cy + dy}`);
      if (id !== undefined && Math.hypot(nodePts[id][0] - p[0], nodePts[id][1] - p[1]) <= tol) return id;
    }
    grid.set(`${cx},${cy}`, nodePts.length);
    nodePts.push(p);
    return nodePts.length - 1;
  };
  // (each chain's two ends, and the ends at each node)
  const n0: number[] = [], n1: number[] = [], ends: { c: number; end: 0 | 1 }[][] = [];
  const at = (n: number) => (ends[n] ??= []);
  chains.forEach((ch, c) => { n0[c] = nodeOf(ch.pts[0]); n1[c] = nodeOf(ch.pts[ch.pts.length - 1]); at(n0[c]).push({ c, end: 0 }); at(n1[c]).push({ c, end: 1 }); });
  const lengthOf = (pts: P[]) => { let l = 0; for (let i = 0; i + 1 < pts.length; i++) l += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); return l; };
  /** The way a chain leaves one of its ends. */
  const way = (c: number, end: 0 | 1): P => {
    const pts = chains[c].pts, a = end === 0 ? pts[0] : pts[pts.length - 1];
    for (let k = 1; k < pts.length; k++) { const b = end === 0 ? pts[k] : pts[pts.length - 1 - k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 1e-4) return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
    return [0, 0];
  };
  const flip = (c: number) => {
    chains[c].pts.reverse();
    for (const n of new Set([n0[c], n1[c]])) for (const e of at(n)) if (e.c === c) e.end = e.end === 0 ? 1 : 0;
    const t = n0[c]; n0[c] = n1[c]; n1[c] = t;
  };
  for (let node = 0; node < nodePts.length; node++) {
    for (let guard = 0; guard < 8; guard++) {
      const live = at(node).filter((e) => chains[e.c].alive);
      if (live.length < 2) break;
      let pick: [number, number] | null = null, best = -Infinity;
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = way(live[i].c, live[i].end), b = way(live[j].c, live[j].end), straight = -(a[0] * b[0] + a[1] * b[1]);
        // (two strokes that leave a point the same way lie on one another: they are not one line)
        if (straight < -0.9) continue;
        const score = (live.length === 2 ? 0 : straight * 10) + Math.min(1, (lengthOf(chains[live[i].c].pts) + lengthOf(chains[live[j].c].pts)) / 100);
        if (live.length > 2 && straight < 0.5) continue;
        if (score > best) { best = score; pick = [i, j]; }
      }
      if (!pick) break;
      const A = live[pick[0]], B = live[pick[1]];
      ends[node] = at(node).filter((e) => e !== A && e !== B);
      if (A.c === B.c) {
        // (a line that comes back to its start)
        const ch = chains[A.c];
        ch.alive = false;
        if (ch.pts.length > 3) out.push({ pts: ch.pts.slice(0, -1), closed: true }); else out.push({ pts: ch.pts, closed: false });
        continue;
      }
      if (A.end === 0) flip(A.c);
      if (B.end === 1) flip(B.c);
      const a = A.c, b = B.c;
      chains[a].pts = chains[a].pts.concat(chains[b].pts.slice(1));
      chains[b].alive = false;
      for (const e of at(n1[b])) if (e.c === b && e.end === 1) e.c = a;
      n1[a] = n1[b];
    }
  }
  const closed = out.filter((s) => s.closed);
  for (const ch of chains) {
    if (!ch.alive) continue;
    const pts = ch.pts, a = pts[0], b = pts[pts.length - 1];
    const shut = pts.length >= 3 && Math.abs(signedArea(pts)) >= 0.05 && closed.some((s) => ringDist(a, s.pts) <= 2 * tol && ringDist(b, s.pts) <= 2 * tol);
    out.push({ pts, closed: shut });
  }
  return out;
}

/** The least box about a ring, over the ways its edges run: its middle, its long axis (x) and its short (y), and half its length along each. */
interface Box { c: P; ax: P; ay: P; hx: number; hy: number }
function boxOf(ring: P[]): Box {
  let best: Box | null = null, least = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.04) continue;
    const ax: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], ay: P = [-ax[1], ax[0]];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of ring) { const x = q[0] * ax[0] + q[1] * ax[1], y = q[0] * ay[0] + q[1] * ay[1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sqm = (x1 - x0) * (y1 - y0);
    if (sqm < least - 1e-9) {
      least = sqm;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, c: P = [cx * ax[0] + cy * ay[0], cx * ax[1] + cy * ay[1]];
      best = x1 - x0 >= y1 - y0 ? { c, ax, ay, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 } : { c, ax: ay, ay: [-ax[0], -ax[1]], hx: (y1 - y0) / 2, hy: (x1 - x0) / 2 };
    }
  }
  if (best) return best;
  const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  return { c: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], ax: [1, 0], ay: [0, 1], hx: (Math.max(...xs) - Math.min(...xs)) / 2, hy: (Math.max(...ys) - Math.min(...ys)) / 2 };
}
const toLocal = (b: Box, q: P): P => [(q[0] - b.c[0]) * b.ax[0] + (q[1] - b.c[1]) * b.ax[1], (q[0] - b.c[0]) * b.ay[0] + (q[1] - b.c[1]) * b.ay[1]];
const toWorld = (b: Box, x: number, y: number): P => [b.c[0] + b.ax[0] * x + b.ay[0] * y, b.c[1] + b.ax[1] * x + b.ay[1] * y];

/**
 * A box seen from one of its four sides (0 its +x end, 1 its +y side, 2 its -x end, 3 its -y side): `w` across that
 * side, `d` from it to the side opposite, and a rectangle of it by how far along the side (from the middle) and how
 * far in from it.
 */
function fromSide(b: Box, side: number): { w: number; d: number; rect: (x0: number, x1: number, y0: number, y1: number) => P[]; at: (x: number, y: number) => P } {
  const ends = side % 2 === 0, w = 2 * (ends ? b.hy : b.hx), d = 2 * (ends ? b.hx : b.hy);
  // (the way in from the side, and the way along it)
  const inn: P = side === 0 ? [-b.ax[0], -b.ax[1]] : side === 2 ? b.ax : side === 1 ? [-b.ay[0], -b.ay[1]] : b.ay, along: P = [-inn[1], inn[0]];
  const o: P = [b.c[0] - inn[0] * (d / 2), b.c[1] - inn[1] * (d / 2)];
  const at = (x: number, y: number): P => [o[0] + along[0] * x + inn[0] * y, o[1] + along[1] * x + inn[1] * y];
  return { w, d, at, rect: (x0, x1, y0, y1) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)] };
}

interface Cand { ring: P[]; of: Source; sqm: number; box: Box; round: number; boxy: boolean; inner: Shape[]; nested: Cand[] }
function candOf(ring: P[], of: Source): Cand {
  const sqm = Math.abs(signedArea(ring)), box = boxOf(ring), c = middle(ring), rs = ring.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])), mean = rs.reduce((s, v) => s + v, 0) / rs.length;
  const round = ring.length >= 8 && rs.every((v) => Math.abs(v - mean) < 0.12 * mean) ? mean : 0;
  return { ring, of, sqm, box, round, boxy: sqm >= 0.86 * 4 * box.hx * box.hy, inner: [], nested: [] };
}
/** The strokes within a thing: its loose linework, and the outlines of what lies in it. */
const strokesIn = (c: Cand): [P, P][] => [
  ...c.inner.flatMap((s) => s.pts.slice(0, s.closed ? s.pts.length : -1).map((p, i): [P, P] => [p, s.pts[(i + 1) % s.pts.length]])),
  ...c.nested.flatMap((n) => n.ring.map((p, i): [P, P] => [p, n.ring[(i + 1) % n.ring.length]])),
];
/**
 * How far in from each of a box's four sides a line runs along it: a seat's back or its arm, marked off from its
 * cushion; 0 where no line does. A line counts between `lo` and `hi` metres in, where its strokes cover `cover` of
 * the side.
 */
function pads(c: Cand, lo: number, hi: number, cover: number): number[] {
  const b = c.box, segs = strokesIn(c).map(([p, q]) => [toLocal(b, p), toLocal(b, q)] as [P, P]);
  return [0, 1, 2, 3].map((side) => {
    const ends = side % 2 === 0, sign = side < 2 ? 1 : -1, ext = ends ? b.hx : b.hy, len = 2 * (ends ? b.hy : b.hx), got = new Map<number, number>();
    for (const [p, q] of segs) {
      const across = Math.abs(ends ? q[0] - p[0] : q[1] - p[1]), run = Math.abs(ends ? q[1] - p[1] : q[0] - p[0]);
      if (run < 0.05 || across > 0.12 * run) continue;
      const dist = ext - sign * ((ends ? p[0] + q[0] : p[1] + q[1]) / 2);
      if (dist < lo || dist > hi) continue;
      const key = Math.round(dist / 0.02);
      got.set(key, (got.get(key) ?? 0) + run);
    }
    let best = 0, most = 0;
    for (const [key, run] of got) if (run >= cover * len && run > most) { most = run; best = key * 0.02; }
    return best;
  });
}
/** The side a seat's back is on, by the sides a line is marked off along: the one opposite the only side left open; of two that meet, the deeper; the only one. None where the lines do not say. */
function backOf(p: number[]): number {
  const got = [0, 1, 2, 3].filter((s) => p[s] > 0);
  if (got.length === 3) return ([0, 1, 2, 3].find((s) => p[s] === 0)! + 2) % 4;
  if (got.length === 1) return got[0];
  if (got.length === 2 && (got[0] + 2) % 4 !== got[1]) return p[got[0]] >= p[got[1]] ? got[0] : got[1];
  return -1;
}

const octagon = (c: P, r: number): P[] => Array.from({ length: 8 }, (_, i): P => [c[0] + r * Math.cos((i + 0.5) * Math.PI / 4), c[1] + r * Math.sin((i + 0.5) * Math.PI / 4)]);

/**
 * What stands in a unit, from the closed outlines of a thing's size (`found`) and the layer's other linework
 * (`loose`): the parts each thing stands as, and the linework that stays on the floor (a rug, with what is drawn on
 * it; whatever lies on nothing that stands). `cutM` is how high the storey is cut: what is built to the ceiling (a
 * robe) stands to it.
 */
export function furnish(found: { ring: P[]; of: Source }[], loose: (Shape & { of: Source })[], cutM: number): { blocks: Block[]; floor: (Shape & { of: Source })[] } {
  const F = FURNITURE_M, blocks: Block[] = [], floor: (Shape & { of: Source })[] = [];
  let cands = found.map((f) => candOf(f.ring, f.of));
  // a sofa drawn seat by seat is one sofa: two outlines as deep as one another, side by side
  for (let again = true; again;) {
    again = false;
    outer: for (let i = 0; i < cands.length; i++) for (let j = 0; j < cands.length; j++) {
      const a = cands[i], b = cands[j];
      if (i === j || a.of !== 'fur' || b.of !== 'fur' || !a.boxy || !b.boxy || a.round || b.round) continue;
      const pts = b.ring.map((q) => toLocal(a.box, q)), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), t = 0.03;
      const beside = Math.abs(y0 + a.box.hy) < t && Math.abs(y1 - a.box.hy) < t && (Math.abs(x0 - a.box.hx) < t || Math.abs(x1 + a.box.hx) < t);
      const deep = 2 * a.box.hy, long = 2 * a.box.hx + (x1 - x0);
      if (!beside || deep < 0.6 || deep > 1.2 || long > 3.6 || x1 - x0 < 0.4) continue;
      const lx0 = Math.min(-a.box.hx, x0), lx1 = Math.max(a.box.hx, x1);
      const joined = candOf([toWorld(a.box, lx0, -a.box.hy), toWorld(a.box, lx1, -a.box.hy), toWorld(a.box, lx1, a.box.hy), toWorld(a.box, lx0, a.box.hy)], 'fur');
      // (where they met is a line between two cushions)
      const seam = Math.abs(x0 - a.box.hx) < t ? a.box.hx : -a.box.hx;
      joined.inner.push({ pts: [toWorld(a.box, seam, -a.box.hy), toWorld(a.box, seam, a.box.hy)], closed: false });
      cands = cands.filter((c) => c !== a && c !== b);
      cands.push(joined);
      again = true;
      break outer;
    }
  }
  cands.sort((a, b) => b.sqm - a.sqm);
  const lies = (c: Cand, on: Cand) => c.sqm < 0.98 * on.sqm && inside(middle(c.ring), on.ring) && c.ring.filter((q) => inside(q, on.ring) || ringDist(q, on.ring) < 0.03).length >= 0.75 * c.ring.length;
  const pillowLike = (c: Cand) => c.boxy && 2 * c.box.hy >= 0.26 && 2 * c.box.hy <= 0.62 && 2 * c.box.hx >= 0.38 && 2 * c.box.hx <= 0.98;
  const chairSize = (c: Cand) => !c.round && c.boxy && 2 * c.box.hy >= 0.32 && 2 * c.box.hx <= 0.62;
  // a rug: loose furniture's largest outlines, with neither pillows on them nor chairs at them
  const isBed = (c: Cand) => c.of === 'fur' && c.boxy && 2 * c.box.hx >= 1.75 && 2 * c.box.hx <= 2.35 && 2 * c.box.hy >= 0.8 && cands.some((p) => p !== c && p.of === c.of && pillowLike(p) && lies(p, c));
  const seatsAt = (c: Cand) => cands.filter((s) => s !== c && s.of === c.of && chairSize(s) && !lies(s, c) && ringDist(s.box.c, c.ring) <= 0.4).length;
  const rugs = new Set(cands.filter((c) => c.of === 'fur' && c.boxy && !c.round && c.sqm >= 2.2 && !isBed(c) && seatsAt(c) < 2));
  for (const r of rugs) floor.push({ pts: r.ring, closed: true, of: r.of });
  // what lies on a thing is drawn on it; the rest stand each on the floor
  const top: Cand[] = [];
  for (const c of cands) {
    if (rugs.has(c)) continue;
    const on = top.find((s) => s.of === c.of && lies(c, s));
    if (on) on.nested.push(c); else top.push(c);
  }
  const rest: (Shape & { of: Source })[] = [];
  for (const s of loose) {
    const m = s.pts[Math.floor(s.pts.length / 2)], on = top.find((b) => b.of === s.of && (inside(m, b.ring) || inside(middle(s.pts), b.ring)));
    if (on) on.inner.push(s); else rest.push(s);
  }
  const marksOf = (c: Cand): Shape[] => [...c.nested.map((n) => ({ pts: n.ring, closed: true })), ...c.inner];
  const plain = (c: Cand, h: number, kind: string) => { blocks.push({ ring: c.ring, z0: 0, h, marks: marksOf(c), of: c.of, kind }); };
  const box = (ring: P[], z0: number, h: number, of: Source, kind: string, more: Partial<Block> = {}) => { blocks.push({ ring, z0, h, marks: [], of, kind, ...more }); };

  // seats first: a table is as high as the chairs at it say
  const tableLike = (c: Cand) => !rugs.has(c) && !isBed(c) && (c.round ? 2 * c.round >= 0.55 : c.boxy && 2 * c.box.hy >= 0.5 && c.sqm >= 0.3);
  const chairs = new Set<Cand>(), done = new Set<Cand>();
  for (const c of top) {
    if (c.of === 'fit' || c.round || !c.boxy || isBed(c)) continue;
    const L = 2 * c.box.hx, S = 2 * c.box.hy;
    if (S < 0.32 || L > 3.6 || S > 1.25) continue;
    const p = pads(c, 0.018, 0.36, 0.45), back = backOf(p);
    const upholstered = back >= 0 && (p[back] >= 0.09 || L > 0.62) && (L > 0.62 || [0, 1, 2, 3].filter((s) => p[s] > 0).length >= 2);
    if (upholstered && S >= 0.5) {
      // a sofa or an armchair: a seat between its back and its arms
      const v = fromSide(c.box, back), tb = Math.min(0.3, Math.max(0.14, p[back])), arm = (s: number) => (p[s] > 0 ? Math.min(0.25, Math.max(0.1, p[s])) : 0);
      const kind = L >= 1.3 ? 'sofa' : 'armchair';
      // (which of the box's sides is to the left, seen from the back: the arms are told apart by where their lines are)
      const leftIs = toLocal(c.box, v.at(-v.w / 2, v.d / 2)), sideLeft = Math.abs(leftIs[0]) > Math.abs(leftIs[1]) ? (leftIs[0] > 0 ? 0 : 2) : leftIs[1] > 0 ? 1 : 3;
      const a0 = arm(sideLeft), a1 = arm((sideLeft + 2) % 4);
      box(v.rect(-v.w / 2, v.w / 2, 0, tb), 0, F.sofaBack, c.of, kind);
      if (a0 > 0) box(v.rect(-v.w / 2, -v.w / 2 + a0, tb, v.d), 0, F.sofaArm, c.of, kind);
      if (a1 > 0) box(v.rect(v.w / 2 - a1, v.w / 2, tb, v.d), 0, F.sofaArm, c.of, kind);
      const s0 = -v.w / 2 + a0, s1 = v.w / 2 - a1, seats = Math.max(1, Math.round((s1 - s0) / 0.8));
      const seams: Shape[] = Array.from({ length: seats - 1 }, (_, i) => ({ pts: [v.at(s0 + ((s1 - s0) * (i + 1)) / seats, tb), v.at(s0 + ((s1 - s0) * (i + 1)) / seats, v.d)], closed: false }));
      box(v.rect(s0, s1, tb, v.d), 0, F.cushion, c.of, kind, { marks: seams });
      done.add(c);
      continue;
    }
    if (!chairSize(c)) continue;
    // a chair: a line for its back, or a table to sit at (its back then away from the table)
    const table = top.filter((t) => t !== c && t.of === c.of && tableLike(t) && t.sqm >= 0.35 && ringDist(c.box.c, t.ring) <= 0.4).sort((a, b) => ringDist(c.box.c, a.ring) - ringDist(c.box.c, b.ring))[0];
    let side = back;
    if (side < 0 && table) {
      const tc = table.round ? middle(table.ring) : table.box.c, away = toLocal(c.box, tc);
      side = Math.abs(away[0]) / c.box.hx >= Math.abs(away[1]) / c.box.hy ? (away[0] > 0 ? 2 : 0) : away[1] > 0 ? 3 : 1;
    }
    if (side < 0) continue;
    const v = fromSide(c.box, side), inl = 0.045;
    box(v.rect(-v.w / 2, v.w / 2, 0, v.d), F.seat - F.seatSlab, F.seat, c.of, 'chair', { legs: [v.at(-v.w / 2 + inl, inl), v.at(v.w / 2 - inl, inl), v.at(v.w / 2 - inl, v.d - inl), v.at(-v.w / 2 + inl, v.d - inl)] });
    box(v.rect(-v.w / 2, v.w / 2, 0, F.backThick), F.seat, F.chairBack, c.of, 'chair');
    chairs.add(c); done.add(c);
  }
  const seated = (c: Cand) => [...chairs].filter((s) => s.of === c.of && ringDist(s.box.c, c.ring) <= 0.4).length;
  const legsOf = (v: ReturnType<typeof fromSide>, z: number, of: Source, kind: string) => {
    const t = F.leg, inl = 0.06;
    for (const [x, y] of [[-v.w / 2 + inl, inl], [v.w / 2 - inl - t, inl], [v.w / 2 - inl - t, v.d - inl - t], [-v.w / 2 + inl, v.d - inl - t]]) box(v.rect(x, x + t, y, y + t), 0, z, of, kind);
  };
  for (const c of top) {
    if (done.has(c)) continue;
    const L = 2 * c.box.hx, S = 2 * c.box.hy;
    if (c.of === 'fit') {
      // a toilet: a pan with a round end; a basin: a bowl in a slab on the wall; a robe: a rail of hangers. A bath is
      // its bowl, however narrow it is drawn (Z. 2026-12's floors had a bath 575 mm wide standing as a wardrobe, the
      // rounded corners of its bowl read as hangers): a robe has none
      const ends = c.ring.map((q) => toLocal(c.box, q)[0]), endA = ends.filter((x) => x > 0.5 * c.box.hx).length, endB = ends.filter((x) => x < -0.5 * c.box.hx).length;
      if (!c.round && Math.max(endA, endB) >= 5 && Math.min(endA, endB) <= 3 && S >= 0.28 && S <= 0.46 && L >= 0.42 && L <= 0.8) { blocks.push({ ring: c.ring, z0: 0, h: F.pan, marks: marksOf(c), of: c.of, kind: 'toilet' }); continue; }
      const bowl = [...c.nested.map((n) => n.ring), ...c.inner.filter((s) => s.pts.length >= 3).map((s) => s.pts)].some((r) => { const b = boxOf(r); return 4 * b.hx * b.hy >= 0.35 * c.sqm; });
      // (a tub: the bowl a ring of its own that takes most of the thing, as a sink in a bench does not)
      const tub = c.nested.some((n) => { const b = boxOf(n.ring); return 4 * b.hx * b.hy >= 0.5 * c.sqm; });
      if (c.boxy && L >= 1.3 && L <= 1.95 && S >= 0.55 && S <= 0.98 && bowl && (S >= 0.62 || tub)) { plain(c, F.bath, 'bath'); continue; }
      if (c.boxy && L >= 0.35 && L <= 0.8 && S >= 0.28 && S <= 0.56 && bowl) { blocks.push({ ring: c.ring, z0: S >= 0.47 ? 0 : F.basin[0], h: F.basin[1], marks: marksOf(c), of: c.of, kind: 'basin' }); continue; }
      const hangers = strokesIn(c).filter(([p, q]) => { const a = toLocal(c.box, p), b = toLocal(c.box, q), dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), l = Math.hypot(dx, dy); return l >= 0.08 && l <= 0.6 && dx > 0.3 * l && dy > 0.3 * l; }).length;
      if (c.boxy && S >= 0.45 && S <= 0.78 && L >= 0.8 && hangers >= 3 && !bowl) { plain(c, cutM, 'robe'); continue; }
      plain(c, c.sqm >= 0.55 ? F.joinery : F.block, 'joinery');
      continue;
    }
    if (c.round) {
      const d = 2 * c.round, mid = middle(c.ring);
      if (d < 0.55) { plain(c, F.stool, 'stool'); continue; }
      if (c.of === 'lines' && c.sqm > 0.8 && seated(c) < 2) { floor.push({ pts: c.ring, closed: true, of: c.of }, ...marksOf(c).map((m) => ({ ...m, of: c.of }))); continue; }
      // a round table: its top on a foot
      const z = seated(c) >= 1 ? F.table : F.lowTable;
      box(octagon(mid, Math.min(0.24, 0.3 * d)), 0, 0.04, c.of, 'table');
      box(octagon(mid, 0.05), 0.04, z - F.top, c.of, 'table');
      blocks.push({ ring: c.ring, z0: z - F.top, h: z, marks: [], of: c.of, kind: 'table' });
      continue;
    }
    if (isBed(c)) {
      // a bed: its head where its pillows are; a base, a mattress, the pillows on it, a bedhead
      const pillows = c.nested.filter(pillowLike), pc = middle(pillows.map((p) => p.box.c)), pl = toLocal(c.box, pc);
      const dists = [c.box.hx - pl[0], c.box.hy - pl[1], c.box.hx + pl[0], c.box.hy + pl[1]], head = dists.indexOf(Math.min(...dists)), v = fromSide(c.box, head), th = 0.06;
      box(v.rect(-v.w / 2, v.w / 2, 0, th), 0, F.bedhead, c.of, 'bed');
      box(v.rect(-v.w / 2, v.w / 2, th, v.d), 0, F.bedBase, c.of, 'bed');
      box(v.rect(-v.w / 2, v.w / 2, th, v.d), F.bedBase, F.mattress, c.of, 'bed', { marks: [{ pts: [v.at(-v.w / 2, Math.min(v.d * 0.45, 0.85)), v.at(v.w / 2, Math.min(v.d * 0.45, 0.85))], closed: false }] });
      for (const p of pillows) box(p.ring, F.mattress, F.pillow, c.of, 'bed');
      continue;
    }
    if (c.boxy && S <= 0.48 && L >= 0.9) {
      // a console or a media unit: a low cabinet, a screen on it where one is drawn
      plain(c, F.console, 'console');
      const screen = c.inner.filter((s) => s.closed).map((s) => boxOf(s.pts)).find((b) => 2 * b.hy <= 0.1 && 2 * b.hx >= 0.5);
      if (screen) { blocks[blocks.length - 1].marks = []; const t = Math.max(screen.hy, 0.02); box([toWorld(screen, -screen.hx, -t), toWorld(screen, screen.hx, -t), toWorld(screen, screen.hx, t), toWorld(screen, -screen.hx, t)], F.screen[0], F.screen[1], c.of, 'console'); }
      continue;
    }
    if (c.boxy && S >= 0.5 && c.sqm >= 0.3) {
      // a table: its top on four legs, as high as a table one sits at where chairs stand at it, low where none do
      // (on the layer the doors and windows are drawn on, an outline larger than a small table's is one only with its chairs)
      if (c.of === 'lines' && c.sqm > 0.8 && seated(c) < 2) { floor.push({ pts: c.ring, closed: true, of: c.of }, ...marksOf(c).map((m) => ({ ...m, of: c.of }))); continue; }
      const z = seated(c) >= 1 ? F.table : F.lowTable, v = fromSide(c.box, 3);
      legsOf(v, z - F.top, c.of, 'table');
      blocks.push({ ring: c.ring, z0: z - F.top, h: z, marks: [], of: c.of, kind: 'table' });
      continue;
    }
    if (chairSize(c) && c.of === 'fur') { plain(c, F.side, 'side'); blocks[blocks.length - 1].marks = []; continue; }
    plain(c, F.block, 'block');
  }
  for (const s of rest) floor.push(s);
  return { blocks, floor };
}
