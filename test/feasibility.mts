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

import { computeFeasibility, storeysUnder, archetypeFor, edgeKinds, ringArea, futureHeight, withFour, existingSummary, standingStoreys, DEFAULT_ASSUMPTIONS, PARKING_RATES, UNIT_KINDS, ADG_MINIMUM, type XY } from '../src/lib/feasibility.js';
import { sunBands, bandOf } from '../src/render/facadeElevation.js';
import { schemeBlocks, groundShadow, shadowBeyond, winterSun } from '../src/lib/solarAccess.js';
import { shadowHull } from '../src/lib/shadows.js';
import { withTemplate, templateFor, deckFamilies, vivid, shadeHex, tint, deckLook, TEMPLATES, duoShade } from '../src/render/template.js';
import { zoneFill } from '../src/render/lepPalette.js';
import { lmrForLot } from '../src/lib/lmr.js';
import { unitLibrary, unitFor, unitReach, UNIT_FIT, UNIT_SHORT_M, type LibraryUnit } from '../src/lib/unitLibrary.js';
import { unitFloor, unitSolids, unitSkin, unitNotch, unitGround, boxSolids, plainRing, SKIN, UNIT_CUT_M, UNIT_SILL_M, UNIT_INKS, WALL_PLAIN, WALL_THIN } from '../src/render/unitAxo.js';
import { stitch, furnish, FURNITURE_M, type Shape } from '../src/render/unitFurniture.js';
import { groundTexture, floorMannerNamed, FLOOR_MANNERS, STYLE_MANNERS, FLAMINGO_KINDS, CANARY_KINDS } from '../src/render/floorManner.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DUO_GROUND, shade as axoShade, wallLit, KF_TOWN, KF_TREES, drawAxonometric, ruledWall, eyeLight, isYellow, CANARY_LEMON_WALLS, CANARY_YELLOW_WALLS, READER_LIT_WALLS } from '../src/render/axonometric.js';
import { massingInks } from '../src/render/atlasKit.js';
import { tierSpot, frontageMiddle, feasibilityStudy, scenarioRows, feasibilityRows, noSchemeSentence, renderFeasibilityDeck, feasibilityCsv, feasibilityJson, isTestPage, lotsShort, explodedFloors, pathSun, coverContents, linesClearOf, pathLook, pathDash, SHADOW_FLAT, massingScene, KF_STRATA_KEY_MM, type FeasibilityBundle, type Parcel, type ComparedId } from '../src/render/feasibilitySheet.js';
import { outlineDash } from '../src/render/feasibilitySunEye.js';
import { withAudit, type AuditSink, type AuditItem } from '../src/render/audit.js';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

const failures: string[] = [];
// (a path's own plan and shadow pages are gone, and the checks of them: Z. 2026-12, "there is no reason for plan view
// when we have isometric plans done i thing", and "there will be one shadow analysis for all options together")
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
// (Kingfisher's town, its trees and its ground as they were drawn before the three choices, Z. 2026-12: "dont use grey
// fills there i think. it should be bussy colourfill line like think", "maybe add more plantary", "maybe different
// trees, not sure."; its line model's checks below were written for them)
const kfToday = <T,>(run: () => T): T => withEnv('KINGFISHER_TOWN', 'today', () => withEnv('KINGFISHER_TREES', 'ring', () => withEnv('KINGFISHER_GROUND', 'plain', run)));
type DeckSlide = ReturnType<typeof renderFeasibilityDeck>['slides'][number];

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
  // (Z. 2026-12: no building stands on nothing. The storeys under it are two bars, front and back, and the tower stands
  // on the one along the street, as long as its plate allows and no wider than the bar)
  check('tower: the plate is held to its size, and stands on the bar along the street', tower.held === 'tower' && tower.plateSqm <= DEFAULT_ASSUMPTIONS.towerPlateMax + 40 && tower.plateSqm >= 0.8 * DEFAULT_ASSUMPTIONS.towerPlateMax
    && y.tiers.some((t) => /front building/.test(t.name) && t.to === 8), `${tower.held} ${tower.plateSqm.toFixed(0)}; ${y.tiers.map((t) => t.name).join(' | ')}`);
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
  // A height is to the ridge: a roof comes off it before its storeys are counted, one rule for the site plan's labels,
  // the table and the page of what stands (a house of 4.9 m read as two storeys, its neighbours of 4.3 and 4.5 m as one)
  const read = [4.3, 4.5, 4.9, 6.2, 7.7, 10.4].map((h) => standingStoreys({ heightM: h })).join(',');
  check('stands: storeys under the height less a roof', read === '1,1,1,2,2,3', read);
  check('stands: a recorded count stands as recorded', standingStoreys({ storeys: 4, heightM: 4.9 }) === 4 && standingStoreys({}) === undefined);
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
  // A path's lots are set against what stands as the shadow page draws and casts it: a building of no recorded height
  // at two storeys' height (it was left out of what a path's lots were set against, and cast at 6.2 m for its square
  // metres beside them)
  {
    // (a house lot over the south boundary, where what stands' own shadow falls)
    const south = [[151.2, -33.9003], [151.20043, -33.9003], [151.20043, -33.9], [151.2, -33.9], [151.2, -33.9003]];
    const low = (heightM?: number): FeasibilityBundle => ({ ...bundle, parcels: [{ rings: [south], numbers: ['1'], zone: 'R2' }], existing: [{ footprintSqm: 1060, ...(heightM ? { heightM } : {}), rings: [inner] }] } as unknown as FeasibilityBundle);
    const peakOf = (bb: FeasibilityBundle) => JSON.stringify(pathSun(bb, feasibilityStudy(bb), 'withinControls')?.shadow?.hours ?? null);
    const unknown = peakOf(low()), nominal = peakOf(low(6.2)), lower = peakOf(low(1));
    check('a path\'s shadow: against what stands of no recorded height at two storeys, as the page casts it', unknown !== 'null' && unknown === nominal && unknown !== lower, `${unknown} | at 6.2 m ${nominal} | at 1 m ${lower}`);
  }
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
    // (this asserted the path and what stands were one model, the path's: what stands was drawn, cast and tested rebuilt
    // to the study's floors, a house measured at 4.9 m modelled at 7.7 m. Now they are two, of the same buildings at the
    // same storeys and so the same floor area: what stands at the heights it is measured at, the path at the study's.)
    check('rebuilt: over the controls, it is a path, a model apart from what stands, of the same floor area', !!sf.retained && !!sf.standing && sf.retained !== sf.standing
      && Math.abs(sf.retained.gba - sf.standing.gba) < 1 && sf.retained.storeys === sf.standing.storeys && scenarioRows(four, sf).some((r) => r.id === 'rebuiltAsStands'),
      `${sf.retained?.gba} against ${sf.standing?.gba}`);
    // what stands at its measured heights: each building's storeys share its height (the one of no recorded height at
    // the nominal two storeys' the plans cast it at), the scheme as tall as its tallest, its prisms topped where it is
    const tops = sf.standing ? schemeBlocks(sf.standing).map((bl) => bl.z1.toFixed(1)).sort().join(',') : '';
    check('what stands: at the heights it is measured at, not the study\'s floors', !!sf.standing && near(sf.standing.heightM, 10.4, 1e-6) && tops === '10.4,10.4,6.2,7.7'
      && sf.standing.tiers.every((t) => !!t.storeyM) && !!sf.retained && sf.retained.tiers.every((t) => !t.storeyM) && sf.retained.heightM > sf.standing.heightM,
      `${sf.standing?.heightM} m, tops ${tops}, the path ${sf.retained?.heightM} m`);
    // what stands is not apartments: its sun is its facades', no apartment counted; its shadow is set against the
    // neighbours alone, not against itself
    const standsSun = pathSun(four, sf, 'standsToday'), rebuiltSun = pathSun(four, sf, 'rebuiltAsStands');
    check('what stands: no apartments counted, its facades\' sun only', !!standsSun && standsSun.apartments === undefined && !!rebuiltSun?.apartments, String(standsSun?.apartments?.units.length));
    // What stands is tested first, and the path that rebuilds it too. Z. 2026-12: "there is no reason for plan view
    // when we have isometric plans done i thing. so there will be simple plan analysis / scenario axonometric plans /
    // shadow complience / sun eye views / solar analysis"; "there will be one shadow analysis for all options
    // together". A path keeps its spread and its floors page; its separations are on its floors page, or on its
    // spread where it has none, and its shadow is a row of the one shadow page.
    const deck = renderFeasibilityDeck(four, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const ids = deck.slides.map((sl) => sl.id);
    const gone = (xs: string[]) => !xs.some((i) => /_(plan_and_separation|shadow|solar_access|views_from_the_sun)$/.test(i));
    const shadowPageOf = (d: typeof deck) => d.slides.find((sl) => /_shadow_compliance$/.test(sl.id));
    const standsAt = ids.findIndex((i) => /_stands_today$/.test(i));
    check('compliance: what stands is tested on its spread, its separations there, and no page of a path\'s own plan, shadow or sun is left', standsAt > 0 && gone(ids)
      && /ADG 3F-1 separation/.test(deck.slides[standsAt].figureHtml), ids.join(' '));
    // Z. 2026-11: "do the compliance sheets for every scenario produced", "even for this" (the path that rebuilds what stands)
    const rebuiltAt = ids.findIndex((i) => /_rebuilt_as_stands$/.test(i)), fourShade = shadowPageOf(deck);
    check('compliance: every scenario with a spread is tested, the path that rebuilds what stands too: its separations on its spread, its shadow a row of the shadow page', rebuiltAt > 0
      && /ADG 3F-1 separation/.test(deck.slides[rebuiltAt].figureHtml) && !/_rebuilt_as_stands_floors$/.test(ids[rebuiltAt + 1] ?? '') && !!fourShade && /Rebuilt as existing<\/td>/.test(fourShade.figureHtml), ids.join(' '));
    // Z. 2026-11: "place the compliance sheet right after the scenario page"
    check('compliance: a path\'s floors page straight after its spread; the shadow page after every path\'s, before the controls', ids.filter((i) => /_floors$/.test(i)).every((i) => ids[ids.indexOf(i) - 1] === i.replace(/_floors$/, ''))
      && ids.indexOf(fourShade?.id ?? '') === ids.length - 4 && /_sun_eye_views$/.test(ids[ids.length - 3]) && /_solar_analysis$/.test(ids[ids.length - 2]) && /_controls_and_assumptions$/.test(ids[ids.length - 1]), ids.join(' '));
    // The rebuilt path's words are the controls it is over and the height it is rebuilt to. On 86, 88-90, 94 Maroubra
    // Road its page said "over the LEP's height and floor space ratio" beside its own table's 0.41:1 against 0.50:1,
    // and "rebuilt on its footprint to the height it stands at" at 10.8 m, where what stands is read at 10.4 m.
    // Here (1,263 m² against the 0.50:1's 1,000 m²) it is over both, and rebuilt at three storeys of 3.1 m and its roof.
    const rebuilt = deck.slides[rebuiltAt];
    check('rebuilt: over the height and the ratio, its words say both', /It is over the LEP's height of building and floor space ratio, so it needs a clause 4\.6 variation/.test(rebuilt.narrative)
      && /It is over the LEP's height of building and floor space ratio/.test(rebuilt.sources) && /over the LEP's height of building and floor space ratio/.test(scenarioRows(four, sf).find((r) => r.id === 'rebuiltAsStands')!.note), `${rebuilt.narrative} | ${rebuilt.sources}`);
    check('rebuilt: at the storeys it stands at, not "to the height it stands at", where its height is not what stands\' (10.8 m against 10.4 m), and the page says why',
      /rebuilt on the same footprint and storeys/.test(rebuilt.narrative) && !/same footprint and height/.test(rebuilt.narrative) && /The 10\.8m is 3 storeys at the study's floor-to-floor height plus the roof\. The buildings measure 10\.4m\./.test(rebuilt.narrative)
      && /at its storeys/.test(scenarioRows(four, sf).find((r) => r.id === 'rebuiltAsStands')!.note), rebuilt.narrative);
    // R2 takes no flat building: the path is there because the LEP gives the site no building, and it says so; no
    // "more than within the controls", of a scheme of nothing
    check('rebuilt: in a zone that takes no flat building, the page says so, and sets it against no scheme of nothing', /\(none here: R2 permits no residential flat building, shop-top housing or office building\)/.test(rebuilt.sources)
      && !/more than within the controls/.test(rebuilt.narrative) && /existing use rights, as the zone no longer permits apartments/.test(rebuilt.narrative), `${rebuilt.narrative} | ${rebuilt.sources}`);
    // the same buildings at 10.8 m, three storeys and the roof, under a 0.70:1: over the height, within the ratio, at its height
    const atHeight: FeasibilityBundle = { ...four, controls: { ...four.controls, fsr: 0.7 }, existing: four.existing!.map((e) => (e.heightM === 10.4 ? { ...e, heightM: 10.8 } : e)) };
    const atDeck = renderFeasibilityDeck(atHeight, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const atRebuilt = atDeck.slides.find((sl) => /_rebuilt_as_stands$/.test(sl.id))!;
    check('rebuilt: over the height but within the ratio, it says it is within the ratio, never over it', !!atRebuilt && /It is over the LEP's height of building but within its floor space ratio, so it needs a clause 4\.6 variation/.test(atRebuilt.narrative)
      && /It is over the LEP's height of building but within its floor space ratio/.test(atRebuilt.sources) && !/height of building and floor space ratio/.test(atRebuilt.narrative + atRebuilt.sources)
      && /over the LEP's height of building, within its floor space ratio/.test(scenarioRows(atHeight, feasibilityStudy(atHeight)).find((r) => r.id === 'rebuiltAsStands')!.note), `${atRebuilt?.narrative} | ${atRebuilt?.sources}`);
    check('rebuilt: at the height it stands at, it says so, with no height to explain', /rebuilt on the same footprint and height/.test(atRebuilt.narrative) && !/The buildings? measures? /.test(atRebuilt.narrative)
      && /to its height/.test(scenarioRows(atHeight, feasibilityStudy(atHeight)).find((r) => r.id === 'rebuiltAsStands')!.note), atRebuilt.narrative);
    // The controls page states the assumptions of the paths drawn. Maroubra Road's, the scheme within the controls none
    // (R2), gave the commercial efficiencies, "GFA 85% of GBA; NLA 90% of GFA", and no mix or sun, where every path it
    // drew was apartments at 72.5% and 85% in the 20/70/10 mix.
    const fourControls = deck.slides[ids.length - 1].figureHtml;
    check('controls: the assumptions of the apartments drawn, where the zone itself takes none: their efficiency, mix, plates and sun', /GFA 72\.5% of GBA residential; NSA 85% of residential GFA/.test(fourControls) && !/NLA 90% of GFA/.test(fourControls)
      && /<div class="l">mix<\/div><div class="v"><div>20% 1 bed at 50 m²/.test(fourControls) && /<div class="l">plates<\/div>/.test(fourControls) && /<div class="l">sun<\/div><div class="v"><div>21 June, 9 am/.test(fourControls), fourControls.slice(0, 3000));
    // a building under the controls is no path, but its compliance is still shown, before the designed massings'
    const lowB: FeasibilityBundle = { ...bundle, existing: [{ footprintSqm: 1060, heightM: 6.2, rings: [inner] }] };
    const lowS = feasibilityStudy(lowB), lowDeck = renderFeasibilityDeck(lowB, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false });
    const lowIds = lowDeck.slides.map((sl) => sl.id), lowShade = shadowPageOf(lowDeck);
    check('compliance: what stands under the controls is no path, yet its compliance is shown: its separations on its spread, its shadow\'s figures the shadow page\'s first row',
      lowS.retained === undefined && !!lowS.standing && /ADG 3F-1 separation/.test(lowDeck.slides.find((sl) => /_stands_today$/.test(sl.id))?.figureHtml ?? '')
      && !!lowShade && /Existing buildings<\/td>(?:(?!<\/tr>)[\s\S])*?<td[^>]*>(?:\d[^<]*|none)<\/td>(?:(?!<\/tr>)[\s\S])*?(?:lots?|none|heritage|park|not measured)/.test(lowShade.figureHtml)
      && lowShade.figureHtml.indexOf('Existing buildings</td>') < lowShade.figureHtml.indexOf('Within the controls</td>'), lowIds.join(' '));
    check('compliance: then the designed massings\'', lowIds.filter((i) => /_floors$/.test(i)).length >= 1 && lowIds.filter((i) => /_floors$/.test(i)).every((i) => !/stands_today/.test(i) && lowIds.indexOf(i) > lowIds.findIndex((x) => /_stands_today$/.test(x))), lowIds.join(' '));
    // Page 01 gives what stands by its table's measure, its floor area, and the gain on the same measure: it gave its
    // gross building area and took it from the controls' floor area ("about 556 m²: redevelopment within the controls
    // adds about 4,444 m²", the table beside it ≈ 403 m²)
    const words = (h: string | undefined) => (h ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const num = (t: string) => Number(t.replace(/,/g, ''));
    const said01 = words(lowDeck.slides[0].narrative), m01 = /The site has about ([\d,]+) m² of existing floor area\. Redeveloping within the controls adds about ([\d,]+) m²/.exec(said01);
    // (and the gain is the sum of the two figures as written, the controls' floor area less what stands')
    check('page 01: what stands by its floor area, as its table gives it, the gain on the same measure', !!m01 && !!lowS.standing && num(m01[1]) === Math.round(lowS.standing.gfa)
      && num(m01[2]) === num(/the site fits [^.]* with ([\d,]+) m² of floor area/.exec(said01)?.[1] ?? 'NaN') - num(m01[1]), said01);
    // the storeys of what stands as its plan labels them: four buildings of two, three and three storeys and one of no
    // recorded height are "2 to 3 storeys", on page 03 and on page 01 (they were "about 3 storeys", the tallest's for all)
    const said03 = words(deck.slides[standsAt].narrative), said01four = words(deck.slides[0].narrative);
    check('pages 01 and 03: the storeys of what stands as its plan labels them, a range where they differ', /^Four buildings of 2 to 3 storeys cover /.test(said03)
      && /The existing buildings \(2 to 3 storeys, /.test(said01four) && /^A building of about 2 storeys covers /.test(words(lowDeck.slides.find((sl) => /_stands_today$/.test(sl.id))?.narrative)), `${said03} | ${said01four}`);
    // Page 03's note says how the storeys of what stands are read, from the constants that read them (standingStoreys),
    // so a reader can redo them from the page: the roof allowance off the height, the floor to floor into the rest,
    // rounded, one at least, and the site's own heights worked. It said "the height at 3.1m a storey" after the roof
    // came off the height first, and 4.9 m read as one storey against the page's own words. Three houses of no recorded
    // storeys, 9.2, 6.2 and 4.9 m to the ridge: 2, 2 and 1 storeys; and with a roof allowance of 2.5 m, 2, 1 and 1.
    {
      const strip = (w0: number, w1: number) => [[w0, -33.89995], [w1, -33.89995], [w1, -33.8996], [w0, -33.8996], [w0, -33.89995]];
      const houses: FeasibilityBundle = { ...bundle, existing: [{ footprintSqm: 300, heightM: 9.2, rings: [strip(151.20005, 151.20015)] }, { footprintSqm: 300, heightM: 6.2, rings: [strip(151.20016, 151.20026)] }, { footprintSqm: 300, heightM: 4.9, rings: [strip(151.20027, 151.20038)] }] };
      const ruleOf = (bb: FeasibilityBundle) => {
        const note = renderFeasibilityDeck(bb, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false }).slides.find((sl) => /_stands_today$/.test(sl.id))?.sources ?? '';
        const m = /Storeys are the height less ([\d.]+)m for the roof, divided by ([\d.]+)m per storey \(an apartment storey, as the source gives no use\), rounded, and at least one: (.+?)\. Floor area is each footprint times its storeys/.exec(note);
        return { note, roof: Number(m?.[1]), floor: Number(m?.[2]), reads: [...(m?.[3] ?? '').matchAll(/([\d.]+)m (?:reads )?as (\d+)/g)].map((r) => [Number(r[1]), Number(r[2])]) };
      };
      const redo = (r: ReturnType<typeof ruleOf>) => r.reads.length === 3 && r.reads.every(([h, n]) => n === Math.max(1, Math.round((h - r.roof) / r.floor)) && n === standingStoreys({ heightM: h }, r.floor, r.roof));
      const at15 = ruleOf(houses);
      check('page 03: the note gives the storey rule from the constants that read the storeys, and the site\'s heights worked by it', at15.roof === DEFAULT_ASSUMPTIONS.roofAllowance && at15.floor === existingSummary(houses.existing!)!.storeyM
        && at15.floor === 3.1 && redo(at15) && JSON.stringify(at15.reads) === JSON.stringify([[9.2, 2], [6.2, 2], [4.9, 1]]) && /: 9\.2m reads as 2 storeys, 6\.2m as 2 and 4\.9m as 1\. /.test(at15.note) && !/the height at 3\.1m a storey/.test(at15.note), at15.note);
      const was = DEFAULT_ASSUMPTIONS.roofAllowance;
      let at25: ReturnType<typeof ruleOf>;
      try { DEFAULT_ASSUMPTIONS.roofAllowance = 2.5; at25 = ruleOf(houses); } finally { DEFAULT_ASSUMPTIONS.roofAllowance = was; }
      check('…and follows them: a 2.5 m roof allowance reads 6.2 m as one storey, and the note says so', at25.roof === 2.5 && redo(at25) && JSON.stringify(at25.reads) === JSON.stringify([[9.2, 2], [6.2, 1], [4.9, 1]]), at25.note);
    }
    // The shadow page's figures are of the ground beyond each one's own footprint (each was charged for the ground its
    // own building stands on, a quarter to four fifths of its figure): what stands' at its measured height against the
    // neighbours, a path's against them and what stands
    {
      const table = /data-shadow-adds="1"([\s\S]*?)<\/table>/.exec(lowShade?.figureHtml ?? '')?.[1] ?? '';
      const figs = (name: string) => [...(new RegExp(`${name}<\\/td>((?:(?!<\\/tr>)[\\s\\S])*)`).exec(table)?.[1] ?? '').matchAll(/<td class="r">([\d,]+|none)<\/td>/g)].map((m) => (m[1] === 'none' ? 0 : num(m[1])));
      const pts = lowB.siteRing.slice(0, -1), lat = pts.reduce((t, q) => t + q[1], 0) / pts.length, lon = pts.reduce((t, q) => t + q[0], 0) / pts.length;
      const noon = winterSun(lat, lon, [12 * 60])[0];
      const standsB = schemeBlocks(lowS.standing!), pathB = schemeBlocks(pathSun(lowB, lowS, 'withinControls')!.y);
      const standsHull = shadowHull(lowS.standing!.tiers[0].plate[0], 6.2, noon.altitudeDeg, noon.azimuthDeg, 1)!;
      const plates = (bs: typeof standsB) => bs.filter((bl) => bl.z0 < 0.01).map((bl) => bl.rings);
      const standsNoon = shadowBeyond(groundShadow(standsB, noon), [], plates(standsB)).areaSqm, pathNoon = shadowBeyond(groundShadow(pathB, noon), [standsHull], plates(pathB)).areaSqm;
      // (what stands' own plate under its shadow at noon; the path's mostly under what stands')
      const wholeNoon = shadowBeyond(groundShadow(standsB, noon)).areaSqm;
      check('shadow compliance: what stands\' figure, and a path\'s, the ground beyond its own footprint', figs('Existing buildings')[1] === Math.round(standsNoon) && figs('Within the controls')[1] === Math.round(pathNoon)
        && near(wholeNoon - standsNoon, Math.abs(ringArea(lowS.standing!.tiers[0].plate[0])), 2) && /New shadow: ground, in m², shaded on 21 June outside a building's footprint/.test(lowShade?.figureHtml ?? ''), `${figs('Existing buildings')} against ${Math.round(standsNoon)}; ${figs('Within the controls')} against ${Math.round(pathNoon)} (what stands ${Math.round(wholeNoon)} with its footprint)`);
    }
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
    check('a path that builds nothing has no spread: the deck goes from the overview to the scheme the policy gives', r2Ids === '01_feasibility,02_low_mid_rise,03_low_mid_rise_floors,04_shadow_compliance,05_sun_eye_views,06_solar_analysis,07_controls_and_assumptions', r2Ids);
    check('…and keeps its row in the overview, with no page', /Within the controls<\/td>(?:.(?!<\/tr>))*>—<\/td><\/tr>/.test(r2Deck.slides[0].figureHtml) && /Low and mid-rise housing<\/td>(?:.(?!<\/tr>))*>02<\/td><\/tr>/.test(r2Deck.slides[0].figureHtml));
    const bare = renderFeasibilityDeck({ ...r2, lmrCentre: undefined }, { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false }).slides.map((sl) => sl.id).join(',');
    check('…and a site with no path at all is its overview and its controls', bare === '01_feasibility,02_controls_and_assumptions', bare);
    check('LMR: it is a path, after the controls', scenarioRows(r2, sr).map((r) => r.id).join(',') === 'withinControls,lowMidRise', scenarioRows(r2, sr).map((r) => r.id).join(','));
    // Its eligibility is to confirm, as the bonus's is, so it takes the dash, not the tick: the overview's table was the
    // one page that called it compliant, while its own page ended "Eligibility to confirm".
    check('LMR: its mark waits on eligibility: the dash, in the table and on the overview', scenarioRows(r2, sr).find((r) => r.id === 'lowMidRise')?.ok === null
      && /Low and mid-rise housing<\/td>(?:(?!<\/tr>)[\s\S])*?<line x1="1" y1="2" x2="4" y2="2"/.test(r2Deck.slides[0].figureHtml), JSON.stringify(scenarioRows(r2, sr).find((r) => r.id === 'lowMidRise')?.ok));
    // and the controls page states its assumptions: the apartments', and its own roof, a flat one under its 9.5 m
    const r2Controls = r2Deck.slides[r2Deck.slides.length - 1].figureHtml;
    check('LMR: the controls page gives the apartments\' assumptions and the path\'s own roof', /GFA 72\.5% of GBA residential/.test(r2Controls) && /<div class="l">sun<\/div>/.test(r2Controls)
      && /0\.2 m for low and mid-rise housing \(flat roof, no plant\)/.test(r2Controls), r2Controls.slice(0, 3000));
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
  // Z. 2026-11: "place the compliance sheet right after the scenario page". (And, Z. 2026-12, "finish this" of the
  // floors as an exploded isometric: a path with a floor to draw, here the one reshaped to a bar, has a page of its
  // floors after its spread.) Then, Z. 2026-12: "there is no reason for plan view when we have isometric plans done i
  // thing. so there will be simple plan analysis / scenario axonometric plans / shadow complience / sun eye views /
  // solar analysis"; "there will be one shadow analysis for all options together". A path's plan, shadow, solar access
  // and views from the sun are gone; the shadow page, every path's on it, stands after them.
  // (Z. 2026-12, "please check we produce whole buildings": each path here a whole building, none a ring round a slot,
  // and each with its floors)
  check('deck: the paths side by side, a spread each with its floors where it has them straight after it, the one shadow page, the controls last', pages === ['01_feasibility', '02_stands_today',
    '03_within_controls', '04_within_controls_floors', '05_reshaped', '06_reshaped_floors', '07_affordable_bonus', '08_affordable_bonus_floors', '09_envelope_to_height', '10_envelope_to_height_floors',
    '11_shadow_compliance', '12_sun_eye_views', '13_solar_analysis', '14_controls_and_assumptions'].join(','), pages);
  check('overview: several lots in one line of the figure, as lot/plan, the rest counted', lotsShort('Lot 1 - DP 965310') === 'Lot 1 - DP 965310' && lotsShort('Lot 1 - DP 965310; Lot 10 - DP 1118472; Lot 1 - DP 36591') === '3 lots: 1/DP965310, 10/DP1118472, 1/DP36591'
    && /^5 lots: .* \+ 3 more$/.test(lotsShort('Lot 1 - DP 965310; Lot 10 - DP 1118472; Lot 1 - DP 36591; Lot 4 - DP 12345; Lot 5 - DP 12345')) && lotsShort(undefined) === '—');
  // Z. 2026-12, of the first page's aerial with its lots filled by their zone: "plan on second page doesnt look right.
  // use crop from site analysis layout instead". The page draws the site report's own site plan now, its checks in
  // test/feasibility-site-plan.mts; here, that the photograph and the site's line stayed and the zones went with the old
  // plan. (Before, Z. 2026-11: "keep the aerial map there, but simplify the zoning"; "no white outlines on black lines".)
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
    check('overview: the photograph kept, the site report\'s plan on it, no zone filled, lined or written', /<image href="data\/aerial-0\.jpg"/.test(ov.figureHtml) && n(/<clipPath id="plan-site-aerial"/g) === 1
      && n(/data-zone-(area|edge|label)="1"/g) === 0 && n(/HOB = /g) === 0, `${n(/data-zone-(area|edge|label)="1"/g)} zone marks`);
    for (const theme of ['flamingo', 'kingfisher', 'heron', 'canary']) {
      const f = first(pictured, theme).figureHtml;
      check(`overview: ${theme}'s site line has no white line under it`, /<path d="[^"]+" fill="#[0-9a-f]{6}" fill-opacity="0\.08" stroke="#[0-9a-f]{6}" stroke-width="0\.7"/.test(f) && !/stroke="#ffffff" stroke-width="(1\.9|2\.4)"/.test(f));
    }
    check('overview: each lot its number alone, white on the photograph', n(/fill="#ffffff"[^>]*>2<\/text>/g) === 1 && n(/fill="#ffffff"[^>]*>4<\/text>/g) === 1 && n(/>NO\. \d/g) === 0);
    check('overview: the key names the lots by their numbers, and no zone', (ov.legend ?? []).some((e) => /and street numbers/.test(e.label)) && !(ov.legend ?? []).some((e) => /zone/.test(e.label)));
  }
  check('deck: every page an A3 atlas spread', (all.html.match(/<section class="slide atlas"/g) ?? []).length === 14);
  // Several drawings in one document: an id used twice would clip one with another's frame.
  const used = [...all.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const twice = used.filter((v, i) => used.indexOf(v) !== i);
  check('deck: no id is used twice', twice.length === 0, [...new Set(twice)].slice(0, 5).join(', '));
  check('deck: the kept bulk gets its spread, after what stands', deck(tall).slides.slice(1, 3).map((sl) => sl.id).join(',') === '02_stands_today,03_rebuilt_as_stands', deck(tall).slides.map((sl) => sl.id).join(','));
  check('deck: fewer paths, fewer pages', deck(openB).slides.length === 11 && deck(sliver).slides.length === 6,
    `${deck(openB).slides.length}, ${deck(sliver).slides.length}`);
  // (\s: short words are glued to the next by a no-break space, keepTogether)
  check('deck: the overview names each path\'s page', /Envelope\sto\sthe\sheight<\/td>(?:.(?!<\/tr>))*>09<\/td>/.test(all.html) && /Reshaped\sto\scomply<\/td>(?:.(?!<\/tr>))*>05<\/td>/.test(all.html));

  // ---- sun and shadow at mid winter, on the same lots ----
  const sunRows = feasibilityRows(bundle, s);
  const r4a = sunRows.find((r) => r.label === '4A. SOLAR ACCESS');
  check('sun: the controls table gives the share with two hours, and marks it', !!r4a && /^\d+% \(\d+ of \d+\)/.test(r4a.proposed?.[0] ?? '') && typeof r4a.ok === 'boolean', JSON.stringify(r4a));
  check('sun: the council not known, two hours are said to be assumed', /two hours assumed/.test(r4a?.controls?.join(' ') ?? ''), JSON.stringify(r4a?.controls));
  check('sun: no direct sunlight has its row', sunRows.some((r) => r.label === '4A. NO DIRECT SUNLIGHT'));
  // the feasibility's own pages say nothing of the sun: it has a spread of its own, after each path's
  const page = (id: string) => all.slides.find((sl) => sl.id === id)!;
  check('sun: the overview and the path\'s spread carry no sun', !/Sun 2\sh|of sun/.test(page('01_feasibility').figureHtml + (page('01_feasibility').narrative ?? ''))
    && !/stroke-width="0\.07"/.test(page('03_within_controls').figureHtml) && !/sun/i.test(page('03_within_controls').narrative ?? ''));
  check('sun: the scenarios still carry each drawn path\'s share for the open formats', scenarioRows(bundle, s).filter((r) => r.id !== 'standsToday').every((r) => /^\d+%$/.test(r.sun ?? '')),
    JSON.stringify(scenarioRows(bundle, s).map((r) => r.sun)));
  // Z. 2026-12: "there is no reason for plan view when we have isometric plans done i thing. so there will be simple
  // plan analysis / scenario axonometric plans / shadow complience / sun eye views / solar analysis". A path keeps its
  // spread, and its floors page where it has floors to draw; its own plan, shadow, solar access and views from the sun
  // are gone, its shadow a row of the one shadow page (whose checks are at the end of this file).
  const hasPlan = (html: string) => html.includes('<clipPath id="plan-');
  // Z. 2026-11: "make the isometry here for the full half page and remove the plan: the plan is visible in shadow";
  // "keep the rule with full isometry everywhere". Every path's own spread draws its massing alone, the whole page.
  // (a path with no floors page: a lot 90 m square, its plates a perimeter round a courtyard, which no typical floor is
  // sketched for)
  const dLon90 = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat90 = 1 / 110574;
  const wideDeck = deck({ ...bundle, siteAreaSqm: 8100, siteRing: [[151.2, -33.9], [151.2 + 90 * dLon90, -33.9], [151.2 + 90 * dLon90, -33.9 + 90 * dLat90], [151.2, -33.9 + 90 * dLat90], [151.2, -33.9]] });
  const own = wideDeck.slides.find((sl) => sl.id === '03_within_controls')!;
  check('a path\'s spread: its massing the whole page; with no floors page, its separations a row of its table; the shadow page named', !!own && !wideDeck.slides.some((sl) => sl.id === '04_within_controls_floors') && !hasPlan(own.figureHtml) && /height="297mm"/.test(own.figureHtml) && /<td>ADG 3F-1 separation<\/td>/.test(own.figureHtml)
    && /Building separation is the shortest distance/.test(own.sources ?? '') && /The shadows of all options are on page 10\. All assumptions are on page 13\./.test(own.sources ?? ''), (own?.sources ?? '').slice(-200));
  check('a path\'s spread: one with a floors page names it and leaves its separations to it, and the floors page points back', /Typical floors and building separation are on page 06\. The shadows of all options are on page 11\. All assumptions are on page 14\./.test(page('05_reshaped').sources ?? '')
    && !/<td>ADG 3F-1 separation<\/td>/.test(page('05_reshaped').figureHtml) && /<td>ADG 3F-1 separation<\/td>/.test(page('06_reshaped_floors').figureHtml)
    // (the floors page's note kept short, its key saying what a separation's dimension is: Z. 2026-12, "simplify this")
    && !/Building separation is the shortest distance/.test(page('06_reshaped_floors').sources ?? '')
    && /The massing is on page 05\. The shadows of all options are on page 11\. All assumptions are on page 14\./.test(page('06_reshaped_floors').sources ?? ''), `${page('05_reshaped').sources} || ${page('06_reshaped_floors').sources}`);
  check('a path\'s spread: what stands draws its massing the whole page too, and no page but the overview has a plan', !hasPlan(page('02_stands_today').figureHtml) && /height="297mm"/.test(page('02_stands_today').figureHtml)
    && all.slides.filter((sl) => hasPlan(sl.figureHtml)).map((sl) => sl.id).join(',') === '01_feasibility', all.slides.filter((sl) => hasPlan(sl.figureHtml)).map((sl) => sl.id).join(','));
  {
    // an office scheme: no apartment's sun to test, but its shadow and its separations are
    const officeDeck = deck({ ...bundle, controls: { ...bundle.controls, zoneCode: 'E2' } }), oIds = officeDeck.slides.map((sl) => sl.id);
    const oSpread = officeDeck.slides.find((sl) => /_within_controls$/.test(sl.id)), oShade = officeDeck.slides.find((sl) => /_shadow_compliance$/.test(sl.id));
    check('compliance: a scheme with no apartments has its spread, its separations and its floor area tested, and its row on the shadow page', !!oSpread && !!oShade && /Within the controls<\/td>/.test(oShade.figureHtml)
      && /ADG 3F-1/.test(oSpread.figureHtml + (officeDeck.slides.find((sl) => /_within_controls_floors$/.test(sl.id))?.figureHtml ?? '')) && oSpread.figureHtml.includes('<td>Gross floor area</td>')
      && !oIds.some((i) => /_(plan_and_separation|shadow|solar_access|views_from_the_sun)$/.test(i)), oIds.join(','));
  }
  // the bands of sun hours in each style's own palette: six, blue short of two hours and warm from two, the neighbours apart
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const sunOf = (st: string) => withTemplate(st, () => ({ bands: sunBands(), f: deckFamilies(), none: bandOf(0).fill, four: bandOf(4.5).fill, top: bandOf(5.5).fill }));
  const styles = ['flamingo', 'kingfisher', 'canary'].map(sunOf), heronSun = sunOf('heron');
  const apart = (bands: { fill: string }[]) => bands.slice(1).every((x, i) => { const p2 = rgb(bands[i].fill), q2 = rgb(x.fill); return Math.hypot(p2[0] - q2[0], p2[1] - q2[1], p2[2] - q2[2]) > 40; });
  // Heron's are greys (Sami 2026-12, "make solar black white"): dark for no sun, lighter band by band to a pale grey
  check('sun bands: Heron\'s seven greys, dark for none, lighter band by band (told apart by their hatches too, test/heron-mono.mts)', heronSun.bands.length === 7
    && heronSun.bands.every((x) => { const [r, g, b2] = rgb(x.fill); return r === g && g === b2; }) && heronSun.bands.slice(1).every((x, i) => rgb(x.fill)[0] > rgb(heronSun.bands[i].fill)[0]), JSON.stringify(heronSun.bands.map((y) => y.fill)));
  check('sun bands: seven in each colour style after the lorikeet, blues short of two hours, green at two, warm from three, each apart from the next', styles.every(({ bands }) => bands.length === 7
    && bands.slice(0, 3).every((x) => { const [r, , b2] = rgb(x.fill); return b2 > r; }) && (([r, g, b2]) => g > r && g > b2)(rgb(bands[3].fill))
    && bands.slice(4).every((x) => { const [r, , b2] = rgb(x.fill); return r > b2; })
    && apart(bands)),
    JSON.stringify(styles.map((x) => x.bands.map((y) => y.fill))));
  check('sun bands: each colour style its own blues, every one topped by #FF5A3D at five hours and over (Flamingo by its coral, its palette\'s: Sami 2026-12-13); a boundary belongs to the band above', new Set([...styles, heronSun].map((x) => x.none)).size === 4
    && styles.every((x, i) => x.top === (i === 0 ? '#e8705a' : '#FF5A3D') && x.four !== x.top) && bandOf(0).label === 'none' && bandOf(0.25).label === 'under 1 h' && bandOf(2).label === '2–3 h' && bandOf(1.75).label === '1–2 h' && bandOf(4.5).label === '4–5 h' && bandOf(5).label === '5 h and over');
  // Z. 2026-11: "don't do white outlines on texts". No word of a plan has a halo.
  const overviewPlan = page('01_feasibility').figureHtml.slice(page('01_feasibility').figureHtml.indexOf('<clipPath id="plan-'));
  check('no word on a plan has a white outline round it', !/paint-order="stroke"/.test(overviewPlan));
  // Z. 2026-11: "our site, very thick black": it was one solid black line, 1.4 mm. Then: "the black site border line is
  // too thick. I think the border of the site is drawn differently, usually with a red centre-dot line, please check
  // it." A chain line, dash and dot, in the site's own red, as the site analysis sheet draws its boundary: on every
  // plan, on the ground of every massing and in the keys. (The first page's plan is the site report's since Z. 2026-12,
  // "use crop from site analysis layout instead", its outline that plan's, tested in test/feasibility-site-plan.mts;
  // the plans that are the study's own are the shadow page's.)
  {
    const shadowPlans = page('11_shadow_compliance').figureHtml;
    const siteStroke = /<path data-site="1" d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.6" stroke-dasharray="[\d.]+ [\d.]+ [\d.]+ [\d.]+"/.exec(shadowPlans)?.[1] ?? '';
    const reddish = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return r - Math.max(g, bl) > 40; };
    const onGround = /<path data-site d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)" stroke-dasharray="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)" stroke-linejoin="round"\/>/.exec(page('03_within_controls').figureHtml);
    check('the site a red chain line on the shadow page\'s plans, dash and dot, 0.6 mm: not black, not very thick', reddish(siteStroke) && !/data-site="1"[^>]*stroke="#000000"/.test(shadowPlans + overviewPlan), siteStroke);
    check('the site the same chain line on the massing\'s ground, its dash longer than its dot, and in the keys', !!onGround && onGround[1] === siteStroke && Number(onGround[3]) > 3 * Number(onGround[5]) && Number(onGround[3]) > 4 * Number(onGround[2])
      && [page('03_within_controls')].every((pg) => (pg.legend ?? []).some((e) => e.label === 'The site' && e.swatch.includes(`stroke="${siteStroke}"`) && /stroke-dasharray=/.test(e.swatch))), JSON.stringify(onGround?.slice(1)));
  }
  check('compliance: a lone option gets its spread and the shadow page, its shadow alone on it', ['02_within_controls', '03_shadow_compliance'].every((id) => deck(sliver).slides.some((sl) => sl.id === id)), deck(sliver).slides.map((sl) => sl.id).join(','));
  check('sun: what stands is given no sun', scenarioRows(bundle, s)[0].sun === undefined);
  const orange: FeasibilityBundle = { ...bundle, controls: { ...bundle.controls, lgaName: 'ORANGE' } };
  {
    // (a scheme of two buildings alike, as the reshaped path gives it: one row of the table for the two, the number of
    // each in it and on its own building; the headline and the table say the floor is one building's; neither is lifted)
    const twoUp = deck(orange).slides.find((sl) => /reshaped_floors$/.test(sl.id));
    const twoRows = floorTable(twoUp?.figureHtml ?? '');
    check('floors: a scheme of two buildings alike has one table row with the number of each, each number on its own building, and says the floor is each building\'s', !!twoUp && /<td>[^<]*, two buildings alike<\/td>/.test(twoUp.figureHtml + twoUp.textHtml)
      && twoRows.length === 1 && tierNos(twoRows[0][0]).join(' ') === '1 2' && badgesOf(twoUp.figureHtml).map((bd) => bd.n).sort().join(' ') === '1 2' && (twoUp.figureHtml.match(/<g data-exploded-tier="1">/g) ?? []).length === 2 && !/data-exploded-lift="1"/.test(twoUp.figureHtml)
      && /<td>[^<]*\d+ each<\/td>/.test(twoUp.figureHtml + twoUp.textHtml) && /^Storeys? [\d–]+ of both buildings (?:is|are|forms?) /.test(twoUp.narrative ?? ''), twoUp ? `${twoUp.narrative} ${[...(twoUp.figureHtml + twoUp.textHtml).matchAll(/<td>[^<]*(?:alike|each)[^<]*<\/td>/g)].map((m) => m[0]).join(' ')}` : 'no reshaped floors page');
  }
  check('sun: three hours asked outside Sydney, Newcastle and Wollongong', /receive 3 hours direct/.test(JSON.stringify(feasibilityRows(orange))) && /receive 3 hours direct/.test(deck(orange).slides.find((sl) => /_controls_and_assumptions$/.test(sl.id))!.figureHtml));
  const unbroken: FeasibilityBundle = { ...bundle, assumptions: { sun: { continuous: true } } };
  check('sun: feasibility_assumptions.json can ask the hours unbroken, and the pages say so', /unbroken/.test(JSON.stringify(feasibilityRows(unbroken))) && /unbroken/.test(deck(unbroken).slides.find((sl) => /_controls_and_assumptions$/.test(sl.id))!.figureHtml));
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
    // (the plan is the overview's, a path's own plan page gone; its massing its own spread's)
    const heronDeck = renderFeasibilityDeck(treed, meta, { theme: 'heron' });
    const hp = heronDeck.slides[0].figureHtml + heronDeck.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
    // (what is built, in the heaviest outline, was the scheme on a path's plan, and the neighbours white in a heavy black
    // line the overview's, before it drew the site report's plan: Z. 2026-12, "use crop from site analysis layout
    // instead". The plans left of the study's own are the shadow page's, every roof white in a fine dark line.)
    const heronShade = heronDeck.slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? '';
    check('heron: the shadow page\'s plans line plans, every roof white in a fine dark line', /data-shadow-roof="1" d="[^"]+" fill="none" stroke="#3c3c3c"/.test(heronShade) && /fill="#ffffff" stroke="#3c3c3c" stroke-width="0\.12"/.test(heronShade), heronShade.slice(heronShade.indexOf('data-shadow-roof') - 80, heronShade.indexOf('data-shadow-roof') + 120));
    // Z. 2026-11: "the Kingfisher isometry has different trees and people normally". A path's own spread keeps the
    // style's trees (Kingfisher's canopies, stamped; Canary's green crowns), where the white model drew every tree a
    // white disc in a grey line.
    {
      const whiteDisc = /<circle cx="[-\d.]+" cy="[-\d.]+" r="[\d.]+" fill="#ffffff" stroke="#8f8f8f" stroke-width="0\.1"\/>/;
      const kT = kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })), cT = renderFeasibilityDeck(treed, meta, { theme: 'canary' });
      const kIso = kT.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml, cIso = cT.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: Kingfisher\'s spread draws its own canopies, not white discs', !whiteDisc.test(kIso) && /<use href="#axo-[^"]+" transform="translate\(/.test(kIso));
      check('entourage: Canary\'s spread draws its green crowns', !whiteDisc.test(cIso) && /<circle cx="[-\d.]+" cy="[-\d.]+" r="[\d.]+" fill="#[0-9a-f]{6}"\/>/.test(cIso));
      // (the white model of a path's spread, FEASIBILITY_ISO_MODEL=white, keeps the style's trees too; its white discs asked for)
      const kModel = kfColour(() => whiteModel(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: the white model of a spread keeps the style\'s canopies', !whiteDisc.test(kModel) && /<use href="#axo-[^"]+" transform="translate\(/.test(kModel));
      const kWhite = kfColour(() => whiteModel(() => withEnv('FEASIBILITY_ISO_ENTOURAGE', 'white', () => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })))).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('entourage: the white trees are still to be had', whiteDisc.test(kWhite));
    }
    check('heron: the massing a line model, the built in the heaviest outline, the gardens stippled in line', /fill="none" stroke="#000000" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(hp) && !hp.includes('@@pw') && /data-ground="yard"/.test(hp) && !/fill="url\(#axo-(lawn|yard|road|shade)-/.test(hp));
    const kDeck = kfToday(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }));
    const kp = kDeck.slides[0].figureHtml;
    check('heron: the line plan is Heron\'s alone', !/stroke="#111111" stroke-width="0\.45"/.test(kp) && !/stroke="#000000" stroke-width="0\.6"/.test(kp));
    // Z. 2026-11: "don't do yellow buildings anywhere". (A path's massing took colours again in 2026-12: the colour
    // model, below; its white model is still to be had, every key of it white. The plans that drew the scheme white in
    // a black line were a path's own plan and shadow pages, gone since Z. 2026-12: "there is no reason for plan view
    // when we have isometric plans done i thing".)
    const cDeck = renderFeasibilityDeck(treed, meta, { theme: 'canary' });
    const fDeck = renderFeasibilityDeck(treed, meta, { theme: 'flamingo' });
    // (every page's statement on the left in black, in every look, never its accent: Z. 2026-12, "dont use red text on
    // left side. make it black please". Before main's fix, Lidcombe's Kingfisher deck set 13 in #d27b63, one in #a4604d)
    const statements = (d: ReturnType<typeof renderFeasibilityDeck>) => [...d.html.matchAll(/<div class="abs znarr" style="[^"]*color:([^;"]+)/g)].map((m) => m[1]);
    const said = { heron: statements(heronDeck), kingfisher: statements(kDeck), canary: statements(cDeck), flamingo: statements(fDeck) };
    check('every page\'s statement in black, in each look', Object.values(said).every((cs) => cs.length >= 3 && cs.every((c) => c === '#000000')), Object.entries(said).map(([t, cs]) => `${t} ${cs.length}: ${[...new Set(cs)].join(' ')}`).join(' | '));
    const keyFillsOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.flatMap((sl) => (sl.legend ?? []).filter((e) => /Indicative massing|Existing buildings on site/.test(e.label)).map((e) => /fill="(#[0-9a-fA-F]{6})"/.exec(e.swatch)?.[1]));
    // (the white model of each style's deck: every key of it white, its massing white in a black line)
    const [cWhite, kWhite, fWhite] = kfColour(() => whiteModel(() => ['canary', 'kingfisher', 'flamingo'].map((theme) => renderFeasibilityDeck(treed, meta, { theme }))));
    const whiteKeys = [...keyFillsOf(kWhite), ...keyFillsOf(fWhite), ...keyFillsOf(cWhite)];
    check('every key of the white model draws what is built white', whiteKeys.length > 0 && whiteKeys.every((f) => f === '#ffffff'), whiteKeys.join(' '));
    const spreadOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.find((sl) => sl.id === '03_within_controls')!;
    const whiteRoof = /<path d="[^"]+" fill="#ffffff" fill-rule="evenodd" stroke="#000000" stroke-width="0\.3"/;
    check('the white model, still to be had: in every style the massing white in a black line, its roof white', [cWhite, kWhite, fWhite].every((d) => whiteRoof.test(spreadOf(d).figureHtml)));
    // Z. 2026-12: "the roof should not be white", "for flamengo kingfisher and canary", with Flamingo's massing of
    // 2026-11 in colour: "in report the images should look like this". A path's massing is a colour model in those
    // three: what is built in its use's colour, roof and walls, in a fine dark line with a little firmer one round it
    // (the heavy black outline was the white model's, to tell white from white); its key in the same colour. Heron
    // keeps its line model.
    // (Flamingo's line since its feasibility's mix of colours, Z. 2026-12: "espetially unite colour of outline in
    // fesibility", then "can we took the colours from right images": the two-colour model's one dark line, #23262c, on
    // the edges of what is built and round it, as round its floors' tiers; Kingfisher's and Canary's as they were)
    {
      const THREE = ['flamingo', 'kingfisher', 'canary'], fine = (theme: string) => theme === 'flamingo' ? '#23262c' : '#1c1c1c', firm = (theme: string) => theme === 'flamingo' ? '#23262c' : '#2e2e2e';
      const roofOf = (h: string, theme: string) => new RegExp(`<path d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="${fine(theme)}" stroke-width="0\\.2"`).exec(h)?.[1];
      // (a key chip holds the roof's colour: Flamingo's is a little block in its two colours under that roof, the others' a plain swatch of it)
      const keyOf = (d: ReturnType<typeof renderFeasibilityDeck>) => ((spreadOf(d).legend ?? []).find((e) => /^Indicative massing/.test(e.label))?.swatch ?? '').toLowerCase();
      const three = [fDeck, kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })), cDeck], roofs = three.map((d, i) => roofOf(spreadOf(d).figureHtml, THREE[i]));
      check('colour model: in Flamingo, Kingfisher and Canary the roof of what is built is not white', roofs.every((f) => !!f && f !== '#ffffff') && three.every((d) => !whiteRoof.test(spreadOf(d).figureHtml)), roofs.join(' '));
      check('colour model: each style its own colour, and its key the same', new Set(roofs).size === 3 && three.every((d, i) => keyOf(d).includes(`fill="${roofs[i]}"`)), `${roofs.join(' ')} | ${three.map(keyOf).join(' ')}`);
      check('colour model: Canary\'s scheme the lemon of its zoning palette', roofs[2] === zoneFill('SP2').toLowerCase(), String(roofs[2]));
      check('colour model: a fine dark line round what is built, no heavy black outline', three.every((d, i) => spreadOf(d).figureHtml.includes(`fill="none" stroke="${firm(THREE[i])}" stroke-width="0.24" stroke-linejoin="round"/>`)
        && !/fill="none" stroke="#000000" stroke-width="0\.5" stroke-linejoin="round"\/>/.test(spreadOf(d).figureHtml)));
      // (the ground is the massing's first plain four-cornered fill: Flamingo's and Kingfisher's the style's own, where
      // the white model's is a white sheet. Canary's is white in its colour model too, as Z. asked of it, 2026-12: "for
      // canary. please make the background for whole image white"; the check after the next is of that ground)
      const groundOf = (h: string) => /<path d="M[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+Z" fill="(#[0-9a-fA-F]{6})"\/>/.exec(h)?.[1]?.toLowerCase();
      const grounds3 = three.map((d) => groundOf(spreadOf(d).figureHtml));
      check('colour model: the ground Flamingo\'s and Kingfisher\'s own, Canary\'s white as asked of it, where the white model\'s is a white sheet', [grounds3[0], grounds3[1]].every((g) => !!g && g !== '#ffffff') && grounds3[2] === '#ffffff'
        && [cWhite, kWhite, fWhite].every((d) => groundOf(spreadOf(d).figureHtml) === '#ffffff'), grounds3.join(' '));
      // (what stands on the site today, on its own page: in its colour too, its key the same; white in the white model)
      const standsOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.find((sl) => sl.id === '02_stands_today')!;
      const stands = THREE.map((theme) => standsOf(kfColour(() => renderFeasibilityDeck(tall, meta, { theme }))));
      const standKey = (sl: DeckSlide) => ((sl.legend ?? []).find((e) => /^Existing buildings on site/.test(e.label))?.swatch ?? '').toLowerCase();
      check('colour model: what stands on the site today in its colour, roof and key, not white', stands.every((sl, i) => { const f = roofOf(sl.figureHtml, THREE[i]); return !!f && f !== '#ffffff' && standKey(sl).includes(`fill="${f}"`); })
        && whiteRoof.test(standsOf(whiteModel(() => renderFeasibilityDeck(tall, meta, { theme: 'flamingo' }))).figureHtml), stands.map((sl, i) => `${roofOf(sl.figureHtml, THREE[i])}/${/fill="(#[0-9a-f]{6})"/.exec(standKey(sl))?.[1]}`).join(' '));
      check('colour model: Heron keeps its line model, nothing of a colour on its massing', !THREE.some((theme) => roofOf(spreadOf(heronDeck).figureHtml, theme)) && /fill="none" stroke="#000000" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(spreadOf(heronDeck).figureHtml));
      // Z. 2026-12, of Canary's massing on the cream of its style, its streets white on it: "for canary. please make the
      // background for whole image white". In Canary's booklet a massing's ground is white, what stands today's and an
      // option's alike, nothing of the cream or of its tan lot line left in the drawing. A lot is told by a grey line
      // that carries on white, a park by its green, a street by its kerbs' line and the dashed line down it. The style's
      // own ground is still the cream: the report's built form is drawn on it, as this scene is with no ground of its own
      // named; no other style's massing names one, nor does Canary's white model.
      {
        const lotP = [[151.20043 + 32 * m, -33.9], [151.20043 + 50 * m, -33.9], [151.20043 + 50 * m, -33.89955], [151.20043 + 32 * m, -33.89955], [151.20043 + 32 * m, -33.9]];
        const streeted = { ...treed, existing: tall.existing, parcels: [{ rings: [lotE] }, { rings: [lotP], zone: 'RE1' }], roads: [{ coords: [[151.1997, -33.900126], [151.2007, -33.900126]], name: 'TEST STREET', hierarchy: 4 }] } as unknown as FeasibilityBundle;
        const cS = renderFeasibilityDeck(streeted, meta, { theme: 'canary' }), pages = [standsOf(cS), cS.slides.find((sl) => /^\d+_within_controls$/.test(sl.id))].map((sl) => sl?.figureHtml ?? '');
        const style = withTemplate('canary', () => massingInks()), box = { x: 0, y: 0, w: 300, h: 200 };
        const darkness = (c: string) => { const n = parseInt(c.slice(1), 16); return 255 - (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); };
        const kerbs = pages.map((h) => /fill="#ffffff" fill-rule="evenodd" stroke="(#[0-9a-f]{6})" stroke-width="0\.2" stroke-linejoin="round"\/>/.exec(h)?.[1] ?? '');
        const sceneOf = (theme: string, scheme: { mono?: boolean } = {}) => withTemplate(theme, () => massingScene(streeted, feasibilityStudy(streeted), scheme));
        const drawnOn = (sc: ReturnType<typeof sceneOf>) => withTemplate('canary', () => groundOf(drawAxonometric(sc, box, 'g')));
        const { paper, ...unnamed } = sceneOf('canary');
        const parts: Record<string, boolean> = {
          white: pages.every((h) => groundOf(h) === '#ffffff'),
          cream: style.ground === '#fffbe6' && style.lot === '#ddc98c' && pages.every((h) => !h.includes(style.ground) && !h.includes(style.lot)),
          lot: pages.every((h) => / fill="none" stroke="#c4c4c4" stroke-width="0\.12"\/>/.test(h)) && darkness('#c4c4c4') >= 50,
          park: style.park !== '#ffffff' && pages.every((h) => h.includes(` fill="${style.park}" stroke="#c4c4c4" stroke-width="0.12"/>`)),
          street: kerbs.every((k) => !!k && darkness(k) >= 60) && pages.every((h) => h.includes(`fill="none" stroke="${style.axis}" stroke-width="0.12" stroke-dasharray="1.4,1.1"`)),
          report: !!paper && drawnOn({ ...unnamed, paper }) === '#ffffff' && drawnOn(unnamed) === style.ground,
          others: ['flamingo', 'kingfisher', 'heron'].every((t) => !sceneOf(t).paper) && !sceneOf('canary', { mono: true }).paper };
        check('canary massing: the ground white over the whole drawing, what stands today\'s and an option\'s, no cream or tan left; a lot in a grey line, a park its green, a street between its kerbs\' line with its dashed line; the style\'s cream still under a scene that names no ground, as the report\'s; no other style\'s massing names one',
          Object.values(parts).every(Boolean), `${Object.keys(parts).filter((k) => !parts[k]).join(' ')} | grounds ${pages.map(groundOf).join(' ')} | kerbs ${kerbs.join(' ')} | unnamed ${drawnOn(unnamed)} | ${cS.slides.map((sl) => sl.id).join(' ')}`);
      }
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
      check('kingfisher line: no shade cast on the ground, no colour model', !/<g opacity="0\.1" fill="/.test(kIso) && !/data-cast-shadows/.test(kIso) && !roofOf(kIso, 'kingfisher'));
      check('kingfisher line: a neighbour grey walls under a white roof, its edges dotted', /fill="#e7e7e7" stroke="#bdbfc1" stroke-width="[\d.]+" stroke-linejoin="round" stroke-dasharray="[\d.]+ [\d.]+"\/>/.test(kIso)
        && /fill="#ffffff" fill-rule="evenodd" stroke="#bdbfc1"/.test(kIso));
      check('kingfisher line: each tree a green ring on a stem, white inside', /<line data-tree [^>]+stroke="#14a05c"/.test(kIso) && /<circle [^>]+fill="#ffffff" stroke="#14a05c"/.test(kIso));
      check('kingfisher line: the site\'s chain line in the deep blue, on its key too', /data-site d="[^"]+" fill="none" stroke="#1b38b7"/.test(kIso) && (kLeg.find((e) => e.label === 'The site')?.swatch ?? '').includes('#1b38b7'));
      check('kingfisher line: its key draws what is built white in the blue line, the neighbours grey and dotted, the trees as rings',
        /fill="#ffffff" stroke="#86a2d6"/.test(kLeg.find((e) => /^Indicative massing/.test(e.label))?.swatch ?? '') && /fill="#e7e7e7" stroke="#bdbfc1"/.test(kLeg.find((e) => /^Neighbours in grey/.test(e.label))?.swatch ?? '')
        && /stroke="#14a05c"/.test(kLeg.find((e) => /^Tree crowns/.test(e.label))?.swatch ?? ''), kLeg.map((e) => e.label).join(' | '));
      check('kingfisher line: KINGFISHER_3D=colour keeps its colour model', !!roofOf(spreadOf(kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))).figureHtml, 'kingfisher'));
    }
    // Z. 2026-12, of the page "Rebuilt to what stands": "dont use grey fills there i think. it should be bussy colourfill
    // line like think. grey shouldnt be there. and fills maybe not too. but i am not sure"; "maybe add more plantary";
    // "maybe different trees, not sure.". Kingfisher's town in three choices, each an environment variable:
    // KINGFISHER_TOWN line (the default) or tint, each neighbour white in a line of its zone's colour, or its walls a pale
    // tint of it, or today; KINGFISHER_TREES varied or ring; KINGFISHER_GROUND planted or plain.
    {
      const hexes = (h: string) => [...h.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
      const isGrey = (c: string) => { const n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) <= 12 && c !== '#ffffff'; };
      const groupsOf = (h: string) => [...h.matchAll(/<g data-neighbour="1"[^>]*>([\s\S]*?)<\/g>/g)].map((m) => m[1]);
      // (the colours of the neighbours the frame shows, as the drawing marks them: one cut away past the frame is `data-unseen`)
      const shownPens = (h: string) => new Set([...h.matchAll(/<g data-neighbour="1" data-pen="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
      const lineDeck = renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }), tintDeck = withEnv('KINGFISHER_TOWN', 'tint', () => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }));
      const pens = new Set<string>([KF_TOWN.r2, KF_TOWN.r3, KF_TOWN.r4, KF_TOWN.centre, KF_TOWN.mixed, KF_TOWN.open, KF_TOWN.other]);
      for (const [name, d] of [['line', lineDeck], ['tint', tintDeck]] as const) {
        const iso = spreadOf(d).figureHtml, groups = groupsOf(iso), inks = groups.flatMap(hexes), greys = [...new Set(inks.filter(isGrey))];
        const edges = new Set(groups.flatMap((g) => [...g.matchAll(/ stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1])));
        check(`kingfisher ${name}: no neighbour's line or fill is grey, each in its zone's colour`, groups.length > 0 && greys.length === 0 && [...edges].some((c) => pens.has(c)), `${groups.length} neighbours; grey ${greys.join(' ')}; lines ${[...edges].join(' ')}`);
        const walls = new Set(groups.flatMap((g) => [...g.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})"(?: fill-rule="evenodd")? stroke="(#[0-9a-f]{6})"/g)].filter((m) => pens.has(m[2])).map((m) => m[1])));
        check(`kingfisher ${name}: the neighbours' walls ${name === 'line' ? 'white' : 'a pale tint of their line, their roofs white'}`, walls.size > 0 && (name === 'line' ? [...walls].every((c) => c === '#ffffff') : [...walls].some((c) => c !== '#ffffff') && walls.has('#ffffff')), `${walls.size} fills: ${[...walls].join(' ')}`);
        const massKey = (spreadOf(d).legend ?? []).find((e) => /^Indicative massing/.test(e.label))?.swatch ?? '';
        check(`kingfisher ${name}: what is built outlined the firmer, its line the strongest, and keyed in it, heavier than today's`, /fill="none" stroke="#3f63c9" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(iso)
          && /<path d="[^"]+" fill="#ffffff" stroke="#3f63c9" stroke-width="0\.37"\/>/.test(massKey), massKey);
        // (the key names what is drawn: the neighbours in their zones' lines, each colour keyed, the trees' kinds and the planting drawn for the picture)
        const leg = spreadOf(d).legend ?? [], said = leg.map((e) => e.label).join(' | ');
        const keyed = new Set(leg.flatMap((e) => [...e.swatch.matchAll(/data-kf-zone-key="(#[0-9a-f]{6})"/g)].map((m) => m[1]))), shown = shownPens(iso);
        const nbSwatch = leg.find((e) => e.swatch.includes('data-kf-town-key'))?.swatch ?? '', nbPen = / stroke="(#[0-9a-f]{6})"/.exec(nbSwatch)?.[1] ?? '';
        check(`kingfisher ${name}: the key says each neighbour is white in a line of its zone's colour${name === 'tint' ? ', its walls a pale tint of it' : ''}, and keys every colour drawn in the frame and none other, its neighbours' entry in one of them`,
          leg.some((e) => e.swatch.includes('data-kf-town-key') && /white, outlined in their zone colour/.test(e.label) && (name === 'tint') === /walls tinted/.test(e.label)) && !/Neighbours in grey/.test(said)
          && shown.size > 0 && [...shown].every((c) => keyed.has(c)) && [...keyed].every((c) => shown.has(c)) && shown.has(nbPen), `${said} | keyed ${[...keyed].join(' ')} | shown ${[...shown].join(' ')} | entry ${nbPen}`);
        // (the kerbs keyed in the orange they are drawn in: the scene given a street along the site's south side, 14 m
        // off it, its kerb 6 m off it)
        const kerbed = spreadOf(withEnv('KINGFISHER_TOWN', name, () => renderFeasibilityDeck({ ...treed, roads: [{ coords: [[151.1997, -33.900126], [151.2007, -33.900126]], name: 'TEST STREET', hierarchy: 4 }],
          kerbs: [{ coords: [[151.1997, -33.900054], [151.2007, -33.900054]], from: 'typical' }] } as unknown as FeasibilityBundle, meta, { theme: 'kingfisher' })));
        const kerbKey = (kerbed.legend ?? []).find((e) => e.label === 'Kerb line, indicative')?.swatch ?? '';
        check(`kingfisher ${name}: the kerbs keyed in the orange they are drawn in`, !leg.some((e) => e.label === 'Kerb line, indicative') && kerbKey.includes('stroke="#ee8a3a"')
          && kerbed.figureHtml.includes('stroke="#ee8a3a"') && !iso.includes('stroke="#ee8a3a"'), `${kerbKey || 'no kerb key'}; drawn ${(kerbed.figureHtml.match(/stroke="#ee8a3a"/g) ?? []).length}, without the kerb ${(iso.match(/stroke="#ee8a3a"/g) ?? []).length}`);
        const planted = /<path data-plant-(?:shrubs|tufts|hedges) /.test(iso), plantKey = leg.find((e) => e.swatch.includes('data-plant-key'));
        check(`kingfisher ${name}: the trees keyed as drawn in kinds for the picture, the planting as drawn for the picture`, / data-tree="(?:broadleaf|columnar|conifer|palm)"/.test(iso)
          && /^Tree crowns[^|]*; species illustrative, not surveyed$/.test(leg.find((e) => e.swatch.includes('data-tree-key="varied"'))?.label ?? '') && planted === !!plantKey && (!plantKey || /illustrative, not surveyed$/.test(plantKey.label))
          && [['shrubs', 'shrubs'], ['hedges', 'low hedges'], ['tufts', 'grass']].every(([attr, word]) => iso.includes(`data-plant-${attr}`) === (plantKey?.label ?? '').toLowerCase().includes(word)), plantKey?.label ?? 'no planting key');
      }
      // (a neighbour cut away past the frame is not keyed: the town is drawn to 230 m round the site, the frame holds a
      // few metres of it. An R2 house 160 m north of the site, in its own ochre: in the booklet's one camera, whose fit
      // is known before anything is drawn, it is not drawn at all, and keyed nowhere; on a page fitted to what it shows,
      // FEASIBILITY_CAMERA=page, it is drawn, marked unseen, and keyed nowhere)
      {
        const n0 = -33.8999 + 160 / 111320, n1 = n0 + 12 / 111320;
        const farOff = { ...treed, context: [...treed.context, { rings: [[[151.20043, n0], [151.20043 + 12 * m, n0], [151.20043 + 12 * m, n1], [151.20043, n1], [151.20043, n0]]], heightM: 9, known: true, controls: { zone: 'R2' } }] } as unknown as FeasibilityBundle;
        const fs = spreadOf(renderFeasibilityDeck(farOff, meta, { theme: 'kingfisher' })), fIso = fs.figureHtml, fLeg = fs.legend ?? [];
        const fKeyed = new Set(fLeg.flatMap((e) => [...e.swatch.matchAll(/data-kf-zone-key="(#[0-9a-f]{6})"/g)].map((m0) => m0[1])));
        const unseen = (h: string) => (h.match(/<g data-neighbour="1" data-unseen="1">/g) ?? []).length;
        check('kingfisher line: a neighbour past the frame is not drawn, its zone\'s colour keyed nowhere, its zone not named', unseen(fIso) === unseen(spreadOf(lineDeck).figureHtml) && !shownPens(fIso).has(KF_TOWN.r2)
          && !fKeyed.has(KF_TOWN.r2) && !fLeg.some((e) => e.swatch.includes(`stroke="${KF_TOWN.r2}"`) || /\bR2\b/.test(e.label)) && !fIso.includes(`stroke="${KF_TOWN.r2}"`),
          `${unseen(fIso)} unseen | keyed ${[...fKeyed].join(' ')} | ${fLeg.map((e) => e.label).join(' | ')}`);
        const [pFar, pNear] = withEnv('FEASIBILITY_CAMERA', 'page', () => [spreadOf(renderFeasibilityDeck(farOff, meta, { theme: 'kingfisher' })), spreadOf(renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))]), pLeg = pFar.legend ?? [];
        const pKeyed = new Set(pLeg.flatMap((e) => [...e.swatch.matchAll(/data-kf-zone-key="(#[0-9a-f]{6})"/g)].map((m0) => m0[1])));
        check('kingfisher line, a page fitted to what it shows: a neighbour drawn past the frame is marked unseen, its zone\'s colour keyed nowhere, its zone not named', unseen(pFar.figureHtml) === unseen(pNear.figureHtml) + 1 && !shownPens(pFar.figureHtml).has(KF_TOWN.r2)
          && !pKeyed.has(KF_TOWN.r2) && !pLeg.some((e) => e.swatch.includes(`stroke="${KF_TOWN.r2}"`) || /\bR2\b/.test(e.label)) && pFar.figureHtml.includes(`stroke="${KF_TOWN.r2}"`),
          `${unseen(pFar.figureHtml)} unseen | keyed ${[...pKeyed].join(' ')} | ${pLeg.map((e) => e.label).join(' | ')}`);
      }
      // (no word on any page of the deck in a white outline, in any style: the bars' figures, a note over a massing.
      // House rule, and Z. 2026-11: "don't do white outlines on texts")
      const haloed = [lineDeck, tintDeck, kDeck, heronDeck, cDeck, fDeck].flatMap((d) => d.slides.flatMap((sl) => [...`${sl.figureHtml}${sl.textHtml}`.matchAll(/<text\b[^>]*(?:paint-order|stroke="#fff(?:fff)?")[^>]*>[^<]*/g)].map((m0) => `${sl.id}: ${m0[0].slice(-60)}`)));
      check('no word on a feasibility page has a white outline round it, in any style', haloed.length === 0, haloed.slice(0, 4).join(' | '));
      // (today's look is to be had as it was: none of the town's colour, the trees' kinds or the planting, and drawn the same each time)
      const todayIso = spreadOf(kDeck).figureHtml;
      check('kingfisher today: KINGFISHER_TOWN=today, _TREES=ring and _GROUND=plain draw the town as it was, the same each time',
        !/data-neighbour|data-planted-ground|data-plant-key|data-tree="(?:broadleaf|columnar|conifer|palm)"/.test(todayIso + JSON.stringify(spreadOf(kDeck).legend)) && todayIso === spreadOf(kfToday(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))).figureHtml
        && todayIso !== spreadOf(lineDeck).figureHtml);
      // (the views from the sun and the shadow page keep their greys, which are what casts and catches shade there; and
      // no page but those of the 3D town changes)
      const same = (id: RegExp) => [lineDeck, tintDeck].every((d) => d.slides.filter((sl) => id.test(sl.id)).every((sl) => sl.figureHtml === kDeck.slides.find((k0) => k0.id === sl.id)?.figureHtml));
      check('kingfisher town: the sun eye views, the shadow page and the solar analysis are as they were', [/_sun_eye_views$/, /_shadow_compliance$/, /_solar_analysis$/].every(same) && lineDeck.slides.some((sl) => /_sun_eye_views$/.test(sl.id)));
      // (and every other style untouched by Kingfisher's choices: drawn the same whatever they say, with none of the
      // coloured town's marks, its trees' kinds or its planting. That they are drawn as they were before the choices
      // came is not for a test to hold, which would pin every page of theirs: it was shown page by page against the
      // pictures drawn before, the only changes the words with a white outline taken off, a house rule)
      // (each of the three switches set off its default in both sets: a review found TREES and GROUND left at theirs)
      const choices = <T,>(set: string[], run: () => T): T => withEnv('KINGFISHER_TOWN', set[0], () => withEnv('KINGFISHER_TREES', set[1], () => withEnv('KINGFISHER_GROUND', set[2], run)));
      const sets = [['today', 'ring', 'plain'], ['tint', 'ring', 'plain']];
      const html = (d: ReturnType<typeof renderFeasibilityDeck>) => JSON.stringify(d.slides.map((sl) => [sl.figureHtml, sl.textHtml, sl.legend]));
      const others = [heronDeck, cDeck, fDeck, kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }))];
      check('kingfisher town: Heron, Canary, Flamingo and KINGFISHER_3D=colour do not heed its choices, and draw none of its town', sets.every((set) => html(choices(set, () => renderFeasibilityDeck(treed, meta, { theme: 'heron' }))) === html(heronDeck)
        && html(choices(set, () => renderFeasibilityDeck(treed, meta, { theme: 'canary' }))) === html(cDeck) && html(choices(set, () => renderFeasibilityDeck(treed, meta, { theme: 'flamingo' }))) === html(fDeck)
        && html(choices(set, () => kfColour(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })))) === html(others[3]))
        && others.every((d) => !/data-neighbour|data-planted-ground|data-plant-key|data-tree="(?:broadleaf|columnar|conifer|palm)"|data-kf-zone-key|data-kf-town-key/.test(html(d))));
      // (the Floors page's coloured town stops its lines short of a dimension's figure: a review found a roof's teal
      // edge between the digits of a separation at Lidcombe, where today's town had a faint dotted grey one on a grey
      // wall. A figure is its letters alone, no halo, no plate. Each figure's letters, as they lie, against each straight
      // line the town draws, the buildings', the lots', the kerbs', the site's; a curve, a tree's crown or a shrub, stands
      // off the ground the figures keep clear. The lots here a grid of 7 m, some over the site's line, so that lines run
      // under the figures; with KINGFISHER_TOWN=today they run through, as before)
      const townThroughFigures = (h: string): string[] => {
        const g = h.slice(h.indexOf('data-exploded-ground="1"'), h.indexOf('data-exploded-north-plate')), fit = /<g transform="translate\((-?[\d.]+),(-?[\d.]+)\) scale\(([\d.]+)\)">/.exec(g);
        if (!fit) return ['no town'];
        const [tx, ty, k] = fit.slice(1, 4).map(Number), P = (x: number, y: number): [number, number] => [tx + x * k, ty + y * k];
        const segs: { a: [number, number]; b: [number, number]; ink: string }[] = [];
        let depth = 0, aside: number | null = null;
        for (const [tag, close, name, attrs, self] of g.matchAll(/<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>/g)) {
          if (close) { depth--; if (aside !== null && depth < aside) aside = null; continue; }
          if (!self) { depth++; if (aside === null && (/^(defs|symbol|clipPath|mask|pattern)$/.test(name) || (name === 'g' && / transform="/.test(attrs) && tag !== fit[0]))) aside = depth; continue; }
          const ink = / stroke="([^"]+)"/.exec(attrs)?.[1];
          if (aside !== null || !ink || ink === 'none') continue;
          if (name === 'line') { const c = ['x1', 'y1', 'x2', 'y2'].map((a) => Number(new RegExp(` ${a}="(-?[\\d.]+)"`).exec(attrs)?.[1])); segs.push({ a: P(c[0], c[1]), b: P(c[2], c[3]), ink }); continue; }
          for (const piece of (/ d="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/(?=M)/).filter((pc) => /^[MLZ\d\s,.\-]+$/.test(pc))) {
            const pts = [...piece.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((q) => P(Number(q[1]), Number(q[2])));
            pts.forEach((q, i) => { if (i) segs.push({ a: pts[i - 1], b: q, ink }); });
            if (/Z\s*$/.test(piece) && pts.length > 2) segs.push({ a: pts[pts.length - 1], b: pts[0], ink });
          }
        }
        // (DejaVu Sans's advances, the letter spacing, a figure's height)
        const adv: Record<string, number> = { '.': 0.318, ' ': 0.318, m: 0.974, i: 0.278, n: 0.634 };
        const figs = [...h.matchAll(/<text data-exploded-(?:lying|asked)="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*? font-size="([\d.]+)"(?: letter-spacing="([\d.]+)")?[^>]*>([^<]*)<\/text>/g)].filter((m0) => !/data-exploded-street/.test(m0[0])).map((m0) => {
          const [a, b, c, dd, e, f] = m0[1].split(' ').map(Number), y = Number(m0[2]), fs = Number(m0[3]), ls = Number(m0[4] ?? 0), w = [...m0[5]].reduce((t, ch) => t + (adv[ch] ?? 0.636) * fs + ls, -ls);
          return { label: m0[5], quad: [[-w / 2, y - 0.73 * fs], [w / 2, y - 0.73 * fs], [w / 2, y], [-w / 2, y]].map(([x, yy]): [number, number] => [a * x + c * yy + e, b * x + dd * yy + f]) };
        });
        const through = (p: [number, number], q: [number, number], quad: [number, number][]) => {
          const area = quad.reduce((t, v, i) => t + v[0] * quad[(i + 1) % 4][1] - quad[(i + 1) % 4][0] * v[1], 0), pts = area < 0 ? [...quad].reverse() : quad;
          let t0 = 0, t1 = 1;
          for (let i = 0; i < 4; i++) {
            const v = pts[i], n = pts[(i + 1) % 4], nx = v[1] - n[1], ny = n[0] - v[0], num = nx * (p[0] - v[0]) + ny * (p[1] - v[1]), den = nx * (q[0] - p[0]) + ny * (q[1] - p[1]);
            if (Math.abs(den) < 1e-12) { if (num < 0) return false; continue; }
            if (den > 0) t0 = Math.max(t0, -num / den); else t1 = Math.min(t1, -num / den);
            if (t0 >= t1 - 1e-6) return false;
          }
          return true;
        };
        return figs.length ? figs.flatMap((fg) => segs.filter((sg) => through(sg.a, sg.b, fg.quad)).map((sg) => `${fg.label}: ${sg.ink}`)) : ['no figures'];
      };
      const mLat = 1 / 110574, grid: number[][][][] = [];
      for (let gx = -40; gx < 80; gx += 7) for (let gy = -40; gy < 90; gy += 7) grid.push([[[151.2 + gx * m, -33.9 + gy * mLat], [151.2 + (gx + 7) * m, -33.9 + gy * mLat], [151.2 + (gx + 7) * m, -33.9 + (gy + 7) * mLat], [151.2 + gx * m, -33.9 + (gy + 7) * mLat], [151.2 + gx * m, -33.9 + gy * mLat]]]);
      // (its one building zoned R3, so the town cleared is the zones' coloured town, as Lidcombe's is drawn)
      const gridded = { ...close, context: close.context.map((cb) => ({ ...cb, controls: { zone: 'R3' } })), lots: grid } as unknown as FeasibilityBundle;
      const floorsOf = (d: ReturnType<typeof renderFeasibilityDeck>) => d.slides.filter((sl) => /_floors$/.test(sl.id) && /data-exploded="1"/.test(sl.figureHtml));
      const crossed = (d: ReturnType<typeof renderFeasibilityDeck>) => floorsOf(d).flatMap((sl) => townThroughFigures(sl.figureHtml).map((x) => `${sl.id} ${x}`));
      // (the floors in Kingfisher's own manner, the only one whose town is coloured)
      const ownFloors = <T,>(run: () => T): T => withEnv('FEASIBILITY_FLOORS_MANNER', undefined, run);
      const gLineDeck = ownFloors(() => renderFeasibilityDeck(gridded, meta, { theme: 'kingfisher' }));
      const gLine = crossed(gLineDeck), gTint = crossed(ownFloors(() => withEnv('KINGFISHER_TOWN', 'tint', () => renderFeasibilityDeck(gridded, meta, { theme: 'kingfisher' }))));
      const gToday = crossed(ownFloors(() => kfToday(() => renderFeasibilityDeck(gridded, meta, { theme: 'kingfisher' }))));
      const gPens = new Set(floorsOf(gLineDeck).flatMap((sl) => [...shownPens(sl.figureHtml)]));
      check('kingfisher town: on the Floors page no line of the coloured town, each building in its zone\'s line, runs through a dimension\'s figure; today\'s town, as it was, does',
        gLine.length === 0 && gTint.length === 0 && gToday.length > 0 && !gToday.some((x) => /no (?:town|figures)/.test(x)) && gPens.has(KF_TOWN.r3), `line ${gLine.join(' | ')}; tint ${gTint.join(' | ')}; today ${gToday.length}; pens ${[...gPens].join(' ')}`);
      // (… broken where it runs through a figure, its fill kept whole and its dashes on round its corners; what the
      // drawing sets in the page's millimetres, the scheme's own tiers, left as it is)
      const cutSvg = linesClearOf('<g data-exploded-ground="1"><g transform="translate(10,20) scale(2)"><path d="M0,0L10,0L10,10L0,10Z" fill="#ffffff" stroke="#2aa5aa" stroke-width="0.12" stroke-dasharray="1 0.5"/>'
        + '<line x1="0" y1="5" x2="10" y2="5" stroke="#14a05c"/><g data-axo-paper transform="scale(0.5) translate(-10,-20)"><path d="M0,0L100,100" fill="none" stroke="#000000"/></g></g></g>', [[[18, 18], [24, 18], [24, 42], [18, 42]]]);
      check('kingfisher town: a line through a figure stops short of it and runs on past it, its fill whole, its dashes kept, the scheme\'s own lines untouched',
        cutSvg.includes('<path d="M0,0L10,0L10,10L0,10Z" fill="#ffffff" stroke="none" stroke-width="0.12" stroke-dasharray="1 0.5"/>')
        && cutSvg.includes('<path d="M4.00,10.00L0.00,10.00L0.00,0.00L4.00,0.00M7.00,0.00L10.00,0.00L10.00,10.00L7.00,10.00" fill="none" stroke="#2aa5aa" stroke-width="0.12" stroke-dasharray="1 0.5"/>')
        && cutSvg.includes('<line x1="0.00" y1="5.00" x2="4.00" y2="5.00" stroke="#14a05c"/><line x1="7.00" y1="5.00" x2="10.00" y2="5.00" stroke="#14a05c"/>')
        && cutSvg.includes('<path d="M0,0L100,100" fill="none" stroke="#000000"/>'), cutSvg);
      // (where no building of the town shows, the Floors page keys it as the massing does, in the violet, its words
      // those of the zones' coloured town and no zone keyed: a review found the key fall back to today's grey walls,
      // dotted, where none did)
      const bareFloors = floorsOf(ownFloors(() => renderFeasibilityDeck({ ...close, context: [] } as FeasibilityBundle, meta, { theme: 'kingfisher' })));
      const bareKeys = bareFloors.map((sl) => (sl.legend ?? []).find((e) => e.swatch.includes('data-town-key')));
      check('kingfisher town: the Floors page keys its town in the violet, no grey, where no building of it shows, and no zone',
        bareFloors.length > 0 && bareKeys.every((e) => !!e && e.swatch.includes(`stroke="${KF_TOWN.other}"`) && !hexes(e.swatch).some(isGrey) && /^Neighbours at their heights \(.*\), white, outlined in their zone colour/.test(e.label) && !/grey|teal/.test(e.label))
        && bareFloors.every((sl) => !(sl.legend ?? []).some((e) => /data-kf-(?:zone|strata)-key/.test(e.swatch))),
        bareKeys.map((e) => `${e?.label} ${e?.swatch}`).join(' | '));
      // (a height plane above the frame is noted under the drawing's name, in its capitals, its metre a small m: a
      // review read "29M" there as 29 million; drawn on the drawing, the note said "29m". Of pages fitted each to what
      // it shows, where the plane is over the frame of the page of what stands: the booklet's one camera holds this
      // plane on every page, and the note of a plane it does not hold is checked with it, test/feasibility-camera.mts)
      const notes = withEnv('FEASIBILITY_CAMERA', 'page', () => [kfToday(() => renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' })), renderFeasibilityDeck(treed, meta, { theme: 'kingfisher' }), renderFeasibilityDeck(treed, meta, { theme: 'heron' }), renderFeasibilityDeck(treed, meta, { theme: 'canary' }), renderFeasibilityDeck(treed, meta, { theme: 'flamingo' })])
        .flatMap((d) => d.slides.flatMap((sl) => [...sl.figureHtml.matchAll(/<span data-drawing-note[^>]*>((?:(?!<\/span><\/div>).)*)/g)].map((m0) => m0[1])));
      check('feasibility: the booklet\'s one camera holds this height plane on every 3D page, and none says it is out of frame', [lineDeck, kDeck, heronDeck, cDeck, fDeck].every((d) => !d.slides.some((sl) => /data-drawing-note/.test(sl.figureHtml))));
      check('feasibility: a drawing\'s note under its name keeps a height\'s metre a small m', notes.length > 0 && notes.every((n) => !/\dm\b/.test(n)) && notes.every((n) => /\d<span style="text-transform:none">m<\/span>/.test(n)), notes.slice(0, 2).join(' | '));
      // (what stands with no height recorded is drawn at two storeys, its outline dashed with its edges, and its key and
      // the drawing's name say so: a review found Manly's keyed "recorded height", the page saying none was recorded)
      for (const [theme, d] of [['kingfisher', renderFeasibilityDeck({ ...close, existing: [{ footprintSqm: 1060, rings: [inner] }] } as unknown as FeasibilityBundle, meta, { theme: 'kingfisher' })],
        ['heron', renderFeasibilityDeck({ ...close, existing: [{ footprintSqm: 1060, rings: [inner] }] } as unknown as FeasibilityBundle, meta, { theme: 'heron' })]] as const) {
        const stands = d.slides.find((sl) => /_stands_today$/.test(sl.id)), keyed = (stands?.legend ?? []).find((e) => /^Existing buildings on site/.test(e.label)), said = keyed?.label ?? '';
        const name = /class="abs maplabel"[^>]*>([^<]*)/.exec(stands?.figureHtml ?? '')?.[1] ?? '', outline = /<path d="[^"]*" fill="none" stroke="#[0-9a-f]{6}" stroke-width="[\d.]+" stroke-dasharray="[\d. ]+" stroke-linejoin="round"\/>/.test(stands?.figureHtml ?? '');
        check(`${theme}: what stands with no height recorded keyed and named so, drawn at two storeys, its outline dashed`, said === 'Existing buildings on site, dashed at two storeys (height not recorded)'
          && /^Existing buildings on site · 1:\d+ · drawn at two storeys \(height not recorded\), in context$/.test(name) && outline && /stroke-dasharray/.test(keyed?.swatch ?? '') && !/recorded height/.test(said + name), `${said} | ${name} | ${outline} | ${keyed?.swatch}`);
      }
      const recorded = renderFeasibilityDeck({ ...close, existing: [{ footprintSqm: 1060, heightM: 6.2, rings: [inner] }] } as unknown as FeasibilityBundle, meta, { theme: 'kingfisher' }).slides.find((sl) => /_stands_today$/.test(sl.id));
      check('kingfisher: what stands of a recorded height keyed so, its outline whole', (recorded?.legend ?? []).some((e) => e.label === 'Existing buildings on site, recorded heights' && !/stroke-dasharray/.test(e.swatch))
        && !/<path d="[^"]*" fill="none" stroke="#[0-9a-f]{6}" stroke-width="[\d.]+" stroke-dasharray="[\d. ]+" stroke-linejoin="round"\/>/.test(recorded?.figureHtml ?? ''));
    }
    const walls = [heronDeck, kDeck, cDeck].map((d) => d.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml);
    check('no style patterns its walls with squares', ![hp, kp, cDeck.slides[0].figureHtml, ...walls].some((h) => h.includes('axo-win') || /<pattern id="axo-/.test(h)));
  }
  const r3f = feasibilityRows(close).find((r) => r.label === '3F. VISUAL PRIVACY');
  // Z. 2026-11, after the neighbours went black and white: "use colours for zoning for plan and isometry, but only on
  // outlines; don't make very colourful fills or shades". A neighbour is white in a line of its zone's colour, on the
  // plan and in the white model, the zones keyed by their lines; Heron, black and white and one colour, has none.
  // (Z. 2026-12: a path's massing is in colour again, each neighbour filled in its zone's colour and keyed by it.)
  {
    const lotOf = (x0: number, x1: number) => [[151.20043 + x0 * m, -33.9], [151.20043 + x1 * m, -33.9], [151.20043 + x1 * m, -33.89955], [151.20043 + x0 * m, -33.89955], [151.20043 + x0 * m, -33.9]];
    const zoned = { ...bundle, context: [{ rings: [east], heightM: 6.2, known: true, controls: { zone: 'R4' } }], parcels: [{ rings: [lotOf(1, 30)], numbers: ['2'], zone: 'R4' }] } as unknown as FeasibilityBundle;
    // (Flamingo, the default style, draws its town grey in a gold line since 2026-12; FLAMINGO_TOWN=zones keeps each
    // neighbour in its zone's colour, the model these checks were written for. The grey town's own are below.)
    // (the plan and the solar access views that drew the zones' lines too were a path's own pages, gone since Z. 2026-12:
    // "there is no reason for plan view when we have isometric plans done i thing")
    const zd = deck(zoned), zIso = withEnv('FLAMINGO_TOWN', 'zones', () => deck(zoned)).slides.find((sl) => sl.id === '03_within_controls')!;
    const zGrey = zd.slides.find((sl) => sl.id === '03_within_controls')!;
    const zWhite = whiteModel(() => deck(zoned)).slides.find((sl) => sl.id === '03_within_controls')!;
    // (the zone's line as the white model keys it)
    const line = /stroke="(#[0-9a-f]{6})"/.exec((zWhite.legend ?? []).find((e) => /^R4\b/.test(e.label))?.swatch ?? '')?.[1];
    check('zones: in the white model a line of its zone\'s colour round the neighbour, its walls white and grey', !!line && line !== '#1c1c1c' && line !== '#ffffff' && new RegExp(`fill="#[0-9a-f]{6}" stroke="${line}" stroke-width="0\\.3"`).test(zWhite.figureHtml)
      && !new RegExp(`fill="${line}"`).test(zWhite.figureHtml), String(line));
    check('zones: keyed by their lines in the white model', (zWhite.legend ?? []).some((e) => /^R4\b/.test(e.label) && e.swatch.includes(`stroke="${line}"`) && /fill="none"/.test(e.swatch))
      && (zWhite.legend ?? []).some((e) => /outlined in their zone colour/.test(e.label)));
    // (the colour model: the neighbour's roof and walls in its zone's colour, no line of another colour round it, the
    // zone keyed by its lot's tint with a chip of the building's colour on it, not by a line)
    const nbRoofs = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#[0-9a-f]{6}" stroke-width="0\.(?:12|09)" stroke-linejoin="round"\/>/g)].map((r) => r[1]);
    const nbRoof = nbRoofs(zIso.figureHtml)[0];
    check('zones: in the colour model the neighbour filled in its zone\'s colour, not white, and no zone\'s line round it', !!nbRoof && nbRoof !== '#ffffff' && !new RegExp(`stroke="${line}" stroke-width="0\\.3"`).test(zIso.figureHtml), String(nbRoof));
    check('zones: the colour model keys each zone by its colour', (zIso.legend ?? []).some((e) => /coloured by zone/.test(e.label)) && (zIso.legend ?? []).some((e) => /^R4\b/.test(e.label) && /<path d="M1\.6,1\.1H3\.4V2\.5H1\.6Z" fill="#[0-9a-f]{6}"\/>/.test(e.swatch) && !/fill="none" stroke="#[0-9a-f]{6}" stroke-width="0\.45"/.test(e.swatch))
      && !(zIso.legend ?? []).some((e) => /Neighbours in white/.test(e.label)), (zIso.legend ?? []).map((e) => e.label).join(' | '));
    // Z. 2026-12, of Flamingo's massing in one colour after another, with a picture of a town drawn in many: "is it
    // possible to keep flamengo more colourfull? maybe use 2 colour shading or something". A street of one zone was a
    // town of one colour, so Flamingo's feasibility coloured each neighbour in one of six of its own. Then, shown that
    // town beside the floors page's grey one: "can we took the colours from right images - just to keep surorunding
    // buildings with grey, as they are on the image left. i like the yellow outline better on the images on right."
    // Each neighbour is the floors page's pale grey under a lighter roof, outlined in gold, the same on every page; its
    // key says so, and no zone is keyed by a colour no building wears. (The mix's own checks are at the end.)
    const greyRoof = axoShade(floorMannerNamed('flamingo')!.town.fill!, 1.3).toLowerCase();
    check('grey town: in Flamingo each neighbour the floors page\'s pale grey under a lighter roof, outlined in gold, in no colour of its zone', nbRoofs(zGrey.figureHtml).length > 0
      && nbRoofs(zGrey.figureHtml).every((f) => f === greyRoof) && new RegExp(`fill="${greyRoof}" fill-rule="evenodd" stroke="#d2952d" stroke-width="0\\.09"`).test(zGrey.figureHtml), `${nbRoofs(zGrey.figureHtml).join(' ')} | ${greyRoof}`);
    check('grey town: the same neighbour the same grey on another page', (() => { const a = nbRoofs(zGrey.figureHtml)[0], b = nbRoofs(zd.slides.find((sl) => sl.id !== zGrey.id && nbRoofs(sl.figureHtml).length > 0 && !isTestPage(sl.id, 'solar'))?.figureHtml ?? '')[0]; return !!a && a === b; })());
    check('grey town: its key says pale grey, outlined in gold; no zone keyed by a colour, and no word of a dashed one where none is drawn', (zGrey.legend ?? []).some((e) => /^Neighbours at their heights \([^)]*\), pale grey, outlined in gold$/.test(e.label))
      && !(zGrey.legend ?? []).some((e) => /^R4\b|coloured by zone|decorative colours/.test(e.label)), (zGrey.legend ?? []).map((e) => e.label).join(' | '));
    check('grey town: FLAMINGO_TOWN=zones and Canary keep their zone\'s colours', !!nbRoof && nbRoof !== greyRoof
      && (renderFeasibilityDeck(zoned, meta, { theme: 'canary' }).slides.find((sl) => sl.id === '03_within_controls')!.legend ?? []).some((e) => /^R4\b/.test(e.label)));
  }
  // (Canary's shadow plan, its contours, sweeps and towns, went with a path's own shadow page: Z. 2026-12, "there will
  // be one shadow analysis for all options together". The spread's shades and tones stay.)
  {
    // Z. 2026-11, on the massing's grey walls: "try to make a colourful volume shadow here, don't use grey". On a path's
    // own spread each neighbour's walls are shaded toward its zone's colour, what is built toward Canary's light blue.
    // (These are the white model's shades and tones: since 2026-12 a spread is a colour model, and they are read of
    // FEASIBILITY_ISO_MODEL=white.)
    {
      const zoned2 = { ...close, context: [{ rings: [east], heightM: 6.2, known: true, controls: { zone: 'R2' } }] } as unknown as FeasibilityBundle;
      const cz = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' }));
      const spread = cz.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      const fills = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#[0-9a-f]{6}" stroke-width="0\.3"/g)].map((x) => x[1]);
      const hue = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r - Math.min(g, b); };
      check('iso shade: a neighbour\'s walls shaded toward its zone\'s colour, not grey', fills(spread).some((f) => hue(f) > 20), fills(spread).join(' '));
      check('iso shade: Canary, what is built shaded toward the site\'s colour, as the report\'s isometric draws what stands on the site', [...spread.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#000000" stroke-width="0\.3"/g)].some((x) => { const [r, g, bb] = [1, 3, 5].map((i) => parseInt(x[1].slice(i, i + 2), 16)); return r - Math.max(g, bb) > 60; }));
      // Z. 2026-11: "this colouring, this shading style would be better for Kingfisher; Canary has different colours …
      // more colour, like this" (its solar view). Kingfisher takes the mapped colours as they are, a soft R2 pink, its
      // built walls a light blue; Canary the same hues at the saturation of its sun colours, its built walls sky blue.
      const kz = kfColour(() => whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'kingfisher' })));
      const lot2 = [[151.20043 + m, -33.9], [151.20043 + 30 * m, -33.9], [151.20043 + 30 * m, -33.89955], [151.20043 + m, -33.89955], [151.20043 + m, -33.9]];
      const lotted = { ...zoned2, parcels: [{ rings: [lot2], numbers: ['2'], zone: 'R2' }] } as unknown as FeasibilityBundle;
      const kSpread = kz.slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      const builtInks = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})" stroke="#000000" stroke-width="0\.3"/g)].map((x) => x[1]);
      check('zone tone: Kingfisher, a neighbour outlined and shaded in its zone\'s mapped colour', /stroke="#ffa6a3" stroke-width="0\.3"/.test(kSpread) && fills(kSpread).includes('#ffa6a3'), fills(kSpread).join(' '));
      // Z. 2026-11: "the colours for Canary are still off, please use the same colours you use for the isometry in the
      // report". Canary's neighbours take the colour of their storeys, as the report's built form page: a two-storey
      // house its blue, on its outline and its shaded walls, on the plan too; the zones are no longer on them.
      const blue = (h: string) => { const [r, g, bb] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return bb - Math.max(r, g) > 40; };
      const nbLines = [...spread.matchAll(/stroke="(#[0-9a-f]{6})" stroke-width="0\.3"/g)].map((x) => x[1]).filter((c) => c !== '#000000');
      check('zone tone: Canary, a neighbour in the colour of its storeys (the report\'s blue for two), outline and walls, in its massing', nbLines.some(blue) && fills(spread).some(blue)
        && !fills(spread).includes('#ffa6a3') && !fills(spread).includes('#ff6d68'), nbLines.join(' '));
      const cLegend = cz.slides.find((sl) => sl.id === '03_within_controls')!.legend ?? [];
      check('zone tone: Canary keys the storeys, not the zones, on its massing', cLegend.some((e) => /^1–2 storeys$/.test(e.label)) && cLegend.some((e) => /outlined by storey band/.test(e.label)) && !cLegend.some((e) => /^R2\b/.test(e.label))
, cLegend.map((e) => e.label).join(' | '));
      check('zone tone: Kingfisher\'s built walls shaded light blue', builtInks(kSpread).includes('#b4c6e7'), builtInks(kSpread).join(' '));
      process.env.FEASIBILITY_CANARY_ZONES = 'vivid';
      const cVivid = whiteModel(() => renderFeasibilityDeck(zoned2, meta, { theme: 'canary' })).slides.find((sl) => sl.id === '03_within_controls')!.figureHtml;
      check('zone tone: Canary\'s vivid zones still to be had, its built walls sky blue', /stroke="#ff6d68" stroke-width="0\.3"/.test(cVivid) && fills(cVivid).includes('#ff6d68') && builtInks(cVivid).includes('#7fa8ff'), fills(cVivid).join(' '));
      // the trees, the people and the traffic of a path's spread as the style draws them (Z. 2026-11: "the Kingfisher
      // isometry has different trees and people normally")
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
    check('land: the site\'s titles and the land next to it in tables, valued and counted', /Site titles/.test(landPage.figureHtml) && /<td>1 Site Street<\/td>/.test(landPage.figureHtml) && /<td>2 East Street<\/td>/.test(landPage.figureHtml)
      && /\$3,500\/m²/.test(landPage.figureHtml) && /\$2\.5 M 2024/.test(landPage.figureHtml), '');
    check('land: the narrative counts the titles and what adjoins, the key the classes', /The site has one title and one address on 1,500 m²\. The land is valued at \$5 M/.test(landPage.narrative ?? '') && /One property adjoins the site, with one owner and development potential/.test(landPage.narrative ?? '')
      && (landPage.legend ?? []).some((e) => /^One owner, development potential$/.test(e.label)) && !(landPage.legend ?? []).some((e) => /^Strata scheme/.test(e.label)), landPage.narrative);
    const strataDeck = renderFeasibilityDeck(withLand({ strata: true, units: 12, owners: 12, kind: 'strata', mark: 'cross', lastSale: undefined }), meta, { theme: 'canary' });
    const sLand = strataDeck.slides.find((sl) => sl.id === '02_land')!, sIso = strataDeck.slides.find((sl) => /_within_controls$/.test(sl.id))!;
    check('land: a strata scheme in its own class, with its units and an owner to each', /data-land="strata"/.test(sLand.figureHtml) && />12 units</.test(sLand.figureHtml) && (sLand.legend ?? []).some((e) => /^Strata scheme, one owner per unit$/.test(e.label))
      && /One property adjoins the site, a strata scheme with 12 owners/.test(sLand.narrative ?? ''), sLand.narrative);
    const yellow = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r > 200 && g > 160 && bl < 90; };
    const isoLines = (h: string) => [...h.matchAll(/stroke="(#[0-9a-f]{6})" stroke-width="0\.3"/g)].map((x) => x[1]).filter((c) => c !== '#000000');
    // (in the colour model a neighbour is in its zone's colour: a strata scheme has a line of its class's colour round
    // it, keyed; in the white model, as it was, the strata scheme alone takes a colour)
    check('land: in the massing a strata scheme alone is outlined in its colour and keyed; a single owner\'s house has no such line', isoLines(sIso.figureHtml).some(yellow)
      && !isoLines(ld.slides.find((sl) => /_within_controls$/.test(sl.id))!.figureHtml).some(yellow) && (sIso.legend ?? []).some((e) => /^Strata scheme/.test(e.label) && /fill="none"/.test(e.swatch))
      && (sIso.legend ?? []).some((e) => /strata schemes outlined, as on the land page/.test(e.label)), isoLines(sIso.figureHtml).join(' '));
    const sWhite = whiteModel(() => renderFeasibilityDeck(withLand({ strata: true, units: 12, owners: 12, kind: 'strata', mark: 'cross', lastSale: undefined }), meta, { theme: 'canary' })).slides.find((sl) => /_within_controls$/.test(sl.id))!;
    check('land: the white model, still to be had, draws the strata scheme alone in its colour', isoLines(sWhite.figureHtml).some(yellow) && (sWhite.legend ?? []).some((e) => /^Strata scheme/.test(e.label))
      && (sWhite.legend ?? []).some((e) => /Neighbours in white at their heights/.test(e.label)), isoLines(sWhite.figureHtml).join(' '));
    // Kingfisher's land page in line (Sami 2026-12: "colourfull lines rather then fills"): each property a hatch and a
    // band of its class's colour on white, no tint laid flat; the buildings white in a line of it; KINGFISHER_LAND=fill as it was
    {
      const kLand = (sl: ReturnType<typeof renderFeasibilityDeck>) => sl.slides.find((x) => x.id === '02_land')!;
      const kl = kLand(renderFeasibilityDeck(withLand({}), meta, { theme: 'kingfisher' })), kf = withEnv('KINGFISHER_LAND', 'fill', () => kLand(renderFeasibilityDeck(withLand({}), meta, { theme: 'kingfisher' })));
      check('land, kingfisher: each property in line, no tint laid flat; the buildings white in its colour; the key in line too', /<g data-land="open" data-land-line="1">/.test(kl.figureHtml) && !/<path data-land="open" d="[^"]+" fill="#[0-9a-f]{6}"\/>/.test(kl.figureHtml)
        && /data-land-building="1"[^>]*fill="#ffffff"/.test(kl.figureHtml) && (kl.legend ?? []).some((e) => /^One owner/.test(e.label) && /data-land-line/.test(e.swatch)));
      check('land, kingfisher: KINGFISHER_LAND=fill draws the tints as before', /<path data-land="open" d="[^"]+" fill="#[0-9a-f]{6}"\/>/.test(kf.figureHtml) && !/data-land-line/.test(kf.figureHtml));
    }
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
    // (Z. 2026-12: "courtyard building can be. just not on the roof"; "Two bars, front and back". The storeys on the ground
    // keep their courtyard; those over them are two whole buildings, each a bar on a wing of it, none over the courtyard)
    const [ground, front, rear] = wide.tiers;
    const inside = (q: XY, rg: XY[]) => { let k = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i].y > q.y) !== (rg[j].y > q.y) && q.x < ((rg[j].x - rg[i].x) * (q.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) k = !k; return k; };
    const onGround = (q: XY) => inside(q, ground.plate[0]) && !ground.plate.slice(1).some((h) => inside(q, h));
    const middle = (rg: XY[]) => ({ x: rg.reduce((t, q) => t + q.x, 0) / rg.length, y: rg.reduce((t, q) => t + q.y, 0) / rg.length });
    check('tiers: a courtyard on the ground stays one; over it, two bars, front and back, each on a wing of it', wide.tiers.length === 3 && ground.plate.length === 2 && ground.held === 'depth'
      && [front, rear].every((tr) => tr.plate.length === 1 && tr.from === 5 && tr.held === 'depth' && onGround(middle(tr.plate[0]))) && /front building/.test(front.name) && /rear building/.test(rear.name),
      wide.tiers.map((tr) => `${tr.name}: ${tr.plate.length} ${tr.held}`).join(' | '));
  }
  // Z. 2026-11: "would it be possible to sketch a simple plan of our building, according to the plans I provided
  // before: single-loaded, double-loaded volumes?" A typical floor of each tier that is one bar, on the path's floors
  // page: its apartments off a corridor, the lifts and stairs crossed, its length and depth written.
  {
    const lots = (wM: number, dM: number) => { const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574; const x0 = 151.2, y0 = -33.9; return [[x0, y0], [x0 + wM * dLon, y0], [x0 + wM * dLon, y0 + dM * dLat], [x0, y0 + dM * dLat], [x0, y0]]; };
    const barSite = { ...bundle, siteRing: lots(36, 62), siteAreaSqm: 36 * 62, frontages: ['TEST ST', null, null, null], controls: { ...bundle.controls, zoneCode: 'R4', maxHeightM: 29, heightUnits: 'm', fsr: 2.2 }, context: [], parcels: [], existing: [] } as unknown as FeasibilityBundle;
    const bd = renderFeasibilityDeck(barSite, meta, { theme: 'canary' });
    // (Z. 2026-12, on the sketches in the plan's own column: "this does not work. I think all the plans should sit
    // on the right". The floors have a page of their own after the plan's; drawn flat, FEASIBILITY_PLAN_FLOORS=flat, they
    // are these sketches, large on its right-hand page)
    const fl = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => renderFeasibilityDeck(barSite, meta, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const sketches = fl.figureHtml.match(/<svg data-floor-sketch="(single|double)"/g) ?? [];
    check('floor sketch: a typical floor of each tier on the floors page, not in the plan\'s column, double-loaded where it is deep', /Typical floors · a sketch/.test(fl.figureHtml) && sketches.length === 2 && sketches.every((x) => /double/.test(x))
      && (fl.figureHtml.match(/data-corridor="1"/g) ?? []).length === 2 && /data-floors-flat="1"/.test(fl.figureHtml), `${sketches.length} sketches`);
    const caps = [...fl.figureHtml.matchAll(/Storeys (\d+)–(\d+) · [^<]*about (\d+) apartments a floor/g)].map((x) => ({ from: Number(x[1]), to: Number(x[2]), n: Number(x[3]) }));
    const drawn = [...fl.figureHtml.matchAll(/<svg data-floor-sketch="double"[\s\S]*?<\/svg>/g)].map((x) => (x[0].match(/data-unit="/g) ?? []).length);
    check('floor sketch: as many apartments drawn as its caption counts, storey by storey as the schedule', caps.length === 2 && caps[0].from === 1 && caps.every((c, i) => c.n === drawn[i] && c.n >= 4), JSON.stringify({ caps, drawn }));
    // Z. 2026-11: "please, use canary colour. and use different colour for 1bed, 2bed, 3bed". An apartment is drawn in
    // its kind's colour, the style's own swatches. A floor's apartments are the study's mix, the kinds its caption
    // counts.
    // (Canary's were its lilac blue a one-bedroom, its yellow a two-bedroom, its red a three-bedroom; then, Z. 2026-12,
    // of the floors, "maybe change the colours of the furniture inside so you can clearly see, what unit type is it
    // inside", a firmer blue the one-bedroom, one kind one colour through the booklet; then "the canary is hard. dont
    // use green to - just warm colours, yellow, orange, red please". The kinds' colours are said in one place,
    // CANARY_KINDS, and these checks ask for whatever it says; `canary kinds`, further down, asks what it may say.)
    {
      const CANARY_BED: Record<string, string> = CANARY_KINDS;
      const SHORT: Record<string, string> = { studio: 'studio', '1 bed': 'one', '2 bed': 'two', '3 bed': 'three', '4 bed': 'four' };
      const kinds = (html: string, attr: string) => [...html.matchAll(new RegExp(`${attr}="(studio|one|two|three|four)"[^>]*? fill="(#[0-9a-f]{6})"`, 'g'))].map((x) => ({ kind: x[1], fill: x[2] }));
      const tally = (xs: { kind: string }[]) => { const m: Record<string, number> = {}; for (const x of xs) m[x.kind] = (m[x.kind] ?? 0) + 1; return m; };
      const first = (fl.figureHtml.match(/<svg data-floor-sketch="double"[\s\S]*?<\/svg>/) ?? [''])[0];
      const sk = kinds(first, 'data-unit');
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
    check('floor sketch: none on the spread, none for what stands', !/data-floor-sketch/.test(bd.slides.find((sl) => /_within_controls$/.test(sl.id))!.figureHtml)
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
      const ep = ed.slides.find((sl) => /_within_controls_floors$/.test(sl.id));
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
      const CANARY_BED: Record<string, string> = CANARY_KINDS;
      const fills = [...sk.matchAll(/<rect data-unit="(\w+)"[^>]*? fill="(#[0-9a-f]{6})"/g)];
      check('an L: its apartments in the colours of their bedrooms, two-bedrooms the most of them', fills.length === units.length && fills.every((m) => m[2] === CANARY_BED[m[1]]) && units.filter((u) => u.kind === 'two').length >= units.length / 2, units.map((u) => u.kind).join(' '));
      check('an L: the page says how its floor is planned', /Storeys? [\d–]+ forms? an L of two wings around a corner core, with about \d+ apartments per floor/.test(ef?.narrative ?? ''), ef?.narrative ?? '');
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
  // after its spread: its scheme as volumes taken apart tier by tier, each tier's typical floor on it.
  const d = renderFeasibilityDeck(site, meta2, { theme: 'canary' });
  const ids = d.slides.map((sl) => sl.id);
  const at = ids.findIndex((i) => /_within_controls$/.test(i));
  const floors = d.slides[at + 1];
  // (the cover's contents: a row a section, at the spread it starts on. A row a spread ran the list off the foot of
  // the page once a deck had forty spreads, and half the deck was not listed)
  {
    const rows = coverContents([['01_feasibility', 'Feasibility'], ['02_within_controls', 'Within the controls'], ['03_within_controls_floors', 'Within the controls: floors'],
      ['04_affordable_bonus', 'Affordable housing bonus'], ['05_shadow_compliance', 'Shadow compliance'], ['06_controls', 'Controls and assumptions']].map(([id, title]) => ({ id, title })));
    check('cover: its contents a row a section, at the spread it starts on, a path\'s floors under its name', JSON.stringify(rows.map((r) => `${r.n} ${r.title}`)) === JSON.stringify(['01 Feasibility', '02 Within the controls', '04 Affordable housing bonus', '05 Shadow compliance', '06 Controls and assumptions']), JSON.stringify(rows));
    const listed = [...(/class="abs cv-contents"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(d.html)?.[1] ?? '').matchAll(/<b>(\d+)<\/b><span>([^<]*)<\/span>/g)].map((m) => ({ n: Number(m[1]), title: m[2] }));
    const heads = d.slides.map((sl, i) => ({ n: i + 1, title: sl.title, id: sl.id })).filter((r) => !/_floors$/.test(r.id));
    // (15 pt on 5.88 mm from 107 mm down a 297 mm page: thirty lines, a title of over 22 letters two of them)
    const lines = listed.reduce((t, r) => t + Math.ceil(r.title.length / 22), 0);
    check('cover: the deck\'s contents list every section once and stand on the page', listed.length === heads.length && listed.every((r, i) => r.n === heads[i].n && r.title === heads[i].title.replace(/&/g, '&amp;'))
      && listed.length < d.slides.length && !listed.some((r) => /: floors$/i.test(r.title)) && lines <= 30, `${listed.length} rows, ${lines} lines, of ${d.slides.length} spreads: ${JSON.stringify(listed.map((r) => `${r.n} ${r.title}`))} for ${JSON.stringify(heads.map((r) => `${r.n} ${r.title}`))}`);
    // (Kingfisher's two-bedrooms were its centres' coral, #f7e5e1: white on a floor, and of its three-bedrooms' hue)
    const kf = renderFeasibilityDeck(site, meta2, { theme: 'kingfisher' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const kfBed = Object.fromEntries([...kf.figureHtml.matchAll(/data-exploded-unit="(\w+)"[^>]*? fill="(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
    const onWhite = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05); };
    check('floors: Kingfisher\'s kinds of apartment each a colour that reads on white, no two alike', ['one', 'two', 'three'].every((u) => kfBed[u] && onWhite(kfBed[u]) >= 1.4) && new Set(Object.values(kfBed)).size === Object.keys(kfBed).length, JSON.stringify(kfBed));
  }
  check('floors: a page of its own after the spread, titled for its path; the shadow page after every path\'s', at > 0 && /_within_controls_floors$/.test(floors.id) && floors.title === 'Within the controls: floors' && isTestPage(floors.id, 'floors')
    && ids.findIndex((i) => /_shadow_compliance$/.test(i)) > at + 1 && !ids.some((i) => /_(plan_and_separation|shadow|solar_access|views_from_the_sun)$/.test(i)), ids.join(' '));
  const tiers = floors.figureHtml.match(/<g data-exploded-tier="\d+">/g) ?? [], levels = [...floors.figureHtml.matchAll(/<g data-exploded-floor="(\d+)" clip-path=[\s\S]*?<\/g>/g)];
  check('floors: the scheme taken apart tier by tier, each a volume with its walls, each topped by its typical floor', /data-exploded="1"/.test(floors.figureHtml) && tiers.length === 2 && levels.length === 2
    && (floors.figureHtml.match(/data-exploded-lift="1"/g) ?? []).length >= 2 && !/data-floor-sketch/.test(floors.figureHtml), `${tiers.length} tiers, ${levels.length} floors`);
  const said = floorTable(floors.figureHtml).map((row) => Number(/^about (\d+)$/.exec(row[4])?.[1]));
  check('floors: as many apartments on a tier as its row of the table says, in the colours of their bedrooms', levels.length === said.length && levels.every((m, i) => (m[0].match(/data-exploded-unit="/g) ?? []).length === said[i])
    && new RegExp(`data-exploded-unit="two"[^>]*? fill="${CANARY_KINDS.two}"`).test(floors.figureHtml) && new RegExp(`data-exploded-unit="one"[^>]*? fill="${CANARY_KINDS.one}"`).test(floors.figureHtml), `${levels.map((m) => (m[0].match(/data-exploded-unit="/g) ?? []).length).join(' ')} of ${said.join(' ')}`);
  // (Z. 2026-12, of each tier's name on a white plate beside it: "these should sit probably somewhere else. look to the
  // report - transit for example to see how its solved. or it may be on the left side". A tier carries its number in
  // a ring, as the report numbers what its maps show, and the table beside the drawing says the rest: its storeys,
  // its plate, its plan, what a floor holds. The drawing writes no name, and has no plate and no leader.)
  check('floors: it stands on its site, in the site\'s chain line, with a north point; each tier carries its number, keyed to its row of the table', /data-exploded-ground="1"[\s\S]*<path data-site [^>]*stroke-dasharray=/.test(floors.figureHtml) && /data-exploded-north="1"/.test(floors.figureHtml)
    && badgesOf(floors.figureHtml).map((bd) => bd.n).join(' ') === '1 2' && floorTable(floors.figureHtml).map((row) => tierNos(row[0]).join(' ')).join('|') === '1|2'
    && floorTable(floors.figureHtml).every((row) => /^\d+(?:–\d+)?(?: \([\d,\u00a0]+\u00a0part\u2011built\))?$/.test(row[1]) && /^\d+ × \d+ m/.test(row[2]) && /loaded off a/.test(row[3]) && /<span class="ybed"><svg class="yb"[^>]*><rect data-bed-row="\w+"[^>]*\/><\/svg>\d+ × \d bed<\/span>/.test(row[5]))
    && (floors.legend ?? []).some((e) => /data-badge-key/.test(e.swatch) && /^Tier number, as in the typical floors table/.test(e.label)),
    `${badgesOf(floors.figureHtml).map((bd) => `${bd.n} on a ${bd.on}`).join(', ')}; ${floorTable(floors.figureHtml).map((row) => row.slice(1, 5).join(' / ')).join(' | ')}`);
  check('floors: the drawing writes no name of a tier, and has no plate and no leader: its figures, its streets and its numbers alone', wordsOn(floors.figureHtml).length >= 4
    && wordsOn(floors.figureHtml).every((w) => !/storey|alike|apartment|\bbed\b|loaded|×/i.test(w)) && !/data-exploded-leader|<rect x="[-\d.]+" y="[-\d.]+" width="[-\d.]+" height="[-\d.]+" fill="#ffffff"\/>/.test(floors.figureHtml),
    wordsOn(floors.figureHtml).filter((w) => /storey|alike|apartment|\bbed\b|loaded|×/i.test(w)).join(' | '));
  check('floors: the column lists them, the key names the kinds of apartment, the page says what a floor holds', /<td>about \d+<\/td>/.test(floors.figureHtml) && (floors.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch)).length >= 2
    && /^Storeys 1–\d+ are double-loaded off a corridor, with about \d+ apartments per floor/.test(floors.narrative ?? '') && /The massing is on page \d+\. The shadows of all options are on page \d+\./.test(floors.sources ?? ''), floors.narrative ?? '');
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
      && !drawn.apart, `${n(drawn.svg, /<g data-exploded-tier="1">/g)} tiers, ${n(drawn.svg, /data-exploded-lift="1"/g)} lift lines, ${stand} standing in the town`);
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
    // (a setback whose line is seen whole is drawn, its figure on its line between its ticks wherever its letters are
    // seen there. Of two buildings one behind the other, the near one of two storeys and the far one of four, the far
    // one's setback off its corner to the boundary runs on the ground just past the near one's roof: over the middle of
    // the line the box of its figure had a corner behind the far one's wall, though none of its letters was; below the
    // line its letters lay on the near one's roof. It was left off, its line and its ticks with it, as Lidcombe's 6.3 m
    // was, off a tier's corner to its north-west boundary. And with the far one reaching half a metre further west, its
    // setback shorter: in the wider face of Flamingo and Kingfisher no place along the line has the whole box of its
    // figure seen, only its letters, as at Lidcombe. Each figure read by its ticks and its letters' width as the look's
    // face sets them, along its line)
    {
      const ADV: Record<string, Record<string, number>> = { wide: { digit: 0.636, '.': 0.318, ' ': 0.318, '\u00a0': 0.318, m: 0.974 }, arial: { digit: 0.556, '.': 0.278, ' ': 0.278, '\u00a0': 0.278, m: 0.833 } };
      const behind = { ...two, tiers: [{ ...twin(t0, 'Building A', 0, 0.3), to: 2 }, twin(t0, 'Building B', 0.45, 1)], floors: [...floorsOf(0, 0, 0.4).filter((f) => f.storey <= 2), ...floorsOf(0, 1, 0.4)] };
      const xsOf = t0.plate.flat().map((q) => q.x), wx = Math.min(...xsOf), ex = Math.max(...xsOf);
      const west = (tr: typeof t0, m: number) => {
        const out = (rg: XY[]) => rg.map((q) => ({ x: ex - ((ex - q.x) * (ex - wx + m)) / (ex - wx), y: q.y }));
        return { ...tr, plate: tr.plate.map(out), envelope: tr.envelope.map(out), plateSqm: (tr.plateSqm * (ex - wx + m)) / (ex - wx), envelopeSqm: (tr.envelopeSqm * (ex - wx + m)) / (ex - wx) };
      };
      const scenes = { behind, reach: { ...behind, tiers: [behind.tiers[0], west(behind.tiers[1], 0.48)] } };
      const read = (['behind', 'reach'] as const).flatMap((at) => ['canary', 'flamingo', 'heron', 'kingfisher'].map((look) => {
        const h = withTemplate(look, () => explodedFloors(site, st, scenes[at], { w: 210, h: 297 }, at)).svg, adv = ADV[/^(flamingo|kingfisher)$/.test(look) ? 'wide' : 'arial'];
        const figs = [...h.matchAll(/<g data-exploded-dim="setback">(?:(?!<\/g>).)*?<path d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)"[^>]*stroke-linecap="round"[^>]*\/><text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)" y="[-\d.]+"[^>]*? font-size="([\d.]+)" letter-spacing="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => {
          const v = m.slice(1, 9).map(Number), p0 = [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2], p1 = [(v[4] + v[6]) / 2, (v[5] + v[7]) / 2], mx = m[9].split(' ').map(Number), fs = Number(m[10]), ls = Number(m[11]);
          const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), run = [...m[12]].reduce((t, ch) => t + (adv[ch] ?? adv.digit) * fs + ls, -ls) * Math.hypot(mx[0], mx[1]);
          const t = ((mx[4] - p0[0]) * (p1[0] - p0[0]) + (mx[5] - p0[1]) * (p1[1] - p0[1])) / (L * L), off = Math.abs((mx[4] - p0[0]) * (p1[1] - p0[1]) - (mx[5] - p0[1]) * (p1[0] - p0[0])) / L;
          return { label: m[12], ok: t * L >= run / 2 && (1 - t) * L >= run / 2 && off < 0.05, at: `${m[12]} ${(t * L).toFixed(2)} of ${L.toFixed(2)}` };
        });
        return { look: `${at} ${look}`, n: (h.match(/<g data-exploded-dim="setback">/g) ?? []).length, figs };
      }));
      check('floors: a setback seen whole just past the roof of a building before it is drawn, its figure on its line between its ticks, in every look', read.every((r) => r.n === 6 && r.figs.length === r.n && r.figs.every((f) => f.ok)),
        read.map((r) => `${r.look} ${r.n}: ${r.figs.map((f) => `${f.at}${f.ok ? '' : ' OFF'}`).join(', ')}`).join(' | '));
    }
    // (and a tier of higher storeys over one of them is lifted over it, as it was)
    const t1 = yb.tiers[1], three = { ...two, storeys: yb.storeys, tiers: [...two.tiers, twin(t1, 'Building A, upper', 0, 0.4)], floors: [...two.floors, ...floorsOf(1, 2, 0.4)] };
    const lifted = explodedFloors(site, st, three, { w: 210, h: 297 }, 'three');
    const upper = lifted.svg.indexOf(`<g data-exploded-tier="${t1.from}">`), lastStand = lifted.svg.lastIndexOf('<g data-axo-paper '), groundEnd = lifted.svg.indexOf('data-exploded-north-plate'),
      groundAt = lifted.svg.indexOf('<g data-exploded-ground="1"'), paperOfUpper = lifted.svg.lastIndexOf('<g data-axo-paper ', upper);
    // (and the key says a tier is lifted clear of the one under it only on a page where one is)
    const saysLifted = (sl: typeof floors) => (sl.legend ?? []).some((e) => /lifted off the tier below/.test(e.label));
    const floorPages = d.slides.filter((sl) => isTestPage(sl.id, 'floors') && /data-exploded="1"/.test(sl.figureHtml));
    check('floors: the key says a tier is lifted clear of the one under it only where one is lifted', drawn.apart === false && lifted.apart === true && floorPages.length >= 1
      && floorPages.every((sl) => saysLifted(sl) === /data-exploded-lift="1"/.test(sl.figureHtml)),
      `${drawn.apart} ${lifted.apart}; ${floorPages.map((sl) => `${sl.id.replace(/^.*?_/, '')}:${saysLifted(sl)}/${/data-exploded-lift="1"/.test(sl.figureHtml)}`).join(' ')}`);
    // (nor is the drawing called exploded where nothing is lifted: a review found a page of two buildings standing
    // side by side on the ground so labelled, and its key keying lift lines it had none of)
    // (its scale second in its name, the booklet's one scale, as its massing's page says it)
    const called = (sl: typeof floors) => /Typical floors · 1:\d+ · exploded isometric · /.test(sl.figureHtml);
    check('floors: the drawing is called an exploded isometric only where a tier is lifted, an isometric where none is; the key keys the lift lines there', floorPages.every((sl) => /Typical floors · 1:\d+ · (?:exploded )?isometric · /.test(sl.figureHtml)
      && called(sl) === /data-exploded-lift="1"/.test(sl.figureHtml) && (sl.legend ?? []).some((e) => /lifted off the tier below on fine dashed lines/.test(e.label)) === called(sl)),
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
    // (and it stands in the town as the tier under it does, in the one order of what stands: a building nearer the eye
    // is drawn over it as over the tier under it. Drawn over the town, a tree in a notch of the building, behind its
    // wing, stood over the wing: Z. 2026-12, "the tree here is wrong. the overlaing issues. please try to solve it once for all. its reaccuring")
    check('floors: a tier of higher storeys is lifted over the building under it, and stands in the town among its buildings', n(lifted.svg, /<g data-exploded-tier="1">/g) === 2 && n(lifted.svg, /data-exploded-lift="1"/g) >= 2
      && upper > groundAt && upper < groundEnd && /^<g data-axo-paper [^>]*><g data-exploded-in-town="\d+">$/.test(lifted.svg.slice(paperOfUpper, upper)) && lastStand > groundAt && lastStand < groundEnd
      && !!lifted.apart && badgesOf(lifted.svg).map((bd) => bd.n).sort().join(' ') === '1 2 3', `${n(lifted.svg, /data-exploded-lift="1"/g)} lift lines`);
  }
  // Z. 2026-12: "can you also show the isometric plan views with 3d context? as we have in other layouts?". The town
  // round the site stands, drawn by the massing's own renderer at this drawing's scale: a building nearer the eye
  // than the tier on the ground is drawn after it, one farther before it; the town is grey, no zone's colour in it.
  {
    const ground = floors.figureHtml.slice(floors.figureHtml.indexOf('data-exploded-ground="1"'));
    const tierAt = ground.indexOf('<g data-exploded-tier="1">'), paperAt = ground.lastIndexOf('<g data-axo-paper ', tierAt), endAt = ground.indexOf(`<g data-exploded-tier="${tiers.length > 1 ? 5 : 1}">`, tierAt + 1), plateAt = ground.indexOf('data-exploded-north-plate');
    const wall = /<path d="M[^"]+Z" fill="#[0-9a-f]{6}" stroke="#8f8f8f"/g, before = (ground.slice(0, paperAt).match(wall) ?? []).length, after = (ground.slice(tierAt, plateAt).match(wall) ?? []).length;
    check('floors: the town round the site stands, at its heights: the tier on the ground is drawn among its buildings, the farther before it and the nearer after', /data-exploded-town="2"/.test(floors.figureHtml) && paperAt > 0 && tierAt > paperAt
      && before >= 2 && after >= 2 && /<g data-axo-paper transform="scale\([\d.e-]+\) translate\(-?[\d.]+,-?[\d.]+\)">/.test(ground), `${before} faces before the tier, ${after} after`);
    // (in Heron, the line model, the town is white and the key says so)
    const heronFloors = renderFeasibilityDeck(site, meta2, { theme: 'heron' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    check('floors: in Heron the town is white and the key says so', (heronFloors.legend ?? []).some((e) => /^Neighbours at their heights \(.*\), white(?:[;.]|$)/.test(e.label)) && (floors.legend ?? []).some((e) => /^Neighbours at their heights \(.*\), grey(?:[;.]|$)/.test(e.label)));
    check('floors: the lifted tier stands in the town too, and the town is grey: no colour but the site\'s line', tiers.length > 1 && endAt > tierAt && plateAt > endAt && /<g data-axo-paper [^>]*><g data-exploded-in-town="\d+">$/.test(ground.slice(0, endAt))
      && !/<path d="M[^"]+Z" fill="#(?!([0-9a-f]{2})\1\1")[0-9a-f]{6}"/.test(ground.slice(0, paperAt)) && !/fill="#ffffff" fill-rule="evenodd" stroke="#8f8f8f"/.test(ground)
      && (floors.legend ?? []).some((e) => /^Neighbours at their heights \(.*\), grey(?:[;.]|$)/.test(e.label)));
  }
  // (the north point is kept within the drawing: on a site that fronts the street north of it north points down the
  // page, and the arrow with its letter is raised by what would run past the drawing's foot. A review found its plate cut by it)
  {
    const northFront = { ...site, frontages: [null, null, 'TEST ST', null] } as unknown as FeasibilityBundle, stN = feasibilityStudy(northFront), svgN = explodedFloors(northFront, stN, pathSun(northFront, stN, 'withinControls')!.y, { w: 210, h: 297 }, 'nf').svg;
    const plateN = /data-exploded-north-plate="1" x="[-\d.]+" y="([-\d.]+)" width="[-\d.]+" height="([-\d.]+)"/.exec(svgN), arrowN = /data-exploded-north="1" d="M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(svgN);
    check('floors: the north point is kept within the drawing where north points down the page', !!plateN && !!arrowN && Number(arrowN[2]) > Number(arrowN[1]) + 3 && Number(plateN[1]) + Number(plateN[2]) <= 297 - 16,
      `arrow from y ${arrowN?.[1]} to ${arrowN?.[2]}, plate to ${plateN ? (Number(plateN[1]) + Number(plateN[2])).toFixed(2) : '-'} of ${297 - 16}`);
    // (and nothing of the town cut along an edge drawn nowhere: the plate's edge drawn, a hairline in the north
    // point's ink; the town's frame under the page's name, whose white box (its foot 13.5 mm down, labelBox) stood in
    // the town and cut its crowns flat along its foot)
    const plateEdge = /<rect data-exploded-north-plate="1"[^>]* stroke="(#[0-9a-f]{6})" stroke-width="0.1"/.exec(svgN), arrowInk = /data-exploded-north="1" d="[^"]*" fill="none" stroke="(#[0-9a-f]{6})"/.exec(svgN)?.[1];
    check('floors: the north point\'s plate has its edge drawn, in the north point\'s ink', !!plateEdge && plateEdge[1] === arrowInk, `${plateEdge?.[1]} against ${arrowInk}`);
    const townTop = /<clipPath id="axo-nf-town"><rect x="0" y="([-\d.]+)"/.exec(svgN);
    check('floors: the town\'s frame starts under the page\'s name, not under its white box', !!townTop && Number(townTop[1]) >= 8 + 5.5, `the frame from y ${townTop?.[1]}`);
  }
  // (the lots the site is made of are not ruled across it, under the scheme: a neighbour's lot is drawn, the site's own are not)
  {
    const next = { rings: [lot(15, 40, -24, 0)], numbers: ['2'] };
    const pageWith = (parcels: object[]) => renderFeasibilityDeck({ ...site, parcels } as unknown as FeasibilityBundle, meta2, { theme: 'canary' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml;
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
    const rf = renderFeasibilityDeck(rear, meta2, { theme: 'canary' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const sepsOf = (h: string) => [...h.matchAll(/<g data-exploded-dim="separation"([^>]*)>(.*?)<\/g>/g)].map((m) => ({ raised: /data-exploded-raised="1"/.test(m[1]), lifted: /data-exploded-lifted="1"/.test(m[1]), status: /data-separation="(clear|blank|short)"/.exec(m[1])?.[1], svg: m[2], m: Number(/>([\d.]+) m<\/text>/.exec(m[2])?.[1]), asked: /data-exploded-asked="1"[^>]*>min (\d+) m</.exec(m[2])?.[1] }));
    const seps = sepsOf(rf.figureHtml), back = seps.find((e) => e.raised);
    check('floors: a separation behind the scheme is drawn level with the floor looked into, what is asked under its figure, dashed where it holds only with a blank face', !!back && near(back.m, 10, 0.3) && back.asked === '12' && back.status === 'blank'
      && /stroke-dasharray="1\.1 0\.7"/.test(back.svg) && /<path data-exploded-witness="1"/.test(back.svg), JSON.stringify(seps.map((e) => [e.m, e.status, e.raised])));
    check('floors: a separation the eye sees on the ground is drawn there; the key says both', seps.some((e) => !e.raised && e.asked === '12' && e.status === 'clear' && !/stroke-dasharray/.test(e.svg)) && seps.length === sepsOf(floors.figureHtml).length + 2
      && (rf.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /^Building separation to each facing building: distance above the line, ADG 3F-1 minimum below; dashed where it passes only with a blank wall\. Where a building hides it at ground level, it is drawn higher/.test(e.label)),
      `${seps.length} of ${sepsOf(floors.figureHtml).length} + 2: ${JSON.stringify(seps.map((e) => [e.m, e.status, e.raised]))}`);
    // (and the key keys the dashed line, one face blank, only on a page that draws one: a house 30 m east of the
    // site, past where a face must be blank, has its separation clear, and the page's key says nothing of blank faces)
    const far = { ...site, context: [neighbour(lot(14, 20, 54, 20), 6.2)] } as unknown as FeasibilityBundle;
    const ff = renderFeasibilityDeck(far, meta2, { theme: 'canary' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const saysBlank = (sl: typeof rf) => (sl.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /dashed where it passes only with a blank wall/.test(e.label));
    const blanks = (sl: typeof rf) => sepsOf(sl.figureHtml).filter((e) => e.status === 'blank').length;
    const keyDashed = (sl: typeof rf) => (sl.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /stroke-dasharray/.test(e.swatch));
    check('floors: the key says a separation is dashed, one face blank, only where one is drawn so', blanks(rf) >= 1 && saysBlank(rf) && keyDashed(rf) && sepsOf(ff.figureHtml).length >= 1 && blanks(ff) === 0 && !saysBlank(ff) && !keyDashed(ff)
      && (ff.legend ?? []).some((e) => /data-separation-key/.test(e.swatch) && /^Building separation to each facing building: distance above the line, ADG 3F-1 minimum below(?:\.|$)/.test(e.label)),
      `${blanks(rf)} blank of ${sepsOf(rf.figureHtml).length}, said ${saysBlank(rf)}; ${blanks(ff)} blank of ${sepsOf(ff.figureHtml).length}, said ${saysBlank(ff)}: ${JSON.stringify(sepsOf(ff.figureHtml).map((e) => [e.m, e.status]))}`);
    // (as on the plan page: a separation that holds and runs on through a nearer building, itself dimensioned, is
    // left off; the same one beside that building's line, not through it, is drawn)
    const stR = feasibilityStudy(rear), psR = pathSun(rear, stR, 'withinControls')!;
    const real = psR.separation.map((r) => ({ ...r.today, index: r.index })), east = real.find((g) => g.status === 'clear')!;
    const ux = (east.b.x - east.a.x) / east.distanceM, uy = (east.b.y - east.a.y) / east.distanceM;
    const beyond = (off: number) => ({ ...east, distanceM: east.distanceM + 6, a: { x: east.a.x - uy * off, y: east.a.y + ux * off }, b: { x: east.b.x + ux * 6 - uy * off, y: east.b.y + uy * 6 + ux * off } });
    const count = (ss: typeof real) => explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'thr', ss).dims.separation;
    // (a figure has no halo to keep a line off its letters — "no white outline for text" — so where one lies on a
    // tier's wall the wall's storey rules stop short of it, as a lift line does: a rule that is broken is broken about
    // a figure, and none runs under one. A separation that runs along a wall, 0.6 m off it, had its figure written on
    // the wall, where the wall hides it; it is set where it is seen, clear of the wall's rules. On a page with no
    // figure on a wall every rule runs whole)
    {
      const along = { ...east, distanceM: Math.hypot(0.6, 18), status: 'short' as const, a: { x: east.a.x, y: east.a.y - 6 }, b: { x: east.a.x + 0.6, y: east.a.y + 12 } };
      const ruled = explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'rl', [along]).svg;
      const rulesOf = (h: string) => (h.match(/data-exploded-rule="1" d="[^"]*"/g) ?? []).map((r) => [...r.matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((m) => m.slice(1, 5).map(Number)));
      // (the middle of the figure's letters: its matrix sets it, its line a little over its dimension's)
      const figMid = [...sepsOf(ruled).map((e) => e.svg).join('').matchAll(/<text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*>[\d.]+ m</g)].map((m) => { const [, , c, dd, e, f] = m[1].split(' ').map(Number), up = Number(m[2]) - 0.8; return [e + c * up, f + dd * up]; });
      const off = ([px, py]: number[], [x1, y1, x2, y2]: number[]) => { const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = l2 ? Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2)) : 0; return Math.hypot(px - x1 - (x2 - x1) * t, py - y1 - (y2 - y1) * t); };
      const broken = rulesOf(ruled).filter((r) => r.length === 2), gapAt = broken.map((r) => [(r[0][2] + r[1][0]) / 2, (r[0][3] + r[1][1]) / 2]);
      check('floors: a wall\'s storey rules stop short of a figure that lies on the wall, and a figure is not written where the wall hides it', rulesOf(rf.figureHtml).length >= 4 && rulesOf(rf.figureHtml).every((r) => r.length === 1) && figMid.length === 1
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
    const tallPage = renderFeasibilityDeck({ ...site, context: [...site.context, neighbour(lot(9, 20, -9.5, 32), 30)] } as unknown as FeasibilityBundle, meta2, { theme: 'canary' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const keyOf = (sl: typeof rf) => (sl.legend ?? []).find((e) => /data-separation-key/.test(e.swatch))?.label ?? '';
    const keyed = [...d.slides.filter((sl) => isTestPage(sl.id, 'floors') && /data-exploded="1"/.test(sl.figureHtml)), rf, tallPage];
    check('floors: the key says a separation is drawn higher, or at a lifted tier, only on a page that draws one so', keyed.every((sl) => /it is drawn higher/.test(keyOf(sl)) === sepsOf(sl.figureHtml).some((e) => e.raised)
      && /From a lifted tier, it is drawn at that tier/.test(keyOf(sl)) === sepsOf(sl.figureHtml).some((e) => e.lifted)) && sepsOf(tallPage.figureHtml).some((e) => e.lifted) && sepsOf(rf.figureHtml).some((e) => e.raised),
      keyed.map((sl) => `${sl.id.replace(/^\d+_/, '')}:${sepsOf(sl.figureHtml).map((e) => `${e.raised ? 'r' : ''}${e.lifted ? 'l' : ''}-`).join('')}`).join(' '));
    // (and that it is drawn higher still, over both the roof it runs to and the floor looked into, a dashed line down
    // to each, only on a page that draws one so: one is set so where a line of the drawing runs through its figure at
    // both. Lidcombe's 7.8 m was set 4.25 m over the floor looked into, and the key said it was level with it. Here the
    // 16.0 m to the block south-east of the site, on the page of the affordable housing bonus)
    const downTwice = (e: ReturnType<typeof sepsOf>[number]) => (e.svg.match(/<path data-exploded-witness="1"/g) ?? []).length === 2;
    const keyedHigh = [...keyed, ...['flamingo', 'canary'].flatMap((theme) => renderFeasibilityDeck(site, meta2, { theme }).slides.filter((sl) => /_floors$/.test(sl.id) && /data-exploded="1"/.test(sl.figureHtml)))];
    check('floors: the key says a separation is drawn higher still, over the roof it runs to and the floor looked into, only on a page that draws one so', keyedHigh.every((sl) => /it is drawn higher still/.test(keyOf(sl)) === sepsOf(sl.figureHtml).some(downTwice))
      && keyedHigh.some((sl) => sepsOf(sl.figureHtml).some(downTwice)),
      keyedHigh.map((sl) => `${sl.id.replace(/^\d+_/, '')}:${sepsOf(sl.figureHtml).filter(downTwice).map((e) => e.m).join('/')}${/it is drawn higher still/.test(keyOf(sl)) ? ' said' : ''}`).join(' '));
    // (nothing of the town stands under a dimension: a tree in the middle of the separation drawn on the ground
    // east of the scheme is left out, and the page is as it was; the same tree by the street is drawn)
    const mid = { x: (east.a.x + east.b.x) / 2, y: (east.a.y + east.b.y) / 2 }, treeAt = (x: number, yy: number) => ({ ...rear, trees: [{ lon: x0 + x * dLon, lat: y0 + yy * dLat, canopyM: 6, source: 'aerial' }] }) as unknown as FeasibilityBundle;
    const pageOf = (bb: FeasibilityBundle) => renderFeasibilityDeck(bb, meta2, { theme: 'canary' }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml;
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
    // (and so no line the town or a tier draws runs through a separation's figure or what is asked under it: it would
    // be read through the letters. Lidcombe's 7.8 m lay over the roof of the building it measures to, that roof's near
    // edge between its 7 and its 8; a min 12 m lay along the foot of a wall behind it. Here the 16.0 m to the block
    // south-east of the site lay so, the foot of the block's wall through its last letters and its min 12 m. Every
    // line drawn in the town and in the tiers stood among it, on the page; each figure's letters as wide as the
    // look's face sets them, DejaVu Sans in Flamingo, about Arial's widths in Canary, from the baseline to the top of
    // a figure)
    const drawnLines = (h: string): { a: number[]; b: number[]; ink: string; town: boolean }[] => {
      const g = h.slice(h.indexOf('data-exploded-ground="1"'), h.indexOf('data-exploded-north-plate')), fit = /<g transform="translate\((-?[\d.]+),(-?[\d.]+)\) scale\(([\d.]+)\)">/.exec(g);
      if (!fit) return [];
      const [tx, ty, k] = fit.slice(1, 4).map(Number), segs: { a: number[]; b: number[]; ink: string; town: boolean }[] = [];
      // (the town's own units under its fit; what it sets in the page's millimetres, its tiers, as they are; what is
      // defined to use elsewhere, or placed under a transform of its own, left out)
      const open: ('fit' | 'paper' | 'aside' | 'as-is')[] = [];
      for (const [tag, close, name, attrs, self] of g.matchAll(/<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>/g)) {
        if (close) { open.pop(); continue; }
        const as = open.includes('aside') ? 'aside' : open.includes('paper') ? 'paper' : open.includes('fit') ? 'fit' : 'aside';
        if (!self) open.push(tag === fit[0] ? 'fit' : /^(defs|symbol|clipPath|mask|pattern|text)$/.test(name) ? 'aside' : name === 'g' && / data-axo-paper/.test(attrs) ? 'paper' : / transform="/.test(attrs) ? 'aside' : 'as-is');
        const ink = / stroke="([^"]+)"/.exec(attrs)?.[1];
        if (as === 'aside' || !ink || ink === 'none') continue;
        const P = (x: number, y: number) => (as === 'paper' ? [x, y] : [tx + x * k, ty + y * k]), town = as === 'fit';
        if (name === 'line') { const c = ['x1', 'y1', 'x2', 'y2'].map((a) => Number(new RegExp(` ${a}="(-?[\\d.]+)"`).exec(attrs)?.[1])); segs.push({ a: P(c[0], c[1]), b: P(c[2], c[3]), ink, town }); continue; }
        for (const piece of (/ d="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/(?=M)/).filter((pc) => /^[MLZ\d\s,.\-]+$/.test(pc))) {
          const pts = [...piece.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((q) => P(Number(q[1]), Number(q[2])));
          pts.forEach((q, i) => { if (i) segs.push({ a: pts[i - 1], b: q, ink, town }); });
          if (/Z\s*$/.test(piece) && pts.length > 2) segs.push({ a: pts[pts.length - 1], b: pts[0], ink, town });
        }
      }
      return segs;
    };
    const FACES = { dejavu: { digit: 0.636, '.': 0.318, ' ': 0.318, ' ': 0.318, m: 0.974, i: 0.278, n: 0.634 }, arial: { digit: 0.556, '.': 0.278, ' ': 0.278, ' ': 0.278, m: 0.833, i: 0.222, n: 0.556 } };
    const sepLetters = (h: string, face: keyof typeof FACES) => [...h.matchAll(/<g data-exploded-dim="separation"[^>]*>(.*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/<text data-exploded-(?:lying|asked)="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*? font-size="([\d.]+)"(?: letter-spacing="([\d.]+)")?[^>]*>([^<]*)<\/text>/g)]).map((m) => {
      const [a, b, c, dd, e, f] = m[1].split(' ').map(Number), y = Number(m[2]), fs = Number(m[3]), ls = Number(m[4] ?? 0), adv: Record<string, number> = FACES[face];
      const w = [...m[5].replace(/&nbsp;|&#160;/g, ' ')].reduce((t, ch) => t + (/\d/.test(ch) ? adv.digit : adv[ch] ?? adv.m) * fs + ls, -ls);
      return { label: m[5], quad: [[-w / 2, y - 0.72 * fs], [w / 2, y - 0.72 * fs], [w / 2, y], [-w / 2, y]].map(([x, yy]) => [a * x + c * yy + e, b * x + dd * yy + f]) };
    });
    const runsThrough = (p: number[], q: number[], quad: number[][]) => {
      const area = quad.reduce((t, v, i) => t + v[0] * quad[(i + 1) % 4][1] - quad[(i + 1) % 4][0] * v[1], 0), pts = area < 0 ? [...quad].reverse() : quad;
      let t0 = 0, t1 = 1;
      for (let i = 0; i < 4; i++) {
        const v = pts[i], n = pts[(i + 1) % 4], nx = v[1] - n[1], ny = n[0] - v[0], num = nx * (p[0] - v[0]) + ny * (p[1] - v[1]), den = nx * (q[0] - p[0]) + ny * (q[1] - p[1]);
        if (Math.abs(den) < 1e-12) { if (num < 0) return false; continue; }
        if (den > 0) t0 = Math.max(t0, -num / den); else t1 = Math.min(t1, -num / den);
        if (t0 >= t1 - 1e-6) return false;
      }
      return true;
    };
    const lettersCrossed = (h: string, face: keyof typeof FACES) => { const segs = drawnLines(h); return sepLetters(h, face).map((fg) => ({ label: fg.label, by: segs.filter((sg) => runsThrough(sg.a, sg.b, fg.quad)).map((sg) => sg.ink) })); };
    const floorsIn = (bb: FeasibilityBundle, theme: string) => renderFeasibilityDeck(bb, meta2, { theme }).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml;
    const readLetters = [['flamingo', 'dejavu'], ['canary', 'arial']].flatMap(([theme, face]) => [['site', site], ['rear', rear]].map(([nm, bb]) => ({ at: `${theme} ${nm}`, read: lettersCrossed(floorsIn(bb as FeasibilityBundle, theme), face as keyof typeof FACES) })));
    check('floors: no line the town or a tier draws runs through a separation\'s figure or what is asked under it', readLetters.every((r) => r.read.length >= 2 && r.read.every((fg) => !fg.by.length)) && drawnLines(rf.figureHtml).length > 100,
      readLetters.map((r) => `${r.at}: ${r.read.map((fg) => `${fg.label}${fg.by.length ? ` crossed by ${[...new Set(fg.by)].join(' ')}` : ''}`).join(', ')}`).join('; '));
    // (Canary's own floors in its own deck, their tiers hatched as its massings hatch a wall turned from the light: a
    // hatch's lines stop short of a figure as a storey's rule does. None runs through a figure's letters, on the site
    // and on the rear site, where separations are written on walls; and a line is broken somewhere for one)
    {
      const ownFloors = [['site', site], ['rear', rear]].map(([nm, bb]) => ({ at: nm as string, h: withEnv('FEASIBILITY_FLOORS_MANNER', undefined, () => floorsIn(bb as FeasibilityBundle, 'canary')) }));
      const crossed = ownFloors.map(({ at: nm, h }) => ({ at: nm, read: lettersCrossed(h, 'arial') }));
      const hatches = (h: string) => [...h.matchAll(/<path data-exploded-hatch="1" d="([^"]*)"/g)].map((m) => [...m[1].matchAll(/M([-\d.]+),([-\d.]+)L/g)].map((g) => Math.round((Number(g[1]) + Number(g[2])) * 50)));
      // (and a figure that lies on a hatched wall. Under the reader's light the wall that is hatched is the one to the
      // reader's left, the rear site's wall to its street; the wall to the right, along which the storeys' rules were
      // checked above, is in the light and plain. So of a separation that runs along the street wall, a metre off
      // it: its figure lies on that wall, and the hatch's lines there are broken about its letters. A line is the
      // hatch's by its own path, not by its ink: a storey's rule and a two-bedroom's boards are drawn in the same gold)
      const streetWall = psR.y.tiers[0].plate[0], sx = Math.min(...streetWall.map((q) => q.x)), sy = Math.min(...streetWall.map((q) => q.y));
      const along = { ...east, distanceM: Math.hypot(12, 0.6), status: 'short' as const, a: { x: sx + 1, y: sy - 1 }, b: { x: sx + 13, y: sy - 1.6 } };
      const onWall = withTemplate('canary', () => withEnv('FEASIBILITY_FLOORS_MANNER', undefined, () => explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'hw', [along]).svg));
      const hatchLines = [...onWall.matchAll(/<path data-exploded-hatch="1" d="([^"]*)"/g)].flatMap((m) => [...m[1].matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((g) => g.slice(1, 5).map(Number)));
      const hatchedQuads = [...onWall.matchAll(/<path d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)Z" fill="#[0-9a-f]{6}"\/><path data-exploded-hatch="1"/g)].map((m) => [[1, 2], [3, 4], [5, 6], [7, 8]].map(([a, b]) => [Number(m[a]), Number(m[b])]));
      const within = (v: number[], q: number[][]) => { const sides = q.map((a, k) => { const b = q[(k + 1) % 4]; return (b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]); }); return sides.every((c) => c > 0) || sides.every((c) => c < 0); };
      const brokenLines = hatches(onWall).reduce((n, cs) => n + cs.length - new Set(cs).size, 0), read = sepLetters(onWall, 'arial').map((fg) => ({ label: fg.label, on: hatchedQuads.some((q) => within([0, 1].map((k) => fg.quad.reduce((t, v) => t + v[k], 0) / 4), q)), by: hatchLines.filter((g) => runsThrough([g[0], g[1]], [g[2], g[3]], fg.quad)).length }));
      check('canary floors, its own deck: no line of a wall\'s hatch runs through a separation\'s figure or what is asked under it; where a figure lies on a hatched wall, the lines are broken short of it', ownFloors.every(({ h }) => hatches(h).length >= 2) && crossed.every((r) => r.read.length >= 2 && r.read.every((fg) => !fg.by.length))
        && read.length >= 2 && hatchLines.length >= 40 && read.every((fg) => fg.on && fg.by === 0) && brokenLines >= 4,
        `${crossed.map((r) => `${r.at}: ${r.read.map((fg) => `${fg.label}${fg.by.length ? ` crossed by ${[...new Set(fg.by)].join(' ')}` : ''}`).join(', ')}`).join('; ')}; on a wall: ${read.map((fg) => `${fg.label}${fg.on ? '' : ' not on a hatched wall'}${fg.by ? ` crossed by ${fg.by} of the hatch's lines` : ''}`).join(', ')}, ${brokenLines} of ${hatchLines.length} lines broken`);
    }
    // (Kingfisher's coloured town breaks its own lines round a figure, in a box a little wider than its letters
    // (linesClearOf); a line that runs through them is broken there, as a storey's rule is. One that runs by them is
    // broken beside them, a gap in the line where nothing is written: Maroubra's 5.9 m, moved clear of the lines by a
    // hair, lay 0.4 mm under the kerb of Maroubra Road, and 8 mm of the kerb was broken over it; a Lidcombe 11.4 m had
    // 5.5 mm of a roof's back edge broken so. Read off the page: each end of a line of the town that stops on the edge of
    // that box, rebuilt from the figure's own place and size, the line run on from it across the box, clear of every
    // letter of the figure and what is asked under it)
    // (a dimension's figure as the page sets it, from its group: the box, a figure's clearance wider, that the lines
    // drawn over the town stop short of, and in Kingfisher the town's own; and its letters, and what is asked under it,
    // each from its foot to a figure's top, as wide as the face sets them, and a hair more)
    const figureOn = (body: string) => {
      const adv: Record<string, number> = FACES.dejavu, wOf = (t: string, fs: number, ls: number) => [...t].reduce((w, ch) => w + (/\d/.test(ch) ? adv.digit : adv[ch] ?? adv.m) * fs + ls, -ls);
      const ly = /<text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*? font-size="([\d.]+)"(?: letter-spacing="([\d.]+)")?[^>]*>([^<]*)<\/text>/.exec(body), ask = /<text data-exploded-asked="1"[^>]* y="([-\d.]+)"[^>]*? font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/.exec(body);
      if (!ly) return null;
      const [a, b, c, dd, e, f] = ly[1].split(' ').map(Number), y = Number(ly[2]), fs = Number(ly[3]), fa = Number(ask?.[2] ?? 0), clear = 0.45, label = ly[5];
      const quad = (x0: number, yy0: number, x1: number, yy1: number) => [[x0, yy0], [x1, yy0], [x1, yy1], [x0, yy1]].map(([x, yy]) => [a * x + c * yy + e, b * x + dd * yy + f]);
      // (the box: as wide as its figure or what is asked, half a size a letter, and a little; from the top of its figure to its line, or the foot of what is asked)
      const below = y > 0, gap = below ? y - fs * 0.76 : -y, tw = Math.max(label.length * fs * 0.5 + 0.8, ask ? ask[3].length * fa * 0.5 + 0.6 : 0);
      const [y0, y1] = below ? [0, gap + fs * 0.85] : [-gap - fs * 0.8, ask ? gap + fa * 0.85 : 0];
      const w = wOf(label, fs, Number(ly[4] ?? 0)) / 2, wa = ask ? wOf(ask[3], fa, 0) / 2 : 0, m = 0.15;
      return { label, box: quad(-tw / 2 - clear, y0 - clear, tw / 2 + clear, y1 + clear), own: [quad(-w - m, y - 0.72 * fs - m, w + m, y + m), ...(ask ? [quad(-wa - m, Number(ask[1]) - 0.72 * fa - m, wa + m, Number(ask[1]) + m)] : [])] };
    };
    const brokenBeside = (h: string) => {
      const segs = drawnLines(h).filter((sg) => sg.town), out: string[] = [];
      const distTo = (p: number[], a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
      for (const g of h.matchAll(/<g data-exploded-dim="separation"[^>]*>(.*?)<\/g>/g)) {
        const fg = figureOn(g[1]);
        if (!fg) continue;
        const { label, box, own } = fg;
        for (const sg of segs) for (const [end, from] of [[sg.b, sg.a], [sg.a, sg.b]]) {
          if (!box.some((u, i) => distTo(end, u, box[(i + 1) % 4]) < 0.012)) continue;
          const L = Math.hypot(end[0] - from[0], end[1] - from[1]), far = [end[0] + ((end[0] - from[0]) / L) * 40, end[1] + ((end[1] - from[1]) / L) * 40];
          if (L < 1e-6 || !runsThrough(end, far, box) || own.some((q) => runsThrough(end, far, q))) continue;
          out.push(`${label}: ${sg.ink} at ${end.map((v) => v.toFixed(1)).join(',')}`);
        }
      }
      return out;
    };
    // (the rear site, a lot east of it, its line along under the 16.0 m to the block east of the site, so the figure is
    // moved off it, and a low outbuilding between the site and that block, its roof's edge by where it is moved to)
    const shed = { ...rear, parcels: [{ rings: [lot(25, 8, 35, 12.6)] }], context: [...rear.context, neighbour(lot(8, 4, 36.5, 21.6), 6.2)] } as unknown as FeasibilityBundle;
    // (the rear site in the booklet's one camera, and each page fitted to what it shows, FEASIBILITY_CAMERA=page; the
    // outbuilding's so fitted alone: it is set for the scale its page takes of itself, 1:450, where the 6.5 m to it has
    // its figure on its line between its ticks. In the booklet's camera the bonus option's stack takes the booklet to
    // 1:600: the figure is longer than its line there and is set past its end, over the outbuilding's roof, where the
    // roof's edge and the 16.0 m's witness line run. A short separation's figure at a booklet's smaller scale is the
    // camera's cost, said with it.)
    const slidesIn = (bb: FeasibilityBundle, theme: string, camera?: 'page') => withEnv('FEASIBILITY_CAMERA', camera, () => withEnv('FEASIBILITY_FLOORS_MANNER', undefined, () => renderFeasibilityDeck(bb, meta2, { theme }).slides));
    const decks = (['kingfisher', 'flamingo'] as const).flatMap((theme) => ([['rear', rear, undefined], ['rear, each page fitted to what it shows', rear, 'page'], ['rear with a lot and an outbuilding, each page fitted to what it shows', shed, 'page']] as const)
      .map(([nm, bb, camera]) => ({ theme, at: nm as string, slides: slidesIn(bb as FeasibilityBundle, theme, camera) })));
    const kfBroken = decks.filter((dk) => dk.theme === 'kingfisher').map(({ at: nm, slides }) => ({ at: nm, h: slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml }))
      .map(({ at: nm, h }) => ({ at: nm, seps: (h.match(/data-exploded-dim="separation"/g) ?? []).length, broken: brokenBeside(h) }));
    check('kingfisher floors: no line of the coloured town is broken beside a separation\'s figure, where it runs through none of its letters', kfBroken.every((r) => r.seps >= 3 && !r.broken.length),
      kfBroken.map((r) => `${r.at}: ${r.seps} separations${r.broken.length ? `, broken beside ${r.broken.join('; ')}` : ''}`).join(' | '));
    // (a separation moved up its line clear of the lines of the town and the tiers: its line, its ticks and its witness
    // lines, and every other dimension's, are not broken short of a figure, nor stop at the edge of its box. Maroubra's
    // 15.3 m, moved up to the tier's cut, had its lower tick cut short by the m of the 6.1 m setback, and its witness
    // line all but cut away there; an 11.4 m at Lidcombe, set past the end of its line, cut its own witness line so.
    // Read off every floors page: each end of a piece of one of those lines that, run on 0.3 mm, enters the box of a
    // figure, its own only for a witness line)
    const marksBroken = (h: string) => {
      const dims = [...h.matchAll(/<g data-exploded-dim="(separation|setback)"[^>]*>(.*?)<\/g>/g)].map((g) => ({ body: g[2], fg: figureOn(g[2]) })), out: string[] = [];
      for (const [di, { body, fg }] of dims.entries()) for (const pa of body.matchAll(/<path([^>]*?) d="([^"]*)"([^>]*?)\/>/g)) {
        const witness = / data-exploded-witness="1"/.test(pa[1] + pa[3]), what = witness ? 'witness line' : / stroke-linecap="round"/.test(pa[3]) ? 'tick' : 'line';
        for (const piece of pa[2].split(/(?=M)/)) {
          const pts = [...piece.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((q) => [Number(q[1]), Number(q[2])]);
          for (let i = 1; i < pts.length; i++) for (const [end, from] of [[pts[i], pts[i - 1]], [pts[i - 1], pts[i]]]) {
            const L = Math.hypot(end[0] - from[0], end[1] - from[1]);
            if (L < 1e-6) continue;
            const on = [end[0] + ((end[0] - from[0]) / L) * 0.3, end[1] + ((end[1] - from[1]) / L) * 0.3];
            for (const [dj, o] of dims.entries()) if (o.fg && (dj !== di || witness) && runsThrough(end, on, o.fg.box)) out.push(`${fg?.label ?? '?'}'s ${what} by ${o.fg.label} at ${end.map((v) => v.toFixed(1)).join(',')}`);
          }
        }
      }
      return out;
    };
    // (and the separation beyond the eastern house's, drawn level with that house's roof, where a setback's figure stood by its line there: the setback is set again, clear of it)
    const beyondPage = explodedFloors(rear, stR, psR.y, { w: 210, h: 297 }, 'thr', [...real, beyond(5)]).svg;
    const marks = [...decks.map(({ theme, at: nm, slides }) => { const pages = slides.filter((sl) => /_floors$/.test(sl.id)); return { at: `${theme} ${nm}`, pages: pages.length, seps: pages.reduce((t, sl) => t + (sl.figureHtml.match(/data-exploded-dim="separation"/g) ?? []).length, 0), broken: pages.flatMap((sl) => marksBroken(sl.figureHtml).map((b) => `${sl.id}: ${b}`)) }; }),
      { at: 'rear, a separation beyond the eastern house', pages: 1, seps: (beyondPage.match(/data-exploded-dim="separation"/g) ?? []).length, broken: marksBroken(beyondPage) }];
    check('floors: no dimension\'s line, tick or witness line is broken short of a figure, its own witness line nor another\'s', marks.every((r) => r.pages >= (r.pages === 1 ? 1 : 4) && r.seps >= (r.pages === 1 ? 3 : 12) && !r.broken.length),
      marks.map((r) => `${r.at}: ${r.pages} pages, ${r.seps} separations${r.broken.length ? `, ${r.broken.join('; ')}` : ''}`).join(' | '));
  }
  {
    const spread = d.slides[at];
    check('floors: the spread keeps its massing, no floor drawn, and points to its floors and the shadow page', !/data-exploded/.test(spread.figureHtml) && !/data-floor-sketch/.test(spread.figureHtml)
      && /Typical floors and building separation are on page \d+\. The shadows of all options are on page \d+\./.test(spread.sources ?? ''), (spread.sources ?? '').slice(-160));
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
    const dl = withEnv('UNIT_LIBRARY', FIXTURE, () => renderFeasibilityDeck(site, meta2, { theme: 'canary' }));
    const lf = dl.slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
    const lv = [...lf.figureHtml.matchAll(/<g data-exploded-floor="(\d+)" data-floor-library="1" clip-path=[\s\S]*?<\/g>/g)];
    // (Z. 2026-12, of floors whose apartments stood at the middle of a plate left open: "missing unit", "missing",
    // "its not aligned". A floor planned from the library holds what fills its plate, each row from end to end; where
    // that is not the study's count, its row of the table gives both.)
    const namedL = floorTable(lf.figureHtml).map((row) => /^(\d+)(?: \(study ≈ (\d+)\))?$/.exec(row[4])).filter((m): m is RegExpExecArray => !!m).map((m) => ({ n: Number(m[1]), study: Number(m[2] ?? m[1]) }));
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
    check('library floors: an apartment\'s ground is the tint of its bedrooms, what stays on its floor in line over it', new RegExp(`data-exploded-unit="two" data-unit-type="${tk('T1.2A')}"[^>]*? fill="#[0-9a-f]{6}"/>`).test(lf.figureHtml) && !new RegExp(`data-exploded-unit="two"[^>]*? fill="${CANARY_KINDS.two}"`).test(lf.figureHtml)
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
      check('axonometric floors: the key and the sources say the storey is cut, and that its heights are indicative', (lf.legend ?? []).some((e) => new RegExp(`Typical apartment, cut ${UNIT_CUT_M} m above the floor`).test(e.label)) && (lf.legend ?? []).some((e) => /cut open with its typical floor inside/.test(e.label))
        && new RegExp(`Each tier is cut ${UNIT_CUT_M} m above a typical floor\\. Heights are indicative\\.`).test(lf.sources ?? ''));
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
      && (lf.legend ?? []).some((e) => /data-library-key/.test(e.swatch) && /^Typical apartment, cut [\d.]+ m above the floor\. Cut walls /.test(e.label)) && (lf.legend ?? []).some((e) => /cut open with its typical floor inside/.test(e.label))
      && /apartments per floor: [^.]*bed\.(?: [^.]*separation[^.]*\.){0,2}$/.test(lf.narrative ?? '') && /^Each plate is planned with typical apartments, as close to/.test(lf.sources ?? '') && !/\boffice\b|librar|adaptable|\btypes?\b/i.test(saysL) && /Not a design\./.test(lf.sources ?? '')
      && (lf.sources ?? '').length < 420, `${lf.narrative} | ${(lf.sources ?? '').length} letters | ${floorTable(lf.figureHtml).map((row) => row[5].replace(/<[^>]*>/g, ' ').trim()).join(' / ')}`);
    // Z. 2026-12: "for canary, I want the inside furniture to have colour too. the colour of the type of the flat ...
    // colourfull inside as we had it everywhere else". What stands in an apartment is in its kind's colour, a side
    // turned from the light a shade deeper; its walls stay white. The key and the table show a kind so: its floor's
    // tint, a block of its colour on it. The other styles keep what stands white.
    {
      const stoodIn = (h: string, uid: string) => [...h.matchAll(new RegExp(`<g id="unit-[\\w-]+" data-unit-solid="${tk(uid)}">([\\s\\S]*?)</g></g>`, 'g'))].map((m) => m[1]).join('');
      const fillsOf = (h: string) => new Set([...h.matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
      const lfF = withEnv('UNIT_LIBRARY', FIXTURE, () => renderFeasibilityDeck(site, meta2, { theme: 'flamingo' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      const two = fillsOf(stoodIn(lf.figureHtml, 'T1.2A')), one = fillsOf(stoodIn(lf.figureHtml, 'T1.1A')), plain = fillsOf(stoodIn(lfF.figureHtml, 'T1.2A'));
      check('canary floors: what stands in an apartment is in the colour of its kind, a shaded side a shade deeper, its walls white; the other styles keep it white', two.has(CANARY_KINDS.two) && two.has(shadeHex(CANARY_KINDS.two, 0.8)) && two.has('#ffffff') && !two.has('#dcdcdc')
        && one.has(CANARY_KINDS.one) && one.has(shadeHex(CANARY_KINDS.one, 0.8)) && !one.has(CANARY_KINDS.two) && plain.size >= 2 && [...plain].every((c) => /^#(?:ffffff|e4e4e4|dcdcdc|111111)$/.test(c)), `two ${[...two].join(' ')} | one ${[...one].join(' ')} | flamingo ${[...plain].join(' ')}`);
      const keyOf = (sl: typeof lf) => (sl.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch));
      check('canary floors: the key and the table show a kind as it is drawn, a block of its colour on its floor\'s tint, and the key says so; the other styles show the tint alone', keyOf(lf).length >= 2 && keyOf(lf).every((e) => /<rect data-bed-key="(\w+)"[^>]*\/><rect data-bed-stood="\1"[^>]* fill="#[0-9a-f]{6}"/.test(e.swatch))
        && new RegExp(`<rect data-bed-key="two"[^>]*/><rect data-bed-stood="two"[^>]* fill="${CANARY_KINDS.two}"`).test(keyOf(lf).map((e) => e.swatch).join('')) && floorTable(lf.figureHtml).every((row) => /data-bed-stood=/.test(row[5]))
        && (lf.legend ?? []).some((e) => /data-library-key/.test(e.swatch) && /Furniture and joinery in the apartment colour/.test(e.label)) && keyOf(lfF).length >= 2 && !/data-bed-stood/.test(keyOf(lfF).map((e) => e.swatch).join('') + lfF.figureHtml)
        && !(lfF.legend ?? []).some((e) => /in the apartment colour/.test(e.label)), keyOf(lf).map((e) => (e.swatch.match(/data-bed-\w+="\w+"/g) ?? []).join(' ')).join(' | '));
    }
    // Z. 2026-12, of Canary's own floors, the print in black, every seat red, a two-bedroom's floor full yellow: "also,
    // for exploded plans. maybe change the colours of the furniture inside so you can clearly see, what unit type is it
    // inside". In Canary's own manner an apartment's beds, tables and seats are in its kind's colour, full, a side to
    // the light a little deeper and a side turned from it deeper again; its floor is a pale cut of that colour, so they
    // carry on it; its lines and cut tops black. No seat is red but a three-bedroom's, and nothing in an apartment is in
    // another kind's colour. The key and the table show a kind as it is drawn, its pale floor and a block of its colour
    // on it, and the key says which things take it.
    // (Its kitchens, robes and bathrooms were white then, a bench's shaded side black, its walls white and grey. Z.
    // 2026-12, of that: "furniture looks ok. but the interior walls inside the appartments could have colour too. and
    // the kitchen is too black. make it colour too". Everything else in an apartment is a tone of its kind now, its
    // walls' faces pale, its kitchens and robes a middle tone; what stands in a bathroom stays white, its shaded side
    // a pale tone. The one black fill in an apartment is its walls' cut top, and none is grey. So `stood` asks for
    // the walls' two tones where it asked for white, `rest` for the kind's tones where it allowed any grey, and
    // `says` reads the key's new sentence.)
    // (Then Z. 2026-12, of that furniture, each apartment's in its own colour: "also make the furniture different
    // numbers - it does not has to match the unit colour"; and, other colours tried for it, with a picture of these
    // floors as they were first drawn: "ok, last time. the original furniture colours". So what stands in an
    // apartment is white again, whatever the apartment, and a seat the red; a white thing's shaded side is a pale
    // tone of the kind, as a bath's was, and not the grey or the black of the first drawing. `stood` asks every
    // apartment for its walls' two tones and the white with its shaded side (this library's apartments hold tables
    // and blocks and no seat: a seat's red is asked of a furnished unit and of the manner, further on); `own` that
    // no kind's strong colour is in any, its own no more than another's, a seat's red and its deep red side aside;
    // `rest` that nothing else is; `key` and `table` that a kind's swatch is its floor alone, no block of furniture
    // on it; and `says` reads the key's new sentence.)
    {
      const ownOf = (theme: string) => withEnv('FEASIBILITY_FLOORS_MANNER', undefined, () => withEnv('UNIT_LIBRARY', FIXTURE, () => renderFeasibilityDeck(site, meta2, { theme }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      const co = ownOf('canary'), h = co.figureHtml;
      // (a kind's colour is CANARY_KINDS', whatever that is, and its floor 22% of it on white)
      const KIND: Record<string, string> = CANARY_KINDS, FLOOR: Record<string, string> = Object.fromEntries(Object.entries(KIND).map(([u, c]) => [u, tint(c, 0.22)]));
      const WEAVE: Record<string, string> = { one: 'dots', two: 'planks', three: 'planks' };
      const kindOf = new Map([...h.matchAll(/data-exploded-unit="(\w+)" data-unit-type="(t\d+)"/g)].map((x) => [x[2], x[1]] as const));
      const inks: Record<string, { fills: Set<string>; strokes: Set<string> }> = {};
      for (const x of h.matchAll(/<g id="unit-[\w-]+" data-unit-solid="(t\d+)">([\s\S]*?)<\/g><\/g>/g)) {
        const k = kindOf.get(x[1]) ?? 'none', at = (inks[k] ??= { fills: new Set(), strokes: new Set() });
        for (const f of x[2].matchAll(/ fill="(#[0-9a-f]{6})"/g)) at.fills.add(f[1]);
        for (const f of x[2].matchAll(/ stroke="(#[0-9a-f]{6})"/g)) at.strokes.add(f[1]);
      }
      const drawn = Object.keys(inks).sort(), floorsOfKind = (u: string) => [...h.matchAll(new RegExp(`<path data-exploded-unit="${u}"[^>]*? fill="([^"]+)"[^>]*/><path data-ground-texture="(\\w+)"[^>]* stroke="([^"]+)"`, 'g'))];
      const keys = (co.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch)), chip = (x: string, tag: string, u: string) => new RegExp(`<rect data-bed-${tag}="${u}"[^>]*? fill="${FLOOR[u]}"[^>]*/><path data-ground-texture="${WEAVE[u]}"[^>]*/>(?!<rect data-bed-stood)`).test(x);
      const said = (co.legend ?? []).find((e) => /data-library-key/.test(e.swatch))?.label ?? '';
      // (all an apartment of a colour is drawn in, of its own: its walls' faces to the light and turned from it, the
      // white of what stands in it and its shaded side; and, the same in every apartment, a seat's red and the deep
      // red of its side; and every apartment's solids end in the one black fill they have, their walls' cut top)
      const ROOM = (c: string) => [tint(c, 0.14), tint(c, 0.42), '#ffffff', tint(c, 0.3)], SEAT = ['#ff483b', '#c8231a'];
      const solidsOf = [...h.matchAll(/<g id="unit-[\w-]+" data-unit-solid="t\d+">([\s\S]*?)<\/g><\/g>/g)].map((x) => x[1]);
      const parts: Record<string, boolean> = {
        kinds: drawn.length >= 2 && drawn.every((u) => !!KIND[u]) && drawn.includes('one') && drawn.includes('two'),
        stood: drawn.every((u) => ROOM(KIND[u]).every((c) => inks[u].fills.has(c))),
        own: drawn.every((u) => Object.keys(KIND).every((o) => [KIND[o], shadeHex(KIND[o], 0.9), shadeHex(KIND[o], 0.72)].every((c) => SEAT.includes(c) || !inks[u].fills.has(c)))),
        rest: drawn.every((u) => [...inks[u].fills].every((c) => c === '#111111' || ROOM(KIND[u]).includes(c) || SEAT.includes(c)) && [...inks[u].strokes].every((c) => c === '#111111')),
        black: solidsOf.length >= 2 && solidsOf.every((g) => (g.match(/ fill="#111111"/g) ?? []).length === 1 && /<path d="[^"]*" fill="#111111" fill-rule="evenodd"\/>$/.test(g)),
        floors: drawn.every((u) => floorsOfKind(u).length >= 1 && floorsOfKind(u).every((x) => x[1] === FLOOR[u] && x[2] === WEAVE[u])) && !new RegExp(`data-exploded-unit="\\w+"[^>]*? fill="(?:${Object.values(KIND).join('|')})"`).test(h),
        key: keys.length === drawn.length && drawn.every((u) => keys.some((e) => chip(e.swatch, 'key', u))) && !keys.some((e) => /data-bed-stood/.test(e.swatch)),
        table: floorTable(h).length >= 1 && floorTable(h).every((row) => [...row[5].matchAll(/data-bed-row="(\w+)"/g)].every((x) => chip(row[5], 'row', x[1])) && /data-bed-row=/.test(row[5]) && !/data-bed-stood/.test(row[5])),
        says: /Cut walls black\. Furniture and joinery white, seats red, in every apartment\. Kitchens and bathroom fittings white\. Inside walls in paler tones of the apartment colour/.test(said) && !/seats in the apartment colour|timber|brown/.test(said),
      };
      check('canary floors, its own manner: what stands in an apartment is white, whatever the apartment, its side turned from the light a pale tone of the kind, and a seat alone the red; nothing in it in a kind\'s strong colour but a seat, the rest tones of its own kind, its one black fill its walls\' cut top; its floor a pale cut of the colour in its own weave; the key and the table show a kind by its floor alone, and the key says furniture and joinery are white and seats red in every apartment',
        Object.values(parts).every(Boolean), `${Object.keys(parts).filter((k) => !parts[k]).join(' ')} | ${drawn.map((u) => `${u} ${[...inks[u].fills].join(' ')} / ${[...inks[u].strokes].join(' ')} on ${[...new Set(floorsOfKind(u).map((x) => `${x[1]} ${x[2]}`))].join(',')}`).join(' | ')} | ${said}`);
      // (the other styles' own floors have none of this; and Canary's floors named plain keep what stands in the
      // apartment's colour, between white walls, the pins above)
      const others = ['flamingo', 'kingfisher', 'heron'].map((t) => ownOf(t));
      check('canary floors, its own manner: no other style\'s floors page says its seats are red in every apartment, nor draws anything in an apartment in Canary\'s red', others.every((sl) => !(sl.legend ?? []).some((e) => /seats red, in every apartment|Kitchens and bathroom fittings white/.test(e.label))
        && ![...sl.figureHtml.matchAll(/<g id="unit-[\w-]+" data-unit-solid="t\d+">([\s\S]*?)<\/g><\/g>/g)].some((x) => SEAT.some((c) => x[1].includes(`fill="${c}"`)))));
    }
    // Z. 2026-12, of the kinds' colours, a one-bedroom then Canary's blue, a two-bedroom its yellow and a studio its
    // green, beside the scheme's yellow walls: "find different colours for unit so you dont use yellow for unit but
    // something else"; "use orange - dont use blue at all for units"; and "the canary is hard. dont use green to - just
    // warm colours, yellow, orange, red please". So a kind's colour is a red, an orange or a yellow, and every tone of
    // it with it: nothing an apartment is drawn in, its floor, its floor's texture, what stands in it and the faces of
    // its walls, nor its swatch in the key or its chip in the table, is a green, a blue or a violet. That is asked of
    // the manner's inks for the five kinds, and of a floors page of a made-up mix of all five, drawn every way Canary
    // draws one: looked into in its own manner, as slots where no plans are drawn, flat, and looked into in no manner.
    // And the kinds are told apart: the two-bedroom, the kind most floors hold, is not a yellow and stands off the
    // scheme's two yellows; any two kinds' furniture and any two kinds' floors are as far apart as measured when the
    // colours were chosen (OKLab: 0.10 and 0.025 at the least); and the drawing's figures read on every floor.
    // (What stands in an apartment is since not in its kind's colour: Z. 2026-12, "also make the furniture different
    // numbers - it does not has to match the unit colour", and, other colours tried for it, "ok, last time. the
    // original furniture colours". It is white, and a seat Canary's red on a deep red side: a three-bedroom's and a
    // four-bedroom's own colours, warm ones, so the rule of the first check holds of them as it is written. The
    // second check's "furniture" was the kinds' colours, and says so now; and a third asks of the furniture what Z.
    // asked: white and a red seat, the same in every kind of apartment, the red read on every kind's floor.)
    {
      const KS = ['studio', 'one', 'two', 'three', 'four'] as const, CM = floorMannerNamed('canary')!;
      const rgbOf = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      // (a red, an orange or a yellow, or a white, a grey or a black, which have no hue: its red is at least its green and its green at least its blue)
      const warm = (c: string) => { if (c === 'none') return true; const [r, g, b] = rgbOf(c); return r >= g && g >= b; };
      const hued = (c: string) => { if (c === 'none') return false; const [r, g, b] = rgbOf(c); return Math.max(r, g, b) - Math.min(r, g, b) > 8; };
      const THINGS = ['bed', 'table', 'side', 'chair', 'stool', 'sofa', 'armchair', 'joinery', 'robe', 'console', 'basin', 'bath', 'toilet'];
      const mannerInks = (u: (typeof KS)[number]) => { const g = CM.ground(u), sl = CM.ground(u, true), st = CM.stand(u)!;
        return [g.fill, g.texture?.ink, sl.fill, sl.texture?.ink, st.wall, st.shade, st.block, st.blockShade, st.cut, st.line, st.mark, ...THINGS.flatMap((k) => { const bk = st.blockOf?.(k); return bk ? [bk.top, bk.lit, bk.shade] : []; })].filter((c): c is string => !!c); };
      const ofManner = KS.map((u) => ({ u, inks: mannerInks(u) }));
      // (a floors page of a made-up mix of all five kinds; everything its apartments, their key and their chips are drawn in)
      const mixSite = { ...site, assumptions: { mix: { studio: 0.2, one: 0.2, two: 0.3, three: 0.2, four: 0.1 } } } as unknown as FeasibilityBundle;
      const pageOf = (lib: string, manner: string | undefined, flat?: string) => withEnv('FEASIBILITY_PLAN_FLOORS', flat, () => withEnv('FEASIBILITY_FLOORS_MANNER', manner, () => withEnv('UNIT_LIBRARY', lib, () => renderFeasibilityDeck(mixSite, meta2, { theme: 'canary' })))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      const hexes = (h: string) => [...h.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6}|none)"/g)].map((m) => m[1]);
      const drawnIn = (sl: ReturnType<typeof pageOf>) => { const h = sl.figureHtml;
        const floors = [...h.matchAll(/<path data-exploded-unit="(\w+)"[^>]*\/>(?:<path data-ground-texture="\w+"[^>]*\/>)?/g)], flat = [...h.matchAll(/<rect data-unit="(\w+)"[^>]*\/>/g)];
        const solids = [...h.matchAll(/<g id="unit-[\w-]+" data-unit-solid="t\d+">([\s\S]*?)<\/g><\/g>/g)].map((m) => m[1]);
        const counts = [...h.matchAll(/<div data-bed-count="\w+"[^>]*><svg[^>]*>([\s\S]*?)<\/svg>/g)].map((m) => m[1]);
        const key = (sl.legend ?? []).filter((e) => /data-bed-key=/.test(e.swatch)).map((e) => e.swatch), chips = floorTable(h).map((row) => row[5] ?? '').filter((c) => /data-bed-row=/.test(c));
        return { kinds: new Set([...floors, ...flat].map((m) => m[1])), solids: solids.length, keyed: key.length + counts.length, chips: chips.length, inks: [...new Set([...floors.map((m) => m[0]), ...flat.map((m) => m[0]), ...solids, ...counts, ...key, ...chips].flatMap(hexes))] }; };
      const pages = { 'looked into': drawnIn(pageOf(FIXTURE, undefined)), 'as slots': drawnIn(pageOf('0', undefined)), flat: drawnIn(pageOf('0', undefined, 'flat')), 'in no manner': drawnIn(pageOf(FIXTURE, 'plain')) };
      const cool = [...ofManner.map(({ u, inks }) => [`the manner's ${u}`, inks.filter((c) => !warm(c))] as const), ...Object.entries(pages).map(([name, pg]) => [name, pg.inks.filter((c) => !warm(c))] as const)].filter(([, cs]) => cs.length);
      check('canary kinds: no apartment colour is a green, a blue or a violet: each kind\'s colour, its floor, its floor\'s texture, its slot, what stands in it and its walls\' faces, as the manner gives them for the five kinds, and everything an apartment, its swatch in the key and its chip in the table are drawn in on a floors page of a made-up mix of all five, looked into, as slots, flat and in no manner, is a red, an orange or a yellow, or has no hue',
        cool.length === 0 && ofManner.every(({ u, inks }) => inks.filter(hued).length >= 12 && inks.includes(CANARY_KINDS[u]))
        && pages['looked into'].kinds.size >= 3 && pages['looked into'].solids >= 3 && pages['looked into'].keyed >= 3 && pages['looked into'].chips >= 1 && pages['in no manner'].solids >= 3
        && pages['as slots'].kinds.size === 5 && pages.flat.kinds.size === 5 && pages.flat.keyed >= 5 && KS.every((u) => pages['as slots'].inks.includes(CANARY_KINDS[u]) && pages.flat.inks.includes(CANARY_KINDS[u]))
        && Object.values(pages).every((pg) => pg.inks.filter(hued).length >= 5),
        `${cool.map(([name, cs]) => `${name}: ${cs.join(' ')}`).join(' | ') || 'none cool'} | ${Object.entries(pages).map(([name, pg]) => `${name}: ${[...pg.kinds].join(' ')}, ${pg.solids} furnished, ${pg.keyed} keyed, ${pg.chips} rows, ${pg.inks.filter(hued).length} colours`).join(' | ')}`);
      // (how far apart two colours are: their distance in OKLab, 0 the same and 1 black from white)
      const lab = (c: string) => { const [r, g, b] = rgbOf(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s2 = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s2, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s2, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s2]; };
      const apart = (a: string, b: string) => { const A = lab(a), B = lab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
      const lumOf = (c: string) => { const [r, g, b] = rgbOf(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const readsOn = (a: string, b: string) => (Math.max(lumOf(a), lumOf(b)) + 0.05) / (Math.min(lumOf(a), lumOf(b)) + 0.05);
      const pairs = KS.flatMap((u, i) => KS.slice(i + 1).map((v) => [u, v] as const)), least = (of: (u: (typeof KS)[number]) => string) => pairs.map(([u, v]) => ({ d: apart(of(u), of(v)), pair: `${u} and ${v}` })).sort((a, b) => a.d - b.d)[0];
      const colours = least((u) => CANARY_KINDS[u]), floors = least((u) => CM.ground(u).fill);
      // (the scheme's walls on Canary's massing and its floors pages: one in the light, one turned from it)
      const schemeWalls = [1, -1].map((t) => ruledWall(CANARY_LEMON_WALLS, zoneFill('SP2'), t).fill);
      const twoOff = Math.min(...schemeWalls.map((w) => apart(CANARY_KINDS.two, w))), twoFloorOff = Math.min(...schemeWalls.map((w) => apart(CM.ground('two').fill, w)));
      const figures = Math.min(...KS.map((u) => readsOn(CM.ink, CM.ground(u).fill)));
      check('canary kinds: told apart: five colours, any two kinds\' colours 0.10 or more apart in OKLab and any two kinds\' floors 0.025 or more; a two-bedroom, the kind most floors hold, is not a yellow, its colour 0.2 or more and its floor 0.1 or more from either of the scheme\'s walls; and the figures\' ink reads on every kind\'s floor at 4.5 to 1 or better',
        new Set(Object.values(CANARY_KINDS)).size === 5 && colours.d >= 0.1 && floors.d >= 0.025 && schemeWalls.length === 2 && schemeWalls[0] !== schemeWalls[1] && twoOff >= 0.2 && twoFloorOff >= 0.1 && rgbOf(CANARY_KINDS.two)[1] < 0.6 * rgbOf(CANARY_KINDS.two)[0] && figures >= 4.5,
        `colours ${colours.d.toFixed(3)} at the least (${colours.pair}), floors ${floors.d.toFixed(3)} (${floors.pair}); a two-bedroom ${CANARY_KINDS.two}, ${twoOff.toFixed(3)} from the walls ${schemeWalls.join(' ')}, its floor ${twoFloorOff.toFixed(3)}; figures ${figures.toFixed(1)} to 1 at worst`);
      // Z. 2026-12: "also make the furniture different numbers - it does not has to match the unit colour"; then,
      // other colours tried for it, with a picture of these floors as they were first drawn, their key reading
      // "Furniture and joinery white, seats red": "ok, last time. the original furniture colours". What stands in an
      // apartment is white, the same in a studio as in a four-bedroom: a bed, a table, a bedside table, a
      // television's bench, a low block, a kitchen's bench, a robe and what stands in a bathroom, each on a side
      // turned from the light a pale tone of the kind's colour, so no grey and no black ("the kitchen is too black.
      // make it colour too" stands). A seat (a sofa, an armchair, a chair, a stool) is the red the print first drew
      // it in, its top and its side to the light, on a deep red side. And the red reads on every kind's floor, a
      // three-bedroom's pale red among them, and against the faces of its walls, as far as measured (OKLab: 0.283
      // from a floor at the least, a four-bedroom's; 0.303 from a three-bedroom's; 0.180 from a wall's face at the
      // least; its deep red side 0.382 from a floor).
      {
        const stoodAs = (u: (typeof KS)[number], k: string) => { const bk = CM.stand(u)!.blockOf!(k)!; return `${bk.top} ${bk.lit} ${bk.shade}`; };
        const SEATED = ['sofa', 'armchair', 'chair', 'stool'], WHITE = ['bed', 'table', 'side', 'console', 'block', 'joinery', 'robe', 'basin', 'bath', 'toilet'];
        const red = CM.stand('two')!.blockOf!('sofa')!.top, deep = CM.stand('two')!.blockOf!('sofa')!.shade;
        const same = KS.every((u) => SEATED.every((k) => stoodAs(u, k) === `${red} ${red} ${deep}`) && WHITE.every((k) => stoodAs(u, k) === `#ffffff #ffffff ${tint(CANARY_KINDS[u], 0.3)}`)
          && CM.stand(u)!.block === '#ffffff' && CM.stand(u)!.blockShade === tint(CANARY_KINDS[u], 0.3));
        const faces = (u: (typeof KS)[number]) => [CM.stand(u)!.wall, CM.stand(u)!.shade];
        const gap = { floor: Math.min(...KS.map((u) => apart(red, CM.ground(u).fill))), three: apart(red, CM.ground('three').fill), wall: Math.min(...KS.flatMap((u) => faces(u).map((w) => apart(red, w)))),
          side: Math.min(...KS.map((u) => apart(deep, CM.ground(u).fill))) };
        check('canary furniture: the same in every kind of apartment: what stands is white, a bed, a table, a television\'s bench, a kitchen\'s bench, a robe and a bathroom\'s fittings, shaded in a pale tone of the kind and no grey; a sofa, an armchair, a chair and a stool the red the print first drew them in, on a deep red side; the red stands 0.28 or more from every kind\'s floor in OKLab, 0.3 or more from a three-bedroom\'s pale red, and 0.18 or more from the faces of its walls',
          same && red === '#ff483b' && deep === '#c8231a' && gap.floor >= 0.28 && gap.three >= 0.3 && gap.wall >= 0.18 && gap.side >= 0.38,
          `red ${red}, its side ${deep}; ${Object.entries(gap).map(([k, d]) => `${k} ${d.toFixed(3)}`).join(', ')}; ${KS.map((u) => `${u} ${apart(red, CM.ground(u).fill).toFixed(3)}`).join(', ')}${same ? '' : `; not the same in every apartment: ${KS.map((u) => `${u} ${stoodAs(u, 'sofa')} / ${stoodAs(u, 'chair')} / ${stoodAs(u, 'table')} / ${stoodAs(u, 'bed')} / ${stoodAs(u, 'joinery')} / ${CM.stand(u)!.block} ${CM.stand(u)!.blockShade}`).join(' | ')}`}`);
      }
    }
    // Z. 2026-12, of Canary's own floors, their tiers white and grey beside a massing page in yellow, marked on a tier's
    // outer wall under the cut: "this should be yellow too. or just have some colour - ideally the same as on volume
    // sketches". In Canary's own deck a tier's walls are the walls its massing page draws the scheme with: the same
    // colours, a wall turned from the light hatched in the massing's ink, each line kept to its wall, a storey ruled in
    // the massing's ink; the top of a tier that is not looked into is its use's colour, as the massing's roof is, a
    // shop's tier in the shops' colour. What is written on the drawing reads on those walls, and no line of a hatch runs
    // through a figure. The key shows a tier so. With the white model for its massings, or named in another style's
    // deck, the manner keeps its white and grey tiers, and no other style's floors are hatched.
    // Then, of those walls, the scheme's yellow let down toward black where a wall turned from a north-west light, an
    // olive hatched in a darker olive: "that yellow on sides is too dark, too mustard please explore different
    // options"; six ways were drawn, and of the two yellows lit from the right: "so far the best". So on Canary's
    // massing pages and its floors pages a wall of the scheme, and of what stands on the site today, is a pale lemon
    // and plain in the light and a warm yellow, hatched and ruled in gold, turned from it, under a roof of the
    // scheme's yellow; the light falls from the reader's right whichever side the drawing is taken from; a shops'
    // tier keeps its own colour and its own darker cut of it, under that same light; and nothing of the scheme is a
    // yellow let down toward black.
    // Then the town round the scheme on those massing pages, which had kept the north-west light: at Manly its shaded
    // side was the scheme's lit one, at Lidcombe both walls a neighbour shows were hatched beside the scheme's pale
    // one, and at Manly a neighbour on SP2 land had the olive wall and the olive outline the scheme had lost. So a
    // massing page has one light: every neighbour's wall that faces the reader's right is its zone's colour, plain,
    // and the one that faces the reader's left the massings' darker cut of it, hatched, as the scheme's walls turn;
    // and a neighbour in a yellow turns to Canary's own yellow, hatched and outlined in gold, deeper than the scheme's
    // turned wall, with no olive on it.
    {
      const deckOf = (bb: FeasibilityBundle, theme = 'canary', manner?: string) => withEnv('FEASIBILITY_FLOORS_MANNER', manner, () => withEnv('UNIT_LIBRARY', FIXTURE, () => renderFeasibilityDeck(bb, meta2, { theme })));
      const pagesOf = (dk: ReturnType<typeof renderFeasibilityDeck>) => ({ massing: dk.slides.find((sl) => /_within_controls$/.test(sl.id))!, floors: dk.slides.find((sl) => /_within_controls_floors$/.test(sl.id))! });
      const xg = (h: string) => h.slice(Math.max(0, h.indexOf('<g data-exploded="1">')));
      const setOf = (h: string, re: RegExp) => new Set([...h.matchAll(re)].map((m) => m[1]));
      const within = (a: Set<string>, b: Set<string>) => a.size >= 1 && [...a].every((c) => b.has(c)), same = (a: Set<string>, b: Set<string>) => within(a, b) && within(b, a);
      // (the scheme on a massing page: its walls, each face outlined in the scheme's line; its roofs; the ink of a hatch; a storey's line)
      const massOf = (h: string) => ({ walls: setOf(h, /<path d="[^"]*" fill="(#[0-9a-f]{6})" stroke="#1c1c1c"/g), roofs: setOf(h, /<path d="[^"]*" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke="#1c1c1c"/g),
        hatch: setOf(h, /<g data-face-hatch[^>]*><path d="[^"]*" fill="none" stroke="(#[0-9a-f]{6})"/g), storeys: setOf(h, /<line [^>]*stroke="(#[0-9a-f]{6})" stroke-width="0\.08"\/>/g) });
      // (and on a floors page: its tiers' walls, each with its hatch where it has one; every hatch's ink; a storey's rule; the top of a tier that is not looked into)
      const tiersOf = (h: string) => [...h.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].map((m) => m[1]).join('');
      const floorsOf = (h: string) => ({ walls: setOf(tiersOf(h), /<path d="[^"]*" fill="(#[0-9a-f]{6})"\/>/g), hatch: setOf(h, /<path data-exploded-hatch="1" d="[^"]*" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.14"\/>/g),
        hatched: (h.match(/<path data-exploded-hatch="1"/g) ?? []).length, rules: setOf(h, /<path data-exploded-rule="1" d="[^"]*" fill="none" stroke="(#[0-9a-f]{6})"/g), tops: setOf(h, /<path data-exploded-floor="\d+" d="[^"]*" fill="(#[0-9a-f]{6})"/g) });
      const lum = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const reads = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const list = (x: Set<string>) => [...x].join(' ') || 'none';
      const own = pagesOf(deckOf(site)), fh = xg(own.floors.figureHtml), M = massOf(own.massing.figureHtml), F = floorsOf(fh), lemon = zoneFill('SP2');
      check('canary floors, its own deck: a tier\'s walls are the massing page\'s walls of the scheme, in its colours, hatched in its ink where it hatches them, a storey ruled in its ink; none is white or grey',
        same(F.walls, M.walls) && [...F.walls].every((c) => !/^#(\w{2})\1\1$/.test(c)) && F.hatched >= 2 && F.hatch.size === 1 && within(F.hatch, M.hatch) && F.rules.size === 1 && within(F.rules, M.storeys) && M.roofs.has(lemon),
        `walls ${list(F.walls)}, the massing's ${list(M.walls)}; hatch ${list(F.hatch)} on ${F.hatched}, the massing's ${list(M.hatch)}; rules ${list(F.rules)}, the massing's ${list(M.storeys)}; roofs ${list(M.roofs)}`);
      // (the rule: a wall in the light, a wall turned from it, its hatch's ink and a storey's, pinned; and both pages draw the scheme by it)
      const litWall = ruledWall(CANARY_LEMON_WALLS, lemon, 1), turnedWall = ruledWall(CANARY_LEMON_WALLS, lemon, -1), goldInk = turnedWall.hatch?.ink ?? '', gold = new Set([goldInk]), yellows = new Set([litWall.fill, turnedWall.fill]);
      // (a wall as it is drawn, on a massing page and in a tier of a floors page: its corners, its colour, the ink of
      // its hatch where it has one, and whether its outline is dashed, as a building's of no recorded height is, which
      // carries no hatch. It faces the reader's right where its foot rises to the right on the page)
      type DrawnWall = { q: number[][]; fill: string; hatch: string | null; dashed: boolean };
      const QUAD = 'd="M([-\\d.]+),([-\\d.]+)L([-\\d.]+),([-\\d.]+)L([-\\d.]+),([-\\d.]+)L([-\\d.]+),([-\\d.]+)Z"';
      const wallsIn = (h: string, re: RegExp): DrawnWall[] => [...h.matchAll(re)].map((m) => ({ q: [[1, 2], [3, 4], [5, 6], [7, 8]].map(([i, j]) => [Number(m[i]), Number(m[j])]), fill: m.groups!.fill, hatch: m.groups!.hatch ?? null, dashed: /stroke-dasharray/.test(m.groups!.line ?? '') }));
      const massWallsOf = (h: string) => wallsIn(h, new RegExp(`<path ${QUAD} fill="(?<fill>#[0-9a-f]{6})" stroke="#1c1c1c"(?<line>[^>]*)/>(?:<clipPath id="axo-fh[^"]*">[\\s\\S]*?</clipPath><g data-face-hatch[^>]*><path d="[^"]*" fill="none" stroke="(?<hatch>#[0-9a-f]{6})")?`, 'g'));
      const tierWallsOf = (h: string) => wallsIn(tiersOf(h), new RegExp(`<path ${QUAD} fill="(?<fill>#[0-9a-f]{6})"/>(?:<path data-exploded-hatch="1" d="[^"]*" fill="none" stroke="(?<hatch>#[0-9a-f]{6})")?`, 'g'));
      const facesRight = (w: DrawnWall) => { const [a, b, c] = w.q, [p, q] = Math.abs(b[0] - a[0]) > 0.01 ? [a, b] : [b, c]; return (q[1] - p[1]) / (q[0] - p[0]) < 0; };
      const schemeHatch = new Set(massWallsOf(own.massing.figureHtml).flatMap((w) => (w.hatch ? [w.hatch] : [])));
      check('canary walls: a wall of the scheme in the light is pale lemon and plain, one turned from it warm yellow, hatched and ruled in gold, under a roof of the scheme\'s yellow; so on its massing page and on its floors page',
        lemon === '#ffff70' && litWall.fill === '#ffff9b' && litWall.hatch === null && turnedWall.fill === '#ffe14d' && turnedWall.hatch?.ink === '#e0b800' && turnedWall.hatch?.pitch === 0.9 && turnedWall.hatch?.w === 0.14 && litWall.storey === '#e0b800' && turnedWall.storey === '#e0b800'
        && same(M.walls, yellows) && same(F.walls, yellows) && same(M.roofs, new Set([lemon])) && same(schemeHatch, gold) && same(F.hatch, gold) && same(M.storeys, gold) && same(F.rules, gold),
        `rule: lit ${litWall.fill}, turned ${turnedWall.fill} hatched ${turnedWall.hatch?.ink} at ${turnedWall.hatch?.pitch} mm, storeys ${litWall.storey} ${turnedWall.storey} | massing: walls ${list(M.walls)}, roofs ${list(M.roofs)}, hatch ${list(schemeHatch)}, storeys ${list(M.storeys)} | floors: walls ${list(F.walls)}, hatch ${list(F.hatch)}, rules ${list(F.rules)}`);
      // (the light: from the reader's right, at every bearing a drawing is taken from. `cam` points from the scheme to
      // the reader, the reader's right is a quarter turn on from it: under the light a wall that faces the reader, or
      // the reader's left, is turned and hatched, and one that faces the reader's right by a third of a quarter turn or more is lit and plain)
      const turned = (v: { x: number; y: number }, deg: number) => { const t = (deg * Math.PI) / 180; return { x: v.x * Math.cos(t) - v.y * Math.sin(t), y: v.x * Math.sin(t) + v.y * Math.cos(t) }; };
      const bearings = Array.from({ length: 24 }, (_, i) => turned({ x: 0, y: 1 }, i * 15)), dot = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x * b.x + a.y * b.y;
      const wallAt = (cam: { x: number; y: number }, deg: number) => ruledWall(CANARY_LEMON_WALLS, lemon, dot(turned(cam, deg), eyeLight(cam)));
      const offLight = bearings.filter((cam) => !(Math.abs(Math.hypot(eyeLight(cam).x, eyeLight(cam).y) - 1) < 1e-9 && dot(eyeLight(cam), turned(cam, 90)) > 0.9
        && [-85, -60, -40, -20, 0, 10].every((a) => wallAt(cam, a).fill === turnedWall.fill && wallAt(cam, a).hatch !== null) && [31, 40, 50, 70, 85].every((a) => wallAt(cam, a).fill === litWall.fill && wallAt(cam, a).hatch === null)));
      check('canary walls: the light falls from the reader\'s right at every bearing a drawing is taken from: a wall facing the reader or the reader\'s left is turned and hatched, one facing the reader\'s right is lit and plain',
        offLight.length === 0, `${offLight.length} of ${bearings.length} bearings: ${offLight.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ')}`);
      // (and so it is drawn: the site taken from each of its four sides, and a site that lies askew, every massing page
      // and every floors page. A wall whose foot rises to the right on the page faces the reader's right)
      const schemePages = (dk: ReturnType<typeof renderFeasibilityDeck>) => dk.slides.filter((sl) => /^\d+_(?:stands_today|within_controls|reshaped|affordable_bonus|envelope_to_height)(?:_floors)?$/.test(sl.id));
      const wallsOfPage = (sl: { id: string; figureHtml: string }) => (/_floors$/.test(sl.id) ? tierWallsOf(xg(sl.figureHtml)) : massWallsOf(sl.figureHtml));
      const askew = (deg: number) => { const t = (deg * Math.PI) / 180; return [[0, 0], [36, 0], [36, 62], [0, 62], [0, 0]].map(([x, yy]) => [18 + (x - 18) * Math.cos(t) - (yy - 31) * Math.sin(t), 31 + (x - 18) * Math.sin(t) + (yy - 31) * Math.cos(t)]).map(([x, yy]) => [x0 + x * dLon, y0 + yy * dLat]); };
      const taken: Record<string, FeasibilityBundle> = { south: site as unknown as FeasibilityBundle, east: { ...site, frontages: [null, 'TEST ST', null, null] } as unknown as FeasibilityBundle, north: { ...site, frontages: [null, null, 'TEST ST', null] } as unknown as FeasibilityBundle,
        west: { ...site, frontages: [null, null, null, 'TEST ST'] } as unknown as FeasibilityBundle, askew: { ...site, siteRing: askew(27), context: [] } as unknown as FeasibilityBundle };
      const sides = Object.entries(taken).map(([name, bb]) => { const pages = schemePages(deckOf(bb)).map((sl) => ({ id: sl.id, walls: wallsOfPage(sl) }));
        const wrong = pages.flatMap((pg) => pg.walls.filter((w) => !(facesRight(w) ? w.fill === litWall.fill && w.hatch === null : w.fill === turnedWall.fill && w.hatch === goldInk)).map((w) => `${name} ${pg.id}: ${w.fill}${w.hatch ? ' hatched' : ''} facing ${facesRight(w) ? 'right' : 'left'}`));
        return { name, wrong, massing: pages.filter((pg) => !/_floors$/.test(pg.id)), floors: pages.filter((pg) => /_floors$/.test(pg.id)), both: pages.every((pg) => pg.walls.some(facesRight) && pg.walls.some((w) => !facesRight(w))) }; });
      check('canary walls: taken from each of the site\'s four sides, and of a site that lies askew, every massing page and every floors page draws the scheme\'s wall that faces the reader\'s right lit and plain and the one that faces the reader\'s left turned and hatched',
        sides.length === 5 && sides.every((sd) => sd.wrong.length === 0 && sd.massing.length >= 2 && sd.floors.length >= 1 && sd.both),
        sides.map((sd) => `${sd.name}: ${sd.massing.length} massing, ${sd.floors.length} floors${sd.both ? '' : ', a page without a wall each way'}`).join('; ') + (sides.some((sd) => sd.wrong.length) ? ` | ${sides.flatMap((sd) => sd.wrong).slice(0, 8).join(' | ')}` : ''));
      // (no olive, no mustard: nothing drawn or keyed on a massing page or a floors page is the scheme's yellow let down
      // toward black, and no ink of the scheme's walls, their hatches, their storeys' lines or a key's swatch is a dark
      // yellow of any kind. With homes alone, with shops under them, and with buildings standing on the site today)
      const standing = deckOf({ ...site, existing: [{ footprintSqm: 300, heightM: 9.3, rings: [lot(15, 20, 8, 10)] }, { footprintSqm: 100, rings: [lot(8, 8, 26, 40)] }] } as unknown as FeasibilityBundle);
      const shopsDeck = deckOf({ ...site, controls: { ...site.controls, zoneCode: 'MU1' } } as unknown as FeasibilityBundle);
      const rgbOf = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      const letDown = (c: string) => { const v = rgbOf(c), L = rgbOf(lemon), f = v[0] / L[0]; return f >= 0.2 && f <= 0.97 && v.every((x, i) => Math.abs(x - L[i] * f) <= 2); };
      const darkYellow = (c: string) => { const [r, g, b] = rgbOf(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return false;
        const hue = 60 * (mx === r ? (((g - b) / (mx - mn)) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4); return hue >= 40 && hue <= 80 && (mx - mn) / mx >= 0.25 && mx < 0.8 * 255; };
      const inksOf = (h: string) => [...setOf(h, / (?:fill|stroke)="(#[0-9a-f]{6})"/g)];
      const olives = Object.entries({ homes: deckOf(site), shops: shopsDeck, standing }).flatMap(([name, dk]) => schemePages(dk).flatMap((sl) => { const key = (sl.legend ?? []).map((e) => e.swatch).join(''), fl = /_floors$/.test(sl.id), h = fl ? xg(sl.figureHtml) : sl.figureHtml;
        const ofWalls = fl ? [...inksOf(tiersOf(h)), ...floorsOf(h).hatch, ...floorsOf(h).rules] : [...massWallsOf(h).flatMap((w) => [w.fill, ...(w.hatch ? [w.hatch] : [])]), ...massOf(h).storeys];
        return [...new Set([...inksOf(sl.figureHtml + key).filter(letDown), ...[...ofWalls, ...inksOf(key)].filter(darkYellow)])].map((c) => `${name} ${sl.id} ${c}`); }));
      const olivePages = [deckOf(site), shopsDeck, standing].map((dk) => schemePages(dk).length);
      check('canary walls: no olive and no mustard: nothing on a massing page, a floors page or their keys is the scheme\'s yellow let down toward black, and no wall of the scheme, hatch, storey\'s line or swatch is a dark yellow; with homes, with shops under them and with buildings standing today',
        olives.length === 0 && olivePages.every((n) => n >= 6) && letDown(axoShade(lemon, wallLit(-1))) && darkYellow(axoShade(lemon, wallLit(-1))) && darkYellow(axoShade(lemon, 0.5)) && darkYellow(axoShade(lemon, 0.62)) && !darkYellow(turnedWall.fill) && !darkYellow(goldInk) && !letDown(litWall.fill),
        `${olivePages.join(' ')} pages | ${olives.slice(0, 12).join(' | ')}`);
      // (what stands on the site today is drawn by the same rule, on its own page: a building of a recorded height and
      // one of none, which is drawn dashed at two storeys and, as every building without its storeys is, not hatched)
      const today = standing.slides.find((sl) => /_stands_today$/.test(sl.id)), tM = massOf(today?.figureHtml ?? ''), tW = massWallsOf(today?.figureHtml ?? '');
      check('canary walls: what stands on the site today is drawn by the same rule: pale lemon in the light, warm yellow turned from it, hatched in gold where its height is recorded, the lit wall to the reader\'s right, under a roof of the scheme\'s yellow',
        !!today && same(tM.walls, yellows) && same(tM.roofs, new Set([lemon])) && same(tM.storeys, gold) && tW.length >= 4 && tW.some((w) => w.dashed) && tW.some((w) => !w.dashed && w.hatch === goldInk)
        && tW.every((w) => (facesRight(w) ? w.fill === litWall.fill && w.hatch === null : w.fill === turnedWall.fill && w.hatch === (w.dashed ? null : goldInk))),
        `walls ${list(tM.walls)}, roofs ${list(tM.roofs)}, storeys ${list(tM.storeys)}; ${tW.map((w) => `${w.fill}${w.hatch ? ' hatched ' + w.hatch : ''}${w.dashed ? ' dashed' : ''} ${facesRight(w) ? 'right' : 'left'}`).join(', ')}`);
      // (a balustrade: seen from without a wall, in a wall's colour; seen from within, behind what stands on the
      // floor, a pale cut of the scheme's colour. A sill's top is checked where windows are drawn: 'the top of a sill')
      const rails = setOf(fh, /<path data-skin-balustrade="1" d="[^"]*" fill="(#[0-9a-f]{6})"/g), pale = new Set([0.7, 0.35].map((t) => tint(lemon, t)));
      check('canary floors, its own deck: a balustrade is a wall\'s colour seen from without and a pale cut of the scheme\'s seen from within, none white or grey',
        [...rails].some((c) => pale.has(c)) && [...rails].every((c) => pale.has(c) || F.walls.has(c)), `balustrades ${list(rails)}, pale ${list(pale)}`);
      // (where no plans are drawn, a floor is slots on its plate: the plate is the scheme's colour, as the roof of a
      // tier that is not looked into; named in another style's deck it keeps its grey)
      const slotsOf = (theme = 'canary', manner?: string) => xg(pagesOf(withEnv('FEASIBILITY_FLOORS_MANNER', manner, () => withEnv('UNIT_LIBRARY', '0', () => renderFeasibilityDeck(site, meta2, { theme })))).floors.figureHtml);
      const platesOf = (h: string) => setOf(h, /<g data-exploded-floor="\d+" clip-path="[^"]*"><path d="[^"]*" fill="(#[0-9a-f]{6})"\/>/g);
      const ownPlates = platesOf(slotsOf()), namedPlates = platesOf(slotsOf('kingfisher', 'canary'));
      check('canary floors, its own deck: where no plans are drawn, the plate under a floor\'s slots is the scheme\'s colour, as a roof\'s; named in another style\'s deck it keeps its grey',
        same(ownPlates, new Set([lemon])) && same(namedPlates, new Set(['#e7e7e7'])), `own ${list(ownPlates)}; named in Kingfisher's ${list(namedPlates)}`);
      // (a wall's hatch: lines rising to the right at 45°, a fine pitch apart, each kept to its wall)
      const hatchedWalls = [...tiersOf(fh).matchAll(/<path d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)Z" fill="#[0-9a-f]{6}"\/><path data-exploded-hatch="1" d="([^"]*)"/g)].map((m) => ({
        quad: [[1, 2], [3, 4], [5, 6], [7, 8]].map(([i, j]) => [Number(m[i]), Number(m[j])]), segs: [...m[9].matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((g) => g.slice(1, 5).map(Number)) }));
      const inQuad = (v: number[], q: number[][], tol = 0.03) => { const sides = q.map((a, i) => { const b = q[(i + 1) % 4]; return ((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); }); return sides.every((c) => c > -tol) || sides.every((c) => c < tol); };
      const pitches = hatchedWalls.flatMap((w) => { const cs = [...new Set(w.segs.map((g) => Math.round((g[0] + g[1]) * 50) / 50))].sort((a, b) => a - b); return cs.slice(1).map((c, i) => (c - cs[i]) / Math.SQRT2); });
      check('canary floors, its own deck: a wall\'s hatch is lines rising to the right at 45°, a fine pitch apart, each kept to its wall',
        hatchedWalls.length >= 2 && hatchedWalls.every((w) => w.segs.length >= 3 && w.segs.every((g) => Math.abs(g[2] - g[0] + (g[3] - g[1])) < 0.03 && g[2] > g[0] && inQuad([g[0], g[1]], w.quad) && inQuad([g[2], g[3]], w.quad)))
        && pitches.length >= 4 && pitches.every((d) => d > 0.88 && d < 1.56), `${hatchedWalls.length} walls of ${hatchedWalls.map((w) => w.segs.length).join(' ')} lines, ${[...new Set(pitches.map((d) => d.toFixed(2)))].join(' ')} mm apart`);
      // (what is written on the drawing: a figure and what is asked under it, in one ink, read on each wall's colour and on the roofs')
      const written = setOf(fh, /<text data-exploded-(?:lying|asked)="1"[^>]* fill="(#[0-9a-f]{6})"/g), asked = setOf(fh, /<text data-exploded-asked="1"[^>]* fill="(#[0-9a-f]{6})"/g);
      const worst = Math.min(...[...written].flatMap((ink) => [...F.walls, lemon].map((on) => reads(ink, on))));
      check('canary floors, its own deck: a figure and what is asked under it are written in the one ink, and read on a tier\'s walls at 4.5 to 1 or better', written.size === 1 && asked.size === 1 && worst >= 4.5, `${list(written)}, asked in ${list(asked)}: ${worst.toFixed(1)} to 1 at worst`);
      // (the lifts and stairs are no apartment's: their box keeps its grey top and its white and grey sides)
      const coreBox = [...fh.matchAll(/<g stroke="#111111" stroke-width="[\d.]+" stroke-linejoin="round">((?:<path d="[^"]*" fill="#[0-9a-f]{6}"\/>)+)<path d="[^"]*" fill="#e7e7e7" fill-rule="evenodd"\/><\/g>/g)].map((m) => setOf(m[1], / fill="(#[0-9a-f]{6})"/g));
      check('canary floors, its own deck: the lifts and stairs\' box keeps its white and grey sides under its grey top, no apartment\'s tone', coreBox.length >= 1 && coreBox.every((c) => [...c].every((x) => x === '#ffffff' || x === '#bbbbbb')), coreBox.map(list).join(' | '));
      // (the key: a tier's swatch in the colour of a wall in the light and the colour of one turned from it, hatched and
      // ruled in the drawing's inks, and said so; an outer wall's in the colour of a wall in the light)
      const keyOf = (sl: typeof own.floors) => (sl.legend ?? []).filter((e) => /data-tier-key=/.test(e.swatch));
      const tierKey = keyOf(own.floors)[0], skinKey = (own.floors.legend ?? []).find((e) => /data-skin-key=/.test(e.swatch))?.swatch ?? '';
      check('canary floors, its own deck: the key shows a tier as it is drawn, its wall in the light and its wall turned from it, hatched and ruled in the drawing\'s inks, and says so; an outer wall in the colour of a wall in the light',
        keyOf(own.floors).length === 1 && new RegExp(`<path data-tier-key="1"[^>]* fill="${litWall.fill}"[^>]*/><path [^>]* fill="${turnedWall.fill}"[^>]*/><path data-tier-key-hatch="1" d="M[^"]+" fill="none" stroke="${[...F.hatch][0]}" stroke-width="0\\.14"/><path [^>]* stroke="${[...F.rules][0]}"`).test(tierKey?.swatch ?? '')
        && /^Tier of the scheme, a line at each storey, shaded side darker and hatched/.test(tierKey?.label ?? '') && new RegExp(`<path data-skin-key="1"[^>]* fill="${litWall.fill}"`).test(skinKey), `${tierKey?.label} | ${(tierKey?.swatch ?? '').replace(/ d="[^"]*"/g, '')} | ${skinKey.replace(/ d="[^"]*"/g, '')}`);
      // (shops under the homes: the shops' tier is not looked into; its top and its walls are the massing's for it, and
      // the key names each use once. Its walls keep the shops' colour and that colour's own darker cut, hatched in a
      // deeper one, and stand under the light the homes stand under: lit to the reader's right, as theirs are)
      const shops = pagesOf(shopsDeck), sM = massOf(shops.massing.figureHtml), sF = floorsOf(xg(shops.floors.figureHtml)), sKeys = keyOf(shops.floors);
      const shopTop = [...sF.tops].find((c) => c !== lemon) ?? '', shopWalls = [...massWallsOf(shops.massing.figureHtml), ...tierWallsOf(xg(shops.floors.figureHtml))].filter((w) => !yellows.has(w.fill));
      check('canary floors, its own deck: a shops\' tier takes the shops\' massing colour, its top the massing\'s roof and its walls the massing\'s walls; the key shows each use\'s tier and names it',
        sM.roofs.size >= 2 && within(sF.tops, sM.roofs) && [...sF.tops].some((c) => c !== lemon) && same(sF.walls, sM.walls) && sF.walls.size > F.walls.size && within(sF.rules, sM.storeys)
        && sKeys.length === 2 && /^Tier of the scheme, residential, a line at each storey, shaded side darker and hatched/.test(sKeys[0].label) && /^Tier of the scheme, (?:retail|commercial)$/.test(sKeys[1].label) && new RegExp(`<path data-tier-key="1"[^>]* fill="${litWall.fill}"`).test(sKeys[0].swatch)
        && [...sF.tops].some((c) => sKeys[1].swatch.includes(`<path data-tier-key="1" d="M0.4,0.5H2.5V3.1H0.4Z" fill="${c}"`)) && [...sF.walls].some((c) => sKeys[1].swatch.includes(`<path d="M2.5,0.5H4.6V3.1H2.5Z" fill="${c}"`)),
        `tops ${list(sF.tops)}, the massing's roofs ${list(sM.roofs)}; walls ${list(sF.walls)}, the massing's ${list(sM.walls)}; rules ${list(sF.rules)}; ${sKeys.map((e) => e.label).join(' | ')}`);
      check('canary walls: a shops\' tier keeps the shops\' colour in the light and its own darker cut turned from it, hatched in a deeper one, and is lit from the side the homes are: to the reader\'s right, on its massing page and its floors page',
        /^#[0-9a-f]{6}$/.test(shopTop) && shopWalls.length >= 4 && shopWalls.some(facesRight) && shopWalls.some((w) => !facesRight(w))
        && shopWalls.every((w) => (facesRight(w) ? w.fill === shopTop && w.hatch === null : w.fill === axoShade(shopTop, wallLit(-1)) && w.hatch === axoShade(shopTop, 0.5))),
        `shops ${shopTop}: ${shopWalls.map((w) => `${w.fill}${w.hatch ? ' hatched ' + w.hatch : ''} ${facesRight(w) ? 'right' : 'left'}`).join(', ')}`);
      // (the town on a massing page. A site among five neighbours on zoned land, two of them on SP2 land and one of
      // those of no recorded height, on a street with its traffic, taken from each of its four sides and lying askew,
      // its neighbours and its street turned with it. A neighbour's wall is outlined 0.12 wide in a cut of its own
      // colour, or in its rule's line; a wall of no recorded height is dashed and not hatched, and a wall outside the
      // frame carries no hatch. A vehicle is boxes, drawn as a building's are: each shows a side to the reader's right
      // and one to the left)
      const rect = (w: number, d: number, ox: number, oy: number) => [[ox, oy], [ox + w, oy], [ox + w, oy + d], [ox, oy + d], [ox, oy]];
      const turnedAbout = (ring: number[][], deg: number) => { const t = (deg * Math.PI) / 180; return ring.map(([x, yy]) => [18 + (x - 18) * Math.cos(t) - (yy - 31) * Math.sin(t), 31 + (x - 18) * Math.sin(t) + (yy - 31) * Math.cos(t)]); };
      const zonedTown = (deg: number) => ([[rect(14, 20, -24, 8), 6.2, 'R4', true], [rect(20, 30, 46, -44), 20, 'E1', true], [rect(14, 14, -24, 40), 9.3, 'SP2', true], [rect(12, 12, 46, 30), 9.3, 'SP2', false], [rect(14, 12, 2, 70), 9.3, 'R2', true]] as [number[][], number, string, boolean][])
        .map(([ring, heightM, zone, known]) => ({ ...neighbour(turnedAbout(ring, deg).map(([x, yy]) => [x0 + x * dLon, y0 + yy * dLat]), heightM), known, controls: { zone } }));
      const zoneInkOf = (z: string) => vivid(zoneFill(z), 0.45, 0.5), ySP = zoneInkOf('SP2');
      // (what the massings draw a neighbour of a colour with: the colour, their darkest cut of it, their hatch's ink and their outline; and a yellow one's, pinned)
      const townInks = ['R4', 'E1', 'R2'].map(zoneInkOf).map((c) => ({ lit: c, turned: axoShade(c, wallLit(-1)), hatch: axoShade(c, 0.5), edge: axoShade(c, 0.55) }));
      const yellowInks = { lit: ySP, turned: '#ffd400', hatch: '#e0b800', edge: '#e0b800' };
      const townWallsOf = (h: string) => [...h.matchAll(new RegExp(`<path ${QUAD} fill="(?<fill>#[0-9a-f]{6})" stroke="(?<edge>#[0-9a-f]{6})" stroke-width="0\\.12" stroke-linejoin="round"(?<line>[^>]*)/>(?:<clipPath id="axo-fh[^"]*">[\\s\\S]*?</clipPath><g data-face-hatch[^>]*><path d="[^"]*" fill="none" stroke="(?<hatch>#[0-9a-f]{6})")?`, 'g'))]
        .map((m) => ({ q: [[1, 2], [3, 4], [5, 6], [7, 8]].map(([i, j]) => [Number(m[i]), Number(m[j])]), fill: m.groups!.fill, edge: m.groups!.edge, hatch: m.groups!.hatch ?? null, dashed: /stroke-dasharray/.test(m.groups!.line ?? '') }));
      const frameOf = (h: string) => { const m = h.match(/<clipPath id="axo-[^"]*"><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"\/><\/clipPath><\/defs>\s*<g clip-path="[^"]*"><g transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)">/); if (!m) return null;
        const [bx, by, bw, bh, tx, ty, k] = m.slice(1).map(Number); return { x0: (bx - tx) / k, y0: (by - ty) / k, x1: (bx + bw - tx) / k, y1: (by + bh - ty) / k }; };
      const inFrame = (w: { q: number[][] }, f: { x0: number; y0: number; x1: number; y1: number }) => { const xs = w.q.map((v) => v[0]), ys = w.q.map((v) => v[1]); return Math.min(...xs) < f.x1 && Math.max(...xs) > f.x0 && Math.min(...ys) < f.y1 && Math.max(...ys) > f.y0; };
      const streetOf = (deg: number) => [{ coords: turnedAbout([[-40, -14], [110, -14]], deg).map(([x, yy]) => [x0 + x * dLon, y0 + yy * dLat]), name: 'TEST STREET', hierarchy: 4 }];
      const townDecks = Object.entries(taken).map(([name, bb]) => ({ name, dk: deckOf({ ...bb, context: zonedTown(name === 'askew' ? 27 : 0), roads: streetOf(name === 'askew' ? 27 : 0) } as unknown as FeasibilityBundle) }));
      const vehiclesOf = (h: string) => [...h.matchAll(/<g data-vehicle="\w+">(.*?)<\/g>/gs)].map((m) => wallsIn(m[1], new RegExp(`<path ${QUAD} fill="(?<fill>#[0-9a-f]{6})" stroke="#[0-9a-f]{6}" stroke-width="[\\d.]+" stroke-linejoin="round"/>`, 'g')));
      const litFromRight = (faces: DrawnWall[]) => { const right = faces.filter(facesRight).map((w) => axoShade(w.fill, wallLit(-1))).sort(), left = faces.filter((w) => !facesRight(w)).map((w) => w.fill).sort(); return right.length >= 2 && right.join(' ') === left.join(' '); };
      const townPages = townDecks.flatMap(({ name, dk }) => schemePages(dk).filter((sl) => !/_floors$/.test(sl.id)).map((sl) => { const f = frameOf(sl.figureHtml), walls = townWallsOf(sl.figureHtml), ours = massWallsOf(sl.figureHtml);
        const wrong = walls.filter((w) => { const z = [...townInks, yellowInks].find((x) => x.edge === w.edge); if (!z || !f) return true;
          return !(facesRight(w) ? w.fill === z.lit && w.hatch === null : w.fill === z.turned && w.hatch === (!w.dashed && inFrame(w, f) ? z.hatch : null)); });
        return { name, id: sl.id, walls, wrong, yellow: walls.filter((w) => w.edge === yellowInks.edge), scheme: ours.length >= 2 && ours.every((w) => (facesRight(w) ? w.fill === litWall.fill : w.fill === turnedWall.fill)), traffic: vehiclesOf(sl.figureHtml) }; }));
      // (and the two turn together: a neighbour's wall is in its colour, and is hatched, at the very turns the scheme's wall is)
      const sweep = Array.from({ length: 201 }, (_, i) => -1 + i / 100);
      const oneBand = sweep.every((t) => { const sc = ruledWall(CANARY_LEMON_WALLS, lemon, t); return ([[READER_LIT_WALLS, townInks[0].lit], [CANARY_YELLOW_WALLS, ySP]] as const).every(([rule, c]) => { const nb = ruledWall(rule, c, t);
        return (nb.fill === c) === (sc.fill === litWall.fill) && (nb.fill === ruledWall(rule, c, -1).fill) === (sc.fill === turnedWall.fill) && (nb.hatch === null) === (sc.hatch === null) && nb.hatch?.pitch === sc.hatch?.pitch; }); });
      const drawnInks = [...townInks, yellowInks].map((z) => ({ lit: townPages.some((pg) => pg.walls.some((w) => w.edge === z.edge && w.fill === z.lit)), turned: townPages.some((pg) => pg.walls.some((w) => w.edge === z.edge && w.fill === z.turned && w.hatch === z.hatch)) }));
      check('canary walls: one light for the whole massing page: a neighbour\'s wall that faces the reader\'s right is its zone\'s colour and plain, the one that faces the reader\'s left the massings\' darker cut of it, hatched where its height is recorded, as the scheme\'s walls on the page turn, and a vehicle\'s side likewise; from each of the site\'s four sides and of a site that lies askew',
        townDecks.length === 5 && townPages.length >= 10 && townDecks.every(({ name }) => townPages.filter((pg) => pg.name === name).length >= 2) && townPages.every((pg) => pg.wrong.length === 0 && pg.scheme && pg.walls.length >= 8 && pg.walls.some(facesRight) && pg.walls.some((w) => !facesRight(w)) && pg.traffic.length >= 3 && pg.traffic.every(litFromRight))
        && drawnInks.every((z) => z.lit && z.turned) && townPages.some((pg) => pg.walls.some((w) => w.dashed)) && oneBand && READER_LIT_WALLS.lit === 1 && READER_LIT_WALLS.turned === undefined && READER_LIT_WALLS.hatch === undefined,
        `${townPages.length} pages of ${townDecks.length} decks, ${townPages.map((pg) => pg.walls.length).join(' ')} walls; the scheme with them ${townPages.every((pg) => pg.scheme)}; vehicles ${townPages.map((pg) => `${pg.traffic.filter(litFromRight).length}/${pg.traffic.length}`).join(' ')} lit from the right; one band ${oneBand}; inks drawn ${drawnInks.map((z) => `${z.lit}/${z.turned}`).join(' ')}`
        + (townPages.some((pg) => pg.wrong.length) ? ` | ${townPages.flatMap((pg) => pg.wrong.map((w) => `${pg.name} ${pg.id}: ${w.fill} in ${w.edge}${w.hatch ? ' hatched ' + w.hatch : ''}${w.dashed ? ' dashed' : ''} facing ${facesRight(w) ? 'right' : 'left'}`)).slice(0, 8).join(' | ')}` : ''));
      // (a neighbour in a yellow: which colours are yellows, the rule pinned, and how it stands beside the scheme's walls)
      const yLit = ruledWall(CANARY_YELLOW_WALLS, ySP, 1), yTurned = ruledWall(CANARY_YELLOW_WALLS, ySP, -1), apart = (a: string, b: string) => Math.hypot(...rgbOf(a).map((v, i) => v - rgbOf(b)[i]));
      const yellowZones = ['SP1', 'SP2', 'SP3', 'SP4', 'SP5', 'DR'], otherZones = ['R1', 'R2', 'R3', 'R4', 'R5', 'E1', 'E2', 'E3', 'E4', 'MU1', 'IN1', 'RE1', 'RE2', 'C1', 'C2', 'C3', 'C4', 'RU1', 'RU4', 'W1'];
      const yellowDrawn = new Set(townPages.flatMap((pg) => pg.yellow.map((w) => w.fill)));
      check('canary walls: a neighbour in a yellow keeps its zone\'s yellow in the light and turns to Canary\'s own yellow, hatched and outlined in gold; no colour of its walls is one of the scheme\'s, and its turned wall is the deeper of the two',
        ySP === '#ffff00' && yellowZones.every((z) => isYellow(zoneInkOf(z))) && otherZones.every((z) => !isYellow(zoneInkOf(z))) && !isYellow('#ffffff') && !isYellow('#808080') && !isYellow(yTurned.fill)
        && yLit.fill === '#ffff00' && yLit.hatch === null && yTurned.fill === '#ffd400' && yTurned.hatch?.ink === '#e0b800' && yTurned.storey === '#e0b800' && CANARY_YELLOW_WALLS.edge === '#e0b800'
        && !yellows.has(yLit.fill) && !yellows.has(yTurned.fill) && apart(yTurned.fill, turnedWall.fill) >= 60 && lum(yTurned.fill) < lum(turnedWall.fill) && lum(yLit.fill) < lum(litWall.fill)
        && same(yellowDrawn, new Set([yLit.fill, yTurned.fill])) && townPages.every((pg) => pg.yellow.length >= 2 && pg.yellow.some((w) => w.fill === yTurned.fill)) && townPages.some((pg) => pg.yellow.some((w) => w.hatch === yTurned.hatch?.ink)),
        `SP2 ${ySP}; rule: lit ${yLit.fill}, turned ${yTurned.fill} hatched ${yTurned.hatch?.ink}, outlined ${CANARY_YELLOW_WALLS.edge}; ${apart(yTurned.fill, turnedWall.fill).toFixed(0)} from the scheme's ${turnedWall.fill}; drawn ${list(yellowDrawn)}; yellows ${yellowZones.filter((z) => isYellow(zoneInkOf(z))).join(' ')}, not ${otherZones.filter((z) => isYellow(zoneInkOf(z))).join(' ') || 'none of the others'}`);
      // (and no olive on a neighbour either: on the massing pages and the floors pages of those five decks no wall of
      // any building, nor its hatch, its outline or a storey's line, is a dark yellow, and nothing drawn or keyed is the
      // scheme's yellow or the zone's let down toward black. The massings' own cuts of the zone's yellow are all three)
      const letDownOf = (c: string, base: string) => { const v = rgbOf(c), L = rgbOf(base), f = v[0] / L[0]; return f >= 0.2 && f <= 0.97 && v.every((x, i) => Math.abs(x - L[i] * f) <= 2); };
      const townOlives = townDecks.flatMap(({ name, dk }) => schemePages(dk).flatMap((sl) => { const key = (sl.legend ?? []).map((e) => e.swatch).join(''), fl = /_floors$/.test(sl.id), h = fl ? xg(sl.figureHtml) : sl.figureHtml;
        const ofWalls = fl ? [...inksOf(tiersOf(h)), ...floorsOf(h).hatch, ...floorsOf(h).rules] : [...massWallsOf(h).flatMap((w) => [w.fill, ...(w.hatch ? [w.hatch] : [])]), ...massOf(h).storeys, ...townWallsOf(h).flatMap((w) => [w.fill, w.edge, ...(w.hatch ? [w.hatch] : [])])];
        return [...new Set([...inksOf(sl.figureHtml + key).filter((c) => letDown(c) || letDownOf(c, ySP)), ...[...ofWalls, ...inksOf(key)].filter(darkYellow)])].map((c) => `${name} ${sl.id} ${c}`); }));
      const townOlivePages = townDecks.map(({ dk }) => schemePages(dk).length), oldCuts = [wallLit(-1), 0.5, 0.55].map((k) => axoShade(ySP, k));
      check('canary walls: no olive on a neighbour either: among zoned neighbours, two of them in a yellow, no wall of any building on a massing page or a floors page, nor its hatch or its outline, is a dark yellow, and nothing drawn or keyed is the scheme\'s yellow or the zone\'s let down toward black',
        townOlives.length === 0 && townOlivePages.every((n) => n >= 3) && townPages.every((pg) => pg.yellow.length >= 2) && oldCuts.every((c) => darkYellow(c) && letDownOf(c, ySP)) && !darkYellow(yTurned.fill) && !darkYellow(yLit.fill) && !darkYellow(yellowInks.hatch) && !letDownOf(yTurned.fill, ySP),
        `${townOlivePages.join(' ')} pages; the massings' cuts of ${ySP}: ${oldCuts.join(' ')} | ${townOlives.slice(0, 12).join(' | ')}`);
      // (elsewhere: the white model, another style's deck that names the manner, and the other styles' own floors)
      const whiteOwn = floorsOf(xg(whiteModel(() => pagesOf(deckOf(site)).floors.figureHtml))), named = floorsOf(xg(pagesOf(deckOf(site, 'kingfisher', 'canary')).floors.figureHtml));
      const greys = (x: { walls: Set<string>; hatched: number; rules: Set<string> }) => x.hatched === 0 && within(x.walls, new Set(['#ffffff', '#cecece'])) && within(x.rules, new Set(['#696969']));
      const elsewhere = ['flamingo', 'kingfisher', 'heron'].map((t) => pagesOf(deckOf(site, t)).floors.figureHtml);
      check('canary floors: with the white model for its massings, or named in another style\'s deck, the manner keeps its white and grey tiers and its grey rules, unhatched; no other style\'s floors are hatched',
        greys(whiteOwn) && greys(named) && elsewhere.every((h) => !/data-exploded-hatch/.test(h)), `white model: ${list(whiteOwn.walls)}, ${whiteOwn.hatched} hatched; named in Kingfisher's: ${list(named.walls)}, ${named.hatched} hatched`);
    }
    // Z. 2026-12, marking the ground of the floors page: "add DIMS". The lowest tier's setbacks are dimensioned on
    // the ground, square from its walls to the site's boundary, in metres; the key says what is measured.
    {
      const dimsL = [...lf.figureHtml.matchAll(/<g data-exploded-dim="(setback)"><path [^>]*\/><path [^>]*\/><text [^>]*>([\d.]+) m<\/text><\/g>/g)];
      check('floors: the lowest tier\'s setbacks are dimensioned on the ground, in metres; the key and the sources say what is measured', count(lf.figureHtml, /<g data-exploded-dims="1">/g) === 1 && dimsL.length >= 2
        && dimsL.every((m) => m[1] === 'setback' && Math.abs(Number(m[2]) - 6) < 0.6) && (lf.legend ?? []).some((e) => /data-dim-key/.test(e.swatch) && /^Setback in metres, from the lowest tier's wall to the site boundary/.test(e.label))
        && /Setbacks and distances are scaled from this drawing/.test(lf.sources ?? ''), dimsL.map((m) => `${m[1]} ${m[2]}`).join(', '));
      // Z. 2026-12: "the dims number should be isometric too. not only rotated, by tilted". A figure lies on the ground:
      // its line along its dimension as the eye sees it, its uprights along the ground square to it; it is not mirrored,
      // it reads from the left, and a letter keeps its area.
      const lyingL = [...lf.figureHtml.matchAll(/<g data-exploded-dim="[a-z]+">.*?<text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)"/g)].map((m) => m[1].split(' ').map(Number));
      check('floors: a dimension\'s figure lies on the ground, sheared as the ground is, not turned and no more', lyingL.length === dimsL.length && !/<g data-exploded-dim="[a-z]+">(?:(?!<\/g>).)*rotate\(/.test(lf.figureHtml)
        && lyingL.every(([a, b, c, d]) => a > 0 && near(a * d - b * c, 1, 0.01) && Math.abs(a * c + b * d) > 0.05), lyingL.map((m) => m.slice(0, 4).join(' ')).join(' | '));
      // (a setback's figure on its own line, between its ticks, wherever the line has room for its letters and a tick's
      // reach each side: over the line, or below it where over it a tier stands before its letters. Lidcombe's 6.1 m off
      // a tier's corner had its figure set past the line's far end, beyond the boundary, onto a neighbour's ground line,
      // which gave way round it; main set it over the middle, its first letter over the tier's corner. Each figure
      // read by its ticks, the middles of the two marks, and its letters' width as DejaVu Sans sets them, along its
      // line as the figure's matrix lays it)
      const adv: Record<string, number> = { '.': 0.318, ' ': 0.318, m: 0.974 };
      const figured = (h: string) => [...h.matchAll(/<g data-exploded-dim="setback">(?:(?!<\/g>).)*?<path d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)"[^>]*stroke-linecap="round"\/><text data-exploded-lying="1" transform="matrix\(([-\d. ]+)\)" y="([-\d.]+)"[^>]*? font-size="([\d.]+)" letter-spacing="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => {
        const v = m.slice(1, 9).map(Number), p0 = [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2], p1 = [(v[4] + v[6]) / 2, (v[5] + v[7]) / 2], mx = m[9].split(' ').map(Number), fs = Number(m[11]), ls = Number(m[12]);
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), run = ([...m[13]].reduce((t, ch) => t + (adv[ch] ?? 0.636) * fs + ls, -ls)) * Math.hypot(mx[0], mx[1]);
        const t = ((mx[4] - p0[0]) * (p1[0] - p0[0]) + (mx[5] - p0[1]) * (p1[1] - p0[1])) / (L * L), off = Math.abs((mx[4] - p0[0]) * (p1[1] - p0[1]) - (mx[5] - p0[1]) * (p1[0] - p0[0])) / L;
        return L >= run + 2.4 && !(t * L >= run / 2 && (1 - t) * L >= run / 2 && off < 0.05) ? `${m[13]}: its middle ${(t * L).toFixed(2)} mm along a line of ${L.toFixed(2)}, ${off.toFixed(2)} off it, its letters ${run.toFixed(2)} long` : '';
      });
      const offLine = (h: string) => figured(h).filter(Boolean), setbacksOf = (h: string) => (h.match(/<g data-exploded-dim="setback">/g) ?? []).length;
      check('floors: a setback\'s figure lies on its own line, between its ticks, wherever the line has room for it', [floors, lf].every((sl) => figured(sl.figureHtml).length >= 2 && figured(sl.figureHtml).length === setbacksOf(sl.figureHtml) && offLine(sl.figureHtml).length === 0),
        [...offLine(floors.figureHtml), ...offLine(lf.figureHtml)].join('; ') || [floors, lf].map((sl) => `${figured(sl.figureHtml).length} of ${setbacksOf(sl.figureHtml)} setbacks read`).join(', '));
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
        const gf = withEnv('UNIT_LIBRARY', file, () => renderFeasibilityDeck(town, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
        const glass = count(gf.figureHtml, /data-skin-glass="1"/g), sills = count(gf.figureHtml, /data-skin-sill="1"/g), rails = [...gf.figureHtml.matchAll(/<path data-skin-balustrade="1"[^>]*>/g)];
        check('floors: a window stands on its sill with its glass over it; a loggia has a solid balustrade and no glass', glass >= 2 && sills === glass && rails.length >= 2 && rails.every((m) => / fill="#(?:ffffff|e4e4e4|ececec)"/.test(m[0]) && !/fill-opacity/.test(m[0])), `${glass} glass, ${sills} sills, ${rails.length} rails`);
        // (in Canary's own deck the top of a sill is the scheme's colour, as a roof's: Z. 2026-12, "this should be yellow too")
        const ownSills = new Set([...withEnv('FEASIBILITY_FLOORS_MANNER', undefined, () => withEnv('UNIT_LIBRARY', file, () => renderFeasibilityDeck(town, meta2, { theme: 'canary' }))).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!.figureHtml.matchAll(/<path data-skin-sill="1" d="[^"]*" fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
        check('canary floors, its own deck: the top of a sill is the scheme\'s colour, as a roof\'s', ownSills.size === 1 && ownSills.has(zoneFill('SP2')), [...ownSills].join(' ') || 'no sill');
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
          // (a manner named, `plain`, or none: the style's own. Kingfisher's town at its choices' defaults, KINGFISHER_TOWN
          // line: every manner that draws the town in its own inks must still draw it so, whatever the deck's town is.
          // Wrapped in KINGFISHER_TOWN=today, as it once was, these checks let each manner's town take the zones' lines)
          const deckIn = (m: string | undefined, b: FeasibilityBundle = townU, theme = 'kingfisher', libF: string = file, flat?: string) => withEnv('FEASIBILITY_PLAN_FLOORS', flat, () => withEnv('FEASIBILITY_FLOORS_MANNER', m, () => withEnv('UNIT_LIBRARY', libF, () => renderFeasibilityDeck(b, meta2, { theme }))));
          const inManner = (m: string | undefined) => floorsOf(deckIn(m));
          const ownDeck = deckIn('plain'), printDeck = deckIn('print'), ALL = [...FLOOR_MANNERS, ...STYLE_MANNERS];
          const own = floorsOf(ownDeck), drawn: Record<string, ReturnType<typeof floorsOf>> = { print: floorsOf(printDeck), planes: inManner('planes'), line: inManner('line'), paint: inManner('paint'),
            flamingo: inManner('flamingo'), kingfisher: inManner('kingfisher'), canary: inManner('canary') };
          // (the drawing alone, not the table beside it; what is drawn without its inks: no fill, stroke or style, none
          // of a floor's texture or a kind's chip, and no shadow on the ground, which a manner may lay or not)
          const xg = (h: string) => h.slice(Math.max(0, h.indexOf('<g data-exploded="1">')));
          // (and the town without its trees, people and traffic, where a manner keeps the style's own: the scheme, its
          // dimensions and the town's buildings are the same. The tiers stand in the town, drawn in its one order of what
          // stands: they are kept, each as a whole)
          const groupEnd = (h: string, i: number) => { let depth = 0; for (const m of h.slice(i).matchAll(/<g\b|<\/g>/g)) { depth += m[0] === '</g>' ? -1 : 1; if (depth === 0) return i + m.index! + 4; } return h.length; };
          const dropGround = (h: string) => { const i = h.indexOf('<g data-exploded-ground="1"'); if (i < 0) return h; const j = groupEnd(h, i), town = h.slice(i, j);
            const tiers = [...town.matchAll(/<g data-exploded-in-town="\d+">/g)].map((m) => town.slice(m.index!, groupEnd(town, m.index!))).join('');
            return h.slice(0, i) + tiers + h.slice(j); };
          // (what is drawn without where the town cuts it: what a thing is cut by is the town's, and its trees are a manner's own)
          const uncut = (h: string) => h.replace(/<clipPath id="axo-cut-[^"]*">[\s\S]*?<\/clipPath>/g, '').replace(/ clip-path="url\(#axo-cut-[^)]*\)"/g, '').replace(/<defs><\/defs>/g, '');
          const bare = (h: string) => uncut(h).replace(/<path data-ground-texture[^>]*>|<rect data-bed-stood[^>]*>|<g(?: data-cast-shadows="tone")? opacity="0.07" fill="[^"]*"><path d="[^"]*" fill-rule="nonzero"\/><\/g>/g, '').replace(/ (?:fill|stroke)(?:-[a-z]+)?="[^"]*"| style="[^"]*"/g, '');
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
            && heronOwn.figureHtml === floorsOf(deckIn('plain', townU, 'heron')).figureHtml && /Cut walls black/.test((own.legend ?? []).map((e) => e.label).join(' | ')));
          // (Z. 2026-12, the four compared: Flamingo the paint "in flamengo colours and flamengo trees and people", Kingfisher
          // the line, "use its colours", Canary the print, "dont do the blue lines and shades, but do them black so its canary")
          const styleOwn = Object.fromEntries(STYLE_MANNERS.map((t) => [t, floorsOf(deckIn(undefined, townU, t))])) as Record<string, ReturnType<typeof floorsOf>>;
          // (Kingfisher's own with its town, its trees and its ground as they were drawn before the three choices, which
          // the checks of its own manner below were written for; its town in colour is checked after them)
          const kfOwnToday = kfToday(() => floorsOf(deckIn(undefined, townU, 'kingfisher')));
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
          // (Z. 2026-12, of two illustrated towns: "keep there outlines, just not black": every face was outlined in the
          // manner's navy. Then, of this page in those colours beside it in its massings': "can we took the colours from
          // right images … i like the yellow outline better on the images on right": the page is drawn in the massings'
          // colours, every face of the scheme in their one dark line, #23262c, the facade their coral and its deep red,
          // the people and traffic in that line; none of the navy, and still no pure black)
          const flStrokes = new Set([...fl.matchAll(/ stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
          const flParts: Record<string, boolean> = { outline: flOutlined.length >= 20 && flOutlined.every((e) => e.includes(' stroke="#23262c"')), top: / fill="#ffffff" stroke="#23262c"/.test(top(fl)),
            inks: !['#000000', '#111111', '#1c1c1c', '#3b4f8a'].some((c) => flStrokes.has(c)), facade: /<g data-exploded-tier="\d+"><path [^>]*fill="(?:#e8957c|#b94e68)"\/>/.test(fl),
            floors: floorsAs(fl, 'flamingo') && grounds(fl, 'two').every((m) => m[1] === '#f6d26b'), trees: / fill="#167d7f"/.test(flGround) && !/<circle [^>]*fill="#79d2b9"/.test(fl), people: / stroke="#23262c"/.test(flGround) && /<path data-vehicle-patch/.test(flGround),
            site: fl.includes('stroke="#e8705a"'), ground: /<rect data-exploded-north-plate="1"[^>]* fill="#f9f5e4"\/>/.test(fl) };
          check('floors, Flamingo\'s own: the painting in its massings\' colours, every face of the scheme outlined in their dark line, no navy and no pure black; the facade their coral and its deep red, each kind\'s floor the lighter colour of its pair, the site its coral; in the town its own flat teal trees and its people and traffic in the dark line, on its cream ground', Object.values(flParts).every(Boolean),
            `${Object.keys(flParts).filter((k) => !flParts[k]).join(' ')} | ${flOutlined.length} outlined: ${flOutlined.filter((e) => !e.includes(' stroke="#23262c"')).slice(0, 2).map((e) => e.replace(/ d="[^"]*"/, '')).join(' ')} | strokes ${[...flStrokes].join(' ')}`);
          // (Flamingo's two-colour massing and its busy ground, its massings', on its floors page too, its town's buildings left
          // neutral: Z. 2026-12, "incorporate those changes into yeild sheets to = the neighbours stay neutral though". The
          // tiers in two colours, each wall's storeys ruled in a darker cut of it; the streets coloured on their footpaths
          // with yellow slips, the open ground scattered, the lots fenced at 1:500; the neighbours in the painting's pale
          // grey; keyed. The two colours were a half cut of the massing's peach and its rose, the manner's own (still its
          // own, where it is asked for by name or the massings are not the two-colour model); since "can we took the
          // colours from right images - just to keep surorunding buildings with grey" they are the massing's coral and
          // its deep red, the lines the massing's dark one, and the grey neighbours outlined in gold. FLAMINGO_GROUND=plain
          // leaves the ground as the painting had it; Canary's floors have none of it.)
          const fbSheet = styleOwn.flamingo, fbAll = xg(fbSheet.figureHtml), fbTown = fbAll.slice(fbAll.indexOf('<g data-exploded-ground="1"')), fbM = floorMannerNamed('flamingo')!, fbLit = fbM.outer.lit, fbTurned = fbM.outer.shade, fbCoral = '#e8957c', fbDeep = '#b94e68';
          const fbTiers = [...fbAll.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].map((m) => m[1]).join('');
          const fbRuled = new Set([...fbAll.matchAll(/<path data-exploded-rule="1"[^>]* stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]));
          const fbPlain = withEnv('FLAMINGO_GROUND', 'plain', () => floorsOf(deckIn(undefined, townU, 'flamingo'))), fbCanary = styleOwn.canary.figureHtml;
          const fbParts: Record<string, boolean> = {
            manner: fbLit === '#f4cabe' && fbTurned === duoShade(fbLit, { drop: 0.12 }),
            walls: fbTiers.includes(`fill="${fbCoral}"`) && fbTiers.includes(`fill="${fbDeep}"`) && !fbTiers.includes(`fill="${fbLit}"`) && !fbTiers.includes(`fill="${fbTurned}"`),
            rules: fbRuled.has(axoShade(fbCoral, 0.72)) && fbRuled.has(axoShade(fbDeep, 0.72)),
            streets: /<path data-footpaths /.test(fbTown) && fbTown.includes(`fill="${DUO_GROUND.road}"`) && fbTown.includes(`stroke="${DUO_GROUND.kerb}"`) && new RegExp(`<path data-road-dashes [^>]*fill="${DUO_GROUND.dash}" stroke="#23262c"`).test(fbTown),
            ground: /<g data-busy-ground>/.test(fbTown) && /data-tufts|data-hill|data-bush/.test(fbTown) && /<path data-fences /.test(fbTown),
            neutral: fbTown.includes(`fill="${fbM.town.tone!.shade}"`) && /stroke="#d2952d" stroke-width="0\.09"/.test(fbTown), // the neighbours' faces mixed from the town fill toward the tone's shade, each outlined in the gold
            key: (fbSheet.legend ?? []).some((e) => /^Hills, bushes, grass, fences and animals: illustrative, not surveyed/.test(e.label) && e.swatch.includes('#23262c') && !e.swatch.includes('#3b4f8a'))
              && (fbSheet.legend ?? []).some((e) => e.swatch.includes('data-tier-key') && e.swatch.includes(fbCoral) && e.swatch.includes(fbDeep) && /shaded side in a deeper second colour/.test(e.label)),
            plain: !/data-busy-ground|data-footpaths/.test(fbPlain.figureHtml) && !fbPlain.figureHtml.includes(`fill="${DUO_GROUND.road}"`) && !(fbPlain.legend ?? []).some((e) => /^Hills, bushes/.test(e.label)) && fbPlain.figureHtml.includes(`fill="${fbDeep}"`),
            canary: !/data-busy-ground|data-footpaths/.test(fbCanary) && !fbCanary.includes(`fill="${DUO_GROUND.road}"`),
          };
          check('floors, Flamingo\'s own: its massings\' coral and deep red on its tiers and their busy ground under its town, its neighbours neutral in a gold line; none of the ground under FLAMINGO_GROUND=plain or on Canary\'s', Object.values(fbParts).every(Boolean), Object.keys(fbParts).filter((k) => !fbParts[k]).join(' '));
          // (Z. 2026-12, with a close crop of the town Flamingo's massings drew before the mix, each building a pale top
          // over a stronger wall of a turned hue, lilac over purple, mint over teal, yellow over orange: "ok. in flamengo.
          // make the colours of units inside more funky. use this colour pallete to show unit size - beds". Each kind of
          // apartment takes one pair of that town's colours, floorManner.ts FLAMINGO_KINDS: its floor the lighter, all
          // that stands on it the stronger, its counters too (their teal would read as a one-bedroom's furniture); and
          // that one pair wherever the booklet marks a kind. So the three pins above changed: a two-bedroom's floor was
          // #f5ddb7, a pale cut of Flamingo's sand, the key said "in a deeper shade of the apartment colour, counters
          // teal", and a bench was #4a9d9c. The pairs are pinned here as they were chosen from three ways of dealing
          // them. The town above with a fifth of each kind.)
          {
            type Kind = (typeof UNIT_KINDS)[number];
            const PAIRS: Record<Kind, { floor: string; stood: string }> = { studio: { floor: '#7fb2ee', stood: '#3f73d0' }, one: { floor: '#a6dccf', stood: '#11a9bb' }, two: { floor: '#f6d26b', stood: '#cf7422' },
              three: { floor: '#c4b8ee', stood: '#9773d1' }, four: { floor: '#b5e08f', stood: '#29b783' } };
            const GRID = `grid ${PAIRS.three.stood}`;
            const five = { ...townU, assumptions: { mix: { studio: 0.2, one: 0.2, two: 0.2, three: 0.2, four: 0.2 } } } as unknown as FeasibilityBundle;
            // (a library of the five kinds, each plan furnished as the made-up apartment further down is: a chair at a
            // table, a sofa, a bed, a bench, a bath and a toilet; and the corner type above, furnished so. The plans the
            // checks before this drew hold a table and no more.)
            const Rf = (a: number, b: number, c: number, d: number) => `M${a},${b}L${c},${b}L${c},${d}L${a},${d}Z`, Lf = (a: number, b: number, c: number, d: number) => `M${a},${b}L${c},${d}`;
            const fitAt = (dy: number) => { const pan = [[3.2, 1], [3.57, 1], ...[-60, -30, 0, 30, 60].map((dg) => [3.57 + 0.18 * Math.cos((dg * Math.PI) / 180), 1.18 + 0.18 * Math.sin((dg * Math.PI) / 180)]), [3.57, 1.36], [3.2, 1.36]].map(([x, yy]) => `${x.toFixed(3)},${(yy + dy).toFixed(3)}`);
              const bowl = [[0.4, 6.26], [1.6, 6.26], [1.7, 6.36], [1.7, 6.61], [1.6, 6.71], [0.4, 6.71], [0.3, 6.61], [0.3, 6.36]].map(([x, yy]) => `${x},${+(yy + dy).toFixed(3)}`);
              return `M${pan.join('L')}Z${Rf(2.2, 6.8 + dy, 4, 7.4 + dy)}${Rf(0.2, 6.2 + dy, 1.8, 6.775 + dy)}M${bowl.join('L')}Z`; };
            const furAt = (dy: number) => [Lf(2.9, 4.9 + dy, 3.3, 4.9 + dy), Lf(3.3, 4.9 + dy, 3.3, 5.3 + dy), Lf(3.3, 5.3 + dy, 2.9, 5.3 + dy), Lf(2.9, 5.3 + dy, 2.9, 4.9 + dy), Lf(2.9, 4.95 + dy, 3.3, 4.95 + dy), Rf(2.5, 5.4 + dy, 3.7, 6.2 + dy),
              Rf(0.4, 3.6 + dy, 2.2, 4.5 + dy), Lf(0.4, 3.89 + dy, 2.2, 3.89 + dy), Lf(0.55, 3.89 + dy, 0.55, 4.5 + dy), Lf(2.05, 3.89 + dy, 2.05, 4.5 + dy), Rf(0.4, 1 + dy, 2, 3 + dy), Rf(0.5, 1.1 + dy, 1.15, 1.5 + dy), Rf(1.25, 1.1 + dy, 1.9, 1.5 + dy)].join('');
            const ofKind = (id: string, beds: Kind, w: number, inner: number): LibraryUnit => ({ id, beds, inner, outer: 8, w, d: 8, box: [0, 0, w, 8], aspect: 'single', walls: `M0,0L${w},0L${w},0.2L0,0.2Z M0,7.8L${w},7.8L${w},8L0,8Z`, lines: 'M1,0.2L1,1.1', fit: fitAt(0), fur: furAt(0) });
            const file5 = join(dirG, 'units-of-five.json');
            writeFileSync(file5, JSON.stringify({ source: 'made up', units: [ofKind('K1.0A', 'studio', 4.4, 31), ofKind('K1.1A', 'one', 6, 43), ofKind('K1.2A', 'two', 9, 65), ofKind('K1.3A', 'three', 12, 86), ofKind('K1.4A', 'four', 14.4, 105), { ...turning, fit: fitAt(1.8), fur: furAt(1.8) }] }));
            const page = (m: string | undefined, theme = 'flamingo', libF: string = file5, flat?: string) => floorsOf(deckIn(m, five, theme, libF, flat));
            const planned = page(undefined), slots = page(undefined, 'flamingo', '0'), plain = page('plain'), flat = page(undefined, 'flamingo', file5, 'flat'), flatBare = page(undefined, 'flamingo', '0', 'flat');
            // (the manner asked for by name on other styles' decks)
            const onCanary = page('flamingo', 'canary'), onKingfisher = page('flamingo', 'kingfisher');
            // (a mark of a kind: its floor's colour, its texture's kind and ink, and the colour of what stands on it where the mark shows that)
            type Mark = { u: Kind; floor: string; tex: string; stood?: string };
            const drawnOf = (sl: typeof own): Mark[] => UNIT_KINDS.flatMap((u) => grounds(xg(sl.figureHtml), u).map((m) => ({ u, floor: m[1], tex: m[3] ? `${m[3]} ${m[4]}` : '' })));
            // (a swatch of the key or of the table: a kind's floor, its texture over it, and a block of what stands on it)
            const swatches = (h: string, of: 'key' | 'row'): Mark[] => [...h.matchAll(new RegExp(`<(?:rect|path) data-bed-${of}="(\\w+)"[^>]*? fill="([^"]+)"[^>]*/>(?:<path data-ground-texture="(\\w+)"[^>]* stroke="([^"]+)"[^>]*/>)?(?:<rect data-bed-stood="\\w+"[^>]* fill="([^"]+)")?`, 'g'))]
              .map((m) => ({ u: m[1] as Kind, floor: m[2], tex: m[3] ? `${m[3]} ${m[4]}` : '', ...(m[5] ? { stood: m[5] } : {}) }));
            const keyed = (sl: typeof own) => swatches((sl.legend ?? []).map((e) => e.swatch).join(''), 'key'), tabled = (sl: typeof own) => swatches(`${sl.figureHtml}${sl.textHtml}`, 'row');
            // (a flat sketch's apartments, and the list beside it of its kinds, each by the colour it is drawn in)
            const sketched = (sl: typeof own): Mark[] => [...sl.figureHtml.matchAll(/<rect data-unit="(\w+)"[^>]*? fill="([^"]+)"/g)].map((m) => ({ u: m[1] as Kind, floor: m[2], tex: '' }));
            const listed = (sl: typeof own): Mark[] => [...sl.figureHtml.matchAll(/<div data-bed-count="(\w+)"[^>]*><svg[^>]*><rect [^>]*? fill="([^"]+)"/g)].map((m) => ({ u: m[1] as Kind, floor: m[2], tex: '' }));
            // (what stands in an apartment planned from the library: each plan's solids, by the kind of the floor it stands on, and every colour they are filled with)
            const standing = (sl: typeof own) => { const h = xg(sl.figureHtml), kindOf = new Map([...h.matchAll(/<path data-exploded-unit="(\w+)" data-unit-type="([^"]+)"/g)].map((m) => [m[2], m[1] as Kind]));
              return [...h.matchAll(/<g id="[^"]*-s\d+" data-unit-solid="([^"]*)">([\s\S]*?)(?=<g id="|<\/defs>)/g)].map((m) => ({ u: kindOf.get(m[1]), fills: new Set([...m[2].matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((x) => x[1])) })); };
            const kindsOf = (ms: { u?: Kind }[]) => UNIT_KINDS.filter((u) => ms.some((e) => e.u === u)), all5 = (ms: { u?: Kind }[]) => kindsOf(ms).length === 5;
            const show = (ms: Mark[]) => kindsOf(ms).map((u) => `${u} ${[...new Set(ms.filter((e) => e.u === u).map((e) => `${e.floor}${e.tex ? ` ${e.tex}` : ''}${e.stood ? ` / ${e.stood}` : ''}`))].join(', ')}`).join('; ');
            const pinned = UNIT_KINDS.every((u) => FLAMINGO_KINDS[u].floor === PAIRS[u].floor && FLAMINGO_KINDS[u].stood === PAIRS[u].stood) && Object.keys(FLAMINGO_KINDS).length === 5;
            // (on a floors page: each kind's every floor the lighter colour of its pair, the three-bedroom's alone ruled,
            // in its stronger colour; each plan's furniture in its kind's stronger colour, white where a top is white,
            // and in no other kind's colours, nor the teal its counters were)
            const ownOnly = (x: { u?: Kind; fills: Set<string> }) => !!x.u && x.fills.has(PAIRS[x.u].stood) && x.fills.has('#ffffff') && !x.fills.has('#4a9d9c') && UNIT_KINDS.every((v) => v === x.u || (!x.fills.has(PAIRS[v].stood) && !x.fills.has(PAIRS[v].floor)));
            const floorsRight = (ms: Mark[], ruled = true) => ms.every((e) => e.floor === PAIRS[e.u].floor && e.tex === (ruled && e.u === 'three' ? GRID : ''));
            check('floors, Flamingo\'s kinds: each kind of apartment one pair of colours, pinned: a studio blue, a one-bedroom mint and teal, a two-bedroom yellow and orange, a three-bedroom lilac and purple, a four-bedroom green; on a floors page each kind\'s every floor its pair\'s lighter colour, the three-bedroom\'s alone ruled, in its stronger; the furniture of each plan in its kind\'s stronger colour and no other kind\'s, none of it teal',
              pinned && all5(drawnOf(slots)) && floorsRight(drawnOf(slots)) && all5(drawnOf(planned)) && floorsRight(drawnOf(planned)) && all5(standing(planned)) && standing(planned).every(ownOnly),
              `pinned ${pinned} | slots ${show(drawnOf(slots))} | planned ${show(drawnOf(planned))} | plans of ${kindsOf(standing(planned)).join(' ')}: ${standing(planned).filter((x) => !ownOnly(x)).map((x) => `${x.u} ${[...x.fills].join(' ')}`).join(' | ')}`);
            // (a key's swatch is its drawing: the kinds the drawing holds and no other, each its floor and its texture, and
            // on it a block of the colour its furniture is drawn in; no block where nothing stands, a floor of slots. The
            // table's chips the same, of the kinds its floors hold.)
            const agree = (sl: typeof own, stands: boolean) => { const d = drawnOf(sl), k = keyed(sl), t = tabled(sl), st = standing(sl);
              return k.length >= 2 && k.length === kindsOf(k).length && kindsOf(k).join() === kindsOf(d).join() && kindsOf(t).join() === kindsOf(d).join()
                && [...k, ...t].every((e) => d.filter((x) => x.u === e.u).every((x) => x.floor === e.floor && x.tex === e.tex)
                  && (stands ? !!e.stood && e.stood !== e.floor && st.some((x) => x.u === e.u) && st.every((x) => (x.u === e.u) === x.fills.has(e.stood!)) : e.stood === undefined && st.length === 0)); };
            const agreeing: Record<string, boolean> = { planned: agree(planned, true), slots: agree(slots, false), onCanary: agree(onCanary, true), onKingfisher: agree(onKingfisher, true) };
            check('floors, Flamingo\'s kinds: a key\'s swatch is its drawing\'s colours, and the table\'s chip: the kinds the drawing holds and no other, each its floor and its texture, and on it a block of the colour that kind\'s furniture is drawn in and no other kind\'s; no block on a floor of slots, where nothing stands',
              Object.values(agreeing).every(Boolean), `${Object.keys(agreeing).filter((k) => !agreeing[k]).join(' ')} | planned: drawing ${show(drawnOf(planned))} | key ${show(keyed(planned))} | table ${show(tabled(planned))} | slots: key ${show(keyed(slots))} | table ${show(tabled(slots))}`);
            // (one pair to a kind wherever the booklet marks one: the floors drawing, its key and its table's chips, with
            // plans and as slots; the sketches of flat floors, the list beside each, their key and their table; the drawing
            // named plain; the manner asked for by name on another style's deck; and the pages the checks above drew, the
            // study's own mix on the plain library. The three-bedroom's lines are the manner's: a flat sketch and the
            // plain drawing rule none.)
            const places: [string, Mark[], boolean][] = [
              ['the drawing, planned', drawnOf(planned), true], ['its key', keyed(planned), true], ['its table', tabled(planned), true],
              ['the drawing, slots', drawnOf(slots), true], ['its key', keyed(slots), true], ['its table', tabled(slots), true],
              ['the drawing named plain', drawnOf(plain), false], ['its key', keyed(plain), false], ['its table', tabled(plain), false],
              ['flat sketches', sketched(flat), false], ['the lists beside them', listed(flat), false], ['their key', keyed(flat), false], ['their table', tabled(flat), false],
              ['flat sketches, no plans', sketched(flatBare), false], ['the lists beside them', listed(flatBare), false], ['their key', keyed(flatBare), false], ['their table', tabled(flatBare), false],
              ['the drawing, on Canary by name', drawnOf(onCanary), true], ['its key', keyed(onCanary), true], ['its table', tabled(onCanary), true],
              ['the drawing, on Kingfisher by name', drawnOf(onKingfisher), true], ['its key', keyed(onKingfisher), true], ['its table', tabled(onKingfisher), true],
              ['the drawing, the study\'s mix', drawnOf(styleOwn.flamingo), true], ['its key', keyed(styleOwn.flamingo), true], ['its table', tabled(styleOwn.flamingo), true]];
            const wrong = places.filter(([, ms, ruled]) => ms.length < 2 || !floorsRight(ms, ruled) || ms.some((e) => e.stood !== undefined && e.stood !== PAIRS[e.u].stood));
            const fm5 = floorMannerNamed('flamingo')!, mannerRight = UNIT_KINDS.every((u) => fm5.ground(u).fill === PAIRS[u].floor && fm5.ground(u, true).fill === PAIRS[u].floor && fm5.stand(u)!.block === PAIRS[u].stood);
            const ofFive = [drawnOf(planned), keyed(planned), tabled(planned), drawnOf(slots), keyed(slots), tabled(slots), sketched(flat), listed(flat), sketched(flatBare), listed(flatBare), keyed(flatBare), tabled(flatBare), drawnOf(onCanary), keyed(onCanary), tabled(onCanary)];
            check('floors, Flamingo\'s kinds: one pair to a kind wherever the booklet marks one: the floors drawing, its key and its table, planned and as slots; flat sketches, the list beside each, their key and their table; the drawing named plain; the manner asked for by name on Canary\'s deck and on Kingfisher\'s; and all five kinds in each',
              wrong.length === 0 && mannerRight && /data-floors-flat="1"/.test(flat.figureHtml) && /data-floors-flat="1"/.test(flatBare.figureHtml) && ofFive.every(all5),
              `${wrong.map(([name, ms]) => `${name}: ${show(ms)}`).join(' || ')} | manner ${mannerRight} | kinds: ${ofFive.map((ms) => kindsOf(ms).length).join(' ')}`);
            // (the five told apart, and from what they stand beside: the walls' coral and deep red, the gold round the
            // neighbours, the site's line, and the greys of the page, each as the page draws it: a neighbour's faces, the
            // corridor, the lifts' top. Colour difference as the distance in OKLab (B. Ottosson, 2020), the floors stated
            // here: 0.08 between any two floors and from a floor to the coral, the deep red and the gold; 0.07 between any
            // two of the ten colours and from each to those and the site's line (the orange stands 0.073 from the site's
            // line and 0.080 from the gold, the nearest of all); and 0.06 from a floor to any grey of the page: the mint, as
            // the town had it, is the nearest, to a neighbour's shaded wall and the lifts' top.)
            const lin = (h: string) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
            const oklab = ([r, g, b]: number[]) => { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
              return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
            // (and beside it as a red-green colour-blind reader has them, of either kind: Machado, Oliveira and Fernandes
            // 2009, severity 1, in linear light, kept to the screen's range)
            const EYES: Record<string, number[][]> = { all: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
              protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]] };
            const seen = (h: string, eye: string) => oklab(EYES[eye].map((row) => Math.max(0, Math.min(1, row.reduce((t, c, j) => t + c * lin(h)[j], 0)))));
            const apart = (a: string, b: string, eye = 'all') => Math.hypot(...seen(a, eye).map((v, i) => v - seen(b, eye)[i]));
            type Named = [string, string];
            const nearest = (as: Named[], bs: Named[], eye = 'all') => as.flatMap(([na, a]) => bs.filter(([nb]) => nb !== na).map(([nb, b]) => ({ d: apart(a, b, eye), of: `${na} and ${nb}` }))).sort((p, q) => p.d - q.d)[0];
            // (the ten as the manner draws them, not as they are pinned above: a colour moved in its table is measured where it lands)
            const floors5 = (ks: readonly Kind[] = UNIT_KINDS) => ks.map((u): Named => [`${u}'s floor`, fm5.ground(u).fill]), stood5 = (ks: readonly Kind[] = UNIT_KINDS) => ks.map((u): Named => [`${u}'s furniture`, fm5.stand(u)!.block]), ten = [...floors5(), ...stood5()];
            // (what the page draws them beside, read off the page: its tiers' two colours, the gold and every grey under it, the site's line; the corridor and the lifts' top the manner's)
            const pg = xg(planned.figureHtml), tierFills = [...new Set([...pg.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((m) => [...m[1].matchAll(/<path [^>]*fill="(#[0-9a-f]{6})"\/>/g)].map((x) => x[1])))];
            const GOLD = '#d2952d', SITE_LINE = '#e8705a', townGreys = [...new Set([...pg.matchAll(new RegExp(` fill="(#[0-9a-f]{6})" stroke="${GOLD}"`, 'g'))].map((m) => m[1]))];
            const walls: Named[] = [['the coral wall', '#e8957c'], ['the deep red wall', '#b94e68'], ['the gold', GOLD]], greys: Named[] = [...townGreys.map((c): Named => [`a neighbour's ${c}`, c]), ['the corridor', fm5.plate], ['the lifts\' top', fm5.core]];
            const besideDrawn = tierFills.includes('#e8957c') && tierFills.includes('#b94e68') && townGreys.length >= 2 && pg.includes(`stroke="${SITE_LINE}"`) && pg.includes(`fill="${fm5.plate}"`) && pg.includes(`fill="${fm5.core}"`);
            const nFloors = nearest(floors5(), floors5()), nWalls = nearest(floors5(), walls), nTen = nearest(ten, [...ten, ...walls, ['the site\'s line', SITE_LINE]]), nGreys = nearest(floors5(), greys);
            check('floors, Flamingo\'s kinds: the five told apart and from what they stand beside, as the page draws it: any two floors 0.08 apart in OKLab, a floor 0.08 from the walls\' coral and deep red and the neighbours\' gold; any two of the ten colours 0.07 apart, and each 0.07 from those and from the site\'s line; a floor 0.06 from every grey of the page, a neighbour\'s faces, the corridor and the lifts\' top',
              besideDrawn && nFloors.d >= 0.08 && nWalls.d >= 0.08 && nTen.d >= 0.07 && nGreys.d >= 0.06, `drawn ${besideDrawn}: tiers ${tierFills.join(' ')}, greys ${townGreys.join(' ')} | floors ${nFloors.d.toFixed(3)} ${nFloors.of} | a floor and a wall ${nWalls.d.toFixed(3)} ${nWalls.of} | the ten ${nTen.d.toFixed(3)} ${nTen.of} | a floor and a grey ${nGreys.d.toFixed(3)} ${nGreys.of}`);
            // (red-green colour-blind, as far as this palette allows, and said where not. The three kinds most floors hold,
            // one, two and three bedrooms, stay 0.075 apart by their floors and 0.07 by their furniture, and their floors
            // 0.08 from the walls and the gold. Weak: a four-bedroom's green floor comes to 0.04 of a two-bedroom's yellow;
            // a studio's blue floor to 0.04 of a three-bedroom's lilac, which its grid tells, and its furniture to 0.03 of
            // a three-bedroom's; a four-bedroom's furniture to 0.03 of the coral wall; and the mint floor goes as grey as
            // the lifts' top and a neighbour's shaded wall (0.002 and 0.003 to a red-weak reader; the corridor, paler,
            // stays 0.065 off), told by its teal furniture, which stays 0.15 from every grey, and on a floor of slots, where
            // nothing stands, by the kind written on it alone. No two floors nearer than 0.035 and no two of the ten, nor
            // one and a wall's colour, nearer than 0.03: what is weak is held where it is, and gets no weaker.)
            const most: readonly Kind[] = ['one', 'two', 'three'];
            const weak = ['deutan', 'protan'].map((eye) => ({ eye, most: nearest(floors5(most), floors5(most), eye), mostStood: nearest(stood5(most), stood5(most), eye), mostWalls: nearest(floors5(most), walls, eye),
              floors: nearest(floors5(), floors5(), eye), ten: nearest(ten, [...ten, ...walls], eye), mintStood: nearest(stood5(['one']), greys, eye) }));
            check('floors, Flamingo\'s kinds: to a red-green colour-blind reader, of either kind: one, two and three bedrooms 0.075 apart by their floors and 0.07 by their furniture, their floors 0.08 from the walls and the gold; no two floors of the five nearer than 0.035, the three-bedroom\'s alone ruled; no two of the ten colours, nor one and a wall\'s, nearer than 0.03; a one-bedroom\'s furniture 0.15 from every grey of the page',
              weak.every((w) => w.most.d >= 0.075 && w.mostStood.d >= 0.07 && w.mostWalls.d >= 0.08 && w.floors.d >= 0.035 && w.ten.d >= 0.03 && w.mintStood.d >= 0.15) && fm5.ground('three').texture?.kind === 'grid' && UNIT_KINDS.every((u) => u === 'three' || !fm5.ground(u).texture),
              weak.map((w) => `${w.eye}: ${(['most', 'mostStood', 'mostWalls', 'floors', 'ten', 'mintStood'] as const).map((k) => `${k} ${w[k].d.toFixed(3)} ${w[k].of}`).join(', ')}`).join(' | '));
            // (a word written on a floor reads on it: a slot's kind in the drawing, an apartment's in a flat sketch; WCAG's
            // contrast, 4.5 to 1 or better, on every floor of the five)
            const lum = (h: string) => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
            const contrast = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
            const slotWords = [...xg(slots.figureHtml).matchAll(/<path data-exploded-unit="(\w+)"[^>]*? fill="([^"]+)"[^>]*\/>(?:<path data-ground-texture[^>]*\/>)?<text [^>]*fill="([^"]+)">([^<]*)<\/text>/g)].map((m) => ({ u: m[1] as Kind, on: m[2], ink: m[3], word: m[4] }));
            const flatWords = [...flatBare.figureHtml.matchAll(/<rect data-unit="(\w+)"[^>]*? fill="([^"]+)"[^>]*\/><text data-unit-tag="1"[^>]*fill="([^"]+)">([^<]*)<\/text>/g)].map((m) => ({ u: m[1] as Kind, on: m[2], ink: m[3], word: m[4] }));
            const faint = [...slotWords, ...flatWords].filter((w) => contrast(w.ink, w.on) < 4.5), inkOnFloors = UNIT_KINDS.map((u) => contrast(fm5.ink, fm5.ground(u).fill));
            check('floors, Flamingo\'s kinds: a word on a floor reads on it at 4.5 to 1 or better: a slot\'s kind in the drawing, an apartment\'s in a flat sketch, on every floor of the five, and the drawing\'s ink on each',
              all5(slotWords) && all5(flatWords) && slotWords.every((w) => w.ink === fm5.ink) && faint.length === 0 && inkOnFloors.every((c) => c >= 4.5),
              `${slotWords.length} on slots of ${kindsOf(slotWords).join(' ')}, ${flatWords.length} on sketches of ${kindsOf(flatWords).join(' ')} | faint: ${faint.map((w) => `${w.word} ${w.ink} on ${w.on} ${contrast(w.ink, w.on).toFixed(2)}`).join(', ')} | ink ${fm5.ink}: ${inkOnFloors.map((c) => c.toFixed(2)).join(' ')}`);
          }
          // (Kingfisher's: "for kingfisher use a bit thicker lines and no black. every line there should follow the pallete":
          // every ink of the drawing, its key, its table's chips and its plate one of Kingfisher's own, its template's or its
          // salmon, none of its near-black navy or its greys; and every line, dash and gap half as wide again as the line's)
          const swatchesOf = (sl: typeof own) => (sl.legend ?? []).map((e) => e.swatch).join('');
          // (the scheme's own: the key without the town and the site, which Kingfisher draws as its other 3D views do)
          const schemeSwatchesOf = (sl: typeof own) => (sl.legend ?? []).filter((e) => !e.swatch.includes('data-town-key') && !e.swatch.includes('data-plant-key') && e.label !== 'The site').map((e) => e.swatch).join('');
          const kfSheet = kfOwnToday, kfAll = xg(kfSheet.figureHtml), kf = dropGround(kfAll), kfGround = kfAll.slice(kfAll.indexOf('<g data-exploded-ground="1"')), kfM = floorMannerNamed('kingfisher')!, fillsKf = [...kf.matchAll(/<(?!text\b)[a-z]+\b[^>]* fill="([^"]+)"/g)].map((m) => m[1]);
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
          // (Kingfisher's town in colour on its floors page, KINGFISHER_TOWN, _TREES and _GROUND at their defaults: each
          // building white in a line of its zone's colour, as its massing draws it, a strata scheme's line round it. For a
          // while it was one teal, a review reading a zone's pink or plum as a three- or four-bedroom flat; Z. 2026-12,
          // shown the page in the zones' colours: "this is good. just do the enviroment little less busy". Its trees of a
          // few kinds, its ground planted; the scheme drawn as it was; and the key, as the massing's, one entry to each
          // zone colour the frame shows and none other, naming its zones, and the strata line where one shows. The town
          // above zoned: R3, R4 (a strata scheme), B2 and R2)
          {
            const zonesOf = ['R3', 'R4', 'B2', 'R2'];
            const townZ = { ...townU, context: townU.context.map((cb, i) => ({ ...cb, controls: { zone: zonesOf[i] ?? 'R2' }, ...(i === 1 ? { capacity: { address: '2 STRATA STREET TOWN', mark: 'cross', mature: false } } : {}) })),
              land: [{ propid: 2, address: '2 STRATA STREET TOWN', rings: [lot(20, 30, 46, -44)], areaSqm: 600, kind: 'strata', strata: true, units: 12, owners: 12, mark: 'cross', mature: false, isSite: false, distanceM: 0, landValue: { value: 9000000, year: 2026 } }] } as unknown as FeasibilityBundle;
            const kfDeckZ = deckIn(undefined, townZ, 'kingfisher'), kfNow = floorsOf(kfDeckZ), nowAll = xg(kfNow.figureHtml);
            // (the strata scheme's line in the key as fine as the massing's key draws it, the drawing drawing the line round
            // the scheme the same on both pages: not weighed half as wide again with the floors manner's other lines, which
            // made it a rust box heavier than the zones' swatches, the line round the scheme drawn finer than theirs)
            const strataW = (sl: typeof kfNow | undefined) => / data-kf-strata-key="1"[^>]* stroke-width="([\d.]+)"/.exec((sl?.legend ?? []).map((e) => e.swatch).join(''))?.[1];
            const kfMassZ = kfDeckZ.slides.find((sl) => /_within_controls$/.test(sl.id));
            const nowGround = nowAll.slice(nowAll.indexOf('<g data-exploded-ground="1"'));
            const groups = [...nowGround.matchAll(/<g data-neighbour="1"([^>]*)>([\s\S]*?)<\/g>/g)].map((m) => ({ attrs: m[1], body: m[2], pen: / data-pen="(#[0-9a-f]{6})"/.exec(m[1])?.[1] ?? '', zone: / data-zone="([^"]*)"/.exec(m[1])?.[1] ?? '', strata: / data-strata="1"/.test(m[1]) }));
            const shown = groups.filter((g) => !!g.pen), isGrey = (c: string) => { const n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) <= 12 && c !== '#ffffff'; };
            const groupInks = new Set(groups.flatMap((g) => [...g.body.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6})"/g)].map((m) => m[1])));
            const greys = [...groupInks].filter(isGrey), strataInk = shown.find((g) => g.strata) ? [...shown.find((g) => g.strata)!.body.matchAll(/ fill="none" stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]).find((c) => c !== shown.find((g) => g.strata)!.pen) : undefined;
            // (each building it shows in the pen of its zone, as the massing's town draws it: the pen it is marked with, its zone's)
            const penOfZone: Record<string, string> = { R3: KF_TOWN.r3, R4: KF_TOWN.r4, B2: KF_TOWN.centre, R2: KF_TOWN.r2 };
            const shownPensF = new Set(shown.map((g) => g.pen)), keyedPens = new Set((kfNow.legend ?? []).flatMap((e) => [...e.swatch.matchAll(/data-kf-zone-key="(#[0-9a-f]{6})"/g)].map((m) => m[1])));
            const nowSaid = (kfNow.legend ?? []).map((e) => e.label).join(' | '), nowSwatches = (kfNow.legend ?? []).map((e) => e.swatch).join(''), plantKey = (kfNow.legend ?? []).find((e) => e.swatch.includes('data-plant-key'));
            const townEntry = (kfNow.legend ?? []).find((e) => e.swatch.includes('data-town-key')), townPen = / stroke="(#[0-9a-f]{6})"/.exec(townEntry?.swatch ?? '')?.[1] ?? '';
            const nowParts: Record<string, boolean> = {
              town: shown.length >= 2 && greys.length === 0 && shown.every((g) => penOfZone[g.zone] === g.pen && g.body.includes(`stroke="${g.pen}"`) && [...g.body.matchAll(/ stroke="(#[0-9a-f]{6})"/g)].every((m) => m[1] === g.pen || (g.strata && m[1] === strataInk))) && shownPensF.size >= 2,
              strata: shown.some((g) => g.strata && g.zone === 'R4') && !!strataInk && !isGrey(strataInk) && (kfNow.legend ?? []).some((e) => e.swatch.includes('data-kf-strata-key') && /^Strata scheme/.test(e.label)),
              strataKey: Number(strataW(kfNow)) === KF_STRATA_KEY_MM && (!strataW(kfMassZ) || Number(strataW(kfMassZ)) === KF_STRATA_KEY_MM),
              keyed: keyedPens.size === shownPensF.size && [...shownPensF].every((c) => keyedPens.has(c)) && [...keyedPens].every((c) => shownPensF.has(c))
                && [...shownPensF].every((c) => { const e = (kfNow.legend ?? []).find((x) => x.swatch.includes(`data-kf-zone-key="${c}"`)); return !!e && shown.filter((g) => g.pen === c).every((g) => e.label.includes(g.zone)); }),
              scheme: dropGround(nowAll) === dropGround(xg(floorsOf(deckIn(undefined, townU, 'kingfisher')).figureHtml)),
              trees: / data-tree="(?:broadleaf|columnar|conifer|palm)"/.test(nowGround) && !/<circle [^>]+fill="#ffffff" stroke="#14a05c"/.test(nowGround),
              key: /Neighbours at their heights \([^|]*?\), white, outlined in their zone colour/.test(nowSaid) && !/grey walls|teal/.test(nowSaid) && /Trees \(species illustrative, not surveyed\)/.test(nowSaid)
                && shownPensF.has(townPen) && !/data-town-key="1"[^>]*#e7e7e7/.test(nowSwatches),
              planting: /<path data-plant-(?:shrubs|tufts) /.test(nowGround) === !!plantKey && (!plantKey || /illustrative, not surveyed$/.test(plantKey.label)) };
            check('floors, Kingfisher\'s town in colour: no building round it grey, each white in a line of its zone\'s colour as its massing draws it, a strata scheme\'s line round it; every zone colour it shows keyed, naming its zones, and none other; its trees of a few kinds, its ground planted; the scheme as it was', Object.values(nowParts).every(Boolean),
              `${Object.keys(nowParts).filter((k) => !nowParts[k]).join(' ')} | strata key ${strataW(kfNow)}, massing's ${strataW(kfMassZ)} | grey ${greys.join(' ')} | shown ${shown.map((g) => `${g.zone} ${g.pen}${g.strata ? ' strata' : ''}`).join(', ')} | keyed ${[...keyedPens].join(' ')} | strata ${strataInk} | ${nowSaid}`);
            // (a manner that draws the town in its own inks draws it so in a Kingfisher deck whatever its town: no zone's line
            // round a building, none of Kingfisher's coloured town, its key in its own words)
            const zonePens = [KF_TOWN.r2, KF_TOWN.r3, KF_TOWN.r4, KF_TOWN.centre, KF_TOWN.mixed, KF_TOWN.open, KF_TOWN.other];
            const pensOf = (h: string) => { const g = h.slice(Math.max(0, h.indexOf('<g data-exploded-ground="1"'))); return zonePens.filter((c) => g.includes(`stroke="${c}"`)).length + (g.includes('data-neighbour') ? 100 : 0); };
            const toned = (['print', 'planes', 'line', 'paint', 'flamingo', 'canary'] as const).filter((m) => pensOf(drawn[m].figureHtml) > 0);
            check('floors: in a Kingfisher deck, a manner of its own inks draws no building round the scheme in a zone\'s line or Kingfisher\'s coloured town', toned.length === 0, toned.join(' '));
          }
          // (Z. 2026-12, of these floors: "maybe change the colours of the furniture inside so you can clearly see, what unit
          // type is it inside". A kind's colour is on what stands in its apartment, full, and on its floor, pale: a
          // one-bedroom's was a blue then, on its floor, its dots and its furniture and nowhere else; the print's own
          // blue line and shades were not in the drawing. No seat is red where no three-bedroom is drawn.)
          // (Then, "the interior walls inside the appartments could have colour too. and the kitchen is too black. make it
          // colour too": a kind's colour is on its walls' faces, its kitchens and robes and the shaded side of what
          // stands in its bathroom too, in tones, and `blue` allowed a one-bedroom's. And, of a tier's wall, "this should be yellow
          // too ... ideally the same as on volume sketches": in Canary's own deck its tiers are the two yellows its
          // massing draws the scheme's walls in (cuts of its yellow toward black at first: "that yellow on sides is too
          // dark, too mustard please explore different options"), where `shade` pinned white and grey; named in
          // Kingfisher's deck, as here, the manner keeps those. And, of the town round them, its trees in black line
          // and its traffic and people in grey and red: "also you can keep trees cars and people colourfull on plans
          // page": the town's trees, traffic and people are its massing page's, in that page's colours, a blue car and a
          // blue coat among them. So `blue` is asked of the drawing with those set aside; `trees` asks for the massing
          // page's trees where it pinned a white crown in a black line; and the town is checked after. And, of the
          // kinds' colours, "use orange - dont use blue at all for units", then "just warm colours, yellow, orange, red
          // please": no kind is a blue now, so `blue` allows none in an apartment either; a kind's colour, its floor
          // and its texture's line are asked of CANARY_KINDS and the manner, whatever they are.)
          // (the town's trees, traffic and people as a page draws them: a tree's trunk, its crown and the light on it; a
          // vehicle's inks; a person's colour)
          const TREE = /<line [^>]*stroke="(#[0-9a-f]{6})" stroke-width="0\.25"\/><circle [^>]*? fill="(#[0-9a-f]{6})"[^>]*\/>(?:<circle [^>]*? fill="(#[0-9a-f]{6})"\/>)?/g, CAR = /<g data-vehicle="\w+">([\s\S]*?)<\/g>/g, PERSON = /<path d="[^"]*" fill="(#[0-9a-f]{6})"\/><circle [^>]* r="0\.3" fill="\1"\/>/g;
          const inksIn = (h: string) => [...new Set([...h.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6})"/g)].map((m) => m[1]))];
          const entOf = (h: string) => ({ trees: [...h.matchAll(TREE)].map((m) => `${m[1]} ${m[2]} ${m[3] ?? ''}`), cars: [...h.matchAll(CAR)].map((m) => inksIn(m[1])), people: [...h.matchAll(PERSON)].map((m) => m[1]) });
          const caMass = deckIn(undefined, townU, 'canary').slides.find((sl) => /_within_controls$/.test(sl.id))?.figureHtml ?? '', eM = entOf(caMass);
          const ca = xg(styleOwn.canary.figureHtml), caInks = inksIn(ca.replace(CAR, '').replace(TREE, '').replace(PERSON, ''));
          const CA_KIND: Record<string, string> = CANARY_KINDS, CA_FLOOR: Record<string, string> = Object.fromEntries(Object.entries(CA_KIND).map(([u, c]) => [u, tint(c, 0.22)]));
          const caLine = (u: 'one' | 'two') => floorMannerNamed('canary')!.ground(u).texture!.ink;
          // (all that stands in each kind of apartment the page draws: its walls and its furniture)
          const caStood = [...styleOwn.canary.figureHtml.matchAll(/<g id="unit-[\w-]+" data-unit-solid="t\d+">([\s\S]*?)<\/g><\/g>/g)].map((m) => m[1]);
          // (the scheme's walls on Canary's massing: one in the light, one turned from it)
          const caWalls = new Set([1, -1].map((t) => ruledWall(CANARY_LEMON_WALLS, zoneFill('SP2'), t).fill));
          const tierWalls = (h: string) => [...h.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((m) => [...m[1].matchAll(/<path d="[^"]*" fill="(#[0-9a-f]{6})"\/>/g)].map((x) => x[1]));
          const blueish = caInks.filter((c) => { const n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return b > r + 24 && b > g + 8; });
          const caParts: Record<string, boolean> = { blue: blueish.length === 0, top: / fill="#111111" stroke="#111111"/.test(top(ca)),
            floors: floorsAs(ca, 'canary') && grounds(ca, 'two').every((m) => m[1] === CA_FLOOR.two && m[3] === 'planks' && m[4] === caLine('two')) && (!kinds.includes('one') || grounds(ca, 'one').every((m) => m[1] === CA_FLOOR.one && m[3] === 'dots' && m[4] === caLine('one'))),
            trees: entOf(ca).trees.length >= 2 && entOf(ca).trees.every((t) => eM.trees.includes(t)) && !/<circle [^>]*fill="#ffffff" stroke="#111111" stroke-width="0.1"\/>/.test(ca), shadows: /<g data-cast-shadows="tone" opacity="0.07" fill="#111111">/.test(ca),
            // (the library's own one- and three-bedroom are furnished; the made-up two-bedrooms of this town stand bare.
            // What stands, tables here, is white on a side in a pale tone of its apartment's colour, a one-bedroom's as
            // a three-bedroom's, since "also make the furniture different numbers - it does not has to match the unit
            // colour" and "ok, last time. the original furniture colours"; and no kind's full yellow, amber or orange
            // is on anything in an apartment, nor a shade of a one-bedroom's)
            stood: kinds.includes('one') && caStood.length >= 1 && (['one', 'three'] as const).every((u) => !kinds.includes(u) || caStood.some((g) => g.includes('fill="#ffffff"') && g.includes(`fill="${tint(CA_KIND[u], 0.3)}"`)))
              && (['studio', 'one', 'two'] as const).every((u) => !caStood.some((g) => g.includes(`fill="${CA_KIND[u]}"`))) && !caStood.some((g) => g.includes(`fill="${shadeHex(CA_KIND.one, 0.72)}"`)),
            shade: tierWalls(ca).length >= 2 && caWalls.size === 2 && tierWalls(ca).every((c) => caWalls.has(c)) && tierWalls(xg(drawn.canary.figureHtml)).length >= 2 && tierWalls(xg(drawn.canary.figureHtml)).every((c) => c === '#ffffff' || c === '#cecece') && !/#(?:2733c9|5560c8|8f97cf|b5b9d6|c9cce6|e4e6f4|d9defb)/.test(ca) };
          check('floors, Canary\'s own: the print in black, no blue line, shade or apartment (the town\'s traffic and people aside); the cut walls solid black, its tiers the two yellows of its massing\'s walls in its own deck and white and grey named in another\'s, its shadows laid in black, its trees its massing page\'s; what stands in an apartment white on a side in a pale tone of its kind\'s colour and nothing in it in a kind\'s full yellow or orange, a two-bedroom on a pale floor of its colour boarded in its line, a one-bedroom on one dotted in its line', Object.values(caParts).every(Boolean),
            `${Object.keys(caParts).filter((k) => !caParts[k]).join(' ')} | blue: ${blueish.join(' ')} | trees ${[...new Set(entOf(ca).trees)].join(', ')}; the massing's ${[...new Set(eM.trees)].join(', ')} | tiers ${[...new Set(tierWalls(ca))].join(' ')}, named ${[...new Set(tierWalls(xg(drawn.canary.figureHtml)))].join(' ')} | kinds ${kinds.join(' ')}`);
          // (the town of Canary's own floors page: its buildings pale grey on white, as they were, its lots, kerbs and
          // shadows grey, the site and its street's name in the manner's ink for the site; its trees, its traffic and its
          // people in the colours its massing page draws them in, whatever those are: no colour of them is named here.
          // The tiers standing in the town are the scheme's, set aside)
          {
            const townOf = (h: string) => { const i = h.indexOf('<g data-exploded-ground="1"'); if (i < 0) return ''; let g = h.slice(i, groupEnd(h, i));
              for (const k of [...g.matchAll(/<g data-exploded-in-town="\d+">/g)].map((m) => m.index!).reverse()) g = g.slice(0, k) + g.slice(groupEnd(g, k)); return g; };
            const grey = (c: string) => /^#([0-9a-f]{2})\1\1$/.test(c), strong = (c: string) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return (Math.max(...v) - Math.min(...v)) / (Math.max(...v) || 1) > 0.5; };
            const caTown = townOf(ca), eF = entOf(caTown), rest = caTown.replace(CAR, '').replace(TREE, '').replace(PERSON, ''), siteInk = floorMannerNamed('canary')!.site ?? '';
            const massCars = new Set(eM.cars.flat()), townKey = (styleOwn.canary.legend ?? []).find((e) => e.swatch.includes('data-town-key'));
            const townParts: Record<string, boolean> = {
              trees: eF.trees.length >= 2 && eM.trees.length >= 2 && eF.trees.every((t) => eM.trees.includes(t)) && eF.trees.every((t) => t.split(' ').every((c) => !c || strong(c))),
              traffic: eF.cars.length >= 2 && eF.cars.flat().every((c) => massCars.has(c)) && eF.cars.filter((c) => c.some(strong)).length >= 2,
              people: eF.people.length >= 4 && eF.people.every((c) => eM.people.includes(c)) && new Set(eF.people).size >= 3 && eF.people.filter(strong).length >= 3,
              neighbours: (rest.match(/<path d="[^"]*" fill="#(?!ffffff)([0-9a-f]{2})\1\1"/g) ?? []).length >= 8 && inksIn(rest).every((c) => grey(c) || c === siteInk) && /^<g [^>]*>(?:<defs>[\s\S]*?<\/defs>)?\s*(?:<g [^>]*>\s*)*<path d="[^"]*" fill="#ffffff"\/>/.test(caTown),
              site: !grey(siteInk) && new RegExp(`<path data-site d="[^"]*" fill="none" stroke="${siteInk}"`).test(rest),
              key: !!townKey && inksIn(townKey.swatch).length >= 2 && inksIn(townKey.swatch).every(grey) && /^Neighbours at their heights \(.*\), pale grey; dashed: height not recorded\. Lots and named streets, kerb to kerb\. Trees, traffic and people for scale$/.test(townKey.label),
            };
            check('floors, Canary\'s own: the town\'s trees, traffic and people are in the colours its massing page draws them in, trees, cars and people of several strong colours; its neighbours are still pale grey on a white ground, the site in its own ink, and the key says so',
              Object.values(townParts).every(Boolean), `${Object.keys(townParts).filter((k) => !townParts[k]).join(' ')} | trees ${[...new Set(eF.trees)].join(', ')}; the massing's ${[...new Set(eM.trees)].join(', ')} | ${eF.cars.length} vehicles: ${[...new Set(eF.cars.flat())].join(' ')} | ${eF.people.length} people: ${[...new Set(eF.people)].join(' ')} | the rest ${inksIn(rest).join(' ')} | ${townKey?.label}`);
          }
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
          // (the painting's own sentence of what stands in an apartment was held through Flamingo's deck while the two
          // shared it; Flamingo's is its own now, so the painting's is read off the painting)
          check('floors: the key says it in a manner\'s own words', /Cut walls blue\. Furniture and joinery white, seats red/.test(said(drawn.print)) && /Corridor or gallery warm grey/.test(said(drawn.paint)) && /; paler: height not recorded/.test(said(drawn.paint))
            && /Furniture and joinery in a deeper shade of the apartment colour, counters teal/.test(said(drawn.paint))
            && /Neighbours at their heights \([^|]*?\), dotted grey/.test(said(drawn.line)) && /; dots further apart: height not recorded/.test(said(drawn.line)) && /; dashed: height not recorded/.test(said(own))
            && /Cut walls black\. Furniture and joinery white, seats red, in every apartment\. Kitchens and bathroom fittings white\. Inside walls in paler tones of the apartment colour/.test(said(styleOwn.canary)) && /Corridor or gallery pale grey/.test(said(styleOwn.flamingo)) && /Furniture and joinery in the apartment's stronger colour, beds, baths and tables white/.test(said(styleOwn.flamingo))
            && /Neighbours at their heights \([^|]*?\), grey walls, white roofs, dotted edges/.test(said(kfOwnToday)) && /; dashed: height not recorded/.test(said(kfOwnToday)) && /Cut walls white in a blue line/.test(said(kfOwnToday))
            && /Neighbours at their heights \([^|]*?\), white, outlined in their zone colour/.test(said(styleOwn.kingfisher)) && /Cut walls white in a blue line/.test(said(styleOwn.kingfisher)),
            `line: ${said(drawn.line)} || paint: ${said(drawn.paint)}`);
          const kLn = keyOf(drawn.line), kPa = keyOf(drawn.paint);
          check('floors: in line a kind\'s swatch has a chip in its line, the town\'s two in their dots; painted, the town\'s in its greys with no line', kinds.every((u) => new RegExp(`<rect data-bed-stood="${u}"[^>]* fill="#ffffff" stroke="${lnM.stand(u)!.blockLine}"`).test(kLn))
            && /data-town-key="1"[^>]* stroke="#b9bec9" stroke-width="0.2" stroke-dasharray="0.18,0.42"\/><path [^>]* stroke="#b9bec9" stroke-width="0.2" stroke-dasharray="0.18,1.3"\/>/.test(kLn)
            && /data-town-key="1"[^>]* fill="#e7e3da" stroke="none"[^>]*\/><path [^>]* fill="#f3f0ea" stroke="none"/.test(kPa));
          // (a manner on a line-model style draws the town in its own inks; on flat floors it is not the drawing's, and changes nothing)
          const heronLn = floorsOf(deckIn('line', townU, 'heron'));
          check('floors: on Heron a manner draws the town too, and the key says what it draws', /<g data-exploded-ground="1"[\s\S]*? stroke="#b9bec9"[^>]* stroke-dasharray="0.18,0.42"/.test(heronLn.figureHtml) && /Neighbours at their heights \([^|]*?\), dotted grey/.test(said(heronLn)));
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
          // (the bench by itself in the apartment: among the rest a seat and a sofa take the same colour, and would answer for it)
          const benchOnly: LibraryUnit = { ...furnished, fit: R(4.6, 6.8, 6.4, 7.4), fur: '' }, readAs = (lu: LibraryUnit) => { const got = new Set<string>(); unitSolids(lu, view, { ...UNIT_INKS, blockOf: (kd) => { got.add(String(kd)); return undefined; } }); return [...got].sort().join(' '); };
          const fills5 = (lu: LibraryUnit, u: (typeof UNIT_KINDS)[number]) => new Set([...unitSolids(lu, view, floorMannerNamed('flamingo')!.stand(u)!).matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
          const bench2 = fills5(benchOnly, 'two');
          // (Canary's since Z. 2026-12, "maybe change the colours of the furniture inside so you can clearly see, what unit
          // type is it inside": here a two-bedroom's, so its colour (CANARY_KINDS) and the two shades of it, and no red
          // seat. Then, "the interior walls inside the appartments could have colour too. and the kitchen is too black.
          // make it colour too": its walls' faces, its bench and its bath's shaded side are tones of that colour, where
          // the rest was black, grey or white; black is its line and its walls' cut top, and nothing is grey. Then,
          // "also make the furniture different numbers - it does not has to match the unit colour" and, other colours
          // tried, "ok, last time. the original furniture colours": what stands is white again, its shaded side a pale
          // tone of the apartment's colour, a seat the red on a deep red side, and the apartment's full colour is on
          // nothing in it)
          const caK = CANARY_KINDS.two, caSeat = ['#ff483b', '#c8231a'], caTones = [0.14, 0.42, 0.3].map((t) => tint(caK, t));
          check('floors: in Canary\'s print what stands is white, its shaded side a pale tone of the apartment\'s colour, a seat the red on a deep red side, and the rest pale tones of the colour or the black of its line and its cut walls, none grey and none the apartment\'s full colour; in Flamingo\'s painting a bench its apartment\'s stronger colour and none teal, a bath\'s bowl in grey, all outlined in its navy; in Kingfisher\'s line nothing filled and all in its kind\'s line',
            caSeat.every((c) => ca2.fills.has(c)) && ca2.fills.has(tint(caK, 0.3)) && ca2.fills.has('#ffffff') && !ca2.fills.has(caK) && ca2.strokes.has('#111111') && [...ca2.fills, ...ca2.strokes].every((c) => c === 'none' || c === '#111111' || c === '#ffffff' || caSeat.includes(c) || caTones.includes(c))
            && readAs(benchOnly) === 'joinery' && bench2.has('#cf7422') && !fl2.fills.has('#4a9d9c') && fl2.strokes.has('#bdb8af') && fl2.strokes.has('#3b4f8a') && !fl2.strokes.has('#111111') && [...kf2.fills].every((c) => c === '#ffffff') && kf2.strokes.has('#e39a6f'),
            `canary ${[...ca2.fills, ...ca2.strokes].join(' ')} | flamingo ${[...fl2.fills].join(' ')} / ${[...fl2.strokes].join(' ')} | its bench, read as ${readAs(benchOnly)}: ${[...bench2].join(' ')}`);
          // (Flamingo's kinds, each on the made-up apartment: what stands in it in its pair's stronger colour, a seat, a
          // sofa, a bench and a robe alike, its counters no longer a teal of their own (Z. 2026-12: "make the colours of
          // units inside more funky. use this colour pallete to show unit size - beds"); a bed, a bath, a toilet and a
          // table white on top, a bed's sides a cut of its kind's colour; and nothing of another kind's pair)
          const flKinds = UNIT_KINDS.map((u) => { const st = floorMannerNamed('flamingo')!.stand(u)!, S = FLAMINGO_KINDS[u].stood, all = fills5(furnished, u), bench = fills5(benchOnly, u);
            return { u, ok: st.block === S && ['chair', 'stool', 'sofa', 'armchair', 'joinery', 'robe', 'console'].every((kd) => st.blockOf?.(kd)?.top === S) && ['bed', 'bath', 'basin', 'toilet', 'table', 'side'].every((kd) => st.blockOf?.(kd)?.top === '#ffffff')
              && st.blockOf?.('bed')?.shade === shadeHex(S, 0.76) && all.has(S) && all.has('#ffffff') && bench.has(S) && !all.has('#4a9d9c')
              && UNIT_KINDS.every((v) => v === u || (!all.has(FLAMINGO_KINDS[v].stood) && !all.has(FLAMINGO_KINDS[v].floor))), bench: [...bench].join(' ') }; });
          check('floors, Flamingo\'s kinds: in each kind of apartment a seat, a sofa, a bench, a robe and a counter stand in its pair\'s stronger colour, none in a teal of its own nor in another kind\'s colour; a bed, a bath, a basin, a toilet and a table white on top, a bed\'s sides a cut of its kind\'s colour',
            readAs(benchOnly) === 'joinery' && flKinds.every((k) => k.ok), `bench read as ${readAs(benchOnly)} | ${flKinds.filter((k) => !k.ok).map((k) => `${k.u}: bench ${k.bench}`).join(' | ')}`);
          const of = (m: string, u: 'one' | 'two' | 'three' = 'two') => floorMannerNamed(m)!.stand(u)!;
          // (Canary's, thing by thing. A bed, a table, a seat and a bedside table took the apartment's colour, and a
          // kitchen bench, a robe and a television's bench a middle tone of it; then Z. 2026-12, "also make the
          // furniture different numbers - it does not has to match the unit colour", and, other colours tried, "ok, last
          // time. the original furniture colours". So, whatever the apartment: a chair, a stool, a sofa and an armchair
          // are the red, their side to the light with their top and their side turned from it the deep red, as the
          // print first drew them; a bed, a table, a bedside table, a television's bench, a kitchen bench, a robe, a
          // basin, a bath and a toilet white, their shaded side a pale tone of the apartment's colour and not a grey
          // or the black a bench's was, since "the kitchen is too black. make it colour too"; the walls' faces pale
          // tones, since "the interior walls inside the appartments could have colour too". The print it is cut from
          // keeps its own: white walls, a white bench on a side in its line, a seat its red.)
          {
            const CK = { one: CANARY_KINDS.one, two: CANARY_KINDS.two, three: CANARY_KINDS.three }, topOf = (m: string, u: 'one' | 'two' | 'three', k: string) => of(m, u).blockOf?.(k as never)?.top ?? of(m, u).block;
            const seats = ['chair', 'stool', 'sofa', 'armchair'], white = ['bed', 'table', 'side', 'console', 'block', 'joinery', 'robe', 'basin', 'bath', 'toilet'], RED = '#ff483b', DEEP = '#c8231a';
            const sides = (m: string, u: 'one' | 'two' | 'three', k: string) => { const bk = of(m, u).blockOf?.(k as never); return bk ? `${bk.top} ${bk.lit} ${bk.shade}` : 'none'; };
            const grey = (c: string) => /^#(\w{2})\1\1$/.test(c) && c !== '#ffffff';
            check('floors: in Canary\'s print a seat is the red in whichever apartment it stands, a sofa and an armchair as a chair and a stool, its side turned from the light the deep red; a bed, a table, a bedside table, a television\'s bench, a kitchen bench, a robe and a bathroom\'s things white, shaded in a pale tone of the apartment\'s colour, and the walls\' faces pale tones of it; nothing black or grey but its line and its cut walls; the print it is cut from keeps white, a bench\'s side in its line and its own red seat',
              (['one', 'two', 'three'] as const).every((u) => seats.every((k) => sides('canary', u, k) === `${RED} ${RED} ${DEEP}`)
                && white.every((k) => sides('canary', u, k) === `#ffffff #ffffff ${tint(CK[u], 0.3)}`) && of('canary', u).block === '#ffffff' && of('canary', u).blockShade === tint(CK[u], 0.3)
                && of('canary', u).wall === tint(CK[u], 0.14) && of('canary', u).shade === tint(CK[u], 0.42) && of('canary', u).cut === '#111111' && of('canary', u).line === '#111111'
                && ![of('canary', u).wall, of('canary', u).shade, of('canary', u).blockShade, ...[...seats, ...white].flatMap((k) => sides('canary', u, k).split(' '))].some(grey))
              && new Set(Object.values(CK)).size === 3 && sides('print', 'two', 'sofa') === '#f0412e #f0412e #bf2c1c' && topOf('print', 'two', 'chair') === '#f0412e' && topOf('print', 'two', 'bed') === '#ffffff' && of('print').block === '#ffffff'
              && of('print').wall === '#ffffff' && of('print').shade === '#b5b9d6' && sides('print', 'two', 'joinery') === '#ffffff #8f97cf #2733c9' && sides('print', 'two', 'bath') === 'none',
              (['one', 'two', 'three'] as const).map((u) => `${u}: walls ${of('canary', u).wall} ${of('canary', u).shade}; ${['sofa', 'chair', 'bed', 'table', 'joinery', 'bath'].map((k) => `${k} ${sides('canary', u, k)}`).join('; ')}`).join(' | ') + ` | print: ${sides('print', 'two', 'joinery')}`);
          }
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
        check('floors: the key says the outer wall is open where the types are', (gf.legend ?? []).some((e) => /data-skin-key/.test(e.swatch) && new RegExp(`window glazed above a ${UNIT_SILL_M} m sill, unglazed loggia with solid balustrade`).test(e.label)));
        // (a type in this page's markup: its place in this set)
        const libG = withEnv('UNIT_LIBRARY', file, () => unitLibrary()), tkG = (uid: string) => `t${(libG?.units.findIndex((u) => u.id === uid) ?? -1) + 1}`;
        check('floors: no apartment of a typical floor is an adaptable type, and the page does not speak of them or give a type\'s number', new RegExp(`data-unit-type="${tkG('G1.2A')}"`).test(gf.figureHtml) && tkG('G1.2D') !== 't0' && !new RegExp(`data-unit-(?:type|symbol|solid|stood)="${tkG('G1.2D')}"`).test(gf.figureHtml)
          && !/G1\.\d[A-Z]|T1\.\d[A-Z]/.test(gf.figureHtml + gf.textHtml)
          && !/adaptable|librar|\boffice\b/i.test(`${gf.narrative} ${gf.sources} ${(gf.legend ?? []).map((e) => e.label).join(' ')} ${gf.figureHtml.replace(/<[^>]*>/g, ' ')}`));
        const turned = [...gf.figureHtml.matchAll(new RegExp(`data-unit-type="${tkG('G1.2C')}" d="([^"]+)"`, 'g'))];
        check('floors: a corner type drawn round a corridor\'s end stands where the corridor\'s end is its row\'s to turn, its ground short of the corridor', turned.length >= 1 && turned.length <= 2 && turned.every((m) => m[1].split('L').length === 6), `${turned.length} set`);
        check('floors: the site stands among its lots and streets, its street named, and the key says so', /<g data-exploded-ground="1" data-exploded-town="\d+">/.test(gf.figureHtml)
          && (gf.legend ?? []).some((e) => /data-town-key/.test(e.swatch) && !/stroke-dasharray/.test(e.swatch) && /^Neighbours at their heights \(.*\), grey\. Lots and named streets, kerb to kerb\. Trees, traffic and people for scale$/.test(e.label))
          && /data-exploded-street="1"/.test(gf.figureHtml), `${count(gf.figureHtml, /data-exploded-street="1"/g)} street names`);
        // (the key keys a dashed building, its height not recorded, only where the page draws one: a review found
        // the dashed swatch and its words on a page all of whose buildings had their heights)
        const dashedTown = { ...town, context: [...town.context, { rings: [lot(12, 12, 44, 70)], known: false }] } as unknown as FeasibilityBundle;
        const df = withEnv('UNIT_LIBRARY', file, () => renderFeasibilityDeck(dashedTown, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
        check('floors: the key keys a building dashed, its height not recorded, only where one is drawn', (df.legend ?? []).some((e) => /data-town-key/.test(e.swatch) && /stroke-dasharray/.test(e.swatch) && !/fill="#ffffff"[^>]*stroke-dasharray/.test(e.swatch)
          && /^Neighbours at their heights \(.*\), grey; dashed: height not recorded\. Lots and named streets, kerb to kerb\. Trees, traffic and people for scale$/.test(e.label)), (df.legend ?? []).find((e) => /data-town-key/.test(e.swatch))?.label);
        // (a street is named on any piece of it in view, the longest first: one whose longest piece cannot take its
        // name, here because it lies on the site, is named on a shorter piece that can. A review found a street the
        // site fronts unnamed, its longest piece behind the town's buildings)
        const way = (x: number, y: number, x2: number, y2: number) => ({ coords: [[x0 + x * dLon, y0 + y * dLat], [x0 + x2 * dLon, y0 + y2 * dLat]], name: 'CROSS LANE', hierarchy: 5 });
        const streetsOf = (roads: unknown[]) => { const sl = withEnv('UNIT_LIBRARY', file, () => renderFeasibilityDeck({ ...town, roads: [...town.roads, ...roads] } as unknown as FeasibilityBundle, meta2, { theme: 'canary' })).slides.find((s2) => /_within_controls_floors$/.test(s2.id))!; return count(sl.figureHtml, /data-exploded-street="1"[^>]*>CROSS LN</g); };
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
    // (a library none of whose types fits a floor leaves it the diagram it was)
    const dir = mkdtempSync(join(tmpdir(), 'unit-library-'));
    try {
      const deepOnly = join(dir, 'units.json');
      writeFileSync(deepOnly, JSON.stringify({ source: 'made up', units: [{ id: 'T7.2A', beds: 'two', inner: 150, outer: 0, w: 9, d: 30, box: [0, 0, 9, 30], aspect: 'single', walls: 'M0,0L9,0L9,0.2L0,0.2Z', lines: '', fit: '', fur: '' }] }));
      const df = withEnv('UNIT_LIBRARY', deepOnly, () => renderFeasibilityDeck(site, meta2, { theme: 'canary' })).slides.find((sl) => /_within_controls_floors$/.test(sl.id))!;
      check('library floors: a library with no type that fits leaves the floors the diagram', !/data-floor-library|data-unit-type/.test(df.figureHtml) && new RegExp(`data-exploded-unit="two"[^>]*? fill="${CANARY_KINDS.two}"`).test(df.figureHtml) && /^A diagram of how each plate could be planned/.test(df.sources ?? ''));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  // Z. 2026-12: "is it possible to do shadow analysis for all scenarios? very similarly like loriini makes?", then "the
  // shadow diagram should look different - you presented option with hatches without blue fill - I like that one more
  // than the current one. there will be one shadow analysis for all options together". A path's own shadow page is
  // gone: the one shadow page compares every path, each hatched in its ink, none solid, and holds what a path's page
  // tested, a row a path: the ground it adds shadow to at 9 am, 12 pm and 3 pm, the lots it shades, those it takes
  // below the neighbours' hours of sun, and ADG 3B-2's mark.
  // Then, of Canary's (the deck these checks read): "the shadow analysis and sun eye view for canary could be
  // different. colourfull withoth hatches like that". So Canary's page is flat colour, each path's shadow its colour
  // with no hatch and no pale blue under it; what was asked of the hatch is asked below of Flamingo's and
  // Kingfisher's page, which keep it, as it was asked here.
  // And of those colours, the dark inks of a hatch laid flat: "canary is too dark. use different colours for shadow
  // and sun eye", then "ideally some from the pallete we have". So a path's shadow, its chip and its swatch are its
  // colour, light (pathLook's fill), and its line round them the darker tone of that colour (its ink).
  const analysis = d.slides.find((sl) => /_shadow_compliance$/.test(sl.id));
  const aHtml = analysis?.figureHtml ?? '';
  const paths = ids.filter((i) => !/_(feasibility|land|floors|shadow_compliance|sun_eye_views|solar_analysis|controls_and_assumptions)$/.test(i) && !/_stands_today$/.test(i)).length;
  check('shadow compliance: one spread for every path, after the paths, before the sun eye views, the solar analysis and the controls, no key at the foot', !!analysis && paths >= 2 && ids.indexOf(analysis.id) === ids.length - 4 && analysis.title === 'Shadow compliance'
    && !(analysis.legend ?? []).length && !analysis.narrative, ids.slice(-5).join(' '));
  const aCells = [...aHtml.matchAll(/<svg class="abs" data-shadow-hour="\d"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  const keys = [...aHtml.matchAll(/data-shadow-key="(\w+)"/g)].map((m) => m[1]);
  const aAll = /<svg class="abs" data-shadow-hour="all"[\s\S]*?<\/svg>/.exec(aHtml)?.[0] ?? '';
  check('shadow compliance: what it says under the heading, its table and its legend over the right page, no cell of words', /data-shadow-says="2"[^>]*>Of the \d+ options, /.test(aHtml)
    && /data-shadow-band="1"[\s\S]*data-shadow-adds="1"[\s\S]*data-shadow-legend="1"[\s\S]*Legend[\s\S]*Existing neighbouring buildings/.test(aHtml) && !/data-shadow-first/.test(aHtml));
  check('shadow compliance: a path a row of its legend, then eight plans: an hour each from 9 am to 3 pm, and the day laid together', keys.length === paths && keys[0] === 'within_controls' && aCells.length === 7 && !!aAll
    && [...aHtml.matchAll(/<svg class="abs" data-shadow-hour="(\w+)"/g)].map((m) => m[1]).join(',') === '0,1,2,3,4,5,6,all'
    && ['9 am', '12 pm', '3 pm', '9 am – 3 pm'].every((w) => aHtml.includes(`data-shadow-strip="${w}"`)), `${keys.join(' ')}; ${aCells.length} plans`);
  // (the paths' inks, as the style gives them: render/feasibilitySheet.ts pathLook)
  const idOfKey = (k: string) => k.replace(/_(\w)/g, (_, ch: string) => ch.toUpperCase()) as ComparedId;
  const lookOfKey = (theme: 'canary' | 'flamingo' | 'kingfisher', k: string) => withTemplate(templateFor('feasibility', theme), () => pathLook(idOfKey(k)));
  // (Canary: the hours of what stands laid together in grey, and over them, flat, the ground each path adds shadow to
  // at any hour, in its colour: under the multiplied greys a colour is a darker one at every step, no longer the path's)
  check('shadow compliance, Canary: on the last plan the hours of what stands laid together in grey, each path\'s added shadow through the day flat in its colour over them, a line round how far it reaches',
    keys.every((k) => new RegExp(`<g data-shadow-day="${k}"><path d="[^"]+" fill="${lookOfKey('canary', k).fill}" fill-rule="evenodd"/></g>`, 'i').test(aAll) && new RegExp(`data-shadow-reach="${k}"[^>]*stroke="${lookOfKey('canary', k).ink}"[^>]*stroke-dasharray=`, 'i').test(aAll))
    && (aAll.match(/data-shadow-layer="existing"/g) ?? []).length === 7 && aAll.lastIndexOf('data-shadow-layer="existing"') < aAll.indexOf('data-shadow-day=')
    && !/<pattern\b|fill="url\(/.test(aAll) && !/data-shadow-day="\w+"[^>]*(?:opacity|mix-blend)/.test(aAll) && aAll.lastIndexOf('data-shadow-day=') < aAll.indexOf('data-shadow-reach='));
  // (short enough for two lines of the 58 mm they are set in: at 128 letters they ran to a third, onto the page's foot)
  {
    const words = /data-shadow-strip="9 am – 3 pm"[\s\S]{0,900}>(all hours overlaid: [^<]*)</.exec(aHtml)?.[1] ?? '';
    check('shadow compliance, Canary: under the last plan, what its grey, its colour and its line are, in 110 letters at most', words === 'all hours overlaid: darker grey is longer in shade; colour is shadow an option adds; a line marks its reach' && words.length <= 110, `${words.length}: ${words}`);
  }
  check('shadow compliance: every path a row on every plan, laid under what stands, each outlined by its whole shadow', aCells.every((c) => keys.every((k) => new RegExp(`data-shadow-row="${k}"`).test(c) && new RegExp(`data-shadow-reach="${k}"`).test(c))
    && c.lastIndexOf('data-shadow-row=') < c.indexOf('data-shadow-ground="existing"')));
  check('shadow compliance: the site in its chain line on every plan, the plans one scale, said in the key; every roof white in a fine line', aCells.every((c) => /data-site="1"[^>]*stroke-dasharray=/.test(c) && /data-shadow-roof="1"/.test(c))
    && /plans 1:[\d ]+, north up/i.test(aHtml));
  {
    const bluish = (h: string) => { const [r, , bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2) || '0', 16)); return bl - r > 25; };
    const rowsOf = (c: string) => [...c.matchAll(/<g data-shadow-row="(\w+)">([\s\S]*?)<\/g>/g)];
    const first = aCells[0] ?? '';
    const inks = [...first.matchAll(/data-shadow-reach="\w+" d="[^"]*" fill="none" stroke="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase());
    const lead = /data-shadow-reach="within_controls" d="[^"]*" fill="none" stroke="(#[0-9a-fA-F]{6})"/.exec(first)?.[1] ?? '';
    const pale = new Set(aCells.flatMap((c) => rowsOf(c).map((r) => /^<path d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(r[2])?.[1])));
    // Canary: each path's shadow its colour, flat. No hatch on the page, no pale blue under a shadow; its line still
    // dashed round it, in dashes of its own and the darker tone of its colour; the legend's swatch and the table's
    // chip the same solid colour
    const inkOfKey = new Map(keys.map((k) => [k, lookOfKey('canary', k).ink.toLowerCase()]));
    const colOfKey = new Map(keys.map((k) => [k, lookOfKey('canary', k).fill!.toLowerCase()]));
    check('shadow compliance, Canary: every path\'s shadow its colour, flat, on every plan: no hatch, no pale blue under it; a colour a path, its line\'s ink not its colour, the controls\' in a deep blue',
      aCells.every((c) => rowsOf(c).length === paths && rowsOf(c).every((r) => new RegExp(`^<path d="[^"]+" fill="${colOfKey.get(r[1])}" fill-rule="evenodd"/>$`, 'i').test(r[2])))
      && new Set(colOfKey.values()).size === paths && keys.every((k) => colOfKey.get(k) !== inkOfKey.get(k))
      && pale.size === paths && new Set(inks).size === inks.length && inks.length === paths && bluish(lead) && !/<pattern\b|fill="url\(/.test(aHtml) && !aHtml.toLowerCase().includes(`fill="${withTemplate(templateFor('feasibility', 'canary'), () => deckFamilies().blue.light).toLowerCase()}"`),
      `${inks.join(' ')}; ${[...pale].join(' ')}; ${(aHtml.match(/<pattern\b/g) ?? []).length} patterns`);
    {
      const dashes = keys.map((k) => new RegExp(`data-shadow-reach="${k}" d="[^"]*" fill="none" stroke="${inkOfKey.get(k)}" stroke-width="0\\.3" stroke-dasharray="([\\d.,]+)"`, 'i').exec(first)?.[1]);
      check('shadow compliance, Canary: each path\'s line still dashed round its whole shadow, in its ink and in dashes of its own', dashes.every((ds, i) => ds === pathDash(lookOfKey('canary', keys[i]).dash)) && new Set(dashes).size === paths, dashes.join(' | '));
    }
    check('shadow compliance, Canary: what stands in flat neutral greys, the neighbours\' lighter than what is on the site; every roof white in a black line',
      aCells.every((c) => new RegExp(`data-shadow-ground="existing" d="[^"]+" fill="${SHADOW_FLAT.existing}"`).test(c) && /data-shadow-roof="1" d="[^"]+" fill="none" stroke="#111111"/.test(c))
      && [SHADOW_FLAT.existing, SHADOW_FLAT.onSite].every((g) => new Set([1, 3, 5].map((i) => g.slice(i, i + 2))).size === 1) && parseInt(SHADOW_FLAT.existing.slice(1, 3), 16) > parseInt(SHADOW_FLAT.onSite.slice(1, 3), 16) + 40);
    {
      const legendHtml = /data-shadow-legend="1"[\s\S]*/.exec(aHtml)?.[0] ?? '', tableHtml = /data-shadow-adds="1"([\s\S]*?)<\/table>/.exec(aHtml)?.[1] ?? '';
      const nameOf: Record<string, string> = { within_controls: 'Within the controls', reshaped: 'Reshaped to comply', affordable_bonus: 'Affordable housing bonus', envelope_to_height: 'Envelope to the height', tod: 'TOD controls', low_mid_rise: 'Low and mid-rise housing', rebuilt_as_stands: 'Rebuilt as it stands' };
      check('shadow compliance, Canary: the legend\'s swatch a block of the path\'s colour with its dashed line, the table\'s chip the same solid colour', keys.every((k) => {
        const ink = inkOfKey.get(k)!, col = colOfKey.get(k)!, lk = lookOfKey('canary', k);
        return new RegExp(`stroke="${ink}" stroke-width="0\\.3" stroke-dasharray="${pathDash(lk.dash, 0.7)}"/><rect data-shadow-key="${k}"[^>]*fill="${col}"/>`, 'i').test(legendHtml)
          && new RegExp(`<span style="[^"]*background:${col}[^"]*"></span>${nameOf[k]}</td>`, 'i').test(tableHtml);
      }), keys.join(' '));
    }
    check('shadow compliance, Canary: the note says colour, and the page says hatch nowhere', /An option's colour is ground outside its footprint that only it shades\. A dashed line marks how far its shadow reaches\. Smaller shadows lie over larger ones\./.test(aHtml) && !/hatch/i.test(aHtml.replace(/<[^>]*>/g, ' ')));
    // The hatch, where it is kept: what this check asked of the page above it asks of Flamingo's and Kingfisher's, as strictly
    for (const theme of ['flamingo', 'kingfisher'] as const) {
      const hHtml = renderFeasibilityDeck(site, meta2, { theme }).slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? '';
      const hCells = [...hHtml.matchAll(/<svg class="abs" data-shadow-hour="\d"[\s\S]*?<\/svg>/g)].map((m) => m[0]), hAll = /<svg class="abs" data-shadow-hour="all"[\s\S]*?<\/svg>/.exec(hHtml)?.[0] ?? '';
      const hKeys = [...hHtml.matchAll(/data-shadow-key="(\w+)"/g)].map((m) => m[1]);
      const hInks = [...(hCells[0] ?? '').matchAll(/data-shadow-reach="\w+" d="[^"]*" fill="none" stroke="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase());
      const hLead = /data-shadow-reach="within_controls" d="[^"]*" fill="none" stroke="(#[0-9a-fA-F]{6})"/.exec(hCells[0] ?? '')?.[1] ?? '';
      const hPale = new Set(hCells.flatMap((c) => rowsOf(c).map((r) => /^<path d="[^"]+" fill="(#[0-9a-f]{6})"/.exec(r[2])?.[1])));
      check(`shadow compliance, ${theme}: every path hatched in the ink of its outline over one pale fill, none solid; an ink a path, the controls' in a deep blue`, hKeys.length === paths && hCells.length === 7 && hCells.every((c) => rowsOf(c).length === paths && rowsOf(c).every((r) => /fill="url\(#shadow-all-\d+-h\d+\)"/.test(r[2])))
        && hPale.size === 1 && new Set(hInks).size === hInks.length && hInks.length === paths && bluish(hLead)
        && (hHtml.match(/<pattern id="legend-hatch-/g) ?? []).length === paths && hInks.every((ink) => !hPale.has(ink)), `${hInks.join(' ')}; ${[...hPale].join(' ')}`);
      check(`shadow compliance, ${theme}: on the last plan each path's shadow through the day, a line round how far it reaches, over the hours of what stands laid together`, hKeys.every((k) => new RegExp(`data-shadow-day="${k}"`).test(hAll) && new RegExp(`data-shadow-reach="${k}"`).test(hAll))
        && (hAll.match(/data-shadow-layer="existing"/g) ?? []).length === 7 && hAll.lastIndexOf('data-shadow-day=') < hAll.indexOf('data-shadow-layer="existing"'));
      check(`shadow compliance, ${theme}: the note says hatch, the lines in one dash`, /An option's coloured hatch is ground outside its footprint that only it shades\./.test(hHtml) && hKeys.every((k) => new RegExp(`data-shadow-reach="${k}"[^>]*stroke-dasharray="1\\.7,0\\.9"`).test(hCells[0] ?? '')));
    }
  }
  {
    const table = /data-shadow-adds="1"([\s\S]*?)<\/table>/.exec(aHtml)?.[1] ?? '';
    const body = [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? '').matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    const named = body.filter((r) => /Within the controls<\/td>/.test(r));
    check('shadow compliance: its table, a row a path: the ground it adds shadow to at 9 am, 12 pm and 3 pm, the lots it shades, those below the neighbours\' hours, its mark', /<th>New shadow, m²<\/th><th class="r">9 am<\/th><th class="r">12 pm<\/th><th class="r">3 pm<\/th><th>Shades<\/th><th class="r">Below \d+ h<\/th>/.test(table)
      && body.length >= paths && named.length === 1 && (named[0].match(/<td/g) ?? []).length === 7 && /<td class="r">(?:[\d,]+|none)<\/td>/.test(named[0]) && /<svg/.test(named[0])
      && /Below \d+[\s\u00a0]h: lots it leaves with under \d+ hours of sun/.test(aHtml) && /Shades: lots, heritage items and parks it adds shadow to/.test(aHtml), body.map((r) => r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).join(' | '));
  }
  {
    const without = withEnv('FEASIBILITY_SHADOW_COMPARE', '0', () => renderFeasibilityDeck(site, meta2, { theme: 'canary' }));
    check('shadow compliance: it can be left out', !without.slides.some((sl) => /_shadow_compliance$/.test(sl.id)) && without.slides.length === d.slides.length - 1);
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
  // every massing of the deck was a white model, a path's own spread too: no zone's colour in 3D (Z. 2026-11: "for the
  // isometry probably don't show the zoning in 3D, just white neighbour buildings"). Z. 2026-12: "the roof should not
  // be white": a path's own spread is in colour again; its white model is still to be had.
  const closeWhite = whiteModel(() => deck(close)).slides.find((sl) => sl.id === '03_within_controls')!, closeSpread = deck(close).slides.find((sl) => sl.id === '03_within_controls')!;
  const whiteNeighbour = /fill="#ffffff" fill-rule="evenodd" stroke="#8f8f8f" stroke-width="0\.12"/;
  check('the white model of a path\'s own spread, still to be had: the neighbours white', whiteNeighbour.test(closeWhite.figureHtml)
    && !(closeWhite.legend ?? []).some((e) => /zone/i.test(e.label))
    && (closeWhite.legend ?? []).some((e) => /Neighbours in white at their heights/.test(e.label)));
  // (in Flamingo, the default, each pale grey in a gold line since 2026-12; in its zone's colour with FLAMINGO_TOWN=zones)
  const closeZoned = withEnv('FLAMINGO_TOWN', 'zones', () => deck(close)).slides.find((sl) => sl.id === '03_within_controls')!;
  check('a path\'s own spread in colour: no neighbour white, the key says what colour each is in', [closeSpread, closeZoned].every((sl) => !whiteNeighbour.test(sl.figureHtml) && !(sl.legend ?? []).some((e) => /Neighbours in white/.test(e.label)))
    && (closeSpread.legend ?? []).some((e) => /^Neighbours at their heights \([^)]*\), pale grey, outlined in gold(?:; paler and dashed where not recorded)?$/.test(e.label))
    && (closeZoned.legend ?? []).some((e) => /^Neighbours at their heights .*coloured by zone; dashed where not recorded$/.test(e.label)),
    [closeSpread, closeZoned].map((sl) => (sl.legend ?? []).map((e) => e.label).join(' | ')).join(' || '));
  check('separation: a building nearer than the separation is short, and the table says so', !!r3f && r3f.ok === false && /1 facing building within 24 m: 1 short/.test(r3f.proposed?.join(' ') ?? ''), JSON.stringify(r3f));
  // (its plan page gone, the path's spread, where it has no floors page, marks the criterion: Z. 2026-12, "there is no
  // reason for plan view when we have isometric plans done i thing")
  const closeComp = deck(close).slides.find((sl) => /_within_controls(?:_floors)?$/.test(sl.id) && /ADG 3F-1 separation/.test(sl.figureHtml))!;
  check('separation: a page still marks the criterion, short', !!closeComp && /<td>ADG 3F-1 separation<\/td>(?:.(?!<\/tr>))*1 short today/.test(closeComp.figureHtml), closeComp?.id);
  check('separation: no building near, nothing short', feasibilityRows(bundle).find((r) => r.label === '3F. VISUAL PRIVACY')?.ok === true);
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
  check('sun: the CSV states it', /4A\. SOLAR ACCESS/.test(feasibilityCsv(bundle)) && /of units with 2 h mid-winter sun/.test(feasibilityCsv(bundle)));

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
  check('no envelope: the narrative says why', /maps no height of building and no floor space ratio for the site/.test(bareDeck.slides[0].narrative ?? ''));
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
    /The LEP maps no height of building and no floor space ratio for the site/.test(zDeck.slides[0].narrative ?? '') && /DCP/.test(zDeck.slides[0].narrative ?? ''), zDeck.slides[0].narrative);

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
    /allows 3 storeys/.test(nSay) && /6 m side/.test(nSay) && /no floor plate/.test(nSay) && !/no room for a storey/.test(nSay), nSay);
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
  // (its floors page where it has floors to draw; here its separations on its spread)
  check('TOD: its spread, its separations on it, and a row of the shadow page', todIds.some((x) => /_tod$/.test(x)) && todIds.some((x) => /_shadow_compliance$/.test(x))
    && (todIds.some((x) => /_tod_floors$/.test(x)) || /ADG 3F-1 separation/.test(todDeck.slides.find((sl) => /_tod$/.test(sl.id))?.figureHtml ?? ''))
    && /TOD controls<\/td>/.test(todDeck.slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? ''), todIds.join(','));
  const todSpread = todDeck.slides.find((sl) => /_tod$/.test(sl.id))!;
  // Where two paths build the same envelope, the shadow plans show only the one laid last: the page says which covers
  // the other, as the sun eye page does (TOD's hatch was looked for on the plans, and was not there)
  {
    const twinB: FeasibilityBundle = { ...todB, controls: { zoneCode: 'R3', maxHeightM: 22, fsr: 0.5, heritage: [] } };
    const twinShade = deck(twinB).slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? '';
    check('shadow compliance: two paths of the same envelope, the page names both and says it is drawn once', /TOD controls and Envelope to the height have the same envelope, drawn once in the[\s\u00a0]plans\./.test(twinShade)
      && !/same envelope/.test(todDeck.slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? ''), /[^.>]*same envelope[^.]*\./.exec(twinShade)?.[0] ?? 'nothing said');
    // Canary, in flat colour: the one shadow can be one colour only, the later path's; the line round it takes each
    // path's dashes in turn, each in its ink, and the page says which colour is which
    {
      const cShade = renderFeasibilityDeck(twinB, meta, { theme: 'canary' }).slides.find((sl) => /_shadow_compliance$/.test(sl.id))?.figureHtml ?? '';
      const looks = withTemplate(templateFor('feasibility', 'canary'), () => [pathLook('tod'), pathLook('envelopeToHeight')]);
      const plan = /<svg class="abs" data-shadow-hour="0"[\s\S]*?<\/svg>/.exec(cShade)?.[0] ?? '';
      const reach = (k: string) => new RegExp(`data-shadow-reach="${k}" d="([^"]*)" fill="none" stroke="(#[0-9a-fA-F]{6})" stroke-width="0\\.3" stroke-dasharray="([\\d.,]+)"`).exec(plan);
      const rT = reach('tod'), rE = reach('envelope_to_height');
      const rowsAt = [...plan.matchAll(/<g data-shadow-row="(\w+)"><path d="([^"]+)" fill="(#[0-9a-f]{6})"/gi)].map((m) => ({ key: m[1], d: m[2], fill: m[3].toLowerCase() }));
      const tRow = rowsAt.find((r) => r.key === 'tod'), eRow = rowsAt.find((r) => r.key === 'envelope_to_height');
      check('shadow compliance, Canary: two paths of the same envelope cast one shadow, the later path\'s colour over the other\'s', !!tRow && !!eRow && tRow.d === eRow.d && rowsAt.indexOf(tRow) < rowsAt.indexOf(eRow) && tRow.fill === looks[0].fill!.toLowerCase() && eRow.fill === looks[1].fill!.toLowerCase() && tRow.fill !== eRow.fill,
        rowsAt.map((r) => `${r.key} ${r.fill}`).join(' '));
      check('shadow compliance, Canary: their one line takes each path\'s dashes in turn, each in its ink', !!rT && !!rE && rT[1] === rE[1] && rT[2].toLowerCase() === looks[0].ink.toLowerCase() && rE[2].toLowerCase() === looks[1].ink.toLowerCase()
        && rT[3] === outlineDash(looks, 0) && rE[3] === outlineDash(looks, 1) && rT[3] !== rE[3] && rE[3].startsWith('0,'), `${rT?.[3]} | ${rE?.[3]}`);
      check('shadow compliance, Canary: the page says the two are drawn once, and which colour is which', /TOD controls and Envelope to the height have the same envelope, drawn once in the[\s\u00a0]plans: the[\s\u00a0]shadow in the colour of Envelope to the height, its[\s\u00a0]line in both[\s\u00a0]colours\./.test(cShade),
        /[^.>]*same envelope[^.]*\./.exec(cShade)?.[0] ?? 'nothing said');
    }
  }
  check('TOD: the spread holds it to the TOD\'s height, ratio, lot width and affordable housing', /22m \(TOD\)/.test(todSpread.figureHtml) && /2\.50:1 \(TOD\)/.test(todSpread.figureHtml) && /Lot width \(TOD\)/.test(todSpread.figureHtml) && /Affordable housing \(TOD\)/.test(todSpread.figureHtml));
  check('TOD: the controls table says what the SEPP permits', feasibilityRows(todB, todS).some((r) => r.label === 'TRANSPORT ORIENTED DEVELOPMENT' && /residential flat buildings to 22 m/.test((r.controls ?? []).join(' '))));
  // Page 01 has a sentence for every path the deck draws. It was cut at the brief's 430 characters, every sentence after
  // the one that crossed it dropped, and Lidcombe's page lost its TOD controls, its bonus and its envelope when the
  // sentence on what stands grew (" of floor area"). An R4 lot at Lidcombe's controls in a TOD area, a house on it,
  // draws five paths, as Lidcombe does; an R2 lot by a town centre, two storeys standing on it, draws what is rebuilt
  // to it and the low and mid-rise housing, as Maroubra does (whose page said nothing of what is rebuilt).
  {
    const SAYS: Record<string, RegExp> = {
      withinControls: /Within the controls, the site fits [^.]*\.|R2 permits no residential flat building[^.]*\./, rebuiltAsStands: /Kept, or rebuilt on the same footprint and storeys, the existing buildings? (?:has|have) about [\d,]+ m²[^.]*\./,
      reshaped: /Reshaped into feasible footprints to meet ADG solar access[^.]*\./, tod: /The Housing SEPP's TOD controls allow [\d,]+ m²[^.]*\./, lowMidRise: /Under the Housing SEPP's low and mid-rise housing controls[^.]*\./,
      affordableBonus: /The affordable housing bonus adds [\d,]+ m²[^.]*\./, envelopeToHeight: /Built to the full height, the envelope holds [\d,]+ m²[^.]*\./,
    };
    const house = [[151.20005, -33.89995], [151.20018, -33.89995], [151.20018, -33.89985], [151.20005, -33.89985], [151.20005, -33.89995]];
    const lidLike: FeasibilityBundle = { ...todB, controls: { zoneCode: 'R4', maxHeightM: 29, fsr: 2.2, heritage: [] }, existing: [{ footprintSqm: 150, heightM: 4.9, rings: [house] }] };
    const marLike: FeasibilityBundle = { ...bundle, controls: { zoneCode: 'R2', maxHeightM: 9.5, fsr: 0.5, heritage: [] }, existing: [{ footprintSqm: 1060, heightM: 9.2, rings: [inner] }], lmrCentre: { name: 'Maroubra Junction town centre', distanceM: 20 } };
    for (const [name, bb, want] of [['TOD', lidLike, 'withinControls,reshaped,tod,affordableBonus,envelopeToHeight'], ['R2', marLike, 'rebuiltAsStands,withinControls,lowMidRise']] as const) {
      const ids = scenarioRows(bb, feasibilityStudy(bb)).map((r) => r.id).filter((id) => id !== 'standsToday');
      const said = deck(bb).slides[0].narrative ?? '';
      const unsaid = ids.filter((id) => !SAYS[id]?.test(said));
      check(`page 01 (${name}): a sentence for every path the deck draws, each once`, ids.join(',') === want && unsaid.length === 0 && ids.every((id) => (said.match(new RegExp(SAYS[id].source, 'g')) ?? []).length === 1),
        `${ids.join(',')}; unsaid ${unsaid.join(',') || 'none'} | ${said}`);
    }
  }
  // Where the LEP is already more generous, the SEPP lifts nothing: no path, the table says so.
  const richB: FeasibilityBundle = { ...todB, controls: { zoneCode: 'R4', maxHeightM: 30, fsr: 3, heritage: [] } };
  const richS = feasibilityStudy(richB);
  check('TOD: an LEP more generous than the SEPP stands, and no TOD path', !richS.todY && !scenarioRows(richB, richS).some((r) => r.id === 'tod') && /already match or exceed/.test(feasibilityRows(richB, richS).find((r) => r.label === 'TRANSPORT ORIENTED DEVELOPMENT')?.controls?.join(' ') ?? ''));
  // In Ku-ring-gai's Killara precinct the alternative replaced the SEPP's TOD: its maps are the LEP's, named as such.
  const krgB: FeasibilityBundle = { ...bundle, existing: [], policyAtSite: [], station: { name: 'KILLARA RAILWAY STATION', distanceM: 287 },
    controls: { zoneCode: 'R4', maxHeightM: 18.5, fsr: 1.3, lgaName: 'KU-RING-GAI', epiName: 'Ku-ring-gai Local Environmental Plan 2015', heritage: [] } };
  const krgS = feasibilityStudy(krgB), krgDeck = deck(krgB);
  check('Ku-ring-gai: the alternative TOD read, no TOD path', krgS.tod?.regime === 'alternative' && krgS.tod.name === 'Killara' && !krgS.todY, JSON.stringify(krgS.tod));
  const krgRow = feasibilityRows(krgB, krgS).find((r) => r.label === 'STATION PRECINCT, ALTERNATIVE TOD');
  check('Ku-ring-gai: the controls table names the alternative, when it began, and what it does not read', !!krgRow && /Ku-ring-gai's Killara station precinct/.test(krgRow.controls!.join(' ')) && /14 November 2025/.test(krgRow.controls!.join(' '))
    && /affordable housing/.test(krgRow.controls!.join(' ')) && /13 June 2025/.test(krgRow.controls!.join(' ')), JSON.stringify(krgRow));
  // (the floor area criterion that named the alternative stood on a path's solar access page, gone since Z. 2026-12:
  // "solar analysis - that one will be rearanged"; the spread's sources still name it)
  check('Ku-ring-gai: the spread\'s sources say the LEP\'s are the alternative\'s', /Ku-ring-gai's alternative TOD controls, in force from 14 November 2025/.test(krgDeck.slides.find((sl) => /_within_controls$/.test(sl.id))!.sources ?? ''));
  // Beyond the precinct, or in another council, none of this.
  check('Ku-ring-gai: 900 m out, no precinct', feasibilityStudy({ ...krgB, station: { name: 'KILLARA RAILWAY STATION', distanceM: 900 } }).tod === undefined);
}

// ---- Flamingo's massings and floors pages in one mix of colours --------------------------------------------------
// Z. 2026-12, of the massing pages beside the floors page: "in feasibility. the images should have same shading i
// think. so the colouring on that one should look probably more like the exploded isomery plans. can you make them look
// the same by colour?", then "espetially unite colour of outline in fesibility. maybe show both option. so we can
// decide". Shown both, the floors page's colours on the left and the massings' on the right: "can we took the colours
// from right images - just to keep surorunding buildings with grey, as they are on the image left. i like the yellow
// outline better on the images on right." So both pages draw the scheme in the massings' coral and its deep red, in
// their dark line, on their ground; the neighbours in the floors page's pale grey, each outlined in the massings'
// gold; and the keys draw what the drawings do. No switch: it is how Flamingo's feasibility draws its town in 3D.
{
  const m = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), d = 1 / 110574;
  const box = (x: number, y: number, w: number, h: number) => [[151.2 + x * m, -33.9 + y * d], [151.2 + (x + w) * m, -33.9 + y * d], [151.2 + (x + w) * m, -33.9 + (y + h) * d], [151.2 + x * m, -33.9 + (y + h) * d], [151.2 + x * m, -33.9 + y * d]];
  // (the scenarios' 40 × 50 m lot, what stands on it drawn, and three buildings round it: two of a recorded height, one
  // not, the one east of it a strata scheme's, its land on the land page)
  const ringLL = [[151.2, -33.9], [151.20043, -33.9], [151.20043, -33.89955], [151.2, -33.89955], [151.2, -33.9]];
  const parcel = (o: object) => ({ propid: 1, address: '2 EAST STREET TOWN', rings: [box(40, 0, 16, 40)], areaSqm: 640, kind: 'strata', strata: true, units: 12, owners: 12, mark: 'cross', mature: false, isSite: false, distanceM: 0, landValue: { value: 2100000, year: 2026 }, ...o });
  const town = {
    address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true,
    siteAreaSqm: 2000, controls: { zoneCode: 'R4', maxHeightM: 22, fsr: 1.5, heritage: [] },
    siteRing: ringLL, frontages: ['TEST ST', null, null, null], roads: [], buildingsSource: 'none', policyAtSite: [],
    existing: [{ footprintSqm: 900, heightM: 37.2, rings: [box(8, 10, 24, 30)] }],
    land: [parcel({ propid: 9, address: '1 SITE STREET TOWN', rings: [ringLL], isSite: true, areaSqm: 2000, kind: 'single', strata: false, units: 1, owners: 1, mark: 'tick' }), parcel({})],
    context: [{ rings: [box(42, 5, 10, 25)], heightM: 6.2, known: true, capacity: { address: '2 EAST STREET TOWN', mark: 'cross', mature: false } }, { rings: [box(-30, 10, 14, 14)], heightM: 9, known: true }, { rings: [box(5, 58, 12, 10)], known: false }],
  } as unknown as FeasibilityBundle;
  const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
  // (the style's own floors manner, not the plain one the checks above draw in; `env`, switches set for the one render)
  const run = (theme = 'flamingo', env: Record<string, string> = {}, b: FeasibilityBundle = town) => {
    const sink: AuditSink = { drawings: [], floors: [] }, set: [string, string | undefined][] = Object.entries({ FEASIBILITY_FLOORS_MANNER: undefined, ...env });
    const draw = set.reduce<() => ReturnType<typeof renderFeasibilityDeck>>((f, [k, v]) => () => withEnv(k, v, f), () => withAudit(sink, () => renderFeasibilityDeck(b, meta, { theme })));
    return { deck: draw(), sink };
  };
  const uniq = (xs: string[]) => [...new Set(xs)].sort();
  const attrs = (s: string, a: string) => uniq([...s.matchAll(new RegExp(` ${a}="(#[0-9a-f]{6})"`, 'g'))].map((x) => x[1]));
  const drawnOf = (sink: AuditSink, id: string, pick: (it: AuditItem) => boolean) => sink.drawings.filter((dr) => dr.id === id).flatMap((dr) => dr.items.filter(pick).map((it) => it.drawn ?? '')).join('');
  const nbOf = (it: AuditItem) => it.kind === 'prisms' && !it.built, builtOf = (it: AuditItem) => it.kind === 'prisms' && it.built, tierOf = (it: AuditItem) => it.kind === 'insert';
  // (a neighbour's faces, roof and outline as drawn, its outline in metres as drawn on both pages; its dashed faces)
  const nbFaces = (s: string) => attrs(s, 'fill'), nbLines = (s: string) => uniq([...s.matchAll(/<path [^>]*stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/g)].map((x) => `${x[1]} ${x[2]}`));
  const nbDashed = (s: string) => uniq([...s.matchAll(/<path [^>]*?fill="(#[0-9a-f]{6})"[^>]*? stroke-dasharray=/g)].map((x) => x[1]));
  // (the scheme's walls: a massing's faces that are not its roof, a floors' tier's walls; and the lines round them, not
  // a storey's rules: a massing's every path's stroke, a tier's walls' and its top's)
  const massWalls = (s: string) => uniq([...s.matchAll(/<path d="[^"]*" fill="(#[0-9a-f]{6})" stroke=/g)].map((x) => x[1]));
  const massLines = (s: string) => uniq([...s.matchAll(/<path [^>]*stroke="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
  const tierWalls = (s: string) => uniq([...s.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/<path d="[^"]*" fill="(#[0-9a-f]{6})"\/>/g)].map((x) => x[1])));
  const tierLines = (s: string) => uniq([...s.matchAll(/<path data-exploded-(?:wall|floor|roof)="[^"]*"[^>]*? stroke="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
  const tierRules = (s: string) => uniq([...s.matchAll(/<path data-exploded-rule="1"[^>]* stroke="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
  const keyOf = (sl: { legend?: { swatch: string; label: string }[] } | undefined, re: RegExp) => (sl?.legend ?? []).find((e) => re.test(e.label));
  const slideOf = (dk: ReturnType<typeof renderFeasibilityDeck>, re: RegExp) => dk.slides.find((sl) => re.test(sl.id));
  const order = (sink: AuditSink) => sink.drawings.map((dr) => `${dr.id}:${dr.items.map((it) => `${it.kind}${it.kind === 'prisms' ? `${it.built ? 'b' : 'n'}${it.nb}` : ''}`).join(',')}`).join('\n');
  // (which way each wall of the scheme is turned on the paper, and its colour: a wall is the face with an upright edge,
  // its level edges falling to the right where it is turned to the paper's left and rising where it is turned to its
  // right; in a key, the half or the face left of the swatch's middle, or right of it. The colours of each side, so a
  // drawing or a key lit from the wrong side, its two colours swapped, does not pass as the same two colours)
  const ptsOf = (d: string): number[][] => {
    const out: number[][] = [];
    for (const [, op, args] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/gi)) {
      const n = (args.match(/-?[\d.]+/g) ?? []).map(Number), at = out[out.length - 1] ?? [0, 0];
      if (/[ML]/i.test(op)) for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]]);
      else if (/H/i.test(op)) out.push([n[0], at[1]]);
      else if (/V/i.test(op)) out.push([at[0], n[0]]);
    }
    return out;
  };
  const upright = (q: number[][]) => q.some((a, i) => { const b = q[(i + 1) % q.length]; return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) > 1e-6; });
  const fallOf = (q: number[][]): 'L' | 'R' | null => {
    for (const [i, a] of q.entries()) { const b = q[(i + 1) % q.length], dx = b[0] - a[0]; if (Math.abs(dx) > 1e-6 && Math.abs((b[1] - a[1]) / dx) > 1e-3) return (b[1] - a[1]) / dx > 0 ? 'L' : 'R'; }
    return null;
  };
  type Faced = { L: string[]; R: string[] };
  const faced = (walls: [number[][], string][], side: (q: number[][]) => 'L' | 'R' | null): Faced => {
    const f: Faced = { L: [], R: [] };
    for (const [q, fill] of walls) { const sd = upright(q) ? side(q) : null; if (sd) f[sd].push(fill); }
    return { L: uniq(f.L), R: uniq(f.R) };
  };
  const facedStr = (f: Faced) => `left ${f.L.join(' ') || '-'} / right ${f.R.join(' ') || '-'}`;
  // (a massing's faces, its roof aside; a floors' tier's walls; a key's faces or halves, by the middle of its swatch)
  const massFaced = (s: string) => faced([...s.matchAll(/<path d="([^"]*)" fill="(#[0-9a-f]{6})" stroke=/g)].map((x) => [ptsOf(x[1]), x[2]]), fallOf);
  const tierFaced = (s: string) => faced([...s.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/<path d="([^"]*)" fill="(#[0-9a-f]{6})"\/>/g)].map((x): [number[][], string] => [ptsOf(x[1]), x[2]])), fallOf);
  const keyFaced = (sw: string) => faced([...sw.matchAll(/<(?:path|polygon)\b[^>]*? (?:d|points)="([^"]*)"[^>]*? fill="(#[0-9a-f]{6})"/g)].map((x): [number[][], string] => [/[A-Z]/i.test(x[1]) ? ptsOf(x[1]) : ptsOf(`M${x[1]}`), x[2]]),
    (q) => { const cx = q.reduce((t, p) => t + p[0], 0) / q.length; return cx < 2.5 ? 'L' : 'R'; });
  // (the colours asked for: the massings' coral and its deep red in their dark line; the gold, 0.09 m as drawn; the
  // floors manner's own town for the grey, its roof lifted as the model lifts a roof, its walls toward its shade)
  const CORAL = '#e8957c', DEEP = '#b94e68', DARK = '#23262c', GOLD = '#d2952d', GOLD_LINE = `${GOLD} 0.09`;
  const greyT = floorMannerNamed('flamingo')!.town, grey = greyT.fill!, greyShade = greyT.tone!.shade!, pale = greyT.tone!.unknown!.fill!;
  const roofs = { known: axoShade(grey, 1.3).toLowerCase(), faint: axoShade(pale, 1.3).toLowerCase() };
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const within = (c: string, lo: string, hi: string) => rgb(c).every((v, i) => v >= rgb(lo)[i] && v <= rgb(hi)[i]);
  const { deck, sink } = run();
  const pages = { standing: drawnOf(sink, 'standing', nbOf), massing: drawnOf(sink, 'reshaped', nbOf), floors: drawnOf(sink, 'reshaped-x-town', nbOf) };
  const pageNames = Object.keys(pages), nbF = Object.values(pages).map(nbFaces), nbL = Object.values(pages).map(nbLines), nbD = Object.values(pages).map(nbDashed);
  const perPage = (xs: string[][]) => pageNames.map((p, i) => `${p} ${xs[i].join(' ')}`).join(' | ');
  check('mix: the neighbours the same greys on what stands, the massing and the floors: the floors page\'s pale grey under a lighter roof, each wall between it and its shade, no colour of a place',
    grey === '#eceae4' && nbF[0].length >= 3 && nbF.every((f) => f.join() === nbF[0].join()) && nbF[0].includes(roofs.known) && nbF[0].includes(roofs.faint)
      && nbF[0].filter((c) => c !== roofs.known && c !== roofs.faint).every((c) => within(c, greyShade, pale)) && nbF[0].some((c) => c !== roofs.known && c !== roofs.faint),
    `${perPage(nbF)} | grey ${grey}, its shade ${greyShade}, roofs ${roofs.known} ${roofs.faint}`);
  check('mix: every neighbour outlined in the gold, 0.09 m as drawn, on what stands, the massing and the floors', nbL.every((l) => l.join() === GOLD_LINE), perPage(nbL));
  check('mix: the neighbour with no height recorded paler and dashed on every page, the others whole', nbD[0].includes(roofs.faint) && !nbD[0].includes(roofs.known) && nbD.every((f) => f.join() === nbD[0].join()), perPage(nbD));
  const mass = drawnOf(sink, 'reshaped', builtOf), floors = drawnOf(sink, 'reshaped-x-town', tierOf), stands = drawnOf(sink, 'standing', builtOf);
  check('mix: the scheme\'s walls the coral and its deep red on its massing and on its floors\' tiers', massWalls(mass).join() === [DEEP, CORAL].join() && tierWalls(floors).join() === [DEEP, CORAL].join(), `massing ${massWalls(mass).join(' ')} | floors ${tierWalls(floors).join(' ')}`);
  const lines = { massing: massLines(mass), stands: massLines(stands), floors: tierLines(floors) };
  check('mix: one dark outline round the scheme, on its massing, its floors and what stands, not the neighbours\' gold', Object.values(lines).every((l) => l.join() === DARK), Object.entries(lines).map(([k, v]) => `${k} ${v.join(' ')}`).join(' | '));
  // (and one width, 0.2 m as drawn: the massing's edges, and the floors' tiers', their widths on paper over the floors
  // drawing's scale. The firmer outline round what is built on the massing aside: the floors page draws none)
  const kOf = (sk: AuditSink, id: string) => sk.drawings.find((dr) => dr.id === id)?.k ?? NaN;
  const faceW = (s: string) => uniq([...s.matchAll(/<path [^>]*?fill="#[0-9a-f]{6}"[^>]*? stroke="#[0-9a-f]{6}" stroke-width="([\d.]+)"/g)].map((x) => x[1])).map(Number);
  const tierW = (s: string) => uniq([...s.matchAll(/<path data-exploded-(?:wall|floor|roof)="[^"]*"[^>]*? stroke="#[0-9a-f]{6}" stroke-width="([\d.]+)"/g)].map((x) => x[1])).map(Number);
  const widths = { massing: faceW(mass), stands: faceW(stands), floors: tierW(floors).map((v) => v / kOf(sink, 'reshaped-x-town')) };
  check('mix: the scheme\'s and what stands\' outline one width as drawn on both pages, 0.2 m', Object.values(widths).every((v) => v.length === 1 && Math.abs(v[0] - 0.2) < 0.005),
    `m as drawn: ${Object.entries(widths).map(([kk, v]) => `${kk} ${v.map((x) => x.toFixed(3)).join(' ')}`).join(' | ')}`);
  // (each wall on the side of the paper it is turned to: lit as the massing lights what is built, from the viewer's
  // right, the wall turned to the paper's left in the deep red, on the floors too)
  const mF = massFaced(mass), fF = tierFaced(floors), sF = massFaced(stands);
  check('mix: the wall turned to the paper\'s left the deep red, the one turned to its right the coral, on the massing and the floors', facedStr(mF) === `left ${DEEP} / right ${CORAL}` && facedStr(fF) === facedStr(mF), `massing ${facedStr(mF)} | floors ${facedStr(fF)}`);
  // (the keys: a massing's swatch in what its drawing draws of the scheme, in its outline, each face on the side the
  // drawing turns it to; the floors' tier swatch too, its storeys' rules as drawn; what stands keyed in what is drawn)
  const mSl = slideOf(deck, /^\d+_reshaped$/), fSl = slideOf(deck, /^\d+_reshaped_floors$/), sSl = slideOf(deck, /_stands_today$/);
  // (what is asked under a separation's figure, "min 12 m": in the figures' own ink wherever it lies, as the manner
  // writes it over a building of the town. Off one the manner writes it in a softer grey, nearly as dark as the deep
  // red: over a wall turned from the light it did not read, Maroubra's under its 15.3 m. Two are drawn here, one over a
  // building of the town and one off it)
  const askedOf = (sl: typeof fSl) => [...(sl?.figureHtml ?? '').matchAll(/<text data-exploded-asked="1"[^>]*? fill="(#[0-9a-f]{6})"/g)].map((x) => x[1]);
  const fmOwn = floorMannerNamed('flamingo')!;
  check('mix: what is asked under a figure of the floors in the figures\' own ink wherever it lies, not the softer grey that is as dark as the deep red wall',
    askedOf(fSl).length >= 2 && uniq(askedOf(fSl)).join() === fmOwn.asked.onTown && fmOwn.asked.off !== fmOwn.asked.onTown && fmOwn.asked.onTown === fmOwn.ink, `asked ${askedOf(fSl).join(' ')} | figures ${fmOwn.ink}, the softer grey ${fmOwn.asked.off}`);
  // (and a figure that lies whole on the deep red wall of a tier, with what is asked under it, is written in white:
  // a review found Maroubra's 15.3 m and its min 12 m weak there, the figures' ink 2.2 to 1 on that wall. A lot with no
  // street and one neighbour. South of it, the side the deep red wall is turned to, its separation is drawn at the
  // height of the cut: before the east end of the wall it lies on the wall; further west it runs past the wall's end,
  // over the ground. East of it, it lies on the coral wall, which the figures' ink reads on. A figure is read where its
  // letters are set, the middle of its baseline)
  {
    type Fig = { text: string; fill: string; on: string };
    const inRing = (p: number[], q: number[][]) => q.reduce((odd, a, i) => { const b = q[(i + 1) % q.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) ? !odd : odd; }, false);
    const page = (nb: number[][], theme = 'flamingo') => {
      const fig = slideOf(run(theme, {}, { ...town, frontages: [null, null, null, null], context: [{ rings: [nb], heightM: 12, known: true }] } as FeasibilityBundle).deck, /^\d+_reshaped_floors$/)?.figureHtml ?? '';
      const walls = [...fig.matchAll(/<g data-exploded-tier="\d+">([\s\S]*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/<path d="([^"]*)" fill="(#[0-9a-f]{6})"\/>/g)].map((w) => ({ ring: ptsOf(w[1]), fill: w[2] })));
      const figs = [...fig.matchAll(/<text data-exploded-(?:lying|asked)="1" transform="matrix\(([^)]*)\)" y="([-\d.]+)"[^>]*? fill="(#[0-9a-f]{6})">([^<]*)</g)].map((x) => {
        const m = x[1].split(' ').map(Number), yy = +x[2], at = [m[4] + m[2] * yy, m[5] + m[3] * yy];
        return { text: x[4].replace(/ /g, ' '), fill: x[3], at, on: walls.find((w) => inRing(at, w.ring))?.fill ?? '' };
      });
      // (the separation: what is asked, "min 12 m", and the figure it is written under, the one nearest it)
      const asked = figs.find((f) => /^min /.test(f.text)), near = (f: typeof figs[0]) => (asked ? Math.hypot(f.at[0] - asked.at[0], f.at[1] - asked.at[1]) : 0);
      const sep: Fig[] = asked ? [figs.filter((f) => f !== asked).sort((f, g) => near(f) - near(g))[0], asked] : [], rest: Fig[] = figs.filter((f) => !sep.includes(f));
      return { sep, rest, said: figs.map((f) => `${f.text} ${f.fill}${f.on ? ` on ${f.on}` : ''}`).join(', ') };
    };
    const south = box(26, -22, 14, 14), red = page(south), off = page(box(14, -22, 14, 14)), coral = page(box(48, 2, 14, 14)), others = ['canary', 'kingfisher', 'heron'].map((t) => page(south, t)), ink = fmOwn.ink;
    check('mix: a figure and what is asked under it written in white where they lie on a tier\'s deep red wall; in the figures\' ink on its coral wall and off it; no white figure in another style',
      red.sep.length === 2 && red.sep.every((f) => f.on === DEEP && f.fill === '#ffffff') && red.rest.length >= 2 && red.rest.every((f) => f.on !== DEEP && f.fill === ink)
      && off.sep.length === 2 && [...off.sep, ...off.rest].every((f) => f.on !== DEEP && f.fill === ink) && off.sep.every((f) => !f.on)
      && coral.sep.length === 2 && coral.sep.every((f) => f.on === CORAL) && [...coral.sep, ...coral.rest].every((f) => f.fill === ink)
      && others.every((o) => o.sep.length === 2 && [...o.sep, ...o.rest].every((f) => f.fill !== '#ffffff')),
      `before the deep red wall: ${red.said} | past its end: ${off.said} | before the coral wall: ${coral.said} | other styles: ${others.map((o) => o.said).join(' / ')}`);
  }
  const mKey = keyOf(mSl, /^Indicative massing, residential/), fKey = keyOf(fSl, /^Tier of the scheme/), sKey = keyOf(sSl, /^Existing buildings on site/);
  const mKF = keyFaced(mKey?.swatch ?? ''), fKF = keyFaced(fKey?.swatch ?? ''), sKF = keyFaced(sKey?.swatch ?? '');
  check('mix: the massing\'s key in the colours its drawing draws the scheme in, outlined as it is, each face on the side the drawing turns it to', !!mKey && attrs(mKey.swatch, 'fill').join() === attrs(mass, 'fill').join()
    && attrs(mKey.swatch, 'stroke').join() === DARK && facedStr(mKF) === facedStr(mF), `drawn ${attrs(mass, 'fill').join(' ')}, ${facedStr(mF)} | key ${attrs(mKey?.swatch ?? '', 'fill').join(' ')} / ${attrs(mKey?.swatch ?? '', 'stroke').join(' ')}, ${facedStr(mKF)}`);
  check('mix: the floors\' tier key in its tiers\' two colours, each half on the side the drawing turns it to, in their outline, its storeys\' rules as drawn', !!fKey && attrs(fKey.swatch, 'fill').join() === tierWalls(floors).join() && facedStr(fKF) === facedStr(fF)
    && attrs(fKey.swatch, 'stroke').join() === uniq([DARK, ...tierRules(floors)]).join() && tierRules(floors).length === 2,
    `drawn ${tierWalls(floors).join(' ')}, ${facedStr(fF)}, lines ${tierLines(floors).join(' ')}, rules ${tierRules(floors).join(' ')} | key ${attrs(fKey?.swatch ?? '', 'fill').join(' ')} / ${attrs(fKey?.swatch ?? '', 'stroke').join(' ')}, ${facedStr(fKF)}`);
  // (what stands today in colours of its own, none of the scheme's: in them it would read as the scheme, built)
  check('mix: what stands keyed in the colours it is drawn in, outlined as it is, facing as it does, none of them the scheme\'s', !!sKey && attrs(sKey.swatch, 'fill').join() === attrs(stands, 'fill').join() && attrs(sKey.swatch, 'stroke').join() === DARK
    && sF.L.length === 1 && sF.R.length === 1 && facedStr(sKF) === facedStr(sF) && !attrs(stands, 'fill').some((c) => c === CORAL || c === DEEP),
    `drawn ${attrs(stands, 'fill').join(' ')}, ${facedStr(sF)} | key ${attrs(sKey?.swatch ?? '', 'fill').join(' ')} / ${attrs(sKey?.swatch ?? '', 'stroke').join(' ')}, ${facedStr(sKF)}`);
  // (the neighbours' key: blocks in colours the drawing gives them, in the gold alone, the paler one dashed; the same on
  // the three pages; its words the grey and the gold; no row to a zone or to a strata scheme, every neighbour being
  // outlined alike, and none of the decorative colours the town was in)
  const townRows = [sSl, mSl, fSl].map((sl) => keyOf(sl, /^Neighbours /)), townKeys = townRows.map((e) => e?.swatch ?? '');
  const nbDashedKey = (sw: string) => uniq([...sw.matchAll(/<polygon [^>]*?fill="(#[0-9a-f]{6})"[^>]*? stroke-dasharray=/g)].map((x) => x[1])).join(' ');
  const kc = townKeys.map((sw) => `${attrs(sw, 'fill').join(' ')} / ${attrs(sw, 'stroke').join(' ')} / dashed ${nbDashedKey(sw)}`);
  check('mix: the neighbours keyed alike on what stands, the massing and the floors: blocks in greys the drawing draws, in the gold, the paler one dashed; no zone, strata or decorative row',
    townKeys.every((sw) => !!sw) && kc.every((c) => c === kc[0]) && attrs(townKeys[0], 'stroke').join() === GOLD && attrs(townKeys[0], 'fill').length >= 3 && attrs(townKeys[0], 'fill').every((c) => nbF[0].includes(c))
      && attrs(townKeys[0], 'fill').includes(roofs.known) && nbDashedKey(townKeys[0]).split(' ').includes(roofs.faint) && !nbDashedKey(townKeys[0]).split(' ').includes(roofs.known)
      && townRows.every((e) => /, pale grey, outlined in gold; paler and dashed/.test(e?.label ?? ''))
      && ![sSl, mSl, fSl].some((sl) => (sl?.legend ?? []).some((e) => /strata scheme|coloured by zone|decorative colours/i.test(e.label))),
    `${kc.join(' | ')} | drawn ${nbF[0].join(' ')} | ${townRows.map((e) => e?.label.slice(0, 120)).join(' | ')}`);
  // (a town with every height recorded: no paler block and no word of one in a key, as none is drawn)
  {
    const whole = run('flamingo', {}, { ...town, context: town.context.filter((cb) => cb.known) } as FeasibilityBundle);
    const rows = [/_stands_today$/, /^\d+_reshaped$/, /^\d+_reshaped_floors$/].map((re) => keyOf(slideOf(whole.deck, re), /^Neighbours /));
    check('mix: where every neighbour\'s height is recorded, no paler dashed block in a key and no word of one', rows.every((e) => !!e && !attrs(e.swatch, 'fill').includes(roofs.faint) && !/stroke-dasharray/.test(e.swatch) && attrs(e.swatch, 'fill').includes(roofs.known) && !/dashed|not recorded/.test(e.label)),
      rows.map((e) => `${e?.label.slice(0, 110)} :: ${attrs(e?.swatch ?? '', 'fill').join(' ')}`).join(' | '));
  }
  // (a neighbour with no height recorded is keyed where a massing shows one in its frame. The town is drawn past the
  // frame, and what stands nearer hides what stands behind it: a review found Lidcombe's six massing keys naming a paler
  // dashed building, its three standing past the frame and none on the page. One far off, past the frame: not drawn
  // in the booklet's one camera, whose frame is known before anything is drawn, and drawn and cut away by the frame of
  // a page fitted to what it shows; one in the frame behind a tall slab, hidden whole; and that one with the slab
  // behind it, seen)
  {
    const known = town.context.filter((cb) => cb.known), slab = (y: number) => ({ rings: [box(-40, y, 130, 5)], heightM: 60, known: true }), low = { rings: [box(5, 60, 12, 10)], known: false };
    const pagesOf = (ctx: object[], env: Record<string, string> = {}) => { const dk = run('flamingo', env, { ...town, context: [...known, ...ctx] } as FeasibilityBundle).deck; return [/_stands_today$/, /^\d+_reshaped$/].map((re) => slideOf(dk, re)); };
    const drawn = (sls: ReturnType<typeof pagesOf>) => sls.every((sl) => /stroke="#d2952d" stroke-width="0\.09"[^>]*? stroke-dasharray=/.test(sl?.figureHtml ?? ''));
    const keyed = (sls: ReturnType<typeof pagesOf>) => sls.map((sl) => keyOf(sl, /^Neighbours /)).map((e) => (!e ? '?' : attrs(e.swatch, 'fill').includes(roofs.faint) && /stroke-dasharray/.test(e.swatch) && /; paler and dashed where not recorded$/.test(e.label) ? 'keyed'
      : !attrs(e.swatch, 'fill').includes(roofs.faint) && !/stroke-dasharray/.test(e.swatch) && !/dashed|not recorded/.test(e.label) ? 'not keyed' : 'mixed')).join(', ');
    const farOff = [{ rings: [box(180, 150, 12, 10)], known: false }];
    const far = pagesOf(farOff), farPaged = pagesOf(farOff, { FEASIBILITY_CAMERA: 'page' }), hid = pagesOf([slab(52), low]), seen = pagesOf([slab(72), low]);
    check('mix: a neighbour with no height recorded keyed on what stands and on a massing only where the frame shows one: not one past the frame, drawn or not, nor one hidden behind a taller building',
      !drawn(far) && drawn(farPaged) && drawn(hid) && drawn(seen) && keyed(far) === 'not keyed, not keyed' && keyed(farPaged) === 'not keyed, not keyed' && keyed(hid) === 'not keyed, not keyed' && keyed(seen) === 'keyed, keyed',
      `past the frame: drawn ${drawn(far)}, ${keyed(far)}; a page fitted to what it shows: drawn ${drawn(farPaged)}, ${keyed(farPaged)} | behind a slab: drawn ${drawn(hid)}, ${keyed(hid)} | before the slab: drawn ${drawn(seen)}, ${keyed(seen)}`);
  }
  // (and the neighbours' future, keyed where a massing shows its glass in its frame: Manly's two massings keyed it,
  // every future there past the frame or behind what stands nearer. A lot beside the site that may rise, its glass in
  // the frame; and one far off, its glass drawn and cut away by the frame)
  {
    const lot = (x: number) => ({ rings: [box(x, 0, 30, 40)], numbers: ['2'], zone: 'R4', hob: { value: 22, units: 'm' }, fsr: 2 });
    const fut = (x: number) => { const sl = slideOf(run('flamingo', {}, { ...town, parcels: [lot(x)] } as FeasibilityBundle).deck, /^\d+_reshaped$/); return { glass: /stroke-dasharray="1\.4,0\.8"/.test(sl?.figureHtml ?? ''), row: !!keyOf(sl, /^Neighbours' future/) }; };
    const near = fut(-45), far = fut(100);
    check('mix: the neighbours\' future keyed on a massing only where the frame shows its glass: not where it is drawn past the frame', near.glass && near.row && far.glass && !far.row,
      `beside the site: glass drawn ${near.glass}, keyed ${near.row} | past the frame: glass drawn ${far.glass}, keyed ${far.row}`);
  }
  // (the land page still keys a strata scheme in its gold; the views from the sun and the solar analysis are not the
  // mix's, and have none of its gold line)
  const goldLine = /stroke="#d2952d" stroke-width="0\.09"/;
  check('mix: the land page keys its strata scheme; the views from the sun and the solar analysis have none of the neighbours\' gold', (slideOf(deck, /_land$/)?.legend ?? []).some((e) => /^Strata scheme/.test(e.label))
    && [/_land$/, /_sun_eye_views$/, /_solar_analysis$/].every((re) => !!slideOf(deck, re) && !goldLine.test(slideOf(deck, re)!.figureHtml)));
  // (the other styles have none of it; nor has Flamingo's own floors manner where another style asks for it by name)
  const others = ['canary', 'kingfisher', 'heron'].map((th) => run(th).deck.html), named = run('canary', { FEASIBILITY_FLOORS_MANNER: 'flamingo' });
  check('mix: Canary, Kingfisher and Heron draw no neighbour in the gold; Flamingo\'s floors manner asked for by name in another style keeps its own colours', others.every((h) => !goldLine.test(h))
    && !goldLine.test(named.deck.html) && !tierWalls(drawnOf(named.sink, 'reshaped-x-town', tierOf)).some((c) => c === CORAL || c === DEEP) && tierWalls(drawnOf(named.sink, 'reshaped-x-town', tierOf)).length === 2,
    `named: tiers ${tierWalls(drawnOf(named.sink, 'reshaped-x-town', tierOf)).join(' ')}, neighbours ${nbLines(drawnOf(named.sink, 'reshaped-x-town', nbOf)).join(' ')}`);
  // (the mix is the colour model's: the white model, FEASIBILITY_ISO_MODEL=white, and the flat one, FLAMINGO_3D=flat,
  // draw their own neighbours, and under them the floors page keeps its manner's own colours and line)
  for (const [name, env] of [['FEASIBILITY_ISO_MODEL=white', { FEASIBILITY_ISO_MODEL: 'white' }], ['FLAMINGO_3D=flat', { FLAMINGO_3D: 'flat' }]] as const) {
    const o = run('flamingo', env), fm = floorMannerNamed('flamingo')!, oT = drawnOf(o.sink, 'reshaped-x-town', tierOf);
    check(`mix: under ${name} no neighbour in the fine gold; the floors page in its manner's own colours and line`, !goldLine.test(o.deck.html) && tierWalls(oT).join() === uniq([fm.outer.lit, fm.outer.shade]).join() && tierLines(oT).join() === fm.edge,
      `tiers ${tierWalls(oT).join(' ')} / ${tierLines(oT).join(' ')} | neighbours ${nbLines(drawnOf(o.sink, 'reshaped', nbOf)).join(' , ')}`);
  }
  // (FLAMINGO_TOWN=zones: the massing pages' neighbours in their zones' colours in the model's dark line, a row to
  // each zone, as before the mix; the scheme as in the mix; the floors page, which the switch never coloured, as in the
  // mix. And it draws what the mix draws, in the order the mix draws it: only colours and keys differ)
  {
    const zonedB = { ...town, context: town.context.map((cb, i) => ({ ...cb, controls: { zone: ['R2', 'B4', 'R4'][i] } })) } as FeasibilityBundle;
    const mixZ = run('flamingo', {}, zonedB), z = run('flamingo', { FLAMINGO_TOWN: 'zones' }, zonedB);
    const zm = slideOf(z.deck, /^\d+_reshaped$/), zNb = drawnOf(z.sink, 'reshaped', nbOf), zBuilt = drawnOf(z.sink, 'reshaped', builtOf);
    const zoneRows = (sl: typeof zm) => (sl?.legend ?? []).filter((e) => /^[A-Z]{1,3}\d{1,2}( |$)/.test(e.label));
    check('FLAMINGO_TOWN=zones: the massing\'s neighbours in their zones\' colours in the model\'s dark line, a row to each zone; no zone\'s row in the mix',
      nbFaces(zNb).length >= 3 && !nbFaces(zNb).some((c) => nbF[0].includes(c)) && nbLines(zNb).includes(`${DARK} 0.09`) && !nbLines(zNb).includes(GOLD_LINE)
        && zoneRows(zm).length >= 2 && /coloured by zone/.test(keyOf(zm, /^Neighbours /)?.label ?? '') && zoneRows(slideOf(mixZ.deck, /^\d+_reshaped$/)).length === 0,
      `drawn ${nbFaces(zNb).join(' ')} / ${nbLines(zNb).join(' , ')} | rows ${zoneRows(zm).map((e) => e.label).join('; ')} | ${keyOf(zm, /^Neighbours /)?.label}`);
    check('FLAMINGO_TOWN=zones: the scheme as in the mix; the floors page as in the mix, its key too', massWalls(zBuilt).join() === [DEEP, CORAL].join() && massLines(zBuilt).join() === DARK
      && slideOf(z.deck, /_reshaped_floors$/)?.figureHtml === slideOf(mixZ.deck, /_reshaped_floors$/)?.figureHtml && JSON.stringify(slideOf(z.deck, /_reshaped_floors$/)?.legend) === JSON.stringify(slideOf(mixZ.deck, /_reshaped_floors$/)?.legend),
      `scheme ${massWalls(zBuilt).join(' ')} / ${massLines(zBuilt).join(' ')}`);
    check('FLAMINGO_TOWN=zones: every drawing draws what the mix draws, in the order it draws it', order(z.sink) === order(mixZ.sink) && order(mixZ.sink).includes('reshaped-x-town:'));
  }
  // (a mixed scheme, shops under the apartments: each tier's walls in its use's colours on both pages, keyed in them)
  {
    const mixedB = { ...town, controls: { ...town.controls, zoneCode: 'MU1' } } as FeasibilityBundle, mx = run('flamingo', {}, mixedB);
    const mMass = drawnOf(mx.sink, 'withinControls', builtOf), mFloors = drawnOf(mx.sink, 'withinControls-x-town', tierOf);
    const tierKeyed = (slideOf(mx.deck, /_within_controls_floors$/)?.legend ?? []).filter((e) => /^Tier of the scheme/.test(e.label));
    const keyed = uniq(tierKeyed.flatMap((e) => attrs(e.swatch, 'fill')));
    check('mix: shops under the apartments, each tier\'s walls the same colours on the massing and the floors, keyed in them', massWalls(mMass).length >= 3 && massWalls(mMass).join() === tierWalls(mFloors).join() && keyed.join() === massWalls(mMass).join(),
      `massing ${massWalls(mMass).join(' ')} | floors ${tierWalls(mFloors).join(' ')} | key ${keyed.join(' ')}`);
    // (each tier's outline one width on both pages, as drawn, a tier with no typical floor drawn too)
    const mW = faceW(mMass), fW = tierW(mFloors).map((v) => v / kOf(mx.sink, 'withinControls-x-town'));
    check('mix: shops under the apartments, every tier\'s outline one width as drawn on the massing and the floors', mW.length === 1 && fW.length >= 1 && fW.every((v) => Math.abs(v - mW[0]) < 0.005),
      `massing ${mW.map((v) => v.toFixed(3)).join(' ')} | floors ${fW.map((v) => v.toFixed(3)).join(' ')}`);
    // (and on each side of the paper: each use's key with its faces where the drawings turn them)
    const xF = massFaced(mMass), yF = tierFaced(mFloors), kF = tierKeyed.map((e) => keyFaced(e.swatch));
    check('mix: shops under the apartments, each side\'s walls the same colours on the massing and the floors, each use\'s key facing as they do',
      facedStr(xF) === facedStr(yF) && kF.length >= 2 && kF.every((k) => k.L.length === 1 && k.R.length === 1 && xF.L.includes(k.L[0]) && xF.R.includes(k.R[0])),
      `massing ${facedStr(xF)} | floors ${facedStr(yF)} | keys ${kF.map(facedStr).join('; ')}`);
    // (the top of a tier that is not looked into, the shops': in its use's colour, as the massing roofs that use)
    const tops = uniq([...mFloors.matchAll(/<path data-exploded-floor="\d+" d="[^"]*" fill="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
    const massRoofs = uniq([...mMass.matchAll(/<path d="[^"]*" fill="(#[0-9a-f]{6})" fill-rule="evenodd" stroke=/g)].map((x) => x[1]));
    check('mix: shops under the apartments, the top of a tier not looked into in its use\'s colour, as the massing roofs it', tops.length >= 1 && massRoofs.length >= 2 && tops.every((c) => massRoofs.includes(c)), `floors ${tops.join(' ')} | massing ${massRoofs.join(' ')}`);
  }
  // (a floor looked into, its typical floor planned from a library: the inside of its cut wall, where it takes the
  // wall's colour, lit as the massing lights the wall, the coral on the side the light reaches, never the deep red)
  {
    const lib = run('flamingo', { UNIT_LIBRARY: fileURLToPath(new URL('./fixtures/unit-library.json', import.meta.url)) }), cut = drawnOf(lib.sink, 'reshaped-x-town', tierOf);
    const inside = uniq([...cut.matchAll(/<path d="[^"]*" fill="(#[0-9a-f]{6})" stroke="#[0-9a-f]{6}" stroke-width="0\.06" stroke-linejoin="round"\/>/g)].map((x) => x[1]));
    check('mix: a floor looked into, the inside of its cut wall lit as the massing lights the wall: the coral, never the deep red', /data-floor-library="1"/.test(cut) && inside.includes(CORAL) && !inside.includes(DEEP) && tierWalls(cut).join() === [DEEP, CORAL].join(),
      `inside ${inside.join(' ')} | walls ${tierWalls(cut).join(' ')}`);
    // (and its key: the outer wall with its openings in the coral the drawing draws an apartment's wall in, in its line)
    const skin = keyOf(slideOf(lib.deck, /^\d+_reshaped_floors$/), /^Outer wall, openings as planned/)?.swatch ?? '', skinWall = uniq([...skin.matchAll(/<path (?:data-skin-key="1" )?d="[^"]*" fill="(#[0-9a-f]{6})" stroke="#[0-9a-f]{6}" stroke-width="0\.18"\/>/g)].map((x) => x[1]));
    check('mix: a floor looked into, its key draws the outer wall in the coral the drawing draws it in, in the dark line', skinWall.join() === CORAL && tierWalls(cut).includes(CORAL) && attrs(skin, 'stroke').includes(DARK) && !attrs(skin, 'stroke').includes('#3b4f8a'),
      `key wall ${skinWall.join(' ')} / ${attrs(skin, 'stroke').join(' ')} | drawn ${tierWalls(cut).join(' ')}`);
  }
}

if (failures.length) {
  console.error(`${failures.length} failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('feasibility: all checks pass');
