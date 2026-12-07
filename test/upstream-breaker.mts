/* A portal under maintenance is found out quickly, and then not waited on
 * (src/lib/upstreams.ts). What a failure means: a maintenance page where JSON
 * was expected, ArcGIS JSON saying its service is not started, a 503, a
 * connection refused or reset, a TLS failure are the service down; a timeout
 * the caller chose for itself is only slow; a 429 is busy; a 400 is a fault in
 * the query. The breaker is per service, never per host: three failures that
 * mean "down" within two minutes open it, and then a request fails in well
 * under 100 ms without being sent; ten minutes later one probe goes out, and
 * an answer closes it. Timeouts the caller chose, 429s and 400s never open it.
 * UPSTREAM_DOWN forces a host or a service down. The state is shared by worker
 * processes over the server's channel (src/lib/slots.ts). The services are
 * stood in for; no network.
 *
 *   npx tsx test/upstream-breaker.mts
 */

import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { retryFetch } from '../src/lib/http.ts';
import { queryWhere } from '../src/lib/arcgis.ts';
import { askServer, serveKind, serveSlots } from '../src/lib/slots.ts';
import { BREAKER, UpstreamError, _testing, admit, classify, serviceKey, summary } from '../src/lib/upstreams.ts';

const CADASTRE = 'https://portal.example.test/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8/query';
const ADDRESSES = 'https://portal.example.test/server/rest/services/NSW_Geocoded_Addressing_Theme/FeatureServer/1/query';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const html = () => new Response('<!DOCTYPE html><html><head><title>Maintenance</title></head><body>This service is undergoing scheduled maintenance.</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
const connErr = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });
const timeout = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');

// ---- as a child: a worker sharing the server's breakers ----------------------------------------
if (process.env.BREAKER_CHILD) {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response('down', { status: 503 }); }) as typeof fetch;
  if (process.env.BREAKER_CHILD === 'boom') {
    const said = await askServer('boom', {});
    process.send!({ done: true, said: said === undefined ? 'nothing' : said });
  } else if (process.env.BREAKER_CHILD === 'standing') {
    // A child that stays, as the copier (src/mirror/daemon.ts) does, forked once when the server starts: it asks
    // whenever the server says, as the copier (harvest's count) or as a drawing (retryFetch), and says how it went.
    // Or, `between`, as a drawing with tries to spare whose first try meets a 503: it says so, and tries again
    // only when the server says it may, having changed the switch meanwhile.
    const answering = (async () => { calls++; return json({ count: 7 }); }) as typeof fetch;
    globalThis.fetch = answering;
    const { liveCount } = await import('../src/mirror/harvest.ts');
    process.on('message', async (m: any) => {
      if (m?.bye) process.exit(0);
      if (typeof m?.go !== 'number') return;
      calls = 0;
      if (m.between) {
        globalThis.fetch = (async () => {
          if (++calls === 1) { process.send!({ first: m.go }); await new Promise((r) => process.once('message', r)); }
          return new Response('down', { status: 503 });
        }) as typeof fetch;
        const said = await retryFetch(CADASTRE, {}, { attempts: 3, baseDelayMs: 20 }).then(() => 'answered', (e: Error) => e.message);
        globalThis.fetch = answering;
        process.send!({ went: m.go, calls, said });
        return;
      }
      const said = await (m.copier ? liveCount(CADASTRE.replace(/\/query$/, '')).then((n) => `answered ${n}`) : retryFetch(CADASTRE, {}, { attempts: 1 }).then(() => 'answered'))
        .catch((e: Error) => e.message);
      process.send!({ went: m.go, calls, said });
    });
    process.send!({ ready: true });
    await new Promise(() => {});
  } else if (process.env.BREAKER_CHILD === 'fail') {
    for (let i = 0; i < 3; i++) await retryFetch(CADASTRE, {}, { attempts: 1 }).catch(() => {});
    process.send!({ done: true, calls });
  } else {
    const t0 = Date.now();
    const said = await retryFetch(CADASTRE, {}, { attempts: 1 }).then(() => 'answered', (e: Error) => e.message);
    process.send!({ done: true, calls, ms: Date.now() - t0, said });
  }
  await new Promise((r) => setTimeout(r, 50));
  process.exit(0);
}

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };

// ---- what a failure means ------------------------------------------------------------------------
check('an HTML maintenance page answered 200 is the service down', classify(html()) === 'unavailable');
check('…but not where a web page was asked for', classify(html(), { html: true }) === 'ok');
check('a 503 is down', classify(new Response('', { status: 503 })) === 'unavailable');
check('"Service ... not started" in ArcGIS JSON is down', classify({ error: { code: 500, message: 'Service NSW_Land_Parcel_Property_Theme/FeatureServer not started' } }) === 'unavailable');
check('an ArcGIS 503 in the body is down', classify({ error: { code: 503, message: 'Unavailable' } }) === 'unavailable');
check('an invalid query is a bug', classify({ error: { code: 400, message: 'Invalid query', details: ["'where' parameter is invalid"] } }) === 'bug');
// a service its server is restarting or republishing is out of the server's list for a while (mapprod3, 7 December 2026)
check('"Service ... not found" in ArcGIS JSON is down', classify({ error: { code: 404, message: 'Service ePlanning/SydneyTrain_ISEPP/MapServer not found ', details: [] } }) === 'unavailable');
check('and so is one written into an error by a caller', classify(new Error('https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/SydneyTrain_ISEPP/MapServer/1/query -> {"code":404,"message":"Service ePlanning/SydneyTrain_ISEPP/MapServer not found ","details":[]}')) === 'unavailable');
check('but a layer the service does not have is a bug', classify({ error: { code: 400, message: 'Invalid or missing input parameters.', details: ['Layer not found'] } }) === 'bug'
  && classify({ error: { code: 404, message: 'Requested layer 99 not found' } }) === 'bug');
for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID']) {
  check(`${code} is down`, classify(connErr(code)) === 'unavailable', classify(connErr(code)));
}
check('socket hang up is down', classify(new Error('socket hang up')) === 'unavailable');
check('JSON that is a web page (SyntaxError) is down', classify(new SyntaxError('Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON')) === 'unavailable');
check('a timeout we chose is down', classify(timeout()) === 'unavailable');
check('a timeout the caller chose is only slow', classify(timeout(), { callerTimeout: true }) === 'slow');
check('a 429 is rate-limited', classify(new Response('', { status: 429 })) === 'rate-limited');
check('a 400 is a bug', classify(new Response('', { status: 400 })) === 'bug');
check('a 404 is a bug', classify(new Error('https://x.test/q -> HTTP 404')) === 'bug');
check('an UpstreamError says itself', classify(new UpstreamError('x', 'slow', 'y')) === 'slow');
check('a request the breaker did not send, its error rewrapped in a caller\'s words, is still down',
  classify(new Error('ABS SA2 failed: geo.example.test not asked: breaker open since 18:02')) === 'unavailable'
  && classify(new Error('valuation: maps.example.test not asked: UPSTREAM_DOWN')) === 'unavailable');

// ---- which service ---------------------------------------------------------------------------------
check('an ArcGIS service is host and service path', serviceKey(CADASTRE) === 'portal.example.test/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer', serviceKey(CADASTRE));
check('a tile service likewise', serviceKey('https://portal.spatial.nsw.gov.au/tileservices/Hosted/HistoricalImagery1943/MapServer/tile/18/1/2') === 'portal.spatial.nsw.gov.au/tileservices/Hosted/HistoricalImagery1943/MapServer');
check('anything else is host and first path segment', serviceKey('https://api.apps1.nsw.gov.au/planningportal/ePlanningApi/address?a=1') === 'api.apps1.nsw.gov.au/planningportal');

// ---- the breaker, through retryFetch ------------------------------------------------------------------
let t = Date.parse('2026-12-06T07:02:00Z');
_testing.setClock(() => t);
let calls = 0;
let answer: () => Response | Promise<Response> = () => new Response('', { status: 503 });
globalThis.fetch = (async () => { calls++; return answer(); }) as typeof fetch;
const ask = (url = CADASTRE, opts = {}) => retryFetch(url, {}, { attempts: 1, ...opts }).then(() => 'answered', (e: Error) => e);

for (let i = 0; i < 2; i++) await ask();
check('two failures do not open it', (await admit(CADASTRE)).live);
await ask();
calls = 0;
const t0 = Date.now();
const fast = await ask();
const ms = Date.now() - t0;
check('the third opens it: the next request fails in under 100 ms, unsent', fast instanceof UpstreamError && ms < 100 && calls === 0, { ms, calls, said: String(fast) });
check('…saying since when, in Sydney', fast instanceof UpstreamError && /not asked: breaker open since 18:02/.test(fast.message) && fast.reason === 'portal.example.test breaker open since 18:02' && fast.availability === 'unavailable', String(fast));
check('another service on the same host is still asked', (await admit(ADDRESSES)).live);
check('the summary names the open service and since when', summary().open.some((o) => o.service.endsWith('NSW_Land_Parcel_Property_Theme/FeatureServer') && o.since === '2026-12-06T07:02:00.000Z'), summary());

// ten minutes on: one probe; meanwhile the rest still fail fast
t += BREAKER.openMs;
let release!: () => void;
answer = () => new Promise<Response>((r) => { release = () => r(json({ features: [] })); });
calls = 0;
const probe = ask();
await new Promise((r) => setTimeout(r, 20));
const meanwhile = await ask();
check('while the probe is out, others still fail fast', calls === 1 && meanwhile instanceof UpstreamError, { calls });
release();
check('the probe answers', await probe === 'answered');
check('and its answer closes the breaker', (await admit(CADASTRE)).live && !summary().open.length, summary());

// a probe that fails opens it for ten minutes more
answer = () => new Response('', { status: 503 });
for (let i = 0; i < 3; i++) await ask();
t += BREAKER.openMs;
await ask();                                         // the probe, failing
check('a failed probe opens it again', !(await admit(CADASTRE)).live);
t += BREAKER.openMs - 1000;
check('…for ten minutes from the failed probe', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);

// probes answered by callers that judge nothing themselves
const LISTING = 'https://www.planning.example.test/major-projects/projects?lga=7';
const openUp = async (url: string) => {
  _testing.reset(); _testing.setClock(() => t);
  answer = () => new Response('', { status: 503 });
  for (let i = 0; i < 3; i++) await ask(url);
  t += BREAKER.openMs;
};
await openUp(LISTING);
answer = () => new Response('<!DOCTYPE html><html><body>Major projects</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
const page = await retryFetch(LISTING, { headers: { Accept: 'text/html' } }, { attempts: 1 }).then(() => 'answered', (e: Error) => e.message);
check('a probe answered with the web page it asked for closes the breaker', page === 'answered' && (await admit(LISTING)).live && !summary().open.length, { page, open: summary().open });
await openUp(LISTING);
await ask(LISTING);                                  // the probe, answered with a page nobody asked for: the maintenance page
check('…but a web page nobody asked for does not', !(await admit(LISTING)).live);
await openUp(CADASTRE);
answer = () => new Response('no such layer', { status: 404 });
const refusedProbe = await ask();
check('a probe the service refused, handed to its caller, frees the probe at once', refusedProbe === 'answered' && (await admit(CADASTRE)).live, String(refusedProbe));
await openUp(CADASTRE);
const stop = new AbortController();
answer = () => new Promise<Response>((_, reject) => stop.signal.addEventListener('abort', () => reject(stop.signal.reason)));
const calledOff = retryFetch(CADASTRE, { signal: stop.signal }, { attempts: 1 }).then(() => 'answered', () => 'called off');
await new Promise((r) => setTimeout(r, 20));
stop.abort();
check('a probe its caller called off lets the next request probe at once', (await calledOff) === 'called off' && (await admit(CADASTRE)).live);
await openUp(CADASTRE);
answer = () => new Response('', { status: 521 });
await ask();
t += BREAKER.probeLeaseMs + 1000;                    // past a probe's lease, short of ten minutes
check('an origin\'s 5xx handed to its caller is a failed probe: open ten minutes more', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);

// failures that must never open it
answer = () => { throw timeout(); };
for (let i = 0; i < 5; i++) await ask(CADASTRE, { timeoutMs: 150_000 });
check('timeouts the caller chose never open it (the geocoder\'s cold scans)', (await admit(CADASTRE)).live);
answer = () => new Response('', { status: 429 });
for (let i = 0; i < 5; i++) await ask();
check('429s never open it', (await admit(CADASTRE)).live);
answer = () => json({ error: { code: 400, message: 'Invalid query' } });
const warned: string[] = [];
const realError = console.error;
console.error = (m: string) => warned.push(String(m));
for (let i = 0; i < 5; i++) await queryWhere(CADASTRE.replace(/\/query$/, ''), "lotidstring = 'x'", '*', undefined, { attempts: 1 }).catch(() => {});
console.error = realError;
check('invalid queries never open it', (await admit(CADASTRE)).live);
check('…and are warned about as faults, not maintenance', warned.length === 5 && /^ {2}WARN Cadastre: .*Invalid query.*a fault to fix, not maintenance/.test(warned[0]), warned);
answer = () => new Response('', { status: 503 });
await ask(); await ask();
answer = () => json({ features: [] });
await ask();
answer = () => new Response('', { status: 503 });
await ask();
check('an answer between failures starts the count again', (await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);

// timeouts we chose count
answer = () => { throw timeout(); };
for (let i = 0; i < 3; i++) await ask();
check('timeouts the caller did not choose do open it', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);

// the same through getJson: the geocoder's own patience is its own, getJson's default is ours
const LAYER = CADASTRE.replace(/\/query$/, '');
for (let i = 0; i < 3; i++) await queryWhere(LAYER, '1=1', '*', undefined, { attempts: 1, timeoutMs: 150_000 }).catch(() => {});
check('a query given its own patience (a cold address scan) never opens it by timing out', (await admit(CADASTRE)).live);
for (let i = 0; i < 3; i++) await queryWhere(LAYER, '1=1', '*', undefined, { attempts: 1 }).catch(() => {});
check('a query on getJson\'s own patience does', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);

// through getJson: the maintenance page and the stopped service
answer = html;
for (let i = 0; i < 3; i++) await queryWhere(CADASTRE.replace(/\/query$/, ''), '1=1', '*', undefined, { attempts: 1 }).catch(() => {});
check('three maintenance pages open it', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);
answer = () => json({ error: { code: 500, message: 'Service NSW_Land_Parcel_Property_Theme/FeatureServer not started' } });
for (let i = 0; i < 3; i++) await queryWhere(CADASTRE.replace(/\/query$/, ''), '1=1', '*', undefined, { attempts: 1 }).catch(() => {});
check('three "not started" answers open it', !(await admit(CADASTRE)).live);
_testing.reset(); _testing.setClock(() => t);
answer = () => { throw connErr('ECONNREFUSED'); };
for (let i = 0; i < 3; i++) await ask();
check('three refused connections open it', !(await admit(CADASTRE)).live);
_testing.reset();

// ---- UPSTREAM_DOWN ---------------------------------------------------------------------------------------
answer = () => json({ features: [] });
process.env.UPSTREAM_DOWN = 'portal.example.test';
calls = 0;
const forced = await ask();
check('UPSTREAM_DOWN with a host: not sent, failing at once with the reason', forced instanceof UpstreamError && calls === 0 && forced.reason === 'UPSTREAM_DOWN', String(forced));
check('…and naming the host it was not sent to, which the reason does not', forced instanceof UpstreamError && forced.host === 'portal.example.test', (forced as any)?.host);
process.env.UPSTREAM_DOWN = 'portal.example.test/server/rest/services/NSW_Geocoded_Addressing_Theme';
check('UPSTREAM_DOWN with a service: that service down…', (await ask(ADDRESSES)) instanceof UpstreamError);
check('…and the host\'s other services still asked', (await ask(CADASTRE)) === 'answered');
process.env.UPSTREAM_DOWN = 'https://portal.example.test/, other.test';
check('a scheme or a trailing slash in it is forgiven', (await ask(CADASTRE)) instanceof UpstreamError);
check('the summary lists what it forces', summary().forced.length === 2, summary());
delete process.env.UPSTREAM_DOWN;
check('cleared, live again', (await ask(CADASTRE)) === 'answered');

// ---- shared across worker processes ------------------------------------------------------------------------
_testing.reset();
const self = fileURLToPath(import.meta.url);
const child = (mode: string) => new Promise<any>((resolve) => {
  const c = fork(self, [], { execArgv: ['--import', 'tsx'], env: { ...process.env, BREAKER_CHILD: mode } });
  serveSlots(c);
  let said: any = null;
  c.on('message', (m: any) => { if (m?.done) said = m; });
  c.once('exit', () => resolve(said));
});
const first = await child('fail');
check('a worker\'s three failures reach the server', first?.calls === 3 && !(await admit(CADASTRE)).live, { first, open: summary().open });
const second = await child('ask');
check('another worker then fails fast, unsent', second?.calls === 0 && second.ms < 100 && /breaker open since/.test(second.said), second);

// The operator's switch reaches children already running: the copier is forked once, when the server starts, and a
// job's worker runs for minutes. The status page changes UPSTREAM_DOWN in the server only, and every child follows
// the server's, not the one it was forked with.
_testing.reset();
delete process.env.UPSTREAM_DOWN;
const spare = mkdtempSync(join(tmpdir(), 'breaker-standing-'));
const standing = () => {
  const c = fork(self, [], { execArgv: ['--import', 'tsx'], env: { ...process.env, BREAKER_CHILD: 'standing', MIRROR_DIR: join(spare, 'mirror'), SITE_CACHE_DIR: join(spare, 'cache') } });
  serveSlots(c);
  const heard: any[] = [];
  let wake = () => {};
  c.on('message', (m: any) => { heard.push(m); wake(); });
  const next = async (want: (m: any) => boolean) => {
    const until = Date.now() + 20_000;
    for (;;) {
      const i = heard.findIndex(want);
      if (i >= 0) return heard.splice(i, 1)[0];
      if (Date.now() > until) return { said: 'no word from the child' };
      await new Promise<void>((r) => { wake = r; setTimeout(r, 500); });
    }
  };
  let n = 0;
  return {
    ready: () => next((m) => m?.ready),
    ask: async (copier: boolean, meanwhile?: () => void) => {
      const go = ++n;
      c.send({ go, copier, between: Boolean(meanwhile) });
      if (meanwhile) { await next((m) => m?.first === go); meanwhile(); c.send({ resume: go }); }
      return next((m) => m?.went === go);
    },
    bye: () => new Promise((r) => { c.once('exit', r); c.send({ bye: true }); }),
  };
};
const startedClear = standing();
await startedClear.ready();
process.env.UPSTREAM_DOWN = 'portal.example.test';          // as POST /api/status/upstream-down does
const copierSet = await startedClear.ask(true), workerSet = await startedClear.ask(false);
check('the switch set after the copier started reaches it: nothing asked of the host', copierSet.calls === 0 && /not asked: UPSTREAM_DOWN/.test(copierSet.said), copierSet);
check('…nor by a worker already running', workerSet.calls === 0 && /not asked: UPSTREAM_DOWN/.test(workerSet.said), workerSet);
const startedSet = standing();                              // forked with it set, as by the deploy's own setting
await startedSet.ready();
delete process.env.UPSTREAM_DOWN;                           // and then cleared on the status page
const copierCleared = await startedSet.ask(true), workerCleared = await startedSet.ask(false);
check('cleared after the copier started with it set, the copier asks again', copierCleared.calls === 1 && copierCleared.said === 'answered 7', copierCleared);
check('…and so does a worker already running', workerCleared.calls === 1 && workerCleared.said === 'answered', workerCleared);
// …and between one try and the next: a request with tries to spare, met by a 503, goes by the switch as it is
// when it would try again, not as it was when the request set out, nor as it was when the worker was forked
const setBetween = await startedClear.ask(false, () => { process.env.UPSTREAM_DOWN = 'portal.example.test'; });
delete process.env.UPSTREAM_DOWN;
check('set while a running worker\'s request waits to try again, it tries no more', setBetween.calls === 1 && /not asked: UPSTREAM_DOWN/.test(setBetween.said), setBetween);
const clearedBetween = await startedSet.ask(false, () => {});
check('…and cleared since the worker was forked with it set, the request tries again as it would', clearedBetween.calls === 3 && /HTTP 503/.test(clearedBetween.said), clearedBetween);
await startedClear.bye(); await startedSet.bye();
rmSync(spare, { recursive: true, force: true });

serveKind('boom', () => { throw new Error('a handler that throws before it returns'); });
const boom = await child('boom');
check('a question whose handler throws is answered with nothing, and the server stays up', boom?.said === 'nothing', boom);

if (failures.length) { console.error(`upstream-breaker: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('upstream-breaker: failures classed, the breaker per service opens, fails fast, probes and closes; all checks pass');
