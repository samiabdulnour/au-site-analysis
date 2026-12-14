/* The site report's built form page: its town in Flamingo (render/slides.ts, formTownSix).
 *
 * Z., 2026-12, of the site report beside a massing page of the feasibility as Flamingo's two-colour model first drew
 * it: "report should have this graphic"; "Site report only, Built form page. its not in feasibility". So, in
 * Flamingo, each building round the site is in one of the illustration's six colours, chosen by its place, its roof a
 * paler cut and its turned wall the colour's second, outlined in the gold; one with no height recorded keeps the
 * neutral, dashed; the key has one row for the town in place of the storeys' five. FLAMINGO_FORM=storeys draws the page
 * as it was, each building in its storeys' colour. Canary, Kingfisher and Heron keep their storeys' colours, and the
 * feasibility is not this page's to change.
 * Nothing here asks a network.
 *
 *   npx tsx test/built-form-town.mts
 */

import { formTownSix, formNeighbourInks, formTownChips, formSiteEdgeW, flamingoTownRamp, FORM_GOLD_M } from '../src/render/slides.js';
import { drawAxonometric, DUO_TOWN, DUO_TOWN_GOLD, duoTownInk, duoOf, duoRoof, type AxoScene } from '../src/render/axonometric.js';
import { withTemplate, templateFor } from '../src/render/template.js';
import { massingInks, heightBandOf, HEIGHT_BANDS } from '../src/render/atlasKit.js';
import type { XY } from '../src/lib/geo.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); if (!ok) failures.push(name); };
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};
// (the town by place, as Sami first chose it, is FLAMINGO_MATCH=palette now: these checks keep that way of drawing it)
const inStyle = <T,>(style: string, run: () => T, match: string | null = 'palette'): T => withEnv('FLAMINGO_MATCH', match ?? undefined, () => withEnv('FLAMINGO_FORM', undefined, () => withEnv('FLAMINGO_3D', undefined, () => withTemplate(templateFor('slides', style), run))));
const box = (x: number, y: number, w: number, h: number): XY[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const low = (s: string) => s.toLowerCase();

// a town of a hundred and twenty places, every height band among them
const places: { at: XY; h: number }[] = Array.from({ length: 120 }, (_, i) => ({ at: { x: -260 + (i % 12) * 44 + (i % 5), y: -200 + Math.floor(i / 12) * 41 + (i % 7) }, h: [5, 11, 20, 40, 90][i % 5] }));

// ---- the colours: six, by place, in the gold; the neutral where no height is recorded ----
{
  const got = inStyle('flamingo', () => ({ six: formTownSix(), M: massingInks(), inks: places.map((p) => formNeighbourInks(p.h, p.at)), again: places.map((p) => formNeighbourInks(p.h, p.at)), none: formNeighbourInks(undefined, places[0].at) }));
  check('flamingo: the built form page draws its town in the six colours', got.six);
  check('flamingo: every building with a height is in one of the six colours, outlined in the gold', got.inks.every((k) => DUO_TOWN.includes(k.fill) && k.edge === DUO_TOWN_GOLD), JSON.stringify(got.inks.find((k) => !DUO_TOWN.includes(k.fill) || k.edge !== DUO_TOWN_GOLD)));
  check('flamingo: a building\'s colour is its place\'s, the same each time it is drawn', got.inks.every((k, i) => k.fill === got.again[i].fill && k.fill === duoTownInk(places[i].at)));
  const used = new Set(got.inks.map((k) => k.fill));
  check('flamingo: a town of a hundred and twenty buildings shows all six colours', used.size === DUO_TOWN.length, [...used].join(' '));
  const share = DUO_TOWN.map((c) => got.inks.filter((k) => k.fill === c).length / got.inks.length);
  check('flamingo: no colour takes more than a third of the town, none less than a twentieth', Math.max(...share) <= 1 / 3 && Math.min(...share) >= 1 / 20, share.map((x) => x.toFixed(2)).join(' '));
  check('flamingo: the colour does not follow the height: buildings of one storeys\' band are in several colours', [5, 11, 20, 40, 90].every((h) => new Set(got.inks.filter((_, i) => places[i].h === h).map((k) => k.fill)).size >= 3));
  check('flamingo: none of the six is a storeys\' colour, nor the neutral', DUO_TOWN.every((c) => !got.M.bands.map(low).includes(low(c)) && low(c) !== low(got.M.noHeight)));
  check('flamingo: a building with no height recorded keeps the neutral, with no gold', low(got.none.fill) === low(got.M.noHeight) && got.none.edge === undefined, JSON.stringify(got.none));
}

// ---- the switch back, and the other styles ----
{
  const bandsOf = (M: { bands: string[] }) => places.map((p) => M.bands[heightBandOf(p.h)]);
  const storeys = withTemplate(templateFor('slides', 'flamingo'), () => withEnv('FLAMINGO_3D', undefined, () => withEnv('FLAMINGO_FORM', 'storeys', () => ({ six: formTownSix(), inks: places.map((p) => formNeighbourInks(p.h, p.at)), want: bandsOf(massingInks()) }))));
  check('FLAMINGO_FORM=storeys: each building in its storeys\' colour, in the model\'s own line, as the page was', !storeys.six && storeys.inks.every((k, i) => k.fill === storeys.want[i] && k.edge === undefined));
  const flat = withTemplate(templateFor('slides', 'flamingo'), () => withEnv('FLAMINGO_FORM', undefined, () => withEnv('FLAMINGO_3D', 'flat', () => ({ six: formTownSix(), inks: places.map((p) => formNeighbourInks(p.h, p.at)), want: bandsOf(massingInks()) }))));
  check('FLAMINGO_3D=flat: the one-colour model keeps the storeys\' colours', !flat.six && flat.inks.every((k, i) => k.fill === flat.want[i] && k.edge === undefined));
  for (const style of ['canary', 'kingfisher', 'heron']) {
    const o = inStyle(style, () => ({ six: formTownSix(), inks: places.map((p) => formNeighbourInks(p.h, p.at)), want: bandsOf(massingInks()) }));
    check(`${style}: its built form keeps the storeys' colours, with no gold`, !o.six && o.inks.every((k, i) => k.fill === o.want[i] && k.edge === undefined));
  }
}

// ---- by storeys, as the height of buildings plan (Sami 2026-12-14, "use the colours from isonometry - it should match
// with plan of hob": both by storeys in the town's colours), the default ----
{
  const got = inStyle('flamingo', () => ({ six: formTownSix(), ramp: flamingoTownRamp(), inks: places.map((p) => formNeighbourInks(p.h, p.at)), plan: flamingoTownRamp() }), null);
  check('flamingo by storeys: the town in the gold, each building the colour of its storeys\' band in five of the six', got.six && !!got.ramp && got.ramp.length === HEIGHT_BANDS.length && got.ramp.every((c) => DUO_TOWN.includes(c))
    && got.inks.every((k, i) => k.edge === DUO_TOWN_GOLD && k.fill === got.ramp![heightBandOf(places[i].h)]), JSON.stringify(got.inks.slice(0, 5)));
  check('flamingo by storeys: five bands, five colours, one a band', new Set(got.ramp ?? []).size === HEIGHT_BANDS.length);
  const others = ['kingfisher', 'canary', 'heron'].map((st) => inStyle(st, () => flamingoTownRamp(), null));
  check('by storeys: the other looks have no town ramp', others.every((r) => r === null));
}

// ---- drawn: the town in its colours' pairs and the gold; the site's building as it was ----
{
  const SITE_FILL = '#f2b8b0';
  const town = (): AxoScene => ({
    ring: box(-15, -20, 30, 40), frontNormal: { x: 0, y: -1 }, reach: 300,
    built: [{ rings: [box(-12, -17, 24, 34)], z0: 0, z1: 15, fill: SITE_FILL, edge: '#1c1c1c', edgeW: formSiteEdgeW() }],
    neighbours: places.filter((p) => Math.hypot(p.at.x, p.at.y) > 45).map((p) => ({ rings: [box(p.at.x - 9, p.at.y - 9, 18, 18)], heightM: p.h, ...formNeighbourInks(p.h, p.at) })),
    roads: [{ coords: [{ x: -300, y: -30 }, { x: 300, y: -30 }], hierarchy: 4, name: 'A STREET' }], kerbs: [], lots: [], trees: [],
    inks: { site: '#d43d33', future: '#ffffff', futureEdge: '#ffffff', envelope: '#ffffff', kerb: '#99aaaa' },
    silhouette: false, frameM: 600,
    ...(formTownSix() ? { townEdgeW: FORM_GOLD_M } : {}),
  });
  const BOX = { x: 0, y: 30, w: 420, h: 251 };
  const six = inStyle('flamingo', () => ({ svg: low(drawAxonometric(town(), BOX, 'bf')), M: massingInks() }));
  const gold = low(DUO_TOWN_GOLD);
  const strokes = (svg: string, ink: string) => (svg.match(new RegExp(`stroke="${ink}"`, 'g')) ?? []).length;
  check('drawn in flamingo: the town\'s buildings are outlined in the gold', strokes(six.svg, gold) >= 100, String(strokes(six.svg, gold)));
  check('drawn in flamingo: each of the six colours shows its paler roof and its second colour on the wall turned from the light', DUO_TOWN.every((c) => six.svg.includes(`fill="${low(duoRoof(c))}"`) && six.svg.includes(`fill="${low(duoOf(c))}"`)), DUO_TOWN.filter((c) => !six.svg.includes(`fill="${low(duoRoof(c))}"`) || !six.svg.includes(`fill="${low(duoOf(c))}"`)).join(' '));
  check('drawn in flamingo: no building is in a storeys\' colour', six.M.bands.every((c) => !six.svg.includes(`fill="${low(c)}"`) && !six.svg.includes(`fill="${low(duoRoof(c))}"`)));
  // Z. 2026-12, of Parramatta's page: "the outline for our building in flamengo report should be thicker. same
  // thickness as neighbour volumes". What stands on the site in its dark line as heavy as the gold round the town
  // (formSiteEdgeW), the fine line as it was with FLAMINGO_FORM=storeys and in the other styles.
  const siteLines = (svg: string) => [...svg.matchAll(/stroke="#1c1c1c" stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
  const sixSite = siteLines(six.svg);
  check('drawn in flamingo: the line round what stands on the site as heavy as the gold round the town', inStyle('flamingo', formSiteEdgeW) === FORM_GOLD_M && sixSite.length > 0 && sixSite.every((w) => Math.abs(w - FORM_GOLD_M) < 1e-6), sixSite.join(' '));
  check('the site\'s fine line kept with FLAMINGO_FORM=storeys and in Canary, Kingfisher and Heron',
    withTemplate(templateFor('slides', 'flamingo'), () => withEnv('FLAMINGO_3D', undefined, () => withEnv('FLAMINGO_FORM', 'storeys', formSiteEdgeW))) === 0.2 && ['canary', 'kingfisher', 'heron'].every((st) => inStyle(st, formSiteEdgeW) === 0.2));
  check('drawn in flamingo: what stands on the site keeps its own colour in its dark line', six.svg.includes(`fill="${low(duoRoof(SITE_FILL))}"`) || six.svg.includes(`fill="${low(SITE_FILL)}"`));
  const was = withTemplate(templateFor('slides', 'flamingo'), () => withEnv('FLAMINGO_3D', undefined, () => withEnv('FLAMINGO_FORM', 'storeys', () => ({ svg: low(drawAxonometric(town(), BOX, 'bf')), M: massingInks() }))));
  check('drawn with FLAMINGO_FORM=storeys: no gold, and the storeys\' colours', strokes(was.svg, gold) === 0 && was.M.bands.every((c) => was.svg.includes(`fill="${low(duoRoof(c))}"`)) && DUO_TOWN.every((c) => !was.svg.includes(`fill="${low(duoRoof(c))}"`)));
  // the gold's width: FORM_GOLD_M of the town, in the drawing's own units (metres, scaled with the town)
  const widths = [...six.svg.matchAll(new RegExp(`stroke="${gold}" stroke-width="([0-9.]+)"`, 'g'))].map((m) => Number(m[1]));
  check('drawn in flamingo: the gold is one width round every building, FORM_GOLD_M of the town', widths.length >= 100 && widths.every((w) => Math.abs(w - FORM_GOLD_M) < 1e-6), [...new Set(widths.map((w) => w.toFixed(3)))].join(' '));
}

// ---- the key's row for the town ----
{
  const chips = inStyle('flamingo', () => low(formTownChips()));
  check('key: the town\'s row shows the six colours, each a paler roof over its second colour, in the gold', DUO_TOWN.every((c) => chips.includes(`fill="${low(duoRoof(c))}"`) && chips.includes(`fill="${low(duoOf(c))}"`)) && chips.includes(`stroke="${low(DUO_TOWN_GOLD)}"`));
  const xs = [...chips.matchAll(/<rect x="([0-9.]+)" y="[0-9.]+" width="([0-9.]+)"/g)].map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])]);
  check('key: the row keeps inside a key\'s swatch, 5 units wide', xs.length >= 12 && xs.every(([a, z]) => a >= 0 && z <= 5), JSON.stringify(xs.find(([a, z]) => a < 0 || z > 5)));
}

console.log(failures.length ? `\nbuilt-form-town: ${failures.length} FAILED\n  ${failures.join('\n  ')}` : '\nbuilt-form-town: the site report\'s built form page draws Flamingo\'s six-colour town; all checks pass');
process.exit(failures.length ? 1 : 0);
