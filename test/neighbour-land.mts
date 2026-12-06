// The land round a site as a buyer reads it (lib/neighbourLand.ts): each property near it with its dwellings, its
// owners, its potential, its land value and its last sale; and the futures the neighbours take under the policies
// (lib/futureContext.ts: a policy's permission, its least lot, its storeys, and the affordable housing bonus).
//
//   npx tsx test/neighbour-land.mts
import { landParcels, LAND_REACH_M } from '../src/lib/neighbourLand.js';
import { futureContext, BONUS_MIN_GFA_SQM, type FutureLot } from '../src/lib/futureContext.js';
import { lonLatToMercator } from '../src/lib/geo.js';
import type { CapacityResult, CapacityProperty } from '../src/lib/capacity.js';
import type { XY } from '../src/lib/feasibility.js';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`); } else console.log(`  ok   ${name}`); };

// ---- the land: three properties in a row east of the site, 20 m wide each ----
const LAT = -33.9, LON = 151.2, mE = 1 / (111320 * Math.cos((LAT * Math.PI) / 180)), mN = 1 / 110574;
const rect = (x0: number, y0: number, x1: number, y1: number) => [[LON + x0 * mE, LAT + y0 * mN], [LON + x1 * mE, LAT + y0 * mN], [LON + x1 * mE, LAT + y1 * mN], [LON + x0 * mE, LAT + y1 * mN], [LON + x0 * mE, LAT + y0 * mN]];
const prop = (propid: number, base: string, ring: number[][], o: Partial<CapacityProperty> = {}): CapacityProperty => {
  const ringsM = [ring.map(([lon, lat]) => { const m = lonLatToMercator({ lon, lat }); return [m.x, m.y]; })];
  return { propid, base, rings: [ring], ringsM, centroidM: { x: 0, y: 0 }, centroid: { lon: 0, lat: 0 }, areaM2: 600, widthM: 20, small: false, kind: 'single', strata: false, units: 1, flats: 0,
    strataPlans: [], developed: null, active: [], liveDa: [], isSite: false, mature: false, mark: 'tick', ...o } as CapacityProperty;
};
const siteRing = rect(0, 0, 30, 30);
const capacity = {
  options: { strataMax: 30, recentYears: 20, smallScheme: 5, smallSite: 250, narrowSite: 9, thisYear: 2026 }, since: 2006, lots: [],
  properties: [
    prop(1, '1 SITE STREET TOWN', siteRing, { isSite: true, kind: 'site' }),
    prop(2, '2 EAST STREET TOWN', rect(30, 0, 50, 30)),
    prop(3, '4 EAST STREET TOWN', rect(50, 0, 70, 30), { strata: true, kind: 'strata', units: 12, mark: 'cross' }),
    prop(4, '6 EAST STREET TOWN', rect(70, 0, 90, 30), { flats: 4 }),
    prop(5, '90 FAR ROAD TOWN', rect(400, 0, 420, 30)),
  ],
} as unknown as CapacityResult;
const values = new Map([[1, { value: 3_000_000, year: 2026 }], [2, { value: 2_000_000, year: 2026 }], [3, { value: 5_000_000, year: 2026 }]]);
const at = (x: number, y: number) => ({ lon: LON + x * mE, lat: LAT + y * mN });
const sales = [
  { price: 2_400_000, date: '2024-05-01', strata: false, ...at(40, 15) },
  { price: 1_100_000, date: '2015-02-01', strata: false, ...at(40, 15) },
  { price: 900_000, date: '2025-01-01', strata: true, ...at(60, 15) }, { price: 700_000, date: '2024-01-01', strata: true, ...at(60, 15) }, { price: 800_000, date: '2023-01-01', strata: true, ...at(60, 15) },
  { price: 9_000_000, date: '2025-06-01', strata: false, properties: 3, ...at(80, 15) },
];
const land = landParcels(capacity, [siteRing], LAND_REACH_M, values, sales);
const by = (id: number) => land.find((lp) => lp.propid === id)!;
check('the properties within reach, the site first, the far one left out', land.length === 4 && land[0].isSite && !land.some((lp) => lp.propid === 5), land.map((lp) => lp.propid).join(','));
check('a property that touches the site stands 0 m from it; the next ones their distance', by(2).distanceM === 0 && by(3).distanceM >= 19 && by(3).distanceM <= 21 && by(4).distanceM >= 39, `${by(2).distanceM} ${by(3).distanceM} ${by(4).distanceM}`);
check('a house: one dwelling, one owner', by(2).units === 1 && by(2).owners === 1 && !by(2).strata);
check('a strata scheme: its units, an owner to each, and why its potential is low', by(3).units === 12 && by(3).owners === 12 && by(3).mark === 'cross' && /strata/.test(by(3).reason ?? ''), by(3).reason);
check('flats on one title: their count, one owner', by(4).units === 4 && by(4).owners === 1);
check('its land value by its property id; none where the register has none', by(2).landValue?.value === 2_000_000 && by(4).landValue === undefined);
check('its last whole-property sale, the latest; a dealing of several properties is not its price', by(2).lastSale?.price === 2_400_000 && by(2).lastSale?.date === '2024-05-01' && by(4).lastSale === undefined);
check('a strata scheme has no whole sale: its units sold, counted, by their median', by(3).lastSale === undefined && by(3).unitSales?.count === 3 && by(3).unitSales?.median === 800_000);

// ---- the futures under the policies: a low density lot a policy opens, its least land, its storeys, the bonus ----
const sq = (x0: number, y0: number, w: number, h: number): XY[] => [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
const site: XY[] = sq(-40, 0, 30, 30);
const road: XY[][] = [[{ x: -100, y: -8 }, { x: 200, y: -8 }]];
const lot = (o: Partial<FutureLot>, x0 = 0, w = 50, h = 60): FutureLot => ({ rings: [sq(x0, 0, w, h)], ...o });
const one = (l: FutureLot, opts = {}) => futureContext([l], road, site, opts);
check('an R2 lot has no future under its LEP', one(lot({ zone: 'R2', hobM: 9.5, fsr: 0.5 })).buildings.length === 0);
check('…and one where a policy permits flats on it', one(lot({ zone: 'R2', hobM: 9.5, fsr: 0.8, permits: true })).buildings.length === 1);
check('…but not on less land than the policy asks, alone', one(lot({ zone: 'R2', hobM: 9.5, fsr: 0.8, permits: true, minLandSqm: 5000 })).buildings.length === 0);
const six = one(lot({ zone: 'R3', hobM: 22, fsr: 2.2, maxStoreys: 6 })).buildings[0], seven = one(lot({ zone: 'R3', hobM: 22, fsr: 2.2 })).buildings[0];
check('a policy\'s storeys hold its height: six within 22 m, where the height alone holds seven', six?.storeys === 6 && seven?.storeys === 7, `${six?.storeys} ${seven?.storeys}`);
const big = lot({ zone: 'R3', hobM: 22, fsr: 2.2, maxStoreys: 6, bonus: 0.3 }, 0, 70, 70);
const lifted = one(big).buildings[0], plain = one({ ...big, bonus: undefined }).buildings[0];
check('the bonus: a building of a scale to carry it rises 30% over its limit, and keeps what it was at the limit', !!lifted?.base && lifted.base.storeys === plain.storeys && lifted.storeys > plain.storeys && lifted.heightM <= 22 * 1.3 + 1e-6 && lifted.gfaSqm > plain.gfaSqm,
  JSON.stringify({ lifted: lifted && { st: lifted.storeys, h: lifted.heightM, gfa: Math.round(lifted.gfaSqm), base: lifted.base }, plain: plain && { st: plain.storeys, gfa: Math.round(plain.gfaSqm) } }));
check('…and its base is of that scale', (lifted?.base?.gfaSqm ?? 0) >= BONUS_MIN_GFA_SQM);
const small = one(lot({ zone: 'R3', hobM: 12.4, fsr: 0.75, bonus: 0.3 }, 0, 34, 45)).buildings[0];
check('the bonus: a small building does not take it', !!small && !small.base && small.gfaSqm < BONUS_MIN_GFA_SQM, JSON.stringify(small && { gfa: Math.round(small.gfaSqm), base: small.base }));
check('…unless the threshold is lowered', !!one(lot({ zone: 'R3', hobM: 12.4, fsr: 0.75, bonus: 0.3 }, 0, 34, 45), { bonusMinGfaSqm: 100 }).buildings[0]?.base);

console.log(failed ? `neighbour land: ${failed} failure(s)` : 'neighbour land: all checks pass');
process.exit(failed ? 1 : 0);
