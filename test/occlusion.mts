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
 * a building wrapped round another's stepped corner painted after it, whatever order their keys would give, so the
 * other's corner line is not cut off along a seam drawn nowhere;
 * a glass's tint over all it stands in front of and nothing that stands before it, but over a picture it is painted
 * once over, and there over the more of the two. Painted by one depth a thing, as before, the user's notch is wrong,
 * as it was. And: convexPieces tiles every footprint
 * (holes, corners on a straight run, a closing duplicate, either winding, and every footprint of the three sites'
 * fixtures); wallOrder paints a building's walls truly, against a raster; the hard rules have no rings; the same
 * scene gives the same order and cuts, and what is kept from one drawing for the next in the same view changes
 * nothing in them; running the planting together changes no pixel; an oblique view of the same
 * camera orders alike; what the module finds nearest at a point, and whether it says a roof is covered, agree with the
 * true lines of sight; a cut written as a clip keeps exactly what is not hidden; a neighbour trimmed off the site
 * keeps no corner the trim made all but straight; a drawing whose lines are drawn wider afterwards has its cuts grown
 * for them; a future's glass run into buildings has its creases drawn where its cut is seen, on the true meeting, and
 * is cut nowhere else where nothing is drawn; a ring of rules gives way by one of its own rules, what it holds back
 * (a tier lifted before a hedge and two trees that hold one another) painted after it and cutting none of it; a dimension run aslant into a wall's foot is cut there in one piece, its tick at the seen end whole, at
 * the hidden end cut, and an envelope's faint line across it cuts none of it; a dimension run on a hair inside the wall
 * that faces the eye is hidden across its whole stroke, cut along the corner; a line crossed by a nearer one is cut
 * under the nearer's ink alone, along its edges; glass behind a vehicle drawn within its box is cut only where the
 * vehicle draws, and the deck check reads the vehicle before it only there; a hill drawn as its dome over an upright
 * at its oval's middle hides a point behind it only where the dome is drawn; a fence across a hill's oval stands
 * wholly before it where its top stands before the dome where its line passes the hill's middle, else wholly behind
 * it, neither cut, and a tree whose foot is on the oval stands on the hill, and one behind it, where a ring leaves no
 * other way, is cut within the dome; a fence that runs into a hill's dome before the foot of a tree on the hill is
 * painted before the hill, the tree after it, none cut; a cut that cannot be made is counted, the thing left whole. And what stands in a unit of a
 * floor that is looked into (unitSolids: its walls' faces and its furniture), in the made-up library's types from
 * eight sides: no point painted wrong.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { XY } from '../src/lib/geo.js';
import { standingOrder, convexPieces, wallOrder, batchRuns, clipOf, wrapCut, pieceCuts, clipFailures as failedCuts, refusedShapes, viewOfCamera, viewOfAffine, rayHeight, forgetKept, keyOf, type Stand, type View, type BB, type Region, type Ordered, type Block } from '../src/render/occlusion.js';
import { TURN_DEG, ELEV_DEG, trimSlivers } from '../src/render/axonometric.js';
import { sceneFaults, sceneRays, truthAt, inRings, checkDrawing, type OracleThing } from './overlap/oracle.js';
import { hardScenes, crownScenes, breakScenes, fuzzScene, seeded, orthogonal31, type Scene, type SceneThing } from './overlap/scenes.js';
import * as polyclip from 'polyclip-ts';
import { sceneRecord } from './overlap/sceneRecord.js';
import { seamsOf } from './overlap/seams.js';
import { unpack, drawCall, type FixtureCall } from './overlap/fixture.js';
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
let runs = 0, clipFailures = 0, refused = 0, ringsForced = 0, tangledPairs = 0;
const AZ = [0, 45, 90, 135, 180, 225, 270, 315], EL = [20, 30, 45];
const solve = (sc: Scene, cam: Cam, res: number, label: string) => {
  const { stands, things } = laid(sc, cam), trace = { rules: [] as [number, number, boolean][] };
  const o = standingOrder(stands, viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), { trace });
  runs++; clipFailures += o.stats.clipFailures; refused += o.stats.refused; tangledPairs += o.stats.tangled;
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
// (no sliver, and the user's notch: where the line of sight across the ground through a trunk meets the solid its crown
// runs into (at the crown's own heights) only before the trunk, no point of the crown painted over the solid anywhere the solid is seen (no sliver
// of it over a face the card's plane runs through); and in the user's notch, where the near wing hides the trunk's
// foot, the foot hidden, and where the crown's top stands clear of the roof's line, the top seen. The counts are the
// scenes' own, from the true lines of sight, and held: the foot hidden from NOTCH_FOOT sides, the top seen from NOTCH_TOP)
const NOTCH_FOOT = 16, NOTCH_TOP = 22;
{
  const t0 = Date.now(), tol = 0.08;
  const crosses = (p: XY, u: XY, rg: XY[]) => rg.some((a, i) => {
    const b = rg[(i + 1) % rg.length], fx = b.x - a.x, fy = b.y - a.y, den = u.x * fy - u.y * fx;
    if (Math.abs(den) < 1e-12) return false;
    const t = ((a.x - p.x) * fy - (a.y - p.y) * fx) / den, s = ((a.x - p.x) * u.y - (a.y - p.y) * u.x) / den;
    return t > 0 && s >= 0 && s <= 1;
  });
  const inXY = (p: XY, rings: XY[][]) => inRings(p.x, p.y, rings.map((rg) => rg.map((q) => [q.x, q.y] as [number, number])));
  const dSeg = (p: XY, a: XY, b: XY) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-12, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(a.x + u * dx - p.x, a.y + u * dy - p.y); };
  let views = 0, onlyBefore = 0, footHidden = 0, topSeen = 0;
  const notch = hardScenes()[0], scenes = [...crownScenes(), notch];
  for (const sc of scenes) for (const az of AZ) for (const el of EL) {
    const cam = camOf(az, el), label = `${sc.name} from ${az}° at ${el}°`, { stands } = laid(sc, cam), things = laid(sc, cam).things;
    const o = standingOrder(stands, viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE));
    views++;
    const { P, ray0, zOf, boxes } = sceneRays(things, cam), truth = truthAt(things, cam), pos = new Array<number>(things.length).fill(-1);
    o.order.forEach((i, k) => { pos[i] = k; });
    // (what is painted last at a point of the paper, and whether that holds all round it, a pen's width off)
    const painted = (X: number, Y: number) => { const q = ray0(X, Y); let p = -1; for (let i = 0; i < things.length; i++) if (zOf(i, X, Y, q) != null && !o.hide[i]?.some((pg) => inRings(X, Y, pg)) && (p < 0 || pos[i] > pos[p])) p = i; return p; };
    const steady = (X: number, Y: number, f: (X: number, Y: number) => number) => { const v0 = f(X, Y); for (let k = 0; k < 8; k++) if (f(X + tol * Math.cos((k * Math.PI) / 4), Y + tol * Math.sin((k * Math.PI) / 4)) !== v0) return false; return true; };
    things.forEach((th, ci) => {
      const c = th.card;
      if (!c?.reach) return;
      things.forEach((sd, si) => {
        if (!sd.blocks || sd.blocks.every((b) => b.glass)) return;
        // (the crown runs into the solid: a block within its reach of the trunk reaches the crown's heights, from its
        // underside, the trunk's height, to its top; a crown wholly above a roof runs into nothing, and is seen over it)
        const ht = c.top / cam.cosE, under = ht - 2 * c.reach!;
        if (!sd.blocks.some((b) => b.z1 > under && b.z0 < ht && b.rings.some((rg) => rg.some((q, k) => dSeg(c.p, q, rg[(k + 1) % rg.length]) < c.reach!)))) return;
        const back = { x: -cam.d.x, y: -cam.d.y };
        if (sd.blocks.some((b) => inXY(c.p, b.rings)) || !sd.blocks.some((b) => b.rings.some((rg) => crosses(c.p, back, rg))) || sd.blocks.some((b) => b.rings.some((rg) => crosses(c.p, cam.d, rg)))) return;
        onlyBefore++;
        let sliver = 0;
        const b = boxes[ci];
        for (let Y = b.y0 + 0.025; Y < b.y1; Y += 0.05) for (let X = b.x0 + 0.025; X < b.x1; X += 0.05) {
          if (zOf(si, X, Y, ray0(X, Y)) == null || painted(X, Y) !== ci) continue;
          if (steady(X, Y, (x, y) => (zOf(si, x, y, ray0(x, y)) == null ? -2 : painted(x, y)))) sliver++;
        }
        check(`${label}: ${th.tag ?? ci}, the solid only before its trunk: no point of its crown over ${sd.tag ?? si}`, sliver === 0, `${sliver} points of 0.05`);
      });
    });
    if (sc === notch) {
      const ci = things.findIndex((t) => t.tag === 'notch tree'), c = things[ci].card!, [X, Yf] = P(c.p, 0), foot: [number, number] = [X, Yf - 0.1], tip: [number, number] = [X, Yf - c.top + 0.15];
      const truthI = (x: number, y: number) => truth(x, y).i;
      if (truthI(...foot) !== ci && steady(...foot, truthI)) { footHidden++; check(`${label}: the notch tree's foot, hidden by the near wing, hidden`, painted(...foot) !== ci); }
      if (truthI(...tip) === ci && steady(...tip, truthI)) { topSeen++; check(`${label}: the notch tree's top, clear of the roof's line, seen`, painted(...tip) === ci, `${things[painted(...tip)]?.tag} painted there`); }
    }
  }
  check('the user\'s notch: its tree\'s foot hidden from as many sides as it is, its top seen from as many as it is', footHidden === NOTCH_FOOT && topSeen === NOTCH_TOP, `${footHidden} and ${topSeen}, held at ${NOTCH_FOOT} and ${NOTCH_TOP}`);
  check('crowns that run into solids: a trunk with the solid only before it, from some side', onlyBefore >= 10, `${onlyBefore}`);
  console.log(`no sliver: the solid only before a trunk ${onlyBefore} times in ${views} views, no point of the crown over it; the user's notch, its tree's foot hidden from ${footHidden} sides, its top seen from ${topSeen}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// ---------- the scenes that broke an order of pictures against whole solids ----------
// (scenes.ts, breakScenes: each from the views it broke from, checked as every made-up scene is (solve: nothing painted
// wrong, a tangled picture on its trunk's side), every picture cut only along a line drawn (seams.ts), and each its
// own gate:
//   S1  the farther tree, its trunk before the bar, not cut by it; the nearer cut only on the bar's drawn edges; where
//       the farther shows through the nearer's cut, two pictures across one solid, listed, never wrong;
//   S2, S3  no point of the tree's crown or trunk painted wrong against what stands, the crown touching nothing (S2) or
//       only a roof below it (S3);
//   S4  the crown hidden whole over the L by its footprint's side (its front arm before the trunk), the lesser error of
//       the two ways to take it whole: wrong where the crown stands before the side arm, against where the arm stands
//       before the crown, summed over its views;
//   S5  a person within its half width of an oblique wall: tangled, drawn on its foot's side)
{
  const t0 = Date.now(), tol = 0.08, acrossSeen: string[] = [];
  let hiddenWrong = 0, shownWrong = 0;
  for (const sc of breakScenes()) for (const [az, el] of sc.views) {
    const cam = camOf(az, el), label = `${sc.name} from ${az}° at ${el}°`, { o, rep, things } = solve(sc, cam, 110, label);
    const read = seamsOf(sceneRecord(sc, cam).rec);
    check(`${label}: every picture cut only along a line drawn`, read.seams.length === 0, JSON.stringify(read.seams.map((sm) => [sm.thing, sm.cls, sm.lengthMm, sm.at])));
    const tagOf = (t: string) => things.findIndex((th) => th.tag === t);
    const truth = truthAt(things, cam), { P, ray0, zOf, glassy } = sceneRays(things, cam);
    const painted = (X: number, Y: number) => { const q = ray0(X, Y); let p = -1; for (const i of o.order) if (!glassy[i] && zOf(i, X, Y, q) != null && !o.hide[i]?.some((pg) => inRings(X, Y, pg))) p = i; return p; };
    const settled = (X: number, Y: number, t: number, p: number) => Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).every((a) => truth(X + tol * Math.cos(a), Y + tol * Math.sin(a)).i === t && painted(X + tol * Math.cos(a), Y + tol * Math.sin(a)) === p);
    // (a tree's crown (its oval) and trunk points painted wrong against a solid, where it is settled)
    const treeWrong = (i: number) => {
      const c = things[i].card!, R = c.half, stem = c.top / cam.cosE - 2 * R, [X0, Y0] = P(c.p, 0), Yc = P(c.p, stem + R)[1], st = R / 25;
      let n = 0;
      const tally = (X: number, Y: number) => { const t = truth(X, Y).i, p = painted(X, Y); if (t === p || (t !== i && p !== i)) return; const other = t === i ? p : t; if (other < 0 || !things[other].blocks) return; if (settled(X, Y, t, p)) n++; };
      for (let Y = Yc - R * cam.cosE; Y <= Yc + R * cam.cosE; Y += st) for (let X = X0 - R; X <= X0 + R; X += st) { const dx = (X - X0) / R, dy = (Y - Yc) / (R * cam.cosE); if (dx * dx + dy * dy <= 1) tally(X, Y); }
      for (let Y = Y0 - 0.02; Y > Yc + R * cam.cosE; Y -= st) tally(X0, Y);
      return n;
    };
    if (sc.name.startsWith('S1')) {
      const bar = tagOf('thin bar'), t1 = tagOf('T1 nearer, trunk behind the bar'), t2 = tagOf('T2 farther, trunk before the bar');
      check(`${label}: the farther tree, its trunk before the bar, not cut by it`, !o.hide[t2] && !o.front[t2].includes(bar), `${o.front[t2].map((j) => things[j].tag).join(', ')}`);
      check(`${label}: the nearer tree cut by the bar`, !!o.hide[t1] && o.front[t1].includes(bar));
      check(`${label}: two pictures across one solid, listed`, rep.across > 0, `${rep.across} points`);
      acrossSeen.push(`${az}°/${el}° ${[...rep.acrossPairs].map(([k, v]) => `${k} ${v}`).join('; ')}`);
    }
    if (sc.name.startsWith('S2') || sc.name.startsWith('S3')) { const n = treeWrong(things.findIndex((th) => th.card)); check(`${label}: no point of the tree painted wrong`, n === 0, `${n} points`); }
    if (sc.name.startsWith('S4')) {
      const L = 0, tr = 1, c = things[tr].card!, R = c.half, stem = c.top / cam.cosE - 2 * R, [X0] = P(c.p, 0), Yc = P(c.p, stem + R)[1], st = R / 30;
      let solidFront = 0, crownFront = 0, shown = 0;
      for (let Y = Yc - R * cam.cosE; Y <= Yc + R * cam.cosE; Y += st) for (let X = X0 - R; X <= X0 + R; X += st) {
        const dx = (X - X0) / R, dy = (Y - Yc) / (R * cam.cosE);
        if (dx * dx + dy * dy > 1) continue;
        const q = ray0(X, Y), zs = zOf(L, X, Y, q), zc = zOf(tr, X, Y, q);
        if (zs == null || zc == null) continue;
        if (zs > zc) solidFront++; else crownFront++;
        if (!o.hide[tr]?.some((pg) => inRings(X, Y, pg)) && o.order.indexOf(tr) > o.order.indexOf(L) && settled(X, Y, truth(X, Y).i, painted(X, Y))) shown++;
      }
      check(`${label}: the crown hidden whole over the L, its front arm before the trunk`, shown === 0, `${shown} points of it over the L`);
      hiddenWrong += crownFront; shownWrong += solidFront;
    }
    if (sc.name.startsWith('S5')) check(`${label}: the person at the wall tangled with it`, rep.tangled.some((tg) => tg.includes('person at the wall')), rep.tangled.join(', '));
  }
  check('S4: the crown hidden whole the lesser error', hiddenWrong < shownWrong, `hidden whole wrong at ${hiddenWrong} points, shown whole would be at ${shownWrong}`);
  console.log(`the scenes that broke an order: ${breakScenes().length} scenes, every picture cut only along a line drawn; S1, two pictures across one solid (listed): ${acrossSeen.join(' | ')}; S4, the crown hidden whole wrong at ${hiddenWrong} points where shown whole it would be at ${shownWrong}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
// (round the trunk, each face its own side: where the line of sight across the ground through a trunk meets the solid
// its crown runs into both before and behind the trunk, each face the card's plane crosses where the picture paints is
// taken before the trunk or behind it by itself, and the oracle (sceneFaults) holds every point of the crown to the
// face met there. The scenes that broke an order from every side: from 225°, S1's thin bar stands before the nearer
// tree's trunk by the wall whose inner side its foot is on, though the line through the trunk meets the bar behind it
// too; held, the points where a crown is on its trunk's side round it)
{
  const t0 = Date.now();
  let views = 0;
  for (const sc of breakScenes()) for (const az of AZ) for (const el of EL) {
    if (sc.views.some(([a, e]) => a === az && e === el)) continue;
    solve(sc, camOf(az, el), 110, `${sc.name} from ${az}° at ${el}°, round the trunk`);
    views++;
  }
  console.log(`round the trunk: the scenes that broke an order from ${views} more views, each crown on its face's side; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// ---------- the same solids with a corner on every straight run (metamorphic) ----------
// (every hard and crown scene from 24 views, and again with a point added in the middle of every edge of every
// footprint: the same solids, so the same drawing. Each picture before and after the same things, and cut the same
// (the area between the two cuts nil); nothing painted wrong in either; no picture cut where nothing is drawn in either)
{
  const t0 = Date.now(), PICTURE = new Set(['tree', 'person', 'bike', 'shrub', 'tuft']);
  const midded = (sc: Scene): Scene => ({ name: `${sc.name}, a corner mid-edge`, things: sc.things.map((t) => (t.blocks ? { ...t, blocks: t.blocks.map((b) => ({ ...b, rings: b.rings.map((rg) => rg.flatMap((p, i) => { const q = rg[(i + 1) % rg.length]; return [p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }]; })) })) } : t)) });
  const areaOf = (rg: Region) => rg.reduce((t, pg) => t + pg.reduce((u, ring, k) => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return u + (k ? -1 : 1) * Math.abs(a / 2); }, 0), 0);
  const xorArea = (a: Region | null, b: Region | null) => { if (!a?.length && !b?.length) return 0; if (!a?.length) return areaOf(b!); if (!b?.length) return areaOf(a); return areaOf(polyclip.xor(a as never, b as never) as unknown as Region); };
  let views = 0, changed = 0, wrongMid = 0, seamsBefore = 0, seamsAfter = 0;
  for (const sc of [...hardScenes(), ...crownScenes()]) {
    const sm = midded(sc);
    for (const az of AZ) for (const el of EL) {
      const cam = camOf(az, el), label = `${sc.name} from ${az}° at ${el}°, a corner mid-edge`;
      const a = laid(sc, cam), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), oa = standingOrder(a.stands, v);
      const { o: ob, rep } = solve(sm, cam, 110, label);
      views++; wrongMid += rep.wrong;
      const pa = new Array<number>(oa.order.length), pb = new Array<number>(ob.order.length);
      oa.order.forEach((i, k) => { pa[i] = k; }); ob.order.forEach((i, k) => { pb[i] = k; });
      let differs = false;
      sc.things.forEach((t, i) => {
        if (!t.card) return;
        const swapped = sc.things.map((_, j) => j).filter((j) => j !== i && (pa[i] < pa[j]) !== (pb[i] < pb[j]) && oa.boxes[j] && oa.boxes[i] && oa.boxes[j]!.x0 <= oa.boxes[i]!.x1 && oa.boxes[i]!.x0 <= oa.boxes[j]!.x1 && oa.boxes[j]!.y0 <= oa.boxes[i]!.y1 && oa.boxes[i]!.y0 <= oa.boxes[j]!.y1);
        const dA = xorArea(oa.hide[i], ob.hide[i]);
        if (swapped.length || dA > 1e-6) differs = true;
        check(`${label}: ${t.tag} painted before and after the same things`, !swapped.length, swapped.map((j) => sc.things[j].tag).join(', '));
        check(`${label}: ${t.tag} cut the same`, dA <= 1e-6, `${dA.toFixed(6)} m² between the two cuts`);
      });
      if (differs) changed++;
      for (const [s, which] of [[sc, 'as given'], [sm, 'a corner mid-edge']] as const) {
        const pics = seamsOf(sceneRecord(s, cam).rec).seams.filter((x) => PICTURE.has(x.kind));
        if (s === sc) seamsBefore += pics.length; else seamsAfter += pics.length;
        check(`${sc.name} from ${az}° at ${el}°, ${which}: no picture cut where nothing is drawn`, !pics.length, JSON.stringify(pics.map((x) => [x.thing, x.cls, x.lengthMm])));
      }
    }
  }
  console.log(`a corner mid-edge on every footprint: ${views} views of ${hardScenes().length + crownScenes().length} scenes, ${changed} with a picture ordered or cut otherwise, ${wrongMid} points painted wrong, pictures cut where nothing is drawn ${seamsBefore} and ${seamsAfter}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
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
// (two buildings that share a party wall, the taller behind: Lidcombe's #58, 25.35 m, and #87, 21.75 m, as the
// recaptured fixture makes them up, 15.9 m of wall shared, gap nil, and their next walls 0.4° apart from the wall's
// end, from the massing camera that drew them. Each piece of one is ordered against each of the other's exactly;
// #87, painted after #58, is cut where #58 stands nearer, less its own pieces that stand nearer still, that less grown
// by its own line, so its roof's far edge, a hair before #58's wall, is drawn whole. Its party wall's face, hidden
// behind #58, lies under that line's outer half there. Checked as the deck check checks a drawing (checkDrawing, the
// gate's rim): nothing painted over what stands before it, the line's half width let off on both sides of a cut; and
// the check still sees a cut held back by more than its line covers, or none made)
{
  const pts = (a: number[][]) => a.map(([x, y]) => ({ x, y }));
  const b58 = pts([[90.327, -81.765], [84.402, -80.596], [73.124, -134.776], [84.781, -137.381], [84.457, -139.251], [86.5, -139.652], [97.629, -141.834], [101.965, -120.494], [96.603, -119.436], [97.084, -116.987], [104.313, -118.412], [104.608, -116.932], [115.544, -119.091], [121.46, -89.235], [104.239, -85.817], [104.627, -83.847], [90.475, -81.042]]);
  const b87 = pts([[84.753, -162.929], [89.328, -164.054], [94.191, -141.233], [84.457, -139.251], [84.781, -137.381], [73.124, -134.776], [72.606, -136.713], [50.837, -132.116], [45.06, -154.057], [69.02, -158.922], [68.918, -159.567], [70.397, -159.901], [70.499, -159.434], [81.656, -162.017], [81.129, -164.855], [83.523, -163.185]]);
  const sc: Scene = { name: 'a party wall, the taller behind', things: [{ tag: '#58', kind: 'building', blocks: [{ rings: [b58], z0: 0, z1: 25.35 }] }, { tag: '#87', kind: 'building', blocks: [{ rings: [b87], z0: 0, z1: 21.75 }] }] };
  // (Lidcombe's massing camera, its page 03: looking along d, 35° down)
  const e = (35 * Math.PI) / 180, cam = { d: { x: -0.46324079020666065, y: 0.8862324583813822 }, r: { x: 0.8862324583813822, y: 0.46324079020666065 }, sinE: Math.sin(e), cosE: Math.cos(e) };
  const k = 1.8468, pen = 0.08 / k, rim = 0.21, wrongOf = (rep: ReturnType<typeof checkDrawing>) => rep.pairs.filter((p) => p.class === 'standing').reduce((t, p) => t + p.areaMm2, 0);
  const asOrdered = sceneRecord(sc, cam, { k, pen }), rep = checkDrawing(asOrdered.rec, null, { step: 0.25, crown: 'card', rim });
  check('a party wall, the taller behind: both pieces ordered, #87 after #58 and cut by it', asOrdered.tags.join(',') === '#58,#87' && !!asOrdered.hidden[1], asOrdered.tags.join(','));
  check('a party wall, the taller behind: nothing painted over what stands in front of it', !rep.pairs.length, rep.pairs.map((p) => `${p.front} | ${p.over} ${p.areaMm2} mm² at (${p.at.join(', ')})`).join('; '));
  // (#87's cut held back by 0.6 mm where its pieces stand nearer, its line 0.16 mm wide: its fill shows past the line)
  const wide = standingOrder(sc.things.map((t) => ({ blocks: t.blocks, key: (t.blocks![0].rings[0][0].x * cam.d.x + t.blocks![0].rings[0][0].y * cam.d.y), pen: 0.6 / k, tag: t.tag })), viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE));
  const heldBack = sceneRecord(sc, cam, { k, pen, cutOf: (tag, _h, box) => (tag === '#87' && wide.hide[1] && box ? clipOf(wide.hide[1], box)?.d ?? null : null) });
  const uncut = sceneRecord(sc, cam, { k, pen, cutOf: () => null });
  const aHeld = wrongOf(checkDrawing(heldBack.rec, null, { step: 0.25, crown: 'card', rim })), aUncut = wrongOf(checkDrawing(uncut.rec, null, { step: 0.25, crown: 'card', rim }));
  check('a party wall, the taller behind: #87\'s cut held back 0.6 mm, its fill past its line, seen', aHeld >= 0.25, `${aHeld.toFixed(2)} mm²`);
  check('a party wall, the taller behind: #87 left uncut, seen', aUncut > 2, `${aUncut.toFixed(2)} mm²`);
  console.log(`a party wall, the taller behind: as ordered ${wrongOf(rep).toFixed(2)} mm² wrong; #87's cut held back 0.6 mm, ${aHeld.toFixed(2)} mm² wrong; left uncut, ${aUncut.toFixed(2)} mm²`);
  // (the check lets off a solid's fill only under its own line, 0.08 mm each side of its edge here, not as far as the
  // gate's rim, 0.21 mm, half the firmest line the style draws: #87's cut held back by 0.16 and by 0.21 mm where its
  // own pieces stand nearer, its fill 0.08 and 0.13 mm past its line, over #58, and a hole 0.5 mm square in its cut as
  // ordered, centred on its own drawn edge where #58 stands in front, 0.25 mm² of its fill over #58, are each seen, in
  // every one of six phases of the gate's grid, two points or more on the average. Let off as far as the rim, all
  // three passed; and the cut as ordered is seen in none)
  const v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), phases = [[0, 0], [0.05, 0.11], [0.1, 0.03], [0.17, 0.19], [0.21, 0.07], [0.13, 0.23]];
  const byPhase = (rec: typeof asOrdered.rec) => phases.map(([dx, dy]) => wrongOf(checkDrawing({ ...rec, box: { ...rec.box, x: rec.box.x + dx, y: rec.box.y + dy } }, null, { step: 0.25, crown: 'card', rim })));
  const cutTo = (hide: Region) => sceneRecord(sc, cam, { k, pen, cutOf: (tag, _h, box) => (tag === '#87' && box ? clipOf(hide, box)?.d ?? null : null) }).rec;
  const heldBy = (h: number) => cutTo(standingOrder(sc.things.map((t) => ({ blocks: t.blocks, key: (t.blocks![0].rings[0][0].x * cam.d.x + t.blocks![0].rings[0][0].y * cam.d.y), pen: t.tag === '#87' ? h / k : pen, tag: t.tag })), v).hide[1] as Region);
  // (the hole: at a point of #87's own edge on the paper, within 0.03 mm of it, inside #87's faces and well inside the
  // cut as ordered, the cut there taken away 0.25 mm each side of it)
  const hide87 = asOrdered.hidden[1] as Region, P = (q: XY, z: number) => v.toPaper(q, z), top = 21.75;
  const edges87 = b87.flatMap((q, i) => { const n = b87[(i + 1) % b87.length]; return [[P(q, 0), P(n, 0)], [P(q, top), P(n, top)], [P(q, 0), P(q, top)]]; });
  const faces87 = [b87.map((q) => P(q, top)), ...b87.map((q, i) => { const n = b87[(i + 1) % b87.length]; return [P(q, 0), P(n, 0), P(n, top), P(q, top)]; })];
  const dPaper = (x: number, y: number) => Math.min(...edges87.map(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1e-12))); return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy); })) * k;
  const inHide = (x: number, y: number) => inRings(x, y, hide87.flat() as [number, number][][]);
  const in87 = (x: number, y: number) => faces87.some((fc) => inRings(x, y, [fc as [number, number][]]));
  const hb = hide87.flat(2).reduce((t, [x, y]) => ({ x0: Math.min(t.x0, x), y0: Math.min(t.y0, y), x1: Math.max(t.x1, x), y1: Math.max(t.y1, y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  let atEdge: [number, number] | null = null;
  for (let y = hb.y0; y <= hb.y1 && !atEdge; y += 0.2 / k) for (let x = hb.x0; x <= hb.x1; x += 0.2 / k) {
    if (inHide(x, y) && in87(x, y) && dPaper(x, y) < 0.03 && inHide(x, y - 0.5 / k) && inHide(x + 0.5 / k, y) && inHide(x - 0.5 / k, y)) { atEdge = [x, y]; break; }
  }
  const hh = 0.25 / k, hole: Region = atEdge ? [[[[atEdge[0] - hh, atEdge[1] - hh], [atEdge[0] + hh, atEdge[1] - hh], [atEdge[0] + hh, atEdge[1] + hh], [atEdge[0] - hh, atEdge[1] + hh], [atEdge[0] - hh, atEdge[1] - hh]]]] : [];
  const seenAll = (a: number[]) => a.every((x) => x > 0) && a.reduce((t, x) => t + x, 0) / a.length >= 1.5 * 0.25 * 0.25;
  const asOrd6 = byPhase(asOrdered.rec), h16 = byPhase(heldBy(0.16)), h21 = byPhase(heldBy(0.21)), holed = atEdge ? byPhase(cutTo(polyclip.difference(hide87 as never, hole as never) as unknown as Region)) : [];
  const fmt6 = (a: number[]) => a.map((x) => x.toFixed(2)).join(' / ');
  check('a party wall, the taller behind: as ordered, nothing wrong in any of six phases of the gate\'s grid', asOrd6.every((x) => x === 0), fmt6(asOrd6));
  check('a party wall, the taller behind: #87\'s cut held back 0.16 mm, its fill 0.08 mm past its own line, seen in every phase', seenAll(h16), `${fmt6(h16)} mm²`);
  check('a party wall, the taller behind: #87\'s cut held back 0.21 mm, as far as the rim, its fill 0.13 mm past its own line, seen in every phase', seenAll(h21), `${fmt6(h21)} mm²`);
  check('a party wall, the taller behind: a hole 0.5 mm square in #87\'s cut at its own drawn edge, seen in every phase', !!atEdge && seenAll(holed), atEdge ? `${fmt6(holed)} mm²` : 'no point of the edge found');
  console.log(`a party wall, the taller behind, at six phases of the gate's grid: as ordered ${fmt6(asOrd6)} mm²; held back 0.16 mm ${fmt6(h16)}; 0.21 mm ${fmt6(h21)}; a 0.5 mm hole at the edge ${fmt6(holed)}`);
}
// (a stretch of line as the order reads it, its stroke's outline: an octagon's hull round each end; areas of regions)
const grownSeg = (a: [number, number], b: [number, number], w: number): [number, number][] => { const k = w * 0.9239, j = w * 0.3827, offs = [[k, j], [j, k], [-j, k], [-k, j], [-k, -j], [-j, -k], [j, -k], [k, -j]]; const pts = [a, b].flatMap(([x, y]) => offs.map(([ox, oy]) => [x + ox, y + oy] as [number, number])).sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); const lo: [number, number][] = [], hi: [number, number][] = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (const p of [...pts].reverse()) { while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); } const h = [...lo.slice(0, -1), ...hi.slice(0, -1)]; return [...h, h[0]]; };
const areaOfR = (rg: Region | null) => (rg ?? []).reduce((t, pg) => t + pg.reduce((u, ring, k) => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return u + (k ? -1 : 1) * Math.abs(a / 2); }, 0), 0);
const perimeterOf = (rg: Region | null) => (rg ?? []).reduce((t, pg) => t + pg.reduce((u, ring) => u + ring.reduce((w, p, i) => w + Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), 0), 0), 0);
const xorAreaOf = (a: Region | null, b: Region | null) => { if (!a?.length && !b?.length) return 0; if (!a?.length) return areaOfR(b); if (!b?.length) return areaOfR(a); return areaOfR(polyclip.xor(a as never, b as never) as unknown as Region); };
// (solids not drawn as their slabs (Flamingo's fences, as rails and posts; a hedge's band) cut none of each other: a
// fence's panel between its rails is drawn nowhere, so a cut along it is a line drawn nowhere. At a corner of two runs
// the near run's panel took the far run's rails off short of the corner post (Lidcombe's Flamingo, slides 03 to 12).
// Two runs at a corner, from 24 views: neither cut. Two runs 3 m apart, side by side: painted whole in the order they
// stand, no point wrong. A fence behind a building is painted first, a fence before one after it, neither cut. Glass
// behind a fence is painted first, glass before one after it, neither cut; and as painted, read with the fence by its
// rails and posts (sceneFaults, a thing's `lines`), no point wrong and no tint wrong; the glass painted after the fence,
// uncut, its tint over the rails, seen. A hedge a fence runs across holds it both ways, as glass does: the fence
// first, the hedge after it, cut only along the fence's rails and posts where the fence stands nearer; read so, no
// point wrong. Painted whole, the fence then the hedge, neither cut (as they were), the band lay over the rails where
// the fence stands in front, seen.
// A fence that runs through glass (a lot's line under a neighbour's future, Lidcombe's Flamingo) holds it both ways:
// the glass after it, cut where the fence stands nearer, as glass is, and only along the fence's rails and posts, so
// it is seen through the panel. Left whole, its tint and its line lay over the rails there (1.25 mm² in four
// drawings); cut by the slab, its line was lost between the rails, where only the ground shows. Its cut by the slab
// alone is exact against the slab; its cut is that, within the fence's lines, and nothing outside them)
{
  const run = (a: XY, b: XY, w = 0.1, h = 1.15): Stand['blocks'] => { const l = Math.hypot(b.x - a.x, b.y - a.y), u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, nn = { x: -u.y * w / 2, y: u.x * w / 2 }, a1 = { x: a.x - u.x * w / 2, y: a.y - u.y * w / 2 }, b1 = { x: b.x + u.x * w / 2, y: b.y + u.y * w / 2 }; return [{ rings: [[{ x: a1.x + nn.x, y: a1.y + nn.y }, { x: b1.x + nn.x, y: b1.y + nn.y }, { x: b1.x - nn.x, y: b1.y - nn.y }, { x: a1.x - nn.x, y: a1.y - nn.y }]], z0: 0, z1: h }]; };
  const mid = (bl: Stand['blocks']) => { const r = bl![0].rings[0]; return { x: r.reduce((t, q) => t + q.x, 0) / r.length, y: r.reduce((t, q) => t + q.y, 0) / r.length }; };
  const fenceOf = (tag: string, bl: Stand['blocks'], cam: Cam): Stand => ({ blocks: bl, key: mid(bl).x * cam.d.x + mid(bl).y * cam.d.y, pen: 0.02, rank: 0, slabDrawn: false, tag });
  let views = 0, cutAtCorner = 0, wrongApart = 0, buildingCuts = 0, fenceCuts = 0, glassBehind = 0, glassBefore = 0, wrongThrough = 0, glassAfter = 0, offLines = 0, cutThrough = 0, offMax = 0;
  let wrongBehind = 0, seenGlassAfter = 0, acrossOrdered = 0, acrossCut = 0, acrossOff = 0, acrossOffMax = 0, wrongAcross = 0, seenAcrossWhole = 0;
  // (a fence's lines on the paper, as axonometric.ts draws them: its top rail and its middle one, a post every 2.4 m or so)
  const railsOf = (a: XY, b: XY, v: View, hw = 0.03) => { const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2.4)), at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); return { paths: [[v.toPaper(a, 1.1), v.toPaper(b, 1.1)], [v.toPaper(a, 0.55), v.toPaper(b, 0.55)], ...Array.from({ length: n + 1 }, (_, k) => [v.toPaper(at(k / n), 0), v.toPaper(at(k / n), 1.1)])], hw } as { paths: [number, number][][]; hw: number }; };
  const regionOfLines = (L: { paths: [number, number][][]; hw: number }): Region => { const caps = L.paths.flatMap((pl) => pl.slice(1).map((q, k): Region[number] => [[...grownSeg(pl[k], q, L.hw)]])); return polyclip.union(caps[0] as never, ...(caps.slice(1) as never[])) as unknown as Region; };
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
    views++;
    const corner = standingOrder([fenceOf('a', run({ x: 0, y: 0 }, { x: 10, y: 0 }), cam), fenceOf('b', run({ x: 0, y: 0 }, { x: 0, y: 10 }), cam)], v);
    if (corner.hide.some((h) => h)) cutAtCorner++;
    // (a hedge a fence runs across: the fence first, uncut, the hedge after it, cut within the fence's lines alone)
    const fA = { x: 0, y: 0 }, fB = { x: 10, y: 0 }, fBl = run(fA, fB), fL = railsOf(fA, fB, v), hBl = run({ x: 5, y: -4 }, { x: 5, y: 4 }, 0.6, 1.2);
    const across = standingOrder([{ ...fenceOf('fence', fBl, cam), lines: fL }, fenceOf('hedge', hBl, cam)], v);
    if (across.order.join() === '0,1' && !across.hide[0]) acrossOrdered++;
    if (across.hide[1]) {
      acrossCut++;
      const off = areaOfR(polyclip.difference(across.hide[1] as never, regionOfLines(fL) as never) as unknown as Region);
      acrossOffMax = Math.max(acrossOffMax, off);
      if (off > 1e-4 * (perimeterOf(regionOfLines(fL)) + perimeterOf(across.hide[1]))) acrossOff++;
    }
    const aThings: OracleThing[] = [{ blocks: fBl, lines: fL, tag: 'fence' }, { blocks: hBl, tag: 'hedge' }], aStep = extentOf(aThings, cam) / 200;
    wrongAcross += sceneFaults(aThings, cam, across.order, across.hide, aStep, 0.02).wrong;
    if (sceneFaults(aThings, cam, [0, 1], [null, null], aStep, 0.02).wrong > 0) seenAcrossWhole++;
    const pairBl = [run({ x: 0, y: 0 }, { x: 10, y: 0 }), run({ x: 0, y: 3 }, { x: 10, y: 3 })], apart = pairBl.map((bl, i) => fenceOf(`r${i}`, bl, cam)), o = standingOrder(apart, v);
    const things: OracleThing[] = pairBl.map((bl, i) => ({ blocks: bl, tag: `r${i}` }));
    wrongApart += sceneFaults(things, cam, o.order, o.hide, extentOf(things, cam) / 160, 0.02).wrong;
    const sq = (u: number, w: number) => ({ x: u * cam.d.x + w * cam.r.x, y: u * cam.d.y + w * cam.r.y }), bld: Stand = { blocks: [{ rings: [[sq(-4, -4), sq(4, -4), sq(4, 4), sq(-4, 4)]], z0: 0, z1: 6 }], key: 0, pen: 0.03, tag: 'building' };
    const ring = (r: number) => run({ x: -r * cam.d.x - 6 * cam.r.x, y: -r * cam.d.y - 6 * cam.r.y }, { x: -r * cam.d.x + 6 * cam.r.x, y: -r * cam.d.y + 6 * cam.r.y });
    const behind = standingOrder([bld, fenceOf('fence', ring(-5), cam)], v), before = standingOrder([bld, fenceOf('fence', ring(5), cam)], v);
    if (!behind.hide.some((h) => h) && behind.order.join() === '1,0') buildingCuts++;
    if (!before.hide.some((h) => h) && before.order.join() === '0,1') fenceCuts++;
    const glass: Stand = { blocks: [{ ...bld.blocks![0], glass: true }], key: 0, pen: 0.03, tag: 'glass' };
    const gBehind = standingOrder([glass, fenceOf('fence', ring(5), cam)], v), gBefore = standingOrder([glass, fenceOf('fence', ring(-5), cam)], v);
    if (!gBehind.hide.some((h) => h) && gBehind.order.join() === '0,1') glassBehind++;
    if (!gBefore.hide.some((h) => h) && gBefore.order.join() === '1,0') glassBefore++;
    // (and as painted: the fence read by its rails and posts, the glass's tint under them where they stand before it;
    // painted after the fence, uncut, its tint over them)
    const r5 = ring(5), r5a = r5![0].rings[0], gThings: OracleThing[] = [{ blocks: glass.blocks, tag: 'glass' }, { blocks: r5, lines: railsOf({ x: (r5a[0].x + r5a[3].x) / 2, y: (r5a[0].y + r5a[3].y) / 2 }, { x: (r5a[1].x + r5a[2].x) / 2, y: (r5a[1].y + r5a[2].y) / 2 }, v), tag: 'fence' }];
    const gStep = extentOf(gThings, cam) / 200, asPainted = sceneFaults(gThings, cam, gBehind.order, gBehind.hide, gStep, 0.02), glassOver = sceneFaults(gThings, cam, [1, 0], [null, null], gStep, 0.02);
    wrongBehind += asPainted.wrong + asPainted.tint;
    if (glassOver.tint > 0) seenGlassAfter++;
    const fa = sq(-7, 1.5), fb = sq(7, 1.5), through = run(fa, fb), posts = Array.from({ length: 8 }, (_, k) => ({ x: fa.x + ((fb.x - fa.x) * k) / 7, y: fa.y + ((fb.y - fa.y) * k) / 7 }));
    const lines = { paths: [[v.toPaper(fa, 1.1), v.toPaper(fb, 1.1)], [v.toPaper(fa, 0.55), v.toPaper(fb, 0.55)], ...posts.map((q) => [v.toPaper(q, 0), v.toPaper(q, 1.1)])], hw: 0.03 };
    const bySlab = standingOrder([glass, fenceOf('fence', through, cam)], v), byLines = standingOrder([glass, { ...fenceOf('fence', through, cam), lines }], v);
    const tThings: OracleThing[] = [{ blocks: glass.blocks, tag: 'glass' }, { blocks: through, tag: 'fence' }];
    const fThrough = sceneFaults(tThings, cam, bySlab.order, bySlab.hide, extentOf(tThings, cam) / 200, 0.02);
    wrongThrough += fThrough.wrong + fThrough.tint;
    if (byLines.order.join() === '1,0' && !byLines.hide[1]) glassAfter++;
    // (its cut: the slab's, within the lines; nothing of it outside them)
    const caps = lines.paths.map((pl): Region[number] => [[...grownSeg(pl[0], pl[1], lines.hw)]]), linesR = polyclip.union(caps[0] as never, ...(caps.slice(1) as never[])) as unknown as Region;
    const want = bySlab.hide[0] ? polyclip.intersection(bySlab.hide[0] as never, linesR as never) as unknown as Region : null;
    // (to within the order's rounding: every outline it makes has its corners at a ten-thousandth of the paper's unit,
    // so the two may part by that along the lines' outline and the slab's cut, both)
    const off = xorAreaOf(byLines.hide[0], want?.length ? want : null) + (byLines.hide[0] ? areaOfR(polyclip.difference(byLines.hide[0] as never, linesR as never) as unknown as Region) : 0);
    if (off > 1e-4 * (perimeterOf(linesR) + perimeterOf(bySlab.hide[0]))) offLines++;
    offMax = Math.max(offMax, off);
    if (byLines.hide[0]) cutThrough++;
  }
  check('two fences at a corner: neither cut by the other', cutAtCorner === 0, `cut from ${cutAtCorner} of ${views} views`);
  check('a hedge a fence runs across: the fence first, uncut, the hedge after it', acrossOrdered === views, `from ${acrossOrdered} of ${views} views`);
  check('a hedge a fence runs across: the hedge cut only along the fence\'s rails and posts', acrossOff === 0 && acrossCut > 0, `off them from ${acrossOff} views, ${acrossOffMax.toFixed(6)} at most; cut from ${acrossCut} of ${views} views`);
  check('a hedge a fence runs across, read with the fence by its lines: no point wrong', wrongAcross === 0, `${wrongAcross} points wrong`);
  check('a hedge a fence runs across: painted whole, the fence then the hedge, the band over the rails where the fence stands before it, seen', seenAcrossWhole >= views / 2, `from ${seenAcrossWhole} of ${views} views`);
  check('two fences side by side: painted whole in the order they stand', wrongApart === 0, `${wrongApart} points wrong`);
  check('a fence behind a building: painted first, nothing cut', buildingCuts === views, `from ${buildingCuts} of ${views} views`);
  check('a fence before a building: the building painted first, nothing cut', fenceCuts === views, `from ${fenceCuts} of ${views} views`);
  check('glass behind a fence: the glass painted first, nothing cut', glassBehind === views, `from ${glassBehind} of ${views} views`);
  check('glass behind a fence, as painted, read with the fence by its lines: no point wrong, no tint wrong', wrongBehind === 0, `${wrongBehind} points wrong`);
  check('glass behind a fence painted after it, uncut: its tint over the rails, seen', seenGlassAfter >= views / 2, `from ${seenGlassAfter} of ${views} views`);
  check('glass before a fence: the fence painted first, nothing cut', glassBefore === views, `from ${glassBefore} of ${views} views`);
  check('a fence through glass: the glass after it, the fence uncut', glassAfter === views, `from ${glassAfter} of ${views} views`);
  check('a fence through glass, cut by its slab: no point wrong, nor tinted wrong', wrongThrough === 0, `${wrongThrough} points wrong`);
  check('a fence through glass: the glass cut along its lines alone, where the slab stands nearer', offLines === 0 && cutThrough > 0, `off from ${offLines} views, ${offMax.toFixed(6)} at most; cut from ${cutThrough} of ${views} views`);
  // (and as the deck check reads it (oracle.ts): a fence stands in front of glass only where it draws, its rails and
  // posts read from its own SVG. Lidcombe's Flamingo withinControls, its fence through a future's glass: as drawn, no
  // pair of the two; the glass left whole, its tint over the rails, a pair; read as its slab, the whole panel)
  const fxF = unpack(readFileSync(join(here, 'fixtures', 'overlap', 'lidcombe.json.gz'))), callF = fxF.calls.filter((c) => c.theme === 'flamingo' && c.id === 'withinControls')[0], { rec: recF } = drawCall(callF);
  const gF = recF.items.findIndex((it) => it.kind === 'prisms' && it.prisms.some((pr) => pr.ghost) && it.prisms.some((pr) => pr.rings[0]?.some((q) => Math.hypot(q.x + 117.14, q.y - 112.02) < 0.1)));
  const fenceGlass = (rec: typeof recF) => checkDrawing(rec, null, { step: 0.25, crown: 'card', rim: 0.55 }).pairs.filter((pr) => pr.frontKind === 'fence' && pr.overKind === 'glass').reduce((t, pr) => t + pr.areaMm2, 0);
  const whole = { ...recF, items: recF.items.map((it, n) => (n === gF ? { ...it, clip: undefined } : it)) }, asSlab = { ...whole, items: whole.items.map((it) => (it.kind === 'fence' ? { ...it, drawn: undefined } : it)) };
  const fgDrawn = fenceGlass(recF), fgWhole = fenceGlass(whole), fgSlab = fenceGlass(asSlab);
  check('Lidcombe\'s Flamingo: its fence through glass, as drawn, no pair of the two', gF >= 0 && !!recF.items[gF].clip && fgDrawn === 0, `${fgDrawn.toFixed(2)} mm²`);
  check('the deck check reads the glass left whole over the fence\'s rails, and less than over its slab', fgWhole > 0 && fgSlab > fgWhole, `${fgWhole.toFixed(2)} mm² over the rails, ${fgSlab.toFixed(2)} over the slab`);
  console.log(`a hedge a fence runs across: the fence first from ${acrossOrdered} of ${views} views, the hedge cut from ${acrossCut}, off the fence's lines from ${acrossOff} (${acrossOffMax.toFixed(6)} at most), ${wrongAcross} points wrong; painted whole, wrong from ${seenAcrossWhole}. Glass behind a fence, as painted, ${wrongBehind} points wrong; painted after it, its tint over the rails from ${seenGlassAfter}`);
  console.log(`solids not drawn as their slabs: two fences at a corner cut from ${cutAtCorner} of ${views} views; side by side, ${wrongApart} points wrong; a fence behind a building painted first, uncut, from ${buildingCuts}, before one painted after it, uncut, from ${fenceCuts}; glass behind a fence painted first, uncut, from ${glassBehind}, before one after it, uncut, from ${glassBefore}; a fence through glass, the glass after it from ${glassAfter}, cut by the slab ${wrongThrough} points wrong, along the lines alone from ${cutThrough} views, off them from ${offLines} (${offMax.toFixed(6)} at most); Lidcombe's Flamingo withinControls, a fence and glass ${fgDrawn.toFixed(2)} mm² as drawn, the glass left whole ${fgWhole.toFixed(2)} mm² over the rails, ${fgSlab.toFixed(2)} over the slab`);
}
// (a vehicle drawn as its side profile carried across its width, with its wheels on the side turned to the eye: inside
// the box that holds it, which the order reads it by. Glass behind it, painted after it, is cut only where the vehicle
// draws, grown by its pen, and there as the box cuts it. Cut by the box, a future's foot line was taken off where only
// the road shows past a car's bonnet: Lidcombe's Flamingo, its massings, the same line in five drawings (0.8 mm each).
// From 24 views: the car painted first, the glass after it, cut; the box's cut reaching past where the car draws)
{
  const prof: [number, number][] = [[-2.2, 0.32], [2.2, 0.32], [2.2, 0.8], [1.2, 0.94], [0.5, 1.42], [-1.2, 1.42], [-1.95, 1.0], [-2.2, 0.92]], hw = 0.88, pen = 0.05;
  let views = 0, ordered = 0, cut = 0, past = 0, off = 0, offMax = 0, readCut = 0, readWhole = 0;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
    views++;
    const sq = (a: number, b: number) => ({ x: a * cam.d.x + b * cam.r.x, y: a * cam.d.y + b * cam.r.y });
    const glass: Stand = { blocks: [{ rings: [[sq(-4, -4), sq(4, -4), sq(4, 4), sq(-4, 4)]], z0: 0, z1: 6, glass: true }], key: 0, pen: 0.03, tag: 'glass' };
    // (the car 2 m before the glass, run along the paper's across, turned a little toward the eye)
    const c = sq(-6.5, 0.5), ul = Math.hypot(0.94, 0.34), u = { x: (cam.r.x * 0.94 - cam.d.x * 0.34) / ul, y: (cam.r.y * 0.94 - cam.d.y * 0.34) / ul }, nn = { x: -u.y, y: u.x };
    const at = (s: number, w: number) => ({ x: c.x + u.x * s + nn.x * w, y: c.y + u.y * s + nn.y * w }), pt = (s: number, w: number, z: number) => v.toPaper(at(s, w), z);
    const box = { rings: [[at(-2.2, -hw * 1.02), at(2.2, -hw * 1.02), at(2.2, hw * 1.02), at(-2.2, hw * 1.02)]], z0: 0, z1: 1.42 };
    const side = nn.x * cam.d.x + nn.y * cam.d.y < 0 ? hw : -hw;
    const shape: [number, number][][] = [
      ...prof.map(([s0, z0], i): [number, number][] => { const [s1, z1] = prof[(i + 1) % prof.length]; return [pt(s0, hw, z0), pt(s1, hw, z1), pt(s1, -hw, z1), pt(s0, -hw, z0)]; }),
      prof.map(([s, z]) => pt(s, hw, z)), prof.map(([s, z]) => pt(s, -hw, z)),
      ...[1.42, -1.42].map((ws) => Array.from({ length: 14 }, (_, k) => pt(ws + Math.cos((k / 14) * Math.PI * 2) * 0.33, side * 1.01, 0.33 + Math.sin((k / 14) * Math.PI * 2) * 0.33))),
    ];
    const car: Stand = { blocks: [box], key: c.x * cam.d.x + c.y * cam.d.y, pen, tag: 'car' };
    const byBox = standingOrder([glass, car], v), byShape = standingOrder([glass, { ...car, shape }], v);
    if (byShape.order.join() === '1,0' && !byShape.hide[1]) ordered++;
    if (!byBox.hide[0] || !byShape.hide[0]) continue;
    cut++;
    // (where the car draws: each of its polygons, each edge grown by its pen)
    const parts = [...shape.filter((pg) => Math.abs(areaOfR([[pg]])) > 1e-9).map((pg): Region[number] => [[...pg, pg[0]]]), ...shape.flatMap((pg) => pg.map((p, e): Region[number] => [[...grownSeg(p, pg[(e + 1) % pg.length], pen)]]))];
    const shapeR = polyclip.union(parts[0] as never, ...(parts.slice(1) as never[])) as unknown as Region;
    if (areaOfR(polyclip.difference(byBox.hide[0] as never, shapeR as never) as unknown as Region) > 0.01) past++;
    const want = polyclip.intersection(byBox.hide[0] as never, shapeR as never) as unknown as Region;
    // (to within the order's rounding, as for a fence's lines)
    const o1 = xorAreaOf(byShape.hide[0], want.length ? want : null) + areaOfR(polyclip.difference(byShape.hide[0] as never, shapeR as never) as unknown as Region);
    if (o1 > 1e-4 * (perimeterOf(shapeR) + perimeterOf(byBox.hide[0]))) off++;
    offMax = Math.max(offMax, o1);
    // (and as the deck check reads the drawing (oracle.ts): the car before the glass only where it draws, read from
    // what it drew, its line as wide as the pen it is cut by, as axonometric.ts draws it; the glass painted after it,
    // cut as the order cuts it, or left whole)
    const f4 = (x: number) => x.toFixed(4), k = 2, carSvg = shape.map((pg) => `<path d="M${pg.map(([x, y]) => `${f4(x)},${f4(y)}`).join('L')}Z" fill="#ffffff" stroke="#3d64b8" stroke-width="${f4(pen)}" stroke-linejoin="round"/>`).join('');
    const pts = [...glass.blocks!, box].flatMap((b) => b.rings[0].flatMap((q) => [v.toPaper(q, b.z0), v.toPaper(q, b.z1)])), x0 = Math.min(...pts.map((q) => q[0])) - 3, y0 = Math.min(...pts.map((q) => q[1])) - 3, x1 = Math.max(...pts.map((q) => q[0])) + 3, y1 = Math.max(...pts.map((q) => q[1])) + 3;
    const gb = byShape.boxes[0]!, gBox = { x0: gb.x0 - 0.63, y0: gb.y0 - 0.63, x1: gb.x1 + 0.63, y1: gb.y1 + 0.63 };
    const tintOver = (hide: Region | null) => {
      const clip = hide ? clipOf(hide, gBox)?.d : undefined;
      const rec = { id: 'car', n: 0, box: { x: 0, y: 0, w: (x1 - x0) * k, h: (y1 - y0) * k }, k, tx: -x0 * k, ty: -y0 * k, d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE, frame: { x0, y0, x1, y1 }, camera: null, fitGiven: true, theme: 'made-up', plant: [], stats: null, bytes: 0,
        items: [{ kind: 'vehicle' as const, vk: 'car', c, blocks: [box], order: 0, key: car.key, drawn: carSvg }, { kind: 'prisms' as const, built: false, nb: 1, prisms: [{ ...box, rings: glass.blocks![0].rings, z1: 6, ghost: true }], order: 1, key: 0, ...(clip ? { clip } : {}) }] };
      return checkDrawing(rec, null, { step: 0.25, crown: 'card', rim: 0.21 }).pairs.filter((pr) => pr.frontKind === 'vehicle' && pr.overKind === 'glass').reduce((t, pr) => t + pr.areaMm2, 0);
    };
    if (tintOver(byShape.hide[0]) === 0) readCut++;
    if (tintOver(null) > 0) readWhole++;
  }
  check('glass behind a vehicle drawn within its box: the vehicle painted first, the glass after it', ordered === views, `from ${ordered} of ${views} views`);
  check('glass behind a vehicle drawn within its box: cut, and its box\'s cut reaches past where the vehicle draws', cut === views && past === views, `cut from ${cut}, past from ${past} of ${views} views`);
  check('glass behind a vehicle drawn within its box: cut only where the vehicle draws, there as by its box', off === 0, `off from ${off} views, ${offMax.toFixed(4)} at most`);
  check('glass behind a vehicle drawn within its box, as the deck check reads it, the vehicle by what it drew: no tint laid over the vehicle', readCut === views, `from ${readCut} of ${views} views`);
  check('glass behind a vehicle, left whole: the deck check reads its tint laid over the vehicle where it draws', readWhole === views, `from ${readWhole} of ${views} views`);
}
// (a hill of Flamingo's busy ground: a solid not drawn as its slab, an upright at the middle of its oval, as wide as the
// oval and as high as its dome, its line included, from a little under the ground, so that on the paper it holds the
// oval's near rim; its drawing its dome (`shape`). It hides a point behind it only where its dome is drawn, grown by its pen: over the
// upright's top corners, past the dome, nothing of it is drawn, and what lies behind it there (a line of the floors
// page) is seen. Read by its upright alone, it would hide them there, where nothing of it is drawn. From 24 views,
// points from a tenth of a metre to three metres behind it, across it and up it; and on the paper, what is nearest)
{
  let views = 0, asked = 0, agree = 0, corners = 0, nearAsked = 0, nearAgree = 0;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
    views++;
    const A = 2, H = 1.8, pen = 0.03, at = (u: number, w: number): XY => ({ x: cam.r.x * u + cam.d.x * w, y: cam.r.y * u + cam.d.y * w });
    // (the dome on the paper, as the busy ground draws it: a bell over the oval's middle and the oval's near rim)
    const [X0, Y0] = v.toPaper(at(0, 0), 0), w = 2 * A, h = (H * cam.cosE) / 0.975, b = 0.16 * w, dome: [number, number][] = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, s = 1 - t; dome.push([X0 + w * (-0.5 * s ** 3 - 0.9 * s * s * t + 0.9 * s * t * t + 0.5 * t ** 3), Y0 - 1.3 * h * (3 * s * s * t + 3 * s * t * t)]); }
    for (let i = 1; i < 24; i++) { const a = (i / 24) * Math.PI; dome.push([X0 + (w / 2) * Math.cos(a), Y0 + b * Math.sin(a)]); }
    const Ap = A + pen, z0 = -(b + pen) / cam.cosE, z1 = H + pen / cam.cosE;
    const hill: Stand = { blocks: [{ rings: [[at(-Ap, -0.01), at(Ap, -0.01), at(Ap, 0.01), at(-Ap, 0.01)]], z0, z1 }], key: 0, pen, rank: 0, slabDrawn: false, shape: [dome], tag: 'hill' };
    const o = standingOrder([hill], v);
    const inDome = (X: number, Y: number) => inRings(X, Y, [dome]) || dome.some((q, i) => { const r2 = dome[(i + 1) % dome.length], dx = r2[0] - q[0], dy = r2[1] - q[1], t = Math.max(0, Math.min(1, ((X - q[0]) * dx + (Y - q[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(q[0] + t * dx - X, q[1] + t * dy - Y) <= pen; });
    for (let ui = -24; ui <= 24; ui++) for (const dw of [0.1, 0.5, 1, 3]) for (let zi = 0; zi <= 26; zi++) {
      const u = ui / 10, z = zi / 10, p = at(u, dw), [X, Y] = v.toPaper(p, z);
      // (the line of sight from the point to the eye crosses the upright's plane this high: there, within the upright, it is behind it)
      const zUp = z + (dw * cam.sinE) / cam.cosE, behind = Math.abs(u) <= Ap && zUp >= z0 && zUp <= z1, want = behind && inDome(X, Y);
      asked++;
      if (o.hides(p, z) === want) agree++;
      if (behind && !inDome(X, Y)) corners++;
    }
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
      const X = X0 - A * 1.1 + (2.2 * A * i) / 40, Y = Y0 - H * cam.cosE * 1.1 + ((H * cam.cosE * 1.1 + b * 1.2) * j) / 40;
      nearAsked++;
      if ((o.nearestAt(X, Y) === 0) === inDome(X, Y)) nearAgree++;
    }
  }
  check('a hill drawn as its dome: it hides a point behind it only where its dome is drawn', agree === asked && corners > 0, `${agree} of ${asked} points agree; ${corners} behind its upright past its dome`);
  check('a hill drawn as its dome: it is the nearest thing on the paper only within its dome', nearAgree === nearAsked, `${nearAgree} of ${nearAsked}`);
  console.log(`a hill drawn as its dome: of ${asked} points behind it from ${views} views, its hiding agrees at ${agree} (${corners} behind its upright past the dome); nearest on the paper agrees at ${nearAgree} of ${nearAsked}`);
}
// (a fence across a hill's oval, aslant to the view, 1.15 m high: a hill stands to a fence by its dome, half an
// ellipsoid over its oval, where the fence's line passes its middle (`oval`). Its line 0.95 of the oval's half depth
// before the middle, the fence's top above the dome there: the fence wholly in front, painted after the hill. Its line
// 0.3 of the half depth before the middle, under a dome 1.8 m high: the fence runs into the hill, its top under the dome
// there, wholly behind it, painted before it; under a dome 1 m high, its top above it, in front. Its line 0.3 behind
// the middle: behind. Neither ever cut. Weighed as the upright at the hill's middle, the fence crossed it: the fence was
// painted first and the hill cut along its rails where they stood nearer, the far end of a fence that ran before the
// hill's middle lost behind the dome (Lidcombe's Flamingo, page 7); weighed by its line at the middle alone, a fence
// that ran into the dome just before its middle was drawn across the hill's face, its posts' feet on the dome (pages 4
// to 14). And a tree whose foot is on the hill's oval, behind its middle or before it, stands on the hill: painted after
// it. Weighed against the upright, one behind the middle was painted first, the dome over its trunk; a tree behind the
// oval stays behind the hill. And a ring: a fence before the hill, a tree behind the hill before the fence: the hill
// first, the fence whole over it, the tree over the fence, cut only within the dome. Bare, the hill was taken out of
// the ring first and the fence painted under it though it stood before it. And a tree standing on the hill by its
// middle, a fence before its foot: where the fence runs into the dome, the fence first, the hill, the tree; where it
// stands before the dome, the hill, the tree, the fence; none cut. Weighed by the tree's foot alone, the fence that runs
// into the dome was held after the tree, the tree after the hill, the hill after the fence: a ring, broken by taking
// the hill first, and the fence was painted over the dome it runs into (Lidcombe's Flamingo, its massings' towns). From
// 24 views)
{
  let views = 0, right = 0, onRight = 0, ringRight = 0, ringCut = 0, standRight = 0;
  const wrong: string[] = [], onWrong: string[] = [], ringWrong: string[] = [], standWrong: string[] = [];
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE);
    views++;
    const A = 2, pen = 0.03, at = (u: number, w: number): XY => ({ x: cam.r.x * u + cam.d.x * w, y: cam.r.y * u + cam.d.y * w });
    const [X0, Y0] = v.toPaper(at(0, 0), 0), w = 2 * A, b = 0.16 * w, c = b / cam.sinE;
    // (a hill whose dome is H high, drawn as the busy ground draws it: a bell over the oval's middle, its top 0.975 of
    // h over it, and the oval's near rim)
    const hillOf = (H: number): { hill: Stand; dome: [number, number][] } => {
      const h = (H * cam.cosE) / 0.975, dome: [number, number][] = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24, s = 1 - t; dome.push([X0 + w * (-0.5 * s ** 3 - 0.9 * s * s * t + 0.9 * s * t * t + 0.5 * t ** 3), Y0 - 1.3 * h * (3 * s * s * t + 3 * s * t * t)]); }
      for (let i = 1; i < 24; i++) { const a = (i / 24) * Math.PI; dome.push([X0 + (w / 2) * Math.cos(a), Y0 + b * Math.sin(a)]); }
      const Ap = A + pen;
      return { hill: { blocks: [{ rings: [[at(-Ap, -0.01), at(Ap, -0.01), at(Ap, 0.01), at(-Ap, 0.01)]], z0: -(b + pen) / cam.cosE, z1: H + pen / cam.cosE }], key: 0, pen, rank: 0, slabDrawn: false, shape: [dome], oval: { p: at(0, 0), a: A, c, h: H }, tag: 'hill' }, dome };
    };
    const tall = hillOf(1.8), low = hillOf(1), hill = tall.hill, dome = tall.dome;
    // (a fence's bay from fa to fb, 0.1 m thick, 1.15 m to its top, its rails and posts drawn)
    const fenceOf = (fa: XY, fb: XY, mid: XY, key: number): Stand => {
      const l = Math.hypot(fb.x - fa.x, fb.y - fa.y), nn = { x: (-(fb.y - fa.y) / l) * 0.05, y: ((fb.x - fa.x) / l) * 0.05 };
      const lines = { paths: [[v.toPaper(fa, 1.1), v.toPaper(fb, 1.1)], [v.toPaper(fa, 0.55), v.toPaper(fb, 0.55)], ...[fa, mid, fb].map((q) => [v.toPaper(q, 0), v.toPaper(q, 1.1)])], hw: 0.03 } as { paths: [number, number][][]; hw: number };
      return { blocks: [{ rings: [[{ x: fa.x + nn.x, y: fa.y + nn.y }, { x: fb.x + nn.x, y: fb.y + nn.y }, { x: fb.x - nn.x, y: fb.y - nn.y }, { x: fa.x - nn.x, y: fa.y - nn.y }]], z0: 0, z1: 1.15 }], key, pen: 0.02, rank: 0, slabDrawn: false, lines, tag: 'fence' };
    };
    for (const [w0, hl, want, what] of [[-0.95, tall, '0,1', 'before the dome'], [-0.3, tall, '1,0', 'into the dome'], [-0.3, low, '0,1', 'over a low dome'], [0.3, tall, '1,0', 'behind']] as [number, typeof tall, string, string][]) {
      // (the bay from 3 m left of the hill's middle to 3 m right of it, 1.5 m deeper at its left end)
      const wm = w0 * c, fence = fenceOf(at(-3, wm + 1.5), at(3, wm - 1.5), at(0, wm), wm);
      const o = standingOrder([hl.hill, fence], v);
      if (o.order.join() === want && !o.hide[0]?.length && !o.hide[1]?.length) right++;
      else if (wrong.length < 4) wrong.push(`${az}°/${el}° ${what}: order ${o.order.join()}, cut ${o.hide.map((x) => (x?.length ? 'yes' : 'no')).join('/')}`);
    }
    // (a tree 0.6 m across from the hill's middle: its foot on the oval, a third of its half depth behind the middle or
    // before it; or 0.3 m behind the oval, its stem behind the dome)
    const tree = (p: XY): Stand => ({ card: { p, half: 0.6, top: 3 * cam.cosE, reach: 0.6, crown: 1.8 * cam.cosE - 0.01, stem: 0.16 }, key: p.x * cam.d.x + p.y * cam.d.y, pen: 0.01, tag: 'tree' });
    for (const [wt, want] of [[c / 3, '0,1'], [-c / 3, '0,1'], [c + 0.3, '1,0']] as [number, string][]) {
      const o = standingOrder([hill, tree(at(0.6, wt))], v);
      if (o.order.join() === want && !o.hide[0]?.length && !o.hide[1]?.length) onRight++;
      else if (onWrong.length < 4) onWrong.push(`${az}°/${el}° ${wt.toFixed(2)} m deep: order ${o.order.join()}, cut ${o.hide.map((x) => (x?.length ? 'yes' : 'no')).join('/')}`);
    }
    // (a tree on the hill, 0.6 m across from its middle at its middle's depth, and the fence before its foot: run into
    // the tall dome, 0.3 of its half depth before the middle (the hill, the fence, the tree: 0, 1, 2), the fence first,
    // the hill, the tree; standing before the dome, 0.95 before the middle, the hill, the tree, the fence)
    for (const [w0, want, what] of [[-0.3, '1,0,2', 'into the dome'], [-0.95, '0,2,1', 'before the dome']] as [number, string, string][]) {
      const wm = w0 * c, fence = fenceOf(at(-3, wm + 1.5), at(3, wm - 1.5), at(0, wm), wm);
      const o = standingOrder([hill, fence, tree(at(0.6, 0))], v);
      if (o.order.join() === want && o.hide.every((x) => !x?.length)) standRight++;
      else if (standWrong.length < 4) standWrong.push(`${az}°/${el}° ${what}: order ${o.order.join()}, cut ${o.hide.map((x) => (x?.length ? 'yes' : 'no')).join('/')}`);
    }
    // (a ring: a fence aslant whose line passes the hill's middle 0.95 of the oval's half depth before it, its top
    // above the dome there, and runs back to the left, 1.6 half depths deeper for every metre; a low tree 1.5 m to the
    // left, a half depth behind the hill's middle, off its oval, before the fence there. The fence before the hill, the
    // tree before the fence, the hill before the tree: the hill first, the fence over it whole, the tree over the
    // fence, cut only within the dome)
    {
      const dw = (u: number) => -0.95 * c - 1.6 * c * u, fence = fenceOf(at(-3.5, dw(-3.5)), at(1.5, dw(1.5)), at(-1, dw(-1)), c);
      const tp = at(-1.5, c), lowTree: Stand = { card: { p: tp, half: 1, top: 2.3 * cam.cosE, reach: 1, crown: 0.3 * cam.cosE, stem: 0.16 }, key: c, pen: 0.01, tag: 'tree' };
      const o = standingOrder([hill, fence, lowTree], v), pos: number[] = [];
      o.order.forEach((t, q) => { pos[t] = q; });
      // (the tree's cut, each point of it within the dome or its line)
      const inDome = ([x, y]: [number, number]) => { let cc = false; for (let a = 0, e = dome.length - 1; a < dome.length; e = a++) { const [xa, ya] = dome[a], [xe, ye] = dome[e]; if ((ya > y) !== (ye > y) && x < ((xe - xa) * (y - ya)) / (ye - ya) + xa) cc = !cc; } if (cc) return true;
        return dome.some(([xa, ya], a) => { const [xe, ye] = dome[(a + 1) % dome.length], dx = xe - xa, dy = ye - ya, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - xa) * dx + (y - ya) * dy) / L)); return Math.hypot(x - xa - t * dx, y - ya - t * dy) <= pen * 1.1 + 1e-6; }); };
      const cut = o.hide[2] ?? [], within = cut.every((pg) => pg.every((rg) => rg.every((q) => inDome(q as [number, number]))));
      if (cut.length) ringCut++;
      if (pos[0] < pos[1] && pos[1] < pos[2] && !o.hide[0]?.length && !o.hide[1]?.length && within) ringRight++;
      else if (ringWrong.length < 4) ringWrong.push(`${az}°/${el}°: order ${o.order.join()}, cut ${o.hide.map((x) => (x?.length ? 'yes' : 'no')).join('/')}${within ? '' : ', the tree cut outside the dome'}`);
    }
  }
  check('a fence across a hill\'s oval: wholly before it where its top stands before the dome where its line passes the hill\'s middle, else wholly behind it, neither cut', right === 4 * views, `${right} of ${4 * views}: ${wrong.join('; ')}`);
  check('a tree whose foot is on a hill\'s oval stands on the hill, painted after it; one behind the oval before it', onRight === 3 * views, `${onRight} of ${3 * views}: ${onWrong.join('; ')}`);
  check('a hill, a fence before it and a tree before the fence and behind the hill: the hill first, the fence whole over it, the tree cut only within the dome', ringRight === views && ringCut > 0, `${ringRight} of ${views}, the tree cut in ${ringCut}: ${ringWrong.join('; ')}`);
  check('a tree standing on a hill and a fence before its foot: the fence that runs into the dome first, then the hill and the tree; the fence before the dome after them; none cut', standRight === 2 * views, `${standRight} of ${2 * views}: ${standWrong.join('; ')}`);
  console.log(`a fence across a hill's oval: before it where its top stands before the dome at the hill's middle, else behind it, neither cut; a tree on its oval after it; in a ring with a tree behind it, the hill first and the tree cut within its dome in ${ringCut} views, from ${views} views`);
}
// (a fence's run between two trees, its line aslant to the view between their feet: the farther tree before it, the
// nearer behind it, their crowns over each other and over the fence. The run one thing that cannot be cut, it could be
// painted neither after the farther tree nor before the nearer, the order broke, and the nearer tree was painted over
// the fence before its trunk (Lidcombe's Flamingo, a run 24 m long, 13 places in seven drawings). Handed to the order
// bay by bay, parted at the posts, where a post stands between the points where the fence runs through the two
// crowns' planes: the bay behind the farther tree first, then the trees, then the bay before the nearer tree. The
// lot's line and the two trees as they stand at Lidcombe to the view, drawn in Flamingo from 15 views (turned up to
// 6° either way, at 30° to 40°): no tree painted over the fence off its trunk's side, as the deck check reads it; and
// every post drawn, once)
{
  const sq = (x0: number, y0: number, w: number, h: number): XY[] => [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
  let views = 0, offSide = 0, offMm2 = 0, postsOff = 0;
  for (const az of [174, 177, 180, 183, 186]) for (const el of [30, 35, 40]) {
    views++;
    const call: FixtureCall = {
      theme: 'flamingo', env: {}, id: 'fence', box: { x: 0, y: 0, w: 140, h: 90 },
      scene: {
        ring: sq(25, 25, 10, 10), frontNormal: { x: 0, y: -1 }, reach: 80, neighbours: [], built: [], roads: [], kerbs: [],
        lots: [{ rings: [[{ x: 4.6, y: -7.76 }, { x: -14, y: 7.86 }, { x: -14, y: 40 }, { x: 4.6, y: 40 }]], park: false }],
        trees: [{ p: { x: -5.74, y: 0.32 }, r: 2 }, { p: { x: -3.74, y: -0.23 }, r: 1.8 }],
        inks: { site: '#d43d33', future: '#ffffff', futureEdge: '#888888', envelope: '#333333', kerb: '#99aaaa' },
        camera: { azimuthDeg: az, elevationDeg: el }, fit: { k: 1.85, tx: 70, ty: 45 },
      },
    };
    const { rec } = drawCall(call), fences = rec.items.flatMap((it) => (it.kind === 'fence' ? [it] : []));
    const off = checkDrawing(rec, null, { step: 0.25, crown: 'card', rim: 0.28 }).pairs.filter((pr) => pr.frontKind === 'fence' && pr.overKind === 'tree' && pr.trunkSide === false);
    if (off.length) offSide++;
    offMm2 += off.reduce((t, pr) => t + pr.areaMm2, 0);
    const posts = [...new Set(fences.map((it) => it.run))].reduce((t, run) => t + run.length, 0), drawn = fences.reduce((t, it) => t + (it.drawn?.match(/V/g) ?? []).length, 0);
    if (!posts || drawn !== posts) postsOff++;
  }
  check('a fence between two trees, the farther before it, the nearer behind it: no tree painted over the fence off its trunk\'s side', offSide === 0, `from ${offSide} of ${views} views, ${offMm2.toFixed(2)} mm²`);
  check('a fence handed to the order bay by bay: every post drawn, once', postsOff === 0, `not so from ${postsOff} of ${views} views`);
}
// (a ring of rules broken within itself: a hedge and two trees that hold one another, the hedge behind the farther
// tree's foot and before the nearer's, the farther tree's picture behind the nearer's, and a tier lifted in front of
// all three, as they stand on Lidcombe's affordable housing bonus floors (a hedge along a lot's line, two trees by it,
// the scheme's top tier lifted over the town before them). The ring gives way by its own rule, the hedge painted
// before the nearer tree; the tier, which the ring holds back, waits for it, painted after all three and cutting none
// of them. Taken first to make way, it broke a rule of no ring and left the ring as it was, and it cut the hedge and
// the farther tree where no line of it is drawn (Lidcombe's Kingfisher deck, 7.2 mm). From 24 views; and three random
// scenes from the views where a rule of no ring gave way: in each, every rule given way one of a ring's)
{
  const centroidOf = (pts: XY[]) => pts.reduce((t, p) => ({ x: t.x + p.x / pts.length, y: t.y + p.y / pts.length }), { x: 0, y: 0 });
  /** The rules given way outside a ring: i asked before j, j painted first, and no chain of rules from j back to i. */
  const outsideRings = (n: number, rules: [number, number, boolean][], order: number[]) => {
    const out: number[][] = Array.from({ length: n }, () => []), pos: number[] = [];
    for (const [i, j] of rules) out[i].push(j);
    order.forEach((i, k) => { pos[i] = k; });
    const reaches = (a: number, b: number) => { const seen = new Set([a]), todo = [a]; while (todo.length) { const x = todo.pop()!; if (x === b) return true; for (const y of out[x]) if (!seen.has(y)) { seen.add(y); todo.push(y); } } return false; };
    return rules.filter(([i, j]) => pos[j] < pos[i] && !reaches(j, i));
  };
  let views = 0, ringed = 0, tierAfter = 0, cutByTier = 0, givenOutside = 0, wrongInRing = 0;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), dep = (p: XY) => p.x * cam.d.x + p.y * cam.d.y;
    // (u metres away from the eye, w across the paper)
    const at = (u: number, w: number) => ({ x: u * cam.d.x + w * cam.r.x, y: u * cam.d.y + w * cam.r.y });
    const tree = (tag: string, p: XY, R: number): Stand => ({ card: { p, half: R, top: (1.8 + 2 * R) * cam.cosE, reach: R, crown: 1.8 * cam.cosE - 0.01, stem: 0.16 }, key: dep(p), pen: 0.01, tag });
    // (the hedge's run aslant: 0.4 m behind the farther tree's foot, 0.4 m before the nearer's)
    const a = at(3.33, -0.5), b = at(-2.27, 2.5), l = Math.hypot(b.x - a.x, b.y - a.y), nn = { x: (-(b.y - a.y) / l) * 0.12, y: ((b.x - a.x) / l) * 0.12 };
    const hedgeRing = [{ x: a.x + nn.x, y: a.y + nn.y }, { x: b.x + nn.x, y: b.y + nn.y }, { x: b.x - nn.x, y: b.y - nn.y }, { x: a.x - nn.x, y: a.y - nn.y }];
    const stands: Stand[] = [
      tree('farther tree', at(2, 0), 1.5), tree('nearer tree', at(0, 1.5), 1.5),
      { blocks: [{ rings: [hedgeRing], z0: 0, z1: 0.95 }], key: dep(centroidOf(hedgeRing)), pen: 0.02, rank: 0, slabDrawn: false, tag: 'hedge' },
      { blocks: [{ rings: [[at(-14, -3), at(-9, -3), at(-9, 5), at(-14, 5)]], z0: 6, z1: 14 }], key: -11.5, pen: 0.03, tag: 'tier' },
    ];
    const trace = { rules: [] as [number, number, boolean][] }, o = standingOrder(stands, v, { trace });
    views++;
    if (o.stats.rings > 0) ringed++;
    if (o.order[3] === 3) tierAfter++;
    if ([0, 1, 2].some((i) => o.hide[i] && o.order.indexOf(3) < o.order.indexOf(i))) cutByTier++;
    if (outsideRings(4, trace.rules, o.order).length) givenOutside++;
    // (the ring first, given way by its bare rule: the hedge, then the trees, the farther first)
    if (o.order.slice(0, 3).join() !== '2,0,1') wrongInRing++;
  }
  check('a hedge and two trees in a ring, a tier lifted before them: the tier painted after all three, cutting none of them', ringed === views && tierAfter === views && cutByTier === 0, `the rules in a ring from ${ringed} of ${views} views, the tier after them from ${tierAfter}, cutting one from ${cutByTier}`);
  check('a hedge and two trees in a ring, a tier lifted before them: every rule given way one of the ring\'s', givenOutside === 0, `a rule of no ring given way from ${givenOutside} of ${views} views`);
  check('a hedge and two trees in a ring: the three painted first, the hedge, then the farther tree, then the nearer', wrongInRing === 0, `not so from ${wrongInRing} of ${views} views`);
  const outside: string[] = [];
  for (const [seed, az, el] of [[10, 135, 20], [83, 0, 20], [256, 135, 20]]) {
    const sc = fuzzScene(seed), cam = camOf(az, el), { stands } = laid(sc, cam), trace = { rules: [] as [number, number, boolean][] };
    const o = standingOrder(stands, viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), { trace }), off = outsideRings(stands.length, trace.rules, o.order);
    if (!o.stats.rings || off.length) outside.push(`seed ${seed} from ${az}° at ${el}°: ${o.stats.rings} rings, given way outside one ${off.map(([i, j]) => `${stands[i].tag} before ${stands[j].tag}`).join(', ')}`);
  }
  check('three random scenes with rings: every rule given way one of a ring\'s', outside.length === 0, outside.join('; '));
  console.log(`a hedge and two trees in a ring, a tier lifted before them, from ${views} views: the tier painted after them from ${tierAfter}, cutting one of them from ${cutByTier}, a rule of no ring given way from ${givenOutside}; three random scenes with rings, a rule of no ring given way in ${outside.length}`);
}
// (a building drawn in a wider line than a future's glass that rises high over its far roof edge, a bicycle behind
// the building: the glass cut where the building stands nearer, grown by the building's line, never past it where the
// glass stands before all of the building. Grown by the glass's own thinner line alone, a band of the two lines'
// difference outside the roof's edge was cut out of the glass where nothing of the building stands nearer, and, the
// clip written to a hundredth, the glass's tint lifted in a hairline off the roof's line there, the bicycle under it
// painted over along the tint's edge where no line is drawn (Lidcombe's Kingfisher, five drawings, 1.75 mm each).
// Its three things as they stand there, its camera turned up to 6° either way at 30° to 40°, Kingfisher's pens: no
// picture painted over along an edge with no line drawn (seams.ts). The fixtures draw no such glass: the deck's own)
{
  const B = [[90.327, -81.765], [84.402, -80.596], [73.124, -134.776], [84.781, -137.381], [84.457, -139.251], [86.5, -139.652], [97.629, -141.834], [101.965, -120.494], [96.603, -119.436], [97.084, -116.987], [104.313, -118.412], [104.608, -116.932], [115.544, -119.091], [121.46, -89.235], [104.239, -85.817], [104.627, -83.847], [90.475, -81.042]].map(([x, y]) => ({ x, y }));
  const G = [[109.367, -109.045], [113.926, -87.778], [92.415, -83.167], [87.856, -104.434]].map(([x, y]) => ({ x, y }));
  const sc: Scene = { name: 'a bicycle behind a building, a future\'s glass over its far roof edge', things: [{ tag: 'building', kind: 'building', blocks: [{ rings: [B], z0: 0, z1: 9.5 }] }, { tag: 'glass', kind: 'glass', blocks: [{ rings: [G], z0: 0, z1: 24.8, glass: true }] }, { tag: 'bicycle', kind: 'person', card: { p: { x: 85.334, y: -69.618 }, halfM: 0.833, hM: 2.477 } }] };
  // (Kingfisher's lines: a building's 0.16 mm, a future's 0.14 mm, at that drawing's 1.847 mm to the metre)
  const k = 1.847, az0 = (Math.atan2(0.88623, -0.46324) * 180) / Math.PI, pens: Record<string, number> = { building: 0.08 / k, glass: 0.07 / k };
  let views = 0;
  const under: string[] = [];
  for (const dz of [-6, -4, -2, -1, 0, 1, 2, 4, 6]) for (const el of [30, 35, 40]) {
    const read = seamsOf(sceneRecord(sc, camOf(az0 + dz, el), { k, penOf: (t) => pens[t] }).rec);
    views++;
    for (const sm of read.seams) if (sm.kind === 'person') under.push(`${dz >= 0 ? '+' : ''}${dz}°/${el}°: ${sm.cls} ${sm.lengthMm} mm`);
  }
  check('a bicycle behind a building, a future\'s glass over its far roof edge: the bicycle not painted over where no line is drawn', under.length === 0, under.join('; '));
  console.log(`a bicycle behind a building, a future's glass over its far roof edge, from ${views} views: painted over where no line is drawn from ${under.length}`);
}
// (a future's glass with a lower building of a wider line before part of it, and other buildings cut against the glass
// beside that building's line: the glass kept over the band of the two lines' difference outside the lower building's
// edge, as above, whatever else is cut against it. Held there over a second building the glass rises out of, or within
// two of a third's lines of its outline past where it cuts the glass, the band was left cut out of the glass where
// nothing else cuts it, the lower building's line untinted in a hairline with the glass shown on both sides of it:
// Maroubra's Kingfisher fixture, rebuiltAsStands 3.15 mm and lowMidRise 2.5 mm cut along a line drawn nowhere. The
// things as they stand there, at the fixture's heights, its camera turned up to 6° either way at 30° to 40°,
// Kingfisher's pens: the glass cut nowhere where no line is drawn (seams.ts))
{
  const P = (a: number[][]) => [a.map(([x, y]) => ({ x, y }))];
  const glassAt = (a: number[][], z1: number): SceneThing => ({ tag: 'glass', kind: 'glass', blocks: [{ rings: P(a), z0: 0, z1, glass: true }] });
  const at = (tag: string, a: number[][], z1: number): SceneThing => ({ tag, kind: 'building', blocks: [{ rings: P(a), z0: 0, z1 }] });
  const scenes: Scene[] = [
    { name: 'Maroubra rebuiltAsStands', things: [
      glassAt([[63.391, 40.705], [80.403, 37.847], [83.385, 55.598], [66.374, 58.457]], 9.3),
      at('risen from', [[82.404, 53.937], [64.681, 56.875], [63.046, 47.024], [80.778, 44.085]], 16.25),
      at('lower', [[83.392, 64.534], [65.318, 67.473], [64.423, 61.929], [66.491, 61.595], [65.854, 57.688], [81.859, 55.083]], 5.85),
      at('tower', [[115.124, 90.204], [106.831, 91.585], [103.7, 72.861], [112.003, 71.48]], 28.95),
    ] },
    { name: 'Maroubra lowMidRise', things: [
      glassAt([[-120.299, -126.127], [-114.827, -93.584], [-126.661, -91.594], [-132.133, -124.137]], 9.3),
      at('west', [[-128.585, -97.87], [-138.615, -96.757], [-141.819, -125.89], [-131.79, -126.992]], 14.15),
      at('lower', [[-120.44, -127.715], [-117.549, -108.078], [-121.428, -107.499], [-120.43, -100.709], [-126.729, -99.785], [-130.617, -126.212]], 12.85),
      at('east', [[-114.963, -100.842], [-118.565, -129.496], [-108.184, -130.799], [-105.146, -106.653], [-109.681, -106.086], [-109.108, -101.588]], 24.55),
      at('tower', [[-103.114, -106.13], [-106.744, -131.5], [-96.89, -132.914], [-93.26, -107.544]], 29.35),
      at('beyond', [[-110.484, -87.551], [-111.01, -90.768], [-108.009, -91.269], [-107.483, -88.04]], 12.35),
    ] },
  ];
  // (Kingfisher's lines: a building's 0.16 mm, a future's 0.14 mm, at the fixture's 1.4997 mm to the metre)
  const k = 1.4997, az0 = (Math.atan2(-0.502797, -0.864405) * 180) / Math.PI, penOf = (t: string) => (t === 'glass' ? 0.07 : 0.08) / k;
  let views = 0;
  const cut: string[] = [];
  for (const sc of scenes) for (const dz of [-6, -4, -2, -1, 0, 1, 2, 4, 6]) for (const el of [30, 35, 40]) {
    const read = seamsOf(sceneRecord(sc, camOf(az0 + dz, el), { k, penOf }).rec);
    views++;
    for (const sm of read.seams) if (sm.kind === 'glass') cut.push(`${sc.name} ${dz >= 0 ? '+' : ''}${dz}°/${el}°: by ${sm.occluder}, ${sm.cls} ${sm.lengthMm} mm`);
  }
  check('a future\'s glass, a lower wider-lined building before part of it, others cut against it: the glass cut nowhere where no line is drawn', cut.length === 0, cut.join('; '));
  console.log(`a future's glass, a lower wider-lined building before part of it, others cut against it, from ${views} views: cut where no line is drawn ${cut.length} times`);
}
// (two buildings apart on the ground, each in front of the other where a piece of it is: at Lidcombe #87 wrapped round
// the stepped corner of #58, the taller, behind it, #87's piece beside the corner in front of #58 and the piece past it
// behind #58's step. With no rule between the two they were painted in the order the rest of the town left them in;
// #87 first, #58 was cut by #87's piece beside the corner whole: along a seam of #87's through the corner, drawn
// nowhere, #58's corner line lost there (2.35 mm in a Kingfisher fixture's drawings). The two as they stand there, from
// views about the deck's (30° round either way, 20° to 45° down), Kingfisher's line, each the one its key puts first:
// the wrapped one painted after the stepped one from every view, and nothing cut where nothing is drawn but as it is
// with the stepped one first (seams.ts). Not nothing: 2° round from the deck's view either order cuts along a crease
// the two meet on that neither draws)
{
  const P = (a: number[][]): XY[] => a.map(([x, y]) => ({ x, y }));
  const stepped = P([[90.327, -81.765], [84.402, -80.596], [73.124, -134.776], [84.781, -137.381], [84.457, -139.251], [86.5, -139.652], [97.629, -141.834], [101.965, -120.494], [96.603, -119.436], [97.084, -116.987], [104.313, -118.412], [104.608, -116.932], [115.544, -119.091], [121.46, -89.235], [104.239, -85.817], [104.627, -83.847], [90.475, -81.042]]);
  const wrapped = P([[72.606, -136.713], [86.539, -163.368], [89.328, -164.054], [94.191, -141.233], [84.457, -139.251], [84.781, -137.381], [73.124, -134.776]]);
  const sc: Scene = { name: 'a building wrapped round another\'s stepped corner', things: [{ tag: 'stepped', kind: 'building', blocks: [{ rings: [stepped], z0: 0, z1: 25.35 }] }, { tag: 'wrapped', kind: 'building', blocks: [{ rings: [wrapped], z0: 0, z1: 21.75 }] }] };
  const k = 1.847, az0 = (Math.atan2(0.88623, -0.46324) * 180) / Math.PI, pen = 0.08 / k;
  const drawn = (dz: number, el: number, first: string) => {
    const d = sceneRecord(sc, camOf(az0 + dz, el), { k, pen, keyOf: (t) => (t === first ? 1 : 0) });
    return { order: d.tags.join(), seams: seamsOf(d.rec).seams.map((sm) => `${sm.thing} ${sm.cls} ${sm.lengthMm} mm`).join('; ') };
  };
  let views = 0;
  const before: string[] = [], otherwise: string[] = [];
  for (const dz of [-30, -20, -12, -6, -4, -2, -1, 0, 1, 2, 4, 6, 12, 20, 30]) for (const el of [20, 30, 35, 40, 45]) {
    const w = drawn(dz, el, 'wrapped'), s = drawn(dz, el, 'stepped');
    views++;
    if (w.order !== 'stepped,wrapped') before.push(`${dz}°/${el}°`);
    if (w.seams !== s.seams) otherwise.push(`${dz}°/${el}°: ${w.seams || 'nothing'}, not ${s.seams || 'nothing'}`);
  }
  check('a building wrapped round another\'s stepped corner, its key the farther: painted after the stepped one', before.length === 0, `painted first from ${before.length} of ${views} views: ${before.slice(0, 6).join(', ')}`);
  check('a building wrapped round another\'s stepped corner, its key the farther: cut where nothing is drawn only as with the stepped one first', otherwise.length === 0, `otherwise from ${otherwise.length} of ${views} views: ${otherwise.slice(0, 4).join('; ')}`);
  console.log(`a building wrapped round another's stepped corner, its key the farther, from ${views} views: painted first from ${before.length}, cut where nothing is drawn otherwise than with the stepped one first from ${otherwise.length}`);
}
// (a future's glass run into buildings: the glass cut where a building stands nearer, and the crease where the two meet
// drawn in the glass's own line along the stretch of the cut that is seen, and nowhere else (standingOrder's creases,
// drawn as axonometric.ts draws them). Hard scenes 10 and 14 and one of its own, turned: a tower through the glass's
// roof, a low wing run out of its side and an L whose inner corner stands in it, each from 24 views: nothing cut where
// nothing is drawn (seams.ts, which reads the crease off the drawing as it reads any line of the glass's own); every
// point of a crease where the glass is not hidden, and within two pens of where the glass and a solid truly meet (the
// oracle's lines of sight); and the same drawn without its creases, read as two things run into each other along a
// line drawn nowhere (class f), as Maroubra's Kingfisher fixture read 66 times)
{
  const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const a = (25 * Math.PI) / 180, turn = (pts: XY[]) => pts.map((p) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) }));
  const ell = [[4, -5], [10, -5], [10, 2], [16, 2], [16, 6], [4, 6]].map(([x, y]) => ({ x, y }));
  const own: Scene = { name: 'a future\'s glass, turned, run into a tower, a low wing and an L', things: [
    { tag: 'future', kind: 'glass', blocks: [{ rings: [turn(rect(0, 0, 22, 14))], z0: 0, z1: 16, glass: true }] },
    { tag: 'tower', kind: 'building', blocks: [{ rings: [turn(rect(15, 9, 20, 18))], z0: 0, z1: 26 }] },
    { tag: 'wing', kind: 'building', blocks: [{ rings: [turn(rect(-6, 8, 3, 12))], z0: 0, z1: 6 }] },
    { tag: 'ell', kind: 'building', blocks: [{ rings: [turn(ell)], z0: 0, z1: 10 }] },
  ] };
  const pen = 0.04, scenes = [...hardScenes().filter((sc) => /^(10|14) /.test(sc.name)), own];
  let views = 0, drawnIn = 0, bare = 0, pts = 0, far = 0;
  const undrawn: string[] = [], hidden: string[] = [], off: string[] = [];
  for (const sc of scenes) for (const az of AZ) for (const el of EL) {
    const cam = camOf(az, el), label = `${sc.name} from ${az}° at ${el}°`, d = sceneRecord(sc, cam);
    if (sc === own) solve(sc, cam, 110, label);
    views++;
    for (const sm of seamsOf(d.rec).seams) undrawn.push(`${label}: ${sm.thing} by ${sm.occluder}, ${sm.cls} ${sm.lengthMm} mm at ${sm.at}`);
    if (seamsOf(sceneRecord(sc, cam, { creases: false }).rec).seams.some((sm) => sm.cls === 'f')) bare++;
    const { things } = laid(sc, cam), { ray0, zOf } = sceneRays(things, cam);
    const solids = sc.things.flatMap((t, i) => (t.blocks && !t.blocks.every((b) => b.glass) ? [i] : []));
    // (how near a point a line of sight finds the glass nearer than a solid, and one the solid nearer: the true crease)
    const reach = (j: number, X: number, Y: number) => {
      for (const r of [0.25, 0.5, 1, 1.5, 2, 3, 4].map((m) => m * pen)) for (const i of solids) {
        let up = false, down = false;
        for (let s = 0; s < 24; s++) {
          const x = X + r * Math.cos((s * Math.PI) / 12), y = Y + r * Math.sin((s * Math.PI) / 12), q = ray0(x, y), zj = zOf(j, x, y, q), zi = zOf(i, x, y, q);
          if (zj == null || zi == null) continue;
          if (zj > zi + 1e-6) up = true; else if (zi > zj + 1e-6) down = true;
        }
        if (up && down) return r;
      }
      return Infinity;
    };
    d.creases.forEach((lines, n) => {
      if (!lines?.length) return;
      const j = sc.things.findIndex((t) => t.tag === d.tags[n]), H = d.hidden[n];
      drawnIn++;
      for (const ln of lines) for (let s = 1; s < ln.length; s++) {
        const [p, q] = [ln[s - 1], ln[s]], m = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.1));
        for (let u = s === 1 ? 0 : 1; u <= m; u++) {
          const X = p[0] + ((q[0] - p[0]) * u) / m, Y = p[1] + ((q[1] - p[1]) * u) / m;
          pts++;
          if (H?.some((pg) => inRings(X, Y, pg))) hidden.push(`${label}: (${X.toFixed(2)}, ${Y.toFixed(2)})`);
          const r = reach(j, X, Y);
          far = Math.max(far, r);
          if (r > 2 * pen) off.push(`${label}: (${X.toFixed(2)}, ${Y.toFixed(2)}) ${r === Infinity ? 'meets nothing' : `${(r / pen).toFixed(2)} pens off`}`);
        }
      }
    });
  }
  check('a future\'s glass run into buildings: nothing cut where nothing is drawn', undrawn.length === 0, `${undrawn.length}: ${undrawn.slice(0, 4).join('; ')}`);
  check('a future\'s glass run into buildings: creases drawn', drawnIn >= views / 2, `in ${drawnIn} of ${views} views`);
  check('a future\'s glass run into buildings: no crease drawn where the glass is hidden', hidden.length === 0, `${hidden.length} of ${pts} points: ${hidden.slice(0, 4).join('; ')}`);
  check('a future\'s glass run into buildings: every crease within two pens of where the glass and a building truly meet', off.length === 0, `${off.length} of ${pts} points: ${off.slice(0, 4).join('; ')}`);
  check('a future\'s glass run into buildings, drawn without its creases: read as cut along a line drawn nowhere', bare >= views / 2, `from ${bare} of ${views} views`);
  console.log(`a future's glass run into buildings, ${scenes.length} scenes from ${views / scenes.length} sides: cut where nothing is drawn ${undrawn.length} times; creases in ${drawnIn} views, ${pts} points, the farthest ${(far / pen).toFixed(2)} pens from the true meeting; without them read as cut along a line drawn nowhere from ${bare}`);
}
// (a solid's drawn regions read against a picture's box part by part: a part with no hole whose depths there lie
// clear of the picture's plane, on one side, off the part clipped to the box alone; any other cut into its pieces
// exactly. The two give the same order and the same cuts: every hard, crown and broken scene from 24 views and 100
// random scenes, read both ways (a courtyard's tree, its foot on the near wall's top from 0° at 45°, the wall meeting
// its box in a sliver the exact cut does not find, among them). And on Lidcombe's Kingfisher deck, the first six
// drawings, no more than a tenth of the parts are cut into their pieces: read all exactly, Lidcombe's four decks drew
// in 92 s, read so in 47 s)
{
  let views = 0, reads = 0, exactReads = 0;
  const regionArea = (rg: Region | null) => (rg ?? []).reduce((t, pg) => t + pg.reduce((u, ring, j) => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return u + (j ? -1 : 1) * Math.abs(a / 2); }, 0), 0);
  const same = (sc: Scene, cam: Cam, label: string) => {
    const { stands } = laid(sc, cam), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), q = standingOrder(stands, v), x = standingOrder(stands, v, { exact: true });
    views++; reads += q.stats.reads; exactReads += q.stats.exactReads;
    check(`${label}: read quick or exact, the same order`, q.order.join() === x.order.join(), `${q.order.join()} against ${x.order.join()}`);
    for (let i = 0; i < stands.length; i++) {
      const d = !!q.hide[i] !== !!x.hide[i] ? Infinity : q.hide[i] ? Math.abs(regionArea(polyclip.xor(q.hide[i] as never, x.hide[i] as never) as unknown as Region)) : 0;
      check(`${label}: read quick or exact, ${stands[i].tag ?? i} cut the same`, d <= 1e-9, `${d} m² between the two cuts`);
    }
  };
  for (const sc of [...hardScenes(), ...crownScenes(), ...breakScenes()]) for (const el of EL) for (const az of AZ) same(sc, camOf(az, el), `${sc.name} from ${az}° at ${el}°`);
  for (let seed = 1; seed <= 100; seed++) { const rnd = seeded(seed * 104729); same(fuzzScene(seed), camOf(rnd() * 360, EL[Math.floor(rnd() * 3)]), `fuzz seed ${seed}`); }
  check('read quick or exact: some parts read each way', reads > exactReads && exactReads > 0, `${exactReads} of ${reads} read exactly`);
  const fx = unpack(readFileSync(join(here, 'fixtures', 'overlap', 'lidcombe.json.gz'))), drawn = fx.calls.filter((c) => c.theme === 'kingfisher').slice(0, 6);
  let deckReads = 0, deckExact = 0;
  for (const call of drawn) { const { rec } = drawCall(call); deckReads += rec.stats?.reads ?? 0; deckExact += rec.stats?.exactReads ?? 0; }
  check('Lidcombe\'s Kingfisher deck: no more than a tenth of the parts read exactly', deckReads > 1000 && deckExact <= deckReads / 10, `${deckExact} of ${deckReads}`);
  console.log(`a solid's regions against a picture's box, read quick or exact: the same order and cuts from ${views} views (${exactReads} of ${reads} parts read exactly); Lidcombe's Kingfisher deck, ${drawn.length} drawings, ${deckExact} of ${deckReads}`);
}
const tHard = Date.now() - t00;
for (let seed = 1; seed <= 300; seed++) {
  const sc = fuzzScene(seed), rnd = seeded(seed * 7919);
  solve(sc, camOf(rnd() * 360, EL[Math.floor(rnd() * 3)]), 80, `fuzz seed ${seed}`);
}
check('no cut failed', clipFailures === 0, `${clipFailures}`);
check('no shape refused before a cut', refused === 0, `${refused}`);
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

// ---------- what is kept from one drawing for the next changes nothing ----------
// (The module keeps what it works out for a thing seen in a view for the next drawing in that view (occlusion.ts,
// `keptFor`, `clip`): a deck draws its town from one eye again and again. Each hard scene from three eyes (two from
// one side at two heights, one from the other side), and its variants (every other thing left out; each thing's first
// block made glass, or solid; every block a metre higher), ordered in turn, the eyes one after another, in one order
// and in the reverse, is the same to the last bit as the same ordered from nothing: its order, cuts, boxes, fronts,
// creases and counts, what it finds nearest over a grid of the paper, and what it says covers each corner of each
// thing's first block at its top. So is a tree moved a step along the line of sight, its box on the paper kept. Each
// eye, its variants and their orders made from nothing are kept for a failure forced in the middle of a run, below.)
const whole = (o: Ordered, st: Stand[]) => {
  const bbs = o.boxes.filter((b): b is BB => !!b), all = bbs.reduce((t, b) => ({ x0: Math.min(t.x0, b.x0), y0: Math.min(t.y0, b.y0), x1: Math.max(t.x1, b.x1), y1: Math.max(t.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const near: number[] = [], covered: (boolean | number[])[] = [];
  if (bbs.length) for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) near.push(o.nearestAt(all.x0 + ((all.x1 - all.x0) * i) / 24, all.y0 + ((all.y1 - all.y0) * j) / 24));
  st.forEach((th, i) => { const bk = th.blocks?.[0]; if (bk) for (const p of bk.rings[0]) covered.push(o.hides(p, bk.z1, [i]), o.covers(p, bk.z1)); });
  return keyOf([o.order, o.hide, o.boxes, o.front, o.creases, o.stats, near, covered]);
};
const allEyes: { name: string; v: View; variants: [string, Stand[]][]; fresh: string[] }[] = [];
{
  const t2 = Date.now();
  let orders = 0;
  const differ: string[] = [];
  for (const sc of hardScenes()) {
    // (three eyes, drawn in turn: two from one side, at two heights, and one from the other side)
    const eyes = ([[30, 30], [30, 45], [210, 30]] as const).map(([az, el]) => {
      const cam = camOf(az, el), v = viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE), st = laid(sc, cam).stands;
      const blocksBy = (f: (bk: Block, k: number) => Block): Stand[] => st.map((th) => (th.blocks ? { ...th, blocks: th.blocks.map(f) } : th));
      const variants: [string, Stand[]][] = [
        ['as it is', st],
        ['every other thing left out', st.filter((_, i) => i % 2 === 0)],
        ["each thing's first block glass, or solid", blocksBy((bk, k) => (k ? bk : { ...bk, glass: !bk.glass }))],
        ['every block a metre higher', blocksBy((bk) => ({ ...bk, z1: bk.z1 + 1 }))],
      ];
      return { name: `${sc.name} from ${az}° at ${el}°`, v, variants, fresh: variants.map(([, s]) => { forgetKept(); return whole(standingOrder(s, v), s); }) };
    });
    allEyes.push(...eyes);
    for (const seq of [[0, 1, 2, 3, 0], [3, 2, 1, 0, 3]]) {
      forgetKept();
      for (const k of seq) for (const e of eyes) {
        orders++;
        if (whole(standingOrder(e.variants[k][1], e.v), e.variants[k][1]) !== e.fresh[k]) differ.push(`${e.name}, ${e.variants[k][0]}, ordered after others`);
      }
    }
  }
  // (and a tree's foot moved a step along the line of sight, its box, crown and stem on the paper kept to the last bit:
  // its plane across a thin block where it stands in it, clear in front of it a step nearer)
  {
    const v = viewOfAffine(1, 0.5, -1, 0.5, 1), at = (x: number, y: number) => -(x + y) / Math.SQRT2;
    const slab: Stand = { blocks: [{ rings: [[{ x: 2.75, y: 2.75 }, { x: 4.75, y: 0.75 }, { x: 5.25, y: 1.25 }, { x: 3.25, y: 3.25 }]], z0: 0, z1: 2 }], key: at(4, 2), pen: 0.05 };
    const tree = (x: number, y: number, top: number, below: number, crown: number): Stand => ({ card: { p: { x, y }, half: 1, top, below, crown, stem: 0.25 }, key: at(x, y), pen: 0.05 });
    const variants: [string, Stand[]][] = [['a tree clear in front of a thin block', [slab, tree(5, 3, 4, 0, 2)]], ['the same tree a step farther, in the block, its box kept', [slab, tree(4, 2, 3, 1, 1)]]];
    const fresh = variants.map(([, s]) => { forgetKept(); return whole(standingOrder(s, v), s); });
    check('a tree a step farther, its box kept, is ordered otherwise', fresh[0] !== fresh[1]);
    for (const seq of [[0, 1, 0], [1, 0, 1]]) {
      forgetKept();
      for (const k of seq) {
        orders++;
        if (whole(standingOrder(variants[k][1], v), variants[k][1]) !== fresh[k]) differ.push(`${variants[k][0]}, ordered after others`);
      }
    }
  }
  forgetKept();
  check('what is kept from one drawing for the next changes nothing', !differ.length, `${differ.length} of ${orders} orders not as made from nothing: ${differ.slice(0, 4).join('; ')}`);
  console.log(`kept from one drawing for the next: ${orders} orders, each after others in its view, ${orders - differ.length} the same as made from nothing (${((Date.now() - t2) / 1000).toFixed(1)} s)`);
}

// ---------- the planting run together changes no pixel ----------
{
  let trials = 0, joined = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = seeded(seed * 31), n = 10 + Math.floor(rnd() * 30), kinds = ['tuft', 'fence', 'shrub0', 'shrub1', null];
    const ents = Array.from({ length: n }, (_, i) => { const x = rnd() * 20, y = rnd() * 20, w = 0.5 + rnd() * 2, h = 0.5 + rnd() * 2; return { kind: kinds[Math.floor(rnd() * kinds.length)], bb: { x0: x, y0: y, x1: x + w, y1: y + h } as BB, id: i }; });
    const groups = batchRuns(ents, 0.05);
    joined += n - groups.length;
    // (a pixel: what colour is on top; a plant's fill white (none for a tuft or a fence), its line its kind's; anything alone its own)
    const fillOf = (e: (typeof ents)[number]) => (e.kind === 'tuft' || e.kind === 'fence' ? null : e.kind ? 'white' : `fill${e.id}`), lineOf = (e: (typeof ents)[number]) => (e.kind ? `line-${e.kind}` : `line${e.id}`);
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
  // (the fixture keeps the weight the floors manner gave the town, Kingfisher's 1.5: the lines as drawn are weight 1)
  check('the fixture\'s Kingfisher town kept at the floors manner\'s weight', call.scene.weight === 1.5, `${call.scene.weight}`);
  const one = hidden(1), wide = hidden(1.5);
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

// ---------- a dimension run on just inside the wall that faces the eye ----------
// (a dimension in the air measured to a tier's corner, its line run on past its tick into the tier a few degrees off
// the wall that faces the eye, a hair inside it, as Lidcombe's Kingfisher reshaped floors page drew its 8.1 m: the
// run on is behind that wall all along, so the wall hides all of its stroke, cut along the corner, the edge drawn.
// Each track read at its own point at the line's height, the wall stood nearer than the upper tracks and behind the
// lower ones, and the stroke was cut lengthwise on the wall's face, where nothing is drawn. From 24 views)
{
  const toward = (Math.PI / 180) * 3, sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], hw = 0.12, k = 2;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), label = `from ${az + 10}° at ${el}°`, X = (p: XY) => p.x * cam.r.x + p.y * cam.r.y;
    const o = standingOrder([{ blocks: [{ rings: [sq], z0: 0, z1: 6 }], key: 5 * cam.d.x + 5 * cam.d.y, pen: 0.03, tag: 'tier0' }], viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE));
    // (the corner farthest left on the paper, and of its two walls the one that faces the eye, run along from it)
    const c = sq.reduce((b, p, i) => (X(p) < X(sq[b]) ? i : b), 0), C = sq[c], nxt = sq[(c + 1) % 4], prv = sq[(c + 3) % 4];
    const faces = (a: XY, b: XY) => (b.y - a.y) * -cam.d.x + -(b.x - a.x) * -cam.d.y > 0;
    const far = faces(C, nxt) ? nxt : prv, l = Math.hypot(far.x - C.x, far.y - C.y), e = { x: (far.x - C.x) / l, y: (far.y - C.y) / l };
    const m0 = { x: -e.y, y: e.x }, m = m0.x * (5 - C.x) + m0.y * (5 - C.y) > 0 ? m0 : { x: e.y, y: -e.x };
    const L = (s: number): XY => ({ x: C.x + e.x * s + m.x * s * Math.tan(toward), y: C.y + e.y * s + m.y * s * Math.tan(toward) }), z = 3;
    const at = { d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE, k, ox: 0, oy: 0 }, P = (p: XY): [number, number] => [X(p) * k, -(p.x * cam.d.x + p.y * cam.d.y) * cam.sinE * k - z * cam.cosE * k];
    const clip = floorNoteCuts([{ a: L(-1), za: z, b: L(0.52), zb: z, hw, piece: 0, group: 0, of: 'dim' }], o, at).get(0);
    const rings = (clip ?? '').split('M').slice(1).map((s) => s.replace(/Z.*$/, '').split('L').map((q) => q.split(',').map(Number) as [number, number]));
    const A = P(L(-1)), B = P(L(0.52)), len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = [-(B[1] - A[1]) / len, (B[0] - A[0]) / len], cx = P(C)[0];
    const wrong: string[] = [];
    for (const s of [-0.8, -0.5, -0.2, 0.1, 0.2, 0.3, 0.4]) for (const f of [-0.9, -0.5, 0, 0.5, 0.9]) {
      const v = P(L(s)), q: [number, number] = [v[0] + n[0] * f * hw, v[1] + n[1] * f * hw];
      if (Math.abs(q[0] - cx) < 0.03) continue;
      const shown = !!clip && inRings(q[0], q[1], rings), want = q[0] < cx;
      if (shown !== want) wrong.push(`${s} m along, ${f} across: ${shown ? 'shown' : 'hidden'}`);
    }
    check(`a dimension run on just inside the wall that faces the eye: its stroke hidden whole past the corner, seen whole before it (${label})`, !wrong.length, wrong.slice(0, 4).join('; '));
  }
}

// ---------- a line crossed by a nearer one ----------
// (a dimension's tick crossed on the paper by a lift line nearer the eye, as on Lidcombe's affordable housing bonus
// floors in the overlap fixtures: the tick is cut where the lift's ink lies over it, along the lift's edges, the lines
// drawn. Cut across a gap as wide again as the tick's own half width each side, the lift's ink did not reach the cut's
// edges and what stood behind the tick showed in the gap: its edges ran where nothing is drawn (0.35 mm) and a
// building was painted over the tick (0.06 mm²). From 24 views)
{
  const k = 2, hwF = 0.24, hwN = 0.07;
  let n = 0;
  for (const az of AZ) for (const el of EL) {
    const cam = camOf(az + 10, el), label = `from ${az + 10}° at ${el}°`, rOff = 0.1237 + 0.0113 * n++;
    const o = standingOrder([{ blocks: [{ rings: [[{ x: 40, y: 40 }, { x: 44, y: 40 }, { x: 44, y: 44 }, { x: 40, y: 44 }]], z0: 0, z1: 3 }], key: 42 * cam.d.x + 42 * cam.d.y, pen: 0.03 }], viewOfCamera(cam.d, cam.r, cam.sinE, cam.cosE));
    const P = (p: XY, z: number): [number, number] => [(p.x * cam.r.x + p.y * cam.r.y) * k, -((p.x * cam.d.x + p.y * cam.d.y) * cam.sinE + z * cam.cosE) * k];
    // (the tick across the paper at 3 m, slanting a little; the lift upright 2 m nearer the eye than its middle, a little
    // aside of it, each view by a little more, so its ink's edges fall between hundredths of the paper's unit; crossing
    // the tick higher)
    const u = { x: cam.r.x * 0.97 + cam.d.x * 0.24, y: cam.r.y * 0.97 + cam.d.y * 0.24 }, F = { x: 0, y: 0 }, G = { x: -cam.d.x * 2 + cam.r.x * rOff, y: -cam.d.y * 2 + cam.r.y * rOff };
    const tick = { a: { x: F.x - u.x, y: F.y - u.y }, za: 3, b: { x: F.x + u.x, y: F.y + u.y }, zb: 3, hw: hwF, piece: 0, group: 0, of: 'tick' as const };
    const lift = { a: G, za: 0, b: G, zb: 12, hw: hwN, piece: 1, group: 1, of: 'lift' as const };
    const clip = floorNoteCuts([tick, lift], o, { d: cam.d, r: cam.r, sinE: cam.sinE, cosE: cam.cosE, k, ox: 0, oy: 0 }).get(0);
    const rings = (clip ?? '').split('M').slice(1).map((s) => s.replace(/Z.*$/, '').split('L').map((q) => q.split(',').map(Number) as [number, number]));
    const A = P(tick.a, 3), B = P(tick.b, 3), len = Math.hypot(B[0] - A[0], B[1] - A[1]), ut = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], nt = [-ut[1], ut[0]], lx = P(G, 0)[0];
    const wrong: string[] = [];
    for (let s = 0.05; s < len - 0.05; s += 0.02) for (const f of [-0.8, 0, 0.8]) {
      const q: [number, number] = [A[0] + ut[0] * s + nt[0] * f * hwF, A[1] + ut[1] * s + nt[1] * f * hwF], off = Math.abs(q[0] - lx);
      const shown = !clip || inRings(q[0], q[1], rings);
      if (off > hwN + 0.04 && !shown) wrong.push(`${off.toFixed(2)} off the lift's middle: hidden`);
      if (off < hwN - 0.03 && shown) wrong.push(`${off.toFixed(2)} off the lift's middle: shown`);
    }
    // (and to the very edges of the lift's ink, as the cut is written, to a hundredth of the paper's unit: a hair inside
    // either edge, on each track, hidden. Cut to the ink's edges exactly, the cut as written fell up to half a hundredth
    // short of one, and the dimension was painted over the lift's ink there: Lidcombe's Flamingo floors, an 11.4 m
    // dimension over a lift's line in three drawings, 0.06 mm² each)
    for (const f of [-0.8, 0, 0.8]) for (const sg of [-1, 1]) {
      const x = lx + sg * (hwN - 0.001), s = (x - A[0] - nt[0] * f * hwF) / ut[0], q: [number, number] = [A[0] + ut[0] * s + nt[0] * f * hwF, A[1] + ut[1] * s + nt[1] * f * hwF];
      if (!clip || inRings(q[0], q[1], rings)) wrong.push(`a hair inside the lift's ink, ${sg < 0 ? 'left' : 'right'}, track ${f}: shown`);
    }
    check(`a tick crossed by a lift nearer the eye: cut under the lift's ink alone (${label})`, !!clip && !wrong.length, `${clip ? '' : 'not cut; '}${wrong.slice(0, 4).join('; ')}`);
  }
}

// (finite slivers a hair off a grid, which the clipping cannot finish: the box (-1, -1)..(2, 2) less them fails,
// "Unable to complete output ring")
const SLIVERS: Region = [
  [[[0.7499999999999996, 1.0000000000000002], [0.7499999999999996, 3.556455973794897e-16], [0.5, 3.183477226730193e-16], [0.24999999999999972, 8.526426580979685e-17], [0.7499999999999996, 1.0000000000000002]]],
  [[[0.2500000000000004, -1.639291940554647e-16], [0.4999999999999998, 0.2500000000000002], [1.0000000000000002, 0.24999999999999986], [0.2500000000000004, -1.639291940554647e-16]]],
  [[[0.7500000000000003, 0.5000000000000001], [1.0000000000000004, 0.7500000000000004], [0.7500000000000004, 0.25000000000000033], [0.7500000000000003, 0.5000000000000001]]],
];

// A shape with a point that is not finite (NaN, or infinite: a thing's own numbers wrong) is refused before the cut,
// never handed to the clipping, which fails on it or, given it, draws nonsense: here a thing's clip given a hidden
// region with a NaN point, and a piece's lines whose width is NaN (their strips and their box worked out of it), each
// were handed over, the clipping failed ("Tried to create degenerate segment at [NaN, 0]") and the thing was left
// whole. Each shape is refused instead, counted as refused, not as a cut that failed, the first told on the console,
// and the cut made of the rest: as made without it. A cut the clipping itself cannot make (slivers a hair off a grid,
// which it cannot finish) is counted where it is asked, the first told, and the thing left whole. A drawing reports
// each count's rise (stats.clipFailures, stats.refused), and a check fails on any.
{
  check('no cut failed and no shape refused anywhere above', failedCuts() === 0 && refusedShapes() === 0, `${failedCuts()} failed, ${refusedShapes()} refused`);
  const told: string[] = [], warn = console.warn;
  console.warn = (...a: unknown[]) => { told.push(a.join(' ')); };
  try {
    const svg = '<path d="M0,0L1,1"/>', box: BB = { x0: -1, y0: -1, x1: 2, y1: 2 }, sq: Region = [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]];
    const bad: [string, Region][] = [
      ['a NaN first point', [[[[NaN, 0], [1, 1], [0, 1], [NaN, 0]]]]],
      ['a NaN point within', [[[[0.2, 0.2], [0.8, NaN], [0.8, 0.8], [0.2, 0.2]]]]],
      ['an infinite point', [[[[0.2, 0.2], [Infinity, 0.5], [0.8, 0.8], [0.2, 0.2]]]]],
      ['a hole with a point -Infinity', [[[[-0.5, -0.5], [1.5, -0.5], [1.5, 1.5], [-0.5, 1.5], [-0.5, -0.5]], [[0.2, 0.2], [0.2, -Infinity], [0.4, 0.4], [0.2, 0.2]]]]],
    ];
    for (const [what, b] of bad) {
      const f0 = failedCuts(), r0 = refusedShapes(), alone = wrapCut(svg, b, box, 'axo-cut-test-0'), withSq = clipOf([...b, ...sq], box), sqAlone = clipOf(sq, box);
      check(`a thing's clip given a shape with ${what}: refused, not handed to the clipping, the cut made of the rest`, alone === svg && !!withSq && withSq.d === sqAlone?.d && failedCuts() === f0 && refusedShapes() - r0 === 2, `${alone === svg ? '' : 'cut by it; '}${withSq?.d === sqAlone?.d ? '' : `with a square: ${withSq?.d}, the square alone: ${sqAlone?.d}; `}${failedCuts() - f0} failed, ${refusedShapes() - r0} refused`);
    }
    {
      const f0 = failedCuts(), r0 = refusedShapes(), ln = (x: number) => ({ a: { x, y: 0 }, za: 0, b: { x, y: 1 }, zb: 0, hw: NaN, piece: 0 });
      const cuts = pieceCuts(() => true, [ln(0), ln(1)], (p, z) => [p.x, -p.y - z], 0.1);
      check("a piece's lines with a width not finite: their strips and box refused, not handed to the clipping, no cut", !cuts.size && failedCuts() === f0 && refusedShapes() > r0, `${cuts.size} cut, ${failedCuts() - f0} failed, ${refusedShapes() - r0} refused`);
    }
    {
      const f0 = failedCuts(), r0 = refusedShapes();
      const out = wrapCut(svg, SLIVERS, box, 'axo-cut-test-1');
      check("a thing's clip the clipping cannot make: the thing whole, and counted", out === svg && failedCuts() - f0 === 1 && refusedShapes() === r0, `${failedCuts() - f0} failed, ${refusedShapes() - r0} refused`);
    }
  } finally { console.warn = warn; }
  check('the first shape refused told, and the first cut that failed', told.length === 2 && /^occlusion: a shape with a point that is not finite \(NaN, 0\) refused before a cut$/.test(told[0]) && /^occlusion: a thing's clip could not be made, the thing left whole \(Unable to complete output ring/.test(told[1]), told.join(' | '));
  console.log(`shapes with a point not finite: ${refusedShapes()} refused before a cut, none handed to the clipping; ${failedCuts()} cut the clipping could not make, forced, the thing left whole`);
}

// ---------- a failure in the middle of a run changes nothing drawn after it ----------
// (The hard scenes' eyes and their variants, as above, each ordered again with a failure forced before it: by turns
// a cut the clipping cannot make, asked through the engine (a thing's clip of the slivers, the thing left whole), a
// shape refused before a cut (a NaN point), and the clipping failing on its own (polyclip-ts asked directly, the
// module the engine asks: the box less the slivers). The clipping carries nothing from one operation to the next, a
// failed one or not: no precision is set, so its snapping holds nothing (and the reset at the end of an operation
// that gets so far makes a fresh state and keeps none). The engine keeps no cut that failed, none that refused a
// shape, and nothing worked out while one fails or is refused. So each order, made from what was kept before the
// failure or worked out after it (all kept let go before each), is the same to the last bit as the one made from
// nothing above, before any cut in this run failed; and each failure forced again fails, or is refused, and is
// counted, again.)
{
  const t3 = Date.now();
  let forced = 0, uncounted = 0, orders = 0;
  const differ: string[] = [], box: BB = { x0: -1, y0: -1, x1: 2, y1: 2 }, warn = console.warn;
  const force = () => {
    const k = forced++, f0 = failedCuts(), r0 = refusedShapes();
    if (k % 3 === 0) { if (wrapCut('<path/>', SLIVERS, box, 'axo-cut-test-f') !== '<path/>' || failedCuts() - f0 !== 1) uncounted++; }
    else if (k % 3 === 1) { if (wrapCut('<path/>', [[[[NaN, 0], [1, 1], [0, 1], [NaN, 0]]]], box, 'axo-cut-test-f') !== '<path/>' || refusedShapes() - r0 !== 1 || failedCuts() !== f0) uncounted++; }
    else { try { polyclip.difference([[[[-1, -1], [2, -1], [2, 2], [-1, 2], [-1, -1]]]] as never, SLIVERS as never); uncounted++; } catch { /* (it fails, as it must) */ } }
  };
  console.warn = () => {};
  try {
    for (const fromNothing of [false, true]) {
      forgetKept();
      for (const k of [0, 1, 2, 3, 0]) for (const e of allEyes) {
        if (fromNothing) forgetKept();
        force();
        orders++;
        if (whole(standingOrder(e.variants[k][1], e.v), e.variants[k][1]) !== e.fresh[k]) differ.push(`${e.name}, ${e.variants[k][0]}, ${fromNothing ? 'all kept let go' : 'what was kept before kept'}`);
      }
    }
  } finally { console.warn = warn; }
  forgetKept();
  check('a failure forced in the middle of a run: every order after it as made from nothing', !differ.length, `${differ.length} of ${orders} not: ${differ.slice(0, 4).join('; ')}`);
  check('a failure forced again fails, or is refused, and is counted, again', !uncounted, `${uncounted} of ${forced} not`);
  console.log(`a failure forced in the middle of a run: ${orders} orders, each after one (a cut the clipping cannot make, a shape refused, the clipping failing on its own), ${orders - differ.length} the same as made from nothing before any failed (${((Date.now() - t3) / 1000).toFixed(1)} s)`);
}

console.log(`${((Date.now() - t00) / 1000).toFixed(1)} s in all`);
if (failures.length) {
  console.error(`${failures.length} occlusion check(s) failed:\n  ${failures.slice(0, 40).join('\n  ')}`);
  process.exit(1);
}
console.log('what stands in front is painted in front: every check passed');
