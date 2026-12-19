// SUN EYE VIEWS — every path seen from the sun on one spread, each path in views of its own.
//
// Z. 2026-12, of the deck's sun pages: "sun eye views, i am not very convinced if they should be there, if so - 1 for
// sun eye view for all options - same layout as shadow diagram. 8.th image in right bottom will show the building from
// south showing the sun path around probably".
//
// The page then drew every path into the same eight views, the larger first and the smaller over it, the whole site
// laid into the town at one depth. A lower path stood over the walls of a taller one in front of it, the two buildings
// of the path reshaped to comply were laid one over the other the wrong way round, and four hatches over each other
// could not be read. Z. 2026-12, of the 10 am view: "there are still issues with wrong overlaying. reshape to comply is
// not layed properly. also you cant really read much from this. keep the same graphical langguage. just try to find
// solution so you can see all options". And of the solar page beside it, whose figures stood in a table of their own:
// "i think they should be kind of writen in diagram. smaller numbers maybe".
//
// So the page is small multiples: a band a path, each the same eight views, the seven along the sun's rays on 21 June,
// 9 am to 3 pm on the hour (massingScene with a sun camera: the town in the views' light grey, what stands on the site
// darker, the path hatched in its ink over the pale fill and outlined, dashed, in its ink), then the eighth, the
// building from the south under the sun's path of that day, the equinox's and the winter solstice's fainter. Paths
// that build the same envelope share a band. Three bands or more stand a row each, eight views across the spread;
// one or two, each in two rows of four, the views the larger. Every view from the sun is at one scale, stated once.
// Each view is drawn in true depth, face by face (eyeView): the path's nearer faces over its farther ones, what
// stands hidden where the path stands in front of it, the path over the town behind it, and a neighbour between the
// sun and the path over the part of the path it shades (each face cut where the town stands in front of it). Two faces
// are ordered only where their shapes overlap on the paper: ordered wherever the boxes round them met, a tier's side
// wall and the podium's front wall under it, which never meet, tied faces in a ring, and the podium's roof was painted
// over the tower's long wall (paintOrder). The figures are written in the drawing, small: in each view's corner the share of the path's facade in sun at the hour,
// on each band's label its share with the hours ADG 4A-1 asks over the day, the solar analysis's figure.
//
// In Canary the paths are flat colour (flatPaths in feasibilitySheet.ts; Z. 2026-12: "the shadow analysis and sun eye
// view for canary could be different. colourfull withoth hatches like that"): a path's envelope is a solid volume, its
// roof its colour and its walls a darker tone of it, in black lines, with no hatch and no dashed outline; the town
// round it white in a black line (a longer dash where a neighbour's height is not recorded), its walls a very light
// grey, what stands on the site the grey it is elsewhere, so the colour on the page is the paths'. Paths that share
// a band: the roof in the first's colour, the walls in the other's. The colours are light (pathLook's fill; Z.
// 2026-12, of the dark inks they were: "canary is too dark. use different colours for shadow and sun eye", "ideally
// some from the pallete we have"), and a wall is toned toward its path's own darker tone, not toward black.

import * as polyclip from 'polyclip-ts';
import { FRAME, WIDE, frameOn, acrossFold } from './slideFrame.js';
import { terse } from './terse.js';
import { esc } from './chrome.js';
import { tpl, deckLook, mix } from './template.js';
import { INK, flamingoShade } from './atlasKit.js';
import { drawAxonometric, kfLine, KF_LINE, type AxoScene } from './axonometric.js';
import { sunBands } from './facadeElevation.js';
import { solarStrips, facadeShare } from './feasibilitySolar.js';
import type { Slide } from './slides.js';
import { civilToUtc, sunPosition } from '../lib/solar.js';
import { winterSun, MID_WINTER, ON_THE_HOUR } from '../lib/solarAccess.js';
import type { XY, FeasibilityResult } from '../lib/feasibility.js';
import {
  comparedPaths as deckCompared, studyFor, standingOf, siteLonLat, massingScene, storeyZ, sunRule, subtitleOf, inks, SAYS_INK, clock, m1, siteLineInk, siteDash, shadowKey, pathDash,
  PAGE_X, PAGE_W, PAGE_H, SHADOW_FLAT, SHADOW_KF, kfWide, onSiteInk, SOLAR_TOWN, TEST_NAME, UNKNOWN_HEIGHT_M, scaleWords, tied,
  type FeasibilityBundle, type FeasibilityStudy, type PathSun, type Path, type Scenario,
} from './feasibilitySheet.js';

/** A drawn path and its place in the deck, as deckOrder hands the shadow page its paths. */
export type DeckEntry = { p: Path; page: number; test?: { p: Path; ps: PathSun } };

/** A path compared on the every-path pages, in its colours. */
export interface ComparedPath { id: Scenario['id']; key: string; page: number; y: FeasibilityResult; ps: PathSun; ink: string; fill: string; lead: boolean; /** The angle of its hatch, degrees, and the dashes of its line, mm (pathLook). */ angle: number; dash: number[]; /** Drawn in its colour (`fill`), flat, with no hatch (flatPaths in feasibilitySheet.ts); its ink is then the darker tone of it. */ flat?: boolean }

/**
 * The paths the every-path pages compare (shadow, sun eye, solar), each in its ink, by the one rule they share so the
 * pages agree: deckOrder's paths that have a test, in deck order, what stands left out; the lead is the path within
 * the controls where it is compared, else the first; each path in its own ink whatever is compared beside it, and in
 * Heron its own hatch and dashes (pathLook in feasibilitySheet.ts). Every path is hatched in its ink over the one
 * pale fill, outlined dashed in it, none solid (Z. 2026-12, of the shadow diagram: "you presented option with
 * hatches without blue fill - I like that one more than the current one").
 */
export function comparedPaths(entries: DeckEntry[]): ComparedPath[] {
  const compared = entries.filter((e) => e.test && e.p.sc.id !== 'standsToday');
  const lead = compared.find((e) => e.p.sc.id === 'withinControls') ?? compared[0];
  // (the looks the deck's own rule gives, render/feasibilitySheet.ts comparedPaths, so the three every-path pages agree)
  const lookOf = new Map(deckCompared(entries).map((c) => [c.id as Scenario['id'], c]));
  return compared.map((e) => {
    const { ink, angle, dash, flat, fill } = lookOf.get(e.p.sc.id)!;
    return { id: e.p.sc.id, key: e.p.sc.id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`), page: e.page, y: e.test!.ps.y, ps: e.test!.ps, ink, angle, dash, fill: fill ?? INK.blue.light, lead: e === lead, ...(flat ? { flat } : {}) };
  });
}

/**
 * The dashed hatch of the shadow page (hatchOf in shadowHours), in a path's ink, at its angle (45° but in Heron). Two
 * paths drawn as one (they build the same envelope) each take every other line, `pitch` 3 and the second `shift`ed
 * half of it, so the lines of the two inks alternate where their angles are one.
 */
/**
 * The dashes of the outline of the `j`th of the paths a band draws, as stroke-dasharray writes them: its own path's
 * line (pathLook's dashes) where it draws one path; where it draws two or more (they build the same envelope), each
 * takes its turn round the line, its own dashes once and then a gap as long as the others' (a dash of nothing at
 * each end of the gap), so every path's ink is on the outline as it is in the hatch and its swatch over the band.
 */
export const outlineDash = (cps: { dash: number[] }[], j: number): string => {
  if (cps.length < 2) return pathDash(cps[j].dash);
  const once = cps.map((cp) => (cp.dash.length % 2 ? [...cp.dash, ...cp.dash] : cp.dash)), len = once.map((ds) => ds.reduce((t, x) => t + x, 0));
  const before = len.slice(0, j).reduce((t, x) => t + x, 0), after = len.slice(j + 1).reduce((t, x) => t + x, 0);
  return pathDash([0, before, ...once[j], 0, after]);
};

const hatchOf = (pid: string, ink: string, angle = 45, pitch = 1.5, shift = 0) => `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="${pitch}" height="1.5" patternTransform="rotate(${angle})${shift ? ` translate(${shift},0)` : ''}"><path d="M${pitch / 2},0V1.5" fill="none" stroke="${ink}" stroke-width="0.2" stroke-dasharray="1 0.5"/></pattern>`;

/**
 * The town round a path drawn in flat colour (Canary): white roofs on white ground, the walls a very light grey, in a
 * black line, so the paths' colours carry the page. `unrecorded`: the dashes of a neighbour whose height is not
 * recorded, mm. The town's own dashes (0.8, 0.6) are a grey stitch on grey; in black on white, where no height is
 * recorded round the site (Manly), they were a page of stitches louder than the paths, so the dash is longer.
 */
const FLAT_TOWN = { roof: '#ffffff', wall: '#d9d9d9', line: '#111111', unrecorded: '2,0.8' };
/**
 * A path drawn in flat colour: its roof its colour, its walls that colour toned toward the darker tone its line is
 * drawn in (its ink), by `wall[0]` turned full to the sun and by `wall[1]` more turned from it; its edges and the
 * outline round it in a black line, mm. Toward its own darker tone and not toward black: a wall stays its path's
 * colour, and light (L* 49 or over; Z. 2026-12: "canary is too dark. use different colours for shadow and sun eye").
 */
const FLAT_PATH = { wall: [0.3, 0.25], line: '#111111', edge: 0.12, outline: 0.3 };
/** A wall of a path drawn in flat colour, by how far it is turned from the sun (0 full to it, 1 away). */
export const flatWall = (cp: { fill: string; ink: string }, away: number) => mix(cp.fill, cp.ink, FLAT_PATH.wall[0] + FLAT_PATH.wall[1] * away);
/** How much town round the site the scene reads for a view from the sun, metres (the frame is the caller's fit). */
const EYE_FOCUS_M = 6;
/** A view's frame: how far the town shows round the site and the buildings on it at the least, on paper, mm. */
const EYE_MARGIN = 2.6;
/** The view from the south: the camera due south, raised this far; at Sydney's latitude 25° keeps the winter arc clear of the summer's, which a camera along the earth's axis (34° up) would lay one over the other. */
const SOUTH = { azimuthDeg: 180, elevationDeg: 25 };
/** The sun's path: its line, its hours' suns and the hour written in each, the reference days' lines, on paper, mm; drawn small, the view being small (Z.: "smaller numbers maybe"). */
const SUN_PATH = { line: 0.35, dashed: 0.25, dash: [1, 0.7], ref: 0.2, dot: 1.25, words: 1.6 };
/** The scales a view is drawn at, the largest that fits: the page states it, so it is one an architect reads. */
const SCALES = [200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000, 5000, 6000, 7500, 10000, 12500, 15000, 20000];
/** How far the town's outline is kept round a building that stands in front of the path, on paper, mm: its edge keeps its full width over the path. */
const TOWN_EDGE = 0.12;
/** How far a face of the site painted out of turn is cut round one of the site's that stands in front of it, mm: half that face's line, kept whole. */
const SITE_EDGE = 0.06;
/** How far the path's dashed outline stops short of what hides it, mm: half its width and a little. */
const OUTLINE_CLEAR = 0.25;

interface Solid { rings: XY[][]; z0: number; z1: number }
interface Pt2 { x: number; y: number }
type Fit = { k: number; tx: number; ty: number };
type Geom = number[][][][];
type Box = { x0: number; y0: number; x1: number; y1: number };

const rad = (d: number) => (d * Math.PI) / 180;
const dot = (p: XY, q: XY) => p.x * q.x + p.y * q.y;
const signed = (pts: Pt2[]) => pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p.x * q.y - q.x * p.y; }, 0) / 2;
const inRing = (p: XY, rg: XY[]): boolean => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if (rg[i].y > p.y !== rg[j].y > p.y && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) inside = !inside;
  return inside;
};
const inRings = (p: XY, rings: XY[][]) => rings.reduce((k, rg) => k + (inRing(p, rg) ? 1 : 0), 0) % 2 === 1;
const boxOf = (pts: Pt2[]): Box => pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const boxesMeet = (a: Box, b: Box, m = 1e-4) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.y0 < b.y1 - m && b.y0 < a.y1 - m;
const closed = (rg: Pt2[]) => [...rg.map((p) => [p.x, p.y]), [rg[0].x, rg[0].y]];
const geomOf = (rings: Pt2[][]): Geom => [rings.filter((rg) => rg.length >= 3).map(closed)];
const ringsOf = (g: Geom): Pt2[][][] => g.map((pg) => pg.map((rg) => rg.slice(0, -1).map(([x, y]) => ({ x, y }))));
const geomArea = (g: Geom) => g.reduce((t, pg) => t + pg.reduce((u, rg, i) => u + (i ? -1 : 1) * Math.abs(signed(rg.slice(0, -1).map(([x, y]) => ({ x, y })))), 0), 0);
const dOf = (pts: Pt2[]) => `M${pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('L')}Z`;
const lineOf = (pts: Pt2[]) => `M${pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('L')}`;
/** Polygons joined, or what is left of `a` with `b` taken out; an empty answer where the geometry will not resolve. */
const join = (gs: Geom[]): Geom => { const live = gs.filter((g) => g.length); if (live.length < 2) return live[0] ?? []; try { return polyclip.union(live[0] as never, ...(live.slice(1) as never[])) as unknown as Geom; } catch { return live.reduce<Geom>((t, g) => [...t, ...g], []); } };
const less = (a: Geom, b: Geom): Geom => { if (!a.length || !b.length) return a; try { return polyclip.difference(a as never, b as never) as unknown as Geom; } catch { return a; } };
const both = (a: Geom, b: Geom): Geom => { if (!a.length || !b.length) return []; try { return polyclip.intersection(a as never, b as never) as unknown as Geom; } catch { return []; } };

/** A footprint's rings as one region: a ring inside another a hole in it, as the roof's even-odd fill draws it. */
const footprintOf = (rings: XY[][]): Geom => {
  const live = rings.filter((rg) => rg.length >= 3);
  if (!live.length) return [];
  try { return live.slice(1).reduce<Geom>((acc, rg) => polyclip.xor(acc as never, geomOf([rg]) as never) as unknown as Geom, geomOf([live[0]])); } catch { return geomOf([live[0]]); }
};

/** A path's tiers as solids, as massingScene builds them. */
const solidsOf = (y: FeasibilityResult): Solid[] => {
  const z = storeyZ(y);
  return y.tiers.flatMap((t) => {
    const top = Math.min(t.to, y.storeys), rings = t.plate.filter((rg) => rg.length >= 3);
    return top >= t.from && rings.length ? [{ rings, z0: z.bottom(t.from), z1: z.top(top) }] : [];
  });
};

/**
 * A path as one model: its tiers joined at each height, so two tiers that overlap are one volume and not two that
 * cut each other, each piece of it a footprint between two heights (a tier's levels), run on up while the piece over
 * it is the same: a building of the path is one volume to its own roof, whatever the others beside it do.
 */
function modelOf(solids: Solid[]): Solid[] {
  const zs = [...new Set(solids.flatMap((s) => [s.z0, s.z1]).map((z) => Number(z.toFixed(4))))].sort((a, c) => a - c);
  const pieces: { g: Geom; z0: number; z1: number; area: number }[] = [];
  const same = (p: Geom, q: Geom) => { try { return geomArea(polyclip.xor(p as never, q as never) as unknown as Geom) < 1e-3; } catch { return false; } };
  let below: typeof pieces = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i], zb = zs[i + 1];
    const g = join(solids.filter((s) => s.z0 <= za + 1e-6 && s.z1 >= zb - 1e-6).map((s) => footprintOf(s.rings)));
    below = g.map((pg) => {
      const one: Geom = [pg], area = geomArea(one);
      const was = below.find((p) => Math.abs(p.z1 - za) < 1e-6 && Math.abs(p.area - area) < 1e-3 && same(p.g, one));
      if (was) { was.z1 = zb; return was; }
      const piece = { g: one, z0: za, z1: zb, area };
      pieces.push(piece);
      return piece;
    });
  }
  return pieces.map((pc) => ({ rings: ringsOf(pc.g)[0], z0: pc.z0, z1: pc.z1 }));
}

/**
 * What stands on the site, as the shadow page casts it (its recorded height, its storeys at 3.1 m, two storeys where
 * neither is recorded), where the path does not build: what the path builds over is gone from its views.
 */
function standingModel(b: FeasibilityBundle, s: FeasibilityStudy, path: Solid[]): Solid[] {
  const over = join(path.map((sol) => footprintOf(sol.rings)));
  return standingOf(b, s).flatMap((e) => {
    const z1 = e.heightM ?? (e.storeys ? e.storeys * 3.1 : UNKNOWN_HEIGHT_M);
    return ringsOf(less(footprintOf(e.rings), over)).filter((pg) => geomArea([pg.map(closed)]) > 0.5).map((pg) => ({ rings: pg, z0: 0, z1 }));
  });
}

/**
 * The projection drawAxonometric draws a view from a camera in: the camera at a bearing and a height over the horizon,
 * orthographic. `d` is the way it looks, level; `r` the paper's right.
 */
function viewOf(cam: { azimuthDeg: number; elevationDeg: number }) {
  const c = { x: Math.sin(rad(cam.azimuthDeg)), y: Math.cos(rad(cam.azimuthDeg)) }, d = { x: -c.x, y: -c.y }, r = { x: d.y, y: -d.x };
  const sinE = Math.sin(rad(cam.elevationDeg)), cosE = Math.cos(rad(cam.elevationDeg));
  const P = (p: XY, z: number): [number, number] => [p.x * r.x + p.y * r.y, -((p.x * d.x + p.y * d.y) * sinE + z * cosE)];
  return { d, r, sinE, cosE, P, depth: (p: XY) => p.x * d.x + p.y * d.y };
}
type View = ReturnType<typeof viewOf>;
/** The fit that sets `pts` (projected, metres) in the middle of a box, at `k` or the largest that holds them; to two and four places, as drawAxonometric takes it. */
function fitTo(pts: [number, number][], box: { x: number; y: number; w: number; h: number }, k?: number): Fit {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kk = k ?? Math.min(box.w / (x1 - x0 || 1), box.h / (y1 - y0 || 1));
  return { k: Number(kk.toFixed(4)), tx: Number((box.x + (box.w - (x1 - x0) * kk) / 2 - x0 * kk).toFixed(2)), ty: Number((box.y + (box.h - (y1 - y0) * kk) / 2 - y0 * kk).toFixed(2)) };
}
const onCell = (v: View, f: Fit) => (p: XY, z: number): Pt2 => { const [x, y] = v.P(p, z); return { x: x * f.k + f.tx, y: y * f.k + f.ty }; };

/** A face a view draws: a wall turned to the camera (its foot `a` to `b`, `z0` to `z1`) or a roof (its rings at `z1`), on paper. */
export interface EyeFace {
  kind: 'wall' | 'roof'; who: 'path' | 'stands' | 'town'; z0: number; z1: number; a: XY; b: XY; rings: XY[][]; /** How squarely a wall turns to the camera, 1 full to it. */ turn: number;
  paper: Pt2[][]; box: Box; far: number; /** The solid it belongs to, among its kind. */ solid: number;
  /** Whether its shape on the paper is one convex ring (a wall always is). */ convex: boolean;
  /** A roof cut in pieces (cutRoof): for each edge of each ring, whether it is a cut through the roof, drawn in no line. */ seams?: boolean[][];
}

/** Whether a ring turns one way all the way round. */
const isConvex = (rg: Pt2[]) => {
  let turn = 0;
  for (let i = 0; i < rg.length; i++) {
    const p = rg[i], q = rg[(i + 1) % rg.length], r = rg[(i + 2) % rg.length], c = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    if (Math.abs(c) < 1e-9) continue;
    if (turn && Math.sign(c) !== turn) return false;
    turn = Math.sign(c);
  }
  return true;
};
/** A roof's face, its rings at its height on the paper. */
function roofFace(rings: XY[][], z: number, who: EyeFace['who'], solid: number, v: View, at: (p: XY, z: number) => Pt2, seams?: boolean[][]): EyeFace {
  const paper = rings.map((rg) => rg.map((p) => at(p, z))), pts = rings[0];
  return { kind: 'roof', who, z0: z, z1: z, a: pts[0], b: pts[0], rings, turn: 0, paper, box: boxOf(paper.flat()), far: pts.reduce((t, p) => t + v.depth(p), 0) / pts.length, solid, convex: rings.length === 1 && isConvex(paper[0]), ...(seams ? { seams } : {}) };
}

/** A solid's faces as the camera sees them: each wall turned to it (the solid on the left of its foot), and the roof. */
function facesOf(sol: Solid, v: View, at: (p: XY, z: number) => Pt2, who: EyeFace['who'], solid: number): EyeFace[] {
  const out: EyeFace[] = [];
  // (the outer ring anticlockwise, the holes clockwise: the solid always on the left)
  const rings = sol.rings.filter((rg) => rg.length >= 3).map((rg, i) => { const ccw = signed(rg) > 0; return (i === 0) === ccw ? rg : [...rg].reverse(); });
  for (const rg of rings) rg.forEach((p, i) => {
    const q = rg[(i + 1) % rg.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy);
    if (l < 1e-6) return;
    const facing = (dy / l) * v.d.x + (-dx / l) * v.d.y;
    if (facing > -1e-6) return;
    const paper = [at(p, sol.z0), at(q, sol.z0), at(q, sol.z1), at(p, sol.z1)];
    out.push({ kind: 'wall', who, z0: sol.z0, z1: sol.z1, a: p, b: q, rings: [], turn: -facing, paper: [paper], box: boxOf(paper), far: v.depth({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }), solid, convex: true });
  });
  if (rings.length) out.push(roofFace(rings, sol.z1, who, solid, v, at));
  return out;
}

/** Where a wall's foot crosses the line of the paper at `u` across it, and how deep it lies there. */
const depthAt = (f: EyeFace, u: number, v: View) => {
  const ua = dot(f.a, v.r), ub = dot(f.b, v.r), t = Math.abs(ub - ua) < 1e-9 ? 0.5 : (u - ua) / (ub - ua);
  return dot({ x: f.a.x + (f.b.x - f.a.x) * t, y: f.a.y + (f.b.y - f.a.y) * t }, v.d);
};
/** A roof lies in front of a wall's foot, behind it, on both sides of it (BOTH) or on neither (0), across the paper where both lie. */
const BOTH = 2;
/**
 * Which side of a wall's foot a roof lies on, across the paper where both lie (the band of the paper the wall stands
 * in): -1 in front of it, nearer the camera, 1 behind it, BOTH where it lies on both sides, 0 where it only touches the
 * band or the foot's line. Exact: how far a point of the roof lies in front of the foot's line is linear in the point,
 * so over the roof's part in the band it is least and most at that part's corners, the roof's own corners in the band
 * and where its edges cross the band's sides.
 */
function roofSide(w: EyeFace, r: EyeFace, v: View): number {
  const ua = dot(w.a, v.r), ub = dot(w.b, v.r), lo = Math.min(ua, ub), hi = Math.max(ua, ub);
  if (hi - lo < 1e-6) return 0;
  const da = dot(w.a, v.d), slope = (dot(w.b, v.d) - da) / (ub - ua);
  let nearer = false, farther = false;
  const test = (p: XY) => { const s = dot(p, v.d) - (da + (dot(p, v.r) - ua) * slope); if (s < -1e-6) nearer = true; else if (s > 1e-6) farther = true; };
  for (const rg of r.rings) rg.forEach((p, i) => {
    const q = rg[(i + 1) % rg.length], pu = dot(p, v.r), qu = dot(q, v.r);
    if (pu >= lo - 1e-7 && pu <= hi + 1e-7) test(p);
    for (const u of [lo, hi]) if ((pu - u) * (qu - u) < 0) { const t = (u - pu) / (qu - pu); test({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  });
  return nearer && farther ? BOTH : nearer ? -1 : farther ? 1 : 0;
}

/**
 * Which of two faces is drawn first: 1 `f` (`g` stands in front of it), -1 `g`, 0 either. Each rule holds wherever the
 * two lie on the paper, so the order it gives is never wrong where they overlap: of two roofs the lower is never in
 * front; a wall below a roof's height never hides the roof, nor a roof below a wall's foot the wall; of two walls
 * the one farther along the line of sight, at a place across the paper where both stand, never hides the nearer;
 * and a wall rising through a roof's height hides a roof behind it and is hidden by one in front of it. A roof that
 * lies on both sides of such a wall (an L of what stands round a corner of the path) has no one rule (0): eyeView
 * cuts it along the wall's line first (cutRoof). The rule says nothing of whether the two meet on the paper: a rule
 * between faces that never overlap orders nothing, and paintOrder leaves it out (meetOnPaper).
 */
export function drawnFirst(f: EyeFace, g: EyeFace, v: View): number {
  if (!boxesMeet(f.box, g.box)) return 0;
  if (f.kind === 'roof' && g.kind === 'roof') return Math.abs(f.z1 - g.z1) < 1e-6 ? 0 : f.z1 < g.z1 ? 1 : -1;
  if (f.kind === 'wall' && g.kind === 'wall') {
    const fu = [dot(f.a, v.r), dot(f.b, v.r)], gu = [dot(g.a, v.r), dot(g.b, v.r)];
    const lo = Math.max(Math.min(...fu), Math.min(...gu)), hi = Math.min(Math.max(...fu), Math.max(...gu));
    if (hi - lo < 1e-4) return 0;
    const df = depthAt(f, (lo + hi) / 2, v), dg = depthAt(g, (lo + hi) / 2, v);
    return Math.abs(df - dg) < 1e-6 ? 0 : df > dg ? 1 : -1;
  }
  const [w, r, sign] = f.kind === 'wall' ? [f, g, 1] : [g, f, -1];
  if (w.z1 <= r.z1 + 1e-6) return sign;
  if (w.z0 >= r.z1 - 1e-6) return -sign;
  const side = roofSide(w, r, v);
  return side === -1 ? sign : side === 1 ? -sign : 0;
}

/** Less than this on the paper, mm (how far two convex shapes run into each other; mm² where one is not convex), is a touch, not an overlap. */
const OVERLAP = { depth: 1e-3, area: 1e-4 };
/** How far two convex rings run into each other along the axis that parts them most (their edges' normals). */
function overlapDepth(a: Pt2[], b: Pt2[]): number {
  let least = Infinity;
  for (const rg of [a, b]) for (let i = 0; i < rg.length; i++) {
    const p = rg[i], q = rg[(i + 1) % rg.length], nx = q.y - p.y, ny = p.x - q.x, l = Math.hypot(nx, ny);
    if (l < 1e-9) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const s of a) { const k = (s.x * nx + s.y * ny) / l; a0 = Math.min(a0, k); a1 = Math.max(a1, k); }
    for (const s of b) { const k = (s.x * nx + s.y * ny) / l; b0 = Math.min(b0, k); b1 = Math.max(b1, k); }
    least = Math.min(least, Math.min(a1, b1) - Math.max(a0, b0));
  }
  return least;
}
/** Whether two faces overlap on the paper, their shapes and not the boxes round them, by more than a touch. */
function meetOnPaper(f: EyeFace, g: EyeFace, geom: (f: EyeFace) => Geom): boolean {
  if (!boxesMeet(f.box, g.box)) return false;
  if (f.convex && g.convex) return overlapDepth(f.paper[0], g.paper[0]) > OVERLAP.depth;
  return geomArea(both(geom(f), geom(g))) > OVERLAP.area;
}

/** The distance from a point to a segment. */
const segDist = (q: Pt2, a: Pt2, c: Pt2) => { const dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)); return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy); };
/**
 * A roof cut in two along the line of a wall's foot, a piece on each side of it, each a face of its own: each edge of a
 * piece that is not on the roof's own outline is a seam (`seams`), drawn in no line, so the roof still reads as one.
 */
function cutRoof(r: EyeFace, w: EyeFace, v: View, at: (p: XY, z: number) => Pt2, outline: XY[][]): EyeFace[] {
  const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), u = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l }, n = { x: -u.y, y: u.x };
  const reach = 10 + 2 * Math.max(...r.rings.flat().map((p) => Math.hypot(p.x - w.a.x, p.y - w.a.y)));
  const A = { x: w.a.x - u.x * reach, y: w.a.y - u.y * reach }, B = { x: w.a.x + u.x * reach, y: w.a.y + u.y * reach };
  const side = (k: number): Geom => geomOf([[A, B, { x: B.x + n.x * k * reach, y: B.y + n.y * k * reach }, { x: A.x + n.x * k * reach, y: A.y + n.y * k * reach }]]);
  const region = footprintOf(r.rings);
  const pieces = [1, -1].flatMap((k) => ringsOf(both(region, side(k)))).filter((pg) => geomArea([pg.map(closed)]) > 1e-6);
  const onOutline = (p: XY, q: XY) => { const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; return outline.some((rg) => rg.some((o, i) => segDist(m, o, rg[(i + 1) % rg.length]) < 1e-5)); };
  return pieces.map((pg) => roofFace(pg, r.z1, r.who, r.solid, v, at, pg.map((rg) => rg.map((p, i) => !onOutline(p, rg[(i + 1) % rg.length])))));
}

/**
 * The faces in the order they are painted: each after every face that stands in front of it where the two overlap on
 * the paper, the farther first where nothing decides. A rule between faces that never overlap is left out: their boxes
 * may meet where their shapes do not (a tier's side wall over the podium's front wall), and such rules, which order
 * nothing, tied faces in a ring and broke the rule that mattered. Should faces that overlap still hold each other in a
 * ring, the farthest of the least held is painted, and each face held back that it stands in front of is cut where
 * it stands (`cut`), so the drawing is right whatever the order (`loops` counts the rings broken).
 */
function paintOrder(faces: EyeFace[], v: View, meet: (f: EyeFace, g: EyeFace) => boolean): { order: number[]; front: number[][]; cut: number[][]; loops: number } {
  const n = faces.length, after: number[][] = faces.map(() => []), held = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const k = drawnFirst(faces[i], faces[j], v);
    if (!k || !meet(faces[i], faces[j])) continue;
    if (k > 0) { after[i].push(j); held[j]++; } else { after[j].push(i); held[i]++; }
  }
  const done = new Array<boolean>(n).fill(false), out: number[] = [];
  let loops = 0;
  while (out.length < n) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && !held[i] && (pick < 0 || faces[i].far > faces[pick].far)) pick = i;
    if (pick < 0) {
      loops++;
      for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || held[i] < held[pick] || (held[i] === held[pick] && faces[i].far > faces[pick].far))) pick = i;
    }
    done[pick] = true;
    out.push(pick);
    for (const j of after[pick]) held[j]--;
  }
  const rank = new Map(out.map((fi, k) => [fi, k]));
  return { order: out, front: after, cut: after.map((js, i) => js.filter((j) => rank.get(j)! < rank.get(i)!)), loops };
}

/** Whether a face stands between the camera and a point: the line of sight to the point passes through it first. */
export function hides(f: EyeFace, p: XY, z: number, v: View): boolean {
  if (f.kind === 'roof') {
    if (f.z1 <= z + 1e-6) return false;
    const back = (f.z1 - z) / v.sinE * v.cosE;
    return inRings({ x: p.x - v.d.x * back, y: p.y - v.d.y * back }, f.rings);
  }
  const e = { x: f.b.x - f.a.x, y: f.b.y - f.a.y }, ap = { x: f.a.x - p.x, y: f.a.y - p.y };
  const den = v.d.x * e.y - v.d.y * e.x;
  if (Math.abs(den) < 1e-12) return false;
  const s = (ap.x * e.y - ap.y * e.x) / den, w = (ap.x * v.d.y - ap.y * v.d.x) / den;
  if (s >= -1e-6 || w < -1e-9 || w > 1 + 1e-9) return false;
  const h = z - (s * v.sinE) / v.cosE;
  return h >= f.z0 - 1e-6 && h <= f.z1 + 1e-6;
}

/**
 * A view of one path: the site's faces (the path's and what stands') in the order they are painted, and for each the
 * faces of the town that stand in front of it (`town`, indices into `townFaces`), the town being drawn under the site
 * whole: where a building of the town stands between the camera and a face, the face is cut, so the building shows
 * over it; for each face, the faces of the site painted before it that stand in front of it (`cut`: none but where
 * paintOrder broke a ring, `loops`); and for each of the path's faces, the faces of what stands in front of it
 * (`over`). A roof that lies on both sides of a wall rising through its height, so that no one order is right for the
 * two, is first cut along the wall's line (cutRoof): what stands round a corner of the path, or a building of the
 * town round a corner of the site.
 */
export function eyeView(path: Solid[], stands: Solid[], town: Solid[], cam: { azimuthDeg: number; elevationDeg: number }, fit: Fit) {
  const v = viewOf(cam), at = onCell(v, fit);
  let faces = [...path.map((sol, i) => facesOf(sol, v, at, 'path', i)).flat(), ...stands.map((sol, i) => facesOf(sol, v, at, 'stands', i)).flat()];
  const site = faces.length ? faces.map((f) => f.box).reduce((t, bx) => ({ x0: Math.min(t.x0, bx.x0), y0: Math.min(t.y0, bx.y0), x1: Math.max(t.x1, bx.x1), y1: Math.max(t.y1, bx.y1) })) : null;
  // (the town's buildings that can stand over the site on the paper)
  const near = site ? town.filter((sol) => boxesMeet(boxOf(sol.rings.flat().flatMap((p) => [at(p, sol.z0), at(p, sol.z1)])), site)) : [];
  let townFaces = near.flatMap((sol, i) => facesOf(sol, v, at, 'town', i));
  const geoms = new Map<EyeFace, Geom>();
  const geom = (f: EyeFace) => { let g = geoms.get(f); if (!g) { g = geomOf(f.paper); geoms.set(f, g); } return g; };
  const meet = (f: EyeFace, g: EyeFace) => meetOnPaper(f, g, geom);
  // each roof that lies on both sides of a wall it overlaps, the wall rising through its height, cut along the wall's
  // line, and each piece again where another wall parts it (the site's roofs by the site's walls and the town's, the
  // town's by the site's: what the town does among itself it draws itself)
  const settle = (r: EyeFace, walls: EyeFace[], outline: XY[][], depth = 0): EyeFace[] => {
    const w = depth < 12 ? walls.find((wl) => wl.z0 < r.z1 - 1e-6 && wl.z1 > r.z1 + 1e-6 && boxesMeet(wl.box, r.box) && roofSide(wl, r, v) === BOTH && meet(wl, r)) : undefined;
    if (!w) return [r];
    const parts = cutRoof(r, w, v, at, outline);
    return parts.length < 2 ? [r] : parts.flatMap((p) => settle(p, walls, outline, depth + 1));
  };
  const siteWalls = faces.filter((f) => f.kind === 'wall'), townWalls = townFaces.filter((f) => f.kind === 'wall');
  faces = faces.flatMap((f) => (f.kind === 'roof' ? settle(f, [...siteWalls, ...townWalls], f.rings) : [f]));
  townFaces = townFaces.flatMap((f) => (f.kind === 'roof' ? settle(f, siteWalls, f.rings) : [f]));
  const { order, front, cut, loops } = paintOrder(faces, v, meet);
  const inFront = faces.map((f) => townFaces.flatMap((g, j) => (drawnFirst(f, g, v) > 0 && meet(f, g) ? [j] : [])));
  const over = faces.map((f, i) => (f.who !== 'path' ? [] : front[i].filter((j) => faces[j].who === 'stands')));
  return { v, at, faces, order, townFaces, town: inFront, cut, over, loops, solids: { path, stands, town } };
}
/** A view as eyeView draws it. */
export type EyeView = ReturnType<typeof eyeView>;

/** A ring grown outward by `m` on paper (mitred, held to three times `m` at a sharp corner); a hole shrunk by it. */
function grown(rg: Pt2[], m: number): Pt2[] {
  const n = rg.length, s = Math.sign(signed(rg)) || 1;
  const nrm = (p: Pt2, q: Pt2) => { const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1; return { x: (s * dy) / l, y: (-s * dx) / l }; };
  return rg.map((p, i) => {
    const n1 = nrm(rg[(i - 1 + n) % n], p), n2 = nrm(p, rg[(i + 1) % n]), k = 1 + n1.x * n2.x + n1.y * n2.y;
    const mx = (n1.x + n2.x) / Math.max(k, 1e-6), my = (n1.y + n2.y) / Math.max(k, 1e-6), l = Math.hypot(mx, my), cap = l > 3 ? 3 / l : 1;
    return { x: p.x + m * mx * cap, y: p.y + m * my * cap };
  });
}
const grownGeom = (g: Geom, m: number): Geom => {
  if (!g.length || !m) return g;
  try { return join(ringsOf(g).map((pg) => geomOf(pg.map((rg, i) => grown(rg, i ? -m : m))))); } catch { return g; }
};
/** How far each polygon is grown before they are welded, mm on paper: a small part of the firm line's width. */
const WELD = 0.02;
/**
 * Polygons joined for a firm line round the whole of them (a path in flat colour, FLAT_PATH.outline). Where polyclip
 * cannot resolve them all at once `join` hands the polygons back as they came, and a firm black line round each of
 * them is a bar through the volume (Manly at 11 am and noon, the sun along the wall: the slivers its roof is cut
 * into, each outlined). So they are then welded: each grown a hair (`WELD`; joined as they are, noon's leave a hole
 * of no area between them, a tick of the line in the wall still) and joined one at a time, the largest first, one
 * that still will not join left out. Where polyclip joins them at once, that is the answer, as `join`'s.
 */
export const welded = (gs: Geom[]): Geom => {
  const live = gs.filter((g) => g.length);
  if (live.length < 2) return live[0] ?? [];
  try { return polyclip.union(live[0] as never, ...(live.slice(1) as never[])) as unknown as Geom; } catch { /* welded below */ }
  let all: Geom = [];
  for (const g of [...live].sort((p, q) => geomArea(q) - geomArea(p))) {
    const fat = grownGeom(g, WELD);
    try { all = all.length ? (polyclip.union(all as never, fat as never) as unknown as Geom) : fat; } catch { /* left out */ }
  }
  return all;
};

/** A position of the sun on a dome of radius `R` round `c`, metres, the ground at 0. */
const onDome = (c: XY, R: number, azimuthDeg: number, altitudeDeg: number): { p: XY; z: number } => ({
  p: { x: c.x + R * Math.sin(rad(azimuthDeg)) * Math.cos(rad(altitudeDeg)), y: c.y + R * Math.cos(rad(azimuthDeg)) * Math.cos(rad(altitudeDeg)) }, z: R * Math.sin(rad(altitudeDeg)),
});
/** The sun through a day, every `step` minutes from midnight, below the horizon too (the middle of its circle is the mean of them all). */
const dayOf = (lat: number, lon: number, month: number, day: number, step = 10) => Array.from({ length: Math.round(1440 / step) }, (_, i) => {
  const min = i * step, q = sunPosition(lat, lon, civilToUtc(MID_WINTER.year, month, day, min, MID_WINTER.offsetHours));
  return { clockMin: min, altitudeDeg: q.altitudeDeg, azimuthDeg: q.azimuthDeg };
});

/** The largest of the scales (SCALES) a view fits at: millimetres to the metre, and the scale's figure. */
const scaleUnder = (k: number) => { const n = SCALES.find((sc) => 1000 / sc <= k + 1e-9) ?? SCALES[SCALES.length - 1]; return { k: 1000 / n, n }; };

/** A band of the page: a path, or the paths that build the very same envelope, drawn once. */
interface Band { cps: ComparedPath[]; y: FeasibilityResult; key: string; at: (number | undefined)[]; day: number | undefined }

/**
 * The grid: three bands or more a row each, eight views across the spread; one or two each in two rows of four, so
 * the views are larger. Under the heading, the hours over the columns where the views stand in them, else under each.
 */
function gridOf(bands: number) {
  // (inside the pages' 12 mm margins, as the shadow page's plans: they ran to the paper's edge, 1.2 mm in)
  // (the frame's across the whole sheet too, as the booklet's, margin to margin: Sami 2026-12-15, "same as on booklet.
  // just without the 8th overall image", so seven views a row, the hours only)
  const fr = frameOn();
  const X0 = fr ? FRAME.left : 12, X1 = fr ? FRAME.right : PAGE_X + PAGE_W - 12, top = fr ? WIDE.top : 62.6, bottom = fr ? FRAME.base - WIDE.keyRoom : PAGE_H - 9, gap = fr ? 2.6 : 2.4, bandGap = 2.6;
  const wide = bands >= 3, cols = wide ? (fr ? 7 : 8) : 4, rows = wide ? 1 : 2;
  const head = wide ? 4.6 : 0, label = 4.6, strip = wide ? 0 : 3.6, rowGap = wide ? 0 : 1.2;
  // (the booklet's: half the views on each page, the fold kept clear each side, acrossFold)
  const foldRow = fr ? undefined : acrossFold(X0, X1, cols, gap);
  const CELL_W = foldRow ? foldRow.w : (X1 - X0 - (cols - 1) * gap) / cols;
  const per = (bottom - top - head - (bands - 1) * bandGap) / Math.max(1, bands);
  const CELL_H = (per - label - rows * strip - (rows - 1) * rowGap) / rows;
  const bandTop = (bi: number) => top + head + bi * (per + bandGap);
  const cellAt = (bi: number, i: number) => ({ left: foldRow ? foldRow.left(i) : X0 + (i % cols) * (CELL_W + gap), top: bandTop(bi) + label + Math.floor(i / cols) * (CELL_H + strip + rowGap) });
  return { wide, cols, CELL_W, CELL_H, X0, X1, top, head, strip, label, bandTop, cellAt };
}

/** The share of a path's facade in sun at each of the hours, and with `hours` or more over the day: its windowed walls, by area, as the solar analysis counts them (facadeShare). */
function sunShares(cp: ComparedPath, mins: number[], hours: number): { at: (number | undefined)[]; day: number | undefined } {
  const { internal } = solarStrips(cp.y, cp.ps.facades);
  // (each wall at its tier's levels, as facadeShare reads them; a blank wall, and one against another part of the building, not counted)
  const counted = cp.ps.facades.map((fc) => { const z = storeyZ(cp.y, cp.y.tiers[fc.tier]); return fc.cells.map((cl) => (fc.blank || internal(fc, cl) ? 0 : (cl.t1 - cl.t0) * fc.lengthM * (z.top(cl.storey) - z.bottom(cl.storey)))); });
  const all = counted.flat().reduce((t, a) => t + a, 0);
  // (at the hour, the cells its views from the sun see lit: pathSun's, read over the same walls)
  const at = (min: number) => {
    const mo = cp.ps.moments.find((m) => m.sun.clockMin === min);
    return mo && all > 0 ? counted.reduce((t, row, fi) => t + row.reduce((u, a, ci) => u + (mo.lit[fi]?.[ci] ? a : 0), 0), 0) / all : undefined;
  };
  return { at: mins.map(at), day: all > 0 ? facadeShare(cp.y, cp.ps.facades, hours, internal) : undefined };
}

/**
 * Every path seen from the sun, a band of views each (Z. 2026-12: "just try to find solution so you can see all
 * options"). Laid out as the shadow page of every path is, what it says under the title and the legend over the right
 * page; then a band a path, or a band to the paths that build one envelope: the seven views from the sun on 21 June,
 * 9 am to 3 pm, each with the share of the path's facade in sun at the hour in its corner, and the view from the
 * south with the sun's path round the site. `onView`, where given, is handed each view as it is drawn, its band's key,
 * the hour's place (0 to 6) or 'south', and eyeView's faces and order (test/feasibility-sun-eye.mts checks each).
 */
export function sunEyeSlide(b: FeasibilityBundle, s0: FeasibilityStudy, entries: DeckEntry[], n: number, last: number, onView?: (band: string, view: string, eye: EyeView) => void): Slide {
  const s = studyFor(b, s0, 'standsToday');
  const page = (k: number) => String(k).padStart(2, '0');
  const { lat, lon } = siteLonLat(b);
  const suns = winterSun(lat, lon, ON_THE_HOUR);
  const cps = comparedPaths(entries);
  const h = sunRule(b).hours;
  const heron = deckLook().id === 'heron', kf = kfLine();
  const font = tpl().font;
  // (what stands on the site: its roofs in the darker grey, its walls toned toward the near black of its edges. In
  // Kingfisher's line look its roofs its slate blue and its edges the outline blue a quarter wider; its walls toned
  // from that slate blue as every look's are: SHADOW_KF)
  const standsLook = { fill: onSiteInk(), tone: SHADOW_FLAT.line, edge: kf ? SHADOW_KF.edge : SHADOW_FLAT.line, w: kf ? kfWide(0.1) : 0.1 };
  // (each view's frame and its figure's: the pale grey, the figure in the page's ink and its words in the second grey;
  // in Kingfisher's line look the frames its outline blue and the figure and its words its deep blue, as the solar
  // analysis writes a wall's share)
  const drawn = kf ? { frame: SHADOW_KF.edge, figure: SHADOW_KF.ink, small: SHADOW_KF.ink } : { frame: '#c9c9c9', figure: tpl().ink, small: '#6f6f6f' };
  const pc = (k: number | undefined) => (k === undefined ? '—' : `${Math.round(k * 100)}%`);
  // the hours over the columns or under each view, set as the page's small headings are (the legend's), so they do not
  // read as the bands' names, and short enough to keep in a column ("the sun's path", the days being in the key)
  const hourWords = (name: string, words2: string) => `<div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;line-height:1;white-space:nowrap">${esc(name)}</div><div style="font-size:5.5pt;line-height:1;color:#6f6f6f;white-space:nowrap">${esc(words2)}</div>`;
  const SOUTH_WORDS = { name: 'From the south', words: 'the sun\'s path' };

  // The bands: each path, the paths that build the very same envelope (and so the same sun) drawn once, in deck order
  const shapeOf = (y: FeasibilityResult) => JSON.stringify(solidsOf(y).map((sol) => [sol.rings.map((rg) => rg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)), sol.z0.toFixed(1), sol.z1.toFixed(1)]));
  const bands: Band[] = [];
  for (const cp of cps) {
    const shares = sunShares(cp, suns.map((sun) => sun.clockMin), h);
    const sig = `${shapeOf(cp.y)}|${[...shares.at, shares.day].map(pc).join(',')}`;
    const twin = bands.find((bd) => `${shapeOf(bd.y)}|${[...bd.at, bd.day].map(pc).join(',')}` === sig);
    if (twin) twin.cps.push(cp); else bands.push({ cps: [cp], y: cp.y, key: cp.key, ...shares });
  }
  const G = gridOf(bands.length);
  const box = { x: 0, y: 0, w: G.CELL_W, h: G.CELL_H };
  const inBox = { x: EYE_MARGIN, y: EYE_MARGIN, w: G.CELL_W - 2 * EYE_MARGIN, h: G.CELL_H - 2 * EYE_MARGIN };
  const models = bands.map((bd) => { const path = modelOf(solidsOf(bd.y)); return { path, stands: standingModel(b, s, path) }; });
  const top = Math.max(0, ...models.flatMap((md) => [...md.path, ...md.stands].map((sol) => sol.z1)));
  // what a view is fitted to: the site on the ground and every band's buildings on it, as the camera sees them
  const allSolids = models.flatMap((md) => [...md.path, ...md.stands]);
  const content = (v: View): [number, number][] => [...s.ring.map((p) => v.P(p, 0)), ...allSolids.flatMap((sol) => sol.rings.flat().flatMap((p) => [v.P(p, sol.z0), v.P(p, sol.z1)]))];

  // the town as a path's views from the sun draw it: today's, bare, in the views' grey; the site's chain line. Drawn
  // once a view and set in each band's (its names its own there). Round paths in flat colour, white in a black line
  const flatLook = cps.some((cp) => cp.flat);
  const sceneOf = (cam: { azimuthDeg: number; elevationDeg: number }): AxoScene => {
    const scene = massingScene(b, s, { mono: true, facades: [], camera: cam, focusM: EYE_FOCUS_M });
    // (Kingfisher's line look: the neighbours' dotted edges in its outline blue and the lot lines in the pale blue it
    // rules its storeys in, where they were greys: SHADOW_KF)
    return flatLook ? { ...scene, townFill: FLAT_TOWN.roof, tone: { edge: FLAT_TOWN.line, shade: FLAT_TOWN.wall, unknown: { dash: FLAT_TOWN.unrecorded } } }
      : kf ? { ...scene, kfToday: { edge: SHADOW_KF.edge, lot: SHADOW_KF.lot } } : scene;
  };
  const TOKEN = 'sunEyeTownQ7';
  const townOf = (scene: AxoScene, fit: Fit) => drawAxonometric({ ...scene, fit }, box, TOKEN);
  const townSolids = (scene: AxoScene): Solid[] => scene.neighbours.flatMap((nb) => nb.rings.filter((rg) => rg.length >= 3).slice(0, 1).map((rg) => ({ rings: [rg], z0: 0, z1: nb.heightM != null && nb.heightM > 0 ? nb.heightM : UNKNOWN_HEIGHT_M })));

  // One scale for every view from the sun, the largest that holds the site and every band's buildings in each with
  // EYE_MARGIN of town round them, rounded down to one the page can state: the buildings are the same size hour to
  // hour, band to band, zoomed on the site, the town running on past the frame
  const fitK = suns.length ? Math.min(...suns.map((sun) => fitTo(content(viewOf({ azimuthDeg: sun.azimuthDeg, elevationDeg: sun.altitudeDeg })), inBox).k)) : 1;
  const eyeScale = scaleUnder(fitK);

  // A band's drawing of one view: the town, then the site face by face in true depth, each cut where the town stands
  // in front of it; then the path's outline, dashed, where it is not hidden
  const hatchIds = (bi: number, cell: string) => bands[bi].cps.map((cp) => `sun-eye-${cell}-h-${cp.key}`);
  const bandDefs = (bi: number, cell: string) => {
    const bd = bands[bi], two = bd.cps.length > 1;
    return flatLook ? '' : bd.cps.map((cp, j) => hatchOf(hatchIds(bi, cell)[j], cp.ink, cp.angle, two ? 3 : 1.5, two && j % 2 ? 1.5 : 0)).join('');
  };
  const siteSvg = (bi: number, cell: string, view: EyeView, frame: Geom): string => {
    const bd = bands[bi], lead = bd.cps[0];
    const hatches = hatchIds(bi, cell).map((id) => `url(#${id})`);
    const edge = mix(lead.ink, '#ffffff', 0.2);
    // (a roof cut in pieces: each piece's fill run a hair over its seams, so no light line shows between the pieces,
    // and its line drawn on the roof's own edges alone)
    const edgeLine = (f: EyeFace, stroke: string, width: number) => {
      if (!f.seams) return `<path d="${f.paper.map(dOf).join('')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
      const d = f.paper.map((rg, ri) => rg.map((p, i) => (f.seams![ri][i] ? '' : `M${p.x.toFixed(2)},${p.y.toFixed(2)}L${rg[(i + 1) % rg.length].x.toFixed(2)},${rg[(i + 1) % rg.length].y.toFixed(2)}`)).join('')).join('');
      return d ? `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>` : '';
    };
    const seamed = (f: EyeFace, fill: string) => (f.seams ? ` stroke="${fill}" stroke-width="0.08"` : '');
    const faceSvg = (f: EyeFace) => {
      const d = f.paper.map(dOf).join(''), rule = f.kind === 'roof' ? ' fill-rule="evenodd"' : '';
      if (f.who === 'stands') {
        const fill = f.kind === 'roof' ? standsLook.fill : mix(standsLook.fill, standsLook.tone, 0.08 + 0.14 * (1 - f.turn));
        return f.seams ? `<path data-face="${f.kind}" d="${d}" fill="${fill}"${rule}${seamed(f, fill)}/>${edgeLine(f, standsLook.edge, standsLook.w)}`
          : `<path data-face="${f.kind}" d="${d}" fill="${fill}"${rule} stroke="${standsLook.edge}" stroke-width="${standsLook.w}" stroke-linejoin="round"/>`;
      }
      if (flatLook) {
        // (its roof its colour, its walls a darker tone of it; of two paths or more that build the one envelope, the
        // roofs the first's colour and the walls the others', a building each in turn where there are several)
        const wallOf = bd.cps.length > 1 ? bd.cps[1 + (f.solid % (bd.cps.length - 1))] : lead;
        const fill = f.kind === 'roof' ? lead.fill : flatWall(wallOf, 1 - f.turn);
        return `<path data-face="${f.kind}" d="${d}" fill="${fill}"${rule}${seamed(f, fill)}/>` + edgeLine(f, FLAT_PATH.line, FLAT_PATH.edge);
      }
      // (its faces in the pale fill under its hatch, its walls a breath of its ink)
      const fill = f.kind === 'roof' ? lead.fill : mix(lead.fill, lead.ink, 0.05 + 0.1 * (1 - f.turn));
      return `<path data-face="${f.kind}" d="${d}" fill="${fill}"${rule}${seamed(f, fill)}/>` + hatches.map((hz) => `<path d="${d}" fill="${hz}"${rule}/>`).join('')
        + edgeLine(f, edge, 0.12);
    };
    // the faces in their order, a group for each run that the same buildings of the town stand in front of (cut where
    // they stand, their outlines kept whole over it), and in it a group for each run of the path's or of what stands';
    // a face painted after one of the site's that stands in front of it (a ring paintOrder broke) cut there too
    const clips: string[] = [];
    const occOf = new Map<string, Geom>();
    const occluders = (fi: number) => {
      const key = `${view.town[fi].join(',')}|${view.cut[fi].join(',')}`;
      if (!occOf.has(key)) occOf.set(key, join([...view.town[fi].map((j) => grownGeom(geomOf(view.townFaces[j].paper), TOWN_EDGE)), ...view.cut[fi].map((j) => grownGeom(geomOf(view.faces[j].paper), SITE_EDGE))]));
      return { key, g: occOf.get(key)! };
    };
    const runs: { key: string; who: EyeFace['who']; svg: string[] }[] = [];
    for (const fi of view.order) {
      const f = view.faces[fi], { key } = occluders(fi), lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.key === key && lastRun.who === f.who) lastRun.svg.push(faceSvg(f));
      else runs.push({ key, who: f.who, svg: [faceSvg(f)] });
    }
    const groups: string[] = [];
    for (let i = 0; i < runs.length;) {
      const key = runs[i].key;
      let body = '';
      for (; i < runs.length && runs[i].key === key; i++) body += `<g ${runs[i].who === 'stands' ? 'data-sun-eye-standing="1"' : `data-sun-eye-path="${bd.key}"`}>${runs[i].svg.join('')}</g>`;
      const g = occOf.get(key) ?? [];
      if (g.length) {
        const id = `sun-eye-${cell}-c${clips.length}`;
        clips.push(`<clipPath id="${id}"><path d="${ringsOf(less(frame, g)).flat().map(dOf).join('')}" clip-rule="evenodd"/></clipPath>`);
        groups.push(`<g clip-path="url(#${id})">${body}</g>`);
      } else groups.push(body);
    }
    // the outline: what the path covers on the paper, joined; dashed in its ink, stopped where the town or what stands hides it
    // (in flat colour one firm black line, so its faces welded where they will not join: `welded`)
    const pathFaces = view.faces.map((f, i) => ({ f, i })).filter(({ f }) => f.who === 'path');
    const whole = (flatLook ? welded : join)(pathFaces.map(({ f }) => geomOf(f.paper)));
    const hidden = join(pathFaces.map(({ f, i }) => {
      const covers = [...(view.town[i].length || view.cut[i].length ? [occluders(i).g] : []), ...view.over[i].map((j) => geomOf(view.faces[j].paper))];
      return covers.length ? both(geomOf(f.paper), join(covers)) : [];
    }));
    let outline = '';
    if (whole.length) {
      const d = ringsOf(whole).flat().map(dOf).join('');
      const lines = flatLook ? `<path data-sun-eye-outline="${bd.key}" d="${d}" fill="none" stroke="${FLAT_PATH.line}" stroke-width="${FLAT_PATH.outline}" stroke-linejoin="round"/>`
        : bd.cps.map((cp, j) => `<path data-sun-eye-outline="${cp.key}" d="${d}" fill="none" stroke="${cp.ink}" stroke-width="0.3" stroke-dasharray="${outlineDash(bd.cps, j)}" stroke-linejoin="round"/>`).join('');
      if (hidden.length && geomArea(hidden) > 1e-4) {
        const id = `sun-eye-${cell}-co`;
        clips.push(`<clipPath id="${id}"><path d="${ringsOf(less(frame, grownGeom(hidden, OUTLINE_CLEAR))).flat().map(dOf).join('')}" clip-rule="evenodd"/></clipPath>`);
        outline = `<g clip-path="url(#${id})">${lines}</g>`;
      } else outline = lines;
    }
    return `<defs>${bandDefs(bi, cell)}${clips.join('')}</defs><g data-sun-eye-site="${bd.key}">${groups.join('')}</g>${outline}`;
  };

  // the cells: the drawing on white in a hairline frame
  const cellSvg = (bi: number, i: number, name: string, inner: string, extra = '') => {
    const at = G.cellAt(bi, i);
    return `<svg class="abs" data-sun-eye-view="${bi}-${name}" data-band="${bands[bi].key}" style="left:${at.left.toFixed(2)}mm;top:${at.top.toFixed(2)}mm" width="${G.CELL_W.toFixed(2)}mm" height="${G.CELL_H.toFixed(2)}mm" viewBox="0 0 ${G.CELL_W.toFixed(2)} ${G.CELL_H.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" font-family="${font}"${extra}>`
      + `<rect x="0" y="0" width="${G.CELL_W.toFixed(2)}" height="${G.CELL_H.toFixed(2)}" fill="#ffffff"/>${inner}<rect x="0.06" y="0.06" width="${(G.CELL_W - 0.12).toFixed(2)}" height="${(G.CELL_H - 0.12).toFixed(2)}" fill="none" stroke="${drawn.frame}" stroke-width="0.12"/></svg>`;
  };
  const frame: Geom = [[[[-1, -1], [G.CELL_W + 1, -1], [G.CELL_W + 1, G.CELL_H + 1], [-1, G.CELL_H + 1], [-1, -1]]]];
  // the figure in a view's corner: the share of the path's facade in sun at the hour, small, on a white plate, in the
  // first corner (top left, top right, bottom left, bottom right) that no band's buildings nor the site reach into
  const PLATE = { h: 3.9, inset: 1.2 };
  const plateW = (words: string) => 2.6 + words.length * 1.25 + 7.6;
  const cornerOf = (shapes: Pt2[][], w: number) => {
    const corners = [{ x: PLATE.inset, y: PLATE.inset }, { x: G.CELL_W - PLATE.inset - w, y: PLATE.inset }, { x: PLATE.inset, y: G.CELL_H - PLATE.inset - PLATE.h }, { x: G.CELL_W - PLATE.inset - w, y: G.CELL_H - PLATE.inset - PLATE.h }];
    const clear = (c: Pt2) => {
      const r = { x0: c.x - 0.6, y0: c.y - 0.6, x1: c.x + w + 0.6, y1: c.y + PLATE.h + 0.6 };
      const inR = (p: Pt2) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
      const probes = Array.from({ length: 35 }, (_, k) => ({ x: r.x0 + ((k % 7) / 6) * (r.x1 - r.x0), y: r.y0 + (Math.floor(k / 7) / 4) * (r.y1 - r.y0) }));
      return !shapes.some((pts) => pts.some(inR) || probes.some((q) => inRing(q, pts)));
    };
    return corners.find(clear) ?? corners[0];
  };
  const plate = (k: number | undefined, hour: string, c: Pt2) => {
    const words = pc(k), w = plateW(words);
    return `<g data-sun-eye-share="${esc(hour)}" data-share="${k === undefined ? '' : k.toFixed(4)}"><rect x="${c.x.toFixed(2)}" y="${c.y.toFixed(2)}" width="${w.toFixed(2)}" height="${PLATE.h}" fill="#ffffff" stroke="${drawn.frame}" stroke-width="0.1"/>`
      + `<text x="${(c.x + 1.1).toFixed(2)}" y="${(c.y + 2.95).toFixed(2)}" font-size="2.3" font-weight="700" fill="${drawn.figure}">${esc(words)}<tspan font-size="1.7" font-weight="400" fill="${drawn.small}" dx="0.8">in sun</tspan></text></g>`;
  };

  // Views 1 to 7 of each band: from the sun, each hour fitted alike in every band (the site where it stands in the
  // column above it), the town drawn once an hour
  const views = suns.map((sun, i) => {
    const cam = { azimuthDeg: sun.azimuthDeg, elevationDeg: sun.altitudeDeg }, v = viewOf(cam);
    const fit = fitTo(content(v), inBox, eyeScale.k);
    const scene = sceneOf(cam), town = townOf(scene, fit), solids = townSolids(scene);
    const seenAll = bands.map((bd, bi) => { const eye = eyeView(models[bi].path, models[bi].stands, solids, cam, fit); onView?.(bd.key, String(i), eye); return eye; });
    const at = onCell(v, fit), corner = cornerOf([s.ring.map((p) => at(p, 0)), ...seenAll.flatMap((vw) => vw.faces.flatMap((f) => f.paper))], plateW('100%'));
    return bands.map((bd, bi) => {
      const cell = `${bi}-${i}`;
      return cellSvg(bi, i, String(i), town.split(TOKEN).join(`sun-eye-${cell}`) + siteSvg(bi, cell, seenAll[bi], frame) + plate(bd.at[i], clock(sun.clockMin), corner))
        + (G.wide ? '' : strip(bi, i, clock(sun.clockMin), `sun at ${Math.round(sun.azimuthDeg)}°, ${Math.round(sun.altitudeDeg)}° up`));
    });
  });

  // View 8 of each band: from the south, the sun's path round the site on a dome over it, one dome for every band
  const v8 = viewOf(SOUTH);
  const centre = s.ring.reduce((t, p) => ({ x: t.x + p.x / s.ring.length, y: t.y + p.y / s.ring.length }), { x: 0, y: 0 });
  const siteR = Math.max(...s.ring.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y)));
  // (the dome as small as keeps every hour of the winter arc 4 m off the buildings as the camera sees them: their
  // faces, not the box round them, so the arc may come down beside a tower that is narrower than its podium)
  const flat = (p: XY, z: number) => { const [x, y] = v8.P(p, z); return { x, y }; };
  const seen = models.flatMap((md) => [...md.path, ...md.stands]).flatMap((sol) => facesOf(sol, v8, flat, 'path', 0)).flatMap((f) => f.paper);
  const onBuilding = (q: Pt2) => seen.some((pts) => inRing(q, pts) || pts.some((a, i) => segDist(q, a, pts[(i + 1) % pts.length]) < 4));
  let R = Math.max(24, siteR * 0.9);
  for (let tries = 0; tries < 40 && suns.some((sun) => { const d = onDome(centre, R, sun.azimuthDeg, sun.altitudeDeg), [x, y] = v8.P(d.p, d.z); return onBuilding({ x, y }); }); tries++) R *= 1.05;
  const june = winterSun(lat, lon, Array.from({ length: 1440 / 5 }, (_, i) => i * 5));
  const refs = [{ name: '21 March and September', month: 3, day: 20, dash: '0.5 0.5' }, { name: '21 December', month: 12, day: 21, dash: '' }].map((r) => ({ ...r, path: dayOf(lat, lon, r.month, r.day, 5).filter((q) => q.altitudeDeg > 0.5) }));
  const domePts = [...june, ...refs.flatMap((r) => r.path)].map((q) => { const d = onDome(centre, R, q.azimuthDeg, q.altitudeDeg); return v8.P(d.p, d.z); });
  const words = 2.4;
  const box8 = { x: words + 1, y: words + 1, w: G.CELL_W - 2 * words - 2, h: G.CELL_H - 2 * words - 2 };
  const fit8k = fitTo([...domePts, ...s.ring.flatMap((p) => [v8.P(p, 0), v8.P(p, top)])], box8).k;
  // (at the views' scale where the sun's path fits it; else at the largest scale that holds it, stated beside theirs)
  const southScale = fit8k >= eyeScale.k - 1e-9 ? eyeScale : scaleUnder(fit8k);
  const fit8 = fitTo([...domePts, ...s.ring.flatMap((p) => [v8.P(p, 0), v8.P(p, top)])], box8, southScale.k);
  const at8 = onCell(v8, fit8);
  const scene8 = sceneOf(SOUTH), town8 = townOf(scene8, fit8), solids8 = townSolids(scene8);
  // (Kingfisher's line look: the day's path and the rings of its hours in its deep blue, the other days' in its outline blue, fainter: SHADOW_KF)
  const arcInk = kf ? SHADOW_KF.ink : heron ? '#1a1a1a' : '#3a3c41', refInk = kf ? SHADOW_KF.edge : '#a3a3a3';
  const asPts = (qs: { clockMin: number; altitudeDeg: number; azimuthDeg: number }[]) => qs.map((q) => ({ min: q.clockMin, altitudeDeg: q.altitudeDeg, azimuthDeg: q.azimuthDeg }));
  const first = suns[0]?.clockMin ?? 540, lastMin = suns[suns.length - 1]?.clockMin ?? 900;
  const morning = asPts(june.filter((q) => q.clockMin <= first)), day = asPts(june.filter((q) => q.clockMin >= first && q.clockMin <= lastMin)), evening = asPts(june.filter((q) => q.clockMin >= lastMin));
  const sunBand = sunBands()[4];
  const sunInk = heron ? '#ffffff' : sunBand.fill; // (Heron's white, in the arc's black edge: black, greys and its one colour, the site's)
  const hourInk = heron || kf ? arcInk : sunBand.ink;
  const hourOf = (min: number) => String(((Math.floor(min / 60) + 11) % 12) + 1);
  // (the town's faces the arcs can pass behind: those of the buildings in the cell)
  const cellBox = { x0: 0, y0: 0, x1: G.CELL_W, y1: G.CELL_H };
  const townAll = solids8.flatMap((sol, i) => facesOf(sol, v8, at8, 'town', i)).filter((f) => boxesMeet(f.box, cellBox));
  // (the frame's page has no view from the south: the hours alone)
  const south = frameOn() ? bands.map(() => '') : bands.map((_, bi) => {
    const cell = `${bi}-south`, view = eyeView(models[bi].path, models[bi].stands, solids8, SOUTH, fit8);
    onView?.(bands[bi].key, 'south', view);
    // the arcs a piece at a time, each drawn over everything and cut where a face of the site or of the town stands
    // between it and the camera; the dashes run on from piece to piece
    const all = [...view.faces, ...townAll];
    const clips: string[] = [];
    const occ = new Map<string, string>();
    const arcPieces = (pts: { min: number; altitudeDeg: number; azimuthDeg: number }[], style: { w: number; ink: string; dash?: number[] }, tag: string) => {
      const dome = pts.map((q) => onDome(centre, R, q.azimuthDeg, q.altitudeDeg)), cellPts = dome.map((d) => at8(d.p, d.z));
      const out: string[] = [];
      const period = style.dash ? style.dash.reduce((t, x) => t + x, 0) : 0;
      let runLen = 0;
      for (let i = 0; i + 1 < cellPts.length; i += 3) {
        const piece = cellPts.slice(i, Math.min(cellPts.length, i + 4)), at3 = dome.slice(i, Math.min(dome.length, i + 4));
        const bx = boxOf(piece);
        const front = all.filter((f) => boxesMeet(f.box, { x0: bx.x0 - 0.5, y0: bx.y0 - 0.5, x1: bx.x1 + 0.5, y1: bx.y1 + 0.5 }) && at3.some((d) => hides(f, d.p, d.z, v8)));
        const svg = `<path ${tag} d="${lineOf(piece)}" fill="none" stroke="${style.ink}" stroke-width="${style.w}" stroke-linecap="${style.dash ? 'butt' : 'round'}"${style.dash ? ` stroke-dasharray="${style.dash.join(' ')}" stroke-dashoffset="${(runLen % period).toFixed(2)}"` : ''}/>`;
        if (front.length) {
          const key = front.map((f) => f.paper.flat().map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')).join('|');
          if (!occ.has(key)) {
            const id = `sun-eye-${cell}-a${occ.size}`;
            occ.set(key, id);
            clips.push(`<clipPath id="${id}"><path d="${ringsOf(less(frame, join(front.map((f) => geomOf(f.paper))))).flat().map(dOf).join('')}" clip-rule="evenodd"/></clipPath>`);
          }
          out.push(`<g clip-path="url(#${occ.get(key)})">${svg}</g>`);
        } else out.push(svg);
        runLen += piece.slice(1).reduce((t, q, j) => t + Math.hypot(q.x - piece[j].x, q.y - piece[j].y), 0);
      }
      return out.join('');
    };
    const arcs = refs.map((r) => arcPieces(asPts(r.path), { w: SUN_PATH.ref, ink: refInk, ...(r.dash ? { dash: r.dash.split(' ').map(Number) } : {}) }, `data-sun-path-ref="${r.name}"`)).join('')
      + arcPieces(morning, { w: SUN_PATH.dashed, ink: arcInk, dash: SUN_PATH.dash }, 'data-sun-path-dashed="morning"')
      + arcPieces(evening, { w: SUN_PATH.dashed, ink: arcInk, dash: SUN_PATH.dash }, 'data-sun-path-dashed="evening"')
      + arcPieces(day, { w: SUN_PATH.line, ink: arcInk }, 'data-sun-path="21 June"');
    // the hours: a sun each in the sun's colour, its hour written in it, over everything: set beside the arc, "12 pm"
    // stood on the town behind it, and a white outline round words cuts a drawing; in its own sun the hour reads on any ground
    const hours = suns.map((sun) => {
      const d = onDome(centre, R, sun.azimuthDeg, sun.altitudeDeg), q = at8(d.p, d.z);
      return `<circle data-sun-hour="${esc(clock(sun.clockMin))}" cx="${q.x.toFixed(2)}" cy="${q.y.toFixed(2)}" r="${SUN_PATH.dot}" fill="${sunInk}" stroke="${arcInk}" stroke-width="0.2"/>`
        + `<text data-sun-hour-words="${esc(clock(sun.clockMin))}" x="${q.x.toFixed(2)}" y="${q.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${SUN_PATH.words}" font-weight="700" fill="${hourInk}">${hourOf(sun.clockMin)}</text>`;
    }).join('');
    return cellSvg(bi, suns.length, 'south', town8.split(TOKEN).join(`sun-eye-${cell}`) + siteSvg(bi, cell, view, frame) + `<defs>${clips.join('')}</defs><g data-sun-path-arcs="1">${arcs}</g><g data-sun-path-hours="1">${hours}</g>`)
      + (G.wide ? '' : strip(bi, suns.length, SOUTH_WORDS.name, SOUTH_WORDS.words));
  });

  // the hours: once over the columns where the views stand in them (three bands or more), else under each view
  function strip(bi: number, i: number, name: string, words2: string) {
    const at = G.cellAt(bi, i);
    return `<div class="abs" data-sun-eye-strip="${esc(name)}" data-band="${bands[bi].key}" style="left:${at.left.toFixed(2)}mm;top:${(at.top + G.CELL_H + 0.6).toFixed(2)}mm;width:${G.CELL_W.toFixed(2)}mm;display:flex;justify-content:space-between;align-items:baseline;gap:3mm;font-family:${font};color:${tpl().ink}">`
      + `${hourWords(name, words2)}</div>`;
  }
  const heads = !G.wide ? '' : [...suns.map((sun, i) => ({ i, name: clock(sun.clockMin), words: `sun at ${Math.round(sun.azimuthDeg)}°, ${Math.round(sun.altitudeDeg)}° up` })), ...(frameOn() ? [] : [{ i: suns.length, ...SOUTH_WORDS }])]
    // (the frame's the hour alone, as the shadow page's plans: the sun's bearing left out)
    .map((c) => `<div class="abs" data-sun-eye-head="${esc(c.name)}" style="left:${G.cellAt(0, c.i).left.toFixed(2)}mm;top:${(G.top + 0.4).toFixed(2)}mm;width:${G.CELL_W.toFixed(2)}mm;display:flex;justify-content:space-between;align-items:baseline;gap:2mm;font-family:${font};color:${tpl().ink}">`
      + `${hourWords(c.name, frameOn() ? '' : c.words)}</div>`).join('');

  // each band's label: the path's swatch, its name, storeys and height, its page, and its share with the hours ADG 4A-1 asks over the day
  const swatch = (cp: ComparedPath, pid: string) => (cp.flat ? `<svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none"><rect data-sun-eye-key="${cp.key}" x="0.3" y="0.4" width="5.4" height="2.8" fill="${cp.fill}" stroke="${FLAT_PATH.line}" stroke-width="0.2"/></svg>`
    : `<svg width="6mm" height="3.6mm" viewBox="0 0 6 3.6" style="flex:none"><defs>${hatchOf(pid, cp.ink, cp.angle)}</defs><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${cp.fill}"/><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="url(#${pid})"/>`
    + `<rect data-sun-eye-key="${cp.key}" x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${cp.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(cp.dash, 0.7)}"/></svg>`);
  const storeysOf = (y: FeasibilityResult) => `${y.storeys} ${y.storeys === 1 ? 'storey' : 'storeys'}, ${m1(y.heightM)}`;
  const labels = bands.map((bd, bi) => {
    const names = bd.cps.map((cp) => `${swatch(cp, `sun-eye-key-${cp.key}`)}<span style="font-size:7.5pt;font-weight:700;white-space:nowrap">${esc(TEST_NAME[cp.id])}</span>`).join('<span style="font-size:7.5pt;font-weight:700">and</span>');
    const pages = bd.cps.length > 1 ? `pages ${bd.cps.map((cp) => page(cp.page)).join(' and ')}` : `page ${page(bd.cps[0].page)}`;
    const same = bd.cps.length > 1 ? ', the same envelope' : '';
    return `<div class="abs" data-sun-eye-band="${bd.key}" data-paths="${bd.cps.map((cp) => cp.key).join(' ')}" data-day="${bd.day === undefined ? '' : bd.day.toFixed(4)}" style="left:${G.X0.toFixed(2)}mm;top:${(G.bandTop(bi) + 0.5).toFixed(2)}mm;width:${(G.X1 - G.X0).toFixed(2)}mm;display:flex;align-items:center;gap:1.6mm;font-family:${font};color:${tpl().ink};line-height:1">`
      + `${names}<span style="font-size:6pt;color:#6f6f6f;white-space:nowrap;margin-left:1mm">${esc(terse() ? `${storeysOf(bd.y)} · ${pages} · ${h} h on ${pc(bd.day)} of facade` : `${storeysOf(bd.y)}${same} · ${pages} · ${h} hours or more of sun on ${pc(bd.day)} of its facade, 9 am to 3 pm`)}</span></div>`;
  }).join('');

  // what the page says: the path that keeps the most of its facade in sun over the day, and the one that keeps the least
  const ranked = cps.map((cp) => ({ cp, day: bands.find((bd) => bd.cps.includes(cp))!.day })).filter((r) => r.day !== undefined).sort((p0, p1) => p1.day! - p0.day!);
  const most = ranked[0], least = ranked[ranked.length - 1];
  // (one path compared is named, as the shadow page and the solar analysis name it: "every path" is for two or more)
  // (two options compared say "the two" and "more", as the shadow page does)
  const two = cps.length === 2;
  const says = !most ? 'No option has a facade to test for sun.'
    : ranked.length === 1
      ? `${TEST_NAME[most.cp.id]} has ${h} hours or more of sun on ${pc(most.day)} of its facade, 9 am to 3 pm on 21 June.${cps.length > 1 ? ' No other option has a facade to test.' : ''}`
    : Math.round(most.day! * 100) === Math.round(least.day! * 100)
      ? `${two ? 'Both options have' : 'Every option has'} ${h} hours or more of sun on ${pc(most.day)} of ${two ? 'their' : 'its'} facade, 9 am to 3 pm on 21 June.`
      : `Of the ${two ? 'two' : cps.length} options, ${TEST_NAME[most.cp.id]} gets ${two ? 'more' : 'the most'} sun: ${h} hours or more on ${pc(most.day)} of its facade, 9 am to 3 pm on 21 June. ${TEST_NAME[least.cp.id]} gets ${two ? 'less' : 'the least'}: ${pc(least.day)}.`;
  // paths that build the very same envelope: one band shows them, and the page says so
  const twins = bands.filter((bd) => bd.cps.length > 1).map((bd) => {
    const names = bd.cps.map((cp) => TEST_NAME[cp.id]);
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} have the same envelope, drawn once${flatLook ? `: roof in the first colour, walls in the ${names.length > 2 ? 'others' : 'second'}` : ''}.`;
  }).join(' ');
  const note = terse() ? `Seen from the sun: what shows is in sun. 21 June, on the hour. Assumptions: page ${page(last)}.` : `Each view looks from the sun, so all that is visible is in sun. What an option hides is what it shades. Each option has a row of views; options with the same envelope share one. Existing buildings on site are ${kf ? 'slate blue' : flamingoShade() ? 'deep peach' : 'dark grey'}. Mid winter, on the hour, AEST. Recorded heights, or two storeys if not recorded. Flat ground, no trees. Indicative. All assumptions are on page ${page(last)}.`;

  // the legend: the town as the views draw it, what stands on the site, a path, the figure in each view, the site and
  // the scale; and the sun's path, the days told apart once for the page
  const townSw = heron ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="#ffffff" stroke="#1a1a1a" stroke-width="0.2"/>`
    : flatLook ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${FLAT_TOWN.roof}" stroke="${FLAT_TOWN.line}" stroke-width="0.2"/>`
    : kf ? `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${KF_LINE.wall}" stroke="${SHADOW_KF.edge}" stroke-width="0.2" stroke-dasharray="0.3 0.3"/>`
      : `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${SOLAR_TOWN}" stroke="#8f8f8f" stroke-width="0.15"/>`;
  // (Canary's key says what the dashes are where its views draw them: a key lists what its drawing shows, and at
  // Manly the whole town is dashed beside a key swatch in a whole line)
  const unrecorded = flatLook && [...views.flat(), ...south].some((svg) => svg.includes(`stroke-dasharray="${FLAT_TOWN.unrecorded}"`));
  const lead = cps.find((cp) => cp.lead) ?? cps[0];
  const pathSw = !lead ? '' : flatLook ? `<path d="M0.3,1.5L3,0.4L5.7,1.5L3,2.6Z" fill="${lead.fill}"/><path d="M0.3,1.5L3,2.6V3.4L0.3,2.3Z" fill="${flatWall(lead, 1)}"/><path d="M3,2.6L5.7,1.5V2.3L3,3.4Z" fill="${flatWall(lead, 0)}"/><path d="M0.3,1.5L3,0.4L5.7,1.5V2.3L3,3.4L0.3,2.3ZM0.3,1.5L3,2.6L5.7,1.5M3,2.6V3.4" fill="none" stroke="${FLAT_PATH.line}" stroke-width="0.15" stroke-linejoin="round"/>`
    : lead ? `<defs>${hatchOf('legend-sun-eye-path', lead.ink, lead.angle)}</defs><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${lead.fill}"/><rect x="0.3" y="0.4" width="5.4" height="2.8" fill="url(#legend-sun-eye-path)"/>`
    + `<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="none" stroke="${lead.ink}" stroke-width="0.3" stroke-dasharray="${pathDash(lead.dash, 0.7)}"/>` : '';
  const shareSw = `<rect x="0.2" y="0.5" width="5.6" height="2.6" fill="#ffffff" stroke="${drawn.frame}" stroke-width="0.1"/><text x="3" y="2.35" text-anchor="middle" font-size="1.7" font-weight="700" fill="${drawn.figure}">43%</text>`;
  const scaleNote = frameOn() ? `views ${scaleWords(eyeScale.n)}` : southScale.n === eyeScale.n ? `all views ${scaleWords(eyeScale.n)}` : `views from the sun ${scaleWords(eyeScale.n)}, from the south ${scaleWords(southScale.n)}`;
  const keyRows = [
    { name: '21 June, 9 am to 3 pm, hourly', sw: `<path d="M0.4,1.8H5.6" stroke="${arcInk}" stroke-width="${SUN_PATH.line}"/><circle cx="3" cy="1.8" r="1.25" fill="${sunInk}" stroke="${arcInk}" stroke-width="0.2"/><text x="3" y="1.8" text-anchor="middle" dominant-baseline="central" font-size="1.6" font-weight="700" fill="${hourInk}">12</text>` },
    { name: '21 June, to sunrise and sunset', sw: `<path d="M0.4,1.8H5.6" stroke="${arcInk}" stroke-width="${SUN_PATH.dashed}" stroke-dasharray="${SUN_PATH.dash.join(' ')}"/>` },
    ...refs.map((r) => ({ name: r.name, sw: `<path d="M0.4,1.8H5.6" stroke="${refInk}" stroke-width="${SUN_PATH.ref}"${r.dash ? ` stroke-dasharray="${r.dash}"` : ''}/>` })),
  ];
  const keys = [
    shadowKey(townSw, `Existing neighbouring buildings${unrecorded ? ', dashed where no height is recorded' : ''}`),
    standingOf(b, s).length ? shadowKey(`<rect x="0.3" y="0.4" width="5.4" height="2.8" fill="${standsLook.fill}" stroke="${standsLook.edge}" stroke-width="${kf ? kfWide(0.12) : 0.12}"/>`, terse() ? 'Existing buildings on site' : 'Existing buildings on site, where the option does not build') : '',
    lead ? shadowKey(pathSw, terse() ? 'Option envelope, one row each' : flatLook ? 'Option envelope, in its colour: roof plain, walls darker. One row of views per option, named above it' : 'Option envelope, hatched in its colour, dashed outline. One row of views per option, named above it') : '',
    shadowKey(shareSw, terse() ? 'Facade in sun at that hour' : 'Share of the option\'s facade in sun at that hour'),
    shadowKey(`<rect x="0.4" y="0.5" width="5.2" height="2.6" fill="none" stroke="${siteLineInk()}" stroke-width="0.4" stroke-dasharray="${siteDash(0.4).map((x) => Math.min(x, 1.3)).join(' ')}"/>`, `The site · ${scaleNote}`),
  ].filter(Boolean);
  const legend = `<div data-sun-eye-legend="1" style="flex:1;min-width:0;display:flex;gap:${frameOn() ? FRAME.gap : 6}mm"><div style="flex:1;min-width:0"><div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Legend</div>`
    + keys.join('')
    + (frameOn() ? '</div></div>' : `</div><div data-sun-path-key="1" style="flex:0 0 66mm"><div style="font-size:6.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Sun path, seen from the south</div>`
    + keyRows.map((r) => shadowKey(r.sw, r.name)).join('')
    + (terse() ? (twins ? `<div data-sun-eye-measure="1" style="font-size:6pt;line-height:1.35;margin-top:2mm;color:#8a8a8a;text-transform:none;letter-spacing:0">${esc(twins)}</div>` : '') : `<div data-sun-eye-measure="1" style="font-size:6pt;line-height:1.35;margin-top:2mm;color:#8a8a8a;text-transform:none;letter-spacing:0">Each view gives the share of the option's walls with windows, by area, in sun on 21 June at that hour. The label above each row gives the share with ${h} hours or more, 9 am to 3 pm, as the solar analysis counts it. Blank walls, on a boundary or against another part of the building, are not counted.${twins ? ` ${esc(twins)}` : ''}</div>`)
    + `</div></div>`);
  // (the frame's as the shadow page's (Sami 2026-12-15, "apply this scheme"): the lead and the address over the
  // views, the note up in the header, the key at the page's foot in rows across four columns)
  const bandFrame = `<div class="abs" data-sun-eye-legend="1" style="left:${FRAME.left}mm;bottom:${(297 - FRAME.base).toFixed(2)}mm;width:${FRAME.right - FRAME.left}mm;display:grid;grid-template-columns:repeat(4, 1fr);grid-auto-flow:column;grid-template-rows:repeat(${Math.ceil(keys.length / 4)}, auto);column-gap:${FRAME.gap}mm;font-family:${font};color:${tpl().ink}">${keys.join('')}</div>`;
  const bandSpread = `<div class="abs" data-sun-eye-says="1" style="left:12mm;top:39mm;width:58mm;font-size:6pt;line-height:1.35;color:#8a8a8a;font-family:${font}">${esc(tied(note))}</div>`
    + `<div class="abs" data-sun-eye-says="2" style="left:75.3mm;top:39mm;width:122mm;font-size:9pt;font-weight:700;line-height:1.25;color:${SAYS_INK};font-family:${font}">${esc(says)}</div>`
    + `<div class="abs" data-sun-eye-heading="1" style="left:${PAGE_X + 12}mm;top:9mm;width:${PAGE_W - 24}mm;display:flex;gap:8mm;align-items:flex-start;font-family:${font};color:${tpl().ink}">${legend}</div>`;
  const band = frameOn() ? bandFrame : bandSpread;
  const cells = bands.map((_, bi) => suns.map((__, i) => views[i][bi]).join('') + south[bi]).join('');
  return { id: `${page(n)}_sun_eye_views`, title: 'Sun eye views', subtitle: subtitleOf(b, s), textHtml: '', figureHtml: band + heads + labels + cells, full: true, wide: 'right', headNote: frameOn() ? tied(twins ? `${note} ${twins}` : note) : undefined, narrative: frameOn() ? says : undefined, accent: inks().accent, sources: '' };
}
