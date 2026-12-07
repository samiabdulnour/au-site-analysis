/* What stands in front is painted in front: the order and the cuts of render/occlusion.ts on made-up scenes, each
 * checked point by point against an exact ray cast (test/overlap/oracle.ts, which knows nothing of how the order is
 * made).
 *
 * Z. 2026-12, of a tree in the notch of an L-shaped neighbour drawn over the wing in front of it: "the tree here is
 * wrong. the overlaing issues. please try to solve it once for all. its reaccuring".
 *
 * The sixteen hard scenes (test/overlap/scenes.ts: the user's notch, a U's mouth, a courtyard, bars side by side, a
 * bridge, three bars in a ring, a tower behind a block, a tower on its podium, a 31-gon with trees by its walls,
 * glass over a building, a bent hedge, vehicles end to end, planting and people in a future's glass, a glass over
 * buildings that run out of it, two L-shaped buildings that run into each other, a slab through a courtyard building)
 * each from 8 sides at 20°, 30° and 45°, and 300 random scenes: no point painted wrong but where a crown runs into a
 * wall, and there the tree on its trunk's side; two solids that run into each other cut exactly where one stands
 * nearer, every point counted, the one the lines of sight mostly find nearer painted last where the two stand alone;
 * a glass's tint over all it stands in front of and nothing that stands before it, but over a picture it is painted
 * once over, and there over the more of the two. Painted by one depth a thing, as before, the user's notch is wrong,
 * as it was. And: convexPieces tiles every footprint
 * (holes, corners on a straight run, a closing duplicate, either winding, and every footprint of the three sites'
 * fixtures); wallOrder paints a building's walls truly, against a raster; the hard rules have no rings; the same
 * scene gives the same order and cuts; running the planting together changes no pixel; an oblique view of the same
 * camera orders alike; what the module finds nearest at a point, and whether it says a roof is covered, agree with the
 * true lines of sight; a cut written as a clip keeps exactly what is not hidden; a neighbour trimmed off the site
 * keeps no corner the trim made all but straight; a drawing whose lines are drawn wider afterwards has its cuts grown
 * for them; a dimension run aslant into a wall's foot is cut there in one piece, its tick at the seen end whole, at
 * the hidden end cut, and an envelope's faint line across it cuts none of it; a cut that cannot be made is counted, the thing left whole. And what stands in a unit of a
 * floor that is looked into (unitSolids: its walls' faces and its furniture), in the made-up library's types from
 * eight sides: no point painted wrong.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { XY } from '../src/lib/geo.js';
import { standingOrder, convexPieces, wallOrder, batchRuns, clipOf, wrapCut, pieceCuts, clipFailures as failedCuts, viewOfCamera, viewOfAffine, rayHeight, type Stand, type View, type BB, type Region, type Ordered } from '../src/render/occlusion.js';
import { TURN_DEG, ELEV_DEG, trimSlivers } from '../src/render/axonometric.js';
import { sceneFaults, sceneRays, truthAt, inRings, type OracleThing } from './overlap/oracle.js';
import { hardScenes, crownScenes, fuzzScene, seeded, orthogonal31, type Scene, type SceneThing } from './overlap/scenes.js';
import { sceneRecord } from './overlap/sceneRecord.js';
import { seamsOf } from './overlap/seams.js';
import { unpack, drawCall } from './overlap/fixture.js';
import { floorNoteCuts } from '../src/render/feasibilitySheet.js';
import { unitOrder } from '../src/render/unitAxo.js';
import { unitLibrary } from '../src/lib/unitLibrary.js';

const here = dirname(fileURLToPath(import.meta.url));
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const t00 = Date.now();

type Cam = { d: XY; r: XY; sinE: number; cosE: number };
const camOf = (azDeg: number, elDeg: number): Cam => { const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180, d = { x: Math.cos(a), y: Math.sin(a) }; return { d, r: { x: d.y, y: -d.x }, sinE: Math.sin(e), cosE: Math.cos(e) }; };
const centroid = (rg: XY[]) => { let a = 0, cx = 0, cy = 0; for (let i = 0; i < rg.length; i++) { const p = rg[i], q = rg[(i + 1) % rg.length], c = p.x * q.y - q.x * p.y; a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c; } return Math.abs(a) < 1e-12 ? rg[0] : { x: cx / (3 * a), y: cy / (3 * a) }; };
/** A scene's things as the module and the oracle take them, under a camera. */
function laid(sc: Scene, cam: Cam): { stands: Stand[]; things: OracleThing[] } {
  const dep = (p: XY) => p.x * cam.d.x + p.y * cam.d.y;
  const stands: Stand[] = [], things: OracleThing[] = [];
  for (const t of sc.things) {
    if (t.card) {
      // (a tree's crown over its stem, a trunk 0.3 wide under it, as sceneRecord.ts draws it)
      const card = { p: t.card.p, half: t.card.halfM, top: t.card.hM * cam.cosE, ...(t.card.reach ? { reach: t.card.reach } : {}), ...(t.kind === 'tree' ? { crown: (t.card.hM - 2 * t.card.halfM) * cam.cosE - 0.01, stem: 0.16 } : {}) };
      stands.push({ card, key: dep(t.card.p), pen: 0.01, tag: t.tag, ...(t.kind === 'shrub' ? { rank: 0 as const } : {}) });
      things.push({ card, tag: t.tag });
    } else {
      stands.push({ blocks: t.blocks, key: dep(centroid(t.blocks![0].rings[0])), pen: 0.03, tag: t.tag, ...(t.kind === 'hedge' ? { rank: 0 as const } : {}) });
      things.push({ blocks: t.blocks, tag: t.tag });
    }
  }
  return { stands, things };
}
const extentOf = (things: OracleThing[], cam: Cam) => {
  const P = (p: XY, z: number) => [p.x * cam.r.x + p.y * cam.r.y, -((p.x * cam.d.x + p.y * cam.d.y) * cam.sinE + z * cam.cosE)];
  const pts = things.flatMap((t) => (t.card ? [P(t.card.p, 0), [P(t.card.p, 0)[0], P(t.card.p, 0)[1] - t.card.top]] : t.blocks!.flatMap((b) => b.rings.flat().flatMap((p) => [P(p, b.z0), P(p, b.z1)]))));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};
const hardAcyclic = (n: number, rules: [number, number, boolean][]) => {
  const held = new Array<number>(n).fill(0), out: number[][] = Array.from({ length: n }, () => []);
  for (const [i, j, hard] of rules) if (hard) { out[i].push(j); held[j]++; }
  const q = held.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
  let seen = 0;
  while (q.length) { const i = q.pop()!; seen++; for (const j of out[i]) if (!--held[j]) q.push(j); }
  return seen === n;
};

// ---------- the hard scenes, from every side, and the random ones ----------
let runs = 0, clipFailures = 0, ringsForced = 0, tangledPairs = 0;
const AZ = [0, 45, 90, 135, 180, 225, 270, 315], EL = [20, 30, 45];
const solve = (sc: Scene, cam: Cam, res: number, label: string) => {
  const { stands, things } = laid(sc, cam), trace = { rules: [] as [number, number, boolean][] };
  const o = standingOrder(stands, viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), { trace });
  runs++; clipFailures += o.stats.clipFailures; tangledPairs += o.stats.tangled;
  check(`${label}: the hard rules have no rings`, hardAcyclic(stands.length, trace.rules));
  const rep = sceneFaults(things, cam, o.order, o.hide, extentOf(things, cam) / res, 0.08);
  check(`${label}: no point painted wrong`, rep.wrong === 0, `${rep.wrong} of ${rep.samples}: ${[...rep.pairs].slice(0, 3).map(([k, v]) => `${k} ${v}`).join('; ')}${rep.first ? ` first at (${rep.first.X.toFixed(2)}, ${rep.first.Y.toFixed(2)})` : ''}`);
  check(`${label}: a crown into a wall drawn on its trunk's side`, rep.offSide === 0, `${rep.offSide} points`);
  // (a glass's tint: over a solid, exactly where it stands in front of it, the glass cut where the solid stands
  // nearer; over a picture, which never cuts it, the glass is painted once over it or once under it, so right at most
  // where it stands in front of the picture or where behind: the more of the two, but for a few points)
  for (const [pair, tp] of rep.tints) {
    const most = tp.card ? Math.min(tp.front, tp.back) + Math.max(4, 0.05 * (tp.front + tp.back)) : 0;
    check(`${label}: the glass's tint, ${pair}`, tp.wrong <= most, `${tp.wrong} points wrong (in front at ${tp.front}, behind at ${tp.back})`);
  }
  tintPoints += rep.tint;
  return { o, rep, stands, things };
};
let tintPoints = 0;
const before: string[] = [];
for (const sc of hardScenes()) {
  let wrongByKey = 0, ringsHere = 0;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az, el), { o, things, stands } = solve(sc, cam, 110, `${sc.name} from ${az}° at ${el}°`);
    ringsHere += o.stats.rings;
    // (as before: one depth a thing, farthest first, no cuts)
    const byKey = stands.map((_, i) => i).sort((a, b) => stands[b].key - stands[a].key || a - b);
    wrongByKey += sceneFaults(things, cam, byKey, stands.map(() => null), extentOf(things, cam) / 110, 0.08).wrong;
  }
  ringsForced += ringsHere;
  before.push(`  ${sc.name}: by one depth a thing, ${wrongByKey} points wrong in its 24 views${ringsHere ? `; the rules in a ring ${ringsHere} times, cut` : ''}`);
  if (sc.name.startsWith('1 ')) check('the user\'s notch, by one depth a thing, is painted wrong (as it was)', wrongByKey > 0);
  if (sc.name.startsWith('6 ')) check('three bars in a cyclic overlap: the rules in a ring from some side, broken by a cut', ringsHere > 0);
}
// (crowns that run into solids, from every side: right but for the crown, on its trunk's side where the trunk has
// one; cut, if at all, only along a line that is drawn, never along a card's plane nor a seam between convex pieces;
// each trunk under its crown painted exactly where it is seen; and a crown wholly above every roof painted whole,
// nothing standing there. The oracle lets a crown within its reach of a solid off its points, its card a stand-in for
// a ball, though a crown above the roofs runs into nothing)
{
  let views = 0, cutViews = 0, trunkPts = 0, highPts = 0;
  for (const sc of crownScenes()) for (const az of AZ) for (const el of EL) {
    const cam = camOf(az, el), label = `${sc.name} from ${az}° at ${el}°`, { o, things } = solve(sc, cam, 110, label);
    views++;
    const read = seamsOf(sceneRecord(sc, cam).rec);
    if (read.cuts.some((ct) => ct.shownMm > 0)) cutViews++;
    check(`${label}: nothing cut where nothing is drawn`, read.seams.length === 0, JSON.stringify(read.seams.map((sm) => [sm.thing, sm.cls, sm.lengthMm, sm.at])));
    const truth = truthAt(things, cam), { P, ray0, zOf, glassy } = sceneRays(things, cam), tol = 0.08;
    const painted = (X: number, Y: number) => { const q = ray0(X, Y); let p = -1; for (const i of o.order) if (!glassy[i] && zOf(i, X, Y, q) != null && !o.hide[i]?.some((pg) => inRings(X, Y, pg))) p = i; return p; };
    // (a point within the pens' width of an edge of what is seen or what is painted is not read)
    const settled = (X: number, Y: number, t: number, p: number) => Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).every((a) => truth(X + tol * Math.cos(a), Y + tol * Math.sin(a)).i === t && painted(X + tol * Math.cos(a), Y + tol * Math.sin(a)) === p);
    const top = Math.max(...things.flatMap((th) => (th.blocks ?? []).map((b) => b.z1)));
    things.forEach((th, i) => {
      if (!th.card?.reach) return;
      const hM = th.card.top / cam.cosE, stem = hM - 2 * th.card.reach, [X, Y0] = P(th.card.p, 0);
      let trunk = 0, high = 0;
      for (let z = 0.1; z < stem - 0.1; z += 0.05) {
        const Y = P(th.card.p, z)[1], t = truth(X, Y).i, p = painted(X, Y);
        trunkPts++;
        if ((t === i) !== (p === i) && settled(X, Y, t, p)) trunk++;
      }
      const st = th.card.half / 12;
      if (stem > top) for (let Y = Y0 - th.card.top + st / 2; Y < Y0 - stem * cam.cosE; Y += st) {
        for (let x = X - th.card.half + st / 2; x < X + th.card.half; x += st) {
          const t = truth(x, Y).i, p = painted(x, Y);
          if (t !== i) continue;
          highPts++;
          if (p !== i && settled(x, Y, t, p)) high++;
        }
      }
      check(`${label}: ${th.tag}'s trunk under its crown painted exactly where it is seen`, trunk === 0, `${trunk} points`);
      check(`${label}: ${th.tag}'s crown, wholly above every roof, painted whole`, high === 0, `${high} points`);
    });
  }
  check('crowns that run into solids: some of them cut', cutViews > 10, `${cutViews} of ${views} views`);
  console.log(`crowns that run into solids: ${crownScenes().length} scenes from ${views / crownScenes().length} sides, a crown cut in ${cutViews} views; ${trunkPts} points of trunks under their crowns and ${highPts} of a crown wholly above the roofs read`);
}
// (two solids that run into each other: whichever is painted first, the other is cut exactly where it stands
// nearer; the lines of sight through where they meet vote for the order, so the one mostly nearer is painted last
// and the cut is the smaller. Two boxes from every side: the vote against the true lines of sight)
{
  let asked = 0;
  for (const [a, b] of [[[0, 0, 10, 10, 6], [6, 3, 16, 7, 10]], [[0, 0, 12, 4, 9], [3, -3, 7, 8, 5]], [[0, 0, 8, 8, 12], [5, 5, 14, 9, 4]]] as const) {
    const box = (r: readonly number[], tag: string): SceneThing => ({ tag, kind: 'building', blocks: [{ rings: [[{ x: r[0], y: r[1] }, { x: r[2], y: r[1] }, { x: r[2], y: r[3] }, { x: r[0], y: r[3] }]], z0: 0, z1: r[4] }] });
    const sc: Scene = { name: 'two boxes', things: [box(a, 'A'), box(b, 'B')] };
    for (let az = 5; az < 360; az += 20) for (const el of EL) {
      const cam = camOf(az, el), { stands, things } = laid(sc, cam), o = standingOrder(stands, viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE));
      const { ray0, boxes, zOf } = sceneRays(things, cam), x0 = Math.max(boxes[0].x0, boxes[1].x0), x1 = Math.min(boxes[0].x1, boxes[1].x1), y0 = Math.max(boxes[0].y0, boxes[1].y0), y1 = Math.min(boxes[0].y1, boxes[1].y1);
      let nearA = 0, nearB = 0;
      for (let Y = y0; Y < y1; Y += (y1 - y0) / 60) for (let X = x0; X < x1; X += (x1 - x0) / 60) { const q = ray0(X, Y), za = zOf(0, X, Y, q), zb = zOf(1, X, Y, q); if (za != null && zb != null) { if (za > zb + 1e-6) nearA++; else if (zb > za + 1e-6) nearB++; } }
      if (Math.max(nearA, nearB) < 1.5 * Math.min(nearA, nearB) + 20) continue;
      asked++;
      const last = o.order[1] === 0 ? 'A' : 'B', want = nearA > nearB ? 'A' : 'B';
      check(`two boxes that run into each other, from ${az}° at ${el}°: the one mostly nearer painted last`, last === want, `${last} painted last, the lines of sight find ${want} nearer at ${Math.max(nearA, nearB)} points against ${Math.min(nearA, nearB)}`);
    }
  }
  check('two boxes that run into each other: the vote asked', asked > 60, `${asked}`);
  console.log(`two boxes that run into each other: the order the lines of sight vote for, ${asked} views`);
}
const tHard = Date.now() - t00;
for (let seed = 1; seed <= 300; seed++) {
  const sc = fuzzScene(seed), rnd = seeded(seed * 7919);
  solve(sc, camOf(rnd() * 360, EL[Math.floor(rnd() * 3)]), 80, `fuzz seed ${seed}`);
}
check('no cut failed', clipFailures === 0, `${clipFailures}`);
console.log(`the hard scenes and the random ones: ${runs} orders checked (${(tHard / 1000).toFixed(1)} s and ${((Date.now() - t00 - tHard) / 1000).toFixed(1)} s), ${tangledPairs} tangled pairs, rings broken ${ringsForced} times in the hard scenes, ${tintPoints} points of a glass's tint wrong over a picture it stands partly before`);
console.log('as the drawings were painted before (one depth a thing), the hard scenes, for the record:');
console.log(before.join('\n'));

// ---------- convexPieces tiles every footprint ----------
const t1 = Date.now();
const evenOddArea = (rings: XY[][]) => {
  const inR = (p: XY, rg: XY[]) => inRings(p.x, p.y, [rg.map((q) => [q.x, q.y] as [number, number])]);
  return rings.reduce((t, rg, k) => {
    const a = Math.abs(rg.reduce((s, p, i) => { const q = rg[(i + 1) % rg.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
    const depth = rings.filter((o, m) => m !== k && inR(rg[0], o)).length;
    return t + (depth % 2 ? -a : a);
  }, 0);
};
const sat = (a: XY[], b: XY[]) => {
  let least = Infinity;
  for (const rg of [a, b]) for (let i = 0; i < rg.length; i++) {
    const p = rg[i], q = rg[(i + 1) % rg.length], nx = q.y - p.y, ny = p.x - q.x, l = Math.hypot(nx, ny);
    if (l < 1e-12) continue;
    const pr = (s: XY[]) => s.map((v) => (v.x * nx + v.y * ny) / l);
    least = Math.min(least, Math.min(Math.max(...pr(a)), Math.max(...pr(b))) - Math.max(Math.min(...pr(a)), Math.min(...pr(b))));
  }
  return least;
};
const convex = (pg: XY[]) => { let s = 0; for (let i = 0; i < pg.length; i++) { const a = pg[i], b = pg[(i + 1) % pg.length], c = pg[(i + 2) % pg.length], cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x); if (Math.abs(cr) < 1e-9) continue; if (!s) s = Math.sign(cr); else if (Math.sign(cr) !== s) return false; } return true; };
let tiled = 0;
const tiles = (rings: XY[][], v: View, label: string) => {
  const pcs = convexPieces(rings, v), want = evenOddArea(rings.filter((rg) => rg.length >= 3)), got = pcs.reduce((t, pg) => t + Math.abs(pg.reduce((s, p, i) => { const q = pg[(i + 1) % pg.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2), 0);
  const allRings = rings.map((rg) => rg.map((q) => [q.x, q.y] as [number, number]));
  const ok = Math.abs(got - want) <= 1e-6 * Math.max(1, want) && pcs.every(convex)
    && pcs.every((pg, i) => pcs.every((qg, j) => j <= i || sat(pg, qg) <= 1e-5))
    && pcs.every((pg) => { const c = centroid(pg); return inRings(c.x, c.y, allRings); });
  tiled++;
  check(`convexPieces tiles ${label}`, ok, `area ${got.toFixed(4)} of ${want.toFixed(4)}, ${pcs.length} pieces`);
};
const sq = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const views = AZ.map((az) => { const c = camOf(az + 10, 30); return viewOfCamera(c.d, c.r, c.sinE, c.cosE); });
const shapes: [string, XY[][]][] = [
  ['a square with a hole', [sq(0, 0, 10, 10), sq(3, 3, 6, 7)]],
  ['a square with two holes, wound the other way', [sq(0, 0, 20, 10).reverse(), sq(2, 2, 6, 8), sq(10, 3, 15, 6)]],
  ['an L with a corner on a straight run', [[{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }]]],
  ['an L with its closing corner again', [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }]]],
  ['an L clockwise', [[{ x: 0, y: 10 }, { x: 4, y: 10 }, { x: 4, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 0 }, { x: 0, y: 0 }]]],
  ['a star', [Array.from({ length: 10 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 5) * (i % 2 ? 3 : 8), y: Math.sin((i * Math.PI) / 5) * (i % 2 ? 3 : 8) }))]],
  ['a comb', [[{ x: 0, y: 0 }, { x: 14, y: 0 }, { x: 14, y: 8 }, { x: 12, y: 8 }, { x: 12, y: 2 }, { x: 10, y: 2 }, { x: 10, y: 8 }, { x: 8, y: 8 }, { x: 8, y: 2 }, { x: 6, y: 2 }, { x: 6, y: 8 }, { x: 4, y: 8 }, { x: 4, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 8 }, { x: 0, y: 8 }]]],
  ['a 31-gon', [orthogonal31(seeded(5), { x: 0, y: 0 }, 0.7)]],
];
for (const [label, rings] of shapes) for (const [k, v] of views.entries()) tiles(rings, v, `${label} (view ${k})`);
for (const site of ['lidcombe', 'manly', 'maroubra']) {
  const fx = unpack(readFileSync(join(here, 'fixtures', 'overlap', `${site}.json.gz`))), seenRings = new Set<string>();
  for (const call of fx.calls.filter((c) => c.theme === 'kingfisher')) {
    const sc = call.scene, cam = sc.camera
      ? camOf(sc.camera.azimuthDeg, sc.camera.elevationDeg)
      : (() => { const T = (TURN_DEG * Math.PI) / 180, n = sc.frontNormal, c = { x: n.x * Math.cos(T) - n.y * Math.sin(T), y: n.x * Math.sin(T) + n.y * Math.cos(T) }, d = { x: -c.x, y: -c.y }; return { d, r: { x: d.y, y: -d.x }, sinE: Math.sin((ELEV_DEG * Math.PI) / 180), cosE: Math.cos((ELEV_DEG * Math.PI) / 180) }; })();
    const v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
    for (const rings of [...sc.neighbours.map((nb) => nb.rings), ...(sc.futures ?? []).map((f) => f.rings), ...sc.built.map((b) => b.rings)]) {
      const key = JSON.stringify(rings);
      if (seenRings.has(key)) continue;
      seenRings.add(key);
      tiles(rings, v, `${site}'s footprint ${seenRings.size}`);
    }
  }
}
console.log(`convexPieces: ${tiled} footprints tiled (${((Date.now() - t1) / 1000).toFixed(1)} s)`);

// ---------- wallOrder against a raster ----------
{
  let walls = 0;
  const footprints: [string, XY[][]][] = [shapes[2], shapes[5], shapes[6], shapes[7], ['a courtyard', [sq(0, 0, 20, 20), sq(6, 6, 14, 14)]], ['a U', [[{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 18 }, { x: 16, y: 18 }, { x: 16, y: 6 }, { x: 8, y: 6 }, { x: 8, y: 18 }, { x: 0, y: 18 }]]]];
  for (const [label, rings] of footprints) for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 3, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), z1 = 9;
    const P = (p: XY, z: number): [number, number] => [p.x * cam.r.x + p.y * cam.r.y, -((p.x * cam.d.x + p.y * cam.d.y) * cam.sinE + z * cam.cosE)];
    const all = rings.map((rg) => rg.map((q) => [q.x, q.y] as [number, number]));
    // (the walls turned to the eye: those whose outside, the side off the footprint, faces it)
    const ws: { p: XY; q: XY }[] = [];
    for (const rg of rings) rg.forEach((p, i) => {
      const q = rg[(i + 1) % rg.length], l = Math.hypot(q.x - p.x, q.y - p.y), m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      let n = { x: (q.y - p.y) / l, y: -(q.x - p.x) / l };
      if (inRings(m.x + n.x * 1e-3, m.y + n.y * 1e-3, all)) n = { x: -n.x, y: -n.y };
      if (n.x * cam.d.x + n.y * cam.d.y < 0) ws.push({ p, q });
    });
    const order = wallOrder(ws, v), quads = ws.map((w) => [[P(w.p, 0), P(w.q, 0), P(w.q, z1), P(w.p, z1)]]);
    walls += ws.length;
    const ray0 = (X: number, Y: number) => ({ x: cam.r.x * X - (cam.d.x * Y) / cam.sinE, y: cam.r.y * X - (cam.d.y * Y) / cam.sinE }), vz = { x: (-cam.d.x * cam.cosE) / cam.sinE, y: (-cam.d.y * cam.cosE) / cam.sinE };
    const zOn = (w: { p: XY; q: XY }, X: number, Y: number) => { const o = ray0(X, Y), e = { x: w.q.x - w.p.x, y: w.q.y - w.p.y }, den = vz.x * e.y - vz.y * e.x; return Math.abs(den) < 1e-12 ? -Infinity : ((w.p.x - o.x) * e.y - (w.p.y - o.y) * e.x) / den; };
    const at = (X: number, Y: number) => {
      let t = -1, tz = -Infinity, p = -1;
      for (let i = 0; i < ws.length; i++) if (inRings(X, Y, quads[i])) { const z = zOn(ws[i], X, Y); if (z > tz) { tz = z; t = i; } }
      for (const i of order) if (inRings(X, Y, quads[i])) p = i;
      return { t, p, tz, pz: p >= 0 ? zOn(ws[p], X, Y) : -Infinity };
    };
    const pts = quads.flat(2), x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0])), y0 = Math.min(...pts.map((q) => q[1])), y1 = Math.max(...pts.map((q) => q[1])), st = Math.max(x1 - x0, y1 - y0) / 120;
    let wrong = 0;
    for (let Y = y0 + st / 2; Y < y1; Y += st) for (let X = x0 + st / 2; X < x1; X += st) {
      const c = at(X, Y);
      if (c.t === c.p || c.tz <= c.pz + 1e-6) continue;
      let edge = false;
      for (let k = 0; k < 16 && !edge; k++) { const a = (k / 16) * 2 * Math.PI, q = at(X + Math.cos(a) * 0.03, Y + Math.sin(a) * 0.03); edge = q.t !== c.t || q.p !== c.p; }
      if (!edge) wrong++;
    }
    check(`wallOrder: ${label} from ${az + 3}° at ${el}°, its walls painted truly`, wrong === 0, `${wrong} points`);
  }
  console.log(`wallOrder: ${walls} walls of ${footprints.length} footprints from 24 sides, against a raster`);
}

// ---------- the same scene, the same order and cuts ----------
let nearAsked = 0, hidesAsked = 0;
for (const sc of hardScenes()) {
  const cam = camOf(30, 30), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
  const a = standingOrder(laid(sc, cam).stands, v), b = standingOrder(JSON.parse(JSON.stringify(laid(sc, cam).stands)), v);
  check(`${sc.name}: the same each time`, JSON.stringify([a.order, a.hide, a.stats]) === JSON.stringify([b.order, b.hide, b.stats]));
  // (an oblique view the same as the camera orders alike)
  const w = viewOfAffine(cam.r.x, -cam.d.x * cam.sinE, cam.r.y, -cam.d.y * cam.sinE, cam.cosE), c = standingOrder(laid(sc, cam).stands, w);
  check(`${sc.name}: an oblique view of the same camera orders alike`, JSON.stringify(c.order) === JSON.stringify(a.order) && Math.hypot(w.w.x - cam.d.x, w.w.y - cam.d.y) < 1e-9, `${c.order} against ${a.order}`);
  // (what is nearest at a point, by the module, is what the ray truly meets; and a point on a thing is hidden where
  // something else is truly nearer there: away from the edges, where a step aside changes nothing)
  const { things } = laid(sc, cam), truth = truthAt(things, cam), rnd = seeded(77);
  let asked = 0, agree = 0, hidAsked = 0, hidAgree = 0;
  const steady = (X: number, Y: number) => { const t = truth(X, Y).i; for (let k = 0; k < 8; k++) { const ang = (k / 8) * 2 * Math.PI; if (truth(X + Math.cos(ang) * 0.05, Y + Math.sin(ang) * 0.05).i !== t) return false; } return true; };
  const all = a.boxes.filter((b): b is BB => !!b).reduce((t, b) => ({ x0: Math.min(t.x0, b.x0), y0: Math.min(t.y0, b.y0), x1: Math.max(t.x1, b.x1), y1: Math.max(t.y1, b.y1) }));
  for (let k = 0; k < 300; k++) {
    const X = all.x0 + rnd() * (all.x1 - all.x0), Y = all.y0 + rnd() * (all.y1 - all.y0);
    if (!steady(X, Y)) continue;
    const t = truth(X, Y).i, m = a.nearestAt(X, Y), glassAt = m >= 0 && (things[m].blocks?.every((bk) => bk.glass) ?? false);
    if (glassAt) continue;
    asked++; if (t === m) agree++;
  }
  for (const [i, th] of things.entries()) {
    if (!th.blocks || th.blocks.every((bk) => bk.glass)) continue;
    for (let k = 0; k < 20; k++) {
      const bk = th.blocks[Math.floor(rnd() * th.blocks.length)], pc = convexPieces(bk.rings, v), pg = pc[Math.floor(rnd() * pc.length)];
      if (!pg) continue;
      const u = rnd(), w2 = rnd() * (1 - u), c = centroid(pg), q0 = pg[0], q1 = pg[1], p = { x: c.x * (1 - u - w2) + q0.x * u + q1.x * w2, y: c.y * (1 - u - w2) + q0.y * u + q1.y * w2 };
      const [X, Y] = v.toPaper(p, bk.z1);
      if (!steady(X, Y)) continue;
      const tr = truth(X, Y);
      hidAsked++;
      if (a.hides(p, bk.z1, [i]) === (tr.i !== i && tr.z > bk.z1 + 1e-6)) hidAgree++;
    }
  }
  check(`${sc.name}: nearestAt finds what the line of sight truly meets`, asked > 50 && agree === asked, `${agree} of ${asked}`);
  check(`${sc.name}: hides says a roof is covered where something is truly nearer`, (hidAsked > 0 || things.every((th) => !th.blocks || th.blocks.every((bk) => bk.glass))) && hidAgree === hidAsked, `${hidAgree} of ${hidAsked}`);
  nearAsked += asked; hidesAsked += hidAsked;
  check(`${sc.name}: rayHeight meets a block from above at its roof`, (() => { const bk = things.find((t) => t.blocks && !t.blocks[0].glass)?.blocks?.[0]; if (!bk) return true; const pc = convexPieces(bk.rings, v)[0], c = centroid(pc), [X, Y] = v.toPaper(c, bk.z1), z = rayHeight({ plan: pc, z0: bk.z0, z1: bk.z1 }, X, Y, v); return z != null && Math.abs(z - bk.z1) < 1e-6; })());
}
console.log(`nearestAt and hides: ${nearAsked} points and ${hidesAsked} roof points of the hard scenes, against the true lines of sight`);

// ---------- the planting run together changes no pixel ----------
{
  let trials = 0, joined = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = seeded(seed * 31), n = 10 + Math.floor(rnd() * 30), kinds = ['tuft', 'shrub0', 'shrub1', null];
    const ents = Array.from({ length: n }, (_, i) => { const x = rnd() * 20, y = rnd() * 20, w = 0.5 + rnd() * 2, h = 0.5 + rnd() * 2; return { kind: kinds[Math.floor(rnd() * 4)], bb: { x0: x, y0: y, x1: x + w, y1: y + h } as BB, id: i }; });
    const groups = batchRuns(ents, 0.05);
    joined += n - groups.length;
    // (a pixel: what colour is on top; a plant's fill white (none for a tuft), its line its kind's; anything alone its own)
    const fillOf = (e: (typeof ents)[number]) => (e.kind === 'tuft' ? null : e.kind ? 'white' : `fill${e.id}`), lineOf = (e: (typeof ents)[number]) => (e.kind ? `line-${e.kind}` : `line${e.id}`);
    // (a box holds its line: the fill inside the line's middle, the line a band 0.1 wide along the box's edge)
    const inFill = (b: BB, x: number, y: number) => x > b.x0 + 0.05 && x < b.x1 - 0.05 && y > b.y0 + 0.05 && y < b.y1 - 0.05, onLine = (b: BB, x: number, y: number) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && !(x > b.x0 + 0.1 && x < b.x1 - 0.1 && y > b.y0 + 0.1 && y < b.y1 - 0.1);
    let diff = 0;
    for (let y = 0.05; y < 23; y += 0.19) for (let x = 0.05; x < 23; x += 0.19) {
      let one: string | null = null, run: string | null = null;
      for (const e of ents) { const f = fillOf(e); if (f && inFill(e.bb, x, y)) one = f; if (onLine(e.bb, x, y)) one = lineOf(e); }
      for (const g of groups) { for (const i of g) { const f = fillOf(ents[i]); if (f && inFill(ents[i].bb, x, y)) run = f; } for (const i of g) if (onLine(ents[i].bb, x, y)) run = lineOf(ents[i]); }
      if (one !== run) diff++;
    }
    trials++;
    check(`batchRuns, seed ${seed}: the same pixels run together`, diff === 0 && groups.flat().sort((a, b) => a - b).every((v, i) => v === i), `${diff} pixels differ`);
  }
  console.log(`batchRuns: ${trials} random plantings, ${joined} plants run into an earlier path, no pixel changed`);
}

// ---------- a cut written as a clip keeps exactly what is not hidden ----------
{
  const sc = hardScenes()[0], cam = camOf(315, 30), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), o = standingOrder(laid(sc, cam).stands, v);
  const cut = o.hide.findIndex((h) => !!h);
  check('the notch: something is cut', cut >= 0);
  if (cut >= 0) {
    const box = o.boxes[cut]!, c = clipOf(o.hide[cut]!, box);
    check('the notch: its cut written as a clip', !!c && /^M[-\d.,L]+Z/.test(c.d));
    if (c) {
      let bad = 0;
      for (let k = 0; k < 400; k++) {
        const X = box.x0 + ((k % 20) + 0.5) * ((box.x1 - box.x0) / 20), Y = box.y0 + (Math.floor(k / 20) + 0.5) * ((box.y1 - box.y0) / 20);
        const hidden = o.hide[cut]!.some((pg) => inRings(X, Y, pg)), shown = inRings(X, Y, c.rings);
        if (hidden === shown) bad++;
      }
      check('the notch: the clip shows exactly what is not hidden', bad <= 8, `${bad} of 400`);
    }
  }
}

// ---------- what stands in a unit of a floor that is looked into ----------
// (each run of a wall's faces and each thing that stands in it, in the order unitSolids paints them, against the
// true lines of sight: the made-up library's types (test/fixtures/unit-library.json), from eight sides at 30°. By
// the height on the page of their middles, a chair pushed under a table's edge, or a thing beside a deeper one,
// could be drawn before what stood behind it)
{
  const was = process.env.UNIT_LIBRARY;
  process.env.UNIT_LIBRARY = join(here, 'fixtures', 'unit-library.json');
  const lib = unitLibrary();
  if (was === undefined) delete process.env.UNIT_LIBRARY; else process.env.UNIT_LIBRARY = was;
  const units = (lib?.units ?? []).filter((u) => /^T1\./.test(u.id));
  check('units: the made-up library read', units.length >= 4, (lib?.units ?? []).map((u) => u.id).join(' '));
  let views = 0, pieces = 0, wrong = 0, cut = 0, wrongByKey = 0;
  for (const u of units) for (let az = 0; az < 360; az += 45) {
    const cam = camOf(az + 15, 30), view = { ux: cam.r.x, uy: -cam.d.x * cam.sinE, vx: cam.r.y, vy: -cam.d.y * cam.sinE, up: cam.cosE };
    const o = unitOrder(u, view), things: OracleThing[] = o.stands.map((st) => ({ blocks: st.blocks }));
    const rep = sceneFaults(things, cam, o.order, o.hide, 0.03, 0.03);
    views++; pieces += things.length; wrong += rep.wrong; cut += o.hide.filter(Boolean).length;
    // (and the same pieces painted by the depth of their middles alone, for the record: the check sees what that gets wrong)
    const byKey = o.stands.map((_, i) => i).sort((a, b) => o.stands[b].key - o.stands[a].key);
    wrongByKey += sceneFaults(things, cam, byKey, things.map(() => null), 0.03, 0.03).wrong;
    check(`unit ${u.id} from ${az + 15}°: nothing painted over what stands in front of it`, rep.wrong === 0, `${rep.wrong} points: ${[...rep.pairs].slice(0, 3).map(([kk, n]) => `${kk} ${n}`).join(', ')}`);
  }
  check('units: painted by the depth of their middles alone, some point is wrong (the check sees it)', wrongByKey > 0);
  console.log(`units: ${units.length} types from 8 sides, ${views} views, ${pieces} pieces, ${cut} cut, ${wrong} points painted wrong (by one depth a piece, ${wrongByKey})`);
}

// ---------- a neighbour trimmed off the site ----------
// (a sliver of a neighbour on the site trimmed off it, the lot line running into its wall at a shallow angle: the
// corner the trim left on the wall, all but straight, was drawn as a wall's edge the height of the building down a
// flat face, Maroubra's #262 a turn of 2.2°. Made up, and every neighbour trimmed in the three sites' fixtures: no
// corner the trim made turns less than 5° or stands less than 0.2 m off the straight)
{
  const kinks = (was: XY[][], now: XY[][]) => now.flatMap((rg) => rg.flatMap((p, j) => {
    const a = rg[(j + rg.length - 1) % rg.length], b = rg[(j + 1) % rg.length], cx = b.x - a.x, cy = b.y - a.y;
    const off = Math.abs((p.x - a.x) * cy - (p.y - a.y) * cx) / Math.hypot(cx, cy), ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    const turn = (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))))) * 180) / Math.PI;
    return !was.some((w) => w.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)) && (off < 0.2 || turn < 5) ? [`(${p.x.toFixed(2)},${p.y.toFixed(2)}) ${off.toFixed(2)} m, ${turn.toFixed(1)}°`] : [];
  }));
  const nb = { rings: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]] }, site = [{ x: -5, y: 0.4 }, { x: 5, y: 0 }, { x: 5, y: -10 }, { x: -5, y: -10 }];
  const [cut] = trimSlivers([nb], site, [site]), area = (rg: XY[]) => Math.abs(rg.reduce((t, p, i) => t + p.x * rg[(i + 1) % rg.length].y - rg[(i + 1) % rg.length].x * p.y, 0)) / 2;
  check('a neighbour trimmed off the site, the lot line aslant into its wall: trimmed', cut !== nb && Math.abs(area(cut.rings[0]) - 99.5) < 0.6, `${cut === nb ? 'left whole' : `${area(cut.rings[0]).toFixed(2)} m² left`}`);
  check('a neighbour trimmed off the site: no corner the trim made all but straight', !kinks(nb.rings, cut.rings).length, kinks(nb.rings, cut.rings).join('; '));
  let trimmed = 0;
  for (const site of ['lidcombe', 'manly', 'maroubra']) {
    const fx = unpack(readFileSync(join(here, 'fixtures', 'overlap', `${site}.json.gz`))), seen = new Set<string>();
    for (const c of fx.calls) {
      const sc = c.scene, scheme = [...sc.built.flatMap((pr) => pr.rings), ...(sc.inserts ?? []).flatMap((ins) => ins.solid?.rings ?? [])];
      trimSlivers(sc.neighbours, sc.ring, scheme.length ? scheme : null).forEach((nn, i) => {
        if (nn === sc.neighbours[i] || seen.has(JSON.stringify(nn.rings))) return;
        seen.add(JSON.stringify(nn.rings)); trimmed++;
        const k = kinks(sc.neighbours[i].rings, nn.rings);
        check(`${site} ${c.id}: neighbour ${i} trimmed off the site with no corner all but straight`, !k.length, k.join('; '));
      });
    }
  }
  check('the fixtures have neighbours trimmed off the site (the check sees some)', trimmed >= 3, `${trimmed}`);
}

// ---------- a drawing whose lines are drawn wider afterwards ----------
// (the floors page draws its town and then weighs every line of the drawing, Kingfisher's half as wide again: each
// cut is grown for the outline as wide as it comes out, or the outline of what stands in front was cut into where it
// crosses what it hides)
{
  const fx = unpack(readFileSync(join(here, 'fixtures', 'overlap', 'lidcombe.json.gz')));
  const call = fx.calls.find((c) => c.theme === 'kingfisher' && c.id === 'withinControls-x-town')!;
  const hidden = (weight?: number) => {
    const ord: Ordered[] = [];
    drawCall({ ...call, scene: { ...call.scene, ...(weight ? { weight } : {}) } }, ord);
    return ord[ord.length - 1].hide.reduce((t, rg) => t + (rg ?? []).reduce((u, pg) => u + pg.reduce((v, ring, k) => v + (k ? -1 : 1) * Math.abs(ring.reduce((a, q, i) => a + q[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * q[1], 0) / 2), 0), 0), 0);
  };
  const one = hidden(), wide = hidden(1.5);
  check('a drawing whose lines are drawn half as wide again afterwards: its cuts grown for them', wide > one * 1.001, `${one.toFixed(3)} hidden as drawn, ${wide.toFixed(3)} half as wide again`);
}

// ---------- a dimension's ends at a wall ----------
// (a dimension on the ground run aslant to the foot of a wall that faces the eye, and one to the foot of the wall
// that faces away; cut as the floors page cuts its notes, floorNoteCuts. The line seen is cut where it runs into the
// wall in one piece of the paper: its five tracks' strips laid edge to edge, the union left them apart, and the line's
// ink showed through each seam as a hairline. A tick at a seen end whole, though half of it runs into the wall: cut,
// it was left a half. A tick at the hidden end cut.)
{
  const cam = camOf(210, 30), box: Stand = { blocks: [{ rings: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]], z0: 0, z1: 6 }], key: 5 * cam.d.x + 5 * cam.d.y, pen: 0.03, tag: 'tier0' };
  const o = standingOrder([box], viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE)), hw = 0.05;
  const end = (from: XY, at: XY, piece: number) => {
    const l = Math.hypot(at.x - from.x, at.y - from.y), px = (at.y - from.y) / l * 0.6, py = -(at.x - from.x) / l * 0.6;
    return [{ a: from, za: 0, b: at, zb: 0, hw, piece, group: piece, of: 'dim' as const }, { a: { x: at.x - px, y: at.y - py }, za: 0, b: { x: at.x + px, y: at.y + py }, zb: 0, hw, piece: piece + 1, group: piece, of: 'tick' as const }];
  };
  const lines = [...end({ x: 15, y: 8 }, { x: 10, y: 5 }, 0), ...end({ x: -5, y: 8 }, { x: 0, y: 5 }, 2)];
  const clips = floorNoteCuts(lines, o, { d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE, k: 1, ox: 0, oy: 0 });
  const rings = (c?: string) => (c ?? '').split('M').length - 1, tk = lines[1], half = [tk.a, tk.b].filter((p) => o.hides(p, 0)).length;
  check("a dimension seen to a wall's foot: its line cut where it runs into the wall, in one piece", rings(clips.get(0)) === 2, `${rings(clips.get(0)) - 1} pieces cut: ${clips.get(0)}`);
  check("a tick at a seen end at a wall's foot: whole, though half of it runs into the wall", half === 1 && !clips.has(1), `${half} of its ends in the wall, ${clips.has(1) ? 'cut' : 'whole'}`);
  check('a tick at an end hidden behind the wall: cut', clips.has(3));
  // (the envelope a tier is built within, a faint line drawn under what the page writes: where it crosses a dimension
  // nearer the eye it cuts none of it, as another line there would)
  const dim = { a: { x: 15, y: -10 }, za: 0, b: { x: 35, y: -10 }, zb: 0, hw, piece: 0, group: 0, of: 'dim' as const };
  const over = (of: 'envelope' | 'witness') => ({ a: { x: 25, y: -40 }, za: 3, b: { x: 25, y: 20 }, zb: 3, hw, piece: 1, group: 1, of });
  const cutBy = (of: 'envelope' | 'witness') => floorNoteCuts([dim, over(of)], o, { d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE, k: 1, ox: 0, oy: 0 }).has(0);
  check('a line crossing a dimension nearer the eye: cuts it', cutBy('witness'));
  check("an envelope's faint line crossing a dimension nearer the eye: cuts none of it", !cutBy('envelope'));
}

// A cut that cannot be made (the clipping refuses what it is given) is counted, where it is asked: a thing's clip,
// a line's; and the thing is left whole. A drawing reports the count's rise (stats.clipFailures), a check fails on any.
{
  const f0 = failedCuts(), svg = '<path d="M0,0L1,1"/>', bad: Region = [[[[NaN, 0], [1, 1], [0, 1], [NaN, 0]]]];
  const out = wrapCut(svg, bad, { x0: -1, y0: -1, x1: 2, y1: 2 }, 'axo-cut-test-0');
  check("a thing's clip that cannot be made: the thing whole, and counted", out === svg && failedCuts() - f0 === 1, `${failedCuts() - f0} counted`);
  const f1 = failedCuts(), ln = (x: number) => ({ a: { x, y: 0 }, za: 0, b: { x, y: 1 }, zb: 0, hw: NaN, piece: 0 });
  pieceCuts(() => true, [ln(0), ln(1)], (p, z) => [p.x, -p.y - z], 0.1);
  check("a line's cut that cannot be made: counted", failedCuts() > f1, `${failedCuts() - f1} counted`);
}

console.log(`${((Date.now() - t00) / 1000).toFixed(1)} s in all`);
if (failures.length) {
  console.error(`${failures.length} occlusion check(s) failed:\n  ${failures.slice(0, 40).join('\n  ')}`);
  process.exit(1);
}
console.log('what stands in front is painted in front: every check passed');
