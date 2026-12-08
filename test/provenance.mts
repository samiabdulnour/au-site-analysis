/* Where each layer came from, and what the sheets say about it
 * (src/lib/provenance.ts): the ledger a pipeline run keeps, one entry per
 * source with the worst origin it was drawn from; the title-block line naming
 * the copies used and their dates, in Sydney's time; the dagger on legend rows
 * drawn from a copy; NOT AVAILABLE rows; the red OUT-OF-DATE COPY note past a
 * source's limit; the dates for summary rows and the slides' sources table;
 * and the LOCAL and WARN log lines. An older bundle, with no ledger, says
 * nothing new. No network.
 *
 *   npx tsx test/provenance.mts
 */

import {
  announce, current, describeSource, forSource, hasDagger, inRun, localLine, logLines, maxAgeDays, notAvailableWarn,
  outOfDateWarn, record, runWithLedger, sheetNote, sourceForFolder, sydneyDate, sydneyDay, sydneyTime, type ProvenanceEntry,
} from '../src/lib/provenance.ts';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---- dates in Sydney's time --------------------------------------------------------
// 07:05 UTC on 6 December is 18:05 in Sydney (daylight saving, +11); 13:30 UTC on 30 November is already 1 December there.
eq('a date in Sydney', sydneyDate('2026-12-06T07:05:00Z'), '6 Dec 2026');
eq('a time in Sydney, daylight saving', sydneyTime('2026-12-06T07:05:00Z'), '18:05');
eq('the day turns over in Sydney before UTC', sydneyDay('2026-11-30T13:30:00Z'), '2026-12-01');
eq('a winter time in Sydney (+10)', sydneyTime('2026-06-15T08:00:00Z'), '18:00');
eq('September is Sep, whatever the locale says', sydneyDate('2026-09-30T02:00:00Z'), '30 Sep 2026');

// ---- the ledger ------------------------------------------------------------------------
record({ sourceId: 'zoning', label: 'Zoning', origin: 'live', asOf: '2026-12-06T07:00:00Z' });
check('outside a run nothing is recorded, and the ledger is empty', !inRun() && current().length === 0);

const NOW = new Date('2026-12-06T07:10:00Z');
const kept = await runWithLedger(async () => {
  check('inside a run', inRun());
  record({ sourceId: 'cadastre', label: 'Cadastre', origin: 'live', asOf: '2026-12-06T07:00:00Z' });
  // the same source, one query from a copy: the copy is what the sheet must own up to
  record({ sourceId: 'cadastre', label: 'Cadastre', origin: 'last-answer', asOf: '2026-11-30T03:00:00Z', reason: 'portal.spatial.nsw.gov.au HTTP 503', host: 'portal.spatial.nsw.gov.au', at: '2026-12-06T07:05:00Z' });
  record({ sourceId: 'cadastre', label: 'Cadastre', origin: 'live', asOf: '2026-12-06T07:01:00Z' });
  // two copies of one source: the older one
  record({ sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-12-02T01:00:00Z', host: 'mapprod3.environment.nsw.gov.au', at: '2026-12-06T07:06:00Z' });
  record({ sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-11-20T01:00:00Z', host: 'mapprod3.environment.nsw.gov.au', at: '2026-12-06T07:07:00Z' });
  record({ sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-12-03T01:00:00Z', host: 'mapprod3.environment.nsw.gov.au', at: '2026-12-06T07:07:00Z' });
  record({ sourceId: 'osm', label: 'OpenStreetMap', origin: 'live', asOf: '2026-12-06T07:02:00Z' });
  // a run inside a run (the deck's streetscape): its own ledger, and the deck's too
  const inner = await runWithLedger(async () => {
    record({ sourceId: 'aerial', label: 'Aerial', origin: 'not-available', asOf: '2026-12-06T07:08:00Z', reason: 'maps.six.nsw.gov.au HTTP 503', host: 'maps.six.nsw.gov.au', at: '2026-12-06T07:08:00Z' });
    return current();
  });
  check('a run inside a run keeps its own ledger', inner.length === 1 && inner[0].sourceId === 'aerial', inner);
  return current();
});
const by = Object.fromEntries(kept.map((e) => [e.sourceId, e]));
eq('one entry per source', kept.map((e) => e.sourceId).sort(), ['aerial', 'cadastre', 'osm', 'zoning']);
check('a source live once and a copy once is the copy', by.cadastre.origin === 'last-answer' && by.cadastre.asOf === '2026-11-30T03:00:00Z', by.cadastre);
check('of two copies, the older', by.zoning.asOf === '2026-11-20T01:00:00Z', by.zoning);
check('what the inner run recorded reached the outer', by.aerial?.origin === 'not-available');
check('record() stamps when it happened', kept.every((e) => !!e.at));
check('after the run, no ledger', !inRun() && current().length === 0);

// Copies of two kinds for one layer: the older, whatever its kind. Yesterday's kept answer for the site's lots and a
// server's copy a year old for the neighbours' lots are a layer drawn in part from a year-old copy, which the sheet
// must say in red; the newer kept answer, ranked after the copy, must not hide it.
const YESTERDAY = '2026-12-05T03:00:00Z', LONG_AGO = '2025-11-02T03:00:00Z';
const lotsKept: ProvenanceEntry = { sourceId: 'cadastre', label: 'Cadastre', origin: 'last-answer', asOf: YESTERDAY, reason: 'portal.spatial.nsw.gov.au HTTP 503', host: 'portal.spatial.nsw.gov.au', at: '2026-12-06T07:05:00Z' };
const lotsHeld: ProvenanceEntry = { ...lotsKept, origin: 'local-fallback', asOf: LONG_AGO };
for (const order of [[lotsKept, lotsHeld], [lotsHeld, lotsKept]]) {
  const mixed = await runWithLedger(async () => { for (const e of order) record(e); return current(); });
  const said = order.map((e) => e.origin).join(' then ');
  check(`of two copies of different kinds, the older (${said})`, mixed.length === 1 && mixed[0].origin === 'local-fallback' && mixed[0].asOf === LONG_AGO, mixed);
  eq(`…and the sheet says it in red (${said})`, sheetNote(mixed, NOW).outOfDateLine, 'OUT-OF-DATE COPY: CADASTRE KEPT 2 NOV 2025, OLDER THAN 45 DAYS');
}
const kinds = await runWithLedger(async () => {
  record({ ...lotsHeld, asOf: YESTERDAY }); record({ ...lotsKept, asOf: LONG_AGO });
  record({ ...lotsHeld, sourceId: 'easements', label: 'Easements' }); record({ ...lotsKept, sourceId: 'easements', label: 'Easements', asOf: LONG_AGO });
  record({ sourceId: 'zoning', label: 'Zoning', origin: 'local-fallback', asOf: LONG_AGO }); record({ sourceId: 'zoning', label: 'Zoning', origin: 'live', asOf: YESTERDAY });
  record({ sourceId: 'height', label: 'Height of buildings', origin: 'last-answer', asOf: LONG_AGO }); record({ sourceId: 'height', label: 'Height of buildings', origin: 'not-available', asOf: YESTERDAY });
  return current();
});
const kind = Object.fromEntries(kinds.map((e) => [e.sourceId, `${e.origin} ${e.asOf}`]));
eq('an older kept answer is kept over a newer copy; of two of one date, the worse kind; a copy over live; nothing had over a copy', kind, {
  cadastre: `last-answer ${LONG_AGO}`, easements: `last-answer ${LONG_AGO}`, zoning: `local-fallback ${LONG_AGO}`, height: `not-available ${YESTERDAY}`,
});

// ---- what the sheets say -------------------------------------------------------------------
const note = sheetNote(kept, NOW);
eq('the title-block line names the copies and their dates, the time the portals were found down, in Sydney',
  note.line, 'LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: CADASTRE KEPT 30 NOV 2026 · ZONING KEPT 20 NOV 2026');
check('the dagger goes on the copies\' rows, by id or label in any case', hasDagger(note, 'cadastre') && hasDagger(note, 'ZONING') && hasDagger(note, 'Zoning') && !hasDagger(note, 'osm') && !hasDagger(note, 'aerial'));
eq('a layer with nothing is a NOT AVAILABLE row, with the day the portal was down',
  note.notAvailable.map((n) => n.line), ['AERIAL: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)']);
check('zoning kept 16 days ago is within its 21 days; nothing out of date', !note.anyOutOfDate && note.outOfDate.length === 0 && note.outOfDateLine === null, note.outOfDate);
eq('summary rows: a copy is "as at" its date', forSource(note, 'zoning')?.asAt, 'as at 20 Nov 2026 (local copy)');
eq('summary rows: a live source says nothing', forSource(note, 'OpenStreetMap')?.asAt, null);
eq('slides: retrieved when live', forSource(note, 'osm')?.retrieved, '6 Dec 2026');
eq('slides: retrieved for a last answer', forSource(note, 'Cadastre')?.retrieved, '30 Nov 2026 (last answer)');
eq('slides: retrieved for nothing', forSource(note, 'aerial')?.retrieved, 'not available');

// out of date: the cadastre kept 60 days ago, past its 45
const old = sheetNote([{ sourceId: 'cadastre', label: 'Cadastre', origin: 'last-answer', asOf: '2026-10-07T02:00:00Z', host: 'portal.spatial.nsw.gov.au', at: '2026-12-06T07:05:00Z' }], NOW);
check('a copy past its limit is out of date', old.anyOutOfDate && old.outOfDate[0]?.maxAgeDays === 45, old.outOfDate);
eq('and the red note says so', old.outOfDateLine, 'OUT-OF-DATE COPY: CADASTRE KEPT 7 OCT 2026, OLDER THAN 45 DAYS');
check('it is still drawn: the title-block line names it', old.line?.includes('CADASTRE KEPT 7 OCT 2026'), old.line);

// labels sharing a phrase run together; a source with its own date says it; other sources are worded as such
const grouped = sheetNote([
  { sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-12-02T01:00:00Z', host: 'mapprod3.environment.nsw.gov.au', at: '2026-12-06T07:05:00Z' },
  { sourceId: 'height', label: 'Height of buildings', origin: 'last-answer', asOf: '2026-12-02T03:00:00Z', host: 'mapprod3.environment.nsw.gov.au', at: '2026-12-06T07:06:00Z' },
  { sourceId: 'aerial', label: 'Aerial', origin: 'area-cache', asOf: '2026-12-02T03:00:00Z', sourceCurrency: '2026-03-12', host: 'maps.six.nsw.gov.au', at: '2026-12-06T07:06:00Z' },
], NOW);
eq('labels that share a phrase run together; a source date is named', grouped.line,
  'LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: ZONING, HEIGHT OF BUILDINGS KEPT 2 DEC 2026 · AERIAL CURRENT 12 MAR, KEPT 2 DEC 2026');
const osm = sheetNote([{ sourceId: 'osm', label: 'OpenStreetMap', origin: 'last-answer', asOf: '2026-12-01T01:00:00Z', reason: 'overpass-api.de HTTP 504, and 5 more did not answer', at: '2026-12-06T07:05:00Z' }], NOW);
check('a source that is not an NSW portal is not called one', osm.line?.startsWith('LOCAL COPIES USED, SOURCES UNAVAILABLE 6 DEC 2026 18:05: OPENSTREETMAP KEPT 1 DEC 2026'), osm.line);
const refused = sheetNote([{ sourceId: 'zoning', label: 'Zoning', origin: 'not-available', asOf: '2026-12-06T07:05:00Z', reason: 'mapprod3.environment.nsw.gov.au HTTP 400', at: '2026-12-06T07:05:00Z' }], NOW);
eq('a refused request is not called a portal down', refused.notAvailable[0]?.line, 'ZONING: NOT AVAILABLE (REQUEST REFUSED 6 DEC 2026)');
const drill = sheetNote([{ sourceId: 'osm', label: 'OpenStreetMap', origin: 'not-available', asOf: '2026-12-06T07:05:00Z', reason: 'UPSTREAM_DOWN', at: '2026-12-06T07:05:00Z' }], NOW);
eq('the operator\'s switch reads as the portal down', drill.notAvailable[0]?.line, 'OPENSTREETMAP: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)');

// a held edition and live sources: nothing to say
const quiet = sheetNote([
  { sourceId: 'canopy', label: 'Tree canopy', origin: 'held-edition', asOf: '2026-01-01T00:00:00Z' },
  { sourceId: 'zoning', label: 'Zoning', origin: 'live', asOf: '2026-12-06T07:00:00Z' },
], NOW);
check('live and held editions: no line, no dagger, no rows', quiet.line === null && quiet.dagger.size === 0 && !quiet.notAvailable.length && !quiet.anyOutOfDate, quiet);
eq('a held edition is credited as one', forSource(quiet, 'canopy')?.retrieved, '1 Jan 2026 (held edition)');

// an older bundle has no ledger: exactly as today
for (const none of [undefined, null, [] as ProvenanceEntry[]]) {
  const n = sheetNote(none, NOW);
  check(`no ledger (${JSON.stringify(none)}) says nothing`, n.line === null && n.outOfDateLine === null && n.dagger.size === 0 && !n.notAvailable.length && !n.outOfDate.length && !n.anyOutOfDate && Object.keys(n.perSource).length === 0);
}

// ---- how old a copy may be -----------------------------------------------------------------
eq('cadastre 45 days', maxAgeDays('cadastre'), 45);
eq('the EPI controls 21 days', ['zoning', 'height', 'fsr', 'heritage'].map(maxAgeDays), [21, 21, 21, 21]);
eq('DA 7, OSM 30, aerial 365, terrain 3650', ['da', 'osm', 'aerial', 'dem'].map(maxAgeDays), [7, 30, 365, 3650]);
eq('an ePlanning layer by its URL: 30', maxAgeDays('mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/Planning_Portal_Hazard/MapServer/229'), 30);
eq('anything else: 90', maxAgeDays('example.org/something'), 90);

// ---- naming a request's source ---------------------------------------------------------------
eq('the zoning layer by its URL', describeSource('https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/2/query'), { sourceId: 'zoning', label: 'Zoning' });
eq('the lots', describeSource('https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8/query').sourceId, 'cadastre');
eq('the properties are their own source', describeSource('https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/12/query'), { sourceId: 'properties', label: 'Property boundaries' });
eq('any other layer after its service', describeSource('https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/Planning_Portal_Hazard/MapServer/229/query'),
  { sourceId: 'mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning/Planning_Portal_Hazard/MapServer/229', label: 'Planning Portal Hazard 229' });
eq('a cache folder\'s source', sourceForFolder('schools'), { sourceId: 'schools', label: 'Schools' });
eq('an unknown folder', sourceForFolder('odd'), { sourceId: 'cache:odd', label: 'odd' });

// ---- the log lines ------------------------------------------------------------------------------
eq('LOCAL for a last answer', localLine('Zoning', 'last-answer', '2026-12-02T01:00:00Z', 'mapprod3.environment.nsw.gov.au HTTP 503'),
  '  LOCAL Zoning: last answer kept 2026-12-02 (mapprod3.environment.nsw.gov.au HTTP 503)');
eq('LOCAL for an area copy', localLine('Aerial', 'area-cache', '2026-12-02T01:00:00Z', 'breaker open since 18:02'), '  LOCAL Aerial: area copy kept 2026-12-02 (breaker open since 18:02)');
eq('WARN out of date', outOfDateWarn('Cadastre', '2026-10-07T02:00:00Z', 45), '  WARN Cadastre: OUT-OF-DATE COPY, kept 2026-10-07, older than 45 days');
eq('WARN not available', notAvailableWarn('Zoning', 'UPSTREAM_DOWN'), '  WARN Zoning: NOT AVAILABLE (UPSTREAM_DOWN)');
eq('a live entry logs nothing', logLines({ sourceId: 'zoning', label: 'Zoning', origin: 'live', asOf: '2026-12-06T07:00:00Z' }), []);
eq('an out-of-date copy logs LOCAL and WARN', logLines({ sourceId: 'cadastre', label: 'Cadastre', origin: 'last-answer', asOf: '2026-10-07T02:00:00Z', reason: 'UPSTREAM_DOWN' }, NOW),
  ['  LOCAL Cadastre: last answer kept 2026-10-07 (UPSTREAM_DOWN)', '  WARN Cadastre: OUT-OF-DATE COPY, kept 2026-10-07, older than 45 days']);
// announce: recorded, and said through the run's own log
const heard: string[] = [];
const announced = await runWithLedger(async () => {
  announce({ sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: new Date(Date.now() - 2 * 86400_000).toISOString(), reason: 'UPSTREAM_DOWN' });
  return current();
}, { log: (m) => heard.push(m) });
check('announce records and says the LOCAL line through the run\'s log', announced.length === 1 && heard.length === 1 && /^ {2}LOCAL Zoning: last answer kept \d{4}-\d\d-\d\d \(UPSTREAM_DOWN\)$/.test(heard[0]), heard);

// A layer asked for in several requests, each answered from a copy (the cadastre four times in the drill), is said
// once a run, not once a request: each line once, every request still recorded. A run inside it (the deck's
// streetscape) does not say again what its run has said; the next run says it afresh.
const OLD_DAY = '2026-10-08T02:00:00Z', SAME_DAY_EARLIER = '2026-10-08T01:00:00Z';
const told: string[] = [];
const cadastreCopy = (asOf: string): ProvenanceEntry => ({ sourceId: 'cadastre', label: 'Cadastre', origin: 'last-answer', asOf, reason: 'UPSTREAM_DOWN', host: 'portal.spatial.nsw.gov.au' });
const heritageMissing: ProvenanceEntry = { sourceId: 'heritage', label: 'Heritage', origin: 'not-available', asOf: '2026-12-06T07:00:00Z', reason: 'UPSTREAM_DOWN' };
let returned: string[][] = [];
const once = await runWithLedger(async () => {
  for (let i = 0; i < 4; i++) returned.push(announce(cadastreCopy(OLD_DAY)));
  announce(cadastreCopy(SAME_DAY_EARLIER));
  announce(heritageMissing); announce(heritageMissing);
  announce({ sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: OLD_DAY, reason: 'UPSTREAM_DOWN' });
  await runWithLedger(async () => { announce(cadastreCopy(OLD_DAY)); });
  return current();
}, { log: (m) => told.push(m) });
eq('each LOCAL and WARN line is said once a run', told, [
  '  LOCAL Cadastre: last answer kept 2026-10-08 (UPSTREAM_DOWN)',
  '  WARN Cadastre: OUT-OF-DATE COPY, kept 2026-10-08, older than 45 days',
  '  WARN Heritage: NOT AVAILABLE (UPSTREAM_DOWN)',
  '  LOCAL Zoning: last answer kept 2026-10-08 (UPSTREAM_DOWN)',
  '  WARN Zoning: OUT-OF-DATE COPY, kept 2026-10-08, older than 21 days',
]);
check('…every request is still recorded: the ledger owns up to the older copy of the same day', once.length === 3 && once.find((e) => e.sourceId === 'cadastre')?.asOf === SAME_DAY_EARLIER, once);
check('…and announce still hands back the lines of each entry it was given', returned.length === 4 && returned.every((r) => r.length === 2), returned);
const toldAgain: string[] = [];
await runWithLedger(async () => { announce(cadastreCopy(OLD_DAY)); }, { log: (m) => toldAgain.push(m) });
check('the next run says them afresh', toldAgain.length === 2 && toldAgain[0] === told[0], toldAgain);

if (failures.length) { console.error(`provenance: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('provenance: the ledger, the sheet notes and the log lines; all checks pass');
