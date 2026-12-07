/* What Overpass answers is believed only when it is the answer
 * (overpassQuery, src/lib/http.ts).
 *
 * An Overpass server that gives up on a query part-way still answers 200 and
 * valid JSON, with what it had found and a remark ("runtime error: Query timed
 * out"): drawn, that is a map with half its buildings. Such an answer is
 * refused, never cached, and the next mirror is asked.
 *
 * The local Overpass holds only its extract and answers an empty JSON outside
 * it, which was cached and drawn as "no buildings, no stops" for regional
 * sites. Its coverage (OVERPASS_LOCAL_BBOX, else the file ensure-overpass.sh
 * publishes) keeps it from being asked about a window outside; with no
 * coverage known, an empty local answer waits until the public mirrors have
 * been asked.
 *
 * When nothing answers, the answer an earlier run kept stands in, labelled
 * with its date. The servers are stood in for; no network.
 *
 *   npx tsx test/overpass-remark.mts
 */

import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = mkdtempSync(join(tmpdir(), 'overpass-remark-'));
process.env.SITE_CACHE_DIR = DIR;
delete process.env.UPSTREAM_DOWN;
delete process.env.OVERPASS_LOCAL;
delete process.env.OVERPASS_LOCAL_BBOX;
process.env.OVERPASS_COVERAGE_FILE = join(DIR, 'no-such-coverage');

const { overpassQuery, queryBbox, localCoverage } = await import('../src/lib/http.ts');
const { current, runWithLedger } = await import('../src/lib/provenance.ts');
const { _testing, UpstreamError } = await import('../src/lib/upstreams.ts');
const { cachedJson, DAY_MS } = await import('../src/lib/cache.ts');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };

const LOCAL = 'http://overpass-nsw/api/interpreter';
const SYDNEY = '-34.058,150.827,-33.681,151.328';
// Bus stops round Maroubra (inside the Sydney extract) and round Orange (far outside it).
const query = (s: number, w: number, n: number, e: number) => `[out:json][timeout:60];(node["highway"="bus_stop"](${s},${w},${n},${e});relation["route"="bus"](${s},${w},${n},${e}););out geom;`;
const MAROUBRA = query(-33.952, 151.235, -33.946, 151.243);
const ORANGE = query(-33.287, 149.095, -33.281, 149.103);

const stop = { elements: [{ type: 'node', id: 1, lat: -33.95, lon: 151.24, tags: { highway: 'bus_stop' } }] };
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const remark = () => ok({ version: 0.6, elements: [{ type: 'node', id: 9 }], remark: 'runtime error: Query timed out in "query" at line 1 after 26 seconds.' });

/** Who was asked, and each server's answer by host. */
let asked: string[] = [];
let answers: Record<string, () => Response> = {};
const real = globalThis.fetch;
globalThis.fetch = (async (input: string | URL) => {
  const host = new URL(String(input)).host;
  asked.push(host);
  return (answers[host] ?? (() => new Response('busy', { status: 503 })))();
}) as typeof fetch;
const cacheFiles = () => { try { return readdirSync(join(DIR, 'osm')); } catch { return []; } };
const run = async (q: string) => {
  const lines: string[] = [];
  let ledger: ReturnType<typeof current> = [];
  const value = await runWithLedger(async () => { try { return await overpassQuery(q, { rounds: 1, log: (m) => lines.push(m) }); } finally { ledger = current(); } })
    .then((v) => v, (e: Error) => e);
  return { value, lines, ledger };
};
const reset = () => { asked = []; answers = {}; _testing.reset(); rmSync(join(DIR, 'osm'), { recursive: true, force: true }); rmSync(join(DIR, 'buildings-osm'), { recursive: true, force: true }); };
const folder = (name: string) => { try { return readdirSync(join(DIR, name)).filter((f) => !f.endsWith('.tmp')); } catch { return []; } };
/** The buildings' own cache around the query, as src/fetch/buildings.ts keeps it, inside a run. */
const buildings = async (q: string) => {
  const lines: string[] = [];
  let ledger: ReturnType<typeof current> = [];
  const value = await runWithLedger(async () => {
    try { return await cachedJson('buildings-osm', 'k', 30 * DAY_MS, async () => ({ count: (await overpassQuery(q, { rounds: 1, log: (m) => lines.push(m) })).elements.length })); } finally { ledger = current(); }
  }).then((v) => v, (e: Error) => e);
  return { value, lines, ledger };
};
/** Where older code kept the answer to `q`. */
const olderFile = (q: string) => join(DIR, 'osm', `${createHash('sha1').update(q).digest('hex').slice(0, 16)}.json`);

try {
  // ---- the window a query asks about ------------------------------------------------------
  check('a query\'s window is every box in it together', JSON.stringify(queryBbox(MAROUBRA)) === JSON.stringify({ south: -33.952, west: 151.235, north: -33.946, east: 151.243 }), queryBbox(MAROUBRA));
  check('a query with no box has no window', queryBbox('[out:json];node(id:1);out;') === null);
  check('no coverage when nobody has said', localCoverage() === null);

  // ---- a remark is refused, and never kept --------------------------------------------------------
  reset();
  answers = { 'overpass-api.de': remark, 'overpass.private.coffee': () => ok(stop) };
  const r1 = await run(MAROUBRA);
  check('an answer with a runtime-error remark is refused: the next mirror is asked', asked.join() === 'overpass-api.de,overpass.private.coffee' && r1.value?.elements?.[0]?.id === 1, { asked, value: String(r1.value) });
  const kept = cacheFiles().map((f) => readFileSync(join(DIR, 'osm', f), 'utf8'));
  check('only the whole answer is cached', kept.length === 1 && !kept[0].includes('remark') && JSON.parse(kept[0]).elements[0].id === 1, kept);
  check('a good answer is recorded live', r1.ledger.length === 1 && r1.ledger[0].origin === 'live' && r1.ledger[0].sourceId === 'osm');

  reset();
  answers = Object.fromEntries(['overpass-api.de', 'overpass.private.coffee', 'overpass.kumi.systems', 'lz4.overpass-api.de', 'z.overpass-api.de', 'maps.mail.ru'].map((h) => [h, remark]));
  const r2 = await run(MAROUBRA);
  check('when every mirror gives up part-way, nothing is drawn from those answers', r2.value instanceof Error && /no Overpass mirror answered/.test((r2.value as Error).message) && /gave up: runtime error/.test((r2.value as Error).message), String(r2.value));
  check('…and nothing is cached', cacheFiles().length === 0, cacheFiles());
  // a remark means the server is up and said no: it never opens a mirror's breaker
  const r2b = await run(MAROUBRA);
  check('remarks do not open the mirrors\' breakers', r2b.value instanceof Error && asked.filter((h) => h === 'overpass-api.de').length === 2, asked);

  // ---- nothing answers: the kept answer stands in, labelled ---------------------------------------
  reset();
  answers = { 'overpass-api.de': () => ok(stop) };
  await run(MAROUBRA);
  const file = join(DIR, 'osm', cacheFiles()[0]);
  utimesSync(file, new Date('2026-10-01T02:00:00Z'), new Date('2026-10-01T02:00:00Z'));   // past the 30 days a public answer is fresh
  answers = {};
  const r3 = await run(MAROUBRA);
  check('every mirror down: the answer an earlier run kept stands in', r3.value?.elements?.[0]?.id === 1, String(r3.value));
  check('…recorded as a last answer with its date', r3.ledger.length === 1 && r3.ledger[0].origin === 'last-answer' && r3.ledger[0].asOf === '2026-10-01T02:00:00.000Z', r3.ledger);
  check('…logged LOCAL, and out of date past 30 days', r3.lines.some((l) => /^ {2}LOCAL OpenStreetMap: last answer kept 2026-10-01 \(overpass-api\.de HTTP 503, and 5 more did not answer\)$/.test(l))
    && r3.lines.some((l) => /^ {2}WARN OpenStreetMap: OUT-OF-DATE COPY, kept 2026-10-01, older than 30 days$/.test(l)), r3.lines);
  // a cache around the query must not keep what the copy gave as fresh
  _testing.reset();
  const around = await buildings(MAROUBRA);
  check('a cache around a query a copy answered draws it…', (around.value as any)?.count === 1, String(around.value));
  check('…but does not keep it: kept with today\'s date it would come back as fresh', folder('buildings-osm').length === 0, folder('buildings-osm'));
  const outer = around.ledger.find((e) => e.sourceId === 'osm-buildings');
  check('…and records it as the copy it is, with the copy\'s date', outer?.origin === 'last-answer' && outer.asOf === '2026-10-01T02:00:00.000Z', around.ledger);

  // a query every server refused is a fault: no copy covers it over
  _testing.reset();
  answers = Object.fromEntries(['overpass-api.de', 'overpass.private.coffee', 'overpass.kumi.systems', 'lz4.overpass-api.de', 'z.overpass-api.de', 'maps.mail.ru'].map((h) => [h, () => new Response('parse error', { status: 400 })]));
  const refusedQ = await run(MAROUBRA);
  check('a query every server refused (400) is not answered from the copy', refusedQ.value instanceof UpstreamError && refusedQ.value.availability === 'bug' && !refusedQ.ledger.some((e) => e.origin === 'last-answer'), String(refusedQ.value));
  check('…and is a WARN, as a fault to fix', refusedQ.lines.some((l) => /^ {2}WARN OpenStreetMap: overpass-api\.de HTTP 400, a refused query: a fault to fix, not maintenance$/.test(l)), refusedQ.lines);
  answers = {};

  // an old cached remark (kept by older code) is not a copy
  writeFileSync(file, JSON.stringify({ elements: [], remark: 'runtime error: Query run out of memory using about 2048 MB of RAM.' }));
  utimesSync(file, new Date('2026-10-01T02:00:00Z'), new Date('2026-10-01T02:00:00Z'));
  _testing.reset();
  const r4 = await run(MAROUBRA);
  check('a remark kept by older code is not served as the copy', r4.value instanceof Error, String(r4.value));

  // ---- the local Overpass and its extract ----------------------------------------------------------------
  process.env.OVERPASS_LOCAL = LOCAL;
  process.env.OVERPASS_LOCAL_BBOX = SYDNEY;
  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }), 'overpass-api.de': () => ok({ elements: [{ type: 'node', id: 7, lat: -33.28, lon: 149.1 }] }) };
  const orange = await run(ORANGE);
  check('a window outside the local extract is not asked of it', !asked.includes('overpass-nsw') && asked[0] === 'overpass-api.de' && orange.value?.elements?.[0]?.id === 7, { asked, value: String(orange.value) });

  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }) };
  const inside = await run(MAROUBRA);
  check('inside the extract, the local answer is believed, even empty', asked.join() === 'overpass-nsw' && Array.isArray(inside.value?.elements) && inside.value.elements.length === 0, { asked, value: String(inside.value) });

  // the coverage from the file ensure-overpass.sh writes
  delete process.env.OVERPASS_LOCAL_BBOX;
  writeFileSync(join(DIR, 'overpass.coverage'), `${SYDNEY}\n`);
  process.env.OVERPASS_COVERAGE_FILE = join(DIR, 'overpass.coverage');
  check('the coverage file is read', JSON.stringify(localCoverage()) === JSON.stringify({ south: -34.058, west: 150.827, north: -33.681, east: 151.328 }), localCoverage());
  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }), 'overpass-api.de': () => ok({ elements: [{ type: 'node', id: 7 }] }) };
  await run(ORANGE);
  check('…and keeps the local Overpass to its extract', !asked.includes('overpass-nsw'), asked);

  // coverage not known: an empty local answer waits for the public mirrors
  process.env.OVERPASS_COVERAGE_FILE = join(DIR, 'no-such-coverage');
  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }), 'overpass-api.de': () => ok({ elements: [{ type: 'node', id: 7 }] }) };
  const unknown = await run(ORANGE);
  check('coverage unknown: an empty local answer is not believed before the public mirrors are asked', asked.join() === 'overpass-nsw,overpass-api.de' && unknown.value?.elements?.[0]?.id === 7, { asked, value: String(unknown.value) });
  const cached = cacheFiles().map((f) => JSON.parse(readFileSync(join(DIR, 'osm', f), 'utf8')));
  check('…and it is the public answer that is kept', cached.length === 1 && cached[0].elements[0].id === 7, cached);

  reset();
  answers = { 'overpass-nsw': () => ok(stop) };
  await run(ORANGE);
  check('coverage unknown, a local answer with something in it is believed', asked.join() === 'overpass-nsw', asked);

  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }) };
  const alone = await run(ORANGE);
  check('coverage unknown and no public mirror answering: the empty local answer is drawn, but recorded NOT AVAILABLE, never live', Array.isArray(alone.value?.elements) && alone.value.elements.length === 0
    && alone.ledger.some((e) => e.sourceId === 'osm' && e.origin === 'not-available' && e.host === 'overpass-nsw') && !alone.ledger.some((e) => e.origin === 'live')
    && alone.lines.some((l) => /^ {2}WARN OpenStreetMap: NOT AVAILABLE \(only the local Overpass answered, with nothing, and what its extract covers is not known\)$/.test(l)), { value: String(alone.value), ledger: alone.ledger, lines: alone.lines });
  check('…which is not cached', cacheFiles().length === 0, cacheFiles());
  reset();
  answers = { 'overpass-nsw': () => ok({ elements: [] }) };
  const unvouched = await buildings(ORANGE);
  check('…nor kept by a cache around the query', (unvouched.value as any)?.count === 0 && folder('buildings-osm').length === 0, { value: String(unvouched.value), kept: folder('buildings-osm') });

  // older code kept the local Overpass's empty answers about windows outside its extract
  reset();
  mkdirSync(join(DIR, 'osm'), { recursive: true });
  writeFileSync(olderFile(ORANGE), JSON.stringify({ elements: [] }));
  answers = { 'overpass-api.de': () => ok({ elements: [{ type: 'node', id: 7 }] }) };
  const older = await run(ORANGE);
  check('an empty answer older code kept, where a local Overpass was asked, is not believed fresh', asked.includes('overpass-api.de') && older.value?.elements?.[0]?.id === 7, { asked, value: String(older.value) });
  reset();
  mkdirSync(join(DIR, 'osm'), { recursive: true });
  writeFileSync(olderFile(ORANGE), JSON.stringify({ elements: [] }));
  utimesSync(olderFile(ORANGE), new Date('2026-10-01T02:00:00Z'), new Date('2026-10-01T02:00:00Z'));
  const olderStale = await run(ORANGE);
  check('…nor stands in as the copy when nothing answers', olderStale.value instanceof Error && !olderStale.ledger.some((e) => e.origin === 'last-answer'), String(olderStale.value));
  reset();
  mkdirSync(join(DIR, 'osm'), { recursive: true });
  writeFileSync(olderFile(ORANGE), JSON.stringify(stop));
  const olderFull = await run(ORANGE);
  check('an answer older code kept that holds something is still believed', asked.length === 0 && olderFull.value?.elements?.[0]?.id === 1, { asked, value: String(olderFull.value) });

  // A heavy query that outlasts the client's own wait on every mirror is a slow answer, not every mirror down: the
  // queries ask the servers for 90 s and more, and the client waits 40. Their breakers stay shut.
  delete process.env.OVERPASS_LOCAL;
  reset();
  const MIRRORS = ['overpass-api.de', 'overpass.private.coffee', 'overpass.kumi.systems', 'lz4.overpass-api.de', 'z.overpass-api.de', 'maps.mail.ru'];
  const outlasted = () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
  answers = Object.fromEntries(MIRRORS.map((h) => [h, outlasted]));
  const heavy: Awaited<ReturnType<typeof run>>[] = [];
  for (const n of [1, 2, 3]) heavy.push(await run(query(-33.95 - n / 100, 151.235, -33.946, 151.243)));
  check('heavy queries the client gave up on at every mirror fail as before', heavy.every((r) => r.value instanceof Error && /timed out after 40 s/.test(r.value.message)), heavy.map((r) => String(r.value)));
  answers = Object.fromEntries(MIRRORS.map((h) => [h, () => ok(stop)]));
  asked = [];
  const after = await run(MAROUBRA);
  check('…and every mirror is still asked: a small query is answered by the first', asked.join() === 'overpass-api.de' && after.value?.elements?.[0]?.id === 1, { asked, value: String(after.value) });

  // an Overpass that is down counts toward its breaker; three times and it is skipped
  reset();
  for (let i = 0; i < 3; i++) await run(MAROUBRA);
  asked = [];
  await run(MAROUBRA);
  check('mirrors that keep failing are skipped once their breakers open', asked.length === 0, asked);
} finally {
  globalThis.fetch = real;
  rmSync(DIR, { recursive: true, force: true });
}

if (failures.length) { console.error(`overpass-remark: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('overpass-remark: remarks refused, the local extract kept to its coverage, kept answers labelled; all checks pass');
