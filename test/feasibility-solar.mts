/* The feasibility's solar analysis: every path's apartments and their sun on one spread, the facades unfolded
 * (src/render/feasibilitySolar.ts). On made-up lots: a row a path that holds apartments, what stands first, its
 * facades alone (it is not apartments); each cell in the band of its hours; the figures pathSun's; the ADG's marks
 * right at 70% and 15%; one scale for the page, the rows in a column a page where every strip stands whole so, across
 * the spread where only that keeps them whole at a larger scale, a long strip wrapped rather than shrunk where none
 * does; several buildings a strip each; and, laid out in Chromium in each style, every name, figure line and head where
 * the page puts it. Nothing here asks a network.
 *
 *   npx tsx test/feasibility-solar.mts
 */

import { feasibilityStudy, pathsOf, deckOrder, pathSun, hasHomes, renderFeasibilityDeck, comparedPaths, pathLook, flatPaths, pathDash, siteLineInk, SHADOW_FLAT, type FeasibilityBundle, type ComparedId, type PathSun } from '../src/render/feasibilitySheet.js';
import { solarAnalysisSlide, solarStrips, stripLines, solarLayout, rowLayout, adgMarks, pathInks, facadeShare, faceShares, keyNumbers, axoView, axoPoint, AXO_VIEWS, type SolarEntry, type SolarStrip } from '../src/render/feasibilitySolar.js';
import { bandOf, sunBands } from '../src/render/facadeElevation.js';
import { sunHatches, sunHatchKey, warmFrom, sunBandIndex, SUN_HATCH_INK, SUN_HATCH_MIN_PITCH, SUN_GRID_MM, SUN_JOINT_MM, SUN_LINE, type SunHatch } from '../src/render/sunHatch.js';
import { KF_LINE, KF_VIOLET } from '../src/render/axonometric.js';
import { INK } from '../src/render/atlasKit.js';
import { withTemplate, templateFor, tpl, deckFamilies, tint, TEMPLATES } from '../src/render/template.js';
import { withAudit, type AuditSink } from '../src/render/audit.js';
import { seamsOf } from './overlap/seams.js';
import { facadeSun } from '../src/lib/solarAccess.js';
import { storeyLevels, type FeasibilityResult, type XY } from '../src/lib/feasibility.js';
import { launch, fitSlides } from '../src/render/pdf.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

const failures: string[] = [];
// (the typical floors planned the same way whatever stands in the working directory)
process.env.UNIT_LIBRARY = '0';
// (and Kingfisher in its line look whatever the shell holds: KINGFISHER_3D=colour is set below, where it is tested)
delete process.env.KINGFISHER_3D;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
// (a colour measured: its lightness and its two axes of colour, CIE L*a*b*; how far two stand apart, ΔE, CIE76; how
// much colour is in it, its chroma, none in a black, a white or a grey; and its contrast with another, WCAG's)
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const lum = (hex: string) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const lab = (hex: string) => {
  const [r, g, b] = linear(hex);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, lum(hex), (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};
const dE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const chroma = (hex: string) => Math.hypot(lab(hex)[1], lab(hex)[2]);
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/**
 * A black or a grey: an ink with next to no colour in it, white apart (chroma under 10: the page's black and greys
 * have none, the pale ground of a swatch 4; the weakest ink of Kingfisher's on the page, the green of what is
 * reshaped, 16). And an ink as dark as a black whatever colour is in it (CIE L* under 20): a blue-black is black on
 * paper, and it passed, having colour enough. The page's black is 10 and the near black that was the envelope's 20;
 * the darkest ink of Kingfisher's on the page, the plum of TOD, is 25.
 */
const isGrey = (hex: string) => hex.toLowerCase() !== '#ffffff' && (chroma(hex) < 10 || lab(hex)[0] < 20);
/** The ink a look's page is lettered in, its black. */
const pageInk = (theme: string) => withTemplate(templateFor('feasibility', theme), () => tpl().ink.toLowerCase());
/** How often a pattern stands in a page. */
const count = (h: string, re: string) => (h.match(new RegExp(re, 'g')) ?? []).length;
/** A rectangle with no fill and a line with its ends, as the page writes them, up to their ink. */
const RECT = '<rect x="-?[\\d.]+" y="-?[\\d.]+" width="[\\d.]+" height="[\\d.]+" fill="none"', LINE = '<line x1="-?[\\d.]+" y1="-?[\\d.]+" x2="-?[\\d.]+" y2="-?[\\d.]+"';
/** The grey of what stands, read off a page: its row's. */
const standsInkOf = (h: string) => (/data-solar-row="standsToday" data-ink="(#[0-9a-fA-F]{6})"/.exec(h)?.[1] ?? '').toLowerCase();
/**
 * What a Kingfisher page writes in a black or a grey, white apart: every stroke and fill of it, and every rule over a
 * row. Excepted by name: the compliance marks, black in every look; the words of the key of hours (its root's fill, the page's black, asked where the key is);
 * the grey of what stands, its swatch and its rule; the pale ground under an option's swatch. A colour written any way
 * but as six figures is listed too, so none passes unread.
 */
const greysWritten = (h: string): string[] => {
  // (and the ✓ and ✗ of the compliance marks, black on every page since the review of 2026-12-16: "black, everywhere")
  const body = h.replace(/<svg data-sun-key="1"[^>]*>/, '').replace(/<svg class="mk[^"]*"[\s\S]*?<\/svg>/g, ''), pale = withTemplate(templateFor('feasibility', 'kingfisher'), () => INK.blue.light.toLowerCase()), stands = standsInkOf(h);
  const inks = [...body.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g), ...body.matchAll(/border-top:[\d.]+mm solid (#[0-9a-fA-F]{6})/g)].map((m) => m[1].toLowerCase());
  const unread = [...body.matchAll(/(?:fill|stroke)="(?!#[0-9a-fA-F]{6}"|none"|url\(#)([^"]*)"/g)].map((m) => `unread ${m[1]}`);
  return [...new Set([...inks.filter((c) => isGrey(c) && c !== stands && c !== pale), ...unread])];
};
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
  // (its sides set back 3 m, so storeys 1-4 keep a courtyard on the ground and storeys 5-6 are two bars over its wings,
  // front and back: a row of a courtyard and one of several buildings. With the ADG's own setbacks the lot is too narrow
  // for a courtyard, and since Z. 2026-12, "please check we produce whole buildings", is one building)
  assumptions: { adgSide4: 3, adgSide8: 3 },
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
// (Kingfisher was among these, its cells and its key in its seven colours of hours. Z. 2026-12: "on the other hand. the
// solar analysis - hours of sun on facade for kingfisher should be done more like heatmap hatches, not colours": its
// cells are hatched now, no cell of it a flat colour, and its hatches, cell by cell, are checked under "Kingfisher: the
// hours as hatches" below)
{
  const h = slideIn('kingfisher').figureHtml;
  const flat = withTemplate(templateFor('feasibility', 'kingfisher'), () => [...sunBands().map((b) => b.fill), '#d9d9d6', '#f1f1f1']).filter((c) => new RegExp(`(?:fill|stroke)="${c}"`, 'i').test(h));
  check('kingfisher: no cell, wall, roof or key swatch a flat colour of hours or a grey', flat.length === 0 && (h.match(/<rect data-h="[^"]+"[^>]* fill="none"/g) ?? []).length > 100 && !/<rect data-h="[^"]+"[^>]* fill="#/.test(h), flat.join(', '));
}
for (const theme of ['flamingo', 'heron', 'canary']) {
  const h = slideIn(theme).figureHtml;
  const cells = [...h.matchAll(/<rect data-h="([^"]+)" x="[-\d.]+" y="[-\d.]+" width="([\d.]+)" height="([\d.]+)" fill="(#[0-9a-fA-F]{6})"/g)].map((m) => ({ h: m[1], w: Number(m[2]), ht: Number(m[3]), fill: m[4] }));
  const wrong = withTemplate(templateFor('feasibility', theme), () => cells.filter((c) => (c.h === 'blank' ? c.fill !== (theme === 'heron' ? '#ffffff' : '#d9d9d6') : c.fill.toLowerCase() !== bandOf(Number(c.h)).fill.toLowerCase())));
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
    // (this read "54 of 58 with 2 h or more" and "4 of 58 with none" in the right page's columns of big figures. Z.
    // 2026-12: "i think they should be kind of writen in diagram. smaller numbers maybe": each row's figures are one
    // small line over its strip, the share bold and the count in brackets, every figure as it was.)
    const line = new RegExp(`data-solar-row="${e.p.sc.id}"[^>]*>([\\s\\S]*?)</div>`).exec(html)?.[1].replace(/<span data-mark[\s\S]*?<\/svg><\/span>/g, '') ?? '';
    const pct = (v: number) => `${Math.round((100 * v) / ap.total)}%`;
    check(`${e.p.sc.id}: written as the page reads them, over its strip`, line.startsWith(`${ap.total} apartments`) && line.includes(`2 h or more <b>${pct(ap.meeting)}</b> (${ap.meeting})`) && line.includes(`no sun <b>${pct(ap.none)}</b> (${ap.none})`)
      && (ap.future ? line.includes(`built out ${pct(ap.future.meeting)}`) && line.includes(` / ${pct(ap.future.none)}`) : line.includes('built out: not drawn'))
      && line.includes(`facade with 2 h or more ${Math.round(facadeShare(e.test!.ps.y, e.test!.ps.facades, 2, solarStrips(e.test!.ps.y, e.test!.ps.facades).internal) * 100)}%`), line.replace(/<[^>]*>/g, '').slice(0, 200));
  }
  // what stands: its facades and their share with the hours, no apartments and no ADG 4A mark; named by the storeys and
  // the height pages 01 and 03 give it (twelve storeys, 37.2 m), not the study's model of it
  // (this asked for "of its windowed walls", the right page's note under its big figure; the share is written in the
  // line over its strip now, "facade with 2 h or more", and the key says the facade is its walls with windows)
  const standsRow = new RegExp('data-solar-row="standsToday"[^>]*>([\\s\\S]*?)(?=data-solar-row=|$)').exec(html);
  check('what stands: its facades alone, no apartment count and no 4A mark', !!standsRow && !/data-total=/.test(standsRow[0].split('>')[0]) && !/data-mark=/.test(standsRow[1]) && /not apartments/.test(standsRow[1]) && /facade with 2 h or more \d+%/.test(standsRow[1])
    && /Facade figures count walls with windows, by area\./.test(html), standsRow?.[0].slice(0, 200));
  // (this read "~12 storeys, 37.2m · page NN" on one line; the storeys and the page are two lines now, the page's word
  // and number held together, as a narrow column broke them apart: see the names' checks below)
  const standsName = /data-solar-name="stands_today"[\s\S]*?<div data-solar-storeys="1"[^>]*>([^<]*)<\/div><div data-solar-page="1"[^>]*>([^<]*)</.exec(html)?.slice(1) ?? [];
  check('what stands: named by the storeys and the height pages 01 and 03 give it', standsName[0] === '~12 storeys, 37.2m' && /^page\u00a0\d\d$/.test(standsName[1] ?? ''), standsName.join(' / '));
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
  const short1 = says.split('. ').find((t) => /short of 4A-1:/.test(t)) ?? '', short2 = says.split('. ').find((t) => /short of 4A-2:/.test(t)) ?? '';
  check('what it says: the path at the thresholds meets both', /^Within the controls meets ADG 4A-1 and 4A-2\./.test(says) && !/within the controls/i.test(short1) && !/within the controls/i.test(short2), says);
  check('what it says: the existing buildings, not apartments, are not in it', !/existing buildings/i.test(says), says);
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
  check('two paths: both meet, the one gives more than the other', /^Both options meet ADG 4A-1 and 4A-2/.test(apart) && /Within the controls has a higher share of apartments with 2 hours \(90%\) than Envelope to the height \(75%\)\./.test(apart) && !/\b(highest|lowest|every option|all options)\b/i.test(apart), apart);
  const same = sayOf(two.map(at('withinControls', 18)).map(at('envelopeToHeight', 18)));
  check('two paths alike: both give the same share', /Both options give 90% of apartments 2 hours\./.test(same) && !/\b(?:every option|all options)\b/i.test(same), same);
}

// ---- one scale for the page ---------------------------------------------------------------------------------
{
  const scales = [...html.matchAll(/data-solar-strips="[a-z_]+" data-scale="(\d+)"/g)].map((m) => Number(m[1]));
  const scale = scales[0], k = 1000 / scale;
  check('every strip on the page at one scale', scales.length > 0 && scales.every((v) => v === scale), scales.join(','));
  check('the scale written where the strips are, and in the note', html.includes(`Unfolded elevations · 1:${scale.toLocaleString('en-AU').replace(',', ' ')}`) && html.includes(`its facades unfolded at 1:${scale.toLocaleString('en-AU').replace(',', ' ')}.`));
  // every storey of every row as high on the page: 3.1 m at the scale
  const heights = [...html.matchAll(/<rect data-h="[^"]+" x="[-\d.]+" y="[-\d.]+" width="[\d.]+" height="([\d.]+)"/g)].map((m) => Number(m[1]));
  check('a storey as high in every row: one scale, drawn', heights.length > 0 && heights.every((v) => near(v, 3.1 * k, 0.011)), `${[...new Set(heights)].slice(0, 5).join(',')} against ${(3.1 * k).toFixed(2)}`);
  // The page's measure (solarLayout). (This asked that six rows of a 150 m strip 31 m high take 1:1 500 across the
  // spread, and 1:1 250 before the figures were written over the strips. Z. 2026-12, of the page: "the layout looks
  // very messy"; with the figures in the diagram the rows ran across the spread at the scale they had, the strips over
  // the fold and half the spread empty. The rows now stand in a column a page where every strip stands whole so:
  // the six take 1:1 000 three a page, where across the spread they would only fit at 1:1 500.)
  const strip = (lengthM: number, topM: number, folds: number[]): SolarStrip => ({ placed: [], lengthM, topM, courtyard: false, start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, folds, footprint: [] });
  const whole = (lay: ReturnType<typeof solarLayout>) => lay.lines.every((ls) => ls.every((l) => l.segs.every((g) => g.from === 0 && g.to === g.strip.lengthM)));
  // (how tall a column of rows stands at a scale, and whether the strips stand whole on lines `w` long)
  const total = (rows: { strips: SolarStrip[] }[], sc: number, w: number) => rows.reduce((t, r) => t + rowLayout(stripLines(r.strips, 1000 / sc, w), 1000 / sc).height, 0) + (rows.length - 1) * 5;
  const six = Array.from({ length: 6 }, () => ({ strips: [strip(150, 31, [0, 20, 75, 95, 150])] }));
  const sixLay = solarLayout(six);
  check('six tall rows: three a page at 1:1 000, every strip whole, where across the spread they fit only at 1:1 500', sixLay.kind === 'pages' && sixLay.scale === 1000 && whole(sixLay)
    && sixLay.cols.length === 2 && sixLay.cols[0].rows.join() === '0,1,2' && sixLay.cols[1].rows.join() === '3,4,5' && total(six, 1250, 393.5) > 220 && total(six, 1500, 393.5) <= 220 && total(six.slice(0, 3), 1000, 183.5) <= 220,
    `${sixLay.kind} 1:${sixLay.scale}: ${total(six, 1250, 393.5).toFixed(1)} mm across the spread at 1:1 250`);
  check('…both pages\' rows level, at a steady pitch down the page', sixLay.tops.slice(0, 3).every((t, i) => near(t, sixLay.tops[i + 3], 1e-9)) && near(sixLay.tops[1] - sixLay.tops[0], sixLay.tops[2] - sixLay.tops[1], 1e-9) && sixLay.tops[0] === 71, sixLay.tops.map((t) => t.toFixed(1)).join(','));
  check('three low rows: a larger scale, a column a page', ((l) => l.scale === 500 && l.kind === 'pages')(solarLayout(six.slice(0, 3).map(() => ({ strips: [strip(60, 9.3, [0, 15, 30, 45, 60])] })))));
  // one row: across the spread, 396 mm less the strips' numbers' room, a strip of 300 m whole on its line at 1:1 000
  const lone = solarLayout([{ strips: [strip(300, 10, [0, 150, 300])] }]);
  check('one row stands across the spread: 300 m on one line at 1:1 000', lone.kind === 'spread' && lone.scale === 1000 && whole(lone) && stripLines([strip(300, 10, [0, 150, 300])], 1, 393.5).length === 1, `${lone.kind} 1:${lone.scale}`);
  // a scale that keeps every strip whole, across the spread, before a column a page where only a smaller one does: a
  // low row of four houses and a long low scheme (Maroubra's) stand whole at 1:750 across the spread, the scheme's 205 m
  // in 273 mm, where a page's column keeps it whole only at 1:1 250
  const houses = { strips: [strip(53, 5.6, [0, 15, 30, 45, 53]), strip(55, 4, [0, 15, 30, 45, 55]), strip(57, 9.2, [0, 15, 30, 45, 57]), strip(65, 10.4, [0, 15, 30, 45, 65])] };
  const long2 = { strips: [strip(205, 9.3, [0, 25, 70, 100, 130, 160, 205])] };
  const maroubra = solarLayout([houses, houses, long2]);
  check('a scale that keeps every strip whole across the spread, before a column a page at a smaller one', maroubra.kind === 'spread' && maroubra.scale === 750 && whole(maroubra)
    && stripLines(long2.strips, 2, 393.5).length > 1 && stripLines(long2.strips, 1000 / 1000, 183.5).length > 1, `${maroubra.kind} 1:${maroubra.scale}, ${maroubra.lines.map((ls) => ls.length).join('/')} lines`);
  // a row of several buildings is whole on two lines, a building to a line where they do not fit one: three of 100 m
  // and a scheme of 250 m stand at 1:750, the three on two lines, none broken
  const three = solarLayout([{ strips: [strip(100, 6, [0, 50, 100]), strip(100, 6, [0, 50, 100]), strip(100, 6, [0, 50, 100])] }, { strips: [strip(250, 9, [0, 125, 250])] }]);
  check('a row of several buildings may take a second line, every strip whole', three.scale === 750 && three.lines[0].length === 2 && whole(three), `1:${three.scale}, ${three.lines.map((ls) => ls.length).join('/')} lines`);
  // Lidcombe's six: what stands (three houses), within the controls, reshaped (two bars), TOD, the bonus and the
  // envelope, their axonometries 66 m wide: three a page at 1:1 000, the axonometries at 1:2 000, and nothing over the
  // fold, every strip within its page's margins
  const lid = [{ strips: [strip(55.3, 4.3, [0, 9, 27, 36, 55.3]), strip(45.5, 4.5, [0, 9, 22, 31, 45.5]), strip(46, 4.9, [0, 10, 23, 33, 46])], axoUpM: 41 }, { strips: [strip(150.4, 21.7, [0, 24, 75, 99, 150.4])], axoUpM: 53.1 },
    { strips: [strip(82.5, 12.4, [0, 23, 41, 64, 82.5]), strip(82.5, 12.4, [0, 23, 41, 64, 82.5])], axoUpM: 45.1 }, { strips: [strip(150.4, 24.8, [0, 24, 75, 99, 150.4])], axoUpM: 55.6 },
    { strips: [strip(150.4, 31, [0, 24, 75, 99, 150.4])], axoUpM: 59.9 }, { strips: [strip(150.4, 24.8, [0, 24, 75, 99, 150.4])], axoUpM: 55.6 }];
  const lidLay = solarLayout(lid, 66.013);
  const overFold = lidLay.cols.flatMap((c) => c.rows.flatMap((ri) => lidLay.lines[ri].flatMap((l) => l.segs.filter((g) => c.stripX + g.x + (g.to - g.from) * lidLay.k > c.right + 1e-6).map(() => ri))));
  check('Lidcombe\'s six: three a page at 1:1 000, the axonometries at 1:2 000, nothing over the fold', lidLay.kind === 'pages' && lidLay.scale === 1000 && lidLay.axoScale === 2000 && whole(lidLay) && overFold.length === 0
    && lidLay.cols.every((c) => near(c.stripX, c.x + 66.013 / 2 + 2.5, 1e-9) && c.right - c.x === 186) && lidLay.lines[0].length === 2 && lidLay.lines[2].length === 2,
    `${lidLay.kind} 1:${lidLay.scale}, axonometries 1:${lidLay.axoScale}, lines ${lidLay.lines.map((ls) => ls.length).join('/')}, over the fold ${overFold.join(',')}`);
  // the axonometries at half the strips' scale or smaller, the largest that leaves the strips whole and the rows fitting
  check('the axonometries at half the strips\' scale at the most', [sixLay, maroubra, lidLay, lone].every((l) => !l.axoScale || l.axoScale >= 2 * l.scale) && solarLayout([houses, houses, long2], 88.3).axoScale === 1500);
  // the rows use the page's height, on a steady pitch from the head to near the foot, every strip still whole: Maroubra's
  // three stood packed under the head, their axonometries at 1:3 000 and the bottom third of the spread blank; now its
  // axonometries 88 m wide take 1:1 500 and the rows reach most of the way down, as Lidcombe's do on each page
  const marLay = solarLayout([{ ...houses, axoUpM: 41.6 }, { ...houses, axoUpM: 41.6 }, { ...long2, axoUpM: 44.4 }], 88.3);
  const used = (l: ReturnType<typeof solarLayout>) => Math.min(...l.cols.map((c) => (Math.max(...c.rows.map((ri) => l.tops[ri] + l.heights[ri])) - 71) / (291 - 71)));
  const pitchSteady = (l: ReturnType<typeof solarLayout>) => l.cols.every((c) => c.rows.slice(2).every((ri, i) => near(l.tops[ri] - l.tops[c.rows[i + 1]], l.tops[c.rows[1]] - l.tops[c.rows[0]], 1e-9)));
  check('the rows use most of the page\'s height, on a steady pitch, every strip whole (Maroubra\'s and Lidcombe\'s)', marLay.kind === 'spread' && marLay.scale === 750 && marLay.axoScale === 1500 && whole(marLay) && whole(lidLay)
    && used(marLay) >= 0.8 && used(lidLay) >= 0.8 && pitchSteady(marLay) && pitchSteady(lidLay),
    `Maroubra ${(used(marLay) * 100).toFixed(0)}% 1:${marLay.scale}/1:${marLay.axoScale} tops ${marLay.tops.map((t) => t.toFixed(1)).join(',')}; Lidcombe ${(used(lidLay) * 100).toFixed(0)}%`);
  // the strips hang from the figures over them, and the axonometry from the name over it: a row as high as the lower
  const flat = [strip(150, 4.9, [0, 75, 150])];
  const r20 = rowLayout(stripLines(flat, 1, 300), 1, 20), r0 = rowLayout(stripLines(flat, 1, 300), 1, 0);
  check('a row: its strips under its figures, its axonometry under its name, as high as the lower', near(r20.ground, 4.4 + 4.9, 1e-9) && near(r0.ground, r20.ground, 1e-9) && near(r20.height, 12.6 + 1.2 + 20, 1e-9)
    && near(r0.height, Math.max(12.6, 4.4 + 4.9 + 6.2), 1e-9), JSON.stringify([r20, r0]));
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
  // a tier round a courtyard over another round it: the same building, its outside a strip and its courtyard another,
  // the upper tier's faces over the lower's. (Its middle stands in the courtyard below, and it was taken for a building
  // of its own: four strips, the upper tier's walls apart from those under them, and the axonometry numbered one
  // building twice.)
  const ringTier = (o: XY[], h: XY[], from: number, to: number) => ({ ...y0.tiers[0], from, to, plate: [o, h], envelope: [o, h], windowless: undefined });
  const yRing: FeasibilityResult = { ...y0, storeys: 6, tiers: [ringTier(rect(0, 0, 40, 40), rect(12, 12, 16, 16), 1, 4), ringTier(rect(2, 2, 36, 36), rect(12, 12, 16, 16), 5, 6)] };
  const wide = rect(-10, -10, 60, 60);
  const rung = solarStrips(yRing, facadeSun(yRing, { context: [], lat: -33.9, lon: 151.2, boundary: wide, blank: wide.map(() => false) }));
  const court = rung.strips.find((st) => st.courtyard), outside = rung.strips.find((st) => !st.courtyard);
  check('a tier round a courtyard over another is the same building: its outside a strip, its courtyard one, each with the faces over it', rung.buildings.length === 1 && rung.strips.length === 2 && !!court && !!outside
    && outside.placed.filter((p) => !p.base).length === 4 && court.placed.filter((p) => !p.base).length === 4 && near(outside.lengthM, 160, 0.01) && near(court.lengthM, 64, 0.01),
    rung.strips.map((st) => `${st.courtyard ? 'court' : 'out'} ${st.lengthM.toFixed(1)} m, ${st.placed.filter((p) => !p.base).length} over`).join('; '));
}

// ---- the axonometry: each path's buildings, its walls the cells of its strip ------------------------------------
// (Z. 2026-12, of the little plan at each row's left: "i like the little plan on left. maybe little axonometry on left
// would be even smarter". The footprint key it replaces numbered each building beside its footprint, with no leader
// and no dot but the starts: in a column beside the site with leaders, Lidcombe's houses had leader 1 run through
// house 2's start and arrow, and a leader's own dot read as another start. The axonometry keeps that: a number a
// strip, set on its building's roof or beside it, no leader, no dot but the starts.)
{
  const axos = [...html.matchAll(/<g data-solar-axo="([a-z_]+)" data-axo-scale="([\d.]+)" data-axo-view="(\d+)"/g)].map((m) => ({ key: m[1], scale: Number(m[2]), view: Number(m[3]) }));
  const rows = [...html.matchAll(/data-solar-strips="([a-z_]+)"/g)].map((m) => m[1]);
  check('an axonometry a row, every one at one scale and from one view', axos.length === rows.length && axos.every((a, i) => a.key === rows[i] && a.scale === axos[0].scale && a.view === axos[0].view)
    && [1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000].includes(axos[0].scale), JSON.stringify(axos));
  const view = AXO_VIEWS.find((v) => v.az === axos[0]?.view)!;
  // (the scale was in the note alone, the view and the north point over the column; each column has its head now,
  // the view, the scale and the north point)
  const heads = [...html.matchAll(/data-axo-head="(\d)"[^>]*><div[^>]*>([^<]*)<\/div><div[^>]*><span data-axo-scale-words="1">([^<]*)<\/span><svg data-axo-north="1"/g)];
  const scaleWords = `1:${axos[0].scale.toLocaleString('en-AU').replace(',', ' ')}`;
  check('the view and the scale written over each column of axonometries with a north point, the scale in the note too', !!view && heads.length === new Set(html.match(/data-column="\d"/g)).size
    && heads.every((m) => m[2] === view.words && m[3] === scaleWords) && html.includes(`a small axonometric ${view.words} at ${scaleWords},`), heads.map((m) => m.slice(1).join(' ')).join('; '));
  const groupOf = (key: string) => { const i = html.indexOf(`<g data-solar-axo="${key}"`); return html.slice(i, html.indexOf('</svg>', i)); };
  // its walls in their hours, cell by cell, the cells of its strip: every cell of every wall that faces the eye
  for (const e of drawn) {
    const key = e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), g = groupOf(key), ps = e.test!.ps, { internal } = solarStrips(ps.y, ps.facades);
    const cells = [...g.matchAll(/<path data-axo-h="([^"]+)" d="[^"]+" fill="(#[0-9a-fA-F]{6})"/g)].map((m) => ({ h: m[1], fill: m[2] }));
    const seen = ps.facades.filter((f) => f.normal.x * view.d.x + f.normal.y * view.d.y > 1e-6);
    const want = seen.flatMap((f) => f.cells.map((c) => (f.blank || internal(f, c) ? 'blank' : String(c.hours)))).sort();
    check(`${key}: the axonometry's walls are its strip's cells, every one of every wall the eye sees, each in its hours`, cells.length > 0 && cells.length === want.length && JSON.stringify(cells.map((c) => c.h).sort()) === JSON.stringify(want)
      && withTemplate(templateFor('feasibility', 'flamingo'), () => cells.every((c) => (c.h === 'blank' ? c.fill === '#d9d9d6' : c.fill.toLowerCase() === bandOf(Number(c.h)).fill.toLowerCase()))), `${cells.length} cells of ${want.length}`);
    // the roofs pale, one a tier; the site's chain line on the ground
    const roofs = [...g.matchAll(/<path data-axo-roof="\d+" d="[^"]+" fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
    const tiers = ps.y.tiers.filter((t) => Math.min(t.to, ps.y.storeys) >= t.from && t.plate.some((rg) => rg.length >= 3)).length;
    check(`${key}: a pale roof on every tier, the site's line on the ground`, roofs.length === tiers && roofs.every((c) => c === '#f1f1f1') && /<path data-axo-site="1"[^>]*stroke-dasharray="1\.2 0\.4 0\.3 0\.4"/.test(g), `${roofs.length} roofs of ${tiers} tiers`);
    // a dot and an arrow where each strip starts, on the ground at its first wall's foot (drawn far to near, so in the
    // order of their depth, not their numbers)
    const starts = [...g.matchAll(/<g data-strip-start="(\d+)"><line[^>]*\/><path[^>]*\/><circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
    const sv = solarStrips(ps.y, ps.facades).strips;
    check(`${key}: a dot and an arrow where each strip starts`, starts.length === sv.length && starts.every((n, i) => n === i + 1), `${starts.join(',')} of ${sv.length}`);
  }
  // each building's number where a row has several: one a strip, in order, each in a circle of its own, clear of the
  // others; all on roofs (a courtyard's in its opening) or all beside; no leader, and no dot but the starts'
  const numbered = axos.filter((a) => /data-axo-number=/.test(groupOf(a.key)));
  check('the made-up deck numbers the buildings of a row with several', numbered.length >= 1, axos.map((a) => a.key).join(','));
  for (const { key } of numbered) {
    const g = groupOf(key), nums = [...g.matchAll(/<g data-axo-number="(\d+)" data-on="(roof|court|beside)"><circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => ({ n: Number(m[1]), on: m[2], x: Number(m[3]), y: Number(m[4]), r: Number(m[5]) }));
    const starts = (g.match(/data-strip-start="/g) ?? []).length;
    check(`${key}: a number for each strip, each in a circle of its own clear of the others, no leader and no other dot`, nums.length === starts && nums.every((m, i) => m.n === i + 1) && new Set(nums.map((m) => (m.on === 'court' ? 'roof' : m.on))).size === 1
      && nums.every((m, i) => nums.every((o, j) => j === i || Math.hypot(m.x - o.x, m.y - o.y) >= m.r + o.r)) && !/stroke-width="0\.12"/.test(g.replace(/<path data-hatch-set="[^"]*"[^>]*\/>/g, '')) && (g.match(/<circle /g) ?? []).length === 2 * starts, JSON.stringify(nums));
  }
  // every axonometry within its column, under its name and before its strips. (This asked 37 to 70.5 mm, a column of
  // its own between the names and the strips; the names stand over the axonometries now, and the rows a column a page.)
  const axoIn = rows.map((key) => {
    const i = html.indexOf(`data-solar-strips="${key}"`), svg = html.slice(i, html.indexOf('</svg>', i));
    const col = Number(/data-column="(\d)"/.exec(svg)?.[1]), x0 = col === 2 ? 222 : 12;
    const pts = [...(/<path data-axo-site="1" d="([^"]+)"/.exec(svg)?.[1] ?? '').matchAll(/([-\d.]+),([-\d.]+)/g)].map((q) => [Number(q[1]), Number(q[2])]);
    const roofs = [...svg.matchAll(/<path data-axo-roof="\d+" d="([^"]+)"/g)].flatMap((m) => [...m[1].matchAll(/([-\d.]+),([-\d.]+)/g)].map((q) => Number(q[2])));
    const name = new RegExp(`data-solar-name="${key}" style="left:[\\d.]+mm;top:[\\d.]+mm;width:([\\d.]+)mm`).exec(html);
    return { key, x0, x1: x0 + Number(name?.[1] ?? 0), xs: pts.map((q) => q[0]), top: Math.min(...pts.map((q) => q[1]), ...roofs) };
  });
  check('every axonometry in its column, under its name, before its strips', axoIn.length === rows.length && axoIn.every((a) => a.xs.length > 0 && Math.min(...a.xs) >= a.x0 - 1e-6 && Math.max(...a.xs) <= a.x1 + 0.01 && a.top >= 12.6 - 0.01),
    axoIn.map((a) => `${a.key} ${Math.min(...a.xs).toFixed(1)}–${Math.max(...a.xs).toFixed(1)} of ${a.x0}–${a.x1.toFixed(1)}, top ${a.top.toFixed(1)}`).join('; '));
}

// ---- the view: the one that sees the walls facing north the better ----------------------------------------------
// (the north-facing walls take the sun at mid winter, the faces that matter most; of the two views from the north,
// the one that looks at them the more squarely, every row's together)
{
  const y0 = (s.reshaped?.y ?? s.base) as FeasibilityResult;
  const ring: XY[] = [{ x: -40, y: -40 }, { x: 40, y: -40 }, { x: 40, y: 40 }, { x: -40, y: 40 }];
  // a bar 30 × 12 m turned 20° one way, then the other: its long north face looks north-north-east, then north-north-west
  const turned = (deg: number): FeasibilityResult => {
    const a = (deg * Math.PI) / 180, r = (p: XY) => ({ x: p.x * Math.cos(a) + p.y * Math.sin(a), y: -p.x * Math.sin(a) + p.y * Math.cos(a) });
    const plate = [{ x: -15, y: -6 }, { x: 15, y: -6 }, { x: 15, y: 6 }, { x: -15, y: 6 }].map(r);
    return { ...y0, storeys: 4, tiers: [{ ...y0.tiers[0], from: 1, to: 4, plate: [plate], envelope: [plate], windowless: undefined }] };
  };
  const viewOf = (deg: number) => { const y = turned(deg); return axoView([{ ps: { y, facades: facadeSun(y, { context: [], lat: -33.9, lon: 151.2, boundary: ring, blank: ring.map(() => false) }) } as unknown as PathSun }]).words; };
  check('a north face turned east of north: seen from the north-east', viewOf(20) === 'from the north-east', viewOf(20));
  check('a north face turned west of north: seen from the north-west', viewOf(-20) === 'from the north-west', viewOf(-20));
  // north on the axonometry's ground: the eye in the north-east sees north toward it, to its right
  const ne = AXO_VIEWS[0], [nx, ny] = axoPoint(ne, { x: 0, y: 10 }, 0), [ex, ey] = axoPoint(ne, { x: 10, y: 0 }, 0), [, zy] = axoPoint(ne, { x: 0, y: 0 }, 10);
  check('from the north-east: north to the right and toward the eye, east to the left, up up', nx > 0 && ny > 0 && ex < 0 && ey > 0 && zy < 0);
}

// ---- each face's share with the hours, written small under its compass letter -------------------------------------
{
  const e = homes.find((x) => x.p.sc.id === 'withinControls')!, ps = e.test!.ps, { strips, internal } = solarStrips(ps.y, ps.facades);
  const want = strips.flatMap((st) => [...faceShares(ps.y, st, 2, internal).values()]).filter((v): v is number => v !== null);
  const i = html.indexOf('data-solar-strips="within_controls"'), g = html.slice(i, html.indexOf('</svg>', i));
  const got = [...g.matchAll(/<text data-face-share="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>(\d+)%<\/text>/g)].map((m) => ({ v: Number(m[1]), size: Number(m[2]), pc: Number(m[3]) }));
  check('each face\'s share with 2 h or more under its letter, small, as faceShares counts it', got.length > 0 && got.every((m) => want.some((w) => near(w, m.v, 1e-4)) && m.pc === Math.round(m.v * 100) && m.size >= 1.6), JSON.stringify(got.slice(0, 4)));
  // a face's share counts the faces stepped back over it, their windowed cells by area, as the facade's share does: the
  // faces' shares, weighted by their windowed areas, make the facade's
  const area = (f: (typeof ps.facades)[number]) => { const z = storeyLevels(ps.y, ps.y.tiers[f.tier]); return f.blank ? 0 : f.cells.filter((c) => !internal(f, c)).reduce((t, c) => t + (c.t1 - c.t0) * f.lengthM * (z.top(c.storey) - z.bottom(c.storey)), 0); };
  const weighted = strips.flatMap((st) => { const sh = faceShares(ps.y, st, 2, internal); return st.placed.filter((p) => p.base).map((p) => { const over = st.placed.filter((q) => q === p || (!q.base && (q.x0 + q.x1) / 2 >= p.x0 - 1e-6 && (q.x0 + q.x1) / 2 <= p.x1 + 1e-6)); const a = over.reduce((t, q) => t + area(q.face), 0); return { a, ok: (sh.get(p) ?? 0) * a }; }); });
  check('…the faces\' shares, by their areas, make the facade\'s', near(weighted.reduce((t, w) => t + w.ok, 0) / weighted.reduce((t, w) => t + w.a, 0), facadeShare(ps.y, ps.facades, 2, internal), 1e-9));
}

// ---- the figures in the diagram: a small line over each strip, no columns of figures on the right page ----------
{
  const svgs = [...html.matchAll(/data-solar-strips="([a-z_]+)" data-scale="\d+" data-column="(\d)" style="left:0mm;top:([\d.]+)mm[^"]*" width="([\d.]+)mm" height="([\d.]+)mm"/g)].map((m) => ({ key: m[1], col: Number(m[2]), top: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }));
  const lines = [...html.matchAll(/data-solar-row="([a-zA-Z]+)"[^>]*style="left:([\d.]+)mm;top:([\d.]+)mm;[^"]*font-size:([\d.]+)pt/g)].map((m) => ({ id: m[1], left: Number(m[2]), top: Number(m[3]), pt: Number(m[4]) }));
  // each column's strips from one left edge: the first cell of every row's drawing (this asked 75.3 mm, the strips'
  // one edge across the spread; the rows stand in a column a page now, each with its edge)
  const firsts = svgs.map((v) => { const i = html.indexOf(`data-solar-strips="${v.key}"`), g = html.slice(i, html.indexOf('</svg>', i)); return Math.min(...[...g.matchAll(/<rect data-h="[^"]+" x="([\d.]+)"/g)].map((m) => Number(m[1]))); });
  const lasts = svgs.map((v) => { const i = html.indexOf(`data-solar-strips="${v.key}"`), g = html.slice(i, html.indexOf('</svg>', i)); return Math.max(...[...g.matchAll(/<rect data-h="[^"]+" x="([\d.]+)" y="[-\d.]+" width="([\d.]+)"/g)].map((m) => Number(m[1]) + Number(m[2]))); });
  const edge = (col: number) => firsts[svgs.findIndex((v) => v.col === col)];
  const pages = new Set(svgs.map((v) => v.col)).size === 2;
  check('the made-up deck\'s rows: a column a page, the first half of them on the left page', pages && svgs.every((v, i) => v.col === (i < Math.ceil(svgs.length / 2) ? 1 : 2)), svgs.map((v) => `${v.key} ${v.col}`).join(', '));
  check('every strip in a column from its one left edge, the same way into each page', firsts.every((x, i) => near(x, edge(svgs[i].col), 0.01)) && (!pages || near(edge(2) - edge(1), 210, 0.01)), firsts.join(','));
  // nothing over the fold: a row on the left page within its margins, 12 mm short of the fold; on the right, from 12
  // mm past it to its own margin
  check('nothing over the fold: every strip within its page\'s margins', svgs.every((v, i) => (v.col === 1 ? firsts[i] >= 12 && lasts[i] <= 198 + 0.01 : firsts[i] >= 222 && lasts[i] <= 408 + 0.01)), svgs.map((v, i) => `${v.key} ${firsts[i].toFixed(1)}–${lasts[i].toFixed(1)}`).join(', '));
  check('every row\'s figures one small line at its strips\' left edge, level with its name, at its top', lines.length === svgs.length && lines.every((l, i) => near(l.left, firsts[i], 0.01) && l.pt <= 7 && near(l.top, svgs[i].top, 0.01)), JSON.stringify(lines));
  const names = [...html.matchAll(/data-solar-name="([a-z_]+)" style="left:([\d.]+)mm;top:([\d.]+)mm;width:([\d.]+)mm/g)].map((m) => ({ key: m[1], left: Number(m[2]), top: Number(m[3]), w: Number(m[4]) }));
  check('every row\'s name over its axonometry, at its column\'s left, level with its figures', names.length === svgs.length && names.every((n, i) => n.key === svgs[i].key && near(n.left, svgs[i].col === 1 ? 12 : 222, 0.01) && near(n.top, svgs[i].top, 0.01) && near(n.left + n.w + 2.5, firsts[i], 0.02)), JSON.stringify(names));
  // in each column, the rows one under the next, within the page's height
  check('in each column the rows one under the next, at least 5 mm apart, within the page', svgs.every((v, i) => v.top >= 71 - 1e-6 && v.top + v.h <= 291 + 1e-6 && svgs.slice(0, i).filter((u) => u.col === v.col).every((u) => v.top >= u.top + u.h + 5 - 1e-6)), JSON.stringify(svgs));
  // no figure of the old columns: no big type, no bars
  check('no columns of big figures, no bars', !/font-size:14pt|data-bar=|data-band-bar=/.test(html));
  // no lettering in the drawings smaller than the deck's smallest
  const sizes = [...html.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  check('no lettering in the drawings under 1.6 mm', sizes.length > 0 && sizes.every((v) => v >= 1.6 - 1e-9), String(Math.min(...sizes)));
  // a strip's number in the room before it, clear of the axonometries' column
  const nums = [...html.matchAll(/<g data-strip-number="\d+"><circle cx="([\d.]+)" cy="[\d.]+" r="([\d.]+)"/g)].map((m) => ({ x: Number(m[1]), r: Number(m[2]) }));
  check('each strip\'s number before it, clear of the axonometries\' column', nums.length > 0 && nums.every((m) => names.some((n) => m.x - m.r >= n.left + n.w + 0.1 - 1e-6 && m.x + m.r <= n.left + n.w + 2.5 - 0.3 + 1e-6) || firsts.every((x) => Math.abs(m.x - x) > 3)), JSON.stringify(nums.slice(0, 4)));
}

// ---- the names: the page's number never left on a line of its own, a hyphen never broken -------------------------
// (Z. 2026-12 called the page "very messy"; in a column narrowed for the axonometries, Heron's and Canary's letters
// broke "7 storeys, 23.2m · page" from "04", and "Low and mid-" from "rise". The storeys and the page are two lines,
// neither breaking, the page's word and number joined by a space that does not break, a name's hyphen one that does
// not: in every style.)
for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
  // (the envelope's row named as low and mid-rise is, for a hyphen)
  const asLow = entries.map((e) => (e.test && e.p.sc.id === 'envelopeToHeight' ? { ...e, p: { ...e.p, sc: { ...e.p.sc, id: 'lowMidRise' } }, test: { ...e.test, p: { ...e.test.p, sc: { ...e.test.p.sc, id: 'lowMidRise' } } } } as unknown as SolarEntry : e));
  const h = slideIn(theme, asLow).figureHtml;
  const blocks = [...h.matchAll(/data-solar-name="([a-z_]+)"[^>]*>([\s\S]*?)<div data-solar-storeys="1" style="([^"]*)">([^<]*)<\/div><div data-solar-page="1" style="([^"]*)">([^<]*)<\/div>/g)];
  const bad = blocks.filter((m) => !/white-space:nowrap/.test(m[3]) || !/white-space:nowrap/.test(m[5]) || !/^page\u00a0\d\d$/.test(m[6]) || /-/.test(m[2].replace(/<[^>]*>/g, '')));
  check(`${theme}: every row's storeys and page two lines that do not break, the page's number with its word, no hyphen that breaks`, blocks.length === drawn.length && bad.length === 0 && h.includes('Low and mid\u2011rise'), bad.map((m) => `${m[1]}: ${m[6]}`).join('; ') || String(blocks.length));
}

// ---- the footprint key's numbers, beside a building (keyNumbers), where a roof has no room for one -----------------
{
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
  // and in Flamingo and Kingfisher dark enough for a fine hatch and a dashed line on the pale fill (3:1 or more).
  // Canary draws no hatch and no pale fill: what is asked of its light colours and of its lines is further down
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
  for (const theme of ['flamingo', 'kingfisher', 'canary']) {
    // (`cols`: the colour a path is told by. Its ink; but where the style draws its paths in flat colour, Canary, the
    // colour it fills them with, pathLook's fill, light, its ink being the darker tone of it its line is drawn in. The
    // rules that tell paths apart, and from the bands, the site's line and the greys, are asked of that colour; of
    // Canary's lines what a line needs is asked below)
    const st = withTemplate(templateFor('feasibility', theme), () => ({ inks: ALL.map((id) => [id, pathLook(id).ink] as const), cols: ALL.map((id) => [id, pathLook(id).fill ?? pathLook(id).ink] as const), bands: sunBands().map((bd) => bd.fill), site: siteLineInk(), pale: INK.blue.light, deep: INK.blue.deep, text: tpl().ink, own: Object.values(deckFamilies()).flatMap((f) => [f.solid, f.mid]), families: deckFamilies(), flat: flatPaths() }));
    const what = st.flat ? 'colour' : 'ink';
    const near = st.cols.flatMap(([id, c]) => [...st.bands.filter((bd) => dE(c, bd) < 15).map((bd) => `${id} ${c} ~ band ${bd} (${dE(c, bd).toFixed(1)})`), ...(dE(c, st.site) < 15 ? [`${id} ${c} ~ site ${st.site}`] : [])]);
    check(`${theme}: every path's ${what} at least ΔE 15 from every band of hours and from the site's line`, near.length === 0, near.join('; '));
    // any two paths' inks well apart: ΔE 30, or 20 in lightness (CIE L*). This asked 15, and what is rebuilt to what
    // stands in an ochre and low and mid-rise in an olive, both about L* 45, stood 24 to 27 apart: on the fine hatches,
    // the dashed lines and the legend's swatches of Maroubra's pages, the two it compares, they looked one colour, as
    // Kingfisher's reshaped green and its envelope's grey did (20.6). Every pair of the seven, as any two but TOD and low
    // and mid-rise can be compared together.
    const pairs = st.cols.flatMap(([a, c], i) => st.cols.slice(i + 1).filter(([, d]) => dE(c, d) < 30 && Math.abs(lab(c)[0] - lab(d)[0]) < 20)
      .map(([b, d]) => `${a} ${c} ~ ${b} ${d} (ΔE ${dE(c, d).toFixed(1)}, ΔL ${Math.abs(lab(c)[0] - lab(d)[0]).toFixed(1)})`));
    check(`${theme}: every two paths' ${what}s ΔE 30 apart or 20 apart in lightness`, st.cols.length === 7 && pairs.length === 0, pairs.join('; '));
    // and the two Maroubra compares told apart by a reader who cannot tell red from green: their inks as a deuteranope
    // and a protanope see them (Machado, Oliveira and Fernandes 2009, full strength) ΔE 20 apart at least. The ochre
    // and the olive stood 3 to 12 apart so.
    const inkOf = (id: ComparedId) => st.cols.find(([i]) => i === id)![1];
    const seen = (['deuteranope', 'protanope'] as const).map((who) => ({ who, d: dE(dichromat(inkOf('rebuiltAsStands'), who), dichromat(inkOf('lowMidRise'), who)) }));
    check(`${theme}: what is rebuilt and low and mid-rise apart to a red-green colour-blind reader`, seen.every((v) => v.d >= 20), seen.map((v) => `${v.who} ${v.d.toFixed(1)}`).join(', '));
    // and so every two paths a deck can compare, ΔE 15 apart at least as a deuteranope and as a protanope see them (TOD
    // and low and mid-rise excepted, never in one deck). That was asked of the two above alone, and Flamingo's bonus
    // wine and envelope grey, which Lidcombe compares, stood 5.5 apart to a protanope; the cerulean of what is rebuilt
    // 10 to 15 from TOD's orchid, and that orchid 8 from the deep blue.
    const blind = (['deuteranope', 'protanope'] as const).flatMap((who) => st.cols.flatMap(([a, c], i) => st.cols.slice(i + 1)
      .filter(([b]) => !(a === 'tod' && b === 'lowMidRise') && !(a === 'lowMidRise' && b === 'tod'))
      .map(([b, d]) => ({ who, a, b, d: dE(dichromat(c, who), dichromat(d, who)) }))));
    const merged = blind.filter((v) => v.d < 15);
    check(`${theme}: every two paths a deck can compare apart to a red-green colour-blind reader, ΔE 15 at least`, blind.length === 2 * 20 && merged.length === 0,
      merged.map((v) => `${v.who} ${v.a} ~ ${v.b} ${v.d.toFixed(1)}`).join('; '));
    // (a hatch and the pale fill under it are Flamingo's and Kingfisher's: Canary, in flat colour, has neither, and its
    // lines are asked 3:1 on the white of its plans, below)
    const faint = st.inks.filter(([, c]) => contrast(c, st.pale) < 3).map(([id, c]) => `${id} ${c} ${contrast(c, st.pale).toFixed(2)}:1`);
    if (!st.flat) check(`${theme}: every path's ink dark enough for a fine hatch on the pale fill`, faint.length === 0, faint.join('; '));
    check(`${theme}: the path within the controls in the style's deep blue`, st.inks.find(([id]) => id === 'withinControls')?.[1] === st.deep);
    // Canary draws its paths in flat colour on the shadow page (Z. 2026-12: "the shadow analysis and sun eye view for
    // canary could be different. colourfull withoth hatches like that"), where a path's shadow lies beside the two flat
    // greys of what stands: so no path's colour may be one of them. They were the dark inks of a hatch, laid flat, and
    // Z. 2026-12: "canary is too dark. use different colours for shadow and sun eye", then "ideally some from the
    // pallete we have". So each is light, four of the seven Canary's own, and its line a darker tone of it. Every
    // colour ΔE 30 or more from each grey; and as a deuteranope and a protanope see them 15 or more, but the rose of
    // the bonus, Canary's own, which to a protanope is a warm grey 13 from the grey of what stands on the site: that
    // one is named here, and what carries it measured, its line
    const flat = st.flat;
    check(`${theme}: ${theme === 'canary' ? 'draws' : 'does not draw'} its paths in flat colour`, flat === (theme === 'canary'), String(flat));
    if (flat) {
      const greys = [['the neighbours\' shadow', SHADOW_FLAT.existing], ['the shadow of what stands on the site', SHADOW_FLAT.onSite]] as const;
      const asGrey = st.cols.flatMap(([id, c]) => greys.filter(([, g]) => dE(c, g) < 30).map(([name, g]) => `${id} ${c} ~ ${name} ${g} (${dE(c, g).toFixed(1)})`));
      check(`${theme}: flat, every path's colour ΔE 30 or more from each grey of existing shadow`, asGrey.length === 0, asGrey.join('; '));
      // (the greys the hours laid together make in the last plan: one to seven layers of SHADOW_FLAT.layer, each
      // multiplied over the last)
      const laid = Array.from({ length: 7 }, (_, i) => `#${[1, 3, 5].map((k) => Math.round(255 * (1 - SHADOW_FLAT.layerAlpha * (1 - parseInt(SHADOW_FLAT.layer.slice(k, k + 2), 16) / 255)) ** (i + 1)).toString(16).padStart(2, '0')).join('')}`);
      const inLaid = st.cols.flatMap(([id, c]) => laid.filter((g) => dE(c, g) < 30).map((g) => `${id} ${c} ~ ${g} (${dE(c, g).toFixed(1)})`));
      check(`${theme}: flat, every path's colour ΔE 30 or more from each grey of the hours laid together`, laid[6] === '#7f7f83' && inLaid.length === 0, `${laid.join(' ')}: ${inLaid.join('; ')}`);
      // to a red-green colour-blind reader, 15 or more from every one of those greys; the one that is not, named: the
      // bonus's rose to a protanope, 13 or more (13.4 from the grey of what stands on the site and from two greys of
      // the hours laid together). Nothing else may fall short, and that one no further
      const allGreys = [...greys.map(([, g]) => g), ...laid];
      const greyBlind = (['deuteranope', 'protanope'] as const).flatMap((who) => st.cols.map(([id, c]) => ({ who, id, c, d: Math.min(...allGreys.map((g) => dE(dichromat(c, who), dichromat(g, who)))) })));
      const short = greyBlind.filter((v) => v.d < 15);
      check(`${theme}: flat, every path's colour ΔE 15 or more from each grey of shadow to a red-green colour-blind reader, but the bonus's rose to a protanope, 13 or more`,
        greyBlind.length === 14 && short.every((v) => v.who === 'protanope' && v.id === 'affordableBonus' && v.d >= 13), short.map((v) => `${v.who} ${v.id} ${v.c} ${v.d.toFixed(1)}`).join('; '));
      // (what carries the rose there: its line, a deeper rose, in dashes no other path has. As a protanope sees them it
      // stands 20 or more from the two flat greys of existing shadow, and from every grey of the hours laid together
      // the rose itself falls short of: this read the two flat greys alone, and the rose is as short at two of the
      // laid greys, where its line stands 34 and 28)
      const roseLine = st.inks.find(([id]) => id === 'affordableBonus')![1], rose = st.cols.find(([id]) => id === 'affordableBonus')![1];
      const asProtanope = (a: string, g: string) => dE(dichromat(a, 'protanope'), dichromat(g, 'protanope'));
      const carried = [...greys.map(([, g]) => g), ...laid.filter((g) => asProtanope(rose, g) < 15)];
      const dashes = withTemplate(templateFor('feasibility', theme), () => ALL.map((id) => pathLook(id).dash.join()));
      check(`${theme}: flat, the bonus's line apart from the greys of existing shadow to a protanope, and from each grey its rose is short of, ΔE 20 or more, and every path's dashes its own`,
        carried.every((g) => asProtanope(roseLine, g) >= 20) && new Set(dashes).size === ALL.length, `${carried.map((g) => `${g} ${asProtanope(roseLine, g).toFixed(1)}`).join(' ')}; ${dashes.join(' | ')}`);
      // Dark cannot come back: every colour L* 64 or over (the inks they were, L* 30 to 56), and black text on it
      // 4.5:1 or better
      const dark = st.cols.filter(([, c]) => lab(c)[0] < 64).map(([id, c]) => `${id} ${c} L* ${lab(c)[0].toFixed(1)}`);
      check(`${theme}: flat, every path's colour light, L* 64 or over`, dark.length === 0, dark.join('; '));
      const unread = st.cols.filter(([, c]) => contrast(st.text, c) < 4.5).map(([id, c]) => `${id} ${c} ${contrast(st.text, c).toFixed(2)}:1`);
      check(`${theme}: flat, the page's black text on every path's colour 4.5:1 or better`, unread.length === 0, unread.join('; '));
      // and still a shape on the white of the ground (ΔE 35 or more: the sky blue the least, 38; the pale yellow 65),
      // and no red of the site's (40 or more from its line: pure red is the site's)
      const lost = st.cols.filter(([, c]) => dE(c, '#ffffff') < 35).map(([id, c]) => `${id} ${c} ${dE(c, '#ffffff').toFixed(1)}`);
      check(`${theme}: flat, every path's colour seen on white, ΔE 35 or more from it`, lost.length === 0, lost.join('; '));
      const red = st.cols.filter(([, c]) => dE(c, st.site) < 40).map(([id, c]) => `${id} ${c} ${dE(c, st.site).toFixed(1)}`);
      check(`${theme}: flat, no path's colour a red of the site's, ΔE 40 or more from its line`, red.length === 0, red.join('; '));
      // four of the seven Canary's own (Z.: "ideally some from the pallete we have"): its lilac blue, its lime, its
      // rose and its pale yellow, read from its families, on the four paths a deck most often compares
      const colOf = (id: ComparedId) => st.cols.find(([i]) => i === id)![1];
      const own = st.cols.filter(([, c]) => st.own.includes(c)).map(([id]) => id);
      check(`${theme}: flat, four of the seven colours its own: its lilac blue, its lime, its rose, its pale yellow`, own.length === 4
        && colOf('withinControls') === st.families.blue.solid && colOf('reshaped') === st.families.green.solid && colOf('affordableBonus') === st.families.red.mid && colOf('lowMidRise') === st.families.orange.mid, own.join(' '));
      // its line: a darker tone of its own colour. Its hue within 25° of its colour's (CIE LCh) and nearer it than any
      // other path's colour, 15 or more under it in lightness; 3:1 or more on the white of the plans, where the light
      // colour itself would be lost; and no band of hours nor the site's line (15 or more from each)
      const hue = (hex: string) => { const [, a, b2] = lab(hex); return (Math.atan2(b2, a) * 180 / Math.PI + 360) % 360; };
      const turn = (a: string, b2: string) => { const d = Math.abs(hue(a) - hue(b2)) % 360; return d > 180 ? 360 - d : d; };
      const notItsTone = st.inks.filter(([id, ln]) => { const c = colOf(id); return ln === c || turn(ln, c) > 25 || st.cols.some(([o, oc]) => o !== id && turn(ln, oc) <= turn(ln, c)) || lab(c)[0] - lab(ln)[0] < 15; })
        .map(([id, ln]) => `${id} ${ln} for ${colOf(id)} (${turn(ln, colOf(id)).toFixed(0)}°, ΔL ${(lab(colOf(id))[0] - lab(ln)[0]).toFixed(0)})`);
      check(`${theme}: flat, every path's line a darker tone of its own colour`, st.inks.length === 7 && notItsTone.length === 0, notItsTone.join('; '));
      const faintOnWhite = st.inks.filter(([, c]) => contrast(c, '#ffffff') < 3).map(([id, c]) => `${id} ${c} ${contrast(c, '#ffffff').toFixed(2)}:1`);
      check(`${theme}: flat, every path's line 3:1 or more on white`, faintOnWhite.length === 0, faintOnWhite.join('; '));
      const lineNear = st.inks.flatMap(([id, c]) => [...st.bands.filter((bd) => dE(c, bd) < 15).map((bd) => `${id} ${c} ~ band ${bd} (${dE(c, bd).toFixed(1)})`), ...(dE(c, st.site) < 15 ? [`${id} ${c} ~ site ${st.site}`] : [])]);
      check(`${theme}: flat, every path's line at least ΔE 15 from every band of hours and from the site's line`, lineNear.length === 0, lineNear.join('; '));
      // nor a grey of shadow: a line runs on across the shadow of what stands, where its path adds none and no fill is
      // drawn beside it. ΔE 30 or more from each grey, flat and laid together (the cerulean the nearest, 32 from the
      // darkest of the hours laid together). The rule was the inks' when they were the fills, and the lines had not
      // got it back. By lightness alone the deep gold and the burnt orange are near the grey of what stands on the
      // site (1.2 and 1.3 to 1): their hue carries them there, and they are the faintest lines of the page
      const lineAsGrey = st.inks.flatMap(([id, c]) => allGreys.filter((g) => dE(c, g) < 30).map((g) => `${id} ${c} ~ ${g} (${dE(c, g).toFixed(1)})`));
      check(`${theme}: flat, every path's line ΔE 30 or more from each grey of shadow`, allGreys.length === 9 && lineAsGrey.length === 0, lineAsGrey.join('; '));
      // and the lines of any two paths a deck can compare apart as their colours are, ΔE 30 or 20 in lightness: where two
      // shadows lie one over the other, the lines round them tell whose is whose (the deep blue and the deep violet
      // the nearest, 35). TOD's burnt orange and low and mid-rise's deep gold, never in one deck, are 21 apart
      const lineTwins = st.inks.flatMap(([a, c], i) => st.inks.slice(i + 1).filter(([b]) => !(a === 'tod' && b === 'lowMidRise') && !(a === 'lowMidRise' && b === 'tod'))
        .filter(([, d]) => dE(c, d) < 30 && Math.abs(lab(c)[0] - lab(d)[0]) < 20).map(([b, d]) => `${a} ${c} ~ ${b} ${d} (ΔE ${dE(c, d).toFixed(1)}, ΔL ${Math.abs(lab(c)[0] - lab(d)[0]).toFixed(1)})`));
      check(`${theme}: flat, the lines of every two paths a deck can compare ΔE 30 apart or 20 apart in lightness`, st.inks.length === 7 && lineTwins.length === 0, lineTwins.join('; '));
    }
  }
  // Kingfisher's hours of sun are hatches in two inks (sunHatch.ts): a path's ink is neither of them, ΔE 15 or more, so
  // an option's own swatch is not read as a band of hours; and the two are dark enough on white paper for a line a
  // tenth of a millimetre wide (4:1 or more), and far apart, to a red-green colour-blind reader too
  {
    const inksK = withTemplate(templateFor('feasibility', 'kingfisher'), () => ALL.map((id) => [id, pathLook(id).ink] as const)), two = [SUN_HATCH_INK.cool, SUN_HATCH_INK.warm];
    const nearK = inksK.flatMap(([id, c]) => two.filter((hk) => dE(c, hk) < 15).map((hk) => `${id} ${c} ~ hatch ${hk} (${dE(c, hk).toFixed(1)})`));
    check('kingfisher: every path\'s ink at least ΔE 15 from the two inks of the hatches of hours', nearK.length === 0, nearK.join('; '));
    const apart = [dE(two[0], two[1]), ...(['deuteranope', 'protanope'] as const).map((who) => dE(dichromat(two[0], who), dichromat(two[1], who)))];
    check('kingfisher: the two inks of the hatches dark enough on white for a fine line, and far apart to every reader', two.every((c) => contrast(c, '#ffffff') >= 4) && apart.every((v) => v >= 40),
      `${two.map((c) => `${c} ${contrast(c, '#ffffff').toFixed(2)}:1`).join(', ')}; apart ${apart.map((v) => v.toFixed(1)).join(', ')}`);
  }
  // the same inks, read off the page: in every style, the row rules and the swatches. (This read the footprints too,
  // in the little plan at each row's left; the axonometry that replaces it draws a row's buildings in their walls'
  // hours, not in the path's ink, so a row's ink is its rule over its name and its swatch, both asked here in full.)
  for (const theme of ['kingfisher', 'canary']) {
    const h = slideIn(theme).figureHtml;
    const rows = withTemplate(templateFor('feasibility', theme), () => homes.filter((e) => e.p.sc.id !== 'standsToday').map((e) => ({ id: e.p.sc.id, key: e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), ...pathLook(e.p.sc.id as ComparedId) })));
    // (Canary's swatch as its shadow page's legend draws the path: a block of its colour, solid, with no hatch and no
    // pale fill, and its line, in its own dashes and the darker tone of that colour, running on past the block. It was
    // the block alone, and on this page a plain block of colour is a band of hours: the lilac blue of the path within
    // the controls read as the band of one to two hours, the pale yellow of low and mid-rise as that of three to four.
    // Its rule over the name in the darker tone too, its line's, for a 0.35 mm rule in a pale yellow is lost on white.
    // Kingfisher's hatched, as it was.)
    if (theme === 'canary') {
      const chips = rows.map((r) => new RegExp(`<rect x="0\\.3" y="0\\.3" width="([\\d.]+)" height="2\\.8" fill="none" stroke="${r.ink}" stroke-width="0\\.3" stroke-dasharray="${pathDash(r.dash, 0.7)}"/><rect data-solar-chip="${r.key}" x="0\\.3" y="0\\.3" width="([\\d.]+)" height="2\\.8" fill="${r.fill}"/>`).exec(h));
      check(`${theme}: each row's rule in its path's line's tone, its swatch a block of its colour, solid, with no hatch, its dashed line running on past it`, rows.length >= 3 && rows.every((r) => !!r.fill && r.fill !== r.ink && h.includes(`data-solar-row="${r.id}" data-ink="${r.ink}"`) && h.includes(`border-top:0.35mm solid ${r.ink}`))
        && chips.every((m) => !!m && Number(m[1]) - Number(m[2]) >= 1.5 && Number(m[2]) >= 2.5) && new Set(rows.map((r) => pathDash(r.dash, 0.7))).size === rows.length && !/<pattern id="solar-chip-/.test(h),
        rows.map((r, i) => `${r.id} ${r.fill} ${r.ink} ${chips[i] ? `${chips[i]![2]} of ${chips[i]![1]}` : 'no swatch'}`).join(', '));
    }
    else
    check(`${theme}: each row's rule and swatch in its path's ink`, rows.every((r) => h.includes(`data-solar-row="${r.id}" data-ink="${r.ink}"`) && h.includes(`border-top:0.35mm solid ${r.ink}`)
      && new RegExp(`<pattern id="solar-chip-${r.key}"[^>]*><path [^>]*stroke="${r.ink}"`).test(h) && h.includes(`stroke="${r.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(r.dash, 0.7)}"`)), rows.map((r) => `${r.id} ${r.ink}`).join(', '));
  }
  // Heron: the swatches hatched each at its own angle, outlined each in its own dashes (its inks are greys); the rule
  // over each row's name in its grey. (This asked the footprints' hatch and dashes too, of the little plan the
  // axonometry replaces: see above.)
  {
    const h = slideIn('heron').figureHtml;
    const rows = withTemplate(templateFor('feasibility', 'heron'), () => homes.filter((e) => e.p.sc.id !== 'standsToday').map((e) => ({ id: e.p.sc.id, key: e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), ...pathLook(e.p.sc.id as ComparedId) })));
    check('heron: each row\'s swatch hatched at its path\'s angle, its outline in its dashes, its rule in its grey', rows.length >= 3 && new Set(rows.map((r) => r.angle)).size === rows.length && new Set(rows.map((r) => pathDash(r.dash, 0.7))).size === rows.length
      && rows.every((r) => new RegExp(`<pattern id="solar-chip-${r.key}"[^>]*patternTransform="rotate\\(${r.angle}\\)"><path [^>]*stroke="${r.ink}"`).test(h)
        && h.includes(`stroke="${r.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(r.dash, 0.7)}"`) && h.includes(`border-top:0.35mm solid ${r.ink}`)),
      rows.map((r) => `${r.id} ${r.ink} ${r.angle}`).join(', '));
    // and its axonometries in black, greys and the hours' greys alone: walls in their bands or the white that does not
    // count, roofs pale, the site's line in its ink
    const allowed = new Set(withTemplate(templateFor('feasibility', 'heron'), () => [...sunBands().map((b) => b.fill), '#d9d9d6', '#f1f1f1', '#ffffff', siteLineInk()]).map((c) => c.toLowerCase()));
    const axo = [...h.matchAll(/<g data-solar-axo="[a-z_]+"[\s\S]*?<\/svg>/g)].map((m) => m[0]).join('');
    const ink = withTemplate(templateFor('feasibility', 'heron'), () => templateFor('feasibility', 'heron').ink.toLowerCase());
    const odd = [...new Set([...axo.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()))].filter((c) => !allowed.has(c) && c !== ink);
    check('heron: its axonometries in its ink, greys and the hours\' greys alone', axo.length > 0 && odd.length === 0, odd.join(', '));
  }
}

// ---- Kingfisher: the hours as hatches, a heat map in lines (src/render/sunHatch.ts) ----------------------------
// (Z. 2026-12: "on the other hand. the solar analysis - hours of sun on facade for kingfisher should be done more like
// heatmap hatches, not colours". Kingfisher's cells, the walls of its axonometries and its key were its seven colours
// of hours, as the other looks' are. Each band is a hatch now: the table, then the page cell by cell, the key and the
// words. The other looks are asked for their colours above, as they were.)
{
  const kf = <T,>(run: () => T): T => withTemplate(templateFor('feasibility', 'kingfisher'), run);
  const bands = kf(() => sunBands());
  // (the band of an hour count by the shared table, facadeElevation.ts, not by the hatches' own reading of it)
  const bandIndex = (hours: number) => kf(() => bands.findIndex((b) => b.label === bandOf(hours).label));
  // (the share of the paper a hatch inks: where the two sets of a mesh cross, the ink lies once)
  const cover = (h: SunHatch) => 1 - h.sets.reduce((t, st) => t * (1 - st.width / st.pitch), 1);
  const sig = (h: SunHatch) => `${h.ink} ${h.sets.map((st) => `${st.angle}/${st.pitch}/${st.width}`).join(' ')}`;
  // (a hatch with its ink taken away, as a grey print keeps it: its lines and the way they lean; and its lines alone)
  const grey = (h: SunHatch) => h.sets.map((st) => `${st.angle}/${st.pitch}/${st.width}`).join(' ');
  const lines = (h: SunHatch) => h.sets.map((st) => `${st.pitch}/${st.width}`).join(' ');

  // the table: seven hatches read as a heat scale, for the two hours of the Sydney metropolitan area and the three of elsewhere
  check('kingfisher hatches: the bands by their place are the shared table\'s', [0, 0.25, 0.75, 1, 1.5, 2, 2.75, 3, 3.5, 4, 4.25, 5, 5.75, 6].every((v) => kf(() => sunBandIndex(v)) === bandIndex(v)) && bandIndex(0) === 0 && bandIndex(2) === 3 && bandIndex(6) === 6);
  check('kingfisher hatches: in its own inks, the deep blue of its site line and the terracotta of its palette, both lines of the line look', SUN_HATCH_INK.cool === KF_LINE.deep && SUN_HATCH_INK.cool === '#1b38b7' && SUN_HATCH_INK.warm === '#c8553a'
    && SUN_HATCH_INK.warm === TEMPLATES.find((tp) => tp.id === 'kingfisher')?.siteMark?.ink, `${SUN_HATCH_INK.cool} ${SUN_HATCH_INK.warm}`);
  for (const hours of [2, 3]) {
    const t = kf(() => sunHatches(hours)), from = kf(() => warmFrom(hours)), name = `kingfisher hatches, ${hours} h asked`;
    const singles = (side: 'cool' | 'warm') => t.filter((h, i) => h.sets.length === 1 && (side === 'cool' ? i < from : i >= from));
    check(`${name}: seven, one a band, in the bands' words`, t.length === 7 && t.every((h, i) => h.label === bands[i].label), t.map((h) => h.label).join(', '));
    check(`${name}: every band short of the hours in the blue, every band with them in the terracotta`, from === hours + 1 && t.every((h, i) => h.ink === (i < from ? SUN_HATCH_INK.cool : SUN_HATCH_INK.warm)), `from band ${from}: ${t.map((h) => h.ink).join(' ')}`);
    // (every band's first set is its leaning lines, the meshes' too: down to the right short of the hours, up with them)
    const leans = [t.slice(0, from), t.slice(from)].map((side) => [...new Set(side.map((h) => h.sets[0].angle))]);
    check(`${name}: the two sides lean opposite ways, a band's side told with no colour; no line level, upright or at an option's 45°`, leans[0].length === 1 && leans[1].length === 1 && leans[0][0] === -leans[1][0] && leans[1][0] === 60
      && t.every((h) => h.sets.every((st) => ![0, 45, 90].includes(Math.abs(st.angle)))), JSON.stringify(leans));
    // (the ends were both lines crossed at 60° either way. Each is a mesh now, its leaning lines and a second set as
    // close and as heavy, square to them)
    check(`${name}: none and five hours and over a mesh, each the end of its ink, its second set square to its leaning lines; every band between a single hatch`, t.every((h, i) => h.sets.length === (i === 0 || i === 6 ? 2 : 1))
      && [t[0], t[6]].every((h) => Math.abs(h.sets[0].angle - h.sets[1].angle) === 90 && h.sets[0].pitch === h.sets[1].pitch && h.sets[0].width === h.sets[1].width), `${sig(t[0])} | ${sig(t[6])}`);
    // (two sets that lean the same angle either way repeat together along the page's level and its upright, where a
    // screen's pixels run: a viewer's picture of them beat into stripes. No mesh's two sets are a mirror of each
    // other: the line half way between them lies 15° or more off both)
    const offAxis = t.filter((h) => h.sets.length === 2).map((h) => ((((h.sets[0].angle + h.sets[1].angle) / 2) % 90) + 90) % 90);
    check(`${name}: no mesh one lean mirrored: its two sets repeat together along no row or column of pixels`, offAxis.length === 2 && offAxis.every((v) => v >= 15 && v <= 75), offAxis.join(', '));
    check(`${name}: no pitch under 0.35 mm (two pixels of the 2384 px preview), paper left between the lines`, SUN_HATCH_MIN_PITCH >= 0.35 && (SUN_HATCH_MIN_PITCH * 2384) / 420 >= 1.95
      && t.every((h) => h.sets.every((st) => st.pitch >= SUN_HATCH_MIN_PITCH && st.width >= 0.08 && st.width <= 0.45 * st.pitch)), t.map(sig).join(' | '));
    const cv = t.map(cover);
    check(`${name}: on each side the hatch denser and heavier the further from the hours asked`, cv.slice(0, from).every((v, i) => i === 0 || v < cv[i - 1] - 0.05) && cv.slice(from).every((v, i, a) => i === 0 || v > a[i - 1] + 0.05), cv.map((v) => v.toFixed(2)).join(' '));
    check(`${name}: each single hatch a quarter closer than the one before, to be told apart in a cell of 1 to 3 mm`, (['cool', 'warm'] as const).every((side) => { const ps = singles(side).map((h) => h.sets[0].pitch).sort((a, b) => b - a); return ps.every((v, i) => i === 0 || ps[i - 1] / v >= 1.25); }), t.map(sig).join(' | '));
    // (the open hatch and the next were 0.92 and 0.58 mm apart, lines of 0.09 and 0.13 mm: in an axonometry's cell of
    // 1.1 mm each showed two lines and they read alike. The next is half as wide again in its line now and lays two
    // and a half times the ink or more, told from the open one by its weight where the count of lines is the same)
    const steps = (['cool', 'warm'] as const).map((side) => singles(side).sort((p, q) => q.sets[0].pitch - p.sets[0].pitch)).filter((ss) => ss.length >= 2);
    check(`${name}: the single hatch next to the open one plainly heavier, its line half as wide again and its ink two and a half times`, steps.length === 2 && steps.every((ss) => ss[1].sets[0].width / ss[0].sets[0].width >= 1.5 && cover(ss[1]) / cover(ss[0]) >= 2.5),
      steps.map((ss) => `${grey(ss[0])} → ${grey(ss[1])}`).join(' | '));
    // (and by its count: a wall cell of Lidcombe's axonometries, at 1:2 000, is about 1.1 mm by 1.27 mm. Across such a
    // cell, wherever it lies on the lattice, lines 60° from level 0.92 mm apart fall once or twice, and those 0.58 mm
    // apart twice or three times: two lines each was the common case. The next hatch falls three times or more now)
    const across = (h: SunHatch) => (1.1 * Math.sin(Math.PI / 3) + 1.27 * Math.cos(Math.PI / 3)) / h.sets[0].pitch;
    check(`${name}: in the smallest cell, 1.1 mm by 1.27 mm, the open hatch one or two lines and the next three or more`, steps.length === 2 && steps.every((ss) => across(ss[0]) < 2 && across(ss[1]) >= 3),
      steps.map((ss) => `${across(ss[0]).toFixed(2)} and ${across(ss[1]).toFixed(2)} pitches across the cell`).join(' | '));
    // (none and five hours and over were one hatch in two inks, alike in a grey print: the claim that no colour was
    // needed did not hold for the two ends. Their lines differ now, in pitch and in weight)
    check(`${name}: no two bands alike, with their ink or with it taken away`, new Set(t.map(sig)).size === 7 && new Set(t.map(grey)).size === 7, t.map(sig).join(' | '));
    check(`${name}: the two ends differ in their lines, not in ink and lean alone: a quarter apart or more in pitch and in weight`, lines(t[0]) !== lines(t[6])
      && Math.max(t[0].sets[0].pitch, t[6].sets[0].pitch) / Math.min(t[0].sets[0].pitch, t[6].sets[0].pitch) >= 1.25 && Math.max(t[0].sets[0].width, t[6].sets[0].width) / Math.min(t[0].sets[0].width, t[6].sets[0].width) >= 1.25, `${grey(t[0])} | ${grey(t[6])}`);
  }
  // the line between two cells finer than any line of a hatch, by its figures (this asked only that a cell's line was
  // no wider than the constant the page draws it with)
  check('kingfisher hatches: the line between cells 0.06 mm in the strips and 0.04 mm in the axonometries, finer than any hatch line', SUN_GRID_MM.strip === 0.06 && SUN_GRID_MM.axo === 0.04
    && [2, 3].every((hours) => kf(() => sunHatches(hours)).every((h) => h.sets.every((st) => st.width > SUN_GRID_MM.strip + 0.02))), JSON.stringify(SUN_GRID_MM));

  // on a screen: no stripes. The two ends were lines at 60° both ways, 0.44 mm apart: read in a PDF viewer at about a
  // hundred pixels to the inch (an A3 page 1 500 to 2 000 pixels wide) those two fields broke into light and dark
  // stripes a few millimetres wide, where every other hatch stayed even. A viewer draws each set of lines on its own,
  // a pixel darkened by the share of it the lines cover, one set over the other; where the two sets repeat together
  // once a pixel the ink where they cross is counted twice here and not at all a millimetre on. Each hatch is drawn
  // so here, at every zoom from 84 to 132 pixels to the inch, and blurred as the eye blurs it (0.8 mm): the tone of
  // the field swings by under a twentieth, where the mesh that was swings by more than a tenth.
  {
    const viewerSwing = (sets: { angle: number; pitch: number; width: number }[], dpi: number): number => {
      const px = dpi / 25.4, W = Math.floor(40 * px), H = Math.floor(12 * px), SS = 6, paper = new Float64Array(W * H).fill(1);
      for (const st of sets) {
        const a = (st.angle * Math.PI) / 180, nx = Math.sin(a) / (px * st.pitch), ny = Math.cos(a) / (px * st.pitch), half = st.width / (2 * st.pitch);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          let on = 0;
          for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const c = (x + (i + 0.5) / SS) * nx + (y + (j + 0.5) / SS) * ny; if (Math.abs(c - Math.round(c)) <= half) on++; }
          paper[y * W + x] *= 1 - on / (SS * SS);
        }
      }
      // (the eye's blur, each way in turn; the field's edge left out, where the blur has less than its width to read)
      const sg = 0.8 * px, R = Math.ceil(2.5 * sg), k = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sg * sg))), kSum = k.reduce((t, v) => t + v, 0);
      const across = new Float64Array(W * H);
      for (let y = 0; y < H; y++) for (let x = R; x < W - R; x++) { let t = 0; for (let i = -R; i <= R; i++) t += (1 - paper[y * W + x + i]) * k[i + R]; across[y * W + x] = t / kSum; }
      let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
      for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) { let t = 0; for (let i = -R; i <= R; i++) t += across[(y + i) * W + x] * k[i + R]; t /= kSum; lo = Math.min(lo, t); hi = Math.max(hi, t); sum += t; n++; }
      return (hi - lo) / (sum / n);
    };
    const zooms = Array.from({ length: 25 }, (_, i) => 84 + 2 * i);
    const worst = (sets: { angle: number; pitch: number; width: number }[]) => Math.max(...zooms.map((dpi) => viewerSwing(sets, dpi)));
    const seen = new Map<string, number>();
    for (const hours of [2, 3]) for (const h of kf(() => sunHatches(hours))) if (!seen.has(grey(h))) seen.set(grey(h), worst(h.sets));
    const was = worst([{ angle: 60, pitch: 0.44, width: 0.17 }, { angle: -60, pitch: 0.44, width: 0.17 }]);
    check('kingfisher hatches: every one an even tone in a PDF viewer at a screen\'s zoom, 84 to 132 pixels to the inch; the mesh at 60° both ways, as it was, in stripes', [...seen.values()].every((v) => v < 0.05) && seen.size >= 8 && was > 0.1,
      `${[...seen].map(([g, v]) => `${g}: ${(v * 100).toFixed(1)}%`).join('; ')}; as it was ${(was * 100).toFixed(1)}%`);
  }

  // the page, read back: its drawings' cells, their fine lines, the fields of hatch over them and the lines of each field
  type Ring = [number, number][];
  const ringsOf = (d: string): Ring[] => {
    const out: Ring[] = [];
    let x = 0, y = 0;
    for (const m of d.matchAll(/([MLHVZ])(-?[\d.]+)?(?:,(-?[\d.]+))?/g)) {
      if (m[1] === 'M') { x = Number(m[2]); y = Number(m[3]); out.push([[x, y]]); }
      else if (m[1] === 'L') { x = Number(m[2]); y = Number(m[3]); out[out.length - 1].push([x, y]); }
      else if (m[1] === 'H') { x = Number(m[2]); out[out.length - 1].push([x, y]); }
      else if (m[1] === 'V') { y = Number(m[2]); out[out.length - 1].push([x, y]); }
    }
    return out;
  };
  const inRing = (q: [number, number], rg: Ring) => { let inside = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > q[1]) !== (rg[j][1] > q[1]) && q[0] < ((rg[j][0] - rg[i][0]) * (q[1] - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) inside = !inside; return inside; };
  // (by the clip's own rule, even-odd: a shape inside a cell is a gap)
  const inField = (q: [number, number], rings: Ring[]) => rings.filter((rg) => inRing(q, rg)).length % 2 === 1;
  interface Field { band: number; rings: Ring[]; sets: { angle: number; pitch: number; width: number; ink: string; strokeW: number; d: string }[] }
  const FIELD = /<clipPath id="([^"]+)"><path d="([^"]+)" clip-rule="evenodd"\/><\/clipPath><g data-sun-hatch="(\d)" clip-path="url\(#\1\)">((?:<path data-hatch-set="[^"]+" d="[^"]*" fill="none" stroke="#[0-9a-f]{6}" stroke-width="[\d.]+"\/>)+)<\/g>/g;
  const fieldsOf = (svg: string): Field[] => [...svg.matchAll(FIELD)].map((m) => ({ band: Number(m[3]), rings: ringsOf(m[2]),
    sets: [...m[4].matchAll(/<path data-hatch-set="(-?[\d.]+)\/([\d.]+)\/([\d.]+)" d="([^"]*)" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"\/>/g)].map((q) => ({ angle: Number(q[1]), pitch: Number(q[2]), width: Number(q[3]), d: q[4], ink: q[5], strokeW: Number(q[6]) })) }));
  /**
   * A drawing's faults, a face (or a wall of an axonometry) at a time: every cell with windows wholly under one field,
   * that of its hours' band; a blank cell under none, with no line; each cell's fine line its band's ink at half
   * strength; every field's lines the table's for its band, each on the page's lattice (`top`: where the drawing
   * stands on the page), and every line of the lattice that crosses a cell drawn right across it.
   */
  const faultsOf = (part: string, cells: { h: string; poly: Ring; stroke?: string; strokeW?: number }[], table: SunHatch[], top: number, where: string, gridMm: number): string[] => {
    const out: string[] = [], fields = fieldsOf(part);
    if ((part.match(/data-sun-hatch=/g) ?? []).length !== fields.length || (part.match(/data-hatch-set=/g) ?? []).length !== fields.reduce((t, f) => t + f.sets.length, 0)) out.push(`${where}: a hatch not drawn as a field of plain lines cut to its cells`);
    const lines = fields.map((f) => f.sets.map((st) => {
      const a = (st.angle * Math.PI) / 180, n = [Math.sin(a), Math.cos(a)], dir = [Math.cos(a), -Math.sin(a)];
      const segs = [...st.d.matchAll(/M(-?[\d.]+),(-?[\d.]+)L(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [[Number(m[1]), Number(m[2])], [Number(m[3]), Number(m[4])]]);
      const byK = new Map<number, [number, number]>();
      for (const sg of segs) {
        const cs = sg.map((q) => (q[0] * n[0] + (q[1] + top) * n[1]) / st.pitch), k = Math.round(cs[0]);
        if (cs.some((c) => Math.abs(c - k) > 0.02)) out.push(`${where}: a line of band ${f.band} off the page's lattice (${cs.map((c) => c.toFixed(3)).join(', ')})`);
        const ts = sg.map((q) => q[0] * dir[0] + q[1] * dir[1]);
        byK.set(k, [Math.min(...ts), Math.max(...ts)]);
      }
      return { n, dir, byK };
    }));
    fields.forEach((f, fi) => {
      const want = table[f.band];
      if (!want || f.sets.length !== want.sets.length || f.sets.some((st, i) => st.angle !== want.sets[i].angle || st.pitch !== want.sets[i].pitch || st.width !== want.sets[i].width || st.strokeW !== want.sets[i].width || st.ink !== want.ink))
        out.push(`${where}: field ${fi} of band ${f.band} not its band's hatch (${f.sets.map((st) => `${st.angle}/${st.pitch}/${st.strokeW} ${st.ink}`).join(' ')})`);
    });
    for (const c of cells) {
      const cx = c.poly.reduce((t, q) => t + q[0], 0) / c.poly.length, cy = c.poly.reduce((t, q) => t + q[1], 0) / c.poly.length;
      // (four points of it, each a sixth of the way from a corner to its middle: clear of a figure's gap at the middle)
      const probes = c.poly.map((q): [number, number] => [q[0] + (cx - q[0]) / 6, q[1] + (cy - q[1]) / 6]);
      const over = probes.map((q) => fields.map((f, fi) => (inField(q, f.rings) ? fi : -1)).filter((fi) => fi >= 0));
      if (c.h === 'blank') {
        if (over.some((o) => o.length) || c.stroke) out.push(`${where}: a blank cell hatched or lined`);
        continue;
      }
      const band = bandIndex(Number(c.h));
      if (over.some((o) => o.length !== 1 || fields[o[0]].band !== band)) { out.push(`${where}: a cell of ${c.h} h (band ${band}) under ${over.map((o) => o.map((fi) => fields[fi].band).join('+') || 'nothing').join(', ')}`); continue; }
      if (c.stroke !== tint(table[band].ink, 0.5) || !((c.strokeW ?? 1) <= gridMm + 1e-9)) out.push(`${where}: a cell of ${c.h} h lined ${c.stroke} ${c.strokeW} mm, not finely in its own ink at half strength`);
      // every line of the lattice that crosses the cell, drawn right across it
      const fi = over[0][0];
      fields[fi].sets.forEach((st, si) => {
        const { n, dir, byK } = lines[fi][si];
        const cs = c.poly.map((q) => (q[0] * n[0] + (q[1] + top) * n[1]) / st.pitch);
        for (let k = Math.ceil(Math.min(...cs) + 0.05); k <= Math.floor(Math.max(...cs) - 0.05); k++) {
          // (where line k crosses the cell: between the two of its sides it cuts)
          const ts: number[] = [];
          c.poly.forEach((q, i) => { const r = c.poly[(i + 1) % c.poly.length], c0 = cs[i] - k, c1 = cs[(i + 1) % c.poly.length] - k; if ((c0 > 0) !== (c1 > 0)) { const u = c0 / (c0 - c1), x = q[0] + (r[0] - q[0]) * u, yy = q[1] + (r[1] - q[1]) * u; ts.push(x * dir[0] + yy * dir[1]); } });
          const got = byK.get(k);
          if (ts.length < 2) continue;
          if (!got || got[0] > Math.min(...ts) + 0.02 || got[1] < Math.max(...ts) - 0.02) { out.push(`${where}: line ${k} of band ${band} ${got ? 'stops short in' : 'missing from'} a cell of ${c.h} h`); break; }
        }
      });
    }
    return out;
  };
  const rectPoly = (x: number, y: number, w: number, h: number): Ring => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  /** A Kingfisher page read whole: its faults, and what was read. */
  const readPage = (page: string, hours: number) => {
    const table = kf(() => sunHatches(hours)), faults: string[] = [], jointFaults: string[] = [];
    let cells = 0, axoCells = 0, fields = 0, blank = 0, figures = 0, joints = 0, narrow = 0;
    const svgs = [...page.matchAll(/<svg class="abs" data-solar-strips="([a-z_]+)"[^>]*style="left:0mm;top:([\d.]+)mm[^>]*>([\s\S]*?)<\/svg>/g)].map((m) => ({ key: m[1], top: Number(m[2]), body: m[3] }));
    for (const sv of svgs) {
      const at = sv.body.indexOf('<g data-solar-axo='), strips = sv.body.slice(0, at), axo = sv.body.slice(at);
      // (a face at a time: its white ground, its cells' lines, its fields, its figures)
      strips.split('<rect data-face-ground="1"').slice(1).forEach((chunk, fi) => {
        const where = `${sv.key} face ${fi}`;
        if (!/^ x="[-\d.]+" y="[-\d.]+" width="[\d.]+" height="[\d.]+" fill="#ffffff"\/>/.test(chunk)) faults.push(`${where}: its ground not white`);
        // the hair of white between the wall's hatches and its frame (SUN_JOINT_MM): one, white, from the wall's outline
        // in and none of it outside, a fifth of the wall's shorter side at most; laid over the wall's hatches, and under
        // its figures and its frame
        {
          const g = (/^ x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(chunk)?.slice(1) ?? ['0', '0', '0', '0']).map(Number);
          const js = [...chunk.matchAll(/<rect data-face-joint="1" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none" stroke="(#[0-9a-fA-F]{6})" stroke-width="([\d.]+)"\/>/g)];
          const want = Math.min(SUN_JOINT_MM, Math.min(g[2], g[3]) / 5), frameAt = chunk.search(new RegExp(`${RECT} stroke="#`)), figureAt = chunk.indexOf('<text data-hours-in=');
          joints += count(chunk, 'data-face-joint='); narrow += want < SUN_JOINT_MM - 1e-9 ? 1 : 0;
          if (js.length !== 1 || count(chunk, 'data-face-joint=') !== 1) jointFaults.push(`${where}: ${count(chunk, 'data-face-joint=')} joints, ${js.length} of them read`);
          else {
            const [jx, jy, jw, jh] = js[0].slice(1, 5).map(Number), j = Number(js[0][6]), at = js[0].index ?? -1;
            if (js[0][5].toLowerCase() !== '#ffffff') jointFaults.push(`${where}: its joint ${js[0][5]}, not white`);
            if (!near(j, want, 0.0016)) jointFaults.push(`${where}: its joint ${j} mm wide, not ${want.toFixed(3)} (a wall ${g[2]} by ${g[3]} mm)`);
            if (![jx - j / 2 - g[0], jy - j / 2 - g[1], jw + j - g[2], jh + j - g[3]].every((v) => Math.abs(v) <= 0.0075)) jointFaults.push(`${where}: its joint not from the wall's outline in (${jx}, ${jy}, ${jw} by ${jh}, ${j} wide; the wall ${g.join(', ')})`);
            if (at < chunk.lastIndexOf('data-hatch-set=') || frameAt < at || (figureAt >= 0 && figureAt < at)) jointFaults.push(`${where}: its joint not over its hatches and under its figures and its frame`);
          }
        }
        const cs = [...chunk.matchAll(/<rect data-h="([^"]+)" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"(?: stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)")?\/>/g)]
          .map((m) => ({ h: m[1], poly: rectPoly(Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])), stroke: m[6], strokeW: m[7] === undefined ? undefined : Number(m[7]) }));
        if (cs.length !== (chunk.match(/<rect data-h=/g) ?? []).length) faults.push(`${where}: a cell not drawn as a fine line`);
        cells += cs.length; blank += cs.filter((c) => c.h === 'blank').length; fields += fieldsOf(chunk).length;
        faults.push(...faultsOf(chunk, cs, table, sv.top, where, SUN_GRID_MM.strip));
        // a cell's hours, where written: in a gap of its band's hatch, inside its cell, with no white drawn round or under them
        for (const m of chunk.matchAll(/<text data-hours-in="(\d)" x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="middle" font-size="1.6">([\d.]+)<\/text>/g)) {
          figures++;
          const q: [number, number] = [Number(m[2]), Number(m[3]) - 0.55], cell = cs.find((c) => inRing(q, c.poly)), fs = fieldsOf(chunk).filter((f) => f.band === Number(m[1]));
          const gap = fs.flatMap((f) => f.rings).find((rg) => rg.length === 4 && inRing(q, rg) && cell !== undefined && rg.every((p) => inRing([p[0] + (q[0] - p[0]) * 1e-3, p[1] + (q[1] - p[1]) * 1e-3], cell.poly)));
          const w = gap ? Math.max(...gap.map((p) => p[0])) - Math.min(...gap.map((p) => p[0])) : 0, hh = gap ? Math.max(...gap.map((p) => p[1])) - Math.min(...gap.map((p) => p[1])) : 0;
          // (the gap the figure's size and a little over, no more: as wide as its cell it would leave the cell with no hatch,
          // read as a blank wall)
          if (!cell || Number(cell.h) !== Number(m[4]) || bandIndex(Number(m[4])) !== Number(m[1]) || !gap || fs.some((f) => inField(q, f.rings)) || w < m[4].length * 0.9 || hh < 1.9 || w > m[4].length * 0.95 + 0.72 || hh > 2.02)
            faults.push(`${where}: the figure ${m[4]} not in a gap of its band's hatch within its cell, the figure's size and a little over (${w.toFixed(2)} by ${hh.toFixed(2)} mm)`);
        }
      });
      // its axonometry, a wall at a time
      // (each wall's edge after its cells: it was any ink a tenth of a millimetre wide, the page's black; the frames'
      // blue now, a quarter wider, as "Kingfisher: the drawing with no black" asks below)
      for (const m of axo.matchAll(new RegExp(`<g data-axo-wall="([^"]+)"><path d="[^"]+" fill="(#[0-9a-fA-F]{6})"/>([\\s\\S]*?)<path d="[^"]+" fill="none" stroke="${SUN_LINE.frame}" stroke-width="0\\.125" stroke-linejoin="round"/></g>`, 'g'))) {
        const where = `${sv.key} wall ${m[1]}`;
        if (m[2] !== '#ffffff') faults.push(`${where}: not white under its hatches (${m[2]})`);
        const cs = [...m[3].matchAll(/<path data-axo-h="([^"]+)" d="([^"]+)" fill="none"(?: stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)")?\/>/g)].map((q) => ({ h: q[1], poly: ringsOf(q[2])[0], stroke: q[3], strokeW: q[4] === undefined ? undefined : Number(q[4]) }));
        if (cs.length !== (m[3].match(/data-axo-h=/g) ?? []).length) faults.push(`${where}: a cell not drawn as a fine line`);
        axoCells += cs.length; blank += cs.filter((c) => c.h === 'blank').length; fields += fieldsOf(m[3]).length;
        faults.push(...faultsOf(m[3], cs, table, sv.top, where, SUN_GRID_MM.axo));
      }
      const roofs = [...axo.matchAll(/<path data-axo-roof="\d+" d="[^"]+" fill="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
      if (!roofs.length || roofs.some((c) => c !== '#ffffff')) faults.push(`${sv.key}: its roofs not white (${roofs.join(' ')})`);
    }
    return { faults, jointFaults, cells, axoCells, fields, blank, figures, joints, narrow, rows: svgs.length };
  };
  const strip = (h: string) => [...h.matchAll(/<rect data-h="([^"]+)" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).join(' ')).join('|');
  const walls = (h: string) => [...h.matchAll(/<path data-axo-h="([^"]+)" d="([^"]+)"/g)].map((m) => m.slice(1).join(' ')).join('|');

  const page = slideIn('kingfisher').figureHtml;
  {
    const r = readPage(page, 2);
    check('kingfisher: every cell of every strip and of every wall of the axonometries under the hatch of its hours, an even field on the page\'s lattice', r.faults.length === 0 && r.rows === drawn.length && r.cells > 1000 && r.axoCells > 500 && r.fields > 50,
      `${r.rows} rows, ${r.cells} cells, ${r.axoCells} in the axonometries, ${r.fields} fields; ${r.faults.length} faults: ${r.faults.slice(0, 4).join('; ')}`);
    // (the same cells as the looks that colour them, each where it was: the hatches are how they are drawn, not what is drawn)
    check('kingfisher: the cells Flamingo colours, every one, each in its place', strip(page) === strip(html) && walls(page) === walls(html) && strip(page).length > 1000);
    check('kingfisher: no hatch is a pattern (Chromium prints one as a coarse picture) but each option\'s own swatch, dashed and at 45°; no line of a band dashed',
      [...page.matchAll(/<pattern id="([^"]+)"/g)].every((m) => m[1].startsWith('solar-chip-')) && !/data-hatch-set="[^"]+"[^>]*stroke-dasharray/.test(page) && /<pattern id="solar-chip-[a-z_]+"[^>]*patternTransform="rotate\(45\)"><path [^>]*stroke-dasharray=/.test(page));
    check('kingfisher: no word of the page in a white outline or on a white plate', !/<text\b[^>]*(?:paint-order|stroke=)/.test(page) && !/data-hours-gap/.test(page));
    // between two walls of one hatch the frame's pale line was lost, drawn straight on the hatches: the walls with no
    // sun side by side on Maroubra's page read as one blue block, where a black line had cut each wall off. Each
    // wall's hatches stop a hair short of its frame, so the line stands in white on any field (SUN_JOINT_MM)
    const px = 420 / 2384, white = SUN_JOINT_MM - (0.18 * SUN_LINE.wide) / 2;
    check('kingfisher: the white between a wall\'s hatches and its frame a pixel of the 2384 px preview or more each side of the line, and under the closest hatch\'s pitch', white >= px && SUN_JOINT_MM < SUN_HATCH_MIN_PITCH,
      `${white.toFixed(4)} mm clear of the line, a pixel ${px.toFixed(4)} mm; ${SUN_JOINT_MM} mm in all, the closest pitch ${SUN_HATCH_MIN_PITCH}`);
    check('kingfisher: every wall of every strip with that white inside it, from its outline in and none of it outside, over its hatches and under its frame', r.jointFaults.length === 0 && r.joints > 40 && r.joints === count(page, '<rect data-face-ground="1"'),
      `${r.joints} joints of ${count(page, '<rect data-face-ground="1"')} walls; ${r.jointFaults.length} faults: ${r.jointFaults.slice(0, 3).join('; ')}`);
    // (a narrow wall: a return 1.2 m deep in a building's east wall, 1.2 mm at 1:1 000. A fifth of it at each side at
    // most, so three fifths of it keep its hatch; the full 0.3 mm each side would leave half)
    {
      const at = (x: number, y: number) => [151.2 + x / 92400, -33.9 + y / 111320];
      const stepped = { ...bundle, existing: [{ footprintSqm: 28 * 39 + 1.2 * 12, heightM: 37.2, rings: [[at(5, 5), at(33, 5), at(33, 20), at(34.2, 20), at(34.2, 32), at(33, 32), at(33, 44), at(5, 44), at(5, 5)]] }] } as FeasibilityBundle;
      const sS = feasibilityStudy(stepped), hS = kf(() => solarAnalysisSlide(stepped, sS, deckOrder(stepped, sS, pathsOf(stepped, sS)).paths as SolarEntry[], 30, 31)).figureHtml, rS = readPage(hS, 2);
      const thin = [...hS.matchAll(/<rect data-face-joint="1"[^>]* stroke-width="([\d.]+)"\/>/g)].map((m) => Number(m[1])).filter((v) => v < SUN_JOINT_MM);
      check('kingfisher: a narrow wall keeps its hatch, the white a fifth of its width at each side at most', rS.faults.length === 0 && rS.jointFaults.length === 0 && rS.narrow >= 2 && thin.length === rS.narrow && thin.every((v) => v === 0.24),
        `${rS.narrow} narrow walls, their joints ${thin.join(' ')}; ${rS.jointFaults.slice(0, 3).join('; ')}`);
    }
  }

  // the little building of the key, on a page that asks `hours`: its east wall in the hatch of 2–3 h and its north
  // wall in that of 5 h and over, each as that page's own scale draws the band ('' where both are)
  const keyWalls = (h: string, hours: number): string => {
    const table = kf(() => sunHatches(hours)), fs = fieldsOf(h.slice(h.indexOf('data-key-wall="east"'), h.indexOf('data-face-key')));
    return [3, 6].map((band, i) => { const f = fs[i], want = table[band]; return f && f.band === band && f.sets.length === want.sets.length && f.sets.every((st, k) => st.ink === want.ink && st.angle === want.sets[k].angle && st.pitch === want.sets[k].pitch && st.strokeW === want.sets[k].width) ? '' : `band ${band} drawn ${f ? f.sets.map((st) => `${st.ink} ${st.angle}/${st.pitch}/${st.strokeW}`).join(' + ') : 'not at all'}`; }).filter(Boolean).join('; ');
  };
  // the key: the seven hatches in their order, each with its hours; under them which ink is which side of the hours asked
  const keyOf = (svg: string, hours: number, name: string) => {
    const table = kf(() => sunHatches(hours)), from = kf(() => warmFrom(hours));
    const sw = [...svg.matchAll(/<g data-sun-key-band="(\d)">([\s\S]*?)<path d="M([\d.]+),[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.1"\/><text x="([\d.]+)" y="[\d.]+" font-size="2\.2">([^<]*)<\/text><\/g>/g)]
      .map((m) => ({ i: Number(m[1]), f: fieldsOf(m[2]), x: Number(m[3]), ink: m[4], label: m[6] }));
    check(`${name}: seven swatches in the bands' order, each its band's hatch with its hours beside it`, sw.length === 7 && sw.every((v, i) => v.i === i && v.label === table[i].label && v.ink === table[i].ink && v.f.length === 1 && v.f[0].band === i
      && v.f[0].sets.length === table[i].sets.length && v.f[0].sets.every((st, k) => st.angle === table[i].sets[k].angle && st.pitch === table[i].sets[k].pitch && st.strokeW === table[i].sets[k].width && st.ink === table[i].ink)
      && (i === 0 || v.x > sw[i - 1].x + 4.6)) && !/fill="#(?!ffffff)[0-9a-fA-F]{6}"/.test(svg), sw.map((v) => `${v.i} ${v.label}`).join(', '));
    const sides = [...svg.matchAll(/<g data-sun-key-side="(short|sun)"><path d="M([\d.]+),[\d.]+V[\d.]+H([\d.]+)V[\d.]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.2"\/><text x="([\d.]+)"[^>]*>([^<]*)<\/text><\/g>/g)]
      .map((m) => ({ side: m[1], x0: Number(m[2]), x1: Number(m[3]), ink: m[4], tx: Number(m[5]), words: m[6] }));
    const hw = `${hours} h`;
    check(`${name}: a rule in each ink under its swatches, saying which side of the ${hours} hours it is and which way it thickens`, sides.length === 2 && sw.length === 7
      && sides[0].side === 'short' && sides[0].ink === SUN_HATCH_INK.cool && sides[0].x0 === sw[0].x && sides[0].x1 >= sw[from - 1].x + 4.6 && sides[0].x1 < sw[from].x && sides[0].words.startsWith(`UNDER ${hw}`)
      && sides[1].side === 'sun' && sides[1].ink === SUN_HATCH_INK.warm && sides[1].x0 === sw[from].x && sides[1].x1 >= sw[6].x + 4.6 && sides[1].words.startsWith(`${hw} OR MORE`), sides.map((v) => `${v.side} ${v.x0}–${v.x1} ${v.ink} ${v.words}`).join(' | '));
    return sides;
  };
  {
    const key = /<svg data-sun-key="1"[^>]*>([\s\S]*?)<\/svg>/.exec(page)?.[1] ?? '';
    const sides = keyOf(key, 2, 'kingfisher key');
    check('kingfisher key: its words in full, "denser hatch, less sun" under two hours and "more sun" from them', sides[0]?.words === 'UNDER 2 h: DENSER HATCH, LESS SUN' && sides[1]?.words === '2 h OR MORE: DENSER HATCH, MORE SUN', sides.map((v) => v.words).join(' | '));
    // (where three hours are asked, the 2–3 h band is short of them: the key and the hatches turn at three)
    keyOf(kf(() => sunHatchKey(0, 0, 3)), 3, 'kingfisher key, 3 h asked');
    // (a side with one swatch has no room for the sentence: its hours alone)
    const five = kf(() => sunHatchKey(0, 0, 5)), one = kf(() => sunHatchKey(0, 0, 1));
    check('kingfisher key: a side of one swatch says its hours alone', />5 h OR MORE<\/text>/.test(five) && />UNDER 5 h: DENSER HATCH, LESS SUN<\/text>/.test(five) && />UNDER 1 h<\/text>/.test(one) && />1 h OR MORE: DENSER HATCH, MORE SUN<\/text>/.test(one));
    // the little building of the axonometries' key: its two walls in the hatches of their hours, its roof white
    check('kingfisher key: the little building\'s walls hatched as 2–3 h and 5 h and over, its roof white', /<path data-key-wall="east" d="[^"]+" fill="#ffffff"\/><clipPath id="solar-key-wall-east"><path d="[^"]+" clip-rule="evenodd"\/><\/clipPath><g data-sun-hatch="3" /.test(page)
      && /<path data-key-wall="north" d="[^"]+" fill="#ffffff"\/><clipPath id="solar-key-wall-north"><path d="[^"]+" clip-rule="evenodd"\/><\/clipPath><g data-sun-hatch="6" /.test(page)
      && fieldsOf(page.slice(page.indexOf('data-key-wall="east"'), page.indexOf('data-face-key'))).length === 2 && keyWalls(page, 2) === '');
    // a rule between two bands (2.5 hours, set in the assumptions): the inks turn where a band ends, at three, and the
    // key's words say so. They said "under 2.5 h" over a swatch of 2–3 h, which holds cells with more
    {
      const half = kf(() => sunHatchKey(0, 0, 2.5));
      check('kingfisher key: a rule of 2.5 hours turns the inks at 3, the end of the band it falls in, and says 3', kf(() => warmFrom(2.5)) === 4 && />UNDER 3 h: DENSER HATCH, LESS SUN<\/text>/.test(half) && />3 h OR MORE: DENSER HATCH, MORE SUN<\/text>/.test(half) && ![...half.matchAll(/>([^<]*)<\/text>/g)].some((m) => m[1].includes('2.5')));
    }
  }

  // the words: hatched in Kingfisher, coloured in the looks that colour
  check('kingfisher: the note and the key say hatched, roofs white', page.includes('hatched by its hours of sun.') && page.includes('walls hatched by hours, roofs white.') && !/coloured/i.test(page));
  {
    // (Heron: its greys with a hatch over them, sunHatch.ts heronSunHatches; Sami 2026-12, "can you introduce some hatch?")
    const h = slideIn('heron').figureHtml;
    check('heron: the note and the key say shaded and hatched, roofs pale, and its greys hatched over', h.includes('shaded and hatched by its hours of sun.') && h.includes('walls in greys and hatches by hours, roofs pale.') && !/coloured/i.test(h) && (h.match(/data-sun-hatch="[1-5]"/g) ?? []).length > 50 && !/data-sun-hatch="[06]"/.test(h));
  }
  {
    // (Flamingo: its colours with a hatch over them, as Heron's greys, in its navy; Sami 2026-12-13, "maybe make it hatch.
    // not sure about white squares on facade" ... "good do B")
    const h = slideIn('flamingo').figureHtml;
    check('flamingo: the note and the key say shaded and hatched, walls in colours and hatches, its colours hatched over, no white between cells', h.includes('shaded and hatched by its hours of sun.') && h.includes('walls in colours and hatches by hours, roofs pale.') && (h.match(/data-sun-hatch="[1-5]"/g) ?? []).length > 50 && !/data-sun-hatch="[06]"/.test(h) && !/<rect data-h="[\d.]+"[^>]*stroke="#ffffff"/.test(h));
  }
  for (const theme of ['canary']) {
    const h = slideIn(theme).figureHtml;
    check(`${theme}: the note and the key say coloured, roofs pale, and nothing of it is hatched by hours`, h.includes('coloured by its hours of sun.') && h.includes('walls coloured by hours, roofs pale.') && !/hatched by|data-sun-hatch|data-hatch-set|data-sun-key-band/.test(h));
  }
  // (KINGFISHER_3D=colour keeps Kingfisher's glossy colour model, axonometric.ts kfLine: its solar page in colours with it)
  {
    process.env.KINGFISHER_3D = 'colour';
    let h = '';
    try { h = slideIn('kingfisher').figureHtml; } finally { delete process.env.KINGFISHER_3D; }
    check('kingfisher, KINGFISHER_3D=colour: the hours in its colours as they were', !/data-sun-hatch|hatched by/.test(h) && bands.every((b) => h.includes(`fill="${b.fill}"`)) && h.includes('coloured by its hours of sun.'));
    // (and its drawing in the page's black and greys as it was: the inks with no black are the line look's, SUN_LINE)
    const black = pageInk('kingfisher');
    check('kingfisher, KINGFISHER_3D=colour: its drawing in the page\'s black as it was, frames, ground lines, edges and letters, none of it in the line look\'s inks', count(h, `${RECT} stroke="${black}" stroke-width="0\\.18"/>`) > 40
      && count(h, `${RECT} stroke="${black}" stroke-width="0\\.18"/>`) === count(h, `${RECT} stroke="#[0-9a-fA-F]{6}" stroke-width="[\\d.]+"/>`) && count(h, `${LINE} stroke="${black}" stroke-width="0\\.3"/>`) >= drawn.length + 1
      && count(h, `<path d="[^"]+" fill="none" stroke="${black}" stroke-width="0\\.1" stroke-linejoin="round"/></g>`) === count(h, '<g data-axo-wall="') && count(h, `<svg class="abs" data-solar-strips="[a-z_]+"[^>]* fill="${black}">`) === drawn.length
      && count(h, `data-(?:strips|axo)-head="\\d+" style="[^"]*;color:${SUN_LINE.head}"`) === 0 && count(h, `<svg data-axo-north="1"[^>]* fill="${black}"`) === count(h, 'data-axo-north='),
      `${count(h, `${RECT} stroke="${black}" stroke-width="0\\.18"/>`)} frames in black of ${count(h, `${RECT} stroke="#[0-9a-fA-F]{6}" stroke-width="[\\d.]+"/>`)}`);
    // (nor the white inside each wall's frame: that holds the hatches off the frames' pale line, and here are neither)
    check('kingfisher, KINGFISHER_3D=colour: its colours run to each wall\'s frame as they did, no white inside it', count(h, 'data-face-joint=') === 0 && count(h, '<rect data-face-ground=') === 0 && count(h, '<rect data-h=') > 1000);
  }

  // where three hours are asked (outside the Sydney metropolitan area), the page's hatches turn at three
  {
    const three = { ...bundle, assumptions: { sun: { hours: 3 } } } as FeasibilityBundle;
    const h3 = kf(() => solarAnalysisSlide(three, s, entries, 30, 31)).figureHtml, r = readPage(h3, 3);
    const short = [...h3.matchAll(/<rect data-h="(2(?:\.\d+)?)" [^>]*stroke="(#[0-9a-f]{6})"/g)];
    check('kingfisher, 3 h asked: every cell under the hatch of its hours by the three-hour scale, a wall with 2 to 3 hours in the blue', r.faults.length === 0 && r.cells > 1000 && short.length > 0 && short.every((m) => m[2] === tint(SUN_HATCH_INK.cool, 0.5))
      && h3.includes('UNDER 3 h: DENSER HATCH, LESS SUN') && greysWritten(h3).length === 0, `${r.faults.length} faults: ${r.faults.slice(0, 3).join('; ')}; ${short.length} cells with 2 to 3 h; ${greysWritten(h3).join(', ')}`);
    // (and the key's little building with them: its wall of 2–3 h in the blue there, as the strips draw the band. It
    // was read on the two-hour page alone)
    check('kingfisher, 3 h asked: the key\'s little building by the three-hour scale, its wall of 2–3 h in the blue', keyWalls(h3, 3) === '' && keyWalls(h3, 2) !== '', keyWalls(h3, 3));
  }

  // a blank wall (no windows, not counted): white, no line and no hatch, and keyed as a white box; it was the grey
  // that does not count
  {
    const blanked = entries.map((e) => (e.test && e.p.sc.id === 'withinControls' ? { ...e, test: { ...e.test, ps: { ...e.test.ps, facades: e.test.ps.facades.map((f, i) => (i % 2 === 0 ? { ...f, blank: true } : f)) } } } : e)) as SolarEntry[];
    const kb = slideIn('kingfisher', blanked).figureHtml, fb = slideIn('flamingo', blanked).figureHtml, r = readPage(kb, 2);
    check('kingfisher: a blank wall left white, with no hatch and no line, in the strips and in the axonometry', r.faults.length === 0 && r.blank > 20 && /<path data-axo-h="blank" d="[^"]+" fill="none"\/>/.test(kb) && /<rect data-h="blank" [^>]*fill="none"\/>/.test(kb) && strip(kb) === strip(fb),
      `${r.blank} blank cells; ${r.faults.slice(0, 3).join('; ')}`);
    // (its outline was the page's black, 0.18 mm: the frames' blue, a quarter wider, since the drawing lost its black)
    check('kingfisher: the blank wall keyed as a white box, outlined in the frames\' blue, with the words every look has', new RegExp(`<rect x="0\\.3" y="0\\.4" width="5\\.4" height="2\\.8" fill="#ffffff" stroke="${SUN_LINE.frame}" stroke-width="0\\.225"/></svg><span[^>]*>Blank wall \\(no windows\\)`).test(kb)
      && /<rect x="0\.3" y="0\.4" width="5\.4" height="2\.8" fill="#d9d9d6"\/><\/svg><span[^>]*>Blank wall \(no windows\)/.test(fb) && !/Blank wall/.test(page));
    check('kingfisher, a blank wall: nothing of the page written in a black or a grey but the keys\' words', greysWritten(kb).length === 0, greysWritten(kb).join(', '));
  }

  // at 1:500 and larger a cell's hours are written in it: in Kingfisher in a gap of the hatch, as a dimension's figure
  // stands in a gap of its line. A lot of 24 by 30 m, low: its strips at 1:500
  {
    const dx = 24 / 92400, dy = 30 / 111320;
    const small = { ...bundle, siteAreaSqm: 720, controls: { zoneCode: 'R3', maxHeightM: 11, fsr: 0.9, heritage: [] }, existing: [],
      siteRing: [[151.2, -33.9], [151.2 + dx, -33.9], [151.2 + dx, -33.9 + dy], [151.2, -33.9 + dy], [151.2, -33.9]] } as FeasibilityBundle;
    const s2 = feasibilityStudy(small), es = deckOrder(small, s2, pathsOf(small, s2)).paths as SolarEntry[];
    const ks = kf(() => solarAnalysisSlide(small, s2, es, 30, 31)).figureHtml, fl = withTemplate(templateFor('feasibility', 'flamingo'), () => solarAnalysisSlide(small, s2, es, 30, 31)).figureHtml, r = readPage(ks, 2);
    const coloured = [...fl.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="middle" font-size="1\.6" fill="#[0-9a-fA-F]{6}">([\d.]+)<\/text>/g)].map((m) => m.slice(1).join(' ')).join('|');
    const hatched = [...ks.matchAll(/<text data-hours-in="\d" x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="middle" font-size="1\.6">([\d.]+)<\/text>/g)].map((m) => m.slice(1).join(' ')).join('|');
    // (in the page's ink they were, the black every figure of a row's drawing took from its root: the deep blue of
    // the drawing's letters now, the root's still, no figure with an ink of its own)
    check('kingfisher at 1:500: each cell\'s hours written where Flamingo writes them, each in a gap of its band\'s hatch within its cell, in the drawing\'s deep blue with no white round it', /data-scale="500"/.test(ks) && r.faults.length === 0 && r.figures > 50 && hatched === coloured
      && !/<text\b[^>]*(?:paint-order|stroke=)/.test(ks) && !/data-hours-gap/.test(ks) && count(ks, '<svg class="abs" data-solar-strips=') === count(ks, `<svg class="abs" data-solar-strips="[a-z_]+"[^>]* fill="${SUN_LINE.ink}">`)
      && greysWritten(ks).length === 0, `${r.figures} figures, ${r.faults.length} faults: ${r.faults.slice(0, 3).join('; ')}; ${greysWritten(ks).join(', ')}`);
    // (and each figure whole: the white between a wall's hatches and its frame is laid under the figures, not over them)
    check('kingfisher at 1:500: the white inside each wall under its cells\' written hours, none of a figure covered', r.jointFaults.length === 0 && r.joints === count(ks, '<rect data-face-ground="1"') && r.joints > 0, r.jointFaults.slice(0, 3).join('; '));
  }

  // in the deck: every clip a hatch is cut to named once
  {
    const deck = renderFeasibilityDeck(bundle, meta, { theme: 'kingfisher' });
    const used = [...deck.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]), twice = used.filter((v, i) => used.indexOf(v) !== i);
    const solar = deck.slides.find((sl) => /_solar_analysis$/.test(sl.id))?.figureHtml ?? '';
    check('kingfisher deck: no id used twice, its solar page hatched, and no other page of it holds a hatch of hours', twice.length === 0 && readPage(solar, 2).faults.length === 0 && readPage(solar, 2).cells > 1000
      && deck.slides.every((sl) => /_solar_analysis$/.test(sl.id) || !/data-sun-hatch|data-hatch-set/.test(`${sl.figureHtml}${sl.textHtml}`)), [...new Set(twice)].slice(0, 5).join(', '));
    // (and no page of it shows hours of sun in the bands' colours: the solar analysis is the one page that draws them.
    // feasibilitySheet.ts massingScene can colour a massing's facade cells by their band, and no page of the booklet
    // gives it any since the solar access pages went. The yellow of the 3–4 h band is also the sun's own disc on the
    // sun eye views' sun path, a sign for the sun and not a band of hours: left yellow)
    const coloured = deck.slides.flatMap((sl) => bands.filter((bd, i) => i !== 4 && new RegExp(`(?:fill|stroke)="${bd.fill}"`, 'i').test(`${sl.figureHtml}${sl.textHtml}`)).map((bd) => `${sl.id} ${bd.label} ${bd.fill}`));
    const sunDisc = deck.slides.filter((sl) => new RegExp(`(?:fill|stroke)="${bands[4].fill}"`, 'i').test(`${sl.figureHtml}${sl.textHtml}`)).map((sl) => sl.id);
    check('kingfisher deck: no page in the bands\' colours of hours; their yellow only the sun\'s disc on the sun eye views', coloured.length === 0 && sunDisc.every((id) => /_sun_eye_views$/.test(id)), `${coloured.slice(0, 4).join('; ')} | yellow on ${sunDisc.join(', ')}`);
  }
}

// ---- Kingfisher: the drawing with no black (src/render/sunHatch.ts SUN_LINE) ------------------------------------
// (Z. 2026-12, of the page in its hatches: "kingfisher looks ok. try to do drawing without black entirely". Round its
// hatches the drawing was the page's black and greys: each wall's frame, the ground lines and the ticks at the corners,
// the axonometries' edges, the dots, arrows, rings and north points, the letters set on it, and the swatch of the
// option built to the height. Each kind of mark is asked for its ink here, read off the page as written; that nothing
// of the drawing is a black or a grey as Chromium paints it, whatever it inherits, is asked under "as Chromium lays it
// out" below. The page's own words stay its black, by name: the keys' here, the rest there.)
{
  const kf = <T,>(run: () => T): T => withTemplate(templateFor('feasibility', 'kingfisher'), run);
  const F = SUN_LINE.frame, I = SUN_LINE.ink, letters = [I, SUN_LINE.small, SUN_LINE.more, SUN_LINE.head], black = pageInk('kingfisher');
  const page = slideIn('kingfisher').figureHtml;
  const all = (re: string, min: number, h = page) => count(h, re.replace(/\{INK\}/g, I).replace(/\{FRAME\}/g, F)) >= min && count(h, re.replace(/\{INK\}/g, I).replace(/\{FRAME\}/g, F)) === count(h, re.replace(/\{INK\}|\{FRAME\}/g, '#[0-9a-fA-F]{6}'));

  // the inks: the line look's own, none made for the page
  check('kingfisher, no black: the frames in the line look\'s outline blue, the lines and letters in its deep blue, neither a black nor a grey', F === KF_LINE.outline && letters.every((c) => c === KF_LINE.deep) && !isGrey(F) && !isGrey(I) && isGrey(black), `${F} ${letters.join(' ')}`);
  check('kingfisher, no black: its letters 4.5 to 1 or better on white, its frames 3 to 1', letters.every((c) => contrast(c, '#ffffff') >= 4.5) && contrast(F, '#ffffff') >= 3, `${contrast(I, '#ffffff').toFixed(2)}:1, ${contrast(F, '#ffffff').toFixed(2)}:1`);
  check('kingfisher, no black: the frames\' blue neither ink of the hatches, lighter than both, its lines a quarter wider than the black\'s were', [SUN_HATCH_INK.cool, SUN_HATCH_INK.warm].every((c) => dE(F, c) >= 30 && lab(F)[0] >= lab(c)[0] + 5) && SUN_LINE.wide === 1.25,
    `${[SUN_HATCH_INK.cool, SUN_HATCH_INK.warm].map((c) => `ΔE ${dE(F, c).toFixed(1)}, ${(lab(F)[0] - lab(c)[0]).toFixed(1)} lighter`).join('; ')}; ${SUN_LINE.wide} times`);

  // each kind of mark, every one of it: in its ink, and none of its kind in another
  const faces = count(page, '<rect data-face-ground="1"'), walls = count(page, '<g data-axo-wall="'), roofs = count(page, '<path data-axo-roof="');
  check('kingfisher, no black: every wall of every strip framed in the frames\' blue, 0.225 mm', faces > 40 && count(page, `${RECT} stroke="${F}" stroke-width="0\\.225"/>`) === faces && count(page, `${RECT} stroke="#[0-9a-fA-F]{6}" stroke-width="[\\d.]+"/>`) === faces,
    `${count(page, `${RECT} stroke="${F}" stroke-width="0\\.225"/>`)} of ${count(page, `${RECT} stroke="#[0-9a-fA-F]{6}" stroke-width="[\\d.]+"/>`)} frames, ${faces} walls`);
  check('kingfisher, no black: every wall and every roof of the axonometries edged in it, 0.125 mm', walls > 20 && roofs > 5 && count(page, `<path d="[^"]+" fill="none" stroke="${F}" stroke-width="0\\.125" stroke-linejoin="round"/></g>`) === walls
    && count(page, `<path data-axo-roof="\\d+" d="[^"]+" fill="#ffffff" fill-rule="evenodd" stroke="${F}" stroke-width="0\\.125" stroke-linejoin="round"/>`) === roofs, `${walls} walls, ${roofs} roofs`);
  check('kingfisher, no black: every strip\'s ground line in the deep blue, and every tick at a corner', all(`${LINE} stroke="{INK}" stroke-width="0\\.3"/>`, drawn.length + 1) && all(`${LINE} stroke="{INK}" stroke-width="0\\.18"/>`, 30),
    `${count(page, `${LINE} stroke="${I}" stroke-width="0\\.3"/>`)} ground lines, ${count(page, `${LINE} stroke="${I}" stroke-width="0\\.18"/>`)} ticks`);
  const starts = count(page, '<g data-strip-start=');
  check('kingfisher, no black: the dot and the arrow where each strip starts in it', starts >= drawn.length && count(page, `<g data-strip-start="\\d+">${LINE} stroke="${I}" stroke-width="0\\.22"/><path d="[^"]+" fill="${I}"/><circle cx="-?[\\d.]+" cy="-?[\\d.]+" r="0\\.42" fill="${I}"/></g>`) === starts, `${starts} starts`);
  // (a ring's figure has no ink of its own: its row's, asked with the letters)
  const RING = `<circle cx="-?[\\d.]+" cy="-?[\\d.]+" r="[\\d.]+" fill="#ffffff" stroke="${I}" stroke-width="0\\.18"/><text x="-?[\\d.]+" y="-?[\\d.]+" text-anchor="middle" font-size="[\\d.]+" font-weight="700">\\d+</text></g>`;
  const onStrips = count(page, '<g data-strip-number='), onAxos = count(page, '<g data-axo-number=');
  check('kingfisher, no black: each number\'s ring in it, beside its strip and on its axonometry', onStrips > 2 && count(page, `<g data-strip-number="\\d+">${RING}`) === onStrips && onAxos > 2 && count(page, `<g data-axo-number="\\d+" data-on="[a-z]+">${RING}`) === onAxos, `${onStrips} and ${onAxos} rings`);
  const norths = count(page, '<svg data-axo-north=');
  check('kingfisher, no black: each north point in it: its arrow, its head and its N', norths >= 1 && count(page, `<svg data-axo-north="1"[^>]* fill="${I}"[^>]*>${LINE} stroke="${I}" stroke-width="0\\.25"/><path d="[^"]+"/><text x="-?[\\d.]+" y="-?[\\d.]+" text-anchor="middle" font-size="2\\.1" font-weight="700">N</text></svg>`) === norths, `${norths} north points`);
  // the letters set on a row's drawing: all its root's ink, the deep blue, but those that name it themselves
  const rows = [...page.matchAll(/<svg class="abs" data-solar-strips="[a-z_]+"[^>]* fill="(#[0-9a-fA-F]{6})">([\s\S]*?)<\/svg>/g)];
  const own = rows.flatMap((m) => [...m[2].matchAll(/<text\b[^>]*>/g)].map((t) => t[0])).filter((t) => / fill="/.test(t));
  const ways = count(page, '<text data-face='), shares = count(page, '<text data-face-share='), courts = count(page, '>COURTYARD</text>');
  check('kingfisher, no black: every letter set on a row\'s drawing in the deep blue: the way each wall looks, its share, the numbers, a courtyard\'s word', rows.length === drawn.length && rows.every((m) => m[1] === I) && own.every((t) => t.includes(` fill="${I}"`))
    && ways > 20 && count(page, '<text data-face="[A-Z]+" x="-?[\\d.]+" y="-?[\\d.]+" text-anchor="middle" font-size="2" font-weight="700">') === ways && shares > 20 && count(page, `<text data-face-share="[\\d.]+"[^>]* fill="${I}">`) === shares
    && courts > 0 && count(page, ` fill="${I}">COURTYARD</text>`) === courts, `${rows.length} rows, ${ways} ways, ${shares} shares, ${courts} courtyards; ${own.filter((t) => !t.includes(` fill="${I}"`)).slice(0, 3).join(' ')}`);
  const heads = count(page, 'data-(?:strips|axo)-head=');
  check('kingfisher, no black: the view and the scales over each column in it', heads >= 2 && count(page, `data-(?:strips|axo)-head="\\d+" style="[^"]*;color:${I}"`) === heads, `${heads} heads`);
  // the key's drawings, as the rows draw what they key
  const sample = page.slice(page.indexOf('data-key-wall="east"'), page.indexOf('<g data-face-key'));
  check('kingfisher, no black: the key\'s little building edged in the frames\' blue, 0.15 mm, its dot and arrow in the deep blue', count(sample, `<path d="[^"]+" fill="(?:none|#ffffff)" stroke="${F}" stroke-width="0\\.15"/>`) === 2
    && count(sample, `${LINE} stroke="${I}" stroke-width="0\\.16"/><path d="[^"]+" fill="${I}"/><circle cx="[\\d.]+" cy="[\\d.]+" r="0\\.3" fill="${I}"/>`) === 1, sample.slice(-420));
  check('kingfisher, no black: the key\'s sample of a strip, its ground, ticks and N, in the deep blue', count(page, `<g data-face-key="1">${LINE} stroke="${I}" stroke-width="0\\.3"/>${LINE} stroke="${I}" stroke-width="0\\.18"/>${LINE} stroke="${I}" stroke-width="0\\.18"/><text [^>]* fill="${I}">N</text></g>`) === 1);
  // the keys' words: the page's black, as every look's. The key of hours' are its root's; the rest the band's
  const sunKey = /<svg data-sun-key="1"[^>]* fill="(#[0-9a-fA-F]{6})">([\s\S]*?)<\/svg>/.exec(page);
  check('kingfisher, no black: the keys\' words the page\'s black still, as in every look', sunKey?.[1] === black && count(sunKey[2], '<text\\b') >= 9 && count(sunKey[2], '<text\\b[^>]* fill="') === 0 && count(page, `data-solar-band="1" style="[^"]*;color:${black}"`) === 1, sunKey?.[1]);
  // and nothing else written in a black or a grey
  check('kingfisher, no black: nothing of the page written in a black or a grey but the keys\' words, what stands\' grey and the swatches\' pale ground', greysWritten(page).length === 0 && standsInkOf(page) !== '' && isGrey(standsInkOf(page)), greysWritten(page).join(', '));

  // a strip longer than its line goes on at the next: the mark at each break. A lot of 900 by 50 m, a building along it
  {
    const W = 900, D = 50, at = (x: number, y: number) => [151.2 + x / 92400, -33.9 + y / 111320];
    const long = { ...bundle, siteAreaSqm: W * D, controls: { zoneCode: 'R4', maxHeightM: 12, fsr: 1.2, heritage: [] }, siteRing: [at(0, 0), at(W, 0), at(W, D), at(0, D), at(0, 0)],
      existing: [{ footprintSqm: (W - 20) * (D - 20), heightM: 9, rings: [[at(10, 10), at(W - 10, 10), at(W - 10, D - 10), at(10, D - 10), at(10, 10)]] }] } as FeasibilityBundle;
    const sL = feasibilityStudy(long), hL = kf(() => solarAnalysisSlide(long, sL, deckOrder(long, sL, pathsOf(long, sL)).paths as SolarEntry[], 30, 31)).figureHtml;
    check('kingfisher, no black: where a strip goes on at the next line, its mark in the deep blue', count(hL, '>›</text>') >= 2 && count(hL, `<text x="-?[\\d.]+" y="-?[\\d.]+" font-size="3" fill="${SUN_LINE.more}">›</text>`) === count(hL, '>›</text>') && greysWritten(hL).length === 0,
      `${count(hL, '>›</text>')} marks; ${greysWritten(hL).join(', ')}`);
    // (and in the other looks the grey of the page's notes, as it was: no check held it once the mark took its ink
    // from the drawing's table, and a mark in another of the page's greys passed)
    for (const theme of ['flamingo', 'heron', 'canary']) {
      const hO = withTemplate(templateFor('feasibility', theme), () => solarAnalysisSlide(long, sL, deckOrder(long, sL, pathsOf(long, sL)).paths as SolarEntry[], 30, 31)).figureHtml;
      check(`${theme}: where a strip goes on at the next line, its mark the grey of the page's notes as it was`, count(hO, '>›</text>') >= 2 && count(hO, '<text x="-?[\\d.]+" y="-?[\\d.]+" font-size="3" fill="#8a8a8a">›</text>') === count(hO, '>›</text>'),
        `${count(hO, '<text x="-?[\\d.]+" y="-?[\\d.]+" font-size="3" fill="#8a8a8a">›</text>')} of ${count(hO, '>›</text>')} marks`);
    }
  }

  // the option built to the height: its ink was a near black, the one black swatch of the page. The violet of the line
  // look's traffic, which keeps every rule of a path's ink (asked above, with the others')
  const env = kf(() => pathLook('envelopeToHeight').ink);
  check('kingfisher, no black: the option built to the height in the line look\'s violet, no grey, its rule and its swatch in it', env === KF_VIOLET && !isGrey(env) && page.includes(`data-solar-row="envelopeToHeight" data-ink="${KF_VIOLET}"`)
    && page.includes(`border-top:0.35mm solid ${KF_VIOLET}`) && count(page, `<pattern id="solar-chip-envelope_to_height"[^>]*><path [^>]*stroke="${KF_VIOLET}"`) === 1, env);
  check('kingfisher, no black: no option\'s ink a black or a grey', kf(() => (['rebuiltAsStands', 'withinControls', 'reshaped', 'tod', 'lowMidRise', 'affordableBonus', 'envelopeToHeight'] as ComparedId[]).map((id) => pathLook(id).ink)).every((c) => !isGrey(c)));

  // the other looks: their drawings in the page's black, as they were
  for (const theme of ['flamingo', 'heron', 'canary']) {
    const h = slideIn(theme).figureHtml, ink = pageInk(theme);
    check(`${theme}: its drawing in the page's black as it was: frames, ground lines, edges, north points and letters, none in Kingfisher's inks`, count(h, `${RECT} stroke="${ink}" stroke-width="0\\.18"/>`) > 40
      && count(h, `${LINE} stroke="${ink}" stroke-width="0\\.3"/>`) >= drawn.length + 1 && count(h, `<path d="[^"]+" fill="none" stroke="${ink}" stroke-width="0\\.1" stroke-linejoin="round"/></g>`) === count(h, '<g data-axo-wall="')
      && count(h, `<svg class="abs" data-solar-strips="[a-z_]+"[^>]* fill="${ink}">`) === drawn.length && count(h, `<svg data-axo-north="1"[^>]* fill="${ink}"`) === count(h, 'data-axo-north=')
      && count(h, `data-(?:strips|axo)-head="\\d+" style="[^"]*;color:${SUN_LINE.head}"`) === 0 && count(h, `<text data-face-share="[\\d.]+"[^>]* fill="${SUN_LINE.small}">`) === 0,
      `${count(h, `${RECT} stroke="${ink}" stroke-width="0\\.18"/>`)} frames in ${ink}`);
    // (its grey letters each the grey it was, by its figures: they take their inks from the drawing's table now, as
    // Kingfisher's blues do, and the check above asks only that they are not Kingfisher's. A share in the notes'
    // grey, or a head in it, passed)
    const shares = count(h, '<text data-face-share='), courts = count(h, '>COURTYARD</text>'), heads = count(h, 'data-(?:strips|axo)-head=');
    check(`${theme}: the grey letters of its drawing as they were: a wall's share and a courtyard's word the second grey, the view and the scales over the columns the heads' grey`,
      shares > 20 && count(h, '<text data-face-share="[\\d.]+"[^>]* fill="#6f6f6f">') === shares && courts > 0 && count(h, ' fill="#6f6f6f">COURTYARD</text>') === courts
      && heads >= 2 && count(h, 'data-(?:strips|axo)-head="\\d+" style="[^"]*;color:#878787"') === heads, `${shares} shares, ${courts} courtyards, ${heads} heads`);
    check(`${theme}: its colours run to each wall's frame as they did, no white inside it`, count(h, 'data-face-joint=') === 0 && count(h, '<rect data-face-ground=') === 0 && count(h, '<rect data-h=') > 1000);
  }
}

// ---- as Chromium lays it out, in every style -------------------------------------------------------------------
// (The names, the figures and the heads are set in the style's letters, which the page cannot measure as it composes:
// in Heron's and Canary's the page's number broke from its word. Laid out here as it prints, fitted, in each style:
// every name within the room over its axonometry, its storeys and its page a line each; every row's figures one line
// within its column, nothing over the fold; each head one line where it is set, under the keys and the sentence and
// over the first row; the keys' rows two lines at most.)
{
  type Box = { x0: number; x1: number; y0: number; y1: number; h: number };
  const dir = mkdtempSync(join(tmpdir(), 'solar-'));
  const browser = await launch();
  try {
    for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
      const file = join(dir, `${theme}.html`);
      writeFileSync(file, renderFeasibilityDeck(bundle, meta, { theme }).html);
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      await fitSlides(page);
      const got = await page.evaluate(`(() => {
        const sl = [...document.querySelectorAll('section.slide.atlas')].find((e) => /_solar_analysis$/.test(e.id)), top = sl.getBoundingClientRect().top, left = sl.getBoundingClientRect().left;
        const mm = (v) => (v * 25.4) / 96, box = (e) => { const r = e.getBoundingClientRect(); return { x0: mm(r.left - left), x1: mm(r.right - left), y0: mm(r.top - top), y1: mm(r.bottom - top), h: mm(r.height) }; };
        const line = (e) => mm(parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.2);
        const ink = (e) => { const rs = [...e.querySelectorAll('*')].concat([e]).filter((c) => !c.children.length || c.tagName === 'svg').map(box).filter((b) => b.h > 0); return { x0: Math.min(...rs.map((b) => b.x0)), y0: Math.min(...rs.map((b) => b.y0)), y1: Math.max(...rs.map((b) => b.y1)), x1: Math.max(...rs.map((b) => b.x1)) }; };
        const rowTop = (key) => box(sl.querySelector('[data-solar-strips="' + key + '"]')).y0;
        return {
          names: [...sl.querySelectorAll('[data-solar-name]')].map((e) => ({ key: e.dataset.solarName, top: rowTop(e.dataset.solarName), ...box(e), storeys: box(e.querySelector('[data-solar-storeys]')).h / line(e.querySelector('[data-solar-storeys]')), page: box(e.querySelector('[data-solar-page]')).h / line(e.querySelector('[data-solar-page]')) })),
          figures: [...sl.querySelectorAll('[data-solar-row]')].map((e) => ({ id: e.dataset.solarRow, ...box(e), lines: box(e).h / line(e) })),
          heads: [...sl.querySelectorAll('[data-axo-head],[data-strips-head]')].map((e) => ({ axo: e.hasAttribute('data-axo-head'), col: e.dataset.axoHead || e.dataset.stripsHead, ...ink(e), lines: e.hasAttribute('data-strips-head') ? box(e).h / line(e) : 1, wide: e.scrollWidth > e.clientWidth + 1 })),
          firstRow: Math.min(...[...sl.querySelectorAll('[data-solar-strips]')].map((e) => box(e).y0)),
          over: Math.max(...[...sl.querySelectorAll('[data-solar-band], [data-solar-note]')].map((e) => ink(e).y1)),
          overLeft: Math.max(...[...sl.querySelectorAll('[data-solar-note]')].map((e) => ink(e).y1)),
          full: [...sl.querySelectorAll('[data-fit]')].filter((e) => e.scrollHeight > e.clientHeight + 1).length,
          keys: [...sl.querySelectorAll('[data-solar-legend] > div > span')].map((e) => box(e).h / line(e)),
          sunKey: [...sl.querySelectorAll('[data-sun-key-band]')].map((g) => ({ sw: box(g.querySelector(':scope > path')), words: box(g.querySelector('text')) })),
          sunSides: [...sl.querySelectorAll('[data-sun-key-side]')].map((g) => ({ rule: box(g.querySelector('path')), words: box(g.querySelector('text')) })),
          sunKeyBox: box(sl.querySelector('[data-sun-key]')),
          paints: (() => {
            // every ink the page paints, as it is computed (what an element inherits with what it names), by the part
            // of the page that holds it: a line (a stroke with a width, a rule), a fill, or letters
            const hex = (c) => { const v = c.slice(c.indexOf('(') + 1, c.indexOf(')')).split(',').map(Number); return c.indexOf('rgb') !== 0 || v[3] === 0 ? null : '#' + v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''); };
            const part = (e) => {
              const svg = e.closest('svg');
              if (e.closest('.mk')) return 'mark';
              if (e.closest('[data-solar-strips]')) return 'row';
              if (e.closest('[data-axo-north]')) return 'north';
              if (e.closest('[data-sun-key]')) return e.tagName === 'text' ? 'key words' : 'key swatch';
              if (e.closest('[data-axo-head], [data-strips-head]')) return 'head';
              if (svg && svg.closest('[data-solar-legend]')) return 'key drawing';
              if (svg && svg.closest('[data-solar-name]')) return 'swatch';
              if (e.closest('[data-solar-name]')) return 'name';
              if (e.closest('[data-solar-row]')) return 'figures';
              if (e.closest('[data-solar-adg]')) return 'guide';
              if (e.closest('[data-solar-legend]')) return 'key text';
              if (e.closest('[data-solar-note]')) return 'note';
              if (e.nextElementSibling && e.nextElementSibling.hasAttribute('data-solar-name')) return 'row rule';
              return svg ? 'unnamed drawing' : 'page';
            };
            const seen = {}, put = (e, kind, c) => { if (c) { const k = part(e) + '|' + kind + '|' + c; seen[k] = (seen[k] || 0) + 1; } };
            for (const e of sl.querySelectorAll('*')) {
              const cs = getComputedStyle(e);
              if (e.ownerSVGElement) {
                if (e.closest('clipPath') || ['path', 'rect', 'line', 'circle', 'ellipse', 'polygon', 'polyline', 'text'].indexOf(e.tagName) < 0) continue;
                if (cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0) put(e, 'line', hex(cs.stroke));
                if (cs.fill !== 'none' && e.tagName !== 'line') put(e, e.tagName === 'text' ? 'letters' : 'fill', hex(cs.fill));
              } else if (e.tagName !== 'svg') {
                if ([...e.childNodes].some((nd) => nd.nodeType === 3 && nd.textContent.trim())) put(e, 'letters', hex(cs.color));
                for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none') put(e, 'line', hex(cs['border' + side + 'Color']));
                put(e, 'fill', hex(cs.backgroundColor));
              }
            }
            return seen;
          })(),
        };
      })()`) as { names: { key: string; top: number; x0: number; x1: number; y0: number; y1: number; storeys: number; page: number }[]; figures: { id: string; x0: number; x1: number; lines: number }[];
        heads: { axo: boolean; col: string; x0: number; y0: number; y1: number; x1: number; lines: number; wide: boolean }[]; firstRow: number; over: number; overLeft: number; full: number; keys: number[];
        sunKey: { sw: Box; words: Box }[]; sunSides: { rule: Box; words: Box }[]; sunKeyBox: Box; paints: Record<string, number> };
      const margin = (x0: number) => (x0 < 210 ? 198 : 408);
      const badNames = got.names.filter((n) => n.y1 > n.top + 12.6 + 0.05 || n.storeys > 1.45 || n.page > 1.45);
      check(`${theme}, laid out: every name within the room over its axonometry, its storeys a line and its page a line`, got.names.length === drawn.length && badNames.length === 0, badNames.map((n) => `${n.key}: to ${(n.y1 - n.top).toFixed(1)} mm, ${n.storeys.toFixed(2)} / ${n.page.toFixed(2)} lines`).join('; '));
      const badFigures = got.figures.filter((f) => f.lines > 1.45 || f.x1 > margin(f.x0) + 0.05);
      check(`${theme}, laid out: every row's figures one line, within its column`, got.figures.length === drawn.length && badFigures.length === 0, badFigures.map((f) => `${f.id}: ${f.lines.toFixed(2)} lines to ${f.x1.toFixed(1)} mm`).join('; '));
      const badHeads = got.heads.filter((hd) => hd.lines > 1.45 || hd.wide || hd.x1 > margin(hd.x0) + 0.05 || hd.y1 > got.firstRow - 1.8 - 0.3 || hd.y0 < (hd.x0 > 210 ? got.over : got.overLeft) + 1);
      check(`${theme}, laid out: each column's heads under the keys and the sentence, over the first row, a strips' head a line`, got.heads.length >= 2 && badHeads.length === 0 && got.full === 0,
        `${badHeads.map((hd) => `${hd.axo ? 'axonometries' : 'strips'} ${hd.col}: ${hd.y0.toFixed(1)}–${hd.y1.toFixed(1)} mm, ${hd.lines.toFixed(2)} lines, to ${hd.x1.toFixed(1)}`).join('; ')}; over them to ${got.over.toFixed(1)} mm, first row ${got.firstRow.toFixed(1)}; ${got.full} boxes over full`);
      // (the axonometries' key ran to a third line for one word, "ONE", and the faces' to "CORNER")
      check(`${theme}, laid out: each key's words two lines at most`, got.keys.length >= 2 && got.keys.every((v) => v <= 2.45), got.keys.map((v) => v.toFixed(2)).join(', '));
      // (Kingfisher's key of hatches, in its letters: each swatch's hours beside it and clear of the next swatch, the
      // two sides' words apart, each under its rule, all of it within the key's room)
      if (theme === 'kingfisher') {
        const k = got.sunKey, sd = got.sunSides, kb = got.sunKeyBox;
        const crowded = k.filter((v, i) => v.words.x0 < v.sw.x1 + 0.3 || (i + 1 < k.length && v.words.x1 > k[i + 1].sw.x0 - 1.2) || v.words.x1 > kb.x1 + 0.05 || v.sw.y1 > (sd[0]?.rule.y0 ?? 0) + 0.2);
        check('kingfisher, laid out: each swatch of the key clear of its neighbour\'s words, the two sides\' words apart and under their rules, all within the key', k.length === 7 && sd.length === 2 && crowded.length === 0
          && sd[0].words.x1 < sd[1].words.x0 - 1 && sd.every((v) => v.words.y0 >= v.rule.y1 - 0.2 && v.words.x1 <= kb.x1 + 0.05 && v.words.y1 <= kb.y1 + 0.05 && v.words.x0 >= v.rule.x0 - 0.3),
          `${crowded.length} crowded of ${k.length}; ${sd.map((v) => `words ${v.words.x0.toFixed(1)}–${v.words.x1.toFixed(1)} to ${v.words.y1.toFixed(1)} mm`).join(', ')}; the key to ${kb.x1.toFixed(1)}, ${kb.y1.toFixed(1)} mm`);
      } else check(`${theme}, laid out: its key has no hatches of hours`, got.sunKey.length === 0 && got.sunSides.length === 0);
      // as painted: every ink of the page as Chromium computes it, whatever it inherits, by the part of the page that
      // holds it. The drawing: each row's strips and axonometry, the north points, the heads over the columns, the
      // key's swatches and little drawings, each option's swatch and the rule over its name. The page's own words: each
      // row's name, storeys and page, the figures over its strips, the keys' words and notes, the Apartment Design
      // Guide's column, the sentence and the note; and with them the title, the number and the address ("page").
      {
        const paints = Object.entries(got.paints).map(([k, v]) => { const [part, kind, c] = k.split('|'); return { part, kind, c, n: v }; });
        const DRAWING = ['row', 'north', 'head', 'key drawing', 'swatch', 'row rule'], WORDS = ['name', 'figures', 'key words', 'key text', 'guide', 'note'], ink = pageInk(theme);
        const some = (part: string, kind: string, c?: string) => paints.some((p) => p.part === part && p.kind === kind && (c === undefined || p.c === c));
        check(`${theme}, as painted: every part of the page read, each mark of it in a part with a name`, [...DRAWING, ...WORDS, 'mark', 'page'].every((d) => paints.some((p) => p.part === d)) && !paints.some((p) => p.part === 'unnamed drawing')
          && paints.filter((p) => p.part === 'row').reduce((t, p) => t + p.n, 0) > 1000, [...DRAWING, ...WORDS, 'mark', 'page', 'unnamed drawing'].map((d) => `${d} ${paints.filter((p) => p.part === d).reduce((t, p) => t + p.n, 0)}`).join(', '));
        if (theme === 'kingfisher') {
          // (Z. 2026-12: "kingfisher looks ok. try to do drawing without black entirely")
          const html = renderFeasibilityDeck(bundle, meta, { theme }).html, stands = standsInkOf(html), pale = withTemplate(templateFor('feasibility', theme), () => INK.blue.light.toLowerCase());
          const named = (p: { part: string; c: string }) => (p.c === stands && (p.part === 'swatch' || p.part === 'row rule')) || (p.c === pale && p.part === 'swatch');
          const greys = paints.filter((p) => [...DRAWING, 'key swatch'].includes(p.part) && isGrey(p.c) && !named(p));
          check('kingfisher, as painted: nothing of the drawing a black or a grey: its rows, north points, heads, keys and swatches; what stands\' grey and the swatches\' pale ground apart', greys.length === 0 && some('key swatch', 'line') && stands !== '' && some('swatch', 'fill', stands) && some('swatch', 'fill', pale),
            greys.map((p) => `${p.part}: ${p.n} ${p.kind} ${p.c}`).join('; '));
          const lettered = ['row', 'north', 'head', 'key drawing'], letters = paints.filter((p) => p.kind === 'letters' && lettered.includes(p.part));
          check('kingfisher, as painted: every letter of the drawing in the deep blue: on the rows, the north points, the heads and the key\'s sample', lettered.every((d) => some(d, 'letters', SUN_LINE.ink)) && letters.every((p) => p.c === SUN_LINE.ink),
            letters.filter((p) => p.c !== SUN_LINE.ink).map((p) => `${p.part}: ${p.n} in ${p.c}`).join('; '));
          const frames = paints.filter((p) => p.kind === 'line' && p.c === SUN_LINE.frame).map((p) => p.part);
          check('kingfisher, as painted: the frames\' blue on the rows and the key\'s drawing, nowhere else', frames.sort().join() === 'key drawing,row', frames.join());
          const words = paints.filter((p) => p.kind === 'letters' && [...WORDS, 'page'].includes(p.part));
          check('kingfisher, as painted: the page\'s own words in its black and greys as in every look, none in the drawing\'s blue', [...WORDS, 'page'].every((w) => words.some((p) => p.part === w && (p.c === ink || p.c === '#000000'))) && words.every((p) => isGrey(p.c)),
            words.filter((p) => !isGrey(p.c)).map((p) => `${p.part}: ${p.n} in ${p.c}`).join('; '));
        } else {
          check(`${theme}, as painted: its drawing in the page's black as it was: the rows' lines and letters, the north points'`, ['row', 'north'].every((d) => some(d, 'line', ink) && some(d, 'letters', ink)) && some('key drawing', 'line', ink) && some('key drawing', 'letters', ink)
            && paints.filter((p) => p.kind === 'letters' && p.part === 'head').every((p) => isGrey(p.c)), paints.filter((p) => ['row', 'north', 'head'].includes(p.part) && p.kind !== 'fill').map((p) => `${p.part} ${p.kind} ${p.c}`).join(', '));
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- the check's record of each axonometry: what the page paints, as it paints it (render/audit.ts) -------------
// (a review found each tier's record built afresh from its solids beside the painting, its walls with none of their
// cells or the white lines between them: the census of where the cuts run, test/overlap/seams.ts, read a copy)
// (in Flamingo, and in Kingfisher, whose walls are hatched: its record holds its hatches and the clips they are cut to)
for (const theme of ['flamingo', 'kingfisher']) {
  const of = theme === 'flamingo' ? '' : `${theme}: `;
  const sink: AuditSink = { drawings: [], floors: [] };
  const page = withAudit(sink, () => slideIn(theme)).figureHtml;
  const recs = sink.drawings.filter((r) => r.id.startsWith('solar-'));
  const wrapped = /^<g transform="matrix\(([^)]*)\)">([\s\S]*)<\/g>$/;
  const faults: string[] = [];
  let tiers = 0, cut = 0;
  for (const rec of recs) {
    const key = rec.id.replace(/^solar-/, ''), g0 = page.indexOf(`<g data-solar-axo="${key}"`), g1 = page.indexOf('</svg>', g0), group = page.slice(g0, g1);
    if (g0 < 0) { faults.push(`${rec.id}: not on the page`); continue; }
    let from = 0;
    for (const it of rec.items) {
      tiers++;
      const m = wrapped.exec(it.drawn ?? ''), mat = m?.[1].split(/\s+/).map(Number) ?? [];
      // (in the drawing's units through the inverse of the page's placing: kA of them to the millimetre, from `at`)
      const want = [1 / rec.k, 0, 0, 1 / rec.k, -rec.tx / rec.k, -rec.ty / rec.k];
      if (!m || mat.length !== 6 || mat.some((v, i) => Math.abs(v - want[i]) > 1e-9 * Math.max(1, Math.abs(want[i])))) { faults.push(`${rec.id} #${it.order}: not the page's string in the drawing's units (${(it.drawn ?? '').slice(0, 60)})`); continue; }
      // (the string itself, painted in that place in the order: after the one before it, and cut where it was cut)
      const at = group.indexOf(m[2], from);
      if (at < 0) { faults.push(`${rec.id} #${it.order}: its walls and roof are not on the page as recorded`); continue; }
      const cutAs = /<clipPath id="([^"]+)"><path clip-rule="evenodd" d="([^"]+)"\/><\/clipPath><g data-cut clip-path="url\(#\1\)">$/.exec(group.slice(Math.max(0, at - 4000), at));
      if (!!cutAs !== !!it.clip) faults.push(`${rec.id} #${it.order}: ${it.clip ? 'recorded cut, painted whole' : 'painted cut, recorded whole'}`);
      else if (cutAs && it.clip) {
        cut++;
        const onPage = [...cutAs[2].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)], kept = [...it.clip.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)];
        const off = onPage.length !== kept.length ? Infinity : Math.max(0, ...onPage.map((q, i) => Math.max(Math.abs(Number(q[1]) - (rec.tx + rec.k * Number(kept[i][1]))), Math.abs(Number(q[2]) - (rec.ty + rec.k * Number(kept[i][2]))))));
        if (!(off < 0.006)) faults.push(`${rec.id} #${it.order}: its cut recorded ${off.toFixed(4)} mm off the cut painted`);
      }
      from = at + m[2].length;
    }
  }
  const axoCount = (page.match(/<g data-solar-axo="/g) ?? []).length;
  check(`${of}each axonometry's record holds each tier as the page paints it: the string emitted, in its place in the order, cut where it is cut`, recs.length === axoCount && axoCount > 0 && tiers > 0 && faults.length === 0
    && (theme !== 'kingfisher' || recs.every((r) => r.items.some((it) => /data-sun-hatch=/.test(it.drawn ?? '')))),
    `${recs.length} records of ${axoCount} axonometries, ${tiers} tiers, ${cut} of them cut; ${faults.slice(0, 4).join('; ')}`);
  // (and the census reads every element of it: no tag, clip or picture it passes over)
  const unread = recs.flatMap((r) => seamsOf(r).unread);
  check(`${of}the census reads every element of the axonometries as painted`, unread.length === 0, unread.slice(0, 4).join('; '));
}

// ---- in the deck: after every path's shadow and views from the sun, just before the controls ---------------------
{
  const deck = renderFeasibilityDeck(bundle, meta);
  const ids = deck.slides.map((sl) => sl.id), at = ids.findIndex((i) => /_solar_analysis$/.test(i));
  check('the page just before the controls, after the shadow compliance and the sun eye views', at === ids.length - 2 && /_controls_and_assumptions$/.test(ids[ids.length - 1] ?? '')
    && /_sun_eye_views$/.test(ids[at - 1] ?? '') && /_shadow_compliance$/.test(ids[at - 2] ?? ''), ids.slice(-4).join(','));
  check('its note sends the reader to the controls\' page', deck.slides[ids.length - 2].figureHtml.includes(`All assumptions are on page\u00a0${String(ids.length).padStart(2, '0')}.`));
  const used = [...deck.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]), twice = used.filter((v, i) => used.indexOf(v) !== i);
  check('no id is used twice in the deck', twice.length === 0, [...new Set(twice)].slice(0, 5).join(', '));
  check('no unit type code on the page', !/\bUT\d/.test(deck.slides[ids.length - 2].figureHtml));
}

if (failures.length) {
  console.error(`${failures.length} solar analysis check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('the solar analysis: every check passed');
