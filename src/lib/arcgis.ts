// Minimal ArcGIS REST query client. Uses f=json (Esri JSON) because some NSW
// servers 503 on f=geojson, and converts to GeoJSON-shaped features locally.
// All queries request outSR=4326 so coordinates are lon/lat.

import type { Extent, XY } from './geo.js';
import { retryFetch } from './http.js';
import { throughMirror } from '../mirror/gate.js';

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
 */
export interface QueryOpts { timeoutMs?: number; attempts?: number; signal?: AbortSignal }

/**
 * A query longer than this goes in the request's body, not its address. The
 * NSW spatial portal's web server answers 404 to a query string over 2,048
 * characters and 414 to one over about 9,000, and a multipoint of 80
 * institutions is 4,000: a wide context sheet lost its schools' and hospitals'
 * grounds to "HTTP 404" each time. ArcGIS takes the same query as a form post.
 */
export const LONG_QUERY = 1800;

async function getJson(url: string, params: Record<string, string>, q: QueryOpts = {}): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const posted = qs.length > LONG_QUERY;
  const res = await retryFetch(posted ? url : `${url}?${qs}`, {
    ...(posted ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: qs } : {}),
    ...(q.signal ? { signal: q.signal } : {}),
  }, {
    attempts: q.attempts ?? 5, timeoutMs: q.timeoutMs ?? 60_000, label: url,
  });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`${url} -> ${JSON.stringify(data.error)}`);
  return data;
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

export async function queryByExtent(
  layerUrl: string,
  extent: Extent,
  outFields = '*',
  where = '1=1',
  /** Further query parameters, e.g. maxAllowableOffset to generalise geometry. */
  extra: Record<string, string> = {},
  q: QueryOpts = {},
): Promise<GeoJSONFC> {
  return throughMirror(layerUrl, { kind: 'extent', extent, where, outFields, extra }, () => liveByExtent(layerUrl, extent, outFields, where, extra, q));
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
      resultOffset: String(offset),
      ...extra,
    }, q);
    const fc = esriToGeoJson(data);
    features.push(...fc.features);
    if (!data.exceededTransferLimit || !fc.features.length) break;
    offset += fc.features.length;
    if (offset > 20_000) break; // safety valve
  }
  return { type: 'FeatureCollection', features };
}

export async function queryByPoint(
  layerUrl: string,
  point: XY,
  outFields = '*',
): Promise<GeoJSONFC> {
  return throughMirror(layerUrl, { kind: 'point', point, outFields }, () => liveByPoint(layerUrl, point, outFields));
}

async function liveByPoint(layerUrl: string, point: XY, outFields: string): Promise<GeoJSONFC> {
  const data = await getJson(`${layerUrl}/query`, {
    ...BASE_PARAMS,
    where: '1=1',
    geometry: JSON.stringify({ x: point.x, y: point.y, spatialReference: { wkid: 3857 } }),
    geometryType: 'esriGeometryPoint',
    inSR: '3857',
    spatialRel: 'esriSpatialRelIntersects',
    outFields,
  });
  return esriToGeoJson(data);
}

export async function queryByGeometry(
  layerUrl: string,
  geometry: object,
  geometryType: string,
  outFields = '*',
): Promise<GeoJSONFC> {
  const live = () => liveByGeometry(layerUrl, geometry, geometryType, outFields);
  // The copy answers the one shape the app sends here, a set of points in degrees; any other goes to the service.
  const g = geometry as { points?: unknown; spatialReference?: { wkid?: number } };
  const points = geometryType === 'esriGeometryMultipoint' && Array.isArray(g.points) && g.spatialReference?.wkid === 4326
    && g.points.every((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') ? g.points as number[][] : null;
  return points ? throughMirror(layerUrl, { kind: 'multipoint', points, outFields }, live) : live();
}

async function liveByGeometry(layerUrl: string, geometry: object, geometryType: string, outFields: string): Promise<GeoJSONFC> {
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
    });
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
export async function countWhere(layerUrl: string, where: string): Promise<number> {
  return throughMirror(layerUrl, { kind: 'count', where }, async () => {
    const data = await getJson(`${layerUrl}/query`, { f: 'json', where, returnCountOnly: 'true' });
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
  return throughMirror(layerUrl, { kind: 'where', where, outFields, limit: resultRecordCount }, async () => {
    const params: Record<string, string> = { ...BASE_PARAMS, where, outFields };
    if (resultRecordCount) params.resultRecordCount = String(resultRecordCount);
    return esriToGeoJson(await getJson(`${layerUrl}/query`, params, q));
  });
}
