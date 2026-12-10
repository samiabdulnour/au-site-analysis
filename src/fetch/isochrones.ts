// Walking isochrones (5 & 10 min ≈ 400 m & 800 m) and journeys from Valhalla:
// the server's own, where there is one and it holds the place asked about,
// and the public server otherwise.
//
// The server's own (VALHALLA_LOCAL, e.g. http://valhalla-nsw:8002, written to
// the deploy's environment by deploy/ensure-valhalla.sh once it answers) is
// built from the NSW extract of OpenStreetMap with the same elevation tiles,
// country rules and default speeds as the public one, and its catchments were
// the same to a tenth of a hectare at five of six places tried across the
// State. It is asked first: it answers in hundredths of a second, with no
// fair-use limit and no outage of somebody else's to wait out.
//
// It holds only its extract. Asked about Melbourne it does not refuse: it
// answers a catchment of two hectares from the few long ways that cross the
// border, which is not the truth. So it is asked only about points inside
// VALHALLA_LOCAL_BBOX ("south,west,north,east"; NSW's box unless set), and a
// catchment too small to be one is not believed until the public server has
// been asked. Anything it cannot answer goes to the public server as before.

import type { LonLat } from '../lib/geo.js';
import { retryFetch } from '../lib/http.js';

const PUBLIC = 'https://valhalla1.openstreetmap.de';
/** NSW with its border towns: what deploy/setup-valhalla.sh builds. */
const NSW_BOX = { south: -37.6, west: 140.9, north: -28.1, east: 153.7 };

export interface Isochrone { minutes: number; rings: [number, number][][] }

/** The server's own Valhalla, or null when there is none. */
export function localBase(): string | null {
  const url = process.env.VALHALLA_LOCAL?.trim().replace(/\/+$/, '');
  return url ? url : null;
}

function localBox(): { south: number; west: number; north: number; east: number } {
  const m = process.env.VALHALLA_LOCAL_BBOX?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return NSW_BOX;
  const [south, west, north, east] = m.slice(1, 5).map(Number);
  return south < north && west < east ? { south, west, north, east } : NSW_BOX;
}

/** Whether the server's own Valhalla is to be asked about these points: there is one, and all of them are in its box. */
export function asksLocal(points: LonLat[]): boolean {
  if (!localBase()) return false;
  const b = localBox();
  return points.every((p) => p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east);
}

/**
 * One request to Valhalla, as JSON, or null when neither server gave an answer
 * the caller can use. The server's own is asked first where it may be (once,
 * briefly: the public one is the patience), and `usable` says whether what it
 * answered is believed. An answer of its own that was not believed is still
 * better than none, and is returned when the public server has nothing.
 */
async function ask(endpoint: 'isochrone' | 'route', req: object, points: LonLat[], opts: { attempts: number; label: string }, usable: (data: any) => boolean): Promise<{ data: any; from: 'local' | 'public' } | null> {
  const query = `${endpoint}?json=${encodeURIComponent(JSON.stringify(req))}`;
  let doubted: any = null;
  const local = localBase();
  if (local && asksLocal(points)) {
    try {
      const res = await retryFetch(`${local}/${query}`, {}, { attempts: 1, timeoutMs: 20_000, label: `${opts.label} (local)` });
      if (res.ok) {
        const data = await res.json();
        if (usable(data)) return { data, from: 'local' };
        doubted = data;
      }
    } catch { /* down, rebuilding or slow: the public server is asked */ }
  }
  try {
    const res = await retryFetch(`${PUBLIC}/${query}`, {}, { attempts: opts.attempts, timeoutMs: 60_000, label: opts.label });
    if (res.ok) return { data: await res.json(), from: 'public' };
    if (doubted) return { data: doubted, from: 'local' };
    if (endpoint === 'isochrone') throw new Error(`Valhalla HTTP ${res.status}`);
    return null;
  } catch (e) {
    if (doubted) return { data: doubted, from: 'local' };
    throw e;
  }
}

function contours(data: any): Isochrone[] {
  const out: Isochrone[] = [];
  for (const f of data?.features ?? []) {
    const minutes = f.properties?.contour;
    if (f.geometry?.type === 'Polygon') out.push({ minutes, rings: f.geometry.coordinates });
    else if (f.geometry?.type === 'MultiPolygon')
      out.push({ minutes, rings: f.geometry.coordinates.flat() });
  }
  return out.sort((a, b) => a.minutes - b.minutes);
}

/** A ring's area in hectares, near enough for telling a catchment from a scrap. */
function hectares(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((n, p) => n + p[1], 0) / ring.length;
  const kx = Math.cos(lat0 * Math.PI / 180) * 111_320, ky = 110_540;
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    twice += a[0] * kx * b[1] * ky - b[0] * kx * a[1] * ky;
  }
  return Math.abs(twice) / 2 / 10_000;
}

/**
 * Whether a catchment is one. Ten minutes along a single road and back is some
 * ten hectares; half a hectare a minute is well under anything walked, and
 * well over the scrap the server's own answers for a place it does not hold.
 */
export function plausibleCatchment(data: any): boolean {
  const all = contours(data);
  const widest = all[all.length - 1];
  if (!widest || !(widest.minutes > 0)) return false;
  return Math.max(0, ...widest.rings.map(hectares)) >= widest.minutes * 0.5;
}

export async function fetchIsochrones(center: LonLat, minutes: number[] = [5, 10]): Promise<Isochrone[]> {
  const req = {
    locations: [{ lat: center.lat, lon: center.lon }],
    costing: 'pedestrian',
    contours: minutes.map((time) => ({ time })),
    polygons: true,
  };
  const got = await ask('isochrone', req, [center], { attempts: 4, label: 'isochrones' }, plausibleCatchment);
  return contours(got?.data);
}

/** Whether a route answer carries a route. */
const hasTrip = (data: any): boolean => Boolean(data?.trip?.summary);

/** A journey's time and length by one costing (auto, bicycle, pedestrian), from the router; null where it does not answer. */
export interface RouteSummary { minutes: number; km: number }
/** A route's line: the router's encoded polyline (precision 6) as lon/lat. */
export function decodePolyline6(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => { let result = 0, shift = 0, b: number; do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20); return result & 1 ? ~(result >> 1) : result >> 1; };
  while (i < str.length) { lat += next(); lon += next(); out.push([lon / 1e6, lat / 1e6]); }
  return out;
}

/** The route itself, with its line, for drawing: null where the router finds none. */
export async function fetchRouteLine(from: LonLat, to: LonLat, costing: 'auto' | 'bicycle' | 'pedestrian'): Promise<(RouteSummary & { coords: [number, number][] }) | null> {
  const req = { locations: [{ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }], costing, units: 'kilometers' };
  const data = (await ask('route', req, [from, to], { attempts: 3, label: `route ${costing}` }, hasTrip))?.data;
  const sum = data?.trip?.summary, shape = data?.trip?.legs?.[0]?.shape;
  if (!sum || typeof shape !== 'string') return null;
  return { minutes: Math.round(sum.time / 60), km: Math.round(sum.length * 10) / 10, coords: decodePolyline6(shape) };
}

export async function fetchRoute(from: LonLat, to: LonLat, costing: 'auto' | 'bicycle' | 'pedestrian'): Promise<RouteSummary | null> {
  const req = { locations: [{ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }], costing, units: 'kilometers' };
  const data = (await ask('route', req, [from, to], { attempts: 3, label: `route ${costing}` }, hasTrip))?.data;
  const sum = data?.trip?.summary;
  return sum ? { minutes: Math.round(sum.time / 60), km: Math.round(sum.length * 10) / 10 } : null;
}
