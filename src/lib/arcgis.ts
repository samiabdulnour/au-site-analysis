// Minimal ArcGIS REST query client. Uses f=json (Esri JSON) because some NSW
// servers 503 on f=geojson, and converts to GeoJSON-shaped features locally.
// All queries request outSR=4326 so coordinates are lon/lat.
//
// Every query goes through getJson, which is where a portal's maintenance is
// met. Before asking, the service's breaker (src/lib/upstreams.ts) may say it
// is down and the query fails at once. A good answer (one that is the answer:
// no web page, no ArcGIS error, the features or count asked for) is recorded
// as live in the run's ledger and kept as the request's last answer
// (src/lib/lastAnswer.ts). When the service does not answer, the last answer
// for exactly this request stands in, whatever its age, recorded as a last
// answer with the date it was kept and logged as a LOCAL line; unless the
// layer's own copy (src/mirror/, MIRROR=read) is newer, which then stands in
// instead. A query the service refused (a 4xx, an invalid query) is a fault in
// the query, not maintenance: it is warned about and no copy hides it.

import type { Extent, XY } from './geo.js';
import { retryFetch } from './http.js';
import { UpstreamError, classify, classifyArcgisError, fallbackEligible, reasonOf, report } from './upstreams.js';
import { announce, describeSource, inRun, maxAgeDays, record, say } from './provenance.js';
import { answerKey, keepAnswer, lastAnswerText } from './lastAnswer.js';
import { checkArcgis, looksLikeHtml, type ArcgisShape } from './validate.js';
import { keptMayStandIn, throughMirror } from '../mirror/gate.js';
import type { LocalQuery } from '../mirror/read.js';

export interface GeoJSONFeature {
  type: 'Feature';
  geometry: { type: string; coordinates: any } | null;
  properties: Record<string, any>;
}
export interface GeoJSONFC { type: 'FeatureCollection'; features: GeoJSONFeature[] }

/**
 * How patient one query is: how long each try may take, how many tries, and a
 * signal that calls it off (the geocoder races lookups and stops the rest once
 * one has answered). Sixty seconds and five tries unless said otherwise.
 *
 * `source` names the layer in the run's ledger and log ({ sourceId: 'zoning',
 * label: 'Zoning' }); unless said, a known layer is named by its URL and any
 * other after its service (src/lib/provenance.ts describeSource).
 *
 * `lastAnswer: false` keeps this query out of the last-answer store: its
 * answers are not kept and nothing stands in when it fails, for a lookup whose
 * caller deals with a failure itself (a scan raced against others, say).
 */
export interface QueryOpts {
  timeoutMs?: number; attempts?: number; signal?: AbortSignal;
  source?: { sourceId: string; label: string };
  lastAnswer?: boolean;
  /**
   * A point query that wants the attributes alone (returnGeometry=false): for
   * layers of large areas, a native title determination or a statistical
   * region, whose shapes are megabytes nobody draws.
   */
  noGeometry?: boolean;
  /**
   * An extent query to a layer that refuses resultOffset (the SIX Valuation
   * service answers "Failed to execute query." to any query with it): asked
   * once, without it, and the first page is the answer.
   */
  noPaging?: boolean;
}

/**
 * A query longer than this goes in the request's body, not its address. The
 * NSW spatial portal's web server answers 404 to a query string over 2,048
 * characters and 414 to one over about 9,000, and a multipoint of 80
 * institutions is 4,000: a wide context sheet lost its schools' and hospitals'
 * grounds to "HTTP 404" each time. ArcGIS takes the same query as a form post.
 */
export const LONG_QUERY = 1800;

/**
 * One ArcGIS REST request, its JSON answer checked to be the answer: `shape`
 * says what it must hold ('features' for a query, 'count' for a count,
 * 'results' for identify, 'samples' for getSamples). Exported for the modules
 * whose own ArcGIS calls should meet an outage the same way.
 */
export async function getJson(url: string, params: Record<string, string>, q: QueryOpts & { shape?: ArcgisShape } = {}): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const posted = qs.length > LONG_QUERY;
  const { sourceId, label } = q.source ?? describeSource(url);
  const host = (() => { try { return new URL(url).host; } catch { return url; } })();
  const keeping = inRun() && q.lastAnswer !== false;
  const key = answerKey(url, qs);
  const ownTimeout = q.timeoutMs !== undefined;
  try {
    const res = await retryFetch(posted ? url : `${url}?${qs}`, {
      ...(posted ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: qs } : {}),
      ...(q.signal ? { signal: q.signal } : {}),
    }, {
      attempts: q.attempts ?? 5, timeoutMs: q.timeoutMs ?? 60_000, label: url, ownTimeout, judged: true,
    });
    if (!res.ok) {
      const a = classify(res);
      throw new UpstreamError(`${url} -> HTTP ${res.status}`, a, `${host} HTTP ${res.status}`, { status: res.status });
    }
    const text = await res.text();
    if (looksLikeHtml(text) || !text.trim()) {
      throw new UpstreamError(`${url} -> ${text.trim() ? 'a web page, not JSON (the service is down or under maintenance)' : 'an empty answer'}`, 'unavailable',
        `${host} answered ${text.trim() ? 'a web page, not data' : 'nothing'}`);
    }
    let data: any;
    try { data = JSON.parse(text); } catch (e) {
      throw new UpstreamError(`${url} -> broken JSON (${(e as Error).message})`, 'unavailable', `${host} answered broken JSON`, { cause: e });
    }
    if (data?.error) {
      const a = classifyArcgisError(data.error);
      const words = String(data.error.message ?? `code ${data.error.code ?? '?'}`).slice(0, 80);
      throw new UpstreamError(`${url} -> ${JSON.stringify(data.error)}`, a, `${host} ${words}`);
    }
    const problem = checkArcgis(data, q.shape ?? 'any');
    if (problem) throw new UpstreamError(`${url} -> ${problem}`, 'unavailable', `${host} answered ${problem}`);
    report(url, 'ok');
    if (keeping) keepAnswer(key, text);
    record({ sourceId, label, origin: 'live', asOf: new Date().toISOString(), host });
    return data;
  } catch (e) {
    if (q.signal?.aborted) throw e;                     // called off by its caller: nothing to say about the service
    const a = classify(e, { callerTimeout: ownTimeout });
    // Told once: retryFetch has told its own failures. A body cut off part-way is told
    // here too, or a probe that met it would keep its service shut until its lease ran out.
    if (e instanceof UpstreamError) { if (!e.reported) { report(url, a, e.reason); e.reported = true; } }
    else report(url, a, reasonOf(e, url));
    if (keeping && fallbackEligible(a)) {
      const kept = lastAnswerText(key);
      const data = kept ? parseKept(kept.value, q.shape ?? 'any') : null;
      // The gate is asked first (src/mirror/gate.ts): the layer's copy, where it is newer, stands in instead.
      if (kept && data && keptMayStandIn(kept.keptAt)) {
        announce({ sourceId, label, origin: 'last-answer', asOf: kept.keptAt.toISOString(), reason: reasonOf(e, url), host });
        return data;
      }
    }
    if (a === 'bug') say(`  WARN ${label}: ${reasonOf(e, url)}, a refused query: a fault to fix, not maintenance`);
    throw e;
  }
}

/** A kept answer read back, if it still passes for one. */
function parseKept(text: string, shape: ArcgisShape): any {
  try { const d = JSON.parse(text); return checkArcgis(d, shape) ? null : d; } catch { return null; }
}

function esriToGeoJson(data: any): GeoJSONFC {
  const features: GeoJSONFeature[] = [];
  for (const f of data.features ?? []) {
    let geometry: GeoJSONFeature['geometry'] = null;
    const g = f.geometry;
    if (g) {
      if (g.rings) geometry = { type: 'Polygon', coordinates: g.rings };
      else if (g.paths) geometry = { type: 'MultiLineString', coordinates: g.paths };
      else if (g.x !== undefined) geometry = { type: 'Point', coordinates: [g.x, g.y] };
      else if (g.points) geometry = { type: 'MultiPoint', coordinates: g.points };
    }
    features.push({ type: 'Feature', geometry, properties: f.attributes ?? {} });
  }
  return { type: 'FeatureCollection', features };
}

const BASE_PARAMS = { f: 'json', outSR: '4326' };

/**
 * A layer query through the server's local copies (src/mirror/gate.ts), which
 * MIRROR=read lets answer in the service's place. Whatever answers is entered
 * in the run's ledger as getJson enters a live answer: a copy within its shelf
 * life and its source's limit as 'local-verified' (no outage note), and so
 * read first; an older copy that stood in when the service failed as
 * 'local-fallback' (said as a copy, with its date, and in red past the
 * source's limit). An old copy stands in only for a failure that may
 * (fallbackEligible): a query the service refused is a fault in the query, and
 * no copy hides it; nor is a query its caller called off, or one kept out of
 * the last-answer store (lastAnswer: false), answered from an old copy.
 */
function mirrored<T extends GeoJSONFC | number>(layerUrl: string, query: LocalQuery, q: QueryOpts, live: () => Promise<T>): Promise<T> {
  const { sourceId, label } = q.source ?? describeSource(layerUrl);
  return throughMirror(layerUrl, query, live, {
    maxAgeDays: maxAgeDays(sourceId),
    standsIn: (e) => q.lastAnswer !== false && !q.signal?.aborted && fallbackEligible(classify(e, { callerTimeout: q.timeoutMs !== undefined })),
    told: ({ origin, asOf, error }) => {
      const host = (() => { try { return new URL(layerUrl).host; } catch { return layerUrl; } })();
      if (origin === 'local-fallback') announce({ sourceId, label, origin, asOf, reason: reasonOf(error, layerUrl), host });
      else record({ sourceId, label, origin, asOf, host });
    },
  });
}

export async function queryByExtent(
  layerUrl: string,
  extent: Extent,
  outFields = '*',
  where = '1=1',
  /** Further query parameters, e.g. maxAllowableOffset to generalise geometry. */
  extra: Record<string, string> = {},
  q: QueryOpts = {},
): Promise<GeoJSONFC> {
  return mirrored(layerUrl, { kind: 'extent', extent, where, outFields, extra }, q, () => liveByExtent(layerUrl, extent, outFields, where, extra, q));
}

async function liveByExtent(layerUrl: string, extent: Extent, outFields: string, where: string, extra: Record<string, string>, q: QueryOpts): Promise<GeoJSONFC> {
  const features: GeoJSONFeature[] = [];
  let offset = 0;
  for (;;) {
    const data = await getJson(`${layerUrl}/query`, {
      ...BASE_PARAMS,
      where,
      geometry: JSON.stringify({ ...extent, spatialReference: { wkid: 3857 } }),
      geometryType: 'esriGeometryEnvelope',
      inSR: '3857',
      spatialRel: 'esriSpatialRelIntersects',
      outFields,
      ...(q.noPaging ? {} : { resultOffset: String(offset) }),
      ...extra,
    }, { ...q, shape: 'features' });
    const fc = esriToGeoJson(data);
    features.push(...fc.features);
    if (q.noPaging || !data.exceededTransferLimit || !fc.features.length) break;
    offset += fc.features.length;
    if (offset > 20_000) break; // safety valve
  }
  return { type: 'FeatureCollection', features };
}

export async function queryByPoint(
  layerUrl: string,
  point: XY,
  outFields = '*',
  q: QueryOpts = {},
): Promise<GeoJSONFC> {
  return mirrored(layerUrl, { kind: 'point', point, outFields, ...(q.noGeometry ? { noGeometry: true } : {}) }, q, () => liveByPoint(layerUrl, point, outFields, q));
}

async function liveByPoint(layerUrl: string, point: XY, outFields: string, q: QueryOpts): Promise<GeoJSONFC> {
  const data = await getJson(`${layerUrl}/query`, {
    ...BASE_PARAMS,
    where: '1=1',
    geometry: JSON.stringify({ x: point.x, y: point.y, spatialReference: { wkid: 3857 } }),
    geometryType: 'esriGeometryPoint',
    inSR: '3857',
    spatialRel: 'esriSpatialRelIntersects',
    outFields,
    ...(q.noGeometry ? { returnGeometry: 'false' } : {}),
  }, { ...q, shape: 'features' });
  return esriToGeoJson(data);
}

export async function queryByGeometry(
  layerUrl: string,
  geometry: object,
  geometryType: string,
  outFields = '*',
  q: QueryOpts = {},
): Promise<GeoJSONFC> {
  const live = () => liveByGeometry(layerUrl, geometry, geometryType, outFields, q);
  // The copy answers the one shape the app sends here, a set of points in degrees; any other goes to the service.
  const g = geometry as { points?: unknown; spatialReference?: { wkid?: number } };
  const points = geometryType === 'esriGeometryMultipoint' && Array.isArray(g.points) && g.spatialReference?.wkid === 4326
    && g.points.every((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') ? g.points as number[][] : null;
  return points ? mirrored(layerUrl, { kind: 'multipoint', points, outFields }, q, live) : live();
}

async function liveByGeometry(layerUrl: string, geometry: object, geometryType: string, outFields: string, q: QueryOpts): Promise<GeoJSONFC> {
  const features: GeoJSONFeature[] = [];
  for (let offset = 0; ;) {
    const data = await getJson(`${layerUrl}/query`, {
      ...BASE_PARAMS,
      where: '1=1',
      geometry: JSON.stringify(geometry),
      geometryType,
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields,
      ...(offset ? { resultOffset: String(offset) } : {}),
    }, { ...q, shape: 'features' });
    const fc = esriToGeoJson(data);
    features.push(...fc.features);
    // a page cut at the layer's limit: ask for the rest, as queryByExtent does
    if (!data.exceededTransferLimit || !fc.features.length) break;
    offset += fc.features.length;
    if (offset > 20_000) break; // safety valve
  }
  return { type: 'FeatureCollection', features };
}

/** How many features of a layer match a where clause, without fetching them. */
export async function countWhere(layerUrl: string, where: string, q: QueryOpts = {}): Promise<number> {
  return mirrored(layerUrl, { kind: 'count', where }, q, async () => {
    const data = await getJson(`${layerUrl}/query`, { f: 'json', where, returnCountOnly: 'true' }, { ...q, shape: 'count' });
    return Number(data.count ?? 0);
  });
}

/** How many features of a layer touch a rectangle (Web Mercator), without fetching them. */
export async function countByExtent(layerUrl: string, extent: Extent, where = '1=1', q: QueryOpts = {}): Promise<number> {
  return mirrored(layerUrl, { kind: 'extentCount', extent, where }, q, async () => {
    const data = await getJson(`${layerUrl}/query`, {
      f: 'json', where,
      geometry: JSON.stringify({ ...extent, spatialReference: { wkid: 3857 } }),
      geometryType: 'esriGeometryEnvelope', inSR: '3857', spatialRel: 'esriSpatialRelIntersects',
      returnCountOnly: 'true',
    }, { ...q, shape: 'count' });
    return Number(data.count ?? 0);
  });
}

export async function queryWhere(
  layerUrl: string,
  where: string,
  outFields = '*',
  resultRecordCount?: number,
  q: QueryOpts = {},
): Promise<GeoJSONFC> {
  return mirrored(layerUrl, { kind: 'where', where, outFields, limit: resultRecordCount }, q, async () => {
    const params: Record<string, string> = { ...BASE_PARAMS, where, outFields };
    if (resultRecordCount) params.resultRecordCount = String(resultRecordCount);
    return esriToGeoJson(await getJson(`${layerUrl}/query`, params, { ...q, shape: 'features' }));
  });
}
