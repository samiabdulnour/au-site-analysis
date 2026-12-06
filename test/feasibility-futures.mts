/* The feasibility study's future context and the capacity study: on each lot round
 * the site that may redevelop, the largest feasible footprint its envelope
 * holds (lib/futureContext.ts), lots joined where one is too narrow; a lot the
 * capacity study reads as of low potential (a strata scheme, a heritage item,
 * a mature or a small site) stands as it is, and is counted as held. On a
 * made-up site and made-up lots; nothing is fetched.
 *
 *   npx tsx test/feasibility-futures.mts
 */

import { feasibilityStudy, renderFeasibilityDeck, pathFuture, feasibilityJson, type FeasibilityBundle } from '../src/render/feasibilitySheet.js';
import { lonLatToMercator, mercatorToLonLat, mercatorScaleFactor } from '../src/lib/geo.js';

const failures: string[] = [];
// (an office's unit library, where one stands in the working directory, plans the typical floors with its own types:
// these checks are of the deck without one, whatever stands there; the checks of a library set theirs)
process.env.UNIT_LIBRARY = '0';
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };

const ORIGIN = lonLatToMercator({ lon: 151.215, lat: -33.875 });
const K = mercatorScaleFactor(-33.875);
const ll = (xM: number, yM: number): [number, number] => { const p = mercatorToLonLat({ x: ORIGIN.x + xM * K, y: ORIGIN.y + yM * K }); return [p.lon, p.lat]; };
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)];

// A 40 x 50 m site in R4 under an 18.6 m height, a street along the south (y = −10). To the east a wide lot of 50 m;
// to the west three house lots of 15 m; further east a lot the capacity study holds (a strata scheme); north, an R2 lot.
const site = rect(0, 0, 40, 50);
const house = (x: number, mark?: 'tick' | 'cross') => ({
  rings: [rect(x + 3, 8, 9, 15)], heightM: 6.2, known: true, controls: { zone: 'R4', hobM: 18.6, fsr: 1.3 },
  ...(mark ? { capacity: { address: `${x} TEST ST`, mark, mature: false, ...(mark === 'cross' ? { reason: 'strata scheme of 12 lots' } : {}) } } : {}),
});
const parcel = (x: number, w: number, zone: string, numbers: string[]) => ({ rings: [rect(x, 0, w, 50)], numbers, zone, hob: { value: 18.6, units: 'm' }, fsr: 1.3 });
const bundle = {
  address: 'test', siteAddress: 'TEST', generatedAt: '2026-11-11T00:00:00Z', lotDescription: 'Lot 1 DP 1', siteAreaSqm: 2000, areaIsCadastral: true,
  controls: { zoneCode: 'R4', zonePurpose: 'High Density Residential', maxHeightM: 18.6, heightUnits: 'm', fsr: 1.3, heritage: [] },
  siteRing: site, frontages: ['TEST ST', null, null, null], policyAtSite: [], kerbs: [], buildingsSource: 'osm', existing: [],
  roads: [{ name: 'TEST ST', hierarchy: 6, coords: [ll(-200, -10), ll(300, -10)] }],
  parcels: [
    parcel(40, 50, 'R4', ['2']),                                              // wide: a building of its own
    parcel(-15, 15, 'R4', ['1']), parcel(-30, 15, 'R4', ['3']), parcel(-45, 15, 'R4', ['5']),   // house lots: joined
    parcel(90, 40, 'R4', ['4']),                                              // held by the capacity study
    { rings: [rect(0, 60, 40, 40)], numbers: ['7'], zone: 'R2', hob: { value: 9.5, units: 'm' }, fsr: 0.5 },   // R2: a house
  ],
  context: [house(40, 'tick'), house(-15), house(90, 'cross'), { rings: [rect(10, 70, 12, 12)], heightM: 6.2, known: true, controls: { zone: 'R2' } }],
  capacity: { since: 2006, smallSite: 250, strataMax: 30, overridden: 0 },
} as unknown as FeasibilityBundle;

const s = feasibilityStudy(bundle);
const f = s.future;
const lotsOf = (n: string) => f.buildings.filter((fb) => /No\. /.test(fb.name) && fb.name.includes(n));
check('the wide lot takes a building of its own', lotsOf('No. 2,').length === 1 && f.buildings.find((fb) => fb.name.startsWith('No. 2,'))!.lots.length === 1,
  JSON.stringify(f.buildings.map((fb) => ({ name: fb.name, lots: fb.lots, type: fb.type, l: fb.lengthM, st: fb.storeys }))));
check('the house lots are joined, the one nearest the site first', f.buildings.some((fb) => fb.lots.length >= 2 && fb.lots[0] === 1),
  JSON.stringify(f.buildings.map((fb) => fb.lots)));
check('a feasible footprint: 12, 18 or 22 m deep, at most 45 m long, six storeys under 18.6 m', f.buildings.every((fb) => [12, 18, 22].includes(fb.depthM) && fb.lengthM <= 45 && fb.storeys <= 6 && fb.storeys >= 3),
  JSON.stringify(f.buildings.map((fb) => ({ st: fb.storeys, gfa: Math.round(fb.gfaSqm) }))));
check('each stands on its land: its lot\'s outline, or its lots\' joined as one', f.buildings.every((fb) => fb.landRing.length >= 4));

// Z. 2026-11: "the future context should be the same rule for our site and the other site; if we go LEP + 30 there
// should be applied for neighbours"; "don't show future context for stands today". The neighbours rise by the rule of
// the path they are drawn round.
{
  const lep = pathFuture(bundle, s, 'withinControls'), bonus = pathFuture(bundle, s, 'affordableBonus'), none = pathFuture(bundle, s, 'standsToday'), high = pathFuture(bundle, s, 'envelopeToHeight');
  check('round a path within the controls: the neighbours at their LEP\'s, none with a bonus', lep === s.future && lep.rule === 'lep' && lep.buildings.every((fb) => !fb.base));
  check('round the affordable bonus: every neighbour 30% over its LEP\'s, on the same land', bonus.rule === 'bonus' && bonus.buildings.length === lep.buildings.length
    && bonus.buildings.every((fb, i) => !!fb.base && fb.base.storeys === lep.buildings[i].storeys && fb.storeys > fb.base.storeys && fb.heightM <= 18.6 * 1.3 + 1e-6 && fb.gfaSqm > fb.base.gfaSqm && fb.lots.join() === lep.buildings[i].lots.join()),
    JSON.stringify(bonus.buildings.map((fb) => ({ st: fb.storeys, base: fb.base?.storeys, lots: fb.lots }))));
  check('round what stands today: no future, nothing gives way', none.rule === 'none' && none.buildings.length === 0 && none.replaced.every((v) => !v) && none.lots === 0);
  check('round the envelope filled to its height: the neighbours to theirs, no ratio over them', high.rule === 'height' && high.buildings.length > 0 && high.buildings.every((fb) => fb.governs === 'height')
    && high.buildings.reduce((t2, fb) => t2 + fb.gfaSqm, 0) >= lep.buildings.reduce((t2, fb) => t2 + fb.gfaSqm, 0));
  const json = JSON.parse(feasibilityJson(bundle));
  check('the open format gives the futures round each path', json.futureContext?.rule === 'lep' && json.futureContextByPath?.affordableBonus?.rule === 'bonus' && json.futureContextByPath.affordableBonus.buildings === bonus.buildings.length,
    JSON.stringify(json.futureContextByPath));
}
// Z. 2026-11: "for amalgamation we should apply amalgamations of small sites together". A site the capacity study
// marks only for being small is not held: it joins the lots next to it.
{
  const small = { ...bundle, context: bundle.context.map((c, i) => (i === 1 ? { ...c, capacity: { address: '-15 TEST ST', mark: 'cross', mature: false, reason: 'a site of 200 m², under 250 m²' } } : c)) } as unknown as FeasibilityBundle;
  const fs = feasibilityStudy(small).future;
  check('a small site is not held: it is joined with the lots next to it', fs.held === 1 && fs.buildings.some((fb) => fb.lots.includes(1) && fb.lots.length >= 2), JSON.stringify({ held: fs.held, lots: fs.buildings.map((fb) => fb.lots) }));
}
check('the held lot stands as it is, and is counted', f.held === 1 && !f.buildings.some((fb) => fb.lots.includes(4)));
check('the R2 lot stays a house', !f.buildings.some((fb) => fb.lots.includes(5)));
check('the buildings on a lot that redevelops give way to it, built out', f.replaced[0] === true && f.replaced[1] === true && f.replaced[2] === false && f.replaced[3] === false, JSON.stringify(f.replaced));

// The deck: the futures drawn as glass on their own footprints, the key and the assumptions say how they are made
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const deck = renderFeasibilityDeck(bundle, meta);
const within = deck.slides.find((sl) => sl.id.endsWith('_within_controls'))!;
check('the key names the footprint futures', (within.legend ?? []).some((e) => /a feasible footprint on each lot/.test(e.label)));
const assumptions = deck.slides.find((sl) => sl.id.endsWith('_controls_and_assumptions'))!;
check('the assumptions say how the futures are made, and count them', /largest feasible footprint/.test(assumptions.figureHtml) && /1 held as the capacity study reads them/.test(assumptions.figureHtml));
// (a path's separations are on its floors page, the plan page gone; on its spread where it has no floors page)
check('the floors page tests the separations built out', /built out/.test(deck.slides.find((sl) => /_within_controls_floors$/.test(sl.id))?.figureHtml ?? deck.slides.find((sl) => /_within_controls$/.test(sl.id))?.figureHtml ?? ''));
check('the key says the rule the neighbours rise by: the LEP\'s round a path within the controls, 30% over round the bonus', (within.legend ?? []).some((e) => /that may redevelop, to its LEP height and ratio$|that may redevelop, to its LEP height and ratio,/.test(e.label))
  && (deck.slides.find((sl) => sl.id.endsWith('_affordable_bonus'))?.legend ?? []).some((e) => /to its LEP height and ratio and the 30% bonus over them, as the scheme/.test(e.label)),
  (within.legend ?? []).map((e) => e.label).filter((l) => /future/.test(l)).join(' | '));
// what stands today, with a building on the site: its pages draw and test no future
{
  const standing = { ...bundle, existing: [{ footprintSqm: 400, heightM: 9.3, storeys: 3, rings: [rect(8, 10, 20, 20)] }] } as unknown as FeasibilityBundle;
  const sd = renderFeasibilityDeck(standing, meta);
  const st = sd.slides.filter((sl) => /_stands_today/.test(sl.id));
  check('what stands today: its page draws no future and tests nothing built out', st.length >= 1 && st.every((sl) => !(sl.legend ?? []).some((e) => /neighbours' future|neighbour's future|their future/i.test(e.label)) && !/built out/i.test(sl.figureHtml)),
    st.map((sl) => `${sl.id}: ${(sl.legend ?? []).filter((e) => /future/i.test(e.label)).length} ${/built out/i.test(sl.figureHtml)}`).join(' | '));
  check('…while the paths after it still do', sd.slides.some((sl) => /_within_controls$/.test(sl.id) && (sl.legend ?? []).some((e) => /future/i.test(e.label))));
}

// Without the capacity study nothing is held
const free = feasibilityStudy({ ...bundle, capacity: undefined, context: bundle.context.map(({ capacity: _c, ...c }) => c) } as unknown as FeasibilityBundle);
check('without the study nothing is held, and the strata lot redevelops too', free.future.held === 0 && free.future.buildings.some((fb) => fb.lots.includes(4)));

if (failures.length) { console.error(`feasibility futures: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`feasibility futures: ${f.buildings.length} buildings on ${f.lots} lots, ${f.held} held; all checks pass`);
