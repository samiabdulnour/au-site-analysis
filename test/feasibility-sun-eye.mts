/* The sun eye views of every path, on made-up lots.
 *
 * Z. 2026-12, of the deck's sun pages: "sun eye views, i am not very convinced
 * if they should be there, if so - 1 for sun eye view for all options - same
 * layout as shadow diagram. 8.th image in right bottom will show the building
 * from south showing the sun path around probably".
 *
 * One spread laid out as the shadow page of every path: seven views from the sun
 * on 21 June, 9 am to 3 pm, and the building from the south with the sun's path
 * round it. Every path compared is in its ink, hatched, the smaller over the
 * larger. It stands after the shadow compliance; FEASIBILITY_SUN_EYE=0 leaves it
 * out and the deck else as it is. Nothing here asks a network.
 *
 *   npx tsx test/feasibility-sun-eye.mts
 */

import { renderFeasibilityDeck, SOLAR_TOWN, SHADOW_FLAT, TEST_NAME, siteLineInk, pathLook, pathDash, type FeasibilityBundle, type ComparedId } from '../src/render/feasibilitySheet.js';
import { withTemplate, templateFor, tpl } from '../src/render/template.js';
import { INK } from '../src/render/atlasKit.js';
import { sunBands } from '../src/render/facadeElevation.js';
import { kfLine } from '../src/render/axonometric.js';

// (the deck these checks read: the floors drawn plain, whatever the shell names)
process.env.UNIT_LIBRARY = '0';
process.env.FEASIBILITY_FLOORS_MANNER = 'plain';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
/** One render with an environment switch set to a value, or (undefined) taken off; put back after. */
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};

// A 36 × 62 m R4 lot whose ratio stops the building below its height, so the paths diverge: a low house west of it,
// a taller block of flats to its south-east, and a shed on the site itself, lower than the controls (no path of its own).
const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574, x0 = 151.2, y0 = -33.9;
const lot = (wM: number, dM: number, ox = 0, oy = 0) => [[ox, oy], [ox + wM, oy], [ox + wM, oy + dM], [ox, oy + dM], [ox, oy]].map(([x, y]) => [x0 + x * dLon, y0 + y * dLat]);
const neighbour = (ring: number[][], heightM: number) => ({ rings: [ring], heightM, known: true, storeys: Math.round(heightM / 3.1) });
const site = {
  address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true,
  siteAreaSqm: 36 * 62, controls: { zoneCode: 'R4', maxHeightM: 29, heightUnits: 'm', fsr: 2.2, heritage: [] },
  siteRing: lot(36, 62), frontages: ['TEST ST', null, null, null], roads: [], buildingsSource: 'none', policyAtSite: [], parcels: [],
  context: [neighbour(lot(14, 20, -24, 8), 6.2), neighbour(lot(20, 30, 46, -44), 20)],
  existing: [{ footprintSqm: 60, heightM: 4.5, storeys: 1, rings: [lot(6, 10, 2, 50)] }],
} as unknown as FeasibilityBundle;
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const preview = <T,>(run: () => T) => withEnv('FEASIBILITY_SUN_EYE', undefined, run);

const THEMES = ['canary', 'flamingo', 'kingfisher', 'heron'] as const;
const plain = withEnv('FEASIBILITY_SUN_EYE', '0', () => renderFeasibilityDeck(site, meta, { theme: 'canary' }));
const plainIds = plain.slides.map((sl) => sl.id);

// ---- FEASIBILITY_SUN_EYE=0 leaves it out ----
check('the deck: no sun eye page with FEASIBILITY_SUN_EYE=0', !plainIds.some((i) => /_sun_eye_views$/.test(i)), plainIds.join(' '));

for (const theme of THEMES) {
  const deck = preview(() => renderFeasibilityDeck(site, meta, { theme }));
  const ids = deck.slides.map((sl) => sl.id);
  const at = ids.findIndex((i) => /_sun_eye_views$/.test(i)), page = deck.slides[at];
  const t = (name: string) => `${theme}: ${name}`;
  if (!page) { check(t('the page is drawn'), false, ids.join(' ')); continue; }
  const h = page.figureHtml;
  // (what the style draws in, read under it: the pale fill, the sun's colours, the site's ink)
  const look = withTemplate(templateFor('feasibility', theme), () => ({ deep: INK.blue.deep, pale: INK.blue.light, bands: sunBands().map((bd) => bd.fill), site: siteLineInk(), kf: !!kfLine(), heron: tpl().id === 'heron' }));

  // ---- its place: right after the shadow page of every path, before the solar analysis and the controls ----
  const shadowAt = ids.findIndex((i) => /_shadow_compliance$/.test(i));
  const renumbered = (id: string) => id.replace(/^\d+_/, '');
  check(t('right after the shadow compliance, the solar analysis or the controls after it, the other pages as they are without it'), shadowAt >= 0 && at === shadowAt + 1 && ids.length === plainIds.length + 1
    && JSON.stringify(ids.filter((_, i) => i !== at).map(renumbered)) === JSON.stringify(plainIds.map(renumbered)) && /_(solar_analysis|controls_and_assumptions)$/.test(ids[at + 1] ?? ''), ids.slice(Math.max(0, at - 2)).join(' '));
  check(t('its id, its title, the whole spread'), page.id === `${String(at + 1).padStart(2, '0')}_sun_eye_views` && page.title === 'Sun eye views' && page.full === true, `${page.id} ${page.title} ${page.full}`);

  // ---- the paths it compares: the deck's paths that have a test, in deck order, what stands left out ----
  // (the paths' own spreads, in deck order: what is not the overview, the land, a floors page, an every-path page or the controls)
  const tested = ids.map((i) => /^\d+_(\w+)$/.exec(i)![1]).filter((k) => !/^(feasibility|land|stands_today|controls_and_assumptions|shadow_compliance|sun_eye_views|solar_analysis)$/.test(k) && !/_floors$/.test(k));
  const firstPage = (key: string) => String(ids.findIndex((i) => i.endsWith(`_${key}`)) + 1).padStart(2, '0');
  const leadKey = tested.includes('within_controls') ? 'within_controls' : tested[0];
  // (each path in its own look, by the path, as every page comparing them draws it: render/feasibilitySheet.ts pathLook.
  // The paths took the hours of sun's colours in turn, and in Heron green, tan and pale blue beside its one colour.)
  const lookOf = new Map(tested.map((key) => [key, withTemplate(templateFor('feasibility', theme), () => pathLook(key.replace(/_(\w)/g, (_, ch: string) => ch.toUpperCase()) as ComparedId))]));
  const inkOf = new Map([...lookOf].map(([key, lk]) => [key, lk.ink.toLowerCase()]));
  check(t('two paths or more are compared, each in an ink of its own'), tested.length >= 2 && new Set(inkOf.values()).size === tested.length, [...inkOf].join(' '));
  check(t('the path within the controls in the deep blue, in Heron black'), inkOf.get('within_controls') === (look.heron ? '#000000' : look.deep.toLowerCase()), inkOf.get('within_controls'));
  if (look.heron) check(t('Heron\'s paths told apart by the angle of the hatch and the dashes of the line too'), new Set([...lookOf.values()].map((lk) => lk.angle)).size === tested.length && new Set([...lookOf.values()].map((lk) => lk.dash.join())).size === tested.length);
  else check(t('the hatches at 45°, the lines in one dash'), [...lookOf.values()].every((lk) => lk.angle === 45 && lk.dash.join() === '1.7,0.9'));

  // ---- eight cells: seven from the sun, one from the south ----
  const cells = [...h.matchAll(/<svg class="abs" data-sun-eye-view="(\w+)"[\s\S]*?<\/svg>/g)].map((m) => ({ name: m[1], svg: m[0] }));
  const strips = [...h.matchAll(/data-sun-eye-strip="([^"]+)"/g)].map((m) => m[1]);
  check(t('eight cells, the seven hours from the sun and the last from the south'), cells.map((c) => c.name).join(',') === '0,1,2,3,4,5,6,south', cells.map((c) => c.name).join(','));
  check(t('under each its hour, and the last its name'), strips.join(',') === '9 am,10 am,11 am,12 pm,1 pm,2 pm,3 pm,From the south', strips.join(','));
  // (the cells laid as the shadow page lays its plans: four across, two down, 67 mm under the top)
  const lefts = [...h.matchAll(/data-sun-eye-view="\w+" style="left:([\d.]+)mm;top:([\d.]+)mm" width="([\d.]+)mm" height="([\d.]+)mm"/g)].map((m) => m.slice(1).map(Number));
  check(t('four across and two down, 67 mm under the top, the shadow page\'s size'), lefts.length === 8 && lefts.every((c, i) => Math.abs(c[0] - ((i % 4) * 105 + 1.2)) < 0.05 && Math.abs(c[1] - (67 + Math.floor(i / 4) * 115)) < 0.05 && Math.abs(c[2] - 102.6) < 0.05 && Math.abs(c[3] - 100.5) < 0.05),
    JSON.stringify(lefts.slice(0, 2)));

  // ---- every compared path in its ink, hatched over the pale fill, outlined dashed; none solid ----
  for (const c of cells) {
    const hatched = tested.every((key) => {
      const ink = inkOf.get(key)!, hid = `sun-eye-${c.name}-h-${key}`, { angle, dash } = lookOf.get(key)!;
      const pattern = new RegExp(`<pattern id="${hid}" patternUnits="userSpaceOnUse" width="1\\.5" height="1\\.5" patternTransform="rotate\\(${angle}\\)"><path [^>]*stroke="${ink}" stroke-width="0\\.2" stroke-dasharray="1 0\\.5"/></pattern>`, 'i');
      const group = new RegExp(`<g data-sun-eye-path="${key}" data-sun-eye-area="\\d+">([\\s\\S]*?)</g>`).exec(c.svg)?.[1] ?? '';
      const fills = [...group.matchAll(/ fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
      return pattern.test(c.svg) && group.includes(`fill="url(#${hid})"`) && fills.length > 0 && !fills.includes(ink)
        && new RegExp(`data-sun-eye-outline="${key}" d="[^"]+" fill="none" stroke="${ink}" stroke-width="0\\.3" stroke-dasharray="${pathDash(dash)}"`, 'i').test(c.svg);
    });
    check(t(`cell ${c.name}: every path hatched in its ink over the pale fill, outlined dashed in it, none solid`), hatched);
  }
  {
    const roof = new RegExp(`<g data-sun-eye-path="${leadKey}"[^>]*>[\\s\\S]*? fill="${look.pale}" fill-rule="evenodd"/>`, 'i');
    check(t('a roof in the one pale fill'), roof.test(cells[0]?.svg ?? ''));
  }

  // ---- the smaller drawn over the larger ----
  for (const c of cells) {
    const seq: { key: string; area: number }[] = [];
    for (const m of c.svg.matchAll(/<g data-sun-eye-path="(\w+)" data-sun-eye-area="(\d+)">/g)) if (!seq.some((q) => q.key === m[1])) seq.push({ key: m[1], area: Number(m[2]) });
    const ordered = seq.every((q, i) => !i || q.area <= seq[i - 1].area);
    check(t(`cell ${c.name}: the paths laid larger first, the smaller over them`), ordered && seq.length === tested.length && new Set(seq.map((q) => q.area)).size >= 2, seq.map((q) => `${q.key} ${q.area}`).join(', '));
  }
  {
    // (the envelope to the height stands over everything the controls build: it is the larger, laid under the lead)
    const order0 = [...(cells[3]?.svg ?? '').matchAll(/<g data-sun-eye-path="(\w+)"/g)].map((m) => m[1]);
    check(t('the envelope to the height under the path within the controls'), !tested.includes('envelope_to_height') || order0.indexOf('envelope_to_height') < order0.indexOf('within_controls'), order0.join(' '));
  }

  // ---- what stands on the site darker, under the paths; the site's line ----
  check(t('what stands on the site in the darker grey, under the paths, in every cell'), cells.every((c) => {
    const i = c.svg.indexOf('<g data-sun-eye-standing="1">');
    return i > -1 && i < c.svg.indexOf('<g data-sun-eye-path=') && new RegExp(`data-sun-eye-standing="1"><path [^>]*stroke="${SHADOW_FLAT.line}"`).test(c.svg) && c.svg.includes(`fill="${SHADOW_FLAT.onSite}"`);
  }));
  check(t('the site\'s chain line in every cell'), cells.every((c) => new RegExp(`stroke="${look.site}"[^>]*stroke-dasharray=|stroke-dasharray=[^>]*stroke="${look.site}"`, 'i').test(c.svg)), look.site);
  if (!look.kf && !look.heron) {
    // (the town: what the cell draws but the paths, what stands on the site and the patterns; its roofs lit, its walls shaded, all grey)
    const townOf = (svg: string) => svg.replace(/<g data-sun-eye-(?:path|standing)="[^"]+"[^>]*>[\s\S]*?<\/g>/g, '').replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<g data-sun-path-hours="1">[\s\S]*$/, '');
    const fills = (svg: string) => [...townOf(svg).matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16)));
    const grey = (c: number[]) => Math.max(...c) - Math.min(...c) <= 8;
    check(t('the town in the views\' light grey, the legend\'s'), cells.every((c) => fills(c.svg).every(grey) && fills(c.svg).some((v) => v[0] >= 0xd0 && v[0] < 0xf8))
      && new RegExp(`fill="${SOLAR_TOWN}"[^>]*/>[\\s\\S]{0,400}Existing neighbouring buildings`).test(h));
  }

  // ---- the last cell: from the south, every path, the sun's path of 21 June round it ----
  const south = cells.find((c) => c.name === 'south')?.svg ?? '';
  check(t('from the south: every path in its colours'), tested.every((key) => new RegExp(`<g data-sun-eye-path="${key}"`).test(south) && south.includes(`fill="url(#sun-eye-south-h-${key})"`)));
  const hours = [...south.matchAll(/<circle data-sun-hour="([^"]+)" cx="([-\d.]+)" cy="([-\d.]+)"/g)].map((m) => ({ name: m[1], x: Number(m[2]), y: Number(m[3]) }));
  check(t('from the south: the arc of 21 June, its seven hours from 9 am to 3 pm'), /data-sun-path="21 June"/.test(south) && hours.map((q) => q.name).join(',') === '9 am,10 am,11 am,12 pm,1 pm,2 pm,3 pm', hours.map((q) => q.name).join(','));
  // (the hours' dots in the sun's colour; in Heron white in the arc's black, Heron being black, greys and its one colour)
  const dots = [...south.matchAll(/<circle data-sun-hour="[^"]+" [^>]*fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/gi)].map((m) => `${m[1]} ${m[2]}`.toLowerCase());
  const dotWant = look.heron ? '#ffffff #1a1a1a' : `${look.bands[4]} #3a3c41`.toLowerCase();
  check(t('from the south: the hours\' dots in the sun\'s colour, in Heron white with the black edge'), dots.length === 7 && dots.every((d) => d === dotWant), `${dots[0]} against ${dotWant}`);
  check(t('from the south: the hours run east to west, right to left as the camera looks north'), hours.length === 7 && hours.every((q, i) => !i || q.x < hours[i - 1].x), hours.map((q) => q.x).join(' '));
  check(t('from the south: the sun highest at noon of the seven'), hours.length === 7 && hours[3].y === Math.min(...hours.map((q) => q.y)), hours.map((q) => q.y).join(' '));
  check(t('from the south: dashed on to sunrise and to sunset'), /data-sun-path-dashed="morning"[^>]*stroke-dasharray=/.test(south) && /data-sun-path-dashed="evening"[^>]*stroke-dasharray=/.test(south));
  {
    const ref = (name: string) => /stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/i.exec(new RegExp(`<path data-sun-path-ref="${name}"[^>]*>`).exec(south)?.[0] ?? '');
    const day = /stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/i.exec(/<path data-sun-path="21 June"[^>]*>/.exec(south)?.[0] ?? '');
    const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255); };
    const fainter = (r: RegExpExecArray | null) => !!r && !!day && Number(r[2]) < Number(day[2]) && light(r[1]) > light(day[1]);
    check(t('from the south: the equinox and the summer solstice fainter'), fainter(ref('21 March and September')) && fainter(ref('21 December')), `${ref('21 December')?.slice(1)} ${day?.slice(1)}`);
  }
  check(t('from the south: the days told apart in a key of their own'), /data-sun-path-key="1"[\s\S]*21 June, 9 am to 3 pm[\s\S]*21 March and September[\s\S]*21 December/.test(south));

  // ---- the heading: the legend, the measure, what the page says ----
  const legend = /data-sun-eye-legend="1"[\s\S]*?<\/div><\/div>(?=$|<div class="abs")/.exec(h)?.[0] ?? /data-sun-eye-legend="1"[\s\S]*/.exec(h)?.[0] ?? '';
  const keyed = [...legend.matchAll(/data-sun-eye-key="(\w+)"[^>]*stroke="(#[0-9a-f]{6})"/gi)].map((m) => ({ key: m[1], ink: m[2].toLowerCase() }));
  check(t('the legend: each path in deck order, in its ink'), JSON.stringify(keyed.map((e) => e.key)) === JSON.stringify(tested) && keyed.every((e) => e.ink === inkOf.get(e.key)), keyed.map((e) => `${e.key} ${e.ink}`).join(', '));
  check(t('the legend: each path\'s swatch hatched at its angle and dashed as its outline is'), tested.every((key) => new RegExp(`<pattern id="legend-sun-eye-${key}"[^>]*patternTransform="rotate\\(${lookOf.get(key)!.angle}\\)"`).test(legend)
    && new RegExp(`data-sun-eye-key="${key}"[^>]*stroke-dasharray="${pathDash(lookOf.get(key)!.dash, 0.7)}"`).test(legend)));
  check(t('the legend: the neighbours, what stands on the site, each path\'s envelope, storeys, height and page, the site'), /Existing neighbouring buildings/.test(legend) && /Existing structures within the site/.test(legend) && /The site · the views from the sun at one scale/.test(legend)
    && tested.every((key) => {
      const id = key.replace(/_(\w)/g, (_, ch: string) => ch.toUpperCase()) as keyof typeof TEST_NAME;
      return new RegExp(`${TEST_NAME[id]}: envelope, \\d+ storeys?, [\\d.]+ ?m · page ${firstPage(key)}`).test(legend);
    }), tested.map((key) => firstPage(key)).join(' '));
  {
    const table = /data-sun-eye-table="1"[\s\S]*?<\/table>/.exec(h)?.[0] ?? '';
    const heads = [...table.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    const rows = [...table.matchAll(/<tr>(<td[\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]*>/g, '')));
    check(t('the measure: each path\'s facade in sun at 9 am, 12 pm and 3 pm, and with the hours over the day'), heads.join('|') === `Facade in sun|9 am|12 pm|3 pm|2 h or more` && rows.length === tested.length && rows.every((r) => r.length === 5 && r.slice(1).every((v) => /^\d+%$|^—$/.test(v))), `${heads.join('|')} ${JSON.stringify(rows)}`);
    // (a row's chip a square of its path's ink; in Heron, where the inks are greys, its hatch at its angle and its dashed line)
    check(t('the measure: each row\'s chip the path\'s, in Heron its hatch and its line'), tested.every((key) => (look.heron
      ? new RegExp(`<pattern id="sun-eye-chip-${key}"[^>]*patternTransform="rotate\\(${lookOf.get(key)!.angle}\\)"><path [^>]*stroke="${inkOf.get(key)}"[\\s\\S]*?data-path-chip="1"[^>]*stroke="${inkOf.get(key)}"[^>]*stroke-dasharray="${pathDash(lookOf.get(key)!.dash, 0.4)}"`, 'i').test(table)
      : new RegExp(`background:${inkOf.get(key)};`, 'i').test(table))));
  }
  check(t('what the page says: the path that keeps the most of its facade in sun, and the one that keeps the least'), /data-sun-eye-says="2"[^>]*>(Of the \d+ paths, [^<]+ keeps the most of its facade in sun: 2 hours or more on \d+% of it, 9 am to 3 pm on 21 June\. [^<]+ keeps the least: \d+%\.|Every path keeps 2 hours or more of sun on \d+% of its facade, 9 am to 3 pm on 21 June\.)</.test(h),
    /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(h)?.[1]);
  check(t('the note says that what a path hides from the sun is what it shades'), /data-sun-eye-says="1"[^>]*>[^<]*what a path hides from it is what it shades/.test(h));
  check(t('the page writes no unit type codes, nor where plans come from'), !/\bUT\d|G1\.\d[A-Z]|T1\.\d[A-Z]|librar|\boffice\b/i.test(h.replace(/<[^>]*>/g, ' ')));
}

if (failures.length) {
  console.error(`${failures.length} sun eye check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('the sun eye views: every check passed');
