/* The feasibility study on made-up lots.
 *
 * Geometry and arithmetic only: which storeys a height holds, how the ADG's
 * separations and the podium step the envelope, where the floor space ratio
 * stops the building, the apartments and parking that floor area makes, how
 * high a neighbour may rise, and where the plan writes each tier's number.
 * Nothing here asks a network.
 *
 *   npx tsx test/feasibility.mts
 */

import { computeFeasibility, storeysUnder, archetypeFor, edgeKinds, ringArea, futureHeight, withFour, existingSummary, DEFAULT_ASSUMPTIONS, PARKING_RATES, UNIT_KINDS, ADG_MINIMUM, type XY } from '../src/lib/feasibility.js';
import { sunBands, bandOf } from '../src/render/facadeElevation.js';
import { withTemplate, deckFamilies, vivid, shadeHex, deckLook, TEMPLATES, duoShade } from '../src/render/template.js';
import { zoneFill } from '../src/render/lepPalette.js';
import { lmrForLot } from '../src/lib/lmr.js';
import { unitLibrary, unitFor, unitReach, UNIT_FIT, UNIT_SHORT_M, type LibraryUnit } from '../src/lib/unitLibrary.js';
import { unitFloor, unitSolids, unitSkin, unitNotch, unitGround, boxSolids, plainRing, SKIN, UNIT_CUT_M, UNIT_SILL_M, UNIT_INKS, WALL_PLAIN, WALL_THIN } from '../src/render/unitAxo.js';
import { stitch, furnish, FURNITURE_M, type Shape } from '../src/render/unitFurniture.js';
import { groundTexture, floorMannerNamed, FLOOR_MANNERS, STYLE_MANNERS } from '../src/render/floorManner.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DUO_TOWN, DUO_GROUND, duoRoof, shade as axoShade } from '../src/render/axonometric.js';
import { tierSpot, frontageMiddle, feasibilityStudy, scenarioRows, feasibilityRows, noSchemeSentence, renderFeasibilityDeck, feasibilityCsv, feasibilityJson, isTestPage, lotsShort, explodedFloors, pathSun, coverContents, type FeasibilityBundle, type Parcel } from '../src/render/feasibilitySheet.js';

const failures: string[] = [];
// Z. 2026-12: "I changed the idea about shadow analysis. Make the shadows like this ... full double page". A path's
// shadow page is now eight plans across the spread, hour by hour (its own checks are at the end of this file). The
// page it was, one plan with the shadows laid over each other beside a column of tables, is still to be had with
// FEASIBILITY_SHADOW_PAGE=plan, and the many checks of that plan and its looks below are made of it.
process.env.FEASIBILITY_SHADOW_PAGE = 'plan';
// (an office's unit library, where one stands in the working directory, plans the typical floors with its own types:
// these checks are of the deck without one, whatever stands there; the checks of a library set theirs)
process.env.UNIT_LIBRARY = '0';
// (the floors drawn as the style draws them, an exploded isometric in no manner, whatever the shell names and whatever
// manner the style has of its own: the checks of a manner, of a style's own or of flat floors name theirs)
process.env.FEASIBILITY_FLOORS_MANNER = 'plain';
delete process.env.FEASIBILITY_PLAN_FLOORS;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
// (the floors page's table of typical floors: each row's cells as they are written, tags and all; the tiers' numbers a cell holds)
const floorTable = (h: string): string[][] => [...(/<table class="yt yf">(?:(?!<\/table>)[\s\S])*?<th>Tier<\/th>[\s\S]*?<\/table>/.exec(h)?.[0] ?? '').matchAll(/<tr[^>]*>((?:<td[^>]*>[\s\S]*?<\/td>)+)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]));
const tierNos = (cell: string): number[] => [...cell.matchAll(/<span class="ytier">(\d+)<\/span>/g)].map((m) => Number(m[1]));
// (the number each tier carries on the floors' drawing: where its ring is, how large, and whether on a wall of the tier or beside a corner of it)
const badgesOf = (h: string) => [...h.matchAll(/<g data-exploded-badge="(\d+)" data-badge-on="(wall|corner)">(<path [^>]*\/>)?<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)"/g)].map((m) => ({ n: Number(m[1]), on: m[2], tick: !!m[3], x: Number(m[4]), y: Number(m[5]), r: Number(m[6]) }));
// (the walls a floors' drawing draws of its tiers, each the four corners of its face on the page; and whether a ring lies whole inside one)
const wallsOf = (h: string): number[][][] => [...h.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((m) => [...m[1].matchAll(/<path d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)Z" fill="#(?:ffffff|ececec)"/g)].map((w) => [[Number(w[1]), Number(w[2])], [Number(w[3]), Number(w[4])], [Number(w[5]), Number(w[6])], [Number(w[7]), Number(w[8])]]));
const ringInWall = (bd: { x: number; y: number; r: number }, quad: number[][]): boolean => {
  const turn = quad.map((a, i) => { const b = quad[(i + 1) % 4]; return ((b[0] - a[0]) * (bd.y - a[1]) - (b[1] - a[1]) * (bd.x - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); });
  return turn.every((v) => v >= bd.r - 0.05) || turn.every((v) => v <= -(bd.r - 0.05));
};
// (what a floors' drawing writes, on the drawing itself: its figures, its streets' names, its numbers)
const wordsOn = (h: string): string[] => [...h.slice(h.indexOf('data-exploded="1"')).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
/** One render with an environment switch set to a value, or (undefined) taken off; put back after. */
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};
// Z. 2026-12, of the white massings of Flamingo, Kingfisher and Canary: "the roof should not be white", with a picture
// of Flamingo's massing in colour ("in report the images should look like this"). A path's massing is a colour model
// in those three styles (its own checks are with the styles', below). The white model it was is still to be had with
// FEASIBILITY_ISO_MODEL=white, and the checks of that model's lines, shades and keys are made of it.
const whiteModel = <T,>(run: () => T): T => withEnv('FEASIBILITY_ISO_MODEL', 'white', run);
// (Kingfisher's 3D views are its coloured line model since 2026-12; KINGFISHER_3D=colour keeps the glossy colour and white models the checks below were written for)
const kfColour = <T,>(run: () => T): T => withEnv('KINGFISHER_3D', 'colour', run);
// Z. 2026-11, of the plan and its shadows on one page or on two: "yes split them". A path's plan (its typical floor,
// its lots' numbers, its separations) and its shadow are two pages. What a check read on the one page it reads
// across the two: the first plan page of a deck and the shadow page after it, their drawings, keys and words
// together, with each page as `plan` and `shadow` for a check of which holds what.
type DeckSlide = ReturnType<typeof renderFeasibilityDeck>['slides'][number];
type TwoPlans = DeckSlide & { plan: DeckSlide; shadow?: DeckSlide };
const twoPlans = (acc: TwoPlans | null, sl: DeckSlide): TwoPlans | null => {
  if (!acc) return isTestPage(sl.id, 'plan') ? { ...sl, plan: sl } : null;
  if (acc.shadow || !isTestPage(sl.id, 'shadow')) return acc;
  return { ...sl, figureHtml: acc.plan.figureHtml + sl.figureHtml, legend: [...(acc.plan.legend ?? []), ...(sl.legend ?? [])], narrative: `${acc.plan.narrative ?? ''} ${sl.narrative ?? ''}`, sources: `${acc.plan.sources ?? ''} ${sl.sources ?? ''}`, plan: acc.plan, shadow: sl };
};

const rect = (w: number, h: number): XY[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

// ---- storeys under a height ---------------------------------------------------
check('a 22 m residential height holds 6 storeys at 3.1 m with 1.5 m kept for the roof', storeysUnder(22, 3.1, 3.1, 1.5) === 6, String(storeysUnder(22, 3.1, 3.1, 1.5)));
check('a 4.5 m retail ground floor takes the first storey', storeysUnder(24, 4.5, 3.1, 1.5) === 6, String(storeysUnder(24, 4.5, 3.1, 1.5)));
check('a height under one storey holds none', storeysUnder(3, 3.1, 3.1, 1.5) === 0);

// ---- zones --------------------------------------------------------------------
check('R4 builds apartments', archetypeFor('R4') === 'residential');
check('MU1 builds shop-top housing', archetypeFor('MU1') === 'mixed');
check('E2 builds offices', archetypeFor('E2') === 'commercial');
check('R2 builds no apartments', archetypeFor('R2') === 'none');

// ---- edges: a lot fronting the south, its rear to the north --------------------
{
  const kinds = edgeKinds(rect(30, 40), [true, false, false, false]);
  check('the street edge is the front', kinds[0] === 'front', kinds.join(','));
  check('the opposite edge is the rear', kinds[2] === 'rear', kinds.join(','));
  check('the other two are sides', kinds[1] === 'side' && kinds[3] === 'side', kinds.join(','));
  // The same ring wound the other way round still reads the same.
  const cw = [...rect(30, 40)].reverse();          // edges now: left, top, right, bottom
  const k2 = edgeKinds(cw, [false, false, false, true]);
  check('winding does not change which edge is the rear', k2[1] === 'rear' && k2[3] === 'front', k2.join(','));
}

// ---- a 40 × 50 m R4 lot, 22 m and 1.5:1 ------------------------------------------
{
  const ring = rect(40, 50);
  const y = computeFeasibility({ ring, fronts: [true, false, false, false], siteAreaSqm: ringArea(ring), zone: 'R4', hobM: 22, fsr: 1.5 });
  check('R4: the height holds six storeys', y.storeysByHeight === 6, String(y.storeysByHeight));
  const t1 = y.tiers[0];
  // 6 m off every boundary for storeys 1–4: (40 − 12) × (50 − 12).
  check('R4: storeys 1–4 sit 6 m off every boundary', near(t1.envelopeSqm, 28 * 38, 12), t1.envelopeSqm.toFixed(1));
  const t2 = y.tiers[1];
  // Storeys 5–6: 6 m from the street, 9 m from the sides and the rear: (40 − 18) × (50 − 6 − 9).
  check('R4: storeys 5–6 step back to 9 m from the sides and rear', near(t2.envelopeSqm, 22 * 35, 12), t2.envelopeSqm.toFixed(1));
  check('R4: the floor space ratio caps the floor area', near(y.gfa, 1.5 * 2000, 1) && y.governs === 'fsr', `${y.gfa.toFixed(0)} ${y.governs}`);
  check('R4: fewer storeys are built than the height allows', y.storeys < y.storeysByHeight, `${y.storeys} of ${y.storeysByHeight}`);
  // The office's mix averages 72.5 m²: 3000 m² × 0.85 / 72.5 m² = 35.2 → 35 apartments.
  check('R4: the office mix averages 72.5 m²', near(y.averageUnitSqm, 72.5, 1e-9), String(y.averageUnitSqm));
  check('R4: the apartments are the saleable area over the average size', y.units.total === 35, String(y.units.total));
  check('R4: the mix adds up', UNIT_KINDS.reduce((t, k) => t + y.units[k], 0) === y.units.total);
  check('R4: no studios or four-bedroom flats in the office mix', y.units.studio === 0 && y.units.four === 0);
  check('R4: the mix shares the units by its shares (7, 25, 3)', y.units.one === 7 && y.units.two === 25 && y.units.three === 3, `${y.units.one} ${y.units.two} ${y.units.three}`);
  check('R4: every size in the office mix meets ADG 4D-1', UNIT_KINDS.every((k) => DEFAULT_ASSUMPTIONS.sizes[k] >= ADG_MINIMUM[k]));
  const r = DEFAULT_ASSUMPTIONS.parking;
  const want = Math.ceil(UNIT_KINDS.reduce((t, k) => t + y.units[k] * r[k], 0)) + Math.ceil(y.units.total * r.visitor);
  check('R4: parking is the mix at its rates, plus visitors', y.parking.total === want, `${y.parking.total} vs ${want}`);
  check('R4: the ADG asks a 6 m deep soil dimension on a site over 1500 m²', y.adg.deepSoil.minDimension === 6);
}

// ---- a 30 × 40 m MU1 lot on a corner, 40 m, no FSR mapped ---------------------------
{
  const ring = rect(30, 40);
  const y = computeFeasibility({ ring, fronts: [true, true, false, false], siteAreaSqm: 1200, zone: 'MU1', hobM: 40 });
  check('MU1: the height governs where no FSR is mapped', y.governs === 'height' && y.gfaByFsr === undefined);
  const ground = y.tiers[0];
  check('MU1: the shops fill the lot', near(ground.envelopeSqm, 1200, 10) && ground.use === 'retail', ground.envelopeSqm.toFixed(0));
  const podium = y.tiers[1];
  // Built to both streets and the side, 6 m off the rear (the west edge, opposite the longer east frontage).
  check('MU1: the podium keeps 6 m off the rear only', near(podium.envelopeSqm, 1200 - 6 * 40, 12), podium.envelopeSqm.toFixed(0));
  check('MU1: retail floor area is counted apart from the apartments', y.gfaByUse.retail > 0 && y.gfaByUse.residential > 0);
  check('MU1: the storeys follow the height', y.storeys === y.storeysByHeight, `${y.storeys} vs ${y.storeysByHeight}`);
  // The office template's efficiencies: 95% of the plate for the shops, 72.5% for the apartments.
  const shop = y.floors.find((f) => f.use === 'retail')!, flat = y.floors.find((f) => f.use === 'residential')!;
  check('MU1: the shops take 95% of their plate as GFA', near(shop.gfa / shop.gba, 0.95, 1e-9), String(shop.gfa / shop.gba));
  check('MU1: the apartments take 72.5% of theirs', near(flat.gfa / flat.gba, 0.725, 1e-9), String(flat.gfa / flat.gba));
}

// ---- an L-shaped lot: the envelope is eroded per edge, not clipped by half-planes ------
{
  // A 40 × 40 square with its north-east 20 × 20 corner missing; the street along the south.
  const ring: XY[] = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 20, y: 20 }, { x: 20, y: 40 }, { x: 0, y: 40 }];
  const y = computeFeasibility({ ring, fronts: [true, false, false, false, false, false], siteAreaSqm: ringArea(ring), zone: 'R4', hobM: 12, fsr: 3 });
  // 6 m off every edge: the L of arms 8 m wide (20 − 12) — two 28 × 8 arms sharing an 8 × 8 corner.
  const want = 28 * 8 * 2 - 8 * 8;
  check('L lot: both wings keep their envelope', near(y.tiers[0].envelopeSqm, want, 14), `${y.tiers[0].envelopeSqm.toFixed(0)} vs ${want}`);
}

// ---- a wide R4 lot: a perimeter of 18 m round a courtyard -------------------------------
{
  const ring = rect(90, 90);
  const y = computeFeasibility({ ring, fronts: [true, false, false, false], siteAreaSqm: 8100, zone: 'R4', hobM: 12, fsr: 4 });
  const t = y.tiers[0];
  check('wide lot: the plate is held to the building depth', t.held === 'depth' && t.plateSqm < t.envelopeSqm * 0.8, `${t.held} ${t.plateSqm.toFixed(0)} of ${t.envelopeSqm.toFixed(0)}`);
  // 78 × 78 envelope, an 18 m perimeter: 78² − 42².
  check('wide lot: the perimeter is 18 m deep', near(t.plateSqm, 78 * 78 - 42 * 42, 60), t.plateSqm.toFixed(0));
}

// ---- a residential tower is held to its plate -------------------------------------------
{
  const ring = rect(60, 60);
  const y = computeFeasibility({ ring, fronts: [true, false, false, false], siteAreaSqm: 3600, zone: 'MU1', hobM: 90 });
  const tower = y.tiers.find((t) => t.from >= 9)!;
  check('tower: the plate is held to its size', tower.held === 'tower' && near(tower.plateSqm, DEFAULT_ASSUMPTIONS.towerPlateMax, 40), `${tower.held} ${tower.plateSqm.toFixed(0)}`);
}

// ---- four bedrooms ----------------------------------------------------------------------
{
  const ring = rect(40, 50);
  const y = computeFeasibility({ ring, fronts: [true, false, false, false], siteAreaSqm: 2000, zone: 'R4', hobM: 22, fsr: 1.5,
    assumptions: { mix: { studio: 0, one: 0.2, two: 0.5, three: 0.2, four: 0.1 } } });
  check('four: a share of four-bedroom flats is counted', y.units.four > 0 && UNIT_KINDS.reduce((t, k) => t + y.units[k], 0) === y.units.total, JSON.stringify(y.units));
  check('four: four bedrooms park at the three-bedroom rate', y.assumptions.parking.four === y.assumptions.parking.three);
  // A rate set from feasibility_assumptions.json that names three bedrooms and not four gives four bedrooms the same.
  check('four: a three-bedroom rate given alone carries to four', withFour({ ...PARKING_RATES.subRegional }, { three: 2 }).four === 2);
  check('four: a four-bedroom rate given is kept', withFour({ ...PARKING_RATES.subRegional }, { three: 2, four: 2.5 }).four === 2.5);
}

// ---- overrides ---------------------------------------------------------------------------
{
  const ring = rect(40, 50);
  const y = computeFeasibility({ ring, fronts: [true, false, false, false], siteAreaSqm: 2000, zone: 'R4', hobM: 22, fsr: 1.5, assumptions: { parking: { ...PARKING_RATES.cbd } } });
  check('an override replaces a rate set', y.assumptions.parking.two === 0.7 && y.assumptions.mix.two === DEFAULT_ASSUMPTIONS.mix.two);
}

// ---- the neighbours' future ----------------------------------------------------------------
{
  const R4 = (hobM?: number, fsr?: number, landSqm?: number) => ({ zone: 'R4', hobM, fsr, landSqm });
  // Height alone (no FSR mapped): the whole storeys under it.
  const f = futureHeight(R4(22), 300, 6.2);
  check('future: an R4 neighbour of two storeys rises to the whole storeys under 22 m', f !== undefined && near(f, 7 * 3.1, 1e-6), String(f));
  check('future: R2 stays a house', futureHeight({ zone: 'R2', hobM: 22 }, 300, 6.2) === undefined);
  check('future: a zone code is read whatever its case and spacing', futureHeight({ zone: ' mu1 ', hobM: 30 }, 300, 9) !== undefined);
  check('future: a building at its control is its own future', futureHeight(R4(22), 300, 21.7) === undefined);
  check('future: a building over its control is never lowered', futureHeight(R4(12), 300, 30) === undefined);
  check('future: no control, no future', futureHeight(R4(), 300, 6.2) === undefined);
  // Two storeys assumed: 8 m holds two at 3.1 m and is no rise; 9.5 m holds three.
  const unknown = futureHeight(R4(9.5), 300, undefined);
  check('future: a height not recorded stands at two storeys', futureHeight(R4(8), 300, undefined) === undefined && futureHeight(R4(8), 300, 0) === undefined
    && unknown !== undefined && near(unknown, 9.3, 1e-6), `${futureHeight(R4(8), 300, undefined)} ${unknown}`);
  // The FSR caps it: a 600 m² lot at 2:1 holds 1200 m² of GFA; on a 250 m² footprint at 72.5%
  // that is 1200 / (250 × 0.725) = 6.6 → 6 storeys, under the 28 m height's 9.
  const capped = futureHeight(R4(28, 2, 600), 250, 6.2);
  check('future: the floor space ratio caps the storeys', capped !== undefined && near(capped, 6 * 3.1, 1e-6), String(capped));
  // An airspace RL far above: the ratio governs (Parramatta CBD: 203 m, FSR 10:1, a 500 m² lot, a 400 m² footprint, offices at 85%).
  const cbd = futureHeight({ zone: 'E2', hobM: 203, fsr: 10, landSqm: 500 }, 400, 20);
  check('future: in a CBD the ratio, not the airspace, sets the height', cbd !== undefined && near(cbd, 14 * 3.1, 1e-6), String(cbd));
  // Land less than the footprint (a building over several lots, or a lot shared): at least its footprint.
  const wide = futureHeight(R4(60, 3, 100), 1000, 6.2);
  check('future: the land is at least the footprint', wide !== undefined && near(wide, 4 * 3.1, 1e-6), String(wide));
  check('future: the ratio alone, where no height is mapped', futureHeight(R4(undefined, 2, 600), 250, 6.2) !== undefined);
  check('future: a ratio that holds no more than stands is no rise', futureHeight(R4(28, 0.5, 600), 250, 6.2) === undefined);
  // A leaner efficiency holds fewer storeys from the same floor area.
  const lean = futureHeight(R4(28, 2, 600), 250, 6.2, { residentialEfficiency: 0.95, commercialEfficiency: 0.85 });
  check('future: the efficiency is the study\'s', lean !== undefined && near(lean, 5 * 3.1, 1e-6), String(lean));
}

// ---- the tier numbers in plan ------------------------------------------------------------------
{
  const sq = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const inside = (p: XY, r: XY[]) => p.x > Math.min(...r.map((q) => q.x)) && p.x < Math.max(...r.map((q) => q.x)) && p.y > Math.min(...r.map((q) => q.y)) && p.y < Math.max(...r.map((q) => q.y));
  const lower = sq(0, 0, 40, 30), upper = sq(4, 4, 36, 26);
  const one = tierSpot([lower], [upper], [], 1, 3)!;
  check('labels: the lower tier is numbered in its own band, clear of its edges', !!one && inside(one, lower) && !inside(one, upper)
    && Math.min(one.x, 40 - one.x, one.y, 30 - one.y) >= 1 && Math.min(Math.abs(one.x - 4), Math.abs(one.x - 36), Math.abs(one.y - 4), Math.abs(one.y - 26)) >= 1, JSON.stringify(one));
  const two = tierSpot([upper], [], [one], 1, 3)!;
  check('labels: the upper tier is numbered inside it, apart from the first', !!two && inside(two, upper) && Math.hypot(two.x - one.x, two.y - one.y) >= 3, JSON.stringify(two));
  // Identical envelopes leave no band: the second number still goes in, apart from the first.
  const same = tierSpot([lower], [lower], [], 1, 3)!, next = tierSpot([lower], [], [same], 1, 3)!;
  check('labels: a tier with no band of its own is still numbered, apart', !!same && !!next && inside(same, lower) && Math.hypot(next.x - same.x, next.y - same.y) >= 3);
  check('labels: a tier with no envelope is not numbered', tierSpot([], [], [], 1, 3) === undefined);
}

// ---- the middle of the street frontage -----------------------------------------------------
{
  // A frontage the cadastre draws as two edges is one run: its middle is the run's, not either edge's.
  const ring: XY[] = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 30 }, { x: 0, y: 30 }];
  const m = frontageMiddle(ring, ['MAIN STREET', 'MAIN STREET', null, null, null]);
  check('frontage: the middle of a run of two edges', !!m && near(m.x, 25, 1e-6) && near(m.y, 0, 1e-6), JSON.stringify(m));
  // A run across the ring's seam (the last edge and the first) is still one: 30 m down, then 20 m along, its middle 25 m in.
  const seam = frontageMiddle(ring, ['SIDE ROAD', null, null, null, 'SIDE ROAD']);
  check('frontage: a run across the seam is one run', !!seam && near(seam.x, 0, 1e-6) && near(seam.y, 5, 1e-6), JSON.stringify(seam));
  check('frontage: the longer street wins', (() => { const q = frontageMiddle(ring, ['A ST', null, 'B ST', null, null]); return !!q && near(q.x, 50, 1e-6) && near(q.y, 15, 1e-6); })());
  check('frontage: no street, no middle', frontageMiddle(ring, [null, null, null, null, null]) === undefined);
}

// ---- what stands today -------------------------------------------------------------------
{
  check('stands: nothing standing, nothing said', existingSummary([]) === undefined);
  const one = existingSummary([{ footprintSqm: 980, heightM: 37.2 }])!;
  check('stands: one building, storeys from its height', one.count === 1 && one.storeys === 12 && one.known && near(one.gbaSqm!, 980 * 12, 1), JSON.stringify(one));
  const two = existingSummary([{ footprintSqm: 400, storeys: 3 }, { footprintSqm: 200, heightM: 6.2 }])!;
  check('stands: the tallest speaks, the floor areas add', two.storeys === 3 && near(two.gbaSqm!, 400 * 3 + 200 * 2, 1) && two.footprintSqm === 600, JSON.stringify(two));
  const dumb = existingSummary([{ footprintSqm: 500 }])!;
  check('stands: no height anywhere, no floor area guessed', !dumb.known && dumb.storeys === undefined && dumb.gbaSqm === undefined && dumb.footprintSqm === 500);
}

// ---- the scenarios -------------------------------------------------------------------------
{
  // A 40 × 50 m R4 lot whose FSR (1.5) stops the building below its height (22 m): every path diverges.
  const ringLL: [number, number][] = [[151.2, -33.9], [151.20043, -33.9], [151.20043, -33.89955], [151.2, -33.89955], [151.2, -33.9]];
  const bundle: FeasibilityBundle = {
    address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true,
    siteAreaSqm: 2000, controls: { zoneCode: 'R4', maxHeightM: 22, fsr: 1.5, heritage: [] },
    siteRing: ringLL, frontages: ['TEST ST', null, null, null], roads: [], context: [], buildingsSource: 'none', policyAtSite: [],
    existing: [{ footprintSqm: 900, heightM: 37.2 }],
  };
  const s = feasibilityStudy(bundle);
  check('scenarios: the ratio stops the base below the height', s.base.governs === 'fsr' && s.base.storeys < s.base.storeysByHeight);
  const rows = scenarioRows(bundle, s);
  const ids = rows.map((r) => r.id).join(',');
  check('scenarios: all five paths, what stands first, the reshaped one after the controls', ids === 'standsToday,withinControls,reshaped,affordableBonus,envelopeToHeight', ids);
  const today = rows[0], base = rows[1], reshaped = rows[2], bonus = rows[3], max = rows[4];
  check('scenarios: the reshaped scheme complies, keeps to the controls, and says how it stands', reshaped.ok === true && /RESHAPED TO COMPLY/.test(reshaped.label) && /feasible footprints/.test(reshaped.note) && /row/.test(reshaped.note)
    && !!s.reshaped && s.reshaped.y.gfa <= (bundle.controls.fsr ?? Infinity) * (bundle.siteAreaSqm ?? 0) + 1 && s.reshaped.y.heightM <= (bundle.controls.maxHeightM ?? Infinity) + 1e-6, JSON.stringify(reshaped));
  check('scenarios: what stands is indicative GBA with no mark', today.storeys === '~12' && /GBA/.test(today.gfa ?? '') && today.ok === undefined, JSON.stringify(today));
  check('scenarios: the drawn scheme complies', base.ok === true && /DRAWN/.test(base.label));
  check('scenarios: the bonus waits on eligibility', bonus.ok === null && /eligibility/.test(bonus.note));
  check('scenarios: the maxed envelope does not comply, and names the path', max.ok === false && /clause 4.6|planning proposal/.test(max.note));
  check('scenarios: the maxed envelope reaches the height and holds more', s.max!.storeys === s.base.storeysByHeight && s.max!.gfa > s.base.gfa + 1);
  // Where the envelope, not the ratio, governs, there is no envelope-to-the-height path.
  const openB: FeasibilityBundle = { ...bundle, controls: { zoneCode: 'R4', maxHeightM: 22, heritage: [] }, existing: [] };
  const s2 = feasibilityStudy(openB);
  const ids2 = scenarioRows(openB, s2).map((r) => r.id).join(',');
  check('scenarios: no ratio, no maxed-envelope path and nothing standing', ids2 === 'withinControls,reshaped,affordableBonus', ids2);
  // A 16 m sliver: the separations eat every storey over four, so the bonus gains nothing and is no path.
  const dLon = 16 / (111320 * Math.cos((-33.9 * Math.PI) / 180)), dLat = 40 / 110574;
  const sliver: FeasibilityBundle = {
    ...bundle, existing: [],
    controls: { zoneCode: 'R4', maxHeightM: 40, heritage: [] },
    siteRing: [[151.21, -33.9], [151.21 + dLon, -33.9], [151.21 + dLon, -33.9 + dLat], [151.21, -33.9 + dLat], [151.21, -33.9]],
    siteAreaSqm: 16 * 40,
  };
  const s3 = feasibilityStudy(sliver);
  check('scenarios: a bonus the envelope eats is no path', s3.bonus !== undefined && scenarioRows(sliver, s3).map((r) => r.id).join(',') === 'withinControls',
    scenarioRows(sliver, s3).map((r) => r.id).join(','));

  // What stands over the controls is a path of its own: kept, or rebuilt on its footprint to its height.
  const inner = [[151.20005, -33.89995], [151.20038, -33.89995], [151.20038, -33.8996], [151.20005, -33.8996], [151.20005, -33.89995]];
  const tall: FeasibilityBundle = { ...bundle, existing: [{ footprintSqm: 1060, heightM: 37.2, rings: [inner] }] };
  const st = feasibilityStudy(tall);
  const tallIds = scenarioRows(tall, st).map((r) => r.id).join(',');
  check('rebuilt: a building over the controls keeps its bulk as a path', tallIds === 'standsToday,rebuiltAsStands,withinControls,reshaped,affordableBonus,envelopeToHeight', tallIds);
  // (the storeys what stands is read at, 37.2 m at 3.1 m a storey: the same twelve the summary of what stands counts,
  // where the path took a roof off the height first and built eleven, less than stands)
  check('rebuilt: the storeys what stands is read at, more floor area than the controls give, no ratio over it',
    !!st.retained && st.retained.storeys === 12 && st.retained.storeys === existingSummary(tall.existing!)!.storeys && st.retained.gfa > st.base.gfa * 2 && st.retained.tiers.every((t) => t.existing), JSON.stringify(st.retained && { storeys: st.retained.storeys, gfa: st.retained.gfa, base: st.base.gfa }));
  check('rebuilt: it waits on a variation, not marked compliant', scenarioRows(tall, st)[1].ok === null);
  // Rebuilt to what stands holds what stands, the whole of it (Z. 2026-11, on 86, 88-90, 94 Maroubra Road: "it builds
  // a smaller thing than it is"): every building, the one with no recorded height too, each at the storeys the
  // summary of what stands reads it at, so the path's gross building area is the summary's.
  {
    const sq = (x: number, y: number, w: number, h: number) => { const mE = 111320 * Math.cos((-33.9 * Math.PI) / 180), mN = 110574; const X = (v: number) => 151.20005 + v / mE, Y = (v: number) => -33.89995 + v / mN; return [[X(x), Y(y)], [X(x + w), Y(y)], [X(x + w), Y(y + h)], [X(x), Y(y + h)], [X(x), Y(y)]]; };
    const four: FeasibilityBundle = { ...bundle, controls: { ...bundle.controls, zoneCode: 'R2', maxHeightM: 9.5, fsr: 0.5 }, existing: [
      { footprintSqm: 175, heightM: 7.7, rings: [sq(0, 0, 12.5, 14)] }, { footprintSqm: 185, heightM: 10.4, rings: [sq(14, 0, 12.5, 14.8)] },
      { footprintSqm: 216, heightM: 10.4, rings: [sq(0, 16, 13.5, 16)] }, { footprintSqm: 190, rings: [sq(15, 17, 12.5, 15.2)] },
    ] };
    const sf = feasibilityStudy(four), ex = existingSummary(four.existing!)!;
    check('what stands: four buildings, the tallest three storeys', ex.count === 4 && ex.storeys === 3 && Math.abs(ex.gbaSqm! - (175 * 2 + 185 * 3 + 216 * 3 + 190)) < 1, JSON.stringify(ex));
    check('rebuilt: every building that stands is rebuilt, the one of no recorded height too', sf.standing?.tiers.length === 4, String(sf.standing?.tiers.length));
    check('rebuilt: at the storeys what stands is read at', sf.standing?.storeys === 3 && sf.standing.tiers.map((t) => t.to).sort().join(',') === '1,2,3,3', JSON.stringify(sf.standing?.tiers.map((t) => t.to)));
    check('rebuilt: its gross building area is what stands, not less', !!sf.standing && Math.abs(sf.standing.gba - ex.gbaSqm!) < ex.gbaSqm! * 0.02, `${sf.standing?.gba} against ${ex.gbaSqm}`);
    check('rebuilt: over the controls, it is a path', sf.retained === sf.standing && scenarioRows(four, sf).some((r) => r.id === 'rebuiltAsStands'));
    // the compliance of what stands comes first, and the path that rebuilds it (the same massing) has no second sheet
    const deck = renderFeasibilityDeck(four, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const ids = deck.slides.map((sl) => sl.id);
    const comp = ids.filter((i) => isTestPage(i));
    check('compliance: the current structures\' pages are there, first', comp.length >= 3 && /stands_today_plan_and_separation$/.test(comp[0]) && /stands_today_shadow$/.test(comp[1]) && /stands_today_solar_access$/.test(comp[2]), comp.join(' '));
    // Z. 2026-11: "do the compliance sheets for every scenario produced", "even for this" (the path that rebuilds what stands)
    const rebuiltAt = ids.findIndex((i) => /_rebuilt_as_stands$/.test(i));
    check('compliance: every scenario with a spread has its pages, the path that rebuilds what stands too', rebuiltAt > 0 && /_rebuilt_as_stands_plan_and_separation$/.test(ids[rebuiltAt + 1] ?? '') && /_rebuilt_as_stands_shadow$/.test(ids[rebuiltAt + 2] ?? '') && /_rebuilt_as_stands_solar_access$/.test(ids[rebuiltAt + 3] ?? ''), ids.join(' '));
    // Z. 2026-11: "place the compliance sheet right after the scenario page"; "shadow will be page two"
    const at = ids.findIndex((i) => /_stands_today$/.test(i));
    check('compliance: straight after the page of what it tests, its plan second, its shadow third, the sun fourth', at > 0 && ids[at + 1] === comp[0] && ids[at + 2] === comp[1] && ids[at + 3] === comp[2], ids.join(' '));
    // a building under the controls is no path, but its compliance is still shown, before the designed massings'
    const lowB: FeasibilityBundle = { ...bundle, existing: [{ footprintSqm: 1060, heightM: 6.2, rings: [inner] }] };
    const lowS = feasibilityStudy(lowB), lowDeck = renderFeasibilityDeck(lowB, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const lowComp = lowDeck.slides.map((sl) => sl.id).filter((i) => isTestPage(i));
    check('compliance: what stands under the controls is no path, yet its compliance is shown', lowS.retained === undefined && !!lowS.standing && /stands_today_plan_and_separation$/.test(lowComp[0] ?? '') && /stands_today_shadow$/.test(lowComp[1] ?? '') && /stands_today_solar_access$/.test(lowComp[2] ?? ''), lowComp.join(' '));
    check('compliance: then the designed massings\'', lowComp.length >= 8 && lowComp.slice(4).every((i) => !/stands_today/.test(i)), lowComp.join(' '));
  }

  // The low and mid-rise housing controls: in a low density zone near a town centre, one scheme across the whole site.
  {
    const r2: FeasibilityBundle = { ...bundle, controls: { ...bundle.controls, zoneCode: 'R2', maxHeightM: 9.5, fsr: 0.5 }, existing: [], lmrCentre: { name: 'Maroubra Junction town centre', distanceM: 20 } };
    const sr = feasibilityStudy(r2);
    check('LMR: R2 by a town centre is read: a flat building to 9.5 m and 0.8:1', sr.lmr?.permits === 'residentialFlatBuilding' && sr.lmr.hobM === 9.5 && sr.lmr.fsr === 0.8 && sr.lmr.band === 'inner' && sr.lmr.lifts === true, JSON.stringify(sr.lmr));
    check('LMR: the zone alone gives no scheme; the policy gives one on the whole site', sr.base.archetype === 'none' && !!sr.lmrY && sr.lmrY.archetype === 'residential' && sr.lmrY.gfa > 0 && sr.lmrY.gfa <= 0.8 * (r2.siteAreaSqm ?? 0) + 1, JSON.stringify(sr.lmrY && { storeys: sr.lmrY.storeys, gfa: sr.lmrY.gfa }));
    // Z. 2026-11, on the two-storey ring the envelope drew round the whole site: "the volume is obviously filled and
    // should be higher"; then, on three separate buildings drawn in its place: "it should be unified, one full
    // volume", "like this without the hole in the middle". The scheme is the envelope itself, to the whole of its
    // 9.5 m: one solid volume, three storeys, no courtyard held in it.
    check('LMR: three storeys under the 9.5 m, to the height and not over it', sr.lmrY?.storeys === 3 && Math.abs((sr.lmrY?.heightM ?? 0) - 9.5) < 1e-6, `${sr.lmrY?.storeys} storeys, ${sr.lmrY?.heightM} m`);
    const lt = sr.lmrY!.tiers;
    check('LMR: one volume, the envelope itself: nothing held out of it, no hole in it', lt.length === 1 && lt[0].from === 1 && lt[0].to === 3 && Math.abs(lt[0].plateSqm - lt[0].envelopeSqm) < 1e-6 && lt[0].plate.length === 1 && lt[0].held === undefined, JSON.stringify(lt.map((t) => [t.from, t.to, Math.round(t.plateSqm), Math.round(t.envelopeSqm), t.plate.length, t.held])));
    const perStorey = [1, 2, 3].map((n) => sr.lmrY!.floors.filter((f) => f.storey === n).reduce((t, f) => t + f.gfa, 0));
    check('LMR: floor area on every storey of it, the same on each', perStorey.every((g) => g > 0 && Math.abs(g - perStorey[0]) < 1e-6), perStorey.map((g) => Math.round(g)).join(' / '));
    const capL = 0.8 * (r2.siteAreaSqm ?? 0);
    check('LMR: the ratio governs a volume that holds more than it allows', sr.lmrY!.gfaCapacity > capL ? sr.lmrY!.governs === 'fsr' && Math.abs(sr.lmrY!.gfa - capL) < 1 : sr.lmrY!.governs === 'envelope' && Math.abs(sr.lmrY!.gfa - sr.lmrY!.gfaCapacity) < 1, `${sr.lmrY!.governs}: ${Math.round(sr.lmrY!.gfa)} of ${Math.round(sr.lmrY!.gfaCapacity)}, the ratio ${Math.round(capL)}`);
    // the same land and height without the option: the study's usual building, its depth held, a courtyard in it
    const lowRise = { ...DEFAULT_ASSUMPTIONS, roofAllowance: 0.2 };
    const held = computeFeasibility({ ring: sr.ring, fronts: sr.fronts, siteAreaSqm: r2.siteAreaSqm ?? 0, zone: 'R2', hobM: 9.5, fsr: 0.8, archetype: 'residential', assumptions: lowRise });
    const solid = computeFeasibility({ ring: sr.ring, fronts: sr.fronts, siteAreaSqm: r2.siteAreaSqm ?? 0, zone: 'R2', hobM: 9.5, fsr: 0.8, archetype: 'residential', assumptions: lowRise, envelope: true });
    const plateOf = (y: { tiers: { from: number; plateSqm: number }[] }) => y.tiers.filter((t) => t.from === 1).reduce((t, x) => t + x.plateSqm, 0);
    check('LMR: the option alone makes the difference: the same envelope, none of it held', Math.abs(solid.tiers[0].envelopeSqm - held.tiers[0].envelopeSqm) < 1e-6 && plateOf(solid) >= plateOf(held) && Math.abs(plateOf(solid) - solid.tiers[0].envelopeSqm) < 1e-6, `${Math.round(plateOf(solid))} m² against ${Math.round(plateOf(held))} held, the envelope ${Math.round(solid.tiers[0].envelopeSqm)}`);
    check('LMR: the scheme is that volume', Math.abs(plateOf(sr.lmrY!) - plateOf(solid)) < 1e-6 && sr.lmrY!.storeys === solid.storeys);
    check('LMR: an envelope never holds more floor area than the ratio allows', solid.gfa <= capL + 1 && sr.lmrY!.gfa <= capL + 1);
    check('LMR: deep soil is measured off the whole of its plate', Math.abs(sr.lmrY!.adg.deepSoil.groundFreeSqm - Math.max(0, (r2.siteAreaSqm ?? 0) - plateOf(sr.lmrY!))) < 1, `${Math.round(sr.lmrY!.adg.deepSoil.groundFreeSqm)} m² clear of ${Math.round(plateOf(sr.lmrY!))} m² on ${Math.round(r2.siteAreaSqm ?? 0)}`);
    check('LMR: feasibility_assumptions.json\'s own roof allowance stands', feasibilityStudy({ ...r2, assumptions: { roofAllowance: 1.5 } }).lmrY?.storeys !== 3);
    // Z. 2026-11, on the spread of "within the controls" here, every figure a dash over the height plane alone: "if
    // there is nothing, don't print it". The path keeps its row in the overview's table, with no page.
    const r2Deck = renderFeasibilityDeck(r2, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const r2Ids = r2Deck.slides.map((sl) => sl.id).join(',');
    check('a path that builds nothing has no spread: the deck goes from the overview to the scheme the policy gives', r2Ids === '01_feasibility,02_low_mid_rise,03_low_mid_rise_plan_and_separation,04_low_mid_rise_floors,05_low_mid_rise_shadow,06_low_mid_rise_solar_access,07_low_mid_rise_views_from_the_sun,08_controls_and_assumptions', r2Ids);
    check('…and keeps its row in the overview, with no page', /Within the controls<\/td>(?:.(?!<\/tr>))*>—<\/td><\/tr>/.test(r2Deck.slides[0].figureHtml) && /Low and mid-rise housing<\/td>(?:.(?!<\/tr>))*>02<\/td><\/tr>/.test(r2Deck.slides[0].figureHtml));
    const bare = renderFeasibilityDeck({ ...r2, lmrCentre: undefined }, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false }).slides.map((sl) => sl.id).join(',');
    check('…and a site with no path at all is its overview and its controls', bare === '01_feasibility,02_controls_and_assumptions', bare);
    check('LMR: it is a path, after the controls', scenarioRows(r2, sr).map((r) => r.id).join(',') === 'withinControls,lowMidRise', scenarioRows(r2, sr).map((r) => r.id).join(','));
    const far = feasibilityStudy({ ...r2, lmrCentre: { name: 'Maroubra Junction town centre', distanceM: 950 } });
    check('LMR: beyond 800 m it does not apply', far.lmr === undefined && far.lmrY === undefined);
    check('LMR: with no town centre read, nothing changes', feasibilityStudy({ ...r2, lmrCentre: undefined }).lmrY === undefined);
    const r4 = feasibilityStudy({ ...bundle, lmrCentre: { name: 'X town centre', distanceM: 20 } });
    check('LMR: a zone that takes apartments already keeps its own paths', r4.lmr === undefined && r4.lmrY === undefined);
    const small = feasibilityStudy({ ...r2, siteAreaSqm: 420 });
    check('LMR: a lot under 500 m² is told so and gets no scheme', small.lmr?.bigEnough === false && small.lmrY === undefined);
  }
  const low: FeasibilityBundle = { ...bundle, existing: [{ footprintSqm: 1060, heightM: 6.2, rings: [inner] }] };
  check('rebuilt: a building under the controls is no path of its own', feasibilityStudy(low).retained === undefined);

  // ---- the deck, of the same lots: a spread a path ----

  const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
  const deck = (b: FeasibilityBundle) => renderFeasibilityDeck(b, meta);
  const all = deck(bundle);
  const pages = all.slides.map((sl) => sl.id).join(',');
  // Z. 2026-11: "place the compliance sheet right after the scenario page"; "split solar and shadow with setbacks to
  // two different pages"; "shadow will be page two". Each option: its spread, its shadow and separation, its solar access.
  // (and, Z. 2026-11, "please add sun eye views": its views from the sun, the page after its solar access)
  // (then, of the plan and its shadows on one page or on two: "yes split them". Its plan and its separations, then its shadow)
  // (and, Z. 2026-12, "finish this" of the floors as an exploded isometric: a path with a floor to draw, here the one
  // reshaped to a bar, has a page of its floors after its plan)
  check('deck: the paths side by side, a spread each with its plan, its floors where it has them, its shadow, its solar access and its views from the sun straight after it, the controls last', pages === ['01_feasibility', '02_stands_today',
    '03_within_controls', '04_within_controls_plan_and_separation', '05_within_controls_shadow', '06_within_controls_solar_access', '07_within_controls_views_from_the_sun',
    '08_reshaped', '09_reshaped_plan_and_separation', '10_reshaped_floors', '11_reshaped_shadow', '12_reshaped_solar_access', '13_reshaped_views_from_the_sun',
    '14_affordable_bonus', '15_affordable_bonus_plan_and_separation', '16_affordable_bonus_shadow', '17_affordable_bonus_solar_access', '18_affordable_bonus_views_from_the_sun',
    '19_envelope_to_height', '20_envelope_to_height_plan_and_separation', '21_envelope_to_height_shadow', '22_envelope_to_height_solar_access', '23_envelope_to_height_views_from_the_sun',
    '24_shadow_analysis', '25_controls_and_assumptions'].join(','), pages);
  check('overview: several lots in one line of the figure, as lot/plan, the rest counted', lotsShort('Lot 1 - DP 965310') === 'Lot 1 - DP 965310' && lotsShort('Lot 1 - DP 965310; Lot 10 - DP 1118472; Lot 1 - DP 36591') === '3 lots: 1/DP965310, 10/DP1118472, 1/DP36591'
    && /^5 lots: .* \+ 3 more$/.test(lotsShort('Lot 1 - DP 965310; Lot 10 - DP 1118472; Lot 1 - DP 36591; Lot 4 - DP 12345; Lot 5 - DP 12345')) && lotsShort(undefined) === '—');
  // Z. 2026-11, on the first page's aerial with every lot tinted and written with its zone, beside a massing in the
  // zones' colours: "these two are not matching by style or colour. Let's keep the aerial map there, but simplify the
  // zoning." Over the photograph a zone is an area in one line of its colour, named once; a lot has its number alone.
  {
    const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574;
    const lot = (x: number, y: number, w: number, h: number) => { const x0 = 151.20043 + x * dLon, y0 = -33.9 + y * dLat; return [[x0, y0], [x0 + w * dLon, y0], [x0 + w * dLon, y0 + h * dLat], [x0, y0 + h * dLat], [x0, y0]]; };
    const merc = (lon: number, lat: number) => ({ x: (lon * 20037508.34) / 180, y: (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180)) * (20037508.34 / 180) });
    const sw = merc(151.199, -33.901), ne = merc(151.202, -33.898);
    const pictured = { ...bundle,
      parcels: [{ rings: [lot(2, 0, 15, 40)], numbers: ['2'], zone: 'R4', hob: { value: 18.6, units: 'm' } }, { rings: [lot(17, 0, 15, 40)], numbers: ['4'], zone: 'R4', hob: { value: 18.6, units: 'm' } },
        { rings: [lot(2, 60, 30, 30)], numbers: ['9'], zone: 'R2', hob: { value: 9.5, units: 'm' } }],
      aerial: { tiles: [{ file: 'aerial-0.jpg', left: 0, top: 0, width: 1, height: 1 }], pxWidth: 100, pxHeight: 100, extent: { xmin: sw.x, ymin: sw.y, xmax: ne.x, ymax: ne.y } } } as unknown as FeasibilityBundle;
    const first = (bd: FeasibilityBundle, theme?: string) => renderFeasibilityDeck(bd, meta, theme ? { theme } : {}).slides[0];
    const ov = first(pictured), n = (re: RegExp) => (ov.figureHtml.match(re) ?? []).length;
    // Z. 2026-11, on those lines: "I don't like this, it's not too clear. Fill the surrounding lots instead, like in
    // your site analysis." The lots of each zone filled in its colour over the photograph, no line round the area.
    check('overview: the photograph kept, the surrounding lots filled by their zone, no line round an area', /<image href="data\/aerial-0\.jpg"/.test(ov.figureHtml) && n(/data-zone-area="1" d="[^"]+" fill="#[0-9a-f]{6}" fill-opacity="0\.3"/g) === 2 && n(/data-zone-edge="1"/g) === 0,
      `${n(/data-zone-edge="1"/g)} edges, ${n(/data-zone-area="1"/g)} fills`);
    // Z. 2026-11, on that page: "no white outlines on black lines". The site's line alone over the photograph. (It
    // was black, 1.4 mm; then: "the black site border line is too thick ... usually with a red centre-dot line".)
    check('overview: the site\'s chain line has no white line under it', /<path data-site="1" d="[^"]+" fill="none" stroke="#[0-9a-f]{6}" stroke-width="0\.7" stroke-dasharray="4\.6 1\.3 0\.9 1\.3"/.test(ov.figureHtml)
      && !/stroke="#ffffff" stroke-width="2\.4" stroke-linejoin="round"\/><path data-site="1"/.test(ov.figureHtml) && !/<path d="[^"]+" fill="none" stroke="#ffffff" stroke-width="2\.4"/.test(ov.figureHtml));
    check('overview: the key shows each zone as a filled swatch', (ov.legend ?? []).some((e) => /fill-opacity="0\.3"/.test(e.swatch)) && (ov.legend ?? []).some((e) => /the lots filled by their zone/.test(e.label)));
    {
      process.env.FEASIBILITY_OVERVIEW_ZONES = 'outline';
      const lined = first(pictured, 'canary').figureHtml;
      delete process.env.FEASIBILITY_OVERVIEW_ZONES;
      check('overview: each zone an area in one line of its colour is still to be had', (lined.match(/data-zone-edge="1"/g) ?? []).length === 2 && !/data-zone-area/.test(lined));
    }
    check('overview: a zone and its height written once an area, not on every lot; each lot its number alone', n(/data-zone-label="1"/g) === 2 && n(/R4 · HOB = 18\.6m/g) === 1 && n(/>NO\. 2</g) === 1 && n(/>NO\. 4</g) === 1,
      `${n(/data-zone-label="1"/g)} labels, ${n(/R4 · HOB = 18\.6m/g)} of R4`);
    check('overview: the key names the zones by their lines, the lots by their numbers', (ov.legend ?? []).some((e) => /each with its street number/.test(e.label)) && !(ov.legend ?? []).some((e) => /tinted by its zone/.test(e.label)));
    process.env.FEASIBILITY_OVERVIEW_ZONES = 'lots';
    const old = first(pictured).figureHtml;
    delete process.env.FEASIBILITY_OVERVIEW_ZONES;
    check('overview: each lot tinted and written with its zone is still to be had', !/data-zone-edge/.test(old) && (old.match(/R4 · HOB = 18\.6m/g) ?? []).length === 2);
    check('overview: Heron keeps its hatches over the photograph', !/data-zone-edge/.test(first(pictured, 'heron').figureHtml));
  }
  check('deck: every page an A3 atlas spread', (all.html.match(/<section class="slide atlas"/g) ?? []).length === 25);
  // Several drawings in one document: an id used twice would clip one with another's frame.
  const used = [...all.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const twice = used.filter((v, i) => used.indexOf(v) !== i);
  check('deck: no id is used twice', twice.length === 0, [...new Set(twice)].slice(0, 5).join(', '));
  check('deck: the kept bulk gets its spread, after what stands and its pages', deck(tall).slides.slice(1, 7).map((sl) => sl.id).join(',') === '02_stands_today,03_stands_today_plan_and_separation,04_stands_today_shadow,05_stands_today_solar_access,06_stands_today_views_from_the_sun,07_rebuilt_as_stands', deck(tall).slides.map((sl) => sl.id).join(','));
  check('deck: fewer paths, fewer pages', deck(openB).slides.length === 19 && deck(sliver).slides.length === 7,
    `${deck(openB).slides.length}, ${deck(sliver).slides.length}`);
  check('deck: the overview names each path\'s page', /Envelope to the height<\/td>(?:.(?!<\/tr>))*>19<\/td>/.test(all.html) && /Reshaped to comply<\/td>(?:.(?!<\/tr>))*>08<\/td>/.test(all.html));

  // ---- sun and shadow at mid winter, on the same lots ----
  const sunRows = feasibilityRows(bundle, s);
  const r4a = sunRows.find((r) => r.label === '4A. SOLAR AND DAYLIGHT ACCESS');
  check('sun: the controls table gives the share with two hours, and marks it', !!r4a && /^\d+% \(\d+ of \d+\)/.test(r4a.proposed?.[0] ?? '') && typeof r4a.ok === 'boolean', JSON.stringify(r4a));
  check('sun: the council not known, two hours are said to be assumed', /two hours assumed/.test(r4a?.controls?.join(' ') ?? ''), JSON.stringify(r4a?.controls));
  check('sun: no direct sunlight has its row', sunRows.some((r) => r.label === '4A. NO DIRECT SUNLIGHT'));
  // the feasibility's own pages say nothing of the sun: it has a spread of its own, after each path's
  const page = (id: string) => all.slides.find((sl) => sl.id === id)!;
  check('sun: the overview and the path\'s spread carry no sun', !/Sun 2\sh|of sun/.test(page('01_feasibility').figureHtml + (page('01_feasibility').narrative ?? ''))
    && !/stroke-width="0\.07"/.test(page('03_within_controls').figureHtml) && !/sun/i.test(page('03_within_controls').narrative ?? ''));
  check('sun: the scenarios still carry each drawn path\'s share for the open formats', scenarioRows(bundle, s).filter((r) => r.id !== 'standsToday').every((r) => /^\d+%$/.test(r.sun ?? '')),
    JSON.stringify(scenarioRows(bundle, s).map((r) => r.sun)));
  const planPg = page('04_within_controls_plan_and_separation'), shade = page('05_within_controls_shadow'), solar = page('06_within_controls_solar_access');
  // the apartments' panels on the massing (axonometric cells, outlined at 0.07), and the key's yellow
  // What each criterion asks, in full, is a line of small print under its own row on the first option's pages, and on no other's.
  // It was a table of its own under the others ("Assessment criteria"), which ran into the page's key: no such block now.
  const notes = (html: string) => [...html.matchAll(/<tr class="yn"><td colspan="4">([^<]*)<\/td><\/tr>/g)].map((m) => m[1]);
  const bonusPlan = page('15_affordable_bonus_plan_and_separation'), bonusShade = page('16_affordable_bonus_shadow'), bonusSolar = page('17_affordable_bonus_solar_access');
  check('compliance: three pages an option, titled for it, what the criteria ask written out only on the first option\'s', planPg.title === 'Within the controls: plan' && shade.title === 'Within the controls: shadow' && solar.title === 'Within the controls: solar access'
    && bonusPlan.title === 'Affordable bonus: plan' && bonusShade.title === 'Affordable bonus: shadow' && bonusSolar.title === 'Affordable bonus: solar access'
    && notes(planPg.figureHtml).length >= 1 && notes(shade.figureHtml).length >= 1 && notes(solar.figureHtml).length >= 3 && notes(bonusPlan.figureHtml).length + notes(bonusShade.figureHtml).length + notes(bonusSolar.figureHtml).length === 0,
    `${notes(planPg.figureHtml).length}, ${notes(shade.figureHtml).length} and ${notes(solar.figureHtml).length} on the first, ${notes(bonusPlan.figureHtml).length + notes(bonusShade.figureHtml).length + notes(bonusSolar.figureHtml).length} on the third`);
  check('compliance: each criterion\'s note under its own row, on the page that tests it, none in a block of its own', notes(shade.figureHtml).some((n) => n.startsWith('ADG 3B-2')) && notes(planPg.figureHtml).some((n) => n.startsWith('ADG 3F-1'))
    && ['ADG 4A-1', 'ADG 4A-2', 'The most floor area allowed'].every((t) => notes(solar.figureHtml).some((n) => n.startsWith(t)))
    && /<tr class="noted"><td>Building separation<\/td>[\s\S]*?<\/tr><tr class="yn"><td colspan="4">ADG 3F-1/.test(planPg.figureHtml) && !/Assessment criteria/.test(all.html), [...notes(planPg.figureHtml), ...notes(shade.figureHtml), ...notes(solar.figureHtml)].join(' | '));
  check('compliance: the criteria split between the three pages, each marked: the separation; the shadow; the sun and the feasibility', planPg.figureHtml.includes('<td>Building separation</td>') && !planPg.figureHtml.includes('<td>Overshadow impact</td>')
    && shade.figureHtml.includes('<td>Overshadow impact</td>') && !shade.figureHtml.includes('<td>Building separation</td>')
    && ['Overshadow impact', 'Building separation'].every((t) => !solar.figureHtml.includes(`<td>${t}</td>`))
    && ['Solar access, 2 h', 'Solar access, none', 'Feasibility'].every((t) => solar.figureHtml.includes(`<td>${t}</td>`) && !shade.figureHtml.includes(`<td>${t}</td>`) && !planPg.figureHtml.includes(`<td>${t}</td>`))
    && solar.figureHtml.indexOf('Solar access, 2 h') < solar.figureHtml.indexOf('<td>Feasibility</td>'));
  // (the plan page: no shadow on it, each separation dimensioned; the shadow page: the shadows, no dimension)
  check('split: the plan page draws no shadow and says so, the shadow page no separation', !/SHADOWS AT|shadows at 9 am/i.test(planPg.figureHtml) && !/mix-blend-mode:multiply/.test(planPg.figureHtml) && !/data-own-contour/.test(planPg.figureHtml)
    && /shadows at 9 am, 12 pm and 3 pm/i.test(shade.figureHtml) && !/data-dim="/.test(shade.figureHtml) && !/data-plan-floor/.test(shade.figureHtml)
    && !(planPg.legend ?? []).some((e) => /shadow/i.test(e.label)) && (planPg.legend ?? []).some((e) => /^Building separation/.test(e.label))
    && (shade.legend ?? []).some((e) => /shadow/i.test(e.label)) && !(shade.legend ?? []).some((e) => /^Building separation/.test(e.label)),
    [(planPg.legend ?? []).map((e) => e.label.slice(0, 18)).join(' | '), (shade.legend ?? []).map((e) => e.label.slice(0, 18)).join(' | ')].join(' || '));
  check('split: each page says its own, the separations on the plan page and the shadow on its own', /separation|within 24 m/.test(planPg.narrative ?? '') && !/adds (no )?shadow/.test(planPg.narrative ?? '')
    && /adds (no )?shadow/.test(shade.narrative ?? '') && !/separation/.test(shade.narrative ?? '') && /Separation is the least distance/.test(planPg.sources ?? '') && /Shadows at mid winter/.test(shade.sources ?? '')
    && !/Shadows at mid winter/.test(planPg.sources ?? '') && !/Separation is the least distance/.test(shade.sources ?? ''), `${planPg.narrative} || ${shade.narrative}`);
  check('compliance: feasibility within the controls is 100% and ticked; filled to the height, over and crossed', /<td>Feasibility<\/td>(?:.(?!<\/tr>))*100%(?:.(?!<\/tr>))*M0\.6,2\.1/.test(solar.figureHtml)
    && /<td>Feasibility<\/td>(?:.(?!<\/tr>))*1\d\d%(?:.(?!<\/tr>))*M1,0\.6/.test(page('22_envelope_to_height_solar_access').figureHtml));
  // Z. 2026-11: "the roof shouldn't be counted, coloured like that: we care only for facades, not the roof"
  // Z. 2026-11: "make the roof white". The solar access views' roofs white, as every roof of the scheme now is.
  check('solar access: the roofs white', /<path d="[^"]+" fill="#ffffff" fill-rule="evenodd" stroke="#000000"/.test(solar.figureHtml));
  check('compliance: the sun on each facade, by the way it looks; no roof in it', />Sun on each facade</.test(solar.figureHtml) && !/the roof/.test(solar.figureHtml.slice(0, solar.figureHtml.indexOf('<svg')))
    && !/<td>roof, all tiers<\/td>/.test(solar.figureHtml) && /<td>N<\/td>/.test(solar.figureHtml) && !/Its roof has/.test(solar.narrative ?? ''));
  check('solar access: the apartments storey by storey, their number the option\'s', /Apartments, storey by storey/.test(solar.figureHtml) && !/Apartments, storey by storey/.test(shade.figureHtml));
  // Solar access: two massings, one over the other, every facade and the roof coloured by its band of hours (flat
  // cells, white-edged), and no plan: the plan is the shadow's, the page before.
  const hasPlan = (html: string) => html.includes('<clipPath id="plan-');
  check('solar access: the massing from the street corner over the same from the opposite one, the page theirs, no plan on it', ['From the street corner', 'From the opposite corner'].every((t) => solar.figureHtml.includes(t)) && !hasPlan(solar.figureHtml)
    && (solar.figureHtml.match(/stroke="#ffffff" stroke-width="0\.07"/g) ?? []).length > 50 && (solar.legend ?? []).some((e) => /^Facades, hours of sun/.test(e.label)) && (solar.legend ?? []).some((e) => /roofs, white: not counted/.test(e.label))
    && !(solar.legend ?? []).some((e) => /laid over the last|Separation:/.test(e.label)));
  check('shadow: the plan the whole page, no massing on it, its key the shadows\'', hasPlan(shade.figureHtml) && !/From the street corner/.test(shade.figureHtml) && /height="297mm"/.test(shade.figureHtml)
    && (shade.legend ?? []).some((e) => /shadows on 21 June, at 9 am, 12 pm and 3 pm/.test(e.label)) && !(shade.legend ?? []).some((e) => /Facades, hours of sun/.test(e.label)));
  // Z. 2026-11: "please add sun eye views", with a sheet of one: "it should respect the style, but the layout could
  // be pretty much like this". A page after the solar access: seven views from the sun, each whole hour from 9 to 3,
  // two across and four down, each named with its hour and where the sun stands; the eighth cell the share of the
  // facade that has its hours; beside them the facade in sun hour by hour.
  {
    const eye = page('07_within_controls_views_from_the_sun');
    const names = [...eye.figureHtml.matchAll(/<div class="abs maplabel" style="left:([\d.]+)mm;top:([\d.]+)mm">([^<]+)<\/div>/g)].map((x) => ({ left: Number(x[1]), top: Number(x[2]), text: x[3] }));
    check('sun-eye: seven views, on the hour from 9 to 3, each named with its hour and where the sun stands', names.length === 7 && /^9 am · sun at \d+°, \d+° up$/.test(names[0].text) && /^12 pm · sun at \d+°, \d+° up$/.test(names[3].text) && /^3 pm · /.test(names[6].text), names.map((x) => x.text).join(' | '));
    // Z. 2026-11: "make the sun eye view graphics on the whole page … the numbers in the top left and the rest are
    // seven squares, three on top, four on the bottom". A grid of eight over the spread, the figures its first cell.
    const tops = [...new Set(names.map((x) => x.top))].sort((p, q) => p - q), lefts = [...new Set(names.map((x) => x.left))].sort((p, q) => p - q);
    check('sun-eye: the whole spread a grid, three views on top beside the figures, four under', tops.length === 2 && lefts.length === 4 && names.filter((x) => x.top === tops[0]).length === 3 && names.filter((x) => x.top === tops[1]).length === 4
      && names.filter((x) => x.top === tops[0]).every((x) => x.left > 100) && lefts[0] < 20 && lefts[3] > 300 && /^9 am/.test(names[0].text) && names[3].top === tops[1] && names[3].left === lefts[0],
      JSON.stringify(names.map((x) => [x.left, x.top])));
    const cellLeft = Number(/data-sun-eye-figure="1" style="left:([\d.]+)mm;top:([\d.]+)mm/.exec(eye.figureHtml)?.[1] ?? 999), cellTop = Number(/data-sun-eye-figure="1" style="left:([\d.]+)mm;top:([\d.]+)mm/.exec(eye.figureHtml)?.[2] ?? 999);
    check('sun-eye: the figures in the first cell, the top left', cellLeft < 20 && cellTop < tops[1] && cellTop >= tops[0] && !eye.narrative && !(eye.legend ?? []).length && !eye.sources, `${cellLeft} ${cellTop}`);
    check('sun-eye: the share of its facade with its hours, large', /data-sun-eye-figure="1"[^>]*><div[^>]*font-size:46pt[^>]*>\d+%<\/div><div[^>]*>of its facade has 2 hours of sun or more, 9 am to 3 pm on 21 June\.</.test(eye.figureHtml));
    check('sun-eye: the facade in sun, hour by hour, in a table of seven in that cell', /data-sun-eye-table="1"/.test(eye.figureHtml) && />Facade in sun</.test(eye.figureHtml) && ['9 am', '10 am', '11 am', '12 pm', '1 pm', '2 pm', '3 pm'].every((w) => eye.figureHtml.includes(`<td>${w}</td>`)));
    const eyeKey = eye.figureHtml.slice(eye.figureHtml.indexOf('data-sun-eye-key="1"'));
    const sunInk = /fill="(#[0-9a-fA-F]{6})"[^>]*\/>(?:<path[^>]*\/>)*<\/svg><span[^>]*>Its facade in sun at that hour/.exec(eyeKey)?.[1] ?? '';
    check('sun-eye: a cell in sun in the style\'s sun yellow, keyed in the cell; no hours\' bands on it', !!sunInk && (eye.figureHtml.match(new RegExp(`fill="${sunInk}"`, 'g')) ?? []).length > 20 && /Its facade in shadow at that hour/.test(eyeKey) && /Neighbours in grey at their heights/.test(eyeKey)
      && !/Facades, hours of sun/.test(eye.figureHtml), sunInk);
    check('sun-eye: titled for its option, and the solar access page points to it', eye.title === 'Within the controls: from the sun' && /its views from the sun on page 07/.test(solar.sources ?? '') && isTestPage(eye.id, 'sunEye'));
    check('sun-eye: no plan, no height plane, no tree on it', !hasPlan(eye.figureHtml) && !/HEIGHT OF BUILDING PLANE/.test(eye.figureHtml));
  }
  check('shadow: the land its shadow falls on, counted', /The shadow it adds/.test(shade.figureHtml) && ['residential lots', 'heritage items', 'parks and reserves'].every((t) => shade.figureHtml.includes(`<td>${t}</td>`)));
  // Z. 2026-11: "make the isometry here for the full half page and remove the plan: the plan is visible in shadow";
  // "keep the rule with full isometry everywhere; if there is nothing interesting for compliance, don't show the
  // shadow or plan at all". Every path's own spread draws its massing alone, the whole page; its plan is the page
  // after, with its shadow, where it has apartments to test, and nowhere where it has none.
  const own = page('03_within_controls');
  check('a path\'s spread: its massing the whole page, its plan on the page after', !hasPlan(own.figureHtml) && /height="297mm"/.test(own.figureHtml) && /Its plan and its separations are on page 04, its shadow on page 05/.test(own.sources ?? ''), (own.sources ?? '').slice(-200));
  check('a path\'s spread: one with nothing to test draws its massing the whole page too, and has no plan anywhere', !hasPlan(page('02_stands_today').figureHtml) && /height="297mm"/.test(page('02_stands_today').figureHtml) && !/Its plan is on page/.test(page('02_stands_today').sources ?? '')
    && all.slides.filter((sl) => hasPlan(sl.figureHtml)).map((sl) => sl.id).join(',') === ['01_feasibility', '04_within_controls_plan_and_separation', '05_within_controls_shadow', '09_reshaped_plan_and_separation', '11_reshaped_shadow', '15_affordable_bonus_plan_and_separation', '16_affordable_bonus_shadow', '20_envelope_to_height_plan_and_separation', '21_envelope_to_height_shadow'].join(','),
    all.slides.filter((sl) => hasPlan(sl.figureHtml)).map((sl) => sl.id).join(','));
  check('the pages point to each other', /Its shadow is on page 05, its apartments' sun on page 06/.test(planPg.sources ?? '') && /Its plan and its separations are on page 04, its apartments' sun on page 06/.test(shade.sources ?? '')
    && /Its plan and its separations are on page 04, its shadow on page 05, its views from the sun on page 07/.test(solar.sources ?? '') && /Every assumption is on page 25/.test(shade.sources ?? '') && /Every assumption is on page 25/.test(planPg.sources ?? ''));
  {
    // an office scheme: no apartment's sun to test, but its shadow and its separations are; the feasibility's criterion goes with them
    const officeDeck = deck({ ...bundle, controls: { ...bundle.controls, zoneCode: 'E2' } }), oIds = officeDeck.slides.map((sl) => sl.id);
    const oPlan = officeDeck.slides.find((sl) => /_within_controls_plan_and_separation$/.test(sl.id)), oShade = officeDeck.slides.find((sl) => /_within_controls_shadow$/.test(sl.id));
    check('compliance: a scheme with no apartments has its plan and its shadow pages alone, the feasibility\'s criterion on the first', !!oPlan && !!oShade && !oIds.some((i) => /_within_controls_solar_access$/.test(i))
      && oPlan.figureHtml.includes('<td>Feasibility</td>') && !oShade.figureHtml.includes('<td>Feasibility</td>') && !/apartments' sun on page/.test(`${oPlan.sources} ${oShade.sources}`)
      && oIds.indexOf(oPlan.id) === oIds.findIndex((i) => /_within_controls$/.test(i)) + 1 && oIds.indexOf(oShade.id) === oIds.indexOf(oPlan.id) + 1, oIds.join(','));
  }
  check('compliance: the plan draws the shadow at 9, 12 and 3', /9 AM/.test(shade.figureHtml) && /12 PM/.test(shade.figureHtml) && /3 PM/.test(shade.figureHtml), (shade.figureHtml.match(/\d+ [AP]M/g) ?? []).join(','));
  // Z. 2026-11: "the shadow should be the same scale as plans"; then, on a version that drew the shadow on the path's
  // numbered plan and left the neighbours' shadows out: "the previous shadow was better: just update the scale and
  // colours, keep the shadows with the same information". The report's sun page as it was, at the overview's scale and
  // in the plans' colours.
  const scaleOf = (html: string) => (html.match(/class="abs maplabel[^"]*"[^>]*>[^<]*?1:([\d ]+)/) ?? html.match(/1:([\d ]+) ·/) ?? [])[1];
  check('shadow: its plan at the overview\'s scale', !!scaleOf(shade.figureHtml) && scaleOf(shade.figureHtml) === scaleOf(page('01_feasibility').figureHtml), `${scaleOf(shade.figureHtml)} against ${scaleOf(page('01_feasibility').figureHtml)}`);
  check('shadow: the path\'s plan, each tier badged as in the schedule; no zone written on it', /<circle cx="[\d.]+" cy="[\d.]+" r="2\.2" fill="#ffffff"/.test(shade.figureHtml)
    && !/HOB =/.test(shade.figureHtml) && (shade.legend ?? []).some((e) => /Envelope of each tier, numbered as in the schedule/.test(e.label)));
  // the bands of sun hours in each style's own palette: six, blue short of two hours and warm from two, the neighbours apart
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const sunOf = (st: string) => withTemplate(st, () => ({ bands: sunBands(), f: deckFamilies(), none: bandOf(0).fill, four: bandOf(4.5).fill, top: bandOf(5.5).fill }));
  const styles = ['flamingo', 'kingfisher', 'canary'].map(sunOf), heronSun = sunOf('heron');
  const apart = (bands: { fill: string }[]) => bands.slice(1).every((x, i) => { const p2 = rgb(bands[i].fill), q2 = rgb(x.fill); return Math.hypot(p2[0] - q2[0], p2[1] - q2[1], p2[2] - q2[2]) > 40; });
  // Heron's are its context sheet's colours, run as the lorikeet runs: slates short of two hours, its walks' green at
  // two, sand and tan from three, the sheet's red (not the lorikeet's) for the most sun
  check('sun bands: Heron\'s seven in its context sheet\'s colours, slates short of two hours, green at two, warm from three, its red on top, each apart from the next', heronSun.bands.length === 7
    && heronSun.bands.slice(0, 3).every((x) => { const [r, , b2] = rgb(x.fill); return b2 > r; }) && (([r, g, b2]) => g > r && g > b2)(rgb(heronSun.bands[3].fill))
    && heronSun.bands.slice(4).every((x) => { const [r, , b2] = rgb(x.fill); return r > b2; }) && heronSun.top.toLowerCase() === '#cf4a2e' && heronSun.four !== heronSun.top && apart(heronSun.bands), JSON.stringify(heronSun.bands.map((y) => y.fill)));
  check('sun bands: seven in each colour style after the lorikeet, blues short of two hours, green at two, warm from three, each apart from the next', styles.every(({ bands }) => bands.length === 7
    && bands.slice(0, 3).every((x) => { const [r, , b2] = rgb(x.fill); return b2 > r; }) && (([r, g, b2]) => g > r && g > b2)(rgb(bands[3].fill))
    && bands.slice(4).every((x) => { const [r, , b2] = rgb(x.fill); return r > b2; })
    && apart(bands)),
    JSON.stringify(styles.map((x) => x.bands.map((y) => y.fill))));
  check('sun bands: each colour style its own blues, every one topped by #FF5A3D at five hours and over; a boundary belongs to the band above', new Set([...styles, heronSun].map((x) => x.none)).size === 4
    && styles.every((x) => x.top === '#FF5A3D' && x.four !== x.top) && bandOf(0).label === 'none' && bandOf(0.25).label === 'under 1 h' && bandOf(2).label === '2–3 h' && bandOf(1.75).label === '1–2 h' && bandOf(4.5).label === '4–5 h' && bandOf(5).label === '5 h and over');
  // the plan as the report's sun page draws it: every hour 9 to 3 a translucent layer, the buildings with their storeys,
  // set in Arial; in the plans' colours, the scheme's plate on paper over its own shadow in its use's colour
  const planSvg = shade.figureHtml.slice(shade.figureHtml.indexOf('<clipPath id="plan-within'));
  // Z. 2026-11: "the shadow of our design should have a different colour than the others". The envelope's in the
  // style's accent, the neighbours' in grey; each an hour a soft layer that darkens what is under it.
  // Z. 2026-11: "for shadow of neighbour show only 9, 12 and 15 hours". Three layers of each, at 9 am, 12 pm and 3 pm.
  const accentInk = (planSvg.match(/<g opacity="0\.26" style="mix-blend-mode:multiply"><path d="[^"]+" fill="(#[0-9a-fA-F]{6})" fill-rule="evenodd"\/>/) ?? [])[1];
  check('shadow: the envelope\'s own shadow at 9 am, 12 pm and 3 pm, a layer each, in a colour of its own and not the neighbours\' grey', (planSvg.match(/<g opacity="0\.26" style="mix-blend-mode:multiply">/g) ?? []).length === 3 && !!accentInk && accentInk.toLowerCase() !== '#3a3c41',
    `${(planSvg.match(/<g opacity="0\.26"/g) ?? []).length} layers in ${accentInk}`);
  check('shadow: the plan says its hours', /Shadows at 9 am, 12 pm and 3 pm/i.test(shade.figureHtml));
  {
    process.env.FEASIBILITY_SHADOW_LOOK = JSON.stringify({ hours: 'hourly' });
    const hourlyPlan = deck(bundle).slides.reduce(twoPlans, null)!.figureHtml;
    delete process.env.FEASIBILITY_SHADOW_LOOK;
    check('shadow, asked for: each hour from 9 to 3 is still to be had', (hourlyPlan.match(/<g opacity="0\.15" style="mix-blend-mode:multiply">/g) ?? []).length === 7 && /Shadows each hour, 9 am to 3 pm/i.test(hourlyPlan));
  }
  check('shadow: the envelope\'s own at 9 am, 12 pm and 3 pm outlined, in its colour', (planSvg.match(new RegExp(`fill="none" stroke="${accentInk}" stroke-width="0\\.25" stroke-dasharray="1\\.2,0\\.8"`, 'g')) ?? []).length === 3, String((planSvg.match(/stroke-dasharray="1\.2,0\.8"/g) ?? []).length));
  check('shadow: no hatch on it by default', !/data-added/.test(planSvg));
  // Z. 2026-11: "don't do white outlines on texts". No word of a plan has a halo.
  const overviewPlan = page('01_feasibility').figureHtml.slice(page('01_feasibility').figureHtml.indexOf('<clipPath id="plan-'));
  check('no word on a plan has a white outline round it', !/paint-order="stroke"/.test(planSvg) && !/paint-order="stroke"/.test(overviewPlan));
  // Z. 2026-11: "the yellows should be the same everywhere". The plan's plate is solid, in the colour its key has and
  // the white model's roof (it stood at 55%, paler on the plan than on the isometric beside it). Since 2026-12 the
  // massing of a path's own page is in colour; the plans keep what is built white in its black line.
  const plateFill = /<path data-plate="1" d="[^"]+" fill="(#[0-9a-fA-F]{6})" fill-rule="evenodd" stroke="#000000"/.exec(planSvg)?.[1];
  check('shadow: the built plate solid, in the colour of its key and of the white model\'s massing', !!plateFill && !/data-plate="1"[^>]*fill-opacity/.test(planSvg)
    && whiteModel(() => deck(bundle)).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml.includes(`fill="${plateFill}"`) && (shade.legend ?? []).some((e) => e.swatch.includes(`fill="${plateFill}"`)), String(plateFill));
  // Z. 2026-11: "our site, very thick black": it was one solid black line, 1.4 mm. Then: "the black site border line is
  // too thick. I think the border of the site is drawn differently, usually with a red centre-dot line, please check
  // it." A chain line, dash and dot, in the site's own red, as the site analysis sheet draws its boundary: on every
  // plan, on the ground of every massing and in the keys.
  {
    const siteStroke = /<path data-site="1" d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.7" stroke-dasharray="4\.6 1\.3 0\.9 1\.3" stroke-linejoin="round"\/>/.exec(planSvg)?.[1] ?? '';
    const reddish = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return r - Math.max(g, bl) > 40; };
    const onGround = /<path data-site d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)" stroke-dasharray="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)" stroke-linejoin="round"\/>/.exec(page('03_within_controls').figureHtml);
    check('the site a red chain line on the plan, dash and dot, 0.7 mm: not black, not very thick', reddish(siteStroke) && /data-site="1"/.test(planPg.figureHtml) && planPg.figureHtml.includes(`stroke="${siteStroke}" stroke-width="0.7" stroke-dasharray="4.6 1.3 0.9 1.3"`)
      && !/data-site="1"[^>]*stroke="#000000"/.test(planPg.figureHtml + planSvg), siteStroke);
    check('the site the same chain line on the massing\'s ground, its dash longer than its dot, and in the keys', !!onGround && onGround[1] === siteStroke && Number(onGround[3]) > 3 * Number(onGround[5]) && Number(onGround[3]) > 4 * Number(onGround[2])
      && [shade, planPg].every((pg) => (pg.legend ?? []).some((e) => e.label === 'The site' && e.swatch.includes(`stroke="${siteStroke}"`) && /stroke-dasharray=/.test(e.swatch))), JSON.stringify(onGround?.slice(1)));
  }
  // Z. 2026-11, on the solar access views framed close on the building: "the site line and volume lines seem to be too
  // thick". There the site's line and the outline round what is built are set on paper, in millimetres, whatever the
  // view's scale: finer than a line of a metre drawn that close.
  {
    const siteW = Number(/<path data-site d="[^"]+" fill="none" stroke="#[0-9a-f]{6}" stroke-width="([\d.]+)" stroke-dasharray="[\d. ]+" stroke-linejoin="round"\/>/.exec(solar.figureHtml)?.[1] ?? 0);
    check('solar access: the site\'s line set on paper, finer than a metre drawn close; nothing left unresolved', siteW > 0 && siteW < 1 && !solar.figureHtml.includes('@@pw'), String(siteW));
    check('solar access: no height plane and no envelope line drawn over the volumes', !/HEIGHT OF BUILDING PLANE/.test(solar.figureHtml) && !/stroke-dasharray="2\.4,1\.2"/.test(solar.figureHtml) && !/stroke-dasharray="1\.6,1"/.test(solar.figureHtml));
  }
  check('shadow: the key names the neighbours\' shadows hour by hour, the envelope\'s own in its colour with its three outlined, the separations, and the neighbours by their street numbers',
    (shade.legend ?? []).some((e) => /The neighbours' shadows on 21 June, at 9 am, 12 pm and 3 pm, laid over each other/.test(e.label) && e.swatch.includes('#3a3c41'))
    && (shade.legend ?? []).some((e) => /own shadow, the same hours, in its own colour; at 9 am, 12 pm and 3 pm outlined/.test(e.label) && e.swatch.includes(String(accentInk)))
    && (planPg.legend ?? []).some((e) => /Building separation: the distance over its line, what is asked/.test(e.label)) && (planPg.legend ?? []).some((e) => /each lot with its street number/.test(e.label))
    && !(shade.legend ?? []).some((e) => /Building separation|street number/.test(e.label)) && ![...(shade.legend ?? []), ...(planPg.legend ?? [])].some((e) => /zone/.test(e.label)));
  check('compliance: a lone option gets its pages', deck(sliver).slides.some((sl) => sl.id === '03_within_controls_plan_and_separation') && deck(sliver).slides.some((sl) => sl.id === '04_within_controls_shadow') && deck(sliver).slides.some((sl) => sl.id === '05_within_controls_solar_access'), deck(sliver).slides.map((sl) => sl.id).join(','));
  check('sun: what stands is given no sun', scenarioRows(bundle, s)[0].sun === undefined);
  const orange: FeasibilityBundle = { ...bundle, controls: { ...bundle.controls, lgaName: 'ORANGE' } };
  {
    // (a scheme of two buildings alike, as the reshaped path gives it: one row of the table for the two, the number of
    // each in it and on its own building; the headline and the table say the floor is one building's; neither is lifted)
    const twoUp = deck(orange).slides.find((sl) => /reshaped_floors$/.test(sl.id));
    const twoRows = floorTable(twoUp?.figureHtml ?? '');
    check('floors: a scheme of two buildings alike has one table row with the number of each, each number on its own building, and says the floor is each building\'s', !!twoUp && /<td>[^<]*, two buildings alike<\/td>/.test(twoUp.figureHtml + twoUp.textHtml)
      && twoRows.length === 1 && tierNos(twoRows[0][0]).join(' ') === '1 2' && badgesOf(twoUp.figureHtml).map((bd) => bd.n).sort().join(' ') === '1 2' && (twoUp.figureHtml.match(/<g data-exploded-tier="1">/g) ?? []).length === 2 && !/data-exploded-lift="1"/.test(twoUp.figureHtml)
      && /<td>[^<]*\d+ each<\/td>/.test(twoUp.figureHtml + twoUp.textHtml) && /, in each of two buildings alike, is /.test(twoUp.narrative ?? ''), twoUp ? `${twoUp.narrative} ${[...(twoUp.figureHtml + twoUp.textHtml).matchAll(/<td>[^<]*(?:alike|each)[^<]*<\/td>/g)].map((m) => m[0]).join(' ')}` : 'no reshaped floors page');
  }
  check('sun: three hours asked outside Sydney, Newcastle and Wollongong', /receive 3 hours direct/.test(JSON.stringify(feasibilityRows(orange))) && /<td>Solar access, 3\sh<\/td>/.test(deck(orange).slides.find((sl) => isTestPage(sl.id, 'solar'))!.figureHtml));
  const unbroken: FeasibilityBundle = { ...bundle, assumptions: { sun: { continuous: true } } };
  check('sun: feasibility_assumptions.json can ask the hours unbroken, and the pages say so', /unbroken/.test(JSON.stringify(feasibilityRows(unbroken))) && /in one unbroken run/.test(deck(unbroken).slides.find((sl) => isTestPage(sl.id, 'solar'))!.sources ?? ''));
  // a two-storey building 2 m off the site's east boundary: 8 m from the scheme's first tier, short of the 12 m and the 9 m
  const m = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180));
  const east = [[151.20043 + 2 * m, -33.8999], [151.20043 + 12 * m, -33.8999], [151.20043 + 12 * m, -33.89965], [151.20043 + 2 * m, -33.89965], [151.20043 + 2 * m, -33.8999]];
  const close: FeasibilityBundle = { ...bundle, context: [{ rings: [east], heightM: 6.2, known: true }] };
  // Heron's line plans, after an architect's site plan: a neighbour white in a heavy black outline, a tree a circle
  // with its centre marked, what is built in the heaviest outline; the massing a line model, its faces unshaded
  {
    // (a neighbour's lot beside the site, so there is a garden to stipple)
    const lotE = [[151.20043 + 1 * m, -33.9], [151.20043 + 30 * m, -33.9], [151.20043 + 30 * m, -33.89955], [151.20043 + 1 * m, -33.89955], [151.20043 + 1 * m, -33.9]];
    const treed = { ...close, lots: [[lotE]], trees: [{ lon: 151.20043 + 20 * m, lat: -33.89975, canopyM: 6, source: 'aerial' }] } as FeasibilityBundle;
    // (a path's plan is its shadow's page; its massing its own spread's)
    const heronDeck = renderFeasibilityDeck(treed, meta, { theme: 'heron' });
    const hp = heronDeck.slides.find((sl) => sl.id === '04_within_controls_plan_and_separation')!.figureHtml + heronDeck.slides.find((sl) => sl.id === '05_within_controls_shadow')!.figureHtml + heronDeck.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
    check('heron: the plan a line plan, its buildings white in a heavy black outline, what is built in the heaviest', /fill="#ffffff" stroke="#111111" stroke-width="0\.45"/.test(hp) && /stroke="#000000" stroke-width="0\.6"/.test(hp), hp.slice(hp.indexOf('#111111') - 80, hp.indexOf('#111111') + 60));
    // Z. 2026-11: "the Kingfisher isometry has different trees and people normally". A path's own spread keeps the
    // style's trees (Kingfisher's canopies, stamped; Canary's green crowns), where the white model drew every tree a
    // white disc in a grey line; the solar access views stay white, their colour the facades' sun.
    {
      const whiteDisc = /<circle cx="[-\d.]+" cy="[-\d.]+" r="[\d.]+" fill="#ffffff" stroke="#8f8f8f" stroke-width="0\.1"\/>/;
      const kT = kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })), cT = renderFeasibilityDeck(treed, meta, { theme: 'canary' });
      const kIso = kT.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml, cIso = cT.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: Kingfisher\'s spread draws its own canopies, not white discs', !whiteDisc.test(kIso) && /<use href="#axo-[^"]+" transform="translate\(/.test(kIso));
      check('entourage: Canary\'s spread draws its green crowns', !whiteDisc.test(cIso) && /<circle cx="[-\d.]+" cy="[-\d.]+" r="[\d.]+" fill="#[0-9a-f]{6}"\/>/.test(cIso));
      check('entourage: the solar access views stay a white model', whiteDisc.test(kT.slides.find((sl) => isTestPage(sl.id, 'solar'))!.figureHtml));
      // (the white model of a path's spread, FEASIBILITY_ISO_MODEL=white, keeps the style's trees too; its white discs asked for)
      const kModel = kfColour(() => whiteModel(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: the white model of a spread keeps the style\'s canopies', !whiteDisc.test(kModel) && /<use href="#axo-[^"]+" transform="translate\(/.test(kModel));
      const kWhite = kfColour(() => whiteModel(() => withEnv('FEASIBILITY_ISO_ENTOURAGE', 'white', () => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })))).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: the white trees are still to be had', whiteDisc.test(kWhite));
    }
    check('heron: the massing a line model, the built in the heaviest outline, the gardens stippled in line', /fill="none" stroke="#000000" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(hp) && !hp.includes('@@pw') && /data-ground="yard"/.test(hp) && !/fill="url\(#axo-(lawn|yard|road|shade)-/.test(hp));
    const kDeck = renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' });
    const kp = kDeck.slides.find((sl) => sl.id === '05_within_controls_shadow')!.figureHtml;
    check('heron: the line plan is Heron\'s alone', !/stroke="#111111" stroke-width="0\.45"/.test(kp) && !/stroke="#000000" stroke-width="0\.6"/.test(kp));
    // Z. 2026-11: "don't do yellow buildings anywhere"; "colour should have only what we really care about in a
    // drawing, the rest can be black and white … or have colourful outlines, but not fills". What is built is white in
    // a black line in every style on the plans and the solar access views; it was Canary's yellow, Flamingo's salmon,
    // Kingfisher's pale blue. (A path's massing took those colours again in 2026-12: the colour model, below.)
    // (a path's plan is its shadow's page: the scheme's plate is read there, its walls on its own spread)
    const cDeck = renderFeasibilityDeck(treed, meta, { theme: 'canary' });
    const cp = cDeck.slides.find((sl) => sl.id === '05_within_controls_shadow')!.figureHtml;
    const plate = (html: string) => /<path data-plate="1" d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#000000" stroke-width="0\.5"/.exec(html)?.[1];
    const fDeck = renderFeasibilityDeck(treed, meta, { theme: 'flamingo' });
    const fp = fDeck.slides.find((sl) => sl.id === '05_within_controls_shadow')!.figureHtml;
    // (Canary's shadow plan fills it in the scheme's colour over a grey town: Z. 2026-11, "make the neighbour building
    // and their shadow grey, our building with colour")
    const red = (h?: string) => { if (!h) return false; const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r - Math.max(g, bl) > 60; };
    check('the scheme white in a black line on the plan; on Canary\'s shadow plan in its own colour', [kp, fp].every((h) => plate(h) === '#ffffff') && red(plate(cp)), `${plate(cp)} ${plate(kp)} ${plate(fp)}`);
    const keyFillsOf = (d: ReturnType<typeof renderFeasibilityDeck>, shadowPages: boolean) => d.slides.filter((sl) => (isTestPage(sl.id, 'shadow') || isTestPage(sl.id, 'plan')) === shadowPages).flatMap((sl) => (sl.legend ?? []).filter((e) => /Indicative massing|What stands on the site/.test(e.label)).map((e) => /fill="(#[0-9a-fA-F]{6})"/.exec(e.swatch)?.[1]));
    // (the white model of each style's deck: every key of it white, its massing white in a black line)
    const [cWhite, kWhite, fWhite] = kfColour(() => whiteModel(() => ['canary', 'kingfisher', 'flamingo'].map((theme) => renderFeasibilityDeck(treed, meta, { theme }))));
    const whiteKeys = [...keyFillsOf(kDeck, true), ...keyFillsOf(kWhite, false), ...keyFillsOf(fDeck, true), ...keyFillsOf(fWhite, false), ...keyFillsOf(cWhite, false)];
    check('the plans\' keys draw what is built white, and every key of the white model; Canary\'s shadow page in the scheme\'s colour, as its plan', whiteKeys.length > 0 && whiteKeys.every((f) => f === '#ffffff') && keyFillsOf(cDeck, true).length > 0 && keyFillsOf(cDeck, true).every(red),
      `${whiteKeys.join(' ')} | ${keyFillsOf(cDeck, true).join(' ')}`);
    const spreadOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.find((sl) => sl.id === '03_within_controls')!;
    const whiteRoof = /<path d="[^"]+" fill="#ffffff" fill-rule="evenodd" stroke="#000000" stroke-width="0\.3"/;
    check('the white model, still to be had: in every style the massing white in a black line, its roof white', [cWhite, kWhite, fWhite].every((d) => whiteRoof.test(spreadOf(d).figureHtml)));
    // Z. 2026-12: "the roof should not be white", "for flamengo kingfisher and canary", with Flamingo's massing of
    // 2026-11 in colour: "in report the images should look like this". A path's massing is a colour model in those
    // three: what is built in its use's colour, roof and walls, in a fine dark line with a little firmer one round it
    // (the heavy black outline was the white model's, to tell white from white); its key in the same colour. The
    // solar access views stay white and grey, their colour the facades' sun; Heron keeps its line model.
    {
      const roofOf = (h: string) => /<path d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#1c1c1c" stroke-width="0\.2"/.exec(h)?.[1];
      // (a key chip holds the roof's colour: Flamingo's is a little block in its two colours under that roof, the others' a plain swatch of it)
      const keyOf = (d: ReturnType<typeof renderFeasibilityDeck>) => ((spreadOf(d).legend ?? []).find((e) => /^Indicative massing/.test(e.label))?.swatch ?? '').toLowerCase();
      const three = [fDeck, kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })), cDeck], roofs = three.map((d) => roofOf(spreadOf(d).figureHtml));
      check('colour model: in Flamingo, Kingfisher and Canary the roof of what is built is not white', roofs.every((f) => !!f && f !== '#ffffff') && three.every((d) => !whiteRoof.test(spreadOf(d).figureHtml)), roofs.join(' '));
      check('colour model: each style its own colour, and its key the same', new Set(roofs).size === 3 && three.every((d, i) => keyOf(d).includes(`fill="${roofs[i]}"`)), `${roofs.join(' ')} | ${three.map(keyOf).join(' ')}`);
      check('colour model: Canary\'s scheme the lemon of its zoning palette', roofs[2] === zoneFill('SP2').toLowerCase(), String(roofs[2]));
      check('colour model: a fine dark line round what is built, no heavy black outline', three.every((d) => /fill="none" stroke="#2e2e2e" stroke-width="0\.24" stroke-linejoin="round"\/>/.test(spreadOf(d).figureHtml)
        && !/fill="none" stroke="#000000" stroke-width="0\.5" stroke-linejoin="round"\/>/.test(spreadOf(d).figureHtml)));
      // (the ground is the massing's first plain four-cornered fill: the style's own, where the white model's is a white sheet)
      const groundOf = (h: string) => /<path d="M[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+Z" fill="(#[0-9a-fA-F]{6})"\/>/.exec(h)?.[1]?.toLowerCase();
      check('colour model: the ground the style\'s own, where the white model\'s is a white sheet', three.every((d) => !!groundOf(spreadOf(d).figureHtml) && groundOf(spreadOf(d).figureHtml) !== '#ffffff')
        && [cWhite, kWhite, fWhite].every((d) => groundOf(spreadOf(d).figureHtml) === '#ffffff'), three.map((d) => groundOf(spreadOf(d).figureHtml)).join(' '));
      const solarKeys = three.flatMap((d) => d.slides.filter((sl) => isTestPage(sl.id, 'solar')).flatMap((sl) => (sl.legend ?? []).filter((e) => /Indicative massing|What stands on the site/.test(e.label)).map((e) => /fill="(#[0-9a-fA-F]{6})"/.exec(e.swatch)?.[1])));
      check('colour model: the solar access views keep what is built white, in their drawing and their key', solarKeys.length > 0 && solarKeys.every((f) => f === '#ffffff')
        && three.every((d) => !roofOf(d.slides.find((sl) => isTestPage(sl.id, 'solar'))!.figureHtml)), solarKeys.join(' '));
      // (what stands on the site today, on its own page: in its colour too, its key the same; white in the white model)
      const standsOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.find((sl) => sl.id === '02_stands_today')!;
      const stands = ['flamingo', 'kingfisher', 'canary'].map((theme) => standsOf(kfColour(() => renderFeasibilityDeck(tall, meta, { theme }))));
      const standKey = (sl: DeckSlide) => ((sl.legend ?? []).find((e) => /^What stands on the site/.test(e.label))?.swatch ?? '').toLowerCase();
      check('colour model: what stands on the site today in its colour, roof and key, not white', stands.every((sl) => { const f = roofOf(sl.figureHtml); return !!f && f !== '#ffffff' && standKey(sl).includes(`fill="${f}"`); })
        && whiteRoof.test(standsOf(whiteModel(() => renderFeasibilityDeck(tall, meta, { theme: 'flamingo' }))).figureHtml), stands.map((sl) => `${roofOf(sl.figureHtml)}/${/fill="(#[0-9a-f]{6})"/.exec(standKey(sl))?.[1]}`).join(' '));
      check('colour model: Heron keeps its line model, nothing of a colour on its massing', !roofOf(spreadOf(heronDeck).figureHtml) && /fill="none" stroke="#000000" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(spreadOf(heronDeck).figureHtml));
    }
    // Z. 2026-12, with a drawing of a floor plate lifted off its building in coloured line: "kingfisher will be
    // dramaticaly changed … very line like, colourfull lines there"; then "make also car and road, all different
    // colours". Kingfisher's 3D views are a line model in colour: what is built white in a light blue line, its storeys
    // a paler blue; the neighbours grey walls under white roofs, dotted; the trees green rings on stems; the streets'
    // kerbs orange; each vehicle in a line of its own colour; the site in a deep blue; no shade and no cast shadow.
    {
      const kIso = spreadOf(kDeck).figureHtml, kLeg = spreadOf(kDeck).legend ?? [];
      const roofOf = (h: string) => /<path d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#1c1c1c" stroke-width="0\.2"/.exec(h)?.[1];
      check('kingfisher line: what is built white in its light blue line, its storeys ruled a paler blue, a firmer blue round it',
        /<path d="[^"]+" fill="#ffffff" fill-rule="evenodd" stroke="#86a2d6" stroke-width="[\d.]+"/.test(kIso) && /stroke="#c4d4f1" stroke-width="[\d.]+"\/>/.test(kIso) && /fill="none" stroke="#6f8fd0" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(kIso) && !kIso.includes('@@pw'));
      check('kingfisher line: no shade cast on the ground, no colour model', !/<g opacity="0\.1" fill="/.test(kIso) && !/data-cast-shadows/.test(kIso) && !roofOf(kIso));
      check('kingfisher line: a neighbour grey walls under a white roof, its edges dotted', /fill="#e7e7e7" stroke="#bdbfc1" stroke-width="[\d.]+" stroke-linejoin="round" stroke-dasharray="[\d.]+ [\d.]+"\/>/.test(kIso)
        && /fill="#ffffff" fill-rule="evenodd" stroke="#bdbfc1"/.test(kIso));
      check('kingfisher line: each tree a green ring on a stem, white inside', /<line data-tree [^>]+stroke="#14a05c"/.test(kIso) && /<circle [^>]+fill="#ffffff" stroke="#14a05c"/.test(kIso));
      check('kingfisher line: the site\'s chain line in the deep blue, on its key too', /data-site d="[^"]+" fill="none" stroke="#1b38b7"/.test(kIso) && (kLeg.find((e) => e.label === 'The site')?.swatch ?? '').includes('#1b38b7'));
      check('kingfisher line: its key draws what is built white in the blue line, the neighbours grey and dotted, the trees as rings',
        /fill="#ffffff" stroke="#86a2d6"/.test(kLeg.find((e) => /^Indicative massing/.test(e.label))?.swatch ?? '') && /fill="#e7e7e7" stroke="#bdbfc1"/.test(kLeg.find((e) => /^Neighbours grey/.test(e.label))?.swatch ?? '')
        && /stroke="#14a05c"/.test(kLeg.find((e) => /^Trees/.test(e.label))?.swatch ?? ''), kLeg.map((e) => e.label).join(' | '));
      check('kingfisher line: KINGFISHER_3D=colour keeps its colour model', !!roofOf(spreadOf(kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))).figureHtml));
    }
    const walls = [heronDeck, kDeck, cDeck].map((d) => d.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml);
    check('no style patterns its walls with squares', ![hp, kp, cp, ...walls].some((h) => h.includes('axo-win') || /<pattern id="axo-/.test(h)));
  }
  const r3f = feasibilityRows(close).find((r) => r.label === '3F. VISUAL PRIVACY');
  const closePlan = deck(close).slides.reduce(twoPlans, null)!.figureHtml, closeSolar = deck(close).slides.find((sl) => isTestPage(sl.id, 'solar'))!.figureHtml;
  check('shadow: a neighbour white in a black line, no zone\'s colour on it, with its shadow', /fill="#ffffff" stroke="#1c1c1c" stroke-width="0\.3" stroke-linejoin="round"\/>/.test(closePlan)
    && (closePlan.match(/<g opacity="0\.17" style="mix-blend-mode:multiply"><path d="[^"]+" fill="#3a3c41" fill-rule="nonzero"\/>/g) ?? []).length === 3, String((closePlan.match(/fill="#3a3c41" fill-rule="nonzero"/g) ?? []).length));
  // Z. 2026-11, after the neighbours went black and white: "use colours for zoning for plan and isometry, but only on
  // outlines; don't make very colourful fills or shades". A neighbour is white in a line of its zone's colour, on the
  // plan and in the white model, the zones keyed by their lines; Heron, black and white and one colour, has none.
  // (Z. 2026-12: a path's massing is in colour again, each neighbour filled in its zone's colour and keyed by it.)
  {
    const lotOf = (x0: number, x1: number) => [[151.20043 + x0 * m, -33.9], [151.20043 + x1 * m, -33.9], [151.20043 + x1 * m, -33.89955], [151.20043 + x0 * m, -33.89955], [151.20043 + x0 * m, -33.9]];
    const zoned = { ...bundle, context: [{ rings: [east], heightM: 6.2, known: true, controls: { zone: 'R4' } }], parcels: [{ rings: [lotOf(1, 30)], numbers: ['2'], zone: 'R4' }] } as unknown as FeasibilityBundle;
    // (Flamingo, the default style, colours its town in its own mixed colours since 2026-12; FLAMINGO_TOWN=zones keeps
    // each neighbour in its zone's colour, the model these checks were written for. The mixed town's own are below.)
    const zd = deck(zoned), zPlan = zd.slides.reduce(twoPlans, null)!, zIso = withEnv('FLAMINGO_TOWN', 'zones', () => deck(zoned)).slides.find((sl) => sl.id === '03_within_controls')!, zSolar = zd.slides.find((sl) => isTestPage(sl.id, 'solar'))!;
    const zMixed = zd.slides.find((sl) => sl.id === '03_within_controls')!;
    const zWhite = whiteModel(() => deck(zoned)).slides.find((sl) => sl.id === '03_within_controls')!;
    const line = /<path data-zone-line="1" d="[^"]+" fill="#ffffff" stroke="(#[0-9a-f]{6})" stroke-width="0\.5" stroke-linejoin="round"\/>/.exec(zPlan.figureHtml)?.[1];
    check('zones: on the plan a neighbour white, in a line of its zone\'s colour', !!line && line !== '#1c1c1c' && line !== '#ffffff' && !/fill="#ffffff" stroke="#1c1c1c" stroke-width="0\.3"/.test(zPlan.figureHtml), String(line));
    check('zones: in the white model the same line round the same neighbour, its walls white and grey', new RegExp(`fill="#[0-9a-f]{6}" stroke="${line}" stroke-width="0\\.3"`).test(zWhite.figureHtml)
      && !new RegExp(`fill="${line}"`).test(zWhite.figureHtml), String(line));
    check('zones: keyed by their lines on the plan and the white model', [zPlan, zWhite].every((sl) => (sl.legend ?? []).some((e) => /^R4\b/.test(e.label) && e.swatch.includes(`stroke="${line}"`) && /fill="none"/.test(e.swatch))
      && (sl.legend ?? []).some((e) => /outlined in its zone's colour/.test(e.label))));
    // (the colour model: the neighbour's roof and walls in its zone's colour, no line of another colour round it, the
    // zone keyed by its lot's tint with a chip of the building's colour on it, not by a line)
    const nbRoofs = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#[0-9a-f]{6}" stroke-width="0\.(?:12|09)" stroke-linejoin="round"\/>/g)].map((r) => r[1]);
    const nbRoof = nbRoofs(zIso.figureHtml)[0];
    check('zones: in the colour model the neighbour filled in its zone\'s colour, not white, and no zone\'s line round it', !!nbRoof && nbRoof !== '#ffffff' && !new RegExp(`stroke="${line}" stroke-width="0\\.3"`).test(zIso.figureHtml), String(nbRoof));
    check('zones: the colour model keys each zone by its colour', (zIso.legend ?? []).some((e) => /each in its zone's colour/.test(e.label)) && (zIso.legend ?? []).some((e) => /^R4\b/.test(e.label) && /<path d="M1\.6,1\.1H3\.4V2\.5H1\.6Z" fill="#[0-9a-f]{6}"\/>/.test(e.swatch) && !/fill="none" stroke="#[0-9a-f]{6}" stroke-width="0\.45"/.test(e.swatch))
      && !(zIso.legend ?? []).some((e) => /Neighbours in white/.test(e.label)), (zIso.legend ?? []).map((e) => e.label).join(' | '));
    // Z. 2026-12, of Flamingo's massing in one colour after another, with a picture of a town drawn in many: "is it
    // possible to keep flamengo more colourfull? maybe use 2 colour shading or something". A street of one zone was a
    // town of one colour; Flamingo's feasibility colours each neighbour in one of its own six, the same one for the same
    // building on every page, the wall turned from the light in a deeper second colour; its key says the colours
    // tell nothing of the neighbour, and no zone is keyed by a colour no building wears.
    check('mixed town: in Flamingo each neighbour in one of the drawing\'s colours, its roof a paler cut of it, not white', nbRoofs(zMixed.figureHtml).length > 0
      && nbRoofs(zMixed.figureHtml).every((f) => DUO_TOWN.map((c) => duoRoof(c).toLowerCase()).includes(f)), nbRoofs(zMixed.figureHtml).join(' '));
    check('mixed town: the same neighbour the same colour on another page', (() => { const a = nbRoofs(zMixed.figureHtml)[0], b = nbRoofs(zd.slides.find((sl) => sl.id !== zMixed.id && nbRoofs(sl.figureHtml).length > 0 && !isTestPage(sl.id, 'solar'))?.figureHtml ?? '')[0]; return !!a && a === b; })());
    check('mixed town: its key says the colours tell nothing of it; no zone keyed by a colour', (zMixed.legend ?? []).some((e) => /^Neighbours at their heights .*each in one of the drawing's colours, which tells nothing of it.*dashed: not recorded$/.test(e.label))
      && !(zMixed.legend ?? []).some((e) => /^R4\b|each in its zone's colour/.test(e.label)), (zMixed.legend ?? []).map((e) => e.label).join(' | '));
    check('mixed town: FLAMINGO_TOWN=zones and Canary keep their zone\'s colours', !DUO_TOWN.map((c) => duoRoof(c).toLowerCase()).includes(nbRoof ?? '')
      && (renderFeasibilityDeck(zoned, meta, { theme: 'canary' }).slides.find((sl) => sl.id === '03_within_controls')!.legend ?? []).some((e) => /^R4\b/.test(e.label)));
    // Z. 2026-11: "in solar analysis, make all surrounding buildings grey". No zone's line and no colour on a
    // neighbour there: a light grey volume, keyed so.
    check('solar access: every building round the scheme grey, no zone\'s line on it, none in its key', !new RegExp(`stroke="${line}"`).test(zSolar.figureHtml) && /fill="#e[0-9a-f]e[0-9a-f]e[0-9a-f]" fill-rule="evenodd" stroke="#8f8f8f"/.test(zSolar.figureHtml)
      && (zSolar.legend ?? []).some((e) => /^Neighbours in grey at their heights/.test(e.label) && e.swatch.includes('#e2e2e2')) && !(zSolar.legend ?? []).some((e) => /^R4\b|zone's colour/.test(e.label)));
    check('zones: no fill of a zone\'s colour anywhere on the plan', !/data-zone-area/.test(zPlan.figureHtml));
    process.env.FEASIBILITY_ZONE_EDGES = '0';
    const plain = deck(zoned).slides.reduce(twoPlans, null)!;
    delete process.env.FEASIBILITY_ZONE_EDGES;
    check('zones: the plain outlines are still to be had', !/data-zone-line/.test(plain.figureHtml) && /fill="#ffffff" stroke="#1c1c1c" stroke-width="0\.3"/.test(plain.figureHtml) && !(plain.legend ?? []).some((e) => /zone/.test(e.label)));
    const hz = renderFeasibilityDeck(zoned, meta, { theme: 'heron' }).slides.reduce(twoPlans, null)!;
    check('zones: Heron has no zone\'s line', !/data-zone-line/.test(hz.figureHtml) && !(hz.legend ?? []).some((e) => /zone's colour/.test(e.label)));
  }
  const withLook = <T,>(look: object, f: () => T): T => { process.env.FEASIBILITY_SHADOW_LOOK = JSON.stringify(look); try { return f(); } finally { delete process.env.FEASIBILITY_SHADOW_LOOK; } };
  // Z. 2026-11, with a contour plot in reds, oranges and pinks and a shadow-range diagram: "can you try to make the
  // shadow on the shadow plan look like this in Canary style?" In Canary the envelope's shadow is contours: each band
  // the ground in it so many of the seven hours, a gradient across it from pink (the morning side) to orange (the
  // afternoon side), palest at one hour, deepest at seven; the hours named at its far end and not outlined.
  {
    // Z. 2026-11: "the colours for Canary are still off, please use the same colours you use for the isometry in the
    // report", and the shadows at 9, 12 and 15 alone. Canary's default is now the three hours, each in a colour of
    // its own, the report's yellow to its red, outlined and named; the contours are still to be had, asked for.
    const cNow = withLook({ town: 'plain' }, () => renderFeasibilityDeck(close, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    const sweepFills = [...cNow.figureHtml.matchAll(/<g data-sweep="1" opacity="0\.42" style="mix-blend-mode:multiply"><path d="[^"]+" fill="(#[0-9a-f]{6})"/g)].map((x) => x[1]);
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    check('canary shadow: the envelope\'s shadow at 9 am, 12 pm and 3 pm, yellow to red, outlined and named', sweepFills.length === 3 && rgb(sweepFills[0])[1] > rgb(sweepFills[1])[1] && rgb(sweepFills[1])[1] > rgb(sweepFills[2])[1]
      && sweepFills.every((f) => rgb(f)[0] > 200 && rgb(f)[2] < 90) && ['9 AM', '12 PM', '3 PM'].every((w) => cNow.figureHtml.includes(`>${w}<`)) && !/>10 AM</.test(cNow.figureHtml) && !/data-band=/.test(cNow.figureHtml)
      && (cNow.legend ?? []).some((e) => /shadow at 9 am, 12 pm and 3 pm on 21 June, each in its own colour \(yellow at 9 am, orange at 12 pm, red at 3 pm\)/.test(e.label)), sweepFills.join(' '));
    const CONTOURS = { town: 'plain', ownStyle: 'contours', ramp: 'pink-orange', hours: 'hourly' };
    const cShade = withLook(CONTOURS, () => renderFeasibilityDeck(close, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    const bandIds = [...cShade.figureHtml.matchAll(/<path data-band="(\d)" d="[^"]+" fill="url\(#plan-band-[^"]+\)" fill-rule="evenodd"/g)].map((x) => Number(x[1]));
    const grads = [...cShade.figureHtml.matchAll(/<linearGradient id="plan-band-[^"]+" gradientUnits="userSpaceOnUse"[^>]*><stop offset="0" stop-color="(#[0-9a-f]{6})"\/><stop offset="1" stop-color="(#[0-9a-f]{6})"\/><\/linearGradient>/g)].map((x) => [x[1], x[2]]);
    const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).reduce((t, v) => t + v, 0);
    check('canary shadow: the envelope\'s shadow in four contour bands, palest out to deepest in', bandIds.length === 4 && bandIds.every((k, i) => k === i + 1) && grads.length === bandIds.length
      && grads.every(([from, to], i) => i === 0 || (lum(from) < lum(grads[i - 1][0]) && lum(to) < lum(grads[i - 1][1]))), JSON.stringify({ bandIds, grads }));
    check('canary shadow: each band pink on the morning side, orange on the afternoon side', grads.every(([from, to]) => parseInt(from.slice(5, 7), 16) >= parseInt(to.slice(5, 7), 16) - 4 && parseInt(to.slice(3, 5), 16) >= parseInt(from.slice(3, 5), 16)), JSON.stringify(grads));
    check('canary shadow: not laid in layers of one ink, and its hours named and not outlined', !/<g opacity="0\.15" style="mix-blend-mode:multiply"><path d="[^"]+" fill="[^"]+" fill-rule="evenodd"\/>/.test(cShade.figureHtml)
      && !/stroke-dasharray="1\.2,0\.8"/.test(cShade.figureHtml) && /font-weight="700" fill="#[0-9a-f]{6}">9 AM</.test(cShade.figureHtml));
    check('canary shadow: the key names the bands', (cShade.legend ?? []).some((e) => /in bands: the ground in it one or two hours \(palest\) to all seven \(deepest\); pink on the morning side, orange on the afternoon side/.test(e.label)));
    const swept = withLook({ town: 'plain', ownStyle: 'sweep', ramp: 'pink-lilac', hours: 'hourly' }, () => renderFeasibilityDeck(close, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    check('canary shadow, asked for: a sweep, each hour its own colour, outlined and named', (swept.figureHtml.match(/<g data-sweep="1"/g) ?? []).length === 7 && /data-sweep[\s\S]*>10 AM</.test(swept.figureHtml)
      && (swept.legend ?? []).some((e) => /each in its own colour \(pink at 9 am to lilac at 3 pm\)/.test(e.label)));
    check('the other styles keep the hours laid over each other', !/data-band=/.test(closePlan));
    // Z. 2026-11: "swap for Canary". The contours' colours exact swatches of Canary's palette: the pinks of its
    // residential zones and the oranges of its C zones.
    const palette = new Set(['R1', 'R2', 'R3', 'R4', 'R5', 'C1', 'C2', 'C3', 'C4', 'E2', 'E3'].map((z) => zoneFill(z).toLowerCase()));
    check('canary shadow: each band\'s colours a swatch of the palette', grads.flat().every((c) => palette.has(c.toLowerCase())), grads.flat().join(' '));
    // Z. 2026-11, on the massing's grey walls: "try to make a colourful volume shadow here, don't use grey". On a path's
    // own spread each neighbour's walls are shaded toward its zone's colour, what is built toward Canary's light blue;
    // the solar access views keep theirs neutral, their colour the facades' sun. (These are the white model's shades
    // and tones: since 2026-12 a spread is a colour model, and they are read of FEASIBILITY_ISO_MODEL=white.)
    {
      const zoned2 = { ...close, context: [{ rings: [east], heightM: 6.2, known: true, controls: { zone: 'R2' } }] } as unknown as FeasibilityBundle;
      const cz = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' }));
      const spread = cz.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml, sol = cz.slides.find((sl) => isTestPage(sl.id, 'solar'))!.figureHtml;
      const fills = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#[0-9a-f]{6}" stroke-width="0\.3"/g)].map((x) => x[1]);
      const hue = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r - Math.min(g, b); };
      check('iso shade: a neighbour\'s walls shaded toward its zone\'s colour, not grey', fills(spread).some((f) => hue(f) > 20), fills(spread).join(' '));
      check('iso shade: Canary, what is built shaded toward the site\'s colour, as the report\'s isometric draws what stands on the site', [...spread.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#000000" stroke-width="0\.3"/g)].some((x) => { const [r, g, bb] = [1, 3, 5].map((i) => parseInt(x[1].slice(i, i + 2), 16)); return r - Math.max(g, bb) > 60; }));
      check('iso shade: the solar access views keep the neighbours neutral', fills(sol).every((f) => hue(f) <= 4), fills(sol).join(' '));
      // Z. 2026-11: "this colouring, this shading style would be better for Kingfisher; Canary has different colours …
      // more colour, like this" (its solar view). Kingfisher takes the mapped colours as they are, a soft R2 pink, its
      // built walls a light blue; Canary the same hues at the saturation of its sun colours, its built walls sky blue.
      const kz = kfColour(() => whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'kingfisher' })));
      const lot2 = [[151.20043 + m, -33.9], [151.20043 + 30 * m, -33.9], [151.20043 + 30 * m, -33.89955], [151.20043 + m, -33.89955], [151.20043 + m, -33.9]];
      const lotted = { ...zoned2, parcels: [{ rings: [lot2], numbers: ['2'], zone: 'R2' }] } as unknown as FeasibilityBundle;
      const planOf = (theme: string) => renderFeasibilityDeck(lotted, meta, { theme }).slides.reduce(twoPlans, null)!.figureHtml;
      const kSpread = kz.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      const builtInks = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#000000" stroke-width="0\.3"/g)].map((x) => x[1]);
      check('zone tone: Kingfisher, a neighbour outlined and shaded in its zone\'s mapped colour', /stroke="#ffa6a3" stroke-width="0\.3"/.test(kSpread) && fills(kSpread).includes('#ffa6a3'), fills(kSpread).join(' '));
      check('zone tone: Kingfisher\'s plan in the same line', /data-zone-line="1" d="[^"]+" fill="#ffffff" stroke="#ffa6a3"/.test(planOf('kingfisher')));
      // Z. 2026-11: "the colours for Canary are still off, please use the same colours you use for the isometry in the
      // report". Canary's neighbours take the colour of their storeys, as the report's built form page: a two-storey
      // house its blue, on its outline and its shaded walls, on the plan too; the zones are no longer on them.
      const blue = (h: string) => { const [r, g, bb] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return bb - Math.max(r, g) > 40; };
      const nbLines = [...spread.matchAll(/stroke="(#[0-9a-f]{6})" stroke-width="0\.3"/g)].map((x) => x[1]).filter((c) => c !== '#000000');
      check('zone tone: Canary, a neighbour in the colour of its storeys (the report\'s blue for two), outline and walls, in its massing', nbLines.some(blue) && fills(spread).some(blue)
        && !fills(spread).includes('#ffa6a3') && !fills(spread).includes('#ff6d68'), nbLines.join(' '));
      // Z. 2026-11, on Canary's shadow plan: "keep the outlines of building black there". Its plan's buildings white in
      // a black line, no storeys' colour on them and none in its key.
      const cPlanPage = withLook({ town: 'plain' }, () => renderFeasibilityDeck(lotted, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
      check('zone tone: Canary\'s plan, asked plain, keeps every building\'s outline black, nothing of the storeys in its key', !/data-zone-line/.test(cPlanPage.figureHtml) && /fill="#ffffff" stroke="#1c1c1c" stroke-width="0\.3" stroke-linejoin="round"\/>/.test(cPlanPage.figureHtml)
        && !(cPlanPage.legend ?? []).some((e) => /storeys$|colour of its storeys|zone's colour/.test(e.label)) && (cPlanPage.legend ?? []).some((e) => /^Buildings round about, each lot with its street number/.test(e.label)));
      const cLegend = cz.slides.find((sl) => sl.id === '03_within_controls')!.legend ?? [];
      check('zone tone: Canary keys the storeys, not the zones, on its massing and its plan', cLegend.some((e) => /^1–2 storeys$/.test(e.label)) && cLegend.some((e) => /each outlined in the colour of its storeys/.test(e.label)) && !cLegend.some((e) => /^R2\b/.test(e.label))
, cLegend.map((e) => e.label).join(' | '));
      check('zone tone: Kingfisher\'s built walls shaded light blue', builtInks(kSpread).includes('#b4c6e7'), builtInks(kSpread).join(' '));
      process.env.FEASIBILITY_CANARY_ZONES = 'vivid';
      const cVivid = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' })).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('zone tone: Canary\'s vivid zones still to be had, its built walls sky blue', /stroke="#ff6d68" stroke-width="0\.3"/.test(cVivid) && fills(cVivid).includes('#ff6d68') && builtInks(cVivid).includes('#7fa8ff'), fills(cVivid).join(' '));
      // the trees, the people and the traffic of a path's spread as the style draws them (Z. 2026-11: "the Kingfisher
      // isometry has different trees and people normally"); the solar access views stay a white model
      process.env.FEASIBILITY_CANARY_ZONES = 'pastel';
      const cPastel = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' })).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      process.env.FEASIBILITY_CANARY_ZONES = 'grey';
      const cGrey = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' })).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      delete process.env.FEASIBILITY_CANARY_ZONES;
      check('zone tone: Canary\'s mapped colours and its grey walls still to be had', fills(cPastel).includes('#ffa6a3') && /stroke="#ffa6a3" stroke-width="0\.3"/.test(cGrey) && fills(cGrey).every((f) => hue(f) <= 4), `${fills(cPastel).join(' ')} | ${fills(cGrey).join(' ')}`);
      process.env.FEASIBILITY_ISO_SHADE = 'grey';
      const greyed = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' })).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      delete process.env.FEASIBILITY_ISO_SHADE;
      check('iso shade: the grey is still to be had', fills(greyed).every((f) => hue(f) <= 4));
    }
    // Z. 2026-11: "make the dims there black". The separations on the plan in black, dashed where only a blank face holds.
    check('canary shadow: the separations black, their distance with what is asked', / fill="#000000" data-dim="1">8\.0 m</.test(cShade.figureHtml) && / data-dim-asked="1">min 12 m</.test(cShade.figureHtml)
      && (cShade.legend ?? []).some((e) => /Building separation: the distance over its line, what is asked/.test(e.label) && !/#2f8f55|#c8372d|#c98a12/.test(e.swatch)));
    // Z. 2026-11: "try colourful shadow with neighbour buildings too". Asked for, the neighbours' shadows are contours
    // of their own (Canary's blues) under the envelope's, or every building's together as one set of contours.
    const gBlue = withLook({ ...CONTOURS, ground: 'contours', gRamp: 'blue' }, () => renderFeasibilityDeck(close, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    check('canary shadow, asked for: the neighbours\' shadows as contours of their own, under the envelope\'s', /data-ground-band="1"/.test(gBlue.figureHtml) && /data-band="1"/.test(gBlue.figureHtml)
      && gBlue.figureHtml.indexOf('data-ground-band') < gBlue.figureHtml.indexOf('data-band=') && !/fill-rule="nonzero"/.test(gBlue.figureHtml)
      && (gBlue.legend ?? []).some((e) => /The neighbours' shadows on 21 June, 9 am – 3 pm, in bands/.test(e.label)));
    const gAll = withLook({ ...CONTOURS, ground: 'all' }, () => renderFeasibilityDeck(close, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    check('canary shadow, asked for: every building\'s shadow as one set of contours, the envelope\'s reach outlined', /data-ground-band="1"/.test(gAll.figureHtml) && !/data-band="1"/.test(gAll.figureHtml)
      && /stroke-dasharray="1\.2,0\.8"/.test(gAll.figureHtml) && (gAll.legend ?? []).some((e) => /Every building's shadow on 21 June, 9 am – 3 pm, in bands/.test(e.label)));
    check('canary shadow: by default the neighbours\' shadows stay grey, hour by hour', !/data-ground-band/.test(cShade.figureHtml) && /fill-rule="nonzero"/.test(cShade.figureHtml));
  }
  check('shadow: the envelope\'s shadow over the neighbours\', in its own colour', new RegExp(`<g opacity="0\\.26" style="mix-blend-mode:multiply"><path d="[^"]+" fill="${accentInk}" fill-rule="evenodd"/>`).test(closePlan)
    && closePlan.indexOf('fill-rule="nonzero"') < closePlan.indexOf(`fill="${accentInk}" fill-rule="evenodd"`));
  // Z. 2026-11: "the building separation needs to be visible in the drawing, don't put it into text". Each separation a
  // dimension on the plan with what is asked of it; no table of them in the text column.
  {
    const two = deck(close).slides.reduce(twoPlans, null)!;
    check('split: a separation is dimensioned on the plan page and not on the shadow page; the shadows on the shadow page alone', / data-dim="1">8\.0 m</.test(two.plan.figureHtml) && !/data-dim=/.test(two.shadow!.figureHtml)
      && /mix-blend-mode:multiply/.test(two.shadow!.figureHtml) && !/mix-blend-mode:multiply/.test(two.plan.figureHtml) && /Plan/.test(two.plan.title ?? '') === false && / plan$/.test(two.plan.title ?? '') && / shadow$/.test(two.shadow!.title ?? ''));
  }
  check('separation: on the drawing, a dimension with what is asked of it; no table of it in the text', / data-dim="1">8\.0 m</.test(closePlan) && / data-dim-asked="1">min 12 m</.test(closePlan)
    && !/<td>building to the east<\/td>/.test(closePlan) && !/>Building separation<\/div>|<h\d[^>]*>Building separation</.test(closePlan.slice(0, closePlan.indexOf('<svg'))) && /<td>Building separation<\/td>/.test(closePlan),
    closePlan.match(/<text[^>]*data-dim="1">[^<]*</)?.[0]);
  // The plan's other marks are still to be had (FEASIBILITY_SHADOW_LOOK overrides the look, for iterations): the hatch on
  // what the envelope adds and the dimensions.
  const shadowOf = (bd: FeasibilityBundle) => deck(bd).slides.reduce(twoPlans, null)!;
  const fullPlan = withLook({ hatch: true, dims: true, shaded: true }, () => shadowOf(close).figureHtml);
  check('shadow, asked for: hatched where only the envelope shades the ground', /<g data-added="1">.*?<clipPath/.test(fullPlan));
  // Z. 2026-11: "also please make the other building and their shadow blue, as an option to check"; then "please fill
  // the inside of building with colour too, unrelated to zones", "remove the numbering from inside of the buildings",
  // "make our shadow one colour, same as the other shades, but shade of our building will have contour". Canary's
  // shadow plan: every other building filled in one blue with a blue line, their shadows in that blue, no street
  // number on a lot, and the scheme's own three shadows in the same blue, each with a solid line round it, named.
  {
    const lotB = [[151.20043 + m, -33.9], [151.20043 + 30 * m, -33.9], [151.20043 + 30 * m, -33.89955], [151.20043 + m, -33.89955], [151.20043 + m, -33.9]];
    const numbered = { ...close, context: [{ rings: [east], heightM: 6.2, known: true, controls: { zone: 'R2' } }], parcels: [{ rings: [lotB], numbers: ['2'], zone: 'R2' }] } as unknown as FeasibilityBundle;
    // Then: "make the neighbour building and their shadow grey, our building with colour". Canary's default: every
    // other building a solid grey, their shadows grey; the scheme filled in its colour, its own shadow the same grey
    // with a line of that colour round each hour.
    const greyTown = renderFeasibilityDeck(numbered, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!;
    const town = /<path data-town-line="1" d="[^"]+" fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/.exec(greyTown.figureHtml);
    const fill = town?.[1] ?? '', line = town?.[2] ?? '';
    const isGrey = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return Math.max(...c) - Math.min(...c) <= 12 && c[0] > 80 && c[0] < 240; };
    const lum = (h: string) => parseInt(h.slice(1, 3) || '0', 16);
    const isRed = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return r - Math.max(g, bl) > 40; };
    // (then: "the grey is too dark, it should look like the grey in isometric views": the light grey of the solar
    // access views' town, in their grey line)
    check('canary shadow: the other buildings a light grey in a grey line, as the massings\' town, whatever their zone', isGrey(line) && isGrey(fill) && lum(fill) >= 0xd8 && lum(line) < lum(fill) && !/data-zone-line/.test(greyTown.figureHtml), `${fill} ${line}`);
    check('canary shadow: their shadows grey, three hours, and the scheme\'s own the same grey', (greyTown.figureHtml.match(/<g opacity="0\.17" style="mix-blend-mode:multiply"><path d="[^"]+" fill="#3a3c41" fill-rule="nonzero"\/>/g) ?? []).length === 3
      && (greyTown.figureHtml.match(/<g opacity="0\.17" style="mix-blend-mode:multiply"><path d="[^"]+" fill="#3a3c41" fill-rule="evenodd"\/>/g) ?? []).length === 3);
    const plateInk = /<path data-plate="1" d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(greyTown.figureHtml)?.[1] ?? '';
    const contours = [...greyTown.figureHtml.matchAll(/<path data-own-contour="1" d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.35" stroke-linejoin="round"\/>/g)].map((x) => x[1]);
    check('canary shadow: the scheme in its colour, a line of it round each of its three shadows, named', isRed(plateInk) && contours.length === 3 && contours.every(isRed)
      && ['9 AM', '12 PM', '3 PM'].every((w) => greyTown.figureHtml.includes(`>${w}<`)) && !/data-sweep/.test(greyTown.figureHtml) && !/stroke-dasharray="1\.2,0\.8"/.test(greyTown.figureHtml), `${plateInk} ${contours.join(' ')}`);
    // (the shadow page: the lots' numbers are the plan page's, where the key names them)
    check('canary shadow: no street number on a lot, and the key does not promise one', !/>NO\. 2</.test(greyTown.shadow!.figureHtml) && (greyTown.shadow!.legend ?? []).some((e) => /^Buildings round about; lot boundaries/.test(e.label) && e.swatch.includes(`fill="${fill}"`) && e.swatch.includes(`stroke="${line}"`))
      && (greyTown.shadow!.legend ?? []).some((e) => /own shadow at 9 am, 12 pm and 3 pm: in the same colour, a line round each/.test(e.label)));
    check('canary plan: each lot\'s street number on the plan page, the same grey town, and its key says so', />NO\. 2</.test(greyTown.plan.figureHtml) && /data-town-line="1"/.test(greyTown.plan.figureHtml)
      && (greyTown.plan.legend ?? []).some((e) => /^Buildings round about, each lot with its street number/.test(e.label) && e.swatch.includes(`fill="${fill}"`)) && !/mix-blend-mode:multiply/.test(greyTown.plan.figureHtml));
    const blueTown = withLook({ town: 'blue' }, () => renderFeasibilityDeck(numbered, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    const blueLine = /<path data-town-line="1" d="[^"]+" fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/.exec(blueTown.figureHtml)?.[2] ?? '';
    check('canary shadow, asked for: the town and every shadow in one blue is still to be had', (() => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(blueLine.slice(i, i + 2) || '0', 16)); return bl - Math.max(r, g) > 30; })()
      && /<path data-plate="1" d="[^"]+" fill="#ffffff"/.test(blueTown.figureHtml), blueLine);
    const plainTown = withLook({ town: 'plain' }, () => renderFeasibilityDeck(numbered, meta, { theme: 'canary' }).slides.reduce(twoPlans, null)!);
    check('canary shadow, asked plain: the street numbers and the black outlines are still to be had', />NO\. 2</.test(plainTown.figureHtml) && !/data-town-line/.test(plainTown.figureHtml));
    check('the other styles keep their numbers and their own shadow\'s colour', />NO\. 2</.test(deck(numbered).slides.reduce(twoPlans, null)!.figureHtml) && !/data-town-line/.test(closePlan));
  }
  // Z. 2026-11: "maybe in this feasibility exercise it is not really important what zone you are in, but how many units
  // are in, how much the building is worth, what are the LEP + 30 height. Maybe we should rethink what we show there in
  // isometry and plan." Where the bundle holds the land round the site (lib/neighbourLand.ts): a page after the overview
  // with each property by its ownership, its dwellings and its land value; the massing a white town with the strata
  // schemes alone in their colour and the neighbours' futures in blue.
  {
    const lotB = [[151.20043 + m, -33.9], [151.20043 + 30 * m, -33.9], [151.20043 + 30 * m, -33.89955], [151.20043 + m, -33.89955], [151.20043 + m, -33.9]];
    const parcel = (o: object) => ({ propid: 1, address: '2 EAST STREET TOWN', rings: [lotB], areaSqm: 600, kind: 'single', strata: false, units: 1, owners: 1, mark: 'tick', mature: false, isSite: false, distanceM: 0, landValue: { value: 2100000, year: 2026 }, lastSale: { price: 2500000, date: '2024-03-01' }, ...o });
    const withLand = (east: object) => ({ ...close, context: [{ rings: [east0], heightM: 6.2, known: true, controls: { zone: 'R2' }, capacity: { address: '2 EAST STREET TOWN', mark: 'tick', mature: false } }], parcels: [{ rings: [lotB], numbers: ['2'], zone: 'R2' }],
      land: [parcel({ propid: 9, address: '1 SITE STREET TOWN', rings: [bundle.siteRing], isSite: true, areaSqm: 1500, landValue: { value: 5000000, year: 2026 }, lastSale: undefined }), parcel(east)] }) as unknown as FeasibilityBundle;
    const east0 = east;
    const ld = renderFeasibilityDeck(withLand({}), meta, { theme: 'canary' });
    const ids = ld.slides.map((sl) => sl.id);
    const landPage = ld.slides.find((sl) => sl.id === '02_land')!;
    check('land: a page after the overview, the paths a page later', ids[1] === '01_feasibility' || ids[0] === '01_feasibility' ? ids[ids.indexOf('01_feasibility') + 1] === '02_land' && ids.some((i) => /^0[34]_within_controls$/.test(i)) : false, ids.join(','));
    check('land: each property filled by its class, its lot with its number, its dwellings and its land value', /<path data-land="open" d="[^"]+" fill="#[0-9a-f]{6}"\/>/.test(landPage.figureHtml) && />NO\. 2</.test(landPage.figureHtml) && !/>1 house</.test(landPage.figureHtml) && /<td>1 address<\/td>/.test(landPage.figureHtml) && />\$2\.1 M</.test(landPage.figureHtml));
    check('land: the site\'s titles and the land next to it in tables, valued and counted', /The site's titles/.test(landPage.figureHtml) && /<td>1 Site Street<\/td>/.test(landPage.figureHtml) && /<td>2 East Street<\/td>/.test(landPage.figureHtml)
      && /\$3,500\/m²/.test(landPage.figureHtml) && /\$2\.5 M 2024/.test(landPage.figureHtml), '');
    check('land: the narrative counts the titles and what adjoins, the key the classes', /The site is one title, 1,500 m² of land valued at \$5 M/.test(landPage.narrative ?? '') && /One property adjoins it: one owner, with development potential/.test(landPage.narrative ?? '')
      && (landPage.legend ?? []).some((e) => /^One owner, development potential$/.test(e.label)) && !(landPage.legend ?? []).some((e) => /^Strata scheme/.test(e.label)), landPage.narrative);
    const strataDeck = renderFeasibilityDeck(withLand({ strata: true, units: 12, owners: 12, kind: 'strata', mark: 'cross', lastSale: undefined }), meta, { theme: 'canary' });
    const sLand = strataDeck.slides.find((sl) => sl.id === '02_land')!, sIso = strataDeck.slides.find((sl) => /_within_controls$/.test(sl.id))!;
    check('land: a strata scheme in its own class, with its units and an owner to each', /data-land="strata"/.test(sLand.figureHtml) && />12 units</.test(sLand.figureHtml) && (sLand.legend ?? []).some((e) => /^Strata scheme: an owner to each unit$/.test(e.label))
      && /One property adjoins it: a strata scheme of 12 owners/.test(sLand.narrative ?? ''), sLand.narrative);
    const yellow = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r > 200 && g > 160 && bl < 90; };
    const isoLines = (h: string) => [...h.matchAll(/stroke="(#[0-9a-f]{6})" stroke-width="0\.3"/g)].map((x) => x[1]).filter((c) => c !== '#000000');
    // (in the colour model a neighbour is in its zone's colour: a strata scheme has a line of its class's colour round
    // it, keyed; in the white model, as it was, the strata scheme alone takes a colour)
    check('land: in the massing a strata scheme alone is outlined in its colour and keyed; a single owner\'s house has no such line', isoLines(sIso.figureHtml).some(yellow)
      && !isoLines(ld.slides.find((sl) => /_within_controls$/.test(sl.id))!.figureHtml).some(yellow) && (sIso.legend ?? []).some((e) => /^Strata scheme/.test(e.label) && /fill="none"/.test(e.swatch))
      && (sIso.legend ?? []).some((e) => /a strata scheme outlined in its colour, as the land page keys it/.test(e.label)), isoLines(sIso.figureHtml).join(' '));
    const sWhite = whiteModel(() => renderFeasibilityDeck(withLand({ strata: true, units: 12, owners: 12, kind: 'strata', mark: 'cross', lastSale: undefined }), meta, { theme: 'canary' })).slides.find((sl) => /_within_controls$/.test(sl.id))!;
    check('land: the white model, still to be had, draws the strata scheme alone in its colour', isoLines(sWhite.figureHtml).some(yellow) && (sWhite.legend ?? []).some((e) => /^Strata scheme/.test(e.label))
      && (sWhite.legend ?? []).some((e) => /Neighbours in white at their heights/.test(e.label)), isoLines(sWhite.figureHtml).join(' '));
    check('land: without it, the deck is as it was', !deck(close).slides.some((sl) => sl.id === '02_land'));
  }
  // Z. 2026-11, on the scheme at 6-10 Mary Street, Lidcombe: "there is a small mistake on a volume there". Storeys 1-4,
  // 24 m wide, were a perimeter round a slot of 6 m; storeys 5-8, set further back and 18 m wide, one solid bar over
  // it. A courtyard the tier above covers whole is filled; a corner of a traced plate is one point, not two.
  {
    const bar = computeFeasibility({ ring: [{ x: 0, y: 0 }, { x: 36, y: 0 }, { x: 36, y: 62 }, { x: 0, y: 62 }], fronts: [true, false, false, false], siteAreaSqm: 36 * 62, zone: 'R4', hobM: 29, fsr: 2.2 });
    check('tiers: a courtyard the tier above stands over is filled, the tier below whole under it', bar.tiers.length === 2 && bar.tiers[0].plate.length === 1 && bar.tiers[0].held === 'deep' && bar.tiers[1].plate.length === 1,
      bar.tiers.map((tr) => `${tr.from}-${tr.to}: ${tr.plate.length} ring(s), ${tr.held}`).join(' | '));
    const apart = (rg: XY[]) => rg.every((q, i) => Math.hypot(q.x - rg[(i + 1) % rg.length].x, q.y - rg[(i + 1) % rg.length].y) >= 1.25);
    check('tiers: a traced plate has four corners on a rectangle, none cut in two', bar.tiers.every((tr) => tr.plate.every((rg) => rg.length === 4 && apart(rg)) && tr.envelope.every(apart)), bar.tiers.map((tr) => tr.plate.map((rg) => rg.length).join('/')).join(' | '));
    const wide = computeFeasibility({ ring: [{ x: 0, y: 0 }, { x: 70, y: 0 }, { x: 70, y: 70 }, { x: 0, y: 70 }], fronts: [true, false, false, false], siteAreaSqm: 4900, zone: 'R4', hobM: 29, fsr: 3 });
    check('tiers: a courtyard under a perimeter with a courtyard of its own stays one', wide.tiers.length === 2 && wide.tiers.every((tr) => tr.plate.length === 2 && tr.held === 'depth'), wide.tiers.map((tr) => `${tr.plate.length} ${tr.held}`).join(' | '));
  }
  // Z. 2026-11: "would it be possible to sketch a simple plan of our building, according to the plans I provided
  // before: single-loaded, double-loaded volumes?" Beside the plan, on a path's shadow page, a typical floor of each
  // tier that is one bar: its apartments off a corridor, the lifts and stairs crossed, its length and depth written.
  {
    const lots = (wM: number, dM: number) => { const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574; const x0 = 151.2, y0 = -33.9; return [[x0, y0], [x0 + wM * dLon, y0], [x0 + wM * dLon, y0 + dM * dLat], [x0, y0 + dM * dLat], [x0, y0]]; };
    const barSite = { ...bundle, siteRing: lots(36, 62), siteAreaSqm: 36 * 62, frontages: ['TEST ST', null, null, null], controls: { ...bundle.controls, zoneCode: 'R4', maxHeightM: 29, heightUnits: 'm', fsr: 2.2 }, context: [], parcels: [], existing: [] } as unknown as FeasibilityBundle;
    const bd = renderFeasibilityDeck(barSite, meta, { theme: 'canary' });
    const sh = bd.slides.find((sl) => /_within_controls_plan_and_separation$/.test(sl.id))!;
    // (Z. 2026-12, on the sketches in the plan's own column: "this does not work. I think all the plans should sit
    // on the right". The floors have a page of their own after the plan's; drawn flat, FEASIBILITY_PLAN_FLOORS=flat, they
    // are these sketches, large on its right-hand page)
    const fl = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => renderFeasibilityDeck(barSite, meta, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const sketches = fl.figureHtml.match(/<svg data-floor-sketch="(single|double)"/g) ?? [];
    check('floor sketch: a typical floor of each tier on the floors page, not in the plan\'s column, double-loaded where it is deep', /Typical floors · a sketch/.test(fl.figureHtml) && sketches.length === 2 && sketches.every((x) => /double/.test(x))
      && (fl.figureHtml.match(/data-corridor="1"/g) ?? []).length === 2 && !/data-floor-sketch/.test(sh.figureHtml) && /data-floors-flat="1"/.test(fl.figureHtml), `${sketches.length} sketches`);
    const caps = [...fl.figureHtml.matchAll(/Storeys (\d+)–(\d+) · [^<]*about (\d+) apartments a floor/g)].map((x) => ({ from: Number(x[1]), to: Number(x[2]), n: Number(x[3]) }));
    const drawn = [...fl.figureHtml.matchAll(/<svg data-floor-sketch="double"[\s\S]*?<\/svg>/g)].map((x) => (x[0].match(/data-unit="/g) ?? []).length);
    check('floor sketch: as many apartments drawn as its caption counts, storey by storey as the schedule', caps.length === 2 && caps[0].from === 1 && caps.every((c, i) => c.n === drawn[i] && c.n >= 4), JSON.stringify({ caps, drawn }));
    // Z. 2026-11: "is it possible to draw the typical sketch directly inside the plan?" The lowest tier's floor is
    // drawn in the building on the plan, cut to its plate; the tier over it in a dashed outline, so the floor shows.
    const inPlan = (sh.figureHtml.match(/<g data-plan-floor="1"[\s\S]*?<\/g>/) ?? [''])[0];
    check('floor in the plan: the lowest tier\'s typical floor inside the building, as many apartments as its sketch', (inPlan.match(/data-plan-unit="/g) ?? []).length === drawn[0] && /data-plan-corridor="1"/.test(inPlan)
      && /clip-path="url\(#plan-floor-/.test(inPlan), `${(inPlan.match(/data-plan-unit="/g) ?? []).length} of ${drawn[0]}`);
    check('floor in the plan: the storeys above in a dashed outline, no second dashed line of their envelope, and the key says what is drawn', (sh.figureHtml.match(/data-plate-over="1"/g) ?? []).length === 1
      && (sh.legend ?? []).some((e) => /^A typical floor, sketched/.test(e.label)) && !(sh.legend ?? []).some((e) => /^Envelope of each tier/.test(e.label)));
    {
      process.env.FEASIBILITY_SHADOW_LOOK = JSON.stringify({ layout: false });
      const off = renderFeasibilityDeck(barSite, meta, { theme: 'canary' }).slides.find((sl) => /_within_controls_plan_and_separation$/.test(sl.id))!;
      delete process.env.FEASIBILITY_SHADOW_LOOK;
      check('floor in the plan: it can be left off, the plates solid again', !/data-plan-floor/.test(off.figureHtml) && !/data-plate-over/.test(off.figureHtml) && (off.figureHtml.match(/data-plate="1"/g) ?? []).length === 2
        && (off.legend ?? []).some((e) => /^Envelope of each tier/.test(e.label)));
    }
    // Z. 2026-11: "please, use canary colour. and use different colour for 1bed, 2bed, 3bed". An apartment is drawn in
    // its kind's colour, the style's own swatches: Canary's lilac blue a one-bedroom, its yellow a two-bedroom, its red
    // a three-bedroom. A floor's apartments are the study's mix, the kinds its caption counts.
    {
      const CANARY_BED: Record<string, string> = { studio: '#55e000', one: '#7f9fd9', two: '#ffd400', three: '#ff483b', four: '#c8231a' };
      const SHORT: Record<string, string> = { studio: 'studio', '1 bed': 'one', '2 bed': 'two', '3 bed': 'three', '4 bed': 'four' };
      const kinds = (html: string, attr: string) => [...html.matchAll(new RegExp(`${attr}="(studio|one|two|three|four)"[^>]*? fill="(#[0-9a-f]{6})"`, 'g'))].map((x) => ({ kind: x[1], fill: x[2] }));
      const tally = (xs: { kind: string }[]) => { const m: Record<string, number> = {}; for (const x of xs) m[x.kind] = (m[x.kind] ?? 0) + 1; return m; };
      const first = (fl.figureHtml.match(/<svg data-floor-sketch="double"[\s\S]*?<\/svg>/) ?? [''])[0];
      const sk = kinds(first, 'data-unit'), pl = kinds(inPlan, 'data-plan-unit');
      check('bedrooms: each apartment of a sketch in its kind\'s colour, Canary\'s own swatches, one kind one colour', sk.length === drawn[0] && sk.every((u) => u.fill === CANARY_BED[u.kind]) && new Set(sk.map((u) => u.kind)).size >= 2,
        JSON.stringify(tally(sk)) + ' ' + [...new Set(sk.map((u) => u.fill))].join(' '));
      // (beside the sketch, its apartments by kind: each kind's count by the colour it is drawn in, the key of the colours)
      const firstAt = fl.figureHtml.indexOf('<svg data-floor-sketch="double"'), nextAt = fl.figureHtml.indexOf('<svg data-floor-sketch=', firstAt + 10);
      const said = [...fl.figureHtml.slice(firstAt, nextAt < 0 ? undefined : nextAt).matchAll(/data-bed-count="(\w+)" data-n="(\d+)"[\s\S]*?fill="(#[0-9a-f]{6})"[\s\S]*?<span>(\d+) × ([^<]+)<\/span>/g)].map((m) => ({ kind: m[1], n: Number(m[2]), fill: m[3], words: `${m[4]} × ${m[5]}` }));
      const saidTally = Object.fromEntries(said.map((m) => [m.kind, m.n]));
      check('bedrooms: beside a sketch its apartments counted by kind, each by its colour, as it is drawn', said.length >= 2 && JSON.stringify(Object.entries(saidTally).sort()) === JSON.stringify(Object.entries(tally(sk)).sort())
        && said.every((m) => m.fill === CANARY_BED[m.kind] && SHORT[m.words.replace(/^\d+ × /, '')] === m.kind && m.words.startsWith(`${m.n} × `)), JSON.stringify({ said, drawn: tally(sk) }));
      // (the study's mix, a fifth one-bedroom, seven tenths two, a tenth three: the commonest kind the floor's commonest)
      check('bedrooms: the floor in the study\'s mix, two-bedrooms the most of it', (tally(sk).two ?? 0) > (tally(sk).one ?? 0) && (tally(sk).two ?? 0) > (tally(sk).three ?? 0) && (tally(sk).two ?? 0) >= drawn[0] / 2, JSON.stringify(tally(sk)));
      check('bedrooms: the floor in the plan in the same kinds and the same colours', pl.length === sk.length && JSON.stringify(Object.entries(tally(pl)).sort()) === JSON.stringify(Object.entries(tally(sk)).sort()) && pl.every((u) => u.fill === CANARY_BED[u.kind]),
        JSON.stringify(tally(pl)));
      // (the page's key: one entry for the floor, its swatch the colours of its apartments side by side. A row a kind
      // ran a page of three sketches into its key)
      const floorKey = (sh.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch));
      const keyed = [...(floorKey[0]?.swatch ?? '').matchAll(/data-bed-key="(\w+)"[^>]*? fill="(#[0-9a-f]{6})"/g)].map((m) => ({ kind: m[1], fill: m[2] }));
      check('bedrooms: the key\'s typical floor in the colours of the kinds drawn on the plan, one entry, and no solid massing the plan does not draw', floorKey.length === 1 && /^A typical floor, sketched/.test(floorKey[0].label)
        && keyed.length === Object.keys(tally(pl)).length && keyed.every((e) => e.fill === CANARY_BED[e.kind]) && !(sh.legend ?? []).some((e) => /^Indicative massing/.test(e.label)), JSON.stringify(keyed));
      check('bedrooms: the kind written in each apartment of a sketch', (first.match(/data-unit-tag="1"/g) ?? []).length === sk.length && />2B<\/text>/.test(first), `${(first.match(/data-unit-tag="1"/g) ?? []).length} of ${sk.length}`);
      // (an apartment is as wide as its area asks: a three-bedroom wider than a two, a two wider than a one, in a row)
      const widths = [...first.matchAll(/data-unit="(\w+)" x="[\d.]+" y="([\d.]+)" width="([\d.]+)"/g)].map((x) => ({ kind: x[1], row: x[2], w: Number(x[3]) }));
      const SIZE: Record<string, number> = { studio: 35, one: 50, two: 75, three: 100, four: 120 };
      check('bedrooms: in a row an apartment as wide as its area asks', widths.length === sk.length && widths.every((u) => widths.filter((v) => v.row === u.row).every((v) => Math.abs(u.w / SIZE[u.kind] - v.w / SIZE[v.kind]) < 0.02)), JSON.stringify(widths.slice(0, 4)));
      const hs = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => renderFeasibilityDeck(barSite, meta, { theme: 'heron' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      const hk = kinds((hs.figureHtml.match(/<svg data-floor-sketch="double"[\s\S]*?<\/svg>/) ?? [''])[0], 'data-unit');
      const greyHex = (h: string) => h.slice(1, 3) === h.slice(3, 5) && h.slice(3, 5) === h.slice(5, 7);
      check('bedrooms: Heron\'s in greys, a kind a grey', hk.length > 0 && hk.every((u) => greyHex(u.fill)) && new Set(hk.map((u) => u.fill)).size === new Set(hk.map((u) => u.kind)).size, [...new Set(hk.map((u) => u.fill))].join(' '));
    }
    check('floor sketch: its length and its depth written, and that it is no design', />\d+ m<\/text>/.test(fl.figureHtml) && /Not a design\./.test(fl.figureHtml));
    check('floor sketch: none on the solar page, none for what stands', !/data-floor-sketch/.test(bd.slides.find((sl) => /_within_controls_solar_access$/.test(sl.id))!.figureHtml)
      && !deck(tall).slides.filter((sl) => /stands_today|rebuilt_as_stands/.test(sl.id)).some((sl) => /data-floor-sketch/.test(sl.figureHtml)));
    // a shallow bar: one row of apartments off a gallery
    const thin = { ...barSite, siteRing: lots(60, 24), siteAreaSqm: 60 * 24, controls: { ...barSite.controls, maxHeightM: 12.5, fsr: 1.2 } } as unknown as FeasibilityBundle;
    const thinSh = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => renderFeasibilityDeck(thin, meta, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id));
    check('floor sketch: a bar of one building\'s depth or less is single-loaded, a gallery along one side', !!thinSh && /<svg data-floor-sketch="single"/.test(thinSh.figureHtml) && /single-loaded, a gallery along one side/.test(thinSh.figureHtml)
      && !/data-corridor/.test(thinSh.figureHtml), thinSh ? (thinSh.figureHtml.match(/Storeys[^<]*/) ?? [''])[0] : 'no page');
    // Z. 2026-11: "lay out the L as two wings". A plate that is an L has a typical floor too: a row of apartments
    // along each outer face, round the corner; a second row across each wing's corridor; the lifts and stairs at
    // the corner, on the inside, where the two corridors meet. It was no bar, so it had no sketch and stood solid.
    {
      const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574, x0 = 151.2, y0 = -33.9;
      const ellRing = ([[0, 0], [70, 0], [70, 28], [28, 28], [28, 75], [0, 75], [0, 0]] as [number, number][]).map(([x, yy]) => [x0 + x * dLon, y0 + yy * dLat]);
      const ellSite = { ...barSite, siteRing: ellRing, siteAreaSqm: 70 * 28 + 28 * 47, frontages: ['TEST ST', null, null, null, null, null], controls: { ...barSite.controls, maxHeightM: 14, fsr: 1.6 } } as unknown as FeasibilityBundle;
      const ed = renderFeasibilityDeck(ellSite, meta, { theme: 'canary' });
      const ep = ed.slides.find((sl) => /_within_controls_plan_and_separation$/.test(sl.id)), es = ed.slides.find((sl) => /_within_controls_shadow$/.test(sl.id));
      const ef = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => renderFeasibilityDeck(ellSite, meta, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id));
      const sk = (ef?.figureHtml.match(/<svg data-floor-sketch="ell"[\s\S]*?<\/svg>/) ?? [''])[0];
      const cap = /Storeys [^<]*an L of two wings, (\d+) m and (\d+) m deep, ([a-z-]+)[^<]*the lifts and stairs at its corner[^<]*about (\d+) apartments a floor/.exec(ef?.figureHtml ?? '');
      const units = [...sk.matchAll(/<rect data-unit="(\w+)" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => ({ kind: m[1], x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }));
      check('an L: its typical floor sketched as two wings, the lifts at its corner, as many apartments as its caption counts', !!ep && !!cap && /data-floor-ell="1"/.test(sk) && units.length === Number(cap[4]) && units.length >= 4
        && (sk.match(/data-corridor="1"/g) ?? []).length === (cap[3] === 'double-loaded' ? 2 : cap[3] === 'single-loaded' ? 0 : 1), cap ? cap.slice(1).join(' ') : (ef?.figureHtml.match(/Storeys[^<]*/) ?? ['no sketch'])[0]);
      // (the outline is an L: six corners, and no apartment drawn in the corner the L leaves open)
      const outline = [.../data-floor-ell="1" d="([^"]+)"/.exec(sk)?.[1].matchAll(/[ML]([\d.]+),([\d.]+)/g) ?? []].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
      const inEll = (px: number, py: number) => { let inside = false; for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) { const a = outline[i], b2 = outline[j]; if ((a.y > py) !== (b2.y > py) && px < ((b2.x - a.x) * (py - a.y)) / (b2.y - a.y) + a.x) inside = !inside; } return inside; };
      check('an L: its outline an L of six corners, every apartment inside it', outline.length === 6 && units.every((u) => inEll(u.x + u.w / 2, u.y + u.h / 2)), `${outline.length} corners`);
      // (in the study's mix, a kind a colour, the largest where the wings turn the corner or end)
      const CANARY_BED: Record<string, string> = { studio: '#55e000', one: '#7f9fd9', two: '#ffd400', three: '#ff483b', four: '#c8231a' };
      const fills = [...sk.matchAll(/<rect data-unit="(\w+)"[^>]*? fill="(#[0-9a-f]{6})"/g)];
      check('an L: its apartments in the colours of their bedrooms, two-bedrooms the most of them', fills.length === units.length && fills.every((m) => m[2] === CANARY_BED[m[1]]) && units.filter((u) => u.kind === 'two').length >= units.length / 2, units.map((u) => u.kind).join(' '));
      // (and drawn in the building on the plan, cut to its plate; solid on the shadow page)
      const inPlan = (ep?.figureHtml.match(/<g data-plan-floor="1"[\s\S]*?<\/g>/) ?? [''])[0];
      check('an L: the same floor drawn in the building on the plan page, the plate solid on the shadow page', (inPlan.match(/data-plan-unit="/g) ?? []).length === units.length && /data-plan-corridor="1"/.test(inPlan)
        && !!es && !/data-plan-floor/.test(es.figureHtml) && /data-plate="1"/.test(es.figureHtml), `${(inPlan.match(/data-plan-unit="/g) ?? []).length} of ${units.length}`);
      check('an L: the page says how its floor is planned', /A typical floor of storeys? [\d–]+ is an L of two wings, the lifts and stairs at its corner: about \d+ apartments/.test(ef?.narrative ?? ''), ef?.narrative ?? '');
    }
// ---- the floors page, the shadow hour by hour, and the shadow analysis of every path --------------------------
{
  const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574, x0 = 151.2, y0 = -33.9;
  const lot = (wM: number, dM: number, ox = 0, oy = 0) => [[ox, oy], [ox + wM, oy], [ox + wM, oy + dM], [ox, oy + dM], [ox, oy]].map(([x, yy]) => [x0 + x * dLon, y0 + yy * dLat]);
  const base = bundle;
  // a site whose envelope is a bar, with a low house west of it and a taller block of flats to its south-east
  const neighbour = (ring: number[][], heightM: number) => ({ rings: [ring], heightM, known: true, storeys: Math.round(heightM / 3.1) });
  const site = { ...base, siteRing: lot(36, 62), siteAreaSqm: 36 * 62, frontages: ['TEST ST', null, null, null], controls: { ...base.controls, zoneCode: 'R4', maxHeightM: 29, heightUnits: 'm', fsr: 2.2 },
    context: [neighbour(lot(14, 20, -24, 8), 6.2), neighbour(lot(20, 30, 46, -44), 20)], parcels: [], existing: [] } as unknown as FeasibilityBundle;
  const meta2 = meta;
  // Z. 2026-12: "thinking if plans should be visible in some exploded isometry"; of a first drawing, floors alone
  // lifted over a ground cut to a rectangle, "finish this". A path with a floor to draw has a page of its floors
  // after its plan: its scheme as volumes taken apart tier by tier, each tier's typical floor on it.
  const d = withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(site, meta2, { theme: 'canary' }));
  const ids = d.slides.map((sl) => sl.id);
  const at = ids.findIndex((i) => /_within_controls_plan_and_separation$/.test(i));
  const floors = d.slides[at + 1], shade = d.slides[at + 2];
  // (the cover's contents: a row a section, at the spread it starts on. A row a spread ran the list off the foot of
  // the page once a deck had forty spreads, and half the deck was not listed)
  {
    const rows = coverContents([['01_feasibility', 'Feasibility'], ['02_within_controls', 'Within the controls'], ['03_within_controls_plan_and_separation', 'Within the controls: plan'], ['04_within_controls_floors', 'Within the controls: floors'],
      ['05_affordable_bonus', 'Affordable housing bonus'], ['06_affordable_bonus_shadow', 'Affordable bonus: shadow'], ['07_affordable_bonus_solar_access', 'Affordable bonus: solar access'], ['08_affordable_bonus_views_from_the_sun', 'Affordable bonus: from the sun'],
      ['09_shadow_analysis', 'Shadow analysis: every path'], ['10_controls', 'Controls and assumptions']].map(([id, title]) => ({ id, title })));
    check('cover: its contents a row a section, at the spread it starts on, a path\'s own spreads under its name', JSON.stringify(rows.map((r) => `${r.n} ${r.title}`)) === JSON.stringify(['01 Feasibility', '02 Within the controls', '05 Affordable housing bonus', '09 Shadow analysis: every path', '10 Controls and assumptions']), JSON.stringify(rows));
    const listed = [...(/class="abs cv-contents"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(d.html)?.[1] ?? '').matchAll(/<b>(\d+)<\/b><span>([^<]*)<\/span>/g)].map((m) => ({ n: Number(m[1]), title: m[2] }));
    const heads = d.slides.map((sl, i) => ({ n: i + 1, title: sl.title, id: sl.id })).filter((r) => !/_(plan_and_separation|floors|shadow|solar_access|views_from_the_sun)$/.test(r.id));
    // (15 pt on 5.88 mm from 107 mm down a 297 mm page: thirty lines, a title of over 22 letters two of them)
    const lines = listed.reduce((t, r) => t + Math.ceil(r.title.length / 22), 0);
    check('cover: the deck\'s contents list every section once and stand on the page', listed.length === heads.length && listed.every((r, i) => r.n === heads[i].n && r.title === heads[i].title.replace(/&/g, '&amp;'))
      && listed.length < d.slides.length && !listed.some((r) => /: (plan|floors|shadow|solar access|from the sun)$/i.test(r.title)) && lines <= 30, `${listed.length} rows, ${lines} lines, of ${d.slides.length} spreads: ${JSON.stringify(listed.map((r) => `${r.n} ${r.title}`))} for ${JSON.stringify(heads.map((r) => `${r.n} ${r.title}`))}`);
    // (Kingfisher's two-bedrooms were its centres' coral, #f7e5e1: white on a floor, and of its three-bedrooms' hue)
    const kf = renderFeasibilityDeck(site, meta2, { theme: 'kingfisher' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const kfBed = Object.fromEntries([...kf.figureHtml.matchAll(/data-exploded-unit="(\w+)"[^>]*? fill="(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
    const onWhite = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05); };
    check('floors: Kingfisher\'s kinds of apartment each a colour that reads on white, no two alike', ['one', 'two', 'three'].every((u) => kfBed[u] && onWhite(kfBed[u]) >= 1.4) && new Set(Object.values(kfBed)).size === Object.keys(kfBed).length, JSON.stringify(kfBed));
  }
  check('floors: a page of its own after the plan, titled for its path, then the shadow', at > 0 && /_within_controls_floors$/.test(floors.id) && floors.title === 'Within the controls: floors' && /_within_controls_shadow$/.test(shade.id) && isTestPage(floors.id, 'floors'),
    ids.slice(at, at + 3).join(' '));
  const tiers = floors.figureHtml.match(/<g data-exploded-tier="\d+">/g) ?? [], levels = [...floors.figureHtml.matchAll(/<g data-exploded-floor="(\d+)" clip-path=[\s\S]*?<\/g>/g)];
  check('floors: the scheme taken apart tier by tier, each a volume with its walls, each topped by its typical floor', /data-exploded="1"/.test(floors.figureHtml) && tiers.length === 2 && levels.length === 2
    && (floors.figureHtml.match(/data-exploded-lift="1"/g) ?? []).length >= 2 && !/data-floor-sketch/.test(floors.figureHtml), `${tiers.length} tiers, ${levels.length} floors`);
  const said = floorTable(floors.figureHtml).map((row) => Number(/^about (\d+)$/.exec(row[4])?.[1]));
  check('floors: as many apartments on a tier as its row of the table says, in the colours of their bedrooms', levels.length === said.length && levels.every((m, i) => (m[0].match(/data-exploded-unit="/g) ?? []).length === said[i])
    && /data-exploded-unit="two"[^>]*? fill="#ffd400"/.test(floors.figureHtml) && /data-exploded-unit="one"[^>]*? fill="#7f9fd9"/.test(floors.figureHtml), `${levels.map((m) => (m[0].match(/data-exploded-unit="/g) ?? []).length).join(' ')} of ${said.join(' ')}`);
  // (Z. 2026-12, of each tier's name on a white plate beside it: "these should sit probably somewhere else. look to the
  // report - transit for example to see how its solved. or it may be on the left side". A tier carries its number in
  // a ring, as the report numbers what its maps show, and the table beside the drawing says the rest: its storeys,
  // its plate, its plan, what a floor holds. The drawing writes no name, and has no plate and no leader.)
  check('floors: it stands on its site, in the site\'s chain line, with a north point; each tier carries its number, keyed to its row of the table', /data-exploded-ground="1"[\s\S]*<path data-site [^>]*stroke-dasharray=/.test(floors.figureHtml) && /data-exploded-north="1"/.test(floors.figureHtml)
    && badgesOf(floors.figureHtml).map((bd) => bd.n).join(' ') === '1 2' && floorTable(floors.figureHtml).map((row) => tierNos(row[0]).join(' ')).join('|') === '1|2'
    && floorTable(floors.figureHtml).every((row) => /^\d+(?:–\d+)?(?:, storey [\d, ]+ built in part)?$/.test(row[1]) && /^\d+ × \d+ m/.test(row[2]) && /loaded, off a/.test(row[3]) && /<span class="ybed"><svg class="yb"[^>]*><rect data-bed-row="\w+"[^>]*\/><\/svg>\d+ × \d bed<\/span>/.test(row[5]))
    && (floors.legend ?? []).some((e) => /data-badge-key/.test(e.swatch) && /^A tier's number, on the tier: its row in the table of typical floors/.test(e.label)),
    `${badgesOf(floors.figureHtml).map((bd) => `${bd.n} on a ${bd.on}`).join(', ')}; ${floorTable(floors.figureHtml).map((row) => row.slice(1, 5).join(' / ')).join(' | ')}`);
  check('floors: the drawing writes no name of a tier, and has no plate and no leader: its figures, its streets and its numbers alone', wordsOn(floors.figureHtml).length >= 4
    && wordsOn(floors.figureHtml).every((w) => !/storey|alike|apartment|\bbed\b|loaded|×/i.test(w)) && !/data-exploded-leader|<rect x="[-\d.]+" y="[-\d.]+" width="[-\d.]+" height="[-\d.]+" fill="#ffffff"\/>/.test(floors.figureHtml),
    wordsOn(floors.figureHtml).filter((w) => /storey|alike|apartment|\bbed\b|loaded|×/i.test(w)).join(' | '));
  check('floors: the column lists them, the key names the kinds of apartment, the page says what a floor holds', /<td>about \d+<\/td>/.test(floors.figureHtml) && (floors.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch)).length >= 2
    && /^A typical floor of storeys 1–\d+ is double-loaded, off a corridor: about \d+ apartments/.test(floors.narrative ?? '') && /Its plan in its neighbourhood is on page/.test(floors.sources ?? ''), floors.narrative ?? '');
  // Z. 2026-12, of two buildings of storeys 1–4 drawn one lifted over the other, each named the same: "i think this is
  // wrong the volumes should be mergred". Tiers of the same storeys are buildings side by side: they stand side by
  // side on the ground, none lifted, each with its own number on it. A tier of higher
  // storeys is still lifted over what is under it.
  {
    const st = feasibilityStudy(site), yb = pathSun(site, st, 'withinControls')!.y, t0 = yb.tiers[0];
    const ysOf = t0.plate.flat().map((q) => q.y), lo = Math.min(...ysOf), hi = Math.max(...ysOf);
    const part = (f0: number, f1: number) => (rg: XY[]) => rg.map((q) => ({ x: q.x, y: lo + (hi - lo) * (f0 + ((f1 - f0) * (q.y - lo)) / (hi - lo)) }));
    const twin = (tr: typeof t0, name: string, f0: number, f1: number) => ({ ...tr, name, plate: tr.plate.map(part(f0, f1)), envelope: tr.envelope.map(part(f0, f1)), plateSqm: tr.plateSqm * (f1 - f0), envelopeSqm: tr.envelopeSqm * (f1 - f0) });
    const floorsOf = (from: number, to: number, share: number) => yb.floors.filter((f) => f.tier === from).map((f) => ({ ...f, tier: to, gba: f.gba * share, gfa: f.gfa * share }));
    const two = { ...yb, storeys: t0.to, tiers: [twin(t0, 'Building A', 0, 0.4), twin(t0, 'Building B', 0.6, 1)], floors: [...floorsOf(0, 0, 0.4), ...floorsOf(0, 1, 0.4)] };
    const drawn = explodedFloors(site, st, two, { w: 210, h: 297 }, 'two');
    const n = (h: string, re: RegExp) => (h.match(re) ?? []).length;
    const stand = [...drawn.svg.matchAll(/<g data-axo-paper [^>]*>(?=(?:(?!<g data-axo-paper ).)*?<g data-exploded-tier="1">)/gs)].length;
    check('floors: two buildings of the same storeys stand side by side on the ground, neither lifted over the other', n(drawn.svg, /<g data-exploded-tier="1">/g) === 2 && n(drawn.svg, /data-exploded-lift="1"/g) === 0 && stand === 2
      && !/taken apart tier by tier/.test(drawn.svg), `${n(drawn.svg, /<g data-exploded-tier="1">/g)} tiers, ${n(drawn.svg, /data-exploded-lift="1"/g)} lift lines, ${stand} standing in the town`);
    check('floors: each of two buildings side by side carries its own number, on a wall of it', badgesOf(drawn.svg).map((bd) => `${bd.n} ${bd.on}`).join(', ') === '1 wall, 2 wall'
      && badgesOf(drawn.svg).every((bd) => wallsOf(drawn.svg).some((w) => ringInWall(bd, w))) && wordsOn(drawn.svg).every((w) => !/storey|alike/i.test(w)),
      `${badgesOf(drawn.svg).map((bd) => `${bd.n} ${bd.on}`).join(', ')} on ${wallsOf(drawn.svg).length} walls`);
    // (nor is the taller of two buildings side by side lifted over the shorter: both begin at the ground)
    check('floors: of two buildings side by side the taller is not lifted over the shorter', explodedFloors(site, st, { ...two, tiers: [{ ...two.tiers[0], to: 2 }, two.tiers[1]], floors: [...floorsOf(0, 0, 0.4).filter((f) => f.storey <= 2), ...floorsOf(0, 1, 0.4)] }, { w: 210, h: 297 }, 'uneq').apart === false);
    // (a building's number is the scheme's for it, and stands on that building: listed the other way round, the two change numbers and the rings stay where they are)
    const ringAt = (h: string, n0: number) => badgesOf(h).filter((bd) => bd.n === n0).map((bd) => `${bd.x.toFixed(1)},${bd.y.toFixed(1)}`).join(';');
    const swapped = explodedFloors(site, st, { ...two, tiers: [two.tiers[1], two.tiers[0]], floors: [...floorsOf(0, 0, 0.4), ...floorsOf(0, 1, 0.4)] }, { w: 210, h: 297 }, 'swap');
    check('floors: a building\'s number stands on that building, whichever the scheme lists first', !!ringAt(drawn.svg, 1) && ringAt(drawn.svg, 1) !== ringAt(drawn.svg, 2) && ringAt(swapped.svg, 2) === ringAt(drawn.svg, 1) && ringAt(swapped.svg, 1) === ringAt(drawn.svg, 2),
      `${ringAt(drawn.svg, 1)} and ${ringAt(drawn.svg, 2)}; listed the other way ${ringAt(swapped.svg, 1)} and ${ringAt(swapped.svg, 2)}`);
    // (the numbers of two buildings that stand close keep clear of each other)
    const pair = badgesOf(explodedFloors(site, st, { ...two, tiers: [{ ...twin(t0, 'Building A', 0, 0.25), to: 3 }, twin(t0, 'Building B', 0.3, 0.55)], floors: [...floorsOf(0, 0, 0.25).filter((f) => f.storey <= 3), ...floorsOf(0, 1, 0.25)] }, { w: 210, h: 297 }, 'names').svg);
    check('floors: the numbers of two buildings keep clear of each other', pair.length === 2 && Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y) >= pair[0].r + pair[1].r + 0.5,
      pair.map((bd) => `${bd.n} at ${bd.x.toFixed(1)},${bd.y.toFixed(1)}`).join(' | '));
    // (and a tier of higher storeys over one of them is lifted over it, as it was)
    const t1 = yb.tiers[1], three = { ...two, storeys: yb.storeys, tiers: [...two.tiers, twin(t1, 'Building A, upper', 0, 0.4)], floors: [...two.floors, ...floorsOf(1, 2, 0.4)] };
    const lifted = explodedFloors(site, st, three, { w: 210, h: 297 }, 'three');
    const upper = lifted.svg.indexOf(`<g data-exploded-tier="${t1.from}">`), lastStand = lifted.svg.lastIndexOf('<g data-axo-paper '), groundEnd = lifted.svg.indexOf('data-exploded-north-plate');
    // (and the key says a tier is lifted clear of the one under it only on a page where one is)
    const saysLifted = (sl: typeof floors) => (sl.legend ?? []).some((e) => /lifted clear of the tier under it/.test(e.label));
    const floorPages = d.slides.filter((sl) => isTestPage(sl.id, 'floors') && /data-exploded="1"/.test(sl.figureHtml));
    check('floors: the key says a tier is lifted clear of the one under it only where one is lifted', drawn.apart === false && lifted.apart === true && floorPages.length >= 1
      && floorPages.every((sl) => saysLifted(sl) === /data-exploded-lift="1"/.test(sl.figureHtml)),
      `${drawn.apart} ${lifted.apart}; ${floorPages.map((sl) => `${sl.id.replace(/^.*?_/, '')}:${saysLifted(sl)}/${/data-exploded-lift="1"/.test(sl.figureHtml)}`).join(' ')}`);
    // (nor is the drawing called exploded where nothing is lifted: a review found a page of two buildings standing
    // side by side on the ground so labelled, and its key keying lift lines it had none of)
    const called = (sl: typeof floors) => /Typical floors · exploded isometric · 1:/.test(sl.figureHtml);
    check('floors: the drawing is called an exploded isometric only where a tier is lifted, an isometric where none is; the key keys the lift lines there', floorPages.every((sl) => /Typical floors · (?:exploded )?isometric · 1:/.test(sl.figureHtml)
      && called(sl) === /data-exploded-lift="1"/.test(sl.figureHtml) && (sl.legend ?? []).some((e) => /lifted clear of the tier under it along fine dashed lines/.test(e.label)) === called(sl)),
      floorPages.map((sl) => `${sl.id.replace(/^.*?_/, '')}:${called(sl)}`).join(' '));
    // (a number stands on a wall of its tier, its ring whole inside the wall's face; where no wall takes it, beside a
    // corner of the tier, a short line to the corner)
    const placedWell = (h: string) => badgesOf(h).every((bd) => (bd.on === 'wall' ? !bd.tick && wallsOf(h).some((w) => ringInWall(bd, w)) : bd.tick && wallsOf(h).some((w) => w.some((q) => Math.hypot(q[0] - bd.x, q[1] - bd.y) < bd.r + 9))));
    check('floors: each number stands on a wall of its tier, its ring whole inside the wall, or beside a corner of it', [drawn.svg, lifted.svg, ...floorPages.map((sl) => sl.figureHtml)].every((h) => badgesOf(h).length >= 1 && placedWell(h)) && badgesOf(lifted.svg).length === 3,
      [drawn.svg, lifted.svg, ...floorPages.map((sl) => sl.figureHtml)].map((h) => `${badgesOf(h).map((bd) => `${bd.n} ${bd.on}`).join(' ')}: ${placedWell(h)}`).join('; '));
    // (nor on a wall the eye does not see: with a tower along the street before the scheme, every wall turned to the
    // eye is behind it, and each number stands beside a corner of its tier instead, a short line to the corner)
    const towered = explodedFloors({ ...site, context: [...site.context, neighbour(lot(200, 10, -80, -16), 200)] } as unknown as FeasibilityBundle, st, yb, { w: 210, h: 297 }, 'tower');
    const open = explodedFloors(site, st, yb, { w: 210, h: 297 }, 'open');
    check('floors: a number is not set on a wall a building of the town hides', badgesOf(open.svg).length === 2 && badgesOf(open.svg).every((bd) => bd.on === 'wall') && badgesOf(towered.svg).length === 2 && badgesOf(towered.svg).every((bd) => bd.on === 'corner' && bd.tick),
      `${badgesOf(open.svg).map((bd) => bd.on).join(' ')}; behind a tower ${badgesOf(towered.svg).map((bd) => bd.on).join(' ')}`);
    // (nor does a number cover a corner of the site: the boundary is read at its corners)
    const cornersOn = (h: string) => { const g = h.slice(h.indexOf('data-exploded-ground="1"')), t = /<g transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+)\)">/.exec(g), sd = /<path data-site d="([^"]+)"/.exec(g);
      return t && sd ? [...sd[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(t[1]) + Number(t[3]) * Number(m[1]), Number(t[2]) + Number(t[3]) * Number(m[2])]) : []; };
    const covered = (h: string) => cornersOn(h).filter(([cx, cy]) => badgesOf(h).some((bd) => Math.hypot(cx - bd.x, cy - bd.y) < bd.r + 0.3)).length;
    const cornerPages = [...floorPages.map((sl) => sl.figureHtml), drawn.svg, lifted.svg];
    check('floors: a number does not cover a corner of the site', cornerPages.every((h) => cornersOn(h).length >= 4 && badgesOf(h).length >= 1 && covered(h) === 0), cornerPages.map((h) => `${covered(h)} of ${cornersOn(h).length} under ${badgesOf(h).length}`).join('; '));
    check('floors: a tier of higher storeys is lifted over the building under it, and drawn over the town', n(lifted.svg, /<g data-exploded-tier="1">/g) === 2 && n(lifted.svg, /data-exploded-lift="1"/g) >= 2 && upper > groundEnd && groundEnd > lastStand && lastStand > 0
      && /taken apart tier by tier/.test(lifted.svg) && badgesOf(lifted.svg).map((bd) => bd.n).sort().join(' ') === '1 2 3', `${n(lifted.svg, /data-exploded-lift="1"/g)} lift lines`);
  }
  // Z. 2026-12: "can you also show the isometric plan views with 3d context? as we have in other layouts?". The town
  // round the site stands, drawn by the massing's own renderer at this drawing's scale: a building nearer the eye
  // than the tier on the ground is drawn after it, one farther before it; the town is grey, no zone's colour in it.
  {
    const ground = floors.figureHtml.slice(floors.figureHtml.indexOf('data-exploded-ground="1"'));
    const tierAt = ground.indexOf('<g data-exploded-tier="1">'), paperAt = ground.lastIndexOf('<g data-axo-paper ', tierAt), endAt = ground.indexOf(`<g data-exploded-tier="${tiers.length > 1 ? 5 : 1}">`, tierAt + 1);
    const wall = /<path d="M[^"]+Z" fill="#[0-9a-f]{6}" stroke="#8f8f8f"/g, before = (ground.slice(0, paperAt).match(wall) ?? []).length, after = (ground.slice(tierAt, endAt > 0 ? endAt : undefined).match(wall) ?? []).length;
    check('floors: the town round the site stands, at its heights: the tier on the ground is drawn among its buildings, the farther before it and the nearer after', /data-exploded-town="2"/.test(floors.figureHtml) && paperAt > 0 && tierAt > paperAt
      && before >= 2 && after >= 2 && /<g data-axo-paper transform="scale\([\d.e-]+\) translate\(-?[\d.]+,-?[\d.]+\)">/.test(ground), `${before} faces before the tier, ${after} after`);
    // (in Heron, the line model, the town is white and the key says so)
    const heronFloors = withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(site, meta2, { theme: 'heron' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    check('floors: in Heron the town is white and the key says so', (heronFloors.legend ?? []).some((e) => /^The buildings round it in white at their heights/.test(e.label)) && (floors.legend ?? []).some((e) => /^The buildings round it in grey at their heights/.test(e.label)));
    check('floors: the lifted tier is drawn over the town, and the town is grey: no colour but the site\'s line', endAt > ground.indexOf('data-exploded-north-plate') && ground.indexOf('data-exploded-north-plate') > tierAt
      && !/<path d="M[^"]+Z" fill="#(?!([0-9a-f]{2})\1\1")[0-9a-f]{6}"/.test(ground.slice(0, paperAt)) && !/fill="#ffffff" fill-rule="evenodd" stroke="#8f8f8f"/.test(ground)
      && (floors.legend ?? []).some((e) => /^The buildings round it in grey at their heights/.test(e.label)));
  }
  // (the north point is kept within the drawing: on a site that fronts the street north of it north points down the
  // page, and the arrow with its letter is raised by what would run past the drawing's foot. A review found its plate cut by it)
  {
    const northFront = { ...site, frontages: [null, null, 'TEST ST', null] } as unknown as FeasibilityBundle, stN = feasibilityStudy(northFront), svgN = explodedFloors(northFront, stN, pathSun(northFront, stN, 'withinControls')!.y, { w: 210, h: 297 }, 'nf').svg;
    const plateN = /data-exploded-north-plate="1" x="[-\d.]+" y="([-\d.]+)" width="[-\d.]+" height="([-\d.]+)"/.exec(svgN), arrowN = /data-exploded-north="1" d="M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(svgN);
    check('floors: the north point is kept within the drawing where north points down the page', !!plateN && !!arrowN && Number(arrowN[2]) > Number(arrowN[1]) + 3 && Number(plateN[1]) + Number(plateN[2]) <= 297 - 16,
      `arrow from y ${arrowN?.[1]} to ${arrowN?.[2]}, plate to ${plateN ? (Number(plateN[1]) + Number(plateN[2])).toFixed(2) : '-'} of ${297 - 16}`);
  }
  // (the lots the site is made of are not ruled across it, under the scheme: a neighbour's lot is drawn, the site's own are not)
  {
    const next = { rings: [lot(15, 40, -24, 0)], numbers: ['2'] };
    const pageWith = (parcels: object[]) => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck({ ...site, parcels } as unknown as FeasibilityBundle, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml;
    const none = pageWith([]), plain = pageWith([next]), own = pageWith([next, { rings: [lot(36, 31)], numbers: ['1'] }, { rings: [lot(36, 31, 0, 31)], numbers: ['3'] }]);
    check('floors: a neighbour\'s lot is drawn in the town, the site\'s own lots are not ruled across it', plain !== none && own === plain, `${none.length}, ${plain.length} and ${own.length} letters`);
  }
  // Z. 2026-12: "is it possible to show somehow in this axonometric view the separation on all sites?". Every
  // separation the plan page measures is drawn: on the ground where the eye sees it, and where a building hides the
  // ground between the two, higher: level with the floor looked into, a dashed witness line down to the building it
  // runs to where it stands over it. What is asked is under the figure; one that holds only with a blank face is dashed.
  {
    // (a block of flats 4 m behind the site's rear boundary, at its far corner from the eye, three storeys: 10 m from
    // the scheme's rear wall, hidden behind the scheme; and a house 10 m east of the site, on the side turned to the eye)
    const rear = { ...site, context: [...site.context, neighbour(lot(14, 12, 2, 66), 9.3), neighbour(lot(14, 20, 46, 20), 6.2)] } as unknown as FeasibilityBundle;
    const rf = withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(rear, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const sepsOf = (h: string) => [...h.matchAll(/<g data-exploded-dim="separation"([^>]*)>(.*?)<\/g>/g)].map((m) => ({ raised: /data-exploded-raised="1"/.test(m[1]), lifted: /data-exploded-lifted="1"/.test(m[1]), status: /data-separation="(clear|blank|short)"/.exec(m[1])?.[1], svg: m[2], m: Number(/>([\d.]+) m<\/text>/.exec(m[2])?.[1]), asked: /data-exploded-asked="1"[^>]*>min (\d+) m</.exec(m[2])?.[1] }));
    const seps = sepsOf(rf.figureHtml), back = seps.find((e) => e.raised);
    check('floors: a separation behind the scheme is drawn level with the floor looked into, what is asked under its figure, dashed where it holds only with a blank face', !!back && near(back.m, 10, 0.3) && back.asked === '12' && back.status === 'blank'
      && /stroke-dasharray="1\.1 0\.7"/.test(back.svg) && /<path data-exploded-witness="1"/.test(back.svg), JSON.stringify(seps.map((e) => [e.m, e.status, e.raised])));
    check('floors: a separation the eye sees on the ground is drawn there; the key says both', seps.some((e) => !e.raised && e.asked === '12' && e.status === 'clear' && !/stroke-dasharray/.test(e.svg)) && seps.length === sepsOf(floors.figureHtml).length + 2
      && (rf.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /^Building separation: the distance to each building that faces it over its line, what is asked \(ADG 3F-1\) under it; dashed where it holds only with one face blank\. Where a building hides it on the ground it is drawn higher/.test(e.label)),
      `${seps.length} of ${sepsOf(floors.figureHtml).length} + 2: ${JSON.stringify(seps.map((e) => [e.m, e.status, e.raised]))}`);
    // (and the key keys the dashed line, one face blank, only on a page that draws one: a house 30 m east of the
    // site, past where a face must be blank, has its separation clear, and the page's key says nothing of blank faces)
    const far = { ...site, context: [neighbour(lot(14, 20, 54, 20), 6.2)] } as unknown as FeasibilityBundle;
    const ff = withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(far, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const saysBlank = (sl: typeof rf) => (sl.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /dashed where it holds only with one face blank/.test(e.label));
    const blanks = (sl: typeof rf) => sepsOf(sl.figureHtml).filter((e) => e.status === 'blank').length;
    const keyDashed = (sl: typeof rf) => (sl.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /stroke-dasharray/.test(e.swatch));
    check('floors: the key says a separation is dashed, one face blank, only where one is drawn so', blanks(rf) >= 1 && saysBlank(rf) && keyDashed(rf) && sepsOf(ff.figureHtml).length >= 1 && blanks(ff) === 0 && !saysBlank(ff) && !keyDashed(ff)
      && (ff.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /^Building separation: the distance to each building that faces it over its line, what is asked \(ADG 3F-1\) under it(?:\.|$)/.test(e.label)),
      `${blanks(rf)} blank of ${sepsOf(rf.figureHtml).length}, said ${saysBlank(rf)}; ${blanks(ff)} blank of ${sepsOf(ff.figureHtml).length}, said ${saysBlank(ff)}: ${JSON.stringify(sepsOf(ff.figureHtml).map((e) => [e.m, e.status]))}`);
    // (as on the plan page: a separation that holds and runs on through a nearer building, itself dimensioned, is
    // left off; the same one beside that building's line, not through it, is drawn)
    const stR = feasibilityStudy(rear), psR = pathSun(rear, stR, 'withinControls')!;
    const real = psR.separation.map((r) => ({ ...r.today, index: r.index })), east = real.find((g) => g.status === 'clear')!;
    const ux = (east.b.x - east.a.x) / east.distanceM, uy = (east.b.y - east.a.y) / east.distanceM;
    const beyond = (off: number) => ({ ...east, distanceM: east.distanceM + 6, a: { x: east.a.x - uy * off, y: east.a.y + ux * off }, b: { x: east.b.x + ux * 6 - uy * off, y: east.b.y + uy * 6 + ux * off } });
    const count = (ss: typeof real) => explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'thr', ss).dims.separation;
    // (a figure has no halo to keep a line off its letters — "no white outline for text" — so where one lies on a
    // tier's wall the wall's storey rules stop short of it, as a lift line does. A separation that runs along a wall,
    // 0.6 m off it, has its figure on the wall: a rule under it is broken about the figure; on a page with no figure
    // on a wall every rule runs whole)
    {
      const along = { ...east, distanceM: Math.hypot(0.6, 18), status: 'short' as const, a: { x: east.a.x, y: east.a.y - 6 }, b: { x: east.a.x + 0.6, y: east.a.y + 12 } };
      const ruled = explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'rl', [along]).svg;
      const rulesOf = (h: string) => (h.match(/data-exploded-rule="1" d="[^"]*"/g) ?? []).map((r) => [...r.matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((m) => m.slice(1, 5).map(Number)));
      // (the middle of the figure's letters: its matrix sets it, its line a little over its dimension's)
      const figMid = [...sepsOf(ruled).map((e) => e.svg).join('').matchAll(/<text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*>[\d.]+ m</g)].map((m) => { const [, , c, dd, e, f] = m[1].split(' ').map(Number), up = Number(m[2]) - 0.8; return [e + c * up, f + dd * up]; });
      const off = ([px, py]: number[], [x1, y1, x2, y2]: number[]) => { const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = l2 ? Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2)) : 0; return Math.hypot(px - x1 - (x2 - x1) * t, py - y1 - (y2 - y1) * t); };
      const broken = rulesOf(ruled).filter((r) => r.length === 2), gapAt = broken.map((r) => [(r[0][2] + r[1][0]) / 2, (r[0][3] + r[1][1]) / 2]);
      check('floors: a wall\'s storey rules stop short of a figure that lies on the wall', rulesOf(rf.figureHtml).length >= 4 && rulesOf(rf.figureHtml).every((r) => r.length === 1) && figMid.length === 1 && broken.length >= 1
        && gapAt.every((g) => Math.hypot(g[0] - figMid[0][0], g[1] - figMid[0][1]) < 6) && rulesOf(ruled).flat().every((sg) => off(figMid[0], sg) > 0.4),
        `${broken.length} of ${rulesOf(ruled).length} rules broken, ${gapAt.map((g) => Math.hypot(g[0] - figMid[0][0], g[1] - figMid[0][1]).toFixed(1)).join(' ')} mm from the figure; nearest rule ${Math.min(...rulesOf(ruled).flat().map((sg) => off(figMid[0] ?? [0, 0], sg))).toFixed(2)} mm`);
    }
    check('floors: a separation that holds and runs on through a nearer building, itself dimensioned, is left off, as on the plan', count(real) === seps.length && count([...real, beyond(0)]) === count(real) && count([...real, beyond(5)]) === count(real) + 1,
      `${count(real)} of ${seps.length}; through ${count([...real, beyond(0)])}, beside ${count([...real, beyond(5)])}`);
    // (nor does it matter where along its wall the nearer building is dimensioned: one to another building, 5 m along
    // from the nearer one's line and running on through that building, is left off as well; one that falls short is not.
    // A review found 16.4 m, holding, drawn across a building that stood 8.3 m away)
    const other = real.find((g) => g.index !== east.index)!.index, across = { ...beyond(5), index: other };
    check('floors: a separation that holds and runs through a nearer dimensioned building is left off wherever along its wall that one is dimensioned', count([...real, across]) === count(real) && count([...real, { ...across, status: 'short' as const }]) === count(real) + 1,
      `through ${count([...real, across])} of ${count(real)}; short ${count([...real, { ...across, status: 'short' as const }])}`);
    // (whatever order they come in, the shortest being placed first; and one that falls short is never left off so)
    check('floors: the one running through is left off in whatever order they come, and one that falls short is never left off so', count([beyond(0), ...real]) === count(real) && count([...real, { ...beyond(0), status: 'short' as const }]) === count(real) + 1,
      `first ${count([beyond(0), ...real])} of ${count(real)}; short ${count([...real, { ...beyond(0), status: 'short' as const }])}`);
    // (one that ends in a building lower than the floor looked into, the ground it crosses hidden in that building,
    // is drawn level with its roof and ends on it: no dashed line down)
    const onRoof = sepsOf(explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'thr', [...real, beyond(5)]).svg).find((e) => near(e.m, east.distanceM + 6, 0.06));
    check('floors: a separation hidden on the ground by a building lower than the floor looked into is drawn level with its roof, no dashed line down', !!onRoof && onRoof.raised && !onRoof.lifted && !/data-exploded-witness/.test(onRoof.svg),
      JSON.stringify(onRoof ? [onRoof.m, onRoof.status, onRoof.raised, /data-exploded-witness/.test(onRoof.svg)] : null));
    // (the key says a separation is drawn higher only on a page that draws one so; and of one measured from a lifted tier only there)
    const tallPage = withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck({ ...site, context: [...site.context, neighbour(lot(9, 20, -9.5, 32), 30)] } as unknown as FeasibilityBundle, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const keyOf = (sl: typeof rf) => (sl.legend ?? []).find((e) => /data-separation-key/.test(e.swatch))?.label ?? '';
    const keyed = [...d.slides.filter((sl) => isTestPage(sl.id, 'floors') && /data-exploded="1"/.test(sl.figureHtml)), rf, tallPage];
    check('floors: the key says a separation is drawn higher, or at a lifted tier, only on a page that draws one so', keyed.every((sl) => /it is drawn higher/.test(keyOf(sl)) === sepsOf(sl.figureHtml).some((e) => e.raised)
      && /One measured from a lifted tier is drawn at that tier/.test(keyOf(sl)) === sepsOf(sl.figureHtml).some((e) => e.lifted)) && sepsOf(tallPage.figureHtml).some((e) => e.lifted) && sepsOf(rf.figureHtml).some((e) => e.raised),
      keyed.map((sl) => `${sl.id.replace(/^\d+_/, '')}:${sepsOf(sl.figureHtml).map((e) => `${e.raised ? 'r' : ''}${e.lifted ? 'l' : ''}-`).join('')}`).join(' '));
    // (nothing of the town stands under a dimension: a tree in the middle of the separation drawn on the ground
    // east of the scheme is left out, and the page is as it was; the same tree by the street is drawn)
    const mid = { x: (east.a.x + east.b.x) / 2, y: (east.a.y + east.b.y) / 2 }, treeAt = (x: number, yy: number) => ({ ...rear, trees: [{ lon: x0 + x * dLon, lat: y0 + yy * dLat, canopyM: 6, source: 'aerial' }] }) as unknown as FeasibilityBundle;
    const pageOf = (bb: FeasibilityBundle) => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(bb, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml;
    check('floors: a tree under a dimension is left out of the town, one clear of them is drawn', pageOf(treeAt(18 + mid.x, 31 + mid.y)) === rf.figureHtml && pageOf(treeAt(40, -3)) !== rf.figureHtml, `tree at ${(18 + mid.x).toFixed(1)}, ${(31 + mid.y).toFixed(1)}`);
    // (a tier is lifted clear of a separation drawn behind the tier under it: a block 22 m behind the scheme has the
    // tier over it lifted higher than it is with nothing to clear)
    const deep = { ...site, context: [...site.context, neighbour(lot(14, 12, 2, 78), 9.3)] } as unknown as FeasibilityBundle, stD = feasibilityStudy(deep), psD = pathSun(deep, stD, 'withinControls')!;
    const liftOf = (ss: typeof real) => { const m = /<path data-exploded-lift="1" d="M[^,]+,([-\d.]+)L[^,]+,([-\d.]+)/.exec(explodedFloors(deep, stD, psD.y, { w: 210, h: 297 }, 'deep', ss).svg); return m ? Math.abs(Number(m[1]) - Number(m[2])) : 0; };
    const withSeps = liftOf(psD.separation.map((r) => ({ ...r.today, index: r.index }))), without = liftOf([]);
    check('floors: a tier is lifted clear of a separation drawn behind the tier under it', without > 0 && withSeps > without + 2, `${withSeps.toFixed(1)} mm against ${without.toFixed(1)} mm`);
    // A review of the round found one left off whole where no place for its figure read clean: a tall block close
    // behind the scheme, on the side turned from the eye. The ground between the two is hidden, the block's roof
    // is over the floor looked into, and the line at that floor is shorter than its figure: past its far end the
    // figure would be in the block, past its near one over the floor. It is drawn all the same, its figure where
    // it can be set: a separation that falls short is the one the page is for.
    const tall = { ...site, context: [...site.context, neighbour(lot(9, 20, -9.5, 32), 30)] } as unknown as FeasibilityBundle;
    const stT = feasibilityStudy(tall), psT = pathSun(tall, stT, 'withinControls')!, toBlock = psT.separation.map((r) => ({ ...r.today, index: r.index })).find((r) => r.index === tall.context.length - 1)!;
    const lenT = Math.hypot(toBlock.b.x - toBlock.a.x, toBlock.b.y - toBlock.a.y), uT = { x: (toBlock.b.x - toBlock.a.x) / lenT, y: (toBlock.b.y - toBlock.a.y) / lenT }, lowT = psT.y.tiers[0];
    const close = (gap: number) => [{ ...toBlock, a: { x: toBlock.b.x - uT.x * gap, y: toBlock.b.y - uT.y * gap }, distanceM: gap, status: 'short' as const, band: { ...toBlock.band, from: lowT.from, to: lowT.to, between: 12 } }];
    // (and a block that stands over the tier's cut between the eye and the scheme, east of it at the street: the
    // ground between the two and the line at the tier's cut are both behind it. Its separation is drawn level with
    // its roof, a dashed line down to the tier. A review found it left off whole)
    const front = { ...site, context: [neighbour(lot(14, 20, 46, -10), 30)] } as unknown as FeasibilityBundle;
    const stF = feasibilityStudy(front), psF = pathSun(front, stF, 'withinControls')!, lowF = psF.y.tiers[0];
    const fromGround = psF.separation.map((r) => ({ ...r.today, index: r.index, band: { ...r.today.band, from: lowF.from, to: lowF.to } }));
    const overCut = explodedFloors(front, stF, psF.y, { w: 210, h: 297 }, 'front', fromGround), fseps = sepsOf(overCut.svg), n = (h: string, re: RegExp) => (h.match(re) ?? []).length;
    check('floors: a separation to a block that stands over the tier\'s cut and hides the line there is drawn level with the block\'s roof, a dashed line down to the tier', fromGround.length === 1 && overCut.dims.separation === 1 && fseps.length === 1
      && fseps[0].raised && !fseps[0].lifted && n(fseps[0].svg, /<path data-exploded-witness="1"/g) === 1, `${overCut.dims.separation} drawn of ${fromGround.length}: ${JSON.stringify(fseps.map((e) => [e.m, e.status, e.raised, e.lifted, n(e.svg, /data-exploded-witness/g)]))}`);
    const sT = [5, 3.5].map((gap) => ({ gap, drawn: explodedFloors(tall, stT, psT.y, { w: 210, h: 297 }, 'tall', close(gap)) })).map(({ gap, drawn }) => ({ gap, n: drawn.dims.separation, seps: sepsOf(drawn.svg) }));
    check('floors: a separation that falls short to a tall block close behind the scheme is drawn all the same, its figure where it can be set', sT.every((e) => e.n === 1 && e.seps.length === 1 && e.seps[0].raised && e.seps[0].status === 'short' && near(e.seps[0].m, e.gap, 0.06) && e.seps[0].asked === '12' && !/stroke-dasharray="1\.1 0\.7"/.test(e.seps[0].svg)),
      JSON.stringify(sT.map((e) => [e.gap, e.n, e.seps.map((q) => [q.m, q.status, q.raised])])));
    // (one measured from a lifted tier is drawn at that tier: told apart from one raised because a building hides it,
    // which is raised over the foot of its own tier)
    const up = psR.y.tiers[1], hi = up ? { ...east, band: { ...east.band, from: up.from, to: up.to } } : east;
    const drawnUp = explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'up', [hi]), sU = sepsOf(drawnUp.svg);
    check('floors: a separation measured from a lifted tier is drawn at that tier and told apart from one raised over a building', !!up && sU.length === 1 && sU[0].lifted && drawnUp.dims.lifted === 1 && drawnUp.dims.separation === 1
      && !sU[0].raised && drawnUp.dims.raised === 0 && /<path data-exploded-witness="1"/.test(sU[0].svg) && explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'dn', real).dims.lifted === 0,
      `${JSON.stringify(sU.map((e) => [e.m, e.raised, e.lifted]))}, lifted ${drawnUp.dims.lifted}, raised ${drawnUp.dims.raised}`);
    // (a number gives way to the dimensions: none of their lines runs under a ring)
    const dimsAt = floors.figureHtml.indexOf('<g data-exploded-dims="1">'), rings = badgesOf(floors.figureHtml);
    const dimSegs = [...floors.figureHtml.slice(dimsAt, floors.figureHtml.indexOf('data-exploded-badge', dimsAt)).matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((m) => m.slice(1, 5).map(Number));
    const underRing = dimSegs.filter(([x1, y1, x2, y2]) => Array.from({ length: 41 }, (_, i) => i / 40).some((f) => rings.some((bd) => Math.hypot(x1 + (x2 - x1) * f - bd.x, y1 + (y2 - y1) * f - bd.y) < bd.r)));
    check('floors: a number gives way to the dimensions: none of their lines runs under a ring', dimsAt > 0 && rings.length >= 2 && dimSegs.length >= 6 && underRing.length === 0, `${underRing.length} of ${dimSegs.length} lines under ${rings.length} rings`);
    // (a figure is its letters alone. Z. 2026-12, of the white halo each stood in: "no white outline for text")
    const figs = [...rf.figureHtml.matchAll(/<text data-exploded-(?:lying|asked)="1"[^>]*>/g)].map((m) => m[0]);
    const haloed = figs.filter((f) => /stroke=|paint-order/.test(f));
    check('floors: a dimension\'s figure is its letters alone, with no white outline; nothing on the drawing is drawn in one', figs.length >= 4 && haloed.length === 0 && !/paint-order/.test(rf.figureHtml.slice(rf.figureHtml.indexOf('data-exploded="1"')))
      && d.slides.filter((sl) => isTestPage(sl.id, 'floors')).map((sl) => sl.figureHtml).every((h) => !/<text data-exploded-(?:lying|asked)="1"[^>]*(?:stroke=|paint-order)/.test(h)), `${haloed.length} of ${figs.length} figures outlined`);
  }
  {
    const plan = d.slides[at];
    check('floors: the plan page keeps the plan in its neighbourhood, the floor in the building, and points to the floors', /data-plan-floor="1"/.test(plan.figureHtml) && !/data-exploded/.test(plan.figureHtml) && !/data-floor-sketch/.test(plan.figureHtml)
      && /Its floors are on page \d+, its shadow is on page \d+/.test(plan.sources ?? ''), (plan.sources ?? '').slice(-160));
  }
  check('floors: with no unit library they are the diagram, a slot an apartment', !/data-floor-library|data-unit-type|<use /.test(floors.figureHtml) && !(floors.legend ?? []).some((e) => /data-library-key/.test(e.swatch))
    && /^A diagram of how each plate could be planned/.test(floors.sources ?? ''));
  // Z. 2026-12, of the floors drawn as coloured slots: "are you able to create units inside using this library?"
  // (the office's unit type sheets). A library read by scripts/unit_library/import_units.py plans a floor with its
  // own types, each at its own size, and the exploded isometric draws each apartment as its type's plan. The
  // library here is made up (test/fixtures/unit-library.json): three plain types 8 m deep, a corner type, and two
  // entries no reader should take.
  {
    const FIXTURE = fileURLToPath(new URL('./fixtures/unit-library.json', import.meta.url));
    const lib = withEnv('UNIT_LIBRARY', FIXTURE, () => unitLibrary());
    check('library: read from the file UNIT_LIBRARY names; an entry whose number or paths are not a number and paths is refused', !!lib && lib.units.map((u) => u.id).join(' ') === 'T1.1A T1.2A T1.3A T1.2C', lib?.units.map((u) => u.id).join(' ') ?? 'none');
    check('library: none where UNIT_LIBRARY says 0, or names a file that is not there', withEnv('UNIT_LIBRARY', '0', () => unitLibrary()) === null && withEnv('UNIT_LIBRARY', join(tmpdir(), 'no-such-library.json'), () => unitLibrary()) === null);
    if (lib) {
      const two = unitFor(lib, 'two', 8.2), deep = unitFor(lib, 'two', 20), shallow = unitFor(lib, 'two', 7.3);
      check('library: a row takes the type that stands between two neighbours, drawn out or pressed a little to its depth and no more', two?.unit.id === 'T1.2A' && near(two.sy, 8.2 / 8, 1e-9)
        && deep?.unit.id === 'T1.2A' && deep.sy === UNIT_FIT.draw && shallow?.unit.id === 'T1.2A' && near(shallow.sy * unitReach(shallow.unit), 7.3, 1e-9) && unitFor(lib, 'two', 7.1) === null && unitFor(lib, 'four', 8.2) === null,
        `${two?.sy} ${deep?.sy} ${shallow?.sy}`);
    }
    const dl = withEnv('UNIT_LIBRARY', FIXTURE, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(site, meta2, { theme: 'canary' })));
    const lf = dl.slides.find((sl) => /_within_controls_floors$/.test(sl.id))!, lp = dl.slides.find((sl) => /_within_controls_plan_and_separation$/.test(sl.id))!;
    const lv = [...lf.figureHtml.matchAll(/<g data-exploded-floor="(\d+)" data-floor-library="1" clip-path=[\s\S]*?<\/g>/g)];
    // (Z. 2026-12, of floors whose apartments stood at the middle of a plate left open: "missing unit", "missing",
    // "its not aligned". A floor planned from the library holds what fills its plate, each row from end to end; where
    // that is not the study's count, its row of the table gives both.)
    const namedL = floorTable(lf.figureHtml).map((row) => /^(\d+)(?:, the study about (\d+))?$/.exec(row[4])).filter((m): m is RegExpExecArray => !!m).map((m) => ({ n: Number(m[1]), study: Number(m[2] ?? m[1]) }));
    // (a type in the page's markup: its place in the set, not the number its sheet gives it)
    const tk = (uid: string) => `t${(lib?.units.findIndex((u) => u.id === uid) ?? -1) + 1}`;
    const saidL = namedL.map((nm) => nm.n);
    const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
    check('library floors: each tier planned with the library, as many apartments as its row of the table says, each a type of the library set as its plan', lv.length === 2 && namedL.map((nm) => nm.study).join(' ') === said.join(' ')
      && lv.every((m, i) => count(m[0], /data-exploded-unit="/g) === saidL[i] && count(m[0], /data-unit-type="t[1-4]"/g) === saidL[i] && count(m[0], /<use href="#unit-/g) === saidL[i]),
      `${lv.length} floors: ${lv.map((m) => `${count(m[0], /data-unit-type=/g)}/${count(m[0], /data-exploded-unit="/g)}`).join(' ')} of ${saidL.join(' ')}`);
    const uses = [...lf.figureHtml.matchAll(/<use href="#(unit-[\w-]+)" transform="matrix\(([^)]*)\)"\/>/g)];
    const syms = [...lf.figureHtml.matchAll(/<g id="(unit-[\w-]+)" data-unit-symbol="([^"]+)">/g)];
    check('library floors: a type is drawn once, in its own metres, and set where each apartment of it stands', syms.length >= 2 && new Set(syms.map((m) => m[1])).size === syms.length
      && uses.length === saidL.reduce((a, v) => a + v, 0) && uses.every((m) => syms.some((sm) => sm[1] === m[1]) && m[2].split(' ').length === 6 && m[2].split(' ').every((v) => Number.isFinite(Number(v)))),
      `${syms.map((m) => m[2]).join(' ')}, ${uses.length} set`);
    // (a floor's apartments are drawn row by row, each row from one end to the other: a corner type is a row's first or its last)
    const rowsOf = lv.map((m) => [...m[0].matchAll(/data-unit-type="([^"]+)"/g)].map((x) => x[1]));
    const atEnds = (row: string[]) => { const at = row.flatMap((t, i) => (t === tk('T1.2C') ? [i] : [])), n = row.length; return at.length > 0 && Array.from({ length: n - 1 }, (_, k) => k).some((k) => at.every((i) => i === 0 || i === n - 1 || i === k || i === k + 1)); };
    check('library floors: a corner type stands at an end of a row, never between two neighbours, and a refused entry is nowhere', rowsOf.every(atEnds) && !/T9|<script|alert/.test(lf.figureHtml), rowsOf.map((row) => row.join(' ')).join(' | '));
    check('library floors: an apartment\'s ground is the tint of its bedrooms, what stays on its floor in line over it', new RegExp(`data-exploded-unit="two" data-unit-type="${tk('T1.2A')}"[^>]*? fill="#[0-9a-f]{6}"/>`).test(lf.figureHtml) && !/data-exploded-unit="two"[^>]*? fill="#ffd400"/.test(lf.figureHtml)
      && new RegExp(`data-unit-symbol="${tk('T1.2A')}">(<path d="[^"]*" fill="none" stroke="#[0-9a-f]{6}" stroke-width="[\\d.]+"/>){2}</g>`).test(lf.figureHtml));
    // Z. 2026-12, of the library's plans laid flat on each tier's floor, with two cut-away axonometrics beside them:
    // "it has to be a bit more complicated than drawing on slab. Make it really axonometric spaces". A tier's top
    // storey is cut over its floor and looked into: a unit's walls stand to the cut with black tops, its joinery and
    // furniture stand as blocks, and what is nearer the eye is drawn over what is further.
    {
      const stoodFloors = [...lf.figureHtml.matchAll(/<g data-exploded-stood="(\d+)" clip-path="url\(#[\w-]+-s\)">/g)];
      const set = [...lf.figureHtml.matchAll(/<use data-unit-stood="([^"]+)" href="#(unit-[\w-]+)" x="-?[\d.]+" y="-?[\d.]+"\/>/g)];
      const solid = [...lf.figureHtml.matchAll(/<g id="(unit-[\w-]+)" data-unit-solid="([^"]+)"><g stroke="#111111" stroke-width="[\d.]+" stroke-linejoin="round">/g)];
      check('axonometric floors: on each floor what stands is set after the floor, each apartment\'s walls and furniture drawn for the way it is turned', stoodFloors.length === 2
        && set.length === saidL.reduce((a, v) => a + v, 0) && set.every((m) => solid.some((sd) => sd[1] === m[2] && sd[2] === m[1])) && solid.length >= 2 && solid.length <= set.length
        && lf.figureHtml.indexOf('data-exploded-stood=') > lf.figureHtml.indexOf('data-exploded-floor='), `${stoodFloors.length} floors, ${set.length} set of ${solid.length} drawn`);
      check('axonometric floors: the key and the sources say the storey is cut, and that its heights are indicative', (lf.legend ?? []).some((e) => new RegExp(`where the floor is cut, ${UNIT_CUT_M} m over it`).test(e.label)) && (lf.legend ?? []).some((e) => /cut open over a typical floor: the floor sits in it/.test(e.label))
        && new RegExp(`Each tier is cut ${UNIT_CUT_M} m over a typical floor; heights are indicative\\.`).test(lf.sources ?? ''));
      // Z. 2026-12, of a floor drawn on top of its tier: "this should sit in volume". The tier's own walls run up to
      // the cut round the floor: its skin's inner faces behind what stands on the floor, its near walls and the cut
      // top of the skin over it.
      {
        const order = ['data-exploded-floor="', 'data-exploded-skin="', 'data-exploded-stood="', 'data-exploded-cut="'].map((a) => lf.figureHtml.indexOf(a));
        check('axonometric floors: a floor sits in its tier, inside the tier\'s walls cut with its own: the skin behind what stands, the near walls and the cut top over it', order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))
          && count(lf.figureHtml, /<g data-exploded-cut="\d+">/g) === 2 && count(lf.figureHtml, /<path data-exploded-top="1" d="M[^"]+" fill="#111111"/g) === 2, order.join(' '));
      }
      check('axonometric floors: the floors without a library stay flat on their tiers', !/data-exploded-stood|data-unit-solid/.test(floors.figureHtml) && (floors.legend ?? []).every((e) => !/cut open/.test(e.label)));
      const t12 = lib?.units.find((u) => u.id === 'T1.2A');
      if (t12) {
        // (the made-up two-bedroom: a wall along its corridor and one along its facade, a table between them)
        const on = unitFloor(t12);
        check('axonometric unit: its doors and what is not a thing\'s outline stay on the floor, its table does not', /^M1,0\.2L1,1\.1/.test(on.lines) && on.rest === 'M6.6,0.2L6.6,2.6L9,2.6', `${on.lines.slice(0, 30)} | ${on.rest}`);
        const seenDown = unitSolids(t12, { ux: 1, uy: 0.5, vx: -1, vy: 0.5, up: 1 }), seenUp = unitSolids(t12, { ux: -1, uy: -0.5, vx: 1, vy: -0.5, up: 1 });
        // (what is drawn, in its order: w a wall's face, B a block, T the walls' cut tops)
        const run = (svg: string) => [...svg.replace(/<g stroke-width="[\d.]+">.*?<\/g>/g, 'B').matchAll(/B|<path d="[^"]*" fill="#(?:ffffff|e4e4e4)"\/>|<path d="[^"]*" fill="#111111" fill-rule="evenodd"\/>/g)].map((m) => (m[0] === 'B' ? 'B' : /evenodd/.test(m[0]) ? 'T' : 'w')).join('');
        // (a leg and a wall's end that do not meet on the page may be drawn in either order)
        const inOrder = (seq: string) => /^w[Bw]*Bw{2,3}T$/.test(seq) && seq.replace(/[^B]/g, '').length === 5 && seq.replace(/[^w]/g, '').length === 4;
        check('axonometric unit: two faces of each wall are turned to the eye; the further wall, then the table (its four legs, its top) before the nearer wall, the cut tops last', inOrder(run(seenDown)) && inOrder(run(seenUp)), `${run(seenDown)} ${run(seenUp)}`);
        // (Z. 2026-12: "are you able to make internal wall thinner so the units are more visible". The made-up walls
        // are 0.2 m thick: the one along the corridor keeps its face on the module's edge and is worn from within,
        // the one along the facade is worn about its middle, each to 0.2 m less twice WALL_THIN.party.)
        const thinTo = 0.2 - 2 * WALL_THIN.party, mid = 7.9;
        const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number), firstFace = (svg: string) => numbers(/^<g [^>]*><path d="([^"]+)"/.exec(svg)?.[1] ?? '');
        const are = (got: number[], want: number[]) => got.length === want.length && got.every((v, i) => near(v, want[i], 0.011));
        const down = (x: number, yy: number, z: number) => [x - yy, (x + yy) / 2 - z], up2 = (x: number, yy: number, z: number) => [yy - x, -(x + yy) / 2 - z];
        check('axonometric unit: turned about, the wall that was nearer is the further and drawn first', are(firstFace(seenDown), [...down(9, thinTo, 0), ...down(0, thinTo, 0), ...down(0, thinTo, UNIT_CUT_M), ...down(9, thinTo, UNIT_CUT_M)])
          && are(firstFace(seenUp), [...up2(0, mid - thinTo / 2, 0), ...up2(9, mid - thinTo / 2, 0), ...up2(9, mid - thinTo / 2, UNIT_CUT_M), ...up2(0, mid - thinTo / 2, UNIT_CUT_M)]), seenUp.slice(0, 120));
        // (Z. 2026-12, of furniture drawn as blocks: "is it possible to draw couple more, or better furniture there?" A
        // table is its top on four legs, low where no chair stands at it.)
        const parts = [...seenDown.matchAll(/<g stroke-width="[\d.]+">((?:<path d="[^"]*" fill="#(?:ffffff|dcdcdc)"\/>)+)<\/g>/g)].map((m) => m[1]), tableTop = parts[parts.length - 1] ?? '';
        const low = FURNITURE_M.lowTable, at = (x: number, yy: number) => `${+(x - yy).toFixed(2)},${+((x + yy) / 2 - low).toFixed(2)}`;
        check('axonometric unit: its table is a top on four legs, low where no chair stands at it', parts.length === 5 && parts.every((pt) => (pt.match(/<path /g) ?? []).length === 3)
          && tableTop.includes(`M${at(1, 5)}L${at(2.6, 5)}L${at(2.6, 5.9)}L${at(1, 5.9)}Z`), tableTop.slice(0, 200));
        const topsDown = numbers(/<path d="([^"]+)" fill="#111111" fill-rule="evenodd"\/>/.exec(seenDown)?.[1] ?? '');
        check('axonometric unit: the walls\' tops are their plan, as thin as it is drawn, carried up to the cut', are(topsDown.slice(0, 8), [...down(0, 0, UNIT_CUT_M), ...down(9, 0, UNIT_CUT_M), ...down(9, thinTo, UNIT_CUT_M), ...down(0, thinTo, UNIT_CUT_M)])
          && are(topsDown.slice(8), [...down(0, mid - thinTo / 2, UNIT_CUT_M), ...down(9, mid - thinTo / 2, UNIT_CUT_M), ...down(9, mid + thinTo / 2, UNIT_CUT_M), ...down(0, mid + thinTo / 2, UNIT_CUT_M)]), seenDown.slice(-200));
        // (a party wall on the module's side, a corridor's wall inside it, and a partition that runs into the party wall)
        {
          const walled: LibraryUnit = { id: 'W1.2A', beds: 'two', inner: 28, outer: 0, w: 5, d: 6, box: [-0.125, 0, 5, 6], aspect: 'single',
            walls: 'M-0.125,0L0.125,0L0.125,6L-0.125,6Z M-0.125,0L5,0L5,0.25L-0.125,0.25Z M0.125,3L4,3L4,3.1L0.125,3.1Z', lines: '', fit: '', fur: '' };
          const flat = unitSolids(walled, { ux: 1, uy: 0, vx: 0, vy: 1, up: 0 }), plan = /<path d="([^"]+)" fill="#111111" fill-rule="evenodd"\/>/.exec(flat)?.[1] ?? '';
          const pts = numbers(plan), xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1), has = (vs: number[], v: number) => vs.some((x) => near(x, v, 0.0051));
          const T = WALL_THIN, party = 0.25 - 2 * T.party;
          check('thin walls: a party wall is drawn thin about its middle, a corridor\'s wall from within (its face stays on the module\'s edge), a partition finer still; the partition runs on to the party wall\'s new face',
            (plan.match(/M/g) ?? []).length === 1 && near(Math.min(...xs), -party / 2, 0.0051) && has(xs, party / 2) && near(Math.max(...xs), 5, 1e-9) && near(Math.min(...ys), 0, 1e-9) && has(ys, party)
            && has(ys, 3 + T.partition) && has(ys, 3.1 - T.partition) && has(xs, 4 - T.partition) && near(Math.max(...ys), 6 - T.party, 0.0051) && !has(xs, 0.125) && !has(ys, 0.25), plan);
        }
        const box = boxSolids([[[0, 0], [2, 0], [2, 2], [0, 2]]], { ux: 1, uy: 0.5, vx: -1, vy: 0.5, up: 1 }, '#ffffff');
        check('axonometric unit: a plain box stands as a wall does, to the cut, under the top it is given', (box.match(/<path /g) ?? []).length === 3 && /M2,1L0,2L0,0\.8L2,-0\.2Z/.test(box) && /fill="#ffffff" fill-rule="evenodd"/.test(box), box.slice(0, 240));
      }
    }
    // (Z. 2026-12: "remove the office name from templates. dont mention the office"; and of the page's note, "simplify
    // this. remove the mension of adaptable units or libraries"; and of the types' numbers written beside each floor and
    // in the table, "remove this names. dont mension the plan library i gave you": a floor's apartments are told by
    // their kinds, and no type's number is on the page, in its key or in its markup)
    const saysL = `${lf.narrative} ${lf.sources} ${(lf.legend ?? []).map((e) => e.label).join(' ')} ${lf.figureHtml.replace(/<[^>]*>/g, ' ')}`;
    const allL = `${saysL} ${lf.figureHtml} ${lf.textHtml} ${(lf.legend ?? []).map((e) => e.swatch).join(' ')}`;
    check('library floors: the table tells a floor\'s apartments by their kinds; no type\'s number is on the page or in its markup; the page says nothing of an office, a library, a type or an adaptable one', floorTable(lf.figureHtml).length === 2
      && floorTable(lf.figureHtml).every((row) => /^(?:<span class="ybed"><svg class="yb"[^>]*>(?:<rect [^>]*\/>)+<\/svg>\d+ × (?:studio|\d bed)<\/span>)+$/.test(row[5])) && !/T1\.\d[A-Z]/.test(allL) && /data-unit-type="t\d"/.test(lf.figureHtml)
      && (lf.legend ?? []).some((e) => /data-library-key/.test(e.swatch) && /^A typical apartment: its walls standing/.test(e.label)) && (lf.legend ?? []).some((e) => /cut open over a typical floor/.test(e.label))
      && /apartments, [^.]*bed\.$/.test(lf.narrative ?? '') && /^How each plate could be planned with typical apartments, as near/.test(lf.sources ?? '') && !/\boffice\b|librar|adaptable|\btypes?\b/i.test(saysL) && /Not a design\./.test(lf.sources ?? '')
      && (lf.sources ?? '').length < 420, `${lf.narrative} | ${(lf.sources ?? '').length} letters | ${floorTable(lf.figureHtml).map((row) => row[5].replace(/<[^>]*>/g, ' ').trim()).join(' / ')}`);
    // Z. 2026-12: "for canary, I want the inside furniture to have colour too. the colour of the type of the flat ...
    // colourfull inside as we had it everywhere else". What stands in an apartment is in its kind's colour, a side
    // turned from the light a shade deeper; its walls stay white. The key and the table show a kind so: its floor's
    // tint, a block of its colour on it. The other styles keep what stands white.
    {
      const stoodIn = (h: string, uid: string) => [...h.matchAll(new RegExp(`<g id="unit-[\\w-]+" data-unit-solid="${tk(uid)}">([\\s\\S]*?)</g></g>`, 'g'))].map((m) => m[1]).join('');
      const fillsOf = (h: string) => new Set([...h.matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
      const lfF = withEnv('UNIT_LIBRARY', FIXTURE, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(site, meta2, { theme: 'flamingo' }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      const two = fillsOf(stoodIn(lf.figureHtml, 'T1.2A')), one = fillsOf(stoodIn(lf.figureHtml, 'T1.1A')), plain = fillsOf(stoodIn(lfF.figureHtml, 'T1.2A'));
      check('canary floors: what stands in an apartment is in the colour of its kind, a shaded side a shade deeper, its walls white; the other styles keep it white', two.has('#ffd400') && two.has(shadeHex('#ffd400', 0.8)) && two.has('#ffffff') && !two.has('#dcdcdc')
        && one.has('#7f9fd9') && one.has(shadeHex('#7f9fd9', 0.8)) && !one.has('#ffd400') && plain.size >= 2 && [...plain].every((c) => /^#(?:ffffff|e4e4e4|dcdcdc|111111)$/.test(c)), `two ${[...two].join(' ')} | one ${[...one].join(' ')} | flamingo ${[...plain].join(' ')}`);
      const keyOf = (sl: typeof lf) => (sl.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch));
      check('canary floors: the key and the table show a kind as it is drawn, a block of its colour on its floor\'s tint, and the key says so; the other styles show the tint alone', keyOf(lf).length >= 2 && keyOf(lf).every((e) => /<rect data-bed-key="(\w+)"[^>]*\/><rect data-bed-stood="\1"[^>]* fill="#[0-9a-f]{6}"/.test(e.swatch))
        && /<rect data-bed-key="two"[^>]*\/><rect data-bed-stood="two"[^>]* fill="#ffd400"/.test(keyOf(lf).map((e) => e.swatch).join('')) && floorTable(lf.figureHtml).every((row) => /data-bed-stood=/.test(row[5]))
        && (lf.legend ?? []).some((e) => /data-library-key/.test(e.swatch) && /standing in it, in the colour of its kind/.test(e.label)) && keyOf(lfF).length >= 2 && !/data-bed-stood/.test(keyOf(lfF).map((e) => e.swatch).join('') + lfF.figureHtml)
        && !(lfF.legend ?? []).some((e) => /in the colour of its kind/.test(e.label)), keyOf(lf).map((e) => (e.swatch.match(/data-bed-\w+="\w+"/g) ?? []).join(' ')).join(' | '));
    }
    // Z. 2026-12, marking the ground of the floors page: "add DIMS". The lowest tier's setbacks are dimensioned on
    // the ground, square from its walls to the site's boundary, in metres; the key says what is measured.
    {
      const dimsL = [...lf.figureHtml.matchAll(/<g data-exploded-dim="(setback)"><path [^>]*\/><path [^>]*\/><text [^>]*>([\d.]+) m<\/text><\/g>/g)];
      check('floors: the lowest tier\'s setbacks are dimensioned on the ground, in metres; the key and the sources say what is measured', count(lf.figureHtml, /<g data-exploded-dims="1">/g) === 1 && dimsL.length >= 2
        && dimsL.every((m) => m[1] === 'setback' && Math.abs(Number(m[2]) - 6) < 0.6) && (lf.legend ?? []).some((e) => /data-dim-key/.test(e.swatch) && /^A setback, metres: from the lowest tier's wall to the site's boundary/.test(e.label))
        && /Setbacks and distances are scaled off this plan/.test(lf.sources ?? ''), dimsL.map((m) => `${m[1]} ${m[2]}`).join(', '));
      // Z. 2026-12: "the dims number should be isometric too. not only rotated, by tilted". A figure lies on the ground:
      // its line along its dimension as the eye sees it, its uprights along the ground square to it; it is not mirrored,
      // it reads from the left, and a letter keeps its area.
      const lyingL = [...lf.figureHtml.matchAll(/<g data-exploded-dim="[a-z]+">.*?<text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)"/g)].map((m) => m[1].split(' ').map(Number));
      check('floors: a dimension\'s figure lies on the ground, sheared as the ground is, not turned and no more', lyingL.length === dimsL.length && !/<g data-exploded-dim="[a-z]+">(?:(?!<\/g>).)*rotate\(/.test(lf.figureHtml)
        && lyingL.every(([a, b, c, d]) => a > 0 && near(a * d - b * c, 1, 0.01) && Math.abs(a * c + b * d) > 0.05), lyingL.map((m) => m.slice(0, 4).join(' ')).join(' | '));
      // (the made-up types draw a blank wall along their facades: a floor of them has no window. Their corner type
      // draws nothing along the side it is open on: that side was left bare, and is now a loggia's, with its
      // balustrade — Z. 2026-12: "lodgias have balustrades all around")
      const bare = count(lf.figureHtml, /<path data-skin-balustrade="1"/g);
      check('floors: a floor whose types draw no window has no glass; a side a type leaves open has a balustrade; the page claims no lot, kerb or adaptable type', !/data-skin-(glass|sill|back)|data-exploded-street/.test(lf.figureHtml)
        && bare >= 1 && (lf.legend ?? []).some((e) => /data-skin-key/.test(e.swatch)) && !(lf.legend ?? []).some((e) => /lots|kerbs/.test(e.label)) && !/adaptable/.test(lf.sources ?? ''), `${bare} balustrades`);
    }
    // Z. 2026-12: "add windows to the top visible floor or openings if there is and lodgia"; of the first of them,
    // "window sill is missing" and "lodgias dont have glass"; "dont use these adaptable units there"; and, marking
    // the ground, "add context". A type's own facade says where the outer wall of its floor is open: a window where
    // it is glazed, on a sill with the glass over it; a loggia where a balustrade runs, open over a solid balustrade (of one
    // first drawn as a rail on posts: "the balustrade there should be solid") and no glass.
    // The types here are made up: a two-bedroom with a wall, a window and a loggia along its facade; a corner type
    // drawn round the end of a corridor; and an adaptable type that would fit a row best.
    {
      const ticks = Array.from({ length: 95 }, (_, i) => { const x = (5.12 + i * 0.04).toFixed(2); return `M${x},7.95L${x},8`; }).join(' ');
      const glazed: LibraryUnit = { id: 'G1.2A', beds: 'two', inner: 65, outer: 8, w: 9, d: 8, box: [0, 0, 9, 8], aspect: 'single',
        walls: 'M0,0L9,0L9,0.2L0,0.2Z M0,0L0.1,0L0.1,8L0,8Z M8.9,0L9,0L9,8L8.9,8Z M0,7.8L2,7.8L2,8L0,8Z M4.9,7.6L5.1,7.6L5.1,8L4.9,8Z M5,6.3L9,6.3L9,6.5L5,6.5Z',
        lines: `M1,0.2L1,1.1 M2,7.9L4.9,7.9 M2,7.95L4.9,7.95 ${ticks}`, fit: 'M6.6,0.2L6.6,2.6L9,2.6', fur: 'M1,4L3,4L3,6L1,6Z' };
      const turning: LibraryUnit = { id: 'G1.2C', beds: 'two', inner: 70, outer: 8, w: 10, d: 9.6, box: [0, 0, 10, 9.6], aspect: 'corner', open: ['left'],
        walls: 'M0,0L3,0L3,0.2L0,0.2Z M2.9,0L3.1,0L3.1,1.7L2.9,1.7Z M3,1.6L10,1.6L10,1.8L3,1.8Z M9.9,1.6L10,1.6L10,9.6L9.9,9.6Z M0,9.4L10,9.4L10,9.6L0,9.6Z M0,0L0.2,0L0.2,3L0,3Z M0,6L0.2,6L0.2,9.6L0,9.6Z',
        lines: 'M4,1.8L4,2.7 M0.05,3L0.05,6 M0.1,3L0.1,6', fit: 'M6.6,1.8L6.6,4.2L9,4.2', fur: 'M1,6L3,6L3,8L1,8Z' };
      const adaptable: LibraryUnit = { ...glazed, id: 'G1.2D', d: 8.2, box: [0, 0, 9, 8.2], adaptable: true };
      const kindAt = (codes: number[], t: number, len: number) => codes[Math.floor((t / len) * codes.length)];
      const facade = unitSkin(glazed, [0, 8], [9, 8], [0, -1], 180), side = unitSkin(glazed, [0, 0], [0, 8], [1, 0], 160), entry = unitSkin(glazed, [0, 0], [9, 0], [0, 1], 180);
      check('unit skin: a type\'s facade is read as it draws it: wall where its wall stands, window where it is glazed, loggia where a balustrade runs', kindAt(facade, 1, 9) === SKIN.wall && kindAt(facade, 3.5, 9) === SKIN.window
        && kindAt(facade, 5, 9) === SKIN.wall && kindAt(facade, 7, 9) === SKIN.loggia && kindAt(facade, 8.97, 9) === SKIN.wall, [1, 3.5, 5, 7, 8.97].map((t) => kindAt(facade, t, 9)).join(' '));
      check('unit skin: the side a type has a neighbour on and its corridor\'s side are wall where they are a building\'s outside', side.every((c) => c === SKIN.wall) && entry.every((c) => c === SKIN.wall));
      const openSide = unitSkin(turning, [0, 0], [0, 9.6], [1, 0], 192);
      check('unit skin: a corner type is read along the side it is open on', kindAt(openSide, 1, 9.6) === SKIN.wall && kindAt(openSide, 4.5, 9.6) === SKIN.window && kindAt(openSide, 8, 9.6) === SKIN.wall, [1, 4.5, 8].map((t) => kindAt(openSide, t, 9.6)).join(' '));
      // Z. 2026-12, of a balcony at a tier's corner shut along its end by the wall its type draws toward a neighbour:
      // "can you draw the lodgia all around?". A type draws the balustrade its balcony has toward a neighbour as it
      // draws the one on its facade, a row of ticks: there the side is the loggia's. And it says how deep its balcony
      // is, for the side beside it to be opened as far where the balcony stands at a corner of the building.
      {
        const endRail = Array.from({ length: 33 }, (_, i) => { const yy = (6.6 + i * 0.04).toFixed(2); return `M8.95,${yy}L9,${yy}`; }).join(' ');
        const ended: LibraryUnit = { ...glazed, id: 'G1.2E', walls: glazed.walls.replace('M8.9,0L9,0L9,8L8.9,8Z', 'M8.9,0L9,0L9,6.5L8.9,6.5Z'), lines: `${glazed.lines} ${endRail}` };
        const end = unitSkin(ended, [9, 0], [9, 8], [-1, 0], 160), few = unitSkin({ ...ended, lines: `${glazed.lines} M8.95,7L9,7 M8.95,7.2L9,7.2` }, [9, 0], [9, 8], [-1, 0], 160);
        check('unit skin: on a side a type has a neighbour on, its balcony\'s end is a loggia\'s where it draws the balustrade there, and wall where it draws none', ended.walls !== glazed.walls && kindAt(end, 3, 8) === SKIN.wall && kindAt(end, 6.4, 8) === SKIN.wall
          && kindAt(end, 7.2, 8) === SKIN.loggia && few.every((c) => c === SKIN.wall), `${[3, 6.4, 7.2].map((t) => kindAt(end, t, 8)).join(' ')}; with two ticks ${[...new Set(few)].join(' ')}`);
        const deep = new Array<number>(180).fill(0);
        unitSkin(glazed, [0, 8], [9, 8], [0, -1], 180, undefined, undefined, undefined, deep);
        check('unit skin: a type says how deep its balcony is, to the wall of the room behind it', near(kindAt(deep, 7, 9), 1.5, 0.11) && kindAt(deep, 1, 9) === 0 && kindAt(deep, 3.5, 9) === 0, [7, 1, 3.5].map((t) => kindAt(deep, t, 9)).join(' '));
      }
      // Z. 2026-12: "lodgias have balustrades all around". A balcony that stands out past its type's rooms leaves a
      // ledge before them: the stretch is open at the building's line (a loggia's, with its balustrade), and the type
      // says how far back its glass stands, so that the window is drawn standing there.
      {
        const rail = Array.from({ length: 95 }, (_, i) => { const x = (5.12 + i * 0.04).toFixed(2); return `M${x},8.55L${x},8.6`; }).join(' ');
        const ledge: LibraryUnit = { ...glazed, id: 'G1.2L', box: [0, 0, 9, 8.6], walls: 'M0,0L9,0L9,0.2L0,0.2Z M0,0L0.1,0L0.1,8L0,8Z M8.9,0L9,0L9,8.6L8.9,8.6Z M0,7.8L2,7.8L2,8L0,8Z M4.9,7.6L5.1,7.6L5.1,8.6L4.9,8.6Z',
          lines: `M2,7.9L4.9,7.9 M2,7.95L4.9,7.95 ${rail}` };
        const back = new Array<number>(180).fill(0), codes = unitSkin(ledge, [0, 8.6], [9, 8.6], [0, -1], 180, undefined, undefined, back);
        // (a door's leaf is one line: no glass)
        const leaf = new Array<number>(180).fill(0);
        unitSkin({ ...ledge, lines: `M2,7.9L4.9,7.9 ${rail}` }, [0, 8.6], [9, 8.6], [0, -1], 180, undefined, undefined, leaf);
        check('unit skin: where a type\'s rooms stand back behind a ledge the stretch is open, and the type says how far back its glass stands', kindAt(codes, 3.5, 9) === SKIN.open && near(kindAt(back, 3.5, 9), 0.675, 0.03)
          && kindAt(codes, 1, 9) === SKIN.open && kindAt(back, 1, 9) === 0 && kindAt(codes, 7, 9) === SKIN.loggia && kindAt(back, 7, 9) === 0 && leaf.every((o) => o === 0), `${kindAt(codes, 3.5, 9)}@${kindAt(back, 3.5, 9)} ${kindAt(codes, 1, 9)} ${kindAt(codes, 7, 9)}`);
      }
      // Z. 2026-12, of wall ends drawn with every rebate of a door's frame: "some walls are to complex, too detailed
      // and complicated, try to simplify them please". What stands is drawn plain.
      {
        const pts = (r: [number, number][]) => r.map((q) => q.map((c) => +c.toFixed(3)).join(',')).join(' ');
        const rebated = plainRing([[0, 0], [3, 0], [3, 0.03], [3.03, 0.03], [3.03, 0.07], [3, 0.07], [3, 0.1], [0, 0.1]]);
        check('plain walls: the rebates of a frame at a wall\'s end are taken out, the wall where it was', rebated.length === 4 && rebated.every(([x, y]) => (near(x, 0, 1e-9) || near(x, 3, 0.031)) && (near(y, 0, 1e-9) || near(y, 0.1, 1e-9))), pts(rebated));
        const nibbed = plainRing([[0, 0], [0.3, 0], [0.3, 0.3], [0.2, 0.3], [0.2, 0.45], [0.11, 0.45], [0.11, 0.3], [0, 0.3]]);
        const tee: [number, number][] = [[0, 0], [4, 0], [4, 0.2], [2.09, 0.2], [2.09, 2.2], [2, 2.2], [2, 0.2], [0, 0.2]];
        check('plain walls: a nib on a column is taken out; a partition as thin, as long as a wall, stays', nibbed.length === 4 && nibbed.every(([x, y]) => (near(x, 0, 1e-9) || near(x, 0.3, 1e-9)) && (near(y, 0, 1e-9) || near(y, 0.3, 1e-9)))
          && pts(plainRing(tee)) === pts(tee), `${pts(nibbed)} | ${plainRing(tee).length}`);
        const round = (rad: number, n = 16): [number, number][] => Array.from({ length: n }, (_, i) => [2 + rad * Math.cos((i / n) * 2 * Math.PI), 2 + rad * Math.sin((i / n) * 2 * Math.PI)]);
        check('plain walls: a round thing keeps its chords, however short', plainRing(round(0.2)).length === 16 && 2 * 0.2 * Math.sin(Math.PI / 16) < WALL_PLAIN.step);
        // (a frame's post, 5 cm square, beside a wall; a round table)
        const posted: LibraryUnit = { id: 'P1.2A', beds: 'two', inner: 60, outer: 0, w: 4, d: 4, box: [0, 0, 4, 4], aspect: 'single',
          walls: 'M0,0L4,0L4,0.2L0,0.2Z M2,1L2.05,1L2.05,1.05L2,1.05Z', lines: '', fit: '', fur: `M${round(0.5).map((q) => q.map((c) => c.toFixed(3)).join(',')).join('L')}Z` };
        const stood = unitSolids(posted, { ux: 1, uy: 0.5, vx: -1, vy: 0.5, up: 1 });
        const tableParts = [...stood.matchAll(/<g stroke-width="[\d.]+">((?:<path d="[^"]*" fill="#(?:ffffff|dcdcdc)"\/>)+)<\/g>/g)].map((m) => m[1]), table = tableParts[tableParts.length - 1] ?? '';
        const wallFaces = (stood.replace(/<g stroke-width="[\d.]+">.*?<\/g>/g, '').match(/fill="#(?:ffffff|e4e4e4)"\/>/g) ?? []).length;
        check('plain walls: a frame\'s post is not drawn; a round table is its foot, its pedestal and its top, the top two faces (the lit and the shaded) under its round', wallFaces <= 2 && tableParts.length === 3
          && (table.match(/<path /g) ?? []).length === 3 && /fill="#dcdcdc"/.test(table), `${wallFaces} wall faces, ${tableParts.length} parts, ${(table.match(/<path /g) ?? []).length} of the top`);
      }
      // Z. 2026-12, marking a floor whose furniture stood as blocks: "chairs are missing", "couches are not nice
      // enough", "3d toilet?"; "is it possible to draw couple more, or better furniture there?". A thing is read from
      // its plan symbol and stands as the parts a thing of its kind has. The symbols here are made up, drawn as a
      // plan draws them: a chair as four strokes and the line of its back, at a table; a sofa as its outline, the line
      // of its back and of each arm; a bed with its two pillows; a rug; a toilet's pan, round at one end.
      {
        const seg = (x0: number, yy0: number, x1: number, yy1: number): Shape => ({ pts: [[x0, yy0], [x1, yy1]], closed: false });
        const rect = (x0: number, yy0: number, x1: number, yy1: number): Shape => ({ pts: [[x0, yy0], [x1, yy0], [x1, yy1], [x0, yy1]], closed: true });
        const chair = [seg(5, 5, 5.4, 5), seg(5.4, 5, 5.4, 5.4), seg(5.4, 5.4, 5, 5.4), seg(5, 5.4, 5, 5), seg(5, 5.05, 5.4, 5.05)];
        const joined = stitch(chair);
        check('furniture: the strokes of a plan symbol are joined into its outline, the line within it left a line', joined.filter((sh) => sh.closed).length === 1 && joined.filter((sh) => sh.closed)[0].pts.length === 4 && joined.filter((sh) => !sh.closed).length === 1, joined.map((sh) => `${sh.closed ? 'outline' : 'line'} ${sh.pts.length}`).join(', '));
        const drawn = stitch([...chair, rect(4.6, 5.5, 5.8, 6.3), rect(1, 4, 2.8, 4.9), seg(1, 4.29, 2.8, 4.29), seg(1.15, 4.29, 1.15, 4.9), seg(2.65, 4.29, 2.65, 4.9),
          rect(4, 1, 5.6, 3), rect(4.1, 1.1, 4.75, 1.5), rect(4.85, 1.1, 5.5, 1.5), rect(1, 1, 3.4, 2.6)]);
        const pan: Shape = { pts: [[7, 1], [7.37, 1], ...[-60, -30, 0, 30, 60].map((dg): [number, number] => [7.37 + 0.18 * Math.cos((dg * Math.PI) / 180), 1.18 + 0.18 * Math.sin((dg * Math.PI) / 180)]), [7.37, 1.36], [7, 1.36]], closed: true };
        const read = furnish([...drawn.filter((sh) => sh.closed).map((sh) => ({ ring: sh.pts, of: 'fur' as const })), { ring: pan.pts, of: 'fit' as const }], drawn.filter((sh) => !sh.closed).map((sh) => ({ ...sh, of: 'fur' as const })), UNIT_CUT_M);
        const F = FURNITURE_M, of = (kind: string) => read.blocks.filter((bl) => bl.kind === kind), tops = (kind: string) => of(kind).map((bl) => bl.h).sort((a, c) => a - c).join(' ');
        check('furniture: a chair is a seat on four legs and a back; the table it stands at is as high as a table one sits at, a top on four legs', of('chair').length === 2 && of('chair').some((bl) => bl.legs?.length === 4 && bl.h === F.seat && near(bl.z0, F.seat - F.seatSlab, 1e-9))
          && of('chair').some((bl) => bl.h === F.chairBack && bl.z0 === F.seat) && of('table').length === 5 && of('table').filter((bl) => bl.h === F.table).length === 1 && of('table').filter((bl) => near(bl.h, F.table - F.top, 1e-9) && bl.z0 === 0).length === 4, `chair ${tops('chair')} | table ${tops('table')}`);
        check('furniture: a sofa is its back, its two arms and its seat between them, a seam between its cushions', of('sofa').length === 4 && tops('sofa') === [F.cushion, F.sofaArm, F.sofaArm, F.sofaBack].join(' ')
          && of('sofa').find((bl) => bl.h === F.cushion)!.marks.length === 1, tops('sofa'));
        check('furniture: a bed is its base, its mattress, its two pillows and a bedhead where the pillows are', of('bed').length === 5 && tops('bed') === [F.bedBase, F.mattress, F.pillow, F.pillow, F.bedhead].join(' ')
          && of('bed').find((bl) => bl.h === F.bedhead)!.ring.every(([, yy]) => yy <= 1.07), tops('bed'));
        check('furniture: a toilet is a pan; a rug stays on the floor', of('toilet').length === 1 && of('toilet')[0].h === F.pan && read.floor.some((sh) => sh.closed && sh.pts.length === 4 && sh.pts.some(([x, yy]) => near(x, 3.4, 1e-9) && near(yy, 2.6, 1e-9)))
          && !read.blocks.some((bl) => bl.ring.some(([x, yy]) => near(x, 3.4, 1e-9) && near(yy, 2.6, 1e-9))), `${of('toilet').length} pan, ${read.floor.length} on the floor, kinds ${[...new Set(read.blocks.map((bl) => bl.kind))].join(' ')}`);
        // (a bath drawn narrow, 1.5 by 0.575 m, its bowl's corners rounded off: a bath, not a robe, though the rounding
        // runs as hangers do; and a robe, a rail of hangers and no bowl, as tall as the floor is cut)
        const bowl: [number, number][] = [[10.2, 1.06], [11.4, 1.06], [11.5, 1.16], [11.5, 1.41], [11.4, 1.51], [10.2, 1.51], [10.1, 1.41], [10.1, 1.16]];
        const hung = [0, 1, 2, 3].map((i) => seg(13.1 + i * 0.2, 1.1, 13.25 + i * 0.2, 1.45));
        const wet = furnish([{ ring: rect(10, 1, 11.6, 1.575).pts, of: 'fit' }, { ring: bowl, of: 'fit' }, { ring: rect(13, 1, 14, 1.6).pts, of: 'fit' }], hung.map((sh) => ({ ...sh, of: 'fit' as const })), UNIT_CUT_M);
        const wetOf = (kind: string) => wet.blocks.filter((bl) => bl.kind === kind);
        check('furniture: a bath is its bowl, drawn narrow or not, and stands as a bath; a robe, hangers on a rail and no bowl, stands to the cut', wetOf('bath').length === 1 && wetOf('bath')[0].h === F.bath && wetOf('bath')[0].ring.some(([x]) => near(x, 10, 1e-9))
          && wetOf('robe').length === 1 && wetOf('robe')[0].h === UNIT_CUT_M && wetOf('robe')[0].ring.some(([x]) => near(x, 13, 1e-9)), wet.blocks.map((bl) => `${bl.kind} ${bl.h}`).join(', '));
      }
      // (of a floor first planned with such a type set in its row as any other, a strip of floor beside the corridor at three of its four corners)
      const nt = unitNotch(turning), ground = unitGround(turning), plainCorner = lib?.units.find((u) => u.id === 'T1.2C');
      check('unit notch: a corner type drawn round a corridor\'s end holds the corridor\'s last stretch in its module, and its own ground leaves it out', !!nt && near(nt.x0, 3.1, 0.11) && nt.x1 === 10 && near(nt.d, 1.6, 0.1)
        && ground.length === 6 && ground.some(([gx, gy]) => near(gx, nt.x0, 1e-9) && near(gy, nt.d, 1e-9)) && unitNotch(glazed) === null && unitGround(glazed).length === 4 && !!plainCorner && unitNotch(plainCorner) === null, JSON.stringify(nt));
      const made = { source: 'made up', units: [glazed, turning, adaptable] };
      check('library: an adaptable type is not a typical floor\'s (Z.: "dont use these adaptable units there")', unitFor(made, 'two', 8.2)?.unit.id === 'G1.2A' && unitFor({ source: 'made up', units: [adaptable] }, 'two', 8.2) === null);
      check('library: a type may be asked for by what it is, and by how far short of a depth it may stand', unitFor(made, 'two', 9.8, { aspect: 'corner', only: (u) => !!unitNotch(u) })?.unit.id === 'G1.2C'
        && unitFor(made, 'two', 9.8, { aspect: 'corner', only: (u) => !unitNotch(u) }) === null && unitFor(made, 'two', 12.8, { aspect: 'corner' })?.unit.id === 'G1.2C' && unitFor(made, 'two', 12.8, { aspect: 'corner', short: UNIT_SHORT_M }) === null);
      const dirG = mkdtempSync(join(tmpdir(), 'unit-library-'));
      try {
        const file = join(dirG, 'units.json');
        writeFileSync(file, JSON.stringify({ source: 'made up', units: [...(lib?.units ?? []).filter((u) => u.id === 'T1.1A' || u.id === 'T1.3A'), glazed, turning, adaptable] }));
        // (the same site in a town: a lot next door, a kerb and a named street along its south side)
        // (and, far past what was drawn of a town at first, 20 to 32 m round the site: a lot and a building 44 m north of it; the drawing has the page's whole width since its tiers' names left it, and is larger)
        const town = { ...site, context: [...site.context, neighbour(lot(12, 12, 10, 106), 6)], parcels: [{ rings: [lot(15, 40, -24, 0)], numbers: ['2'] }, { rings: [lot(20, 24, 6, 100)], numbers: ['9'] }], kerbs: [{ coords: [[x0 - 40 * dLon, y0 - 8 * dLat], [x0 + 110 * dLon, y0 - 8 * dLat]], from: 'typical' }],
          roads: [{ coords: [[x0 - 40 * dLon, y0 - 14 * dLat], [x0 + 110 * dLon, y0 - 14 * dLat]], name: 'TEST STREET', hierarchy: 4 }] } as unknown as FeasibilityBundle;
        const gf = withEnv('UNIT_LIBRARY', file, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(town, meta2, { theme: 'canary' }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
        const glass = count(gf.figureHtml, /data-skin-glass="1"/g), sills = count(gf.figureHtml, /data-skin-sill="1"/g), rails = [...gf.figureHtml.matchAll(/<path data-skin-balustrade="1"[^>]*>/g)];
        check('floors: a window stands on its sill with its glass over it; a loggia has a solid balustrade and no glass', glass >= 2 && sills === glass && rails.length >= 2 && rails.every((m) => / fill="#(?:ffffff|e4e4e4|ececec)"/.test(m[0]) && !/fill-opacity/.test(m[0])), `${glass} glass, ${sills} sills, ${rails.length} rails`);
        // (Z. 2026-12: "can you draw the lodgia all around?". The made-up two-bedroom has its balcony at an end of its
        // facade, 1.5 m deep, and draws its party wall on past it: where it stands at an end of the building the
        // side beside the balcony is open over the balustrade as far, and the two balustrades meet at the corner)
        const railEnds = rails.map((m) => /d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/.exec(m[0])!).map((m) => [[Number(m[1]), Number(m[2])], [Number(m[3]), Number(m[4])]]);
        const railsMet = railEnds.filter((a, i) => railEnds.some((b, j) => j !== i && a.some((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02))));
        check('floors: a balcony at a corner of the building turns it: the side beside it is open over the balustrade, and the two meet at the corner', railsMet.length >= 2, `${railsMet.length} of ${railEnds.length} balustrades meet another`);
        // (a tier's walls stand to the floor that is looked into: its top storey's rule runs along a wall's head, and
        // the wall has no line of its own there. Run up to the cut, a wall's end stood over a balustrade at a corner)
        const heads = [...gf.figureHtml.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((m) => {
          const quads = wallsOf(m[0]), rules = [...m[1].matchAll(/data-exploded-rule="1" d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)"/g)].map((r) => r.slice(1).map(Number));
          return quads.map((q) => { const mine = rules.filter((r) => Math.abs(r[0] - q[0][0]) < 0.02 && Math.abs(r[2] - q[1][0]) < 0.02); return mine.length ? Math.min(...mine.map((r) => r[1])) - q[3][1] : null; });
        }).filter((v): v is number => v !== null);
        check('floors: a tier\'s wall stands to the floor that is looked into, its top storey\'s rule along its head', heads.length >= 2 && heads.every((v) => Math.abs(v) < 0.02) && count(gf.figureHtml, /data-exploded-wall="1"/g) === wallsOf(gf.figureHtml).length, heads.map((v) => v.toFixed(2)).join(' '));
        // (Z. 2026-12, with four isometrics for references: "something like this for kingfisher", "something like this
        // for flamengo", then "flamengo or kingfisher. draw them all and then lets compare them". A manner is the
        // drawing's inks and nothing of its geometry: FEASIBILITY_FLOORS_MANNER names one for a run, and with none named,
        // or a name that is no manner's, a style's floors are drawn as they were)
        {
          const floorsOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
          // (the town above, with a building whose height is not recorded and two trees on its ground)
          const townU = { ...town, context: [...town.context, { rings: [lot(10, 10, -24, 40)], known: false }],
            trees: [{ lon: x0 - 34 * dLon, lat: y0 + 20 * dLat, canopyM: 6, source: 'aerial' }, { lon: x0 + 52 * dLon, lat: y0 + 20 * dLat, canopyM: 5, source: 'aerial' }] } as unknown as FeasibilityBundle;
          // (a manner named, `plain`, or none: the style's own)
          const deckIn = (m: string | undefined, b: FeasibilityBundle = townU, theme = 'kingfisher', libF: string = file, flat?: string) => withEnv('FEASIBILITY_PLAN_FLOORS', flat, () => withEnv('FEASIBILITY_FLOORS_MANNER', m, () => withEnv('UNIT_LIBRARY', libF, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(b, meta2, { theme })))));
          const inManner = (m: string | undefined) => floorsOf(deckIn(m));
          const ownDeck = deckIn('plain'), printDeck = deckIn('print'), ALL = [...FLOOR_MANNERS, ...STYLE_MANNERS];
          const own = floorsOf(ownDeck), drawn: Record<string, ReturnType<typeof floorsOf>> = { print: floorsOf(printDeck), planes: inManner('planes'), line: inManner('line'), paint: inManner('paint'),
            flamingo: inManner('flamingo'), kingfisher: inManner('kingfisher'), canary: inManner('canary') };
          // (the drawing alone, not the table beside it; what is drawn without its inks: no fill, stroke or style, none
          // of a floor's texture or a kind's chip, and no shadow on the ground, which a manner may lay or not)
          const xg = (h: string) => h.slice(Math.max(0, h.indexOf('<g data-exploded="1">')));
          // (and the town without its trees, people and traffic, where a manner keeps the style's own: the scheme, its dimensions and the town's buildings are the same)
          const dropGround = (h: string) => { const i = h.indexOf('<g data-exploded-ground="1"'); if (i < 0) return h; let depth = 0, j = i;
            for (const m of h.slice(i).matchAll(/<g\b|<\/g>/g)) { depth += m[0] === '</g>' ? -1 : 1; if (depth === 0) { j = i + m.index! + 4; break; } } return h.slice(0, i) + h.slice(j); };
          const bare = (h: string) => h.replace(/<path data-ground-texture[^>]*>|<rect data-bed-stood[^>]*>|<g(?: data-cast-shadows="tone")? opacity="0.07" fill="[^"]*"><path d="[^"]*" fill-rule="nonzero"\/><\/g>/g, '').replace(/ (?:fill|stroke)(?:-[a-z]+)?="[^"]*"| style="[^"]*"/g, '');
          const top = (h: string) => /<path data-exploded-top="1"[^>]*>/.exec(h)?.[0] ?? '';
          const grounds = (h: string, u: string) => [...h.matchAll(new RegExp(`<path data-exploded-unit="${u}"[^>]*? fill="([^"]+)"[^>]*/>(<path data-ground-texture="(\\w+)"[^>]* stroke="([^"]+)")?`, 'g'))];
          const kinds = [...new Set([...xg(own.figureHtml).matchAll(/data-exploded-unit="(\w+)"/g)].map((m) => m[1]))] as ('studio' | 'one' | 'two' | 'three' | 'four')[];
          const placed = (h: string, u: string) => count(h, new RegExp(`data-exploded-unit="${u}"`, 'g'));
          // (each kind's every floor, and only those, as the manner has it: its ground, its texture's kind and ink)
          const floorsAs = (h: string, m: string) => kinds.length >= 2 && kinds.every((u) => { const g = floorMannerNamed(m)!.ground(u), gs = grounds(h, u); return gs.length >= 1 && gs.length === placed(h, u) && gs.every((x) => x[1] === g.fill && x[3] === g.texture?.kind && x[4] === g.texture?.ink); });
          const neutral = (h: string) => [...new Set([...h.matchAll(/ (?:fill|stroke)="(#([0-9a-f]{2})\2\2)"/g)].map((m) => m[1]))].filter((c) => c !== '#ffffff');
          const firstDiff = (a: string, b: string) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `@${i}: …${a.slice(Math.max(0, i - 80), i + 80)}… was …${b.slice(Math.max(0, i - 80), i + 80)}…`; };
          // (the plain drawing's inks as they were before there were manners, pinned: its line, its cut tops, its rules, the lines on a unit's floor, its walls' faces)
          const plainPinned = (h: string) => / fill="#111111" stroke="#111111"/.test(top(h)) && /<path data-exploded-rule="1"[^>]* stroke="#9a9a9a"/.test(h) && /<path data-exploded-wall="1"[^>]* stroke="#111111"/.test(h)
            && /data-unit-symbol="[^"]*"><path [^>]*stroke="#8a8a8a"[^>]*\/><path [^>]*stroke="#3a3a3a"/.test(h) && /<g data-exploded-tier="\d+"><path [^>]*fill="#(?:ffffff|ececec)"\/>/.test(h) && !/data-ground-texture|data-cast-shadows="tone"|style="border-color/.test(h);
          const canaryOwn = floorsOf(deckIn('plain', townU, 'canary')), heronOwn = floorsOf(deckIn(undefined, townU, 'heron'));
          check('floors: named plain, a style\'s floors are drawn as the style draws them, in black line, black cut tops and grey rules; and Heron\'s, with none named', plainPinned(own.figureHtml) && plainPinned(canaryOwn.figureHtml)
            && heronOwn.figureHtml === floorsOf(deckIn('plain', townU, 'heron')).figureHtml && /their cut tops black/.test((own.legend ?? []).map((e) => e.label).join(' | ')));
          // (Z. 2026-12, the four compared: Flamingo the paint "in flamengo colours and flamengo trees and people", Kingfisher
          // the line, "use its colours", Canary the print, "dont do the blue lines and shades, but do them black so its canary")
          const styleOwn = Object.fromEntries(STYLE_MANNERS.map((t) => [t, floorsOf(deckIn(undefined, townU, t))])) as Record<string, ReturnType<typeof floorsOf>>;
          check('floors: each style draws its floors in its own manner, with none named or a name that is no manner\'s: Flamingo the paint in its colours, Kingfisher the line in its, Canary the print in black', STYLE_MANNERS.every((t) => styleOwn[t].figureHtml === floorsOf(deckIn(t, townU, t)).figureHtml && styleOwn[t].figureHtml !== floorsOf(deckIn('plain', townU, t)).figureHtml)
            && inManner('watercolour').figureHtml === drawn.kingfisher.figureHtml && JSON.stringify(inManner('watercolour').legend) === JSON.stringify(drawn.kingfisher.legend));
          // (a manner's town is a white model in its inks; with none, Kingfisher's town is its line model, its trees and
          // traffic drawn otherwise: the town is compared with its white model, KINGFISHER_3D=colour)
          const ownTown = floorsOf(kfColour(() => deckIn('plain')));
          check('floors: a manner is the drawing\'s inks: what is drawn, and where, is the same in each (the town\'s trees, people and traffic aside, where it keeps the style\'s own)', ALL.every((m) => bare(dropGround(drawn[m].figureHtml)) === bare(dropGround(own.figureHtml)) && (floorMannerNamed(m)!.town.entourage || floorMannerNamed(m)!.town.own || bare(drawn[m].figureHtml) === bare(ownTown.figureHtml))),
            [...ALL.filter((m) => bare(dropGround(drawn[m].figureHtml)) !== bare(dropGround(own.figureHtml))).map((m) => `${m} ${firstDiff(bare(dropGround(drawn[m].figureHtml)), bare(dropGround(own.figureHtml)))}`),
              ...ALL.filter((m) => !floorMannerNamed(m)!.town.entourage && !floorMannerNamed(m)!.town.own && bare(drawn[m].figureHtml) !== bare(ownTown.figureHtml)).map((m) => `${m}'s town ${firstDiff(bare(drawn[m].figureHtml), bare(ownTown.figureHtml))}`)].join('\n'));
          check('floors: a manner is the floors drawing\'s alone: every other page of the deck is as it was', ownDeck.slides.length === printDeck.slides.length && ownDeck.slides.every((sl, i) => /_floors$/.test(sl.id)
            || (printDeck.slides[i].id === sl.id && printDeck.slides[i].figureHtml === sl.figureHtml && printDeck.slides[i].textHtml === sl.textHtml && JSON.stringify(printDeck.slides[i].legend) === JSON.stringify(sl.legend))),
            ownDeck.slides.filter((sl, i) => !/_floors$/.test(sl.id) && printDeck.slides[i]?.figureHtml !== sl.figureHtml).map((sl) => sl.id).join(' '));
          const pr = xg(drawn.print.figureHtml);
          check('floors, printed: one blue line and no black or grey at all, the cut walls solid blue, each kind its floor (a two-bedroom of yellow boards, a one-bedroom of blue dots on white), the trees in blue line, the shadows laid in blue', neutral(pr).length === 0 && / fill="#2733c9" stroke="#2733c9"/.test(top(pr))
            && floorsAs(pr, 'print') && grounds(pr, 'two').every((m) => m[1] === '#ffd92e' && m[3] === 'planks') && (!kinds.includes('one') || grounds(pr, 'one').every((m) => m[1] === '#ffffff' && m[3] === 'dots' && m[4] === '#2733c9'))
            && /<circle [^>]*fill="#ffffff" stroke="#2733c9" stroke-width="0.1"\/>/.test(pr) && /<g data-cast-shadows="tone" opacity="0.07" fill="#2733c9">/.test(pr), `${neutral(pr).join(' ')} | ${kinds.map((u) => `${u}: ${grounds(pr, u).map((m) => `${m[1]} ${m[3]}`).join(', ')}`).join('; ')}`);
          const pl = xg(drawn.planes.figureHtml);
          check('floors, in planes: a black line, each kind a pale floor of its own and no texture (in the order of hue the deck\'s own colours run in), the town on a pale teal ground, its trees green in a black line, its people white in a line', / stroke="#111111"/.test(top(pl)) && / fill="#ffffff"/.test(top(pl))
            && floorsAs(pl, 'planes') && grounds(pl, 'two').every((m) => m[1] === '#ffe1b3') && !/data-ground-texture/.test(pl) && /<g data-exploded-ground="1"[\s\S]*? fill="#a9d6d2"/.test(pl) && /<rect data-exploded-north-plate="1"[^>]* fill="#a9d6d2"\/>/.test(pl)
            && /<circle [^>]*fill="#5fbf7a" stroke="#111111"/.test(pl) && /<circle [^>]* r="0.3" fill="#ffffff" stroke="#2b2b2b"/.test(pl));
          const ln = xg(drawn.line.figureHtml), lnM = floorMannerNamed('line')!, symLn = [...ln.matchAll(/<g id="[^"]*-s\d+" data-unit-solid="[^"]*">[\s\S]*?(?=<g id="|<\/defs>)/g)].map((m) => m[0]).join('');
          const fillsLn = [...ln.matchAll(/<(?!text\b)[a-z]+\b[^>]* fill="([^"]+)"/g)].map((m) => m[1]), ghosts = [...ln.matchAll(/<path [^>]*stroke="#b9bec9" stroke-width="0.12"[^>]*>/g)].map((m) => m[0]); // (the buildings' outlines: the traffic's are finer, and whole)
          const lines = new Set(kinds.map((u) => lnM.stand(u)!.blockLine!)), blockLines = [...symLn.matchAll(/<g stroke="(#[0-9a-f]{6})" stroke-width=/g)].map((m) => m[1]).filter((c) => c !== lnM.edge);
          const lnParts: Record<string, boolean> = { fills: fillsLn.length > 50 && fillsLn.every((c) => c === '#ffffff' || c === 'none' || c === lnM.glass), floors: floorsAs(ln, 'line') && grounds(ln, 'two').every((m) => m[4] === '#e6a100'),
            top: / fill="#ffffff" stroke="#7ea6e8"/.test(top(ln)), stood: blockLines.length >= 1 && blockLines.every((c) => lines.has(c)),
            town: ghosts.length >= 4 && ghosts.every((e) => / stroke-dasharray="0\.18,(?:0\.42|1\.3)"/.test(e)) && ghosts.some((e) => / stroke-dasharray="0\.18,1\.3"/.test(e)) && ghosts.some((e) => / stroke-dasharray="0\.18,0\.42"/.test(e)),
            trees: /<circle [^>]*fill="#ffffff" stroke="#12a05a"/.test(ln), people: /<circle [^>]* r="0.3" fill="#ffffff" stroke="#e8322d"/.test(ln), unshaded: !/opacity="0.07"/.test(ln) };
          check('floors, in line: nothing filled but in white, the glass of a window aside; every floor stippled in the line of its kind and what stands in it in that line; the town dotted, a building not recorded more sparsely; its trees and people in line, and no shadow laid', Object.values(lnParts).every(Boolean),
            `${Object.keys(lnParts).filter((k) => !lnParts[k]).join(' ')} | ${[...new Set(fillsLn)].join(' ')} | ${ghosts.length} town outlines | block lines ${[...new Set(blockLines)].join(' ')}`);
          const pa = xg(drawn.paint.figureHtml), symPa = [...pa.matchAll(/<g id="[^"]*-s\d+" data-unit-solid="[^"]*">([\s\S]*?)(?=<g id="|<\/defs>)/g)].map((m) => m[1]);
          const outlined = [...pa.matchAll(/<path\b[^>]*>/g)].map((m) => m[0]).filter((e) => { const f = / fill="([^"]+)"/.exec(e)?.[1], s = / stroke="([^"]+)"/.exec(e)?.[1]; return !!f && f !== 'none' && !!s && s !== 'none'; });
          check('floors, painted: no face has an outline, of a wall, a sill, a balustrade, a floor or anything standing on one; the walls white on top, the facade beige, each kind its pastel floor; the town a warm grey, a building not recorded paler, its trees with no line', outlined.length === 0 && / fill="#ffffff" stroke="none"/.test(top(pa))
            && symPa.length >= 1 && symPa.every((g) => g.startsWith('<g stroke="none"') && !/ stroke="#(?:111111|000000|4b4640)"/.test(g)) && /<g data-exploded-tier="\d+"><path [^>]*fill="#(?:ecdcc7|d9c5ab)"\/>/.test(pa)
            && floorsAs(pa, 'paint') && grounds(pa, 'two').every((m) => m[1] === '#f7dc8f') && / fill="#f7f5f0"/.test(pa) && /<circle [^>]*fill="#a9cf9a" stroke="none"/.test(pa),
          `${outlined.length} outlined: ${outlined.slice(0, 2).map((e) => e.replace(/ d="[^"]*"/, '')).join(' ')}`);
          // (each style's own, on its own deck: the town's trees and people are the style's where its manner keeps them)
          const fl = xg(styleOwn.flamingo.figureHtml), flGround = fl.slice(fl.indexOf('<g data-exploded-ground="1"'));
          const flOutlined = [...dropGround(fl).matchAll(/<path\b[^>]*>/g)].map((m) => m[0]).filter((e) => { const f = / fill="([^"]+)"/.exec(e)?.[1], s = / stroke="([^"]+)"/.exec(e)?.[1]; return !!f && f !== 'none' && !!s && s !== 'none'; });
          // (Z. 2026-12, of two illustrated towns: "keep there outlines, just not black": every face outlined in its navy, nothing in black or its people's near-black)
          const flStrokes = new Set([...fl.matchAll(/ stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
          const flParts: Record<string, boolean> = { outline: flOutlined.length >= 20 && flOutlined.every((e) => e.includes(' stroke="#3b4f8a"')), top: / fill="#ffffff" stroke="#3b4f8a"/.test(top(fl)),
            black: !['#000000', '#111111', '#1c1c1c', '#23262c'].some((c) => flStrokes.has(c)), facade: new RegExp(`<g data-exploded-tier="\\d+"><path [^>]*fill="(?:${floorMannerNamed('flamingo')!.outer.lit}|${floorMannerNamed('flamingo')!.outer.shade})"/>`).test(fl),
            floors: floorsAs(fl, 'flamingo') && grounds(fl, 'two').every((m) => m[1] === '#f5ddb7'), trees: / fill="#167d7f"/.test(flGround) && !/<circle [^>]*fill="#79d2b9"/.test(fl), people: / stroke="#3b4f8a"/.test(flGround) && /<path data-vehicle-patch/.test(flGround),
            site: fl.includes('stroke="#e8705a"'), ground: /<rect data-exploded-north-plate="1"[^>]* fill="#f9f5e4"\/>/.test(fl) };
          check('floors, Flamingo\'s own: the painting in its colours, every face outlined in its navy and nothing black; the facade its peach, each kind\'s floor a pale cut of its colour, the site its coral; in the town its own flat teal trees and its people and traffic in its navy line, on its cream ground', Object.values(flParts).every(Boolean),
            `${Object.keys(flParts).filter((k) => !flParts[k]).join(' ')} | ${flOutlined.length} outlined: ${flOutlined.filter((e) => !e.includes(' stroke="#3b4f8a"')).slice(0, 2).map((e) => e.replace(/ d="[^"]*"/, '')).join(' ')} | strokes ${[...flStrokes].join(' ')}`);
          // (Flamingo's two-colour massing and its busy ground, its massings', on its floors page too, its town's buildings left
          // neutral: Z. 2026-12, "incorporate those changes into yeild sheets to = the neighbours stay neutral though". The
          // tiers in two colours, a half cut of the massing's peach and its rose, each wall's storeys ruled in a darker cut of
          // it; the streets coloured on their footpaths with yellow slips, the open ground scattered, the lots fenced at
          // 1:500; the neighbours in the painting's pale grey, none of the massings' mixed colours; keyed. FLAMINGO_GROUND=plain
          // leaves the ground as the painting had it; Canary's floors have none of it.)
          const fbSheet = styleOwn.flamingo, fbAll = xg(fbSheet.figureHtml), fbTown = fbAll.slice(fbAll.indexOf('<g data-exploded-ground="1"')), fbM = floorMannerNamed('flamingo')!, fbLit = fbM.outer.lit, fbTurned = fbM.outer.shade;
          const fbTiers = [...fbAll.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].map((m) => m[1]).join('');
          const fbRuled = new Set([...fbAll.matchAll(/<path data-exploded-rule="1"[^>]* stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
          const fbPlain = withEnv('FLAMINGO_GROUND', 'plain', () => floorsOf(deckIn(undefined, townU, 'flamingo'))), fbCanary = styleOwn.canary.figureHtml;
          const fbParts: Record<string, boolean> = {
            walls: fbLit === '#f4cabe' && fbTurned === duoShade(fbLit, { drop: 0.12 }) && fbTiers.includes(`fill="${fbLit}"`) && fbTiers.includes(`fill="${fbTurned}"`),
            rules: fbRuled.has(axoShade(fbLit, 0.72)) && fbRuled.has(axoShade(fbTurned, 0.72)),
            streets: /<path data-footpaths /.test(fbTown) && fbTown.includes(`fill="${DUO_GROUND.road}"`) && fbTown.includes(`stroke="${DUO_GROUND.kerb}"`) && new RegExp(`<path data-road-dashes [^>]*fill="${DUO_GROUND.dash}" stroke="#3b4f8a"`).test(fbTown),
            ground: /<g data-busy-ground>/.test(fbTown) && /data-tufts|data-hill|data-bush/.test(fbTown) && /<path data-fences /.test(fbTown),
            neutral: !DUO_TOWN.some((c) => [c, duoShade(c), duoRoof(c)].some((f) => fbTown.includes(`fill="${f}"`))) && fbTown.includes(`fill="${fbM.town.tone!.shade}"`), // the neighbours' faces mixed from the town fill toward the tone's shade, none of the massing's coloured town
            key: (fbSheet.legend ?? []).some((e) => /^Hills, bushes, grass, fences and animals: drawn for the picture/.test(e.label) && e.swatch.includes('#3b4f8a') && !e.swatch.includes('#23262c'))
              && (fbSheet.legend ?? []).some((e) => e.swatch.includes('data-tier-key') && e.swatch.includes(fbLit) && e.swatch.includes(fbTurned) && /the wall turned from the light in a deeper second colour/.test(e.label)),
            plain: !/data-busy-ground|data-footpaths/.test(fbPlain.figureHtml) && !fbPlain.figureHtml.includes(`fill="${DUO_GROUND.road}"`) && !(fbPlain.legend ?? []).some((e) => /^Hills, bushes/.test(e.label)) && fbPlain.figureHtml.includes(`fill="${fbTurned}"`),
            canary: !/data-busy-ground|data-footpaths/.test(fbCanary) && !fbCanary.includes(`fill="${DUO_GROUND.road}"`),
          };
          check('floors, Flamingo\'s own: its massings\' two colours on its tiers and their busy ground under its town, its neighbours neutral; none of the ground under FLAMINGO_GROUND=plain or on Canary\'s', Object.values(fbParts).every(Boolean), Object.keys(fbParts).filter((k) => !fbParts[k]).join(' '));
          // (Kingfisher's: "for kingfisher use a bit thicker lines and no black. every line there should follow the pallete":
          // every ink of the drawing, its key, its table's chips and its plate one of Kingfisher's own, its template's or its
          // salmon, none of its near-black navy or its greys; and every line, dash and gap half as wide again as the line's)
          const swatchesOf = (sl: typeof own) => (sl.legend ?? []).map((e) => e.swatch).join('');
          // (the scheme's own: the key without the town and the site, which Kingfisher draws as its other 3D views do)
          const schemeSwatchesOf = (sl: typeof own) => (sl.legend ?? []).filter((e) => !e.swatch.includes('data-town-key') && e.label !== 'The site').map((e) => e.swatch).join('');
          const kfSheet = styleOwn.kingfisher, kfAll = xg(kfSheet.figureHtml), kf = dropGround(kfAll), kfGround = kfAll.slice(kfAll.indexOf('<g data-exploded-ground="1"')), kfM = floorMannerNamed('kingfisher')!, fillsKf = [...kf.matchAll(/<(?!text\b)[a-z]+\b[^>]* fill="([^"]+)"/g)].map((m) => m[1]);
          const kfTpl = TEMPLATES.find((t) => t.id === 'kingfisher')!, kfDark = new Set(['#1c1c1c', '#8a8a8a', '#56616b', '#87959d', '#365696']);
          const kfPalette = new Set([...(JSON.stringify(kfTpl).match(/#[0-9a-f]{6}\b/gi) ?? []).map((h) => h.toLowerCase()).filter((h) => !kfDark.has(h)), withTemplate('kingfisher', () => deckLook().accent), '#ffffff']);
          const kfChips = [...`${kfSheet.figureHtml}${kfSheet.textHtml}`.matchAll(/<svg class="yb"[\s\S]*?<\/svg>/g)].map((m) => m[0]).join(''), kfPlate = /<div class="abs maplabel" style="[^"]*">/.exec(kfSheet.figureHtml)?.[0] ?? '';
          const inksOf = (h: string) => [...new Set([...h.matchAll(/ (?:fill|stroke|stop-color)="(#[0-9a-fA-F]{3,8})"|(?:color|border-color|background):\s*(#[0-9a-fA-F]{3,8})/g)].map((m) => (m[1] ?? m[2]).toLowerCase()))];
          const offPalette = [...inksOf(kf), ...inksOf(schemeSwatchesOf(kfSheet)), ...inksOf(kfChips), ...inksOf(kfPlate)].filter((c) => !kfPalette.has(c));
          const widths = (h: string) => [...h.matchAll(/ stroke-(width|dasharray)="([^"]+)"/g)].map((m) => m[2].split(/[\s,]+/).map(Number));
          const offWidth = (a: string, b: string) => { const wa = widths(a), wb = widths(b); if (wa.length !== wb.length) return `${wa.length} lines against ${wb.length}`;
            const i = wa.findIndex((v, n) => v.length !== wb[n].length || v.some((x, k) => Math.abs(x - 1.5 * wb[n][k]) >= 2e-4)); return i < 0 ? '' : `line ${i}: ${wa[i].join(',')} against ${wb[i].join(',')}`; };
          const halfAgain = (a: string, b: string) => widths(a).length > 20 && offWidth(a, b) === '';
          const lnSheet = floorsOf(deckIn('line')), lnScheme = dropGround(xg(lnSheet.figureHtml));
          // (the town as Kingfisher's other 3D views draw it, "merge everything": each tree a green ring, the kerbs orange, each vehicle in a line of its own colour, the site the deck's deep blue)
          const kfPens = new Set([...kfGround.matchAll(/<g data-vehicle="[a-z]+"><path d="[^"]+" fill="#[0-9a-f]{6}" stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
          const kfParts: Record<string, boolean> = { palette: offPalette.length === 0 && kfPlate.includes('color:#5b8fd6'), weight: halfAgain(kf, lnScheme) && halfAgain(schemeSwatchesOf(kfSheet), schemeSwatchesOf(lnSheet)) && /^(?:<svg class="yb"[^>]*><rect data-bed-row="\w+"[^>]* stroke-width="0.24"\/>[\s\S]*?<\/svg>)+$/.test(kfChips),
            // (the table's tier rings as heavy as the drawing's: 0.25 mm half again; a manner of no weight sets none)
            ring: /<span class="ytier" style="border-color:#d27b63;color:#d27b63;border-width:0\.375mm;line-height:2\.7mm">/.test(kfSheet.figureHtml) && !/class="ytier" style="[^"]*border-width/.test(lnSheet.figureHtml),
            fills: fillsKf.length > 50 && fillsKf.every((c) => c === '#ffffff' || c === 'none' || c === kfM.glass), floors: floorsAs(kf, 'kingfisher') && grounds(kf, 'two').every((m) => m[4] === '#e39a6f'),
            top: / fill="#ffffff" stroke="#7b91b0"/.test(top(kf)), town: /fill="#e7e7e7" stroke="#bdbfc1"/.test(kfGround) && /stroke="#ee8a3a"/.test(kfGround) && kfPens.size >= 3,
            trees: /<circle [^>]+fill="#ffffff" stroke="#14a05c"/.test(kfGround), site: /data-site d="[^"]+" fill="none" stroke="#1b38b7"/.test(kfGround) && ((kfSheet.legend ?? []).find((e) => e.label === 'The site')?.swatch ?? '').includes('#1b38b7'),
            key: ((kfSheet.legend ?? []).find((e) => e.swatch.includes('data-town-key'))?.swatch ?? '').includes('fill="#e7e7e7" stroke="#bdbfc1"'), unshaded: !/opacity="0.07"/.test(kfAll) && !/data-cast-shadows/.test(kfAll) };
          check('floors, Kingfisher\'s own: the scheme in its colours and no black, every ink of the drawing, its key, its chips and its plate one of its own, every line half as wide again; nothing filled but in white, the building in its blue, each kind stippled and stood in its colour; the town as its other 3D views draw it, its trees green rings, its kerbs orange, its traffic in many colours, the site in its deep blue, keyed so; no shadow', Object.values(kfParts).every(Boolean),
            `${Object.keys(kfParts).filter((k) => !kfParts[k]).join(' ')} | off the palette: ${[...new Set(offPalette)].join(' ')} | ${[...new Set(fillsKf)].join(' ')} | pens ${[...kfPens].join(' ')} | plate ${kfPlate} | widths: drawing ${offWidth(kf, lnScheme)}, key ${offWidth(schemeSwatchesOf(kfSheet), schemeSwatchesOf(lnSheet))}, chips ${/ stroke-width="0.24"/.test(kfChips)}`);
          const ca = xg(styleOwn.canary.figureHtml), caInks = [...new Set([...ca.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6})"/g)].map((m) => m[1]))];
          const blueish = caInks.filter((c) => { const n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return b > r + 24 && b > g + 8; });
          const caParts: Record<string, boolean> = { blue: blueish.length === 0, top: / fill="#111111" stroke="#111111"/.test(top(ca)),
            floors: floorsAs(ca, 'canary') && grounds(ca, 'two').every((m) => m[1] === '#ffd400' && m[3] === 'planks') && (!kinds.includes('one') || grounds(ca, 'one').every((m) => m[1] === '#ffffff' && m[3] === 'dots' && m[4] === '#111111')),
            trees: /<circle [^>]*fill="#ffffff" stroke="#111111" stroke-width="0.1"\/>/.test(ca), shadows: /<g data-cast-shadows="tone" opacity="0.07" fill="#111111">/.test(ca), seats: ca.includes('fill="#ff483b"'),
            shade: /<g data-exploded-tier="\d+"><path [^>]*fill="#(?:ffffff|cecece)"\/>/.test(ca) && !/#(?:2733c9|5560c8|8f97cf|b5b9d6|c9cce6|e4e6f4|d9defb)/.test(ca) };
          check('floors, Canary\'s own: the print in black, no blue line or shade; the cut walls solid black, its shades grey, its shadows laid in black, its trees in black line; its seats its red, a two-bedroom of its yellow boards, a one-bedroom dotted in its lilac blue', Object.values(caParts).every(Boolean),
            `${Object.keys(caParts).filter((k) => !caParts[k]).join(' ')} | blue: ${blueish.join(' ')}`);
          // (the key in the drawing's own inks and words: what a swatch shows is what the drawing draws)
          const keyOf = (sl: typeof own) => (sl.legend ?? []).map((e) => e.swatch).join(''), said = (sl: typeof own) => (sl.legend ?? []).map((e) => e.label).join(' | ');
          const agrees = (sl: typeof own, inks: { core: string; wall: string; site?: string; ring?: string }) => {
            const h = xg(sl.figureHtml), k = keyOf(sl), topFill = / fill="([^"]+)"/.exec(top(h))?.[1];
            return !!topFill && /<path data-cut-key="1"[^>]* fill="([^"]+)"/.exec(k)?.[1] === topFill && new RegExp(`<path data-core-key="1"[^>]* fill="${inks.core}"`).test(k) && new RegExp(`<path data-tier-key="1"[^>]* fill="${inks.wall}"`).test(k)
              && kinds.every((u) => { const g = grounds(h, u)[0], kk = new RegExp(`<rect data-bed-key="${u}"[^>]*? fill="([^"]+)"[^>]*/>(<path data-ground-texture="(\\w+)"[^>]* stroke="([^"]+)")?`).exec(k); return !!g && !!kk && kk[1] === g[1] && kk[3] === g[3] && kk[4] === g[4]; })
              && (!inks.site || (k.includes(`"${inks.site}"`) && h.includes(`stroke="${inks.site}"`))) && (inks.ring ? sl.figureHtml.includes(`<span class="ytier" style="border-color:${inks.ring};`) : !/class="ytier" style=/.test(sl.figureHtml));
          };
          const mk = (m: string) => { const fm = floorMannerNamed(m)!; return { core: fm.core, wall: fm.outer.lit, site: fm.site, ring: fm.badge?.ring }; };
          check('floors: the key shows what the drawing draws: a cut top, a kind\'s floor and its texture, the lifts\' top, a tier\'s wall, the site, a tier\'s ring in the table', agrees(own, { core: '#ffffff', wall: '#ffffff' }) && ALL.every((m) => agrees(drawn[m], mk(m))),
            ['own', ...ALL].filter((m) => !(m === 'own' ? agrees(own, { core: '#ffffff', wall: '#ffffff' }) : agrees(drawn[m], mk(m)))).join(' '));
          check('floors: the key says it in a manner\'s own words', /their cut tops blue, its joinery and furniture standing in it, its seats red/.test(said(drawn.print)) && /the corridor or gallery a warm grey/.test(said(drawn.paint)) && /; paler: not recorded/.test(said(drawn.paint))
            && /The buildings round it in a dotted grey line at their heights/.test(said(drawn.line)) && /; its dots further apart: not recorded/.test(said(drawn.line)) && /; dashed: not recorded/.test(said(own))
            && /their cut tops black, its joinery and furniture standing in it, its seats red/.test(said(styleOwn.canary)) && /the corridor or gallery a pale grey/.test(said(styleOwn.flamingo)) && /in a deeper tone of its kind's colour, its counters teal/.test(said(styleOwn.flamingo))
            && /The buildings round it in grey walls under white roofs, their edges dotted at their heights/.test(said(styleOwn.kingfisher)) && /; dashed: not recorded/.test(said(styleOwn.kingfisher)) && /their cut tops white in a blue line/.test(said(styleOwn.kingfisher)),
            said(drawn.line));
          const kLn = keyOf(drawn.line), kPa = keyOf(drawn.paint);
          check('floors: in line a kind\'s swatch has a chip in its line, the town\'s two in their dots; painted, the town\'s in its greys with no line', kinds.every((u) => new RegExp(`<rect data-bed-stood="${u}"[^>]* fill="#ffffff" stroke="${lnM.stand(u)!.blockLine}"`).test(kLn))
            && /data-town-key="1"[^>]* stroke="#b9bec9" stroke-width="0.2" stroke-dasharray="0.18,0.42"\/><path [^>]* stroke="#b9bec9" stroke-width="0.2" stroke-dasharray="0.18,1.3"\/>/.test(kLn)
            && /data-town-key="1"[^>]* fill="#e7e3da" stroke="none"[^>]*\/><path [^>]* fill="#f3f0ea" stroke="none"/.test(kPa));
          // (a manner on a line-model style draws the town in its own inks; on flat floors it is not the drawing's, and changes nothing)
          const heronLn = floorsOf(deckIn('line', townU, 'heron'));
          check('floors: on Heron a manner draws the town too, and the key says what it draws', /<g data-exploded-ground="1"[\s\S]*? stroke="#b9bec9"[^>]* stroke-dasharray="0.18,0.42"/.test(heronLn.figureHtml) && /The buildings round it in a dotted grey line/.test(said(heronLn)));
          const flatOwn = floorsOf(deckIn(undefined, townU, 'kingfisher', file, 'flat')), flatPa = floorsOf(deckIn('paint', townU, 'kingfisher', file, 'flat'));
          check('floors: drawn as flat plans, the floors and their key and table are as the style draws them, whatever manner is named', /data-floors-flat="1"/.test(flatOwn.figureHtml) && flatPa.figureHtml === flatOwn.figureHtml && flatPa.textHtml === flatOwn.textHtml && JSON.stringify(flatPa.legend) === JSON.stringify(flatOwn.legend));
          // (with no plans to draw from, each apartment a slot: the floors, their outline and the tops of the tiers in the manner's inks)
          const slotsPr = floorsOf(deckIn('print', townU, 'kingfisher', '0')), slotsOwn = floorsOf(deckIn('plain', townU, 'kingfisher', '0')), sp = xg(slotsPr.figureHtml);
          check('floors, printed with no plans to draw from: no black anywhere, the tiers\' tops outlined in blue, each slot its floor and texture, in the drawing, its key and its table', neutral(sp).length === 0 && /<path data-exploded-roof="1"[^>]* stroke="#2733c9"/.test(sp)
            && !/data-floor-library/.test(sp) && grounds(sp, 'two').length >= 1 && grounds(sp, 'two').every((m) => m[1] === '#ffd92e' && m[3] === 'planks') && /data-bed-key=\\?"two\\?"[\s\S]*?data-ground-texture/.test(keyOf(slotsPr))
            && count(slotsPr.figureHtml.slice(0, slotsPr.figureHtml.indexOf('<g data-exploded="1">')), /<rect data-bed-row="\w+"[^>]*\/><path data-ground-texture/g) >= 2
            && /<path data-exploded-roof="1"[^>]* stroke="#000000" stroke-width="0.4"/.test(slotsOwn.figureHtml) && grounds(xg(slotsOwn.figureHtml), 'two').length >= 1 && grounds(xg(slotsOwn.figureHtml), 'two').every((m) => m[1] !== '#ffd92e' && !m[2]), neutral(sp).join(' '));
        }
        // (what stands in an apartment takes a manner's colours by what it is, and an outline of its own where it has
        // one: a made-up apartment with a chair at its table, a sofa, a bed, a bench, a bath drawn narrow and a toilet)
        {
          const R = (a: number, b: number, c: number, d: number) => `M${a},${b}L${c},${b}L${c},${d}L${a},${d}Z`, Ln = (a: number, b: number, c: number, d: number) => `M${a},${b}L${c},${d}`;
          const pan = [[7, 1], [7.37, 1], ...[-60, -30, 0, 30, 60].map((dg) => [7.37 + 0.18 * Math.cos((dg * Math.PI) / 180), 1.18 + 0.18 * Math.sin((dg * Math.PI) / 180)]), [7.37, 1.36], [7, 1.36]].map(([x, yy]) => `${x.toFixed(3)},${yy.toFixed(3)}`);
          const furnished: LibraryUnit = { id: 'F1.2A', beds: 'two', inner: 60, outer: 0, w: 8, d: 8, box: [0, 0, 8, 8], aspect: 'single', walls: '', lines: '',
            fit: `M${pan.join('L')}Z${R(4.6, 6.8, 6.4, 7.4)}${R(0.2, 6.2, 1.8, 6.775)}M0.4,6.26L1.6,6.26L1.7,6.36L1.7,6.61L1.6,6.71L0.4,6.71L0.3,6.61L0.3,6.36Z`,
            fur: [Ln(5, 5, 5.4, 5), Ln(5.4, 5, 5.4, 5.4), Ln(5.4, 5.4, 5, 5.4), Ln(5, 5.4, 5, 5), Ln(5, 5.05, 5.4, 5.05), R(4.6, 5.5, 5.8, 6.3), R(1, 4, 2.8, 4.9), Ln(1, 4.29, 2.8, 4.29), Ln(1.15, 4.29, 1.15, 4.9), Ln(2.65, 4.29, 2.65, 4.9),
              R(4, 1, 5.6, 3), R(4.1, 1.1, 4.75, 1.5), R(4.85, 1.1, 5.5, 1.5)].join('') };
          const view = { ux: 1.7, uy: 1, vx: -1.7, vy: 1, up: 2 }, asked = new Set<string>();
          const given = unitSolids(furnished, view, { ...UNIT_INKS, line: 'none', blockOf: (kd) => { asked.add(String(kd)); return kd === 'bed' ? { top: '#010203', lit: '#040506', shade: '#070809', mark: '#0d0e0f' } : undefined; } });
          check('floors: a thing is asked its colours by what it is read as; it takes its top, its side to the light, its side turned from it and its lines from what it is given, and the rest keep their own; with no line, its legs in its shade',
            ['bath', 'bed', 'chair', 'joinery', 'sofa', 'table', 'toilet'].every((kd) => asked.has(kd)) && ['#010203', '#040506', '#070809'].every((c) => given.includes(`fill="${c}"`)) && given.includes('stroke="#0d0e0f"')
            && / fill="#ffffff"/.test(given) && / fill="#dcdcdc"/.test(given) && /<path d="M[^"]*V[^"]*" fill="none" stroke="#dcdcdc"\/>/.test(given), [...asked].sort().join(' '));
          const inks = (m: string) => { const h = unitSolids(furnished, view, floorMannerNamed(m)!.stand('two')!); return { fills: new Set([...h.matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((x) => x[1])), strokes: new Set([...h.matchAll(/ stroke="(#[0-9a-f]{6}|none)"/g)].map((x) => x[1])) }; };
          const pl = inks('planes'), pr = inks('print'), pa = inks('paint'), ln = inks('line');
          check('floors: in planes a chair is red, a sofa blue, a bench orange, a bed yellow, a table white as the walls; printed, a seat is red and nothing black; painted, a bench teal, a bath white with its bowl drawn in grey, no outline; in line, nothing filled and all in its kind\'s line',
            ['#e5402a', '#2f4bd8', '#f59a23', '#ffd43a', '#ffffff'].every((c) => pl.fills.has(c)) && pr.fills.has('#f0412e') && [...pr.fills, ...pr.strokes].every((c) => !/^#(\w{2})\1\1$/.test(c) || c === '#ffffff')
            && pa.fills.has('#3a9a94') && pa.strokes.has('#b9b2a6') && !pa.strokes.has('#111111') && [...ln.fills].every((c) => c === '#ffffff') && ln.strokes.has('#e6a100'),
            `planes ${[...pl.fills].join(' ')} | print ${[...pr.fills].join(' ')} | paint ${[...pa.strokes].join(' ')}`);
          const ca2 = inks('canary'), fl2 = inks('flamingo'), kf2 = inks('kingfisher');
          check('floors: in Canary\'s print a seat is its red and the rest black, grey or white; in Flamingo\'s painting a bench its teal, a bath\'s bowl in grey, all outlined in its navy; in Kingfisher\'s line nothing filled and all in its kind\'s line',
            ca2.fills.has('#ff483b') && ca2.strokes.has('#111111') && [...ca2.fills, ...ca2.strokes].every((c) => c === 'none' || /^#(\w{2})\1\1$/.test(c) || c === '#ff483b' || c === '#c8231a')
            && fl2.fills.has('#4a9d9c') && fl2.strokes.has('#bdb8af') && fl2.strokes.has('#3b4f8a') && !fl2.strokes.has('#111111') && [...kf2.fills].every((c) => c === '#ffffff') && kf2.strokes.has('#e39a6f'),
            `canary ${[...ca2.fills, ...ca2.strokes].join(' ')} | flamingo ${[...fl2.fills].join(' ')} / ${[...fl2.strokes].join(' ')}`);
          const of = (m: string, u: 'one' | 'two' = 'two') => floorMannerNamed(m)!.stand(u)!;
          check('floors: what a thing is not given a colour for stands in the stand\'s own: a table white in planes and printed; painted, a seat in its kind\'s deeper tone, its bed on its kind\'s colour; in line, each kind its line',
            ['planes', 'print'].every((m) => (of(m).blockOf?.('table')?.top ?? of(m).block) === '#ffffff') && of('paint').blockOf?.('chair')?.top !== of('paint', 'one').blockOf?.('chair')?.top
            && of('paint').blockOf?.('bed')?.shade !== of('paint', 'one').blockOf?.('bed')?.shade && of('paint').blockOf?.('bed')?.top === '#ffffff' && of('line').blockLine === '#e6a100' && of('line', 'one').blockLine === '#2b5fe0' && of('line').block === '#ffffff');
        }
        // (a floor's texture is set out in the apartment's own metres and kept to its outline, carried to the page and drawn at the page's pitch)
        {
          const ell: [number, number][] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]], same = (x: number, y: number) => [x, y];
          const tx = (kind: 'planks' | 'dots' | 'grid', pitch = 1) => ({ kind, ink: '#123456', pitch, w: 0.1 });
          const dOf = (kind: 'planks' | 'dots' | 'grid', k = 1, ring = ell, at: (x: number, y: number) => number[] = same, pitch = 1) => /d="([^"]*)"/.exec(groundTexture(ring, at, tx(kind, pitch), k))?.[1] ?? '';
          check('floors: a floor\'s boards run within its outline, a notch cutting them short; a grid has the lines across them too', dOf('planks') === 'M0.00,0.50L4.00,0.50M0.00,1.50L4.00,1.50M0.00,2.50L2.00,2.50M0.00,3.50L2.00,3.50'
            && dOf('grid') === `${dOf('planks')}M0.50,0.00L0.50,4.00M1.50,0.00L1.50,4.00M2.50,0.00L2.50,2.00M3.50,0.00L3.50,2.00`, dOf('planks'));
          const U: [number, number][] = [[0, 0], [5, 0], [5, 3], [3, 3], [3, 1], [2, 1], [2, 3], [0, 3]];
          check('floors: a board a notch cuts in two is two boards', dOf('planks', 1, U) === 'M0.00,0.50L5.00,0.50M0.00,1.50L2.00,1.50M3.00,1.50L5.00,1.50M0.00,2.50L2.00,2.50M3.00,2.50L5.00,2.50', dOf('planks', 1, U));
          check('floors: a floor\'s texture is carried to the page as the floor is, at the page\'s pitch: two millimetres on a page of two to the metre are a metre', dOf('planks', 2, ell, (x, y) => [10 + 2 * x - y, 5 + y], 2) === 'M9.50,5.50L17.50,5.50M8.50,6.50L16.50,6.50M7.50,7.50L11.50,7.50M6.50,8.50L10.50,8.50'
            && dOf('planks', 0.5) === 'M0.00,1.00L4.00,1.00M0.00,3.00L2.00,3.00', dOf('planks', 2, ell, (x, y) => [10 + 2 * x - y, 5 + y], 2));
          const gt = groundTexture(ell, same, tx('planks'), 1), sq: [number, number][] = [[0, 0], [250, 0], [250, 250], [0, 250]];
          check('floors: a texture is a path of its kind, unfilled, in its ink and weight; the dots round', /^<path data-ground-texture="planks" d="[^"]+" fill="none" stroke="#123456" stroke-width="0.1"\/>$/.test(gt) && / stroke-linecap="round"\/>$/.test(groundTexture(ell, same, tx('dots'), 1)) && !/stroke-linecap/.test(gt));
          check('floors: a floor\'s dots stand a row and a row between, none outside its outline', dOf('dots') === 'M0.50,0.50h0M1.50,0.50h0M2.50,0.50h0M3.50,0.50h0M1.00,1.50h0M2.00,1.50h0M3.00,1.50h0M0.50,2.50h0M1.50,2.50h0M1.00,3.50h0', dOf('dots'));
          check('floors: a texture too fine to draw, by its rows, its columns or the count of its dots, is not drawn; nor one of no pitch or no scale', dOf('planks', 1, [[0, 0], [700, 0], [700, 1], [0, 1]]) === '' && dOf('dots', 1, sq) === '' && dOf('planks', 1, sq) !== ''
            && groundTexture(ell, same, tx('planks', 0), 1) === '' && groundTexture(ell, same, tx('planks', -1), 1) === '' && groundTexture(ell, same, tx('planks'), 0) === '' && groundTexture([[0, 0], [1, 1]], same, tx('planks'), 1) === ''
            && floorMannerNamed('plain') === null && floorMannerNamed(undefined) === null && floorMannerNamed('toString') === null && floorMannerNamed('paint')?.id === 'paint' && STYLE_MANNERS.every((m) => floorMannerNamed(m)?.id === m));
        }
        check('floors: the key says the outer wall is open where the types are', (gf.legend ?? []).some((e) => /data-skin-key/.test(e.swatch) && new RegExp(`a window on its sill, ${UNIT_SILL_M} m, glass over it; a loggia open over its solid balustrade, no glass`).test(e.label)));
        // (a type in this page's markup: its place in this set)
        const libG = withEnv('UNIT_LIBRARY', file, () => unitLibrary()), tkG = (uid: string) => `t${(libG?.units.findIndex((u) => u.id === uid) ?? -1) + 1}`;
        check('floors: no apartment of a typical floor is an adaptable type, and the page does not speak of them or give a type\'s number', new RegExp(`data-unit-type="${tkG('G1.2A')}"`).test(gf.figureHtml) && tkG('G1.2D') !== 't0' && !new RegExp(`data-unit-(?:type|symbol|solid|stood)="${tkG('G1.2D')}"`).test(gf.figureHtml)
          && !/G1\.\d[A-Z]|T1\.\d[A-Z]/.test(gf.figureHtml + gf.textHtml)
          && !/adaptable|librar|\boffice\b/i.test(`${gf.narrative} ${gf.sources} ${(gf.legend ?? []).map((e) => e.label).join(' ')} ${gf.figureHtml.replace(/<[^>]*>/g, ' ')}`));
        const turned = [...gf.figureHtml.matchAll(new RegExp(`data-unit-type="${tkG('G1.2C')}" d="([^"]+)"`, 'g'))];
        check('floors: a corner type drawn round a corridor\'s end stands where the corridor\'s end is its row\'s to turn, its ground short of the corridor', turned.length >= 1 && turned.length <= 2 && turned.every((m) => m[1].split('L').length === 6), `${turned.length} set`);
        check('floors: the site stands among its lots and streets, its street named, and the key says so', /<g data-exploded-ground="1" data-exploded-town="\d+">/.test(gf.figureHtml)
          && (gf.legend ?? []).some((e) => /data-town-key/.test(e.swatch) && !/stroke-dasharray/.test(e.swatch) && /^The buildings round it in grey at their heights \(.*\)\. Their lots, the streets kerb to kerb and named; trees, traffic and people for scale$/.test(e.label))
          && /among its streets and lots, the buildings round it at their heights/.test(gf.figureHtml), `${count(gf.figureHtml, /data-exploded-street="1"/g)} street names`);
        // (the key keys a dashed building, its height not recorded, only where the page draws one: a review found
        // the dashed swatch and its words on a page all of whose buildings had their heights)
        const dashedTown = { ...town, context: [...town.context, { rings: [lot(12, 12, 44, 70)], known: false }] } as unknown as FeasibilityBundle;
        const df = withEnv('UNIT_LIBRARY', file, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(dashedTown, meta2, { theme: 'canary' }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
        check('floors: the key keys a building dashed, its height not recorded, only where one is drawn', (df.legend ?? []).some((e) => /data-town-key/.test(e.swatch) && /stroke-dasharray/.test(e.swatch) && !/fill="#ffffff"[^>]*stroke-dasharray/.test(e.swatch)
          && /^The buildings round it in grey at their heights \(.*\); dashed: not recorded\. Their lots, the streets kerb to kerb and named; trees, traffic and people for scale$/.test(e.label)), (df.legend ?? []).find((e) => /data-town-key/.test(e.swatch))?.label);
        // (a street is named on any piece of it in view, the longest first: one whose longest piece cannot take its
        // name, here because it lies on the site, is named on a shorter piece that can. A review found a street the
        // site fronts unnamed, its longest piece behind the town's buildings)
        const way = (x: number, y: number, x2: number, y2: number) => ({ coords: [[x0 + x * dLon, y0 + y * dLat], [x0 + x2 * dLon, y0 + y2 * dLat]], name: 'CROSS LANE', hierarchy: 5 });
        const streetsOf = (roads: unknown[]) => { const sl = withEnv('UNIT_LIBRARY', file, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck({ ...town, roads: [...town.roads, ...roads] } as unknown as FeasibilityBundle, meta2, { theme: 'canary' }))).slides.find((s2) => /_within_controls_floors$/.test(s2.id))!; return count(sl.figureHtml, /data-exploded-street="1"[^>]*>CROSS LN</g); };
        const onSite = way(18, -2, 18, 64), clear = way(-30, -24, 28, -24);
        check('floors: a street whose longest piece cannot take its name is named on a shorter piece that can', streetsOf([onSite]) === 0 && streetsOf([clear]) === 1 && streetsOf([onSite, clear]) === 1, `${streetsOf([onSite])} ${streetsOf([clear])} ${streetsOf([onSite, clear])}`);
        // Z. 2026-12: "draw much wider context please", "it should fill the half page". The town is drawn wherever on
        // the drawing's half of the spread it falls, not for some metres round the site: the lot and the building
        // 60 m off are drawn (the lot in the pieces the page's edge leaves of it); and a street's name lies on the
        // ground as a dimension's figure does.
        // (the town is the massing's own model of it now, standing: the count is of its buildings that come onto the page)
        const townOf = (h: string) => Number(/data-exploded-town="(\d+)"/.exec(h)?.[1] ?? -1), townN = townOf(gf.figureHtml);
        check('floors: the town is drawn as far as the page reaches: a building 44 m from the site is drawn', townN === 3 && townOf(lf.figureHtml) === 2, `${townN} buildings, ${townOf(lf.figureHtml)} without it`);
        check('floors: a street\'s name lies on the ground', count(gf.figureHtml, /<text data-exploded-street="1" data-exploded-lying="1" transform="matrix\(/g) === count(gf.figureHtml, /data-exploded-street="1"/g) && count(gf.figureHtml, /data-exploded-street="1"/g) >= 1 && !/data-exploded-street="1"[^>]*rotate\(/.test(gf.figureHtml));
      } finally { rmSync(dirG, { recursive: true, force: true }); }
    }
    check('library floors: the plan in its neighbourhood keeps the floor as a diagram', /data-plan-floor="1"/.test(lp.figureHtml) && !/data-unit-type|data-unit-symbol/.test(lp.figureHtml));
    // (a library none of whose types fits a floor leaves it the diagram it was)
    const dir = mkdtempSync(join(tmpdir(), 'unit-library-'));
    try {
      const deepOnly = join(dir, 'units.json');
      writeFileSync(deepOnly, JSON.stringify({ source: 'made up', units: [{ id: 'T7.2A', beds: 'two', inner: 150, outer: 0, w: 9, d: 30, box: [0, 0, 9, 30], aspect: 'single', walls: 'M0,0L9,0L9,0.2L0,0.2Z', lines: '', fit: '', fur: '' }] }));
      const df = withEnv('UNIT_LIBRARY', deepOnly, () => withEnv('FEASIBILITY_SHADOW_PAGE', undefined, () => renderFeasibilityDeck(site, meta2, { theme: 'canary' }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      check('library floors: a library with no type that fits leaves the floors the diagram', !/data-floor-library|data-unit-type/.test(df.figureHtml) && /data-exploded-unit="two"[^>]*? fill="#ffd400"/.test(df.figureHtml) && /^A diagram of how each plate could be planned/.test(df.sources ?? ''));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  // Z. 2026-12: "I changed the idea about shadow analysis. Make the shadows like this", a sheet of eight plans; "full
  // page like this: the page template will be like in the report, full double page"; then "zoom out a little bit
  // there. Don't make our building red"; "make our shadow different"; and the office's sheet from loriini, "look at
  // this". A path's shadow page is the whole spread: a plan an hour from 9 am to 3 pm, and every hour laid together.
  const hours = [...shade.figureHtml.matchAll(/<svg class="abs" data-shadow-hour="(\w+)"/g)].map((m) => m[1]);
  check('shadow hours: eight plans across the spread, 9 am to 3 pm and every hour together; no column of tables, no key at the foot', hours.join(',') === '0,1,2,3,4,5,6,all' && !/class="zflow"/.test(shade.figureHtml)
    && !(shade.legend ?? []).length && !shade.narrative && ['9 am', '12 pm', '3 pm', '9 am – 3 pm'].every((w) => shade.figureHtml.includes(`data-shadow-strip="${w}"`)), hours.join(','));
  const cells = [...shade.figureHtml.matchAll(/<svg class="abs" data-shadow-hour="\d"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  const reddish = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return r - Math.max(g, bl) > 40; };
  const bluish = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return bl - r > 25; };
  const grey = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return Math.max(...c) - Math.min(...c) <= 8; };
  const rowFill = /<g data-shadow-row="within_controls"><path d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(cells[0] ?? '')?.[1] ?? '';
  const existing = /data-shadow-ground="existing" d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(cells[0] ?? '')?.[1] ?? '';
  const schemeRoof = /data-shadow-scheme="within_controls" d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(cells[0] ?? '')?.[1] ?? '';
  const reach = /data-shadow-reach="within_controls" d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.3" stroke-dasharray="1\.7,0\.9"/.exec(cells[0] ?? '')?.[1] ?? '';
  check('shadow hours: the scheme\'s shadow in its own blue under the others\' grey, so what is blue is what it adds; a dashed line round how far it reaches', cells.length === 7 && bluish(rowFill) && grey(existing) && bluish(reach)
    && cells.every((c) => c.indexOf('data-shadow-row="within_controls"') < c.indexOf('data-shadow-ground="existing"') && /data-shadow-reach="within_controls"/.test(c)), `${rowFill} ${existing} ${reach}`);
  check('shadow hours: our building is not red: its roofs a pale blue in a blue line', !!schemeRoof && !reddish(schemeRoof) && parseInt(schemeRoof.slice(5, 7), 16) - parseInt(schemeRoof.slice(1, 3), 16) >= 8 && bluish(reach) && !cells.some((c) => /data-shadow-scheme="[^"]+" d="[^"]+" fill="#(cf4a2e|ff483b)"/.test(c)), schemeRoof);
  check('shadow hours: a roof is white in a fine line, and is shaded at its own height where a taller building or the scheme stands over it', cells.every((c) => /data-shadow-roof="1"/.test(c)) && cells.some((c) => /data-shadow-on-roof="town"/.test(c))
    && cells.some((c) => /data-shadow-on-roof="scheme"/.test(c)));
  check('shadow hours: the site in its chain line on every plan, the plans one scale, said in the key', cells.every((c) => /data-site="1"[^>]*stroke-dasharray=/.test(c)) && /plans 1:[\d ]+, north up/i.test(shade.figureHtml));
  const bars = [...shade.figureHtml.matchAll(/data-shadow-bar="(\d+)"/g)].map((m) => Number(m[1]));
  check('shadow hours: under each plan its hour and the open ground the scheme puts in shadow, a bar against the day\'s most', bars.length === 7 && Math.max(...bars) <= 100 && /puts [\d,]+ m² of open ground round it in shadow|adds no shadow to the open ground round it/.test(shade.figureHtml), bars.join(' '));
  check('shadow hours: what the page says and its measure stand in its heading, with its key', /data-shadow-says="2"[^>]*>It adds /.test(shade.figureHtml) && /data-shadow-table="1"[\s\S]*residential lots/.test(shade.figureHtml)
    && /The other buildings&#39; shadow|The other buildings' shadow/.test(shade.figureHtml) && (shade.figureHtml.match(/data-shadow-layer="existing"/g) ?? []).length === 7);
  {
    const legacy = withEnv('FEASIBILITY_SHADOW_PAGE', 'plan', () => renderFeasibilityDeck(site, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_shadow$/.test(sl.id))!;
    check('shadow hours: the one plan beside its tables is still to be had', !/data-shadow-hour/.test(legacy.figureHtml) && /class="zflow"/.test(legacy.figureHtml) && (legacy.legend ?? []).length > 3);
  }

  // Z. 2026-12: "is it possible to do shadow analysis for all scenarios? very similarly like loriini makes?" and the
  // office's sheet from it, "look at this": seven plans of 21 June under a shadow legend, the existing neighbouring
  // buildings and an envelope a row. Every path's shadow is compared on one spread, before the controls' page.
  const analysis = d.slides.find((sl) => /_shadow_analysis$/.test(sl.id));
  const paths = ids.filter((i) => /_plan_and_separation$/.test(i) && !/stands_today/.test(i)).length;
  check('shadow analysis: one spread for every path, after the paths and before the controls', !!analysis && paths >= 2 && ids.indexOf(analysis.id) === ids.length - 2 && analysis.title === 'Shadow analysis: every path', ids.slice(-3).join(' '));
  const aCells = [...(analysis?.figureHtml ?? '').matchAll(/<svg class="abs" data-shadow-hour="\d"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  const keys = [...(analysis?.figureHtml ?? '').matchAll(/data-shadow-key="(\w+)"/g)].map((m) => m[1]);
  // (Z. 2026-12, of a path's own shadow page beside this one: "this is the better layout placement, but use this
  // graphic and content of the second picture". The legend and the measure stand in the heading, as a path's page
  // has its own there, and the plans are eight under them: an hour each, and the day laid together)
  const aAll = /<svg class="abs" data-shadow-hour="all"[\s\S]*?<\/svg>/.exec(analysis?.figureHtml ?? '')?.[0] ?? '';
  check('shadow analysis: laid out as a path\'s own page: what it says under the heading, its measure and its legend over the right page, no cell of words', /data-shadow-says="2"[^>]*>Of the \d+ paths, /.test(analysis?.figureHtml ?? '')
    && /data-shadow-band="1"[\s\S]*data-shadow-adds="1"[\s\S]*data-shadow-legend="1"[\s\S]*Shadow legend[\s\S]*Existing neighbouring buildings/.test(analysis?.figureHtml ?? '') && !/data-shadow-first/.test(analysis?.figureHtml ?? ''));
  check('shadow analysis: an envelope a row of its legend, then eight plans: an hour each from 9 am to 3 pm, and the day laid together', keys.length === paths && keys[0] === 'within_controls' && aCells.length === 7 && !!aAll
    && [...(analysis?.figureHtml ?? '').matchAll(/<svg class="abs" data-shadow-hour="(\w+)"/g)].map((m) => m[1]).join(',') === '0,1,2,3,4,5,6,all', `${keys.join(' ')}; ${aCells.length} plans`);
  check('shadow analysis: on the last plan each path\'s shadow through the day, a line round how far it reaches, over the hours of what stands laid together', keys.every((k) => new RegExp(`data-shadow-day="${k}"`).test(aAll) && new RegExp(`data-shadow-reach="${k}"`).test(aAll))
    && (aAll.match(/data-shadow-layer="existing"/g) ?? []).length === 7 && aAll.lastIndexOf('data-shadow-day=') < aAll.indexOf('data-shadow-layer="existing"'));
  check('shadow analysis: every path a row on every plan, laid under what stands, each outlined by its whole shadow', aCells.every((c) => keys.every((k) => new RegExp(`data-shadow-row="${k}"`).test(c) && new RegExp(`data-shadow-reach="${k}"`).test(c))
    && c.lastIndexOf('data-shadow-row=') < c.indexOf('data-shadow-ground="existing"')));
  {
    const first = aCells[0] ?? '';
    const lead = /<g data-shadow-row="within_controls">([\s\S]*?)<\/g>/.exec(first)?.[1] ?? '', other = /<g data-shadow-row="(?!within_controls)\w+">([\s\S]*?)<\/g>/.exec(first)?.[1] ?? '';
    const inks = [...first.matchAll(/data-shadow-reach="\w+" d="[^"]*" fill="none" stroke="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase());
    check('shadow analysis: the path within the controls solid, the others hatched in the ink of their outline, an ink a path', !!lead && !/url\(#/.test(lead) && /url\(#shadow-all-0-h\d+\)/.test(other) && new Set(inks).size === inks.length && inks.length === paths, inks.join(' '));
  }
  check('shadow analysis: the ground each path adds shadow to at 9 am, 12 pm and 3 pm, beside its legend', /data-shadow-adds="1"[\s\S]*Adds shadow to[\s\S]*9 am[\s\S]*12 pm[\s\S]*3 pm/.test(analysis?.figureHtml ?? '')
    && (/(\d[\d,]*) m²/.test(/data-shadow-adds="1"([\s\S]*?)<\/table>/.exec(analysis?.figureHtml ?? '')?.[1] ?? '')));
  {
    const without = withEnv('FEASIBILITY_SHADOW_COMPARE', '0', () => renderFeasibilityDeck(site, meta2, { theme: 'canary' }));
    check('shadow analysis: it can be left out, and one path alone has none', !without.slides.some((sl) => /_shadow_analysis$/.test(sl.id)) && without.slides.length === d.slides.length - 1);
  }
}
  }
  // the Housing SEPP's low and mid-rise standards for the land round a site, by its zone and its distance from the centre
  {
    const r2 = lmrForLot('R2', 300, 9.5, 0.5), r3in = lmrForLot('R3', 300, 9.5, 0.75), r3out = lmrForLot('R3', 600, 9.5, 0.75), r4tall = lmrForLot('R4', 100, 30, 3);
    check('lmr for a lot: a low-rise flat building in R2, on 500 m² or more', !!r2 && r2.hobM === 9.5 && r2.fsr === 0.8 && r2.permits === true && r2.minLandSqm === 500);
    check('lmr for a lot: mid-rise in R3, 22 m and 2.2:1 to six storeys within 400 m, 17.5 m and 1.5:1 to four beyond', !!r3in && r3in.hobM === 22 && r3in.fsr === 2.2 && r3in.maxStoreys === 6 && !!r3out && r3out.hobM === 17.5 && r3out.fsr === 1.5 && r3out.maxStoreys === 4);
    check('lmr for a lot: an LEP more generous stands; nothing beyond 800 m or in another zone', !!r4tall && r4tall.hobM === 30 && r4tall.fsr === 3 && r4tall.maxStoreys === undefined && lmrForLot('R3', 900, 9.5, 0.75) === undefined && lmrForLot('E2', 100, 22, 2) === undefined);
  }
  check('shadow, asked for: the dimensions can be left off', !/data-dim/.test(withLook({ dims: false }, () => shadowOf(close).figureHtml)));
  // every massing of the deck was a white model, a path's own spread too: no zone's colour in 3D (Z. 2026-11: "for the
  // isometry probably don't show the zoning in 3D, just white neighbour buildings"). Z. 2026-12: "the roof should not
  // be white": a path's own spread is in colour again; its white model is still to be had, and the solar access page
  // keeps its grey town.
  const closeWhite = whiteModel(() => deck(close)).slides.find((sl) => sl.id === '03_within_controls')!, closeSpread = deck(close).slides.find((sl) => sl.id === '03_within_controls')!;
  const whiteNeighbour = /fill="#ffffff" fill-rule="evenodd" stroke="#8f8f8f" stroke-width="0\.12"/;
  check('the white model of a path\'s own spread, still to be had: the neighbours white; grey on the solar access page', /fill="#e[0-9a-f]e[0-9a-f]e[0-9a-f]" fill-rule="evenodd" stroke="#8f8f8f" stroke-width="0\.12"/.test(closeSolar) && !whiteNeighbour.test(closeSolar)
    && whiteNeighbour.test(closeWhite.figureHtml)
    && !(closeWhite.legend ?? []).some((e) => /zone/i.test(e.label))
    && (closeWhite.legend ?? []).some((e) => /Neighbours in white at their heights/.test(e.label)));
  // (in Flamingo, the default, each in one of the drawing's colours since 2026-12; in its zone's with FLAMINGO_TOWN=zones)
  const closeZoned = withEnv('FLAMINGO_TOWN', 'zones', () => deck(close)).slides.find((sl) => sl.id === '03_within_controls')!;
  check('a path\'s own spread in colour: no neighbour white, the key says what colour each is in', [closeSpread, closeZoned].every((sl) => !whiteNeighbour.test(sl.figureHtml) && !(sl.legend ?? []).some((e) => /Neighbours in white/.test(e.label)))
    && (closeSpread.legend ?? []).some((e) => /^Neighbours at their heights .*each in one of the drawing's colours, which tells nothing of it.*; dashed: not recorded$/.test(e.label))
    && (closeZoned.legend ?? []).some((e) => /^Neighbours at their heights .*each in its zone's colour; dashed: not recorded$/.test(e.label)),
    [closeSpread, closeZoned].map((sl) => (sl.legend ?? []).map((e) => e.label).join(' | ')).join(' || '));
  check('separation: a building nearer than the separation is short, and the table says so', !!r3f && r3f.ok === false && /1 building facing it within 24 m: 1 short/.test(r3f.proposed?.join(' ') ?? ''), JSON.stringify(r3f));
  const closeComp = deck(close).slides.find((sl) => sl.id === '04_within_controls_plan_and_separation')!;
  check('separation: the page still marks the criterion, short', /<td>Building separation<\/td>(?:.(?!<\/tr>))*1 short today/.test(closeComp.figureHtml));
  check('separation: no building near, nothing short', feasibilityRows(bundle).find((r) => r.label === '3F. VISUAL PRIVACY')?.ok === true);
  // the distance is written as a dimension is: turned to its line and standing off it, not across it; over a line that runs
  // across the sheet, and left of one that runs up it, read from the sheet's right (a building 2 m off the north boundary)
  const mN = 1 / 110574;
  const north = [[151.2001, -33.89955 + 2 * mN], [151.2003, -33.89955 + 2 * mN], [151.2003, -33.89955 + 12 * mN], [151.2001, -33.89955 + 12 * mN], [151.2001, -33.89955 + 2 * mN]];
  const dimsOf = (html: string) => [...html.matchAll(/<text transform="translate\([^)]+\) rotate\((-?[\d.]+)\)" y="(-?[\d.]+)"[^>]*data-dim="1">([^<]+)<\/text>/g)].map((d) => ({ turn: Number(d[1]), y: Number(d[2]), label: d[3] }));
  const dims = dimsOf(withLook({ dims: true }, () => shadowOf({ ...bundle, context: [{ rings: [east], heightM: 6.2, known: true }, { rings: [north], heightM: 6.2, known: true }] }).figureHtml));
  check('separation: each distance is written along its dimension line and off it, a line up the sheet read from the right', dims.length === 2 && dims.every((d) => d.y < 0)
    && dims.find((d) => d.label === '8.0 m')?.turn === 0 && dims.find((d) => d.label !== '8.0 m')?.turn === -90, JSON.stringify(dims));
  // Z. 2026-11: "dims are not very beautiful, change that". As an architect dimensions a plan: a fine line run past its
  // ends, oblique ticks, the distance in plain figures over it and what is asked small and grey under it.
  check('separation: a fine dimension line with oblique ticks, the distance plain over it, what is asked under it', /<path data-dim-line="1" d="[^"]+" fill="none" stroke="#000000" stroke-width="0\.16"/.test(fullPlan)
    && /stroke-width="0\.32" stroke-linecap="round"/.test(fullPlan) && !/font-weight="700"[^>]*data-dim="1"/.test(fullPlan)
    && /<text transform="[^"]+" y="(\d[\d.]*)"[^>]*fill="#6a6a6a" data-dim-asked="1">min 12 m</.test(fullPlan));
  // a building beyond the one next door, on the same line and far enough: left off, so two lines do not run over each other
  const beyond = east.map(([x, y]) => [x + 13 * m, y]);
  const behind = withLook({ dims: true }, () => shadowOf({ ...bundle, context: [{ rings: [east], heightM: 6.2, known: true }, { rings: [beyond], heightM: 6.2, known: true }] }).figureHtml);
  check('separation: one that runs on through a nearer building, and holds, is left off the drawing', (behind.match(/data-dim-line="1"/g) ?? []).length === 1 && /data-dim="1">8\.0 m</.test(behind),
    JSON.stringify(dimsOf(behind)));
  // (nor does it matter where along its wall the nearer building is dimensioned: a short block behind the north end
  // of the one next door, its own line metres along from the nearer one's, is left off as well)
  const beyondN = [[151.20043 + 15 * m, -33.89975], [151.20043 + 25 * m, -33.89975], [151.20043 + 25 * m, -33.89965], [151.20043 + 15 * m, -33.89965], [151.20043 + 15 * m, -33.89975]];
  const behindN = withLook({ dims: true }, () => shadowOf({ ...bundle, context: [{ rings: [east], heightM: 6.2, known: true }, { rings: [beyondN], heightM: 6.2, known: true }] }).figureHtml);
  check('separation: one that holds and runs through a nearer building is left off wherever along its wall the nearer one is dimensioned', (behindN.match(/data-dim-line="1"/g) ?? []).length === 1 && /data-dim="1">8\.0 m</.test(behindN),
    JSON.stringify(dimsOf(behindN)));
  check('separation: no distance is left written across its line', (fullPlan.match(/data-dim="1"/g) ?? []).length === 1 && dimsOf(fullPlan).length === 1);
  const told: FeasibilityBundle = { ...bundle, assumptions: { sun: { hours: 3 } } };
  check('sun: feasibility_assumptions.json sets the hours', /receive 3 hours direct/.test(JSON.stringify(feasibilityRows(told))) && /from feasibility_assumptions\.json/.test(JSON.stringify(feasibilityRows(told))));
  // a residential lot just south of the site takes its shadow; the parks take none; heritage items, with no outlines, are not measured
  const southLot: Parcel = { rings: [[[151.2, -33.9003], [151.20043, -33.9003], [151.20043, -33.90002], [151.2, -33.90002], [151.2, -33.9003]]], zone: 'R2' };
  const withHome: FeasibilityBundle = { ...bundle, parcels: [southLot] };
  const r3b = feasibilityRows(withHome).find((r) => r.label === '3B. OVERSHADOWING');
  const said3b = r3b?.proposed?.join(' | ') ?? '';
  check('shadow: a residential lot to the south is shaded, and said so', !!r3b && /homes: [\d,]+ m² at \d/.test(said3b) && /1 lot shaded/.test(said3b) && r3b.ok === null, said3b);
  check('shadow: the parks take none; heritage items not measured without their outlines', /parks: none/.test(said3b) && /heritage items: not measured/.test(said3b), said3b);
  const r3bNone = feasibilityRows({ ...bundle, parcels: [{ ...southLot, rings: [southLot.rings[0].map(([x, yy]) => [x, yy + 0.0012])] }], heritageItems: [] }).find((r) => r.label === '3B. OVERSHADOWING');
  check('shadow: a lot to the north takes none, and the row is ticked', !!r3bNone && r3bNone.ok === true && /homes: none/.test(r3bNone.proposed?.join(' ') ?? ''), JSON.stringify(r3bNone));
  const json = JSON.parse(feasibilityJson(bundle));
  check('sun: the JSON carries each drawn path\'s sun', json.sun?.paths?.withinControls?.apartments?.total === s.base.units.total && Array.isArray(json.sun.paths.withinControls.apartments.hours)
    && !!json.sun.paths.envelopeToHeight, JSON.stringify(Object.keys(json.sun?.paths ?? {})));
  check('sun: the CSV states it', /4A\. SOLAR AND DAYLIGHT ACCESS/.test(feasibilityCsv(bundle)) && /of units with 2 h mid-winter sun/.test(feasibilityCsv(bundle)));

  // ---- no envelope mapped: a mixed use lot with neither a height of building nor a floor space ratio ----
  // (212 Boorowa Street, Young: Hilltops LEP 2022 maps neither) — the study says so, and draws and ticks nothing.
  const bare: FeasibilityBundle = { ...bundle, controls: { zoneCode: 'MU1', zonePurpose: 'Mixed Use', epiName: 'Test Local Environmental Plan', heritage: [] }, existing: [] };
  const sb = feasibilityStudy(bare);
  check('no envelope: the study knows why there is no scheme', sb.noScheme === 'noHeight' && sb.base.storeys === 0 && sb.bonus === undefined && sb.max === undefined, JSON.stringify({ why: sb.noScheme, bonus: !!sb.bonus }));
  const bareRows = scenarioRows(bare, sb);
  check('no envelope: the controls\' path is not drawn and takes no mark', bareRows.length === 1 && bareRows[0].id === 'withinControls' && bareRows[0].ok === undefined
    && bareRows[0].storeys === undefined && /NOT DRAWN/.test(bareRows[0].label) && /no height of building and no floor space ratio/.test(bareRows[0].note), JSON.stringify(bareRows));
  const bareDeck = deck(bare);
  check('no envelope: the overview and the controls, no spread of nothing', bareDeck.slides.map((sl) => sl.id).join(',') === '01_feasibility,02_controls_and_assumptions', bareDeck.slides.map((sl) => sl.id).join(','));
  check('no envelope: nothing reads "0 storeys" or "0 m²"', !/\b0 storeys|\b0 m²|\b0 sqm/.test(bareDeck.html));
  check('no envelope: the narrative says why', /maps no height of building and no floor space ratio at the site/.test(bareDeck.slides[0].narrative ?? ''));
  check('no envelope: no parking or ADG rows ticked against nothing', !feasibilityRows(bare, sb).some((r) => r.label === 'PARKING' || r.label === 'APARTMENT DESIGN GUIDE'));
  check('no envelope: the overview gives the path no page', /Within the controls<\/td>(?:.(?!<\/tr>))*>—<\/td><\/tr>/.test(bareDeck.html));
  // An RL height over ground of no known level: the height cannot be read in storeys.
  const rlB: FeasibilityBundle = { ...bare, controls: { ...bare.controls, maxHeightM: 52, heightUnits: 'RL', fsr: 2 } };
  const sr = feasibilityStudy(rlB);
  check('no envelope: an RL over unknown ground is said so, with the ratio\'s floor area', sr.noScheme === 'rlUnknown' && /RL 52/.test(noSchemeSentence(rlB, sr)) && /4,000 m² of floor area/.test(noSchemeSentence(rlB, sr)), noSchemeSentence(rlB, sr));
  // The scheme the lot had keeps its spread and its tick.
  check('no envelope: a mapped height still draws its scheme', feasibilityStudy(openB).noScheme === undefined && scenarioRows(openB)[0].ok === true);

  // ---- a zone and nothing else: no height, no ratio, no plan's name ----
  // The path within the controls gives no storeys or floor area, and takes no tick in its scenario row, the overview or the CSV.
  const TICK = 'M0.6,2.1 L1.9,3.3 L4.4,0.6';   // the ✓ okMark draws
  const ZERO = /\b0 storeys|\b0 ?m²|\b0 sqm|\b0 ?m to the roof/;
  const pathRow = (html: string) => html.match(/<td>Within the controls<\/td>.*?<\/tr>/)?.[0] ?? '';
  const zoneOnly: FeasibilityBundle = { ...bundle, controls: { zoneCode: 'MU1', heritage: [] }, existing: [] };
  const sz = feasibilityStudy(zoneOnly);
  const zRows = scenarioRows(zoneOnly, sz);
  const zDeck = deck(zoneOnly), zCsv = feasibilityCsv(zoneOnly);
  check('zone only: no scheme, and the path within the controls gives no figures and takes no mark', sz.noScheme === 'noHeight' && zRows.length === 1
    && zRows[0].ok === undefined && zRows[0].storeys === undefined && zRows[0].gfa === undefined && sz.bonus === undefined && sz.max === undefined, JSON.stringify(zRows));
  check('zone only: nothing reads "0 storeys" or "0 m²", in the deck or the CSV', !ZERO.test(zDeck.html) && !ZERO.test(zCsv), (zDeck.html + zCsv).match(ZERO)?.[0]);
  check('zone only: the overview\'s row takes no tick', !!pathRow(zDeck.html) && !pathRow(zDeck.html).includes(TICK), pathRow(zDeck.html));
  check('zone only: no path is compliant in the CSV', !/^SCENARIOS,.*,yes\r?$/m.test(zCsv), zCsv.split('\r\n').filter((l) => l.startsWith('SCENARIOS')).join(' | '));
  check('zone only: the narrative says the LEP sets no height or ratio, and leaves the envelope to the DCP',
    /The LEP maps no height of building and no floor space ratio at the site/.test(zDeck.slides[0].narrative ?? '') && /DCP/.test(zDeck.slides[0].narrative ?? ''), zDeck.slides[0].narrative);

  // ---- a zone that takes no building type: the study builds nothing, so the path is not a ticked scheme of 0 m² ----
  const noType: [string, FeasibilityBundle['controls']][] = [
    ['R2 with a height and a ratio', { zoneCode: 'R2', maxHeightM: 8.5, fsr: 0.5, heritage: [] }],
    ['R2 with neither', { zoneCode: 'R2', heritage: [] }],
  ];
  for (const [name, controls] of noType) {
    const nb: FeasibilityBundle = { ...bundle, controls, existing: [] };
    const ns = feasibilityStudy(nb);
    const nr = scenarioRows(nb, ns).find((r) => r.id === 'withinControls')!;
    const nDeck = deck(nb), row = pathRow(nDeck.html);
    check(`no building type (${name}): the path gives no figures and takes no mark`, ns.base.archetype === 'none' && nr.ok === undefined && nr.storeys === undefined && nr.gfa === undefined
      && !/show this one/.test(nr.note), JSON.stringify(nr));
    check(`no building type (${name}): the overview's row has no tick and no zero`, !!row && !row.includes(TICK) && !/>0<\/td>/.test(row), row);
    check(`no building type (${name}): nothing reads "0 storeys" or "0 m²"`, !ZERO.test(nDeck.html) && !ZERO.test(feasibilityCsv(nb)), (nDeck.html + feasibilityCsv(nb)).match(ZERO)?.[0]);
  }

  // ---- a lot too narrow for the setbacks: the height holds storeys, the setbacks leave no plate ----
  // 10 m wide, 30 m deep, 12 m (three storeys): 6 m off each side leaves nothing. The reason is the setbacks, not the height.
  const nLon = 10 / (111320 * Math.cos((-33.9 * Math.PI) / 180)), nLat = 30 / 110574;
  const narrow: FeasibilityBundle = {
    ...bundle, existing: [], siteAreaSqm: 300,
    controls: { zoneCode: 'R4', maxHeightM: 12, heritage: [] },
    siteRing: [[151.21, -33.9], [151.21 + nLon, -33.9], [151.21 + nLon, -33.9 + nLat], [151.21, -33.9 + nLat], [151.21, -33.9]],
  };
  const sn = feasibilityStudy(narrow), nSay = noSchemeSentence(narrow, sn);
  check('narrow lot: the setbacks, not the height, leave no scheme', sn.noScheme === 'noPlate' && sn.base.storeysByHeight === 3 && sn.base.storeys === 0, JSON.stringify({ why: sn.noScheme, byHeight: sn.base.storeysByHeight }));
  check('narrow lot: the sentence names the storeys the height holds and the setbacks that leave no plate',
    /holds 3 storeys/.test(nSay) && /6 m from the side/.test(nSay) && /no floor plate/.test(nSay) && !/no room for a storey/.test(nSay), nSay);
  const nDeck = deck(narrow);
  check('narrow lot: no spread of nothing, no "0 storeys", no tick on the path', nDeck.slides.map((sl) => sl.id).join(',') === '01_feasibility,02_controls_and_assumptions'
    && !ZERO.test(nDeck.html) && !pathRow(nDeck.html).includes(TICK), nDeck.slides.map((sl) => sl.id).join(','));
  // What stands on it is not told the LEP maps no envelope: a height is mapped.
  const narrowStanding = deck({ ...narrow, existing: [{ footprintSqm: 120, heightM: 6.2 }] });
  const standsNarr = narrowStanding.slides.find((sl) => /stands_today/.test(sl.id))?.narrative ?? '';
  check('narrow lot: what stands is not told the LEP maps no envelope', !!standsNarr && !/maps no envelope/.test(standsNarr), standsNarr);
  // A height under one storey is still the height's doing.
  const lowB: FeasibilityBundle = { ...bundle, existing: [], controls: { zoneCode: 'R4', maxHeightM: 4, heritage: [] } };
  const lowS = feasibilityStudy(lowB);
  check('too low: a height under one storey says so', lowS.noScheme === 'tooLow' && /no room for a storey/.test(noSchemeSentence(lowB, lowS)), String(lowS.noScheme));

  // ---- transport oriented development ----
  // In a TOD area of the Housing SEPP, an R2 lot 9.5 m and 0.5:1 under its LEP takes a residential flat building to
  // 22 m and 2.5:1: a path of its own, with its spread and its compliance sheet, the 2% affordable housing named.
  const todB: FeasibilityBundle = { ...bundle, existing: [], policyAtSite: [{ kind: 'tod', name: 'Homebush' }], controls: { zoneCode: 'R2', maxHeightM: 9.5, fsr: 0.5, heritage: [] } };
  const todS = feasibilityStudy(todB), todRows = scenarioRows(todB, todS), todRow = todRows.find((r) => r.id === 'tod');
  check('TOD: the SEPP lifts an R2 lot to 22 m and 2.5:1, a path of its own', !!todRow && todRow.ok === true && /TOD CONTROLS/.test(todRow.label) && /Homebush TOD area/.test(todRow.note) && /2% of the floor area/.test(todRow.note)
    && !!todS.todY && todS.todY.heightM <= 22 + 1e-6 && todS.todY.gfa <= 2.5 * 2000 + 1 && todS.todY.gfa > 0.5 * 2000, JSON.stringify(todRow));
  const todDeck = deck(todB), todIds = todDeck.slides.map((sl) => sl.id);
  check('TOD: its spread and its compliance pages', todIds.some((x) => /_tod$/.test(x)) && todIds.some((x) => /_tod_plan_and_separation$/.test(x)) && todIds.some((x) => /_tod_shadow$/.test(x)) && todIds.some((x) => /_tod_solar_access$/.test(x)), todIds.join(','));
  const todSpread = todDeck.slides.find((sl) => /_tod$/.test(sl.id))!;
  check('TOD: the spread holds it to the TOD\'s height, ratio, lot width and affordable housing', /22m \(TOD\)/.test(todSpread.figureHtml) && /2\.50:1 \(TOD\)/.test(todSpread.figureHtml) && /Lot width \(TOD\)/.test(todSpread.figureHtml) && /Affordable housing \(TOD\)/.test(todSpread.figureHtml));
  check('TOD: the controls table says what the SEPP permits', feasibilityRows(todB, todS).some((r) => r.label === 'TRANSPORT ORIENTED DEVELOPMENT' && /residential flat buildings to 22 m/.test((r.controls ?? []).join(' '))));
  // Where the LEP is already more generous, the SEPP lifts nothing: no path, the table says so.
  const richB: FeasibilityBundle = { ...todB, controls: { zoneCode: 'R4', maxHeightM: 30, fsr: 3, heritage: [] } };
  const richS = feasibilityStudy(richB);
  check('TOD: an LEP more generous than the SEPP stands, and no TOD path', !richS.todY && !scenarioRows(richB, richS).some((r) => r.id === 'tod') && /already match or better/.test(feasibilityRows(richB, richS).find((r) => r.label === 'TRANSPORT ORIENTED DEVELOPMENT')?.controls?.join(' ') ?? ''));
  // In Ku-ring-gai's Killara precinct the alternative replaced the SEPP's TOD: its maps are the LEP's, named as such.
  const krgB: FeasibilityBundle = { ...bundle, existing: [], policyAtSite: [], station: { name: 'KILLARA RAILWAY STATION', distanceM: 287 },
    controls: { zoneCode: 'R4', maxHeightM: 18.5, fsr: 1.3, lgaName: 'KU-RING-GAI', epiName: 'Ku-ring-gai Local Environmental Plan 2015', heritage: [] } };
  const krgS = feasibilityStudy(krgB), krgDeck = deck(krgB);
  check('Ku-ring-gai: the alternative TOD read, no TOD path', krgS.tod?.regime === 'alternative' && krgS.tod.name === 'Killara' && !krgS.todY, JSON.stringify(krgS.tod));
  const krgRow = feasibilityRows(krgB, krgS).find((r) => r.label === 'STATION PRECINCT, ALTERNATIVE TOD');
  check('Ku-ring-gai: the controls table names the alternative, when it began, and what it does not read', !!krgRow && /Ku-ring-gai's Killara station precinct/.test(krgRow.controls!.join(' ')) && /14 November 2025/.test(krgRow.controls!.join(' '))
    && /affordable housing/.test(krgRow.controls!.join(' ')) && /13 June 2025/.test(krgRow.controls!.join(' ')), JSON.stringify(krgRow));
  const krgComp = krgDeck.slides.find((sl) => isTestPage(sl.id, 'solar'))!;
  check('Ku-ring-gai: the feasibility criterion names the alternative TOD', /Ku-ring-gai's alternative TOD controls/.test(krgComp.figureHtml));
  check('Ku-ring-gai: the spread\'s sources say the LEP\'s are the alternative\'s', /Ku-ring-gai's alternative TOD controls, in force from 14 November 2025/.test(krgDeck.slides.find((sl) => /_within_controls$/.test(sl.id))!.sources ?? ''));
  // Beyond the precinct, or in another council, none of this.
  check('Ku-ring-gai: 900 m out, no precinct', feasibilityStudy({ ...krgB, station: { name: 'KILLARA RAILWAY STATION', distanceM: 900 } }).tod === undefined);
}

if (failures.length) {
  console.error(`${failures.length} failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('feasibility: all checks pass');
