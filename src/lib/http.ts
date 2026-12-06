import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cacheRoot, writeFileAtomic } from './cache.js';
import { acquire, hostKey } from './slots.js';
import { UpstreamError, admit, classify, classifyStatus, fallbackEligible, reasonOf, report, stillDown, type Availability } from './upstreams.js';
import { announce, inRun, record, say } from './provenance.js';
import { answerKey, keepAnswer, lastAnswer } from './lastAnswer.js';
import { checkImage, checkOverpass, overpassRemark, type ImageKind } from './validate.js';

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
  // The caller's own signal, when it has one, stops the request and the
  // retries: a lookup raced against others is called off once one answers.
  const cancel = init.signal ?? undefined;

  // A service called down is not asked at all: its caller's copy stands in.
  const gate = await admit(url);
  if (!gate.live) throw skipped(url, opts.label, gate.reason);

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
      if (!gate.probe) {
        const down = await stillDown(url);
        if (down) throw skipped(url, opts.label, down);
      }
    }
    cancel?.throwIfAborted();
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
      // closes its breaker. A caller that judges the answer itself says so.
      if (!opts.judged && res.ok && !/text\/html/i.test(res.headers.get('content-type') ?? '')) report(url, 'ok');
      return holdUntilRead(res, release, timeoutMs);
    } catch (e) {
      release();
      if (cancel?.aborted) throw e;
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
  report(url, failed.availability, failed.reason);
  failed.reported = true;
  throw failed;
}

const hostOf = (url: string) => { try { return new URL(url).host; } catch { return url; } };

/** The failure of a request its service's breaker or UPSTREAM_DOWN did not let go out. */
function skipped(url: string, label: string | undefined, reason: string): UpstreamError {
  return new UpstreamError(`${label ?? hostOf(url)} not asked: ${reason}`, 'unavailable', reason === 'UPSTREAM_DOWN' ? 'UPSTREAM_DOWN' : `${hostOf(url)} ${reason}`, { reported: true });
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
 * least `minBytes` long): anything else, a maintenance page above all, is the
 * service not answering, not a picture. With `source` too, inside a pipeline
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
  const notAPicture = (b: Uint8Array) => (opts.expect ? checkImage(b, { kinds, minBytes: opts.minBytes }) : null);
  try {
    let lastErr: unknown;
    for (let i = 0; i < reads; i++) {
      if (i) { opts.onRetry?.(i, String(lastErr ?? 'retry')); await new Promise((r) => setTimeout(r, Math.min((opts.baseDelayMs ?? 1500) * 2 ** (i - 1), 15_000))); }
      const res = await retryFetch(url, {}, { ...opts, judged: true });
      if (!res.ok) {
        const a = classifyStatus(res.status);
        report(url, a, `${hostOf(url)} HTTP ${res.status}`);
        throw new UpstreamError(`${label} HTTP ${res.status}`, a, `${hostOf(url)} HTTP ${res.status}`, { status: res.status, reported: true });
      }
      let bytes: Uint8Array;
      try { bytes = new Uint8Array(await res.arrayBuffer()); } catch (e) { lastErr = e; continue; }
      const problem = notAPicture(bytes);
      if (problem) {
        report(url, 'unavailable', `${hostOf(url)} answered ${problem}`);
        throw new UpstreamError(`${label} answered ${problem}`, 'unavailable', `${hostOf(url)} answered ${problem}`, { reported: true });
      }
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
 * is always tried first: it is fast, unmetered and unaffected by the public
 * network's outages. Public mirrors remain as a fallback.
 */
function overpassEndpoints(): string[] {
  const local = process.env.OVERPASS_LOCAL?.trim();
  return local ? [local, ...PUBLIC_MIRRORS] : PUBLIC_MIRRORS;
}

export async function overpassQuery(
  query: string,
  opts: { rounds?: number; timeoutMs?: number; log?: (m: string) => void } = {},
): Promise<any> {
  // Disk cache: the public Overpass network is regularly unavailable, so a
  // previous successful answer for the same query is far better than nothing.
  const key = createHash('sha1').update(query).digest('hex').slice(0, 16);
  const cacheFile = join(osmCacheDir(), `${key}.json`);
  // Against a local Overpass the cache is nearly pointless and actively harmful
  // to accuracy: queries are fast and free, and the database is rebuilt weekly,
  // so a month-old answer would silently outlive the data it came from. Keep a
  // short window to absorb bursts, and keep writing the file either way — the
  // stale-cache fallback below still covers a local outage.
  const maxAgeMs = process.env.OVERPASS_LOCAL ? 6 * 3600 * 1000 : 30 * 24 * 3600 * 1000;
  try {
    const st = statSync(cacheFile);
    if (Date.now() - st.mtimeMs < maxAgeMs) {
      return JSON.parse(readFileSync(cacheFile, 'utf8'));
    }
  } catch { /* no cache yet */ }

  const rounds = opts.rounds ?? 2;
  const timeoutMs = opts.timeoutMs ?? (process.env.OVERPASS_LOCAL ? 90_000 : 40_000);
  // Each mirror's own failure in the last round, so a run that could reach
  // none says why of every one rather than only of the last tried.
  let failures: string[] = [];

  for (let round = 0; round < rounds; round++) {
    failures = [];
    if (round) {
      const wait = Math.min(8_000 * round, 16_000);
      opts.log?.(`  OSM busy, waiting ${Math.round(wait / 1000)}s before retry ${round + 1}/${rounds}`);
      await new Promise((r) => setTimeout(r, wait));
    }
    for (const mirror of overpassEndpoints()) {
      const release = await acquire(hostKey(mirror));
      try {
        const res = await fetch(mirror, {
          method: 'POST',
          headers: { 'User-Agent': OVERPASS_UA },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) { failures.push(`${new URL(mirror).host} HTTP ${res.status}`); continue; }
        const text = await res.text();
        if (!text.trimStart().startsWith('{')) {  // HTML error page
          failures.push(`${new URL(mirror).host} non-JSON response`);
          continue;
        }
        try {
          mkdirSync(osmCacheDir(), { recursive: true });
          writeFileAtomic(cacheFile, text);
        } catch { /* cache is optional */ }
        return JSON.parse(text);
      } catch (e: any) {
        // fetch's own message is only "fetch failed"; the reason is its cause.
        const why = e?.name === 'TimeoutError' ? `timed out after ${timeoutMs / 1000} s` : e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e);
        failures.push(`${new URL(mirror).host} ${why}`);
      } finally {
        release();
      }
    }
  }
  // Every mirror failed — serve a stale cached answer if we have one.
  try {
    const stale = readFileSync(cacheFile, 'utf8');
    opts.log?.('  OSM unavailable — using cached data from an earlier run');
    return JSON.parse(stale);
  } catch { /* nothing cached */ }
  throw new Error(`no Overpass mirror answered: ${failures.join('; ')}`);
}
