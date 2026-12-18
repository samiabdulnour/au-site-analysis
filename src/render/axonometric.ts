// The axonometric of a city block, shared by the feasibility's massing and the
// site report's built form page.
//
// The camera stands off the site along a normal the caller gives (the main
// frontage's, or the nearest street's), turned 40° to take in a side, looking
// down 35°, so the street front and one side face the reader. The projection
// is orthographic and affine, so a sphere draws as a circle and a plane's
// picture skews in as one matrix. Solids are drawn far to near, the faces
// turned from the camera left out; whatever the caller lays over them (an
// envelope, a height plane) goes on as dashed lines.
//
// The colours are the caller's: each neighbour comes with its fill (the
// feasibility gives each its zone's, so its plan and its massing agree; the report
// gives each its height band's, as its height of buildings page does). The ground is
// a cream of the activity family, the streets white on it kerb to kerb, the
// parks and the trees in the living green, after the poster maps of a city.

import turfUnion from '@turf/union';
import { featureCollection, polygon } from '@turf/helpers';
import * as polyclip from 'polyclip-ts';
import type { XY } from '../lib/geo.js';
import { alongLine, carriageways, type Carriageway, type RoadLine } from '../lib/carriageway.js';
import { INK, massingInks } from './atlasKit.js';
import { tint, vivid, deckLook, greyOf, tpl, mix, inkFor, duoShade, CANARY_INK } from './template.js';
import { esc } from './chrome.js';
import { crownPicture, shadowPicture, rand, canopyBottom, canopyVariant, flatCrownSvg, flatBottom, flatExtent, CANOPY, CANOPY_BRANCHINGS, CONTOUR, type CrownKind, type FlatForm } from './crowns.js';
import { personPicture, riderPicture, linePersonSvg, lineRiderSvg, PEOPLE_VARIANTS, RIDER_VARIANTS, type LineFigure } from './people.js';
import { auditSink, DRAWING_ENV, type AuditItem, type AuditPrism } from './audit.js';
import { standingOrder, wrapCut, wallOrder, batchRuns, viewOfCamera, clipFailure, clipFailures, refusedShapes, convexPieces, rayHeight, type Stand, type Card, type Block as Solid3, type Ordered, type Region, type BB } from './occlusion.js';

export interface Prism {
  rings: XY[][];
  z0: number;
  z1: number;
  fill: string;
  edge: string;
  edgeW: number;
  /** Its outline's width on paper, mm, whatever the drawing's scale (a line model's buildings); `edgeW`, which scales with the drawing, where unset. */
  edgeMm?: number;
  storeys?: number[];
  dashed?: boolean;
  dash?: string;
  opacity?: number;
  /** A neighbour's future, drawn as glass over the town: it does not set the frame's fit or the tallest building. */
  ghost?: boolean;
  /** A building whose walls may be marked: Canary hatches the wall turned from the light (WALL_HATCH), a line model draws what LINE_WINDOWS says, Flamingo and Kingfisher leave them plain. */
  windows?: boolean;
  /**
   * Panels laid on the faces (an apartment's stretch of facade on a storey, coloured by its sun): each on the edge
   * from rings[ring][edge] to the next corner, from t0 to t1 of its length, between two levels. Drawn with their
   * face, so a nearer face hides them as it hides the face.
   */
  cells?: { ring: number; edge: number; t0: number; t1: number; z0: number; z1: number; fill: string; /** In its own colour, unlit, so it reads against a key. */ flat?: boolean }[];
  /** Its roof in this colour as it is given, not lit: the one colour a plan beside the massing and their key draw it in. */
  roofFill?: string;
  /**
   * Its walls shaded toward this colour, not toward black: a wall full to the light keeps its fill, one turned from
   * it takes this ink, its hatch and its storey lines a deeper cut of it. A white model's shade in a colour, not grey;
   * in Flamingo's two-colour model, a building shaded so and not in a second colour of its own (a neutral neighbour).
   */
  shadeInk?: string;
  /** Its walls by this rule, under the reader's light (WallRule, ruledWall), not shaded toward black under the model's. Its roof is drawn as without one. */
  walls?: WallRule;
  /** Pieces laid on its roof (a roof's cells, coloured by their sun), drawn in their own colours over its top. */
  roof?: { pts: XY[]; fill: string }[];
}

export interface AxoNeighbour {
  /** Footprint rings, local metres. */
  rings: XY[][];
  /** Recorded height; none draws a nominal two storeys, dashed. */
  heightM?: number;
  fill: string;
  /** Its outline's ink: in a white model (`scene.mono`) its zone's colour on a white building, where the model's grey is not wanted; in a colour model a line of another colour round its own (a strata scheme's). */
  edge?: string;
  /**
   * Its walls' shade (Prism.shadeInk): in a white model, a colour where the model's grey is not wanted; in Flamingo's
   * two-colour model, the neighbour shaded toward it under the model's light, not given a second colour: a neutral one.
   */
  shade?: string;
  /** In Kingfisher's town in colour (KINGFISHER_TOWN line or tint), a line of this colour round the whole of it, over its own edges: a strata scheme's. */
  ring?: string;
  /** That line's width on paper, mm, where not KF_TOWN.ringMm: the floors page's, whose lines are all drawn heavier after. */
  ringMm?: number;
  /** Its zone's code, for a key that names each colour by the zones drawn in it: written on its group in Kingfisher's town in colour (`data-zone`). */
  zone?: string;
  /** What it may rise to, drawn as a glass over it. */
  future?: number;
  /** In a colour model, its walls by this rule where the drawing's own (`scene.walls`) is not theirs: a colour whose shade is not the model's cut of it (WallRule; CANARY_YELLOW_WALLS). */
  walls?: WallRule;
}

export interface AxoScene {
  /** The site's boundary, local metres about the site. */
  ring: XY[];
  /** The outward normal the camera stands along. */
  frontNormal: XY;
  /** How far from the site to draw, metres. */
  reach: number;
  neighbours: AxoNeighbour[];
  /** What stands or is proposed on the site. */
  built: Prism[];
  /**
   * The rule of the walls of every building the drawing is given no rule for (a neighbour, a future's glass, what is
   * built without one), and of the boxes its traffic is made of, which are drawn as a building's are: the whole
   * drawing then under the reader's light (WallRule, eyeLight), everything that has a side lit from the one side.
   * Unset, a building with no rule of its own is shaded under the model's light.
   */
  walls?: WallRule;
  /** Buildings that may stand round the site on footprints of their own (the feasibility's future context), drawn as the futures' glass. */
  futures?: { rings: XY[][]; heightM: number }[];
  roads: RoadLine[];
  kerbs: XY[][];
  lots: { rings: XY[][]; park: boolean }[];
  trees: { p: XY; r: number }[];
  /** The height plane over the site, and what to say when it runs above the frame. */
  hob?: { metres: number; note: string };
  envelopes?: { rings: XY[][]; z: number }[];
  inks: { site: string; future: string; futureEdge: string; envelope: string; kerb: string;
    /** The futures' glass firmer than the faint default (0.18 of their ink, an edge of 0.12): its opacity and its edge's width, where a drawing is about them. */
    futureOpacity?: number; futureEdgeW?: number;
    /** The site's boundary on the ground as one solid line of this ink and width (millimetres), in place of the style's own mark and tint. */
    /** `mm`: its width on paper, millimetres, whatever the drawing's scale (a view framed close draws a width in metres several times as heavy). */
    /** `dash`: a chain line, its dashes and gaps on paper, millimetres (with `mm`): a boundary's dash and dot. */
    siteLine?: { ink: string; w: number; mm?: number; dash?: number[] } };
  /** The firmer outline round what is built, on paper, millimetres, whatever the drawing's scale; unset, SILHOUETTE_W in the drawing's own units. */
  silhouetteMm?: number;
  /** That outline in another width (the drawing's own units) and ink than SILHOUETTE_W in black: a colour model's finer line, where the scheme's colour tells it from the town and no heavy line has to. */
  silhouetteLine?: { w: number; ink: string };
  /** In a white model, the neighbours in a tone of their own (a light grey) instead of white, so what is built is the one thing that is not: the solar access views. */
  townFill?: string;
  /**
   * In a colour model, the outline of a neighbour given one of its own (`edge`) this wide, the drawing's units, where
   * it is not ZONE_EDGE_W: the fine gold round every neighbour of Flamingo's feasibility.
   */
  townEdgeW?: number;
  /**
   * In a colour model, the ground's inks where they are not the style's (atlasKit massingInks): the ground itself,
   * the lots' lines on it and the streets. The Feasibility's Canary massings are drawn on white (Z. 2026-12: "for
   * canary. please make the background for whole image white"); the report's built form keeps the style's cream.
   */
  paper?: { ground: string; lot: string; road: string };
  /** In a white model, its inks where they are not its greys: a drawing in a manner of its own (the floors drawing's). A line model keeps its own. */
  tone?: AxoTone;
  /**
   * In Kingfisher's line model, the edges of a neighbour given no colour of its own (drawn as `today`: grey walls, a
   * white roof, its edges dotted) and the ground's lot lines in these inks, not in the model's greys: the sun eye
   * views, drawn with no black and no grey line (feasibilitySheet.ts SHADOW_KF).
   */
  kfToday?: { edge: string; lot: string };
  /**
   * With `tone`, Flamingo's busy ground (DUO_GROUND) on it all the same: the streets coloured on their sandy footpaths
   * with yellow slips down the middle, a few tufts, hills and bushes on the open ground and, close up, the lots'
   * fences and a few animals, each in the tone's pen. The buildings keep the tone's inks: the floors drawing's
   * neighbours stay neutral (Z. 2026-12, of the massings' busy ground: "incorporate those changes into yeild sheets
   * to = the neighbours stay neutral though"). FLAMINGO_GROUND=plain leaves the ground as the tone has it.
   */
  busy?: boolean;
  /** A firmer outline round each building that is built, drawn with it: a translucent future in front of it does not lose it, a building in front of it covers it. */
  silhouette?: boolean;
  /** Set, the frame is fitted to the site and this many metres of town round it, and the town drawn to `reach` runs out past the frame's every edge; unset, everything within reach is fitted in. */
  focusM?: number;
  /**
   * Set, the frame is this many metres of ground across its width, the site at its middle, and the town runs out
   * past its every edge: the drawing fills its box to the border, where fitting everything within `reach` leaves a
   * round town in a square frame with empty corners. Only what can show in the frame is drawn; `reach` must take in
   * the frame's corners (frameReachM).
   */
  frameM?: number;
  /** Keep the trees that stand on the site (what stands today); a scheme clears them. */
  treesOnSite?: boolean;
  /** The bus routes, local metres, where the caller has them: the buses keep to them. Unset, a bus runs on the collector streets and above; empty, there is none. */
  busRoutes?: XY[][];
  /** A white model: the town round the site (the ground, the lots, the streets, the neighbours, the trees, the traffic,
   * the people) in white and greys, so the colours on what is built read alone. The built keeps its own fills. */
  mono?: boolean;
  /**
   * In a white model, the trees, the people and the traffic as the style draws them in its own isometric (the report's
   * built form): Kingfisher's canopies on their terracotta stems, its figures and its drawn cars; Canary's green
   * crowns and its traffic in colour. The ground, the streets and the neighbours stay the white model's. (Z. 2026-11:
   * "the Kingfisher isometry has different trees and people normally".) Heron's line model keeps its own.
   */
  entourage?: 'style';
  /**
   * The view, where it is not the massing's own (off the main frontage's corner, looking 35° down): the bearing the
   * camera stands at from the site, degrees clockwise from north, and its height over the horizon. A view from the
   * sun is the sun's bearing and its altitude: what it shows is in sun, what it hides is in shadow. The light is the
   * camera's then.
   */
  camera?: { azimuthDeg: number; elevationDeg: number };
  /** The drawing's scale, millimetres to the metre, where a set of views fitted to the site (`focusM`) share one (cameraFitScale); the view stays centred on what it would have fitted. */
  scale?: number;
  /** A study model: no trees, no traffic, no people, nothing that the sun study does not count. */
  bare?: boolean;
  /**
   * The caller's own fit: millimetres to the metre, and where the scene's origin stands on the page. A drawing that
   * sets things of its own in the town (a scheme's floors, taken apart) fits the town to them, not them to the town.
   * What cannot show in the box is left out, as in a filled frame.
   */
  fit?: { k: number; tx: number; ty: number };
  /**
   * With `fit`, whether the height plane over the site is "in the frame" is read off the frame itself: where its
   * outline falls in the box at the caller's fit, not by how far it stands over what is built. A booklet's one camera
   * (the Feasibility's, bookCamera) frames every page alike, so a plane is past the frame on all of them or on none,
   * and the note that says so follows what the page shows.
   */
  planeByFrame?: boolean;
  /**
   * With `fit`, the box of the page the town is laid out for, where the drawing is cut to less of it (its box): what
   * stands, the trees, the traffic and the people are chosen and set as for this box, and what of them falls outside
   * the drawing's box is cut there as anything is. The floors page lays its town out for the whole page and cuts it
   * under the page's name: laid out for the box it is cut to, its people and traffic were dealt along the streets
   * afresh, each one shifted, though only the frame's top had moved.
   */
  laidOutIn?: { x: number; y: number; w: number; h: number };
  /** Drawn on the ground, under everything that stands: the caller's own, in the page's millimetres (with `fit`). */
  onGround?: string;
  /**
   * Things of the caller's own that stand in the town, in the page's millimetres (with `fit`): each drawn in its
   * place among what stands, ordered and cut as a building is by what it occupies (`solid`), or as a small picture
   * standing at the ground point `at` where it gives none (occlusion.ts). What stands nearer covers it.
   */
  inserts?: {
    at: XY; svg: string;
    /** What it occupies, its footprint from z0 up to z1, metres: it is ordered by it, and a check of what stands in front reads it (render/audit.ts). */
    solid?: { rings: XY[][]; z0: number; z1: number };
    /** Its outline's width on the page, millimetres. */
    penMm?: number;
    /** Which of the caller's own it is (the floors page's tier), for a check to tell what is drawn on it. */
    tier?: number;
  }[];
  /** Ground kept clear of what is set on it for scale (a tree, a vehicle, a person): each a circle, metres. A caller's lettering and dimensions lie there. */
  keepClear?: { c: XY; r: number }[];
  /**
   * Ground the town is not laid out round, but where what it sets for scale is left off once it is laid out (a tree, a
   * vehicle, a person, a bicycle, a plant), each a circle, metres: nothing else moves. A caller's lettering moved after
   * the town was laid out round where it first stood lies there. The people and the traffic are dealt along the streets
   * in turn, each its colour and the next street's first place by how many were set before it: kept clear there, one
   * walker turned off a place gave the next its colour and moved the walkers of the streets after it, across the page.
   */
  leaveOff?: { c: XY; r: number }[];
  /** Where a caller gives a list, the drawing puts in it the ground points its planting stands on (Kingfisher's planted ground: each tuft, each shrub's foot and middle, each step of a hedge), metres: for checking where it went. */
  plantedAt?: XY[];
  /**
   * Where a caller gives a list, the drawing's notes (a height plane over the frame, the neighbours' futures over it)
   * go in it, each in its ink, for the caller to set beside the drawing; given none, they are written at the top of
   * the frame, the drawing's lines running under them.
   */
  notesOut?: { text: string; ink: string }[];
  /**
   * Where a caller gives a list, the drawing puts in it the order of what stands in it (occlusion.ts): what is
   * painted in front of what, where each thing is cut, and what is truly nearest at a point of the drawing.
   */
  occlusionOut?: Ordered[];
  /**
   * Where a caller gives one, the drawing says in it what its key may name only where it shows in the frame (townSeen):
   * a neighbour drawn dashed, its height not recorded, and a neighbour's future. The town is drawn to `reach`, past the
   * frame, and what stands nearer hides what is behind it: a key that named whatever the town held named a paler
   * dashed neighbour on Lidcombe's massings, whose three stand past the frame, and the futures on Manly's, none seen.
   */
  seenOut?: { unrecorded: boolean; future: boolean };
  /**
   * How much wider than drawn the caller draws every line afterwards (a floors manner's weight, which weighs the
   * floors drawing, this among it): each thing's cut grown for its outline as wide as it comes out, so the outline
   * of what stands in front still shows whole over what it hides. 1, the default, as drawn.
   */
  weight?: number;
}

/**
 * A white model's inks where a drawing has its own: each unset is the white model's. 'none' for an edge or a kerb
 * draws no line there, the faces told apart by their shade alone.
 */
export interface AxoTone {
  /** The buildings', the trees' and the traffic's outline; the ground's lines (lots, a street's axis); the kerbs. */
  edge?: string; line?: string; kerb?: string;
  /** The people, and a fine outline round them where they are white. */
  figure?: string; figureEdge?: string;
  glass?: string; chassis?: string;
  /** The ground, the streets kerb to kerb, a park. */
  ground?: string; road?: string; park?: string;
  /** The buildings' and the traffic's walls shaded toward this colour, not toward black. */
  shade?: string;
  /** What the buildings' shadows on the ground are laid in, whatever the style (a glossy style lays them without it, in a grey); 'none' lays none. */
  cast?: string;
  /** A tree's crown, its outline and its trunk. */
  tree?: string; treeEdge?: string; trunk?: string;
  /** A vehicle's body. */
  body?: string;
  /** The line a style draws its own trees, people and traffic in, where it draws them in one (Flamingo's, near black), in this colour instead. */
  pen?: string;
  /** Every building's outline dotted so (a dash array): the town a ghost. */
  dotted?: string;
  /** A building whose height is not recorded: its fill, and its outline's dashes, where they are not the model's (the town's fill, dashed). */
  unknown?: { fill?: string; dash?: string };
}

/** The white model's greys: its edges, its ground lines, its kerbs, its people. */
const MONO = { edge: '#8f8f8f', line: '#d2d2d2', kerb: '#8f8f8f', figure: '#b4b4b4', glass: '#ececec', chassis: '#c4c4c4' };
/**
 * The line model's inks (Heron): the town drawn in black line on white, as an architect's axonometric is. Every
 * building a white volume in a black outline, no shade on its faces; the ground's lines in greys, each of its
 * surfaces in a hatch of its own (groundHatches);
 * the trees white in their contour with their limbs drawn; the people and the traffic white in outline. What is built
 * on the site carries the heavier line. A neighbour keeps a tone where the caller gives one (the report's storeys), flat.
 */
const LINE = { edge: '#1a1a1a', line: '#c6c6c6', kerb: '#7a7a7a', figure: '#ffffff', glass: '#ffffff', chassis: '#ffffff' };
/**
 * Kingfisher's line model (Z. 2026-12, after a drawing of a floor plate lifted off its building: "kingfisher will be
 * dramaticaly changed … very line like, colourfull lines there"): the town on white in coloured line, no shade on a
 * face and no shadow on the ground. What is built white in a light blue line (`built`), the storeys ruled on its walls
 * a paler blue, a firmer cut of the blue round it; the neighbours, by default, white in a line of their zones' colours
 * (KF_TOWN), the trees line drawings of a few kinds (KF_TREES) and the open ground planted (KF_PLANT), as kfTown(),
 * kfTrees() and kfGround() below say. Until then, and still with KINGFISHER_TOWN=today, KINGFISHER_TREES=ring and
 * KINGFISHER_GROUND=plain, the neighbours grey walls under white roofs, their edges dotted in a pale grey (`edge`,
 * `wall`), dashed where no height is recorded; the ground's lines pale greys; each tree a green ring on a short stem,
 * white inside. The people and the traffic white in a blue-grey line (`pen`); the site's chain line and the
 * dimensions in a deep blue (`deep`). KINGFISHER_3D=colour keeps its glossy colour model.
 */
export const KF_LINE = { edge: '#bdbfc1', line: '#d9dadc', kerb: '#c2c4c7', figure: '#ffffff', glass: '#ffffff', chassis: '#ffffff',
  wall: '#e7e7e7', built: '#86a2d6', outline: '#6f8fd0', storey: '#c4d4f1', deep: '#1b38b7', tree: '#14a05c', pen: '#8d9ab3',
  /** The streets: their kerbs in an orange of their own and the line down their middle a pale cut of it (Z. 2026-12: "make also car and road, all different colours"). */
  road: '#ee8a3a', axis: '#f5c194' };
/** Kingfisher's line model's traffic and people: each vehicle, each walker and each rider white in a line of one of these in turn, a breath of it on the vehicle's body. */
export const KF_CARS = ['#e0505a', '#1fa5a0', '#9466d6', '#e46aa8', '#e9b824', '#4f6fd0'];
/** The violet of them, by its name: the ink of the option built to the full height on the pages that compare the options (feasibilitySheet.ts PATH_INKS). */
export const KF_VIOLET = KF_CARS[2];
/** Kingfisher's line model's widths on paper, millimetres: the neighbours', the futures' glass, what is built and the line round it, its storeys; the trees' rings and stems; the neighbours' dots and the dashes of one with no recorded height. */
export const KF_MM = { neighbour: 0.16, future: 0.14, built: 0.2, silhouette: 0.34, storey: 0.1, tree: 0.2, stem: 0.55, dot: [0.25, 0.3], dash: [1, 0.5] };
/** Kingfisher's line model's trees, metres: the ring this share of the crown's radius, within `min` and `max`, on a stem `stem` tall. */
const KF_TREE = { k: 0.55, min: 1.2, max: 3.2, stem: 1.6 };
/** Whether this render's 3D views are Kingfisher's line model. */
/**
 * Where a line over a 3D drawing is hidden: by the box of a height plane over the site (its ring from the ground to
 * `hz`, seen as a solid) or by what is built on the site. A point is hidden where the line of sight through it meets one
 * of them nearer the eye, that is higher up the line of sight than the point itself.
 */
export function boxHides(ring: XY[], hz: number, built: { rings: XY[][]; z0: number; z1: number }[]) {
  return (view: ReturnType<typeof viewOfCamera>) => {
    const solids = [{ rings: [ring], z0: 0, z1: hz }, ...built].filter((b) => b.z1 > b.z0).flatMap((b) => convexPieces(b.rings.filter((rg) => rg.length >= 3), view).map((plan) => ({ plan, z0: b.z0, z1: b.z1 })));
    return (p: XY, z: number) => { const [X, Y] = view.toPaper(p, z); return solids.some((c) => { const h = rayHeight(c, X, Y, view); return h != null && h > z + 0.05; }); };
  };
}
/** The stretches of a line from (a, za) to (b, zb) that `hidden` leaves seen, each end found to a few centimetres. */
export function visibleRuns(a: XY, za: number, b: XY, zb: number, hidden: (p: XY, z: number) => boolean): [{ p: XY; z: number }, { p: XY; z: number }][] {
  const at = (t: number) => ({ p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, z: za + (zb - za) * t });
  const len = Math.hypot(b.x - a.x, b.y - a.y, zb - za);
  if (len < 1e-6) return [];
  const n = Math.max(2, Math.ceil(len / 0.25)), seen = (t: number) => { const q = at(t); return !hidden(q.p, q.z); };
  const edge = (t0: number, t1: number, s0: boolean) => { for (let i = 0; i < 12; i++) { const m = (t0 + t1) / 2; if (seen(m) === s0) t0 = m; else t1 = m; } return (t0 + t1) / 2; };
  const out: [{ p: XY; z: number }, { p: XY; z: number }][] = [];
  let prev = seen(0), from = prev ? 0 : -1;
  for (let i = 1; i <= n; i++) {
    const t = i / n, now = seen(t);
    if (now !== prev) { const e = edge((i - 1) / n, t, prev); if (now) from = e; else { if (e - from > 1e-3) out.push([at(from), at(e)]); from = -1; } }
    prev = now;
  }
  if (prev && 1 - from > 1e-3) out.push([at(from), at(1)]);
  return out;
}
export const kfLine = () => deckLook().id === 'kingfisher' && process.env.KINGFISHER_3D !== 'colour';
/**
 * Kingfisher's town round the site, three choices (Z. 2026-12, of the page "Rebuilt to what stands": "dont use grey
 * fills there i think. it should be bussy colourfill line like think. grey shouldnt be there. and fills maybe not too.
 * but i am not sure"; "maybe add more plantary"; "maybe different trees, not sure."). Each is an environment variable:
 * - KINGFISHER_TOWN, the neighbours: `line` (the default), each white, its edges in its zone's colour (the caller's
 *   `edge`, KF_TOWN), solid where its height is recorded and dashed where not; `tint`, the same line with a pale tint
 *   of its colour on its walls, its roof white; `today`, as they were drawn until then, grey walls under white roofs,
 *   their edges dotted in grey. A neighbour the caller gives no colour is drawn as `today` in each: the views from the
 *   sun, whose grey is what casts and catches shade.
 * - KINGFISHER_TREES: `varied` (the default), each tree one of a few kinds drawn in line (KF_TREES), or `ring`, the
 *   green ring on a stem it was.
 * - KINGFISHER_GROUND: `planted` (the default), shrubs, low hedges and tufts of grass drawn on the open ground for
 *   the picture (KF_PLANT), or `plain`, none.
 * KINGFISHER_TOWN=today KINGFISHER_TREES=ring KINGFISHER_GROUND=plain draw the town exactly as it was.
 */
export type KfTown = 'line' | 'tint' | 'today';
export const kfTown = (): KfTown => { const v = process.env.KINGFISHER_TOWN; return v === 'tint' || v === 'today' ? v : 'line'; };
export const kfTrees = (): 'varied' | 'ring' => (process.env.KINGFISHER_TREES === 'ring' ? 'ring' : 'varied');
export const kfGround = (): 'planted' | 'plain' => (process.env.KINGFISHER_GROUND === 'plain' ? 'plain' : 'planted');
/**
 * Kingfisher's town in coloured line (KINGFISHER_TOWN=line or tint): each family of zones in a firm cut of the
 * strong colour Kingfisher draws its buildings in (template.ts, its categories' figures), dark enough to read as a
 * fine line on white and clear of what else the drawing colours (the blue of what is built, the orange of the
 * kerbs, the trees' green). Low density houses an ochre, between their family's peach and its yellow ground (the
 * kerbs have the orange); medium density and general residential a pink; high density a teal; the centres a plum,
 * Kingfisher's purple lightened: its blue is what is built's, the envelopes' and the site's, and a centre in a
 * blue (a cerulean was tried) is read with them, its dashes with theirs; mixed use a coral; open space a sea green; the
 * rest a violet, the family of its hospitals, schools and halls: industry, infrastructure and railways, which
 * Kingfisher draws grey, and a building on no zone. `wall`: the share of its colour on a wall in `tint`; its roof white.
 * `wallChroma`: the least a wall's tint keeps between its strongest and weakest of red, green and blue, so it reads as
 * a pale tint of its line and not a grey: a softer colour takes more of itself to it, up to `wallMost` (kfWallTint).
 * `ringMm`: the line round a strata scheme (AxoNeighbour.ring), in its class's colour, as the colour models outline it,
 * dashed as the neighbour's own edges are where its height is not recorded.
 * `lot`: the lot lines on the ground, Kingfisher's pale cyan where they were a grey ("grey shouldnt be there").
 */
export const KF_TOWN = {
  r2: '#d9a12a', r3: '#d95ba0', r4: '#2aa5aa', centre: '#9b4f9e', mixed: '#dd7458', open: '#36a982', other: '#8a78cc',
  wall: 0.16, wallChroma: 16, wallMost: 0.36, ringMm: 0.2, lot: '#b3dadc',
};
/**
 * A neighbour's walls in KINGFISHER_TOWN=tint: a pale tint of its line, KF_TOWN.wall of it, or more of a soft colour,
 * whose tint at that share would be all but a grey (the centres' plum at 16% is #efe3ef, the report's storeys' muted
 * lines paler still): enough for KF_TOWN.wallChroma between its strongest and weakest channel, at most `wallMost`.
 */
export function kfWallTint(pen: string): string {
  const n = parseInt(pen.slice(1), 16), ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255], c = Math.max(...ch) - Math.min(...ch);
  return tint(pen, c > 0 ? Math.min(KF_TOWN.wallMost, Math.max(KF_TOWN.wall, (KF_TOWN.wallChroma + 0.5) / c)) : KF_TOWN.wall);
}
/** A neighbour's line in Kingfisher's coloured town, by the family of its zone (model.ts zoneToCategory): none, or one Kingfisher draws grey, its violet. */
export function kfTownPen(category: string | null | undefined): string {
  switch (category) {
    case 'r2': return KF_TOWN.r2;
    case 'r3': return KF_TOWN.r3;
    case 'r4': return KF_TOWN.r4;
    case 'localCentre': case 'commercial': case 'retail': return KF_TOWN.centre;
    case 'mixedUse': return KF_TOWN.mixed;
    case 'openSpace': return KF_TOWN.open;
    default: return KF_TOWN.other;
  }
}
/**
 * What is built, where the town round it is in colour (KINGFISHER_TOWN=line or tint): the line round it a deeper cut
 * of its blue and heavier, so it reads first among the coloured neighbours, mm.
 */
export const KF_FIRM = { outline: '#3f63c9', mm: 0.42 };
/**
 * Kingfisher's trees in line (KINGFISHER_TREES=varied): each white inside, in one of a few greens by its place, on a
 * short trunk, as large as its ring was (KF_TREE): a broadleaf, its crown a soft scalloped round with a few limbs
 * drawn in it; a columnar tree, narrow and upright; a conifer in tiers; and, now and then on a street's verge, a palm.
 * Each tree is the same kind and green in every drawing of it from the same side (by its place). `share`: each
 * kind's share, the palms' of the trees standing within `verge` metres of a street and none within `palmOffSiteM` of
 * the site, where a tall palm would stand over what is built; a conifer only off the verges, a street's trees being
 * broadleaves and palms; a columnar tree only among the smaller crowns (`columnarUpTo`, the crown's radius, metres).
 * A palm, a conifer or a columnar tree whose foot a building of the town hides, or the site within `behindSiteM`
 * metres in front of it, is a broadleaf: only its top would show, its fronds or its point over that roof, as if it
 * grew there (Lidcombe's palm on a roof's corner on its floors pages). Whatever its kind, what stands in front of it
 * covers it, as it covers anything behind it (occlusion.ts).
 */
export const KF_TREES = {
  greens: ['#14a05c', '#14a05c', '#0f8a6c', '#4f9d32'],
  share: { palm: 0.14, conifer: 0.16, columnar: 0.16 }, verge: 6, columnarUpTo: 3, palmOffSiteM: 15, behindSiteM: 40,
  /** A limb's width, a share of the crown's line. */
  limb: 0.65,
};
/**
 * Kingfisher's planted ground (KINGFISHER_GROUND=planted), drawn for the picture as Flamingo's busy ground is
 * (DUO_GROUND), and placed as it is: on a jittered grid on paper, off the streets, their footpaths, the buildings and
 * the site, the sizes and the spacing on paper ("maybe add more plantary"; of Flamingo's first trial, "this is maybe
 * too bussy … just couple plants and hills"): shrubs, white in a green line, and tufts of grass on the open ground,
 * about as many to the square millimetre of paper as Flamingo's tufts, hills and bushes (`share` over `stepMm` squared
 * against DUO_GROUND's): the tufts a little fewer than Flamingo's tufts, the shrubs a little more than its hills and
 * bushes. In a view drawn at least `hedge.minK` mm to the metre, a low hedge along one lot line in six besides. Of a
 * floors page drawn with twice as many and a hedge on one lot line in three, Z. 2026-12: "this is good. just do the
 * enviroment little less busy", "i mean just less grass and small things people and cars are ok": the grass cut the
 * most, to about two in five of what was drawn there, the shrubs to about two in three, the hedges to half; the trees,
 * the people and the traffic as they were. Nothing stands where a building just behind it (`behindM`, metres) would be
 * drawn over it, or where the site just behind it is, and nothing within `siteM` metres of the site's boundary, so
 * none is read as standing on its line. No shrub or tuft is drawn within `clearMm` mm on paper of a person, a bicycle
 * or a vehicle as drawn, from its feet or wheels to its head or roof, nor of a hedge: a shrub planted just behind a
 * walker on a footpath stuck out on both sides of them, the walker read as standing in a bush, and one stood over a
 * hedge's foot ("people and cars are ok": they keep their ground).
 */
export const KF_PLANT = {
  stepMm: 3.2, share: { tuft: 0.027, shrub: 0.035 }, shrubMm: [1.9, 3], tuftMm: [0.9, 1.3], lineMm: 0.12,
  greens: ['#14a05c', '#0f8a6c', '#4f9d32'], tuft: '#4f9d32',
  hedge: { share: 0.17, minM: 4, h: 0.95, stepM: 0.9, minK: 0.9, green: '#14a05c' },
  behindM: 2.2, siteM: 1.5, clearMm: 0.6,
};
/**
 * Flamingo's colour model in two colours, after an illustrator's isometric town (Z. 2026-12, with a drawing of a city
 * in teals, oranges, yellows and violets: "is it possible to keep flamengo more colourfull? maybe use 2 colour shading
 * or something"). Each building keeps its colour (its zone's, its storeys', its use's) on its roof and on the wall to
 * the light, and the wall turned from the light takes a second colour (duoShade): a deeper neighbouring hue, not a
 * darker grey of the first; its edges are the figures' dark line. The light falls from the viewer's right, a little
 * from behind (DUO.lightDeg off the line of sight), so every building shows its two colours, whichever way the site
 * faces: a wall square to the viewer in the second, its roof and the wall to the right in its own.
 * FLAMINGO_3D=flat draws the model as it was, one colour lightly shaded.
 * The feasibility's town in it was each neighbour in one of six of the illustration's colours, by its place (Z., on
 * a trial of it: "i like that … push this idea to yeild for flamengo"); then, of that town beside the floors page's
 * neutral one, "just to keep surorunding buildings with grey". So a neighbour there is given the neutral's fill, the
 * shade its walls turn toward (`shade`) and a gold outline (`edge`, `scene.townEdgeW` wide) by the feasibility sheet
 * (feasibilitySheet.ts, flamingoMix), and a building so shaded takes no second colour. The report's built form keeps
 * its storeys' colours: there the colour is the height.
 */
export const flamingoDuo = () => deckLook().id === 'flamingo' && process.env.FLAMINGO_3D !== 'flat';
/**
 * A town in the illustration's own colours: each building in one of six of them, chosen by its place, not by its
 * zone or its storeys. A mint, a sky blue, a yellow, an apricot, a lilac and a leaf green; no coral, which is the
 * site's. The feasibility's massing pages drew their neighbours so (Z. 2026-12, on a trial of the two-colour model:
 * "i like that … push this idea to yeild for flamengo") until its mix made them grey; the site report's built form
 * page draws its town so now (slides.ts, formTownSix: Z., of that massing page, "report should have this graphic";
 * "Site report only, Built form page. its not in feasibility").
 */
export const DUO_TOWN = ['#a6dccf', '#a9c4ec', '#f6d26b', '#f4b07a', '#c4b8ee', '#bfe3a6'];
/** A building's colour in the six-colour town, by where it stands (its footprint's middle, local metres). */
export const duoTownInk = (cen: XY) => DUO_TOWN[Math.floor(rand(cen, 23) * DUO_TOWN.length)];
/** The gold round a building of the six-colour town: the line the feasibility's massings drew round a strata scheme, round every one. */
export const DUO_TOWN_GOLD = '#d2952d';
/** The two-colour model: the light's turn off the line of sight, the band of turn over which a wall goes from its colour to its second, its roof's lift, its edges. */
export const DUO = { lightDeg: 110, lit: 0.18, dark: -0.12, roof: 1.3, edge: '#23262c', edgeW: 0.09 };
/** A colour's second colour in the two-colour model; its roof. */
export const duoOf = (c: string) => duoShade(c);
export const duoRoof = (c: string) => shade(c, DUO.roof);
/**
 * Flamingo's busy ground, with the two-colour model (Z. 2026-12: "the ground looks very flat. is it possible to add
 * there some context so it looks more busy? leaves, hills, fences", then "roads should have some colurs maybe"): the
 * streets a soft blue-grey with a sandy footpath along each kerb and yellow slips down the middle; on the open ground
 * between the buildings, a few tufts of grass, low grassy hills and small bushes, scattered as an illustrator
 * scatters them, each placed off the streets, the buildings and the site; and, in a close view, a timber fence
 * along each lot's line. Their sizes and their spacing are set on paper, so a town across the spread and a street
 * close up carry them alike. FLAMINGO_GROUND=plain leaves the ground as it was.
 */
export const DUO_GROUND = {
  road: '#d5dcec', footpath: '#f6e2bd', footM: 3.4, kerb: '#8794b8', dash: '#f6c544',
  /**
   * The scatter's grid on paper, mm, and the share of each thing: a tuft, a leaf, a hill, a bush (the rest bare). A few
   * of each: Z., on a first trial of one tuft or leaf in two cells, "this is maybe too bussy … just couple plants and
   * hills"; the leaves left out.
   */
  stepMm: 3.4, share: { tuft: 0.035, leaf: 0, hill: 0.014, bush: 0.022 },
  tuft: '#4a9d9c', leaves: ['#9cc56b', '#f6c544', '#ea8a3c', '#5fa59a', '#e46f5a'], hill: ['#cfe3b0', '#bfe0c4', '#dfe8b8'], hillLine: '#5f9e7c',
  bush: ['#2f8f88', '#5fa59a', '#8fc29a'], fence: '#a87a52', fenceM: { post: 2.4, top: 1.1, mid: 0.55 }, fenceMinK: 1.2,
  /**
   * Animals, in a close view alone and very few (Z. 2026-12: "maybe some animals too. if possible in same style. like
   * birds and squrels and cats", "but very moderate"): each drawn as the figures are, a flat colour in the dark line,
   * larger than life as the figures' trees are, so it reads; their share of the scatter's cells, their size on paper
   * (mm a unit of the drawings below) and their coats. A few birds fly over in twos and threes, over everything.
   */
  animals: { cat: 0.0011, squirrel: 0.0011, bird: 0.0016, flock: 0.00035 }, animalMm: { cat: 1.25, squirrel: 1.2, bird: 1.05, flock: 1.9 },
  coats: { cat: ['#ea8a3c', '#8a8f99', '#2f3238', '#fcf9ee'], squirrel: ['#b8683a', '#9aa0a8'], bird: ['#b07a52', '#6c8fd8', '#fcf9ee', '#e46f5a'] },
};
/**
 * The animals, drawn facing right on a unit about their feet (y up the page negative), as the figures are: each a
 * flat fill in the dark line, its details in the line alone.
 */
const ANIMAL = {
  cat: { fill: 'M-0.32,0C-0.44,-0.42 -0.24,-0.8 0.04,-0.82C0.3,-0.82 0.4,-0.42 0.3,0Z M-0.07,-0.98A0.21,0.2 0 1,0 0.35,-0.98A0.21,0.2 0 1,0 -0.07,-0.98Z M-0.04,-1.06L-0.02,-1.26L0.1,-1.14Z M0.2,-1.14L0.32,-1.26L0.33,-1.05Z',
    line: 'M-0.3,-0.06C-0.62,-0.06 -0.7,-0.3 -0.56,-0.46' },
  squirrel: { fill: 'M-0.12,-0.22C-0.72,-0.26 -0.82,-1.06 -0.3,-1.1C0.02,-1.12 0.02,-0.82 -0.2,-0.8C-0.44,-0.77 -0.42,-0.46 -0.12,-0.44Z M-0.18,0C-0.24,-0.3 -0.08,-0.56 0.14,-0.56C0.34,-0.56 0.38,-0.3 0.3,0Z M0.08,-0.66A0.15,0.14 0 1,0 0.38,-0.66A0.15,0.14 0 1,0 0.08,-0.66Z M0.18,-0.76L0.22,-0.9L0.28,-0.76Z',
    line: '' },
  bird: { fill: 'M-0.3,-0.3A0.32,0.19 0 1,0 0.34,-0.3A0.32,0.19 0 1,0 -0.3,-0.3Z M0.18,-0.5A0.12,0.12 0 1,0 0.42,-0.5A0.12,0.12 0 1,0 0.18,-0.5Z M0.41,-0.54L0.54,-0.5L0.41,-0.46Z M-0.26,-0.32L-0.52,-0.46L-0.5,-0.28Z',
    line: 'M-0.02,-0.12L-0.04,0M0.1,-0.12L0.1,0' },
};
/** An animal's lines on its unit, as written: its fill's outline, and its details' line where it has one. */
const artPen = (kind: keyof typeof ANIMAL) => ({ fill: (0.08 / DUO_GROUND.animalMm[kind]).toFixed(3), line: `${(kind === 'cat' ? 0.11 : 0.07) / DUO_GROUND.animalMm[kind] * 1.0}` });
/** The box an animal's art takes on its unit, its lines in (drawnBox). */
const artBox = (kind: keyof typeof ANIMAL): Frame => {
  const art = ANIMAL[kind], pen = artPen(kind), a = drawnBox(art.fill, Number(pen.fill) / 2);
  if (!art.line) return a;
  const b = drawnBox(art.line, Number(pen.line) / 2);
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
};

export const busyGround = () => process.env.FLAMINGO_GROUND !== 'plain';
export type VehicleKind = 'car' | 'van' | 'truck' | 'semi' | 'bus';

/** A vehicle in the traffic: its middle, the way it travels (u) and its left (n), half its length and half its width, metres. */
export interface Vehicle { kind: VehicleKind; c: XY; u: XY; n: XY; half: number; hw: number }

/** Each kind's size, half its length and half its width: a car, a delivery van, a rigid truck, an articulated truck, a bus. */
export const VEHICLE_SIZE: Record<VehicleKind, { half: number; hw: number }> = {
  car: { half: 2.2, hw: 0.9 }, van: { half: 2.95, hw: 1.0 }, truck: { half: 4.3, hw: 1.25 }, semi: { half: 8.25, hw: 1.25 }, bus: { half: 6.25, hw: 1.25 },
};

// The mix down a street by its class (NSW topographic hierarchy: 1 motorway … 6 local), taken in turn: the
// articulated trucks on the arterials and above, the buses on the collectors and above, a rigid truck now and then
// even down a local street (a removalist, the bins), delivery vans everywhere.
const MIX: Record<'arterial' | 'subArterial' | 'collector' | 'local', VehicleKind[]> = {
  arterial: ['car', 'bus', 'car', 'truck', 'car', 'van', 'car', 'semi', 'car', 'car', 'van', 'bus', 'car', 'truck'],
  subArterial: ['car', 'van', 'car', 'bus', 'car', 'truck', 'car', 'car', 'van', 'car'],
  collector: ['car', 'van', 'car', 'bus', 'car', 'car', 'truck', 'car', 'van', 'car'],
  local: ['car', 'van', 'car', 'car', 'car', 'truck', 'car', 'car', 'van', 'car', 'car', 'car'],
};
/** What a vehicle that does not fit its slot gives way to, the next smaller. */
const SMALLER: Record<VehicleKind, VehicleKind | null> = { semi: 'truck', truck: 'van', bus: 'car', van: 'car', car: null };

/** Whether two vehicles' outlines come within `gap` metres of each other: the separating axis test on two oriented rectangles. */
export function vehiclesClash(a: Vehicle, b: Vehicle, gap = 0): boolean {
  const dx = b.c.x - a.c.x, dy = b.c.y - a.c.y;
  if (Math.hypot(dx, dy) > a.half + b.half + 2 * gap + 3) return false;
  for (const ax of [a.u, a.n, b.u, b.n]) {
    const reach = (v: Vehicle) => v.half * Math.abs(v.u.x * ax.x + v.u.y * ax.y) + v.hw * Math.abs(v.n.x * ax.x + v.n.y * ax.y);
    if (Math.abs(dx * ax.x + dy * ax.y) > reach(a) + reach(b) + gap) return false;
  }
  return true;
}

/** Whether a point stands within `pad` metres of a vehicle's outline. */
export function underVehicle(p: XY, v: Vehicle, pad = 0): boolean {
  const dx = p.x - v.c.x, dy = p.y - v.c.y;
  return Math.abs(dx * v.u.x + dy * v.u.y) <= v.half + pad && Math.abs(dx * v.n.x + dy * v.n.y) <= v.hw + pad;
}

/** A vehicle's four corners, drawn in by `inset` metres. */
const corners = (v: Vehicle, inset = 0): XY[] => {
  const h = v.half - inset, w = v.hw - inset;
  return [[h, w], [h, -w], [-h, -w], [-h, w]].map(([s, q]) => ({ x: v.c.x + v.u.x * s + v.n.x * q, y: v.c.y + v.u.y * s + v.n.y * q }));
};

/**
 * The traffic down the streets: a slot every so often down each street in each direction, on the left of its axis as
 * the road rules have it, none down a lane. The slots nearest the site take their street class's mix first, so the
 * frame shows a bit of each; a bus keeps to the bus routes where they are given. A vehicle that would stand over a
 * kerb, a building or another vehicle gives way to the next smaller that fits, a car at the least, or to nothing.
 */
export function placeTraffic(cw: Carriageway, opts: { reach: number; footprints: XY[][]; busRoutes?: XY[][]; /** Where a vehicle may stand at all (a frame the drawing is cut to); anywhere within reach where unset. */ within?: (p: XY) => boolean }): Vehicle[] {
  const { reach, footprints, busRoutes } = opts;
  // each ring with its bounds, so a point far off is let go before the ring is walked
  const boxed = (rg: XY[]) => ({ rg, x0: Math.min(...rg.map((p) => p.x)), x1: Math.max(...rg.map((p) => p.x)), y0: Math.min(...rg.map((p) => p.y)), y1: Math.max(...rg.map((p) => p.y)) });
  const within = (p: XY, b: ReturnType<typeof boxed>) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && inRing(p, b.rg);
  const surfaces = cw.polygons.filter((rings) => rings[0]?.length >= 3).map(([outer, ...holes]) => ({ outer: boxed(outer), holes: holes.filter((h) => h.length >= 3).map(boxed) }));
  const buildings = footprints.filter((rg) => rg.length >= 3).map(boxed);
  const onRoad = (p: XY) => surfaces.some(({ outer, holes }) => within(p, outer) && !holes.some((h) => within(p, h)));
  // a vehicle's outline, drawn in a little: its middle, and points down both its sides no more than 1.5 m apart, so a
  // long one cannot straddle a kerb's corner or a building between its ends
  const outline = (v: Vehicle): XY[] => {
    const h = v.half - 0.15, w = v.hw - 0.15, k = Math.max(1, Math.ceil((2 * h) / 1.5));
    const pts = [v.c];
    for (let i = 0; i <= k; i++) for (const q of [w, -w]) { const s = -h + (2 * h * i) / k; pts.push({ x: v.c.x + v.u.x * s + v.n.x * q, y: v.c.y + v.u.y * s + v.n.y * q }); }
    return pts;
  };
  // a route runs along a slot where one of its segments passes within 8 m of it, running the same way
  const onRoute = (c: XY, u: XY) => (busRoutes ?? []).some((line) => line.some((a, i) => {
    if (!i) return false;
    const b = line[i - 1], dx = a.x - b.x, dy = a.y - b.y, l2 = dx * dx + dy * dy;
    if (!l2 || Math.abs(dx * u.x + dy * u.y) / Math.sqrt(l2) < 0.85) return false;
    const t = Math.max(0, Math.min(1, ((c.x - b.x) * dx + (c.y - b.y) * dy) / l2));
    return Math.hypot(c.x - b.x - t * dx, c.y - b.y - t * dy) <= 8;
  }));
  const slots: { c: XY; u: XY; n: XY; hierarchy: number }[] = [];
  cw.axes.forEach(({ axis, left, right, road }, ri) => {
    if (road.hierarchy >= 7) return;
    const lane = Math.min(2.6, (left + right) / 4);
    const step = 24 + road.hierarchy * 3;
    for (const dir of [1, -1]) {
      for (const { p, t } of alongLine(axis, step, dir > 0 ? 6 + (ri % 4) * 5 : 17 + (ri % 3) * 6)) {
        const u = { x: t.x * dir, y: t.y * dir }, n = { x: -u.y, y: u.x };   // the left of the direction of travel
        slots.push({ c: { x: p.x + n.x * lane, y: p.y + n.y * lane }, u, n, hierarchy: road.hierarchy });
      }
    }
  });
  slots.sort((a, b) => Math.hypot(a.c.x, a.c.y) - Math.hypot(b.c.x, b.c.y));
  const placed: Vehicle[] = [];
  const turn: Record<keyof typeof MIX, number> = { arterial: 0, subArterial: 0, collector: 0, local: 0 };
  const fits = (v: Vehicle) => outline(v).every((p) => Math.hypot(p.x, p.y) <= reach && onRoad(p) && !buildings.some((b) => within(p, b)))
    && !placed.some((o) => vehiclesClash(v, o, 0.4));
  for (const s of slots) {
    if (Math.hypot(s.c.x, s.c.y) > reach || (opts.within && !opts.within(s.c))) continue;
    const routed = busRoutes ? onRoute(s.c, s.u) : s.hierarchy <= 5;
    // a local street a bus route runs down takes a collector's mix
    const cls: keyof typeof MIX = s.hierarchy <= 3 ? 'arterial' : s.hierarchy === 4 ? 'subArterial' : s.hierarchy === 5 || (busRoutes && routed) ? 'collector' : 'local';
    const mix = MIX[cls];
    let kind: VehicleKind | null = mix[turn[cls]++ % mix.length];
    if (kind === 'bus' && !routed) kind = 'car';
    for (; kind; kind = SMALLER[kind]) {
      const v: Vehicle = { kind, c: s.c, u: s.u, n: s.n, ...VEHICLE_SIZE[kind] };
      if (fits(v)) { placed.push(v); break; }
    }
  }
  return placed;
}

/** A colour darkened (f < 1) or lightened toward white (f > 1). */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

const FUTURE_DASH = '1.4,0.8', FUTURE_OPACITY = 0.18;
const nf = (v: number) => Math.round(v).toLocaleString('en-AU');

/** How far `p` is from the segment a–b. */
function segDist(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

function inRing(p: XY, rg: XY[]): boolean {
  let c = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    if ((rg[i].y > p.y) !== (rg[j].y > p.y) && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) c = !c;
  }
  return c;
}

/**
 * How the trees and the people are drawn. Plain (Heron, Canary, a white model): a tree a flat disc in the style's
 * green with a lighter one over it, a person a slip of colour with a head. Illustrated, as an illustrator's isometric
 * draws a town: each crown outlined, in its shade with the lit part over it towards the light and a highlight, its
 * shadow on the ground; a person with legs, clothes and a face, a little larger than life; more of them walking the
 * footpaths, some in twos, and people gathered in the parks. Flamingo's trees are the flat ones of an illustrator's
 * isometric town (Z. 2026-11, after her reference): a few plain shapes in two deep teals, no outline, shading or
 * shadow, each on a thin trunk whose line runs up into it, a short bar on the ground at its foot; its people and its
 * traffic in line alone, cream with one thin dark line round each part and a pale warm bar under them, the people
 * in vector at the town's own scale, on a cream ground. Kingfisher's
 * are loose canopies, flat, many small leaf clumps with light through them and the fork of the branches under them,
 * without an outline or a shadow, after an illustrated masterplan. Each style's trees are in its own green, deeper or
 * lighter tree to tree. (`cloud`, a crown of a few lobes outlined, shaded and lit and casting its shadow, was
 * Flamingo's and is kept for a style that asks for it.)
 */
interface AxoLook {
  crown: 'disc' | 'cloud' | 'canopy' | 'flat';
  people: 'slip' | 'figure';
  crowd: boolean;
  /** The trees' greens, taken tree by tree; and the few in another colour (a blossom, an autumn tree), each with its share. */
  greens: string[];
  accents: [string, number][];
  /** Narrow upright trees among the small ones, this share of them. */
  columnar: number;
  /** The trees cast their shadows on the ground. */
  shadows: boolean;
  /** The people and the traffic in line alone (render/people.ts, LineFigure): cream, one thin line, a pale patch under them. */
  line?: LineFigure;
}
/** Flamingo's flat trees: its two teals, tree by tree, and the lighter one its ruled shields take; the lines in each a deeper cut of it. */
const FLAT_TEAL = { crown: '#167d7f', deep: '#0b5f66', light: '#5fa59a' };
/**
 * Flamingo's line figures: the cream of its streets (atlasKit, massingInks), a near-black line, a pale orange bar or
 * patch on the ground; and the few flat colours some of its people's clothes take (a yellow, an orange, a pale blue, a
 * teal, as Z.'s sheet of the people has them). Its vehicles stay in the cream alone.
 */
const FLAT_LINE: LineFigure = { fill: '#fcf9ee', line: '#23262c', ground: '#f9dfae', accents: ['#f6c544', '#ea8a3c', '#b3cdea', '#4a9d9c'] };
/**
 * How large Flamingo's people in line are drawn, times life: at the town's own scale (Z. 2026-11; they were tried at
 * three times life, as the references draw theirs, and read as giants beside a massing that is to scale). Set over
 * 2, there are fewer of them to suit: a third as many on the footpaths, a quarter as many groups in the parks.
 */
export const LINE_FIGURE_SIZE = 1;
/** The dashes down the middle of Flamingo's streets, metres: each drawn in outline, as the references' are. */
const ROAD_DASH = { len: 1.7, w: 0.42, pitch: 4.2 };
/** The line round a line figure's parts, metres in the scene whatever size the figure is drawn: a little finer than the vehicles'. */
const LINE_FIGURE_PEN = 0.04;
const PLAIN: AxoLook = { crown: 'disc', people: 'slip', crowd: false, greens: [], accents: [], columnar: 0, shadows: false };

/** The look of a drawing's trees and people, by the style; plain in a white model. */
function lookOf(M: ReturnType<typeof massingInks>, mono: boolean): AxoLook {
  const style = deckLook().id;
  // Heron's line model: each tree a canopy in white, its contour and its limbs black; the people plain, in outline
  if (style === 'heron') return { crown: 'canopy', people: 'slip', crowd: false, greens: ['#ffffff'], accents: [], columnar: 0.12, shadows: false };
  if (mono) return PLAIN;
  if (style === 'flamingo') return { crown: 'flat', people: 'figure', crowd: true, greens: [FLAT_TEAL.crown, FLAT_TEAL.crown, FLAT_TEAL.deep], accents: [], columnar: 0.22, shadows: false, line: FLAT_LINE };
  // Kingfisher's canopies in two close cuts of its green and, for about one in five, a soft yellow-green
  if (style === 'kingfisher') return { crown: 'canopy', people: 'figure', crowd: true, greens: [M.tree, M.tree, shade(M.tree, 0.9), shade(M.tree, 0.9), '#bccd84'], accents: [], columnar: 0.1, shadows: false };
  return PLAIN;
}

/**
 * The line model's ground, each surface its own hatch, as a drawn axonometric tells its surfaces apart: a park's lawn
 * closely hatched, rising to the right; a lot's garden lightly stippled; the carriageway finely ruled across; the
 * footpaths and verges left white; and under each tree a closer hatch laid the other way, its shadow.
 *
 * Drawn as lines and dots clipped to each surface, over the frame alone, not as SVG pattern fills: in print Chromium
 * turns a pattern fill into a picture of the shape it fills (the trees' shade alone came to 2 MB a page, soft at
 * print size). Sized on paper (millimetres) whatever the drawing's scale: `k` is its millimetres to the unit, `f`
 * the frame in the drawing's own units.
 */
/**
 * A line model's buildings are outlined on paper, millimetres whatever the drawing's scale (the other styles' strokes
 * scale with the drawing, so a town drawn small has hairlines): the neighbours', the futures' glass, what is built on
 * the site and the heavy outline round it, the storeys ruled on its walls.
 */
/** The firmer outline round what is built (`scene.silhouette`), drawing units: black, so a white scheme stands out among white neighbours. */
const SILHOUETTE_W = 0.5;
/** A neighbour outlined in a colour of its own (its zone's in a white model, a strata scheme's in a colour model): the line's width, drawing units. */
const ZONE_EDGE_W = 0.3;
const LINE_MM = { neighbour: 0.2, future: 0.16, built: 0.3, silhouette: 0.55, storey: 0.08 };
/** The dashes of the outline round what stands on the site with no recorded height, millimetres on paper. */
const SILHOUETTE_DASH_MM = [1.4, 0.7];
/** A width on paper, written into the drawing before its scale is known and resolved once it is (`resolvePaper`). */
const PW = (mm: number) => `@@pw${mm}@@`;
/** A width on paper as PW, but no wider than `capM` metres in the scene: a line that must stay fine on something small when the town is drawn small (a tree's ring). */
const PWC = (mm: number, capM: number) => `@@pwc${mm}|${capM.toFixed(3)}@@`;
const resolvePaper = (svg: string, k: number) => svg.replace(/@@pw([\d.]+)@@/g, (_, mm: string) => (Number(mm) / k).toFixed(4))
  .replace(/@@pwc([\d.]+)\|([\d.]+)@@/g, (_, mm: string, cap: string) => Math.min(Number(mm) / k, Number(cap)).toFixed(4));
/**
 * The hatch a line model draws a tone as on a building's walls, where it would have filled it: the spacing of its
 * lines on paper, mm, on a wall turned from the light, the closer the darker the tone (1.7 mm for the palest down to
 * 0.6 mm); null for white, which has none. A key drawing the same building takes the same spacing.
 */
export function lineHatchPitch(fill: string): number | null {
  if (!/^#[0-9a-f]{6}$/i.test(fill)) return null;
  const tone = 1 - parseInt(fill.slice(1, 3), 16) / 255;
  return tone > 0.03 ? 1.7 - 1.1 * Math.min(1, tone / 0.32) : null;
}
/**
 * How a line model draws its windows: not at all (a massing is a volume, not a facade design: the storeys' lines say
 * how tall it is); or each a frame, bay by bay; a ribbon along each storey; or fine uprights between the bays, a
 * curtain wall's grid with the storeys' lines.
 */
const LINE_WINDOWS: 'none' | 'frames' | 'ribbon' | 'mullions' = 'none';
/**
 * How Canary, whose faces carry the shade in full colour, marks its buildings' walls: a wall turned from the light is
 * hatched as shade, lines at 45° in a darker cut of the wall's own colour (`ink` of it), `w` mm wide on paper and
 * `pitch` mm apart on a wall turned full from the light, opening by `open` of that as the wall turns toward it; a
 * wall turned to the light (past `turned` of full) is left plain. Flamingo and Kingfisher, light and glossy with
 * their shadows on the ground, leave every wall plain. (All three laid a pattern of small dark squares flat over
 * every wall: windows square to the page, on walls that are not.)
 */
export const WALL_HATCH = { pitch: 0.9, open: 0.7, w: 0.14, ink: 0.5, turned: 0.25 };
/** The spacing of Canary's hatch on a wall whose normal is `turn` toward the light (-1 full from it, 1 full to it); null for a wall left plain. */
export const wallHatchPitch = (turn: number): number | null => (turn < WALL_HATCH.turned ? WALL_HATCH.pitch * (1 + WALL_HATCH.open * ((turn + 1) / (1 + WALL_HATCH.turned))) : null);
/** The ink of that hatch on a wall of a colour: a darker cut of it. */
export const wallHatchInk = (fill: string): string => shade(fill, WALL_HATCH.ink);
/**
 * The light a model shades its faces by, where it is not the two-colour model's nor a view from the sun: from the
 * north-west and above, in the site's own metres. And how much of its colour a wall keeps under it, by how squarely
 * its normal turns to the light (`turn`, as above): all of it full to the light, the least turned from it; a glossy
 * model's faces are barely shaded. A storey's line on a wall is a deeper cut of the wall's colour again. A building
 * with a wall rule (below) is not shaded by this light, nor any building or vehicle of a drawing with one
 * (`scene.walls`): the massing pages of Canary's Feasibility are under the reader's light throughout.
 */
export const SHADE_LIGHT = { x: -0.55, y: 0.83 };
export const wallLit = (turn: number, gloss?: boolean): number => (gloss ? 0.9 : 0.72) + (gloss ? 0.1 : 0.28) * Math.max(0, turn);
export const storeyInk = (fill: string): string => shade(fill, 0.62);
/**
 * The reader's light: from the right of the page and a little from behind (DUO.lightDeg off the line of sight to the
 * camera `cam`), wherever the site's street lies. A building seen from its corner turns one wall to it and one from
 * it on every site; under the north-west light (SHADE_LIGHT) a camera that looks at the two walls turned from it
 * shows both in the darkest cut, as Lidcombe's does. The two-colour model's light, and a wall rule's.
 */
export const eyeLight = (cam: XY): XY => { const t = (DUO.lightDeg * Math.PI) / 180; return { x: cam.x * Math.cos(t) - cam.y * Math.sin(t), y: cam.x * Math.sin(t) + cam.y * Math.cos(t) }; };
/**
 * A wall rule: a building's walls under the reader's light (eyeLight), where they are not shaded toward black under
 * the model's. `lit`: how much of the building's colour, on white, the wall full to the light takes (1: all of it).
 * `turned`: the colour of the wall full from it; unset, the building's colour as deep as the model's own shade cuts
 * it (wallLit). `hatch`: the ink of the fine hatch on a wall turned from the light; `storey`: of a storey's line on
 * every wall; unset, the model's own cuts of the colour (wallHatchInk, storeyInk). `edge`: the outline of a neighbour
 * that is outlined in a cut of its own colour; unset, the model's cut. A prism carries its rule (`walls`), a drawing
 * the rule of every building given none (`scene.walls`), a neighbour one of its own where its colour asks for it, and
 * a floors drawing whose tiers are drawn as their massing is reads the same (render/feasibilitySheet.ts, massWalls),
 * so the two pages draw one building and a page is lit from one side.
 */
export interface WallRule { lit: number; turned?: string; hatch?: string; storey?: string; edge?: string }
/**
 * A wall of a building of colour `fill` under a rule, its normal turned `turn` toward the reader's light (1 full to
 * it, -1 full from it): its colour, its hatch (null: left plain) and its storeys' line. The wall goes from the lit
 * colour to the turned one over the band of turn the two-colour model's walls do (DUO.lit to DUO.dark), and is
 * hatched once it is more than half turned: WALL_HATCH's lines, closest full from the light.
 */
export const ruledWall = (W: WallRule, fill: string, turn: number): { fill: string; hatch: { pitch: number; w: number; ink: string } | null; storey: string } => {
  const dark = Math.min(1, Math.max(0, (DUO.lit - turn) / (DUO.lit - DUO.dark)));
  const pitch = dark > 0.5 ? wallHatchPitch(Math.max(-1, Math.min(0, turn))) : null;
  return {
    fill: mix(tint(fill, W.lit), W.turned ?? shade(fill, wallLit(-1)), dark),
    hatch: pitch ? { pitch, w: WALL_HATCH.w, ink: W.hatch ?? wallHatchInk(fill) } : null,
    storey: W.storey ?? storeyInk(fill),
  };
};
/**
 * Canary's lemon building, the homes of a scheme and what stands on the site today (Z. 2026-12, of its walls shaded
 * toward black, an olive with an olive hatch: "that yellow on sides is too dark, too mustard please explore different
 * options"; six ways were drawn, and of this one, two yellows lit from the right: "so far the best"). The wall to the
 * light is a pale cut of the lemon, left plain; the wall turned from it Canary's own yellow, as pale a cut of it, with
 * the hatch and every wall's storeys in the yellow's line. Its top stays the lemon. Nothing of it is a cut of the
 * lemon toward black, which is an olive.
 */
const CANARY_WALL_PALE = 0.7;
export const CANARY_LEMON_WALLS: WallRule = { lit: CANARY_WALL_PALE, turned: tint(CANARY_INK.orange.solid, CANARY_WALL_PALE), hatch: CANARY_INK.orange.line, storey: CANARY_INK.orange.line };
/**
 * A building of any other colour under the reader's light: its colour to the light, the model's own cuts of it turned
 * from it. A shop's or an office's floors under the lemon's, lit from the same side; and, on Canary's massing pages,
 * every neighbour in its zone's colour, every future's glass and the traffic's boxes, so the page has one light (it
 * had two: the scheme lit from the reader's right, the town from the north-west, whose shaded side at Manly was the
 * scheme's lit one and at Lidcombe both walls a neighbour shows).
 */
export const READER_LIT_WALLS: WallRule = { lit: 1 };
/** Whether a colour is a yellow, between an orange and a green and neither pale nor grey: let down toward black, such a colour is an olive. */
export const isYellow = (hex: string): boolean => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g), mn = Math.min(r, g, b);
  if (b >= mx || mx - mn < 0.35 * mx) return false;
  const hue = r >= g ? (60 * (g - b)) / (mx - mn) : 60 * (2 + (b - r) / (mx - mn));
  return hue >= 50 && hue <= 75;
};
/**
 * A neighbour of Canary's in a yellow (isYellow: an SP2 lot's, the yellows of the zoning map), on its massing pages.
 * The model's cut of a yellow toward black is the olive Z. turned down on the scheme's own walls ("that yellow on
 * sides is too dark, too mustard please explore different options"), and such a neighbour's wall and outline read as
 * that olive left over. So its wall to the light keeps its zone's yellow, and the wall turned from it is Canary's own
 * yellow at its full strength, hatched and outlined in that yellow's line: a gold. It is the deeper of the two beside
 * the scheme's turned wall, a pale cut of the same yellow, under the scheme's black outline.
 */
export const CANARY_YELLOW_WALLS: WallRule = { lit: 1, turned: CANARY_INK.orange.solid, hatch: CANARY_INK.orange.line, storey: CANARY_INK.orange.line, edge: CANARY_INK.orange.line };
const GROUND_HATCH = {
  lawn: { pitch: 0.62, w: 0.07, ink: '#8a8a8a' },
  yard: { pitch: 2.0, w: 0.16, ink: '#7d7d7d' },
  road: { pitch: 0.8, w: 0.06, ink: '#a6a6a6' },
  shade: { pitch: 0.46, w: 0.08, ink: '#6f6f6f' },
} as const;
type Frame = { x0: number; y0: number; x1: number; y1: number };
function groundHatch(kind: keyof typeof GROUND_HATCH, clipD: string, clipRule: 'evenodd' | 'nonzero', f: Frame, k: number, id: string): string {
  if (!clipD) return '';
  const g = GROUND_HATCH[kind], step = g.pitch / k, H = f.y1 - f.y0, n = (v: number) => v.toFixed(2);
  const d: string[] = [];
  if (kind === 'yard') {
    // a stipple: dots in rows half a pitch apart, every other row shifted half a pitch
    let row = 0;
    for (let y = f.y0 + step / 4; y <= f.y1; y += step / 2, row++) for (let x = f.x0 + (row % 2 ? step * 0.75 : step * 0.25); x <= f.x1; x += step) d.push(`M${n(x)},${n(y)}h0`);
  } else if (kind === 'road') for (let y = f.y0 + step / 2; y <= f.y1; y += step) d.push(`M${n(f.x0)},${n(y)}H${n(f.x1)}`);
  // the lawn's lines rise to the right, the shade's fall: the two cross where a tree stands on a lawn
  else for (let o = f.x0 - H; o <= f.x1; o += step) d.push(kind === 'lawn' ? `M${n(o)},${n(f.y1)}L${n(o + H)},${n(f.y0)}` : `M${n(o)},${n(f.y0)}L${n(o + H)},${n(f.y1)}`);
  return `<clipPath id="axo-${kind}-${id}"><path d="${clipD}" clip-rule="${clipRule}"/></clipPath><g data-ground="${kind}" clip-path="url(#axo-${kind}-${id})">` +
    `<path d="${d.join('')}" fill="none" stroke="${g.ink}" stroke-width="${(g.w / k).toFixed(4)}"${kind === 'yard' ? ' stroke-linecap="round"' : ''}/></g>`;
}
/** Where a line model's ground hatches go, filled in once the drawing's scale and frame are known. */
const HOLE = { lots: '<!--axo:lots-->', road: '<!--axo:road-->', shade: '<!--axo:shade-->', busy: '<!--axo:busy-->', plant: '<!--axo:plant-->' };

/** How many shapes of crown a drawing draws its trees from. */
const CROWN_VARIANTS = 4;

/**
 * The trees in three sizes, each painted fine enough for the largest of them and its outline as wide in the scene
 * as the others' (radius `r` stands for the size).
 */
const CROWN_SIZES = [{ upTo: 2.2, r: 1.6, perUnit: 64 }, { upTo: 3.6, r: 2.8, perUnit: 104 }, { upTo: Infinity, r: 5, perUnit: 150 }];

/**
 * The box an axonometric is drawn in, sheet millimetres. With `clear`, the drawing slides sideways within its frame
 * (the frame stays) until the site's outline is `margin` mm clear of the vertical line at `x`: a booklet's fold, which
 * the site must not sit in. It goes whichever way is shorter, to the right where the two are even.
 */
export type AxoBox = { x: number; y: number; w: number; h: number; clear?: { x: number; margin: number } };

/** The camera: turned this far off the normal it stands along, looking down at this angle. */
export const TURN_DEG = 40, ELEV_DEG = 35;

/**
 * How far from the site a drawing that fills its box must be given the town (AxoScene.frameM): to the frame's far
 * corners on the ground, and past them by what a tall building standing just outside the near edge still shows of
 * itself, and by the slide a booklet's fold may ask for.
 */
export function frameReachM(frameM: number, box: { w: number; h: number }, siteRadiusM = 0): number {
  const depth = (frameM * box.h) / box.w / Math.sin((ELEV_DEG * Math.PI) / 180);
  return Math.hypot(frameM / 2, depth / 2) + siteRadiusM + 90;
}

/**
 * The scale (millimetres to the metre) a view from `camera`, fitted to the site and `focusM` of town round it up to
 * `topM` (what is built on it), takes in `box`: several views of one scheme, each from its own camera, share the
 * smallest, so the building is the same size in each (the views from the sun, hour by hour).
 */
export function cameraFitScale(ring: XY[], topM: number, focusM: number, camera: { azimuthDeg: number; elevationDeg: number }, box: { w: number; h: number }): number {
  const az = (camera.azimuthDeg * Math.PI) / 180, el = (camera.elevationDeg * Math.PI) / 180;
  const d = { x: -Math.sin(az), y: -Math.cos(az) }, r = { x: d.y, y: -d.x }, sinE = Math.sin(el), cosE = Math.cos(el);
  const P = (p: XY, z: number): [number, number] => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  const xs0 = ring.map((p) => p.x), ys0 = ring.map((p) => p.y), m = focusM;
  const sq = [{ x: Math.min(...xs0) - m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.max(...ys0) + m }, { x: Math.min(...xs0) - m, y: Math.max(...ys0) + m }];
  const pts = [...sq.map((p) => P(p, 0)), ...ring.flatMap((p) => [P(p, 0), P(p, topM)])];
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return Math.min(box.w / (Math.max(...xs) - Math.min(...xs) || 1), box.h / (Math.max(...ys) - Math.min(...ys) || 1));
}

/**
 * Whether a point of the ground is open: off the site, off every footprint and off the streets' carriageways (the
 * boxes tried first). The busy ground's scatter and its fences stand only where it is.
 */
export function groundClear(site: XY[], footprints: XY[][], carriageways: XY[][][]): (p: XY) => boolean {
  const boxOf = (rg: XY[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of rg) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return { rg, x0, y0, x1, y1 }; };
  const fps = footprints.map(boxOf), roads = carriageways.map((rings) => rings.map(boxOf));
  const inBox = (p: XY, b: { x0: number; y0: number; x1: number; y1: number }, m = 0) => p.x >= b.x0 - m && p.x <= b.x1 + m && p.y >= b.y0 - m && p.y <= b.y1 + m;
  // (the footpath runs along each kerb, half its width off the road: nothing stands on it either)
  const foot = DUO_GROUND.footM / 2;
  const onFootpath = (p: XY, b: { rg: XY[] }) => b.rg.some((a, i) => segDist(p, a, b.rg[(i + 1) % b.rg.length]) < foot);
  return (p: XY) => !inRing(p, site) && !fps.some((b) => inBox(p, b) && inRing(p, b.rg))
    && !roads.some((rings) => rings.reduce((n, b) => n + (inBox(p, b) && inRing(p, b.rg) ? 1 : 0), 0) % 2 === 1 || rings.some((b) => inBox(p, b, foot) && onFootpath(p, b)));
}

/** Whether a stretch of a line, a to c, crosses or lies in a box (clipped to it: Liang and Barsky's way). */
function segInBox(a: XY, c: XY, b: Frame): boolean {
  let t0 = 0, t1 = 1;
  const dx = c.x - a.x, dy = c.y - a.y;
  for (const [p, q] of [[-dx, a.x - b.x0], [dx, b.x1 - a.x], [-dy, a.y - b.y0], [dy, b.y1 - a.y]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}
/**
 * The box a path takes as drawn, its line in: its points, each curve and arc followed at 64 steps, and `hw`, half its
 * line's width, round them. Its commands absolute, as this file writes them (M L H V C Q A Z).
 */
export function drawnBox(d: string, hw: number): Frame {
  const t = d.match(/[MLHVCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [], N = 64;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, x = 0, y = 0, sx = 0, sy = 0, c = 'M', i = 0;
  const add = (px: number, py: number) => { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); };
  const n = () => Number(t[i++]);
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) c = t[i++];
    if (c === 'Z') { x = sx; y = sy; if (i < t.length && !/[A-Z]/.test(t[i])) i++; continue; }
    if (c === 'M') { x = sx = n(); y = sy = n(); add(x, y); c = 'L'; }
    else if (c === 'L') { x = n(); y = n(); add(x, y); }
    else if (c === 'H') { x = n(); add(x, y); }
    else if (c === 'V') { y = n(); add(x, y); }
    else if (c === 'Q') {
      const ax = n(), ay = n(), ex = n(), ey = n();
      for (let j = 1; j <= N; j++) { const u = j / N, w = 1 - u; add(w * w * x + 2 * w * u * ax + u * u * ex, w * w * y + 2 * w * u * ay + u * u * ey); }
      x = ex; y = ey;
    } else if (c === 'C') {
      const ax = n(), ay = n(), bx = n(), by = n(), ex = n(), ey = n();
      for (let j = 1; j <= N; j++) { const u = j / N, w = 1 - u; add(w * w * w * x + 3 * w * w * u * ax + 3 * w * u * u * bx + u * u * u * ex, w * w * w * y + 3 * w * w * u * ay + 3 * w * u * u * by + u * u * u * ey); }
      x = ex; y = ey;
    } else if (c === 'A') {
      // (its centre found from its ends as SVG finds it, radii grown where they cannot reach)
      let rx = Math.abs(n()), ry = Math.abs(n());
      const phi = (n() * Math.PI) / 180, large = n() !== 0, sweep = n() !== 0, ex = n(), ey = n(), cp = Math.cos(phi), sp = Math.sin(phi);
      const hx = (x - ex) / 2, hy = (y - ey) / 2, px = cp * hx + sp * hy, py = -sp * hx + cp * hy;
      if (rx > 0 && ry > 0) {
        const grow = (px * px) / (rx * rx) + (py * py) / (ry * ry);
        if (grow > 1) { rx *= Math.sqrt(grow); ry *= Math.sqrt(grow); }
        const den = rx * rx * py * py + ry * ry * px * px, f = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
        const qx = (f * rx * py) / ry, qy = (-f * ry * px) / rx, cx = cp * qx - sp * qy + (x + ex) / 2, cy = sp * qx + cp * qy + (y + ey) / 2;
        const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const a0 = ang(1, 0, (px - qx) / rx, (py - qy) / ry);
        let da = ang((px - qx) / rx, (py - qy) / ry, (-px - qx) / rx, (-py - qy) / ry);
        if (!sweep && da > 0) da -= 2 * Math.PI; else if (sweep && da < 0) da += 2 * Math.PI;
        for (let j = 1; j <= N; j++) { const a = a0 + (da * j) / N; add(cx + rx * Math.cos(a) * cp - ry * Math.sin(a) * sp, cy + rx * Math.cos(a) * sp + ry * Math.sin(a) * cp); }
      }
      x = ex; y = ey; add(x, y);
    } else i++;
  }
  return { x0: x0 - hw, y0: y0 - hw, x1: x1 + hw, y1: y1 + hw };
}
/** The share of a box that lies in a frame, by area; a box of no area, whole. */
export function frameShare(b: Frame, fr: Frame): number {
  const a = (b.x1 - b.x0) * (b.y1 - b.y0);
  return a > 0 ? (Math.max(0, Math.min(b.x1, fr.x1) - Math.max(b.x0, fr.x0)) * Math.max(0, Math.min(b.y1, fr.y1) - Math.max(b.y0, fr.y0))) / a : 1;
}
/** Whether a box meets a closed outline: an edge of the outline crosses it or lies in it, or the box lies inside the outline. */
export function boxMeets(b: Frame, outline: XY[]): boolean {
  return outline.some((a, i) => segInBox(a, outline[(i + 1) % outline.length], b)) || inRing({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, outline);
}

/**
 * A hill of the busy ground, the drawing's units: the point of the ground under the middle of its oval (`p`), its dome
 * and crest as drawn (`svg`), the dome's outline on the paper (`outline`), the half width of its line (`pen`), and on
 * the paper the middle of its oval (`sx`, `sy`), its width (`w`), the height of its dome over that middle (`top`), the
 * half depth of its oval (`b`) and the box its dome and line take (`box`).
 */
export interface GroundHill { p: XY; svg: string; outline: [number, number][]; pen: number; sx: number; sy: number; w: number; top: number; b: number; box: Frame }
/**
 * A tuft, a bush or an animal of the busy ground whose box on the paper meets a hill's (`hills`, their places in the
 * list of hills): laid over the hill, as it was laid over every hill on the ground. Its box (`box`), its line in; a
 * tuft its strokes (`svg`, a path's data), a bush or an animal its own markup.
 */
export interface GroundBit { kind: 'tuft' | 'bush' | 'animal'; svg: string; box: Frame; hills: number[] }
/**
 * Flamingo's busy ground (DUO_GROUND), scattered over a frame of a drawing whose ground meets the page at `kk`
 * millimetres to its unit: a jittered grid on paper, each point taken back to the ground by `toGround` and given a
 * tuft, a leaf, a hill or a bush by its place where `clear` says the ground is open there; a hill only where its
 * whole width is. Where `animals`, now and then a cat, a squirrel or a bird on the ground, and a few birds flying,
 * which come back apart (`sky`) to be drawn over everything. Its hills come back apart too (`hills`), to stand among
 * what stands, and with them the tufts, bushes and animals laid over a hill (`bits`), to be drawn over the hill they
 * meet as they were on the ground (`bitsSvg`); `ground` is the rest. `fr` is the drawing's frame: a hill, a tuft, a
 * bush, an animal or a bird in flight less than half of whose box as drawn lies in it (FRAME_READS) is left out.
 */
export function scatterGround(fr: { x0: number; y0: number; x1: number; y1: number }, kk: number, toGround: (X: number, Y: number) => XY, clear: (p: XY) => boolean, opts: { animals: boolean; line: string }): { ground: string; sky: string; hills: GroundHill[]; bits: GroundBit[]; bitsSvg: (bits: GroundBit[]) => string } {
  const mm = (v: number) => v / kk, G0 = DUO_GROUND, out: string[] = [], LN = opts.line;
  // (each with its box, for the hills it meets, and the box it takes as drawn, its line in, for the frame: `seen`)
  const tufts: { d: string; box: Frame; seen: Frame }[] = [], leaves: string[][] = G0.leaves.map(() => []), hills: GroundHill[] = [], bushes: { svg: string; box: Frame; seen: Frame }[] = [], animals: { svg: string; box: Frame; seen: Frame }[] = [], sky: { d: string; seen: Frame }[] = [];
  const step = mm(G0.stepMm), sh = G0.share;
  for (let Y = Math.floor(fr.y0 / step) * step; Y < fr.y1 + step; Y += step) for (let X = Math.floor(fr.x0 / step) * step; X < fr.x1 + step; X += step) {
    const cell = { x: Math.round(X / step), y: Math.round(Y / step) };
    const sx = X + (rand(cell, 41) - 0.5) * step * 0.9, sy = Y + (rand(cell, 43) - 0.5) * step * 0.9, u = rand(cell, 47);
    // (an animal, in a close view: one cell in some hundreds; a few birds over it all)
    const v = rand(cell, 89), A = G0.animals;
    if (opts.animals && v < A.cat + A.squirrel + A.bird + A.flock) {
      const kind = v < A.cat ? 'cat' : v < A.cat + A.squirrel ? 'squirrel' : v < A.cat + A.squirrel + A.bird ? 'bird' : 'flock';
      const sc = mm(G0.animalMm[kind]), flip = rand(cell, 97) < 0.5 ? -1 : 1;
      if (kind === 'flock') {
        const n = 2 + Math.floor(rand(cell, 101) * 2), d3: string[] = [], hw = Number(mm(0.12).toFixed(3)) / 2;
        for (let i = 0; i < n; i++) {
          const ox = sx + (i - n / 2) * sc * 0.9 + rand(cell, 103 + i) * sc * 0.4, oy = sy + (rand(cell, 107 + i) - 0.5) * sc * 0.9, w = sc * (0.75 + rand(cell, 109 + i) * 0.4);
          const q = (x: number, y: number) => `${(ox + x * w).toFixed(2)},${(oy + y * w).toFixed(2)}`;
          d3.push(`M${q(-0.5, 0)}Q${q(-0.26, -0.32)} ${q(0, 0)}Q${q(0.26, -0.32)} ${q(0.5, 0)}`);
        }
        sky.push(...d3.map((d) => ({ d, seen: drawnBox(d, hw) })));
        continue;
      }
      const p0 = toGround(sx, sy);
      if (!clear(p0)) continue;
      const coats = G0.coats[kind], coat = coats[Math.floor(rand(cell, 113) * coats.length)], art = ANIMAL[kind];
      // (its place and scale as written; drawn, the box its art takes on a unit (artBox) at that place and scale)
      const at = [sx.toFixed(2), sy.toFixed(2), (sc * flip).toFixed(3), sc.toFixed(3)], [X, Y, S1, S2] = at.map(Number), u = artBox(kind);
      animals.push({ svg: `<g data-animal="${kind}" transform="translate(${at[0]},${at[1]}) scale(${at[2]},${at[3]})"><path d="${art.fill}" fill="${coat}" stroke="${LN}" stroke-width="${artPen(kind).fill}" stroke-linejoin="round"/>${art.line ? `<path d="${art.line}" fill="none" stroke="${kind === 'cat' ? coat === '#fcf9ee' ? LN : coat : LN}" stroke-width="${artPen(kind).line}" stroke-linecap="round"/>` : ''}</g>`,
        // (its box: the art's, about its feet, on a unit, -0.82..0.54 across and up to 1.26, its lines in)
        box: { x0: sx - 0.9 * sc, x1: sx + 0.9 * sc, y0: sy - 1.35 * sc, y1: sy + 0.1 * sc },
        seen: { x0: X + Math.min(S1 * u.x0, S1 * u.x1), x1: X + Math.max(S1 * u.x0, S1 * u.x1), y0: Y + S2 * u.y0, y1: Y + S2 * u.y1 } });
      continue;
    }
    if (u >= sh.tuft + sh.leaf + sh.hill + sh.bush) continue;
    const p = toGround(sx, sy);
    if (!clear(p)) continue;
    const f2 = (v: number) => v.toFixed(2);
    if (u < sh.tuft) {
      const h = mm(1.1 + rand(cell, 53) * 0.5), w = mm(0.45);
      const e = mm(0.16) / 2, d = `M${f2(sx - w)},${f2(sy - h * 0.75)}L${f2(sx)},${f2(sy)}L${f2(sx)},${f2(sy - h)}M${f2(sx)},${f2(sy)}L${f2(sx + w)},${f2(sy - h * 0.75)}`;
      tufts.push({ d, box: { x0: sx - w - e, x1: sx + w + e, y0: sy - h - e, y1: sy + e }, seen: drawnBox(d, Number(mm(0.16).toFixed(3)) / 2) });
    } else if (u < sh.tuft + sh.leaf) {
      const a = rand(cell, 59) * Math.PI, L = mm(0.95), W = mm(0.42), ca = Math.cos(a), sa = Math.sin(a);
      const pt = (lx: number, ly: number) => `${f2(sx + lx * ca - ly * sa)},${f2(sy + (lx * sa + ly * ca) * 0.6)}`;
      leaves[Math.floor(rand(cell, 61) * G0.leaves.length)].push(`M${pt(-L, 0)}Q${pt(0, -W * 1.6)} ${pt(L, 0)}Q${pt(0, W * 1.6)} ${pt(-L, 0)}Z`);
    } else if (u < sh.tuft + sh.leaf + sh.hill) {
      const w = mm(4.5 + rand(cell, 67) * 3.5), h = w * (0.4 + rand(cell, 71) * 0.12), b = w * 0.16;
      if (![[-w / 2, 0], [w / 2, 0], [0, b], [0, -b]].every(([dx, dy]) => clear(toGround(sx + dx, sy + dy)))) continue;
      const fill = G0.hill[Math.floor(rand(cell, 73) * G0.hill.length)];
      // (a hill: a dome on its own oval, a crest of grass on its shoulder, its side away from the light a deeper green)
      const svg = `<path data-hill d="M${f2(sx - w / 2)},${f2(sy)}C${f2(sx - w * 0.3)},${f2(sy - h * 1.3)} ${f2(sx + w * 0.3)},${f2(sy - h * 1.3)} ${f2(sx + w / 2)},${f2(sy)}A${f2(w / 2)},${f2(b)} 0 0 1 ${f2(sx - w / 2)},${f2(sy)}Z" fill="${fill}" stroke="${G0.hillLine}" stroke-width="${f2(mm(0.12))}" stroke-linejoin="round"/>` +
        `<path d="M${f2(sx - w * 0.1)},${f2(sy - h * 0.96)}C${f2(sx - w * 0.36)},${f2(sy - h * 0.75)} ${f2(sx - w * 0.4)},${f2(sy - h * 0.3)} ${f2(sx - w * 0.3)},${f2(sy + b * 0.75)}" fill="none" stroke="${G0.hillLine}" stroke-width="${f2(mm(0.1))}" stroke-linecap="round" opacity="0.6"/>`;
      // (its dome on the paper as drawn: the bell over the oval's middle, its top 0.975 of h over it, and the oval's near rim)
      const n = (v: number) => Number(f2(v)), x0 = n(sx - w / 2), x1 = n(sx + w / 2), y = n(sy), cx0 = n(sx - w * 0.3), cx1 = n(sx + w * 0.3), cy = n(sy - h * 1.3), rx = n(w / 2), rb = n(b), outline: [number, number][] = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24, s = 1 - t; outline.push([s * s * s * x0 + 3 * s * s * t * cx0 + 3 * s * t * t * cx1 + t * t * t * x1, (s * s * s + t * t * t) * y + 3 * s * t * cy]); }
      for (let i = 1; i < 24; i++) { const a = (i / 24) * Math.PI; outline.push([(x0 + x1) / 2 + rx * Math.cos(a), y + rb * Math.sin(a)]); }
      const pen = n(mm(0.12)) / 2, top = 0.75 * (y - cy);
      hills.push({ p, svg, outline, pen, sx: (x0 + x1) / 2, sy: y, w: x1 - x0, top, b: rb, box: { x0: x0 - pen, x1: x1 + pen, y0: y - top - pen, y1: y + rb + pen } });
    } else {
      const w = mm(1.8 + rand(cell, 79) * 1.2), h = w * 0.62, fill = G0.bush[Math.floor(rand(cell, 83) * G0.bush.length)];
      const e = mm(0.1) / 2, d = `M${f2(sx - w / 2)},${f2(sy)}C${f2(sx - w / 2)},${f2(sy - h * 1.3)} ${f2(sx + w / 2)},${f2(sy - h * 1.3)} ${f2(sx + w / 2)},${f2(sy)}Z`;
      bushes.push({ svg: `<path data-bush d="${d}" fill="${fill}" stroke="${LN}" stroke-width="${f2(mm(0.1))}" stroke-linejoin="round"/>`, box: { x0: sx - w / 2 - e, x1: sx + w / 2 + e, y0: sy - 0.975 * h - e, y1: sy + e }, seen: drawnBox(d, Number(f2(mm(0.1))) / 2) });
    }
  }
  // (all laid out, what the frame cuts to less than half of itself as drawn is left out (FRAME_READS): laid by a grid
  // that runs past the frame's edges with no thought of them, the frame left slivers of what it ran through at every
  // edge, a hill's rim under the floors page's name, the top of a bush along the foot of a drawing)
  const reads = (b: Frame) => frameShare(b, fr) >= FRAME_READS, hillsIn = hills.filter((hl) => reads(hl.box));
  // (a tuft, a bush or an animal whose box meets a hill's goes with the hills it meets, to be laid over the one of
  // them painted last; the rest stays on the ground, laid as it was)
  const bits: GroundBit[] = [], onHills = (b: Frame) => hillsIn.flatMap((hl, j) => (hl.box.x0 <= b.x1 && hl.box.x1 >= b.x0 && hl.box.y0 <= b.y1 && hl.box.y1 >= b.y0 ? [j] : []));
  const keep = <T extends { box: Frame; seen: Frame }>(kind: GroundBit['kind'], list: T[], svgOf: (t: T) => string): T[] => list.filter((t) => reads(t.seen)).filter((t) => { const on = onHills(t.box); if (on.length) bits.push({ kind, svg: svgOf(t), box: t.box, hills: on }); return !on.length; });
  const tuftsLeft = keep('tuft', tufts, (t) => t.d), bushesLeft = keep('bush', bushes, (t) => t.svg), animalsLeft = keep('animal', animals, (t) => t.svg), skyIn = sky.filter((b) => reads(b.seen)).map((b) => b.d);
  const tuftPath = (ds: string[]) => (ds.length ? `<path data-tufts d="${ds.join('')}" fill="none" stroke="${G0.tuft}" stroke-width="${mm(0.16).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"/>` : '');
  out.push(tuftPath(tuftsLeft.map((t) => t.d)));
  leaves.forEach((ds, i) => { if (ds.length) out.push(`<path data-leaves d="${ds.join('')}" fill="${G0.leaves[i]}" stroke="${LN}" stroke-width="${mm(0.05).toFixed(3)}"/>`); });
  out.push(...bushesLeft.map((t) => t.svg), ...animalsLeft.map((t) => t.svg));
  // (bits laid as the ground lays them: its tufts in one path, then its bushes, then its animals)
  const bitsSvg = (bs: GroundBit[]) => tuftPath(bs.filter((t) => t.kind === 'tuft').map((t) => t.svg)) + bs.filter((t) => t.kind === 'bush').map((t) => t.svg).join('') + bs.filter((t) => t.kind === 'animal').map((t) => t.svg).join('');
  return { ground: out.join(''), sky: skyIn.length ? `<path data-birds d="${skyIn.join('')}" fill="none" stroke="${LN}" stroke-width="${mm(0.12).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"/>` : '', hills: hillsIn, bits, bitsSvg };
}

/**
 * The share of a picture (a tree's crown, a person, a bicycle, a vehicle) that must lie in the drawing's frame for it
 * to be drawn where the frame cuts the town short of the box it was laid out for (laidOutIn): at least half of it, so
 * what is left reads as the thing cut by the frame, not a stub of it (a bare trunk, a sliver of a crown). So too, at
 * any edge of the frame, for what is scattered over the ground's grid, by the box it takes as drawn: Flamingo's hills,
 * tufts, bushes, animals and birds in flight (scatterGround), Kingfisher's shrubs and tufts (plantGround). A hill's rim
 * was left as a green sliver under the floors page's name, a shrub's base along an edge.
 */
export const FRAME_READS = 0.5;
/**
 * Whether a lot line a–b is drawn along (a fence, a hedge) in a drawing framed by `frame`: where its foot, drawn by
 * `P`, crosses the box anywhere along it, not only where an end of it lies inside. (Kept by its ends alone, the long
 * fence along the north side of Lidcombe's Mills St, from right of the page to above the floors page's town, was left
 * out once the town's frame began under the page's name, though it runs 140 mm through the frame.) Null keeps every line.
 */
export function keepsLine(a: XY, b: XY, P: (q: XY, z: number) => [number, number], frame: Frame | null): boolean {
  if (!frame) return true;
  const [ax, ay] = P(a, 0), [bx, by] = P(b, 0);
  return segInBox({ x: ax, y: ay }, { x: bx, y: by }, frame);
}
/**
 * The busy ground's fences, in a close view: along every lot's line, in timber, once for a line two lots share; a
 * stretch of it only where the ground is open (none through a building, along a street or on the site, nor within
 * 0.8 m of the site's boundary). `P` takes a point of the ground at a height to the drawing; a line is kept where
 * its foot, drawn, crosses the box `frame` of the drawing (null: every line), anywhere along it: a long line both of
 * whose ends lie outside the frame runs through it all the same (keepsLine). Each stretch a run of its posts, along
 * one lot line.
 */
export function fenceRuns(rings: XY[][], P: (q: XY, z: number) => [number, number], clear: (p: XY) => boolean, site: XY[], frame: Frame | null): XY[][] {
  const seen = new Set<string>(), key = (p: XY) => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`, runs: XY[][] = [], F = DUO_GROUND.fenceM;
  for (const rg of rings) for (let i = 0; i < rg.length; i++) {
    const a = rg[i], b = rg[(i + 1) % rg.length], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    const ek = [key(a), key(b)].sort().join('|');
    if (seen.has(ek)) continue;
    seen.add(ek);
    if (!keepsLine(a, b, P, frame)) continue;
    const n = Math.max(1, Math.round(L / F.post)), at = (t: number): XY => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    let run: XY[] = [];
    const flush = () => { if (run.length >= 2) runs.push(run); run = []; };
    for (let j = 0; j <= n; j++) {
      const q = at(j / n), mid = at(Math.min(1, (j + 0.5) / n));
      const ok = clear(q) && Math.min(...site.map((s0, si) => segDist(q, s0, site[(si + 1) % site.length]))) > 0.8;
      if (ok) run.push(q); else flush();
      if (j < n && !clear(mid)) flush();
    }
    flush();
  }
  return runs;
}
/** A run of fence as lines: its top rail and its middle one, and a post at each of its points; at its last only where `last` (a bay of a run, the next bay drawing the post the two share). */
export function fenceD(run: XY[], P: (q: XY, z: number) => [number, number], last = true): string {
  const F = DUO_GROUND.fenceM, d2 = [`M${run.map((q) => P(q, F.top).map((v) => v.toFixed(2)).join(',')).join('L')}`, `M${run.map((q) => P(q, F.mid).map((v) => v.toFixed(2)).join(',')).join('L')}`];
  for (const q of last ? run : run.slice(0, -1)) { const [x0, y0] = P(q, 0), [, y1] = P(q, F.top); d2.push(`M${x0.toFixed(2)},${y0.toFixed(2)}V${y1.toFixed(2)}`); }
  return d2.join('');
}
/** Fences as one path, `kk` the drawing's millimetres to its unit. */
export function fencePath(d: string, kk: number): string {
  return d ? `<path data-fences d="${d}" fill="none" stroke="${DUO_GROUND.fence}" stroke-width="${(0.11 / kk).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
}

/** A plant of Kingfisher's planted ground on its own, as plantGround and hedgeSvg lay it (`items`): a tuft or a shrub at its foot `p`, as tall (`h`) and as wide (`w`) as it is drawn, `d` its outline (a shrub's fold `inner`, its green `g`), `box` the box its outline takes as drawn, its line in; a hedge along its run, `d` its band. The drawing's units. */
export type PlantItem = { kind: 'tuft' | 'shrub' | 'hedge'; p: XY; d: string; w: number; h: number; g?: number; inner?: string; run?: XY[]; box?: Frame };
/**
 * Kingfisher's planted ground (KF_PLANT), scattered as Flamingo's busy ground is (scatterGround): a jittered grid on
 * paper over the frame, each point taken back to the ground by `toGround` and given a shrub or a tuft of grass by its
 * place where `clear` says the ground is open there (a shrub only where its whole width is) and `free` that nothing
 * stands just behind it. The scale `kk`, millimetres to the drawing's unit, sets their sizes and spacing on paper.
 * `taken`, where given, says whether a box of the drawing meets something the planting keeps clear of as drawn (a
 * person, a vehicle, a hedge); a shrub or a tuft is drawn only where its own box, `clearMm` wider all round, does not.
 * `items`, where given, takes each plant as it is laid (PlantItem); what is drawn is the same.
 */
export function plantGround(fr: Frame, kk: number, toGround: (X: number, Y: number) => XY, clear: (p: XY) => boolean, free: (p: XY) => boolean, placed?: XY[], taken?: (b: Frame) => boolean, items?: PlantItem[]): string {
  const mm = (v: number) => v / kk, K = KF_PLANT, f2 = (v: number) => v.toFixed(2), pad = mm(K.clearMm);
  const bare = (x0: number, y0: number, x1: number, y1: number) => !taken?.({ x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad });
  const tufts: string[] = [], shrubs: string[][] = K.greens.map(() => []), inner: string[][] = K.greens.map(() => []);
  const step = mm(K.stepMm);
  for (let Y = Math.floor(fr.y0 / step) * step; Y < fr.y1 + step; Y += step) for (let X = Math.floor(fr.x0 / step) * step; X < fr.x1 + step; X += step) {
    const cell = { x: Math.round(X / step), y: Math.round(Y / step) };
    const u = rand(cell, 151);
    if (u >= K.share.tuft + K.share.shrub) continue;
    const sx = X + (rand(cell, 157) - 0.5) * step * 0.9, sy = Y + (rand(cell, 163) - 0.5) * step * 0.9, p = toGround(sx, sy);
    if (!clear(p) || !free(p)) continue;
    if (u < K.share.tuft) {
      // (a tuft: three blades from one foot)
      const h = mm(K.tuftMm[0] + rand(cell, 167) * (K.tuftMm[1] - K.tuftMm[0])), w = mm(0.42);
      if (!bare(sx - w, sy - h, sx + w, sy)) continue;
      placed?.push(p);
      tufts.push(`M${f2(sx - w)},${f2(sy - h * 0.72)}L${f2(sx)},${f2(sy)}L${f2(sx + w * 0.12)},${f2(sy - h)}M${f2(sx)},${f2(sy)}L${f2(sx + w)},${f2(sy - h * 0.7)}`);
      items?.push({ kind: 'tuft', p, d: tufts[tufts.length - 1], w, h, box: drawnBox(tufts[tufts.length - 1], Number(mm(0.14).toFixed(3)) / 2) });
      continue;
    }
    // (a shrub: a low mound of three lobes on the ground, white in its green line, a fold of leaves drawn in it)
    const w = mm(K.shrubMm[0] + rand(cell, 173) * (K.shrubMm[1] - K.shrubMm[0])), h = w * (0.55 + rand(cell, 179) * 0.15);
    const feet = [-0.5, 0.5].map((t) => toGround(sx + t * w, sy));
    if (!feet.every((q) => clear(q) && free(q)) || !bare(sx - w / 2, sy - h * 1.12, sx + w / 2, sy)) continue;
    placed?.push(p, ...feet);
    const g = Math.floor(rand(cell, 181) * K.greens.length), x0 = sx - w / 2, x1 = sx + w / 2, a = sx - w * 0.17, b = sx + w * 0.2;
    shrubs[g].push(`M${f2(x0)},${f2(sy)}C${f2(x0 - w * 0.04)},${f2(sy - h * 0.62)} ${f2(a - w * 0.22)},${f2(sy - h * 0.86)} ${f2(a)},${f2(sy - h * 0.8)}`
      + `C${f2(a + w * 0.06)},${f2(sy - h * 1.12)} ${f2(b - w * 0.08)},${f2(sy - h * 1.12)} ${f2(b)},${f2(sy - h * 0.82)}`
      + `C${f2(b + w * 0.2)},${f2(sy - h * 0.8)} ${f2(x1 + w * 0.03)},${f2(sy - h * 0.5)} ${f2(x1)},${f2(sy)}Z`);
    inner[g].push(`M${f2(a + w * 0.02)},${f2(sy - h * 0.78)}Q${f2(a + w * 0.12)},${f2(sy - h * 0.5)} ${f2(a + w * 0.1)},${f2(sy - h * 0.3)}`);
    items?.push({ kind: 'shrub', p, d: shrubs[g][shrubs[g].length - 1], inner: inner[g][inner[g].length - 1], w, h: h * 1.12, g, box: drawnBox(shrubs[g][shrubs[g].length - 1], Number(mm(K.lineMm).toFixed(3)) / 2) });
  }
  const out: string[] = [];
  if (tufts.length) out.push(`<path data-plant-tufts d="${tufts.join('')}" fill="none" stroke="${K.tuft}" stroke-width="${mm(0.14).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  shrubs.forEach((ds, i) => { if (ds.length) out.push(`<path data-plant-shrubs d="${ds.join('')}" fill="#ffffff" stroke="${K.greens[i]}" stroke-width="${mm(K.lineMm).toFixed(3)}" stroke-linejoin="round"/><path d="${inner[i].join('')}" fill="none" stroke="${K.greens[i]}" stroke-width="${mm(K.lineMm * 0.7).toFixed(3)}" stroke-linecap="round"/>`); });
  return out.join('');
}

/**
 * Kingfisher's planted ground in a key (KINGFISHER_GROUND=planted), as a drawing holds it: a low hedge, a shrub and a
 * tuft of grass in line, each where the drawing has one, and the words "Shrubs, low hedges and grass: drawn for the
 * picture, not surveyed" naming only those (a view framed wide has no hedge); none where nothing was planted.
 */
export function plantedKey(svg: string): { swatch: string; label: string } | null {
  const hedge = svg.includes('data-plant-hedges'), shrub = svg.includes('data-plant-shrubs'), tuft = svg.includes('data-plant-tufts');
  const has = [shrub ? 'shrubs' : '', hedge ? 'low hedges' : '', tuft ? 'grass' : ''].filter(Boolean);
  if (!has.length) return null;
  const words = has.length === 1 ? has[0] : `${has.slice(0, -1).join(', ')} and ${has[has.length - 1]}`;
  const swatch = '<g data-plant-key="1">'
    + (hedge ? `<path d="M0.3,3.1V2.35Q0.6,1.95 0.9,2.3Q1.2,1.95 1.5,2.3Q1.8,1.95 2.1,2.35V3.1Z" fill="#ffffff" stroke="${KF_PLANT.hedge.green}" stroke-width="0.16" stroke-linejoin="round"/>` : '')
    + (shrub ? `<path d="M2.5,3.1C2.3,2.4 2.8,2.05 3.2,2.3C3.4,1.75 4.15,1.85 4.1,2.4C4.6,2.45 4.65,3.1 4.25,3.1Z" fill="#ffffff" stroke="${KF_PLANT.greens[1]}" stroke-width="0.16" stroke-linejoin="round"/><path d="M3.3,3.1Q3.4,2.6 3.7,2.45" fill="none" stroke="${KF_PLANT.greens[1]}" stroke-width="0.1"/>` : '')
    + (tuft ? `<path d="${hedge ? 'M1.1,1.45L0.85,0.75M1.2,1.45V0.6M1.3,1.45L1.55,0.8' : 'M1.1,3.1L0.85,2.4M1.2,3.1V2.25M1.3,3.1L1.55,2.45'}" fill="none" stroke="${KF_PLANT.tuft}" stroke-width="0.12" stroke-linecap="round"/>` : '')
    + '</g>';
  return { swatch, label: `${words[0].toUpperCase()}${words.slice(1)}: illustrative, not surveyed` };
}
/**
 * Kingfisher's low hedges (KF_PLANT.hedge), in a close view: along one lot line in six of those long enough, by the
 * line's place, once for a line two lots share; a stretch of it only where the ground is open and nothing stands just
 * behind it (`free`), and not within 0.8 m of the site's boundary. Each a low band, white in a green line, its top
 * rounded at every step as a clipped hedge's is. `P` takes a point of the ground at a height to the drawing; a line
 * is kept where its foot, drawn, crosses the box `frame` (null: every line), as a fence's is (keepsLine). `bands`,
 * where given, takes each stretch's outline in the drawing, for the shrubs and grass to keep off; `items` each
 * stretch as a plant of its own (PlantItem).
 */
export function hedgeSvg(rings: XY[][], P: (q: XY, z: number) => [number, number], clear: (p: XY) => boolean, free: (p: XY) => boolean, site: XY[], frame: Frame | null, kk: number, placed?: XY[], bands?: XY[][], items?: PlantItem[]): string {
  const H = KF_PLANT.hedge, mm = (v: number) => v / kk, f2 = (v: number) => v.toFixed(2);
  const seen = new Set<string>(), key = (p: XY) => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`, d: string[] = [];
  for (const rg of rings) for (let i = 0; i < rg.length; i++) {
    const a = rg[i], b = rg[(i + 1) % rg.length], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < H.minM) continue;
    const ek = [key(a), key(b)].sort().join('|');
    if (seen.has(ek)) continue;
    seen.add(ek);
    if (rand({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 191) >= H.share) continue;
    if (!keepsLine(a, b, P, frame)) continue;
    const n = Math.max(2, Math.round(L / H.stepM)), at = (t: number): XY => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    let run: XY[] = [];
    const flush = () => {
      if (run.length >= 3) {
        placed?.push(...run);
        const foot = run.map((q) => P(q, 0)), top = run.map((q) => P(q, H.h));
        bands?.push([...foot, ...[...top].reverse().map(([x, y]) => [x, y - mm(0.32)] as [number, number])].map(([x, y]) => ({ x, y })));
        // (its foot along the ground, an end up, its top back in rounded steps, the other end down)
        let s = `M${f2(foot[0][0])},${f2(foot[0][1])}`;
        for (let j = 1; j < foot.length; j++) s += `L${f2(foot[j][0])},${f2(foot[j][1])}`;
        s += `L${f2(top[top.length - 1][0])},${f2(top[top.length - 1][1])}`;
        for (let j = top.length - 2; j >= 0; j--) {
          const [x0, y0] = top[j + 1], [x1, y1] = top[j], rise = mm(0.32);
          s += `Q${f2((x0 + x1) / 2)},${f2((y0 + y1) / 2 - rise)} ${f2(x1)},${f2(y1)}`;
        }
        d.push(`${s}Z`);
        items?.push({ kind: 'hedge', p: run[Math.floor(run.length / 2)], d: `${s}Z`, w: 0, h: H.h, run: [...run] });
      }
      run = [];
    };
    for (let j = 0; j <= n; j++) {
      const q = at(j / n);
      const ok = clear(q) && free(q) && Math.min(...site.map((s0, si) => segDist(q, s0, site[(si + 1) % site.length]))) > 0.8;
      if (ok) run.push(q); else flush();
    }
    flush();
  }
  return d.length ? `<path data-plant-hedges d="${d.join('')}" fill="#ffffff" stroke="${H.green}" stroke-width="${mm(KF_PLANT.lineMm).toFixed(3)}" stroke-linejoin="round"/>` : '';
}

/**
 * Which of Kingfisher's coloured town's neighbours are seen in a drawing (KINGFISHER_TOWN line or tint), for its key
 * to name only what shows. A neighbour is seen where its roof's outline or a corner of it, sampled every half
 * millimetre on paper, falls inside the frame `f` (by a little) and nothing that stands is in front of it there, by
 * the drawing's own order of what stands (occlusion.ts, `ordered`): a building, a tier, a vehicle or a hedge, the
 * neighbours' futures being glass; the trees, the people and the planting, `see`, seen through. Three such points, a
 * millimetre or so of its line, are enough. Each of `groups` a neighbour's footprint, its height and its place among
 * the order's things; `z0`, its foot where that is not the ground (a future's glass over a roof). `k`: millimetres on
 * paper to the drawing's unit. (By one depth for each neighbour, a long one across the view hid one behind it whose
 * middle was farther, and showed one hidden by a nearer neighbour's wing.)
 */
export function townSeen(groups: { rings: XY[][]; z0?: number; z1: number; thing: number }[], ordered: Ordered, see: Set<number>, P: (p: XY, z: number) => [number, number], f: Frame, k: number): boolean[] {
  const step = 0.5 / k, m = 0.3 / k;
  const inFrame = (q: [number, number]) => q[0] >= f.x0 + m && q[0] <= f.x1 - m && q[1] >= f.y0 + m && q[1] <= f.y1 - m;
  return groups.map((g) => {
    // (its roof's outline at its height, and each corner from the ground up)
    const lines: [XY, number, XY, number][] = [];
    for (const rg of g.rings) rg.forEach((a, i) => { lines.push([a, g.z1, rg[(i + 1) % rg.length], g.z1], [a, g.z0 ?? 0, a, g.z1]); });
    const ends = lines.flatMap(([a, za, b, zb]) => [P(a, za), P(b, zb)]), xs = ends.map((q) => q[0]), ys = ends.map((q) => q[1]);
    if (!ends.length || Math.max(...xs) < f.x0 || Math.min(...xs) > f.x1 || Math.max(...ys) < f.y0 || Math.min(...ys) > f.y1) return false;
    const except = new Set(see).add(g.thing);
    let n = 0;
    for (const [a, za, b, zb] of lines) {
      const A = P(a, za), B = P(b, zb), steps = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step));
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        if (!inFrame([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t])) continue;
        if (ordered.hides({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, za + (zb - za) * t, except)) continue;
        if (++n >= 3) return true;
      }
    }
    return false;
  });
}

/** A footprint's middle (its outline less its holes, read even-odd): the middle of its area, not of its corners, which a long run of close corners along one side drew toward it. */
export function areaMiddle(rings: XY[][]): XY {
  const rs = rings.filter((rg) => rg.length >= 3);
  let A = 0, X = 0, Y = 0;
  for (const rg of rs) {
    // (a ring inside an odd number of the others is a hole)
    const sign = rs.filter((o) => o !== rg && inRing(rg[0], o)).length % 2 ? -1 : 1;
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length], c = u.x * v.y - v.x * u.y; a += c; cx += (u.x + v.x) * c; cy += (u.y + v.y) * c; }
    if (Math.abs(a) < 1e-12) continue;
    const s = sign * Math.sign(a);
    A += s * a; X += (s * cx) / 3; Y += (s * cy) / 3;
  }
  if (Math.abs(A) < 1e-9) { const pts = rs.flat(); return pts.reduce((t, p) => ({ x: t.x + p.x / pts.length, y: t.y + p.y / pts.length }), { x: 0, y: 0 }); }
  return { x: X / A, y: Y / A };
}

/** How little of a neighbour's footprint may lie on the site to be trimmed off it (SLIVER_SHARE of its area): more, and it stands on the site, as the caller draws it. */
const SLIVER_SHARE = 0.15;
/** A corner a trim made is let go where it stands less than this off the straight between its neighbours, or turns less than this. */
const KINK = { offM: 0.2, turnDeg: 5 };
/**
 * A trimmed ring without the corners the trim made all but straight: where the lot line ran into a wall at a shallow
 * angle, the corner it left on the wall (Maroubra's #262, a turn of 2.2°, 0.11 m off the straight) was drawn as a
 * wall's edge, a line the height of the building down a flat face. A corner the footprint had (in `was`) is kept.
 */
function unkinked(rg: XY[], was: XY[][]): XY[] {
  const had = (p: XY) => was.some((w) => w.some((q) => Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.y - p.y) < 1e-6));
  const out = [...rg];
  for (let i = 0; out.length > 3 && i < out.length;) {
    const a = out[(i + out.length - 1) % out.length], p = out[i], b = out[(i + 1) % out.length];
    const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), cx = b.x - a.x, cy = b.y - a.y, lc = Math.hypot(cx, cy);
    const off = lc > 1e-9 ? Math.abs((p.x - a.x) * cy - (p.y - a.y) * cx) / lc : 0, turn = lu > 1e-9 && lv > 1e-9 ? (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) * 180) / Math.PI : 0;
    if (!had(p) && (off < KINK.offM || turn < KINK.turnDeg)) { out.splice(i, 1); i = Math.max(0, i - 1); } else i++;
  }
  return out;
}
/**
 * The neighbours, each trimmed off the site and off what is drawn on it (`scheme`, its footprints) where less than
 * SLIVER_SHARE of its footprint lies there: the survey's lot lines, the aerial's roofs and a scheme's plates do not
 * quite agree, and the sliver stood inside what is built, drawn over it or under it (Manly's #32, 4.7 m² on the site,
 * 371 mm² of the page wrong). The rest as they are; all of them where no scheme is drawn (`scheme` null).
 */
export function trimSlivers<T extends { rings: XY[][] }>(neighbours: T[], site: XY[], scheme: XY[][] | null): T[] {
  if (!scheme || site.length < 3) return neighbours;
  type PC = [number, number][][][];
  const ringOf = (rg: XY[]): [number, number][] => [...rg.map((p): [number, number] => [p.x, p.y]), [rg[0].x, rg[0].y]];
  let siteP: PC = [[ringOf(site)]];
  const own = scheme.filter((rg) => rg.length >= 3);
  try { if (own.length) siteP = polyclip.union(siteP as never, ...(own.map((rg) => [[ringOf(rg)]]) as never[])) as unknown as PC; } catch (e) { clipFailure(e, 'the site and the scheme as one'); }
  const pts = [...site, ...own.flat()], xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), sb = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const areaOf = (pc: PC) => pc.reduce((t, pg) => t + pg.reduce((u, rg, i) => { let a = 0; for (let j = 0; j + 1 < rg.length; j++) a += rg[j][0] * rg[j + 1][1] - rg[j + 1][0] * rg[j][1]; return u + (i ? -1 : 1) * Math.abs(a / 2); }, 0), 0);
  return neighbours.map((nb) => {
    const rings = nb.rings.filter((rg) => rg.length >= 3);
    if (!rings.length || !rings.some((rg) => rg.some((p) => p.x >= sb.x0 && p.x <= sb.x1 && p.y >= sb.y0 && p.y <= sb.y1)) && !pts.some((p) => rings.some((rg) => inRing(p, rg)))) return nb;
    try {
      // (its footprint read even-odd, as it is drawn)
      const own = (rings.length === 1 ? [[ringOf(rings[0])]] : polyclip.xor([[ringOf(rings[0])]] as never, ...(rings.slice(1).map((rg) => [[ringOf(rg)]]) as never[]))) as unknown as PC;
      const on = areaOf(polyclip.intersection(own as never, siteP as never) as unknown as PC), all = areaOf(own);
      if (!(on > 1e-3 && on < SLIVER_SHARE * all)) return nb;
      const left = polyclip.difference(own as never, siteP as never) as unknown as PC;
      const out = left.flatMap((pg) => pg.map((rg) => unkinked(rg.slice(0, -1).map(([x, y]) => ({ x, y })), rings))).filter((rg) => rg.length >= 3);
      return out.length ? { ...nb, rings: out } : nb;
    } catch (e) { clipFailure(e, 'a neighbour trimmed off the site'); return nb; }
  });
}

export function drawAxonometric(scene: AxoScene, box: AxoBox, id: string): string {
  // (a check's sink, where one is open (render/audit.ts): what is drawn is recorded as it is drawn; and the inputs
  // themselves, a copy, where it asks)
  const sink = auditSink(), failed0 = clipFailures(), refused0 = refusedShapes();
  if (sink?.scenes) sink.scenes.push({ id, box: structuredClone(box), scene: structuredClone({ ...scene, occlusionOut: undefined, seenOut: undefined }), theme: tpl().id, env: Object.fromEntries(DRAWING_ENV.flatMap((v) => (process.env[v] != null ? [[v, process.env[v]!]] : []))) });
  // Heron draws a line model in black, every drawing of it, and Kingfisher one in colour (KF_LINE); a white model (the
  // compliance views) is one in greys. A drawing that brings its own inks (`scene.tone`) is drawn in them in every style
  const heron = deckLook().id === 'heron' && !scene.tone, kf = kfLine() && !scene.tone;
  const line = heron || kf;
  const mono = !!scene.mono || line;
  // (a white model in a drawing's own inks: `scene.tone`)
  const T = mono && !line ? scene.tone : undefined;
  const G = heron ? LINE : kf ? KF_LINE : T ? { edge: T.edge ?? MONO.edge, line: T.line ?? MONO.line, kerb: T.kerb ?? MONO.kerb, figure: T.figure ?? MONO.figure, glass: T.glass ?? MONO.glass, chassis: T.chassis ?? MONO.chassis } : MONO;
  // (the trees, the people and the traffic in the white model's greys too, unless the scene keeps the style's own)
  const monoEnt = mono && !(scene.entourage === 'style' && !line);
  const M = mono ? { ...massingInks(), ground: T?.ground ?? '#ffffff', lot: G.line, park: T?.park ?? '#ffffff', road: T?.road ?? '#ffffff', axis: kf ? KF_LINE.axis : G.line, ...(monoEnt ? { tree: T?.tree ?? '#ffffff', treeLight: T?.tree ?? '#ffffff', trunk: T?.trunk ?? G.edge } : {}) } : scene.paper ? { ...massingInks(), ...scene.paper } : massingInks();
  const { ring, reach } = scene;
  // (the neighbours, a sliver of one run onto the site trimmed off it where a scheme is drawn there: trimSlivers)
  const scheme = [...scene.built.flatMap((pr) => pr.rings), ...(scene.inserts ?? []).flatMap((ins) => ins.solid?.rings ?? [])];
  const neighbours = trimSlivers(scene.neighbours, ring, scheme.length ? scheme : null);
  // A line model's massing (the feasibility's massing views, the report's built form) is black and white, with no colour
  // at all: every ink and every fill it is given goes to the grey of its own lightness (a neighbour's tone, what
  // stands on the site), and the site's pen is black. Its compliance views (`scene.mono`: the town a white model so
  // the scheme's colours read alone) keep their colours: the walls' bands of sun hours and the site's accent.
  const plain = heron && !scene.mono;
  const bw = (c: string) => (plain ? greyOf(c) : c);
  // (Flamingo's colour model in two colours: not a white model, not a line model)
  const duo = !mono && flamingoDuo();
  // (Kingfisher's line model: the site in its deep blue, the envelopes in the blue of what is built)
  const inks = plain ? { site: LINE.edge, future: bw(scene.inks.future), futureEdge: bw(scene.inks.futureEdge), envelope: bw(scene.inks.envelope), kerb: bw(scene.inks.kerb) }
    : kf ? { ...scene.inks, site: KF_LINE.deep, envelope: KF_LINE.built } : scene.inks;
  const look0 = lookOf(M, monoEnt), look = T?.pen && look0.line ? { ...look0, line: { ...look0.line, line: T.pen } } : look0;
  const turn = (TURN_DEG * Math.PI) / 180;
  const nx = scene.frontNormal.x, ny = scene.frontNormal.y;
  const camAz = scene.camera ? (scene.camera.azimuthDeg * Math.PI) / 180 : 0;
  const cam = scene.camera ? { x: Math.sin(camAz), y: Math.cos(camAz) } : { x: nx * Math.cos(turn) - ny * Math.sin(turn), y: nx * Math.sin(turn) + ny * Math.cos(turn) };
  const d = { x: -cam.x, y: -cam.y };                 // the view direction, horizontal
  const r = { x: d.y, y: -d.x };                       // the screen's right
  const elev = ((scene.camera?.elevationDeg ?? ELEV_DEG) * Math.PI) / 180, sinE = Math.sin(elev), cosE = Math.cos(elev);
  const P = (p: XY, z: number): [number, number] => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  const depth = (p: XY) => p.x * d.x + p.y * d.y;
  // (the view for the order of what stands, occlusion.ts)
  const view = viewOfCamera(d, r, sinE, cosE);

  // A drawing that fills its box (frameM): its scale is the frame's own, the site at the frame's middle (what
  // stands on it taken in), so the fit is known before anything is drawn and what cannot show in the frame is left
  // out, where the town within reach is three times what the frame holds.
  const slideClear = (k: number, tx: number): number => {
    if (!box.clear || !ring.length) return tx;
    // the site across the page: a point's place across it does not hang on its height, so its outline on the ground is its reach
    const sx = ring.map((p) => P(p, 0)[0] * k + tx);
    const lo = Math.min(...sx), hi = Math.max(...sx), { x: fold, margin } = box.clear;
    if (hi > fold - margin && lo < fold + margin) {
      const right = fold + margin - lo, left = hi - (fold - margin);
      return tx + (right <= left ? right : -left);
    }
    return tx;
  };
  // (to two and four places, as it is written: what the caller draws in the page's millimetres is set back in them exactly)
  let framed: { k: number; tx: number; ty: number } | null = scene.fit ? { k: Number(scene.fit.k.toFixed(4)), tx: Number(scene.fit.tx.toFixed(2)), ty: Number(scene.fit.ty.toFixed(2)) } : null;
  if (!framed && scene.frameM && scene.frameM > 0 && ring.length) {
    const k = box.w / scene.frameM;
    const siteTop = Math.max(0, ...scene.built.map((pr) => pr.z1));
    const q = ring.flatMap((p) => [P(p, 0), P(p, siteTop)]);
    const qx = q.map((v) => v[0]), qy = q.map((v) => v[1]);
    const tx = slideClear(k, box.x + box.w / 2 - ((Math.min(...qx) + Math.max(...qx)) / 2) * k);
    framed = { k, tx, ty: box.y + box.h / 2 - ((Math.min(...qy) + Math.max(...qy)) / 2) * k };
  }
  /** Whether something standing at `p`, `top` metres tall and `pad` metres about, can show in a filled frame; always, where the frame is fitted to the town. */
  const inFrame = (p: XY, top = 0, pad = 0): boolean => {
    if (!framed) return true;
    const [x, y] = P(p, 0), m = pad * framed.k, lb = (scene.fit && scene.laidOutIn) || box;
    const X = x * framed.k + framed.tx, Y0 = y * framed.k + framed.ty, Y1 = Y0 - top * cosE * framed.k;
    return X >= lb.x - m && X <= lb.x + lb.w + m && Y0 >= lb.y - m && Y1 <= lb.y + lb.h + m;
  };
  const spanOf = (rg: XY[], cen: XY) => rg.reduce((m, p) => Math.max(m, Math.hypot(p.x - cen.x, p.y - cen.y)), 0);
  /** Whether a thing `pad` metres about may stand at `p`: off the ground the scene keeps clear. */
  const mayStand = (p: XY, pad: number): boolean => !(scene.keepClear ?? []).some((kc) => Math.hypot(p.x - kc.c.x, p.y - kc.c.y) < kc.r + pad);

  // What is drawn: the neighbours within reach, each with its future over it, and the built on the site.
  const prisms: { key: number; group: Prism[]; built?: boolean; ring?: { ink: string; mm: number; dash?: string }; town?: number; nb?: number }[] = [];
  const shown: AxoNeighbour[] = [];
  // (Kingfisher's town in colour: each neighbour's group, what a key reads off it once the frame is known, and where it
  // stands, to tell whether any of it shows in the frame once the frame is known)
  const townGroups: { pen?: string; zone?: string; strata: boolean; rings: XY[][]; z1: number }[] = [];
  // (Kingfisher's line model: its town, its trees and its ground as KINGFISHER_TOWN, _TREES and _GROUND say; the
  // town in colour where the caller gives its neighbours their colours, and what is built then outlined the firmer)
  const town = kf ? kfTown() : 'today', townColoured = kf && town !== 'today' && neighbours.some((nb) => !!nb.edge);
  const variedTrees = kf && kfTrees() === 'varied', planted = kf && kfGround() === 'planted' && !scene.bare && !scene.townFill;
  for (const [ni, nb] of neighbours.entries()) {
    const rings = nb.rings.filter((rg) => rg.length >= 3);
    if (!rings.length) continue;
    const cen = rings[0].reduce((t, p) => ({ x: t.x + p.x / rings[0].length, y: t.y + p.y / rings[0].length }), { x: 0, y: 0 });
    if (Math.hypot(cen.x, cen.y) > reach) continue;
    const known = nb.heightM != null && nb.heightM > 0;
    const z1 = known ? nb.heightM! : 6.2;
    if (!inFrame(cen, Math.max(z1, nb.future ?? 0), spanOf(rings[0], cen) + 2)) continue;
    shown.push(nb);
    // (a white model's neighbour in its own outline where one is given: a zone's colour, on white walls and grey shade)
    const own = !line && scene.mono && nb.edge ? nb.edge : null;
    // (Kingfisher's line model: grey walls under a white roof, the edges dotted in grey, dashed with no height
    // recorded; a neighbour given a line of its own (the report's storeys) outlined in it, solid, its walls a breath of it.
    // In colour (KINGFISHER_TOWN line or tint), a neighbour given its colour white in a line of it, or its walls a pale
    // tint of it, its roof white, solid where its height is recorded, dashed where not; a strata scheme with a line of
    // its class's colour round the whole of it, its `ring`)
    const kfDash = (known ? KF_MM.dot : KF_MM.dash).map(PW).join(' ');
    const group: Prism[] = [kf && nb.edge && town !== 'today' ? { rings, z0: 0, z1, fill: town === 'tint' ? kfWallTint(nb.edge) : '#ffffff', roofFill: '#ffffff', edge: nb.edge, edgeW: 0.12, edgeMm: KF_MM.neighbour, dashed: !known, dash: KF_MM.dash.map(PW).join(' ') }
      : kf ? { rings, z0: 0, z1, fill: nb.edge ? tint(nb.edge, 0.14) : KF_LINE.wall, roofFill: '#ffffff', edge: nb.edge ?? scene.kfToday?.edge ?? KF_LINE.edge, edgeW: 0.12, edgeMm: KF_MM.neighbour, dashed: !nb.edge || !known, dash: kfDash }
      : mono ? { rings, z0: 0, z1, fill: line && !scene.mono ? bw(nb.fill) : (!known && T?.unknown?.fill) || (!line && scene.townFill) || '#ffffff', edge: own ?? G.edge, edgeW: own ? ZONE_EDGE_W : 0.12, ...(line ? { edgeMm: LINE_MM.neighbour } : {}), ...(!line && scene.mono && nb.shade ? { shadeInk: nb.shade } : T?.shade ? { shadeInk: T.shade } : {}), dashed: !known || !!T?.dotted, ...((known ? T?.dotted : T?.unknown?.dash ?? T?.dotted) ? { dash: known ? T?.dotted : T?.unknown?.dash ?? T?.dotted } : {}) }
      : { rings, z0: 0, z1, fill: nb.fill, edge: nb.edge ?? nb.walls?.edge ?? (duo ? DUO.edge : shade(nb.fill, M.gloss ? 0.78 : 0.55)), edgeW: nb.edge ? scene.townEdgeW ?? ZONE_EDGE_W : duo ? DUO.edgeW : 0.12, ...(duo && nb.shade ? { shadeInk: nb.shade } : {}), dashed: !known, windows: known, ...(nb.walls ? { walls: nb.walls } : {}) }];
    if (nb.future && nb.future > z1) group.push({ rings, z0: z1, z1: nb.future, fill: inks.future, edge: inks.futureEdge, edgeW: scene.inks.futureEdgeW ?? 0.12, ...(line ? { edgeMm: kf ? KF_MM.future : LINE_MM.future } : {}), dashed: true, dash: FUTURE_DASH, opacity: scene.inks.futureOpacity ?? FUTURE_OPACITY, ghost: true });
    const strata = kf && town !== 'today' && !!nb.ring;
    if (townColoured) townGroups.push({ ...(nb.edge ? { pen: nb.edge } : {}), ...(nb.zone ? { zone: nb.zone } : {}), strata, rings, z1 });
    // (a strata scheme's line round it dashed, as its own edges are, where its height is not recorded)
    prisms.push({ key: depth(areaMiddle(rings)), group, nb: ni, ...(strata ? { ring: { ink: nb.ring!, mm: nb.ringMm ?? KF_TOWN.ringMm, ...(known ? {} : { dash: KF_MM.dash.map(PW).join(' ') }) } } : {}), ...(townColoured ? { town: townGroups.length - 1 } : {}) });
  }
  for (const f of scene.futures ?? []) {
    const rings = f.rings.filter((rg) => rg.length >= 3);
    if (!rings.length || !(f.heightM > 0)) continue;
    const cen = rings[0].reduce((t, p) => ({ x: t.x + p.x / rings[0].length, y: t.y + p.y / rings[0].length }), { x: 0, y: 0 });
    if (Math.hypot(cen.x, cen.y) > reach) continue;
    prisms.push({ key: depth(areaMiddle(rings)), group: [{ rings, z0: 0, z1: f.heightM, fill: inks.future, edge: inks.futureEdge, edgeW: scene.inks.futureEdgeW ?? 0.12, ...(line ? { edgeMm: kf ? KF_MM.future : LINE_MM.future } : {}), dashed: true, dash: FUTURE_DASH, opacity: scene.inks.futureOpacity ?? FUTURE_OPACITY, ghost: true }] });
  }
  const built: Prism[] = (plain
    ? scene.built.map((pr) => ({ ...pr, fill: bw(pr.fill), edge: bw(pr.edge), ...(pr.cells ? { cells: pr.cells.map((c) => ({ ...c, fill: bw(c.fill) })) } : {}), ...(pr.roof ? { roof: pr.roof.map((c) => ({ ...c, fill: bw(c.fill) })) } : {}) }))
    // (Kingfisher's line model: what is built white in its blue line, the panels coloured by their sun kept)
    : kf ? scene.built.map((pr) => ({ ...pr, fill: '#ffffff', roofFill: '#ffffff', shadeInk: undefined, edge: KF_LINE.built, edgeMm: pr.edgeMm ?? KF_MM.built }))
    : scene.built).map((pr) => (heron ? { ...pr, edgeMm: LINE_MM.built } : pr));
  // What is built, a building at a time, each in its own place among the neighbours: the prisms that stand on one
  // another (their footprints overlap: a tower on its podium) are one building, drawn together bottom first, at the
  // depth of its own middle. (They were one item at the site's middle, in the order they were given. On a wide site a
  // neighbour beside one of them, nearer than the site's middle and farther than the building, was drawn over that
  // building's wall, and the buildings were not sorted among themselves: Maroubra's four, in its solar access view.)
  const touches = (a: Prism, b: Prism) => a.rings.some((ra) => b.rings.some((rb) => ra.some((p) => inRing(p, rb)) || rb.some((p) => inRing(p, ra))));
  const part = built.map((_, i) => i);
  const rootOf = (i: number): number => (part[i] === i ? i : (part[i] = rootOf(part[i])));
  for (let i = 0; i < built.length; i++) for (let j = i + 1; j < built.length; j++) if (rootOf(i) !== rootOf(j) && touches(built[i], built[j])) part[rootOf(j)] = rootOf(i);
  const buildings = new Map<number, Prism[]>();
  built.forEach((pr, i) => { const r = rootOf(i); (buildings.get(r) ?? buildings.set(r, []).get(r)!).push(pr); });
  for (const group of buildings.values()) {
    // (at the middle of its footprints' area, the largest the most)
    const mids = group.map((pr) => ({ c: areaMiddle(pr.rings), a: Math.abs(pr.rings.filter((rg) => rg.length >= 3).reduce((t, rg) => t + rg.reduce((u, p, i) => { const q = rg[(i + 1) % rg.length]; return u + p.x * q.y - q.x * p.y; }, 0), 0)) / 2 + 1e-9 }));
    const A = mids.reduce((t, m) => t + m.a, 0);
    prisms.push({ key: depth({ x: mids.reduce((t, m) => t + m.c.x * m.a, 0) / A, y: mids.reduce((t, m) => t + m.c.y * m.a, 0) / A }), group, built: true });
  }
  // (farthest first, the order's tie where nothing else decides: occlusion.ts)
  prisms.sort((p, q) => q.key - p.key);

  // (the caller's own drawing, in the page's millimetres, set in the scene's metres: the scene's fit undone about it)
  const onPaper = (svg: string) => (framed && svg ? `<g data-axo-paper transform="scale(${(1 / framed.k).toPrecision(12)}) translate(${-framed.tx},${-framed.ty})">${svg}</g>` : '');

  // Light from the north-west and above: a face is lit by how squarely it turns to it.
  // (the two-colour model: from the viewer's right, a little from behind, so each building turns one wall to it and one from it)
  // (and a prism with a wall rule, its own or the drawing's: its walls under that light, whatever the model's)
  const eye = eyeLight(cam);
  const light = scene.camera ? cam : duo ? eye : SHADE_LIGHT;
  const parts: string[] = [];
  const poly = (pts: [number, number][]) => `M${pts.map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`).join('L')}Z`;
  const open = (pts: [number, number][]) => `M${pts.map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`).join('L')}`;

  // The ground: a cream across the whole frame, the lots as hairlines on it with the parks in green, the streets
  // as surfaces kerb to kerb (lib/carriageway.ts), white with the kerb as their edge and a dashed line down the
  // middle; then the site.
  const ground: string[] = [];
  const far = reach + 600;
  ground.push(`<path d="${poly([P({ x: -far, y: -far }, 0), P({ x: far, y: -far }, 0), P({ x: far, y: far }, 0), P({ x: -far, y: far }, 0)])}" fill="${M.ground}"/>`);
  const lawnD: string[] = [], yardD: string[] = [];
  for (const lot of scene.lots) for (const pts of lot.rings) {
    if (pts.length < 3 || pts.some((p) => Math.hypot(p.x, p.y) > reach + 20)) continue;
    if (framed) { const cen = pts.reduce((t, p) => ({ x: t.x + p.x / pts.length, y: t.y + p.y / pts.length }), { x: 0, y: 0 }); if (!inFrame(cen, 0, spanOf(pts, cen) + 1)) continue; }
    const dLot = poly(pts.map((p) => P(p, 0)));
    if (heron) (lot.park ? lawnD : yardD).push(dLot);
    // (Kingfisher's line model: a park outlined in a pale cut of the trees' green)
    // (and, its town in colour, the lots' lines in its pale cyan, not a grey)
    ground.push(`<path d="${dLot}" fill="${lot.park && !line ? M.park : 'none'}" stroke="${kf && lot.park ? tint(KF_LINE.tree, 0.45) : townColoured ? KF_TOWN.lot : (kf && scene.kfToday?.lot) || M.lot}" stroke-width="0.12"/>`);
  }
  if (heron) ground.push(HOLE.lots);
  const cw = carriageways(scene.roads, scene.kerbs);
  // (Flamingo's busy ground: the streets coloured, a footpath along each kerb, DUO_GROUND; in a drawing of its own
  // inks too where it asks for it, `scene.busy`, its buildings left in them)
  const busy = (duo || (!!T && !!scene.busy)) && busyGround();
  if (cw.polygons.length) {
    const cwD = cw.polygons.map((rings) => rings.map((rg) => poly(rg.map((p) => P(p, 0)))).join('')).join('');
    if (busy) ground.push(`<path data-footpaths d="${cwD}" fill="none" stroke="${DUO_GROUND.footpath}" stroke-width="${DUO_GROUND.footM}" stroke-linejoin="round"/>`);
    ground.push(`<path d="${cwD}" fill="${busy ? DUO_GROUND.road : M.road}" fill-rule="evenodd" stroke="${kf ? KF_LINE.road : busy ? DUO_GROUND.kerb : mono ? G.kerb : M.kerb ?? inks.kerb}" stroke-width="${kf ? PW(0.2) : mono && !busy ? 0.15 : 0.2}" stroke-linejoin="round"/>`);
    if (heron) ground.push(HOLE.road);
    // (Flamingo's flat town: the line down each street as short dashes drawn in outline, laid on the road: each a
    // slip ROAD_DASH.len m long and .w m wide in the streets' cream with the figures' line round it, one every .pitch m)
    if ((!mono || busy) && look.line) {
      const d: string[] = [];
      for (const { axis } of cw.axes) for (const { p, t } of alongLine(axis, ROAD_DASH.pitch, ROAD_DASH.pitch / 2)) {
        const a = { x: t.x * ROAD_DASH.len / 2, y: t.y * ROAD_DASH.len / 2 }, b = { x: -t.y * ROAD_DASH.w / 2, y: t.x * ROAD_DASH.w / 2 };
        d.push(poly([P({ x: p.x - a.x - b.x, y: p.y - a.y - b.y }, 0), P({ x: p.x + a.x - b.x, y: p.y + a.y - b.y }, 0), P({ x: p.x + a.x + b.x, y: p.y + a.y + b.y }, 0), P({ x: p.x - a.x + b.x, y: p.y - a.y + b.y }, 0)]));
      }
      ground.push(`<path data-road-dashes d="${d.join('')}" fill="${busy ? DUO_GROUND.dash : look.line.fill}" stroke="${look.line.line}" stroke-width="0.05" stroke-linejoin="round"/>`);
    } else ground.push(`<path d="${cw.axes.map(({ axis }) => open(axis.map((p) => P(p, 0)))).join('')}" fill="none" stroke="${M.axis}" stroke-width="0.12" stroke-dasharray="1.4,1.1" opacity="0.85"/>`);
  }
  const SITE = inks.site;
  // (a line model's massing: the site a black dash-dot boundary on the ground, with no tint)
  ground.push(inks.siteLine
    ? `<path data-site d="${poly(ring.map((p) => P(p, 0)))}" fill="none" stroke="${inks.siteLine.ink}" stroke-width="${inks.siteLine.mm != null ? PW(inks.siteLine.mm) : inks.siteLine.w}"${inks.siteLine.dash && inks.siteLine.mm != null ? ` stroke-dasharray="${inks.siteLine.dash.map(PW).join(' ')}"` : ''} stroke-linejoin="round"/>`
    : plain
    ? `<path data-site d="${poly(ring.map((p) => P(p, 0)))}" fill="none" stroke="${SITE}" stroke-width="0.4" stroke-dasharray="3,1,0.6,1"/>`
    : kf
    ? `<path data-site d="${poly(ring.map((p) => P(p, 0)))}" fill="none" stroke="${SITE}" stroke-width="${PW(0.5)}" stroke-dasharray="${[2.2, 0.7, 0.4, 0.7].map(PW).join(' ')}" stroke-linejoin="round"/>`
    : `<path d="${poly(ring.map((p) => P(p, 0)))}" fill="${SITE}" fill-opacity="0.08" stroke="${SITE}" stroke-width="0.35"/>`);
  // Glossy (Kingfisher, Flamingo): each building casts a soft shadow on the ground, away from the light, as far as its height is tall by
  // the sun's slant; the footprint swept along it, one translucent group so overlaps do not darken twice. A drawing in
  // its own inks that names its shadows' (`tone.cast`) lays them in any style; Kingfisher's line model lays none.
  if ((M.gloss && !kf) || (T?.cast && T.cast !== 'none')) {
    const sh = { x: -light.x * 0.42, y: -light.y * 0.42 };
    const pieces: string[] = [];
    for (const { group } of prisms) for (const pr of group) {
      if (pr.opacity != null) continue;   // a future's glass casts none
      const dz = pr.z1 - pr.z0;
      for (const rg of pr.rings) {
        const off = (p: XY) => ({ x: p.x + sh.x * dz, y: p.y + sh.y * dz });
        pieces.push(poly(rg.map((p) => P(off(p), 0))));
        rg.forEach((p, i) => { const q = rg[(i + 1) % rg.length]; pieces.push(poly([P(p, 0), P(q, 0), P(off(q), 0), P(off(p), 0)])); });
      }
    }
    // (Flamingo's flat town: the shadows flat too, the pale orange of the bars under its people and its trees)
    if (T?.cast !== 'none') ground.push(!mono && look.line?.ground ? `<g data-cast-shadows opacity="0.7" fill="${look.line.ground}"><path d="${pieces.join('')}" fill-rule="nonzero"/></g>`
      : `<g${T?.cast ? ' data-cast-shadows="tone"' : ''} opacity="${mono ? 0.07 : 0.1}" fill="${mono ? T?.cast ?? '#2b2b2b' : INK.blue.deep}"><path d="${pieces.join('')}" fill-rule="nonzero"/></g>`);
  }
  // (Flamingo's busy ground: its scatter and its fences, once the scale is known)
  if (busy) ground.push(HOLE.busy);
  // (what the caller lays on the ground: over the ground's own, under everything that stands)
  if (scene.fit && scene.onGround) ground.push(onPaper(scene.onGround));

  // A line model's windows, drawn on the wall as it stands: bay by bay along it, storey by storey up it, each skewed
  // as the wall is. (Canary hatches the wall turned from the light instead, WALL_HATCH; Flamingo and Kingfisher leave it plain.)
  const lineWindows = (f: { p: XY; q: XY }, pr: Prism): string => {
    const L = Math.hypot(f.q.x - f.p.x, f.q.y - f.p.y);
    if (L < 3) return '';
    const rise = pr.z1 - pr.z0, ruled = (pr.storeys ?? []).filter((z) => z > pr.z0 + 0.5 && z < pr.z1 - 0.5).sort((a, b) => a - b);
    // the floors: the storeys ruled on the wall, or 3.1 m each where none is
    const count = Math.max(1, Math.round(rise / 3.1));
    const floors = ruled.length ? ruled : Array.from({ length: count - 1 }, (_, i) => pr.z0 + ((i + 1) * rise) / count);
    const levels = [pr.z0, ...floors, pr.z1];
    const at = (t: number): XY => ({ x: f.p.x + (f.q.x - f.p.x) * t, y: f.p.y + (f.q.y - f.p.y) * t });
    const bays = Math.max(1, Math.round(L / 3.6)), d: string[] = [];
    for (let k = 0; k + 1 < levels.length; k++) {
      const za = levels[k], h = levels[k + 1] - za;
      if (h < 2) continue;
      const sill = za + h * 0.3, head = za + h * 0.8;
      if (LINE_WINDOWS === 'ribbon') { const a = at(0.7 / L), b = at(1 - 0.7 / L); d.push(poly([P(a, sill), P(b, sill), P(b, head), P(a, head)])); }
      else if (LINE_WINDOWS === 'frames') for (let i = 0; i < bays; i++) { const a = at((i + 0.27) / bays), b = at((i + 0.73) / bays); d.push(poly([P(a, sill), P(b, sill), P(b, head), P(a, head)])); }
    }
    // mullions: a fine upright between the bays, the storeys' lines across them a curtain wall's grid
    if (LINE_WINDOWS === 'mullions') for (let i = 1; i < bays; i++) d.push(open([P(at(i / bays), pr.z0), P(at(i / bays), pr.z1)]));
    return d.length ? `<path data-windows="${LINE_WINDOWS}" d="${d.join('')}" fill="${LINE_WINDOWS === 'mullions' ? 'none' : '#ffffff'}" stroke="${LINE.edge}" stroke-width="0.05" stroke-linejoin="round"/>` : '';
  };
  // A line model's massing has no grey fills: a prism given a tone (a neighbour's band of storeys, what stands on the
  // site, a shop's floors) is white, its walls hatched so the tone reads as shade: the closer the darker its tone, and
  // closest on the wall turned from the light, opening to nearly twice the spacing on one turned full to it; its roof
  // stays white. What is built on the site in a firmer line. The hatches are drawn once the drawing's scale is known,
  // each clipped to its face.
  const faceHatches: { d: string; pts: [number, number][]; pitch: number; w: number; ink?: string }[] = [];
  const hatchOf = (pr: Prism) => { const pitch = plain && pr.opacity == null ? lineHatchPitch(pr.fill) : null; return pitch ? { pitch, w: built.includes(pr) ? 0.09 : 0.06 } : null; };
  const hatchFace = (pts: [number, number][], d: string, h: { pitch: number; w: number; ink?: string }) => { faceHatches.push({ d, pts, ...h }); return `<!--axo:fh${faceHatches.length - 1}-->`; };
  // (for the sink: the walls of each prism as painted, [ring, edge], in order)
  const wallsDrawn = sink ? new Map<Prism, [number, number][]>() : null;
  // (a prism's edge: its width, and its dashes where it is dashed)
  const edgePen = (pr: Prism) => ({ ew: pr.edgeMm != null ? PW(pr.edgeMm) : String(pr.edgeW), dash: pr.dashed ? ` stroke-dasharray="${pr.dash ?? '0.8,0.6'}"` : '' });
  const prismSvg = (pr: Prism) => {
    const out: string[] = [];
    const drawnWalls: [number, number][] = [];
    wallsDrawn?.set(pr, drawnWalls);
    const { ew, dash } = edgePen(pr);
    const alpha = pr.opacity != null ? ` fill-opacity="${pr.opacity}"` : '';
    const hatch = hatchOf(pr), flat = hatch ? '#ffffff' : pr.fill;
    // (the two-colour model: the wall turned from the light in the fill's second colour; a glass has none, nor a
    // building shaded toward an ink of its own, `shadeInk`: a neutral neighbour)
    const second = duo && !hatch && pr.opacity == null && !pr.shadeInk ? duoOf(pr.fill) : null;
    const rule = pr.walls ?? scene.walls;
    // The walls turned to the eye, of every ring, a courtyard's too: each wall's outward side the one away from the
    // solid, found by stepping off its middle (by its ring's winding, a hole wound as its outline is had its walls
    // turned inside out); painted in wallOrder's order, each after every wall in front of it where both stand across
    // the paper (by each wall's middle alone, a long far wall of a concave footprint was painted over a nearer one).
    const solidAt = (q: XY) => pr.rings.reduce((t, rg) => t + (rg.length >= 3 && inRing(q, rg) ? 1 : 0), 0) % 2 === 1;
    const walls = pr.rings.flatMap((rg, ri) => {
      if (rg.length < 3) return [];
      let sa = 0;
      for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; sa += u.x * v.y - v.x * u.y; }
      return rg.map((p, i) => {
        const q = rg[(i + 1) % rg.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
        let m = sa > 0 ? { x: dy / l, y: -dx / l } : { x: -dy / l, y: dx / l };
        const e = Math.min(0.05, l * 0.05), mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        if (solidAt({ x: mid.x + m.x * e, y: mid.y + m.y * e })) m = { x: -m.x, y: -m.y };
        return { ri, i, p, q, m, l };
      });
    }).filter((f) => f.l > 1e-9 && f.m.x * d.x + f.m.y * d.y < 0);
    for (const f of wallOrder(walls, view).map((w) => walls[w])) {
      const ri = f.ri;
      {
        drawnWalls.push([ri, f.i]);
        // glossy: the faces barely shaded, the shadows cast on the ground instead
        // (a line model: no shade at all, the volume read from its edges)
        const lit = line ? 1 : wallLit(f.m.x * light.x + f.m.y * light.y, M.gloss);
        const facePts = [P(f.p, pr.z0), P(f.q, pr.z0), P(f.q, pr.z1), P(f.p, pr.z1)];
        const face = poly(facePts);
        // (toward the prism's shade ink where it has one: from its fill, full to the light, to the ink, turned from it)
        const minLit = wallLit(-1, M.gloss), dark = Math.min(1, Math.max(0, (1 - lit) / (1 - minLit)));
        const turned = f.m.x * light.x + f.m.y * light.y;
        // (by the prism's wall rule, where it has one, or the drawing's: its colour, its hatch and its storeys' line under the reader's light)
        const ruled = rule ? ruledWall(rule, pr.fill, f.m.x * eye.x + f.m.y * eye.y) : null;
        const faceFill = ruled ? ruled.fill : hatch ? flat : second ? mix(pr.fill, second, Math.min(1, Math.max(0, (DUO.lit - turned) / (DUO.lit - DUO.dark))))
          : pr.shadeInk ? mix(pr.fill, pr.shadeInk, dark) : shade(pr.fill, lit);
        out.push(`<path d="${face}" fill="${faceFill}"${alpha} stroke="${pr.edge}" stroke-width="${ew}" stroke-linejoin="round"${dash}/>`);
        if (hatch) out.push(hatchFace(facePts, face, { pitch: hatch.pitch * (1 + 0.9 * Math.max(0, f.m.x * light.x + f.m.y * light.y)), w: hatch.w }));
        const celled = (pr.cells ?? []).some((c) => c.ring === ri && c.edge === f.i);
        // (a line model: its windows drawn on the wall; none over a wall coloured by its hours of sun, which is a grid already)
        if (pr.windows && line) out.push(celled || kf ? '' : lineWindows(f, pr));
        // (Canary: the wall turned from the light hatched as shade, none over a wall coloured by its hours of sun;
        // the glossy models, Flamingo and Kingfisher: no hatch at all)
        else if (pr.windows && !celled && !M.gloss) {
          const pitch = wallHatchPitch(f.m.x * light.x + f.m.y * light.y);
          const h = ruled ? ruled.hatch : pitch ? { pitch, w: WALL_HATCH.w, ink: pr.shadeInk ? inkFor(pr.shadeInk, 0.35) : wallHatchInk(pr.fill) } : null;
          if (h) out.push(hatchFace(facePts, face, h));
        }
        // the panels on this face, lit as it is, each outlined
        for (const c of pr.cells ?? []) {
          if (c.ring !== ri || c.edge !== f.i) continue;
          const at = (t: number): XY => ({ x: f.p.x + (f.q.x - f.p.x) * t, y: f.p.y + (f.q.y - f.p.y) * t });
          const a = at(Math.max(0, c.t0)), b = at(Math.min(1, c.t1));
          const cell = poly([P(a, c.z0), P(b, c.z0), P(b, c.z1), P(a, c.z1)]);
          out.push(`<path d="${cell}" fill="${c.flat ? c.fill : shade(c.fill, lit)}" stroke="${c.flat ? '#ffffff' : shade(c.fill, 0.55)}" stroke-width="0.07" stroke-linejoin="round"/>`);
        }
        for (const zz of pr.storeys ?? []) {
          const [x1, y1] = P(f.p, zz), [x2, y2] = P(f.q, zz);
          out.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${ruled ? ruled.storey : heron ? LINE.edge : kf ? KF_LINE.storey : second ? shade(faceFill, 0.72) : pr.shadeInk ? inkFor(pr.shadeInk, 0.45) : storeyInk(pr.fill)}" stroke-width="${heron ? PW(LINE_MM.storey) : kf ? PW(KF_MM.storey) : 0.08}"/>`);
        }
      }
    }
    const roofD = pr.rings.map((rg) => poly(rg.map((p) => P(p, pr.z1)))).join('');
    out.push(`<path d="${roofD}" fill="${heron ? flat : kf ? pr.roofFill ?? pr.fill : pr.roofFill ?? (second ? duoRoof(pr.fill) : shade(pr.fill, M.gloss ? 1.3 : 1.12))}"${alpha} fill-rule="evenodd" stroke="${pr.edge}" stroke-width="${ew}" stroke-linejoin="round"${dash}/>`);
    for (const c of pr.roof ?? []) out.push(`<path d="${poly(c.pts.map((p) => P(p, pr.z1)))}" fill="${c.fill}" stroke="#ffffff" stroke-width="0.07" stroke-linejoin="round"/>`);
    return out.join('');
  };
  // The outer edge of what the prisms cover on paper: every face, joined.
  const silhouette = (group: Prism[], pen?: { ink: string; mm: number; dash?: string }, dash?: string): string => {
    const faces: number[][][][] = [];
    const add = (pts: [number, number][]) => {
      let a = 0;
      for (let i = 0; i < pts.length; i++) { const u = pts[i], v = pts[(i + 1) % pts.length]; a += u[0] * v[1] - v[0] * u[1]; }
      if (Math.abs(a) > 1e-6) faces.push([[...pts, pts[0]]]);
    };
    for (const pr of group) for (const rg of pr.rings) {
      add(rg.map((p) => P(p, pr.z1)));
      rg.forEach((p, i) => { const q = rg[(i + 1) % rg.length]; add([P(p, pr.z0), P(q, pr.z0), P(q, pr.z1), P(p, pr.z1)]); });
    }
    if (!faces.length) return '';
    try {
      const joined = turfUnion(featureCollection(faces.map((f) => polygon(f)))) as any;
      const g = joined?.geometry;
      const rings: number[][][] = g?.type === 'Polygon' ? g.coordinates : g?.type === 'MultiPolygon' ? g.coordinates.flat() : [];
      return `<path d="${rings.map((rg) => poly(rg.slice(0, -1) as [number, number][])).join('')}" fill="none" stroke="${pen ? pen.ink : heron ? '#000000' : townColoured ? KF_FIRM.outline : kf ? KF_LINE.outline : scene.silhouetteLine?.ink ?? '#000000'}" stroke-width="${pen ? PW(pen.mm) : heron ? PW(LINE_MM.silhouette) : townColoured ? PW(Math.max(scene.silhouetteMm ?? 0, KF_FIRM.mm)) : kf ? PW(scene.silhouetteMm ?? KF_MM.silhouette) : scene.silhouetteMm != null ? PW(scene.silhouetteMm) : scene.silhouetteLine?.w ?? SILHOUETTE_W}"${pen?.dash ?? dash ? ` stroke-dasharray="${pen?.dash ?? dash}"` : ''} stroke-linejoin="round"/>`;
    } catch { return ''; }
  };
  // The trees: each a crown on a trunk, which the projection draws as a circle, a sphere's outline; none where a
  // footprint stands, and none on the site unless the caller keeps them.
  // (in a filled frame, the footprints that show in it: nothing else is drawn for one to stand on)
  const footprints: XY[][] = [...(framed ? shown : neighbours).flatMap((nb) => nb.rings), ...built.flatMap((pr) => pr.rings)];
  // A crown read off the aerial over a street stands at the kerb, not in the traffic: one whose middle falls on a
  // carriageway is moved out past the nearer kerb onto the verge, and left out where there is no room there.
  const onRoad = (p: XY) => cw.polygons.some((rings) => rings.reduce((k, rg) => k + (inRing(p, rg) ? 1 : 0), 0) % 2 === 1);
  const offRoad = (p: XY): XY | undefined => {
    if (!onRoad(p)) return p;
    let best: XY | undefined, bd = Infinity;
    for (const rings of cw.polygons) for (const rg of rings) for (let i = 0; i < rg.length; i++) {
      const a = rg[i], b = rg[(i + 1) % rg.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)), q = { x: a.x + t * dx, y: a.y + t * dy };
      const dd = Math.hypot(q.x - p.x, q.y - p.y);
      if (dd < bd) { bd = dd; best = q; }
    }
    if (!best || bd > 12) return undefined;
    const ux = (best.x - p.x) / (bd || 1), uy = (best.y - p.y) / (bd || 1), q = { x: best.x + ux * 1.6, y: best.y + uy * 1.6 };
    return onRoad(q) ? undefined : q;
  };
  const trees = (scene.bare ? [] : scene.trees).flatMap((tr) => { const p = offRoad(tr.p); return p ? [{ ...tr, p }] : []; })
    .filter((tr) => Math.hypot(tr.p.x, tr.p.y) <= reach + 10 && inFrame(tr.p, 4 + 3 * tr.r, tr.r + 2) && mayStand(tr.p, tr.r) && !footprints.some((rg) => inRing(tr.p, rg)) && (scene.treesOnSite || !inRing(tr.p, ring)));
  // Illustrated, each tree takes its green by its place, and a few small ones stand narrow and upright. Its crown is
  // one of a few stamps, each shape in each green drawn once at a radius of one and placed at the tree's size.
  const greenOf = (p: XY) => {
    let u = rand(p, 7);
    for (const [ink, share] of look.accents) { if (u < share) return ink; u -= share; }
    return look.greens[Math.floor(rand(p, 3) * look.greens.length)] ?? M.tree;
  };
  const columnar = (tr: { p: XY; r: number }) => look.columnar > 0 && tr.r < 2.4 && rand(tr.p, 11) < look.columnar;
  // A canopy tree, each its own: a form (one of the four broadleaf ones; a cypress for a narrow upright tree; now and
  // then a conifer), a way of standing (a single trunk forking in the arch under its crown; a trunk forking low into
  // two; two or three stems from the ground), its bare trunk short or tall, its crown a little taller or broader.
  type Habit = { form: number; stems: 'single' | 'fork' | 'multi'; variant: number; bole: number; stretch: number };
  const habits = new Map<XY, Habit>();
  const habitOf = (tr: { p: XY; r: number }): Habit => {
    let h = habits.get(tr.p);
    if (h) return h;
    const u = rand(tr.p, 1), conifer = !columnar(tr) && rand(tr.p, 41) < 0.12;
    const form = columnar(tr) ? CANOPY.cypress : conifer ? CANOPY.conifer : Math.floor(u * 4);
    const sv = rand(tr.p, 43), stems = form >= CANOPY.cypress ? 'single' : sv < 0.5 ? 'single' : sv < 0.8 ? 'fork' : 'multi';
    const variant = canopyVariant(form, Math.floor(rand(tr.p, 31) * CANOPY_BRANCHINGS), stems === 'single');
    // the bare trunk, metres: a conifer's or a cypress's short; a broadleaf's from a little to well over the crown's radius
    const bole = form >= CANOPY.cypress ? 0.3 + 0.6 * rand(tr.p, 45) : 0.5 + tr.r * (0.15 + 1.05 * rand(tr.p, 45) ** 1.3);
    h = { form, stems, variant, bole, stretch: 0.86 + 0.32 * rand(tr.p, 47) };
    habits.set(tr.p, h);
    return h;
  };
  // the crown's middle: a canopy's above its bare trunk, its leaves ending where its form says (on the page a height is
  // cos 35° of itself); a cloud's on a trunk of about two metres
  const crownCentre = (tr: { p: XY; r: number }) => {
    if (look.crown !== 'canopy') return 2.2 + tr.r * (columnar(tr) ? 1.3 : 1);
    const h = habitOf(tr);
    return h.bole + (canopyBottom(h.variant) * tr.r * h.stretch) / Math.cos(elev);
  };
  // the crowns' pictures, each once in the drawing's defs, placed at each tree's size (render/crowns.ts); each one's box
  // at a radius of one, for its tree's card
  const stamps = new Map<string, string>(), stampDefs: string[] = [], stampBox = new Map<string, { x: number; y: number; w: number; h: number }>();
  const outlineM = 0.12, WOOD = heron ? LINE.edge : shade(INK.red.solid, 0.84);
  const stampOf = (kind: CrownKind, variant: number, g: string, r: number) => {
    const size = CROWN_SIZES.find((sz) => r < sz.upTo)!;
    const key = `${kind}|${variant}|${g}|${size.r}`;
    let sid = stamps.get(key);
    if (!sid) {
      sid = `axo-${id}-t${stamps.size}`;
      stamps.set(key, sid);
      // a canopy: its leaves a light cut of its green, its wood the style's terracotta, the town's contour round it; a
      // cloud: its shade, the lit part, the highlight, its outline
      // (black and white alone: each crown hatched in black inside its black contour, so the trees stand apart from the white buildings)
      const tones = heron ? { dark: '#ffffff', lit: '#ffffff', high: LINE.edge, edge: LINE.edge, wood: 0.45, ...(tpl().plain ? { hatch: { ink: LINE.edge, pitch: 0.3, width: 0.045 } } : {}) } : kind === 'canopy'
        ? { dark: tint(g, 0.85), lit: g, high: CONTOUR, edge: WOOD }
        : { dark: shade(g, 0.8), lit: g, high: tint(g, 0.45), edge: shade(g, 0.52) };
      // a canopy's contour the town's one, as thin as the people's and the vehicles'
      const pic = crownPicture(kind, variant, tones, (kind === 'canopy' ? 0.05 : outlineM) / size.r, size.perUnit);
      stampBox.set(sid, { x: pic.x, y: pic.y, w: pic.w, h: pic.h });
      stampDefs.push(`<image id="${sid}" href="${pic.uri}" x="${pic.x.toFixed(4)}" y="${pic.y.toFixed(4)}" width="${pic.w.toFixed(4)}" height="${pic.h.toFixed(4)}" preserveAspectRatio="none"/>`);
    }
    return sid;
  };
  // A flat tree's form, by its place: a narrow upright one a cypress or a conifer; a few of the smallest a low bush;
  // the rest mostly three-lobed and round crowns, with a hexagon, a bell, a conifer and a ruled shield among them.
  const flatFormOf = (tr: { p: XY; r: number }): FlatForm => {
    if (columnar(tr)) return rand(tr.p, 61) < 0.5 ? 'cypress' : 'cone';
    if (tr.r < 1.7 && rand(tr.p, 63) < 0.22) return 'bush';
    const u = rand(tr.p, 1);
    return u < 0.4 ? 'trefoil' : u < 0.62 ? 'round' : u < 0.72 ? 'hex' : u < 0.82 ? 'bell' : u < 0.9 ? 'cone' : 'shield';
  };
  // each form in each teal once in the drawing's defs, at a radius of one, placed at each tree's size; one for each of
  // the crowns' sizes, so the lines in a wide crown are no heavier than those in a small one (some 0.09 m)
  // (a paper tree: in the ground's cream with the figures' line round it, as the references leave a few of theirs)
  const flatStamp = (form: FlatForm, tone: string, r: number, paper = false) => {
    const size = CROWN_SIZES.find((sz) => r < sz.upTo)!;
    const key = `flat|${form}|${paper ? 'paper' : tone}|${size.r}`;
    let sid = stamps.get(key);
    if (!sid) {
      sid = `axo-${id}-f${stamps.size}`;
      stamps.set(key, sid);
      // (its box, its lines in: a paper tree's rim twice as wide)
      const e = flatExtent(form), lw = (paper ? 0.06 : 0.045) / size.r;
      stampBox.set(sid, { x: -e.half - lw, y: -e.up - lw, w: 2 * (e.half + lw), h: e.up + e.down + 2 * lw });
      stampDefs.push(paper ? flatCrownSvg(sid, form, FLAT_LINE.fill, look.line?.line ?? FLAT_LINE.line, 0.06 / size.r, look.line?.line ?? FLAT_LINE.line) : flatCrownSvg(sid, form, tone, shade(tone, 0.72), 0.09 / size.r));
    }
    return sid;
  };
  const parkRings = scene.lots.filter((lot) => lot.park).flatMap((lot) => lot.rings);
  const flatTreeSvg = (tr: { p: XY; r: number }) => {
    const form = flatFormOf(tr);
    // the shields, and half the cypresses and the bushes, in the lighter teal; about one tree in fourteen left in paper
    const paper = form !== 'bush' && form !== 'shield' && rand(tr.p, 67) < 0.07;
    const tone = form === 'shield' || ((form === 'cypress' || form === 'bush') && rand(tr.p, 69) < 0.5) ? FLAT_TEAL.light : greenOf(tr.p);
    const [bx, by] = P(tr.p, 0), R = form === 'bush' ? Math.max(1.1, tr.r) : tr.r, sid = flatStamp(form, tone, R, paper);
    // the bar on the ground at its foot: the figures' pale orange on the paper, a thin cut of the tree's teal on a park's green
    const half = Math.max(0.6, R * 0.62), onGrass = parkRings.some((rg) => inRing(tr.p, rg));
    const bar = `<rect data-tree-bar x="${(bx - half).toFixed(2)}" y="${(by - 0.14).toFixed(2)}" width="${(2 * half).toFixed(2)}" height="0.28" rx="0.14" ${onGrass ? `fill="${tone}" fill-opacity="0.3"` : `fill="${FLAT_LINE.ground}"`}/>`;
    if (form === 'bush') return `<use href="#${sid}" transform="translate(${bx.toFixed(2)},${(by - flatBottom(form) * R).toFixed(2)}) scale(${R.toFixed(3)})"/>`;
    const [cx, cy] = P(tr.p, crownCentre(tr));
    return bar + `<line x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy + (flatBottom(form) - 0.04) * R).toFixed(2)}" stroke="${paper ? look.line?.line ?? FLAT_LINE.line : shade(tone, 0.72)}" stroke-width="${paper ? 0.07 : 0.12}" stroke-linecap="round"/>` +
      `<use href="#${sid}" transform="translate(${cx.toFixed(2)},${cy.toFixed(2)}) scale(${R.toFixed(3)})"/>`;
  };
  // Kingfisher's trees in line (KF_TREES): each a kind by its place, white inside in a green line, on a short trunk, as
  // large as its ring would be. A palm only on a street's verge, within KF_TREES.verge metres of a carriageway, away
  // from the site; a conifer only off the verges.
  const nearStreet = (p: XY) => cw.polygons.some((rings) => rings.some((rg) => rg.some((a, i) => segDist(p, a, rg[(i + 1) % rg.length]) <= KF_TREES.verge)));
  type KfKind = 'broadleaf' | 'columnar' | 'conifer' | 'palm';
  // (a palm, a conifer or a columnar tree only where its foot is seen: behind a building of the town, or behind the
  // site, it shows only its fronds or its point over that roof, and is read as growing on it (Lidcombe's palm on a
  // roof's corner on its floors pages, a conifer's point on a roof's back edge); there it is a broadleaf, a crown read
  // as a tree behind. Seen past the town and the site alone, not past what a path builds, so a tree is the same kind
  // on every page drawn from the same side; the order of what stands (occlusion.ts) still sets it behind what stands
  // in front of it, whatever its kind. A building of z metres hides the ground t metres behind it where z >= t tan E.)
  const tanE = sinE / cosE;
  const solids = scene.neighbours.flatMap((nb) => {
    const rs = nb.rings.filter((rg) => rg.length >= 3);
    if (!rs.length) return [];
    const xs = rs.flatMap((rg) => rg.map((p) => p.x)), ys = rs.flatMap((rg) => rg.map((p) => p.y));
    return [{ rings: rs, z: nb.heightM && nb.heightM > 0 ? nb.heightM : 6.2, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }];
  });
  const behindM = Math.max(KF_TREES.behindSiteM, ...solids.map((sd) => sd.z / tanE));
  const footSeen = (p: XY): boolean => {
    const e = { x: p.x - d.x * behindM, y: p.y - d.y * behindM };
    const near = solids.filter((sd) => sd.x1 >= Math.min(p.x, e.x) && sd.x0 <= Math.max(p.x, e.x) && sd.y1 >= Math.min(p.y, e.y) && sd.y0 <= Math.max(p.y, e.y));
    for (let t = 0.4; t <= behindM; t += 0.4) {
      const q = { x: p.x - d.x * t, y: p.y - d.y * t };
      if (t <= KF_TREES.behindSiteM && inRing(q, ring)) return false;
      if (near.some((sd) => sd.z >= t * tanE && sd.rings.some((rg) => inRing(q, rg)))) return false;
    }
    return true;
  };
  // (each tree's kind read once: its picture and its card in the order are drawn by the same kind)
  const kinds = new Map<string, KfKind>();
  const kfKindOf = (tr: { p: XY; r: number }): KfKind => {
    const key = `${tr.p.x},${tr.p.y},${tr.r}`, known = kinds.get(key);
    if (known) return known;
    const S = KF_TREES.share, u = rand(tr.p, 131), verge = nearStreet(tr.p);
    const kind: KfKind = verge && rand(tr.p, 133) < S.palm && !inRing(tr.p, ring) && Math.min(...ring.map((a, i) => segDist(tr.p, a, ring[(i + 1) % ring.length]))) > KF_TREES.palmOffSiteM ? 'palm'
      : u < S.conifer && !verge ? 'conifer' : u < S.conifer + S.columnar && tr.r <= KF_TREES.columnarUpTo ? 'columnar' : 'broadleaf';
    const seen = kind === 'broadleaf' || footSeen(tr.p) ? kind : 'broadleaf';
    kinds.set(key, seen);
    return seen;
  };
  // (a tree's picture written lean, as a town draws thousands of them, about half its drawing's bytes: each number to
  // two places with its trailing zeros left off, the same value; a trunk, straight up on paper, a path from its foot
  // up (M x,y V y) where it was a line with both its ends written in full. The same picture, point for point)
  const kfTreeSvg = (tr: { p: XY; r: number }): string => {
    const R = Math.max(KF_TREE.min, Math.min(KF_TREE.max, tr.r * KF_TREE.k)), kind = kfKindOf(tr), f2 = (v: number) => String(+v.toFixed(2));
    const G = KF_TREES.greens, green = kind === 'conifer' ? G[rand(tr.p, 137) < 0.6 ? 2 : 0] : kind === 'palm' ? G[rand(tr.p, 137) < 0.6 ? 3 : 0] : G[Math.floor(rand(tr.p, 137) * G.length)];
    const [bx, by] = P(tr.p, 0), line = PWC(KF_MM.tree, R * 0.12), fine = PWC(KF_MM.tree * KF_TREES.limb, R * 0.08);
    const trunk = (x2: number, y2: number, w = PWC(KF_MM.stem, R * 0.3)) => `<path data-tree="${kind}" d="M${f2(bx)},${f2(by)}${f2(x2) === f2(bx) ? `V${f2(y2)}` : `L${f2(x2)},${f2(y2)}`}" fill="none" stroke="${green}" stroke-width="${w}"/>`;
    const crown = (d: string, inner = '') => `<path data-crown="${kind}" d="${d}" fill="#ffffff" stroke="${green}" stroke-width="${line}" stroke-linejoin="round"/>` +
      (inner ? `<path d="${inner}" fill="none" stroke="${green}" stroke-width="${fine}" stroke-linecap="round" stroke-linejoin="round"/>` : '');
    if (kind === 'palm') {
      // a palm: a tall thin trunk leaning a little, its fronds spread from its head, two drooping
      const lean = (rand(tr.p, 139) - 0.5) * 0.7 * R, [hx0, hy] = P(tr.p, KF_TREE.stem + 2.1 * R), hx = hx0 + lean;
      const fronds = [-172, -138, -108, -74, -42, -8, 24, 156].map((deg, i) => {
        const a = ((deg + (rand(tr.p, 141 + i) - 0.5) * 14) * Math.PI) / 180, L = R * (1.05 + rand(tr.p, 151 + i) * 0.3), c = Math.cos(a), s = Math.sin(a);
        const tip = [hx + c * L, hy + s * L + Math.abs(c) * 0.32 * R], mid = [hx + c * L * 0.5, hy + s * L * 0.5 - 0.32 * R], n = [-s * 0.16 * R, c * 0.16 * R];
        return `M${f2(hx)},${f2(hy)}Q${f2(mid[0] + n[0])},${f2(mid[1] + n[1])} ${f2(tip[0])},${f2(tip[1])}Q${f2(mid[0] - n[0])},${f2(mid[1] - n[1])} ${f2(hx)},${f2(hy)}Z`;
      });
      return `<path data-tree="palm" d="M${f2(bx)},${f2(by)}Q${f2(bx + lean * 0.15)},${f2((by + hy) / 2)} ${f2(hx)},${f2(hy)}" fill="none" stroke="${green}" stroke-width="${PWC(KF_MM.stem * 0.7, R * 0.2)}" stroke-linecap="round"/>` + crown(fronds.join(''));
    }
    if (kind === 'conifer') {
      // a conifer in three tiers, from near the ground to its point
      const [tx, ty] = P(tr.p, 0.8), up = (k: number) => ty - k * R, w = [0.42, 0.64, 0.88].map((v) => v * R * (0.9 + 0.2 * rand(tr.p, 143)));
      const right = [[tx + w[0], up(1.55)], [tx + w[0] * 0.5, up(1.55)], [tx + w[1], up(0.76)], [tx + w[1] * 0.55, up(0.76)], [tx + w[2], up(-0.05)]];
      const pts = [[tx, up(2.55)], ...right, ...right.reverse().map(([x, y]) => [2 * tx - x, y])];
      return trunk(tx, up(0)) + crown(`M${pts.map(([x, y]) => `${f2(x)},${f2(y)}`).join('L')}Z`, `M${f2(tx)},${f2(up(0.1))}L${f2(tx)},${f2(up(1.9))}`);
    }
    if (kind === 'columnar') {
      // a columnar tree: narrow and upright, a pointed oval, its midrib and a fold of it drawn
      const [tx, ty] = P(tr.p, KF_TREE.stem * 0.8), hw = R * 0.5, top = ty - 2.35 * R, bot = ty + 0.05 * R;
      return trunk(tx, bot) + crown(`M${f2(tx)},${f2(bot)}C${f2(tx - hw * 1.35)},${f2(ty - 0.25 * R)} ${f2(tx - hw * 1.15)},${f2(ty - 1.75 * R)} ${f2(tx)},${f2(top)}C${f2(tx + hw * 1.15)},${f2(ty - 1.75 * R)} ${f2(tx + hw * 1.35)},${f2(ty - 0.25 * R)} ${f2(tx)},${f2(bot)}Z`,
        `M${f2(tx)},${f2(ty - 0.15 * R)}L${f2(tx)},${f2(ty - 1.75 * R)}M${f2(tx - hw * 0.55)},${f2(ty - 1.05 * R)}L${f2(tx)},${f2(ty - 0.72 * R)}L${f2(tx + hw * 0.55)},${f2(ty - 1.05 * R)}`);
    }
    // a broadleaf: a soft scalloped round, as large as the ring, a few limbs drawn up into it from its trunk
    const [cx, cy] = P(tr.p, KF_TREE.stem + R), n = 7 + Math.floor(rand(tr.p, 145) * 3), turn0 = rand(tr.p, 147) * Math.PI * 2;
    const at = (a: number, r: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.96];
    let d = '';
    for (let i = 0; i <= n; i++) {
      const a = turn0 + (i * 2 * Math.PI) / n, [x, y] = at(a, R * 0.9);
      if (i === 0) { d += `M${f2(x)},${f2(y)}`; continue; }
      const [qx, qy] = at(a - Math.PI / n, R * 1.17);
      d += `Q${f2(qx)},${f2(qy)} ${f2(x)},${f2(y)}`;
    }
    const foot = cy + 0.86 * R, fork = cy + (0.12 + 0.2 * rand(tr.p, 149)) * R, sway = (rand(tr.p, 153) - 0.5) * 0.3 * R;
    const limbs = `M${f2(cx)},${f2(foot)}L${f2(cx + sway * 0.4)},${f2(fork)}L${f2(cx - 0.44 * R + sway)},${f2(cy - 0.34 * R)}M${f2(cx + sway * 0.4)},${f2(fork)}L${f2(cx + 0.4 * R + sway)},${f2(cy - 0.24 * R)}M${f2(cx + sway * 0.4 + 0.02 * R)},${f2(fork - 0.28 * R)}L${f2(cx + 0.06 * R + sway)},${f2(cy - 0.56 * R)}`;
    return trunk(cx, foot) + crown(`${d}Z`, limbs);
  };
  const treeSvg = (tr: { p: XY; r: number }) => {
    if (look.crown === 'flat') return flatTreeSvg(tr);
    const zc = crownCentre(tr);
    const [cx, cy] = P(tr.p, zc), [bx, by] = P(tr.p, 0);
    if (look.crown === 'disc') {
      // (Kingfisher's line model: a green ring, white inside, on a short heavy stem; the ring smaller than the crown
      // read off the aerial, a sign for a tree, so a leafy street does not hide the town behind its rings)
      if (kf && variedTrees) return kfTreeSvg(tr);
      if (kf) {
        const R = Math.max(KF_TREE.min, Math.min(KF_TREE.max, tr.r * KF_TREE.k)), [rx, ry] = P(tr.p, KF_TREE.stem + R);
        return `<line data-tree x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${rx.toFixed(2)}" y2="${(ry + R).toFixed(2)}" stroke="${KF_LINE.tree}" stroke-width="${PWC(KF_MM.stem, R * 0.3)}"/>` +
          `<circle cx="${rx.toFixed(2)}" cy="${ry.toFixed(2)}" r="${R.toFixed(2)}" fill="#ffffff" stroke="${KF_LINE.tree}" stroke-width="${PWC(KF_MM.tree, R * 0.12)}"/>`;
      }
      return `<line x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${cx.toFixed(2)}" y2="${cy.toFixed(2)}" stroke="${M.trunk}" stroke-width="0.25"/>` +
        (monoEnt ? `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${tr.r.toFixed(2)}" fill="${T?.tree ?? '#ffffff'}" stroke="${T?.treeEdge ?? G.edge}" stroke-width="0.1"/>`
          : `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${tr.r.toFixed(2)}" fill="${M.tree}"/>` +
          `<circle cx="${(cx - 0.22 * tr.r).toFixed(2)}" cy="${(cy - 0.2 * tr.r).toFixed(2)}" r="${(0.66 * tr.r).toFixed(2)}" fill="${M.treeLight}"/>`);
    }
    const R = tr.r, tall = columnar(tr);
    if (look.crown !== 'canopy') {
      const sid = stampOf(tall ? 'columnar' : look.crown as CrownKind, Math.floor(rand(tr.p, 1) * CROWN_VARIANTS), greenOf(tr.p), R);
      return `<line x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy + R * 0.5).toFixed(2)}" stroke="#7d6c5a" stroke-width="0.3" stroke-linecap="round"/>` +
        `<use href="#${sid}" transform="translate(${cx.toFixed(2)},${cy.toFixed(2)}) scale(${R.toFixed(3)})"/>`;
    }
    // a canopy: its stems from the ground to under its crown, in the wood's terracotta, and the crown over them
    const h = habitOf(tr), sid = stampOf('canopy', h.variant, greenOf(tr.p), R);
    const under = cy + R * h.stretch * canopyBottom(h.variant), into = under - R * h.stretch * 0.22;
    const stem = (x1: number, y1: number, x2: number, y2: number, w: number) =>
      `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${WOOD}" stroke-width="${heron ? (w * 0.4).toFixed(3) : w}" stroke-linecap="round"/>`;
    let wood: string;
    if (h.stems === 'fork') {
      // one trunk forking low, its two limbs leaning out into the crown
      const fy = by + (under - by) * (0.35 + 0.25 * rand(tr.p, 49)), lean = (rand(tr.p, 51) - 0.5) * 0.3 * R;
      wood = stem(bx, by, cx + lean * 0.3, fy, 0.24) + stem(cx + lean * 0.3, fy, cx - 0.32 * R + lean, into, 0.17) + stem(cx + lean * 0.3, fy, cx + 0.3 * R + lean, into, 0.17);
    } else if (h.stems === 'multi') {
      // two or three stems from one foot, spreading into the crown
      const n = 2 + Math.floor(rand(tr.p, 53) * 2);
      wood = Array.from({ length: n }, (_, i) => { const t = n === 1 ? 0 : -1 + (2 * i) / (n - 1); return stem(bx + t * 0.12, by, cx + t * 0.34 * R, into, 0.15); }).join('');
    } else wood = stem(bx, by, cx, under, 0.2);
    return wood + `<use href="#${sid}" transform="translate(${cx.toFixed(2)},${cy.toFixed(2)}) scale(${R.toFixed(3)},${(R * h.stretch).toFixed(3)})"/>`;
  };
  // A tree's card for the order of what stands (occlusion.ts): at its foot, as wide and as tall on paper as it is
  // drawn, every kind its own, its lines in; `below`, what of it lies under its foot on paper (a flat tree's bar, a
  // trunk's round end); `reach`, its crown's radius. (A palm's fronds spread 1.7 of its crown's radius from its head,
  // a columnar tree's half of it: one box for every tree stood a palm's fronds over a roof beside it, and a columnar
  // tree's empty corners over what stood behind it.) `crown`, how high over its foot on paper its crown begins, and
  // `stem`, how far either side of its middle its trunk (and its lean, a canopy's limbs) is drawn under it: under its
  // crown the card is empty but for its trunk, and a wall or a roof there decides nothing of how the crown is cut.
  // Every look its own, its lines in; a trunk's band never narrower than its line is drawn (`ink`). The drawing's
  // units; `k` its millimetres to one.
  const treeCard = (tr: { p: XY; r: number }, k: number): Card => {
    const card = (half: number, top: number, below: number, reach: number, crown?: number, stem?: number): Card => ({ p: tr.p, half, top, below, reach, ...(crown != null ? { crown, stem } : {}) });
    // (a trunk's band: what the crown's body says it strays (a palm's lean, a canopy's limbs), else a little of the
    // card's width; never narrower than the trunk's line, half its width and a hair, nor wider than the crown)
    const stemOf = (crownHalf: number, cardHalf: number, ink: number, trunk?: number) => Math.min(crownHalf, Math.max(trunk ?? Math.max(0.05, cardHalf * 0.06), ink + 0.01));
    if (look.crown === 'flat') {
      const form = flatFormOf(tr), R = form === 'bush' ? Math.max(1.1, tr.r) : tr.r, e = flatExtent(form), lw = (0.09 / CROWN_SIZES.find((sz) => R < sz.upTo)!.r) * R;
      if (form === 'bush') return card(e.half * R + lw, (flatBottom(form) + e.up) * R + lw, Math.max(0, (e.down - flatBottom(form)) * R) + lw, R);
      // (its bar on the ground, 0.28 m deep on paper, and its trunk's round end; its crown from as far under its middle
      // as the form reaches, its trunk's line 0.12 wide (a paper tree's 0.07))
      const half = Math.max(Math.max(0.6, R * 0.62), e.half * R + lw);
      return card(half, crownCentre(tr) * cosE + e.up * R + lw, 0.14, R, crownCentre(tr) * cosE - e.down * R - lw, stemOf(e.half * R, half, 0.06));
    }
    if (look.crown === 'disc') {
      // (a disc on a trunk 0.25 wide)
      if (!kf) return card(tr.r + 0.06, crownCentre(tr) * cosE + tr.r + 0.06, 0, tr.r, crownCentre(tr) * cosE - tr.r - 0.06, stemOf(tr.r, tr.r + 0.06, 0.125));
      // (Kingfisher's line trees: KF_TREE's radius, the crown's line min(KF_MM.tree on paper, 0.12 of it) wide)
      // (`crown`, how high over its foot its crown begins, under it only its trunk, `stem` either side of its middle:
      // kfTreeSvg's shapes, their lines in)
      const R = Math.max(KF_TREE.min, Math.min(KF_TREE.max, tr.r * KF_TREE.k)), S = KF_TREE.stem, lw = Math.min(KF_MM.tree / k, R * 0.12) / 2 + 0.01, sw = Math.min(KF_MM.stem / k, R * 0.3) / 2 + 0.01;
      if (!variedTrees) return card(R + lw, (S + R) * cosE + R + lw, 0, R, (S + R) * cosE - R - lw, sw);
      const kind = kfKindOf(tr);
      // (a palm's head 2.1 of its radius over its stem, its fronds to 1.72 of it across and 1.33 up, 0.97 down; its
      // trunk's round end under its foot)
      // (a palm's trunk leans up to 0.35 of its radius at its head)
      if (kind === 'palm') return card(1.72 * R + lw, (S + 2.1 * R) * cosE + 1.33 * R + lw, Math.max(Math.min(KF_MM.stem * 0.7 / k, R * 0.2) / 2, 0.97 * R + lw - (S + 2.1 * R) * cosE), R, (S + 2.1 * R) * cosE - 0.97 * R - lw, 0.35 * R + Math.min(KF_MM.stem * 0.7 / k, R * 0.2) / 2 + 0.01);
      if (kind === 'conifer') return card(0.97 * R + lw, 0.8 * cosE + 2.55 * R + lw, 0, R, 0.8 * cosE - 0.05 * R - lw, sw);
      if (kind === 'columnar') return card(0.5 * R + lw, S * 0.8 * cosE + 2.35 * R + lw, 0, R, S * 0.8 * cosE - 0.05 * R - lw, sw);
      return card(1.01 * R + lw, (S + R) * cosE + 0.97 * R + lw, 0, R, (S + R) * cosE - 0.97 * R - lw, sw);
    }
    // (a crown's picture, its box at the tree's size; a canopy's stems from the foot, their round ends under it)
    const R = tr.r, h = look.crown === 'canopy' ? habitOf(tr) : null;
    const sid = h ? stampOf('canopy', h.variant, greenOf(tr.p), R) : stampOf(columnar(tr) ? 'columnar' : look.crown as CrownKind, Math.floor(rand(tr.p, 1) * CROWN_VARIANTS), greenOf(tr.p), R);
    const b = stampBox.get(sid)!, sy = h ? R * h.stretch : R, bodyHalf = Math.max(Math.abs(b.x), Math.abs(b.x + b.w)) * R, half = Math.max(bodyHalf, 0.47 * R + 0.12, 0.3) + 0.02;
    // (its crown from the foot of its picture's box; a cloud's or a columnar crown's trunk 0.3 wide, a canopy's limbs
    // leaning out to half its radius and their lines)
    return card(half, crownCentre(tr) * cosE - b.y * sy + 0.02, 0.15, R, crownCentre(tr) * cosE - (b.y + b.h) * sy - 0.02, h ? stemOf(bodyHalf, half, 0.5 * R + 0.12, 0.35 * R) : stemOf(bodyHalf, half, 0.15));
  };
  // Traffic (placeTraffic): each vehicle a few blocks along its length, in stacks one behind the other, each stack a
  // column of blocks bottom to top, drawn far to near. A car, a body with a cabin, in the families' solid colours in
  // turn; a delivery van, white mostly, its box behind a cab with a windscreen and a bonnet; a rigid truck, a pale box
  // on its chassis behind a cab in the cars' colours; an articulated truck, its trailer behind a prime mover with a
  // bonnet, as the long-nosed ones on Australian roads; a bus, a skirt in the blue family under a band of glass and a
  // white roof.
  // Kingfisher's traffic as an illustrator's isometric vehicles: whites, greys, a yellow and an orange, the glass dark,
  // the town's one thin contour round each
  const kfCars = !monoEnt && deckLook().id === 'kingfisher';
  // Flamingo's traffic in line alone, as its people are: the same drawn vehicles, every part in the paper's cream with
  // the one thin line round it, the windows and the wheels in outline, a pale warm patch on the road under each
  const LF = monoEnt ? undefined : look.line;
  const drawnCars = kfCars || !!LF;
  // in Kingfisher's own colours: mostly warm whites and light greys, its terracotta, mint, pale blue, a cut of its deep
  // blue and its deep terracotta among them; the glass a dark slate of its blue; edged with the town's one contour
  const CAR_INKS = monoEnt ? [T?.body ?? '#ffffff'] : LF ? [LF.fill] : deckLook().id === 'heron' ? ['#f2f2f2', '#bdbdbd', '#8c8c8c', '#e2e2e2', '#5e5e5e'] : kfCars
    ? ['#f5f3ef', INK.red.solid, '#d9d6d1', INK.green.solid, '#f5f3ef', INK.blue.solid, tint(INK.blue.deep, 0.25), '#d9d6d1', INK.red.deep]
    : [vivid(INK.red.solid, 0.55, 0.45), vivid(INK.blue.solid, 0.5, 0.42), vivid(INK.orange.solid, 0.7, 0.5), '#f4f4f0'];
  const WHITE = monoEnt ? T?.body ?? '#ffffff' : LF ? LF.fill : kfCars ? '#f5f3ef' : '#f4f4f0', GLASS = monoEnt ? G.glass : LF ? LF.fill : kfCars ? shade(INK.blue.deep, 0.62) : tint(INK.blue.solid, 0.78);
  const PALE = monoEnt ? T?.body ?? '#ffffff' : LF ? LF.fill : kfCars ? '#ece9e3' : '#e6e5df', CHASSIS = monoEnt ? G.chassis : LF ? LF.fill : kfCars ? '#6e7380' : '#4a4a4a';
  const VAN_INKS = [WHITE, WHITE, CAR_INKS[2 % CAR_INKS.length], WHITE, CAR_INKS[1 % CAR_INKS.length]];
  type Block = { s0: number; s1: number; hw: number; z0: number; z1: number; fill: string };
  const block = (s0: number, s1: number, hw: number, z0: number, z1: number, fill: string): Block => ({ s0, s1, hw, z0, z1, fill });
  // a cab: its doors, its windscreen and side glass, its roof
  const cab = (s0: number, s1: number, hw: number, z0: number, zg: number, zr: number, z1: number, ink: string) =>
    [block(s0, s1, hw, z0, zg, ink), block(s0, s1, hw, zg, zr, GLASS), block(s0, s1, hw, zr, z1, ink)];
  const inkTurn: Record<VehicleKind, number> = { car: 0, van: 0, truck: 0, semi: 0, bus: 0 };
  const stacksOf = (kind: VehicleKind): Block[][] => {
    const i = inkTurn[kind]++;
    const ink = kind === 'van' ? VAN_INKS[i % VAN_INKS.length] : CAR_INKS[i % CAR_INKS.length];
    switch (kind) {
      case 'car': return [[block(-2.2, 2.2, 0.9, 0.25, 1.3, ink), block(-1.35, 0.85, 0.8, 1.3, 1.95, GLASS)]];
      case 'van': return [[block(-2.95, 1.25, 1.0, 0.35, 2.55, ink)], cab(1.25, 2.2, 1.0, 0.35, 1.3, 2.25, 2.5, ink), [block(2.2, 2.95, 0.98, 0.35, 1.15, ink)]];
      case 'truck': return [[block(-4.3, 2.15, 1.0, 0.45, 1.0, CHASSIS), block(-4.3, 2.15, 1.25, 1.0, 3.6, PALE)], cab(2.3, 4.3, 1.22, 0.45, 1.75, 2.65, 3.0, ink)];
      case 'semi': return [[block(-8.25, 5.0, 1.0, 0.5, 1.2, CHASSIS), block(-8.25, 5.0, 1.25, 1.2, 4.1, PALE)], [block(5.0, 5.6, 1.0, 0.5, 1.1, CHASSIS)],
        cab(5.6, 7.3, 1.25, 0.5, 2.0, 2.8, 3.4, ink), [block(7.3, 8.25, 1.1, 0.5, 1.85, ink)]];
      case 'bus': return [[block(-6.25, 6.25, 1.25, 0.35, 1.3, CAR_INKS[1 % CAR_INKS.length]), block(-6.25, 6.25, 1.25, 1.3, 2.6, GLASS), block(-6.25, 6.25, 1.25, 2.6, 3.15, WHITE)]];
    }
  };
  const vehicleSvg = (v: Vehicle, stacks: Block[][], pen?: string): string => {
    const along = v.u.x * d.x + v.u.y * d.y;   // how much farther each metre forward stands
    const at = (b: Block): Prism => ({ rings: [corners({ ...v, c: { x: v.c.x + v.u.x * (b.s0 + b.s1) / 2, y: v.c.y + v.u.y * (b.s0 + b.s1) / 2 }, half: (b.s1 - b.s0) / 2, hw: b.hw })], z0: b.z0, z1: b.z1, fill: pen ? tint(pen, 0.14) : b.fill, edge: pen ?? (monoEnt ? G.edge : kfCars ? shade(b.fill, 0.74) : '#3a3a3a'), edgeW: pen ? 0.09 : line ? 0.07 : kfCars ? 0.05 : 0.1, ...(!pen && monoEnt && T?.shade ? { shadeInk: T.shade } : {}) });
    const order = [...stacks].sort((p, q) => (q[0].s0 + q[0].s1) * along - (p[0].s0 + p[0].s1) * along);
    return `<g data-vehicle="${v.kind}">${order.map((st) => st.map((b) => prismSvg(at(b))).join('')).join('')}</g>`;
  };
  // Kingfisher's vehicles as an illustrator's isometric ones: each part a side profile (s along its length, the front
  // forward; z up; counter-clockwise) carried across its width, only the faces turned to the camera drawn, far first, the
  // side last; the glass dark (a profile edge's face, and windows on the side); wheels on the near side, a hub in each.
  type Solid = { prof: [number, number][]; hw: number; fill: string; glass?: number[]; windows?: [number, number][][]; wheels?: { s: number; r: number }[]; panes?: number };
  const solidsOf = (kind: VehicleKind, ink: string): Solid[] => {
    switch (kind) {
      case 'car': return [{ prof: [[-2.2, 0.32], [2.2, 0.32], [2.2, 0.8], [1.2, 0.94], [0.5, 1.42], [-1.2, 1.42], [-1.95, 1.0], [-2.2, 0.92]], hw: 0.88, fill: ink, glass: [3, 5],
        windows: [[[1.08, 1.0], [0.55, 1.35], [-0.28, 1.35], [-0.28, 1.0]], [[-0.4, 1.0], [-0.4, 1.35], [-1.12, 1.35], [-1.7, 1.02]]], wheels: [{ s: 1.42, r: 0.33 }, { s: -1.42, r: 0.33 }] }];
      case 'van': return [{ prof: [[-2.95, 0.36], [2.95, 0.36], [2.95, 1.08], [2.45, 1.28], [1.75, 2.36], [-2.95, 2.42]], hw: 1.0, fill: ink, glass: [3],
        windows: [[[2.22, 1.4], [1.78, 2.2], [1.05, 2.2], [1.05, 1.4]]], wheels: [{ s: 2.0, r: 0.36 }, { s: -2.0, r: 0.36 }] }];
      case 'truck': return [
        { prof: [[-4.3, 0.45], [2.15, 0.45], [2.15, 1.0], [-4.3, 1.0]], hw: 0.95, fill: CHASSIS, wheels: [{ s: -3.2, r: 0.48 }, { s: -2.15, r: 0.48 }] },
        { prof: [[-4.3, 1.0], [2.15, 1.0], [2.15, 3.6], [-4.3, 3.6]], hw: 1.25, fill: PALE },
        { prof: [[2.3, 0.45], [4.3, 0.45], [4.3, 1.65], [4.12, 2.75], [3.7, 3.0], [2.3, 3.0]], hw: 1.22, fill: ink, glass: [2],
          windows: [[[3.98, 1.85], [3.86, 2.68], [3.0, 2.68], [3.0, 1.85]]], wheels: [{ s: 3.45, r: 0.48 }] }];
      case 'semi': return [
        { prof: [[-8.25, 0.5], [5.0, 0.5], [5.0, 1.2], [-8.25, 1.2]], hw: 0.95, fill: CHASSIS, wheels: [{ s: -7.2, r: 0.5 }, { s: -6.1, r: 0.5 }, { s: -5.0, r: 0.5 }] },
        { prof: [[-8.25, 1.2], [5.0, 1.2], [5.0, 4.1], [-8.25, 4.1]], hw: 1.25, fill: PALE },
        { prof: [[5.1, 0.5], [8.25, 0.5], [8.25, 1.75], [7.35, 1.95], [7.0, 3.3], [5.1, 3.3]], hw: 1.25, fill: ink, glass: [3],
          windows: [[[6.88, 2.1], [6.66, 3.12], [5.9, 3.12], [5.9, 2.1]]], wheels: [{ s: 5.65, r: 0.5 }, { s: 7.6, r: 0.5 }] }];
      case 'bus': return [{ prof: [[-6.25, 0.35], [6.25, 0.35], [6.25, 2.9], [6.05, 3.15], [-6.25, 3.15]], hw: 1.25, fill: WHITE, glass: [],
        windows: [[[6.12, 1.3], [6.12, 2.72], [-6.1, 2.72], [-6.1, 1.3]]], panes: 1.4, wheels: [{ s: 4.4, r: 0.48 }, { s: -4.4, r: 0.48 }] }];
    }
  };
  const viewDown = Math.sin(elev), viewAlong = Math.cos(elev);
  const solidSvg = (v: Vehicle, so: Solid): string => {
    const pt = (sx: number, side: number, z: number) => P({ x: v.c.x + v.u.x * sx + v.n.x * side, y: v.c.y + v.u.y * sx + v.n.y * side }, z);
    const along = v.u.x * d.x + v.u.y * d.y;
    const edge = LF ? LF.line : CONTOUR, pen = LF ? 0.07 : 0.05, out: string[] = [];
    // (in line alone: no shade on a face, the cream as it is)
    const tone = (fill: string, lit: number) => (LF ? fill : shade(fill, lit));
    const lightOf = (hx: number, hy: number, nz: number) => 0.9 + 0.1 * Math.max(0, hx * light.x + hy * light.y) + 0.22 * Math.max(0, nz);
    // the faces across the width, one to each edge of the profile that faces the camera, far first
    const faces: { key: number; svg: string }[] = [];
    so.prof.forEach(([s0, z0], i) => {
      const [s1, z1] = so.prof[(i + 1) % so.prof.length], ds = s1 - s0, dz = z1 - z0, l = Math.hypot(ds, dz) || 1;
      const ns = dz / l, nz = -ds / l;   // outward, the profile counter-clockwise
      if (ns * along * viewAlong - nz * viewDown >= 0) return;
      const fill = so.glass?.includes(i) ? GLASS : tone(so.fill, lightOf(v.u.x * ns, v.u.y * ns, nz));
      const quad = poly([pt(s0, so.hw, z0), pt(s1, so.hw, z1), pt(s1, -so.hw, z1), pt(s0, -so.hw, z0)]);
      faces.push({ key: ((s0 + s1) / 2) * along - ((z0 + z1) / 2) * 0.001, svg: `<path d="${quad}" fill="${fill}" stroke="${edge}" stroke-width="${pen}" stroke-linejoin="round"/>` });
    });
    faces.sort((a, b) => b.key - a.key);
    out.push(...faces.map((f) => f.svg));
    // the side turned to the camera, its windows, its wheels
    const side = v.n.x * d.x + v.n.y * d.y < 0 ? so.hw : -so.hw, sn = Math.sign(side);
    out.push(`<path d="${poly(so.prof.map(([sx, z]) => pt(sx, side, z)))}" fill="${tone(so.fill, lightOf(v.n.x * sn, v.n.y * sn, 0))}" stroke="${edge}" stroke-width="${pen}" stroke-linejoin="round"/>`);
    for (const w of so.windows ?? []) out.push(`<path d="${poly(w.map(([sx, z]) => pt(sx, side * 1.002, z)))}" fill="${GLASS}"${LF ? ` stroke="${edge}" stroke-width="0.05" stroke-linejoin="round"` : ''}/>`);
    if (so.panes && so.windows?.length) {
      const [[a0], , [a1]] = so.windows[0], zs = so.windows[0].map(([, z]) => z), zlo = Math.min(...zs), zhi = Math.max(...zs);
      for (let sx = Math.min(a0, a1) + so.panes; sx < Math.max(a0, a1) - 0.3; sx += so.panes) {
        const [x1, y1] = pt(sx, side * 1.003, zlo), [x2, y2] = pt(sx, side * 1.003, zhi);
        out.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${LF ? edge : so.fill}" stroke-width="${LF ? 0.05 : 0.12}"/>`);
      }
    }
    for (const w of so.wheels ?? []) {
      const ring = (r: number) => Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return pt(w.s + Math.cos(a) * r, side * 1.01, w.r + Math.sin(a) * r); });
      out.push(LF ? `<path d="${poly(ring(w.r))}" fill="${LF.fill}" stroke="${edge}" stroke-width="0.06"/><path d="${poly(ring(w.r * 0.4))}" fill="none" stroke="${edge}" stroke-width="0.04"/>`
        : `<path d="${poly(ring(w.r))}" fill="#363940"/><path d="${poly(ring(w.r * 0.42))}" fill="#b7b9be"/>`);
    }
    return out.join('');
  };
  // (where a vehicle drawn as its solids paints on the paper, as solidSvg draws it: each solid's faces across its width,
  // its two sides, its wheels on the side turned to the camera; within its blocks' box, which is larger)
  const vehicleShape = (v: Vehicle, solids: Solid[]): [number, number][][] => solids.flatMap((so) => {
    const pt = (sx: number, side: number, z: number) => P({ x: v.c.x + v.u.x * sx + v.n.x * side, y: v.c.y + v.u.y * sx + v.n.y * side }, z);
    const side = v.n.x * d.x + v.n.y * d.y < 0 ? so.hw : -so.hw;
    return [
      ...so.prof.map(([s0, z0], i) => { const [s1, z1] = so.prof[(i + 1) % so.prof.length]; return [pt(s0, so.hw, z0), pt(s1, so.hw, z1), pt(s1, -so.hw, z1), pt(s0, -so.hw, z0)]; }),
      so.prof.map(([sx, z]) => pt(sx, so.hw, z)), so.prof.map(([sx, z]) => pt(sx, -so.hw, z)),
      ...(so.wheels ?? []).map((w) => Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return pt(w.s + Math.cos(a) * w.r, side * 1.01, w.r + Math.sin(a) * w.r); })),
    ];
  });
  const vehicleSolidsSvg = (v: Vehicle, solids: Solid[]): string => {
    const along = v.u.x * d.x + v.u.y * d.y;
    const mid = (so: Solid) => so.prof.reduce((t, [sx]) => t + sx, 0) / so.prof.length;
    // (in line alone: a pale warm patch on the road under it, its footprint a step from the light)
    const patch = LF?.ground ? `<path data-vehicle-patch d="${poly(corners({ ...v, c: { x: v.c.x - light.x * 0.45, y: v.c.y - light.y * 0.45 } }).map((q) => P(q, 0)))}" fill="${LF.ground}"/>` : '';
    return `<g data-vehicle="${v.kind}">${patch}${[...solids].sort((p, q) => mid(q) * along - mid(p) * along).map((so) => solidSvg(v, so)).join('')}</g>`;
  };
  // the colours go round in the order the vehicles were placed, nearest the site first
  const traffic = (scene.bare ? [] : placeTraffic(cw, { reach, footprints, busRoutes: scene.busRoutes, within: framed || scene.keepClear ? (p) => inFrame(p, 4.5, 9) && mayStand(p, 4.5) : undefined })).map((v) => {
    const stacks = stacksOf(v.kind);
    return { ...v, stacks, solids: drawnCars ? solidsOf(v.kind, stacks[stacks.length - 1][0].fill) : undefined };
  }).map((v, i) => ({ ...v, pen: kf ? KF_CARS[i % KF_CARS.length] : undefined }));
  // People on the footpaths and bicycles at the kerb: a walker every so often along each street's footpath, a body
  // standing on the ground with a head over it; a rider every so often down the kerb side of the lane, two wheels
  // and a frame with the body over them; in the traffic's colours and a dark grey in turn. None down a lane, no
  // bicycle on a highway, none where a building or a vehicle stands, and none on the site.
  const FIGURE_INKS = monoEnt ? [G.figure] : look.people === 'figure'
    ? ['#ffffff', '#2e2e33', CAR_INKS[0], CAR_INKS[1], '#e9c24b', tint(INK.red.solid, 0.45), '#ffffff', CAR_INKS[2]]
    : [...CAR_INKS.slice(0, 3), '#3a3a3a'];
  const SKIN = ['#f0c8a4', '#d69c74', '#a46c4a', '#6a4430'], LEGS = ['#2f3542', '#4b5d7e', '#3b3b3b', '#bfae92'];
  const SPOKE0 = monoEnt ? (G.edge === 'none' ? G.figure : G.edge) : '#3a3a3a';
  // (Kingfisher's line model: each walker and each rider in a line of one of the traffic's colours, by their place)
  const penAt = (c: XY) => KF_CARS[Math.floor(rand(c, 17) * KF_CARS.length)];
  const figures: { key: number; svg: () => string; geo?: () => AuditItem; card: () => Card }[] = [];
  const walker = (c: XY) => (): AuditItem => ({ kind: 'person', key: depth(c), c, svg: '' });
  // (each a card for the order of what stands, occlusion.ts: as wide and as tall on paper as it is drawn, its lines in.
  // A figure in line or a painted one, FIGURE_SIZE of life: within half 0.66 of it across, 2.05 up and its patch 0.16
  // down; on a bicycle 1.0 across, 1.9 up. A slip of colour and its head, 1.75 m to the head's middle (2.05 on a
  // bicycle), 0.3 m round, and a bicycle's wheels, 0.34 m round at their hubs, 0.55 m either side of its foot)
  const walkerCard = (c: XY) => (): Card => (look.people === 'figure' ? { p: c, half: 0.66 * FIGURE_SIZE, top: 2.05 * FIGURE_SIZE, below: 0.16 * FIGURE_SIZE } : { p: c, half: 0.35, top: 1.75 * cosE + 0.35, below: 0.05 });
  const riderCard = (c: XY, u: XY) => (): Card => {
    if (look.people === 'figure') return { p: c, half: FIGURE_SIZE, top: 1.9 * FIGURE_SIZE, below: 0.1 * FIGURE_SIZE };
    const across = Math.abs(u.x * r.x + u.y * r.y) * 0.55, along = Math.abs(u.x * d.x + u.y * d.y) * 0.55 * sinE;
    return { p: c, half: Math.max(0.35, across + 0.41), top: Math.max(2.05 * cosE + 0.35, 0.34 * cosE + along + 0.41), below: Math.max(0.05, along - 0.34 * cosE + 0.41) };
  };
  // (where each person, bicycle and vehicle stands in the drawing, a box from its feet or wheels to its head or roof
  // across its width, for Kingfisher's planting to keep off: KF_PLANT.clearMm)
  const standsIn: Frame[] = [];
  const stands = (pts: XY[], top: number) => {
    const qs = pts.flatMap((q) => [P(q, 0), P(q, top)]), xs = qs.map((q) => q[0]), ys = qs.map((q) => q[1]);
    standsIn.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
  };
  const walkerAt = (c: XY) => stands([{ x: c.x - r.x * 0.4, y: c.y - r.y * 0.4 }, { x: c.x + r.x * 0.4, y: c.y + r.y * 0.4 }], 2.3);
  for (const v of traffic) stands(corners(v), Math.max(...v.stacks.flat().map((bl) => bl.z1)));
  let pi = 0;
  // (nor on a tree's trunk: a person and a tree at one foot stand at one depth, and neither can be wholly in front)
  const free = (c: XY) => Math.hypot(c.x, c.y) <= reach && inFrame(c, 2.2, 1.5) && mayStand(c, 0.6) && !footprints.some((rg) => inRing(c, rg)) && !inRing(c, ring) && !traffic.some((v) => underVehicle(c, v, 0.6)) && !trees.some((tr) => Math.hypot(c.x - tr.p.x, c.y - tr.p.y) < 0.6);
  // a body: a slip of the figure's colour, 0.5 m wide across the view, from z0 up to z1, and its head over it
  const body = (c: XY, z0: number, z1: number, fill: string) => {
    if (look.people === 'figure') return person(c, z0, fill, z0 > 0 ? undefined : { x: 0, y: 0 });
    const a = { x: c.x - r.x * 0.26, y: c.y - r.y * 0.26 }, b = { x: c.x + r.x * 0.26, y: c.y + r.y * 0.26 };
    const [hx, hy] = P(c, z1 + 0.3);
    // (a line model: white in a fine black outline)
    const pen = line ? ` stroke="${kf ? penAt(c) : LINE.edge}" stroke-width="${kf ? 0.08 : 0.06}" stroke-linejoin="round"` : T?.figureEdge ? ` stroke="${T.figureEdge}" stroke-width="0.06" stroke-linejoin="round"` : '';
    return `<path d="${poly([P(a, z0), P(b, z0), P(b, z1), P(a, z1)])}" fill="${fill}"${pen}/><circle cx="${hx.toFixed(2)}" cy="${hy.toFixed(2)}" r="0.3" fill="${fill}"${pen}/>`;
  };
  // Illustrated: legs in trousers (apart along the way they walk, `stride`; a rider's to the pedals), a shirt or a coat,
  // a face; standing on the ground (z0 0) or on a saddle.
  // Illustrated, a person on their feet is one of the painted people (render/people.ts), each once in the drawing's
  // defs, facing the way they walk (or either way, standing), a little larger than life; on a bicycle, drawn here.
  const peopleDefs = new Map<number, string>();
  // How large the people are drawn: the painted ones a little over life, so they read at the scale of a town; those
  // in line alone at LINE_FIGURE_SIZE. `sparse`: figures drawn well over life, so fewer of them and further apart.
  const FIGURE_SIZE = look.line ? LINE_FIGURE_SIZE : 1.1, sparse = !!look.line && LINE_FIGURE_SIZE >= 2;
  const WALKERS = Array.from({ length: PEOPLE_VARIANTS }, (_, i) => i).filter((i) => i % 3 !== 0);
  const personPic = (c: XY, stride?: XY) => {
    const k = stride && (stride.x || stride.y) ? WALKERS[Math.floor(rand(c, 21) * WALKERS.length)] : Math.floor(rand(c, 21) * PEOPLE_VARIANTS);
    if (!peopleDefs.has(k)) {
      // (in line alone: the figure in vector, crisp at the size it is drawn)
      if (look.line) peopleDefs.set(k, linePersonSvg(`axo-${id}-p${k}`, k, look.line, LINE_FIGURE_PEN / FIGURE_SIZE));
      else {
        const pic = personPicture(k);
        peopleDefs.set(k, `<image id="axo-${id}-p${k}" href="${pic.uri}" x="${pic.x.toFixed(3)}" y="${pic.y.toFixed(3)}" width="${pic.w.toFixed(3)}" height="${pic.h.toFixed(3)}" preserveAspectRatio="none"/>`);
      }
    }
    const facing = stride && (stride.x || stride.y) ? Math.sign(stride.x * r.x + stride.y * r.y) || 1 : rand(c, 23) < 0.5 ? 1 : -1;
    const [x, y] = P(c, 0), size = FIGURE_SIZE;
    return `<use href="#axo-${id}-p${k}" transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${(facing * size).toFixed(2)},${size})"/>`;
  };
  const person = (c: XY, z0: number, shirt: string, stride?: XY) => {
    if (z0 === 0 && look.people === 'figure') return personPic(c, stride);
    const s0 = rand(c, 5), legs = LEGS[Math.floor(s0 * LEGS.length)], skin = SKIN[Math.floor(rand(c, 6) * SKIN.length)];
    // a little larger than life, as an illustrator draws them, so they read at the scale of a town
    const hip = z0 + (z0 > 0 ? 0.3 : 0.95), top = hip + 0.68, head = top + 0.24;
    const w = 0.27, a = { x: c.x - r.x * w, y: c.y - r.y * w }, b = { x: c.x + r.x * w, y: c.y + r.y * w };
    const [hx, hy] = P(c, hip);
    const foot = (sgn: number) => {
      const f = stride ? { x: c.x + (stride.x * sgn) + r.x * 0.07 * sgn, y: c.y + (stride.y * sgn) + r.y * 0.07 * sgn } : c;
      const [fx, fy] = P(f, z0 > 0 ? z0 - 0.45 : 0);
      return `<line x1="${hx.toFixed(2)}" y1="${hy.toFixed(2)}" x2="${fx.toFixed(2)}" y2="${fy.toFixed(2)}" stroke="${legs}" stroke-width="0.21" stroke-linecap="round"/>`;
    };
    const [kx, ky] = P(c, head);
    return foot(-1) + foot(1) +
      `<path d="${poly([P(a, hip - 0.05), P(b, hip - 0.05), P(b, top), P(a, top)])}" fill="${shirt}" stroke="${shirt === '#ffffff' ? '#9a9a9a' : shirt}" stroke-width="0.05" stroke-linejoin="round"/>` +
      `<circle cx="${kx.toFixed(2)}" cy="${ky.toFixed(2)}" r="0.2" fill="${skin}"/>`;
  };
  const riderDefs = new Map<number, string>();
  const riderPic = (c: XY, u: XY) => {
    const k = Math.floor(rand(c, 25) * RIDER_VARIANTS);
    if (!riderDefs.has(k)) {
      if (look.line) riderDefs.set(k, lineRiderSvg(`axo-${id}-r${k}`, k, look.line, LINE_FIGURE_PEN / FIGURE_SIZE));
      else {
        const pic = riderPicture(k);
        riderDefs.set(k, `<image id="axo-${id}-r${k}" href="${pic.uri}" x="${pic.x.toFixed(3)}" y="${pic.y.toFixed(3)}" width="${pic.w.toFixed(3)}" height="${pic.h.toFixed(3)}" preserveAspectRatio="none"/>`);
      }
    }
    const facing = Math.sign(u.x * r.x + u.y * r.y) || 1, [x, y] = P(c, 0), size = FIGURE_SIZE;
    return `<use href="#axo-${id}-r${k}" transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${(facing * size).toFixed(2)},${size})"/>`;
  };
  const bikeSvg = (c: XY, u: XY, fill: string) => {
    if (look.people === 'figure') return riderPic(c, u);
    const hub = (s: number) => P({ x: c.x + u.x * s, y: c.y + u.y * s }, 0.34);
    const [ax, ay] = hub(-0.55), [bx, by] = hub(0.55), SPOKE = kf ? penAt(c) : SPOKE0;
    return `<circle cx="${ax.toFixed(2)}" cy="${ay.toFixed(2)}" r="0.34" fill="none" stroke="${SPOKE}" stroke-width="0.12"/><circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="0.34" fill="none" stroke="${SPOKE}" stroke-width="0.12"/><line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}" stroke="${SPOKE}" stroke-width="0.12"/>${body(c, 0.8, 1.75, fill)}`;
  };
  // How far the kerb is from a street's axis at `p`, out along `n`: where the carriageway as drawn ends (stepping out
  // from the axis, as far as 20 m), or the half width its class gives it where the axis is not on a drawn carriageway.
  const kerbAt = (p: XY, n: XY, nominal: number): number => {
    if (!onRoad(p)) return nominal;
    for (let dd = 0.4; dd <= 20; dd += 0.4) if (!onRoad({ x: p.x + n.x * dd, y: p.y + n.y * dd })) return dd - 0.2;
    return nominal;
  };
  for (const { axis, left, right, road } of scene.bare ? [] : cw.axes) {
    if (road.hierarchy >= 7) continue;
    for (const side of [1, -1]) {
      const nominal = side > 0 ? left : right;   // the carriageway's half width on this side, as the street's class has it
      for (const { p, t } of alongLine(axis, (9 + road.hierarchy * 2) * (sparse ? 1.9 : look.crowd ? 0.6 : 1), 4 + (pi % 5) * 2.3)) {
        const n = { x: -t.y * side, y: t.x * side };
        // the footpath, 1.6 m past the kerb as it is drawn here (a carriageway worked out from the lots can be wider
        // than its class's, and a walker placed by the class's width stood on the road); none where that lands on
        // another street's carriageway
        const c = { x: p.x + n.x * (kerbAt(p, n, nominal) + 1.6), y: p.y + n.y * (kerbAt(p, n, nominal) + 1.6) };
        if (onRoad(c) || !free(c)) continue;
        const fill = FIGURE_INKS[pi++ % FIGURE_INKS.length];
        const way = rand(c, 9) < 0.5 ? 1 : -1, stride = { x: t.x * 0.2 * way, y: t.y * 0.2 * way };
        figures.push({ key: depth(c), geo: walker(c), card: walkerCard(c), svg: () => (look.people === 'figure' ? person(c, 0, fill, stride) : body(c, 0, 1.45, fill)) });
        walkerAt(c);
        // illustrated with a crowd: now and then a second walking beside
        if (look.crowd && rand(c, 13) < 0.35) {
          const beside = sparse ? 1.7 : 0.7, c2 = { x: c.x + n.x * beside + (sparse ? t.x * 1.2 : 0), y: c.y + n.y * beside + (sparse ? t.y * 1.2 : 0) };
          if (!onRoad(c2) && free(c2)) { const f2 = FIGURE_INKS[pi++ % FIGURE_INKS.length]; figures.push({ key: depth(c2), geo: walker(c2), card: walkerCard(c2), svg: () => person(c2, 0, f2, stride) }); walkerAt(c2); }
        }
      }
    }
    if (road.hierarchy <= 2) continue;   // no bicycle on a highway
    for (const dir of [1, -1]) {
      for (const { p, t } of alongLine(axis, (30 + road.hierarchy * 4) * (sparse ? 2 : 1), dir > 0 ? 11 + (pi % 3) * 7 : 25 + (pi % 4) * 5)) {
        const n = { x: -t.y * dir, y: t.x * dir };   // the left of the direction of travel: the kerb side
        // a rider keeps to the kerb side of the lane: 1.1 m in from the kerb as it is drawn here
        const kerb = kerbAt(p, n, dir > 0 ? left : right);
        const c = { x: p.x + n.x * (kerb - 1.1), y: p.y + n.y * (kerb - 1.1) };
        if (!free(c)) continue;
        const u = { x: t.x * dir, y: t.y * dir };
        const fill = FIGURE_INKS[pi++ % FIGURE_INKS.length];
        figures.push({ key: depth(c), geo: () => ({ kind: 'bike', key: depth(c), c, svg: '' }), card: riderCard(c, u), svg: () => bikeSvg(c, u, fill) });
        stands([{ x: c.x - u.x * 0.95, y: c.y - u.y * 0.95 }, { x: c.x + u.x * 0.95, y: c.y + u.y * 0.95 }], 2.4);
      }
    }
  }
  // A crowd: people in the parks, in ones, twos and threes, about one group to every 300 m² of park.
  if (look.crowd && !scene.bare) for (const lot of scene.lots) {
    if (!lot.park) continue;
    for (const rg of lot.rings) {
      if (rg.length < 3) continue;
      let area = 0;
      for (let i = 0; i < rg.length; i++) { const u = rg[i], v = rg[(i + 1) % rg.length]; area += u.x * v.y - v.x * u.y; }
      const xs = rg.map((p) => p.x), ys = rg.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      const groups = Math.min(40, Math.round(Math.abs(area) / 2 / (sparse ? 1200 : 300)));
      for (let g = 0, tries = 0; g < groups && tries < groups * 6; tries++) {
        const c = { x: x0 + rand({ x: x0, y: y0 }, 100 + tries) * w, y: y0 + rand({ x: y0, y: x0 }, 300 + tries) * h };
        if (!inRing(c, rg) || !free(c)) continue;
        g++;
        const many = 1 + Math.floor(rand(c, 4) * 3), a = rand(c, 8) * Math.PI * 2;
        for (let m = 0; m < many; m++) {
          const apart = sparse ? 1.9 : 0.6, q = { x: c.x + Math.cos(a + m * 2.1) * apart * m, y: c.y + Math.sin(a + m * 2.1) * apart * m };
          if (onRoad(q) || !free(q)) continue;
          const fill = FIGURE_INKS[pi++ % FIGURE_INKS.length];
          const walking = rand(q, 15) < 0.4, stride = walking ? { x: Math.cos(a) * 0.2, y: Math.sin(a) * 0.2 } : undefined;
          figures.push({ key: depth(q), geo: walker(q), card: walkerCard(q), svg: () => person(q, 0, fill, stride) });
          walkerAt(q);
        }
      }
    }
  }
  // (what stands on ground left off: laid out with the rest, each in its place and colour, and only then left off)
  const leftOff = (p: XY, pad: number) => (scene.leaveOff ?? []).some((kc) => Math.hypot(p.x - kc.c.x, p.y - kc.c.y) < kc.r + pad);
  const treesShown = trees.filter((tr) => !leftOff(tr.p, tr.r)), trafficShown = traffic.filter((v) => !leftOff(v.c, 4.5)), figuresShown = figures.filter((fg) => !leftOff(fg.card().p, 0.6));
  // Illustrated: the trees and the people cast their shadows on the ground, under all that stands, as the buildings do.
  // Painted as one picture (render/crowns.ts): as vectors, a few thousand ovals came to megabytes a drawing.
  // A line model: each tree's shadow an oval on the ground away from the light, in a closer hatch laid the other way
  // over whatever surface it falls on, as a drawn axonometric shades under its trees.
  const shadeOvals: { x: number; y: number; rx: number; ry: number }[] = [];
  if (heron && treesShown.length) {
    const sh = { x: -light.x * 0.42, y: -light.y * 0.42 }, sinE0 = Math.sin(elev);
    for (const tr of treesShown) {
      const zc = crownCentre(tr), [x, y] = P({ x: tr.p.x + sh.x * zc, y: tr.p.y + sh.y * zc }, 0), rx = tr.r * (columnar(tr) ? 0.7 : 0.95);
      shadeOvals.push({ x, y, rx, ry: rx * sinE0 });
    }
    parts.push(HOLE.shade);
  }
  if (look.shadows && M.gloss) {
    const sh = { x: -light.x * 0.42, y: -light.y * 0.42 }, sinE0 = Math.sin(elev);
    const pic = shadowPicture(treesShown.map((tr) => {
      const zc = crownCentre(tr), [x, y] = P({ x: tr.p.x + sh.x * zc, y: tr.p.y + sh.y * zc }, 0), rr = tr.r * (columnar(tr) ? 0.7 : 0.95);
      return { x, y, rx: rr, ry: rr * sinE0 };
    }), INK.blue.deep, 0.12);
    if (pic) parts.push(`<image data-shadows href="${pic.uri}" x="${pic.x.toFixed(2)}" y="${pic.y.toFixed(2)}" width="${pic.w.toFixed(2)}" height="${pic.h.toFixed(2)}" preserveAspectRatio="none"/>`);
  }
  // Everything that stands: the neighbours and the built, the trees, the traffic and the people among them, the caller's
  // own; each with what it occupies for the order of what stands (occlusion.ts), a solid's blocks or a picture's card,
  // and its outline's half width (`pen`, the drawing's units, once the scale is known). They are painted in the order
  // standingOrder gives, each cut where something painted before it stands in front of it, once the scale and the
  // frame are known. (Farthest first by one depth each, a tree in the notch of an L-shaped building and the wing in
  // front of it, or two long buildings side by side, could not both be right: Z. 2026-12, "the tree here is wrong.
  // the overlaing issues. please try to solve it once for all. its reaccuring".)
  // (each with what it occupies, `geo`, asked only where a check's sink is open)
  type Standing = { key: number; svg: () => string; geo?: () => AuditItem; blocks?: Solid3[]; card?: (k: number) => Card; pen?: (k: number) => number; tag?: string; /** A picture's (a tree's, a person's, a bicycle's, a vehicle's): its box on the paper, and the box it reads by (a tree's crown's), the drawing's units. */ reads?: (k: number) => [Frame, Frame]; /** A solid's drawn within its blocks (a vehicle's): where it paints on the paper (standingOrder's `shape`). */ shape?: () => [number, number][][]; /** A glass's: its lines where it runs into a solid (standingOrder's `creases`), drawn in its own edge's ink and pen. */ crease?: (lines: [number, number][][]) => string };
  const blocksOf = (group: Prism[]): Solid3[] => group.filter((pr) => pr.z1 > pr.z0 && pr.rings.some((rg) => rg.length >= 3)).map((pr) => ({ rings: pr.rings.filter((rg) => rg.length >= 3), z0: pr.z0, z1: pr.z1, ...(pr.ghost || pr.opacity != null ? { glass: true } : {}) }));
  // (an outline's half width: a line model's set on paper, millimetres; the others' in the drawing's units)
  // (as wide as it comes out where the caller weighs the drawing's lines afterwards: `scene.weight`)
  const WT = scene.weight ?? 1;
  const penOf = (group: Prism[], extraMm = 0, extraW = 0) => (k: number) => WT * Math.max(extraMm / 2 / k, extraW / 2, ...group.map((pr) => (pr.edgeMm != null ? pr.edgeMm / 2 / k : pr.edgeW / 2)));
  // (the heavier outline round what is built, as silhouette draws it: on paper, or in the drawing's units)
  const silPen: { mm?: number; w?: number } = heron ? { mm: LINE_MM.silhouette } : townColoured ? { mm: Math.max(scene.silhouetteMm ?? 0, KF_FIRM.mm) } : kf ? { mm: scene.silhouetteMm ?? KF_MM.silhouette } : scene.silhouetteMm != null ? { mm: scene.silhouetteMm } : { w: scene.silhouetteLine?.w ?? SILHOUETTE_W };
  // (the scale and the frame, once known; and each cut's id, the drawing's own: axo-cut-<drawing>-<n>)
  let kNow = 1, fNow: Frame | undefined, cutN = 0;
  const cut = (svg: string, hidden: Region | null, box: BB | null, made: { d?: string; rings?: [number, number][][] } = {}): string => {
    const out = wrapCut(svg, hidden, box, `axo-cut-${id}-${cutN}`, made);
    if (made.d) cutN++;
    return out;
  };
  const grow = (b: BB | null, m: number): BB | null => (b ? { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m } : null);
  // (what is built of several prisms, a tower on its podium, a neighbour under its future's glass: its prisms in the
  // order and with the cuts the same rule gives; each prism's cut kept for the sink)
  const prismClip = sink ? new Map<Prism, string>() : null;
  const groupSvg = (group: Prism[]): string => {
    if (group.length < 2) return group.map(prismSvg).join('');
    const og = standingOrder(group.map((pr) => ({ blocks: blocksOf([pr]), key: depth(areaMiddle(pr.rings)), pen: penOf([pr])(kNow) })), view, fNow ? { frame: fNow } : {});
    return og.order.map((i) => {
      const made: { d?: string } = {}, sv = cut(prismSvg(group[i]), og.hide[i], grow(og.boxes[i], penOf([group[i]])(kNow) + 0.05), made);
      if (made.d) prismClip?.set(group[i], made.d);
      return sv;
    }).join('');
  };
  const prismsOf = (group: Prism[]): AuditPrism[] => group.map((pr) => ({ rings: pr.rings, z0: pr.z0, z1: pr.z1, ...(pr.ghost || pr.opacity != null ? { ghost: true } : {}), ...(wallsDrawn?.has(pr) ? { faces: wallsDrawn.get(pr)! } : {}), ...(prismClip?.has(pr) ? { clip: prismClip.get(pr)! } : {}) }));
  // (the box on the paper a picture reads by: its card's, or of a tree, its crown's, from the crown's top to where it
  // begins over its foot; a vehicle's, its blocks' outline)
  const cardBox = (c: Card, crownOnly: boolean): Frame => { const [X, Y] = P(c.p, 0); return { x0: X - c.half, x1: X + c.half, y0: Y - c.top, y1: crownOnly && c.crown != null ? Y - c.crown : Y + (c.below ?? 0) }; };
  const blocksBox = (bl: Solid3[]): Frame => { const qs = bl.flatMap((b) => b.rings.flat().flatMap((q) => [P(q, b.z0), P(q, b.z1)])), xs = qs.map((q) => q[0]), ys = qs.map((q) => q[1]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
  // (a vehicle's blocks as it is drawn, nearest last: each box of its stacks, or each solid's profile carried across
  // its width, to the ground under its wheels)
  const vehicleBlocks = (v: (typeof traffic)[number]): AuditPrism[] => {
    const box1 = (s0: number, s1: number, hw: number, z0: number, z1: number): AuditPrism => ({ rings: [corners({ ...v, c: { x: v.c.x + v.u.x * (s0 + s1) / 2, y: v.c.y + v.u.y * (s0 + s1) / 2 }, half: (s1 - s0) / 2, hw })], z0, z1 });
    const along = v.u.x * d.x + v.u.y * d.y, mid = (so: Solid) => so.prof.reduce((t, [sx]) => t + sx, 0) / so.prof.length;
    return v.solids
      ? [...v.solids].sort((p0, q0) => mid(q0) * along - mid(p0) * along).map((so) => { const ss = so.prof.map((q) => q[0]), zz = so.prof.map((q) => q[1]), wheeled = !!so.wheels?.length; return box1(Math.min(...ss), Math.max(...ss), so.hw * (wheeled ? 1.02 : 1), wheeled ? 0 : Math.min(...zz), Math.max(...zz)); })
      : [...v.stacks].sort((p0, q0) => (q0[0].s0 + q0[0].s1) * along - (p0[0].s0 + p0[0].s1) * along).flat().map((b) => box1(b.s0, b.s1, b.hw, b.z0, b.z1));
  };
  const standingAll: Standing[] = [
    // (a line model: what is built on the site in a heavier outline, drawn with it so what stands in front still covers it)
    // (… and the firmer outline a scene asks round what is built, `silhouette`, so it reads through the neighbours'
    // translucent futures: drawn with its building too, not over the whole drawing at the end. Over everything, the
    // outline of a wall hidden behind a neighbour's roof stood on that roof, a white box of the scheme's that is not
    // there: the west building at Maroubra, 1.1 m from No. 84, in its solar access view.)
    // (a strata scheme in Kingfisher's coloured town: its line round the whole of it, with it, over its own edges)
    // (and, the town in colour, each neighbour in a group of its own, `data-neighbour`, marked once the frame is known)
    ...prisms.map(({ key, group, built: ours, ring, town: nbr, nb }): Standing => {
      const sil = (line || scene.silhouette) && ours;
      // (a neighbour's future, glass alone: where it runs into a building, its own edge there, the crease, in its pen)
      const glass = group.length && group.every((pr) => pr.ghost) ? group[0] : null;
      const crease = glass ? (lines: [number, number][][]) => { const { ew, dash } = edgePen(glass); return `<path d="${lines.map((ln) => `M${ln.map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`).join('L')}`).join('')}" fill="none" stroke="${glass.edge}" stroke-width="${ew}" stroke-linejoin="round"${dash}/>`; } : undefined;
      return { key, blocks: blocksOf(group), pen: penOf(group, Math.max(sil ? silPen.mm ?? 0 : 0, ring ? ring.mm : 0), sil ? silPen.w ?? 0 : 0), ...(crease ? { crease } : {}),
        geo: (): AuditItem => ({ kind: 'prisms', key, built: !!ours, nb: nb ?? -1, prisms: prismsOf(group) }), svg: () => {
          // (what stands on the site with no recorded height, drawn at a nominal two storeys with its edges dashed: its
          // outline dashed with them. A review found Manly's solid, its key saying its height was recorded)
          const unknown = group.every((pr) => pr.dashed && !pr.ghost) ? SILHOUETTE_DASH_MM.map(PW).join(' ') : undefined;
          const svg = groupSvg(group) + (sil ? silhouette(group, undefined, unknown) : '') + (ring ? silhouette(group.filter((pr) => !pr.ghost), ring) : '');
          return nbr !== undefined ? `<g data-neighbour="1" data-nb="${nbr}">${svg}</g>` : svg;
        } };
    }),
    ...treesShown.map((tr): Standing => ({ key: depth(tr.p), card: (k) => treeCard(tr, k), reads: (k) => { const c = treeCard(tr, k); return [cardBox(c, false), cardBox(c, true)]; }, geo: (): AuditItem => ({ kind: 'tree', key: depth(tr.p), p: tr.p, r: tr.r, svg: '' }), svg: () => treeSvg(tr) })),
    ...trafficShown.map((v): Standing => ({ key: depth(v.c), blocks: vehicleBlocks(v), reads: () => { const b = blocksBox(vehicleBlocks(v)); return [b, b]; }, pen: () => 0.05 * WT, ...(v.solids ? { shape: () => vehicleShape(v, v.solids!) } : {}), geo: () => ({ kind: 'vehicle', key: depth(v.c), vk: v.kind, c: v.c, blocks: vehicleBlocks(v) }), svg: () => (v.solids ? vehicleSolidsSvg(v, v.solids) : vehicleSvg(v, v.stacks, v.pen)) })),
    ...figuresShown.map((fg): Standing => ({ key: fg.key, card: fg.card, reads: () => { const b = cardBox(fg.card(), false); return [b, b]; }, geo: fg.geo, svg: fg.svg })),
    // (the caller's own: ordered and cut as a building is by what it occupies; one that gives none at the depth of its
    // ground point alone, as it was)
    ...(scene.fit ? (scene.inserts ?? []).map((ins): Standing => {
      const key = depth(ins.solid ? areaMiddle(ins.solid.rings) : ins.at);
      return { key, ...(ins.solid ? { blocks: [{ rings: ins.solid.rings, z0: ins.solid.z0, z1: ins.solid.z1 }] } : { card: () => ({ p: ins.at, half: 0, top: 0 }) }), pen: (k) => (WT * (ins.penMm ?? 0.3)) / 2 / k, ...(ins.tier != null ? { tag: `tier${ins.tier}` } : {}),
        geo: (): AuditItem => ({ kind: 'insert', key, at: ins.at, ...(ins.tier != null ? { li: ins.tier } : {}), ...(ins.solid ? { rings: ins.solid.rings, z0: ins.solid.z0, z1: ins.solid.z1 } : {}) }), svg: () => onPaper(ins.svg) };
    }) : []),
  ];
  // (where they are painted, among what lies on the ground and what is drawn over it, once the order is known)
  const standingAt = parts.length;
  parts.push('');

  // The envelopes, dashed at their tops; the height plane over the site.
  const over: string[] = [];
  // (Kingfisher's line model: these lines on paper, as fine as its buildings')
  const envW = kf ? PW(0.2) : '0.22', envDash = kf ? [1.4, 0.8].map(PW).join(' ') : '1.6,1';
  for (const e of scene.envelopes ?? []) for (const rg of e.rings) over.push(`<path d="${poly(rg.map((p) => P(p, e.z)))}" fill="none" stroke="${inks.envelope}" stroke-width="${envW}" stroke-dasharray="${envDash}"/>`);
  if (scene.hob?.metres) {
    const hz = scene.hob.metres;
    if (kf) {
      // Kingfisher: the plane read as a simple box over the site, what is built on the site solid under it (Z. 2026-12:
      // "simplify the envelope and make our volume not transparent"). Its outline, and a corner's upright only where the
      // box, seen as a solid, shows it: none down its back nor through what is built. Every part of either the volume
      // hides is left out.
      const hiddenAt = boxHides(ring, hz, built)(view);
      const runs = (a: XY, za: number, b: XY, zb: number) => visibleRuns(a, za, b, zb, hiddenAt);
      const outline = ring.flatMap((a, i) => runs(a, hz, ring[(i + 1) % ring.length], hz));
      if (outline.length) over.push(`<path d="${outline.map(([a, b]) => `M${P(a.p, a.z).map((v) => v.toFixed(2)).join(',')}L${P(b.p, b.z).map((v) => v.toFixed(2)).join(',')}`).join('')}" fill="none" stroke="${SITE}" stroke-width="${PW(0.22)}" stroke-dasharray="${[1.8, 0.9].map(PW).join(' ')}"/>`);
      // (Z. 2026-12, again "simplify the envelope": an upright at three corners alone, the box's far left, far right and
      // nearest, the ones that read it as a box)
      const onPaper = ring.map((p) => P(p, 0)), pick = (f: (v: [number, number]) => number) => onPaper.reduce((bi, v, i) => (f(v) > f(onPaper[bi]) ? i : bi), 0);
      const ups = [...new Set([pick((v) => -v[0]), pick((v) => v[0]), pick((v) => v[1])])].flatMap((i) => runs(ring[i], 0, ring[i], hz));
      if (ups.length) over.push(`<path d="${ups.map(([a, b]) => `M${P(a.p, a.z).map((v) => v.toFixed(2)).join(',')}L${P(b.p, b.z).map((v) => v.toFixed(2)).join(',')}`).join('')}" fill="none" stroke="${SITE}" stroke-width="${PW(0.12)}" stroke-dasharray="${[0.8, 0.8].map(PW).join(' ')}"/>`);
    } else {
      // (a line model's massing: the plane a fine black dashed outline, nothing in it)
      // (no tint in it either where the site is one solid line: a wash of the accent over the roofs under it changes their colour)
      over.push(`<path d="${poly(ring.map((p) => P(p, hz)))}" fill="${plain || inks.siteLine ? 'none' : SITE}" fill-opacity="0.05" stroke="${SITE}" stroke-width="${plain ? 0.22 : 0.3}" stroke-dasharray="2.4,1.2"/>`);
      for (const p of ring) { const [x1, y1] = P(p, 0), [x2, y2] = P(p, hz); over.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${SITE}" stroke-width="0.12" stroke-dasharray="1,1"/>`); }
    }
  }

  // Fit it all to the box. A height plane far above everything built (an airspace RL in a CBD) is not fitted: it
  // runs out of the frame, and the frame says where it is. Nor is a neighbour's future far above what stands: it
  // is cut at the same height, so a CBD's towers-to-be do not shrink the built to a speck.
  const pts: [number, number][] = [];
  let tallest = 0;
  const isFuture = (pr: Prism) => !!pr.ghost;
  for (const { group } of prisms) for (const pr of group) if (!isFuture(pr)) tallest = Math.max(tallest, pr.z1);
  const cap = Math.max(tallest, 12) * 1.6;
  let futureTop = 0;
  for (const { group } of prisms) for (const pr of group) {
    const z1 = isFuture(pr) ? Math.min(pr.z1, cap) : pr.z1;
    if (isFuture(pr)) futureTop = Math.max(futureTop, pr.z1);
    for (const rg of pr.rings) for (const p of rg) pts.push(P(p, pr.z0), P(p, z1));
  }
  const planeZ = scene.hob?.metres ?? 0;
  let planeFits = planeZ <= cap;
  for (const p of ring) pts.push(P(p, 0), P(p, planeFits ? planeZ : Math.max(tallest, 12) * 1.25));
  if (scene.focusM != null) {
    // Fitted to the site and the town just round it, at the height of what stands or is built on the site (or the
    // plane over it, where it is near that height; a tower across town does not bring it in): the rest of the town
    // runs out past the frame, cut at its edges.
    pts.length = 0;
    const siteTop = Math.max(12, ...built.map((pr) => pr.z1));
    planeFits = planeZ <= siteTop * 1.6;
    // (a view from the sun has no plane over it: to the top of what is built)
    const zF = scene.camera ? Math.max(0, ...built.map((pr) => pr.z1)) : planeFits ? planeZ : siteTop * 1.25;
    const xs0 = ring.map((p) => p.x), ys0 = ring.map((p) => p.y), m = scene.focusM;
    const sq = [{ x: Math.min(...xs0) - m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.min(...ys0) - m }, { x: Math.max(...xs0) + m, y: Math.max(...ys0) + m }, { x: Math.min(...xs0) - m, y: Math.max(...ys0) + m }];
    for (const p of sq) pts.push(P(p, 0));
    for (const p of ring) pts.push(P(p, 0), P(p, zF));
  }
  // (the caller's own fit, the plane read off its frame: in it where its whole outline falls under the box's top)
  if (scene.planeByFrame && scene.fit && framed && planeZ > 0) { const f = framed; planeFits = Math.min(...ring.map((p) => P(p, planeZ)[1] * f.k + f.ty)) >= box.y; }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // (a filled frame's fit was settled before anything was drawn)
  const k = framed ? framed.k : scene.scale ?? Math.min(box.w / (x1 - x0 || 1), box.h / (y1 - y0 || 1));
  const tx = framed ? framed.tx : slideClear(k, box.x + (box.w - (x1 - x0) * k) / 2 - x0 * k);
  const ty = framed ? framed.ty : box.y + (box.h - (y1 - y0) * k) / 2 - y0 * k;
  // (a note is its letters alone, no white outline round them: given to the caller where it asks, to set off the drawing)
  const note = (line: number, ink: string, text: string) => {
    if (scene.notesOut) { scene.notesOut.push({ text, ink }); return ''; }
    return `<text x="${(box.x + box.w / 2).toFixed(1)}" y="${(box.y + 4 + line * 4).toFixed(1)}" text-anchor="middle" font-size="2.8" fill="${ink}">${esc(text)}</text>`;
  };
  const notes: string[] = [];
  if (scene.hob?.metres && !planeFits) notes.push(note(notes.length, SITE, scene.hob.note));
  if (futureTop > cap) notes.push(note(notes.length, inks.futureEdge, `NEIGHBOURS' FUTURE HEIGHTS RISE OUT OF FRAME, TO ${nf(futureTop)}m`));
  // A line model's ground hatches, now that the scale and the frame are known: over the frame alone, each clipped to
  // its surface; the trees' shade to the ovals that reach into the frame.
  // Flamingo's busy ground (DUO_GROUND): its scatter (scatterGround) on the ground, and, in a close view, its fences
  // (fenceRuns), which stand among what stands. Off the buildings, the streets and the site, and off the ground the
  // caller keeps clear for its lettering and dimensions.
  const busyClear = (): ((p: XY) => boolean) => {
    const open0 = groundClear(ring, footprints, cw.polygons), kc = [...(scene.keepClear ?? []), ...(scene.leaveOff ?? [])];
    return kc.length ? (p: XY) => open0(p) && !kc.some((c) => Math.hypot(p.x - c.c.x, p.y - c.c.y) < c.r) : open0;
  };
  const busySvg = (fr: Frame, kk: number) => {
    const toGround = (X: number, Y: number): XY => { const t = -Y / sinE; return { x: r.x * X + d.x * t, y: r.y * X + d.y * t }; };
    const line = look.line?.line ?? DUO.edge, close = kk >= DUO_GROUND.fenceMinK;
    const sc = scatterGround(fr, kk, toGround, busyClear(), { animals: close, line });
    return { ...sc, ground: `<g data-busy-ground>${sc.ground}</g>` };
  };
  // Kingfisher's planted ground (KF_PLANT): its shrubs and grass scattered as the busy ground's are (plantGround), and in
  // a close view its hedges (hedgeSvg); nothing where a building stands just behind. Each plant on its own, to be
  // painted among what stands in its place: a hedge in front of a shrub or a tree covers it, and what stands in front of
  // a hedge covers it.
  const plantItems = (fr: Frame, kk: number): PlantItem[] => {
    const toGround = (X: number, Y: number): XY => { const t = -Y / sinE; return { x: r.x * X + d.x * t, y: r.y * X + d.y * t }; };
    const open0 = groundClear(ring, footprints, cw.polygons), kc = [...(scene.keepClear ?? []), ...(scene.leaveOff ?? [])];
    const offSite = (p: XY) => ring.every((a, i) => segDist(p, a, ring[(i + 1) % ring.length]) > KF_PLANT.siteM);
    const clear = (p: XY) => open0(p) && offSite(p) && !kc.some((c) => Math.hypot(p.x - c.c.x, p.y - c.c.y) < c.r);
    // (a building's footprint or the site just behind, farther from the eye: its walls would be drawn over what
    // stands here, or what stands here over its line)
    const off = groundClear(ring, footprints, []), B = KF_PLANT.behindM;
    const free = (p: XY) => [B / 2, B].every((t) => off({ x: p.x + d.x * t, y: p.y + d.y * t }));
    const bands: XY[][] = [], items: PlantItem[] = [];
    if (kk >= KF_PLANT.hedge.minK) hedgeSvg(scene.lots.flatMap((lot) => lot.rings), P, clear, free, ring, { x0: fr.x0, y0: fr.y0 - 2, x1: fr.x1, y1: fr.y1 + 2 }, kk, scene.plantedAt, bands, items);
    // (the shrubs and the grass clear of the people, the bicycles and the vehicles as they are drawn, and of the hedges)
    const taken = (b: Frame) => standsIn.some((s0) => s0.x0 <= b.x1 && s0.x1 >= b.x0 && s0.y0 <= b.y1 && s0.y1 >= b.y0) || bands.some((o) => boxMeets(b, o));
    plantGround(fr, kk, toGround, clear, free, scene.plantedAt, taken, items);
    return items;
  };
  const f: Frame = { x0: (box.x - tx) / k, y0: (box.y - ty) / k, x1: (box.x + box.w - tx) / k, y1: (box.y + box.h - ty) / k };

  // What stands, in the order of what stands (occlusion.ts), each cut where something painted before it stands in front
  // of it; and Kingfisher's planting among it, laid first where nothing holds it back (rank 0): a tuft or a shrub a
  // card at its foot, a hedge a low solid along its run. Plant after plant of a kind is run together into one path where
  // nothing painted between them meets it (batchRuns), so the planting is still drawn in a few paths.
  kNow = k; fNow = f;
  // (where the drawing is cut to less of the box it was laid out for (laidOutIn: the floors page's town, cut under the
  // page's name), a picture the cut runs through (a tree, a person, a bicycle, a vehicle) is drawn only where at least
  // half of what it reads by lies in the frame, a tree's crown, else not at all: laid out for the whole box, the cut
  // ran through pictures set with no thought of it, and left them as stubs under it, bare trunks, slivers of crowns.
  // Left out once all is laid out, so nothing else stands otherwise; and before the order is made, so it is not a thing
  // that stands at all. At the frame's own edges, which the town is laid out for, as it was. The ground's scattered
  // pictures, the planting's tufts and shrubs as the busy ground's (scatterGround), by the same rule at every edge)
  const laidF = scene.fit && scene.laidOutIn ? { x0: (scene.laidOutIn.x - tx) / k, y0: (scene.laidOutIn.y - ty) / k, x1: (scene.laidOutIn.x + scene.laidOutIn.w - tx) / k, y1: (scene.laidOutIn.y + scene.laidOutIn.h - ty) / k } : null;
  const eps = 1e-6 / k, cuts = laidF ? { x0: laidF.x0 < f.x0 - eps, y0: laidF.y0 < f.y0 - eps, x1: laidF.x1 > f.x1 + eps, y1: laidF.y1 > f.y1 + eps } : null;
  const acrossCut = (b: Frame) => !!cuts && ((cuts.x0 && b.x0 < f.x0 && b.x1 > f.x0) || (cuts.x1 && b.x0 < f.x1 && b.x1 > f.x1) || (cuts.y0 && b.y0 < f.y0 && b.y1 > f.y0) || (cuts.y1 && b.y0 < f.y1 && b.y1 > f.y1));
  const reads = ([whole, by]: [Frame, Frame]) => !acrossCut(whole) || frameShare(by, f) >= FRAME_READS;
  const standing = standingAll.filter((it) => !it.reads || reads(it.reads(k)));
  const S = standing.length;
  const lwPlant = KF_PLANT.lineMm / 2 / k;
  // (a hedge: a slab 0.12 m thick along each straight stretch of its run, as tall as its top's rounded steps)
  const hedgeBlocks = (run: XY[]): Solid3[] => {
    const out: Solid3[] = [], z1 = KF_PLANT.hedge.h + (0.16 / k + lwPlant) / cosE;
    const slab = (a: XY, b: XY): Solid3 => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: (-(b.y - a.y) / l) * 0.06, y: ((b.x - a.x) / l) * 0.06 }; return { rings: [[{ x: a.x + n.x, y: a.y + n.y }, { x: b.x + n.x, y: b.y + n.y }, { x: b.x - n.x, y: b.y - n.y }, { x: a.x - n.x, y: a.y - n.y }]], z0: 0, z1 }; };
    const dir = (a: XY, b: XY) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
    let a = 0;
    for (let j = 1; j < run.length; j++) {
      const u = dir(run[a], run[j]), v = j + 1 < run.length ? dir(run[j], run[j + 1]) : u;
      if (j + 1 === run.length || Math.abs(u.x * v.y - u.y * v.x) > 0.02 || u.x * v.x + u.y * v.y < 0) { out.push(slab(run[a], run[j])); a = j; }
    }
    return out;
  };
  // (a tuft's blades and a shrub's mound, their lines in)
  const plantCard = (pl: PlantItem): Card => (pl.kind === 'tuft'
    ? { p: pl.p, half: pl.w + 0.07 / k, top: pl.h + 0.07 / k, below: 0.07 / k }
    : { p: pl.p, half: 0.54 * pl.w + lwPlant, top: pl.h + lwPlant, below: lwPlant });
  // (a tuft or a shrub laid over the frame's grid as the busy ground's scatter is, so at every edge of the frame: kept
  // where at least half of the box it takes as drawn lies in the frame. A hedge runs along a lot line, as a fence does)
  const plants = (planted ? plantItems(f, k) : []).filter((pl) => pl.kind === 'hedge' || !pl.box || frameShare(pl.box, f) >= FRAME_READS);
  const plantBlocks = plants.map((pl) => (pl.kind === 'hedge' ? hedgeBlocks(pl.run ?? [pl.p]) : null));
  // Flamingo's fences, in a close view: each bay of a run, between two of its posts, a thin solid along its line, as
  // high as its posts, laid first where nothing holds it back (rank 0), as a hedge is. Laid on the ground under what
  // stands, a car or a tree behind a fence was drawn over it. Bay by bay, not the run whole: a run is drawn nowhere
  // across, so it cannot be cut, and a long one held a tree on each side of it whose crowns it ran through, the nearer
  // tree behind it and the farther before it, the farther painted first: the run could not be painted both after the
  // one and before the other, the order broke there, and the tree behind it was painted over it (Lidcombe's Flamingo,
  // 24 m of fence, 13 places in its drawings). Bays part at the posts, lines that are drawn, so one bay painted before
  // a crown and the next after it part along a post; a bay draws its first post, the run's last its last as well.
  const fences = busy && k >= DUO_GROUND.fenceMinK ? fenceRuns(scene.lots.flatMap((lot) => lot.rings), P, busyClear(), ring, { x0: f.x0, y0: f.y0 - 2, x1: f.x1, y1: f.y1 + 2 }) : [];
  const bays = fences.flatMap((run, ri) => run.slice(1).map((q, j) => ({ ri, q: [run[j], q], last: j + 2 === run.length })));
  const lwFence = 0.11 / 2 / k, F0 = S + plants.length;
  // (the bay's slab, past its posts by the line's half width at the run's own ends, not where it meets the next bay)
  const fenceBlock = ({ ri, q: [a, b], last }: (typeof bays)[number]): Solid3 => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, n = { x: -u.y * 0.03, y: u.x * 0.03 };
    const ea = a === fences[ri][0] ? lwFence : 0, eb = last ? lwFence : 0, a1 = { x: a.x - u.x * ea, y: a.y - u.y * ea }, b1 = { x: b.x + u.x * eb, y: b.y + u.y * eb };
    return { rings: [[{ x: a1.x + n.x, y: a1.y + n.y }, { x: b1.x + n.x, y: b1.y + n.y }, { x: b1.x - n.x, y: b1.y - n.y }, { x: a1.x - n.x, y: a1.y - n.y }]], z0: 0, z1: DUO_GROUND.fenceM.top + lwFence / cosE };
  };
  const fenceLines = ({ q, last }: (typeof bays)[number]): Stand['lines'] => {
    const F = DUO_GROUND.fenceM;
    return { paths: [q.map((p) => P(p, F.top)), q.map((p) => P(p, F.mid)), ...(last ? q : q.slice(0, 1)).map((p) => [P(p, 0), P(p, F.top)])], hw: lwFence };
  };
  // Flamingo's busy ground (scatterGround), and its hills among what stands: each an upright square to the view at the
  // middle of its oval, as wide as the oval and as high as its dome, from its oval's near rim, its line in, drawn as its
  // dome (its `shape`), laid first where nothing holds it back (rank 0). Laid on the ground under all that stands, a
  // fence behind a hill was drawn over it (Lidcombe's Flamingo, its busy pages). What stands behind a hill's middle
  // stands behind it, what stands in front of it before it: a tree by its trunk's side, over it where its foot is on
  // the hill's oval; a fence wholly, by the dome where its line passes the hill's middle (`oval`), painted whole over
  // the hill where its top stands before the dome there, under it where it runs into the dome or behind the middle.
  // The tufts, bushes and animals laid over a hill go with it, over it as on the ground.
  const busyNow = busy ? busySvg(f, k) : null, hillsNow = busyNow?.hills ?? [], H0 = F0 + bays.length;
  const hillBlock = (h: GroundHill): Solid3 => {
    const pen = h.pen * WT, A = h.w / 2 + pen, at = (u: number, v: number): XY => ({ x: h.p.x + r.x * u + d.x * v, y: h.p.y + r.y * u + d.y * v });
    return { rings: [[at(-A, -0.01), at(A, -0.01), at(A, 0.01), at(-A, 0.01)]], z0: -(h.b + pen) / cosE, z1: (h.top + pen) / cosE };
  };
  const things: Stand[] = [
    ...standing.map((it): Stand => ({ key: it.key, ...(it.blocks ? { blocks: it.blocks } : {}), ...(it.card ? { card: it.card(k) } : {}), pen: it.pen?.(k) ?? 0, ...(it.shape ? { shape: it.shape() } : {}), ...(it.tag ? { tag: it.tag } : {}) })),
    // (a hedge is drawn as a band with a rounded top, a fence as its rails and posts: neither as its slab, so neither
    // cuts a picture, which is taken whole on its trunk's side of it)
    ...plants.map((pl, j): Stand => (plantBlocks[j] ? { rank: 0, key: depth(pl.p), blocks: plantBlocks[j]!, pen: lwPlant * WT, slabDrawn: false } : { rank: 0, key: depth(pl.p), card: plantCard(pl) })),
    // (a fence is seen through: what it draws, its rails and posts as fenceD draws them, is where it cuts glass it
    // runs through)
    ...bays.map((bay): Stand => ({ rank: 0, key: depth({ x: (bay.q[0].x + bay.q[1].x) / 2, y: (bay.q[0].y + bay.q[1].y) / 2 }), blocks: [fenceBlock(bay)], pen: lwFence * WT, slabDrawn: false, lines: fenceLines(bay) })),
    // (a hill is drawn as its dome: there alone it hides what stands behind it)
    ...hillsNow.map((h): Stand => ({ rank: 0, key: depth(h.p), blocks: [hillBlock(h)], pen: h.pen * WT, slabDrawn: false, shape: [h.outline], oval: { p: h.p, a: h.w / 2, c: h.b / sinE, h: h.top / cosE } })),
  ];
  const ordered = standingOrder(things, view, { frame: f });
  scene.occlusionOut?.push(ordered);
  // (what the caller's key names only where it shows, `seenOut`: of the neighbours and their futures, not of what is
  // built; the trees, the people and the planting seen through, as townSeen's own caller has them)
  if (scene.seenOut) {
    const see = new Set(things.flatMap((th, i) => (th.card ? [i] : [])));
    const shows = (pick: (pr: Prism) => boolean) => prisms.some((pe, thing) => !pe.built && pe.group.some((pr) => pick(pr) && townSeen([{ rings: pr.rings, z0: pr.z0, z1: pr.z1, thing }], ordered, see, P, f, k)[0]));
    Object.assign(scene.seenOut, { unrecorded: shows((pr) => !!pr.dashed && !pr.ghost), future: shows((pr) => !!pr.ghost) });
  }
  // (one path of a kind: a tuft's, a shrub's of one green, a hedge's)
  const kindOf = (pl: PlantItem) => (pl.kind === 'shrub' ? `shrub${pl.g ?? 0}` : pl.kind);
  const plantRunSvg = (pls: PlantItem[]): string => {
    const K = KF_PLANT, w = (mm: number) => (mm / k).toFixed(3), dd = pls.map((pl) => pl.d).join(''), kind = pls[0].kind;
    if (kind === 'tuft') return `<g data-planted-ground><path data-plant-tufts d="${dd}" fill="none" stroke="${K.tuft}" stroke-width="${w(0.14)}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    if (kind === 'hedge') return `<g data-planted-ground><path data-plant-hedges d="${dd}" fill="#ffffff" stroke="${K.hedge.green}" stroke-width="${w(K.lineMm)}" stroke-linejoin="round"/></g>`;
    const g = K.greens[pls[0].g ?? 0];
    return `<g data-planted-ground><path data-plant-shrubs d="${dd}" fill="#ffffff" stroke="${g}" stroke-width="${w(K.lineMm)}" stroke-linejoin="round"/><path d="${pls.map((pl) => pl.inner ?? '').join('')}" fill="none" stroke="${g}" stroke-width="${w(K.lineMm * 0.7)}" stroke-linecap="round"/></g>`;
  };
  const runs = batchRuns(ordered.order.map((i) => ({ kind: i >= S && i < H0 && !ordered.hide[i] ? (i >= F0 ? 'fence' : kindOf(plants[i - S])) : null, bb: ordered.boxes[i] })), 0.3 / k);
  // (each tuft, bush or animal laid over hills, over the one of them painted last; a hill's cut made in a box that holds them)
  const paintedAt = new Map(ordered.order.map((i, n) => [i, n] as const)), hillBits: GroundBit[][] = hillsNow.map(() => []);
  for (const bt of busyNow?.bits ?? []) hillBits[bt.hills.reduce((a, b) => ((paintedAt.get(H0 + b) ?? -1) > (paintedAt.get(H0 + a) ?? -1) ? b : a))].push(bt);
  const hillSvg = (j: number) => hillsNow[j].svg + busyNow!.bitsSvg(hillBits[j]);
  const withBits = (j: number, b: BB | null): BB | null => (b ? hillBits[j].reduce((u, { box: q }) => ({ x0: Math.min(u.x0, q.x0), y0: Math.min(u.y0, q.y0), x1: Math.max(u.x1, q.x1), y1: Math.max(u.y1, q.y1) }), b) : null);
  // (bays painted in one path, those that follow each other along a run as one line, as the run is drawn whole)
  const fenceRunSvg = (js: number[]) => {
    const by = [...js].sort((a, b) => a - b), d: string[] = [];
    for (let a = 0, b = 0; a < by.length; a = ++b) {
      while (b + 1 < by.length && by[b + 1] === by[b] + 1 && bays[by[b + 1]].ri === bays[by[a]].ri) b++;
      d.push(fenceD([...by.slice(a, b + 1).map((j) => bays[j].q[0]), bays[by[b]].q[1]], P, bays[by[b]].last));
    }
    return fencePath(d.join(''), k);
  };
  // (each thing as painted, for the sink: its own picture and its cut; or, `unseen`, not drawn at all)
  const painted: { i: number; svg?: string; clip?: string; unseen?: boolean }[] = [];
  const standingSvg: string[] = [];
  for (const run of runs) {
    const members = run.map((e) => ordered.order[e]), i = members[0];
    if (i >= S && i < H0 && !ordered.hide[i]) { standingSvg.push(i >= F0 ? fenceRunSvg(members.map((m) => m - F0)) : plantRunSvg(members.map((m) => plants[m - S]))); for (const m of members) painted.push({ i: m }); continue; }
    // (the box a cut is made in: a picture's card, a little over; a solid's outline and its lines, and a vehicle's patch on the road)
    // (a glass with its creases, where it runs into a building, drawn with it and cut as it is: each lies where the glass is seen)
    const cr = i < S ? ordered.creases[i] : null;
    const own = i < S ? standing[i].svg() + (cr && standing[i].crease ? standing[i].crease!(cr) : '') : i >= H0 ? hillSvg(i - H0) : i >= F0 ? fenceRunSvg([i - F0]) : plantRunSvg([plants[i - S]]), made: { d?: string; rings?: [number, number][][] } = {};
    const cutIn = grow(ordered.boxes[i], things[i].card ? (0.35 * WT) / k : (things[i].pen ?? 0) + 0.6);
    const sv = cut(own, ordered.hide[i], i >= H0 ? withBits(i - H0, cutIn) : cutIn, made);
    // (all that is left of it outside the frame, its box just in it: hidden wherever the drawing shows, so not drawn;
    // kept for the sink all the same, unseen, with its cut, so a check reads where it stands and that none of it shows)
    if (made.rings) {
      const pts = made.rings.flat();
      if (!pts.some(([x]) => x >= f.x0) || !pts.some(([x]) => x <= f.x1) || !pts.some(([, y]) => y >= f.y0) || !pts.some(([, y]) => y <= f.y1)) { if (sink) painted.push({ i, svg: own, clip: made.d ?? '', unseen: true }); continue; }
    }
    standingSvg.push(sv);
    painted.push({ i, svg: own, ...(made.d ? { clip: made.d } : {}) });
  }
  parts[standingAt] = standingSvg.join('');
  let groundSvg = ground.join(''), partsSvg = parts.join('');
  if (heron) {
    const roadD = cw.polygons.map((rings) => rings.map((rg) => poly(rg.map((p) => P(p, 0)))).join('')).join('');
    const ovals = shadeOvals.filter((o) => o.x + o.rx >= f.x0 && o.x - o.rx <= f.x1 && o.y + o.ry >= f.y0 && o.y - o.ry <= f.y1)
      .map((o) => `M${(o.x - o.rx).toFixed(2)},${o.y.toFixed(2)}a${o.rx.toFixed(2)},${o.ry.toFixed(2)} 0 1,0 ${(2 * o.rx).toFixed(2)},0a${o.rx.toFixed(2)},${o.ry.toFixed(2)} 0 1,0 ${(-2 * o.rx).toFixed(2)},0Z`).join('');
    groundSvg = groundSvg.replace(HOLE.lots, groundHatch('lawn', lawnD.join(''), 'evenodd', f, k, id) + groundHatch('yard', yardD.join(''), 'nonzero', f, k, id))
      .replace(HOLE.road, groundHatch('road', roadD, 'evenodd', f, k, id));
    partsSvg = partsSvg.replace(HOLE.shade, groundHatch('shade', ovals, 'nonzero', f, k, id));
  }
  if (busyNow) { groundSvg = groundSvg.replace(HOLE.busy, busyNow.ground); if (busyNow.sky) over.push(busyNow.sky); }
  // Kingfisher's town in colour: each neighbour's group marked with what a key names it by (its line's colour, its
  // zone, a strata scheme's line round it) where some of it is seen; one cut away past the frame, or hidden behind
  // what stands nearer, `data-unseen`, so a key names only what shows (Lidcombe's ochre houses were keyed and none
  // was seen: they stood past the frame).
  if (townGroups.length) {
    const thingOf = new Map(prisms.map((pe, i) => [pe.town, i] as const));
    const see = new Set(things.flatMap((th, i) => (th.card ? [i] : [])));
    const seen = townSeen(townGroups.map((tg, t) => ({ rings: tg.rings, z1: tg.z1, thing: thingOf.get(t) ?? -1 })), ordered, see, P, f, k);
    partsSvg = partsSvg.replace(/<g data-neighbour="1" data-nb="(\d+)">/g, (_, n: string) => {
      const tg = townGroups[Number(n)];
      if (!seen[Number(n)]) return '<g data-neighbour="1" data-unseen="1">';
      return `<g data-neighbour="1"${tg.pen ? ` data-pen="${tg.pen}"` : ''}${tg.zone ? ` data-zone="${esc(tg.zone)}"` : ''}${tg.strata ? ' data-strata="1"' : ''}>`;
    });
  }
  // The walls' hatches (a line model's toned prisms, Canary's shaded walls): lines rising to the right at 45°, on
  // one grid across the drawing so neighbouring faces' lines meet, each face's over its own box alone and clipped to
  // it; none for a face outside the frame. Lines, not a pattern fill, which the print would rasterise.
  partsSvg = partsSvg.replace(/<!--axo:fh(\d+)-->/g, (_, n: string) => {
    const j = faceHatches[Number(n)];
    const xs = j.pts.map((q) => q[0]), ys = j.pts.map((q) => q[1]);
    const x0 = Math.max(f.x0, Math.min(...xs)), x1 = Math.min(f.x1, Math.max(...xs)), y0 = Math.max(f.y0, Math.min(...ys)), y1 = Math.min(f.y1, Math.max(...ys));
    if (!(x1 > x0 && y1 > y0)) return '';
    const step = (j.pitch / k) * Math.SQRT2, d: string[] = [];
    for (let c = Math.ceil((x0 + y0) / step) * step; c <= x1 + y1; c += step) d.push(`M${(c - y1).toFixed(2)},${y1.toFixed(2)}L${(c - y0).toFixed(2)},${y0.toFixed(2)}`);
    return d.length ? `<clipPath id="axo-fh${n}-${id}"><path d="${j.d}" clip-rule="evenodd"/></clipPath><g data-face-hatch clip-path="url(#axo-fh${n}-${id})"><path d="${d.join('')}" fill="none" stroke="${j.ink ?? LINE.edge}" stroke-width="${(j.w / k).toFixed(4)}"/></g>` : '';
  });
  // The strokes scale with the scene, but for a line model's buildings, whose widths are set on paper (LINE_MM).
  const drawn = `<defs>${stampDefs.join('')}${[...peopleDefs.values()].join('')}${[...riderDefs.values()].join('')}<clipPath id="axo-${id}"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath></defs>
    <g clip-path="url(#axo-${id})"><g transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${k.toFixed(4)})">
    <g style="vector-effect:non-scaling-stroke">${groundSvg}${partsSvg}${over.join('')}</g></g></g>${notes.join('')}`;
  const result = line || drawn.includes('@@pw') ? resolvePaper(drawn, k) : drawn;
  if (sink) {
    // (everything that stands, the planting among it, in the order painted: each with its cut and its card; a tree's,
    // a figure's, a tuft's or a shrub's picture as drawn, the drawing's units, a crown's stamp as the box it is drawn in)
    // (a figure's picture, painted or in line: the box its def covers at a scale of one, its lines in, written on its
    // <use> as data-box for the check that it lies within its card)
    const defOf = new Map([...peopleDefs.values(), ...riderDefs.values()].map((m) => [/id="([^"]+)"/.exec(m)![1], m] as const));
    const figureBox = (markup: string) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, lw = 0;
      const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
      for (const m of markup.matchAll(/<(image|rect|ellipse|circle|path)\b([^>]*)>/g)) {
        const a: Record<string, number> = {}, d = /\sd="([^"]*)"/.exec(m[2])?.[1];
        for (const q of m[2].matchAll(/\s(x|y|width|height|cx|cy|rx|ry|r|stroke-width)="(-?[\d.]+)"/g)) a[q[1]] = Number(q[2]);
        lw = Math.max(lw, (a['stroke-width'] ?? 0) / 2);
        if (m[1] === 'image' || m[1] === 'rect') { add(a.x ?? 0, a.y ?? 0); add((a.x ?? 0) + (a.width ?? 0), (a.y ?? 0) + (a.height ?? 0)); }
        else if (m[1] === 'path' && d) for (const q of d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)) add(Number(q[1]), Number(q[2]));
        else { const rx = a.rx ?? a.r ?? 0, ry = a.ry ?? a.r ?? 0; add((a.cx ?? 0) - rx, (a.cy ?? 0) - ry); add((a.cx ?? 0) + rx, (a.cy ?? 0) + ry); }
      }
      return { x0: x0 - lw, y0: y0 - lw, x1: x1 + lw, y1: y1 + lw };
    };
    const auditSvg = (sv: string) => sv.replace(/<use href="#([^"]+)" transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)(?:,([-\d.]+))?\)"\/>/g, (m, sid: string, x: string, y: string, sx: string, sy?: string) => {
      const b = stampBox.get(sid);
      if (!b) {
        const def = defOf.get(sid);
        if (!def) return m;
        const f = figureBox(def), ax = Number(sx), ay = Math.abs(Number(sy ?? sx)), X = Number(x), Y = Number(y);
        const [u0, u1] = ax < 0 ? [X + f.x1 * ax, X + f.x0 * ax] : [X + f.x0 * ax, X + f.x1 * ax];
        return m.replace('/>', ` data-box="${u0.toFixed(3)},${(Y + f.y0 * ay).toFixed(3)},${u1.toFixed(3)},${(Y + f.y1 * ay).toFixed(3)}"/>`);
      }
      const ax = Math.abs(Number(sx)), ay = Math.abs(Number(sy ?? sx)), x0 = Number(sx) < 0 ? Number(x) - (b.x + b.w) * ax : Number(x) + b.x * ax;
      return `<rect x="${x0.toFixed(3)}" y="${(Number(y) + b.y * ay).toFixed(3)}" width="${(b.w * ax).toFixed(3)}" height="${(b.h * ay).toFixed(3)}"/>`;
    });
    // (each thing's own SVG as painted, for a check of where its cut runs: a picture a <use> places written out where it
    // stands, the def's markup under the use's transform; a plant or a fence painted in a run, as its own run of one)
    const defs = new Map([...stampDefs, ...peopleDefs.values(), ...riderDefs.values()].map((m) => [/id="([^"]+)"/.exec(m)![1], m.replace(/\sid="[^"]+"/, '')] as const));
    const writeOut = (sv: string) => sv.replace(/<use href="#([^"]+)" transform="([^"]+)"\/>/g, (m, sid: string, tr: string) => (defs.has(sid) ? `<g transform="${tr}">${defs.get(sid)}</g>` : m));
    const drawnOf = (i: number, svg?: string) => writeOut(resolvePaper(svg ?? (i >= F0 ? fenceRunSvg([i - F0]) : plantRunSvg([plants[i - S]])), k));
    const items = painted.map(({ i, svg, clip, unseen }, n): AuditItem => {
      const th = things[i], extra = { order: n, ...(clip != null ? { clip } : {}), ...(unseen ? { unseen } : {}), ...(th.card ? { card: th.card } : {}), drawn: drawnOf(i, svg) };
      if (i >= H0) { const h = hillsNow[i - H0]; return { kind: 'hill', key: th.key, p: h.p, svg: h.svg, blocks: (th.blocks ?? []).map((b) => ({ rings: b.rings, z0: b.z0, z1: b.z1 })), ...extra }; }
      if (i >= F0) return { kind: 'fence', key: th.key, run: fences[bays[i - F0].ri], blocks: (th.blocks ?? []).map((b) => ({ rings: b.rings, z0: b.z0, z1: b.z1 })), ...extra };
      if (i >= S) {
        const pl = plants[i - S], key = th.key;
        if (pl.kind === 'hedge') return { kind: 'hedge', key, run: pl.run, h: pl.h, blocks: (th.blocks ?? []).map((b) => ({ rings: b.rings, z0: b.z0, z1: b.z1 })), ...extra };
        return { kind: pl.kind, key, p: pl.p, svg: pl.kind === 'tuft' ? `<path d="${pl.d}" fill="none" stroke="#000" stroke-width="${(0.14 / k).toFixed(3)}"/>` : `<path d="${pl.d}" fill="#ffffff" stroke="#000" stroke-width="${(KF_PLANT.lineMm / k).toFixed(3)}"/>`, ...extra };
      }
      const g = standing[i].geo?.() ?? ({ kind: 'insert', key: th.key, at: { x: 0, y: 0 } } as AuditItem);
      return { ...g, ...extra, ...((g.kind === 'tree' || g.kind === 'person' || g.kind === 'bike') && svg ? { svg: auditSvg(resolvePaper(svg, k)) } : {}) } as AuditItem;
    });
    sink.drawings.push({
      id, n: sink.drawings.length, box: { x: box.x, y: box.y, w: box.w, h: box.h }, k, tx, ty, d, r, sinE, cosE, frame: f, camera: scene.camera ?? null, fitGiven: !!scene.fit, theme: tpl().id,
      items, plant: [], stats: { ...ordered.stats, clipFailures: clipFailures() - failed0, refused: refusedShapes() - refused0 }, bytes: result.length,
    });
  }
  return result;
}
