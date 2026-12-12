// Building footprints with heights for the deck's window. Overture Maps
// first — footprints for the whole state with a measured height on a
// quarter of them and storeys on half — read from its public bucket by
// DuckDB through a small Python script (the wheel is in the image;
// without it the script says so and we move on). OpenStreetMap through
// Overpass fills Overture's gaps and is the fallback when Overture gives
// nothing: around a Bondi Road site Overture had no height at all on any
// neighbour and no footprint on 27 numbered lots within 120 m, all of
// which OpenStreetMap carries. The merged answer is cached on the volume
// for a month, since all these sources move monthly.

import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpassQuery, retryFetch } from '../lib/http.js';
import { cachedJson, DAY_MS } from '../lib/cache.js';
import { extentToLonLatBbox, lonLatToMercator, mercatorScaleFactor, ringCentroid, type Extent } from '../lib/geo.js';
import { pointInRing } from './planning.js';
import type { GeoJSONFC } from '../lib/arcgis.js';
import type { DaRecord } from './da.js';
import { mirrorMode } from '../mirror/gate.js';
import { OVERTURE_DIR } from '../mirror/store.js';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'py', 'overture_buildings.py');
/** Storeys to metres when only the storey count is known. */
export const METRES_PER_STOREY = 3.1;

export interface Building {
  id: string;
  /** Where the footprint came from: a mapped source, or `mesh`, traced from Google's 3D meshes on a lot the sources left empty (lib/meshHeights.ts). */
  source: 'overture' | 'osm' | 'mesh';
  /** Outer rings (and holes) in lon/lat. */
  rings: number[][][];
  heightM?: number;
  /** Storeys: the source's count, or a determined application's where the source has neither height nor storeys (`da`). */
  floors?: number;
  /** The height the deck draws: measured, or storeys × 3.1 m, or read from the 3D meshes, or nothing. */
  estimatedHeightM?: number;
  /** Where the height is from: the source's measure, its storeys, Google's 3D meshes (`mesh`), a determined application's storeys (`da`), or nothing. */
  heightFrom: 'measured' | 'floors' | 'mesh' | 'da' | 'none';
  /** The application on the footprint's lot whose storeys stand in for a height, when one does (slide 07's feed). */
  da?: { pan: string; storeys: number; status: string; determined?: string; lodged?: string; address: string; types: string[] };
  name?: string;
  kind?: string;
  centroid: [number, number];
  /** What Google's 3D meshes read on a footprint whose height is the source's own, where they read one and it stands (lib/meshHeights.ts): the source's height has been checked against it. */
  meshM?: number;
  /** A source's height the deck did not take (lib/heightCheck.ts): what it said, whether it was a height or a storey count, and why it was set aside. */
  doubted?: { heightM: number; from: 'measured' | 'floors' | 'mesh'; why: string };
}

export interface BuildingsData {
  source: 'overture' | 'osm' | 'none';
  release?: string;
  buildings: Building[];
  fetchedAt: string;
  note?: string;
  /** What Google's 3D meshes added (lib/meshHeights.ts), where they were read: the heights and footprints taken from them, the meshes read and their error, and the providers they credit. */
  mesh?: { heights: number; footprints: number; meshes: number; errorM: number; credits: string[]; /** The sources' own heights the meshes were read against, and those of them the meshes contradicted and replaced. */ checked?: number; corrected?: number };
}

const run = (cmd: string, args: string[], timeoutMs: number, env: NodeJS.ProcessEnv = process.env): Promise<{ stdout: string; code: number | null }> =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, env }, (err, stdout) => {
      resolve({ stdout: String(stdout ?? ''), code: err ? ((err as any).code ?? 1) : 0 });
    });
  });

function finish(b: Omit<Building, 'estimatedHeightM' | 'heightFrom' | 'centroid'>): Building | null {
  if (!b.rings.length || b.rings[0].length < 4) return null;
  const heightFrom = b.heightM ? 'measured' : b.floors ? 'floors' : 'none';
  return {
    ...b, heightFrom,
    estimatedHeightM: b.heightM ?? (b.floors ? b.floors * METRES_PER_STOREY : undefined),
    centroid: ringCentroid(b.rings[0]),
  };
}

const geomRings = (g: any): number[][][] => {
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates;
  if (g.type === 'MultiPolygon') return g.coordinates.flat();
  return [];
};

async function fromOverture(extent: Extent, log: (m: string) => void): Promise<BuildingsData | null> {
  const probe = await run('python3', ['-c', 'import duckdb'], 20_000);
  if (probe.code !== 0) { log('  buildings: duckdb is not installed, trying OpenStreetMap'); return null; }
  const bb = extentToLonLatBbox(extent);
  const started = Date.now();
  // With MIRROR=read the script looks first in the copy the server keeps of the newest release
  // (src/mirror/daemon.ts, src/py/overture_copy.py), and reads the bucket when that has no answer.
  const env = mirrorMode() === 'read' ? { ...process.env, OVERTURE_LOCAL: OVERTURE_DIR } : process.env;
  const res = await run('python3', [SCRIPT, String(bb.west), String(bb.south), String(bb.east), String(bb.north)], 15 * 60_000, env);
  let data: any;
  try { data = JSON.parse(res.stdout); } catch { throw new Error(`Overture script gave no JSON (exit ${res.code})`); }
  if (data.error) throw new Error(`Overture: ${data.error}`);
  const buildings: Building[] = [];
  for (const r of data.buildings ?? []) {
    const b = finish({
      id: String(r.id), source: 'overture', rings: geomRings(r.geometry),
      heightM: r.height > 0 ? Number(r.height) : undefined, floors: r.floors > 0 ? Number(r.floors) : undefined,
      name: r.name || undefined, kind: [r.subtype, r.class].filter(Boolean).join(' · ') || undefined,
    });
    if (b) buildings.push(b);
  }
  log(`  buildings: ${buildings.length} from Overture ${data.release} in ${Math.round((Date.now() - started) / 1000)} s`);
  return { source: 'overture', release: String(data.release), buildings, fetchedAt: new Date().toISOString() };
}

/** What src/py/overture_buildings.py prints for one building. */
export interface OvertureRow { id: string; height: number | null; floors: number | null; class: string | null; subtype: string | null; name: string | null; geometry: unknown }

/** The box the server's own copy of Overture's buildings covers (src/py/overture_copy.py), and its release; null with none. */
export function overtureCopy(): { release: string; box: [number, number, number, number] } | null {
  try {
    const have = JSON.parse(readFileSync(join(OVERTURE_DIR, 'buildings.json'), 'utf8'));
    const box = have?.box;
    if (!Array.isArray(box) || box.length !== 4 || !box.every((v: unknown) => Number.isFinite(v)) || !have.file) return null;
    if (!existsSync(join(OVERTURE_DIR, String(have.file)))) return null;
    return { release: String(have.release), box: box as [number, number, number, number] };
  } catch { return null; }
}

/**
 * A window's buildings from the server's own copy of Overture alone, never the
 * bucket: what Loriini is given (src/dataApi.ts). Null when there is no copy
 * or it does not cover the window; throws when the copy cannot be read.
 */
export async function overtureFromCopy(bb: { west: number; south: number; east: number; north: number }): Promise<{ release: string; buildings: OvertureRow[] } | null> {
  const copy = overtureCopy();
  if (!copy) return null;
  const [w, s, e, n] = copy.box;
  if (!(bb.west >= w && bb.east <= e && bb.south >= s && bb.north <= n)) return null;
  const env = { ...process.env, OVERTURE_LOCAL: OVERTURE_DIR, OVERTURE_LOCAL_ONLY: '1' };
  const res = await run('python3', [SCRIPT, String(bb.west), String(bb.south), String(bb.east), String(bb.north)], 120_000, env);
  let data: any;
  try { data = JSON.parse(res.stdout); } catch { throw new Error(`Overture script gave no JSON (exit ${res.code})`); }
  if (data.declined) return null;
  if (data.error) throw new Error(`Overture: ${data.error}`);
  return { release: String(data.release), buildings: data.buildings ?? [] };
}

const num = (v: unknown): number | undefined => {
  const m = String(v ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** A window's side, in metres, past which OpenStreetMap's own API is not asked: its map call is the editors', for a neighbourhood and not a district. */
const OSM_API_MAX_M = 1500;

/**
 * OpenStreetMap's own API, for when no Overpass mirror answers (they refuse
 * some cloud ranges outright, every mirror at once): every element in the
 * box, its buildings shaped as Overpass's `out geom` gives them. Asked only
 * for a window a kilometre or so across, once, and cached with the rest.
 */
async function osmApiBuildings(bb: { south: number; west: number; north: number; east: number }): Promise<any[]> {
  const res = await retryFetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${bb.west},${bb.south},${bb.east},${bb.north}`, {}, { attempts: 2, timeoutMs: 90_000, label: 'OSM API' });
  if (!res.ok) throw new Error(`the OpenStreetMap API answered ${res.status}`);
  const data = await res.json() as { elements?: any[] };
  const nodes = new Map<number, { lon: number; lat: number }>();
  const ways = new Map<number, any>();
  for (const el of data.elements ?? []) {
    if (el.type === 'node') nodes.set(el.id, { lon: el.lon, lat: el.lat });
    else if (el.type === 'way') ways.set(el.id, el);
  }
  const geometry = (way: any) => (way?.nodes ?? []).map((id: number) => nodes.get(id)).filter(Boolean);
  const out: any[] = [];
  for (const el of data.elements ?? []) {
    if (el.type === 'way' && el.tags?.building) out.push({ ...el, geometry: geometry(el) });
    else if (el.type === 'relation' && el.tags?.building && el.tags?.type === 'multipolygon') {
      out.push({ ...el, members: (el.members ?? []).map((m: any) => (m.type === 'way' ? { ...m, geometry: geometry(ways.get(m.ref)) } : m)) });
    }
  }
  return out;
}

async function fromOsm(extent: Extent, log: (m: string) => void): Promise<BuildingsData> {
  const bb = extentToLonLatBbox(extent);
  const box = `${bb.south},${bb.west},${bb.north},${bb.east}`;
  let elements: any[];
  try {
    elements = (await overpassQuery(`[out:json][timeout:90];(way["building"](${box});relation["building"]["type"="multipolygon"](${box}););out geom;`, { log })).elements ?? [];
  } catch (e: any) {
    const sideM = Math.max(extent.xmax - extent.xmin, extent.ymax - extent.ymin) / mercatorScaleFactor((bb.south + bb.north) / 2);
    if (sideM > OSM_API_MAX_M) throw e;
    log(`  buildings: no Overpass mirror answered; asking OpenStreetMap's own API for the window`);
    elements = await osmApiBuildings(bb);
  }
  const buildings: Building[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const heightM = num(tags.height) ?? (num(tags['building:height']));
    const floors = num(tags['building:levels']);
    const name = tags.name || undefined;
    const kind = tags.building && tags.building !== 'yes' ? String(tags.building) : undefined;
    let rings: number[][][] = [];
    if (el.type === 'way' && Array.isArray(el.geometry)) rings = [el.geometry.map((g: any) => [g.lon, g.lat])];
    else if (el.type === 'relation') {
      for (const m of el.members ?? []) if (m.type === 'way' && m.role === 'outer' && Array.isArray(m.geometry)) rings.push(m.geometry.map((g: any) => [g.lon, g.lat]));
    }
    const b = finish({ id: `${el.type}/${el.id}`, source: 'osm', rings, heightM, floors, name, kind });
    if (b) buildings.push(b);
  }
  log(`  buildings: ${buildings.length} from OpenStreetMap`);
  return { source: 'osm', buildings, fetchedAt: new Date().toISOString() };
}

// ---- storeys from the development applications ------------------------------------
//
// Where a footprint has neither a height nor a storey count, the storeys of a
// determined application on its cadastral lot (the Online DA feed that slide
// 07 reads) stand in: what the council consented to, typed in by the
// applicant for the building as altered or as new, so a description of what
// stands or was approved to stand, not a survey. Against the North Sydney
// window's 31 footprints that carry both, the application's storeys are
// within one of the source's 84 % of the time. Only determined, unrefused
// applications count (a proposal under assessment belongs to slide 07, not
// to the built form), the latest determination on the lot speaks for it, and
// a footprint too small to be a building of the kind takes no more than three
// storeys from it, so a tower's consent does not stand on the shed beside it.

/** A footprint under this size (a garage, a kiosk) takes at most DA_SMALL_MAX_STOREYS from an application. */
export const DA_SMALL_FOOTPRINT_SQM = 60;
export const DA_SMALL_MAX_STOREYS = 3;

const bboxOf = (r: number[][]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
};

/** Ground area of a lon/lat ring in square metres. */
export function ringAreaSqm(ring: number[][]): number {
  if (ring.length < 4) return 0;
  const pts = ring.map(([lon, lat]) => lonLatToMercator({ lon, lat }));
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
  const k = mercatorScaleFactor(ringCentroid(ring)[1]);
  return Math.abs(a) / 2 / (k * k);
}

/** Whether an application's storeys may stand in for a height: determined and not refused, with a storey count and a location. */
export const daGivesStoreys = (r: DaRecord): boolean =>
  r.statusClass === 'determined' && !/refus/i.test(r.status) && (r.storeys ?? 0) >= 1 && r.lon !== undefined && r.lat !== undefined;

/**
 * The buildings with the storeys of a determined application on their lot
 * where the source gave neither a height nor a storey count; the rest as
 * they were. Pure: the cache holds the source's answer, this is applied on
 * the way out, once the applications are known.
 */
export function withDaStoreys(data: BuildingsData, lots: GeoJSONFC, applications: DaRecord[]): BuildingsData {
  const candidates = applications.filter(daGivesStoreys);
  if (!candidates.length || !data.buildings.some((b) => !b.estimatedHeightM)) return data;
  const lotRings = lots.features.flatMap((f) => geomRings(f.geometry)).filter((r) => r.length >= 4).map((r) => ({ r, bb: bboxOf(r) }));
  const lotOf = (x: number, y: number) => lotRings.findIndex(({ r, bb }) => x >= bb[0] && x <= bb[2] && y >= bb[1] && y <= bb[3] && pointInRing(x, y, r));
  const byLot = new Map<number, DaRecord[]>();
  for (const r of candidates) {
    const i = lotOf(r.lon!, r.lat!);
    if (i >= 0) (byLot.get(i) ?? byLot.set(i, []).get(i)!).push(r);
  }
  if (!byLot.size) return data;
  // the latest determination on the lot speaks for it
  const when = (r: DaRecord) => r.determined ?? r.lodged ?? '';
  const buildings = data.buildings.map((b): Building => {
    if (b.estimatedHeightM) return b;
    const i = lotOf(b.centroid[0], b.centroid[1]);
    const rs = i >= 0 ? byLot.get(i) : undefined;
    if (!rs) return b;
    const r = [...rs].sort((p, q) => when(q).localeCompare(when(p)))[0];
    const storeys = Math.round(r.storeys!);
    if (storeys > DA_SMALL_MAX_STOREYS && ringAreaSqm(b.rings[0]) < DA_SMALL_FOOTPRINT_SQM) return b;
    return {
      ...b, floors: storeys, estimatedHeightM: storeys * METRES_PER_STOREY, heightFrom: 'da',
      da: { pan: r.pan, storeys, status: r.status, determined: r.determined, lodged: r.lodged, address: r.address, types: r.developmentTypes },
    };
  });
  return { ...data, buildings };
}

/**
 * The primary source's footprints, filled in from a supplement where the
 * primary is silent: a supplement building whose centroid stands inside no
 * primary footprint joins, and a primary footprint with no height at all
 * takes the height or storeys of a supplement building whose centroid it
 * holds, and one with no kind takes the kind (OpenStreetMap's building tag:
 * office, apartments, retail…) of a supplement building it holds, which
 * says what floor height a height read later is divided by. Nothing of the
 * primary's own is replaced. Pure, so the filling is tested without a network.
 */
export function mergeBuildings(primary: BuildingsData, supplement: BuildingsData): BuildingsData {
  if (!supplement.buildings.length || !primary.buildings.length) return primary.buildings.length ? primary : supplement;
  const prim = primary.buildings.map((b) => ({ b, bb: bboxOf(b.rings[0]) }));
  const hostOf = (x: number, y: number) =>
    prim.find(({ b, bb }) => x >= bb[0] && x <= bb[2] && y >= bb[1] && y <= bb[3] && pointInRing(x, y, b.rings[0]))?.b;
  const added: Building[] = [];
  const donors = new Map<string, Building>();
  const kinds = new Map<string, string>();
  for (const sb of supplement.buildings) {
    const host = hostOf(sb.centroid[0], sb.centroid[1]);
    if (!host) { added.push(sb); continue; }
    if (!host.estimatedHeightM && sb.estimatedHeightM && !donors.has(host.id)) donors.set(host.id, sb);
    if (!host.kind && sb.kind && !kinds.has(host.id)) kinds.set(host.id, sb.kind);
  }
  if (!added.length && !donors.size && !kinds.size) return primary;
  const buildings = primary.buildings
    .map((b): Building => {
      const d = donors.get(b.id), k = kinds.get(b.id);
      const withKind = k ? { ...b, kind: k } : b;
      return d ? { ...withKind, heightM: d.heightM, floors: d.floors, estimatedHeightM: d.estimatedHeightM, heightFrom: d.heightFrom } : withKind;
    })
    .concat(added);
  const word = supplement.source === 'osm' ? 'OpenStreetMap' : supplement.source;
  return { ...primary, buildings, note: [primary.note, `${added.length} footprints and ${donors.size} heights from ${word}`].filter(Boolean).join('; ') };
}

/** Every building footprint touching the extent, with what is known of its height. */
export async function fetchBuildings(extent: Extent, log: (m: string) => void = () => {}): Promise<BuildingsData> {
  const key = ['xmin', 'ymin', 'xmax', 'ymax'].map((k) => Math.round(extent[k as keyof Extent])).join('_');
  // The sources are cached apart and merged on the way out, so an Overpass
  // outage costs one run its fill and is retried on the next, while
  // Overture's answer keeps serving from the volume; a failure is never
  // cached, where a cached outage drew every sheet of this window without
  // buildings for a month, and said nothing after the first.
  let overture: BuildingsData | null = null;
  let overtureFailed: unknown;
  try {
    overture = await cachedJson('buildings-overture', key, 30 * DAY_MS, async (): Promise<BuildingsData> => {
      const o = await fromOverture(extent, log);
      if (!o?.buildings.length) throw new Error(o ? 'Overture gave no buildings here' : 'duckdb is not installed');
      return o;
    });
  } catch (e: any) {
    overtureFailed = e;
    log(`  WARN Overture buildings failed: ${e?.message ?? e}; trying OpenStreetMap`);
  }
  let osm: BuildingsData | null = null;
  try {
    osm = await cachedJson('buildings-osm', key, 30 * DAY_MS, () => fromOsm(extent, log));
  } catch (e: any) {
    log(`  WARN OpenStreetMap buildings${overture ? ' supplement' : ''} failed: ${e?.message ?? e}${overture ? '; Overture alone' : ''}`);
    // Neither source answered: a failure, so the pipeline's soft call records the
    // buildings NOT AVAILABLE and the sheets say so, rather than a window drawn
    // with no buildings and no word. The cause is OpenStreetMap's failure, which
    // names the servers that did not answer.
    if (!overture) {
      throw new Error(`no building source answered: Overture ${(overtureFailed as Error)?.message ?? overtureFailed}; OpenStreetMap ${e?.message ?? e}`, { cause: e });
    }
  }
  const data: BuildingsData = overture && osm ? mergeBuildings(overture, osm) : (overture ?? osm)!;
  if (overture && osm && data.note) log(`  buildings: ${data.note}`);
  // the centroid is recomputed on the way out, so a cache written before the centroid arithmetic was fixed still reads right
  return { ...data, buildings: data.buildings.map((b) => ({ ...b, centroid: ringCentroid(b.rings[0]) })) };
}
