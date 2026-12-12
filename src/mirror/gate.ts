// Between src/lib/arcgis.ts and the local copies: what the MIRROR setting
// makes of each layer query.
//
//   unset / off   nothing: every query goes to its service, as before.
//   copy          the same, and the layer is noted so the copier
//                 (src/mirror/daemon.ts) knows it is one the app reads.
//   verify        the service still answers; the copy is asked too, and where
//                 the two differ it is written to out/.mirror/verify.ndjson.
//                 What a drawing is made from does not change.
//   read          the copy answers when it can and is not too old (past its
//                 shelf life, src/mirror/schedule.ts, or its source's limit on
//                 a copy, src/lib/provenance.ts); the service otherwise. If the
//                 service then fails, an old copy is better than no drawing,
//                 and it answers after all (unless the caller says the failure
//                 is not one a copy may cover). The caller is told each time a
//                 copy answered, so the sheets can say so.
//
// The live query has a copy of its own to stand in: getJson (src/lib/arcgis.ts)
// answers a request the service failed with the answer kept for it
// (src/lib/lastAnswer.ts), and returns rather than throws. So the gate runs the
// live query in a scope of its own, and getJson asks it before a kept answer
// stands in (keptMayStandIn). Under verify a kept answer still stands in, but
// it is not the service's answer: it counts as the service failing and is not
// compared with the copy. Under read the newer of the two stands in: the kept
// answer, or the layer's copy, which is then said as a copy with its date.

import { AsyncLocalStorage } from 'node:async_hooks';
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GeoJSONFC } from '../lib/arcgis.js';
import { answerFrom, answerLocally, type LocalQuery } from './read.js';
import { maxAgeDays } from './schedule.js';
import { layerKey, MIRROR_DIR, openCopy, type ReadDb } from './store.js';
import { wordsOf } from './where.js';

export type MirrorMode = 'off' | 'copy' | 'verify' | 'read';

export function mirrorMode(): MirrorMode {
  const m = (process.env.MIRROR ?? '').trim().toLowerCase();
  return m === 'copy' || m === 'verify' || m === 'read' ? m : 'off';
}

const SEEN = join(MIRROR_DIR, 'seen.ndjson');
const VERIFY = join(MIRROR_DIR, 'verify.ndjson');

// ---- which layers the app reads --------------------------------------------

let noted: Set<string> | null = null;

/** One line a layer, and one more for each field first seen in a where clause on it. */
function note(layerUrl: string, where: string | undefined): void {
  try {
    if (!noted) {
      noted = new Set();
      try { for (const line of readFileSync(SEEN, 'utf8').split('\n')) if (line) noted.add(line); } catch { /* none yet */ }
    }
    const key = layerKey(layerUrl);
    const lines = [JSON.stringify({ u: key })];
    if (where && where.trim() !== '1=1') for (const w of wordsOf(where)) lines.push(JSON.stringify({ u: key, w: w.toLowerCase() }));
    const fresh = lines.filter((l) => !noted!.has(l));
    if (!fresh.length) return;
    for (const l of fresh) noted.add(l);
    mkdirSync(MIRROR_DIR, { recursive: true });
    appendFileSync(SEEN, fresh.map((l) => l + '\n').join(''));
  } catch { /* noting is a convenience; a query does not fail for it */ }
}

/** The layers noted so far, each with the fields searched on. */
export function seenLayers(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  try {
    for (const line of readFileSync(SEEN, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const { u, w } = JSON.parse(line);
        if (typeof u !== 'string') continue;
        if (!out.has(u)) out.set(u, new Set());
        if (typeof w === 'string') out.get(u)!.add(w);
      } catch { /* a torn line */ }
    }
  } catch { /* none yet */ }
  return out;
}

// ---- a layer asked for from outside the drawings -----------------------------------

/** A layer's address as the copier takes one (src/mirror/daemon.ts): https, a MapServer or FeatureServer, a layer number. */
export const LAYER_ADDRESS = /^https:\/\/[^/]+\/.+\/(MapServer|FeatureServer)\/\d+$/i;

/** The file of layers the copier starts from: layers.json beside this, or the one MIRROR_LAYERS names. */
export const layersFile = () => process.env.MIRROR_LAYERS?.trim() || join(dirname(fileURLToPath(import.meta.url)), 'layers.json');

/** The hosts layers.json copies from, in lower case (with a port where one is named). */
export function seededHosts(): Set<string> {
  const out = new Set<string>();
  try {
    for (const l of JSON.parse(readFileSync(layersFile(), 'utf8')).layers ?? []) {
      try { out.add(new URL(String(l.url)).host.toLowerCase()); } catch { /* not an address */ }
    }
  } catch { /* no list: no host is one the copier copies from */ }
  return out;
}

/**
 * Note a layer that Loriini asked for (src/dataApi.ts) and that has no copy, as
 * the drawings' own queries are noted, so the copier takes it up. Only a layer's
 * address, with nothing after its number, on a host the copier already copies
 * from (layers.json): anything else is left unnoted, so nobody holding a lease
 * can have this server copy another server. The layer alone, without the
 * fields its clause names. True when it was noted.
 */
export function noteForCopier(layerUrl: string): boolean {
  let u: URL;
  try { u = new URL(layerUrl); } catch { return false; }
  if (u.search || u.hash || u.username || u.password) return false;
  const key = layerKey(layerUrl);
  if (!LAYER_ADDRESS.test(key) || !seededHosts().has(u.host.toLowerCase())) return false;
  note(key, undefined);
  return true;
}

// ---- the copy held against the service -------------------------------------

/** What difference() says of two answers that hold the same features in another order. */
export const REORDERED = 'same features, another order';

function sorted(o: Record<string, any>): string {
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
}

/** Where a copy's answer differs from the service's, in a few words; '' when they are the same. */
export function difference(live: GeoJSONFC | number, local: GeoJSONFC | number, generalised: boolean): string {
  if (typeof live === 'number' || typeof local === 'number') return live === local ? '' : `count ${live} live, ${local} copy`;
  // Generalised shapes are within the tolerance of each other, not vertex for vertex the same.
  const sig = (f: GeoJSONFC['features'][number]) => sorted(f.properties) + (generalised ? '' : '|' + JSON.stringify(f.geometry));
  const a = live.features.map(sig), b = local.features.map(sig);
  if (a.length === b.length && a.every((s, i) => s === b[i])) return '';
  const count = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return m; };
  const ca = count(a), cb = count(b);
  let onlyLive = 0, onlyCopy = 0, example = '';
  for (const [s, n] of ca) { const d = n - (cb.get(s) ?? 0); if (d > 0) { onlyLive += d; example ||= `live only: ${s.slice(0, 160)}`; } }
  for (const [s, n] of cb) { const d = n - (ca.get(s) ?? 0); if (d > 0) { onlyCopy += d; example ||= `copy only: ${s.slice(0, 160)}`; } }
  if (!onlyLive && !onlyCopy) return REORDERED;
  return `${a.length} live, ${b.length} copy; ${onlyLive} only live, ${onlyCopy} only in the copy; ${example}`;
}

function record(layerUrl: string, query: LocalQuery, diff: string, liveN: number, ms: { live: number; local: number }, liveFailed = false): void {
  try {
    try { if (statSync(VERIFY).size > 20_000_000) return; } catch { /* not there yet */ }
    mkdirSync(MIRROR_DIR, { recursive: true });
    appendFileSync(VERIFY, JSON.stringify({
      t: new Date().toISOString(), layer: layerKey(layerUrl), kind: query.kind, n: liveN,
      where: 'where' in query && query.where.trim() !== '1=1' ? query.where.slice(0, 200) : undefined,
      liveMs: Math.round(ms.live), copyMs: Math.round(ms.local), same: !diff, diff: diff || undefined, liveFailed: liveFailed || undefined,
    }) + '\n');
  } catch { /* the check is a convenience */ }
}

// ---- the gate ---------------------------------------------------------------

/**
 * What the caller (src/lib/arcgis.ts) is told when a copy answered in the
 * service's place, so the run's ledger can say so: 'local-verified' for a copy
 * within its shelf life and its source's limit, read first; 'local-fallback'
 * for an older one that stood in when the service failed (`error` is that
 * failure). `asOf` is when the copy that answered was completed.
 */
export interface CopyAnswered { origin: 'local-verified' | 'local-fallback'; asOf: string; error?: unknown }

export interface GateOpts {
  /** Told whenever a copy answers in read mode. */
  told?: (how: CopyAnswered) => void;
  /** May an old copy stand in for this failure of the service? Unless said, it may for any. */
  standsIn?: (error: unknown) => boolean;
  /**
   * The age in days past which the layer's source calls a copy out of date
   * (src/lib/provenance.ts maxAgeDays: 21 for the planning controls). A copy
   * older than this, or than its shelf life, is not read first.
   */
  maxAgeDays?: number;
}

/** The live query under way, as getJson sees it from inside. */
interface Live {
  /** Asked before a kept answer kept at `keptAt` stands in: false when the copy should, being newer. */
  keptOrCopy?: (keptAt: Date) => boolean;
  /** A kept answer stood in for a request the service failed. */
  keptStoodIn?: boolean;
}
const underway = new AsyncLocalStorage<Live>();

/**
 * May the answer kept at `keptAt` stand in for a request of the live query
 * under way, whose service failed? Asked by getJson just before it would.
 * False when the layer's copy is newer and can answer the whole query: getJson
 * then throws as it would with nothing kept, and the copy stands in. Outside
 * the gate, always.
 */
export function keptMayStandIn(keptAt: Date): boolean {
  const live = underway.getStore();
  if (!live) return true;
  if (live.keptOrCopy && !live.keptOrCopy(keptAt)) return false;
  live.keptStoodIn = true;
  return true;
}

/** How many days ago the copy at hand was completed. */
export const ageDays = (copy: ReadDb) => (Date.now() - copy.meta.completedAt!) / 86_400_000;
/** A copy's date: when the copy at hand was completed, never the file on disk now, which a refresh may have replaced. */
export const dated = (copy: ReadDb) => new Date(copy.meta.completedAt!).toISOString();

/**
 * The days past which a copy of this layer is not read first: its shelf life
 * (src/mirror/schedule.ts), or its source's limit on a copy where that is
 * shorter (src/lib/provenance.ts maxAgeDays, which the caller passes).
 */
export const readLimitDays = (layerUrl: string, sourceMaxAgeDays = Infinity) => Math.min(maxAgeDays(layerUrl), sourceMaxAgeDays);

/** The layer's finished copy when it may be read first: within readLimitDays. Null when there is none, or it is older. */
export function firstCopy(layerUrl: string, sourceMaxAgeDays = Infinity): ReadDb | null {
  const copy = openCopy(layerUrl);
  return copy && ageDays(copy) <= readLimitDays(layerUrl, sourceMaxAgeDays) ? copy : null;
}

export async function throughMirror<T extends GeoJSONFC | number>(layerUrl: string, query: LocalQuery, live: () => Promise<T>, opts: GateOpts = {}): Promise<T> {
  const mode = mirrorMode();
  if (mode === 'off') return live();
  note(layerUrl, 'where' in query ? query.where : undefined);
  if (mode === 'copy') return live();

  if (mode === 'verify') {
    const t0 = performance.now();
    const asked: Live = {};
    let fromService: T;
    try { fromService = await underway.run(asked, live); }
    catch (e) {
      // The service failed where the copy had an answer: worth knowing when deciding whether to read from the copies.
      try { if (answerLocally(layerUrl, query) !== null) record(layerUrl, query, '', -1, { live: performance.now() - t0, local: 0 }, true); } catch { /* the check is a convenience */ }
      throw e;
    }
    const t1 = performance.now();
    try {
      const fromCopy = answerLocally(layerUrl, query);
      // A kept answer stood in for the service, for the whole query or a page of it: the drawing has it, as it would
      // have without the copies, but the service failed, and the kept answer is not the service's to compare.
      if (fromCopy !== null && asked.keptStoodIn) record(layerUrl, query, '', -1, { live: t1 - t0, local: 0 }, true);
      else if (fromCopy !== null) {
        const generalised = query.kind === 'extent' && Number(query.extra?.maxAllowableOffset) > 0;
        record(layerUrl, query, difference(fromService, fromCopy, generalised),
          typeof fromService === 'number' ? fromService : fromService.features.length, { live: t1 - t0, local: performance.now() - t1 });
      }
    } catch (e) { if (process.env.MIRROR_DEBUG) console.error('[mirror] verify:', e); }
    return fromService;
  }

  // read: the copy first, while it is within both its shelf life and its source's limit
  const first = firstCopy(layerUrl, opts.maxAgeDays);
  if (first) {
    const fromCopy = answerFrom(first, query);
    if (fromCopy !== null) { opts.told?.({ origin: 'local-verified', asOf: dated(first) }); return fromCopy as T; }
  }
  // Then the service; should it fail, the copy stands in, or the answer kept for the request where that is newer. The
  // copy is opened and asked once, when first wanted, and what it answers is dated by that same copy, whatever a
  // refresh has put on disk since.
  let standIn: { value: T; copy: ReadDb } | null | undefined;
  const oldCopy = () => {
    if (standIn === undefined) {
      const copy = openCopy(layerUrl);
      const value = copy ? answerFrom(copy, query) : null;
      standIn = copy && value !== null ? { value: value as T, copy } : null;
    }
    return standIn;
  };
  const asked: Live = { keptOrCopy: (keptAt) => { const c = oldCopy(); return !c || c.copy.meta.completedAt! <= keptAt.getTime(); } };
  try { return await underway.run(asked, live); }
  catch (e) {
    if (opts.standsIn && !opts.standsIn(e)) throw e;
    const old = oldCopy();
    if (old) { opts.told?.({ origin: 'local-fallback', asOf: dated(old.copy), error: e }); return old.value; }
    throw e;
  }
}
