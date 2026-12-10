// Loriini reads the copies: /api/data.
//
// Loriini draws these sheets' styles into Archicad, and reads the same public
// services to do it: the NSW layers, OpenStreetMap through Overpass, Valhalla
// for the walking catchments, Overture for the buildings. This server holds
// its own of every one of them (src/mirror/, the local Overpass and Valhalla,
// the copy of Overture's buildings), and here it lends them out: to Loriini
// alone, and only what it holds.
//
//   GET  /api/data             what there is to ask: the layers copied, each with its date; whether
//                              the Overpass, the Valhalla and the buildings are here
//   POST /api/data/layer       {"layer": url, "query": LocalQuery}: a question src/mirror/read.ts answers
//   POST /api/data/overpass    data=<Overpass QL>: the local Overpass's answer, as it gave it
//   GET  /api/data/isochrone   ?json=<a Valhalla isochrone request>: the local Valhalla's answer
//   GET  /api/data/buildings   ?west=&south=&east=&north=: Overture's buildings from the copy
//
// Who may ask: a Loriini holding a lease its licence service gave and that is
// in force (src/lib/loriiniLease.ts), sent as `Authorization: Loriini-Lease
// <lease>`. 1200 requests in ten minutes and six at once a licence; a 429 past
// either, with Retry-After.
//
// What it is told:
//   200  the answer
//   404  {"declined": why}: nothing here can answer this one, and Loriini asks the public service
//        itself. No copy of the layer, or one past the age a drawing would read it at; a question
//        the copy cannot read; more than 20,000 features; a place outside what is held here; a box
//        larger than is lent out; an answer the local server gave up on part-way.
//   503  {"error"}: the local service is not set up here, or did not answer. Loriini stops asking
//        this server for the rest of its run.
//   400 a request that is not one; 401 no lease in force; 429 too many.
//
// It never goes to a public service on Loriini's behalf: that is Loriini's own
// to do, from its own address, as it did before this server lent anything.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkLease, leaseFromHeader, type Lease } from './lib/loriiniLease.js';
import { ageDays, dated, mirrorMode, noteForCopier, readLimitDays } from './mirror/gate.js';
import { answerFrom, boxCount, type LocalQuery } from './mirror/read.js';
import { layerKey, listCopies, openCopy } from './mirror/store.js';
import { describeSource, maxAgeDays as sourceMaxAgeDays } from './lib/provenance.js';
import { localCoverage, queryBbox, USER_AGENT, within } from './lib/http.js';
import { checkOverpass } from './lib/validate.js';
import { asksLocal, localBase as localValhalla, plausibleCatchment } from './fetch/isochrones.js';
import { overtureCopy, overtureFromCopy } from './fetch/buildings.js';

/** The most features one answer carries; past it the question is declined, not cut short. */
export const MAX_FEATURES = 20_000;
/** A request's body: a layer query or an Overpass query. */
const MAX_BODY = 100_000;
/** The widest box, in degrees each way, the buildings are lent for (some 5 km) and the Overpass asked about (some 25 km). */
export const BUILDINGS_SIDE = 0.05;
export const OVERPASS_SIDE = 0.25;
/** The longest an Overpass query may ask the local server to work, in seconds. */
const OVERPASS_TIMEOUT = 180;
/** Overture's copy is read by a Python process each time: two at once, the rest wait. */
const BUILDINGS_AT_ONCE = 2;

const positive = (v: string | undefined, d: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : d; };
const perTenMinutes = () => positive(process.env.LORIINI_DATA_PER_TEN_MINUTES, 1200);
const atOnce = () => positive(process.env.LORIINI_DATA_IN_FLIGHT, 6);
const WINDOW_MS = 10 * 60_000;

// ---- replies ---------------------------------------------------------------------

/** What was answered, for the log line. */
interface Told { code: number; why?: string }

function send(res: ServerResponse, told: Told, code: number, body: unknown, headers: Record<string, string> = {}): void {
  told.code = code;
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const declined = (res: ServerResponse, told: Told, why: string) => { told.why = why; send(res, told, 404, { declined: why }); };
const unavailable = (res: ServerResponse, told: Told, why: string) => { told.why = why; send(res, told, 503, { error: why }); };
const bad = (res: ServerResponse, told: Told, why: string) => { told.why = why; send(res, told, 400, { error: why }); };

function readBody(req: IncomingMessage, cap: number): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on('data', (c: Buffer) => { n += c.length; if (n > cap) { resolve(null); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

// ---- how much a licence may ask ---------------------------------------------------

const spent = new Map<number, { count: number; resetAt: number }>();
const inFlight = new Map<number, number>();

/** Seconds to wait before asking again, or 0 when this request may go ahead (and is counted). */
function waitFor(serial: number): number {
  const now = Date.now();
  let b = spent.get(serial);
  if (!b || now > b.resetAt) { b = { count: 0, resetAt: now + WINDOW_MS }; spent.set(serial, b); }
  if (b.count >= perTenMinutes()) return Math.max(1, Math.ceil((b.resetAt - now) / 1000));
  if ((inFlight.get(serial) ?? 0) >= atOnce()) return 1;
  b.count += 1;
  return 0;
}

/** Forget every licence's count: for tests. */
export function resetDataLimits(): void { spent.clear(); inFlight.clear(); }

// ---- what a layer question is -----------------------------------------------------

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, fallback?: string): string | null =>
  v === undefined && fallback !== undefined ? fallback : typeof v === 'string' && v.length <= 4000 ? v : null;

/** The query as src/mirror/read.ts takes it, or why it is not one. */
export function toLocalQuery(q: any): LocalQuery | string {
  if (!q || typeof q !== 'object') return 'no query';
  switch (q.kind) {
    case 'extent': {
      const e = q.extent;
      if (!e || ![e.xmin, e.ymin, e.xmax, e.ymax].every(finite) || e.xmin > e.xmax || e.ymin > e.ymax) return 'an extent needs xmin, ymin, xmax and ymax in Web Mercator';
      const where = text(q.where, '1=1'), outFields = text(q.outFields, '*');
      if (where === null || outFields === null) return 'where and outFields are text';
      let extra: Record<string, string> | undefined;
      if (q.extra !== undefined) {
        if (!q.extra || typeof q.extra !== 'object' || Array.isArray(q.extra) || Object.keys(q.extra).length > 10) return 'extra is an object of parameters';
        extra = {};
        for (const [k, v] of Object.entries(q.extra)) {
          if (typeof v !== 'string' && !finite(v)) return 'extra is an object of parameters';
          extra[k] = String(v);
        }
      }
      return { kind: 'extent', extent: { xmin: e.xmin, ymin: e.ymin, xmax: e.xmax, ymax: e.ymax }, where, outFields, ...(extra ? { extra } : {}) };
    }
    case 'point': {
      const p = q.point, outFields = text(q.outFields, '*');
      if (!p || !finite(p.x) || !finite(p.y)) return 'a point needs x and y in Web Mercator';
      if (outFields === null) return 'outFields is text';
      return { kind: 'point', point: { x: p.x, y: p.y }, outFields };
    }
    case 'multipoint': {
      const outFields = text(q.outFields, '*');
      if (!Array.isArray(q.points) || !q.points.length || q.points.length > 1000
        || !q.points.every((p: unknown) => Array.isArray(p) && p.length >= 2 && finite(p[0]) && finite(p[1]))) return 'points are one to a thousand [lon, lat]';
      if (outFields === null) return 'outFields is text';
      return { kind: 'multipoint', points: q.points.map((p: number[]) => [p[0], p[1]]), outFields };
    }
    case 'where': {
      const where = text(q.where), outFields = text(q.outFields, '*');
      if (!where || outFields === null) return 'a clause is asked with where';
      if (q.limit !== undefined && !(Number.isInteger(q.limit) && q.limit > 0)) return 'limit is a whole number';
      return { kind: 'where', where, outFields, ...(q.limit ? { limit: q.limit } : {}) };
    }
    case 'count': {
      const where = text(q.where);
      if (!where) return 'a count is asked with where';
      return { kind: 'count', where };
    }
    default: return 'kind is extent, point, multipoint, where or count';
  }
}

/** The layer as it was named, if it is a layer's address at all. */
function layerOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 500) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? v.replace(/\/query\/?$/i, '') : null;
  } catch { return null; }
}

/** The days a copy of this layer is lent for: as long as a drawing here reads it first (src/mirror/gate.ts). */
const lendDays = (layerUrl: string) => readLimitDays(layerUrl, sourceMaxAgeDays(describeSource(layerUrl).sourceId));
const day = (copyDate: string) => copyDate.slice(0, 10);

// ---- what there is ----------------------------------------------------------------

let listed: { at: number; layers: { url: string; asOf: string }[] } | null = null;

/** The copies that may be lent now, each once; looked at again every five minutes. */
function lendable(): { url: string; asOf: string }[] {
  if (mirrorMode() === 'off') return [];
  if (listed && Date.now() - listed.at < 5 * 60_000) return listed.layers;
  const seen = new Set<string>();
  const layers: { url: string; asOf: string }[] = [];
  for (const m of listCopies()) {
    const url = layerKey(m.url);
    if (seen.has(url) || (Date.now() - m.completedAt!) / 86_400_000 > lendDays(m.url)) continue;
    seen.add(url);
    layers.push({ url, asOf: day(new Date(m.completedAt!).toISOString()) });
  }
  layers.sort((a, b) => a.url.localeCompare(b.url));
  listed = { at: Date.now(), layers };
  return layers;
}

/** Forget the list of copies, so the next GET /api/data looks at the disk again: for tests. */
export function forgetLendable(): void { listed = null; }

// ---- the endpoints ----------------------------------------------------------------

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL, told: Told) => Promise<void> | void;

function capabilities(_req: IncomingMessage, res: ServerResponse, _url: URL, told: Told): void {
  const copy = overtureCopy();
  send(res, told, 200, {
    version: 1,
    layers: lendable(),
    overpass: Boolean(process.env.OVERPASS_LOCAL?.trim()),
    isochrones: Boolean(localValhalla()),
    buildings: copy ? { release: copy.release } : null,
    limits: { features: MAX_FEATURES, buildingsSide: BUILDINGS_SIDE, overpassSide: OVERPASS_SIDE, perTenMinutes: perTenMinutes(), atOnce: atOnce() },
  });
}

async function layer(req: IncomingMessage, res: ServerResponse, _url: URL, told: Told): Promise<void> {
  const body = await readBody(req, MAX_BODY);
  if (body === null) return bad(res, told, 'the request is too large');
  let asked: any;
  try { asked = JSON.parse(body || '{}'); } catch { return bad(res, told, 'the request is not JSON'); }
  const layerUrl = layerOf(asked?.layer);
  if (!layerUrl) return bad(res, told, 'layer is the address of a layer');
  const query = toLocalQuery(asked?.query);
  if (typeof query === 'string') return bad(res, told, query);

  if (mirrorMode() === 'off') return declined(res, told, 'this server keeps no copies of the map layers');
  const copy = openCopy(layerUrl);
  // Noted for the copier, as the drawings' own layers are, when it is a layer on a host already copied from.
  if (!copy) return declined(res, told, noteForCopier(layerUrl) ? 'there is no copy of this layer here yet; it is noted, to be copied' : 'there is no copy of this layer here');
  const age = ageDays(copy), limit = lendDays(layerUrl);
  if (age > limit) return declined(res, told, `the copy is ${Math.floor(age)} days old, and a copy of this layer is read for ${limit}`);
  // Counted off the index before a shape is read: a box over a whole city of contours is not built only to be refused.
  if (query.kind === 'extent' && boxCount(copy, query.extent) > MAX_FEATURES) return declined(res, told, `more than ${MAX_FEATURES} features in the box`);
  const answer = answerFrom(copy, query);
  if (answer === null) return declined(res, told, 'the copy cannot answer this question');
  const asOf = day(dated(copy));
  if (typeof answer === 'number') return send(res, told, 200, { count: answer, asOf });
  if (answer.features.length > MAX_FEATURES) return declined(res, told, `more than ${MAX_FEATURES} features`);
  send(res, told, 200, { ...answer, asOf });
}

/** The query with any [timeout:N] over the cap brought down to it. */
const capTimeout = (q: string) => q.replace(/\[timeout:(\d+)\]/gi, (all, n) => (Number(n) > OVERPASS_TIMEOUT ? `[timeout:${OVERPASS_TIMEOUT}]` : all));

async function overpass(req: IncomingMessage, res: ServerResponse, _url: URL, told: Told): Promise<void> {
  const body = await readBody(req, MAX_BODY);
  if (body === null) return bad(res, told, 'the request is too large');
  const local = process.env.OVERPASS_LOCAL?.trim();
  if (!local) return unavailable(res, told, 'this server has no Overpass of its own');
  const query = new URLSearchParams(body).get('data');
  if (!query) return bad(res, told, 'no query: send data=<Overpass QL>, as to Overpass');
  if (!/\[out:json\]/i.test(query)) return bad(res, told, 'ask for [out:json]');
  const box = queryBbox(query);
  if (!box) return declined(res, told, 'the query names no box (south,west,north,east) to know it is one this Overpass holds');
  if (box.north - box.south > OVERPASS_SIDE || box.east - box.west > OVERPASS_SIDE) return declined(res, told, `the box is more than ${OVERPASS_SIDE} degrees across`);
  const coverage = localCoverage();
  if (coverage && !within(box, coverage)) return declined(res, told, 'the box is outside the extract this Overpass holds');

  let got: Response;
  try {
    got = await fetch(local, {
      method: 'POST', headers: { 'User-Agent': USER_AGENT }, body: new URLSearchParams({ data: capTimeout(query) }),
      signal: AbortSignal.timeout((OVERPASS_TIMEOUT + 15) * 1000),
    });
  } catch (e: any) {
    return unavailable(res, told, `the local Overpass did not answer: ${e?.name === 'TimeoutError' ? 'timed out' : e?.cause?.code ?? e?.message ?? e}`);
  }
  const answer = await got.text().catch(() => '');
  // A query the server could not read is the query's fault, wherever it is sent.
  if (got.status === 400) return bad(res, told, `Overpass could not read the query: ${answer.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)}`);
  if (!got.ok) return unavailable(res, told, `the local Overpass answered HTTP ${got.status}`);
  if (!answer.trimStart().startsWith('{')) return unavailable(res, told, 'the local Overpass did not answer JSON');
  let data: any;
  try { data = JSON.parse(answer); } catch { return unavailable(res, told, 'the local Overpass answered broken JSON'); }
  // Gave up part-way: never lent, since half a town's buildings reads as the whole of it.
  const fault = checkOverpass(data);
  if (fault) return /gave up/.test(fault) ? declined(res, told, fault) : unavailable(res, told, fault);
  // Outside its extract a local Overpass answers empty, not no; with its extract unknown, an empty answer is not one.
  if (!coverage && !data.elements.length) return declined(res, told, 'the local Overpass answered empty, and what its extract covers is not known');
  send(res, told, 200, answer);
}

const COSTINGS = new Set(['pedestrian', 'bicycle', 'auto']);

async function isochrone(_req: IncomingMessage, res: ServerResponse, url: URL, told: Told): Promise<void> {
  const raw = url.searchParams.get('json');
  if (!raw || raw.length > 4000) return bad(res, told, 'send json=<a Valhalla isochrone request>');
  let r: any;
  try { r = JSON.parse(raw); } catch { return bad(res, told, 'json is not JSON'); }
  const at = Array.isArray(r?.locations) && r.locations.length === 1 ? r.locations[0] : null;
  if (!at || !finite(at.lat) || !finite(at.lon)) return bad(res, told, 'one location, with lat and lon');
  if (!COSTINGS.has(r.costing)) return bad(res, told, 'costing is pedestrian, bicycle or auto');
  if (!Array.isArray(r.contours) || !r.contours.length || r.contours.length > 4
    || !r.contours.every((c: any) => finite(c?.time) && c.time > 0 && c.time <= 60)) return bad(res, told, 'one to four contours, each a time of up to 60 minutes');
  const base = localValhalla();
  if (!base) return unavailable(res, told, 'this server has no Valhalla of its own');
  if (!asksLocal([{ lon: at.lon, lat: at.lat }])) return declined(res, told, 'the place is outside what this Valhalla holds');
  const clean: Record<string, unknown> = {
    locations: [{ lat: at.lat, lon: at.lon }], costing: r.costing,
    contours: r.contours.map((c: any) => ({ time: c.time })), polygons: r.polygons === true,
  };
  if (finite(r.denoise) && r.denoise >= 0 && r.denoise <= 1) clean.denoise = r.denoise;
  if (finite(r.generalize) && r.generalize >= 0) clean.generalize = r.generalize;

  let got: Response;
  try {
    got = await fetch(`${base}/isochrone?json=${encodeURIComponent(JSON.stringify(clean))}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  } catch (e: any) {
    return unavailable(res, told, `the local Valhalla did not answer: ${e?.name === 'TimeoutError' ? 'timed out' : e?.cause?.code ?? e?.message ?? e}`);
  }
  const answer = await got.text().catch(() => '');
  if (got.status === 400) return bad(res, told, `Valhalla could not take the request: ${answer.slice(0, 300)}`);
  if (!got.ok) return unavailable(res, told, `the local Valhalla answered HTTP ${got.status}`);
  let data: any;
  try { data = JSON.parse(answer); } catch { return unavailable(res, told, 'the local Valhalla did not answer JSON'); }
  // What the drawings do not believe of it is not lent either (src/fetch/isochrones.ts).
  if (clean.polygons && !plausibleCatchment(data)) return declined(res, told, 'the local Valhalla answered a catchment too small to be one');
  send(res, told, 200, answer);
}

let reading = 0;
const queue: (() => void)[] = [];
async function oneOfTwo<T>(fn: () => Promise<T>): Promise<T> {
  if (reading >= BUILDINGS_AT_ONCE) await new Promise<void>((go) => queue.push(go));
  reading += 1;
  try { return await fn(); } finally { reading -= 1; queue.shift()?.(); }
}

async function buildings(_req: IncomingMessage, res: ServerResponse, url: URL, told: Told): Promise<void> {
  const [west, south, east, north] = ['west', 'south', 'east', 'north'].map((k) => Number(url.searchParams.get(k) ?? NaN));
  if (![west, south, east, north].every(Number.isFinite) || !(west < east && south < north)) return bad(res, told, 'west, south, east and north, in degrees');
  if (east - west > BUILDINGS_SIDE || north - south > BUILDINGS_SIDE) return declined(res, told, `the box is more than ${BUILDINGS_SIDE} degrees across`);
  if (!overtureCopy()) return declined(res, told, "there is no copy of Overture's buildings here");
  let got: Awaited<ReturnType<typeof overtureFromCopy>>;
  try { got = await oneOfTwo(() => overtureFromCopy({ west, south, east, north })); }
  catch (e: any) { return unavailable(res, told, `the copy of Overture's buildings could not be read: ${String(e?.message ?? e).slice(0, 200)}`); }
  if (!got) return declined(res, told, "the copy of Overture's buildings does not cover the box");
  send(res, told, 200, {
    release: got.release,
    rows: got.buildings.map((b) => ({
      id: b.id, height: b.height, num_floors: b.floors, class: b.class, subtype: b.subtype, name: b.name, geojson: JSON.stringify(b.geometry),
    })),
  });
}

const ROUTES: Record<string, Record<string, Handler>> = {
  '/api/data': { GET: capabilities },
  '/api/data/layer': { POST: layer },
  '/api/data/overpass': { POST: overpass },
  '/api/data/isochrone': { GET: isochrone },
  '/api/data/buildings': { GET: buildings },
};

/** Answers a request under /api/data, and says whether it was one. */
export async function handleData(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path !== '/api/data' && !path.startsWith('/api/data/')) return false;
  const told: Told = { code: 0 };
  const routes = ROUTES[path];
  if (!routes) { send(res, told, 404, { error: 'no such data endpoint' }); return true; }
  const handler = routes[req.method ?? ''];
  if (!handler) { send(res, told, 405, { error: `${Object.keys(routes).join(', ')} only` }, { Allow: Object.keys(routes).join(', ') }); return true; }

  const leaseText = leaseFromHeader(req.headers.authorization);
  if (!leaseText) { send(res, told, 401, { error: 'send Authorization: Loriini-Lease <the lease Loriini keeps>' }); return true; }
  const checked = checkLease(leaseText);
  if (!checked.ok) { send(res, told, 401, { error: checked.why }); return true; }
  const lease: Lease = checked.lease;

  const wait = waitFor(lease.serial);
  if (wait) {
    send(res, told, 429, { error: `licence ${lease.number} has asked too much at once; again in ${wait} s` }, { 'Retry-After': String(wait) });
    console.log(`loriini data: licence ${lease.number} ${req.method} ${path} 429`);
    return true;
  }
  inFlight.set(lease.serial, (inFlight.get(lease.serial) ?? 0) + 1);
  const started = Date.now();
  try {
    await handler(req, res, url, told);
  } catch (e: any) {
    if (!res.headersSent) unavailable(res, told, 'the server could not answer this');
    console.error(`loriini data: ${req.method} ${path} failed — ${e?.message ?? e}`);
  } finally {
    const n = (inFlight.get(lease.serial) ?? 1) - 1;
    if (n > 0) inFlight.set(lease.serial, n); else inFlight.delete(lease.serial);
    console.log(`loriini data: licence ${lease.number} ${req.method} ${path} ${told.code} in ${Date.now() - started} ms${told.why ? ` (${told.why})` : ''}`);
  }
  return true;
}
