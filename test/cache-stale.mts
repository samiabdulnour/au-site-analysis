/* A copy stands in when its source is down, says so, and nothing that is not
 * the data is ever kept.
 *
 * src/lib/cache.ts: an entry past its shelf life is served when the fetch
 * fails because the source is down (a 503, a refused connection, a web page
 * where data was expected), recorded in the run's ledger as a last answer with
 * the date the entry was kept, and logged as a LOCAL line, with a WARN when
 * the copy is past its source's limit. A request the source refused (a 404)
 * is a fault, not maintenance: the copy is not served to hide it, and a WARN
 * says it was there. Web pages, empty answers and upstream errors are never
 * written.
 *
 * src/lib/lastAnswer.ts through getJson and fetchBytes: inside a pipeline
 * run each good answer is kept under its request and stands in, at any age,
 * when the service is down; a maintenance page or "service not started" is
 * not kept; outside a run nothing is kept or served; the store keeps under its
 * cap by dropping the answers used least recently.
 *
 * Everything is stood in for, in a folder of the test's own; no network.
 *
 *   npx tsx test/cache-stale.mts
 */

import { fork } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---- as a child: one job keeping one tile in the aerial store, as each job is a process of its own -------------
if (process.env.AREA_CHILD) {
  const { runWithLedger } = await import('../src/lib/provenance.ts');
  const { IMAGERY, areaKey, keepArea } = await import('../src/fetch/areaCache.ts');
  const tile = new Uint8Array(Number(process.env.AREA_BYTES)).fill(7);
  tile.set([0xff, 0xd8, 0xff, 0xe0]);
  runWithLedger(() => { keepArea(IMAGERY, areaKey('job', process.env.AREA_CHILD!), tile); });
  process.exit(0);
}

const DIR = mkdtempSync(join(tmpdir(), 'cache-stale-'));
process.env.SITE_CACHE_DIR = DIR;
delete process.env.UPSTREAM_DOWN;
delete process.env.CACHE_GB;
process.env.CACHE_FLOOR_GB = '0';           // whatever this machine's disk holds; the floor is checked on its own below

const { cachedJson, cachedText, DAY_MS } = await import('../src/lib/cache.ts');
const { announce, current, runWithLedger } = await import('../src/lib/provenance.ts');
const { UpstreamError, _testing, admit } = await import('../src/lib/upstreams.ts');
const { queryWhere, countWhere } = await import('../src/lib/arcgis.ts');
const { fetchBytes, retryFetch } = await import('../src/lib/http.ts');
const { answerKey, capBytes, evict, keepAnswer, lastAnswer, volume } = await import('../src/lib/lastAnswer.ts');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };

/** `fn` inside a pipeline run, with what it logged and what its ledger holds. */
async function inRun<T>(fn: () => Promise<T>) {
  const lines: string[] = [];
  let ledger: ReturnType<typeof current> = [];
  const value = await runWithLedger(async () => { try { return await fn(); } finally { ledger = current(); } }, { log: (m) => lines.push(m) }).then((v) => v, (e: Error) => e);
  return { value, lines, ledger };
}
const age = (folder: string, file: string, when: string) => { const d = new Date(when); utimesSync(join(DIR, folder, file), d, d); };
const files = (folder: string) => { try { return readdirSync(join(DIR, folder)).filter((f) => !f.endsWith('.tmp')); } catch { return []; } };
const down503 = () => { throw new UpstreamError('schools dataset -> HTTP 503', 'unavailable', 'data.nsw.gov.au HTTP 503', { status: 503 }); };
const KEPT = '2026-11-30T02:00:00Z';

try {
  // ---- src/lib/cache.ts ------------------------------------------------------------------------
  const csv = 'School_name,Latitude\nA,1\n';
  await cachedText('schools', 'master.csv', 30 * DAY_MS, async () => csv);
  const fresh = await inRun(() => cachedText('schools', 'master.csv', 30 * DAY_MS, async () => { throw new Error('must not be asked'); }));
  check('a fresh entry is served as it always was: no LOCAL line, recorded live', fresh.value === csv && fresh.lines.length === 0 && fresh.ledger[0]?.origin === 'live', fresh);

  age('schools', 'master.csv', KEPT);
  const stale = await inRun(() => cachedText('schools', 'master.csv', 1 * DAY_MS, async () => down503()));
  check('an expired entry is served when the source is down', stale.value === csv, stale.value);
  check('…recorded as a last answer with the date it was kept', stale.ledger.length === 1 && stale.ledger[0].origin === 'last-answer' && stale.ledger[0].asOf === new Date(KEPT).toISOString() && stale.ledger[0].sourceId === 'schools', stale.ledger);
  check('…and logged as a LOCAL line with that date and the reason', stale.lines.length === 1 && stale.lines[0] === '  LOCAL Schools: last answer kept 2026-11-30 (data.nsw.gov.au HTTP 503)', stale.lines);

  // other ways of being down
  for (const [why, fail] of [
    ['a refused connection', () => { throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) }); }],
    ['a web page where JSON was expected', () => { throw new SyntaxError('Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON'); }],
    ['a timeout', () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); }],
    ['a maintenance page answered 200', async () => '<!DOCTYPE html><html><body>Down for maintenance</body></html>'],
  ] as [string, () => Promise<string>][]) {
    const r = await inRun(() => cachedText('schools', 'master.csv', 1 * DAY_MS, fail));
    check(`${why}: the expired entry stands in`, r.value === csv && r.ledger[0]?.origin === 'last-answer' && /^ {2}LOCAL Schools: last answer kept 2026-11-30/.test(r.lines[0] ?? ''), { value: String(r.value), lines: r.lines });
  }
  check('a maintenance page was not written over the entry', statSync(join(DIR, 'schools', 'master.csv')).mtime.toISOString() === new Date(KEPT).toISOString());

  // the source forced down by UPSTREAM_DOWN: the reason is the bare word, so the copy carries the host itself, or the
  // title block would call an NSW portal "other sources" and the job page would take it for back
  process.env.UPSTREAM_DOWN = 'data.nsw.gov.au';
  const forced = await inRun(() => cachedText('schools', 'master.csv', 1 * DAY_MS, async () => (await retryFetch('https://data.nsw.gov.au/data/schools.csv', {}, { attempts: 1 })).text()));
  delete process.env.UPSTREAM_DOWN;
  check('a source forced down: the copy stands in, naming the host it was not asked of',
    forced.value === csv && forced.ledger[0]?.origin === 'last-answer' && forced.ledger[0]?.reason === 'UPSTREAM_DOWN' && forced.ledger[0]?.host === 'data.nsw.gov.au', forced.ledger);

  // a copy past its source's limit: still served, and a WARN says it is out of date
  age('schools', 'master.csv', new Date(Date.now() - 200 * DAY_MS).toISOString());
  const old = await inRun(() => cachedText('schools', 'master.csv', 1 * DAY_MS, async () => down503()));
  check('a copy past its limit is still served, with LOCAL and an OUT-OF-DATE WARN', old.value === csv && old.lines.length === 2 && /^ {2}WARN Schools: OUT-OF-DATE COPY, kept \d{4}-\d\d-\d\d, older than 120 days$/.test(old.lines[1]), old.lines);
  age('schools', 'master.csv', KEPT);

  // a refused request: no copy to hide it, and a WARN
  const refused = await inRun(() => cachedText('schools', 'master.csv', 1 * DAY_MS, async () => { throw new Error('schools dataset HTTP 404'); }));
  check('a 404 is not served from the copy: the error stands', refused.value instanceof Error && /HTTP 404/.test(refused.value.message) && !refused.ledger.some((e) => e.origin === 'last-answer'), refused);
  check('…and a WARN says a copy was there and was not used', refused.lines.length === 1 && /^ {2}WARN Schools: .*HTTP 404.*a refused request is a fault to fix, not maintenance, so the copy kept 2026-11-30 is not used$/.test(refused.lines[0]), refused.lines);

  // nothing that is not the data is written
  const html = await inRun(() => cachedText('tzp24', 'zones.csv', 30 * DAY_MS, async () => '<html><head><title>Maintenance</title></head></html>'));
  check('a web page with no copy to stand in: it fails, as the source not answering', html.value instanceof UpstreamError && html.value.availability === 'unavailable', String(html.value));
  check('…and nothing is written', files('tzp24').length === 0, files('tzp24'));
  const empty = await inRun(() => cachedText('tzp24', 'zones.csv', 30 * DAY_MS, async () => '  \n'));
  check('an empty answer is not written either', empty.value instanceof Error && files('tzp24').length === 0);
  const arcErr = await inRun(() => cachedJson('location', 'k', 30 * DAY_MS, async () => ({ error: { code: 500, message: 'Service not started' } })));
  check('an ArcGIS error as the value is not written', arcErr.value instanceof UpstreamError && files('location').length === 0, String(arcErr.value));
  const remark = await inRun(() => cachedJson('footways', 'k', 30 * DAY_MS, async () => ({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 26 seconds.' })));
  check('an Overpass error remark as the value is not written', remark.value instanceof UpstreamError && files('footways').length === 0, String(remark.value));
  const partial = await cachedJson('wind', 'k', 30 * DAY_MS, async () => ({ rose: [1] }), { keep: () => false });
  check('a value the caller says not to keep is returned, not written', partial.rose[0] === 1 && files('wind').length === 0);
  const own = await inRun(() => cachedJson('abs', 'k', 30 * DAY_MS, async () => [] as number[], { validate: (v) => (v.length ? null : 'no rows') }));
  check('a caller\'s own check refuses an answer as not the data', own.value instanceof UpstreamError && files('abs').length === 0, String(own.value));

  // an old entry that is itself a maintenance page (kept before such pages were refused) is neither fresh nor a copy
  mkdirSync(join(DIR, 'strategies'), { recursive: true });
  writeFileSync(join(DIR, 'strategies', 'lsps-index.json'), JSON.stringify({ error: { code: 503, message: 'Unavailable' } }));
  const poisoned = await inRun(() => cachedJson('strategies', 'lsps-index', 30 * DAY_MS, async () => down503()));
  check('an error kept by older code is not served, fresh or stale', poisoned.value instanceof UpstreamError && poisoned.lines.length === 0, { value: String(poisoned.value), lines: poisoned.lines });

  // outside a run: the copy still stands in, said through the log given
  const said: string[] = [];
  const outside = await cachedText('schools', 'master.csv', 1 * DAY_MS, async () => down503(), { log: (m) => said.push(m) });
  check('outside a run the expired entry still stands in, and is said', outside === csv && said.length === 1 && /^ {2}LOCAL Schools: last answer kept/.test(said[0]), said);

  // a value a copy stood in for somewhere inside its fetcher is drawn, not kept
  const nested = await inRun(() => cachedJson('location', 'around-schools', 30 * DAY_MS, async () => ({ rows: (await cachedText('schools', 'master.csv', 1 * DAY_MS, async () => down503())).length })));
  check('a value built on a copy is drawn', (nested.value as any)?.rows === csv.length, String(nested.value));
  check('…but not kept: with today\'s date it would come back as a fresh entry, recorded live', files('location').length === 0, files('location'));
  const outerEntry = nested.ledger.find((e) => e.sourceId === 'location');
  check('…and is recorded as the copy it is, with the copy\'s date', outerEntry?.origin === 'last-answer' && outerEntry.asOf === new Date(KEPT).toISOString(), nested.ledger);
  const missing = await inRun(() => cachedJson('location', 'with-a-gap', 30 * DAY_MS, async () => {
    announce({ sourceId: 'zoning', label: 'Zoning', origin: 'not-available', asOf: new Date().toISOString(), reason: 'mapprod3.example.test HTTP 503' });
    return { roads: [1] };
  }));
  check('a value with a layer missing is drawn, not kept', (missing.value as any)?.roads?.[0] === 1 && files('location').length === 0, files('location'));

  // ---- the last-answer store, through getJson --------------------------------------------------
  const LAYER = 'https://portal.example.test/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8';
  const features = { features: [{ attributes: { lotidstring: '1//DP1' }, geometry: { rings: [[[151, -33.8], [151.001, -33.8], [151.001, -33.799], [151, -33.8]]] } }] };
  let answer: () => Response = () => new Response(JSON.stringify(features), { status: 200, headers: { 'content-type': 'application/json' } });
  const real = globalThis.fetch;
  globalThis.fetch = (async () => answer()) as typeof fetch;
  const ask = (where = "lotidstring = '1//DP1'") => queryWhere(LAYER, where, '*', undefined, { attempts: 1 });
  const store = () => files('last-answer').flatMap((sub) => files(join('last-answer', sub)));

  await ask();
  check('outside a run a good answer is not kept', store().length === 0, store());
  const live = await inRun(() => ask());
  check('inside a run it is kept under its request', store().length === 1);
  check('…and recorded live under the layer\'s name', live.ledger.length === 1 && live.ledger[0].sourceId === 'cadastre' && live.ledger[0].origin === 'live' && live.lines.length === 0, live.ledger);
  // date the kept answer
  const keyFile = join(DIR, 'last-answer', store()[0].slice(0, 2), store()[0]);
  utimesSync(keyFile, new Date(KEPT), new Date(KEPT));

  for (const [why, response] of [
    ['a 503', () => new Response('busy', { status: 503 })],
    ['a maintenance page answered 200', () => new Response('<!DOCTYPE html><html><body>Scheduled maintenance</body></html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['"Service not started"', () => new Response(JSON.stringify({ error: { code: 500, message: 'Service NSW_Land_Parcel_Property_Theme/FeatureServer not started' } }), { status: 200 })],
  ] as [string, () => Response][]) {
    _testing.reset();
    answer = response;
    const r = await inRun(() => ask());
    const fc = r.value as any;
    check(`${why}: the last answer stands in`, fc?.features?.[0]?.properties?.lotidstring === '1//DP1', String(r.value));
    check(`${why}: recorded as a last answer kept ${KEPT}`, r.ledger.length === 1 && r.ledger[0].origin === 'last-answer' && r.ledger[0].asOf === new Date(KEPT).toISOString() && r.ledger[0].label === 'Cadastre', r.ledger);
    check(`${why}: one LOCAL line`, r.lines.length === 1 && /^ {2}LOCAL Cadastre: last answer kept 2026-11-30 \(portal\.example\.test .+\)$/.test(r.lines[0]), r.lines);
    check(`${why}: and the failure is not kept over it`, statSync(keyFile).mtime.toISOString() === new Date(KEPT).toISOString());
  }
  check('the last answer is kept whatever its age (here, the date it was kept is what is said)', lastAnswer(store()[0])?.keptAt.toISOString() === new Date(KEPT).toISOString());

  _testing.reset();
  answer = () => new Response('busy', { status: 503 });
  const other = await inRun(() => ask("lotidstring = '2//DP2'"));
  check('another request has no last answer: it fails as before', other.value instanceof Error && /HTTP 503/.test((other.value as Error).message) && other.lines.length === 0, String(other.value));
  const outsideRun = await ask().then(() => 'answered', (e: Error) => e.message);
  check('outside a run no last answer is served', /HTTP 503/.test(outsideRun), outsideRun);

  _testing.reset();
  answer = () => new Response(JSON.stringify({ error: { code: 400, message: 'Invalid query' } }), { status: 200 });
  const bad = await inRun(() => ask());
  check('an invalid query is not hidden by the last answer', bad.value instanceof Error && !bad.ledger.some((e) => e.origin === 'last-answer'), String(bad.value));
  check('…and is a WARN', bad.lines.length === 1 && /^ {2}WARN Cadastre: .*Invalid query/.test(bad.lines[0]), bad.lines);

  // a count is checked to be a count
  _testing.reset();
  answer = () => new Response(JSON.stringify({ count: 7 }), { status: 200 });
  const counted = await inRun(() => countWhere(LAYER, '1=1', { attempts: 1 }));
  answer = () => new Response(JSON.stringify({ features: [] }), { status: 200 });
  const notCount = await inRun(() => countWhere(LAYER, '1=1', { attempts: 1 }));
  check('a count answered with something else is not the answer: the kept count stands in', counted.value === 7 && notCount.value === 7 && notCount.ledger[0]?.origin === 'last-answer', { counted: counted.value, notCount: String(notCount.value) });

  // ---- through fetchBytes, for pictures ---------------------------------------------------------
  _testing.reset();
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(200).fill(7)]);
  const TILE = 'https://tiles.example.test/tileservices/Hosted/Old/MapServer/tile/18/1/2';
  const src = { sourceId: 'aerial-1943', label: '1943 aerial' };
  globalThis.fetch = (async () => answer()) as typeof fetch;
  answer = () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
  const got = await inRun(() => fetchBytes(TILE, { attempts: 1, reads: 1, expect: 'png', source: src }));
  check('a picture is kept inside a run', (got.value as Uint8Array).length === PNG.length && lastAnswer(answerKey(TILE)) !== null);
  answer = () => new Response('<!DOCTYPE html><html><body>maintenance</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const page = await inRun(() => fetchBytes(TILE, { attempts: 1, reads: 1, expect: 'png', source: src }));
  check('a web page where a picture was expected: the kept picture stands in, labelled', (page.value as Uint8Array)[0] === 0x89 && page.ledger[0]?.origin === 'last-answer' && /^ {2}LOCAL 1943 aerial: last answer kept/.test(page.lines[0] ?? ''), { value: String(page.value), lines: page.lines });
  check('…and the page is not kept over it', lastAnswer(answerKey(TILE))!.value[0] === 0x89);
  const bare = await fetchBytes(TILE, { attempts: 1, reads: 1, expect: 'png' }).then(() => 'answered', (e: Error) => e.message);
  check('without a run, a web page where a picture was expected fails by name', /answered a web page, not a picture/.test(bare), bare);
  const DEM = 'https://dem.example.test/arcgis/rest/services/public/DEM/ImageServer/exportImage?bbox=1';
  const dsrc = { sourceId: 'dem', label: 'Terrain' };
  answer = () => new Response(new Uint8Array([0x49, 0x49, 0x2a, 0x00, 1, 2, 3]), { status: 200 });
  await inRun(() => fetchBytes(DEM, { attempts: 1, reads: 1, source: dsrc }));
  answer = () => new Response('<!DOCTYPE html><html><body>Service unavailable</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const unsaid = await inRun(() => fetchBytes(DEM, { attempts: 1, reads: 1, source: dsrc }));
  check('with nothing expected, a web page is still not the download: the kept bytes stand in, labelled', (unsaid.value as Uint8Array)?.[0] === 0x49 && unsaid.ledger[0]?.origin === 'last-answer', { value: String(unsaid.value), ledger: unsaid.ledger });
  check('…and the page is never kept over them', lastAnswer(answerKey(DEM))!.value[0] === 0x49);
  answer = () => new Response(new Uint8Array(0), { status: 200 });
  const nothing = await fetchBytes(DEM, { attempts: 1, reads: 1 }).then(() => 'answered', (e: Error) => e.message);
  check('…nor is an empty body', /answered nothing/.test(nothing), nothing);

  // What a picture that is not one means. An ArcGIS refusal in its JSON, answered 200, is a fault in the request:
  // no copy covers it, it is a WARN, and it never opens the service's breaker.
  _testing.reset();
  const MODEL = 'https://dem.example.test/arcgis/rest/services/public/DEM/ImageServer/exportImage?bbox=2&format=tiff';
  const tiffBody = () => new Response(new Uint8Array([0x49, 0x49, 0x2a, 0x00, ...new Array(300).fill(1)]), { status: 200, headers: { 'content-type': 'image/tiff' } });
  const fetchModel = () => inRun(() => fetchBytes(MODEL, { attempts: 1, reads: 1, expect: 'tiff', source: dsrc }));
  const thrice = async () => { const out = []; for (let i = 0; i < 3; i++) out.push(await fetchModel()); return out; };
  answer = tiffBody;
  await fetchModel();
  answer = () => new Response(JSON.stringify({ error: { code: 400, message: 'Invalid or missing input parameters.', details: [] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  const turnedAway = await thrice();
  check('an ArcGIS 400 where a picture was expected is a refusal: no copy covers it', turnedAway.every((r) => r.value instanceof UpstreamError && r.value.availability === 'bug' && !r.ledger.some((e) => e.origin === 'last-answer')), turnedAway.map((r) => [String(r.value), r.ledger]));
  check('…said as a WARN, worded as a refusal', turnedAway.every((r) => r.lines.length === 1 && /^ {2}WARN Terrain: dem\.example\.test code 400, a refused request \(Invalid or missing input parameters\.\): a fault to fix, not maintenance$/.test(r.lines[0])), turnedAway.map((r) => r.lines));
  check('…and three of them never open the service\'s breaker', (await admit(MODEL)).live);
  // The same JSON saying the service is not started is the service down: the kept picture stands in, and it counts.
  answer = () => new Response(JSON.stringify({ error: { code: 500, message: 'Service public/DEM/ImageServer not started', details: [] } }), { status: 200 });
  const stopped = await thrice();
  check('ArcGIS "not started" where a picture was expected is the service down: the kept picture stands in, labelled', stopped.every((r) => (r.value as Uint8Array)?.[0] === 0x49 && r.ledger[0]?.origin === 'last-answer'), stopped.map((r) => [String(r.value), r.lines]));
  check('…and three of them open its breaker', !(await admit(MODEL)).live);
  // Bytes of no kind (neither a page, nor JSON, nor a picture) say nothing sure of the service: the copy stands in,
  // but the breaker does not count them.
  _testing.reset();
  answer = () => new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]), { status: 200 });
  const odd = await thrice();
  check('bytes that are no picture: the kept picture stands in, labelled', odd.every((r) => (r.value as Uint8Array)?.[0] === 0x49 && r.ledger[0]?.origin === 'last-answer'), odd.map((r) => String(r.value)));
  check('…and three of them never open the breaker', (await admit(MODEL)).live);
  globalThis.fetch = real;

  // ---- the store keeps under its cap, least recently used first --------------------------------
  const keys = ['a', 'b', 'c', 'd'].map((k) => answerKey(`https://cap.test/${k}`));
  keys.forEach((k, i) => {
    keepAnswer(k, 'x'.repeat(1000));
    const f = join(DIR, 'last-answer', k.slice(0, 2), k);
    utimesSync(f, new Date(Date.parse('2026-12-01T00:00:00Z') + i * 60_000), new Date(KEPT));     // used in order a, b, c, d
  });
  lastAnswer(keys[0]);                                       // 'a' used just now: no longer the least recent
  const total = evict(Infinity).bytes;                       // nothing removed: the size it is
  const res = evict(total - 1200);                           // over by 1200 bytes, brought to nine tenths: two of the 1000-byte answers go
  const left = new Set(store());
  check('over its cap, the least recently used go first', !left.has(keys[1]) && !left.has(keys[2]) && left.has(keys[0]) && left.has(keys[3]) && res.removed === 2, { removed: res.removed, left: [...left].length });
  check('using an answer does not change when it was kept', lastAnswer(keys[0])?.keptAt.toISOString() === new Date(KEPT).toISOString());

  // bounded by the disk it is on, whatever its cap
  const disk = volume();
  check('the cap, unless set, is 4 GB or a tenth of the volume, whichever is less', !!disk && capBytes() === Math.min(4 * 1024 ** 3, disk.size / 10), { cap: capBytes(), disk });
  process.env.CACHE_GB = '0.5';
  check('CACHE_GB sets it', capBytes() === 0.5 * 1024 ** 3);
  delete process.env.CACHE_GB;
  process.env.CACHE_FLOOR_GB = String(Math.ceil((disk?.free ?? 0) / 1024 ** 3) + 1);
  const floorKey = answerKey('https://floor.test/a');
  keepAnswer(floorKey, 'x'.repeat(1000));
  check('with less free on the volume than CACHE_FLOOR_GB, nothing is kept', lastAnswer(floorKey) === null);
  process.env.CACHE_FLOOR_GB = '0';

  // ---- the aerial store keeps under its cap, kept by many jobs -----------------------------------
  // Each job is a process of its own and keeps a tile or two, far under a twentieth of the cap: what says when to
  // look at the store's size must be shared by them all, or a store of a thousand jobs' tiles is never looked at.
  {
    const CAP = 200_000, TILE = 9_000, JOBS = 30;
    process.env.IMAGERY_CACHE_GB = String(CAP / 1024 ** 3);
    const self = fileURLToPath(import.meta.url);
    for (let i = 0; i < JOBS; i++) {
      await new Promise((r) => fork(self, [], { execArgv: ['--import', 'tsx'], env: { ...process.env, AREA_CHILD: String(i), AREA_BYTES: String(TILE) } }).once('exit', r));
    }
    delete process.env.IMAGERY_CACHE_GB;
    const root = join(DIR, 'imagery');
    let bytes = 0, tiles = 0;
    for (const sub of readdirSync(root).filter((d) => !d.startsWith('.'))) {
      for (const f of readdirSync(join(root, sub)).filter((n) => !n.endsWith('.tmp'))) { bytes += statSync(join(root, sub, f)).size; tiles++; }
    }
    const { areaKey } = await import('../src/fetch/areaCache.ts');
    const last = areaKey('job', String(JOBS - 1));
    check(`${JOBS} jobs of a tile each: the aerial store keeps within its cap and a twentieth`, tiles < JOBS && bytes <= CAP * 1.05 + TILE, { tiles, bytes, cap: CAP });
    check('…the last kept still there', existsSync(join(root, last.slice(0, 2), last)));
  }
} finally {
  rmSync(DIR, { recursive: true, force: true });
}

if (failures.length) { console.error(`cache-stale: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('cache-stale: copies stand in when sources are down, labelled; failures are never kept; all checks pass');
