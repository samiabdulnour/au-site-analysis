// The outage drill: every NSW portal down at once, as during a maintenance
// weekend, and the drawings still made, each saying what it was drawn from.
//
//   1. A site is drawn live (context, site, summary, feasibility), which keeps
//      each portal's answers as the requests' last answers, the site's lots
//      and the aerial's window.
//   2. The portals go down, each its own way: the spatial portal answers 503,
//      ePlanning a maintenance page with a 200, SIX refuses the connection and
//      the Planning Portal answers 503. The same site is drawn again. Every
//      drawing completes, its layers from the copies kept, each copy said in
//      a LOCAL line and in the bundle's provenance; the heritage map, never
//      kept, is NOT AVAILABLE; the lots' copy is past its 45 days, so the
//      sheets carry the red OUT-OF-DATE COPY words. The deck's pages' sources
//      lines and its sources table find the same copies by the words they
//      name them in (the deck pipeline itself is not run). The breaker opens per
//      service, and once open no request reaches that service: the later
//      drawings ask the portals nothing and take no time.
//   3. A site never drawn before cannot be had: the job fails naming the
//      portal, rather than drawing a site nobody placed.
//   4. The operator's drill switch: with UPSTREAM_DOWN naming the four hosts,
//      no request reaches them even though they would answer, and the copies
//      stand in, said as copies of a portal forced down.
//
// The other sources (Overpass, Valhalla, Overture, Geoscience Australia)
// answer from small fixtures here, and nothing leaves the machine: fetch is a
// stand-in, and so is python3 (the Overture readers). The retries' backoff
// runs at a twenty-fifth of its pace so the drill takes seconds, not minutes;
// the breaker's own clock is the real one, and what is timed after the
// breaker opens involves no backoff at all.
//   npx tsx test/outage-drill.mts

import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const DIR = mkdtempSync(join(tmpdir(), 'outage-drill-'));
const CACHE = join(DIR, 'cache');
process.env.SITE_CACHE_DIR = CACHE;
for (const k of ['UPSTREAM_DOWN', 'OVERPASS_LOCAL', 'OVERPASS_LOCAL_BBOX', 'TFNSW_API_KEY', 'GOOGLE_MAPS_API_KEY', 'GOOGLE_MAPS_SIGNING_SECRET', 'MAPILLARY_TOKEN']) delete process.env[k];
process.env.OVERPASS_COVERAGE_FILE = join(DIR, 'no-overpass-coverage');

// The Overture readers are Python scripts reading S3: a stand-in python3 answers for them, so nothing is fetched.
const BIN = join(DIR, 'bin');
mkdirSync(BIN);
writeFileSync(join(BIN, 'python3'), [
  '#!/bin/sh',
  'case "$*" in',
  '  *"import duckdb"*) exit 0;;',
  '  *overture_buildings*) echo \'{"release":"2026-11-13.0","buildings":[]}\';;',
  '  *overture_footways*) echo \'{"release":"2026-11-13.0","footways":[]}\';;',
  '  *) exit 1;;',
  'esac',
  '',
].join('\n'));
chmodSync(join(BIN, 'python3'), 0o755);
process.env.PATH = `${BIN}:${process.env.PATH}`;

// The backoff between tries, at a twenty-fifth of its pace (1.5 s, 3 s, 6 s, 12 s become 60 to 480 ms).
const PACE = 25;
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) =>
  realSetTimeout(fn, ms !== undefined && ms >= 1000 ? ms / PACE : ms, ...args)) as unknown as typeof setTimeout;

const { current, sheetNote } = await import('../src/lib/provenance.ts');
const { _testing, serviceKey, summary } = await import('../src/lib/upstreams.ts');
const { writeCached } = await import('../src/lib/cache.ts');
const { lonLatToMercator } = await import('../src/lib/geo.ts');
const { queryByExtent } = await import('../src/lib/arcgis.ts');
const { runWithLedger } = await import('../src/lib/provenance.ts');
const { runPipeline, runSitePipeline, runSummaryPipeline, runFeasibilityPipeline } = await import('../src/pipeline.ts');
const { renderSheet, } = await import('../src/render/sheet.ts');
const { renderSiteSheet } = await import('../src/render/siteSheet.ts');
const { renderSummarySheet } = await import('../src/render/summarySheet.ts');
const { feasibilityRows } = await import('../src/render/feasibilitySheet.ts');
const { MAP_W, MAP_H } = await import('../src/render/chrome.ts');
const { pageNote, rowsRetrieved } = await import('../src/render/provenanceNote.ts');
const { portalsStillDown } = await import('../src/render/drawnFrom.ts');
const { encodeRgbaPng } = await import('../src/lib/png.ts');
type Entry = ReturnType<typeof current>[number];

const failures: string[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) failures.push(`${name}${detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 1500)}`}`);
}

// ---- the site and what the portals hold about it ----------------------------------------------------
// Maroubra, outside the City of Sydney's own layers, so only the State's portals are asked.
const LON = 151.2317, LAT = -33.9499;
const C = lonLatToMercator({ lon: LON, lat: LAT });
const square = (cx: number, cy: number, d: number) => [[[cx - d, cy - d], [cx + d, cy - d], [cx + d, cy + d], [cx - d, cy + d], [cx - d, cy - d]]];
const polygon = (rings: number[][][], attributes: Record<string, unknown>) => ({ attributes, geometry: { rings } });
const line = (paths: number[][][], attributes: Record<string, unknown>) => ({ attributes, geometry: { paths } });
const point = (x: number, y: number, attributes: Record<string, unknown>) => ({ attributes, geometry: { x, y } });
const SITE = square(LON, LAT, 0.0002);
const LOTS = [
  polygon(SITE, { lotidstring: '1//DP100', plannumber: 'DP100', objectid: 1 }),
  polygon(square(LON + 0.0004, LAT, 0.0002), { lotidstring: '2//DP100', plannumber: 'DP100', objectid: 2 }),
  polygon(square(LON - 0.0004, LAT, 0.0002), { lotidstring: '3//DP100', plannumber: 'DP100', objectid: 3 }),
];
const WIDE = square(LON, LAT, 0.01);
/** What each NSW layer answers when its portal is up, by the end of its path. */
const LAYERS: [RegExp, unknown[]][] = [
  [/NSW_Land_Parcel_Property_Theme\/FeatureServer\/8\/query$/, LOTS],
  [/NSW_Land_Parcel_Property_Theme\/FeatureServer\/12\/query$/, [polygon(SITE, { propid: 1001, address: '1 TEST STREET MAROUBRA', dissolveparcelcount: 1, valnetlotcount: 1 })]],
  [/EPI_Primary_Planning_Layers\/MapServer\/2\/query$/, [polygon(WIDE, { SYM_CODE: 'R3', LAY_CLASS: 'Medium Density Residential', EPI_NAME: 'Randwick Local Environmental Plan 2012', LGA_NAME: 'RANDWICK' })]],
  [/EPI_Primary_Planning_Layers\/MapServer\/5\/query$/, [polygon(WIDE, { MAX_B_H: 12, UNITS: 'm', LAY_CLASS: 'Maximum Building Height' })]],
  [/EPI_Primary_Planning_Layers\/MapServer\/1\/query$/, [polygon(WIDE, { FSR: 0.9, EPI_NAME: 'Randwick Local Environmental Plan 2012' })]],
  [/EPI_Primary_Planning_Layers\/MapServer\/4\/query$/, [polygon(WIDE, { LOT_SIZE: 400, UNITS: 'm²' })]],
  // the heritage map is marked, so its answers can be found in the store and taken out: a layer never kept
  [/EPI_Primary_Planning_Layers\/MapServer\/0\/query$/, [polygon(square(LON + 0.0012, LAT, 0.0002), { LAY_CLASS: 'Item - General', H_ID: 'I1', H_NAME: 'DRILL HERITAGE ITEM', SIG: 'Local' })]],
  [/NSW_Transport_Theme\/FeatureServer\/5\/query$/, [line([[[LON - 0.003, LAT - 0.00026], [LON + 0.003, LAT - 0.00026]]], { roadnamebase: 'TEST', roadnametype: 'STREET', functionhierarchy: 5, lanecount: 2 })]],
  [/NSW_FOI_Transport_Facilities\/FeatureServer\/1\/query$/, [point(LON + 0.003, LAT + 0.002, { generalname: 'TEST STATION' })]],
  [/NSW_Features_of_Interest_Category\/FeatureServer\/2\/query$/, [point(LON - 0.002, LAT + 0.001, { generalname: 'TEST PARK' })]],
  [/NSW_Features_of_Interest_Category\/FeatureServer\/3\/query$/, [point(LON + 0.002, LAT - 0.0015, { generalname: 'TEST PUBLIC SCHOOL' })]],
  [/NSW_Geocoded_Addressing_Theme\/FeatureServer\/1\/query$/, [point(LON + 0.0004, LAT, { housenumber: '3' }), point(LON - 0.0004, LAT, { housenumber: '5' })]],
  [/NSW_Elevation_and_Depth_Theme\/FeatureServer\/2\/query$/, [line([[[LON - 0.003, LAT + 0.0003], [LON + 0.003, LAT + 0.0003]]], { elevation: 22 }), line([[[LON - 0.003, LAT - 0.0005], [LON + 0.003, LAT - 0.0005]]], { elevation: 20 })]],
];
const JPEG = (() => { const b = new Uint8Array(6000).fill(0x80); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; })();
// a picture with enough in it not to compress below the store's 1000-byte floor
const PNG = encodeRgbaPng(48, 48, Uint8Array.from({ length: 48 * 48 * 4 }, (_, i) => (i * 2654435761) >>> 24));

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

/** A portal answering: its layer's features, an empty answer for any other query, a picture for an export. */
function portalAnswer(u: URL): Response {
  const path = u.pathname;
  if (/\/(export|exportImage)$/.test(path)) {
    const png = /png/i.test(u.searchParams.get('format') ?? '');
    return new Response(png ? PNG : JPEG, { headers: { 'content-type': png ? 'image/png' : 'image/jpeg' } });
  }
  if (/\/getSamples$/.test(path)) return json({ samples: [] });
  if (/\/identify$/.test(path)) return json({ results: [] });
  if (u.searchParams.get('returnCountOnly') === 'true') return json({ count: 0 });
  for (const [re, features] of LAYERS) if (re.test(path)) return json({ features });
  if (/\/query$/.test(path)) return json({ features: [] });
  return new Response('not found', { status: 404 });
}

/** The same portal under maintenance, each of the four its own way. */
function portalDown(u: URL): Response {
  switch (u.host) {
    case 'portal.spatial.nsw.gov.au':
      return new Response('<html><body><h1>503 Service Unavailable</h1></body></html>', { status: 503, headers: { 'content-type': 'text/html' } });
    case 'mapprod3.environment.nsw.gov.au':
      return new Response('<!DOCTYPE html><html><body>This site is undergoing scheduled maintenance.</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    case 'maps.six.nsw.gov.au':
      throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED 203.0.113.7:443'), { code: 'ECONNREFUSED' }) });
    default:
      return new Response('Service Unavailable', { status: 503 });
  }
}

/** The other sources, answering from their fixtures whatever the portals do. */
function elsewhere(u: URL): Response {
  if (/\/api\/interpreter$/.test(u.pathname)) return json({ version: 0.6, elements: [] });
  if (u.host === 'valhalla1.openstreetmap.de' && u.pathname === '/isochrone') {
    return json({ type: 'FeatureCollection', features: [10, 5].map((m) => ({ type: 'Feature', properties: { contour: m }, geometry: { type: 'Polygon', coordinates: square(LON, LAT, m * 0.0008) } })) });
  }
  if (u.host === 'services.ga.gov.au' && /\/query$/.test(u.pathname)) return json({ features: [] });
  return new Response('not found', { status: 404 });
}

const NSW = new Set(['portal.spatial.nsw.gov.au', 'mapprod3.environment.nsw.gov.au', 'maps.six.nsw.gov.au', 'api.apps1.nsw.gov.au']);
let portals: 'up' | 'down' = 'up';
/** Every request that reached an NSW portal: when, and which service. */
const asked: { at: number; service: string }[] = [];
const elsewhereAsked = new Set<string>();
const real = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request) => {
  const u = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
  if (!NSW.has(u.host)) { elsewhereAsked.add(u.host); return elsewhere(u); }
  asked.push({ at: Date.now(), service: serviceKey(u.href) });
  return portals === 'down' ? portalDown(u) : portalAnswer(u);
}) as typeof fetch;

// ---- drawing a site --------------------------------------------------------------------------------
const ADDRESS = '1 TEST STREET, MAROUBRA NSW 2035';
const META = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const geocodeKey = (typed: string) => `${typed.slice(0, 60)}-${createHash('sha1').update(typed).digest('hex').slice(0, 12)}.json`;
/** The address as the register placed it once: a repeat address, its placement kept. */
function placed(typed: string, lon: number, lat: number) {
  const c = lonLatToMercator({ lon, lat });
  writeCached('geocode', geocodeKey(typed), JSON.stringify({ points: [c], center: c, matchedAddresses: [typed.replace(/,.*$/, '')], query: typed }));
}

interface Drawn { lines: string[]; ms: number; error?: string; html?: string; provenance?: Entry[]; rows?: unknown[] }
type Sheet = 'context' | 'site' | 'summary' | 'feasibility';

/** Runs one sheet's pipeline as a job would and composes the sheet from its bundle. */
async function draw(sheet: Sheet, address = ADDRESS): Promise<Drawn> {
  const outDir = mkdtempSync(join(DIR, `${sheet}-`));
  const lines: string[] = [];
  const log = (m: string) => lines.push(m);
  const t0 = performance.now();
  try {
    if (sheet === 'context') {
      const b = await runPipeline(address, { scale: 2000, mapWidthMm: MAP_W, mapHeightMm: MAP_H, outDir, log });
      const written = JSON.parse(readFileSync(join(outDir, 'data', 'bundle.json'), 'utf8'));
      return { lines, ms: performance.now() - t0, html: renderSheet(b, META), provenance: written.provenance };
    }
    if (sheet === 'site') {
      const b = await runSitePipeline(address, { mapWidthMm: MAP_W, mapHeightMm: MAP_H, outDir, log });
      const written = JSON.parse(readFileSync(join(outDir, 'data', 'site_bundle.json'), 'utf8'));
      return { lines, ms: performance.now() - t0, html: renderSiteSheet(b, META), provenance: written.provenance };
    }
    if (sheet === 'summary') {
      const b = await runSummaryPipeline(address, { outDir, log });
      const written = JSON.parse(readFileSync(join(outDir, 'data', 'summary.json'), 'utf8'));
      return { lines, ms: performance.now() - t0, html: renderSummarySheet(b, META), provenance: written.provenance };
    }
    const b = await runFeasibilityPipeline(address, { outDir, log });
    const written = JSON.parse(readFileSync(join(outDir, 'data', 'feasibility.json'), 'utf8'));
    return { lines, ms: performance.now() - t0, rows: feasibilityRows(b), provenance: written.provenance };
  } catch (e) {
    return { lines, ms: performance.now() - t0, error: (e as Error).message };
  }
}

const SHEETS: Sheet[] = ['context', 'site', 'summary', 'feasibility'];
const entry = (d: Drawn, id: string) => d.provenance?.find((e) => e.sourceId === id);
const local = (d: Drawn) => d.lines.filter((l) => /^ {2}LOCAL /.test(l));
const warnNa = (d: Drawn) => d.lines.filter((l) => /^ {2}WARN .*: NOT AVAILABLE \(/.test(l));
/** Every file under a cache folder, with its mtime set `days` back: kept that long ago. */
function age(folder: string, days: number) {
  const when = new Date(Date.now() - days * 86_400_000);
  const walk = (d: string) => {
    let names: string[] = [];
    try { names = readdirSync(d); } catch { return; }
    for (const n of names) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p); else utimesSync(p, when, when);
    }
  };
  walk(join(CACHE, folder));
}
/** Each answer in the last-answer store that holds `marker`, handed to `fn`; how many there were. */
function answersHolding(marker: string, fn: (file: string) => void): number {
  let n = 0;
  const walk = (d: string) => {
    let names: string[] = [];
    try { names = readdirSync(d); } catch { return; }
    for (const name of names) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (readFileSync(p, 'utf8').includes(marker)) { fn(p); n++; }
    }
  };
  walk(join(CACHE, 'last-answer'));
  return n;
}
/** A sheet's words, its text elements run together as they read: a title-block line wrapped over three is one line again. */
const words = (html = '') => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');

const T0 = Date.now();
try {
  // ---- 1. the site drawn live, which keeps the answers ------------------------------------------
  console.log('drawn live:');
  placed(ADDRESS, LON, LAT);
  const live: Record<string, Drawn> = {};
  for (const s of SHEETS) live[s] = await draw(s);
  for (const s of SHEETS) {
    const d = live[s];
    check(`${s}: drawn`, !d.error, d.error ?? d.lines.slice(-8));
    check(`${s}: its bundle's provenance is all live, and nothing is said of copies`,
      !!d.provenance?.length && d.provenance.every((e) => e.origin === 'live' || e.origin === 'held-edition') && !local(d).length, d.provenance?.filter((e) => e.origin !== 'live'));
  }
  check('the context sheet drawn live carries no copy note', !!live.context.html && !/LOCAL COPIES USED|NOT AVAILABLE|OUT-OF-DATE COPY/.test(live.context.html));

  // What the store kept, aged: the answers three days, the aerial's window a week, the lots 60 days
  // (past the cadastre's 45, so the sheets must say OUT-OF-DATE COPY in red), and the address's
  // placement ten days (past its week, so the register is asked again, and fails).
  age('last-answer', 3);
  age('imagery', 7);
  age('site-lots', 60);
  age('geocode', 10);
  const sixtyDays = new Date(Date.now() - 60 * 86_400_000);
  const lotAnswers = answersHolding('1//DP100', (f) => utimesSync(f, sixtyDays, sixtyDays));
  check('the lots\' answers are aged 60 days', lotAnswers > 0, lotAnswers);
  const forgotten = answersHolding('DRILL HERITAGE ITEM', (f) => unlinkSync(f));
  check('the heritage map\'s answers are taken out of the store (a layer no drawing kept)', forgotten > 0, forgotten);

  // ---- 2. every NSW portal down at once ----------------------------------------------------------
  console.log('every NSW portal down:');
  portals = 'down';
  _testing.reset();
  asked.length = 0;
  const down: Record<string, Drawn> = {};
  const t0 = Date.now();
  for (const s of SHEETS) down[s] = await draw(s);
  const outageMs = Date.now() - t0;
  console.log(`  (the four drawings took ${(outageMs / 1000).toFixed(1)} s: ${SHEETS.map((s) => `${s} ${(down[s].ms / 1000).toFixed(1)} s`).join(', ')})`);

  for (const s of SHEETS) {
    const d = down[s];
    check(`${s}: drawn while every portal is down`, !d.error, d.error ?? d.lines.slice(-12));
    check(`${s}: its provenance names the copies: the address and the lots as last answers`,
      entry(d, 'address')?.origin === 'last-answer' && entry(d, 'cadastre')?.origin === 'last-answer', d.provenance);
    check(`${s}: the copies are said in LOCAL lines, the address's and the lots' among them`,
      local(d).some((l) => /^ {2}LOCAL Address points: last answer kept \d{4}-\d\d-\d\d \(/.test(l))
      && local(d).some((l) => /^ {2}LOCAL Cadastre: last answer kept \d{4}-\d\d-\d\d \(/.test(l)), local(d));
    check(`${s}: the lots' copy, 60 days old, is said OUT OF DATE`,
      d.lines.some((l) => /^ {2}WARN Cadastre: OUT-OF-DATE COPY, kept \d{4}-\d\d-\d\d, older than 45 days$/.test(l)), d.lines.filter((l) => /WARN/.test(l)));
    check(`${s}: nothing is recorded live from a portal that was down`,
      !d.provenance?.some((e) => e.origin === 'live' && NSW.has(e.host ?? '')), d.provenance?.filter((e) => e.origin === 'live'));
  }
  check('the zoning stands in from its last answer, said in a LOCAL line naming the maintenance page',
    entry(down.context, 'zoning')?.origin === 'last-answer'
    && local(down.context).some((l) => /^ {2}LOCAL Zoning: last answer kept .* \(mapprod3\.environment\.nsw\.gov\.au (answered a web page, not data|breaker open since \d\d:\d\d)\)$/.test(l)), local(down.context));
  check('the train stations, roads and lot boundaries stand in from theirs, under the names the legend looks for',
    ['stations', 'roads', 'railways', 'complexes', 'parks'].every((id) => entry(down.context, id)?.origin === 'last-answer'), down.context.provenance);
  check('the aerial stands in from its area copy',
    entry(down.context, 'aerial')?.origin === 'area-cache' && local(down.context).some((l) => /^ {2}LOCAL Aerial: area copy kept /.test(l)), local(down.context));
  check('the heritage map, never kept, is NOT AVAILABLE and said so',
    entry(down.context, 'heritage')?.origin === 'not-available' && warnNa(down.context).some((l) => /^ {2}WARN Heritage: NOT AVAILABLE \(/.test(l)), warnNa(down.context));
  check('the site sheet\'s levels and neighbours stand in under their own names',
    entry(down.site, 'contours')?.origin === 'last-answer' && entry(down.site, 'neighbour-addresses')?.origin === 'last-answer' && entry(down.site, 'dem') !== undefined, down.site.provenance);
  check('the summary\'s controls stand in under the ids their rows look for',
    ['zoning', 'height', 'fsr', 'lot-size'].every((id) => entry(down.summary, id)?.origin === 'last-answer') && entry(down.summary, 'heritage')?.origin === 'not-available', down.summary.provenance);

  // What the sheets say.
  const ctx = words(down.context.html);
  check('the context sheet\'s title block names the copies: LOCAL COPIES USED, NSW PORTALS UNAVAILABLE',
    /† LOCAL COPIES USED, NSW PORTALS UNAVAILABLE \d{1,2} [A-Z]{3} \d{4} \d\d:\d\d: /.test(ctx) && /CADASTRE[A-Z ,]* KEPT \d/.test(ctx) && /ZONING[A-Z ,]* KEPT \d/.test(ctx), ctx.match(/† LOCAL COPIES USED.{0,400}/));
  check('…and in red, the OUT-OF-DATE COPY words for the lots',
    /OUT-OF-DATE COPY: CADASTRE KEPT \d{1,2} [A-Z]{3} \d{4}, OLDER THAN 45 DAYS/.test(ctx) && /color:#e30000">OUT-OF-DATE COPY/i.test(down.context.html ?? ''), ctx.match(/OUT-OF-DATE COPY.{0,120}/));
  check('…the legend rows drawn from copies carry the dagger: the site, the zone, the train station and the key',
    / SITE † /.test(ctx) && / MEDIUM DENSITY RESIDENTIAL † /.test(ctx) && / TRAIN STATION † /.test(ctx) && / KEY † /.test(ctx), ctx.match(/[A-Z][A-Z ()]+ †/g));
  check('…the bus stops and the walking catchments, from live sources, carry none',
    / BUS STOPS /.test(ctx) && !/BUS STOPS †/.test(ctx) && !/ISOCHRONE - †/.test(ctx), ctx.match(/[A-Z][A-Z ()-]+ †/g));
  check('…and the heritage map has its NOT AVAILABLE row', /HERITAGE: NOT AVAILABLE \(PORTAL DOWN \d{1,2} [A-Z]{3} \d{4}\)/.test(ctx), ctx.match(/[A-Z ]+: NOT AVAILABLE.{0,40}/g));
  const site = words(down.site.html);
  check('the site sheet says the same: the note, the red words, the daggers, the NOT AVAILABLE row',
    /† LOCAL COPIES USED, NSW PORTALS UNAVAILABLE/.test(site) && /OUT-OF-DATE COPY: CADASTRE KEPT/.test(site) && / SITE † /.test(site)
    && /CONTOURS AT 2 M AHD †/i.test(site) && /NEIGHBOUR: STREET NUMBER †/.test(site) && /HERITAGE: NOT AVAILABLE \(PORTAL DOWN/.test(site),
    { note: site.match(/† LOCAL COPIES USED.{0,300}/), daggers: site.match(/[A-Z][A-Z0-9 ():.-]+ †/gi), na: site.match(/[A-Z ]+: NOT AVAILABLE.{0,40}/g) });
  const sum = words(down.summary.html);
  check('the summary\'s controls read "as at … (local copy)", its heritage NOT AVAILABLE, its title block the note',
    /as at \d{1,2} [A-Z][a-z]{2} \d{4} \(local copy\)/.test(sum) && /HERITAGE NOT AVAILABLE \(PORTAL DOWN/.test(sum) && /LOCAL COPIES USED, NSW PORTALS UNAVAILABLE/.test(sum),
    sum.match(/as at [^)]*\)|HERITAGE.{0,60}|LOCAL COPIES USED.{0,80}/g));
  const rows = JSON.stringify(down.feasibility.rows ?? []);
  check('the feasibility\'s control rows read "as at … (local copy)", its heritage NOT AVAILABLE',
    /as at \d{1,2} [A-Z][a-z]{2} \d{4} \(local copy\)/.test(rows) && /NOT AVAILABLE \(PORTAL DOWN/.test(rows), rows.slice(0, 800));
  {
    // The deck reads the same layers under the same ids, and names them on its pages in words: its pages' sources
    // lines (as src/render/slides.ts writes them) and its sources table's rows must find the copies the fetchers
    // recorded. The deck pipeline itself is not run here; the context and site sheets' ledgers stand in for its own.
    const ledger = [...(down.context.provenance ?? []), ...(down.site.provenance ?? [])];
    const now = new Date();
    const planning = pageNote('Sources: zoning, height of building and heritage from NSW ePlanning (EPI primary planning layers); the State Heritage Register from Heritage NSW; roads, rail, water and cadastre from NSW Spatial Services. Mapped controls, not a planning certificate.', ledger, now);
    const location = pageNote('Sources: NSW Spatial Services administrative boundaries, water, transport and transport-facility themes, generalised for the scale.', ledger, now);
    const terrain = pageNote('Sources: NSW 5 m elevation model (stereo imagery, DFSI 2019) via SIX Maps; contours from NSW Spatial Services; roads, rail, water and cadastre from NSW Spatial Services.', ledger, now);
    const census = pageNote('Sources: ABS Census 2021 (G01, G02, G36, G37, G62) for the SA2 and Greater Sydney; ABS estimated resident population at 30 June. Census night, 10 August 2021, fell in the COVID-19 lockdowns.', ledger, now);
    check('a deck page naming ePlanning and the cadastre carries the note: its copies, the heritage NOT AVAILABLE, the red words',
      !!planning && /^† LOCAL COPIES USED, NSW PORTALS UNAVAILABLE/.test(planning.line ?? '') && /ZONING[A-Z ,]* KEPT/.test(planning.line ?? '') && /ROADS[A-Z ,]* KEPT/.test(planning.line ?? '')
      && /HERITAGE: NOT AVAILABLE \(PORTAL DOWN/.test(planning.line ?? '') && /^OUT-OF-DATE COPY: CADASTRE KEPT/.test(planning.red ?? ''), planning);
    check('…the location page, naming the Spatial Services themes, names their copies and not the zoning',
      !!location && /ROADS[A-Z ,]* KEPT/.test(location.line ?? '') && /TRAIN STATIONS[A-Z ,]* KEPT/.test(location.line ?? '') && !/ZONING/.test(location.line ?? ''), location);
    check('…the terrain page names the contours\' copy', !!terrain && /CONTOURS[A-Z ,]* KEPT/.test(terrain.line ?? ''), terrain);
    check('…and a page naming only the census, drawn live, carries nothing', census === undefined, census);
    const table = rowsRetrieved([
      { dataset: 'Land zoning map (EPI Primary Planning Layers)', retrieved: 'today' },
      { dataset: 'Heritage map (items and conservation areas)', retrieved: 'today' },
      { dataset: 'Land parcel and property theme: lots, plan lot areas, easement geometry', retrieved: 'today' },
      { dataset: 'Transport theme: roads by function, railways, stations', retrieved: 'today' },
      { dataset: 'Contours', retrieved: 'today' },
      { dataset: 'NSW Imagery (aerial) and the imagery-dates layer (SIX Maps)', retrieved: 'today' },
      { dataset: 'Valhalla walking isochrones on the OpenStreetMap network', retrieved: 'today' },
    ], sheetNote(ledger, now)).map((r) => r.retrieved);
    check('the deck\'s sources table dates each copy by when it was kept, and leaves the live rows alone',
      /\(last answer\)$/.test(table[0]) && /^not available$/i.test(table[1]) && /\(last answer\)$/.test(table[2]) && /\(last answer\)$/.test(table[3])
      && /\(last answer\)$/.test(table[4]) && /\(local copy\)$/.test(table[5]) && table[6] === 'today', table);
  }

  // The breaker: per service, and once open nothing reaches that service.
  const open = summary().open;
  check('the breaker opened per service, never for a whole host',
    open.length >= 3 && open.every((o) => /\/(Map|Feature|Image)Server$|\/[^/]+$/.test(o.service) && o.service.includes('/')), open.map((o) => o.service));
  const after = open.flatMap((o) => asked.filter((a) => a.service === o.service && a.at > Date.parse(o.since)).map((a) => a.service));
  check('once a service\'s breaker opened, no request reached it', after.length === 0, after);
  check('the summary, drawn after the breakers opened, asked the portals nothing more than the services still closed',
    down.summary.ms < 3000, `${Math.round(down.summary.ms)} ms`);
  check('the whole outage drawing finished within its bound (60 s at this pace; about 25 minutes of waiting without the breaker)', outageMs < 60_000, `${outageMs} ms`);
  {
    // a query to a service whose breaker is open fails at once, to its copy or to nothing
    const zoningService = open.find((o) => /EPI_Primary_Planning_Layers/.test(o.service));
    const t = performance.now();
    const r = await runWithLedger(() => queryByExtent('https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/2', { xmin: 0, ymin: 0, xmax: 1, ymax: 1 })
      .then(() => 'answered', (e: Error) => e.message));
    const ms = performance.now() - t;
    check('a query to a service whose breaker is open fails in under 100 ms, without asking it', !!zoningService && ms < 100 && /not asked: breaker open/.test(r), { ms, r });
  }

  // ---- 3. a site never drawn before ----------------------------------------------------------------
  console.log('a site never drawn before, during the outage:');
  const fresh = await draw('summary', '9 NOWHERE AVENUE, MAROUBRA NSW 2035');
  check('the job fails, naming the address register', !!fresh.error && /The NSW address register did not answer/.test(fresh.error), fresh.error);
  placed('7 OTHER STREET, MAROUBRA NSW 2035', LON + 0.004, LAT + 0.004);
  const unplotted = await draw('summary', '7 OTHER STREET, MAROUBRA NSW 2035');
  check('placed but its lots never kept: the job fails naming the NSW cadastre',
    !!unplotted.error && /^The site's lots could not be had from the NSW cadastre \(portal\.spatial\.nsw\.gov\.au\)/.test(unplotted.error), unplotted.error);

  // ---- 4. the operator's drill switch ---------------------------------------------------------------
  console.log('UPSTREAM_DOWN naming the four portals, which are up:');
  portals = 'up';
  _testing.reset();
  asked.length = 0;
  process.env.UPSTREAM_DOWN = [...NSW].join(',');
  const drill: Record<string, Drawn> = {};
  for (const s of ['site', 'summary'] as Sheet[]) drill[s] = await draw(s);
  check('no request reaches a portal it names', asked.length === 0, asked.slice(0, 5));
  for (const s of ['site', 'summary'] as Sheet[]) {
    const d = drill[s];
    check(`${s}: drawn from the copies at once`, !d.error && d.ms < 5000, d.error ?? `${Math.round(d.ms)} ms`);
    check(`${s}: each copy said as a portal forced down`, local(d).length > 0 && local(d).every((l) => /\(UPSTREAM_DOWN\)$/.test(l))
      && !!d.provenance?.some((e) => e.origin === 'last-answer' && e.reason === 'UPSTREAM_DOWN'), local(d));
  }
  check('the summary\'s missing heritage says PORTAL DOWN', /HERITAGE NOT AVAILABLE \(PORTAL DOWN/.test(words(drill.summary.html)), words(drill.summary.html).match(/HERITAGE.{0,60}/));
  check('…and its entry names the portal, so the job page knows the portal is still down',
    entry(drill.summary, 'heritage')?.host === 'mapprod3.environment.nsw.gov.au'
      && portalsStillDown((drill.summary.provenance ?? []).filter((e) => e.origin !== 'live' && e.origin !== 'held-edition'), { open: [], forced: [...NSW] }),
    drill.summary.provenance?.filter((e) => e.origin !== 'live'));
  check('the breakers stay closed: a forced portal is not counted against its service', summary().open.length === 0, summary().open);
  delete process.env.UPSTREAM_DOWN;

  const strays = [...elsewhereAsked].filter((h) => !['overpass-api.de', 'valhalla1.openstreetmap.de', 'services.ga.gov.au'].includes(h) && !/overpass/.test(h));
  check('nothing else was asked for than the fixtures answer', strays.length === 0, strays);
} finally {
  globalThis.fetch = real;
  globalThis.setTimeout = realSetTimeout;
  rmSync(DIR, { recursive: true, force: true });
}

console.log(`(the drill took ${((Date.now() - T0) / 1000).toFixed(1)} s)`);
if (failures.length) {
  console.error(`outage-drill: ${failures.length} failed\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('outage-drill: ok');
