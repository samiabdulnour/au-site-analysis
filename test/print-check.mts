/* A print that came out short is caught, printed again, and never handed over.
 *
 * Chromium printed about one context sheet in a dozen, with four or eight
 * printing at once, before its HTML had finished parsing: the map as far as
 * its zoning, the title block blank, a valid PDF a third smaller than the
 * whole one. The pages now wait for their load (src/render/pdf.ts, open), and
 * the PDF is read back after it is printed (src/render/printCheck.ts) for the
 * title block and the pictures the page drew.
 *
 * A small sheet is composed in the shared title block (src/render/chrome.ts)
 * over a map of its own: an aerial, zoning, a bus route, street names, all
 * made up here, nothing fetched. Then:
 *
 *   - printed by htmlToPdf it is whole, and its text holds the title block;
 *   - its HTML cut off after the zoning, as the half-parsed print came out,
 *     fails the check for the address and the drawing title, and (where
 *     poppler's pdftoppm is installed) its title column is all but blank;
 *   - printed without its aerial, it fails for the picture;
 *   - a page read before it finished loading fails whatever its PDF holds;
 *   - printWhole prints a second time after one short print, and after two
 *     throws, with the PDF moved aside;
 *   - htmlToPdf on a page whose title block never reaches the print throws,
 *     and leaves nothing under the PDF's name;
 *   - a deck of three atlas pages (src/render/slides.ts) prints whole, each
 *     page ending with its marked number and title; cut off partway through
 *     page two it is caught for its last page and for page two's mark, which
 *     no other page's can stand in for; and printSlides fails a deck that
 *     prints short twice, with no PNGs left behind;
 *   - a feasibility deck of a made-up site with houses hard against its
 *     boundaries and lots round it that redevelop, laid out in the browser in
 *     each deck style and fitted as it is before it prints, keeps its text
 *     columns on their pages: every compliance sheet's ends above its key,
 *     the first's with what each criterion asks written under its row. A
 *     column with more in it than its page holds (as the criteria's own
 *     table once was under a compliance sheet's three: 2–4 Culworth Avenue,
 *     Killara, printed it through the key) is caught on its key, and the
 *     print says so. A long key (Canary's at 30 The Corso, Manly: sixteen
 *     rows, some of seven lines) under a column its tables cannot keep off
 *     it closes up with the column's gaps, to 85% at most, until the column
 *     stands clear, and no other page is touched. A column the key at 85%
 *     still leaves less than 1.5 mm over it is named too, and the print
 *     says how far it stands over the key; and a key the settle lifts closes
 *     up for the column it would print nearer to than 1.5 mm. A page that
 *     keeps the room of a taller key it does not show (FLAMINGO_UNITE's,
 *     the key it has unset) fits its column as under that key, and the
 *     room prints nothing.
 *
 * Needs Chromium: CHROMIUM_PATH, or the Playwright browsers.
 *
 *   CHROMIUM_NO_SANDBOX=1 npx tsx test/print-check.mts
 */

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sheetHtml, MAP_W, MAP_H } from '../src/render/chrome.js';
import { encodeRgbaPng } from '../src/lib/png.js';
import { htmlToPdf, printSheetOnce, printSlides, launch, fitSlides, FLOW_OVERRUNS, overrunSays, type FlowOverrun } from '../src/render/pdf.js';
import { renderFeasibilityDeck, ytable, type FeasibilityBundle } from '../src/render/feasibilitySheet.js';
import { DECK_THEMES } from '../src/render/template.js';
import { lonLatToMercator, mercatorToLonLat, mercatorScaleFactor } from '../src/lib/geo.js';
import { atlasPage, deckCss, zFlow, zBlock, SLIDE_W, SLIDE_H, type Slide } from '../src/render/slides.js';
import {
  EXPECTATION, checkPrint, readPdf, missingFromPdf, letters, printWhole, titleColumnInk,
  incompletePath, IncompletePrintError, type PrintExpectation,
} from '../src/render/printCheck.js';
import { SHEET_H } from '../src/render/sheet.js';

const failures: string[] = [];
// (an office's unit library, where one stands in the working directory, plans the typical floors with its own types:
// these checks are of the deck without one, whatever stands there)
process.env.UNIT_LIBRARY = '0';
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

const dir = mkdtempSync(join(tmpdir(), 'print-check-'));
mkdirSync(join(dir, 'data'));

// ---- a sheet of our own --------------------------------------------------------

// An aerial of noise, so it is a picture of some size and not a flat colour.
{
  const w = 480, h = 360, px = new Uint8Array(w * h * 4);
  let seed = 7;
  for (let i = 0; i < px.length; i += 4) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    px[i] = 90 + (seed & 63); px[i + 1] = 100 + ((seed >> 8) & 63); px[i + 2] = 80 + ((seed >> 16) & 63); px[i + 3] = 255;
  }
  writeFileSync(join(dir, 'data', 'aerial.png'), encodeRgbaPng(w, h, px));
}

const ADDRESS = '26, 28, 30 CAMPSIE STREET CAMPSIE';
const AFTER_ZONING = '<!-- above the zoning -->';
const layers = [
  `<image href="data/aerial.png" x="0" y="0" width="${MAP_W}" height="${MAP_H}" preserveAspectRatio="none"/>`,
  ...Array.from({ length: 24 }, (_, k) =>
    `<rect x="${30 + (k % 6) * 110}" y="${30 + Math.floor(k / 6) * 130}" width="95" height="115" fill="${['#f4c7b8', '#d98c74', '#a8d5c8', '#f2dfb0'][k % 4]}" fill-opacity="0.8"/>`),
  AFTER_ZONING,
  `<path d="M20,280 L690,300" stroke="#334488" stroke-width="0.9" stroke-dasharray="3,1.9" fill="none"/>`,
  ...['BEAMISH ST', 'CAMPSIE ST', 'NINTH AVE', 'NORTH PDE'].map((s, k) =>
    `<text x="${60 + k * 160}" y="${270 - k * 40}" font-size="4.9" font-weight="700" fill="#4a8a5a">${s}</text>`),
  `<g transform="translate(300,300)"><circle r="3.4" fill="#334488"/><text y="1.6" text-anchor="middle" font-size="4.5" fill="#fff">B</text></g>`,
];
const legendSvg = ['SITE', 'R2 LOW DENSITY RESIDENTIAL', 'BUS STOPS', 'BUS ROUTE'].map((l, k) =>
  `<g transform="translate(0,${7 + k * 10})"><rect x="6.3" y="0" width="23" height="6.5" fill="#d98c74"/><text x="34.1" y="3.5" font-size="2.7" fill="#222">${l}</text></g>`).join('');
const html = sheetHtml({
  meta: { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false },
  address: '26-30 Campsie St, Campsie NSW 2194',
  generatedAt: '2026-11-03T00:00:00Z',
  siteAddress: ADDRESS,
  scale: 3000,
  rotationDeg: 0,
  drawingTitle: 'CONTEXT ANALYSIS',
  legendHeading: 'CONTEXT ANALYSIS',
  legendSvg,
  layers,
});
const write = (name: string, body: string) => { const p = join(dir, name); writeFileSync(p, body); return p; };
const wholeHtml = write('sheet.html', html);

/** What a page promises, read as the printer reads it, once it has loaded: a sheet's first page, or every page of a deck. */
async function expectationOf(htmlPath: string, pageHeightMm = SHEET_H, maxPages = 1): Promise<PrintExpectation> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
    return await page.evaluate(`${EXPECTATION}(${(pageHeightMm / 25.4) * 96}, ${maxPages})`) as PrintExpectation;
  } finally {
    await browser.close();
  }
}

const expected = await expectationOf(wholeHtml);
check('the page marks its address and its drawing title', expected.marks.length === 2 && expected.pages === 1 &&
  expected.marks.every((m) => m.page === 0) &&
  expected.marks.some((m) => letters(m.text).includes(letters(ADDRESS))) && expected.marks.some((m) => letters(m.text).includes('drawingtitle')),
  JSON.stringify(expected.marks));
check('the page names its aerial', expected.images.length === 1 && expected.images[0].endsWith('/data/aerial.png'), JSON.stringify(expected.images));
check('the page had loaded', expected.complete);

// ---- whole --------------------------------------------------------------------

const logged: string[] = [];
const wholePdf = join(dir, 'CONTEXT_ANALYSIS.pdf');
await htmlToPdf(wholeHtml, wholePdf, join(dir, 'preview.jpg'), (m) => logged.push(m));
check('a whole sheet prints the first time', logged.length === 0 && existsSync(wholePdf), logged.join(' | '));
check('and its picture is taken', existsSync(join(dir, 'preview.jpg')));
const whole = await readPdf(wholePdf);
check('its PDF reads back with the title block', letters(whole.pages[0]).includes(letters(`SITE ADDRESS${ADDRESS}`)) && letters(whole.pages[0]).includes('drawingtitlecontextanalysis'),
  JSON.stringify(whole.pages[0].slice(-120)));
check('and with the street names', letters(whole.pages[0]).includes('beamishst'));
check('and its one picture', whole.images === 1, `${whole.images}`);
check('nothing is missing from it', missingFromPdf(whole, expected).length === 0, missingFromPdf(whole, expected).join('; '));

// ---- cut short, as a half-parsed page printed ------------------------------------

const cutHtml = write('sheet_cut.html', html.slice(0, html.indexOf(AFTER_ZONING)));
const cutPdf = join(dir, 'CONTEXT_ANALYSIS_cut.pdf');
// The cut page's own marks are not there to be expected: it is checked
// against what the whole page promised, as the server's page would have been.
await printSheetOnce(cutHtml, cutPdf);
const cutMissing = await checkPrint(cutPdf, expected);
check('a print cut off after the zoning is caught', cutMissing.length === 2 &&
  cutMissing.some((m) => m.includes(ADDRESS)) && cutMissing.some((m) => m.includes('DRAWING TITLE')), cutMissing.join('; '));
check('its picture is still there, so the picture is not what failed it', !cutMissing.some((m) => m.includes('picture')));
const inkWhole = titleColumnInk(wholePdf), inkCut = titleColumnInk(cutPdf);
if (inkWhole === undefined || inkCut === undefined) console.log('     (no pdftoppm: the title column\'s ink is not measured)');
else check('and its title column is all but blank', inkCut < 0.02 && inkWhole > 5 * inkCut, `ink ${inkWhole.toFixed(3)} whole, ${inkCut.toFixed(3)} cut`);

// ---- without its aerial ---------------------------------------------------------

const bareHtml = write('sheet_bare.html', html.replace('data/aerial.png', 'data/not-there.png'));
const barePdf = join(dir, 'CONTEXT_ANALYSIS_bare.pdf');
await printSheetOnce(bareHtml, barePdf);
const bareMissing = await checkPrint(barePdf, expected);
check('a print without its aerial is caught', bareMissing.length === 1 && bareMissing[0] === '1 of 1 picture', bareMissing.join('; '));

// ---- read before it had loaded ------------------------------------------------------

check('a page read before it finished loading fails, whatever its PDF holds',
  missingFromPdf(whole, { ...expected, complete: false }).length === 1);

// ---- once more, then fail -------------------------------------------------------------

{
  const pdf = join(dir, 'retry.pdf');
  const said: string[] = [];
  let n = 0;
  await printWhole(pdf, async () => { writeFileSync(pdf, readFileSync(wholePdf)); return n++ === 0 ? ['the text "X"'] : []; }, (m) => said.push(m));
  check('one short print is printed again', n === 2 && existsSync(pdf) && said.length === 1 && said[0].startsWith('WARN'), said.join(' | '));

  n = 0;
  let thrown: unknown;
  try {
    await printWhole(pdf, async () => { writeFileSync(pdf, readFileSync(cutPdf)); n++; return ['the text "X"']; }, () => {});
  } catch (e) { thrown = e; }
  check('two short prints fail, after exactly two', thrown instanceof IncompletePrintError && n === 2, String(thrown));
  check('and the short PDF is moved out of its name', !existsSync(pdf) && existsSync(incompletePath(pdf)));
}

// ---- a sheet whose title block never prints ------------------------------------------

{
  // Shown on screen, hidden in print: the page promises a title block its PDF can never hold.
  const neverHtml = write('sheet_never.html', html.replace('</style>', '@media print { [data-print-check] { visibility: hidden } }\n</style>'));
  const pdf = join(dir, 'NEVER.pdf');
  const said: string[] = [];
  let thrown: unknown;
  try { await htmlToPdf(neverHtml, pdf, join(dir, 'never.jpg'), (m) => said.push(m)); } catch (e) { thrown = e; }
  check('htmlToPdf fails a sheet that prints short twice', thrown instanceof IncompletePrintError &&
    (thrown as Error).message.includes('incomplete twice') && (thrown as Error).message.includes(ADDRESS), String(thrown));
  check('after one warning and a second print', said.length === 1 && said[0].includes('printing it again'), said.join(' | '));
  check('with no PDF and no picture left to serve', !existsSync(pdf) && existsSync(incompletePath(pdf)) && !existsSync(join(dir, 'never.jpg')));
}

// ---- a deck ------------------------------------------------------------------------------

{
  // Three atlas pages, as the site report and the feasibility draw them, the second with the aerial on its right-hand page.
  const slide = (n: number, title: string, figure = ''): Slide => ({
    id: `0${n}_${title.toLowerCase()}`, title, subtitle: `${title} · Campsie · 1:4000`,
    narrative: 'What the street asks of the site.', textHtml: `<p>${title} of the site and its street, page ${n}.</p>`,
    figureHtml: figure, sources: 'Sources: made up for this test.',
  });
  const slides = [
    slide(1, 'Location'),
    slide(2, 'Character', `<div class="abs" style="left:222mm;top:20mm;width:186mm;height:250mm"><img src="data/aerial.png" style="width:100%;height:100%;object-fit:cover"></div>`),
    slide(3, 'Movement'),
  ];
  const deck = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${deckCss()}</style></head><body>${slides.map((s, i) => atlasPage(s, i)).join('\n')}</body></html>`;
  const deckHtml = write('deck.html', deck);
  const size = { widthMm: SLIDE_W, heightMm: SLIDE_H };
  const deckExpected = await expectationOf(deckHtml, SLIDE_H, Infinity);
  check('a deck marks each page\'s number and title, on its own page', deckExpected.pages === 3 &&
    deckExpected.marks.map((m) => `${m.page}:${letters(m.text)}`).join(' ') === '0:01location 1:02character 2:03movement',
    JSON.stringify(deckExpected.marks));
  check('and names its one picture', deckExpected.images.length === 1, JSON.stringify(deckExpected.images));

  const said: string[] = [];
  const deckPdf = join(dir, 'DECK.pdf');
  const pngs = await printSlides(deckHtml, deckPdf, join(dir, 'deck'), size, join(dir, 'deck.jpg'), (m) => said.push(m));
  check('a whole deck prints the first time, a PNG a page', said.length === 0 && pngs.length === 3 && pngs.every((p) => existsSync(p)), said.join(' | '));
  const read = await readPdf(deckPdf);
  check('each page ends with its mark: drawn after everything else on it',
    read.pages.length === 3 && read.pages.every((p, i) => letters(p).endsWith(letters(deckExpected.marks[i].text))),
    read.pages.map((p) => JSON.stringify(p.slice(-30))).join(' '));
  check('nothing is missing from it', missingFromPdf(read, deckExpected).length === 0, missingFromPdf(read, deckExpected).join('; '));
  check('one page\'s mark is not found on another', missingFromPdf(read, { ...deckExpected, marks: [{ ...deckExpected.marks[0], page: 1 }] }).length === 1);

  // Cut off partway through page two, after its drawing and before its number and title, as a half-parsed deck printed.
  const second = deck.indexOf('<section', deck.indexOf('<section') + 1);
  const cutDeckHtml = write('deck_cut.html', deck.slice(0, deck.indexOf('<div data-print-check>', second)));
  const cutDeckPdf = join(dir, 'DECK_cut.pdf');
  await printSlides(cutDeckHtml, cutDeckPdf, join(dir, 'deck_cut'), size);
  const cutDeck = await checkPrint(cutDeckPdf, deckExpected);
  check('a deck cut off partway through page two is caught: the last page, and page two\'s mark',
    cutDeck.length === 3 && cutDeck[0] === '1 of 3 pages' && cutDeck.some((m) => m.includes('CHARACTER') || m.includes('Character')) && cutDeck.some((m) => m.endsWith('on page 2')) && cutDeck.some((m) => m.endsWith('on page 3')),
    cutDeck.join('; '));

  // Shown on screen, hidden in print: every page promises a mark its PDF can never hold.
  const neverDeck = write('deck_never.html', deck.replace('</style>', '@media print { [data-print-check] { visibility: hidden } }\n</style>'));
  const pdf = join(dir, 'DECK_never.pdf');
  const warned: string[] = [];
  let thrown: unknown;
  try { await printSlides(neverDeck, pdf, join(dir, 'deck_never'), size, join(dir, 'deck_never.jpg'), (m) => warned.push(m)); } catch (e) { thrown = e; }
  check('printSlides fails a deck that prints short twice, after one warning', thrown instanceof IncompletePrintError && warned.length === 1 &&
    (thrown as Error).message.includes('on page 3'), String(thrown));
  check('with no PDF, no PNGs and no picture left to serve', !existsSync(pdf) && existsSync(incompletePath(pdf)) &&
    !existsSync(join(dir, 'deck_never')) && !existsSync(join(dir, 'deck_never.jpg')));
}

// ---- a feasibility deck's text columns keep to their pages -----------------------------------------

{
  // A 40 x 50 m site in R4, a street along the south. Houses stand hard against it on the east, the west and the north,
  // and the lots east and west may redevelop: a compliance sheet with each of its three tables full, the separations
  // today and built out. (The site of test/feasibility-futures.mts, with more neighbours.)
  const ORIGIN = lonLatToMercator({ lon: 151.215, lat: -33.875 });
  const K = mercatorScaleFactor(-33.875);
  const ll = (xM: number, yM: number): [number, number] => { const p = mercatorToLonLat({ x: ORIGIN.x + xM * K, y: ORIGIN.y + yM * K }); return [p.lon, p.lat]; };
  const rect = (x: number, y: number, w: number, h: number): [number, number][] => [ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)];
  const house = (x: number, y: number, zone = 'R4') => ({ rings: [rect(x, y, 9, 12)], heightM: 6.2, known: true, controls: zone === 'R4' ? { zone, hobM: 18.6, fsr: 1.3 } : { zone } });
  const parcel = (x: number, w: number, numbers: string[]) => ({ rings: [rect(x, 0, w, 50)], numbers, zone: 'R4', hob: { value: 18.6, units: 'm' }, fsr: 1.3 });
  const bundle = {
    address: 'test', siteAddress: '1 TEST STREET TESTVILLE', generatedAt: '2026-11-16T00:00:00Z', lotDescription: 'Lot 1 DP 1', siteAreaSqm: 2000, areaIsCadastral: true,
    controls: { zoneCode: 'R4', zonePurpose: 'High Density Residential', maxHeightM: 18.6, heightUnits: 'm', fsr: 1.3, heritage: [] },
    siteRing: rect(0, 0, 40, 50), frontages: ['TEST ST', null, null, null], policyAtSite: [], kerbs: [], buildingsSource: 'osm', existing: [],
    roads: [{ name: 'TEST ST', hierarchy: 6, coords: [ll(-200, -10), ll(300, -10)] }],
    parcels: [parcel(40, 50, ['2']), parcel(-15, 15, ['1']), parcel(-30, 15, ['3']), parcel(-45, 15, ['5']),
      { rings: [rect(0, 52, 40, 40)], numbers: ['7'], zone: 'R2', hob: { value: 9.5, units: 'm' }, fsr: 0.5 }],
    context: [house(43, 4), house(43, 30), house(-12, 4), house(-12, 30), house(4, 55, 'R2'), house(24, 55, 'R2')],
  } as unknown as FeasibilityBundle;
  const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };

  /** Where each page's text column ends, its key begins and its last line stands, in mm from the page's top. */
  const COLUMNS = `[...document.querySelectorAll('section.slide.atlas')].map(function (sl) {
    var top = sl.getBoundingClientRect().top, flow = sl.querySelector('.zflow'), key = sl.querySelector('.zleg');
    var mm = function (v) { return (v - top) * 25.4 / 96; };
    var table = flow && flow.querySelector('table.yt');
    return { id: sl.id, end: flow && flow.lastElementChild ? mm(flow.lastElementChild.getBoundingClientRect().bottom) : null,
      key: key ? mm(key.getBoundingClientRect().top) : null, base: Number(sl.dataset.base),
      blocks: flow ? flow.children.length : 0, rows: flow ? flow.querySelectorAll('table.yt tbody tr').length : 0,
      notes: flow ? flow.querySelectorAll('table.yt tr.yn').length : 0, tablePx: table ? parseFloat(getComputedStyle(table).fontSize) : null };
  })`;
  interface Column { id: string; end: number | null; key: number | null; base: number; blocks: number; rows: number; notes: number; tablePx: number | null }
  const said = (cs: Column[]) => cs.map((c) => `${c.id.slice(0, 2)}: ${c.end?.toFixed(1)} of ${(c.key ?? c.base).toFixed(1)}`).join(', ');

  const browser = await launch();
  try {
    for (const theme of DECK_THEMES) {
      const htmlPath = write(`feasibility-${theme}.html`, renderFeasibilityDeck(bundle, meta, { theme }).html);
      const page = await browser.newPage();
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      const overruns = await fitSlides(page);
      const columns = await page.evaluate(COLUMNS) as Column[];
      // a path's pages: its spread, and its floors where it has floors to draw; then one shadow page, every path's
      // shadow on it (Z. 2026-12: "there is no reason for plan view when we have isometric plans done i thing. so there
      // will be simple plan analysis / scenario axonometric plans / shadow complience / sun eye views / solar analysis";
      // "there will be one shadow analysis for all options together"). A path's own plan, shadow, solar access and
      // views from the sun are gone.
      const floors = columns.filter((c) => /_floors$/.test(c.id)), shadows = columns.filter((c) => /_shadow_compliance$/.test(c.id));
      const sheets = floors, lastPage = columns[columns.length - 1];
      // a spread of shadow plans: its eight cells' strips end on the page, and what stands in its heading ends over its plans
      const spreads = await page.evaluate(`[...document.querySelectorAll('section.slide.atlas')].filter(function (sl) { return /_shadow_compliance$/.test(sl.id); }).map(function (sl) {
        var box = sl.getBoundingClientRect(), mm = function (v) { return (v - box.top) * 25.4 / 96; };
        var bottoms = function (q) { return [...sl.querySelectorAll(q)].map(function (e) { return mm(e.getBoundingClientRect().bottom); }); };
        var tops = [...sl.querySelectorAll('svg[data-shadow-hour]')].map(function (e) { return mm(e.getBoundingClientRect().top); });
        return { id: sl.id, plans: tops.length, strips: bottoms('[data-shadow-strip]'), head: bottoms('[data-shadow-band],[data-shadow-says],.subtitle'), first: bottoms('[data-shadow-first]'), top: Math.min.apply(null, tops), high: mm(box.bottom) };
      })`) as { id: string; plans: number; strips: number[]; head: number[]; first: number[]; top: number; high: number }[];
      if (theme === DECK_THEMES[0]) {
        // (the separations are on the floors' drawing, each a dimension, and in the table under the floors')
        check('the feasibility deck has its pages: a path\'s floors (where it has floors to draw) with their table and its separations\', one shadow page after every path\'s, a spread of plans with no column, and no plan, shadow, solar access or sun page of a path\'s own',
          floors.length >= 1 && floors.every((c) => c.blocks === 2 && c.rows >= 2) && shadows.length === 1 && shadows.every((c) => c.blocks === 0)
          && columns.findIndex((c) => /_shadow_compliance$/.test(c.id)) > Math.max(...floors.map((c) => columns.indexOf(c)))
          && !columns.some((c) => /_plan_and_separation$|_shadow$|_solar_access$|_views_from_the_sun$/.test(c.id)) && /_controls_and_assumptions$/.test(lastPage.id),
          columns.map((c) => `${c.id}: ${c.blocks} blocks, ${c.rows} rows`).join('; '));
      }
      check(`${theme}: a spread of shadow plans holds its eight cells on the page, and its heading ends over them`, spreads.length === 1
        && spreads.every((sp) => sp.plans === 8 && sp.first.length === 0 && sp.strips.length === sp.plans && Math.max(...sp.strips) <= sp.high - 0.5 && sp.head.length > 0 && Math.max(...sp.head) <= sp.top - 0.5),
        spreads.map((sp) => `${sp.id.slice(0, 2)}: ${sp.plans} plans, heading to ${Math.max(...sp.head).toFixed(1)} of ${sp.top.toFixed(1)}, strips to ${Math.max(...sp.strips).toFixed(1)} of ${sp.high.toFixed(1)}`).join('; '));
      // the sun eye views: a band of eight views a path (Z. 2026-12: "also you cant really read much from this ... just
      // try to find solution so you can see all options"), as laid out in print: what stands in the heading ends over
      // the first band, each band's name over its views and on one line, the hours over the columns or under each
      // view, every view on the page
      const eyes = await page.evaluate(`[...document.querySelectorAll('section.slide.atlas')].filter(function (sl) { return /_sun_eye_views$/.test(sl.id); }).map(function (sl) {
        var box = sl.getBoundingClientRect(), mm = function (v) { return (v - box.top) * 25.4 / 96; };
        var rects = function (q) { return [...sl.querySelectorAll(q)].map(function (e) { var r = e.getBoundingClientRect(); return { top: mm(r.top), bottom: mm(r.bottom), right: (r.right - box.left) * 25.4 / 96, inner: Math.max.apply(null, [...e.children].map(function (c) { return (c.getBoundingClientRect().right - box.left) * 25.4 / 96; }).concat([0])), band: e.getAttribute('data-band') || e.getAttribute('data-sun-eye-band'), over: e.scrollWidth > e.clientWidth + 1 }; }); };
        return { id: sl.id, views: rects('svg[data-sun-eye-view]'), labels: rects('[data-sun-eye-band]'), heads: rects('[data-sun-eye-head]'), strips: rects('[data-sun-eye-strip]'), head: rects('[data-sun-eye-heading],[data-sun-eye-says],.subtitle').map(function (r) { return r.bottom; }), high: mm(box.bottom), wide: (box.right - box.left) * 25.4 / 96 };
      })`) as { id: string; views: { top: number; bottom: number; right: number; band: string; over: boolean }[]; labels: { top: number; bottom: number; right: number; band: string; over: boolean }[]; heads: { top: number; bottom: number; right: number; inner: number; over: boolean }[]; strips: { top: number; bottom: number; right: number; inner: number; band: string; over: boolean }[]; head: number[]; high: number; wide: number }[];
      check(`${theme}: the sun eye views hold a band of eight views a path on the page, the heading over the first band, each band's name over its views on one line`, eyes.length === 1 && eyes.every((sp) => {
        const firstTop = Math.min(...sp.labels.map((l) => l.top), ...sp.heads.map((hd) => hd.top));
        const named = sp.labels.every((l) => { const mine = sp.views.filter((v) => v.band === l.band); return mine.length === 8 && l.bottom <= Math.min(...mine.map((v) => v.top)) + 0.01 && !l.over; });
        const hours = sp.heads.length ? sp.heads.length === 8 && Math.max(...sp.heads.map((hd) => hd.bottom)) <= Math.min(...sp.views.map((v) => v.top)) + 0.01 : sp.strips.length === sp.views.length && Math.max(...sp.strips.map((st) => st.bottom)) <= sp.high - 0.5;
        return sp.labels.length >= 1 && sp.views.length === sp.labels.length * 8 && sp.head.length > 0 && Math.max(...sp.head) <= firstTop - 0.5 && named && hours
          && Math.max(...sp.views.map((v) => v.bottom)) <= sp.high - 0.5 && Math.max(...sp.views.map((v) => v.right)) <= sp.wide;
      }), eyes.map((sp) => `${sp.id.slice(0, 2)}: ${sp.labels.length} bands, ${sp.views.length} views, heading to ${Math.max(...sp.head).toFixed(1)} of ${Math.min(...sp.labels.map((l) => l.top), ...sp.heads.map((hd) => hd.top)).toFixed(1)}, views to ${Math.max(...sp.views.map((v) => v.bottom)).toFixed(1)} of ${sp.high.toFixed(1)}${sp.labels.some((l) => l.over) ? ', a name over its line' : ''}`).join('; '));
      // (each hour's words within its own column: "the sun's path on 21 June" ran 0.8 mm past the last column's right,
      // 0.4 mm from the edge of the sheet, where a trim would cut it)
      check(`${theme}: the sun eye views' hours each within its column, none past the views' right edge`, eyes.length === 1 && eyes.every((sp) => {
        const right = Math.max(...sp.views.map((v) => v.right));
        return [...sp.heads, ...sp.strips].length > 0 && [...sp.heads, ...sp.strips].every((hd) => !hd.over && hd.inner <= hd.right + 0.05 && hd.right <= right + 0.05);
      }), eyes.map((sp) => [...sp.heads, ...sp.strips].filter((hd) => hd.over || hd.inner > hd.right + 0.05).map((hd) => `words to ${hd.inner.toFixed(1)} of ${hd.right.toFixed(1)}`).join(', ')).join('; '));
      check(`${theme}: every floors page's text column ends above its key`, sheets.length >= 1 && sheets.every((c) => c.end !== null && c.key !== null && c.end <= c.key - 1.5), said(sheets));
      check(`${theme}: every other spread's does too`, columns.filter((c) => c.key !== null && c.end !== null && c.rows > 0).every((c) => c.end! <= c.key! - 1.5), said(columns.filter((c) => c.key !== null && c.end !== null && c.rows > 0)));
      check(`${theme}: the fitting leaves no column on its key`, overruns.length === 0, JSON.stringify(overruns));
      await page.close();
    }

    // More under a floors page's tables than the page holds over its key, as the criteria's own table was: the
    // page's tables set five times over (its floors and its separations; it has half its column to spare).
    const htmlPath = join(dir, `feasibility-${DECK_THEMES[0]}.html`);
    const OVERFILL = `(() => {
      const first = [...document.querySelectorAll('section.slide.atlas')].find((sl) => sl.id.endsWith('_floors'));
      const flow = first.querySelector('.zflow'), blocks = [...flow.children];
      for (let i = 0; i < 4; i++) blocks.forEach((bk) => flow.appendChild(bk.cloneNode(true)));
      return first.id;
    })()`;
    {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      const sheet = await page.evaluate(OVERFILL) as string;
      const overruns = await fitSlides(page);
      const column = (await page.evaluate(COLUMNS) as Column[]).find((c) => c.id === sheet)!;
      check('a column with more in it than its page holds is caught on its key, its tables closed up as far as they go',
        overruns.length === 1 && overruns[0].id === sheet && overruns[0].byMm > 5 && column.tablePx !== null && column.tablePx < 8.2,
        `${JSON.stringify(overruns)}, tables at ${column.tablePx} px`);
      await page.close();
      // and the print says so
      const wrongHtml = write('feasibility-wrong.html', readFileSync(htmlPath, 'utf8').replace('</body>', `<script>${OVERFILL}</script></body>`));
      const warned: string[] = [];
      await printSlides(wrongHtml, join(dir, 'FEASIBILITY_wrong.pdf'), join(dir, 'feasibility_wrong'), { widthMm: SLIDE_W, heightMm: SLIDE_H }, undefined, (m) => warned.push(m));
      check('and the print says which page, and by how much', warned.length === 1 && warned[0].startsWith(`WARN page ${sheet}: its text column runs `) && warned[0].endsWith(' mm into its key'), warned.join(' | '));
    }

    // A long key, as Canary's was at 30 The Corso, Manly: the zones in their colours, the strata, the kerbs and the trees
    // beside the neighbours' at their heights and their future, sixteen rows, some of seven lines, under a column that its
    // tables, closed up as far as they go, still leave 4 mm into it (its Total row printed over "The site"). The key
    // closes up with the gaps between the column's blocks, to 85% at most, its words, rows and symbols together, and the
    // column stands clear of it; every page the tables fitted is left as it was.
    {
      const crowd = (overMm: number) => `((overMm) => {
        const sl = [...document.querySelectorAll('section.slide.atlas')].find((s) => s.id.endsWith('_affordable_bonus'));
        const key = sl.querySelector('.zleg'), flow = sl.querySelector('.zflow'), tables = [...flow.querySelectorAll('table.yt')];
        const proto = key.querySelector('.zrow');
        for (const words of ['E1 Local Centre', 'SP2 Infrastructure', 'RE1 Public Recreation', 'R1 General Residential', 'R3 Medium Density Residential',
          'Strata scheme: an owner to each unit', 'Kerb line, indicative', 'Trees: crowns read off the aerial, recorded where OpenStreetMap or the council has them']) {
          const row = proto.cloneNode(true);
          row.querySelector('span').textContent = words;
          key.appendChild(row);
        }
        // in two columns on one grid, as the deck sets a long key (src/render/slides.ts, zLegend)
        const rows = [...key.querySelectorAll('.zrow')], half = Math.ceil(rows.length / 2);
        key.classList.add('zleg2');
        key.style.gridTemplateRows = 'repeat(' + half + ',auto)';
        rows.forEach((r, i) => { r.classList.remove('first', 'last'); if (i % half === 0) r.classList.add('first'); if (i === half - 1 || i === 2 * half - 1) r.classList.add('last'); });
        // the column moved to run overMm into the key with its tables at four fifths, where the tables' fitting stops
        const was = tables.map((t) => t.style.fontSize);
        tables.forEach((t) => { t.style.fontSize = (parseFloat(getComputedStyle(t).fontSize) * 0.8).toFixed(3) + 'px'; });
        const by = (flow.lastElementChild.getBoundingClientRect().bottom - key.getBoundingClientRect().top) * 25.4 / 96;
        tables.forEach((t, i) => { t.style.fontSize = was[i]; });
        flow.style.top = (parseFloat(flow.style.top) + overMm - by).toFixed(2) + 'mm';
        return sl.id;
      })(${overMm})`;
      const CROWD = crowd(4);
      /** Each spread with tables over a key: where its column ends and its key begins (mm), the key's words (px), its symbols to its words, the gap under the column's first block (mm), and what the fitting set on the key's rows and the column's blocks. */
      const KEYS = `[...document.querySelectorAll('section.slide.atlas')].filter((sl) => sl.querySelector('.zflow table.yt') && sl.querySelector('.zleg')).map((sl) => {
        const top = sl.getBoundingClientRect().top, mm = (v) => (v - top) * 25.4 / 96;
        const flow = sl.querySelector('.zflow'), key = sl.querySelector('.zleg'), sw = key.querySelector('.zsw');
        const type = [...key.querySelectorAll('.zrow span')].map((sp) => parseFloat(getComputedStyle(sp).fontSize));
        return { id: sl.id, end: mm(flow.lastElementChild.getBoundingClientRect().bottom), key: mm(key.getBoundingClientRect().top),
          type: Math.min(...type), typeMax: Math.max(...type), swatch: sw.getBoundingClientRect().width / Math.min(...type),
          gap: parseFloat(getComputedStyle(flow.firstElementChild).marginBottom) * 25.4 / 96,
          touched: [...key.querySelectorAll('.zrow, .zrow span, .zsw'), ...flow.children].filter((el) => el.getAttribute('style')).length };
      })`;
      interface Key { id: string; end: number; key: number; type: number; typeMax: number; swatch: number; gap: number; touched: number }
      const canaryHtml = join(dir, 'feasibility-canary.html');
      const page = await browser.newPage();
      await page.goto(pathToFileURL(canaryHtml).href, { waitUntil: 'load' });
      const rest = await page.evaluate(KEYS) as Key[];
      const sheet = await page.evaluate(CROWD) as string;
      const overruns = await fitSlides(page);
      const keys = await page.evaluate(KEYS) as Key[];
      await page.close();
      const crowded = keys.find((k) => k.id === sheet)!, was = rest.find((k) => k.id === sheet)!, others = keys.filter((k) => k.id !== sheet);
      const say = (k: Key) => { const r = rest.find((q) => q.id === k.id)!; return `${k.id}: column to ${k.end.toFixed(1)}, key from ${k.key.toFixed(1)}, its words ${k.type.toFixed(2)} of ${r.type.toFixed(2)} px, gaps ${k.gap.toFixed(2)} of ${r.gap.toFixed(2)} mm, ${k.touched} set`; };
      check('a long key under a column its tables cannot keep off it: the fitting leaves no column on its key', overruns.length === 0, JSON.stringify(overruns));
      check('the column stands clear of the long key, 1.5 mm and more', crowded.end <= crowded.key - 1.5, say(crowded));
      check('the key closed up to make the room, its words to no less than 85% of their size, all at one size, its symbols with them',
        crowded.type < was.type - 0.01 && crowded.type >= was.type * 0.85 - 0.01 && crowded.typeMax - crowded.type < 0.01 && Math.abs(crowded.swatch / was.swatch - 1) < 0.02, say(crowded));
      check('and the gaps between the column\'s blocks with it, as far and no further', crowded.gap < was.gap - 0.01 && crowded.gap >= was.gap * 0.85 - 0.01 && Math.abs(crowded.gap / was.gap - crowded.type / was.type) < 0.01, say(crowded));
      check('every spread the tables fitted is left as it was', others.length >= 2 && others.every((k) => { const r = rest.find((q) => q.id === k.id)!; return k.touched === 0 && Math.abs(k.type - r.type) < 0.01 && Math.abs(k.gap - r.gap) < 0.01; }), others.map(say).join('; '));
      // and printed: no word of it
      const crowdedHtml = write('feasibility-crowded.html', readFileSync(canaryHtml, 'utf8').replace('</body>', `<script>${CROWD}</script></body>`));
      const warned: string[] = [];
      await printSlides(crowdedHtml, join(dir, 'FEASIBILITY_crowded.pdf'), join(dir, 'feasibility_crowded'), { widthMm: SLIDE_W, heightMm: SLIDE_H }, undefined, (m) => warned.push(m));
      check('and the print says nothing of it', warned.length === 0, warned.join(' | '));

      // A column lower still, so that the key at 85% leaves it less than 1.5 mm over the key, its Total row on the key's
      // top rule and the key read as the table's next row (30 The Corso, Manly, in Canary, its column set 16 mm lower in a
      // trial: 0.9 mm over the key, and the print said nothing while it named only a column that ran into its key). The
      // column is set far into the key, where the key's fitting stops at 85%, then raised by what it still runs into
      // the key and 0.75 mm more, the key still at 85%.
      const crowdedAt = async (overMm: number, before = '') => {
        const pg = await browser.newPage();
        await pg.goto(pathToFileURL(canaryHtml).href, { waitUntil: 'load' });
        if (before) await pg.evaluate(before);
        const id = await pg.evaluate(crowd(overMm)) as string;
        const said = await fitSlides(pg);
        const k = (await pg.evaluate(KEYS) as Key[]).find((q) => q.id === id)!;
        await pg.close();
        return { overruns: said, k };
      };
      const deep = await crowdedAt(20);
      const nearMm = 20 - (deep.k.end - deep.k.key) - 0.75;
      const near = await crowdedAt(nearMm);
      const atFloor = (k: Key) => Math.abs(k.type / was.type - 0.85) < 0.005;
      check('a column the key at its floor leaves less than 1.5 mm over it is named, by how far it stands over the key',
        deep.k.end > deep.k.key && atFloor(deep.k) && atFloor(near.k) && near.k.end > near.k.key - 1.5 && near.k.end < near.k.key - 0.25
          && near.overruns.length === 1 && near.overruns[0].id === sheet && near.overruns[0].byMm <= 0 && near.overruns[0].byMm > -1.5
          && Math.abs(-near.overruns[0].byMm - (near.k.key - near.k.end)) < 0.11,
        `${say(near.k)}; ${JSON.stringify(near.overruns)}`);
      const nearHtml = write('feasibility-near.html', readFileSync(canaryHtml, 'utf8').replace('</body>', `<script>${crowd(nearMm)}</script></body>`));
      const warnedNear: string[] = [];
      await printSlides(nearHtml, join(dir, 'FEASIBILITY_near.pdf'), join(dir, 'feasibility_near'), { widthMm: SLIDE_W, heightMm: SLIDE_H }, undefined, (m) => warnedNear.push(m));
      const stands = warnedNear.length === 1 ? warnedNear[0].match(new RegExp(`^WARN page ${sheet}: its text column stands (\\d+(?:\\.\\d)?) mm over its key, less than 1\\.5 mm$`)) : null;
      check('and the print says which page, how far its column stands over the key, and that it is less than 1.5 mm',
        stands !== null && Number(stands[1]) < 1.5, warnedNear.join(' | '));

      // A key the settle lifts (it stands the key's lowest ink on the page's last line: 0.74 mm up on Lidcombe's TOD page
      // in Kingfisher): laid out 1.2 mm under that line, under a column its tables at four fifths leave 1.6 mm over it,
      // so that as it prints the column would stand 0.4 mm over the key. The key closes up for it, as for a column
      // 0.4 mm over a key laid out where it prints, and the column prints clear of it.
      const LOWER = `(() => {
        const key = [...document.querySelectorAll('section.slide.atlas')].find((s) => s.id.endsWith('_affordable_bonus')).querySelector('.zleg');
        key.style.bottom = (parseFloat(getComputedStyle(key).bottom) - 1.2 * 96 / 25.4).toFixed(3) + 'px';
      })()`;
      const lifted = await crowdedAt(-1.6, LOWER);
      check('a column the settle would leave less than 1.5 mm over its key: the key closes up for it, and the column prints clear of it, unnamed',
        lifted.overruns.length === 0 && lifted.k.end <= lifted.k.key - 1.5 && lifted.k.type < was.type - 0.01,
        `${say(lifted.k)}; ${JSON.stringify(lifted.overruns)}`);

      // A key the settle lowers (0.16 mm on every path page in Flamingo): laid out 1.2 mm over that line, under a column
      // its tables at four fifths leave 1 mm over it, so that as it prints the column stands 2.2 mm over the key. The key
      // is measured where it prints, not as laid out, so neither it nor the column's gaps close up for nothing.
      const RAISE = `(() => {
        const key = [...document.querySelectorAll('section.slide.atlas')].find((s) => s.id.endsWith('_affordable_bonus')).querySelector('.zleg');
        key.style.bottom = (parseFloat(getComputedStyle(key).bottom) + 1.2 * 96 / 25.4).toFixed(3) + 'px';
      })()`;
      const lowered = await crowdedAt(-1, RAISE);
      check('a column the settle leaves 1.5 mm and more over its key: the key and the column\'s gaps are left as they were, and the print says nothing',
        lowered.overruns.length === 0 && lowered.k.end <= lowered.k.key - 1.5 && Math.abs(lowered.k.type - was.type) < 0.01 && Math.abs(lowered.k.gap - was.gap) < 0.01,
        `${say(lowered.k)}; ${JSON.stringify(lowered.overruns)}`);
    }

    // What the print says of a column by how far its last block ends past its key's top rule: any overlap runs into the
    // key, said as a tenth at least (a column 0.03 mm into its key is on it, not over it); one that ends over the key is
    // said by the tenths it clears, 0 for one that ends on the rule (never "-0"); one 1.5 mm and more over it, nothing.
    {
      const at = [['deep', 5.42], ['in', 0.03], ['on', -0.03], ['near', -0.75], ['clear', -1.6]] as const;
      const html = '<!doctype html><html><body style="margin:0">' + at.map(([id, by]) =>
        `<section class="slide" id="${id}" style="position:relative;width:200mm;height:150mm">`
        + `<div class="zflow" style="position:absolute;top:10mm;left:10mm;width:80mm"><table class="yt" style="display:block;height:20mm;margin:0"></table>`
        + `<div style="height:${(70 + by).toFixed(2)}mm;margin:0"></div></div>`
        + '<div class="zleg" style="position:absolute;top:100mm;left:10mm;width:80mm;height:20mm"></div></section>').join('') + '</body></html>';
      const pg = await browser.newPage();
      await pg.setContent(html);
      const said = await pg.evaluate(FLOW_OVERRUNS) as FlowOverrun[];
      await pg.close();
      const of = (id: string) => said.find((o) => o.id === id);
      check('a column into its key by any amount is said to run into it, a tenth at least; one on or over it, by the tenths it clears; one 1.5 mm over it, not at all',
        said.length === 4 && of('deep')?.byMm === 5.4 && of('in')?.byMm === 0.1 && of('on')?.byMm === 0 && !Object.is(of('on')?.byMm, -0)
          && of('near')?.byMm === -0.7 && !of('clear'), JSON.stringify(said));
      check('and the words say so', overrunSays(of('in')!) === 'its text column runs 0.1 mm into its key'
        && overrunSays(of('on')!) === 'its text column stands 0 mm over its key, less than 1.5 mm'
        && overrunSays(of('near')!) === 'its text column stands 0.7 mm over its key, less than 1.5 mm', said.map(overrunSays).join(' | '));
    }
    // A page that keeps the room of a key it does not show (Slide.keyRoom: under FLAMINGO_UNITE, a page whose key has
    // other words keeps the room of the key it has with the option unset): its column is fitted as it is under the taller
    // of its two keys, its tables, its gaps and its key's words at the sizes they have where that key is the page's own,
    // and the room prints nothing. A page with the taller key its own and the shorter's room fits as under its own.
    {
      const row = (label: string) => ({ swatch: '<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#e8957c" stroke="#23262c" stroke-width="0.2"/>', label });
      const tall = ['Indicative massing, residential', 'What stands on the site, its recorded height', 'Neighbours at their heights (made up for this test), each in its zone\'s colour; dashed: not recorded',
        'R4 High Density Residential', 'Kerb line, indicative, as the roads record it'].map(row);
      const low = [tall[0], row('Lot boundaries, as the cadastre has them')];
      const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ cells: [`Criterion ${i + 1}`, 'What is asked of it', 'What this option does'] }));
      const flow = zFlow([1, 2, 3].map((b) => zBlock(`Block ${b}`, ytable([{ head: 'Criterion', w: '30mm' }, { head: 'Asked' }, { head: 'This option' }], rows(2)))));
      const one = (legend: Slide['legend'], keyRoom?: Slide['legend']): string => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${deckCss()}</style></head><body>${atlasPage({
        id: '04_room', title: 'Room', subtitle: 'Room · Testville', narrative: 'A column over a key.', textHtml: '', full: true, figureHtml: flow, legend, ...(keyRoom ? { keyRoom } : {}), sources: 'Sources: made up for this test.' }, 3)}</body></html>`;
      // (the column set 6 mm into the taller key as laid out, more than its tables close up alone: the key and the gaps
      // close up too; then fitted and settled)
      const SINK = `(() => {
        const sl = document.querySelector('section.slide.atlas'), flow = sl.querySelector('.zflow');
        const top = Math.min(...[...sl.querySelectorAll('.zleg')].map((k) => k.getBoundingClientRect().top));
        flow.style.top = (parseFloat(flow.style.top) + 6 - (flow.lastElementChild.getBoundingClientRect().bottom - top) * 25.4 / 96).toFixed(2) + 'mm';
      })()`;
      const SET = `(() => {
        const sl = document.querySelector('section.slide.atlas'), top = sl.getBoundingClientRect().top, mm = (v) => ((v - top) * 25.4 / 96).toFixed(2);
        const flow = sl.querySelector('.zflow'), key = sl.querySelector('.zleg:not(.zroom)');
        return { tables: [...flow.querySelectorAll('table.yt')].map((t) => getComputedStyle(t).fontSize).join(' '),
          blocks: [...flow.children].map((c) => mm(c.getBoundingClientRect().top) + '-' + mm(c.getBoundingClientRect().bottom)).join(' '),
          type: getComputedStyle(key.querySelector('.zrow span')).fontSize, gap: getComputedStyle(flow.firstElementChild).marginBottom };
      })()`;
      const fitted: Record<string, { tables: string; blocks: string; type: string; gap: string; laid: string; over: FlowOverrun[]; text: string }> = {};
      for (const [name, html] of [['own', one(tall)], ['room', one(low, tall)], ['under', one(tall, low)]] as const) {
        const pg = await browser.newPage();
        await pg.goto(pathToFileURL(write(`room_${name}.html`, html)).href, { waitUntil: 'load' });
        await pg.evaluate(SINK);
        const laid = await pg.evaluate(SET) as { tables: string; gap: string };
        const over = await fitSlides(pg);
        const set = await pg.evaluate(SET) as { tables: string; blocks: string; type: string; gap: string };
        const text = (await readPdf(await pg.pdf({ width: `${SLIDE_W}mm`, height: `${SLIDE_H}mm`, printBackground: true }))).pages.join(' ');
        fitted[name] = { ...set, laid: `${laid.tables} ${laid.gap}`, over, text };
        await pg.close();
      }
      const { own, room, under } = fitted, same = (a: typeof own) => a.tables === own.tables && a.blocks === own.blocks && a.gap === own.gap;
      check('a column over its own taller key is fitted: its tables and its gaps closed up, and it stands clear', own.tables !== own.laid.split(' ').slice(0, 3).join(' ') && own.gap !== own.laid.split(' ')[3] && own.over.length === 0, `${own.laid} -> ${own.tables} ${own.gap} | ${own.over.length}`);
      check('a page keeping the taller key\'s room fits its column as under that key: its tables, its blocks and its gaps, its own key\'s words at that key\'s size',
        same(room) && room.type === own.type && room.over.length === 0, `own ${own.tables} ${own.gap} ${own.type} | room ${room.tables} ${room.gap} ${room.type} | ${own.blocks} | ${room.blocks}`);
      check('a page with the taller key its own and the shorter\'s room fits as under its own', same(under) && under.type === own.type && under.over.length === 0, `under ${under.tables} ${under.gap} ${under.type} | ${under.blocks}`);
      const said = (t: string, w: string) => letters(t).includes(letters(w));
      check('the room prints nothing: its words are not in the page, its own key\'s are',
        said(room.text, low[1].label) && said(room.text, tall[0].label) && !said(room.text, 'Kerb line, indicative') && !said(room.text, 'R4 High Density') && said(own.text, 'Kerb line, indicative')
          && !said(under.text, low[1].label), room.text.slice(-200));
    }
  } finally {
    await browser.close();
  }
}

rmSync(dir, { recursive: true, force: true });
if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
