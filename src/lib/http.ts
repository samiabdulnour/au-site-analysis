import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cacheRoot, writeFileAtomic } from './cache.js';
import { acquire, hostKey } from './slots.js';
import { UpstreamError, admit, classify, classifyArcgisError, classifyStatus, fallbackEligible, reasonOf, report, stillDown, type Availability } from './upstreams.js';
import { announce, inRun, notToKeep, record, say } from './provenance.js';
import { answerKey, keepAnswer, lastAnswer } from './lastAnswer.js';
import { checkImage, checkOverpass, looksLikeHtml, overpassRemark, type ImageKind } from './validate.js';

const osmCacheDir = () => join(cacheRoot(), 'osm');

// Shared resilient HTTP helpers. Every upstream this tool uses is a free
// public service that sheds load without warning (503/504) or rate-limits
// (429), so all of them go through here: exponential backoff with jitter,
// retry on transient status codes and network errors.
//
// And every one of them goes down for maintenance now and then. Each request
// asks the service's circuit breaker first (src/lib/upstreams.ts): a service
// the breaker or UPSTREAM_DOWN calls down is not waited on, the request fails
// at once and its caller goes to its copy. A request that fails tells the
// breaker what the failure meant, once, when it has given up.

export interface RetryOpts {
  attempts?: number;
  timeoutMs?: number;
  baseDelayMs?: number;
  label?: string;
  /** Called before each retry — useful for logging long waits. */
  onRetry?: (attempt: number, reason: string) => void;
  /**
   * Whether `timeoutMs` is the caller's own choice. A timeout the caller chose
   * (the geocoder's 150 s cold scans, the aerial's 120 s steps) is 'slow', not
   * the service being down, and never opens its breaker. True whenever
   * `timeoutMs` is given, unless said; getJson says so only when its own
   * caller gave one.
   */
  ownTimeout?: boolean;
  /**
   * The caller reads the answer and tells the breaker itself whether it was
   * one (getJson, fetchBytes): a 200 may still be a maintenance page, or
   * ArcGIS JSON saying the service is stopped. Otherwise a 2xx that is not a
   * web page counts as the service answering.
   */
  judged?: boolean;
  /**
   * The caller tells the breaker every outcome itself, the final failure
   * too: the aerial's export answers an oversized request with a 500, which
   * is the request's fault, not the service being down, and is stepped down
   * from rather than counted. Implies `judged`.
   */
  untold?: boolean;
  /**
   * Background work beside the drawings (the copier of src/mirror/), kept
   * out of the breaker they share. Before each try the breaker is asked, and
   * a service it or UPSTREAM_DOWN calls down is not asked at all; but how a
   * request went is never told, by this or by the caller (a heavy page the
   * copier steps down from is not the service down, and its answer is not
   * the service back), and the probe of a half-open breaker is left to a
   * drawing.
   */
  aside?: boolean;
}

const TRANSIENT = new Set([408, 425, 429, 500, 502, 503, 504, 522, 524]);

// The single identity every outbound request carries, so the firewalls and
// WAFs in front of the public and NSW-government endpoints this tool fetches
// can tell an honest, documented crawler from an anonymous scraper. The `+`
// URL is the convention (as Googlebot uses) for "read about this bot here":
// it points at the public repo, whose SECURITY.md and /.well-known/security.txt
// say what the tool does, how lightly it fetches, and how to contact or block
// it. An operator can set SITE_ANALYSIS_CONTACT (an email or URL) to add a
// direct contact to the identity. Centralised here so there is exactly one
// string to verify; retryFetch applies it unless a caller sets its own.
export const USER_AGENT = buildUserAgent();

function buildUserAgent(): string {
  const base = 'au-site-analysis/1.0 (NSW architectural site-analysis tool; +https://github.com/samiabdulnour/au-site-analysis)';
  const contact = process.env.SITE_ANALYSIS_CONTACT?.trim();
  return contact ? base.replace(/\)$/, `; ${contact})`) : base;
}

export async function retryFetch(
  url: string,
  init: RequestInit = {},
  opts: RetryOpts = {},
): Promise<Response> {
  const attempts = opts.attempts ?? 5;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const base = opts.baseDelayMs ?? 1500;
  const ownTimeout = opts.ownTimeout ?? opts.timeoutMs !== undefined;
  let lastErr: unknown;
  let lastStatus: number | undefined;

  // Attach the shared identity unless the caller named its own User-Agent.
  // Without this, Node's fetch sends "node", which WAFs routinely block.
  const headers = new Headers(init.headers);
  if (!headers.has('user-agent')) headers.set('User-Agent', USER_AGENT);
  const contact = process.env.SITE_ANALYSIS_CONTACT?.trim();
  if (contact && contact.includes('@') && !contact.includes('/') && !headers.has('from')) {
    headers.set('From', contact);
  }
  const request: RequestInit = { ...init, headers };
  // A caller that asked for a web page (a listing scraped from HTML) is answered by one.
  const wantsHtml = /text\/html/i.test(headers.get('accept') ?? '');
  // The caller's own signal, when it has one, stops the request and the
  // retries: a lookup raced against others is called off once one answers.
  const cancel = init.signal ?? undefined;

  // A service called down is not asked at all: its caller's copy stands in.
  const gate = await admit(url, { aside: opts.aside });
  if (!gate.live) throw skipped(url, opts.label, gate.reason);
  const telling = !opts.untold && !opts.aside;
  // A probe its caller called off proved nothing either way: let the next request probe
  // now, rather than the service staying shut until the probe's lease runs out.
  const calledOff = () => { if (gate.probe) report(url, 'slow'); };

  for (let i = 0; i < attempts; i++) {
    if (i) {
      // exponential backoff with jitter, capped so a run cannot stall forever
      const delay = Math.min(base * 2 ** (i - 1), 30_000) * (0.7 + Math.random() * 0.6);
      opts.onRetry?.(i, String(lastErr ?? 'retry'));
      await new Promise<void>((r) => {
        const t = setTimeout(r, delay);
        cancel?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true });
      });
      // Called down by other requests while this one waited: no more tries.
      // The probe of a half-open breaker keeps its own patience.
      if (opts.aside) {
        const again = await admit(url, { aside: true });
        if (!again.live) throw skipped(url, opts.label, again.reason);
      } else if (!gate.probe) {
        const down = await stillDown(url);
        if (down) throw skipped(url, opts.label, down);
      }
    }
    if (cancel?.aborted) { calledOff(); cancel.throwIfAborted(); }
    // One slot of the host's, held to the end of the body rather than to the
    // headers: a 20 MB imagery export is still a request in flight while it
    // downloads. The backoff above waits outside it, so a host that is shedding
    // load is not also holding the slot another job is waiting for.
    const release = await acquire(hostKey(url));
    try {
      cancel?.throwIfAborted();
      const timeout = AbortSignal.timeout(timeoutMs);
      const res = await fetch(url, { ...request, signal: cancel ? AbortSignal.any([cancel, timeout]) : timeout });
      if (TRANSIENT.has(res.status)) {
        release();
        lastStatus = res.status;
        lastErr = new Error(`${opts.label ?? url} -> HTTP ${res.status}`);
        continue;
      }
      // An answer: the service is up, its count starts again, and a probe
      // closes its breaker. A web page is one only where a page was asked
      // for; elsewhere it may be the maintenance page. A status that is not a
      // success, handed to the caller as it always was, is told for what it
      // means (a refusal frees a probe, an origin's 5xx counts). A caller that
      // judges the answer itself (getJson, fetchBytes) tells the breaker itself.
      if (telling && !opts.judged) {
        if (!res.ok) report(url, classifyStatus(res.status), `${hostOf(url)} HTTP ${res.status}`);
        else if (wantsHtml || !/text\/html/i.test(res.headers.get('content-type') ?? '')) report(url, 'ok');
      }
      return holdUntilRead(res, release, timeoutMs);
    } catch (e) {
      release();
      if (cancel?.aborted) { calledOff(); throw e; }
      lastStatus = undefined;
      lastErr = e;   // network error / timeout — retry
    }
  }
  const host = hostOf(url);
  let failed: UpstreamError;
  if (lastStatus !== undefined) {
    failed = new UpstreamError((lastErr as Error).message, classifyStatus(lastStatus), `${host} HTTP ${lastStatus}`, { status: lastStatus });
  } else if ((lastErr as any)?.name === 'TimeoutError') {
    // fetch's own word for a timeout is "The operation was aborted due to
    // timeout", which names neither the service nor how long it was given; that
    // sentence is what reached the page when a sheet failed on one.
    failed = new UpstreamError(`${opts.label ?? host} did not answer within ${timeoutMs / 1000} s (${attempts} ${attempts === 1 ? 'try' : 'tries'})`,
      ownTimeout ? 'slow' : 'unavailable', `${host} did not answer within ${timeoutMs / 1000} s`, { cause: lastErr });
  } else {
    const e = lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    failed = new UpstreamError(e.message, classify(e, { callerTimeout: ownTimeout }), reasonOf(e, url), { cause: e });
  }
  if (telling) {
    report(url, failed.availability, failed.reason);
    failed.reported = true;
  }
  throw failed;
}

const hostOf = (url: string) => { try { return new URL(url).host; } catch { return url; } };

/** The failure of a request its service's breaker or UPSTREAM_DOWN did not let go out. */
function skipped(url: string, label: string | undefined, reason: string): UpstreamError {
  return new UpstreamError(`${label ?? hostOf(url)} not asked: ${reason}`, 'unavailable', reason === 'UPSTREAM_DOWN' ? 'UPSTREAM_DOWN' : `${hostOf(url)} ${reason}`,
    { reported: true, host: hostOf(url), unsent: true });
}

/**
 * A download read whole, tried again when the connection is cut while the
 * body is still arriving. retryFetch tries again until a server starts to
 * answer; a transfer that stops part-way ("terminated") fails after that, in
 * the caller's read, where nothing tried again: a deck lost its elevation
 * model, and with it the topography page, to one dropped connection. A status
 * that is not a success is the caller's to judge, so it is thrown at once
 * with the label, not tried again here (retryFetch has already waited out the
 * passing ones).
 *
 * `expect` says the bytes must be a picture (by their first bytes, and at
 * least `minBytes` long): anything else is not the download, and is told to
 * the breaker for what it is (notThePicture: a maintenance page counts, an
 * ArcGIS refusal never does). Without it, an empty body or a web
 * page is still not the download. With `source` too, inside a pipeline
 * run, each good download is kept as the request's last answer and, when the
 * service is down, the last answer is returned instead, recorded and logged.
 */
export async function fetchBytes(url: string, opts: RetryOpts & {
  /** How many times the whole download is tried: three unless said. */
  reads?: number;
  /** The bytes must be a picture of these kinds ('image' for any of png, jpeg and tiff). */
  expect?: 'image' | ImageKind | ImageKind[];
  /** The smallest a whole picture can be; 100 bytes unless said. */
  minBytes?: number;
  /** Names the layer, and asks for its last answer to be kept and stood in (inside a run). */
  source?: { sourceId: string; label: string };
  log?: (m: string) => void;
} = {}): Promise<Uint8Array> {
  const reads = Math.max(1, opts.reads ?? 3);
  const label = opts.label ?? hostOf(url);
  const keeping = !!opts.source && inRun();
  const kinds = opts.expect === undefined || opts.expect === 'image' ? undefined : Array.isArray(opts.expect) ? opts.expect : [opts.expect];
  // Whatever is expected, nothing and a web page are never the download: kept
  // as a last answer, a maintenance page would be served for ever.
  const notAPicture = (b: Uint8Array) => (opts.expect ? checkImage(b, { kinds, minBytes: opts.minBytes })
    : !b.length ? 'nothing'
      : looksLikeHtml(new TextDecoder().decode(b.subarray(0, 1024))) ? 'a web page, not the download' : null);
  try {
    let lastErr: unknown;
    for (let i = 0; i < reads; i++) {
      if (i) { opts.onRetry?.(i, String(lastErr ?? 'retry')); await new Promise((r) => setTimeout(r, Math.min((opts.baseDelayMs ?? 1500) * 2 ** (i - 1), 15_000))); }
      const res = await retryFetch(url, {}, { ...opts, judged: true });
      if (!res.ok) {
        // The refusal's body is let go: unread, it held its host's slot until the timeout (holdUntilRead), so a
        // panel of tiles the service has none of kept the host from every other request for half a minute.
        await res.body?.cancel().catch(() => {});
        const a = classifyStatus(res.status);
        report(url, a, `${hostOf(url)} HTTP ${res.status}`);
        throw new UpstreamError(`${label} HTTP ${res.status}`, a, `${hostOf(url)} HTTP ${res.status}`, { status: res.status, reported: true });
      }
      let bytes: Uint8Array;
      try { bytes = new Uint8Array(await res.arrayBuffer()); } catch (e) { lastErr = e; continue; }
      const problem = notAPicture(bytes);
      if (problem) throw notThePicture(url, label, bytes, problem, (m) => say(m, opts.log), opts.source?.label);
      report(url, 'ok');
      if (keeping) {
        keepAnswer(answerKey(url), bytes);
        record({ ...opts.source!, origin: 'live', asOf: new Date().toISOString(), host: hostOf(url) });
      }
      return bytes;
    }
    const cut = new UpstreamError(`${label} was cut off while downloading (${reads} tries): ${(lastErr as any)?.message ?? lastErr}`,
      'unavailable', `${hostOf(url)} cut the download off`, { cause: lastErr });
    report(url, 'unavailable', cut.reason);
    cut.reported = true;
    throw cut;
  } catch (e) {
    const a = classify(e, { callerTimeout: opts.ownTimeout ?? opts.timeoutMs !== undefined });
    if (keeping && fallbackEligible(a)) {
      const kept = lastAnswer(answerKey(url));
      if (kept && !notAPicture(kept.value)) {
        announce({ ...opts.source!, origin: 'last-answer', asOf: kept.keptAt.toISOString(), reason: reasonOf(e, url), host: hostOf(url) }, opts.log);
        return new Uint8Array(kept.value);
      }
    }
    throw e;
  }
}

/**
 * Why a download that should have been a picture was not, told to the
 * service's breaker for what it means. Nothing, or a web page, is the service
 * not being itself (its maintenance page). ArcGIS JSON with an `error` is
 * read like any ArcGIS answer: a 5xx code or "not started" is the service
 * down, a 4xx code a request it refused (a fault of ours, never counted), and
 * its code is the error's status, so a tile service's "404" is a missing tile
 * as an HTTP 404 is. Anything else that is not the picture (another kind, cut
 * short, bytes of no kind) says nothing sure about the service: a copy may
 * stand in, but the breaker does not count it, and a probe it met is freed.
 */
function notThePicture(url: string, label: string, bytes: Uint8Array, problem: string, warn: (m: string) => void, layer = label): UpstreamError {
  const host = hostOf(url);
  const text = new TextDecoder().decode(bytes.subarray(0, 4096));
  if (!bytes.length || looksLikeHtml(text)) {
    report(url, 'unavailable', `${host} answered ${problem}`);
    return new UpstreamError(`${label} answered ${problem}`, 'unavailable', `${host} answered ${problem}`, { reported: true });
  }
  let err: any = null;
  if (text.trimStart().startsWith('{')) { try { err = JSON.parse(new TextDecoder().decode(bytes))?.error ?? null; } catch { /* not JSON after all */ } }
  if (err && typeof err === 'object') {
    const a = classifyArcgisError(err);
    const code = Number(err.code) || undefined;
    const words = String(err.message ?? `code ${err.code ?? '?'}`).slice(0, 80);
    // Worded so the sheets read a refusal as one, not as the portal down.
    const reason = a === 'bug' ? `${host} code ${err.code ?? '?'}, a refused request (${words})` : `${host} ${words}`;
    report(url, a, reason);
    // A refusal is a fault to fix, said as one and covered by no copy; a missing resource (404) is the caller's to judge.
    if (a === 'bug' && code !== 404) warn(`  WARN ${layer}: ${reason}: a fault to fix, not maintenance`);
    return new UpstreamError(`${label} -> ${JSON.stringify(err).slice(0, 200)}`, a, reason, { status: code, reported: true });
  }
  report(url, 'slow', `${host} answered ${problem}`);
  return new UpstreamError(`${label} answered ${problem}`, 'unavailable', `${host} answered ${problem}`, { reported: true });
}

/**
 * The response, with `release` called once its body has been read to the end,
 * failed, or been cancelled. A caller that looks at the status and never reads
 * the body would hold the slot for ever, so it also goes back after the
 * request's own timeout, by which time the fetch would have given up anyway.
 */
function holdUntilRead(res: Response, release: () => void, timeoutMs: number): Response {
  if (!res.body) { release(); return res; }
  setTimeout(release, timeoutMs).unref();
  const reader = res.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(ctl) {
      try {
        const { done, value } = await reader.read();
        if (done) { release(); ctl.close(); } else ctl.enqueue(value);
      } catch (e) { release(); ctl.error(e); }
    },
    cancel(reason) { release(); return reader.cancel(reason); },
  });
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

/**
 * Overpass with mirror rotation. Public instances rate-limit per IP and shed
 * load constantly; trying every mirror per round beats hammering one.
 */
// Run by four different operators, so one operator's outage leaves others:
// on 6 December 2026 all three overpass-api.de hosts and kumi were down for
// hours while private.coffee and mail.ru answered. overpass.osm.jp no longer
// resolves and is gone from the list.
const PUBLIC_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

// overpass-api.de answers 406 to a request that does not say who is asking
// (fetch's own User-Agent is just "node"), so every query names the tool via
// the shared identity used for every other upstream.
const OVERPASS_UA = USER_AGENT;

/**
 * A local Overpass (OVERPASS_LOCAL, e.g. http://127.0.0.1:12345/api/interpreter)
 * is tried first: it is fast, unmetered and unaffected by the public
 * network's outages. Public mirrors remain as a fallback.
 *
 * But it holds only its extract (the BBBike Sydney one today), and outside
 * that it answers a valid, empty JSON: regional sheets were drawn with no
 * buildings and no stops, and no warning. So the extract's coverage is read
 * (OVERPASS_LOCAL_BBOX, else the file deploy/ensure-overpass.sh writes to
 * /var/lib/site-analyst/overpass.coverage, which the app sees at /hostinfo),
 * the local Overpass is not asked about a window outside it, and when the
 * coverage is not known an empty local answer is not believed until the
 * public mirrors have been tried.
 */
export interface Bbox { south: number; west: number; north: number; east: number }

/** "south,west,north,east" as numbers, or null when it is not four sane ones. */
function parseBbox(text: string | undefined): Bbox | null {
  const m = text?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const [south, west, north, east] = m.slice(1, 5).map(Number);
  if (!(south < north && west < east && south >= -90 && north <= 90 && west >= -180 && east <= 180)) return null;
  return { south, west, north, east };
}

/** The local Overpass's extract, or null when nobody has said what it covers. */
export function localCoverage(): Bbox | null {
  const env = process.env.OVERPASS_LOCAL_BBOX?.trim();
  if (env) return parseBbox(env);
  try {
    const file = process.env.OVERPASS_COVERAGE_FILE?.trim() || '/hostinfo/overpass.coverage';
    const line = readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    return parseBbox(line);
  } catch { return null; }
}

/** The window a query asks about: every (south,west,north,east) in it taken together; null when it names none. */
export function queryBbox(query: string): Bbox | null {
  let box: Bbox | null = null;
  const re = /(?:\(|\[bbox:)\s*(-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?)\s*[)\]]/g;
  for (const m of query.matchAll(re)) {
    const b = parseBbox(m[1]);
    if (!b) continue;
    box = box ? { south: Math.min(box.south, b.south), west: Math.min(box.west, b.west), north: Math.max(box.north, b.north), east: Math.max(box.east, b.east) } : b;
  }
  return box;
}

export const within = (a: Bbox, b: Bbox) => a.south >= b.south && a.north <= b.north && a.west >= b.west && a.east <= b.east;

/** OSM's answer read back from disk, if it is one: an older file may hold an error remark kept before they were refused. */
function readOsm(file: string): { data: any; keptAt: Date } | null {
  try {
    const st = statSync(file);
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return checkOverpass(data) ? null : { data, keptAt: st.mtime };
  } catch { return null; }
}

/**
 * The answer kept for a query, if there is one to believe. Answers are kept in
 * `<key>.v2.json`, written only once they were believed. A `<key>.json` was
 * kept by older code, which also kept the local Overpass's empty answers about
 * windows outside its extract: such a file is believed when it holds
 * something, and empty only where no local Overpass could have written it.
 */
function readKeptOsm(key: string): { data: any; keptAt: Date } | null {
  const kept = readOsm(join(osmCacheDir(), `${key}.v2.json`));
  if (kept) return kept;
  const older = readOsm(join(osmCacheDir(), `${key}.json`));
  if (!older) return null;
  return older.data.elements.length || !process.env.OVERPASS_LOCAL?.trim() ? older : null;
}

/** What a remark means: Overpass is up and said no, so it never counts toward a breaker. */
const remarkMeans = (remark: string): Availability => (/rate_limited|Dispatcher/i.test(remark) ? 'rate-limited' : 'slow');

export async function overpassQuery(
  query: string,
  opts: {
    rounds?: number; timeoutMs?: number; log?: (m: string) => void;
    /** Names the layer in the ledger and log ('osm', 'OpenStreetMap' unless said). */
    source?: { sourceId: string; label: string };
    /** The window asked about, when the query's own (south,west,north,east) do not say it. */
    bbox?: Bbox;
  } = {},
): Promise<any> {
  const source = opts.source ?? { sourceId: 'osm', label: 'OpenStreetMap' };
  // Disk cache: the public Overpass network is regularly unavailable, so a
  // previous successful answer for the same query is far better than nothing.
  const key = createHash('sha1').update(query).digest('hex').slice(0, 16);
  const cacheFile = join(osmCacheDir(), `${key}.v2.json`);
  const local = process.env.OVERPASS_LOCAL?.trim();
  // Against a local Overpass the cache is nearly pointless and actively harmful
  // to accuracy: queries are fast and free, and the database is rebuilt weekly,
  // so a month-old answer would silently outlive the data it came from. Keep a
  // short window to absorb bursts, and keep writing the file either way — the
  // stale-cache fallback below still covers a local outage.
  const maxAgeMs = local ? 6 * 3600 * 1000 : 30 * 24 * 3600 * 1000;
  const kept = readKeptOsm(key);
  if (kept && Date.now() - kept.keptAt.getTime() < maxAgeMs) {
    record({ ...source, origin: 'live', asOf: kept.keptAt.toISOString() });
    return kept.data;
  }

  const rounds = opts.rounds ?? 2;
  // A wait of this function's own choosing, as much as one its caller chose:
  // the queries ask the server for up to 90 s and more, so a heavy query that
  // outlasts the 40 s here is a slow answer, not a mirror down, and never
  // counts toward its breaker. A mirror that will not take the connection
  // (refused, reset, not found, its own connect timeout) still does.
  const timeoutMs = opts.timeoutMs ?? (local ? 90_000 : 40_000);
  // Ask the local Overpass only about a window inside its extract, when the extract is known.
  const coverage = local ? localCoverage() : null;
  const window = opts.bbox ?? queryBbox(query);
  const askLocal = !!local && !(coverage && window && !within(window, coverage));
  const trustLocalEmpty = !!(coverage && window);
  const endpoints = askLocal ? [local!, ...PUBLIC_MIRRORS] : PUBLIC_MIRRORS;
  // An empty local answer while the extract's coverage is unknown: held back until the public mirrors have been asked.
  let heldEmpty: any = null;
  // Each mirror's own failure in the last round, so a run that could reach
  // none says why of every one rather than only of the last tried.
  let failures: string[] = [];
  // Whether any server failed for want of being up (rather than refusing the query, a 4xx): only then may a copy stand in.
  let down = false;

  for (let round = 0; round < rounds; round++) {
    failures = [];
    if (round) {
      const wait = Math.min(8_000 * round, 16_000);
      opts.log?.(`  OSM busy, waiting ${Math.round(wait / 1000)}s before retry ${round + 1}/${rounds}`);
      await new Promise((r) => setTimeout(r, wait));
    }
    for (const mirror of endpoints) {
      if (mirror === local && heldEmpty) continue;
      const host = new URL(mirror).host;
      const gate = await admit(mirror);
      if (!gate.live) { down = true; failures.push(`${host} not asked (${gate.reason})`); continue; }
      const release = await acquire(hostKey(mirror));
      try {
        const res = await fetch(mirror, {
          method: 'POST',
          headers: { 'User-Agent': OVERPASS_UA },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const a = classifyStatus(res.status);
          report(mirror, a, `${host} HTTP ${res.status}`);
          down ||= fallbackEligible(a);
          failures.push(`${host} HTTP ${res.status}`);
          continue;
        }
        const text = await res.text();
        if (!text.trimStart().startsWith('{')) {  // HTML error page
          down = true;
          report(mirror, 'unavailable', `${host} non-JSON response`);
          failures.push(`${host} non-JSON response`);
          continue;
        }
        let data: any;
        try { data = JSON.parse(text); } catch {
          down = true;
          report(mirror, 'unavailable', `${host} broken JSON`);
          failures.push(`${host} broken JSON`);
          continue;
        }
        // An answer the server gave up on part-way: never drawn, never kept.
        const remark = overpassRemark(data);
        if (remark) { down = true; report(mirror, remarkMeans(remark)); failures.push(`${host} gave up: ${remark.slice(0, 120)}`); continue; }
        if (checkOverpass(data)) { down = true; report(mirror, 'unavailable', `${host} ${checkOverpass(data)}`); failures.push(`${host} ${checkOverpass(data)}`); continue; }
        report(mirror, 'ok');
        if (mirror === local && !trustLocalEmpty && !data.elements.length) {
          heldEmpty = data;
          failures.push(`${host} answered empty, and its extract's coverage is not known`);
          continue;
        }
        try {
          mkdirSync(osmCacheDir(), { recursive: true });
          writeFileAtomic(cacheFile, text);
        } catch { /* cache is optional */ }
        record({ ...source, origin: 'live', asOf: new Date().toISOString(), host });
        return data;
      } catch (e: any) {
        // fetch's own message is only "fetch failed"; the reason is its cause.
        const why = e?.name === 'TimeoutError' ? `timed out after ${timeoutMs / 1000} s` : e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e);
        const a = classify(e, { callerTimeout: true });
        report(mirror, a, `${host} ${why}`);
        down ||= fallbackEligible(a);
        failures.push(`${host} ${why}`);
      } finally {
        release();
      }
    }
  }
  // Every server refused the query (a 4xx): a fault to fix, not maintenance, so no copy hides it.
  if (!down && !heldEmpty) {
    const reason = failures[0] ?? 'every Overpass server refused the query';
    say(`  WARN ${source.label}: ${reason}, a refused query: a fault to fix, not maintenance`, opts.log);
    throw new UpstreamError(`no Overpass mirror answered: ${failures.join('; ')}`, 'bug', reason, { reported: true });
  }
  // Every mirror failed: the answer an earlier run kept for this query, labelled with its date.
  const stale = readKeptOsm(key);
  if (stale) {
    const reason = failures.length > 1 ? `${failures[0]}, and ${failures.length - 1} more did not answer` : failures[0] ?? 'no Overpass server answered';
    announce({ ...source, origin: 'last-answer', asOf: stale.keptAt.toISOString(), reason }, opts.log);
    return stale.data;
  }
  // No copy either: the local answer, empty as it was, is the only one there
  // is. It may be empty only because the window is outside the extract, so it
  // is drawn as empty but recorded NOT AVAILABLE, which the sheets say, and is
  // not kept here, nor by a cache around this call (src/lib/cache.ts).
  if (heldEmpty) {
    announce({ ...source, origin: 'not-available', asOf: new Date().toISOString(), host: new URL(local!).host,
      reason: 'only the local Overpass answered, with nothing, and what its extract covers is not known' }, opts.log);
    notToKeep('the local Overpass answered empty about a window its extract may not hold');
    return heldEmpty;
  }
  throw new UpstreamError(`no Overpass mirror answered: ${failures.join('; ')}`, 'unavailable', failures[0] ?? 'no Overpass server answered', { reported: true });
}
