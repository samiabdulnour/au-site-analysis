/**
 * What stands in a 3D drawing, in the order it is painted, and where each thing is cut so that what stands in front
 * of it shows: one rule for every parallel projection of the deck (drawAxonometric's massings and towns, the floors
 * page's tiers among its town, the sun eye views' towns, the report's built form, a unit's furniture; a building's
 * own walls, wallOrder).
 *
 * Why not one depth per thing (Z. 2026-12, of a tree in the notch of an L-shaped neighbour drawn over the wing in
 * front of it: "the tree here is wrong. the overlaing issues. please try to solve it once for all. its reaccuring"):
 * a painter's list keyed by one depth each cannot order an L-shaped building and a tree in its notch, one wing in
 * front of the tree and the other behind it, nor two long buildings side by side; moving the key only moves which
 * pairs fail (Lidcombe's #99 spans 48.7 m of depth). Here:
 *
 *  - A solid (a building, a vehicle's blocks, a tier, a hedge) is its footprint extruded, cut into convex pieces
 *    (convexPieces: slabs across the paper, joined while they stay convex). Two convex pieces apart on the ground have
 *    one order wherever they overlap on the paper (along every line of sight the nearer is the same one), and two one
 *    over the other, the upper in front. Two that run into each other (footprints that overlap at heights both reach)
 *    have no one order: each stands nearer over a part of their overlap, found face against face (`stats.tangled`).
 *  - A thing drawn as a picture (a tree, a person, a bicycle, a shrub, a tuft) is a card: an upright plane square to
 *    the view at its foot, as wide and tall as it is drawn, and of that, what it paints (a tree's crown over its
 *    stem, `crown` and `stem`; all of it where not said). A picture is decided against a whole solid as it is drawn:
 *    each of its drawn regions, a wall turned to the eye or a block's roof (its pieces' faces joined, less where
 *    another piece of it stands nearer), whose edges are the lines drawn round them, the only lines a cut may follow.
 *    A region wholly nearer the eye than the card's plane where it meets the card stands in front of the picture; one
 *    wholly farther, behind it; one the card's plane crosses where the picture paints nothing (a roof under a crown
 *    above it), its part nearer than the plane in front, cut on that line, which nothing painted shows. One the card's
 *    plane crosses where the picture paints (a crown that runs into a wall or a roof: `stats.tangled`) is taken whole,
 *    on the side where the trunk stands: by the line of sight through the foot over the ground, a solid met only
 *    before the foot in front of the picture, only behind it behind; one round the foot (a notch, a courtyard, the
 *    foot in a hole) by the region itself: a wall in front where the foot is on its inner side, a roof where it covers
 *    the trunk on the paper below its height, or the solid's outline at its nearest to the foot is nearer the eye. So
 *    no picture is cut down its card's plane through a wall or a roof, nor along a seam between convex pieces, lines
 *    drawn nowhere; and in the L's notch the near wing's walls and roof hide the trunk and the crown under its roof
 *    line, and the crown shows over it. Convex pieces order only solids against solids. A picture is cut only along a
 *    line drawn: an edge of what hides it, or the frame. What a tree paints, its crown over its stem, every look of
 *    tree tells (axonometric.ts, treeCard: Kingfisher's line trees, the discs, the stamped clouds, columns and
 *    canopies, a canopy's limbs and a palm's lean in its stem, Flamingo's flat trees and the bar at their foot).
 *  - A solid not drawn as its extruded slab (a hedge's band with a rounded top, a fence drawn as rails and posts, seen
 *    through: `slabDrawn: false`) never cuts a picture, its slab's outline being drawn nowhere: the picture is taken
 *    whole on its trunk's side, painted before the solid where the solid stands before its foot (the solid's lines over
 *    it), after it where it stands behind; tangled where the card's plane crosses it where the picture paints. Nor
 *    does it cut a solid drawn as its slab: where it stands before one anywhere, that one is painted first, whole; nor
 *    one not drawn as its slab, either way (a fence's rails seen through the panel of a nearer fence at a corner): the
 *    two are painted whole, the one in front after; nor glass wholly behind it, painted first, whole. Glass it runs
 *    through is painted after it, as glass is, and cut where it stands nearer: of a fence, seen through, only along
 *    its rails and posts (`lines`). So too a hedge a fence runs across, each in front of the other in part: the fence
 *    first, the hedge after it, cut only along the fence's rails and posts where the fence stands nearer. A hill of
 *    Flamingo's busy ground (`oval`) stands to a fence by its dome over the point where the fence's line passes its
 *    middle: the fence wholly in front of it where its top stands before the dome there, wholly behind where it runs
 *    into the dome or behind the middle, the two painted whole; a picture whose foot lies on its oval stands on it,
 *    after it, and a fence that stands behind the hill stands behind that picture too, painted before it.
 *  - Two pictures over one solid each keep their own trunk's side: where the nearer is taken behind the solid and the
 *    farther in front of it, the farther shows through the nearer's cut, a ring no drawn line breaks (a card is never
 *    cut by a card), counted with the tangled (test/overlap/oracle.ts lists it, two pictures across one solid).
 *    The census of where each cut runs (test/overlap/seams.ts, in test/overlap-decks.mts) holds it: on Kingfisher's
 *    decks no picture is cut where nothing is drawn.
 *  - The things are painted in a topological order of "behind before in front" (farthest first where nothing
 *    decides), and each is cut (`hide`) by exactly the parts of things painted before it that stand in front of it.
 *    With exact cuts any order is right; the order keeps the cuts few. A thing in a notch, in front of one wing and
 *    behind the other, is painted after the building and cut by the wing in front; the building is painted whole,
 *    its edge line whole over what it hides (each cut grown by the line's half width, `pen`).
 *  - Two solids that run into each other are cut face against face: whichever is painted first, the other is cut
 *    exactly where it stands nearer (`nearerRegion`); the order is the one that keeps that cut the smaller. So too two
 *    apart on the ground, each in front of the other where a piece of it is (one wrapped round a corner of the other):
 *    the one in front over more of the paper where their pieces meet is painted after, cut where a piece of the other
 *    stands in front of it, the smaller cut.
 *  - A card is never cut by another card (cards are parallel planes: the nearer is painted later), and a solid
 *    never by a card: a solid with a part behind a card is always painted before it. These rules are hard and have
 *    no rings; every other rule gives way, where the rules hold each other in a ring, to a cut. A rule no cut can
 *    stand for (a hedge or a fence before a picture or a solid) gives way last: where only it can (at Lidcombe two
 *    fences, each before one tree's foot and behind another's, the nearer tree's crown over the farther's), the
 *    picture stands over the fence there, in Flamingo's 0.25 mm² at most.
 *  - Glass (a neighbour's future) hides nothing, and nothing cut can show what is behind it through it: it is painted
 *    after every solid it meets (a hard rule), cut exactly where the solid stands nearer, so its tint lies over all
 *    it stands before and over nothing that stands before it. Where it runs into a solid drawn as its slab its cut
 *    runs along the line where the two meet, a crease no outline draws: that line, where the cut is seen, is given
 *    (`creases`) for the drawing to draw in the glass's own pen, so the cut runs along a line drawn. Over a picture, which never cuts it, it is painted once,
 *    after the picture where more of the picture's card stands behind it than before it, else before it.
 *
 * Every reasoning is in the paper's across (x on the paper), the depth along the ground away from the eye (`w`) and
 * the height, so a view that is not a camera's (a unit's oblique, viewOfAffine) is ordered by the same rules.
 */
import * as polyclip from 'polyclip-ts';
import type { XY } from '../lib/geo.js';

export type Pt = [number, number];
/** A region on the paper: polygons, each an outline and its holes. */
export type Region = Pt[][][];
export type BB = { x0: number; y0: number; x1: number; y1: number };

/**
 * A parallel view: `toPaper` a point of the ground at a height to the paper; `r` the ground's direction across the
 * paper (paper x grows along it), `w` the horizontal direction away from the eye (a unit vector, square to `r`), `up`
 * the paper's units a metre of height rises.
 */
export interface View {
  r: XY; w: XY; up: number; toPaper(p: XY, z: number): Pt;
  /** What a view made here is made of, to the last bit (viewOfCamera's, viewOfAffine's): two views with the same are one view, and what is worked out for a thing seen in it is kept for the next drawing in it (`keptFor`). None for a view made by hand. */
  id?: string;
}
/** The view of a camera (drawAxonometric): `d` the line of sight across the ground, away from the eye; `r` the paper's right; a point (p, z) at (p·r, -(p·d sinE + z cosE)). */
export function viewOfCamera(d: XY, r: XY, sinE: number, cosE: number): View {
  return { r, w: d, up: cosE, toPaper: (p, z) => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)], id: `cam${keyOf([d.x, d.y, r.x, r.y, sinE, cosE])}` };
}
/** An oblique view (unitAxo's UnitView): a point (p, z) at (p.x ux + p.y vx, p.x uy + p.y vy - z up). */
export function viewOfAffine(ux: number, uy: number, vx: number, vy: number, up: number): View {
  // (the depth: the horizontal direction along which the paper's x does not change, that way on which a point farther
  // off stands higher on the paper)
  const l = Math.hypot(ux, vx) || 1, w0 = { x: vx / l, y: -ux / l }, sgn = uy * w0.x + vy * w0.y < 0 ? 1 : -1;
  return { r: { x: ux, y: vx }, w: { x: w0.x * sgn, y: w0.y * sgn }, up, toPaper: (p, z) => [p.x * ux + p.y * vx, p.x * uy + p.y * vy - z * up], id: `aff${keyOf([ux, uy, vx, vy, up])}` };
}

// ---------- work kept from one drawing for the next ----------
// (A deck draws its town from one eye again and again, the scheme and its options changed in it, and each unit's
// furniture on floor after floor. What is worked out for the same thing in the same view comes out the same to the
// last bit, so it is kept and given again, not worked out again: polygon clipping, exact and slow (its arithmetic in
// decimals), most of all. Each is keyed by all it is worked out from, written out to the last bit (`keyOf`), so a
// drawing is the same, byte for byte, whatever was drawn before it.)

/** Numbers, arrays and plain objects written out to the last bit: a number as JavaScript writes it back (its shortest exact form), -0 apart from 0; an object's fields in their order. */
export function keyOf(x: unknown): string {
  if (typeof x === 'number') return x === 0 && 1 / x < 0 ? '-0' : `${x}`;
  if (Array.isArray(x)) { let s = '['; for (let i = 0; i < x.length; i++) s += (i ? ',' : '') + keyOf(x[i]); return `${s}]`; }
  if (x && typeof x === 'object') { let s = '{'; for (const k in x) s += `${k}:${keyOf((x as Record<string, unknown>)[k])},`; return `${s}}`; }
  return String(x);
}
type ClipOp = 'union' | 'difference' | 'intersection';
/** Clips made, by what they were made of: the last few thousand, the one used last kept longest. */
const clipsMade = new Map<string, { out: Pt[][][]; size: number }>();
const CLIPS_KEPT = { count: 6000, size: 24e6 };
let clipsSize = 0;
/**
 * A polygon clipping (polyclip-ts's union, difference or intersection of a region and others), or, made before of the
 * same polygons to the last bit, the one made then: a fresh copy, for the caller to keep as its own. One that fails is
 * not kept, so it fails again as it did. A shape with a point that is not finite is never handed to the clipping,
 * which cannot place it and fails on it: it is refused (`refuse`), and the clipping made of the rest (`clipFinite`).
 */
function clip(op: ClipOp, geom: unknown, ...more: unknown[]): Region {
  const key = op + keyOf(more.length ? [geom, more] : [geom]);
  // (a number that is not finite is written out in a key as NaN or Infinity, and nothing else in a key is)
  if (/NaN|Infinity/.test(key)) return clipFinite(op, [geom, ...more]);
  let had = clipsMade.get(key);
  if (had) { clipsMade.delete(key); clipsMade.set(key, had); }
  else {
    const out = polyclip[op](geom as never, ...(more as never[])) as unknown as Pt[][][];
    had = { out, size: key.length + 16 * out.reduce((t, pg) => t + pg.reduce((u, rg) => u + rg.length, 0), 0) };
    clipsMade.set(key, had);
    clipsSize += had.size;
    for (const [k, c] of clipsMade) { if (clipsMade.size <= CLIPS_KEPT.count && clipsSize <= CLIPS_KEPT.size) break; clipsMade.delete(k); clipsSize -= c.size; }
  }
  return had.out.map((pg) => pg.map((rg) => rg.map((p) => [p[0], p[1]] as Pt)));
}
/**
 * A clipping of a region and others (each a polygon, an outline and its holes, or several, as polyclip-ts takes them)
 * some of whose points are not finite: each polygon with such a point refused, and the clipping made of the rest, as
 * though the refused were not there (a union of what is left; a difference of nothing, or an intersection with
 * nothing, nothing). Not kept, so refused, and counted, again when asked again.
 */
function clipFinite(op: ClipOp, geoms: unknown[]): Region {
  const [g0, ...gs] = geoms.map((g) => {
    const pgs = (typeof (g as number[][][])[0]?.[0]?.[0] === 'number' ? [g] : g) as Pt[][][];
    return pgs.filter((pg) => {
      const bad = pg.flat().find((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]));
      if (bad) refuse(`a shape with a point that is not finite (${bad[0]}, ${bad[1]})`);
      return !bad;
    });
  });
  const rest = gs.filter((g) => g.length);
  if (op === 'union') { const all = g0.length ? [g0, ...rest] : rest; return all.length ? (polyclip.union(all[0] as never, ...(all.slice(1) as never[])) as unknown as Region) : []; }
  if (!g0.length || (op === 'intersection' && rest.length < gs.length)) return [];
  return polyclip[op](g0 as never, ...(rest as never[])) as unknown as Region;
}
/** Each view's things' pieces, by their blocks: the last few views', the one drawn in last kept longest. */
const keptViews = new Map<string, Map<string, Piece[]>>();
const VIEWS_KEPT = { count: 24, things: 40000 };
/** What is kept for a view (its things' pieces, and on them all that is worked out from them), or null for a view made by hand. */
function keptFor(v: View): Map<string, Piece[]> | null {
  if (!v.id) return null;
  let k = keptViews.get(v.id);
  if (k) { keptViews.delete(v.id); keptViews.set(v.id, k); return k; }
  keptViews.set(v.id, (k = new Map()));
  let things = 0;
  for (const m of keptViews.values()) things += m.size;
  for (const [id, m] of keptViews) { if (keptViews.size <= VIEWS_KEPT.count && things <= VIEWS_KEPT.things) break; if (m === k) break; keptViews.delete(id); things -= m.size; }
  return k;
}
/** Let go of all that is kept from one drawing for the next (a check that times a drawing from nothing; or to free the memory). */
export function forgetKept(): void { keptViews.clear(); clipsMade.clear(); clipsSize = 0; }

/** A vertical prism: a footprint (an outline and its holes, either winding, read even-odd) from z0 up to z1. Glass is ordered but hides nothing. */
export interface Block { rings: XY[][]; z0: number; z1: number; glass?: boolean }
/**
 * A picture's card: its foot on the ground; half its width across the paper and its height over its foot on the
 * paper, the drawing's units, and how far the picture reaches under its foot on the paper (`below`: a flat tree's bar
 * on the ground, a bicycle's nearer wheel); `reach`, how far it reaches round its foot on the ground, metres (a
 * crown's radius).
 */
export interface Card {
  p: XY; half: number; top: number; below?: number; reach?: number;
  /** How high over its foot on the paper its crown begins: under it the picture paints only its stem, `stem` either side of its middle (the drawing's units). Where not given, the picture paints all its box. */
  crown?: number; stem?: number;
}
/** Something that stands: a solid (`blocks`) or a card. */
export interface Stand {
  blocks?: Block[];
  card?: Card;
  /** Half the width of the thing's own outline, the drawing's units: a cut for it is that much wider, so its line shows whole over what it hides. */
  pen?: number;
  /** Farthest first where no rule decides (a larger key first): the depth of its footprint's middle, or its foot's. Ties by place in the list. */
  key: number;
  /** Planting is laid first where nothing holds it back (0), so it can be drawn in a few paths; what stands after (1, the default). */
  rank?: 0 | 1;
  /**
   * False where a solid is not drawn as its blocks' slab: a hedge's band with a rounded top, a fence drawn as its rails
   * and posts, seen through. Its slab's outline is drawn nowhere, so it never cuts a picture: the picture is taken
   * whole on its trunk's side of it. (Where not said, a solid is drawn as its slab.)
   */
  slabDrawn?: boolean;
  /**
   * Where a solid not drawn as its slab draws on the paper, where it is seen through (a fence: its rails and its
   * posts, each a line from point to point, `hw` half their stroke's width). Glass it runs through, painted after it,
   * is cut only along these where it stands nearer: through the panel between them the glass is seen. So is a solid
   * not drawn as its slab and not seen through (a hedge) that it runs across.
   */
  lines?: { paths: Pt[][]; hw: number };
  /**
   * Where a solid drawn as its slab draws only part of its blocks' outline on the paper (a vehicle: its side profile
   * carried across its width, in the box that holds it), the paper it paints, as polygons. Glass painted after it is
   * cut only within these, grown by its pen: past them, within the box, nothing of it is drawn and the glass is seen.
   * So too a solid not drawn as its slab whose drawing is its shape (a hill of Flamingo's busy ground: its dome, over
   * an upright at its oval's middle): it is there only within these, grown by its pen, and hides a point (`hides`,
   * `hidesBeside`, `covers`, `nearestAt`) only there; painted before a picture it stands in front of, where a ring of
   * rules leaves no other way, it cuts the picture only there too.
   */
  shape?: Pt[][];
  /**
   * A mound over an oval of the ground (a hill of Flamingo's busy ground): `p` the point under its middle, `a` the
   * oval's half width across the paper, `c` its half depth along the line of sight, `h` the height of its dome. Against
   * a solid seen through (`lines`: a fence) it stands by its dome where the fence's line passes its middle, the dome
   * taken as half an ellipsoid over the oval: the fence wholly in front where it passes before the middle and its top
   * stands above the dome there, wholly behind where its top is under the dome there (the fence runs into the hill) or
   * it passes behind the middle; the two painted whole, the one in front after. Weighed as its blocks, a fence that
   * crossed its oval was cut in two where it passed the middle's depth, its far end lost behind the dome though it ran
   * in front of nearly all the hill (Lidcombe's Flamingo, page 7); weighed by its line at the middle alone, a fence
   * that ran into the dome just before its middle was drawn across the hill's face, its posts' feet on the dome (pages
   * 4 to 14). A picture whose foot lies on the oval stands on the hill: painted after it, whole, as on the ground it was;
   * a fence behind the hill, met on the paper, is painted before the picture too.
   */
  oval?: { p: XY; a: number; c: number; h: number };
  /** A name, for a message. */
  tag?: string;
}
export interface Ordered {
  /** Indices into the things, in the order they are painted. */
  order: number[];
  /** For each thing, where it is not drawn (the parts of things painted before it that stand in front of it), or null. */
  hide: (Region | null)[];
  /** Each thing's box on the paper (its card, or its pieces' outline), or null. */
  boxes: (BB | null)[];
  /** For each thing, the things that stand in front of it somewhere. */
  front: number[][];
  /**
   * For each glass, the lines on the paper along which it is cut where it runs into a solid drawn as its slab (where
   * their faces meet, a crease), each where the cut is seen: the glass shown on its side of the line and hidden just
   * past it; else null. Each laid the glass's own pen (`pen`) into the glass's side of the cut, so a line drawn along it
   * in that pen, the glass's own edge where it enters the solid, lies whole where the glass is seen, the outer edge of
   * its ink on the cut's.
   */
  creases: (Pt[][] | null)[];
  stats: {
    /** Pairs that meet on the paper. */
    pairs: number;
    /** Times the rules held each other in a ring, broken by a cut. */
    rings: number;
    /** Things cut. */
    cuts: number;
    /** Cuts that could not be made (the thing left whole). */
    clipFailures: number;
    /** Shapes refused before a cut, a point of theirs not finite (refusedShapes; the cut made of the rest). */
    refused: number;
    /** Pairs that run into each other: a crown into a solid, or two footprints at heights both reach. */
    tangled: number;
    /** A solid's drawn regions met with a picture's box, part by part (`reads`), and of those, the parts cut into their pieces exactly (`exactReads`): a part with a hole, one whose depths there come near the picture's plane, or one that meets the box in no more than a sliver. The rest read off the part clipped to the box alone. */
    reads: number;
    exactReads: number;
  };
  /** The thing truly nearest the eye at a point of the paper, or -1. */
  nearestAt(X: number, Y: number): number;
  /** Whether a point (p, z) is covered on the paper by something nearer the eye (but the things `except`). */
  hides(p: XY, z: number, except?: number[] | Set<number>): boolean;
  /**
   * Whether the paper beside a point (p, z) is covered, where `q` at the same height lies on it (a track of the stroke
   * of a line drawn through (p, z)), by something nearer the eye than the point (but the things `except`): a thing seen
   * at both is judged at (p, z), where the line is; one seen at q alone, its edge between the two, at q.
   */
  hidesBeside(p: XY, z: number, q: XY, except?: number[] | Set<number>): boolean;
  /** The things nearer the eye than a point (p, z) at its point of the paper. */
  covers(p: XY, z: number): number[];
  /** Each thing's name, as given (`tag`). */
  tags: (string | undefined)[];
}

interface Piece {
  plan: XY[]; z0: number; z1: number; glass: boolean; paper: Pt[]; bb: BB; s0: number; s1: number; faces?: Face[]; /** The block of its thing it is a piece of. */ blk: number;
  /** Where each other piece it has been weighed against stands nearer the eye than it (nearerRegion's, kept). */
  under?: Map<Piece, Pt[][]>;
}
type Prep = View & { S: (q: XY) => number; T: (q: XY) => number; ray: (X: number, Y: number) => XY; vz: XY };

const snap = (x: number) => Math.round(x * 1e6) / 1e6;
const bbOf = (pts: Pt[]): BB => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; };
const bbMeet = (a: BB, b: BB, m = 0) => a.x0 <= b.x1 + m && b.x0 <= a.x1 + m && a.y0 <= b.y1 + m && b.y0 <= a.y1 + m;
const bbJoin = (a: BB, b: BB): BB => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const areaOf = (pts: Pt[]) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const planSigned = (pg: XY[]) => { let s = 0; for (let i = 0; i < pg.length; i++) { const a = pg[i], b = pg[(i + 1) % pg.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
const planArea = (pg: XY[]) => Math.abs(planSigned(pg));

/** The view, with what the rules read off it: across (S) and depth (T) of a ground point, and the line of sight through a point of the paper (its ground point, and how that moves a metre up). */
function prep(v: View): Prep {
  const O = v.toPaper({ x: 0, y: 0 }, 0), A = v.toPaper({ x: 1, y: 0 }, 0), B = v.toPaper({ x: 0, y: 1 }, 0);
  const r = { x: A[0] - O[0], y: B[0] - O[0] }, b = { x: A[1] - O[1], y: B[1] - O[1] }, det = r.x * b.y - r.y * b.x || 1e-12;
  const solve = (X: number, Y: number): XY => ({ x: (b.y * X - r.y * Y) / det, y: (-b.x * X + r.x * Y) / det });
  return { ...v, S: (q) => q.x * r.x + q.y * r.y, T: (q) => q.x * v.w.x + q.y * v.w.y, ray: (X, Y) => solve(X - O[0], Y - O[1]), vz: solve(0, v.up) };
}

/** The convex hull of points, its corners on a grid of a millionth. */
export function hull(pts: Pt[]): Pt[] {
  // (corners one above the other on the paper sorted by their height, not by a difference in the fifteenth place,
  // which ran the chain up and down a wall square to the paper and lost its top)
  const p = pts.map(([x, y]) => [snap(x), snap(y)] as Pt).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], hi: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
/** How far two convex polygons run into each other (the least over their edges' normals); not more than 0 where they are apart. */
function overlapDepth(a: Pt[], b: Pt[]): number {
  let least = Infinity;
  for (const rg of [a, b]) for (let i = 0; i < rg.length; i++) {
    const p = rg[i], q = rg[(i + 1) % rg.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny);
    if (l < 1e-12) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const s of a) { const k = (s[0] * nx + s[1] * ny) / l; if (k < a0) a0 = k; if (k > a1) a1 = k; }
    for (const s of b) { const k = (s[0] * nx + s[1] * ny) / l; if (k < b0) b0 = k; if (k > b1) b1 = k; }
    least = Math.min(least, Math.min(a1, b1) - Math.max(a0, b0));
    if (least <= 0) return least;
  }
  return least;
}
/** The part of convex polygon `a` within convex polygon `b` (on the paper). */
function clipConvex(a: Pt[], b: Pt[]): Pt[] {
  const sg = Math.sign(areaOf(b)) || 1;
  let out = a;
  for (let i = 0; i < b.length && out.length; i++) {
    const p = b[i], q = b[(i + 1) % b.length], side = (s: Pt) => sg * ((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]));
    const next: Pt[] = [];
    for (let j = 0; j < out.length; j++) {
      const c = out[j], e = out[(j + 1) % out.length], sc = side(c), se = side(e);
      if (sc >= 0) next.push(c);
      if ((sc > 0 && se < 0) || (sc < 0 && se > 0)) { const u = sc / (sc - se); next.push([c[0] + (e[0] - c[0]) * u, c[1] + (e[1] - c[1]) * u]); }
    }
    out = next;
  }
  return out;
}
/** The part of a convex footprint on one side of the upright plane at depth t: nearer the eye (`near`) or farther. */
function cutAt(poly: XY[], T: (q: XY) => number, t: number, near: boolean): XY[] {
  const out: XY[] = [], side = (q: XY) => (near ? t - T(q) : T(q) - t);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) { const u = sa / (sa - sb); out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }); }
  }
  return out;
}
/** Whether the half-line from p along u meets a convex footprint. */
function halfLineMeets(poly: XY[], p: XY, u: XY): boolean {
  return poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length], fx = b.x - a.x, fy = b.y - a.y, den = u.x * fy - u.y * fx;
    if (Math.abs(den) < 1e-12) return false;
    const t = ((a.x - p.x) * fy - (a.y - p.y) * fx) / den, s = ((a.x - p.x) * u.y - (a.y - p.y) * u.x) / den;
    return t > 1e-9 && s >= -1e-9 && s <= 1 + 1e-9;
  });
}
/** A ring without its closing duplicate, repeated corners or corners on a straight run. */
function clean(rg: XY[]): XY[] {
  let pts = rg.filter((p, i) => { const q = rg[(i + 1) % rg.length]; return Math.hypot(q.x - p.x, q.y - p.y) > 1e-6; });
  for (let again = true; again && pts.length > 3;) {
    again = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(cr) < 1e-9 * Math.max(1, Math.hypot(c.x - a.x, c.y - a.y))) { pts = pts.filter((_, j) => j !== i); again = true; break; }
    }
  }
  return pts.length >= 3 ? pts : [];
}
function isConvex(rg: XY[]): boolean {
  let sign = 0;
  for (let i = 0; i < rg.length; i++) {
    const a = rg[i], b = rg[(i + 1) % rg.length], c = rg[(i + 2) % rg.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-12) continue;
    if (sign === 0) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false;
  }
  return true;
}
/** Counter-clockwise (the ground's y up). */
const ccw = (pg: XY[]) => (planSigned(pg) < 0 ? [...pg].reverse() : pg);

/**
 * A footprint (an outline and its holes, any winding, read even-odd) in convex pieces, counter-clockwise: cut into
 * slabs across the paper at each of its corners, each slab into the quadrilaterals between pairs of its edges, then
 * joined while what two make is still convex. The pieces tile the footprint; none overlaps another.
 */
export function convexPieces(rings: XY[][], v: View): XY[][] {
  const V = prep(v), rs = rings.map(clean).filter((rg) => rg.length >= 3);
  if (!rs.length) return [];
  if (rs.length === 1 && isConvex(rs[0])) return [ccw(rs[0])];
  const { S, T } = V;
  const edges: { a: XY; b: XY; sa: number; sb: number }[] = [];
  for (const rg of rs) rg.forEach((a, i) => { const b = rg[(i + 1) % rg.length], sa = S(a), sb = S(b); if (Math.abs(sa - sb) > 1e-9) edges.push(sa < sb ? { a, b, sa, sb } : { a: b, b: a, sa: sb, sb: sa }); });
  const ss = [...new Set(rs.flat().map((q) => Math.round(S(q) * 1e7) / 1e7))].sort((a, b) => a - b);
  const at = (e: { a: XY; b: XY; sa: number; sb: number }, s: number): XY => { const u = Math.max(0, Math.min(1, (s - e.sa) / (e.sb - e.sa))); return { x: e.a.x + (e.b.x - e.a.x) * u, y: e.a.y + (e.b.y - e.a.y) * u }; };
  // (each slab's quadrilaterals, a run of slabs between the same two edges kept as one)
  type Q = { lo: number; hi: number; s0: number; s1: number };
  const open = new Map<string, Q>(), done: Q[] = [];
  for (let k = 0; k + 1 < ss.length; k++) {
    const s0 = ss[k], s1 = ss[k + 1], m = (s0 + s1) / 2;
    if (s1 - s0 < 1e-9) continue;
    const cross = edges.map((e, i) => ({ e, i })).filter(({ e }) => e.sa <= s0 + 1e-6 && e.sb >= s1 - 1e-6).sort((p, q) => T(at(p.e, m)) - T(at(q.e, m)) || p.i - q.i);
    const now = new Set<string>();
    for (let j = 0; j + 1 < cross.length; j += 2) {
      const key = `${cross[j].i}|${cross[j + 1].i}`;
      now.add(key);
      const q = open.get(key);
      if (q && Math.abs(q.s1 - s0) < 1e-9) q.s1 = s1;
      else { if (q) done.push(q); open.set(key, { lo: cross[j].i, hi: cross[j + 1].i, s0, s1 }); }
    }
    for (const [key, q] of open) if (!now.has(key)) { done.push(q); open.delete(key); }
  }
  done.push(...open.values());
  const pieces = done.map((q) => [at(edges[q.lo], q.s0), at(edges[q.lo], q.s1), at(edges[q.hi], q.s1), at(edges[q.hi], q.s0)]).map(clean).filter((pg) => pg.length >= 3 && planArea(pg) > 1e-6);
  // (joined while convex: two pieces whose hull is no larger than the two, touching along a side and convex together)
  const hullPlan = (pts: XY[]) => hull(pts.map((q) => [q.x, q.y] as Pt)).map(([x, y]) => ({ x, y }));
  for (let merged = true; merged && pieces.length > 1 && pieces.length < 400;) {
    merged = false;
    const boxes = pieces.map((pg) => bbOf(pg.map((q) => [q.x, q.y] as Pt)));
    outer: for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      if (!bbMeet(boxes[i], boxes[j], 1e-6)) continue;
      const h = hullPlan([...pieces[i], ...pieces[j]]), sum = planArea(pieces[i]) + planArea(pieces[j]);
      if (planArea(h) <= sum * (1 + 1e-6) + 1e-6) { pieces[i] = clean(h); pieces.splice(j, 1); merged = true; break outer; }
    }
  }
  return pieces.map(ccw);
}

/**
 * The height at which the line of sight through paper point (X, Y) first meets a convex prism (a counter-clockwise
 * footprint from z0 to z1), or null where it misses: it is inside the prism where it is over the footprint between z0
 * and z1, an interval of heights, the top of which is where it enters.
 */
export function rayHeight(piece: { plan: XY[]; z0: number; z1: number }, X: number, Y: number, v: View): number | null {
  const V = prep(v);
  return rayIn(piece, V.ray(X, Y), V.vz);
}
function rayIn(c: { plan: XY[]; z0: number; z1: number }, o: XY, vz: XY): number | null {
  let lo = c.z0, hi = c.z1;
  const pg = c.plan;
  for (let i = 0; i < pg.length; i++) {
    const a = pg[i], b = pg[(i + 1) % pg.length], m = { x: b.y - a.y, y: -(b.x - a.x) };   // (outward, counter-clockwise)
    const mv = m.x * vz.x + m.y * vz.y, rhs = m.x * (a.x - o.x) + m.y * (a.y - o.y);
    if (Math.abs(mv) < 1e-12) { if (rhs < -1e-9) return null; continue; }
    const z = rhs / mv;
    if (mv > 0) hi = Math.min(hi, z); else lo = Math.max(lo, z);
    if (lo > hi + 1e-9) return null;
  }
  return hi;
}

/**
 * A convex prism's faces turned to the eye (its walls that face it, and its roof), each its outline on the paper and
 * the height at which the line of sight through a point of the paper meets it, as a plane over the paper (a X + b Y +
 * c). They tile the prism's outline on the paper, and on each the line of sight enters the prism there.
 */
type Face = { poly: Pt[]; h: [number, number, number]; /** A wall's: its foot on the ground, a to b, and its outward side (not of unit length). */ e?: { a: XY; b: XY; n: XY } };
function facesOf(pc: { plan: XY[]; z0: number; z1: number }, V: Prep): Face[] {
  const out: Face[] = [], pg = pc.plan, o0 = V.ray(0, 0), oX = V.ray(1, 0), oY = V.ray(0, 1);
  for (let i = 0; i < pg.length; i++) {
    const a = pg[i], b = pg[(i + 1) % pg.length], m = { x: b.y - a.y, y: -(b.x - a.x) };   // (outward, counter-clockwise)
    const mw = m.x * V.w.x + m.y * V.w.y, mv = m.x * V.vz.x + m.y * V.vz.y;
    if (mw > -1e-9 || Math.abs(mv) < 1e-12) continue;
    // (on the wall's plane: m·(o + vz z - a) = 0, o the line of sight's ground point, affine in the paper's X and Y)
    const zAt = (o: XY) => (m.x * (a.x - o.x) + m.y * (a.y - o.y)) / mv, c = zAt(o0);
    out.push({ poly: [V.toPaper(a, pc.z0), V.toPaper(b, pc.z0), V.toPaper(b, pc.z1), V.toPaper(a, pc.z1)], h: [zAt(oX) - c, zAt(oY) - c, c], e: { a, b, n: m } });
  }
  out.push({ poly: pg.map((q) => V.toPaper(q, pc.z1)), h: [0, 0, pc.z1] });
  return out;
}
/**
 * The part of a convex polygon where a X + b Y + c > 0, closed: a corner on the line itself (where two faces' planes
 * meet at a corner of both, as a fence's post meets a hedge's wall) is a corner of the part, kept, else the part loses
 * the sliver between it and its neighbours. A sign is read within 1e-9 (heights, metres) of the line as on it; and
 * where no corner lies past the line (two faces in one plane, as two buildings drawn on one footprint), there is none.
 */
function halfPlane(pg: Pt[], [a, b, c]: [number, number, number]): Pt[] {
  const sg = pg.map((p) => { const v = a * p[0] + b * p[1] + c; return v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0; });
  if (!sg.includes(1)) return [];
  const out: Pt[] = [], f = (p: Pt) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < pg.length; i++) {
    const p = pg[i], q = pg[(i + 1) % pg.length], sp = sg[i], sq = sg[(i + 1) % pg.length];
    if (sp >= 0) out.push(p);
    if (sp * sq < 0) { const fp = f(p), u = fp / (fp - f(q)); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
  }
  return out;
}
/**
 * Where on the paper convex prism `a` stands nearer the eye than convex prism `b`, where both are seen there: the line
 * of sight meets a higher (so nearer: it falls as it runs away). Exact, face against face: convex pieces of the paper.
 */
function nearerRegion(a: Piece, b: Piece, V: Prep): Pt[][] {
  // (kept on `b`: its pieces are kept for its view, so asked again, in this drawing or the next in the view, it is
  // given again; its polygons read, never changed)
  let had = b.under?.get(a);
  if (!had) { had = nearerMade(a, b, V); (b.under ??= new Map()).set(a, had); }
  return had;
}
function nearerMade(a: Piece, b: Piece, V: Prep): Pt[][] {
  const out: Pt[][] = [];
  a.faces ??= facesOf(a, V); b.faces ??= facesOf(b, V);
  for (const fa of a.faces) for (const fb of b.faces) {
    const both = clipConvex(fa.poly, fb.poly);
    if (both.length < 3 || Math.abs(areaOf(both)) < 1e-9) continue;
    const pg = halfPlane(both, [fa.h[0] - fb.h[0], fa.h[1] - fb.h[1], fa.h[2] - fb.h[2]]);
    if (pg.length >= 3 && Math.abs(areaOf(pg)) > 1e-9) out.push(pg);
  }
  return out;
}

/**
 * Where convex prism `a` runs into convex prism `b`, on the paper: the line where their faces meet, face against face
 * (where the line of sight meets both at one height), each stretch from one edge of the two faces' overlap to another,
 * and `n` the unit square to it on the side where `b` stands nearer. None where the two faces lie in one plane, or
 * where one stands nearer over all their overlap.
 */
function creaseOf(a: Piece, b: Piece, V: Prep): { a: Pt; b: Pt; n: Pt }[] {
  const out: { a: Pt; b: Pt; n: Pt }[] = [];
  a.faces ??= facesOf(a, V); b.faces ??= facesOf(b, V);
  for (const fa of a.faces) for (const fb of b.faces) {
    const both = clipConvex(fa.poly, fb.poly);
    if (both.length < 3 || Math.abs(areaOf(both)) < 1e-9) continue;
    const A = fb.h[0] - fa.h[0], B = fb.h[1] - fa.h[1], C = fb.h[2] - fa.h[2], l = Math.hypot(A, B);
    if (!(l > 1e-12)) continue;
    const f = (p: Pt) => A * p[0] + B * p[1] + C, sg = both.map((p) => { const w = f(p); return w > 1e-9 ? 1 : w < -1e-9 ? -1 : 0; });
    if (!sg.includes(1) || !sg.includes(-1)) continue;
    const on: Pt[] = [];
    both.forEach((p, i) => {
      const q = both[(i + 1) % both.length], sp = sg[i], sq = sg[(i + 1) % both.length];
      if (sp === 0) on.push(p);
      if (sp * sq < 0) { const fp = f(p), u = fp / (fp - f(q)); on.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
    });
    // (its two ends: the farthest apart along the line)
    const dir: Pt = [B / l, -A / l], along = (p: Pt) => p[0] * dir[0] + p[1] * dir[1];
    let lo = on[0], hi = on[0];
    for (const p of on) { if (along(p) < along(lo)) lo = p; if (along(p) > along(hi)) hi = p; }
    if (along(hi) - along(lo) > 1e-9) out.push({ a: lo, b: hi, n: [A / l, B / l] });
  }
  return out;
}

/** Where a convex footprint lies along the line of sight at the place `s` across the paper: its nearest and farthest depth there. */
function depthSpan(plan: XY[], s: number, V: Prep): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < plan.length; i++) {
    const a = plan[i], b = plan[(i + 1) % plan.length], sa = V.S(a), sb = V.S(b);
    if ((sa - s) * (sb - s) > 0) continue;
    const ta = V.T(a), tb = V.T(b);
    if (Math.abs(sb - sa) < 1e-12) { lo = Math.min(lo, ta, tb); hi = Math.max(hi, ta, tb); continue; }
    const t = ta + ((tb - ta) * (s - sa)) / (sb - sa);
    lo = Math.min(lo, t); hi = Math.max(hi, t);
  }
  return [lo, hi];
}
const paperOf = (plan: XY[], z0: number, z1: number, v: View): Pt[] => hull(plan.flatMap((q) => [v.toPaper(q, z0), v.toPaper(q, z1)]));
/** A convex shape on the paper grown by `w` all round (its outline's half width), as an octagon would grow it. */
function grown(pts: Pt[], w: number): Pt[] {
  if (!(w > 0)) return pts;
  const k = w * 0.9239, j = w * 0.3827;
  const offs: Pt[] = [[k, j], [j, k], [-j, k], [-k, j], [-k, -j], [-j, -k], [j, -k], [k, -j]];
  return hull(pts.flatMap(([x, y]) => offs.map(([ox, oy]) => [x + ox, y + oy] as Pt)));
}
const closed = (pg: Pt[]): Pt[] => { const q = pg.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as Pt); return [...q, q[0]]; };

/** A drawn region of a solid: a wall's (its foot on the ground, a to b, its outward side) or a roof's, the height of the block's top; the depth along the ground of its plane under a point of the paper (a X + b Y + c); its parts on the paper, each an outline and its holes. */
type Drawn = { wall: { a: XY; b: XY; n: XY } | null; z1: number; Tp: [number, number, number]; parts: Pt[][][]; bb: BB; /** How deep it lies in a picture's box (depthsIn's, kept: by the box and the depth), and the reads made for it. */ read?: Map<string, DepthRead> };
type DepthRead = { lo: number; hi: number; area: number; cross: boolean; reads: number; exactReads: number };
/** A solid's drawn regions, kept on its pieces: the same pieces (the same blocks in the same view) have the same. */
const drawnKept = new WeakMap<Piece[], Drawn[]>();
/** A drawn region that hides a picture: all of it, or (`t`) only where its plane is nearer the eye than depth t. */
type Hiding = { R: Drawn; t?: number };
/** A ring without its closing point. */
const open = (rg: Pt[]): Pt[] => (rg.length > 1 && rg[0][0] === rg[rg.length - 1][0] && rg[0][1] === rg[rg.length - 1][1] ? rg.slice(0, -1) : rg);
const isConvexPt = (rg: Pt[]) => isConvex(rg.map(([x, y]) => ({ x, y })));
/** The side of a footprint's ring (`rings`, cleaned as convexPieces cleans them) on which a piece's wall from a to b lies: its ring and its edge, and the edge's ends. */
function edgeOf(rings: XY[][], a: XY, b: XY): { ri: number; ei: number; a: XY; b: XY } | null {
  for (let ri = 0; ri < rings.length; ri++) {
    const rg = rings[ri];
    for (let ei = 0; ei < rg.length; ei++) {
      const u = rg[ei], w = rg[(ei + 1) % rg.length], dx = w.x - u.x, dy = w.y - u.y, l = Math.hypot(dx, dy);
      if (l < 1e-9) continue;
      const on = (q: XY) => { const tt = ((q.x - u.x) * dx + (q.y - u.y) * dy) / (l * l); return Math.abs((q.x - u.x) * dy - (q.y - u.y) * dx) / l < 1e-5 && tt > -1e-6 && tt < 1 + 1e-6; };
      if (on(a) && on(b)) return { ri, ei, a: u, b: w };
    }
  }
  return null;
}
const inRingsEO = (p: XY, rings: XY[][]) => { let c = false; for (const rg of rings) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const a = rg[i], b = rg[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const nearestOnSeg = (p: XY, a: XY, b: XY): XY => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-12, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return { x: a.x + dx * u, y: a.y + dy * u }; };
/** Whether segment a b meets a polygon (an outline and its holes, read even-odd) on the paper. */
function segMeets(a: Pt, b: Pt, pg: Pt[][]): boolean {
  const inside = (q: Pt) => { let c = false; for (const rg of pg) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const u = rg[i], w = rg[j]; if ((u[1] > q[1]) !== (w[1] > q[1]) && q[0] < ((w[0] - u[0]) * (q[1] - u[1])) / (w[1] - u[1]) + u[0]) c = !c; } return c; };
  if (inside(a) || inside(b)) return true;
  const cr = (o: Pt, p: Pt, q: Pt) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (const rg of pg) for (let i = 0; i + 1 < rg.length; i++) {
    const c = rg[i], d = rg[i + 1];
    if (Math.sign(cr(a, b, c)) * Math.sign(cr(a, b, d)) < 0 && Math.sign(cr(c, d, a)) * Math.sign(cr(c, d, b)) < 0) return true;
  }
  return false;
}

/**
 * Every cut the clipping could not make, wherever it was asked (the order's own, a thing's clip, a line's cut, a
 * neighbour trimmed off the site): each counted here, the first told on the console, and the thing left whole. A
 * drawing reads how many of its own failed as the count's rise while it was drawn (`stats.clipFailures`), and a check
 * fails on any.
 */
let clipFailed = 0, clipWarned = false;
export function clipFailures(): number { return clipFailed; }
export function clipFailure(e: unknown, what = 'a cut'): void {
  clipFailed++;
  if (!clipWarned) { clipWarned = true; console.warn(`occlusion: ${what} could not be made, the thing left whole (${(e as Error)?.message ?? e})`); }
}
/**
 * A shape with a point that is not finite (NaN, or infinite: a thing's own numbers wrong, or a width or a box worked
 * out of them) is not handed to the clipping, which cannot place it and fails on it: it is refused before the cut,
 * counted here, the first told on the console, and the cut made of the rest, as though it were not there (a thing's
 * box with such a side frames no cut, the thing drawn as it is). A drawing reads how many of its own were refused as
 * the count's rise while it was drawn (`stats.refused`), and a check fails on any. The thing left whole, above, is
 * for a cut the clipping itself cannot make.
 */
let shapesRefused = 0, refusedTold = false;
export function refusedShapes(): number { return shapesRefused; }
function refuse(what: string): void {
  shapesRefused++;
  if (!refusedTold) { refusedTold = true; console.warn(`occlusion: ${what} refused before a cut`); }
}
/** Cuts that failed and shapes refused, so far: what is worked out while either rises is not kept for the next drawing (worked out again, it fails, or is refused, and is counted, again). */
const troubles = () => clipFailed + shapesRefused;

/**
 * The order the things are painted in, and where each is cut: see the module's note. The things' cards and pens in
 * the paper's units. `frame`, where given, the drawing's box on the paper: nothing outside it is cut. `trace`, where
 * given, takes every rule made, [before, after, hard].
 */
export function standingOrder(things: Stand[], v: View, opts: { frame?: BB; trace?: { rules: [number, number, boolean][] }; /** False: the order and what is nearest alone, no cuts made (`hide` all null). */ cuts?: boolean; /** True: every part of a solid's drawn regions met with a picture's box cut into its pieces exactly, none read off the part clipped to the box alone (for a check that the two agree). */ exact?: boolean } = {}): Ordered {
  const V = prep(v), n = things.length;
  const stats = { pairs: 0, rings: 0, cuts: 0, clipFailures: 0, refused: 0, tangled: 0, reads: 0, exactReads: 0 }, refused0 = shapesRefused;
  const safe = <T>(f: () => T, or: T): T => {
    try { return f(); } catch (e) { stats.clipFailures++; clipFailure(e); return or; }
  };
  // (each solid in convex pieces, each piece on the paper; each card's box on the paper. A solid's pieces, the same
  // blocks seen in the same view, are the ones kept from a drawing before, with all worked out from them)
  const keep = keptFor(v);
  const pieces: Piece[][] = things.map((th) => {
    const bks = th.blocks ?? [], key = keep && bks.length ? keyOf(bks.map((bk) => [bk.rings.map((rg) => rg.map((q) => [q.x, q.y])), bk.z0, bk.z1, !!bk.glass])) : '';
    const had = key ? keep!.get(key) : undefined;
    if (had) return had;
    const made = bks.flatMap((bk, blk) => (bk.z1 > bk.z0 ? convexPieces(bk.rings, v) : []).map((plan): Piece => {
      const paper = paperOf(plan, bk.z0, bk.z1, v), ss = plan.map(V.S);
      return { plan, z0: bk.z0, z1: bk.z1, glass: !!bk.glass, paper, bb: bbOf(paper), s0: Math.min(...ss), s1: Math.max(...ss), blk };
    }));
    if (key) keep!.set(key, made);
    return made;
  });
  const cards: (Pt[] | null)[] = things.map((th) => {
    if (!th.card) return null;
    const { p, half, top, below = 0 } = th.card, [x, y] = v.toPaper(p, 0);
    return [[x - half, y + below], [x + half, y + below], [x + half, y - top], [x - half, y - top]];
  });
  const boxes: (BB | null)[] = things.map((_, i) => (cards[i] ? bbOf(cards[i]!) : pieces[i].length ? pieces[i].map((pc) => pc.bb).reduce(bbJoin) : null));
  const glassOnly = pieces.map((ps) => ps.length > 0 && ps.every((pc) => pc.glass));
  const cardDepth = (i: number) => V.T(things[i].card!.p);
  // (a solid not drawn as its slab and drawn within its shape (a hill: its dome over an upright at its oval's middle) is
  // there only within its shape, grown by its pen: past it nothing of it is drawn, and nothing is hidden by it. Read
  // by its upright alone, it would hide what stands behind the upright's top corners, past the dome, where it is not drawn)
  const drawnWithin = (i: number, X: number, Y: number): boolean => {
    const pen = things[i].pen ?? 0, pen2 = pen * pen;
    let inside = false;
    for (const pg of things[i].shape!) for (let a = 0, c = pg.length - 1; a < pg.length; c = a++) {
      const p = pg[a], q = pg[c];
      if ((p[1] > Y) !== (q[1] > Y) && X < ((q[0] - p[0]) * (Y - p[1])) / (q[1] - p[1]) + p[0]) inside = !inside;
      const dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((X - p[0]) * dx + (Y - p[1]) * dy) / l2)) : 0, ex = p[0] + t * dx - X, ey = p[1] + t * dy - Y;
      if (ex * ex + ey * ey <= pen2) return true;
    }
    return inside;
  };
  // (the line of sight's height where it meets a thing at a point of the paper, the nearest of its pieces or its card's plane; null where it misses)
  const heightAt = (i: number, X: number, Y: number, o: XY, glass = false): number | null => {
    const b = boxes[i];
    if (!b || X < b.x0 || X > b.x1 || Y < b.y0 || Y > b.y1) return null;
    if (things[i].card) { const vw = V.T(V.vz); return Math.abs(vw) < 1e-12 ? null : (cardDepth(i) - V.T(o)) / vw; }
    if (things[i].slabDrawn === false && things[i].shape && !drawnWithin(i, X, Y)) return null;
    let best: number | null = null;
    for (const pc of pieces[i]) {
      if ((pc.glass && !glass) || X < pc.bb.x0 || X > pc.bb.x1 || Y < pc.bb.y0 || Y > pc.bb.y1) continue;
      const z = rayIn(pc, o, V.vz);
      if (z != null && (best == null || z > best)) best = z;
    }
    return best;
  };

  // ---------- a solid's drawn regions ----------
  // (each face of a solid that is seen, where it is seen on the paper: the regions its drawn edges bound. A face is the
  // wall on one side of a footprint's ring, turned to the eye, or one block's roof: its pieces' faces joined, less
  // where another piece of the solid stands nearer; glass none. With the depth along the ground of the face's plane
  // under each point of the paper, `Tp`: the line of sight's ground point and how it moves with height, affine.)
  const T0 = V.T(V.ray(0, 0)), TX = V.T(V.ray(1, 0)) - T0, TY = V.T(V.ray(0, 1)) - T0, Tz = V.T(V.vz);
  const drawnOf = new Map<number, Drawn[]>();
  const regionsOf = (s: number): Drawn[] => {
    const had = drawnOf.get(s) ?? drawnKept.get(pieces[s]);
    if (had) { drawnOf.set(s, had); return had; }
    const failed = troubles(), ps = pieces[s].filter((pc) => !pc.glass), rings = (things[s].blocks ?? []).map((bk) => bk.rings.map(clean).filter((rg) => rg.length >= 3));
    const byKey = new Map<string, Drawn>();
    ps.forEach((P, pi) => {
      P.faces ??= facesOf(P, V);
      const over: Pt[][] = [];
      ps.forEach((Q, qi) => { if (qi !== pi && bbMeet(P.bb, Q.bb) && overlapDepth(P.paper, Q.paper) > 1e-9) over.push(...nearerRegion(Q, P, V)); });
      for (const f of P.faces) {
        let key = `${P.blk}`, wall: Drawn['wall'] = null;
        if (f.e) {
          // (a seam between two of its pieces is within the solid, the next piece in front of it)
          const on = edgeOf(rings[P.blk], f.e.a, f.e.b);
          if (!on) continue;
          key += `:${on.ri}:${on.ei}`; wall = { a: on.a, b: on.b, n: f.e.n };
        } else key += ':roof';
        const cov = over.filter((pg) => overlapDepth(pg, f.poly) > 1e-9);
        const parts: Pt[][][] = cov.length ? safe(() => clip('difference', [[closed(f.poly)]], ...cov.map((pg) => [closed(pg)])), [[closed(f.poly)]]) : [[closed(f.poly)]];
        if (!parts.length) continue;
        const bb = bbOf(parts.flatMap((pg) => pg[0])), had2 = byKey.get(key);
        if (had2) { had2.parts.push(...parts); had2.bb = bbJoin(had2.bb, bb); }
        else byKey.set(key, { wall, z1: P.z1, Tp: [TX + Tz * f.h[0], TY + Tz * f.h[1], T0 + Tz * f.h[2]], parts, bb });
      }
    });
    const out = [...byKey.values()];
    drawnOf.set(s, out);
    // (kept on its pieces for the next drawing in the view; not where a cut failed, or a shape was refused, which,
    // worked out again, fails, or is refused, again as it did)
    if (troubles() === failed) drawnKept.set(pieces[s], out);
    return out;
  };
  const opaque = (s: number) => (things[s].blocks ?? []).filter((bk) => !bk.glass && bk.z1 > bk.z0);
  // (where a solid stands from a picture's foot: along the line of sight through it over the ground, its footprint met
  // only before the foot, only behind it, or on both sides of it, neither, or the foot within it: around)
  const sideOf = (s: number, p: XY): 'before' | 'behind' | 'around' => {
    const bks = opaque(s);
    if (bks.some((bk) => inRingsEO(p, bk.rings))) return 'around';
    const back = { x: -V.w.x, y: -V.w.y }, behind = bks.some((bk) => bk.rings.some((rg) => halfLineMeets(rg, p, V.w))), nearer = bks.some((bk) => bk.rings.some((rg) => halfLineMeets(rg, p, back)));
    return nearer && !behind ? 'before' : behind && !nearer ? 'behind' : 'around';
  };
  // (whether a drawn region of a solid round a picture's foot stands before its trunk: a wall where the foot is on the
  // inner side of its plane; a roof where it covers the trunk on the paper below the roof's height (so nearer the eye
  // than it there), or the solid's outline at its nearest to the foot is nearer the eye than the foot)
  const standsBefore = (s: number, R: Drawn, p: XY, t: number): boolean => {
    if (R.wall) return (p.x - R.wall.a.x) * R.wall.n.x + (p.y - R.wall.a.y) * R.wall.n.y < 0;
    const a = v.toPaper(p, 0), b = v.toPaper(p, R.z1 * (1 - 1e-9));
    if (R.parts.some((pg) => segMeets(a, b, pg))) return true;
    return nearestBefore(s, p, t);
  };
  // (whether a solid's outline at its nearest to a picture's foot is nearer the eye than the foot's depth t)
  const nearestBefore = (s: number, p: XY, t: number): boolean => {
    let best: XY | null = null, bd = Infinity;
    for (const bk of opaque(s)) for (const rg of bk.rings) for (let i = 0; i < rg.length; i++) {
      const q = nearestOnSeg(p, rg[i], rg[(i + 1) % rg.length]), dd = Math.hypot(q.x - p.x, q.y - p.y);
      if (dd < bd) { bd = dd; best = q; }
    }
    return !!best && V.T(best) < t - 1e-6;
  };
  // (what a picture paints: its crown's box and its stem's band, where its card says, and what it lays at its foot as
  // wide as its card, as far over the foot as under it (a flat tree's bar on the ground, a trunk's round end); else all
  // its box)
  const paintOf = (c: number): Pt[][] | null => {
    const cd = things[c].card!, below = cd.below ?? 0;
    if (cd.crown == null || !(cd.crown > -below) || !(cd.crown < cd.top)) return null;
    const [x, y] = v.toPaper(cd.p, 0), w = Math.min(cd.stem ?? cd.half, cd.half);
    const out: Pt[][] = [[[x - cd.half, y - cd.crown], [x + cd.half, y - cd.crown], [x + cd.half, y - cd.top], [x - cd.half, y - cd.top]], [[x - w, y + below], [x + w, y + below], [x + w, y - cd.crown], [x - w, y - cd.crown]]];
    if (below > 0) out.push([[x - cd.half, y + below], [x + cd.half, y + below], [x + cd.half, y - Math.min(below, cd.crown)], [x - cd.half, y - Math.min(below, cd.crown)]]);
    return out;
  };
  // (a region within a convex box of the paper: its area; its depths, lowest and highest; and whether depth t runs
  // across it, a piece of it on both sides of t. Each piece of it in the box its own: an L's roof in a card's box may
  // be two, one wing nearer than the card and one farther, with no line of depth t across either)
  // (Each part clipped to the box first, as a polygon clipped to a convex window (clipConvex), the box's corners on the
  // grid the exact cut puts them on (`closed`): its corners are the part's within the box, where its edges cross the
  // box's, and, for a part not convex, the box's own corners where the clip runs along its edges, so its depths there
  // are the part's or wider. A part with no hole whose depths there lie wholly on one side of t, clear of it, has every
  // piece on that side, and needs no more; one that has a hole, comes near t, or meets the box in no more than a sliver
  // (where the exact cut may find nothing) is cut into its pieces exactly (polyclip), each piece read alone, as before.
  // Read so, the order is the same, and the cut exact, at a tenth of the cost: the pieces were the most of it. The
  // area, which only says whether the region meets the box at all, is read against the box as given, as before.)
  // (kept on the region, by the box and the depth, with the reads it took: a town's trees read against its buildings
  // again in each drawing of it)
  const depthsIn = (R: Drawn, K: Pt[], t: number): DepthRead => {
    const key = `${keyOf(K)}${keyOf(t)}${opts.exact ? 'x' : ''}`, had = R.read?.get(key);
    if (had) { stats.reads += had.reads; stats.exactReads += had.exactReads; return had; }
    const reads = stats.reads, exactReads = stats.exactReads, failed = troubles();
    const out: DepthRead = { ...depthsMade(R, K, t), reads: 0, exactReads: 0 };
    out.reads = stats.reads - reads; out.exactReads = stats.exactReads - exactReads;
    if (troubles() === failed) (R.read ??= new Map()).set(key, out);
    return out;
  };
  const depthsMade = (R: Drawn, K: Pt[], t: number) => {
    const Tof = ([X, Y]: Pt) => R.Tp[0] * X + R.Tp[1] * Y + R.Tp[2], Kr = open(closed(K));
    let area = 0, lo = Infinity, hi = -Infinity, cross = false;
    const exact: Pt[][][] = [];
    for (const pg of R.parts) {
      pg.forEach((ring, k) => { const cl = clipConvex(open(ring), K); if (cl.length >= 3) area += (k ? -1 : 1) * Math.abs(areaOf(cl)); });
      const cl = clipConvex(open(pg[0]), Kr);
      if (cl.length < 3) continue;
      stats.reads++;
      let a = Infinity, b = -Infinity;
      for (const pt of cl) { const T = Tof(pt); if (T < a) a = T; if (T > b) b = T; }
      if (opts.exact || pg.length > 1 || !(Math.abs(areaOf(cl)) > 1e-9) || !(b < t - 1e-6 || a > t + 1e-6)) { exact.push(pg); stats.exactReads++; continue; }
      if (a < lo) lo = a;
      if (b > hi) hi = b;
    }
    if (!(area > 1e-9)) return { lo: Infinity, hi: -Infinity, area, cross: false };
    const Kc = [closed(K)];
    for (const pg of exact) for (const q of safe(() => clip('intersection', pg, Kc), [])) {
      let a = Infinity, b = -Infinity;
      for (const pt of q[0]) { const T = Tof(pt); if (T < a) a = T; if (T > b) b = T; }
      if (a < lo) lo = a;
      if (b > hi) hi = b;
      if (a < t - 1e-6 && b > t + 1e-6) cross = true;
    }
    return { lo, hi, area, cross };
  };
  // (near a card: its box grown by half its size, wide of the picture's own lines round its card, which its box
  // leaves out; and of that, where a region's plane is nearer the eye than depth t)
  const nearCard = (K: Pt[], pen: number) => { const kb = bbOf(K); return grown(K, pen + Math.max(kb.x1 - kb.x0, kb.y1 - kb.y0) / 2); };
  const nearSide = (K: Pt[], R: Drawn, t: number): Pt[] => {
    const f = ([X, Y]: Pt) => R.Tp[0] * X + R.Tp[1] * Y + R.Tp[2] - t, out: Pt[] = [];
    K.forEach((a, i) => { const b = K[(i + 1) % K.length], fa = f(a), fb = f(b); if (fa <= 0) out.push(a); if ((fa < 0) !== (fb < 0) && fa !== fb) { const u = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } });
    return out;
  };
  const nearParts = (h: Hiding, K: Pt[]): Region => {
    if (h.t == null) return h.R.parts;
    const H = nearSide(nearCard(K, 0), h.R, h.t);
    return H.length < 3 ? [] : h.R.parts.flatMap((pg) => safe(() => clip('intersection', pg, [closed(H)]), []));
  };
  // (a picture's cut by a solid: the regions of it taken in front, near the card, grown by the solid's line (its half
  // width `pen`) all round, so the line on each edge shows whole over what it hides; a region the card's plane crosses
  // only where the picture paints nothing, cut on that line exactly, not grown across it)
  const hideOf = (regs: Hiding[], K: Pt[], pen: number): Region => {
    const K0 = nearCard(K, pen), K1 = closed(K0), out: Region = [];
    for (const h of regs) {
      const mine: Region = [];
      for (const pg of h.R.parts) {
        const got = safe(() => clip('intersection', pg, [K1]), [pg]);
        for (const q of got) {
          if (!pen) { mine.push(q); continue; }
          if (q.length === 1 && isConvexPt(open(q[0]))) { mine.push([closed(grown(open(q[0]), pen))]); continue; }
          mine.push(q);
          for (const ring of q) { const o = open(ring); o.forEach((a, k) => mine.push([closed(grown([a, o[(k + 1) % o.length]], pen))])); }
        }
      }
      if (h.t == null) { out.push(...mine); continue; }
      const H = nearSide(grown(K0, pen), h.R, h.t);
      if (H.length < 3) continue;
      for (const q of mine) out.push(...safe(() => clip('intersection', q, [closed(H)]), []));
    }
    return out;
  };

  // ---------- the pairs that meet on the paper (a grid of buckets) ----------
  const live = boxes.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  const span = live.length ? live.map((i) => boxes[i]!).reduce(bbJoin) : { x0: 0, y0: 0, x1: 1, y1: 1 };
  const cell = Math.max(1e-3, Math.sqrt(((span.x1 - span.x0) * (span.y1 - span.y0) || 1) / Math.max(1, live.length)) * 1.5);
  const grid = new Map<string, number[]>();
  for (const i of live) {
    const b = boxes[i]!;
    for (let gx = Math.floor(b.x0 / cell); gx <= Math.floor(b.x1 / cell); gx++) for (let gy = Math.floor(b.y0 / cell); gy <= Math.floor(b.y1 / cell); gy++) {
      const key = `${gx},${gy}`, l = grid.get(key);
      if (l) l.push(i); else grid.set(key, [i]);
    }
  }
  const seen = new Set<number>(), pairs: [number, number][] = [];
  for (const ids of grid.values()) for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
    const i = Math.min(ids[a], ids[b]), j = Math.max(ids[a], ids[b]), key = i * n + j;
    if (seen.has(key)) continue;
    seen.add(key);
    if (bbMeet(boxes[i]!, boxes[j]!)) pairs.push([i, j]);
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  stats.pairs = pairs.length;

  // ---------- the rules ----------
  // (`after[i]` the things i holds back (i painted before them), each hard (never broken) or soft (broken by a cut))
  // (a soft rule is `bare` where no cut can stand for it, broken: a solid not drawn as its slab cuts nothing, so where
  // it stands in front of a thing, that thing must be painted before it; a ring of rules is broken elsewhere where it
  // can be)
  const after: { j: number; hard: boolean; bare?: boolean }[][] = things.map(() => []);
  const holdHard = new Array<number>(n).fill(0), holdSoft = new Array<number>(n).fill(0), holdBare = new Array<number>(n).fill(0);
  const rule = (i: number, j: number, hard: boolean, bare = false) => { after[i].push({ j, hard, ...(bare ? { bare } : {}) }); if (hard) holdHard[j]++; else holdSoft[j]++; if (bare) holdBare[j]++; opts.trace?.rules.push([i, j, hard]); };
  const slab = (i: number) => things[i].slabDrawn !== false;
  // (what of i stands in front of j where they meet, for the cuts: of two solids, the pairs of pieces [i's, j's, +1 i's in
  // front (where they run into each other, the one nearer over more of their overlap), 1 where they run into each other]; of a solid
  // before a card, the near parts of the solid's pieces)
  const ahead = new Map<number, { pp?: [number, number, number, number][]; regs?: Hiding[]; K?: Pt[] }>();
  // (a card and the glass of a solid that meets it, to be weighed; and for each card, the parts of solids that stand
  // before it, and the nearer cards over it)
  const weigh: { c: number; s: number; glass: Piece[]; front: boolean }[] = [], before = new Map<number, Pt[][][]>(), nearer = new Map<number, number[]>();
  // (which of two convex pieces that meet on the paper stands in front where they do: 1 a, -1 b; and whether they run into each other)
  const frontOf = (a: Piece, b: Piece): { f: number; tangled: boolean } => {
    const pa: Pt[] = a.plan.map((q) => [q.x, q.y]), pb: Pt[] = b.plan.map((q) => [q.x, q.y]);
    if (overlapDepth(pa, pb) > 1e-4) {
      // (one on the other: the upper, a line of sight falling as it runs away)
      if (a.z0 >= b.z1 - 1e-6) return { f: 1, tangled: false };
      if (b.z0 >= a.z1 - 1e-6) return { f: -1, tangled: false };
      // (into each other: the one nearer over more of the paper where both are seen, face against face; each is cut
      // exactly where the other stands nearer, so this only keeps the cut the smaller)
      const area = (rg: Pt[][]) => rg.reduce((t, pg) => t + Math.abs(areaOf(pg)), 0), vote = area(nearerRegion(a, b, V)) - area(nearerRegion(b, a, V));
      if (Math.abs(vote) > 1e-9) return { f: Math.sign(vote), tangled: true };
      const [a0, a1] = depthSpan(a.plan, (Math.max(a.s0, b.s0) + Math.min(a.s1, b.s1)) / 2, V), [b0, b1] = depthSpan(b.plan, (Math.max(a.s0, b.s0) + Math.min(a.s1, b.s1)) / 2, V);
      return { f: a0 + a1 <= b0 + b1 ? 1 : -1, tangled: true };
    }
    // (apart on the ground: along a line of sight where both stand, the nearer)
    const s0 = Math.max(a.s0, b.s0), s1 = Math.min(a.s1, b.s1), s = s1 > s0 ? (s0 + s1) / 2 : (a.s0 + a.s1 + b.s0 + b.s1) / 4;
    const [a0, a1] = depthSpan(a.plan, s, V), [b0, b1] = depthSpan(b.plan, s, V);
    return { f: a0 + a1 < b0 + b1 ? 1 : a0 + a1 > b0 + b1 ? -1 : (a.z1 >= b.z1 ? 1 : -1), tangled: false };
  };
  // (whether a solid's block a piece is of (a fence's bay) stands before a hill (`oval`): along the block's longest side
  // through its middle (the bay's line), where it passes the hill's middle across the paper (running straight away from
  // the eye, by its middle), at v half depths of the oval from the middle, less than 0 nearer the eye. The dome there,
  // half an ellipsoid over the oval, rises to h·√(1 − v²): the block before the hill where it passes before the middle
  // and its top stands above the dome there; else it runs into the dome, or passes behind the middle, and stands behind)
  const blockBefore = (s: number, pc: Piece, ov: NonNullable<Stand['oval']>): boolean => {
    const bk = things[s].blocks![pc.blk], q = clean(bk.rings[0]);
    let a = q[0], b = q[1 % q.length], l0 = -1;
    q.forEach((p, e) => { const o = q[(e + 1) % q.length], l = Math.hypot(o.x - p.x, o.y - p.y); if (l > l0) { l0 = l; a = p; b = o; } });
    const c = { x: q.reduce((t, p) => t + p.x, 0) / q.length, y: q.reduce((t, p) => t + p.y, 0) / q.length }, u = { x: b.x - a.x, y: b.y - a.y }, su = V.S(u);
    const t = Math.abs(su) > 1e-9 * (l0 || 1) ? (V.S(ov.p) - V.S(c)) / su : 0, w = (V.T(c) + t * V.T(u) - V.T(ov.p)) / ov.c;
    return w < 0 && w * w + (bk.z1 / ov.h) ** 2 > 1;
  };
  // (the hills; whether a point of the ground lies on a hill's oval; whether a fence stands behind a hill it meets on
  // the paper, by its dome)
  const hills = things.flatMap((t, h) => (t.oval ? [h] : []));
  const onOval = (h: number, p: XY) => { const ov = things[h].oval!; return ((V.S(p) - V.S(ov.p)) / ov.a) ** 2 + ((V.T(p) - V.T(ov.p)) / ov.c) ** 2 <= 1; };
  const fenceBehind = (s: number, h: number) => pieces[s].some((a) => pieces[h].some((b) => bbMeet(a.bb, b.bb) && overlapDepth(a.paper, b.paper) > 1e-6 && !blockBefore(s, a, things[h].oval!)));
  for (const [i, j] of pairs) {
    const A = things[i], B = things[j];
    if (A.card && B.card) {
      // (two cards: the farther first, always)
      if (overlapDepth(cards[i]!, cards[j]!) <= 1e-6) continue;
      const [far, nr] = cardDepth(i) >= cardDepth(j) ? [i, j] : [j, i];
      rule(far, nr, true);
      (nearer.get(far) ?? nearer.set(far, []).get(far)!).push(nr);
      continue;
    }
    if (A.card || B.card) {
      const [c, s] = A.card ? [i, j] : [j, i];
      if (!pieces[s].length) continue;
      const t = cardDepth(c), box = cards[c]!, foot = things[c].card!.p, glass: Piece[] = [];
      // (glass hides nothing but tints what stands behind it: weighed once all that stands in front of the card is known)
      for (const pc of pieces[s]) if (pc.glass && overlapDepth(pc.paper, box) > 1e-6) glass.push(pc);
      // (the solid's drawn regions that meet the card, each taken whole: wholly nearer the eye than the card's plane
      // where it meets the card, in front of it; wholly farther, behind it; crossed by the card's plane (the picture
      // runs into the solid there), on the side where the trunk stands)
      let front = false, back = false, tangled = false, side: 'before' | 'behind' | 'around' | undefined;
      const hiding: Hiding[] = [], paint = paintOf(c);
      if (things[s].slabDrawn === false) {
        // (a solid not drawn as its slab (a hedge's rounded band, a fence's rails and posts): its slab's outline is drawn
        // nowhere, so it cuts no picture. The picture is taken whole on its trunk's side: painted first where the solid
        // stands before its foot (the solid's own lines over it), after it where behind; round the foot, by the
        // solid's outline at its nearest to the foot. Only where it meets what the picture paints, its crown or its
        // stem: elsewhere in the card's box the two never meet on the paper, and a rule there only makes rings (at
        // Lidcombe, a fence behind one tree and before the nearer tree whose crown is over the first). Tangled where
        // the card's plane crosses it there)
        let meets = false;
        for (const R of regionsOf(s)) {
          if (!bbMeet(R.bb, boxes[c]!)) continue;
          const at = (paint ?? [box]).map((K) => depthsIn(R, K, t));
          if (!at.some((d) => d.area > 1e-9)) continue;
          meets = true;
          hiding.push({ R });
          if (at.some((d) => d.cross)) tangled = true;
        }
        if (!meets) continue;
        if (tangled) stats.tangled++;
        // (a picture whose foot lies on a hill's oval stands on the hill: after it, whole)
        if (things[s].oval && onOval(s, foot)) { rule(s, c, true); continue; }
        // (and a fence that stands behind that hill, meeting it on the paper, stands behind the picture on it too: first,
        // as the hill is painted before the picture and the fence before the hill. Weighed by the picture's foot alone,
        // a fence that ran into a hill's dome before the foot of a tree standing on the hill was held after the tree: the
        // fence before the hill, the hill before the tree, the tree before the fence, a ring broken by taking the hill
        // first, and the fence was painted over the dome it runs into (Lidcombe's Flamingo, its massings' towns))
        if (things[s].lines && hills.some((h) => onOval(h, foot) && fenceBehind(s, h))) { rule(s, c, true); continue; }
        side = sideOf(s, foot);
        const stands = side === 'before' ? true : side === 'behind' ? false : nearestBefore(s, foot, t);
        // (the solid over the picture where it stands before the foot: soft, as any solid wholly in front of a card, but
        // with no cut to fall back on; behind it, first, always, as any solid with a part behind a card)
        // (in front of it, but with nothing to cut: `front` says so. But a solid drawn as its shape (a hill's dome) has
        // its outline drawn there: painted before the picture where a ring of rules leaves no other way, it cuts the
        // picture within its shape, as a solid drawn as its slab cuts one within its outline. Bare, a hill in a ring
        // with a fence before it and a tree before that fence and behind the hill was taken out of the ring first, and
        // the fence was painted under the hill though it stood before it (Lidcombe's Flamingo, its massings' towns))
        if (stands && things[s].shape) { rule(c, s, false); ahead.set(s * n + c, { regs: hiding, K: box }); } else if (stands) { rule(c, s, false, true); ahead.set(s * n + c, {}); } else rule(s, c, true);
        continue;
      }
      for (const R of regionsOf(s)) {
        if (!bbMeet(R.bb, boxes[c]!)) continue;
        const inBox = depthsIn(R, box, t);
        if (!(inBox.area > 1e-9)) continue;
        if (paint ? paint.some((K) => depthsIn(R, K, t).cross) : inBox.cross) {
          // (the card's plane crosses the region where the picture paints, its crown or its stem: it runs into the solid
          // there; the region taken whole, on the side where the trunk stands)
          tangled = true; side ??= sideOf(s, foot);
          if (side === 'before' ? true : side === 'behind' ? false : standsBefore(s, R, foot, t)) { front = true; hiding.push({ R }); } else back = true;
          continue;
        }
        // (else exactly: the part of it nearer the eye than the card's plane in front of it, the rest behind; where the
        // card's plane crosses it, the picture paints nothing on that line, so the cut along it is never seen)
        if (inBox.lo < t - 1e-6) { front = true; hiding.push(inBox.hi > t + 1e-6 ? { R, t } : { R }); }
        if (inBox.hi > t + 1e-6) back = true;
      }
      if (tangled) stats.tangled++;
      // (any of the solid behind the card: the solid first, always; wholly in front of it: the card first, where it can
      // be; glass, below)
      if (back) rule(s, c, true);
      else if (glass.length) weigh.push({ c, s, glass, front });
      else if (front) rule(c, s, false);
      if (front) { ahead.set(s * n + c, { regs: hiding, K: box }); (before.get(c) ?? before.set(c, []).get(c)!).push(...hiding.flatMap((h) => nearParts(h, box))); }
      continue;
    }
    // (two solids: piece by piece where they meet on the paper; a hill against a fence, by its dome where the fence's
    // line passes its middle)
    let iFront = false, jFront = false, tangled = false;
    const pp: [number, number, number, number][] = [];
    const [md, fc] = A.oval && B.lines ? [i, j] : B.oval && A.lines ? [j, i] : [-1, -1];
    pieces[i].forEach((a, ai) => pieces[j].forEach((b, bi) => {
      if (!bbMeet(a.bb, b.bb) || overlapDepth(a.paper, b.paper) <= 1e-6) return;
      const { f, tangled: tg } = md < 0 ? frontOf(a, b) : { f: blockBefore(fc, fc === i ? a : b, things[md].oval!) === (fc === i) ? 1 : -1, tangled: false };
      if (tg) tangled = true;
      pp.push([ai, bi, f, tg ? 1 : 0]);
      if (f > 0) iFront = true; else jFront = true;
    }));
    if (!pp.length) continue;
    if (tangled) stats.tangled++;
    // (glass after a solid it meets, always, cut where the solid stands nearer: so it tints all it stands before, and
    // nothing that stands before it. Glass cannot cut what is painted after it, so the rule is hard: a ring of rules
    // through it is broken elsewhere. Else the one the pieces say stands behind first)
    // (a solid not drawn as its slab (a hedge, a fence) cuts no solid drawn as its: where it stands in front of one
    // anywhere, that one is painted first, the rule bare, and it is never cut by it; it is cut by that one exactly)
    // (two solids neither drawn as its slab cut neither the other: a fence's panel between its rails, seen through, is
    // drawn nowhere, nor a hedge's slab round its band, so a cut along either is a line drawn nowhere (at a corner of
    // Flamingo's fences, the near run's panel took the far run's rails off short of the corner post). Each painted
    // whole, the one in front after, the rule bare; where each stands in front of the other, as they stand)
    // (nor does a solid not drawn as its slab cut glass that stands wholly behind it: cut by a fence's slab, a future's
    // glass lost its tint and its line between the fence's rails, the ground showing there in a band ended where the
    // slab ends, drawn nowhere (Lidcombe's Flamingo). The glass first, whole, the solid after it. Where the two hold
    // each other (a fence along a lot's line runs through the glass of a future over the lots) no whole order is
    // right: the glass after it, as glass is, cut where the solid stands nearer, and of a fence only along its rails
    // and posts (`lines`), so the glass is seen through its panel. Left whole, its tint and its line lay over the
    // rails where the fence stands in front of it (1.25 mm² in four of Lidcombe's Flamingo drawings); cut by the
    // slab, its line was lost between the rails where only the ground shows, 1.05 mm in each)
    // (and a hedge a fence runs across, each in front of the other in part: painted whole, the one after lay over the
    // other where that one stands in front, the hedge's band over the fence's rails or the rails over the band. As glass
    // a fence runs through: the fence first, the hedge after it, cut where the fence stands nearer, only along its rails
    // and posts, drawn lines; through the panel between them the hedge is seen)
    const lone = !glassOnly[i] && !glassOnly[j] && slab(i) !== slab(j), [hs, hn] = slab(i) ? [i, j] : [j, i], hnFront = hn === i ? iFront : jFront;
    const [gi, oi] = glassOnly[i] ? [i, j] : [j, i], glassFirst = glassOnly[i] !== glassOnly[j] && !slab(oi) && (oi === i ? iFront && !jFront : jFront && !iFront) && !tangled;
    const [li, ol] = things[i].lines ? [i, j] : [j, i];
    const across = !glassOnly[i] && !glassOnly[j] && !slab(i) && !slab(j) && !things[i].lines !== !things[j].lines && ((iFront && jFront) || tangled);
    const bare = (!glassOnly[i] && !glassOnly[j] && !slab(i) && !slab(j) && !across) || glassFirst;
    if (glassFirst) rule(gi, oi, false, true);
    else if (across) rule(li, ol, false);
    else if (glassOnly[j] !== glassOnly[i]) { if (glassOnly[j]) rule(i, j, true); else rule(j, i, true); }
    else if (lone && (hnFront || tangled)) rule(hs, hn, false, true);
    else if (iFront && !jFront) rule(j, i, false, bare);
    else if (jFront && !iFront) rule(i, j, false, bare);
    else if (!tangled && slab(i) && slab(j) && !glassOnly[i] && !glassOnly[j]) {
      // (two solids apart on the ground, each in front of the other where a piece of it is (one wrapped round a corner
      // of the other): the one in front over more of the paper where their pieces meet painted after it, the rule soft,
      // as when all its pieces stand in front; the other is cut where it stands in front, the smaller cut. Left to the
      // order the rest of the town leaves them in, at Lidcombe a building was painted after the one wrapped round its
      // stepped corner and cut by that one's piece beside the corner whole: along a seam of that one's through the
      // corner, drawn nowhere, its own corner line lost there (2.35 mm in a Kingfisher fixture's drawings))
      let vote = 0;
      for (const [ai, bi, f] of pp) vote += f * Math.abs(areaOf(clipConvex(pieces[i][ai].paper, pieces[j][bi].paper)));
      if (vote > 1e-9) rule(j, i, false);
      else if (vote < -1e-9) rule(i, j, false);
    }
    // (each in front of the other where a piece of it is, or where two pieces run into each other: there exactly
    // where one stands nearer, face against face, whichever is painted first)
    if (pp.some(([, , f, tg]) => f > 0 || tg)) ahead.set(i * n + j, bare || (lone && i === hn) ? {} : { pp });
    if (pp.some(([, , f, tg]) => f < 0 || tg)) ahead.set(j * n + i, bare || (lone && j === hn) ? {} : { pp: pp.map(([a, b, f, tg]) => [b, a, -f, tg]) });
  }

  // (glass, painted once and never cut by a picture: after the card where more of the card's picture that is seen
  // stands behind it than before it, its tint over the card; first where more stands before it. So a plant, a tree or
  // a person in a future's glass, or behind it, is seen through it. Seen: not behind a solid that stands before the
  // card, nor behind a nearer picture (that part of it is cut away or painted over, the glass's tint over it or not),
  // nor outside the frame. Weighed over the card's box: at Maroubra, by the box whole, a glass that stood before a
  // tree over all of it that the frame shows was laid under it)
  const regionArea = (rg: Region) => rg.reduce((t, pg) => t + pg.reduce((u, ring, k) => u + (k ? -1 : 1) * Math.abs(areaOf(ring)), 0), 0);
  for (const { c, s, glass, front } of weigh) {
    const fr = opts.frame, t = cardDepth(c), pic = fr ? clipConvex(cards[c]!, [[fr.x0, fr.y0], [fr.x1, fr.y0], [fr.x1, fr.y1], [fr.x0, fr.y1]]) : cards[c]!;
    const hid: Region = [...(before.get(c) ?? []), ...(nearer.get(c) ?? []).map((o) => [closed(cards[o]!)])];
    const seen = (pg: Pt[]) => (pg.length < 3 ? 0 : hid.length ? safe(() => regionArea(clip('difference', [[closed(pg)]], ...hid)), Math.abs(areaOf(pg))) : Math.abs(areaOf(pg)));
    let glassF = 0, glassB = 0;
    for (const pc of glass) {
      const all = pic.length >= 3 ? seen(clipConvex(pc.paper, pic)) : 0;
      if (!(all > 0)) continue;
      const near = cutAt(pc.plan, V.T, t, true), f = near.length >= 3 && planArea(near) > 1e-6 ? seen(clipConvex(paperOf(near, pc.z0, pc.z1, v), pic)) : 0;
      glassF += f; glassB += Math.max(0, all - f);
    }
    if (glassB > 1e-9 && glassB >= glassF) rule(s, c, true);
    else if (front || glassF > 1e-9) rule(c, s, false);
  }

  // ---------- the order ----------
  // (what nothing holds back, planting first, then the farthest, then the first in the list; where the rules hold each
  // other in a ring, the best of the ring's things that no hard rule holds back)
  const done = new Array<boolean>(n).fill(false), queued = new Array<boolean>(n).fill(false), order: number[] = [];
  // (the rings: of what is left, each set that holds itself back, every one of it held by another of it through the
  // rules (a strongly connected set), where nothing else left holds any of it back. A ring is broken only within
  // itself, by giving way one of its own rules; what it holds back waits for it and is painted after it, as the rules
  // ask, never taken first to make way, which breaks a rule of no ring and leaves the ring as it was. So it was at
  // Lidcombe, on the affordable housing bonus floors: a hedge and two trees held one another (the hedge behind the
  // farther tree's foot and before the nearer's), the tier lifted in front of them was taken first, and both the hedge
  // and the farther tree were cut by it where no line of it is drawn)
  const ringsAhead = (): boolean[] => {
    const at = new Array<number>(n).fill(-1), low = new Array<number>(n).fill(0), onStack = new Array<boolean>(n).fill(false), set = new Array<number>(n).fill(-1), stack: number[] = [];
    let next = 0, sets = 0;
    for (let s = 0; s < n; s++) {
      if (done[s] || at[s] >= 0) continue;
      at[s] = low[s] = next++; stack.push(s); onStack[s] = true;
      const walk: [number, number][] = [[s, 0]];
      while (walk.length) {
        const top = walk[walk.length - 1], i = top[0];
        if (top[1] < after[i].length) {
          const j = after[i][top[1]++].j;
          if (done[j]) continue;
          if (at[j] < 0) { at[j] = low[j] = next++; stack.push(j); onStack[j] = true; walk.push([j, 0]); }
          else if (onStack[j]) low[i] = Math.min(low[i], at[j]);
          continue;
        }
        walk.pop();
        if (walk.length) { const u = walk[walk.length - 1][0]; low[u] = Math.min(low[u], low[i]); }
        if (low[i] === at[i]) { let j: number; do { j = stack.pop()!; onStack[j] = false; set[j] = sets; } while (j !== i); sets++; }
      }
    }
    const heldFromOutside = new Array<boolean>(sets).fill(false);
    for (let i = 0; i < n; i++) if (!done[i]) for (const { j } of after[i]) if (!done[j] && set[j] !== set[i]) heldFromOutside[set[j]] = true;
    return set.map((st, i) => !done[i] && !heldFromOutside[st]);
  };
  const rank = (i: number) => things[i].rank ?? 1;
  const better = (a: number, b: number) => rank(a) < rank(b) || (rank(a) === rank(b) && (things[a].key > things[b].key || (things[a].key === things[b].key && a < b)));
  const heap: number[] = [];
  const push = (i: number) => { heap.push(i); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (better(heap[k], heap[p])) { [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } else break; } };
  const pop = (): number => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r2 = l + 1; let m = k; if (l < heap.length && better(heap[l], heap[m])) m = l; if (r2 < heap.length && better(heap[r2], heap[m])) m = r2; if (m === k) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; } } return top; };
  for (let i = 0; i < n; i++) if (!holdHard[i] && !holdSoft[i]) { push(i); queued[i] = true; }
  while (order.length < n) {
    let pick = -1;
    while (heap.length) { const c = pop(); if (!done[c]) { pick = c; break; } }
    if (pick < 0) {
      stats.rings++;
      // (of a ring's things, the best that no hard rule holds back, and no bare one, which no cut could stand for; else
      // of those that no hard rule holds back)
      const ring = ringsAhead();
      for (let i = 0; i < n; i++) if (ring[i] && !holdHard[i] && !holdBare[i] && (pick < 0 || better(i, pick))) pick = i;
      if (pick < 0) for (let i = 0; i < n; i++) if (ring[i] && !holdHard[i] && (pick < 0 || better(i, pick))) pick = i;
      // (cannot be: the hard rules have no rings, so of a ring's things one at least no hard rule holds back)
      if (pick < 0) throw new Error('occlusion: the hard rules hold each other in a ring');
    }
    done[pick] = true;
    order.push(pick);
    for (const { j, hard, bare } of after[pick]) {
      if (hard) holdHard[j]--; else holdSoft[j]--;
      if (bare) holdBare[j]--;
      if (!done[j] && !queued[j] && !holdHard[j] && !holdSoft[j]) { push(j); queued[j] = true; }
    }
  }

  // ---------- the cuts: each thing where what was painted before it stands in front of it ----------
  const pos = new Array<number>(n);
  order.forEach((i, k) => { pos[i] = k; });
  const hide: (Region | null)[] = things.map(() => null), front: number[][] = things.map(() => []);
  // (each glass's lines where it runs into a solid, and on which side of each the solid stands nearer)
  const creaseSegs = new Map<number, { a: Pt; b: Pt; n: Pt }[]>();
  const groups = new Map<number, Region>();
  const addTo = (j: number, g: Region) => { if (!g.length) return; const l = groups.get(j); if (l) l.push(...g); else groups.set(j, [...g]); };
  const inFrame = (j: number) => opts.cuts !== false && (!opts.frame || (!!boxes[j] && bbMeet(boxes[j]!, opts.frame)));
  // (where a thing seen through draws: its lines, each stretch of one its stroke's outline, all one region)
  const linesMade = new Map<number, Region>();
  const linesOf = (i: number): Region => {
    let r = linesMade.get(i);
    if (!r) {
      const L = things[i].lines!, caps: Region = L.paths.flatMap((pl) => pl.slice(1).map((q, k): Pt[][] => [closed(grown([pl[k], q], L.hw))]));
      r = caps.length > 1 ? safe(() => clip('union', caps[0], ...caps.slice(1)), caps) : caps;
      linesMade.set(i, r);
    }
    return r;
  };
  // (where a solid drawn within its blocks paints: its polygons, and each of their edges grown by its pen, all one region)
  const shapesMade = new Map<number, Region>();
  const shapeOf = (i: number): Region => {
    let r = shapesMade.get(i);
    if (!r) {
      const pen = things[i].pen ?? 0, pgs = things[i].shape!.filter((pg) => pg.length >= 2);
      const parts: Region = [
        ...pgs.filter((pg) => pg.length >= 3 && Math.abs(areaOf(pg)) > 1e-9).map((pg): Pt[][] => [closed(pg)]),
        ...(pen > 0 ? pgs.flatMap((pg) => pg.map((p, e): Pt[][] => [closed(grown([p, pg[(e + 1) % pg.length]], pen))])) : []),
      ];
      r = parts.length > 1 ? safe(() => clip('union', parts[0], ...parts.slice(1)), parts) : parts;
      shapesMade.set(i, r);
    }
    return r;
  };
  // (for each solid, the other solids cut against it, piece by piece)
  const cutBy = new Map<number, number[]>();
  for (const [key, a] of ahead) if (a.pp) (cutBy.get(key % n) ?? cutBy.set(key % n, []).get(key % n)!).push(Math.floor(key / n));
  for (const [key, a] of ahead) {
    const i = Math.floor(key / n), j = key % n;
    front[j].push(i);
    if (pos[i] > pos[j] || !inFrame(j)) continue;   // (painted after it, it covers it itself)
    const penI = things[i].pen ?? 0, penJ = things[j].pen ?? 0;
    // (a solid drawn as its shape cuts a picture only within it)
    if (a.regs) { const h = hideOf(a.regs, a.K!, penI); addTo(j, things[i].slabDrawn === false && things[i].shape && h.length ? safe(() => clip('intersection', h, shapeOf(i)), h) : h); }
    if (a.pp) {
      // (each piece of i in front of j somewhere: its outline, less where j's pieces stand nearer: the whole of one that
      // stands in front of it, the part of one that runs into it where that one stands nearer, grown by j's line but
      // not into where i's piece stands nearer. Glass of j taken out of the cut only where j is glass alone: a building's
      // own glass in front of i would leave the building behind i uncut)
      const rel = new Map<number, [number, number, number][]>();
      for (const [ai, bi, f, tg] of a.pp) (rel.get(ai) ?? rel.set(ai, []).get(ai)!).push([bi, f, tg]);
      for (const [ai, with_] of rel) {
        const x = pieces[i][ai];
        if (x.glass) continue;
        const into = new Map(with_.filter(([, , tg]) => tg).map(([bi]) => [bi, nearerRegion(x, pieces[j][bi], V)] as const));
        if (!with_.some(([, f, tg]) => f > 0 && !tg) && ![...into.values()].some((rg) => rg.length)) continue;
        const own: Region = [[closed(grown(x.paper, penI))]], minus: Region = [];
        for (const [bi, f, tg] of with_) {
          const y = pieces[j][bi];
          if (y.glass && !glassOnly[j]) continue;
          if (!tg) { if (f < 0) minus.push([closed(grown(y.paper, penJ))]); continue; }
          const there = nearerRegion(y, x, V);
          if (!there.length) continue;
          const g: Region = there.map((pg) => [closed(grown(pg, penJ))]), mine = into.get(bi)!;
          minus.push(...(mine.length ? safe(() => clip('difference', g, ...mine.map((pg) => [closed(pg)])), g) : g));
          // (glass that runs into a solid drawn as its slab is cut on the line where the two meet, exactly: its own edge
          // there, which the drawing draws in its pen (`creases`). Not drawn, the cut ran along a line drawn nowhere: in
          // Maroubra's Kingfisher fixture, 66 stretches, 470 mm)
          if (glassOnly[j] && slab(i) && !things[i].lines) (creaseSegs.get(j) ?? creaseSegs.set(j, []).get(j)!).push(...creaseOf(y, x, V));
          // (and past i's outline, as far as i's line is grown, where j stands before i: i's line there lies wholly
          // behind j, and j is painted over it. Grown by j's thinner line alone, a band of the two lines' difference
          // outside i's edge was left cut out of j where nothing of i stands nearer: at Lidcombe a future's glass high
          // over a building's far roof edge, its tint lifted in a hairline off the roof's line, and a bicycle behind
          // painted over along the tint's edge where no line is drawn. Not within three widths of i's line of where i
          // stands nearer, nor within two of i's outline where j is not: there (j's wall rising out of i's roof a hair
          // inside its far edge, at Maroubra) i's line is drawn whole over j, as it was, so the crease is not bared.
          // Each grown so that its octagon holds the circle round it, as i's own octagon lies within that circle)
          if (penI > penJ) {
            const c8 = Math.cos(Math.PI / 8), sg = Math.sign(areaOf(y.paper)) || 1, held: Region = mine.map((pg) => [closed(grown(pg, (3 * penI) / c8))]);
            // (nor over another solid cut against j, nor over its line: there j's cut is that solid's, and where j runs
            // into it the crease is held as it was. At Maroubra a lower building's band ran along the far roof edge of a
            // second, where the glass rises out of that roof a hair inside it, and kept, it bared the crease. But not for
            // glass against a solid drawn as its slab: where that solid stands before the glass it cuts the glass itself,
            // and where the glass runs into it the crease is drawn now (`creases`), so held, the band stayed cut only
            // where nothing else cuts the glass, i's line untinted in a hairline with the glass shown on both sides of it.
            // In Maroubra's Kingfisher fixture, held over the building the glass rises from where the glass stands before
            // it, and past a third building's line, three cuts along a line drawn nowhere, 5.7 mm)
            for (const k of cutBy.get(j) ?? []) if (k !== i && !(glassOnly[j] && slab(k) && !things[k].lines)) for (const pc of pieces[k]) if (!pc.glass && bbMeet(pc.bb, x.bb, 4 * penI)) held.push([closed(grown(pc.paper, (2 * (things[k].pen ?? 0)) / c8))]);
            // (x's outline where y is not: on the outer side of each of y's edges)
            y.paper.forEach((p, e) => {
              const q = y.paper[(e + 1) % y.paper.length], a = -(q[1] - p[1]), b = q[0] - p[0], out = halfPlane(x.paper, [-sg * a, -sg * b, -sg * (-(q[0] - p[0]) * p[1] + (q[1] - p[1]) * p[0])]);
              if (out.length >= 3 && Math.abs(areaOf(out)) > 1e-9) held.push([closed(grown(out, (2 * penI) / c8))]);
            });
            minus.push(...safe(() => clip('difference', there.map((pg) => [closed(grown(pg, penI / c8))]), [closed(x.paper)], ...held), []));
          }
        }
        const cut: Region = minus.length ? safe(() => clip('difference', own, ...minus), own) : own;
        // (a thing seen through cuts only where it draws: its lines. So does a solid drawn within its blocks, where glass is
        // painted after it: there it cuts the glass only where it draws, its shape. Cut by the box, a car's cut took a
        // future's foot line off past its bonnet, where only the road shows: Lidcombe's Flamingo, its massings, the same
        // line in five drawings, 0.8 mm each)
        const where = things[i].lines ? linesOf(i) : things[i].shape && glassOnly[j] ? shapeOf(i) : null;
        addTo(j, where && cut.length ? safe(() => clip('intersection', cut, where), cut) : cut);
      }
    }
  }
  for (const l of front) l.sort((a, b) => a - b);
  for (const [j, g0] of groups) {
    // (nothing cut outside the frame)
    const g = opts.frame ? g0.filter((pg) => bbMeet(bbOf(pg[0]), opts.frame!)) : g0;
    if (!g.length) continue;
    const u = g.length > 1 ? safe(() => clip('union', g[0], ...g.slice(1)), g) : g;
    hide[j] = u.length ? u : null;
    if (hide[j]) stats.cuts++;
  }
  // (each glass's creases where its cut is seen: the glass shown a hair on its side of the line and hidden a hair past
  // it, by all that cuts it; so none where something nearer hides the line, nor where the glass is not cut there at all
  // (another piece of it before the solid), nor outside the frame. A stretch that stops within a few hairs of its end,
  // where the next runs on round a corner, runs to the end. Then each line laid its pen's width into the glass's side,
  // so the line, drawn that wide each side of it, lies whole where the glass is seen, its outer edge on the cut's)
  const creases: (Pt[][] | null)[] = things.map(() => null);
  for (const [j, segs] of creaseSegs) {
    const H = hide[j];
    if (!H) continue;
    const pen = things[j].pen ?? 0, e = Math.max(pen / 8, 5e-4), rings = H.flat().map((rg) => ({ rg, bb: bbOf(rg) }));
    const inH = (p: Pt) => { let c = false; for (const { rg, bb } of rings) { if (p[0] < bb.x0 || p[0] > bb.x1 || p[1] < bb.y0 || p[1] > bb.y1) continue; for (let i = 0, k = rg.length - 1; i < rg.length; k = i++) { const a = rg[i], b = rg[k]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } } return c; };
    type Run = { p: Pt; q: Pt; n: Pt };
    const kept: Run[] = [];
    for (const { a, b, n: nn } of segs) {
      const at = (t: number, s: number): Pt => [a[0] + (b[0] - a[0]) * t + nn[0] * s, a[1] + (b[1] - a[1]) * t + nn[1] * s];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), end = Math.min(0.5, (3 * e) / len);
      // (where the line, a hair to either side, crosses an edge of the cut: where its stretches may begin or end)
      const ts = [0, 1];
      for (const s of [-e, e]) {
        const p = at(0, s), q = at(1, s), dx = q[0] - p[0], dy = q[1] - p[1], lb = bbOf([p, q]);
        for (const { rg, bb } of rings) {
          if (!bbMeet(bb, lb)) continue;
          for (let i = 0; i < rg.length; i++) {
            const u = rg[i], w = rg[(i + 1) % rg.length], ex = w[0] - u[0], ey = w[1] - u[1], den = dx * ey - dy * ex;
            if (Math.abs(den) < 1e-15) continue;
            const t = ((u[0] - p[0]) * ey - (u[1] - p[1]) * ex) / den, r = ((u[0] - p[0]) * dy - (u[1] - p[1]) * dx) / den;
            if (t > 0 && t < 1 && r >= 0 && r <= 1) ts.push(t);
          }
        }
      }
      ts.sort((p, q) => p - q);
      const runs: [number, number][] = [];
      for (let k = 0; k + 1 < ts.length; k++) {
        if (!(ts[k + 1] - ts[k] > 1e-12)) continue;
        const m = (ts[k] + ts[k + 1]) / 2;
        if (!inH(at(m, -e)) && inH(at(m, e))) { if (runs.length && runs[runs.length - 1][1] >= ts[k] - 1e-12) runs[runs.length - 1][1] = ts[k + 1]; else runs.push([ts[k], ts[k + 1]]); }
      }
      for (const [t0, t1] of runs) kept.push({ p: at(t0 <= end ? 0 : t0, 0), q: at(t1 >= 1 - end ? 1 : t1, 0), n: nn });
    }
    // (stretches end to end joined into one line, so a dashed pen runs on along it round its corners)
    const same = (p: Pt, q: Pt) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6, lines: Pt[][] = [];
    const left = kept.filter((r) => !same(r.p, r.q));
    while (left.length) {
      const first = left.shift()!, chain: Run[] = [first];
      for (let grew = true; grew;) {
        grew = false;
        for (let k = 0; k < left.length; k++) {
          const r = left[k], head = chain[0].p, tail = chain[chain.length - 1].q;
          if (same(tail, r.p)) chain.push(r); else if (same(tail, r.q)) chain.push({ p: r.q, q: r.p, n: r.n }); else if (same(head, r.q)) chain.unshift(r); else if (same(head, r.p)) chain.unshift({ p: r.q, q: r.p, n: r.n }); else continue;
          left.splice(k, 1); grew = true; break;
        }
      }
      // (laid into the glass's side: each stretch moved its pen's width off the solid's, the corners where the moved
      // stretches meet, or, where they all but run on, the middle of their ends)
      const moved = chain.map((r): [Pt, Pt] => [[r.p[0] - r.n[0] * pen, r.p[1] - r.n[1] * pen], [r.q[0] - r.n[0] * pen, r.q[1] - r.n[1] * pen]]);
      const ln: Pt[] = [moved[0][0]];
      for (let k = 0; k + 1 < moved.length; k++) {
        const [a0, a1] = moved[k], [b0, b1] = moved[k + 1], dx = a1[0] - a0[0], dy = a1[1] - a0[1], ex = b1[0] - b0[0], ey = b1[1] - b0[1], den = dx * ey - dy * ex;
        const mid: Pt = [(a1[0] + b0[0]) / 2, (a1[1] + b0[1]) / 2];
        let c = mid;
        if (Math.abs(den) > 1e-12 * Math.hypot(dx, dy) * Math.hypot(ex, ey)) {
          const t = ((b0[0] - a0[0]) * ey - (b0[1] - a0[1]) * ex) / den, q: Pt = [a0[0] + dx * t, a0[1] + dy * t];
          if (Math.hypot(q[0] - mid[0], q[1] - mid[1]) <= 4 * pen) c = q;
        }
        ln.push(c);
      }
      ln.push(moved[moved.length - 1][1]);
      lines.push(ln);
    }
    if (lines.length) creases[j] = lines;
  }

  // (what may be at a point of the paper: the things of its cell of the grid, in the list's order)
  const at = (X: number, Y: number): number[] => grid.get(`${Math.floor(X / cell)},${Math.floor(Y / cell)}`) ?? [];
  const nearestAt = (X: number, Y: number): number => {
    const o = V.ray(X, Y);
    let best = -1, bz = -Infinity;
    for (const i of at(X, Y)) {
      if (things[i].card) { const b = boxes[i]!; if (X < b.x0 || X > b.x1 || Y < b.y0 || Y > b.y1) continue; }
      const z = heightAt(i, X, Y, o);
      if (z != null && z > bz) { bz = z; best = i; }
    }
    return best;
  };
  const hides = (p: XY, z: number, except: number[] | Set<number> = []): boolean => {
    const [X, Y] = v.toPaper(p, z), o = V.ray(X, Y), skip = except instanceof Set ? except : new Set(except);
    for (const i of at(X, Y)) {
      if (skip.has(i)) continue;
      const zz = heightAt(i, X, Y, o);
      if (zz != null && zz > z + 1e-6) return true;
    }
    return false;
  };
  const hidesBeside = (p: XY, z: number, q: XY, except: number[] | Set<number> = []): boolean => {
    const [X, Y] = v.toPaper(p, z), [Xq, Yq] = v.toPaper(q, z), o = V.ray(X, Y), oq = V.ray(Xq, Yq), skip = except instanceof Set ? except : new Set(except);
    for (const i of at(Xq, Yq)) {
      if (skip.has(i)) continue;
      const zq = heightAt(i, Xq, Yq, oq);
      if (zq == null) continue;
      const zz = heightAt(i, X, Y, o) ?? zq;
      if (zz > z + 1e-6) return true;
    }
    return false;
  };
  const covers = (p: XY, z: number): number[] => {
    const [X, Y] = v.toPaper(p, z), o = V.ray(X, Y);
    return at(X, Y).filter((i) => { const zz = heightAt(i, X, Y, o); return zz != null && zz > z + 1e-6; });
  };
  stats.refused = shapesRefused - refused0;
  return { order, hide, boxes, front, creases, stats, nearestAt, hides, hidesBeside, covers, tags: things.map((t) => t.tag) };
}

/**
 * The clip that keeps a thing off where it is hidden: the box round it less the hidden region, read even-odd. `box`
 * the thing's own on the paper (its lines included), the drawing's units. Null where nothing of the box is hidden.
 */
export function clipOf(hidden: Region, box: BB, f2 = (x: number) => x.toFixed(2)): { d: string; rings: Pt[][] } | null {
  // (a box with a side that is not finite frames no cut: refused, the thing drawn as it is)
  if (![box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) { refuse(`a thing's box with a side that is not finite (${box.x0}, ${box.y0}, ${box.x1}, ${box.y1})`); return null; }
  const rect: Region = [[[[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1], [box.x0, box.y0]]]];
  let shown: Region | null;
  try { shown = clip('difference', rect, hidden); } catch (e) { clipFailure(e, "a thing's clip"); shown = null; }
  if (!shown) return null;
  const rings = shown.flat();
  const full = shown.length === 1 && shown[0].length === 1 && Math.abs(Math.abs(areaOf(shown[0][0])) - (box.x1 - box.x0) * (box.y1 - box.y0)) < 1e-6;
  if (full) return null;
  return { d: rings.map((rg) => `M${(rg.length > 1 && rg[rg.length - 1][0] === rg[0][0] && rg[rg.length - 1][1] === rg[0][1] ? rg.slice(0, -1) : rg).map(([x, y]) => `${f2(x)},${f2(y)}`).join('L')}Z`).join('') || 'M0,0Z', rings };
}
/**
 * A thing's SVG cut where it is hidden, or as it was where nothing of it is: the one place a cut is written. `clipId`
 * unique in the drawing (axo-cut-<drawing>-<n>). `made`, where given, takes the cut's outline (`d`, and its `rings`,
 * none where nothing of the box is left) where one is made.
 */
export function wrapCut(svg: string, hidden: Region | null, box: BB | null, clipId: string, made?: { d?: string; rings?: Pt[][] }): string {
  if (!hidden || !box || !svg) return svg;
  const c = clipOf(hidden, box);
  if (!c) return svg;
  if (made) { made.d = c.d; made.rings = c.rings; }
  return `<clipPath id="${clipId}"><path clip-rule="evenodd" d="${c.d}"/></clipPath><g data-cut clip-path="url(#${clipId})">${svg}</g>`;
}

/**
 * A line drawn over a 3D drawing (a dimension's line and its ticks, a lift line, a witness line), from (a, za) to
 * (b, zb) in the ground's metres, and the half width of its stroke on the paper (`hw`, the paper's units). Lines of
 * one `group` (a dimension's line and its ticks) do not cut one another, and a line drawn `under` the others cuts none.
 */
export interface NoteLine { a: XY; za: number; b: XY; zb: number; hw: number; group?: number; /** A faint line drawn under the others (an envelope's): it cuts none of them where it crosses them. */ under?: boolean }
/**
 * Where each of a drawing's lines is hidden, on the paper (`toPaper` a point of the ground at a height to it, and
 * `fromPaper` back: the point of the ground at that height under a point of the paper), for wrapCut: where `hides`
 * says something that stands is nearer the eye than a point of the line (the line's index given, for what it is drawn
 * on and does not hide it), and where a nearer line of another group crosses it. Each line is read along five tracks
 * across its stroke, its middle and a quarter and a half of the stroke's width either side, every `step` of the paper
 * along it, each change found to a thousandth of that; a track's hidden stretches are cut out of its strip of the
 * stroke, the outer strips running on past the stroke's edge, and a stretch that runs to an end of the line takes the
 * end's cap with it. So the cut follows an edge that crosses the line aslant, and no part of the stroke shows over what
 * stands before it nor is lost where nothing does. Null for a line seen whole. With each, the box its cut is made in.
 * A track off the middle is read at the line's point, `hides` given where on the paper the track lies (`beside`, the
 * point of the ground at the line's height under it): the stroke is the line's ink, not a band of the ground, so what
 * is seen across it is judged where the line is, and only an edge of what hides it parts one track from another
 * (Ordered.hidesBeside). Each read at its own point at the line's height, a wall the line ran along a hair behind it
 * stood nearer than the tracks on its far side and behind those on its near side, and the stroke was cut lengthwise
 * on the wall's face, where nothing is drawn: Lidcombe, Kingfisher's reshaped floors, a dimension's run on into a
 * tier past the tick at its corner.
 */
export function lineCuts(hides: (p: XY, z: number, line: number, beside?: XY) => boolean, lines: NoteLine[], toPaper: (p: XY, z: number) => Pt, step: number, fromPaper?: (v: Pt, z: number) => XY): ({ hidden: Region; box: BB } | null)[] {
  const at = (ln: NoteLine, t: number) => ({ p: { x: ln.a.x + (ln.b.x - ln.a.x) * t, y: ln.a.y + (ln.b.y - ln.a.y) * t }, z: ln.za + (ln.zb - ln.za) * t });
  const ends = lines.map((ln) => [toPaper(ln.a, ln.za), toPaper(ln.b, ln.zb)] as [Pt, Pt]);
  // (the tracks, as shares of the half width, and the strip each stands for; the outer ones to the cut's own edge)
  const TRACKS = fromPaper ? [-1, -0.5, 0, 0.5, 1] : [0], EDGES = fromPaper ? [-Infinity, -0.75, -0.25, 0.25, 0.75, Infinity] : [-Infinity, Infinity];
  // (for each line, each track's hidden stretches, as shares of the line)
  const spans: [number, number][][][] = lines.map((ln, i) => {
    const [p0, p1] = ends[i], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (!(len > 0)) return TRACKS.map(() => []);
    // (read on past each end as far as the stroke's round cap reaches)
    const nx = -(p1[1] - p0[1]) / len, ny = (p1[0] - p0[0]) / len, e = ln.hw / len, lo = -e, hi = 1 + e;
    return TRACKS.map((f) => {
      const hid = (t: number) => {
        const q = at(ln, t);
        if (!f || !fromPaper) return hides(q.p, q.z, i);
        const v = toPaper(q.p, q.z);
        return hides(q.p, q.z, i, fromPaper([v[0] + nx * f * ln.hw, v[1] + ny * f * ln.hw], q.z));
      };
      const n = Math.max(2, Math.ceil((len * (hi - lo)) / step)), out: [number, number][] = [];
      let prev = hid(lo), from = prev ? lo : NaN;
      for (let k = 1; k <= n; k++) {
        const t = lo + ((hi - lo) * k) / n, now = hid(t);
        if (now !== prev) {
          // (the change between two readings, found by halving)
          let a = lo + ((hi - lo) * (k - 1)) / n, b = t;
          for (let it = 0; it < 12; it++) { const m = (a + b) / 2; if (hid(m) === prev) a = m; else b = m; }
          const edge = (a + b) / 2;
          if (now) from = edge; else { out.push([from, edge]); from = NaN; }
          prev = now;
        }
      }
      if (prev) out.push([from, hi]);
      return out;
    });
  });
  // (where two lines of different groups cross on the paper: the nearer is the higher there, both on one line of
  // sight; the farther is cut there across its whole stroke, where the nearer's ink lies over it, along that ink's
  // edges: the lines drawn. Cut across a gap the farther's own half width wider each side, the nearer's ink did not
  // reach the cut's edges and what stood behind showed in the gap, a tick cut where nothing is drawn and a building
  // painted over it: Lidcombe, the affordable housing bonus floors in the overlap fixtures)
  const crossed: number[][] = lines.map(() => []);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (lines[i].group != null && lines[i].group === lines[j].group) continue;
    const [p, q] = ends[i], [r0, s] = ends[j], ex = q[0] - p[0], ey = q[1] - p[1], fx = s[0] - r0[0], fy = s[1] - r0[1], den = ex * fy - ey * fx;
    if (Math.abs(den) < 1e-12) continue;
    const ti = ((r0[0] - p[0]) * fy - (r0[1] - p[1]) * fx) / den, tj = ((r0[0] - p[0]) * ey - (r0[1] - p[1]) * ex) / den;
    if (ti < 0 || ti > 1 || tj < 0 || tj > 1) continue;
    const zi = at(lines[i], ti).z, zj = at(lines[j], tj).z;
    if (Math.abs(zi - zj) < 1e-6) continue;
    const [far, near] = zi < zj ? [i, j] : [j, i];
    if (lines[near].under) continue;
    crossed[far].push(near);
  }
  return lines.map((ln, i) => {
    if (!crossed[i].length && spans[i].every((tr) => !tr.length)) return null;
    const [p0, p1] = ends[i], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / len, uy = (p1[1] - p0[1]) / len, w = ln.hw * 2 + step;
    // (a stretch of the line, s0..s1 along it, between c0 and c1 across it, as a quadrilateral of the paper)
    const e = ln.hw / len, along = (t: number) => (t <= -e + 1e-9 ? -w : t >= 1 + e - 1e-9 ? len + w : t * len);
    const at2 = (sx: number, c: number): Pt => [p0[0] + ux * sx - uy * c, p0[1] + uy * sx + ux * c];
    const quad = (t0: number, t1: number, c0: number, c1: number): Pt[][] => [closed([at2(along(t0), c0), at2(along(t1), c0), at2(along(t1), c1), at2(along(t0), c1)])];
    // (each track's strip ends, at its edge, half way between its track's ends and the next track's: the hidden part's
    // edge drawn straight through the tracks' ends, so a straight outline crossing the line slant is followed. Strips
    // ended square at their own tracks' ends ran past it as steps, the line cut where nothing ends (Lidcombe, a
    // dimension at a tier's corner). Square where the next track has no stretch over it, or at the line's end; and the
    // outer tracks' strips past the stroke, as their tracks read)
    const edgeEnds = (nb: number, t0: number, t1: number): [number, number] => {
      const m = spans[i][nb]?.find(([u0, u1]) => u0 < t1 && u1 > t0), out = (u: number) => u <= -e + 1e-9 || u >= 1 + e - 1e-9;
      if (!m) return [t0, t1];
      const r0 = out(t0) || out(m[0]) ? t0 : (t0 + m[0]) / 2, r1 = out(t1) || out(m[1]) ? t1 : (t1 + m[1]) / 2;
      return r1 > r0 ? [r0, r1] : [t0, t1];
    };
    const strip = (ti: number, t0: number, t1: number, c0: number, c1: number): Pt[][] => {
      if (TRACKS.length < 2) return quad(t0, t1, c0, c1);
      const cm = TRACKS[ti] * ln.hw, [a0, a1] = Number.isFinite(EDGES[ti]) ? edgeEnds(ti - 1, t0, t1) : [t0, t1], [b0, b1] = Number.isFinite(EDGES[ti + 1]) ? edgeEnds(ti + 1, t0, t1) : [t0, t1];
      return [closed([at2(along(a0), c0), at2(along(t0), cm), at2(along(b0), c1), at2(along(b1), c1), at2(along(t1), cm), at2(along(a1), c0)])];
    };
    // (each track's strip laps a tenth of the half width over the next, so that the strips of one hidden stretch join
    // as one: laid edge to edge, their edges a hair apart in the arithmetic, the union left them apart, and the line's
    // ink showed through each seam as a hairline)
    const lap = ln.hw / 10, hidden: Region = [
      ...spans[i].flatMap((tr, ti) => tr.map(([t0, t1]) => strip(ti, t0, t1, Math.max(-w, EDGES[ti] * ln.hw - lap), Math.min(w, EDGES[ti + 1] * ln.hw + lap)))),
      ...crossed[i].flatMap((j) => {
        // (the nearer's ink, from end to end, within this line's strip as its tracks' strips run: across it within w,
        // along it from w before its start to w past its end. A hair wider each side, as the tracks' strips lap, and
        // past half a hundredth of the paper's unit: the cut is written to a hundredth, and cut to the ink's edges
        // exactly it fell up to half of one short of an edge, the farther line painted over the nearer's ink there: an
        // 11.4 m dimension over a lift's line on Lidcombe's Flamingo floors, three drawings)
        const [b0, b1] = ends[j], lj = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]), h = lines[j].hw + Math.max(lap, 0.006), nx = (-(b1[1] - b0[1]) / lj) * h, ny = ((b1[0] - b0[0]) / lj) * h;
        let pg: Pt[] = [[b0[0] + nx, b0[1] + ny], [b1[0] + nx, b1[1] + ny], [b1[0] - nx, b1[1] - ny], [b0[0] - nx, b0[1] - ny]];
        for (const hp of [[uy, -ux, w - uy * p0[0] + ux * p0[1]], [-uy, ux, w + uy * p0[0] - ux * p0[1]], [ux, uy, w - ux * p0[0] - uy * p0[1]], [-ux, -uy, len + w + ux * p0[0] + uy * p0[1]]] as [number, number, number][]) pg = halfPlane(pg, hp);
        return pg.length >= 3 ? [[closed(pg)]] : [];
      }),
    ];
    const m = w * 2;
    return { hidden: hidden.length > 1 ? (() => { try { return clip('union', hidden[0], ...hidden.slice(1)); } catch (e) { clipFailure(e, "a line's cut"); return hidden; } })() : hidden,
      box: { x0: Math.min(p0[0], p1[0]) - m, y0: Math.min(p0[1], p1[1]) - m, x1: Math.max(p0[0], p1[0]) + m, y1: Math.max(p0[1], p1[1]) + m } };
  });
}

/**
 * The cuts of lines drawn as pieces, each piece one path of lines (a dimension's ticks, a line broken where a figure
 * lies on it), cut as one: for each piece some of whose lines are hidden, the clip that keeps it off where they are
 * (clipOf's outline, in the paper's units), made in the box of all its lines.
 */
export function pieceCuts(hides: (p: XY, z: number, line: number, beside?: XY) => boolean, lines: (NoteLine & { piece: number })[], toPaper: (p: XY, z: number) => Pt, step: number, fromPaper?: (v: Pt, z: number) => XY, f2?: (x: number) => string): Map<number, string> {
  const cuts = lineCuts(hides, lines, toPaper, step, fromPaper), boxes = new Map<number, BB>(), hidden = new Map<number, Region[]>();
  lines.forEach((ln, i) => {
    const p0 = toPaper(ln.a, ln.za), p1 = toPaper(ln.b, ln.zb), m = 2 * (ln.hw * 2 + step), bb = { x0: Math.min(p0[0], p1[0]) - m, y0: Math.min(p0[1], p1[1]) - m, x1: Math.max(p0[0], p1[0]) + m, y1: Math.max(p0[1], p1[1]) + m };
    const was = boxes.get(ln.piece);
    boxes.set(ln.piece, was ? bbJoin(was, bb) : bb);
    if (cuts[i]) (hidden.get(ln.piece) ?? hidden.set(ln.piece, []).get(ln.piece)!).push(cuts[i]!.hidden);
  });
  const out = new Map<number, string>();
  for (const [piece, hs] of hidden) {
    const parts = hs.flat(), all: Region = parts.length > 1 ? (() => { try { return clip('union', parts[0], ...parts.slice(1)); } catch (e) { clipFailure(e, "a piece's cut"); return parts; } })() : parts;
    const c = clipOf(all, boxes.get(piece)!, f2);
    if (c) out.set(piece, c.d);
  }
  return out;
}

/**
 * The walls of one prism turned to the eye, in the order they are painted: each after every wall that stands in
 * front of it where both stand across the paper (two sides of one footprint never cross, so the order has no rings),
 * the farthest first where nothing decides. (By the depth of each wall's middle alone, a long far wall of a concave
 * footprint was painted over a nearer one: Lidcombe's #99 in a sun eye view.)
 */
export function wallOrder(walls: { p: XY; q: XY }[], v: View): number[] {
  const V = prep(v), n = walls.length, S = walls.map((w) => [V.S(w.p), V.S(w.q)].sort((a, b) => a - b)), mid = walls.map((w) => (V.T(w.p) + V.T(w.q)) / 2);
  const tAt = (w: { p: XY; q: XY }, s: number) => { const sp = V.S(w.p), sq = V.S(w.q); if (Math.abs(sq - sp) < 1e-12) return (V.T(w.p) + V.T(w.q)) / 2; const u = (s - sp) / (sq - sp); return V.T(w.p) + (V.T(w.q) - V.T(w.p)) * u; };
  const after: number[][] = walls.map(() => []), held = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const lo = Math.max(S[i][0], S[j][0]), hi = Math.min(S[i][1], S[j][1]);
    if (hi - lo < 1e-6) continue;
    const m = (lo + hi) / 2, ti = tAt(walls[i], m), tj = tAt(walls[j], m);
    if (Math.abs(ti - tj) < 1e-9) continue;
    if (ti > tj) { after[i].push(j); held[j]++; } else { after[j].push(i); held[i]++; }
  }
  const done = new Array<boolean>(n).fill(false), out: number[] = [];
  while (out.length < n) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && !held[i] && (pick < 0 || mid[i] > mid[pick])) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || mid[i] > mid[pick])) pick = i;
    done[pick] = true; out.push(pick);
    for (const j of after[pick]) held[j]--;
  }
  return out;
}

/**
 * The planting run together into a few paths: for things in the order painted, each a plant of a kind (`kind`, one
 * path's look: a tuft's, a shrub's of one green, a hedge's) or something drawn alone (no kind), with its box on the
 * paper, the groups to paint, in order, each painted where its first stands. A plant joins the last run of its kind
 * where nothing painted since meets its box (`slack` wider all round), so painting it there changes nothing; and, but
 * for tufts and fences (lines alone), only where it meets no plant of that run, since a path paints all its fills
 * before its lines.
 */
export function batchRuns(entries: { kind?: string | null; bb: BB | null }[], slack: number): number[][] {
  const out: { members: number[]; kind: string | null; bb: BB | null; boxes: BB[] }[] = [];
  const meet = (q: BB, bb: BB) => bbMeet(q, bb, slack);
  for (const [i, en] of entries.entries()) {
    const kind = en.kind ?? null, bb = en.bb;
    if (kind && bb) {
      let host: (typeof out)[number] | undefined;
      for (let e = out.length - 1, k = 0; e >= 0 && k < 400; e--, k++) {
        const g = out[e];
        if (g.kind === kind && (kind === 'tuft' || kind === 'fence' || !g.boxes.some((q) => meet(q, bb)))) { host = g; break; }
        if (g.bb && meet(g.bb, bb) && (!g.kind || g.boxes.some((q) => meet(q, bb)))) break;
      }
      if (host) { host.members.push(i); host.boxes.push(bb); host.bb = host.bb ? bbJoin(host.bb, bb) : bb; continue; }
      out.push({ members: [i], kind, bb, boxes: [bb] });
      continue;
    }
    out.push({ members: [i], kind: null, bb, boxes: bb ? [bb] : [] });
  }
  return out.map((g) => g.members);
}
