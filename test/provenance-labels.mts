// What the drawings say when a portal was down and a local copy stood in: the title block's line naming the copies,
// the dagger on the legend rows drawn from them, the NOT AVAILABLE row for a layer nothing could supply, the red
// OUT-OF-DATE COPY words in every style, "as at" on the summary's controls, and the decks' sources. A bundle without a
// ledger, or with an all-live one, draws exactly as it always did. No network: fetch is stubbed to fail.
//   npx tsx test/provenance-labels.mts
import assert from 'node:assert/strict';

globalThis.fetch = (async () => { throw new Error('no network in tests'); }) as typeof fetch;

const { renderSheet } = await import('../src/render/sheet.js');
const { renderSiteSheet } = await import('../src/render/siteSheet.js');
const { summaryRows, renderSummarySheet } = await import('../src/render/summarySheet.js');
const { atlasPage, markCopies, spreadFoot, sourcesSentences } = await import('../src/render/slides.js');
const { copiesSentence, rowsRetrieved, pageNote, noteOf, controlsAsAt, DAGGER } = await import('../src/render/provenanceNote.js');
const { withTemplate, templateFor, DECK_THEMES } = await import('../src/render/template.js');
const { lonLatToMercator } = await import('../src/lib/geo.js');
type ProvenanceEntry = import('../src/lib/provenance.js').ProvenanceEntry;
type Bundle = import('../src/pipeline.js').Bundle;
type SiteBundle = import('../src/pipeline.js').SiteBundle;
type Slide = import('../src/render/slides.js').Slide;

let failures = 0;
function check(name: string, fn: () => void) {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failures++; console.error(`FAIL ${name}\n     ${(e as Error).message.split('\n').join('\n     ')}`); }
}

// ---- the ledgers ----------------------------------------------------------------------
// Drawn at 18:05 on 6 Dec 2026 in Sydney (07:05 UTC, daylight time).
const DRAWN = '2026-12-06T07:05:00.000Z';
const live = (sourceId: string, label: string): ProvenanceEntry => ({ sourceId, label, origin: 'live', asOf: DRAWN });
const ALL_LIVE: ProvenanceEntry[] = [live('cadastre', 'Cadastre'), live('zoning', 'Zoning'), live('heritage', 'Heritage')];
const ZONING_KEPT: ProvenanceEntry = {
  sourceId: 'zoning', label: 'Zoning', origin: 'last-answer', asOf: '2026-12-02T01:00:00.000Z',
  reason: 'mapprod3.environment.nsw.gov.au HTTP 503', host: 'mapprod3.environment.nsw.gov.au', at: DRAWN,
};
const ZONING_MISSING: ProvenanceEntry = {
  sourceId: 'zoning', label: 'Zoning', origin: 'not-available', asOf: DRAWN,
  reason: 'UPSTREAM_DOWN', host: 'mapprod3.environment.nsw.gov.au', at: DRAWN,
};
// 67 days old, past the cadastre's 45.
const CADASTRE_OLD: ProvenanceEntry = {
  sourceId: 'cadastre', label: 'Cadastre', origin: 'area-cache', asOf: '2026-09-30T02:00:00.000Z',
  reason: 'portal.spatial.nsw.gov.au HTTP 503', host: 'portal.spatial.nsw.gov.au', at: DRAWN,
};
const ONE_LAST_ANSWER = [live('cadastre', 'Cadastre'), ZONING_KEPT, live('heritage', 'Heritage')];
const ONE_MISSING = [live('cadastre', 'Cadastre'), ZONING_MISSING, live('heritage', 'Heritage')];
const ONE_OUT_OF_DATE = [CADASTRE_OLD, live('zoning', 'Zoning'), live('heritage', 'Heritage')];

// ---- a small context bundle: a site, one zone around it, nothing else -------------------------
const LON = 151.2317, LAT = -33.9499;
const C = lonLatToMercator(LON, LAT);
const square = (d: number) => [[[LON - d, LAT - d], [LON + d, LAT - d], [LON + d, LAT + d], [LON - d, LAT + d], [LON - d, LAT - d]]];
const fc = (features: unknown[] = []) => ({ type: 'FeatureCollection', features }) as Bundle['zoning'];
const polygon = (rings: number[][][], properties: Record<string, unknown> = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: rings } });
const META = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const context: Bundle = {
  address: '1 Test Street, Maroubra NSW 2035',
  geocode: { points: [[C.x, C.y]], center: [C.x, C.y], matchedAddresses: ['1 TEST STREET MAROUBRA'], query: '1 Test Street' },
  extent: { xmin: C.x - 600, ymin: C.y - 500, xmax: C.x + 600, ymax: C.y + 500 },
  view: { cx: C.x, cy: C.y, halfW: 500, halfH: 400, rotationDeg: 0 },
  scale: 2000, mapWidthMm: 710.9, mapHeightMm: 566.6,
  siteLots: fc([polygon(square(0.0002))]),
  allLots: fc([polygon(square(0.0002))]),
  railCorridors: fc(),
  zoning: fc([polygon(square(0.003), { SYM_CODE: 'R3', LAY_CLASS: 'Medium Density Residential' })]),
  hob: fc(), heritage: fc(),
  roads: [], railLines: { train: [], tram: [] }, stations: [], parkPoints: [], parkAreas: [], complexPoints: [], institutionPolys: [],
  bus: { busStops: [], busRouteSegments: [], tramStops: [], tramRouteSegments: [] },
  isochrones: [],
  aerial: { tiles: [], pxWidth: 0, pxHeight: 0 },
  buildings: { source: 'none', buildings: [], fetchedAt: DRAWN },
  generatedAt: DRAWN,
} as unknown as Bundle;
const withLedger = <T,>(b: T, provenance?: ProvenanceEntry[]) => (provenance ? { ...b, provenance } : b) as T;

const drawContext = (style: string, provenance?: ProvenanceEntry[]) =>
  withTemplate(templateFor('context', style), () => renderSheet(withLedger(context, provenance), META));

/** The text of every legend label the sheet drew, in order. */
const labels = (html: string) => [...html.matchAll(/<text x="[\d.]+" y="[\d.]+" font-size="[\d.]+" fill="#222">([^<]*)<\/text>/g)].map((m) => m[1]);
/** The copy note's lines in the title block. */
const noteSpans = (html: string) => [...html.matchAll(/<span style="white-space:nowrap(;color:#e30000)?">([^<]*)<\/span>/g)].map((m) => ({ red: !!m[1], text: m[2] }));
/** A note's lines run back together (they are broken by hand to the column). */
const noteText = (html: string, red: boolean) => noteSpans(html).filter((l) => l.red === red).map((l) => l.text).join(' ');

for (const style of DECK_THEMES) {
  const plain = drawContext(style);
  check(`context sheet (${style}): no ledger and an all-live ledger draw the same sheet, with nothing added`, () => {
    assert.equal(drawContext(style, ALL_LIVE), plain);
    assert.equal(drawContext(style, []), plain);
    assert.ok(!plain.includes(DAGGER), 'no dagger');
    assert.ok(!/LOCAL COPIES|NOT AVAILABLE|OUT-OF-DATE/.test(plain), 'no note');
    assert.ok(plain.includes('<div class="abs" style="top:21.4mm;'), 'the legend heading where it always was');
  });

  check(`context sheet (${style}): a zoning kept from a last answer: the line, the dagger on the zone row`, () => {
    const html = drawContext(style, ONE_LAST_ANSWER);
    assert.equal(noteText(html, false), `${DAGGER} LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: ZONING KEPT 2 DEC 2026`);
    assert.equal(noteText(html, true), '', 'no red line: the copy is four days old');
    // (the zone's label runs onto two lines; the dagger ends the last)
    assert.ok(labels(html).some((l) => /RESIDENTIAL †$/.test(l)), `the zone row carries the dagger: ${JSON.stringify(labels(html))}`);
    assert.ok(labels(html).includes('SITE'), 'the site row, drawn live, has none');
    assert.ok(!html.includes('top:21.4mm;'), 'the legend moved down under the note');
  });

  check(`context sheet (${style}): zoning not available: its legend row says so`, () => {
    const html = drawContext(style, ONE_MISSING);
    const l = labels(html);
    const at = l.indexOf('ZONING: NOT AVAILABLE');
    assert.ok(at >= 0 && l[at + 1] === '(PORTAL DOWN 6 DEC 2026)', `the NOT AVAILABLE row: ${JSON.stringify(l.slice(-6))}`);
    assert.equal(noteSpans(html).length, 0, 'no copy was used, so no title block note');
    assert.ok(!html.includes(DAGGER));
  });

  check(`context sheet (${style}): a cadastre past its age: OUT-OF-DATE COPY in red, the site row daggered`, () => {
    const html = drawContext(style, ONE_OUT_OF_DATE);
    assert.equal(noteText(html, true), 'OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS');
    assert.ok(noteText(html, false).endsWith('CADASTRE KEPT 30 SEP 2026'));
    assert.ok(labels(html).includes(`SITE ${DAGGER}`), 'the site row carries the dagger');
    // red for the OUT-OF-DATE COPY words alone, and no white outline behind them
    assert.ok(!/paint-order|stroke="#fff(fff)?"[^>]*>OUT-OF-DATE/.test(html.slice(html.indexOf('OUT-OF-DATE') - 300, html.indexOf('OUT-OF-DATE'))));
  });
}

// ---- a small site sheet ----------------------------------------------------------------
const ring = square(0.0002)[0] as [number, number][];
const site: SiteBundle = {
  address: '1 Test Street, Maroubra NSW 2035',
  geocode: context.geocode,
  extent: { xmin: C.x - 80, ymin: C.y - 60, xmax: C.x + 80, ymax: C.y + 60 },
  view: { cx: C.x, cy: C.y, halfW: 70, halfH: 55, rotationDeg: 0 },
  scale: 250,
  siteLots: fc([polygon([ring])]),
  siteRing: ring,
  allLots: fc([polygon([ring])]),
  roads: [], railLines: { train: [], tram: [] },
  zoning: fc([polygon(square(0.003), { SYM_CODE: 'R3', LAY_CLASS: 'Medium Density Residential' })]),
  contours: [], neighbours: [],
  furniture: { trees: [], hydrants: [], powerPoles: [], streetLamps: [], onewayRoads: [], buildings: [], utilities: [], driveways: [], parkingLanes: [] },
  busStops: [],
  aerial: { tiles: [], pxWidth: 0, pxHeight: 0 },
  generatedAt: DRAWN,
} as unknown as SiteBundle;
const drawSite = (style: string, provenance?: ProvenanceEntry[]) =>
  withTemplate(templateFor('site', style), () => renderSiteSheet(withLedger(site, provenance), META, style));

for (const style of DECK_THEMES) {
  const plain = drawSite(style);
  check(`site sheet (${style}): no ledger and an all-live ledger draw the same sheet`, () => {
    assert.equal(drawSite(style, ALL_LIVE), plain);
    assert.ok(!plain.includes(DAGGER) && !/LOCAL COPIES|NOT AVAILABLE|OUT-OF-DATE/.test(plain));
  });
  check(`site sheet (${style}): the line, the dagger, the NOT AVAILABLE row and the red words`, () => {
    const kept = drawSite(style, ONE_LAST_ANSWER);
    assert.equal(noteText(kept, false), `${DAGGER} LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: ZONING KEPT 2 DEC 2026`);
    assert.ok(labels(kept).some((l) => l.endsWith(` ${DAGGER}`) && /R3|RESIDENTIAL/.test(l)), 'a zone row carries the dagger');
    const missing = labels(drawSite(style, ONE_MISSING));
    const at = missing.indexOf('ZONING: NOT AVAILABLE');
    assert.ok(at >= 0 && missing[at + 1] === '(PORTAL DOWN 6 DEC 2026)', JSON.stringify(missing.slice(-6)));
    const old = drawSite(style, ONE_OUT_OF_DATE);
    assert.equal(noteText(old, true), 'OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS');
    assert.ok(labels(old).includes(`SITE ${DAGGER}`) && labels(old).includes(`BOUNDARY DIMENSION (M) ${DAGGER}`), JSON.stringify(labels(old)));
    assert.ok(!labels(old).includes(`FALL OF TERRAIN ${DAGGER}`), 'the terrain, live, has none');
  });
}

// ---- the rows drawn from the roads, and a dagger that never takes a line of its own -----------------------
// The lane arrows and the noise bands are drawn from the NSW roads and railways (src/fetch/nswTopo.ts), and the kerb
// line is set out from the lots, the roads, the footpaths and OSM's kerbs (src/lib/kerbs.ts): each row carries the
// dagger when what it draws came from a copy, and only then.
const copyOf = (sourceId: string, label: string): ProvenanceEntry => ({ ...ZONING_KEPT, sourceId, label });
const street = {
  ...site,
  roads: [{ name: 'TEST STREET', hierarchy: 4, lanes: 2, coords: [[LON - 0.001, LAT - 0.00035], [LON + 0.001, LAT - 0.00035]] }],
  kerbs: [{ coords: [[LON - 0.0008, LAT - 0.00028], [LON + 0.0008, LAT - 0.00028]], from: 'typical' }],
  zoning: fc([polygon(square(0.003), { SYM_CODE: 'R2', LAY_CLASS: 'Low Density Residential' })]),
} as unknown as SiteBundle;
const drawStreet = (style: string, provenance?: ProvenanceEntry[]) =>
  withTemplate(templateFor('site', style), () => renderSiteSheet(withLedger(street, provenance), META, style));
// The drill's ledger (86-94 Maroubra Road, 7 Dec 2026): every NSW layer the site sheet reads, from its last answer,
// the portals found down at 12:25 in Sydney.
const AT_1225 = '2026-12-06T01:25:00.000Z';
const DRILL: ProvenanceEntry[] = ([
  ['cadastre', 'Cadastre'], ['properties', 'Property boundaries'], ['contours', 'Contours'], ['roads', 'Roads'], ['railways', 'Railways'],
  ['zoning', 'Zoning'], ['height', 'Height of buildings'], ['heritage', 'Heritage'], ['neighbour-addresses', 'Neighbour addresses'],
  ['parks', 'Parks'], ['fsr', 'Floor space ratio'], ['lot-size', 'Minimum lot size'], ['aerial', 'Aerial'], ['water', 'Water'], ['dem', 'Terrain'],
] as const).map(([sourceId, label]) => ({
  sourceId, label, origin: sourceId === 'aerial' ? 'area-cache' : 'last-answer', asOf: '2026-12-06T00:10:00.000Z',
  reason: 'UPSTREAM_DOWN', host: 'portal.spatial.nsw.gov.au', at: AT_1225,
}));
let kerbRows = 0;
for (const style of DECK_THEMES) {
  check(`site sheet (${style}): the lanes, the noise and the kerb carry the dagger when the roads came from a copy`, () => {
    const l = labels(drawStreet(style, [live('cadastre', 'Cadastre'), copyOf('roads', 'Roads'), live('zoning', 'Zoning')]));
    // 'TRAFFIC DIRECTION AND LANES' runs onto two lines; the dagger ends the second
    assert.ok(l.includes('TRAFFIC DIRECTION AND') && l.includes(`LANES ${DAGGER}`), JSON.stringify(l));
    assert.ok(l.includes(`NOISE SOURCE ${DAGGER}`), JSON.stringify(l));
    const kerb = l.find((x) => x.startsWith('KERB LINE'));
    if (kerb) { kerbRows++; assert.equal(kerb, `KERB LINE (INDICATIVE) ${DAGGER}`); }
  });
  check(`site sheet (${style}): the railways from a copy dagger the noise, not the lanes; the lots from one dagger the kerb`, () => {
    const rail = labels(drawStreet(style, [live('roads', 'Roads'), copyOf('railways', 'Railways')]));
    assert.ok(rail.includes(`NOISE SOURCE ${DAGGER}`) && rail.includes('LANES'), JSON.stringify(rail));
    const lots = labels(drawStreet(style, ONE_OUT_OF_DATE));
    assert.ok(lots.includes('LANES') && lots.includes('NOISE SOURCE'), JSON.stringify(lots));
    const kerb = lots.find((x) => x.startsWith('KERB LINE'));
    if (kerb) assert.equal(kerb, `KERB LINE (INDICATIVE) ${DAGGER}`);
  });
  check(`site sheet (${style}): a copy of the zoning alone daggers none of them`, () => {
    const l = labels(drawStreet(style, ONE_LAST_ANSWER));
    assert.ok(l.includes('LANES') && l.includes('NOISE SOURCE') && !l.some((x) => x.startsWith('KERB LINE') && x.endsWith(DAGGER)), JSON.stringify(l));
  });
  check(`site sheet (${style}): a 26-character label keeps its dagger on its own line, and its row its height`, () => {
    const plain = labels(drawStreet(style));
    const kept = labels(drawStreet(style, DRILL));
    // 'R2 LOW DENSITY RESIDENTIAL' is 26 characters, the legend's wrap: the dagger was wrapped onto a line of its own
    assert.ok(kept.includes(`R2 LOW DENSITY RESIDENTIAL ${DAGGER}`), JSON.stringify(kept));
    assert.ok(!kept.includes(DAGGER), `a lone dagger: ${JSON.stringify(kept)}`);
    assert.equal(kept.length, plain.length, `the daggers added lines: ${JSON.stringify(kept)}`);
  });
}
check('site sheet: the kerb row was drawn in some style, so its dagger was looked at', () => assert.ok(kerbRows > 0));

// ---- the title block's note never parts a date from its time -------------------------------------------------
const MONTHS = 'JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC';
const PARTED = new RegExp(`\\b\\d{1,2}\\n(${MONTHS})\\b|\\b(${MONTHS})\\n\\d{4}\\b|\\b\\d{4}\\n\\d\\d:\\d\\d`);
for (const style of DECK_THEMES) {
  for (const [sheet, html] of [['context', drawContext(style, DRILL)], ['site', drawStreet(style, DRILL)]] as const) {
    check(`${sheet} sheet (${style}): the note keeps "6 DEC 2026 12:25:" on one line`, () => {
      const lines = noteSpans(html).filter((s) => !s.red).map((s) => s.text);
      assert.ok(lines.length > 1, 'the note runs onto several lines');
      assert.ok(!PARTED.test(lines.join('\n')), lines.join('\n'));
      assert.ok(lines.some((t) => t.includes('6 DEC 2026 12:25: ')), lines.join('\n'));
      assert.ok(noteText(html, false).startsWith(`${DAGGER} LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 12:25: CADASTRE, PROPERTY BOUNDARIES`), noteText(html, false));
    });
  }
}

// ---- a NOT AVAILABLE row long enough to run onto four lines ------------------------------------
// 'SCHOOLS, HOSPITALS AND OTHER COMPLEXES: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)' takes four lines at the legend's
// width: the row under it starts below its last line, not across it.
const COMPLEXES_MISSING: ProvenanceEntry = {
  sourceId: 'complexes', label: 'Schools, hospitals and other complexes', origin: 'not-available', asOf: DRAWN,
  reason: 'portal.spatial.nsw.gov.au HTTP 503', host: 'portal.spatial.nsw.gov.au', at: DRAWN,
};
const TWO_MISSING = [live('cadastre', 'Cadastre'), COMPLEXES_MISSING, ZONING_MISSING];
/** The y of the legend row that draws `text` as one of its lines. */
const rowY = (html: string, text: string) => {
  const at = html.indexOf(`>${text}</text>`);
  assert.ok(at >= 0, `no line ${text}`);
  return Number(html.slice(html.lastIndexOf('<g transform="translate(0,', at)).match(/^<g transform="translate\(0,([\d.]+)\)">/)?.[1]);
};
for (const style of DECK_THEMES) {
  for (const [sheet, html] of [['context', drawContext(style, TWO_MISSING)], ['site', drawSite(style, TWO_MISSING)]] as const) {
    check(`${sheet} sheet (${style}): a four-line NOT AVAILABLE row is as tall as its lines`, () => {
      const l = labels(html);
      const at = l.indexOf('SCHOOLS, HOSPITALS AND');
      assert.deepEqual(l.slice(at, at + 4), ['SCHOOLS, HOSPITALS AND', 'OTHER COMPLEXES: NOT', 'AVAILABLE (PORTAL DOWN 6', 'DEC 2026)']);
      const gap = rowY(html, 'ZONING: NOT AVAILABLE') - rowY(html, 'SCHOOLS, HOSPITALS AND');
      // its fourth line's baseline is 3.5 + 3 x 3.2 = 13.1 mm down the row
      assert.ok(gap >= 13.1, `the next row starts ${gap.toFixed(1)} mm down, inside the long row's fourth line`);
    });
  }
}

// ---- the development summary ----------------------------------------------------------
const summary = {
  address: '1 Test Street, Maroubra NSW 2035', lotDescription: 'LOT 1 - DP 1234', siteAreaSqm: 600, areaIsCadastral: true,
  controls: { epiName: 'Randwick Local Environmental Plan 2012', zoneCode: 'R3', zonePurpose: 'Medium Density Residential', maxHeightM: 12, fsr: 0.9, minLotSizeSqm: 400, heritage: [] },
  generatedAt: DRAWN, siteAddress: '1 TEST STREET MAROUBRA',
};
const rowOf = (rows: { label?: string; controls?: string[] }[], label: string) => rows.find((r) => r.label === label)?.controls;
check('summary: no ledger and an all-live ledger give the same rows and sheet', () => {
  assert.deepEqual(summaryRows(withLedger(summary, ALL_LIVE) as never), summaryRows(summary as never));
  assert.equal(renderSummarySheet(withLedger(summary, ALL_LIVE) as never, META), renderSummarySheet(summary as never, META));
});
check('summary: a control from a copy says "as at", one not available says so', () => {
  assert.deepEqual(rowOf(summaryRows(withLedger(summary, ONE_LAST_ANSWER) as never), 'LAND USE'), ['R3 - Medium Density Residential', 'as at 2 Dec 2026 (local copy)']);
  assert.deepEqual(rowOf(summaryRows(withLedger(summary, ONE_MISSING) as never), 'LAND USE'), ['NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)']);
  assert.deepEqual(rowOf(summaryRows(withLedger(summary, ONE_OUT_OF_DATE) as never), 'DP'), ['LOT 1 - DP 1234', 'as at 30 Sep 2026 (local copy)']);
  assert.deepEqual(rowOf(summaryRows(withLedger(summary, ONE_LAST_ANSWER) as never), 'DP'), ['LOT 1 - DP 1234'], 'a live row is untouched');
  const html = renderSummarySheet(withLedger(summary, ONE_OUT_OF_DATE) as never, META);
  assert.equal(noteText(html, true), 'OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS');
  assert.ok(!noteText(html, false).startsWith(DAGGER), 'the summary has no legend rows to key, so no dagger');
});
check('feasibility-shaped rows: only the site\'s and the LEP\'s rows are read from the portals', () => {
  const rows = [{ label: 'SITE INFO', section: true }, { label: 'SITE AREA', controls: ['600 m²'] }, { label: 'PROJECT SUMMARY', section: true },
    { label: 'GROSS FLOOR AREA (sqm)', controls: ['540'] }, { label: 'RANDWICK LEP 2012', section: true }, { head: true },
    { label: 'FLOOR SPACE RATIO (n:1)', controls: ['0.90:1'] }, { label: 'PARKING', section: true }, { label: 'GROSS FLOOR AREA (sqm)', controls: ['x'] }];
  const fsrKept: ProvenanceEntry[] = [{ ...ZONING_KEPT, sourceId: 'fsr', label: 'Floor space ratio' }];
  const out = controlsAsAt(rows, noteOf({ provenance: fsrKept, generatedAt: DRAWN }));
  assert.deepEqual(out.map((r) => r.controls), [undefined, ['600 m²'], undefined, ['540'], undefined, undefined, ['0.90:1', 'as at 2 Dec 2026 (local copy)'], undefined, ['x']]);
  assert.equal(controlsAsAt(rows, noteOf({ generatedAt: DRAWN })), rows, 'no ledger: the same rows back');
});

// ---- the decks ------------------------------------------------------------------------
const NOW = new Date(DRAWN);
const page = (): Slide => ({ id: '05_planning', title: 'Planning', subtitle: 'A · B', textHtml: '', figureHtml: '', full: true,
  sources: 'Sources: zoning, height of building and heritage from NSW ePlanning (EPI primary planning layers). Retrieved 2026-12-06.' });
const census = (): Slide => ({ ...page(), id: '15_people', sources: 'Sources: ABS Census 2021 by SA2. Retrieved 2026-12-06.' });
check('deck: no ledger or an all-live one leaves every page exactly as it was', () => {
  const before = [page(), census()].map(atlasPage);
  assert.deepEqual(markCopies([page(), census()], undefined, NOW).map(atlasPage), before);
  assert.deepEqual(markCopies([page(), census()], ALL_LIVE, NOW).map(atlasPage), before);
  assert.equal(spreadFoot('Sources: x.', '', pageNote('Sources: x.', ALL_LIVE, NOW)), spreadFoot('Sources: x.'));
});
check('deck: a page whose sources read the kept zoning carries the dagger and the note; others do not', () => {
  // (the line's spaces as words: a figure is glued to the word after it, so it never ends a line, Sami 2026-12-15)
  const spaced = (h: string) => h.replace(/\u00a0/g, ' ');
  const [planning, people] = markCopies([page(), census()], ONE_LAST_ANSWER, NOW).map(atlasPage).map(spaced);
  // (the page sets its dates with word joiners, so the check starts after the line's own words)
  assert.ok(planning.includes(`. ${DAGGER} LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: ZONING KEPT 2 DEC 2026</div>`), planning.slice(-500));
  assert.ok(!people.includes(DAGGER), 'the census page read nothing from a copy');
  const missing = spaced(atlasPage(markCopies([page()], ONE_MISSING, NOW)[0]));
  // (run on after a comma, no break and no dagger, the column one paragraph: Z. 2026-12)
  assert.ok(missing.includes(`, ZONING: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026).</div>`), missing.slice(-300));
  const foot = missing.slice(missing.indexOf('class="abs zsrc"'));
  assert.ok(!foot.slice(0, foot.indexOf('</div>')).includes('<br>') && !foot.includes(DAGGER), foot);
});
check('deck: an out-of-date copy is named in red on its page, in every style', () => {
  const lots = (): Slide => ({ ...page(), sources: 'Sources: roads, rail, water and cadastre from NSW Spatial Services. Retrieved 2026-12-06.' });
  for (const style of DECK_THEMES) {
    const html = withTemplate(templateFor('slides', style), () => atlasPage(markCopies([lots()], ONE_OUT_OF_DATE, NOW)[0], 0)).replace(/\u00a0/g, ' ');
    assert.ok(html.includes('<span style="color:#e30000">OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS</span>'), style);
  }
});
check('deck sources table: a copy\'s row says when it was kept, the rest keep the deck\'s day', () => {
  const rows = [
    { dataset: 'Land zoning map (EPI primary planning layers)', used: '05', currency: 'x', retrieved: '2026-12-06', attribution: '' },
    { dataset: 'Land parcel and property theme: lots and frontages', used: '05', currency: 'x', retrieved: '2026-12-06', attribution: '' },
    { dataset: 'ABS Census 2021', used: '15', currency: 'x', retrieved: '2026-12-06', attribution: '' },
  ];
  assert.equal(rowsRetrieved(rows, noteOf({ generatedAt: DRAWN })), rows);
  assert.deepEqual(rowsRetrieved(rows, noteOf({ provenance: ALL_LIVE, generatedAt: DRAWN })).map((r) => r.retrieved), ['2026-12-06', '2026-12-06', '2026-12-06']);
  assert.deepEqual(rowsRetrieved(rows, noteOf({ provenance: [ZONING_KEPT, CADASTRE_OLD], generatedAt: DRAWN })).map((r) => r.retrieved),
    ['2 Dec 2026 (last answer)', '30 Sep 2026 (local copy)', '2026-12-06']);
  assert.deepEqual(rowsRetrieved(rows, noteOf({ provenance: ONE_MISSING, generatedAt: DRAWN })).map((r) => r.retrieved), ['not available', '2026-12-06', '2026-12-06']);
});
check('deck sources page: one sentence names the portals that did not answer and the copies; none when all answered', () => {
  const f = { total: 3, publishers: 2, deckDay: '2026-12-06', groups: [], cached: [], dates: [], warnings: [] } as never;
  const b = { photos: { photos: [] }, generatedAt: DRAWN };
  const plain = sourcesSentences(b as never, f);
  assert.deepEqual(sourcesSentences({ ...b, provenance: ALL_LIVE } as never, f), plain);
  const told = sourcesSentences({ ...b, provenance: [ZONING_KEPT, CADASTRE_OLD, live('heritage', 'Heritage')] } as never, f);
  assert.equal(told.length, plain.length + 1);
  assert.equal(told[1], `mapprod3.environment.nsw.gov.au and portal.spatial.nsw.gov.au did not answer while this deck was drawn, so copies kept earlier stood in, each marked ${DAGGER} where a page reads it: Zoning kept 2 Dec 2026; Cadastre kept 30 Sep 2026 (an OUT-OF-DATE COPY, older than 45 days).`);
  assert.equal(copiesSentence(ONE_MISSING, NOW), 'mapprod3.environment.nsw.gov.au did not answer while this deck was drawn, and Zoning was not available.');
  assert.equal(copiesSentence(ALL_LIVE, NOW), null);
});

if (failures) { console.error(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
