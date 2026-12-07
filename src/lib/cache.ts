// A file cache on the output volume for the slow or unchanging feeds the
// deck reads: a census table never changes, a projection file changes once
// a year, a council-wide list of applications once a day. Each caller
// names its folder and its shelf life; a miss or an unwritable volume is
// simply a fetch.
//
// An entry past its shelf life is not thrown away. When the fetch that should
// replace it fails because the source is down (src/lib/upstreams.ts says
// which failures mean that), the old entry is served instead, recorded in the
// run's ledger as a last answer with the date it was kept, and logged as a
// LOCAL line (src/lib/provenance.ts). A request the source refused (a 4xx) is
// a fault, not maintenance: the copy is not used to hide it, and the log says
// a copy was there. And nothing is written that is not the data: an answer
// that is a web page, empty, or an upstream's error counts as the source not
// answering, so a maintenance page is never kept and later served as the copy.
// Nor is a value that a copy stood in for somewhere inside its fetcher (an
// Overpass last answer under the buildings, say): kept with today's date it
// would come back as fresh, and be recorded live.

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { announce, record, say, sourceForFolder, sydneyDay, watched, type ProvenanceEntry } from './provenance.js';
import { UpstreamError, classify, fallbackEligible, hostOfFailure, reasonOf } from './upstreams.js';
import { checkText, checkValue } from './validate.js';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'out', '.cache');

/** Where every cache lives: out/.cache, or SITE_CACHE_DIR (a test's own folder, say). */
export function cacheRoot(): string { return process.env.SITE_CACHE_DIR?.trim() || DEFAULT_ROOT; }

export const DAY_MS = 24 * 3600 * 1000;

const safe = (s: string) => s.toLowerCase().replace(/[^a-z0-9.+-]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);

/** The cached text for `key` in `folder` and when it was kept, whatever its age; null when there is none. */
export function readCachedEntry(folder: string, key: string): { text: string; keptAt: Date } | null {
  const file = join(cacheRoot(), safe(folder), safe(key));
  try {
    const st = statSync(file);
    return { text: readFileSync(file, 'utf8'), keptAt: st.mtime };
  } catch { return null; }
}

/** The cached text for `key` in `folder` if it is younger than `maxAgeMs`, else null. */
export function readCached(folder: string, key: string, maxAgeMs: number): string | null {
  const file = join(cacheRoot(), safe(folder), safe(key));
  try {
    if (Date.now() - statSync(file).mtimeMs < maxAgeMs) return readFileSync(file, 'utf8');
  } catch { /* no cache */ }
  return null;
}

export function writeCached(folder: string, key: string, text: string): void {
  try {
    const dir = join(cacheRoot(), safe(folder));
    mkdirSync(dir, { recursive: true });
    writeFileAtomic(join(dir, safe(key)), text);
  } catch { /* the cache is optional */ }
}

/**
 * Written beside and moved into place. Jobs run side by side (src/worker.ts)
 * and share this cache, so one job reading what another is halfway through
 * writing would take half a census table for the whole of it.
 */
export function writeFileAtomic(file: string, data: string | Uint8Array): void {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

export interface CacheOpts<T> {
  /** The layer as the ledger and log name it; by default from the folder (src/lib/provenance.ts sourceForFolder). */
  source?: { sourceId: string; label: string };
  /**
   * Why an answer is not the data, or null when it is. An answer with a reason
   * is not kept and counts as the source not answering (so a kept copy may
   * stand in). Checked after the built-in check: text must be neither empty
   * nor a web page, JSON must not be an upstream's error.
   */
  validate?: (value: T) => string | null;
  /** False for a good answer that should still not be kept (one the fetcher could get only in part). */
  keep?: (value: T) => boolean;
  /** cachedText only: a web page is the answer expected (a listing scraped from HTML). */
  html?: boolean;
  /** Where LOCAL and WARN lines go; the run's own log unless said. */
  log?: (m: string) => void;
}

/** `fetchText()` once per `maxAgeMs`, through the cache; an expired entry when the source is down. */
export async function cachedText(folder: string, key: string, maxAgeMs: number, fetchText: () => Promise<string>, opts: CacheOpts<string> = {}): Promise<string> {
  const check = (t: string) => checkText(t, { html: opts.html }) ?? opts.validate?.(t) ?? null;
  return through(folder, key, maxAgeMs, opts, (t) => (check(t) ? undefined : t), async () => {
    const text = await fetchText();
    const problem = check(text);
    if (problem) throw notTheData(folder, opts, problem, 'unavailable');
    return { value: text, text };
  });
}

/** `fetchValue()` once per `maxAgeMs`, JSON on disk; an expired entry when the source is down. */
export async function cachedJson<T>(folder: string, key: string, maxAgeMs: number, fetchValue: () => Promise<T>, opts: CacheOpts<T> = {}): Promise<T> {
  const parse = (t: string): T | undefined => {
    try { const v = JSON.parse(t) as T; return checkValue(v) || opts.validate?.(v) ? undefined : v; } catch { return undefined; }
  };
  return through(folder, `${key}.json`, maxAgeMs, opts, parse, async () => {
    const value = await fetchValue();
    if (value === undefined) return { value, text: null };              // nothing to keep, as it always was
    const problem = checkValue(value);
    if (problem) throw notTheData(folder, opts, problem, classify(value) === 'bug' ? 'bug' : 'unavailable');
    const own = opts.validate?.(value);
    if (own) throw notTheData(folder, opts, own, 'unavailable');
    return { value, text: JSON.stringify(value) };
  });
}

function notTheData(folder: string, opts: CacheOpts<any>, problem: string, a: 'unavailable' | 'bug'): UpstreamError {
  const label = (opts.source ?? sourceForFolder(folder)).label;
  return new UpstreamError(`${label}: the answer was ${problem}`, a, `${label} answered ${problem}`);
}

/**
 * The cache's one path: a fresh entry as it is; else the fetch, kept if it
 * may be; else, when the source is down, the expired entry, labelled.
 */
async function through<T>(
  folder: string, file: string, maxAgeMs: number, opts: CacheOpts<T>,
  parse: (text: string) => T | undefined,
  fetch: () => Promise<{ value: T; text: string | null }>,
): Promise<T> {
  const source = opts.source ?? sourceForFolder(folder);
  const entry = readCachedEntry(folder, file);
  const kept = entry ? parse(entry.text) : undefined;
  if (entry && kept !== undefined && Date.now() - entry.keptAt.getTime() < maxAgeMs) {
    // Within its shelf life: as good as live, as it always was.
    record({ ...source, origin: 'live', asOf: entry.keptAt.toISOString() });
    return kept;
  }
  let got: { value: T; text: string | null };
  let leaned: { copy?: ProvenanceEntry; unkept?: string };
  try {
    const w = await watched(fetch);
    got = w.value;
    leaned = w;
  } catch (e) {
    const a = classify(e, { callerTimeout: true });
    if (entry && kept !== undefined && fallbackEligible(a)) {
      // the host from the failure, for a reason that does not name it (UPSTREAM_DOWN)
      const host = hostOfFailure(e);
      announce({ ...source, origin: 'last-answer', asOf: entry.keptAt.toISOString(), reason: reasonOf(e), ...(host ? { host } : {}) }, opts.log);
      return kept;
    }
    if (entry && kept !== undefined && a === 'bug') {
      say(`  WARN ${source.label}: ${reasonOf(e)}; a refused request is a fault to fix, not maintenance, so the copy kept ${sydneyDay(entry.keptAt)} is not used`, opts.log);
    }
    throw e;
  }
  // A value a copy stood in for somewhere inside is as old as that copy: it is
  // drawn, recorded as that copy, and not kept, or it would come back as a
  // fresh entry with today's date. Nor is one with a layer missing kept.
  const { copy, unkept } = leaned;
  if (got.text !== null && !copy && !unkept && opts.keep?.(got.value) !== false) writeCached(folder, file, got.text);
  if (copy) record({ ...source, origin: copy.origin, asOf: copy.asOf, reason: copy.reason, host: copy.host, sourceCurrency: copy.sourceCurrency });
  else record({ ...source, origin: 'live', asOf: new Date().toISOString() });
  return got.value;
}

/** A small CSV reader: quoted fields, embedded commas and quotes, CRLF, a BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const header = (rows.shift() ?? []).map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}
