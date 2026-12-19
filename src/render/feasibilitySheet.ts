// FEASIBILITY — what the controls let the site hold (sheet DA 002's
// successor in the options table), laid out as the site report is.
//
// A3 spreads, the left page for what is said and the right for the
// drawings: first the paths the site may take side by side over the site and
// its neighbours; then a spread for each path — what stands today, the scheme
// within the controls, the affordable housing bonus, the envelope filled to
// the height — its figures, controls, schedule and mix beside its indicative
// massing among the neighbours (each one's future dashed over it) and its
// envelope in plan, and after it the path's typical floors where it has
// them; then one shadow page, every path's added shadow on it; last, the
// development summary's CONTROLS, PROPOSED and COMPLIANCE table with the
// assumptions the study (lib/feasibility.ts) rests on.
//
// It is a feasibility figure, not a design: the envelope is the controls'
// and the ADG's, the plates are held to a building depth or a tower size, and
// every assumption — floor heights, efficiencies, the mix, the parking rates —
// is printed in the deck and can be changed in `feasibility_assumptions.json`
// beside the output.

import { esc } from './chrome.js';
import { terse } from './terse.js';
import { tpl, withTemplate, templateFor, deckLook, tint, shadeHex, inkFor, vivid, mix, luminance, FLAMINGO_INKS, type DeckLook } from './template.js';
import { shortStreetName, type SheetMeta } from './sheet.js';
import { atlasPage, coverPage, bookletCover, formTownPicture, coverSite, coverCredit, coverDate, type Cover, type DeckHtml, deckCss, zFlow, zBlock, zTable, brief, MAP_FONT, sitePlanParts, sitePlanSwatches, markCopies, Z_BASE, type Slide, type DeckRenderOptions } from './slides.js';
import { FRAME, WIDE, frameOn, onLayout, withLayout, acrossFold, withFoldClear } from './slideFrame.js';
import { controlsAsAt, ledgerOf, drawnAt, noteOf } from './provenanceNote.js';
import { LAND_REACH_M, type LandParcel } from '../lib/neighbourLand.js';
import { auditSink, type FloorsRecord, type FloorLine } from './audit.js';
import { standingOrder, wallOrder, wrapCut, pieceCuts, convexPieces, rayHeight, viewOfCamera, clipFailures, refusedShapes, hull as hullOf, type Stand, type NoteLine, type Ordered, type View } from './occlusion.js';
import { drawAxonometric, shade, kfLine, KF_LINE, KF_FIRM, KF_VIOLET, KF_MM, kfTown, kfTrees, kfGround, kfTownPen, kfWallTint, KF_TOWN, KF_TREES, plantedKey, TURN_DEG, ELEV_DEG, flamingoDuo, busyGround, duoOf, DUO, type AxoScene, type Prism } from './axonometric.js';
import { INK, zFigures, zBars, niceAxis, fillShape, categoryFill, massingInks, heightBandOf, HEIGHT_BANDS, paletteRamp, flamingoShade, type Fill } from './atlasKit.js';
import { zoneToCategory } from './model.js';
import { ruledWall, eyeLight, isYellow, CANARY_LEMON_WALLS, CANARY_YELLOW_WALLS, READER_LIT_WALLS, type WallRule } from './axonometric.js';
import { zoneFill, zoneOrder } from './lepPalette.js';
import { LEP_OPACITY } from './sheet.js';
import { panelFurniture, furnitureBox, fitSitePanel, panelExtent, type LegendEntry, type Panel } from './minimap.js';
import { estimateKerbs, type KerbLine } from '../lib/kerbs.js';
import type { FeasibilityTree } from '../lib/crowns.js';
import { unitLibrary, unitFor, unitReach, UNIT_FIT, UNIT_FORCE, UNIT_SHORT_M, type UnitLibrary, type LibraryUnit } from '../lib/unitLibrary.js';
import { unitFloor, unitSolids, unitSkin, unitNotch, unitGround, boxSolids, SKIN, UNIT_CUT_M, UNIT_SILL_M, UNIT_INKS, type UnitView, type UnitInks } from './unitAxo.js';
import { floorMannerNamed, groundTexture, KINGFISHER_KINDS, FLAMINGO_KINDS, CANARY_KINDS, type FloorManner, type FloorMannerId } from './floorManner.js';
import * as polyclip from 'polyclip-ts';
import { coverCellsFromTrees } from '../lib/coverPicture.js';
import type { SummaryData } from './summarySheet.js';
import type { TopoRoad } from '../fetch/nswTopo.js';
import { aerialCredit, type AerialResult } from '../fetch/imagery.js';
import type { BuildingsData } from '../fetch/buildings.js';
import type { PolicyKind } from '../fetch/planning.js';
import { lonLatToMercator, mercatorScaleFactor, mercatorToLonLat, type Extent } from '../lib/geo.js';
import {
  computeFeasibility, computeRetained, edgeKinds, ringArea, withFour, existingSummary, standingStoreys, storeyLevels, PARKING_RATES, DEFAULT_ASSUMPTIONS, UNIT_KINDS, ADG_MINIMUM,
  type XY, type FeasibilityAssumptions, type FeasibilityResult, type Use, type Tier, type UnitKind, type FutureControls, type ExistingBuilding,
} from '../lib/feasibility.js';
import { shadowHull } from '../lib/shadows.js';
import { carriageways } from '../lib/carriageway.js';
import { shadowBeyond, shadeLevels, addedGround, apartmentSun, addedShadow, adgSunHours, schemeBlocks, groundShadow, facadeSun, facadeSunAt, winterSun, SHADE_KINDS, type FacadeMoment, type Sun, type ApartmentSun, type AddedShadow, type Block, type FacadeFace, type ShadeKind, type ShadeTarget } from '../lib/solarAccess.js';
import { separations, type SeparationRow, type SeparationReading } from '../lib/separation.js';
import { futureContext, FOOTPRINTS, type FutureBuilding, type FutureLot } from '../lib/futureContext.js';
import { reshapeToComply, type Reshaped } from '../lib/reshape.js';
import { readTod, todSentence, todForLot, TOD_SEPP, type TodReading } from '../lib/tod.js';
import { readLmr, lmrApplies, lmrForLot, LMR_LOW_RISE, LMR_ROOF_M, type LmrReading } from '../lib/lmr.js';
import { bandOf, sunBands } from './facadeElevation.js';
import { SUN_LINE } from './sunHatch.js';
import { sunEyeSlide, outlineDash } from './feasibilitySunEye.js';
import { solarAnalysisSlide, hasSolarAnalysis } from './feasibilitySolar.js';

export interface FeasibilityBundle extends SummaryData {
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
   * and what each one's future is read from (lib/feasibility.ts futureHeight): its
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
  /**
   * The photograph under the first page's site plan, at the imagery's own resolution, over the site report's crop of
   * the site (never tighter than 1:750) and a margin round it: `aerial` is too soft for a plan at that scale. A bundle
   * from before it has none, and the plan is drawn on `aerial`.
   */
  siteAerial?: AerialResult | null;
  /** That photograph's capture, from NSW Imagery's dates: its block, its date and its resolution, for the sources line. */
  siteImagery?: { block: string; type: string; date?: string; resolutionCm?: number } | null;
  /**
   * The ground at the boundary's corners, m AHD, read off the contours (the corners `groundRL` is the range of), with
   * whose contours they are and their interval: the site plan writes each corner's level. A bundle from before it has
   * none, and the plan writes no level.
   */
  cornerRLs?: { source: string; intervalM: number; at: { lon: number; lat: number; rl: number }[] };
  /** The trees round about, for the massing: crowns read off the aerial's green (lib/crowns.ts), and the trees a council or OpenStreetMap records. A bundle from before them has none. */
  trees?: FeasibilityTree[];
  /** What stands on the site today: each building whose centroid is inside the boundary. A bundle from before them has none. */
  existing?: ExistingBuilding[];
  /** The LEP's heritage items round about (not its conservation areas), for the shadow the scheme adds: their outlines (lon/lat) and names. A bundle from before them has none, and the shadow on them is not measured. */
  heritageItems?: { rings: number[][][]; name?: string }[];
  /**
   * From `feasibility_assumptions.json` beside the output, when there is one; `sun` sets the hours of mid-winter sun the
   * apartments are held to (ADG 4A-1's for the council where unset), those the neighbours' open ground is, and
   * whether the hours must run unbroken (a council's reading; counted in all where unset).
   */
  assumptions?: Partial<FeasibilityAssumptions> & { sun?: { hours?: number; neighbourHours?: number; continuous?: boolean } };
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
const parcelsOf = (b: FeasibilityBundle): Parcel[] => b.parcels ?? (b.lots ?? []).map((rings) => ({ rings }));

// ---- the study --------------------------------------------------------------

export interface FeasibilityStudy {
  base: FeasibilityResult;
  /** The in-fill affordable housing bonus, where the zone takes apartments. */
  bonus?: FeasibilityResult;
  /** The envelope filled to the height, where the floor space ratio stops the base below it. */
  max?: FeasibilityResult;
  /** What stands, rebuilt on its footprints to its height, where that holds more than the controls give. */
  retained?: FeasibilityResult;
  /**
   * What stands on the site as a massing of its own, whether or not it is a path: its footprints at their storeys, each
   * building at the height it is measured at (computeRetained's `measured`), so the compliance of the current
   * structures, their sun and their shadow, is read on what stands and not on it rebuilt to the study's floors.
   */
  standing?: FeasibilityResult;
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
  todY?: FeasibilityResult;
  /**
   * The Housing SEPP's low and mid-rise housing controls at the site (lib/lmr.ts), and the scheme they allow: in a
   * low density zone near a town centre, a low-rise residential flat building across the whole site, every lot of an
   * amalgamation as one, where the zone's own table takes no apartment building and the study drew none.
   */
  lmr?: LmrReading;
  lmrY?: FeasibilityResult;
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
export function noSchemeSentence(b: FeasibilityBundle, s: FeasibilityStudy): string {
  const c = b.controls;
  const lep = c.epiName ?? 'The LEP';
  const fsr = c.fsr ? ` Its FSR of ${c.fsr.toFixed(2)}:1 allows ${b.siteAreaSqm ? `${fmt(Math.round(c.fsr * b.siteAreaSqm))} m² of floor area` : 'the floor area'}, which must fit within the DCP's envelope.` : '';
  const set = (v: number) => fmt(v, v % 1 ? 1 : 0);
  const height = s.hob?.metres === undefined ? 'as mapped'
    : s.hob.rl ? `RL ${fmt(s.hob.value, 1)}, about ${fmt(Math.round(s.hob.metres))} m above ground` : `${set(s.hob.metres)} m`;
  switch (s.noScheme) {
    case 'noHeight': return `${lep} maps no height of building${c.fsr ? '' : ' and no floor space ratio'} for the site. With no envelope to study, no scheme is drawn. The council's DCP sets the height and setbacks.${fsr}`;
    case 'rlUnknown': return `${lep} maps the height as RL ${fmt(s.hob?.value ?? 0, 1)}. The ground level at the site is not known, so the height cannot be converted to storeys and no scheme is drawn.${fsr}`;
    case 'tooLow': return `${lep}'s height of building (${height}) leaves no room for a storey under the roof allowance, so no scheme is drawn.${fsr}`;
    case 'noPlate': {
      // the lowest tier keeps the least setback: where it has no plate, none above it has
      const t = s.base.tiers[0], adg = s.base.archetype === 'residential' || s.base.archetype === 'mixed';
      const setbacks = t ? ` (${set(t.front)} m front, ${set(t.side)} m side, ${set(t.rear)} m rear${adg ? ', from the ADG building separation' : ''})` : '';
      return `${lep}'s height of building (${height}) allows ${storeyWord(s.base.storeysByHeight)}, but on a lot this narrow the setbacks${setbacks} leave no floor plate, so no scheme is drawn. A narrower building, or amalgamation with a neighbour, is for the DCP and the design to test.${fsr}`;
    }
    default: return '';
  }
}

export function feasibilityStudy(b: FeasibilityBundle): FeasibilityStudy {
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
  const parkingSet: FeasibilityStudy['parkingSet'] = b.assumptions?.parking ? 'custom' : near ? (b.cbd ? 'cbd' : 'subRegional') : 'dcp';
  const assumptions: Partial<FeasibilityAssumptions> = { ...b.assumptions, parking: withFour({ ...(parkingSet === 'custom' ? DEFAULT_ASSUMPTIONS.parking : PARKING_RATES[parkingSet]), ...b.assumptions?.parking }, b.assumptions?.parking) };

  const area = b.siteAreaSqm ?? 0;
  const base = computeFeasibility({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, fsr: c.fsr, assumptions });
  const bonusK = 1 + (assumptions.affordableBonus ?? DEFAULT_ASSUMPTIONS.affordableBonus);
  // the controls give no scheme where the zone takes a building type and the study builds no storey: the height holds
  // none (unmapped, an RL over unknown ground, or under one storey), or it holds some and the setbacks leave no plate
  const noScheme: FeasibilityStudy['noScheme'] = base.archetype === 'none' || base.storeys > 0 ? undefined
    : !hob ? 'noHeight' : hob.metres === undefined ? 'rlUnknown' : base.storeysByHeight > 0 ? 'noPlate' : 'tooLow';
  const bonus = (base.archetype === 'residential' || base.archetype === 'mixed') && !noScheme
    ? computeFeasibility({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres ? hob.metres * bonusK : undefined, fsr: c.fsr ? c.fsr * bonusK : undefined, assumptions })
    : undefined;
  // The same envelope with no ratio over it, where the ratio is what stops the base.
  const max = base.gfaCapacity > base.gfa + 1
    ? computeFeasibility({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, assumptions })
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
      heightM: e.heightM && e.heightM > 0 ? e.heightM : storeys * f2f, storeys, castM: standsHeightOf(e),
    };
  }).filter((e) => e.rings.length);
  const kept = standing.length ? computeRetained({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, assumptions, standing }) : undefined;
  const retained = kept && kept.gfa > base.gfa + 1 ? kept : undefined;
  // What stands as it stands, for its own sun and shadow: the same buildings at the same storeys (so the same floor
  // area), each at its measured height, as the shadow and sun eye pages cast it (a nominal two storeys' height where
  // none is recorded). Its compliance was read on it rebuilt, a house measured at 4.9 m to its ridge modelled at 7.7 m:
  // it shaded a lot beyond itself, and the solar page gave it a height page 03 does not.
  const asStands = standing.length ? computeRetained({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, assumptions, measured: true, standing: standing.map((st) => ({ ...st, heightM: st.castM })) }) : undefined;
  const reshaped = noScheme || base.archetype !== 'residential' ? undefined : reshapeOf(b, toLocal, { ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: hob?.metres, fsr: c.fsr, assumptions });
  // the station-precinct controls, and the scheme the SEPP's TOD controls allow where they lift the LEP's on a lot wide enough
  const tod = readTod({ policyAtSite: b.policyAtSite, station: b.station, lgaName: c.lgaName, zone: c.zoneCode, lepHobM: hob?.metres, lepFsr: c.fsr, lotWidthM: frontageLengths[0]?.lengthM });
  const todY = tod?.regime === 'sepp' && tod.permits && tod.lifts && tod.wideEnough !== false && !(hob?.rl && hob.metres === undefined)
    ? computeFeasibility({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: tod.hobM, fsr: tod.fsr, assumptions, archetype: tod.permits === 'shopTopHousing' ? 'mixed' : 'residential' })
    : undefined;
  // the low and mid-rise housing controls, and the scheme they allow on the whole site where they give one the LEP does not
  const lmr = readLmr({ centre: b.lmrCentre, zone: c.zoneCode, lepHobM: hob?.metres, lepFsr: c.fsr, lotSqm: area || undefined, lotWidthM: frontageLengths[0]?.lengthM });
  // A low-rise building uses the whole of its height: three floors under the 9.5 m, a flat roof and no plant over
  // it (LMR_ROOF_M, unless feasibility_assumptions.json sets the roof). And it is drawn as its envelope, one solid volume:
  // the whole of the land inside the setbacks to that height, the ratio's floor area spread through it. It was a
  // ring of two storeys round a slot of a courtyard, then three separate buildings; Z. asked for neither: "it
  // should be unified one full volume", "like this without the hole in the middle" (2026-11).
  let lmrY: FeasibilityResult | undefined;
  if (lmrApplies(lmr) && !todY) {
    const lowRise = { ...assumptions, roofAllowance: b.assumptions?.roofAllowance ?? LMR_ROOF_M };
    const volume = computeFeasibility({ ring, fronts, siteAreaSqm: area, zone: c.zoneCode, hobM: lmr.hobM, fsr: lmr.fsr, assumptions: lowRise, archetype: 'residential', envelope: true });
    lmrY = volume.storeys > 0 ? volume : undefined;
  }
  return { base, bonus, max, retained, standing: asStands && asStands.storeys > 0 ? asStands : undefined, reshaped, lmr, lmrY, tod, todY: todY && todY.storeys > 0 ? todY : undefined, ring, fronts, toLocal, hob, parkingSet, frontageLengths, future, noScheme };
}

/** Where the site is: the middle of its outline, longitude and latitude. */
export function siteLonLat(b: FeasibilityBundle): { lon: number; lat: number } {
  const pts = b.siteRing.slice(0, -1);
  return { lon: pts.reduce((t, p) => t + p[0], 0) / pts.length, lat: pts.reduce((t, p) => t + p[1], 0) / pts.length };
}

/** The neighbours as the sun study stands them: at their recorded heights, a nominal two storeys where none is recorded. */
function contextBlocks(b: FeasibilityBundle, toLocal: (lon: number, lat: number) => XY): Block[] {
  return b.context.map((cb) => ({ rings: [(cb.rings[0] ?? []).map(([x, yy]) => toLocal(x, yy))], z0: 0, z1: cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M }))
    .filter((bl) => bl.rings[0].length >= 3);
}

const RESHAPE_DONE = new WeakMap<FeasibilityBundle, Reshaped | null>();
/** The envelope reshaped to comply, worked out once a bundle: it reads the sun of many layouts. */
function reshapeOf(b: FeasibilityBundle, toLocal: (lon: number, lat: number) => XY, input: { ring: XY[]; fronts: boolean[]; siteAreaSqm: number; zone?: string; hobM?: number; fsr?: number; assumptions: Partial<FeasibilityAssumptions> }): Reshaped | undefined {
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
const LAND_WORD: Record<LandClass, string> = { open: 'One owner, development potential', strata: 'Strata scheme, one owner per unit', locked: 'Low potential: heritage, mature, small or public land' };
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
/** The in-fill affordable housing bonus, Housing SEPP chapter 2: up to 30% more height and floor space for 15% of the floor area as affordable housing. */
const BONUS_SHARE = 0.3;
const FUTURE_DONE = new WeakMap<FeasibilityBundle, Map<FutureRule, FeasibilityStudy['future']>>();
/**
 * The future context round the site, worked out once a bundle (it is asked for at every turn of the study). Each lot
 * with its zone, its height of building in metres (none where mapped as an RL), its floor space ratio (the lot's own,
 * or, a bundle from before it, a building's on it) and whether the capacity study holds it (a building on it of low
 * development potential: a strata scheme, a heritage item, a mature or a small site).
 */
function futureOf(b: FeasibilityBundle, toLocal: (lon: number, lat: number) => XY, site: XY[], efficiency: number, rule: FutureRule): FeasibilityStudy['future'] {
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

/** The share the affordable housing bonus adds, as the site's own bonus path takes it (feasibility_assumptions.json's, or 30%). */
const futureBonusShare = (b: FeasibilityBundle) => b.assumptions?.affordableBonus ?? BONUS_SHARE;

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
  none: '', lep: 'their LEP height and FSR', bonus: 'their LEP height and FSR plus 30%, as for the site', lmr: 'the low and mid-rise height and FSR, as for the site',
  tod: 'the TOD height and FSR, as for the site', height: 'their LEP height with no FSR limit, as for the site',
};
/** The neighbours' futures by a rule. */
function futureBy(b: FeasibilityBundle, s: FeasibilityStudy, rule: FutureRule): FeasibilityStudy['future'] {
  return process.env.FEASIBILITY_FUTURE_POLICY === 'lep' && rule !== 'none' ? s.future : futureOf(b, s.toLocal, s.ring, s.base.assumptions.residentialEfficiency, rule);
}
/** The study as a path reads it: the neighbours' futures by that path's own rule. */
export function studyFor(b: FeasibilityBundle, s: FeasibilityStudy, id: Scenario['id']): FeasibilityStudy {
  const future = futureBy(b, s, FUTURE_RULE[id]);
  return future === s.future ? s : { ...s, future };
}
/** What each rule lets the neighbours rise to, as the controls table says it. */
const FUTURE_SAID: Record<FutureRule, string> = {
  none: 'none drawn', lep: 'LEP height and FSR', bonus: 'LEP height and FSR plus 30%', tod: '22 m (24 m for shop-top housing) and 2.5:1', height: 'LEP height, no FSR',
  lmr: 'the Housing SEPP low and mid-rise controls (a flat building of 9.5 m and 0.8:1 on 500 m² in R1 and R2; in R3 and R4, 22 m and 2.2:1 to six storeys within 400 m of the centre, 17.5 m and 1.5:1 to four storeys beyond)',
};
/** The neighbours' future round each option the study draws, by that option's rule, and how many buildings each rule gives. */
function futureSaid(b: FeasibilityBundle, s: FeasibilityStudy): string {
  const ids = scenarioRows(b, s).map((sc) => sc.id);
  const used = [...new Set(ids.map((id) => FUTURE_RULE[id]))];
  const rules = [...used.filter((r) => r !== 'none'), ...used.filter((r) => r === 'none')];
  const counts = (r: FutureRule) => { const f = futureBy(b, s, r); return `${fmt(f.buildings.length)} ${f.buildings.length === 1 ? 'building' : 'buildings'} on ${fmt(f.lots)} lots${f.tooSmall ? `, with ${fmt(f.tooSmall)} ${f.tooSmall === 1 ? 'lot' : 'lots'} too small even when joined` : ''}`; };
  const built = rules.filter((r) => r !== 'none'), same = new Set(built.map(counts)).size === 1;
  const names = (r: FutureRule) => andList(ids.filter((id) => FUTURE_RULE[id] === r).map((id) => TEST_NAME[id]));
  const each = rules.map((r) => `${names(r)}: ${FUTURE_SAID[r]}${r !== 'none' && !same ? `; ${counts(r)}` : ''}.`).join(' ');
  return `Height and FSR follow the option they surround. ${each}${built.length && same ? ` ${built.length === 1 ? 'This rule gives' : 'Each rule gives'} ${counts(built[0])}.` : ''}`;
}
/** The neighbours' futures round a path, by its own rule: none round what stands today. */
export function pathFuture(b: FeasibilityBundle, s: FeasibilityStudy, id: Scenario['id']): FeasibilityStudy['future'] {
  return studyFor(b, s, id).future;
}
/** The rule of the path the study leads with, for the pages before any path: the low and mid-rise or the TOD chapter where the site's scheme is theirs, else the LEP. */
const leadRule = (s: FeasibilityStudy): FutureRule => (s.lmrY ? 'lmr' : s.todY ? 'tod' : 'lep');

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

/** The hours of mid-winter sun the apartments are held to (ADG 4A-1's for the council, or feasibility_assumptions.json's), and the neighbours' open ground. */
export function sunRule(b: FeasibilityBundle): { hours: number; where: string; known: boolean; custom: boolean; neighbourHours: number; continuous: boolean } {
  const adg = adgSunHours(b.controls.lgaName);
  const set = b.assumptions?.sun;
  const hours = set?.hours ?? adg.hours;
  return { hours, where: set?.hours ? 'from feasibility_assumptions.json' : adg.where, known: adg.known,
    custom: set?.hours !== undefined || set?.neighbourHours !== undefined || set?.continuous !== undefined, neighbourHours: set?.neighbourHours ?? hours, continuous: !!set?.continuous };
}

/** A path's compliance: its apartments' sun, the shadow it adds and its separations, with what was measured them on. */
export interface PathSun {
  y: FeasibilityResult;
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
const pathResult = (s: FeasibilityStudy, id: Scenario['id']): FeasibilityResult | undefined =>
  id === 'standsToday' ? s.standing : id === 'withinControls' ? (s.noScheme ? undefined : s.base) : id === 'reshaped' ? s.reshaped?.y : id === 'tod' ? s.todY : id === 'lowMidRise' ? s.lmrY : id === 'affordableBonus' ? s.bonus : id === 'envelopeToHeight' ? s.max : id === 'rebuiltAsStands' ? s.retained : undefined;

const SUN_DONE = new WeakMap<FeasibilityBundle, Map<Scenario['id'], PathSun | null>>();
/** A metre and a storey's floor, for the nominal two storeys the massing draws a neighbour of no recorded height at. */
export const UNKNOWN_HEIGHT_M = 6.2;

/** The sun and shadow of a path, or undefined where it builds nothing. */
export function pathSun(b: FeasibilityBundle, s0: FeasibilityStudy, id: Scenario['id']): PathSun | undefined {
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
  // (what stands is not apartments: its floors are what the summary counts, not flats laid along its facades, so it
  // has its facades' sun and no apartment count; the solar page counted four apartments in three houses)
  const apartments = id === 'standsToday' ? undefined : apartmentSun(y, {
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
  // (what stands at the height the shadow page casts it at, standsHeightOf: a building of no recorded height was left
  // out here and cast at two storeys there, so a path's lots and its square metres stood on two pictures of it)
  const standing: Block[] = standingOf(b, s).map((e) => ({ rings: e.rings, z0: 0, z1: standsHeightOf(e) }));
  // (what stands against the neighbours alone, as its own figures on the shadow page are: set against itself, its
  // model taller than it stands, it shaded a lot beyond itself)
  const shadow = addedShadow({
    scheme: schemeBlocks(y), standing: id === 'standsToday' ? [] : standing, context, roofs: context.map((c) => c.rings[0]), site: s.ring, targets, lat, lon, hoursRequired: rule.neighbourHours,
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
export const pctOf = (n: number, total: number) => `${total ? Math.round((100 * n) / total) : 0}%`;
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
export const clock = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return `${h > 12 ? h - 12 : h}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'pm' : 'am'}`; };
const KIND_WORD: Record<ShadeKind, string> = { park: 'parks', heritage: 'heritage items', home: 'homes' };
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
/** The separations in a few words: "3 facing buildings within 24 m: 1 short, 1 pass with a blank wall". */
function separationWords(p: PathSun): string {
  const n = p.separation.length;
  if (!n) return 'no recorded building faces it within 24 m, other than across a street';
  const worst = (r: SeparationRow) => (r.today.status === 'short' || r.future?.status === 'short' ? 'short' : r.today.status === 'blank' || r.future?.status === 'blank' ? 'blank' : 'clear');
  const short = p.separation.filter((r) => worst(r) === 'short').length, blank = p.separation.filter((r) => worst(r) === 'blank').length;
  return `${n} facing ${n === 1 ? 'building' : 'buildings'} within 24 m: ${[short ? `${short} short` : '', blank ? `${blank} pass with a blank wall` : '', n - short - blank ? `${n - short - blank} clear` : ''].filter(Boolean).join(', ')}`;
}
/** The residential lots the scheme shades, and those it takes below the hours, in a few words. */
function homesWords(p: PathSun): string {
  const h = p.shadow?.homes;
  if (!h?.touched) return '';
  return `${h.touched} ${h.touched === 1 ? 'lot' : 'lots'} shaded${h.fallBelow ? `, ${h.fallBelow} left below ${h.hoursRequired} h` : ''}${h.cutFurther ? `, ${h.cutFurther} already below ${h.hoursRequired} h, shaded further` : ''}`;
}

// ---- the table's rows ---------------------------------------------------------

export interface FeasibilityRow {
  label?: string;
  controls?: string[];
  proposed?: string[];
  /** true complies, false does not, null for a row the design has still to answer. */
  ok?: boolean | null;
  section?: boolean;
  head?: boolean;
}

export const fmt = (v: number, dp = 0) => v.toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
/** A list in words, blanks dropped: ['a', 'b', 'c'] is 'a, b and c'. */
export const andList = (ws: string[]) => { const w = ws.filter(Boolean); return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] ?? ''; };
/** The article before a number said aloud: "an 8-storey", "an 11-storey", "a 7-storey" (up to 99). */
const aOrAn = (n: number) => (/^(8\d?|1[18])$/.test(String(n)) ? 'an' : 'a');
/** A drawing's scale in words, one form for every scale in the deck, a space for the thousands: "1:1 500". */
export const scaleWords = (n: number) => `1:${fmt(n).replace(',', ' ')}`;
const sqm = (v: number) => `${fmt(Math.round(v))} sqm`;
export const m1 = (v: number) => `${fmt(v, v % 1 ? 1 : 0)}m`;
const ARCH_WORDS: Record<FeasibilityResult['archetype'], string> = {
  residential: 'Residential flat building',
  mixed: 'Shop-top housing: shops on the ground floor, apartments above',
  commercial: 'Commercial building: offices over a podium',
  none: 'No apartment or commercial building type for this zone',
};
const USE_WORD: Record<Use, string> = { retail: 'retail', residential: 'residential', commercial: 'commercial' };
const titleWords = (t: string) => t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const rate = (v: number) => (v < 1 && v > 0 && Math.abs(1 / v - Math.round(1 / v)) < 0.01 ? `1 per ${Math.round(1 / v)}` : fmt(v, v % 1 ? 1 : 0));

const UNIT_NAME: Record<UnitKind, string> = { studio: 'Studio', one: '1 bed', two: '2 bed', three: '3 bed', four: '4 bed' };
const UNIT_SHORT: Record<UnitKind, string> = { studio: 'studio', one: '1 bed', two: '2 bed', three: '3 bed', four: '4 bed' };

/** The kinds of apartment the mix has a share of (or that a count landed on), smallest first. */
const inMix = (y: FeasibilityResult): UnitKind[] => UNIT_KINDS.filter((k) => y.assumptions.mix[k] > 0 || y.units[k] > 0);

export function feasibilityRows(b: FeasibilityBundle, s: FeasibilityStudy = feasibilityStudy(b)): FeasibilityRow[] {
  const y = s.base, a = y.assumptions, c = b.controls, A = b.siteAreaSqm ?? 0;
  const rows: FeasibilityRow[] = [];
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
    rows.push({ label: 'BUILDING TYPE', controls: [`${c.zoneCode ?? 'The zone'} ${c.zonePurpose ?? ''} permits no residential flat building,`.replace(/\s+/g, ' '), 'shop-top housing or office building.', 'The study gives only the floor area the FSR allows.'] });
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
  rows.push({ label: 'LAND USE', controls: [[c.zoneCode, c.zonePurpose].filter(Boolean).join(' - ') || '—'], proposed: y.archetype === 'none' ? ['—'] : [ARCH_WORDS[y.archetype], 'confirm permissibility in the land use table'], ok: y.archetype === 'none' || s.noScheme ? null : true });
  if (s.hob) {
    const ctl = s.hob.rl ? [`RL ${fmt(s.hob.value, 1)}`, s.hob.metres ? `about ${m1(Math.round(s.hob.metres))} above the ground` : 'ground level unknown'] : [m1(s.hob.value)];
    const top = y.heightM ? (s.hob.rl && b.groundRL ? [`RL ${fmt(b.groundRL.mean + y.heightM, 1)}`, `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}`] : [`${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}`]) : ['—'];
    rows.push({ label: 'BUILDING HEIGHT', controls: ctl, proposed: top, ok: y.heightM ? y.heightM <= (s.hob.metres ?? Infinity) + 1e-6 : null });
  } else rows.push({ label: 'BUILDING HEIGHT', controls: ['No height of building control mapped'], proposed: ['—'], ok: null });
  rows.push({ label: 'FLOOR SPACE RATIO', controls: [c.fsr ? `${c.fsr.toFixed(2)}:1` : 'No FSR control mapped'], proposed: [A && y.gfa ? `${(y.gfa / A).toFixed(2)}:1` : '—'], ok: c.fsr && y.gfa ? y.gfa <= c.fsr * A + 1 : null });
  rows.push({ label: 'GROSS FLOOR AREA', controls: c.fsr && A ? [sqm(c.fsr * A), `(${c.fsr.toFixed(2)} × ${sqm(A)} site area)`] : ['—'], proposed: y.gfa ? [sqm(y.gfa)] : ['—'], ok: c.fsr && y.gfa ? y.gfa <= c.fsr * A + 1 : null });
  rows.push({ label: 'MIN. LOT SIZE', controls: [c.minLotSizeSqm ? sqm(c.minLotSizeSqm) : 'No minimum lot size mapped'], proposed: [A ? sqm(A) : '—'], ok: c.minLotSizeSqm && A ? A >= c.minLotSizeSqm : null });
  rows.push({ label: 'HERITAGE', controls: c.heritage.length ? c.heritage.map((h) => `${h.name}${h.significance ? ` (${h.significance})` : ''}`) : ['No heritage item mapped on the site'], proposed: c.heritage.length ? ['A heritage impact statement is needed'] : ['—'], ok: c.heritage.length ? null : undefined });

  // with no scheme there is nothing to count against the parking rates or the ADG: the table stops at the LEP
  if (y.archetype !== 'none' && !s.noScheme) {
    const basis = s.parkingSet === 'custom' ? 'from feasibility_assumptions.json' : PARKING_RATES[s.parkingSet].basis;
    rows.push({ label: 'PARKING', section: true });
    rows.push({ head: true });
    // a rate "1 per N" reads per N things; any other rate per one thing: "0.3 per apartment"
    const per = (v: number, many: string, one: string) => { const r = rate(v); return r.startsWith('1 per ') ? `${r} ${many}` : `${r} per ${one}`; };
    const spaces = (n: number) => `= ${fmt(n)} ${n === 1 ? 'space' : 'spaces'}`;
    if (apartments) {
      const p = a.parking, u = y.units;
      // Four bedrooms at the three-bedroom rate, as the Guide's "three or more" reads, unless set apart.
      const fourApart = p.four !== p.three;
      rows.push({ label: 'RESIDENTIAL CAR PARKING', controls: [
        `${rate(p.one)} ${p.one === 1 ? 'space' : 'spaces'} per studio or 1 bed`, `${rate(p.two)} per 2 bed, ${rate(p.three)} per 3 bed${fourApart ? `, ${rate(p.four)} per 4 bed` : ' or more'}`, basis],
        proposed: [`${fmt(u.studio + u.one)} × ${fmt(p.one, 1)} + ${fmt(u.two)} × ${fmt(p.two, 1)} + ${fmt(u.three + (fourApart ? 0 : u.four))} × ${fmt(p.three, 1)}${fourApart && u.four ? ` + ${fmt(u.four)} × ${fmt(p.four, 1)}` : ''}`, spaces(y.parking.residents)], ok: true });
      rows.push({ label: 'VISITOR CAR PARKING', controls: [per(p.visitor, 'apartments', 'apartment').replace(/^1 per /, '1 space per ')], proposed: [spaces(y.parking.visitors)], ok: true });
    }
    if (y.gfaByUse.retail || y.gfaByUse.commercial) rows.push({ label: `${y.gfaByUse.retail ? 'RETAIL' : 'COMMERCIAL'} CAR PARKING`, controls: [per(a.parking.nonResidentialPerSqm, 'sqm GFA', 'sqm GFA').replace(/^1 per /, '1 space per ')], proposed: [spaces(y.parking.nonResidential)], ok: true });
    rows.push({ label: 'BICYCLE PARKING', controls: [apartments ? `${rate(a.bicycles.perDwelling)} per apartment, plus ${per(a.bicycles.visitorPerDwelling, 'apartments', 'apartment')} for visitors` : '', y.gfaByUse.retail || y.gfaByUse.commercial ? `${rate(a.bicycles.nonResidentialPerSqm)} sqm of other floor area` : ''].filter(Boolean), proposed: [spaces(y.parking.bicycles)], ok: true });
    rows.push({ label: 'MOTORCYCLE PARKING', controls: [`1 space per ${a.motorcycleEvery} car spaces`], proposed: [spaces(y.parking.motorcycles)], ok: true });
    rows.push({ label: 'BASEMENT', controls: [`${a.basementSqmPerSpace} sqm per car space with aisles,`, `${Math.round(a.basementCoverage * 100)}% of the site per level`], proposed: [`${y.parking.total} spaces on ${y.parking.basementLevels} ${y.parking.basementLevels === 1 ? 'level' : 'levels'}`] });
  }

  if (apartments && !s.noScheme) {
    rows.push({ label: 'APARTMENT DESIGN GUIDE', section: true });
    rows.push({ head: true });
    // as the spread's table reads the same tiers: a full plate deeper than the depth under the storeys above is the design's to plan
    const deep = y.tiers.some((t) => t.held === 'deep'), held = y.tiers.some((t) => t.held === 'depth');
    rows.push({ label: '2E. BUILDING DEPTH', controls: ['12–18m, glass line to glass line'], proposed: deep ? [`storeys over ${m1(a.maxDepth)} deep;`, 'plan to be designed'] : [held ? `plates kept to ${m1(a.maxDepth)}` : `${m1(a.maxDepth)} or less`], ok: deep ? null : true });
    const sun = pathSun(b, s, 'withinControls'), rule = sunRule(b);
    if (sun?.shadow) rows.push({ label: '3B. OVERSHADOWING', controls: ['Overshadowing of neighbouring properties', 'minimised during mid winter (3B-2)', 'peak new shadow, 21 June, 9 am – 3 pm'],
      proposed: [...SHADE_KINDS.map((k) => `${KIND_WORD[k]}: ${shadeWords(sun, k)}`), homesWords(sun) ? `${homesWords(sun)} (test: ${rule.neighbourHours} h of sun on half the open ground)` : ''], ok: shadowOk(sun) });
    rows.push({ label: '3D. COMMUNAL OPEN SPACE', controls: ['Minimum 25% of the site', `= ${sqm(y.adg.communalOpenSpaceSqm)}`], proposed: ['podium roof or ground level, to be designed'], ok: null });
    const ds = y.adg.deepSoil;
    rows.push({ label: '3E. DEEP SOIL ZONE', controls: [`7% of the site${ds.minDimension ? `, ${ds.minDimension}m minimum dimension` : ''}`, `= ${sqm(ds.requiredSqm)}`], proposed: ds.possible ? [`${sqm(ds.groundFreeSqm)} of the site is clear of the ground\u00a0floor`, 'the basement must stay out of it'] : ['none possible within this envelope;', 'ADG 3E allows alternatives in centres'], ok: ds.possible });
    rows.push({ label: '3F. VISUAL PRIVACY', controls: [`${a.adgSide4}m to side and rear boundaries up to 4 storeys,`, `${a.adgSide8}m up to 8 storeys, ${a.adgSide9}m above;`, '12, 18 and 24m between buildings'],
      proposed: sun ? ['built into the envelope', `${separationWords(sun)}`] : ['built into the envelope'], ok: sun ? separationOk(sun) : true });
    const ap = sun?.apartments;
    rows.push({ label: '4A. SOLAR ACCESS', controls: [`70% of apartments receive ${rule.hours} hours direct`, `sunlight 9 am – 3 pm at mid winter${rule.continuous ? ', unbroken' : ''}`, `(${rule.where})`],
      proposed: ap ? [`${pctOf(ap.meeting, ap.total)} (${ap.meeting} of ${ap.total}) with existing neighbours`, ap.future ? `${ap.future.meeting === ap.meeting ? 'the same' : pctOf(ap.future.meeting, ap.total)} with the neighbours built out` : '', 'indicative: equal facade per apartment',
        s.reshaped ? `${SCENARIO_TITLE.reshaped}: ${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} (${s.reshaped.sun.meeting} of ${s.reshaped.sun.total})` : '']
        : ['to be tested in design'], ok: ap ? sunOk(ap) : null });
    if (ap) rows.push({ label: '4A. NO DIRECT SUNLIGHT', controls: ['At most 15% of apartments receive no direct', 'sunlight 9 am – 3 pm at mid winter'],
      proposed: [`${pctOf(ap.none, ap.total)} (${ap.none} of ${ap.total})`, ap.future ? `${ap.future.none === ap.none ? 'the same' : pctOf(ap.future.none, ap.total)} with the neighbours built out` : '',
        s.reshaped ? `${SCENARIO_TITLE.reshaped}: ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} (${s.reshaped.sun.none} of ${s.reshaped.sun.total})` : ''], ok: noSunOk(ap) });
    rows.push({ label: '4B. NATURAL VENTILATION', controls: ['60% of apartments cross ventilated', 'in the first nine storeys'], proposed: ['to be tested in design'], ok: null });
    const kinds = inMix(y);
    rows.push({ label: '4D. APARTMENT SIZE', controls: ['Studio 35, 1 bed 50, 2 bed 70, 3 bed 90 sqm;', '+12 sqm per bedroom over three, +5 sqm for a second bathroom'],
      proposed: [`${kinds.map((k) => `${UNIT_SHORT[k]} ${fmt(a.sizes[k])}`).join(', ')} sqm assumed`], ok: kinds.every((k) => a.sizes[k] >= ADG_MINIMUM[k]) });
  }

  const tod = s.tod;
  if (s.bonus || tod) {
    rows.push({ label: 'HOUSING SEPP', section: true });
    if (s.bonus) {
      const x = s.bonus;
      const pct = Math.round((a.affordableBonus) * 100);
      rows.push({ label: 'IN-FILL AFFORDABLE HOUSING', controls: [`Up to ${pct}% more FSR and height if at least`, '15% of GFA is affordable housing for', '15 years (eligibility to be confirmed)'],
        proposed: x.gfa <= y.gfa + 1
          ? ['no gain here: the envelope governs, not the FSR or height']
          : [`${sqm(x.gfa)} GFA, ${storeyWord(x.storeys)}`, `${x.units.total} apartments, about ${Math.round(x.units.total * 0.15)} affordable`] });
    }
    if (tod) {
      // one sentence a line, as the table sets its controls ('2.5:1' has no space after its colon, so it does not split)
      const lines = todSentence(tod).split(/(?<=[.:])\s+/);
      const x = s.todY;
      rows.push({ label: tod.regime === 'alternative' ? 'STATION PRECINCT, ALTERNATIVE TOD' : 'TRANSPORT ORIENTED DEVELOPMENT', controls: lines,
        ...(x ? { proposed: [`${sqm(x.gfa)} GFA, ${storeyWord(x.storeys)}`, `${x.units.total} apartments${x.gfa >= TOD_SEPP.affordableFromSqm ? `, ${sqm(x.gfa * TOD_SEPP.affordableShare)} affordable` : ''}`] } : {}) });
    }
  }
  // a control read from a local copy while its portal was down says when the copy was kept (nothing, without a ledger)
  return controlsAsAt(rows, noteOf(b));
}

/** A tier's number in its ring: the plan's mark, and the schedule's key to it. */
function tierBadge(x: number, y: number, n: number, r = 2, inks?: { ring: string; fill: string; text: string }): string {
  return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill="${inks?.fill ?? '#ffffff'}" stroke="${inks?.ring ?? feasibilityInks().envelope}" stroke-width="0.25"/>` +
    `<text x="${x.toFixed(2)}" y="${(y + r * 0.47).toFixed(2)}" text-anchor="middle" font-size="${(r * 1.3).toFixed(2)}" font-weight="700" fill="${inks?.text ?? ENVELOPE}">${n}</text>`;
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
 * style's colour: Canary's yellow, Flamingo's salmon, Kingfisher's pale blue. FEASIBILITY_SCHEME_FILL draws the homes in
 * another colour, to compare.
 */
function useFill(u: Use): string {
  if (u === 'residential' && process.env.FEASIBILITY_SCHEME_FILL) return process.env.FEASIBILITY_SCHEME_FILL;
  return BUILT_FILL[u];
}
const BUILT_FILL: Record<Use, string> = { residential: '#ffffff', retail: '#e4e4e4', commercial: '#d2d2d2' };
/**
 * A path's massing in colour, not a white model (Z. 2026-12, on the white models of Flamingo, Kingfisher and Canary:
 * "the roof should not be white", and of the illustrated town of 2026-11, "in report the images should look like
 * this"): each neighbour in its zone's colour, roof and walls; what is built on the site, and what stands on it, in
 * colour; the ground, the trees and the traffic the style's own. Heron keeps its line model. The plans, the solar
 * access views and the views from the sun are as they were: what is built white in its black line, the town white or
 * grey. FEASIBILITY_ISO_MODEL=white draws the white model on a path's page, to compare. Kingfisher draws its 3D views in
 * coloured line now (axonometric.ts, KF_LINE), as Heron does in black: no colour model there either.
 */
const colourModel = () => deckLook().id !== 'heron' && !kfLine() && process.env.FEASIBILITY_ISO_MODEL !== 'white';
/**
 * Whether Kingfisher's line model draws its town in colour (axonometric.ts, KINGFISHER_TOWN line or tint): each
 * neighbour in a line of its zone's colour on a path's massing and its floors, where it was grey; the views from the
 * sun and the shadow pages keep their grey, which is what casts and catches shade there.
 */
const kfColourTown = () => kfLine() && kfTown() !== 'today';
/** A neighbour's line in Kingfisher's coloured town: its zone family's (KF_TOWN); a strata scheme has a line of its class's colour round it besides (AxoNeighbour.ring), as the land page keys it and the colour models outline it. */
const kfNeighbourPen = (zone: string | undefined) => kfTownPen(zone ? zoneToCategory(zone) : null);
/** The strata scheme's line in the key to Kingfisher's coloured town, millimetres: the same in every key, as the line round the scheme is drawn the same in every drawing (KF_TOWN.ringMm). */
export const KF_STRATA_KEY_MM = 0.4;
/** A neighbour of Kingfisher's coloured town in a key: white in a line of its colour, or (KINGFISHER_TOWN=tint) its walls a pale tint of it under a white roof. */
const kfTownSwatch = (pen: string, x = 0.4, w = 4.2, dash = '', attr = '') => {
  const tinted = kfTown() === 'tint', d = `M${x},0.5H${x + w}V3.1H${x}Z`;
  return (tinted ? `<path d="M${x},1.5H${x + w}V3.1H${x}Z" fill="${kfWallTint(pen)}"/>` : '')
    + `<path${attr} d="${d}${tinted ? `M${x},1.5H${x + w}` : ''}" fill="${tinted ? 'none' : '#ffffff'}" stroke="${pen}" stroke-width="0.25"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
};
/** The neighbours a drawing of Kingfisher's coloured town shows in its frame, as drawAxonometric marks their groups: each one's line, its zone and whether a strata scheme's line is round it. */
export const kfTownShown = (svg: string): { pen: string; zone: string; strata: boolean }[] =>
  [...svg.matchAll(/<g data-neighbour="1" data-pen="(#[0-9a-f]{6})"(?: data-zone="([^"]*)")?( data-strata="1")?>/g)].map((m) => ({ pen: m[1], zone: m[2] ?? '', strata: !!m[3] }));
/**
 * The key to Kingfisher's coloured town (KINGFISHER_TOWN line or tint), from the drawing `svg` it keys: one entry to
 * each colour the neighbours it shows in its frame are drawn in, naming the zones of those neighbours that take it (a
 * building on no zone with the rest, in the violet); a strata scheme's line round it, where one shows; and the words
 * the neighbours' entry adds. `pens` runs from the colour most of them are drawn in, the one the neighbours' own
 * entry is drawn in. (It read every building of the bundle: Lidcombe's key named the ochre of R2 houses that stand
 * past its frame, its neighbours' entry drawn in that ochre.) `weight`: how much wider the key's lines are drawn
 * afterwards (a floors manner's weight). The strata scheme's line is drawn that much finer here, so it comes out as
 * on the massing's key, the drawing drawing the line round the scheme the same on every page: weighed with the rest,
 * on a Floors key it came out a heavy rust box, heavier than the zones' lines, the line round the scheme drawn finer
 * than theirs there.
 */
function kfTownKey(b: FeasibilityBundle, svg: string, weight = 1): { entries: LegendEntry[]; words: string; pens: string[]; strata: boolean } {
  const names = new Map((b.zones ?? []).map((z) => [z.code.trim().toUpperCase(), z.name]));
  const byPen = new Map<string, Set<string>>(), count = new Map<string, number>();
  const shown = kfTownShown(svg);
  for (const nb of shown) {
    byPen.set(nb.pen, (byPen.get(nb.pen) ?? new Set<string>()).add(nb.zone));
    count.set(nb.pen, (count.get(nb.pen) ?? 0) + 1);
  }
  const order: string[] = [KF_TOWN.r2, KF_TOWN.r3, KF_TOWN.r4, KF_TOWN.centre, KF_TOWN.mixed, KF_TOWN.open, KF_TOWN.other];
  const rank = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  const keyed = [...byPen.keys()].sort((p, q) => rank(p) - rank(q));
  const entries: LegendEntry[] = keyed.map((pen) => {
    const codes = [...byPen.get(pen)!].sort((p, q) => (p ? zoneOrder(p) : 1e9) - (q ? zoneOrder(q) : 1e9));
    return { swatch: kfTownSwatch(pen, 0.4, 4.2, '', ` data-kf-zone-key="${pen}"`), label: codes.map((c) => (!c ? 'No zone recorded' : names.get(c) ? `${c} ${names.get(c)}` : c)).join(', ') };
  });
  const strata = strataMarked() && shown.some((nb) => nb.strata);
  if (strata) entries.push({ swatch: `<path data-kf-strata-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${lineOf(landInks().strata)}" stroke-width="${String(KF_STRATA_KEY_MM / weight)}"/>`, label: LAND_WORD.strata });
  // (the strata scheme's line keyed by its own entry: the neighbours' words leave it out, the key short enough to stand clear of its page's text)
  const pens = [...keyed].sort((p, q) => (count.get(q) ?? 0) - (count.get(p) ?? 0) || rank(p) - rank(q));
  return { entries, pens, strata, words: `, white, outlined in their zone colour${kfTown() === 'tint' ? ', walls tinted' : ''}` };
}
/** A scalloped crown in a key: `n` soft bumps round (cx, cy), radius r. */
const scallopKey = (cx: number, cy: number, r: number, n: number) => {
  const at = (a: number, rr: number) => `${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`;
  return `M${at(0, r * 0.88)}` + Array.from({ length: n }, (_, i) => { const a0 = (i * 2 * Math.PI) / n, a1 = ((i + 1) * 2 * Math.PI) / n; return `Q${at((a0 + a1) / 2, r * 1.18)} ${at(a1, r * 0.88)}`; }).join('') + 'Z';
};
/** Kingfisher's trees in line in a key (KINGFISHER_TREES=varied): a broadleaf and a conifer, each white on its short trunk. */
const KF_TREES_KEY = `<g data-tree-key="varied"><path d="M1.45,3.4V2.3M1.45,2.6L1.05,1.9M1.45,2.45L1.85,1.85" fill="none" stroke="${KF_TREES.greens[0]}" stroke-width="0.22" stroke-linecap="round"/>`
  + `<path d="${scallopKey(1.45, 1.45, 0.95, 7)}" fill="#ffffff" stroke="${KF_TREES.greens[0]}" stroke-width="0.18"/><path d="M1.45,2.2V1.3M1.45,1.75L1.1,1.35M1.45,1.65L1.8,1.3" fill="none" stroke="${KF_TREES.greens[0]}" stroke-width="0.12" stroke-linecap="round"/>`
  + `<path d="M3.6,3.4V2.9" fill="none" stroke="${KF_TREES.greens[2]}" stroke-width="0.22"/><path d="M2.85,2.9H4.35L3.6,0.4Z" fill="#ffffff" stroke="${KF_TREES.greens[2]}" stroke-width="0.18" stroke-linejoin="round"/><path d="M3.6,0.9V2.9M3.1,2.05H4.1M3.3,1.3H3.9" fill="none" stroke="${KF_TREES.greens[2]}" stroke-width="0.12"/></g>`;
/** What the trees' key entry says of their kinds, where they are drawn in line (KINGFISHER_TREES=varied). */
const KF_TREES_WORDS = '; species illustrative, not surveyed';
/** Whether Kingfisher's line model draws its trees in line and plants its ground (KINGFISHER_TREES, KINGFISHER_GROUND). */
const kfVariedTrees = () => kfLine() && kfTrees() === 'varied';
const kfPlanted = () => kfLine() && kfGround() === 'planted';
/**
 * Flamingo's feasibility in its mix of colours, on its massing pages ("Existing buildings" and each option's massing)
 * and on its floors pages alike. Z. 2026-12 had the two kinds of page coloured alike in two ways, to choose between
 * ("the images should have same shading i think … can you make them look the same by colour?", then "espetially
 * unite colour of outline in fesibility. maybe show both option"): the floors page's colouring on both, a neutral
 * town in a navy line round pink tiers; or the massings' on both, a town of six colours by place round the coral
 * scheme, every neighbour outlined in gold. Then, of the two side by side: "I like both images. can we took the
 * colours from right images - just to keep surorunding buildings with grey, as they are on the image left. i like
 * the yellow outline better on the images on right." So, on both: the scheme and a floors page's tiers in their
 * use's massing colour and its second (the apartments' coral and deep red), lit as the two-colour model lights what
 * is built, in the figures' dark line; the ground, the streets, the trees, the people and the traffic the massings';
 * and the buildings round the site in the floors manner's pale grey (floorManner.ts; a paler one, dashed, where no
 * height is recorded), shaded under the same light, each outlined in the gold the massings drew round a strata
 * scheme. It is how Flamingo's two-colour model (axonometric.ts, flamingoDuo) draws the feasibility wherever its
 * massings are in colour: no switch chooses it.
 */
const flamingoMix = () => colourModel() && flamingoDuo();
/**
 * Whether a massing's town is the mix's grey one. FLAMINGO_TOWN=zones keeps each neighbour of a massing in its zone's
 * colour, in the model's own line, a strata scheme outlined, the zones keyed, as it did.
 */
const greyTown = () => flamingoMix() && process.env.FLAMINGO_TOWN !== 'zones';
/** A block in a key: its wall turned to the paper's left, its wall turned to the right and its roof, each in its colour. */
const pairBlock = (left: string, right: string, roof: string, edge: string, w: number) => {
  const pt = (q: number[][]) => q.map(([x, y]) => `${x},${y}`).join(' ');
  return `<polygon points="${pt([[0.9, 1.5], [2.6, 2.3], [2.6, 3.4], [0.9, 2.6]])}" fill="${left}" stroke="${edge}" stroke-width="${w}" stroke-linejoin="round"/>` +
    `<polygon points="${pt([[2.6, 2.3], [4.2, 1.5], [4.2, 2.6], [2.6, 3.4]])}" fill="${right}" stroke="${edge}" stroke-width="${w}" stroke-linejoin="round"/>` +
    `<polygon points="${pt([[0.9, 1.5], [2.5, 0.7], [4.2, 1.5], [2.6, 2.3]])}" fill="${roof}" stroke="${edge}" stroke-width="${w}" stroke-linejoin="round"/>`;
};
/**
 * What is built on the site, or stands on it, in the key of Flamingo's two-colour model, as the drawing has it: the
 * wall to the light in its colour, the wall turned from it in its second, its roof in its colour, in the mix's dark line.
 */
const duoBlock = (fill: string) => pairBlock(duoOf(fill), fill, fill, MIX_LINE.ink, 0.2);
/** The busy ground's things in a key: a hill, a bush and a tuft. */
const BUSY_KEY = '<path d="M0.4,3C1,1.6 2.2,1.6 2.8,3A1.2,0.3 0 0 1 0.4,3Z" fill="#cfe3b0" stroke="#5f9e7c" stroke-width="0.12"/>' +
  '<path d="M3,3C3,2 4.4,2 4.4,3Z" fill="#5fa59a" stroke="#23262c" stroke-width="0.1"/><path d="M1.2,1.4L1.6,1.9L1.6,1.1M1.6,1.9L2,1.4" fill="none" stroke="#4a9d9c" stroke-width="0.14" stroke-linecap="round"/>';
/**
 * What is built on the site in a colour model: its use's colour in the style's palette. Canary, whose neighbours
 * stand in their zones' ePlanning colours at full strength, takes a colour none of them does: the lemon of its zoning
 * palette (SP2's) for the homes (Z. 2026-11: "in canary make it yellow", then "choose a different yellow from the
 * Canary palette"), and its shops' and offices' floors in their zones' colours.
 */
function massFill(u: Use): string {
  if (deckLook().zones === 'lep') return u === 'residential' ? zoneFill('SP2') : vivid(zoneFill(USE_ZONE[u]), 0.45, 0.5);
  const c = deckLook().categories.find((x) => x.id === USE_CATEGORY[u]);
  return c ? tint(c.fill, Math.min(1, c.opacity + 0.35)) : USE_FILL[u];
}
/** What stands on the site today in a colour model: the activity family's tint; Canary's yellow. */
const massStanding = () => (deckLook().zones === 'lep' ? zoneFill('SP2') : tint(INK.orange.deep, 0.42));
/**
 * The walls of what is on the site where Canary draws it in colour (axonometric.ts WallRule): lit from the reader's
 * right on every site, not from the massings' north-west. Its lemon, the homes of a scheme and what stands today, in
 * the lemon's two yellows (CANARY_LEMON_WALLS); a shop's or an office's floors in their own colour and the massings'
 * cuts of it under the same light, so a building of several uses is lit from one side. Its massing pages
 * (massingScene) and its floors pages (explodedFloors, asShadedManner, the tier's key) read it here.
 */
const massWalls = (u: Use | 'standing'): WallRule => (u === 'residential' || u === 'standing' ? CANARY_LEMON_WALLS : READER_LIT_WALLS);
/**
 * The walls of the town on Canary's massing pages: every neighbour, every future's glass and the traffic's boxes
 * under the reader's light too (`all`, the scene's rule), each in its own colour and the massings' cuts of it, so
 * the whole page is lit from the reader's right as the scheme is; and a neighbour in a yellow by a rule of its own
 * (`of`), its turned wall and its lines a gold, not the olive a yellow cut toward black is (axonometric.ts
 * CANARY_YELLOW_WALLS). The floors page's town is not drawn by these: it keeps its greys and the massings' light.
 */
const townWalls = { all: READER_LIT_WALLS, of: (fill: string): WallRule | undefined => (isYellow(fill) ? CANARY_YELLOW_WALLS : undefined) };
/** Whether a massing marks a strata scheme among the neighbours (FEASIBILITY_ISO_TOWN=zones draws the zones alone). */
const strataMarked = () => process.env.FEASIBILITY_ISO_TOWN !== 'zones';
/** What is built on the site drawn in its line: on a plan, in a massing (drawing units), and in a key. */
const BUILT_LINE = { ink: '#000000', plan: 0.5, massing: 0.3, key: 0.35 };
/**
 * The same in a colour model: a fine dark line on its edges and a little firmer one round it, as the massings were
 * drawn before the white model. Its colour tells what is built from the town; the heavy black outline was there so a
 * white scheme stood out among white neighbours.
 */
const MASS_LINE = { ink: '#1c1c1c', massing: 0.2, outline: { w: 0.24, ink: '#2e2e2e' } };
/**
 * The mix's lines (flamingoMix), on the massing pages and the floors pages alike. Round every neighbour the gold,
 * 0.09 m as drawn, the two-colour model's own width (DUO.edgeW): a wider one hid, under it, the last sliver of a fence
 * bay the massings draw (the 0.3 m they drew round a strata scheme, round every neighbour). The gold no longer tells
 * a strata scheme from the rest: the land page keys the strata schemes. Round the scheme, what stands on the site
 * and a floors page's tiers, the figures' dark line (DUO.edge): their edges 0.2 m as drawn, the firmer outline round
 * what is built on a massing 0.24 m.
 */
const MIX_LINE = { gold: '#d2952d', goldM: DUO.edgeW, ink: DUO.edge, schemeM: MASS_LINE.massing, outline: { w: MASS_LINE.outline.w, ink: DUO.edge } };
/**
 * A neighbour in the mix: the neutral of Flamingo's floors manner (floorManner.ts, its town), a paler one where its
 * height is not recorded, its walls shaded toward the manner's shade, outlined in the gold.
 */
const mixNeighbour = (known: boolean): { fill: string; shade?: string; edge: string } => {
  const T = floorMannerNamed('flamingo')!.town, fill = T.fill ?? '#ffffff';
  return { fill: known ? fill : T.tone?.unknown?.fill ?? fill, ...(T.tone?.shade ? { shade: T.tone.shade } : {}), edge: MIX_LINE.gold };
};
/** What a key says of the mix's town: the floors manner's words for its neutral, and the gold; one with no height recorded. */
const mixTownWords = () => ((W) => ({ town: `${W.town}, outlined in gold`, unrecorded: `${W.unrecorded} and dashed` }))(floorMannerNamed('flamingo')!.words);
/**
 * The mix's town in a key, as the drawings draw it: a block in the gold, its walls in the shade a wall turned from
 * the light takes, its roof as the model tops a neighbour (its fill lifted, axonometric.ts); beside it, paler and
 * dashed, one whose height is not recorded (`unrecorded`), each two thirds the size of the key's other blocks.
 */
const mixTownBlocks = (unrecorded: boolean): string => {
  const known = mixNeighbour(true), faint = mixNeighbour(false), walls = known.shade ?? known.fill, roofOf = (c: string) => shade(c, massingInks().gloss ? 1.3 : 1.12);
  const block = (fill: string, dash: string) => pairBlock(walls, walls, roofOf(fill), MIX_LINE.gold, 0.3).split('stroke-linejoin="round"/>').join(`stroke-linejoin="round"${dash}/>`);
  return unrecorded ? `<g transform="translate(-0.4,0.93) scale(0.667)">${block(known.fill, '')}</g><g transform="translate(2,0.93) scale(0.667)">${block(faint.fill, ' stroke-dasharray="0.75,0.45"')}</g>`
    : pairBlock(walls, walls, roofOf(known.fill), MIX_LINE.gold, 0.2);
};
/**
 * The feasibility's quieter inks, from the palette rather than greys: the neighbours in the transit family's tint, their
 * futures a lighter glass of it, what stands on the site in the activity family's, the envelopes and kerbs in the
 * transit ink.
 */
function feasibilityInks() {
  const B = INK.blue;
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
/** The site's line's ink: the style's site colour (Heron's black and white alone, black); Kingfisher's line model's deep blue, its dimensions' ink. */
export const siteLineInk = () => (kfLine() ? KF_LINE.deep : tpl().site);
/** The site's chain line at a width: its dashes in proportion. */
export const siteDash = (w: number) => SITE_LINE.dash.map((v) => Number(((v * w) / SITE_LINE.plan).toFixed(2)));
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
const treesNote = (b: FeasibilityBundle) => {
  // (Kingfisher's line model: its trees' kinds and its planting illustrative, KINGFISHER_TREES and _GROUND)
  const varied = !!(b.trees?.length && kfVariedTrees()), planted = kfPlanted();
  return (b.trees?.length
    ? ` Trees are crowns traced from the aerial photograph (NSW Imagery)${b.trees.some((t) => t.source !== 'aerial') ? ', plus trees recorded by OpenStreetMap or the council' : ''}. Their size is indicative. Streets are drawn kerb to kerb.`
    : '') + ' Vehicles, cyclists and pedestrians are there for scale, not counted.'
    + (varied || planted ? ` ${varied && planted ? 'Tree species and ground planting are' : varied ? 'Tree species are' : 'Ground planting is'} illustrative, not surveyed.` : '');
};
/** The photograph under the plan and the massing: where the style draws on the aerial and the deck read one over this site. */
const photoOf = (b: FeasibilityBundle): (AerialResult & { extent: Extent }) | null =>
  b.aerial?.tiles.length && b.aerial.extent ? (b.aerial as AerialResult & { extent: Extent }) : null;
/**
 * A zone's colour as a line: its bold colour, darkened where it is too light to carry a line on white (a yellow, a
 * pale green). The zones are shown by outlines alone, on white buildings: Z. 2026-11, after the neighbours went
 * black and white, "use colours for zoning for plan and isometry, but only on outlines; don't make very colourful
 * fills or shades". Heron, black and white and one colour, has none. FEASIBILITY_ZONE_EDGES=0 draws the plain outlines.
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
 * - `vivid` (FEASIBILITY_CANARY_ZONES=vivid): the zone's hue at the saturation of Canary's sun colours, what is built sky blue.
 * - `grey`: the zone's colour as mapped on the lines, the walls grey (FEASIBILITY_CANARY_ZONES=grey).
 */
type ZoneTone = 'pastel' | 'vivid' | 'grey' | 'bands';
function zoneTone(look: DeckLook): ZoneTone | null {
  if (look.id === 'kingfisher') return 'pastel';
  if (look.zones === 'lep') { const t = process.env.FEASIBILITY_CANARY_ZONES as ZoneTone | undefined; return t === 'pastel' || t === 'grey' || t === 'vivid' ? t : 'bands'; }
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
  // class a buyer must see in it; every class is on the land page. All of them in their colours, FEASIBILITY_ISO_TOWN=classes.)
  if (cls && look.id !== 'heron' && process.env.FEASIBILITY_ISO_TOWN !== 'zones') {
    if (cls !== 'strata' && process.env.FEASIBILITY_ISO_TOWN !== 'classes') return { line: null, shade: null };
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
export const SOLAR_TOWN = '#e2e2e2';
/** Whether a white model draws the neighbours' futures in blue: a path's own spread, in every style but Heron's. */
const futureBlue = (scheme: Scheme) => !scheme.facades && !scheme.camera && deckLook().id !== 'heron' && process.env.FEASIBILITY_ISO_TOWN !== 'zones';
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
  if (tone === 'vivid' && process.env.FEASIBILITY_ZONE_LINE !== 'vivid') return vividZone(zoneFill(zone));
  if ((tone === 'pastel' || tone === 'bands') && process.env.FEASIBILITY_ZONE_LINE !== 'vivid') return zoneFill(zone);
  // Where the style keeps the ePlanning colours (Canary): the zone's mapped colour itself, a swatch of its palette.
  // The massing's bold cut of it (zoneInk) brings R2's pink and R3's salmon to one red, which as
  // a fill passed and as a line is the same line; and a town outlined in that red is lost against the separations'
  // red figures and the height plane's red dashes. FEASIBILITY_ZONE_LINE=vivid draws the bold cut, to compare.
  // (exactly as mapped: Z. 2026-11, "swap for Canary"; it was a step darker, to carry a line on white)
  if (tone === 'grey' && process.env.FEASIBILITY_ZONE_LINE !== 'vivid') return zoneFill(zone);
  const c = zoneInk(zone, look);
  return c ? inkFor(c, 0.5) : null;
}
const zoneEdgesOn = () => process.env.FEASIBILITY_ZONE_EDGES !== '0' && deckLook().id !== 'heron';
/**
 * The white model's shade in a colour, not grey (Z. 2026-11, on the massing's grey walls: "try to make a colourful
 * volume shadow here, don't use grey"): the ink a wall turned from the light takes. `zone`: each neighbour its zone's
 * colour, lightened, what is built Canary's light blue; `blue`: every wall Canary's light blue; `warm`: the shadow
 * plan's peach; `grey`: as it was. FEASIBILITY_ISO_SHADE picks; Heron has its line model.
 */
type IsoShade = 'grey' | 'zone' | 'blue' | 'warm';
const isoShadeMode = (): IsoShade => (process.env.FEASIBILITY_ISO_SHADE as IsoShade | undefined) ?? 'zone';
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
/** The tier badges' ink in the deck's tables, set once for the sheet's CSS. */
/**
 * A plate's ring for the 3D drawing, a corner that barely turns left out: where it bends under 3° and stands under
 * 0.3 m off the line past it, the wall drew an edge down its face that is no corner (Z. 2026-12, Flamingo's affordable
 * bonus at Lidcombe: "check what happened there. the line there", a 1.6° bend 3.7 m from the top tier's corner).
 */
function straightened(rg: XY[]): XY[] {
  let out = rg;
  for (let again = true; again && out.length > 3;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const u = { x: b.x - a.x, y: b.y - a.y }, v = { x: c.x - b.x, y: c.y - b.y }, lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
      if (lu < 1e-9 || lv < 1e-9) { out = out.filter((_, j) => j !== i); again = true; break; }
      const turn = Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)) * 180 / Math.PI;
      const ac = Math.hypot(c.x - a.x, c.y - a.y), off = ac > 1e-9 ? Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / ac : 0;
      if (turn < 3 && off < 0.3) { out = out.filter((_, j) => j !== i); again = true; break; }
    }
  }
  return out;
}
const ENVELOPE = '#6a6a6a';
/** What stands on the site today, where a scenario keeps it. */

/**
 * What a page draws on the site: a scheme of the study's (its faces coloured by their hours of sun, where they were
 * read), or what stands there today, or neither (the site alone); `behind` turns the camera to the opposite corner,
 * so a compliance sheet's second view shows the faces the first hides.
 */
interface Scheme { y?: FeasibilityResult; facades?: FacadeFace[]; behind?: boolean; /** The town in white, so the scheme's colours read alone (the compliance sheets). */ mono?: boolean; /** How much town round the site the frame takes in, metres (FOCUS_M where unset). */ focusM?: number; standing?: { rings: XY[][]; heightM?: number; storeys?: number; kind?: string }[];
  /** A view from somewhere else than the massing's own corner: a view from the sun, at its bearing and altitude. With `lit`, the cells of `facades` in sun at that moment, face by face: each drawn in sun or in shadow, not in its hours. */
  camera?: { azimuthDeg: number; elevationDeg: number }; lit?: boolean[][];
  /** The drawing's scale, millimetres to the metre, where a set of views share one. */
  scale?: number }


/** The storey heights the study builds to: the bottom and the top of storey s. */
export const storeyZ = storeyLevels;

/**
 * The massing's axonometric (render/axonometric.ts): the camera off the main frontage's corner; the neighbours
 * each in its zone's colour, as the plan tints its lot, with its future over it; the proposal's tiers, or what
 * stands, in the site's own inks; the streets, the lots, the trees and the height plane.
 */
/** How much town round the site the massing's frame is fitted to, in metres beyond the site's bounds; the town runs on past the frame. */
const FOCUS_M = 40;
/** The outward normal of the site's main frontage, its longest: a massing's camera stands out along it. */
function frontNormalOf(s: FeasibilityStudy): XY {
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
/**
 * The ground of Canary's massings, what stands today and every option's: white (Z. 2026-12, of a massing on the cream
 * of its style, the streets white on it: "for canary. please make the background for whole image white"). The lots
 * and the verges are white as the streets are, so a street is told by its kerbs' blue line and the dashed line down
 * it, and a lot by its line, a grey that carries on white (the cream's tan was near the gold a strata scheme is
 * outlined in). The parks keep their green. The report's built form page keeps the cream (atlasKit massingInks).
 */
export const CANARY_PAPER = { ground: '#ffffff', lot: '#c4c4c4', road: '#ffffff' };
/** A path's massing, the whole page to itself: closer, the massing the larger for it (a page as high again shows no more of a frame its width governs). */
const FOCUS_FULL_M = 14;
/** The massing drawn in `box`; given `notes`, the drawing's notes (a height plane above the frame) go there to be set beside it, not on it. */
function axonometric(b: FeasibilityBundle, s: FeasibilityStudy, box: { x: number; y: number; w: number; h: number }, scheme: Scheme, id: string, notes?: { text: string; ink: string }[], seen?: AxoScene['seenOut']): string {
  return drawAxonometric({ ...massingScene(b, s, scheme), ...(notes ? { notesOut: notes } : {}), ...(seen ? { seenOut: seen } : {}) }, box, id);
}
/** The massing's scene: the town round the site and what stands or is proposed on it, as the axonometric draws them. */
export function massingScene(b: FeasibilityBundle, s: FeasibilityStudy, scheme: Scheme): AxoScene {
  const y = scheme.y;
  const Y = feasibilityInks();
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
  // (a colour model: a path's own page in every style but Heron's; the solar views and the white model are not)
  const inColour = !scheme.mono && !scheme.facades && look.id !== 'heron';
  // (Flamingo's mix, flamingoMix: what is on the site in the mix's dark line; the town its grey, each neighbour
  // outlined in the gold, unless FLAMINGO_TOWN=zones keeps the zones' colours. Not the solar access views, nor the
  // views from the sun)
  const mix = inColour && flamingoMix(), grey = inColour && greyTown();
  // (Canary's colour model: the walls of what is on the site by its wall rule, massWalls, and the town's by townWalls)
  const ruled = inColour && look.id === 'canary';
  const neighbours = b.context.map((cb, i) => {
    const cls = cb.capacity ? classOf.get(cb.capacity.address) : undefined;
    const nt = neighbourTone(cb, cb.controls?.zone, look, cls);
    const fill = zoneInk(cb.controls?.zone, look) ?? M.noHeight;
    const own = ruled ? townWalls.of(fill) : undefined;
    return {
      rings: [local(cb.rings[0] ?? [])].filter((rg) => rg.length >= 3),
      heightM: cb.known ? cb.heightM : undefined,
      fill, ...(own ? { walls: own } : {}),
      // (the white model's neighbours: each outlined in its zone's colour, or its storeys', its walls shaded in it)
      // (not on the solar access views: every building round the scheme grey, the colour the facades' sun alone)
      // (not in Kingfisher's line model either: its neighbours grey, dotted, as Heron's are black; or, its town in
      // colour (KINGFISHER_TOWN line or tint), each in a line of its zone's colour, a strata scheme in its class's)
      ...(scheme.mono && !scheme.facades && zoneEdgesOn() && !kfLine() && nt.line ? { edge: nt.line } : {}),
      // (its zone written on it, for the key to name the zones each colour stands for among the neighbours it shows)
      ...(scheme.mono && !scheme.facades && kfColourTown() ? { edge: kfNeighbourPen(cb.controls?.zone), ...(cb.controls?.zone?.trim() ? { zone: cb.controls.zone.trim().toUpperCase() } : {}), ...(cls === 'strata' && strataMarked() ? { ring: lineOf(landInks().strata) } : {}) } : {}),
      // (not on the solar access views: their colour is the facades' sun)
      ...(scheme.mono && !scheme.facades && nt.shade ? { shade: nt.shade } : {}),
      // (a colour model's neighbour is in its zone's colour: a strata scheme, the one class of ownership a buyer must
      // see in a massing, has a line of its class's colour round it)
      // (Flamingo's mix: its grey, paler where its height is not recorded, outlined in the gold, every one)
      ...(grey ? mixNeighbour(cb.known && cb.heightM > 0) : {}),
      ...(!grey && inColour && cls === 'strata' && strataMarked() ? { edge: lineOf(landInks().strata) } : {}),
    };
  });
  const z = y ? storeyZ(y) : undefined;
  const builtLine = mix ? { ink: MIX_LINE.ink, massing: MIX_LINE.schemeM } : inColour ? MASS_LINE : BUILT_LINE;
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
    const fill = inColour ? massFill(t.use) : useFill(t.use);
    const roofFill = cells.length ? '#ffffff' : fill;
    built.push({ rings: cells.length ? t.plate : t.plate.map(straightened), z0: z.bottom(t.from), z1: z.top(top), fill, roofFill, edge: builtLine.ink, edgeW: builtLine.massing, ...(SOLAR ? { edgeMm: SOLAR.edge } : {}), ...(!inColour && !scheme.facades && isoShadeOf(undefined, look, true) ? { shadeInk: isoShadeOf(undefined, look, true)! } : {}), ...(ruled ? { walls: massWalls(t.use) } : {}), windows: true, storeys: Array.from({ length: top - t.from }, (_, i) => z.top(t.from + i)), ...(cells.length ? { cells } : {}) });
  });
  // What stands, at its recorded height, its storeys ruled; one with none recorded at a nominal two, dashed.
  for (const e of scheme.standing ?? []) {
    const known = !!(e.heightM || e.storeys);
    const top = e.heightM ?? (e.storeys ? e.storeys * 3.1 : 6.2);
    // (its storeys as the labels and the table count them, standingStoreys: a roof off its height)
    const n = standingStoreys({ ...e, heightM: top }) ?? 1;
    // (Heron's line model draws a tone as a hatch, the closer the darker: what stands on the site in a close one, as the report's built form draws it)
    const stands = inColour ? massStanding() : Y.standing;
    built.push({ rings: e.rings, z0: 0, z1: top, fill: look.id === 'heron' ? '#b0b0b0' : stands, ...(look.id === 'heron' ? {} : { roofFill: stands }), ...(!inColour && !scheme.facades && isoShadeOf(undefined, look, true) ? { shadeInk: isoShadeOf(undefined, look, true)! } : {}), ...(ruled ? { walls: massWalls('standing') } : {}), edge: builtLine.ink, edgeW: builtLine.massing, ...(SOLAR ? { edgeMm: SOLAR.edge } : {}), dashed: !known, windows: known, storeys: Array.from({ length: n - 1 }, (_, i) => ((i + 1) * top) / n) });
  }
  const scene: AxoScene = {
    ring: s.ring, frontNormal: { x: nx, y: ny }, reach, neighbours, built, ...(ruled ? { walls: townWalls.all } : {}),
    roads: b.roads.filter((r) => !r.tunnel).map((r) => ({ coords: local(r.coords), hierarchy: r.hierarchy, name: r.name })),
    kerbs: (b.kerbs ?? []).map((kl) => local(kl.coords)),
    lots: parcelsOf(b).map((lot) => ({ rings: lot.rings.map(local), park: lot.zone ? zoneToCategory(lot.zone) === 'openSpace' : false })),
    trees: (b.trees ?? []).map((tr) => ({ p: s.toLocal(tr.lon, tr.lat), r: Math.max(1.2, Math.min(8, tr.canopyM / 2)) })),
    hob: s.hob?.metres && !scheme.facades ? { metres: s.hob.metres, note: `HEIGHT OF BUILDING PLANE, ${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}, ` : ''}${fmt(Math.round(s.hob.metres))}m ABOVE GROUND, IS OUT OF FRAME` } : undefined,
    // (no tier envelopes in any style: the height plane alone, a simple box, says what the controls allow. Z. 2026-12:
    // "simplify the envelope", "the envelope should solidified with every style")
    envelopes: [],
    // (the neighbours' futures: the headroom over the town, in the style's blue on a path's own spread; grey on the solar views)
    inks: { site: siteInk(), future: scheme.mono ? (futureBlue(scheme) ? tint(paletteRamp()[0], 0.22) : '#ffffff') : Y.future, futureEdge: scheme.mono ? (futureBlue(scheme) ? paletteRamp()[0] : '#8f8f8f') : Y.futureEdge, ...(scheme.mono && futureBlue(scheme) ? { futureOpacity: 0.6, futureEdgeW: 0.22 } : {}), envelope: Y.envelope, kerb: Y.kerb, siteLine: ((mm: number) => ({ ink: siteLineInk(), w: mm, mm, dash: siteDash(mm) }))(SOLAR ? SOLAR.site : SITE_LINE.massing) },
    ...(SOLAR ? { silhouetteMm: SOLAR.outline, ...(look.id === 'heron' ? {} : { townFill: SOLAR_TOWN }) } : {}),
    ...(inColour ? { silhouetteLine: mix ? MIX_LINE.outline : MASS_LINE.outline } : {}),
    ...(grey ? { townEdgeW: MIX_LINE.goldM } : {}),
    ...(inColour && look.id === 'canary' ? { paper: CANARY_PAPER } : {}),
    mono: scheme.mono,
    // (a path's own spread keeps the style's trees, people and traffic; the solar access views stay white, their colour the facades' sun)
    ...(scheme.mono && !scheme.facades && process.env.FEASIBILITY_ISO_ENTOURAGE !== 'white' ? { entourage: 'style' as const } : {}),
    // (a view from the sun is today's town alone, as its count is: no future over it, no tree, no traffic)
    futures: scheme.camera ? [] : s.future.buildings.map((fb) => ({ rings: [fb.ring], heightM: fb.heightM })),
    ...(scheme.camera ? { camera: scheme.camera, bare: true, ...(scheme.scale ? { scale: scheme.scale } : {}) } : {}),
    // (always: white in a white town, what is built is told by its heavy black outline)
    silhouette: true,
    treesOnSite: !scheme.y,
    focusM: scheme.focusM ?? FOCUS_M,
  };
  return scene;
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
export const statusInks = (): Record<'clear' | 'blank' | 'short', string> =>
  deckLook().id === 'heron' ? { clear: '#1a1a1a', blank: '#1a1a1a', short: deckLook().accent } : { clear: '#2f8f55', blank: '#c98a12', short: '#c8372d' };
/** The neighbours' shadows' ink: a neutral grey, so only the envelope's own shadow, in the site's accent, carries a colour. */
const shadowInk = () => '#3a3c41';
/** Each hour's shadow at this opacity, the hours laid over each other, as the report lays them; n hours deep, the tint this. */
const HOUR_ALPHA = 0.16;
/** What is asked of a separation, written small under its line: a grey, so the distance reads first. */
const DIM_ASKED_INK = '#6a6a6a';
/** A contour band of the envelope's shadow: nearly opaque, the lot lines faint through it. */
const BAND_OPACITY = 0.88;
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
/**
 * Kingfisher's land page in line, not in fills (Sami 2026-12: "page 3 with map should be done more like bitmap.
 * colourfull lines rather then fills"): each property a hatch of fine lines in its class's colour over white, a band of
 * that colour drawn just inside its boundary, the buildings white in a line of it. Each class's hatch runs its own way
 * (one owner falling, a strata scheme rising, low potential level), so they read apart in black and white too.
 * KINGFISHER_LAND=fill draws the page in tints as before.
 */
const landLines = () => deckLook().id === 'kingfisher' && process.env.KINGFISHER_LAND !== 'fill';
/** The land page's lines, mm: the hatch's step and weight (before the kit's PATTERN_SCALE and _WEIGHT), the band inside a boundary (half of it shows), a building's outline. */
const LAND_LINE = { step: 0.62, w: 0.11, band: 0.9, building: 0.42 };
const LAND_HATCH: Record<LandClass, Fill['kind']> = { open: 'hatch', strata: 'rise', locked: 'hlines' };
/** Each class's pen: its colour deepened to read as a line at hatch width. */
const LAND_PEN = (): Record<LandClass, string> => { const LI = landInks(); return { open: inkFor(LI.open, 0.5), strata: inkFor(LI.strata, 0.55), locked: '#9a9a9a' }; };
/** A property in line: its hatch, and its band, clipped to it. */
function landLineShape(d: string, cls: LandClass, bb: { x0: number; y0: number; x1: number; y1: number }, k = 1): string {
  const ink = LAND_PEN()[cls], id = `land-${cls}-${++LAND_CLIP}`;
  return `<g data-land="${cls}" data-land-line="1">${fillShape(d, bb, { bg: '#ffffff', kind: LAND_HATCH[cls], ink, step: LAND_LINE.step, w: LAND_LINE.w, rule: 'nonzero' }, k)}`
    + `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="none" stroke="${ink}" stroke-width="${(LAND_LINE.band / k).toFixed(3)}" stroke-linejoin="round" clip-path="url(#${id})"/></g>`;
}
let LAND_CLIP = 0;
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
function planView(b: FeasibilityBundle, s: FeasibilityStudy, box: { x: number; y: number; w: number; h: number }, scheme: Scheme, id: string,
  opts: { room?: number; inset?: number; keepOut?: [number, number, number, number][];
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
  const Y = feasibilityInks();
  // Heron draws a line plan, after an architect's site plan: every building white in a heavy black outline, the
  // trees circles with their centres marked, the kerbs and the lot lines fine and grey, the parks in a light hatch
  const linePlan = look.id === 'heron';
  const within = (p: XY, rs: XY[][]) => rs.filter((rg) => inRing(p, rg)).length % 2 === 1;
  // Each lot in its zone's tint, as the style's context sheet tints the
  // land, the lots alone so the streets stay white; the site is left to its
  // own marks.
  if (!greyPlan && !opts.bw) {
    const byKey = new Map<string, { fill: Fill; ds: string[] }>();
    for (const pc of parcels) {
      if (pc.site) continue;
      // Heron's line plan (the paths' plans, no photograph): the land left white, the parks alone in a light hatch;
      // each lot's zone is written on it
      const lf = linePlan ? (pc.zone && zoneToCategory(pc.zone) === 'openSpace' ? { key: 'openSpace', fill: LINE_PARK } : null) : lotFill(pc.zone, look);
      if (!lf) continue;
      (byKey.get(lf.key) ?? byKey.set(lf.key, { fill: lf.fill, ds: [] }).get(lf.key)!).ds.push(...pc.local.map(path));
    }
    const bb = { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h };
    for (const { fill, ds } of byKey.values()) out.push(fillShape(ds.join(''), bb, fill));
  }
  // The land as a buyer reads it: each property in a tint of its class's colour, under the lot lines and the buildings.
  const landLocal = (opts.land ?? []).map((lp) => ({ lp, local: lp.rings.map((rg) => rg.map(([lon, lat]) => s.toLocal(lon, lat))) }));
  // (a path a ring: the register repeats a strata scheme's polygon, wound either way, and one path of them all cancels itself)
  // (Kingfisher's in line, landLines: each property hatched in its class's colour on white, a band of that colour
  // just inside its boundary, as a pen plotter would draw it; no colour laid flat)
  const landPen = landLines() && !!opts.land;
  for (const { lp, local } of landLocal) if (!lp.isSite) for (const rg of local.slice(0, 1)) out.push(landPen ? landLineShape(path(rg), landClass(lp), { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h })
    : `<path data-land="${landClass(lp)}" d="${path(rg)}" fill="${tint(landInks()[landClass(lp)], LAND_TINT)}"/>`);
  const lotLine = greyPlan || opts.bw ? 'stroke="#b4b4b4" stroke-width="0.12"' : look.lots === 'white' ? 'stroke="#ffffff" stroke-width="0.3"' : `stroke="${t.road}" stroke-width="0.15" opacity="0.6"`;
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
  if (linePlan && !opts.study && b.trees?.length) {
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
  else if (linePlan) { if (blds.length) out.push(`<path d="${blds.map(path).join('')}" ${LINE_BUILDING}/>`); }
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
  // (Kingfisher's land page in line: each building white in a line of its property's class's colour, grey off them)
  else if (landPen && blds.length) {
    const byInk = new Map<string, string[]>();
    for (const rg of blds) {
      const c = centre(rg), lp = landLocal.find((x) => !x.lp.isSite && x.local.slice(0, 1).some((r) => inRing(c, r)))?.lp;
      const ink = lp ? LAND_PEN()[landClass(lp)] : '#8c8c8c';
      (byInk.get(ink) ?? byInk.set(ink, []).get(ink)!).push(path(rg));
    }
    for (const [ink, ds] of byInk) out.push(`<path data-land-building="1" d="${ds.join('')}" fill="#ffffff" stroke="${ink}" stroke-width="${LAND_LINE.building}" stroke-linejoin="round"/>`);
  }
  else if (opts.bw && blds.length) out.push(`<path d="${blds.map(path).join('')}" ${BW_BUILDING[opts.bw]}/>`);
  else for (const rg of blds) {
    const zone = parcels.find((pc) => !pc.site && within(centre(rg), pc.local))?.zone;
    // on paper in the aerial styles, each building a light cut of its zone's colour, as the massing above colours it
    const zi = zoneInk(zone, look);
    const cat = zone ? zoneToCategory(zone) : null, c = cat ? look.categories.find((x) => x.id === cat) : undefined;
    const ink = c?.figure ?? c?.stroke ?? (look.buildings === 'white' ? t.road : '#d9d9d6');
    out.push(look.buildings === 'grey' ? `<path d="${path(rg)}" fill="${zi ? tint(zi, 0.7) : Y.context}" stroke="#ffffff" stroke-width="0.3" stroke-linejoin="round"/>`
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
  // (nor one that runs on through that nearer building itself, wherever along its wall the nearer one is dimensioned: a
  // review found 16.4 m, holding, drawn across a building 8.3 m away whose own figure stood 6 m along the wall)
  const endsOn = (o: (typeof dimAll)[number]) => blds.filter((rg) => rg.some((u, i) => segDist(o.dm.b, u, rg[(i + 1) % rg.length]) < 0.3));
  const dimGeo = dimAll.filter((g) => !(g.dm.holds && dimAll.some((o) => o !== g && o.len < g.len && (offLine([o.x2, o.y2], g) || endsOn(o).some((rg) => lengthInside(g.dm.a, g.dm.b, [rg]) >= 1)))));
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
      : [`NO. ${numberLine(pc.numbers!)}`, opts.bw ? '' : [pc.zone, pc.hob ? hobLine(pc.hob) : ''].filter(Boolean).join(' · ')].filter(Boolean);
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
    lines.forEach((t, i) => out.push(`<text x="${px.toFixed(2)}" y="${(y0 + i * LH).toFixed(2)}" text-anchor="middle" font-size="${i ? F2 : F1}" font-weight="${i ? 400 : 700}" fill="${opts.bw === 'black' && onBuilding ? '#ffffff' : landPen && lp ? LAND_PEN()[landClass(lp)] : '#111111'}">${esc(t)}</text>`));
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

/** How much of the line a to b, metres, lies inside a footprint (its rings, a hole out), read every quarter metre. */
function lengthInside(a: XY, b: XY, rings: XY[][]): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(2, Math.ceil(len / 0.25));
  let inside = 0;
  for (let j = 1; j < n; j++) { const q = { x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n }; if (rings.filter((rg) => inRing(q, rg)).length % 2 === 1) inside++; }
  return (inside * len) / n;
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
export function scenarioRows(b: FeasibilityBundle, s: FeasibilityStudy = feasibilityStudy(b)): Scenario[] {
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
  const fill = (y: FeasibilityResult) => (y.gfa > 0 ? {
    storeys: fmt(y.storeys), heightM: Math.round(y.heightM * 10) / 10, gfa: sqm(y.gfa),
    fsr: A ? `${(y.gfa / A).toFixed(2)}:1` : undefined,
    units: y.units.total ? fmt(y.units.total) : undefined,
    parking: y.parking.total ? fmt(y.parking.total) : undefined,
  } : {});
  // (its words from the controls it is over and the height it is rebuilt to: rebuiltAgainst, atItsHeight)
  if (s.retained) out.push({
    id: 'rebuiltAsStands', label: 'REBUILT TO WHAT STANDS',
    note: ((g) => `what stands, kept and refurbished or rebuilt on its footprint ${atItsHeight(s.retained!, ex) ? 'to its height' : 'at its storeys'}: ${g.over.length
      ? `over the LEP's ${g.over.join(' and ')}${g.within.length ? `, within its ${g.within.join(' and ')}` : ''}, a clause 4.6 variation argued on the bulk that stands`
      : g.within.length ? `within the LEP's ${g.within.join(' and ')}` : 'a clause 4.6 variation argued on the bulk that stands, where it is over the LEP\'s controls'} (existing use rights for a use the zone has dropped); to confirm with a planner`)(rebuiltAgainst(b, s, s.retained)),
    ...fill(s.retained), ok: null,
  });
  // A zone that takes no building type studies none: its path is drawn (the height plane) but holds no floor area, so it is not ticked.
  const c = b.controls;
  out.push(s.noScheme
    ? { id: 'withinControls', label: 'WITHIN THE CONTROLS — NOT DRAWN', note: noSchemeSentence(b, s) }
    : {
      id: 'withinControls', label: 'WITHIN THE CONTROLS — DRAWN',
      note: s.base.archetype === 'none'
        ? `${c.zoneCode ?? 'the zone'} permits no residential flat building, shop-top housing or office building, so no building is studied${c.fsr && A ? `: the floor space ratio gives ${sqm(c.fsr * A)} alone` : ''}`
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
        ? `the study's feasible footprints within the LEP's height and FSR and the ADG's separations: ${r.layout}, the most floor area whose apartments meet ADG 4A (${pc} with ${h} h, ${none} none)`
        : `the nearest the study's feasible footprints come to ADG 4A within the LEP's height and FSR: ${r.layout} (${pc} with ${h} h, ${none} none)`,
      ...fill(r.y), ok: r.complies,
    });
  }
  // The Housing SEPP's low and mid-rise housing controls, where they give the whole site a scheme the LEP does not.
  // Its mark is the dash, as the bonus's is: it rests on the site's eligibility, which is to confirm with a planner
  // (the 800 m read as a straight line, the land the policy leaves out not checked). It was ticked, the one page that
  // called it compliant, while its own page ended "Eligibility to confirm".
  if (s.lmrY && s.lmr) {
    const l = s.lmr;
    out.push({
      id: 'lowMidRise', label: 'LOW AND MID-RISE HOUSING',
      note: `the Housing SEPP's low and mid-rise housing controls ${l.distanceM <= 0 ? `in the ${l.name}` : `${fmt(l.distanceM)} m from the ${l.name}`}: a residential flat building to ${fmt(l.hobM ?? 0, 1)} m and ${fmt(l.fsr ?? 0, 2)}:1 across the whole site, on a lot of at least ${LMR_LOW_RISE.minLotSqm} m² and ${LMR_LOW_RISE.minLotWidthM} m wide, drawn as one volume to its setbacks and its height`,
      ...fill(s.lmrY), ok: null,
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
// The feasibility prints as the site report does: A3 spreads, the left page for
// what is said — the figures, the tables, the key — and the right for the
// drawings. The first spread sets the paths side by side over the site and
// its neighbours; each path then has its own spread, its massing over its
// plan; the last holds the controls table and the assumptions.

/** The right page's field, for the table that sits in its margins: its left, width, top and foot (the booklet's spread). */
const RX = 222, RW = 186, RTOP = 11.6, RFOOT = 285;
/**
 * The drawings' box, which they run to the edges of, as the report's maps do: the slides' frame's figure, or the
 * booklet's right page (render/slideFrame.ts). `PAGE_Y`, its top on the page: a drawing's `top` is measured from it.
 */
export let PAGE_X = 210, PAGE_W = 210, PAGE_H = 297, PAGE_Y = 0;
/** The name over a drawing: the report's white box in its corner, 8 mm in (the frame's: flush). */
const LABEL_IN = 8;
/** The 3D town's box in the drawing's: under the drawing's name, its edges 2 mm in. */
let MASSING_BOX = { x: 2, y: LABEL_IN + 9, w: PAGE_W - 4, h: PAGE_H - LABEL_IN - 11 };

export const area = (v: number) => `${fmt(Math.round(v))} m²`;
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
const lotCount = (b: FeasibilityBundle) => (b.lotDescription ?? '').split(';').filter((x) => x.trim()).length;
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
const standsFloor = (s: FeasibilityStudy, ex: { gbaSqm?: number } | undefined): { sqm: number; gba: boolean } | undefined =>
  (s.standing?.gfa ? { sqm: s.standing.gfa, gba: false } : ex?.gbaSqm ? { sqm: ex.gbaSqm, gba: true } : undefined);
const storeyWord = (n: number) => `${n} ${n === 1 ? 'storey' : 'storeys'}`;
/**
 * The storeys of what stands in words, each building's as the site plan labels it (standingStoreys): a range where
 * they differ, "1 to 3 storeys", else "about 2 storeys". The tallest's count was given to all, "three buildings of
 * about 2 storeys" beside a plan of one, one and two.
 */
const standsStoreysSaid = (b: FeasibilityBundle, ex: { count: number; storeys?: number }): string | undefined => {
  if (!ex.storeys) return undefined;
  const counts = (b.existing ?? []).map((e) => standingStoreys(e)).filter((v): v is number => v !== undefined);
  const fewest = counts.length ? Math.min(...counts) : 0;
  return ex.count > 1 && fewest && fewest < ex.storeys ? `${fewest} to ${ex.storeys} storeys` : `about ${storeyWord(ex.storeys)}`;
};
const ARCH_SHORT: Record<FeasibilityResult['archetype'], string> = {
  residential: 'Residential flat building', mixed: 'Shop-top housing', commercial: 'Commercial building', none: 'No type studied for this zone',
};
const SCENARIO_TITLE: Record<Scenario['id'], string> = {
  standsToday: 'Existing buildings', rebuiltAsStands: 'Rebuilt as existing', withinControls: 'Within the controls', reshaped: 'Reshaped to comply', tod: 'TOD controls', lowMidRise: 'Low and mid-rise housing', affordableBonus: 'Affordable housing bonus', envelopeToHeight: 'Envelope to the height',
};

/** The ✓, the ✗ or the dash of a compliance cell, in black on every page (the review of 2026-12-16: "black, everywhere"). */
export function okMark(ok: boolean | null | undefined, inline = false): string {
  if (ok === undefined) return '';
  const body = ok === null ? '<line x1="1" y1="2" x2="4" y2="2" stroke="#000000" stroke-width="0.45"/>'
    : ok ? `<path d="M0.6,2.1 L1.9,3.3 L4.4,0.6" fill="none" stroke="#000000" stroke-width="0.55" stroke-linecap="butt" stroke-linejoin="miter"/>`
      : `<path d="M1,0.6 L4,3.4 M4,0.6 L1,3.4" stroke="#000000" stroke-width="0.55" stroke-linecap="butt"/>`;
  return `<svg class="mk${inline ? ' in' : ''}" viewBox="0 0 5 4" width="3.4mm" height="2.7mm" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/** A tier's number, as the plan draws it. */
/** A tier's number in its ring, in the inks of the drawing's rings where it keys a drawing (and its ring as heavy as theirs, `w` times the rule's, the number kept in its middle). */
const tierKey = (n: number, inks?: { ring: string; text: string; w?: number }) => `<span class="ytier"${inks ? ` style="border-color:${inks.ring};color:${inks.text}${inks.w && inks.w !== 1 ? `;border-width:${+(0.25 * inks.w).toFixed(4)}mm;line-height:${+(2.95 - 0.5 * (inks.w - 1)).toFixed(4)}mm` : ''}"` : ''}>${n}</span>`;

/** A table's row; `note`, a line of small print across the table under it (what a criterion asks, in full), kept with its row. */
export interface TRow { cells: string[]; cls?: string; note?: string }
/**
 * A table in the template's manner: grey 6 pt heads, a hairline under each row; `r` marks a column set right. Cells are HTML.
 * `fixed` holds the columns to their widths whatever the cells hold, so a table met on page after page stands the same on each.
 */
export function ytable(cols: { head: string; r?: boolean; w?: string }[], rows: TRow[], fixed = false): string {
  const cg = `<colgroup>${cols.map((c) => `<col${c.w ? ` style="width:${c.w}"` : ''}>`).join('')}</colgroup>`;
  const head = `<tr>${cols.map((c) => `<th${c.r ? ' class="r"' : ''}>${esc(c.head)}</th>`).join('')}</tr>`;
  const body = rows.map((row) => `<tr${row.cls || row.note ? ` class="${[row.cls, row.note ? 'noted' : ''].filter(Boolean).join(' ')}"` : ''}>${row.cells.map((c, i) => `<td${cols[i]?.r ? ' class="r"' : ''}>${c}</td>`).join('')}</tr>` +
    (row.note ? `<tr class="yn"><td colspan="${cols.length}">${esc(row.note)}</td></tr>` : '')).join('');
  return `<table class="yt${fixed ? ' yf' : ''}">${cg}<thead>${head}</thead><tbody>${body}</tbody></table>`;
}

/**
 * A drawing's name, in the white box the report sets in a map's corner; `top` is the drawing's; `ink`, its words' where
 * they are not the deck's. `notes`, what the drawing has to say of itself (a plane above its frame), on a line of
 * their own under it, each in its ink; the label sets its words in capitals, and a height's metre is kept a small m
 * (a review read "29M" as 29 million: drawn on the drawing, the note said "29m").
 */
const mapLabel = (top: number, parts: string[], ink?: string, notes: { text: string; ink: string }[] = []) =>
  `<div class="abs maplabel" style="left:${PAGE_X + FRAME.labelIn}mm;top:${PAGE_Y + top + FRAME.labelIn}mm${ink ? `;color:${ink}` : ''}">${esc(parts.filter(Boolean).join(' · '))}${notes.length ? `<br>${notes.map((n) => `<span data-drawing-note style="color:${n.ink}">${metresSmall(esc(n.text))}</span>`).join(' · ')}` : ''}</div>`;
/** A metre after a figure, in words set in capitals, kept a small m: "29m", "RL 52.4, 29m". */
const metresSmall = (html: string) => html.replace(/(\d)m\b/g, '$1<span style="text-transform:none">m</span>');

/** The box the name covers, in the drawing's millimetres, for the plan's own words to keep off (6 pt tracked caps, padded). */
const labelBox = (parts: string[]): [number, number, number, number] =>
  frameOn() ? [0, 0, parts.filter(Boolean).join(' · ').length * 1.42 + 5, 6]
    : [LABEL_IN - 1, LABEL_IN - 1, LABEL_IN + parts.filter(Boolean).join(' · ').length * 1.42 + 6, LABEL_IN + 5.5];

/** A drawing across the right page, edge to edge, from `top` down `h`; drawn into a box at the origin. */
const bleedFigure = (top: number, h: number, inner: string) =>
  `<svg class="abs" style="left:${PAGE_X}mm;top:${PAGE_Y + top}mm" width="${PAGE_W}mm" height="${h}mm" viewBox="0 0 ${PAGE_W} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}" fill="${tpl().ink}">${inner}</svg>`;

/** The deck's inks for this render: the family its figures are drawn in (the style's accent's), its narrative's ink, its site's pen. */
/** What a page says in words, on the left and over its figures: black in every look, never the accent (Z. 2026-12: "dont use red text on left side. make it black please"; of the sun eye views' sentence, "same with this here"). */
export const SAYS_INK = '#000000';
/**
 * Words set so that no line of a block is a word alone: the last two words held together, a figure with its unit
 * ("2 m contours", "9 am – 3 pm"), a page with its number, and "not" with its word ("not surveyed"). Shorter keys
 * and notes stand larger on the page (the key closes up only when the column over it is long), and their last words
 * fell on lines of their own: "SURVEYED", "lack.", "17.". The words are not changed; only where a line may break.
 */
export const tied = (t: string): string => t
  .replace(/(\d) (m²?|am|pm|h)(?![\w²])/g, '$1\u00a0$2')
  // (a break is allowed after a dash even before a no-break space; a word joiner holds it)
  .replace(/(\d\u00a0(?:am|pm)) – (\d)/g, '$1\u00a0–\u2060\u00a0$2')
  .replace(/\b(pages?) (\d)/g, '$1\u00a0$2')
  .replace(/\b(not) (\w)/gi, '$1\u00a0$2')
  .replace(/ (\S+\s*)$/, '\u00a0$1');

export function inks() {
  const look = deckLook();
  return { look, F: look.family, accent: look.accent, site: look.accent };
}

/** The key's swatches, in its 5 × 3.6 box. */
function keySwatches() {
  const { look, site } = inks();
  const t = tpl();
  const Y = feasibilityInks();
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

export interface Path { sc: Scenario; y?: FeasibilityResult }

/**
 * The LEP's controls the path that rebuilds what stands is over, and those it keeps within, of the two its page
 * measures it against: the height of building and the floor space ratio, by the same tests as its table's marks. Its
 * words are built from them. They said it was over both wherever it was drawn: on 86, 88-90, 94 Maroubra Road it is
 * over the 9.5 m height (10.8 m) and under the 0.50:1 (0.41:1, its own table beside the words said so), a path
 * there because the zone, R2, takes no flat building at all, not because what stands is over the ratio.
 */
function rebuiltAgainst(b: FeasibilityBundle, s: FeasibilityStudy, y: FeasibilityResult): { over: string[]; within: string[] } {
  const A = b.siteAreaSqm ?? 0, fsr = b.controls.fsr, hob = s.hob?.metres;
  const over: string[] = [], within: string[] = [];
  if (hob && y.heightM) (y.heightM > hob + 1e-6 ? over : within).push('height of building');
  if (fsr && A && y.gfa) (y.gfa > fsr * A + 1 ? over : within).push('floor space ratio');
  return { over, within };
}
/**
 * Whether the path that rebuilds what stands stands at the height read of what stands, to the tenth of a metre the
 * pages give. It is rebuilt at the storeys what stands is read at, each the study's floor to floor with its roof over
 * the top one, which need not come to the height measured: 10.8 m on Maroubra Road, where what stands is 10.4 m, and
 * its page said it was rebuilt "to the height it stands at".
 */
const atItsHeight = (y: FeasibilityResult, ex?: { heightM?: number }) => !!ex?.heightM && Math.round(y.heightM * 10) === Math.round(ex.heightM * 10);
/** The zone, where it is why the LEP's controls give the site no scheme at all: it takes no building type the study draws. */
const noneInZone = (b: FeasibilityBundle, s: FeasibilityStudy) => (s.base.archetype === 'none'
  ? `${b.controls.zoneCode ?? 'the zone'} permits no residential flat building, shop-top housing or office building` : '');
/** The rebuilt path's foot: what it keeps and what it needs, from the controls it is over (rebuiltAgainst). */
function rebuiltBasis(b: FeasibilityBundle, s: FeasibilityStudy, y: FeasibilityResult): string {
  const { over, within } = rebuiltAgainst(b, s, y), zone = noneInZone(b, s);
  return `This option keeps the existing bulk, more floor area than a scheme within the LEP controls${zone ? ` (none here: ${zone})` : ''}. ${over.length
    ? `It is over the LEP's ${over.join(' and ')}${within.length ? ` but within its ${within.join(' and ')}` : ''}, so it needs a clause 4.6 variation (unless kept and refurbished) and existing use rights`
    : within.length ? `It is within the LEP's ${within.join(' and ')}, so it needs no clause 4.6 variation, but it needs existing use rights`
      : 'Where it is over the LEP\'s controls, it needs a clause 4.6 variation (unless kept and refurbished) and existing use rights'} where the zone no longer permits the use. To be confirmed with a planner.`;
}
/**
 * The rebuilt path's narrative: what it holds, rebuilt at the storeys what stands is read at; where that is not the
 * height measured, why (its storeys at the study's floor to floor, the roof over them); and what it needs, from the
 * controls it is over (rebuiltAgainst). It said "rebuilt on its footprint to the height it stands at" and "Over the
 * LEP's height and floor space ratio" wherever it was drawn.
 */
function rebuiltNarrative(b: FeasibilityBundle, s: FeasibilityStudy, y: FeasibilityResult, size: string, has: string): string {
  const ex = existingSummary(b.existing ?? []), { over, within } = rebuiltAgainst(b, s, y);
  const at = atItsHeight(y, ex);
  const rights = y.archetype === 'residential' && s.base.archetype === 'none' ? ', and existing use rights, as the zone no longer permits apartments' : '';
  const more = y.units.total - s.base.units.total;
  return brief([
    `With the existing ${ex?.count === 1 ? 'building' : 'buildings'} refurbished, or rebuilt on the same footprint and ${at ? 'height' : 'storeys'}, the site fits ${size}. It has ${has}.`,
    at || !ex?.heightM ? '' : `The ${m1(Math.round(y.heightM * 10) / 10)} is ${storeyWord(y.storeys)} at the study's floor-to-floor height plus the roof. ${ex.count === 1 ? 'The building measures' : 'The buildings measure'} ${m1(Math.round(ex.heightM * 10) / 10)}.`,
    `${s.base.gfa > 0 ? `That is ${area(y.gfa - s.base.gfa)}${more > 0 ? ` and ${fmt(more)} ${more === 1 ? 'apartment' : 'apartments'}` : ''} more than within the controls. ` : ''}${over.length
      ? `It is over the LEP's ${over.join(' and ')}${within.length ? ` but within its ${within.join(' and ')}` : ''}, so it needs a clause 4.6 variation, argued on adding no bulk${rights}`
      : within.length ? `It is within the LEP's ${within.join(' and ')}, so it needs no clause 4.6 variation${rights ? ', but it needs existing use rights, as the zone no longer permits apartments' : ''}`
        : `Where it is over the LEP's controls, it needs a clause 4.6 variation, argued on adding no bulk${rights}`}. To be confirmed with a planner.`,
  ], 640);
}

/** What each drawn path rests on, for its page's foot. */
const PATH_BASIS: Record<Scenario['id'], string> = {
  standsToday: '',
  // (its words are built from the controls it is over: rebuiltBasis)
  rebuiltAsStands: '',
  withinControls: 'This option keeps to the LEP height of building and FSR.',
  reshaped: 'This option keeps to the LEP height of building and FSR and the ADG building separation, in the study\'s feasible footprints. Single-loaded buildings are 12 m deep, the gallery on the side with least sun. Double-loaded ones are 18 m deep running east–west, apartments through to the north, or 22 m deep running north–south, facing east and west. Each is 15 to 45 m long, a double-loaded one at least as long as it is deep. Taller ones go to the south. Of the layouts tested, this has the most floor area with apartments meeting ADG 4A-1 and 4A-2.',
  tod: 'This option uses the Housing SEPP\'s transport oriented development controls, chapter 5, part 2. They allow residential flat buildings in the residential and local centre zones to 22 m and 2.5:1, and shop-top housing in the local centre and commercial zones to 24 m and 2.5:1, on a lot at least 21 m wide. The LEP standard applies where more generous. In schemes of 2,000 m² or more, 2% of floor area is affordable housing in perpetuity, managed by a community housing provider.',
  lowMidRise: 'This option uses the Housing SEPP\'s low and mid-rise housing (LMR) controls, chapter 6. In a low density zone within 800 m of a nominated town centre, they allow a residential flat building to 9.5 m and FSR 0.8:1, on a lot of at least 500 m² and 12 m wide. The LEP standard applies where more generous. The whole site is drawn as one, with all its lots amalgamated. It is drawn as one envelope: the land inside the setbacks (6 m to the street, half the ADG building separation to the other boundaries), to the full height. That is three storeys of 3.1 m under the 9.5 m, with a flat roof and no plant or lift overrun above. The policy sets a height, not a number of storeys, and a DCP wall height may limit a design to two. The floor area is what the FSR allows, less than the envelope holds, which leaves room for courtyards and articulation. The plan, its depth and the apartments\' sun are for the design to resolve. The 800 m is a walking distance, measured here as a straight line to the centre\'s mapped edge. Land the policy excludes is not checked. Eligibility to be confirmed with a planner.',
  affordableBonus: 'This option uses the Housing SEPP\'s in-fill affordable housing bonus (chapter 2, part 2, division 1). Eligibility to be confirmed.',
  envelopeToHeight: 'This option sets the FSR aside, so it needs a clause 4.6 variation or a planning proposal.',
};

/** The paths, each with the study's result behind it (none for what stands). */
export function pathsOf(b: FeasibilityBundle, s: FeasibilityStudy): Path[] {
  const of: Record<Scenario['id'], FeasibilityResult | undefined> = { standsToday: undefined, rebuiltAsStands: s.retained, withinControls: s.base, reshaped: s.reshaped?.y, tod: s.todY, lowMidRise: s.lmrY, affordableBonus: s.bonus, envelopeToHeight: s.max };
  return scenarioRows(b, s).map((sc) => ({ sc, y: sc.id === 'withinControls' && s.noScheme ? undefined : of[sc.id] }));
}

/**
 * Whether a path has a spread of its own: what stands, and every path the study drew a building on. A path that
 * builds nothing has none (Z. 2026-11, on the spread of "within the controls" in a zone no building type is studied
 * for, every figure a dash over the height plane alone: "if there is nothing, don't print it"). It keeps its row in
 * the overview's table, with no page, and the overview says why.
 */
const drawnPath = (p: Path) => p.sc.id === 'standsToday' || (!!p.y && p.y.storeys > 0);
/** A drawn path in the deck's order: its spread's page, its test where it has one, and its floors' page where it has floors to draw. */
export interface DeckEntry { p: Path; page: number; test?: { p: Path; ps: PathSun }; floors?: number }
/**
 * The deck's pages in their order: the overview; the land round the site, where the bundle holds it; each drawn
 * path's spread and, straight after it, its floors where it has floors to draw; then the pages that set every path
 * side by side, the first its shadow compliance; the controls and assumptions, the last.
 *
 * A path had its plan, its shadow, its solar access and its views from the sun after its floors. Z. 2026-12: "there
 * is no reason for plan view when we have isometric plans done i thing", "there will be one shadow analysis for all
 * options together", and of the sun eye views "1 for sun eye view for all options - same layout as shadow diagram".
 * So a path keeps its spread and its floors; its shadow is the one page every path shares (shadowAnalysisSlide), and
 * its sun the pages after it, one each for every path.
 */
export function deckOrder(b: FeasibilityBundle, s: FeasibilityStudy, paths: Path[]): { paths: DeckEntry[]; shadow?: number; sunEye?: number; solar?: number; last: number } {
  const tested = testedPaths(b, s, paths);
  // (the overview is page 1; the land round the site, where the bundle holds it, page 2)
  let page = b.land?.length ? 2 : 1;
  const out = paths.filter(drawnPath).map((p): DeckEntry => {
    const test = tested.find((t) => t.p.sc.id === p.sc.id), at = ++page;
    const floors = test && hasFloorsOf(p.sc.id, test.ps) ? ++page : undefined;
    return { p, page: at, ...(test ? { test } : {}), ...(floors ? { floors } : {}) };
  });
  // (then every path's shadow on one page, as loriini's sheet compares its envelopes, wherever a path that might be
  // built is tested, one alone too; FEASIBILITY_SHADOW_COMPARE=0 leaves it out)
  const shadow = process.env.FEASIBILITY_SHADOW_COMPARE !== '0' && comparedPaths(out).length > 0 ? ++page : undefined;
  // (then every path seen from the sun on one page laid out as the shadow's, the eighth view from the south with the
  // sun's path round the building: Z. 2026-12, "sun eye views, i am not very convinced if they should be there, if so -
  // 1 for sun eye view for all options - same layout as shadow diagram. 8.th image in right bottom will show the
  // building from south showing the sun path around probably". FEASIBILITY_SUN_EYE=0 leaves it out.)
  const sunEye = process.env.FEASIBILITY_SUN_EYE !== '0' && comparedPaths(out).length > 0 ? ++page : undefined;
  // (and every path's sun on one page, its facades unfolded: Z. 2026-12, "solar analysis - that one will be rearanged -
  // the meaning is we want to condense information to reasonable ones . so maybe solar acces will be showed
  // differently- maybe unfolded volumes?"; render/feasibilitySolar.ts. Where a path holds apartments to test.)
  const solar = hasSolarAnalysis(out) ? ++page : undefined;
  return { paths: out, ...(shadow ? { shadow } : {}), ...(sunEye ? { sunEye } : {}), ...(solar ? { solar } : {}), last: page + 1 };
}
/** A path the every-path pages can compare: any but what stands, which every path is set against. */
export type ComparedId = Exclude<Scenario['id'], 'standsToday'>;
/** How a compared path is drawn: its ink, the angle its hatch runs at (degrees), and the dashes of its line on a plan (mm); `flat` where the style draws it in flat colour, with no hatch (flatPaths): then `fill` is its colour, light, and its ink the darker tone of that colour its line is drawn in (PATH_FILLS). */
export interface PathLook { ink: string; angle: number; dash: number[]; flat?: boolean; fill?: string }
/** A path's line's dashes at a scale (the keys draw them smaller than the plans), as stroke-dasharray writes them. */
export const pathDash = (dash: number[], k = 1) => dash.map((v) => Number((v * k).toFixed(2))).join(',');
const OLIVE = '#687818', CERULEAN = '#0c8ab0';
/**
 * Each path's ink on the every-path pages, by the path, so a path keeps its ink whatever is compared beside it: there
 * can be six at once (TOD and low and mid-rise exclude each other). The solar analysis colours its facades by the
 * hours of sun (sunBands), so a path's ink is kept apart from them, or the green of a path's rule read as two to three
 * hours, its orange as four to five. In Flamingo, Kingfisher and Canary every ink stands at least ΔE 15 (CIE76) from
 * each of the style's seven bands of hours and from its site line; in Flamingo and Kingfisher it is dark enough for a
 * fine hatch and a dashed line on the pale fill (Canary draws neither a hatch nor a pale fill: its inks are its
 * lines, each 3:1 or better on the white of its plans); and any two paths' inks stand ΔE 30 apart or 20 apart in
 * lightness (in Canary, which draws its paths in flat colour, that is asked of the colours it fills them with,
 * PATH_FILLS, and of the lines of any two paths a deck can compare). A path is read on a
 * 0.2 mm hatch, a dashed line and a small swatch, where 15 was not enough: what is rebuilt to what stands in an ochre
 * and low and mid-rise in an olive, the two paths Maroubra compares, looked one colour (and are one to a reader who
 * cannot tell red from green), as Kingfisher's reshaped green and its envelope's grey did in the legend. So what is
 * rebuilt is a cerulean, on the blue side, away from the olive and the golds; and in Flamingo the envelope's grey
 * is darker, 20 under the green in lightness (Kingfisher's was too: it is no grey now, below). The style's own
 * families where they qualify, the path within the controls in the deep blue; a wine, an orchid, an olive or
 * a darker grey where a family's ink is too near the bands, the site's red or another path's, or too light.
 *
 * And any two paths a deck can compare stand ΔE 15 apart to a reader who cannot tell red from green, as a deuteranope
 * and a protanope see them (Machado, Oliveira and Fernandes 2009, full strength): that was asked of what is rebuilt and
 * low and mid-rise alone, and Flamingo's bonus wine and envelope grey, which Lidcombe compares, stood 5.5 apart to a
 * protanope, the orchid of TOD 8 from the deep blue and 10 to 15 from the cerulean, and Kingfisher's purple 7 from its
 * deep blue. So each style's inks are its own, the nearest to what they were that keep every rule: in Flamingo the
 * envelope near black, the orchid lighter and rosier, the cerulean a little brighter; in Kingfisher TOD a plum darker
 * than its purple and the bonus a terracotta lighter than its red. TOD and low and mid-rise, never in one deck, are
 * not held apart so. Canary's colours are held to it too, the 20 pairs a deck can compare (PATH_FILLS).
 * test/feasibility-solar.mts measures them all.
 *
 * Heron is black and greys, the accent left to the site and to what the page says: the bonus was drawn in the accent,
 * ΔE 14 from the heat map's red of five hours and over, so on the solar analysis its rule, swatch and footprint read as
 * a band of hours, and its dashed footprint lay on the red chain of the site. Each path is told apart by the angle of
 * its hatch and the dashes of its line (PATH_HATCH), and the paths a deck can show at once by weight too: six greys
 * from black to the lightest that keeps 3:1 on the pale fill, 12 apart in lightness (CIE L*) but for the bonus and what
 * is rebuilt, which six greys in that range cannot keep 12 apart from every other and which are drawn 67.5° apart and
 * dashed unlike. TOD and low and mid-rise share the grey 12 from every other, as no deck has both.
 */
const PATH_INKS: Record<string, () => Record<ComparedId, string>> = {
  // (the bonus wine: the accent's family's deep red is too near the coral of the site line; TOD an orchid, the plum it
  // was 29 from the deep blue, lighter and rosier, for the orchid it was is the deep blue to a protanope; the envelope
  // near black, the wine's lightness to a protanope with the grey it was; the cerulean brighter, apart from the orchid)
  flamingo: () => (process.env.FLAMINGO_PATHS === 'palette'
    // (each from Flamingo's site and context sheets, FLAMINGO_INKS: the navy, the park green's ink, the high-rise
    // peach's terracotta, the site sheet's pink deepened for TOD, the shops' sand ink, the view green, the dimension slate)
    ? { withinControls: FLAMINGO_INKS.navy, reshaped: FLAMINGO_INKS.tealInk, rebuiltAsStands: shadeHex(FLAMINGO_INKS.sandInk, 0.85), affordableBonus: FLAMINGO_INKS.peachDeepInk, tod: '#d0708a', lowMidRise: FLAMINGO_INKS.view, envelopeToHeight: '#56616b' }
    : { withinControls: INK.blue.deep, reshaped: INK.green.deep, rebuiltAsStands: '#0090c8', affordableBonus: '#902840', tod: '#b86098', lowMidRise: OLIVE, envelopeToHeight: '#202028' }),
  // (TOD a plum darker than Kingfisher's own purple, which is its deep blue to a protanope; the bonus a terracotta
  // lighter than its red, which is its green so. The envelope was a grey darker than the neutral's, #303030, too
  // near the green: a near black, the one black thing left on the solar analysis's drawing once its lines were
  // Kingfisher's own (Z. 2026-12: "kingfisher looks ok. try to do drawing without black entirely"). It is the
  // violet of Kingfisher's line model now, its traffic's (axonometric.ts KF_VIOLET): of every ink of Kingfisher's
  // palette, its template's, its line model's, its town's and its floors', the one that keeps every rule above, apart
  // from each other path's ink, to a red-green colour-blind reader too, from the bands of hours, the two hatches
  // of hours and the site's line, and dark enough on the pale fill. The shadow compliance and the sun eye views
  // draw the option in it too)
  kingfisher: () => ({ withinControls: INK.blue.deep, reshaped: INK.green.deep, rebuiltAsStands: CERULEAN, affordableBonus: '#b07050', tod: '#602068', lowMidRise: OLIVE, envelopeToHeight: KF_VIOLET }),
  // (Canary draws its paths in flat colour, flatPaths: these are its lines, each a darker tone of the colour its path
  // is filled with, PATH_FILLS, where the two are chosen and why. Its own deep blue, deep green and deep gold; a deep
  // rose, for its own deep red, #c8231a, is the site's red, 13 from the site line; and a burnt orange, the cerulean
  // and a deep violet under the three colours added. Each 3:1 or better on white, where a line in the light colour
  // itself would be lost (the pale yellow is 1.2:1 on white), and 31 or more from the site line)
  canary: () => ({ withinControls: INK.blue.deep, reshaped: INK.green.deep, rebuiltAsStands: '#7a3fd0', affordableBonus: '#c8466a', tod: '#cc7400', lowMidRise: INK.orange.deep, envelopeToHeight: CERULEAN }),
  // (the bonus 18 from the black of the path within the controls, which it is most often drawn beside; what is rebuilt
  // nearer the black, the darkest of what Maroubra compares)
  heron: () => ({ withinControls: '#000000', rebuiltAsStands: '#202020', affordableBonus: '#2c2c2c', reshaped: '#474747', tod: '#646464', lowMidRise: '#646464', envelopeToHeight: '#838383' }),
};
/** Heron's paths, in greys, told apart by the angle of the hatch and the dashes of the line too; the other styles' hatches at 45° and their lines in one dash. Canary, with no hatch (flatPaths), keeps each path's dashes for its line. */
const PATH_HATCH: Record<ComparedId, { angle: number; dash: number[] }> = {
  withinControls: { angle: 45, dash: [1.7, 0.9] },
  reshaped: { angle: 135, dash: [0.6, 0.6] },
  tod: { angle: 90, dash: [3, 0.8] },
  affordableBonus: { angle: 0, dash: [1, 1.4] },
  envelopeToHeight: { angle: 22.5, dash: [0.3, 0.6] },
  rebuiltAsStands: { angle: 67.5, dash: [2.2, 0.6, 0.6, 0.6] },
  lowMidRise: { angle: 112.5, dash: [2.4, 1.2] },
};
/**
 * Whether the style draws the paths it compares in flat colour, with no hatch: Canary, the style of flat strong
 * colours and black lines (Z. 2026-12: "the shadow analysis and sun eye view for canary could be different.
 * colourfull withoth hatches like that"). A path's shadow is then its colour, flat (PATH_FILLS), and its envelope
 * seen from the sun a volume in it; its line, in the darker tone of that colour (PATH_INKS), keeps a dash of its own
 * (PATH_HATCH's), a second cue where two paths' shadows are one.
 */
export const flatPaths = () => deckLook().id === 'canary';
/**
 * The colour each path is filled with where the style draws its paths flat (flatPaths), Canary's: its shadow, its
 * chip and its swatch on the shadow compliance, its roof seen from the sun (its walls a tone darker), the block of
 * its swatch on the solar analysis. Its line, its dashes, the line of its swatches and its rule on the solar
 * analysis are PATH_INKS', a darker tone of the same colour.
 *
 * They were the dark inks a hatch needs, drawn flat: a deep blue, a deep green, a wine, an orchid, a bronze, a deep
 * teal and a cerulean, L* 30 to 56. Z. 2026-12, of those pages: "canary is too dark. use different colours for shadow
 * and sun eye", and then "ideally some from the pallete we have". So each is light and bright, L* 64 or over, and
 * four are Canary's own (CANARY_INK), on the four paths a deck most often compares: its lilac blue and its lime, the
 * solids; its rose, the red's mid; its pale yellow, the yellow's mid. Its red solid is the red of the site line (19
 * from it, 6 to a protanope) and is left to it: the rose stands 41 from the site line. Its yellow solid is 9 from the
 * solar analysis's band of three to four hours, so its chip there read as hours of sun: the mid is 23 from the bands
 * (and to the eye, across that page, still the yellow of that band, as the lilac blue is the blue of the band of one
 * to two hours: so a path's swatch there is not a plain block as a band's is, but carries its dashed line, rowSwatch
 * in feasibilitySolar.ts).
 * Its lime is the solid and not the mid, which is the pale yellow to a reader who cannot tell red from green (1
 * apart); its blue the solid and not the mid, which is 18 to 20 from the greys of existing shadow and read as more
 * grey.
 *
 * Seven paths and four colours of its own: three are added, as few as there are paths left, each as bright as its
 * own (L* 64 to 84) and from where its own leave the circle of hues open: an apricot between its red and its yellow
 * (TOD, which no deck compares with low and mid-rise, the yellow it is nearest), a sky blue between its lime and its
 * lilac blue (the envelope), a violet between its lilac blue and its red (what is rebuilt). An orchid pink for the
 * violet was the lilac blue to a deuteranope (7 apart), an aqua for the sky blue a grey to such a reader (9 from
 * existing shadow); and the apricot is a little toward peach, 18 from the lime so, where a plainer orange was 15.
 *
 * What they keep, and test/feasibility-solar.mts measures: any two stand ΔE 30 apart, or 20 apart in lightness, all 21
 * pairs; and 15 apart as a deuteranope and as a protanope see them, the 20 pairs a deck can compare (the pale yellow
 * and the lime the nearest, 16; the pale yellow and TOD's apricot, never in one deck, are 16 apart so too as built,
 * and that pair is not held). Each stands 15 or more from each band of hours (the lilac blue 16 from
 * the band of one to two hours, the nearest), 40 or more from the site line, 30 or more from each grey of existing
 * shadow and each grey the hours laid together make, and 38 or more from the white of the ground: the pale yellow,
 * the lightest, is still a shape on white, with its gold dashed line round it. Black text on each reads at 6:1 or
 * better. Against the greys, as a deuteranope and a protanope see them, each stands 15 or more but the rose, which
 * to a protanope is a warm grey 13 from the grey of what stands on the site: there its line carries it, a deep rose
 * that stands 23 from that grey so, in dashes no other path has. The lines themselves are not held apart by hue to
 * such a reader (the deep green's and the burnt orange's are 5 apart to a protanope, the deep blue's and the deep
 * violet's 10 to a deuteranope): each path's dashes are its own, and its name is beside its chip. A line stands 30
 * or more from every grey of shadow too, for it runs on across the shadow of what stands where its path adds none.
 * By lightness alone the deep gold and the burnt orange are near the grey of what stands on the site (1.2 and 1.3 to
 * 1, where the deep blue is 2.8): their hue carries them there, the faintest lines of the page. A darker gold
 * (#8f6a00, 1.9 to 1) was tried and read better across the grey, and was not taken: a wall is toned toward its
 * line's tone, so the yellow's walls went a duller mustard with it, and the deep gold is Canary's own.
 */
const PATH_FILLS = (): Record<ComparedId, string> => ({ withinControls: INK.blue.solid, reshaped: INK.green.solid, affordableBonus: INK.red.mid, lowMidRise: INK.orange.mid, tod: '#ffb064', envelopeToHeight: '#6ee1ff', rebuiltAsStands: '#be7dff' });
/** How a path is drawn on the every-path pages, in the active style (PATH_INKS, PATH_HATCH, PATH_FILLS). */
export function pathLook(id: ComparedId): PathLook {
  const ink = (PATH_INKS[deckLook().id] ?? PATH_INKS.flamingo)()[id];
  if (flatPaths()) return { ink, fill: PATH_FILLS()[id], angle: 45, dash: PATH_HATCH[id].dash, flat: true };
  return deckLook().id === 'heron' ? { ink, ...PATH_HATCH[id] } : { ink, angle: 45, dash: [1.7, 0.9] };
}
/**
 * A path's chip in a table: a square of its ink, or of its colour where the style draws it flat (PATH_FILLS); in
 * Heron, where the paths are greys, a small swatch of its hatch, at its angle, over the pale fill and its dashed line
 * round it, as the legend draws it.
 */
export const pathChip = (pid: string, c: PathLook) => (deckLook().id !== 'heron'
  ? `<span style="display:inline-block;width:2.2mm;height:2.2mm;background:${c.fill ?? c.ink};margin-right:1.6mm;vertical-align:-0.2mm"></span>`
  : `<svg width="2.2mm" height="2.2mm" viewBox="0 0 2.2 2.2" style="display:inline-block;margin-right:1.6mm;vertical-align:-0.2mm"><defs><pattern id="${pid}" patternUnits="userSpaceOnUse" width="0.75" height="0.75" patternTransform="rotate(${c.angle})"><path d="M0.375,0V0.75" fill="none" stroke="${c.ink}" stroke-width="0.16"/></pattern></defs>`
    + `<rect x="0.15" y="0.15" width="1.9" height="1.9" fill="${INK.blue.light}"/><rect x="0.15" y="0.15" width="1.9" height="1.9" fill="url(#${pid})"/><rect data-path-chip="1" x="0.15" y="0.15" width="1.9" height="1.9" fill="none" stroke="${c.ink}" stroke-width="0.25" stroke-dasharray="${pathDash(c.dash, 0.4)}"/></svg>`);
/**
 * The paths the every-path pages compare (the shadow compliance, the sun eye views, the solar analysis), each in its
 * look, so the three pages agree: the drawn paths that are tested, in the deck's order, what stands left out (it is
 * what every path is set against); the lead the path within the controls where it is compared, else the first. Each
 * path keeps its own ink, whichever others are compared (pathLook). Every path is drawn the same way, hatched in its
 * ink over the pale blue with a dashed line round it, none solid (Z. 2026-12, of the shadow diagram: "you presented
 * option with hatches without blue fill - I like that one more than the current one"); but in Canary, where each is
 * its colour, flat, with no hatch (flatPaths; Z. 2026-12: "the shadow analysis and sun eye view for canary could be
 * different. colourfull withoth hatches like that"), and that colour light (PATH_FILLS; Z. 2026-12: "canary is too
 * dark. use different colours for shadow and sun eye", "ideally some from the pallete we have").
 */
export function comparedPaths<E extends Omit<DeckEntry, 'floors'>>(entries: E[]): ({ e: E & { test: { p: Path; ps: PathSun } }; id: ComparedId; lead: boolean } & PathLook)[] {
  const tested = entries.filter((e): e is E & { test: { p: Path; ps: PathSun } } => !!e.test && e.p.sc.id !== 'standsToday');
  const lead = tested.find((e) => e.p.sc.id === 'withinControls') ?? tested[0];
  return tested.map((e) => ({ e, id: e.p.sc.id as ComparedId, ...pathLook(e.p.sc.id as ComparedId), lead: e === lead }));
}
/** The page a path's spread takes (the overview is page 1), or none where it has no spread. */
const pageOf = (b: FeasibilityBundle, s: FeasibilityStudy, paths: Path[], p: Path) => deckOrder(b, s, paths).paths.find((x) => x.p === p)?.page ?? 0;

/** What stands, in the study's metres. */
export const standingOf = (b: FeasibilityBundle, s: FeasibilityStudy) => (b.existing ?? []).filter((e) => e.rings?.length)
  .map((e) => ({ rings: e.rings!.map((rg) => rg.map(([lon, lat]) => s.toLocal(lon, lat))).filter((rg) => rg.length >= 3), heightM: e.heightM, storeys: e.storeys, kind: e.kind }))
  .filter((e) => e.rings.length);
/** The height what stands is cast and drawn at: its recorded height, its storeys at 3.1 m, a nominal two storeys where neither is recorded. */
export const standsHeightOf = (e: { heightM?: number; storeys?: number }) => (e.heightM && e.heightM > 0 ? e.heightM : e.storeys ? e.storeys * 3.1 : UNKNOWN_HEIGHT_M);

/** The page's second line: the zone, the height and the ratio, as the report writes them. */
export function subtitleOf(b: FeasibilityBundle, s: FeasibilityStudy): string {
  const c = b.controls;
  return [b.siteAddress, [c.zoneCode, c.zonePurpose].filter(Boolean).join(' '), s.hob ? `HOB ${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}` : m1(s.hob.value)}` : '', c.fsr ? `FSR ${c.fsr.toFixed(2)}:1` : '']
    .filter(Boolean).join(' · ');
}

// (two parts, so the controls page can take the tail without a regex)
const NOT_A_DESIGN_HEAD = 'A feasibility study, not a design. The envelope follows the mapped LEP controls and ADG building separation.';
const NOT_A_DESIGN_TAIL = 'DCP setbacks and street wall heights are for the design to test. Sun and shadow figures are indicative, for a solar access study to confirm. Mapped controls are not a s10.7 planning certificate.';
const NOT_A_DESIGN = `${NOT_A_DESIGN_HEAD} ${NOT_A_DESIGN_TAIL}`;

/** How the sun was read, for a path's sources line. */
// (no future clause: its one caller's study is the existing buildings', which has no future, and the built-out
// sentence after it says the same)
export function sunNote(b: FeasibilityBundle): string {
  return `Mid winter sun, 21 June, 9 am – 3 pm AEST, every quarter hour. Each storey's facade is divided equally among its apartments. An apartment is in sun while 1 m of its facade, 1 m above the floor, is in sun. ${sunRule(b).continuous ? 'Its hours must be continuous.' : 'Its hours need not be continuous.'} Neighbours at their recorded heights, flat ground, no trees.`;
}
/** Whether what stands on the site has its height from the 3D meshes, and whether its footprint was traced from them. */
const standingFromMeshes = (b: FeasibilityBundle) => ({ height: (b.existing ?? []).some((e) => e.heightFrom === 'mesh'), traced: (b.existing ?? []).some((e) => e.traced) });
/**
 * How much of what stands on the site, as drawn (its outline known), has no height recorded, neither a height nor
 * storeys: none of it, some, or all. It is drawn at a nominal two storeys, dashed, and the key and the drawing's name
 * say so (a review found Manly's keyed "recorded height", the page saying its height was not recorded).
 */
const standsUnrecorded = (b: FeasibilityBundle): 'none' | 'some' | 'all' => {
  const drawn = (b.existing ?? []).filter((e) => e.rings?.length), none = drawn.filter((e) => !(e.heightM && e.heightM > 0) && !e.storeys);
  return !none.length ? 'none' : none.length === drawn.length ? 'all' : 'some';
};
/** The providers the meshes credit, Google first, as the sources line writes them. */
const meshCredits = (b: FeasibilityBundle) => `© Google${(b.mesh?.credits ?? []).filter((c) => !/google/i.test(c)).length ? `, ${b.mesh!.credits.filter((c) => !/google/i.test(c)).join(', ')}` : ''}`;
/**
 * The meshes' credit for a page's sources line, where heights were read from them: Google's terms ask for it
 * wherever their data is drawn, and every spread draws the neighbours at those heights.
 */
const meshNote = (b: FeasibilityBundle) => b.mesh
  ? ` Google's Photorealistic 3D Tiles (${meshCredits(b)}) supply ${fmt(b.mesh.heights)} height${b.mesh.heights === 1 ? '' : 's'}${b.mesh.footprints ? ` and ${fmt(b.mesh.footprints)} footprint${b.mesh.footprints === 1 ? '' : 's'}` : ''} the other sources lack.`
  : '';
/** The footprint sources, as the key and the sources lines name them. */
const footprintSources = (b: FeasibilityBundle) => (b.buildingsSource === 'overture' ? 'Overture, then OSM' : 'OSM');

/**
 * The zones on the plan, each named in the key with its colour: the lot's tint, as the plan tints the land, and,
 * on the spreads that draw the neighbours in their zones' inks, a block of that ink on it, as a building stands on
 * its lot. The zones in the LEP legend's order, the six most frequent where a plan holds more; their names the
 * plan's own, and a bundle from before the names shows the codes alone. `shown` narrows them to the zones a
 * frame shows (the first page's plan at 1:500 holds two of the window's five); without it, the whole window's,
 * which the massing draws to its frame's every edge.
 */
function zoneEntries(b: FeasibilityBundle, look: DeckLook, massing: boolean, shown?: string[], areas = false): LegendEntry[] {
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
function townEntries(b: FeasibilityBundle, look: DeckLook, massing: boolean, shown?: string[], plan = false): { entries: LegendEntry[]; words: string } {
  if (!zoneEdgesOn()) return { entries: [], words: '' };
  // (the massing where the land is read: the classes of ownership, as the land page keys them)
  if (!plan && b.land?.length && look.id !== 'heron' && process.env.FEASIBILITY_ISO_TOWN !== 'zones') {
    const LI = landInks(), has = new Set(b.land.filter((lp) => !lp.isSite).map(landClass));
    const entries = (process.env.FEASIBILITY_ISO_TOWN === 'classes' ? ['open', 'strata', 'locked'] as LandClass[] : ['strata'] as LandClass[]).filter((c) => has.has(c)).map((c) => ({
      swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="${lineOf(LI[c])}" stroke-width="0.45"/>${massing ? `<path d="M2.6,0.75H4.35V2.85H2.6Z" fill="${LI[c]}"/>` : ''}`, label: LAND_WORD[c] }));
    return { entries, words: entries.length ? '; strata schemes outlined, as on the land page' : '' };
  }
  // (a plan in Canary: its buildings in black, nothing to key)
  if (plan && zoneTone(look) === 'bands') return { entries: [], words: '' };
  if (zoneTone(look) !== 'bands') { const entries = zoneEntries(b, look, massing, shown, true); return { entries, words: entries.length ? ', outlined in their zone colour' : '' }; }
  const has = new Set(b.context.filter((cb) => cb.known && cb.heightM > 0).map((cb) => heightBandOf(cb.heightM)));
  const M = massingInks();
  const entries = HEIGHT_BANDS.flatMap((bd, i) => (has.has(i) ? [{
    swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="${lineOf(M.bands[i])}" stroke-width="0.45"/>${massing ? `<path d="M2.6,0.75H4.35V2.85H2.6Z" fill="${M.bands[i]}"/>` : ''}`,
    label: /storeys/.test(bd.label) ? bd.label : `${bd.label} storeys`,
  }] : []));
  return { entries, words: entries.length ? ', outlined by storey band, as on the report\'s built form page' : '' };
}

/** How much round the site a whole page's plan takes in, as a multiple of the site's extent: the overview's and each path's (its shadow's), so the deck's plans are one scale. */
const PLAN_ROOM = 2.4;

/** The key to the massing of a path's spread. */
function schemeLegend(b: FeasibilityBundle, s: FeasibilityStudy, y: FeasibilityResult | undefined, standing: boolean, kerbs: boolean, drawn = '', seen?: AxoScene['seenOut']): LegendEntry[] {
  const KEY = keySwatches();
  const out: LegendEntry[] = [{ swatch: KEY.site, label: 'The site' }];
  // (a colour model: what is built and what stands in their colours, the neighbours each in its zone's)
  const colour = colourModel();
  const builtBox = (fill: string) => `<path d="M0.6,0.7H4.4V2.9H0.6Z" fill="${fill}" stroke="${BUILT_LINE.ink}" stroke-width="${BUILT_LINE.key}"/>`;
  // (Kingfisher's line model, axonometric.ts KF_LINE: what is built and what stands white in its blue line, a storey
  // ruled across in the paler blue; one entry for the massing, whose uses the drawing does not tell apart. With its town
  // in colour, KINGFISHER_TOWN line or tint, the drawing outlines what is built in the deeper, heavier KF_FIRM, and
  // the key with it, as much wider than today's as the drawing's line is)
  const kfl = kfLine(), firm = kfl && drawn.includes(`stroke="${KF_FIRM.outline}"`);
  const lineBox = `<path d="M0.6,0.7H4.4V2.9H0.6Z" fill="#ffffff" stroke="${firm ? KF_FIRM.outline : KF_LINE.built}" stroke-width="${firm ? ((0.3 * KF_FIRM.mm) / KF_MM.silhouette).toFixed(2) : '0.3'}"/><path d="M0.6,1.8H4.4" fill="none" stroke="${KF_LINE.storey}" stroke-width="0.15"/>`;
  // (Flamingo's two-colour model: each block as the drawing has it, its roof, its wall to the light and its wall in its second colour)
  const duoKey = colour && flamingoDuo();
  const unrecorded = standsUnrecorded(b);
  // (none of it of a recorded height: its swatch's outline dashed, as the drawing dashes it; a storey's rule left whole)
  const standKey = colour ? (duoKey ? duoBlock(massStanding()) : builtBox(massStanding())) : kfl ? lineBox : KEY.standing;
  if (standing) out.push({ swatch: unrecorded === 'all' ? standKey.replace(/<(path|polygon)\b([^>]*? fill="(?!none")[^"]*"[^>]*? stroke="(?!none")[^"]*"[^>]*?)\/>/g, '<$1$2 stroke-dasharray="0.9,0.45"/>') : standKey,
    label: unrecorded === 'all' ? 'Existing buildings on site, dashed at two storeys (height not recorded)'
      : `${standingFromMeshes(b).height ? 'Existing buildings on site, heights from Google 3D Tiles' : 'Existing buildings on site, recorded heights'}${unrecorded === 'some' ? '; dashed at two storeys where not recorded' : ''}` });
  const uses = (['residential', 'retail', 'commercial'] as Use[]).filter((u) => y?.tiers.some((t) => t.use === u));
  if (kfl && uses.length) out.push({ swatch: lineBox, label: `Indicative massing, ${uses.map((u) => USE_WORD[u]).join(', ')}; storey lines` });
  else for (const u of uses) out.push({ swatch: colour ? (duoKey ? duoBlock(massFill(u)) : builtBox(massFill(u))) : KEY.use(u), label: `Indicative massing, ${USE_WORD[u]}` });
  // (Kingfisher's line model: the envelopes in the blue of what is built, the plane in the site's deep blue, as the drawing has them)
  if (s.hob?.metres) out.push({ swatch: kfl ? `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${KF_LINE.deep}" stroke-width="0.25" stroke-dasharray="1.2,0.6"/>` : KEY.plane, label: 'LEP height of building plane' });
  if (colour) {
    const look = deckLook(), Y = feasibilityInks();
    // (Flamingo's mix, as massingScene draws the town: its grey in the gold, a building with no height recorded paler
    // and dashed, keyed where the drawing shows one in its frame (`seen`: read off all the drawing drew, Lidcombe's
    // keys named the three that stand past its frame); no zone in 3D, and no strata scheme's line, every neighbour
    // being outlined alike)
    const grey = greyTown(), heights = `Neighbours at their heights (${footprintSources(b)}${b.mesh?.heights ? ', then Google 3D Tiles' : ''})`;
    const faint = grey && !!seen?.unrecorded;
    // (where the land is read: a strata scheme outlined in its class's colour, as the land page keys it)
    const strata = !grey && strataMarked() && (b.land ?? []).some((lp) => !lp.isSite && landClass(lp) === 'strata');
    if (grey) out.push({ swatch: mixTownBlocks(faint), label: `${heights}, ${mixTownWords().town}${faint ? `; ${mixTownWords().unrecorded} where not recorded` : ''}` });
    else {
      const zoneInks = [...new Set(b.context.map((cb) => zoneInk(cb.controls?.zone, look)).filter((c): c is string => !!c))].slice(0, 5);
      out.push({ swatch: KEY.zones(zoneInks.length ? zoneInks : [massingInks().noHeight]), label: `${heights}, coloured by zone${strata ? '; strata schemes outlined, as on the land page' : ''}; dashed where not recorded` });
      out.push(...zoneEntries(b, look, true));
    }
    if (strata) out.push({ swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${lineOf(landInks().strata)}" stroke-width="0.45"/>`, label: LAND_WORD.strata });
    // (the neighbours' future keyed where the drawing shows one in its frame, where the drawing says what it shows,
    // Flamingo's mix: Manly's two massings keyed it, every future there past the frame or behind what stands nearer.
    // Canary keys it as it did, whatever shows)
    if (s.future.buildings.length && (seen?.future ?? true)) out.push({ swatch: `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${Y.future}" fill-opacity="0.6" stroke="${Y.futureEdge}" stroke-width="0.2" stroke-dasharray="0.7,0.4"/>`, label: futLabel(s, b) });
    if (kerbs) out.push({ swatch: KEY.kerb, label: 'Kerb line, indicative' });
    if (b.trees?.length) out.push({ swatch: KEY.tree, label: b.trees.some((t) => t.source !== 'aerial') ? 'Tree crowns from the aerial photo, and trees recorded by OpenStreetMap or the council' : 'Tree crowns from the aerial photo' });
    if (duoKey && busyGround()) out.push({ swatch: BUSY_KEY, label: 'Hills, bushes, grass, fences and animals: illustrative, not surveyed' });
    return out;
  }
  // the town a white model: the neighbours white at their heights, each in a line of its zone's colour, the zones keyed by their lines
  // (Kingfisher's line model: grey walls under white roofs, their edges dotted, no zone in 3D; or, its town in colour
  // (KINGFISHER_TOWN line or tint), each white in a line of its zone's colour, keyed colour by colour)
  const kfc = kfl && kfColourTown(), kfTownK = kfc ? kfTownKey(b, drawn) : null;
  const town = kfTownK ?? (kfl ? { entries: [] as LegendEntry[], words: '' } : townEntries(b, deckLook(), true)), zoned = town.entries;
  const nbBox = (x: number, dash: string) => kfl ? `<path d="M${x},0.7H${x + 1.9}V3H${x}Z" fill="${KF_LINE.wall}" stroke="${KF_LINE.edge}" stroke-width="0.2" stroke-dasharray="${dash}"/>`
    : `<path d="M${x},0.7H${x + 1.9}V3H${x}Z" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2"${dash === 'solid' ? '' : ` stroke-dasharray="${dash}"`}/>`;
  if (kfTownK) out.push({ swatch: kfTownSwatch(kfTownK.pens[0] ?? KF_TOWN.other, 0.4, 1.9, '', ' data-kf-town-key="1"') + kfTownSwatch(kfTownK.pens[0] ?? KF_TOWN.other, 2.7, 1.9, '0.9,0.45'),
    label: `Neighbours at their heights (${footprintSources(b)}${b.mesh?.heights ? ', then Google 3D Tiles' : ''})${town.words}; dashed where not recorded` });
  else out.push({ swatch: nbBox(0.4, kfl ? '0.25,0.3' : 'solid') + nbBox(2.7, kfl ? '0.9,0.45' : '0.5,0.3'),
    label: `Neighbours in ${kfl ? 'grey' : 'white'} at their heights (${footprintSources(b)}${b.mesh?.heights ? ', then Google 3D Tiles' : ''})${town.words}; ${kfl ? 'dotted where recorded, dashed where not' : 'dashed where not recorded'}` });
  out.push(...zoned);
  const futBlue = deckLook().id !== 'heron' && process.env.FEASIBILITY_ISO_TOWN !== 'zones';
  if (s.future.buildings.length) out.push({ swatch: `<path d="M0.6,0.7H4.4V3H0.6Z" fill="${futBlue ? tint(paletteRamp()[0], 0.16) : '#ffffff'}" fill-opacity="${futBlue ? 1 : 0.5}" stroke="${futBlue ? paletteRamp()[0] : '#8f8f8f'}" stroke-width="${futBlue ? 0.3 : 0.2}" stroke-dasharray="0.5,0.3"/>`, label: futLabel(s, b) });
  // (Kingfisher's town in colour: the kerbs keyed in the orange they are drawn in, KF_LINE.road; today's look keeps its key)
  if (kerbs) out.push({ swatch: kfc ? KEY.kerb.replace(/stroke="[^"]*"/, `stroke="${KF_LINE.road}"`) : KEY.kerb, label: 'Kerb line, indicative' });
  const treeKey = kfl ? `<line x1="2.5" y1="2.3" x2="2.5" y2="3.4" stroke="${KF_LINE.tree}" stroke-width="0.45"/><circle cx="2.5" cy="1.35" r="1" fill="#ffffff" stroke="${KF_LINE.tree}" stroke-width="0.2"/>`
    : `<circle cx="2.5" cy="1.8" r="1.3" fill="#ffffff" stroke="#8f8f8f" stroke-width="0.2"/>`;
  // (Kingfisher's trees in line, of a few kinds, KINGFISHER_TREES=varied; its ground planted, KINGFISHER_GROUND=planted)
  if (b.trees?.length) out.push({ swatch: kfl && kfVariedTrees() ? KF_TREES_KEY : treeKey, label: `${b.trees.some((t) => t.source !== 'aerial') ? 'Tree crowns from the aerial photo, and trees recorded by OpenStreetMap or the council' : 'Tree crowns from the aerial photo'}${kfl && kfVariedTrees() ? KF_TREES_WORDS : ''}` });
  // (what the drawing planted, named as it was drawn)
  const plantedK = kfl && kfPlanted() ? plantedKey(drawn) : null;
  if (plantedK) out.push(plantedK);
  return out;
}

/**
 * The drawing of a path's right page: its massing, the whole page, framed close (FOCUS_FULL_M of town round the
 * site). It stood over the path's plan, in the page's upper half. Z. 2026-11: "make the isometry here for the full
 * half page and remove the plan: the plan is visible in shadow"; then "keep the rule with full isometry everywhere;
 * if there is nothing interesting for compliance, don't show the shadow or plan at all". A path's plan was the page
 * after it, with its shadow; since Z. 2026-12 its floors page and the one shadow page stand for them.
 * The town is a white model, as the solar access views draw it: no zone's colour in 3D, the scheme and what stands
 * the only colours (Z. 2026-11, on the overview's grey aerial beside a massing in the zones' reds and blues: "these
 * two are not matching by style or colour … for the isometry probably don't show the zoning in 3D, just white
 * neighbour buildings"). The zones are the overview's.
 */
function schemeFigures(b: FeasibilityBundle, s: FeasibilityStudy, scheme: Scheme, id: string, massingNote: string, massingTitle = 'Indicative massing', camera?: BookCamera): { html: string; kerbs: boolean; seen?: AxoScene['seenOut'] } {
  // (`html` is the figure: its key names what of the planted ground it holds. Its notes, the height plane above the
  // frame, are said under its name, in the label's white box, each in its ink: on the drawing, a white outline round
  // their letters cut the lines under them, and no word has one)
  const notes: { text: string; ink: string }[] = [];
  // (Flamingo's mix: what its key names only where the drawing shows it in its frame, `seen`, the drawing's to say)
  const seen = greyTown() ? { unrecorded: false, future: false } : undefined;
  const drawn: Scheme = { ...scheme, focusM: scheme.focusM ?? FOCUS_FULL_M, mono: !colourModel() };
  // (the booklet's one camera, bookCamera: its scale, its box and where the site stands in it, the same on every 3D
  // page of the town; nothing kept clear while the town is laid out, so the one frame gives the one town. The page's
  // own fit, to the site and FOCUS_FULL_M round it at the height of what this page shows, where it has none.)
  // (its north point's plate on the ground this town is drawn on: the white Canary's massings name for theirs,
  // `paper`, the style's own where the scene names none. On the style's cream it stood as a cream patch on a white town)
  const town = camera ? massingScene(b, s, drawn) : undefined;
  const drawing = camera && town
    ? drawAxonometric({ ...town, fit: { k: camera.k, tx: camera.tx, ty: camera.ty }, keepClear: [], planeByFrame: true, notesOut: notes, ...(seen ? { seenOut: seen } : {}),
      // (the booklet's lettering: its streets' names on the ground and its north point, where its floors pages have them, the ground under the names left clear as there)
      // (in the inks of the style's own floors manner, whatever manner its floors are asked in: a manner is the floors drawing's alone)
      ...(camera.letters ? { onGround: camera.letters.streets.filter((st) => !st.off.includes(id)).map((st) => streetNameSvg(st.matrix, st.label, styleManner().street, 'town')).join(''), leaveOff: camera.letters.clear } : {}) }, camera.box, id)
      + (camera.letters ? ((np) => np.plate(styleManner().ink, colourModel() ? town.paper?.ground ?? massingInks().ground : '#ffffff', 'town') + np.arrow(styleManner().ink, 'town'))(northPoint(massingView(s).Q, { w: PAGE_W, h: PAGE_H }, BOOK.edge, PAGE_H + 1.5 - (camera.box.y + camera.box.h))) : '')
    : axonometric(b, s, MASSING_BOX, drawn, id, notes, seen);
  return {
    // (the scale second, as the floors page has it: one scale through the booklet, said at one place)
    html: bleedFigure(0, PAGE_H, drawing) + mapLabel(0, camera ? [massingTitle, scaleWords(camera.scale), massingNote] : [massingTitle, massingNote], undefined, notes),
    // (the massing draws the bundle's kerb lines; it works none out)
    kerbs: (b.kerbs ?? []).length > 0,
    ...(seen ? { seen } : {}),
  };
}

/** Floor area and height, path by path, against what the controls give. */
function pathBars(b: FeasibilityBundle, s: FeasibilityStudy, paths: Path[]): string[] {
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

/**
 * Where a lot's street number is written, lon/lat: the middle of the part of the lot inside the frame (west, south,
 * east, north), or, where that middle falls outside the lot (an L, a battle-axe), the middle of its widest run across
 * at that latitude. None where the lot is not in the frame.
 */
function lotMiddle(ring: number[][], w: number, s: number, e: number, n: number): [number, number] | undefined {
  if (ring.length < 3) return undefined;
  // (about its first corner, so the products of degrees keep their precision)
  const [ox, oy] = ring[0];
  const cut = clipRect(ring.map(([x, y]) => ({ x: x - ox, y: y - oy })), w - ox, s - oy, e - ox, n - oy);
  if (cut.length < 3) return undefined;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < cut.length; i++) { const p = cut[i], q = cut[(i + 1) % cut.length], f = p.x * q.y - q.x * p.y; a += f; cx += (p.x + q.x) * f; cy += (p.y + q.y) * f; }
  if (!a) return undefined;
  const c = { x: cx / (3 * a), y: cy / (3 * a) };
  if (inRing(c, cut)) return [c.x + ox, c.y + oy];
  const xs: number[] = [];
  for (let i = 0, j = cut.length - 1; i < cut.length; j = i++) {
    const p = cut[i], q = cut[j];
    if (p.y > c.y !== q.y > c.y) xs.push(p.x + ((c.y - p.y) * (q.x - p.x)) / (q.y - p.y));
  }
  xs.sort((u, v) => u - v);
  let best: [number, number] | undefined;
  for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  return best ? [(best[0] + best[1]) / 2 + ox, c.y + oy] : undefined;
}

/** A ring's middle by its area, lon/lat (its first corner where it has no area). */
function ringMiddle(ring: number[][]): [number, number] {
  const [ox, oy] = ring[0];
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [px, py] = ring[i], [qx, qy] = ring[(i + 1) % ring.length];
    const f = (px - ox) * (qy - oy) - (qx - ox) * (py - oy);
    a += f; cx += (px - ox + qx - ox) * f; cy += (py - oy + qy - oy) * f;
  }
  return a ? [cx / (3 * a) + ox, cy / (3 * a) + oy] : [ox, oy];
}

/** The id of the site plan's frame: a plan, as the deck's plans are named. */
const SITE_PLAN_CLIP = 'plan-site-aerial';

/**
 * The first page's plan: the site report's own site plan, its crop and its marks (Z. 2026-12, of the plan there:
 * "plan on second page doesnt look right. use crop from site analysis layout instead", and "so there will be simple
 * plan analysis"). The site at the report's scale, the smallest round one that keeps it within 55% of the half page
 * each way (FEASIBILITY_SITE_SCALE sets another), on the photograph in full colour to the half page's edges; the
 * cadastre in white; the site's outline with its boundary lengths along its outer edges and the level at each corner;
 * what stands on it dashed, with its storeys and height; the streets' names and the lots' numbers. The zones, the
 * heights and the neighbours' buildings the page drew before are the massing's and the controls' to show.
 *
 * The photograph is the bundle's sharp one where it covers the crop, else the massing's wider one (soft at this
 * scale, but placed right); with no photograph at all the plan is drawn on paper, its lines grey and its words black,
 * the buildings round about outlined so the lots still read.
 */
function sitePlanFigure(b: FeasibilityBundle): { html: string; scale: number; legend: LegendEntry[]; photo: 'sharp' | 'soft' | 'none'; levels: number } {
  const fitted = fitSitePanel([b.siteRing], PAGE_W, PAGE_H);
  const asked = Number(process.env.FEASIBILITY_SITE_SCALE);
  const p: Panel = asked > 0 ? { ...fitted, scale: asked } : fitted;
  const pe = panelExtent(p);
  const covers = (e?: Extent) => !!e && e.xmin <= pe.xmin && e.xmax >= pe.xmax && e.ymin <= pe.ymin && e.ymax >= pe.ymax;
  const sharp = b.siteAerial?.tiles.length && b.siteAerial.extent ? b.siteAerial : null, soft = photoOf(b);
  const photo = sharp && (covers(sharp.extent) || !soft) ? sharp : soft;
  const kind = !photo ? 'none' : photo === sharp ? 'sharp' : 'soft';
  const sx = p.wMm / (pe.xmax - pe.xmin), sy = p.hMm / (pe.ymax - pe.ymin);
  const frameOf = (e: Extent) => ({ x: (e.xmin - pe.xmin) * sx, y: (pe.ymax - e.ymax) * sy, w: (e.xmax - e.xmin) * sx, h: (e.ymax - e.ymin) * sy });
  // the frame in lon/lat, for the lots' numbers
  const nw = mercatorToLonLat({ x: pe.xmin, y: pe.ymax }), se = mercatorToLonLat({ x: pe.xmax, y: pe.ymin });
  // (the lots nearest the site first: the plan writes some sixty words at most, and those it leaves out are the far ones)
  const fromSite = (lon: number, lat: number) => { const m = lonLatToMercator({ lon, lat }); return Math.hypot(m.x - p.center.x, m.y - p.center.y); };
  const numbers = parcelsOf(b).filter((pc) => pc.numbers?.length).flatMap((pc) => {
    const at = lotMiddle(pc.rings[0] ?? [], nw.lon, se.lat, se.lon, nw.lat);
    return at ? [{ lon: at[0], lat: at[1], text: numberLine(pc.numbers!) }] : [];
  }).sort((u, v) => fromSite(u.lon, u.lat) - fromSite(v.lon, v.lat));
  const standing = (b.existing ?? []).filter((e) => e.rings?.length && e.rings[0].length >= 3);
  const onSite = standing.map((e) => {
    const st = standingStoreys(e), h = e.heightM;
    const label = st ? `${e.storeys ? '' : '~'}${st} st${h ? ` · ${fmt(h, h % 1 ? 1 : 0)} m` : ''}` : h ? `${fmt(h, h % 1 ? 1 : 0)} m` : 'existing';
    return { rings: e.rings!, at: ringMiddle(e.rings![0]), label };
  });
  const k = mercatorScaleFactor(mercatorToLonLat(p.center).lat);
  const corners = (b.cornerRLs?.at ?? []).map((c) => ({ m: lonLatToMercator({ lon: c.lon, lat: c.lat }), rl: c.rl }));
  const scaleSaid = scaleWords(p.scale);
  const [lx0, ly0, lx1, ly1] = labelBox(['The site', scaleSaid]);
  const fb = furnitureBox(p, 'left');
  const { parts, levels } = sitePlanParts({
    panel: p,
    aerial: photo ? { tiles: photo.tiles, frame: frameOf(photo.extent!) } : null,
    noPhoto: 'paper',
    lots: parcelsOf(b).flatMap((pc) => pc.rings),
    siteRings: [b.siteRing],
    outline: [b.siteRing],
    onSite,
    around: b.context.map((c) => c.rings[0] ?? []).filter((rg) => rg.length >= 3),
    levelAt: corners.length ? (m) => corners.find((c) => Math.hypot(c.m.x - m.x, c.m.y - m.y) / k < 0.5)?.rl : undefined,
    roads: b.roads,
    fronts: b.frontages.filter((n): n is string => !!n),
    numbers,
    // (clear of the map's name over it and of its scale bar, which would cover them)
    keepOut: [{ x: (lx0 + lx1) / 2, y: (ly0 + ly1) / 2, w: lx1 - lx0, h: ly1 - ly0 }, { x: (fb.x0 + fb.x1) / 2, y: (fb.y0 + fb.y1) / 2, w: fb.x1 - fb.x0, h: fb.y1 - fb.y0 }],
  });
  const html = bleedFigure(0, PAGE_H, `<defs><clipPath id="${SITE_PLAN_CLIP}"><rect x="0" y="0" width="${PAGE_W}" height="${PAGE_H}"/></clipPath></defs><g clip-path="url(#${SITE_PLAN_CLIP})" font-family="${MAP_FONT}">${parts.join('\n')}</g>`)
    + mapLabel(0, ['The site', scaleSaid]);
  const key = sitePlanSwatches();
  const paper = kind === 'none';
  const legend: LegendEntry[] = [
    { swatch: key.site, label: 'Site boundary (digital cadastre), lengths in metres' },
    ...(levels ? [{ swatch: key.level, label: `Corner levels (RL m AHD) from ${fmt(b.cornerRLs!.intervalM, b.cornerRLs!.intervalM % 1 ? 1 : 0)} m contours` }] : []),
    ...(onSite.length ? [{ swatch: paper ? '<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="#5c5c5c" stroke-width="0.4" stroke-dasharray="1.4 0.8"/>' : key.building, label: 'Existing buildings on site, storeys and height' }] : []),
    { swatch: paper ? '<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="#ababab" stroke-width="0.25"/><path d="M2.5,0.6V3" stroke="#ababab" stroke-width="0.25"/>'
      : '<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#9a9a9a"/><path d="M2.5,0.6V3M0.4,1.8H2.5" stroke="#ffffff" stroke-width="0.25"/>', label: 'Lot boundaries (NSW cadastre) and street numbers' },
    ...(paper && b.context.length ? [{ swatch: '<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="#8c8c8c" stroke-width="0.3"/>', label: 'Neighbours' }] : []),
  ];
  return { html, scale: p.scale, legend, photo: kind, levels };
}

/** The first page's sources: the photograph and its capture, the cadastre and what is read off it, the levels, what stands. */
function sitePlanSources(b: FeasibilityBundle, plan: ReturnType<typeof sitePlanFigure>): string {
  // whose photograph the plan stands on: NSW Imagery's with its capture, or Google's with the credit its tiles carry
  // (Google publishes no capture for them)
  const shown = plan.photo === 'sharp' ? b.siteAerial : photoOf(b);
  const img = plan.photo === 'sharp' && shown?.source !== 'google' ? b.siteImagery : null;
  const captured = img ? ` (${[img.block ? `${titleCase(img.block)} block` : '', img.date ? `captured ${new Date(img.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : '', img.resolutionCm ? `${img.resolutionCm} cm` : ''].filter(Boolean).join(', ')})` : '';
  return [
    plan.photo !== 'none' ? `Aerial photograph: ${aerialCredit(shown)}${captured}.` : '',
    'Lot boundaries are from the NSW cadastre. Site area and boundary lengths are from the digital cadastre, not a survey, and are to be confirmed by survey.',
    plan.levels && b.cornerRLs ? `Corner levels are read from the ${fmt(b.cornerRLs.intervalM, b.cornerRLs.intervalM % 1 ? 1 : 0)} m contours (${b.cornerRLs.source}).` : '',
    (b.existing ?? []).some((e) => e.rings?.length) ? `Existing buildings on site: footprints from ${footprintSources(b)}${standingFromMeshes(b).traced ? ', or traced from Google\'s Photorealistic 3D Tiles' : ''}${standingFromMeshes(b).height ? `; heights from Google's Photorealistic 3D Tiles (${meshCredits(b)})` : ''}. Where no storey count is recorded, it is taken from the height.` : '',
  ].filter(Boolean).join(' ');
}

/** Spread one: the paths side by side, beside the site's plan. */
function overviewSlide(b: FeasibilityBundle, s: FeasibilityStudy, paths: Path[]): Slide {
  const A = b.siteAreaSqm ?? 0, c = b.controls, y = s.base;
  const ex = existingSummary(b.existing ?? []);
  const front = s.frontageLengths[0];
  const figs = zFigures([
    ['site area (cadastre)', A ? area(A) : '—'],
    ['lot', lotsShort(b.lotDescription)],
    ['frontage', front ? `${shortStreetName(front.name)} ${fmt(front.lengthM, 1)} m${s.frontageLengths.length > 1 ? ` + ${s.frontageLengths.length - 1} more` : ''}` : 'none found'],
  ], [
    ['zone', [c.zoneCode, c.zonePurpose].filter(Boolean).join(' ') || 'not mapped'],
    ['height of building', s.hob ? `${s.hob.rl ? `RL ${fmt(s.hob.value, 1)}${s.hob.metres ? ` · about ${m1(Math.round(s.hob.metres))}` : ''}` : m1(s.hob.value)}` : 'not mapped'],
    ['floor space ratio', c.fsr ? `${c.fsr.toFixed(2)}:1${A ? ` · ${area(c.fsr * A)}` : ''}` : 'not mapped'],
  ], 9.6);
  const table = ytable(
    [{ head: 'Option', w: '36mm' }, { head: 'Storeys', r: true }, { head: 'Height', r: true }, { head: 'Floor area', r: true }, { head: 'FSR', r: true }, { head: 'Units', r: true }, { head: 'Cars', r: true }, { head: '', w: '5mm' }, { head: 'Page', r: true }],
    paths.map((p) => ({
      cls: p.sc.id === 'withinControls' && p.y ? 'hi' : undefined,
      cells: [esc(SCENARIO_TITLE[p.sc.id]), esc(p.sc.storeys ?? '—'), p.sc.heightM ? esc(m1(p.sc.heightM)) : '—',
        esc(p.y?.gfa ? fmt(Math.round(p.y.gfa)) : p.sc.id === 'standsToday' && standsFloor(s, ex) ? `≈ ${fmt(Math.round(standsFloor(s, ex)!.sqm))}` : '—'), esc(p.sc.fsr ?? '—'), esc(p.sc.units ?? '—'), esc(p.sc.parking ?? '—'), okMark(p.sc.ok),
        pageOf(b, s, paths, p) ? String(pageOf(b, s, paths, p)).padStart(2, '0') : '—'],
    })));
  const blocks = [zBlock('The site', figs, 'The controls'), zBlock('The options', table), ...pathBars(b, s, paths)];
  const plan = sitePlanFigure(b);
  const right = plan.html;
  const legend = plan.legend;
  const exceeds = ex?.gbaSqm && ex.gbaSqm > Math.max(...paths.filter((p) => p.y && p.sc.id !== 'rebuiltAsStands').map((p) => p.y!.gba), 0);
  // What stands by the table's measure, its floor area (standsFloor), and what the controls add to it on the same
  // measure; its gross building area only where its massing is not known, set against the scheme's. It was its gross
  // building area against the scheme's floor area: "about 556 m²: redevelopment within the controls adds about
  // 4,444 m²", the table beside it giving what stands ≈ 403 m².
  const fl = standsFloor(s, ex);
  const standsSays = (more?: FeasibilityResult) => {
    if (!fl) return '';
    // (the gain from the two figures as the page writes them, so its sum is the reader's: 5,000 less 309 is 4,691)
    const gain = more ? Math.round(fl.gba ? more.gba : more.gfa) - Math.round(fl.sqm) : 0;
    return `The site has about ${area(fl.sqm)} of existing ${fl.gba ? 'gross building area' : 'floor area'}.${gain > 0 ? ` Redeveloping within the controls adds about ${area(gain)}.` : ''}`;
  };
  const one = ex?.count === 1;
  // (a sentence for every path the deck draws, so the room is theirs: at the brief's own 430 characters the sentences
  // after the one that crossed it were dropped, and Lidcombe's what stands, grown by " of floor area", took its TOD
  // controls, its bonus and its envelope off the page; the column has room for them over the sources)
  const drawn = (id: string) => paths.some((p) => p.sc.id === id);
  const narrative = s.noScheme ? brief([noSchemeSentence(b, s), standsSays()], 560) : brief([
    y.archetype === 'none'
      ? `${c.zoneCode ?? 'The zone'} permits no residential flat building, shop-top housing or office building. Its FSR alone gives ${A && c.fsr ? area(c.fsr * A) : 'the floor area'}.`
      : `Within the controls, the site fits ${y.archetype === 'mixed' ? '' : `${aOrAn(y.storeys)} `}${y.storeys}-storey ${y.archetype === 'mixed' ? 'shop-top housing' : y.archetype === 'commercial' ? 'commercial building' : 'residential flat building'} with ${andList([`${area(y.gfa)} of floor area`, y.units.total ? `${fmt(y.units.total)} apartments` : '', y.parking.total ? `${fmt(y.parking.total)} parking spaces` : ''])}.`,
    // the scheme across the whole site that the low and mid-rise housing controls give, where the LEP's zone takes none
    s.lmrY && s.lmr ? `Under the Housing SEPP's low and mid-rise housing controls (${s.lmr.distanceM <= 0 ? `in the ${s.lmr.name}` : `${fmt(s.lmr.distanceM)} m from the ${s.lmr.name}`}), ${lotCount(b) > 1 ? `the ${lotCount(b)} lots together fit` : 'the site fits'} a ${s.lmrY.storeys}-storey residential flat building with ${andList([`${area(s.lmrY.gfa)} of floor area`, s.lmrY.units.total ? `${fmt(s.lmrY.units.total)} apartments` : '', s.lmrY.parking.total ? `${fmt(s.lmrY.parking.total)} parking spaces` : ''])}.` : '',
    exceeds && s.retained ? `The existing ${one ? 'building' : 'buildings'} (${standsStoreysSaid(b, ex!) ?? 'height not recorded'}, ${about(standsFloor(s, ex)!.sqm, A)}) ${one ? 'exceeds' : 'exceed'} the controls but need not be cut back. Kept, or rebuilt to the same envelope under a clause 4.6 variation, ${one ? 'it gives' : 'they give'} about ${area(s.retained.gfa)}${s.retained.units.total ? ` and ${fmt(s.retained.units.total)} apartments` : ''}.`
      : exceeds ? `The existing ${one ? 'building' : 'buildings'} (${standsStoreysSaid(b, ex!) ?? 'height not recorded'}, ${about(standsFloor(s, ex)!.sqm, A)}) ${one ? 'exceeds' : 'exceed'} every option. Redeveloping within the controls would reduce the floor area.`
      : y.gfa ? standsSays(y)
      // (what is rebuilt to what stands, where the deck draws it and the zone gives no scheme to set it against: Maroubra's
      // page said nothing of it, as its page 04 does)
      : s.retained && drawn('rebuiltAsStands') ? `Kept, or rebuilt on the same footprint and storeys, the existing ${one ? 'building has' : 'buildings have'} about ${area(s.retained.gfa)}${s.retained.units.total ? ` and ${fmt(s.retained.units.total)} apartments` : ''}.` : '',
    s.reshaped && paths.some((p) => p.sc.id === 'reshaped') ? (s.reshaped.complies
      ? `Reshaped into feasible footprints to meet ADG solar access, the scheme has ${area(s.reshaped.y.gfa)}${s.reshaped.y.units.total ? ` and ${fmt(s.reshaped.y.units.total)} apartments` : ''}.`
      : `Reshaped into feasible footprints, the scheme has ${area(s.reshaped.y.gfa)}, but no layout meets ADG solar access here.`) : '',
    s.todY && paths.some((p) => p.sc.id === 'tod') ? `The Housing SEPP's TOD controls allow ${area(s.todY.gfa)}${s.todY.units.total ? ` and ${fmt(s.todY.units.total)} apartments` : ''}.` : '',
    s.bonus && paths.some((p) => p.sc.id === 'affordableBonus') ? `The affordable housing bonus adds ${area(s.bonus.gfa - y.gfa)}${s.bonus.units.total > y.units.total ? ` and ${fmt(s.bonus.units.total - y.units.total)} ${s.bonus.units.total - y.units.total === 1 ? 'apartment' : 'apartments'}` : ''}.` : '',
    s.max ? `Built to the full height, the envelope holds ${area(s.max.gfa)}. It needs a clause 4.6 variation or a planning proposal.` : '',
  ], 720);
  return { id: '01_feasibility', title: 'Feasibility', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + right, full: true,
    narrative, accent: inks().accent, legend, sources: `${sitePlanSources(b, plan)} ${NOT_A_DESIGN} Retrieved ${coverDate(b.generatedAt)}.` };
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
function landSlide(b: FeasibilityBundle, s: FeasibilityStudy): Slide {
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
  const cols = [{ head: 'Property', w: '31mm' }, { head: 'Land m²', r: true, w: '13mm' }, { head: 'Addresses', w: '16mm' }, { head: 'Owners', r: true, w: '12mm' }, { head: 'Land value', r: true, w: '16mm' }, { head: 'Per m²', r: true, w: '17mm' }, { head: 'Last sale', r: true }];
  const total = (label: string, ls: LandParcel[]): TRow => ({ cells: [label, fmt(sum(ls, (lp) => lp.areaSqm)), `${fmt(sum(ls, (lp) => lp.units))}`, fmt(sum(ls, (lp) => lp.owners)), money(sum(ls, (lp) => lp.landValue?.value)), perSqm(sum(ls, (lp) => lp.landValue?.value), sum(ls, (lp) => lp.areaSqm)), ''], cls: 'total' });
  // the nearest properties, those that touch the site first: as many as the column holds
  const shown = near.slice(0, Math.max(adjoining.length, Math.min(near.length, 12 - site.length)));
  const blocks = [
    zBlock('Site titles', ytable(cols, [...site.map(row), ...(site.length > 1 ? [total('The site', site)] : [])], true)),
    zBlock('Nearby properties · nearest first', ytable(cols, [...shown.map(row), ...(adjoining.length > 1 ? [total(`The ${adjoining.length} adjoining`, adjoining)] : [])], true)),
  ];
  // With the neighbours: what each adjoining property of one owner would add, by the floor space ratio of the study's
  // best path alone (no massing is drawn or tested for the larger site): its land, its floor area at the ratio, about
  // how many apartments at the path's own floor area to each, and the land value to an apartment.
  const lead = s.lmrY && s.lmr?.fsr ? { y: s.lmrY, fsr: s.lmr.fsr, word: 'the low and mid-rise FSR' } : b.controls.fsr && s.base.gfa ? { y: s.base, fsr: b.controls.fsr, word: 'the LEP FSR' } : undefined;
  const A0 = b.siteAreaSqm ?? siteArea;
  const perUnit = lead && lead.y.units.total ? lead.y.gfa / lead.y.units.total : 0;
  const joinRow = (label: string, add: LandParcel[], cls?: string): TRow => {
    const a = A0 + sum(add, (lp) => lp.areaSqm), v = siteValue + sum(add, (lp) => lp.landValue?.value);
    const gfa = add.length ? lead!.fsr * a : lead!.y.gfa, units = perUnit ? Math.round(gfa / perUnit) : 0;
    return { cells: [label, fmt(Math.round(a)), fmt(site.length + add.length), siteValue ? money(v) : '—', area(gfa), units ? fmt(units) : '—', units && siteValue ? money(v / units) : '—'], ...(cls ? { cls } : {}) };
  };
  // (the land value per apartment last, with the room the site's name and the figures spare it: "Land per unit" ran into
  // "Apartments" and past the table's edge)
  const joinCols = [{ head: 'Site', w: '27mm' }, { head: 'Land m²', r: true, w: '12mm' }, { head: 'Owners', r: true, w: '12mm' }, { head: 'Land value', r: true, w: '16mm' }, { head: 'Floor area', r: true, w: '17mm' }, { head: 'Apartments', r: true, w: '15mm' }, { head: 'Per apartment', r: true }];
  const shortAddr = (lp: LandParcel) => titleCase(lp.address.replace(/\s+[A-Z]+$/, '')).replace(/ (Road|Street|Avenue|Parade|Lane|Place)$/, (m) => ({ ' Road': ' Rd', ' Street': ' St', ' Avenue': ' Ave', ' Parade': ' Pde', ' Lane': ' Ln', ' Place': ' Pl' } as Record<string, string>)[m] ?? m);
  if (lead && perUnit && open.length) blocks.push(zBlock(`With the neighbours · at ${lead.word} of ${lead.fsr}:1`, ytable(joinCols,
    [joinRow('The site alone', []), ...open.slice(0, 5).map((lp) => joinRow(`+ ${shortAddr(lp)}`, [lp])), ...(open.length > 1 ? [joinRow(`+ all ${open.length}`, open, 'total')] : [])], true)));
  const name = (scale: number) => ['The land round the site', scaleWords(scale), 'units, owners and land value'];
  // the lots the future context joins as one site, by the rule of the path the study leads with: small and narrow
  // sites together, as a developer assembles a block (Z. 2026-11: "for amalgamation we should apply amalgamations of
  // small sites together")
  const fut = futureBy(b, s, leadRule(s)), groups = fut.buildings.filter((fb) => fb.lots.length > 1);
  const plan = planView(b, s, { x: 0, y: 0, w: PAGE_W, h: PAGE_H }, {}, 'land', { room: PLAN_ROOM, inset: 6, keepOut: [labelBox(name(5000))], bw: 'white', land, joined: groups.map((fb) => fb.landRing) });
  const KEY = keySwatches(), LI = landInks();
  const sw = (c: LandClass) => (landLines() ? landLineShape('M0.4,0.5H4.6V3.1H0.4Z', c, { x0: 0.4, y0: 0.5, x1: 4.6, y1: 3.1 }, 1.54)
    : `<path d="M0.4,0.5H4.6V3.1H0.4Z" fill="${tint(LI[c], LAND_TINT)}" stroke="${LI[c] === '#ffffff' ? '#8f8f8f' : LI[c]}" stroke-width="0.3"/>`);
  const classes = (['open', 'strata', 'locked'] as LandClass[]).filter((c) => near.some((lp) => landClass(lp) === c));
  const legend: LegendEntry[] = [{ swatch: KEY.site, label: 'The site' }, ...classes.map((c) => ({ swatch: sw(c), label: LAND_WORD[c] })),
    { swatch: `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="#ffffff" stroke="${landLines() ? LAND_PEN().strata : '#1c1c1c'}" stroke-width="0.3"/>`, label: landLines() ? 'Buildings, in the line of their land; each lot shows' : 'Buildings; each lot shows its street number, units (if several) and land value' },
    ...(groups.length ? [{ swatch: `<rect x="0.4" y="0.6" width="4.2" height="2.4" fill="none" stroke="${JOINED_INK()}" stroke-width="0.4" stroke-dasharray="0.9,0.5"/>`,
      label: `Neighbours' future: ${fmt(groups.reduce((t, fb) => t + fb.lots.length, 0))} lots joined into ${fmt(groups.length)} ${groups.length === 1 ? 'site' : 'sites'} (small and narrow lots amalgamated)` }] : []),
    ...(plan.kerbs.length ? [{ swatch: `<path d="M0.4,1.8H4.6" fill="none" stroke="#8c8c8c" stroke-width="0.25"/>`, label: 'Kerb line, indicative' }] : [])];
  const count = (k: number, one: string, many: string) => `${k === 1 ? 'one' : COUNT_WORD[k]?.toLowerCase() ?? k} ${k === 1 ? one : many}`;
  const adjStrata = adjoining.filter((lp) => lp.strata), adjLocked = adjoining.filter((lp) => landClass(lp) === 'locked');
  const all = (ls: LandParcel[]) => ls.length === adjoining.length;
  const word = (k: number) => (k === 1 ? 'one' : COUNT_WORD[k]?.toLowerCase() ?? fmt(k)), owners = fmt(sum(adjStrata, (lp) => lp.owners));
  const adjoinWords = all(open) ? (adjoining.length === 1 ? ', with one owner and development potential' : ', each with one owner and development potential')
    : all(adjStrata) ? (adjoining.length === 1 ? `, a strata scheme with ${owners} owners` : `, all strata schemes with ${owners} owners`)
    : `: ${andList([open.length ? `${word(open.length)} with one owner and development potential` : '', adjStrata.length ? `${word(adjStrata.length)} strata ${adjStrata.length === 1 ? 'scheme' : 'schemes'} (${owners} owners)` : '', adjLocked.length ? `${word(adjLocked.length)} of low potential` : ''])}`;
  const narrative = brief([
    `The site has ${count(site.length, 'title', 'titles')} and ${count(siteUnits, 'address', 'addresses')} on ${area(siteArea)}.${siteValue ? ` The land is valued at ${money(siteValue)} (${perSqm(siteValue, siteArea)}, land only).` : ''}`,
    adjoining.length ? `${count(adjoining.length, 'property adjoins', 'properties adjoin').replace(/^./, (ch) => ch.toUpperCase())} the site${adjoinWords}.${sum(adjoining, (lp) => lp.landValue?.value) ? ` ${adjoining.length === 1 ? 'It covers' : 'They cover'} ${area(sum(adjoining, (lp) => lp.areaSqm))}, valued at ${money(sum(adjoining, (lp) => lp.landValue?.value))}.` : ''}` : 'No other property adjoins the site.',
    lead && perUnit && open.length ? `Adding ${open.length === 1 ? 'it' : `all ${open.length}`} would make the site ${area(A0 + sum(open, (lp) => lp.areaSqm))}. By ${lead.word} alone, that gives about ${fmt(Math.round((lead.fsr * (A0 + sum(open, (lp) => lp.areaSqm))) / perUnit))} apartments, not ${fmt(lead.y.units.total)}.` : '',
    near.some((lp) => lp.strata) ? `Within ${LAND_REACH_M} m, ${count(near.filter((lp) => lp.strata).length, 'property is a strata scheme', 'properties are strata schemes')}, with ${fmt(sum(near.filter((lp) => lp.strata), (lp) => lp.owners))} owners.` : '',
  ], 560);
  return { id: '02_land', title: 'The land round the site', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + bleedFigure(0, PAGE_H, plan.svg) + mapLabel(0, name(plan.scale)), full: true, narrative, accent: inks().accent, legend,
    sources: `Properties, unit addresses and strata plans are from the NSW cadastre and property register, read as in the capacity study. Ownership comes from plan types, not title searches; a strata scheme counts one owner per lot. Land values are the NSW Valuer General's${year ? ` (base date 1 July ${year})` : ''}, for the land only, without buildings. Sales are the latest on the Valuer General's register: whole properties, or a strata scheme's median unit sale. Neither is a valuation.${lead && perUnit && open.length ? ' "With the neighbours" is the larger site\'s area times the FSR, divided by the floor area per apartment of the study\'s option. No massing of it is drawn or tested, and its sun, shadow and separations are not checked.' : ''} ${NOT_A_DESIGN} Retrieved ${coverDate(b.generatedAt)}.` };
}

/** The pages a path's own pages point to: its floors (with its separations), and the page its shadow is on with every path's. */
interface PathRefs { floors?: number; shadow?: number; /** The booklet's one camera, for the page's massing. */ camera?: BookCamera }
/** What a path's own page says of where its floors and its shadow are, for its sources line. */
function refsNote(refs: PathRefs): string {
  const pg = (k: number) => String(k).padStart(2, '0');
  return `${refs.floors ? ` Typical floors and building separation are on page ${pg(refs.floors)}.` : ''}${refs.shadow ? ` The shadows of all options are on page ${pg(refs.shadow)}.` : ''}`;
}
/**
 * A path's separations, a row of a table of criteria: ADG 3F-1 against the buildings that face it, today and with
 * the neighbours built out. It was the plan page's criterion; the plan page is gone (Z. 2026-12: "there is no reason
 * for plan view when we have isometric plans done"), and the row stands on the path's spread, beside its other ADG
 * rows, so no path's separations go unreported, those with no floors to draw too.
 */
function separationRow(ps: PathSun): TRow {
  const today = separationShort(ps), later = ps.separationBuiltOut.length ? ((k) => (k ? `${k} short built out` : 'clear built out'))(ps.separationBuiltOut.filter((r) => r.today.status === 'short').length) : '';
  return { cells: ['ADG 3F-1 separation', '12 / 18 / 24 m by storeys', esc([today === 'none near' ? 'none near today' : `${today} today`, later].filter(Boolean).join('; ')), okMark(separationOk(ps))] };
}

/** A path's spread: its figures, its controls, its schedule and its mix; its massing the whole right page. */
function schemeSlide(b: FeasibilityBundle, s0: FeasibilityStudy, p: Path, n: number, last: number, refs: PathRefs = {}, ps?: PathSun): Slide {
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
    apartments ? [y.gfaByUse.retail ? 'saleable area · retail' : 'saleable area', `${area(y.nsa)} NSA${y.gfaByUse.retail ? ` · ${area(y.gfaByUse.retail * a.retailNlaRatio)} retail NLA` : ''}`] : ['retail', y.gfaByUse.retail ? `${area(y.gfaByUse.retail)} GFA` : '—'],
    ['car parking', y.parking.total ? `${fmt(y.parking.total)} spaces · ${y.parking.basementLevels} basement ${y.parking.basementLevels === 1 ? 'level' : 'levels'}` : '—'],
  ], 9.6);
  // Against the controls: the LEP's (lifted by the bonus on its spread), and the ADG's that the drawing answers.
  const ctl: TRow[] = [];
  const todPath = id === 'tod' && s.tod ? s.tod : undefined;
  if (todPath) {
    // the TOD's standards, or the LEP's where more generous
    const lim = todPath.hobM ?? 0, ratioCap = todPath.fsr ?? 0;
    // (the height that applies, and whose: the TOD's, the LEP's where more generous with the TOD's own beside it)
    const seppH = y.archetype === 'mixed' ? TOD_SEPP.shopTopHeightM : TOD_SEPP.rfbHeightM, lepOn = !!(s.hob?.metres && s.hob.metres >= lim - 1e-6);
    ctl.push({ cells: ['Height of building', esc(`${m1(lim)} (${!lepOn ? 'TOD' : Math.abs(lim - seppH) < 1e-6 ? 'TOD and LEP' : `LEP; TOD ${m1(seppH)}`})`), esc(y.heightM ? `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}` : '—'), okMark(y.heightM ? y.heightM <= lim + 1e-6 : null)] });
    ctl.push({ cells: ['Floor space ratio', esc(`${ratioCap.toFixed(2)}:1 (TOD)`), esc(ratio(y.gfa, A)), okMark(y.gfa ? y.gfa <= ratioCap * A + 1 : null)] });
    if (A) ctl.push({ cells: ['Gross floor area', esc(area(ratioCap * A)), esc(y.gfa ? area(y.gfa) : '—'), okMark(y.gfa ? y.gfa <= ratioCap * A + 1 : null)] });
    if (todPath.lotWidthM !== undefined) ctl.push({ cells: ['Lot width (TOD)', esc(`${TOD_SEPP.minLotWidthM} m`), esc(`${fmt(todPath.lotWidthM, 1)} m`), okMark(todPath.wideEnough ?? null)] });
    ctl.push({ cells: ['Affordable housing (TOD)', esc('2% of GFA from 2,000 m²'), esc(y.gfa >= TOD_SEPP.affordableFromSqm ? `${area(y.gfa * TOD_SEPP.affordableShare)}, in perpetuity` : 'not required under 2,000 m²'), okMark(true)] });
  } else if (id === 'lowMidRise' && s.lmr) {
    // the low and mid-rise housing standards, or the LEP's where more generous, and the lot they ask for: four rows
    // (the ratio with its floor area, the lot's size with its width), so the page's tables stay clear of its key
    const l = s.lmr, lim = l.hobM ?? 0, ratioCap = l.fsr ?? 0;
    const lepOn = !!(s.hob?.metres && s.hob.metres >= lim - 1e-6), seppH = LMR_LOW_RISE.heightM;
    ctl.push({ cells: ['Height of building', esc(`${m1(lim)} (${!lepOn ? 'LMR' : Math.abs(lim - seppH) < 1e-6 ? 'LMR and LEP' : `LEP; LMR ${m1(seppH)}`})`), esc(y.heightM ? `${m1(Math.round(y.heightM * 10) / 10)}, ${storeyWord(y.storeys)}` : '—'), okMark(y.heightM ? y.heightM <= lim + 1e-6 : null)] });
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
      ? { cells: ['ADG 2E building depth', '12–18 m', 'existing; to be tested', okMark(null)] }
      : id === 'lowMidRise'
        ? { cells: ['ADG 2E building depth', '12–18 m', 'one envelope; plan to be designed', okMark(null)] }
      : laid
        ? { cells: ['ADG 2E building depth', '12–18 m', esc(deepest > 18 ? `${fmt(deepest)} m, apartments facing east and west` : `${fmt(deepest)} m`), okMark(deepest > 18 ? null : true)] }
      : { cells: ['ADG 2E building depth', '12–18 m', esc(y.tiers.some((t) => t.held === 'deep') ? `storeys over ${fmt(a.maxDepth)}\u00a0m deep; to be\u00a0designed` : y.tiers.some((t) => t.held === 'depth') ? `plates kept to ${fmt(a.maxDepth)} m` : `${fmt(a.maxDepth)} m or less`), okMark(y.tiers.some((t) => t.held === 'deep') ? null : true)] });
    const ds = y.adg.deepSoil;
    ctl.push({ cells: ['ADG 3E deep soil', esc(area(ds.requiredSqm)), esc(ds.possible ? `${area(ds.groundFreeSqm)} clear` : 'none possible'), okMark(ds.possible)] });
  }
  // (its separations, which its plan page tested, where it has no floors page to give them: the floors page's table holds every one)
  if (ps && !refs.floors) ctl.push(separationRow(ps));
  // Each path's tables keep the same columns, page after page: the widths are the widest any path needs.
  const ctlTable = ytable([{ head: 'Control', w: '38mm' }, { head: id === 'affordableBonus' ? 'Permitted with the bonus' : 'Permitted', w: '50mm' }, { head: 'This option' }, { head: '', w: '5mm' }], ctl, true);
  // The schedule, tier by tier, keyed to the plan's numbers.
  const set = (v: number) => fmt(v, v % 1 ? 1 : 0);
  const gfaOf = (i: number) => y.floors.filter((f) => f.tier === i).reduce((sum, f) => sum + f.gfa, 0);
  const sched: TRow[] = y.tiers.map((t, i) => {
    const built = Math.max(0, Math.min(t.to, y.storeys) - t.from + 1);
    const st = t.from === t.to ? `${t.from}` : `${t.from}–${t.to}`;
    const held = t.held === 'tower' ? ', tower\u00a0plate' : t.held === 'depth' ? `, ${m1(a.maxDepth)}\u00a0deep` : t.held === 'deep' ? ', full\u00a0plate' : '';
    // a reshaped scheme's building is named by its plan: "single-loaded, 12 m"
    const use = id === 'reshaped' && t.name.includes(' · ') ? t.name.split(' · ')[1] : USE_WORD[t.use] + held;
    return { cls: built ? undefined : 'dim', cells: [tierKey(i + 1), esc(built && built < t.to - t.from + 1 ? `${st} (${built} built)` : st), esc(use),
      esc(t.existing ? 'existing' : `${set(t.front)} / ${set(t.side)} / ${set(t.rear)} m`), esc(area(t.plateSqm)), esc(built ? area(gfaOf(i)) : 'not built')] };
  });
  if (y.tiers.length) sched.push({ cls: 'tot', cells: ['Total', esc(storeyWord(y.storeys)), '', '', esc(area(y.gba)), esc(area(y.gfa))] });
  const schedTable = y.tiers.length
    ? ytable([{ head: 'Tier', w: '9mm' }, { head: 'Storeys', w: '22mm' }, { head: 'Use', w: '24mm' }, { head: 'Setbacks F / S / R', w: '28mm' }, { head: 'Plate GBA', r: true }, { head: 'GFA', r: true, w: '18mm' }], sched, true)
    : '<div class="ynote">No building type is studied for this zone. Only the floor area the FSR allows is given.</div>';
  const blocks = [zBlock('The scheme', figs), zBlock('Against the controls', ctlTable), zBlock('Schedule', schedTable)];
  if (apartments) {
    const kinds = inMix(y);
    const pc = (v: number) => `${fmt(v * 100, (v * 100) % 1 ? 1 : 0)}%`;
    const mixRows: TRow[] = kinds.map((kd) => ({ cells: [esc(UNIT_NAME[kd]), esc(pc(a.mix[kd])), esc(area(ADG_MINIMUM[kd])), esc(area(a.sizes[kd])), esc(fmt(y.units[kd])), esc(area(y.units[kd] * a.sizes[kd]))] }));
    mixRows.push({ cls: 'tot', cells: ['Total', '', '', esc(`avg ${fmt(y.averageUnitSqm, 1)} m²`), esc(fmt(y.units.total)), esc(area(kinds.reduce((t, kd) => t + y.units[kd] * a.sizes[kd], 0)))] });
    blocks.push(zBlock('Apartments', ytable([{ head: 'Type', w: '24mm' }, { head: 'Share', r: true, w: '16mm' }, { head: 'ADG 4D min.', r: true, w: '28mm' }, { head: 'Area each', r: true, w: '24mm' }, { head: 'No.', r: true, w: '14mm' }, { head: 'Area', r: true }], mixRows, true)));
  }
  const figures = schemeFigures(b, s, { y }, id, y.storeys ? `${storeyWord(y.storeys)} · ${area(y.gfa)} GFA${y.units.total ? ` · ${fmt(y.units.total)} apartments` : ''}` : 'the height plane over the site', undefined, refs.camera);
  const governs = y.governs === 'fsr' ? `The FSR is the limit. The height alone would allow ${y.storeysByHeight} storeys.` : y.governs === 'envelope' ? 'The setbacks and height are the limit. The FSR is not reached.' : 'No FSR is mapped. The height is the limit.';
  // (every option's statement in two sentences: "the site fits 7 storeys, 23.2m to the roof. It has 5,000 m² of floor area (2.20:1), 58 apartments and 64 parking spaces.")
  const size = `${storeyWord(y.storeys)}, ${m1(Math.round(y.heightM * 10) / 10)} to the roof`;
  const has = andList([`${area(y.gfa)} of floor area (${ratio(y.gfa, A)})`, y.units.total ? `${fmt(y.units.total)} apartments` : '', y.parking.total ? `${fmt(y.parking.total)} parking spaces` : '']);
  const aff = Math.round(y.units.total * 0.15), more = y.units.total - s.base.units.total;
  const narrative = id === 'withinControls'
    ? brief([y.archetype === 'none' ? `${c.zoneCode ?? 'The zone'} permits no residential flat building, shop-top housing or office building.` : `Within the LEP height and FSR and the ADG building separation, the site fits ${size}. It has ${has}.`, y.archetype === 'none' ? '' : governs])
    : id === 'affordableBonus'
      ? brief([`With the Housing SEPP in-fill bonus (${pct}% more height and FSR for 15% affordable housing, held for 15 years), the site fits ${size}. It has ${aff ? has.replace(/ apartments?\b/, (w) => `${w} (about ${fmt(aff)} affordable)`) : has}.`,
        `That is ${area(y.gfa - s.base.gfa)}${more > 0 ? ` and ${fmt(more)} ${more === 1 ? 'apartment' : 'apartments'}` : ''} more than within the controls. Eligibility to be confirmed.`])
      : id === 'lowMidRise' && s.lmr
        ? brief([`Under the Housing SEPP's low and mid-rise housing controls (${s.lmr.distanceM <= 0 ? `in the ${s.lmr.name}` : `${fmt(s.lmr.distanceM)} m from the ${s.lmr.name}`}), ${lotCount(b) > 1 ? `the ${lotCount(b)} lots together fit` : 'the site fits'} ${size}, as one envelope within the setbacks and height. It has ${has}.`,
          y.governs === 'fsr' ? `The FSR of ${(s.lmr.fsr ?? 0).toFixed(2)}:1 is the limit. It allows ${pctOf(y.gfa, y.gfaCapacity)} of the ${area(y.gfaCapacity)} the envelope would hold.` : 'The setbacks and height are the limit. The FSR is not reached.',
          `${s.standing?.gfa ? `The existing ${existingSummary(b.existing ?? [])?.count === 1 ? 'building has' : 'buildings have'} about ${area(s.standing.gfa)}. ` : ''}Eligibility to be confirmed.`], 680)
      : id === 'tod' && s.tod
        ? brief([`Under the Housing SEPP's TOD controls in the ${s.tod.name} TOD area, the site fits ${size}. It has ${has}.`,
          `That is ${area(y.gfa - s.base.gfa)}${more > 0 ? ` and ${fmt(more)} ${more === 1 ? 'apartment' : 'apartments'}` : ''} more than the LEP controls give.${y.gfa >= TOD_SEPP.affordableFromSqm ? ` Of the floor area, ${area(y.gfa * TOD_SEPP.affordableShare)} is affordable housing in perpetuity.` : ''}`])
      : id === 'reshaped' && s.reshaped
        ? brief([`Reshaped into the study's feasible footprints (${s.reshaped.layout}), the site fits ${size}. It has ${has}.`,
          s.reshaped.complies
            ? `Of the apartments, ${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} get ${sunRule(b).hours} hours of sun at mid winter and ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} get none, which meets ADG 4A. ${s.base.gfa > y.gfa + 1 ? `That is ${area(s.base.gfa - y.gfa)} less floor area than within the controls, the cost of meeting ADG 4A.` : 'It keeps all the floor area of the option within the controls.'}`
            : `No layout of these footprints meets ADG 4A here. The nearest is drawn: ${pctOf(s.reshaped.sun.meeting, s.reshaped.sun.total)} of its apartments get ${sunRule(b).hours} hours and ${pctOf(s.reshaped.sun.none, s.reshaped.sun.total)} get none.`])
      : id === 'rebuiltAsStands'
        ? rebuiltNarrative(b, s, y, size, has)
      : brief([`Built to the full height within the setbacks, the envelope is ${size}. It has ${has}.`,
        c.fsr ? `That is ${area(y.gfa - s.base.gfa)} over the LEP's ${c.fsr.toFixed(2)}:1, which a clause 4.6 variation or a planning proposal must justify.` : '']);
  return { id: `${String(n).padStart(2, '0')}_${id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)}`, title: SCENARIO_TITLE[id], subtitle: subtitleOf(b, s), textHtml: '',
    // (a spread that gives its separations a row, having no floors page to give them, closes its blocks up by the row:
    // Maroubra's rebuilt to what stands ran its last table 0.4 mm into its key with it)
    figureHtml: (ps && !refs.floors ? zFlow(blocks).replace('class="zflow"', 'class="zflow ztight"') : zFlow(blocks)) + figures.html, full: true, narrative, accent: id === 'envelopeToHeight' ? inks().F.deep : inks().accent,
    legend: schemeLegend(b, s, y, false, figures.kerbs, figures.html, figures.seen), sources: `${NOT_A_DESIGN} ${id === 'rebuiltAsStands' ? rebuiltBasis(b, s, y) : PATH_BASIS[id]}${s.tod?.regime === 'alternative' && (id === 'withinControls' || id === 'reshaped') ? ` Here the LEP height and FSR are ${s.tod.alternative!.council}'s alternative TOD controls${s.tod.alternative!.from ? `, in force from ${s.tod.alternative!.from}` : ''}.` : ''}${ps && !refs.floors ? ` ${SEPARATION_NOTE}` : ''}${refsNote(refs)} All assumptions are on page ${String(last).padStart(2, '0')}.${meshNote(b)}${treesNote(b)}` };
}

/** The neighbours' future, as the keys name it. */
const futLabel = (s: FeasibilityStudy, b: FeasibilityBundle) => `Neighbours' future: feasible footprints to ${FUTURE_WORDS[s.future.rule]}, on lots (single or joined) ${b.capacity ? 'the capacity study finds could redevelop' : 'that may redevelop'}`;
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
const testedPaths = (b: FeasibilityBundle, s: FeasibilityStudy, paths: Path[]) => paths
  .map((p): Path => (p.sc.id === 'standsToday' ? { ...p, y: s.standing } : p))
  .filter((p) => p.y && p.y.storeys > 0 && pathSun(b, s, p.sc.id)?.shadow).map((p) => ({ p, ps: pathSun(b, s, p.sc.id)! }));
/** Whether a tested path has typical floors to draw (a tier of its scheme a bar or an L): they have a page of their own, after its plan's. */
const hasFloorsOf = (id: Scenario['id'], ps: PathSun) => id !== 'standsToday' && id !== 'rebuiltAsStands' && floorBars(ps.y).length > 0;
/** Whether a tested path holds apartments: its solar access has a page of its own, after its shadow's. */
export const hasHomes = (ps: PathSun) => (ps.apartments?.total ?? 0) > 0;
/** A path's added shadow in a few words: "4 lots, 1 heritage item", or "none". */
function shadowShort(ps: PathSun): string {
  const sh = ps.shadow!;
  const said = (['home', 'heritage', 'park'] as ShadeKind[]).filter((k) => sh.shaded[k]).map((k) => `${sh.shaded[k]} ${k === 'home' ? (sh.shaded[k] === 1 ? 'lot' : 'lots') : k === 'park' ? (sh.shaded[k] === 1 ? 'park' : 'parks') : (sh.shaded[k] === 1 ? 'heritage item' : 'heritage items')}`);
  return said.length ? said.join(', ') : 'none';
}
/** A path's separations in a few words: "1 short", "2 blank wall", "clear", "none near". */
function separationShort(ps: PathSun): string {
  if (!ps.separation.length) return 'none near';
  const short = ps.separation.filter((r) => worseReading(r).status === 'short').length, blank = ps.separation.filter((r) => worseReading(r).status === 'blank').length;
  return [short ? `${short} short` : '', blank ? `${blank} blank wall` : ''].filter(Boolean).join(', ') || 'clear';
}
/** A drawing at any place on the spread, drawn into a box at its own origin. */
const figureAt = (left: number, top: number, w: number, h: number, inner: string) =>
  `<svg class="abs" style="left:${left}mm;top:${top}mm" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="${tpl().font}" fill="${tpl().ink}">${inner}</svg>`;
/**
 * An option's name on every page, its floors page, the shadow, sun eye and solar pages too: one name per option, the
 * same in titles, tables, keys and sentences, where it keeps its capital ('than Within the controls (67%)').
 */
export const TEST_NAME: Record<Scenario['id'], string> = SCENARIO_TITLE;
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
function floorSketches(y: FeasibilityResult, budgetMm = 70, wide?: { colMm: number; kMax: number }): string {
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
    const kind = bb.ell ? `an L of two wings, ${fmt(Math.round(wings[0]))} m and ${fmt(Math.round(wings[1]))} m deep, ${wings.every((d) => d > 13.5) ? 'double-loaded' : wings.every((d) => d <= 13.5) ? 'single-loaded' : 'one double-loaded, one single-loaded'}, the lifts and stairs at its corner${Math.max(...wings) > 22.5 ? '; a wing deeper than the study\'s 22 m, the plan to design' : ''}`
      : single ? 'single-loaded, a gallery along one side' : bb.D <= 19.5 ? 'double-loaded, a corridor down the middle'
        : `double-loaded${bb.axisNS ? ', facing east and west' : ''}${bb.D > 22.5 ? '; deeper than the study\'s 22 m, the plan to design' : ''}`;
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
    + `<div style="font-size:${6 * F}pt;line-height:1.35;color:#8a8a8a;margin-left:8mm">A diagram of how each plate could be planned, after the study's feasible footprints (single-loaded 12 m, double-loaded 18 m, 22 m facing east and west), its apartments in the study's mix: lifts and stairs crossed, the corridor or gallery white. Not a design.</div>`;
}

/** How the floors page draws a scheme's typical floors where FEASIBILITY_PLAN_FLOORS does not say: as an exploded isometric, or one flat plan over the next. */
const PLAN_FLOORS_DEFAULT: 'flat' | 'exploded' = 'exploded';
const floorsDrawnAs = (): 'flat' | 'exploded' => (process.env.FEASIBILITY_PLAN_FLOORS === 'flat' ? 'flat' : process.env.FEASIBILITY_PLAN_FLOORS === 'exploded' ? 'exploded' : PLAN_FLOORS_DEFAULT);
/** How much of the town the ground of an exploded isometric shows round the site, metres. */
const EXPLODE_GROUND_M = 6;
/** What an exploded floor is lifted clear of the one under it by, on the page, metres. */
const EXPLODE_CLEAR_M = 6;
/** The least a tier of one storey stands under the floor it is cut at: its slab, metres. */
const EXPLODE_SLAB_M = 0.4;
/** How thick the wall round a floor that is looked into is drawn: the building's skin, metres. */
const SKIN_M = 0.3;
/**
 * How plainly a looked-into floor's skin is read (Z. 2026-12, of a facade drawn with every post of its frames:
 * "some walls are to complex, too detailed and complicated, try to simplify them please"): a corner is wall for
 * `SKIN_CORNER_M`; a pier under `SKIN_PIER_M` between two openings of a kind is theirs; an opening under
 * `SKIN_OPENING_M` is wall; a window has a post every `SKIN_BAY_M`, metres.
 */
const SKIN_CORNER_M = 0.35, SKIN_PIER_M = 0.5, SKIN_OPENING_M = 0.45, SKIN_BAY_M = 1.8;
/**
 * How far a type's own outer line may stand from the building's and still be read along it, metres: a plate is not
 * quite the rectangle its floor is planned on, and at the end of a plate 0.7 m out of square a corner type's open
 * side stood 0.87 m inside the building's line, was not read, and was drawn as wall for its first two metres.
 */
const SKIN_SNAP_M = 1.2;
/** A balcony turned round a corner of the building: how far along its edge from the corner its depth is read, the least depth that is a balcony's and the most that is opened, metres. */
const SKIN_TURN = { read: 1.5, least: 0.9, most: 4 };
/**
 * How high a balcony's balustrade is drawn on a floor that is looked into, metres: lower than one is built, so that
 * the rooms behind it are seen over it (Z. 2026-12, of balustrades drawn 1 m high: "balustrades lower").
 */
const BALUSTRADE_M = 0.6;
/** How thick a loggia's balustrade is: a low wall, half the skin's. */
const BALUSTRADE_THICK_M = 0.15;
/** The glass of a window in a floor that is looked into: a pale grey, cooler than a wall's shade. */
const GLASS_INK = '#e3eaee';
/**
 * How far past the drawing's own edges the ground of an exploded isometric is read, millimetres: the town is drawn
 * wherever on the drawing's half of the spread it falls, its lots, kerbs, street names and buildings (Z. 2026-12, of
 * a town drawn for some metres round the site: "draw much wider context please", "it should fill the half page").
 */
const EXPLODE_VIEW_PAST_MM = 2;
/** A dimension on the ground of an exploded isometric, as the plans' are drawn: a fine line run past its ends, an oblique tick at each, its metres over it. Millimetres. */
/** Canary's furniture on a floor looked into in no manner (plainManner): how dark a side turned from the light is, of its kind's colour. */
const CANARY_STOOD = { shade: 0.8 };
/** A tier's number on the floors' drawing: its ring's radius (the plan's), a smaller one for a low wall, and how far inside a wall's edges it stands; millimetres. */
const EXPLODE_BADGE = { r: 2.2, small: 1.7, inMm: 0.45 };
const EXPLODE_DIM = { line: 0.16, tick: 0.32, tickHalf: 0.75, overrun: 0.9, fs: 2.25, fsAsked: 1.6, gap: 0.55, setbackM: 30, most: 14, /** The room a tier's lift leaves a separation drawn behind the tier under it, past its far end, and the most it is lifted for one: metres as the page shows them. */ liftRoom: 3.5, liftMost: 14, /** A figure's white halo: a line it lies over (a lot's, a wall's foot, a lift line) stops short of its letters. */ halo: 'stroke="#ffffff" stroke-width="0.32" stroke-linejoin="round" paint-order="stroke"', /** How near its line a nearer building's dimension ends for a separation to run on through that building, m. */ throughM: 1, /** How far short of a figure's letters the town's lines stop, in its own units. */ clear: 0.45, /** How near a figure's letters, in its own units, the middle of a line of the town (a building's edge, a lot's or a kerb's line) or of a tier may run before the line is taken to run through them: half the heaviest such line a manner draws where it does not give way round a figure: the box is the letters' advance to a capital's height, which their ink keeps inside. The town's in the town's own units, which its drawing scales to the page with its lines: a building's edge, 0.12; a line on the ground, 0.2 (Flamingo's kerb; a lot's, 0.18 in Kingfisher's town). A tier's on the page: its wall, 0.3 mm in Kingfisher's. One reach, 0.08 mm, let Maroubra's lot line, 0.3 mm wide on its page, touch the last m of a min 12 m. */ reach: { town: 0.06, ground: 0.1, tier: 0.15 }, /** And how much further from each such line a figure moved off one is set, where its line at the height it is set at gives it a place so, mm on the page: white a pixel wide between the line and its letters in the page's preview (420 mm across in 2384 pixels). Moved by a hair only, Lidcombe's 8.1 m kept its min 12 m 0.03 mm from a roof's edge, which read as touching it there. */ room: 0.2, /** How far over the highest of the heights a separation is drawn at its line may be raised, on witness lines, to give its figure a place no line runs through: a storey, the tallest a scheme has (a ground floor of shops, 4.5 m), m. */ overM: 4.5 };
/** A figure's letters' advances, per em, in the face a look sets them in: DejaVu Sans (Flamingo's and Kingfisher's,
 * the widest), or Arial's metrics (Liberation Sans, which Chrome sets Heron's and Canary's narrow face in where none of
 * the narrow faces it names is to be had; Arial Narrow and Liberation Sans Narrow are narrower), as Chrome sets them.
 * A letter not listed is taken as wide as an m. */
const ADVANCE = {
  wide: { digit: 0.636, '.': 0.318, ',': 0.318, ' ': 0.318, '\u00a0': 0.318, m: 0.974, i: 0.278, n: 0.634 },
  arial: { digit: 0.556, '.': 0.278, ',': 0.278, ' ': 0.278, '\u00a0': 0.278, m: 0.833, i: 0.222, n: 0.556 },
} as const;
/** A line of letters' width, mm: each letter's advance at `fs`, and the letter spacing after each. */
function lettersW(t: string, fs: number, face: keyof typeof ADVANCE, spacing = 0): number {
  const adv: Record<string, number> = ADVANCE[face];
  return [...t].reduce((w, ch) => w + (/\d/.test(ch) ? adv.digit : adv[ch] ?? adv.m) * fs + spacing, 0);
}
/** A line's pieces within a box. */
function lineIn(pts: XY[], x0: number, y0: number, x1: number, y1: number): XY[][] {
  const out: XY[][] = [];
  let cur: XY[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y;
    let t0 = 0, t1 = 1, ok = true;
    for (const [pp, qq] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) {
      if (Math.abs(pp) < 1e-12) { if (qq < 0) ok = false; continue; }
      const rr = qq / pp;
      if (pp < 0) { if (rr > t1) ok = false; else if (rr > t0) t0 = rr; } else if (rr < t0) ok = false; else if (rr < t1) t1 = rr;
    }
    if (!ok || t0 > t1) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    if (!cur.length || t0 > 0) { if (cur.length > 1) out.push(cur); cur = [{ x: a.x + dx * t0, y: a.y + dy * t0 }]; }
    cur.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
    if (t1 < 1) { out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
/** How far along a ray (from o, a unit way) it first meets a ring's edge, metres; none where it does not. */
function rayTo(o: XY, way: XY, ring: XY[]): number | null {
  let best = Infinity;
  ring.forEach((pp, i) => {
    const qq = ring[(i + 1) % ring.length], fx = qq.x - pp.x, fy = qq.y - pp.y, den = way.x * fy - way.y * fx;
    if (Math.abs(den) < 1e-9) return;
    const tt = ((pp.x - o.x) * fy - (pp.y - o.y) * fx) / den, ss = ((pp.x - o.x) * way.y - (pp.y - o.y) * way.x) / den;
    if (tt > 0.05 && ss >= -1e-6 && ss <= 1 + 1e-6) best = Math.min(best, tt);
  });
  return Number.isFinite(best) ? best : null;
}
/** A ring's corners: its points without those it repeats and those that lie along a straight side. */
const cornersOf = (ring: XY[]): XY[] => {
  const pts = ring.filter((q, i) => { const o = ring[(i + ring.length - 1) % ring.length]; return Math.hypot(q.x - o.x, q.y - o.y) > 1e-6; }), n = pts.length;
  if (n < 4) return pts;
  return pts.filter((q, i) => {
    const o = pts[(i + n - 1) % n], w = pts[(i + 1) % n], ax = q.x - o.x, ay = q.y - o.y, bx = w.x - q.x, by = w.y - q.y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    return Math.abs(ax * by - ay * bx) > 0.01 * la * lb || ax * bx + ay * by < 0;
  });
};
/** A ring drawn in by so much, edge by edge: each corner where its two edges, moved in, meet (a corner for a corner). */
function insetRing(rg: XY[], by: number): XY[] {
  const n = rg.length;
  let signed = 0;
  for (let i = 0; i < n; i++) { const u = rg[i], v = rg[(i + 1) % n]; signed += u.x * v.y - v.x * u.y; }
  const edges = rg.map((u, i) => {
    const v = rg[(i + 1) % n], ex = v.x - u.x, ey = v.y - u.y, l = Math.hypot(ex, ey) || 1;
    // (the edge's inward normal, by the way the ring runs)
    const nx = (signed > 0 ? -ey : ey) / l, ny = (signed > 0 ? ex : -ex) / l;
    return { px: u.x + nx * by, py: u.y + ny * by, dx: ex / l, dy: ey / l };
  });
  return rg.map((_, i) => {
    const e0 = edges[(i + n - 1) % n], e1 = edges[i], den = e0.dx * e1.dy - e0.dy * e1.dx;
    if (Math.abs(den) < 1e-6) return { x: e1.px, y: e1.py };
    const s2 = ((e1.px - e0.px) * e1.dy - (e1.py - e0.py) * e1.dx) / den;
    return { x: e0.px + e0.dx * s2, y: e0.py + e0.dy * s2 };
  });
}
/** Rings (the first the outer, in a unit's own metres) within a box [x0, y0, x1, y1]: polygons, each its outer ring and its holes. The box where they do not meet. */
function keptIn(rings: [number, number][][], box: [number, number, number, number]): [number, number][][][] {
  const [x0, y0, x1, y1] = box, whole: [number, number][][][] = [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]];
  const ok = rings.filter((rg) => rg.length >= 3);
  if (!ok.length) return whole;
  try {
    const got = polyclip.intersection([ok.map((rg) => [...rg, rg[0]])] as never, [[[...whole[0][0], whole[0][0][0]]]] as never) as unknown as [number, number][][][];
    const out = got.map((pg) => pg.map((rg) => rg.slice(0, -1)).filter((rg) => rg.length >= 3)).filter((pg) => pg.length);
    return out.length ? out : whole;
  } catch { return whole; }
}
/** The part of a plate a floor is built on: the plate within the ring the floor as planned takes (the plate where the two do not meet). */
function builtPart(plate: XY[][], ring: XY[]): XY[][] {
  const close = (rg: XY[]) => [...rg.map((q) => [q.x, q.y]), [rg[0].x, rg[0].y]];
  const rings = plate.filter((rg) => rg.length >= 3).sort((p0, p1) => ringArea(p1) - ringArea(p0));
  if (!rings.length || ring.length < 3) return plate;
  try {
    const got = polyclip.intersection([rings.map(close)] as never, [[close(ring)]] as never) as unknown as number[][][][];
    const out = got.flatMap((pg) => pg.map((rg) => cornersOf(rg.slice(0, -1).map(([x, yy]) => ({ x, y: yy }))))).filter((rg) => rg.length >= 3);
    return out.length ? out : plate;
  } catch { return plate; }
}
/**
 * A town's lines stopped short of the figures written over it: each line of `svg`, a drawing of the town that
 * drawAxonometric made (its own units, in a `translate(…) scale(…)` group), that runs through one of `over` (a figure's
 * box, its four corners on the page, mm) is broken there and runs on past it, its fill kept whole. A figure is its
 * letters alone, with no white halo or plate behind it, so the line gives way to it as a storey's rule and the bar
 * charts' gridlines do. A run of a line goes on round its corners as one, so a dashed edge keeps its dashes. What the
 * drawing sets in the page's millimetres within the town (`data-axo-paper`: the scheme's own tiers, the street
 * names) and what it defines to use elsewhere are left as they are.
 */
export function linesClearOf(svg: string, over: [number, number][][]): string {
  const fit = /<g transform="translate\((-?[\d.]+),(-?[\d.]+)\) scale\(([\d.]+)\)">/.exec(svg);
  if (!fit || !over.length) return svg;
  const tx = Number(fit[1]), ty = Number(fit[2]), k = Number(fit[3]);
  // (each box in the town's own units, wound one way, and its extent, to pass by the lines nowhere near it)
  const quads = over.map((q) => {
    const pts = q.map(([x, y]) => [(x - tx) / k, (y - ty) / k] as [number, number]);
    const area = pts.reduce((t, p, i) => { const n = pts[(i + 1) % pts.length]; return t + p[0] * n[1] - n[0] * p[1]; }, 0);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { pts: area < 0 ? [...pts].reverse() : pts, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  // (the stretch of a line from a to b, as shares of it, that lies in a box: clipped to each of its sides in turn)
  const inside = (a: number[], b: number[], q: (typeof quads)[number]): [number, number] | null => {
    if (Math.max(a[0], b[0]) < q.x0 || Math.min(a[0], b[0]) > q.x1 || Math.max(a[1], b[1]) < q.y0 || Math.min(a[1], b[1]) > q.y1) return null;
    let t0 = 0, t1 = 1;
    for (let i = 0; i < q.pts.length; i++) {
      const p = q.pts[i], n = q.pts[(i + 1) % q.pts.length], nx = p[1] - n[1], ny = n[0] - p[0];
      const num = nx * (a[0] - p[0]) + ny * (a[1] - p[1]), den = nx * (b[0] - a[0]) + ny * (b[1] - a[1]);
      if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
      const t = -num / den;
      if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      if (t0 >= t1) return null;
    }
    return [t0, t1];
  };
  // (what of a line from a to b is clear of every box, as shares of it; a sliver under 0.05 mm on the page is let go)
  const clear = (a: number[], b: number[]): [number, number][] => {
    const cuts = quads.map((q) => inside(a, b, q)).filter((c): c is [number, number] => !!c).sort((p, q) => p[0] - q[0]);
    const runs: [number, number][] = [];
    let at = 0;
    for (const [c0, c1] of cuts) { if (c0 > at) runs.push([at, c0]); at = Math.max(at, c1); }
    if (at < 1) runs.push([at, 1]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
    return runs.filter(([r0, r1]) => (r1 - r0) * len >= 0.05 || (r0 === 0 && r1 === 1));
  };
  const f2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
  // (a path's outline, piece by piece: unbroken pieces as they were written, broken ones as the runs clear of the boxes)
  const cutPath = (d: string): string | null => {
    if (!/^[MLZ\d\s,.\-]+$/.test(d)) return null;
    let changed = false;
    const pieces = d.split(/(?=M)/).map((piece) => {
      const pts = [...piece.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]), closed = /Z\s*$/.test(piece);
      if (pts.length < 2) return piece;
      const segs = pts.slice(1).map((p, i) => [pts[i], p]);
      if (closed && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 1e-9) segs.push([pts[pts.length - 1], pts[0]]);
      const runsOf = segs.map(([a, b]) => clear(a, b));
      if (runsOf.every((rs) => rs.length === 1 && rs[0][0] === 0 && rs[0][1] === 1)) return piece;
      changed = true;
      // (the runs, each on round the corners it passes without a break, the last joined to the first round the start of a closed outline)
      const lines: number[][][] = [];
      let open: number[][] | null = null;
      segs.forEach(([a, b], i) => {
        const at = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        for (const [r0, r1] of runsOf[i]) {
          if (open && r0 === 0) open.push(at(r1));
          else { open = [at(r0), at(r1)]; lines.push(open); }
          if (r1 < 1) open = null;
        }
        if (!runsOf[i].length || runsOf[i][runsOf[i].length - 1][1] < 1) open = null;
      });
      if (closed && lines.length > 1 && runsOf[0][0]?.[0] === 0 && runsOf[segs.length - 1].at(-1)?.[1] === 1) lines[0] = [...lines.pop()!, ...lines[0].slice(1)];
      return lines.map((ln) => `M${ln.map((p) => `${f2(p[0])},${f2(p[1])}`).join('L')}`).join('');
    });
    return changed ? pieces.join('') : null;
  };
  // (the town's own elements: not inside what it defines, nor inside a group set otherwise, as the page's millimetres)
  let depth = 0, aside: number | null = null;
  return svg.replace(/<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>/g, (tag, close: string, name: string, attrs: string, self: string) => {
    if (close) { depth--; if (aside !== null && depth < aside) aside = null; return tag; }
    if (!self) {
      depth++;
      if (aside === null && (/^(defs|symbol|clipPath|mask|pattern|marker)$/.test(name) || (name === 'g' && / transform="/.test(attrs) && tag !== fit[0]))) aside = depth;
      return tag;
    }
    if (aside !== null || (name !== 'path' && name !== 'line')) return tag;
    const stroke = / stroke="([^"]+)"/.exec(attrs)?.[1];
    if (!stroke || stroke === 'none') return tag;
    if (name === 'line') {
      const c = ['x1', 'y1', 'x2', 'y2'].map((a) => Number(new RegExp(` ${a}="(-?[\\d.]+)"`).exec(attrs)?.[1]));
      if (c.some((v) => !Number.isFinite(v))) return tag;
      const runs = clear([c[0], c[1]], [c[2], c[3]]);
      if (runs.length === 1 && runs[0][0] === 0 && runs[0][1] === 1) return tag;
      const rest = attrs.replace(/ (?:x1|y1|x2|y2)="[^"]*"/g, '');
      return runs.map(([r0, r1]) => `<line x1="${f2(c[0] + (c[2] - c[0]) * r0)}" y1="${f2(c[1] + (c[3] - c[1]) * r0)}" x2="${f2(c[0] + (c[2] - c[0]) * r1)}" y2="${f2(c[1] + (c[3] - c[1]) * r1)}"${rest}/>`).join('');
    }
    const d = / d="([^"]*)"/.exec(attrs)?.[1];
    const cut = d === undefined ? null : cutPath(d);
    if (cut === null) return tag;
    // (its fill as it was, unstroked; then its line, broken, unfilled)
    const fill = / fill="([^"]+)"/.exec(attrs)?.[1];
    return (fill === 'none' ? '' : `<${name}${attrs.replace(/ stroke="[^"]*"/, ' stroke="none"')}/>`)
      + (cut ? `<${name}${attrs.replace(/ d="[^"]*"/, ` d="${cut}"`).replace(/ fill="[^"]*"/, ' fill="none"').replace(/ fill-rule="[^"]*"/, '')}${fill === undefined ? ' fill="none"' : ''}/>` : '');
  });
}
/**
 * Lettering that lies on the ground, in a view: a word's line and its uprights as the eye sees them (`lying`), and a
 * word so lying about a point of the page (`laid`). The floors' drawing writes its figures and its streets' names so;
 * a booklet's names, settled once for every 3D page of its town (bookLettering), are written the same.
 */
function groundWriting(view: { r: XY; d: XY; sinE: number }) {
  const { r, d, sinE } = view;
  const lin = (v: XY): [number, number] => [v.x * r.x + v.y * r.y, -(v.x * d.x + v.y * d.y) * sinE];
  const lying = (way: XY): { a: [number, number]; b: [number, number]; along: number } => {
    const L = Math.hypot(way.x, way.y) || 1, grow = 1 / Math.sqrt(sinE);
    let e = { x: way.x / L, y: way.y / L }, a = lin(e);
    // (… from the left; a line that stands nearly upright on the page is read from its right, foot to head, as a drawing's upright dimension is)
    const steep = Math.abs(a[0]) < 0.2 * Math.hypot(a[0], a[1]);
    if (steep ? a[1] > 0 : a[0] < 0) { e = { x: -e.x, y: -e.y }; a = [-a[0], -a[1]]; }
    let bb = lin({ x: -e.y, y: e.x });
    if (a[0] * bb[1] - a[1] * bb[0] < 0) bb = [-bb[0], -bb[1]];
    return { a: [a[0] * grow, a[1] * grow], b: [bb[0] * grow, bb[1] * grow], along: Math.hypot(a[0], a[1]) * grow };
  };
  // (a word so lying, about a point of the page: where it is written, and the box of the page it takes; x0..x1 along its line, y0..y1 down its uprights)
  const laid = (ly: { a: [number, number]; b: [number, number] }, c: number[], x0: number, x1: number, y0: number, y1: number): { matrix: string; box: [number, number, number, number]; quad: [number, number][] } => {
    const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, yy]): [number, number] => [c[0] + ly.a[0] * x + ly.b[0] * yy, c[1] + ly.a[1] * x + ly.b[1] * yy]);
    return { matrix: `matrix(${[...ly.a, ...ly.b].map((v) => v.toFixed(4)).join(' ')} ${c[0].toFixed(2)} ${c[1].toFixed(2)})`, box: [Math.min(...cs.map((q) => q[0])), Math.min(...cs.map((q) => q[1])), Math.max(...cs.map((q) => q[0])), Math.max(...cs.map((q) => q[1]))], quad: cs };
  };
  return { lin, lying, laid };
}
/** Which drawing a name or a north point is written on, as its markup says: a floors' drawing (`exploded`), or a massing's, in a booklet (`town`). */
type LetteredOn = 'exploded' | 'town';
/**
 * A 3D drawing's north point: north as its ground is turned, an arrow at the foot of the drawing on the right, on a
 * plate. `Q`, a point of the town on the drawing (massingView); `box`, the page; `EDGE` and `FOOT`, what the drawing
 * keeps of its sides and its foot, mm. The plate's box on the page with it: nothing else is written there.
 */
function northPoint(Q: (q: XY, z: number) => [number, number], box: { w: number; h: number }, EDGE: number, FOOT: number): { plate: (ink: string, fill: string, of?: LetteredOn) => string; arrow: (ink: string, of?: LetteredOn) => string; box: [number, number, number, number] } {
  const nv = Q({ x: 0, y: 1 }, 0), nl = Math.hypot(nv[0], nv[1]) || 1, nu = [nv[0] / nl, nv[1] / nl];
  // (kept within the drawing: where north points down the page, the arrow is raised by what it and its letter would run past the drawing's foot)
  const nb = [box.w - EDGE - 14, box.h - FOOT - 4 - Math.max(0, Math.max(nu[1] * 9, nu[1] * 11.6 + 1.5) + 1.2 - 3.4)], nt = [nb[0] + nu[0] * 9, nb[1] + nu[1] * 9];
  const wing = (turnBy: number) => { const c = Math.cos(turnBy), sn2 = Math.sin(turnBy); return [nt[0] - (nu[0] * c - nu[1] * sn2) * 2.6, nt[1] - (nu[0] * sn2 + nu[1] * c) * 2.6]; };
  const pts = [nb, nt, wing(0.5), wing(-0.5), [nt[0] + nu[0] * 2.6 - 1.5, nt[1] + nu[1] * 2.6 - 1.4], [nt[0] + nu[0] * 2.6 + 1.5, nt[1] + nu[1] * 2.6 + 1.5]], xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]);
  return {
    plate: (ink, fill, of = 'exploded') => `<rect data-${of}-north-plate="1" x="${(Math.min(...xs) - 1.2).toFixed(2)}" y="${(Math.min(...ys) - 1.2).toFixed(2)}" width="${(Math.max(...xs) - Math.min(...xs) + 2.4).toFixed(2)}" height="${(Math.max(...ys) - Math.min(...ys) + 2.4).toFixed(2)}" rx="1.2" stroke="${ink}" stroke-width="0.1" fill="${fill}"/>`,
    arrow: (ink, of = 'exploded') => `<path data-${of}-north="1" d="M${nb.map((v) => v.toFixed(2)).join(',')}L${nt.map((v) => v.toFixed(2)).join(',')}M${wing(0.5).map((v) => v.toFixed(2)).join(',')}L${nt.map((v) => v.toFixed(2)).join(',')}L${wing(-0.5).map((v) => v.toFixed(2)).join(',')}" fill="none" stroke="${ink}" stroke-width="0.25" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<text x="${(nt[0] + nu[0] * 2.6).toFixed(2)}" y="${(nt[1] + nu[1] * 2.6 + 0.8).toFixed(2)}" text-anchor="middle" font-size="2.3" font-weight="700" fill="${ink}">N</text>`,
    box: [Math.min(...xs) - 1.2, Math.min(...ys) - 1.2, Math.max(...xs) + 1.2, Math.max(...ys) + 1.2],
  };
}
/** A street's name lying on the ground, as a 3D page of the town writes it: `matrix`, where and how it lies (groundWriting). */
const STREET_NAME_FS = 2.1;
const streetNameSvg = (matrix: string, label: string, ink: string, of: LetteredOn = 'exploded'): string => `<text data-${of}-street="1" data-${of}-lying="1" transform="${matrix}" y="${(STREET_NAME_FS * 0.36).toFixed(2)}" text-anchor="middle" font-size="${STREET_NAME_FS}" font-weight="700" letter-spacing="0.4" fill="${ink}">${esc(label)}</text>`;
/** A tier of a floors' drawing taken apart: where it stands, lifted, and how high. */
type ExplodedLevel = { tr: Tier; /** Which tier of the study it is: its number is one more. */ ti: number; top: number; bar?: FloorBar; fp?: FloorPlan; z0: number; z1: number; zF: number; zTop: number; /** The tier it is lifted over, where it is lifted. */ under?: number };
/** The massing's own view of a site: its camera's directions, how deep a ground point lies from the eye, and a point of the town on the drawing, metres (x across, y down). */
function massingView(s: FeasibilityStudy): { cam: XY; d: XY; r: XY; sinE: number; cosE: number; depth: (q: XY) => number; Q: (q: XY, z: number) => [number, number] } {
  const nrm = frontNormalOf(s), turn = (TURN_DEG * Math.PI) / 180, elev = (ELEV_DEG * Math.PI) / 180, sinE = Math.sin(elev), cosE = Math.cos(elev);
  const cam = { x: nrm.x * Math.cos(turn) - nrm.y * Math.sin(turn), y: nrm.x * Math.sin(turn) + nrm.y * Math.cos(turn) };
  const d = { x: -cam.x, y: -cam.y }, r = { x: d.y, y: -d.x };
  const depth = (q: XY) => q.x * d.x + q.y * d.y;
  const Q = (q: XY, z: number): [number, number] => [q.x * r.x + q.y * r.y, -(depth(q) * sinE + z * cosE)];
  return { cam, d, r, sinE, cosE, depth, Q };
}
/**
 * A scheme's tiers taken apart, as its floors page draws them: each tier's height, and where it stands. Pure: the
 * booklet's camera measures a stack by it before any page is drawn (bookCamera). `uncut`, every tier at its full
 * height, whatever an office's unit library would cut it to: the camera's measure, the same with a library and
 * without. `lift`, the share of each lift kept (1, all of it): a stack too tall for its page at the booklet's
 * smallest scale has its lifts shortened evenly.
 */
function explodedLevels(y: FeasibilityResult, seps: (SeparationReading & { index: number })[], view: { depth: (q: XY) => number; sinE: number; cosE: number }, opt: { uncut?: boolean; lift?: number } = {}): ExplodedLevel[] {
  const { depth, sinE, cosE } = view, bars = floorBars(y), zs = storeyZ(y), LIFT = opt.lift ?? 1;
  const tiers = y.tiers.map((tr, ti) => ({ tr, ti, top: Math.min(tr.to, y.storeys), bar: bars.find((bb) => bb.tier === ti) })).filter((lv) => lv.top >= lv.tr.from && lv.tr.plate.some((rg) => rg.length >= 3));
  // each tier's height, and where it stands once taken apart: the lowest on the ground, each over it lifted so far
  // that the floor under it is clear of its foot on the page. Tiers of the same storeys are buildings side by side,
  // and stand side by side: Z. 2026-12, of two buildings of storeys 1–4 drawn one lifted over the other, "this is
  // wrong, the volumes should be merged". A tier is lifted over the tiers whose storeys end under its first.
  const span = (rings: XY[][]) => { const ds = rings.flat().map(depth); return { near: Math.min(...ds), far: Math.max(...ds) }; };
  // (a tier's floor planned from the office's library is not a plan laid on the tier's roof: the tier stands to the
  // floor of its top storey, and that storey is cut UNIT_CUT_M over its floor and looked into, its walls standing)
  const levels: ExplodedLevel[] = [];
  // (a separation that runs from a tier away from the eye is drawn level with the tier's cut, on the page over the
  // tier's far edge: the tier lifted over it is lifted clear of that too, so far as EXPLODE_DIM.liftMost allows)
  const edgeGap = (q: XY, rings: XY[][]): number => { let best = Infinity; for (const rg of rings) rg.forEach((u, i) => { const v = rg[(i + 1) % rg.length], ex = v.x - u.x, ey = v.y - u.y, l2 = ex * ex + ey * ey, t = l2 ? Math.max(0, Math.min(1, ((q.x - u.x) * ex + (q.y - u.y) * ey) / l2)) : 0; best = Math.min(best, Math.hypot(q.x - u.x - ex * t, q.y - u.y - ey * t)); }); return best; };
  const sepRoom = (u: { tr: Tier; top: number }): number => Math.min(EXPLODE_DIM.liftMost, Math.max(0, ...seps.filter((rd) => rd.distanceM >= 0.5 && u.tr.from <= rd.band.to && u.top >= rd.band.from && edgeGap(rd.a, u.tr.plate) < 0.3 && depth(rd.b) > depth(rd.a))
    .map((rd) => (depth(rd.b) - span(u.tr.plate).far) * sinE + EXPLODE_DIM.liftRoom)));
  const middleOf = (rg: XY[]): XY => rg.reduce((m, q) => ({ x: m.x + q.x / rg.length, y: m.y + q.y / rg.length }), { x: 0, y: 0 });
  tiers.forEach((lv) => {
    const tall = zs.top(lv.top) - zs.bottom(lv.tr.from);
    const fp = !opt.uncut && lv.bar ? floorParts(lv.bar) : undefined, cut = !!fp?.types;
    const below = levels.map((u, ui) => ({ u, ui })).filter(({ u }) => u.top < lv.tr.from);
    const z0 = below.length ? Math.max(...below.map(({ u }) => u.zTop + (LIFT * ((span(u.tr.plate).far - span(lv.tr.plate).near) * sinE + Math.max(EXPLODE_CLEAR_M, sepRoom(u)))) / cosE)) : 0;
    // (the one it stands on: of the highest storeys under it, the one its middle is over, or the nearest of them)
    const mid = middleOf(lv.tr.plate.flat()), topmost = below.filter(({ u }) => u.top === Math.max(...below.map((e) => e.u.top)));
    const under = topmost.find(({ u }) => u.tr.plate.some((rg) => inRing(mid, rg))) ?? topmost.slice().sort((p, q) => Math.hypot(middleOf(p.u.tr.plate.flat()).x - mid.x, middleOf(p.u.tr.plate.flat()).y - mid.y) - Math.hypot(middleOf(q.u.tr.plate.flat()).x - mid.x, middleOf(q.u.tr.plate.flat()).y - mid.y))[0];
    const zF = z0 + tall - (cut ? Math.min(zs.top(lv.top) - zs.bottom(lv.top), tall - EXPLODE_SLAB_M) : 0);
    levels.push({ ...lv, fp, z0, z1: z0 + tall, zF, zTop: cut ? zF + UNIT_CUT_M : z0 + tall, ...(under ? { under: under.ui } : {}) });
  });
  return levels;
}
/**
 * A scheme as an exploded isometric (Z. 2026-12, on the typical floors sketched beside a plan of the whole
 * neighbourhood: "thinking if plans should be visible in some exploded isometry"; and, of a first drawing of it,
 * floors alone lifted over a ground cut to a rectangle: "finish this"). The building stands on its site in the
 * massings' own projection, from the street corner, taken apart tier by tier: the lowest tier on the ground, each
 * tier over it lifted clear so the floor under it shows. A tier is a volume, its walls ruled storey by storey; on it
 * lies its typical floor (floorParts) where its plate is a bar or an L, an apartment in the colour of its bedrooms,
 * and its plate alone where it is neither. The ground is the site in its chain line among the town next to it (Z.
 * 2026-12, of the site on a bare ground: "add context"): the lots and the kerbs round it in fine grey lines, its
 * streets named, the buildings round it standing at their heights (the massings' town, since), and a north point;
 * and the scheme is dimensioned on it ("add DIMS"): each side's setback from the boundary, and its separation from
 * each building that faces it, on the ground where the eye sees it and higher where a building hides it. Each tier
 * carries its number in a ring, the plan's mark for it and the key to its row of the page's table. Drawn at a round scale;
 * the fine dashed lines are the corners a tier is lifted along.
 */
export function explodedFloors(b: FeasibilityBundle, s: FeasibilityStudy, y: FeasibilityResult, box: { w: number; h: number }, id: string, seps: (SeparationReading & { index: number })[] = [], camera?: BookCamera): { svg: string; scale: number; context: boolean; dims: { setback: number; separation: number; raised: number; lifted: number; /** Separations drawn that hold only with a face blank. */ blank: number; /** Separations drawn over the tier's cut, level with a higher roof or higher still. */ overCut: number; /** Separations drawn higher still, over both the roof they run to and the floor looked into, where a line of the drawing would run through the figure at either. */ higher: number; /** Separations hidden at every height, left to the plan page. */ unseen: number; enveloped: boolean }; openings: boolean; /** Whether a building round it is drawn dashed, its height not recorded. */ unrecorded: boolean; /** Whether a tier is lifted over another. */ apart: boolean } {
  const { cam, d, r, sinE, cosE, depth, Q } = massingView(s);
  // (the same, as occlusion.ts reads a view)
  const view = viewOfCamera(d, r, sinE, cosE);
  const bars = floorBars(y), zs = storeyZ(y);
  // (for a check's sink, where one is open (render/audit.ts): what is drawn over the town, as it is drawn)
  const sink = auditSink(), failed0 = clipFailures(), refused0 = refusedShapes(), FP: FloorsRecord | null = sink ? { id, d, r, sinE, cosE, k: 0, ox: 0, oy: 0, box: { x: 0, y: 0, w: box.w, h: box.h }, weight: 1, notes: [], badges: [] } : null;
  const levels = explodedLevels(y, seps, { depth, sinE, cosE }, { lift: camera?.lifts[id] ?? 1 });
  if (!levels.length) return { svg: '', scale: 0, context: false, dims: { setback: 0, separation: 0, raised: 0, lifted: 0, blank: 0, overCut: 0, higher: 0, unseen: 0, enveloped: false }, openings: false, unrecorded: false, apart: false };
  const span = (rings: XY[][]) => { const ds = rings.flat().map(depth); return { near: Math.min(...ds), far: Math.max(...ds) }; };
  const edgeGap = (q: XY, rings: XY[][]): number => { let best = Infinity; for (const rg of rings) rg.forEach((u, i) => { const v = rg[(i + 1) % rg.length], ex = v.x - u.x, ey = v.y - u.y, l2 = ex * ex + ey * ey, t = l2 ? Math.max(0, Math.min(1, ((q.x - u.x) * ex + (q.y - u.y) * ey) / l2)) : 0; best = Math.min(best, Math.hypot(q.x - u.x - ex * t, q.y - u.y - ey * t)); }); return best; };
  const middleOf = (rg: XY[]): XY => rg.reduce((m, q) => ({ x: m.x + q.x / rg.length, y: m.y + q.y / rg.length }), { x: 0, y: 0 });
  // the ground: the frame is fitted to the site and a little round it; the town runs on past it, to the edges of the page
  const xs = s.ring.map((q) => q.x), ys = s.ring.map((q) => q.y);
  const about = (m: number) => ({ x0: Math.min(...xs) - m, y0: Math.min(...ys) - m, x1: Math.max(...xs) + m, y1: Math.max(...ys) + m });
  const g = about(EXPLODE_GROUND_M);
  const local = (rg: number[][]): XY[] => rg.map(([lon, lat]) => s.toLocal(lon, lat));
  // the drawing's scale: the largest round one at which the ground fits across the page and the building fits down it
  const ground = [{ x: g.x0, y: g.y0 }, { x: g.x1, y: g.y0 }, { x: g.x1, y: g.y1 }, { x: g.x0, y: g.y1 }].map((q) => Q(q, 0));
  const lifted = levels.flatMap((lv) => lv.tr.plate.flat().flatMap((q) => [Q(q, lv.z0), Q(q, lv.zTop)]));
  const all = [...ground, ...lifted];
  const gx0 = Math.min(...ground.map((q) => q[0])), gx1 = Math.max(...ground.map((q) => q[0]));
  const minY = Math.min(...all.map((q) => q[1])), maxY = Math.max(...all.map((q) => q[1]));
  // (the page is the drawing's alone. Z. 2026-12, of each tier's name written beside it on a white plate, the scale
  // found so as to leave the plate its column: "these should sit probably somewhere else. look to the report -
  // transit for example to see how its solved. or it may be on the left side". The report numbers what its map shows
  // and keys the numbers in a table: so a tier carries its number in a ring, and the table beside the drawing says
  // what the plate said.)
  // (with the booklet's camera the town is drawn in the camera's box, to its foot: the foot follows it)
  const EDGE = 6, TOP = 20, FOOT = camera ? box.h + 1.5 - (camera.box.y + camera.box.h) : 16;
  // (the town's frame starts under the page's name, as the massing pages' drawings do: the name's white box stood in
  // the town, which ran on above it, and cut its crowns flat along the box's foot, drawn nowhere, leaving trunks with
  // no crown under the words; the frame cuts it there now, along its own edge)
  const HEAD = MASSING_BOX.y;
  const across = (kk: number) => (gx1 - gx0) * kk;
  // (the booklet's camera, where the page is one of a booklet's: its scale and where the site stands, the massings'
  // own; the stack was measured for it, bookCamera, and stands whole under the box's top. The page's own scale and
  // centring where it has none.)
  const scale = camera ? camera.scale : [200, 250, 300, 350, 400, 450, 500, 600, 750, 1000, 1250, 1500, 2000].find((sc) => { const kk = 1000 / sc; return across(kk) <= box.w - 2 * EDGE && (maxY - minY) * kk <= box.h - TOP - FOOT; }) ?? 2000;
  const k = camera ? camera.k : 1000 / scale;
  const ox = camera ? camera.tx : EDGE + (box.w - 2 * EDGE - across(k)) / 2 - gx0 * k, oy = camera ? camera.ty : TOP + (box.h - TOP - FOOT - (maxY - minY) * k) / 2 - minY * k;
  const S = (q: XY, z: number): [number, number] => { const v = Q(q, z); return [ox + v[0] * k, oy + v[1] * k]; };
  const pt = (q: XY, z: number) => S(q, z).map((v) => v.toFixed(2)).join(',');
  const poly = (rg: XY[], z: number) => `M${rg.map((q) => pt(q, z)).join('L')}Z`;
  // The town round the site, wherever on the drawing's half of the spread it falls: its lots and its kerbs as far as
  // the page reaches, and every building that comes onto it, whole (what the bundle holds of them: the town is read
  // for so far round the site, and the page may reach past that).
  const VIEW = { x0: (camera ? camera.box.x : 0) - EXPLODE_VIEW_PAST_MM, y0: -EXPLODE_VIEW_PAST_MM, x1: (camera ? camera.box.x + camera.box.w : box.w) + EXPLODE_VIEW_PAST_MM, y1: box.h - FOOT + 1.5 + EXPLODE_VIEW_PAST_MM };
  // (a point of the ground on the page, and a point of the page on the ground)
  const onto = (pts: XY[]): XY[] => pts.map((q) => { const v = S(q, 0); return { x: v[0], y: v[1] }; });
  const G = (v: XY): XY => { const a = (v.x - ox) / k, t = -(v.y - oy) / (k * sinE); return { x: r.x * a + d.x * t, y: r.y * a + d.y * t }; };
  const inView = (pts: XY[]): XY[][] => lineIn(onto(pts), VIEW.x0, VIEW.y0, VIEW.x1, VIEW.y1);
  // (the town stands: the massing's own model of it, render/axonometric.ts, at the heights it is drawn at there. Z.
  // 2026-12, of the buildings round the site drawn flat on the ground under the floors: "can you also show the
  // isometric plan views with 3d context? as we have in other layouts?". In greys, as the solar access views draw
  // it: on this page a colour is an apartment's kind, and a zone's colour on a neighbour's wall would be read as one.
  // Kingfisher's coloured town, KINGFISHER_TOWN line or tint, drawn in its own manner, is in its line model as its
  // massing draws it, each neighbour white in a line of its zone's colour, a strata scheme's line round it. For a
  // while it was one teal, a review reading a zone's pink or plum as a three- or four-bedroom flat's; Z. 2026-12,
  // shown the floors page in the zones' colours: "this is good. just do the enviroment little less busy".)
  const townScene = massingScene(b, s, { mono: true });
  const townBlocks = townScene.neighbours.map((nb) => ({ rings: nb.rings.filter((rg) => rg.length >= 3), z0: 0, z1: nb.heightM && nb.heightM > 0 ? nb.heightM : 6.2, unrecorded: !(nb.heightM && nb.heightM > 0) }))
    .filter((bk) => bk.rings.length && bk.rings.some((rg) => clipRect(onto(rg), VIEW.x0, VIEW.y0 - bk.z1 * cosE * k, VIEW.x1, VIEW.y1 + bk.z1 * cosE * k).length >= 3))
    .map((bk) => { const c = middleOf(bk.rings.flat()); return { ...bk, c, rad: Math.max(...bk.rings.flat().map((q) => Math.hypot(q.x - c.x, q.y - c.y))) }; });
  const context = townScene.lots.length + townScene.kerbs.length + townScene.roads.length > 0;
  // (lettering that lies on the ground: Z. 2026-12, of a dimension's figure turned along its line and no more, "the
  // dims number should be isometric too. not only rotated, by tilted". A word written along a way on the ground has
  // its line along that way as the eye sees it and its uprights along the ground square to it, the two foreshortened
  // as the ground is; it is set so large that a letter keeps its area, and turned the way that reads from the eye.)
  const { lying, laid } = groundWriting({ r, d, sinE });
  // (the drawing's inks: what is written and measured, and the outline of its faces; a manner may draw no outline at all)
  const fm = floorsManner(), INKK = fm.ink, PEN = fm.edge;
  // (a tier's wall lit or not, by its outward normal, and its colour: lit from the paper's left, in the one colour or the
  // other; drawn as the massings draw (a manner's `massings`: Flamingo's mix), lit as they light what is built, from the
  // viewer's right a little from behind (axonometric.ts DUO), from its colour to its second over their band of turn)
  const duoL = { x: cam.x * Math.cos((DUO.lightDeg * Math.PI) / 180) - cam.y * Math.sin((DUO.lightDeg * Math.PI) / 180), y: cam.x * Math.sin((DUO.lightDeg * Math.PI) / 180) + cam.y * Math.cos((DUO.lightDeg * Math.PI) / 180) };
  const turnOf = (nx: number, ny: number) => (nx * duoL.x + ny * duoL.y) / (Math.hypot(nx, ny) || 1);
  const litOf = (nx: number, ny: number): boolean => (fm.massings ? turnOf(nx, ny) >= (DUO.lit + DUO.dark) / 2 : nx * r.x + ny * r.y < 0);
  // (drawn as the massings draw what is built, a manner's `shaded` (Canary's): a wall in its use's massing colour by
  // the wall rule massingScene gives that use's prism, as far as it turns from the reader's light: massWalls,
  // axonometric.ts ruledWall and eyeLight)
  const eye = eyeLight(cam);
  const wallOf = (nx: number, ny: number, use: Use) => ruledWall(massWalls(use), massFill(use), (nx * eye.x + ny * eye.y) / (Math.hypot(nx, ny) || 1));
  // (drawn as the massings draw, a tier's wall in its use's colour as theirs is, as massingScene colours it)
  const outerOf = (nx: number, ny: number, lit: boolean, use: Use): string => {
    if (fm.shaded) return wallOf(nx, ny, use).fill;
    if (!fm.massings) return lit ? fm.outer.lit : fm.outer.shade;
    const w = massFill(use);
    return mix(w, duoOf(w), Math.min(1, Math.max(0, (DUO.lit - turnOf(nx, ny)) / (DUO.lit - DUO.dark))));
  };
  // (a storey's rule on a wall of that colour: the manner's; in two colours, a darker cut of the wall; drawn as the
  // massings draw it, the line that use's wall rule rules its storeys in, whichever way the wall is turned)
  const ruleOf = (ink: string, use: Use): string => (fm.shaded ? wallOf(0, 0, use).storey : fm.duo ? shade(ink, 0.72) : fm.rule);
  // (and, drawn as the massings draw it, the fine hatch the rule lays on a wall turned from the light, over a face of
  // that wall on the page: none on a wall it leaves plain, none in a manner that is not shaded)
  const hatchOf = (face: [number, number][], nx: number, ny: number, use: Use): string => {
    const h = fm.shaded ? wallOf(nx, ny, use).hatch : null, d = h ? faceHatch(face, h.pitch) : '';
    return h && d ? `<path data-exploded-hatch="1" d="${d}" fill="none" stroke="${h.ink}" stroke-width="${h.w}"/>` : '';
  };
  // (a tier's outline, its walls' and its top's, on paper; drawn as the massings draw, as wide as their outline of what is built, 0.2 m as drawn)
  const TIER_W = fm.massings ? Number((MIX_LINE.schemeM * k).toFixed(3)) : 0.2;
  const out: string[] = [], badges: string[] = [], badgeBoxes: [number, number, number, number][] = [];
  // (the part of each tier that is built, as it is drawn: what hides the ground behind it)
  const feet: XY[][][] = [];
  // (each wall of a tier as it is drawn, from its foot to the floor looked into, in its colour: what a figure may lie on)
  const wallFaces: { a: XY; b: XY; z0: number; z1: number; ink: string }[] = [];
  // (the runs of a tier's outer wall that are a loggia's, open over its balustrade: nothing of the wall reaches the cut there)
  const openRuns: { a: XY; b: XY }[][] = [];
  // (each tier's lift lines, upright from the floor it is lifted off to its foot; and where they run on the page: a
  // dimension's figure keeps off them where it can)
  const lifts: { li: number; q: XY; z0: number; z1: number }[] = [], liftRuns: [number[], number[]][] = [];
  // (a line broken where a dimension's figure lies on it, at the points of the page it stops short of: its runs, as shares of it, read every `step` mm)
  const clearRuns = (p0: number[], p1: number[], blocked: (v: number[]) => boolean, step = 0.3): [number, number][] => {
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, n = Math.max(1, Math.ceil(len / step)), at = (i: number) => [p0[0] + ((p1[0] - p0[0]) * i) / n, p0[1] + ((p1[1] - p0[1]) * i) / n];
    const runs: [number, number][] = [];
    let open: number | null = null;
    for (let i = 0; i <= n; i++) { const ok = !blocked(at(i)); if (ok && open === null) open = i; if ((!ok || i === n) && open !== null) { const end = ok ? i : i - 1; if (end > open) runs.push([open / n, end / n]); open = null; } }
    return runs;
  };
  // (… inside a quadrilateral of the page, either way round)
  const inQuad = (v: number[], q: [number, number][]): boolean => { let pos = 0, neg = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], c = (b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]); if (c > 0) pos++; else if (c < 0) neg++; } return !(pos && neg); };
  // The lines drawn over the drawing (a dimension's line and its ticks, a witness line, a lift line), each piece one
  // path, set in the order painted where a placeholder stands and drawn once the town is: broken short of the figures
  // (all but the one a dimension's own line runs along), then cut where something of the town or a tier stands nearer
  // the eye than they are. A figure is never cut: it is set where nothing hides it (dimAt), and the town keeps its
  // trees and its people off it (keepClear).
  type NotePiece = { pre: string; post: string; hw: number; group: number; own?: number; fig?: number; lines: { a: XY; za: number; b: XY; zb: number; of: FloorLine['of']; label?: string }[] };
  const pieces: NotePiece[] = [], figs: { label: string; z: number; fig: [number, number][]; quad: [number, number][]; svg: string }[] = [];
  let groupN = 0;
  const notePiece = (pc: NotePiece): string => { pieces.push(pc); return `<!--note:${pieces.length - 1}-->`; };
  // (the envelopes' lines, drawn first of what is drawn over the drawing)
  const envNotes: string[] = [];
  let openings = false;
  // (the library's units a floor is planned from: each drawn once, as a symbol in its own metres, and set where it stands)
  const libUnits = new Map((unitLibrary()?.units ?? []).map((u) => [u.id, u])), used = new Set<string>();
  // (what stands in an apartment, in Canary, drawn in no manner: Z. 2026-12, of its joinery and furniture drawn white
  // on the floor's tint, "for canary, I want the inside furniture to have colour too. the colour of the type of the
  // flat ... colourfull inside as we had it everywhere else", with flat-coloured isometrics beside it. So they are in
  // the colour of the apartment's kind, whole, a side turned from the light a shade deeper, their marks in ink; the
  // walls stay white under their black cut tops, for the plan to be read between them. The other styles keep theirs
  // white. Canary's own manner, which its decks draw, has them white again and the seats red, since "ok, last time.
  // the original furniture colours": floorManner.ts.)
  const standInks = (bed: UnitKind): UnitInks | undefined => fm.stand(bed);
  // (a type is known in the page's markup by its place in the set, not by the number its sheet gives it: the page does not carry those)
  const typeKey = new Map([...libUnits.keys()].map((uid, i) => [uid, `t${i + 1}`])), tk = (uid: string) => typeKey.get(uid) ?? 't0';
  const sym = (uid: string) => `unit-${id}-${tk(uid)}`;
  // (and what stands in a unit, drawn once for each way the unit is turned to the eye)
  const stood = new Map<string, { ref: string; uid: string; svg: string }>();
  // (a tier's number in its ring, as the plan's page marks it and the schedule keys it: on a wall of the tier, where
  // the eye sees the wall whole. It is asked for where its tier is drawn, and set once the dimensions have their
  // places: a dimension is where its two ends are, a number may stand anywhere along a wall and gives way to it)
  const badgeAsks: { n: number; walls: { a: XY; b: XY }[]; z0: number; z1: number; corner: [number, number] }[] = [];
  const setBadge = (ask: (typeof badgeAsks)[number], inWay: [number, number, number, number][]) => {
    const upMm = cosE * k, tallMm = (ask.z1 - ask.z0) * upMm, zMid = (ask.z0 + ask.z1) / 2;
    const clear = (c: number[], rr: number) => onPage([c[0] - rr, c[1] - rr]) && onPage([c[0] + rr, c[1] + rr])
      && ![...inWay, ...badgeBoxes].some((bx) => bx[0] < c[0] + rr + 0.4 && bx[2] > c[0] - rr - 0.4 && bx[1] < c[1] + rr + 0.4 && bx[3] > c[1] - rr - 0.4);
    // (the walls that show most of themselves first; along each, its middle and then toward its ends; the ring as
    // large as the plan's where the wall is so tall, smaller on a lower one)
    const onWalls = ask.walls.map((w) => { const pa = S(w.a, ask.z0), pb = S(w.b, ask.z0); return { w, pa, pb, len: Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) }; }).sort((p, q) => q.len - p.len);
    let spot: { c: [number, number]; r: number; on: 'wall' | 'corner' } | null = null;
    find: for (const rr of [EXPLODE_BADGE.r, EXPLODE_BADGE.small]) for (const { w, pa, pb, len } of onWalls) {
      const run = Math.abs(pb[0] - pa[0]);
      // (a wall on the page is a parallelogram, its ends upright: the ring fits where its head and its foot are so far inside the wall, and its ends are)
      if (len < 1e-6 || (tallMm / 2) * (run / len) < rr + EXPLODE_BADGE.inMm || run < 2 * (rr + EXPLODE_BADGE.inMm) + 0.5) continue;
      // (the wall's outward side, toward the eye: a point of the wall is read a little off it, not on its own foot's edge)
      const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, el = Math.hypot(ex, ey) || 1, way = -ey * cam.x + ex * cam.y > 0 ? 1 : -1, off = { x: (-ey / el) * way * 0.15, y: (ex / el) * way * 0.15 };
      for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]) {
        const c = S({ x: w.a.x + ex * f, y: w.a.y + ey * f }, zMid);
        if (Math.min(Math.abs(c[0] - pa[0]), Math.abs(c[0] - pb[0])) < rr + EXPLODE_BADGE.inMm || !clear(c, rr)) continue;
        // (and nothing nearer the eye stands before it, a building of the town or a wing of its own: its middle and its rim)
        const seen = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * rr, Math.sin((i * Math.PI) / 4) * rr])].every(([dx, dy]) => {
          const g = (c[0] + dx - pa[0]) / (pb[0] - pa[0]), q = { x: w.a.x + ex * g + off.x, y: w.a.y + ey * g + off.y };
          return !hiddenAt(q, ask.z0 + (S({ x: w.a.x + ex * g, y: w.a.y + ey * g }, ask.z0)[1] - (c[1] + dy)) / upMm);
        });
        if (seen) {
          const g0 = (c[0] - pa[0]) / (pb[0] - pa[0]), q0 = { x: w.a.x + ex * g0, y: w.a.y + ey * g0 };
          FP?.badges.push({ n: ask.n, c, r: rr, on: 'wall', q: q0, z: ask.z0 + (S(q0, ask.z0)[1] - c[1]) / upMm });
          spot = { c, r: rr, on: 'wall' };
          break find;
        }
      }
    }
    // (a tier with no wall that takes it, a floor looked into from its foot or a wall the town hides: beside its
    // right-hand corner, a short line to the corner)
    if (!spot) {
      const rr = EXPLODE_BADGE.small, tries = [0, -1, 1, -2, 2, -3, 3, -4, 4, -6, 6].map((i): [number, number] => [ask.corner[0] + rr + 1.6, ask.corner[1] + tallMm / 2 + i * 1.6]);
      spot = { c: tries.find((c) => clear(c, rr)) ?? tries[0], r: rr, on: 'corner' };
      FP?.badges.push({ n: ask.n, c: spot.c, r: rr, on: 'corner' });
    }
    const { c, r: rr } = spot;
    badgeBoxes.push([c[0] - rr - 0.3, c[1] - rr - 0.3, c[0] + rr + 0.3, c[1] + rr + 0.3]);
    // (no tree, vehicle or person of the town before it)
    for (const h of [0, 3, 6]) keepClear.push({ c: Gz(c, h), r: (rr + 1) / k });
    badges.push(`<g data-exploded-badge="${ask.n}" data-badge-on="${spot.on}">${spot.on === 'corner' ? `<path d="M${ask.corner[0].toFixed(2)},${ask.corner[1].toFixed(2)}L${c[0].toFixed(2)},${c[1].toFixed(2)}" fill="none" stroke="${fm.faint}" stroke-width="0.12"/>` : ''}${tierBadge(c[0], c[1], ask.n, rr, fm.badge)}</g>`);
  };
  const rightmost = (rings: XY[][], z: number) => rings.flat().map((q) => S(q, z)).reduce((best, v) => (v[0] > best[0] ? v : best));
  // the ground
  // (north, as the ground is turned: an arrow at the foot of the drawing)
  const north = northPoint(Q, box, EDGE, FOOT);
  // (the ground is drawn where it stands, under the scheme; its street names are written once the tiers and their names have their places)
  const groundAt = out.length;
  out.push('');
  // (the ground and the town on it: the massing's renderer draws them, to this drawing's scale and about its origin;
  // the streets' names lie on its ground, and each tier that stands on the ground stands among its buildings)
  const groundSvg = (streets: string, stand: NonNullable<AxoScene['inserts']>, ord: Ordered[]) => `<g data-exploded-ground="1" data-exploded-town="${townBlocks.length}">` + drawAxonometric({
    ...townScene,
    // (the site one piece of ground in its boundary: the lots it is made of are the plan's to show)
    lots: townScene.lots.filter((lt) => !lt.rings.some((rg) => rg.length >= 3 && inRing(middleOf(rg), s.ring))),
    // (every building round it in the one grey, or in Kingfisher's coloured town, in the manner that draws the town
    // as its massing does (`town.own`), each white in a line of its zone's colour, its zone written on it for the key,
    // a strata scheme's line round it as fine on paper as there, under the manner's heavier lines; none of the
    // neighbours' futures, no plane over the site. A manner that draws the town in its own inks is given no line: its
    // white model would outline each building in it, heavy, against what that manner's key says of its town)
    // (a manner drawn as the massings draw, `massings`, Flamingo's mix: each in the mix's grey, outlined in its gold, in
    // the massings' two-colour model, under their light and on their ground, the style's trees, people and traffic
    // in its line)
    neighbours: townScene.neighbours.map((nb) => ({ rings: nb.rings, ...(nb.heightM !== undefined ? { heightM: nb.heightM } : {}), fill: nb.fill,
      ...(fm.massings ? mixNeighbour(nb.heightM !== undefined && nb.heightM > 0) : {}),
      ...(kfColourTown() && fm.town.own && nb.edge ? { edge: nb.edge, ...(nb.zone ? { zone: nb.zone } : {}), ...(nb.ring ? { ring: nb.ring, ringMm: KF_TOWN.ringMm / (fm.weight ?? 1) } : {}) } : {}) })),
    built: [], futures: [], envelopes: [], hob: undefined, entourage: undefined, silhouette: false, focusM: undefined, treesOnSite: false,
    ...(fm.massings ? { mono: false, townEdgeW: MIX_LINE.goldM } : { ...(fm.town.fill ? { townFill: fm.town.fill } : {}), ...(fm.town.tone ? { tone: fm.town.tone } : {}), ...(fm.town.entourage ? { entourage: fm.town.entourage } : {}), ...(fm.town.busy ? { busy: true } : {}) }),
    ...(fm.site && townScene.inks.siteLine ? { inks: { ...townScene.inks, siteLine: { ...townScene.inks.siteLine, ink: fm.site } } } : {}),
    // (its lines drawn the manner's weight wider with the rest of the drawing, weighed: each cut grown for them)
    // (laid out for the whole page, the frame only cutting it: what stands below the page's name stands where it would with no name over it)
    // (in a booklet, the camera's box and nothing kept clear while it is laid out: the town the massing pages draw,
    // tree for tree and car for car; what this page's figures, badges and names lie on is left off once it is, and
    // nothing else moves for them)
    fit: { k, tx: ox, ty: oy }, ...(camera ? { keepClear: [], leaveOff: [...keepClear, ...leaveOff] } : { laidOutIn: { x: 0, y: 0, w: box.w, h: box.h - FOOT + 1.5 }, keepClear, leaveOff }), onGround: streets, inserts: stand, occlusionOut: ord, weight: fm.weight ?? 1,
  }, camera ? camera.box : { x: 0, y: HEAD, w: box.w, h: box.h - FOOT + 1.5 - HEAD }, `${id}-town`) + '</g>';
  // (on a plate of the town's ground, white where it has none: the town runs under it, and a building's outline through its head or its letter is read as part of it.
  // Its edge drawn, a hairline in the north point's own ink: with none, the plate cut the crowns, trunks and lines
  // that ran under it flat along an edge drawn nowhere)
  out.push(north.plate(INKK, fm.massings ? massingInks().ground : fm.town.tone?.ground ?? '#ffffff'));
  out.push(north.arrow(INKK));
  const drawLevel = (lv: (typeof levels)[number], li: number): void => {
    const under = lv.under !== undefined ? levels[lv.under] : undefined;
    // (a floor that is looked into sits in its tier — Z. 2026-12, of apartments standing on a tier's roof as on a
    // table: "this should sit in volume". The tier's own walls stand on round the floor to where it is cut, the
    // building's skin, and are cut with it: on the floor's near sides the tier's wall runs up past the floor and
    // hides the foot of what stands behind it; on its far sides the skin's inner face is seen behind what stands on
    // the floor; its cut top is black, as every wall's.)
    const cut = !!lv.fp?.types, zW = cut ? lv.zTop : lv.zF;
    // (and the tier is as much of its plate as the floor as planned is built on: where the study builds less than
    // the plate, an envelope whose floor space is spread over every storey, the plate itself is its envelope, dashed)
    const bar0 = lv.bar, built = bar0 && lv.fp?.built ? (() => { const c0 = Math.cos(bar0.ang), s0 = Math.sin(bar0.ang); return builtPart(lv.tr.plate, lv.fp!.built!.map(([x, yy]) => ({ x: bar0.o.x + x * c0 - yy * s0, y: bar0.o.y + x * s0 + yy * c0 }))); })() : lv.tr.plate;
    const solid = built.map(cornersOf).filter((rg) => rg.length >= 3), ghost = built !== lv.tr.plate;
    feet[li] = solid;
    // (the envelope a tier is built within, where it is built on part of its plate: its outline at its foot and at the
    // cut, and down its corners, drawn over the drawing with its other lines and cut where anything stands nearer the
    // eye, the tier among them. Drawn with the tier, it was ordered and cut as the tier's solid is, which is less than
    // the plate: what stands nearer the plate's edge than the tier's walls, it was drawn over, or cut by what does not)
    if (ghost) {
      const scr = lv.tr.plate.flat().map((q) => ({ q, v: Q(q, 0) }));
      const picks = new Set([scr.reduce((m, e) => (e.v[0] < m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[0] > m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[1] > m.v[1] ? e : m))]);
      const rim = (z: number) => lv.tr.plate.filter((rg) => rg.length >= 2).flatMap((rg) => rg.map((a, i) => ({ a, za: z, b: rg[(i + 1) % rg.length], zb: z, of: 'envelope' as const })));
      envNotes.push(notePiece({ pre: ` data-exploded-envelope="${lv.tr.from}"`, post: ` fill="none" stroke="${fm.faint}" stroke-width="0.16" stroke-dasharray="1.2,0.9" stroke-linecap="round"`, hw: (0.16 * (fm.weight ?? 1)) / 2, group: groupN++,
        lines: [...rim(lv.z0), ...rim(lv.zTop), ...[...picks].map((e) => ({ a: e.q, za: lv.z0, b: e.q, zb: lv.zTop, of: 'envelope' as const }))] }));
    }
    const plateD = solid.map((rg) => poly(rg, lv.zF)).join('');
    // (the corners a tier is lifted along: its leftmost, its rightmost and its nearest, from the floor under it to its foot)
    if (under) {
      const scr = lv.tr.plate.flat().map((q) => ({ q, v: Q(q, 0) }));
      const picks = [scr.reduce((m, e) => (e.v[0] < m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[0] > m.v[0] ? e : m)), scr.reduce((m, e) => (e.v[1] > m.v[1] ? e : m))];
      for (const e of new Set(picks)) { lifts.push({ li, q: e.q, z0: under.zTop, z1: lv.z0 }); liftRuns.push([S(e.q, under.zTop), S(e.q, lv.z0)]); }
    }
    // its walls: the faces turned to the eye, the further drawn first, each ruled at its storeys
    const walls: { a: XY; b: XY; far: number; lit: boolean; ink: string; hatch: string }[] = [], inside: { far: number; p: XY; q: XY; svg: string }[] = [], inners: XY[][] = [];
    // (of a floor that is looked into: its skin's cut top, and what of its near sides is drawn over what stands on the floor)
    const tops: string[] = [], bands: { far: number; p: XY; q: XY; svg: string }[] = [], fronts: string[] = [];
    // (the library's units on such a floor, each with the way from the site to its own metres: the skin is open where
    // the unit against it is — Z. 2026-12, of a floor in a blank wall: "add windows to the top visible floor or
    // openings if there is and lodgia". A type's own facade says where: its wall, its glazing, its balcony's
    // balustrade; where no unit of the library stands against the skin, it is wall.)
    const placed: { lu: LibraryUnit; own: (q: XY) => [number, number] }[] = [];
    if (cut && lv.bar && lv.fp) {
      const b0 = lv.bar, c0 = Math.cos(b0.ang), s0 = Math.sin(b0.ang);
      for (const f of lv.fp.parts) {
        const lu = f.kind === 'unit' && f.lib ? libUnits.get(f.lib.id) : undefined, pl = f.lib;
        if (!lu || !pl) continue;
        const uu = pl.u[0] * pl.u[0] + pl.u[1] * pl.u[1], vv = pl.v[0] * pl.v[0] + pl.v[1] * pl.v[1];
        placed.push({ lu, own: (q) => { const dx = q.x - b0.o.x, dy = q.y - b0.o.y, bx = dx * c0 + dy * s0 - pl.o[0], by = -dx * s0 + dy * c0 - pl.o[1]; return [(bx * pl.u[0] + by * pl.u[1]) / uu, (bx * pl.v[0] + by * pl.v[1]) / vv]; } });
      }
    }
    /**
     * What the skin is along a side (u to v, the floor to `inw` of it), read every 5 cm: wall, window or loggia. Where
     * a type's facade stands back from the building's line the side is open, and an open side is a loggia's: it has a
     * balustrade as any other of its edges has (Z. 2026-12, of such a side drawn bare: "lodgias have balustrades all
     * around").
     */
    type SkinSide = { codes: number[]; step: number; L: number; backs: number[]; /** How deep the balcony behind a loggia's edge is, metres; 0 where it is not known. */ deeps: number[] };
    const skinCodes = (u: XY, v: XY, inw: XY): SkinSide => {
      const L = Math.hypot(v.x - u.x, v.y - u.y), n = Math.max(1, Math.ceil(L / 0.05)), step = L / n, codes = new Array<number>(n).fill(SKIN.none), backs = new Array<number>(n).fill(0), deeps = new Array<number>(n).fill(0);
      for (const pc of placed) {
        const a = pc.own(u), b2 = pc.own(v), o = pc.own({ x: u.x + inw.x, y: u.y + inw.y }), ix = o[0] - a[0], iy = o[1] - a[1], il = Math.hypot(ix, iy) || 1;
        if (Math.max(a[0], b2[0]) < -1.5 || Math.min(a[0], b2[0]) > pc.lu.w + 1.5 || Math.max(a[1], b2[1]) < -1.5 || Math.min(a[1], b2[1]) > unitReach(pc.lu) + 1.5) continue;
        const bk = new Array<number>(n).fill(0), dp = new Array<number>(n).fill(0);
        unitSkin(pc.lu, a, b2, [ix / il, iy / il], n, SKIN_M * il, SKIN_SNAP_M * il, bk, dp).forEach((c, i) => { if (c !== SKIN.none && (codes[i] === SKIN.none || c < codes[i])) { codes[i] = c; backs[i] = bk[i] / il; deeps[i] = dp[i] / il; } });
      }
      for (let i = 0; i < n; i++) { if (codes[i] !== SKIN.open) backs[i] = 0; codes[i] = codes[i] === SKIN.none ? SKIN.wall : codes[i] === SKIN.open ? SKIN.loggia : codes[i]; if (codes[i] !== SKIN.loggia) deeps[i] = 0; }
      return { codes, step, L, backs, deeps };
    };
    /** Whether a side is a loggia's just past a corner of it (its first, or its last): a loggia that turns a corner takes its balustrade round it. */
    const loggiaBy = (sd: SkinSide, first: boolean): boolean => { const n = sd.codes.length, k = Math.min(n - 1, Math.ceil(SKIN_CORNER_M / sd.step)); return sd.codes[first ? k : n - 1 - k] === SKIN.loggia; };
    /**
     * A side's runs of wall and of opening, metres along it. A corner is wall, unless a loggia turns it (`turn0` at the
     * side's start, `turn1` at its end). A pier too narrow to read between two openings of a kind (a frame's post, a
     * party wall's end behind the glass) is the openings'; an opening narrower than a door is wall.
     */
    const skinRuns = (sd: SkinSide, turn0: boolean, turn1: boolean): { from: number; to: number; kind: number }[] => {
      const { step, L } = sd, codes = sd.codes.slice(), n = codes.length;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) * step; if (t < SKIN_CORNER_M) codes[i] = turn0 ? SKIN.loggia : SKIN.wall; else if (t > L - SKIN_CORNER_M) codes[i] = turn1 ? SKIN.loggia : SKIN.wall; }
      const runs: { from: number; to: number; kind: number }[] = [];
      for (let i = 0; i < n; i++) { const last = runs[runs.length - 1]; if (last && last.kind === codes[i]) last.to = (i + 1) * step; else runs.push({ from: i * step, to: (i + 1) * step, kind: codes[i] }); }
      for (let i = 1; i + 1 < runs.length; i++) if (runs[i].kind === SKIN.wall && runs[i].to - runs[i].from < SKIN_PIER_M && runs[i - 1].kind === runs[i + 1].kind) runs[i].kind = runs[i - 1].kind;
      for (let i = 0; i < runs.length; i++) if (runs[i].kind !== SKIN.wall && runs[i].to - runs[i].from < SKIN_OPENING_M && !((i === 0 && turn0) || (i === runs.length - 1 && turn1))) runs[i].kind = SKIN.wall;
      const joined: { from: number; to: number; kind: number }[] = [];
      for (const rn of runs) { const last = joined[joined.length - 1]; if (last && last.kind === rn.kind) last.to = rn.to; else joined.push({ ...rn }); }
      return joined;
    };
    for (const rg of solid) {
      let signed = 0;
      for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; signed += u.x * v.y - v.x * u.y; }
      const inner = cut ? insetRing(rg, SKIN_M) : [], railIn = cut ? insetRing(rg, BALUSTRADE_THICK_M) : [];
      if (cut) inners.push(inner);
      const sides = cut ? rg.map((u, i) => { const v = rg[(i + 1) % rg.length], ex = v.x - u.x, ey = v.y - u.y, L = Math.hypot(ex, ey) || 1, way = signed > 0 ? 1 : -1; return skinCodes(u, v, { x: (-way * ey) / L, y: (way * ex) / L }); }) : [];
      // A balcony at a corner of the building turns it (Z. 2026-12, of a balcony at a tier's corner shut along its end
      // by the wall its type draws toward a neighbour: "can you draw the lodgia all around?"). Where a loggia runs to a
      // corner on one side and the other side is wall there, that wall is the balcony's end: it is open over the
      // balustrade for as deep as the balcony is (to the wall or the glass of the room behind it, as its type draws
      // it), and no further than the wall runs.
      sides.forEach((sd, i) => {
        const prev = sides[(i + sides.length - 1) % sides.length], here = loggiaBy(sd, true), there = loggiaBy(prev, false);
        if (here === there) return;
        // (the side the loggia is on, read from the corner; and the side to open, from the corner too)
        const from = here ? sd : prev, to = here ? prev : sd, nf = from.codes.length, nt = to.codes.length;
        const at = (side: SkinSide, k: number, first: boolean) => (first ? k : side.codes.length - 1 - k);
        const k0 = Math.min(nf - 1, Math.ceil(SKIN_CORNER_M / from.step)), seen: number[] = [];
        for (let k = k0; k < nf && from.codes[at(from, k, here)] === SKIN.loggia && (k - k0) * from.step < SKIN_TURN.read; k++) { const dd = from.deeps[at(from, k, here)]; if (dd > 0) seen.push(dd); }
        if (!seen.length) return;
        const depth = Math.min(seen.sort((p, q) => p - q)[Math.floor(seen.length / 2)], SKIN_TURN.most);
        if (depth < SKIN_TURN.least) return;
        for (let k = 0; k < nt && (k + 0.5) * to.step <= depth; k++) { const j = at(to, k, !here); if (to.codes[j] !== SKIN.wall) break; to.codes[j] = SKIN.loggia; }
      });
      const turns = sides.map((sd, i) => loggiaBy(sides[(i + sides.length - 1) % sides.length], false) && loggiaBy(sd, true));
      rg.forEach((u, i) => {
        const v = rg[(i + 1) % rg.length], ex = v.x - u.x, ey = v.y - u.y, L = Math.hypot(ex, ey) || 1;
        // (the edge's outward normal, by the way the ring runs)
        const nx = signed > 0 ? ey : -ey, ny = signed > 0 ? -ex : ex, to = nx * cam.x + ny * cam.y, lit = litOf(nx, ny), wallInk = outerOf(nx, ny, lit, lv.tr.use);
        // (the hatch of a face of this side, between two of its points and two heights)
        const wallHatch = (p0: XY, p1: XY, z0: number, z1: number) => hatchOf([S(p0, z0), S(p1, z0), S(p1, z1), S(p0, z1)], nx, ny, lv.tr.use);
        const nearSide = to > 1e-9, farSide = to < -1e-9;
        if (nearSide) { walls.push({ a: u, b: v, far: (depth(u) + depth(v)) / 2, lit, ink: wallInk, hatch: wallHatch(u, v, lv.z0, lv.zF) }); wallFaces.push({ a: u, b: v, z0: lv.z0, z1: lv.zF, ink: wallInk }); }
        if (!cut) return;
        // a side of a floor that is looked into: its skin, wall and opening. On a far side the skin's inner face is
        // seen, behind what stands on the floor; on a near side its outer face, before it. An opening shows the end of
        // the wall beside it that is turned to the eye, its glass (a window) or its balustrade (a loggia).
        const e = { x: ex / L, y: ey / L }, inw = { x: -nx / L, y: -ny / L };
        const o = (tt: number, sIn = 0): XY => ({ x: u.x + e.x * tt + inw.x * sIn, y: u.y + e.y * tt + inw.y * sIn });
        const inn = (tt: number): XY => (tt < 0.02 ? inner[i] : tt > L - 0.02 ? inner[(i + 1) % rg.length] : o(tt, SKIN_M));
        const rin = (tt: number): XY => (tt < 0.02 ? railIn[i] : tt > L - 0.02 ? railIn[(i + 1) % rg.length] : o(tt, BALUSTRADE_THICK_M));
        const face = (p0: XY, p1: XY, z0: number, z1: number) => `M${pt(p0, z0)}L${pt(p1, z0)}L${pt(p1, z1)}L${pt(p0, z1)}Z`;
        const zS = lv.zF + Math.min(UNIT_SILL_M, UNIT_CUT_M - 0.2), zR = lv.zF + BALUSTRADE_M;
        const rns = skinRuns(sides[i], turns[i], turns[(i + 1) % rg.length]);
        rns.forEach((rn, ri) => {
          const mid = depth(o((rn.from + rn.to) / 2, SKIN_M / 2)), before = rns[ri - 1]?.kind, after = rns[ri + 1]?.kind;
          if (rn.kind === SKIN.wall) {
            // (a wall runs on under the glass beside it, to the sill: the line at its end starts there; on a near side
            // it runs on into a balustrade too, flush with it)
            const foot = (by: number | undefined) => (by === SKIN.window ? zS : by === SKIN.loggia && !farSide ? zR : lv.zF);
            tops.push(`M${pt(o(rn.from), lv.zTop)}L${pt(o(rn.to), lv.zTop)}L${pt(inn(rn.to), lv.zTop)}L${pt(inn(rn.from), lv.zTop)}Z`);
            if (farSide) inside.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: `<path d="${face(inn(rn.from), inn(rn.to), lv.zF, lv.zTop)}" fill="${lit ? fm.inner.lit : fm.inner.shade}"/><path d="M${pt(inn(rn.from), foot(before))}L${pt(inn(rn.from), lv.zTop)}L${pt(inn(rn.to), lv.zTop)}L${pt(inn(rn.to), foot(after))}M${pt(inn(rn.from), lv.zF)}L${pt(inn(rn.to), lv.zF)}" fill="none" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>` });
            else if (nearSide) bands.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: `<path d="${face(o(rn.from), o(rn.to), lv.zF, lv.zTop)}" fill="${wallInk}"/>${wallHatch(o(rn.from), o(rn.to), lv.zF, lv.zTop)}<path d="M${pt(o(rn.from), foot(before))}L${pt(o(rn.from), lv.zTop)}L${pt(o(rn.to), lv.zTop)}L${pt(o(rn.to), foot(after))}" fill="none" stroke="${PEN}" stroke-width="${TIER_W}" stroke-linejoin="round"/>` });
            return;
          }
          openings = true;
          // (the end of what stands beside an opening that is turned to the eye: a wall's, from where the opening
          // starts up to the cut; beside a loggia, a window's wall, from the floor to its sill)
          const jambs = (zLo: number) => ([[rn.from, 1, before], [rn.to, -1, after]] as const).map(([tt, way, by]) => {
            const fx = e.x * way, fy = e.y * way, zHi = by === SKIN.wall ? lv.zTop : by === SKIN.window ? zS : zLo;
            return zHi > zLo + 1e-6 && fx * cam.x + fy * cam.y > 1e-9 ? `<path d="${face(o(tt), inn(tt), zLo, zHi)}" fill="${fm.shaded || litOf(fx, fy) ? outerOf(fx, fy, true, lv.tr.use) : fm.inner.lit}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>` : '';
          }).join('');
          if (rn.kind === SKIN.window) {
            // A window (Z. 2026-12, of glass drawn from the floor: "window sill is missing"): the wall runs on under
            // it to its sill, the sill's top seen from above, and the glass stands on the sill to the cut, a pale
            // pane in the middle of the wall's thickness: a line where it is cut, a post every bay, a line at an end
            // that no wall takes. Before what stands on the floor the pane is half clear.
            const p0 = o(rn.from, SKIN_M / 2), p1 = o(rn.to, SKIN_M / 2), bays = Math.max(1, Math.round((rn.to - rn.from) / SKIN_BAY_M));
            const posts = Array.from({ length: bays - 1 }, (_, bi) => { const q = o(rn.from + ((rn.to - rn.from) * (bi + 1)) / bays, SKIN_M / 2); return `M${pt(q, zS)}L${pt(q, lv.zTop)}`; }).join('')
              + (before === SKIN.wall ? '' : `M${pt(p0, zS)}L${pt(p0, lv.zTop)}`) + (after === SKIN.wall ? '' : `M${pt(p1, zS)}L${pt(p1, lv.zTop)}`);
            const sill = `<path data-skin-sill="1" d="M${pt(o(rn.from), zS)}L${pt(o(rn.to), zS)}L${pt(inn(rn.to), zS)}L${pt(inn(rn.from), zS)}Z" fill="${fm.ledge}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>`;
            const glass = `<path data-skin-glass="1" d="${face(p0, p1, zS, lv.zTop)}" fill="${fm.glass}" fill-opacity="${farSide ? 0.9 : 0.5}"/>`
              + (posts ? `<path d="${posts}" fill="none" stroke="${PEN}" stroke-width="0.05"/>` : '') + `<path d="M${pt(p0, lv.zTop)}L${pt(p1, lv.zTop)}" fill="none" stroke="${PEN}" stroke-width="0.14" stroke-linecap="round"/>`;
            if (farSide) inside.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: `<path d="${face(inn(rn.from), inn(rn.to), lv.zF, zS)}" fill="${lit ? fm.inner.lit : fm.inner.shade}"/><path d="M${pt(inn(rn.from), lv.zF)}L${pt(inn(rn.to), lv.zF)}" fill="none" stroke="${PEN}" stroke-width="0.06"/>${sill}${jambs(zS)}${glass}` });
            else bands.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: `<path d="${face(o(rn.from), o(rn.to), lv.zF, zS)}" fill="${wallInk}"/>${wallHatch(o(rn.from), o(rn.to), lv.zF, zS)}${sill}${jambs(zS)}${glass}` });
            return;
          }
          // A loggia (Z. 2026-12, of a balustrade drawn as panes: "lodgias dont have glass"; then of one drawn as a
          // rail on posts: "the balustrade there should be solid"; then of a side left bare: "lodgias have
          // balustrades all around"): open over a solid balustrade, a low wall at the building's line along every
          // side of it that is the building's, round a corner where it turns one, its top seen from above and nothing
          // over it. On a far side its inner face is seen, behind what stands on the floor; on a near side its outer
          // face, before it, a line down its end only where it turns a corner (a wall beside it has its own).
          (openRuns[li] ??= []).push({ a: o(rn.from), b: o(rn.to) });
          const top = `<path d="M${pt(o(rn.from), zR)}L${pt(o(rn.to), zR)}L${pt(rin(rn.to), zR)}L${pt(rin(rn.from), zR)}Z" fill="${fm.ledge}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>`;
          const low = farSide
            ? `<path data-skin-balustrade="1" d="${face(rin(rn.from), rin(rn.to), lv.zF, zR)}" fill="${lit ? fm.inner.lit : fm.inner.shade}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>${top}`
            : `<path data-skin-balustrade="1" d="${face(o(rn.from), o(rn.to), lv.zF, zR)}" fill="${wallInk}"/>${wallHatch(o(rn.from), o(rn.to), lv.zF, zR)}<path d="M${pt(o(rn.from), before === undefined ? lv.zF : zR)}L${pt(o(rn.from), zR)}L${pt(o(rn.to), zR)}L${pt(o(rn.to), after === undefined ? lv.zF : zR)}" fill="none" stroke="${PEN}" stroke-width="0.16" stroke-linejoin="round"/>${top}`;
          // Where a type's facade stands back behind a ledge (its balcony standing out past its rooms), its window
          // stands there, on its sill, as a window in the building's line does: without it the room behind the
          // ledge's balustrade would read as open to the air. It is drawn with the balustrade before it: after it
          // on a far side, before it on a near one.
          const sd = sides[i], k0 = Math.round(rn.from / sd.step), k1 = Math.round(rn.to / sd.step);
          let behind = '';
          for (let k = k0; k < k1; k++) {
            if (!(sd.backs[k] > 0)) continue;
            let j = k;
            while (j + 1 < k1 && sd.backs[j + 1] > 0 && Math.abs(sd.backs[j + 1] - sd.backs[k]) < 0.05) j++;
            const t0 = k * sd.step, t1 = (j + 1) * sd.step, s = sd.backs[k], sA = s - SKIN_M / 3, sB = s + SKIN_M / 3;
            k = j;
            if (t1 - t0 < SKIN_OPENING_M) continue;
            const sIn = farSide ? sB : sA;
            behind += `<g data-skin-back="1"><path d="${face(o(t0, sIn), o(t1, sIn), lv.zF, zS)}" fill="${farSide ? (lit ? fm.inner.lit : fm.inner.shade) : wallInk}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>${farSide ? '' : wallHatch(o(t0, sIn), o(t1, sIn), lv.zF, zS)}`
              + `<path data-skin-sill="1" d="M${pt(o(t0, sA), zS)}L${pt(o(t1, sA), zS)}L${pt(o(t1, sB), zS)}L${pt(o(t0, sB), zS)}Z" fill="${fm.ledge}" stroke="${PEN}" stroke-width="0.06" stroke-linejoin="round"/>`
              + `<path data-skin-glass="1" d="${face(o(t0, s), o(t1, s), zS, lv.zTop)}" fill="${fm.glass}" fill-opacity="${farSide ? 0.9 : 0.5}"/><path d="M${pt(o(t0, s), zS)}L${pt(o(t0, s), lv.zTop)}M${pt(o(t1, s), zS)}L${pt(o(t1, s), lv.zTop)}" fill="none" stroke="${PEN}" stroke-width="0.05"/>`
              + `<path d="M${pt(o(t0, s), lv.zTop)}L${pt(o(t1, s), lv.zTop)}" fill="none" stroke="${PEN}" stroke-width="0.14" stroke-linecap="round"/></g>`;
          }
          // (the floor's edge under an opening of a far side, where no wall's foot draws it)
          if (farSide) inside.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: `<path d="M${pt(o(rn.from), lv.zF)}L${pt(o(rn.to), lv.zF)}" fill="none" stroke="${PEN}" stroke-width="0.14"/>${jambs(lv.zF)}${low}${behind}` });
          else { fronts.push(jambs(lv.zF)); bands.push({ far: mid, p: o(rn.from), q: o(rn.to), svg: behind + low }); }
        });
      });
    }
    // (each face after every face that stands in front of it across the paper, the farthest first where none does:
    // by the depth of each face's middle alone a long far face of an L was painted over a nearer one; occlusion.ts)
    const ordered = <T extends { p: XY; q: XY }>(fs: T[]): T[] => wallOrder(fs, view).map((i) => fs[i]);
    walls.splice(0, walls.length, ...ordered(walls.map((w) => ({ ...w, p: w.a, q: w.b }))));
    // (its number: on a wall, under the floor that is looked into, where the wall is wall from end to end)
    badgeAsks.push({ n: lv.ti + 1, walls: walls.map((w) => ({ a: w.a, b: w.b })), z0: lv.z0, z1: lv.zF, corner: rightmost(solid.length ? solid : lv.tr.plate, lv.zF) });
    inside.splice(0, inside.length, ...ordered(inside));
    bands.splice(0, bands.length, ...ordered(bands));
    const cuts = Array.from({ length: Math.max(0, lv.top - lv.tr.from) }, (_, i) => lv.z0 + (zs.bottom(lv.tr.from + i + 1) - zs.bottom(lv.tr.from))).filter((z) => z < zW - 0.05);
    // (a manner in two colours: each wall's storeys ruled in a darker cut of the wall, as its massings rule theirs)
    const rules = (w: { a: XY; b: XY; lit: boolean; ink: string }, from = -Infinity) => cuts.filter((z) => z >= from - 0.05).map((z) => `<path data-exploded-rule="1" d="M${pt(w.a, z)}L${pt(w.b, z)}" fill="none" stroke="${ruleOf(w.ink, lv.tr.use)}" stroke-width="0.1"/>`).join('');
    // (to the floor that is looked into: over it a near side is its skin's to draw, wall, window or balustrade. Run up
    // to the cut, a wall's end stood as a black stroke over a balustrade that turns the tier's leftmost corner. Its
    // head has no line of its own: the floor's edge, or the skin over it, draws it)
    out.push(`<g data-exploded-tier="${lv.tr.from}">${walls.map((w) => `<path d="M${pt(w.a, lv.z0)}L${pt(w.b, lv.z0)}L${pt(w.b, lv.zF)}L${pt(w.a, lv.zF)}Z" fill="${w.ink}"/>${w.hatch}<path data-exploded-wall="1" d="M${pt(w.a, lv.zF)}L${pt(w.a, lv.z0)}L${pt(w.b, lv.z0)}L${pt(w.b, lv.zF)}" fill="none" stroke="${PEN}" stroke-width="${TIER_W}" stroke-linejoin="round"/>` + rules(w)).join('')}</g>`);
    if (!lv.bar) {
      out.push(`<path data-exploded-floor="${lv.tr.from}" d="${plateD}" fill="${fm.roof.fill(lv.tr.use, useFill(lv.tr.use))}" fill-rule="evenodd" stroke="${fm.roof.edge}" stroke-width="${fm.massings ? TIER_W : fm.roof.w}" stroke-linejoin="round"/>`);
      return;
    }
    const bb = lv.bar, cs = Math.cos(bb.ang), sn = Math.sin(bb.ang), fp = lv.fp ?? floorParts(bb);
    const at = (x: number, yy: number): XY => ({ x: bb.o.x + x * cs - yy * sn, y: bb.o.y + x * sn + yy * cs });
    const quad = (f: FloorPart) => `M${pt(at(f.x, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y + f.h), lv.zF)}L${pt(at(f.x, f.y + f.h), lv.zF)}Z`;
    // (what stands on a floor that is looked into: each apartment's walls and furniture, the lifts and stairs, the
    // walls round an apartment the library has no type for; each with the ground it stands on, to the cut)
    const solids: { ring: XY[]; svg: string }[] = [];
    const seen = (o: [number, number], u: [number, number], v: [number, number]): { p0: [number, number]; view: UnitView } => {
      const P = (uu: number, vv: number) => S(at(o[0] + uu * u[0] + vv * v[0], o[1] + uu * u[1] + vv * v[1]), lv.zF);
      const p0 = P(0, 0), pu = P(1, 0), pv = P(0, 1);
      return { p0, view: { ux: pu[0] - p0[0], uy: pu[1] - p0[1], vx: pv[0] - p0[0], vy: pv[1] - p0[1], up: cosE * k } };
    };
    const standBox = (f: FloorPart, rings: [number, number][][], top: string) => {
      const { p0, view } = seen([f.x, f.y], [1, 0], [0, 1]);
      // (an apartment's walls in its kind's inks; the lifts and stairs', no apartment's, in the manner's for them where it has them)
      const kind = fm.stand(f.bed ?? 'two') ?? UNIT_INKS, inks = f.kind === 'core' && fm.coreSides ? { ...kind, wall: fm.coreSides.lit, shade: fm.coreSides.shade } : kind;
      solids.push({ ring: [at(f.x, f.y), at(f.x + f.w, f.y), at(f.x + f.w, f.y + f.h), at(f.x, f.y + f.h)], svg: `<g transform="translate(${p0[0].toFixed(2)} ${p0[1].toFixed(2)})">${boxSolids(rings, view, top, inks)}</g>` });
    };
    const drawn = fp.parts.map((f) => {
      const lu = f.kind === 'unit' && f.lib ? libUnits.get(f.lib.id) : undefined;
      if (lu && f.lib) {
        // (a unit of the library: its ground in the tint of its bedrooms (its own: the stretch of corridor a corner
        // type holds in its module is the corridor's), and its plan over it, carried from its own metres to the page
        // in one step: where it stands on the floor, the floor on the site, the site as it is seen)
        const pl = f.lib, bed = f.bed ?? 'two', reach = unitReach(lu), ground = fm.ground(bed);
        const P = (uu: number, vv: number) => S(at(pl.o[0] + uu * pl.u[0] + vv * pl.v[0], pl.o[1] + uu * pl.u[1] + vv * pl.v[1]), lv.zF);
        const p0 = P(0, 0), pu = P(1, 0), pv = P(0, 1);
        used.add(lu.id);
        {
          // (what stands in it stands inside the building's skin: the skin's inner line, in the unit's own metres, about the unit)
          const uu = pl.u[0] * pl.u[0] + pl.u[1] * pl.u[1], vv = pl.v[0] * pl.v[0] + pl.v[1] * pl.v[1];
          const own = (q: XY): [number, number] => { const dx = q.x - bb.o.x, dy = q.y - bb.o.y, bx = dx * cs + dy * sn - pl.o[0], by = -dx * sn + dy * cs - pl.o[1]; return [(bx * pl.u[0] + by * pl.u[1]) / uu, (bx * pl.v[0] + by * pl.v[1]) / vv]; };
          const keep = keptIn(inners.map((rg) => rg.map(own)), [-1, -1, lu.w + 1, reach + 1]);
          const { view } = seen(pl.o, pl.u, pl.v), key = `${lu.id}|${[view.ux, view.uy, view.vx, view.vy].map((c) => c.toFixed(3)).join(',')}|${keep.map((pg) => pg.map((rg) => rg.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(',')).join(';')).join('/')}`;
          if (!stood.has(key)) { const ref = `${sym(lu.id)}-s${stood.size}`; stood.set(key, { ref, uid: lu.id, svg: unitSolids(lu, view, standInks(bed), undefined, undefined, keep, `${ref}-c`) }); }
          solids.push({ ring: unitGround(lu).map(([gx, gy]) => at(pl.o[0] + gx * pl.u[0] + gy * pl.v[0], pl.o[1] + gx * pl.u[1] + gy * pl.v[1])), svg: `<use data-unit-stood="${tk(lu.id)}" href="#${stood.get(key)!.ref}" x="${p0[0].toFixed(2)}" y="${p0[1].toFixed(2)}"/>` });
        }
        return `<path data-exploded-unit="${bed}" data-unit-type="${tk(lu.id)}" d="M${unitGround(lu).map(([gx, gy]) => P(gx, gy)).map((v) => v.map((c) => c.toFixed(2)).join(',')).join('L')}Z" fill="${ground.fill}"/>`
          + (ground.texture ? groundTexture(unitGround(lu), P, ground.texture, k) : '')
          + `<use href="#${sym(lu.id)}" transform="matrix(${[pu[0] - p0[0], pu[1] - p0[1], pv[0] - p0[0], pv[1] - p0[1], p0[0], p0[1]].map((c) => c.toFixed(4)).join(' ')})"/>`;
      }
      if (f.kind === 'unit') {
        const c = S(at(f.x + f.w / 2, f.y + f.h / 2), lv.zF);
        // (an apartment the library has no type for, on a floor that is looked into: its walls round it, nothing in it)
        if (fp.types) { const th = 0.2; standBox(f, [[[0, 0], [f.w, 0], [f.w, th], [0, th]], [[0, f.h - th], [f.w, f.h - th], [f.w, f.h], [0, f.h]], [[0, 0], [th, 0], [th, f.h], [0, f.h]], [[f.w - th, 0], [f.w, 0], [f.w, f.h], [f.w - th, f.h]]], fm.cut); }
        const boxGround = fm.ground(f.bed ?? 'two', !fp.types);
        return `<path data-exploded-unit="${f.bed ?? 'two'}" d="${quad(f)}" fill="${boxGround.fill}" stroke="${PEN}" stroke-width="${fp.types ? 0.1 : 0.14}" stroke-linejoin="round"/>`
          + (boxGround.texture ? groundTexture([[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h]], (x, yy) => S(at(x, yy), lv.zF), boxGround.texture, k) : '')
          + (Math.min(f.w, f.h) * k >= 5.2 ? `<text x="${c[0].toFixed(2)}" y="${(c[1] + 0.7).toFixed(2)}" text-anchor="middle" font-size="2" fill="${INKK}">${BED_TAG[f.bed ?? 'two']}</text>` : '');
      }
      if (f.kind === 'core' && fp.types) {
        // (the lifts and stairs stand to the cut as a box, crossed on its top)
        const zc = lv.zF + UNIT_CUT_M;
        standBox(f, [[[0, 0], [f.w, 0], [f.w, f.h], [0, f.h]]], fm.core);
        solids[solids.length - 1].svg += `<path d="M${pt(at(f.x, f.y), zc)}L${pt(at(f.x + f.w, f.y + f.h), zc)}M${pt(at(f.x + f.w, f.y), zc)}L${pt(at(f.x, f.y + f.h), zc)}" fill="none" stroke="${fm.sym}" stroke-width="0.1"/>`;
        return '';
      }
      if (f.kind === 'core') return `<path d="${quad(f)}" fill="${fm.core}" stroke="${PEN}" stroke-width="0.14"/><path d="M${pt(at(f.x, f.y), lv.zF)}L${pt(at(f.x + f.w, f.y + f.h), lv.zF)}M${pt(at(f.x + f.w, f.y), lv.zF)}L${pt(at(f.x, f.y + f.h), lv.zF)}" fill="none" stroke="${fm.sym}" stroke-width="0.1"/>`;
      return `<path d="${quad(f)}" fill="${f.kind === 'bay' && !fp.types ? fm.roof.plate : fm.plate}" stroke="${PEN}" stroke-width="${fp.types ? 0.1 : 0.14}"/>`;
    }).join('');
    // (what stands is kept to the plate as the floor is, the plate carried up to the cut: the plate at the floor,
    // the plate at the cut and each side between them, each a shape of its own. As one path the sides turned away
    // from the eye, which run the other way round, took the plate at the cut back out, and what stood against a far
    // wall was cut off along the wall's foot — Z. 2026-12, of a bed's head lost under a wall's face: "overlay issue")
    const sweep = solids.length ? solid.map((rg) => `<path d="${poly(rg, lv.zF)}"/><path d="${poly(rg, lv.zTop)}"/>` + rg.map((q, i) => { const n2 = rg[(i + 1) % rg.length]; return `<path d="M${pt(q, lv.zF)}L${pt(n2, lv.zF)}L${pt(n2, lv.zTop)}L${pt(q, lv.zTop)}Z"/>`; }).join('')).join('') : '';
    // (in the order of what stands, on the page: each after what stands behind it, as the town's buildings are, a
    // unit's own ground to the cut its solid; by the height on the page of its middle alone, a unit beside a deeper
    // one could be drawn before what stands behind it. Where two hold each other, the one drawn after is cut; occlusion.ts)
    const onPage3: View = { r, w: d, up: cosE * k, toPaper: (q, z) => S(q, z) };
    const fo = standingOrder(solids.map((sd): Stand => ({ key: depth(middleOf(sd.ring)), blocks: [{ rings: [sd.ring], z0: lv.zF, z1: lv.zF + UNIT_CUT_M }], pen: 0.06 })), onPage3);
    const standing = fo.order.map((i) => { const bx = fo.boxes[i]; return wrapCut(solids[i].svg, fo.hide[i], bx && { x0: bx.x0 - 2, y0: bx.y0 - 2, x1: bx.x1 + 2, y1: bx.y1 + 2 }, `exploded-${id}-${li}-c${i}`); });
    // (the floor, white where it is looked into: what its apartments do not take is its corridor; then, on such a
    // floor, the skin's inner faces, what stands on the floor, the tier's near walls run up past it, and the cut top)
    out.push(`<defs><clipPath id="exploded-${id}-${li}"><path d="${plateD}" clip-rule="evenodd"/></clipPath>${sweep ? `<clipPath id="exploded-${id}-${li}-s">${sweep}</clipPath>` : ''}</defs><g data-exploded-floor="${lv.tr.from}"${fp.types ? ' data-floor-library="1"' : ''} clip-path="url(#exploded-${id}-${li})"><path d="${plateD}" fill="${cut ? fm.plate : fm.roof.plate}"/>${drawn}</g>`
      + (cut ? `<g data-exploded-skin="${lv.tr.from}">${inside.map((f) => f.svg).join('')}</g>` : `<path data-exploded-roof="1" d="${plateD}" fill="none" stroke="${fm.roof.edge}" stroke-width="${fm.massings ? TIER_W : fm.roof.w}" stroke-linejoin="round"/>`)
      + (solids.length ? `<g data-exploded-stood="${lv.tr.from}" clip-path="url(#exploded-${id}-${li}-s)">${standing.join('')}</g>` : '')
      + (cut ? `<g data-exploded-cut="${lv.tr.from}">${fronts.join('')}${bands.map((f) => f.svg).join('')}${walls.map((w) => rules(w, lv.zF)).join('')}`
        + `<path data-exploded-top="1" d="${tops.join('')}" fill="${fm.cut}" stroke="${fm.cutEdge}" stroke-width="0.14" stroke-linejoin="round"/></g>` : ''));
  };
  // (every tier stands in the town, on the ground or lifted off it: it is drawn among the buildings round it, in the
  // one order of what stands (occlusion.ts), so what stands nearer the eye covers it as it would, and it covers what
  // stands behind it)
  const tierSvg: string[] = [], grounded: { li: number }[] = [];
  levels.forEach((lv, li) => {
    const mark = out.length;
    drawLevel(lv, li);
    tierSvg[li] = `<g data-exploded-in-town="${lv.tr.from}">${out.splice(mark).join('')}</g>`;
    if (lv.z0 === 0) grounded.push({ li });
  });
  // What the town and the tiers hide, before the town is drawn: the solids alone (its buildings at the heights it
  // draws them, each tier from its foot to its top), in the order of what stands. A point of the ground, or a point
  // in the air at a height, is hidden where something of them is nearer the eye on the paper there. Its trees, its
  // traffic and its people are set after the dimensions and kept off them (keepClear).
  const lean = cosE / sinE;
  const tierRings = (li: number): XY[][] => ((feet[li] ?? []).length ? feet[li] : levels[li].tr.plate);
  const solidsOrd = standingOrder([
    ...townBlocks.map((bk): Stand => ({ key: depth(bk.c), blocks: [{ rings: bk.rings, z0: 0, z1: bk.z1 }] })),
    ...levels.map((lv, li): Stand => ({ key: depth(middleOf(tierRings(li).flat())), blocks: [{ rings: tierRings(li), z0: lv.z0, z1: lv.zTop }], tag: `tier${li}` })),
  ], view, { cuts: false });
  const hiddenAt = (q: XY, zq: number): boolean => solidsOrd.hides(q, zq);
  const hidden = (q: XY): boolean => hiddenAt(q, 0);
  // (the colour of the tier's wall seen at a point of the page, where one is: the nearest wall the point lies on, read a
  // hand's width before it, where nothing of the town or the tiers stands nearer the eye. A point's place across the
  // page does not hang on its height, so it gives the place along the wall, and its place down the page the height)
  const wallAt = (v: number[]): string | null => {
    let seen: { ink: string; q: XY; z: number } | null = null;
    for (const w of wallFaces) {
      const xa = S(w.a, 0)[0], xb = S(w.b, 0)[0], t = Math.abs(xb - xa) > 1e-6 ? (v[0] - xa) / (xb - xa) : -1;
      if (t < 0 || t > 1) continue;
      const q = { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t }, z = (S(q, 0)[1] - v[1]) / (cosE * k);
      if (z >= w.z0 && z <= w.z1 && (!seen || depth(q) < depth(seen.q))) seen = { ink: w.ink, q, z };
    }
    return seen && !hiddenAt({ x: seen.q.x - d.x * 0.1, y: seen.q.y - d.y * 0.1 }, seen.z) ? seen.ink : null;
  };
  // (how one colour reads on another, WCAG's ratio)
  const readsOn = (ink: string, ground: string): number => { const a = luminance(ink), b = luminance(ground); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  // (the tier a point in the air is drawn over: the one the line from the eye through it meets behind it, at or
  // under its height; -1, none)
  const tierPieces = levels.map((_, li) => convexPieces(feet[li] ?? [], view));
  const overTier = (q: XY, zq: number): number => {
    const [X, Y] = view.toPaper(q, zq);
    return levels.findIndex((lv, li) => zq > lv.z0 + 1e-6 && tierPieces[li].some((plan) => rayHeight({ plan, z0: lv.z0, z1: Math.min(lv.zTop, zq) }, X, Y, view) != null));
  };
  const onPage = (v: [number, number]) => v[0] >= EDGE && v[0] <= box.w - EDGE && v[1] >= TOP && v[1] <= box.h - FOOT - 1;
  const taken: [number, number, number, number][] = [];
  // (a booklet's lettering, settled once for every 3D page of its town: its names and its north point stand first,
  // where they stand on every page, and this page's figures and numbers are set clear of them)
  const letters = camera?.letters, namesHere = letters ? letters.streets.filter((st) => !st.off.includes(id)) : [];
  if (letters) taken.push(...namesHere.map((st) => st.box), letters.north);
  // (where a dimension's line and its witness run, in small boxes: a name's white plate is not set over them)
  const dimLines: [number, number, number, number][] = [];
  const lineBoxes = (p0: number[], p1: number[]) => { const n = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 1.2)); for (let i = 0; i <= n; i++) { const x = p0[0] + ((p1[0] - p0[0]) * i) / n, yy = p0[1] + ((p1[1] - p0[1]) * i) / n; dimLines.push([x - 0.5, yy - 0.5, x + 0.5, yy + 0.5]); } };
  const clearOf = (bx: [number, number, number, number]) => !taken.some((tk) => bx[0] < tk[2] && bx[2] > tk[0] && bx[1] < tk[3] && bx[3] > tk[1]);
  const liftBoxes: [number, number, number, number][] = liftRuns.flatMap(([p0, p1]) => { const n = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 1.2)); return Array.from({ length: n + 1 }, (_, i): [number, number, number, number] => { const x = p0[0] + ((p1[0] - p0[0]) * i) / n, yy = p0[1] + ((p1[1] - p0[1]) * i) / n; return [x - 0.4, yy - 0.4, x + 0.4, yy + 0.4]; }); });
  const offLifts = (bx: [number, number, number, number]) => !liftBoxes.some((tk) => bx[0] < tk[2] && bx[2] > tk[0] && bx[1] < tk[3] && bx[3] > tk[1]);
  // The lines the town and the tiers draw, as the eye sees them: each building's and each tier's edges (its top's
  // outline, its upright corners, its foot) and the ground's (the site's boundary, the lots' lines, the kerbs, the
  // line down each street). A figure is its letters alone, with no halo (Z. 2026-12, "no white outline for text"):
  // where one of these runs through its letters, under them, the figure cannot be read. Lidcombe's 7.8 m lay over the
  // roof of the building it measures to, that roof's near edge between its 7 and its 8; a min 12 m lay on the foot
  // of a wall behind its line, running along under it. So a figure is set where none of them is seen through it. The
  // same in every manner: what is drawn, and where, is the drawing's, a manner its inks (Kingfisher's coloured town has
  // its own lines give way round a figure besides, linesClearOf below)
  // (each a line of the town's own drawing, `town`, or of a tier: the town's lines are those Kingfisher's coloured town breaks round a figure)
  const edges: { a: XY; za: number; b: XY; zb: number; pa: [number, number]; pb: [number, number]; bb: [number, number, number, number]; reach: number; town: boolean }[] = [];
  const edgeOf = (a: XY, za: number, bq: XY, zb: number, reach: number, town = true) => {
    const pa = S(a, za), pb = S(bq, zb);
    edges.push({ a, za, b: bq, zb, pa, pb, bb: [Math.min(pa[0], pb[0]), Math.min(pa[1], pb[1]), Math.max(pa[0], pb[0]), Math.max(pa[1], pb[1])], reach, town });
  };
  const solidEdges = (rings: XY[][], z0: number, z1: number, reach: number, town = true) => { for (const rg of rings) rg.forEach((u, i) => { const v = rg[(i + 1) % rg.length]; edgeOf(u, z1, v, z1, reach, town); edgeOf(u, z0, v, z0, reach, town); edgeOf(u, z0, u, z1, reach, town); }); };
  const townReach = EXPLODE_DIM.reach.town * k, groundReach = EXPLODE_DIM.reach.ground * k, tierReach = EXPLODE_DIM.reach.tier;
  townBlocks.forEach((bk) => solidEdges(bk.rings, 0, bk.z1, townReach));
  levels.forEach((lv, li) => solidEdges(tierRings(li), lv.z0, lv.zTop, tierReach, false));
  const groundLine = (pts: XY[], closed: boolean) => pts.forEach((u, i) => { if (closed || i + 1 < pts.length) edgeOf(u, 0, pts[(i + 1) % pts.length], 0, groundReach); });
  groundLine(s.ring, true);
  for (const lt of townScene.lots) if (!lt.rings.some((rg) => rg.length >= 3 && inRing(middleOf(rg), s.ring))) for (const rg of lt.rings) if (rg.length >= 2) groundLine(rg, true);
  const ways = carriageways(townScene.roads, townScene.kerbs);
  for (const rings of ways.polygons) for (const rg of rings) groundLine(rg, true);
  for (const { axis } of ways.axes) groundLine(axis, false);
  // (the stretch of a line of the page, from `pa` to `pb`, within a convex quadrilateral of it: [from, to] along it, or null)
  const runIn = (quad: [number, number][], pa: number[], pb: number[]): [number, number] | null => {
    const wind = quad.reduce((t, v, i) => { const w = quad[(i + 1) % quad.length]; return t + v[0] * w[1] - w[0] * v[1]; }, 0) > 0 ? 1 : -1, dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    let t0 = 0, t1 = 1;
    for (let i = 0; i < quad.length && t0 <= t1; i++) {
      const u = quad[i], v = quad[(i + 1) % quad.length], ex = v[0] - u[0], ey = v[1] - u[1];
      const num = wind * (ex * (pa[1] - u[1]) - ey * (pa[0] - u[0])), den = wind * (ex * dy - ey * dx);
      if (Math.abs(den) < 1e-12) { if (num < 0) t1 = -1; continue; }
      if (den > 0) t0 = Math.max(t0, -num / den); else t1 = Math.min(t1, -num / den);
    }
    return t0 > t1 ? null : [t0, t1];
  };
  // (whether one of those lines on the page runs into one of those boxes)
  const meets = (qs: [number, number][][], segs: [number[], number[]][]) => qs.some((q) => segs.some(([u, v]) => runIn(q, u, v) !== null));
  // (the face the look sets a figure in, for its letters' width: DejaVu Sans, or one with Arial's metrics)
  const face: keyof typeof ADVANCE = /^\s*['"]?(DejaVu Sans|Verdana)['"]?\s*(,|$)/.test(tpl().font) ? 'wide' : 'arial';
  // (whether one of those lines, `e`, is seen in a box of the page: where it runs into it, read every 0.2 mm there, a
  // point of it seen where nothing of the town or a tier stands nearer the eye than a little over it)
  type Edge = (typeof edges)[number];
  type Grown = { quad: [number, number][]; bb: [number, number, number, number] };
  const boxed = (quad: [number, number][]): Grown => { const xs = quad.map((v) => v[0]), ys = quad.map((v) => v[1]); return { quad, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; };
  const seenIn = (e: Edge, { quad, bb }: Grown): boolean => {
    if (e.bb[0] > bb[2] || e.bb[2] < bb[0] || e.bb[1] > bb[3] || e.bb[3] < bb[1]) return false;
    const run = runIn(quad, e.pa, e.pb);
    if (!run) return false;
    const [t0, t1] = run, n = Math.max(1, Math.ceil((Math.hypot(e.pb[0] - e.pa[0], e.pb[1] - e.pa[1]) * (t1 - t0)) / 0.2));
    for (let j = 0; j <= n; j++) {
      const t = t0 + ((t1 - t0) * j) / n;
      if (!hiddenAt({ x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t }, e.za + (e.zb - e.za) * t + 0.02)) return true;
    }
    return false;
  };
  // (whether one is seen through a figure's letters: each that runs into their box, grown by the line's reach
  // (`quadAt`). Or, given `only`, one of the town's own lines alone, or one of a tier's)
  const crossedIn = (quadAt: (reach: number) => [number, number][], only?: 'town' | 'tier'): boolean => {
    const grown = new Map<number, Grown>();
    const at = (m: number) => { let g = grown.get(m); if (!g) grown.set(m, (g = boxed(quadAt(m)))); return g; };
    return edges.some((e) => (!only || e.town === (only === 'town')) && seenIn(e, at(e.reach)));
  };
  // (Kingfisher's coloured town, in its own manner, breaks its lines round a figure, linesClearOf below: a line of it
  // seen through a figure's letters is not seen there as drawn, and one that runs by them near enough is broken beside them)
  const knocks = kfColourTown() && fm.town.own;
  // The dimensions: the separations first (below), then, on the ground round the lowest tier, each side's setback,
  // square out to the boundary. A side that is turned from the eye hides its own setback: it is dimensioned off its
  // end, where that end is the tier's outermost corner on the page. A setback is left off where a building hides
  // it; the names are set after the dimensions and give way to them. A tier built on part of its plate is
  // dimensioned at its envelope, the dashed plate: the setbacks are the envelope's, wherever in it the design builds.
  const dimWord = (m: number) => `${fmt(m, 1)} m`;
  // (a point of the page, taken as so high over the ground: the ground under it)
  const Gz = (v: number[], z: number): XY => { const a = (v[0] - ox) / k, t = -((v[1] - oy) / k + z * cosE) / sinE; return { x: r.x * a + d.x * t, y: r.y * a + d.y * t }; };
  // (ground the town keeps clear of its trees, its traffic and its people: under a dimension or a name, and where a
  // tree would stand before it, its crown so high. And ground it leaves them off, laid out as though it were not kept
  // clear: under a separation moved where no line runs through its figure, below. The town is laid out round each
  // separation where it was first placed, as it was before any moved; what then stands where one moved to is left
  // off, and nothing else moves. Kept clear where it moved to, one walker turned off its place there moved the walkers
  // and riders dealt after it: on Maroubra's floors page the 5.9 m moved, and walkers and riders changed place and
  // colour across the page, one new with its head on a roof's edge)
  const keepClear: { c: XY; r: number }[] = [], leaveOff: { c: XY; r: number }[] = [];
  const clearAlong = (A: XY, B: XY, z: number, into = keepClear) => {
    const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 2));
    for (let i = 0; i <= n; i++) for (const h of [0, 3, 6]) into.push({ c: { x: A.x + ((B.x - A.x) * i) / n + d.x * (z - h) * lean, y: A.y + ((B.y - A.y) * i) / n + d.y * (z - h) * lean }, r: 2 });
  };
  const dimAt = (A: XY, B: XY, label: string, at: { z?: number; asked?: string; dashed?: boolean; /** Its figure is set even where none of its places reads clean, and its line drawn where its ends and its middle are seen. */ must?: boolean; /** Its figure is set only where no line the town or a tier draws is seen through its letters. */ clean?: boolean; /** And, so set, past an end of its line, the line run on under it, where no place on the line between its ticks is. */ ends?: boolean; /** And so set, where it can be, this much further from each of those lines, mm. */ room?: number; /** And so set where none of the town's own lines runs into the box they stop short of round its figure, where the town breaks them so (Kingfisher's coloured town, linesClearOf): none is broken beside its letters. */ knocked?: boolean; /** And so set where its line, its ticks and its witness lines run clear of what the other figures keep clear round them (`off`: the boxes the drawing's lines stop short of, and their letters a figure's clearance wider), its witness lines clear of its own figure so, and its figure so clear of the other dimensions' lines, ticks and witness lines (`marks`, on the page): none of them is broken short of a figure, nor runs close by another's letters. Its witness lines drop from each point given, from the height given, where it stands over that by more than 0.3 m; `loose`, they may run into what another figure keeps clear (one that stands over the foot of them, where they drop to). */ free?: { off: [number, number][][]; marks: [number[], number[]][]; witness: { q: XY; from: number }[]; loose?: boolean } } = {}): { /** Whether a line the town or a tier draws is seen through its figure where it is set. */ lined: boolean; /** Whether one is seen through it or broken beside it, as the town is drawn: where the town breaks its lines round a figure, a tier's line through its letters or a line of the town broken beside them; else as `lined`. */ marred: boolean; /** The box its figure takes on the page, there. */ box: [number, number, number, number]; /** What its figure keeps clear round it there, on the page: the box the drawing's lines stop short of, and its letters a figure's clearance wider. */ off: [number, number][][]; /** Its line and its ticks there, on the page. */ marks: [number[], number[]][]; /** The ground under it there, and under what would stand before it, put in a list of ground the town keeps clear or leaves off. */ ground: (into: { c: XY; r: number }[]) => void; /** It drawn there, the ground under it kept clear (or put in the list given). */ draw: (into?: { c: XY; r: number }[]) => { svg: string; box: [number, number, number, number]; fig: [number, number, number, number]; /** Its figure's box as it lies, a little wider: the town's lines stop at it. */ quad: [number, number][] } } | null => {
    const z = at.z ?? 0;
    // (seen whole: no part of its run behind a building, a step under a metre apart. Three points of it let a line
    // through that ran over the roof corner of a building in front of it)
    const steps = Math.max(2, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 0.8));
    const seen: number[] = at.must ? [0.08, 0.5, 0.92] : Array.from({ length: steps + 1 }, (_, i) => 0.08 + (0.84 * i) / steps);
    if (seen.some((f) => hiddenAt({ x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f }, z))) return null;
    const p0 = S(A, z), p1 = S(B, z), len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (len < 1.2 || !onPage(p0) || !onPage(p1)) return null;
    const ux = (p1[0] - p0[0]) / len, uy = (p1[1] - p0[1]) / len, D = EXPLODE_DIM, ly = lying({ x: B.x - A.x, y: B.y - A.y });
    // (its ticks oblique on the ground, as its figure lies: halfway between its line and the ground square to it)
    const tx = ((ly.a[0] - ly.b[0]) / Math.SQRT2) * D.tickHalf, ty = ((ly.a[1] - ly.b[1]) / Math.SQRT2) * D.tickHalf;
    // (its figure over its middle; past its far end, the line run on under it, where the line is shorter than the figure)
    // (what is asked of it under its line, smaller: the figure and it take the wider of the two)
    const tw = Math.max(label.length * D.fs * 0.5 + 0.8, at.asked ? at.asked.length * D.fsAsked * 0.5 + 0.6 : 0), run = tw * ly.along, fits = len >= run + 2.4, past = D.overrun + 0.9 + run / 2;
    // (a place for its figure: its middle `c` on the page; over its line, or `below` it, its letters hung from the line;
    // or `past` an end of the line, the line run on under it. One read by its `letters` is read by the outline round
    // them, not its box, below)
    type Spot = { c: number[]; past?: 0 | 1; below?: true; letters?: true };
    // (the figure's box across its line, down its uprights: over the line, from the top of its letters to the line, or to
    // the foot of what is asked under it; below the line, from the line to the foot of its letters)
    const across0 = (sp: Spot): [number, number] => (sp.below ? [0, D.gap + D.fs * 0.85] : [-D.gap - D.fs * 0.8, at.asked ? D.gap + D.fsAsked * 0.85 : 0]);
    const set = (sp: Spot) => laid(ly, sp.c, -tw / 2, tw / 2, ...across0(sp));
    // (over its middle, unless the site's boundary runs under the figure there: then toward the end that is clear of it.
    // The boundary as the page shows it: a dimension in the air has it under its figure as one on the ground has)
    const astride = (sp: Spot): boolean => { const c = sp.c, o = sp.below ? D.gap : -D.gap, ins = [-tw / 2, 0, tw / 2].map((x) => inRing(G({ x: c[0] + ly.a[0] * x + ly.b[0] * o, y: c[1] + ly.a[1] * x + ly.b[1] * o }), s.ring)); return ins.some((v) => v !== ins[0]); };
    // (a line shorter than its figure has the figure past an end of it: its far end first, then its near one)
    const ends: Spot[] = [{ c: [p1[0] + ux * past, p1[1] + uy * past], past: 1 }, { c: [p0[0] - ux * past, p0[1] - uy * past], past: 0 }];
    // (a figure asked to lie clear of every line is set on its own line where it is long enough: past an end only where
    // asked for, and no place between its ticks is clear, below)
    const room = (run / 2 + 1.2) / len, spots: Spot[] = fits ? [...[0.5, ...[0.34, 0.66, 0.26, 0.74].filter((f) => f >= room && f <= 1 - room)].map((f) => ({ c: [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f] })), ...(at.must && !at.clean ? ends : [])] : [...ends, ...(at.must ? [{ c: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2] }] : [])];
    // (where a figure does not read: behind a building, so it would be written on what stands in front of it; or
    // over a floor that is looked into, in its linework)
    const under = (sp: Spot): XY[] => [-tw / 2, 0, tw / 2].flatMap((x) => (sp.below ? [D.gap + D.fs * 0.4] : [-D.gap - D.fs * 0.4, ...(at.asked ? [D.gap + D.fsAsked * 0.4] : [])]).map((yy) => Gz([sp.c[0] + ly.a[0] * x + ly.b[0] * yy, sp.c[1] + ly.a[1] * x + ly.b[1] * yy], z)));
    // (and nothing of the town or a tier before any of its letters: its whole box read every 0.4 mm of the page. Three
    // points across it let a corner of a figure onto a tier that stood before it)
    const bLen = Math.hypot(ly.b[0], ly.b[1]), nX = Math.max(2, Math.ceil((tw * ly.along) / 0.4));
    // (or, for a place read by its `letters`, the outline round them as the look's face sets them: each letter's box,
    // its advance wide, from its foot to its top, a figure's or a capital's 0.73 of its size, a small letter's 0.55, a
    // point's 0.15, a space none; and round them all the least outline with no hollow in it, `m` further out each way.
    // Such a figure is recorded as that outline, and the lines of the town and of the other notes stop short of it
    // grown by a figure's clearance, as they stop short of a box. Read every 0.05 mm of the page)
    const outline = (sp: Spot, m = 0): [number, number][] => {
      const adv: Record<string, number> = ADVANCE[face], foot = sp.below ? D.gap + D.fs * 0.76 : -D.gap, pts: [number, number][] = [];
      let x = -lettersW(label, D.fs, face, 0.08) / 2;
      for (const ch of label) {
        const w = (/\d/.test(ch) ? adv.digit : adv[ch] ?? adv.m) * D.fs + 0.08, h = /[\dA-Z]/.test(ch) ? 0.73 : /[.,]/.test(ch) ? 0.15 : /\s/.test(ch) ? 0 : 0.55;
        if (h > 0) pts.push([x - m, foot - D.fs * h - m], [x + w + m, foot - D.fs * h - m], [x + w + m, foot + m], [x - m, foot + m]);
        x += w;
      }
      return hullOf(pts);
    };
    const onPaper = (sp: Spot, q: [number, number][]): [number, number][] => q.map(([x, yy]) => [sp.c[0] + ly.a[0] * x + ly.b[0] * yy, sp.c[1] + ly.a[1] * x + ly.b[1] * yy]);
    const shutKept = new Map<Spot, boolean>();
    const shutLetters = (sp: Spot): boolean => {
      const o = outline(sp), xs = o.map((q) => q[0]), ys = o.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const inside = (x: number, yy: number) => o.every((q, i) => { const n = o[(i + 1) % o.length]; return (n[0] - q[0]) * (yy - q[1]) - (n[1] - q[1]) * (x - q[0]) >= -1e-9; });
      const mX = Math.max(1, Math.ceil(((x1 - x0) * ly.along) / 0.05)), mY = Math.max(1, Math.ceil(((y1 - y0) * bLen) / 0.05));
      for (let i = 0; i <= mX; i++) for (let j = 0; j <= mY; j++) {
        const x = x0 + ((x1 - x0) * i) / mX, yy = y0 + ((y1 - y0) * j) / mY;
        if (inside(x, yy) && hiddenAt(Gz([sp.c[0] + ly.a[0] * x + ly.b[0] * yy, sp.c[1] + ly.a[1] * x + ly.b[1] * yy], z), z)) return true;
      }
      return false;
    };
    const shut = (sp: Spot): boolean => {
      if (sp.letters) { let v = shutKept.get(sp); if (v === undefined) shutKept.set(sp, (v = shutLetters(sp))); return v; }
      const c = sp.c, [yTop, yFoot] = across0(sp), nY = Math.max(1, Math.ceil(((yFoot - yTop) * bLen) / 0.4));
      for (let i = 0; i <= nX; i++) for (let j = 0; j <= nY; j++) {
        const x = -tw / 2 + (tw * i) / nX, yy = yTop + ((yFoot - yTop) * j) / nY;
        if (hiddenAt(Gz([c[0] + ly.a[0] * x + ly.b[0] * yy, c[1] + ly.a[1] * x + ly.b[1] * yy], z), z)) return true;
      }
      return false;
    };
    const lost = (sp: Spot): boolean => shut(sp) || under(sp).some((q) => levels.some((lv, li) => z > lv.zF - 0.05 && (feet[li] ?? []).some((rg) => inRing({ x: q.x + d.x * (z - lv.zF) * lean, y: q.y + d.y * (z - lv.zF) * lean }, rg))));
    // (and where it reads less well: across a tier's outline, part of it over the tier and part over the ground; or over a lift line)
    const across = (sp: Spot): boolean => { if (z <= 0) return false; const on = under(sp).map((q) => overTier(q, z)); return on.some((v) => v !== on[0]); };
    // (and, asked for, where no line of the town or a tier is seen through it: the box of its letters as it lies, and
    // of what is asked under it, each as wide as the look's face sets it and from its foot to the top of its figures,
    // a capital's height, 0.73 of its size; each grown by a line's reach)
    const rows = (sp: Spot): [number, number, number][] => (sp.below ? [[lettersW(label, D.fs, face, 0.08) / 2, D.gap + D.fs * 0.03, D.gap + D.fs * 0.76]]
      : [[lettersW(label, D.fs, face, 0.08) / 2, -D.gap - D.fs * 0.73, -D.gap], ...(at.asked ? [[lettersW(at.asked, D.fsAsked, face) / 2, D.gap + D.fsAsked * 0.03, D.gap + D.fsAsked * 0.76] as [number, number, number]] : [])]);
    const inked = (sp: Spot, m: number) => rows(sp).map(([h, y0, y1]) => laid(ly, sp.c, -h - m, h + m, y0 - m, y1 + m).quad);
    // (and, so set past an end of its line, the line run on between them: it is read as the figure's own line, and a
    // line of the town or a tier along it there reads as the figure's. Lidcombe's 11.4 m, set past the corner of the
    // roof it measures to, had that roof's edge run on under it in its line's place)
    const band = (sp: Spot): [number, number, number][] => (at.clean && sp.past !== undefined && !sp.below ? [[Math.max(...rows(sp).map((r) => r[0])), -D.gap, at.asked ? D.gap + D.fsAsked * 0.03 : D.gap]] : []);
    const reached = (sp: Spot) => [...rows(sp), ...band(sp)].map(([h, y0, y1]) => (m: number) => laid(ly, sp.c, -h - m, h + m, y0 - m, y1 + m).quad);
    // (and, asked, where none of the town's own lines runs into the box they stop short of round the figure, as it is
    // drawn below: its box, or the outline round its letters, grown by a figure's clearance. Maroubra's 5.9 m, moved
    // past the end of its line clear of every line by a hair, lay 0.4 mm under the kerb of Maroubra Road; the kerb
    // ran through that box, and was broken for 8 mm beside the figure, where it ran through none of its letters)
    const knock = (sp: Spot, m: number): [number, number][] => { const [yTop, yFoot] = across0(sp); return sp.letters ? onPaper(sp, outline(sp, D.clear + m)) : laid(ly, sp.c, -tw / 2 - D.clear - m, tw / 2 + D.clear + m, yTop - D.clear - m, yFoot + D.clear + m).quad; };
    const lined = (sp: Spot, spare = 0): boolean => reached(sp).some((qa) => crossedIn((m) => qa(m + spare))) || (!!at.knocked && crossedIn(() => knock(sp, 0), 'town'));
    // (and where the town breaks its lines so: whether, as it is drawn, a tier's line is seen through its letters, or a
    // line of the town is broken beside them, seen in that box and not through them)
    const marred = (sp: Spot): boolean => reached(sp).some((qa) => crossedIn((m) => qa(m), 'tier'))
      || ((kq) => edges.some((e) => e.town && seenIn(e, kq) && !rows(sp).some(([h, y0, y1]) => seenIn(e, boxed(laid(ly, sp.c, -h - e.reach, h + e.reach, y0 - e.reach, y1 + e.reach).quad)))))(boxed(knock(sp, 0)));
    const fairOf = (sps: Spot[], spare = 0) => sps.map((sp) => ({ sp, put: set(sp) })).filter(({ sp, put }) => clearOf(put.box) && onPage([put.box[0], put.box[1]]) && onPage([put.box[2], put.box[3]]) && !(at.clean && lined(sp, spare)) && freeOf(sp));
    // (a separation is not left off for want of a clean place for its figure: it takes the one not behind a building.
    // A figure is never written over what stands before it: where every place is behind something, it is not set
    // here, and is tried at the next height, or left to the plan page)
    const pickOf = (fair: ReturnType<typeof fairOf>) => fair.find(({ sp, put }) => !astride(sp) && !lost(sp) && offLifts(put.box) && !across(sp)) ?? fair.find(({ sp }) => !astride(sp) && !lost(sp)) ?? fair.find(({ sp }) => !lost(sp))
      ?? (at.must && !at.clean ? fair.find(({ sp }) => !shut(sp)) : undefined);
    // (where no place over a line long enough for its figure reads clean, the same places below it, where nothing is
    // asked under it: its figure is set on its own line or not at all. Lidcombe's 6.1 m, a setback off a tier's
    // corner: over its middle, its first figure, leaning back along the tier's wall, lay over the tier's corner, the
    // tier before it there; set past the line's end instead, the figure lay on a neighbour's ground line beyond the
    // boundary, which gave way round it (linesClearOf), and read as no part of its line)
    // (and asked to lie clear of every line, where none of those places is: any place along its line, every 0.2 mm of it,
    // the nearest its middle first, where its letters and what is asked lie between its ends and a pen's width clear
    // of its ticks, as the face sets them; and, asked for, where none of those is, past an end of it, the line run on
    // under it, as a drawing sets a figure that has no room between its ticks. Each of those first where it lies `at.room`
    // further from every line, then, where none does, where it is clear by a hair)
    const tickRuns: [number[], number[]][] = [p0, p1].map((v) => [[v[0] - tx, v[1] - ty], [v[0] + tx, v[1] + ty]]);
    const between = (sp: Spot) => inked(sp, 0).every((q) => q.every((v) => { const t = (v[0] - p0[0]) * ux + (v[1] - p0[1]) * uy; return t >= 0 && t <= len; }))
      && !inked(sp, 0.25).some((q) => tickRuns.some(([u, v]) => runIn(q, u, v) !== null));
    // (its line on the page, run past its ends, and on under its figure where that is past an end; and, asked, the
    // witness lines it has at its height. Where they are not broken short of another figure, nor its witness lines of
    // its own, nor run close by another's letters, and its figure takes none of another dimension's: Maroubra's 15.3 m,
    // moved up its line clear of the town's lines, had its lower tick by the m of the 6.1 m setback, cut short there,
    // its line and its witness line with it; an 11.4 m at Lidcombe, set past its end, had its witness line all but cut
    // away by its own figure)
    const lineOf = (sp: Spot): [number[], number[]] => { const r0 = sp.past === 0 ? past + run / 2 + 0.4 : D.overrun, r1 = sp.past === 1 ? past + run / 2 + 0.4 : D.overrun; return [[p0[0] - ux * r0, p0[1] - uy * r0], [p1[0] + ux * r1, p1[1] + uy * r1]]; };
    const witnessAt = (at.free?.witness ?? []).filter((w) => z > w.from + 0.3).flatMap((w) => witnessRuns(w.q, w.from, z).map(([z0, z1]): [number[], number[]] => [S(w.q, z0), S(w.q, z1)]));
    const offOf = (sp: Spot): [number, number][][] => [knock(sp, 0), ...inked(sp, D.clear)];
    const freeOf = (sp: Spot): boolean => !at.free || (!meets(at.free.off, [lineOf(sp), ...tickRuns, ...(at.free.loose ? [] : witnessAt)]) && !meets(offOf(sp), [...witnessAt, ...at.free.marks]));
    // (and a figure with nothing asked under it, where none of its places over or below its line reads: any place along
    // its line, every 0.2 mm of it, the nearest its middle first, between its ticks as above; over the line, then below
    // it; and where none of those reads either, the same places read by the outline round its letters, not its box. Its
    // line is seen whole, and is not left off for want of a place for its figure on it. Lidcombe's 6.3 m, off a tier's
    // corner to the north-west boundary, its line on the ground just past the roof of the tier before it: over the middle
    // of the line, the box of its figure had a top corner behind the wall of the tier it is measured from, above its
    // letters; below the line, its letters lay on the tier before it. It was left off, its line and its ticks with it)
    const bare = fits && !at.asked && !at.must;
    const fine: Spot[] = (at.clean || bare) && fits ? Array.from({ length: Math.floor(len / 0.2) + 1 }, (_, i) => (0.2 * i) / len).sort((f, g) => Math.abs(f - 0.5) - Math.abs(g - 0.5)).map((f): Spot => ({ c: [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f] })) : [];
    const pickAt = (spare: number) => pickOf(fairOf(spots, spare)) ?? (bare ? pickOf(fairOf(spots.map((sp): Spot => ({ ...sp, below: true })), spare)) : undefined)
      ?? pickOf(fairOf(fine.filter(between), spare))
      ?? (bare ? pickOf(fairOf(fine.map((sp): Spot => ({ ...sp, below: true })).filter(between), spare)) ?? pickOf(fairOf(fine.map((sp): Spot => ({ ...sp, letters: true })).filter(between), spare))
        ?? pickOf(fairOf(fine.map((sp): Spot => ({ ...sp, below: true, letters: true })).filter(between), spare)) : undefined)
      ?? (at.clean && at.ends && fits ? pickOf(fairOf(ends, spare)) : undefined);
    const pick = (at.clean && at.room ? pickAt(at.room) : undefined) ?? pickAt(0);
    if (!pick) return null;
    // (the ground under it, and under what would stand before it, kept clear of a tree or a car set there for scale)
    // (in a booklet, under its figure alone, the length of its letters: its line is a hairline over the town, and a
    // tree left off along the whole of it was a tree its massing page has. Z. 2026-12: "i dont like building "jumping" as
    // you go through pages"; what a page leaves off the town is what its own lettering covers)
    const letterEnds = (): [XY, XY] => { const e = [-tw / 2, tw / 2].map((x) => Gz([pick.sp.c[0] + ly.a[0] * x, pick.sp.c[1] + ly.a[1] * x], z)); return [e[0], e[1]]; };
    const ground = (into: { c: XY; r: number }[]) => { for (const [U, V] of (camera ? [letterEnds()] : [[A, B], [Gz(pick.sp.c, z), Gz(pick.sp.c, z)]]) as [XY, XY][]) clearAlong(U, V, z, into); };
    return { lined: lined(pick.sp), marred: knocks ? marred(pick.sp) : lined(pick.sp), box: pick.put.box, off: offOf(pick.sp), marks: [lineOf(pick.sp), ...tickRuns], ground, draw: (into = keepClear) => {
      // (a figure is its letters alone, in ink. Z. 2026-12, of the white halo each stood in: "no white outline for
      // text". What is asked, under it, is a grey: a darker one where it lies on a building of the town.)
      const [yTop, yFoot] = across0(pick.sp);
      const onTown = [-tw / 2, 0, tw / 2].some((x) => { const v = [pick.sp.c[0] + ly.a[0] * x, pick.sp.c[1] + ly.a[1] * x]; return townBlocks.some((bk) => { const n = Math.max(1, Math.ceil((bk.z1 * lean) / 0.6)); for (let i = 0; i <= n; i++) { if (bk.rings.some((rg) => inRing(Gz(v, (bk.z1 * i) / n), rg))) return true; } return false; }); });
      const put = pick.put, bx = put.box, reach0 = pick.sp.past === 0 ? past + run / 2 + 0.4 : D.overrun, end = pick.sp.past === 1 ? past + run / 2 + 0.4 : D.overrun;
      ground(into);
      lineBoxes([p0[0] - ux * reach0, p0[1] - uy * reach0], [p1[0] + ux * end, p1[1] + uy * end]);
      const quad = knock(pick.sp, 0);
      // (its line and its ticks drawn once the town is, cut where it hides them; its figure in their place)
      const l0 = [p0[0] - ux * reach0, p0[1] - uy * reach0], l1 = [p1[0] + ux * end, p1[1] + uy * end], gid = groupN++, fi = figs.length, W = fm.weight ?? 1;
      // (a figure, or what is asked under it, that lies whole on a tier's wall its ink reads worse on than the manner's
      // ink for a dark wall, `onDark`: written in that. Read at five places along its letters, at their top, middle and
      // foot. Maroubra's 15.3 m and its min 12 m, drawn at the height of the cut, lay on the deep red of the wall under
      // it once the mix coloured the tiers as the massings: 2.2 to 1 in the figures' ink, 4.8 to 1 in white)
      const inkOn = ([h, y0, y1]: [number, number, number], ink: string): string => (fm.onDark && [-0.92, -0.46, 0, 0.46, 0.92].every((fx) => [0.1, 0.5, 0.9].every((fy) => {
        const x = h * fx, yy = y0 + (y1 - y0) * fy, on = wallAt([pick.sp.c[0] + ly.a[0] * x + ly.b[0] * yy, pick.sp.c[1] + ly.a[1] * x + ly.b[1] * yy]);
        return on !== null && readsOn(fm.onDark!, on) > readsOn(ink, on);
      })) ? fm.onDark : ink);
      const lettered = rows(pick.sp);
      figs.push({ label, z, quad, fig: pick.sp.letters ? onPaper(pick.sp, outline(pick.sp)) : onPaper(pick.sp, [[-tw / 2, yTop], [tw / 2, yTop], [tw / 2, yFoot], [-tw / 2, yFoot]]),
        svg: `<text data-exploded-lying="1" transform="${put.matrix}" y="${(pick.sp.below ? D.gap + D.fs * 0.76 : -D.gap).toFixed(2)}" text-anchor="middle" font-size="${D.fs}" letter-spacing="0.08" fill="${inkOn(lettered[0], INKK)}">${esc(label)}</text>`
          + (at.asked ? `<text data-exploded-asked="1" transform="${put.matrix}" y="${(D.gap + D.fsAsked * 0.76).toFixed(2)}" text-anchor="middle" font-size="${D.fsAsked}" fill="${inkOn(lettered[1] ?? lettered[0], onTown ? fm.asked.onTown : fm.asked.off)}">${esc(at.asked)}</text>` : '') });
      return { box: bx, fig: bx, quad, svg: notePiece({ pre: '', post: ` fill="none" stroke="${INKK}" stroke-width="${D.line}"${at.dashed ? ' stroke-dasharray="1.1 0.7"' : ''}`, hw: (D.line * W) / 2, group: gid, fig: fi, lines: [{ a: Gz(l0, z), za: z, b: Gz(l1, z), zb: z, of: 'dim', label }] })
        + notePiece({ pre: '', post: ` fill="none" stroke="${INKK}" stroke-width="${D.tick}" stroke-linecap="round"`, hw: (D.tick * W) / 2, group: gid, fig: fi, lines: [p0, p1].map((v) => ({ a: Gz([v[0] - tx, v[1] - ty], z), za: z, b: Gz([v[0] + tx, v[1] + ty], z), zb: z, of: 'tick' as const, label })) })
        + `<!--fig:${fi}-->` };
    } };
  };
  const dims: string[] = [], dimN = { setback: 0, separation: 0, raised: 0, lifted: 0, blank: 0, overCut: 0, higher: 0, unseen: 0 }, figQuads: [number, number][][] = [];
  // The separations: the distance to each building that faces it, as the plan page measures it (ADG 3F-1: square to a
  // wall of a tier, to what of the building stands in front of it, in the band of storeys they share), with what is asked of it under its line,
  // dashed where it holds only with one face blank. Z. 2026-12, of the one separation the drawing had, on the side
  // that faced the eye: "is it possible to show somehow in this axonometric view the separation on all sites?". One
  // is drawn at the foot of the tier it is measured from where the eye sees it there (the lowest tier's on the
  // ground). Where a building hides the ground between the two, it is drawn higher, at the first height the eye
  // sees it whole: at the roof of the building it runs to, where that one stands toward the eye and is the lower;
  // else at the tier's cut, level with the floor looked into. Where it stands over the building it runs to, a
  // witness line, dashed, drops from its end to that building's wall, as far as nothing hides it.
  const sepStarts: number[][] = [];
  // (the runs of it the eye sees, each 0.8 mm of the page at least)
  const witnessRuns = (B: XY, from: number, to: number): [number, number][] => {
    const n = Math.max(2, Math.ceil(Math.abs(to - from) / 0.4)), runs: [number, number][] = [];
    let open: number | null = null;
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n, seen = !hiddenAt(B, z + 0.05);
      if (seen && open === null) open = z;
      if ((!seen || i === n) && open !== null) { const end = seen ? z : from + ((to - from) * (i - 1)) / n; if (Math.abs(end - open) * cosE * k >= 0.8) runs.push([open, end]); open = null; }
    }
    return runs;
  };
  const witness = (B: XY, from: number, to: number): string => {
    const runs = witnessRuns(B, from, to);
    for (const [z0, z1] of runs) lineBoxes(S(B, z0), S(B, z1));
    return runs.length ? notePiece({ pre: ' data-exploded-witness="1"', post: ` fill="none" stroke="${fm.witness}" stroke-width="0.13" stroke-dasharray="0.9 0.6"`, hw: (0.13 * (fm.weight ?? 1)) / 2, group: groupN++, lines: runs.map(([z0, z1]) => ({ a: B, za: z0, b: B, zb: z1, of: 'witness' as const })) }) : '';
  };
  // (as on the plan page, a separation that holds and runs on through a nearer building, itself dimensioned, is left
  // off: the nearer one is the one that tells, and two lines over each other read as neither)
  const runsThrough = (g: SeparationReading, q: XY): boolean => {
    const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) || 1, ux = (g.b.x - g.a.x) / len, uy = (g.b.y - g.a.y) / len, t = (q.x - g.a.x) * ux + (q.y - g.a.y) * uy;
    return t > 0 && t < len && Math.abs((q.x - g.a.x) * uy - (q.y - g.a.y) * ux) < EXPLODE_DIM.throughM;
  };
  // (nor one that runs on through that nearer building itself, wherever along its wall the nearer one is dimensioned)
  const throughBuilding = (g: SeparationReading & { index: number }, o: SeparationReading & { index: number }): boolean =>
    o.index !== g.index && lengthInside(g.a, g.b, townScene.neighbours[o.index]?.rings ?? []) >= EXPLODE_DIM.throughM;
  const drawnSeps: (SeparationReading & { index: number })[] = [];
  // Each dimension is first given the place it would take were the lines under its figure no matter: the separations
  // first, then the setbacks, each clear of those placed before it. Then each separation with a line of the town or a
  // tier seen through its figure, or through what is asked under it, is moved where none is, if it has such a place
  // clear of all the others where they are; else it stays. Then all are drawn, in that order: a separation so moved
  // takes no other dimension's place (Maroubra's 15.3 m, moved first as it was placed, took the place of the 6.1 m
  // setback beside it, and the setback was left off).
  type SepPlan = { rd: SeparationReading & { index: number }; on: { lv: (typeof levels)[number]; li: number }; label: string; how: { asked: string; dashed: boolean }; nbH: number; ground: boolean; heights: number[]; whole: boolean; z: number; p: NonNullable<ReturnType<typeof dimAt>>; /** Where it was first placed, where it moved from. */ first?: NonNullable<ReturnType<typeof dimAt>> };
  const sepPlans: SepPlan[] = [];
  type Placed = NonNullable<ReturnType<typeof dimAt>>;
  // (at the first of those heights the line is seen whole at; asked, where its ends and its middle are seen, its figure where it can be set)
  const firstOf = (sp: Pick<SepPlan, 'rd' | 'label' | 'how'>, zs: number[], way: { must?: boolean; clean?: boolean; ends?: boolean; room?: number; knocked?: boolean; free?: NonNullable<Parameters<typeof dimAt>[3]>['free'] }) => { for (const h of zs) { const p = dimAt(sp.rd.a, sp.rd.b, sp.label, { ...sp.how, ...way, z: h }); if (p) return { z: h, p }; } return null; };
  // (the shortest first: it has the least room for its figure, and it is the one that tells)
  for (const rd of [...seps].sort((p, q) => p.distanceM - q.distanceM)) {
    if (sepPlans.length >= EXPLODE_DIM.most || rd.distanceM < 0.5) continue;
    if (rd.status !== 'short' && drawnSeps.some((o) => runsThrough(rd, o.b) || throughBuilding(rd, o))) continue;
    // (the tier it is measured from: the lowest of the band whose plate its point lies on)
    const inBand = levels.map((lv, li) => ({ lv, li })).filter(({ lv }) => lv.tr.from <= rd.band.to && lv.top >= rd.band.from);
    const on = inBand.find(({ lv }) => edgeGap(rd.a, lv.tr.plate) < 0.3) ?? inBand[0];
    if (!on) continue;
    const label = dimWord(rd.distanceM), how = { asked: `min ${fmt(rd.band.between)} m`, dashed: rd.status === 'blank' };
    // (the building it runs to, as high as the town draws it)
    const nbH = ((nb) => (nb?.heightM && nb.heightM > 0 ? nb.heightM : 6.2))(townScene.neighbours[rd.index]);
    // (at its tier's foot; level with that building's roof, where the tier stands on the ground and the roof is under
    // its cut; at its cut; and level with a roof that stands over the cut, where the building hides the line at the
    // cut too: a review found a separation to a block between the eye and the scheme left off whole. A lifted tier's
    // is at the tier, the town's roofs being where they stand, not lifted with it)
    const ground = on.lv.z0 === 0, heights = [on.lv.z0, ...(ground && nbH > 0.3 && nbH < on.lv.zTop - 0.3 ? [nbH] : []), on.lv.zTop, ...(ground && nbH >= on.lv.zTop - 0.3 ? [nbH] : [])];
    // (at the first height its line is seen whole at; else at the first its ends and its middle are seen at, its figure
    // where it can be set)
    const whole = firstOf({ rd, label, how }, heights, {}), plan = whole ?? firstOf({ rd, label, how }, heights, { must: true });
    // (hidden at every height it could be drawn at: the key says it is on the plan page alone)
    if (!plan) { dimN.unseen++; continue; }
    taken.push(plan.p.box);
    drawnSeps.push(rd);
    if (plan.z === 0) sepStarts.push(S(rd.a, 0));
    sepPlans.push({ rd, on, label, how, nbH, ground, heights, whole: !!whole, ...plan });
  }
  // (of every tier that stands on the ground: two buildings side by side have each their own)
  const footRings = grounded.map(({ li }) => ({ env: !!levels[li].fp?.built, li })).map(({ env, li }) => ({ env, rings: env ? levels[li].tr.plate.map(cornersOf).filter((rg) => rg.length >= 3) : feet[li] ?? [] }));
  const enveloped = footRings.some((f) => f.env), dimRings = footRings.flatMap((f) => f.rings), setbackPlans: NonNullable<ReturnType<typeof dimAt>>[] = [];
  // (where along its side each setback could be measured, the point it is measured from first; and, where it is set
  // again below, where it was first placed)
  const setbackAsks: { A: XY; B: XY; m: number }[][] = [], setbackFirst: (NonNullable<ReturnType<typeof dimAt>> | undefined)[] = [];
  for (const { env, rings: ownRings } of footRings) for (const rg of ownRings) {
    let signed = 0;
    for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; signed += u.x * v.y - v.x * u.y; }
    const scr = rg.map((q) => S(q, 0)[0]), leftmost = scr.indexOf(Math.min(...scr)), rightmost = scr.indexOf(Math.max(...scr));
    rg.forEach((u, i) => {
      const j = (i + 1) % rg.length, v = rg[j], ex = v.x - u.x, ey = v.y - u.y, L = Math.hypot(ex, ey);
      if (L < 4 || sepPlans.length + setbackPlans.length >= EXPLODE_DIM.most) return;
      const out2 = { x: (signed > 0 ? ey : -ey) / L, y: (signed > 0 ? -ex : ex) / L }, facing = out2.x * cam.x + out2.y * cam.y > 1e-9;
      const o = (tt: number): XY => ({ x: u.x + (ex / L) * tt, y: u.y + (ey / L) * tt });
      // (square out from a point of the side: to the boundary, unless the scheme's own wing stands in the way)
      const reachTo = (from: XY, rings: XY[][]): number | null => rings.reduce<number | null>((best, ring) => { const got = rayTo(from, out2, ring); return got !== null && (best === null || got < best) ? got : best; }, null);
      const setback = (tt: number): { A: XY; B: XY; m: number } | null => {
        const A = o(tt), m = rayTo(A, out2, s.ring), own = reachTo(A, dimRings);
        return m === null || m < 0.5 || m > EXPLODE_DIM.setbackM || (own !== null && own < m) ? null : { A, B: { x: A.x + out2.x * m, y: A.y + out2.y * m }, m };
      };
      const put = (dm: { A: XY; B: XY; m: number }, all: { A: XY; B: XY; m: number }[]): boolean => {
        const got = dimAt(dm.A, dm.B, dimWord(dm.m));
        if (!got) return false;
        taken.push(got.box);
        setbackPlans.push(got);
        setbackAsks.push([dm, ...all.filter((o) => o !== dm)]);
        return true;
      };
      // (where along the side: its middle first where it is seen; off its end, at the tier's outermost corner, where the tier hides it)
      const tries = facing || env ? [0.5, 0.3, 0.7, 0.15, 0.85].map((f) => f * L) : [];
      if (!facing) { if (i === leftmost || i === rightmost) tries.push(0); if (j === leftmost || j === rightmost) tries.push(L); }
      // (the setback clear of a separation that starts on the ground near it)
      const asks = tries.map(setback).filter((dm): dm is NonNullable<typeof dm> => { const at = dm && S(dm.A, 0); return !!at && !sepStarts.some((sp) => Math.hypot(at[0] - sp[0], at[1] - sp[1]) < 7); });
      for (const dm of asks) if (put(dm, asks)) break;
    });
  }
  // (a separation with a line of the town or a tier seen through its figure or what is asked under it: the first of its
  // heights where its line is seen as it was and they lie clear of every such line, anywhere along it between its
  // ticks; else the height nearest the one it was at where they do, a quarter of a metre at a time up from it to a
  // storey over the highest, on witness lines where it stands over a roof or the tier's cut: the separation is the same
  // at any height, and a dimension is drawn off what it measures where it reads. Never lower than it was: under the
  // tier's cut its end at the tier runs in behind the tier's own wall, and its tick there is hidden. Off the ground
  // where it was off it, so no setback set clear of where it starts is crossed by it. Lidcombe's 7.8 m, at the tier's
  // cut, ran over the roof of the lower building it measures to, and that roof's near edge, behind it, ran up through
  // its figure between the 7 and the 8; an 11.4 m lay along the foot of a wall behind it, the foot under its min 12 m.
  // Where no place between its ticks is clear at any of those heights, past an end of its line, the line run on under
  // them, at the first of them where that is: raised, the roof's edge crosses the line itself nearer its middle, and
  // its figure and what is asked under it do not fit between that edge and either tick (the 7.8 m on the page with
  // the tier taken off, and in a wide face on every page). At each height, along its line, a place with a pixel of
  // white round them in the preview first (EXPLODE_DIM.room), then one clear by a hair. Where none gives them such a
  // place it is set as it was. Where the town's own lines stop short of a figure (Kingfisher's coloured town), a line
  // of the town through its letters is not seen there, and one near enough them is broken beside them: so all that
  // first where none of them comes near enough its figure to be broken round it at all; else it is left where it was
  // if no tier's line is seen through it there and none of the town's is broken beside it; else as above. Set clear
  // by a hair under the kerb of Maroubra Road, the 5.9 m had 8 mm of the kerb broken over it, and an 11.4 m at
  // Lidcombe 5.5 mm of a roof's back edge. And at each step, first where its line, its ticks and its witness lines
  // are whole, clear of every other separation's figure, and its figure takes none of their lines (dimAt, `free`; a
  // setback gives way to it below, where it can); then where all that is so but for a figure over the foot of a
  // witness line, its witness lines running in under it; then, where no place is so, as it was. Maroubra's 15.3 m, moved up its line to the tier's cut, had its lower tick
  // by the m of the 6.1 m setback, and its witness line, from the roof it runs to, under that figure all but whole:
  // the 6.1 m stands past the end of its own line at the corner of that roof, at every height of the 15.3 m)
  // (a separation's witness lines where it is, on the page)
  const witnessOf = (o: SepPlan) => ([[o.rd.b, o.nbH], [o.rd.a, o.on.lv.zTop]] as [XY, number][]).flatMap(([q, from]) => (o.z > from + 0.3 ? witnessRuns(q, from, o.z).map(([z0, z1]): [number[], number[]] => [S(q, z0), S(q, z1)]) : []));
  // (whether a dimension where it is, `p`, and a separation where it is, cross: the one's line, ticks or witness lines run into what the other's figure keeps clear)
  const crosses = (p: Placed, o: SepPlan) => meets(p.off, [...o.p.marks, ...witnessOf(o)]) || meets(o.p.off, p.marks);
  // (where each separation was first placed, and so whether it is to be moved)
  const placedFirst = new Map(sepPlans.map((sp) => [sp, { z: sp.z, p: sp.p }]));
  // (it moved, clear of the other separations where they are, and of the setbacks given)
  const moveSep = (sp: SepPlan, setbacks: Placed[]) => {
    const { z: was, p: p0 } = placedFirst.get(sp)!, own = taken.indexOf(sp.p.box);
    taken.splice(own, 1);
    const hi = Math.max(...sp.heights) + EXPLODE_DIM.overM, off = (zs: number[]) => zs.filter((h) => was === 0 || h > 0);
    const near = Array.from({ length: Math.floor((hi - was) / 0.25 + 1e-9) + 1 }, (_, i) => was + 0.25 * i).filter((h) => !sp.heights.some((g) => Math.abs(g - h) < 1e-6));
    const room = EXPLODE_DIM.room, rest = [...sepPlans.filter((o) => o !== sp).map((o) => o.p), ...setbacks];
    // (the other dimensions where they are: what their figures keep clear, their lines and ticks, and a separation's witness lines)
    const free = { off: rest.flatMap((o) => o.off), marks: [...rest.flatMap((o) => o.marks), ...sepPlans.filter((o) => o !== sp).flatMap(witnessOf)], witness: [{ q: sp.rd.b, from: sp.nbH }, { q: sp.rd.a, from: sp.on.lv.zTop }] };
    const cleanAt = (knocked: boolean, kept: 'whole' | 'loose' | null) => { const way = { clean: true, room, knocked, ...(kept ? { free: { ...free, loose: kept === 'loose' } } : {}) };
      return firstOf(sp, off(sp.heights), way) ?? firstOf(sp, near, way)
        ?? (sp.whole ? null : firstOf(sp, off(sp.heights), { ...way, must: true }) ?? firstOf(sp, near, { ...way, must: true }))
        ?? firstOf(sp, off(sp.heights), { ...way, ends: true }) ?? firstOf(sp, near, { ...way, ends: true }); };
    const clean = (knocks ? cleanAt(true, 'whole') : null) ?? (knocks && !p0.marred ? null : cleanAt(false, 'whole')
      ?? (knocks ? cleanAt(true, 'loose') : null) ?? cleanAt(false, 'loose') ?? (knocks ? cleanAt(true, null) : null) ?? cleanAt(false, null));
    Object.assign(sp, clean ? { first: p0, ...clean } : { first: undefined, z: was, p: p0 });
    taken.splice(own, 0, sp.p.box);
  };
  for (const sp of sepPlans) if (sp.p.lined) moveSep(sp, []);
  // (then a setback whose figure takes a line, a tick or a witness line of a separation where that now stands, or whose
  // own line or ticks run into what a separation's figure keeps clear: set again where neither is and it is so clear
  // of the other setbacks, from the point it was measured from, then from the others along its side in their order;
  // else where it was, and the separations it crosses moved again, clear of every setback where it stands. Maroubra's
  // 6.1 m, its figure past the end of its line at the corner of the roof the 15.3 m runs to, stood over the foot of the
  // 15.3 m's witness line once the 15.3 m moved up its line clear of the town's lines: its witness line was all but
  // cut away, and its tick cut short by the m. Its line too short for its figure, and its figure past its other end
  // behind the scheme, the 6.1 m has no other place)
  const stuck: Placed[] = [];
  setbackPlans.forEach((p, i) => {
    if (!sepPlans.some((o) => crosses(p, o))) return;
    const others = setbackPlans.filter((_, j) => j !== i), own = taken.indexOf(p.box), sepsOff = sepPlans.flatMap((o) => o.p.off), sepsMarks = [...sepPlans.flatMap((o) => o.p.marks), ...sepPlans.flatMap(witnessOf)];
    taken.splice(own, 1);
    const free = { off: [...sepsOff, ...others.flatMap((o) => o.off)], marks: [...sepsMarks, ...others.flatMap((o) => o.marks)], witness: [] };
    const got = setbackAsks[i].reduce<ReturnType<typeof dimAt>>((g, dm) => g ?? dimAt(dm.A, dm.B, dimWord(dm.m), { free }), null);
    if (got) { setbackFirst[i] = p; setbackPlans[i] = got; } else stuck.push(p);
    taken.splice(own, 0, setbackPlans[i].box);
  });
  for (const sp of sepPlans) if (placedFirst.get(sp)!.p.lined && stuck.some((p) => crosses(p, sp))) moveSep(sp, setbackPlans);
  for (const { rd, on, nbH, ground, z, p, first } of sepPlans) {
    // (moved: the town laid out round where it was first placed, and left off where it is set now)
    first?.ground(keepClear);
    const got = p.draw(first ? leaveOff : keepClear);
    figQuads.push(got.quad);
    dimN.separation++;
    if (rd.status === 'blank') dimN.blank++;
    const raised = z > on.lv.z0 + 0.01, overCut = z > on.lv.zTop + 0.3;
    if (raised) dimN.raised++;
    if (overCut) dimN.overCut++;
    // (over both the roof it runs to and the tier's cut, a dashed line down to each: set so only where a line of the
    // drawing runs through its figure at both, and the key says so)
    if (overCut && z > nbH + 0.3) dimN.higher++;
    if (!ground) dimN.lifted++;
    // (drawn at the cut from a loggia, whose balustrade stops under it: a short dashed line down to the balustrade,
    // as one drops to the building at its other end. A review found its tick in the air over the corner)
    const atOpen = z === on.lv.zTop && (openRuns[on.li] ?? []).some((rn) => edgeGap(rd.a, [[rn.a, rn.b]]) < 0.3);
    dims.push(`<g data-exploded-dim="separation"${raised ? ' data-exploded-raised="1"' : ''}${ground ? '' : ' data-exploded-lifted="1"'} data-separation="${rd.status}">${z > nbH + 0.3 ? witness(rd.b, nbH, z) : ''}${overCut ? witness(rd.a, on.lv.zTop, z) : ''}${atOpen ? notePiece({ pre: ' data-exploded-foot="1"', post: ` fill="none" stroke="${fm.witness}" stroke-width="0.13" stroke-dasharray="0.9 0.6"`, hw: (0.13 * (fm.weight ?? 1)) / 2, group: groupN++, own: on.li, lines: [{ a: rd.a, za: on.lv.zF + BALUSTRADE_M, b: rd.a, zb: z, of: 'foot' }] }) : ''}${got.svg}</g>`);
  }
  for (const [i, p] of setbackPlans.entries()) {
    // (set again: the town laid out round where it was first placed, and left off where it is set now, as for a separation moved)
    setbackFirst[i]?.ground(keepClear);
    const got = p.draw(setbackFirst[i] ? leaveOff : keepClear);
    figQuads.push(got.quad);
    dimN.setback++;
    dims.push(`<g data-exploded-dim="setback">${got.svg}</g>`);
  }
  // (the lift lines first of what is drawn over the drawing, under the dimensions, as they were under them when drawn with their tiers)
  const liftNotes = lifts.map((lf) => notePiece({ pre: ' data-exploded-lift="1"', post: ` fill="none" stroke="${fm.faint}" stroke-width="0.14" stroke-dasharray="0.9,0.7"`, hw: (0.14 * (fm.weight ?? 1)) / 2, group: groupN++, lines: [{ a: lf.q, za: lf.z0, b: lf.q, zb: lf.z1, of: 'lift' }] })).join('');
  const notesAt = out.length;
  out.push(envNotes.join('') + liftNotes + (dims.length ? `<g data-exploded-dims="1">${dims.join('')}</g>` : ''));
  // the tiers' numbers, now: each on its tier, clear of the dimensions
  // (nor does one cover a corner of the site the eye sees: the boundary is read at its corners)
  const siteCorners = s.ring.filter((q) => !hiddenAt(q, 0.05)).map((q) => S(q, 0)).filter(onPage).map((v): [number, number, number, number] => [v[0] - 1.2, v[1] - 1.2, v[0] + 1.2, v[1] + 1.2]);
  for (const ask of badgeAsks) setBadge(ask, [...taken, ...dimLines, ...liftBoxes, ...siteCorners]);
  taken.push(...badgeBoxes);
  // The street names, on the ground: each along its street's longest run round the site, where no tier hides it and
  // nothing is written.
  const streets: string[] = [];
  if (letters) {
    // (the booklet's: the same names at the same places as on its massing pages, the ground under them left clear as there)
    streets.push(...namesHere.map((st) => streetNameSvg(st.matrix, st.label, fm.street)));
    leaveOff.push(...letters.clear);
  } else if (context) {
    const FSN = STREET_NAME_FS, runs = new Map<string, { pts: XY[]; len: number }[]>();
    const lenOf = (pts: XY[]) => pts.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
    for (const rd of b.roads) {
      if (!rd.name || rd.tunnel) continue;
      for (const pts of inView(local(rd.coords)).map((pc) => pc.map(G))) runs.set(rd.name, [...(runs.get(rd.name) ?? []), { pts, len: lenOf(pts) }]);
    }
    // (each piece of a street that is in view, the longest first: its name goes on the first that takes it. A review
    // found a street the site fronts unnamed, its longest piece behind the town's buildings and a shorter one clear)
    for (const [name, pieces] of runs) piece: for (const run of pieces.sort((p, q) => q.len - p.len)) {
      const label = shortStreetName(name).toUpperCase(), tw = label.length * (FSN * 0.62 + 0.4) + 1;
      const along = (dd: number): XY => {
        let left = Math.max(0, Math.min(run.len, dd));
        for (let i = 1; i < run.pts.length; i++) { const a = run.pts[i - 1], c = run.pts[i], l = Math.hypot(c.x - a.x, c.y - a.y); if (left <= l || i === run.pts.length - 1) return { x: a.x + ((c.x - a.x) * left) / (l || 1), y: a.y + ((c.y - a.y) * left) / (l || 1) }; left -= l; }
        return run.pts[0];
      };
      // (a name takes the same run of its street however the street is turned: it lies on the ground)
      const half = (tw / Math.sqrt(sinE) / k) / 2;
      for (const f of [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86]) {
        const at = f * run.len;
        if (at - half < 0 || at + half > run.len) continue;
        const ends = [along(at - half), along(at), along(at + half)], from = along(at - 1), to = along(at + 1);
        if (Math.hypot(to.x - from.x, to.y - from.y) < 1e-6 || ends.some(hidden) || ends.some((q) => inRing(q, s.ring))) continue;
        const put = laid(lying({ x: to.x - from.x, y: to.y - from.y }), S(ends[1], 0), -tw / 2, tw / 2, -FSN * 0.6, FSN * 0.6), bx = put.box;
        if (!clearOf(bx) || !onPage([bx[0], bx[1]]) || !onPage([bx[2], bx[3]])) continue;
        taken.push(bx);
        clearAlong(ends[0], ends[2], 0);
        streets.push(streetNameSvg(put.matrix, label, fm.street));
        break piece;
      }
    }
  }
  // (each with what it occupies, its feet or its plate up to its top: for a check of what stands in front, audit.ts)
  const townOrd: Ordered[] = [];
  out[groundAt] = groundSvg(streets.join(''), levels.map((lv, li) => ({ at: middleOf(tierRings(li).flat()), svg: tierSvg[li], solid: { rings: tierRings(li), z0: lv.z0, z1: lv.zTop }, penMm: fm.massings ? Math.max(0.3, TIER_W) : 0.3, tier: li })), townOrd);
  // What is drawn over the drawing, now the town is: each line broken short of the figures it would run through, and
  // cut where what stands in the town, or a tier, is nearer the eye than it is (a line down into a floor looked into
  // not by its own tier); the figures in their places, whole.
  {
    const ord = townOrd[townOrd.length - 1], quads = figs.map((f) => f.quad);
    const lines: (NoteLine & { piece: number; own?: number; of: FloorLine['of']; label?: string })[] = [];
    pieces.forEach((pc, pi) => {
      for (const ln of pc.lines) {
        const P0 = S(ln.a, ln.za), P1 = S(ln.b, ln.zb), others = quads.filter((_, fi) => fi !== pc.fig);
        const runs = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) < 1e-6 ? [] : clearRuns(P0, P1, (v) => others.some((q) => inQuad(v, q)), 0.15);
        for (const [t0, t1] of runs) lines.push({ a: { x: ln.a.x + (ln.b.x - ln.a.x) * t0, y: ln.a.y + (ln.b.y - ln.a.y) * t0 }, za: ln.za + (ln.zb - ln.za) * t0, b: { x: ln.a.x + (ln.b.x - ln.a.x) * t1, y: ln.a.y + (ln.b.y - ln.a.y) * t1 }, zb: ln.za + (ln.zb - ln.za) * t1,
          hw: pc.hw, group: pc.group, piece: pi, of: ln.of, ...(ln.label ? { label: ln.label } : {}), ...(pc.own != null ? { own: pc.own } : {}) });
      }
    });
    const clips = floorNoteCuts(lines, ord, { d, r, sinE, cosE, k, ox, oy });
    const defs: string[] = [];
    const pieceSvg = (pi: number): string => {
      const own = lines.filter((ln) => ln.piece === pi), pc = pieces[pi], clip = clips.get(pi), cid = `axo-cut-${id}-notes-${pi}`;
      const cap = /stroke-linecap="(round|square)"/.exec(pc.post)?.[1] as 'round' | 'square' | undefined;
      for (const ln of own) FP?.notes.push({ kind: 'line', of: ln.of, ...(ln.label ? { label: ln.label } : {}), a: ln.a, za: ln.za, b: ln.b, zb: ln.zb, hw: ln.hw, piece: pi, group: pc.group, ...(ln.own != null ? { own: ln.own } : {}), ...(clip ? { clip } : {}), ...(cap ? { cap } : {}) });
      if (!own.length) return '';
      if (clip) defs.push(`<clipPath id="${cid}"><path clip-rule="evenodd" d="${clip}"/></clipPath>`);
      return `<path${pc.pre} d="${own.map((ln) => `M${pt(ln.a, ln.za)}L${pt(ln.b, ln.zb)}`).join('')}"${pc.post}${clip ? ` clip-path="url(#${cid})"` : ''}/>`;
    };
    const drawn = out[notesAt].replace(/<!--(note|fig):(\d+)-->/g, (_m, what: string, n: string) => {
      if (what === 'note') return pieceSvg(Number(n));
      const f = figs[Number(n)];
      FP?.notes.push({ kind: 'figure', label: f.label, z: f.z, fig: f.fig });
      return f.svg;
    });
    out[notesAt] = (defs.length ? `<defs>${defs.join('')}</defs>` : '') + drawn;
  }
  if (FP && sink) {
    Object.assign(FP, { k, ox, oy, weight: fm.weight ?? 1, clipFailures: clipFailures() - failed0, refused: refusedShapes() - refused0 });
    sink.floors.push(FP);
  }
  // (Kingfisher's coloured town, in its own manner: its firm lines, each building's in its zone's colour, stop short of
  // a dimension's figure where they would run through it, as the storeys' rules do. A review found a roof's coloured
  // edge between the digits of a separation, where today's town had a faint dotted grey edge on a grey wall)
  if (knocks) out[groundAt] = linesClearOf(out[groundAt], figQuads);
  // (a unit's plan, in its own metres: its furniture, its fixtures and joinery, its doors and windows, its walls; a
  // line as fine on the page as the drawing's scale leaves it)
  const fine = (mm: number) => (mm / k).toFixed(4);
  const symbols = [...used].map((uid) => { const on = unitFloor(libUnits.get(uid)!); return `<g id="${sym(uid)}" data-unit-symbol="${tk(uid)}"><path d="${on.rest}" fill="none" stroke="${fm.floorLine.rest}" stroke-width="${fine(0.045)}"/><path d="${on.lines}" fill="none" stroke="${fm.floorLine.lines}" stroke-width="${fine(0.06)}"/></g>`; }).join('')
    + [...stood.values()].map((sd) => `<g id="${sd.ref}" data-unit-solid="${tk(sd.uid)}">${sd.svg}</g>`).join('');
  // (a wall's storey rules stop short of a figure that lies on the wall, as a lift line does: a figure is its letters
  // alone, with no halo to keep a line off them. Short of its letters as they lie, a little wider: by the box of the
  // page a slanting figure takes, a rule was broken a hand's width from it)
  // (A wall's hatch, where the tiers are drawn as the massings draw theirs, the same: each of its lines stops short
  // of the figure.)
  const clearOfFigures = (h: string) => h.replace(/<path data-exploded-(rule|hatch)="1" d="([^"]*)"/g, (_m, what: string, d: string) =>
    `<path data-exploded-${what}="1" d="${d.replace(/M(-?[\d.]+),(-?[\d.]+)L(-?[\d.]+),(-?[\d.]+)/g, (_l, x0: string, y0: string, x1: string, y1: string) => {
      const p0 = [Number(x0), Number(y0)], p1 = [Number(x1), Number(y1)];
      return clearRuns(p0, p1, (v) => figQuads.some((q) => inQuad(v, q))).map(([t0, t1]) => `M${[0, 1].map((i) => (p0[i] + (p1[i] - p0[i]) * t0).toFixed(2)).join(',')}L${[0, 1].map((i) => (p0[i] + (p1[i] - p0[i]) * t1).toFixed(2)).join(',')}`).join('');
    })}"`);
  // (the tiers' numbers last, each on its white disc)
  return { svg: weighed(`<g data-exploded="1">${symbols ? `<defs>${symbols}</defs>` : ''}${clearOfFigures(out.join(''))}${badges.join('')}</g>`, fm.weight), scale, context, dims: { ...dimN, enveloped }, openings, apart: levels.some((lv) => lv.z0 > 0), unrecorded: townBlocks.some((bk) => bk.unrecorded) };
}
/**
 * The cuts of the lines the floors page draws over its town (explodedFloors), against the town's order as it is drawn
 * (`ord`, occlusion.ts): for each piece some of whose lines something of the town or a tier stands before, its clip
 * on the page, millimetres (`at`, the page's camera and fit: a point (p, z) at (ox + p·r k, oy − (p·d sinE + z cosE) k)),
 * each line read every 0.1 mm along it. A line drawn on a tier of its own (`own`, a foot line down into a floor looked
 * into) is not hidden by that tier. A check (test/overlap) makes them again so.
 */
/** A tick's end read this many of its pen's half widths nearer the eye; the walls it lies on found this far round it (metres). */
const TICK_END = { eyePens: 3, roundM: 0.1 };
export function floorNoteCuts(lines0: (NoteLine & { piece: number; own?: number; of?: string })[], ord: Ordered | undefined, at: { d: XY; r: XY; sinE: number; cosE: number; k: number; ox: number; oy: number }): Map<number, string> {
  if (!ord) return new Map();
  const { d, r, sinE, cosE, k, ox, oy } = at, ownOf = (li: number) => ord.tags.indexOf(`tier${li}`);
  const toPaper = (p: XY, z: number): [number, number] => [ox + (p.x * r.x + p.y * r.y) * k, oy - ((p.x * d.x + p.y * d.y) * sinE + z * cosE) * k];
  const fromPaper = (v: [number, number], z: number): XY => { const a = (v[0] - ox) / k, t = -((v[1] - oy) / k + z * cosE) / sinE; return { x: r.x * a + d.x * t, y: r.y * a + d.y * t }; };
  const skipOf = (ln: { own?: number }) => new Set(ln.own != null ? [ownOf(ln.own)] : []);
  // A dimension's tick is a mark on the end it measures to: where the end is seen, it is drawn whole over the wall the
  // end lies on, though half of it runs into that wall (cut there, a tick at a wall's foot or on its face was left a
  // half), and cut where anything else stands in front of it; where the end is hidden, cut as any line is. The end is
  // read a few pen widths nearer the eye than it is, off the face it lies on, so that face does not hide it and what
  // truly stands in front of it still does; the walls it lies on are what stands nearer the eye than the ground a
  // little round it, at its height.
  const lines = lines0.map((ln) => {
    // (an envelope's faint line is drawn under the dimensions and cuts none of them where it crosses them in front)
    if (ln.of === 'envelope') return { ...ln, under: true, skip: skipOf(ln) };
    if (ln.of !== 'tick') return { ...ln, skip: skipOf(ln) };
    const t = (TICK_END.eyePens * ln.hw) / k, c = { x: (ln.a.x + ln.b.x) / 2, y: (ln.a.y + ln.b.y) / 2 }, z = (ln.za + ln.zb) / 2;
    if (ord.hides({ x: c.x - d.x * t * cosE, y: c.y - d.y * t * cosE }, z + t * sinE, skipOf(ln))) return { ...ln, skip: skipOf(ln) };
    const on = skipOf(ln);
    for (let i = 0; i < 8; i++) for (const j of ord.covers({ x: c.x + Math.cos((i * Math.PI) / 4) * TICK_END.roundM, y: c.y + Math.sin((i * Math.PI) / 4) * TICK_END.roundM }, z)) on.add(j);
    return { ...ln, skip: on };
  });
  return pieceCuts((p, z, i, q) => (q ? ord.hidesBeside(p, z, q, lines[i].skip) : ord.hides(p, z, lines[i].skip)), lines, toPaper, 0.1, fromPaper);
}
/**
 * The floors drawing as a style draws it where it has no manner of its own (render/floorManner.ts): black line, white
 * walls under black cut tops, each floor the tint of its bedrooms (Heron's a grey, Flamingo's its kind's floor colour),
 * what stands on it white (Canary's in its kind's colour, here alone: its own manner has it white, the seats red),
 * the town the white model's in the solar views' grey (Heron's its line model's white).
 */
const plainManner = (): FloorManner => {
  const look = deckLook().id, BED = bedInks();
  return {
    id: 'plain', ink: '#111111', edge: '#111111', sym: '#111111', cut: '#111111', cutEdge: '#111111',
    outer: { lit: '#ffffff', shade: '#ececec' }, inner: { lit: '#e4e4e4', shade: '#ffffff' }, ledge: '#ffffff', glass: GLASS_INK,
    rule: '#9a9a9a', plate: '#ffffff', core: '#ffffff', faint: '#8a8a8a', witness: '#6f6f6f', asked: { onTown: '#333333', off: '#6f6f6f' }, street: '#8a8a8a',
    floorLine: { rest: '#8a8a8a', lines: '#3a3a3a' },
    // (an apartment's ground the colour of its bedrooms, let down so its linework reads over it; a slot's in full, and
    // Flamingo's, a floor's colour as it is: its sketches, its key and its table's chips are one colour to a kind)
    ground: (u, slot) => ({ fill: slot || look === 'flamingo' ? BED[u] : look === 'heron' ? HERON_GROUND[u] : tint(BED[u], 0.5) }),
    stand: (u) => (look === 'canary' ? { ...UNIT_INKS, block: BED[u], blockShade: shadeHex(BED[u], CANARY_STOOD.shade), mark: '#111111' } : undefined),
    town: look === 'heron' ? {} : { fill: SOLAR_TOWN },
    roof: { fill: (use, own) => (use === 'residential' ? tint(siteShade(), 0.5) : own), edge: BUILT_LINE.ink, w: 0.4, plate: '#f0f0f0' },
    words: { cut: 'black', plate: 'white', town: look === 'heron' ? 'white' : 'grey', unrecorded: 'dashed', stood: look === 'canary' ? 'in the apartment colour' : 'white' },
  };
};
/**
 * The manner a style's floors drawing is in. Z. 2026-12 had four drawn and set side by side ("draw them all and then
 * lets compare them"), then gave each style one in its own colours (render/floorManner.ts): Flamingo the paint,
 * Kingfisher the line, Canary the print in black. Heron's floors are drawn as the style draws them (`plain`).
 * FEASIBILITY_FLOORS_MANNER names another for a run, the four references among them, or `plain`; a name that is no
 * manner's leaves the style's own.
 */
const FLOOR_MANNER_OF: Partial<Record<string, FloorMannerId>> = { flamingo: 'flamingo', kingfisher: 'kingfisher', canary: 'canary' };
/**
 * `svg` with every line `k` times as wide as drawn, and every dash and gap of a dashed or dotted line with it (a
 * manner's `weight`); a dot drawn as a line of no length grows with its line.
 */
const weighed = (svg: string, k: number | undefined): string => (!k || k === 1 ? svg
  : svg.replace(/ stroke-(width|dasharray)="([^"]+)"/g, (all, a: string, v: string) => (v === 'none' ? all : ` stroke-${a}="${v.trim().split(/[\s,]+/).map((n) => String(+(Number(n) * k).toFixed(4))).join(',')}"`)));
/** A manner is the exploded isometric's: floors drawn as flat plans keep the style's own inks, on the page and in its key. */
const floorsManner = (): FloorManner => {
  if (floorsDrawnAs() === 'flat') return plainManner();
  const asked = process.env.FEASIBILITY_FLOORS_MANNER;
  const fm = asked === 'plain' ? plainManner() : floorMannerNamed(asked) ?? floorMannerNamed(FLOOR_MANNER_OF[deckLook().id]) ?? plainManner();
  if (fm.id === 'flamingo' && flamingoMix()) return asMassingsManner(fm);
  return fm.id === 'canary' && deckLook().id === 'canary' && colourModel() ? asShadedManner(fm) : fm;
};
/** The style's own floors manner, whatever manner its floors are asked in and however they are drawn: a booklet's massing pages write their streets' names and north point in its inks, as its floors pages do where none is asked. */
const styleManner = (): FloorManner => {
  const fm = floorMannerNamed(FLOOR_MANNER_OF[deckLook().id]) ?? plainManner();
  return fm.id === 'flamingo' && flamingoMix() ? asMassingsManner(fm) : fm;
};
/**
 * Flamingo's floors manner in its feasibility's mix (flamingoMix), coloured as its massing pages are (`massings`): a
 * tier's walls in its use's massing colour, the wall turned from the light its second colour, lit as the massings
 * light what is built (explodedFloors, outerOf), its top in its use's colour as theirs is; its town the mix's grey in
 * the gold, in the massings' two-colour model on their ground; every line the manner drew in its navy, the drawing's
 * and its key's, in the mix's dark line (MIX_LINE), what stands in an apartment outlined in it too. Its floors, their
 * furniture, its figures and its marks are the manner's own, so the plans read as they did. (`outer`, the apartments'
 * pair: what the key draws an outer wall and its openings in, an apartment's being the floor that is looked into.
 * `asked`, what is asked under a separation's figure: in the figures' own ink wherever it lies, as the manner writes it
 * over a building of the town. Its softer grey is nearly as dark as the deep red, 1.3 to 1 against it, and did not
 * read over a wall turned from the light, Maroubra's "min 12 m" under its 15.3 m; the figures' ink is 2.2 to 1.
 * `onDark`, a figure or what is asked under it where it lies whole on such a wall: white, 4.8 to 1 on the deep red.)
 */
const asMassingsManner = (fm: FloorManner): FloorManner => {
  const L = MIX_LINE.ink, wall = massFill('residential');
  return {
    ...fm, edge: L, cutEdge: L, key: L, massings: true,
    outer: { lit: wall, shade: duoOf(wall) },
    asked: { ...fm.asked, off: fm.asked.onTown },
    onDark: '#ffffff',
    stand: (u) => { const st = fm.stand(u); return st && { ...st, line: L }; },
    roof: { ...fm.roof, fill: (use) => massFill(use as Use), edge: L },
    words: { ...fm.words, ...mixTownWords() },
  };
};
/**
 * Canary's floors manner in its own deck, where its massings are in colour: its tiers in the colours its massing pages
 * draw the scheme in (Z. 2026-12, marked on a tier's outer wall under the cut, white and grey then: "this should be
 * yellow too. or just have some colour - ideally the same as on volume sketches"). A tier's walls in its use's
 * massing colour by the wall rule its massing's prism carries (massWalls: the walls were the colour shaded toward
 * black at first, an olive; Z., "that yellow on sides is too dark, too mustard please explore different options"),
 * each as far turned from the reader's light as it stands, the wall turned from it hatched fine as the massing's is,
 * its storeys ruled in the rule's line (`shaded`: explodedFloors, outerOf, ruleOf, hatchOf);
 * the top of a tier that is not looked into, and of a floor's bay no apartment takes, the colour itself, as their
 * roofs are. The line stays the manner's black, and the cut top of a wall with it, so a two-bedroom's gold floor is
 * kept apart from the building's yellow by a black wall. (`outer`, the pair a home's tier has full to the light and
 * full from it: what the key draws an outer wall and its openings in, an apartment's being the floor that is looked
 * into. `inner`, the skin's faces seen from within, behind what stands on a floor: pale cuts of the colour
 * (SHADED_WITHIN), so the furniture stays the strongest thing before them. `ledge`, the top of a sill and of a
 * balustrade: the colour, as a roof's. `asked`, what is asked under a separation's figure: in the figures' own black
 * wherever it lies, as the manner writes it over a building of the town: its grey reads 4.2 to 1 on a wall turned
 * from the light, black 14.5 to 1.) Drawn for another style that asks for it by name, or where the massings are the
 * white model, the manner keeps its white and grey tiers.
 */
const SHADED_WITHIN = { lit: 0.7, shade: 0.35 };
const asShadedManner = (fm: FloorManner): FloorManner => {
  const wall = massFill('residential'), W = massWalls('residential');
  return {
    ...fm, shaded: true,
    outer: { lit: ruledWall(W, wall, 1).fill, shade: ruledWall(W, wall, -1).fill },
    inner: { lit: tint(wall, SHADED_WITHIN.lit), shade: tint(wall, SHADED_WITHIN.shade) },
    ledge: wall,
    asked: { ...fm.asked, off: fm.asked.onTown },
    roof: { ...fm.roof, fill: (use) => massFill(use as Use), plate: wall },
  };
};
/**
 * The massings' hatch of a wall turned from the light, over a face of the page (its corners, a convex one): lines
 * rising to the right at 45° on one grid across the page, `pitch` apart, each cut to the face; a path's `d`. (The
 * massings clip theirs to the face: axonometric.ts. A floors drawing cuts each line to it, so that a line can stop
 * short of a figure that lies on the wall: explodedFloors, clearOfFigures.)
 */
const faceHatch = (face: [number, number][], pitch: number): string => {
  const step = pitch * Math.SQRT2, cs = face.map((q) => q[0] + q[1]), d: string[] = [];
  for (let c = Math.ceil(Math.min(...cs) / step) * step; c <= Math.max(...cs); c += step) {
    // (where the line x + y = c crosses the face's edges: it runs between the first and the last of them)
    const xs: number[] = [];
    face.forEach((a, i) => { const b = face[(i + 1) % face.length], ca = a[0] + a[1] - c, cb = b[0] + b[1] - c; if ((ca > 0) !== (cb > 0)) xs.push(a[0] + ((b[0] - a[0]) * ca) / (ca - cb)); });
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (xs.length >= 2 && x1 - x0 > 0.05) d.push(`M${x0.toFixed(2)},${(c - x0).toFixed(2)}L${x1.toFixed(2)},${(c - x1).toFixed(2)}`);
  }
  return d.join('');
};
/**
 * A kind's swatch where its floors are looked into, in a box x, y, w, h: its floor's ground and, on it, a block of
 * what tells the kind: the colour of what stands on it where that has one of its kind's (Canary's floors drawn in no
 * manner, a manner's), or the ink its kind is drawn in where its ground is white (the line it stands in). Where what
 * stands is white on a floor that is not (Canary's own floors), the floor alone tells the kind and no block is
 * drawn. A floor with a texture shows it, at the drawing's pitch. `slot`: of a floor drawn as slots, where nothing
 * stands.
 */
const bedSwatch = (u: UnitKind, x: number, y: number, w: number, h: number, pen: number, attr: string, slot = false): string => {
  const fm = floorsManner(), stood = slot ? undefined : fm.stand(u), ground = fm.ground(u, slot), ink = fm.edge === 'none' ? 'none' : fm.key ?? '#111111';
  const block = stood && stood.block !== '#ffffff' ? { fill: stood.block, ink } : stood?.blockLine ? { fill: ground.fill, ink: stood.blockLine } : null;
  return `<rect ${attr} x="${x}" y="${y}" width="${w}" height="${h}" fill="${ground.fill}" stroke="${ink}" stroke-width="${pen}"/>`
    + (ground.texture ? groundTexture([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], (gx, gy) => [gx, gy], ground.texture, 1) : '')
    + (block ? `<rect data-bed-stood="${u}" x="${+(x + w * 0.3).toFixed(2)}" y="${+(y + h * 0.28).toFixed(2)}" width="${+(w * 0.4).toFixed(2)}" height="${+(h * 0.44).toFixed(2)}" fill="${block.fill}" stroke="${block.ink}" stroke-width="${+(pen * 0.6).toFixed(3)}"/>` : '');
};
/** Heron's, a line model with no colour: greys a step apart, the lightest clear of the corridor's white (let down by half, its kinds were three greys too near to tell). */
const HERON_GROUND: Record<UnitKind, string> = { studio: '#efefef', one: '#e0e0e0', two: '#c6c6c6', three: '#a6a6a6', four: '#8c8c8c' };
/** A floor's size as a line writes it: its plate's, or, where it is built on part of its plate, the part's. */
const floorSize = (bb: FloorBar, fp: FloorPlan): string => {
  if (!fp.built) return `${fmt(Math.round(bb.L))} × ${fmt(Math.round(bb.D))} m`;
  const xs = fp.built.map((q) => q[0]), ys = fp.built.map((q) => q[1]);
  return `${fmt(Math.round(Math.max(...xs) - Math.min(...xs)))} × ${fmt(Math.round(Math.max(...ys) - Math.min(...ys)))} m`;
};
/** What a floor holds, as a line writes it: about so many where it is a diagram of the study's count; the count its plan holds where it is planned from the library, and the study's beside it where the two differ. */
const floorCount = (fp: FloorPlan, tail = ' apartments a floor'): string => (fp.types
  ? `${fp.n}${tail}${fp.asked !== undefined && fp.asked !== fp.n ? ` (study ≈ ${fp.asked})` : ''}` : `about ${fp.n}${tail}`);

/** A tier of a scheme that is one bar: the least rectangle round its plate (its length, its depth, the way its long axis runs and its corner, local metres), its storeys and the apartments the study gives it a floor. */
interface FloorBar { tier: number; L: number; D: number; ang: number; o: XY; from: number; to: number; units: number; axisNS: boolean; mix: Record<UnitKind, number>; sizes: Record<UnitKind, number>;
  /** The storeys of the tier the study builds in part only, where its floor space runs out part way up: the typical floor is not theirs. */
  partial?: number[];
  /** The share of its plate the study builds on a typical floor, where that is less than the whole of it. */
  built?: number;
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
/**
 * The largest rectangle inside a plate, its sides along and across `ang`: its corner (u0, v0) in that frame and its
 * length and depth, `L` the longer. Read on a grid of half a metre: each row's runs of cells inside, the largest
 * rectangle under each row's histogram.
 */
function innerRect(rg: XY[], ang: number): { u0: number; v0: number; L: number; D: number } | null {
  const cs = Math.cos(ang), sn = Math.sin(ang), q = rg.map((v) => ({ x: v.x * cs + v.y * sn, y: -v.x * sn + v.y * cs }));
  const u0 = Math.min(...q.map((v) => v.x)), v0 = Math.min(...q.map((v) => v.y)), STEP = 0.5;
  const nu = Math.ceil((Math.max(...q.map((v) => v.x)) - u0) / STEP), nv = Math.ceil((Math.max(...q.map((v) => v.y)) - v0) / STEP);
  if (nu < 2 || nv < 2 || nu * nv > 400_000) return null;
  const h = new Array<number>(nu).fill(0);
  let best: { a: number; i0: number; i1: number; j: number; hh: number } | null = null;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      // (a cell is inside where its four corners are: the rectangle stays within the outline)
      const x0 = u0 + i * STEP, y0 = v0 + j * STEP;
      const ok = [[x0, y0], [x0 + STEP, y0], [x0, y0 + STEP], [x0 + STEP, y0 + STEP]].every(([x, yy]) => inRing({ x: x + (x === x0 ? 1e-6 : -1e-6), y: yy + (yy === y0 ? 1e-6 : -1e-6) }, q));
      h[i] = ok ? h[i] + 1 : 0;
    }
    const st: number[] = [];
    for (let i = 0; i <= nu; i++) {
      const hi = i < nu ? h[i] : 0;
      while (st.length && h[st[st.length - 1]] >= hi) {
        const k = st.pop()!, left = st.length ? st[st.length - 1] + 1 : 0, a = h[k] * (i - left);
        if (h[k] && (!best || a > best.a)) best = { a, i0: left, i1: i, j, hh: h[k] };
      }
      st.push(i);
    }
  }
  if (!best) return null;
  const w = (best.i1 - best.i0) * STEP, d = best.hh * STEP, ru = u0 + best.i0 * STEP, rv = v0 + (best.j + 1 - best.hh) * STEP;
  // (its length along the longer side: turned a quarter where it is deeper than long)
  if (w >= d) return { u0: ru, v0: rv, L: w, D: d };
  return null;
}
/** The tiers of a scheme whose plate is one bar: those a typical floor can be sketched for. */
function floorBars(y: FeasibilityResult): FloorBar[] {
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
    // (a typical floor is a whole floor of the tier: the study fills floors from the ground up, and where the floor
    // space runs out part way up a tier its top storey is built in part, which is no floor to plan the others by)
    const fl = y.floors.filter((f) => f.tier === ti && f.storey <= top);
    const gfa = fl.reduce((most, f) => Math.max(most, f.gfa), 0);
    if (!gfa) return;
    const partial = fl.filter((f) => f.gfa < 0.9 * gfa).map((f) => f.storey);
    // (and how much of the plate that floor is built on: an envelope's floor space is spread over every storey of it, each a share of its plate)
    const share = t.plateSqm > 0 ? Math.min(1, fl.reduce((most, f) => Math.max(most, f.gba), 0) / t.plateSqm) : 1;
    const more = { ...(partial.length ? { partial } : {}), ...(share < 0.97 ? { built: share } : {}) };
    // (no bar: an L of two wings, or a plate no typical floor is sketched for)
    if (ringArea(rg) < 0.9 * best.L * best.D) {
      const ell = ellOf(rg, best.ang);
      if (ell) { bars.push({ tier: ti, L: ell.U, D: ell.V, ang: ell.ang, o: ell.o, from: t.from, to: top, units: Math.max(4, Math.round(gfa * perGfa)), mix: y.assumptions.mix, sizes: y.assumptions.sizes, axisNS: false, ell: { a: ell.a, b: ell.b }, ...more }); return; }
      // (nor an L: a bar with its corners cut, as a site's splayed corners cut its envelope, is planned on the largest
      // rectangle inside it, where that holds most of it. Z. 2026-12, on the top tier of 70-76 Riley Street,
      // Darlinghurst, left unplanned: "please check we produce whole buildings")
      const inner = innerRect(rg, best.ang);
      if (inner && inner.L * inner.D >= 0.75 * ringArea(rg) && inner.D >= 6) {
        const cs = Math.cos(best.ang), sn = Math.sin(best.ang);
        bars.push({ tier: ti, L: inner.L, D: inner.D, ang: best.ang, o: { x: inner.u0 * cs - inner.v0 * sn, y: inner.u0 * sn + inner.v0 * cs }, from: t.from, to: top,
          units: Math.max(2, Math.round(gfa * perGfa * (inner.L * inner.D) / ringArea(rg))), mix: y.assumptions.mix, sizes: y.assumptions.sizes, axisNS: Math.abs(sn) > Math.SQRT1_2, ...more });
      }
      return;
    }
    // its corner, along and across its long axis
    const cs = Math.cos(best.ang), sn = Math.sin(best.ang);
    const u0 = Math.min(...rg.map((v) => v.x * cs + v.y * sn)), v0 = Math.min(...rg.map((v) => -v.x * sn + v.y * cs));
    bars.push({ tier: ti, L: best.L, D: best.D, ang: best.ang, o: { x: u0 * cs - v0 * sn, y: u0 * sn + v0 * cs }, from: t.from, to: top,
      units: Math.max(2, Math.round(gfa * perGfa)), mix: y.assumptions.mix, sizes: y.assumptions.sizes,
      // (its long axis within 45 degrees of north-south: its apartments face east and west)
      axisNS: Math.abs(sn) > Math.SQRT1_2, ...more });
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
type FloorAsk = { L: number; D: number; units: number; mix: Record<UnitKind, number>; sizes: Record<UnitKind, number>; ell?: { a: number; b: number };
  /** The share of its plate the study builds on the floor, where that is less than the whole of it: an envelope whose floor space is spread over every storey of it. */
  built?: number };
/** A typical floor planned: its parts, its apartments by kind, and the library's types they are where it is planned from the library. */
type FloorPlan = { parts: FloorPart[]; n: number; single: boolean; beds: Record<UnitKind, number>; types?: Partial<Record<UnitKind, string[]>>;
  /** Planned from the library: the apartments the study counts on the floor (the plan holds what fills the plate, `n`), and the types it presses or draws out further than a type flexes. */
  asked?: number; forced?: string[];
  /** The part of the plate the floor is built on, in the bar's metres, where the study builds less than the whole of it. */
  built?: [number, number][] };
/** The floors the library has planned, by what was asked of it: a floor is asked for by several pages, and planned once. */
const plannedFloors = new WeakMap<UnitLibrary, Map<string, FloorPlan | null>>();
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
  if (lib) {
    const key = JSON.stringify([bb.L, bb.D, bb.units, bb.mix, bb.sizes, bb.ell ?? null, bb.built ?? 1]), memo = plannedFloors.get(lib) ?? plannedFloors.set(lib, new Map()).get(lib)!;
    if (!memo.has(key)) memo.set(key, bb.ell ? libraryEll({ ...bb, ell: bb.ell }, lib) : libraryBar(bb, lib));
    const fromLibrary = memo.get(key);
    if (fromLibrary) return fromLibrary;
  }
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
/** A row's apartments with the largest at both its ends, smaller toward its middle (given largest first). */
const largestAtEnds = (ks: UnitKind[]): UnitKind[] => { const l: UnitKind[] = [], r: UnitKind[] = []; ks.forEach((k, i) => { if (i % 2) r.unshift(k); else l.push(k); }); return [...l, ...r]; };
/**
 * What the lifts and stairs take of the row they stand in. On a double-loaded floor: two lifts at the least; two
 * lifts, two stairs and their lobby at the most. On a floor off a gallery: a stair and a lift, to those and their
 * landing. Between the two the bay is as wide as the apartments beside it leave it.
 */
const CORE_BAY = { min: 5.6, max: 9.6 }, GALLERY_BAY = { min: 3.2, max: 6 };
/** A library type set at a place in a row: how far it is pressed or drawn out in depth; whether it is turned over (a corner type, to open the way its end does); whether it is pressed or drawn out further than a type flexes; and whether it reaches across the end of the corridor. */
interface RowPick { unit: LibraryUnit; sy: number; mirror?: boolean; forced: boolean; capture: boolean }
/**
 * A row of a floor planned from the library: where it starts on its facade, the way it runs and the way from its
 * facade to its corridor; the room it has along the facade, and how much of that the lifts beside it may take
 * (`give`); how deep it is; which of its ends stand free at a corner of the building, and how much deeper an
 * apartment there may reach, across the end of the corridor.
 */
interface LibRow { start: XY; along: XY; inward: XY; room: number; give: number; depth: number; free: [boolean, boolean]; deep: [number, number] }
/** A way of filling a row: its apartments by kind and in their order, the type each is, their widths at their own size, how far they are pressed or drawn out to fill it, what of its give is left to the lifts, and what it costs. */
interface RowOption { counts: number[]; order: UnitKind[]; picks: (RowPick | null)[]; widths: number[]; sx: number; taken: number; cost: number }
/**
 * What plans a floor from the library (Z. 2026-12, of a first floor whose apartments, at their own size, stood at
 * the middle of a plate left open at its ends, a three-bedroom a bare slot among them: "missing unit", "missing",
 * "it's not aligned"). A floor is its plate filled: every row runs from one end of its facade to the other and from
 * the facade to the corridor, so the plan is the volume's, edge to edge.
 *
 * A row is filled with the kinds of the study's mix, each a type of the library: one that stands between two
 * neighbours; at an end that stands free, a corner type, turned to open the way the end does. A corner type is
 * one of two sorts, and each has its place. One stands in its row as any type does, its corridor wall the length
 * of its module. The other is drawn round the end of a corridor (unitNotch): its module is set out from the
 * corridor's far side and holds the corridor's last stretch, so it stands only where the corridor's end is its
 * row's to turn, the corridor running on into it; set in a row as the first sort is, it would leave that stretch
 * of floor as a strip beside the corridor (a floor first planned so had one at three of its four corners). Where
 * an end has neither, the type that stands between neighbours takes it, its end wall blank; and where a kind has
 * no type at the row's depth, a corner type of the first sort that reaches across the corridor's end, which then
 * stops short of it. A row's types are pressed or drawn out together to its ends, by no more than a type flexes
 * (UNIT_FIT); a type further pressed (UNIT_FORCE) is taken only where a place has no other, and a kind the library
 * has no type for at all keeps a slot.
 *
 * The count is what fills the plate. Of all the ways the rows can be filled, the floor takes the one nearest the
 * count the study gives it, then nearest its mix, then least pressed or drawn out: the study counts apartments by
 * the floor space of its plate, the library by the room its own types take, and the two do not always agree.
 */
function libraryKit(lib: UnitLibrary, ask: FloorAsk) {
  const kindsIn = UNIT_KINDS.filter((k) => (ask.mix[k] ?? 0) > 0);
  const mixSum = kindsIn.reduce((s, k) => s + ask.mix[k], 0) || 1, share = kindsIn.map((k) => ask.mix[k] / mixSum);
  const slot = (k: UnitKind, depth: number) => (Math.max(1, ask.sizes[k] ?? 1) * SLOT_PER_SQM) / depth;
  // (the narrowest a kind can be: what bounds how many of it a row is tried with)
  const narrow = (k: UnitKind, depth: number) => Math.min(slot(k, depth), ...lib.units.filter((u) => u.beds === k).map((u) => u.w));
  const found = new Map<string, RowPick | null>();
  /** The type an apartment of a kind is in a row of a depth: between two neighbours (`end` null), or at the row's first or last place where that end stands free, `deep` the corridor's width it may reach across. */
  const pick = (k: UnitKind, depth: number, end: 0 | 1 | null, deep: number): RowPick | null => {
    const key = `${k}:${depth.toFixed(2)}:${end ?? 'm'}:${deep.toFixed(2)}`;
    if (found.has(key)) return found.get(key) ?? null;
    const as = (pk: { unit: LibraryUnit; sy: number } | null, forced: boolean, capture: boolean): RowPick | null => (pk
      ? { unit: pk.unit, sy: pk.sy, forced, capture, ...(end !== null && pk.unit.aspect === 'corner' ? { mirror: !(pk.unit.open ?? []).includes(end === 0 ? 'left' : 'right') } : {}) } : null);
    const turns = (u: LibraryUnit) => !!unitNotch(u), stands = (u: LibraryUnit) => !unitNotch(u);
    let got: RowPick | null = end !== null ? as(unitFor(lib, k, depth, { aspect: 'corner', only: stands }), false, false) : null;
    if (!got && end !== null && deep > 0) got = as(unitFor(lib, k, depth + deep, { aspect: 'corner', only: turns, short: UNIT_SHORT_M }), false, true);
    got ??= as(unitFor(lib, k, depth), false, false);
    if (!got && end !== null && deep > 0) got = as(unitFor(lib, k, depth + deep, { aspect: 'corner', only: stands }), false, true);
    got ??= as(unitFor(lib, k, depth, { fit: UNIT_FORCE }), true, false);
    if (!got && end !== null) got = deep > 0 ? as(unitFor(lib, k, depth + deep, { aspect: 'corner', fit: UNIT_FORCE, short: UNIT_SHORT_M }), true, true) : as(unitFor(lib, k, depth, { aspect: 'corner', fit: UNIT_FORCE, only: stands }), true, false);
    // (and where a place has nothing else, a type drawn round a corridor's end set in the row all the same: the stretch it holds widens the corridor there)
    if (!got && end !== null) got = as(unitFor(lib, k, depth, { aspect: 'corner', only: turns }), true, false);
    found.set(key, got);
    return got;
  };
  /** A row filled with so many of each kind: the largest at its free ends, each the type its place gives it, all pressed or drawn out together to the row's ends; null where that is further than a type can be forced. */
  const option = (row: LibRow, counts: number[]): RowOption | null => {
    const big = kindsIn.flatMap((k, i) => Array<UnitKind>(counts[i]).fill(k)).reverse();
    const order = row.free[0] && row.free[1] ? largestAtEnds(big) : row.free[1] ? [...big].reverse() : big, n = order.length;
    const picks = order.map((k, i) => { const end: 0 | 1 | null = i === 0 && row.free[0] ? 0 : i === n - 1 && row.free[1] ? 1 : null; return pick(k, row.depth, end, end === null ? 0 : row.deep[end]); });
    const widths = order.map((k, i) => picks[i]?.unit.w ?? slot(k, row.depth)), W = widths.reduce((s, w) => s + w, 0);
    // (the room it takes: its own length where the lifts beside it can give or take the difference, else the row's)
    const len = Math.max(row.room - row.give, Math.min(row.room, W)), sx = len / W;
    if (sx < UNIT_FORCE.press - 1e-9 || sx > UNIT_FORCE.draw + 1e-9) return null;
    const over = sx < UNIT_FIT.press - 1e-9 ? UNIT_FIT.press / sx - 1 : sx > UNIT_FIT.draw + 1e-9 ? sx / UNIT_FIT.draw - 1 : 0;
    const cost = 40 * Math.abs(Math.log(sx)) + (over ? 60 + 400 * over : 0) + 14 * picks.filter((pk) => pk?.forced).length + 70 * picks.filter((pk) => !pk).length
      + 1.5 * picks.filter((pk) => pk?.capture).length + 0.4 * (row.room - len);
    return { counts, order, picks, widths, sx, taken: row.room - len, cost };
  };
  /** The ways a row can be filled: those within what a type flexes where there are any, else those that press or draw its types out further. */
  const options = (row: LibRow): RowOption[] => {
    const least = kindsIn.map((k) => narrow(k, row.depth)), out: RowOption[] = [], counts = kindsIn.map(() => 0);
    const visit = (i: number, w: number, any: boolean) => {
      if (i === kindsIn.length) { if (any) { const o = option(row, [...counts]); if (o) out.push(o); } return; }
      for (let c = 0; c <= 60 && (w + c * least[i]) * UNIT_FORCE.press <= row.room + 1e-6; c++) { counts[i] = c; visit(i + 1, w + c * least[i], any || c > 0); }
      counts[i] = 0;
    };
    visit(0, 0, false);
    const fair = out.filter((o) => o.sx >= UNIT_FIT.press - 1e-9 && o.sx <= UNIT_FIT.draw + 1e-9);
    return fair.length ? fair : out;
  };
  /** A floor's rows filled, a way each: the floor nearest the count the study asks, then its mix, then the least pressed or drawn out. Null where a row cannot be filled. */
  const plan = (rows: LibRow[], asked: number): { rows: RowOption[]; cost: number } | null => {
    type State = { counts: number[]; cost: number; chain: RowOption[] };
    let states = new Map<string, State>([['', { counts: kindsIn.map(() => 0), cost: 0, chain: [] }]]);
    for (const row of rows) {
      const opts = options(row);
      if (!opts.length) return null;
      const next = new Map<string, State>();
      for (const st of states.values()) for (const o of opts) {
        const counts = st.counts.map((c, i) => c + o.counts[i]), key = counts.join(','), cost = st.cost + o.cost, had = next.get(key);
        if (!had || cost < had.cost - 1e-9) next.set(key, { counts, cost, chain: [...st.chain, o] });
      }
      states = next;
    }
    let best: State | null = null;
    for (const st of states.values()) {
      const n = st.counts.reduce((s, c) => s + c, 0);
      const cost = st.cost + 30 * Math.abs(n - asked) + 10 * st.counts.reduce((s, c, i) => s + Math.abs(c - n * share[i]), 0);
      if (!best || cost < best.cost - 1e-9) best = { ...st, cost };
    }
    return best ? { rows: best.chain, cost: best.cost } : null;
  };
  /**
   * How much of its plate a floor is built on, as a share of what could be: the whole of it (1) where the study
   * builds the plate; where the study builds less (an envelope whose floor space is spread over every storey of it),
   * about that share, tried a little shorter and a little longer for the length its apartments fill best. `try` plans
   * the floor at a share and gives its plan, or null.
   */
  const fitted = <T extends { cost: number }>(share: number | undefined, attempt: (f: number) => T | null): (T & { f: number }) | null => {
    if (!share || share >= 0.97) { const got = attempt(1); return got && { ...got, f: 1 }; }
    let best: (T & { f: number }) | null = null;
    for (const by of [1, 0.96, 1.04, 0.92, 1.08, 0.88, 1.12]) {
      const f = Math.min(1, share * by), got = attempt(f);
      if (got && (!best || got.cost < best.cost - 1e-9)) best = { ...got, f };
    }
    return best;
  };
  /** Where the lifts stand in a row parted round them: after how many of its apartments, as near the middle of the floor as they allow. */
  const part = (o: RowOption, L: number, bay: number): number => {
    const n = o.order.length;
    let best = Math.min(1, n), bestOff = Infinity, at = 0;
    for (let m = 0; m <= n; m++) {
      if (m > 0) at += o.widths[m - 1] * o.sx;
      if (n >= 2 && (m === 0 || m === n)) continue;
      const off = Math.abs(at + bay / 2 - L / 2);
      if (off < bestOff - 1e-9) { best = m; bestOff = off; }
    }
    return best;
  };
  /** How far from its row's end the corridor stops, short of the end apartment that turns it: the apartment's width, less the stretch of corridor its type holds. None where the end apartment does not turn it. */
  const turned = (o: RowOption, i: number): number => {
    const pk = o.picks[i], nt = pk?.capture ? unitNotch(pk.unit) : null;
    return pk?.capture ? (o.widths[i] - (nt ? nt.x1 - nt.x0 : 0)) * o.sx : 0;
  };
  const types: Partial<Record<UnitKind, string[]>> = {}, forced = new Set<string>();
  let count = 0;
  /**
   * Sets a run of a row's apartments along its facade from `at`, one after the next, each against the facade and as
   * deep as its type is drawn; every other one turned over, so two neighbours share the wall their kitchens and
   * bathrooms stand on, and a corner type the way its end asks. Where the run ends.
   */
  const lay = (parts: FloorPart[], row: LibRow, o: RowOption, from: number, to: number, at: number): number => {
    for (let i = from; i < to; i++) {
      const k = o.order[i], pk = o.picks[i], w = o.widths[i] * o.sx;
      const d = pk ? Math.min(unitReach(pk.unit) * pk.sy, row.depth + (pk.capture ? row.deep[i === 0 ? 0 : 1] : 0)) : row.depth;
      const F = { x: row.start.x + row.along.x * at, y: row.start.y + row.along.y * at };
      const C = { x: F.x + row.inward.x * d, y: F.y + row.inward.y * d }, far = { x: F.x + row.along.x * w, y: F.y + row.along.y * w };
      const mirror = pk?.mirror ?? i % 2 === 1, sgn = mirror ? -1 : 1;
      if (pk) { const list = (types[k] ??= []); if (!list.includes(pk.unit.id)) list.push(pk.unit.id); if (pk.forced) forced.add(pk.unit.id); }
      parts.push({ kind: 'unit', x: Math.min(C.x, far.x), y: Math.min(C.y, far.y), w: Math.abs(far.x - C.x), h: Math.abs(far.y - C.y), i: count++, bed: k,
        ...(pk ? { lib: { id: pk.unit.id, o: (mirror ? [C.x + row.along.x * w, C.y + row.along.y * w] : [C.x, C.y]) as [number, number],
          u: [row.along.x * o.sx * sgn, row.along.y * o.sx * sgn] as [number, number], v: [-row.inward.x * pk.sy, -row.inward.y * pk.sy] as [number, number] } } : {}) });
      at += w;
    }
    return at;
  };
  /** The floor as planned: what it holds by kind, the types its apartments are, and the count the study asked. Null where no apartment of it is a type of the library. */
  const done = (parts: FloorPart[], single: boolean, asked: number, built?: [number, number][]): FloorPlan | null => {
    if (!Object.keys(types).length) return null;
    const beds: Record<UnitKind, number> = { studio: 0, one: 0, two: 0, three: 0, four: 0 };
    for (const f of parts) if (f.kind === 'unit' && f.bed) beds[f.bed]++;
    return { parts, n: count, single, beds, types, asked, ...(forced.size ? { forced: [...forced] } : {}), ...(built ? { built } : {}) };
  };
  return { plan, fitted, part, lay, done, turned };
}
/**
 * A typical floor of a bar planned from the office's unit library (Z. 2026-12, of the floors drawn as coloured
 * slots: "are you able to create units inside using this library?"). The floor is planned as floorParts plans one:
 * a row off a gallery where the bar is 13.5 m deep or less, two rows either side of a corridor where it is deeper,
 * the lifts and stairs near its middle, the largest apartments at its ends. Its apartments are the library's types,
 * and they fill the plate (libraryKit): each row from end to end and from the facade to the corridor, the lifts'
 * bay as wide as the apartments beside it leave. A corner type stands at a row's end; on the row across the
 * corridor from the lifts it may reach across the corridor's end, which then stops short of it. Null where the
 * library cannot fill a row.
 */
function libraryBar(bb: FloorAsk, lib: UnitLibrary): FloorPlan | null {
  const { L, D } = bb, parts: FloorPart[] = [], kit = libraryKit(lib, bb);
  const single = D <= 13.5, X = { x: 1, y: 0 }, UP = { x: 0, y: 1 }, DOWN = { x: 0, y: -1 };
  // (a floor the study builds on part of its plate is as much shorter than the plate, at the plate's middle)
  const partOf = (f: number): { len: number; off: number; built?: [number, number][] } => { const len = L * f, off = (L - len) / 2; return { len, off, ...(f < 1 ? { built: [[off, 0], [off + len, 0], [off + len, D], [off, D]] as [number, number][] } : {}) }; };
  if (single) {
    const gal = 1.6, depth = D - gal;
    const rowOf = (f: number): LibRow => { const { len, off } = partOf(f); return { start: { x: off, y: D }, along: X, inward: DOWN, room: len - GALLERY_BAY.min, give: GALLERY_BAY.max - GALLERY_BAY.min, depth, free: [true, true], deep: [0, 0] }; };
    const got = kit.fitted(bb.built, (f) => (L * f - GALLERY_BAY.min < 3 ? null : kit.plan([rowOf(f)], bb.units)));
    if (!got) return null;
    // (the row parted round the stair and the lift)
    const { len, off, built } = partOf(got.f), row = rowOf(got.f), o = got.rows[0], bay = GALLERY_BAY.min + o.taken, m = kit.part(o, len, bay);
    const left = kit.lay(parts, row, o, 0, m, 0);
    kit.lay(parts, row, o, m, o.order.length, left + bay);
    parts.push({ kind: 'gallery', x: off, y: 0, w: len, h: gal, i: 0 }, { kind: 'bay', x: off + left, y: gal, w: bay, h: depth, i: 0 }, { kind: 'core', x: off + left + (bay - 3) / 2, y: gal, w: 3, h: 3, i: 0 });
    return kit.done(parts, single, bb.units, built);
  }
  const cor = 1.6, depth = (D - cor) / 2, asked = Math.max(4, bb.units);
  // the row across the corridor from the lifts, whose end apartments may turn the corridor's ends; and the row beside them
  const rowsOf = (f: number): LibRow[] => {
    const { len, off } = partOf(f);
    return [{ start: { x: off, y: 0 }, along: X, inward: UP, room: len, give: 0, depth, free: [true, true], deep: [cor, cor] },
      { start: { x: off, y: D }, along: X, inward: DOWN, room: len - CORE_BAY.min, give: CORE_BAY.max - CORE_BAY.min, depth, free: [true, true], deep: [0, 0] }];
  };
  const got = kit.fitted(bb.built, (f) => (L * f - CORE_BAY.min < 3 ? null : kit.plan(rowsOf(f), asked)));
  if (!got) return null;
  const { len, off, built } = partOf(got.f), [A, B] = rowsOf(got.f), [a, b] = got.rows, bay = CORE_BAY.min + b.taken, m = kit.part(b, len, bay), last = a.order.length - 1;
  kit.lay(parts, A, a, 0, a.order.length, 0);
  const left = kit.lay(parts, B, b, 0, m, 0);
  kit.lay(parts, B, b, m, b.order.length, left + bay);
  // (the corridor from end to end, short of an end apartment that turns it; two lifts in the bay, a stair with them where it is wide)
  const x0 = off + kit.turned(a, 0), x1 = off + len - (last > 0 ? kit.turned(a, last) : 0), boxes = bay >= 8.2 ? 3 : 2;
  parts.push({ kind: 'bay', x: off + left, y: D - depth, w: bay, h: depth, i: 0 }, { kind: 'corridor', x: x0, y: depth, w: x1 - x0, h: cor, i: 0 },
    ...Array.from({ length: boxes }, (_, i): FloorPart => ({ kind: 'core', x: off + left + bay / 2 + (i - boxes / 2) * 2.6, y: D - depth, w: 2.6, h: 2.6, i })));
  return kit.done(parts, single, asked, built);
}
/**
 * A typical floor of an L of two wings planned from the office's unit library, as ellParts plans one: the lifts and
 * stairs at its corner on the inside, where the two wings' corridors meet; a row along each outer face, the first
 * round the corner, and a row across each corridor, facing the court. The rows fill the plate (libraryKit): each
 * from where it starts to its wing's end. Each wing off a corridor only (deeper than 13.5 m): an L with a wing off
 * a gallery is not planned from the library yet, and is drawn as a diagram.
 */
function libraryEll(bb: FloorAsk & { ell: { a: number; b: number } }, lib: UnitLibrary): FloorPlan | null {
  const { a, b } = bb.ell, cor = 1.6;
  if (a <= 13.5 || b <= 13.5) return null;
  const parts: FloorPart[] = [], kit = libraryKit(lib, bb), asked = Math.max(4, bb.units);
  // the depth of a row of the wing along x and of the wing along y
  const t1 = (b - cor) / 2, t2 = (a - cor) / 2;
  const X = { x: 1, y: 0 }, Y = { x: 0, y: 1 };
  // (a floor the study builds on part of its plate has its two wings as much shorter, past the corner they share:
  // how long each then is)
  const whole = bb.L * b + (bb.D - b) * a, past = (bb.L - a) * b + (bb.D - b) * a;
  const wings = (f: number): { U: number; V: number } => { const g = f >= 1 ? 1 : Math.max(0, (f * whole - a * b) / past); return { U: a + (bb.L - a) * g, V: b + (bb.D - b) * g }; };
  const rowsOf = (f: number): LibRow[] => {
    const { U, V } = wings(f);
    return [
      // along the outer face of the wing along x, from the L's outer corner; then up the outer face of the wing along y
      { start: { x: 0, y: 0 }, along: X, inward: Y, room: U, give: 0, depth: t1, free: [true, true], deep: [0, cor] },
      { start: { x: 0, y: t1 }, along: Y, inward: X, room: V - t1, give: 0, depth: t2, free: [false, true], deep: [0, cor] },
      // and the two rows that face the court, each from the lifts
      { start: { x: a, y: b }, along: X, inward: { x: 0, y: -1 }, room: U - a, give: 0, depth: t1, free: [false, true], deep: [0, 0] },
      { start: { x: a, y: b }, along: Y, inward: { x: -1, y: 0 }, room: V - b, give: 0, depth: t2, free: [false, true], deep: [0, 0] },
    ];
  };
  const got = kit.fitted(bb.built, (f) => { const rows = rowsOf(f); return rows.some((r) => r.room < 3) ? null : kit.plan(rows, asked); });
  if (!got) return null;
  const rows = rowsOf(got.f), { U, V } = wings(got.f);
  rows.forEach((r, i) => kit.lay(parts, r, got.rows[i], 0, got.rows[i].order.length, 0));
  // (a corridor runs to its wing's end, short of an end apartment that turns it)
  const turned = (o: RowOption) => kit.turned(o, o.order.length - 1);
  parts.push({ kind: 'bay', x: a - t2, y: b - t1, w: t2, h: t1, i: 0 },
    { kind: 'corridor', x: t2, y: t1, w: U - turned(got.rows[0]) - t2, h: cor, i: 0 }, { kind: 'corridor', x: t2, y: t1, w: cor, h: V - turned(got.rows[1]) - t1, i: 1 });
  if (t2 >= 6 && t1 >= 3.2) parts.push({ kind: 'core', x: a - t2 + 0.3, y: b - t1 + 0.3, w: 2.6, h: 2.6, i: 0 }, { kind: 'core', x: a - t2 + 3.1, y: b - t1 + 0.3, w: 2.6, h: 2.6, i: 1 });
  else parts.push({ kind: 'core', x: a - t2 + 0.3, y: b - t1 + 0.3, w: Math.min(3, t2 - 0.6), h: Math.min(3, t1 - 0.6), i: 0 });
  return kit.done(parts, false, asked, got.f < 1 ? [[0, 0], [U, 0], [U, b], [a, b], [a, V], [0, V]] : undefined);
}
/**
 * The colour of each kind of apartment on a typical floor: the style's own swatches, cool to warm as the apartment
 * grows (Z. 2026-11: "please, use canary colour, and use different colour for 1bed, 2bed, 3bed"). Heron's, greys.
 * Kingfisher's centres are a coral so pale it is white on a floor, and of its red's hue: its two-bedrooms take the
 * orange its low density housing is drawn in.
 * Flamingo's, the floor of each kind's pair (FL_BED): the colour its floors drawing lays under the kind, so a sketch
 * of a floor, a key and a table's chip mark a kind as that drawing does.
 * Canary's are its floors drawing's, a kind one colour wherever Canary draws it (floorManner.ts CANARY_KINDS; Z.
 * 2026-12: "maybe change the colours of the furniture inside so you can clearly see, what unit type is it inside").
 * They were its lilac blue a one-bedroom, its yellow a two-bedroom, its red a three-bedroom, then a firmer blue the
 * one-bedroom; they are warm colours only now, a one-bedroom its yellow, a two-bedroom an orange, a three-bedroom its
 * red (Z. 2026-12: "the canary is hard. dont use green to - just warm colours, yellow, orange, red please").
 */
const bedInks = (): Record<UnitKind, string> => (deckLook().id === 'heron'
  ? { studio: '#f4f4f4', one: '#e2e2e2', two: '#bdbdbd', three: '#8a8a8a', four: '#5c5c5c' }
  : deckLook().id === 'canary' ? CANARY_KINDS
  // (Kingfisher's line model: a light cut of each kind's colour, KF_BED, the colour its floor's dots and its furniture
  // take on the floors drawing)
  : kfLine() ? { studio: tint(KF_BED.studio, 0.5), one: tint(KF_BED.one, 0.45), two: tint(KF_BED.two, 0.5), three: tint(KF_BED.three, 0.45), four: tint(KF_BED.four, 0.45) }
  : deckLook().id === 'flamingo' ? FL_BED
  : { studio: INK.green.solid, one: INK.blue.solid, two: (deckLook().id === 'kingfisher' && tpl().categories.find((c) => c.id === 'r2')?.figure) || INK.orange.solid, three: INK.red.solid, four: INK.red.deep });
/**
 * Kingfisher's apartments (Z. 2026-12, after a drawing of a floor whose apartments' floors are stippled and their
 * furniture drawn each in one bright colour; then, in Kingfisher's palette, "merge everything"): each kind's colour, its
 * plan's fill a light cut of it. A studio in its green, a one-bedroom its bus routes' blue, a two-bedroom, most of a
 * floor, its peach, a three-bedroom its magenta, a four-bedroom its purple: floorManner.ts KINGFISHER_KINDS.
 */
const KF_BED: Record<UnitKind, string> = KINGFISHER_KINDS;
/**
 * Flamingo's apartments (Z. 2026-12, with a crop of the town its massings drew before the mix, each building a pale
 * top over a stronger wall: "ok. in flamengo. make the colours of units inside more funky. use this colour pallete
 * to show unit size - beds"): the floor of each kind's pair, floorManner.ts FLAMINGO_KINDS, where its floors drawing
 * lays it and lays the pair's stronger colour over it in furniture.
 */
const FL_BED: Record<UnitKind, string> = { studio: FLAMINGO_KINDS.studio.floor, one: FLAMINGO_KINDS.one.floor, two: FLAMINGO_KINDS.two.floor, three: FLAMINGO_KINDS.three.floor, four: FLAMINGO_KINDS.four.floor };
/** The width of the column the sketches of typical floors stand in, mm. */
const SKETCH_COLUMN_MM = 122;
/** A kind of apartment as a sketch writes it inside one. */
const BED_TAG: Record<UnitKind, string> = { studio: 'S', one: '1B', two: '2B', three: '3B', four: '4B' };
/** The kinds of apartment a scheme's typical floors hold, every tier's, smallest first. */
function planFloorBeds(y: FeasibilityResult): UnitKind[] {
  const all = floorBars(y).map((bb) => floorParts(bb).beds);
  return UNIT_KINDS.filter((k) => all.some((beds) => beds[k] > 0));
}

/**
 * A path's floors, the page straight after its spread, for a path with typical floors to draw (hasFloorsOf): every
 * tier of its scheme as an exploded isometric, its typical floor on it, its setbacks and its separations dimensioned;
 * the table of its floors beside it, and the separation criterion under that. It was the second of the pages a path
 * was tested on, after its plan, and its code was that of the pages a path had of its own, now gone: a path keeps its
 * spread and this page alone (Z. 2026-12: "there is no reason for plan view when we have isometric plans done i thing.
 * so there will be simple plan analysis / scenario axonometric plans / shadow complience / sun eye views / solar
 * analysis"). Its separations stood on the plan's drawing, each a dimension, its criterion in the table beside it;
 * the drawing here dimensions those it can see, and the criterion stands under the floors' table, every one counted.
 * Its note leaves out how a separation is read (the key says what a dimension is), and is kept short (Z. 2026-12, of
 * the floors page's note: "simplify this").
 */
function floorsSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entry: { p: Path; ps: PathSun }, n: number, last: number, refs: { spread: number; shadow?: number; camera?: BookCamera }): Slide {
  const { p, ps } = entry, id = p.sc.id;
  const s = studyFor(b, s0, id);
  const page = (k: number) => String(k).padStart(2, '0');
  // The floors: every tier of the scheme as an exploded isometric, its typical floor on it ("thinking if plans should
  // be visible in some exploded isometry"; "finish this"). FEASIBILITY_PLAN_FLOORS=flat draws the floors as flat
  // plans, one over the next, in its place.
  const exploded = floorsDrawnAs() === 'exploded' ? explodedFloors(b, s, ps.y, { w: PAGE_W, h: PAGE_H }, `${id}-x`, ps.separation.map((r) => ({ ...worseReading(r), index: r.index })), refs.camera) : null;
  // (the scale second where the booklet has one camera, as its massing pages say it: at one place through the booklet)
  const floorFigures = exploded
    ? figureAt(PAGE_X, PAGE_Y, PAGE_W, PAGE_H, exploded.svg) + mapLabel(0, refs.camera ? ['Typical floors', scaleWords(exploded.scale), exploded.apart ? 'exploded isometric' : 'isometric', 'a sketch, not a design'] : ['Typical floors', exploded.apart ? 'exploded isometric' : 'isometric', scaleWords(exploded.scale), 'a sketch, not a design'], floorsManner().label)
    : `<div class="abs" data-floors-flat="1" style="left:${PAGE_X + 12}mm;top:${PAGE_Y + (frameOn() ? 12 : 20)}mm;width:${PAGE_W - 24}mm;font-family:${tpl().font};color:${tpl().ink}">${floorSketches(ps.y, PAGE_H - 52, { colMm: PAGE_W - 24, kMax: 4 })}</div>` + mapLabel(0, ['Typical floors', 'a sketch, not a design']);
  // (the floors in a table, each row keyed to the drawing by its tier's number: the tier's storeys, its plate, how it
  // is planned, what a floor holds. It says what each tier's name said beside it on the drawing, and every tier the
  // drawing numbers has its row: one no typical floor is sketched for says its use)
  const floorTiers = ps.y.tiers.map((tr, ti) => ({ tr, ti, top: Math.min(tr.to, ps.y.storeys) })).filter((e) => e.top >= e.tr.from && e.tr.plate.some((rg) => rg.length >= 3));
  const floorBarOf = new Map(floorBars(ps.y).map((bb) => [bb.tier, bb]));
  const floorRows: TRow[] = floorTiers.map(({ tr, ti, top }) => {
    const bb = floorBarOf.get(ti);
    if (!bb) return { ti, cells: [esc(tr.from === top ? String(tr.from) : `${tr.from}–${top}`), '', esc(tr.use === 'residential' ? 'apartments, plan to be designed' : USE_WORD[tr.use]), '', ''] };
    const fp = floorParts(bb);
    return { ti, cells: [esc(`${bb.from === bb.to ? String(bb.from) : `${bb.from}–${bb.to}`}${bb.partial?.length ? ` (${bb.partial.join(',\u00a0')}\u00a0part\u2011built)` : ''}`),
      esc(`${floorSize(bb, fp)}${fp.built ? ` (envelope ${fmt(Math.round(bb.L))} × ${fmt(Math.round(bb.D))} m, dashed)` : ''}`),
      esc(bb.ell ? 'an L of two wings, core at the corner' : fp.single ? 'single-loaded off a gallery' : 'double-loaded off a corridor'), esc(floorCount(fp, '')),
      // (each kind on its own line, its colour on the drawing before it)
      UNIT_KINDS.filter((u) => fp.beds[u]).map((u) => `<span class="ybed"><svg class="yb" width="3mm" height="1.9mm" viewBox="0 0 3 1.9">${weighed(bedSwatch(u, 0.08, 0.08, 2.84, 1.74, 0.16, `data-bed-row="${u}"`, !fp.types), floorsManner().weight)}</svg>${esc(`${fp.beds[u]} × ${UNIT_SHORT[u]}`)}</span>`).join('')] };
  }).reduce<{ cells: string[]; tis: number[] }[]>((rows, row) => {
    // (buildings side by side that are alike, storey for storey and floor for floor, are one row: it has the number of each, and says how many)
    const twin = rows.find((e) => e.cells.join('|') === row.cells.join('|'));
    if (twin) twin.tis.push(row.ti); else rows.push({ cells: row.cells, tis: [row.ti] });
    return rows;
  }, []).map(({ cells, tis }) => ({ cells: [`<span class="ytiers">${tis.map((ti) => tierKey(ti + 1, exploded && floorsManner().badge ? { ...floorsManner().badge!, w: floorsManner().weight } : undefined)).join('')}</span>`, ...(tis.length > 1 ? [`${cells[0]}, ${['', 'one', 'two', 'three', 'four', 'five', 'six'][tis.length] ?? tis.length} buildings alike`, cells[1], cells[2], cells[3] ? `${cells[3]} each` : '', ...cells.slice(4)] : cells)] }));
  // (floors planned from the office's typical apartments are drawn, keyed and sourced as that: each at its own size)
  const libPlans = exploded ? floorBars(ps.y).map((bb) => floorParts(bb)).filter((fp) => !!fp.types) : [], libFloors = libPlans.length > 0;
  // (what its words own up to: a kind left a slot, a type pressed further than a type flexes, a floor built on part
  // of its plate, a count that is not the study's)
  const libSlot = libPlans.some((fp) => fp.parts.some((f) => f.kind === 'unit' && !f.lib)), libForced = ((kinds: UnitKind[]) => UNIT_KINDS.filter((u) => kinds.includes(u)).map((u) => UNIT_SHORT[u]))(libPlans.flatMap((fp) => (fp.forced ?? []).flatMap((uid) => unitLibrary()?.units.find((lu) => lu.id === uid)?.beds ?? [])));
  const libBuilt = libPlans.some((fp) => !!fp.built), libOff = libPlans.some((fp) => fp.asked !== undefined && fp.asked !== fp.n);
  // Its separations: the drawing dimensions each (Z. 2026-11: "the building separation needs to be visible in the
  // drawing, don't put it into text"), and the criterion the plan page marked them by stands under the floors' table,
  // condensed to its row: how many are short today, and built out.
  const sepTable = ytable([{ head: 'Criterion', w: '38mm' }, { head: 'Required', w: '48mm' }, { head: 'This option' }, { head: '', w: '5mm' }], [separationRow(ps)], true);
  const floorBlocks = [zBlock('Typical floors', ytable([{ head: 'Tier', w: '10mm' }, { head: 'Storeys', w: '18mm' }, { head: 'Plate', w: '23mm' }, { head: 'Plan' }, { head: 'Per floor', w: '15mm' }, { head: 'Mix', w: '22mm' }], floorRows, true)),
    zBlock('Against the criteria', sepTable)];
  // (the key in the drawing's own inks and words, where it is drawn in a manner of its own)
  const fmK = floorsManner(), townTone = fmK.town.tone, townKey = { fill: fmK.town.fill ?? '#ffffff', edge: townTone?.edge ?? '#8f8f8f', dots: townTone?.dotted ? ` stroke-dasharray="${townTone.dotted}"` : '', unknownFill: townTone?.unknown?.fill ?? fmK.town.fill ?? '#ffffff', unknownDash: townTone?.unknown?.dash ?? '0.5,0.3' };
  // (a town drawn as the style draws it: Kingfisher's line model, as the massing's key draws it; any other style's, the white model)
  const ownTown = fmK.town.own ? (kfLine() ? 'line' : 'white') : null;
  if (ownTown === 'line') Object.assign(townKey, { fill: KF_LINE.wall, edge: KF_LINE.edge, dots: ' stroke-dasharray="0.25,0.3"', unknownFill: KF_LINE.wall, unknownDash: '0.9,0.45' });
  // (Kingfisher's town in colour, KINGFISHER_TOWN line or tint, in its own manner: each building white in a line of
  // its zone's colour, keyed as the massing's key keys it, from what the drawing shows in its frame: one entry to each
  // colour, naming its zones, and a strata scheme's line where one shows. The town's own entry is drawn in the colour
  // most of them take, or the violet where none shows, as the massing's is: a review found the key fall back to today's
  // grey walls there, of a town drawn in no grey. The trees' kinds and the planting are keyed where the drawing holds them)
  const drawnTown = exploded?.svg ?? '', kfTownK = kfColourTown() && ownTown === 'line' ? kfTownKey(b, drawnTown, fmK.weight) : null;
  const kindsDrawn = / data-tree="(?:broadleaf|columnar|conifer|palm)"/.test(drawnTown);
  const townWords = ownTown === 'white' ? { town: 'white', unrecorded: 'dashed' }
    : kfTownK ? { town: `white, outlined in their zone colour${kfTown() === 'tint' ? ', walls tinted' : ''}`, unrecorded: 'dashed' } : fmK.words;
  const kfPen = kfTownK?.pens[0] ?? KF_TOWN.other;
  // (a wall's face, its cut top, the lifts' top and a storey's rule as the drawing has them; a top the drawing gives no
  // outline is given the key's, to be seen on the page)
  const keyWall = fmK.outer.lit, keyRule = fmK.id === 'plain' ? '#8a8a8a' : fmK.rule;
  // (drawn as the massings draw, Flamingo's mix: the town keyed as the massing pages key it, in blocks of the colours
  // the drawing gives it, the one with no height recorded where the drawing shows one)
  const mixTown = fmK.massings ? `<g data-town-key="1">${mixTownBlocks(!exploded || !!exploded.unrecorded)}</g>` : null;
  // (a tier's walls in the key, each half on the side of the paper the drawing turns that wall to: the manner's pair,
  // lit from the paper's left, its lit wall on the left; drawn as the massings draw, lit as they light what is built,
  // from the viewer's right, each use's pair the page draws a tier in, the wall turned to the paper's left in its
  // second colour, the one turned to its right in the use's own, as the massing's key draws them (duoBlock), named
  // where there is more than one)
  const pairUses = fmK.massings ? [...new Set(ps.y.tiers.map((t) => t.use))] : [];
  const pairKeys: { left: string; right: string; use?: Use }[] = fmK.massings
    ? pairUses.map((u) => ({ left: duoOf(massFill(u)), right: massFill(u), ...(pairUses.length > 1 ? { use: u } : {}) }))
    : [{ left: keyWall, right: fmK.outer.shade }];
  const keyCut = `fill="${fmK.cut}"${fmK.cut === fmK.cutEdge ? '' : ` stroke="${fmK.cutEdge === 'none' ? '#111111' : fmK.cutEdge}" stroke-width="0.1"`}`;
  // (a tier's walls in the key: the manner's wall and its storey's rule; in two colours, its lit wall and its second.
  // Drawn as the massings draw what is built, Canary's: each use's colours the page draws a tier in, the wall full
  // to the light and the wall full from it, hatched as the drawing hatches it, both ruled as it rules them; the uses
  // named where there is more than one, in the massing key's order, the homes first, and what is said of every tier
  // said once, of theirs, the tier that is cut open)
  const tierUses = fmK.shaded ? (['residential', 'retail', 'commercial'] as Use[]).filter((u) => ps.y.tiers.some((t) => t.use === u)) : [];
  const tierSaid = `, a line at each storey${fmK.duo ? ', shaded side in a deeper second colour' : fmK.shaded ? ', shaded side darker and hatched' : ''}${exploded?.apart ? ', lifted off the tier below on fine dashed lines' : ''}${libFloors ? ', cut open with its typical floor inside' : ''}`;
  const tierKeys: LegendEntry[] = fmK.shaded
    ? tierUses.map((u, i) => {
      const lit = ruledWall(massWalls(u), massFill(u), 1), turned = ruledWall(massWalls(u), massFill(u), -1);
      return { swatch: `<path data-tier-key="1" d="M0.4,0.5H2.5V3.1H0.4Z" fill="${lit.fill}" stroke="#111111" stroke-width="0.2"/><path d="M2.5,0.5H4.6V3.1H2.5Z" fill="${turned.fill}" stroke="#111111" stroke-width="0.2"/>`
        + (turned.hatch ? `<path data-tier-key-hatch="1" d="${faceHatch([[2.5, 0.5], [4.6, 0.5], [4.6, 3.1], [2.5, 3.1]], turned.hatch.pitch)}" fill="none" stroke="${turned.hatch.ink}" stroke-width="${turned.hatch.w}"/>` : '')
        + `<path d="M0.4,1.4H4.6M0.4,2.2H4.6" fill="none" stroke="${turned.storey}" stroke-width="0.1"/>`,
      label: `Tier of the scheme${tierUses.length > 1 ? `, ${USE_WORD[u]}` : ''}${i ? '' : tierSaid}` };
    })
    : pairKeys.map(({ left: kLeft, right: kRight, use }) => ({ swatch: fmK.duo ? `<path data-tier-key="1" d="M0.4,0.5H2.5V3.1H0.4Z" fill="${kLeft}" stroke="#111111" stroke-width="0.2"/><path d="M2.5,0.5H4.6V3.1H2.5Z" fill="${kRight}" stroke="#111111" stroke-width="0.2"/><path d="M0.4,1.4H2.5M0.4,2.2H2.5" fill="none" stroke="${shade(kLeft, 0.72)}" stroke-width="0.1"/><path d="M2.5,1.4H4.6M2.5,2.2H4.6" fill="none" stroke="${shade(kRight, 0.72)}" stroke-width="0.1"/>`
      : `<path data-tier-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="${keyWall}" stroke="#111111" stroke-width="0.2"/><path d="M0.4,1.4H4.6M0.4,2.2H4.6" fill="none" stroke="${keyRule}" stroke-width="0.1"/>`, label: `Tier of the scheme${use ? `, ${USE_WORD[use]}` : ''}, a line at each storey${fmK.duo ? ', shaded side in a deeper second colour' : ''}${exploded?.apart ? ', lifted off the tier below on fine dashed lines' : ''}${libFloors ? ', cut open with its typical floor inside' : ''}` }));
  const floorLegend: LegendEntry[] = [
    ...planFloorBeds(ps.y).map((u) => ({ swatch: libFloors ? bedSwatch(u, 0.4, 0.5, 4.2, 2.6, 0.2, `data-bed-key="${u}"`) : fmK.id !== 'plain' ? bedSwatch(u, 0.4, 0.5, 4.2, 2.6, 0.2, `data-bed-key="${u}"`, true) : `<path data-bed-key="${u}" d="M0.4,0.5H4.6V3.1H0.4Z" fill="${bedInks()[u]}" stroke="#111111" stroke-width="0.2"/>`, label: `${UNIT_NAME[u]} apartments` })),
    ...(libFloors ? [
      { swatch: `<path data-library-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="#ffffff" stroke="#111111" stroke-width="0.3"/><path d="M2.2,0.5V2M2.2,2H3.4M3.4,2V3.1M0.4,1.7H1.4" fill="none" stroke="#111111" stroke-width="0.22"/>`, label: `Typical apartment, cut ${UNIT_CUT_M} m above the floor. Cut walls ${fmK.words.cut}. ${fmK.words.stoodAs ?? `Furniture and joinery ${fmK.words.stood}`}${libSlot ? '. Walls only where no typical plan fits' : ''}` },
      ...(libBuilt ? [{ swatch: `<path data-envelope-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="none" stroke="${fmK.faint}" stroke-width="0.25" stroke-dasharray="0.8,0.6"/>`, label: 'Tier envelope, where the floor area fills only part of it' }] : []),
      ...(exploded?.openings ? [{ swatch: `<path data-skin-key="1" d="M0.4,0.9H1.7V3.1H0.4Z" fill="${keyWall}" stroke="#111111" stroke-width="0.18"/><path data-cut-key="1" d="M0.4,0.5H1.7V0.95H0.4Z" ${keyCut}/><path d="M1.7,0.7H3.2V2.1H1.7Z" fill="${fmK.glass}" stroke="#111111" stroke-width="0.12"/><path d="M1.7,2.1H3.2V3.1H1.7Z" fill="${keyWall}" stroke="#111111" stroke-width="0.18"/><path d="M3.2,1.9H4.6V3.1H3.2Z" fill="${keyWall}" stroke="#111111" stroke-width="0.18"/>`,
        label: `Outer wall, openings as planned: cut top ${fmK.words.cut}, window glazed above a ${UNIT_SILL_M} m sill, unglazed loggia with solid balustrade` }] : []),
    ] : []),
    { swatch: `<path data-core-key="1" d="M0.4,0.5H4.6V3.1H0.4Z" fill="${fmK.core}" stroke="#111111" stroke-width="0.2"/><path d="M0.4,0.5L4.6,3.1M4.6,0.5L0.4,3.1" fill="none" stroke="${fmK.sym}" stroke-width="0.12"/>`, label: `Core (lifts, stairs), crossed. Corridor or gallery ${fmK.words.plate}` },
    ...tierKeys,
    // (the number a tier carries on the drawing: the report keys what its maps number the same way, "keyed on the map")
    ...(exploded ? [{ swatch: `<circle data-badge-key="1" cx="2.5" cy="1.8" r="1.45" fill="${fmK.badge?.fill ?? '#ffffff'}" stroke="${fmK.badge?.ring ?? feasibilityInks().envelope}" stroke-width="0.2"/><text x="2.5" y="2.48" text-anchor="middle" font-size="1.9" font-weight="700" fill="${fmK.badge?.text ?? ENVELOPE}">1</text>`, label: 'Tier number, as in the typical floors table and the schedule' }] : []),
    { swatch: fmK.site ? keySwatches().site.split(siteLineInk()).join(fmK.site) : keySwatches().site, label: 'The site' },
    ...(exploded && exploded.dims.setback > 0 ? [{ swatch: `<path data-dim-key="1" d="M0.3,1.8H4.7" fill="none" stroke="#111111" stroke-width="0.16"/><path d="M0.75,2.35L1.35,1.25M3.65,2.35L4.25,1.25" fill="none" stroke="#111111" stroke-width="0.3" stroke-linecap="round"/>`,
      label: exploded.dims.enveloped ? 'Setback in metres, from the lowest tier\'s envelope to the site boundary, square to it' : 'Setback in metres, from the lowest tier\'s wall to the site boundary, square to the wall' }] : []),
    // (the separations; where one is drawn in the air, why; and those the drawing cannot show, counted under the table)
    ...(exploded && exploded.dims.separation + exploded.dims.unseen > 0 ? [{ swatch: `<g${exploded.dims.blank ? '' : ' transform="translate(0,0.6)"'}><path data-separation-key="1" d="M0.2,1.2H4.8" fill="none" stroke="#111111" stroke-width="0.16"/><path d="M0.6,1.75L1.4,0.65M3.6,1.75L4.4,0.65" fill="none" stroke="#111111" stroke-width="0.3" stroke-linecap="round"/>${exploded.dims.blank ? '<path d="M0.2,2.8H4.8" fill="none" stroke="#111111" stroke-width="0.16" stroke-dasharray="1.1 0.7"/>' : ''}</g>`,
      label: `Building separation to each facing building: distance above the line, ADG 3F-1 minimum below${exploded.dims.blank ? '; dashed where it passes only with a blank wall' : ''}${exploded.dims.enveloped ? '. Measured from the tier\'s envelope, as the setbacks are' : ''}${exploded.dims.raised ? `. Where a building hides it at ground level, it is drawn higher, at the roof or floor it reaches, with a dashed line down to that building${exploded.dims.overCut ? ' or to the tier' : ''} where it stands above it${exploded.dims.higher ? '. If a line of the drawing would run through its figure there, it is drawn higher still, with dashed lines down to the building and the tier' : ''}` : ''}${exploded.dims.lifted ? '. From a lifted tier, it is drawn at that tier, with a dashed line down to the building' : ''}${exploded.dims.unseen ? `. ${COUNT_WORD[exploded.dims.unseen] ?? exploded.dims.unseen} more ${exploded.dims.unseen === 1 ? 'is' : 'are'} hidden from every height: counted in the table only` : ''}` }] : []),
    // (the town, as the solar access views key it; its trees, traffic and people are for scale)
    { swatch: mixTown ?? (kfTownK ? (exploded && !exploded.unrecorded ? kfTownSwatch(kfPen, 0.4, 4.2, '', ' data-town-key="1"') : kfTownSwatch(kfPen, 0.4, 1.9, '', ' data-town-key="1"') + kfTownSwatch(kfPen, 2.7, 1.9, '0.9,0.45'))
      : exploded && !exploded.unrecorded ? `<path data-town-key="1" d="M0.4,0.7H4.6V3H0.4Z" fill="${townKey.fill}" stroke="${townKey.edge}" stroke-width="0.2"${townKey.dots}/>`
      : `<path data-town-key="1" d="M0.4,0.7H2.3V3H0.4Z" fill="${townKey.fill}" stroke="${townKey.edge}" stroke-width="0.2"${townKey.dots}/><path d="M2.7,0.7H4.6V3H2.7Z" fill="${townKey.unknownFill}" stroke="${townKey.edge}" stroke-width="0.2" stroke-dasharray="${townKey.unknownDash}"/>`),
      label: `Neighbours at their heights (${footprintSources(b)}${b.mesh?.heights ? ', then Google 3D Tiles' : ''}), ${townWords.town}${exploded && !exploded.unrecorded ? '' : `; ${townWords.unrecorded}: height not recorded`}${exploded?.context ? `. Lots and named streets, kerb to kerb. Trees${kindsDrawn ? ' (species illustrative, not surveyed)' : ''}, traffic and people for scale` : ''}` },
    // (Kingfisher's coloured town: each zone colour the frame shows, naming its zones, and the strata line, as the massing keys them)
    ...(kfTownK?.entries ?? []),
    // (Kingfisher's ground planted, KINGFISHER_GROUND=planted, as its massing keys it)
    ...(exploded && kfPlanted() ? [plantedKey(exploded.svg)].filter((e): e is LegendEntry => !!e) : []),
    // (a manner that lays the style's busy ground under its town: keyed as the massings key it, in the manner's line)
    ...(exploded && fmK.town.busy && busyGround() ? [{ swatch: fmK.key ? BUSY_KEY.split('#23262c').join(fmK.key) : BUSY_KEY, label: 'Hills, bushes, grass, fences and animals: illustrative, not surveyed' }] : []),
  ].map((e) => ({ ...e, swatch: weighed(fmK.key ? e.swatch.split('#111111').join(fmK.key) : e.swatch, fmK.weight) }));
  // what it says: how the lowest floor is planned and what it holds
  const floorSays = ((): string => {
    const bars = floorBars(ps.y), ground = Math.min(...bars.map((bb) => bb.from)), lows = bars.filter((bb) => bb.from === ground), low = lows[0];
    const fp = floorParts(low);
    // (of buildings side by side, the floor is one building's: it says so, as its name does on the drawing)
    const said = (q: FloorPlan) => `${q.n}|${UNIT_KINDS.map((u) => q.beds[u] ?? 0).join(',')}`, alike = lows.every((bb) => bb.to === low.to && said(floorParts(bb)) === said(fp));
    const nLow = lows.length, nWord = COUNT_WORD[nLow]?.toLowerCase() ?? String(nLow);
    const each = nLow > 1 ? (alike ? (nLow === 2 ? ' of both buildings' : ` of all ${nWord} buildings`) : ` of the first of ${nWord} buildings`) : '';
    return `${low.from === low.to ? `Storey ${low.from}` : `Storeys ${low.from}–${low.to}`}${each} ${low.ell ? `${low.from === low.to ? 'forms' : 'form'} an L of two wings around a corner core` : `${low.from === low.to ? 'is' : 'are'} ${fp.single ? 'single-loaded off a gallery' : 'double-loaded off a corridor'}`}, with ${libFloors && fp.types ? fp.n : `about ${fp.n}`} apartments per floor: ${andList(UNIT_KINDS.filter((u) => fp.beds[u]).map((u) => `${fp.beds[u]} × ${UNIT_SHORT[u]}`))}.`;
  })();
  // (what the plan page said of its separations, now that the table under the floors holds them)
  const sepShortN = ps.separation.filter((r) => worseReading(r).status === 'short').length;
  const sepSays = sepShortN ? `${sepShortN <= 9 ? COUNT_WORD[sepShortN] : `In all, ${sepShortN}`} facing building${sepShortN === 1 ? ' is' : 's are'} closer than the ADG building separation. The envelope keeps half the separation to each boundary, so the shortfall is on the ${sepShortN === 1 ? 'neighbour\'s' : 'neighbours\''} side.`
    : ps.separation.length ? 'Every facing building meets the ADG building separation, or the shorter distance allowed with a blank wall.' : '';
  const slug = id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
  return { id: `${page(n)}_${slug}_${TEST_PAGE.floors.id}`, title: `${TEST_NAME[id]}: ${TEST_PAGE.floors.title}`, subtitle: subtitleOf(b, s), textHtml: '',
    figureHtml: zFlow(floorBlocks) + floorFigures, full: true, narrative: brief([floorSays, sepSays], 560), accent: inks().accent, legend: floorLegend,
    sources: `${libFloors
      ? `Each plate is planned with typical apartments, as close to the study's count and mix as the floor allows.${libOff ? ' Where the count differs, both are given.' : ''}${libBuilt ? ' Where the floor area is less than the envelope\'s plate, the floor shows the part built and the envelope is dashed.' : ''}${libForced.length ? ` ${libForced.length === 1 ? `A ${libForced[0]} plan is` : `${andList(libForced)} plans are`} stretched to fit.` : ''} Each tier is cut ${UNIT_CUT_M} m above a typical floor. Heights are indicative.${exploded && exploded.dims.setback + exploded.dims.separation > 0 ? ' Setbacks and distances are scaled from this drawing, to 0.1 m.' : ''}`
      : 'A diagram of how each plate could be planned with the study\'s feasible footprints (single-loaded 12 m, double-loaded 18 m, double-loaded 22 m facing east and west) and its apartment mix: the largest apartments at the ends, the smallest by the core.'} Not a design. The massing is on page ${page(refs.spread)}.${refs.shadow ? ` The shadows of all options are on page ${page(refs.shadow)}.` : ''} All assumptions are on page ${page(last)}.${meshNote(b)}` };
}

/**
 * A shadow diagram's tones, as loriini draws one (its legend's, from the office's own sheets): what stands is grey,
 * the neighbours' lighter and what is on the site darker; a roof is white in a fine line. Every hour laid together
 * is a grey of its own, the hours darkening each other. `zoomOut`: how much more than the site and its shadows a plan
 * shows.
 */
export const SHADOW_FLAT = { existing: '#d8d8d8', onSite: '#9e9e9e', roof: '#ffffff', line: '#3c3c3c', layer: '#5e5e64', layerAlpha: 0.15, zoomOut: 1.4 };
/** The shade of what stands as this look draws it: SHADOW_FLAT's greys, or Flamingo's ink of its own palette (flamingoShade). */
export const shadeFlat = () => { const fs = flamingoShade(); return fs ? { existing: fs.existing, onSite: fs.onSite, layer: fs.ink } : SHADOW_FLAT; };
/** A shadow diagram's roofs where its rows are drawn in flat colour (flatPaths): a black line, a little firmer, as Canary draws. */
const SHADOW_FLAT_PEN = { ink: '#111111', w: 0.16 };
/**
 * The shadow compliance and the sun eye views in Kingfisher's line look, the drawing with no black in it. Z. 2026-12,
 * of the two pages: "also for kingfisher. do those pages without black line if possible", as its solar analysis was
 * drawn ("try to do drawing without black entirely": sunHatch.ts SUN_LINE, whose inks these are) and its floors
 * ("every line there should follow the pallete"). Each line of the two drawings was the page's near black or a grey:
 * every roof's outline on the plans, each plan's and each view's frame, the edges of the neighbours and of what
 * stands on the site in the views, the sun's path, the rings of its hours and the figures written in the views.
 *
 * Then the fills. Of what stood on the site, drawn in a teal and its shade at half: "dont like this turqouis"; and of
 * the shadows on the plans, flat greys: "try to change the grey fills, try to do colour hatch?". Of the hatches shown,
 * the one chosen: "Slate blue hatch A". So each shadow on the plans is ruled in a blue of the line look on white, and
 * what stands on the site is a slate blue. Every ink is the line look's, none made for these pages:
 * - `edge`, the outline of what is built and the frames: each roof on the plans, the neighbours' and what stands on
 *   the site's; the edges of both in the views; each plan's and each view's frame and the frame of a view's figure;
 *   and the paths of the equinox and the winter solstice, fainter than the day's. The blue the solar analysis frames
 *   its walls in, its lines a quarter wider where they were black (`wide`);
 * - `ink`, what is drawn over the views and written in them: the sun's path of 21 June, the rings of its hours and
 *   their figures, the share in each view's corner. The deep blue of the solar analysis's ground lines and letters;
 * - `nb`, the neighbours' shadow on the plans, on the ground and on the roofs it falls on, where it was the paler
 *   grey: on white, a hatch at 135°, a line 0.25 mm wide every 1 mm, in the light blue of what is built at 70%
 *   (KF_LINE.built). The white stays under it, as the grey was laid: it hides an option's shadow where the ground is
 *   in shade already, so what shows of an option is the ground only it shades;
 * - `onSiteHatch`, the shade of what stands on the site on the plans, where it was the darker grey: on white the same
 *   way, a hatch across the plan (the pattern turned 90°), a line 0.25 mm wide every 0.8 mm, in the slate blue the line
 *   look draws its people and traffic in (KF_LINE.pen): closer and darker than the neighbours', as the grey was;
 * - `layer`, the plan of every hour laid together ("9 am – 3 pm"), each hour's shadow of what stands laid over the
 *   others at SHADOW_FLAT.layerAlpha and multiplied, where it was a grey: the outline blue (KF_LINE.outline), and the
 *   ramp that keys it under the plan the same;
 * - `stands`, what stands on the site in the sun eye views: its roofs that slate blue at 80%, its walls toned from it
 *   toward the near black as every look's are, its edges `edge`;
 * - `lot`, the lot lines on the ground of the views: the pale blue the line look rules its storeys in (KF_LINE.storey).
 * The pale grey of the neighbours' walls in the views stays, as the solar analysis keeps the grey of what stands. The
 * pages' words stay the page's black.
 */
export const SHADOW_KF = {
  edge: SUN_LINE.frame, wide: SUN_LINE.wide, ink: SUN_LINE.ink,
  nb: { ink: tint(KF_LINE.built, 0.7), angle: 135, pitch: 1, w: 0.25 },
  onSiteHatch: { ink: KF_LINE.pen, angle: 90, pitch: 0.8, w: 0.25 },
  layer: KF_LINE.outline,
  stands: tint(KF_LINE.pen, 0.8),
  lot: KF_LINE.storey,
};
/** A shadow's hatch in Kingfisher's line look (SHADOW_KF.nb, SHADOW_KF.onSiteHatch): a line `w` mm wide in `ink` every `pitch` mm, turned `angle` degrees. */
export type ShadeHatch = typeof SHADOW_KF.nb;
/** The pattern of a shadow's hatch, `pid` its id, in a drawing measured in millimetres. */
export const shadeHatch = (pid: string, h: ShadeHatch) => `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="${h.pitch}" height="${h.pitch}" patternTransform="rotate(${h.angle})"><path d="M${h.pitch / 2},0V${h.pitch}" fill="none" stroke="${h.ink}" stroke-width="${h.w}"/></pattern>`;
/** A line that was the page's near black, in Kingfisher's line look: `mm` a quarter wider (SHADOW_KF.wide), to three places. */
export const kfWide = (mm: number) => Math.round(mm * SHADOW_KF.wide * 1000) / 1000;
/** What stands on the site in the sun eye views, its roofs: the darker grey, in Kingfisher's line look its slate blue. */
export const onSiteInk = () => (kfLine() ? SHADOW_KF.stands : shadeFlat().onSite);
/** A row of a shadow diagram that might be built: a scheme's volumes, its roofs, its fill, and the ink of its outline (and of its hatch, where it has one). */
interface ShadowRow { key: string; blocks: Block[]; tiers: { rings: XY[][]; z: number }[]; fill: string; ink: string; hatch?: boolean; /** Its roofs drawn as the building on the site. */ drawn?: boolean; /** The angle of its hatch and the dashes of its line, where they are a path's own (pathLook). */ angle?: number; dash?: number[]; /** Its fill its colour, flat, with no hatch (flatPaths); its ink the darker tone of that colour its line is drawn in. */ flat?: boolean }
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
 * In Canary the rows are flat colour (flatPaths; Z. 2026-12: "the shadow analysis and sun eye view for canary could
 * be different. colourfull withoth hatches like that"): a row's fill is its colour, with no hatch and no pale blue
 * under it, the roofs white in a black line, the larger shadow still under the smaller, and its line in the dashes of
 * its path and the darker tone of its colour (its ink). Of rows whose shadows are one, the last laid shows, and their
 * line takes each one's dashes and ink in turn.
 *
 * The eighth cell is every hour laid together, the darker the longer in shadow. Of one row it is that row's hours
 * laid over each other in its ink; of several, each row's shadow through the day joined: its fill where it adds, and
 * its dashed line round how far it reaches at any hour (rows in flat colour: over the grey, the ground each adds
 * shadow to at any hour, in its colour). What a page says, its measure and its key stand in its
 * heading (`band`), over the plans. (The comparison's legend stood in the first cell, the hours in the seven after:
 * Z. 2026-12, of a path's own page beside it, "this is the better layout placement, but use this graphic and content
 * of the second picture".)
 */
/** Where the shadow page's last strip ends: the pages' last line (Z_BASE) and a little for the strip's descenders. */
let SHADOW_FOOT = Z_BASE + 1.2;
/** Where the frame's shadow plans start, under the band of words that the table makes the deepest. */
const SHADOW_WIDE_TOP = WIDE.top;
/** The room the frame's shadow key takes at the page's foot, under the plans: two rows and a gap over them. */
const SHADOW_KEY_ROOM = WIDE.keyRoom;
function shadowHours(s: FeasibilityStudy, key: string, o: { casters: { ring: XY[]; h: number }[]; onSite?: { ring: XY[]; h: number }[]; rows: ShadowRow[]; suns: Sun[]; top: number;
  strip: (i: number) => { bar?: string; words: string }; band?: (scale: number) => string; /** How much more than the site and its shadows a plan shows, where it is not SHADOW_FLAT's. */ zoomOut?: number }): string {
  // (inside the pages' margins, 12 mm at each side as the text frames, the last strip's foot on the pages' last line:
  // Sami 2026-12-13, "the shadows look very close to the page margin"; the eight ran from the paper's edge to edge)
  // (the frame's: the eight over its figure's box, four by two, the strips under them in its captions' size)
  const fr = frameOn();
  // (and then across the whole sheet, margin to margin, as the booklet's: Sami 2026-12-15, "same as on booklet")
  const COLS = 4, GAP = fr ? 3.35 : 2.4, X0 = fr ? FRAME.left : 12, X1 = fr ? FRAME.right : PAGE_X + PAGE_W - 12, CW = (X1 - X0 + GAP) / COLS, CH = (SHADOW_FOOT - o.top + (fr ? GAP : 0)) / 2, STRIP = fr ? 0 : 13.5;
  // (the booklet's: two plans on each page, the fold kept clear each side, acrossFold)
  const foldRow = fr ? undefined : acrossFold(X0, X1, COLS, GAP);
  const pw = foldRow ? foldRow.w : CW - GAP, ph = fr ? CH - GAP - STRIP : CH - STRIP - 1;
  const hull = (c: { ring: XY[]; h: number }, sun: Sun, z = 0) => shadowHull(c.ring, c.h - z, sun.altitudeDeg, sun.azimuthDeg, 1);
  const boxOf = (rg: XY[]) => ({ x0: Math.min(...rg.map((q) => q.x)), y0: Math.min(...rg.map((q) => q.y)), x1: Math.max(...rg.map((q) => q.x)), y1: Math.max(...rg.map((q) => q.y)) });
  type Bx = ReturnType<typeof boxOf>;
  const meet = (a: Bx, c: Bx) => a.x0 <= c.x1 && c.x0 <= a.x1 && a.y0 <= c.y1 && c.y0 <= a.y1;
  // each row's shadow on the ground, hour by hour, less the ground it stands on (groundPlates): its hatch is the ground
  // beyond its building. Its plate was hatched as its shadow, at noon reading as shadow cast north
  const cast = o.rows.map((row) => o.suns.map((sun) => shadowBeyond(groundShadow(row.blocks, sun), [], groundPlates(row.blocks)).rings));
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
  const at = (i: number) => ({ left: foldRow ? foldRow.left(i) : X0 + (i % COLS) * CW, top: o.top + Math.floor(i / COLS) * CH });
  // (Kingfisher's line look: no line black or grey, SHADOW_KF; each plan's frame its outline blue, the shadows of what
  // stands hatched on white, and the hours laid together in its outline blue)
  const kf = kfLine();
  const cell = (i: number, hour: number | 'all', inner: string) => `<svg class="abs" data-shadow-hour="${hour}" style="left:${at(i).left.toFixed(2)}mm;top:${at(i).top.toFixed(2)}mm" width="${pw}mm" height="${ph.toFixed(2)}mm" viewBox="0 0 ${pw} ${ph.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}" fill="#ffffff"/>${inner}<rect x="0.06" y="0.06" width="${(pw - 0.12).toFixed(2)}" height="${(ph - 0.12).toFixed(2)}" fill="none" stroke="${kf ? SHADOW_KF.edge : '#c9c9c9'}" stroke-width="0.12"/></svg>`;
  // (the frame's hour inside its plan, at the top left on white, and no sun's bearing: Sami 2026-12-15, the hour drawn
  // into the plan's corner and "sun at" struck out; the plans take the strips' room. The hours laid together keep
  // their ramp and its words, under the name)
  const stripFrame = (i: number, name: string, bar: string, words: string) => `<div class="abs" data-shadow-strip="${name}" style="left:${(at(i).left + 0.06).toFixed(2)}mm;top:${(at(i).top + 0.06).toFixed(2)}mm;${bar ? 'width:42mm;' : ''}background:#ffffff;padding:1.6mm 2.4mm 1.4mm;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div style="font-size:10pt;font-weight:700;line-height:1;letter-spacing:0.04em;white-space:nowrap">${esc(name)}</div>${bar ? `<div style="margin-top:1.6mm">${bar}<div style="font-size:7pt;line-height:1.25;margin-top:0.6mm;color:#6f6f6e;letter-spacing:0.04em">${esc(words)}</div></div>` : ''}</div>`;
  const stripSpread = (i: number, name: string, bar: string, words: string) => `<div class="abs" data-shadow-strip="${name}" style="left:${at(i).left.toFixed(2)}mm;top:${(at(i).top + ph + 1.4).toFixed(2)}mm;width:${pw}mm;display:flex;justify-content:space-between;align-items:flex-start;gap:4mm;font-family:${tpl().font};color:${tpl().ink}">`
    + `<div style="font-size:13pt;font-weight:700;line-height:1;white-space:nowrap">${esc(name)}</div><div style="flex:0 0 58mm;text-align:right">${bar}<div style="font-size:6.5pt;line-height:1.3;margin-top:1mm;color:#6f6f6f">${esc(words)}</div></div></div>`;
  const strip = fr ? stripFrame : stripSpread;
  const hatchOf = (pid: string, ink: string, angle = 45) => `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${angle})"><path d="M0.75,0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;
  const reachDash = (row: ShadowRow) => pathDash(row.dash ?? [1.7, 0.9]);
  // (rows in flat colour, flatPaths: the roofs in a black line; and rows whose shadows are one, which a flat fill
  // cannot show both of, each take their turn round the one line, as the sun eye page's outlines do)
  // (Kingfisher's line look: the roofs in its outline blue, a quarter wider than the near black was)
  const flat = o.rows.some((row) => row.flat), roofPen = flat ? SHADOW_FLAT_PEN : kf ? { ink: SHADOW_KF.edge, w: kfWide(0.12) } : { ink: SHADOW_FLAT.line, w: 0.12 };
  const sameShadow = (a: XY[][], c: XY[][]) => a.length === c.length && a.every((rg, k) => rg.length === c[k].length && rg.every((q, j) => Math.abs(q.x - c[k][j].x) < 0.05 && Math.abs(q.y - c[k][j].y) < 0.05));
  const reachOf = (row: ShadowRow, rings: XY[][], all: { row: ShadowRow; rings: XY[][] }[]) => {
    const twins = flat ? all.filter((x) => x.rings.length > 0 && sameShadow(x.rings, rings)).map((x) => x.row).sort((p0, p1) => o.rows.indexOf(p0) - o.rows.indexOf(p1)) : [row];
    return twins.length > 1 ? outlineDash(twins.map((tw) => ({ dash: tw.dash ?? [1.7, 0.9] })), twins.indexOf(row)) : reachDash(row);
  };
  const hoursHtml = o.suns.map((sun, i) => {
    const clipId = `shadow-${key}-${i}`, defs: string[] = [`<clipPath id="${clipId}"><rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}"/></clipPath>`];
    // (the shade of what stands, on the ground and on a roof: the neighbours' the paler grey and what is on the site's
    // the darker; in Kingfisher's line look each its hatch on white, SHADOW_KF, the white hiding a row's shadow where
    // the ground is in shade already, as the grey did. Its pattern defined in the plan once, where the plan has it)
    const hatched = new Set<string>();
    const shade = (site: boolean, d: string, attr = '') => {
      if (!kf) return `<path${attr} d="${d}" fill="${site ? shadeFlat().onSite : shadeFlat().existing}" fill-rule="nonzero"/>`;
      const pid = `${clipId}-${site ? 'os' : 'nb'}`;
      if (!hatched.has(pid)) { hatched.add(pid); defs.push(shadeHatch(pid, site ? SHADOW_KF.onSiteHatch : SHADOW_KF.nb)); }
      return `<path${attr} d="${d}" fill="#ffffff" fill-rule="nonzero"/><path d="${d}" fill="url(#${pid})" fill-rule="nonzero"/>`;
    };
    const here = standing.map((c) => { const hl = hull(c, sun); return hl ? { ...c, hl, cast: boxOf(hl) } : null; }).filter((c): c is NonNullable<typeof c> => !!c && meet(c.cast, frame));
    // (the rows as they are laid, the larger shadow under the smaller; each with its hatch, where it has one)
    const laid = o.rows.map((row, ri) => ({ row, ri, rings: cast[ri][i], whole: shadowBeyond(cast[ri][i]).areaSqm, box: cast[ri][i].length ? boxOf(cast[ri][i].flat()) : null })).sort((p0, p1) => p1.whole - p0.whole);
    laid.forEach(({ row, ri }) => { if (row.hatch) defs.push(hatchOf(`${clipId}-h${ri}`, row.ink, row.angle)); });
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
      const grey = (site: boolean) => { const hs = taller.filter((x) => x.c.site === site).map((x) => x.hl); return hs.length ? shade(site, hs.map(path).join('')) : ''; };
      return `<g clip-path="url(#${rid})" data-shadow-on-roof="${ownRow === undefined ? 'town' : ownRow < 0 ? 'site' : 'scheme'}">`
        + mine.map(({ row, ri, rings: rs }) => (ownRow === undefined ? rowFill(row, ri, rs.map(path).join(''), 'evenodd') : `<path d="${rs.map(path).join('')}" fill="${roofTintShade(row)}" fill-rule="evenodd"/>`)).join('')
        + grey(true) + grey(false) + `</g>`;
    };
    const ground = (site: boolean) => { const hs = here.filter((c) => c.site === site).map((c) => c.hl); return hs.length ? shade(site, hs.map(path).join(''), ` data-shadow-ground="${site ? 'on_site' : 'existing'}"`) : ''; };
    const body = laid.map(({ row, ri, rings }) => (rings.length ? `<g data-shadow-row="${row.key}">${rowFill(row, ri, rings.map(path).join(''), 'evenodd')}</g>` : '')).join('')
      + ground(true) + ground(false)
      // (a roof on the site takes no row's shade: a row stands where it does, and would shade it whole)
      + roofs.map((c, ci) => `<path d="${path(c.ring)}" fill="${SHADOW_FLAT.roof}"/>${shadeOn([c.ring], c.h, `${clipId}-r${ci}`, c.site ? -1 : undefined)}<path data-shadow-roof="1" d="${path(c.ring)}" fill="none" stroke="${roofPen.ink}" stroke-width="${roofPen.w}" stroke-linejoin="round"/>`).join('')
      + o.rows.map((row, ri) => (row.drawn ? row.tiers.map((tr, ti) => `<path data-shadow-scheme="${row.key}" d="${tr.rings.map(path).join('')}" fill="${roofTint(row)}" fill-rule="evenodd"/>${shadeOn(tr.rings, tr.z, `${clipId}-t${ri}-${ti}`, ri)}`
        + `<path d="${tr.rings.map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.35" stroke-linejoin="round"/>`).join('') : '')).join('')
      + laid.map(({ row, rings }) => (rings.length ? `<path data-shadow-reach="${row.key}" d="${outer(rings).map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${reachOf(row, rings, laid)}" stroke-linejoin="round"/>` : '')).join('')
      + siteLine;
    const st = o.strip(i);
    return cell(i, i, `<defs>${defs.join('')}</defs><g clip-path="url(#${clipId})">${body}</g>`) + strip(i, clock(sun.clockMin), st.bar ?? '', st.words);
  }).join('');
  // the eighth: every hour laid together
  const lid = `shadow-${key}-all`, hereAt = (sun: Sun) => standing.map((c) => hull(c, sun)).filter((hl): hl is XY[] => !!hl && meet(boxOf(hl), frame));
  const greyLayers = o.suns.map((sun) => `<g data-shadow-layer="existing" opacity="${SHADOW_FLAT.layerAlpha}" style="mix-blend-mode:multiply"><path d="${hereAt(sun).map(path).join('')}" fill="${kf ? SHADOW_KF.layer : shadeFlat().layer}" fill-rule="nonzero"/></g>`).join('');
  const whiteRoofs = roofs.map((c) => `<path d="${path(c.ring)}" fill="${SHADOW_FLAT.roof}" stroke="${roofPen.ink}" stroke-width="${roofPen.w}" stroke-linejoin="round"/>`).join('');
  const frameClip = `<clipPath id="${lid}"><rect x="0" y="0" width="${pw}" height="${ph.toFixed(2)}"/></clipPath>`;
  let laidAll: string, allWords: string;
  if (flat) {
    // (rows in flat colour: the grey of what stands through the day, and over it, flat, the ground each row adds
    // shadow to at any of the hours, the larger under the smaller: under the grey its colour would be a darker one
    // at every step, no longer its own; and its line round how far it reaches at any hour)
    const theirs = o.suns.map((sun) => hereAt(sun));
    const day = o.rows.map((row, ri) => { const rings = shadeLevels(cast[ri].map((rs) => ({ solid: [], evenOdd: rs })))[0] ?? []; return { row, ri, rings, adds: addedGround(cast[ri], theirs), whole: shadowBeyond(rings).areaSqm }; }).sort((p0, p1) => p1.whole - p0.whole);
    laidAll = `<defs>${frameClip}</defs><g clip-path="url(#${lid})">` + greyLayers
      + day.map(({ row, adds }) => (adds.length ? `<g data-shadow-day="${row.key}"><path d="${adds.map(path).join('')}" fill="${row.fill}" fill-rule="evenodd"/></g>` : '')).join('')
      + whiteRoofs
      + day.map(({ row, rings }) => (rings.length ? `<path data-shadow-reach="${row.key}" d="${outer(rings).map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${reachOf(row, rings, day)}" stroke-linejoin="round"/>` : '')).join('')
      + siteLine + `</g>`;
    allWords = terse() ? 'all hours: darker is longer in shade' : 'all hours overlaid: darker grey is longer in shade; colour is shadow an option adds; a line marks its reach';
  } else if (o.rows.length > 1) {
    // (several rows: each one's shadow through the day joined, the larger under the smaller, under the grey of what
    // stands; and its line round how far it reaches at any hour)
    const day = o.rows.map((row, ri) => { const rings = shadeLevels(cast[ri].map((rs) => ({ solid: [], evenOdd: rs })))[0] ?? []; return { row, ri, rings, whole: shadowBeyond(rings).areaSqm }; }).sort((p0, p1) => p1.whole - p0.whole);
    laidAll = `<defs>${frameClip}${day.map(({ row, ri }) => (row.hatch ? hatchOf(`${lid}-h${ri}`, row.ink, row.angle) : '')).join('')}</defs><g clip-path="url(#${lid})">`
      + day.map(({ row, ri, rings }) => (rings.length ? `<g data-shadow-day="${row.key}"><path d="${rings.map(path).join('')}" fill="${row.fill}" fill-rule="evenodd"/>${row.hatch ? `<path d="${rings.map(path).join('')}" fill="url(#${lid}-h${ri})" fill-rule="evenodd"/>` : ''}</g>` : '')).join('')
      + greyLayers + whiteRoofs
      + day.map(({ row, rings }) => (rings.length ? `<path data-shadow-reach="${row.key}" d="${outer(rings).map(path).join('')}" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${reachDash(row)}" stroke-linejoin="round"/>` : '')).join('')
      + siteLine + `</g>`;
    allWords = terse() ? 'all hours: darker is longer in shade' : 'all hours overlaid: darker is longer in shade; a line marks each option\'s furthest shadow over the day';
  } else {
    laidAll = `<defs>${frameClip}</defs><g clip-path="url(#${lid})">`
      + o.suns.map((_, i) => o.rows.map((row, ri) => (cast[ri][i].length ? `<g data-shadow-layer="${row.key}" opacity="${SHADOW_FLAT.layerAlpha}" style="mix-blend-mode:multiply"><path d="${cast[ri][i].map(path).join('')}" fill="${row.ink}" fill-rule="evenodd"/></g>` : '')).join('')).join('')
      + greyLayers + whiteRoofs
      + o.rows.map((row) => (row.drawn ? row.tiers.map((tr) => `<path d="${tr.rings.map(path).join('')}" fill="${roofTint(row)}" fill-rule="evenodd" stroke="${row.ink}" stroke-width="0.35" stroke-linejoin="round"/>`).join('') : '')).join('') + siteLine + `</g>`;
    allWords = 'all hours overlaid: darker is longer in shade';
  }
  const ramp = `<div style="display:flex;height:2.2mm">${o.suns.map((_, i) => `<div style="flex:1;background:${mix('#ffffff', kf ? SHADOW_KF.layer : shadeFlat().layer, 1 - (1 - SHADOW_FLAT.layerAlpha) ** (i + 1))}"></div>`).join('')}</div>`;
  const lastHtml = cell(o.suns.length, 'all', laidAll) + strip(o.suns.length, `${clock(o.suns[0].clockMin)} – ${clock(o.suns[o.suns.length - 1].clockMin)}`, ramp, allWords);
  return (o.band ? o.band(scale) : '') + hoursHtml + lastHtml;
}
/** A swatch of a shadow diagram's key, 6 × 3.6, and a row of it. */
export const shadowKey = (sw: string, words: string) => `<div style="display:flex;align-items:flex-start;gap:2.2mm;margin-top:1.4mm"><svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none">${sw}</svg><span style="font-size:6pt;letter-spacing:0.08em;text-transform:uppercase;line-height:1.3;padding-top:0.3mm">${esc(words)}</span></div>`;
const shadowRowSwatch = (row: ShadowRow, i: number) => (row.flat
  // (a row in flat colour: a block of its colour, and its line, in its dashes and the darker tone of it, running on round the ground past it)
  ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(row.dash ?? [1.7, 0.9], 0.7)}"/><rect data-shadow-key="${row.key}" x="0.3" y="0.4" width="3.3" height="2.8" fill="${row.fill}"/>`
  : shadowRowHatched(row, i));
const shadowRowHatched = (row: ShadowRow, i: number) => `${row.hatch ? `<defs><pattern id="legend-hatch-${row.key}-${i}" patternUnits="userSpaceOnUse" width="1.5" height="1.5" patternTransform="rotate(${row.angle ?? 45})"><path d="M0.75,0V1.5" fill="none" stroke="${row.ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern></defs>` : ''}`
  + `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${row.fill}"/>${row.hatch ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="url(#legend-hatch-${row.key}-${i})"/>` : ''}<rect data-shadow-key="${row.key}" x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${row.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(row.dash ?? [1.7, 0.9], 0.7)}"/>`;
/** A shadow's hatch on white as a key draws it, in a swatch (6 × 3.6) or a table's chip (2.2 square): `pid` its pattern's id. */
const hatchSwatch = (pid: string, h: ShadeHatch, at = { x: 0.2, y: 0.3, w: 5.6, h: 3 }) => `<defs>${shadeHatch(pid, h)}</defs><rect x="${at.x}" y="${at.y}" width="${at.w}" height="${at.h}" fill="#ffffff"/><rect x="${at.x}" y="${at.y}" width="${at.w}" height="${at.h}" fill="url(#${pid})"/>`;
/**
 * The shade of what stands, keyed as the plans draw it: the neighbours' and what is on the site's (`onSite`), each in
 * its grey; in Kingfisher's line look each its hatch on white (SHADOW_KF), its pattern's id the page's (`key`).
 */
const shadowGreyKeys = (onSite: boolean, key: string) => (kfLine()
  ? shadowKey(hatchSwatch(`shadow-${key}-key-nb`, SHADOW_KF.nb), 'Existing neighbouring buildings') + (onSite ? shadowKey(hatchSwatch(`shadow-${key}-key-os`, SHADOW_KF.onSiteHatch), 'Existing buildings on site') : '')
  : shadowKey(`<rect x="0.2" y="0.3" width="5.6" height="3" fill="${shadeFlat().existing}"/>`, 'Existing neighbouring buildings')
    + (onSite ? shadowKey(`<rect x="0.2" y="0.3" width="5.6" height="3" fill="${shadeFlat().onSite}"/>`, 'Existing buildings on site') : ''));
const shadowSiteKey = (scale: number) => shadowKey(`<rect x="0.4" y="0.5" width="5.2" height="2.6" fill="none" stroke="${siteLineInk()}" stroke-width="0.4" stroke-dasharray="1.3 0.4 0.35 0.4"/>`, `The site · plans ${scaleWords(scale)}, north up`);
/** The ground a scheme stands on: the plates of its volumes that rise from the ground, each a shape of rings (even-odd). */
const groundPlates = (blocks: Block[]): XY[][][] => blocks.filter((bl) => bl.z0 < 0.01).map((bl) => bl.rings);
/** A scheme as a row of a shadow diagram: its volumes and its roofs. */
const shadowRowOf = (y: FeasibilityResult, key: string, look: { fill: string; ink: string; hatch?: boolean; drawn?: boolean; angle?: number; dash?: number[]; flat?: boolean }): ShadowRow => ({ key, blocks: schemeBlocks(y), ...look,
  tiers: y.tiers.filter((tr) => Math.min(tr.to, y.storeys) >= tr.from && tr.plate.some((rg) => rg.length >= 3)).map((tr) => ({ rings: tr.plate, z: storeyZ(y).top(Math.min(tr.to, y.storeys)) })) });

/**
 * Every path's shadow on one spread, as the office's shadow sheet from loriini compares its envelopes (Z. 2026-12:
 * "is it possible to do shadow analysis for all scenarios? very similarly like loriini makes?"; and that sheet, "look
 * at this": seven plans of 21 June under a shadow legend, existing neighbouring buildings and an envelope a row).
 * What stands is grey and adds up: the neighbouring buildings, and darker what is on the site where the neighbours
 * cast nothing. What might be built is compared: each path's envelope cast against everything standing and against
 * no other path, the ground it stands on left out, the smaller of two shadows laid over the larger, and outlined,
 * dashed, by its whole shadow.
 *
 * It is the deck's one shadow page, the shadow compliance of every path (Z. 2026-12: "there will be one shadow
 * analysis for all options together"): a path's own shadow page, after its spread, is gone, and what it tested is
 * here, a row a path in the heading's table: the ground it adds shadow to at 9 am, 12 pm and 3 pm, the lots, heritage
 * items and parks it shades, the lots it takes below the neighbours' hours of sun, and ADG 3B-2's mark. Every path is
 * hatched in its ink over the pale blue, a dashed line round it, none solid (Z. 2026-12, of the shadow diagram: "you
 * presented option with hatches without blue fill - I like that one more than the current one"); in Canary each is
 * its colour, flat, with no hatch, and the table's chips and the legend's swatches the same solid colour (Z. 2026-12:
 * "the shadow analysis and sun eye view for canary could be different. colourfull withoth hatches like that"; and
 * that colour light, "canary is too dark. use different colours for shadow and sun eye"). The
 * inks are comparedPaths', which the other every-path pages share. The page is laid out as a path's own shadow page was: what
 * it says under the heading, the table and the shadow legend over the right page, and eight plans under them, 9 am to
 * 3 pm and the day laid together.
 */
function shadowAnalysisSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entries: DeckEntry[], n: number, last: number): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const pts = b.siteRing.slice(0, -1);
  const lat = pts.reduce((sum, q) => sum + q[1], 0) / pts.length, lon = pts.reduce((sum, q) => sum + q[0], 0) / pts.length;
  const suns = winterSun(lat, lon, [9, 10, 11, 12, 13, 14, 15].map((hr) => hr * 60));
  const page = (k: number) => String(k).padStart(2, '0');
  const casters = b.context.map((cb) => ({ ring: (cb.rings[0] ?? []).map(([x, yy]) => s.toLocal(x, yy)), h: cb.known && cb.heightM > 0 ? cb.heightM : UNKNOWN_HEIGHT_M })).filter((c) => c.ring.length >= 3);
  const onSite = standingOf(b, s).flatMap((e) => e.rings.map((ring) => ({ ring, h: standsHeightOf(e) })));
  // the paths compared, each hatched in its ink over the pale blue; in flat colour (flatPaths), each its colour, its line in the darker tone of it
  const rows = comparedPaths(entries).map((c) => ({ id: c.id, page: c.e.page, y: c.e.test.ps.y, ps: c.e.test.ps,
    row: shadowRowOf(c.e.test.ps.y, c.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), c.flat ? { fill: c.fill!, ink: c.ink, flat: true, angle: c.angle, dash: c.dash } : { fill: INK.blue.light, ink: c.ink, hatch: true, angle: c.angle, dash: c.dash }), look: { ink: c.ink, angle: c.angle, dash: c.dash, fill: c.fill } }));
  // what stands, where it is tested: its own shadow's figures, by the grey it is drawn in
  const stands = entries.find((e) => e.p.sc.id === 'standsToday')?.test?.ps;
  // (what stands as one model for the whole of its row: its square metres cast from the blocks its lots and its mark
  // are (pathSun's, at its measured heights), else from what is drawn on the site, at the same heights)
  const standsBlocks: Block[] = stands ? schemeBlocks(stands.y) : onSite.map((c) => ({ rings: [c.ring], z0: 0, z1: c.h }));
  // the ground each adds shadow to, on the hour, beyond its own footprint (groundPlates): a path's against everything
  // standing, what is on the site against the neighbours. Each was charged for the ground its own building stands on,
  // a quarter to four fifths of its figure
  const at = [0, 3, 6].filter((i) => i < suns.length);
  const hull = (c: { ring: XY[]; h: number }, sun: Sun) => shadowHull(c.ring, c.h, sun.altitudeDeg, sun.azimuthDeg, 1);
  const hullsOf = (cs: { ring: XY[]; h: number }[], sun: Sun) => cs.map((c) => hull(c, sun)).filter((hl): hl is XY[] => !!hl);
  const adds = at.map((i) => { const existing = hullsOf(casters, suns[i]), site = hullsOf(onSite, suns[i]);
    return { sun: suns[i], site: standsBlocks.length ? shadowBeyond(groundShadow(standsBlocks, suns[i]), existing, groundPlates(standsBlocks)).areaSqm : 0,
      rows: rows.map((r) => shadowBeyond(groundShadow(r.row.blocks, suns[i]), [...existing, ...site], groundPlates(r.row.blocks)).areaSqm) }; });
  const chip = (ink: string) => `<span style="display:inline-block;width:2.2mm;height:2.2mm;background:${ink};margin-right:1.6mm;vertical-align:-0.2mm"></span>`;
  // (the page's key, which its plans' ids and its keys' are named by)
  const key = 'all';
  // (what stands' chip: its shade as the plans draw it, the darker grey; in Kingfisher's line look its hatch on white, SHADOW_KF)
  const standsChip = kfLine() ? `<svg data-shadow-chip="on_site" width="2.2mm" height="2.2mm" viewBox="0 0 2.2 2.2" style="display:inline-block;margin-right:1.6mm;vertical-align:-0.2mm">${hatchSwatch(`shadow-${key}-chip-os`, SHADOW_KF.onSiteHatch, { x: 0, y: 0, w: 2.2, h: 2.2 })}</svg>`
    : chip(shadeFlat().onSite);
  // (the square metres bare, the table's note saying what they are: the band is narrow, and holds seven columns)
  const said = (v: number) => esc(v >= 0.5 ? fmt(Math.round(v)) : 'none');
  // ADG 3B-2 as a path's own shadow page counted it: the land it shades between 9 am and 3 pm, and the lots it takes
  // below the neighbours' hours of sun on half their open ground
  const hours = sunRule(b).neighbourHours;
  const shades = (ps?: PathSun) => (!ps?.shadow ? '—' : !SHADE_KINDS.some((k) => ps.measured[k]) ? 'not measured' : esc(shadowShort(ps)));
  const below = (ps?: PathSun) => (!ps?.shadow || !ps.measured.home ? '—' : ps.shadow.shaded.home && ps.shadow.homes.fallBelow ? fmt(ps.shadow.homes.fallBelow) : 'none');
  // (a row a line where it can be: the names short, the band's table given the width the legend can spare)
  const addsTable = ytable([{ head: 'New shadow, m²', w: '38mm' }, ...adds.map((a) => ({ head: clock(a.sun.clockMin), r: true, w: '11mm' })), { head: 'Shades' }, { head: `Below ${hours} h`, r: true, w: '14mm' }, { head: '', w: '4mm' }], [
    ...(onSite.length ? [{ cells: [`${standsChip}Existing buildings`, ...adds.map((a) => said(a.site)), shades(stands), below(stands), stands ? okMark(shadowOk(stands)) : ''] }] : []),
    ...rows.map((r, ri) => ({ cells: [`${pathChip(`shadow-chip-${r.row.key}`, r.look)}${esc(TEST_NAME[r.id])}`, ...adds.map((a) => said(a.rows[ri])), shades(r.ps), below(r.ps), okMark(shadowOk(r.ps))] })),
  ], true);
  // what the page says: the path that adds the most, and the one that adds the least, each at its worst of the three hours
  // (a name inside a sentence: its first letter small, an acronym's kept, "TOD controls")
  const worst = rows.map((r, ri) => adds.reduce((best, ad) => (ad.rows[ri] > best.sqm ? { sqm: ad.rows[ri], at: ad.sun.clockMin } : best), { sqm: 0, at: adds[0]?.sun.clockMin ?? 0 })).map((w, ri) => ({ ...w, name: TEST_NAME[rows[ri].id], id: rows[ri].id }))
    .sort((p0, p1) => p1.sqm - p0.sqm);
  const most = worst[0], least = worst[worst.length - 1];
  // (one path alone, drawn since the page is the deck's only shadow, is not compared with itself)
  const says = !most || most.sqm < 0.5 ? (worst.length === 1 ? `${most?.name ?? 'The option'} adds no new shadow at 9 am, 12 pm or 3 pm.` : 'No option adds new shadow at 9 am, 12 pm or 3 pm.')
    : worst.length === 1 ? `${most.name} adds new shadow: at most ${area(most.sqm)}, at ${clock(most.at)}.`
    // (of two paths, the one adds more than the other, not "the most" and "the least")
    : worst.length === 2 ? `Of the two options, ${TEST_NAME[most.id]} adds more new shadow: ${area(most.sqm)} at ${clock(most.at)}. ${least.name} adds ${least.sqm >= 0.5 ? `${area(least.sqm)} at ${clock(least.at)}` : 'none'}.`
    : `Of the ${worst.length} options, ${TEST_NAME[most.id]} adds the most new shadow: ${area(most.sqm)} at ${clock(most.at)}. ${least.name} adds the least: ${least.sqm >= 0.5 ? `${area(least.sqm)} at ${clock(least.at)}` : 'none'}.`;
  // paths that build the very same envelope cast the same shadow: the plans show only the last of them, laid over the
  // others (the larger shadow under the smaller, and of two alike the later over), so the page says so, as the sun
  // eye page does of its views
  const shapeOf = (bs: Block[]) => JSON.stringify(bs.map((bl) => [bl.rings.map((rg) => rg.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`)), bl.z0.toFixed(1), bl.z1.toFixed(1)]));
  const alike = new Map<string, typeof rows>();
  for (const r of rows) { const k = shapeOf(r.row.blocks); (alike.get(k) ?? alike.set(k, []).get(k)!).push(r); }
  const twins = [...alike.values()].filter((g) => g.length > 1).map((g) => {
    const under = g.slice(0, -1).map((r) => TEST_NAME[r.id]), over = TEST_NAME[g[g.length - 1].id];
    // (in flat colour the one shadow is the last's colour, and its line takes each path's dashes in turn, in its ink)
    return `${andList([...under, over])} have the same envelope, drawn once in the plans${flatPaths() ? `: the shadow in the colour of ${over}, its line in ${g.length > 2 ? 'all their colours' : 'both colours'}` : ''}.`;
  }).join(' ');
  // (Kingfisher's line look hatches the shadows of what stands on white, the neighbours' in a pale blue and what is on the site's in its slate blue: SHADOW_KF)
  const note = terse() ? `21 June, on the hour. Indicative. Assumptions: page ${page(last)}.` : `Drawn as a lodged shadow diagram. ${kfLine() ? `Pale blue hatch is existing shadow${onSite.length ? ', slate blue hatch from buildings on site' : ''}` : flamingoShade() ? 'Peach is existing shadow' : 'Grey is existing shadow'}. An option's ${flatPaths() ? 'colour' : 'coloured hatch'} is ground outside its footprint that only it shades. A dashed line marks how far its shadow reaches. Smaller shadows lie over larger ones. Mid winter, on the hour, AEST. Recorded heights, or two storeys if not recorded. Flat ground, no trees. Roofs are shaded at their own height. Indicative, for the design to confirm. All assumptions are on page ${page(last)}.`;
  const tableNote = terse() ? `New shadow: m² outside existing shade. Below ${hours} h: lots left with under ${hours} h of sun on half their open ground.${twins ? ` ${twins}` : ''}` : `New shadow: ground, in m², shaded on 21 June outside a building's footprint and not already shaded by the neighbours or, for an option, the existing buildings. Shades: lots, heritage items and parks it adds shadow to, 9 am – 3 pm${b.heritageItems ? '' : ' (heritage items not measured: no outlines of them in the data)'}. Below ${hours} h: lots it leaves with under ${hours} hours of sun on half their open ground, a common DCP test. ADG 3B-2 asks that overshadowing be minimised: any added shadow gets a dash, not a tick.${twins ? ` ${twins}` : ''}`;
  // (the tallest path's shadow sets the frame, so less is added round it than round one path's own)
  const figureHtml = shadowHours(s, key, { casters, onSite, rows: rows.map((r) => r.row), suns, top: frameOn() ? SHADOW_WIDE_TOP : 67, zoomOut: 1.15,
    strip: (i) => ({ words: `sun at ${Math.round(suns[i].azimuthDeg)}°, ${Math.round(suns[i].altitudeDeg)}° up` }),
    // (the frame's band over the plans, as the booklet's: the key and the note in the number's column, the lead in the
    // title's, the subtitle in the sources', and no table: Sami 2026-12-15 marked it "not needed", the lead saying
    // what it shows; what the lead's square metres are goes up in the header, where the sources stand)
    // (the key in two columns filled down, a grid, as columns let the first key's space over it fall in one and not the other)
    // (and the key at the foot of the page, under the plans, in rows across four columns: Sami 2026-12-15, "put
    // legend to the bottom. but it in a row probably into 4 columns"; the note alone over the plans)
    band: frameOn() ? (scale) => `<div class="abs" data-shadow-legend="1" style="left:${FRAME.left}mm;bottom:${(297 - FRAME.base).toFixed(2)}mm;width:${FRAME.right - FRAME.left}mm;display:grid;grid-template-columns:repeat(4, 1fr);grid-auto-flow:column;grid-template-rows:repeat(${Math.ceil(((onSite.length ? 2 : 1) + rows.length + 1) / 4)}, auto);column-gap:${FRAME.gap}mm;font-family:${tpl().font};color:${tpl().ink}">`
      + shadowGreyKeys(onSite.length > 0, key)
      + rows.map((r, i) => shadowKey(shadowRowSwatch(r.row, i), terse() ? `${TEST_NAME[r.id]} · ${r.y.storeys} st · ${page(r.page)}` : `${TEST_NAME[r.id]}: ${r.y.storeys}-storey envelope, ${m1(r.y.heightM)} · page ${page(r.page)}`)).join('')
      + shadowSiteKey(scale) + `</div>`

    : (scale) => `<div class="abs" data-shadow-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:#8a8a8a;font-family:${tpl().font}">${esc(note)}</div>`
      + `<div class="abs" data-shadow-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${SAYS_INK};font-family:${tpl().font}">${esc(says)}</div>`
      + `<div class="abs" data-shadow-band="1" style="left:${PAGE_X + 12}mm;top:9mm;width:${PAGE_W - 24}mm;display:flex;gap:5mm;align-items:flex-start;font-family:${tpl().font};color:${tpl().ink}">`
      + `<div data-shadow-adds="1" style="flex:1;min-width:0">${addsTable}<div style="font-size:6pt;line-height:1.35;margin-top:1.8mm;color:#8a8a8a">${esc(tied(tableNote))}</div></div>`
      + `<div data-shadow-legend="1" style="flex:0 0 66mm"><div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Legend</div>`
      + shadowGreyKeys(onSite.length > 0, key)
      + rows.map((r, i) => shadowKey(shadowRowSwatch(r.row, i), terse() ? `${TEST_NAME[r.id]} · ${r.y.storeys} st · ${page(r.page)}` : `${TEST_NAME[r.id]}: ${r.y.storeys}-storey envelope, ${m1(r.y.heightM)} · page ${page(r.page)}`)).join('')
      + shadowSiteKey(scale) + `</div></div>` });
  return { id: `${page(n)}_shadow_compliance`, title: 'Shadow compliance', subtitle: subtitleOf(b, s), textHtml: '', figureHtml, full: true, wide: 'right', headNote: frameOn() ? tied(note) : undefined, narrative: frameOn() ? says : undefined, accent: inks().accent, sources: '' };
}

/** How the separations were read, for a compliance spread's sources line. */
const SEPARATION_NOTE = 'Building separation is the shortest distance in plan from each built tier to each building facing one of its walls within 24 m, over the storeys they share. ADG 3F-1 requires 12, 18 and 24 m between habitable rooms, or 9, 13.5 and 18 m where one wall is blank. Buildings meeting only corner to corner are not measured, nor are those across a street (the street and DCP govern). A neighbour\'s storeys are its height divided by 3.1 m.';

const COUNT_WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** What stands today: the building or buildings on the site, set against the paths. */
function standingSlide(b: FeasibilityBundle, s0: FeasibilityStudy, paths: Path[], n: number, refs: PathRefs = {}, ps?: PathSun): Slide {
  const A = b.siteAreaSqm ?? 0, c = b.controls;
  // (what stands today, among the town as it stands: no future round it)
  const s = studyFor(b, s0, 'standsToday');
  const ex = existingSummary(b.existing ?? [])!;
  const standing = standingOf(b, s);
  const floor = standsFloor(s, ex);
  const figs = zFigures([
    ['buildings', fmt(ex.count)],
    ['storeys · height', ex.storeys ? `~${ex.storeys}${ex.heightM ? ` · ${m1(Math.round(ex.heightM * 10) / 10)}` : ''}` : 'not recorded'],
    ['footprint', area(ex.footprintSqm)],
  ], [
    ['gross building area', ex.gbaSqm ? `≈ ${area(ex.gbaSqm)}` : 'unknown without a height'],
    floor && !floor.gba ? ['floor area · FSR', `≈ ${area(floor.sqm)}${A ? ` · ≈ ${ratio(floor.sqm, A)}` : ''}`] : ['FSR', ex.gbaSqm && A ? about(ex.gbaSqm, A) : '—'],
    ['LEP allows', c.fsr ? `${c.fsr.toFixed(2)}:1${A ? ` · ${area(c.fsr * A)}` : ''}` : 'no FSR mapped'],
  ], 9.6);
  // (its separations, which its plan page tested: what stands has no floors' page to hold them)
  const blocks = [zBlock('Existing buildings', figs), ...(ps ? [zBlock('Against the criteria', ytable([{ head: 'Criterion', w: '38mm' }, { head: 'Required', w: '50mm' }, { head: 'Existing' }, { head: '', w: '5mm' }], [separationRow(ps)], true))] : []), ...pathBars(b, s, paths)];
  const fromMeshes = standingFromMeshes(b);
  const unrecorded = standsUnrecorded(b);
  const figures = schemeFigures(b, s, { standing }, 'standing', !standing.length ? 'no outline of them in the data' : unrecorded === 'all' ? 'drawn at two storeys (height not recorded), in context'
    : `${fromMeshes.height ? 'heights from Google 3D Tiles' : 'recorded heights'}${unrecorded === 'some' ? ' (two storeys where not recorded)' : ''}, in context`, 'Existing buildings on site', refs.camera);
  const others = paths.filter((p) => p.y && p.sc.id !== 'rebuiltAsStands');
  const best = Math.max(...others.map((p) => p.y!.gba), 0);
  // the path that holds the most, to set what stands against: by name, and never "0 m²" where the LEP's own gives none
  const top = [...others].sort((p, q) => q.y!.gfa - p.y!.gfa)[0];
  // (no fallback word for the storeys: the sentence says "with no recorded height")
  const storeysSaid = standsStoreysSaid(b, ex);
  const lep = c.fsr ? `${c.fsr.toFixed(2)}:1` : '';
  const times = top?.y?.gfa && floor ? top.y.gfa / floor.sqm : 0;
  const narrative = brief([
    `${ex.count === 1 ? 'A building' : `${COUNT_WORD[ex.count] ?? ex.count} buildings`} ${storeysSaid ? `of ${storeysSaid}` : 'with no recorded height'} ${ex.count === 1 ? 'covers' : 'cover'} ${area(ex.footprintSqm)} of the site${ex.gbaSqm ? (floor && !floor.gba
      ? `, with about ${area(ex.gbaSqm)} of gross building area. ${ex.count === 1 ? 'Its' : 'Their'} floor area is about ${area(floor.sqm)}${A ? `, an FSR of ${ratio(floor.sqm, A)}` : ''}${lep ? ` against the LEP's ${lep}` : ''}.`
      : `, with about ${area(ex.gbaSqm)} of gross building area${A ? ` (${about(ex.gbaSqm, A)})` : ''}${lep ? `, against the LEP's ${lep}` : ''}.`)
      : `.${lep ? ` The LEP allows an FSR of ${lep}.` : ''}`}`,
    s.noScheme ? `The controls give no scheme to compare it with${s.noScheme === 'noHeight' ? '. The LEP maps no height of building here' : ''}.`
    : ex.gbaSqm && ex.gbaSqm > best
      ? `It exceeds today's controls, which have tightened since it was built. Redeveloping within them would reduce the floor area.${s.retained ? ' That floor area need not be lost: the next spread keeps it, or rebuilds it to its own envelope.' : ' Its value lies in the existing buildings.'}`
      : top?.y?.gfa && floor ? `${SCENARIO_TITLE[top.sc.id]} allows ${area(top.y.gfa)}, about ${fmt(times, times >= 10 ? 0 : 1)} times as much.` : '',
  ]);
  // The storeys of a building with a height and no count, as standingStoreys reads them and from its own constants, so a
  // reader can redo them: the roof allowance off the height, the rest by the floor to floor, rounded, one at least, and
  // the site's own heights worked (four at most, the tallest first). The note said "the height at 3.1m a storey", the
  // roof having come off the height before it was divided, so it no longer said how 4.9 m read as one storey.
  const byHeight = (b.existing ?? []).filter((e) => !e.storeys && e.heightM && e.heightM > 0).sort((p, q) => q.heightM! - p.heightM!);
  const worked = byHeight.length <= 4 ? byHeight : byHeight.slice(0, 1);
  const reads = worked.map((e, i) => `${m1(Math.round(e.heightM! * 10) / 10)} ${i ? `as ${standingStoreys(e)}` : `reads as ${storeyWord(standingStoreys(e)!)}`}`);
  const storeyRule = byHeight.length
    ? ` ${byHeight.length < (b.existing ?? []).length ? 'Where no storey count is recorded, storeys are' : 'Storeys are'} the height less ${m1(DEFAULT_ASSUMPTIONS.roofAllowance)} for the roof, divided by ${m1(ex.storeyM)} per storey${(b.existing ?? []).some((e) => e.kind) ? ` (the source gives the use as ${(b.existing ?? []).map((e) => e.kind).filter(Boolean).join(', ')})` : ' (an apartment storey, as the source gives no use)'}, rounded, and at least one: ${reads.length > 1 ? `${reads.slice(0, -1).join(', ')} and ${reads[reads.length - 1]}` : reads[0]}.`
    : '';
  return { id: `${String(n).padStart(2, '0')}_stands_today`, title: SCENARIO_TITLE.standsToday, subtitle: subtitleOf(b, s), textHtml: '', figureHtml: zFlow(blocks) + figures.html, full: true,
    narrative, accent: inks().accent, legend: schemeLegend(b, s, undefined, standing.length > 0, figures.kerbs, figures.html, figures.seen),
    sources: `${fromMeshes.traced
      ? `The existing buildings are traced from Google's Photorealistic 3D Tiles (${meshCredits(b)}), footprint and height, where the footprint sources (${footprintSources(b)}) show no building on the lot.`
      : `Existing footprints are as recorded (${footprintSources(b)})${fromMeshes.height ? `. The sources give no height, so heights are from Google's Photorealistic 3D Tiles (${meshCredits(b)}).` : ', with recorded heights.'}`}${storeyRule} Floor area is each footprint times its storeys: indicative, not a survey.${b.mesh?.heights ? ` Neighbours' heights missing from the sources are also from the 3D Tiles.` : ''}${ps ? ` ${SEPARATION_NOTE}` : ''}${refsNote(refs)}` };
}

/**
 * The last spread: the assumptions on the left, the controls table in full on the right.
 *
 * The assumptions are those of the paths drawn: the scheme within the controls', and where the zone takes no
 * building type the study draws, the paths' that are drawn; the rows for apartments (their efficiency, the mix, the
 * plates, the sun) wherever a path drawn holds any. They were the scheme within the controls' alone, so a low
 * density zone's page, the scheme within the controls none, gave the commercial efficiencies (GFA 85% of GBA, NLA 90%)
 * and no mix or sun, where every path it drew was apartments at 72.5% and 85%, in the mix its pages give.
 */
function controlsSlide(b: FeasibilityBundle, s: FeasibilityStudy, n: number, paths: Path[] = pathsOf(b, s)): Slide {
  const drawn = paths.filter((p) => p.y && p.y.storeys > 0).map((p) => p.y!);
  const flats = (r: FeasibilityResult) => r.archetype === 'residential' || r.archetype === 'mixed';
  // (the paths share the study's assumptions, but for the low and mid-rise path's roof: the study's are the base's)
  const y = s.base.archetype !== 'none' ? s.base : drawn.find(flats) ?? drawn[0] ?? s.base, a = s.base.assumptions;
  const apartments = flats(y) || drawn.some((r) => r.units.total > 0);
  const withApartments = drawn.some((r) => r.units.total > 0);
  // the uses the drawn paths put floor area to, beside the apartments: a commercial scheme's, or a TOD path's shops
  const retail = y.archetype === 'mixed' || drawn.some((r) => r.gfaByUse.retail > 0);
  const commercial = apartments && drawn.some((r) => r.gfaByUse.commercial > 0);
  // the low and mid-rise path keeps its own roof under its height: a flat one, no plant over it (feasibilityStudy)
  const lowRoof = s.lmrY && drawn.includes(s.lmrY) && s.lmrY.assumptions.roofAllowance !== a.roofAllowance ? s.lmrY.assumptions.roofAllowance : undefined;
  const pc = (v: number) => `${fmt(v * 100, (v * 100) % 1 ? 1 : 0)}%`;
  const EFFICIENCIES = ['residentialEfficiency', 'commercialEfficiency', 'retailEfficiency', 'nsaRatio', 'commercialNlaRatio', 'retailNlaRatio'] as const;
  const officeEfficiencies = EFFICIENCIES.every((k) => a[k] === DEFAULT_ASSUMPTIONS[k]);
  const officeMix = UNIT_KINDS.every((k) => a.mix[k] === DEFAULT_ASSUMPTIONS.mix[k] && a.sizes[k] === DEFAULT_ASSUMPTIONS.sizes[k]);
  const rows = [
    { label: 'floor to floor', value: `${y.archetype === 'mixed' ? `${a.groundRetailF2F} m retail ground floor, ` : ''}${y.archetype === 'commercial' ? `${a.commercialF2F} m commercial` : `${a.residentialF2F} m residential`}` },
    { label: 'roof and plant', value: `${a.roofAllowance} m allowance within the height of building${lowRoof !== undefined ? `; ${lowRoof} m for low and mid-rise housing (flat roof, no plant)` : ''}` },
    { label: 'efficiency', value: apartments
      ? `GFA ${pc(a.residentialEfficiency)} of GBA residential${retail ? `, ${pc(a.retailEfficiency)} retail` : ''}${commercial ? `, ${pc(a.commercialEfficiency)} commercial` : ''}; NSA ${pc(a.nsaRatio)} of residential GFA${retail ? `, retail NLA ${pc(a.retailNlaRatio)}` : ''}${commercial ? `, commercial NLA ${pc(a.commercialNlaRatio)}` : ''}`
      : `GFA ${pc(a.commercialEfficiency)} of GBA; NLA ${pc(a.commercialNlaRatio)} of GFA`, note: officeEfficiencies ? 'study default' : 'from feasibility_assumptions.json' },
    ...(apartments ? [
      { label: 'mix', value: `${inMix(y).map((k) => `${pc(a.mix[k])} ${UNIT_SHORT[k]} at ${fmt(a.sizes[k])} m²`).join(', ')}`, note: officeMix ? 'study default' : 'from feasibility_assumptions.json' },
      { label: 'plates', value: `up to ${m1(a.maxDepth)} deep; towers up to ${area(a.towerPlateMax)} GBA` },
    ] : []),
    { label: 'parking rates', value: s.parkingSet === 'custom' ? 'from feasibility_assumptions.json' : PARKING_RATES[s.parkingSet].basis },
    ...(withApartments ? [{ label: 'sun', value: `21 June, 9 am – 3 pm, every quarter hour. At least 70% of apartments need ${sunRule(b).hours} hours (${sunRule(b).where}), on 1 m of facade, 1 m above the floor. Each storey's facade is divided equally among its apartments. Neighbours' open ground needs ${sunRule(b).neighbourHours} hours on half its area.`, note: sunRule(b).custom ? 'from feasibility_assumptions.json' : 'ADG 4A-1' }] : []),
    { label: 'nearest station', value: b.station ? `${titleWords(b.station.name)}, ${fmt(b.station.distanceM)} m` : 'none within 1.2 km' },
    { label: 'affordable housing bonus', value: `${Math.round(a.affordableBonus * 100)}% more height and FSR for 15% affordable housing` },
    { label: 'neighbours\' future', value: `Each lot around the site that may redevelop (zoned for flats, with a height of building) gets the largest feasible footprint its envelope allows. Lots too narrow or too small to build alone are joined, up to six. Footprints are 12 m deep single-loaded, 18 m double-loaded, or 22 m double-loaded with the long faces east and west, and at most 45 m long. Setbacks are 6 m to the street and half the ADG building separation to other boundaries. Storeys are 3.1 m. ${futureSaid(b, s)}${b.capacity ? ` ${fmt(s.future.held)} ${s.future.held === 1 ? 'lot is kept as it is' : 'lots are kept as they are'}, as the capacity study finds them (strata schemes, heritage items, sites developed since ${b.capacity.since}). Sites under ${fmt(b.capacity.smallSite)} m² are joined to neighbours instead.` : ''}`,
      note: b.capacity?.overridden ? `${fmt(b.capacity.overridden)} marks from capacity_overrides.json` : 'study default' },
  ];
  // The table, its site and summary sections left to the first spread.
  const table: string[] = [];
  let skip = false;
  for (const r of feasibilityRows(b, s)) {
    if (r.section) { skip = r.label === 'SITE INFO' || r.label === 'PROJECT SUMMARY'; if (!skip) table.push(`<tr class="sec"><td colspan="4">${esc(r.label ?? '')}</td></tr>`); continue; }
    if (skip) continue;
    if (r.head) { table.push('<tr class="hd"><td></td><td>Controls</td><td>Proposed</td><td></td></tr>'); continue; }
    const cell = (v?: string[]) => (v ?? []).filter(Boolean).map((t) => `<div>${esc(m2(t))}</div>`).join('');
    table.push(`<tr><td class="l">${esc(r.label ?? '')}</td><td${r.proposed ? '' : ' colspan="2"'}>${cell(r.controls)}</td>${r.proposed ? `<td>${cell(r.proposed)}</td>` : ''}<td>${okMark(r.ok)}</td></tr>`);
  }
  // (the table over the frame's figure, in two columns, both starting level with the assumptions' table in the right
  // column, the review of 2026-12-16: "This three table must start in same hight"; the booklet's on its right page)
  const right = frameOn() ? `<div class="abs" data-fit style="left:${FRAME.figX}mm;top:${FRAME.flowTop}mm;width:${FRAME.figW}mm;height:${FRAME.base - FRAME.flowTop}mm;overflow:hidden"><div class="ytw" style="columns:2;column-gap:${FRAME.gap}mm"><table class="yt yc"><colgroup><col style="width:30mm"><col><col><col style="width:5mm"></colgroup><tbody>${table.join('')}</tbody></table></div></div>`
    : `<div class="abs" data-fit style="left:${RX}mm;top:${RTOP}mm;width:${RW}mm;height:${RFOOT - RTOP}mm;overflow:hidden"><div class="ytw"><table class="yt yc"><colgroup><col style="width:42mm"><col><col><col style="width:5mm"></colgroup><tbody>${table.join('')}</tbody></table></div></div>`;
  return { id: `${String(n).padStart(2, '0')}_controls_and_assumptions`, title: 'Controls and assumptions', subtitle: subtitleOf(b, s), textHtml: '',
    figureHtml: zFlow([zBlock('The assumptions', zTable(rows))]) + right, full: true, accent: inks().accent,
    narrative: s.noScheme || s.base.archetype === 'none'
      ? 'Every figure rests on these assumptions. To change one, edit feasibility_assumptions.json in the output folder and run the study again. The table lists the controls at the site. No scheme is drawn within them, so none is checked against them.'
      : 'Every figure rests on these assumptions. To change one, edit feasibility_assumptions.json in the output folder and run the study again. The table checks the scheme within the controls against each control.',
    sources: `Controls are from the NSW ePlanning layers at the site, the Apartment Design Guide and the Housing SEPP 2021. ${NOT_A_DESIGN_TAIL}` };
}

/** The feasibility as a deck: the A3 spreads of the site report, in one of the maps' styles (the active template's where unnamed). */
export function renderFeasibilityDeck(b: FeasibilityBundle, meta: SheetMeta, opts: DeckRenderOptions = {}): DeckHtml {
  // the slides in the frame, the booklet in the spread it folds (render/slideFrame.ts)
  return withTemplate(templateFor('feasibility', opts.theme ?? tpl().id), () => {
    // (the deck in the layout being drawn, the frame unless a test has set the spread: then it is the booklet's own)
    const deck = drawFeasibilityDeck(b, meta);
    return deck.booklet ? deck : { ...deck, booklet: withLayout('spread', () => drawFeasibilityDeck(b, meta)).booklet };
  });
}

/**
 * A booklet's one camera (Z. 2026-12, turning the pages of a booklet whose every 3D page was fitted to what it showed:
 * "is it possible to keep camera on axonometry on the same place through the whole booklet? i dont like building
 * "jumping" as you go through pages"; and, of the massing page and its floors page, "the reason is unification of both
 * results so its narural"). Worked out once from the bundle, before a page is drawn, and given to every 3D page of
 * the town: what stands today, each option's massing and each option's floors. They are drawn at the massings' own
 * angle, at one round scale, in one box, the middle of the site's bounds on the ground at one point of the page. A
 * page only leaves things off; it never moves, rescales or deals the town afresh.
 */
export interface BookCamera {
  /** The drawing's scale, one to this: a rung of BOOK_LADDER. */
  scale: number;
  /** Millimetres to the metre, and where the scene's origin stands on the page: drawAxonometric's `fit`, as it rounds it. */
  k: number; tx: number; ty: number;
  /** The box of the page every 3D page of the town is drawn in, millimetres. */
  box: { x: number; y: number; w: number; h: number };
  /** Where the middle of the site's bounds, on the ground, stands on the page, millimetres. */
  anchor: { x: number; y: number };
  /** How much of its lifts a floors page keeps, by its drawing's id, where its stack would not stand whole in the box at the booklet's scale with all of them (1, and none named, where it does). */
  lifts: Record<string, number>;
  /** How it was come to, in words and figures: for a probe and a test's message. */
  why: string;
  /** What is written on the town's ground at one place on every 3D page (bookLettering). */
  letters?: BookLettering;
}
/**
 * A booklet's lettering on its town, settled once: each street's name lying on the ground at one place, the north
 * point at the drawing's foot, and the ground the names keep clear of what the town sets for scale. Every 3D page of
 * the town writes them where they stand here, so a name or the north point does not come and go, or move, from a
 * massing's page to its floors' (Z. 2026-12, of the two: "the reason is unification of both results so its narural").
 */
export interface BookLettering {
  streets: { name: string; label: string; /** Where and how it lies (groundWriting). */ matrix: string; /** The box of the page it takes, mm. */ box: [number, number, number, number]; /** The drawings, by id, on which what stands on the site hides its place: it is not written there. */ off: string[] }[];
  /** The ground left clear under the names, each a circle, metres. */
  clear: { c: XY; r: number }[];
  /** The box of the page the north point's plate takes, mm. */
  north: [number, number, number, number];
}
/** The round scales a booklet's camera is chosen from: the floors page's own ladder. */
const BOOK_LADDER = [200, 250, 300, 350, 400, 450, 500, 600, 750, 1000, 1250, 1500, 2000];
/**
 * The camera's rule. `townM`: the least of the town the frame shows across, metres (a massing page fitted to a small
 * site showed about 80), or the site and FOCUS_FULL_M round it where that is less. `edge`: what is kept each side of
 * the site and EXPLODE_GROUND_M round it, mm; `top` and `foot`: over the tallest thing drawn and under the ground in
 * front, mm. `low`: how far down the box the tallest floors' stack may sink the site, as a share of the box's height;
 * past it the booklet steps down the ladder, for a stack's sake to no smaller than one to `stackFloor` (a massing
 * that itself needs smaller has it): the massing pages do not shrink without end for one option's stack, and past
 * that the stack's own lifts are shortened (BookCamera.lifts).
 */
const BOOK = { townM: 80, edge: 6, top: 3, foot: 3, low: 0.7, stackFloor: 600 };
/** FEASIBILITY_CAMERA=page: each 3D page fitted to what it shows, as before the booklet had one camera. */
const bookCameraOn = (): boolean => process.env.FEASIBILITY_CAMERA !== 'page';
/**
 * The camera of a booklet whose pages are `entries` (deckOrder). Pure: the bundle's alone, nothing drawn.
 * The box is the massing page's own, under the page's name. The scale is the largest of the ladder at which (1) the
 * frame shows BOOK.townM of town across; (2) the site and EXPLODE_GROUND_M round it fit across; (3) the tallest
 * massing of any page, the height plane with it where it is within 1.6 times that (the engine's own rule for a plane
 * far over a town), and the ground in front fit down the box. The site's middle stands at the box's middle across;
 * down, where the massings alone centre it, or as much lower as the tallest floors' stack needs to stand whole under
 * the box's top. A stack is measured with its tiers uncut (explodedLevels), so the camera is the same with an
 * office's unit library and without.
 */
export function bookCamera(b: FeasibilityBundle, s: FeasibilityStudy, entries: DeckEntry[]): BookCamera {
  const view = massingView(s), { Q } = view;
  const box = MASSING_BOX;
  const xs = s.ring.map((q) => q.x), ys = s.ring.map((q) => q.y);
  const x0 = xs.length ? Math.min(...xs) : 0, x1 = xs.length ? Math.max(...xs) : 0, y0 = ys.length ? Math.min(...ys) : 0, y1 = ys.length ? Math.max(...ys) : 0;
  // the fixed ground point: the middle of the site's bounds
  const a = Q({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, 0);
  const about = (m: number) => [{ x: x0 - m, y: y0 - m }, { x: x1 + m, y: y0 - m }, { x: x1 + m, y: y1 + m }, { x: x0 - m, y: y1 + m }].map((q) => Q(q, 0));
  const wide = (g: [number, number][]) => Math.max(...g.map((v) => v[0])) - Math.min(...g.map((v) => v[0]));
  const g = about(EXPLODE_GROUND_M), across = wide(g), down = Math.max(...g.map((v) => v[1])) - a[1];
  const townM = Math.min(BOOK.townM, wide(about(FOCUS_FULL_M)));
  // the massings: what stands or is proposed on any page, and the height plane where it is near them
  let tallest = 12, upBuilt = 0;
  for (const { p } of entries) {
    const built = massingScene(b, s, p.y ? { y: p.y } : { standing: standingOf(b, s) }).built;
    for (const pr of built) { tallest = Math.max(tallest, pr.z1); for (const rg of pr.rings) for (const q of rg) upBuilt = Math.max(upBuilt, a[1] - Q(q, pr.z1)[1]); }
  }
  const plane = s.hob?.metres ?? 0, planeIn = plane > 0 && plane <= tallest * 1.6;
  const upMass = Math.max(upBuilt, ...s.ring.map((q) => a[1] - Q(q, planeIn ? plane : tallest * 1.25)[1]));
  // the floors pages: each stack taken apart, its tiers uncut, by how far it rises over the site's middle
  const floors = floorsDrawnAs() === 'exploded' ? entries.filter((e): e is DeckEntry & { test: { p: Path; ps: PathSun } } => !!(e.test && e.floors)) : [];
  const groundUp = a[1] - Math.min(...g.map((v) => v[1]));
  const stackUp = (e: (typeof floors)[number], lift: number): number => Math.max(groundUp, ...explodedLevels(e.test.ps.y, e.test.ps.separation.map((rd) => ({ ...worseReading(rd), index: rd.index })), view, { uncut: true, lift })
    .flatMap((lv) => lv.tr.plate.flat().map((q) => a[1] - Math.min(Q(q, lv.z0)[1], Q(q, lv.zTop)[1]))));
  const stacks = floors.map((e) => stackUp(e, 1)), upStack = Math.max(0, ...stacks);
  const fits = (sc: number) => { const kk = 1000 / sc; return box.w / kk >= townM && across * kk <= box.w - 2 * BOOK.edge && (upMass + down) * kk <= box.h - BOOK.top - BOOK.foot; };
  const yMass = (kk: number) => box.y + BOOK.top + upMass * kk + (box.h - BOOK.top - BOOK.foot - (upMass + down) * kk) / 2, yStack = (kk: number) => box.y + BOOK.top + upStack * kk;
  const want = (sc: number) => Math.max(yMass(1000 / sc), yStack(1000 / sc)), low = box.y + BOOK.low * box.h;
  const i0 = ((i) => (i < 0 ? BOOK_LADDER.length - 1 : i))(BOOK_LADDER.findIndex(fits));
  // (down the ladder for a stack's sake, to no smaller than BOOK.stackFloor)
  let i1 = i0;
  while (want(BOOK_LADDER[i1]) > low && BOOK_LADDER[i1] < BOOK.stackFloor && i1 + 1 < BOOK_LADDER.length) i1++;
  const scale = BOOK_LADDER[i1], k = Number((1000 / scale).toFixed(4));
  // (lowered for a stack as far as `low`, and no further; lower than that only where the massings themselves stand so)
  const ay = Math.min(want(scale), Math.max(low, yMass(k))), ax = box.x + box.w / 2;
  const tx = Number((ax - a[0] * k).toFixed(2)), ty = Number((ay - a[1] * k).toFixed(2));
  // (a stack that would still stand past the box's top: its lifts shortened evenly, as far as it takes; with none it is the massing, which fits)
  // (measured where the site was put before the fit was rounded to the hundredth of a millimetre it is written to: a stack that set the site's height fits it exactly)
  const room = (ay - box.y - BOOK.top) / (1000 / scale), lifts: Record<string, number> = {};
  floors.forEach((e, i) => {
    if (stacks[i] <= room + 1e-6) return;
    let lo = 0, hi = 1;
    for (let n = 0; n < 24; n++) { const mid = (lo + hi) / 2; if (stackUp(e, mid) <= room) lo = mid; else hi = mid; }
    lifts[`${e.test.p.sc.id}-x`] = lo;
  });
  const anchor = { x: tx + a[0] * k, y: ty + a[1] * k }, pct = (y: number) => `${(100 * (y - box.y) / box.h).toFixed(0)}%`;
  return { scale, k, tx, ty, box, anchor, lifts,
    why: `site ${across.toFixed(1)} m across with ${EXPLODE_GROUND_M} m round it, town ${townM.toFixed(1)} m, ground in front ${down.toFixed(1)} m, massings rise ${upMass.toFixed(1)} m (tallest ${tallest.toFixed(1)} m, plane ${plane ? `${plane.toFixed(1)} m ${planeIn ? 'fitted' : 'past the frame'}` : 'none'}), stacks uncut ${stacks.map((m) => m.toFixed(1)).join(' / ') || 'none'} m; site and massings alone 1:${BOOK_LADDER[i0]} at ${yMass(1000 / BOOK_LADDER[i0]).toFixed(1)} mm, with the stacks ${want(BOOK_LADDER[i0]).toFixed(1)} mm (${pct(want(BOOK_LADDER[i0]))} down)${i1 > i0 ? `, so ${i1 - i0} ${i1 - i0 === 1 ? 'rung' : 'rungs'} down the ladder` : ''}; 1:${scale}, the site's middle at ${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)} mm (${pct(anchor.y)} down the box)${Object.keys(lifts).length ? `; lifts shortened: ${Object.entries(lifts).map(([id, f]) => `${id} to ${(f * 100).toFixed(0)}%`).join(', ')}` : ''}` };
}
/**
 * A booklet's lettering in its camera (BookLettering). Each street's name takes the first place along its street, of
 * those the floors' drawing tries (its longest run in view first; its middle, then toward its ends), that the eye sees
 * on every 3D page: off the site, on the page, clear of the north point and of the names before it, behind none of the
 * town's buildings and behind nothing any page stands on the site (what stands today, each option's massing, each
 * option's floors taken apart). Where no place is seen on every page, the one seen on the most, left out on the pages
 * that hide it: a name half under a building reads as a fault, one left off a page does not.
 */
function bookLettering(b: FeasibilityBundle, s: FeasibilityStudy, entries: DeckEntry[], cam: BookCamera): BookLettering {
  const mv = massingView(s), { r, d, sinE, cosE, depth, Q } = mv, view = viewOfCamera(d, r, sinE, cosE), k = cam.k;
  const { lying, laid } = groundWriting({ r, d, sinE });
  const EDGE = BOOK.edge, TOP = 20, FOOT = PAGE_H + 1.5 - (cam.box.y + cam.box.h);
  const S = (q: XY): [number, number] => { const v = Q(q, 0); return [cam.tx + v[0] * k, cam.ty + v[1] * k]; };
  const G = (v: XY): XY => { const a = (v.x - cam.tx) / k, t = -(v.y - cam.ty) / (k * sinE); return { x: r.x * a + d.x * t, y: r.y * a + d.y * t }; };
  const onPage = (v: [number, number]) => v[0] >= EDGE && v[0] <= PAGE_W - EDGE && v[1] >= TOP && v[1] <= PAGE_H - FOOT - 1;
  const VIEW = { x0: cam.box.x - EXPLODE_VIEW_PAST_MM, y0: -EXPLODE_VIEW_PAST_MM, x1: cam.box.x + cam.box.w + EXPLODE_VIEW_PAST_MM, y1: cam.box.y + cam.box.h + EXPLODE_VIEW_PAST_MM };
  const onto = (pts: XY[]): XY[] => pts.map((q) => { const v = S(q); return { x: v[0], y: v[1] }; });
  const middleOf = (rg: XY[]): XY => rg.reduce((m, q) => ({ x: m.x + q.x / rg.length, y: m.y + q.y / rg.length }), { x: 0, y: 0 });
  // what hides a point of the ground: the town's buildings, on every page; and what each page stands on the site
  const solid = (rings: XY[][], z0: number, z1: number): Stand => ({ key: depth(middleOf(rings.flat())), blocks: [{ rings, z0, z1 }] });
  const hides = (stands: Stand[]): ((q: XY) => boolean) => { if (!stands.length) return () => false; const ord = standingOrder(stands, view, { cuts: false }); return (q) => ord.hides(q, 0); };
  const townHides = hides(massingScene(b, s, { mono: true }).neighbours.map((nb) => ({ rings: nb.rings.filter((rg) => rg.length >= 3), z1: nb.heightM && nb.heightM > 0 ? nb.heightM : 6.2 }))
    .filter((bk) => bk.rings.length && bk.rings.some((rg) => clipRect(onto(rg), VIEW.x0, VIEW.y0 - bk.z1 * cosE * k, VIEW.x1, VIEW.y1 + bk.z1 * cosE * k).length >= 3)).map((bk) => solid(bk.rings, 0, bk.z1)));
  const pages: { id: string; hides: (q: XY) => boolean }[] = entries.map((e) => ({ id: e.p.y ? e.p.sc.id : 'standing',
    hides: hides(massingScene(b, s, e.p.y ? { y: e.p.y } : { standing: standingOf(b, s) }).built.filter((pr) => pr.rings.some((rg) => rg.length >= 3)).map((pr) => solid(pr.rings.filter((rg) => rg.length >= 3), pr.z0, pr.z1))) }));
  if (floorsDrawnAs() === 'exploded') for (const e of entries) {
    if (!e.test || !e.floors) continue;
    const fid = `${e.test.p.sc.id}-x`;
    pages.push({ id: fid, hides: hides(explodedLevels(e.test.ps.y, e.test.ps.separation.map((rd) => ({ ...worseReading(rd), index: rd.index })), mv, { uncut: true, lift: cam.lifts[fid] ?? 1 }).map((lv) => solid(lv.tr.plate.filter((rg) => rg.length >= 3), lv.z0, lv.zTop))) });
  }
  const north = northPoint(Q, { w: PAGE_W, h: PAGE_H }, EDGE, FOOT).box;
  const taken: [number, number, number, number][] = [north];
  const clearOf = (bx: [number, number, number, number]) => !taken.some((tk) => bx[0] < tk[2] && bx[2] > tk[0] && bx[1] < tk[3] && bx[3] > tk[1]);
  const lean = cosE / sinE, clear: { c: XY; r: number }[] = [];
  const clearAlong = (A: XY, B: XY) => { const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 2)); for (let i = 0; i <= n; i++) for (const h of [0, 3, 6]) clear.push({ c: { x: A.x + ((B.x - A.x) * i) / n - d.x * h * lean, y: A.y + ((B.y - A.y) * i) / n - d.y * h * lean }, r: 2 }); };
  // (the ground under the north point's plate too: a car that stood half under it, its bonnet out past the plate's edge, is left off, on every page alike)
  { const step = Math.max(0.5, Math.min(2, 1.5 * k)); for (let x = north[0]; x <= north[2] + 1e-6; x += step) { const A = G({ x, y: north[1] }), B = G({ x, y: north[3] }); clearAlong(A, B); } }
  const streets: BookLettering['streets'] = [];
  const FSN = STREET_NAME_FS, runs = new Map<string, { pts: XY[]; len: number }[]>();
  const lenOf = (pts: XY[]) => pts.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
  for (const rd of b.roads) {
    if (!rd.name || rd.tunnel) continue;
    for (const pts of lineIn(onto(rd.coords.map(([lon, lat]) => s.toLocal(lon, lat))), VIEW.x0, VIEW.y0, VIEW.x1, VIEW.y1).map((pc) => pc.map(G))) runs.set(rd.name, [...(runs.get(rd.name) ?? []), { pts, len: lenOf(pts) }]);
  }
  for (const [name, pieces] of runs) {
    const label = shortStreetName(name).toUpperCase(), tw = label.length * (FSN * 0.62 + 0.4) + 1, half = (tw / Math.sqrt(sinE) / k) / 2;
    let best: { put: ReturnType<typeof laid>; ends: XY[]; off: string[] } | null = null;
    place: for (const run of pieces.sort((p, q) => q.len - p.len)) {
      const along = (dd: number): XY => {
        let left = Math.max(0, Math.min(run.len, dd));
        for (let i = 1; i < run.pts.length; i++) { const a = run.pts[i - 1], c = run.pts[i], l = Math.hypot(c.x - a.x, c.y - a.y); if (left <= l || i === run.pts.length - 1) return { x: a.x + ((c.x - a.x) * left) / (l || 1), y: a.y + ((c.y - a.y) * left) / (l || 1) }; left -= l; }
        return run.pts[0];
      };
      for (const f of [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86]) {
        const at = f * run.len;
        if (at - half < 0 || at + half > run.len) continue;
        const ends = [along(at - half), along(at), along(at + half)], from = along(at - 1), to = along(at + 1);
        if (Math.hypot(to.x - from.x, to.y - from.y) < 1e-6 || ends.some(townHides) || ends.some((q) => inRing(q, s.ring))) continue;
        const put = laid(lying({ x: to.x - from.x, y: to.y - from.y }), S(ends[1]), -tw / 2, tw / 2, -FSN * 0.6, FSN * 0.6), bx = put.box;
        if (!clearOf(bx) || !onPage([bx[0], bx[1]]) || !onPage([bx[2], bx[3]])) continue;
        const off = pages.filter((pg) => ends.some(pg.hides)).map((pg) => pg.id);
        if (!best || off.length < best.off.length) best = { put, ends, off };
        if (!off.length) break place;
      }
    }
    if (!best) continue;
    taken.push(best.put.box);
    clearAlong(best.ends[0], best.ends[2]);
    streets.push({ name, label, matrix: best.put.matrix, box: best.put.box, off: best.off });
  }
  return { streets, clear, north };
}
/** The camera a bundle's booklet takes in a look, nothing drawn: for a probe and a check. */
export function bookCameraOf(b: FeasibilityBundle, theme?: string): BookCamera {
  return withTemplate(templateFor('feasibility', theme ?? tpl().id), () => { const s = feasibilityStudy(b), entries = deckOrder(b, s, pathsOf(b, s)).paths, cam = bookCamera(b, s, entries); return { ...cam, letters: bookLettering(b, s, entries, cam) }; });
}

function drawFeasibilityDeck(b: FeasibilityBundle, _meta: SheetMeta): DeckHtml {
  const s = feasibilityStudy(b);
  const paths = pathsOf(b, s);
  const slides: Slide[] = [overviewSlide(b, s, paths)];
  if (b.land?.length) slides.push(landSlide(b, s));
  // each path's spread, and straight after it its floors where it has floors to draw; then the pages that set every
  // path side by side: the one shadow page, the sun eye views and the solar analysis; the controls and assumptions
  // last (Z. 2026-12: "there is no reason for plan view when we have isometric plans done i thing. so there will be
  // simple plan analysis / scenario axonometric plans / shadow complience / sun eye views / solar analysis"). The
  // plan, shadow, solar access and "from the sun" pages a path had of its own are gone.
  const order = deckOrder(b, s, paths);
  // (one camera for every 3D page of the town, worked out once from the bundle before a page is drawn: bookCamera)
  const camera = bookCameraOn() ? ((cam) => ({ ...cam, letters: bookLettering(b, s, order.paths, cam) }))(bookCamera(b, s, order.paths)) : undefined;
  for (const { p, test, floors } of order.paths) {
    const spread = slides.length + 1;
    slides.push(p.y ? schemeSlide(b, s, p, spread, order.last, { floors, shadow: order.shadow, camera }, test?.ps) : standingSlide(b, s, paths, spread, { shadow: order.shadow, camera }, test?.ps));
    if (test && floors) slides.push(floorsSlide(b, s, test, slides.length + 1, order.last, { spread, shadow: order.shadow, camera }));
  }
  // (then the pages that set every path side by side: its shadow, its views from the sun, its sun on its facades)
  // (and the two again for the print booklet, their pictures kept clear of the fold: withFoldClear)
  const forPrint: { at: number; slide: () => Slide }[] = [];
  if (order.shadow) { const n = slides.length + 1; slides.push(shadowAnalysisSlide(b, s, order.paths, n, order.last)); forPrint.push({ at: n - 1, slide: () => shadowAnalysisSlide(b, s, order.paths, n, order.last) }); }
  if (order.sunEye) { const n = slides.length + 1; slides.push(sunEyeSlide(b, s, order.paths, n, order.last)); forPrint.push({ at: n - 1, slide: () => sunEyeSlide(b, s, order.paths, n, order.last) }); }
  if (order.solar) slides.push(solarAnalysisSlide(b, s, order.paths, slides.length + 1, order.last));
  slides.push(controlsSlide(b, s, slides.length + 1));
  // each page whose sources line names a source read from a local copy carries the dagger and the note keyed to it
  markCopies(slides, ledgerOf(b), drawnAt(b));
  const cover = feasibilityCover(b, slides);
  const shell = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(b.siteAddress)} — ${title}</title>
<style>
${deckCss()}${FEASIBILITY_CSS}</style></head>
<body>${body}</body></html>`;
  // each page's statement on the left in black, not its accent; its statement, notes and key set with no word alone on a line (tied)
  const set = (sl: Slide): Slide => ({ ...sl, accent: SAYS_INK, narrative: sl.narrative && tied(sl.narrative), sources: sl.sources && tied(sl.sources),
    legend: sl.legend?.map((e) => ({ ...e, label: tied(e.label) })) });
  const pages = slides.map((sl, i) => atlasPage(set(sl), i)).join('\n');
  const html = shell('FEASIBILITY', `${coverPage(cover)}\n${pages}`);
  // the booklet: the deck in the spread it folds, every page of it standing in for the slides' (Sami 2026-12-15: the
  // slides' frame is not for print), its own cover cut in two down the fold (src/render/booklet.ts)
  if (frameOn()) return { html, slides };
  const printed = forPrint.map(({ at, slide }) => ({ at, page: atlasPage(set(markCopies([withFoldClear(slide)], ledgerOf(b), drawnAt(b))[0]), at) }));
  return { html, slides, booklet: { html: shell('FEASIBILITY BOOKLET SPREADS', `${bookletCover(cover)}\n${pages}`), spreads: [0, ...slides.map((_, i) => i + 1)],
    print: printed.length ? { html: shell('FEASIBILITY BOOKLET PRINT SPREADS', printed.map((p) => p.page).join('\n')), spreads: printed.map((p) => p.at + 1) } : undefined } };
}

/**
 * The cover's contents: a row a section, at the spread it starts on. A path's floors page is under the path's own
 * row: a row a spread ran the list off the foot of the page once a deck had forty, and half of it was not listed.
 */
export function coverContents(slides: { id: string; title: string }[]): { n: string; title: string }[] {
  return slides.map((sl, i) => ({ n: String(i + 1).padStart(2, '0'), title: sl.title, id: sl.id })).filter((r) => !isTestPage(r.id)).map(({ n, title }) => ({ n, title }));
}

/** How much town the slides cover's picture shows across, m: closer than the Built form page's 600 m, so the town the bundle reads (the site and about 230 m round it) reaches the picture's every corner (Sami 2026-12-17: "the image should be zoomed? we dont want these empty spaces"). */
const COVER_TOWN_M = 400;

/** The feasibility's cover: its name, the site with its lot and zone, the place's trees as the picture, the contents and the small print. */
function feasibilityCover(b: FeasibilityBundle, slides: Slide[]): Cover {
  const A = b.siteAreaSqm ?? 0, c = b.controls;
  const ring = b.siteRing, centre = { lon: ring.reduce((t, p) => t + p[0], 0) / Math.max(1, ring.length), lat: ring.reduce((t, p) => t + p[1], 0) / Math.max(1, ring.length) };
  const town = b.context.length ? (w: number, h: number) => formTownPicture({
      site: ring,
      buildings: [
        ...b.context.map((cb) => ({ ring: cb.rings[0] ?? [], heightM: cb.known && cb.heightM > 0 ? cb.heightM : undefined, onSite: false })),
        ...(b.existing ?? []).map((e) => ({ ring: e.rings?.[0] ?? [], heightM: e.heightM, floors: e.storeys, onSite: true })),
      ],
      roads: b.roads,
      lots: parcelsOf(b).flatMap((lot) => lot.rings.slice(0, 1).map((rg) => ({ ring: rg, park: lot.zone ? zoneToCategory(lot.zone) === 'openSpace' : false }))),
      kerbs: b.kerbs?.map((kl) => kl.coords),
      trees: b.trees ?? [],
    }, w, h, 'feasibility-cover-town', COVER_TOWN_M) : undefined;
  return {
    deck: 'Feasibility',
    // (the commas between street numbers kept, as every page head writes them: coverSite, the report deck's, drops them)
    site: b.siteAddress.replace(/,?\s+(NSW|ACT|VIC|QLD|SA|WA|TAS|NT)(\s+\d{4})?\s*$/i, '').trim(),
    details: [
      [b.lotDescription && b.lotDescription !== '—' ? b.lotDescription : '', A ? area(A) : ''].filter(Boolean).join(' · '),
      c.zoneCode ? `${c.zoneCode}${c.zonePurpose ? ` ${c.zonePurpose}` : ''}` : '',
    ].filter(Boolean),
    contents: coverContents(slides),
    note: NOT_A_DESIGN,
    credit: coverCredit(b.generatedAt),
    picture: coverCellsFromTrees(b.trees ?? [], centre),
    // the slides' picture and the booklet's front: the Site report's Built form drawing of this town, no key, in the
    // deck's own look (Sami 2026-12-17: "for feasibility use image from site report - build form on cover (without
    // legend)", "update this on slides and booklets")
    map: town,
    front: town,
  };
}


/** The feasibility's tables, in the atlas pages' type: 6 pt grey heads, 7.5 pt rows, hairlines. */
const FEASIBILITY_CSS = `
  .slide.atlas table.yt { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 7.5pt; }
  .slide.atlas .zflow.ztight .zblk { margin-bottom: 5.5mm; }
  .slide.atlas table.yt.yf { table-layout: fixed; }
  /* (the shadow page's option names each on one line: "Affordable housing bonus" broke before "bonus" and pushed the note under the table down) */
  .slide.atlas [data-shadow-adds] table.yt td:first-child { white-space: nowrap; }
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
  .slide.atlas table.yt .ybed { display: block; white-space: nowrap; }
  .slide.atlas table.yt svg.yb { display: inline-block; vertical-align: -0.2mm; margin: 0 1.1mm 0 0; }
  .slide.atlas table.yt .ytiers { white-space: nowrap; }
  .slide.atlas table.yt .ytier + .ytier { margin-left: 0.6mm; }
  .slide.atlas .ynote { font-size: 8pt; line-height: 3.4mm; padding-top: 1.5mm; }
  .slide.atlas .zh span.zn { left: auto; right: 0; top: 1.4mm; font-size: 6pt; letter-spacing: 0.09em; text-transform: uppercase; color: #878787; }
`;

// ---- the open formats -------------------------------------------------------------

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The table as CSV: section, item, controls, proposed, compliance. */
export function feasibilityCsv(b: FeasibilityBundle): string {
  const s = feasibilityStudy(b);
  const lines = [['SECTION', 'ITEM', 'CONTROLS', 'PROPOSED', 'COMPLIANCE'].join(',')];
  let section = '';
  for (const r of feasibilityRows(b, s)) {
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
export function feasibilityJson(b: FeasibilityBundle): string {
  const s = feasibilityStudy(b);
  const strip = (y?: FeasibilityResult) => y && { ...y, tiers: y.tiers.map(({ envelope: _e, plate: _p, ...t }) => t) };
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
    table: feasibilityRows(b, s).filter((r) => !r.section && !r.head),
    neighbours: b.context.map((c, i) => ({ heightM: c.heightM, known: c.known, controls: c.controls, replacedBuiltOut: s.future.replaced[i], capacity: c.capacity })),
    futureContext: { rule: s.future.rule, buildings: s.future.buildings.map(({ ring: _r, landRing: _l, ...fb }) => fb), lots: s.future.lots, held: s.future.held, tooSmall: s.future.tooSmall },
    // (the neighbours' futures round each path, by the path's own rule; none round what stands today)
    futureContextByPath: Object.fromEntries(scenarioRows(b, s).map((sc) => { const f = futureBy(b, s, FUTURE_RULE[sc.id]); return [sc.id, { rule: f.rule, buildings: f.buildings.length, lots: f.lots, tooSmall: f.tooSmall, storeys: f.buildings.map((fb) => fb.storeys) }]; })),
    capacityStudy: b.capacity ? { ...b.capacity, futuresHeld: s.future.held } : undefined,
  }, null, 2);
}

// (the measures above, set for the layout being drawn: render/slideFrame.ts)
onLayout((frame) => {
  ({ figX: PAGE_X, figW: PAGE_W, figH: PAGE_H, figY: PAGE_Y } = FRAME);
  MASSING_BOX = frame ? { x: 2, y: 7, w: PAGE_W - 4, h: PAGE_H - 9 } : { x: 2, y: LABEL_IN + 9, w: PAGE_W - 4, h: PAGE_H - LABEL_IN - 11 };
  // (the frame's box is shorter than the right page: a tall stack's lifts are shortened at 1:600 rather than the
  // booklet stepping down to 1:750, Sami's scale for Lidcombe's town)
  BOOK.stackFloor = frame ? 600 : 750;
  // (the frame's over the key at the page's foot: two rows of it and a gap)
  SHADOW_FOOT = frame ? FRAME.base - SHADOW_KEY_ROOM : Z_BASE + 1.2;
});
