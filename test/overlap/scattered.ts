/**
 * What is scattered over a 3D drawing's ground, read from its SVG alone (it knows nothing of how the drawing lays it
 * out or orders it, and reads neither render/axonometric.ts nor render/occlusion.ts): Flamingo's busy ground, each
 * hill (`data-hill`), tuft of grass (`data-tufts`, a tuft its strokes from one foot), bush (`data-bush`), animal
 * (`data-animal`, its art under its own place and scale) and bird in flight (`data-birds`, a bird its one stroke);
 * Kingfisher's planting, each tuft (`data-plant-tufts`) and shrub (`data-plant-shrubs`, a shrub its closed outline).
 * Each with the box it takes as drawn, its curves and arcs followed closely and its line in, in the drawing's own units
 * (inside its transform), and the share of that box in the drawing's frame, by area.
 */
type Pt = [number, number];
export type Box = { x0: number; y0: number; x1: number; y1: number };
export interface Scattered { kind: 'hill' | 'tuft' | 'bush' | 'animal' | 'bird in flight' | 'planted tuft' | 'shrub'; box: Box; share: number }

/** An SVG path's sub-paths as point lists, each curve and arc followed at 64 steps (M L H V Q C A Z, absolute and relative). */
export function followPath(d: string): Pt[][] {
  const toks = d.match(/[MLHVQCZAmlhvqcza]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [], N = 64, subs: Pt[][] = [];
  let cur: Pt[] | null = null, x = 0, y = 0, sx = 0, sy = 0, cmd: string | null = null, i = 0;
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    if (cmd === null) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { x = sx; y = sy; cmd = null; continue; }
    if (C === 'M') { x = num() + ox; y = num() + oy; cur = [[x, y]]; subs.push(cur); sx = x; sy = y; cmd = rel ? 'l' : 'L'; continue; }
    if (!cur) { cur = [[x, y]]; subs.push(cur); }
    if (C === 'L') { x = num() + ox; y = num() + oy; cur.push([x, y]); }
    else if (C === 'H') { x = num() + ox; cur.push([x, y]); }
    else if (C === 'V') { y = num() + oy; cur.push([x, y]); }
    else if (C === 'Q') {
      const cx = num() + ox, cy = num() + oy, ex = num() + ox, ey = num() + oy;
      for (let t = 1; t <= N; t++) { const u = t / N, w = 1 - u; cur.push([w * w * x + 2 * w * u * cx + u * u * ex, w * w * y + 2 * w * u * cy + u * u * ey]); }
      x = ex; y = ey;
    } else if (C === 'C') {
      const ax = num() + ox, ay = num() + oy, bx = num() + ox, by = num() + oy, ex = num() + ox, ey = num() + oy;
      for (let t = 1; t <= N; t++) { const u = t / N, w = 1 - u; cur.push([w ** 3 * x + 3 * w * w * u * ax + 3 * w * u * u * bx + u ** 3 * ex, w ** 3 * y + 3 * w * w * u * ay + 3 * w * u * u * by + u ** 3 * ey]); }
      x = ex; y = ey;
    } else if (C === 'A') {
      // (the arc's centre from its ends, as the SVG specification finds it (its appendix on arcs), radii grown where short)
      let rx = Math.abs(num()), ry = Math.abs(num());
      const phi = (num() * Math.PI) / 180, large = num() !== 0, sweep = num() !== 0, ex = num() + ox, ey = num() + oy;
      if (rx > 0 && ry > 0) {
        const cp = Math.cos(phi), sp = Math.sin(phi), dx = (x - ex) / 2, dy = (y - ey) / 2, x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
        const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
        if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
        const den = rx * rx * y1 * y1 + ry * ry * x1 * x1, co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
        const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx, cx = cp * cx1 - sp * cy1 + (x + ex) / 2, cy = sp * cx1 + cp * cy1 + (y + ey) / 2;
        const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
        let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
        for (let t = 1; t <= N; t++) { const a = t1 + (dt * t) / N; cur.push([cx + rx * Math.cos(a) * cp - ry * Math.sin(a) * sp, cy + rx * Math.cos(a) * sp + ry * Math.sin(a) * cp]); }
      }
      x = ex; y = ey; cur.push([x, y]);
    } else i++;
  }
  return subs;
}

const boxOf = (pts: Pt[], e: number): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  return { x0: x0 - e, y0: y0 - e, x1: x1 + e, y1: y1 + e };
};
const union = (bs: Box[]): Box => ({ x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) });
const attrsOf = (s: string) => { const a: Record<string, string> = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a; };
/** The share of a box in a frame, by area. */
export const shareIn = (b: Box, fr: Box) => { const a = (b.x1 - b.x0) * (b.y1 - b.y0); return a > 0 ? (Math.max(0, Math.min(b.x1, fr.x1) - Math.max(b.x0, fr.x0)) * Math.max(0, Math.min(b.y1, fr.y1) - Math.max(b.y0, fr.y0))) / a : 1; };

/** The scattered pictures of a drawing's SVG, and each one's share in its frame `fr` (the drawing's units). */
export function scatteredIn(svg: string, fr: Box): Scattered[] {
  const out: Scattered[] = [], put = (kind: Scattered['kind'], box: Box) => out.push({ kind, box, share: shareIn(box, fr) });
  for (const m of svg.matchAll(/<path (data-hill|data-bush|data-tufts|data-plant-tufts|data-plant-shrubs|data-birds)\b([^>]*)>/g)) {
    const a = attrsOf(m[2]), e = Number(a['stroke-width'] ?? 0) / 2, subs = followPath(a.d ?? '');
    if (m[1] === 'data-hill') put('hill', boxOf(subs.flat(), e));
    else if (m[1] === 'data-bush') put('bush', boxOf(subs.flat(), e));
    else if (m[1] === 'data-plant-shrubs') for (const sp of subs) put('shrub', boxOf(sp, e));
    else if (m[1] === 'data-birds') for (const sp of subs) put('bird in flight', boxOf(sp, e));
    else {
      // (a tuft: its strokes from one foot, the next from a point the last one passed through belonging to it)
      const kind = m[1] === 'data-tufts' ? 'tuft' : 'planted tuft';
      let tuft: Pt[][] = [];
      for (const sp of subs) {
        if (tuft.length && !tuft[tuft.length - 1].some(([px, py]) => px === sp[0][0] && py === sp[0][1])) { put(kind, boxOf(tuft.flat(), e)); tuft = []; }
        tuft.push(sp);
      }
      if (tuft.length) put(kind, boxOf(tuft.flat(), e));
    }
  }
  for (const m of svg.matchAll(/<g data-animal="\w+" transform="translate\((-?[\d.]+),(-?[\d.]+)\) scale\((-?[\d.]+),(-?[\d.]+)\)">([\s\S]*?)<\/g>/g)) {
    const [tx, ty, sx, sy] = [1, 2, 3, 4].map((j) => Number(m[j]));
    const parts = [...m[5].matchAll(/<path\b([^>]*)>/g)].map((p) => { const a = attrsOf(p[1]); return boxOf(followPath(a.d ?? '').flat().map(([u, v]): Pt => [tx + sx * u, ty + sy * v]), (Number(a['stroke-width'] ?? 0) / 2) * Math.abs(sy)); });
    if (parts.length) put('animal', union(parts));
  }
  return out;
}
