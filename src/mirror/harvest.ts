// Copying one whole layer from its service into a local file (src/mirror/store.ts).
//
// The layer is read in object-id order, a page at a time: "the next N
// features after id X". That asks each feature of the service once, needs no
// spatial work from it, and a copy that is stopped (a deploy replaces the
// container, the service has a bad hour) picks up after the last id it wrote.
// One request is in flight at a time, with a pause between pages: this reads
// a public service that drawings are also being made from.
//
// It keeps out of the breaker the drawings share (src/lib/upstreams.ts):
// nothing it meets is news of the service to them. A page too heavy for the
// service, which the copy steps down from, is not the service down; an answer
// to the copier is not the service back; ArcGIS JSON saying the service is
// stopped is a failure here like any other. But a service that breaker or
// UPSTREAM_DOWN calls down is not asked: the copy stops where it is ('down'),
// and is picked up after its last page later, as a stopped copy is.

import { retryFetch } from '../lib/http.js';
import { keptBack } from '../lib/upstreams.js';
import { encodeGeometry, type Box } from './geom.js';
import { discardBuild, keptFields, layerKey, openBuild, type LayerMeta } from './store.js';
import type { FieldDef } from './where.js';

export interface CopyOpts {
  /** Copy only what touches this box (degrees). Unset: the whole layer. */
  region?: Box | null;
  /** Fields the app searches on (its where clauses), to index once the copy is whole. */
  indexFields?: string[];
  /** Asked before each page; true ends the copy where it is, to be picked up later. */
  shouldStop?: () => boolean;
  /** Told after each page how far the copy has got. */
  onProgress?: (copied: number, of: number) => void;
  /** Layers with more features than this are left alone. */
  maxFeatures?: number;
  pauseMs?: number;
  /** How long to leave the service alone after a page it failed, before asking for less. */
  retryPauseMs?: number;
  log?: (line: string) => void;
}

export type CopyResult =
  | { status: 'done'; count: number; liveCount: number }
  | { status: 'stopped'; count: number; liveCount: number }
  /** The service is called down (its breaker, UPSTREAM_DOWN): nothing more was asked, and what was copied is kept. */
  | { status: 'down'; reason: string }
  | { status: 'skipped'; reason: string };

class Incomplete extends Error {}

/**
 * What one feature the service cannot send whole is asked for with instead, in
 * turn: its line within about 0.1 m, then within about 1 m (maxAllowableOffset,
 * in degrees). The first entry is the feature as drawn.
 */
const COARSER = ['', '0.000001', '0.00001'];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(url: string, params: Record<string, string>, timeoutMs = 120_000, attempts = 3): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const posted = qs.length > 1800;
  const res = await retryFetch(posted ? url : `${url}?${qs}`,
    posted ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: qs } : {},
    { attempts, timeoutMs, label: url, aside: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data?.error) throw new Error(`service error ${data.error.code ?? ''} ${data.error.message ?? ''}`.trim());
  return data;
}

/** The layer as its service describes it, in the shape the copy keeps. */
export async function describeLayer(url: string, region: Box | null = null): Promise<LayerMeta> {
  const key = layerKey(url);
  const d = await ask(key, { f: 'json' }, 60_000);
  const fields: FieldDef[] = (d.fields ?? []).map((f: any) => ({ name: String(f.name), type: String(f.type) }));
  const oidField = d.objectIdField || fields.find((f) => /OID/i.test(f.type))?.name;
  if (!fields.length || !oidField) throw new Error('no fields or no object id: not a layer that can be queried');
  if (d.capabilities && !/Query/i.test(String(d.capabilities))) throw new Error('the layer does not take queries');
  keptFields(fields);   // throws on two fields that differ only in case
  return {
    url: key, name: String(d.name ?? ''), geometryType: d.geometryType ?? null, oidField,
    maxRecordCount: Math.max(1, Math.min(2000, Number(d.maxRecordCount) || 1000)),
    fields, ci: null, count: 0, liveCount: 0, startedAt: Date.now(), completedAt: null, lastOid: 0,
    region, sourceEdit: Number(d.editingInfo?.dataLastEditDate ?? d.editingInfo?.lastEditDate) || null,
  };
}

function regionParams(region: Box | null | undefined): Record<string, string> {
  if (!region) return {};
  return {
    geometry: JSON.stringify({ xmin: region.minx, ymin: region.miny, xmax: region.maxx, ymax: region.maxy, spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
  };
}

export async function liveCount(url: string, where = '1=1', region?: Box | null): Promise<number> {
  const d = await ask(`${layerKey(url)}/query`, { f: 'json', where, returnCountOnly: 'true', ...regionParams(region) }, 60_000);
  return Number(d.count ?? 0);
}

/**
 * Whether the service compares text without regard to case, asked of the
 * service itself: a value from the copy with its case swapped either still
 * finds its features or does not. Null when the layer has no text to try or
 * the two kinds of comparison disagree.
 */
async function probeCase(meta: LayerMeta, db: import('node:sqlite').DatabaseSync, region: Box | null): Promise<boolean | null> {
  const text = keptFields(meta.fields).filter((f) => /String/i.test(f.type)).slice(0, 12);
  for (const f of text) {
    const col = `"${f.name.replace(/"/g, '""')}"`;
    const row = db.prepare(`SELECT ${col} AS v FROM f WHERE ${col} GLOB '*[A-Za-z]*' AND LENGTH(${col}) BETWEEN 3 AND 60 AND ${col} NOT GLOB '*[''%_]*' LIMIT 1`).get() as { v: string } | undefined;
    if (!row) continue;
    const swapped = row.v === row.v.toUpperCase() ? row.v.toLowerCase() : row.v.toUpperCase();
    if (swapped === row.v) continue;
    const exact = Number((db.prepare(`SELECT COUNT(*) AS n FROM f WHERE ${col} = ?`).get(swapped) as { n: number }).n);
    try {
      const eq = await liveCount(meta.url, `${f.name} = '${swapped}'`, region);
      const like = await liveCount(meta.url, `${f.name} LIKE '${swapped}'`, region);
      const ciEq = eq > exact, ciLike = like > exact;
      return ciEq === ciLike ? ciEq : null;
    } catch (e) {
      if (keptBack(e)) throw e;          // not asked: found out when the copy is picked up
      return null;
    }
  }
  return null;
}

/** Copy `url` whole (or what touches `region`), resuming a copy that was stopped. */
export async function copyLayer(url: string, opts: CopyOpts = {}): Promise<CopyResult> {
  const log = opts.log ?? (() => {});
  const region = opts.region ?? null;
  let fresh: LayerMeta, total: number;
  try {
    fresh = await describeLayer(url, region);
    total = await liveCount(url, '1=1', region);
  } catch (e) {
    const down = keptBack(e);
    if (down) return { status: 'down', reason: down };
    throw e;
  }
  if (opts.maxFeatures && total > opts.maxFeatures) return { status: 'skipped', reason: `${total} features, over the ${opts.maxFeatures} this copies` };
  fresh.liveCount = total;

  const build = openBuild(fresh);
  const meta = build.meta;
  // A build picked up keeps the count it was started against only as a guide; the service's count now is the one shown.
  meta.liveCount = total;
  const fields = keptFields(meta.fields);
  const oid = meta.oidField;
  const queryUrl = `${meta.url}/query`;
  let pageSize = meta.maxRecordCount, good = 0;
  // How far the one feature being asked for has been let go from its drawn line: 0 is as drawn.
  let coarse = 0;
  if (meta.lastOid) log(`picking up after object ${meta.lastOid} (${meta.count} of ${total} copied)`);

  try {
    for (;;) {
      if (opts.shouldStop?.()) { build.saveMeta(); build.close(); return { status: 'stopped', count: meta.count, liveCount: total }; }
      let data: any;
      try {
        data = await ask(queryUrl, {
          f: 'json', where: `${oid} > ${meta.lastOid}`, outFields: '*', outSR: '4326', returnGeometry: 'true',
          orderByFields: oid, resultRecordCount: String(pageSize), ...regionParams(region),
          ...(coarse ? { maxAllowableOffset: COARSER[coarse] } : {}),
        }, 150_000, 2);
      } catch (e) {
        // Not asked, the service being called down: not a page too heavy, and nothing to step down from.
        if (keptBack(e)) throw e;
        // One feature, and the service cannot send it: a watercourse layer's whole council area is
        // one feature of some hundred thousand points, and the planning service answers 500 for it
        // however it is asked. It does send it with its line let go by a tenth of a metre, and the
        // copy is better with that than without the layer. Which features, and by how much, is kept.
        if (pageSize === 1) {
          if (coarse + 1 >= COARSER.length) throw e;
          coarse++;
          log(`one feature failed (${(e as Error).message}), asking for it within ${COARSER[coarse]} of a degree`);
          await sleep(opts.retryPauseMs ?? 5_000);
          continue;
        }
        // A page too heavy for the service (a few hundred council areas are tens of megabytes): ask for less.
        pageSize = Math.max(1, Math.floor(pageSize / 4));
        good = 0;
        log(`page failed (${(e as Error).message}), trying ${pageSize} at a time`);
        await sleep(opts.retryPauseMs ?? 5_000);
        continue;
      }
      const feats: any[] = data.features ?? [];
      if (!feats.length) break;
      // The attributes come keyed as the service spells them, which is not always as its field list does.
      const keys = Object.keys(feats[0].attributes ?? {});
      const keyOf = new Map(keys.map((k) => [k.toLowerCase(), k]));
      const cols = fields.map((f) => keyOf.get(f.name.toLowerCase()));
      const oidKey = keyOf.get(oid.toLowerCase());
      if (!oidKey) throw new Error(`features came without ${oid}`);
      meta.keys = { ...(meta.keys ?? {}), ...Object.fromEntries(keyOf) };
      let last = meta.lastOid;
      build.db.exec('BEGIN');
      try {
        for (const ft of feats) {
          const a = ft.attributes ?? {};
          const id = Number(a[oidKey]);
          if (!Number.isSafeInteger(id)) throw new Error(`object id ${a[oidKey]} is not a whole number`);
          // Out of order, a short page would leave features behind it unread.
          if (id <= last) throw new Error('the service did not page in object-id order');
          last = id;
          build.insert(id, encodeGeometry(ft.geometry), cols.map((k) => {
            const v = k === undefined ? null : a[k];
            return v === undefined || v === null ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v;
          }));
        }
        if (coarse) {
          meta.coarse = [...(meta.coarse ?? []), { oid: last, offset: Number(COARSER[coarse]) }].slice(-500);
          log(`object ${last} kept within ${COARSER[coarse]} of a degree of its line`);
          coarse = 0;
        }
        meta.lastOid = last;
        meta.count += feats.length;
        build.saveMeta();
        build.db.exec('COMMIT');
      } catch (e) { build.db.exec('ROLLBACK'); throw e; }
      opts.onProgress?.(meta.count, total);
      if (++good >= 20 && pageSize < meta.maxRecordCount) { pageSize = Math.min(meta.maxRecordCount, pageSize * 2); good = 0; }
      await sleep(opts.pauseMs ?? 250);
    }
    // The copy is held against the service's count once more: a service that dropped pages
    // without saying so is not one to draw from.
    const now = await liveCount(url, '1=1', region).catch(() => total);
    const slack = Math.max(20, Math.round(now * 0.01));
    if (Math.abs(now - meta.count) > slack) throw new Incomplete(`copied ${meta.count} features where the service counts ${now}`);
    meta.liveCount = now;
    meta.ci = await probeCase(meta, build.db, region);
    build.finish(opts.indexFields ?? []);
    log(`copied ${meta.count} of ${total}${meta.ci === null ? '' : meta.ci ? ', text compared without case' : ', text compared with case'}`);
    return { status: 'done', count: meta.count, liveCount: total };
  } catch (e) {
    build.close();
    // Every page read is saved as it comes: the copy is picked up after the last of them.
    const down = keptBack(e);
    if (down) { log(`stopped, the service called down (${down})`); return { status: 'down', reason: down }; }
    // What was read cannot be trusted as a start to pick up from.
    if (e instanceof Incomplete || /object-id order/.test((e as Error).message)) discardBuild(url);
    throw e;
  }
}
