/**
 * The overlap fixtures (test/fixtures/overlap) hold nothing read from Google's Photorealistic 3D Tiles: their terms
 * let nothing made from the meshes be kept or published, and the fixtures are published with the code. The
 * feasibility pipeline fills the neighbours' heights from the meshes where the open sources have none, traces a
 * footprint on a built lot the sources leave empty, and reads the sources' own heights against them, replacing one
 * they grossly contradict (lib/meshHeights.ts withMeshHeights); its bundle keeps the outcome, not which height came
 * from where. So a bundle the meshes added to is put back to the open sources before a deck is composed from it for
 * a fixture (scripts/overlap_fixtures.ts):
 *
 * - each building is matched, footprint for footprint, to the open sources' answer the pipeline kept for the bundle's
 *   window (Overture Maps, OpenStreetMap where Overture has no building: out/.cache, buildings-overture and
 *   buildings-osm), merged as the pipeline merges them (fetch/buildings.ts mergeBuildings); a footprint the meshes
 *   traced matches none, and is dropped;
 * - its height is the sources' own (measured, or its storeys at 3.1 m), set aside where its footprint and the height
 *   limit mapped over it contradict it, as the pipeline sets one aside where the meshes are not read
 *   (lib/heightCheck.ts checkHeights; the limit is the one the bundle's lot holds, a limit given as a level read as
 *   none, as the pipeline reads it); so a height the meshes replaced is the source's again;
 * - where the sources give none (or it was set aside), a made-up height, 3 to 30 m, from a hash of the source's id for
 *   the building (`madeUpHeight`): no value of the meshes goes into it, none can equal one, and it is no building's
 *   true height. Every such building counts as recorded (drawn solid at its made-up height), whether or not the
 *   meshes read it, so not even which buildings the meshes could read is kept;
 * - a neighbour that shared its lot with a traced footprint has its share of the lot's land (`controls.landSqm`, what
 *   its future is read from) worked out again without it (`landShares`);
 * - what stands on the site likewise, and the bundle's note of the meshes (`mesh`) goes.
 *
 * A bundle the meshes added nothing to (no `mesh`) is kept as it is. Pure, but for `cachedSources`, which reads the
 * kept answers.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cacheRoot } from '../../src/lib/cache.js';
import { mergeBuildings, type Building, type BuildingsData } from '../../src/fetch/buildings.js';
import { checkHeights } from '../../src/lib/heightCheck.js';
import { pointInRing } from '../../src/fetch/planning.js';
import { ringCentroid, lonLatToMercator, mercatorScaleFactor, mercatorToLonLat } from '../../src/lib/geo.js';
import { ringArea } from '../../src/lib/feasibility.js';
import type { FeasibilityBundle } from '../../src/render/feasibilitySheet.js';

/** The open sources' answer for a window, as the pipeline kept it: Overture's and OpenStreetMap's, either of which may be missing. */
export interface OpenSources { overture: BuildingsData | null; osm: BuildingsData | null }

/** What `withoutMeshes` did, for the script's log. */
export interface OpenTally {
  /** Buildings (neighbours and what stands on the site) at the sources' own height. */
  sourced: number;
  /** At a made-up height: the sources give none, or one set aside. */
  madeUp: number;
  /** Of those, the sources' heights set aside (lib/heightCheck.ts). */
  setAside: number;
  /** Footprints traced from the meshes, dropped. */
  traced: number;
  /** Neighbours whose share of their lot's land is theirs again, the traced footprints on the lot dropped. */
  landShares: number;
}

/** Made-up heights lie between these, metres. */
export const MADE_UP_M = [3, 30] as const;
/**
 * A made-up height for the building the open sources know by `id`, metres: FNV-1a over the id, spread over MADE_UP_M
 * a tenth of a metre apart, each on the twentieth between two tenths (3.05, 3.15 … 29.95). The meshes' readings are
 * kept to a tenth (lib/meshHeights.ts), so a made-up height can never be one, by chance or otherwise, and it is told
 * from a measured one at a glance. Not a height anyone measured.
 */
export function madeUpHeight(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const steps = Math.round((MADE_UP_M[1] - MADE_UP_M[0]) * 10);
  return (MADE_UP_M[0] * 100 + 5 + 10 * (h % steps)) / 100;
}

/** The sources merged as fetch/buildings.ts fetchBuildings merges them, each centroid worked out again as it does. */
export function mergedSources(src: OpenSources): BuildingsData {
  const data = src.overture && src.osm ? mergeBuildings(src.overture, src.osm) : (src.overture ?? src.osm);
  if (!data) throw new Error('no open source for the buildings');
  return { ...data, buildings: data.buildings.map((b) => ({ ...b, centroid: ringCentroid(b.rings[0]) })) };
}

const key = (rings: number[][][]) => JSON.stringify(rings);

/**
 * The open sources' answer the pipeline kept for the bundle's window: of the windows kept under `root`
 * (out/.cache), the one whose buildings hold the most of the bundle's neighbours footprint for footprint (the
 * tightest, where a wider window kept for another sheet holds as many), which must be all of them but the footprints
 * the meshes traced.
 */
export function cachedSources(yb: FeasibilityBundle, root = cacheRoot()): OpenSources & { window: string } {
  const dirs = { overture: join(root, 'buildings-overture'), osm: join(root, 'buildings-osm') };
  const names = [...new Set([dirs.overture, dirs.osm].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')) : [])))].sort();
  const read = (dir: string, name: string): BuildingsData | null => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) as BuildingsData : null);
  const want = new Set(yb.context.map((c) => key(c.rings)));
  // (a wider window kept for another sheet may hold them all too: the tightest of those that hold the most is the bundle's)
  let best: (OpenSources & { window: string; held: number; all: number }) | null = null;
  for (const name of names) {
    const src = { overture: read(dirs.overture, name), osm: read(dirs.osm, name) };
    const all = mergedSources(src).buildings, held = all.filter((b) => want.has(key(b.rings))).length;
    if (!best || held > best.held || (held === best.held && all.length < best.all)) best = { ...src, window: name.replace(/\.json$/, ''), held, all: all.length };
  }
  const traced = yb.mesh?.footprints ?? 0;
  if (!best || best.held < yb.context.length - traced) {
    throw new Error(`the open sources kept under ${root} are not this bundle's: ${best ? `the best window, ${best.window}, holds ${best.held} of its ${yb.context.length} neighbours` : 'none is kept'}, and the meshes traced ${traced}. Compose the bundle again (KEEP_BUNDLE=1 npm run generate), which keeps its sources' answer.`);
  }
  const { held: _held, all: _all, ...out } = best;
  return out;
}

/** The bundle with what the meshes gave taken out, as the module's note says, and what was done. */
export function withoutMeshes(yb: FeasibilityBundle, src: OpenSources): { yb: FeasibilityBundle; tally: OpenTally } {
  const tally: OpenTally = { sourced: 0, madeUp: 0, setAside: 0, traced: 0, landShares: 0 };
  if (!yb.mesh) {
    if ((yb.existing ?? []).some((e) => e.heightFrom === 'mesh' || e.traced)) throw new Error('the bundle says no meshes were read, yet what stands on the site has a height or a footprint from them');
    return { yb, tally };
  }
  // the limit over a point, metres above ground, as the bundle's lots hold it (none where it is given as a level)
  const lots = (yb.parcels ?? []).filter((p) => p.hob && p.hob.value > 0 && !/rl|ahd/i.test(p.hob.units));
  const limitAt = (lon: number, lat: number) => lots.find((p) => p.rings.filter((rg) => pointInRing(lon, lat, rg)).length % 2 === 1)?.hob!.value;
  const sources = checkHeights(mergedSources(src), { limitAt });
  const byRings = new Map<string, Building>(), byOuter = new Map<string, Building>();
  for (const b of sources.buildings) { byRings.set(key(b.rings), b); byOuter.set(JSON.stringify(b.rings[0]), b); }
  const height = (b: Building): { m: number; sourced: boolean } => {
    if (b.estimatedHeightM) { tally.sourced++; return { m: b.estimatedHeightM, sourced: true }; }
    tally.madeUp++;
    if (b.doubted) tally.setAside++;
    return { m: madeUpHeight(b.id), sourced: false };
  };
  const shares = landShares(yb, (c) => !byRings.has(key(c.rings)));
  const context = yb.context.flatMap((c, i) => {
    const b = byRings.get(key(c.rings));
    if (!b) { tally.traced++; return []; }
    const land = shares.get(i);
    if (land !== undefined) tally.landShares++;
    return [{ ...c, heightM: height(b).m, known: true, ...(land !== undefined ? { controls: { ...c.controls, landSqm: land } } : {}) }];
  });
  const existing = (yb.existing ?? []).flatMap((e) => {
    const b = e.rings?.[0] ? byOuter.get(JSON.stringify(e.rings[0])) : undefined;
    if (!b || e.traced) { tally.traced++; return []; }
    const { heightM: _h, storeys: _s, heightFrom: _f, traced: _t, ...rest } = e;
    const h = height(b);
    // (as the pipeline writes what stands: the source's height to a tenth, its storeys where the source counts them)
    return [{ ...rest, heightM: h.sourced ? Math.round(h.m * 10) / 10 : h.m, ...(h.sourced && b.floors ? { storeys: b.floors } : {}), ...(h.sourced && (b.heightFrom === 'measured' || b.heightFrom === 'floors') ? { heightFrom: b.heightFrom } : {}) }];
  });
  if (tally.traced > yb.mesh.footprints) throw new Error(`${tally.traced} of the bundle's footprints are not the open sources', and the meshes traced ${yb.mesh.footprints}: the sources given are not this bundle's`);
  const { mesh: _mesh, ...rest } = yb;
  return { yb: { ...rest, context, existing }, tally };
}

/** How far apart two footprints on one lot may stand, metres: a lot's length, where the bundle holds no outline of the lot. */
export const SAME_LOT_M = 60;

/**
 * The neighbours' shares of their lots' land with the traced footprints (`traced`) left off their lots, by their
 * index in `yb.context`: those that shared a lot with one, each worked out as the pipeline works it out, the lot's area
 * times its footprint over the footprints on the lot (rounded to a square metre), the footprints now the sources'
 * alone. A footprint stands on the lot its centroid lies in. Where the bundle holds the lot (`parcels`), its area is
 * the lot's, measured as the pipeline measures it; where it does not (a lot past the plan's reach), the lot is told by
 * the shares themselves: every footprint on a lot has the same land for its footprint, so a footprint on no lot the
 * bundle holds, within SAME_LOT_M of a traced one and with its land to its footprint as the traced one's (to the
 * rounding of both), shares its lot, and the lot's area is the sum of their shares.
 */
export function landShares(yb: FeasibilityBundle, traced: (c: FeasibilityBundle['context'][number]) => boolean): Map<number, number> {
  // (the pipeline's frame: metres about the mean of the site ring's points, Web Mercator scaled at it)
  const ringM = yb.siteRing.map(([lon, lat]) => lonLatToMercator({ lon, lat }));
  const cx = ringM.reduce((t, p) => t + p.x, 0) / ringM.length, cy = ringM.reduce((t, p) => t + p.y, 0) / ringM.length;
  const k = mercatorScaleFactor(mercatorToLonLat({ x: cx, y: cy }).lat);
  const toM = ([lon, lat]: number[]) => { const m = lonLatToMercator({ lon, lat }); return { x: (m.x - cx) / k, y: (m.y - cy) / k }; };
  const areaM = (rings: number[][][]) => rings.reduce((t, rg, i) => t + (i ? -1 : 1) * ringArea(rg.map(toM)), 0);
  const parcels = yb.parcels ?? [];
  const lotOf = (lon: number, lat: number) => parcels.findIndex((p) => p.rings.filter((rg) => pointInRing(lon, lat, rg)).length % 2 === 1);
  const all = yb.context.map((c, i) => {
    const [lon, lat] = ringCentroid(c.rings[0]), fp = areaM(c.rings.slice(0, 1)), land = c.controls?.landSqm;
    return { i, at: toM([lon, lat]), lot: lotOf(lon, lat), fp, land, traced: traced(c) };
  }).filter((a) => a.land && a.fp > 0);
  // the footprints on one lot, joined (union-find), from each traced one
  const up = new Map<number, number>(all.map((a) => [a.i, a.i]));
  const root = (i: number): number => { while (up.get(i)! !== i) i = up.get(i)!; return i; };
  const join = (a: number, b: number) => up.set(root(a), root(b));
  const sameLot = (a: (typeof all)[number], b: (typeof all)[number]) => (a.lot >= 0 || b.lot >= 0
    ? a.lot === b.lot
    : Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) <= SAME_LOT_M && Math.abs(a.land! / a.fp - b.land! / b.fp) <= 0.5 / a.fp + 0.5 / b.fp);
  for (const t of all) if (t.traced) for (const b of all) if (b !== t && sameLot(t, b)) join(t.i, b.i);
  const groups = new Map<number, typeof all>();
  for (const a of all) (groups.get(root(a.i)) ?? groups.set(root(a.i), []).get(root(a.i))!).push(a);
  const out = new Map<number, number>();
  for (const g of groups.values()) {
    const kept = g.filter((a) => !a.traced);
    if (!kept.length || kept.length === g.length) continue;
    const area = g[0].lot >= 0 ? areaM(parcels[g[0].lot].rings) : g.reduce((t, a) => t + a.land!, 0);
    const f = kept.reduce((t, a) => t + a.fp, 0);
    for (const a of kept) out.set(a.i, Math.round((area * a.fp) / f));
  }
  return out;
}
