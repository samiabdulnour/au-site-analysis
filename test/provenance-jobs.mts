/* A drawing made from local copies, as the server keeps it (src/render/drawnFrom.ts, src/server.ts).
 *
 * The ledger is found in a bundle's JSON without parsing the rest, compact or indented, a bracket inside a reason
 * stepped over; a job's bundles give the worst origin of each source; a host still down is one whose breaker is open
 * or that UPSTREAM_DOWN names. Then the server, booted on a planted job index: a drawing made live is handed out
 * again as always; one made from copies is not once its portal is back, and is while it is still down; the job page
 * says which copies and when they were kept, and /api/version and the status view say which portals are skipped;
 * the operator's switch sets UPSTREAM_DOWN and nobody else's does; and the record survives a restart. Nothing is
 * drawn, and nothing leaves this machine.
 *
 *   npx tsx test/provenance-jobs.mts
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ledgerInJson, drawnFrom, portalsStillDown, localCopies, upstreamDownList } from '../src/render/drawnFrom.js';
import type { ProvenanceEntry } from '../src/lib/provenance.js';

globalThis.fetch = ((orig) => (async (input: string | URL | Request, init?: RequestInit) => {
  // Only the server this test boots, on the loopback; anything else is a test that reached the network.
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith('http://127.0.0.1:')) throw new Error(`no network in tests: ${url}`);
  return orig(input, init);
}) as typeof fetch)(globalThis.fetch);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3135;
const BASE = `http://127.0.0.1:${PORT}`;

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

const DRAWN = '2026-12-06T07:05:00.000Z';
const PLANNING = 'mapprod3.environment.nsw.gov.au';
const SPATIAL = 'portal.spatial.nsw.gov.au';
const live = (sourceId: string, label: string): ProvenanceEntry => ({ sourceId, label, origin: 'live', asOf: DRAWN });
const zoningKept: ProvenanceEntry = { sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-12-02T01:00:00.000Z', reason: `${PLANNING} HTTP 503 [maintenance]`, host: PLANNING, at: DRAWN };
const zoningArea: ProvenanceEntry = { ...zoningKept, origin: 'area-cache' };
const cadastreOld: ProvenanceEntry = { sourceId: 'cadastre', label: 'Cadastre', origin: 'area-cache', asOf: '2026-09-30T02:00:00.000Z', reason: `${SPATIAL} HTTP 503`, host: SPATIAL, at: DRAWN };
const heightMissing: ProvenanceEntry = { sourceId: 'height', label: 'Height of buildings', origin: 'not-available', asOf: DRAWN, reason: 'UPSTREAM_DOWN', host: PLANNING, at: DRAWN };

// ---- the ledger in a bundle's JSON ---------------------------------------------------------
const tmp = mkdtempSync(join(tmpdir(), 'provenance-jobs-'));
{
  const bundle = { address: 'x', zoning: { features: [{ properties: { note: 'a "provenance": [1] in a string' } }] }, provenance: [live('cadastre', 'Cadastre'), zoningKept] };
  check('the ledger is found in a compact bundle', JSON.stringify(ledgerInJson(JSON.stringify(bundle))) === JSON.stringify(bundle.provenance));
  check('…and in an indented one (the summary\'s)', JSON.stringify(ledgerInJson(JSON.stringify(bundle, null, 2))) === JSON.stringify(bundle.provenance));
  check('a bundle without one has none', ledgerInJson(JSON.stringify({ address: 'x', zoning: {} })) === undefined);
  check('nor has one whose "provenance" is not a ledger', ledgerInJson(JSON.stringify({ provenance: [{ hello: 1 }] })) === undefined
    && ledgerInJson(JSON.stringify({ provenance: 'live' })) === undefined && ledgerInJson('{"provenance": [') === undefined);

  const dir = join(tmp, 'job');
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'data', 'slides_bundle.json'), JSON.stringify({ provenance: [live('cadastre', 'Cadastre'), zoningArea, heightMissing] }));
  writeFileSync(join(dir, 'data', 'streetscape_bundle.json'), JSON.stringify({ provenance: [zoningKept, live('height', 'Height of buildings')] }));
  const got = await drawnFrom(dir);
  check('a job\'s bundles give each source wanting, at its worst origin, and nothing live',
    JSON.stringify(got?.map((e) => [e.sourceId, e.origin]).sort()) === JSON.stringify([['height', 'not-available'], ['zoning', 'last-answer']]), JSON.stringify(got));
  // one bundle drew the lots from yesterday's kept answer, another from a server's copy a year old: the older stands
  const mixedDir = join(tmp, 'mixed');
  mkdirSync(join(mixedDir, 'data'), { recursive: true });
  const cadastreHeld: ProvenanceEntry = { ...cadastreOld, origin: 'local-fallback', asOf: '2025-11-02T03:00:00.000Z' };
  writeFileSync(join(mixedDir, 'data', 'slides_bundle.json'), JSON.stringify({ provenance: [{ ...cadastreOld, origin: 'last-answer', asOf: '2026-12-05T03:00:00.000Z' }] }));
  writeFileSync(join(mixedDir, 'data', 'streetscape_bundle.json'), JSON.stringify({ provenance: [cadastreHeld] }));
  const mixed = await drawnFrom(mixedDir);
  check('of copies of two kinds in two bundles, the older, and the job page calls it out of date',
    mixed?.length === 1 && mixed[0].origin === 'local-fallback' && localCopies(mixed, new Date(DRAWN), { open: [], forced: [] }).copies[0]?.outOfDate === true, JSON.stringify(mixed));
  const plain = join(tmp, 'plain');
  mkdirSync(join(plain, 'data'), { recursive: true });
  writeFileSync(join(plain, 'data', 'bundle.json'), JSON.stringify({ address: 'x' }));
  check('a job whose bundles carry no ledger, or an all-live one, waited on nothing', await drawnFrom(plain) === undefined && await drawnFrom(join(tmp, 'none')) === undefined);

  const quiet = { open: [], forced: [] };
  check('with every breaker closed, the portals are back', !portalsStillDown([zoningKept], quiet));
  check('an open breaker on its service keeps its host down', portalsStillDown([zoningKept, heightMissing], { open: [{ service: `${PLANNING}/arcgis/rest/services/ePlanning/MapServer` }], forced: [] }));
  check('UPSTREAM_DOWN naming its host does too', portalsStillDown([zoningKept], { open: [], forced: [`${PLANNING}/arcgis`] }));
  check('one host back is enough to draw again', !portalsStillDown([zoningKept, cadastreOld], { open: [], forced: [PLANNING] }));
  check('an entry with no host to check counts as back', !portalsStillDown([{ ...zoningKept, host: undefined, reason: 'live did not answer' }], { open: [], forced: [PLANNING] }));
  check('a breaker past its ten minutes, no probe out, counts as back', !portalsStillDown([zoningKept], { open: [{ service: `${PLANNING}/arcgis/rest/services/ePlanning/MapServer`, halfOpen: true }], forced: [] }));

  // The same through the breaker itself, on its own clock: down while it is open, back once its ten minutes are
  // over (the next request would go live), down again while that request is out as its probe.
  const { report, admit, summary, _testing } = await import('../src/lib/upstreams.js');
  let t = Date.parse('2026-12-07T08:00:00Z');
  _testing.setClock(() => t);
  const ZONING_URL = `https://${PLANNING}/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/2/query`;
  for (let i = 0; i < 3; i++) report(ZONING_URL, 'unavailable', `${PLANNING} HTTP 503`);
  const openNow = portalsStillDown([zoningKept], summary());
  t += 3 * 3600_000;
  const longAfter = portalsStillDown([zoningKept], summary());
  await admit(ZONING_URL);
  const probing = portalsStillDown([zoningKept], summary());
  _testing.reset();
  check('through the breaker: down while open, back three hours on, down while the probe is out', openNow && !longAfter && probing, JSON.stringify({ openNow, longAfter, probing }));
  const said = localCopies([zoningKept, cadastreOld, heightMissing], new Date(DRAWN), quiet);
  check('the job page\'s words: each copy kept when, out of date or not, what was not available', JSON.stringify(said) === JSON.stringify({
    copies: [{ label: 'Zoning', kept: '2 Dec 2026', outOfDate: false }, { label: 'Cadastre', kept: '30 Sep 2026', outOfDate: true }],
    notAvailable: ['Height of buildings'], portalsBack: true }), JSON.stringify(said));
  check('the operator\'s list is hosts or host/service prefixes',
    upstreamDownList(` https://${SPATIAL}/ , ${PLANNING}/arcgis/rest `) === `${SPATIAL},${PLANNING}/arcgis/rest` && upstreamDownList('') === ''
    && upstreamDownList('not a host') === null && upstreamDownList('a.b;rm -rf') === null);
}

// ---- the server, on a planted job index ---------------------------------------------------
const webOut = join(tmp, 'web'), accountsDir = join(tmp, 'accounts');
const LIVE_ADDRESS = '3 Live Street, Sydney NSW 2000', COPY_ADDRESS = '9 Copy Street, Sydney NSW 2000';
const OLD_ADDRESS = '5 Older Street, Sydney NSW 2000';
const liveId = randomUUID(), copyId = randomUUID(), oldId = randomUUID();
for (const id of [liveId, copyId, oldId]) {
  mkdirSync(join(webOut, id), { recursive: true });
  writeFileSync(join(webOut, id, 'CONTEXT_ANALYSIS.pdf'), '%PDF-1.4\n%%EOF\n');
}
const row = (id: string, address: string, provenance?: ProvenanceEntry[]) => ({
  id, address, sheet: 'context', scale: 3000, rotate: 'north', template: 'flamingo', status: 'done', log: [], createdAt: Date.now() - 60_000, drawnBy: 'dev',
  finishedAt: Date.parse(DRAWN), pdf: 'CONTEXT_ANALYSIS.pdf', ...(provenance ? { provenance } : {}),
});
// (the third drawn by other code, a deploy ago: still downloadable, never handed out for a new request)
writeFileSync(join(webOut, 'jobs.json'), JSON.stringify([row(liveId, LIVE_ADDRESS), row(copyId, COPY_ADDRESS, [zoningKept]), { ...row(oldId, OLD_ADDRESS), drawnBy: 'an-older-sha' }]));

let server: ChildProcess | undefined;
let serverLog = '';
async function boot(env: Record<string, string> = {}) {
  server = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), WEB_OUT_DIR: webOut, ACCOUNTS_DIR: accountsDir,
      ACCESS_CODE: 'office-code', ADMIN_CODE: 'operator-code', ALLOW_NO_AUTH: '',
      // No human check and no sheets for guests: a request not handed a drawing already made is refused, never drawn.
      TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', GUEST_JOBS_PER_HOUR: '0',
      STRIPE_SECRET_KEY: '', STRIPE_PRICE_ID: '', STRIPE_WEBHOOK_SECRET: '',
      UPSTREAM_DOWN: '', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (c) => { serverLog += c; });
  server.stderr!.on('data', (c) => { serverLog += c; });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server never answered:\n${serverLog}`);
}
async function halt() {
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server!.once('exit', r));
  server.kill();
  await gone;
}

/** A browser of its own: keeps the cookies it is given. */
function browser() {
  const jar = new Map<string, string>();
  return async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const v = pair.slice(i + 1);
      if (v) jar.set(pair.slice(0, i), v); else jar.delete(pair.slice(0, i));
    }
    return res;
  };
}
type Browser = ReturnType<typeof browser>;
const post = (b: Browser, path: string, body: unknown) =>
  b(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ask = async (b: Browser, address: string) => {
  const r = await post(b, '/api/jobs', { address, sheet: 'context', scale: 3000, template: 'flamingo' });
  return { status: r.status, body: await r.json() as { id?: string; reused?: boolean } };
};

try {
  await boot();
  const anon = browser();

  const handedLive = await ask(anon, LIVE_ADDRESS);
  check('a drawing made live is handed out again, as always', handedLive.status === 200 && handedLive.body.id === liveId && handedLive.body.reused === true, JSON.stringify(handedLive));
  const handedOld = await ask(anon, OLD_ADDRESS);
  check('one drawn by other code is not handed out (the request goes to be drawn afresh)', handedOld.body.id !== oldId && handedOld.status === 429, JSON.stringify(handedOld));
  check('…though its own link still downloads', (await anon(`/api/jobs/${oldId}`)).ok);
  const handedCopy = await ask(anon, COPY_ADDRESS);
  check('one made from copies is not, once its portal is back (the request goes to be drawn afresh)', handedCopy.body.id !== copyId && handedCopy.status === 429, JSON.stringify(handedCopy));

  const page = await (await anon(`/api/jobs/${copyId}`)).json();
  check('its job page says which copies, kept when, and that the portals answer again', JSON.stringify(page.local) === JSON.stringify({
    copies: [{ label: 'Zoning', kept: '2 Dec 2026', outOfDate: false }], notAvailable: [], portalsBack: true }), JSON.stringify(page.local));
  const livePage = await (await anon(`/api/jobs/${liveId}`)).json();
  check('…and a drawing made live\'s page says nothing new', livePage.status === 'done' && !('local' in livePage), JSON.stringify(livePage));

  const version = await (await anon('/api/version')).json();
  check('/api/version says no portal is being skipped', JSON.stringify(version.upstreams) === JSON.stringify({ open: [], forced: [] }), JSON.stringify(version.upstreams));

  // The operator's switch: nobody else's.
  check('a visitor cannot force a portal down', (await post(anon, '/api/status/upstream-down', { down: PLANNING })).status === 403);
  const office = browser();
  await post(office, '/api/login', { code: 'office-code' });
  check('nor can the office code', (await post(office, '/api/status/upstream-down', { down: PLANNING })).status === 403);
  const operator = browser();
  check('the operator code signs in', (await post(operator, '/api/login', { code: 'operator-code' })).ok);
  check('a list that is not hosts is refused', (await post(operator, '/api/status/upstream-down', { down: 'not a host' })).status === 400);

  const other = await post(operator, '/api/status/upstream-down', { down: SPATIAL });
  check('the operator forces another portal down', other.status === 200 && JSON.stringify((await other.json()).upstreams.forced) === JSON.stringify([SPATIAL]));
  check('…which does not make the copies the drawing waited on still needed', (await ask(anon, COPY_ADDRESS)).body.id !== copyId);
  await post(operator, '/api/status/upstream-down', { down: PLANNING });
  const whileDown = await ask(anon, COPY_ADDRESS);
  check('with its own portal forced down, the drawing made from copies is handed out', whileDown.status === 200 && whileDown.body.id === copyId && whileDown.body.reused === true, JSON.stringify(whileDown));
  const status = await (await operator('/api/status')).json();
  check('the status view says which portals are forced down, and which jobs were drawn from copies',
    JSON.stringify(status.upstreams?.forced) === JSON.stringify([PLANNING])
    && status.jobs?.find((j: { id: string }) => j.id === copyId)?.local === true && status.jobs?.find((j: { id: string }) => j.id === liveId)?.local === false,
    JSON.stringify({ upstreams: status.upstreams, jobs: status.jobs }));
  check('…and so does /api/version', JSON.stringify((await (await anon('/api/version')).json()).upstreams?.forced) === JSON.stringify([PLANNING]));
  const cleared = await post(operator, '/api/status/upstream-down', { down: '' });
  check('the operator clears it', cleared.status === 200 && (await cleared.json()).upstreams.forced.length === 0);
  check('…and the drawing made from copies is no longer handed out', (await ask(anon, COPY_ADDRESS)).body.id !== copyId);

  // The record survives a restart, and UPSTREAM_DOWN set by the deploy counts as the operator's switch does.
  const kept = JSON.parse(readFileSync(join(webOut, 'jobs.json'), 'utf8')) as { id: string; provenance?: unknown }[];
  check('the index keeps what the drawing waited on, and nothing for one made live',
    JSON.stringify(kept.find((r) => r.id === copyId)?.provenance) === JSON.stringify([zoningKept]) && !('provenance' in (kept.find((r) => r.id === liveId) ?? {})), JSON.stringify(kept));
  await halt();
  await boot({ UPSTREAM_DOWN: PLANNING });
  const afterRestart = await ask(browser(), COPY_ADDRESS);
  check('after a restart, with its portal down by the deploy\'s setting, it is handed out', afterRestart.body.id === copyId, JSON.stringify(afterRestart));
  const pageAfter = await (await browser()(`/api/jobs/${copyId}`)).json();
  check('…and its page says the portal is still down', pageAfter.local?.portalsBack === false, JSON.stringify(pageAfter.local));
} finally {
  await halt();
  rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed. Server log:\n${serverLog}`);
  process.exit(1);
}
console.log('\nprovenance-jobs: a drawing made from copies is kept, said and handed out only while it has to be; all checks pass');
