// Answering the app's layer queries from the local copies (src/mirror/store.ts).
//
// The six questions src/lib/arcgis.ts asks of a service — what touches this
// rectangle, what holds this point, what holds any of these points, what
// matches this clause, how many match it — answered the way the service
// answers them, or not at all: null means "ask the service", for a layer with
// no finished copy, a clause this cannot read (src/mirror/where.ts), or a
// question outside the box a partial copy covers.

import type { GeoJSONFC, GeoJSONFeature } from '../lib/arcgis.js';
import { decodeGeometry, generalise, holdsPoint, mercatorToLonLat, toFeatureGeometry, touchesBox, type Box } from './geom.js';
import { openCopy, type ReadDb } from './store.js';
import { translateWhere, Unsupported, type FieldDef } from './where.js';

export type LocalQuery =
  | { kind: 'extent'; extent: { xmin: number; ymin: number; xmax: number; ymax: number }; where: string; outFields: string; extra?: Record<string, string> }
  | { kind: 'point'; point: { x: number; y: number }; outFields: string; noGeometry?: boolean }
  | { kind: 'multipoint'; points: number[][]; outFields: string }
  | { kind: 'where'; where: string; outFields: string; limit?: number }
  | { kind: 'count'; where: string }
  | { kind: 'extentCount'; extent: { xmin: number; ymin: number; xmax: number; ymax: number }; where: string };

// A clause that no index serves is read off the whole table: a second or two on
// the four million addresses, where the service takes thirty. Inside a job's
// own process that is a bargain. Inside the web server's it is a second in
// which nobody's page is answered, so there (src/server.ts says so) such a
// clause on a large copy is left to the service.
let scanOver = Infinity;
export function forbidScans(overRows = 100_000): void { scanOver = overRows; }

const col = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** The fields asked for, as the copy names them; null when one is not the layer's. */
function fieldsFor(copy: ReadDb, outFields: string): FieldDef[] | null {
  if (outFields.trim() === '*') return copy.fields;
  const byName = new Map(copy.fields.map((f) => [f.name.toLowerCase(), f]));
  const out: FieldDef[] = [];
  for (const raw of outFields.split(',')) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    const f = byName.get(name);
    if (!f) return null;
    if (!out.includes(f)) out.push(f);
  }
  return out;
}

function within(inner: Box, outer: Box): boolean {
  return inner.minx >= outer.minx && inner.maxx <= outer.maxx && inner.miny >= outer.miny && inner.maxy <= outer.maxy;
}

/**
 * How many features' boxes touch a rectangle in Web Mercator, off the index
 * alone: the most an answer about it can hold, known before any shape is read.
 */
export function boxCount(copy: ReadDb, extent: { xmin: number; ymin: number; xmax: number; ymax: number }): number {
  const [minx, miny] = mercatorToLonLat(extent.xmin, extent.ymin);
  const [maxx, maxy] = mercatorToLonLat(extent.xmax, extent.ymax);
  const row = copy.db.prepare('SELECT COUNT(*) AS n FROM r WHERE maxx >= ? AND minx <= ? AND maxy >= ? AND miny <= ?').get(minx, maxx, miny, maxy) as { n: number };
  return Number(row.n);
}

export function answerLocally(layerUrl: string, query: LocalQuery): GeoJSONFC | number | null {
  const copy = openCopy(layerUrl);
  return copy ? answerFrom(copy, query) : null;
}

/** The answer of one copy opened (src/mirror/store.ts openCopy), whose own account of itself dates it. */
export function answerFrom(copy: ReadDb, query: LocalQuery): GeoJSONFC | number | null {
  const { db, meta } = copy;
  try {
    // ---- the clause -------------------------------------------------------
    const whereText = 'where' in query ? query.where.trim() : '1=1';
    let whereSql = '', params: (string | number)[] = [];
    if (whereText && whereText !== '1=1') {
      const t = translateWhere(whereText, copy.fields, meta.ci === true);
      // Text compared, and it is not known how the service treats case: not this one's to answer.
      if (meta.ci === null && t.text) return null;
      whereSql = t.sql;
      params = t.params;
    }

    if ((query.kind === 'count' || query.kind === 'where') && meta.count > scanOver) {
      const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT _oid FROM f${whereSql ? ` WHERE ${whereSql}` : ''} ORDER BY _oid LIMIT 1`).all(...params) as { detail: string }[];
      if (whereSql && plan.some((r) => /^SCAN/.test(r.detail))) return null;
    }

    if (query.kind === 'count') {
      if (meta.region) return null;
      const row = db.prepare(`SELECT COUNT(*) AS n FROM f${whereSql ? ` WHERE ${whereSql}` : ''}`).get(...params) as { n: number };
      return Number(row.n);
    }

    // ---- how many touch a rectangle ----------------------------------------
    if (query.kind === 'extentCount') {
      const [minx, miny] = mercatorToLonLat(query.extent.xmin, query.extent.ymin);
      const [maxx, maxy] = mercatorToLonLat(query.extent.xmax, query.extent.ymax);
      const box: Box = { minx, miny, maxx, maxy };
      if (meta.region && !within(box, meta.region)) return null;
      const stmt = db.prepare(`SELECT f._geom AS _geom FROM r JOIN f ON f._oid = r.id WHERE r.maxx >= ? AND r.minx <= ? AND r.maxy >= ? AND r.miny <= ?${whereSql ? ` AND (${whereSql})` : ''}`);
      let n = 0;
      for (const row of stmt.all(minx, maxx, miny, maxy, ...params) as any[]) {
        const shape = row._geom ? decodeGeometry(row._geom as Uint8Array) : null;
        if (shape && touchesBox(shape, box)) n++;
      }
      return n;
    }

    const fields = fieldsFor(copy, query.outFields);
    if (!fields) return null;
    const keys = fields.map((f) => meta.keys?.[f.name.toLowerCase()] ?? f.name);
    const select = `SELECT f._geom AS _geom${fields.map((f, i) => `, f.${col(f.name)} AS c${i}`).join('')}`;

    const feature = (row: any, tolerance: number): { ft: GeoJSONFeature; shape: ReturnType<typeof decodeGeometry> | null } => {
      const properties: Record<string, any> = {};
      for (let i = 0; i < keys.length; i++) properties[keys[i]] = row[`c${i}`] ?? null;
      const shape = row._geom ? decodeGeometry(row._geom as Uint8Array) : null;
      return { shape, ft: { type: 'Feature', geometry: shape ? toFeatureGeometry(tolerance > 0 ? generalise(shape, tolerance) : shape) : null, properties } };
    };

    // ---- a clause alone ---------------------------------------------------
    if (query.kind === 'where') {
      if (meta.region) return null;
      // The service hands back at most its page size, and says nothing of the rest.
      const limit = Math.min(query.limit && query.limit > 0 ? query.limit : meta.maxRecordCount, meta.maxRecordCount);
      const rows = db.prepare(`${select} FROM f${whereSql ? ` WHERE ${whereSql}` : ''} ORDER BY f._oid LIMIT ${limit}`).all(...params);
      return { type: 'FeatureCollection', features: rows.map((r) => feature(r, 0).ft) };
    }

    // ---- by place ---------------------------------------------------------
    const spatial = `${select} FROM r JOIN f ON f._oid = r.id WHERE r.maxx >= ? AND r.minx <= ? AND r.maxy >= ? AND r.miny <= ?${whereSql ? ` AND (${whereSql})` : ''} ORDER BY f._oid`;

    if (query.kind === 'extent') {
      let tolerance = 0;
      for (const [k, v] of Object.entries(query.extra ?? {})) {
        if (k !== 'maxAllowableOffset') return null;     // a parameter this does not know how to honour
        tolerance = Number(v);
        if (!(tolerance >= 0)) return null;
      }
      const [minx, miny] = mercatorToLonLat(query.extent.xmin, query.extent.ymin);
      const [maxx, maxy] = mercatorToLonLat(query.extent.xmax, query.extent.ymax);
      const box: Box = { minx, miny, maxx, maxy };
      if (meta.region && !within(box, meta.region)) return null;
      const features: GeoJSONFeature[] = [];
      for (const row of db.prepare(spatial).all(minx, maxx, miny, maxy, ...params)) {
        const { ft, shape } = feature(row, tolerance);
        if (shape && touchesBox(shape, box)) features.push(ft);
      }
      return { type: 'FeatureCollection', features };
    }

    // A point finds what holds it only on a layer of areas; on lines and points the service's
    // own tolerance decides, and that is the service's to answer.
    if (meta.geometryType !== 'esriGeometryPolygon') return null;
    const pts = query.kind === 'point' ? [mercatorToLonLat(query.point.x, query.point.y)] : query.points.map((p) => [p[0], p[1]] as [number, number]);
    const stmt = db.prepare(spatial.replace('SELECT f._geom AS _geom', 'SELECT f._oid AS _oid, f._geom AS _geom'));
    const found = new Map<number, GeoJSONFeature>();
    for (const [x, y] of pts) {
      if (meta.region && !within({ minx: x, miny: y, maxx: x, maxy: y }, meta.region)) return null;
      for (const row of stmt.all(x, x, y, y, ...params) as any[]) {
        if (found.has(row._oid)) continue;
        const { ft, shape } = feature(row, 0);
        if (shape && holdsPoint(shape, x, y)) found.set(row._oid, query.kind === 'point' && query.noGeometry ? { ...ft, geometry: null } : ft);
      }
    }
    return { type: 'FeatureCollection', features: [...found.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]) };
  } catch (e) {
    if (e instanceof Unsupported) return null;
    // A copy that cannot be read is no reason for a drawing to fail: the service is still there.
    return null;
  }
}
