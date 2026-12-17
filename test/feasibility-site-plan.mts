/* The feasibility's first page draws the site report's own site plan (Z. 2026-12, of the plan there: "plan on second
 * page doesnt look right. use crop from site analysis layout instead"): the report's crop, the photograph in full
 * colour to the half page's edges, the cadastre in white, the site's outline with its boundary lengths and its
 * corner levels, what stands on it dashed with its storeys and height, the street names and numbers, the scale bar,
 * and "The site · 1:750" over it. A bundle from before the sharp photograph and the corner levels falls back to the
 * massing's photograph and writes no level; one with no photograph at all is drawn on paper, its lines grey and its
 * words black. The run's helpers that fetch for it are checked too: the window the photograph covers, and the levels
 * read off the contours. On a made-up site; nothing is fetched. The storeys on what stands are read against the
 * photograph under them as the page prints, in a browser: dark where the roof is pale (Maroubra Road's white metal
 * one lost them, and no outline may stand round words on a drawing); and a street the site fronts is named beside it
 * even where the middle of the stretch the panel shows has no room (Glanfield Street, Maroubra, went unnamed).
 *
 *   npx tsx test/feasibility-site-plan.mts
 */

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { renderFeasibilityDeck, type FeasibilityBundle } from '../src/render/feasibilitySheet.js';
import { sitePlanParts } from '../src/render/slides.js';
import { launch, inkOnPhotos } from '../src/render/pdf.js';
import { fitSitePanel, panelExtent, furnitureBox, panelProjector } from '../src/render/minimap.js';
import { withTemplate, templateFor, tpl } from '../src/render/template.js';
import { sitePlanExtent, cornerLevels } from '../src/pipeline.js';
import { lonLatToMercator, mercatorToLonLat, mercatorScaleFactor } from '../src/lib/geo.js';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

const failures: string[] = [];
// (the deck as it stands with nothing set in the working directory, whatever is set there)
process.env.UNIT_LIBRARY = '0';
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };

const ORIGIN = lonLatToMercator({ lon: 151.215, lat: -33.875 });
const K = mercatorScaleFactor(-33.875);
const ll = (xM: number, yM: number): [number, number] => { const p = mercatorToLonLat({ x: ORIGIN.x + xM * K, y: ORIGIN.y + yM * K }); return [p.lon, p.lat]; };
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)];

// A 70 × 90 m site of two lots, a street along its south (y = −10), the corner where the lots meet the street a
// corner of the boundary too, straight through: the report's crop of it is 1:750. No height of building is mapped, so
// the deck is the first page and the controls alone, and draws fast.
const site: [number, number][] = [ll(0, 0), ll(35, 0), ll(70, 0), ll(70, 90), ll(0, 90), ll(0, 0)];
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const panel = fitSitePanel([site], 210, 297), pe = panelExtent(panel);
const wide = { xmin: ORIGIN.x - 500 * K, ymin: ORIGIN.y - 500 * K, xmax: ORIGIN.x + 500 * K, ymax: ORIGIN.y + 500 * K };
const bundle = {
  address: 'test', siteAddress: 'TEST', generatedAt: '2026-12-06T00:00:00Z', lotDescription: 'Lot 1 DP 1; Lot 2 DP 1', siteAreaSqm: 6300, areaIsCadastral: true,
  controls: { zoneCode: 'R4', zonePurpose: 'High Density Residential', heritage: [] },
  siteRing: site, frontages: ['TEST STREET', 'TEST STREET', null, null, null], policyAtSite: [], kerbs: [], buildingsSource: 'osm',
  roads: [{ name: 'TEST STREET', hierarchy: 6, coords: [ll(-200, -10), ll(300, -10)] }],
  parcels: [
    { rings: [rect(0, 0, 35, 90)], numbers: ['6'] }, { rings: [rect(35, 0, 35, 90)], numbers: ['8'] },
    { rings: [rect(70, 0, 20, 90)], numbers: ['10'] }, { rings: [rect(-20, 0, 20, 90)], numbers: ['2', '4'] },
    { rings: [rect(0, 100, 70, 40)], numbers: ['9', '11'] },
  ],
  context: [{ rings: [rect(-16, 20, 12, 15)], heightM: 6.2, known: true }],
  existing: [{ footprintSqm: 400, heightM: 9.3, storeys: 3, rings: [rect(10, 20, 20, 20)] }, { footprintSqm: 150, heightM: 4.3, rings: [rect(45, 20, 10, 15)] }],
  aerial: { tiles: [{ file: 'feasibility-aerial_0_0.jpg', left: 0, top: 0, width: 1, height: 1 }], pxWidth: 3200, pxHeight: 3200, extent: wide },
  siteAerial: { tiles: [{ file: 'feasibility-site-aerial_0_0.jpg', left: 0, top: 0, width: 1, height: 1 }], pxWidth: 2300, pxHeight: 3250, extent: sitePlanExtent(site) },
  siteImagery: { block: 'SYDNEY', type: 'SydneyCon', date: '2021-01-22', resolutionCm: 7 },
  cornerRLs: { source: 'NSW Spatial Services', intervalM: 2, at: site.slice(0, -1).map(([lon, lat], i) => ({ lon, lat, rl: 21.04 + 0.5 * i })) },
} as unknown as FeasibilityBundle;

const first = (b: FeasibilityBundle, theme = 'flamingo') => renderFeasibilityDeck(b, meta, { theme }).slides[0];
const planOf = (html: string) => html.slice(html.indexOf('<clipPath id="plan-site-aerial"'));
const words = (svg: string) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*fill="([^"]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({ x: +m[1], y: +m[2], fill: m[3], text: m[4] }));

check('the report\'s crop of this site is 1:750', panel.scale === 750, String(panel.scale));
const ov = first(bundle), svg = planOf(ov.figureHtml), said = words(svg);
const site0 = withTemplate(templateFor('feasibility', 'flamingo'), () => tpl().site);

// the photograph: the sharp one, in full colour (no veil, no blend), placed by its window: a tenth wider than the page
check('the photograph: the sharp one, not the massing\'s', /<image href="data\/feasibility-site-aerial_0_0\.jpg"/.test(svg) && !/feasibility-aerial_0_0/.test(svg));
const img = /<image href="data\/feasibility-site-aerial_0_0\.jpg" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)?.slice(1).map(Number) ?? [];
check('…placed by its window, a margin past the page each way', img.length === 4 && Math.abs(img[0] + 10.5) < 0.05 && Math.abs(img[1] + 14.85) < 0.05 && Math.abs(img[2] - 231) < 0.05 && Math.abs(img[3] - 326.7) < 0.05, img.join(' '));
check('…in full colour, to the half page\'s edges', !/mix-blend-mode/.test(svg) && /<rect x="0" y="0" width="210" height="297"\/>/.test(svg));
// the cadastre in white hairlines, every lot
const cad = /<path d="([^"]+)" fill="none" stroke="#ffffff" stroke-width="0\.25" opacity="0\.85"\/>/.exec(svg)?.[1] ?? '';
check('the cadastre in white hairlines, every lot', (cad.match(/M/g) ?? []).length === 5, String((cad.match(/M/g) ?? []).length));
// the site's outline in the style's site ink
check('the site\'s outline in the style\'s site ink', new RegExp(`fill="${site0}" fill-opacity="0\\.08" stroke="${site0}" stroke-width="0\\.7"`).test(svg));
// the boundary lengths: each edge long enough to write on, its length from the ring, the corner where the lots meet a
// corner of the boundary too (two lengths along the street, not one)
const metres = (a: [number, number], b: [number, number]) => { const p = lonLatToMercator({ lon: a[0], lat: a[1] }), q = lonLatToMercator({ lon: b[0], lat: b[1] }); return Math.hypot(q.x - p.x, q.y - p.y) / mercatorScaleFactor(mercatorToLonLat(panel.center).lat); };
const edges = site.slice(0, -1).map((p, i) => metres(p, site[i + 1]).toFixed(2)).sort();
const lengths = said.filter((w) => /^\d+\.\d\d$/.test(w.text)).map((w) => w.text).sort();
check('the boundary lengths are the ring\'s edges, each once', lengths.join() === edges.join(), `${lengths.join()} against ${edges.join()}`);
check('…which are the site\'s: 35, 35, 90, 70 and 90 m', edges.join() === ['35.00', '35.00', '70.00', '90.00', '90.00'].join(), edges.join());
check('…upright along the edges, in white', said.filter((w) => /^\d+\.\d\d$/.test(w.text)).every((w) => w.fill === '#ffffff') && /transform="rotate\(-?90\.0 /.test(svg));
// the corner levels: at the four corners where the boundary turns, not at the one where the lots meet along the street
const rls = said.filter((w) => /^RL /.test(w.text)).map((w) => w.text).sort();
check('the corner levels at the four corners, as read', rls.join() === ['RL 21.0', 'RL 22.0', 'RL 22.5', 'RL 23.0'].join(), rls.join());
check('…each a dot in the site\'s ink', (svg.match(new RegExp(`r="0\\.55" fill="#ffffff" stroke="${site0}"`, 'g')) ?? []).length === 4);
// what stands on the site: dashed white, with its storeys and its height (estimated storeys marked as such)
check('what stands on the site dashed in white', /fill="none" stroke="#ffffff" stroke-width="0\.45" stroke-dasharray="1\.4,0\.8"/.test(svg));
check('…with its storeys and height', said.some((w) => w.text === '3 st · 9.3 m') && said.some((w) => w.text === '~1 st · 4.3 m'), said.map((w) => w.text).join(' | '));
// (white on the photograph as every word there, each asking for the page's near black where the roof under it is pale)
const storeyTags = [...svg.matchAll(/<text [^>]*>(?:~?\d+ st · [\d.]+ m)<\/text>/g)].map((m) => m[0]);
check('…each white, the near black asked for where its roof is pale', storeyTags.length === 2 && storeyTags.every((tg) => /fill="#ffffff"/.test(tg) && /data-pale-ink="#1c1c1c"/.test(tg)), storeyTags.join(' '));
check('…and no other word on the photograph asks for it', (svg.match(/data-pale-ink=/g) ?? []).length === 2);
// the street names and the street numbers, in white
check('the street\'s name along it, in white', said.some((w) => w.text === 'TEST STREET' && w.fill === '#ffffff'));
check('the lots\' numbers, a run of them ranged', ['6', '8', '10', '2–4', '9–11'].every((n) => said.some((w) => w.text === n && w.fill === '#ffffff')), said.map((w) => w.text).join(' | '));
// the scale bar and north point, and the name over the drawing
check('the scale bar and the north point', /<circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+" fill="none" stroke="#000000"/.test(svg) && /<text [^>]*>25 M<\/text>/.test(svg));
check('the name: "The site · 1:750"', /class="abs maplabel"[^>]*>The site · 1:750</.test(ov.figureHtml));
check('no zone, no height of building and no neighbour\'s building drawn on it', !/data-zone|HOB =|>NO\. /.test(svg) && !/stroke="#8c8c8c"/.test(svg));
// no word under the name or the scale bar, which would cover it (the name's box as the page pads it, 6 pt caps)
const nameBox = [7, 7, 8 + 'The site · 1:750'.length * 1.42 + 6, 13.5], fb = furnitureBox(panel, 'left');
const under = (b: number[]) => said.filter((w) => w.x > b[0] && w.x < b[2] && w.y > b[1] && w.y < b[3]).map((w) => w.text);
check('no word under the name over it', under(nameBox).length === 0, under(nameBox).join());
check('no word under the scale bar', under([fb.x0, fb.y0, fb.x1, fb.y1]).filter((t) => !/^(0|25 M)$/.test(t)).length === 0, under([fb.x0, fb.y0, fb.x1, fb.y1]).join());
// the key and the sources
const labels = (ov.legend ?? []).map((e) => e.label);
check('the key: the site and its lengths, the corner levels, what stands, the cadastre', labels.length === 4 && /^Site boundary \(digital cadastre\), lengths in metres$/.test(labels[0]) && /^Corner levels \(RL m AHD\) from 2 m contours$/.test(labels[1])
  && /^Existing buildings on site/.test(labels[2]) && /^Lot boundaries \(NSW cadastre\) and street numbers$/.test(labels[3]), labels.join(' | '));
check('…its zones gone with them', !labels.some((l) => /zone|Residential|kerb/i.test(l)));
check('the sources: the photograph and its capture, the cadastre not the survey, the contours', /NSW Imagery via SIX Maps \(Sydney block, captured 22 Jan 2021, 7 cm\)/.test(ov.sources ?? '')
  && /from the digital cadastre, not a survey/.test(ov.sources ?? '') && /2 m contours \(NSW Spatial Services\)/.test(ov.sources ?? ''), ov.sources ?? '');
check('the page writes no unit type code', !/\bUT\d/.test(ov.figureHtml + (ov.sources ?? '') + labels.join()));

// a bundle from before the sharp photograph and the corner levels: the massing's photograph, placed by its window; no level
{
  const { siteAerial: _a, siteImagery: _i, cornerRLs: _c, ...older } = bundle as unknown as Record<string, unknown>;
  const o = first(older as unknown as FeasibilityBundle), osvg = planOf(o.figureHtml);
  const k = 210 / (pe.xmax - pe.xmin);
  const at = /<image href="data\/feasibility-aerial_0_0\.jpg" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)"/.exec(osvg)?.slice(1).map(Number) ?? [];
  check('older bundle: the massing\'s photograph, placed by its window', at.length === 3 && Math.abs(at[0] - (wide.xmin - pe.xmin) * k) < 0.05 && Math.abs(at[2] - (wide.xmax - wide.xmin) * k) < 0.05, at.join(' '));
  check('older bundle: no corner level, and the key does not promise one', !/>RL /.test(osvg) && !(o.legend ?? []).some((e) => /Corner levels/.test(e.label)));
  check('older bundle: the boundary lengths and the numbers still', words(osvg).filter((w) => /^\d+\.\d\d$/.test(w.text)).length === 5 && words(osvg).some((w) => w.text === '2–4'));
  check('older bundle: the sources name the photograph without a capture it does not know', /NSW Imagery via SIX Maps\./.test(o.sources ?? '') && !/captured/.test(o.sources ?? '') && !/contours/.test(o.sources ?? ''), o.sources ?? '');
  // a sharp photograph that does not cover the crop asked for (FEASIBILITY_SITE_SCALE wider than it was fetched for) gives way to the wider one
  process.env.FEASIBILITY_SITE_SCALE = '2000';
  const asked = first(bundle);
  delete process.env.FEASIBILITY_SITE_SCALE;
  check('a crop asked for wider than the sharp photograph is drawn on the wider one, at its scale', /feasibility-aerial_0_0\.jpg/.test(planOf(asked.figureHtml)) && !/feasibility-site-aerial/.test(planOf(asked.figureHtml)) && /The site · 1:2 000</.test(asked.figureHtml));
}

// no photograph at all: on paper, the cadastre and the buildings in grey lines, the words black, nothing white on white
{
  const { siteAerial: _a, siteImagery: _i, aerial: _b, ...bare } = bundle as unknown as Record<string, unknown>;
  const p = first(bare as unknown as FeasibilityBundle), psvg = planOf(p.figureHtml), pw = words(psvg);
  check('no photograph: no image, and no note over the plan', !/<image /.test(psvg) && !/did not answer/.test(psvg));
  check('no photograph: the cadastre in grey hairlines, the buildings round about in a grey line', /fill="none" stroke="#ababab" stroke-width="0\.2"/.test(psvg) && /fill="none" stroke="#8c8c8c" stroke-width="0\.3"/.test(psvg) && !/stroke="#ffffff" stroke-width="0\.25"/.test(psvg));
  check('no photograph: what stands on the site dashed in grey', /fill="none" stroke="#5c5c5c" stroke-width="0\.45" stroke-dasharray="1\.4,0\.8"/.test(psvg));
  check('no photograph: every word black, none white', pw.length > 10 && pw.every((w) => w.fill === '#1a1a1a' || w.fill === '#000000'), [...new Set(pw.map((w) => w.fill))].join());
  check('no photograph: no word asks for a darker ink, being black already', !/data-pale-ink=/.test(psvg));
  check('no photograph: the lengths, the levels and the numbers still', pw.filter((w) => /^\d+\.\d\d$/.test(w.text)).length === 5 && pw.filter((w) => /^RL /.test(w.text)).length === 4 && pw.some((w) => w.text === '9–11'));
  check('no photograph: the key keys the paper\'s lines', (p.legend ?? []).some((e) => e.label === 'Neighbours' && /stroke="#8c8c8c"/.test(e.swatch)) && (p.legend ?? []).some((e) => /^Lot boundaries/.test(e.label) && /stroke="#ababab"/.test(e.swatch)));
  check('no photograph: the sources name none', !/Aerial photograph|NSW Imagery/.test(p.sources ?? ''), p.sources ?? '');
}

// every style draws it, the outline in its own site ink
for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
  const s = planOf(first(bundle, theme).figureHtml), ink = withTemplate(templateFor('feasibility', theme), () => tpl().site);
  check(`${theme}: the photograph, the lengths and the outline in its site ink`, /feasibility-site-aerial/.test(s) && words(s).filter((w) => /^\d+\.\d\d$/.test(w.text)).length === 5 && new RegExp(`stroke="${ink}" stroke-width="0\\.7"`).test(s), theme);
}

// the drawing is the site report's: with no photograph and no paper asked for, its note in the corner and its lines still white
{
  const parts = withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: null, lots: [rect(0, 0, 35, 90)], siteRings: [site], outline: [site], onSite: [], roads: [], numbers: [] }).parts.join(''));
  check('the report\'s plan without a photograph: its note, its lines white', /did not answer/.test(parts) && /stroke="#ffffff" stroke-width="0\.25" opacity="0\.85"/.test(parts));
  const plain = withTemplate(templateFor('slides', 'heron'), () => sitePlanParts({ panel, aerial: null, lots: [], siteRings: [site], outline: [site], onSite: [], roads: [], numbers: [] }).parts.join(''));
  check('…and in black and white alone, the site white under its dash-dot line', /stroke="#ffffff" stroke-width="1\.9"/.test(plain) && /stroke-dasharray="3\.2 1\.1 0\.7 1\.1"/.test(plain));
}

// a street the site fronts is named beside it, even where the middle of what the panel shows of it has no room: the
// stretch nearest the site first, then on along it (Glanfield Street, along Maroubra's north, went unnamed where its
// one try, the middle, held the boundary lengths and the corner levels)
{
  const north = { name: 'NORTH STREET', hierarchy: 6, coords: [ll(-200, 100), ll(300, 100)] };
  // (the site fronts it, as the bundle's frontages say: only a road the site fronts is named beside it)
  const plan = (keepOut: { x: number; y: number; w: number; h: number }[]) => withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: null, noPhoto: 'paper', lots: [], siteRings: [site], outline: [site], onSite: [], roads: [north as never], fronts: ['NORTH STREET'], numbers: [], keepOut }).parts.join(''));
  const named = (svg: string) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" transform="rotate\(([-\d.]+)[^>]*>NORTH STREET<\/text>/g)].map((m) => ({ x: +m[1], y: +m[2], rot: +m[3] }));
  const proj = panelProjector(panel), mmPerM = 1000 / panel.scale;
  const [sx0, sy0] = proj(...ll(0, 90)), [sx1] = proj(...ll(70, 90));
  const free = named(plan([]));
  check('a street along the site: named once, beside the site', free.length === 1 && free[0].x > sx0 && free[0].x < sx1 && Math.abs(free[0].y - sy0) < 12 * mmPerM, JSON.stringify(free));
  // the place it took blocked, and the whole stretch along the site's middle with it, as the boundary lengths and levels block it
  const block = { x: (sx0 + sx1) / 2, y: free[0]?.y ?? 0, w: (sx1 - sx0) * 0.6, h: 6 };
  const moved = named(plan([block]));
  check('…its middle taken, named all the same, still beside the site and clear of what took it', moved.length === 1 && Math.abs(moved[0].y - sy0) < 12 * mmPerM && moved[0].x > sx0 - 30 * mmPerM && moved[0].x < sx1 + 30 * mmPerM
    && Math.abs(moved[0].x - block.x) > block.w / 2, JSON.stringify(moved));
  // a street running up the panel: its name kept inside the panel, top to bottom, at its angle
  const upName = { name: 'SIDE STREET', hierarchy: 6, coords: [ll(85, -600), ll(85, 600)] };
  const up = withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: null, noPhoto: 'paper', lots: [], siteRings: [site], outline: [site], onSite: [], roads: [upName as never], numbers: [] }).parts.join(''));
  const upAt = /<text x="([-\d.]+)" y="([-\d.]+)" transform="rotate\(([-\d.]+)[^>]*>SIDE STREET<\/text>/.exec(up)?.slice(1).map(Number) ?? [];
  const half = ('SIDE STREET'.length * 2.117 * 0.62) / 2;
  check('a street running up the panel: named along it, its name inside the panel', upAt.length === 3 && Math.abs(Math.abs(upAt[2]) - 90) < 2 && upAt[1] - half > 1 && upAt[1] + half < panel.hMm - 1, upAt.join(' '));
  // Along a frontage every point is about as near the site as the nearest, and the one nearest the road's middle is
  // taken: the nearest alone, a hair nearer at one end of the frontage, put Mary Street's name at Lidcombe on the
  // zig-zags painted on the road. A street that ends 10 m short of the site's east corner: the middle of what the panel
  // shows of it is 10 m in from the west corner, and its name is there, not at either end of the frontage.
  const short = { name: 'NORTH STREET', hierarchy: 6, coords: [ll(-200, 100), ll(60, 100)] };
  const shortAt = named(withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: null, noPhoto: 'paper', lots: [], siteRings: [site], outline: [site], onSite: [], roads: [short as never], fronts: ['NORTH STREET'], numbers: [] }).parts.join('')));
  const inset = 4, west = Math.max(proj(...ll(-200, 100))[0], inset), eastEnd = proj(...ll(60, 100))[0];
  check('a frontage: of its points about as near the site, the one nearest the road\'s middle', shortAt.length === 1 && Math.abs(shortAt[0].y - sy0) < 12 * mmPerM && Math.abs(shortAt[0].x - (west + eastEnd) / 2) < 2 * mmPerM
    && shortAt[0].x > sx0 && shortAt[0].x < sx1, `${JSON.stringify(shortAt)} against ${((west + eastEnd) / 2).toFixed(1)}`);
  // A road the site does not front keeps the place it always had, the middle of what the panel shows of it, though it
  // comes within 30 m of the site: Lee Street at Lidcombe was taken for a frontage and named at its nearest to the site,
  // the panel's bottom-left corner, crossed by a lot line. A street that runs down the panel's west side, slanting in
  // towards the site, 16 to 25 m off its west boundary, and stops 21 m short of its south-west corner; named beside the
  // site, at its nearest, only where the bundle says the site fronts it.
  const side = { name: 'CORNER STREET', hierarchy: 6, coords: [ll(-40, 300), ll(-15, -15)] };
  const sideAt = (fronts: string[]) => [...withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: null, noPhoto: 'paper', lots: [], siteRings: [site], outline: [site], onSite: [], roads: [side as never], fronts, numbers: [] }).parts.join(''))
    .matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" transform="rotate\(([-\d.]+)[^>]*>CORNER STREET<\/text>/g)].map((m) => ({ x: +m[1], y: +m[2] }));
  // (the middle of what the panel shows of it, by its length: from where it enters the panel's inset edge to its end)
  const [ax, ay] = proj(...ll(-40, 300)), [bx, by] = proj(...ll(-15, -15));
  const enter = Math.max(...[inset - ax, panel.wMm - inset - ax].map((v) => v / (bx - ax)).filter((t) => t >= 0 && t <= 1).concat([(inset - ay) / (by - ay)].filter((t) => t >= 0 && t <= 1)), 0);
  const middle = [ax + (bx - ax) * (enter + 1) / 2, ay + (by - ay) * (enter + 1) / 2], corner = proj(...ll(0, 0));
  const notFronted = sideAt([]), fronted = sideAt(['CORNER STREET']);
  check('a road the site does not front, within 30 m of it: named at the middle of what the panel shows of it', notFronted.length === 1 && Math.hypot(notFronted[0].x - middle[0], notFronted[0].y - middle[1]) < 2.5,
    `${JSON.stringify(notFronted)} against ${middle.map((v) => v.toFixed(1)).join(',')}`);
  // (its nearest to the site 16 m from the corner: fronted, its name's middle within 30 m of the corner; not, more than 50 m off)
  const fromCorner = (q?: { x: number; y: number }) => (q ? Math.hypot(q.x - corner[0], q.y - corner[1]) / mmPerM : NaN);
  check('…and beside the site where the site fronts it', fronted.length === 1 && fromCorner(fronted[0]) < 30 && fromCorner(notFronted[0]) > 50,
    `fronted ${fromCorner(fronted[0]).toFixed(1)} m from the corner, not fronted ${fromCorner(notFronted[0]).toFixed(1)} m`);
}

// the run's helpers: the photograph's window covers the crop (and 1:750's where the crop is tighter), with a margin
{
  const e = sitePlanExtent(site);
  check('the photograph\'s window: the crop and a tenth again', Math.abs((e.xmax - e.xmin) / (pe.xmax - pe.xmin) - 1.1) < 1e-9 && Math.abs((e.ymax - e.ymin) / (pe.ymax - pe.ymin) - 1.1) < 1e-9);
  const small = rect(0, 0, 12, 20), sp = panelExtent(fitSitePanel([small], 210, 297)), se = sitePlanExtent(small);
  check('…never tighter than 1:750, so a crop asked for at it is covered', fitSitePanel([small], 210, 297).scale < 750 && (se.xmax - se.xmin) > 2.5 * (sp.xmax - sp.xmin), `${fitSitePanel([small], 210, 297).scale}`);
  // the levels off the contours: a slope rising a metre every 10 m northward, contours every 2 m
  const lines = [0, 10, 20, 30, 40, 50].map((z) => ({ elevation: 20 + z / 5, coords: [ll(-100, z * 2), ll(200, z * 2)] }));
  const lv = cornerLevels(site, { lines, intervalM: 2, source: 'NSW Spatial Services' });
  check('the corner levels read off the contours: one a corner, the ring\'s closing point not twice', !!lv && lv.at.length === 5 && lv.source === 'NSW Spatial Services' && lv.intervalM === 2, JSON.stringify(lv?.at.length));
  check('…each where the contours put it', !!lv && Math.abs(lv.at[0].rl - 20) < 0.05 && Math.abs(lv.at[3].rl - 29) < 0.05, lv?.at.map((c) => c.rl.toFixed(2)).join());
  check('…and none where no contour reaches', cornerLevels(site, { lines: [], intervalM: 2, source: 'x' }) === undefined);
}

// the storeys read against the photograph as the page prints: a house on a white roof (the left of the photograph)
// takes the page's near black, one on a dark roof (its right) stays white; each says the ground it read
{
  const png = (w: number, h: number, [r, g, b]: number[]) => {
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
      const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
      const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
      return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
  };
  const dir = mkdtempSync(join(tmpdir(), 'site-plan-ink-'));
  try {
    mkdirSync(join(dir, 'data'));
    writeFileSync(join(dir, 'data', 'pale.png'), png(32, 32, [236, 236, 232]));
    writeFileSync(join(dir, 'data', 'dark.png'), png(32, 32, [92, 64, 52]));
    // (the site's middle is the panel's: the photograph's left half under the west house, its right half under the east one)
    const onSite = [{ rings: [rect(10, 20, 20, 20)], at: ll(20, 30), label: '~1 st · 4 m' }, { rings: [rect(45, 20, 10, 15)], at: ll(50, 27.5), label: '~3 st · 10.4 m' }];
    const parts = withTemplate(templateFor('slides', 'flamingo'), () => sitePlanParts({ panel, aerial: { tiles: [{ file: 'pale.png', left: 0, top: 0, width: 0.5, height: 1 }, { file: 'dark.png', left: 0.5, top: 0, width: 0.5, height: 1 }] }, lots: [], siteRings: [site], outline: [site], onSite, roads: [], numbers: [] }).parts.join(''));
    const html = join(dir, 'plan.html');
    writeFileSync(html, `<!DOCTYPE html><html><head><style>body { margin: 0 }</style></head><body><svg width="210mm" height="297mm" viewBox="0 0 210 297" font-family="sans-serif">${parts}</svg></body></html>`);
    const browser = await launch();
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
      await inkOnPhotos(page, html);
      const read = await page.evaluate(() => [...document.querySelectorAll('text[data-pale-ink]')].map((el) => ({ text: el.textContent ?? '', fill: el.getAttribute('fill'), ground: Number(el.getAttribute('data-pale-ground')) })));
      const west = read.find((r) => r.text === '~1 st · 4 m'), east = read.find((r) => r.text === '~3 st · 10.4 m');
      check('as it prints: the storeys on a white roof in the page\'s near black', !!west && west.fill === '#1c1c1c' && west.ground > 0.75, JSON.stringify(west));
      check('as it prints: the storeys on a dark roof still white', !!east && east.fill === '#ffffff' && east.ground < 0.1, JSON.stringify(east));
    } finally { await browser.close(); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (failures.length) { console.error(`feasibility site plan: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('feasibility site plan: the site report\'s plan on the first page, and its fallbacks; all checks pass');
