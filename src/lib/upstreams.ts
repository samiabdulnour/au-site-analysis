// Is a source down, or did we ask it wrongly? And once it is plainly down,
// stop waiting on it.
//
// When a public portal goes down for maintenance, every query to it used to
// wait out its full patience (five tries of a minute each) before the sheet
// gave up on the layer: five or six minutes a query, for every query of every
// job. Three things here change that:
//
// classify()  sorts a failure into what it means. 'unavailable' is the service
//             not being itself: a 5xx, a web page where JSON or a picture was
//             expected, ArcGIS JSON saying the service is not started, a
//             connection refused, reset or not found, a TLS failure, or a
//             timeout we chose. 'slow' is a timeout the caller chose itself
//             (the geocoder's cold scans wait 150 s on purpose, the aerial
//             waits 120 s a step): a copy may stand in, but it says nothing
//             about the service. 'rate-limited' is a 429: a copy may stand in,
//             but the service is up. 'bug' is a request the service refused
//             (4xx, an invalid query): a fault of ours to fix, so it is
//             warned about and no copy hides it.
//
// The breaker counts the 'unavailable' failures per SERVICE, never per host:
//             one ArcGIS service (host and service path, e.g.
//             portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer),
//             or for anything else the host and the first path segment. After
//             3 within 2 minutes it opens: for 10 minutes every request to the
//             service fails at once (well under 100 ms) and goes to its copy.
//             Then one request is let through as a probe; an answer closes the
//             breaker, another failure opens it for 10 minutes more. A success
//             at any time clears the count, so a service that mostly answers
//             is never declared down. The state is the server's, shared by
//             every job over the IPC channel of src/lib/slots.ts; a process
//             with no server (the CLI, a test) keeps its own. The copier of
//             src/mirror/ is background work and keeps out of it: it asks
//             whether a service is down and keeps off one that is, but what
//             it meets is never told, and the probe is a drawing's to make.
//
// UPSTREAM_DOWN, comma-separated hosts or host/service prefixes, forces those
//             down: the operator's switch for an announced maintenance window,
//             and the drill that proves the sheets still draw. The server's
//             is the one that counts: a child asks it, so the switch on the
//             status page, which changes the server's alone, reaches the
//             copier forked when the server started and a worker already
//             running as well as the workers forked after it.
//
// Normal patience is unchanged: only an open breaker or UPSTREAM_DOWN skips
// a live request.

import { askServer, hasServer, onWorkerExit, serveKind, tellServer } from './slots.js';
import { sydneyTime } from './provenance.js';
import { looksLikeHtml } from './validate.js';

export type Availability = 'ok' | 'unavailable' | 'slow' | 'rate-limited' | 'bug';

/** May a kept copy stand in for an answer that failed this way? */
export const fallbackEligible = (a: Availability): boolean => a === 'unavailable' || a === 'slow' || a === 'rate-limited';
/** Does a failure this way count toward opening the service's breaker? */
export const countsTowardBreaker = (a: Availability): boolean => a === 'unavailable';

/**
 * A request that failed, with what the failure means. Thrown by retryFetch,
 * fetchBytes, getJson and overpassQuery with the same message as before, so a
 * caller that only reads the message sees no change.
 */
export class UpstreamError extends Error {
  readonly availability: Availability;
  /** Plain words for the ledger and the log: 'portal.spatial.nsw.gov.au HTTP 503'. */
  readonly reason: string;
  readonly status?: number;
  /**
   * The host the request was for, where the reason does not name it: a request UPSTREAM_DOWN kept back has the bare
   * word for its reason, and the ledger still needs the host, for the note's words and to know when it is back.
   */
  readonly host?: string;
  /** Whether the breaker has already been told, so it is told once per request. */
  reported: boolean;
  /** Never sent: its breaker or UPSTREAM_DOWN called the service down. */
  readonly unsent: boolean;
  constructor(message: string, availability: Availability, reason: string, opts: { cause?: unknown; status?: number; reported?: boolean; host?: string; unsent?: boolean } = {}) {
    super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
    this.name = 'UpstreamError';
    this.availability = availability;
    this.reason = reason;
    this.status = opts.status;
    if (opts.host) this.host = opts.host;
    this.reported = opts.reported ?? false;
    this.unsent = opts.unsent ?? false;
  }
}

/** Why a request was never sent, when its breaker or UPSTREAM_DOWN kept it back ('UPSTREAM_DOWN', 'host breaker open since 18:02'); null for any other failure. */
export function keptBack(e: unknown): string | null {
  for (const x of chain(e)) if (x instanceof UpstreamError && x.unsent) return x.reason;
  return null;
}

/** The host a failure was for, as an UpstreamError in its chain of causes carries it; undefined when none does. */
export function hostOfFailure(e: unknown): string | undefined {
  for (const x of chain(e)) if (x instanceof UpstreamError && x.host) return x.host;
  return undefined;
}

// ---- what a failure means ---------------------------------------------------------------

const CONNECTION = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'EPIPE', 'ECONNABORTED',
  'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CLOSED',
]);
const TLS = new Set([
  'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'EPROTO',
]);
const isTls = (code: string) => TLS.has(code) || code.startsWith('ERR_TLS') || code.startsWith('ERR_SSL');

/** A status's meaning: 429 rate-limited, other 4xx a bug, 5xx (and 408) unavailable. */
export function classifyStatus(status: number): Availability {
  if (status < 400) return 'ok';
  if (status === 429) return 'rate-limited';
  if (status === 408 || status >= 500) return 'unavailable';
  return 'bug';
}

/**
 * An ArcGIS JSON `error`'s meaning: the service not started, or not found, or a 5xx code in the body, is the service
 * down. A server restarting or republishing a service has it out of its list for a while, and says the whole service
 * is not found: on 7 December 2026 mapprod3 answered "Service ePlanning/SydneyTrain_ISEPP/MapServer not found" in the
 * middle of a run and answered the same query again an hour later. A service of ours that was renamed would say the
 * same; it is not hidden by it, its copy standing in with its date, in red once past its age, and the log saying so.
 * A layer or a query the service refuses ("Invalid query", a 400) is ours to fix.
 */
export function classifyArcgisError(err: { code?: unknown; message?: unknown; details?: unknown } | null | undefined): Availability {
  const code = Number(err?.code);
  const words = `${err?.message ?? ''} ${Array.isArray(err?.details) ? err!.details.join(' ') : ''}`;
  if (/not started|service is (stopped|unavailable)|temporarily unavailable/i.test(words)) return 'unavailable';
  if (/^\s*service \S.* not found\.?\s*$/i.test(String(err?.message ?? ''))) return 'unavailable';
  if (code === 429) return 'rate-limited';
  if (code >= 500 && code <= 599) return 'unavailable';
  return 'bug';
}

/** Every error in the chain of causes, the outermost first. */
function chain(e: unknown): any[] {
  const out: any[] = [];
  for (let x: any = e, n = 0; x && n < 6; x = x.cause, n++) out.push(x);
  return out;
}

/**
 * What a failed request means. Takes what the failure left behind: a thrown
 * error (an UpstreamError says itself; a fetch error is read by its codes and
 * words), a Response (by its status, and a 2xx web page where data was
 * expected is the service not being itself), or a parsed ArcGIS answer with an
 * `error`. `callerTimeout` says the caller chose how long to wait, which makes
 * a timeout 'slow' rather than 'unavailable'.
 */
export function classify(x: unknown, opts: { callerTimeout?: boolean; html?: boolean } = {}): Availability {
  if (x instanceof UpstreamError) return x.availability;
  if (typeof Response !== 'undefined' && x instanceof Response) {
    const a = classifyStatus(x.status);
    if (a === 'ok' && !opts.html && /text\/html/i.test(x.headers.get('content-type') ?? '')) return 'unavailable';
    return a;
  }
  if (x && typeof x === 'object' && !(x instanceof Error)) {
    const o = x as { error?: any; status?: unknown };
    if (o.error && typeof o.error === 'object') return classifyArcgisError(o.error);
    if (typeof o.status === 'number') return classifyStatus(o.status);
    return 'ok';
  }
  const errs = chain(x);
  for (const e of errs) if (e instanceof UpstreamError) return e.availability;
  if (errs.some((e) => e?.name === 'TimeoutError')) return opts.callerTimeout ? 'slow' : 'unavailable';
  for (const e of errs) {
    const code = String(e?.code ?? '');
    if (code && (CONNECTION.has(code) || isTls(code))) return 'unavailable';
  }
  const words = errs.map((e) => String(e?.message ?? e ?? '')).join(' | ');
  // A request its breaker or UPSTREAM_DOWN did not let go out, its error rewrapped by a caller in words of its own.
  if (/\bnot asked: (UPSTREAM_DOWN|breaker open)/.test(words)) return 'unavailable';
  if (/did not answer within|timed out/i.test(words)) return opts.callerTimeout ? 'slow' : 'unavailable';
  const status = words.match(/\bHTTP (\d{3})\b/);
  if (status) return classifyStatus(Number(status[1]));
  const arcgis = words.match(/->\s*(\{.*\})/);
  if (arcgis) { try { return classifyArcgisError(JSON.parse(arcgis[1])); } catch { /* not JSON after all */ } }
  if (errs.some((e) => e instanceof SyntaxError) || /Unexpected token|is not valid JSON|JSON at position|web page, not/i.test(words)) return 'unavailable';
  if (/fetch failed|socket hang up|other side closed|terminated|network|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|certificate|TLS|SSL/i.test(words)) return 'unavailable';
  if (errs.some((e) => e?.name === 'AbortError')) return 'bug';        // called off by its caller: nothing to say about the service
  return 'bug';
}

const PLAIN: Record<string, string> = {
  ECONNREFUSED: 'refused the connection', ECONNRESET: 'dropped the connection', ENOTFOUND: 'is not found (DNS)',
  EAI_AGAIN: 'could not be looked up (DNS)', EHOSTUNREACH: 'is unreachable', ENETUNREACH: 'is unreachable',
  ETIMEDOUT: 'did not take the connection', UND_ERR_CONNECT_TIMEOUT: 'did not take the connection', UND_ERR_SOCKET: 'dropped the connection',
  UND_ERR_HEADERS_TIMEOUT: 'did not answer', UND_ERR_BODY_TIMEOUT: 'stopped sending', EPIPE: 'dropped the connection',
};
const hostOfUrl = (url?: string) => { try { return url ? new URL(url).host : ''; } catch { return ''; } };

/** A failure in plain words, for the ledger and the log: 'portal.spatial.nsw.gov.au HTTP 503'. */
export function reasonOf(e: unknown, url?: string): string {
  if (e instanceof UpstreamError) return e.reason;
  const host = hostOfUrl(url);
  const errs = chain(e);
  for (const x of errs) if (x instanceof UpstreamError) return x.reason;
  for (const x of errs) {
    const code = String(x?.code ?? '');
    if (PLAIN[code]) return `${host || 'the source'} ${PLAIN[code]}`;
    if (code && isTls(code)) return `${host || 'the source'} TLS error (${code})`;
  }
  const words = String((e as any)?.message ?? e ?? 'no answer');
  const status = words.match(/\bHTTP (\d{3})\b/);
  if (status && host) return `${host} HTTP ${status[1]}`;
  if (errs.some((x) => x?.name === 'TimeoutError')) return `${host || 'the source'} did not answer in time`;
  if (errs.some((x) => x instanceof SyntaxError)) return `${host || 'the source'} answered a web page, not data`;
  return words.length > 120 ? `${words.slice(0, 117)}…` : words;
}

/** A response that should have been data, read as text: is it the service not being itself? */
export function classifyBody(text: string): Availability {
  if (!text.trim() || looksLikeHtml(text)) return 'unavailable';
  return 'ok';
}

// ---- which service a request is to ------------------------------------------------------

/**
 * The breaker's key for a request: the host and ArcGIS service path
 * ('portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer',
 * 'portal.spatial.nsw.gov.au/tileservices/Hosted/HistoricalImagery1943/MapServer'), or the host and
 * first path segment for anything else ('api.apps1.nsw.gov.au/planningportal', 'overpass-api.de/api').
 */
export function serviceKey(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  const host = u.host.toLowerCase();
  const service = u.pathname.match(/^(.*?\/[A-Za-z]*Server)(?:\/|$)/);
  if (service) return `${host}${service[1]}`;
  const first = u.pathname.split('/').filter(Boolean)[0];
  return first ? `${host}/${first}` : host;
}

/** The UPSTREAM_DOWN entry that forces this request's service down, or null. Read afresh each call. */
export function forcedDown(url: string): string | null {
  const list = (process.env.UPSTREAM_DOWN ?? '').split(',').map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')).filter(Boolean);
  if (!list.length) return null;
  let at: string;
  try { const u = new URL(url); at = `${u.host}${u.pathname}`.toLowerCase(); } catch { at = url.toLowerCase(); }
  for (const p of list) if (at === p || at.startsWith(`${p}/`) || (!p.includes('/') && at.split('/')[0] === p)) return p;
  return null;
}

// ---- the breaker -------------------------------------------------------------------------

export const BREAKER = { threshold: 3, windowMs: 2 * 60_000, openMs: 10 * 60_000, probeLeaseMs: 5 * 60_000 };

interface State {
  /** Times of the counted failures in the window. */
  fails: number[];
  /** When it last opened (or reopened after a failed probe); undefined while closed. */
  openedAt?: number;
  /** When it first opened, for 'breaker open since 18:02'. */
  since?: number;
  /** A probe is out until this time, held by this process id. */
  probeUntil?: number;
  probeBy?: number;
  /** What opened it. */
  reason?: string;
}
const states = new Map<string, State>();
let now = () => Date.now();

export type Admission = { live: true; probe?: boolean } | { live: false; reason: string; since?: number };

/** The decision, made where the state is kept. A request that may not `probe` goes live in a half-open breaker without taking the probe. */
function decide(key: string, by: number, probe = true): Admission {
  const s = states.get(key);
  if (!s || s.openedAt === undefined) return { live: true };
  const t = now();
  const closed = { live: false as const, reason: `breaker open since ${sydneyTime(s.since ?? s.openedAt)}`, since: s.since };
  if (t - s.openedAt < BREAKER.openMs) return closed;
  if (s.probeUntil !== undefined && t < s.probeUntil) return closed;     // a probe is already out
  if (!probe) return { live: true };
  s.probeUntil = t + BREAKER.probeLeaseMs;
  s.probeBy = by;
  return { live: true, probe: true };
}

/** Is the breaker anything but closed (for a request deciding whether to try again)? */
function peekLocal(key: string): string | null {
  const s = states.get(key);
  return s?.openedAt === undefined ? null : `breaker open since ${sydneyTime(s.since ?? s.openedAt)}`;
}

function tally(key: string, a: Availability, by: number, reason?: string): void {
  const s = states.get(key);
  if (a === 'ok') { states.delete(key); return; }          // an answer: closed, and the count starts again
  if (!countsTowardBreaker(a)) {
    // A probe that met a refusal or its own timeout proved nothing: let the next request probe.
    if (s && s.probeBy === by) { s.probeUntil = undefined; s.probeBy = undefined; }
    return;
  }
  const t = now();
  const st = s ?? { fails: [] };
  if (st.openedAt !== undefined) {
    if (t - st.openedAt >= BREAKER.openMs) { st.openedAt = t; st.probeUntil = undefined; st.probeBy = undefined; }   // the probe failed
    states.set(key, st);
    return;
  }
  st.fails = st.fails.filter((f) => t - f < BREAKER.windowMs);
  st.fails.push(t);
  if (reason) st.reason = reason;
  if (st.fails.length >= BREAKER.threshold) { st.openedAt = t; st.since = t; st.fails = []; }
  states.set(key, st);
}

// The server answers its workers from the one state, and from its own UPSTREAM_DOWN.
serveKind('breaker', (body: { op: string; key: string; url?: string; a?: Availability; reason?: string; aside?: boolean }, child) => {
  const by = child.pid ?? -1;
  const forced = typeof body?.url === 'string' && forcedDown(body.url) !== null;
  if (body?.op === 'admit') return forced ? { live: false, reason: 'UPSTREAM_DOWN' } : decide(body.key, by, body.aside !== true);
  if (body?.op === 'peek') return { open: forced ? 'UPSTREAM_DOWN' : peekLocal(body.key) };
  if (body?.op === 'tally' && body.a) tally(body.key, body.a, by, body.reason);
  return undefined;
});
// A worker that dies holding the probe lets the next one probe.
onWorkerExit((child) => {
  for (const s of states.values()) if (s.probeBy === child.pid) { s.probeUntil = undefined; s.probeBy = undefined; }
});

/**
 * May a request to `url` go live? No when UPSTREAM_DOWN names its service or
 * its breaker is open; then it fails at once with the reason. In a half-open
 * breaker one request is admitted as the probe. A request `aside` from the
 * drawings (the copier's) never is: it goes live there without the probe,
 * whose answer would close the breaker, and is a drawing's to give.
 */
export async function admit(url: string, opts: { aside?: boolean } = {}): Promise<Admission> {
  const key = serviceKey(url);
  // A child follows the server's UPSTREAM_DOWN, not the one it was forked with; with no server to answer, its own.
  if (hasServer()) {
    const a = await askServer('breaker', { op: 'admit', key, url, aside: opts.aside }) as Admission | undefined;
    if (a && typeof a.live === 'boolean') return a;
  }
  if (forcedDown(url)) return { live: false, reason: 'UPSTREAM_DOWN' };
  return decide(key, process.pid, !opts.aside);
}

/** Should a request that is between tries give up rather than try again? The reason when its service is down, else null. */
export async function stillDown(url: string): Promise<string | null> {
  const key = serviceKey(url);
  if (hasServer()) {
    const a = await askServer('breaker', { op: 'peek', key, url }) as { open: string | null } | undefined;
    if (a && 'open' in a) return a.open;
  }
  if (forcedDown(url)) return 'UPSTREAM_DOWN';
  return peekLocal(key);
}

/** Tells the breaker how a request to `url` went. Only 'unavailable' counts; 'ok' closes it. */
export function report(url: string, a: Availability, reason?: string): void {
  const key = serviceKey(url);
  if (tellServer('breaker', { op: 'tally', key, a, reason })) return;
  tally(key, a, process.pid, reason);
}

/**
 * For /api/version: which services are open, since when, and what UPSTREAM_DOWN
 * forces. `halfOpen` marks a breaker past its ten minutes with no probe out:
 * the next request to it goes live, so nothing yet says the service is still
 * down, and a drawing made from its copies is not handed out on its account.
 */
export function summary(): { open: { service: string; since: string; until: string; probing: boolean; halfOpen: boolean; reason?: string }[]; forced: string[] } {
  const t = now();
  const open = [...states].filter(([, s]) => s.openedAt !== undefined).map(([service, s]) => {
    const probing = s.probeUntil !== undefined && t < s.probeUntil;
    return {
      service,
      since: new Date(s.since ?? s.openedAt!).toISOString(),
      until: new Date(s.openedAt! + BREAKER.openMs).toISOString(),
      probing,
      halfOpen: t - s.openedAt! >= BREAKER.openMs && !probing,
      ...(s.reason ? { reason: s.reason } : {}),
    };
  });
  const forced = (process.env.UPSTREAM_DOWN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return { open, forced };
}

/** Tests only: a clock of their own, and every breaker closed. */
export const _testing = {
  setClock(fn: () => number) { now = fn; },
  reset() { states.clear(); now = () => Date.now(); },
};
