// Bus stops from TfNSW. Authoritative and reliable, unlike the shared public
// Overpass servers. First from the server's own list of the State's bus
// stops, built weekly from TfNSW's complete GTFS timetable
// (src/mirror/busStops.ts); where that is missing or more than three weeks
// old, from the Trip Planner API (requires TFNSW_API_KEY from
// opendata.transport.nsw.gov.au, free registration).

import { readFileSync, statSync } from 'node:fs';
import type { Extent } from '../lib/geo.js';
import { mercatorToLonLat } from '../lib/geo.js';
import { retryFetch } from '../lib/http.js';
import { record } from '../lib/provenance.js';
import { BUS_STOPS_FILE } from '../mirror/busStops.js';

const COORD_API = 'https://api.transport.nsw.gov.au/v1/tp/coord';

export interface BusStop { name?: string; lon: number; lat: number; id?: string }

async function coordRequest(lon: number, lat: number, radiusM: number, apiKey: string): Promise<any[]> {
  const params = new URLSearchParams({
    outputFormat: 'rapidJSON',
    coord: `${lon}:${lat}:EPSG:4326`,
    coordOutputFormat: 'EPSG:4326',
    inclFilter: '1',
    type_1: 'BUS_POINT',
    radius_1: String(radiusM),
    version: '10.2.1.42',
  });
  const res = await retryFetch(`${COORD_API}?${params}`, {
    headers: { Authorization: `apikey ${apiKey}` },
  }, { attempts: 4, timeoutMs: 45_000, label: 'TfNSW coord' });
  if (!res.ok) throw new Error(`TfNSW coord API HTTP ${res.status}`);
  const data = await res.json();
  return data.locations ?? [];
}

// ---- the server's own list -------------------------------------------------------

const DAY = 86_400_000;
/** Older than this, the kept list is not read (a week between refreshes, two missed forgiven). */
const LOCAL_MAX_DAYS = Number(process.env.BUS_STOPS_MAX_AGE_DAYS) > 0 ? Number(process.env.BUS_STOPS_MAX_AGE_DAYS) : 21;
const GRID = 0.01;   // degrees: about a kilometre, so a sheet's window reads a few dozen cells

interface Kept { mtimeMs: number; builtAt: string; feedDate?: string; grid: Map<string, BusStop[]> }
let kept: Kept | null = null;
const cellKey = (lon: number, lat: number) => `${Math.floor(lon / GRID)},${Math.floor(lat / GRID)}`;

/** The kept list, read again whenever the file on disk changes; null when there is none or it is too old. */
function keptList(): Kept | null {
  let st;
  try { st = statSync(BUS_STOPS_FILE); } catch { return null; }
  if (Date.now() - st.mtimeMs > LOCAL_MAX_DAYS * DAY) return null;
  if (kept?.mtimeMs === st.mtimeMs) return kept;
  try {
    const d = JSON.parse(readFileSync(BUS_STOPS_FILE, 'utf8')) as { builtAt?: string; feedDate?: string; stops?: [string, string, number, number][] };
    if (!Array.isArray(d.stops) || d.stops.length < 1000) return null;
    const grid = new Map<string, BusStop[]>();
    for (const [id, name, lon, lat] of d.stops) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      const k = cellKey(lon, lat);
      const list = grid.get(k) ?? [];
      list.push({ id, name, lon, lat });
      grid.set(k, list);
    }
    kept = { mtimeMs: st.mtimeMs, builtAt: d.builtAt ?? new Date(st.mtimeMs).toISOString(), feedDate: d.feedDate, grid };
    return kept;
  } catch { return null; }
}

/** Can bus stops be had at all: the kept list, or a key for the API. */
export function busStopsAvailable(apiKey = process.env.TFNSW_API_KEY): boolean {
  return Boolean(apiKey?.trim()) || keptList() !== null;
}

/** The kept stops in the extent and 150 m around it, as the API's four circles reach; null when there is no list. */
export function keptBusStops(extent: Extent): BusStop[] | null {
  const k = keptList();
  if (!k) return null;
  const a = mercatorToLonLat({ x: extent.xmin, y: extent.ymin }), b = mercatorToLonLat({ x: extent.xmax, y: extent.ymax });
  const dLat = 150 / 111_320, dLon = dLat / Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const minx = a.lon - dLon, maxx = b.lon + dLon, miny = a.lat - dLat, maxy = b.lat + dLat;
  const out: BusStop[] = [];
  for (let i = Math.floor(minx / GRID); i <= Math.floor(maxx / GRID); i++) {
    for (let j = Math.floor(miny / GRID); j <= Math.floor(maxy / GRID); j++) {
      for (const s of k.grid.get(`${i},${j}`) ?? []) if (s.lon >= minx && s.lon <= maxx && s.lat >= miny && s.lat <= maxy) out.push(s);
    }
  }
  record({ sourceId: 'transit', label: 'Bus stops', origin: 'local-verified', asOf: k.builtAt, sourceCurrency: k.feedDate, host: 'opendata.transport.nsw.gov.au' });
  return out;
}

/**
 * All bus stops in the extent: from the kept list when there is one, else via a 2×2 grid of radius queries (the
 * coord API caps result counts), dedupe by stop id, then cluster stands and
 * platforms of the same stop (≤30 m apart) into one symbol.
 */
export async function fetchBusStopsTfnsw(extent: Extent, apiKey?: string): Promise<BusStop[]> {
  const local = keptBusStops(extent);
  if (local) return cluster(local);
  if (!apiKey?.trim()) throw new Error('no kept bus stops on this server and no TFNSW_API_KEY');
  const cx = (extent.xmin + extent.xmax) / 2;
  const cy = (extent.ymin + extent.ymax) / 2;
  const qw = (extent.xmax - extent.xmin) / 4;
  const qh = (extent.ymax - extent.ymin) / 4;
  const radius = Math.ceil(Math.hypot(qw, qh)) + 150;
  const centers = [
    { x: cx - qw, y: cy - qh }, { x: cx + qw, y: cy - qh },
    { x: cx - qw, y: cy + qh }, { x: cx + qw, y: cy + qh },
  ];

  const byId = new Map<string, BusStop>();
  for (const c of centers) {
    const ll = mercatorToLonLat(c);
    const locations = await coordRequest(ll.lon, ll.lat, radius, apiKey);
    for (const l of locations) {
      const [lat, lon] = l.coord ?? [];
      if (lat == null) continue;
      byId.set(String(l.id ?? `${lat},${lon}`), { name: l.name, lon, lat });
    }
  }
  return cluster([...byId.values()]);
}

/** Greedy 30 m clustering (platforms and stands of one interchange -> one B), by stop id order. */
function cluster(stops: BusStop[]): BusStop[] {
  const clustered: BusStop[] = [];
  const used = new Array(stops.length).fill(false);
  const M = 111_320; // meters per degree, near enough at Sydney latitudes
  for (let i = 0; i < stops.length; i++) {
    if (used[i]) continue;
    const group = [stops[i]];
    used[i] = true;
    for (let j = i + 1; j < stops.length; j++) {
      if (used[j]) continue;
      const dx = (stops[j].lon - stops[i].lon) * M * Math.cos((stops[i].lat * Math.PI) / 180);
      const dy = (stops[j].lat - stops[i].lat) * M;
      if (Math.hypot(dx, dy) < 30) { group.push(stops[j]); used[j] = true; }
    }
    clustered.push({
      name: group[0].name,
      lon: group.reduce((s, p) => s + p.lon, 0) / group.length,
      lat: group.reduce((s, p) => s + p.lat, 0) / group.length,
    });
  }
  return clustered;
}
