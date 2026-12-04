// PLANNING YIELD — what the controls let the site hold (sheet DA 002's
// successor in the options table), laid out as the site report is.
//
// A3 spreads, the left page for what is said and the right for the
// drawings: first the paths the site may take side by side over the site and
// its neighbours; then a spread for each path — what stands today, the scheme
// within the controls, the affordable housing bonus, the envelope filled to
// the height — its figures, controls, schedule and mix beside its indicative
// massing among the neighbours (each one's future dashed over it) and its
// envelope in plan; last, the development summary's CONTROLS, PROPOSED and
// COMPLIANCE table with the assumptions the study (lib/yield.ts) rests on.
//
// It is a feasibility figure, not a design: the envelope is the controls'
// and the ADG's, the plates are held to a building depth or a tower size, and
// every assumption — floor heights, efficiencies, the mix, the parking rates —
// is printed in the deck and can be changed in `yield_assumptions.json`
// beside the output.

import { esc } from './chrome.js';
import { tpl, withTemplate, templateFor, deckLook, tint, inkFor, vivid, mix, CANARY_INK, type DeckLook } from './template.js';
import { shortStreetName, type SheetMeta } from './sheet.js';
import { atlasPage, coverPage, bookletCover, coverSite, coverCredit, type Cover, type DeckHtml, deckCss, zFlow, zBlock, zTable, brief, MAP_FONT, type Slide, type DeckRenderOptions } from './slides.js';
import { LAND_REACH_M, type LandParcel } from '../lib/neighbourLand.js';
import { drawAxonometric, cameraFitScale, shade, TURN_DEG, ELEV_DEG, type AxoScene, type Prism } from './axonometric.js';
import { INK, zFigures, zBars, niceAxis, fillShape, categoryFill, massingInks, heightBandOf, HEIGHT_BANDS, paletteRamp, type Fill } from './atlasKit.js';
import { zoneToCategory } from './model.js';
import { zoneFill, zoneOrder } from './lepPalette.js';
import { LEP_OPACITY } from './sheet.js';
import { panelFurniture, furnitureBox, type LegendEntry } from './minimap.js';
import { estimateKerbs, type KerbLine } from '../lib/kerbs.js';
import type { RoadLine } from '../lib/carriageway.js';
import type { YieldTree } from '../lib/crowns.js';
import { unitLibrary, unitFor, unitReach, UNIT_FIT, type UnitLibrary } from '../lib/unitLibrary.js';
import { unitFloor, unitSolids, boxSolids, UNIT_CUT_M, type UnitView } from './unitAxo.js';
import { coverCellsFromTrees } from '../lib/coverPicture.js';
import type { SummaryData } from './summarySheet.js';
import type { TopoRoad } from '../fetch/nswTopo.js';
import type { AerialResult } from '../fetch/imagery.js';
import type { BuildingsData } from '../fetch/buildings.js';
import type { PolicyKind } from '../fetch/planning.js';
import turfUnion from '@turf/union';
import { featureCollection, polygon } from '@turf/helpers';
import { lonLatToMercator, mercatorScaleFactor, mercatorToLonLat, type Extent } from '../lib/geo.js';
import {
  computeYield, computeRetained, edgeKinds, ringArea, withFour, existingSummary, standingStoreys, storeyLevels, PARKING_RATES, DEFAULT_ASSUMPTIONS, UNIT_KINDS, ADG_MINIMUM,
  type XY, type YieldAssumptions, type YieldResult, type Use, type Tier, type UnitKind, type FutureControls, type ExistingBuilding,
} from '../lib/yield.js';
import { shadowHull } from '../lib/shadows.js';
import { addedGround, shadowBeyond, shadeLevels, apartmentSun, addedShadow, adgSunHours, meetsSun, schemeBlocks, groundShadow, facadeSun, facadeSunAt, winterSun, SHADE_KINDS, type FacadeMoment, type Sun, type ApartmentSun, type AddedShadow, type Block, type FacadeFace, type ShadeKind, type ShadeTarget } from '../lib/solarAccess.js';
import { separations, type SeparationRow, type SeparationReading } from '../lib/separation.js';
import { BONUS_MIN_GFA_SQM, futureContext, FOOTPRINTS, type FutureBuilding, type FutureLot } from '../lib/futureContext.js';
import { reshapeToComply, type Reshaped } from '../lib/reshape.js';
import { readTod, todSentence, todForLot, TOD_SEPP, type TodReading } from '../lib/tod.js';
import { readLmr, lmrApplies, lmrSentence, lmrForLot, LMR_LOW_RISE, LMR_ROOF_M, type LmrReading } from '../lib/lmr.js';
import { bandOf, compass, sunBands } from './facadeElevation.js';

export interface YieldBundle extends SummaryData {
  generatedAt: string;
  siteAddress: string;
  /** The site's outer boundary, lon/lat, closed. */
  siteRing: [number, number][];
  /** Per edge (siteRing[i] → siteRing[i+1]): the street running along it, if one. */
  frontages: (string | null)[];
  /** The ground at the corners, m AHD, where the contours reach. */
  groundRL?: { min: number; max: number; mean: number };
  /** The nearest railway or light rail station, straight line. */
  station?: { name: string; distanceM: number };
  /** The CBD of The Sydney Plan the site stands in (within 1.5 km of its point). */
  cbd?: { name: string; distanceM: number };
  policyAtSite: { kind: PolicyKind; name: string }[];
  /** The nearest town centre of the Housing SEPP's low and mid-rise housing map within its 800 m reach, and the straight line to its edge (0 inside it). A bundle from before it has none. */
  lmrCentre?: { name: string; distanceM: number };
  roads: TopoRoad[];
  /** The lots around, with what the plan writes on them. A bundle from before them has `lots` instead. */
  parcels?: Parcel[];
  /** The lots around, as rings (lon/lat): the older bundle's, with nothing on them. */
  lots?: number[][][][];
  /** Indicative kerb lines (lib/kerbs.ts); an older bundle has none, and the plan works them out. */
  kerbs?: KerbLine[];
  /**
   * The neighbours' footprints with their heights, for the massing's context,
   * and what each one's future is read from (lib/yield.ts futureHeight): its
   * zone, height of building, floor space ratio and land. A bundle from
   * before the floor space ratio carries the future itself instead
   * (`futureM`, by the height alone); one from before the futures, neither.
   */
  context: { rings: number[][][]; heightM: number; known: boolean; controls?: FutureControls; futureM?: number;
    /** The capacity study's reading of the parcel it stands on (lib/capacity.ts): a future is raised only where the mark is a tick. A bundle from before the study has none. */
    capacity?: { address: string; mark: 'tick' | 'cross'; mature: boolean; reason?: string } }[];
  /** The capacity study's window, where it was read: the first year a development counts as mature, its thresholds, the author's overrides and the council register read. */
  capacity?: { since: number; smallSite: number; strataMax: number; overridden: number; registerSource?: string };
  /** The land round the site as a buyer reads it (lib/neighbourLand.ts): each property near it with its units, its owners, its potential, its land value and its last sale. A bundle from before it has none, and the deck draws no land page. */
  land?: LandParcel[];
  buildingsSource: string;
  /** What Google's 3D meshes added where the sources had no height (lib/meshHeights.ts): the heights read and the footprints traced, the meshes and their error, and the providers to credit. Absent where no key was set or the meshes gave nothing. */
  mesh?: BuildingsData['mesh'];
  /** The zones on the plan, by code, with the names the plan gives them, for the key; a bundle from before them has none and the key shows the codes alone. */
  zones?: { code: string; name: string }[];
  /** The photograph over the plan's window, for the styles that draw on the aerial; a bundle from before it has none. */
  aerial?: AerialResult | null;
  /** The trees round about, for the massing: crowns read off the aerial's green (lib/crowns.ts), and the trees a council or OpenStreetMap records. A bundle from before them has none. */
  trees?: YieldTree[];
  /** What stands on the site today: each building whose centroid is inside the boundary. A bundle from before them has none. */
  existing?: ExistingBuilding[];
  /** The LEP's heritage items round about (not its conservation areas), for the shadow the scheme adds: their outlines (lon/lat) and names. A bundle from before them has none, and the shadow on them is not measured. */
  heritageItems?: { rings: number[][][]; name?: string }[];
  /**
   * From `yield_assumptions.json` beside the output, when there is one; `sun` sets the hours of mid-winter sun the
   * apartments are held to (ADG 4A-1's for the council where unset), those the neighbours' open ground is, and
   * whether the hours must run unbroken (a council's reading; counted in all where unset).
   */
  assumptions?: Partial<YieldAssumptions> & { sun?: { hours?: number; neighbourHours?: number; continuous?: boolean } };
}

/** A lot round about: its rings (lon/lat), its street numbers, and the zone and height of building at it. */
export interface Parcel {
  rings: number[][][];
  numbers?: string[];
  zone?: string;
  hob?: { value: number; units: string };
  /** The floor space ratio at it; a bundle from before it has none, and the future context reads it off a building on the lot. */
  fsr?: number;
}

/** The lots, from a bundle of either age. */
const parcelsOf = (b: YieldBundle): Parcel[] => b.parcels ?? (b.lots ?? []).map((rings) => ({ rings }));

// ---- the study --------------------------------------------------------------

export interface YieldStudy {
  base: YieldResult;
  /** The in-fill affordable housing bonus, where the zone takes apartments. */
  bonus?: YieldResult;
  /** The envelope filled to the height, where the floor space ratio stops the base below it. */
  max?: YieldResult;
  /** What stands, rebuilt on its footprints to its height, where that holds more than the controls give. */
  retained?: YieldResult;
  /** What stands on the site as a massing of its own (its footprints at their storeys), whether or not it is a path: the compliance of the current structures is read on it. */
  standing?: YieldResult;
  /**
   * The envelope reshaped to comply (lib/reshape.ts): the office's feasible footprints within the controls and the
   * ADG's separations, the most floor area whose apartments meet ADG 4A-1 and 4A-2, or the nearest it comes.
   */
  reshaped?: Reshaped;
  /**
   * The station-precinct controls at the site (lib/tod.ts): the Housing SEPP's TOD controls, a council's alternative
   * that replaced them (Ku-ring-gai's, in its LEP), or a deferred or accelerated precinct; and, where the SEPP's lift
   * the LEP's on a lot wide enough, the scheme they allow.
   */
  tod?: TodReading;
  todY?: YieldResult;
  /**
   * The Housing SEPP's low and mid-rise housing controls at the site (lib/lmr.ts), and the scheme they allow: in a
   * low density zone near a town centre, a low-rise residential flat building across the whole site, every lot of an
   * amalgamation as one, where the zone's own table takes no apartment building and the study drew none.
   */
  lmr?: LmrReading;
  lmrY?: YieldResult;
  ring: XY[];
  fronts: boolean[];
  toLocal: (lon: number, lat: number) => XY;
  /** The height limit as mapped, and in metres above the ground where it is an RL. */
  hob?: { value: number; rl: boolean; metres?: number };
  parkingSet: keyof typeof PARKING_RATES | 'custom';
  frontageLengths: { name: string; lengthM: number }[];
  /**
   * The future context (lib/futureContext.ts): on each lot round the site that may redevelop, or on lots joined
   * where one is too narrow, the largest feasible footprint its envelope holds, to its height and ratio, each named
   * by its lots' numbers and the way it lies from the site; which of the bundle's neighbours stand on a lot it
   * redevelops (`replaced`, in the order of the bundle's context); and the lots held by the capacity study or too
   * small even joined, which stand as they are.
   */
  future: { buildings: (FutureBuilding & { name: string })[]; replaced: boolean[]; held: number; tooSmall: number; lots: number; /** The rule the neighbours rise by: the path's own (futureOf). */ rule: FutureRule };
  /**
   * Why the controls give no scheme to draw, where the zone takes a building type but the study holds no storey: the
   * LEP maps no height of building, maps it as an RL over ground whose level is not known, or maps one too low for a
   * storey under the roof allowance; or the height holds storeys but the setbacks leave no floor plate on a lot this
   * narrow. Unset where there is a scheme (or the zone takes no building type at all).
   */
  noScheme?: 'noHeight' | 'rlUnknown' | 'tooLow' | 'noPlate';
}

/** What the study says where the controls give it no scheme: one sentence, for the narrative, the paths and the table. */
export function noSchemeSentence(b: YieldBundle, s: YieldStudy): string {
  const c = b.controls;
  const lep = c.epiName ?? 'The LEP';
  const fsr = c.fsr ? ` Its floor space ratio of ${c.fsr.toFixed(2)}:1 gives ${b.siteAreaSqm ? `${fmt(Math.round(c.fsr * b.siteAreaSqm))} m² of floor area` : 'the floor area'}, which the DCP's envelope must hold.` : '';
  const set = (v: number) => fmt(v, v % 1 ? 1 : 0);
  const height = s.hob?.metres === undefined ? 'as mapped'
    : s.hob.rl ? `RL ${fmt(s.hob.value, 1)}, about ${fmt(Math.round(s.hob.metres))} m above the ground` : `${set(s.hob.metres)} m`;
  switch (s.noScheme) {
    case 'noHeight': return `${lep} maps no height of building${c.fsr ? '' : ' and no floor space ratio'} at the site, so the controls give no envelope to study: the height and setbacks are the council's DCP's to set, and no scheme is drawn.${fsr}`;
    case 'rlUnknown': return `${lep} maps the height as RL ${fmt(s.hob?.value ?? 0, 1)}, and the ground level at the site is not known, so the height cannot be read in storeys: no scheme is drawn.${fsr}`;
    case 'tooLow': return `${lep}'s height of building, ${height}, leaves no room for a storey under the roof allowance: no scheme is drawn.${fsr}`;
    case 'noPlate': {
      // the lowest tier keeps the least setback: where it has no plate, none above it has
      const t = s.base.tiers[0], adg = s.base.archetype === 'residential' || s.base.archetype === 'mixed';
      const setbacks = t ? ` (${set(t.front)} m from the street; ${set(t.side)} m from the side and ${set(t.rear)} m from the rear boundaries${adg ? ', the ADG\'s separations' : ''})` : '';
      return `${lep}'s height of building, ${height}, holds ${storeyWord(s.base.storeysByHeight)}, but the setbacks${setbacks} leave no floor plate on a lot this narrow: no scheme is drawn. A narrower building, or the lot amalgamated with a neighbour, is for the DCP and the design to test.${fsr}`;
    }
    default: return '';
  }
}

export function yieldStudy(b: YieldBundle): YieldStudy {
  const ringLL = b.siteRing;
  const ms = ringLL.map(([lon, lat]) => lonLatToMercator({ lon, lat }));
  const n = ms.length > 1 && ms[0].x === ms[ms.length - 1].x && ms[0].y === ms[ms.length - 1].y ? ms.length - 1 : ms.length;
  const cx = ms.slice(0, n).reduce((t, p) => t + p.x, 0) / n, cy = ms.slice(0, n).reduce((t, p) => t + p.y, 0) / n;
  const k = mercatorScaleFactor(mercatorToLonLat({ x: cx, y: cy }).lat);
  const toLocal = (lon: number, lat: number): XY => { const m = lonLatToMercator({ lon, lat }); return { x: (m.x - cx) / k, y: (m.y - cy) / k }; };
  const ring = ms.slice(0, n).map((m) => ({ x: (m.x - cx) / k, y: (m.y - cy) / k }));
  const fronts = ring.map((_, i) => !!b.frontages[i]);

  const c = b.controls;
  const rl = /rl|ahd/i.test(c.heightUnits ?? '');
  const hob = c.maxHeightM ? { value: c.maxHeightM, rl, metres: rl ? (b.groundRL ? c.maxHeightM - b.groundRL.mean : undefined) : c.maxHeightM } : undefined;

  // The parking rates: the Guide's within 800 m of a station (its CBD rates in a CBD), a typical DCP's beyond.
  const near = (b.station?.distanceM ?? Infinity) <= 800;
  const parkingSet: YieldStudy['parkingSet'] = b.assumptions?.parking ? 'custom' : near ? (b.cbd ? 'cbd' : 'subRegional') : 'dcp';
  const assumptions: Partial<YieldAssumptions> = { ...b.assumptions, parking: withFour({ ...(parkingSet === 'custom' ? DEFAULT_ASSUMPTIONS.parking : PARKING_RATES[parkingSet]), ...b.assumptions?.parking }, b.assumptions?.parking) };

  const area = b.siteAreaSqm ?? 0;
  const base = computeYield({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, fsr: c.fsr, assumptions });
  const bonusK = 1 + (assumptions.affordableBonus ?? DEFAULT_ASSUMPTIONS.affordableBonus);
  // the controls give no scheme where the zone takes a building type and the study builds no storey: the height holds
  // none (unmapped, an RL over unknown ground, or under one storey), or it holds some and the setbacks leave no plate
  const noScheme: YieldStudy['noScheme'] = base.archetype === 'none' || base.storeys > 0 ? undefined
    : !hob ? 'noHeight' : hob.metres === undefined ? 'rlUnknown' : base.storeysByHeight > 0 ? 'noPlate' : 'tooLow';
  const bonus = (base.archetype === 'residential' || base.archetype === 'mixed') && !noScheme
    ? computeYield({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres ? hob.metres * bonusK : undefined, fsr: c.fsr ? c.fsr * bonusK : undefined, assumptions })
    : undefined;
  // The same envelope with no ratio over it, where the ratio is what stops the base.
  const max = base.gfaCapacity > base.gfa + 1
    ? computeYield({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, assumptions })
    : undefined;

  const byName = new Map<string, number>();
  ring.forEach((p, i) => {
    const name = b.frontages[i];
    if (!name) return;
    const q = ring[(i + 1) % ring.length];
    byName.set(name, (byName.get(name) ?? 0) + Math.hypot(q.x - p.x, q.y - p.y));
  });
  const frontageLengths = [...byName].map(([name, lengthM]) => ({ name, lengthM })).sort((p, q) => q.lengthM - p.lengthM);
  const future = futureOf(b, toLocal, ring, base.assumptions.residentialEfficiency, 'lep');
  // What stands, kept or rebuilt to its own envelope: a path only where it holds more than the controls give.
  // Every building that stands, at the storeys the summary of what stands reads it at (standingStoreys; one storey
  // where nothing is recorded for it and a height is for another, as the summary counts it): the path rebuilds
  // what stands, the whole of it. It built less: a building with no height was left out and a roof was taken off
  // each height before its storeys were counted.
  const f2f = base.assumptions.residentialF2F;
  const anyKnown = (b.existing ?? []).some((e) => standingStoreys(e, f2f) !== undefined);
  const standing = !anyKnown ? [] : (b.existing ?? []).map((e) => {
    const storeys = standingStoreys(e, f2f) ?? 1;
    return {
      rings: (e.rings ?? []).map((rg) => rg.map(([lon, lat]) => toLocal(lon, lat))).filter((rg) => rg.length >= 3),
      heightM: e.heightM && e.heightM > 0 ? e.heightM : storeys * f2f, storeys,
    };
  }).filter((e) => e.rings.length);
  const kept = standing.length ? computeRetained({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, assumptions, standing }) : undefined;
  const retained = kept && kept.gfa > base.gfa + 1 ? kept : undefined;
  const reshaped = noScheme || base.archetype !== 'residential' ? undefined : reshapeOf(b, toLocal, { ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, fsr: c.fsr, assumptions });
  // the station-precinct controls, and the scheme the SEPP's TOD controls allow where they lift the LEP's on a lot wide enough
  const tod = readTod({ policyAtSite: b.policyAtSite, station: b.station, lgaName: c.lgaName, zone: c.zoneCode, lepHobM: hob?.metres, lepFsr: c.fsr, lotWidthM: frontageLengths[0]?.lengthM });
  const todY = tod?.regime === 'sepp' && tod.permits && tod.lifts && tod.wideEnough !== false && !(hob?.rl && hob.metres === undefined)
    ? computeYield({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: tod.hobM, fsr: tod.fsr, assumptions, archetype: tod.permits === 'shopTopHousing' ? 'mixed' : 'residential' })
    : undefined;
  // the low and mid-rise housing controls, and the scheme they allow on the whole site where they give one the LEP does not
  const lmr = readLmr({ centre: b.lmrCentre, zone: c.zoneCode, lepHobM: hob?.metres, lepFsr: c.fsr, lotSqm: area || undefined, lotWidthM: frontageLengths[0]?.lengthM });
  // A low-rise building uses the whole of its height: three floors under the 9.5 m, a flat roof and no plant over
  // it (LMR_ROOF_M, unless yield_assumptions.json sets the roof). And it is drawn as its envelope, one solid volume:
  // the whole of the land inside the setbacks to that height, the ratio's floor area spread through it. It was a
  // ring of two storeys round a slot of a courtyard, then three separate buildings; Z. asked for neither: "it
  // should be unified one full volume", "like this without the hole in the middle" (2026-11).
  let lmrY: YieldResult | undefined;
  if (lmrApplies(lmr) && !todY) {
    const lowRise = { ...assumptions, roofAllowance: b.assumptions?.roofAllowance ?? LMR_ROOF_M };
    const volume = computeYield({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: lmr.hobM, fsr: lmr.fsr, assumptions: lowRise, archetype: 'residential', envelope: true });
    lmrY = volume.storeys > 0 ? volume : undefined;
  }
  return { base, bonus, max, retained, standing: kept && kept.storeys > 0 ? kept : undefined, reshaped, lmr, lmrY, tod, todY: todY && todY.storeys > 0 ? todY : undefined, ring, fronts, toLocal, hob, parkingSet, frontageLengths, future, noScheme };
}

/** Where the site is: the middle of its outline, longitude and latitude. */
function siteLonLat(b: YieldBundle): { lon: number; lat: number } {
  const pts = b.siteRing.slice(0, -1);
  return { lon: pts.reduce((t, p) => t + p[0], 0) / pts.length, lat: pts.reduce((t, p) => t + p[1], 0) / pts.length };
}

/** The neighbours as the sun study stands them: at their recorded heights, a nominal two storeys where none is recorded. */
function contextBlocks(b: YieldBundle, toLocal: (lon: number, lat: number) => XY): Block[] {
  return b.context.map((cb) => ({ rings: [(cb.rings[0] ?? []).map(([x, yy]) => toLocal(x, yy))], z0: 0, z1: cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M }))
    .filter((bl) => bl.rings[0].length >= 3);
}

const RESHAPE_DONE = new WeakMap<YieldBundle, Reshaped | null>();
/** The envelope reshaped to comply, worked out once a bundle: it reads the sun of many layouts. */
function reshapeOf(b: YieldBundle, toLocal: (lon: number, lat: number) => XY, input: { ring: XY[]; fronts: boolean[]; siteAreaSqm: number; zone?: string; hobM?: number; fsr?: number; assumptions: Partial<YieldAssumptions> }): Reshaped | undefined {
  if (RESHAPE_DONE.has(b)) return RESHAPE_DONE.get(b) ?? undefined;
  const rule = sunRule(b);
  const out = reshapeToComply({ ...input, ...siteLonLat(b), context: contextBlocks(b, toLocal), hoursRequired: rule.hours, continuous: rule.continuous });
  RESHAPE_DONE.set(b, out ?? null);
  return out;
}

/**
 * A property as a buyer reads it (Z. 2026-11: "in this feasibility exercise it is not really important what zone you
 * are in, but how many units are in, how much the building is worth"): `open`, one owner and development potential;
 * `strata`, a scheme of many owners; `locked`, low potential by the capacity study (a heritage item, a mature
 * development, a small site, public land).
 */
type LandClass = 'open' | 'strata' | 'locked';
const landClass = (lp: LandParcel): LandClass => (lp.strata ? 'strata' : lp.mark === 'cross' || lp.kind === 'council' || lp.kind === 'state' ? 'locked' : 'open');
const LAND_WORD: Record<LandClass, string> = { open: 'One owner, development potential', strata: 'Strata scheme: an owner to each unit', locked: 'Low potential: heritage, mature, small or public land' };
/** The classes' colours: the report's green of a tick and its yellow of a strata scheme, a grey for what is locked; Heron's in greys. */
function landInks(): Record<LandClass, string> {
  if (deckLook().id === 'heron') return { open: '#ffffff', strata: '#9a9a9a', locked: '#d0d0d0' };
  const R = paletteRamp();
  return { open: R[1], strata: R[2], locked: '#b9b9b9' };
}
/** A short sum of money: "$3.1 M", "$950 K". */
const money = (v: number) => (v >= 1e6 ? `$${fmt(v / 1e6, v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')} M` : `$${fmt(Math.round(v / 1000))} K`);
/** An address as the register shouts it, in title case: "84 Maroubra Road". */
const titleCase = (t: string) => t.toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (_, a: string, ch: string) => a + ch.toUpperCase());
/** The land parcel a point (local metres) lies on. */
function landAt(b: YieldBundle, toLocal: (lon: number, lat: number) => XY, p: XY): LandParcel | undefined {
  return (b.land ?? []).find((lp) => lp.rings.some((rg) => inRing(p, rg.map(([lon, lat]) => toLocal(lon, lat)))));
}
/** The in-fill affordable housing bonus, Housing SEPP chapter 2: up to 30% more height and floor space for 15% of the floor area as affordable housing. */
const BONUS_SHARE = 0.3;
const FUTURE_DONE = new WeakMap<YieldBundle, Map<FutureRule, YieldStudy['future']>>();
/**
 * The future context round the site, worked out once a bundle (it is asked for at every turn of the study). Each lot
 * with its zone, its height of building in metres (none where mapped as an RL), its floor space ratio (the lot's own,
 * or, a bundle from before it, a building's on it) and whether the capacity study holds it (a building on it of low
 * development potential: a strata scheme, a heritage item, a mature or a small site).
 */
function futureOf(b: YieldBundle, toLocal: (lon: number, lat: number) => XY, site: XY[], efficiency: number, rule: FutureRule): YieldStudy['future'] {
  const byRule = FUTURE_DONE.get(b) ?? FUTURE_DONE.set(b, new Map()).get(b)!;
  const done = byRule.get(rule);
  if (done) return done;
  // (what stands today is read against the town as it stands: no future round it. Z. 2026-11.)
  if (rule === 'none') { const none = { buildings: [], replaced: b.context.map(() => false), held: 0, tooSmall: 0, lots: 0, rule }; byRule.set(rule, none); return none; }
  const local = (rg: number[][]) => rg.map(([lon, lat]) => toLocal(lon, lat));
  const parcels = parcelsOf(b);
  const buildings = b.context.map((cb) => { const rg = local(cb.rings[0] ?? []); return { cb, rg, c: rg.length ? rg.reduce((t, p) => ({ x: t.x + p.x / rg.length, y: t.y + p.y / rg.length }), { x: 0, y: 0 }) : null }; });
  const lotRings = parcels.map((pc) => pc.rings.map(local).filter((rg) => rg.length >= 3));
  const within = (p: XY, rings: XY[][]) => rings.filter((rg) => inRing(p, rg)).length % 2 === 1;
  const onLot = (i: number) => buildings.filter((bd) => bd.c && within(bd.c, lotRings[i]));
  // A lot the capacity study holds stands as it is: a strata scheme, a heritage item, a mature development. A small
  // site is not held: it cannot build alone, and is joined with the lots next to it, as a developer assembles a block
  // (Z. 2026-11: "for amalgamation we should apply amalgamations of small sites together").
  const smallOnly = (reason?: string) => /^a site of /.test(reason ?? '');
  const heldLot = (i: number) => onLot(i).some((bd) => bd.cb.capacity?.mark === 'cross' && !smallOnly(bd.cb.capacity.reason));
  // Each lot's height limit and ratio, by the rule of the path the neighbours are drawn round: the same the site's
  // own scheme takes (Z. 2026-11: "the future context should be the same rule for our site and the other site; if we
  // go LEP + 30 there should be applied for neighbours").
  //  - lep: its LEP's height and ratio.
  //  - bonus: 30% over both, the in-fill affordable housing bonus, on every lot that redevelops, as on the site.
  //  - lmr: the Housing SEPP's low and mid-rise chapter's where it gives the lot more (its distance from the centre
  //    taken as the site's and its own from the site, so no lot is brought nearer than it is).
  //  - tod: the SEPP's TOD controls' where they give it more, the site being in a TOD area.
  //  - height: its LEP's height with no ratio over it, as the site's envelope filled to its height.
  const share = rule === 'bonus' ? futureBonusShare(b) : 0;
  const lots: FutureLot[] = parcels.map((pc, i) => {
    const hobM = pc.hob && !/rl|ahd/i.test(pc.hob.units) ? pc.hob.value : undefined;
    const fsr = pc.fsr ?? onLot(i).map((bd) => bd.cb.controls?.fsr).find((v) => !!v);
    const lot: FutureLot = { rings: lotRings[i], zone: pc.zone, hobM, fsr, held: heldLot(i) };
    if (rule === 'bonus') return { ...lot, bonus: share };
    if (rule === 'height') return { ...lot, fsr: undefined };
    if (rule === 'lmr' || rule === 'tod') {
      const outer = lotRings[i][0] ?? [], c = outer.length ? outer.reduce((t, q) => ({ x: t.x + q.x / outer.length, y: t.y + q.y / outer.length }), { x: 0, y: 0 }) : { x: 0, y: 0 };
      const pol: { hobM: number; fsr: number; permits?: boolean; minLandSqm?: number; maxStoreys?: number } | undefined = rule === 'lmr'
        ? (b.lmrCentre ? lmrForLot(pc.zone, b.lmrCentre.distanceM + Math.hypot(c.x, c.y), hobM, fsr) : undefined)
        : todForLot(pc.zone, hobM, fsr);
      if (pol) return { ...lot, hobM: pol.hobM, fsr: pol.fsr, ...(pol.permits ? { permits: true } : {}), ...(pol.minLandSqm ? { minLandSqm: pol.minLandSqm } : {}), ...(pol.maxStoreys ? { maxStoreys: pol.maxStoreys } : {}) };
    }
    return lot;
  });
  // (the bonus on every building that redevelops, whatever its size: the site's own path has no threshold)
  const fc = futureContext(lots, b.roads.filter((r) => !r.tunnel).map((r) => local(r.coords)), site, { efficiency, bonusMinGfaSqm: 0 });
  const named = fc.buildings.map((fb) => {
    const nums = fb.lots.flatMap((i) => parcels[i].numbers ?? []);
    const c = fb.ring.reduce((t, p) => ({ x: t.x + p.x / 4, y: t.y + p.y / 4 }), { x: 0, y: 0 });
    const way = COMPASS[Math.round(((Math.atan2(c.x, c.y) * 180) / Math.PI + 360) / 45) % 8];
    return { ...fb, name: nums.length ? `No. ${numberLine(nums)}, ${way}` : `lot${fb.lots.length > 1 ? 's' : ''} to the ${way}` };
  });
  const replaced = buildings.map((bd) => !!bd.c && fc.buildings.some((fb) => fb.lots.some((i) => within(bd.c!, lotRings[i]))));
  const out = { buildings: named, replaced, held: fc.held, tooSmall: fc.tooSmall, lots: fc.developed.filter(Boolean).length, rule };
  byRule.set(rule, out);
  return out;
}

/** The share the affordable housing bonus adds, as the site's own bonus path takes it (yield_assumptions.json's, or 30%). */
const futureBonusShare = (b: YieldBundle) => b.assumptions?.affordableBonus ?? BONUS_SHARE;

/**
 * The rule the neighbours' futures rise by round each path: the same its own scheme takes. What stands today has none
 * round it; a path within the LEP's controls (rebuilt as it stands, within the controls, reshaped) has the neighbours
 * at their LEP's; the affordable bonus has them 30% over; the low and mid-rise and the TOD paths have them under those
 * chapters; the envelope filled to its height has them to theirs with no ratio.
 */
export type FutureRule = 'none' | 'lep' | 'bonus' | 'lmr' | 'tod' | 'height';
const FUTURE_RULE: Record<Scenario['id'], FutureRule> = {
  standsToday: 'none', rebuiltAsStands: 'lep', withinControls: 'lep', reshaped: 'lep', affordableBonus: 'bonus', lowMidRise: 'lmr', tod: 'tod', envelopeToHeight: 'height',
};
/** What a rule is called on the sheets: what the neighbours rise to. */
const FUTURE_WORDS: Record<FutureRule, string> = {
  none: '', lep: 'its LEP height and ratio', bonus: 'its LEP height and ratio and the 30% bonus over them, as the scheme', lmr: 'the low and mid-rise height and ratio, as the scheme',
  tod: 'the TOD controls\' height and ratio, as the scheme', height: 'its LEP height with no ratio over it, as the scheme',
};
/** The neighbours' futures by a rule. */
function futureBy(b: YieldBundle, s: YieldStudy, rule: FutureRule): YieldStudy['future'] {
  return process.env.YIELD_FUTURE_POLICY === 'lep' && rule !== 'none' ? s.future : futureOf(b, s.toLocal, s.ring, s.base.assumptions.residentialEfficiency, rule);
}
/** The study as a path reads it: the neighbours' futures by that path's own rule. */
function studyFor(b: YieldBundle, s: YieldStudy, id: Scenario['id']): YieldStudy {
  const future = futureBy(b, s, FUTURE_RULE[id]);
  return future === s.future ? s : { ...s, future };
}
/** How many buildings on how many lots each rule gives the neighbours, for the paths the study draws: "LEP: 12 buildings on 31 lots; with the bonus: 12 on 31". */
function futureCounts(b: YieldBundle, s: YieldStudy): string {
  const NAME: Record<FutureRule, string> = { none: '', lep: 'by the LEP', bonus: 'with the bonus', lmr: 'low and mid-rise', tod: 'TOD', height: 'to the height' };
  const rules = [...new Set(scenarioRows(b, s).map((sc) => FUTURE_RULE[sc.id]))].filter((r) => r !== 'none');
  return rules.map((r) => { const f = futureBy(b, s, r); return `${NAME[r]}: ${fmt(f.buildings.length)} ${f.buildings.length === 1 ? 'building' : 'buildings'} on ${fmt(f.lots)} lots${f.tooSmall ? `, ${fmt(f.tooSmall)} too small even joined` : ''}`; }).join('; ');
}
/** The neighbours' futures round a path, by its own rule: none round what stands today. */
export function pathFuture(b: YieldBundle, s: YieldStudy, id: Scenario['id']): YieldStudy['future'] {
  return studyFor(b, s, id).future;
}
/** The rule of the path the study leads with, for the pages before any path: the low and mid-rise or the TOD chapter where the site's scheme is theirs, else the LEP. */
const leadRule = (s: YieldStudy): FutureRule => (s.lmrY ? 'lmr' : s.todY ? 'tod' : 'lep');

// ---- compliance: sun, shadow and separation -----------------------------------------
//
// Each drawn path tested against the Apartment Design Guide on its massing:
// the hours of mid-winter sun each of its apartments gets (4A, lib/
// solarAccess.ts), with the neighbours as they stand and as their controls
// let them rise; the shadow it adds to the parks, the heritage items and the
// residential land round about (3B-2); and how far it stands from each
// building near it against the separation asked between them (3F-1, lib/
// separation.ts). Worked out once a bundle and path: the path's compliance
// spread, the controls table and the open formats all ask.

/** The hours of mid-winter sun the apartments are held to (ADG 4A-1's for the council, or yield_assumptions.json's), and the neighbours' open ground. */
export function sunRule(b: YieldBundle): { hours: number; where: string; known: boolean; custom: boolean; neighbourHours: number; continuous: boolean } {
  const adg = adgSunHours(b.controls.lgaName);
  const set = b.assumptions?.sun;
  const hours = set?.hours ?? adg.hours;
  return { hours, where: set?.hours ? 'from yield_assumptions.json' : adg.where, known: adg.known,
    custom: set?.hours !== undefined || set?.neighbourHours !== undefined || set?.continuous !== undefined, neighbourHours: set?.neighbourHours ?? hours, continuous: !!set?.continuous };
}

/** A path's compliance: its apartments' sun, the shadow it adds and its separations, with what was measured them on. */
export interface PathSun {
  y: YieldResult;
  apartments?: ApartmentSun;
  shadow?: AddedShadow;
  /** Which kinds of land the bundle let the shadow be measured on: zones on the lots (parks, homes), the heritage items' outlines. */
  measured: Record<ShadeKind, boolean>;
  /** The land the shadow was measured on, local metres, as the shadow's `shadedTargets` index it. */
  targets: ShadeTarget[];
  /** Each building within the ADG's largest separation of the scheme, not across a street: its separation, and its name on the plan. */
  separation: (SeparationRow & { name: string })[];
  /** And each building of the future context near it: can the neighbours still develop beside it? */
  separationBuiltOut: (SeparationRow & { name: string })[];
  /**
   * Each face's hours of sun, cell by cell (lib/solarAccess.ts facadeSun). The roofs are not read: an apartment's sun
   * is on its facade (Z. 2026-11: "the roof shouldn't be counted, coloured like that: we care only for facades").
   */
  facades: FacadeFace[];
  /** Its faces at each whole hour from 9 to 3 on the shortest day: the cells in sun, and the share of its facade that is (the views from the sun). */
  moments: FacadeMoment[];
}

/** The study's result behind a path, where the path has a scheme. */
const pathResult = (s: YieldStudy, id: Scenario['id']): YieldResult | undefined =>
  id === 'standsToday' ? s.standing : id === 'withinControls' ? (s.noScheme ? undefined : s.base) : id === 'reshaped' ? s.reshaped?.y : id === 'tod' ? s.todY : id === 'lowMidRise' ? s.lmrY : id === 'affordableBonus' ? s.bonus : id === 'envelopeToHeight' ? s.max : id === 'rebuiltAsStands' ? s.retained : undefined;

const SUN_DONE = new WeakMap<YieldBundle, Map<Scenario['id'], PathSun | null>>();
/** A metre and a storey's floor, for the nominal two storeys the massing draws a neighbour of no recorded height at. */
const UNKNOWN_HEIGHT_M = 6.2;

/** The sun and shadow of a path, or undefined where it builds nothing. */
export function pathSun(b: YieldBundle, s0: YieldStudy, id: Scenario['id']): PathSun | undefined {
  const done = SUN_DONE.get(b) ?? SUN_DONE.set(b, new Map()).get(b)!;
  if (done.has(id)) return done.get(id) ?? undefined;
  // (built out, the neighbours rise by the path's own rule; what stands today has no future round it)
  const s = studyFor(b, s0, id);
  const y = pathResult(s, id);
  if (!y || !y.storeys) { done.set(id, null); return undefined; }
  const { lon, lat } = siteLonLat(b);
  const local = (rg: number[][]) => rg.map(([x, yy]) => s.toLocal(x, yy));
  // the neighbours as the massing draws them: at their recorded heights, a nominal two storeys where none is recorded;
  // built out, those on a lot the future context redevelops give way to its footprint, to its height
  const context: Block[] = [], future: Block[] = [];
  b.context.forEach((cb, i) => {
    const rg = local(cb.rings[0] ?? []);
    if (rg.length < 3) return;
    const z1 = cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M;
    context.push({ rings: [rg], z0: 0, z1 });
    if (!s.future.replaced[i]) future.push({ rings: [rg], z0: 0, z1 });
  });
  for (const fb of s.future.buildings) future.push({ rings: [fb.ring], z0: 0, z1: fb.heightM });
  const rule = sunRule(b);
  const apartments = apartmentSun(y, {
    boundary: s.ring, blank: edgeKinds(s.ring, s.fronts).map((k) => k !== 'front'), lat, lon, context,
    future: s.future.buildings.length ? future : undefined, hoursRequired: rule.hours, continuous: rule.continuous,
  });
  // the land the shadow is measured on: the parks (public recreation, national parks), the residential lots, the heritage items; none on the site
  const centre = (rg: XY[]) => rg.reduce((t, p) => ({ x: t.x + p.x / rg.length, y: t.y + p.y / rg.length }), { x: 0, y: 0 });
  const targets: ShadeTarget[] = [];
  const parcels = parcelsOf(b);
  for (const pc of parcels) {
    const rings = pc.rings.map(local).filter((rg) => rg.length >= 3);
    const zone = (pc.zone ?? '').trim().toUpperCase();
    if (!rings.length || inRing(centre(rings[0]), s.ring)) continue;
    if (/^(RE1|C1)$/.test(zone)) targets.push({ kind: 'park', rings });
    else if (/^R[1-5]$/.test(zone)) targets.push({ kind: 'home', rings });
  }
  for (const h of b.heritageItems ?? []) {
    const rings = h.rings.map(local).filter((rg) => rg.length >= 3);
    if (rings.length && !inRing(centre(rings[0]), s.ring)) targets.push({ kind: 'heritage', rings });
  }
  const standing: Block[] = standingOf(b, s).map((e) => ({ rings: e.rings, z0: 0, z1: e.heightM ?? (e.storeys ? e.storeys * y.assumptions.residentialF2F : 0) })).filter((e) => e.z1 > 0);
  const shadow = addedShadow({
    scheme: schemeBlocks(y), standing, context, roofs: context.map((c) => c.rings[0]), site: s.ring, targets, lat, lon, hoursRequired: rule.neighbourHours,
  });
  const zoned = parcels.some((pc) => pc.zone);
  // the separations: the scheme's built tiers, and each neighbour in storeys (3.1 m each, two where no height is
  // recorded, as the massing draws it) today, and each building of the future context
  // a tier built to its side boundaries (a podium, the shops) has blank walls there, which the ADG asks no separation of
  const tiers = y.tiers.filter((t) => t.side > 0 || t.existing).map((t) => ({ rings: t.plate, from: t.from, to: Math.min(t.to, y.storeys) })).filter((t) => t.to >= t.from && t.rings.length);
  const storeysOf = (m: number) => Math.max(1, Math.round(m / 3.1));
  const near: { rings: XY[][]; storeys: number; name: string }[] = [];
  const named = parcels.map((pc) => ({ pc, rings: pc.rings.map(local) }));
  b.context.forEach((cb, i) => {
    const rg = local(cb.rings[0] ?? []);
    if (rg.length < 3) return near.push({ rings: [], storeys: 0, name: '' });
    const lot = named.find(({ rings }) => rings.filter((r) => inRing(centre(rg), r)).length % 2 === 1)?.pc;
    // its lot's number where the plan writes one, and which way it lies from the site, so two on one lot are told apart
    const c = centre(rg), way = COMPASS[Math.round(((Math.atan2(c.x, c.y) * 180) / Math.PI + 360) / 45) % 8];
    const name = lot?.numbers?.length ? `No. ${numberLine(lot.numbers)}, ${way}` : `building to the ${way}`;
    near.push({ rings: [rg], storeys: cb.known && cb.heightM > 0 ? storeysOf(cb.heightM) : 2, name });
  });
  const separation = separations(tiers, near, s.ring, s.fronts).map((r) => ({ ...r, name: near[r.index].name }));
  // the sun on each face, cell by cell, today and built out
  const facades = facadeSun(y, { context, future: s.future.buildings.length ? future : undefined, lat, lon, boundary: s.ring, blank: edgeKinds(s.ring, s.fronts).map((k) => k !== 'front') });
  const builtOut = separations(tiers, s.future.buildings.map((fb) => ({ rings: [fb.ring], storeys: fb.storeys })), s.ring, s.fronts)
    .map((r) => ({ ...r, name: `${s.future.buildings[r.index].name} · ${FOOTPRINTS[s.future.buildings[r.index].type].label}, ${s.future.buildings[r.index].storeys} st` }));
  const moments = facadeSunAt(y, facades, { context, lat, lon });
  const out: PathSun = { y, apartments, shadow, measured: { park: zoned, home: zoned, heritage: b.heritageItems !== undefined }, targets, separation, separationBuiltOut: builtOut, facades, moments };
  done.set(id, out);
  return out;
}

/** n of total as a whole percentage. */
const pctOf = (n: number, total: number) => `${total ? Math.round((100 * n) / total) : 0}%`;
/** ADG 4A-1: ✓ where 70% meet the hours with today's neighbours and with their futures, the dash where only today's do, ✗ where today's do not. */
function sunOk(a: ApartmentSun | undefined): boolean | null {
  if (!a?.total) return null;
  const meets = (n: number) => n >= 0.7 * a.total - 1e-9;
  return !meets(a.meeting) ? false : a.future && !meets(a.future.meeting) ? null : true;
}
/** ADG 4A-2: no more than 15% with no sun at all, as sunOk reads it. */
function noSunOk(a: ApartmentSun | undefined): boolean | null {
  if (!a?.total) return null;
  const meets = (n: number) => n <= 0.15 * a.total + 1e-9;
  return !meets(a.none) ? false : a.future && !meets(a.future.none) ? null : true;
}
/** ADG 3B-2 asks overshadowing minimised, which is a judgement: ✓ where the scheme adds none to the land measured, the dash otherwise. */
function shadowOk(p: PathSun | undefined): boolean | null {
  if (!p?.shadow) return null;
  const any = SHADE_KINDS.some((k) => p.shadow!.peak[k]);
  return any ? null : SHADE_KINDS.some((k) => p.measured[k]) ? true : null;
}
const clock = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return `${h > 12 ? h - 12 : h}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'pm' : 'am'}`; };
const KIND_WORD: Record<ShadeKind, string> = { park: 'parks', heritage: 'heritage items', home: 'homes' };
/** The kinds as a path's table counts what it shades: "lots 4 · heritage 1". */
const KIND_SHORT: Record<ShadeKind, string> = { park: 'parks', heritage: 'heritage', home: 'lots' };
/** What the shadow does to one kind of land, in a few words: "none", "120 m² at 9 am", "not measured". */
function shadeWords(p: PathSun, k: ShadeKind): string {
  if (!p.measured[k]) return 'not measured';
  const pk = p.shadow?.peak[k];
  return pk ? `${fmt(Math.round(pk.sqm / 10) * 10 || Math.round(pk.sqm))} m² at ${clock(pk.clockMin)}` : 'none';
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** ADG 3F-1: ✓ where every neighbour near stands clear of the separation today and built out, ✗ where one is short of it even with a blank face today, the dash otherwise. */
function separationOk(p: PathSun | undefined): boolean | null {
  if (!p) return null;
  const all = [...p.separation, ...p.separationBuiltOut].map((r) => r.today);
  return p.separation.some((r) => r.today.status === 'short') ? false : all.every((x) => x.status === 'clear') ? true : null;
}
/** The separations in a few words: "3 neighbours within 24 m: 1 short, 1 holds with a blank face". */
function separationWords(p: PathSun): string {
  const n = p.separation.length;
  if (!n) return 'no building recorded within 24 m, across a street aside';
  const worst = (r: SeparationRow) => (r.today.status === 'short' || r.future?.status === 'short' ? 'short' : r.today.status === 'blank' || r.future?.status === 'blank' ? 'blank' : 'clear');
  const short = p.separation.filter((r) => worst(r) === 'short').length, blank = p.separation.filter((r) => worst(r) === 'blank').length;
  return `${n} ${n === 1 ? 'building' : 'buildings'} within 24 m: ${[short ? `${short} short` : '', blank ? `${blank} holding with a blank face` : '', n - short - blank ? `${n - short - blank} clear` : ''].filter(Boolean).join(', ')}`;
}
/** The residential lots the scheme shades, and those it takes below the hours, in a few words. */
function homesWords(p: PathSun): string {
  const h = p.shadow?.homes;
  if (!h?.touched) return '';
  return `${h.touched} ${h.touched === 1 ? 'lot' : 'lots'} shaded${h.fallBelow ? `, ${h.fallBelow} below ${h.hoursRequired} h` : ''}${h.cutFurther ? `, ${h.cutFurther} already below cut further` : ''}`;
}

// ---- the table's rows ---------------------------------------------------------

export interface YieldRow {
  label?: string;
  controls?: string[];
  proposed?: string[];
  /** true complies, false does not, null for a row the design has still to answer. */
  ok?: boolean | null;
  section?: boolean;
  head?: boolean;
}

const fmt = (v: number, dp = 0) => v.toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const sqm = (v: number) => `${fmt(Math.round(v))} sqm`;
const m1 = (v: number) => `${fmt(v, v % 1 ? 1 : 0)}m`;
const ARCH_WORDS: Record<YieldResult['archetype'], string> = {
  residential: 'Residential flat building',
  mixed: 'Shop-top housing: shops on the ground floor, apartments above',
  commercial: 'Commercial building: offices over a podium',
  none: 'No apartment or commercial building type for this zone',
};
const USE_WORD: Record<Use, string> = { retail: 'retail', residential: 'residential', commercial: 'commercial' };
const titleWords = (t: string) => t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const rate = (v: number) => (v < 1 && v > 0 && Math.abs(1 / v - Math.round(1 / v)) < 0.01 ? `1 per ${Math.round(1 / v)}` : fmt(v, v % 1 ? 1 : 0));

const UNIT_NAME: Record<UnitKind, string> = { studio: 'Studio', one: '1 Bedroom', two: '2 Bedroom', three: '3 Bedroom', four: '4 Bedroom' };
const UNIT_SHORT: Record<UnitKind, string> = { studio: 'studio', one: '1 bed', two: '2 bed', three: '3 bed', four: '4 bed' };

/** The kinds of apartment the mix has a share of (or that a count landed on), smallest first. */
const inMix = (y: YieldResult): UnitKind[] => UNIT_KINDS.filter((k) => y.assumptions.mix[k] > 0 || y.units[k] > 0);

export function yieldRows(b: YieldBundle, s: YieldStudy = yieldStudy(b)): YieldRow[] {
  const y = s.base, a = y.assumptions, c = b.controls, A = b.siteAreaSqm ?? 0;
  const rows: YieldRow[] = [];
  const apartments = y.archetype === 'residential' || y.archetype === 'mixed';
  const storeyWord = (n: number) => `${n} ${n === 1 ? 'storey' : 'storeys'}`;

  rows.push({ label: 'SITE INFO', section: true });
  rows.push({ label: 'ADDRESS', controls: [b.siteAddress] });
  rows.push({ label: 'DP', controls: [b.lotDescription] });
  rows.push({ label: 'SITE AREA', controls: A ? [sqm(A), '(cadastral boundary, confirm against survey)'] : ['—'] });
  rows.push({ label: 'FRONTAGES', controls: s.frontageLengths.length ? s.frontageLengths.map((f) => `${f.name}: ${fmt(f.lengthM, 1)}m`) : ['No street frontage found along the boundary'] });
  if (b.groundRL) rows.push({ label: 'GROUND LEVEL', controls: [`RL ${b.groundRL.min.toFixed(1)}–${b.groundRL.max.toFixed(1)} AHD at the corners`] });
  const ex = existingSummary(b.existing ?? []);
  if (ex) rows.push({ label: 'STANDS TODAY', controls: [
    `${ex.count === 1 ? 'a building' : `${ex.count} buildings`} of ${ex.storeys ? `~${ex.storeys} storeys${ex.heightM ? ` (${m1(Math.round(ex.heightM * 10) / 10)})` : ''}` : 'unrecorded height'}, ${sqm(ex.footprintSqm)} footprint`,
    'on the site — redevelopment forgoes it (see SCENARIOS)'] });

  rows.push({ label: 'PROJECT SUMMARY', section: true });
  if (y.archetype === 'none') {
    rows.push({ label: 'BUILDING TYPE', controls: [`${c.zoneCode ?? 'The zone'} ${c.zonePurpose ?? ''} takes no residential flat building,`.replace(/\s+/g, ' '), 'shop-top housing or office building: the study gives the', 'floor space ratio\'s floor area alone.'] });
  } else if (s.noScheme) {
    rows.push({ label: 'BUILDING TYPE', controls: [ARCH_WORDS[y.archetype]] });
    rows.push({ label: 'NO SCHEME', controls: [noSchemeSentence(b, s)] });
  } else {
    rows.push({ label: 'BUILDING TYPE', controls: [ARCH_WORDS[y.archetype]] });
    if (apartments) rows.push({
      label: 'RESIDENTIAL MIX',
      controls: [
        ...inMix(y).map((k) => `${UNIT_NAME[k]}: ${y.units[k]}`),
        `TOTAL UNITS: ${y.units.total}`,
      ],
    });
    const pct = (v: number) => `${fmt(v * 100, (v * 100) % 1 ? 1 : 0)}%`;
    if (y.gfaByUse.retail) rows.push({ label: 'RETAIL AREA (sqm)', controls: [`${sqm(y.gfaByUse.retail)} GFA, ground floor`, `${sqm(y.gfaByUse.retail * a.retailNlaRatio)} NLA at ${pct(a.retailNlaRatio)}`] });
    if (y.gfaByUse.commercial) rows.push({ label: 'COMMERCIAL AREA (sqm)', controls: [`${sqm(y.gfaByUse.commercial)} GFA`, `${sqm(y.gfaByUse.commercial * a.commercialNlaRatio)} NLA at ${pct(a.commercialNlaRatio)}`] });
    rows.push({ label: 'GROSS FLOOR AREA', controls: [`${sqm(y.gfa)}${A ? ` (FSR ${(y.gfa / A).toFixed(2)}:1)` : ''}`, y.governs === 'fsr' ? 'the floor space ratio governs' : y.governs === 'envelope' ? 'the envelope governs: the FSR is not reached' : 'no FSR is mapped: the height governs'] });
    rows.push({ label: 'BUILDING', controls: [`${storeyWord(y.storeys)}, ${m1(Math.round(y.heightM * 10) / 10)} to the roof${y.storeys < y.storeysByHeight ? ` (the height allows ${y.storeysByHeight})` : ''}`] });
    const kindsOfSpace = [apartments ? `${y.parking.residents} resident, ${y.parking.visitors} visitor` : '', y.parking.nonResidential ? `${y.parking.nonResidential} ${y.gfaByUse.retail ? 'retail' : 'commercial'}` : ''].filter(Boolean).join(', ');
    rows.push({ label: 'CAR PARKING', controls: [
      `${kindsOfSpace}: ${y.parking.total} spaces`,
      `${y.parking.basementLevels} basement ${y.parking.basementLevels === 1 ? 'level' : 'levels'}`] });
  }

  const lep = (c.epiName ?? 'LOCAL ENVIRONMENTAL PLAN').toUpperCase().replace('LOCAL ENVIRONMENTAL PLAN', 'LEP');
  rows.push({ label: lep, section: true });
  rows.push({ head: true });
  rows.push({ label: 'LAND USE', controls: [[c.zoneCode, c.zonePurpose].filter(Boolean).join(' - ') || '—'], proposed: y.archetype === 'none' ? ['—'] : [ARCH_WORDS[y.archetype], 'permissibility to confirm in the land use table'], ok: y.archetype === 'none' || s.noScheme ? null : true });
  if (s.hob) {
    const ctl = s.hob.rl ? [`RL ${fmt(s.hob.value, 1)}`, s.hob.metres ? `about ${m1(Math.round(s.hob.metres))} above the ground` : 'ground level unknown'] : [m1(s.hob.value)];
    const top = y.heightM ? (s.hob.rl && b.groundRL ? [`RL ${fmt(b.groundRL.mean + y.heightM, 1)}`, `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}`] : [`${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}`]) : ['—'];
    rows.push({ label: 'BUILDING HEIGHT', controls: ctl, proposed: top, ok: y.heightM ? y.heightM <= (s.hob.metres ?? Infinity) + 1e-6 : null });
  } else rows.push({ label: 'BUILDING HEIGHT', controls: ['No height of building control mapped'], proposed: ['—'], ok: null });
  rows.push({ label: 'FLOOR SPACE RATIO', controls: [c.fsr ? `${c.fsr.toFixed(2)}:1` : 'No FSR control mapped'], proposed: [A && y.gfa ? `${(y.gfa / A).toFixed(2)}:1` : '—'], ok: c.fsr && y.gfa ? y.gfa <= c.fsr * A + 1 : null });
  rows.push({ label: 'GROSS FLOOR AREA', controls: c.fsr && A ? [sqm(c.fsr * A), `(${c.fsr.toFixed(2)} x ${sqm(A)} site area)`] : ['—'], proposed: y.gfa ? [sqm(y.gfa)] : ['—'], ok: c.fsr && y.gfa ? y.gfa <= c.fsr * A + 1 : null });
  rows.push({ label: 'MIN. LOT SIZE', controls: [c.minLotSizeSqm ? sqm(c.minLotSizeSqm) : 'No minimum lot size mapped'], proposed: [A ? sqm(A) : '—'], ok: c.minLotSizeSqm && A ? A >= c.minLotSizeSqm : null });
  rows.push({ label: 'HERITAGE', controls: c.heritage.length ? c.heritage.map((h) => `${h.name}${h.significance ? ` (${h.significance})` : ''}`) : ['No heritage item mapped on the site'], proposed: c.heritage.length ? ['A heritage impact statement is needed'] : ['—'], ok: c.heritage.length ? null : undefined });

  // with no scheme there is nothing to count against the parking rates or the ADG: the table stops at the LEP
  if (y.archetype !== 'none' && !s.noScheme) {
    const basis = s.parkingSet === 'custom' ? 'from yield_assumptions.json' : PARKING_RATES[s.parkingSet].basis;
    rows.push({ label: 'PARKING', section: true });
    rows.push({ head: true });
    if (apartments) {
      const p = a.parking, u = y.units;
      // Four bedrooms at the three-bedroom rate, as the Guide's "three or more" reads, unless set apart.
      const fourApart = p.four !== p.three;
      rows.push({ label: 'RESIDENTIAL CAR PARKING', controls: [
        `${rate(p.one)} space per studio and 1 bedroom`, `${rate(p.two)} per 2 bedroom, ${rate(p.three)} per 3 bedroom${fourApart ? `, ${rate(p.four)} per 4 bedroom` : ' or more'}`, `(${basis})`],
        proposed: [`${fmt(u.studio + u.one)} x ${fmt(p.one, 1)} + ${fmt(u.two)} x ${fmt(p.two, 1)} + ${fmt(u.three + (fourApart ? 0 : u.four))} x ${fmt(p.three, 1)}${fourApart && u.four ? ` + ${fmt(u.four)} x ${fmt(p.four, 1)}` : ''}`, `= ${y.parking.residents} spaces`], ok: true });
      rows.push({ label: 'VISITOR CAR PARKING', controls: [`${rate(p.visitor)} dwellings`.replace(/^1 per (\d+) dwellings$/, '1 space per $1 dwellings')], proposed: [`= ${y.parking.visitors} spaces`], ok: true });
    }
    if (y.gfaByUse.retail || y.gfaByUse.commercial) rows.push({ label: `${y.gfaByUse.retail ? 'RETAIL' : 'COMMERCIAL'} CAR PARKING`, controls: [`${rate(a.parking.nonResidentialPerSqm)} sqm GFA`.replace(/^1 per (\d+) sqm GFA$/, '1 space per $1 sqm GFA')], proposed: [`= ${y.parking.nonResidential} spaces`], ok: true });
    rows.push({ label: 'BICYCLE PARKING', controls: [apartments ? `${rate(a.bicycles.perDwelling)} per dwelling, ${rate(a.bicycles.visitorPerDwelling)} visitors` : '', y.gfaByUse.retail || y.gfaByUse.commercial ? `${rate(a.bicycles.nonResidentialPerSqm)} sqm of other floor area` : ''].filter(Boolean), proposed: [`= ${y.parking.bicycles} spaces`], ok: true });
    rows.push({ label: 'MOTORCYCLE PARKING', controls: [`1 space per ${a.motorcycleEvery} car spaces`], proposed: [`= ${y.parking.motorcycles} spaces`], ok: true });
    rows.push({ label: 'BASEMENT', controls: [`${a.basementSqmPerSpace} sqm a car space with its aisles,`, `${Math.round(a.basementCoverage * 100)}% of the site a level`], proposed: [`${y.parking.total} spaces: ${y.parking.basementLevels} ${y.parking.basementLevels === 1 ? 'level' : 'levels'}`] });
  }

  if (apartments && !s.noScheme) {
    rows.push({ label: 'APARTMENT DESIGN GUIDE', section: true });
    rows.push({ head: true });
    const held = y.tiers.some((t) => t.held === 'depth');
    rows.push({ label: '2E. BUILDING DEPTH', controls: ['12–18m glass line to glass line'], proposed: [held ? `plates held to ${m1(a.maxDepth)} deep` : 'the envelope is within the depth'], ok: true });
    const sun = pathSun(b, s, 'withinControls'), rule = sunRule(b);
    if (sun?.shadow) rows.push({ label: '3B. OVERSHADOWING', controls: ['Overshadowing of neighbouring properties', 'minimised during mid winter (3B-2)', 'shadow added, 21 June 9 am – 3 pm, at its most'],
      proposed: [...SHADE_KINDS.map((k) => `${KIND_WORD[k]}: ${shadeWords(sun, k)}`), homesWords(sun) ? `${homesWords(sun)} (half the open ground in sun ${rule.neighbourHours} h)` : ''], ok: shadowOk(sun) });
    rows.push({ label: '3D. COMMUNAL OPEN SPACE', controls: ['Minimum 25% of the site', `= ${sqm(y.adg.communalOpenSpaceSqm)}`], proposed: ['on the podium roof or the ground: to design'], ok: null });
    const ds = y.adg.deepSoil;
    rows.push({ label: '3E. DEEP SOIL ZONE', controls: [`7% of the site${ds.minDimension ? `, ${ds.minDimension}m minimum dimension` : ''}`, `= ${sqm(ds.requiredSqm)}`], proposed: ds.possible ? [`${sqm(ds.groundFreeSqm)} of the site is clear of the ground floor`, 'the basement must stay out of it'] : ['not within this envelope:', 'ADG 3E allows alternatives in centres'], ok: ds.possible });
    rows.push({ label: '3F. VISUAL PRIVACY', controls: [`${a.adgSide4}m to side and rear boundaries to 4 storeys,`, `${a.adgSide8}m to 8 storeys, ${a.adgSide9}m above`, 'and 12, 18 and 24m between buildings'],
      proposed: sun ? ['built into the envelope', `${separationWords(sun)}`] : ['built into the envelope'], ok: sun ? separationOk(sun) : true });
    const ap = sun?.apartments;
    rows.push({ label: '4A. SOLAR AND DAYLIGHT ACCESS', controls: [`70% of apartments receive ${rule.hours} hours direct`, `sunlight 9 am – 3 pm at mid winter${rule.continuous ? ', unbroken' : ''}`, `(${rule.where})`],
      proposed: ap ? [`${pctOf(ap.meeting, ap.total)} (${ap.meeting} of ${ap.total}) with the neighbours as they stand`, ap.future ? `${ap.future.meeting === ap.meeting ? 'the same' : pctOf(ap.future.meeting, ap.total)} with the neighbours built to their controls` : '', 'indicative: the apartments laid along the facades',
        s.reshaped ? `reshaped to comply: ${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} (${s.reshaped.sun.meeting} of ${s.reshaped.sun.total})` : '']
        : ['to be tested in design'], ok: ap ? sunOk(ap) : null });
    if (ap) rows.push({ label: '4A. NO DIRECT SUNLIGHT', controls: ['At most 15% of apartments receive no direct', 'sunlight 9 am – 3 pm at mid winter'],
      proposed: [`${pctOf(ap.none, ap.total)} (${ap.none} of ${ap.total})`, ap.future ? `${ap.future.none === ap.none ? 'the same' : pctOf(ap.future.none, ap.total)} with the neighbours built to their controls` : '',
        s.reshaped ? `reshaped to comply: ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} (${s.reshaped.sun.none} of ${s.reshaped.sun.total})` : ''], ok: noSunOk(ap) });
    rows.push({ label: '4B. NATURAL VENTILATION', controls: ['60% of apartments cross ventilated', 'in the first nine storeys'], proposed: ['to be tested in design'], ok: null });
    const kinds = inMix(y);
    rows.push({ label: '4D. APARTMENT SIZE', controls: ['Studio 35, 1 bed 50, 2 bed 70, 3 bed 90 sqm,', '12 sqm more a bedroom over three (+5 sqm for a second bathroom)'],
      proposed: [`${kinds.map((k) => `${UNIT_SHORT[k]} ${fmt(a.sizes[k])}`).join(', ')} sqm assumed`], ok: kinds.every((k) => a.sizes[k] >= ADG_MINIMUM[k]) });
  }

  const tod = s.tod;
  if (s.bonus || tod) {
    rows.push({ label: 'HOUSING SEPP', section: true });
    if (s.bonus) {
      const x = s.bonus;
      const pct = Math.round((a.affordableBonus) * 100);
      rows.push({ label: 'IN-FILL AFFORDABLE HOUSING', controls: [`Up to ${pct}% more FSR and height where at`, 'least 15% of the GFA is affordable housing', 'for 15 years (eligibility to confirm)'],
        proposed: x.gfa <= y.gfa + 1
          ? ['no gain here: the envelope, not the FSR or the height, governs']
          : [`${sqm(x.gfa)} GFA, ${storeyWord(x.storeys)}`, `${x.units.total} units, about ${Math.round(x.units.total * 0.15)} affordable`] });
    }
    if (tod) {
      // the sentence a line a clause, as the table sets its controls
      const lines = todSentence(tod).split(/(?<=[.:])\s+/);
      const x = s.todY;
      rows.push({ label: tod.regime === 'alternative' ? 'STATION PRECINCT, ALTERNATIVE TOD' : 'TRANSPORT ORIENTED DEVELOPMENT', controls: lines,
        ...(x ? { proposed: [`${sqm(x.gfa)} GFA, ${storeyWord(x.storeys)}`, `${x.units.total} units${x.gfa >= TOD_SEPP.affordableFromSqm ? `, ≈ ${sqm(x.gfa * TOD_SEPP.affordableShare)} affordable` : ''}`] } : {}) });
    }
  }
  return rows;
}

/** A tier's number in its ring: the plan's mark, and the schedule's key to it. */
function tierBadge(x: number, y: number, n: number, r = 2): string {
  return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill="#ffffff" stroke="${yieldInks().envelope}" stroke-width="0.25"/>` +
    `<text x="${x.toFixed(2)}" y="${(y + r * 0.47).toFixed(2)}" text-anchor="middle" font-size="${(r * 1.3).toFixed(2)}" font-weight="700" fill="${ENVELOPE}">${n}</text>`;
}

// ---- the drawings ------------------------------------------------------------------

/** Each use's colour in the massing and the plan: the style's own tints for the residential, retail and commercial land (the deck's three where a style lacks one). */
const USE_FILL: Record<Use, string> = { residential: '#f0c9a6', retail: '#e69ea1', commercial: '#a9cfe9' };
const USE_CATEGORY: Record<Use, string> = { residential: 'r4', retail: 'retail', commercial: 'commercial' };
/** The zone whose ePlanning colour a shop's or an office's floors take where the style keeps those colours (Canary). */
const USE_ZONE: Record<'retail' | 'commercial', string> = { retail: 'E1', commercial: 'E2' };
/**
 * What is built on the site, in every style: the homes white, the shops and the offices a light and a mid grey, in a
 * black line (Z. 2026-11: "don't do yellow buildings anywhere"; "colour should have only what we really care about in
 * a drawing, the rest can be black and white in the yield … or have colourful outlines, but not fills"). It was each
 * style's colour: Canary's yellow, Flamingo's salmon, Kingfisher's pale blue. YIELD_SCHEME_FILL draws the homes in
 * another colour, to compare.
 */
function useFill(u: Use): string {
  if (u === 'residential' && process.env.YIELD_SCHEME_FILL) return process.env.YIELD_SCHEME_FILL;
  return BUILT_FILL[u];
}
const BUILT_FILL: Record<Use, string> = { residential: '#ffffff', retail: '#e4e4e4', commercial: '#d2d2d2' };
/** What is built on the site drawn in its line: on a plan, in a massing (drawing units), and in a key. */
const BUILT_LINE = { ink: '#000000', plan: 0.5, massing: 0.3, key: 0.35 };
/**
 * The yield's quieter inks, from the palette rather than greys: the neighbours in the transit family's tint, their
 * futures a lighter glass of it, what stands on the site in the activity family's, the envelopes and kerbs in the
 * transit ink.
 */
function yieldInks() {
  const B = INK.blue, O = INK.orange;
  // Heron's line model: what stands on the site a light grey in its heavy outline
  // (what stands on the site as what is built is: white in its black line; Heron, a light grey in its heavy outline)
  const standing = deckLook().id === 'heron' ? '#ececec' : BUILT_FILL.residential;
  return { context: tint(B.solid, 0.5), contextEdge: inkFor(B.solid, 0.42), future: B.light, futureEdge: B.line, standing, envelope: ENVELOPE, kerb: inkFor(B.solid, 0.4) };
}
/** The accent's pen: the height plane over the site, the hatch of a study plan. (The site's own boundary is SITE_LINE.) */
const siteInk = () => deckLook().accent;
/**
 * The site's boundary on every drawing of the deck: a chain line, dash and dot, in the site's own red, as a boundary
 * is drawn on a site plan and as the site analysis sheet draws it (`siteDash` in its look: "boundary path, red
 * dash-dot"). Z. 2026-11: "the black site border line is too thick. I think the border of the site is drawn
 * differently, usually with a red centre-dot line, please check it." Its width and its dashes are millimetres on
 * paper, on a plan and on the ground of a massing alike. (It was one very thick black line, 1.4 mm on a plan: "our
 * site, very thick black"; and before that the accent's, dashed and fine, with a tint of it on the ground. It has no
 * white casing over the first page's photograph: "no white outlines on black lines".)
 */
const SITE_LINE = { plan: 0.7, massing: 0.6, dash: [4.6, 1.3, 0.9, 1.3] };
/** The site's line's ink: the style's site colour (Heron's black and white alone, black). */
const siteLineInk = () => tpl().site;
/** The site's chain line at a width: its dashes in proportion. */
const siteDash = (w: number) => SITE_LINE.dash.map((v) => Number(((v * w) / SITE_LINE.plan).toFixed(2)));
/** A neighbour's colour in the massing: its zone's, bold, as the plan tints its lot — the ePlanning colour where the style keeps it, the category's elsewhere. */
function zoneInk(zone: string | undefined, look: DeckLook): string | null {
  // Heron's line model: every neighbour a white volume
  if (look.id === 'heron') return '#ffffff';
  if (!zone) return null;
  // Kingfisher and Flamingo light and glossy: a pastel cut of the zone's colour
  const soft = (c: string) => (massingInks().pastel ? tint(c, 0.6) : c);
  if (look.zones === 'lep') return soft(vivid(zoneFill(zone), 0.45, 0.5));
  const cat = zoneToCategory(zone), c = cat ? look.categories.find((x) => x.id === cat) : undefined;
  return c ? soft(vivid(c.fill, 0.5, 0.5)) : null;
}
/** A view from the sun: a cell of the facade in sun at that moment, the style's sun yellow (its 3–4 h band), and one in shadow, a mid grey. */
const sunEyeInks = () => ({ sun: sunBands()[4].fill, shade: '#b9b9b9' });
/** The trees' inks for the key. */
function treeInks() { const M = massingInks(); return deckLook().id === 'heron' ? { fill: '#ffffff', edge: '#1a1a1a' } : { fill: M.tree, edge: shade(M.tree, 0.7) }; }
/** What the massing's note says of its trees, its streets and its traffic, for the page's sources line. */
const treesNote = (b: YieldBundle) => (b.trees?.length
  ? ` The massing's trees are crowns read off the aerial photograph (NSW Imagery), their size indicative${b.trees.some((t) => t.source !== 'aerial') ? ', and the trees OpenStreetMap or the council records' : ''}; its streets run kerb to kerb.`
  : '') + ' The cars, vans, trucks, buses, cyclists and walkers on its streets are there for scale, not counted.';
/** The photograph under the plan and the massing: where the style draws on the aerial and the deck read one over this site. */
const photoOf = (b: YieldBundle): (AerialResult & { extent: Extent }) | null =>
  b.aerial?.tiles.length && b.aerial.extent ? (b.aerial as AerialResult & { extent: Extent }) : null;
/**
 * A zone's colour as a line: its bold colour, darkened where it is too light to carry a line on white (a yellow, a
 * pale green). The zones are shown by outlines alone, on white buildings: Z. 2026-11, after the neighbours went
 * black and white, "use colours for zoning for plan and isometry, but only on outlines; don't make very colourful
 * fills or shades". Heron, black and white and one colour, has none. YIELD_ZONE_EDGES=0 draws the plain outlines.
 */
/**
 * How a style colours its zones' lines and the massing's walls (Z. 2026-11, on Canary's isometric in the mapped pinks
 * and blue: "this colouring, this shading style would be better for Kingfisher; Canary has different colours … more
 * colour, like this", with Canary's solar view, its walls in the sun's greens, lemons, oranges and blues):
 * - `pastel` (Kingfisher): the zone's ePlanning colour as mapped, a soft pink, salmon or blue, the line and the walls
 *   turned from the light; what is built a light blue.
 * - `bands` (Canary): the colours of the report's isometric (its built form page): each neighbour in the colour of
 *   its storeys, blue for one or two, green for three or four, yellow, red (massingInks().bands), on its outline and
 *   its shaded walls, on the plans too; what is built shaded in the site's colour, as that page draws what stands on
 *   the site. Its zones keep their mapped ePlanning colours where they are drawn as areas (the first page).
 *   (Z. 2026-11: "the colours for Canary are still off, please use the same colours you use for the isometry in the
 *   report".)
 * - `vivid` (YIELD_CANARY_ZONES=vivid): the zone's hue at the saturation of Canary's sun colours, what is built sky blue.
 * - `grey`: the zone's colour as mapped on the lines, the walls grey (YIELD_CANARY_ZONES=grey).
 */
type ZoneTone = 'pastel' | 'vivid' | 'grey' | 'bands';
function zoneTone(look: DeckLook): ZoneTone | null {
  if (look.id === 'kingfisher') return 'pastel';
  if (look.zones === 'lep') { const t = process.env.YIELD_CANARY_ZONES as ZoneTone | undefined; return t === 'pastel' || t === 'grey' || t === 'vivid' ? t : 'bands'; }
  return null;
}
/** A colour as a line on white: itself, a step deeper where it is too light to carry one (the report's yellow). */
const lineOf = (c: string) => inkFor(c, 0.62);
/** The colour of a building's storeys in the report's isometric (massingInks().bands); null where no height is recorded. */
function bandInk(cb: { heightM?: number; known?: boolean } | undefined): string | null {
  return cb && cb.known && cb.heightM && cb.heightM > 0 ? massingInks().bands[heightBandOf(cb.heightM)] : null;
}
/**
 * A neighbour in a white model and on a plan: the line round it and the ink its walls are shaded toward. Its zone's
 * colour, or (Canary) the colour of its storeys as the report's isometric draws it.
 */
function neighbourTone(cb: { heightM?: number; known?: boolean; controls?: { zone?: string } } | undefined, zone: string | undefined, look: DeckLook, cls?: LandClass): { line: string | null; shade: string | null } {
  // (where the land is read: by how hard its property is to buy, in every style but Heron's line model)
  // (the massing is about height: the town stays a white model, and a strata scheme alone takes its colour, the one
  // class a buyer must see in it; every class is on the land page. All of them in their colours, YIELD_ISO_TOWN=classes.)
  if (cls && look.id !== 'heron' && process.env.YIELD_ISO_TOWN !== 'zones') {
    if (cls !== 'strata' && process.env.YIELD_ISO_TOWN !== 'classes') return { line: null, shade: null };
    const c = landInks()[cls]; return { line: lineOf(c), shade: isoShadeMode() === 'grey' ? null : c };
  }
  if (zoneTone(look) === 'bands') { const c = bandInk(cb); return { line: c ? lineOf(c) : null, shade: isoShadeMode() === 'grey' ? null : c }; }
  return { line: zoneLine(zone, look), shade: isoShadeOf(zone, look) };
}
/**
 * The solar access views' lines, on paper, millimetres: the site's line, the outline round what is built and its
 * edges. A width in the drawing's own metres, right for a massing framed wide, came out several times as heavy on a
 * view framed close on the building (Z. 2026-11: "the site line and volume lines seem to be too thick").
 */
const SOLAR_LINES = { view: { site: 0.5, outline: 0.35, edge: 0.2 }, eye: { site: 0.4, outline: 0.3, edge: 0.16 } };
/** Every building round the scheme on a solar access view: a light grey, no colour on it (Z. 2026-11: "in solar analysis, make all surrounding buildings grey"). */
const SOLAR_TOWN = '#e2e2e2';
/** Whether a white model draws the neighbours' futures in blue: a path's own spread, in every style but Heron's. */
const futureBlue = (scheme: Scheme) => !scheme.facades && !scheme.camera && deckLook().id !== 'heron' && process.env.YIELD_ISO_TOWN !== 'zones';
/** The site's colour as the report's isometric draws what stands on it: at full strength in Canary. */
const siteShade = () => vivid(tpl().site, 0.6, 0.5);
/** A zone's mapped colour at the saturation of Canary's sun colours: its hue kept, saturated, its lightness down a step in proportion (R2's pink stays lighter than R3's salmon). */
function vividZone(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0;
  if (d > 1e-6) h = (max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  const L = l * VIVID_ZONE.light, S = d > 1e-6 ? Math.max(VIVID_ZONE.sat, d / (1 - Math.abs(2 * l - 1))) : 0;
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p2 = 2 * L - q;
  const ch = (t: number) => { t = (t + 1) % 1; const v = t < 1 / 6 ? p2 + (q - p2) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p2 + (q - p2) * (2 / 3 - t) * 6 : p2; return Math.round(v * 255).toString(16).padStart(2, '0'); };
  return `#${ch(h + 1 / 3)}${ch(h)}${ch(h - 1 / 3)}`;
}
const VIVID_ZONE = { sat: 0.9, light: 0.86 };
function zoneLine(zone: string | undefined, look: DeckLook): string | null {
  if (look.id === 'heron' || !zone) return null;
  const tone = zoneTone(look);
  if (tone === 'vivid' && process.env.YIELD_ZONE_LINE !== 'vivid') return vividZone(zoneFill(zone));
  if ((tone === 'pastel' || tone === 'bands') && process.env.YIELD_ZONE_LINE !== 'vivid') return zoneFill(zone);
  // Where the style keeps the ePlanning colours (Canary): the zone's mapped colour itself, a swatch of its palette.
  // The massing's bold cut of it (zoneInk) brings R2's pink and R3's salmon to one red, which as
  // a fill passed and as a line is the same line; and a town outlined in that red is lost against the separations'
  // red figures and the height plane's red dashes. YIELD_ZONE_LINE=vivid draws the bold cut, to compare.
  // (exactly as mapped: Z. 2026-11, "swap for Canary"; it was a step darker, to carry a line on white)
  if (tone === 'grey' && process.env.YIELD_ZONE_LINE !== 'vivid') return zoneFill(zone);
  const c = zoneInk(zone, look);
  return c ? inkFor(c, 0.5) : null;
}
const zoneEdgesOn = () => process.env.YIELD_ZONE_EDGES !== '0' && deckLook().id !== 'heron';
/**
 * The white model's shade in a colour, not grey (Z. 2026-11, on the massing's grey walls: "try to make a colourful
 * volume shadow here, don't use grey"): the ink a wall turned from the light takes. `zone`: each neighbour its zone's
 * colour, lightened, what is built Canary's light blue; `blue`: every wall Canary's light blue; `warm`: the shadow
 * plan's peach; `grey`: as it was. YIELD_ISO_SHADE picks; Heron has its line model.
 */
type IsoShade = 'grey' | 'zone' | 'blue' | 'warm';
const isoShadeMode = (): IsoShade => (process.env.YIELD_ISO_SHADE as IsoShade | undefined) ?? 'zone';
function isoShadeOf(zone: string | undefined, look: DeckLook, built = false): string | null {
  const mode = isoShadeMode(), tone = zoneTone(look);
  if (look.id === 'heron' || mode === 'grey' || tone === 'grey') return null;
  if (mode === 'blue') return ISO_SHADE.blue;
  if (mode === 'warm') return ISO_SHADE.warm;
  if (built) return tone === 'bands' ? siteShade() : tone === 'vivid' ? ISO_SHADE.sky : ISO_SHADE.blue;
  // (the zone's own colour, as its outline is: the mapped colour, or its vivid cut, where the style keeps them)
  const line = zoneLine(zone, look);
  return line ? (tone ? line : mix(line, '#ffffff', 0.45)) : ISO_SHADE.blue;
}
/** The massing's shades: the mapped mid blue (E2's), R5's pale pink, and Canary's sky blue (its sun's 1–2 h). */
const ISO_SHADE = { blue: '#b4c6e7', warm: '#ffd9d9', sky: '#7fa8ff' };
/** A neighbour's outline in its zone's colour on a path's plan: its width, millimetres. */
const ZONE_EDGE_PLAN = 0.5;
/** The lot in a zone, as the style's context sheet tints the land: its category's fill and texture, or its ePlanning colour. */
function lotFill(zone: string | undefined, look: DeckLook): { key: string; fill: Fill } | null {
  if (!zone) return null;
  if (look.zones === 'lep') return { key: zone.toUpperCase(), fill: { bg: tint(zoneFill(zone), LEP_OPACITY) } };
  const cat = zoneToCategory(zone), c = cat ? look.categories.find((x) => x.id === cat) : undefined;
  return c ? { key: c.id, fill: categoryFill(c, look.ground, look.tintScale) } : null;
}
/** A neighbour's future, over what stands: a pale glass, dashed, light enough to see the proposal through. */
const FUTURE_OPACITY = 0.18, FUTURE_DASH = '1.4,0.8';
/** The tier badges' ink in the deck's tables, set once for the sheet's CSS. */
const ENVELOPE = '#6a6a6a';
/** What stands on the site today, where a scenario keeps it. */

/**
 * What a page draws on the site: a scheme of the study's (its faces coloured by their hours of sun, where they were
 * read), or what stands there today, or neither (the site alone); `behind` turns the camera to the opposite corner,
 * so a compliance sheet's second view shows the faces the first hides.
 */
interface Scheme { y?: YieldResult; facades?: FacadeFace[]; behind?: boolean; /** The town in white, so the scheme's colours read alone (the compliance sheets). */ mono?: boolean; /** How much town round the site the frame takes in, metres (FOCUS_M where unset). */ focusM?: number; standing?: { rings: XY[][]; heightM?: number; storeys?: number }[];
  /** A view from somewhere else than the massing's own corner: a view from the sun, at its bearing and altitude. With `lit`, the cells of `facades` in sun at that moment, face by face: each drawn in sun or in shadow, not in its hours. */
  camera?: { azimuthDeg: number; elevationDeg: number }; lit?: boolean[][];
  /** The drawing's scale, millimetres to the metre, where a set of views share one. */
  scale?: number }


/** The storey heights the study builds to: the bottom and the top of storey s. */
const storeyZ = storeyLevels;

/**
 * The massing's axonometric (render/axonometric.ts): the camera off the main frontage's corner; the neighbours
 * each in its zone's colour, as the plan tints its lot, with its future over it; the proposal's tiers, or what
 * stands, in the site's own inks; the streets, the lots, the trees and the height plane.
 */
/** How much town round the site the massing's frame is fitted to, in metres beyond the site's bounds; the town runs on past the frame. */
const FOCUS_M = 40;
/** The outward normal of the site's main frontage, its longest: a massing's camera stands out along it. */
function frontNormalOf(s: YieldStudy): XY {
  const kinds = edgeKinds(s.ring, s.fronts);
  let signed = 0;
  for (let i = 0; i < s.ring.length; i++) { const u = s.ring[i], v = s.ring[(i + 1) % s.ring.length]; signed += u.x * v.y - v.x * u.y; }
  let nx = 0, ny = -1, best = -1;
  s.ring.forEach((p, i) => {
    if (kinds[i] !== 'front') return;
    const q = s.ring[(i + 1) % s.ring.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy);
    if (l > best) { best = l; nx = signed > 0 ? dy / l : -dy / l; ny = signed > 0 ? -dx / l : dx / l; }
  });
  return { x: nx, y: ny };
}
/** A path's massing, the whole page to itself: closer, the massing the larger for it (a page as high again shows no more of a frame its width governs). */
const FOCUS_FULL_M = 14;
function axonometric(b: YieldBundle, s: YieldStudy, box: { x: number; y: number; w: number; h: number }, scheme: Scheme, id: string): string {
  const y = scheme.y;
  const Y = yieldInks();
  const look = deckLook();
  const M = massingInks();
  // The main frontage's outward normal; the camera stands out along it.
  let { x: nx, y: ny } = frontNormalOf(s);
  if (scheme.behind) { nx = -nx; ny = -ny; }
  // The town round the site as far as the frame can show, and past it: the frame is fitted to the site and FOCUS_M of
  // town round it, and what is drawn runs out to its every edge (the pipeline reads the town this far).
  const reach = Math.max(...s.ring.map((p) => Math.hypot(p.x, p.y))) + 230;
  const local = (rg: number[][]) => rg.map(([lon, lat]) => s.toLocal(lon, lat));
  // (each neighbour's land class, by its address in the capacity study; a building on land not read keeps its zone's or its storeys' colour)
  const classOf = new Map((b.land ?? []).map((lp) => [lp.address, landClass(lp)] as const));
  const neighbours = b.context.map((cb, i) => {
    const nt = neighbourTone(cb, cb.controls?.zone, look, cb.capacity ? classOf.get(cb.capacity.address) : undefined);
    return {
      rings: [local(cb.rings[0] ?? [])].filter((rg) => rg.length >= 3),
      heightM: cb.known ? cb.heightM : undefined,
      fill: zoneInk(cb.controls?.zone, look) ?? M.noHeight,
      // (the white model's neighbours: each outlined in its zone's colour, or its storeys', its walls shaded in it)
      // (not on the solar access views: every building round the scheme grey, the colour the facades' sun alone)
      ...(scheme.mono && !scheme.facades && zoneEdgesOn() && nt.line ? { edge: nt.line } : {}),
      // (not on the solar access views: their colour is the facades' sun)
      ...(scheme.mono && !scheme.facades && nt.shade ? { shade: nt.shade } : {}),
    };
  });
  const z = y ? storeyZ(y) : undefined;
  // (a solar access view, or a view from the sun: its lines' widths on paper)
  const SOLAR = scheme.facades ? (scheme.camera ? SOLAR_LINES.eye : SOLAR_LINES.view) : null;
  const built: Prism[] = [];
  if (y && z) y.tiers.forEach((t, ti) => {
    const top = Math.min(t.to, y.storeys);
    if (top < t.from || !t.plate.length) return;
    // each face's cells in the colour of their band of hours (a face's a and b run the way that keeps the building on
    // the left; its edge in the plate may run the other way)
    const cells = (scheme.facades ?? []).flatMap((f, fi) => {
      if (f.tier !== ti || f.blank) return [];
      const p = t.plate[f.ring][f.edge], same = Math.hypot(f.a.x - p.x, f.a.y - p.y) < 1e-6;
      // (a view from the sun: a cell in sun at that moment, or in shadow)
      const fillOf = (c: FacadeFace['cells'][number], ci: number) => (scheme.lit ? (scheme.lit[fi]?.[ci] ? sunEyeInks().sun : sunEyeInks().shade) : bandOf(c.hours).fill);
      return f.cells.map((c, ci) => ({ ring: f.ring, edge: f.edge, t0: same ? c.t0 : 1 - c.t1, t1: same ? c.t1 : 1 - c.t0, z0: z.bottom(c.storey), z1: z.top(c.storey), fill: fillOf(c, ci), flat: true }));
    });
    // (its roof in the colour itself, as its plan and the keys draw it: lit, it was a paler yellow than theirs; white
    // where its facades are coloured by their sun, the roof not being counted: Z. 2026-11, "make the roof white")
    const roofFill = cells.length ? '#ffffff' : useFill(t.use);
    built.push({ rings: t.plate, z0: z.bottom(t.from), z1: z.top(top), fill: useFill(t.use), roofFill, edge: BUILT_LINE.ink, edgeW: BUILT_LINE.massing, ...(SOLAR ? { edgeMm: SOLAR.edge } : {}), ...(!scheme.facades && isoShadeOf(undefined, look, true) ? { shadeInk: isoShadeOf(undefined, look, true)! } : {}), windows: true, storeys: Array.from({ length: top - t.from }, (_, i) => z.top(t.from + i)), ...(cells.length ? { cells } : {}) });
  });
  // What stands, at its recorded height, its storeys ruled; one with none recorded at a nominal two, dashed.
  for (const e of scheme.standing ?? []) {
    const known = !!(e.heightM || e.storeys);
    const top = e.heightM ?? (e.storeys ? e.storeys * 3.1 : 6.2);
    const n = e.storeys ?? Math.max(1, Math.round(top / 3.1));
    // (Heron's line model draws a tone as a hatch, the closer the darker: what stands on the site in a close one, as the report's built form draws it)
    built.push({ rings: e.rings, z0: 0, z1: top, fill: look.id === 'heron' ? '#b0b0b0' : Y.standing, ...(look.id === 'heron' ? {} : { roofFill: Y.standing }), ...(!scheme.facades && isoShadeOf(undefined, look, true) ? { shadeInk: isoShadeOf(undefined, look, true)! } : {}), edge: BUILT_LINE.ink, edgeW: BUILT_LINE.massing, ...(SOLAR ? { edgeMm: SOLAR.edge } : {}), dashed: !known, windows: known, storeys: Array.from({ length: n - 1 }, (_, i) => ((i + 1) * top) / n) });
  }
  const scene: AxoScene = {
    ring: s.ring, frontNormal: { x: nx, y: ny }, reach, neighbours, built,
    roads: b.roads.filter((r) => !r.tunnel).map((r) => ({ coords: local(r.coords), hierarchy: r.hierarchy, name: r.name })),
    kerbs: (b.kerbs ?? []).map((kl) => local(kl.coords)),
    lots: parcelsOf(b).map((lot) => ({ rings: lot.rings.map(local), park: lot.zone ? zoneToCategory(lot.zone) === 'openSpace' : false })),
    trees: (b.trees ?? []).map((tr) => ({ p: s.toLocal(tr.lon, tr.lat), r: Math.max(1.2, Math.min(8, tr.canopyM / 2)) })),
    hob: s.hob?.metres && !scheme.facades ? { metres: s.hob.metres, note: `HEIGHT OF BUILDING PLANE ${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}, ` : ''}${fmt(Math.round(s.hob.metres))}m ABOVE THE GROUND, ABOVE THE FRAME` } : undefined,
    // (no envelope and no height plane on the solar access views: their dashed lines, drawn over everything, crossed the volumes they stand behind)
    envelopes: y && z && !scheme.facades ? y.tiers.map((t) => ({ rings: t.envelope, z: z.top(t.to) })) : [],
    // (the neighbours' futures: the headroom over the town, in the style's blue on a path's own spread; grey on the solar views)
    inks: { site: siteInk(), future: scheme.mono ? (futureBlue(scheme) ? tint(paletteRamp()[0], 0.22) : '#ffffff') : Y.future, futureEdge: scheme.mono ? (futureBlue(scheme) ? paletteRamp()[0] : '#8f8f8f') : Y.futureEdge, ...(scheme.mono && futureBlue(scheme) ? { futureOpacity: 0.6, futureEdgeW: 0.22 } : {}), envelope: Y.envelope, kerb: Y.kerb, siteLine: ((mm: number) => ({ ink: siteLineInk(), w: mm, mm, dash: siteDash(mm) }))(SOLAR ? SOLAR.site : SITE_LINE.massing) },
    ...(SOLAR ? { silhouetteMm: SOLAR.outline, ...(look.id === 'heron' ? {} : { townFill: SOLAR_TOWN }) } : {}),
    mono: scheme.mono,
    // (a path's own spread keeps the style's trees, people and traffic; the solar access views stay white, their colour the facades' sun)
    ...(scheme.mono && !scheme.facades && process.env.YIELD_ISO_ENTOURAGE !== 'white' ? { entourage: 'style' as const } : {}),
    // (a view from the sun is today's town alone, as its count is: no future over it, no tree, no traffic)
    futures: scheme.camera ? [] : s.future.buildings.map((fb) => ({ rings: [fb.ring], heightM: fb.heightM })),
    ...(scheme.camera ? { camera: scheme.camera, bare: true, ...(scheme.scale ? { scale: scheme.scale } : {}) } : {}),
    // (always: white in a white town, what is built is told by its heavy black outline)
    silhouette: true,
    treesOnSite: !scheme.y,
    focusM: scheme.focusM ?? FOCUS_M,
  };
  return drawAxonometric(scene, box, id);
}


/** "26", or "26–30" for a lot with a run of numbers, ranged or one by one. */
function numberLine(nums: string[]): string {
  if (nums.length <= 1) return (nums[0] ?? '').replace('-', '–');
  const ints = nums.flatMap((t) => t.split('-')).map((t) => parseInt(t, 10));
  if (!ints.every((v) => Number.isFinite(v))) return nums[0];
  const lo = Math.min(...ints), hi = Math.max(...ints);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/** "HOB = 18m", or "HOB = RL 45" where the plan limits height by level, as the site analysis writes it. */
const hobLine = (h: { value: number; units: string }) => {
  const fig = h.value % 1 ? h.value.toFixed(1) : String(h.value);
  return /rl|ahd/i.test(h.units) ? `HOB = RL ${fig}` : `HOB = ${fig}m`;
};

/** What a compliance plan lays over the ground: the scheme's shadows, the land it shades, the separations as dimension lines. */
interface PlanMarks {
  /** The envelope's own shadow at named hours, outlined (or, `outline` false, only named at its far end), in `ink` where given. */
  shadows?: { rings: XY[][]; label: string; ink?: string; outline?: boolean; /** A solid contour, not a dashed outline. */ solid?: boolean }[];
  /**
   * The envelope's own shadow as contours: the ground in it at least k of the hours, k = 1 … 7, each band (`rings` less
   * `inner`, the next level in) in its tone, or a gradient across it from `a` to `b` (local metres), and edged.
   */
  bands?: { rings: XY[][]; inner: XY[][]; fill: string | { a: XY; b: XY; from: string; to: string }; edge?: string }[];
  /** The neighbours' shadows (or every building's) as contours, under the envelope's own: as `bands`, unedged. */
  groundBands?: { rings: XY[][]; inner: XY[][]; fill: string | { a: XY; b: XY; from: string; to: string } }[];
  /** The envelope's own shadow as a sweep: each hour's in its own colour, translucent, outlined and named at its far end. */
  sweep?: { rings: XY[][]; fill: string; edge: string; label: string; alpha: number }[];
  /** Every building's shadow, an hour at a time: the neighbours' hulls and the scheme's own, laid one hour over the last. */
  hours?: { hulls: XY[][]; scheme: XY[][] }[];
  /** The ground only the scheme shades, at one hour or more: hatched over its shadow. */
  added?: XY[][];
  shaded?: XY[][][];
  dims?: { a: XY; b: XY; label: string; /** what is asked of it, written small under the line: "min 12 m" */ asked?: string; ink: string; /** a dash attribute for the line, where the status is told by it */ dash?: string; /** it holds (not short): it may be left off where a nearer building on its line is dimensioned */ holds?: boolean }[];
  /** How the shadows are drawn: the envelope's ink and each layer's strength, the neighbours', and whether the layers darken what is under them. */
  look?: { own?: string; oAlpha?: number; nInk?: string; nAlpha?: number; multiply?: boolean; /** The white buildings' outline, where it is not black, and their fill, where it is not white. */ nLine?: string; nFill?: string; /** False: no street number written on the lots. */ numbers?: boolean; /** The site's line, where it is not black. */ siteLine?: string; /** What is built on the site filled in this colour. */ plate?: string; /** The other buildings' outline, its width, millimetres. */ nLineW?: number };
}
/**
 * A separation's ink, and a compliance mark's: clear, holding only with a blank face, short. Green, amber and red;
 * in Heron, black and white and one colour, black, black dashed (blankDash) and its accent.
 */
const statusInks = (): Record<'clear' | 'blank' | 'short', string> =>
  deckLook().id === 'heron' ? { clear: '#1a1a1a', blank: '#1a1a1a', short: deckLook().accent } : { clear: '#2f8f55', blank: '#c98a12', short: '#c8372d' };
/** The dash of a separation that holds only with a blank face, where its ink is the clear one's (Heron): told apart by the line, not by a colour. */
const blankDash = () => (deckLook().id === 'heron' ? ' stroke-dasharray="1.1 0.7"' : '');
/** The neighbours' shadows' ink: a neutral grey, so only the envelope's own shadow, in the site's accent, carries a colour. */
const shadowInk = () => '#3a3c41';
/** Each hour's shadow at this opacity, the hours laid over each other, as the report lays them; n hours deep, the tint this. */
const HOUR_ALPHA = 0.16, stackedAlpha = (n: number) => 1 - (1 - HOUR_ALPHA) ** n;
/** On a path's plan each hour is lighter, and darkens what is under it: seven of them still leave the lot lines and the numbers to read. */
const PLAN_HOUR_ALPHA = 0.1;
/**
 * Canary's colours for the shadows as contours, exact swatches of its palette, palest to deepest: four bands, the
 * ground in shadow one or two hours, three or four, five or six, all seven (CONTOUR_HOURS). Pink, the residential
 * zones' (R5, R2, R3, R4); orange, the C zones' (C4, C3, C2, C1); warm, its yellows to R4's red; blue, its blues (the
 * neighbours' shadows, where they are contours of their own). Z. 2026-11: "swap for Canary" (they were steps between
 * its colours, seven a ramp).
 */
const CANARY_SHADOW_RAMPS = {
  pink: ['#ffd9d9', '#ffa6a3', '#ff776e', '#ff483b'],
  orange: ['#ffda96', '#f7c568', '#f0ae3c', '#e69900'],
  warm: ['#fff6bf', '#ffe766', '#f0ae3c', '#ff483b'],
  blue: ['#e3ebf8', '#b4c6e7', '#8ea9db', '#7f9fd9'],
};
/** The hours in shadow each contour band starts at: one or two, three or four, five or six, all seven. */
const CONTOUR_HOURS = [1, 3, 5, 7];
/** A sweep's colour each hour, 9 am to 3 pm, exact swatches: pink to lilac (R3, R2, R1, IN1, IN3, E4, E5), or yellow to red. */
const CANARY_SWEEPS = {
  'pink-lilac': ['#ff776e', '#ffa6a3', '#ffcfff', '#deb8f5', '#c595e8', '#9999ff', '#9966ff'],
  'yellow-red': ['#ffd400', '#f7c568', '#f0ae3c', '#e69900', '#ff776e', '#ff483b', '#c8231a'],
};
/**
 * The separations on a path's plan: black, the distance over each line and what is asked under it (Z. 2026-11: "make the
 * dims there black"). They were green, amber and red by their status, which the criteria table beside the plan marks.
 */
const DIM_INK = '#000000';
/** What is asked of a separation, written small under its line: a grey, so the distance reads first. */
const DIM_ASKED_INK = '#6a6a6a';
/** A contour band of the envelope's shadow: nearly opaque, the lot lines faint through it. */
const BAND_OPACITY = 0.88;
/** The scheme's own shadow on it, in a colour of its own: each hour a little stronger than a neighbour's grey, so its colour holds where it falls on theirs. */
const OWN_HOUR_ALPHA = 0.15;
/**
 * Every other building on a shadow plan whose town is grey: the light grey of the solar access views' town, in their
 * grey line (Z. 2026-11, on a solid mid grey: "the grey is too dark, it should look like the grey in isometric views").
 */
const TOWN_GREY = { fill: '#e2e2e2', line: '#8f8f8f', w: 0.22 };
/**
 * The town's buildings filled in its own colour on a shadow plan (`"town": "blue"`): how much of the colour the fill
 * keeps, the rest white. All of it: the fill is the outline's colour, a solid building over its paler shadows (Z.
 * 2026-11: "the fill of the building should be same as contour"; it was half of it). YIELD_TOWN_FILL draws a paler one.
 */
const TOWN_FILL_TINT = Number(process.env.YIELD_TOWN_FILL ?? 1);
/** The same where three hours alone are drawn (9 am, 12 pm, 3 pm): each layer a firmer tone, so three read as seven did. */
const THREE_HOUR_ALPHA = { neighbours: 0.17, own: 0.26 };
/**
 * The scheme's own shadow on a path's plan: the style's blue, over the neighbours' grey. Chosen from a board of
 * pairs (Z. 2026-11: "the shadow of our design should have a different colour than the others"; then, on it in the
 * accent's red, "not sure with the red shadow", "try different colours for shadows in plan, context shadow and your
 * shadows"): a blue stands apart from the grey and from the separations' red and green written over it, which the
 * red did not. Heron, black and white and one colour, keeps its accent.
 */
const ownShadowOnPlan = () => (deckLook().id === 'heron' ? siteInk() : INK.blue.deep);
/** The envelope's own shadow, in the site's accent so what it adds reads apart from the neighbours' grey. */
const ourShadowInk = () => siteInk();
// (No word on a plan has a white outline round it: Z. 2026-11, "don't do white outlines on texts". A dimension, a
// shadow's hour, a lot's number and a zone's name are written in their ink alone.)
/** The ground only the envelope shades: a hatch in its shadow's ink, outlined. */
const ADDED_HATCH = (ink = ourShadowInk()): Fill => ({ kind: 'hatch', ink: inkFor(ink, 0.22), step: 0.62, w: 0.13, outline: inkFor(ink, 0.22), outlineW: 0.18 });
/** The buildings in plan as the report draws them: white, a grey hairline. */
const PLAN_BUILDING = 'fill="#ffffff" stroke="#6f6f6f" stroke-width="0.18" stroke-linejoin="round"';
/** A building on Heron's line plans: white in a heavy black outline, the figure of a figure-ground plan. */
const LINE_BUILDING = 'fill="#ffffff" stroke="#111111" stroke-width="0.45" stroke-linejoin="round"';
/** A zone's area over the first page's photograph: how strong its tint, and how wide the line round it, millimetres. */
const ZONE_AREA_TINT = 0.16, ZONE_AREA_LINE = 0.7;
/** The surrounding lots filled by their zone over the first page's photograph, the roofs still to be read through it. (It was 0.5; Z. 2026-11: "do this with lower opacity".) */
const ZONE_AREA_FILL = 0.3;
/** The neighbours in black and white on a path's plan: white in a black line, solid black, or a quiet grey. */
const BW_BUILDING = {
  white: 'fill="#ffffff" stroke="#1c1c1c" stroke-width="0.3" stroke-linejoin="round"',
  black: 'fill="#2a2c30" stroke="#ffffff" stroke-width="0.2" stroke-linejoin="round"',
  grey: 'fill="#d3d5d8" stroke="#ffffff" stroke-width="0.3" stroke-linejoin="round"',
} as const;
/** The outline round lots joined as one site: the style's blue, the futures' own; Heron's black. */
const JOINED_INK = () => (deckLook().id === 'heron' ? '#1a1a1a' : paletteRamp()[0]);
/** How much of its class's colour a property's fill keeps on the land page's plan, the rest white: light enough for its figures to read on it. */
const LAND_TINT = 0.4;
/** A park on Heron's line plans: a light hatch, as a site plan marks its green. */
const LINE_PARK: Fill = { bg: '#ffffff', kind: 'hatch', ink: '#b4b4b4', step: 0.7, w: 0.08 };
/** A storey count on a plan: 6 pt Arial, black, as the report's sun page sets them. */
const storeyText = (x: number, y: number, text: string, fill = '#000000') =>
  `<text x="${x.toFixed(2)}" y="${(y + 0.75).toFixed(2)}" text-anchor="middle" font-size="2.117" letter-spacing="0.19" fill="${fill}">${esc(text)}</text>`;

/** A plan drawn: its SVG, the round scale it took, the kerbs it drew, and the zones its frame shows a lot of (codes, upper case). */
interface PlanResult { svg: string; scale: number; kerbs: KerbLine[]; zones: string[] }

/**
 * The envelope in plan, north up, at a round scale, on the ground the site
 * analysis draws, kept to black and grey: the lot lines, the kerbs, the
 * buildings, and in each neighbour's building its street number, zone and
 * height of building; the street names along the roads. Over it each tier's
 * envelope and plate, numbered.
 */
/**
 * `room` is how much wider than the site the plan is drawn; `inset` keeps
 * the north and the bar off the page's edge where the plan runs to it, and
 * `keepOut` holds the boxes (sheet millimetres) a label laid over it covers.
 */
function planView(b: YieldBundle, s: YieldStudy, box: { x: number; y: number; w: number; h: number }, scheme: Scheme, id: string,
  opts: { room?: number; inset?: number; keepOut?: [number, number, number, number][]; /** The photograph under the plan, in every style: the first page's plan has it, the paths' plans do not. */ aerial?: boolean;
    /** The compliance plan's marks: the scheme's shadow at named hours, the land it adds shadow to, and its separations to the buildings near it. */
    marks?: PlanMarks;
    /** A small plan's: no numbers on the neighbours' lots and no tier badges, the shadows and the separations to read. */
    plain?: boolean;
    /** The compliance plan, drawn as the report's sun page: no zone tints, every building white with its storeys, the shadows over the ground in Arial. */
    study?: boolean;
    /** That plan in the plans' colours: each lot tinted by its zone, the buildings in their zones' colours, the scheme in its use's; what it shows unchanged. */
    tinted?: boolean;
    /** The neighbours in black and white, no zone on them: lots untinted, buildings white in a black line, solid black, or grey; each lot's number alone. */
    bw?: 'white' | 'black' | 'grey';
    /** The land page's plan: each property filled by how hard it is to buy, each lot with its dwellings and its land value under its number. */
    land?: LandParcel[];
    /** The lots the future context joins as one site, each group's outline (local metres): dashed round them. */
    joined?: XY[][];
    /** A typical floor drawn inside what is built, where its lowest tier is a bar (floorParts): its apartments, its corridor or gallery, its lifts and stairs; the tiers over it in outline alone. */
    layout?: boolean } = {}): PlanResult {
  const room = opts.room ?? 1.35, inset = opts.inset ?? 0;
  // the report's sun page as it is: white buildings on white ground, grey lines
  const greyPlan = !!opts.study && !opts.tinted;
  const y = scheme.y;
  const xs = s.ring.map((p) => p.x), ys = s.ring.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const scale = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000].find((sc) => (w * room * 1000) / sc <= box.w && (h * room * 1000) / sc <= box.h) ?? 5000;
  const mm = 1000 / scale;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const at = (p: XY): [number, number] => [box.x + box.w / 2 + (p.x - cx) * mm, box.y + box.h / 2 - (p.y - cy) * mm];
  const P = (p: XY): string => at(p).map((v) => v.toFixed(2)).join(',');
  const path = (rg: XY[]) => `M${rg.map(P).join('L')}Z`;
  const line = (rg: XY[]) => `M${rg.map(P).join('L')}`;
  const local = (rg: number[][]) => rg.map(([lon, lat]) => s.toLocal(lon, lat));
  // What is written is kept apart: each word's box, in sheet millimetres.
  type Box = [number, number, number, number];
  const taken: Box[] = [...(opts.keepOut ?? [])];
  const clear = (bx: Box) => bx[0] >= box.x + 1 && bx[2] <= box.x + box.w - 1 && bx[1] >= box.y + 1 && bx[3] <= box.y + box.h - 1
    && !taken.some((t) => bx[0] < t[2] && bx[2] > t[0] && bx[1] < t[3] && bx[3] > t[1]);
  const out: string[] = [];

  // The ground: the lot lines and the kerbs. Each lot, and each building, is
  // also cut to the frame, for where a label can go.
  const fx = box.w / 2 / mm, fy = box.h / 2 / mm;
  const inFrame = (rg: XY[]) => clipRect(rg, cx - fx, cy - fy, cx + fx, cy + fy);
  const centre = (rg: XY[]) => rg.reduce((t, p) => ({ x: t.x + p.x / rg.length, y: t.y + p.y / rg.length }), { x: 0, y: 0 });
  const parcels = parcelsOf(b).map((pc) => {
    const rings = pc.rings.map(local);
    const shown = rings.map(inFrame).filter((rg) => rg.length >= 3);
    return { ...pc, local: rings, shown, site: inRing(centre(rings[0] ?? []), s.ring) };
  });
  const look = deckLook(), t = tpl();
  const Y = yieldInks();
  // Heron draws a line plan, after an architect's site plan: every building white in a heavy black outline, the
  // trees circles with their centres marked, the kerbs and the lot lines fine and grey, the parks in a light hatch
  const linePlan = look.id === 'heron';
  const within = (p: XY, rs: XY[][]) => rs.filter((rg) => inRing(p, rg)).length % 2 === 1;
  // The photograph first, in grey under the style's veil, where the style draws on the aerial and the deck read one.
  const photo = opts.aerial ? photoOf(b) : null;
  if (photo) {
    const e = photo.extent;
    const nw = mercatorToLonLat({ x: e.xmin, y: e.ymax }), se = mercatorToLonLat({ x: e.xmax, y: e.ymin });
    const [X0, Y0] = at(s.toLocal(nw.lon, nw.lat)), [X1, Y1] = at(s.toLocal(se.lon, se.lat));
    const W = X1 - X0, H = Y1 - Y0;
    const frame = `x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"`;
    out.push(`<defs><clipPath id="plan-photo-${id}"><rect ${frame}/></clipPath></defs><g clip-path="url(#plan-photo-${id})"><g style="isolation:isolate">${photo.tiles.map((tile) => `<image href="data/${tile.file}" x="${(X0 + tile.left * W - 0.02).toFixed(2)}" y="${(Y0 + tile.top * H - 0.02).toFixed(2)}" width="${(tile.width * W + 0.04).toFixed(2)}" height="${(tile.height * H + 0.04).toFixed(2)}" preserveAspectRatio="none"/>`).join('')}<rect ${frame} fill="#808080" style="mix-blend-mode:saturation"/></g><rect ${frame} fill="#ffffff" opacity="${look.veil}"/></g>`);
  }
  // Each lot in its zone's tint, as the style's context sheet tints the
  // land, the lots alone so the streets stay white; the site is left to its
  // own marks.
  // Over the first page's photograph the zones are areas, not lots: each zone's lots inside one line of its colour,
  // so the photograph stays the page (Z. 2026-11, on every lot tinted and written with its zone over the aerial:
  // "let's keep the aerial map there, but simplify the zoning"). YIELD_OVERVIEW_ZONES draws the alternatives: a light
  // tint in the line ('both'), the tint alone ('tint'), or each lot tinted as before ('lots'). Heron keeps its hatches.
  const zoneMode: 'lots' | 'outline' | 'tint' | 'both' = photo && look.id !== 'heron' ? ((process.env.YIELD_OVERVIEW_ZONES as 'lots' | 'outline' | 'tint' | 'both' | undefined) ?? 'tint') : 'lots';
  const zoneAreas = zoneMode !== 'lots';
  if (zoneAreas) {
    const byZone = new Map<string, { ink: string; ds: string[] }>();
    for (const pc of parcels) {
      const ink = pc.site || !pc.zone ? null : zoneLine(pc.zone, look);
      if (!ink) continue;
      const key = pc.zone!.trim().toUpperCase();
      (byZone.get(key) ?? byZone.set(key, { ink, ds: [] }).get(key)!).ds.push(...pc.local.map(path));
    }
    const frame = `x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"`;
    let k = 0;
    for (const { ink, ds } of byZone.values()) {
      const d = ds.join('');
      // (the fill the site analysis lays on a lot, where the fill is the page's way of telling the zones; a light tint under a line)
      if (zoneMode !== 'outline') out.push(`<path data-zone-area="1" d="${d}" fill="${ink}" fill-opacity="${zoneMode === 'tint' ? ZONE_AREA_FILL : ZONE_AREA_TINT}"/>`);
      // the line outside the area's edge alone: every lot's outline drawn, and all of it that falls on a lot of the zone masked out
      if (zoneMode !== 'tint') out.push(`<defs><mask id="plan-zone-${id}-${k}" maskUnits="userSpaceOnUse" ${frame}><rect ${frame} fill="#ffffff"/><path d="${d}" fill="#000000"/></mask></defs><path data-zone-edge="1" d="${d}" fill="none" stroke="${ink}" stroke-width="${2 * ZONE_AREA_LINE}" stroke-linejoin="round" mask="url(#plan-zone-${id}-${k++})"/>`);
    }
  }
  if (!greyPlan && !opts.bw && !zoneAreas) {
    const byKey = new Map<string, { fill: Fill; ds: string[] }>();
    for (const pc of parcels) {
      if (pc.site) continue;
      // Heron's line plan (the paths' plans, no photograph): the land left white, the parks alone in a light hatch;
      // each lot's zone is written on it
      const lf = linePlan && !photo ? (pc.zone && zoneToCategory(pc.zone) === 'openSpace' ? { key: 'openSpace', fill: LINE_PARK } : null) : lotFill(pc.zone, look);
      if (!lf) continue;
      // Heron's hatches over the first page's photograph: the paper under them a veil, so the roofs still show
      if (photo && look.id === 'heron') lf.fill = { ...lf.fill, opacity: 0.6 };
      (byKey.get(lf.key) ?? byKey.set(lf.key, { fill: lf.fill, ds: [] }).get(lf.key)!).ds.push(...pc.local.map(path));
    }
    const bb = { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h };
    for (const { fill, ds } of byKey.values()) out.push(fillShape(ds.join(''), bb, fill));
  }
  // The land as a buyer reads it: each property in a tint of its class's colour, under the lot lines and the buildings.
  const landLocal = (opts.land ?? []).map((lp) => ({ lp, local: lp.rings.map((rg) => rg.map(([lon, lat]) => s.toLocal(lon, lat))) }));
  // (a path a ring: the register repeats a strata scheme's polygon, wound either way, and one path of them all cancels itself)
  for (const { lp, local } of landLocal) if (!lp.isSite) for (const rg of local.slice(0, 1)) out.push(`<path data-land="${landClass(lp)}" d="${path(rg)}" fill="${tint(landInks()[landClass(lp)], LAND_TINT)}"/>`);
  const lotLine = greyPlan || opts.bw ? 'stroke="#b4b4b4" stroke-width="0.12"' : zoneAreas ? 'stroke="#ffffff" stroke-width="0.18" opacity="0.75"' : photo || look.lots === 'white' ? 'stroke="#ffffff" stroke-width="0.3"' : `stroke="${t.road}" stroke-width="0.15" opacity="0.6"`;
  out.push(`<path d="${parcels.flatMap((pc) => pc.local.map(path)).join('')}" fill="none" ${lotLine}/>`);
  let kerbs = b.kerbs;
  if (!kerbs) {
    try { kerbs = estimateKerbs(parcels.flatMap((pc) => pc.rings), b.roads, [], []); } catch { kerbs = []; }
  }
  if (kerbs.length) out.push(`<path d="${kerbs.map((kl) => line(local(kl.coords))).join('')}" fill="none" stroke="${greyPlan || linePlan || opts.bw ? '#8c8c8c' : Y.kerb}" stroke-width="${greyPlan || linePlan || opts.bw ? 0.22 : 0.3}" stroke-linecap="round" stroke-linejoin="round"/>`);
  const bldsOf = b.context.map((cb) => ({ cb, rg: local(cb.rings[0] ?? []) })).filter((x) => x.rg.length >= 3);
  const blds = bldsOf.map((x) => x.rg);
  // A line plan's trees: each a circle at its crown's size with its centre marked, under the buildings; none on the
  // site where a scheme clears it, none over the photograph (which shows them)
  if (linePlan && !photo && !opts.study && b.trees?.length) {
    const rings: string[] = [], dots: string[] = [];
    for (const tr of b.trees) {
      const p = s.toLocal(tr.lon, tr.lat), [px, py] = at(p), r = Math.max(1.2, Math.min(8, tr.canopyM / 2)) * mm;
      if (px < box.x - r || px > box.x + box.w + r || py < box.y - r || py > box.y + box.h + r) continue;
      if (scheme.y && inRing(p, s.ring)) continue;
      rings.push(`M${(px - r).toFixed(2)},${py.toFixed(2)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0`);
      dots.push(`M${px.toFixed(2)},${py.toFixed(2)}h0`);
    }
    if (rings.length) out.push(`<g data-plan-trees="1"><path d="${rings.join('')}" fill="none" stroke="#5a5a5a" stroke-width="0.12"/><path d="${dots.join('')}" fill="none" stroke="#5a5a5a" stroke-width="0.4" stroke-linecap="round"/></g>`);
  }
  const marks = opts.marks;
  // The shadows, under the buildings: each hour one translucent layer over the last, a group's opacity so two
  // buildings' shadows in one hour do not stack; where the hours pile up the ground darkens.
  // The neighbours' in grey, then the envelope's own over them in the site's accent: what it adds reads apart.
  const LK = marks?.look;
  const shade = LK?.own ?? ourShadowInk();
  const blend = LK?.multiply ? ' style="mix-blend-mode:multiply"' : '';
  for (const hr of marks?.hours ?? []) if (hr.hulls.length) out.push(`<g opacity="${LK?.nAlpha ?? HOUR_ALPHA}"${blend}><path d="${hr.hulls.map(path).join('')}" fill="${LK?.nInk ?? shadowInk()}" fill-rule="nonzero"/></g>`);
  for (const hr of marks?.hours ?? []) if (hr.scheme.length) out.push(`<g opacity="${LK?.oAlpha ?? HOUR_ALPHA}"${blend}><path d="${hr.scheme.map(path).join('')}" fill="${shade}" fill-rule="evenodd"/></g>`);
  // The envelope's shadow as contours, after a contour map of exposure: each band the ground in its shadow so many of
  // the hours, palest at one hour, deepest at all seven; a band its own tone, or a gradient across the sweep of the
  // day. Each band is the level less the next one in (even-odd), drawn once, so the lot lines still read through.
  const gradDefs: string[] = [];
  const bandFill = (f: string | { a: XY; b: XY; from: string; to: string }, gid: string) => {
    if (typeof f === 'string') return f;
    const [ax, ay] = at(f.a), [bx, by] = at(f.b);
    gradDefs.push(`<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}"><stop offset="0" stop-color="${f.from}"/><stop offset="1" stop-color="${f.to}"/></linearGradient>`);
    return `url(#${gid})`;
  };
  // (the neighbours' first, as contours where they are drawn so, then the envelope's over them)
  (marks?.groundBands ?? []).forEach((bd, k) => {
    if (bd.rings.length) out.push(`<path data-ground-band="${k + 1}" d="${[...bd.rings, ...bd.inner].map(path).join('')}" fill="${bandFill(bd.fill, `plan-gband-${id}-${k}`)}" fill-rule="evenodd" opacity="${BAND_OPACITY}"/>`);
  });
  (marks?.bands ?? []).forEach((bd, k) => {
    if (bd.rings.length) out.push(`<path data-band="${k + 1}" d="${[...bd.rings, ...bd.inner].map(path).join('')}" fill="${bandFill(bd.fill, `plan-band-${id}-${k}`)}" fill-rule="evenodd" opacity="${BAND_OPACITY}"/>`);
  });
  (marks?.bands ?? []).forEach((bd) => { if (bd.edge && bd.rings.length) out.push(`<path d="${bd.rings.map(path).join('')}" fill="none" stroke="${bd.edge}" stroke-width="0.12" stroke-linejoin="round" opacity="0.7"/>`); });
  // … or as a sweep, after a shadow-range diagram: each hour's shadow in its own colour, darkening where they overlap
  for (const sw of marks?.sweep ?? []) if (sw.rings.length) out.push(`<g data-sweep="1" opacity="${sw.alpha}" style="mix-blend-mode:multiply"><path d="${sw.rings.map(path).join('')}" fill="${sw.fill}" fill-rule="evenodd"/></g>`);
  for (const sw of marks?.sweep ?? []) if (sw.rings.length) out.push(`<path d="${sw.rings.map(path).join('')}" fill="none" stroke="${sw.edge}" stroke-width="0.16" stroke-linejoin="round"/>`);
  // where only the envelope shades the ground, at one hour or more: what it would overshadow, hatched
  if (marks?.added?.length) out.push(`<g data-added="1">${fillShape(marks.added.map(path).join(''), { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h }, ADDED_HATCH(shade))}</g>`);
  // The buildings as the style draws them: white in a hairline of their
  // zone family's ink, filled in the family's colour with a white edge, a
  // white line round the photograph's roofs, or a quiet grey where the
  // aerial style has no photograph.
  // the land the scheme adds shadow to, under the buildings that stand on it
  for (const rings of marks?.shaded ?? []) out.push(`<path d="${rings.map(path).join('')}" fill="${shade}" fill-opacity="0.07" fill-rule="evenodd" stroke="${shade}" stroke-width="0.45" stroke-dasharray="0.6,0.6"/>`);
  if (greyPlan && blds.length) out.push(`<path d="${blds.map(path).join('')}" ${linePlan ? LINE_BUILDING : PLAN_BUILDING}/>`);
  else if (linePlan && !photo) { if (blds.length) out.push(`<path d="${blds.map(path).join('')}" ${LINE_BUILDING}/>`); }
  else if (opts.bw === 'white' && zoneEdgesOn() && zoneTone(look) !== 'bands' && !opts.land && blds.length) {
    // white, each in a line of its zone's colour (its lot's zone); black where its lot has none. (Canary's plan keeps
    // every outline black: the storeys' colours are its massing's. Z. 2026-11, on its shadow plan: "keep the outlines
    // of building black there".)
    const byInk = new Map<string, string[]>();
    for (const { cb, rg } of bldsOf) {
      const ink = neighbourTone(cb, parcels.find((pc) => !pc.site && within(centre(rg), pc.local))?.zone, look).line ?? '';
      (byInk.get(ink) ?? byInk.set(ink, []).get(ink)!).push(path(rg));
    }
    for (const [ink, ds] of byInk) out.push(ink ? `<path data-zone-line="1" d="${ds.join('')}" fill="#ffffff" stroke="${ink}" stroke-width="${ZONE_EDGE_PLAN}" stroke-linejoin="round"/>` : `<path d="${ds.join('')}" ${BW_BUILDING.white}/>`);
  }
  // (asked for, the white buildings in a line of another ink: `nLine` of the shadow page's look, the town in blue)
  // (and filled, in a colour of the town's own, no zone's: `nFill`)
  else if (opts.bw === 'white' && LK?.nLine && blds.length) out.push(`<path data-town-line="1" d="${blds.map(path).join('')}" fill="${LK.nFill ?? '#ffffff'}" stroke="${LK.nLine}" stroke-width="${LK.nLineW ?? ZONE_EDGE_PLAN}" stroke-linejoin="round"/>`);
  else if (opts.bw && blds.length) out.push(`<path d="${blds.map(path).join('')}" ${BW_BUILDING[opts.bw]}/>`);
  else for (const rg of blds) {
    const zone = parcels.find((pc) => !pc.site && within(centre(rg), pc.local))?.zone;
    // on paper in the aerial styles, each building a light cut of its zone's colour, as the massing above colours it
    const zi = zoneInk(zone, look);
    const cat = zone ? zoneToCategory(zone) : null, c = cat ? look.categories.find((x) => x.id === cat) : undefined;
    const ink = c?.figure ?? c?.stroke ?? (look.buildings === 'white' ? t.road : '#d9d9d6');
    out.push(photo ? `<path d="${path(rg)}" fill="none" stroke="#ffffff" stroke-width="0.3" stroke-linejoin="round"/>` : look.buildings === 'grey' ? `<path d="${path(rg)}" fill="${zi ? tint(zi, 0.7) : Y.context}" stroke="#ffffff" stroke-width="0.3" stroke-linejoin="round"/>`
      : look.buildings === 'white' ? `<path d="${path(rg)}" fill="#ffffff" stroke="${ink}" stroke-width="0.3" stroke-linejoin="round"/>`
        : `<path d="${path(rg)}" fill="${ink}" stroke="#ffffff" stroke-width="0.3" stroke-linejoin="round"/>`);
  }

  // The future context's footprints, dashed over today's buildings.
  const futures = opts.study || marks ? s.future.buildings : [];
  if (futures.length) out.push(`<path d="${futures.map((fb) => path(fb.ring)).join('')}" fill="none" stroke="${Y.futureEdge}" stroke-width="0.3" stroke-dasharray="1,0.6" stroke-linejoin="round"/>`);
  // The compliance marks under the scheme: its own shadow at named hours outlined (the hours' tint is everyone's).
  // (dashed in its own ink; or, where it is laid in the town's ink, a solid contour that tells it from the town's)
  for (const sh of marks?.shadows ?? []) if (sh.outline !== false) out.push(sh.solid
    ? `<path data-own-contour="1" d="${sh.rings.map(path).join('')}" fill="none" stroke="${sh.ink ?? shade}" stroke-width="0.35" stroke-linejoin="round"/>`
    : `<path d="${sh.rings.map(path).join('')}" fill="none" stroke="${sh.ink ?? shade}" stroke-width="0.25" stroke-dasharray="1.2,0.8"/>`);

  // What stands on the site, where the scheme is what stands.
  for (const e of scheme.standing ?? []) out.push(`<path d="${e.rings.map(path).join('')}" fill="${LK?.plate ?? Y.standing}" fill-rule="evenodd" stroke="${linePlan ? '#111111' : '#3a3a3a'}" stroke-width="${linePlan ? 0.55 : 0.2}" stroke-linejoin="round"/>`);
  // The study: the plates, widest tier first so the narrower ones over it stay visible; each tier's envelope; the site.
  const tiers = y ? [...y.tiers].sort((p, q) => q.envelopeSqm - p.envelopeSqm) : [];
  // A typical floor inside the building (Z. 2026-11: "is it possible to draw the typical sketch directly inside the
  // plan?"): the lowest bars of the scheme are drawn as their floor, and the tiers over them in outline alone, so the
  // floor is not covered.
  const allBars = opts.layout && y && !greyPlan && !linePlan && !scheme.standing?.length ? floorBars(y) : [];
  const ground = allBars.length ? Math.min(...allBars.map((bb) => bb.from)) : 0;
  const layBars = allBars.filter((bb) => bb.from === ground), laid = new Set(layBars.map((bb) => bb.tier));
  const over: string[] = [];
  for (const t of tiers) {
    const built = t.from <= y!.storeys;
    if (!t.plate.length) continue;
    // (what stands is drawn above, in its own fill: its tiers are there for their storeys alone)
    if (!greyPlan && scheme.standing?.length) continue;
    if (layBars.length && built && !laid.has(y!.tiers.indexOf(t))) { over.push(`<path data-plate-over="1" d="${t.plate.map(path).join('')}" fill="none" stroke="${BUILT_LINE.ink}" stroke-width="0.3" stroke-dasharray="1.8,0.9" stroke-linejoin="round"/>`); continue; }
    out.push(greyPlan ? (built ? `<path d="${t.plate.map(path).join('')}" fill="#ffffff" fill-rule="evenodd" stroke="#1c1c1c" stroke-width="0.3" stroke-linejoin="round"/>` : '')
      // (a line plan: what is built the heaviest outline on the sheet)
      : linePlan ? (built ? `<path d="${t.plate.map(path).join('')}" fill="${useFill(t.use)}" fill-rule="evenodd" stroke="#000000" stroke-width="0.6" stroke-linejoin="round"/>` : '')
        // (a built plate solid, in the colour its massing's roof and its key have: it stood at 55%, a paler yellow on the
        // plan than on the isometric beside it. Z. 2026-11: "the yellows should be the same everywhere")
        : `<path${built ? ' data-plate="1"' : ''} d="${t.plate.map(path).join('')}" fill="${LK?.plate ?? useFill(t.use)}"${built ? '' : ' fill-opacity="0.18"'} fill-rule="evenodd" stroke="${built ? BUILT_LINE.ink : 'none'}" stroke-width="${BUILT_LINE.plan}" stroke-linejoin="round"/>`);
  }
  layBars.forEach((bb, bi) => {
    const cs = Math.cos(bb.ang), sn = Math.sin(bb.ang), BED = bedInks();
    const pt = (x: number, yy: number) => P({ x: bb.o.x + x * cs - yy * sn, y: bb.o.y + x * sn + yy * cs });
    const quad = (f: FloorPart) => `M${pt(f.x, f.y)}L${pt(f.x + f.w, f.y)}L${pt(f.x + f.w, f.y + f.h)}L${pt(f.x, f.y + f.h)}Z`;
    const plate = y!.tiers[bb.tier].plate.map(path).join('');
    const drawn = floorParts(bb, null).parts.map((f) => (f.kind === 'unit' ? `<path data-plan-unit="${f.bed ?? 'two'}" d="${quad(f)}" fill="${BED[f.bed ?? 'two']}" stroke="#111111" stroke-width="0.14"/>`
      : f.kind === 'core' ? `<path d="${quad(f)}" fill="#ffffff" stroke="#111111" stroke-width="0.14"/><path d="M${pt(f.x, f.y)}L${pt(f.x + f.w, f.y + f.h)}M${pt(f.x + f.w, f.y)}L${pt(f.x, f.y + f.h)}" fill="none" stroke="#111111" stroke-width="0.1"/>`
        : `<path${f.kind === 'corridor' ? ' data-plan-corridor="1"' : ''} d="${quad(f)}" fill="${f.kind === 'bay' ? '#f0f0f0' : '#ffffff'}" stroke="#111111" stroke-width="0.14"/>`)).join('');
    // (cut to the plate, which is a little less than its rectangle at a splayed boundary; its outline over it again)
    out.push(`<defs><clipPath id="plan-floor-${id}-${bi}"><path d="${plate}" clip-rule="evenodd"/></clipPath></defs><g data-plan-floor="1" clip-path="url(#plan-floor-${id}-${bi})"><path d="${plate}" fill="#f0f0f0"/>${drawn}</g><path d="${plate}" fill="none" stroke="${BUILT_LINE.ink}" stroke-width="${BUILT_LINE.plan}" stroke-linejoin="round"/>`);
  });
  out.push(...over);
  // (not where a typical floor is drawn in the building: the tiers over it are outlined there, and a second dashed line beside each says nothing more)
  if ((greyPlan || !scheme.standing?.length) && !layBars.length) y?.tiers.forEach((t, i) => { for (const rg of t.envelope) out.push(`<path d="${path(rg)}" fill="none" stroke="${Y.envelope}" stroke-width="0.3" stroke-dasharray="${['2,1', '1.2,1.2', '3,1,0.8,1', '0.6,0.9'][i % 4]}"/>`); });
  for (const rg of opts.joined ?? []) out.push(`<path data-joined="1" d="${path(rg)}" fill="none" stroke="${JOINED_INK()}" stroke-width="0.45" stroke-dasharray="1.8,1" stroke-linejoin="round"/>`);
  out.push(`<path data-site="1" d="${path(s.ring)}" fill="none" stroke="${LK?.siteLine ?? siteLineInk()}" stroke-width="${SITE_LINE.plan}" stroke-dasharray="${SITE_LINE.dash.join(' ')}" stroke-linejoin="round"/>`);

  // The scale bar and the north point, first: what is written later keeps off them. A plan as wide as the right page
  // takes the report's, where every map of the decks has it: under the drawing's name, on the page's last line, white.
  if (Math.abs(box.w - PAGE_W) < 1e-6 && box.x === 0) {
    const fp = { center: { x: 0, y: 0 }, scale, wMm: box.w, hMm: box.h };
    const fb = furnitureBox(fp);
    out.push(`<g transform="translate(0,${box.y})">${panelFurniture(fp)}</g>`);
    taken.push([fb.x0, box.y + fb.y0, fb.x1, box.y + fb.y1]);
  } else {
    const nx = box.x + box.w - 7 - inset, ny = box.y + 8 + inset;
    out.push(`<g transform="translate(${nx},${ny})"><path d="M0,-4.4 L1.6,3.6 L0,2 L-1.6,3.6 Z" fill="#1c1c1c"/><text y="-5.6" text-anchor="middle" font-size="2.8" font-weight="700">N</text></g>`);
    taken.push([nx - 4, ny - 9, nx + 4, ny + 5]);
    const bar = [5, 10, 20, 50, 100].find((m) => m * mm >= 18) ?? 100;
    const bx = box.x + 2 + inset, by = box.y + box.h - 3 - inset;
    out.push(`<path d="M${bx},${by - 1.4} V${by} H${bx + bar * mm} V${by - 1.4} M${bx + (bar * mm) / 2},${by} V${by - 0.8}" fill="none" stroke="#1c1c1c" stroke-width="0.25"/><text x="${bx}" y="${by - 2.2}" font-size="2.4">0</text><text x="${(bx + bar * mm).toFixed(2)}" y="${by - 2.2}" text-anchor="middle" font-size="2.4">${bar}m</text>`);
    taken.push([bx - 1, by - 5, bx + bar * mm + 4, by + 1]);
  }

  // Each tier's number in the band of the envelope that is its own, keyed to
  // the schedule, drawn toward the middle of the main street frontage so the
  // numbers read in from the street.
  const R = 2.2;
  const placed: XY[] = [];
  const anchor = frontageMiddle(s.ring, b.frontages);
  if (!opts.plain) y?.tiers.forEach((t, i) => {
    const spot = tierSpot(t.envelope, y.tiers.slice(i + 1).flatMap((u) => u.envelope), placed, (R + 0.5) / mm, (2 * R + 1) / mm, t.plate, anchor);
    if (!spot) return;
    placed.push(spot);
    const [px, py] = at(spot);
    out.push(tierBadge(px, py, i + 1, R));
    taken.push([px - R - 0.4, py - R - 0.4, px + R + 0.4, py + R + 0.4]);
  });

  // The separations, as an architect dimensions a plan (Z. 2026-11: "dims are not very beautiful, change that"): a fine
  // line run a little past its ends, a short oblique tick at each end, the distance over the line in plain figures and
  // what is asked of it small under it, both turned to the line and read from the sheet's foot or its right. The words
  // go where they cross nothing drawn heavily (the site's line, another dimension, the scheme's outline) and nothing
  // written: at the line's middle, or slid along it, or past its ends. (It was a heavy line with square ticks and the
  // whole "13.1 / 12 m" in bold, across whatever it met: the site's line through the figures.)
  const SITE_MARGIN = 0.9;
  const DIM = { line: 0.16, tick: 0.32, tickHalf: 0.75, overrun: 0.9, fs: 2.25, fsAsked: 1.75, gap: 0.55 };
    const heavy: [[number, number], [number, number]][] = [];
  const ringSegs = (rg: XY[]) => rg.map((p, i) => [at(p), at(rg[(i + 1) % rg.length])] as [[number, number], [number, number]]);
  const siteSegs = ringSegs(s.ring);
  for (const t of y?.tiers ?? []) for (const rg of t.plate) heavy.push(...ringSegs(rg));
  for (const st of scheme.standing ?? []) for (const rg of st.rings) heavy.push(...ringSegs(rg));
  // (the neighbours' outlines are lighter, but words across them read less well: they count, for less)
  const light = (marks?.dims ?? []).length ? blds.flatMap(ringSegs) : [];
  // (where the neighbours are filled in a colour, words on one do not read: a spot counts by how much of it lies on a building)
  const filledTown = !!LK?.nFill && LK.nFill.toLowerCase() !== '#ffffff' && (marks?.dims ?? []).length > 0;
  // (and what is built on the site, where it is filled in a colour: a figure on it reads no better)
  const ownRings = (LK?.plate || opts.layout) && (marks?.dims ?? []).length ? [...(y?.tiers ?? []).flatMap((tr) => tr.plate), ...(scheme.standing ?? []).flatMap((e) => e.rings)] : [];
  const bldSheet = [...(filledTown ? blds : []), ...ownRings].map((rg) => rg.map((q) => at(q)));
  const onBuilding = (pt: number[]) => bldSheet.some((rg) => { let inside2 = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) { const [xi, yi] = rg[i], [xj, yj] = rg[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside2 = !inside2; } return inside2; });
  const covered = (quad: number[][]) => [...quad, [(quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2], [(quad[0][0] + quad[1][0]) / 2, (quad[0][1] + quad[1][1]) / 2], [(quad[2][0] + quad[3][0]) / 2, (quad[2][1] + quad[3][1]) / 2]].filter(onBuilding).length;
  const cross = (p: number[], q: number[], r: number[], t: number[]) => {
    const d = (a: number[], b2: number[], c: number[]) => (b2[0] - a[0]) * (c[1] - a[1]) - (b2[1] - a[1]) * (c[0] - a[0]);
    return d(p, q, r) * d(p, q, t) < 0 && d(r, t, p) * d(r, t, q) < 0;
  };
  const inside = (pt: number[], quad: number[][]) => quad.every((c, i) => { const n = quad[(i + 1) % 4]; return (n[0] - c[0]) * (pt[1] - c[1]) - (n[1] - c[1]) * (pt[0] - c[0]) >= 0; })
    || quad.every((c, i) => { const n = quad[(i + 1) % 4]; return (n[0] - c[0]) * (pt[1] - c[1]) - (n[1] - c[1]) * (pt[0] - c[0]) <= 0; });
  const hitCount = (quad: number[][], segs: [[number, number], [number, number]][]) => segs.filter(([p, q]) => inside(p, quad) || inside(q, quad) || quad.some((c, i) => cross(c, quad[(i + 1) % 4], p, q))).length;
  const dimAll = (marks?.dims ?? []).map((dm) => {
    const [x1, y1] = at(dm.a), [x2, y2] = at(dm.b);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    return { dm, x1, y1, x2, y2, len, ux: (x2 - x1) / len, uy: (y2 - y1) / len };
  });
  // a separation that runs on through a nearer building, itself dimensioned, is left off where it holds: the nearer one
  // is the one that tells, and two lines over each other read as neither (a house next door and the one beyond it)
  const offLine = (p: number[], g: (typeof dimAll)[number]) => {
    const t = (p[0] - g.x1) * g.ux + (p[1] - g.y1) * g.uy;
    return t > 0 && t < g.len && Math.abs((p[0] - g.x1) * g.uy - (p[1] - g.y1) * g.ux) < 1.2;
  };
  const dimGeo = dimAll.filter((g) => !(g.dm.holds && dimAll.some((o) => o !== g && o.len < g.len && offLine([o.x2, o.y2], g))));
  // the lines first, run past their ends, the ticks oblique at 45 degrees to them; the words after, over every line
  for (const { dm, x1, y1, x2, y2, ux, uy } of dimGeo) {
    const ox = ux * DIM.overrun, oy = uy * DIM.overrun, tx = ((ux - uy) / Math.SQRT2) * DIM.tickHalf, ty = ((ux + uy) / Math.SQRT2) * DIM.tickHalf;
    const tick = (x: number, yy: number) => `M${(x - tx).toFixed(2)},${(yy - ty).toFixed(2)}L${(x + tx).toFixed(2)},${(yy + ty).toFixed(2)}`;
    out.push(`<path data-dim-line="1" d="M${(x1 - ox).toFixed(2)},${(y1 - oy).toFixed(2)}L${(x2 + ox).toFixed(2)},${(y2 + oy).toFixed(2)}" fill="none" stroke="${dm.ink}" stroke-width="${DIM.line}"${dm.dash ?? ''}/><path d="${tick(x1, y1)}${tick(x2, y2)}" fill="none" stroke="${dm.ink}" stroke-width="${DIM.tick}" stroke-linecap="round"/>`);
  }
  // the words, the shortest dimension's first (it has the least room): at the spot that crosses the fewest heavy lines
  // and other dimensions, the middle first; a distance too long for its line goes past an end, its line run on under it
  [...dimGeo.keys()].sort((i, j) => dimGeo[i].len - dimGeo[j].len).forEach((di) => {
    const { dm, x1, y1, x2, y2, len, ux, uy } = dimGeo[di];
    // (a line within half a degree of upright reads up whichever way it leans, so the rounding of its ends does not turn it over)
    let ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    if (ang > 89.5) ang -= 180;
    if (ang <= -90.5) ang += 180;
    const cs = Math.cos((ang * Math.PI) / 180), sn = Math.sin((ang * Math.PI) / 180);
    const w1 = dm.label.length * 0.56 * DIM.fs + 0.8, w2 = (dm.asked?.length ?? 0) * 0.56 * DIM.fsAsked + 0.8, cap1 = 0.72 * DIM.fs, cap2 = 0.72 * DIM.fsAsked;
    const wMax = Math.max(w1, w2);
    // the distance's box over the line, what is asked's under it, in the words' own frame, turned and set at a point
    const quad = (mx: number, my: number, w: number, top: number, bottom: number) => [[-w / 2, top], [w / 2, top], [w / 2, bottom], [-w / 2, bottom]].map(([dx, dy]) => [mx + dx * cs - dy * sn, my + dx * sn + dy * cs]);
    const boxOf = (q: number[][]): Box => [Math.min(...q.map((c) => c[0])), Math.min(...q.map((c) => c[1])), Math.max(...q.map((c) => c[0])), Math.max(...q.map((c) => c[1]))];
    const otherDims = dimGeo.filter((_, j) => j !== di).map((o) => [[o.x1, o.y1], [o.x2, o.y2]] as [[number, number], [number, number]]);
    const past = DIM.overrun + wMax / 2 + 0.5;
    const along = [0.5, 0.38, 0.62, 0.27, 0.73, 0.16, 0.84].map((t) => len * t).concat([len + past, -past, len + past + 2.5, -past - 2.5]);
    let best: { s: number; mx: number; my: number; b1: Box; b2: Box | null; score: number } | null = null;
    along.forEach((sAt, k) => {
      const mx = x1 + ux * sAt, my = y1 + uy * sAt;
      const q1 = quad(mx, my, w1, -DIM.gap - cap1 - 0.2, -DIM.gap + 0.2), q2 = dm.asked ? quad(mx, my, w2, DIM.gap - 0.2, DIM.gap + cap2 + 0.2) : null;
      const b1 = boxOf(q1), b2 = q2 ? boxOf(q2) : null;
      if (!clear(b1) || (b2 && !clear(b2))) return;
      // (the site's line is thick: the words keep a margin from it, not only off it; and a building's outline that runs
      // close along under them, where the line comes off its corner, counts as crossing them)
      const m1 = quad(mx, my, w1 + 2 * SITE_MARGIN, -DIM.gap - cap1 - 0.2 - SITE_MARGIN, -DIM.gap + 0.2), m2 = dm.asked ? quad(mx, my, w2 + 2 * SITE_MARGIN, DIM.gap - 0.2, DIM.gap + cap2 + 0.2 + SITE_MARGIN) : null;
      const h1 = quad(mx, my, w1 + 0.8, -DIM.gap - cap1 - 0.6, -0.1), h2 = dm.asked ? quad(mx, my, w2 + 0.8, 0.1, DIM.gap + cap2 + 0.6) : null;
      // (a word squeezed between ticks closer than it is wide reads as crossing them: it counts against the spot)
      const squeezed = sAt > 0 && sAt < len && len < wMax + 0.6 ? 1 : 0;
      // (words across the site's black line are lost in it: the worst a spot can do, whatever else it clears)
      const score = 200 * (hitCount(m1, siteSegs) + (m2 ? hitCount(m2, siteSegs) : 0)) + 10 * (hitCount(h1, heavy) + (h2 ? hitCount(h2, heavy) : 0)) + 6 * (hitCount(q1, otherDims) + (q2 ? hitCount(q2, otherDims) : 0)) + 3 * (hitCount(q1, light) + (q2 ? hitCount(q2, light) : 0)) + 7 * (covered(q1) + (q2 ? covered(q2) : 0)) + 8 * squeezed + k * 0.1 + (sAt < 0 || sAt > len ? 4 : 0);
      if (!best || score < best.score) best = { s: sAt, mx, my, b1, b2, score };
    });
    if (!best) return;
    const { s: sAt, mx, my, b1, b2 } = best as { s: number; mx: number; my: number; b1: Box; b2: Box | null };
    // past an end, the line runs on under the words, as far as they go
    if (sAt < 0 || sAt > len) {
      const from = sAt < 0 ? -DIM.overrun : len + DIM.overrun, to = sAt < 0 ? sAt - wMax / 2 : sAt + wMax / 2;
      out.push(`<path d="M${(x1 + ux * from).toFixed(2)},${(y1 + uy * from).toFixed(2)}L${(x1 + ux * to).toFixed(2)},${(y1 + uy * to).toFixed(2)}" fill="none" stroke="${dm.ink}" stroke-width="${DIM.line}"/>`);
    }
    const rot = `transform="translate(${mx.toFixed(2)},${my.toFixed(2)}) rotate(${ang.toFixed(1)})"`;
    out.push(`<text ${rot} y="${(-DIM.gap).toFixed(2)}" text-anchor="middle" font-size="${DIM.fs}" letter-spacing="0.08" fill="${dm.ink}" data-dim="1">${esc(dm.label)}</text>`);
    if (dm.asked) out.push(`<text ${rot} y="${(DIM.gap + cap2).toFixed(2)}" text-anchor="middle" font-size="${DIM.fsAsked}" letter-spacing="0.06" fill="${DIM_ASKED_INK}" data-dim-asked="1">${esc(dm.asked)}</text>`);
    taken.push(b1);
    if (b2) taken.push(b2);
  });
  for (const sh of marks?.shadows ?? []) {
    // the far end of the shadow from the site, pulled in to the frame
    const far = sh.rings.flat().reduce((m, q) => (Math.hypot(q.x - cx, q.y - cy) > Math.hypot(m.x - cx, m.y - cy) ? q : m), { x: cx, y: cy });
    // slid in along the way it falls until clear of what is written; nowhere clear, the outline alone
    for (const k of [0.86, 0.76, 0.94, 0.66, 0.56, 0.46]) {
      let [lx, ly] = at({ x: cx + (far.x - cx) * k, y: cy + (far.y - cy) * k });
      lx = Math.max(box.x + 8 + inset, Math.min(box.x + box.w - 8 - inset, lx)); ly = Math.max(box.y + 12 + inset, Math.min(box.y + box.h - 8 - inset, ly));
      const bx: Box = [lx - 6, ly - 2.4, lx + 6, ly + 1];
      if (!clear(bx)) continue;
      out.push(`<text x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" text-anchor="middle" font-size="2.6" font-weight="700" fill="${sh.ink ? inkFor(sh.ink, 0.2) : inkFor(shade, 0.08)}">${esc(sh.label.toUpperCase())}</text>`);
      taken.push(bx);
      break;
    }
  }

  // The study's storeys: each tier of the scheme on the part of its plate the tiers above leave, then the future
  // footprints in their own ink, then every neighbour of known height, the tallest first, where each is clear.
  if (opts.study) {
    const put = (p: XY, text: string, fill?: string) => {
      const [px, py] = at(p), w = text.length * 1.4 + 1;
      const bx: Box = [px - w / 2, py - 1.3, px + w / 2, py + 1.3];
      if (!clear(bx)) return false;
      out.push(storeyText(px, py, text, fill));
      taken.push(bx);
      return true;
    };
    const spots: XY[] = [];
    y?.tiers.forEach((t, i) => {
      if (t.from > y.storeys || !t.plate.length) return;
      const spot = tierSpot(t.plate, y.tiers.slice(i + 1).filter((u) => u.from <= y.storeys).flatMap((u) => u.plate), spots, 1.6 / mm, 4 / mm);
      if (!spot) return;
      spots.push(spot);
      put(spot, String(Math.min(t.to, y.storeys)), '#1c1c1c');
    });
    for (const fb of futures) put(tierSpot([fb.ring], [], [], 1.2 / mm, 0) ?? centre(fb.ring), String(fb.storeys), inkFor(Y.futureEdge, 0.2));
    const inView = (p: XY) => Math.abs(p.x - cx) < fx && Math.abs(p.y - cy) < fy;
    // the recorded heights, tallest first; then those with none, at the two storeys the sun study gives them, in grey
    const near = b.context.map((cb) => ({ cb, rg: local(cb.rings[0] ?? []), known: cb.known && cb.heightM > 0 }))
      .filter(({ rg }) => rg.length >= 3 && inView(centre(rg))).sort((p, q) => Number(q.known) - Number(p.known) || q.cb.heightM - p.cb.heightM);
    for (const { cb, rg, known } of near) put(tierSpot([rg], [], [], 1.2 / mm, 0) ?? centre(rg), String(known ? Math.max(1, Math.round(cb.heightM / 3.1)) : Math.round(UNKNOWN_HEIGHT_M / 3.1)), known ? undefined : '#8a8a8a');
  }

  // The street names, as the site analysis sets them: bold, along the chord
  // through the middle of the road's longest run in the frame, slid along it
  // until clear of what is written.
  const FS = 2.8;
  const runs = new Map<string, { pts: [number, number][]; len: number }>();
  for (const r of b.roads) {
    if (!r.name) continue;
    const pts = local(r.coords).map(at).filter(([px, py]) => px > box.x - 20 && px < box.x + box.w + 20 && py > box.y - 20 && py < box.y + box.h + 20);
    if (pts.length < 2) continue;
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const cur = runs.get(r.name);
    if (!cur || len > cur.len) runs.set(r.name, { pts, len });
  }
  const named = new Set<string>();
  const defs: string[] = [];
  for (const [name, r] of runs) {
    const label = shortStreetName(name).toUpperCase();
    const textLen = label.length * (FS * 0.62 + 0.5) + 2;
    const cum = [0];
    for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
    const total = cum[cum.length - 1];
    if (total < textLen) continue;
    const along = (d: number): [number, number] => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const t = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return [r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * t, r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * t];
    };
    const half = Math.min(total / 2, textLen / 2 + 6);
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      const c = total / 2 + k * 12;
      if (c - half < 0 || c + half > total) continue;
      let p0 = along(c - half), p1 = along(c + half);
      if (p0[0] > p1[0]) [p0, p1] = [p1, p0];
      const chord = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (chord < textLen) continue;
      // The road must run along the chord its name is written on: where it bends between the two ends the chord
      // cuts the corner, and the name lies over the lots (Glanfield Street at Maroubra, written across a house).
      const off = (q: [number, number]) => Math.abs((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) / (chord || 1);
      const run = [0.25, 0.5, 0.75].map((f) => along(c - half + 2 * half * f)).concat(r.pts.filter((_, i) => cum[i] > c - half && cum[i] < c + half));
      if (run.some((q) => off(q) > Math.max(1, 3 * mm))) continue;
      const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      const W = Math.abs(textLen * Math.cos(ang)) + Math.abs(FS * Math.sin(ang)), H = Math.abs(textLen * Math.sin(ang)) + Math.abs(FS * Math.cos(ang));
      const bx2: Box = [mx - W * 0.4, my - H * 0.4, mx + W * 0.4, my + H * 0.4];
      if (!clear(bx2)) continue;
      taken.push(bx2);
      const rid = `${id}-rd${defs.length}`;
      defs.push(`<path id="${rid}" d="M${p0[0].toFixed(2)},${p0[1].toFixed(2)}L${p1[0].toFixed(2)},${p1[1].toFixed(2)}" fill="none"/>`);
      out.push(`<text font-size="${FS}" font-weight="700" letter-spacing="0.5" dy="${(FS * 0.36).toFixed(2)}" fill="${look.streetInk}"><textPath href="#${rid}" startOffset="50%" text-anchor="middle">${esc(label)}</textPath></text>`);
      named.add(name);
      break;
    }
  }
  // A frontage whose road could not carry its name is named outside the site's edge.
  const done = new Set<string>();
  let sa = 0;
  for (let j = 0; j < s.ring.length; j++) { const u = s.ring[j], v = s.ring[(j + 1) % s.ring.length]; sa += u.x * v.y - v.x * u.y; }
  s.ring.forEach((p, i) => {
    const name = b.frontages[i];
    if (!name || named.has(name) || done.has(name)) return;
    done.add(name);
    const q = s.ring[(i + 1) % s.ring.length];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const n = sa > 0 ? { x: (q.y - p.y) / l, y: -(q.x - p.x) / l } : { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
    let ang = (-Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    // In the street: a few millimetres of sheet off the edge whatever the scale, along it to where nothing is
    // written. (It stood 8 m off at 1:500 and 14 m at 1:1 000, at the middle of the edge whatever was there: across
    // a lane and over the houses the other side, through a storey number. Glanfield Street, Maroubra.)
    const tl = shortStreetName(name).length * (FS * 0.62 + 0.5) + 2, rad = (ang * Math.PI) / 180;
    const bw = Math.abs(tl * Math.cos(rad)) + Math.abs(FS * Math.sin(rad)), bh = Math.abs(tl * Math.sin(rad)) + Math.abs(FS * Math.cos(rad));
    const spot = (f: number, offMm: number): { xy: [number, number]; bx: Box } => {
      const xy = at({ x: p.x + (q.x - p.x) * f + (n.x * offMm) / mm, y: p.y + (q.y - p.y) * f + (n.y * offMm) / mm });
      return { xy, bx: [xy[0] - bw * 0.4, xy[1] - bh * 0.4, xy[0] + bw * 0.4, xy[1] + bh * 0.4] };
    };
    const tries = [4.5, 6.5].flatMap((offMm) => [0.5, 0.35, 0.65, 0.2, 0.8].map((f) => spot(f, offMm)));
    const set = tries.find((t) => clear(t.bx)) ?? spot(0.5, 4.5);
    taken.push(set.bx);
    const [lx, ly] = set.xy;
    out.push(`<text transform="translate(${lx.toFixed(2)},${ly.toFixed(2)}) rotate(${ang.toFixed(1)})" y="1" text-anchor="middle" font-size="${FS}" font-weight="700" letter-spacing="0.5" fill="${look.streetInk}">${esc(shortStreetName(name).toUpperCase())}</text>`);
  });

  // On each numbered neighbour: its number, then its zone and height of
  // building, written in its building where they fit (the largest on the lot),
  // else on the lot; the lots next to the site first.
  const F1 = 2.6, F2 = 2.3, LH = 3.1;
  const labelled = parcels.filter((pc) => !opts.plain && LK?.numbers !== false && !pc.site && pc.numbers?.length && pc.shown.length)
    .map((pc) => ({ pc, d: Math.min(...(pc.local[0] ?? []).map((p) => Math.min(...s.ring.map((q) => Math.hypot(p.x - q.x, p.y - q.y))))) }))
    .sort((p, q) => p.d - q.d);
  const landSeen = new Set<number>();
  for (const { pc } of labelled) {
    // (the land page: under its number, its dwellings and its land value; a property of several lots written once)
    const lp = landLocal.length ? landLocal.find((x) => x.local.some((rg) => inRing(centre(pc.local[0] ?? []), rg)))?.lp : undefined;
    if (landLocal.length && (!lp || landSeen.has(lp.propid))) continue;
    if (lp) landSeen.add(lp.propid);
    const lines = lp ? [`NO. ${numberLine(pc.numbers!)}`, lp.strata ? `${lp.units} units` : lp.units > 1 ? `${lp.units} flats` : '', lp.landValue ? money(lp.landValue.value) : ''].filter(Boolean)
      : [`NO. ${numberLine(pc.numbers!)}`, opts.bw || zoneAreas ? '' : [pc.zone, pc.hob ? hobLine(pc.hob) : ''].filter(Boolean).join(' · ')].filter(Boolean);
    const wMm = Math.max(...lines.map((t, i) => t.length * (i ? F2 * 0.6 : F1 * 0.66))) + 2.4, hMm = lines.length * LH + 0.8;
    const hw = wMm / 2 / mm, hh = hMm / 2 / mm;
    // The label's box, its corners and the middles of its sides, all inside the outline.
    const fits = (p: XY, rs: XY[][]) => [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].every(([u, v]) => within({ x: p.x + u * hw, y: p.y + v * hh }, rs));
    const inLot = blds.filter((rg) => within(centre(rg), pc.local)).map((rg) => inFrame(rg)).filter((rg) => rg.length >= 3).sort((p, q) => ringArea(q) - ringArea(p));
    // In its building where it fits, at its middle or a little along or up or down it; else on its lot. The first of them
    // clear of what is already written (a separation's dimension beside the building took the one spot tried, and
    // the lot lost its number: No. 46 at Maroubra).
    const tries: { p: XY; onBuilding: boolean }[] = [];
    for (const rg of inLot) {
      const p = tierSpot([rg], [], [], hh, 0);
      if (!p) continue;
      for (const [dx, dy] of [[0, 0], [0.7 * hw, 0], [-0.7 * hw, 0], [1.3 * hw, 0], [-1.3 * hw, 0], [0, 2.2 * hh], [0, -2.2 * hh]]) { const q = { x: p.x + dx, y: p.y + dy }; if (fits(q, [rg])) tries.push({ p: q, onBuilding: true }); }
    }
    const onLot = tierSpot(pc.shown, [], [], hh, 0);
    if (onLot) tries.push({ p: onLot, onBuilding: false });
    const boxAt = (q: XY): Box => { const [qx, qy] = at(q); return [qx - wMm / 2, qy - hMm / 2, qx + wMm / 2, qy + hMm / 2]; };
    // (clear of what is written by its whole box, the margin round its words included; failing that, by its words alone)
    const tight = (bx: Box): Box => [bx[0] + 1.1, bx[1] + 0.3, bx[2] - 1.1, bx[3] - 0.3];
    const set = tries.find((t) => clear(boxAt(t.p))) ?? tries.find((t) => clear(tight(boxAt(t.p))));
    if (!set) continue;
    const onBuilding = set.onBuilding, [px, py] = at(set.p), bx2 = boxAt(set.p);
    taken.push(bx2);
    const y0 = py - ((lines.length - 1) * LH) / 2 + F1 * 0.36;
    lines.forEach((t, i) => out.push(`<text x="${px.toFixed(2)}" y="${(y0 + i * LH).toFixed(2)}" text-anchor="middle" font-size="${i ? F2 : F1}" font-weight="${i ? 400 : 700}" fill="${opts.bw === 'black' && onBuilding ? '#ffffff' : '#111111'}">${esc(t)}</text>`));
  }
  // Where the zones are areas: each area's zone and height of building once, on the lot nearest its middle, under or
  // over that lot's own number where there is room, else on the next lot out. An area is the lots of one zone and
  // height that touch (a street parts two).
  if (zoneAreas && !opts.plain) {
    const lots = parcels.filter((pc) => !pc.site && pc.zone && pc.shown.length);
    const said = (pc: (typeof lots)[number]) => [pc.zone, pc.hob ? hobLine(pc.hob) : ''].filter(Boolean).join(' · ');
    const touch = (p: XY[][], q: XY[][]) => p.some((rp) => rp.some((u) => q.some((rq) => rq.some((v) => Math.hypot(u.x - v.x, u.y - v.y) < 1))));
    const of = lots.map((_, i) => i);
    const root = (i: number): number => (of[i] === i ? i : (of[i] = root(of[i])));
    for (let i = 0; i < lots.length; i++) for (let j = i + 1; j < lots.length; j++) if (root(i) !== root(j) && said(lots[i]) === said(lots[j]) && touch(lots[i].local, lots[j].local)) of[root(i)] = root(j);
    const areas = new Map<number, typeof lots>();
    lots.forEach((pc, i) => { const r = root(i); (areas.get(r) ?? areas.set(r, []).get(r)!).push(pc); });
    const FZ = 3;
    for (const members of [...areas.values()].sort((p, q) => q.length - p.length)) {
      const text = said(members[0]), wMm = text.length * FZ * 0.66 + 2.4, hMm = FZ + 1.4;
      const mids = members.map((pc) => centre(pc.shown[0])), mid = centre(mids);
      const order = members.map((pc, i) => ({ pc, d: Math.hypot(mids[i].x - mid.x, mids[i].y - mid.y) })).sort((p, q) => p.d - q.d);
      place: for (const { pc } of order.slice(0, 10)) {
        const [px, y0] = at(tierSpot(pc.shown, [], [], hMm / 2 / mm, 0) ?? centre(pc.shown[0]));
        for (const dy of [4.4, -4.4, 8.8, -8.8, 0]) {
          const py = y0 + dy, bx: Box = [px - wMm / 2, py - hMm / 2, px + wMm / 2, py + hMm / 2];
          if (!clear(bx)) continue;
          taken.push(bx);
          out.push(`<text data-zone-label="1" x="${px.toFixed(2)}" y="${(py + FZ * 0.36).toFixed(2)}" text-anchor="middle" font-size="${FZ}" font-weight="700" letter-spacing="0.25" fill="#111111">${esc(text)}</text>`);
          break place;
        }
      }
    }
  }

  return {
    svg: `<defs><clipPath id="plan-${id}"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath>${defs.join('')}${gradDefs.join('')}</defs><g clip-path="url(#plan-${id})"${opts.study ? ` font-family="${MAP_FONT}"` : ''}>${out.join('')}</g>`,
    scale, kerbs,
    // the zones the frame shows a lot of, for the key: the site's lot is left untinted, so its zone is not among them
    zones: [...new Set(parcels.filter((pc) => !pc.site && pc.zone && pc.shown.length).map((pc) => pc.zone!.trim().toUpperCase()))],
  };
}

/** The middle of the longest run of boundary along one street: where the tier numbers are drawn toward. */
export function frontageMiddle(ring: XY[], frontages: (string | null)[]): XY | undefined {
  const n = ring.length;
  if (!frontages.some(Boolean)) return undefined;
  // Start where a street's run begins, so no run is cut in two at the ring's seam.
  const start = Math.max(0, frontages.findIndex((f, i) => f && frontages[(i - 1 + n) % n] !== f));
  let best: XY[] = [], run: XY[] = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n, name = frontages[i];
    if (!(run.length && name && frontages[(i - 1 + n) % n] === name)) {
      if (pathLength(run) > pathLength(best)) best = run;
      run = name ? [ring[i]] : [];
    }
    if (name) run.push(ring[(i + 1) % n]);
  }
  if (pathLength(run) > pathLength(best)) best = run;
  let left = pathLength(best) / 2;
  for (let i = 1; i < best.length; i++) {
    const l = Math.hypot(best[i].x - best[i - 1].x, best[i].y - best[i - 1].y);
    if (l >= left) { const t = left / (l || 1); return { x: best[i - 1].x + (best[i].x - best[i - 1].x) * t, y: best[i - 1].y + (best[i].y - best[i - 1].y) * t }; }
    left -= l;
  }
  return best[best.length - 1];
}

const pathLength = (pts: XY[]) => pts.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

/** The ring cut to a rectangle: Sutherland–Hodgman, one pass a side, the rectangle being convex. */
function clipRect(rg: XY[], x0: number, y0: number, x1: number, y1: number): XY[] {
  const sides: [(p: XY) => boolean, (a: XY, b: XY) => XY][] = [
    [(p) => p.x >= x0, (a, b) => ({ x: x0, y: a.y + ((x0 - a.x) * (b.y - a.y)) / (b.x - a.x) })],
    [(p) => p.x <= x1, (a, b) => ({ x: x1, y: a.y + ((x1 - a.x) * (b.y - a.y)) / (b.x - a.x) })],
    [(p) => p.y >= y0, (a, b) => ({ x: a.x + ((y0 - a.y) * (b.x - a.x)) / (b.y - a.y), y: y0 })],
    [(p) => p.y <= y1, (a, b) => ({ x: a.x + ((y1 - a.y) * (b.x - a.x)) / (b.y - a.y), y: y1 })],
  ];
  let pts = rg;
  for (const [inside, cut] of sides) {
    const next: XY[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i];
      if (inside(b)) { if (!inside(a)) next.push(cut(a, b)); next.push(b); }
      else if (inside(a)) next.push(cut(a, b));
    }
    pts = next;
    if (!pts.length) break;
  }
  return pts;
}

/** Inside the ring, by crossings. */
function inRing(p: XY, rg: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    if (rg[i].y > p.y !== rg[j].y > p.y && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) inside = !inside;
  }
  return inside;
}

/** From a point to the nearest point of a segment. */
function segDist(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Where a tier's number goes in plan: inside its envelope and, where it can,
 * outside the envelopes of the tiers above it — the band that is its own —
 * and on the plate built there, clear of the band's edges and of the numbers
 * already placed. Of the spots where the mark sits clear, the one nearest
 * `toward` (the envelope's middle when not given); where none is, the
 * roomiest. Found on a grid over the envelope; `fit` is the clearance the mark
 * needs from an edge and `apart` from another mark's centre, in metres.
 */
export function tierSpot(env: XY[][], above: XY[][], placed: XY[], fit: number, apart: number, plate: XY[][] = [], toward?: XY): XY | undefined {
  const rings = env.filter((rg) => rg.length >= 3), over = above.filter((rg) => rg.length >= 3), built = plate.filter((rg) => rg.length >= 3);
  if (!rings.length) return undefined;
  const all = rings.flat();
  const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x));
  const y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y));
  const mid = toward ?? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const step = Math.max(x1 - x0, y1 - y0) / 80 || 1;
  const within = (p: XY, rs: XY[][]) => rs.filter((rg) => inRing(p, rg)).length % 2 === 1;
  const edge = (p: XY, rs: XY[][]) => { let d = Infinity; for (const rg of rs) for (let i = 0; i < rg.length; i++) d = Math.min(d, segDist(p, rg[i], rg[(i + 1) % rg.length])); return d; };
  let best: { p: XY; rank: number } | undefined;
  for (let x = x0 + step / 2; x < x1; x += step) for (let yy = y0 + step / 2; yy < y1; yy += step) {
    const p = { x, y: yy };
    if (!within(p, rings)) continue;
    const own = !within(p, over), onPlate = !built.length || within(p, built);
    const room = Math.min(edge(p, rings), own ? edge(p, over) : Infinity, onPlate && built.length ? edge(p, built) : Infinity);
    const score = Math.min(room - fit, Math.min(Infinity, ...placed.map((q) => Math.hypot(p.x - q.x, p.y - q.y) - apart)));
    // Clear and its own beats clear, clear beats cramped; on the plate breaks a tie; then the middle, or the room.
    const clear = score >= 0;
    const rank = (clear ? (own ? 4e6 : 2e6) : 0) + (onPlate ? 1e6 : 0) + (clear ? -Math.hypot(p.x - mid.x, p.y - mid.y) : score);
    if (!best || rank > best.rank) best = { p, rank };
  }
  return best?.p;
}

// ---- the scenarios ---------------------------------------------------------------------

/** One path the site may take, for the SCENARIOS table, the CSV and the JSON: display figures, not geometry. */
export interface Scenario {
  id: 'standsToday' | 'rebuiltAsStands' | 'withinControls' | 'reshaped' | 'tod' | 'lowMidRise' | 'affordableBonus' | 'envelopeToHeight';
  label: string;
  note: string;
  storeys?: string;
  heightM?: number;
  gfa?: string;
  fsr?: string;
  units?: string;
  parking?: string;
  /** The share of its apartments with the hours of mid-winter sun ADG 4A-1 asks, with the neighbours as they stand. */
  sun?: string;
  /** true complies, false does not, null needs a gate passed (eligibility), undefined takes no mark (what stands). */
  ok?: boolean | null;
}

/**
 * The paths an investor weighs, each against the same site: what stands
 * today (indicative, from the recorded footprints and heights), what stands
 * kept or rebuilt to its own envelope where it holds more than the controls
 * give (a clause 4.6 variation argued on the bulk that stands), the scheme
 * within the LEP's controls and the ADG's separations (the one the drawings
 * show), the Housing SEPP's in-fill affordable housing bonus, and the
 * envelope filled to the height — what the setbacks and the height plane
 * hold with the floor space ratio set aside, the case a clause 4.6
 * variation or a planning proposal has to carry.
 */
export function scenarioRows(b: YieldBundle, s: YieldStudy = yieldStudy(b)): Scenario[] {
  const A = b.siteAreaSqm ?? 0;
  const out: Scenario[] = [];
  const ex = existingSummary(b.existing ?? []);
  if (ex) out.push({
    id: 'standsToday', label: 'STANDS TODAY',
    note: `${ex.count === 1 ? 'the building that stands' : `the ${ex.count} buildings that stand`}, from the ${standingFromMeshes(b).traced ? 'footprint traced from Google\'s 3D meshes' : 'recorded footprint'}${ex.known ? (standingFromMeshes(b).height ? ' and the height read from the meshes' : ' and height') : ' alone: no height is recorded'}; not a survey`,
    storeys: ex.storeys ? `~${ex.storeys}` : undefined,
    heightM: ex.heightM ? Math.round(ex.heightM * 10) / 10 : undefined,
    gfa: ((fl) => (fl ? `≈ ${sqm(fl.sqm)}${fl.gba ? ' GBA' : ''}` : undefined))(standsFloor(s, ex)),
    fsr: ((fl) => (fl && A ? `≈ ${(fl.sqm / A).toFixed(fl.gba ? 1 : 2)}:1` : undefined))(standsFloor(s, ex)),
  });
  // a path that holds no floor area has no figures to give: no "0 storeys", no "0 sqm"
  const fill = (y: YieldResult) => (y.gfa > 0 ? {
    storeys: fmt(y.storeys), heightM: Math.round(y.heightM * 10) / 10, gfa: sqm(y.gfa),
    fsr: A ? `${(y.gfa / A).toFixed(2)}:1` : undefined,
    units: y.units.total ? fmt(y.units.total) : undefined,
    parking: y.parking.total ? fmt(y.parking.total) : undefined,
  } : {});
  if (s.retained) out.push({
    id: 'rebuiltAsStands', label: 'REBUILT TO WHAT STANDS',
    note: 'what stands, kept and refurbished or rebuilt on its footprint to its height: over the LEP\'s controls, a clause 4.6 variation argued on the bulk that stands (existing use rights for a use the zone has dropped); to confirm with a planner',
    ...fill(s.retained), ok: null,
  });
  // A zone that takes no building type studies none: its path is drawn (the height plane) but holds no floor area, so it is not ticked.
  const c = b.controls;
  out.push(s.noScheme
    ? { id: 'withinControls', label: 'WITHIN THE CONTROLS — NOT DRAWN', note: noSchemeSentence(b, s) }
    : {
      id: 'withinControls', label: 'WITHIN THE CONTROLS — DRAWN',
      note: s.base.archetype === 'none'
        ? `${c.zoneCode ?? 'the zone'} takes no residential flat building, shop-top housing or office building, so no building is studied${c.fsr && A ? `: the floor space ratio gives ${sqm(c.fsr * A)} alone` : ''}`
        : 'the LEP\'s height and floor space ratio and the ADG\'s separations: the massing, the plan and the schedule show this one',
      ...fill(s.base), ok: s.base.gfa > 0 ? true : undefined,
    });
  // The envelope reshaped into the office's footprints, the most floor area whose apartments meet ADG 4A.
  const r = s.reshaped;
  if (r) {
    const h = sunRule(b).hours, pc = pctOf(r.sun.meeting, r.sun.total), none = pctOf(r.sun.none, r.sun.total);
    out.push({
      id: 'reshaped', label: 'RESHAPED TO COMPLY',
      note: r.complies
        ? `the office's feasible footprints within the LEP's height and FSR and the ADG's separations: ${r.layout}, the most floor area whose apartments meet ADG 4A (${pc} with ${h} h, ${none} none)`
        : `the nearest the office's feasible footprints come to ADG 4A within the LEP's height and FSR: ${r.layout} (${pc} with ${h} h, ${none} none)`,
      ...fill(r.y), ok: r.complies,
    });
  }
  // The Housing SEPP's low and mid-rise housing controls, where they give the whole site a scheme the LEP does not.
  if (s.lmrY && s.lmr) {
    const l = s.lmr;
    out.push({
      id: 'lowMidRise', label: 'LOW AND MID-RISE HOUSING',
      note: `the Housing SEPP's low and mid-rise housing controls ${l.distanceM <= 0 ? `in the ${l.name}` : `${fmt(l.distanceM)} m from the ${l.name}`}: a residential flat building to ${fmt(l.hobM ?? 0, 1)} m and ${fmt(l.fsr ?? 0, 2)}:1 across the whole site, on a lot of at least ${LMR_LOW_RISE.minLotSqm} m² and ${LMR_LOW_RISE.minLotWidthM} m wide, drawn as one volume to its setbacks and its height`,
      ...fill(s.lmrY), ok: true,
    });
  }
  // The Housing SEPP's TOD controls, where they lift the LEP's on a lot wide enough.
  if (s.todY && s.tod) {
    const t = s.tod, gfa = s.todY.gfa;
    out.push({
      id: 'tod', label: 'TOD CONTROLS',
      note: `the Housing SEPP's transport oriented development controls in the ${t.name} TOD area: ${t.permits === 'shopTopHousing' ? 'shop-top housing' : 'residential flat buildings'} to ${fmt(t.hobM ?? 0, 1)} m and ${fmt(t.fsr ?? 0, 2)}:1${gfa >= TOD_SEPP.affordableFromSqm ? `, 2% of the floor area (≈ ${sqm(gfa * TOD_SEPP.affordableShare)}) affordable housing in perpetuity` : ''}`,
      ...fill(s.todY), ok: true,
    });
  }
  // A bonus the envelope eats (no more floor area or units than the base) is no path at all.
  if (s.bonus && (s.bonus.gfa > s.base.gfa + 1 || s.bonus.units.total > s.base.units.total)) out.push({
    id: 'affordableBonus', label: 'AFFORDABLE HOUSING BONUS',
    note: `the Housing SEPP's in-fill bonus, ${Math.round((s.base.assumptions.affordableBonus) * 100)}% more FSR and height for 15% affordable housing (≈ ${fmt(Math.round(s.bonus.units.total * 0.15))} units for 15 years); eligibility to confirm`,
    ...fill(s.bonus), ok: null,
  });
  if (s.max) {
    const permitted = b.controls.fsr ? `${Math.round(b.controls.fsr * 100) / 100}:1` : undefined;
    out.push({
      id: 'envelopeToHeight', label: 'ENVELOPE TO THE HEIGHT',
      note: `the setbacks filled to the height plane${permitted ? `: over the LEP's FSR ${permitted}` : ''} — the case a clause 4.6 variation or a planning proposal has to carry`,
      ...fill(s.max), ok: false,
    });
  }
  for (const sc of out) {
    const ap = pathSun(b, s, sc.id)?.apartments;
    if (ap?.total) sc.sun = pctOf(ap.meeting, ap.total);
  }
  return out;
}

// ---- the deck -------------------------------------------------------------------------
//
// The yield prints as the site report does: A3 spreads, the left page for
// what is said — the figures, the tables, the key — and the right for the
// drawings. The first spread sets the paths side by side over the site and
// its neighbours; each path then has its own spread, its massing over its
// plan; the last holds the controls table and the assumptions.

/** The right page's field, for the table that sits in its margins: its left, width, top and foot. */
const RX = 222, RW = 186, RTOP = 11.6, RFOOT = 285;
/** The right page itself, which the drawings run to the edges of, as the report's maps do. */
const PAGE_X = 210, PAGE_W = 210, PAGE_H = 297;
/** The name over a drawing: the report's white box in its corner, 8 mm in. */
const LABEL_IN = 8;

const area = (v: number) => `${fmt(Math.round(v))} m²`;
const m2 = (t: string) => t.replace(/ sqm\b/g, ' m²');
const ratio = (gfa: number, A: number) => (A && gfa ? `${(gfa / A).toFixed(2)}:1` : '—');
/** A ratio of an estimate, to one place. */
const about = (gba: number, A: number) => (A && gba ? `≈ ${(gba / A).toFixed(1)}:1` : '—');
/**
 * What stands today's floor area on the paths' own measure: the gross floor area of its massing (its footprints at
 * their storeys, by the study's efficiency), where the bundle has its outlines; else its gross building area alone,
 * which is more than its floor area and is said to be. The paths' figures are gross floor area and the LEP's ratio
 * is on it, so a gross building area beside them made what stands look larger than the same bulk rebuilt, and over
 * a ratio it is under (1,743 m² "≈ 0.6:1" against 0.50:1, where its floor area is about 1,261 m², 0.41:1).
 */
/** How many lots the site is: one, or each lot of an amalgamation, as its description lists them. */
const lotCount = (b: YieldBundle) => (b.lotDescription ?? '').split(';').filter((x) => x.trim()).length;
/**
 * The site's lots for the overview's figure, short enough for its column: one lot as the cadastre writes it; several
 * as lot/plan, counted, and past the column's width the rest by their number ("3 lots: 1/DP965310, 10/DP1118472,
 * 1/DP36591"). (Three lots written out in full ran into the controls beside them.)
 */
export function lotsShort(description: string | undefined, max = 46): string {
  const lots = (description ?? '').split(';').map((x) => x.trim()).filter((x) => x && x !== '—');
  if (!lots.length) return '—';
  if (lots.length === 1 && lots[0].length <= max) return lots[0];
  const short = lots.map((l) => { const m = /^lot\s+(\S+)\s*[-–]?\s*([A-Za-z]+)\s*(\d+)$/i.exec(l); return m ? `${m[1]}/${m[2].toUpperCase()}${m[3]}` : l; });
  const head = lots.length > 1 ? `${lots.length} lots: ` : '';
  let said = '';
  for (let i = 0; i < short.length; i++) {
    const next = said ? `${said}, ${short[i]}` : short[i], rest = short.length - i - 1;
    if (said && (head + next + (rest ? ` + ${rest} more` : '')).length > max) return `${head}${said} + ${short.length - i} more`;
    said = next;
  }
  return head + said;
}
const standsFloor = (s: YieldStudy, ex: { gbaSqm?: number } | undefined): { sqm: number; gba: boolean } | undefined =>
  (s.standing?.gfa ? { sqm: s.standing.gfa, gba: false } : ex?.gbaSqm ? { sqm: ex.gbaSqm, gba: true } : undefined);
const storeyWord = (n: number) => `${n} ${n === 1 ? 'storey' : 'storeys'}`;
const ARCH_SHORT: Record<YieldResult['archetype'], string> = {
  residential: 'Residential flat building', mixed: 'Shop-top housing', commercial: 'Commercial building', none: 'None studied for the zone',
};
const SCENARIO_TITLE: Record<Scenario['id'], string> = {
  standsToday: 'Stands today', rebuiltAsStands: 'Rebuilt to what stands', withinControls: 'Within the controls', reshaped: 'Reshaped to comply', tod: 'TOD controls', lowMidRise: 'Low and mid-rise housing', affordableBonus: 'Affordable housing bonus', envelopeToHeight: 'Envelope to the height',
};

/** The ✓, the ✗ or the dash of a compliance cell. */
function okMark(ok: boolean | null | undefined, inline = false): string {
  if (ok === undefined) return '';
  const body = ok === null ? '<line x1="1" y1="2" x2="4" y2="2" stroke="#878787" stroke-width="0.45"/>'
    : ok ? `<path d="M0.6,2.1 L1.9,3.3 L4.4,0.6" fill="none" stroke="${statusInks().clear}" stroke-width="0.55" stroke-linecap="butt" stroke-linejoin="miter"/>`
      : `<path d="M1,0.6 L4,3.4 M4,0.6 L1,3.4" stroke="${statusInks().short}" stroke-width="0.55" stroke-linecap="butt"/>`;
  return `<svg class="mk${inline ? ' in' : ''}" viewBox="0 0 5 4" width="3.4mm" height="2.7mm" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/** A tier's number, as the plan draws it. */
const tierKey = (n: number) => `<span class="ytier">${n}</span>`;

/** A table's row; `note`, a line of small print across the table under it (what a criterion asks, in full), kept with its row. */
interface TRow { cells: string[]; cls?: string; note?: string }
/**
 * A table in the template's manner: grey 6 pt heads, a hairline under each row; `r` marks a column set right. Cells are HTML.
 * `fixed` holds the columns to their widths whatever the cells hold, so a table met on page after page stands the same on each.
 */
function ytable(cols: { head: string; r?: boolean; w?: string }[], rows: TRow[], fixed = false): string {
  const cg = `<colgroup>${cols.map((c) => `<col${c.w ? ` style="width:${c.w}"` : ''}>`).join('')}</colgroup>`;
  const head = `<tr>${cols.map((c) => `<th${c.r ? ' class="r"' : ''}>${esc(c.head)}</th>`).join('')}</tr>`;
  const body = rows.map((row) => `<tr${row.cls || row.note ? ` class="${[row.cls, row.note ? 'noted' : ''].filter(Boolean).join(' ')}"` : ''}>${row.cells.map((c, i) => `<td${cols[i]?.r ? ' class="r"' : ''}>${c}</td>`).join('')}</tr>` +
    (row.note ? `<tr class="yn"><td colspan="${cols.length}">${esc(row.note)}</td></tr>` : '')).join('');
  return `<table class="yt${fixed ? ' yf' : ''}">${cg}<thead>${head}</thead><tbody>${body}</tbody></table>`;
}

/** A drawing's name, in the white box the report sets in a map's corner; `top` is the drawing's. */
const mapLabel = (top: number, parts: string[]) =>
  `<div class="abs maplabel" style="left:${PAGE_X + LABEL_IN}mm;top:${top + LABEL_IN}mm">${esc(parts.filter(Boolean).join(' · '))}</div>`;

/** The box the name covers, in the drawing's millimetres, for the plan's own words to keep off (6 pt tracked caps, padded). */
const labelBox = (parts: string[]): [number, number, number, number] =>
  [LABEL_IN - 1, LABEL_IN - 1, LABEL_IN + parts.filter(Boolean).join(' · ').length * 1.42 + 6, LABEL_IN + 5.5];

/** A drawing across the right page, edge to edge, from `top` down `h`; drawn into a box at the origin. */
const bleedFigure = (top: number, h: number, inner: string) =>
  `<svg class="abs" style="left:${PAGE_X}mm;top:${top}mm" width="${PAGE_W}mm" height="${h}mm" viewBox="0 0 ${PAGE_W} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}" fill="${tpl().ink}">${inner}</svg>`;

/** The deck's inks for this render: the family its figures are drawn in (the style's accent's), its narrative's ink, its site's pen. */
function inks() {
  const look = deckLook();
  return { look, F: look.family, accent: look.accent, site: look.accent };
}

/** The key's swatches, in its 5 × 3.6 box. */
function keySwatches() {
  const { look, site } = inks();
  const t = tpl();
  const Y = yieldInks();
  const neighbours = look.buildings === 'grey' ? `fill="${Y.context}" stroke="${Y.contextEdge}" stroke-width="0.15"`
    : look.buildings === 'white' ? `fill="#ffffff" stroke="${t.road}" stroke-width="0.3"` : `fill="#c2c2bc" stroke="#ffffff" stroke-width="0.3"`;
  const lot = look.lots === 'white' ? `fill="#eeeeea" stroke="#ffffff" stroke-width="0.3"` : `stroke="${t.road}" stroke-width="0.15" opacity="0.6"`;
  return {
    site: `<path d="M0.7,0.8H4.3V2.8H0.7Z" fill="none" stroke="${siteLineInk()}" stroke-width="0.45" stroke-dasharray="1.5 0.45 0.4 0.45" stroke-linejoin="round"/>`,
    use: (u: Use) => `<path d="M0.6,0.7H4.4V2.9H0.6Z" fill="${useFill(u)}" stroke="${BUILT_LINE.ink}" stroke-width="${BUILT_LINE.key}"/>`,
    standing: `<path d="M0.6,0.7H4.4V2.9H0.6Z" fill="${Y.standing}" stroke="${BUILT_LINE.ink}" stroke-width="${BUILT_LINE.key}"/>`,
    envelope: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${Y.envelope}" stroke-width="0.25" stroke-dasharray="0.8,0.5"/>`,
    plane: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${site}" stroke-width="0.25" stroke-dasharray="1.2,0.6"/>`,
    neighbours: `<path d="M0.4,0.5H4.6V3.1H0.4Z" ${neighbours}/>`,
    future: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="${Y.futureEdge}" stroke-width="0.2" stroke-dasharray="0.7,0.4"/>`,
    kerb: `<line x1="0.3" y1="1.8" x2="4.7" y2="1.8" stroke="${Y.kerb}" stroke-width="0.3"/>`,
    tree: `<circle cx="2.5" cy="1.8" r="1.3" fill="${treeInks().fill}" stroke="${treeInks().edge}" stroke-width="0.2"/>`,
    zones: (cols: string[]) => cols.map((c, i, all) => { const w = 5 / all.length; return `<rect x="${(i * w).toFixed(2)}" y="0.3" width="${(w + 0.02).toFixed(2)}" height="3" fill="${c}"/>`; }).join(''),
    lot: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" ${lot}/>`,
  };
}

/** The scenarios' fills in the bar charts: one family, told apart by pattern. */
function barFills(): Record<Scenario['id'], Fill> {
  const { F } = inks();
  return {
    standsToday: { bg: '#ffffff', kind: 'vlines', ink: F.line, step: 0.55, w: 0.16, outline: F.line, outlineW: 0.12 },
    rebuiltAsStands: { bg: '#ffffff', kind: 'waves', ink: F.deep, step: 0.8, w: 0.14, outline: F.line, outlineW: 0.12 },
    withinControls: { bg: F.mid },
    reshaped: { bg: '#ffffff', kind: 'hatch', ink: F.deep, step: 0.7, w: 0.14, outline: F.line, outlineW: 0.12 },
    tod: { bg: F.solid },
    lowMidRise: { bg: F.solid },
    affordableBonus: { bg: '#ffffff', kind: 'dots', ink: F.deep, step: 0.8, w: 0.12, outline: F.line, outlineW: 0.12 },
    envelopeToHeight: { bg: '#ffffff', kind: 'hlines', ink: F.line, step: 0.55, w: 0.16, outline: F.line, outlineW: 0.12 },
  };
}

interface Path { sc: Scenario; y?: YieldResult }

/** What each drawn path rests on, for its page's foot. */
const PATH_BASIS: Record<Scenario['id'], string> = {
  standsToday: '',
  rebuiltAsStands: 'This path keeps the bulk that stands: over the LEP\'s height and floor space ratio, it needs a clause 4.6 variation (or the building kept and refurbished), and existing use rights where the zone no longer permits the use; to confirm with a planner.',
  withinControls: 'This path keeps to the LEP\'s height of building and floor space ratio.',
  reshaped: 'This path keeps to the LEP\'s height of building and floor space ratio and the ADG\'s separations, in the office\'s feasible footprints: single-loaded 12 m deep, its gallery on the face with least sun; double-loaded 18 m along an east–west axis, its apartments running through to the north; double-loaded 22 m along a north–south axis, facing east and west; each 15 to 45 m long, a double-loaded one at least as long as it is deep, the taller to the south. Of the layouts read, it is the one with the most floor area whose apartments meet ADG 4A-1 and 4A-2.',
  tod: 'This path takes the Housing SEPP\'s transport oriented development controls (chapter 5, part 2): residential flat buildings in the residential and local centre zones to 22 m and 2.5:1, shop-top housing in the local centre and commercial zones to 24 m and 2.5:1, on a lot at least 21 m wide, the LEP\'s standard standing where it is more generous; 2% of the floor area is affordable housing in perpetuity, managed by a community housing provider, where the scheme is 2,000 m² or more.',
  lowMidRise: 'This path takes the Housing SEPP\'s low and mid-rise housing controls (chapter 6): in a low density zone within 800 m of a nominated town centre, a residential flat building to 9.5 m and 0.8:1 on a lot of at least 500 m² and 12 m wide, the LEP\'s standard standing where it is more generous, drawn across the whole site, every lot of an amalgamation as one. It is drawn as its envelope, one volume: the land inside the setbacks (6 m from the street, the ADG\'s half separation from the other boundaries) to the whole of the height, three storeys of 3.1 m under the 9.5 m with a flat roof and no plant or lift overrun over it. The policy sets a height, not a storey count, and a DCP\'s wall height may hold a design to two. The floor area is the ratio\'s, less than the envelope holds, as an envelope leaves room for a building\'s courts and articulation; the plan inside it, its depth and its apartments\' sun are the design\'s to resolve. The 800 m is a walking distance, read here as the straight line to the centre\'s mapped edge, and the land the policy leaves out is not checked: the site\'s eligibility is to confirm with a planner.',
  affordableBonus: 'This path takes the Housing SEPP\'s in-fill affordable housing bonus (chapter 2, part 2, division 1); the site\'s eligibility is to confirm.',
  envelopeToHeight: 'This path sets the floor space ratio aside: it needs a clause 4.6 variation or a planning proposal.',
};

/** The paths, each with the study's result behind it (none for what stands). */
function pathsOf(b: YieldBundle, s: YieldStudy): Path[] {
  const of: Record<Scenario['id'], YieldResult | undefined> = { standsToday: undefined, rebuiltAsStands: s.retained, withinControls: s.base, reshaped: s.reshaped?.y, tod: s.todY, lowMidRise: s.lmrY, affordableBonus: s.bonus, envelopeToHeight: s.max };
  return scenarioRows(b, s).map((sc) => ({ sc, y: sc.id === 'withinControls' && s.noScheme ? undefined : of[sc.id] }));
}

/**
 * Whether a path has a spread of its own: what stands, and every path the study drew a building on. A path that
 * builds nothing has none (Z. 2026-11, on the spread of "within the controls" in a zone no building type is studied
 * for, every figure a dash over the height plane alone: "if there is nothing, don't print it"). It keeps its row in
 * the overview's table, with no page, and the overview says why.
 */
const drawnPath = (p: Path) => p.sc.id === 'standsToday' || (!!p.y && p.y.storeys > 0);
/**
 * The deck's pages in their order: the overview; each path's spread and, straight after it, the pages it is
 * tested on (its plan, its shadow, and its solar access and its views from the sun where it holds apartments to
 * test); the controls and assumptions, the last. Each drawn path with its page and its test.
 */
function deckOrder(b: YieldBundle, s: YieldStudy, paths: Path[]): { paths: { p: Path; page: number; test?: { p: Path; ps: PathSun } }[]; last: number; analysis?: number } {
  const tested = testedPaths(b, s, paths);
  // (the overview is page 1; the land round the site, where the bundle holds it, page 2)
  let page = b.land?.length ? 2 : 1;
  const out = paths.filter(drawnPath).map((p) => {
    const test = tested.find((t) => t.p.sc.id === p.sc.id), at = ++page;
    // (its plan and its shadow; its floors between them where it has floors to draw; then its solar access and its views from the sun where it holds apartments)
    if (test) page += (hasHomes(test.ps) ? 4 : 2) + (hasFloorsOf(p.sc.id, test.ps) ? 1 : 0);
    return { p, page: at, ...(test ? { test } : {}) };
  });
  // (then every path's shadow compared on one spread, as loriini's sheet compares its envelopes, where there are two
  // paths or more to compare; YIELD_SHADOW_COMPARE=0 leaves it out)
  const analysis = process.env.YIELD_SHADOW_COMPARE !== '0' && tested.filter((x) => x.p.sc.id !== 'standsToday').length >= 2 ? page + 1 : undefined;
  return { paths: out, last: (analysis ?? page) + 1, analysis };
}
/** The page a path's spread takes (the overview is page 1), or none where it has no spread. */
const pageOf = (b: YieldBundle, s: YieldStudy, paths: Path[], p: Path) => deckOrder(b, s, paths).paths.find((x) => x.p === p)?.page ?? 0;

/** What stands, in the study's metres. */
const standingOf = (b: YieldBundle, s: YieldStudy) => (b.existing ?? []).filter((e) => e.rings?.length)
  .map((e) => ({ rings: e.rings!.map((rg) => rg.map(([lon, lat]) => s.toLocal(lon, lat))).filter((rg) => rg.length >= 3), heightM: e.heightM, storeys: e.storeys }))
  .filter((e) => e.rings.length);

/** The page's second line: the zone, the height and the ratio, as the report writes them. */
function subtitleOf(b: YieldBundle, s: YieldStudy): string {
  const c = b.controls;
  return [b.siteAddress, [c.zoneCode, c.zonePurpose].filter(Boolean).join(' '), s.hob ? `HOB ${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}` : m1(s.hob.value)}` : '', c.fsr ? `FSR ${c.fsr.toFixed(2)}:1` : '']
    .filter(Boolean).join(' · ');
}

const NOT_A_DESIGN = 'A feasibility study, not a design: the envelope follows the mapped LEP controls and the ADG\'s separations; DCP setbacks and street wall heights are for the design to test, and the sun and shadow figures are indicative, for a solar access study to confirm. Mapped controls are not a s10.7 planning certificate.';

/** How the sun was read, for a path's sources line. */
function sunNote(b: YieldBundle, s: YieldStudy): string {
  return `Sun at mid winter (21 June, 9 am – 3 pm AEST, by the quarter hour): each storey's facade shared among its apartments in equal lengths, an apartment counting the time a metre of its facade has sun 1 m above its floor, ${sunRule(b).continuous ? 'in one unbroken run' : 'whether or not the hours run together'}; the neighbours at their recorded heights${s.future.buildings.length ? ', and for the built-out figures the future context in their place' : ''}, the ground flat, no trees.`;
}
/** How the shadow was read, for the sources line of an option's shadow page. */
function shadowNote(b: YieldBundle): string {
  return `Shadows at mid winter (21 June), on the hour from 9 am to 3 pm AEST: every building's at its recorded height, two storeys where none is recorded, the ground flat, no trees. The shadow the scheme adds is the ground in sun today that it puts in shade${b.heritageItems ? '' : '; heritage items not measured (this bundle has no outlines of them)'}.`;
}

/** Whether what stands on the site has its height from the 3D meshes, and whether its footprint was traced from them. */
const standingFromMeshes = (b: YieldBundle) => ({ height: (b.existing ?? []).some((e) => e.heightFrom === 'mesh'), traced: (b.existing ?? []).some((e) => e.traced) });
/** The providers the meshes credit, Google first, as the sources line writes them. */
const meshCredits = (b: YieldBundle) => `© Google${(b.mesh?.credits ?? []).filter((c) => !/google/i.test(c)).length ? `, ${b.mesh!.credits.filter((c) => !/google/i.test(c)).join(', ')}` : ''}`;
/**
 * The meshes' credit for a page's sources line, where heights were read from them: Google's terms ask for it
 * wherever their data is drawn, and every spread draws the neighbours at those heights.
 */
const meshNote = (b: YieldBundle) => b.mesh
  ? ` The ${fmt(b.mesh.heights)} height${b.mesh.heights === 1 ? '' : 's'}${b.mesh.footprints ? ` and ${fmt(b.mesh.footprints)} footprint${b.mesh.footprints === 1 ? '' : 's'}` : ''} the sources lacked ${b.mesh.heights + b.mesh.footprints === 1 ? 'is' : 'are'} read from Google's Photorealistic 3D Tiles (${meshCredits(b)}).`
  : '';
/** The footprint sources, as the key and the sources lines name them. */
const footprintSources = (b: YieldBundle) => (b.buildingsSource === 'overture' ? 'Overture, OSM where it has none' : 'OSM');

/**
 * The zones on the plan, each named in the key with its colour: the lot's tint, as the plan tints the land, and,
 * on the spreads that draw the neighbours in their zones' inks, a block of that ink on it, as a building stands on
 * its lot. The zones in the LEP legend's order, the six most frequent where a plan holds more; their names the
 * plan's own, and a bundle from before the names shows the codes alone. `shown` narrows them to the zones a
 * frame shows (the first page's plan at 1:500 holds two of the window's five); without it, the whole window's,
 * which the massing draws to its frame's every edge.
 */
function zoneEntries(b: YieldBundle, look: DeckLook, massing: boolean, shown?: string[], areas = false): LegendEntry[] {
  const count = new Map<string, number>();
  const tally = (zone?: string) => { if (zone) { const c = zone.trim().toUpperCase(); if (!shown || shown.includes(c)) count.set(c, (count.get(c) ?? 0) + 1); } };
  for (const pc of parcelsOf(b)) tally(pc.zone);
  for (const cb of b.context) tally(cb.controls?.zone);
  const names = new Map((b.zones ?? []).map((z) => [z.code.trim().toUpperCase(), z.name]));
  const box = 'M0.4,0.5H4.6V3.1H0.4Z', bb = { x0: 0, y0: 0, x1: 5, y1: 3.6 };
  return [...count.entries()].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([code]) => code).sort((p, q) => zoneOrder(p) - zoneOrder(q))
    .flatMap((code) => {
      // (a zone's area over the first page's photograph: a line of its colour round it)
      const edge = areas ? zoneLine(code, look) : null;
      if (edge) return [{ swatch: `<path d="${box}" fill="none" stroke="${edge}" stroke-width="0.45"/>`, label: names.get(code) ? `${code} ${names.get(code)}` : code }];
      const lf = lotFill(code, look), ink = massing ? zoneInk(code, look) : null;
      if (!lf && !ink) return [];
      const swatch = (lf ? fillShape(box, bb, lf.fill) : '') + (ink ? `<path d="M1.6,1.1H3.4V2.5H1.6Z" fill="${ink}"/>` : '') +
        `<path d="${box}" fill="none" stroke="#8a8378" stroke-width="0.15"/>`;
      const name = names.get(code);
      return [{ swatch, label: name ? `${code} ${name}` : code }];
    });
}

/**
 * The key to the neighbours' lines on a plan or in a white model: the zones, each by its line; or (Canary) the storeys'
 * bands the town holds, each by its colour as the report's built form page keys them.
 */
function townEntries(b: YieldBundle, look: DeckLook, massing: boolean, shown?: string[], plan = false): { entries: LegendEntry[]; words: string } {
  if (!zoneEdgesOn()) return { entries: [], words: '' };
  // (the massing where the land is read: the classes of ownership, as the land page keys them)
  if (!plan && b.land?.length && look.id !== 'heron' && process.env.YIELD_ISO_TOWN !== 'zones') {
    const LI = landInks(), has = new Set(b.land.filter((lp) => !lp.isSite).map(landClass));
    const entries = (process.env.YIELD_ISO_TOWN === 'classes' ? ['open', 'strata', 'locked'] as LandClass[] : ['strata'] as LandClass[]).filter((c) => has.has(c)).map((c) => ({
      swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="${lineOf(LI[c])}" stroke-width="0.45"/>${massing ? `<path d="M2.6,0.75H4.35V2.85H2.6Z" fill="${LI[c]}"/>` : ''}`, label: LAND_WORD[c] }));
    return { entries, words: entries.length ? '; a strata scheme in its colour, as the land page keys it' : '' };
  }
  // (a plan in Canary: its buildings in black, nothing to key)
  if (plan && zoneTone(look) === 'bands') return { entries: [], words: '' };
  if (zoneTone(look) !== 'bands') { const entries = zoneEntries(b, look, massing, shown, true); return { entries, words: entries.length ? ', each outlined in its zone\'s colour' : '' }; }
  const has = new Set(b.context.filter((cb) => cb.known && cb.heightM > 0).map((cb) => heightBandOf(cb.heightM)));
  const M = massingInks();
  const entries = HEIGHT_BANDS.flatMap((bd, i) => (has.has(i) ? [{
    swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="${lineOf(M.bands[i])}" stroke-width="0.45"/>${massing ? `<path d="M2.6,0.75H4.35V2.85H2.6Z" fill="${M.bands[i]}"/>` : ''}`,
    label: /storeys/.test(bd.label) ? bd.label : `${bd.label} storeys`,
  }] : []));
  return { entries, words: entries.length ? ', each outlined in the colour of its storeys, as the report\'s built form page' : '' };
}

/** How much round the site a whole page's plan takes in, as a multiple of the site's extent: the overview's and each path's (its shadow's), so the deck's plans are one scale. */
const PLAN_ROOM = 2.4;

/** The ground a plan of the site frames in a box of these millimetres, at the round scale planView takes for it: the study's metres. */
function planFrame(s: YieldStudy, room: number, wMm: number, hMm: number): { x0: number; y0: number; x1: number; y1: number } {
  const xs = s.ring.map((p) => p.x), ys = s.ring.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const scale = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000].find((sc) => (w * room * 1000) / sc <= wMm && (h * room * 1000) / sc <= hMm) ?? 5000;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, fx = (wMm / 2) * (scale / 1000), fy = (hMm / 2) * (scale / 1000);
  return { x0: cx - fx, y0: cy - fy, x1: cx + fx, y1: cy + fy };
}

/** The key to the massing of a path's spread. */
function schemeLegend(b: YieldBundle, s: YieldStudy, y: YieldResult | undefined, standing: boolean, kerbs: boolean): LegendEntry[] {
  const KEY = keySwatches();
  const out: LegendEntry[] = [{ swatch: KEY.site, label: 'The site' }];
  if (standing) out.push({ swatch: KEY.standing, label: standingFromMeshes(b).height ? 'What stands on the site, its height read from the 3D meshes' : 'What stands on the site, recorded height' });
  for (const u of ['residential', 'retail', 'commercial'] as Use[]) if (y?.tiers.some((t) => t.use === u)) out.push({ swatch: KEY.use(u), label: `Indicative massing, ${USE_WORD[u]}` });
  if (y?.tiers.length) out.push({ swatch: KEY.envelope, label: 'Envelope of each tier' });
  if (s.hob?.metres) out.push({ swatch: KEY.plane, label: 'The LEP\'s height of building plane' });
  // the town a white model: the neighbours white at their heights, each in a line of its zone's colour, the zones keyed by their lines
  const town = townEntries(b, deckLook(), true), zoned = town.entries;
  out.push({ swatch: `<path d="M0.4,0.7H2.3V3H0.4Z" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2"/><path d="M2.7,0.7H4.6V3H2.7Z" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2" stroke-dasharray="0.5,0.3"/>`,
    label: `Neighbours in white at their heights (${footprintSources(b)}${b.mesh?.heights ? ', the 3D meshes where neither has one' : ''})${town.words}; dashed: not recorded` });
  out.push(...zoned);
  const futBlue = deckLook().id !== 'heron' && process.env.YIELD_ISO_TOWN !== 'zones';
  if (s.future.buildings.length) out.push({ swatch: `<path d="M0.6,0.7H4.4V3H0.6Z" fill="${futBlue ? tint(paletteRamp()[0], 0.16) : '#ffffff'}" fill-opacity="${futBlue ? 1 : 0.5}" stroke="${futBlue ? paletteRamp()[0] : '#8f8f8f'}" stroke-width="${futBlue ? 0.3 : 0.2}" stroke-dasharray="0.5,0.3"/>`, label: `${futLabel(s)}${b.capacity ? ', where the capacity study finds development potential' : ''}` });
  if (kerbs) out.push({ swatch: KEY.kerb, label: 'Kerb line, indicative' });
  if (b.trees?.length) out.push({ swatch: `<circle cx="2.5" cy="1.8" r="1.3" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2"/>`, label: b.trees.some((t) => t.source !== 'aerial') ? 'Trees: crowns read off the aerial, recorded where OpenStreetMap or the council has them' : 'Trees, crowns read off the aerial' });
  return out;
}

/**
 * The drawing of a path's right page: its massing, the whole page, framed close (FOCUS_FULL_M of town round the
 * site). It stood over the path's plan, in the page's upper half. Z. 2026-11: "make the isometry here for the full
 * half page and remove the plan: the plan is visible in shadow"; then "keep the rule with full isometry everywhere;
 * if there is nothing interesting for compliance, don't show the shadow or plan at all". A path's plan is the page
 * after it, with its shadow (complianceSheets), for every path with a massing to test.
 * The town is a white model, as the solar access views draw it: no zone's colour in 3D, the scheme and what stands
 * the only colours (Z. 2026-11, on the overview's grey aerial beside a massing in the zones' reds and blues: "these
 * two are not matching by style or colour … for the isometry probably don't show the zoning in 3D, just white
 * neighbour buildings"). The zones are the overview's.
 */
function schemeFigures(b: YieldBundle, s: YieldStudy, scheme: Scheme, id: string, massingNote: string, massingTitle = 'Indicative massing'): { html: string; kerbs: boolean } {
  return {
    html: bleedFigure(0, PAGE_H, axonometric(b, s, { x: 2, y: LABEL_IN + 9, w: PAGE_W - 4, h: PAGE_H - LABEL_IN - 11 }, { ...scheme, focusM: scheme.focusM ?? FOCUS_FULL_M, mono: true }, id)) + mapLabel(0, [massingTitle, massingNote]),
    // (the massing draws the bundle's kerb lines; it works none out)
    kerbs: (b.kerbs ?? []).length > 0,
  };
}

/** Floor area and height, path by path, against what the controls give. */
function pathBars(b: YieldBundle, s: YieldStudy, paths: Path[]): string[] {
  const A = b.siteAreaSqm ?? 0, c = b.controls;
  const BAR_FILL = barFills(), R = inks().F;
  const ex = existingSummary(b.existing ?? []);
  // (what stands on the paths' own measure, its floor area, where its massing is known: standsFloor)
  const fl = standsFloor(s, ex);
  const gfaRows = paths.map((p) => ({ id: p.sc.id, v: p.y ? p.y.gfa : p.sc.id === 'standsToday' ? fl?.sqm ?? 0 : 0, approx: !p.y })).filter((r) => r.v > 0)
    .map((r) => ({ name: SCENARIO_TITLE[r.id], value: r.v, label: `${r.approx ? '≈ ' : ''}${fmt(Math.round(r.v))} m²${r.approx && fl?.gba ? ' GBA' : ''}`, fill: BAR_FILL[r.id] }));
  const hRows = paths.map((p) => ({ id: p.sc.id, v: p.y ? p.y.heightM : p.sc.id === 'standsToday' ? ex?.heightM ?? 0 : 0 })).filter((r) => r.v > 0)
    .map((r) => ({ name: SCENARIO_TITLE[r.id], value: r.v, label: m1(Math.round(r.v * 10) / 10), fill: BAR_FILL[r.id] }));
  const out: string[] = [];
  const ref = c.fsr && A ? { value: c.fsr * A, label: `FSR ${c.fsr.toFixed(2)}:1`, ink: R.deep } : undefined;
  if (gfaRows.length) { const ax = niceAxis(Math.max(...gfaRows.map((r) => r.value), ref?.value ?? 0)); out.push(zBlock('Floor area · m²', zBars(gfaRows, ax.max, ax.step, { ref }))); }
  const hRef = s.hob?.metres ? { value: s.hob.metres, label: `HOB ${m1(Math.round(s.hob.metres * 10) / 10)}`, ink: R.deep } : undefined;
  if (hRows.length) { const ax = niceAxis(Math.max(...hRows.map((r) => r.value), hRef?.value ?? 0)); out.push(zBlock('Height · m', zBars(hRows, ax.max, ax.step, { ref: hRef }))); }
  return out;
}

/** Spread one: the paths side by side, over the site and its neighbours. */
function overviewSlide(b: YieldBundle, s: YieldStudy, paths: Path[]): Slide {
  const A = b.siteAreaSqm ?? 0, c = b.controls, y = s.base;
  const ex = existingSummary(b.existing ?? []);
  const front = s.frontageLengths[0];
  const figs = zFigures([
    ['site area, cadastre', A ? area(A) : '—'],
    ['lot', lotsShort(b.lotDescription)],
    ['frontage', front ? `${shortStreetName(front.name)} ${fmt(front.lengthM, 1)} m${s.frontageLengths.length > 1 ? ` + ${s.frontageLengths.length - 1} more` : ''}` : 'none found'],
  ], [
    ['zone', [c.zoneCode, c.zonePurpose].filter(Boolean).join(' ') || 'not mapped'],
    ['height of building', s.hob ? `${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}${s.hob.metres ? ` · about ${m1(Math.round(s.hob.metres))}` : ''}` : m1(s.hob.value)}` : 'not mapped'],
    ['floor space ratio', c.fsr ? `${c.fsr.toFixed(2)}:1${A ? ` · ${area(c.fsr * A)}` : ''}` : 'not mapped'],
  ], 9.6);
  const table = ytable(
    [{ head: 'Path', w: '36mm' }, { head: 'Storeys', r: true }, { head: 'Height', r: true }, { head: 'Floor area', r: true }, { head: 'FSR', r: true }, { head: 'Units', r: true }, { head: 'Cars', r: true }, { head: '', w: '5mm' }, { head: 'Page', r: true }],
    paths.map((p) => ({
      cls: p.sc.id === 'withinControls' && p.y ? 'hi' : undefined,
      cells: [esc(SCENARIO_TITLE[p.sc.id]), esc(p.sc.storeys ?? '—'), p.sc.heightM ? esc(m1(p.sc.heightM)) : '—',
        esc(p.y?.gfa ? fmt(Math.round(p.y.gfa)) : p.sc.id === 'standsToday' && standsFloor(s, ex) ? `≈ ${fmt(Math.round(standsFloor(s, ex)!.sqm))}` : '—'), esc(p.sc.fsr ?? '—'), esc(p.sc.units ?? '—'), esc(p.sc.parking ?? '—'), okMark(p.sc.ok),
        pageOf(b, s, paths, p) ? String(pageOf(b, s, paths, p)).padStart(2, '0') : '—'],
    })));
  const blocks = [zBlock('The site', figs, 'The controls'), zBlock('The paths', table), ...pathBars(b, s, paths)];
  const name = (scale: number) => ['The site and its neighbours', `1:${fmt(scale).replace(',', ' ')}`, 'their numbers, zones and heights'];
  const plan = planView(b, s, { x: 0, y: 0, w: PAGE_W, h: PAGE_H }, {}, 'site', { room: PLAN_ROOM, inset: 6, keepOut: [labelBox(name(5000))], aerial: true });
  const right = bleedFigure(0, PAGE_H, plan.svg) + mapLabel(0, name(plan.scale));
  const KEY = keySwatches();
  const areasLook = deckLook().id !== 'heron';
  const filledZones = areasLook && (process.env.YIELD_OVERVIEW_ZONES ?? 'tint') === 'tint';
  // (the buildings as the photograph shows them, each in a white line: no fill of a colour in the key either)
  const onPhoto = !!photoOf(b) && deckLook().id !== 'heron';
  const legend: LegendEntry[] = [{ swatch: KEY.site, label: 'The site' }, { swatch: onPhoto ? `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#9a9a9a" stroke="#ffffff" stroke-width="0.35"/>` : KEY.neighbours, label: 'Buildings round about' },
    { swatch: KEY.lot, label: areasLook ? `Lot boundaries, NSW cadastre, each with its street number${filledZones ? '; the lots filled by their zone' : ''}` : 'Lot boundaries, NSW cadastre, each lot tinted by its zone' },
    // (the zones keyed as the plan draws them: a filled swatch where the lots are filled, a line where each area is outlined)
    ...zoneEntries(b, deckLook(), false, plan.zones, areasLook).map((e) => (filledZones ? { ...e, swatch: e.swatch.replace(/fill="none" stroke="(#[0-9a-fA-F]{6})" stroke-width="0\.45"/, `fill="$1" fill-opacity="${ZONE_AREA_FILL}" stroke="$1" stroke-width="0.2"`) } : e))];
  if (plan.kerbs.length) legend.push({ swatch: KEY.kerb, label: 'Kerb line, indicative' });
  const exceeds = ex?.gbaSqm && ex.gbaSqm > Math.max(...paths.filter((p) => p.y && p.sc.id !== 'rebuiltAsStands').map((p) => p.y!.gba), 0);
  const narrative = s.noScheme ? brief([noSchemeSentence(b, s), ex?.gbaSqm ? `What stands today holds about ${area(ex.gbaSqm)}.` : ''], 560) : brief([
    y.archetype === 'none'
      ? `${c.zoneCode ?? 'The zone'} takes no residential flat building, shop-top housing or office building: the floor space ratio gives ${A && c.fsr ? area(c.fsr * A) : 'the floor area'} alone.`
      : `Within the controls the site holds ${y.archetype === 'mixed' ? 'shop-top housing' : y.archetype === 'commercial' ? 'a commercial building' : 'a residential flat building'} of ${storeyWord(y.storeys)}: ${area(y.gfa)} of floor area${y.units.total ? `, ${fmt(y.units.total)} apartments` : ''}${y.parking.total ? ` and ${fmt(y.parking.total)} parking spaces` : ''}.`,
    // the scheme across the whole site that the low and mid-rise housing controls give, where the LEP's zone takes none
    s.lmrY && s.lmr ? `Under the Housing SEPP's low and mid-rise housing controls, ${s.lmr.distanceM <= 0 ? `in the ${s.lmr.name}` : `${fmt(s.lmr.distanceM)} m from the ${s.lmr.name}`}, the whole site${lotCount(b) > 1 ? `, its ${lotCount(b)} lots as one,` : ''} holds a residential flat building of ${storeyWord(s.lmrY.storeys)}: ${area(s.lmrY.gfa)} of floor area${s.lmrY.units.total ? `, ${fmt(s.lmrY.units.total)} apartments` : ''}${s.lmrY.parking.total ? ` and ${fmt(s.lmrY.parking.total)} parking spaces` : ''}.` : '',
    exceeds && s.retained ? `What stands today, about ${ex!.storeys ?? '?'} storeys and ${about(standsFloor(s, ex)!.sqm, A)}, is over the controls, and need not come down to them: kept, or rebuilt to its own envelope under a clause 4.6 variation, it holds about ${area(s.retained.gfa)}${s.retained.units.total ? ` and ${fmt(s.retained.units.total)} apartments` : ''}.`
      : exceeds ? `What stands today, about ${ex!.storeys ?? '?'} storeys and ${about(standsFloor(s, ex)!.sqm, A)}, exceeds every path: redevelopment within the controls would cut the floor area.`
      : ex?.gbaSqm && y.gfa ? `What stands today holds about ${area(ex.gbaSqm)}${y.gfa > ex.gbaSqm ? `: redevelopment within the controls adds about ${area(y.gfa - ex.gbaSqm)}` : ''}.` : '',
    s.reshaped && paths.some((p) => p.sc.id === 'reshaped') ? (s.reshaped.complies
      ? `Reshaped into the office's feasible footprints so that its apartments get their sun, it holds ${area(s.reshaped.y.gfa)}${s.reshaped.y.units.total ? ` and ${fmt(s.reshaped.y.units.total)} apartments` : ''}.`
      : `Reshaped into the office's feasible footprints, it holds ${area(s.reshaped.y.gfa)}, but no layout of them meets the ADG's sun here.`) : '',
    s.todY && paths.some((p) => p.sc.id === 'tod') ? `The Housing SEPP's TOD controls lift it to ${area(s.todY.gfa)}${s.todY.units.total ? ` and ${fmt(s.todY.units.total)} apartments` : ''}.` : '',
    s.bonus && paths.some((p) => p.sc.id === 'affordableBonus') ? `The affordable housing bonus adds ${area(s.bonus.gfa - y.gfa)}${s.bonus.units.total > y.units.total ? ` and ${fmt(s.bonus.units.total - y.units.total)} apartments` : ''}.` : '',
    s.max ? `Filled to the height, the envelope holds ${area(s.max.gfa)}, the case for a clause 4.6 variation or a planning proposal.` : '',
  ]);
  return { id: '01_planning_yield', title: 'Planning yield', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + right, full: true,
    narrative, accent: inks().accent, legend, sources: `${NOT_A_DESIGN} Site area from the NSW cadastre: confirm against survey.${standingFromMeshes(b).height ? ` What stands has its height from Google's Photorealistic 3D Tiles (${meshCredits(b)}).` : ''} Retrieved ${b.generatedAt.slice(0, 10)}.` };
}

/**
 * The land round the site, the page after the overview (Z. 2026-11: "maybe in this feasibility exercise it is not
 * really important what zone you are in, but how many units are in, how much the building is worth … maybe we should
 * rethink what we show there"). What an investor asks of the land before anything is drawn: who holds each property
 * next to the site, how many dwellings stand on it, whether it can be bought and built on, and what it is worth. The
 * plan at the overview's scale: each property in the colour of its class (one owner with potential, a strata scheme,
 * low potential), each lot with its number, its dwellings and its land value; beside it the site's own titles and the
 * properties nearest it in a table. The values are the Valuer General's, the land alone; the sales the register's.
 */
function landSlide(b: YieldBundle, s: YieldStudy): Slide {
  const land = b.land ?? [], site = land.filter((lp) => lp.isSite), near = land.filter((lp) => !lp.isSite);
  const sum = (ls: LandParcel[], f: (lp: LandParcel) => number | undefined) => ls.reduce((t, lp) => t + (f(lp) ?? 0), 0);
  const perSqm = (v: number, a: number) => (a > 0 ? `$${fmt(Math.round(v / a / 10) * 10)}/m²` : '—');
  const siteArea = sum(site, (lp) => lp.areaSqm), siteValue = sum(site, (lp) => lp.landValue?.value), siteUnits = sum(site, (lp) => lp.units);
  const adjoining = near.filter((lp) => lp.distanceM === 0), open = adjoining.filter((lp) => landClass(lp) === 'open');
  const year = Math.max(0, ...land.map((lp) => lp.landValue?.year ?? 0));
  // (the register counts addresses: a strata scheme's units, the flats on one title, or the one address of a house,
  // a shop or a church alike. It read "1 house" on a parish church.)
  const dwell = (lp: LandParcel) => (lp.strata ? `${lp.units} units` : lp.units > 1 ? `${lp.units} flats` : '1 address');
  const row = (lp: LandParcel): TRow => ({ cells: [esc(titleCase(lp.address.replace(/\s+MAROUBRA$|\s+[A-Z]+$/, (m) => (near.concat(site).every((x) => x.address.endsWith(m)) ? '' : m)))), fmt(lp.areaSqm), esc(dwell(lp)), fmt(lp.owners),
    lp.landValue ? money(lp.landValue.value) : '—', lp.landValue ? perSqm(lp.landValue.value, lp.areaSqm) : '—', lp.lastSale ? `${money(lp.lastSale.price)} ${lp.lastSale.date.slice(0, 4)}` : lp.unitSales ? `units ${money(lp.unitSales.median)}` : '—'],
    ...(landClass(lp) === 'open' ? {} : { note: lp.reason ?? (lp.strata ? 'strata scheme' : 'low potential') }) });
  const cols = [{ head: 'Property', w: '31mm' }, { head: 'Land m²', r: true, w: '13mm' }, { head: 'On it', w: '16mm' }, { head: 'Owners', r: true, w: '12mm' }, { head: 'Land value', r: true, w: '16mm' }, { head: 'Per m²', r: true, w: '17mm' }, { head: 'Last sale', r: true }];
  const total = (label: string, ls: LandParcel[]): TRow => ({ cells: [label, fmt(sum(ls, (lp) => lp.areaSqm)), `${fmt(sum(ls, (lp) => lp.units))}`, fmt(sum(ls, (lp) => lp.owners)), money(sum(ls, (lp) => lp.landValue?.value)), perSqm(sum(ls, (lp) => lp.landValue?.value), sum(ls, (lp) => lp.areaSqm)), ''], cls: 'total' });
  // the nearest properties, those that touch the site first: as many as the column holds
  const shown = near.slice(0, Math.max(adjoining.length, Math.min(near.length, 12 - site.length)));
  const blocks = [
    zBlock('The site\'s titles', ytable(cols, [...site.map(row), ...(site.length > 1 ? [total('The site', site)] : [])], true)),
    zBlock('The land next to it · nearest first', ytable(cols, [...shown.map(row), ...(adjoining.length > 1 ? [total(`The ${adjoining.length} that adjoin it`, adjoining)] : [])], true)),
  ];
  // With the neighbours: what each adjoining property of one owner would add, by the floor space ratio of the study's
  // best path alone (no massing is drawn or tested for the larger site): its land, its floor area at the ratio, about
  // how many apartments at the path's own floor area to each, and the land value to an apartment.
  const lead = s.lmrY && s.lmr?.fsr ? { y: s.lmrY, fsr: s.lmr.fsr, word: 'the low and mid-rise ratio' } : b.controls.fsr && s.base.gfa ? { y: s.base, fsr: b.controls.fsr, word: 'the LEP\'s ratio' } : undefined;
  const A0 = b.siteAreaSqm ?? siteArea;
  const perUnit = lead && lead.y.units.total ? lead.y.gfa / lead.y.units.total : 0;
  const joinRow = (label: string, add: LandParcel[], cls?: string): TRow => {
    const a = A0 + sum(add, (lp) => lp.areaSqm), v = siteValue + sum(add, (lp) => lp.landValue?.value);
    const gfa = add.length ? lead!.fsr * a : lead!.y.gfa, units = perUnit ? Math.round(gfa / perUnit) : 0;
    return { cells: [label, fmt(Math.round(a)), fmt(site.length + add.length), siteValue ? money(v) : '—', area(gfa), units ? fmt(units) : '—', units && siteValue ? money(v / units) : '—'], ...(cls ? { cls } : {}) };
  };
  const joinCols = [{ head: 'Land', w: '31mm' }, { head: 'Land m²', r: true, w: '13mm' }, { head: 'Owners', r: true, w: '12mm' }, { head: 'Land value', r: true, w: '16mm' }, { head: 'Floor area', r: true, w: '18mm' }, { head: 'Apartments', r: true, w: '15mm' }, { head: 'Land a unit', r: true }];
  const shortAddr = (lp: LandParcel) => titleCase(lp.address.replace(/\s+[A-Z]+$/, '')).replace(/ (Road|Street|Avenue|Parade|Lane|Place)$/, (m) => ({ ' Road': ' Rd', ' Street': ' St', ' Avenue': ' Ave', ' Parade': ' Pde', ' Lane': ' Ln', ' Place': ' Pl' } as Record<string, string>)[m] ?? m);
  if (lead && perUnit && open.length) blocks.push(zBlock(`With the neighbours · by ${lead.word}, ${lead.fsr}:1`, ytable(joinCols,
    [joinRow('The site alone', []), ...open.slice(0, 5).map((lp) => joinRow(`+ ${shortAddr(lp)}`, [lp])), ...(open.length > 1 ? [joinRow(`+ all ${open.length}`, open, 'total')] : [])], true)));
  const name = (scale: number) => ['The land round the site', `1:${fmt(scale).replace(',', ' ')}`, 'units, owners and land value'];
  // the lots the future context joins as one site, by the rule of the path the study leads with: small and narrow
  // sites together, as a developer assembles a block (Z. 2026-11: "for amalgamation we should apply amalgamations of
  // small sites together")
  const fut = futureBy(b, s, leadRule(s)), groups = fut.buildings.filter((fb) => fb.lots.length > 1);
  const plan = planView(b, s, { x: 0, y: 0, w: PAGE_W, h: PAGE_H }, {}, 'land', { room: PLAN_ROOM, inset: 6, keepOut: [labelBox(name(5000))], bw: 'white', land, joined: groups.map((fb) => fb.landRing) });
  const KEY = keySwatches(), LI = landInks();
  const sw = (c: LandClass) => `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${tint(LI[c], LAND_TINT)}" stroke="${LI[c] === '#ffffff' ? '#8f8f8f' : LI[c]}" stroke-width="0.3"/>`;
  const classes = (['open', 'strata', 'locked'] as LandClass[]).filter((c) => near.some((lp) => landClass(lp) === c));
  const legend: LegendEntry[] = [{ swatch: KEY.site, label: 'The site' }, ...classes.map((c) => ({ swatch: sw(c), label: LAND_WORD[c] })),
    { swatch: `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="#1c1c1c" stroke-width="0.3"/>`, label: 'Buildings; on each lot its street number, its units where it holds several, and its land value' },
    ...(groups.length ? [{ swatch: `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="none" stroke="${JOINED_INK()}" stroke-width="0.4" stroke-dasharray="0.9,0.5"/>`,
      label: `Lots joined as one site in the future context: ${fmt(groups.length)} ${groups.length === 1 ? 'site' : 'sites'} of ${fmt(groups.reduce((t, fb) => t + fb.lots.length, 0))} lots, small and narrow sites together` }] : []),
    ...(plan.kerbs.length ? [{ swatch: `<path d="M0.4,1.8H4.6" fill="none" stroke="#8c8c8c" stroke-width="0.25"/>`, label: 'Kerb line, indicative' }] : [])];
  const count = (k: number, one: string, many: string) => `${k === 1 ? 'one' : COUNT_WORD[k]?.toLowerCase() ?? k} ${k === 1 ? one : many}`;
  const adjStrata = adjoining.filter((lp) => lp.strata), adjLocked = adjoining.filter((lp) => landClass(lp) === 'locked');
  const all = (ls: LandParcel[]) => ls.length === adjoining.length;
  const adjoinWords = all(open) ? (adjoining.length === 1 ? 'one owner, with development potential' : 'each one owner, with development potential')
    : all(adjStrata) ? (adjoining.length === 1 ? `a strata scheme of ${fmt(sum(adjStrata, (lp) => lp.owners))} owners` : `all strata schemes, ${fmt(sum(adjStrata, (lp) => lp.owners))} owners among them`)
    : [open.length ? `${open.length} of one owner with development potential` : '', adjStrata.length ? `${adjStrata.length} strata (${fmt(sum(adjStrata, (lp) => lp.owners))} owners)` : '', adjLocked.length ? `${adjLocked.length} of low potential` : ''].filter(Boolean).join(', ');
  const narrative = brief([
    `The site is ${count(site.length, 'title', 'titles')}, ${area(siteArea)} of land${siteValue ? ` valued at ${money(siteValue)} (${perSqm(siteValue, siteArea)}, the land alone)` : ''}, with ${count(siteUnits, 'address', 'addresses')} on it.`,
    adjoining.length ? `${count(adjoining.length, 'property adjoins', 'properties adjoin').replace(/^./, (ch) => ch.toUpperCase())} it: ${adjoinWords}${sum(adjoining, (lp) => lp.landValue?.value) ? `; ${area(sum(adjoining, (lp) => lp.areaSqm))} valued at ${money(sum(adjoining, (lp) => lp.landValue?.value))} together` : ''}.` : 'No other property adjoins it.',
    lead && perUnit && open.length ? `Adding ${open.length === 1 ? 'it' : `all ${open.length}`} would take the land to ${area(A0 + sum(open, (lp) => lp.areaSqm))} and, by ${lead.word} alone, about ${fmt(Math.round((lead.fsr * (A0 + sum(open, (lp) => lp.areaSqm))) / perUnit))} apartments against ${fmt(lead.y.units.total)}.` : '',
    near.some((lp) => lp.strata) ? `Within ${LAND_REACH_M} m, ${count(near.filter((lp) => lp.strata).length, 'property is a strata scheme', 'properties are strata schemes')}, ${fmt(sum(near.filter((lp) => lp.strata), (lp) => lp.owners))} owners among them.` : '',
  ], 560);
  return { id: '02_land', title: 'The land round the site', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + bleedFigure(0, PAGE_H, plan.svg) + mapLabel(0, name(plan.scale)), full: true, narrative, accent: inks().accent, legend,
    sources: `Properties, their unit addresses and strata plans from the NSW cadastre and property register, read as the capacity study reads them (ownership from plan types, not title searches): a strata scheme counts an owner to each lot. Land values are the NSW Valuer General's${year ? `, base date 1 July ${year}` : ''}, the land alone without what stands on it; sales are the last on the Valuer General's register, whole properties, and a scheme's unit sales by their median. Neither is a valuation.${lead && perUnit && open.length ? ' "With the neighbours" multiplies the larger site by the ratio and divides by the floor area the study\'s path gives an apartment: no massing of it is drawn or tested, and its sun, its shadow and its separations are not read.' : ''} ${NOT_A_DESIGN} Retrieved ${b.generatedAt.slice(0, 10)}.` };
}

/** A path's spread: its figures, its controls, its schedule and its mix; its massing over its plan. */
function schemeSlide(b: YieldBundle, s0: YieldStudy, p: Path, n: number, last: number, planOn?: number, floorsToo = false): Slide {
  const y = p.y!, a = y.assumptions, c = b.controls, A = b.siteAreaSqm ?? 0;
  const id = p.sc.id;
  const s = studyFor(b, s0, id);
  const apartments = y.units.total > 0;
  const k = id === 'affordableBonus' ? 1 + a.affordableBonus : 1;
  const pct = Math.round(a.affordableBonus * 100);
  const figs = zFigures([
    ['building type', ARCH_SHORT[y.archetype]],
    ['storeys · height', y.storeys ? `${y.storeys} · ${m1(Math.round(y.heightM * 10) / 10)} to the roof` : '—'],
    ['gross floor area · FSR', y.gfa ? `${area(y.gfa)} · ${ratio(y.gfa, A)}` : '—'],
  ], [
    apartments ? ['apartments', `${fmt(y.units.total)} · average ${fmt(y.averageUnitSqm, 1)} m²`] : ['commercial floor area', y.gfaByUse.commercial ? `${area(y.gfaByUse.commercial)} GFA · ${area(y.gfaByUse.commercial * a.commercialNlaRatio)} NLA` : '—'],
    apartments ? ['saleable area · retail', `${area(y.nsa)} NSA${y.gfaByUse.retail ? ` · ${area(y.gfaByUse.retail * a.retailNlaRatio)} retail NLA` : ''}`] : ['retail', y.gfaByUse.retail ? `${area(y.gfaByUse.retail)} GFA` : '—'],
    ['car parking', y.parking.total ? `${fmt(y.parking.total)} spaces · ${y.parking.basementLevels} basement ${y.parking.basementLevels === 1 ? 'level' : 'levels'}` : '—'],
  ], 9.6);
  // Against the controls: the LEP's (lifted by the bonus on its spread), and the ADG's that the drawing answers.
  const ctl: TRow[] = [];
  const todPath = id === 'tod' && s.tod ? s.tod : undefined;
  if (todPath) {
    // the TOD's standards, or the LEP's where more generous
    const lim = todPath.hobM ?? 0, ratioCap = todPath.fsr ?? 0;
    ctl.push({ cells: ['Height of building', esc(`${m1(lim)} (TOD${s.hob?.metres && s.hob.metres >= lim - 1e-6 ? ', the LEP\'s' : ''})`), esc(y.heightM ? `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}` : '—'), okMark(y.heightM ? y.heightM <= lim + 1e-6 : null)] });
    ctl.push({ cells: ['Floor space ratio', esc(`${ratioCap.toFixed(2)}:1 (TOD)`), esc(ratio(y.gfa, A)), okMark(y.gfa ? y.gfa <= ratioCap * A + 1 : null)] });
    if (A) ctl.push({ cells: ['Gross floor area', esc(area(ratioCap * A)), esc(y.gfa ? area(y.gfa) : '—'), okMark(y.gfa ? y.gfa <= ratioCap * A + 1 : null)] });
    if (todPath.lotWidthM !== undefined) ctl.push({ cells: ['Lot width (TOD)', esc(`${TOD_SEPP.minLotWidthM} m`), esc(`${fmt(todPath.lotWidthM, 1)} m`), okMark(todPath.wideEnough ?? null)] });
    ctl.push({ cells: ['Affordable housing (TOD)', esc('2% of GFA from 2,000 m²'), esc(y.gfa >= TOD_SEPP.affordableFromSqm ? `${area(y.gfa * TOD_SEPP.affordableShare)}, in perpetuity` : 'not asked under 2,000 m²'), okMark(true)] });
  } else if (id === 'lowMidRise' && s.lmr) {
    // the low and mid-rise housing standards, or the LEP's where more generous, and the lot they ask for: four rows
    // (the ratio with its floor area, the lot's size with its width), so the page's tables stay clear of its key
    const l = s.lmr, lim = l.hobM ?? 0, ratioCap = l.fsr ?? 0;
    ctl.push({ cells: ['Height of building', esc(`${m1(lim)} (LMR${s.hob?.metres && s.hob.metres >= lim - 1e-6 ? ', the LEP\'s' : ''})`), esc(y.heightM ? `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}` : '—'), okMark(y.heightM ? y.heightM <= lim + 1e-6 : null)] });
    ctl.push({ cells: ['Floor space ratio', esc(`${ratioCap.toFixed(2)}:1 (LMR)${A ? ` · ${area(ratioCap * A)}` : ''}`), esc(`${ratio(y.gfa, A)}${y.gfa ? ` · ${area(y.gfa)}` : ''}`), okMark(y.gfa ? y.gfa <= ratioCap * A + 1 : null)] });
    if (A) ctl.push({ cells: ['Lot (LMR)', esc(`${area(LMR_LOW_RISE.minLotSqm)}, ${LMR_LOW_RISE.minLotWidthM} m wide`), esc(`${area(A)}${l.lotWidthM !== undefined ? `, ${fmt(l.lotWidthM, 1)} m wide` : ''}`), okMark(l.bigEnough === undefined ? null : l.bigEnough && l.wideEnough !== false)] });
    ctl.push({ cells: ['Town centre (LMR)', esc('within 800 m walking'), esc(l.distanceM <= 0 ? `in the ${l.name}` : `${fmt(l.distanceM)} m, straight line`), okMark(null)] });
  } else {
  if (s.hob) {
    const limitM = s.hob.metres ? s.hob.metres * k : undefined;
    const hob = s.hob.rl ? `RL ${fmt(s.hob.value, 1)}` : m1(s.hob.value);
    ctl.push({ cells: ['Height of building', esc(k > 1 ? `${hob} + ${pct}%` : hob),
      esc(y.heightM ? `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}` : '—'), okMark(limitM && y.heightM ? y.heightM <= limitM + 1e-6 : null)] });
  }
  if (c.fsr) ctl.push({ cells: ['Floor space ratio', esc(`${c.fsr.toFixed(2)}:1${k > 1 ? ` + ${pct}%` : ''}`), esc(ratio(y.gfa, A)), okMark(y.gfa ? y.gfa <= c.fsr * k * A + 1 : null)] });
  if (c.fsr && A) ctl.push({ cells: ['Gross floor area', esc(area(c.fsr * k * A)), esc(y.gfa ? area(y.gfa) : '—'), okMark(y.gfa ? y.gfa <= c.fsr * k * A + 1 : null)] });
  }
  // (the low and mid-rise path's lot is in its own row above: the LEP's minimum is a subdivision's)
  if (c.minLotSizeSqm && id !== 'lowMidRise') ctl.push({ cells: ['Minimum lot size', esc(area(c.minLotSizeSqm)), esc(A ? area(A) : '—'), okMark(A ? A >= c.minLotSizeSqm : null)] });
  if (apartments) {
    const laid = id === 'reshaped' ? s.reshaped : undefined;
    const deepest = laid ? Math.max(...laid.buildings.map((bd) => bd.depthM)) : 0;
    ctl.push(id === 'rebuiltAsStands'
      ? { cells: ['ADG 2E building depth', '12–18 m', 'as it stands: to test', okMark(null)] }
      : id === 'lowMidRise'
        ? { cells: ['ADG 2E building depth', '12–18 m', 'one envelope: the plan in it to design', okMark(null)] }
      : laid
        ? { cells: ['ADG 2E building depth', '12–18 m', esc(deepest > 18 ? `${fmt(deepest)} m, apartments facing east and west` : `${fmt(deepest)} m`), okMark(deepest > 18 ? null : true)] }
      : { cells: ['ADG 2E building depth', '12–18 m', esc(y.tiers.some((t) => t.held === 'deep') ? `deeper than ${m1(a.maxDepth)} under the upper storeys: the plan to design` : y.tiers.some((t) => t.held === 'depth') ? `plates held to ${m1(a.maxDepth)}` : 'within the depth'), okMark(y.tiers.some((t) => t.held === 'deep') ? null : true)] });
    const ds = y.adg.deepSoil;
    ctl.push({ cells: ['ADG 3E deep soil', esc(area(ds.requiredSqm)), esc(ds.possible ? `${area(ds.groundFreeSqm)} clear` : 'not in this envelope'), okMark(ds.possible)] });
  }
  // Each path's tables keep the same columns, page after page: the widths are the widest any path needs.
  const ctlTable = ytable([{ head: 'Control', w: '38mm' }, { head: id === 'affordableBonus' ? 'Permitted, with the bonus' : 'Permitted', w: '50mm' }, { head: 'This path' }, { head: '', w: '5mm' }], ctl, true);
  // The schedule, tier by tier, keyed to the plan's numbers.
  const set = (v: number) => fmt(v, v % 1 ? 1 : 0);
  const gfaOf = (i: number) => y.floors.filter((f) => f.tier === i).reduce((sum, f) => sum + f.gfa, 0);
  const sched: TRow[] = y.tiers.map((t, i) => {
    const built = Math.max(0, Math.min(t.to, y.storeys) - t.from + 1);
    const st = t.from === t.to ? `${t.from}` : `${t.from}–${t.to}`;
    const held = t.held === 'tower' ? ', tower plate' : t.held === 'depth' ? `, ${m1(a.maxDepth)} deep` : t.held === 'deep' ? ', whole under the storeys above' : '';
    // a reshaped scheme's building is named by its plan: "single-loaded, 12 m"
    const use = id === 'reshaped' && t.name.includes(' · ') ? t.name.split(' · ')[1] : USE_WORD[t.use] + held;
    return { cls: built ? undefined : 'dim', cells: [tierKey(i + 1), esc(built && built < t.to - t.from + 1 ? `${st} (${built} built)` : st), esc(use),
      esc(t.existing ? 'as it stands' : `${set(t.front)} / ${set(t.side)} / ${set(t.rear)} m`), esc(area(t.plateSqm)), esc(built ? area(gfaOf(i)) : 'not built')] };
  });
  if (y.tiers.length) sched.push({ cls: 'tot', cells: ['Total', esc(storeyWord(y.storeys)), '', '', esc(area(y.gba)), esc(area(y.gfa))] });
  const schedTable = y.tiers.length
    ? ytable([{ head: 'Tier', w: '9mm' }, { head: 'Storeys', w: '22mm' }, { head: 'Use', w: '24mm' }, { head: 'Setbacks F / S / R', w: '28mm' }, { head: 'Plate GBA', r: true }, { head: 'GFA', r: true, w: '18mm' }], sched, true)
    : '<div class="ynote">No building type is studied for this zone: the floor space ratio\'s floor area alone.</div>';
  const blocks = [zBlock('The scheme', figs), zBlock('Against the controls', ctlTable), zBlock('Schedule', schedTable)];
  if (apartments) {
    const kinds = inMix(y);
    const pc = (v: number) => `${fmt(v * 100, (v * 100) % 1 ? 1 : 0)}%`;
    const mixRows: TRow[] = kinds.map((kd) => ({ cells: [esc(UNIT_NAME[kd]), esc(pc(a.mix[kd])), esc(area(ADG_MINIMUM[kd])), esc(area(a.sizes[kd])), esc(fmt(y.units[kd])), esc(area(y.units[kd] * a.sizes[kd]))] }));
    mixRows.push({ cls: 'tot', cells: ['Total', '', '', esc(`avg ${fmt(y.averageUnitSqm, 1)} m²`), esc(fmt(y.units.total)), esc(area(kinds.reduce((t, kd) => t + y.units[kd] * a.sizes[kd], 0)))] });
    blocks.push(zBlock('Apartments', ytable([{ head: 'Unit', w: '24mm' }, { head: 'Share', r: true, w: '16mm' }, { head: 'ADG 4D min.', r: true, w: '28mm' }, { head: 'Area each', r: true, w: '24mm' }, { head: 'Units', r: true, w: '14mm' }, { head: 'Area', r: true }], mixRows, true)));
  }
  const figures = schemeFigures(b, s, { y }, id, y.storeys ? `${storeyWord(y.storeys)} · ${area(y.gfa)} GFA${y.units.total ? ` · ${fmt(y.units.total)} units` : ''}` : 'the height plane over the site');
  const governs = y.governs === 'fsr' ? `The floor space ratio governs: the height would allow ${y.storeysByHeight} storeys.` : y.governs === 'envelope' ? 'The setbacks and the height govern: the floor space ratio is not reached.' : 'No floor space ratio is mapped: the height governs.';
  const what = `${storeyWord(y.storeys)}, ${m1(Math.round(y.heightM * 10) / 10)} to the roof: ${area(y.gfa)} of floor area (${ratio(y.gfa, A)})${y.units.total ? `, ${fmt(y.units.total)} apartments` : ''}${y.parking.total ? ` and ${fmt(y.parking.total)} parking spaces` : ''}`;
  const narrative = id === 'withinControls'
    ? brief([y.archetype === 'none' ? `${c.zoneCode ?? 'The zone'} takes no residential flat building, shop-top housing or office building.` : `Within the LEP's height and floor space ratio and the ADG's separations, the site holds ${what}.`, y.archetype === 'none' ? '' : governs])
    : id === 'affordableBonus'
      ? brief([`With ${pct}% more height and floor space ratio for 15% affordable housing, held for 15 years, the Housing SEPP's in-fill bonus gives ${what}.`,
        `That is ${area(y.gfa - s.base.gfa)}${y.units.total > s.base.units.total ? ` and ${fmt(y.units.total - s.base.units.total)} apartments` : ''} more than within the controls, about ${fmt(Math.round(y.units.total * 0.15))} of them affordable. Eligibility to confirm.`])
      : id === 'lowMidRise' && s.lmr
        ? brief([`Under the Housing SEPP's low and mid-rise housing controls, ${s.lmr.distanceM <= 0 ? `in the ${s.lmr.name}` : `${fmt(s.lmr.distanceM)} m from the ${s.lmr.name}`}, the whole site${lotCount(b) > 1 ? `, its ${lotCount(b)} lots as one,` : ''} holds one volume to its setbacks and its height: ${what}.`,
          y.governs === 'fsr' ? `The floor space ratio governs: the envelope would hold ${area(y.gfaCapacity)}, and the ${(s.lmr.fsr ?? 0).toFixed(2)}:1 allows ${pctOf(y.gfa, y.gfaCapacity)} of it.` : 'The envelope governs: the floor space ratio is not reached.',
          `${s.standing?.gfa ? `What stands holds about ${area(s.standing.gfa)}. ` : ''}Eligibility to confirm.`], 680)
      : id === 'tod' && s.tod
        ? brief([`Under the Housing SEPP's transport oriented development controls in the ${s.tod.name} TOD area, the site holds ${what}.`,
          `That is ${area(y.gfa - s.base.gfa)}${y.units.total > s.base.units.total ? ` and ${fmt(y.units.total - s.base.units.total)} apartments` : ''} more than the LEP's controls give${y.gfa >= TOD_SEPP.affordableFromSqm ? `, ${area(y.gfa * TOD_SEPP.affordableShare)} of it affordable housing in perpetuity` : ''}.`])
      : id === 'reshaped' && s.reshaped
        ? brief([`Reshaped into the office's feasible footprints, ${s.reshaped.layout}, the site holds ${what}.`,
          s.reshaped.complies
            ? `${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} of the apartments get ${sunRule(b).hours} hours of sun at mid winter and ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} none, meeting ADG 4A: ${s.base.gfa > y.gfa + 1 ? `${area(s.base.gfa - y.gfa)} less than the envelope within the controls, the floor area the sun costs` : 'as much as the envelope within the controls'}.`
            : `No layout of them meets ADG 4A here: this one comes nearest, ${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} of its apartments with ${sunRule(b).hours} hours and ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} with none.`])
      : id === 'rebuiltAsStands'
        ? brief([`Kept and refurbished, or rebuilt on its footprint to the height it stands at, what stands holds ${what}.`,
          `That is ${area(y.gfa - s.base.gfa)}${y.units.total > s.base.units.total ? ` and ${fmt(y.units.total - s.base.units.total)} apartments` : ''} more than within the controls. Over the LEP's height and floor space ratio, it needs a clause 4.6 variation, argued on adding no bulk to what stands${y.archetype === 'residential' && s.base.archetype === 'none' ? ', and existing use rights for apartments the zone no longer permits' : ''}; to confirm with a planner.`])
      : brief([`Filled to the height plane within the setbacks, the envelope holds ${what}.`,
        c.fsr ? `That is ${area(y.gfa - s.base.gfa)} over the LEP's ${c.fsr.toFixed(2)}:1: the case a clause 4.6 variation or a planning proposal has to carry.` : '']);
  return { id: `${String(n).padStart(2, '0')}_${id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)}`, title: SCENARIO_TITLE[id], subtitle: subtitleOf(b, s), textHtml: '',
    figureHtml: zFlow(blocks) + figures.html, full: true, narrative, accent: id === 'envelopeToHeight' ? inks().F.deep : inks().accent,
    legend: schemeLegend(b, s, y, false, figures.kerbs), sources: `${NOT_A_DESIGN} ${PATH_BASIS[id]}${s.tod?.regime === 'alternative' && (id === 'withinControls' || id === 'reshaped') ? ` The LEP's height and floor space ratio here are ${s.tod.alternative!.council}'s alternative TOD controls${s.tod.alternative!.from ? `, in force from ${s.tod.alternative!.from}` : ''}.` : ''}${planOn ? ` Its plan and its separations are on page ${String(planOn).padStart(2, '0')}${floorsToo ? `, its floors on page ${String(planOn + 1).padStart(2, '0')}` : ''}, its shadow on page ${String(planOn + (floorsToo ? 2 : 1)).padStart(2, '0')}.` : ''} Every assumption is on page ${String(last).padStart(2, '0')}.${meshNote(b)}${treesNote(b)}` };
}

/** The neighbours' future, as the keys name it. */
const futLabel = (s: YieldStudy) => `Neighbours' future: a feasible footprint on each lot (or lots joined) that may redevelop, to ${FUTURE_WORDS[s.future.rule]}`;
/** A separation reading's mark: ✓ clear, the dash where it holds only with a blank face, ✗ short of that too. */
const separationMark = (r: SeparationReading) => (r.status === 'clear' ? true : r.status === 'blank' ? null : false);
/** The worse of a neighbour's two readings, today's and built out. */
const worseReading = (r: SeparationRow): SeparationReading => (r.future && r.future.distanceM - r.future.band.between < r.today.distanceM - r.today.band.between ? r.future : r.today);
/**
 * The paths the compliance pages test: every path the study drew a massing for, each with its sun, shadow and
 * separations. What stands today is tested first and always, where anything stands with a height (Z. 2026-11: the
 * current structures' compliance before any designed massing's). Every scenario with a spread has its pages, the
 * path that rebuilds what stands too, though its massing is what stands (Z. 2026-11: "do the compliance sheets for
 * every scenario produced … even for this"), and a scheme with no apartments, whose shadow and separations are
 * tested though no apartment's sun is.
 */
const testedPaths = (b: YieldBundle, s: YieldStudy, paths: Path[]) => paths
  .map((p): Path => (p.sc.id === 'standsToday' ? { ...p, y: s.standing } : p))
  .filter((p) => p.y && p.y.storeys > 0 && pathSun(b, s, p.sc.id)?.shadow).map((p) => ({ p, ps: pathSun(b, s, p.sc.id)! }));
/** Whether a tested path has typical floors to draw (a tier of its scheme a bar or an L): they have a page of their own, after its plan's. */
const hasFloorsOf = (id: Scenario['id'], ps: PathSun) => id !== 'standsToday' && id !== 'rebuiltAsStands' && floorBars(ps.y).length > 0;
/** Whether a tested path holds apartments: its solar access has a page of its own, after its shadow's. */
const hasHomes = (ps: PathSun) => (ps.apartments?.total ?? 0) > 0;
/** A path's added shadow in a few words: "4 lots, 1 heritage item", or "none". */
function shadowShort(ps: PathSun): string {
  const sh = ps.shadow!;
  const said = (['home', 'heritage', 'park'] as ShadeKind[]).filter((k) => sh.shaded[k]).map((k) => `${sh.shaded[k]} ${k === 'home' ? (sh.shaded[k] === 1 ? 'lot' : 'lots') : k === 'park' ? (sh.shaded[k] === 1 ? 'park' : 'parks') : (sh.shaded[k] === 1 ? 'heritage item' : 'heritage items')}`);
  return said.length ? said.join(', ') : 'none';
}
/** A path's separations in a few words: "1 short", "2 blank face", "clear", "none near". */
function separationShort(ps: PathSun): string {
  if (!ps.separation.length) return 'none near';
  const short = ps.separation.filter((r) => worseReading(r).status === 'short').length, blank = ps.separation.filter((r) => worseReading(r).status === 'blank').length;
  return [short ? `${short} short` : '', blank ? `${blank} blank face` : ''].filter(Boolean).join(', ') || 'clear';
}
/** A drawing at any place on the spread, drawn into a box at its own origin. */
const figureAt = (left: number, top: number, w: number, h: number, inner: string) =>
  `<svg class="abs" style="left:${left}mm;top:${top}mm" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}" fill="${tpl().ink}">${inner}</svg>`;
/** A drawing's name in its corner, at any place on the spread. */
const labelAt = (left: number, top: number, inset: number, parts: string[]) =>
  `<div class="abs maplabel" style="left:${left + inset}mm;top:${top + inset}mm">${esc(parts.filter(Boolean).join(' · '))}</div>`;

/** An option's name on its two test pages, short enough to stand on one line with the page's own. */
const TEST_NAME: Record<Scenario['id'], string> = {
  standsToday: 'Stands today', rebuiltAsStands: 'Rebuilt to what stands', withinControls: 'Within the controls', reshaped: 'Reshaped to comply', tod: 'TOD controls', lowMidRise: 'Low and mid-rise',
  affordableBonus: 'Affordable bonus', envelopeToHeight: 'Envelope to the height',
};
/** The two pages an option is tested on: what each is called after the option's name, and how its id ends. */
const TEST_PAGE = { plan: { title: 'plan', id: 'plan_and_separation' }, floors: { title: 'floors', id: 'floors' }, shadow: { title: 'shadow', id: 'shadow' }, solar: { title: 'solar access', id: 'solar_access' }, sunEye: { title: 'from the sun', id: 'views_from_the_sun' } } as const;
/** Whether a page is one of an option's test pages, by its id. */
export const isTestPage = (id: string, kind?: keyof typeof TEST_PAGE): boolean => (kind ? [kind] : (['plan', 'floors', 'shadow', 'solar', 'sunEye'] as const)).some((k) => id.endsWith(`_${TEST_PAGE[k].id}`));

/**
 * A typical floor of each tier, sketched as the office's feasible footprints plan one (Z. 2026-11: "would it be
 * possible to sketch a simple plan of our building, according to the plans I provided before: single-loaded,
 * double-loaded volumes?"). A tier whose plate is one bar is drawn to its own length and depth: 12 m deep or so, a row
 * of apartments off a gallery along one side; deeper, two rows either side of a corridor, the lifts and stairs at its
 * middle. The apartments a floor are the study's own (its floor area a storey over its average apartment), so the
 * sketch and the schedule agree. A plate that is no bar (an envelope's L, a perimeter round a courtyard) has no
 * sketch: its plan is the design's. A diagram, not a design.
 */
function floorSketches(y: YieldResult, budgetMm = 70, wide?: { colMm: number; kMax: number }): string {
  // (`wide`: the sketches as a page's drawing, not a column's: the room across, the most millimetres a metre is drawn at, and their words a size up)
  const col = wide?.colMm ?? SKETCH_COLUMN_MM, F = wide ? 1.25 : 1;
  // (bars alike, storey for storey, are drawn once and counted)
  const bars: (FloorBar & { count: number })[] = [];
  for (const bb of floorBars(y)) {
    const same = bars.find((x) => Math.abs(x.L - bb.L) < 1 && Math.abs(x.D - bb.D) < 1 && x.from === bb.from && x.to === bb.to && !x.ell === !bb.ell);
    if (same) same.count++;
    else bars.push({ ...bb, count: 1 });
  }
  if (!bars.length) return '';
  const shown = bars.slice(0, wide ? 4 : 3);
  // (a bar is drawn along the page. An L is drawn the way it lies on the plan, to the nearest quarter turn, and not
  // mirrored: the plan is north up, so the frame's y is the page's up. Its width and height on the page, metres, and
  // where a point of its frame falls)
  const turned = (bb: FloorBar): { Wm: number; Hm: number; at: (x: number, yy: number) => [number, number] } => {
    if (!bb.ell) return { Wm: bb.L, Hm: bb.D, at: (x, yy) => [x, yy] };
    const q = ((Math.round(bb.ang / (Math.PI / 2)) % 4) + 4) % 4, c = [1, 0, -1, 0][q], sn = [0, 1, 0, -1][q];
    const raw = (x: number, yy: number): [number, number] => [x * c - yy * sn, -x * sn - yy * c];
    const cs = [raw(0, 0), raw(bb.L, 0), raw(0, bb.D), raw(bb.L, bb.D)], minX = Math.min(...cs.map((v) => v[0])), minY = Math.min(...cs.map((v) => v[1]));
    return { Wm: q % 2 ? bb.D : bb.L, Hm: q % 2 ? bb.L : bb.D, at: (x, yy) => { const v = raw(x, yy); return [v[0] - minX, v[1] - minY]; } };
  };
  const k = Math.max(0.9, Math.min(wide?.kMax ?? 1.9, (col - 10) / Math.max(...shown.map((bb) => turned(bb).Wm)), (budgetMm - shown.length * 12 * F) / shown.reduce((sum, bb) => sum + turned(bb).Hm, 0)));
  const BED = bedInks(), INKK = '#111111';
  const one = (bb: FloorBar & { count: number }): string => {
    const TR = turned(bb), x0 = 8, y0 = 6.5, W = TR.Wm * k, H = TR.Hm * k;
    const { parts, n, single, beds } = floorParts(bb, null);
    const g = parts.map((pt) => {
      const c0 = TR.at(pt.x, pt.y), c1 = TR.at(pt.x + pt.w, pt.y + pt.h);
      const x = x0 + Math.min(c0[0], c1[0]) * k, yy = y0 + Math.min(c0[1], c1[1]) * k, w = Math.abs(c1[0] - c0[0]) * k, h = Math.abs(c1[1] - c0[1]) * k;
      const box = `x="${x.toFixed(2)}" y="${yy.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"`;
      // (an apartment in its kind's colour, the kind written in it where it fits: 1B, 2B, 3B)
      if (pt.kind === 'unit') {
        const bed = pt.bed ?? 'two', tag = BED_TAG[bed];
        return `<rect data-unit="${bed}" ${box} fill="${BED[bed]}" stroke="${INKK}" stroke-width="0.16"/>`
          + (w >= 4.4 && h >= 4 ? `<text data-unit-tag="1" x="${(x + w / 2).toFixed(2)}" y="${(yy + (bb.ell ? h * 0.5 : single ? h * 0.62 : pt.y > 0 ? h * 0.72 : h * 0.36) + 0.7).toFixed(2)}" text-anchor="middle" font-size="${wide ? 2.6 : 1.9}" fill="${INKK}">${tag}</text>` : '');
      }
      if (pt.kind === 'core') return `<rect ${box} fill="#ffffff" stroke="${INKK}" stroke-width="0.18"/><path d="M${x.toFixed(2)},${yy.toFixed(2)}l${w.toFixed(2)},${h.toFixed(2)}M${(x + w).toFixed(2)},${yy.toFixed(2)}l${(-w).toFixed(2)},${h.toFixed(2)}" stroke="${INKK}" stroke-width="0.14"/>`;
      return `<rect${pt.kind === 'corridor' ? ' data-corridor="1"' : ''} ${box} fill="${pt.kind === 'bay' ? '#f0f0f0' : '#ffffff'}" stroke="${INKK}" stroke-width="0.16"/>`;
    });
    // (its outline: a bar's rectangle, an L's two wings)
    g.push(bb.ell ? `<path data-floor-ell="1" d="${([[0, 0], [bb.L, 0], [bb.L, bb.ell.b], [bb.ell.a, bb.ell.b], [bb.ell.a, bb.D], [0, bb.D]] as [number, number][]).map(([x, yy], i) => { const v = TR.at(x, yy); return `${i ? 'L' : 'M'}${(x0 + v[0] * k).toFixed(2)},${(y0 + v[1] * k).toFixed(2)}`; }).join('')}Z" fill="none" stroke="${INKK}" stroke-width="0.4" stroke-linejoin="miter"/>`
      : `<rect x="${x0}" y="${y0}" width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="none" stroke="${INKK}" stroke-width="0.4"/>`);
    // its length over it and its depth beside it, as the plan's separations are dimensioned
    const tick = (x: number, yy: number) => `M${(x - 0.6).toFixed(2)},${(yy + 0.6).toFixed(2)}L${(x + 0.6).toFixed(2)},${(yy - 0.6).toFixed(2)}`;
    g.push(`<path d="M${x0 - 0.8},${y0 - 2.2}H${(x0 + W + 0.8).toFixed(2)}M${x0 - 2.2},${y0 - 0.8}V${(y0 + H + 0.8).toFixed(2)}" fill="none" stroke="${INKK}" stroke-width="0.16"/><path d="${tick(x0, y0 - 2.2)}${tick(x0 + W, y0 - 2.2)}${tick(x0 - 2.2, y0)}${tick(x0 - 2.2, y0 + H)}" fill="none" stroke="${INKK}" stroke-width="0.3" stroke-linecap="round"/>`,
      `<text x="${(x0 + W / 2).toFixed(2)}" y="${(y0 - 3).toFixed(2)}" text-anchor="middle" font-size="${wide ? 2.7 : 2.2}" fill="${INKK}">${fmt(Math.round(TR.Wm))} m</text>`,
      `<text transform="translate(${(x0 - 3).toFixed(2)},${(y0 + H / 2).toFixed(2)}) rotate(-90)" text-anchor="middle" font-size="${wide ? 2.7 : 2.2}" fill="${INKK}">${fmt(Math.round(TR.Hm))} m</text>`);
    const wings = bb.ell ? [bb.ell.b, bb.ell.a] : [];
    const kind = bb.ell ? `an L of two wings, ${fmt(Math.round(wings[0]))} m and ${fmt(Math.round(wings[1]))} m deep, ${wings.every((d) => d > 13.5) ? 'double-loaded' : wings.every((d) => d <= 13.5) ? 'single-loaded' : 'one double-loaded, one single-loaded'}, the lifts and stairs at its corner${Math.max(...wings) > 22.5 ? '; a wing deeper than the office\'s 22 m, the plan to design' : ''}`
      : single ? 'single-loaded, a gallery along one side' : bb.D <= 19.5 ? 'double-loaded, a corridor down the middle'
        : `double-loaded${bb.axisNS ? ', facing east and west' : ''}${bb.D > 22.5 ? '; deeper than the office\'s 22 m, the plan to design' : ''}`;
    const sw = W + x0 + 2, sh = H + y0 + 1.5;
    // (its apartments by kind, each beside the colour it is drawn in: the key of the colours and the floor's count at
    // once. Beside the sketch where the column has the room, in a line under its caption where the bar fills it)
    const beside = sw <= col - 32 * F;
    const list = UNIT_KINDS.filter((u) => beds[u]).map((u) => `<div data-bed-count="${u}" data-n="${beds[u]}" style="display:flex;align-items:center;gap:1.6mm;${beside ? 'margin-top:0.9mm' : 'margin-right:4mm'}"><svg width="4mm" height="2.6mm" viewBox="0 0 4 2.6" style="flex:none"><rect x="0.1" y="0.1" width="3.8" height="2.4" fill="${BED[u]}" stroke="${INKK}" stroke-width="0.2"/></svg><span>${beds[u]} × ${UNIT_SHORT[u]}</span></div>`).join('');
    const svg = `<svg data-floor-sketch="${bb.ell ? 'ell' : single ? 'single' : 'double'}" width="${sw.toFixed(1)}mm" height="${sh.toFixed(1)}mm" viewBox="0 0 ${sw.toFixed(1)} ${sh.toFixed(1)}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}" style="display:block;flex:none">${g.join('')}</svg>`;
    return (beside ? `<div style="display:flex;align-items:flex-end;gap:4mm">${svg}<div style="font-size:${7 * F}pt;line-height:1.2;padding-bottom:1.5mm;white-space:nowrap">${list}</div></div>` : svg)
      + `<div style="font-size:${7 * F}pt;line-height:1.3;margin:0.6mm 0 ${beside ? 2.2 * F : 0.8}mm 8mm">${esc(`Storeys ${bb.from === bb.to ? bb.from : `${bb.from}–${bb.to}`}${bb.count > 1 ? ` · ${bb.count} buildings alike` : ''} · ${kind} · about ${n} apartments a floor`)}</div>`
      + (beside ? '' : `<div style="display:flex;flex-wrap:wrap;font-size:${7 * F}pt;line-height:1.2;margin:0 0 ${2.2 * F}mm 8mm">${list}</div>`);
  };
  return shown.map(one).join('')
    + `<div style="font-size:${6 * F}pt;line-height:1.35;color:#8a8a8a;margin-left:8mm">A diagram of how each plate could be planned, after the office's feasible footprints (single-loaded 12 m, double-loaded 18 m, 22 m facing east and west), its apartments in the study's mix: lifts and stairs crossed, the corridor or gallery white. Not a design.</div>`;
}

/** How the floors page draws a scheme's typical floors where YIELD_PLAN_FLOORS does not say: as an exploded isometric, or one flat plan over the next. */
const PLAN_FLOORS_DEFAULT: 'flat' | 'exploded' = 'exploded';
/** How much of the town the ground of an exploded isometric shows round the site, metres. */
const EXPLODE_GROUND_M = 6;
/** What an exploded floor is lifted clear of the one under it by, on the page, metres. */
const EXPLODE_CLEAR_M = 6;
/** The least a tier of one storey stands under the floor it is cut at: its slab, metres. */
const EXPLODE_SLAB_M = 0.4;
/**
 * A scheme as an exploded isometric (Z. 2026-12, on the typical floors sketched beside a plan of the whole
 * neighbourhood: "thinking if plans should be visible in some exploded isometry"; and, of a first drawing of it,
 * floors alone lifted over a ground cut to a rectangle: "finish this"). The building stands on its site in the
 * massings' own projection, from the street corner, taken apart tier by tier: the lowest tier on the ground, each
 * tier over it lifted clear so the floor under it shows. A tier is a volume, its walls ruled storey by storey; on it
 * lies its typical floor (floorParts) where its plate is a bar or an L, an apartment in the colour of its bedrooms,
 * and its plate alone where it is neither. The ground is the site in its chain line, the buildings next to it whole
 * and flat, and a north point. Each tier is named beside it with what a floor holds. Drawn at a round scale; the
 * fine dashed lines are the corners a tier is lifted along.
 */
function explodedFloors(b: YieldBundle, s: YieldStudy, y: YieldResult, box: { w: number; h: number }, id: string, town: { fill: string; line: string }): { svg: string; scale: number } {
  const nrm = frontNormalOf(s), turn = (TURN_DEG * Math.PI) / 180, elev = (ELEV_DEG * Math.PI) / 180, sinE = Math.sin(elev), cosE = Math.cos(elev);
  const cam = { x: nrm.x * Math.cos(turn) - nrm.y * Math.sin(turn), y: nrm.x * Math.sin(turn) + nrm.y * Math.cos(turn) };
  const d = { x: -cam.x, y: -cam.y }, r = { x: d.y, y: -d.x };
  const depth = (q: XY) => q.x * d.x + q.y * d.y;
  const Q = (q: XY, z: number): [number, number] => [q.x * r.x + q.y * r.y, -(depth(q) * sinE + z * cosE)];
  const bars = floorBars(y), zs = storeyZ(y);
  const tiers = y.tiers.map((tr, ti) => ({ tr, top: Math.min(tr.to, y.storeys), bar: bars.find((bb) => bb.tier === ti) })).filter((lv) => lv.top >= lv.tr.from && lv.tr.plate.some((rg) => rg.length >= 3));
  if (!tiers.length) return { svg: '', scale: 0 };
  // each tier's height, and where it stands once taken apart: the lowest on the ground, each over it lifted so far
  // that the floor under it is clear of its foot on the page
  const span = (rings: XY[][]) => { const ds = rings.flat().map(depth); return { near: Math.min(...ds), far: Math.max(...ds) }; };
  // (a tier's floor planned from the office's library is not a plan laid on the tier's roof: the tier stands to the
  // floor of its top storey, and that storey is cut UNIT_CUT_M over its floor and looked into, its walls standing)
  const levels: { tr: Tier; top: number; bar?: FloorBar; fp?: FloorPlan; z0: number; z1: number; zF: number; zTop: number }[] = [];
  tiers.forEach((lv, li) => {
    const tall = zs.top(lv.top) - zs.bottom(lv.tr.from);
    const fp = lv.bar ? floorParts(lv.bar) : undefined, cut = !!fp?.types;
    const under = levels[li - 1];
    const z0 = under ? under.zTop + ((span(under.tr.plate).far - span(lv.tr.plate).near) * sinE + EXPLODE_CLEAR_M) / cosE : 0;
    const zF = z0 + tall - (cut ? Math.min(zs.top(lv.top) - zs.bottom(lv.top), tall - EXPLODE_SLAB_M) : 0);
    levels.push({ ...lv, fp, z0, z1: z0 + tall, zF, zTop: cut ? zF + UNIT_CUT_M : z0 + tall });
  });
  // the ground: the site, and the buildings next to it, whole
  const xs = s.ring.map((q) => q.x), ys = s.ring.map((q) => q.y);
  const g = { x0: Math.min(...xs) - EXPLODE_GROUND_M, y0: Math.min(...ys) - EXPLODE_GROUND_M, x1: Math.max(...xs) + EXPLODE_GROUND_M, y1: Math.max(...ys) + EXPLODE_GROUND_M };
  const near = b.context.map((cb) => (cb.rings[0] ?? []).map(([lon, lat]) => s.toLocal(lon, lat))).filter((rg) => rg.length >= 3 && clipRect(rg, g.x0, g.y0, g.x1, g.y1).length >= 3);
  // the drawing's scale: the largest round one at which the ground fits across the page, the building fits down it,
  // and each tier's name fits beside it (the tiers are narrower than the ground, so their names stand over its edge)
  const ground = [{ x: g.x0, y: g.y0 }, { x: g.x1, y: g.y0 }, { x: g.x1, y: g.y1 }, { x: g.x0, y: g.y1 }].map((q) => Q(q, 0));
  const lifted = levels.flatMap((lv) => lv.tr.plate.flat().flatMap((q) => [Q(q, lv.z0), Q(q, lv.zTop)]));
  const all = [...ground, ...lifted];
  const gx0 = Math.min(...ground.map((q) => q[0])), gx1 = Math.max(...ground.map((q) => q[0]));
  const minY = Math.min(...all.map((q) => q[1])), maxY = Math.max(...all.map((q) => q[1])), floorsX1 = Math.max(...lifted.map((q) => q[0]));
  // (a tier's name: its storeys, its plate, how it is planned, what a floor holds. It is written before the scale
  // is found, for the scale to leave it the room its longest line needs and no more: the rooms of a floor that is
  // looked into are small, and every millimetre the name does not need is the drawing's)
  type NameLine = { text: string; bold?: boolean; swatch?: string };
  const nameOf = (lv: (typeof levels)[number]): NameLine[] => {
    const storeys = lv.tr.from === lv.top ? `Storey ${lv.tr.from}` : `Storeys ${lv.tr.from}–${lv.top}`, alike = lv.top > lv.tr.from ? `${lv.top - lv.tr.from + 1} floors alike` : 'one floor';
    const bb = lv.bar, fp = lv.fp;
    if (!bb || !fp) return [{ text: storeys, bold: true }, { text: alike }, { text: lv.tr.use === 'residential' ? 'apartments, their plan the design\'s' : USE_WORD[lv.tr.use] }];
    return [{ text: storeys, bold: true },
      { text: `${alike} · ${fmt(Math.round(bb.L))} × ${fmt(Math.round(bb.D))} m` },
      { text: bb.ell ? 'an L of two wings, lifts at its corner' : fp.single ? 'single-loaded, off a gallery' : 'double-loaded, off a corridor' },
      { text: `about ${fp.n} apartments a floor` },
      ...UNIT_KINDS.filter((u) => fp.beds[u]).map((u) => ({ text: `${fp.beds[u]} × ${UNIT_SHORT[u]}${typesOf(fp, u)}`, swatch: fp.types ? bedGround(u) : bedInks()[u] }))];
  };
  const EDGE = 6, TOP = 20, FOOT = 16;
  const NAME_W = Math.min(52, Math.max(34, Math.ceil(Math.max(...levels.flatMap((lv) => nameOf(lv).map((ln) => ln.text.length * (ln.bold ? 1.3 : 1.02) + (ln.swatch ? 4.8 : 0)))) + 4)));
  // (a scheme of one tier has the page over it free: its name may stand over its far edge, so far in from the tier's right-hand corner)
  const NAME_IN = levels.length === 1 ? 24 : 0;
  const across = (kk: number) => Math.max((gx1 - gx0) * kk, (floorsX1 - gx0) * kk + 7 + NAME_W - NAME_IN);
  const scale = [200, 250, 300, 350, 400, 450, 500, 600, 750, 1000, 1250, 1500, 2000].find((sc) => { const kk = 1000 / sc; return across(kk) <= box.w - 2 * EDGE && (maxY - minY) * kk <= box.h - TOP - FOOT; }) ?? 2000;
  const k = 1000 / scale;
  const ox = EDGE + (box.w - 2 * EDGE - across(k)) / 2 - gx0 * k, oy = TOP + (box.h - TOP - FOOT - (maxY - minY) * k) / 2 - minY * k;
  const S = (q: XY, z: number): [number, number] => { const v = Q(q, z); return [ox + v[0] * k, oy + v[1] * k]; };
  const pt = (q: XY, z: number) => S(q, z).map((v) => v.toFixed(2)).join(',');
  const poly = (rg: XY[], z: number) => `M${rg.map((q) => pt(q, z)).join('L')}Z`;
  const INKK = '#111111', BED = bedInks(), nameBeside = ox + floorsX1 * k + 7, nameX = Math.min(nameBeside, box.w - EDGE - (NAME_W - 3));
  const out: string[] = [], names: string[] = [];
  // (the library's units a floor is planned from: each drawn once, as a symbol in its own metres, and set where it stands)
  const libUnits = new Map((unitLibrary()?.units ?? []).map((u) => [u.id, u])), used = new Set<string>();
  const sym = (uid: string) => `unit-${id}-${uid.replace(/[^\w]/g, '_')}`;
  // (and what stands in a unit, drawn once for each way the unit is turned to the eye)
  const stood = new Map<string, { ref: string; uid: string; svg: string }>();
  // (a name beside a tier: its storeys, its plate, how it is planned, what a floor holds; a fine line to it from the tier's right-hand corner)
  const named = (from: [number, number], lines: NameLine[], over?: { rings: XY[][]; z: number }) => {
    // (a name that has not the room beside its tier stands over the tier's far edge, clear of the highest of the
    // tier it would cover, a line down to the corner)
    const moved = nameX < nameBeside - 0.05 && !!over;
    let y0 = Math.max(TOP + 2, Math.min(box.h - FOOT - lines.length * 3.5, from[1] - 1));
    if (moved && over) {
      const x = nameX - 3, ys: number[] = [];
      for (const rg of over.rings) rg.forEach((q, i) => {
        const a = S(q, over.z), b2 = S(rg[(i + 1) % rg.length], over.z);
        if (a[0] >= x) ys.push(a[1]);
        if ((a[0] - x) * (b2[0] - x) < 0) ys.push(a[1] + ((b2[1] - a[1]) * (x - a[0])) / (b2[0] - a[0]));
      });
      if (ys.length) y0 = Math.max(TOP + 2, Math.min(...ys) - 2.5 - (lines.length * 3.5 - 1.2));
    }
    const foot = y0 - 3.6 + lines.length * 3.5 + 2.4;
    names.push(`<rect x="${(nameX - 1.6).toFixed(2)}" y="${(y0 - 3.6).toFixed(2)}" width="${NAME_W - 3}" height="${(lines.length * 3.5 + 2.4).toFixed(2)}" fill="#ffffff"/>`
      + (moved ? `<path d="M${Math.max(nameX, from[0] - 1.5).toFixed(2)},${(from[1] - 1).toFixed(2)}L${Math.max(nameX, from[0] - 1.5).toFixed(2)},${foot.toFixed(2)}" fill="none" stroke="#8a8a8a" stroke-width="0.12"/>`
        : `<path d="M${(from[0] + 1.2).toFixed(2)},${from[1].toFixed(2)}L${(nameX - 2).toFixed(2)},${(y0 - 0.9).toFixed(2)}" fill="none" stroke="#8a8a8a" stroke-width="0.12"/>`));
    lines.forEach((ln, i) => names.push((ln.swatch ? `<rect x="${nameX}" y="${(y0 + i * 3.5 - 2.1).toFixed(2)}" width="3.4" height="2.2" fill="${ln.swatch}" stroke="${INKK}" stroke-width="0.16"/>` : '')
      + `<text x="${(nameX + (ln.swatch ? 4.8 : 0)).toFixed(2)}" y="${(y0 + i * 3.5).toFixed(2)}" font-size="${ln.bold ? 2.9 : 2.3}"${ln.bold ? ' font-weight="700"' : ''} fill="${INKK}">${esc(ln.text)}</text>`));
  };
  const rightmost = (rings: XY[][], z: number) => rings.flat().map((q) => S(q, z)).reduce((best, v) => (v[0] > best[0] ? v : best));
  // the ground
  // (north, as the ground is turned: an arrow at the foot of the drawing)
  const nv = Q({ x: 0, y: 1 }, 0), nl = Math.hypot(nv[0], nv[1]) || 1, nu = [nv[0] / nl, nv[1] / nl], nb = [box.w - EDGE - 14, box.h - FOOT - 4], nt = [nb[0] + nu[0] * 9, nb[1] + nu[1] * 9];
  const wing = (turnBy: number) => { const c = Math.cos(turnBy), sn2 = Math.sin(turnBy); return [nt[0] - (nu[0] * c - nu[1] * sn2) * 2.6, nt[1] - (nu[0] * sn2 + nu[1] * c) * 2.6]; };
  out.push(`<g data-exploded-ground="1">${near.map((rg) => `<path d="${poly(rg, 0)}" fill="${town.fill}" stroke="${town.line}" stroke-width="0.2" stroke-linejoin="round"/>`).join('')}`
    + `<path data-site="1" d="${poly(s.ring, 0)}" fill="none" stroke="${siteLineInk()}" stroke-width="${SITE_LINE.massing}" stroke-dasharray="${siteDash(SITE_LINE.massing).join(' ')}" stroke-linejoin="round"/></g>`
    + `<path data-exploded-north="1" d="M${nb.map((v) => v.toFixed(2)).join(',')}L${nt.map((v) => v.toFixed(2)).join(',')}M${wing(0.5).map((v) => v.toFixed(2)).join(',')}L${nt.map((v) => v.toFixed(2)).join(',')}L${wing(-0.5).map((v) => v.toFixed(2)).join(',')}" fill="none" stroke="${INKK}" stroke-width="0.25" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<text x="${(nt[0] + nu[0] * 2.6).toFixed(2)}" y="${(nt[1] + nu[1] * 2.6 + 0.8).toFixed(2)}" text-anchor="middle" font-size="2.3" font-weight="700" fill="${INKK}">N</text>`);
  out.push(`<text x="${EDGE + 6}" y="${(box.h - FOOT + 6).toFixed(2)}" font-size="2.3" fill="${INKK}"><tspan font-weight="700">The site</tspan>, on the ground, in its boundary, with the buildings next to it. The scheme stands on it, taken apart tier by tier.</text>`);
  levels.forEach((lv, li) => {
    const under = levels[li - 1];
    const plateD = lv.tr.plate.map((rg) => poly(rg, lv.zF)).join('');
    // (the corners a tier is lifted along: its leftmost, its rightmost and its nearest, from the floor under it to its foot)
    if (under) {
      const scr = lv.tr.plate.flat().map((q) => ({ q, v: Q(q, 0) }));
      const picks = [scr.reduce((m, e) => (e.v[0] < m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[0] > m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[1] > m.v[1] ? e : m))];
      for (const e of new Set(picks)) out.push(`<path data-exploded-lift="1" d="M${pt(e.q, under.zTop)}L${pt(e.q, lv.z0)}" fill="none" stroke="#8a8a8a" stroke-width="0.14" stroke-dasharray="0.9,0.7"/>`);
    }
    // its walls: the faces turned to the eye, the further drawn first, each ruled at its storeys
    const walls: { a: XY; b: XY; far: number; lit: boolean }[] = [];
    for (const rg of lv.tr.plate) {
      if (rg.length < 3) continue;
      let signed = 0;
      for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; signed += u.x * v.y - v.x * u.y; }
      rg.forEach((u, i) => {
        const v = rg[(i + 1) % rg.length], ex = v.x - u.x, ey = v.y - u.y;
        // (the edge's outward normal, by the way the ring runs)
        const nx = signed > 0 ? ey : -ey, ny = signed > 0 ? -ex : ex;
        if (nx * cam.x + ny * cam.y <= 1e-9) return;
        walls.push({ a: u, b: v, far: (depth(u) + depth(v)) / 2, lit: nx * r.x + ny * r.y < 0 });
      });
    }
    walls.sort((w0, w1) => w1.far - w0.far);
    const cuts = Array.from({ length: Math.max(0, lv.top - lv.tr.from) }, (_, i) => lv.z0 + (zs.bottom(lv.tr.from + i + 1) - zs.bottom(lv.tr.from))).filter((z) => z < lv.zF - 0.05);
    out.push(`<g data-exploded-tier="${lv.tr.from}">${walls.map((w) => `<path d="M${pt(w.a, lv.z0)}L${pt(w.b, lv.z0)}L${pt(w.b, lv.zF)}L${pt(w.a, lv.zF)}Z" fill="${w.lit ? '#ffffff' : '#ececec'}" stroke="${INKK}" stroke-width="0.2" stroke-linejoin="round"/>`
      + cuts.map((z) => `<path d="M${pt(w.a, z)}L${pt(w.b, z)}" fill="none" stroke="#9a9a9a" stroke-width="0.1"/>`).join('')).join('')}</g>`);
    if (!lv.bar) {
      out.push(`<path data-exploded-floor="${lv.tr.from}" d="${plateD}" fill="${lv.tr.use === 'residential' ? tint(siteShade(), 0.5) : useFill(lv.tr.use)}" fill-rule="evenodd" stroke="${BUILT_LINE.ink}" stroke-width="0.4" stroke-linejoin="round"/>`);
      named(rightmost(lv.tr.plate, lv.z1), nameOf(lv), { rings: lv.tr.plate, z: lv.zTop });
      return;
    }
    const bb = lv.bar, cs = Math.cos(bb.ang), sn = Math.sin(bb.ang), fp = lv.fp ?? floorParts(bb);
    const at = (x: number, yy: number): XY => ({ x: bb.o.x + x * cs - yy * sn, y: bb.o.y + x * sn + yy * cs });
    const quad = (f: FloorPart) => `M${pt(at(f.x, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y + f.h), lv.zF)}L${pt(at(f.x, f.y + f.h), lv.zF)}Z`;
    // (what stands on a floor that is looked into: each apartment's walls and furniture, the lifts and stairs, the
    // walls round an apartment the library has no type for; the further from the eye drawn first)
    const solids: { near: number; svg: string }[] = [];
    const seen = (o: [number, number], u: [number, number], v: [number, number]): { p0: [number, number]; view: UnitView } => {
      const P = (uu: number, vv: number) => S(at(o[0] + uu * u[0] + vv * v[0], o[1] + uu * u[1] + vv * v[1]), lv.zF);
      const p0 = P(0, 0), pu = P(1, 0), pv = P(0, 1);
      return { p0, view: { ux: pu[0] - p0[0], uy: pu[1] - p0[1], vx: pv[0] - p0[0], vy: pv[1] - p0[1], up: cosE * k } };
    };
    const standBox = (f: FloorPart, rings: [number, number][][], top: string) => {
      const { p0, view } = seen([f.x, f.y], [1, 0], [0, 1]);
      solids.push({ near: S(at(f.x + f.w / 2, f.y + f.h / 2), lv.zF)[1], svg: `<g transform="translate(${p0[0].toFixed(2)} ${p0[1].toFixed(2)})">${boxSolids(rings, view, top)}</g>` });
    };
    const drawn = fp.parts.map((f) => {
      const lu = f.kind === 'unit' && f.lib ? libUnits.get(f.lib.id) : undefined;
      if (lu && f.lib) {
        // (a unit of the library: its ground in the tint of its bedrooms, and its plan over it, carried from its own
        // metres to the page in one step: where it stands on the floor, the floor on the site, the site as it is seen)
        const pl = f.lib, bed = f.bed ?? 'two', reach = unitReach(lu);
        const P = (uu: number, vv: number) => S(at(pl.o[0] + uu * pl.u[0] + vv * pl.v[0], pl.o[1] + uu * pl.u[1] + vv * pl.v[1]), lv.zF);
        const p0 = P(0, 0), pu = P(1, 0), pv = P(0, 1);
        used.add(lu.id);
        {
          const { view } = seen(pl.o, pl.u, pl.v), key = `${lu.id}|${[view.ux, view.uy, view.vx, view.vy].map((c) => c.toFixed(3)).join(',')}`;
          if (!stood.has(key)) stood.set(key, { ref: `${sym(lu.id)}-s${stood.size}`, uid: lu.id, svg: unitSolids(lu, view) });
          solids.push({ near: P(lu.w / 2, reach / 2)[1], svg: `<use data-unit-stood="${esc(lu.id)}" href="#${stood.get(key)!.ref}" x="${p0[0].toFixed(2)}" y="${p0[1].toFixed(2)}"/>` });
        }
        return `<path data-exploded-unit="${bed}" data-unit-type="${esc(lu.id)}" d="M${[P(0, 0), P(lu.w, 0), P(lu.w, reach), P(0, reach)].map((v) => v.map((c) => c.toFixed(2)).join(',')).join('L')}Z" fill="${bedGround(bed)}"/>`
          + `<use href="#${sym(lu.id)}" transform="matrix(${[pu[0] - p0[0], pu[1] - p0[1], pv[0] - p0[0], pv[1] - p0[1], p0[0], p0[1]].map((c) => c.toFixed(4)).join(' ')})"/>`;
      }
      if (f.kind === 'unit') {
        const c = S(at(f.x + f.w / 2, f.y + f.h / 2), lv.zF);
        // (an apartment the library has no type for, on a floor that is looked into: its walls round it, nothing in it)
        if (fp.types) { const th = 0.2; standBox(f, [[[0, 0], [f.w, 0], [f.w, th], [0, th]], [[0, f.h - th], [f.w, f.h - th], [f.w, f.h], [0, f.h]], [[0, 0], [th, 0], [th, f.h], [0, f.h]], [[f.w - th, 0], [f.w, 0], [f.w, f.h], [f.w - th, f.h]]], INKK); }
        return `<path data-exploded-unit="${f.bed ?? 'two'}" d="${quad(f)}" fill="${fp.types ? bedGround(f.bed ?? 'two') : BED[f.bed ?? 'two']}" stroke="${INKK}" stroke-width="${fp.types ? 0.1 : 0.14}" stroke-linejoin="round"/>`
          + (Math.min(f.w, f.h) * k >= 5.2 ? `<text x="${c[0].toFixed(2)}" y="${(c[1] + 0.7).toFixed(2)}" text-anchor="middle" font-size="2" fill="${INKK}">${BED_TAG[f.bed ?? 'two']}</text>` : '');
      }
      if (f.kind === 'core' && fp.types) {
        // (the lifts and stairs stand to the cut as a box, crossed on its top)
        const zc = lv.zF + UNIT_CUT_M;
        standBox(f, [[[0, 0], [f.w, 0], [f.w, f.h], [0, f.h]]], '#ffffff');
        solids[solids.length - 1].svg += `<path d="M${pt(at(f.x, f.y), zc)}L${pt(at(f.x + f.w, f.y + f.h), zc)}M${pt(at(f.x + f.w, f.y), zc)}L${pt(at(f.x, f.y + f.h), zc)}" fill="none" stroke="${INKK}" stroke-width="0.1"/>`;
        return '';
      }
      if (f.kind === 'core') return `<path d="${quad(f)}" fill="#ffffff" stroke="${INKK}" stroke-width="0.14"/><path d="M${pt(at(f.x, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y + f.h), lv.zF)}M${pt(at(f.x + f.w, f.y), lv.zF)}L${pt(at(f.x, f.y + f.h), lv.zF)}" fill="none" stroke="${INKK}" stroke-width="0.1"/>`;
      return `<path d="${quad(f)}" fill="${f.kind === 'bay' && !fp.types ? '#f0f0f0' : '#ffffff'}" stroke="${INKK}" stroke-width="${fp.types ? 0.1 : 0.14}"/>`;
    }).join('');
    // (what stands is kept to the plate as the floor is, the plate carried up to the cut)
    const sweep = solids.length ? lv.tr.plate.map((rg) => poly(rg, lv.zF) + poly(rg, lv.zTop) + rg.map((q, i) => { const n2 = rg[(i + 1) % rg.length]; return `M${pt(q, lv.zF)}L${pt(n2, lv.zF)}L${pt(n2, lv.zTop)}L${pt(q, lv.zTop)}Z`; }).join('')).join('') : '';
    solids.sort((s0, s1) => s0.near - s1.near);
    out.push(`<defs><clipPath id="exploded-${id}-${li}"><path d="${plateD}" clip-rule="evenodd"/></clipPath>${sweep ? `<clipPath id="exploded-${id}-${li}-s"><path d="${sweep}"/></clipPath>` : ''}</defs><g data-exploded-floor="${lv.tr.from}"${fp.types ? ' data-floor-library="1"' : ''} clip-path="url(#exploded-${id}-${li})"><path d="${plateD}" fill="#f0f0f0"/>${drawn}</g>`
      + `<path d="${plateD}" fill="none" stroke="${BUILT_LINE.ink}" stroke-width="0.4" stroke-linejoin="round"/>`
      + (solids.length ? `<g data-exploded-stood="${lv.tr.from}" clip-path="url(#exploded-${id}-${li}-s)">${solids.map((sd) => sd.svg).join('')}</g>` : ''));
    named(rightmost(lv.tr.plate, lv.zF), nameOf(lv), { rings: lv.tr.plate, z: lv.zTop });
  });
  // (a unit's plan, in its own metres: its furniture, its fixtures and joinery, its doors and windows, its walls; a
  // line as fine on the page as the drawing's scale leaves it)
  const fine = (mm: number) => (mm / k).toFixed(4);
  const symbols = [...used].map((uid) => { const on = unitFloor(libUnits.get(uid)!); return `<g id="${sym(uid)}" data-unit-symbol="${esc(uid)}"><path d="${on.rest}" fill="none" stroke="#8a8a8a" stroke-width="${fine(0.045)}"/><path d="${on.lines}" fill="none" stroke="#3a3a3a" stroke-width="${fine(0.06)}"/></g>`; }).join('')
    + [...stood.values()].map((sd) => `<g id="${sd.ref}" data-unit-solid="${esc(sd.uid)}">${sd.svg}</g>`).join('');
  // (the names last, on white: the ground's lines run under them)
  return { svg: `<g data-exploded="1">${symbols ? `<defs>${symbols}</defs>` : ''}${out.join('')}${names.join('')}</g>`, scale };
}
/** The ground a library unit's plan is drawn on: the colour of its bedrooms, let down so its linework reads over it. */
const bedGround = (u: UnitKind): string => tint(bedInks()[u], 0.5);
/** The library's types a floor's apartments of a kind are, as a line writes them after the count: " · UT2.2A". */
const typesOf = (fp: FloorPlan, u: UnitKind, lead = ' · '): string => (fp.types?.[u]?.length ? `${lead}${fp.types[u]!.join(', ')}` : '');

/** A tier of a scheme that is one bar: the least rectangle round its plate (its length, its depth, the way its long axis runs and its corner, local metres), its storeys and the apartments the study gives it a floor. */
interface FloorBar { tier: number; L: number; D: number; ang: number; o: XY; from: number; to: number; units: number; axisNS: boolean; mix: Record<UnitKind, number>; sizes: Record<UnitKind, number>;
  /**
   * An L of two wings, where the plate is one (Z. 2026-11: "lay out the L as two wings"): `o` its outer corner, `L`
   * the length of the wing along its x and `D` of the wing along its y, `b` and `a` their depths.
   */
  ell?: { a: number; b: number } }
/**
 * A plate that is an L of two wings, read in the frame of its least rectangle: three of the rectangle's corners
 * built and one not, its two inner faces found at their middles (so a splayed end or a corner cut off the inside
 * does not move them), and its area what such an L's is. The frame is turned so the L's outer corner is its origin
 * and its wings run along x and y.
 */
function ellOf(rg: XY[], ang0: number): { ang: number; o: XY; U: number; V: number; a: number; b: number } | null {
  const area = ringArea(rg), IN = 3;
  for (let k = 0; k < 4; k++) {
    const ang = ang0 + (k * Math.PI) / 2, cs = Math.cos(ang), sn = Math.sin(ang);
    const q = rg.map((v) => ({ x: v.x * cs + v.y * sn, y: -v.x * sn + v.y * cs }));
    const u0 = Math.min(...q.map((v) => v.x)), v0 = Math.min(...q.map((v) => v.y));
    const pts = q.map((v) => ({ x: v.x - u0, y: v.y - v0 }));
    const U = Math.max(...pts.map((v) => v.x)), V = Math.max(...pts.map((v) => v.y));
    if (U < 14 || V < 14) continue;
    const built = (x: number, yy: number) => inRing({ x, y: yy }, pts);
    if (built(U - IN, V - IN) || !built(IN, IN) || !built(U - IN, IN) || !built(IN, V - IN)) continue;
    // (how far the plate reaches along a line across it: the furthest the line crosses its outline)
    const reach = (at: number, alongX: boolean): number => {
      let far = 0;
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i], p1 = pts[(i + 1) % pts.length];
        const c0 = alongX ? p0.y : p0.x, c1 = alongX ? p1.y : p1.x;
        if ((c0 - at) * (c1 - at) >= 0) continue;
        const f = (at - c0) / (c1 - c0);
        far = Math.max(far, alongX ? p0.x + f * (p1.x - p0.x) : p0.y + f * (p1.y - p0.y));
      }
      return far;
    };
    let a = reach(V - IN, true), b = reach(U - IN, false);
    if (!(a > 0 && b > 0 && a < U && b < V)) continue;
    a = reach((b + V) / 2, true); b = reach((a + U) / 2, false);
    if (a < 6 || b < 6 || U - a < 6 || V - b < 6) continue;
    const fit = area / (U * V - (U - a) * (V - b));
    if (fit < 0.88 || fit > 1.08) continue;
    return { ang, o: { x: u0 * cs - v0 * sn, y: u0 * sn + v0 * cs }, U, V, a, b };
  }
  return null;
}
/** The tiers of a scheme whose plate is one bar: those a typical floor can be sketched for. */
function floorBars(y: YieldResult): FloorBar[] {
  const perGfa = y.averageUnitSqm > 0 && y.gfa > 0 ? y.nsa / y.gfa / y.averageUnitSqm : 0;
  const bars: FloorBar[] = [];
  y.tiers.forEach((t, ti) => {
    const top = Math.min(t.to, y.storeys);
    if (top < t.from || t.use !== 'residential' || !t.plate.length || !perGfa) return;
    // (one outline, and nothing inside it but a sliver: a light well the depth of a plate carves at an L's corner is
    // where its lifts stand. A courtyard, or a second building, is no sliver: the plan is the design's.)
    const rings = [...t.plate].sort((p0, p1) => ringArea(p1) - ringArea(p0)), rg = rings[0];
    if (rings.slice(1).reduce((sum, r) => sum + ringArea(r), 0) > 0.06 * ringArea(rg)) return;
    // the least rectangle round the plate, by the directions of its own edges
    let best: { L: number; D: number; ang: number } | null = null;
    for (let i = 0; i < rg.length; i++) {
      const q0 = rg[i], q1 = rg[(i + 1) % rg.length], a = Math.atan2(q1.y - q0.y, q1.x - q0.x), cs = Math.cos(a), sn = Math.sin(a);
      const us = rg.map((v) => v.x * cs + v.y * sn), vs = rg.map((v) => -v.x * sn + v.y * cs);
      const w = Math.max(...us) - Math.min(...us), h = Math.max(...vs) - Math.min(...vs);
      if (!best || w * h < best.L * best.D) best = w >= h ? { L: w, D: h, ang: a } : { L: h, D: w, ang: a + Math.PI / 2 };
    }
    if (!best || best.D < 6) return;
    const fl = y.floors.filter((f) => f.tier === ti);
    const gfa = fl.length ? fl.reduce((sum, f) => sum + f.gfa, 0) / fl.length : 0;
    if (!gfa) return;
    // (no bar: an L of two wings, or a plate no typical floor is sketched for)
    if (ringArea(rg) < 0.9 * best.L * best.D) {
      const ell = ellOf(rg, best.ang);
      if (ell) bars.push({ tier: ti, L: ell.U, D: ell.V, ang: ell.ang, o: ell.o, from: t.from, to: top, units: Math.max(4, Math.round(gfa * perGfa)), mix: y.assumptions.mix, sizes: y.assumptions.sizes, axisNS: false, ell: { a: ell.a, b: ell.b } });
      return;
    }
    // its corner, along and across its long axis
    const cs = Math.cos(best.ang), sn = Math.sin(best.ang);
    const u0 = Math.min(...rg.map((v) => v.x * cs + v.y * sn)), v0 = Math.min(...rg.map((v) => -v.x * sn + v.y * cs));
    bars.push({ tier: ti, L: best.L, D: best.D, ang: best.ang, o: { x: u0 * cs - v0 * sn, y: u0 * sn + v0 * cs }, from: t.from, to: top,
      units: Math.max(2, Math.round(gfa * perGfa)), mix: y.assumptions.mix, sizes: y.assumptions.sizes,
      // (its long axis within 45 degrees of north-south: its apartments face east and west)
      axisNS: Math.abs(sn) > Math.SQRT1_2 });
  });
  return bars;
}
/** A piece of a typical floor, in the bar's own metres (x along its length, y across its depth): an apartment (and its kind), the gallery or the corridor, the bay the lifts and stairs stand in, a lift or a stair. */
interface FloorPart { kind: 'unit' | 'gallery' | 'corridor' | 'bay' | 'core'; x: number; y: number; w: number; h: number; i: number; bed?: UnitKind;
  /** The unit of the office's library the apartment is, where the floor is planned from it. */
  lib?: PlacedUnit }
/** A library unit set on a floor: its type, the corner of its module on the corridor, and a metre of its x (along the corridor) and of its y (toward the facade), in the bar's metres. */
interface PlacedUnit { id: string; o: [number, number]; u: [number, number]; v: [number, number] }
/** What a typical floor is planned for: its bar (or its L), the apartments the study gives it, its mix and their sizes. */
type FloorAsk = { L: number; D: number; units: number; mix: Record<UnitKind, number>; sizes: Record<UnitKind, number>; ell?: { a: number; b: number } };
/** A typical floor planned: its parts, its apartments by kind, and the library's types they are where it is planned from the library. */
type FloorPlan = { parts: FloorPart[]; n: number; single: boolean; beds: Record<UnitKind, number>; types?: Partial<Record<UnitKind, string[]>> };
/** A floor's apartments by kind: the study's mix shared over the floor's count by largest remainder, as the study shares its own; a tie to the commoner kind. */
function floorMix(n: number, mix: Record<UnitKind, number>): Record<UnitKind, number> {
  const beds: Record<UnitKind, number> = { studio: 0, one: 0, two: 0, three: 0, four: 0 };
  const sum = UNIT_KINDS.reduce((s, k) => s + Math.max(0, mix[k] ?? 0), 0);
  if (!sum) return { ...beds, two: n };
  const raw = UNIT_KINDS.map((k) => (n * Math.max(0, mix[k] ?? 0)) / sum), rem = raw.map((v) => Math.round(((v + 1e-9) % 1) * 1e6));
  UNIT_KINDS.forEach((k, i) => { beds[k] = Math.floor(raw[i] + 1e-9); });
  let left = n - UNIT_KINDS.reduce((s, k) => s + beds[k], 0);
  for (const i of raw.map((_, j) => j).sort((p, q) => rem[q] - rem[p] || raw[q] - raw[p])) { if (left <= 0) break; beds[UNIT_KINDS[i]]++; left--; }
  return beds;
}
/**
 * A typical floor of a bar, as the office's feasible footprints plan one. 13.5 m deep or less: a row of apartments off
 * a gallery along one side, the lifts and stairs on the gallery at its middle. Deeper: two rows either side of a
 * corridor that stops short of the ends, where an apartment turns the corner; the lifts and stairs off the corridor
 * at its middle, the row on that side parted round them.
 *
 * Its apartments are the study's mix (Z. 2026-11: "use different colour for 1bed, 2bed, 3bed"): the floor's count
 * shared by kind, each as wide as its area asks of its row, the largest at the ends where they turn the corner and
 * the smallest by the lifts. A double-loaded floor shares them between its rows so each row is as full as the others.
 */
function floorParts(bb: FloorAsk, lib: UnitLibrary | null = unitLibrary()): FloorPlan {
  // (from the office's unit library where there is one and the floor can be planned from it: libraryBar, libraryEll)
  const fromLibrary = lib ? (bb.ell ? libraryEll({ ...bb, ell: bb.ell }, lib) : libraryBar(bb, lib)) : null;
  if (fromLibrary) return fromLibrary;
  if (bb.ell) return ellParts({ ...bb, ell: bb.ell });
  const { L, D } = bb, parts: FloorPart[] = [];
  const single = D <= 13.5;
  const n = single ? bb.units : Math.max(4, bb.units), beds = floorMix(n, bb.mix);
  const sz = (k: UnitKind) => Math.max(1, bb.sizes[k] ?? 1);
  // (the floor's apartments, the largest first)
  const kinds = [...UNIT_KINDS].reverse().flatMap((k) => Array<UnitKind>(beds[k]).fill(k));
  // (a row with both its ends free: the largest at either end, smaller toward its middle)
  const ends = (ks: UnitKind[]): UnitKind[] => { const l: UnitKind[] = [], r: UnitKind[] = []; ks.forEach((k, i) => { if (i % 2) r.unshift(k); else l.push(k); }); return [...l, ...r]; };
  let count = 0;
  const row = (ks: UnitKind[], x0: number, len: number, y0: number, h: number): number[] => {
    const sum = ks.reduce((s, k) => s + sz(k), 0), ws: number[] = [];
    let x = x0;
    for (const k of ks) { const w = (len * sz(k)) / sum; parts.push({ kind: 'unit', x, y: y0, w, h, i: count++, bed: k }); ws.push(w); x += w; }
    return ws;
  };
  if (single) {
    const gal = 1.6;
    row(ends(kinds), 0, L, gal, D - gal);
    parts.push({ kind: 'gallery', x: 0, y: 0, w: L, h: gal, i: 0 }, { kind: 'core', x: L / 2 - 1.5, y: gal, w: 3, h: 3, i: 0 });
    return { parts, n, single, beds };
  }
  const cor = 1.6, core = 5.6;
  // (the row across the corridor from the lifts, and the row beside them: each apartment to the row it leaves the
  // least full, so a two-bedroom is as wide on one side of the corridor as on the other, near enough)
  const rows = [L, L - core].map((len) => ({ len, ks: [] as UnitKind[], sum: 0 }));
  for (const k of kinds) {
    const r = rows.reduce((best, x) => ((x.sum + sz(k)) / x.len < (best.sum + sz(k)) / best.len - 1e-9 ? x : best));
    r.ks.push(k); r.sum += sz(k);
  }
  if (!rows[1].ks.length && rows[0].ks.length > 1) { const k = rows[0].ks.pop()!; rows[0].sum -= sz(k); rows[1].ks.push(k); rows[1].sum += sz(k); }
  // (the row beside the lifts parted round them as evenly as its apartments allow: the lifts stand where its two
  // parts meet, at the middle or an apartment off it, and its smallest are the ones beside them)
  const part = [0, 1].map(() => ({ ks: [] as UnitKind[], sum: 0 }));
  for (const k of rows[1].ks) { const s = part[0].sum <= part[1].sum ? part[0] : part[1]; s.ks.push(k); s.sum += sz(k); }
  const left = rows[1].sum ? ((L - core) * part[0].sum) / rows[1].sum : (L - core) / 2;
  const wt = row(ends(rows[0].ks), 0, L, 0, D / 2);
  const wl = row(part[0].ks, 0, left, D / 2, D / 2), wr = row([...part[1].ks].reverse(), left + core, L - core - left, D / 2, D / 2);
  const e = Math.min(wt[0] ?? L, wt[wt.length - 1] ?? L, wl[0] ?? L, wr[wr.length - 1] ?? L, L / 2) * 0.55;
  parts.push({ kind: 'bay', x: left, y: D / 2, w: core, h: D / 2, i: 0 }, { kind: 'corridor', x: e, y: D / 2 - cor / 2, w: (wr.length ? L - e : left + core) - e, h: cor, i: 0 },
    { kind: 'core', x: left + core / 2 - 2.6, y: D / 2 + cor / 2, w: 2.6, h: 2.6, i: 0 }, { kind: 'core', x: left + core / 2, y: D / 2 + cor / 2, w: 2.6, h: 2.6, i: 1 });
  return { parts, n, single, beds };
}
/**
 * A typical floor of an L of two wings (Z. 2026-11: "lay out the L as two wings"). The lifts and stairs stand at its
 * corner, on the inside, where the two wings' corridors meet. A row of apartments runs along each outer face, round
 * the corner, where the largest turns it; a wing deeper than 13.5 m has a second row across its corridor, facing the
 * court the L makes, and a shallower wing a gallery there. The floor's apartments are the study's mix, shared between
 * the rows by their area so each is as full as the others, the smallest of a row by the lifts.
 */
function ellParts(bb: FloorAsk & { ell: { a: number; b: number } }): FloorPlan {
  const U = bb.L, V = bb.D, { a, b } = bb.ell, parts: FloorPart[] = [];
  const gal = 1.6, cor = 1.6, two1 = b > 13.5, two2 = a > 13.5;
  // (the strip of each wing on the inside of its corridor or its gallery, and the row on its outer face)
  const i1 = two1 ? b / 2 : gal, i2 = two2 ? a / 2 : gal, o1 = b - i1, o2 = a - i2;
  // the rows: along x or y from a start, a length and a depth; its largest at both ends or at its far end
  const rows = [
    { x: 0, y: 0, len: U, depth: o1, alongX: true, both: true },
    { x: 0, y: o1, len: V - o1, depth: o2, alongX: false, both: false },
    ...(two1 ? [{ x: a, y: o1, len: U - a, depth: i1, alongX: true, both: false }] : []),
    ...(two2 ? [{ x: o2, y: b, len: V - b, depth: i2, alongX: false, both: false }] : []),
  ].map((r) => ({ ...r, ks: [] as UnitKind[], sum: 0, area: r.len * r.depth }));
  const n = Math.max(rows.length, bb.units), beds = floorMix(n, bb.mix);
  const sz = (k: UnitKind) => Math.max(1, bb.sizes[k] ?? 1);
  const kinds = [...UNIT_KINDS].reverse().flatMap((k) => Array<UnitKind>(beds[k]).fill(k));
  for (const k of kinds) {
    const r = rows.reduce((best, x) => ((x.sum + sz(k)) / x.area < (best.sum + sz(k)) / best.area - 1e-9 ? x : best));
    r.ks.push(k); r.sum += sz(k);
  }
  for (const r of rows) {
    if (r.ks.length) continue;
    const from = rows.reduce((best, x) => (x.ks.length > best.ks.length ? x : best));
    if (from.ks.length > 1) { const k = from.ks.pop()!; from.sum -= sz(k); r.ks.push(k); r.sum += sz(k); }
  }
  let count = 0;
  const last: number[] = [];
  for (const r of rows) {
    // (largest first as they were shared out: at both ends of the row round the corner, at the far end of the others)
    const ordered = r.both ? ((ks: UnitKind[]) => { const l: UnitKind[] = [], rr: UnitKind[] = []; ks.forEach((k, i) => { if (i % 2) rr.unshift(k); else l.push(k); }); return [...l, ...rr]; })(r.ks) : [...r.ks].reverse();
    let at = 0, w = 0;
    for (const k of ordered) {
      w = (r.len * sz(k)) / r.sum;
      parts.push(r.alongX ? { kind: 'unit', x: r.x + at, y: r.y, w, h: r.depth, i: count++, bed: k } : { kind: 'unit', x: r.x, y: r.y + at, w: r.depth, h: w, i: count++, bed: k });
      at += w;
    }
    last.push(w || r.len);
  }
  // (a corridor stops short of its wing's end, where an apartment turns the corner, as a bar's does)
  const e1 = Math.min(last[0], two1 ? last[2] : last[0]) * 0.55, e2 = Math.min(last[1], two2 ? last[two1 ? 3 : 2] : last[1]) * 0.55;
  parts.push({ kind: 'bay', x: o2, y: o1, w: a - o2, h: b - o1, i: 0 });
  parts.push(two1 ? { kind: 'corridor', x: o2, y: o1 - cor / 2, w: U - e1 - o2, h: cor, i: 0 } : { kind: 'gallery', x: a, y: o1, w: U - a, h: gal, i: 0 });
  parts.push(two2 ? { kind: 'corridor', x: o2 - cor / 2, y: o1, w: cor, h: V - e2 - o1, i: 1 } : { kind: 'gallery', x: o2, y: b, w: gal, h: V - b, i: 1 });
  if (i1 >= 5 && i2 >= 6.5) parts.push({ kind: 'core', x: o2 + cor / 2 + 0.4, y: o1 + cor / 2 + 0.4, w: 2.6, h: 2.6, i: 0 }, { kind: 'core', x: o2 + cor / 2 + 3, y: o1 + cor / 2 + 0.4, w: 2.6, h: 2.6, i: 1 });
  else parts.push({ kind: 'core', x: a - 3, y: b - 3, w: 3, h: 3, i: 0 });
  return { parts, n, single: !two1 && !two2, beds };
}
/** The floor a slot takes for each square metre inside an apartment (its walls, its balcony): the width of a kind the library has no type for. */
const SLOT_PER_SQM = 1.27;
/** A row of a floor planned from the library: where it starts on its corridor, the way it runs and the way it faces, and how deep it may be. */
interface LibRow { start: XY; along: XY; out: XY; depth: number }
/** A row's apartments with the largest at both its ends, smaller toward its middle (given largest first). */
const largestAtEnds = (ks: UnitKind[]): UnitKind[] => { const l: UnitKind[] = [], r: UnitKind[] = []; ks.forEach((k, i) => { if (i % 2) r.unshift(k); else l.push(k); }); return [...l, ...r]; };
/** How far a row's types are drawn out or pressed to take the room it has: to its end where they nearly reach it, their own size where the room is more, and not at all (null) where it is less than they can be pressed into. */
const rowFit = (need: number, room: number): number | null => (need * UNIT_FIT.press > room + 1e-6 ? null : room <= need * UNIT_FIT.draw ? room / Math.max(need, 1e-6) : 1);
/**
 * What plans a floor from the library: the type each kind takes in a row of a given depth (unitFor), its width
 * there (a kind the library has no type for keeps a slot, as wide as its area asks), and the setting of a row's
 * apartments along it, one after the next from its start, every other one mirrored so two neighbours share the wall
 * their kitchens and bathrooms stand on.
 */
function libraryKit(lib: UnitLibrary, sizes: Record<UnitKind, number>) {
  const picks = new Map<string, ReturnType<typeof unitFor>>();
  const pick = (k: UnitKind, depth: number) => { const key = `${k}:${depth.toFixed(2)}`; if (!picks.has(key)) picks.set(key, unitFor(lib, k, depth)); return picks.get(key) ?? null; };
  const width = (k: UnitKind, depth: number): number => pick(k, depth)?.unit.w ?? (Math.max(1, sizes[k] ?? 1) * SLOT_PER_SQM) / depth;
  const deep = (k: UnitKind, depth: number): number => { const pk = pick(k, depth); return pk ? unitReach(pk.unit) * pk.sy : depth; };
  const types: Partial<Record<UnitKind, string[]>> = {};
  let count = 0;
  const lay = (parts: FloorPart[], row: LibRow, ks: UnitKind[], sx: number): number => {
    let at = 0;
    ks.forEach((k, i) => {
      const pk = pick(k, row.depth), w = width(k, row.depth) * sx, d = deep(k, row.depth);
      const c = { x: row.start.x + row.along.x * at, y: row.start.y + row.along.y * at };
      const far = { x: c.x + row.along.x * w + row.out.x * d, y: c.y + row.along.y * w + row.out.y * d };
      const mirror = i % 2 === 1, sgn = mirror ? -1 : 1;
      if (pk) { const list = (types[k] ??= []); if (!list.includes(pk.unit.id)) list.push(pk.unit.id); }
      parts.push({ kind: 'unit', x: Math.min(c.x, far.x), y: Math.min(c.y, far.y), w: Math.abs(far.x - c.x), h: Math.abs(far.y - c.y), i: count++, bed: k,
        ...(pk ? { lib: { id: pk.unit.id, o: (mirror ? [c.x + row.along.x * w, c.y + row.along.y * w] : [c.x, c.y]) as [number, number],
          u: [row.along.x * sx * sgn, row.along.y * sx * sgn] as [number, number], v: [row.out.x * pk.sy, row.out.y * pk.sy] as [number, number] } } : {}) });
      at += w;
    });
    return at;
  };
  return { width, deep, lay, types };
}
/**
 * A typical floor of a bar planned from the office's unit library (Z. 2026-12, of the floors drawn as coloured
 * slots: "are you able to create units inside using this library?"). The floor is planned as floorParts plans one:
 * a row off a gallery where the bar is 13.5 m deep or less, two rows either side of a corridor where it is deeper,
 * the lifts and stairs at its middle, the study's count of apartments in the study's mix, the largest at the ends.
 * But an apartment is a type of the library at the type's own size, the one whose depth suits the row best, set
 * against the corridor; a type is pressed or drawn out to fit by no more than UNIT_FIT. So a floor is as long as its
 * apartments are: where the plate is longer (its floor space, not its envelope, is what limits it) the floor stands
 * at the plate's middle and the rest of the plate is left open; and a row shallower than the plate leaves a margin
 * along its facade. Null where the library cannot plan it: more apartments than the plate can take at their size,
 * or no type of any kind that fits the depth.
 */
function libraryBar(bb: FloorAsk, lib: UnitLibrary): FloorPlan | null {
  const { L, D } = bb, parts: FloorPart[] = [], kit = libraryKit(lib, bb.sizes);
  const single = D <= 13.5, n = single ? bb.units : Math.max(4, bb.units), beds = floorMix(n, bb.mix);
  const kinds = [...UNIT_KINDS].reverse().flatMap((k) => Array<UnitKind>(beds[k]).fill(k));
  if (!kinds.length) return null;
  const X = { x: 1, y: 0 };
  if (single) {
    const gal = 1.6, bay = 3.2, depth = D - gal, w = (k: UnitKind) => kit.width(k, depth);
    // (the row parted round the stair and the lift at its middle, as evenly as its apartments allow)
    const half = [0, 1].map(() => ({ ks: [] as UnitKind[], sum: 0 }));
    for (const k of kinds) { const h = half[0].sum <= half[1].sum ? half[0] : half[1]; h.ks.push(k); h.sum += w(k); }
    const need = half[0].sum + half[1].sum, sx = rowFit(need, L - bay);
    if (sx === null) return null;
    const built = need * sx + bay, off = (L - built) / 2, left = half[0].sum * sx;
    const row = (x: number): LibRow => ({ start: { x, y: gal }, along: X, out: { x: 0, y: 1 }, depth });
    kit.lay(parts, row(off), half[0].ks, sx);
    kit.lay(parts, row(off + left + bay), [...half[1].ks].reverse(), sx);
    parts.push({ kind: 'gallery', x: off, y: 0, w: built, h: gal, i: 0 }, { kind: 'bay', x: off + left, y: gal, w: bay, h: Math.max(...kinds.map((k) => kit.deep(k, depth))), i: 0 },
      { kind: 'core', x: off + left + 0.1, y: gal, w: 3, h: 3, i: 0 });
    return Object.keys(kit.types).length ? { parts, n, single, beds, types: kit.types } : null;
  }
  const cor = 1.6, core = 5.6, depth = (D - cor) / 2, w = (k: UnitKind) => kit.width(k, depth);
  // the floor's length: what its apartments need at their own size, the lifts with them, shared over two rows; the
  // plate's where they nearly reach its ends
  const natural = (kinds.reduce((sum, k) => sum + w(k), 0) + core) / 2;
  if (natural * UNIT_FIT.press > L + 1e-6) return null;
  const C = L <= natural * UNIT_FIT.draw ? L : natural;
  // (the row across the corridor from the lifts, and the row beside them: each apartment to the row it leaves the least full)
  const rows = [C, C - core].map((room) => ({ room, ks: [] as UnitKind[], sum: 0 }));
  for (const k of kinds) { const r = rows.reduce((best, x) => ((x.sum + w(k)) / x.room < (best.sum + w(k)) / best.room - 1e-9 ? x : best)); r.ks.push(k); r.sum += w(k); }
  if (!rows[1].ks.length && rows[0].ks.length > 1) { const k = rows[0].ks.pop()!; rows[0].sum -= w(k); rows[1].ks.push(k); rows[1].sum += w(k); }
  // (each row drawn out or pressed to the floor's length as far as a type flexes; a row that falls short of it stands at the plate's middle)
  const sxs = rows.map((r) => (r.sum > 0 ? Math.max(UNIT_FIT.press, Math.min(UNIT_FIT.draw, r.room / r.sum)) : 1));
  const lens = [rows[0].sum * sxs[0], rows[1].sum * sxs[1] + core];
  if (Math.max(...lens) > L + 1e-6) return null;
  const yA = D / 2 - cor / 2, yB = D / 2 + cor / 2, offA = (L - lens[0]) / 2, offB = (L - lens[1]) / 2;
  kit.lay(parts, { start: { x: offA, y: yA }, along: X, out: { x: 0, y: -1 }, depth }, largestAtEnds(rows[0].ks), sxs[0]);
  // (the row beside the lifts parted round them: the lifts where its two parts meet, its smallest beside them)
  const part = [0, 1].map(() => ({ ks: [] as UnitKind[], sum: 0 }));
  for (const k of rows[1].ks) { const s = part[0].sum <= part[1].sum ? part[0] : part[1]; s.ks.push(k); s.sum += w(k); }
  const left = part[0].sum * sxs[1], rowB = (x: number): LibRow => ({ start: { x, y: yB }, along: X, out: { x: 0, y: 1 }, depth });
  kit.lay(parts, rowB(offB), part[0].ks, sxs[1]);
  kit.lay(parts, rowB(offB + left + core), [...part[1].ks].reverse(), sxs[1]);
  const x0 = Math.min(offA, offB), x1 = Math.max(offA + lens[0], offB + lens[1]);
  parts.push({ kind: 'bay', x: offB + left, y: yB, w: core, h: Math.max(...kinds.map((k) => kit.deep(k, depth))), i: 0 }, { kind: 'corridor', x: x0, y: yA, w: x1 - x0, h: cor, i: 0 },
    { kind: 'core', x: offB + left + core / 2 - 2.6, y: yB, w: 2.6, h: 2.6, i: 0 }, { kind: 'core', x: offB + left + core / 2, y: yB, w: 2.6, h: 2.6, i: 1 });
  return Object.keys(kit.types).length ? { parts, n, single, beds, types: kit.types } : null;
}
/**
 * A typical floor of an L of two wings planned from the office's unit library, as ellParts plans one: the lifts and
 * stairs at its corner on the inside, where the two wings' corridors meet; a row along each outer face, round the
 * corner, and a row across each corridor, facing the court. The rows start at the corner and run out along their
 * wings as far as their apartments reach at the types' own size; a wing's two rows end together where a type
 * flexes that far. Each wing off a corridor only (deeper than 13.5 m): an L with a wing off a gallery is not planned
 * from the library yet, and is drawn as a diagram.
 */
function libraryEll(bb: FloorAsk & { ell: { a: number; b: number } }, lib: UnitLibrary): FloorPlan | null {
  const U = bb.L, V = bb.D, { a, b } = bb.ell, cor = 1.6;
  if (a <= 13.5 || b <= 13.5) return null;
  const parts: FloorPart[] = [], kit = libraryKit(lib, bb.sizes);
  const n = Math.max(4, bb.units), beds = floorMix(n, bb.mix);
  const kinds = [...UNIT_KINDS].reverse().flatMap((k) => Array<UnitKind>(beds[k]).fill(k));
  // the depth of a row of the wing along x and of the wing along y, their corridors' near and far walls, and how
  // deep the deepest type of each stands
  const h1 = (b - cor) / 2, h2 = (a - cor) / 2, yA = b / 2 - cor / 2, yB = b / 2 + cor / 2, xA = a / 2 - cor / 2, xB = a / 2 + cor / 2;
  const d1 = Math.max(...kinds.map((k) => kit.deep(k, h1))), d2 = Math.max(...kinds.map((k) => kit.deep(k, h2)));
  const X = { x: 1, y: 0 }, Y = { x: 0, y: 1 };
  const rows = [
    { row: { start: { x: xA - d2, y: yA }, along: X, out: { x: 0, y: -1 }, depth: h1 }, room: U - (xA - d2), wing: 0, both: true },
    { row: { start: { x: xA, y: yA }, along: Y, out: { x: -1, y: 0 }, depth: h2 }, room: V - yA, wing: 1, both: false },
    { row: { start: { x: xB + d2, y: yB }, along: X, out: Y, depth: h1 }, room: U - (xB + d2), wing: 0, both: false },
    { row: { start: { x: xB, y: yB + d1 }, along: Y, out: X, depth: h2 }, room: V - (yB + d1), wing: 1, both: false },
  ].map((r) => ({ ...r, ks: [] as UnitKind[], sum: 0, sx: 1 }));
  if (rows.some((r) => r.room < 3)) return null;
  const w = (k: UnitKind, r: { row: LibRow }) => kit.width(k, r.row.depth);
  for (const k of kinds) { const r = rows.reduce((best, x) => ((x.sum + w(k, x)) / x.room < (best.sum + w(k, best)) / best.room - 1e-9 ? x : best)); r.ks.push(k); r.sum += w(k, r); }
  const start = (r: (typeof rows)[number]) => (r.row.along.x ? r.row.start.x : r.row.start.y);
  for (const r of rows) {
    if (!r.ks.length) continue;
    const sx = rowFit(r.sum, r.room);
    if (sx === null) return null;
    r.sx = sx;
  }
  // (a wing's two rows end together where the shorter can be drawn out to the longer)
  const ends = [0, 1].map((wing) => {
    const rs = rows.filter((r) => r.wing === wing && r.ks.length), end = Math.max(...rs.map((r) => start(r) + r.sum * r.sx));
    for (const r of rs) { const sx = (end - start(r)) / r.sum; if (sx <= UNIT_FIT.draw + 1e-9) r.sx = sx; }
    return end;
  });
  // (largest first as they were shared out: at both ends of the row round the corner, at the far end of the others)
  for (const r of rows) kit.lay(parts, r.row, r.both ? largestAtEnds(r.ks) : [...r.ks].reverse(), r.sx);
  parts.push({ kind: 'bay', x: xB, y: yB, w: d2, h: d1, i: 0 },
    { kind: 'corridor', x: xA, y: yA, w: ends[0] - xA, h: cor, i: 0 }, { kind: 'corridor', x: xA, y: yA, w: cor, h: ends[1] - yA, i: 1 });
  if (d2 >= 6 && d1 >= 3.2) parts.push({ kind: 'core', x: xB + 0.3, y: yB + 0.3, w: 2.6, h: 2.6, i: 0 }, { kind: 'core', x: xB + 3.1, y: yB + 0.3, w: 2.6, h: 2.6, i: 1 });
  else parts.push({ kind: 'core', x: xB + 0.3, y: yB + 0.3, w: Math.min(3, d2 - 0.6), h: Math.min(3, d1 - 0.6), i: 0 });
  return Object.keys(kit.types).length ? { parts, n, single: false, beds, types: kit.types } : null;
}
/**
 * The colour of each kind of apartment on a typical floor: the style's own swatches, cool to warm as the apartment
 * grows (Z. 2026-11: "please, use canary colour, and use different colour for 1bed, 2bed, 3bed"). Canary's: its lilac
 * blue a one-bedroom, its yellow a two-bedroom, its red a three-bedroom. Heron's, greys.
 */
const bedInks = (): Record<UnitKind, string> => (deckLook().id === 'heron'
  ? { studio: '#f4f4f4', one: '#e2e2e2', two: '#bdbdbd', three: '#8a8a8a', four: '#5c5c5c' }
  : { studio: INK.green.solid, one: INK.blue.solid, two: INK.orange.solid, three: INK.red.solid, four: INK.red.deep });
/** The width of the column the sketches of typical floors stand in, mm. */
const SKETCH_COLUMN_MM = 122;
/** A kind of apartment as a sketch writes it inside one. */
const BED_TAG: Record<UnitKind, string> = { studio: 'S', one: '1B', two: '2B', three: '3B', four: '4B' };
/** The kinds of apartment a scheme's typical floors hold, every tier's, smallest first. */
function planFloorBeds(y: YieldResult): UnitKind[] {
  const all = floorBars(y).map((bb) => floorParts(bb).beds);
  return UNIT_KINDS.filter((k) => all.some((beds) => beds[k] > 0));
}

/** The faces of an option grouped by the way they look (the outside's and a courtyard's apart): their area, and their hours, averaged by area, today and built out. */
function facadeRows(ps: PathSun, hours: number): { courtyard: boolean; dir: string; bearing: number; areaSqm: number; average: number; share: number; averageFuture?: number; shareFuture?: number }[] {
  const z = storeyLevels(ps.y);
  const groups = new Map<string, { courtyard: boolean; dir: string; bearing: number; a: number; h: number; ok: number; hf: number; okf: number; future: boolean }>();
  for (const f of ps.facades) {
    if (f.blank) continue;
    // the outside by the way it looks; the courtyards' walls together
    const dir = f.courtyard ? 'courtyard' : compass(f.bearing), key = f.courtyard ? 'c' : `o${dir}`;
    const g = groups.get(key) ?? groups.set(key, { courtyard: f.courtyard, dir, bearing: Math.round(f.bearing / 22.5) * 22.5 % 360, a: 0, h: 0, ok: 0, hf: 0, okf: 0, future: false }).get(key)!;
    for (const c of f.cells) {
      const area = (c.t1 - c.t0) * f.lengthM * (z.top(c.storey) - z.bottom(c.storey));
      g.a += area; g.h += area * c.hours; if (c.hours >= hours - 1e-9) g.ok += area;
      if (c.hoursFuture !== undefined) { g.future = true; g.hf += area * c.hoursFuture; if (c.hoursFuture >= hours - 1e-9) g.okf += area; }
    }
  }
  // the outside's faces of a twentieth of the whole or more: a corner's sliver says nothing a face does not
  const total = [...groups.values()].reduce((t, g) => t + g.a, 0);
  return [...groups.values()].filter((g) => g.a > 0 && (g.courtyard || g.a >= 0.05 * total))
    .sort((p, q) => Number(p.courtyard) - Number(q.courtyard) || p.bearing - q.bearing)
    .map((g) => ({ courtyard: g.courtyard, dir: g.dir, bearing: g.bearing, areaSqm: g.a, average: g.h / g.a, share: g.ok / g.a, ...(g.future ? { averageFuture: g.hf / g.a, shareFuture: g.okf / g.a } : {}) }));
}

/**
 * An option's compliance, on the two pages straight after its own spread (Z. 2026-11: "place the compliance sheet
 * right after the scenario page", "split solar and shadow with setbacks to two different pages". It was one sheet an
 * option, every option's after the last path: the two massings 105 mm wide each over a plan 147 mm high.)
 *
 *  - Shadow and separation, the first of the two ("shadow will be page two"): overshadowing (3B-2) and building
 *    separation (3F-1) with a mark each; the shadow it adds, by the land it falls on; each building near and its
 *    separation, today and built out. On the right, the whole page, the option's plan: its shadow at 9 am, noon and
 *    3 pm, the land it shades and each separation a dimension. (The option's own spread, the page before, draws its
 *    massing alone for it: schemeFigures.)
 *  - Solar access: ADG 4A's criteria with a mark each, and the yield; the sun on each facade, by the way it looks;
 *    the apartments storey by storey. On the right the massing from the street corner and, under it, from the
 *    opposite one, so every face is seen, each cell of its facades coloured by its hours of sun.
 *
 * On the first option tested each criterion says in full what it asks.
 */
function complianceSheets(b: YieldBundle, s0: YieldStudy, entry: { p: Path; ps: PathSun }, n: number, last: number, first: boolean): Slide[] {
  // (a scheme with no apartments has its shadow page alone, the yield's criterion on it: `homes` says which)
  const { p, ps } = entry, id = p.sc.id, homes = hasHomes(ps), sh = ps.shadow!;
  const s = studyFor(b, s0, id);
  const ap: ApartmentSun = ps.apartments ?? { hoursRequired: sunRule(b).hours, continuous: false, units: [], total: 0, meeting: 0, none: 0 }, f = ap.future;
  const rule = sunRule(b), h = rule.hours, unbroken = rule.continuous ? ' unbroken' : '';
  const meets = (k: number) => k >= 0.7 * ap.total - 1e-9, fewNone = (k: number) => k <= 0.15 * ap.total + 1e-9;
  const count = (k: number) => `${pctOf(k, ap.total)} (${k} of ${ap.total})`;
  const c = b.controls, A = b.siteAreaSqm ?? 0, bonusK = 1 + (ps.y.assumptions.affordableBonus ?? 0.3);
  const most = id === 'lowMidRise' && s.lmr?.fsr && A ? s.lmr.fsr * A : id === 'tod' && s.tod?.fsr && A ? s.tod.fsr * A : c.fsr && A ? c.fsr * A * (id === 'affordableBonus' ? bonusK : 1) : undefined;

  // against the criteria, in the order the assessment sets them out
  const sepToday = separationShort(ps), sepLater = ps.separationBuiltOut.length ? ((k) => (k ? `${k} short built out` : 'clear built out'))(ps.separationBuiltOut.filter((r) => r.today.status === 'short').length) : '';
  // On the first sheet each criterion says in full what it asks, in a line of small print under its row: the criteria
  // as every sheet reads them. (They stood as a table of their own under the others, 77 mm of it where 24 were free:
  // it ran into the key.)
  const tod = s.tod;
  const todNote = !tod ? undefined
    : tod.regime === 'alternative' ? `${tod.alternative!.council}'s alternative TOD controls, in the LEP${tod.alternative!.from ? ` from ${tod.alternative!.from}` : ''}`
      : tod.regime === 'sepp' ? (s.todY ? `the TOD path takes the Housing SEPP's ${fmt(tod.fsr ?? 0, 2)}:1 in the ${tod.name} TOD area` : `in the ${tod.name} TOD area${tod.wideEnough === false ? ', the lot short of the 21 m the TOD asks' : ''}`)
        : tod.regime === 'deferred' ? `in the ${tod.name} TOD area, its controls deferred` : `in the ${tod.name} accelerated precinct, by its own maps`;
  const asks = (text: string) => (first ? text : undefined);
  const builtOutWords = `Built out: the neighbours as feasible footprints on their lots, each to ${FUTURE_WORDS[s.future.rule]}`;
  const builtOut = asks(builtOutWords);
  const yieldTest: TRow = { cells: ['Yield', esc(most ? `${area(most)} most allowed` : 'no FSR mapped'), esc(`${area(ps.y.gfa)}${most ? ` · ${Math.round((100 * ps.y.gfa) / most)}%` : ''}`), okMark(most ? p.sc.ok : null)],
    note: asks(`The most floor area allowed: the LEP's floor space ratio by the site area${todNote ? `; ${todNote}` : ''}`) };
  const solarTests: TRow[] = [
    { cells: [`Solar access, ${h} h`, esc(`70% of apartments${unbroken ? ', unbroken' : ''} (4A-1)`), esc(count(ap.meeting)), okMark(meets(ap.meeting))],
      note: asks(`ADG 4A-1: ${h} hours of direct sun${unbroken}, 9 am – 3 pm at mid winter, ${rule.where}`) },
    ...(f ? [{ cells: ['…neighbours built out', '70%', esc(count(f.meeting)), okMark(meets(f.meeting))], note: builtOut }] : []),
    { cells: ['Solar access, none', 'at most 15% (4A-2)', esc(count(ap.none)), okMark(fewNone(ap.none))],
      note: asks('ADG 4A-2: apartments with no direct sun, 9 am – 3 pm at mid winter') },
    ...(f && f.none !== ap.none ? [{ cells: ['…neighbours built out', 'at most 15%', esc(count(f.none)), okMark(fewNone(f.none))] }] : []),
    yieldTest,
  ];
  // (Z. 2026-11, of the plan and its shadows on one page or on two: "yes split them". The plan page holds the plan:
  // the typical floor, the lots' numbers, the separations. The shadow page holds the shadows, the scheme solid.)
  const shadowTests: TRow[] = [
    { cells: ['Overshadow impact', 'minimised at mid winter (3B-2)', esc(shadowShort(ps) === 'none' ? 'adds none' : `shades ${shadowShort(ps)}${sh.homes.fallBelow ? `; ${sh.homes.fallBelow} below ${sh.homes.hoursRequired} h` : ''}`), okMark(shadowOk(ps))],
      note: asks('ADG 3B-2: overshadowing of reserves, heritage items and homes minimised at mid winter; a shadow added takes the dash') },
  ];
  const planTests: TRow[] = [
    { cells: ['Building separation', '12 / 18 / 24 m by storeys (3F-1)', esc([sepToday === 'none near' ? 'none near today' : `${sepToday} today`, sepLater].filter(Boolean).join('; ')), okMark(separationOk(ps))],
      note: asks(`ADG 3F-1: habitable to habitable 12, 18, 24 m; to non-habitable 9, 13.5, 18 m (1–4, 5–8, 9+ storeys)${s.future.buildings.length ? `. ${builtOutWords}` : ''}`) },
    ...(homes ? [] : [yieldTest]),
  ];
  const criteria = [{ head: 'Criterion', w: '38mm' }, { head: 'Asked', w: '48mm' }, { head: 'This option' }, { head: '', w: '5mm' }];

  // the sun on each facade, by the way it looks
  const fr = facadeRows(ps, h), anyFuture = fr.some((r) => r.averageFuture !== undefined && Math.abs(r.averageFuture - r.average) > 0.05);
  const faceTable = ytable([{ head: 'Facing', w: '30mm' }, { head: 'Area', r: true }, { head: 'Average', r: true }, { head: `${h} h or more`, r: true }, ...(anyFuture ? [{ head: 'Built out', r: true }] : [])],
    fr.map((r) => ({ cells: [esc(r.courtyard ? 'courtyard, all walls' : r.dir), esc(area(r.areaSqm)), esc(`${r.average.toFixed(1)} h`), esc(`${Math.round(r.share * 100)}%`),
      ...(anyFuture ? [esc(r.averageFuture !== undefined ? `${r.averageFuture.toFixed(1)} h · ${Math.round((r.shareFuture ?? 0) * 100)}%` : '—')] : [])] })), true);

  // the apartments storey by storey, in bands of storeys where there are more than eight of them
  const topStorey = ap.units.reduce((m, u) => Math.max(m, u.storey), 0), bandOfStoreys = Math.max(1, Math.ceil(topStorey / 8));
  const laterDiffers = !!f && (f.meeting !== ap.meeting || f.none !== ap.none);
  const storeyRows: TRow[] = [];
  for (let from = 1; from <= topStorey; from += bandOfStoreys) {
    const to = Math.min(topStorey, from + bandOfStoreys - 1), us = ap.units.filter((u) => u.storey >= from && u.storey <= to);
    if (!us.length) continue;
    const ok = us.filter((u) => meetsSun(u, h, rule.continuous)).length, none = us.filter((u) => u.hours === 0).length;
    storeyRows.push({ cells: [esc(from === to ? String(from) : `${from}–${to}`), esc(fmt(us.length)), esc(`${fmt(ok)} · ${pctOf(ok, us.length)}`), esc(`${fmt(none)} · ${pctOf(none, us.length)}`),
      ...(laterDiffers ? [esc(`${fmt(us.filter((u) => meetsSun(u, h, rule.continuous, true)).length)}`)] : [])] });
  }
  const storeyTable = ytable([{ head: bandOfStoreys > 1 ? 'Storeys' : 'Storey', w: '30mm' }, { head: 'Apartments', r: true }, { head: `${h} h or more`, r: true }, { head: 'No sun', r: true }, ...(laterDiffers ? [{ head: `${h} h built out`, r: true }] : [])], storeyRows, true);

  // the shadow it adds, by the land it falls on
  const LAND: Record<ShadeKind, string> = { home: 'residential lots', heritage: 'heritage items', park: 'parks and reserves' };
  const noneOr = (k: number) => (k ? fmt(k) : 'none');
  const shadeRows: TRow[] = [
    ...(['home', 'heritage', 'park'] as ShadeKind[]).map((k): TRow => ({ cells: ps.measured[k]
      ? [esc(LAND[k]), esc(fmt(sh.reached[k])), esc(noneOr(sh.shaded[k])), esc(shadeWords(ps, k))]
      : [esc(LAND[k]), '—', '—', 'not measured'] })),
    ...(sh.shaded.home ? [
      { cells: [esc(`…taken below ${sh.homes.hoursRequired} h of sun`), '', esc(noneOr(sh.homes.fallBelow)), ''], note: asks(`A residential lot is held to half its open ground in sun for ${sh.homes.hoursRequired} hours, 9 am – 3 pm at mid winter, as a DCP commonly asks`) },
      { cells: ['…below it today, cut further', '', esc(noneOr(sh.homes.cutFurther)), ''] },
    ] : []),
  ];
  const shadeTable = ytable([{ head: 'Land', w: '50mm' }, { head: 'In reach', r: true, w: '18mm' }, { head: 'Shaded', r: true, w: '18mm' }, { head: 'Most added, and when', r: true }], shadeRows, true);

  const solarBlocks = [zBlock('Against the criteria', ytable(criteria, solarTests, true)), zBlock('Sun on each facade', faceTable), ...(storeyRows.length ? [zBlock('Apartments, storey by storey', storeyTable)] : [])];
  // (each building's separation is on the drawing, a dimension with what is asked of it, and not in a table here:
  // Z. 2026-11, "the building separation needs to be visible in the drawing, don't put it into text")
  // (and, beside the plan, a typical floor of each tier sketched after the office's feasible footprints: not for what
  // stands, which is not the study's to plan)
  const shadowBlocks = [zBlock('Against the criteria', ytable(criteria, shadowTests, true)), zBlock('The shadow it adds', shadeTable)];

  // the drawings. Solar access: the massing from the street corner over the same from the opposite corner, each the
  // width of the page and framed close on the building (a few metres of town round it)
  const pts = b.siteRing.slice(0, -1);
  const lat = pts.reduce((t, q) => t + q[1], 0) / pts.length, lon = pts.reduce((t, q) => t + q[0], 0) / pts.length;
  const AXO_H = PAGE_H / 2, IN = 6, fid = `${id}-c`;
  const axo = (behind: boolean, top: number, id2: string) => figureAt(PAGE_X, top, PAGE_W, AXO_H, axonometric(b, s, { x: 2, y: IN + 9, w: PAGE_W - 4, h: AXO_H - IN - 11 }, { y: ps.y, facades: ps.facades, behind, focusM: 6, mono: true }, id2));
  const solarFigures = !homes ? '' : axo(false, 0, `${fid}-f`) + labelAt(PAGE_X, 0, IN, ['From the street corner'])
    + axo(true, AXO_H, `${fid}-b`) + labelAt(PAGE_X, AXO_H, IN, ['From the opposite corner'])
    + `<div class="abs" style="left:${PAGE_X}mm;top:${AXO_H - 0.4}mm;width:${PAGE_W}mm;height:0.8mm;background:#ffffff"></div>`;

  // The views from the sun (Z. 2026-11: "please add sun eye views", with a sheet of one: each whole hour from 9 to 3
  // a view along the sun's rays, the last cell the share of the facade that has its hours; "it should respect the
  // style, but the layout could be pretty much like this"). Seven views two across and four down the page, each
  // named with its hour and where the sun stands; what a view shows of the facade is in sun at that hour, a cell
  // drawn in the style's sun yellow, and what a neighbour or the building itself hides is in shadow. The town a
  // white model and bare: no trees, no traffic, no future, as the count has none. The eighth cell the figure.
  // Then (Z. 2026-11): "make the sun eye view graphics on the whole page, similar to the reference I gave you: the
  // numbers in the top left and the rest are seven squares, three on top, four on the bottom. So it's shifting from
  // the template a little bit." The whole spread a grid of eight under the heading, four across and two down: the
  // figures in the first cell, 9, 10 and 11 am beside them, 12 to 3 pm under. (It was the right page alone, two
  // across and four down, the figure in the last cell and the tables on the left page.)
  const EYE_TOP = 38, EYE_W = (PAGE_X + PAGE_W) / 4, EYE_H = (PAGE_H - EYE_TOP) / 2;
  const eyeAt = (i: number) => ({ left: ((i + 1) % 4) * EYE_W, top: EYE_TOP + Math.floor((i + 1) / 4) * EYE_H });
  // (one scale for the seven: the smallest any of them would take, so the building is the same size hour to hour)
  const eyeBox = { x: 2, y: IN + 7, w: EYE_W - 4, h: EYE_H - IN - 9 }, EYE_FOCUS = 5;
  const eyeCam = (m: FacadeMoment) => ({ azimuthDeg: m.sun.azimuthDeg, elevationDeg: m.sun.altitudeDeg });
  const eyeTop = ps.y.tiers.length ? Math.max(...ps.y.tiers.map((t) => storeyZ(ps.y).top(Math.min(t.to, ps.y.storeys)))) : 0;
  const eyeScale = ps.moments.length ? Math.min(...ps.moments.map((m) => cameraFitScale(s.ring, eyeTop, EYE_FOCUS, eyeCam(m), eyeBox))) : undefined;
  const eyeViews = !homes ? '' : ps.moments.map((m, i) => {
    const { left, top } = eyeAt(i);
    return figureAt(left, top, EYE_W, EYE_H, axonometric(b, s, eyeBox,
      { y: ps.y, facades: ps.facades, focusM: EYE_FOCUS, mono: true, camera: eyeCam(m), lit: m.lit, scale: eyeScale }, `${fid}-s${i}`))
      + labelAt(left, top, IN, [clock(m.sun.clockMin), `sun at ${Math.round(m.sun.azimuthDeg)}°, ${Math.round(m.sun.altitudeDeg)}° up`]);
  }).join('');
  // the facade's share with its hours, by area; with none; and its hours on average
  const zs = storeyZ(ps.y);
  const facade = ps.facades.filter((fc) => !fc.blank).flatMap((fc) => fc.cells.map((cl) => ({ a: (cl.t1 - cl.t0) * fc.lengthM * (zs.top(cl.storey) - zs.bottom(cl.storey)), hours: cl.hours })));
  const facadeA = facade.reduce((t, cl) => t + cl.a, 0) || 1;
  const facadeOk = facade.filter((cl) => cl.hours >= h - 1e-9).reduce((t, cl) => t + cl.a, 0) / facadeA, facadeNone = facade.filter((cl) => cl.hours < 0.25 - 1e-9).reduce((t, cl) => t + cl.a, 0) / facadeA;
  const facadeMean = facade.reduce((t, cl) => t + cl.a * cl.hours, 0) / facadeA;
  const pc = (k: number) => `${Math.round(k * 100)}%`;
  // (the hour, where the sun stands and the share of the facade it lights: the first cell's table)
  const eyeRows: TRow[] = ps.moments.map((m) => ({ cells: [esc(clock(m.sun.clockMin)), `${Math.round(m.sun.azimuthDeg)}° ${esc(compass(m.sun.azimuthDeg))} · ${Math.round(m.sun.altitudeDeg)}° up`, pc(m.share)] }));

  // Shadow and separation: the path's plan, the whole page, at the overview's scale, with every building's shadow
  // each hour from 9 to 3 (the neighbours at the heights the sun study gives them, two storeys where none is
  // recorded; the envelope's swept exactly) laid one soft layer over the last, and the envelope's own at 9 am, noon
  // and 3 pm outlined; the envelope's in the style's blue, the neighbours' in grey ("the shadow of our design should have
  // a different colour than the others"), and each separation a dimension with what is asked of it ("the building
  // separation needs to be visible in the drawing, don't put it into text"). The neighbours in black and white, white buildings in a black line with their street numbers
  // and no zone on them: the zones are the overview's. Chosen from a board of iterations (Z. 2026-11: "the shadow
  // should be the same scale as plans"; "can it be the plan like it was before, just with shadows"; "is it possible
  // to make the surrounding buildings black white, without zone? zones are only visible on the 2nd page"; "white
  // buildings, hour by hour"). It was the report's sun page: every building white on grey with its storeys, the
  // envelope's shadow in the site's accent and hatched where it adds shadow, each separation a dimension, 1:1 000.
  // (The ground coloured by its hours of sun, as the solar access diagram colours a facade, was tried and not kept.)
  // YIELD_SHADOW_LOOK (JSON) overrides any part of the look, to draw further iterations.
  interface ShadowLook {
    label?: string; hours: 'hourly' | 'three' | 'noon'; neighbours: boolean; ownShadow: boolean; hatch: boolean; outlines: boolean; dims: boolean; shaded: boolean;
    own: string; oAlpha: number; nInk: string; nAlpha: number; multiply: boolean; bw?: 'white' | 'black' | 'grey';
    /**
     * How the envelope's own shadow is drawn: its hours laid over each other in one ink (`layers`); as contours, each
     * band the ground in it so many hours (`contours`); or each hour's shadow in its own colour, outlined (`sweep`).
     * `ramp` the colours: contours `pink-orange` (pink on the morning side, orange on the afternoon side, a gradient
     * across each band) or `warm` (cream to red); a sweep `pink-lilac` or `yellow-red`, 9 am to 3 pm.
     */
    ownStyle?: 'layers' | 'contours' | 'sweep'; ramp?: 'pink-orange' | 'warm' | 'pink-lilac' | 'yellow-red' | 'report';
    /**
     * The other buildings and their shadows in one colour: `"town": "blue"` draws both in the style's blue (Canary:
     * the report's isometric's), the shadows a little firmer (Z. 2026-11: "also please make the other building and
     * their shadow blue, as an option to check"), and fills the buildings in a lighter cut of it, one colour for
     * every building whatever its zone ("please fill the inside of building with colour too, unrelated to zones").
     * `nLine` alone sets the buildings' outline, `nFill` their fill, `nInk` their shadows'. With it the lots' street
     * numbers are left off (`numbers`: "remove the numbering from inside of the buildings"), and the scheme's own
     * shadow is laid in the same blue as the others', told from them by a solid contour round it at each hour
     * (`ownLine`, its ink: "make our shadow one colour, same as the other shades, but shade of our building will have
     * contour"). Canary's default; `"town": "plain"` draws its buildings white in a black line, the shadows grey and
     * the scheme's three in the report's yellow to its red, as they were.
     */
    town?: 'grey' | 'blue' | 'plain'; nLine?: string; nFill?: string; nLineW?: number; numbers?: boolean; ownLine?: string;
    /** False: no typical floor drawn inside the building on the plan (it is drawn where the scheme's lowest tier is a bar). */
    layout?: boolean;
    /**
     * What is built on the site filled in a colour, where the town is grey: `"town": "grey"`, Canary's default (Z.
     * 2026-11, on the town and its shadows in one blue: "make the neighbour building and their shadow grey, our
     * building with colour"). Every other building a solid grey, their shadows grey, the scheme's own shadow the
     * same grey with a line of the scheme's colour round each hour, and the scheme itself in that colour (`plate`).
     */
    plate?: string;
    /** The site's line on this plan in another ink than black (to try: "not sure with black there"). */
    siteLine?: string;
    /**
     * The neighbours' shadows: hour by hour in grey (`layers`); as contours of their own under the envelope's
     * (`contours`, in `gRamp`: Canary's `blue`s); or every building's together as one set
     * of contours in the envelope's ramp, the envelope's own reach outlined (`all`).
     */
    ground?: 'layers' | 'contours' | 'all'; gRamp?: 'blue';
  }
  // The shadows at 9 am, 12 pm and 3 pm alone, the neighbours' and the scheme's, as a shadow diagram is lodged (Z.
  // 2026-11: "for shadow of neighbour show only 9, 12 and 15 hours"; they were each hour from 9 to 3, seven layers).
  // Canary: the scheme's three shadows each in a colour of its own, the yellow, orange and red of the report's
  // isometric, outlined and named ("the colours for Canary are still off, please use the same colours you use for the
  // isometry in the report"; they were contours in the ePlanning pinks and oranges, still to be had: `"ownStyle":
  // "contours", "ramp": "pink-orange", "hours": "hourly"`). The other styles lay theirs over each other in one ink.
  const canaryShadow = deckLook().zones === 'lep' && deckLook().id !== 'heron';
  const asked = process.env.YIELD_SHADOW_LOOK ? JSON.parse(process.env.YIELD_SHADOW_LOOK) as Partial<ShadowLook> : {};
  const three = (asked.hours ?? 'three') === 'three';
  const LOOK: ShadowLook = { hours: 'three', neighbours: true, ownShadow: true, hatch: false, outlines: true, dims: true, shaded: false,
    own: ownShadowOnPlan(), oAlpha: three ? THREE_HOUR_ALPHA.own : OWN_HOUR_ALPHA, nInk: shadowInk(), nAlpha: three ? THREE_HOUR_ALPHA.neighbours : PLAN_HOUR_ALPHA, multiply: true, bw: 'white',
    ...(canaryShadow ? { ownStyle: 'sweep', ramp: 'report', own: paletteRamp()[3] } as Partial<ShadowLook> : {}),
    ...((asked.town ?? (canaryShadow ? 'grey' : 'plain')) === 'grey' ? { town: 'grey', nLine: TOWN_GREY.line, nFill: TOWN_GREY.fill, nLineW: TOWN_GREY.w, numbers: false,
      ownStyle: 'layers', own: shadowInk(), oAlpha: three ? THREE_HOUR_ALPHA.neighbours : PLAN_HOUR_ALPHA, ownLine: inkFor(siteShade(), 0.16), plate: siteShade() } as Partial<ShadowLook> : {}),
    ...(asked.town === 'blue' ? { town: 'blue', nInk: paletteRamp()[0], nLine: paletteRamp()[0], nFill: tint(paletteRamp()[0], TOWN_FILL_TINT), nAlpha: three ? 0.2 : 0.12, numbers: false,
      ownStyle: 'layers', own: paletteRamp()[0], oAlpha: three ? 0.2 : 0.12, ownLine: inkFor(paletteRamp()[0], 0.05) } as Partial<ShadowLook> : {}),
    ...asked };
  // (the plan page: no shadow, each lot's street number; the shadow page: no dimension, no floor in the building, no number)
  const PLAN_LOOK: ShadowLook = { ...LOOK, neighbours: false, ownShadow: false, outlines: false, hatch: false, shaded: false, numbers: asked.numbers ?? true };
  const SHADE_LOOK: ShadowLook = { ...LOOK, dims: false, layout: false, numbers: asked.numbers ?? false };
  // (whether the plan draws a typical floor in the building)
  const floorOnPlan = PLAN_LOOK.layout !== false && id !== 'standsToday' && id !== 'rebuiltAsStands' && deckLook().id !== 'heron' && floorBars(ps.y).length > 0;
  const name = (scale: number) => ['Plan', `1:${fmt(scale).replace(',', ' ')}`, LOOK.label ?? (LOOK.hours === 'hourly' ? 'shadows each hour, 9 am to 3 pm' : LOOK.hours === 'three' ? 'shadows at 9 am, 12 pm and 3 pm' : 'shadows at 12 pm')];
  // (whether the path has typical floors to draw: a tier of the scheme that is a bar or an L)
  const hasFloors = hasFloorsOf(id, ps), fl = hasFloors ? 1 : 0;
  const planName = (scale: number) => ['Plan', `1:${fmt(scale).replace(',', ' ')}`, id === 'standsToday' ? 'what stands, and its separations' : floorOnPlan ? 'a typical floor, and its separations' : 'the envelope, and its separations'];
  const massBlocks = schemeBlocks(ps.y);
  const casters = b.context.map((cb) => ({ ring: (cb.rings[0] ?? []).map(([x, yy]) => s.toLocal(x, yy)), h: cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M })).filter((c) => c.ring.length >= 3);
  const hourSuns = winterSun(lat, lon, [9, 10, 11, 12, 13, 14, 15].map((hr) => hr * 60));
  const hourly = hourSuns.map((sun) => ({ hulls: casters.map((c) => shadowHull(c.ring, c.h, sun.altitudeDeg, sun.azimuthDeg, 1)).filter((hl): hl is XY[] => !!hl), scheme: groundShadow(massBlocks, sun) }));
  // (what stands is drawn as its own spread draws it, not as a scheme: no tiers to number, no envelope)
  const standing = id === 'standsToday' ? standingOf(b, s) : [];
  const pickHours = (hs: typeof hourly) => (LOOK.hours === 'three' ? hs.filter((_, i) => i % 3 === 0) : LOOK.hours === 'noon' ? [hs[3]] : hs);
  // the envelope's shadow, as contours or as a sweep
  const ownStyle = LOOK.ownShadow ? LOOK.ownStyle ?? 'layers' : 'layers';
  const centroidOf = (rings: XY[][]) => { const ps2 = rings.flat(); return ps2.reduce((t, p) => ({ x: t.x + p.x / ps2.length, y: t.y + p.y / ps2.length }), { x: 0, y: 0 }); };
  const R = CANARY_SHADOW_RAMPS;
  const groundStyle = LOOK.neighbours ? LOOK.ground ?? 'layers' : 'layers';
  const frame = planFrame(s, PLAN_ROOM, PAGE_W, PAGE_H);
  const levels = ownStyle === 'contours' && groundStyle !== 'all' ? shadeLevels(hourly.map((hr) => ({ solid: [], evenOdd: hr.scheme }))) : [];
  // the neighbours' shadows as contours: their own, or every building's together
  const groundLevels = groundStyle === 'layers' ? [] : shadeLevels(hourly.map((hr) => ({ solid: hr.hulls, evenOdd: groundStyle === 'all' ? hr.scheme : [] })), frame);
  const morning = centroidOf(hourly[0].scheme), afternoon = centroidOf(hourly[hourly.length - 1].scheme);
  // (a band from each of CONTOUR_HOURS the levels reach to the next: four bands of two hours, the last all seven)
  const stepped = (lv: XY[][][]) => { const at = CONTOUR_HOURS.filter((hr) => hr <= lv.length); return at.map((hr, j) => ({ rings: lv[hr - 1], inner: at[j + 1] ? lv[at[j + 1] - 1] : [], j })); };
  const bandOf = (j: number) => {
    if (LOOK.ramp === 'warm') return { fill: R.warm[j], edge: R.warm[Math.min(3, j + 1)] };
    return { fill: { a: morning, b: afternoon, from: R.pink[j], to: R.orange[j] }, edge: R.pink[Math.min(3, j + 1)] };
  };
  const bands = stepped(levels).map(({ rings, inner, j }) => ({ rings, inner, ...bandOf(j) }));
  const groundTone = (j: number) => (groundStyle === 'all' ? bandOf(j).fill : R.blue[j]);
  const groundBands = stepped(groundLevels).map(({ rings, inner, j }) => ({ rings, inner, fill: groundTone(j) }));
  // (a sweep's colours: the report's isometric's yellow to its red across the day, or a ramp of swatches by the hour)
  const reportRamp = LOOK.ramp === 'report' || !LOOK.ramp || !(LOOK.ramp in CANARY_SWEEPS);
  const sweepInk = (i: number) => (reportRamp ? mix(paletteRamp()[2], paletteRamp()[3], i / 6) : CANARY_SWEEPS[LOOK.ramp === 'yellow-red' ? 'yellow-red' : 'pink-lilac'][i]);
  const sweepHours = hourly.map((hr, i) => ({ hr, i })).filter(({ i }) => (LOOK.hours === 'three' ? i % 3 === 0 : LOOK.hours === 'noon' ? i === 3 : true));
  const sweep = ownStyle === 'sweep' ? sweepHours.map(({ hr, i }) => ({ rings: hr.scheme, fill: sweepInk(i), edge: inkFor(sweepInk(i), 0.42), label: clock(hourSuns[i].clockMin), alpha: sweepHours.length <= 3 ? 0.42 : 0.2 })) : [];
  // the hours named at the far end of the envelope's shadow: outlined at 9, 12 and 3 where it is laid in layers; named
  // alone over contours, at those three, in the colour of their side; every hour over a sweep, in its own colour
  const named = ownStyle === 'sweep' ? sweep.map((sw) => ({ rings: sw.rings, label: sw.label, ink: sw.edge, outline: false }))
    : hourSuns.map((sun, i) => ({ sun, i })).filter(({ sun }) => [9 * 60, 12 * 60, 15 * 60].includes(sun.clockMin)).map(({ sun, i }) => ({
      rings: groundShadow(massBlocks, sun), label: clock(sun.clockMin),
      ...(ownStyle === 'layers' && LOOK.ownLine ? { ink: LOOK.ownLine, solid: true } : {}),
      ...(ownStyle === 'contours' ? { outline: groundStyle === 'all', ink: i < 3 || LOOK.ramp === 'warm' ? CANARY_INK.red.text : i > 3 ? CANARY_INK.orange.text : CANARY_INK.red.deep } : {}),
    }));
  // (each separation with what is asked of it, "5.9 m" over its line and "min 12 m" under it: the drawing says both, where a table beside it did)
  const sepDims = [...ps.separation, ...ps.separationBuiltOut].map((r) => { const w = worseReading(r); return { a: w.a, b: w.b, label: `${fmt(w.distanceM, 1)} m`, asked: `min ${fmt(w.band.between)} m`, ink: DIM_INK, dash: w.status === 'blank' ? ' stroke-dasharray="1.1 0.7"' : '', holds: w.status !== 'short' }; });
  const planSpec = { room: PLAN_ROOM, inset: 6, bw: LOOK.bw };
  const drawnScheme = standing.length ? { standing } : { y: ps.y };
  // The plan page: the site in its neighbourhood, the typical floor drawn in the building, each lot's street number,
  // each separation dimensioned. (Z. 2026-12, on this plan with the floors sketched in the text column beside it:
  // "this does not work. I think all the plans should sit on the right without wide context". Drawn close in the
  // column instead, with the floors large on the right page, it was not kept; of this plan: "this was more
  // successful I think". So the plan is the page again, and the floors have a page of their own after it.)
  const sitePlan = planView(b, s, { x: 0, y: 0, w: PAGE_W, h: PAGE_H }, drawnScheme, `${id}-p`, { ...planSpec, keepOut: [labelBox(planName(5000))], layout: PLAN_LOOK.layout !== false && id !== 'standsToday' && id !== 'rebuiltAsStands',
    marks: { hours: [], dims: PLAN_LOOK.dims ? sepDims : [], look: PLAN_LOOK } });
  const planFigures = bleedFigure(0, PAGE_H, sitePlan.svg) + mapLabel(0, planName(sitePlan.scale));
  const planBlocks = [zBlock('Against the criteria', ytable(criteria, planTests, true))];
  // The floors page: every tier of the scheme as an exploded isometric, its typical floor on it ("thinking if plans
  // should be visible in some exploded isometry"; "finish this"). YIELD_PLAN_FLOORS=flat draws the floors as flat
  // plans, one over the next, in its place.
  const floorsAs: 'flat' | 'exploded' = process.env.YIELD_PLAN_FLOORS === 'flat' ? 'flat' : process.env.YIELD_PLAN_FLOORS === 'exploded' ? 'exploded' : PLAN_FLOORS_DEFAULT;
  const exploded = hasFloors && floorsAs === 'exploded' ? explodedFloors(b, s, ps.y, { w: PAGE_W, h: PAGE_H }, `${id}-x`, { fill: LOOK.nFill ?? '#ffffff', line: LOOK.nLine ?? '#1c1c1c' }) : null;
  const floorFigures = !hasFloors ? '' : exploded
    ? figureAt(PAGE_X, 0, PAGE_W, PAGE_H, exploded.svg) + mapLabel(0, ['Typical floors', 'exploded isometric', `1:${fmt(exploded.scale).replace(',', ' ')}`, 'a sketch, not a design'])
    : `<div class="abs" data-floors-flat="1" style="left:${PAGE_X + 12}mm;top:20mm;width:${PAGE_W - 24}mm;font-family:${tpl().font};color:${tpl().ink}">${floorSketches(ps.y, PAGE_H - 52, { colMm: PAGE_W - 24, kMax: 4 })}</div>` + mapLabel(0, ['Typical floors', 'a sketch, not a design']);
  // (the floors in a table: a tier's storeys, its plate, how it is planned, what a floor holds)
  const floorRows: TRow[] = !hasFloors ? [] : floorBars(ps.y).map((bb) => {
    const fp = floorParts(bb);
    return { cells: [esc(bb.from === bb.to ? String(bb.from) : `${bb.from}–${bb.to}`), esc(`${fmt(Math.round(bb.L))} × ${fmt(Math.round(bb.D))} m`),
      esc(bb.ell ? 'an L of two wings, lifts at its corner' : fp.single ? 'single-loaded, off a gallery' : 'double-loaded, off a corridor'), esc(`about ${fp.n}`),
      esc(UNIT_KINDS.filter((u) => fp.beds[u]).map((u) => `${fp.beds[u]} × ${UNIT_SHORT[u]}${typesOf(fp, u, ' ')}`).join(' · '))] };
  });
  // (floors planned from the office's unit library are drawn, keyed and sourced as that: its types at their own size)
  const libFloors = hasFloors && !!exploded && floorBars(ps.y).some((bb) => !!floorParts(bb).types);
  const floorBlocks = [zBlock('Typical floors', ytable([{ head: 'Storeys', w: '14mm' }, { head: 'Plate', w: '21mm' }, { head: 'Plan' }, { head: 'A floor', w: '15mm' }, { head: 'Its apartments', w: '38mm' }], floorRows, true))];
  const floorLegend: LegendEntry[] = !hasFloors ? [] : [
    ...planFloorBeds(ps.y).map((u) => ({ swatch: `<path data-bed-key="${u}" d="M0.4,0.5H4.6V3.1H0.4Z" fill="${libFloors ? bedGround(u) : bedInks()[u]}" stroke="#111111" stroke-width="0.2"/>`, label: `${UNIT_NAME[u]} apartments` })),
    ...(libFloors ? [
      { swatch: `<path data-library-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="#111111" stroke-width="0.3"/><path d="M2.2,0.5V2M2.2,2H3.4M3.4,2V3.1M0.4,1.7H1.4" fill="none" stroke="#111111" stroke-width="0.22"/>`, label: `An apartment as the office's unit library draws its type, at the type's own size, its number beside the floor: its walls standing to where the storey is cut, ${UNIT_CUT_M} m over its floor, their cut tops black, its joinery and furniture as blocks; a kind no type fits, its walls alone` },
      { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#f0f0f0" stroke="#111111" stroke-width="0.2"/>`, label: 'The rest of the plate, left open: its apartments, at their own size, need less than the envelope allows' },
    ] : []),
    { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="#111111" stroke-width="0.2"/><path d="M0.4,0.5L4.6,3.1M4.6,0.5L0.4,3.1" fill="none" stroke="#111111" stroke-width="0.12"/>`, label: 'Lifts and stairs, crossed; the corridor or gallery white' },
    { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="#111111" stroke-width="0.2"/><path d="M0.4,1.4H4.6M0.4,2.2H4.6" fill="none" stroke="#8a8a8a" stroke-width="0.1"/>`, label: libFloors ? 'A tier of the scheme, its walls ruled storey by storey, lifted clear of the tier under it, its top storey cut and looked into' : 'A tier of the scheme, its walls ruled storey by storey, lifted clear of the tier under it' },
    { swatch: keySwatches().site, label: 'The site' },
    { swatch: `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="${LOOK.nFill ?? '#ffffff'}" stroke="${LOOK.nLine ?? '#1c1c1c'}" stroke-width="0.3"/>`, label: 'The buildings next to it, on the ground' },
  ];
  // the shadows: over the same plan, the scheme solid
  const plan = planView(b, s, { x: 0, y: 0, w: PAGE_W, h: PAGE_H }, drawnScheme, fid, { ...planSpec, keepOut: [labelBox(name(5000))], layout: false,
    marks: {
      hours: pickHours(hourly).map((hr) => ({ hulls: LOOK.neighbours && groundStyle === 'layers' ? hr.hulls : [], scheme: LOOK.ownShadow && ownStyle === 'layers' && groundStyle !== 'all' ? hr.scheme : [] })),
      bands, sweep, groundBands,
      added: LOOK.hatch ? addedGround(hourly.map((hr) => hr.scheme), hourly.map((hr) => hr.hulls), [s.ring]) : [],
      shadows: LOOK.outlines ? named.filter((x) => x.rings.length) : [],
      shaded: LOOK.shaded ? sh.shadedTargets.map((i) => ps.targets[i].rings) : [],
      dims: SHADE_LOOK.dims ? sepDims : [],
      look: SHADE_LOOK,
    } });
  const shadowFigures = bleedFigure(0, PAGE_H, plan.svg) + mapLabel(0, name(plan.scale));

  // the keys
  const KEY = keySwatches();
  // (the solar access pages: every building round the scheme grey, nothing of its zone or its ownership to key)
  const greyTown = deckLook().id !== 'heron';
  const solarTown = greyTown ? { entries: [] as LegendEntry[], words: '' } : townEntries(b, deckLook(), false), solarZones = solarTown.entries;
  const townWord = greyTown ? 'grey' : 'white', townSwatch = `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${greyTown ? SOLAR_TOWN : '#ffffff'}" stroke="#8f8f8f" stroke-width="0.2"/>`;
  const solarLegend: LegendEntry[] = [
    { swatch: KEY.site, label: 'The site' },
    { swatch: KEY.zones(sunBands().map((x) => x.fill)), label: `Facades, hours of sun 9 am – 3 pm on 21 June: none, under 1, 1–2, 2–3, 3–4, 4–5, 5 and over` },
    { swatch: KEY.use('residential'), label: 'Indicative massing: blank walls' },
    { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="#3a3a3a" stroke-width="0.15"/>`, label: 'Its roofs, white: not counted' },
    { swatch: `<path d="M0.4,0.7H2.3V3H0.4Z" fill="${greyTown ? SOLAR_TOWN : '#ffffff'}" stroke="#8f8f8f" stroke-width="0.2"/><path d="M2.7,0.7H4.6V3H2.7Z" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2" stroke-dasharray="0.5,0.3"/>`,
      label: `Neighbours in ${townWord} at their heights${solarTown.words}${s.future.buildings.length ? `; dashed, their future: a feasible footprint to ${FUTURE_WORDS[s.future.rule]}` : ''}` },
    ...solarZones,
  ];
  // the plan's key (the site, what is built, each tier's envelope), then the shadows as they are drawn, then the neighbours
  const lineLook = deckLook().id === 'heron';
  const layers = pickHours(hourly).length;
  const hourSwatch = (ink: string, alpha: number) => Array.from({ length: layers }, (_, i) => `<rect x="${((i * 5) / layers).toFixed(2)}" y="0.3" width="${(5 / layers).toFixed(2)}" height="3" fill="${ink}" fill-opacity="${(1 - (1 - alpha) ** (i + 1)).toFixed(2)}"/>`).join('') + `<rect x="0" y="0.3" width="5" height="3" fill="none" stroke="#6f6f6f" stroke-width="0.1"/>`;
  const whenWords = LOOK.hours === 'hourly' ? 'each hour 9 am – 3 pm laid over the last: the deeper, the longer in shadow' : LOOK.hours === 'three' ? 'at 9 am, 12 pm and 3 pm, laid over each other: the deeper, the more of them in shadow' : 'at 12 pm';
  const its = standing.length ? 'Its' : 'The envelope\'s', sameInk = LOOK.own.toLowerCase() === LOOK.nInk.toLowerCase();
  // a key's swatch of the bands: their colours in a row, or the pinks over the oranges
  const stripes = (cs: string[]) => cs.map((c, i) => `<rect x="${((i * 5) / cs.length).toFixed(2)}" y="0.3" width="${(5 / cs.length + 0.02).toFixed(2)}" height="3" fill="${c}"/>`).join('');
  const pinkOverOrange = R.pink.map((c, i) => `<rect x="${((i * 5) / 4).toFixed(2)}" y="0.3" width="${(5 / 4 + 0.02).toFixed(2)}" height="1.5" fill="${c}"/><rect x="${((i * 5) / 4).toFixed(2)}" y="1.8" width="${(5 / 4 + 0.02).toFixed(2)}" height="1.5" fill="${R.orange[i]}"/>`).join('');
  const bwSwatch = LOOK.bw === 'black' ? `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#2a2c30"/>` : LOOK.bw === 'grey' ? `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#d3d5d8"/>` : `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="${LOOK.nLine ? LOOK.nFill ?? '#ffffff' : '#ffffff'}" stroke="${LOOK.nLine ?? '#1c1c1c'}" stroke-width="${LOOK.nLine ? 0.45 : 0.3}"/>`;
  const eyeLegend: LegendEntry[] = [
    { swatch: KEY.site, label: 'The site' },
    { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${sunEyeInks().sun}" stroke="#ffffff" stroke-width="0.15"/><path d="M1.8,0.5V3.1M3.2,0.5V3.1M0.4,1.8H4.6" stroke="#ffffff" stroke-width="0.15"/>`, label: 'Its facade in sun at that hour, cell by cell' },
    { swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${sunEyeInks().shade}" stroke="#ffffff" stroke-width="0.15"/><path d="M1.8,0.5V3.1M3.2,0.5V3.1M0.4,1.8H4.6" stroke="#ffffff" stroke-width="0.15"/>`, label: 'Its facade in shadow at that hour' },
    { swatch: KEY.use('residential'), label: 'Its blank walls and its roofs, white: not counted' },
    { swatch: townSwatch, label: `Neighbours in ${townWord} at their heights${solarTown.words}; no trees, no future over them` },
    ...solarZones,
  ];
  // The first cell of the views from the sun: the share of the facade that has its hours, large; the facade in sun
  // hour by hour; the key; and, small, how the views are made. The page has no other text.
  const eyeCell = !homes ? '' : `<div class="abs" data-sun-eye-figure="1" style="left:12mm;top:${EYE_TOP + 6}mm;width:${EYE_W - 20}mm;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div style="font-size:46pt;font-weight:700;line-height:0.95;letter-spacing:-0.02em">${pc(facadeOk)}</div>`
    + `<div style="font-size:8.5pt;font-weight:700;line-height:1.25;margin-top:2.6mm">of its facade has ${h} hours of sun or more, 9 am to 3 pm on 21 June.</div>`
    + `<div style="font-size:7pt;line-height:1.35;margin-top:1.6mm;color:#6f6f6f">No sun at all on ${pc(facadeNone)} of it; on average ${fmt(facadeMean, 1)} h. Each view looks along the sun's rays at that hour: what the sun sees is in sun, what it cannot see is in shadow.</div>`
    + `<div data-sun-eye-table="1" style="margin-top:3.6mm">${ytable([{ head: 'At', w: '14mm' }, { head: 'The sun stands', w: '36mm' }, { head: 'Facade in sun', r: true }], eyeRows, true)}</div>`
    + `<div data-sun-eye-key="1" style="margin-top:3.2mm">${eyeLegend.map((en) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.2mm"><svg width="5mm" height="3.6mm" viewBox="0 0 5 3.6" style="flex:none">${en.swatch}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.35">${esc(en.label)}</span></div>`).join('')}</div>`
    + `<div style="font-size:6pt;line-height:1.4;margin-top:3.2mm;color:#8a8a8a">Mid winter, on the hour, AEST. Every building at its recorded height, two storeys where none is recorded; the ground flat. A cell of the facade is read at its middle, 1 m above its floor. Indicative, for a solar access study to confirm.</div>`
    + `</div>`;
  // The key of a plan, the plan page's or the shadow page's: the site, what is built (a typical floor where one is
  // drawn in the building), the shadows as that page draws them, the separations, then the neighbours.
  const keyOf = (LOOK: ShadowLook, plan: { zones: typeof sitePlan.zones; kerbs: typeof sitePlan.kerbs }, floorDrawn: boolean): LegendEntry[] => {
    const ownStyle = LOOK.ownShadow ? LOOK.ownStyle ?? 'layers' : 'layers', groundStyle = LOOK.neighbours ? LOOK.ground ?? 'layers' : 'layers';
    const planTown = LOOK.bw === 'white' ? townEntries(b, deckLook(), false, plan.zones, true) : { entries: [], words: '' }, planZones = planTown.entries;
    // (the scheme's swatch in the colour the plan fills it with)
    const inPlate = (sw: string) => (LOOK.plate ? sw.replace(/fill="#[0-9a-fA-F]{6}"/, `fill="${LOOK.plate}"`) : sw);
      return [
      { swatch: LOOK.siteLine ? KEY.site.split(siteLineInk()).join(LOOK.siteLine) : KEY.site, label: 'The site' },
      ...(standing.length ? [{ swatch: inPlate(KEY.standing), label: 'What stands on the site' }]
        // (a typical floor drawn in the building: no plate is solid on the plan. The key's swatch is the colours of its
        // apartments side by side; which kind each is, and how many, is written beside the sketches over the key. A row
        // of the key a kind was drawn first: three rows more, and a page of three sketches ran into its key)
        : floorDrawn
          ? [{ swatch: ((kinds: UnitKind[]) => kinds.map((u, i) => `<rect data-bed-key="${u}" x="${(0.4 + (i * 4.2) / kinds.length).toFixed(2)}" y="0.5" width="${(4.2 / kinds.length).toFixed(2)}" height="2.6" fill="${bedInks()[u]}" stroke="#111111" stroke-width="0.16"/>`).join(''))(planFloorBeds(ps.y)),
            label: 'A typical floor, sketched in the study\'s mix: an apartment in the colour of its bedrooms, as named on its floors\' page; the corridor or gallery white, lifts and stairs crossed; the storeys above in a dashed outline, each tier numbered as in the schedule' }]
          : [...(['residential', 'retail', 'commercial'] as Use[]).filter((u) => ps.y.tiers.some((t) => t.use === u)).map((u) => ({ swatch: inPlate(KEY.use(u)), label: `Indicative massing, ${USE_WORD[u]}` })),
            { swatch: KEY.envelope, label: 'Envelope of each tier, numbered as in the schedule' }]),
      ...(LOOK.neighbours && groundStyle === 'layers' ? [{ swatch: hourSwatch(LOOK.nInk, LOOK.nAlpha), label: `${LOOK.ownShadow && sameInk && ownStyle === 'layers' ? 'Every building\'s shadow' : 'The neighbours\' shadows'} on 21 June, ${whenWords}` }] : []),
      ...(groundStyle !== 'layers' ? [{ swatch: groundStyle === 'all' ? pinkOverOrange : stripes(R.blue),
        label: groundStyle === 'all'
          ? `Every building's shadow on 21 June, 9 am – 3 pm, in bands: the ground in shadow one or two hours (palest) to all seven (deepest); pink on the morning side, orange on the afternoon side. ${its} own at 9 am, 12 pm and 3 pm outlined`
          : `The neighbours' shadows on 21 June, 9 am – 3 pm, in bands: the ground in their shadow one or two hours (palest) to all seven (deepest)` }] : []),
      ...(ownStyle === 'contours' && groundStyle !== 'all' ? [{ swatch: LOOK.ramp === 'warm' ? stripes(R.warm) : pinkOverOrange,
        label: `${its} shadow on 21 June, 9 am – 3 pm, in bands: the ground in it one or two hours (palest) to all seven (deepest)${LOOK.ramp === 'warm' ? '' : '; pink on the morning side, orange on the afternoon side'}${LOOK.outlines ? '; 9 am, 12 pm and 3 pm named at its far end' : ''}` }] : []),
      ...(ownStyle === 'sweep' ? [{ swatch: sweep.map((sw, i) => `<rect x="${((i * 5) / sweep.length).toFixed(2)}" y="0.3" width="${(5 / sweep.length + 0.02).toFixed(2)}" height="3" fill="${sw.fill}"/>`).join(''),
        label: `${its} shadow ${LOOK.hours === 'three' ? 'at 9 am, 12 pm and 3 pm on 21 June' : 'each hour on 21 June, 9 am to 3 pm'}, each in its own colour (${reportRamp ? (LOOK.hours === 'three' ? 'yellow at 9 am, orange at 12 pm, red at 3 pm' : 'yellow at 9 am to red at 3 pm') : LOOK.ramp === 'yellow-red' ? 'yellow at 9 am to red at 3 pm' : 'pink at 9 am to lilac at 3 pm'}), outlined and named; deeper where they overlap` }] : []),
      ...(ownStyle === 'layers' && LOOK.ownShadow && !(LOOK.neighbours && sameInk) ? [{ swatch: hourSwatch(LOOK.own, LOOK.oAlpha), label: LOOK.neighbours ? `${its} own shadow, the same hours, in its own colour${LOOK.outlines ? '; at 9 am, 12 pm and 3 pm outlined' : ''}` : `${its} shadow on 21 June, ${whenWords}` }] : []),
      ...(LOOK.outlines && ownStyle === 'layers' && !(LOOK.ownShadow && LOOK.neighbours && !sameInk) ? [{
        swatch: LOOK.ownLine ? `<path d="M0.4,0.6H4.6V3H0.4Z" fill="${LOOK.own}" fill-opacity="${LOOK.oAlpha}" stroke="${LOOK.ownLine}" stroke-width="0.35"/>` : `<path d="M0.4,0.6H4.6V3H0.4Z" fill="none" stroke="${LOOK.own}" stroke-width="0.25" stroke-dasharray="0.7,0.45"/>`,
        label: LOOK.ownLine ? `${its} own shadow at 9 am, 12 pm and 3 pm: in the same colour, a line round each, named at its far end` : `${its} shadow at 9 am, 12 pm and 3 pm, outlined` }] : []),
      ...(LOOK.hatch ? [{ swatch: fillShape('M0.4,0.3H4.6V3.3H0.4Z', { x0: 0.4, y0: 0.3, x1: 4.6, y1: 3.3 }, ADDED_HATCH(LOOK.own), 1.6), label: `Hatched: the ground only ${standing.length ? 'it' : 'the envelope'} shades, what it ${standing.length ? 'overshadows' : 'would overshadow'}` }] : []),
      ...(LOOK.shaded ? [{ swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${LOOK.own}" fill-opacity="0.1" stroke="${LOOK.own}" stroke-width="0.3" stroke-dasharray="0.5,0.4"/>`, label: 'Land it adds shadow to: a residential lot, heritage item or park' }] : []),
      ...(LOOK.dims ? [{ swatch: `<path d="M0.2,1.2H4.8" stroke="${DIM_INK}" stroke-width="0.16"/><path d="M0.6,1.75L1.4,0.65M3.6,1.75L4.4,0.65" stroke="${DIM_INK}" stroke-width="0.3" stroke-linecap="round"/><path d="M0.2,2.8H4.8" stroke="${DIM_INK}" stroke-width="0.16" stroke-dasharray="1.1 0.7"/>`,
        label: 'Building separation: the distance over its line, what is asked (ADG 3F-1) under it; dashed where it holds only with one face blank' }] : []),
      { swatch: lineLook ? `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="#111111" stroke-width="0.45"/>` : bwSwatch, label: `Buildings round about${planTown.words}${LOOK.numbers === false ? '' : ', each lot with its street number'}; lot boundaries, NSW cadastre` },
      ...planZones,
      ...(s.future.buildings.length ? [{ swatch: KEY.future, label: `Dashed: a neighbour's future, a feasible footprint to ${FUTURE_WORDS[s.future.rule]}` }] : []),
      ...(plan.kerbs.length ? [{ swatch: LOOK.bw || lineLook ? `<path d="M0.4,1.8H4.6" fill="none" stroke="#8c8c8c" stroke-width="0.25"/>` : KEY.kerb, label: 'Kerb line, indicative' }] : []),
  
    ];
  };

  // what each says
  const out = fr.filter((r) => !r.courtyard);
  const good = out.filter((r) => r.average >= h - 1e-9).map((r) => r.dir), poor = out.filter((r) => r.average < 1).map((r) => r.dir);
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  const sepShortN = ps.separation.filter((r) => worseReading(r).status === 'short').length;
  const solarSays = brief([
    `${pctOf(ap.meeting, ap.total)} of its ${fmt(ap.total)} apartments get ${h} hours of sun${unbroken} at mid winter${meets(ap.meeting) ? ', meeting the ADG\'s 70%' : ', short of the ADG\'s 70%'}, and ${pctOf(ap.none, ap.total)} get none${fewNone(ap.none) ? '' : ', over the 15% it allows'}.`,
    good.length || poor.length ? `${good.length ? `Its ${list(good)} ${good.length === 1 ? 'face has' : 'faces have'} ${h} hours or more on average` : ''}${good.length && poor.length ? '; ' : ''}${poor.length ? `${good.length ? 'its' : 'Its'} ${list(poor)} under one` : ''}.` : '',
    f && f.meeting !== ap.meeting ? `Once the neighbours build out, ${pctOf(f.meeting, ap.total)} have the hours.` : '',
  ], 560);
  const shadowSays = brief([
    shadowShort(ps) !== 'none' ? `It adds shadow to ${shadowShort(ps)}.` : 'It adds no shadow to the parks, heritage items or homes round about.',
    sh.shaded.home ? (sh.homes.fallBelow ? `${sh.homes.fallBelow} of the lots ${sh.homes.fallBelow === 1 ? 'is' : 'are'} taken below ${sh.homes.hoursRequired} hours of sun on half ${sh.homes.fallBelow === 1 ? 'its' : 'their'} open ground.` : `No lot is taken below ${sh.homes.hoursRequired} hours of sun on half its open ground.`) : '',
  ], 560);
  // (the floor the plan draws in the building: how it is planned and what it holds)
  const floorSays = ((): string => {
    if (!hasFloors) return '';
    const bars = floorBars(ps.y), ground = Math.min(...bars.map((bb) => bb.from)), low = bars.find((bb) => bb.from === ground)!;
    const fp = floorParts(low);
    return `A typical floor of ${low.from === low.to ? `storey ${low.from}` : `storeys ${low.from}–${low.to}`} is ${low.ell ? 'an L of two wings, the lifts and stairs at its corner' : fp.single ? 'single-loaded, off a gallery' : 'double-loaded, off a corridor'}: about ${fp.n} apartments, ${UNIT_KINDS.filter((u) => fp.beds[u]).map((u) => `${fp.beds[u]} × ${UNIT_SHORT[u]}`).join(', ')}${libFloors && fp.types ? ', planned with the office\'s unit types' : ''}.`;
  })();
  const planSays = brief([
    sepShortN ? `${sepShortN} of the buildings near it ${sepShortN === 1 ? 'stands' : 'stand'} closer than the ADG's separation: the envelope keeps its half to each boundary, so the shortfall is the neighbours' nearness to theirs.` : ps.separation.length ? 'Every building near it stands clear of the ADG\'s separation, or holds it with a blank face.' : 'No building stands within 24 m of it.',
    ps.separationBuiltOut.length ? (ps.separationBuiltOut.some((r) => r.today.status !== 'clear') ? 'Built out, a neighbour\'s footprint would stand closer than the separation.' : 'Built out, the neighbours\' footprints keep the separation from it: they can still develop.') : '',
  ], 560);
  const slug = id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), page = (k: number) => String(k).padStart(2, '0');
  const closing = `Every assumption is on page ${page(last)}.${meshNote(b)}`;
  const sunOn = n + 2 + fl;
  return [
    { id: `${page(n)}_${slug}_${TEST_PAGE.plan.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.plan.title}`, subtitle: subtitleOf(b, s), textHtml: '',
      figureHtml: zFlow(planBlocks) + planFigures, full: true, narrative: planSays, accent: inks().accent, legend: keyOf(PLAN_LOOK, sitePlan, floorOnPlan),
      sources: `${SEPARATION_NOTE} Indicative, for the design to confirm. ${hasFloors ? `Its floors are on page ${page(n + 1)}, its` : 'Its'} shadow is on page ${page(n + 1 + fl)}${homes ? `, its apartments' sun on page ${page(sunOn)}` : ''}. ${closing}` },
    ...(hasFloors ? [{ id: `${page(n + 1)}_${slug}_${TEST_PAGE.floors.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.floors.title}`, subtitle: subtitleOf(b, s), textHtml: '',
      figureHtml: zFlow(floorBlocks) + floorFigures, full: true, narrative: floorSays, accent: inks().accent, legend: floorLegend,
      sources: `${libFloors
        ? `How each plate could be planned with the office's own unit types, read from its unit type sheets: each type at its own size (pressed by no more than ${Math.round((1 - UNIT_FIT.press) * 100)}% or drawn out by ${Math.round((UNIT_FIT.draw - 1) * 100)}% to meet the plate), entered from the corridor or gallery, in the study's mix: the largest at the ends, the smallest by the lifts. Only types that stand between two neighbours are placed. A tier's top storey is cut ${UNIT_CUT_M} m over its floor; the library holds plans, so a height is its kind's: a wall to the cut, joinery to a bench, furniture to a seat.`
        : 'A diagram of how each plate could be planned, after the office\'s feasible footprints (single-loaded 12 m, double-loaded 18 m, 22 m facing east and west), its apartments in the study\'s mix: the largest at the ends, the smallest by the lifts.'} Not a design. Its plan in its neighbourhood is on page ${page(n)}. ${closing}` }] : []),
    process.env.YIELD_SHADOW_PAGE === 'plan'
      ? { id: `${page(n + 1 + fl)}_${slug}_${TEST_PAGE.shadow.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.shadow.title}`, subtitle: subtitleOf(b, s), textHtml: '',
        figureHtml: zFlow(shadowBlocks) + shadowFigures, full: true, narrative: shadowSays, accent: inks().accent, legend: keyOf(SHADE_LOOK, plan, false),
        sources: `${shadowNote(b)} Indicative, for the design to confirm. Its plan and its separations are on page ${page(n)}${homes ? `, its apartments' sun on page ${page(sunOn)}` : ''}. ${closing}` }
      : { id: `${page(n + 1 + fl)}_${slug}_${TEST_PAGE.shadow.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.shadow.title}`, subtitle: subtitleOf(b, s), textHtml: '', full: true, accent: inks().accent, sources: '',
        figureHtml: ((): string => {
          // (the scheme a blue row, its roofs drawn; the open ground round it that it puts in shadow each hour, as a bar against the day's most)
          const row = shadowRowOf(ps.y, slug, { fill: INK.blue.mid, ink: INK.blue.deep, drawn: true });
          const added = hourSuns.map((sun) => { const hr = sh.hours.find((x) => x.clockMin === sun.clockMin); return hr ? SHADE_KINDS.reduce((sum, kd) => sum + hr.added[kd], 0) : 0; }), most = Math.max(1, ...added);
          return shadowHours(s, id, { casters, rows: [row], suns: hourSuns, top: 67,
            strip: (i) => ({ bar: `<div data-shadow-bar="${Math.round((added[i] / most) * 100)}" style="height:2.2mm;background:#e6e6e6"><div style="width:${((added[i] / most) * 100).toFixed(1)}%;height:100%;background:${row.ink}"></div></div>`,
              words: added[i] >= 0.5 ? `puts ${area(added[i])} of open ground round it in shadow` : 'adds no shadow to the open ground round it' }),
            // (what it says under the page's heading, where a page's narrative stands; its measure and its key over the right page)
            band: (scale) => `<div class="abs" data-shadow-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:#8a8a8a;font-family:${tpl().font}">${esc(`Mid winter (21 June), on the hour, AEST. Every building at its recorded height, two storeys where none is recorded; the ground flat, no trees. A roof is shaded at its own height. Indicative. Its plan is on page ${page(n)}; every assumption on page ${page(last)}.`)}</div>`
              + `<div class="abs" data-shadow-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${inks().accent};font-family:${tpl().font}">${esc(shadowSays)}</div>`
              + `<div class="abs" data-shadow-band="1" style="left:${PAGE_X + 2}mm;top:9mm;width:${PAGE_W - 14}mm;display:flex;gap:8mm;align-items:flex-start;font-family:${tpl().font};color:${tpl().ink}">`
              + `<div data-shadow-table="1" style="flex:1;min-width:0">${ytable(criteria, shadowTests, true)}<div style="height:1.6mm"></div>${shadeTable}</div><div style="flex:0 0 72mm">`
              + shadowKey(`<rect x="0.2" y="0.3" width="5.6" height="3" fill="${SHADOW_FLAT.existing}"/>`, 'The other buildings\' shadow at the hour, on the ground and on the roofs')
              + shadowKey(shadowRowSwatch(row, 0), `${standing.length ? 'Its' : 'The scheme\'s'} shadow where nothing else shades; the dashed line, how far it reaches`)
              + shadowKey(`<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${tint(row.ink, 0.1)}" stroke="${row.ink}" stroke-width="0.3"/>`, standing.length ? 'What stands on the site' : 'The scheme')
              + shadowSiteKey(scale) + `</div></div>` });
        })() },
    ...(homes ? [{ id: `${page(sunOn)}_${slug}_${TEST_PAGE.solar.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.solar.title}`, subtitle: subtitleOf(b, s), textHtml: '',
      figureHtml: zFlow(solarBlocks) + solarFigures, full: true, narrative: solarSays, accent: inks().accent, legend: solarLegend,
      sources: `${sunNote(b, s)} Indicative, for a solar access study and the design to confirm. Its plan and its separations are on page ${page(n)}, its shadow on page ${page(n + 1 + fl)}, its views from the sun on page ${page(sunOn + 1)}. ${closing}` },
    { id: `${page(sunOn + 1)}_${slug}_${TEST_PAGE.sunEye.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.sunEye.title}`, subtitle: subtitleOf(b, s), textHtml: '',
      figureHtml: eyeViews + eyeCell, full: true, accent: inks().accent,
      sources: '' }] : []),
  ];
}

/**
 * A shadow diagram's tones, as loriini draws one (its legend's, from the office's own sheets): what stands is grey,
 * the neighbours' lighter and what is on the site darker; a roof is white in a fine line. Every hour laid together
 * is a grey of its own, the hours darkening each other. `zoomOut`: how much more than the site and its shadows a plan
 * shows.
 */
const SHADOW_FLAT = { existing: '#d8d8d8', onSite: '#9e9e9e', roof: '#ffffff', line: '#3c3c3c', layer: '#5e5e64', layerAlpha: 0.15, zoomOut: 1.4 };
/** A row of a shadow diagram that might be built: a scheme's volumes, its roofs, its fill, and the ink of its outline (and of its hatch, where it has one). */
interface ShadowRow { key: string; blocks: Block[]; tiers: { rings: XY[][]; z: number }[]; fill: string; ink: string; hatch?: boolean; /** Its roofs drawn as the building on the site. */ drawn?: boolean }
/**
 * Shadows hour by hour, the whole spread: eight cells under the page's heading, four across and two down, one frame
 * and one scale. Z. 2026-12: "is it possible to do shadow analysis for all scenarios? very similarly like loriini
 * makes?"; then "I changed the idea about shadow analysis. Make the shadows like this", with a sheet of eight plans,
 * 9 am to 3 pm and every hour laid together, "full page like this: the page template will be like in the report,
 * full double page"; then, of a first drawing with the scheme in the site's red and every shadow one tone, "zoom out
 * a little bit there. Don't make our building red", "make our shadow different"; and the office's own sheet from
 * loriini, seven plans of 21 June under a shadow legend: "look at this".
 *
 * So a plan is drawn as that sheet is. What stands is grey: the neighbours' shadow, and darker what is on the site
 * where a diagram keeps it. A row that might be built is blue, laid under the grey, so what shows of it is the
 * ground only it shades; and its whole shadow is outlined, dashed, in its ink, so how far it reaches reads over
 * ground already in shade. Several rows are compared: the larger shadow under the smaller, each but the first
 * hatched in the ink of its outline. Shadows fall on the roofs too: a roof is shaded, at its own height, by a
 * taller neighbour and by a row's storeys over it. A row's own roofs are drawn where it is the page's scheme.
 *
 * The eighth cell is every hour laid together, the darker the longer in shadow. Of one row it is that row's hours
 * laid over each other in its ink; of several, each row's shadow through the day joined: its fill where it adds, and
 * its dashed line round how far it reaches at any hour. What a page says, its measure and its key stand in its
 * heading (`band`), over the plans. (The comparison's legend stood in the first cell, the hours in the seven after:
 * Z. 2026-12, of a path's own page beside it, "this is the better layout placement, but use this graphic and content
 * of the second picture".)
 */
function shadowHours(s: YieldStudy, key: string, o: { casters: { ring: XY[]; h: number }[]; onSite?: { ring: XY[]; h: number }[]; rows: ShadowRow[]; suns: Sun[]; top: number;
  strip: (i: number) => { bar?: string; words: string }; band?: (scale: number) => string; /** How much more than the site and its shadows a plan shows, where it is not SHADOW_FLAT's. */ zoomOut?: number }): string {
  const COLS = 4, CW = (PAGE_X + PAGE_W) / COLS, CH = (PAGE_H - o.top) / 2, STRIP = 13.5, GAP = 2.4;
  const pw = CW - GAP, ph = CH - STRIP - 1;
  const hull = (c: { ring: XY[]; h: number }, sun: Sun, z = 0) => shadowHull(c.ring, c.h - z, sun.altitudeDeg, sun.azimuthDeg, 1);
  const boxOf = (rg: XY[]) => ({ x0: Math.min(...rg.map((q) => q.x)), y0: Math.min(...rg.map((q) => q.y)), x1: Math.max(...rg.map((q) => q.x)), y1: Math.max(...rg.map((q) => q.y)) });
  type Bx = ReturnType<typeof boxOf>;
  const meet = (a: Bx, c: Bx) => a.x0 <= c.x1 && c.x0 <= a.x1 && a.y0 <= c.y1 && c.y0 <= a.y1;
  // each row's shadow on the ground, hour by hour
  const cast = o.rows.map((row) => o.suns.map((sun) => groundShadow(row.blocks, sun)));
  // one frame for the eight: the site and the rows' shadows from 10 am to 2 pm, and as much again round them as
  // `zoomOut` asks (at 9 am and 3 pm a shadow runs off the plan, as the town's do)
  const mid = cast.flatMap((hours) => hours.filter((_, i) => i > 0 && i < hours.length - 1).flatMap((rings) => rings.flat()));
  const reach = [...s.ring, ...(mid.length ? mid : cast.flatMap((hours) => hours.flatMap((rings) => rings.flat())))];
  const bx = boxOf(reach);
  const zoom = o.zoomOut ?? SHADOW_FLAT.zoomOut;
  const scale = [250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000].find((sc) => ((bx.x1 - bx.x0) * 1000 * zoom) / sc <= pw && ((bx.y1 - bx.y0) * 1000 * zoom) / sc <= ph) ?? 5000;
  const mm = 1000 / scale, cx = (bx.x0 + bx.x1) / 2, cy = (bx.y0 + bx.y1) / 2, fx = pw / 2 / mm, fy = ph / 2 / mm;
  const P = (q: XY) => `${(pw / 2 + (q.x - cx) * mm).toFixed(2)},${(ph / 2 - (q.y - cy) * mm).toFixed(2)}`;
  const path = (rg: XY[]) => `M${rg.map(P).join('L')}Z`;
  const frame: Bx = { x0: cx - fx, y0: cy - fy, x1: cx + fx, y1: cy + fy };
  // the roofs a plan shows: the neighbours' in the frame, and what is on the site where the diagram keeps it
  const standing = [...o.casters.map((c) => ({ ...c, site: false })), ...(o.onSite ?? []).map((c) => ({ ...c, site: true }))].map((c) => ({ ...c, box: boxOf(c.ring) }));
  const roofs = standing.filter((c) => meet(c.box, frame));
  const outer = (rings: XY[][]) => rings.filter((rg, i) => rg.length >= 3 && !rings.some((other, j) => j !== i && other.length >= 3 && ringArea(other) > ringArea(rg) && inRing(rg[0], other)));
  const siteLine = `<path data-site="1" d="${path(s.ring)}" fill="none" stroke="${siteLineInk()}" stroke-width="0.6" stroke-dasharray="${siteDash(0.6).join(' ')}" stroke-linejoin="round"/>`;
  const roofTint = (row: ShadowRow) => tint(row.ink, 0.1), roofTintShade = (row: ShadowRow) => mix(tint(row.ink, 0.1), row.ink, 0.32);
  const at = (i: number) => ({ left: (i % COLS) * CW + GAP / 2, top: o.top + Math.floor(i / COLS) * CH });
  const cell = (i: number, hour: number | 'all', inner: string) => `<svg class="abs" data-shadow-hour="${hour}" style="left:${at(i).left.toFixed(2)}mm;top:${at(i).top.toFixed(2)}mm" width="${pw}mm" height="${ph.toFixed(2)}mm" viewBox="0 0 ${pw} ${ph.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}" fill="#ffffff"/>${inner}<rect x="0.06" y="0.06" width="${(pw - 0.12).toFixed(2)}" height="${(ph - 0.12).toFixed(2)}" fill="none" stroke="#c9c9c9" stroke-width="0.12"/></svg>`;
  const strip = (i: number, name: string, bar: string, words: string) => `<div class="abs" data-shadow-strip="${name}" style="left:${at(i).left.toFixed(2)}mm;top:${(at(i).top + ph + 1.4).toFixed(2)}mm;width:${pw}mm;display:flex;justify-content:space-between;align-items:flex-start;gap:4mm;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div style="font-size:13pt;font-weight:700;line-height:1;white-space:nowrap">${esc(name)}</div><div style="flex:0 0 58mm;text-align:right">${bar}<div style="font-size:6.5pt;line-height:1.3;margin-top:1mm;color:#6f6f6f">${esc(words)}</div></div></div>`;
  const hatchOf = (pid: string, ink: string) => `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(45)"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;
  const hoursHtml = o.suns.map((sun, i) => {
    const clipId = `shadow-${key}-${i}`, defs: string[] = [`<clipPath id="${clipId}"><rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}"/></clipPath>`];
    const here = standing.map((c) => { const hl = hull(c, sun); return hl ? { ...c, hl, cast: boxOf(hl) } : null; }).filter((c): c is NonNullable<typeof c> => !!c && meet(c.cast, frame));
    // (the rows as they are laid, the larger shadow under the smaller; each with its hatch, where it has one)
    const laid = o.rows.map((row, ri) => ({ row, ri, rings: cast[ri][i], whole: shadowBeyond(cast[ri][i]).areaSqm, box: cast[ri][i].length ? boxOf(cast[ri][i].flat()) : null })).sort((p0, p1) => p1.whole - p0.whole);
    laid.forEach(({ row, ri }) => { if (row.hatch) defs.push(hatchOf(`${clipId}-h${ri}`, row.ink)); });
    const rowFill = (row: ShadowRow, ri: number, d: string, rule: string) => `<path d="${d}" fill="${row.fill}" fill-rule="${rule}"/>${row.hatch ? `<path d="${d}" fill="url(#${clipId}-h${ri})" fill-rule="${rule}"/>` : ''}`;
    // (a row's shadow at a roof's own height: its storeys over the roof alone cast on it)
    const over = new Map<string, XY[][]>();
    const rowOver = (ri: number, z: number) => {
      const zq = Math.round(z * 2) / 2, k2 = `${ri}:${zq}`;
      if (!over.has(k2)) over.set(k2, groundShadow(o.rows[ri].blocks.filter((bl) => bl.z1 > zq + 0.3).map((bl) => ({ ...bl, z0: Math.max(0, bl.z0 - zq), z1: bl.z1 - zq })), sun));
      return over.get(k2)!;
    };
    // (the shade on a roof at height z: the rows' under what stands', as on the ground. A row's own roof takes its own storeys' shade alone, in `own`)
    const shadeOn = (rings: XY[][], z: number, rid: string, ownRow?: number) => {
      const rb = boxOf(rings.flat());
      const mine = laid.filter(({ ri, box, row }) => (ownRow === undefined || ri === ownRow) && !!box && meet(box, rb) && row.blocks.some((bl) => bl.z1 > z + 0.3)).map(({ row, ri }) => ({ row, ri, rings: rowOver(ri, z) })).filter((x) => x.rings.length);
      const taller = here.filter((c) => c.h > z + 0.3 && !rings.includes(c.ring) && meet(c.cast, rb)).map((c) => ({ c, hl: hull(c, sun, z) })).filter((x): x is { c: (typeof here)[number]; hl: XY[] } => !!x.hl && meet(boxOf(x.hl), rb));
      if (!mine.length && !taller.length) return '';
      defs.push(`<clipPath id="${rid}"><path d="${rings.map(path).join('')}" clip-rule="evenodd"/></clipPath>`);
      const grey = (site: boolean) => { const hs = taller.filter((x) => x.c.site === site).map((x) => x.hl); return hs.length ? `<path d="${hs.map(path).join('')}" fill="${site ? SHADOW_FLAT.onSite : SHADOW_FLAT.existing}" fill-rule="nonzero"/>` : ''; };
      return `<g clip-path="url(#${rid})" data-shadow-on-roof="${ownRow === undefined ? 'town' : ownRow < 0 ? 'site' : 'scheme'}">`
        + mine.map(({ row, ri, rings: rs }) => (ownRow === undefined ? rowFill(row, ri, rs.map(path).join(''), 'evenodd') : `<path d="${rs.map(path).join('')}" fill="${roofTintShade(row)}" fill-rule="evenodd"/>`)).join('')
        + grey(true) + grey(false) + `</g>`;
    };
    const ground = (site: boolean) => { const hs = here.filter((c) => c.site === site).map((c) => c.hl); return hs.length ? `<path data-shadow-ground="${site ? 'on_site' : 'existing'}" d="${hs.map(path).join('')}" fill="${site ? SHADOW_FLAT.onSite : SHADOW_FLAT.existing}" fill-rule="nonzero"/>` : ''; };
    const body = laid.map(({ row, ri, rings }) => (rings.length ? `<g data-shadow-row="${row.key}">${rowFill(row, ri, rings.map(path).join(''), 'evenodd')}</g>` : '')).join('')
      + ground(true) + ground(false)
      // (a roof on the site takes no row's shade: a row stands where it does, and would shade it whole)
      + roofs.map((c, ci) => `<path d="${path(c.ring)}" fill="${SHADOW_FLAT.roof}"/>${shadeOn([c.ring], c.h, `${clipId}-r${ci}`, c.site ? -1 : undefined)}<path data-shadow-roof="1" d="${path(c.ring)}" fill="none" stroke="${SHADOW_FLAT.line}" stroke-width="0.12" stroke-linejoin="round"/>`).join('')
      + o.rows.map((row, ri) => (row.drawn ? row.tiers.map((tr, ti) => `<path data-shadow-scheme="${row.key}" d="${tr.rings.map(path).join('')}" fill="${roofTint(row)}" fill-rule="evenodd"/>${shadeOn(tr.rings, tr.z, `${clipId}-t${ri}-${ti}`, ri)}`
        + `<path d="${tr.rings.map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.35" stroke-linejoin="round"/>`).join('') : '')).join('')
      + laid.map(({ row, rings }) => (rings.length ? `<path data-shadow-reach="${row.key}" d="${outer(rings).map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="1.7,0.9" stroke-linejoin="round"/>` : '')).join('')
      + siteLine;
    const st = o.strip(i);
    return cell(i, i, `<defs>${defs.join('')}</defs><g clip-path="url(#${clipId})">${body}</g>`) + strip(i, clock(sun.clockMin), st.bar ?? '', st.words);
  }).join('');
  // the eighth: every hour laid together
  const lid = `shadow-${key}-all`, hereAt = (sun: Sun) => standing.map((c) => hull(c, sun)).filter((hl): hl is XY[] => !!hl && meet(boxOf(hl), frame));
  const greyLayers = o.suns.map((sun) => `<g data-shadow-layer="existing" opacity="${SHADOW_FLAT.layerAlpha}" style="mix-blend-mode:multiply"><path d="${hereAt(sun).map(path).join('')}" fill="${SHADOW_FLAT.layer}" fill-rule="nonzero"/></g>`).join('');
  const whiteRoofs = roofs.map((c) => `<path d="${path(c.ring)}" fill="${SHADOW_FLAT.roof}" stroke="${SHADOW_FLAT.line}" stroke-width="0.12" stroke-linejoin="round"/>`).join('');
  const frameClip = `<clipPath id="${lid}"><rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}"/></clipPath>`;
  let laidAll: string, allWords: string;
  if (o.rows.length > 1) {
    // (several rows: each one's shadow through the day joined, the larger under the smaller, under the grey of what
    // stands; and its line round how far it reaches at any hour)
    const day = o.rows.map((row, ri) => { const rings = shadeLevels(cast[ri].map((rs) => ({ solid: [], evenOdd: rs })))[0] ?? []; return { row, ri, rings, whole: shadowBeyond(rings).areaSqm }; }).sort((p0, p1) => p1.whole - p0.whole);
    laidAll = `<defs>${frameClip}${day.map(({ row, ri }) => (row.hatch ? hatchOf(`${lid}-h${ri}`, row.ink) : '')).join('')}</defs><g clip-path="url(#${lid})">`
      + day.map(({ row, ri, rings }) => (rings.length ? `<g data-shadow-day="${row.key}"><path d="${rings.map(path).join('')}" fill="${row.fill}" fill-rule="evenodd"/>${row.hatch ? `<path d="${rings.map(path).join('')}" fill="url(#${lid}-h${ri})" fill-rule="evenodd"/>` : ''}</g>` : '')).join('')
      + greyLayers + whiteRoofs
      + day.map(({ row, rings }) => (rings.length ? `<path data-shadow-reach="${row.key}" d="${outer(rings).map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="1.7,0.9" stroke-linejoin="round"/>` : '')).join('')
      + siteLine + `</g>`;
    allWords = 'every hour laid together: the darker, the more hours; a line, how far a path\'s shadow reaches through the day';
  } else {
    laidAll = `<defs>${frameClip}</defs><g clip-path="url(#${lid})">`
      + o.suns.map((_, i) => o.rows.map((row, ri) => (cast[ri][i].length ? `<g data-shadow-layer="${row.key}" opacity="${SHADOW_FLAT.layerAlpha}" style="mix-blend-mode:multiply"><path d="${cast[ri][i].map(path).join('')}" fill="${row.ink}" fill-rule="evenodd"/></g>` : '')).join('')).join('')
      + greyLayers + whiteRoofs
      + o.rows.map((row) => (row.drawn ? row.tiers.map((tr) => `<path d="${tr.rings.map(path).join('')}" fill="${roofTint(row)}" fill-rule="evenodd" stroke="${row.ink}" stroke-width="0.35" stroke-linejoin="round"/>`).join('') : '')).join('') + siteLine + `</g>`;
    allWords = 'every hour laid together: the darker, the more hours';
  }
  const ramp = `<div style="display:flex;height:2.2mm">${o.suns.map((_, i) => `<div style="flex:1;background:${mix('#ffffff', SHADOW_FLAT.layer, 1 - (1 - SHADOW_FLAT.layerAlpha) ** (i + 1))}"></div>`).join('')}</div>`;
  const lastHtml = cell(o.suns.length, 'all', laidAll) + strip(o.suns.length, `${clock(o.suns[0].clockMin)} – ${clock(o.suns[o.suns.length - 1].clockMin)}`, ramp, allWords);
  return (o.band ? o.band(scale) : '') + hoursHtml + lastHtml;
}
/** A swatch of a shadow diagram's key, 6 × 3.6, and a row of it. */
const shadowKey = (sw: string, words: string) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.4mm"><svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none">${sw}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.3;padding-top:0.3mm">${esc(words)}</span></div>`;
const shadowRowSwatch = (row: ShadowRow, i: number) => `${row.hatch ? `<defs><pattern id="legend-hatch-${row.key}-${i}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(45)"><path d="M0.75,0V1.5" fill="none" stroke="${row.ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern></defs>` : ''}`
  + `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${row.fill}"/>${row.hatch ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="url(#legend-hatch-${row.key}-${i})"/>` : ''}<rect data-shadow-key="${row.key}" x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="1.2,0.7"/>`;
const shadowGreyKeys = (onSite: boolean) => shadowKey(`<rect x="0.2" y="0.3" width="5.6" height="3" fill="${SHADOW_FLAT.existing}"/>`, 'Existing neighbouring buildings')
  + (onSite ? shadowKey(`<rect x="0.2" y="0.3" width="5.6" height="3" fill="${SHADOW_FLAT.onSite}"/>`, 'Existing structures within the site') : '');
const shadowSiteKey = (scale: number) => shadowKey(`<rect x="0.4" y="0.5" width="5.2" height="2.6" fill="none" stroke="${siteLineInk()}" stroke-width="0.4" stroke-dasharray="1.3 0.4 0.35 0.4"/>`, `The site · plans 1:${fmt(scale).replace(',', ' ')}, north up`);
/** A scheme as a row of a shadow diagram: its volumes and its roofs. */
const shadowRowOf = (y: YieldResult, key: string, look: { fill: string; ink: string; hatch?: boolean; drawn?: boolean }): ShadowRow => ({ key, blocks: schemeBlocks(y), ...look,
  tiers: y.tiers.filter((tr) => Math.min(tr.to, y.storeys) >= tr.from && tr.plate.some((rg) => rg.length >= 3)).map((tr) => ({ rings: tr.plate, z: storeyZ(y).top(Math.min(tr.to, y.storeys)) })) });

/**
 * Every path's shadow on one spread, as the office's shadow sheet from loriini compares its envelopes (Z. 2026-12:
 * "is it possible to do shadow analysis for all scenarios? very similarly like loriini makes?"; and that sheet, "look
 * at this": seven plans of 21 June under a shadow legend, existing neighbouring buildings and an envelope a row).
 * What stands is grey and adds up: the neighbouring buildings, and darker what is on the site where the neighbours
 * cast nothing. What might be built is compared: each path's envelope cast against everything standing and against
 * no other path, the smaller of two shadows laid over the larger, and outlined, dashed, by its whole shadow. The
 * path within the controls is the blue row, solid; the others are paler and hatched in the colours the hours of sun
 * are drawn in. The page is laid out as a path's own shadow page is: what it says under the heading, the ground each
 * path adds shadow to at 9 am, 12 pm and 3 pm and the shadow legend over the right page, and eight plans under them,
 * 9 am to 3 pm and the day laid together.
 */
function shadowAnalysisSlide(b: YieldBundle, s0: YieldStudy, entries: { p: Path; page: number; test?: { p: Path; ps: PathSun } }[], n: number, last: number): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const pts = b.siteRing.slice(0, -1);
  const lat = pts.reduce((sum, q) => sum + q[1], 0) / pts.length, lon = pts.reduce((sum, q) => sum + q[0], 0) / pts.length;
  const suns = winterSun(lat, lon, [9, 10, 11, 12, 13, 14, 15].map((hr) => hr * 60));
  const page = (k: number) => String(k).padStart(2, '0');
  const casters = b.context.map((cb) => ({ ring: (cb.rings[0] ?? []).map(([x, yy]) => s.toLocal(x, yy)), h: cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M })).filter((c) => c.ring.length >= 3);
  const onSite = standingOf(b, s).flatMap((e) => e.rings.map((ring) => ({ ring, h: e.heightM ?? (e.storeys ? e.storeys * 3.1 : UNKNOWN_HEIGHT_M) })));
  // the paths compared: the one within the controls the blue row, the others in the colours of the hours of sun
  const compared = entries.filter((e) => e.test && e.p.sc.id !== 'standsToday').map((e) => ({ id: e.p.sc.id, page: e.page, y: e.test!.ps.y }));
  const lead = compared.find((c) => c.id === 'withinControls') ?? compared[0];
  const bands = sunBands(), others = [bands[3].fill, bands[5].fill, bands[6].fill, '#8590EE'];
  let taken = 0;
  const rows = compared.map((c) => ({ ...c, row: shadowRowOf(c.y, c.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), c === lead ? { fill: INK.blue.mid, ink: INK.blue.deep } : { fill: INK.blue.light, ink: others[taken++ % others.length], hatch: true }) }));
  // the ground each adds shadow to, on the hour: a path's against everything standing, what is on the site against the neighbours
  const at = [0, 3, 6].filter((i) => i < suns.length);
  const hull = (c: { ring: XY[]; h: number }, sun: Sun) => shadowHull(c.ring, c.h, sun.altitudeDeg, sun.azimuthDeg, 1);
  const hullsOf = (cs: { ring: XY[]; h: number }[], sun: Sun) => cs.map((c) => hull(c, sun)).filter((hl): hl is XY[] => !!hl);
  const adds = at.map((i) => { const existing = hullsOf(casters, suns[i]), site = hullsOf(onSite, suns[i]);
    return { sun: suns[i], site: site.length ? shadowBeyond(site, existing).areaSqm : 0, rows: rows.map((r) => shadowBeyond(groundShadow(r.row.blocks, suns[i]), [...existing, ...site]).areaSqm) }; });
  const chip = (ink: string) => `<span style="display:inline-block;width:2.2mm;height:2.2mm;background:${ink};margin-right:1.6mm;vertical-align:-0.2mm"></span>`;
  const said = (v: number) => esc(v >= 0.5 ? area(v) : 'none');
  const addsTable = ytable([{ head: 'Adds shadow to', w: '34mm' }, ...adds.map((a) => ({ head: clock(a.sun.clockMin), r: true }))], [
    ...(onSite.length ? [{ cells: [`${chip(SHADOW_FLAT.onSite)}what stands on the site`, ...adds.map((a) => said(a.site))] }] : []),
    ...rows.map((r, ri) => ({ cells: [`${chip(r.row.ink)}${esc(TEST_NAME[r.id])}`, ...adds.map((a) => said(a.rows[ri]))] })),
  ], true);
  const storeysOf = (y: YieldResult) => `${y.storeys} ${y.storeys === 1 ? 'storey' : 'storeys'}, ${m1(y.heightM)}`;
  // what the page says: the path that adds the most, and the one that adds the least, each at its worst of the three hours
  const worst = rows.map((r, ri) => adds.reduce((best, ad) => (ad.rows[ri] > best.sqm ? { sqm: ad.rows[ri], at: ad.sun.clockMin } : best), { sqm: 0, at: adds[0]?.sun.clockMin ?? 0 })).map((w, ri) => ({ ...w, name: TEST_NAME[rows[ri].id] }))
    .sort((p0, p1) => p1.sqm - p0.sqm);
  const most = worst[0], least = worst[worst.length - 1];
  const says = !most || most.sqm < 0.5 ? 'No path adds shadow, at 9 am, 12 pm or 3 pm, to ground that nothing standing already shades.'
    : `Of the ${worst.length} paths, ${most.name.toLowerCase()} adds the most shadow to ground nothing standing shades: ${area(most.sqm)} at ${clock(most.at)}. ${least.name} adds the least: ${least.sqm >= 0.5 ? `${area(least.sqm)} at ${clock(least.at)}` : 'none'}.`;
  const note = `Read as a shadow diagram is lodged: grey is what stands; a path's colour is the ground only it shades; its dashed line, how far its whole shadow reaches; the smaller of two shadows lies over the larger. Mid winter, on the hour, AEST; recorded heights, two storeys where none is recorded; the ground flat, no trees; a roof is shaded at its own height. Indicative. Every assumption is on page ${page(last)}.`;
  // (the tallest path's shadow sets the frame, so less is added round it than round one path's own)
  const figureHtml = shadowHours(s, 'all', { casters, onSite, rows: rows.map((r) => r.row), suns, top: 67, zoomOut: 1.15,
    strip: (i) => ({ words: `sun at ${Math.round(suns[i].azimuthDeg)}°, ${Math.round(suns[i].altitudeDeg)}° up` }),
    band: (scale) => `<div class="abs" data-shadow-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:#8a8a8a;font-family:${tpl().font}">${esc(note)}</div>`
      + `<div class="abs" data-shadow-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${inks().accent};font-family:${tpl().font}">${esc(says)}</div>`
      + `<div class="abs" data-shadow-band="1" style="left:${PAGE_X + 2}mm;top:9mm;width:${PAGE_W - 14}mm;display:flex;gap:8mm;align-items:flex-start;font-family:${tpl().font};color:${tpl().ink}">`
      + `<div data-shadow-adds="1" style="flex:1;min-width:0">${addsTable}<div style="font-size:6pt;line-height:1.35;margin-top:1.8mm;color:#8a8a8a">The ground, m², each shades on 21 June that nothing standing shades: a path's against the neighbours and what is on the site today.</div></div>`
      + `<div data-shadow-legend="1" style="flex:0 0 78mm"><div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Shadow legend</div>`
      + shadowGreyKeys(onSite.length > 0)
      + rows.map((r, i) => shadowKey(shadowRowSwatch(r.row, i), `${TEST_NAME[r.id]}: envelope, ${storeysOf(r.y)} · page ${page(r.page)}`)).join('')
      + shadowSiteKey(scale) + `</div></div>` });
  return { id: `${page(n)}_shadow_analysis`, title: 'Shadow analysis: every path', subtitle: subtitleOf(b, s), textHtml: '', figureHtml, full: true, accent: inks().accent, sources: '' };
}

/** How the separations were read, for a compliance spread's sources line. */
const SEPARATION_NOTE = 'Separation is the least distance in plan from each built tier to each building within 24 m, in the band of storeys they share, against ADG 3F-1: 12, 18 and 24 m between habitable rooms, 9, 13.5 and 18 m where one face is blank; a building across a street is left to the street and the DCP, and a neighbour\'s storeys are its height at 3.1 m.';

const COUNT_WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** What stands today: the building or buildings on the site, set against the paths. */
function standingSlide(b: YieldBundle, s0: YieldStudy, paths: Path[], n: number, planOn?: number): Slide {
  const floorsToo = false;
  const A = b.siteAreaSqm ?? 0, c = b.controls;
  // (what stands today, among the town as it stands: no future round it)
  const s = studyFor(b, s0, 'standsToday');
  const ex = existingSummary(b.existing ?? [])!;
  const standing = standingOf(b, s);
  const floor = standsFloor(s, ex);
  const figs = zFigures([
    ['buildings on the site', fmt(ex.count)],
    ['storeys · height', ex.storeys ? `~${ex.storeys}${ex.heightM ? ` · ${m1(Math.round(ex.heightM * 10) / 10)}` : ''}` : 'not recorded'],
    ['footprint', area(ex.footprintSqm)],
  ], [
    ['gross building area', ex.gbaSqm ? `≈ ${area(ex.gbaSqm)}` : 'not known without a height'],
    floor && !floor.gba ? ['floor area · on the site', `≈ ${area(floor.sqm)}${A ? ` · ≈ ${ratio(floor.sqm, A)}` : ''}`] : ['on the site', ex.gbaSqm && A ? about(ex.gbaSqm, A) : '—'],
    ['the LEP permits', c.fsr ? `${c.fsr.toFixed(2)}:1${A ? ` · ${area(c.fsr * A)}` : ''}` : 'no FSR mapped'],
  ], 9.6);
  const blocks = [zBlock('What stands', figs), ...pathBars(b, s, paths)];
  const fromMeshes = standingFromMeshes(b);
  const figures = schemeFigures(b, s, { standing }, 'standing', standing.length ? `at its ${fromMeshes.height ? 'height read from the 3D meshes' : 'recorded height'}, among the neighbours` : 'no outline of what stands in this bundle', 'What stands');
  const others = paths.filter((p) => p.y && p.sc.id !== 'rebuiltAsStands');
  const best = Math.max(...others.map((p) => p.y!.gba), 0);
  // the path that holds the most, to set what stands against: by name, and never "0 m²" where the LEP's own gives none
  const top = [...others].sort((p, q) => q.y!.gfa - p.y!.gfa)[0];
  const narrative = brief([
    `${ex.count === 1 ? 'A building' : `${COUNT_WORD[ex.count] ?? ex.count} buildings`} of ${ex.storeys ? `about ${ex.storeys} storeys` : 'unrecorded height'} ${ex.count === 1 ? 'stands' : 'stand'} on the site today, ${area(ex.footprintSqm)} on the ground${ex.gbaSqm ? (floor && !floor.gba
      ? ` and about ${area(ex.gbaSqm)} of gross building area: about ${area(floor.sqm)} of floor area${A ? `, ≈ ${ratio(floor.sqm, A)}` : ''}`
      : ` and about ${area(ex.gbaSqm)} of floor${A ? `, ${about(ex.gbaSqm, A)}` : ''}`) : ''}${c.fsr ? ` against the LEP's ${c.fsr.toFixed(2)}:1` : ''}.`,
    s.noScheme ? `The controls give no scheme to set it against${s.noScheme === 'noHeight' ? ': the LEP maps no envelope here' : ''}.`
    : ex.gbaSqm && ex.gbaSqm > best
      ? `It is over today's controls: they have tightened since it was built, and redevelopment within them would cut the floor area.${s.retained ? ' The bulk need not be given up: kept, or rebuilt to its own envelope, it is the next spread\'s path.' : ' Its value is in what stands.'}`
      : top?.y?.gfa && floor ? `${SCENARIO_TITLE[top.sc.id]} would hold ${area(top.y.gfa)}, ${(top.y.gfa / floor.sqm).toFixed(1)} times what stands${floor.gba ? ' (its gross building area)' : ''}.` : '',
  ]);
  return { id: `${String(n).padStart(2, '0')}_stands_today`, title: 'Stands today', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + figures.html, full: true,
    narrative, accent: inks().accent, legend: schemeLegend(b, s, undefined, standing.length > 0, figures.kerbs),
    sources: `What stands is read from ${fromMeshes.traced
      ? `Google's Photorealistic 3D Tiles (${meshCredits(b)}), its footprint traced and its height read from the meshes where the footprint sources (${footprintSources(b)}) had no building on the lot`
      : `the recorded footprint${ex.count === 1 ? '' : 's'} (${footprintSources(b)})${fromMeshes.height ? ` and, the sources having no height, its height from Google's Photorealistic 3D Tiles (${meshCredits(b)})` : ' and heights'}`}, its floor area each footprint by its storeys${fromMeshes.height && !(b.existing ?? []).some((e) => e.storeys) ? `, the height at ${m1(ex.storeyM)} a storey${(b.existing ?? []).some((e) => e.kind) ? ` (the source calls it ${(b.existing ?? []).map((e) => e.kind).filter(Boolean).join(', ')})` : ', an apartment\'s, the source not saying what it is'}` : ''}: indicative, not a survey.${b.mesh?.heights ? ` The neighbours' heights the sources lacked are from the same meshes.` : ''}${planOn ? ` Its plan and its separations are on page ${String(planOn).padStart(2, '0')}${floorsToo ? `, its floors on page ${String(planOn + 1).padStart(2, '0')}` : ''}, its shadow on page ${String(planOn + (floorsToo ? 2 : 1)).padStart(2, '0')}.` : ''}` };
}

/** The last spread: the assumptions on the left, the controls table in full on the right. */
function controlsSlide(b: YieldBundle, s: YieldStudy, n: number): Slide {
  const y = s.base, a = y.assumptions;
  const apartments = y.archetype === 'residential' || y.archetype === 'mixed';
  const pc = (v: number) => `${fmt(v * 100, (v * 100) % 1 ? 1 : 0)}%`;
  const EFFICIENCIES = ['residentialEfficiency', 'commercialEfficiency', 'retailEfficiency', 'nsaRatio', 'commercialNlaRatio', 'retailNlaRatio'] as const;
  const officeEfficiencies = EFFICIENCIES.every((k) => a[k] === DEFAULT_ASSUMPTIONS[k]);
  const officeMix = UNIT_KINDS.every((k) => a.mix[k] === DEFAULT_ASSUMPTIONS.mix[k] && a.sizes[k] === DEFAULT_ASSUMPTIONS.sizes[k]);
  const rows = [
    { label: 'floor to floor', value: `${y.archetype === 'mixed' ? `${a.groundRetailF2F} m retail ground floor, ` : ''}${y.archetype === 'commercial' ? `${a.commercialF2F} m commercial` : `${a.residentialF2F} m residential`}` },
    { label: 'roof and plant', value: `${a.roofAllowance} m kept under the height of building` },
    { label: 'efficiency', value: apartments
      ? `GFA ${pc(a.residentialEfficiency)} of GBA residential${y.archetype === 'mixed' ? `, ${pc(a.retailEfficiency)} retail` : ''}; NSA ${pc(a.nsaRatio)} of residential GFA${y.archetype === 'mixed' ? `, retail NLA ${pc(a.retailNlaRatio)}` : ''}`
      : `GFA ${pc(a.commercialEfficiency)} of GBA; NLA ${pc(a.commercialNlaRatio)} of GFA`, note: officeEfficiencies ? 'the office\'s feasibility template' : 'from yield_assumptions.json' },
    ...(apartments ? [
      { label: 'mix', value: `${inMix(y).map((k) => `${pc(a.mix[k])} ${UNIT_SHORT[k]} at ${fmt(a.sizes[k])} m²`).join(', ')}`, note: officeMix ? 'the office\'s feasibility template' : 'from yield_assumptions.json' },
      { label: 'plates', value: `held to ${m1(a.maxDepth)} deep; towers to ${area(a.towerPlateMax)} GBA` },
    ] : []),
    { label: 'parking rates', value: s.parkingSet === 'custom' ? 'from yield_assumptions.json' : PARKING_RATES[s.parkingSet].basis },
    ...(apartments && !s.noScheme ? [{ label: 'sun', value: `21 June, 9 am – 3 pm, by the quarter hour; ${sunRule(b).hours} hours asked of 70% (${sunRule(b).where}); an apartment's sun on a metre of its facade 1 m above its floor, the apartments shared along each storey's facade; the neighbours' open ground held to half in sun for ${sunRule(b).neighbourHours} hours`, note: sunRule(b).custom ? 'from yield_assumptions.json' : 'ADG 4A-1' }] : []),
    { label: 'nearest station', value: b.station ? `${titleWords(b.station.name)}, ${fmt(b.station.distanceM)} m` : 'none within 1.2 km' },
    { label: 'affordable housing bonus', value: `${Math.round(a.affordableBonus * 100)}% more height and FSR for 15% affordable housing` },
    { label: 'neighbours\' futures', value: `on each lot round the site that may redevelop (zoned for flats, with a height of building), or lots joined where one is too narrow or too small to build alone, up to six, the largest feasible footprint its envelope holds: 22 m deep with its long faces east and west, 18 m double-loaded, 12 m single-loaded, 45 m long at most; 6 m off the street, the ADG's half separation off the rest; to its height limit, at 3.1 m a storey, and its ratio, by the same rule as the path it is drawn round: its LEP's round a path within the controls; 30% over both round the affordable bonus; the Housing SEPP's low and mid-rise chapter's round that path (a flat building of 9.5 m and 0.8:1 on 500 m² in R1 and R2; 22 m and 2.2:1 to six storeys within 400 m of the centre, 17.5 m and 1.5:1 to four beyond, in R3 and R4); its TOD controls' round that one (22 m, 24 m for shop-top housing, and 2.5:1); its height with no ratio round the envelope filled to its height; none round what stands today. ${futureCounts(b, s)}${b.capacity ? `; ${fmt(s.future.held)} held as the capacity study reads them (a strata scheme, a heritage item, a site developed since ${b.capacity.since}; a site under ${fmt(b.capacity.smallSite)} m² is not held, and is joined)` : ''}`,
      note: b.capacity?.overridden ? `${fmt(b.capacity.overridden)} marks from capacity_overrides.json` : 'the office\'s building envelope assumptions' },
  ];
  // The table, its site and summary sections left to the first spread.
  const table: string[] = [];
  let skip = false;
  for (const r of yieldRows(b, s)) {
    if (r.section) { skip = r.label === 'SITE INFO' || r.label === 'PROJECT SUMMARY'; if (!skip) table.push(`<tr class="sec"><td colspan="4">${esc(r.label ?? '')}</td></tr>`); continue; }
    if (skip) continue;
    if (r.head) { table.push('<tr class="hd"><td></td><td>Controls</td><td>Proposed</td><td></td></tr>'); continue; }
    const cell = (v?: string[]) => (v ?? []).filter(Boolean).map((t) => `<div>${esc(m2(t))}</div>`).join('');
    table.push(`<tr><td class="l">${esc(r.label ?? '')}</td><td${r.proposed ? '' : ' colspan="2"'}>${cell(r.controls)}</td>${r.proposed ? `<td>${cell(r.proposed)}</td>` : ''}<td>${okMark(r.ok)}</td></tr>`);
  }
  const right = `<div class="abs" data-fit style="left:${RX}mm;top:${RTOP}mm;width:${RW}mm;height:${RFOOT - RTOP}mm;overflow:hidden"><div class="ytw"><table class="yt yc"><colgroup><col style="width:42mm"><col><col><col style="width:5mm"></colgroup><tbody>${table.join('')}</tbody></table></div></div>`;
  return { id: `${String(n).padStart(2, '0')}_controls_and_assumptions`, title: 'Controls and assumptions', subtitle: subtitleOf(b, s), textHtml: '',
    figureHtml: zFlow([zBlock('The assumptions', zTable(rows))]) + right, full: true, accent: inks().accent,
    narrative: s.noScheme || s.base.archetype === 'none'
      ? 'Every figure rests on these assumptions. Each can be changed in yield_assumptions.json beside the output, and the study drawn again. The table sets out the controls at the site; with no scheme drawn within them, none is set against them.'
      : 'Every figure rests on these assumptions. Each can be changed in yield_assumptions.json beside the output, and the study drawn again. The table sets the scheme within the controls against each control.',
    sources: `Controls from the NSW ePlanning layers at the site; the Apartment Design Guide; the Housing SEPP 2021. ${NOT_A_DESIGN.replace(/^A feasibility study, not a design: [^;]+; /, '')}` };
}

/** The planning yield as a deck: the A3 spreads of the site report, in one of the maps' styles (the active template's where unnamed). */
export function renderYieldDeck(b: YieldBundle, meta: SheetMeta, opts: DeckRenderOptions = {}): DeckHtml {
  return withTemplate(templateFor('yield', opts.theme ?? tpl().id), () => drawYieldDeck(b, meta));
}

function drawYieldDeck(b: YieldBundle, _meta: SheetMeta): DeckHtml {
  const s = yieldStudy(b);
  const paths = pathsOf(b, s);
  const slides: Slide[] = [overviewSlide(b, s, paths)];
  if (b.land?.length) slides.push(landSlide(b, s));
  // each path's spread, and straight after it the pages it is tested on (its plan and its separations, its shadow,
  // then its solar access and its views from the sun where it holds apartments to test); the controls and assumptions last
  const order = deckOrder(b, s, paths);
  let first = true;
  for (const { p, page, test } of order.paths) {
    const planOn = test ? page + 1 : undefined;
    slides.push(p.y ? schemeSlide(b, s, p, slides.length + 1, order.last, planOn, !!test && hasFloorsOf(p.sc.id, test.ps)) : standingSlide(b, s, paths, slides.length + 1, planOn));
    if (test) { slides.push(...complianceSheets(b, s, test, slides.length + 1, order.last, first)); first = false; }
  }
  if (order.analysis) slides.push(shadowAnalysisSlide(b, s, order.paths, slides.length + 1, order.last));
  slides.push(controlsSlide(b, s, slides.length + 1));
  const cover = yieldCover(b, slides);
  const shell = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(b.siteAddress)} — ${title}</title>
<style>
${deckCss()}${YIELD_CSS}</style></head>
<body>${body}</body></html>`;
  const html = shell('PLANNING YIELD', `${coverPage(cover)}\n${slides.map((sl, i) => atlasPage(sl, i)).join('\n')}`);
  // the booklet's own cover, cut in two down the fold: it stands in for the deck's first page (src/render/booklet.ts)
  return { html, slides, booklet: { html: shell('PLANNING YIELD BOOKLET SPREADS', bookletCover(cover)), spreads: [0] } };
}

/** The yield's cover: its name, the site with its lot and zone, the place's trees as the picture, the contents and the small print. */
function yieldCover(b: YieldBundle, slides: Slide[]): Cover {
  const A = b.siteAreaSqm ?? 0, c = b.controls;
  const ring = b.siteRing, centre = { lon: ring.reduce((t, p) => t + p[0], 0) / Math.max(1, ring.length), lat: ring.reduce((t, p) => t + p[1], 0) / Math.max(1, ring.length) };
  return {
    deck: 'Planning yield',
    site: coverSite(b.siteAddress),
    details: [
      [b.lotDescription && b.lotDescription !== '—' ? b.lotDescription : '', A ? area(A) : ''].filter(Boolean).join(' · '),
      c.zoneCode ? `${c.zoneCode}${c.zonePurpose ? ` ${c.zonePurpose}` : ''}` : '',
    ].filter(Boolean),
    contents: slides.map((sl, i) => ({ n: String(i + 1).padStart(2, '0'), title: sl.title })),
    note: NOT_A_DESIGN,
    credit: coverCredit(b.generatedAt),
    picture: coverCellsFromTrees(b.trees ?? [], centre),
  };
}

/** The yield's tables, in the atlas pages' type: 6 pt grey heads, 7.5 pt rows, hairlines. */
const YIELD_CSS = `
  .slide.atlas table.yt { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 7.5pt; }
  .slide.atlas table.yt.yf { table-layout: fixed; }
  .slide.atlas .ytw { font-size: 7.5pt; }
  .slide.atlas .ytw table.yt { font-size: 1em; }
  .slide.atlas table.yt th { font-size: 0.8em; line-height: 1.4; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 400; color: #878787; text-align: left; padding: 1.2mm 1.4mm 0.7mm 0; vertical-align: bottom; white-space: nowrap; }
  .slide.atlas table.yt td { line-height: 1.3; padding: 0.75mm 1.4mm 0.85mm 0; border-bottom: 0.18mm solid #878787; vertical-align: top; }
  .slide.atlas table.yt tbody tr:last-child td { border-bottom-color: transparent; }
  .slide.atlas table.yt .r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .slide.atlas table.yt th:last-child, .slide.atlas table.yt td:last-child { padding-right: 0; }
  .slide.atlas table.yt tr.tot td { font-weight: 700; }
  /* a row's note: small print across the table under it, the hairline under the note, not between the two */
  .slide.atlas table.yt tr.noted td { border-bottom-color: transparent; padding-bottom: 0; }
  .slide.atlas table.yt tr.yn td { font-size: 0.8em; line-height: 1.25; color: #878787; padding: 0 0 0.6mm; }
  .slide.atlas table.yt tbody tr.noted:last-child td { border-bottom-color: transparent; }
  .slide.atlas table.yt tr.hi td { font-weight: 700; }
  .slide.atlas table.yt tr.dim td { color: #878787; }
  .slide.atlas table.yt svg.mk { display: block; margin-top: 0.15mm; }
  .slide.atlas table.yt svg.mk.in { display: inline-block; vertical-align: -0.45mm; margin: 0 0 0 0.8mm; }
  .slide.atlas table.yc td.l { font-size: 0.8em; letter-spacing: 0.09em; text-transform: uppercase; padding-top: 1.1mm; }
  .slide.atlas table.yc tr.sec td { font-size: 1.33em; line-height: 1.15; padding: 4mm 0 1mm; border-bottom: 0.18mm solid #000000; }
  .slide.atlas table.yc tr:first-child td { padding-top: 0.6mm; }
  .slide.atlas table.yc tr.hd td { font-size: 0.8em; letter-spacing: 0.09em; text-transform: uppercase; color: #878787; padding: 1mm 1.4mm 0.6mm 0; }
  .slide.atlas .ytier { display: inline-block; width: 3.4mm; height: 3.4mm; border-radius: 1.7mm; border: 0.25mm solid ${ENVELOPE}; color: ${ENVELOPE}; font-size: 6pt; line-height: 2.95mm; text-align: center; font-weight: 700; box-sizing: border-box; }
  .slide.atlas .ynote { font-size: 8pt; line-height: 3.4mm; padding-top: 1.5mm; }
  .slide.atlas .zh span.zn { left: auto; right: 0; top: 1.4mm; font-size: 6pt; letter-spacing: 0.09em; text-transform: uppercase; color: #878787; }
`;

// ---- the open formats -------------------------------------------------------------

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The table as CSV: section, item, controls, proposed, compliance. */
export function yieldCsv(b: YieldBundle): string {
  const s = yieldStudy(b);
  const lines = [['SECTION', 'ITEM', 'CONTROLS', 'PROPOSED', 'COMPLIANCE'].join(',')];
  let section = '';
  for (const r of yieldRows(b, s)) {
    if (r.section) { section = r.label ?? ''; continue; }
    if (r.head) continue;
    lines.push([section, r.label ?? '', (r.controls ?? []).filter(Boolean).join(' '), (r.proposed ?? []).filter(Boolean).join(' '),
      r.ok === true ? 'yes' : r.ok === false ? 'no' : r.ok === null ? 'to design' : ''].map(csvCell).join(','));
  }
  for (const sc of scenarioRows(b, s)) {
    const figures = [sc.storeys && `${sc.storeys} storeys`, sc.heightM && m1(sc.heightM), sc.gfa, sc.fsr && `FSR ${sc.fsr}`,
      sc.units && `${sc.units} units`, sc.parking && `${sc.parking} spaces`, sc.sun && `${sc.sun} of units with ${sunRule(b).hours} h mid-winter sun`].filter(Boolean).join(', ');
    lines.push(['SCENARIOS', sc.label, sc.note, figures,
      sc.ok === true ? 'yes' : sc.ok === false ? 'no' : sc.ok === null ? 'to confirm' : ''].map(csvCell).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** The study as JSON: the table, and the numbers behind it, with the outlines left out. */
export function yieldJson(b: YieldBundle): string {
  const s = yieldStudy(b);
  const strip = (y?: YieldResult) => y && { ...y, tiers: y.tiers.map(({ envelope: _e, plate: _p, ...t }) => t) };
  return JSON.stringify({
    address: b.address, siteAddress: b.siteAddress, lotDescription: b.lotDescription, siteAreaSqm: b.siteAreaSqm,
    siteAreaSource: 'NSW cadastre (confirm against survey)', planningControls: b.controls, groundRL: b.groundRL,
    station: b.station, cbd: b.cbd, policyAtSite: b.policyAtSite, frontages: s.frontageLengths, heightLimit: s.hob,
    parkingRates: s.parkingSet, standsToday: existingSummary(b.existing ?? []) && { ...existingSummary(b.existing ?? []), ...standingFromMeshes(b).height ? { heightFrom: 'Google Photorealistic 3D Tiles' } : {} },
    zones: b.zones, heightsFromMeshes: b.mesh,
    study: strip(s.base), affordableHousingBonus: strip(s.bonus), envelopeToHeight: strip(s.max), rebuiltAsStands: strip(s.retained),
    lowMidRiseHousing: s.lmrY && { ...strip(s.lmrY), reading: s.lmr, massing: 'the envelope, one volume' },
    reshapedToComply: s.reshaped && { ...strip(s.reshaped.y), complies: s.reshaped.complies, layout: s.reshaped.layout, layoutsRead: s.reshaped.tried, layoutsFound: s.reshaped.candidates,
      buildings: s.reshaped.buildings.map(({ ring: _r, ...bd }) => bd) },
    transportOrientedDevelopment: s.tod && { ...s.tod, alternative: s.tod.alternative && { ...s.tod.alternative, lga: undefined }, sentence: todSentence(s.tod), scheme: strip(s.todY) },
    scenarios: scenarioRows(b, s),
    // each path's sun: its apartments' hours, one by one, and the shadow it adds, hour by hour (no outlines)
    sun: { rule: sunRule(b), paths: Object.fromEntries((['standsToday', 'rebuiltAsStands', 'withinControls', 'reshaped', 'tod', 'lowMidRise', 'affordableBonus', 'envelopeToHeight'] as Scenario['id'][]).flatMap((id) => {
      const p = pathSun(b, s, id);
      return p ? [[id, {
        apartments: p.apartments && { total: p.apartments.total, meeting: p.apartments.meeting, none: p.apartments.none, future: p.apartments.future, hours: p.apartments.units.map((u) => ({ storey: u.storey, hours: u.hours, hoursFuture: u.hoursFuture })) },
        shadow: p.shadow, measured: p.measured,
        separation: p.separation.map((r) => ({ name: r.name, today: { storeys: r.today.band.storeys, distanceM: Math.round(r.today.distanceM * 10) / 10, betweenM: r.today.band.between, blankM: r.today.band.blank, status: r.today.status },
          ...(r.future ? { future: { storeys: r.future.band.storeys, distanceM: Math.round(r.future.distanceM * 10) / 10, betweenM: r.future.band.between, blankM: r.future.band.blank, status: r.future.status } } : {}) })),
      }]] : [];
    })) },
    table: yieldRows(b, s).filter((r) => !r.section && !r.head),
    neighbours: b.context.map((c, i) => ({ heightM: c.heightM, known: c.known, controls: c.controls, replacedBuiltOut: s.future.replaced[i], capacity: c.capacity })),
    futureContext: { rule: s.future.rule, buildings: s.future.buildings.map(({ ring: _r, landRing: _l, ...fb }) => fb), lots: s.future.lots, held: s.future.held, tooSmall: s.future.tooSmall },
    // (the neighbours' futures round each path, by the path's own rule; none round what stands today)
    futureContextByPath: Object.fromEntries(scenarioRows(b, s).map((sc) => { const f = futureBy(b, s, FUTURE_RULE[sc.id]); return [sc.id, { rule: f.rule, buildings: f.buildings.length, lots: f.lots, tooSmall: f.tooSmall, storeys: f.buildings.map((fb) => fb.storeys) }]; })),
    capacityStudy: b.capacity ? { ...b.capacity, futuresHeld: s.future.held } : undefined,
  }, null, 2);
}
