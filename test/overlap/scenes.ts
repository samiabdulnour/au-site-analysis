/**
 * Made-up scenes of what stands, hard to order by one depth each: the user's own case (a tree, a car and a person in
 * the notch of an L-shaped building; Z. 2026-12, "the tree here is wrong. the overlaing issues. please try to solve
 * it once for all. its reaccuring") and fifteen more like it, and seeded random ones. Each thing is a solid (blocks:
 * footprints extruded, metres) or a picture's card (its foot, half its width and its height, metres; a crown's reach
 * round its trunk). For test/occlusion.mts, and anything else that orders what stands.
 */
import type { XY } from '../../src/lib/geo.js';

export interface SceneBlock { rings: XY[][]; z0: number; z1: number; glass?: boolean }
export interface SceneThing {
  tag: string;
  kind: 'building' | 'bar' | 'tower' | 'glass' | 'car' | 'van' | 'hedge' | 'tree' | 'person' | 'shrub';
  blocks?: SceneBlock[];
  /** A card: its foot, half its width and its height, metres; `reach` a crown's radius on the ground. */
  card?: { p: XY; halfM: number; hM: number; reach?: number };
}
export interface Scene { name: string; things: SceneThing[] }

const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const turn = (pts: XY[], a: number, c: XY = { x: 0, y: 0 }): XY[] => pts.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a), y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a) }));
/** A bar from a to b, `w` wide. */
const bar = (a: XY, b: XY, w: number): XY[] => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: (-(b.y - a.y) / l) * (w / 2), y: ((b.x - a.x) / l) * (w / 2) }; return [{ x: a.x + n.x, y: a.y + n.y }, { x: b.x + n.x, y: b.y + n.y }, { x: b.x - n.x, y: b.y - n.y }, { x: a.x - n.x, y: a.y - n.y }]; };
const building = (tag: string, rings: XY[][], h: number, z0 = 0): SceneThing => ({ tag, kind: z0 > 0 ? 'bar' : 'building', blocks: [{ rings, z0, z1: z0 + h }] });
const tree = (tag: string, p: XY, R: number, stem = 1.8): SceneThing => ({ tag, kind: 'tree', card: { p, halfM: R, hM: stem + 2 * R, reach: R } });
const person = (tag: string, p: XY): SceneThing => ({ tag, kind: 'person', card: { p, halfM: 0.28, hM: 1.75 } });
const shrub = (tag: string, p: XY): SceneThing => ({ tag, kind: 'shrub', card: { p, halfM: 0.55, hM: 0.8 } });
/** A car (a body and a cabin) or a van, its middle at c, along angle a. */
const vehicle = (tag: string, c: XY, a: number, van = false): SceneThing => {
  const L = van ? 5.2 : 4.4, W = van ? 2 : 1.8, u = { x: Math.cos(a), y: Math.sin(a) };
  const along = (s0: number, s1: number, w: number) => bar({ x: c.x + u.x * s0, y: c.y + u.y * s0 }, { x: c.x + u.x * s1, y: c.y + u.y * s1 }, w);
  return van ? { tag, kind: 'van', blocks: [{ rings: [along(-L / 2, L / 2, W)], z0: 0.3, z1: 2.3 }] }
    : { tag, kind: 'car', blocks: [{ rings: [along(-L / 2, L / 2, W)], z0: 0.25, z1: 1.15 }, { rings: [along(-1.3, 0.9, W * 0.88)], z0: 1.15, z1: 1.7 }] };
};
/** A hedge along a run: one thin box a straight stretch. */
const hedge = (tag: string, run: XY[]): SceneThing => ({ tag, kind: 'hedge', blocks: run.slice(1).map((b, i) => ({ rings: [bar(run[i], b, 0.24)], z0: 0, z1: 0.95 })) });

/** A seeded random number source (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A random orthogonal footprint of 30 corners (a skyline of 14 steps), and one more on a straight run of it: 31. */
export function orthogonal31(rnd: () => number, at: XY, a: number): XY[] {
  const xs = [0], hs: number[] = [];
  for (let i = 0; i < 14; i++) { xs.push(xs[i] + 2 + rnd() * 2.5); let h: number; do h = 4 + Math.round(rnd() * 10); while (i > 0 && h === hs[i - 1]); hs.push(h); }
  const W = xs[14], pts: XY[] = [{ x: 0, y: 0 }, { x: W / 2, y: 0 }, { x: W, y: 0 }];
  for (let i = 13; i >= 0; i--) { pts.push({ x: xs[i + 1], y: hs[i] }, { x: xs[i], y: hs[i] }); }
  return turn(pts.map((p) => ({ x: p.x + at.x, y: p.y + at.y })), a, at);
}

/** A future's glass over a footprint, z0 to z1. */
const glass = (tag: string, rings: XY[][], z1: number, z0 = 0): SceneThing => ({ tag, kind: 'glass', blocks: [{ rings, z0, z1, glass: true }] });

/** The hard scenes: the twelve, and four of glass and of solids that run into each other. */
export function hardScenes(): Scene[] {
  const L = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 8 }, { x: 8, y: 8 }, { x: 8, y: 20 }, { x: 0, y: 20 }];
  const U = [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 18 }, { x: 16, y: 18 }, { x: 16, y: 6 }, { x: 8, y: 6 }, { x: 8, y: 18 }, { x: 0, y: 18 }];
  const rnd = seeded(31), o31 = orthogonal31(rnd, { x: 0, y: 0 }, 0.3);
  // (trees 0.3 m off the 31-gon's walls: out from the middle of some of its edges)
  const off31 = o31.flatMap((a, i) => {
    const b = o31[(i + 1) % o31.length], l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 2 || i % 3) return [];
    const n = { x: (b.y - a.y) / l, y: -(b.x - a.x) / l }, R = 1.2 + (i % 4) * 0.4;   // (outward: the footprint runs counter-clockwise)
    return [tree(`tree31-${i}`, { x: (a.x + b.x) / 2 + n.x * 0.3, y: (a.y + b.y) / 2 + n.y * 0.3 }, R)];
  });
  return [
    { name: '1 an L-shaped building with a tree, a car and a person in its notch', things: [building('L', [L], 9), tree('notch tree', { x: 13, y: 13 }, 2.5), vehicle('notch car', { x: 15.5, y: 16.5 }, 0.4), person('notch person', { x: 10.8, y: 17.5 })] },
    { name: '2 a U-shaped building with a tree, a car and a person in its mouth', things: [building('U', [U], 7), tree('mouth tree', { x: 12, y: 14 }, 2), vehicle('mouth car', { x: 12, y: 9.5 }, 0), person('mouth person', { x: 10, y: 16.8 })] },
    { name: '3 a courtyard with a tree inside', things: [building('court', [rect(0, 0, 20, 20), rect(6, 6, 14, 14)], 10), tree('court tree', { x: 10, y: 10 }, 2.5), person('court person', { x: 8, y: 12 })] },
    { name: '4 two long thin bars side by side, offset', things: [building('bar A', [rect(0, 0, 30, 4)], 6), building('bar B', [rect(10, 6, 40, 10)], 9), tree('between', { x: 20, y: 5 }, 0.8)] },
    { name: '5 a bar lifted as a bridge across a ground bar', things: [building('ground bar', [rect(0, 0, 30, 6)], 4), building('bridge', [rect(10, -10, 16, 16)], 3, 6), person('under', { x: 13, y: -3 })] },
    // (a ring: the lifted bar over the low one, the low one before the tall one, the tall one before the lifted bar)
    { name: '6 three bars in a cyclic overlap, one lifted over another', things: [building('lifted', [bar({ x: 9, y: 5 }, { x: 3, y: 23 }, 3)], 2, 6), building('low', [bar({ x: 1, y: 10 }, { x: 27, y: 30 }, 3)], 4), building('tall', [bar({ x: 6, y: 22 }, { x: 13, y: 26 }, 4)], 12)] },
    { name: '7 a tall tower behind a low wide block', things: [building('block', [rect(0, 0, 30, 10)], 4), building('tower', [rect(10, 14, 16, 20)], 40), tree('front tree', { x: 5, y: -3 }, 2)] },
    { name: '8 a tower on a podium', things: [{ tag: 'podium tower', kind: 'tower', blocks: [{ rings: [rect(0, 0, 20, 20)], z0: 0, z1: 5 }, { rings: [rect(5, 5, 12, 12)], z0: 5, z1: 30 }] }, tree('podium tree', { x: 23, y: 10 }, 2), person('podium person', { x: -1.5, y: 5 })] },
    { name: '9 a random orthogonal 31-gon with trees 0.3 m off its walls', things: [building('31-gon', [o31], 8), ...off31] },
    { name: '10 a glass future over an existing building', things: [building('existing', [rect(0, 0, 15, 10)], 8), { tag: 'future', kind: 'glass', blocks: [{ rings: [rect(5, 3, 25, 15)], z0: 0, z1: 20, glass: true }] }, tree('future tree', { x: 28, y: 8 }, 2), person('future person', { x: -2, y: 5 })] },
    { name: '11 a bent hedge with a shrub and a tree on either side', things: [hedge('hedge', [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 18, y: 12 }]), shrub('shrub in', { x: 6, y: 1.2 }), shrub('shrub out', { x: 6, y: -1.2 }), tree('tree in', { x: 8, y: 4 }, 1.5), tree('tree out', { x: 12.5, y: 4 }, 1.5), person('walker', { x: 14, y: 8 })] },
    { name: '12 a van and a car end to end and side by side', things: [vehicle('van', { x: 0, y: 0 }, 0, true), vehicle('car end', { x: 5.6, y: 0 }, 0), vehicle('car side', { x: 0.4, y: 2.6 }, 0), person('kerb', { x: 3, y: -1.6 })] },
    // (a future's glass over a lot, with what is planted and walks in it, and round it: each seen through it where it
    // stands behind it; a tall tree in a low glass, its crown over the glass's roof)
    { name: '13 planting, a tree and a person in a future\'s glass, and round it', things: [glass('future', [rect(0, 0, 20, 12)], 15), shrub('shrub in', { x: 8, y: 6 }), tree('tree in', { x: 14, y: 5 }, 2), person('person in', { x: 5, y: 8 }), tree('tree out', { x: 10, y: 15.5 }, 2), shrub('shrub out', { x: 23, y: 6 }), glass('low future', [rect(30, 0, 42, 10)], 4), tree('tall tree in', { x: 36, y: 5 }, 2.5, 4)] },
    // (a glass over an existing building that stands out of it in front, and one wholly in it)
    { name: '14 a future\'s glass over buildings that run out of it', things: [glass('future', [rect(0, 0, 24, 16)], 18), building('out', [rect(4, -6, 12, 6)], 9), building('in', [rect(15, 5, 21, 12)], 7), building('beside', [rect(26, 2, 34, 10)], 12)] },
    // (two solids run into each other: a footprint of the survey and an aerial's, or a scheme's plate past its lot)
    { name: '15 two L-shaped buildings run into each other', things: [building('L one', [L], 9), building('L two', [[{ x: 14, y: 2 }, { x: 26, y: 2 }, { x: 26, y: 26 }, { x: 2, y: 26 }, { x: 2, y: 14 }, { x: 14, y: 14 }]], 13)] },
    { name: '16 a lifted slab through a courtyard building, and a box through a box', things: [building('court', [rect(0, 0, 20, 20), rect(6, 6, 14, 14)], 10), building('slab', [rect(-5, 8.5, 25, 11.5)], 3, 4), building('box', [rect(30, 0, 40, 10)], 6), building('through', [rect(36, 3, 46, 7)], 10)] },
  ];
}

/**
 * Crowns that run into solids, the way the order takes them whole, six scenes: a crown into an oblique wall beside
 * its trunk (and one into the block's end); the L's notch, a tree by its inner corner, its crown into both wings, and
 * one into a wing; a tree behind a building, its crown into it and over its roof (and a low one under its roof line);
 * a tree a metre off a corner, its crown round both its walls; a crown over a concave roof, one wholly above it and
 * one through its height; and a tree behind a block turned a quarter of a radian, its crown run into it from behind
 * and over its roof (and one by its end). For test/occlusion.mts.
 */
export function crownScenes(): Scene[] {
  const L = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 8 }, { x: 8, y: 8 }, { x: 8, y: 20 }, { x: 0, y: 20 }];
  // (a point `off` metres out from the middle of edge k of a counter-clockwise ring)
  const outOf = (rg: XY[], k: number, off: number): XY => { const a = rg[k], b = rg[(k + 1) % rg.length], l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (a.x + b.x) / 2 + ((b.y - a.y) / l) * off, y: (a.y + b.y) / 2 - ((b.x - a.x) / l) * off }; };
  const oblique = turn(rect(0, 0, 16, 6), 0.5, { x: 8, y: 3 }), sq = turn(rect(0, 0, 10, 10), 0.35, { x: 5, y: 5 });
  const corner = (k: number, off: number): XY => { const c = sq[k], l = Math.hypot(c.x - 5, c.y - 5); return { x: c.x + ((c.x - 5) / l) * off, y: c.y + ((c.y - 5) / l) * off }; };
  const behind = turn(rect(0, 0, 12, 5), 0.25, { x: 6, y: 2.5 });
  return [
    { name: '17 a crown into an oblique wall beside its trunk', things: [building('oblique', [oblique], 9), tree('long side tree', outOf(oblique, 2, 1), 2.2), tree('end tree', outOf(oblique, 1, 0.7), 1.6)] },
    { name: '18 the L\'s notch, a crown into both wings by the inner corner and one into a wing', things: [building('L', [L], 9), tree('corner tree', { x: 10.2, y: 10.2 }, 2.5), tree('wing tree', { x: 15, y: 9.4 }, 2), person('notch person', { x: 17.5, y: 17.5 })] },
    { name: '19 a tree behind a building, its crown into it and over its roof', things: [building('block', [rect(0, 0, 12, 8)], 5), tree('behind tree', { x: 6, y: 9.2 }, 2.5, 2.5), tree('low tree', { x: 1.6, y: 8.9 }, 1.5)] },
    { name: '20 a tree a metre off a corner, its crown round both walls', things: [building('square', [sq], 7), tree('corner tree', corner(2, 1), 2), tree('near corner tree', corner(0, 0.5), 1.5)] },
    { name: '21 a crown over a concave roof, wholly above it, and one through its height', things: [building('low L', [L], 4), tree('high tree', { x: 10.5, y: 10.5 }, 3, 4.5), tree('through tree', { x: 14, y: 9.6 }, 2.2, 2.5)] },
    { name: '22 a tree behind an oblique block, its crown run into it from behind and over its roof', things: [building('turned block', [behind], 7), tree('behind tree', outOf(behind, 2, 0.6), 3), tree('end tree', outOf(behind, 1, 0.5), 2)] },
  ];
}

/** A bar from a along angle `th` (radians), `L` long and `W` wide, to its left. */
const barL = (a: XY, th: number, L: number, W: number): XY[] => { const u = { x: Math.cos(th), y: Math.sin(th) }, n = { x: -u.y, y: u.x }; return [a, { x: a.x + u.x * L, y: a.y + u.y * L }, { x: a.x + u.x * L + n.x * W, y: a.y + u.y * L + n.y * W }, { x: a.x + n.x * W, y: a.y + n.y * W }]; };
/** A ring wound counter-clockwise. */
const ccw = (rg: XY[]) => { let s = 0; for (let i = 0; i < rg.length; i++) { const a = rg[i], b = rg[(i + 1) % rg.length]; s += a.x * b.y - b.x * a.y; } return s >= 0 ? rg : [...rg].reverse(); };
/** The eight sides at three heights, every made-up scene's views but where a scene says its own. */
export const ALL_VIEWS: [number, number][] = [0, 45, 90, 135, 180, 225, 270, 315].flatMap((az) => [20, 30, 45].map((el) => [az, el] as [number, number]));

/**
 * Scenes that broke an order of the pictures against whole solids, each with the views it broke from (azimuth, then
 * elevation, degrees), for test/occlusion.mts:
 *   S1  two trees over one thin oblique bar, the nearer's trunk behind it, the farther's before it: each on its own
 *       trunk's side, the farther shows through the nearer's cut, a ring no drawn line breaks (two pictures across one
 *       solid, counted with the tangled);
 *   S2  a tall tree in a low courtyard, 4 m from every wall: no crown runs into anything, and nothing may be wrong;
 *   S3  a high crown over a low oblique roof that runs behind the trunk beside it;
 *   S4  a tree by the side arm of an L whose front arm stands before its trunk: the crown hidden whole by the
 *       footprint's side, the lesser error;
 *   S5  a person 0.046 m and 0.014 m off an oblique wall, its card's plane through the wall.
 */
export function breakScenes(): (Scene & { views: [number, number][] })[] {
  const deg = Math.PI / 180, az90: [number, number][] = [[90, 20], [90, 30], [90, 45]];
  const wall = barL({ x: -6, y: -7.2 }, 50 * deg, 20, 6);
  return [
    { name: 'S1 two trees, their trunks either side of a thin oblique bar', views: az90, things: [building('thin bar', [barL({ x: -4, y: -4.77 }, 50 * deg, 18.7, 1)], 9), tree('T1 nearer, trunk behind the bar', { x: 0, y: 3.06 }, 3), tree('T2 farther, trunk before the bar', { x: 4, y: 3.8 }, 2.5)] },
    { name: 'S2 a tall tree in a low courtyard, 4 m from every wall', views: ALL_VIEWS, things: [building('court', [rect(0, 0, 20, 20), rect(6, 6, 14, 14)], 6), tree('court tree', { x: 10, y: 10 }, 2.5, 4)] },
    { name: 'S3 a high crown over a low oblique roof that runs behind the trunk', views: [...az90, [80, 30], [100, 30]], things: [building('low oblique', [ccw([{ x: -6, y: -10.39 }, { x: 8, y: 13.86 }, { x: 8, y: 29.86 }, { x: -6, y: 5.61 }])], 3), tree('high tree', { x: 0, y: 17 }, 3, 4.5)] },
    { name: 'S4 a tree by an L\'s side arm, its front arm before the trunk', views: [[60, 20], [60, 30], [60, 45], [55, 30]], things: [building('L arms', [ccw([{ x: -10, y: -6 }, { x: 3, y: -6 }, { x: 3, y: 2 }, { x: 1.5, y: 2 }, { x: 1.5, y: -4 }, { x: -10, y: -4 }])], 7), tree('tree by the side arm', { x: 0, y: 0 }, 2.5)] },
    { name: 'S5 a person 0.046 m off an oblique wall', views: [[70, 30], [90, 30], [110, 30]], things: [building('oblique wall', [wall], 8), person('person at the wall', { x: 2.2, y: 2.5 })] },
    { name: 'S5 a person 0.014 m off an oblique wall', views: [[70, 30], [90, 30], [110, 30]], things: [building('oblique wall', [wall], 8), person('person at the wall', { x: 2.2, y: 2.55 })] },
  ];
}

/** Two footprints' boxes apart by more than `m`. */
const apart = (a: XY[], b: XY[], m: number) => {
  const bx = (r: XY[]) => r.reduce((t, p) => ({ x0: Math.min(t.x0, p.x), y0: Math.min(t.y0, p.y), x1: Math.max(t.x1, p.x), y1: Math.max(t.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const A = bx(a), B = bx(b);
  return A.x1 + m < B.x0 || B.x1 + m < A.x0 || A.y1 + m < B.y0 || B.y1 + m < A.y0;
};
const inside = (p: XY, rg: XY[]) => { let c = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

/**
 * A random scene of 3 to 12 things on 40 m square, by its seed: buildings (boxes turned any way, L shapes), lifted
 * bars, glass, vehicles, hedges, trees, people and shrubs. Solids apart on the ground (their boxes), but for a lifted
 * bar over what is lower, and glass anywhere; no card's foot within a solid; a crown may reach into one.
 */
export function fuzzScene(seed: number): Scene {
  const rnd = seeded(seed), n = 3 + Math.floor(rnd() * 10), things: SceneThing[] = [];
  const P = () => ({ x: rnd() * 40, y: rnd() * 40 });
  const solids = () => things.filter((t) => t.blocks && t.kind !== 'glass');
  const feet = () => things.filter((t) => t.card).map((t) => t.card!.p);
  const fits = (t: SceneThing) => {
    for (const b of t.blocks ?? []) for (const s of solids()) for (const c of s.blocks!) {
      const stacked = b.z0 >= c.z1 || c.z0 >= b.z1;
      if (!stacked && !b.rings.every((r) => c.rings.every((q) => apart(r, q, 0.3)))) return false;
    }
    if (t.blocks && feet().some((f) => t.blocks!.some((b) => inside(f, b.rings[0]) || !b.rings.every((r) => apart(r, [f], 0.3))))) return false;
    if (t.card && solids().some((s) => s.blocks!.some((b) => inside(t.card!.p, b.rings[0]) || !apart(b.rings[0], [t.card!.p], t.kind === 'tree' ? 0.05 : 0.3)))) return false;
    return true;
  };
  for (let k = 0, tries = 0; k < n && tries < 400; tries++) {
    const u = rnd(), c = P(), a = rnd() * Math.PI, tag = `#${k}`;
    let t: SceneThing;
    if (u < 0.22) t = building(tag, [turn(rect(c.x - 2 - rnd() * 6, c.y - 2 - rnd() * 4, c.x + 2 + rnd() * 6, c.y + 2 + rnd() * 4), a, c)], 3 + rnd() * 25);
    else if (u < 0.32) { const w = 8 + rnd() * 8, h = 8 + rnd() * 8, cut = 0.35 + rnd() * 0.3; t = building(tag, [turn([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h * cut }, { x: w * cut, y: h * cut }, { x: w * cut, y: h }, { x: 0, y: h }].map((p) => ({ x: p.x + c.x, y: p.y + c.y })), a, c)], 4 + rnd() * 12); }
    else if (u < 0.4) t = building(tag, [bar(c, { x: c.x + Math.cos(a) * (10 + rnd() * 15), y: c.y + Math.sin(a) * (10 + rnd() * 15) }, 2 + rnd() * 3)], 2 + rnd() * 3, 4 + rnd() * 6);
    else if (u < 0.45) t = { tag, kind: 'glass', blocks: [{ rings: [turn(rect(c.x - 4, c.y - 4, c.x + 4 + rnd() * 6, c.y + 4 + rnd() * 6), a, c)], z0: 0, z1: 10 + rnd() * 20, glass: true }] };
    else if (u < 0.55) t = vehicle(tag, c, a, rnd() < 0.3);
    else if (u < 0.62) t = hedge(tag, [c, { x: c.x + Math.cos(a) * 6, y: c.y + Math.sin(a) * 6 }, { x: c.x + Math.cos(a) * 6 + Math.cos(a + 1.2) * 5, y: c.y + Math.sin(a) * 6 + Math.sin(a + 1.2) * 5 }]);
    else if (u < 0.82) t = tree(tag, c, 1 + rnd() * 3);
    else if (u < 0.92) t = person(tag, c);
    else t = shrub(tag, c);
    if (!fits(t)) continue;
    things.push(t);
    k++;
  }
  return { name: `fuzz seed ${seed}`, things };
}
