/* The slides' frame (Sami's SITE SLIDES A3 template, 2026-12-15) beside the booklet's spread.
 *
 * Sami, 2026-12-15: "i need this to be new template for slides ... the slides for report and feasibility will now look
 * like this", then "there is one template called booklet - which is folding. and slides ... which is not folding - its
 * not really print purpose". So the slides are drawn in the frame (render/slideFrame.ts): one A3 page, 13 mm margins,
 * a header line over a hairline at 23.9 mm, the figure's box on the left two thirds, the right column, a two-column
 * key on the page's last line. The booklet keeps its spreads, every page of it drawn again in the old layout.
 *
 * On made-up pages and a made-up town: the frame's measures and their switch, a page's header and key, a Feasibility
 * deck in the frame with its booklet in the spread page for page, and the town's camera in the frame's figure box.
 * The booklet's own checks (feasibility-camera, -sun-eye, -solar, -site-plan, streetscape) run in the spread.
 */
import { FRAME, frameOn, withLayout } from '../src/render/slideFrame.js';
import { Z_W, Z_TRACK } from '../src/render/atlasKit.js';
import { atlasPage, deckCss, type Slide } from '../src/render/slides.js';
import { renderFeasibilityDeck, bookCameraOf, PAGE_X, PAGE_W, type FeasibilityBundle } from '../src/render/feasibilitySheet.js';
import { withTemplate, templateFor } from '../src/render/template.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
process.env.UNIT_LIBRARY = '0';
delete process.env.FEASIBILITY_CAMERA;
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };

// ---- the measures ----------------------------------------------------------------------------------------------------
check('the slides are drawn in the frame unless told otherwise', frameOn() && FRAME.figX === 13 && FRAME.figY === 36.5 && FRAME.figW === 259.7 && FRAME.figH === 247.5);
check('the frame\'s columns: margins 13 and 407, title 145.3, sources and the right column 277.7, the last line 284',
  FRAME.left === 13 && FRAME.right === 407 && FRAME.titleX === 145.3 && FRAME.sourcesX === 277.7 && FRAME.colX === 277.7 && FRAME.colW === 129.3 && FRAME.base === 284 && FRAME.ruleY === 23.9);
check('the right column\'s halves and their gap make the column', Math.abs(2 * FRAME.half + FRAME.gap - FRAME.colW) < 0.01);
const inSpread = withLayout('spread', () => ({ on: frameOn(), x: FRAME.figX, w: FRAME.figW, h: FRAME.figH, col: FRAME.colX, zw: Z_W, zt: Z_TRACK, px: PAGE_X, pw: PAGE_W }));
check('the booklet\'s spread: the right page the figure, the left page\'s column the column, the kit\'s measures as they were',
  !inSpread.on && inSpread.x === 210 && inSpread.w === 210 && inSpread.h === 297 && inSpread.col === 75.33 && inSpread.zw === 122.67 && inSpread.zt === 63.34 && inSpread.px === 210 && inSpread.pw === 210, JSON.stringify(inSpread));
check('…and the frame put back after it', frameOn() && FRAME.figX === 13 && Z_W === 129.3 && Z_TRACK === 66.45 && PAGE_X === 13 && PAGE_W === 259.7);

// ---- a page ---------------------------------------------------------------------------------------------------------
const sw = '<rect x="0" y="0" width="5" height="3.6" fill="#888"/>';
const page: Slide = { id: '99_test', title: 'Test page', subtitle: 'TEST ADDRESS · ZONE R4 · HOB 29M', textHtml: '', figureHtml: '<div class="abs" style="left:13mm;top:36.5mm">FIG</div>',
  bleed: true, narrative: 'The site is a test. It has a lead.', sources: 'Sources: NSW Spatial Services.', legend: [1, 2, 3, 4, 5].map((n) => ({ swatch: sw, label: `Entry ${n}` })) } as Slide;
withTemplate(templateFor('slides', 'flamingo'), () => {
  const html = atlasPage(page, 6);
  check('a page in the frame is marked so, its number and title on the header line', html.includes('class="slide atlas frame"') && /class="abs znum" style="left:13mm;top:12.75mm">07</.test(html) && /left:145.3mm;top:12.75mm;width:128.40mm/.test(html), html.slice(0, 600));
  check('its hairline under the header, margin to margin', /class="abs zrule" style="left:13mm;top:23.9mm;width:394mm"/.test(html));
  check('its subtitle and lead on the right column', /class="abs zsub" style="left:277.7mm;top:36.1mm;width:129.3mm"/.test(html) && /data-lead style="left:277.7mm;top:59.6mm;width:129.3mm/.test(html));
  check('its sources in the header\'s third column', /class="abs zsrc-box" data-fit style="left:277.7mm;top:12.6mm;width:129.3mm/.test(html));
  check('its key in two columns on the right column\'s halves, five entries in three rows', html.includes('class="abs zleg zleg2" style="grid-template-rows:repeat(3,auto)"') && (html.match(/class="zrow/g) ?? []).length === 5);
  const css = deckCss();
  check('the key stands on the page\'s last line, 284 mm', css.includes('.slide.atlas .zleg { left: 277.7mm; width: 129.3mm; bottom: 13.00mm; }'));
  const spread = withLayout('spread', () => ({ html: atlasPage(page, 6), css: deckCss() }));
  check('the booklet\'s page as it was: no frame, the key\'s column on the left page', !spread.html.includes('atlas frame') && spread.html.includes('class="abs zrule" style="left:12mm;top:20mm;width:186mm"') && spread.css.includes('.slide.atlas .zleg { left: 138.67mm; width: 59.33mm;'));
});

// ---- a Feasibility deck in the frame, its booklet in the spread -----------------------------------------------------
const LON = 151.2, LAT = -33.9, mLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), mLat = 1 / 110574;
const ll = (x: number, y: number) => [LON + x * mLon, LAT + y * mLat];
const lot = (x: number, y: number, w: number, h: number) => [ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)];
interface Made { w?: number; d?: number; zone?: string; heightM?: number; fsr?: number; existing?: boolean }
/** A made-up site `w` by `d` metres under the given controls: a bar's lot (36 by 62 m, 29 m, 2.2:1) where none is said. */
const town = ({ w = 36, d = 62, zone = 'R4', heightM = 29, fsr = 2.2, existing = true }: Made = {}): FeasibilityBundle => {
  const context: object[] = [];
  for (let i = -4; i <= 5; i++) for (let j = -3; j <= 4; j++) {
    const x = i * 52 + 6, y = j * 62 + 6, bw = 26 + (((i * 7 + j * 3) % 5) + 5) % 5 * 2, bd = 30 + (((i + j * 5) % 4) + 4) % 4 * 3;
    // (none on the site, on the streets beside it, or within a setback of it)
    if (x + bw > -18 && x < w + 14 && y + bd > -18 && y < d + 14) continue;
    if (y + bd > -14 && y < -2) continue;
    if (x + bw > -16 && x < -4) continue;
    context.push({ rings: [lot(x, y, bw, bd)], heightM: 6 + ((i * 3 + j * 5 + 40) % 6) * 3.1, known: (i + j) % 5 !== 0, storeys: 2 });
  }
  return {
    address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true, siteAreaSqm: w * d,
    controls: { zoneCode: zone, maxHeightM: heightM, heightUnits: 'm', fsr, heritage: [] },
    siteRing: lot(0, 0, w, d), frontages: ['TEST ST', null, null, null],
    roads: [{ coords: [ll(-240, -8), ll(260, -8)], name: 'TEST STREET', hierarchy: 4 }, { coords: [ll(-10, -200), ll(-10, 260)], name: 'SIDE STREET', hierarchy: 5 }, { coords: [ll(-240, d + 54), ll(260, d + 54)], name: 'BACK LANE', hierarchy: 6 }],
    buildingsSource: 'none', policyAtSite: [], parcels: [],
    existing: existing ? [{ footprintSqm: 240, heightM: 9.2, rings: [lot(8, 10, 16, 15)] }] : [],
    context,
  } as unknown as FeasibilityBundle;
};


for (const theme of ['flamingo', 'canary'] as const) {
  const b = town();
  const deck = renderFeasibilityDeck(b, meta, { theme });
  const pages = deck.html.match(/<section class="[^"]*"/g) ?? [];
  const spreads = deck.booklet?.html.match(/<section class="[^"]*"/g) ?? [];
  check(`${theme}: every page of the slides in the frame, the cover first`, pages.length > 10 && pages.every((p) => p.includes(' frame')) && pages[0].includes('cover frame'), pages.join(' '));
  check(`${theme}: the booklet a spread for every page, none in the frame, every one of them swapped in when it is imposed`,
    spreads.length === pages.length && spreads.every((p) => !p.includes(' frame')) && deck.booklet!.spreads.length === pages.length && deck.booklet!.spreads.every((n, i) => n === i), `${spreads.length} of ${pages.length}; ${deck.booklet?.spreads.join(',')}`);
  check(`${theme}: the slides' pages carry the header line`, (deck.html.match(/class="abs zrule" style="left:13mm;top:23.9mm;width:394mm"/g) ?? []).length === pages.length - 1);
  const cam = withTemplate(templateFor('feasibility', theme), () => bookCameraOf(b, theme));
  check(`${theme}: the town's camera in the figure's box, the site's middle across its middle, no lower than 70% down`,
    cam.box.x === 2 && cam.box.y === 7 && Math.abs(cam.box.w - (FRAME.figW - 4)) < 1e-6 && Math.abs(cam.box.h - 238.5) < 1e-6 && Math.abs(cam.anchor.x - (cam.box.x + cam.box.w / 2)) < 0.5 && cam.anchor.y <= cam.box.y + 0.7 * cam.box.h + 0.5, cam.why);
  check(`${theme}: the frame's camera no smaller than the booklet's for the same town`, cam.scale <= withLayout('spread', () => withTemplate(templateFor('feasibility', theme), () => bookCameraOf(b, theme))).scale, cam.why);
}

if (failures.length) {
  console.error(`slide frame: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('slide frame: every check passed');
