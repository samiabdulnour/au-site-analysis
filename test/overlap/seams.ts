/**
 * Where a 3D drawing's cuts run, against what is drawn: a picture (a crown, a person, a bicycle, a shrub, a tuft, a hill), or
 * anything else cut where something stands in front of it, may be cut only along a line that is drawn, an edge of
 * what hides it as it is painted (a wall's corner, a roof's or an eave's edge, a ground line, an outline) or the
 * frame; never along the upright plane of a picture meeting a wall or a roof, nor along a seam between two convex
 * pieces of one building, nor along any other line drawn nowhere, which slices a round crown flat (Z. 2026-12, of a
 * tree in the notch of an L-shaped neighbour: "the tree here is wrong. the overlaing issues. please try to solve it
 * once for all. its reaccuring"; the crowns of the first round's fix, cut flat down the middle of a wall face where no
 * edge is drawn). Like the oracle (oracle.ts), it knows nothing of how the drawing orders and cuts what it paints: it
 * does not read render/occlusion.ts. It reads the drawing's record (render/audit.ts): each thing's own SVG as painted
 * (`drawn`), in the order painted, and its cut (`clip`), and the floors page's lines over its town with theirs.
 *
 *   the picture   every thing's own SVG laid in the order painted, each element its fill, its stroke (a band its
 *                 half width each side of its line) or its picture (a PNG's own alpha), inside every cut it lies
 *                 under: what is on top at any point of the paper, and whether a line's ink is on top there.
 *   a cut         the edge of the clip that keeps a thing off where it is hidden (the thing's own, a prism's within
 *                 its building, a line's on the floors page), read every `step` mm of the paper along it. A reading
 *                 counts where it lies within the thing's own drawn shape (a crown's or a figure's picture, not its
 *                 box), the thing would be painted just on its hidden side too (a cut along its own outline hides
 *                 nothing), and it is seen (the thing on top just on its shown side), within the frame.
 *   drawn         a reading lies on a line that is drawn where a stroke of what hides the thing there (what is on
 *                 top a hair into the cut's hidden side, and a little further in) runs with its middle line within its
 *                 half width and `slack` of it, and that stroke's ink is on top beside it, anywhere across its width
 *                 (the line is seen, not painted over); or it lies within `slack` of the frame. The cut of a thing is
 *                 grown by the half width of the line of what hides it (its pen), so its edge runs along the outer
 *                 edge of that line's ink: within its half width. Another thing's line the cut happens to run beside
 *                 is not what hides it, and does not count. So too a stroke of the thing's own that runs along the
 *                 cut's edge (within `along` of its direction), the edge of its ink within `slack` of the reading
 *                 either way, its ink on top beside it: the thing's own edge where it meets what hides it, drawn (a
 *                 future's glass where it runs into a building, the crease, in its own pen, laid on the shown side of
 *                 the cut, the edge of its ink on the cut's). A line of its own that crosses the cut does not count,
 *                 nor one the cut runs through the middle of.
 *   nowhere       every other reading. Consecutive ones on an edge are one stretch; a stretch of `minLen` mm or more
 *                 is listed, with its length, the thing, what shows through the cut there (the occluder: on top just
 *                 on its hidden side), the drawing and its middle on the page (mm), and a cause read off the geometry
 *                 (`SeamClass`).
 */
import { inflateSync } from 'node:zlib';
import type { XY } from '../../src/lib/geo.js';
import type { AxoRecord, FloorsRecord, AuditItem, AuditPrism } from '../../src/render/audit.js';

type Pt = [number, number];
type BB = { x0: number; y0: number; x1: number; y1: number };
/** An affine map of the plane: x' = a x + c y + e, y' = b x + d y + f. */
type Mat = [number, number, number, number, number, number];

export interface SeamOptions {
  /**
   * Millimetres of the paper past a line's half width that a cut's edge may lie off its middle line and still run
   * along it: 0.05. A cut is the box less what hides the thing, grown by the half width of the line of what hides it
   * by an octagon (from 0.924 of it to all of it: never past the ink), written to the hundredth of a drawing unit
   * (0.005 of a unit each way, 0.01 mm at the largest scale the decks draw, two millimetres to the unit); a curved
   * line is read as chords (a crown's scallop, an arc: its chords stray from it by less than a hundredth of a
   * millimetre at its pitch). On Lidcombe's Kingfisher deck, every reading along a cut that runs along a line lies
   * within 0.02 mm of its ink, and past that the readings thin out evenly to a millimetre (no second crowd): the
   * slack takes twice the one with room to spare and is still a fifth of the thinnest line the decks draw round
   * what hides (Kingfisher's town, 0.24 mm wide on the floors page).
   */
  slack?: number;
  /** The pitch of the readings along a cut's edge, mm. */
  step?: number;
  /**
   * Degrees within which a stroke of the cut thing's own runs along its cut's edge, to count as the line the cut runs
   * along: 10. The two are laid along one line, each written to a hundredth of a drawing unit, so on a stretch of a
   * millimetre or more they part by a degree or so; a line of its own that crosses the cut (a glass's edge across its
   * crease, a stem across a cut through a crown) meets it far wider.
   */
  along?: number;
  /** The least length of a stretch drawn nowhere to list, mm (a pen's width). */
  minLen?: number;
  /** Millimetres of the paper within which a stretch's line is the line a cause draws (the upright of a card's plane on a wall, a seam's upright): the cut is grown by the pen of what hides it. */
  causeTol?: number;
  /** Keep, for every reading seen within a thing's shape, how far past its half width the nearest seen line runs (mm): for a histogram. */
  gaps?: boolean;
  /** Keep each stretch's readings (page mm). */
  points?: boolean;
}
/**
 * Why a cut runs where nothing is drawn, read off the geometry at the middle of the stretch:
 *   a  a picture's card plane meets a wall: the stretch on the upright where that wall's face crosses the plane of the
 *      picture's card (the depth of its foot), as the occluder is struck there;
 *   b  a picture's card plane meets a roof: on the level line where the roof crosses the card's plane;
 *   c  a seam between convex pieces of one building: on an upright through a corner of the occluder's footprint (the
 *      convex pieces are slabs across the paper, cut at its corners), not a line of (a) or (b);
 *   d  a solid cut by another where each stands in front of the other somewhere, whether or not they run into each
 *      other: the cut a ring of rules (or a pair's own split) forced, along an upright through a corner of either.
 *      Not glass: glass is painted after a solid it meets by its own rule, never in a ring, and cut where the solid
 *      stands nearer, so a stretch of its cut on such an upright is a seam of the solid's pieces (e);
 *   e  a solid cut by another solid along an upright through a corner of either footprint (a piece's seam);
 *   f  two solids that run into each other, cut along where their faces meet (a true crease, drawn nowhere);
 *   g  a line (a dimension's, a lift's, a witness's, a foot line, an envelope's) cut where nothing drawn ends;
 *   h  anything else (said in `why`): nothing stands nearer there (the ground shows), or a solid does that is painted
 *      nowhere there (a fence drawn as rails and posts, hiding as its panel), a picture through another's cut, or the
 *      line is none of the above.
 *   o  a solid's line hidden by its cut where nothing that stands in front of it shows instead: the cut shows the
 *      ground, or what stands behind it, as a fence's open panel took a farther fence's rails off at a corner (a
 *      stretch along the line hidden, not along the cut's edge, which ran on the nearer fence's drawn rails and post);
 *   p  painted over, not cut: a picture, a fence, a hedge or a vehicle painted over by a later fill of a solid along
 *      that fill's edge where no line of what covers it is drawn (a white plate or band with no outline laid over the
 *      town).
 *
 * Painted over: most of what hides a thing hides it by being painted after it, not by a cut. The edge of every fill
 * of a solid painted after a picture, a fence, a hedge or a vehicle, where it runs across that thing's drawn shape
 * with the thing on top a hair outside the fill and painted over a hair inside it, is read as a cut's edge is: on a
 * drawn line of what covers it there, or the frame; else drawn nowhere (p). A picture painted over a farther one
 * covers it by its own drawn shape, and is not read so.
 */
export type SeamClass = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'o' | 'p';
export interface Seam {
  drawing: string; thing: string; kind: string; occluder: string; occKind: string;
  lengthMm: number; at: [number, number]; extent: [number, number, number, number];
  cls: SeamClass; why: string; points?: Pt[];
}
/**
 * A thing's cut as read: how long its edge runs within the thing's drawn shape where it is seen (mm), how much of that
 * on a drawn line, how much nowhere, and the stretches listed; and, of a picture, how much of what it would paint
 * within the frame its cut takes (`hidden`, a share, on a grid a fifth of a millimetre apart: 0 where it takes nothing
 * of it, 1 where all).
 */
export interface CutRead { thing: string; kind: string; shownMm: number; drawnMm: number; nowhereMm: number; seams: Seam[]; at: [number, number]; hidden?: number }
/** A reading's gap: how far past its half width the nearest seen line runs (mm; Infinity where none within reach), where (page mm), of what. */
export interface Gap { mm: number; at: [number, number]; thing: string }
/**
 * What the reading could not take as painted, each a fault of the check, not let off: an element of a tag it does not
 * know painted (it would be left out of the picture), a clip path that names no clip (the element read uncut), a PNG
 * it cannot decode (8-bit, not interlaced, any colour type but a palette's: else read wholly opaque).
 */
export interface SeamReport { id: string; cuts: CutRead[]; seams: Seam[]; gaps?: Gap[]; unread: string[] }

// ---------- the SVG, as painted ----------
const MUL = (m: Mat, n: Mat): Mat => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ID: Mat = [1, 0, 0, 1, 0, 0];
const ap = (m: Mat, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const inv = (m: Mat): Mat => { const det = m[0] * m[3] - m[1] * m[2] || 1e-12; return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]; };
function transformOf(s: string): Mat {
  let m = ID;
  for (const t of s.matchAll(/(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = t[2].split(/[\s,]+/).filter(Boolean).map(Number);
    let n: Mat = ID;
    if (t[1] === 'translate') n = [1, 0, 0, 1, v[0], v[1] ?? 0];
    else if (t[1] === 'scale') n = [v[0], 0, 0, v[1] ?? v[0], 0, 0];
    else if (t[1] === 'matrix') n = v.slice(0, 6) as Mat;
    else if (t[1] === 'rotate') {
      const a = (v[0] * Math.PI) / 180, c = Math.cos(a), s2 = Math.sin(a), cx = v[1] ?? 0, cy = v[2] ?? 0;
      n = MUL(MUL([1, 0, 0, 1, cx, cy], [c, s2, -s2, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (t[1] === 'skewX') n = [1, 0, Math.tan((v[0] * Math.PI) / 180), 1, 0, 0];
    else n = [1, Math.tan((v[0] * Math.PI) / 180), 0, 1, 0, 0];
    m = MUL(m, n);
  }
  return m;
}
const attrsOf = (s: string) => { const a: Record<string, string> = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; for (const m of (a.style ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) a[m[1]] = m[2].trim(); return a; };
/** An SVG path's sub-paths as point lists, every command, an arc by its own curve. */
export function pathPoints(d: string): { pts: Pt[]; closed: boolean }[] {
  const toks = d.match(/[MLHVQCSTZAmlhvqcstza]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const subs: { pts: Pt[]; closed: boolean }[] = [];
  let cur: { pts: Pt[]; closed: boolean } | null = null, x = 0, y = 0, sx = 0, sy = 0, cmd = '', i = 0, qx = 0, qy = 0, cx2 = 0, cy2 = 0, last = '';
  const num = () => Number(toks[i++]);
  const flag = () => { const t = toks[i]; if (t.length > 1 && (t[0] === '0' || t[0] === '1') && !t.includes('.') && !/e/i.test(t)) { toks[i] = t.slice(1); return Number(t[0]); } i++; return Number(t); };
  const start = () => { if (!cur) { cur = { pts: [[x, y]], closed: false }; subs.push(cur); } return cur; };
  while (i < toks.length) {
    if (/^[A-Za-z]$/.test(toks[i])) cmd = toks[i++];
    if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { if (cur) { cur.closed = true; x = sx; y = sy; } cur = null; last = 'Z'; cmd = ''; continue; }
    if (i >= toks.length || /^[A-Za-z]$/.test(toks[i])) { cmd = ''; continue; }
    if (C === 'M') { x = num() + ox; y = num() + oy; cur = { pts: [[x, y]], closed: false }; subs.push(cur); sx = x; sy = y; cmd = rel ? 'l' : 'L'; last = 'M'; continue; }
    const c = start();
    if (C === 'L') { x = num() + ox; y = num() + oy; c.pts.push([x, y]); }
    else if (C === 'H') { x = num() + ox; c.pts.push([x, y]); }
    else if (C === 'V') { y = num() + oy; c.pts.push([x, y]); }
    else if (C === 'Q' || C === 'T') {
      let px: number, py: number;
      if (C === 'Q') { px = num() + ox; py = num() + oy; } else { px = last === 'Q' || last === 'T' ? 2 * x - qx : x; py = last === 'Q' || last === 'T' ? 2 * y - qy : y; }
      const ex = num() + ox, ey = num() + oy;
      for (let t = 1; t <= 10; t++) { const u = t / 10; c.pts.push([(1 - u) ** 2 * x + 2 * (1 - u) * u * px + u * u * ex, (1 - u) ** 2 * y + 2 * (1 - u) * u * py + u * u * ey]); }
      qx = px; qy = py; x = ex; y = ey;
    } else if (C === 'C' || C === 'S') {
      let ax: number, ay: number;
      if (C === 'C') { ax = num() + ox; ay = num() + oy; } else { ax = last === 'C' || last === 'S' ? 2 * x - cx2 : x; ay = last === 'C' || last === 'S' ? 2 * y - cy2 : y; }
      const bx = num() + ox, by = num() + oy, ex = num() + ox, ey = num() + oy;
      for (let t = 1; t <= 12; t++) { const u = t / 12, w = 1 - u; c.pts.push([w ** 3 * x + 3 * w * w * u * ax + 3 * w * u * u * bx + u ** 3 * ex, w ** 3 * y + 3 * w * w * u * ay + 3 * w * u * u * by + u ** 3 * ey]); }
      cx2 = bx; cy2 = by; x = ex; y = ey;
    } else if (C === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num());
      const phi = (num() * Math.PI) / 180, large = flag(), sweep = flag(), ex = num() + ox, ey = num() + oy;
      // (the arc by its centre: SVG's own conversion from its ends)
      const cp = Math.cos(phi), sp = Math.sin(phi), dx2 = (x - ex) / 2, dy2 = (y - ey) / 2, x1 = cp * dx2 + sp * dy2, y1 = -sp * dx2 + cp * dy2;
      if (rx < 1e-12 || ry < 1e-12) c.pts.push([ex, ey]);
      else {
        const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
        if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
        const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
        const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / (den || 1e-12)));
        const cxp = (co * rx * y1) / ry, cyp = (-co * ry * x1) / rx, ccx = cp * cxp - sp * cyp + (x + ex) / 2, ccy = sp * cxp + cp * cyp + (y + ey) / 2;
        const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
        const t1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
        let dt = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
        const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 24)));
        for (let k = 1; k <= n; k++) { const t = t1 + (dt * k) / n; c.pts.push([ccx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, ccy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp]); }
      }
      x = ex; y = ey;
    } else { i++; continue; }
    last = C;
  }
  return subs;
}
const ellipsePts = (cx: number, cy: number, rx: number, ry: number): Pt[] => Array.from({ length: 72 }, (_, k) => [cx + rx * Math.cos((k * Math.PI) / 36), cy + ry * Math.sin((k * Math.PI) / 36)] as Pt);

/** A PNG's alpha, from a data URI (8-bit, not interlaced, any colour type but a palette's); null where it is not one. */
const pngCache = new Map<string, { w: number; h: number; alpha: Uint8Array } | null>();
function pngAlpha(uri: string): { w: number; h: number; alpha: Uint8Array } | null {
  const key = uri.length > 200 ? `${uri.length}:${uri.slice(-120)}:${uri.slice(22, 140)}` : uri;
  if (pngCache.has(key)) return pngCache.get(key)!;
  let out: { w: number; h: number; alpha: Uint8Array } | null = null;
  try {
    const m = /^data:image\/png;base64,(.*)$/.exec(uri);
    if (m) {
      const b = Buffer.from(m[1], 'base64');
      let p = 8, w = 0, h = 0, depth = 8, type = 6;
      const idat: Buffer[] = [];
      while (p < b.length) {
        const len = b.readUInt32BE(p), t = b.toString('ascii', p + 4, p + 8), data = b.subarray(p + 8, p + 8 + len);
        if (t === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; if (data[12] !== 0) depth = -1; }
        else if (t === 'IDAT') idat.push(data);
        p += 12 + len;
      }
      const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type as 0 | 2 | 4 | 6];
      if (depth === 8 && ch) {
        const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, px = new Uint8Array(h * stride), alpha = new Uint8Array(w * h);
        for (let yy = 0; yy < h; yy++) {
          const f = raw[yy * (stride + 1)], row = raw.subarray(yy * (stride + 1) + 1, (yy + 1) * (stride + 1)), o = yy * stride;
          for (let xx = 0; xx < stride; xx++) {
            const a = xx >= ch ? px[o + xx - ch] : 0, up = yy ? px[o - stride + xx] : 0, ul = yy && xx >= ch ? px[o - stride + xx - ch] : 0;
            let v = row[xx];
            if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
            else if (f === 4) { const pp = a + up - ul, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - ul); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; }
            px[o + xx] = v & 255;
          }
        }
        for (let k = 0; k < w * h; k++) alpha[k] = ch === 4 ? px[k * 4 + 3] : ch === 2 ? px[k * 2 + 1] : 255;
        out = { w, h, alpha };
      }
    }
  } catch { out = null; }
  pngCache.set(key, out);
  return out;
}

/** One element as painted: its fill (opaque enough to hide what is under it), its stroke, or its picture; inside all its clips. */
interface Prim {
  thing: number; seq: number;
  fill?: { rings: Pt[][]; evenodd: boolean };
  /** Its stroke: each line (a closed one ends where it starts), its half width, and how its open ends are capped. */
  stroke?: { lines: Pt[][]; hw: number; open: boolean[]; cap: 'butt' | 'round' | 'square' };
  image?: { m: Mat; x: number; y: number; w: number; h: number; png: { w: number; h: number; alpha: Uint8Array } | null };
  clips: number[];
  /** The cuts within its thing it lies under (data-cut groups), by clip. */
  cuts: number[];
  bb: BB;
}
interface ClipDef { rings: Pt[][]; evenodd: boolean; bb: BB; d?: string; id: string }

const bbOf = (pts: Pt[]): BB => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; };
const grow = (b: BB, m: number): BB => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
const inBB = (b: BB, x: number, y: number) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
/** Inside rings, even-odd or by winding. */
function inside(x: number, y: number, rings: Pt[][], evenodd: boolean): boolean {
  let wn = 0, c = false;
  for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    const a = rg[j], b = rg[i];
    if ((a[1] > y) !== (b[1] > y)) {
      const xc = ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0];
      if (x < xc) { c = !c; wn += b[1] > a[1] ? 1 : -1; }
    }
  }
  return evenodd ? c : wn !== 0;
}
const segD2 = (x: number, y: number, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-18, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)); const ex = a[0] + t * dx - x, ey = a[1] + t * dy - y; return ex * ex + ey * ey; };
/**
 * Whether a point is on a stroke's ink: within its half width of a segment, a join round (a miter's point left off),
 * and an open line's ends by its cap: a butt end stops square at its end point, a square one half its width past it,
 * a round one round it.
 */
function onStroke(st: { lines: Pt[][]; hw: number; open: boolean[]; cap: 'butt' | 'round' | 'square' }, x: number, y: number): boolean {
  const h2 = st.hw * st.hw;
  for (let li = 0; li < st.lines.length; li++) {
    const ln = st.lines[li], n = ln.length, capped = st.open[li] && st.cap !== 'round';
    for (let i = 1; i < n; i++) {
      let a = ln[i - 1], b = ln[i];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 1e-12) { if (!capped && (x - a[0]) ** 2 + (y - a[1]) ** 2 <= h2) return true; continue; }
      const ux = dx / L, uy = dy / L, first = capped && i === 1, last = capped && i === n - 1;
      if (st.cap === 'square') { if (first) a = [a[0] - ux * st.hw, a[1] - uy * st.hw]; if (last) b = [b[0] + ux * st.hw, b[1] + uy * st.hw]; }
      const t = (x - a[0]) * ux + (y - a[1]) * uy, Lb = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if ((first && t < 0) || (last && t > Lb)) continue;
      if (segD2(x, y, a, b) <= h2) return true;
    }
  }
  return false;
}
const nearestOnSeg = (x: number, y: number, a: Pt, b: Pt): Pt => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-18, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)); return [a[0] + t * dx, a[1] + t * dy]; };

/**
 * The elements of a thing's SVG as painted, in the drawing's units (each <g>'s transform, inherited fills and strokes,
 * clip paths and their rules; a picture's PNG by its own alpha). `clips` takes every clip path met, by its id.
 */
export function paintedOf(svg: string, thing: number, clips: ClipDef[], seq0: number, unread: string[] = []): Prim[] {
  type Frame = { m: Mat; st: Record<string, string>; clips: number[]; cuts: number[]; clipDef?: ClipDef; defs?: boolean; close: boolean };
  const out: Prim[] = [], byId = new Map<string, number>();
  let stack: Frame[] = [{ m: ID, st: { fill: '#000', stroke: 'none', 'stroke-width': '1', 'fill-opacity': '1', opacity: '1', 'fill-rule': 'nonzero', 'clip-rule': 'nonzero' }, clips: [], cuts: [], close: true }];
  const INHERIT = ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'fill-rule', 'clip-rule', 'visibility', 'stroke-opacity', 'stroke-linecap'];
  let seq = seq0;
  for (const m of svg.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
    if (m[0].startsWith('<!--')) continue;
    const closing = m[1] === '/', tag = m[2], selfClose = m[4] === '/';
    const top = stack[stack.length - 1];
    if (closing) { if (stack.length > 1) stack = stack.slice(0, -1); continue; }
    const a = attrsOf(m[3]);
    const st = { ...top.st };
    for (const k of INHERIT) if (a[k] != null) st[k] = a[k];
    st.opacity = String(Number(top.st.opacity ?? 1) * Number(a.opacity ?? 1));
    const mm = a.transform ? MUL(top.m, transformOf(a.transform)) : top.m;
    let clipsHere = top.clips, cutsHere = top.cuts;
    if (a['clip-path']) {
      const id = /url\(#([^)]+)\)/.exec(a['clip-path'])?.[1], ci = id != null ? byId.get(id) : undefined;
      if (ci != null) { clipsHere = [...clipsHere, ci]; if (a['data-cut'] != null) cutsHere = [...cutsHere, ci]; }
      else if (a['clip-path'] !== 'none') unread.push(`clip-path ${a['clip-path']} names no clip`);
    }
    if (tag === 'clipPath') {
      const def: ClipDef = { rings: [], evenodd: false, bb: { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, id: a.id ?? '' };
      if (!selfClose) stack.push({ m: mm, st, clips: clipsHere, cuts: cutsHere, clipDef: def, close: false });
      byId.set(def.id, clips.length); clips.push(def);
      continue;
    }
    if (tag === 'defs' || tag === 'symbol' || tag === 'mask' || tag === 'pattern' || tag === 'linearGradient' || tag === 'radialGradient') { if (!selfClose) stack.push({ m: mm, st, clips: clipsHere, cuts: cutsHere, defs: true, close: false }); continue; }
    if (tag === 'g' || tag === 'svg' || tag === 'a' || tag === 'text' || tag === 'tspan') {
      if (!selfClose) stack.push({ m: mm, st, clips: clipsHere, cuts: cutsHere, clipDef: top.clipDef, defs: top.defs || tag === 'text' || tag === 'tspan', close: false });
      continue;
    }
    // (a shape: its outline, in the drawing's units)
    let subs: { pts: Pt[]; closed: boolean }[] = [], img: Prim['image'] | undefined;
    const n = (k: string, d = 0) => (a[k] != null ? Number(a[k]) : d);
    if (tag === 'path') subs = pathPoints(a.d ?? '');
    else if (tag === 'line') subs = [{ pts: [[n('x1'), n('y1')], [n('x2'), n('y2')]], closed: false }];
    else if (tag === 'circle') subs = [{ pts: ellipsePts(n('cx'), n('cy'), n('r'), n('r')), closed: true }];
    else if (tag === 'ellipse') subs = [{ pts: ellipsePts(n('cx'), n('cy'), n('rx'), n('ry')), closed: true }];
    else if (tag === 'rect') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); subs = [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }]; }
    else if (tag === 'polygon' || tag === 'polyline') { const v = (a.points ?? '').split(/[\s,]+/).filter(Boolean).map(Number); const pts: Pt[] = []; for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k], v[k + 1]]); subs = [{ pts, closed: tag === 'polygon' }]; }
    else if (tag === 'image') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); img = { m: inv(mm), x, y, w, h, png: pngAlpha(a.href ?? a['xlink:href'] ?? '') }; subs = [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }]; }
    else {
      // (what paints nothing: a title, a description, metadata, a style sheet, a gradient's stops; anything else painted
      // is not read, and said)
      if (!top.defs && !['title', 'desc', 'metadata', 'style', 'stop'].includes(tag)) unread.push(`<${tag}> not read`);
      if (!selfClose) stack.push({ m: mm, st, clips: clipsHere, cuts: cutsHere, clipDef: top.clipDef, defs: top.defs, close: false });
      continue;
    }
    if (!selfClose) stack.push({ m: mm, st, clips: clipsHere, cuts: cutsHere, clipDef: top.clipDef, defs: top.defs, close: false });
    const world = subs.map((sp) => ({ pts: sp.pts.map(([x, y]) => ap(mm, x, y)), closed: sp.closed }));
    if (top.clipDef) {
      // (a clip path's shape: its outline, by its own rule)
      const cd = top.clipDef;
      for (const sp of world) if (sp.pts.length >= 3) { cd.rings.push(sp.pts); const b = bbOf(sp.pts); cd.bb = { x0: Math.min(cd.bb.x0, b.x0), y0: Math.min(cd.bb.y0, b.y0), x1: Math.max(cd.bb.x1, b.x1), y1: Math.max(cd.bb.y1, b.y1) }; }
      cd.evenodd = (a['clip-rule'] ?? st['clip-rule']) === 'evenodd';
      if (tag === 'path') cd.d = (cd.d ?? '') + (a.d ?? '');
      continue;
    }
    if (top.defs || st.visibility === 'hidden' || st.display === 'none' || a.display === 'none') continue;
    const op = Number(st.opacity ?? 1), fillOp = Number(st['fill-opacity'] ?? 1) * op, scale = Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2]));
    const prim: Prim = { thing, seq: seq++, clips: clipsHere, cuts: cutsHere, bb: bbOf(world.flatMap((sp) => sp.pts)) };
    if (img) { if (op >= 0.5) { prim.image = img; if (!img.png) unread.push('a PNG not decoded (read wholly opaque)'); } }
    else {
      const fill = tag === 'line' || tag === 'polyline' ? 'none' : st.fill;
      if (fill && fill !== 'none' && !fill.startsWith('url(') && fillOp >= 0.5) { const rings = world.filter((sp) => sp.pts.length >= 3).map((sp) => sp.pts); if (rings.length) prim.fill = { rings, evenodd: st['fill-rule'] === 'evenodd' }; }
      const sw = Number(st['stroke-width'] ?? 1);
      if (st.stroke && st.stroke !== 'none' && sw > 0 && Number(st['stroke-opacity'] ?? 1) * op > 0.05) {
        const kept = world.filter((sp) => sp.pts.length >= 2), lines = kept.map((sp) => (sp.closed ? [...sp.pts, sp.pts[0]] : sp.pts));
        const cap = st['stroke-linecap'] === 'round' || st['stroke-linecap'] === 'square' ? st['stroke-linecap'] : 'butt';
        if (lines.length) { prim.stroke = { lines, hw: (sw * scale) / 2, open: kept.map((sp) => !sp.closed), cap }; prim.bb = grow(prim.bb, prim.stroke.hw); }
      }
    }
    if (prim.fill || prim.stroke || prim.image) out.push(prim);
  }
  return out;
}

// ---------- the drawing's picture ----------
interface Thing { label: string; kind: string; order: number; prims: Prim[]; clip?: ClipDef; solids: AuditPrism[]; card?: XY; note?: boolean }
const fmt = (p: XY) => `(${p.x.toFixed(1)},${p.y.toFixed(1)})`;
const middle = (rg: XY[]) => rg.reduce((t, p) => ({ x: t.x + p.x / rg.length, y: t.y + p.y / rg.length }), { x: 0, y: 0 });
function labelOf(it: AuditItem): { label: string; solids: AuditPrism[]; card?: XY } {
  if (it.kind === 'prisms') {
    // (a group of glass alone, a neighbour's future: by its glass)
    const solid = it.prisms.filter((pr) => !pr.ghost), g = solid.length ? solid : it.prisms, c = g[0]?.rings?.[0] ? middle(g[0].rings[0]) : { x: 0, y: 0 };
    return { label: `${solid.length ? (it.built ? 'scheme' : `building#${it.nb}`) : `glass#${it.nb}`}${fmt(c)} h${Math.max(0, ...g.map((pr) => pr.z1)).toFixed(1)}`, solids: g };
  }
  if (it.kind === 'tree') return { label: `tree${fmt(it.p)} r${it.r.toFixed(1)}`, solids: [], card: it.p };
  if (it.kind === 'person' || it.kind === 'bike') return { label: `${it.kind}${fmt(it.c)}`, solids: [], card: it.c };
  if (it.kind === 'vehicle') return { label: `${it.vk}${fmt(it.c)}`, solids: it.blocks };
  if (it.kind === 'insert') return { label: `tier${it.li ?? ''}`, solids: it.rings ? [{ rings: it.rings, z0: it.z0!, z1: it.z1! }] : [] };
  if (it.kind === 'tuft' || it.kind === 'shrub' || it.kind === 'hill') return { label: `${it.kind}${fmt(it.p)}`, solids: [], card: it.p };
  if (it.kind === 'hedge') return { label: `hedge${it.run?.[0] ? fmt(it.run[0]) : ''}`, solids: it.blocks ?? [] };
  return { label: `fence${fmt(it.run[0])}`, solids: it.blocks };
}

/** Where a drawing's cuts run, against what it draws: see the module's note. `F`, the floors page over its town, where the drawing is one. */
export function seamsOf(R: AxoRecord, F: FloorsRecord | null = null, o: SeamOptions = {}): SeamReport {
  const SLACK = o.slack ?? 0.05, STEP = o.step ?? 0.05, MINLEN = o.minLen ?? 0.3, CAUSE = o.causeTol ?? 0.5, ALONG = Math.sin(((o.along ?? 10) * Math.PI) / 180);
  const { k, tx, ty, d, r, sinE, cosE } = R;
  const mm = (u: number) => u * k, un = (m: number) => m / k;
  const P = (p: XY, z: number): Pt => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  const pd = (p: XY) => p.x * d.x + p.y * d.y;
  const fromPage = ([px, py]: Pt): Pt => [(px - tx) / k, (py - ty) / k];
  const clips: ClipDef[] = [], things: Thing[] = [];
  const clipOfD = (dd: string, page = false): ClipDef => {
    const rings = pathPoints(dd).filter((sp) => sp.pts.length >= 3).map((sp) => (page ? sp.pts.map(fromPage) : sp.pts));
    return { rings, evenodd: true, bb: bbOf(rings.flat()), d: dd, id: '' };
  };
  let seq = 0;
  const unread: string[] = [];
  // (a floors page draws its town's lines its manner's weight wider afterwards: each as wide as it comes out)
  const WT = F?.weight ?? 1;
  for (const it of [...R.items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const { label, solids, card } = labelOf(it), ti = things.length;
    // (a thing not drawn, all its cut leaves of it outside the frame, paints nothing)
    const prims = it.drawn && !it.unseen ? paintedOf(it.drawn, ti, clips, seq, unread) : [];
    if (WT !== 1) for (const pr of prims) if (pr.stroke) { pr.stroke.hw *= WT; pr.bb = grow(pr.bb, pr.stroke.hw * (1 - 1 / WT)); }
    seq += prims.length;
    things.push({ label, kind: it.kind === 'prisms' ? (it.prisms.every((pr) => pr.ghost) ? 'glass' : it.built ? 'scheme' : 'building') : it.kind === 'insert' ? 'tier' : it.kind, order: ti, prims, ...(it.clip && !it.unseen ? { clip: clipOfD(it.clip) } : {}), solids, ...(card ? { card } : {}) });
  }
  // (the floors page's lines over its town, after it, each piece of them cut as one; a record made before it said
  // how a line's ends are capped, as the page caps them: a tick's and an envelope's round, the others' square at
  // their ends)
  const capOf = (of: string): 'butt' | 'round' => (of === 'tick' || of === 'envelope' ? 'round' : 'butt');
  if (F) {
    const pieces = new Map<number, number>();
    for (const nt of F.notes) {
      if (nt.kind !== 'line') continue;
      let ti = pieces.get(nt.piece);
      if (ti == null) {
        ti = things.length; pieces.set(nt.piece, ti);
        things.push({ label: `${nt.of}${nt.label ? ` "${nt.label}"` : ''} ${fmt(nt.a)} z${nt.za.toFixed(1)}`, kind: nt.of, order: ti, prims: [], ...(nt.clip ? { clip: clipOfD(nt.clip, true) } : {}), solids: [], note: true });
      }
      const a = P(nt.a, nt.za), b = P(nt.b, nt.zb), hw = un(nt.hw);
      things[ti].prims.push({ thing: ti, seq: seq++, stroke: { lines: [[a, b]], hw, open: [true], cap: nt.cap ?? capOf(nt.of) }, clips: [], cuts: [], bb: grow(bbOf([a, b]), hw) });
    }
  }
  // (every element in buckets over the frame; every stroke's segments in buckets of their own)
  const fr = R.frame, box = R.box;
  const vis: BB = { x0: Math.max(fr.x0, (box.x - tx) / k), y0: Math.max(fr.y0, (box.y - ty) / k), x1: Math.min(fr.x1, (box.x + box.w - tx) / k), y1: Math.min(fr.y1, (box.y + box.h - ty) / k) };
  const CELL = un(1.5), nx = Math.max(1, Math.ceil((vis.x1 - vis.x0) / CELL)), ny = Math.max(1, Math.ceil((vis.y1 - vis.y0) / CELL));
  const cellsOf = (b: BB, f: (i: number) => void) => {
    const x0 = Math.max(0, Math.floor((b.x0 - vis.x0) / CELL)), x1 = Math.min(nx - 1, Math.floor((b.x1 - vis.x0) / CELL)), y0 = Math.max(0, Math.floor((b.y0 - vis.y0) / CELL)), y1 = Math.min(ny - 1, Math.floor((b.y1 - vis.y0) / CELL));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) f(j * nx + i);
  };
  const buckets: Prim[][] = Array.from({ length: nx * ny }, () => []);
  type Seg = { prim: Prim; a: Pt; b: Pt };
  const segs: Seg[][] = Array.from({ length: nx * ny }, () => []);
  const REACH = un(Math.max(2 * SLACK, 1));
  for (const th of things) for (const pr of th.prims) {
    cellsOf(pr.bb, (c) => buckets[c].push(pr));
    if (pr.stroke) for (const ln of pr.stroke.lines) for (let i = 1; i < ln.length; i++) {
      const sg = { prim: pr, a: ln[i - 1], b: ln[i] };
      cellsOf(grow(bbOf([ln[i - 1], ln[i]]), pr.stroke.hw + REACH), (c) => segs[c].push(sg));
    }
  }
  const cellAt = (x: number, y: number) => { const i = Math.floor((x - vis.x0) / CELL), j = Math.floor((y - vis.y0) / CELL); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const inClips = (pr: Prim, x: number, y: number, skip = -1) => {
    for (const c of pr.clips) { if (c === skip) continue; const cd = clips[c]; if (!inBB(cd.bb, x, y) || !inside(x, y, cd.rings, cd.evenodd)) return false; }
    const tc = things[pr.thing].clip;
    return !tc || skip === -2 || (inBB(tc.bb, x, y) && inside(x, y, tc.rings, tc.evenodd));
  };
  // (how an element covers a point: by its stroke, its fill or its picture; or not)
  const coverBy = (pr: Prim, x: number, y: number): 'stroke' | 'fill' | null => {
    if (!inBB(pr.bb, x, y)) return null;
    if (pr.stroke && onStroke(pr.stroke, x, y)) return 'stroke';
    if (pr.fill && inside(x, y, pr.fill.rings, pr.fill.evenodd)) return 'fill';
    if (pr.image) {
      const [lx, ly] = ap(pr.image.m, x, y), im = pr.image;
      if (lx < im.x || ly < im.y || lx > im.x + im.w || ly > im.y + im.h) return null;
      if (!im.png) return 'fill';
      const u = Math.min(im.png.w - 1, Math.floor(((lx - im.x) / im.w) * im.png.w)), v = Math.min(im.png.h - 1, Math.floor(((ly - im.y) / im.h) * im.png.h));
      return im.png.alpha[v * im.png.w + u] >= 128 ? 'fill' : null;
    }
    return null;
  };
  /** What is on top at a point: the last element painted there, and how it covers it. */
  const topAt = (x: number, y: number): { pr: Prim; by: 'stroke' | 'fill' } | null => {
    const c = cellAt(x, y);
    if (c < 0) return null;
    const list = buckets[c];
    for (let i = list.length - 1; i >= 0; i--) { const pr = list[i], by = coverBy(pr, x, y); if (by && inClips(pr, x, y)) return { pr, by }; }
    return null;
  };
  /** Whether a thing's elements (those under the cut `cut` within it, where given) would cover a point, its own cut left off. */
  const wouldCover = (prims: Prim[], x: number, y: number, skip: number) => prims.some((pr) => coverBy(pr, x, y) && inClips(pr, x, y, skip));
  /**
   * How far past its half width the nearest seen line of what hides a thing runs from a point (drawing units), of the
   * things `by` (what is on top just on the cut's hidden side), the thing's own elements left out; Infinity where none
   * is within reach. A line is seen there where its ink is on top anywhere across its width beside the point (a line
   * half painted over by the thing it cuts is still seen, and the cut runs along it).
   */
  const lineGap = (x: number, y: number, own: Set<Prim>, by: Set<number>): number => {
    const c = cellAt(x, y);
    if (c < 0 || !by.size) return Infinity;
    const cand = segs[c].map((sg) => ({ sg, g: Math.sqrt(segD2(x, y, sg.a, sg.b)) - sg.prim.stroke!.hw })).filter(({ sg, g }) => g <= REACH && !own.has(sg.prim) && by.has(sg.prim.thing)).sort((p, q) => p.g - q.g);
    for (const { sg, g } of cand) {
      const q = nearestOnSeg(x, y, sg.a, sg.b), L = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) || 1, nx = -(sg.b[1] - sg.a[1]) / L, ny = (sg.b[0] - sg.a[0]) / L, hw = sg.prim.stroke!.hw;
      for (const f of [0, -0.5, 0.5, -0.85, 0.85]) {
        const t = topAt(q[0] + nx * f * hw, q[1] + ny * f * hw);
        if (t && t.by === 'stroke' && t.pr.thing === sg.prim.thing) return g;
      }
    }
    return Infinity;
  };
  /**
   * The same of a line of the thing's own (`own`, its elements under the cut) that runs along the cut's edge, `dir` the
   * edge's direction (of unit length): the thing's own edge where it meets what hides it, drawn. The edge of its ink
   * along the cut's, within `slack` either way, not the cut through the middle of it (a trunk split down its length);
   * its ink on top beside the point, that stroke's own; Infinity where none.
   */
  const ownGap = (x: number, y: number, own: Set<Prim>, dir: Pt): number => {
    const c = cellAt(x, y);
    if (c < 0) return Infinity;
    const cand = segs[c].filter((sg) => own.has(sg.prim)).map((sg) => ({ sg, g: Math.sqrt(segD2(x, y, sg.a, sg.b)) - sg.prim.stroke!.hw })).filter(({ sg, g }) => {
      if (g > REACH || g < -un(SLACK)) return false;
      const L = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]);
      return L > 1e-12 && Math.abs((sg.b[0] - sg.a[0]) * dir[1] - (sg.b[1] - sg.a[1]) * dir[0]) / L <= ALONG;
    }).sort((p, q) => p.g - q.g);
    for (const { sg, g } of cand) {
      const q = nearestOnSeg(x, y, sg.a, sg.b), L = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]), nx = -(sg.b[1] - sg.a[1]) / L, ny = (sg.b[0] - sg.a[0]) / L, hw = sg.prim.stroke!.hw;
      for (const f of [0, -0.5, 0.5, -0.85, 0.85]) {
        const t = topAt(q[0] + nx * f * hw, q[1] + ny * f * hw);
        if (t && t.by === 'stroke' && t.pr === sg.prim) return g;
      }
    }
    return Infinity;
  };
  const nearFrame = (x: number, y: number) => Math.min(x - vis.x0, vis.x1 - x, y - vis.y0, vis.y1 - y) <= un(SLACK);

  // ---------- the rays, for a cause ----------
  const ray0 = (X: number, Y: number) => ({ x: r.x * X - (d.x * Y) / sinE, y: r.y * X - (d.y * Y) / sinE });
  const vz = { x: (-d.x * cosE) / sinE, y: (-d.y * cosE) / sinE };
  const inXY = (x: number, y: number, rings: XY[][]) => { let c = false; for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
  // (the highest point where the line of sight through (X, Y) meets a prism, and its face: the roof, or [ring, edge])
  const hit = (pr: AuditPrism, X: number, Y: number): { z: number; roof: boolean; ri: number; ei: number } | null => {
    const o0 = ray0(X, Y), A = { x: o0.x + vz.x * pr.z1, y: o0.y + vz.y * pr.z1 }, B = { x: o0.x + vz.x * pr.z0, y: o0.y + vz.y * pr.z0 };
    if (inXY(A.x, A.y, pr.rings.filter((rg) => rg.length >= 3))) return { z: pr.z1, roof: true, ri: -1, ei: -1 };
    let best = Infinity, bri = -1, bei = -1;
    const ex = B.x - A.x, ey = B.y - A.y;
    pr.rings.forEach((rg, ri) => rg.length >= 3 && rg.forEach((a, i) => {
      const b = rg[(i + 1) % rg.length], fx = b.x - a.x, fy = b.y - a.y, den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-12) return;
      const t = ((a.x - A.x) * fy - (a.y - A.y) * fx) / den, u = ((a.x - A.x) * ey - (a.y - A.y) * ex) / den;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) { best = t; bri = ri; bei = i; }
    }));
    return bri >= 0 ? { z: pr.z1 - best * (pr.z1 - pr.z0), roof: false, ri: bri, ei: bei } : null;
  };
  const hitOf = (solids: AuditPrism[], X: number, Y: number) => { let h: (ReturnType<typeof hit> & { pr: AuditPrism }) | null = null; for (const pr of solids) { const x = hit(pr, X, Y); if (x && (!h || x.z > h.z)) h = { ...x, pr }; } return h; };
  const zOf = (solids: AuditPrism[], X: number, Y: number) => hitOf(solids, X, Y)?.z ?? null;
  /** The point on the ground under where the line of sight through (X, Y) is at height z. */
  const rayAt = (X: number, Y: number, z: number): XY => { const o0 = ray0(X, Y); return { x: o0.x + vz.x * z, y: o0.y + vz.y * z }; };
  const cornerX = (solids: AuditPrism[], X: number) => { let best = Infinity; for (const pr of solids) for (const rg of pr.rings) for (const p of rg) best = Math.min(best, Math.abs(P(p, 0)[0] - X)); return best; };
  // (two solids meet where their heights overlap and their footprints do: a corner of one within the other, or two of
  // their sides crossing, as two oblongs laid across each other cross with no corner of either within the other)
  const cross = (p: XY, q: XY, u: XY, w: XY) => {
    const o = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    return o(p, q, u) * o(p, q, w) < 0 && o(u, w, p) * o(u, w, q) < 0;
  };
  const sides = (rings: XY[][]) => rings.flatMap((rg) => rg.map((p, i) => [p, rg[(i + 1) % rg.length]] as const));
  const meets = (A: AuditPrism[], B: AuditPrism[]) => A.some((a) => B.some((b) => a.z1 > b.z0 + 1e-6 && b.z1 > a.z0 + 1e-6 && (a.rings.some((rg) => rg.some((p) => inXY(p.x, p.y, b.rings))) || b.rings.some((rg) => rg.some((p) => inXY(p.x, p.y, a.rings))) || sides(a.rings).some(([p, q]) => sides(b.rings).some(([u, w]) => cross(p, q, u, w))))));
  // (whether each of two solids stands in front of the other somewhere they overlap on the paper: rays over the overlap of their boxes)
  const mutual = (A: AuditPrism[], B: AuditPrism[]) => {
    const bbA = bbOf(A.flatMap((pr) => pr.rings.flat().flatMap((p) => [P(p, pr.z0), P(p, pr.z1)]))), bbB = bbOf(B.flatMap((pr) => pr.rings.flat().flatMap((p) => [P(p, pr.z0), P(p, pr.z1)])));
    const x0 = Math.max(bbA.x0, bbB.x0), x1 = Math.min(bbA.x1, bbB.x1), y0 = Math.max(bbA.y0, bbB.y0), y1 = Math.min(bbA.y1, bbB.y1);
    let a = false, b = false;
    for (let i = 0; i <= 24 && !(a && b); i++) for (let j = 0; j <= 24 && !(a && b); j++) {
      const X = x0 + ((x1 - x0) * i) / 24, Y = y0 + ((y1 - y0) * j) / 24, za = zOf(A, X, Y), zb = zOf(B, X, Y);
      if (za == null || zb == null) continue;
      if (za > zb + 0.05) a = true; else if (zb > za + 0.05) b = true;
    }
    return a && b;
  };

  // ---------- the cuts ----------
  type CutThing = { ti: number; prims: Prim[]; clip: ClipDef; skip: number; prism?: AuditPrism };
  const cutThings: CutThing[] = [];
  things.forEach((th, ti) => {
    if (th.clip) cutThings.push({ ti, prims: th.prims, clip: th.clip, skip: -2 });
    // (a prism cut within its own building, by another of its prisms)
    const inner = new Set(th.prims.flatMap((pr) => pr.cuts));
    for (const c of inner) {
      const prism = th.solids.find((pr) => pr.clip && clips[c].d != null && pr.clip === clips[c].d);
      cutThings.push({ ti, prims: th.prims.filter((pr) => pr.cuts.includes(c)), clip: clips[c], skip: c, ...(prism ? { prism } : {}) });
    }
  });
  const cuts: CutRead[] = [], seams: Seam[] = [], gaps: Gap[] = [];
  const pageOf = ([x, y]: Pt): [number, number] => [+(x * k + tx).toFixed(1), +(y * k + ty).toFixed(1)];
  const DELTA = un(0.08), DEEP = un(0.25);
  for (const ct of cutThings) {
    const th = things[ct.ti], own = new Set(ct.prims);
    type Reading = { p: Pt; n: Pt; drawn: boolean; occ: number };
    const read: Reading[][] = [];
    let shown = 0, drawnN = 0;
    for (const rg of ct.clip.rings) {
      const run: Reading[] = [];
      for (let i = 0; i < rg.length; i++) {
        const a = rg[i], b = rg[(i + 1) % rg.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-12) continue;
        const nn: Pt = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], n = Math.max(1, Math.round(mm(L) / STEP));
        for (let s = 0; s < n; s++) {
          const t = (s + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
          let rd: Reading | null = null;
          if (inBB(vis, x, y) && wouldCover(ct.prims, x, y, ct.skip)) {
            // (its shown side, inside the clip; the reading seen where the thing is on top just there)
            const p1: Pt = [x + nn[0] * DELTA, y + nn[1] * DELTA], p2: Pt = [x - nn[0] * DELTA, y - nn[1] * DELTA];
            const in1 = inside(p1[0], p1[1], ct.clip.rings, ct.clip.evenodd), in2 = inside(p2[0], p2[1], ct.clip.rings, ct.clip.evenodd);
            if (in1 !== in2) {
              // (and the thing would be painted a hair into its hidden side: a cut along its own outline hides nothing of it)
              const [sh, hid] = in1 ? [p1, p2] : [p2, p1], tS = topAt(sh[0], sh[1]);
              if (tS && own.has(tS.pr) && wouldCover(ct.prims, hid[0], hid[1], ct.skip)) {
                // (what hides it there: on top a hair into its hidden side, and a little further in)
                const tH = topAt(hid[0], hid[1]), tH2 = topAt(x - (in1 ? nn[0] : -nn[0]) * DEEP, y - (in1 ? nn[1] : -nn[1]) * DEEP);
                const by = new Set([tH, tH2].flatMap((t) => (t && t.pr.thing !== ct.ti ? [t.pr.thing] : [])));
                const g = nearFrame(x, y) ? 0 : Math.min(lineGap(x, y, own, by), ownGap(x, y, own, [(b[0] - a[0]) / L, (b[1] - a[1]) / L]));
                const drawn = g <= un(SLACK);
                if (o.gaps) gaps.push({ mm: g === Infinity ? Infinity : +mm(g).toFixed(3), at: pageOf([x, y]), thing: th.label });
                rd = { p: [x, y], n: in1 ? nn : [-nn[0], -nn[1]], drawn, occ: tH ? tH.pr.thing : -1 };
                shown++; if (drawn) drawnN++;
              }
            }
          }
          run.push(rd ?? ({ p: [x, y], n: nn, drawn: true, occ: -3 } as Reading));
        }
      }
      read.push(run);
    }
    // (the stretches drawn nowhere: consecutive readings round each ring)
    const mine: (Seam & { xs: Pt[]; ground?: boolean })[] = [];
    for (const run of read) {
      const nowhere = (rd: Reading) => rd.occ !== -3 && !rd.drawn;
      if (!run.some(nowhere)) continue;
      let s0 = run.findIndex((rd) => !nowhere(rd));
      if (s0 < 0) s0 = 0;
      let cur: Reading[] = [];
      const flush = () => {
        if (cur.length && mm(cur.length * un(STEP)) >= MINLEN - 1e-9) mine.push(classify(ct, cur));
        cur = [];
      };
      for (let j = 0; j < run.length; j++) { const rd = run[(s0 + j) % run.length]; if (nowhere(rd)) cur.push(rd); else flush(); }
      flush();
    }
    // (a stretch that shows the ground where it runs on past what hides the thing, in line with a stretch of a cause
    // within a pen or two of it: the same line run on past the occluder's ground line or its edge, the same cause)
    for (const sm of mine) {
      if (sm.cls !== 'h' || !sm.ground) continue;
      const host = mine.find((t2) => t2 !== sm && t2.cls !== 'h' && (() => {
        const a = t2.xs[0], b = t2.xs[t2.xs.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-12) return false;
        const off = (q: Pt) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L;
        const gap = Math.min(...[sm.xs[0], sm.xs[sm.xs.length - 1]].flatMap((q) => [a, b].map((e) => Math.hypot(q[0] - e[0], q[1] - e[1]))));
        return sm.xs.every((q) => off(q) <= un(0.1)) && gap <= un(1.5);
      })());
      if (host) { sm.cls = host.cls; sm.why = `${host.why}; run on past its edge onto the ground`; }
    }
    // (a solid's lines hidden by its cut where nothing that stands in front of it shows instead: the ground, or what
    // stands behind it, shows through the cut; read along each line of it every `step` mm, within the frame, where its
    // ink would be on top but for the cut)
    const mySolids = ct.prism ? [ct.prism] : th.solids;
    if (!th.card && !th.note && mySolids.length) for (const pr of ct.prims) if (pr.stroke) for (const ln of pr.stroke.lines) {
      const bare: { p: Pt; occ: number }[][] = [[]];
      for (let i = 1; i < ln.length; i++) {
        const a = ln[i - 1], b = ln[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(mm(len) / STEP));
        for (let st = 0; st < n; st++) {
          const t = (st + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
          let hole = false, occ = -1;
          if (inBB(vis, x, y) && !nearFrame(x, y) && inClips(pr, x, y, ct.skip) && !(inBB(ct.clip.bb, x, y) && inside(x, y, ct.clip.rings, ct.clip.evenodd))) {
            // (what shows there stands in front where the line of sight through it meets a solid of it, glass too, higher
            // than this one's; a line of it is read across its pen, as the line drawn round a solid's edge lies half off it)
            const tp = topAt(x, y), O = tp ? things[tp.pr.thing] : null, zT = zOf(mySolids, x, y), oth = O === th ? (ct.prism ? th.solids.filter((q) => q !== ct.prism) : []) : O ? O.solids : [];
            const hw = tp?.by === 'stroke' ? tp.pr.stroke!.hw + DELTA : 0;
            const zO = oth.length ? Math.max(...[[0, 0], [hw, 0], [-hw, 0], [0, hw], [0, -hw]].map(([u, v]) => zOf(oth, x + u, y + v) ?? -Infinity)) : -Infinity;
            hole = !O || (!O.card && (zO === -Infinity || (zT != null && zO <= zT + 0.05)));
            occ = tp ? tp.pr.thing : -1;
          }
          if (hole) bare[bare.length - 1].push({ p: [x, y], occ }); else if (bare[bare.length - 1].length) bare.push([]);
        }
      }
      for (const run of bare) if (run.length && mm(run.length * un(STEP)) >= MINLEN - 1e-9) {
        const xs = run.map((rd) => rd.p), bx = bbOf(xs), O = run[0].occ >= 0 ? things[run[0].occ] : null;
        mine.push({ drawing: R.id, thing: th.label, kind: th.kind, occluder: O ? O.label : '(the ground)', occKind: O ? O.kind : 'ground', lengthMm: +(run.length * STEP).toFixed(2), at: pageOf(xs[Math.floor(xs.length / 2)]), extent: [...pageOf([bx.x0, bx.y0]), ...pageOf([bx.x1, bx.y1])] as [number, number, number, number], cls: 'o', why: `its line hidden by its cut where ${O ? `${O.kind} ${O.label}, painted before it,` : 'nothing'} shows`, xs });
      }
    }
    for (const sm of mine) { if (o.points) sm.points = sm.xs.map(pageOf); delete (sm as Partial<typeof sm>).xs; delete sm.ground; }
    const nowhereMm = +(mine.reduce((t, s) => t + s.lengthMm, 0)).toFixed(2);
    const all = read.flat().filter((rd) => rd.occ !== -3);
    // (how much of it the cut takes: of the points it would paint, those outside its cut)
    let would = 0, gone = 0;
    if (th.card) {
      const bb = ct.prims.reduce((b, pr) => ({ x0: Math.min(b.x0, pr.bb.x0), y0: Math.min(b.y0, pr.bb.y0), x1: Math.max(b.x1, pr.bb.x1), y1: Math.max(b.y1, pr.bb.y1) }), { x0: vis.x1, y0: vis.y1, x1: vis.x0, y1: vis.y0 });
      const G = un(0.2);
      for (let y = Math.max(bb.y0, vis.y0) + G / 2; y < Math.min(bb.y1, vis.y1); y += G) for (let x = Math.max(bb.x0, vis.x0) + G / 2; x < Math.min(bb.x1, vis.x1); x += G) {
        if (!wouldCover(ct.prims, x, y, ct.skip)) continue;
        would++;
        if (!(inBB(ct.clip.bb, x, y) && inside(x, y, ct.clip.rings, ct.clip.evenodd))) gone++;
      }
    }
    cuts.push({ thing: th.label + (ct.prism ? ' (a prism within it)' : ''), kind: th.kind, shownMm: +(shown * STEP).toFixed(2), drawnMm: +(drawnN * STEP).toFixed(2), nowhereMm, seams: mine, at: all.length ? pageOf(all[Math.floor(all.length / 2)].p) : pageOf(ct.clip.rings[0]?.[0] ?? [0, 0]), ...(th.card ? { hidden: would ? +(gone / would).toFixed(3) : 0 } : {}) });
    seams.push(...mine);
  }

  // ---------- painted over ----------
  const OVER = new Set(['tree', 'person', 'bike', 'shrub', 'tuft', 'fence', 'hedge', 'vehicle']);
  things.forEach((th, ti) => {
    if (!OVER.has(th.kind) || th.note || !th.prims.length) return;
    const own = new Set(th.prims), last = Math.max(...th.prims.map((pr) => pr.seq));
    const b0 = th.prims.reduce((b, pr) => ({ x0: Math.min(b.x0, pr.bb.x0), y0: Math.min(b.y0, pr.bb.y0), x1: Math.max(b.x1, pr.bb.x1), y1: Math.max(b.y1, pr.bb.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const bbT: BB = { x0: Math.max(b0.x0, vis.x0), y0: Math.max(b0.y0, vis.y0), x1: Math.min(b0.x1, vis.x1), y1: Math.min(b0.y1, vis.y1) };
    if (!(bbT.x1 > bbT.x0 && bbT.y1 > bbT.y0)) return;
    const later = new Set<Prim>();
    cellsOf(bbT, (c) => { for (const pr of buckets[c]) if (pr.thing !== ti && pr.seq > last && pr.fill && !things[pr.thing].card && !things[pr.thing].note && pr.bb.x0 <= bbT.x1 && pr.bb.x1 >= bbT.x0 && pr.bb.y0 <= bbT.y1 && pr.bb.y1 >= bbT.y0) later.add(pr); });
    type Reading = { p: Pt; drawn: boolean; occ: number };
    const mine: Seam[] = [];
    for (const L of later) for (const rg of L.fill!.rings) {
      const run: (Reading | null)[] = [];
      for (let i = 0; i < rg.length; i++) {
        const a = rg[i], b = rg[(i + 1) % rg.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-12) continue;
        if (Math.max(a[0], b[0]) < bbT.x0 || Math.min(a[0], b[0]) > bbT.x1 || Math.max(a[1], b[1]) < bbT.y0 || Math.min(a[1], b[1]) > bbT.y1) { run.push(null); continue; }
        const nn: Pt = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], n = Math.max(1, Math.round(mm(len) / STEP));
        for (let st = 0; st < n; st++) {
          const t = (st + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
          let rd: Reading | null = null;
          if (inBB(bbT, x, y)) {
            const p1: Pt = [x + nn[0] * DELTA, y + nn[1] * DELTA], p2: Pt = [x - nn[0] * DELTA, y - nn[1] * DELTA];
            const in1 = inside(p1[0], p1[1], L.fill!.rings, L.fill!.evenodd), in2 = inside(p2[0], p2[1], L.fill!.rings, L.fill!.evenodd);
            if (in1 !== in2) {
              const [out, inn] = in1 ? [p2, p1] : [p1, p2], tO = topAt(out[0], out[1]), tI = topAt(inn[0], inn[1]);
              if (tO && own.has(tO.pr) && tI && tI.pr.thing !== ti && tI.pr.seq > last && wouldCover(th.prims, inn[0], inn[1], -1)) {
                const tI2 = topAt(x - (in1 ? -nn[0] : nn[0]) * DEEP, y - (in1 ? -nn[1] : nn[1]) * DEEP);
                const by = new Set([tI, tI2].flatMap((q) => (q && q.pr.thing !== ti ? [q.pr.thing] : [])));
                rd = { p: [x, y], drawn: nearFrame(x, y) || lineGap(x, y, own, by) <= un(SLACK), occ: tI.pr.thing };
              }
            }
          }
          run.push(rd);
        }
      }
      // (the stretches drawn nowhere: consecutive readings round the ring)
      const nowhere = (rd: Reading | null) => !!rd && !rd.drawn;
      if (!run.some(nowhere)) continue;
      let s0 = run.findIndex((rd) => !nowhere(rd));
      if (s0 < 0) s0 = 0;
      let cur: Reading[] = [];
      const flush = () => {
        if (cur.length && mm(cur.length * un(STEP)) >= MINLEN - 1e-9) {
          const occs = new Map<number, number>();
          for (const rd of cur) occs.set(rd.occ, (occs.get(rd.occ) ?? 0) + 1);
          const occ = [...occs.entries()].sort((p, q) => q[1] - p[1])[0][0], O = things[occ], xs = cur.map((rd) => rd.p), bx = bbOf(xs);
          mine.push({ drawing: R.id, thing: th.label, kind: th.kind, occluder: O.label, occKind: O.kind, lengthMm: +(cur.length * STEP).toFixed(2), at: pageOf(cur[Math.floor(cur.length / 2)].p), extent: [...pageOf([bx.x0, bx.y0]), ...pageOf([bx.x1, bx.y1])] as [number, number, number, number], cls: 'p', why: `painted over by ${O.kind} ${O.label} along its fill's edge, no line of it there`, ...(o.points ? { points: xs.map(pageOf) } : {}) });
        }
        cur = [];
      };
      for (let j = 0; j < run.length; j++) { const rd = run[(s0 + j) % run.length]; if (nowhere(rd)) cur.push(rd!); else flush(); }
      flush();
    }
    seams.push(...mine);
  });

  // (a stretch's cause, by its middle reading)
  function classify(ct: CutThing, rs: { p: Pt; n: Pt; occ: number }[]): Seam & { xs: Pt[]; ground?: boolean } {
    const th = things[ct.ti], mid = rs[Math.floor(rs.length / 2)], [X, Y] = mid.p;
    const occs = new Map<number, number>();
    for (const rd of rs) occs.set(rd.occ, (occs.get(rd.occ) ?? 0) + 1);
    const occ = [...occs.entries()].sort((p, q) => q[1] - p[1])[0][0], O = occ >= 0 ? things[occ] : null;
    const xs = rs.map((rd) => rd.p);
    const b = bbOf(xs), at = pageOf(mid.p);
    const seam: Seam & { xs: Pt[]; ground?: boolean } = { drawing: R.id, thing: th.label, kind: th.kind, occluder: O ? O.label : '(the ground)', occKind: O ? O.kind : 'ground', lengthMm: +(rs.length * STEP).toFixed(2), at, extent: [...pageOf([b.x0, b.y0]), ...pageOf([b.x1, b.y1])] as [number, number, number, number], cls: 'h', why: '', xs };
    // (a hair into the hidden side, where what hides it is struck)
    const H: Pt = [X - mid.n[0] * un(0.25), Y - mid.n[1] * un(0.25)], S: Pt = [X + mid.n[0] * un(0.25), Y + mid.n[1] * un(0.25)];
    if (th.note) { seam.cls = 'g'; seam.why = `a line cut where ${O ? `${O.kind} ${O.label}` : 'the ground'} shows, no line of it there`; return seam; }
    if (!O) {
      seam.ground = true;
      // (nothing painted over it there: is it behind a solid that is drawn see-through there, a fence's rails and posts
      // standing for its panel? The solid the line of sight strikes there nearest the eye, nearer than the thing)
      const me = th.card ? pd(th.card) : (() => { const h = hitOf(ct.prism ? [ct.prism] : th.solids, H[0], H[1]); return h ? pd(rayAt(H[0], H[1], h.z)) : Infinity; })();
      let near: { ti: number; t: number } | null = null;
      things.forEach((o2, oi) => {
        if (oi === ct.ti || !o2.solids.length || o2.solids.every((pr) => pr.ghost)) return;
        const h = hitOf(o2.solids.filter((pr) => !pr.ghost), H[0], H[1]);
        if (!h) return;
        const t2 = pd(rayAt(H[0], H[1], h.z));
        if (t2 < me - 1e-6 && (!near || t2 < near.t)) near = { ti: oi, t: t2 };
      });
      if (near) { const N = things[(near as { ti: number }).ti]; seam.occluder = N.label; seam.occKind = N.kind; seam.why = `behind ${N.kind} ${N.label}, whose solid stands nearer there but is painted nowhere there (drawn see-through)`; return seam; }
      seam.why = 'the cut shows the ground: nothing stands nearer there'; return seam;
    }
    const occSolids = occ === ct.ti && ct.prism ? O.solids.filter((pr) => pr !== ct.prism) : O.solids;
    if (th.card) {
      if (!occSolids.length) { seam.why = `a picture through its cut shows ${O.kind} ${O.label}`; return seam; }
      const h = hitOf(occSolids, H[0], H[1]) ?? hitOf(occSolids, X, Y);
      const t = pd(th.card);
      if (h) {
        if (h.roof) {
          const Yl = -(t * sinE + h.pr.z1 * cosE);
          if (mm(Math.abs(Y - Yl)) <= CAUSE) { seam.cls = 'b'; seam.why = `the card's plane (depth ${t.toFixed(1)} m) meets the roof at ${h.pr.z1.toFixed(1)} m`; return seam; }
        } else {
          const rg = h.pr.rings[h.ri], a = rg[h.ei], q = rg[(h.ei + 1) % rg.length], da = pd(a), dq = pd(q);
          if (Math.abs(dq - da) > 1e-9) {
            const u = (t - da) / (dq - da), G = { x: a.x + (q.x - a.x) * u, y: a.y + (q.y - a.y) * u };
            if (mm(Math.abs(X - P(G, 0)[0])) <= CAUSE) { seam.cls = 'a'; seam.why = `the card's plane (depth ${t.toFixed(1)} m) meets a wall ${u >= -0.01 && u <= 1.01 ? 'within it' : 'on its line'}, ${((Math.acos(Math.min(1, Math.abs((q.x - a.x) * d.x + (q.y - a.y) * d.y) / (Math.hypot(q.x - a.x, q.y - a.y) || 1))) * 180) / Math.PI).toFixed(0)}° to the line of sight`; return seam; }
          }
        }
      }
      if (mm(cornerX(occSolids, X)) <= CAUSE) { seam.cls = 'c'; seam.why = 'an upright through a corner of its footprint, inside its face: a seam between its convex pieces'; return seam; }
      seam.why = h ? `on ${h.roof ? 'its roof' : 'a wall'}, no plane nor seam of it there` : 'nothing of it struck there';
      return seam;
    }
    // (a solid: cut by another solid, or by another prism of its own building)
    const mySolids = ct.prism ? [ct.prism] : th.solids;
    if (!occSolids.length || !mySolids.length) { seam.why = `${th.kind} cut where ${O.kind} ${O.label} shows`; return seam; }
    const zcH = zOf(mySolids, H[0], H[1]), zoH = zOf(occSolids, H[0], H[1]), zcS = zOf(mySolids, S[0], S[1]), zoS = zOf(occSolids, S[0], S[1]);
    if (zcH != null && zoH != null && zcS != null && zoS != null && Math.sign(zoH - zcH) !== Math.sign(zoS - zcS) && meets(mySolids, occSolids)) { seam.cls = 'f'; seam.why = 'where the two run into each other: their faces meet there, a crease drawn nowhere'; return seam; }
    if (mm(Math.min(cornerX(occSolids, X), cornerX(mySolids, X))) <= CAUSE) {
      // (each before the other somewhere: a ring of rules, or the pair's own, given way, whether or not the two run into
      // each other)
      if (th.kind !== 'glass' && mutual(mySolids, occSolids)) { seam.cls = 'd'; seam.why = `each stands before the other somewhere: a cut a ring (or the pair) forced, along an upright through a corner; the two ${meets(mySolids, occSolids) ? 'run into each other' : 'apart'}`; return seam; }
      seam.cls = 'e'; seam.why = 'an upright through a corner of a footprint: a seam between convex pieces'; return seam;
    }
    // (none of the above: which of the two the line of sight strikes nearer a hair to each side, and whether they meet)
    const rel = (zc: number | null, zo: number | null) => (zc == null ? (zo == null ? 'neither struck' : `only ${O.kind} struck`) : zo == null ? `only ${th.kind} struck` : zo > zc + 0.05 ? `${O.kind} nearer` : zc > zo + 0.05 ? `${th.kind} nearer` : 'the two level');
    seam.why = `${th.kind} cut where ${O.kind} ${O.label} shows, none of the above: on its hidden side ${rel(zcH, zoH)}, on its shown side ${rel(zcS, zoS)}; the two ${meets(mySolids, occSolids) ? 'meet' : 'apart'}`;
    return seam;
  }
  const tally = new Map<string, number>();
  for (const u of unread) tally.set(u, (tally.get(u) ?? 0) + 1);
  return { id: R.id, cuts, seams, ...(o.gaps ? { gaps } : {}), unread: [...tally].map(([u, nn]) => `${u}${nn > 1 ? ` (${nn} times)` : ''}`) };
}

/** The classes, said. */
export const SEAM_CLASSES: Record<SeamClass, string> = {
  a: "a picture's card plane meets a wall face",
  b: "a picture's card plane meets a roof",
  c: 'a seam between convex pieces of one building',
  d: 'a ring-breaking cut (each solid in front of the other somewhere)',
  e: "a solid cut along another solid's piece seam",
  f: 'two solids running into each other (their crease, not drawn)',
  g: 'a line cut where nothing drawn ends',
  h: 'anything else',
  o: 'a line hidden by its cut where nothing in front of it shows',
  p: "painted over by a later fill along its edge, no line there",
};
