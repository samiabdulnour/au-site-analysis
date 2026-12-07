// Between src/lib/arcgis.ts and the local copies: what the MIRROR setting
// makes of each layer query.
//
//   unset / off   nothing: every query goes to its service, as before.
//   copy          the same, and the layer is noted so the copier
//                 (src/mirror/daemon.ts) knows it is one the app reads.
//   verify        the service still answers; the copy is asked too, and where
//                 the two differ it is written to out/.mirror/verify.ndjson.
//                 What a drawing is made from does not change.
//   read          the copy answers when it can and is not too old; the service
//                 otherwise. If the service then fails, an old copy is better
//                 than no drawing, and it answers after all (unless the caller
//                 says the failure is not one a copy may cover). The caller is
//                 told each time a copy answered, so the sheets can say so.

import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { GeoJSONFC } from '../lib/arcgis.js';
import { answerLocally, copyAgeDays, type LocalQuery } from './read.js';
import { maxAgeDays } from './schedule.js';
import { copyMeta, layerKey, MIRROR_DIR } from './store.js';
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
 * within its shelf life, read first; 'local-fallback' for an older one that
 * stood in when the service failed (`error` is that failure). `asOf` is when
 * the copy was completed.
 */
export interface CopyAnswered { origin: 'local-verified' | 'local-fallback'; asOf: string; error?: unknown }

export interface GateOpts {
  /** Told whenever a copy answers in read mode. */
  told?: (how: CopyAnswered) => void;
  /** May an old copy stand in for this failure of the service? Unless said, it may for any. */
  standsIn?: (error: unknown) => boolean;
}

function completedAt(layerUrl: string): string {
  const at = copyMeta(layerUrl)?.completedAt;
  return new Date(typeof at === 'number' ? at : Date.now()).toISOString();
}

export async function throughMirror<T extends GeoJSONFC | number>(layerUrl: string, query: LocalQuery, live: () => Promise<T>, opts: GateOpts = {}): Promise<T> {
  const mode = mirrorMode();
  if (mode === 'off') return live();
  note(layerUrl, 'where' in query ? query.where : undefined);
  if (mode === 'copy') return live();

  if (mode === 'verify') {
    const t0 = performance.now();
    let fromService: T;
    try { fromService = await live(); }
    catch (e) {
      // The service failed where the copy had an answer: worth knowing when deciding whether to read from the copies.
      try { if (answerLocally(layerUrl, query) !== null) record(layerUrl, query, '', -1, { live: performance.now() - t0, local: 0 }, true); } catch { /* the check is a convenience */ }
      throw e;
    }
    const t1 = performance.now();
    try {
      const fromCopy = answerLocally(layerUrl, query);
      if (fromCopy !== null) {
        const generalised = query.kind === 'extent' && Number(query.extra?.maxAllowableOffset) > 0;
        record(layerUrl, query, difference(fromService, fromCopy, generalised),
          typeof fromService === 'number' ? fromService : fromService.features.length, { live: t1 - t0, local: performance.now() - t1 });
      }
    } catch (e) { if (process.env.MIRROR_DEBUG) console.error('[mirror] verify:', e); }
    return fromService;
  }

  // read
  const age = copyAgeDays(layerUrl);
  if (age !== null && age <= maxAgeDays(layerUrl)) {
    const fromCopy = answerLocally(layerUrl, query);
    if (fromCopy !== null) { opts.told?.({ origin: 'local-verified', asOf: completedAt(layerUrl) }); return fromCopy as T; }
  }
  try { return await live(); }
  catch (e) {
    if (opts.standsIn && !opts.standsIn(e)) throw e;
    const old = age !== null ? answerLocally(layerUrl, query) : null;
    if (old !== null) { opts.told?.({ origin: 'local-fallback', asOf: completedAt(layerUrl), error: e }); return old as T; }
    throw e;
  }
}
