/**
 * What a 3D drawing paints, kept for checking it (test/overlap-decks.mts, test/overlap/oracle.ts): each
 * drawAxonometric call, while a sink is open, gives the camera, the fit and the frame, and every thing that stands in
 * the order it is painted with what it occupies (a building's prisms and the walls drawn of each, a tree's or a
 * figure's own picture, a vehicle's blocks, each tier of the floors page set in the town, the planting, Flamingo's
 * fences); the floors page gives what it draws over its town (the lines, each where it is cut, the dimensions'
 * figures, the tier numbers); a sun axonometry gives its tiers as it paints them. A checker casts the eye's ray through every point of the paper and compares what is truly
 * nearest with what was painted last (Z. 2026-12, of a tree in the notch of an L-shaped neighbour drawn over the
 * wing in front of it: "the tree here is wrong. the overlaing issues. please try to solve it once for all. its
 * reaccuring").
 *
 * The sink is per async context, as the template is (template.ts, withTemplate): a render started inside withAudit
 * keeps it across every await, and a render outside one records nothing and pays nothing.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { XY } from '../lib/geo.js';

/** A vertical prism as drawn: its footprint (an outline and any holes) from z0 up to z1. */
export interface AuditPrism {
  rings: XY[][];
  z0: number;
  z1: number;
  /** Glass (a neighbour's future): drawn, but hides nothing. */
  ghost?: boolean;
  /** The walls the drawing painted, each [ring, edge from that corner], in the order painted; the roof after them. */
  faces?: [number, number][];
  /** Where the drawing cut it (an SVG path, read even-odd, in the drawing's units): it shows only inside. */
  clip?: string;
}
/** A thing drawn as a picture, as the drawing orders it: an upright card square to the view at its foot, `half` its width across the paper, `top` its height on the paper over the foot and `below` how far it reaches under the foot on the paper, the drawing's units. */
export interface AuditCard { p: XY; half: number; top: number; below?: number; reach?: number }
/**
 * Something that stands, in the order it is painted. `key` the depth it was ordered by, where it was; `clip` where it
 * was cut. `drawn`, its own SVG as painted, before its cut, in the drawing's units: its widths set on paper resolved,
 * each picture a `<use>` places written out where it stands (the def's own markup under the use's transform), the
 * cuts within it (a tower's against its podium) as they are; for a check of where a cut runs against what is drawn
 * (test/overlap/seams.ts). The SVG of the drawing is the same with a sink open or not.
 */
export type AuditItem = { order?: number; key: number; clip?: string; card?: AuditCard; drawn?: string; /** Not drawn: all that its cut leaves of it lies outside the frame. Kept, in its place in the order, for a check that reads where it stands and that none of it shows. */ unseen?: boolean } & (
  | { kind: 'prisms'; built: boolean; nb: number; prisms: AuditPrism[] }
  | { kind: 'tree'; p: XY; r: number; svg: string }
  | { kind: 'person' | 'bike'; c: XY; svg: string }
  | { kind: 'vehicle'; vk: string; c: XY; blocks: AuditPrism[] }
  | { kind: 'insert'; at: XY; li?: number; rings?: XY[][]; z0?: number; z1?: number }
  | { kind: 'tuft' | 'shrub'; p: XY; svg: string }
  | /**
     * A hill of Flamingo's busy ground: its dome and crest as drawn (`svg`), the point of the ground under the middle
     * of its oval (`p`), and the upright it stands as there (`blocks`). It stands as a picture stands on its card: what
     * crosses its oval in front of its middle stands before it, what crosses behind its middle behind it. What it drew
     * (`drawn`) holds the tufts, bushes and animals laid over it too.
     */ { kind: 'hill'; p: XY; svg: string; blocks?: AuditPrism[] }
  | { kind: 'hedge'; run?: XY[]; h?: number; blocks?: AuditPrism[] }
  | /** A bay of a fence, between two of its posts, `blocks` its slab; `run` the whole run it is a bay of. */ { kind: 'fence'; run: XY[]; blocks: AuditPrism[] }
);
/** The planting laid on the ground under everything that stands, in the order laid: a tuft or a shrub by its picture, a hedge along its run. */
export type AuditPlant = { kind: 'tuft' | 'shrub'; p: XY; svg: string; feet?: XY[] } | { kind: 'hedge'; run: XY[]; h: number };

/** One drawAxonometric call. `box` page millimetres; `k`, `tx`, `ty` the drawing's units to the page; `frame` the box in the drawing's units. */
export interface AxoRecord {
  id: string;
  n: number;
  box: { x: number; y: number; w: number; h: number };
  k: number; tx: number; ty: number;
  d: XY; r: XY; sinE: number; cosE: number;
  frame: { x0: number; y0: number; x1: number; y1: number };
  camera: { azimuthDeg: number; elevationDeg: number } | null;
  fitGiven: boolean;
  theme: string;
  items: AuditItem[];
  plant: AuditPlant[];
  /** What the order made of it, where an order of its own was made (occlusion.ts). */
  stats: Record<string, number> | null;
  /** The length of the SVG it returned. */
  bytes: number;
}

/**
 * A line the floors page draws over its town, in the town's metres: from (a, za) to (b, zb), a run of it where it is
 * broken short of a figure. `hw`, half its stroke's width on the page, mm; `piece`, the path it is drawn in (a piece is
 * cut as one, `clip` its cut on the page); `group`, the lines that do not cut one another (a dimension's line and its
 * ticks); `own`, the tier it is drawn on, which does not hide it (a foot line down into a floor looked into).
 */
export interface FloorLine { kind: 'line'; of: 'dim' | 'tick' | 'lift' | 'witness' | 'foot' | 'envelope'; label?: string; a: XY; za: number; b: XY; zb: number; hw: number; piece: number; group: number; own?: number; clip?: string; /** How its ends are capped, where not square at its end points (butt). */ cap?: 'round' | 'square' }
/** A dimension's figure, lying on the level of its height: its letters' box on the page (`fig`, page millimetres). Never cut. */
export interface FloorFigure { kind: 'figure'; label: string; z: number; fig: [number, number][] }
/**
 * What the floors page draws over its town (`id`; its town is the drawing `${id}-town`, where its tiers stand): its
 * lines and figures in the order painted (`notes`), and its tiers' numbers; in the town's metres or on the page (`c`,
 * `fig`: page millimetres).
 */
export interface FloorsRecord {
  id: string;
  d: XY; r: XY; sinE: number; cosE: number;
  k: number; ox: number; oy: number;
  box: { x: number; y: number; w: number; h: number };
  weight: number;
  notes: (FloorLine | FloorFigure)[];
  badges: { n: number; c: [number, number]; r: number; on: 'wall' | 'corner'; q?: XY; z?: number }[];
  /** The cuts that could not be made while the page drew its town and what it drew over it (occlusion.ts, clipFailures). */
  clipFailures?: number;
  /** The shapes refused before a cut meanwhile, a point of theirs not finite (occlusion.ts, refusedShapes). */
  refused?: number;
}

/** A drawAxonometric call's own inputs, as given (a copy): to capture a scene for a test's fixture. */
export interface SceneCapture { id: string; box: { x: number; y: number; w: number; h: number }; scene: unknown; theme: string; env: Record<string, string> }

/**
 * A sun axonometry's own inputs (render/feasibilitySolar.ts): its eye, its scale and place on the page (`kA`, `at`:
 * a point at `at` + kA axoPoint), its box on the page, and each tier that stands in it, from its floor to its roof;
 * to order again for a check.
 */
export interface SolarCapture { id: string; v: { az: number; d: XY; r: XY; sinE: number; cosE: number }; kA: number; at: { x: number; y: number }; box: { x: number; y: number; w: number; h: number }; tiers: { rings: XY[][]; z0: number; z1: number }[] }

export interface AuditSink {
  drawings: AxoRecord[];
  floors: FloorsRecord[];
  /** Given, each drawAxonometric call also puts a copy of its inputs here. */
  scenes?: SceneCapture[];
  /** Given, each sun axonometry puts its inputs here. */
  solar?: SolarCapture[];
}

const als = new AsyncLocalStorage<AuditSink>();

/** Run `fn` with `sink` open: every 3D drawing made inside it, however deep, records itself there. */
export function withAudit<T>(sink: AuditSink, fn: () => T): T {
  return als.run(sink, fn);
}

/** The sink open here, if any. */
export function auditSink(): AuditSink | undefined {
  return als.getStore();
}

/** The environment a drawing reads its manner from (axonometric.ts: KINGFISHER_*, FLAMINGO_*), as it stands. */
export const DRAWING_ENV = ['KINGFISHER_TOWN', 'KINGFISHER_TREES', 'KINGFISHER_GROUND', 'KINGFISHER_3D', 'FLAMINGO_3D', 'FLAMINGO_GROUND'];
