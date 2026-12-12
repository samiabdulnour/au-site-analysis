/* The 3D drawings of three sites' feasibility decks, drawn again from their own scenes and checked point by point:
 * what truly stands in front against what was painted in front (test/overlap/oracle.ts).
 *
 * Z. 2026-12, of a tree in the notch of an L-shaped neighbour drawn over the wing in front of it: "the tree here is
 * wrong. the overlaing issues. please try to solve it once for all. its reaccuring".
 *
 * The scenes are the decks' own (test/fixtures/overlap/<site>.json.gz, made by scripts/overlap_fixtures.ts): every
 * drawAxonometric call of Lidcombe's, Manly's and Maroubra's Kingfisher decks (the massing pages, the town under each
 * floors page, the sun eye towns) and of Lidcombe's in Flamingo, Heron and Canary, with what each floors page drew
 * over its town, and the solar page's small axonometries, each option's tiers as their solids. Each is drawn again in its style and checked on a grid a quarter of a millimetre apart (Heron and
 * Canary half a millimetre), a tree's crown stood upright at its foot as the drawing stands it; the Kingfisher decks
 * once more with each crown a ball, for the record.
 *
 * Kingfisher's decks are the gate, at zero: no drawing of theirs may paint a thing that stands behind over one that
 * stands in front of it, of two points of the grid or more (a building, a vehicle, a tree, a figure, a hedge, a shrub
 * or a tuft, two buildings that run into each other; and what the floors page writes over its town, a dimension's
 * line, tick or figure, a witness or a lift line, a tier's number, each cut where the town hides it as the page cuts
 * it, made again against the town as drawn now); a crown that runs into a solid (a tangled pair: neither can be wholly
 * in front) must be drawn whole on its trunk's side, and is listed and held to the baseline, pair by pair and in all;
 * a neighbour's future's glass must lie over all it stands in front of and over nothing that stands before it (over a
 * picture, which it is painted once over or once under, wrong over no more than the smaller of the two); no farther
 * face of a building is painted over a nearer one; no cut fails. A point within the half width of the firmest line of
 * the edge of a cut is not counted: the line of what stands in front covers it there, and the check has no lines; nor
 * one of a solid painted over what stands before it, within that of its cut's edge and within its own line (half the
 * widest stroke it draws, and 0.02 mm) of its own drawn edge, where its cut is held back for that line (a party
 * wall's, Lidcombe's #87 under its roof's far edge); its fill past its line is counted. Flamingo's,
 * Heron's and Canary's decks are held to today's faults (test/overlap/baseline.json): the check fails only where a
 * page gets worse, a pair wrongly overlapped that was not, or one grown. A Kingfisher deck's drawings may not grow or
 * shrink by more than 2% in bytes. And always: every thing the order stands is in the drawing's record (one not drawn,
 * all its cut leaves of it outside the frame, kept unseen, none of it in the frame), no two cuts of a drawing share an
 * id, no cut is made for a thing outside the frame, a picture stood on a card lies within it, and each drawing's SVG
 * is the same, byte for byte, drawn with the check's sink open (its record kept) or not (as a deck is drawn); every
 * hill of Flamingo's busy ground that is drawn is in the record too, and no hill or fence is painted over the other
 * where that one stands in front, at any point of the grid; nothing scattered over the ground (a hill, a tuft, a bush,
 * an animal or a bird in flight of Flamingo's; a shrub or a tuft of Kingfisher's) is drawn with less than half of the
 * box it takes as drawn in the frame (test/overlap/scattered.ts reads them off the SVG).
 *
 * Where each cut runs, against what is drawn (test/overlap/seams.ts): a picture, and anything else cut, may be cut
 * only along a line that is drawn (an edge of what hides it, or the frame); never along a card's plane meeting a wall
 * or a roof, a seam between convex pieces, or any other line drawn nowhere. Read for every deck's drawings, the floors
 * pages' lines and the solar page's axonometries: the stretches of cut drawn nowhere by their cause, the cut things
 * they cut. Held on Kingfisher's decks at zero for a picture, whatever the cause, and for anything cut by a cause of
 * the order's own making (a card's plane on a wall or a roof, a seam between convex pieces, a cut that breaks a ring
 * of rules); every other stretch, on every deck, held to the baseline stretch by stretch, none new and none longer. On
 * Kingfisher's decks those are four: a dimension's tick at Lidcombe's floors page's tier (g, 0.35 mm) and Maroubra's
 * three of a future's glass cut against a building where the two stand apart (e and h, 5.65 mm). The creases where a
 * neighbour's future's glass runs into a building (f, Maroubra's 66 stretches, 470.1 mm, before) are drawn, in the
 * glass's own line (render/occlusion.ts, `creases`), and read as drawn: a cut along a line of the thing's own. So is
 * Lidcombe's crease where two buildings run into each other at a corner they share (f, 2.3 mm, before): the one's
 * own corner, drawn. The check is proved first on
 * made-up scenes (test/overlap/sceneRecord.ts): a crown whose card meets an oblique wall, cut flat by a hand-made cut,
 * flagged; the same crown as the order takes it (whole, on its trunk's side), and cut along the wall's drawn outline,
 * not; the user's notch from eight sides at three heights, its tree cut along the near wing's drawn edges, not.
 *
 *   npx tsx test/overlap-decks.mts                    the check
 *   npx tsx test/overlap-decks.mts --update           writes today's faults as the baseline
 *   npx tsx test/overlap-decks.mts --only lidcombe/kingfisher --near 146.7,209.7,6     one spot, its pairs listed
 *   npx tsx test/overlap-decks.mts --seams            every stretch of cut drawn nowhere listed, with the census
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unpack, drawCall, floorsOf, type Fixture } from './overlap/fixture.js';
import { checkDrawing, cardsHold, type CrownModel, type DrawingReport } from './overlap/oracle.js';
import type { Ordered } from '../src/render/occlusion.js';
import type { AxoRecord } from '../src/render/audit.js';
import { solarStanding } from '../src/render/feasibilitySolar.js';
import { seamsOf, SEAM_CLASSES, type Seam, type SeamClass } from './overlap/seams.js';
import { sceneRecord, camOf } from './overlap/sceneRecord.js';
import { hardScenes, type Scene } from './overlap/scenes.js';
import { scatteredIn } from './overlap/scattered.js';
import { FRAME_READS } from '../src/render/axonometric.js';
import { clipOf, type Region } from '../src/render/occlusion.js';
import type { XY } from '../src/lib/geo.js';
import * as polyclip from 'polyclip-ts';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name: string) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] : undefined; };
const UPDATE = argv.includes('--update'), ONLY = opt('only'), NEAR = opt('near')?.split(',').map(Number) as [number, number, number] | undefined, SEAMS = argv.includes('--seams');
const BASELINE = join(here, 'overlap', 'baseline.json');

/**
 * The decks checked: the gate (Kingfisher at the three sites), Flamingo's fences, hills and solid vehicles, Heron and
 * Canary at a coarser step. `rim`: millimetres, half the firmest line the style draws round what stands (Kingfisher's
 * town 0.42 mm, the others' silhouette 0.55 mm).
 */
const DECKS: { site: string; theme: string; step: number; rim: number; gate?: boolean }[] = [
  { site: 'lidcombe', theme: 'kingfisher', step: 0.25, rim: 0.21, gate: true },
  { site: 'manly', theme: 'kingfisher', step: 0.25, rim: 0.21, gate: true },
  { site: 'maroubra', theme: 'kingfisher', step: 0.25, rim: 0.21, gate: true },
  { site: 'lidcombe', theme: 'flamingo', step: 0.25, rim: 0.28 },
  { site: 'lidcombe', theme: 'heron', step: 0.5, rim: 0.28 },
  { site: 'lidcombe', theme: 'canary', step: 0.5, rim: 0.28 },
];
const CROWN: CrownModel = 'card';
/** A pair that grew counts once it grows by two points of the grid and a tenth. */
const grewBy = (was: number, now: number, step: number) => now > was * 1.1 + 2 * step * step + 1e-9;
/** A pair of two points of the grid or more (its area written to the hundredth). */
const twoPoints = (a: number, step: number) => a >= 1.5 * step * step;
/** A crown that runs into a solid: the one pair let off zero, where the tree is drawn whole on its trunk's side. */
const isCrown = (p: { tangled?: boolean; trunkSide?: boolean | null; class: string }) => !!p.tangled && p.trunkSide !== undefined && p.class !== 'annotation';
/** The kinds of thing drawn as a picture on a card (test/overlap/seams.ts reads each cut thing's kind). */
const PICTURES = new Set(['tree', 'person', 'bike', 'shrub', 'tuft']);
/** A stretch of cut drawn nowhere as the baseline keeps it: the drawing, the thing cut, what shows through, the cause. */
const seamKey = (key: string, sm: Seam) => `${key}\t${sm.thing} | ${sm.occluder} (${sm.cls})`;
/** A stretch longer than the baseline's: the census reads every 0.05 mm, so by more than one reading. */
const seamGrew = (was: number, now: number) => now > was + 0.05 + 1e-9;

interface DeckBase { step: number; crown: CrownModel; rim: number; bytes: number; tangledMm2?: number; drawings: Record<string, { pairs: Record<string, number>; faces: Record<string, number> }>; /** The stretches of cut drawn nowhere, by drawing, cut thing, what shows and cause: millimetres. */ seams?: Record<string, number> }
interface Baseline { v: 1; note: string; decks: Record<string, DeckBase> }
const base: Baseline | null = (() => { try { return JSON.parse(readFileSync(BASELINE, 'utf8')) as Baseline; } catch { return null; } })();

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const fixtures = new Map<string, Fixture>();
const fixtureOf = (site: string) => { if (!fixtures.has(site)) fixtures.set(site, unpack(readFileSync(join(here, 'fixtures', 'overlap', `${site}.json.gz`)))); return fixtures.get(site)!; };
const pairKey = (p: { front: string; over: string }) => `${p.front} | ${p.over}`;
const fresh: Baseline = { v: 1, note: 'Each deck\'s 3D drawings: every pair wrongly overlapped today and its area on paper (mm²), and the farther faces painted over nearer ones; and on Kingfisher\'s decks, the crowns that run into solids in all (tangledMm2). test/overlap-decks.mts fails where a page of Flamingo, Heron or Canary gets worse; Kingfisher\'s decks are held at zero, what is written on their drawings included, but for a crown that runs into a solid, held to this pair by pair and in all. Written by --update.', decks: {} };
const t00 = Date.now();

// ---------- the seams check, proved on made-up scenes ----------
{
  const t0 = Date.now(), turn = (pts: XY[], a: number, c: XY): XY[] => pts.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a), y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a) }));
  // (a block turned half a radian, 16 m by 6 and 9 high; a tree a metre out from the middle of its long side, its
  // crown 2.2 m round: from 30° above, looking along 240°, its card's plane meets that wall well inside the crown)
  const c = { x: 8, y: 3 }, ring = turn([{ x: 0, y: 0 }, { x: 16, y: 0 }, { x: 16, y: 6 }, { x: 0, y: 6 }], 0.5, c), wa = ring[2], wb = ring[3];
  const wl = Math.hypot(wb.x - wa.x, wb.y - wa.y), wn = { x: (wb.y - wa.y) / wl, y: -(wb.x - wa.x) / wl }, foot = { x: (wa.x + wb.x) / 2 + wn.x, y: (wa.y + wb.y) / 2 + wn.y };
  const oblique: Scene = { name: 'a tree a metre off an oblique wall', things: [{ tag: 'block', kind: 'building', blocks: [{ rings: [ring], z0: 0, z1: 9 }] }, { tag: 'tree', kind: 'tree', card: { p: foot, halfM: 2.2, hM: 6.2, reach: 2.2 } }] };
  const cam = camOf(240, 30), P = (p: XY, z: number) => [p.x * cam.r.x + p.y * cam.r.y, -((p.x * cam.d.x + p.y * cam.d.y) * cam.sinE + z * cam.cosE)];
  const treeOf = (rep: ReturnType<typeof seamsOf>) => rep.cuts.find((ct) => ct.kind === 'tree');
  // (as the order takes it: the crown runs into the wall, so it is taken whole on its trunk's side, cut, if at all,
  // only along the block's drawn edges; round 1 cut it flat on the card's plane, 6.6 mm drawn nowhere)
  const today = treeOf(seamsOf(sceneRecord(oblique, cam).rec));
  check('seams, proved: a crown that runs into an oblique wall, as the order takes it, cut nowhere where nothing is drawn', !today || (today.nowhereMm === 0 && today.seams.length === 0), JSON.stringify(today?.seams.map((sm) => [sm.cls, sm.lengthMm, sm.why])));
  // (by a cut of the test's own: the block's outline on the paper, grown by the pen; and the part of it on the near side
  // of the upright where the card's plane meets the wall)
  const corners = ring.flatMap((p) => [P(p, 0), P(p, 9)]), pen = 0.04;
  const grownHull = (pts: number[][]) => {
    const g = pts.flatMap(([x, y]) => Array.from({ length: 8 }, (_, i) => [x + pen * Math.cos((i * Math.PI) / 4 + Math.PI / 8) / Math.cos(Math.PI / 8), y + pen * Math.sin((i * Math.PI) / 4 + Math.PI / 8) / Math.cos(Math.PI / 8)])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo: number[][] = [], hi: number[][] = [];
    for (const p of g) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of [...g].reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    return [...lo.slice(0, -1), ...hi.slice(0, -1)];
  };
  const halfPlane = (pg: number[][], keep: (p: number[]) => number) => pg.flatMap((p, i) => { const q = pg[(i + 1) % pg.length], a = keep(p), b = keep(q), out: number[][] = a >= 0 ? [p] : []; if ((a >= 0) !== (b >= 0)) { const u = a / (a - b); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); } return out; });
  const t = foot.x * cam.d.x + foot.y * cam.d.y, da = wa.x * cam.d.x + wa.y * cam.d.y, db = wb.x * cam.d.x + wb.y * cam.d.y, u = (t - da) / (db - da), G = { x: wa.x + (wb.x - wa.x) * u, y: wa.y + (wb.y - wa.y) * u };
  const XG = P(G, 0)[0], nearSign = Math.sign((da < t ? P(wa, 0)[0] : P(wb, 0)[0]) - XG);
  const hull = grownHull(corners), flat = halfPlane(hull, (p) => (p[0] - XG) * nearSign);
  const byHand = (hidden: number[][]) => (tag: string, _h: Region | null, box: { x0: number; y0: number; x1: number; y1: number } | null) => (tag === 'tree' && box ? clipOf([[hidden.map(([x, y]) => [x, y] as [number, number])]], { x0: box.x0 - 0.2, y0: box.y0 - 0.2, x1: box.x1 + 0.2, y1: box.y1 + 0.2 })?.d ?? null : null);
  const flatCut = treeOf(seamsOf(sceneRecord(oblique, cam, { cutOf: byHand(flat) }).rec)), edgeCut = treeOf(seamsOf(sceneRecord(oblique, cam, { cutOf: byHand(hull) }).rec));
  check('seams, proved: the same crown cut flat by hand on the card\'s plane, cut drawn nowhere, the card\'s plane on a wall', !!flatCut && flatCut.nowhereMm > 2 && flatCut.seams.every((sm) => sm.cls === 'a'), JSON.stringify(flatCut?.seams.map((sm) => [sm.cls, sm.lengthMm])));
  check('seams, proved: the same crown cut by hand along the block\'s drawn outline, nothing drawn nowhere', !!edgeCut && edgeCut.shownMm > 2 && edgeCut.nowhereMm === 0, JSON.stringify(edgeCut && { shown: edgeCut.shownMm, drawn: edgeCut.drawnMm, seams: edgeCut.seams.map((sm) => [sm.cls, sm.lengthMm, sm.at]) }));
  // (the user's notch: its tree cut along the near wing's roof edge and its corner, every side and height)
  let seen = 0, views = 0;
  for (const el of [20, 30, 45]) for (let az = 0; az < 360; az += 45) {
    const rep = seamsOf(sceneRecord(hardScenes()[0], camOf(az, el)).rec), tr = treeOf(rep);
    views++;
    if (tr && tr.shownMm > 0) seen++;
    check(`seams, proved: the user's notch from ${az}° at ${el}°, nothing of it cut where nothing is drawn`, rep.seams.length === 0, JSON.stringify(rep.seams.map((sm) => [sm.thing, sm.cls, sm.lengthMm, sm.at])));
  }
  check('seams, proved: the notch tree is cut where it is seen from some side', seen >= 2, `${seen} of ${views}`);
  console.log(`the seams check, proved: a crown that runs into an oblique wall, ${today ? `${today.nowhereMm} mm drawn nowhere as the order cuts it` : 'not cut by the order'}, ${flatCut?.nowhereMm} mm drawn nowhere cut by hand on the card's plane, ${edgeCut?.nowhereMm} mm cut along the wall's outline (${edgeCut?.drawnMm} mm of it on that line); the user's notch from ${views} views, its tree's cut seen from ${seen}, nothing drawn nowhere; ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  // (each cause the gate holds at zero, by a cut of the test's own, read as it is: a tree cut along the upright through
  // a block's far corner, which no line draws, inside the block's face (c, a seam between pieces); two oblongs laid
  // across each other, each before the other somewhere, the one painted after cut along the upright through a corner of
  // the other (d, as a ring forces it, though the two run into each other: e before); the same oblong cut off where the
  // other, behind it, shows (o, its lines gone); a tree behind a block painted over by the block's fill with no line round
  // it (p), and with one, nothing)
  const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const byTag = (who: string, hidden: number[][]) => (tag: string, _h: Region | null, box: { x0: number; y0: number; x1: number; y1: number } | null) => (tag === who && box ? clipOf([[hidden.map(([x, y]) => [x, y] as [number, number])]], { x0: box.x0 - 0.2, y0: box.y0 - 0.2, x1: box.x1 + 0.2, y1: box.y1 + 0.2 })?.d ?? null : null);
  const paperOf = (cm: ReturnType<typeof camOf>) => (p: XY, z: number) => [p.x * cm.r.x + p.y * cm.r.y, -((p.x * cm.d.x + p.y * cm.d.y) * cm.sinE + z * cm.cosE)];
  const cornersOf = (Pc: (p: XY, z: number) => number[], rg: XY[], z1: number) => rg.flatMap((p) => [Pc(p, 0), Pc(p, z1)]);
  const classesOf = (rep: ReturnType<typeof seamsOf>) => rep.seams.map((sm) => `${sm.cls} ${sm.lengthMm}`);
  {
    const cm = camOf(200, 30), Pc = paperOf(cm), blk = rect(0, 0, 16, 6);
    const sc: Scene = { name: 'a tree before a block, cut along its far corner', things: [{ tag: 'block', kind: 'building', blocks: [{ rings: [blk], z0: 0, z1: 9 }] }, { tag: 'tree', kind: 'tree', card: { p: { x: 8 - 9 * cm.d.x, y: 3 - 9 * cm.d.y }, halfM: 2.2, hM: 8, reach: 2.2 } }] };
    const far = Pc({ x: 0, y: 0 }, 0)[0], rep = seamsOf(sceneRecord(sc, cm, { cutOf: byTag('tree', halfPlane(grownHull(cornersOf(Pc, blk, 9)), (p) => p[0] - far)) }).rec);
    check('seams, proved: a tree cut by hand along the upright through a block\'s far corner, inside its face, a seam (c)', rep.seams.length > 0 && rep.seams.every((sm) => sm.cls === 'c'), JSON.stringify(classesOf(rep)));
    console.log(`  a tree cut along a block's far corner: ${classesOf(rep).join(', ')}`);
  }
  {
    const cm = camOf(240, 30), Pc = paperOf(cm), ra = rect(-8, -1.5, 8, 1.5), rb = rect(-1.5, -8, 1.5, 8);
    const sc: Scene = { name: 'two oblongs laid across each other', things: [{ tag: 'a', kind: 'building', blocks: [{ rings: [ra], z0: 0, z1: 6 }] }, { tag: 'b', kind: 'building', blocks: [{ rings: [rb], z0: 0, z1: 9 }] }] };
    const order = sceneRecord(sc, cm).tags.join(), hullA = grownHull(cornersOf(Pc, ra, 6));
    const ring = seamsOf(sceneRecord(sc, cm, { cutOf: byTag('b', halfPlane(hullA, (p) => Pc({ x: -1.5, y: -8 }, 0)[0] - p[0])) }).rec);
    check('seams, proved: two oblongs across each other, the one painted after cut by hand along an upright through a corner, a ring forced (d)', order === 'a,b' && ring.seams.length > 0 && ring.seams.every((sm) => sm.cls === 'd'), `${order}: ${JSON.stringify(classesOf(ring))}`);
    const off = seamsOf(sceneRecord(sc, cm, { cutOf: byTag('b', halfPlane(hullA, (p) => Pc({ x: -8, y: -1.5 }, 0)[0] - p[0])) }).rec);
    check('seams, proved: the same oblong cut by hand where the other, behind it, shows: its lines gone (o)', off.seams.some((sm) => sm.cls === 'o') && off.seams.every((sm) => sm.cls === 'o'), JSON.stringify(classesOf(off)));
    console.log(`  two oblongs across each other (${order}), the one after cut along a corner: ${classesOf(ring).join(', ')}; cut where the other shows behind it: ${classesOf(off).join(', ')}`);
  }
  {
    const cm = camOf(200, 30), blk = rect(0, 0, 16, 6);
    const sc: Scene = { name: 'a tree behind a block', things: [{ tag: 'block', kind: 'building', blocks: [{ rings: [blk], z0: 0, z1: 9 }] }, { tag: 'tree', kind: 'tree', card: { p: { x: 8 + 9 * cm.d.x, y: 3 + 9 * cm.d.y }, halfM: 2.6, hM: 15, reach: 2.6 } }] };
    const drawn = sceneRecord(sc, cm), lined = seamsOf(drawn.rec);
    const bare = structuredClone(drawn.rec);
    for (const it of bare.items) if (it.kind === 'prisms') it.drawn = it.drawn!.replace(/ stroke="[^"]*" stroke-width="[^"]*" stroke-linejoin="round"/g, '');
    const over = seamsOf(bare);
    check('seams, proved: a tree behind a block, painted over by the block drawn in its line, nothing', drawn.tags.join() === 'tree,block' && lined.seams.length === 0, `${drawn.tags.join()}: ${JSON.stringify(classesOf(lined))}`);
    check('seams, proved: the same block drawn with no line round its fill, painted over along an edge drawn nowhere (p)', over.seams.length > 0 && over.seams.every((sm) => sm.cls === 'p' && sm.kind === 'tree'), JSON.stringify(classesOf(over)));
    console.log(`  a tree behind a block (${drawn.tags.join()}): in its line ${classesOf(lined).join(', ') || 'nothing'}; with no line ${classesOf(over).join(', ')}`);
  }
  // (and what the reading cannot take as painted, said, not passed over: a tag it does not know, a clip path that names
  // no clip, a PNG laid out interlaced)
  {
    const cm = camOf(200, 30), sc: Scene = { name: 'a block', things: [{ tag: 'block', kind: 'building', blocks: [{ rings: [rect(0, 0, 16, 6)], z0: 0, z1: 9 }] }] };
    const rec = sceneRecord(sc, cm).rec, plain = seamsOf(rec);
    const chunk = (t: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(t, 'ascii'), data, Buffer.alloc(4)]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[12] = 1;
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0, 255, 255, 255, 255]))), chunk('IEND', Buffer.alloc(0))]);
    const odd = structuredClone(rec), it = odd.items[0];
    it.drawn = `<g clip-path="url(#nowhere)">${it.drawn}</g><mesh d="M0,0"/><image x="0" y="0" width="1" height="1" href="data:image/png;base64,${png.toString('base64')}"/>`;
    const u = seamsOf(odd).unread;
    check('seams, proved: a plain drawing read whole, nothing unread', plain.unread.length === 0, plain.unread.join('; '));
    check('seams, proved: a tag not known, a clip that names no clip and an interlaced PNG each said unread', u.length === 3 && u.some((x) => x.includes('<mesh>')) && u.some((x) => x.includes('names no clip')) && u.some((x) => x.includes('PNG')), JSON.stringify(u));
    console.log(`  unread: a plain block ${plain.unread.length}; with an unknown tag, a clip naming none and an interlaced PNG: ${u.join('; ')}`);
  }
}

for (const deck of DECKS) {
  const name = `${deck.site}/${deck.theme}`;
  if (ONLY && !name.includes(ONLY) && !ONLY.includes(name)) continue;
  const fx = fixtureOf(deck.site), calls = fx.calls.filter((c) => c.theme === deck.theme);
  check(`${name}: the fixture has its drawings`, calls.length > 0);
  const t0 = Date.now();
  let bytes = 0, tCheck = 0;
  const ids = new Map<string, string>(), reports: [string, DrawingReport][] = [], balls: DrawingReport[] = [];
  const now: DeckBase = { step: deck.step, crown: CROWN, rim: deck.rim, bytes: 0, tangledMm2: 0, drawings: {}, seams: {} };
  const classes = new Map<string, string>(), crowns = new Set<string>();
  // (where each cut runs, against what is drawn: every cut thing read, and its stretches drawn nowhere, held below)
  const cutKinds: Record<string, { n: number; flagged: number; seen: number }> = {}, stretches: (Seam & { key: string })[] = [];
  let tSeams = 0;
  const seamed = (key: string, rep: ReturnType<typeof seamsOf>) => {
    // (every element read as painted: none of a tag the reading does not know, no clip path that names no clip, no
    // PNG it cannot decode; on every deck)
    check(`${name} ${key}: the census reads every element as painted`, !rep.unread.length, rep.unread.join('; '));
    for (const ct of rep.cuts) {
      const ck = (cutKinds[ct.kind] ??= { n: 0, flagged: 0, seen: 0 });
      ck.n++; if (ct.shownMm > 0) ck.seen++; if (ct.nowhereMm > 0) ck.flagged++;
    }
    stretches.push(...rep.seams.map((sm) => ({ ...sm, key })));
  };
  /**
   * A drawing's report kept, and on the gate's decks held at zero: nothing standing, planted or written painted over
   * what stands in front of it (two solids that run into each other included: each is cut exactly where the other
   * stands nearer); a crown that runs into a solid drawn whole on its trunk's side, and held to the baseline, pair by
   * pair and in all; a glass's tint over a picture wrong over no more than the smaller of the two ways it can be, over
   * a solid over nothing; no face over a nearer one; no cut failed.
   */
  const held = (key: string, rep: DrawingReport, rec: AxoRecord) => {
    reports.push([key, rep]);
    const pairs: Record<string, number> = {}, faces: Record<string, number> = {};
    for (const p of rep.pairs) {
      pairs[pairKey(p)] = +((pairs[pairKey(p)] ?? 0) + p.areaMm2).toFixed(2); classes.set(pairKey(p), p.class);
      if (isCrown(p)) { crowns.add(`${key}\t${pairKey(p)}`); now.tangledMm2 = +(now.tangledMm2! + p.areaMm2).toFixed(2); }
    }
    if (deck.gate && !NEAR) {
      for (const p of rep.pairs) {
        if (isCrown(p)) check(`${name} ${key}: a tangled crown drawn whole on its trunk's side`, p.trunkSide !== false, `${pairKey(p)}, ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')})`);
        else if (p.class === 'tint' && p.over2) check(`${name} ${key}: a glass's tint over a picture wrong over no more than the smaller of the two ways`, p.areaMm2 <= Math.min(p.over2.front, p.over2.back) + Math.max(1.5 * deck.step * deck.step, 0.05 * (p.over2.front + p.over2.back)), `${pairKey(p)}, ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')}), the glass in front of it over ${p.over2.front} mm² and behind it over ${p.over2.back}`);
        else check(`${name} ${key}: nothing painted over what stands in front of it`, !twoPoints(p.areaMm2, deck.step), `[${p.class}${p.tangled ? ', tangled' : ''}] ${pairKey(p)}, ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')})`);
      }
      for (const f of rep.faces) check(`${name} ${key}: no farther face of a building over a nearer one`, false, `${f.item}, ${f.areaMm2.toFixed(2)} mm² at (${f.at.join(', ')})`);
      check(`${name} ${key}: every cut made`, !(rec.stats?.clipFailures), `${rec.stats?.clipFailures} failed`);
      check(`${name} ${key}: no shape refused before a cut`, !(rec.stats?.refused), `${rec.stats?.refused} refused, a point of theirs not finite`);
    }
    // (Flamingo's hills and fences, in every deck: neither painted over the other where it stands behind it, at any
    // point of the grid. A hill laid on the ground had fences drawn over it where it stood in front of them)
    for (const p of rep.pairs) if ((p.frontKind === 'hill' && p.overKind === 'fence') || (p.frontKind === 'fence' && p.overKind === 'hill')) check(`${name} ${key}: no hill or fence painted over the other where it stands in front`, false, `${pairKey(p)}, ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')})`);
    for (const f of rep.faces) faces[f.item] = +((faces[f.item] ?? 0) + f.areaMm2).toFixed(2);
    now.drawings[key] = { pairs, faces };
  };
  for (const [i, call] of calls.entries()) {
    const key = `${String(i).padStart(3, '0')} ${call.id}`;
    const ord: Ordered[] = [];
    const { svg, rec } = drawCall(call, ord);
    bytes += svg.length;
    // (the record kept changes nothing drawn: the same SVG with no sink open, as a deck is drawn)
    if (!NEAR) { const bare = drawCall(call, undefined, { sink: false }).svg; check(`${name} ${key}: the same SVG drawn with the check's sink open or not`, bare === svg, `${bare.length} bytes against ${svg.length}`); }
    // (the cuts: each id once in a drawing, and no two drawings of a deck sharing one, unless they are the same drawing drawn again)
    const clipIds = [...svg.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]);
    check(`${name} ${key}: each cut's id once`, new Set(clipIds).size === clipIds.length, clipIds.filter((x, j) => clipIds.indexOf(x) !== j).slice(0, 3).join(', '));
    for (const cid of clipIds) { const by = ids.get(cid); check(`${name} ${key}: cut ${cid} not another drawing's`, by === undefined || by === call.id, by); ids.set(cid, call.id); }
    // (no cut made for a thing outside the frame: the cut's outline, what is left of the thing's box, reaches into it,
    // though a thing that runs out of the frame may be hidden all the way to its edge; every picture on a card within it)
    const fr = rec.frame;
    // (every thing the order stands is in the record, in its place: one all of whose cut leaves outside the frame, not
    // drawn, kept unseen, so the oracle reads where it truly stands; and of that, none in the frame)
    const ordered = ord[ord.length - 1];
    check(`${name} ${key}: every thing that stands recorded`, !!ordered && rec.items.length === ordered.order.length, `${rec.items.length} recorded of ${ordered?.order.length} ordered`);
    // (and every hill of Flamingo's busy ground that is drawn, where it stands)
    const hillsDrawn = (svg.match(/<path data-hill /g) ?? []).length, hillsKept = rec.items.filter((it) => it.kind === 'hill' && !it.unseen).length;
    check(`${name} ${key}: every hill drawn recorded`, hillsDrawn === hillsKept, `${hillsKept} recorded of ${hillsDrawn} drawn`);
    // (and nothing scattered over the ground drawn as a sliver at the frame's edge: laid by a grid that runs past the
    // frame with no thought of it, the frame cut what it ran through to slivers, a hill's rim under Lidcombe's Flamingo
    // floors page's name, the top of a shrub along a drawing's foot. Each by the box it takes as drawn, read off the SVG)
    const slivers = scatteredIn(svg, fr).filter((sc) => sc.share < FRAME_READS);
    check(`${name} ${key}: nothing scattered on the ground drawn with less than half of itself in the frame`, !slivers.length,
      slivers.slice(0, 6).map((sc) => `${sc.kind} ${(sc.share * 100).toFixed(0)}% at (${(((sc.box.x0 + sc.box.x1) / 2) * rec.k + rec.tx).toFixed(1)}, ${(((sc.box.y0 + sc.box.y1) / 2) * rec.k + rec.ty).toFixed(1)}) mm`).join(', ') + (slivers.length > 6 ? `, ${slivers.length} in all` : ''));
    for (const it of rec.items) if (it.unseen) {
      const rings = [...(it.clip ?? '').matchAll(/M([^Z]*)Z/g)].map((m) => [...m[1].matchAll(/(-?\d*\.?\d+(?:e-?\d+)?)[ ,](-?\d*\.?\d+(?:e-?\d+)?)/g)].map((q) => [Number(q[1]), Number(q[2])] as [number, number])).filter((rg) => rg.length >= 3);
      const shown = rings.length ? polyclip.xor(...(rings.map((rg) => [[...rg, rg[0]]]) as [never])) : [], inFrame = shown.length ? polyclip.intersection(shown as never, [[[fr.x0, fr.y0], [fr.x1, fr.y0], [fr.x1, fr.y1], [fr.x0, fr.y1], [fr.x0, fr.y0]]] as never) : [];
      const area = (inFrame as [number, number][][][]).reduce((t, pg) => t + pg.reduce((u, rg, j) => { let a = 0; for (let i = 0; i < rg.length; i++) { const p = rg[i], q = rg[(i + 1) % rg.length]; a += p[0] * q[1] - q[0] * p[1]; } return u + (j ? -1 : 1) * Math.abs(a / 2); }, 0), 0);
      check(`${name} ${key}: a thing not drawn shows nothing in the frame`, area <= 1e-9, `${it.kind} #${it.order}, ${(area * rec.k * rec.k).toFixed(4)} mm² of its cut in the frame`);
    }
    for (const it of rec.items) if (it.clip && !it.unseen) {
      const pts = [...it.clip.matchAll(/(-?\d*\.?\d+(?:e-?\d+)?)[ ,](-?\d*\.?\d+(?:e-?\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
      const meets = Math.min(...xs) <= fr.x1 && Math.max(...xs) >= fr.x0 && Math.min(...ys) <= fr.y1 && Math.max(...ys) >= fr.y0;
      check(`${name} ${key}: no cut for a thing outside the frame`, meets, `${it.kind} #${it.order}`);
    }
    const out = cardsHold(rec, 0.35 / rec.k);
    check(`${name} ${key}: every picture within its card`, !out.length, out.slice(0, 4).join(', '));
    const t1 = Date.now();
    const F = floorsOf(fx, call, ord[ord.length - 1]);
    if (deck.gate) check(`${name} ${key}: every cut of what the floors page draws over its town made`, !F?.clipFailures, `${F?.clipFailures} failed`);
    if (deck.gate) check(`${name} ${key}: no shape the floors page draws over its town refused before a cut`, !F?.refused, `${F?.refused} refused, a point of theirs not finite`);
    const rep = checkDrawing(rec, F, { step: deck.step, crown: CROWN, near: NEAR ?? null, rim: deck.rim });
    if (deck.gate && !NEAR) balls.push(checkDrawing(rec, F, { step: deck.step, crown: 'ball', rim: deck.rim }));
    tCheck += Date.now() - t1;
    held(key, rep, rec);
    if (!NEAR) { const t2 = Date.now(); seamed(key, seamsOf(rec, F)); tSeams += Date.now() - t2; }
  }
  // (the solar page's small axonometries: each option's tiers in the one order of what stands, cut where two hold
  // each other, its walls each after the walls in front of it; drawn again from the solids as the page draws them)
  for (const [i, { cap }] of (fx.solar ?? []).filter((sc) => sc.theme === deck.theme).entries()) {
    const key = `S${String(i).padStart(2, '0')} ${cap.id}`, { rec } = solarStanding(cap, deck.theme), t1 = Date.now();
    const rep = checkDrawing(rec, null, { step: deck.step, crown: CROWN, near: NEAR ?? null, rim: deck.rim });
    tCheck += Date.now() - t1;
    held(key, rep, rec);
    if (!NEAR) { const t2 = Date.now(); seamed(key, seamsOf(rec, null)); tSeams += Date.now() - t2; }
  }
  now.bytes = bytes;
  fresh.decks[name] = now;

  // ---------- what the deck's drawings come to ----------
  const byKind: Record<string, { n: number; a: number }> = {};
  let tangled = 0, sideWrong = 0;
  for (const [, rep] of reports) for (const p of rep.pairs) {
    const kk = `[${p.class}] ${p.frontKind} in front, ${p.overKind} over it${p.tangled ? ' (tangled)' : ''}`;
    byKind[kk] ??= { n: 0, a: 0 }; byKind[kk].n++; byKind[kk].a += p.areaMm2;
    if (p.tangled) { tangled++; if (p.trunkSide === false) sideWrong++; }
  }
  const faceN = reports.reduce((t, [, r]) => t + r.faces.length, 0), faceA = reports.reduce((t, [, r]) => t + r.faces.reduce((s, f) => s + f.areaMm2, 0), 0);
  console.log(`\n${name}: ${calls.length} drawings and ${reports.length - calls.length} solar axonometries, ${(bytes / 1024).toFixed(0)} KB of SVG, drawn and checked in ${((Date.now() - t0) / 1000).toFixed(1)} s (the check ${(tCheck / 1000).toFixed(1)} s), every ${deck.step} mm, crowns upright at their feet`);
  for (const [kk, v] of Object.entries(byKind).sort((a, b) => b[1].a - a[1].a)) console.log(`  ${String(v.n).padStart(4)} pairs ${v.a.toFixed(1).padStart(8)} mm²  ${kk}`);
  if (faceN) console.log(`  ${String(faceN).padStart(4)} faults ${faceA.toFixed(1).padStart(7)} mm²  a farther face of a building painted over a nearer one`);
  console.log(`  tangled pairs ${tangled}, of them drawn off their trunk's side ${sideWrong}`);
  if (deck.gate && !NEAR) for (const [key, rep] of reports) for (const p of rep.pairs) if (p.tangled && p.class !== 'annotation' || p.class === 'tint') console.log(`    ${key}: ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')}) ${p.front}  with  ${p.over}${p.trunkSide == null ? '' : p.trunkSide ? ', on its trunk\'s side' : ', OFF its trunk\'s side'}`);
  if (balls.length) {
    const n = balls.reduce((t, r) => t + r.pairs.length, 0), a = balls.reduce((t, r) => t + r.pairs.reduce((s, p) => s + p.areaMm2, 0), 0), big = Math.max(0, ...balls.flatMap((r) => r.pairs.filter((p) => p.class !== 'annotation').map((p) => p.areaMm2)));
    console.log(`  (each crown a ball: ${n} pairs, ${a.toFixed(1)} mm², the largest not an annotation ${big.toFixed(1)} mm²)`);
  }
  if (NEAR) for (const [key, rep] of reports) for (const p of rep.pairs) console.log(`  ${key}: ${p.areaMm2.toFixed(2)} mm² at (${p.at.join(', ')}) [${p.class}${p.tangled ? ', tangled' : ''}] ${p.front}  under  ${p.over}`);
  if (!NEAR) {
    // (the census of cuts drawn nowhere: by cause, the stretches, the cut things and their length; and of each kind of
    // thing cut, how many, how many with an edge seen, and how many cut where nothing is drawn)
    console.log(`  cuts drawn nowhere (test/overlap/seams.ts), read in ${(tSeams / 1000).toFixed(1)} s: of each kind cut, cut where nothing is drawn / its cut's edge seen / cut`);
    console.log(`    ${Object.entries(cutKinds).sort((a, b) => b[1].flagged - a[1].flagged || b[1].n - a[1].n).map(([kk, v]) => `${kk} ${v.flagged}/${v.seen}/${v.n}`).join(', ')}`);
    for (const cls of Object.keys(SEAM_CLASSES) as SeamClass[]) {
      const here = stretches.filter((sm) => sm.cls === cls);
      if (!here.length) continue;
      const things = new Set(here.map((sm) => `${sm.key}\t${sm.thing}`)), mm = here.reduce((t2, sm) => t2 + sm.lengthMm, 0);
      console.log(`    (${cls}) ${String(here.length).padStart(4)} stretches of ${String(things.size).padStart(3)} cut things ${mm.toFixed(1).padStart(7)} mm  ${SEAM_CLASSES[cls]}`);
    }
    if (!stretches.length) console.log('    none');
    if (SEAMS) for (const sm of stretches) console.log(`      ${sm.key}: (${sm.cls}) ${sm.lengthMm} mm at (${sm.at.join(', ')}) ${sm.thing}, ${sm.occluder} shows: ${sm.why}`);
    // (held on the gate's decks at zero: no picture cut along a line drawn nowhere, whatever the cause, and nothing cut
    // so by a cause of the order's own making. A picture is decided against a solid's drawn faces and roofs, whole, so
    // never cut on its card's plane, nor along a seam between the solid's convex pieces, nor by a hedge or a fence,
    // which draw no slab; a ring of rules is broken where a drawn outline allows. Every other stretch is held to the
    // baseline below, stretch by stretch: on Kingfisher's decks a future's glass cut against a building where the two
    // stand apart, as the census says. Where the glass runs into a building, its crease is drawn in its own line)
    for (const sm of stretches) {
      const k2 = seamKey(sm.key, sm);
      now.seams![k2] = +((now.seams![k2] ?? 0) + sm.lengthMm).toFixed(2);
      if (deck.gate && ('abcd'.includes(sm.cls) || PICTURES.has(sm.kind))) check(`${name} ${sm.key}: ${sm.thing} cut where nothing is drawn, (${sm.cls}) ${SEAM_CLASSES[sm.cls]}`, false, `${sm.lengthMm} mm at (${sm.at.join(', ')}), ${sm.occluder}`);
    }
  }

  // ---------- against the baseline ----------
  const was = base?.decks[name];
  if (UPDATE || NEAR) continue;
  check(`${name}: in the baseline (npx tsx test/overlap-decks.mts --update)`, !!was);
  if (!was) continue;
  check(`${name}: drawn every ${was.step} mm as the baseline was`, was.step === deck.step && was.crown === CROWN && was.rim === deck.rim);
  // (and not more than 2% fewer: a drawing that loses things it should draw shrinks; --update writes a smaller one where it should)
  if (deck.gate) check(`${name}: the drawings within 2% of the baseline's bytes`, bytes <= was.bytes * 1.02 && bytes >= was.bytes * 0.98, `${bytes} against ${was.bytes}`);
  // (the crowns that run into solids, in all: no more than the baseline's)
  if (deck.gate) check(`${name}: the crowns that run into solids, in all, within the baseline`, was.tangledMm2 != null && now.tangledMm2! <= was.tangledMm2 * 1.05 + 2 * deck.step * deck.step, `${now.tangledMm2} mm², was ${was.tangledMm2}`);
  let better = 0;
  for (const [key, d] of Object.entries(now.drawings)) {
    const b = was.drawings[key];
    if (!ONLY) check(`${name} ${key}: in the baseline`, !!b);
    if (!b) continue;
    // (the gate's decks are held at zero above, but for the crowns that run into solids)
    for (const [pk, a] of Object.entries(d.pairs)) if (!deck.gate || crowns.has(`${key}\t${pk}`)) check(`${name} ${key}: ${pk}`, !grewBy(b.pairs[pk] ?? 0, a, deck.step), `${a.toFixed(2)} mm², was ${(b.pairs[pk] ?? 0).toFixed(2)}`);
    if (!deck.gate) for (const [fk, a] of Object.entries(d.faces)) check(`${name} ${key}: a farther face of ${fk}`, !grewBy(b.faces[fk] ?? 0, a, deck.step), `${a.toFixed(2)} mm², was ${(b.faces[fk] ?? 0).toFixed(2)}`);
    for (const pk of Object.keys(b.pairs)) if (!(pk in d.pairs)) better++;
  }
  if (!ONLY) for (const key of Object.keys(was.drawings)) check(`${name} ${key}: still drawn`, key in now.drawings);
  // (the stretches of cut drawn nowhere: none new, none longer; on the gate's decks those held at zero above are not
  // let off by the baseline)
  check(`${name}: its cuts drawn nowhere in the baseline (npx tsx test/overlap-decks.mts --update)`, !!was.seams);
  for (const [sk, mm] of Object.entries(now.seams ?? {})) {
    const cls = /\((\w)\)$/.exec(sk)![1], gone = (was.seams ?? {})[sk];
    if (deck.gate && 'abcd'.includes(cls)) continue;
    check(`${name} ${sk.replace('\t', ': ')}: cut where nothing is drawn, no new stretch and none longer`, !seamGrew(gone ?? 0, mm), `${mm.toFixed(2)} mm, was ${(gone ?? 0).toFixed(2)}`);
  }
  for (const sk of Object.keys(was.seams ?? {})) if (!(sk in (now.seams ?? {}))) better++;
  if (better) console.log(`  ${better} pairs or stretches of the baseline gone: --update writes the better baseline`);
}

if (UPDATE) {
  if (ONLY || NEAR) { console.error('--update writes every deck: run it without --only or --near'); process.exit(1); }
  writeFileSync(BASELINE, JSON.stringify(fresh, null, 1) + '\n');
  console.log(`\nwrote ${BASELINE}`);
}
console.log(`\n${((Date.now() - t00) / 1000).toFixed(0)} s in all`);
if (failures.length) {
  console.error(`${failures.length} overlap check(s) failed:\n  ${failures.slice(0, 60).join('\n  ')}`);
  process.exit(1);
}
console.log('the decks\' 3D drawings: Kingfisher\'s at zero, no page worse than the baseline');
