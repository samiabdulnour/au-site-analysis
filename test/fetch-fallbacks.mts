// The fetchers during a portal's maintenance (Phase 0 of the outage work):
// each layer either comes from a copy that is labelled as one, or says it is
// NOT AVAILABLE; nothing stale passes for live, and nothing vanishes without a
// word. The aerial's area copy, the Planning Portal's last answers, the site's
// lots (essential: kept per site, or the job stops naming the portal), the DA
// feed kept per council, the router's failures as WARN lines, the census held
// as an edition, and the summary pipeline writing its ledger into its bundle.
// Nothing is fetched: fetch is a stand-in throughout.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = mkdtempSync(join(tmpdir(), 'fetch-fallbacks-'));
process.env.SITE_CACHE_DIR = DIR;
delete process.env.UPSTREAM_DOWN;

const { current, runWithLedger } = await import('../src/lib/provenance.ts');
const { _testing, admit } = await import('../src/lib/upstreams.ts');
const { fetchAerial } = await import('../src/fetch/imagery.ts');
const { fetchPropertyReport } = await import('../src/fetch/planning.ts');
const { fetchSiteLots } = await import('../src/fetch/nsw.ts');
const { fetchCouncilApplications } = await import('../src/fetch/da.ts');
const { fetchJourneys } = await import('../src/fetch/movement.ts');
const { fetchSeifa } = await import('../src/fetch/abs.ts');
const { orNotAvailable } = await import('../src/fetch/gaps.ts');
const { writeCached } = await import('../src/lib/cache.ts');
const { runSummaryPipeline } = await import('../src/pipeline.ts');
const { lonLatToMercator } = await import('../src/lib/geo.ts');
type Entry = ReturnType<typeof current>[number];

const failures: string[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) failures.push(`${name}${detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

/** `fn` inside a run of its own: its value (or error), the ledger it left and the lines it logged. */
async function inRun<T>(fn: () => Promise<T>): Promise<{ value: T | Error; ledger: Entry[]; lines: string[] }> {
  const lines: string[] = [];
  let ledger: Entry[] = [];
  const value = await runWithLedger(async () => { try { return await fn(); } finally { ledger = current(); } }, { log: (m) => lines.push(m) })
    .then((v) => v, (e: Error) => e);
  return { value, ledger, lines };
}

const real = globalThis.fetch;
let route: (url: URL, init?: RequestInit) => Response | Promise<Response> = () => new Response('', { status: 404 });
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => route(new URL(String(input)), init)) as typeof fetch;

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const MAINTENANCE = () => new Response('<!DOCTYPE html><html><body>Down for maintenance</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
const jpeg = (fill: number) => { const b = new Uint8Array(4000).fill(fill); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const picture = (b: Uint8Array) => new Response(b, { status: 200, headers: { 'content-type': 'image/jpeg' } });

try {
  // ---- the aerial: an area copy per window --------------------------------------------
  {
    _testing.reset();
    const out = mkdtempSync(join(tmpdir(), 'fetch-fallbacks-aerial-'));
    const extent = { xmin: 16_830_000, ymin: -4_010_000, xmax: 16_830_200, ymax: -4_009_850 };
    route = (u) => (/NSW_Imagery\/MapServer\/export/.test(u.pathname) ? picture(jpeg(7)) : new Response('', { status: 404 }));
    const live = await inRun(() => fetchAerial(extent, 1000, out, 'a'));
    check('the aerial answered live is recorded live', !(live.value instanceof Error) && live.ledger.some((e) => e.sourceId === 'aerial' && e.origin === 'live'), live.ledger);

    route = (u) => (/NSW_Imagery/.test(u.pathname) ? MAINTENANCE() : new Response('', { status: 404 }));
    const down = await inRun(() => fetchAerial(extent, 1000, out, 'b'));
    const tile = down.value instanceof Error ? null : readFileSync(join(out, down.value.tiles[0].file));
    check('with the export answering its maintenance page, the window\'s area copy stands in', !!tile && tile[0] === 0xff && tile[4] === 7, down.value instanceof Error ? down.value.message : 'no tile');
    check('…recorded as an area copy', down.ledger.some((e) => e.sourceId === 'aerial' && e.origin === 'area-cache' && /web page/.test(e.reason ?? '')), down.ledger);
    check('…and logged as one', down.lines.some((l) => /^ {2}LOCAL Aerial: area copy kept \d{4}-\d{2}-\d{2} \(maps\.six\.nsw\.gov\.au answered a web page, not a picture\)$/.test(l)), down.lines);

    const outside = await fetchAerial(extent, 1000, out, 'c').then(() => 'drawn', (e: Error) => e.message);
    check('outside a run no copy is served: the failure stands', outside === 'aerial imagery unavailable for this extent', outside);

    _testing.reset();
    const other = { ...extent, xmin: extent.xmin + 1000, xmax: extent.xmax + 1000 };
    const none = await inRun(() => fetchAerial(other, 1000, out, 'd'));
    check('a window never kept has no copy: the failure stands, for the pipeline to record', none.value instanceof Error && !none.ledger.some((e) => e.origin === 'area-cache'), none.ledger);

    // An oversized request is answered with a 500, which the step-down steps from; it must not open the breaker.
    _testing.reset();
    let asked = 0;
    route = (u) => {
      if (!/NSW_Imagery\/MapServer\/export/.test(u.pathname)) return new Response('', { status: 404 });
      asked++;
      const w = Number(u.searchParams.get('size')?.split(',')[0]);
      return w > 600 ? new Response('Error exporting map', { status: 500 }) : picture(jpeg(9));
    };
    const stepped = await fetchAerial(extent, 3000, out, 'e').then((r) => r, (e: Error) => e);
    const gate = await admit('https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?x=1');
    check('three oversized steps and a fourth accepted: the tile is drawn', !(stepped instanceof Error) && stepped.tiles.length === 1 && asked >= 4, stepped instanceof Error ? stepped.message : asked);
    check('…and the imagery\'s breaker is still closed', gate.live === true, gate);

    // Asked to slow down, the export is not asked again at smaller sizes: a 429 is no oversized request.
    _testing.reset();
    asked = 0;
    route = (u) => {
      if (!/NSW_Imagery\/MapServer\/export/.test(u.pathname)) return new Response('', { status: 404 });
      asked++;
      return new Response('Too many requests', { status: 429 });
    };
    const busy = await fetchAerial(extent, 3000, out, 'f').then((r) => r, (e: Error) => e);
    const after = await admit('https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?x=1');
    check('a 429 stops the step-down: one size asked for, its tries only', busy instanceof Error && asked >= 1 && asked <= 3, asked);
    check('…and a 429 never opens the breaker', after.live === true, after);
    rmSync(out, { recursive: true, force: true });
  }

  // ---- the Planning Portal property report: last answers per address and property ----------
  {
    _testing.reset();
    const centre = { x: 16_830_100, y: -4_009_900 };
    const ring = [[centre.x - 20, centre.y - 20], [centre.x + 20, centre.y - 20], [centre.x + 20, centre.y + 20], [centre.x - 20, centre.y + 20], [centre.x - 20, centre.y - 20]];
    const portal = (u: URL) => {
      const p = u.pathname + u.search;
      if (/\/address\?a=/.test(p)) return json([{ address: '94 RILEY STREET DARLINGHURST 2010', propId: 7 }]);
      if (/\/boundary\?id=7/.test(p)) return json([{ geometry: { rings: [ring] } }]);
      if (/layers=epi/.test(p)) return json([{ id: '1', layerName: 'Land Zoning Map', results: [{ Zone: 'R1' }] }]);
      if (/layers=sepp/.test(p)) return json([]);
      return new Response('', { status: 404 });
    };
    route = (u) => (/apps1\.nsw\.gov\.au/.test(u.host) ? portal(u) : new Response('', { status: 404 }));
    const live = await inRun(() => fetchPropertyReport('94 Riley Street Darlinghurst 2010', centre));
    const report = live.value instanceof Error ? null : live.value;
    check('the property report answered live', report?.propId === 7 && report.epi.length === 1 && live.ledger.some((e) => e.sourceId === 'property-report' && e.origin === 'live'), live.ledger);

    // the Portal's bot challenge: an empty 202 to everything
    route = () => new Response('', { status: 202 });
    const challenged = await inRun(() => fetchPropertyReport('94 Riley Street Darlinghurst 2010', centre));
    const again = challenged.value instanceof Error ? null : challenged.value;
    check('an empty 202 is the Portal not answering: the address, boundary and layers kept stand in', again?.propId === 7 && again.epi[0]?.layerName === 'Land Zoning Map', challenged.value);
    check('…recorded as the last answer, and logged', challenged.ledger.some((e) => e.sourceId === 'property-report' && e.origin === 'last-answer' && /api\.apps1\.nsw\.gov\.au answered nothing/.test(e.reason ?? ''))
      && challenged.lines.some((l) => /^ {2}LOCAL Planning Portal property report: last answer kept/.test(l)), challenged.lines);

    _testing.reset();
    const never = await inRun(() => fetchPropertyReport('1 Nowhere Street Darlinghurst 2010', centre));
    check('an address never asked about has no copy: the report is NOT AVAILABLE, said so', never.value === null && never.ledger.some((e) => e.sourceId === 'property-report' && e.origin === 'not-available')
      && never.lines.some((l) => /^ {2}WARN Planning Portal property report: NOT AVAILABLE \(api\.apps1\.nsw\.gov\.au answered nothing\)$/.test(l)), never.lines);
  }

  // ---- the site's lots: essential, kept per site -----------------------------------------
  {
    _testing.reset();
    const at = lonLatToMercator({ lon: 151.2213, lat: -33.8790 });
    const lot = { attributes: { lotidstring: '1//DP100', plannumber: 'DP100' }, geometry: { rings: [[[151.2212, -33.8791], [151.2214, -33.8791], [151.2214, -33.8789], [151.2212, -33.8789], [151.2212, -33.8791]]] } };
    const prop = { attributes: { propid: 5, address: '94 RILEY STREET', dissolveparcelcount: 1, valnetlotcount: 1 }, geometry: lot.geometry };
    route = (u) => {
      if (/NSW_Land_Parcel_Property_Theme\/FeatureServer\/8\/query/.test(u.pathname)) return json({ features: [lot] });
      if (/NSW_Land_Parcel_Property_Theme\/FeatureServer\/12\/query/.test(u.pathname)) return json({ features: [prop] });
      return new Response('', { status: 404 });
    };
    const live = await inRun(() => fetchSiteLots([at]));
    check('the site\'s lots answered live', !(live.value instanceof Error) && live.value.features.length === 1, live.value);

    // the request-level last answers go, so the site's own copy is what stands in
    rmSync(join(DIR, 'last-answer'), { recursive: true, force: true });
    route = () => MAINTENANCE();
    const down = await inRun(() => fetchSiteLots([at]));
    check('with the cadastre down, the lots the site\'s last drawing got stand in', !(down.value instanceof Error) && down.value.features.length === 1, down.value instanceof Error ? down.value.message : down.value);
    check('…recorded as the cadastre\'s last answer and logged', down.ledger.some((e) => e.sourceId === 'cadastre' && e.origin === 'last-answer')
      && down.lines.some((l) => /^ {2}LOCAL Cadastre: last answer kept \d{4}-\d{2}-\d{2} \(portal\.spatial\.nsw\.gov\.au answered a web page, not data\)$/.test(l)), down.lines);

    _testing.reset();
    const elsewhere = lonLatToMercator({ lon: 151.0, lat: -33.9 });
    const none = await inRun(() => fetchSiteLots([elsewhere]));
    check('a site never drawn, with the cadastre down: the job stops, naming the portal', none.value instanceof Error && /site's lots could not be had from the NSW cadastre \(portal\.spatial\.nsw\.gov\.au\)/.test(none.value.message), none.value instanceof Error ? none.value.message : none.value);

    // a partial answer (the property outline down) is drawn, said, and not kept as the site's lots
    _testing.reset();
    const third = lonLatToMercator({ lon: 151.1, lat: -33.95 });
    route = (u) => (/FeatureServer\/8\/query/.test(u.pathname) ? json({ features: [lot] }) : MAINTENANCE());
    const part = await inRun(() => fetchSiteLots([third]));
    route = () => MAINTENANCE();
    rmSync(join(DIR, 'last-answer'), { recursive: true, force: true });
    const after = await inRun(() => fetchSiteLots([third]));
    check('a partial answer is drawn with a WARN…', !(part.value instanceof Error) && part.lines.some((l) => /^ {2}WARN the site's property outline .* failed: /.test(l)), part.lines);
    check('…and not kept as the site\'s lots', after.value instanceof Error, after.value instanceof Error ? after.value.message : 'kept');
  }

  // ---- the DA feed: kept per council ------------------------------------------------------
  {
    _testing.reset();
    let pages = 0;
    const app = (pan: string, lodged: string) => ({ PlanningPortalApplicationNumber: pan, ApplicationType: 'Development Application', ApplicationStatus: 'Determined', LodgementDate: lodged });
    route = (u) => {
      if (!/OnlineDA/.test(u.pathname)) return new Response('', { status: 404 });
      pages++;
      return json({ TotalCount: 2, TotalPages: 1, Application: [app('PAN-1', '2022-03-01'), app('PAN-2', '2025-06-01')] });
    };
    const five = await fetchCouncilApplications('Waverley Council', '2021-12-06', '2026-12-06');
    const three = await fetchCouncilApplications('Waverley Council', '2023-12-06', '2026-12-06');
    check('a shorter window is cut from the council\'s kept feed, not asked again', pages === 1 && five.records.length === 2 && three.records.length === 1 && three.records[0].pan === 'PAN-2' && three.from === '2023-12-06', { pages, three: three.records.length });
    const longer = await fetchCouncilApplications('Waverley Council', '2019-01-01', '2026-12-06');
    check('a longer window than the kept feed is asked for', pages === 2 && longer.from === '2019-01-01', pages);

    route = () => MAINTENANCE();
    writeCached('da', 'randwick-city-council.json', JSON.stringify({ council: 'Randwick City Council', from: '2021-01-01', to: '2026-01-01', total: 1, complete: true, fetchedAt: '2026-01-01T00:00:00.000Z', records: [{ pan: 'PAN-9', type: '', status: '', statusClass: 'determined', lodged: '2024-01-01', developmentTypes: [] }] }));
    const { utimesSync } = await import('node:fs');
    const old = new Date(Date.now() - 3 * 86400_000);
    utimesSync(join(DIR, 'da', 'randwick-city-council.json'), old, old);
    const stood = await inRun(() => fetchCouncilApplications('Randwick City Council', '2022-01-01', '2026-12-06'));
    check('with the API down, the council\'s last feed stands in, labelled', !(stood.value instanceof Error) && stood.value.records.length === 1
      && stood.ledger.some((e) => e.sourceId === 'da' && e.origin === 'last-answer') && stood.lines.some((l) => /^ {2}LOCAL Development applications: last answer kept/.test(l)), stood.lines);
  }

  // ---- the router: a failure is said, never dropped -----------------------------------------
  {
    _testing.reset();
    route = (u) => (/valhalla/.test(u.host) ? new Response('{"error":"No path could be found"}', { status: 400 }) : new Response('', { status: 404 }));
    const noRoute = await inRun(() => fetchJourneys({ lon: 151.2213, lat: -33.879 }));
    check('no route found is no route: no WARN, nothing NOT AVAILABLE', !(noRoute.value instanceof Error) && !noRoute.lines.some((l) => /WARN/.test(l)) && !noRoute.ledger.length, noRoute.lines);

    route = (u) => (/valhalla/.test(u.host) ? MAINTENANCE() : new Response('', { status: 404 }));
    const down = await inRun(() => fetchJourneys({ lon: 151.2213, lat: -33.879 }));
    check('the router not answering is a WARN for each journey', !(down.value instanceof Error) && down.lines.filter((l) => /^ {2}WARN (driving|cycling) time to .* failed: /.test(l)).length >= 2, down.lines);
    check('…and with none answered the journeys are NOT AVAILABLE', down.ledger.some((e) => e.sourceId === 'routes:journeys' && e.origin === 'not-available')
      && down.lines.some((l) => /^ {2}WARN Journeys to the centres: NOT AVAILABLE /.test(l)), down.lines);
  }

  // ---- a held edition, and a soft layer ------------------------------------------------------
  {
    _testing.reset();
    route = (u) => (/data\.api\.abs\.gov\.au/.test(u.host) ? json({ data: { dataSets: [{ observations: {} }], structures: [{ dimensions: { observation: [] } }] } }) : new Response('', { status: 404 }));
    const seifa = await inRun(() => fetchSeifa('117031337', 'SA2'));
    check('SEIFA is credited as the 2021 edition it is, not as live', seifa.ledger.some((e) => e.sourceId === 'seifa' && e.origin === 'held-edition' && e.sourceCurrency === '2021'), seifa.ledger);

    const soft = await inRun(() => orNotAvailable(Promise.reject(new Error('mapprod3.environment.nsw.gov.au HTTP 503')), [] as string[], { sourceId: 'zoning', label: 'Zoning' }));
    check('a soft layer that fails is drawn without, recorded and said NOT AVAILABLE', Array.isArray(soft.value) && soft.ledger[0]?.origin === 'not-available' && soft.ledger[0]?.host === 'mapprod3.environment.nsw.gov.au'
      && soft.lines[0] === '  WARN Zoning: NOT AVAILABLE (mapprod3.environment.nsw.gov.au HTTP 503)', soft.lines);
  }

  // ---- the summary pipeline: its ledger goes into its bundle ---------------------------------------
  {
    _testing.reset();
    const out = mkdtempSync(join(tmpdir(), 'fetch-fallbacks-summary-'));
    const centre = lonLatToMercator({ lon: 151.2213, lat: -33.8790 });
    // the address as the register placed it this morning, so nothing is asked of it
    const typed = '94 RILEY STREET, DARLINGHURST NSW';
    const { createHash } = await import('node:crypto');
    writeCached('geocode', `${typed.slice(0, 60)}-${createHash('sha1').update(typed).digest('hex').slice(0, 12)}.json`,
      JSON.stringify({ points: [centre], center: centre, matchedAddresses: ['94 RILEY STREET DARLINGHURST'], query: typed }));
    const lot = { attributes: { lotidstring: '1//DP100', plannumber: 'DP100' }, geometry: { rings: [[[151.2212, -33.8791], [151.2214, -33.8791], [151.2214, -33.8789], [151.2212, -33.8789], [151.2212, -33.8791]]] } };
    route = (u) => {
      if (/FeatureServer\/8\/query/.test(u.pathname)) return json({ features: [lot] });
      if (/FeatureServer\/12\/query/.test(u.pathname)) return json({ features: [] });
      if (/EPI_Primary_Planning_Layers\/MapServer\/2\/query/.test(u.pathname)) return json({ features: [{ attributes: { SYM_CODE: 'R1', LAY_CLASS: 'General Residential', EPI_NAME: 'Sydney Local Environmental Plan 2012' } }] });
      if (/EPI_Primary_Planning_Layers\/MapServer\/5\/query/.test(u.pathname)) return MAINTENANCE();
      if (/EPI_Primary_Planning_Layers/.test(u.pathname)) return json({ features: [] });
      return new Response('', { status: 404 });
    };
    const lines: string[] = [];
    const sb = await runSummaryPipeline('94 Riley Street, Darlinghurst NSW', { outDir: out, log: (m) => lines.push(m) }).then((b) => b, (e: Error) => e);
    const written = sb instanceof Error ? null : JSON.parse(readFileSync(join(out, 'data', 'summary.json'), 'utf8'));
    const prov: Entry[] = written?.provenance ?? [];
    check('the summary is drawn with a control missing', !(sb instanceof Error) && written?.controls?.zoneCode === 'R1' && written.controls.maxHeightM === undefined, sb instanceof Error ? sb.message : written?.controls);
    check('summary.json carries the run\'s ledger as its provenance', Array.isArray(written?.provenance) && prov.some((e) => e.sourceId === 'address' && e.origin === 'live') && prov.some((e) => e.sourceId === 'cadastre' && e.origin === 'live'), prov);
    // recorded under the height map's own id, the one the summary's BUILDING HEIGHT row and the legends look for
    check('…with the missing control NOT AVAILABLE, and said so', prov.some((e) => e.sourceId === 'height' && e.label === 'Height of buildings' && e.origin === 'not-available')
      && lines.some((l) => /^ {2}WARN Height of buildings: NOT AVAILABLE \(mapprod3\.environment\.nsw\.gov\.au answered a web page, not data\)$/.test(l)), { prov, lines });
    rmSync(out, { recursive: true, force: true });
  }
} finally {
  globalThis.fetch = real;
  rmSync(DIR, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`fetch-fallbacks: ${failures.length} failed\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('fetch-fallbacks: ok');
