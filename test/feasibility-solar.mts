/* The feasibility's solar analysis: every path's apartments and their sun on one spread, the facades unfolded
 * (src/render/feasibilitySolar.ts). On made-up lots: a row a path that holds apartments, what stands first, its
 * facades alone (it is not apartments); each cell in the band of its hours; the figures pathSun's; the ADG's marks
 * right at 70% and 15%; one scale for the page, a long strip wrapped rather than shrunk; several buildings a strip
 * each. Nothing here asks a network.
 *
 *   npx tsx test/feasibility-solar.mts
 */

import { feasibilityStudy, pathsOf, deckOrder, pathSun, hasHomes, renderFeasibilityDeck, comparedPaths, pathLook, pathDash, siteLineInk, type FeasibilityBundle, type ComparedId } from '../src/render/feasibilitySheet.js';
import { solarAnalysisSlide, solarStrips, stripLines, solarScale, adgMarks, pathInks, facadeShare, keyNumbers, type SolarEntry, type SolarStrip } from '../src/render/feasibilitySolar.js';
import { bandOf, sunBands } from '../src/render/facadeElevation.js';
import { INK } from '../src/render/atlasKit.js';
import { withTemplate, templateFor } from '../src/render/template.js';
import { facadeSun } from '../src/lib/solarAccess.js';
import { storeyLevels, type FeasibilityResult, type XY } from '../src/lib/feasibility.js';

const failures: string[] = [];
// (the typical floors planned the same way whatever stands in the working directory)
process.env.UNIT_LIBRARY = '0';
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };

// A 40 × 50 m R4 lot whose ratio (1.5) stops the building below its height (22 m), a twelve-storey building on it:
// what stands, rebuilt to what stands, within the controls, reshaped, the bonus and the envelope to the height.
const ringLL: [number, number][] = [[151.2, -33.9], [151.20043, -33.9], [151.20043, -33.89955], [151.2, -33.89955], [151.2, -33.9]];
const inner = [[151.20005, -33.89995], [151.20038, -33.89995], [151.20038, -33.8996], [151.20005, -33.8996], [151.20005, -33.89995]];
const bundle: FeasibilityBundle = {
  address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true,
  siteAreaSqm: 2000, controls: { zoneCode: 'R4', maxHeightM: 22, fsr: 1.5, heritage: [] },
  siteRing: ringLL, frontages: ['TEST ST', null, null, null], roads: [], context: [], buildingsSource: 'none', policyAtSite: [],
  existing: [{ footprintSqm: 1060, heightM: 37.2, rings: [inner] }],
};
const s = feasibilityStudy(bundle);
const order = deckOrder(bundle, s, pathsOf(bundle, s));
const entries: SolarEntry[] = order.paths;
const homes = entries.filter((e) => e.test && hasHomes(e.test.ps));
// (the rows: what stands, its facades alone, then every path that holds apartments)
const drawn = entries.filter((e) => e.test && (hasHomes(e.test.ps) || e.p.sc.id === 'standsToday'));
const slideIn = (theme: string, es: SolarEntry[] = entries) => withTemplate(templateFor('feasibility', theme), () => solarAnalysisSlide(bundle, s, es, 30, 31));
const flamingo = slideIn('flamingo');
const html = flamingo.figureHtml;

// (this asserted what stands was among the paths with apartments: it was counted as the flats its floor area would
// hold, four in three houses, and marked against 4A. What stands is not apartments: its sun is its facades'.)
check('the made-up deck has paths with apartments to test, what stands not among them', homes.length >= 4 && !homes.some((e) => e.p.sc.id === 'standsToday')
  && drawn[0]?.p.sc.id === 'standsToday' && pathSun(bundle, s, 'standsToday')?.apartments === undefined && (pathSun(bundle, s, 'standsToday')?.facades.length ?? 0) > 0, homes.map((e) => e.p.sc.id).join(','));
check('the page: its id, its title, the whole spread', flamingo.id === '30_solar_analysis' && flamingo.title === 'Solar analysis' && flamingo.full === true, flamingo.id);

// ---- a row a path with apartments, in the deck's order -------------------------------------------------------
{
  const rows = [...html.matchAll(/data-solar-row="([a-zA-Z]+)"/g)].map((m) => m[1]);
  const strips = [...html.matchAll(/data-solar-strips="([a-z_]+)"/g)].map((m) => m[1]);
  check('one row for each path with apartments, in the deck\'s order, what stands first', rows.join(',') === ['standsToday', ...homes.map((e) => e.p.sc.id)].join(','), `${rows.join(',')} against ${homes.map((e) => e.p.sc.id).join(',')}`);
  check('and one drawing of its facades each', strips.length === rows.length, `${strips.length} drawings`);
  // a path with no apartments has no row: what stands as shops, its sun not tested
  const noHomes = entries.map((e) => (e.test && e.p.sc.id === 'envelopeToHeight' ? { ...e, test: { ...e.test, ps: { ...e.test.ps, apartments: { ...e.test.ps.apartments!, total: 0, meeting: 0, none: 0 } } } } : e));
  const fewer = withTemplate(templateFor('feasibility', 'flamingo'), () => solarAnalysisSlide(bundle, s, noHomes, 30, 31)).figureHtml;
  check('a path with no apartments to test has no row', !/data-solar-row="envelopeToHeight"/.test(fewer) && (fewer.match(/data-solar-row=/g) ?? []).length === rows.length - 1);
}

// ---- each cell in the band of its hours ---------------------------------------------------------------------
for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
  const h = slideIn(theme).figureHtml;
  const cells = [...h.matchAll(/<rect data-h="([^"]+)" x="[-\d.]+" y="[-\d.]+" width="([\d.]+)" height="([\d.]+)" fill="(#[0-9a-fA-F]{6})"/g)].map((m) => ({ h: m[1], w: Number(m[2]), ht: Number(m[3]), fill: m[4] }));
  const wrong = withTemplate(templateFor('feasibility', theme), () => cells.filter((c) => (c.h === 'blank' ? c.fill !== '#d9d9d6' : c.fill.toLowerCase() !== bandOf(Number(c.h)).fill.toLowerCase())));
  check(`${theme}: every cell of every strip in the band of its hours`, cells.length > 100 && wrong.length === 0, `${cells.length} cells; ${wrong.slice(0, 3).map((c) => `${c.h} h in ${c.fill}`).join(', ')}`);
  // every cell of every face the strips place is drawn
  const placed = drawn.reduce((t, e) => t + solarStrips(e.test!.ps.y, e.test!.ps.facades).strips.reduce((u, st) => u + st.placed.reduce((v, p) => v + p.face.cells.length, 0), 0), 0);
  check(`${theme}: every cell of every face is drawn`, cells.length >= placed, `${cells.length} drawn of ${placed}`);
  // the key is the bands in the style's colours
  const key = withTemplate(templateFor('feasibility', theme), () => sunBands().map((b) => b.fill));
  check(`${theme}: the key is the style's bands of hours`, key.every((f) => h.includes(`fill="${f}"`)));
}

// ---- the figures are pathSun's ------------------------------------------------------------------------------
{
  const rowOf = (id: string) => new RegExp(`data-solar-row="${id}" data-ink="[^"]+" data-total="(\\d+)" data-meeting="(\\d+)" data-none="(\\d+)"(?: data-future-meeting="(\\d+)" data-future-none="(\\d+)")?`).exec(html);
  for (const e of homes) {
    const ap = pathSun(bundle, s, e.p.sc.id)!.apartments!, m = rowOf(e.p.sc.id);
    check(`${e.p.sc.id}: the apartments, those with the hours and those with none are pathSun's`, !!m && Number(m[1]) === ap.total && Number(m[2]) === ap.meeting && Number(m[3]) === ap.none, `${m?.slice(1, 4).join('/')} against ${ap.total}/${ap.meeting}/${ap.none}`);
    check(`${e.p.sc.id}: built out, pathSun's too`, !!m && (ap.future ? Number(m[4]) === ap.future.meeting && Number(m[5]) === ap.future.none : m[4] === undefined), `${m?.[4]}/${m?.[5]}`);
    check(`${e.p.sc.id}: written as the page reads them`, html.includes(`${ap.meeting} of ${ap.total} with 2 h or more`) && html.includes(`${ap.none} of ${ap.total} with none`));
  }
  // what stands: its facades and their share with the hours, no apartments and no ADG 4A mark; named by the storeys and
  // the height pages 01 and 03 give it (twelve storeys, 37.2 m), not the study's model of it
  const standsRow = new RegExp('data-solar-row="standsToday"[^>]*>([\\s\\S]*?)(?=data-solar-row=|$)').exec(html);
  check('what stands: its facades alone, no apartment count and no 4A mark', !!standsRow && !/data-total=/.test(standsRow[0].split('>')[0]) && !/data-mark=/.test(standsRow[1]) && /not apartments/.test(standsRow[1]) && /of its windowed walls/.test(standsRow[1]), standsRow?.[0].slice(0, 200));
  const standsName = /data-solar-name="stands_today"[\s\S]*?<div style="font-size:6pt[^>]*>([^<]*)</.exec(html)?.[1] ?? '';
  check('what stands: named by the storeys and the height pages 01 and 03 give it', /^~12 storeys, 37\.2m · page \d\d$/.test(standsName), standsName);
  // the facade's share with the hours, by area, its windowed walls alone
  const e = homes.find((x) => x.p.sc.id === 'withinControls')!, ps = e.test!.ps;
  const z = storeyLevels(ps.y);
  let all = 0, ok = 0;
  for (const f of ps.facades) if (!f.blank) for (const c of f.cells) { const a = (c.t1 - c.t0) * f.lengthM * (z.top(c.storey) - z.bottom(c.storey)); all += a; if (c.hours >= 2) ok += a; }
  check('the facade\'s share is its windowed walls\' area with 2 h or more', near(facadeShare(ps.y, ps.facades, 2), ok / all, 1e-9) && new RegExp(`data-solar-row="withinControls"[^>]*data-share="${facadeShare(ps.y, ps.facades, 2, solarStrips(ps.y, ps.facades).internal).toFixed(4)}"`).test(html));
}

// ---- the ADG's marks, right at the thresholds -----------------------------------------------------------------
{
  check('4A-1: 70% exactly meets it, one fewer does not', adgMarks(10, 7, 0).sun && !adgMarks(10, 6, 0).sun && adgMarks(20, 14, 0).sun && !adgMarks(20, 13, 0).sun && adgMarks(100, 70, 0).sun && !adgMarks(100, 69, 0).sun);
  check('4A-2: 15% exactly meets it, one more does not', adgMarks(20, 20, 3).noSun && !adgMarks(20, 20, 4).noSun && adgMarks(100, 100, 15).noSun && !adgMarks(100, 100, 16).noSun);
  check('no apartments, nothing met', !adgMarks(0, 0, 0).sun && !adgMarks(0, 0, 0).noSun);
  // on the page: one path at exactly 70% and 15%, another one apartment short of each
  const at = (id: string, meeting: number, none: number) => (e: SolarEntry): SolarEntry => (e.test && e.p.sc.id === id ? { ...e, test: { ...e.test, ps: { ...e.test.ps, apartments: { ...e.test.ps.apartments!, total: 20, meeting, none, future: undefined } } } } : e);
  const es = entries.map(at('withinControls', 14, 3)).map(at('reshaped', 13, 4));
  const h = slideIn('flamingo', es).figureHtml;
  const marks = (id: string) => { const row = new RegExp(`data-solar-row="${id}"[\\s\\S]*?(?=data-solar-row=|$)`).exec(h)?.[0] ?? ''; return [...row.matchAll(/data-mark="(4A-[12])" data-ok="([01])"/g)].map((m) => `${m[1]}:${m[2]}`).join(' '); };
  check('the page: 14 of 20 with the hours and 3 of 20 with none, a tick each', marks('withinControls') === '4A-1:1 4A-2:1', marks('withinControls'));
  check('the page: 13 of 20 and 4 of 20, a cross each', marks('reshaped') === '4A-1:0 4A-2:0', marks('reshaped'));
  const says = /data-solar-says="2"[^>]*>([^<]*)</.exec(h)?.[1] ?? '';
  // (the paths short of a test are named together, in one sentence each test)
  const short1 = says.split('. ').find((t) => /short of 4A-1's 70%/.test(t)) ?? '', short2 = says.split('. ').find((t) => /more than 4A-2's 15% with no sun/.test(t)) ?? '';
  check('what it says: the path at the thresholds meets both', /^Within the controls meets ADG 4A-1 and 4A-2\./.test(says) && !/within the controls/i.test(short1) && !/within the controls/i.test(short2), says);
  check('what it says: what stands, not apartments, is not in it', !/what stands/i.test(says.replace(/rebuilt to what stands/gi, '')), says);
  check('what it says: the path an apartment short is named short of each, with its share', /reshaped to comply/i.test(short1) && /65%/.test(short1) && /reshaped to comply/i.test(short2) && /20%/.test(short2), says);
  // and every other row of the made-up deck marked as its own counts have it
  check('every row\'s marks are its own counts\'', homes.filter((e) => e.p.sc.id !== 'withinControls' && e.p.sc.id !== 'reshaped').every((e) => { const ap = e.test!.ps.apartments!; return marks(e.p.sc.id) === `4A-1:${ap.meeting >= 0.7 * ap.total ? 1 : 0} 4A-2:${ap.none <= 0.15 * ap.total ? 1 : 0}`; }));
}

// ---- of two paths, one gives more than the other: no "most" and "fewest" ------------------------------------------
{
  const two = entries.filter((e) => e.p.sc.id === 'standsToday' || e.p.sc.id === 'withinControls' || e.p.sc.id === 'envelopeToHeight');
  const at = (id: string, meeting: number) => (e: SolarEntry): SolarEntry => (e.test && e.p.sc.id === id ? { ...e, test: { ...e.test, ps: { ...e.test.ps, apartments: { ...e.test.ps.apartments!, total: 20, meeting, none: 0, future: undefined } } } } : e);
  const sayOf = (es: SolarEntry[]) => /data-solar-says="2"[^>]*>([^<]*)</.exec(slideIn('flamingo', es).figureHtml)?.[1] ?? '';
  const apart = sayOf(two.map(at('withinControls', 18)).map(at('envelopeToHeight', 15)));
  check('two paths: both meet, the one gives more than the other', /^Both paths meet ADG 4A-1 and 4A-2/.test(apart) && /Within the controls gives more of its apartments the hours \(90%\) than envelope to the height \(75%\)\./i.test(apart) && !/\b(most|fewest|every path)\b/i.test(apart), apart);
  const same = sayOf(two.map(at('withinControls', 18)).map(at('envelopeToHeight', 18)));
  check('two paths alike: both give the same share', /Both paths give 90% of their apartments the hours\./.test(same) && !/\bevery path\b/i.test(same), same);
}

// ---- one scale for the page ---------------------------------------------------------------------------------
{
  const scales = [...html.matchAll(/data-solar-strips="[a-z_]+" data-scale="(\d+)"/g)].map((m) => Number(m[1]));
  const scale = scales[0], k = 1000 / scale;
  check('every strip on the page at one scale', scales.length > 0 && scales.every((v) => v === scale), scales.join(','));
  check('the scale written where the strips are, and in the note', html.includes(`storey by storey · 1:${scale.toLocaleString('en-AU').replace(',', ' ')}`) && html.includes(`Every strip at 1:${scale.toLocaleString('en-AU').replace(',', ' ')}.`));
  // every storey of every row as high on the page: 3.1 m at the scale
  const heights = [...html.matchAll(/<rect data-h="[^"]+" x="[-\d.]+" y="[-\d.]+" width="[\d.]+" height="([\d.]+)"/g)].map((m) => Number(m[1]));
  check('a storey as high in every row: one scale, drawn', heights.length > 0 && heights.every((v) => near(v, 3.1 * k, 0.011)), `${[...new Set(heights)].slice(0, 5).join(',')} against ${(3.1 * k).toFixed(2)}`);
  // the scale is the largest at which the rows fit: six rows of a 150 m strip 31 m high take 1:1 250, not 1:1 000
  const strip = (lengthM: number, topM: number, folds: number[]): SolarStrip => ({ placed: [], lengthM, topM, courtyard: false, start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, folds, footprint: [] });
  const six = Array.from({ length: 6 }, () => ({ strips: [strip(150, 31, [0, 20, 75, 95, 150])] }));
  check('six tall rows: the largest scale at which they fit', solarScale(six).scale === 1250, String(solarScale(six).scale));
  check('three low rows: a larger one', solarScale(six.slice(0, 3).map(() => ({ strips: [strip(60, 9.3, [0, 15, 30, 45, 60])] }))).scale === 500);
  // a strip longer than a line wraps at a fold, at the page's scale, rather than shrinking
  const long = stripLines([strip(300, 10, [0, 40, 80, 120, 160, 200, 240, 280, 300])], 1, 153);
  check('a long strip wraps onto lines at its folds', long.length === 2 && long[0].segs[0].from === 0 && long[0].segs[0].to === 120 && long[1].segs[0].from === 120 && long[1].segs[0].to === 240 || (long.length === 3 && long[0].segs[0].to === 120 && long[1].segs[0].to === 240 && long[2].segs[0].to === 300),
    JSON.stringify(long.map((l) => l.segs.map((g) => [g.from, g.to]))));
  check('every piece of it within the line, at the scale', long.every((l) => l.segs.every((g) => g.x + (g.to - g.from) * 1 <= 153 + 1e-6)) && long.flatMap((l) => l.segs).reduce((t, g) => t + g.to - g.from, 0) === 300);
  const two = stripLines([strip(60, 10, [0, 30, 60]), strip(60, 10, [0, 30, 60]), strip(60, 10, [0, 30, 60])], 1, 153);
  check('buildings side by side while they fit, the next on a line of its own', two.length === 2 && two[0].segs.length === 2 && two[1].segs.length === 1, JSON.stringify(two.map((l) => l.segs.length)));
  const face = stripLines([strip(400, 10, [0, 400])], 1, 153);
  check('a face longer than a line is cut where the line ends', face.length === 3 && face[0].segs[0].to === 153 && face[2].segs[0].to === 400, JSON.stringify(face.map((l) => l.segs.map((g) => [g.from, g.to]))));
}

// ---- several buildings, a strip each; a wall against another part counts as blank ------------------------------
{
  const y0 = (s.reshaped?.y ?? s.base) as FeasibilityResult;
  const rect = (x0: number, y: number, w: number, h: number): XY[] => [{ x: x0, y }, { x: x0 + w, y }, { x: x0 + w, y: y + h }, { x: x0, y: y + h }];
  const tier = (plate: XY[], from: number, to: number) => ({ ...y0.tiers[0], from, to, plate: [plate], envelope: [plate], windowless: undefined });
  // two four-storey bars 20 × 12 m, 10 m apart, and a two-storey link between them touching both
  const y: FeasibilityResult = { ...y0, storeys: 4, tiers: [tier(rect(0, 0, 20, 12), 1, 4), tier(rect(30, 0, 20, 12), 1, 4), tier(rect(20, 0, 10, 12), 1, 2)] };
  const ring = rect(-10, -10, 70, 40);
  const faces = facadeSun(y, { context: [], lat: -33.9, lon: 151.2, boundary: ring, blank: ring.map(() => false) });
  const { strips, internal } = solarStrips(y, faces);
  check('three buildings on the ground, three strips', strips.length === 3, String(strips.length));
  check('each strip its own building\'s faces, its length its perimeter', strips.length === 3 && near(strips[0].lengthM, 64, 0.01) && near(strips[1].lengthM, 44, 0.01) && near(strips[2].lengthM, 64, 0.01), strips.map((st) => st.lengthM.toFixed(1)).join(','));
  check('west to east', strips.length === 3 && strips[0].footprint[0].x === 0 && strips[1].footprint[0].x === 20 && strips[2].footprint[0].x === 30);
  // the first bar's east wall stands against the link for its first two storeys: those cells are blank, the two over them are not
  const east = faces.find((f) => f.tier === 0 && near(f.a.x, 20, 1e-6) && near(f.b.x, 20, 1e-6))!;
  const inside = east.cells.filter((c) => internal(east, c)).map((c) => c.storey);
  check('a wall against another part of the scheme is not counted, storey by storey', !!east && inside.length > 0 && inside.every((st) => st <= 2) && east.cells.some((c) => c.storey > 2 && !internal(east, c)), JSON.stringify([...new Set(inside)]));
  // a tier that stands over another goes on that building's strip, over the faces below it
  const yUp: FeasibilityResult = { ...y0, storeys: 8, tiers: [tier(rect(0, 0, 20, 12), 1, 4), tier(rect(2, 2, 16, 8), 5, 8)] };
  const upFaces = facadeSun(yUp, { context: [], lat: -33.9, lon: 151.2, boundary: ring, blank: ring.map(() => false) });
  const up = solarStrips(yUp, upFaces);
  check('a tier over another is the same building: one strip, its faces over the faces below', up.strips.length === 1 && up.strips[0].placed.filter((p) => !p.base).length === 4, `${up.strips.length} strips`);
}

// ---- the footprint key: each building's number beside it, no leader, no dot but the starts ----------------------
// (in a column beside the site with leaders, Lidcombe's houses had leader 1 run through house 2's start and arrow, and
// a leader's own dot read as another start)
{
  const keys = [...html.matchAll(/<g data-solar-key="([a-z_]+)"/g)].map((m) => m[1]);
  const groupOf = (key: string) => { const i = html.indexOf(`<g data-solar-key="${key}"`); return html.slice(i, html.indexOf('</svg>', i)); };
  const numbered = keys.filter((key) => /data-key-number=/.test(groupOf(key)));
  check('the made-up deck numbers the buildings of a row with several', numbered.length >= 1, keys.join(','));
  for (const key of numbered) {
    const g = groupOf(key), nums = [...g.matchAll(/<text data-key-number="(\d+)"/g)].map((m) => Number(m[1])), starts = (g.match(/data-strip-start="/g) ?? []).length;
    check(`${key}: a number for each strip, each a word alone, with no leader and no dot of its own`, nums.length === starts && nums.every((n, i) => n === i + 1)
      && !/stroke-width="0\.12"/.test(g) && (g.match(/<circle /g) ?? []).length === starts, `${nums.join(',')} of ${starts}`);
  }
  // three houses side by side on a lot, each strip starting at its north-east corner and running west, as Lidcombe's
  const house = (x: number, y: number): [number, number][] => [[x, y], [x + 3, y], [x + 3, y + 4], [x, y + 4]];
  const prints = [house(8, 9), house(12, 9.6), house(16, 10.2)];
  const starts = prints.map((rg) => ({ sx: rg[2][0], sy: rg[0][1], tx: rg[2][0] - 2.4, ty: rg[0][1] }));
  const site: [number, number][] = [[6, 2], [21, 2], [21, 15.6], [6, 15.6]];
  const at = keyNumbers(prints, starts, site);
  const hw = 0.75, hh = 0.85;
  const inside = (q: [number, number], rg: [number, number][]) => { let o = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > q[1]) !== (rg[j][1] > q[1]) && q[0] < ((rg[j][0] - rg[i][0]) * (q[1] - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) o = !o; return o; };
  const seg = (q: [number, number], a: [number, number], b: [number, number]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy); };
  const dist = (q: [number, number], rg: [number, number][]) => (inside(q, rg) ? 0 : Math.min(...rg.map((a, i) => seg(q, a, rg[(i + 1) % rg.length]))));
  const corners = (m: { x: number; y: number }): [number, number][] => [[m.x - hw, m.y - hh], [m.x + hw, m.y - hh], [m.x + hw, m.y + hh], [m.x - hw, m.y + hh], [m.x, m.y]];
  check('the key: each number nearer its own house than any other', at.every((m, i) => prints.every((rg, j) => j === i || dist([m.x, m.y], rg) > dist([m.x, m.y], prints[i]))), JSON.stringify(at));
  check('…on no house', at.every((m) => prints.every((rg) => !corners(m).some((c) => inside(c, rg)) && !rg.some((p) => Math.abs(p[0] - m.x) < hw && Math.abs(p[1] - m.y) < hh))), JSON.stringify(at));
  check('…clear of every start and its arrow', at.every((m) => starts.every((st) => seg([m.x, m.y], [st.sx, st.sy], [st.tx, st.ty]) > Math.min(hw, hh) + 0.3)), JSON.stringify(at));
  check('…and off the site\'s line where there is room', at.every((m) => site.every((a, i) => seg([m.x, m.y], a, site[(i + 1) % site.length]) > Math.min(hw, hh))), JSON.stringify(at));
}

// ---- the key for the face labels: drawn as the strips draw them ------------------------------------------------
{
  const icon = /<g data-face-key="1">([\s\S]*?)<\/g>/.exec(html)?.[1] ?? '';
  const lines = [...icon.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  const word = /<text x="([\d.]+)" y="([\d.]+)"[^>]*>([A-Z]+)<\/text>/.exec(icon)?.slice(1) ?? [];
  const ground = lines.find((l) => l[1] === l[3] && l[2] - l[0] > 4), ticks = lines.filter((l) => l[0] === l[2]);
  // (in the strips the face's way stands under the ground, centred between the ticks at its corners, which run down)
  check('the face labels\' key: the ground, a tick down from it at each end, the way it looks centred under it', !!ground && ticks.length === 2 && ticks.every((tk) => (tk[0] === ground[0] || tk[0] === ground[2]) && tk[1] === ground[1] && tk[3] > tk[1])
    && Number(word[1]) > ground[1] + 1.5 && Math.abs(Number(word[0]) - (ground[0] + ground[2]) / 2) < 0.01 && word[2] === 'N', icon);
}

// ---- the path's ink, as the every-path pages share it ---------------------------------------------------------
// (The paths took the colours of the hours of sun in turn, the second path the green of 2–3 h, the next the orange of
// 4–5 h, so on this page a path's rule and swatch read as a band of hours; and a sixth path repeated the second's ink.
// Each path now has an ink of its own, kept apart from the bands, and keeps it whatever is compared beside it.)
{
  const ink = withTemplate(templateFor('feasibility', 'flamingo'), () => pathInks(entries));
  const compared = entries.filter((e) => e.test && e.p.sc.id !== 'standsToday').map((e) => e.p.sc.id);
  const want = withTemplate(templateFor('feasibility', 'flamingo'), () => compared.map((id) => [id, pathLook(id as ComparedId).ink] as const));
  check('the path within the controls in the deep blue', withTemplate(templateFor('feasibility', 'flamingo'), () => ink.get('withinControls') === INK.blue.deep));
  check('each path in its own ink, an ink a path', want.every(([id, c]) => ink.get(id) === c) && new Set(ink.values()).size === compared.length, JSON.stringify([...ink]));
  // (a path keeps its ink whichever others are compared: the bonus alone, or after the controls' path is gone)
  const alone = withTemplate(templateFor('feasibility', 'flamingo'), () => pathInks(entries.filter((e) => ['standsToday', 'affordableBonus'].includes(e.p.sc.id))));
  const without = withTemplate(templateFor('feasibility', 'flamingo'), () => pathInks(entries.filter((e) => e.p.sc.id !== 'withinControls')));
  check('a path keeps its ink whichever others are compared beside it', alone.get('affordableBonus') === ink.get('affordableBonus') && [...without].every(([id, c]) => ink.get(id) === c), JSON.stringify([...alone, ...without]));
  check('what stands in grey, the path rows in their inks', /data-solar-row="standsToday" data-ink="#9e9e9e"/.test(html) && want.every(([id, c]) => !homes.some((e) => e.p.sc.id === id) || html.includes(`data-solar-row="${id}" data-ink="${c}"`)));
  // each path drawn hatched in its ink over the pale blue, a dashed outline in its ink; none solid
  const hatches = [...html.matchAll(/<pattern id="solar-chip-([a-z_]+)"[^>]*patternTransform="rotate\(45\)"><path d="M0\.75,0V1\.5" fill="none" stroke="(#[0-9a-fA-F]{6})" stroke-width="0\.2" stroke-dasharray="1 0\.5"\/><\/pattern>/g)];
  check('each path\'s swatch hatched in its ink, what stands solid grey', hatches.length === homes.filter((e) => e.p.sc.id !== 'standsToday').length);

  // every path that can be compared: six at once at most (TOD and low and mid-rise exclude each other), seven in all.
  // (This measured all seven at once too, which no deck compares; Heron gives TOD and low and mid-rise one grey, the
  // only one 12 from every other's, and tells them apart by hatch and dash. Each list a deck can compare, in every
  // style, has an ink a path; in the other styles all seven differ, measured below.)
  const ALL: ComparedId[] = ['rebuiltAsStands', 'withinControls', 'reshaped', 'tod', 'lowMidRise', 'affordableBonus', 'envelopeToHeight'];
  const fake = (ids: string[]) => ids.map((id, i) => ({ p: { sc: { id } }, page: i + 3, test: { p: { sc: { id } }, ps: {} } })) as unknown as SolarEntry[];
  for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
    for (const ids of [ALL.filter((id) => id !== 'lowMidRise'), ALL.filter((id) => id !== 'tod')]) {
      const looks = withTemplate(templateFor('feasibility', theme), () => comparedPaths(fake(['standsToday', ...ids])));
      check(`${theme}: ${ids.length} paths compared, with ${ids.includes('tod') ? 'TOD' : 'low and mid-rise'}, each in an ink of its own`, looks.length === ids.length && new Set(looks.map((c) => c.ink.toLowerCase())).size === ids.length, looks.map((c) => `${c.id} ${c.ink}`).join(', '));
    }
  }
  // Flamingo, Kingfisher and Canary: a path's ink is no band of hours, nor the site's line (ΔE, CIE76, 15 or more each),
  // and dark enough for a fine hatch and a dashed line on the pale fill (3:1 or more)
  const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = (hex: string) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const lab = (hex: string) => {
    const [r, g, b] = linear(hex);
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    const [fx, fy, fz] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, lum(hex), (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  const dE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  // (an ink as a dichromat sees it: Machado, Oliveira and Fernandes's matrices, severity 1, on linear RGB)
  const DICHROMAT = {
    deuteranope: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    protanope: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  };
  const dichromat = (hex: string, who: keyof typeof DICHROMAT) => {
    const c = linear(hex);
    return `#${DICHROMAT[who].map((row) => row.reduce((t, k, i) => t + k * c[i], 0)).map((v) => Math.min(1, Math.max(0, v)))
      .map((v) => Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0')).join('')}`;
  };
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (const theme of ['flamingo', 'kingfisher', 'canary']) {
    const st = withTemplate(templateFor('feasibility', theme), () => ({ inks: ALL.map((id) => [id, pathLook(id).ink] as const), bands: sunBands().map((bd) => bd.fill), site: siteLineInk(), pale: INK.blue.light, deep: INK.blue.deep }));
    const near = st.inks.flatMap(([id, c]) => [...st.bands.filter((bd) => dE(c, bd) < 15).map((bd) => `${id} ${c} ~ band ${bd} (${dE(c, bd).toFixed(1)})`), ...(dE(c, st.site) < 15 ? [`${id} ${c} ~ site ${st.site}`] : [])]);
    check(`${theme}: every path's ink at least ΔE 15 from every band of hours and from the site's line`, near.length === 0, near.join('; '));
    // any two paths' inks well apart: ΔE 30, or 20 in lightness (CIE L*). This asked 15, and what is rebuilt to what
    // stands in an ochre and low and mid-rise in an olive, both about L* 45, stood 24 to 27 apart: on the fine hatches,
    // the dashed lines and the legend's swatches of Maroubra's pages, the two it compares, they looked one colour, as
    // Kingfisher's reshaped green and its envelope's grey did (20.6). Every pair of the seven, as any two but TOD and low
    // and mid-rise can be compared together.
    const pairs = st.inks.flatMap(([a, c], i) => st.inks.slice(i + 1).filter(([, d]) => dE(c, d) < 30 && Math.abs(lab(c)[0] - lab(d)[0]) < 20)
      .map(([b, d]) => `${a} ${c} ~ ${b} ${d} (ΔE ${dE(c, d).toFixed(1)}, ΔL ${Math.abs(lab(c)[0] - lab(d)[0]).toFixed(1)})`));
    check(`${theme}: every two paths' inks ΔE 30 apart or 20 apart in lightness`, pairs.length === 0, pairs.join('; '));
    // and the two Maroubra compares told apart by a reader who cannot tell red from green: their inks as a deuteranope
    // and a protanope see them (Machado, Oliveira and Fernandes 2009, full strength) ΔE 20 apart at least. The ochre
    // and the olive stood 3 to 12 apart so.
    const inkOf = (id: ComparedId) => st.inks.find(([i]) => i === id)![1];
    const seen = (['deuteranope', 'protanope'] as const).map((who) => ({ who, d: dE(dichromat(inkOf('rebuiltAsStands'), who), dichromat(inkOf('lowMidRise'), who)) }));
    check(`${theme}: what is rebuilt and low and mid-rise apart to a red-green colour-blind reader`, seen.every((v) => v.d >= 20), seen.map((v) => `${v.who} ${v.d.toFixed(1)}`).join(', '));
    // and so every two paths a deck can compare, ΔE 15 apart at least as a deuteranope and as a protanope see them (TOD
    // and low and mid-rise excepted, never in one deck). That was asked of the two above alone, and Flamingo's bonus
    // wine and envelope grey, which Lidcombe compares, stood 5.5 apart to a protanope; the cerulean of what is rebuilt
    // 10 to 15 from TOD's orchid, and that orchid 8 from the deep blue.
    const blind = (['deuteranope', 'protanope'] as const).flatMap((who) => st.inks.flatMap(([a, c], i) => st.inks.slice(i + 1)
      .filter(([b]) => !(a === 'tod' && b === 'lowMidRise') && !(a === 'lowMidRise' && b === 'tod'))
      .map(([b, d]) => ({ who, a, b, d: dE(dichromat(c, who), dichromat(d, who)) }))));
    const merged = blind.filter((v) => v.d < 15);
    check(`${theme}: every two paths a deck can compare apart to a red-green colour-blind reader, ΔE 15 at least`, blind.length === 2 * 20 && merged.length === 0,
      merged.map((v) => `${v.who} ${v.a} ~ ${v.b} ${v.d.toFixed(1)}`).join('; '));
    const faint = st.inks.filter(([, c]) => contrast(c, st.pale) < 3).map(([id, c]) => `${id} ${c} ${contrast(c, st.pale).toFixed(2)}:1`);
    check(`${theme}: every path's ink dark enough for a fine hatch on the pale fill`, faint.length === 0, faint.join('; '));
    check(`${theme}: the path within the controls in the style's deep blue`, st.inks.find(([id]) => id === 'withinControls')?.[1] === st.deep);
  }
  // the same inks, read off the page: in every style, the row rules, the swatches and the footprints
  for (const theme of ['kingfisher', 'canary']) {
    const h = slideIn(theme).figureHtml;
    const rows = withTemplate(templateFor('feasibility', theme), () => homes.filter((e) => e.p.sc.id !== 'standsToday').map((e) => [e.p.sc.id, pathLook(e.p.sc.id as ComparedId).ink] as const));
    check(`${theme}: each row's rule, swatch and footprint in its path's ink`, rows.every(([id, c]) => h.includes(`data-solar-row="${id}" data-ink="${c}"`) && h.includes(`border-top:0.35mm solid ${c}`)
      && new RegExp(`<pattern id="solar-(?:chip|key)-${id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)}"[^>]*><path [^>]*stroke="${c}"`).test(h)), rows.map(([id, c]) => `${id} ${c}`).join(', '));
  }
  // Heron: the swatches and footprints hatched each at its own angle, dashed each its own way (its inks are greys)
  {
    const h = slideIn('heron').figureHtml;
    const rows = withTemplate(templateFor('feasibility', 'heron'), () => homes.filter((e) => e.p.sc.id !== 'standsToday').map((e) => ({ id: e.p.sc.id, key: e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), ...pathLook(e.p.sc.id as ComparedId) })));
    check('heron: each row\'s swatch and footprint hatched at its path\'s angle, its line in its dashes', rows.length >= 3 && new Set(rows.map((r) => r.angle)).size === rows.length
      && rows.every((r) => ['chip', 'key'].every((w) => new RegExp(`<pattern id="solar-${w}-${r.key}"[^>]*patternTransform="rotate\\(${r.angle}\\)"><path [^>]*stroke="${r.ink}"`).test(h))
        && h.includes(`stroke="${r.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(r.dash, 0.7)}"`) && h.includes(`stroke="${r.ink}" stroke-width="0.25" stroke-dasharray="${pathDash(r.dash, 0.53)}"`)),
      rows.map((r) => `${r.id} ${r.ink} ${r.angle}`).join(', '));
  }
}

// ---- in the deck: after every path's shadow and views from the sun, just before the controls ---------------------
{
  const deck = renderFeasibilityDeck(bundle, meta);
  const ids = deck.slides.map((sl) => sl.id), at = ids.findIndex((i) => /_solar_analysis$/.test(i));
  check('the page just before the controls, after the shadow compliance and the sun eye views', at === ids.length - 2 && /_controls_and_assumptions$/.test(ids[ids.length - 1] ?? '')
    && /_sun_eye_views$/.test(ids[at - 1] ?? '') && /_shadow_compliance$/.test(ids[at - 2] ?? ''), ids.slice(-4).join(','));
  check('its note sends the reader to the controls\' page', deck.slides[ids.length - 2].figureHtml.includes(`Every assumption is on page ${String(ids.length).padStart(2, '0')}.`));
  const used = [...deck.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]), twice = used.filter((v, i) => used.indexOf(v) !== i);
  check('no id is used twice in the deck', twice.length === 0, [...new Set(twice)].slice(0, 5).join(', '));
  check('no unit type code on the page', !/\bUT\d/.test(deck.slides[ids.length - 2].figureHtml));
}

if (failures.length) {
  console.error(`${failures.length} solar analysis check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('the solar analysis: every check passed');
