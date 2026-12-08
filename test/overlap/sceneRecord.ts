/**
 * A made-up scene (scenes.ts) drawn as a 3D drawing's record is (render/audit.ts), for a check of where its cuts run
 * (seams.ts): under a camera, each solid's walls turned to the eye in the order they stand (wallOrder) and its roof
 * over them, white in a line; each tree a trunk and an oval crown at the top of its card, white in a line; each
 * figure a white box in a line on its card; in the order standingOrder paints them, each cut as it cuts them (clipOf,
 * in its box grown as axonometric.ts grows it), or by a cut of the test's own (`cutOf`); a glass with its creases where
 * it runs into a solid (standingOrder's `creases`) drawn in its own line, within its cut, as axonometric.ts draws them
 * (but `creases: false`). The paper in metres, at `k` millimetres to the metre; a line `pen` wide each side of its
 * middle, and each cut grown by it (the decks' Kingfisher town draws its lines 0.16 mm wide, a cut grown 0.08 mm), or
 * a thing's own (`penOf`, by its tag: Kingfisher draws a building's line wider than a future's glass). Each thing's
 * key is how far away its foot or its footprint's centre stands, or its own (`keyOf`, by its tag): the order the rest
 * of a town would leave two things in where no rule between them decides.
 */
import type { XY } from '../../src/lib/geo.js';
import { standingOrder, wallOrder, clipOf, viewOfCamera, type Stand, type Region, type BB } from '../../src/render/occlusion.js';
import type { AxoRecord, AuditItem } from '../../src/render/audit.js';
import type { Scene, SceneThing } from './scenes.js';

export type Cam = { d: XY; r: XY; sinE: number; cosE: number };
/** The camera looking `azDeg` round from the x axis (the way it looks), `elDeg` down. */
export const camOf = (azDeg: number, elDeg: number): Cam => { const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180, d = { x: Math.cos(a), y: Math.sin(a) }; return { d, r: { x: d.y, y: -d.x }, sinE: Math.sin(e), cosE: Math.cos(e) }; };

const f = (v: number) => v.toFixed(4);
const centroid = (rg: XY[]) => rg.reduce((t, p) => ({ x: t.x + p.x / rg.length, y: t.y + p.y / rg.length }), { x: 0, y: 0 });
const inRings = (p: XY, rings: XY[][]) => { let c = false; for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

/** The drawing's record, and by the order it is painted in each thing's tag, cut, box and creases drawn (paper points). */
export interface SceneDrawn { rec: AxoRecord; tags: string[]; hidden: (Region | null)[]; boxes: (BB | null)[]; creases: ([number, number][][] | null)[] }

export function sceneRecord(sc: Scene, cam: Cam, o: { k?: number; pen?: number; penOf?: (tag: string) => number | undefined; cutOf?: (tag: string, hidden: Region | null, box: BB | null) => string | null; creases?: boolean; keyOf?: (tag: string) => number | undefined } = {}): SceneDrawn {
  const k = o.k ?? 2, pen0 = o.pen ?? 0.08 / k, penOf = (t: SceneThing) => o.penOf?.(t.tag) ?? pen0;
  const v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
  const P = (p: XY, z: number): [number, number] => v.toPaper(p, z) as [number, number];
  const dep = (p: XY) => p.x * cam.d.x + p.y * cam.d.y;
  const stands: Stand[] = sc.things.map((t) => { const pen = penOf(t); return (t.card
    ? { card: { p: t.card.p, half: t.card.halfM, top: t.card.hM * cam.cosE, ...(t.card.reach ? { reach: t.card.reach } : {}), ...(t.kind === 'tree' ? { crown: (t.card.hM - 2 * t.card.halfM) * cam.cosE - pen, stem: 0.15 + pen } : {}) }, key: o.keyOf?.(t.tag) ?? dep(t.card.p), pen, tag: t.tag, ...(t.kind === 'shrub' ? { rank: 0 as const } : {}) }
    : { blocks: t.blocks, key: o.keyOf?.(t.tag) ?? dep(centroid(t.blocks![0].rings[0])), pen, tag: t.tag, ...(t.kind === 'hedge' ? { rank: 0 as const } : {}) }); });
  const ord = standingOrder(stands, v);
  const drawnOf = (t: SceneThing): string => {
    const line = (ink: string) => ` stroke="${ink}" stroke-width="${f(2 * penOf(t))}" stroke-linejoin="round"`;
    if (t.card) {
      const [X, Y] = P(t.card.p, 0);
      if (t.kind === 'tree') {
        const R = t.card.halfM, [, Yc] = P(t.card.p, t.card.hM - R);
        return `<line x1="${f(X)}" y1="${f(Y)}" x2="${f(X)}" y2="${f(Yc)}" stroke="#0f8a6c" stroke-width="${f(0.3)}"/><ellipse cx="${f(X)}" cy="${f(Yc)}" rx="${f(R)}" ry="${f(R * cam.cosE)}" fill="#ffffff"${line('#0f8a6c')}/>`;
      }
      return `<rect x="${f(X - t.card.halfM)}" y="${f(Y - t.card.hM * cam.cosE)}" width="${f(2 * t.card.halfM)}" height="${f(t.card.hM * cam.cosE)}" fill="#ffffff"${line('#c8506e')}/>`;
    }
    const glass = t.kind === 'glass', fill = glass ? ' fill="#d4ddef" fill-opacity="0.6"' : ' fill="#ffffff"', ink = glass ? '#3d64b8' : '#2aa5aa';
    return t.blocks!.map((b) => {
      // (the walls turned to the eye: those whose outside looks back along the line of sight)
      const walls: { p: XY; q: XY }[] = [];
      for (const rg of b.rings) rg.forEach((p, i) => {
        const q = rg[(i + 1) % rg.length], L = Math.hypot(q.x - p.x, q.y - p.y);
        if (L < 1e-9) return;
        const n = { x: (q.y - p.y) / L, y: -(q.x - p.x) / L }, m = { x: (p.x + q.x) / 2 + n.x * 1e-3, y: (p.y + q.y) / 2 + n.y * 1e-3 }, out = inRings(m, b.rings) ? -1 : 1;
        if ((n.x * cam.d.x + n.y * cam.d.y) * out < -1e-9) walls.push({ p, q });
      });
      const quad = (w: { p: XY; q: XY }) => `M${[P(w.p, b.z0), P(w.q, b.z0), P(w.q, b.z1), P(w.p, b.z1)].map(([x, y]) => `${f(x)},${f(y)}`).join('L')}Z`;
      return wallOrder(walls, v).map((i) => `<path d="${quad(walls[i])}"${fill}${line(ink)}/>`).join('')
        + `<path d="${b.rings.map((rg) => `M${rg.map((p) => P(p, b.z1).map(f).join(',')).join('L')}Z`).join('')}"${fill} fill-rule="evenodd"${line(ink)}/>`;
    }).join('');
  };
  const items: AuditItem[] = ord.order.map((i, n) => {
    // (each thing's box grown as the drawing grows it: a picture's 0.35 mm, a solid's its pen and 0.6; axonometric.ts)
    const t = sc.things[i], h = ord.hide[i], b0 = ord.boxes[i], m = t.card ? 0.35 / k : penOf(t) + 0.6, bx = b0 && { x0: b0.x0 - m, y0: b0.y0 - m, x1: b0.x1 + m, y1: b0.y1 + m };
    const clip = o.cutOf ? o.cutOf(t.tag, h, bx) : h && bx ? clipOf(h, bx)?.d ?? null : null;
    const cr = o.creases !== false && t.kind === 'glass' ? ord.creases?.[i] : null;
    const crease = cr ? `<path d="${cr.map((ln) => `M${ln.map(([x, y]) => `${f(x)},${f(y)}`).join('L')}`).join('')}" fill="none" stroke="#3d64b8" stroke-width="${f(2 * penOf(t))}" stroke-linejoin="round"/>` : '';
    const base = { order: n, key: stands[i].key, drawn: drawnOf(t) + crease, ...(clip ? { clip } : {}) };
    if (t.card) {
      const card = { p: t.card.p, half: t.card.halfM, top: t.card.hM * cam.cosE, ...(t.card.reach ? { reach: t.card.reach } : {}) };
      return t.kind === 'tree' ? { ...base, kind: 'tree' as const, p: t.card.p, r: t.card.halfM, svg: '', card } : { ...base, kind: 'person' as const, c: t.card.p, svg: '', card };
    }
    return { ...base, kind: 'prisms' as const, built: false, nb: i, prisms: t.blocks!.map((b) => ({ rings: b.rings, z0: b.z0, z1: b.z1, ...(b.glass ? { ghost: true } : {}) })) };
  });
  // (the frame: all of it, and a margin)
  const pts = sc.things.flatMap((t) => (t.card ? [P(t.card.p, 0), P(t.card.p, t.card.hM)].flatMap(([x, y]) => [[x - t.card!.halfM, y], [x + t.card!.halfM, y]]) : t.blocks!.flatMap((b) => b.rings.flat().flatMap((p) => [P(p, b.z0), P(p, b.z1)]))));
  const x0 = Math.min(...pts.map((p) => p[0])) - 3, y0 = Math.min(...pts.map((p) => p[1])) - 3, x1 = Math.max(...pts.map((p) => p[0])) + 3, y1 = Math.max(...pts.map((p) => p[1])) + 3;
  const rec: AxoRecord = {
    id: sc.name, n: 0, box: { x: 0, y: 0, w: (x1 - x0) * k, h: (y1 - y0) * k }, k, tx: -x0 * k, ty: -y0 * k, d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE,
    frame: { x0, y0, x1, y1 }, camera: null, fitGiven: true, theme: 'made-up', items, plant: [], stats: ord.stats ?? null, bytes: 0,
  };
  return { rec, tags: ord.order.map((i) => sc.things[i].tag), hidden: ord.order.map((i) => ord.hide[i]), boxes: ord.order.map((i) => ord.boxes[i]), creases: ord.order.map((i) => (o.creases !== false && sc.things[i].kind === 'glass' ? ord.creases?.[i] ?? null : null)) };
}
