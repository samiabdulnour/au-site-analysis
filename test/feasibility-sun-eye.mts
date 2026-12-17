/* The sun eye views of every path, on made-up lots.
 *
 * Z. 2026-12, of the deck's sun pages: "sun eye views, i am not very convinced
 * if they should be there, if so - 1 for sun eye view for all options - same
 * layout as shadow diagram. 8.th image in right bottom will show the building
 * from south showing the sun path around probably".
 *
 * Then, of the page that drew every path into the same eight views: "there are
 * still issues with wrong overlaying. reshape to comply is not layed properly.
 * also you cant really read much from this. keep the same graphical langguage.
 * just try to find solution so you can see all options". And of the solar page's
 * figures: "i think they should be kind of writen in diagram. smaller numbers
 * maybe".
 *
 * So the page is small multiples: a band a path (the paths that build the very
 * same envelope one band), each band the same eight views, seven from the sun on
 * 21 June, 9 am to 3 pm, and the building from the south with the sun's path
 * round it; each view drawn in true depth, face by face; in each view's corner
 * the share of the path's facade in sun at the hour, over each band the share
 * with 2 hours or more, the solar analysis's figure. The checks of the design
 * before (eight cells for the whole page, the smaller path laid over the larger,
 * what stands under every path, the table of figures on the right page) are
 * rewritten here to assert this one, each at least as strictly: every band's
 * cells, hatches and outlines, its figures against the solar analysis's, the
 * grid, the one scale stated, and the depth of every face against a ray cast
 * through the solids. That depth check first met no tier standing on another and
 * passed while the deck's stepped paths were drawn wrong; it now has a tower on a
 * podium and an L of what stands round a corner of it, and runs on every view
 * the page draws too (section 1, and the page in depth in section 2). The words
 * that said a path has a row (it has a band: two rows of four at Maroubra, and
 * one shared by two paths at Lidcombe) are checked as band now, as strictly.
 * It stands after the shadow compliance; FEASIBILITY_SUN_EYE=0
 * leaves it out and the deck else as it is. Nothing here asks a network.
 *
 * Canary draws it in flat colour. Z. 2026-12: "the shadow analysis and sun eye
 * view for canary could be different. colourfull withoth hatches like that". So
 * in Canary, and in Canary alone, a path's envelope is a solid volume: its roof
 * its colour, its walls a darker tone of it, black lines, no hatch, no pale fill
 * and no dashed outline; the town round it white in a black line; the swatches
 * over the bands and the key the same solid colour. The checks that pinned the
 * hatch are asked of the other three styles as they were, and of Canary the
 * flat drawing, each as strictly.
 *
 * Those colours were the dark inks of a hatch, and Z. 2026-12: "canary is too
 * dark. use different colours for shadow and sun eye", then "ideally some from
 * the pallete we have". So a path's roof is its colour, light (pathLook's
 * fill), and its walls that colour toned toward the darker tone its line is
 * drawn in, never toward black: every wall L* 49 or over.
 *
 * Kingfisher draws this page and the shadow compliance with no black. Z.
 * 2026-12: "also for kingfisher. do those pages without black line if
 * possible", as its solar analysis was drawn. Every line of the two drawings
 * that was the page's near black or a grey is in the solar analysis's blues.
 * Then the fills: of what stood on the site, drawn in a teal, "dont like this
 * turqouis"; and "try to change the grey fills, try to do colour hatch?", of
 * which Z. chose "Slate blue hatch A". So each shadow of what stands on the
 * plans is a hatch on white, the neighbours' a pale blue at 135° and what
 * stands on the site's a slate blue across; the hours laid together are the
 * outline blue; what stands in the views is a slate blue and the lot lines the
 * pale blue of the storeys. Each mark is asked its ink, each hatch its pattern
 * and the white under it, the keys what the drawing shows, and both pages are
 * laid out in Chromium and every ink read as painted. The other styles are
 * asked to stand as they were.
 *
 *   npx tsx test/feasibility-sun-eye.mts
 */

import { renderFeasibilityDeck, feasibilityStudy, pathsOf, deckOrder, siteLonLat, storeyZ, SOLAR_TOWN, SHADOW_FLAT, SHADOW_KF, shadeFlat, TEST_NAME, PAGE_H, siteLineInk, pathLook, flatPaths, pathDash, type FeasibilityBundle, type ComparedId, type PathSun, type ShadeHatch } from '../src/render/feasibilitySheet.js';
import { sunEyeSlide, eyeView, hides, drawnFirst, outlineDash, welded, flatWall, type EyeFace, type EyeView } from '../src/render/feasibilitySunEye.js';
import { solarAnalysisSlide, solarStrips, facadeShare } from '../src/render/feasibilitySolar.js';
import { facadeSun, winterSun, ON_THE_HOUR } from '../src/lib/solarAccess.js';
import type { FeasibilityResult, XY } from '../src/lib/feasibility.js';
import { withTemplate, templateFor, tpl, tint, mix } from '../src/render/template.js';
import { INK } from '../src/render/atlasKit.js';
import { sunBands } from '../src/render/facadeElevation.js';
import { kfLine, KF_LINE, KF_TOWN, KF_VIOLET } from '../src/render/axonometric.js';
import { SUN_LINE } from '../src/render/sunHatch.js';
import { launch, fitSlides } from '../src/render/pdf.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

// (the deck these checks read: the floors drawn plain, whatever the shell names)
process.env.UNIT_LIBRARY = '0';
process.env.FEASIBILITY_FLOORS_MANNER = 'plain';
// (and Kingfisher in its line look whatever the shell holds)
delete process.env.KINGFISHER_3D;

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
/** One render with an environment switch set to a value, or (undefined) taken off; put back after. */
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};
const inRing = (p: XY, rg: XY[]): boolean => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if (rg[i].y > p.y !== rg[j].y > p.y && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) inside = !inside;
  return inside;
};
const inRings = (p: XY, rings: XY[][]) => rings.reduce((k, rg) => k + (inRing(p, rg) ? 1 : 0), 0) % 2 === 1;
const pc = (v: number) => `${Math.round(v * 100)}%`;
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The black of Canary's lines where it draws its paths in flat colour. */
const FLAT_LINE = '#111111';
/** Whether a fill is a colour toned toward its darker tone by a share between `lo` and `hi`, every channel by the one share (a rounding apart). */
const toned = (fill: string, colour: string, tone: string, lo: number, hi: number): boolean => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const f = rgb(fill), c = rgb(colour), d = rgb(tone), far = c.map((v, i) => Math.abs(v - d[i])), top = far.indexOf(Math.max(...far));
  if (far[top] < 16) return false;
  const k = (c[top] - f[top]) / (c[top] - d[top]);
  return k >= lo && k <= hi && c.every((v, i) => Math.abs(f[i] - (v + (d[i] - v) * k)) <= 1.6);
};
/** The shares a wall of a path in flat colour is toned by, full to the sun and turned from it, a rounding wider (FLAT_PATH.wall in feasibilitySunEye.ts: 0.3, and 0.25 more). */
const WALL_TONE = [0.29, 0.56] as const;
/** A colour's lightness, CIE L*. */
const lightness = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return 116 * (y > 216 / 24389 ? Math.cbrt(y) : (24389 / 27 * y + 16) / 116) - 16; };
// (a colour measured as the solar analysis's checks measure one, test/feasibility-solar.mts: CIE L*a*b*, ΔE CIE76, its
// chroma, WCAG's contrast, and an ink as a dichromat sees it, Machado, Oliveira and Fernandes's matrices, severity 1)
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const lum = (hex: string) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const lab = (hex: string) => {
  const [r, g, b] = linear(hex);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, lum(hex), (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};
const dE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const chroma = (hex: string) => Math.hypot(lab(hex)[1], lab(hex)[2]);
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const DICHROMAT = {
  deuteranope: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  protanope: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
const dichromat = (hex: string, who: keyof typeof DICHROMAT) => {
  const c = linear(hex);
  return `#${DICHROMAT[who].map((row) => row.reduce((t, k, i) => t + k * c[i], 0)).map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0')).join('')}`;
};
/** A black or a grey, as the solar analysis's checks have it: next to no colour in it (chroma under 10), or as dark as a black whatever colour is in it (L* under 20); white apart. */
const isGrey = (hex: string) => hex.toLowerCase() !== '#ffffff' && (chroma(hex) < 10 || lab(hex)[0] < 20);
/** A fill as dark as a black or a grey can be and read as one: a grey under L* 80 (the darker grey that stood on the site was 65; the pale greys that say something, the neighbours' shadow 87 and their walls 92, are over it). */
const darkFill = (hex: string) => isGrey(hex) && lab(hex)[0] < 80;
/** A colour's hue and saturation, HSL: the hue in degrees. */
const hsl = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  const h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)) };
};
const hueOf = (hex: string) => hsl(hex).h;
/** Kingfisher's teal that was on its shadow compliance and sun eye views, its town's pale cyan of the lots, and that teal at half, the shade on the plans. */
const TEAL = [KF_TOWN.r4, KF_TOWN.lot, tint(KF_TOWN.r4, 0.5)];
/** A teal: hue 170° to 190°, not a grey (the teal was 182°, its pale cyan and its half 183°; what is rebuilt's cerulean, an option's own ink, is 194°). */
const tealish = (hex: string) => hueOf(hex) >= 170 && hueOf(hex) <= 190 && hsl(hex).s >= 0.2;
/** A shadow's hatch as a plan, a key or a chip defines it, by its pattern's id: its tile, its turn, its line down the middle, its ink and width. */
const patternOf = (svg: string, id: string) => new RegExp(`<pattern id="${reEsc(id)}" patternUnits="userSpaceOnUse" width="([\\d.]+)" height="([\\d.]+)" patternTransform="rotate\\((-?[\\d.]+)\\)"><path d="M([\\d.]+),0V([\\d.]+)" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\\d.]+)"/></pattern>`).exec(svg);
/** Whether that pattern is the hatch `h`: a line `h.w` wide in `h.ink` every `h.pitch` mm, turned `h.angle`. */
const isHatch = (m: RegExpExecArray | null, h: ShadeHatch) => !!m && Number(m[1]) === h.pitch && Number(m[2]) === h.pitch && Number(m[3]) === h.angle && Number(m[4]) === h.pitch / 2 && Number(m[5]) === h.pitch && m[6] === h.ink && Number(m[7]) === h.w;

// ---- the depth audit: a ray through the solids at every point of the paper, against what the drawing shows ----
type Fit = { k: number; tx: number; ty: number };
type Sol = { rings: XY[][]; z0: number; z1: number };
/** How far along the line of sight a solid is first met at a point of the paper (null where it is not): the reference, a ray through the solid itself, its roof and every wall. */
const solidHit = (sol: Sol, X: number, Y: number, v: EyeView['v'], fit: Fit): number | null => {
  const px = (X - fit.tx) / fit.k, py = (Y - fit.ty) / fit.k;
  let best: number | null = null;
  const pd = (-py - sol.z1 * v.cosE) / v.sinE, p = { x: v.r.x * px + v.d.x * pd, y: v.r.y * px + v.d.y * pd };
  if (inRings(p, sol.rings)) best = pd * v.cosE - sol.z1 * v.sinE;
  for (const rg of sol.rings) rg.forEach((a, i) => {
    const b = rg[(i + 1) % rg.length], ar = a.x * v.r.x + a.y * v.r.y, br = b.x * v.r.x + b.y * v.r.y;
    if (Math.abs(br - ar) < 1e-12) return;
    const w = (px - ar) / (br - ar);
    if (w < 0 || w > 1) return;
    const q = { x: a.x + w * (b.x - a.x), y: a.y + w * (b.y - a.y) }, qd = q.x * v.d.x + q.y * v.d.y, z = (-py - qd * v.sinE) / v.cosE;
    if (z >= sol.z0 - 1e-9 && z <= sol.z1 + 1e-9) { const sd = qd * v.cosE - z * v.sinE; if (best === null || sd < best) best = sd; }
  });
  return best;
};
/** How far along the line of sight a face eyeView draws is met at a point of the paper (null where it is not). */
const faceHit = (f: EyeFace, X: number, Y: number, v: EyeView['v'], fit: Fit): number | null => {
  const px = (X - fit.tx) / fit.k, py = (Y - fit.ty) / fit.k;
  if (f.kind === 'roof') {
    const pd = (-py - f.z1 * v.cosE) / v.sinE, p = { x: v.r.x * px + v.d.x * pd, y: v.r.y * px + v.d.y * pd };
    return inRings(p, f.rings) ? pd * v.cosE - f.z1 * v.sinE : null;
  }
  const ar = f.a.x * v.r.x + f.a.y * v.r.y, br = f.b.x * v.r.x + f.b.y * v.r.y;
  if (Math.abs(br - ar) < 1e-9) return null;
  const w = (px - ar) / (br - ar);
  if (w < 0 || w > 1) return null;
  const p = { x: f.a.x + w * (f.b.x - f.a.x), y: f.a.y + w * (f.b.y - f.a.y) }, pd = p.x * v.d.x + p.y * v.d.y, z = (-py - pd * v.sinE) / v.cosE;
  return z >= f.z0 && z <= f.z1 ? pd * v.cosE - z * v.sinE : null;
};
const onPaper = (f: EyeFace, X: number, Y: number) => inRings({ x: X, y: Y }, f.paper);
/** The fit a view is drawn at, read back from where it sets the ground's origin and a metre across the paper. */
const fitOf = (view: EyeView): Fit => { const o = view.at({ x: 0, y: 0 }, 0); return { k: view.at(view.v.r, 0).x - o.x, tx: o.x, ty: o.y }; };
/**
 * The points of the paper where a drawing shows something farther than the nearest surface there, the faces painted in
 * `order`, each left out where `cut` says it is cut; and how often each case was met. The truth is the nearest of the
 * solids, the path's, what stands' and the town's that can stand over the site on the paper.
 */
function depthAudit(view: EyeView, fit: Fit, order: number[], cut: (fi: number, X: number, Y: number) => boolean, step?: number) {
  const rank = new Map(order.map((fi, k) => [fi, k]));
  const bx = view.faces.flatMap((f) => f.paper.flat());
  const x0 = Math.min(...bx.map((q) => q.x)), x1 = Math.max(...bx.map((q) => q.x)), y0 = Math.min(...bx.map((q) => q.y)), y1 = Math.max(...bx.map((q) => q.y));
  const at = (p: XY, z: number) => ({ x: (p.x * view.v.r.x + p.y * view.v.r.y) * fit.k + fit.tx, y: -((p.x * view.v.d.x + p.y * view.v.d.y) * view.v.sinE + z * view.v.cosE) * fit.k + fit.ty });
  const town = view.solids.town.filter((sol) => { const q = sol.rings.flat().flatMap((p) => [at(p, sol.z0), at(p, sol.z1)]); return Math.max(...q.map((r) => r.x)) > x0 && Math.min(...q.map((r) => r.x)) < x1 && Math.max(...q.map((r) => r.y)) > y0 && Math.min(...q.map((r) => r.y)) < y1; });
  const dx = step ?? Math.max(0.05, Math.max(x1 - x0, y1 - y0) / 160);
  let wrong = 0;
  const met = { townOverPath: 0, pathOverTown: 0, pathOverStands: 0, standsOverPath: 0, pathOverPath: 0 };
  const where: string[] = [];
  const min = (xs: (number | null)[]) => xs.reduce<number>((t, x) => (x !== null && x < t ? x : t), Infinity);
  for (let X = x0 + 0.0137; X < x1; X += dx) for (let Y = y0 + 0.0119; Y < y1; Y += dx) {
    const paths = view.solids.path.map((sol) => solidHit(sol, X, Y, view.v, fit)), sPath = min(paths), sStands = min(view.solids.stands.map((sol) => solidHit(sol, X, Y, view.v, fit)));
    const sSite = Math.min(sPath, sStands);
    if (sSite === Infinity) continue;
    const sTown = min(town.map((sol) => solidHit(sol, X, Y, view.v, fit))), truth = Math.min(sSite, sTown);
    const hits = view.faces.map((f, i) => ({ i, s: faceHit(f, X, Y, view.v, fit) })).filter((q): q is { i: number; s: number } => q.s !== null);
    const shown = hits.filter((q) => !cut(q.i, X, Y)).sort((p, q) => rank.get(q.i)! - rank.get(p.i)!)[0];
    const bad = shown ? shown.s > truth + 1e-3 : sSite < sTown - 1e-3;
    if (bad) { wrong++; if (where.length < 3) where.push(`${X.toFixed(1)},${Y.toFixed(1)}`); }
    if (sTown < sPath - 1e-3 && sPath < Infinity) met.townOverPath++;
    if (sPath < sStands && sTown < Infinity && sTown > sPath + 1e-3) met.pathOverTown++;
    if (sPath < Infinity && sStands < Infinity && sPath < sStands - 1e-3) met.pathOverStands++;
    if (sPath < Infinity && sStands < sPath - 1e-3) met.standsOverPath++;
    if (sPath <= sStands && paths.filter((x) => x !== null && x > sPath + 1e-3).length > 0) met.pathOverPath++;
  }
  return { wrong, met, where };
}
/** The order eyeView gave before: a rule between any two faces whose boxes meet, a ring broken at the least held face, the farther first; nothing cut. */
function boxOrder(view: EyeView): number[] {
  const f = view.faces, n = f.length, after: number[][] = f.map(() => []), held = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const k = drawnFirst(f[i], f[j], view.v);
    if (k > 0) { after[i].push(j); held[j]++; } else if (k < 0) { after[j].push(i); held[i]++; }
  }
  const done = new Array<boolean>(n).fill(false), out: number[] = [];
  while (out.length < n) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && !held[i] && (pick < 0 || f[i].far > f[pick].far)) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || held[i] < held[pick] || (held[i] === held[pick] && f[i].far > f[pick].far))) pick = i;
    done[pick] = true;
    out.push(pick);
    for (const j of after[pick]) held[j]--;
  }
  return out;
}
const boxed: number[] = [];

// ============================================================================================================
// 1. Depth, against a ray cast through made-up scenes
// ============================================================================================================
// For each point of the paper the face the drawing shows (the last painted there that the town does not cut, nor a
// face of the site painted before it that stands in front of it, else the town) must be the nearest along the line of
// sight, the nearest found by casting a ray through the solids themselves, not through eyeView's faces.
//
// Scene A: a path of two blocks, the low one nearer the sun than the tall one and listed first (as a path's tiers may
// come: the path reshaped to comply has two buildings, and the farther was laid over the nearer); what stands on the
// site in the gap between them and in front of the low one; a neighbour between the sun and the path, and one behind
// it. The order the page drew in before (what stands first, then the path's solids as listed, the whole site laid into
// the town at one depth) fails it.
//
// Scene B, added because scene A had no tier standing on another and no roof bent round a corner, and so passed while
// the deck's stepped paths were drawn wrong (the podium's roof painted over the tower's long wall at 1 pm to 3 pm, what
// stands painted over the reshaped path's far building): a podium with a narrower tower on it, flush with the podium on
// its south side and set back on the others, and an L of what stands wrapped round the podium's north-east corner, in
// front of its north wall and beside its east wall, behind it. The order eyeView gave then (a rule between any two
// faces whose boxes met, so faces that never overlap held each other in a ring, which was broken at the least held
// face, and a roof on both sides of a wall left to chance) fails it; eyeView must not, nor ever need to break a ring.
{
  const block = (x0: number, y0: number, x1: number, y1: number, z1: number, z0 = 0): Sol => ({ rings: [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]], z0, z1 });
  const L = (pts: number[][], z1: number): Sol => ({ rings: [pts.map(([x, y]) => ({ x, y }))], z0: 0, z1 });
  const scenes = [
    { name: 'A', path: [block(0, 20, 24, 30, 6), block(0, 0, 24, 14, 20)], stands: [block(4, 15, 10, 19, 4), block(14, 33, 20, 37, 4)], town: [block(8, 40, 20, 46, 16), block(-4, -24, 28, -12, 30)] },
    { name: 'B', path: [block(0, 0, 30, 20, 12), block(6, 0, 24, 14, 21, 12)], stands: [L([[22, 21], [31, 21], [31, 8], [34, 8], [34, 24], [22, 24]], 4)], town: [block(8, 34, 22, 40, 14), block(-4, -26, 30, -14, 30)] },
  ];
  const fit = { k: 1, tx: 70, ty: 70 };
  const cams = [{ azimuthDeg: 0, elevationDeg: 30 }, { azimuthDeg: 20, elevationDeg: 22 }, { azimuthDeg: 340, elevationDeg: 35 }, { azimuthDeg: 45, elevationDeg: 18 }];
  for (const sc of scenes) for (const cam of cams) {
    const name = `depth, scene ${sc.name}, the sun at ${cam.azimuthDeg}°, ${cam.elevationDeg}° up`;
    const view = eyeView(sc.path, sc.stands, sc.town, cam, fit);
    check(`${name}: every face painted once`, view.order.length === view.faces.length && new Set(view.order).size === view.faces.length);
    check(`${name}: no ring of faces to break`, view.loops === 0, `${view.loops} rings`);
    // eyeView: the faces in its order, each cut where the town faces it lists stand, and where the faces of the site it lists do
    const now = depthAudit(view, fit, view.order, (fi, X, Y) => view.town[fi].some((j) => onPaper(view.townFaces[j], X, Y)) || view.cut[fi].some((j) => onPaper(view.faces[j], X, Y)));
    check(`${name}: what the drawing shows at every point is the nearest face there`, now.wrong === 0, `${now.wrong} points wrong, at ${now.where.join(' ')}`);
    const cut = view.faces.filter((f) => f.who === 'stands' && f.seams).length;
    if (sc.name === 'A') {
      check(`${name}: the scene meets every case (a neighbour over the path, the path over the town behind, the path over what stands and what stands over it, one building of the path over the other)`,
        now.met.townOverPath > 0 && now.met.pathOverTown > 0 && now.met.pathOverStands > 0 && now.met.standsOverPath > 0 && now.met.pathOverPath > 0, JSON.stringify(now.met));
      // the order before: what stands first, then the path's solids as listed (by their foot, the same for both), each
      // solid's walls farther first, then its roof; the whole site at one depth in the town
      const solidOf = (f: EyeFace) => (f.who === 'stands' ? -1000 : 0) + f.solid;
      const before = view.faces.map((f, i) => ({ f, i })).sort((p, q) => solidOf(p.f) - solidOf(q.f) || (p.f.kind === q.f.kind ? q.f.far - p.f.far : p.f.kind === 'roof' ? 1 : -1)).map((q) => q.i);
      const roofs = view.faces.filter((f) => f.kind === 'roof');
      const siteDepth = roofs.reduce((t, f) => t + f.far, 0) / roofs.length;
      const townDepth = (j: number) => view.townFaces.find((g) => g.kind === 'roof' && g.solid === view.townFaces[j].solid)!.far;
      const old = depthAudit(view, fit, before, (_, X, Y) => view.townFaces.some((g, j) => townDepth(j) < siteDepth && onPaper(g, X, Y)));
      check(`${name}: the order the page drew in before fails the same scene`, old.wrong > 0, `${old.wrong} points wrong`);
    } else {
      check(`${name}: the scene meets its cases (the tower over the podium's roof, what stands over the path)`, now.met.pathOverPath > 0 && now.met.standsOverPath > 0, JSON.stringify(now.met));
      // (from the north-north-west the podium's east wall is turned away: the L's arm beside it lies behind the north
      // wall, its arm along the north in front of it)
      if (cam.azimuthDeg === 340) check(`${name}: the L of what stands both in front of the podium's north wall and behind it, cut in two along it`, cut >= 2 && now.met.pathOverStands > 0, `${cut} pieces; ${JSON.stringify(now.met)}`);
    }
    if (sc.name === 'B') boxed.push(depthAudit(view, fit, boxOrder(view), () => false).wrong);
  }
  check('depth, scene B: the order by boxes alone, its rings broken at the least held face, fails the scene', boxed.some((k) => k > 0), boxed.join(' '));
  // the sun's path behind the building: a point behind the tall block is hidden from a camera at the north, one in front
  // of everything is not, nor one over the low block that the neighbour north of it stands below
  const view = eyeView(scenes[0].path, scenes[0].stands, scenes[0].town, cams[0], fit), all = [...view.faces, ...view.townFaces];
  check('depth: a point behind the building hidden, one in front of it and one over the low block not',
    all.some((f) => hides(f, { x: 12, y: -5 }, 2, view.v)) && !all.some((f) => hides(f, { x: 12, y: 60 }, 2, view.v)) && !all.some((f) => hides(f, { x: 12, y: 25 }, 10, view.v)));
}

// ============================================================================================================
// 2. The page
// ============================================================================================================
// A 36 × 62 m R4 lot whose ratio stops the building below its height, so the paths diverge: a low house west of it,
// a taller block of flats to its south-east, one north of it between the sun and the site, and a shed on the site
// itself, lower than the controls (no path of its own).
const dLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), dLat = 1 / 110574, x0 = 151.2, y0 = -33.9;
const lot = (wM: number, dM: number, ox = 0, oy = 0) => [[ox, oy], [ox + wM, oy], [ox + wM, oy + dM], [ox, oy + dM], [ox, oy]].map(([x, y]) => [x0 + x * dLon, y0 + y * dLat]);
const neighbour = (ring: number[][], heightM: number) => ({ rings: [ring], heightM, known: true, storeys: Math.round(heightM / 3.1) });
const site = {
  address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true,
  siteAreaSqm: 36 * 62, controls: { zoneCode: 'R4', maxHeightM: 29, heightUnits: 'm', fsr: 2.2, heritage: [] },
  siteRing: lot(36, 62), frontages: ['TEST ST', null, null, null], roads: [], buildingsSource: 'none', policyAtSite: [], parcels: [],
  context: [neighbour(lot(14, 20, -24, 8), 6.2), neighbour(lot(20, 30, 46, -44), 20), neighbour(lot(30, 10, 2, 70), 24)],
  existing: [{ footprintSqm: 60, heightM: 4.5, storeys: 1, rings: [lot(6, 10, 2, 50)] }],
} as unknown as FeasibilityBundle;
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
const preview = <T,>(run: () => T) => withEnv('FEASIBILITY_SUN_EYE', undefined, run);

const s0 = feasibilityStudy(site), order = deckOrder(site, s0, pathsOf(site, s0)).paths;
const { lat, lon } = siteLonLat(site);
const suns = winterSun(lat, lon, ON_THE_HOUR);
const HOURS = ['9 am', '10 am', '11 am', '12 pm', '1 pm', '2 pm', '3 pm'];

/** A path's share of its facade in sun at each hour, the reference: its windowed walls by area (each at its tier's levels, a blank wall and one against another part of the building left out, as the solar analysis counts them), lit as pathSun lights them. */
const hourly = (y: FeasibilityResult, ps: PathSun): (number | undefined)[] => {
  const { internal } = solarStrips(y, ps.facades);
  const counted = ps.facades.map((fc) => { const z = storeyZ(y, y.tiers[fc.tier]); return fc.cells.map((cl) => (fc.blank || internal(fc, cl) ? 0 : (cl.t1 - cl.t0) * fc.lengthM * (z.top(cl.storey) - z.bottom(cl.storey)))); });
  const all = counted.flat().reduce((t, a) => t + a, 0);
  return ON_THE_HOUR.map((min) => {
    const mo = ps.moments.find((m) => m.sun.clockMin === min);
    return mo && all > 0 ? counted.reduce((t, row, fi) => t + row.reduce((u, a, ci) => u + (mo.lit[fi]?.[ci] ? a : 0), 0), 0) / all : undefined;
  });
};
/** A path's envelope, as the page tells two paths apart: its tiers' plates and levels. */
const shapeOf = (y: FeasibilityResult) => { const z = storeyZ(y); return JSON.stringify(y.tiers.filter((t) => Math.min(t.to, y.storeys) >= t.from).map((t) => [t.plate.map((rg) => rg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)), z.bottom(t.from).toFixed(1), z.top(Math.min(t.to, y.storeys)).toFixed(1)])); };
const numbers = (d: string) => { const n = [...d.matchAll(/-?[\d.]+/g)].map((m) => Number(m[0])), out: { x: number; y: number }[] = []; for (let i = 0; i + 1 < n.length; i += 2) out.push({ x: n[i], y: n[i + 1] }); return out; };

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
  const look = withTemplate(templateFor('feasibility', theme), () => ({ deep: INK.blue.deep, pale: INK.blue.light, bands: sunBands().map((bd) => bd.fill), site: siteLineInk(), shade: shadeFlat(), kf: !!kfLine(), heron: tpl().id === 'heron', flat: flatPaths() }));
  // (Canary alone draws its paths in flat colour, with no hatch: Z. 2026-12, "the shadow analysis and sun eye view for
  // canary could be different. colourfull withoth hatches like that")
  const flat = theme === 'canary';
  check(t('Canary alone draws its paths in flat colour'), look.flat === flat, String(look.flat));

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
  const idOf = (key: string) => key.replace(/_(\w)/g, (_, ch: string) => ch.toUpperCase()) as ComparedId;
  // (each path in its own look, by the path, as every page comparing them draws it: render/feasibilitySheet.ts pathLook.
  // The paths took the hours of sun's colours in turn, and in Heron green, tan and pale blue beside its one colour.)
  const lookOf = new Map(tested.map((key) => [key, withTemplate(templateFor('feasibility', theme), () => pathLook(idOf(key)))]));
  const inkOf = new Map([...lookOf].map(([key, lk]) => [key, lk.ink.toLowerCase()]));
  // (the colour a path is filled with where the style draws it flat, Canary: light, its ink the darker tone of it)
  const colOf = new Map([...lookOf].map(([key, lk]) => [key, (lk.fill ?? lk.ink).toLowerCase()]));
  const wallTones: { key: string; fill: string }[] = [];
  check(t('two paths or more are compared, each in an ink of its own'), tested.length >= 2 && new Set(inkOf.values()).size === tested.length, [...inkOf].join(' '));
  check(t('the path within the controls in the deep blue, in Heron black'), inkOf.get('within_controls') === (look.heron ? '#000000' : look.deep.toLowerCase()), inkOf.get('within_controls'));
  if (look.heron) check(t('Heron\'s paths told apart by the angle of the hatch and the dashes of the line too'), new Set([...lookOf.values()].map((lk) => lk.angle)).size === tested.length && new Set([...lookOf.values()].map((lk) => lk.dash.join())).size === tested.length);
  else if (flat) check(t('Canary: every path flat, no hatch to turn; each path\'s line in dashes of its own'), [...lookOf.values()].every((lk) => lk.flat === true) && new Set([...lookOf.values()].map((lk) => lk.dash.join())).size === tested.length, [...lookOf.values()].map((lk) => `${lk.flat} ${lk.dash.join()}`).join(' | '));
  else check(t('the hatches at 45°, the lines in one dash'), [...lookOf.values()].every((lk) => !lk.flat && lk.angle === 45 && lk.dash.join() === '1.7,0.9'));

  // ---- the bands: a path each, the paths that build the very same envelope one, every path in one band, in deck order ----
  const entryOf = (key: string) => order.find((e) => e.p.sc.id === idOf(key))!;
  const bands = [...h.matchAll(/<div class="abs" data-sun-eye-band="(\w+)" data-paths="([\w ]+)" data-day="([\d.]*)"[\s\S]*?(?=<div class="abs" data-sun-eye-band=|<svg class="abs"|$)/g)]
    .map((m) => ({ key: m[1], paths: m[2].split(' '), day: m[3] === '' ? undefined : Number(m[3]), html: m[0] }));
  check(t('every path in one band, in deck order, a band named by its first path'), JSON.stringify(bands.flatMap((bd) => bd.paths)) === JSON.stringify(tested) && bands.every((bd) => bd.key === bd.paths[0]), bands.map((bd) => bd.paths.join('+')).join(' | '));
  check(t('paths share a band only where they build the very same envelope; bands apart differ in envelope or in sun'), bands.every((bd) => bd.paths.every((k) => shapeOf(entryOf(k).test!.ps.y) === shapeOf(entryOf(bd.key).test!.ps.y)))
    && bands.every((bd, i) => bands.every((other, j) => i === j || shapeOf(entryOf(bd.key).test!.ps.y) !== shapeOf(entryOf(other.key).test!.ps.y) || pc(bd.day ?? -1) !== pc(other.day ?? -1))));

  // ---- the grid: each band its eight views, seven from the sun and the last from the south ----
  const cells = [...h.matchAll(/<svg class="abs" data-sun-eye-view="(\d+)-(\w+)" data-band="(\w+)" style="left:([\d.]+)mm;top:([\d.]+)mm" width="([\d.]+)mm" height="([\d.]+)mm"[\s\S]*?<\/svg>/g)]
    .map((m) => ({ band: Number(m[1]), name: m[2], key: m[3], left: Number(m[4]), top: Number(m[5]), w: Number(m[6]), h: Number(m[7]), svg: m[0] }));
  check(t('each band its eight views: the seven hours from the sun, then from the south'), bands.length >= 1 && bands.every((bd, bi) => cells.filter((c) => c.band === bi).map((c) => `${c.key}:${c.name}`).join(',') === ['0', '1', '2', '3', '4', '5', '6', 'south'].map((nm) => `${bd.key}:${nm}`).join(',')) && cells.length === bands.length * 8,
    cells.map((c) => `${c.band}-${c.name}`).join(','));
  {
    const wide = bands.length >= 3, cols = wide ? 8 : 4;
    const same = cells.every((c) => Math.abs(c.w - cells[0].w) < 0.01 && Math.abs(c.h - cells[0].h) < 0.01);
    const colLefts = [...new Set(cells.map((c) => c.left.toFixed(2)))].map(Number).sort((a, c) => a - c);
    const overlap = cells.some((c, i) => cells.some((d, j) => i < j && c.left < d.left + d.w - 0.01 && d.left < c.left + c.w - 0.01 && c.top < d.top + d.h - 0.01 && d.top < c.top + c.h - 0.01));
    const rowsOf = (bi: number) => new Set(cells.filter((c) => c.band === bi).map((c) => c.top.toFixed(2))).size;
    const right = Math.max(...cells.map((c) => c.left + c.w)), bottom = Math.max(...cells.map((c) => c.top + c.h));
    check(t(`the grid: ${wide ? 'three bands or more, eight across, a row a band' : 'one or two bands, each two rows of four'}, the views one size, none over another`),
      same && !overlap && colLefts.length === cols && bands.every((_, bi) => rowsOf(bi) === (wide ? 1 : 2)), `${colLefts.length} columns; rows ${bands.map((_, bi) => rowsOf(bi)).join(',')}`);
    // (as large as the pages' margins let them: 12 mm in at each side, as the text frames, down to the foot, under the
    // heading. Sami 2026-12-13 of the shadow plans beside them: "very close to the page margin")
    check(t('the grid: the views as large as the margins let them, margin to margin, under the heading to the foot'), Math.abs(Math.min(...cells.map((c) => c.left)) - 12) < 0.5 && Math.abs(right - 408) < 0.5 && bottom > PAGE_H - 14 && bottom <= PAGE_H - 8
      && Math.min(...cells.map((c) => c.top)) > 58 && cells[0].w > (wide ? 46 : 95) && cells[0].h > (wide ? 40 / Math.max(1, bands.length - 2) : 48), `${cells[0].w}×${cells[0].h}, right ${right.toFixed(1)}, foot ${bottom.toFixed(1)}`);
    const heads = [...h.matchAll(/data-sun-eye-head="([^"]+)"/g)].map((m) => m[1]);
    const strips = [...h.matchAll(/data-sun-eye-strip="([^"]+)" data-band="(\w+)"/g)].map((m) => `${m[2]}:${m[1]}`);
    const names = [...HOURS, 'From the south'];
    check(t(wide ? 'the hours written once, over the columns' : 'the hours written under each view'), wide
      ? heads.join(',') === names.join(',') && strips.length === 0
      : heads.length === 0 && strips.join(',') === bands.flatMap((bd) => names.map((nm) => `${bd.key}:${nm}`)).join(','), (wide ? heads : strips).join(','));
  }

  // ---- each band in its own path's colours: hatched in its ink over the pale fill, outlined dashed in it; none solid,
  // no other band's path in its views ----
  for (const c of cells) {
    const bd = bands[c.band];
    if (!bd) continue;
    const two = bd.paths.length > 1, lead = bd.paths[0];
    const group = [...c.svg.matchAll(/<g data-sun-eye-path="(\w+)">([\s\S]*?)<\/g>/g)];
    const hatched = bd.paths.every((key, j) => {
      const ink = inkOf.get(key)!, hid = `sun-eye-${c.band}-${c.name}-h-${key}`, { angle } = lookOf.get(key)!;
      const pattern = new RegExp(`<pattern id="${hid}" patternUnits="userSpaceOnUse" width="${two ? 3 : 1.5}" height="1\\.5" patternTransform="rotate\\(${angle}\\)${two && j % 2 ? ' translate\\(1\\.5,0\\)' : ''}"><path [^>]*stroke="${ink}" stroke-width="0\\.2" stroke-dasharray="1 0\\.5"/></pattern>`, 'i');
      return pattern.test(c.svg) && group.some((g) => g[2].includes(`fill="url(#${hid})"`));
    });
    const fills = group.flatMap((g) => [...g[2].matchAll(/ fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()));
    // (one path's outline in its dashes; two paths' each in its ink, taking turns round the line, as their hatches take every other line)
    const outline = bd.paths.every((key, j) => new RegExp(`data-sun-eye-outline="${key}" d="[^"]+" fill="none" stroke="${inkOf.get(key)}" stroke-width="0\\.3" stroke-dasharray="${reEsc(outlineDash(bd.paths.map((k) => lookOf.get(k)!), j))}"`, 'i').test(c.svg))
      && (!two || bd.paths.every((key, j) => { const ds = outlineDash(bd.paths.map((k) => lookOf.get(k)!), j).split(',').map(Number); return ds.length >= 6 && ds[0] === 0 && ds[ds.length - 2] === 0 && pathDash(ds.slice(2, -2)).startsWith(pathDash(lookOf.get(key)!.dash)); }));
    const others = tested.filter((k) => !bd.paths.includes(k)).filter((k) => c.svg.includes(`-h-${k}"`) || c.svg.includes(`data-sun-eye-outline="${k}"`));
    if (flat) {
      // Canary: a solid volume. Its roofs its colour (of paths that share a band, the first's), its walls that colour
      // toned toward its line's darker tone (the other's), every line black and whole; no hatch, no pale fill, no
      // dashed outline in an ink
      const body = group.map((g) => g[2]).join('');
      const faces = [...body.matchAll(/<path data-face="(roof|wall)" d="[^"]+" fill="(#[0-9a-f]{6})"/gi)].map((m) => ({ kind: m[1], fill: m[2].toLowerCase() }));
      const roofInk = colOf.get(lead)!, wallKeys = two ? bd.paths.slice(1) : [lead];
      const roofs = faces.filter((f) => f.kind === 'roof'), walls = faces.filter((f) => f.kind === 'wall');
      const volume = group.length > 0 && group.every((g) => g[1] === bd.key) && faces.length > 0 && faces.length === (body.match(/<path data-face=/g) ?? []).length
        && roofInk !== inkOf.get(lead) && roofs.every((f) => f.fill === roofInk) && walls.every((f) => wallKeys.some((k) => toned(f.fill, colOf.get(k)!, inkOf.get(k)!, ...WALL_TONE)));
      wallTones.push(...walls.map((f) => ({ key: bd.key, fill: f.fill })));
      const bare = !/<pattern\b/.test(c.svg) && !/url\(#[^)]*-h-/.test(c.svg) && !/fill="url\(/.test(body) && !fills.includes(look.pale.toLowerCase());
      const lines = [...body.matchAll(/<path d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"([^>]*)\/>/gi)];
      const blackLines = lines.length > 0 && lines.every((m) => m[1].toLowerCase() === FLAT_LINE && !/stroke-dasharray/.test(m[3]));
      const round = [...c.svg.matchAll(/<path data-sun-eye-outline="(\w+)" d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"([^>]*)\/>/gi)];
      const outlined = round.length === 1 && round[0][1] === bd.key && round[0][2].toLowerCase() === FLAT_LINE && Number(round[0][3]) >= 0.25 && !/stroke-dasharray/.test(round[0][4]);
      check(t(`view ${c.band}-${c.name}: its band's path${two ? 's' : ''} a solid volume, the roof in its colour, the walls a darker tone of it, no other path`), volume && others.length === 0,
        `${faces.length} faces; roofs ${[...new Set(roofs.map((f) => f.fill))].join(' ')} for ${roofInk}; ${others.join(' ')}`);
      check(t(`view ${c.band}-${c.name}: no hatch and no pale fill on the path`), bare, `${(c.svg.match(/<pattern\b/g) ?? []).length} patterns`);
      check(t(`view ${c.band}-${c.name}: the path's lines black and whole, one line round it, not dashed in an ink`), blackLines && outlined, `${[...new Set(lines.map((m) => m[1]))].join(' ')}; outline ${round.map((m) => `${m[1]} ${m[2]}${m[4]}`).join(' ')}`);
      continue;
    }
    check(t(`view ${c.band}-${c.name}: its band's path${two ? 's' : ''} hatched in ${two ? 'their inks, line by line' : 'its ink'} over the pale fill, outlined dashed, none solid, no other path`),
      group.length > 0 && group.every((g) => g[1] === bd.key) && hatched && fills.length > 0 && bd.paths.every((k) => !fills.includes(inkOf.get(k)!)) && outline && others.length === 0, others.join(' '));
  }
  // (a roof cut in pieces runs its fill a hair over its seams, in the same fill)
  if (flat) check(t('Canary: a roof in its path\'s colour, flat'), new RegExp(`<g data-sun-eye-path="${bands[0]?.key}">[\\s\\S]*?data-face="roof" d="[^"]+" fill="${colOf.get(bands[0]?.key ?? '')}" fill-rule="evenodd"(?: stroke="${colOf.get(bands[0]?.key ?? '')}" stroke-width="0\\.08")?/>`, 'i').test(cells[0]?.svg ?? ''));
  // (dark cannot come back by the walls: each a tone of its path's colour, and light)
  if (flat) check(t('Canary: every wall of a path light, L* 49 or over'), wallTones.length > 0 && wallTones.every((w) => lightness(w.fill) >= 49), [...new Set(wallTones.filter((w) => lightness(w.fill) < 49).map((w) => `${w.key} ${w.fill} ${lightness(w.fill).toFixed(1)}`))].join(' '));
  else check(t('a roof in the one pale fill'), new RegExp(`<g data-sun-eye-path="${bands[0]?.key}">[\\s\\S]*?data-face="roof" d="[^"]+" fill="${look.pale}" fill-rule="evenodd"(?: stroke="${look.pale}" stroke-width="0\\.08")?/>`, 'i').test(cells[0]?.svg ?? ''));

  // ---- what stands on the site darker, where the path does not build; the site's line ----
  {
    const standing = cells.filter((c) => c.svg.includes('<g data-sun-eye-standing="1">'));
    // (in Kingfisher's line look its slate blue, edged in the outline blue a quarter wider: no black, SHADOW_KF)
    const stEdge = look.kf ? SHADOW_KF.edge : SHADOW_FLAT.line, stFill = look.kf ? SHADOW_KF.stands : look.shade.onSite, stW = look.kf ? '0\\.125' : '0\\.1';
    check(t(`what stands on the site in ${look.kf ? 'the slate blue' : 'the darker grey'} where the path does not build, in its band's views`), standing.length > 0 && standing.every((c) => new RegExp(`data-sun-eye-standing="1"><path data-face="\\w+" d="[^"]+" fill="#[0-9a-f]{6}"(?: fill-rule="evenodd")? stroke="(?:${stEdge}" stroke-width="${stW}"|(#[0-9a-f]{6})" stroke-width="0\\.08"/><path d="[^"]+" fill="none" stroke="${stEdge}" stroke-width="${stW}")`).test(c.svg) && c.svg.includes(`fill="${stFill}"`))
      && bands.every((_, bi) => { const mine = standing.filter((c) => c.band === bi).length; return mine === 0 || mine === 8; }), `${standing.length} views`);
  }
  check(t('the site\'s chain line in every view'), cells.every((c) => new RegExp(`stroke="${look.site}"[^>]*stroke-dasharray=|stroke-dasharray=[^>]*stroke="${look.site}"`, 'i').test(c.svg)), look.site);
  // (the neighbour north of the site stands between the sun and the path: in some view the path is cut where it stands)
  check(t('a neighbour between the sun and the path drawn over it: the path cut where it stands'), cells.some((c) => c.name !== 'south' && /<g clip-path="url\(#sun-eye-\d+-\d-c\d+\)"><g data-sun-eye-path=/.test(c.svg)));
  if (!look.kf && !look.heron) {
    // (the town: what the cell draws but the site and the patterns; its roofs lit, its walls shaded, all grey)
    const townOf = (svg: string) => svg.replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<g data-sun-eye-site="[^"]+">[\s\S]*$/, '');
    const fills = (svg: string) => [...townOf(svg).matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16)));
    const grey = (c: number[]) => Math.max(...c) - Math.min(...c) <= 8;
    if (flat) {
      // Canary: the town calm round the colour: white roofs on white ground, the walls a very light grey, in a black
      // line; no colour in it, and nothing as dark as the grey of what stands on the site
      const strokes = (svg: string) => [...townOf(svg).matchAll(/stroke="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
      check(t('Canary: the town white in a black line, its walls a very light grey, no colour in it'), cells.every((c) => fills(c.svg).every((v) => grey(v) && v[0] >= 0xd0) && fills(c.svg).some((v) => v[0] === 0xff) && fills(c.svg).some((v) => v[0] < 0xff) && strokes(c.svg).includes(FLAT_LINE)),
        cells.map((c) => [...new Set(fills(c.svg).map((v) => v.join()))].length).join(' '));
      check(t('Canary: the legend\'s town as the views draw it, white in a black line'), new RegExp(`<rect [^>]*fill="#ffffff" stroke="${FLAT_LINE}"[^>]*/>[\\s\\S]{0,400}Existing neighbouring buildings`, 'i').test(h) && !new RegExp(`fill="${SOLAR_TOWN}"`, 'i').test(h));
    } else check(t('the town in the views\' light grey, the legend\'s'), cells.every((c) => fills(c.svg).every(grey) && fills(c.svg).some((v) => v[0] >= 0xd0 && v[0] < 0xf8))
      && new RegExp(`fill="${SOLAR_TOWN}"[^>]*/>[\\s\\S]{0,400}Existing neighbouring buildings`).test(h));
  }
  // (the town of an hour the same in every band: drawn once an hour, at one fit, its names its band's)
  check(t('each hour\'s town the same in every band, at one fit'), bands.length < 2 || ['0', '3', '6', 'south'].every((nm) => {
    const towns = cells.filter((c) => c.name === nm).map((c) => c.svg.slice(c.svg.indexOf('>') + 1, c.svg.indexOf('<g data-sun-eye-site=')).replace(flat ? /<defs>(?:(?!<\/defs>)[\s\S])*<\/defs>$/ : /<defs>(?:(?!<\/defs>)[\s\S])*?sun-eye-\d+-\w+-h-[\s\S]*?<\/defs>$/, '').replace(/sun-eye-\d+-\w+/g, 'X'));
    return towns.length === bands.length && towns.every((tw) => tw === towns[0]) && towns[0].length > 1000;
  }));

  // ---- one scale for every view from the sun, stated once; the view from the south at it or at its own, stated too ----
  {
    const scales = /The site · (?:all views 1:(\d{1,3}(?: \d{3})*)|views from the sun 1:(\d{1,3}(?: \d{3})*), from the south 1:(\d{1,3}(?: \d{3})*))/.exec(h);
    const eye = Number((scales?.[1] ?? scales?.[2] ?? '0').replace(/ /g, '')), southN = Number((scales?.[1] ?? scales?.[3] ?? '0').replace(/ /g, ''));
    // (the scale the town and the site's chain line are drawn at in each view, the chain line being the site across
    // the view in metres there: the scale each view is at)
    const widthM = (azimuthDeg: number) => { const r = { x: -Math.cos((azimuthDeg * Math.PI) / 180), y: Math.sin((azimuthDeg * Math.PI) / 180) }, u = s0.ring.map((p) => p.x * r.x + p.y * r.y); return Math.max(...u) - Math.min(...u); };
    const drawnN = (c: (typeof cells)[number], azimuthDeg: number) => {
      const k = Number(/<g transform="translate\([-\d.]+,[-\d.]+\) scale\(([\d.]+)\)">\s*<g style="vector-effect:non-scaling-stroke"><path [^>]*\/><path data-site d="([^"]+)"/.exec(c.svg)?.[1] ?? 0);
      const xs = numbers(/<path data-site d="([^"]+)"/.exec(c.svg)?.[1] ?? '').map((q) => q.x);
      return k > 0 && xs.length && Math.abs(Math.max(...xs) - Math.min(...xs) - widthM(azimuthDeg)) / widthM(azimuthDeg) < 0.01 ? 1000 / k : 0;
    };
    const off = cells.filter((c) => c.band === 0).map((c) => ({ name: c.name, n: drawnN(c, c.name === 'south' ? 180 : suns[Number(c.name)].azimuthDeg), want: c.name === 'south' ? southN : eye })).filter((q) => !(Math.abs(q.n - q.want) / q.want < 0.01));
    check(t('every view from the sun at the one scale the page states, the view from the south at the one it states'), !!scales && eye > 0 && southN >= eye && off.length === 0, `${scales?.[0]}; ${off.map((q) => `${q.name} at 1:${q.n.toFixed(0)}`).join(' ')}`);
  }

  // ---- the figures written in the views, small: the share of the path's facade in sun at the hour ----
  for (const [bi, bd] of bands.entries()) {
    const e = entryOf(bd.key), want = hourly(e.test!.ps.y, e.test!.ps);
    const plates = cells.filter((c) => c.band === bi && c.name !== 'south').map((c) => {
      const m = /<g data-sun-eye-share="([^"]+)" data-share="([\d.]*)"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/><text [^>]*font-size="([\d.]+)"[^>]*>([^<]*)<tspan font-size="([\d.]+)"[^>]*>in sun<\/tspan><\/text><\/g>/.exec(c.svg);
      return { c, hour: m?.[1], share: m?.[2] === '' || !m ? undefined : Number(m[2]), x: Number(m?.[3]), y: Number(m?.[4]), w: Number(m?.[5]), h: Number(m?.[6]), big: Number(m?.[7]), words: m?.[8], small: Number(m?.[9]) };
    });
    check(t(`band ${bd.key}: each view from the sun its hour's share, the reference's, written as it is`), plates.length === 7 && plates.every((p, i) => p.hour === HOURS[i] && p.share !== undefined && want[i] !== undefined && Math.abs(p.share - want[i]!) < 1e-4 && p.words === pc(want[i]!)),
      plates.map((p, i) => `${p.hour} ${p.words} (${want[i] === undefined ? '—' : pc(want[i]!)})`).join(', '));
    check(t(`band ${bd.key}: the figures small, no smaller than the page's least`), plates.every((p) => p.big >= 2 && p.big <= 2.6 && p.small >= 1.6 && p.small < p.big));
    // (in a corner of the view, clear of the band's buildings and of the site)
    const clear = plates.every((p) => {
      const inPlate = (q: { x: number; y: number }) => q.x > p.x && q.x < p.x + p.w && q.y > p.y && q.y < p.y + p.h;
      const faces = [...p.c.svg.matchAll(/<path data-face="\w+" d="([^"]+)"/g)].map((m) => m[1].split('Z').filter(Boolean).map(numbers));
      const siteLine = numbers(/<path data-site d="([^"]+)"/.exec(p.c.svg)?.[1] ?? '');
      const probes = [{ x: p.x, y: p.y }, { x: p.x + p.w, y: p.y }, { x: p.x, y: p.y + p.h }, { x: p.x + p.w, y: p.y + p.h }, { x: p.x + p.w / 2, y: p.y + p.h / 2 }];
      const corner = (p.x < 3 || p.x + p.w > p.c.w - 3) && (p.y < 3 || p.y + p.h > p.c.h - 3);
      return corner && !faces.some((rgs) => rgs.some((rg) => rg.some(inPlate)) || probes.some((q) => inRings(q, rgs))) && !siteLine.some(inPlate);
    });
    check(t(`band ${bd.key}: each figure in a corner of its view, clear of the buildings on the site and of the site's line`), clear);
  }
  check(t('no word in a view smaller than the page\'s least, none in a white outline'), cells.every((c) => [...c.svg.matchAll(/font-size="([\d.]+)"/g)].every((m) => Number(m[1]) >= 1.6) && ![...c.svg.matchAll(/<text\b[^>]*>/g)].some((m) => /paint-order|stroke="#fff(?:fff)?"/i.test(m[0]))));

  // ---- over each band: its swatch, name, storeys, height, page and its share with 2 hours or more ----
  for (const bd of bands) {
    const ps = entryOf(bd.key).test!.ps, y = ps.y;
    const solarDay = facadeShare(y, ps.facades, 2, solarStrips(y, ps.facades).internal);
    const pages = bd.paths.length > 1 ? `pages ${bd.paths.map(firstPage).join(' and ')}` : `page ${firstPage(bd.key)}`;
    const text = bd.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    const named = bd.paths.every((k) => new RegExp(reEsc(TEST_NAME[idOf(k)]), 'i').test(text));
    const swatches = bd.paths.every((k) => new RegExp(`<pattern id="sun-eye-key-${k}"[^>]*patternTransform="rotate\\(${lookOf.get(k)!.angle}\\)"><path [^>]*stroke="${inkOf.get(k)}"`, 'i').test(bd.html)
      && new RegExp(`data-sun-eye-key="${k}"[^>]*stroke="${inkOf.get(k)}"[^>]*stroke-dasharray="${pathDash(lookOf.get(k)!.dash, 0.7)}"`, 'i').test(bd.html));
    if (flat) {
      // Canary: the swatch the path's colour, solid, in a black line, as the views draw the path; no hatch in it
      const solid = bd.paths.every((k) => new RegExp(`<rect data-sun-eye-key="${k}"[^>]*fill="${colOf.get(k)}" stroke="${FLAT_LINE}"[^>]*/>`, 'i').test(bd.html)) && !/<pattern\b|stroke-dasharray/.test(bd.html);
      check(t(`band ${bd.key}: named over its views, its swatch${bd.paths.length > 1 ? 'es' : ''} its colour, solid, no hatch`), named && solid, text.slice(0, 160));
    } else
    check(t(`band ${bd.key}: named over its views, its swatch${bd.paths.length > 1 ? 'es' : ''} hatched and dashed as its path is`), named && swatches, text.slice(0, 160));
    check(t(`band ${bd.key}: its storeys, height and page, and its share with 2 hours or more, the solar analysis's`), bd.day !== undefined && Math.abs(bd.day - solarDay) < 1e-4
      && new RegExp(`${y.storeys} storeys?, [\\d.]+ ?m(?:, the same envelope)? · ${pages} · 2 hours or more of sun on ${pc(solarDay)} of its facade, 9 am to 3 pm`).test(text), text.slice(0, 220));
  }

  // ---- the last view of each band: from the south, the sun's path of 21 June round it ----
  for (const c of cells.filter((q) => q.name === 'south')) {
    const south = c.svg, tb = (name: string) => t(`from the south (${c.key}): ${name}`);
    const hours = [...south.matchAll(/<circle data-sun-hour="([^"]+)" cx="([-\d.]+)" cy="([-\d.]+)"/g)].map((m) => ({ name: m[1], x: Number(m[2]), y: Number(m[3]) }));
    check(tb('the arc of 21 June, its seven hours from 9 am to 3 pm'), /data-sun-path="21 June"/.test(south) && hours.map((q) => q.name).join(',') === HOURS.join(','), hours.map((q) => q.name).join(','));
    // (the hours' dots in the sun's colour; in Heron white in the arc's black, Heron being black, greys and its one colour)
    const dots = [...south.matchAll(/<circle data-sun-hour="[^"]+" [^>]*fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/gi)].map((m) => `${m[1]} ${m[2]}`.toLowerCase());
    // (in Kingfisher's line look ringed in its deep blue, no black: SHADOW_KF)
    const dotWant = look.heron ? '#ffffff #1a1a1a' : `${look.bands[4]} ${look.kf ? SHADOW_KF.ink : '#3a3c41'}`.toLowerCase();
    check(tb(`the hours' dots in the sun's colour, in Heron white with the black edge${look.kf ? ', in Kingfisher ringed in the deep blue' : ''}`), dots.length === 7 && dots.every((d) => d === dotWant), `${dots[0]} against ${dotWant}`);
    check(tb('the hours run east to west, right to left as the camera looks north'), hours.length === 7 && hours.every((q, i) => !i || q.x < hours[i - 1].x), hours.map((q) => q.x).join(' '));
    check(tb('the sun highest at noon of the seven'), hours.length === 7 && hours[3].y === Math.min(...hours.map((q) => q.y)), hours.map((q) => q.y).join(' '));
    check(tb('dashed on to sunrise and to sunset'), /data-sun-path-dashed="morning"[^>]*stroke-dasharray=/.test(south) && /data-sun-path-dashed="evening"[^>]*stroke-dasharray=/.test(south));
    {
      const ref = (name: string) => /stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/i.exec(new RegExp(`<path data-sun-path-ref="${name}"[^>]*>`).exec(south)?.[0] ?? '');
      const day = /stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/i.exec(/<path data-sun-path="21 June"[^>]*>/.exec(south)?.[0] ?? '');
      const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255); };
      const fainter = (r: RegExpExecArray | null) => !!r && !!day && Number(r[2]) < Number(day[2]) && light(r[1]) > light(day[1]);
      check(tb('the equinox and the winter solstice fainter'), fainter(ref('21 March and September')) && fainter(ref('21 December')), `${ref('21 December')?.slice(1)} ${day?.slice(1)}`);
    }
    // the hours written each in its own sun, no white outline round them: set beside the arc they stood on the town and
    // a white outline cut its edges, which no word on a drawing may wear
    const words = [...south.matchAll(/<text data-sun-hour-words="([^"]+)" x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({ name: m[1], x: Number(m[2]), y: Number(m[3]), text: m[4] }));
    check(tb('each hour written in its sun, 9 to 3'), words.length === 7 && words.map((w) => w.text).join(',') === '9,10,11,12,1,2,3'
      && words.every((w, i) => w.name === hours[i]?.name && Math.abs(w.x - hours[i].x) < 0.01 && Math.abs(w.y - hours[i].y) < 0.01), JSON.stringify(words.slice(0, 2)));
    if (flat) check(tb('the band\'s path drawn in it, a volume in its colour'), new RegExp(`<g data-sun-eye-path="${c.key}">[\\s\\S]*?data-face="roof" d="[^"]+" fill="${colOf.get(c.key)}"`, 'i').test(south) && !/fill="url\(/.test(south));
    else check(tb('the band\'s path drawn in it, in its colours'), new RegExp(`<g data-sun-eye-path="${c.key}">`).test(south) && south.includes(`fill="url(#sun-eye-${c.band}-south-h-${c.key})"`));
  }
  // (the days told apart once for the page, in the legend: the hours written in the suns, as the arc writes them)
  check(t('the sun\'s days told apart in a key of their own, once'), /data-sun-path-key="1"[\s\S]*21 June, 9 am to 3 pm, hourly[\s\S]*21 June, to sunrise and sunset[\s\S]*21 March and September[\s\S]*21 December/.test(h) && (h.match(/data-sun-path-key="1"/g) ?? []).length === 1);

  // ---- the heading: the legend, the measure, what the page says; no table of figures beside it ----
  const legend = /data-sun-eye-legend="1"[\s\S]*/.exec(h)?.[0] ?? '';
  check(t('the legend: the neighbours, what stands on the site, a path, the figure in each view, the site and the scale'), /Existing neighbouring buildings/.test(legend) && /Existing buildings on site, where the option does not build/.test(legend)
    && (flat ? /Option envelope, in its colour: roof plain, walls darker\. One row of views per option, named above it/.test(legend) && !/hatch|dashed outline/i.test(legend.replace(/<[^>]*>/g, ' ')) && !/<pattern\b/.test(legend)
      : /Option envelope, hatched in its colour, dashed outline\. One row of views per option, named above it/.test(legend)) && /Share of the option's facade in sun at that hour/.test(legend) && /The site · /.test(legend));
  if (flat) {
    // (the key's own picture of an option, a small volume as the views draw one: its roof the first path's colour,
    // its two walls that colour toned toward its line's tone, the one turned from the sun the darker, both light.
    // No check read it: drawn in the line's dark tone, or its walls toned toward black, every check passed)
    const sw = /<svg[^>]*>((?:(?!<\/svg>)[\s\S])*)<\/svg><span[^>]*>Option envelope, in its colour/.exec(legend)?.[1] ?? '';
    const swFills = [...sw.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})"\/>/gi)].map((m) => m[1].toLowerCase());
    const first = tested.includes('within_controls') ? 'within_controls' : tested[0];
    check(t('Canary: the legend\'s option a small volume, its roof the first path\'s colour, its two walls a darker tone of it, light'), swFills.length === 3 && swFills[0] === colOf.get(first) && swFills[0] !== inkOf.get(first)
      && swFills.slice(1).every((f) => toned(f, colOf.get(first)!, inkOf.get(first)!, ...WALL_TONE) && lightness(f) >= 49) && lightness(swFills[1]) < lightness(swFills[2]), swFills.join(' '));
    // (dark cannot come back by a path this deck does not compare: the walls of all seven, as the views would draw
    // them, full to the sun and turned from it. The check of the walls drawn reads four paths; TOD's, low and
    // mid-rise's and what is rebuilt's, all Maroubra compares, were read by none, and a darker line darkens its walls)
    const SEVEN: ComparedId[] = ['withinControls', 'reshaped', 'affordableBonus', 'lowMidRise', 'tod', 'envelopeToHeight', 'rebuiltAsStands'];
    const walls7 = withTemplate(templateFor('feasibility', theme), () => SEVEN.map((id) => ({ id, ...pathLook(id) }))).flatMap((l) => [0, 1].map((away) => ({ id: l.id, fill: l.fill ?? '', ink: l.ink, wall: l.fill ? flatWall({ fill: l.fill, ink: l.ink }, away) : '' })));
    const darkWalls = walls7.filter((x) => !x.wall || !toned(x.wall, x.fill, x.ink, ...WALL_TONE) || lightness(x.wall) < 49);
    check(t('Canary: the walls of each of the seven paths a tone of its colour, light, L* 49 or over'), walls7.length === 14 && darkWalls.length === 0, darkWalls.map((x) => `${x.id} ${x.wall} ${x.wall ? lightness(x.wall).toFixed(1) : ''}`).join(' '));
  }
  check(t('the figures written in the drawing, not in a table beside it'), !/data-sun-eye-table|<table/.test(h));
  check(t('the measure: windowed walls by area, at the hour and with 2 hours or more as the solar analysis counts it, a blank wall not counted'),
    /data-sun-eye-measure="1"[^>]*>Each view gives the share of the option's walls with windows, by area, in sun on 21 June at that hour\. The label above each row gives the share with 2 hours or more, 9 am to 3 pm, as the solar analysis counts it\. Blank walls, on a boundary or against another part of the building, are not counted\./.test(h));
  {
    const twins = bands.filter((bd) => bd.paths.length > 1);
    check(t('the measure says which paths build the same envelope, drawn once'), twins.every((bd) => new RegExp(`${bd.paths.map((k) => reEsc(TEST_NAME[idOf(k)])).join('[\\s\\S]*')} have the same envelope, drawn once${flat ? ': roof in the first colour, walls in the (?:second|others)' : ''}\\.`, 'i').test(h)));
  }
  check(t('what the page says: the path that keeps the most of its facade in sun, and the one that keeps the least'), /data-sun-eye-says="2"[^>]*>(Of the two options, [^<]+ gets more sun: 2 hours or more on \d+% of its facade, 9 am to 3 pm on 21 June\. [^<]+ gets less: \d+%\.|Of the \d+ options, [^<]+ gets the most sun: 2 hours or more on \d+% of its facade, 9 am to 3 pm on 21 June\. [^<]+ gets the least: \d+%\.|Both options have 2 hours or more of sun on \d+% of their facade, 9 am to 3 pm on 21 June\.|Every option has 2 hours or more of sun on \d+% of its facade, 9 am to 3 pm on 21 June\.)</.test(h),
    /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(h)?.[1]);
  {
    // (the most and the least the bands' own figures)
    const says = /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(h)?.[1] ?? '';
    const days = bands.map((bd) => bd.day ?? -1), top = Math.max(...days), low = Math.min(...days);
    check(t('what the page says: its figures the bands\''), says.includes(`${pc(top)}`) && (pc(top) === pc(low) || says.includes(`gets the least: ${pc(low)}.`) || says.includes(`gets less: ${pc(low)}.`)), says);
  }
  // (each path a band, not a row: at Maroubra a path's band is two rows of four, and paths that build one envelope share one)
  check(t('the note says that what a path hides from the sun is what it shades, each path a band of its own, paths that build the same envelope one'), /data-sun-eye-says="1"[^>]*>[^<]*What an option hides is what it shades\. Each option has a row of views; options with the same envelope share one\./.test(h));
  check(t('the page writes no unit type codes, nor where plans come from'), !/\bUT\d|G1\.\d[A-Z]|T1\.\d[A-Z]|librar|\boffice\b/i.test(h.replace(/<[^>]*>/g, ' ')));
}

// ---- Kingfisher: the shadow compliance and the sun eye views with no black (render/feasibilitySheet.ts SHADOW_KF) ----
// (Z. 2026-12, of the two pages: "also for kingfisher. do those pages without black line if possible", as its solar
// analysis was drawn, "try to do drawing without black entirely", and its floors, "every line there should follow the
// pallete". Each line of the two drawings was the page's near black or a grey: every roof's outline on the plans, each
// plan's and each view's frame, the neighbours' edges and the lot lines in the views, the edges of what stands on the
// site, the sun's paths, the rings of its hours and the figures written in the views. Then the fills: of what stood on
// the site, drawn in a teal and its shade at half, "dont like this turqouis"; of the shadows' flat greys, "try to change
// the grey fills, try to do colour hatch?"; and of the hatches shown, "Slate blue hatch A". So each shadow of what
// stands on the plans is a hatch on white, the hours laid together are the outline blue, and what stands in the views
// is a slate blue. Each kind of mark is asked for its ink here, each hatch for its pattern and the white under it, read
// off the pages as written; that nothing of the two drawings is a black or a grey as Chromium paints it, whatever it
// inherits, is asked under "as Chromium paints them" below. The pages' own words stay the page's black.)
{
  const KF = templateFor('feasibility', 'kingfisher'), kfDo = <T,>(run: () => T): T => withTemplate(KF, run);
  const E = SHADOW_KF.edge, I = SHADOW_KF.ink, T = SHADOW_KF.stands, NB = SHADOW_KF.nb, OS = SHADOW_KF.onSiteHatch, LAYER = SHADOW_KF.layer, LOT = SHADOW_KF.lot;
  const { black, sun, siteInk, pale } = kfDo(() => ({ black: tpl().ink.toLowerCase(), sun: sunBands()[4].fill, siteInk: siteLineInk().toLowerCase(), pale: INK.blue.light.toLowerCase() }));
  const deck = preview(() => renderFeasibilityDeck(site, meta, { theme: 'kingfisher' }));
  const pageOf = (d: typeof deck, re: RegExp) => d.slides.find((sl) => re.test(sl.id))?.figureHtml ?? '';
  const sh = pageOf(deck, /_shadow_compliance$/), eye = pageOf(deck, /_sun_eye_views$/);
  const count = (h: string, re: string) => (h.match(new RegExp(re, 'g')) ?? []).length;
  const RECT = '<rect x="-?[\\d.]+" y="-?[\\d.]+" width="[\\d.]+" height="[\\d.]+"';

  // the inks: the line look's own, the solar analysis's, none made for the pages; none the teal that was, nor a grey
  check('kingfisher, no black: the two drawings in the line look\'s inks: frames and edges its outline blue, a quarter wider where they were black, what is drawn over the views and written in them its deep blue; the neighbours\' shadow hatched in what is built\'s blue at 70%, at 135°, 0.25 mm every 1 mm; what stands\' shade in its slate blue across, 0.25 mm every 0.8 mm; the hours laid together its outline blue; what stands in the views that slate blue at 80%, the lot lines the pale blue of its storeys',
    E === SUN_LINE.frame && E === KF_LINE.outline && I === SUN_LINE.ink && I === KF_LINE.deep && SHADOW_KF.wide === SUN_LINE.wide && SHADOW_KF.wide === 1.25
    && NB.ink === tint(KF_LINE.built, 0.7) && NB.angle === 135 && NB.pitch === 1 && NB.w === 0.25 && OS.ink === KF_LINE.pen && OS.ink === '#8d9ab3' && OS.angle === 90 && OS.pitch === 0.8 && OS.w === 0.25
    && LAYER === KF_LINE.outline && T === tint(KF_LINE.pen, 0.8) && LOT === KF_LINE.storey && Object.keys(SHADOW_KF).sort().join(' ') === 'edge ink layer lot nb onSiteHatch stands wide'
    && [E, I, T, NB.ink, OS.ink, LAYER, LOT].every((c) => !isGrey(c) && !TEAL.includes(c) && !tealish(c)) && isGrey(black),
    `${E} ${I} ${T} ${NB.ink} ${NB.angle}° ${NB.w}/${NB.pitch} ${OS.ink} ${OS.angle}° ${OS.w}/${OS.pitch} ${LAYER} ${LOT} ×${SHADOW_KF.wide}; ${Object.keys(SHADOW_KF).join(' ')}`);
  check('kingfisher, no black: the deep blue 4.5 to 1 or better on white and on the sun\'s yellow it rings and writes on, the outline blue 3 to 1 on white', contrast(I, '#ffffff') >= 4.5 && contrast(I, sun) >= 4.5 && contrast(E, '#ffffff') >= 3,
    `${contrast(I, '#ffffff').toFixed(2)}, ${contrast(I, sun).toFixed(2)}, ${contrast(E, '#ffffff').toFixed(2)}`);
  // what stands in the views: the one fill that was as dark as a grey can be and read as one, then the teal. A slate
  // blue: a colour still, lighter than the darker grey it was, apart from every path's ink and the site's line
  const SEVEN: ComparedId[] = ['rebuiltAsStands', 'withinControls', 'reshaped', 'tod', 'lowMidRise', 'affordableBonus', 'envelopeToHeight'];
  const others = [...kfDo(() => SEVEN.map((id) => pathLook(id).ink.toLowerCase())), siteInk];
  const apart = (c: string) => ({ d: Math.min(...others.map((o) => dE(c, o))), blind: Math.min(...others.flatMap((o) => (['deuteranope', 'protanope'] as const).map((who) => dE(dichromat(c, who), dichromat(o, who))))) });
  check('kingfisher, no black: what stands in the views a slate blue, no teal: a blue (hue 210° to 230°), chroma 11 or more, lighter than the darker grey it was, ΔE 25 or more from every path\'s ink and the site\'s line',
    !isGrey(T) && hueOf(T) >= 210 && hueOf(T) <= 230 && chroma(T) >= 11 && lab(T)[0] > lab(SHADOW_FLAT.onSite)[0] && apart(T).d >= 25,
    `hue ${hueOf(T).toFixed(0)}, chroma ${chroma(T).toFixed(1)}, L* ${lab(T)[0].toFixed(1)}, ΔE ${apart(T).d.toFixed(1)}, ${apart(T).blind.toFixed(1)}`);
  // the shades on the plans: each a hatch on white, so the ground under it is mostly white: every path's line reads on
  // either better than on the grey it replaces (its tone the hatch's ink at the share of the ground its lines cover). The
  // two told apart by their angles, their pitches and their inks, the closer slate the darker; and neither at a path's angle
  const tone = (h: ShadeHatch) => mix('#ffffff', h.ink, h.w / h.pitch);
  const onShade = others.filter((c) => c !== siteInk).map((c) => ({ c, nb: [contrast(c, SHADOW_FLAT.existing), contrast(c, tone(NB))], os: [contrast(c, SHADOW_FLAT.onSite), contrast(c, tone(OS))] }));
  const turn = (a: number, b: number) => (((a - b) % 180) + 180) % 180;
  check('kingfisher, no black: the shades of what stands hatched on white, every path\'s line clearer on each than on the grey it replaces; the neighbours\' and what is on the site\'s told apart by angle, pitch and ink, and from every path\'s hatch',
    onShade.every((x) => x.nb[1] > x.nb[0] && x.os[1] > x.os[0]) && Math.min(...onShade.map((x) => x.os[1])) >= 2.9 && turn(NB.angle, OS.angle) !== 0 && NB.pitch !== OS.pitch
    && dE(NB.ink, OS.ink) >= 14 && lab(OS.ink)[0] < lab(NB.ink)[0] && kfDo(() => SEVEN.every((id) => [NB.angle, OS.angle].every((a) => turn(pathLook(id).angle ?? 45, a) !== 0))),
    `${onShade.map((x) => `${x.c} ${x.nb[0].toFixed(2)}→${x.nb[1].toFixed(2)} / ${x.os[0].toFixed(2)}→${x.os[1].toFixed(2)}`).join(', ')}; ΔE ${dE(NB.ink, OS.ink).toFixed(1)} between the hatches`);
  check('kingfisher, no black: the options\' inks as they were, the one built to the height the line look\'s violet', kfDo(() => pathLook('envelopeToHeight').ink) === KF_VIOLET && others.every((c) => !isGrey(c)));

  // ---- the shadow compliance: each kind of mark, every one of it in its ink ----
  const plans = count(sh, '<svg class="abs" data-shadow-hour='), roofs = count(sh, '<path data-shadow-roof="1"');
  const FRAME = '<rect x="0\\.06" y="0\\.06" width="[\\d.]+" height="[\\d.]+" fill="none"';
  check('kingfisher, no black, shadow compliance: each plan\'s frame in the outline blue', plans === 8 && count(sh, `${FRAME} stroke="${E}" stroke-width="0\\.12"/></svg>`) === plans && count(sh, `${FRAME} stroke="#[0-9a-f]{6}"`) === plans,
    `${count(sh, `${FRAME} stroke="${E}" stroke-width="0\\.12"/></svg>`)} of ${count(sh, `${FRAME} stroke="#[0-9a-f]{6}"`)}, ${plans} plans`);
  check('kingfisher, no black, shadow compliance: every roof on the plans outlined in the outline blue, 0.15 mm, a quarter wider than the near black was; the roofs of the hours laid together too', roofs > 20
    && count(sh, `<path data-shadow-roof="1" d="[^"]+" fill="none" stroke="${E}" stroke-width="0\\.15" stroke-linejoin="round"/>`) === roofs
    && count(sh, `<path d="[^"]+" fill="#ffffff" stroke="${E}" stroke-width="0\\.15" stroke-linejoin="round"/>`) > 0 && count(sh, '<path d="[^"]+" fill="#ffffff" stroke="') === count(sh, `<path d="[^"]+" fill="#ffffff" stroke="${E}" stroke-width="0\\.15"`), `${roofs} roofs`);
  // the shades of what stands: each the white under its hatch, the one shape twice, the hatch the plan's own pattern
  // (named by the page's key and the hour), on the ground and on the roofs they fall on; no grey under or in its place
  const planSvgs = [...sh.matchAll(/<svg class="abs" data-shadow-hour="(\d+|all)"[\s\S]*?<\/svg>/g)].map((m) => ({ hour: m[1], svg: m[0] }));
  const hourly = planSvgs.filter((p) => p.hour !== 'all'), allPlan = planSvgs.find((p) => p.hour === 'all')?.svg ?? '';
  const PAIR = /<path( data-shadow-ground="(existing|on_site)")? d="([^"]+)" fill="#ffffff" fill-rule="nonzero"\/><path d="([^"]+)" fill="url\(#([^)]+)\)" fill-rule="nonzero"\/>/g;
  const shades = hourly.flatMap((p) => [...p.svg.matchAll(PAIR)].map((m) => ({ hour: p.hour, svg: p.svg, ground: m[2], same: m[3] === m[4], id: m[5], at: m.index ?? 0 })));
  const hatchFills = hourly.reduce((t, p) => t + count(p.svg, 'fill="url\\(#shadow-all-\\d+-(?:nb|os)\\)"'), 0);
  check('kingfisher, shadow compliance: every shade of what stands a hatch on white: the white under it the same shape, its pattern the plan\'s own, named by the page and the hour; no hatch without its white',
    hourly.length === 7 && shades.length >= 2 * hourly.length && shades.length === hatchFills && shades.every((x) => x.same && new RegExp(`^shadow-all-${x.hour}-(?:nb|os)$`).test(x.id)), `${shades.length} of ${hatchFills} hatched fills`);
  const kinds = (end: string) => shades.filter((x) => x.id.endsWith(end));
  check('kingfisher, shadow compliance: the neighbours\' shadow, on the ground every hour and on the roofs it falls on, the pale blue hatch: 135°, 0.25 mm every 1 mm, in what is built\'s blue at 70%',
    hourly.every((p) => kinds('-nb').some((x) => x.hour === p.hour && x.ground === 'existing')) && kinds('-nb').some((x) => !x.ground)
    && shades.filter((x) => x.ground === 'existing').every((x) => x.id.endsWith('-nb')) && count(sh, 'data-shadow-ground="existing"') === shades.filter((x) => x.ground === 'existing').length
    && kinds('-nb').every((x) => isHatch(patternOf(x.svg, x.id), NB)), `${kinds('-nb').length} shades, ${kinds('-nb').filter((x) => !x.ground).length} on roofs`);
  check('kingfisher, shadow compliance: what stands on the site\'s shade, on the ground every hour, the slate blue hatch across: 90°, 0.25 mm every 0.8 mm, in the slate blue',
    hourly.every((p) => kinds('-os').some((x) => x.hour === p.hour && x.ground === 'on_site')) && shades.filter((x) => x.ground === 'on_site').every((x) => x.id.endsWith('-os'))
    && count(sh, 'data-shadow-ground="on_site"') === shades.filter((x) => x.ground === 'on_site').length && kinds('-os').every((x) => isHatch(patternOf(x.svg, x.id), OS)), `${kinds('-os').length} shades`);
  // (the white under a shade on the ground hides an option's shadow there, as the grey did: laid over every option's
  // shadow in the plan, so what shows of an option is the ground only it shades)
  check('kingfisher, shadow compliance: the white under each shade on the ground laid over every option\'s shadow in its plan, as the grey was',
    hourly.every((p) => { const rows = [...p.svg.matchAll(/<g data-shadow-row="/g)].map((m) => m.index ?? 0), grounds = shades.filter((x) => x.hour === p.hour && x.ground).map((x) => x.at);
      return rows.length > 0 && grounds.length === 2 && Math.min(...grounds) > Math.max(...rows); }));
  // (each pattern defined once in its plan, and only where the plan has its shade)
  check('kingfisher, shadow compliance: each hatch\'s pattern once in its plan', hourly.every((p) => ['nb', 'os'].every((k) => count(p.svg, `<pattern id="shadow-all-${p.hour}-${k}"`) === (shades.some((x) => x.hour === p.hour && x.id.endsWith(`-${k}`)) ? 1 : 0))));
  // the hours laid together: each hour's shadow of what stands in the outline blue, laid at the grey's share and
  // multiplied as the grey was; the ramp that keys it the same blue at the same shares
  const layers = [...allPlan.matchAll(/<g data-shadow-layer="existing" opacity="([\d.]+)" style="mix-blend-mode:multiply"><path d="[^"]*" fill="(#[0-9a-f]{6})" fill-rule="nonzero"\/><\/g>/g)];
  const ramp = [...sh.matchAll(/<div style="flex:1;background:(#[0-9a-f]{6})"><\/div>/g)].map((m) => m[1]), rampWant = [0, 1, 2, 3, 4, 5, 6].map((i) => mix('#ffffff', LAYER, 1 - (1 - SHADOW_FLAT.layerAlpha) ** (i + 1)));
  check('kingfisher, shadow compliance: the hours laid together ("9 am – 3 pm"), each hour\'s shadow of what stands in the outline blue at the grey\'s share, multiplied; the ramp under the plan the same blue at the same shares',
    layers.length === 7 && layers.every((m) => m[2] === LAYER && Number(m[1]) === SHADOW_FLAT.layerAlpha) && count(sh, 'data-shadow-layer="existing"') === 7 && JSON.stringify(ramp) === JSON.stringify(rampWant),
    `${layers.length} layers ${[...new Set(layers.map((m) => `${m[2]}@${m[1]}`))].join(' ')}; ramp ${ramp.join(' ')}`);
  // no grey fill left in the plans: white, the options' pale blue under their hatches, the outline blue of the hours laid
  // together; and none of the greys of what stood, nor the teal, anywhere on the page
  const planFills = [...new Set(planSvgs.flatMap((p) => [...p.svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase())))];
  check('kingfisher, shadow compliance: no grey fill and no teal: the plans filled white, in the options\' pale blue and in the outline blue alone; none of the greys of what stood, nor the teal that was, on the page',
    planFills.length > 0 && planFills.every((c) => c === '#ffffff' || c === pale || c === LAYER) && [SHADOW_FLAT.existing, SHADOW_FLAT.onSite, SHADOW_FLAT.layer, SHADOW_FLAT.line, ...TEAL].every((c) => !sh.toLowerCase().includes(c)),
    planFills.join(' '));
  // the keys as the plans draw it: the legend's swatches and the table's chip each the hatch on white, the note
  const swatchIn = (h: string, words: string) => new RegExp(`<svg width="6mm" height="3\\.6mm" viewBox="0 0 6 3\\.6" style="flex:none"><defs>(<pattern id="([^"]+)"[^>]*><path [^>]*/></pattern>)</defs><rect x="0\\.2" y="0\\.3" width="5\\.6" height="3" fill="#ffffff"/><rect x="0\\.2" y="0\\.3" width="5\\.6" height="3" fill="url\\(#([^)]+)\\)"/></svg><span[^>]*>${words}</span>`).exec(h);
  const swatch = (words: string) => swatchIn(sh, words);
  const nbKey = swatch('Existing neighbouring buildings'), osKey = swatch('Existing buildings on site');
  check('kingfisher, shadow compliance: the legend\'s swatches the hatches on white as the plans draw them, the neighbours\' the pale blue at 135°, what stands on the site\'s the slate blue across; their patterns named by the page',
    !!nbKey && !!osKey && nbKey[2] === nbKey[3] && osKey[2] === osKey[3] && nbKey[2] === 'shadow-all-key-nb' && osKey[2] === 'shadow-all-key-os' && isHatch(patternOf(nbKey[1], nbKey[2]), NB) && isHatch(patternOf(osKey[1], osKey[2]), OS),
    `${nbKey?.[1] ?? 'no swatch'} | ${osKey?.[1] ?? 'no swatch'}`);
  const chipM = /<svg data-shadow-chip="on_site" width="2\.2mm" height="2\.2mm" viewBox="0 0 2\.2 2\.2"[^>]*><defs>(<pattern id="([^"]+)"[^>]*><path [^>]*\/><\/pattern>)<\/defs><rect x="0" y="0" width="2\.2" height="2\.2" fill="#ffffff"\/><rect x="0" y="0" width="2\.2" height="2\.2" fill="url\(#([^)]+)\)"\/><\/svg>Existing buildings</.exec(sh);
  check('kingfisher, shadow compliance: the table\'s chip of the existing buildings the slate blue hatch on white, as the plans draw their shade; no flat chip of it',
    !!chipM && chipM[2] === chipM[3] && chipM[2] === 'shadow-all-chip-os' && isHatch(patternOf(chipM[1], chipM[2]), OS) && !/background:#[0-9a-f]{6};[^"]*"><\/span>Existing buildings</.test(sh), chipM?.[1] ?? 'no chip');
  check('kingfisher, shadow compliance: the note says what the hatches are, no grey and no teal', /data-shadow-says="1"[^>]*>Drawn as a lodged shadow diagram\. Pale blue hatch is existing shadow, slate blue hatch from buildings on site\. /.test(sh)
    && !/teal|grey/i.test(/data-shadow-says="1"[^>]*>([^<]*)/.exec(sh)?.[1] ?? 'grey'), /data-shadow-says="1"[^>]*>([^<]{0,110})/.exec(sh)?.[1]);
  // every id in the deck once: the plans', the keys' and the chip's patterns each named by its page and its own
  const ids = [...deck.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  check('kingfisher: every id in the deck once, the keys\' and the chip\'s patterns named by the page\'s key', ids.length > 100 && new Set(ids).size === ids.length && ['shadow-all-key-nb', 'shadow-all-key-os', 'shadow-all-chip-os'].every((id) => ids.includes(id)) && !ids.some((id) => /^kv-/.test(id)),
    [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].slice(0, 6).join(' '));
  // a site with nothing standing on it: the neighbours' hatch alone, keyed and said; no slate hatch, chip or pattern of it
  {
    const bare = { ...site, existing: [] } as unknown as FeasibilityBundle;
    const bs = pageOf(preview(() => renderFeasibilityDeck(bare, meta, { theme: 'kingfisher' })), /_shadow_compliance$/);
    check('kingfisher, shadow compliance, nothing on the site: the neighbours\' hatch alone, keyed and said; no slate hatch, chip or pattern of it',
      count(bs, '<pattern id="shadow-all-\\d+-nb"') === 7 && count(bs, '<pattern id="shadow-all-[^"]*-os"') === 0 && !bs.includes('data-shadow-chip=') && !bs.includes(OS.ink) && swatchIn(bs, 'Existing neighbouring buildings')?.[2] === 'shadow-all-key-nb'
      && /<span[^>]*>Existing neighbouring buildings<\/span>/.test(bs) && !/>Existing buildings on site</.test(bs) && /Drawn as a lodged shadow diagram\. Pale blue hatch is existing shadow\. An option/.test(bs),
      /data-shadow-says="1"[^>]*>([^<]{0,80})/.exec(bs)?.[1]);
  }

  // ---- the sun eye views: each kind of mark, every one of it in its ink ----
  const views = [...eye.matchAll(/<svg class="abs" data-sun-eye-view="\d+-\w+"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  check('kingfisher, no black, sun eye views: each view\'s frame in the outline blue', views.length >= 16 && views.every((v) => new RegExp(`${RECT} fill="none" stroke="${E}" stroke-width="0\\.12"/></svg>$`).test(v)), `${views.length} views`);
  // the neighbours: their edges as Kingfisher's town draws what it does not colour, dotted (dashed where no height is
  // recorded), in the outline blue for the grey; their walls the pale grey, their roofs white
  const townOf = (svg: string) => svg.replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<g data-sun-eye-site="[^"]+">[\s\S]*$/, '');
  const faces = views.flatMap((v) => [...townOf(v).matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})"(?: fill-rule="evenodd")? stroke="(#[0-9a-f]{6})" stroke-width="[\d.]+" stroke-linejoin="round"( stroke-dasharray="[\d. ]+")?\/>/gi)].map((m) => ({ fill: m[1].toLowerCase(), stroke: m[2].toLowerCase(), dotted: !!m[3] })));
  const strokes = views.flatMap((v) => [...townOf(v).matchAll(/stroke="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()));
  check('kingfisher, no black, sun eye views: every neighbour in every view edged in the outline blue, dotted, its walls the pale grey and its roof white', faces.length > 100 && faces.every((f) => f.stroke === E && f.dotted && (f.fill === KF_LINE.wall || f.fill === '#ffffff'))
    && faces.some((f) => f.fill === KF_LINE.wall) && faces.some((f) => f.fill === '#ffffff'), `${faces.length} faces: ${[...new Set(faces.map((f) => `${f.fill} ${f.stroke}${f.dotted ? ' dotted' : ''}`))].join(', ')}`);
  check('kingfisher, no black, sun eye views: no line of the town but the outline blue and the site\'s', strokes.length > 100 && strokes.every((c) => c === E || c === siteInk), [...new Set(strokes)].join(' '));
  // the ground's lot lines, where a bundle has its lots: the pale blue of the line look's storeys, not the grey and not
  // the town's pale cyan (the made-up lots drawn)
  {
    const lotted = { ...site, parcels: [{ rings: [lot(36, 62)] }, { rings: [lot(14, 20, -24, 8)] }, { rings: [lot(20, 30, 46, -44)] }, { rings: [lot(30, 10, 2, 70)] }] } as unknown as FeasibilityBundle;
    const lp = kfDo(() => sunEyeSlide(lotted, s0, order, 30, 31)).figureHtml;
    const lv = [...lp.matchAll(/<svg class="abs" data-sun-eye-view="\d+-\w+"[\s\S]*?<\/svg>/g)].map((m) => townOf(m[0]));
    const lines = lv.flatMap((v) => [...v.matchAll(/<path d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="[\d.]+"\/>/gi)].map((m) => m[1].toLowerCase()));
    check('kingfisher, no black, sun eye views: the lot lines in the pale blue of the storeys, no grey, not the town\'s pale cyan', lv.length >= 16 && lv.every((v) => v.includes(`fill="none" stroke="${LOT}"`)) && lines.every((c) => c === LOT) && !lp.includes(KF_LINE.line) && !lp.includes(KF_TOWN.lot),
      `${lines.length} lines: ${[...new Set(lines)].join(' ')}`);
  }
  // what stands on the site: the slate blue, its walls toned from it, its edges the outline blue a quarter wider
  const standing = [...eye.matchAll(/<g data-sun-eye-standing="1">([\s\S]*?)<\/g>/g)].map((m) => m[1]);
  const stFaces = standing.flatMap((g) => [...g.matchAll(/<path data-face="(roof|wall)" d="[^"]+" fill="(#[0-9a-f]{6})"(?: fill-rule="evenodd")?( stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)")?/gi)].map((m) => ({ kind: m[1], fill: m[2].toLowerCase(), stroke: m[4]?.toLowerCase(), w: m[5] })));
  const stEdges = standing.flatMap((g) => [...g.matchAll(/<path d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/gi)].map((m) => ({ stroke: m[1].toLowerCase(), w: m[2] })));
  const walls = stFaces.filter((f) => f.kind === 'wall');
  check('kingfisher, no black, sun eye views: what stands on the site in the slate blue, edged in the outline blue a quarter wider, 0.125 mm', standing.length > 0 && stFaces.filter((f) => f.kind === 'roof').length > 0 && stFaces.filter((f) => f.kind === 'roof').every((f) => f.fill === T)
    && stFaces.every((f) => (f.stroke === E && f.w === '0.125') || (f.stroke === f.fill && f.w === '0.08')) && stEdges.every((e) => e.stroke === E && e.w === '0.125') && !eye.includes(SHADOW_FLAT.onSite) && !eye.includes(SHADOW_FLAT.line),
    [...new Set(stFaces.map((f) => `${f.kind} ${f.fill} ${f.stroke} ${f.w}`))].slice(0, 6).join(', '));
  // its walls as every look's are: its roof's fill toned toward the near black, 8% full to the sun to 22% turned from it;
  // so a slate blue a little darker, a blue still (hue 210° to 230°), L* 60 or over, none the darker grey that was
  const darkest = walls.reduce((w, f) => (lab(f.fill)[0] < lab(w)[0] ? f.fill : w), T);
  check('kingfisher, sun eye views: what stands\' walls its slate blue toned toward the near black as every look\'s are, 8% to 22%: a blue still, darker than its roof, L* 60 or over, none the darker grey that was',
    walls.length > 0 && walls.every((f) => toned(f.fill, T, SHADOW_FLAT.line, 0.07, 0.23) && hueOf(f.fill) >= 210 && hueOf(f.fill) <= 230 && chroma(f.fill) >= 9 && lab(f.fill)[0] >= 60 && lab(f.fill)[0] < lab(T)[0] && f.fill !== SHADOW_FLAT.onSite && !TEAL.includes(f.fill) && !tealish(f.fill))
    && new Set(walls.map((f) => f.fill)).size > 1,
    `darkest ${darkest}: L* ${lab(darkest)[0].toFixed(1)}, chroma ${chroma(darkest).toFixed(1)}, hue ${hueOf(darkest).toFixed(0)}`);
  // the figure in each view's corner: its plate framed in the outline blue, its figure and its words the deep blue
  const plates = [...eye.matchAll(/<g data-sun-eye-share="[^"]+" data-share="[\d.]*"><rect [^>]*fill="#ffffff" stroke="(#[0-9a-f]{6})" stroke-width="0\.1"\/><text [^>]*fill="(#[0-9a-f]{6})">[^<]*<tspan [^>]*fill="(#[0-9a-f]{6})"[^>]*>in sun<\/tspan>/g)];
  check('kingfisher, no black, sun eye views: each view\'s figure on a plate framed in the outline blue, the figure and "in sun" in the deep blue', plates.length >= 14 && plates.length === count(eye, '<g data-sun-eye-share=') && plates.every((m) => m[1] === E && m[2] === I && m[3] === I), `${plates.length} plates`);
  // the sun's path from the south: the day's and its hours in the deep blue, the other days' fainter in the outline blue
  const south = views.filter((v) => /data-sun-eye-view="\d+-south"/.test(v)).join('');
  const strokesOf = (re: string) => [...south.matchAll(new RegExp(`<path ${re}[^>]*stroke="(#[0-9a-f]{6})"`, 'gi'))].map((m) => m[1].toLowerCase());
  const day = strokesOf('data-sun-path="21 June"'), dashed = strokesOf('data-sun-path-dashed="(?:morning|evening)"'), refs = strokesOf('data-sun-path-ref="[^"]+"');
  const rings = [...south.matchAll(/<circle data-sun-hour="[^"]+" [^>]*fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/gi)].map((m) => `${m[1]} ${m[2]}`.toLowerCase());
  const hourWords = [...south.matchAll(/<text data-sun-hour-words="[^"]+"[^>]* fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
  check('kingfisher, no black, sun eye views: the sun\'s path of 21 June, dashed on to sunrise and sunset, in the deep blue; each hour ringed in it and written in it, on the sun\'s yellow; the other days in the outline blue',
    day.length > 0 && day.every((c) => c === I) && dashed.length > 0 && dashed.every((c) => c === I) && refs.length > 0 && refs.every((c) => c === E) && rings.length >= 14 && rings.every((r) => r === `${sun} ${I}`.toLowerCase()) && hourWords.length === rings.length && hourWords.every((c) => c === I),
    `${[...new Set([...day, ...dashed])].join(' ')} | ${[...new Set(refs)].join(' ')} | ${[...new Set(rings)].join(' ')} | ${[...new Set(hourWords)].join(' ')}`);
  check('kingfisher, no black, sun eye views: no letter in a view but in the deep blue', views.every((v) => [...v.matchAll(/<(?:text|tspan)\b[^>]*>/g)].every((m) => m[0].includes(` fill="${I}"`))));
  // the key, as the views draw what it keys
  const legend = /data-sun-eye-legend="1"[\s\S]*?(?=<div class="abs" data-sun-eye-head=|<div class="abs" data-sun-eye-band=)/.exec(eye)?.[0] ?? '';
  check('kingfisher, no black, sun eye views: the key\'s neighbour, what stands and the figure as the views draw them', new RegExp(`fill="${KF_LINE.wall}" stroke="${E}" stroke-width="0\\.2" stroke-dasharray="0\\.3 0\\.3"/></svg><span[^>]*>Existing neighbouring buildings`).test(legend)
    && new RegExp(`fill="${T}" stroke="${E}" stroke-width="0\\.15"/></svg><span[^>]*>Existing buildings on site, where the option does not build`).test(legend)
    && new RegExp(`fill="#ffffff" stroke="${E}" stroke-width="0\\.1"/><text [^>]*fill="${I}">43%</text></svg><span[^>]*>Share of the option's facade in sun at that hour`).test(legend), legend.slice(0, 400));
  check('kingfisher, no black, sun eye views: the key of the sun\'s path as the view from the south draws it', new RegExp(`stroke="${I}" stroke-width="[\\d.]+"/><circle [^>]*fill="${sun}" stroke="${I}" stroke-width="0\\.2"/><text [^>]*fill="${I}">12</text></svg><span[^>]*>21 June, 9 am to 3 pm, hourly`, 'i').test(legend)
    && new RegExp(`stroke="${I}" stroke-width="[\\d.]+" stroke-dasharray="[\\d. ]+"/></svg><span[^>]*>21 June, to sunrise and sunset`).test(legend)
    && new RegExp(`stroke="${E}" stroke-width="0\\.2" stroke-dasharray="[\\d. ]+"/></svg><span[^>]*>21 March and September`).test(legend) && new RegExp(`stroke="${E}" stroke-width="0\\.2"/></svg><span[^>]*>21 December`).test(legend));
  check('kingfisher, sun eye views: the note says what colour the existing buildings on site are, slate blue, not teal', /data-sun-eye-says="1"[^>]*>[^<]*Existing buildings on site are slate blue\./.test(eye) && !/teal/i.test(/data-sun-eye-says="1"[^>]*>([^<]*)/.exec(eye)?.[1] ?? 'teal'));
  // and nothing of either drawing written in a black or a grey: every line; no fill as dark as a grey can be. (What
  // stands' walls apart, each asked above to be its slate blue toned toward the near black as every look's walls are:
  // turned from the sun they come to chroma 9.3, the edge of what this rule calls a grey)
  const written = (h: string) => [...h.matchAll(/(stroke|fill)="(#[0-9a-f]{6})"/gi)].map((m) => ({ kind: m[1], c: m[2].toLowerCase() }));
  const drawn = [...planSvgs.map((p) => p.svg), ...views].flatMap(written), stWalls = new Set(walls.map((f) => f.fill));
  const bad = drawn.filter((w) => (w.kind === 'stroke' ? isGrey(w.c) : darkFill(w.c) && !stWalls.has(w.c)));
  check('kingfisher, no black: nothing of either drawing written in a black or a grey, nor filled as dark as one (what stands\' walls apart, their slate blue toned as asked above)', drawn.length > 1000 && bad.length === 0, [...new Set(bad.map((w) => `${w.kind} ${w.c}`))].join(', '));
  // and no teal on either page, as named or as a hue: no colour written on them a teal (hue 170° to 190°)
  const hues = [...new Set([...`${sh}${eye}`.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()))];
  check('kingfisher: no teal and no pale cyan on the shadow compliance or the sun eye views, as named or as a hue', hues.length > 20 && !hues.some((c) => TEAL.includes(c) || tealish(c)), hues.filter((c) => TEAL.includes(c) || tealish(c)).join(' '));
  // the pages' own words: the page's black, as in every look
  check('kingfisher: the pages\' own words the page\'s black: the keys, the hours over the plans and the views, the bands\' names', new RegExp(`data-shadow-band="1" style="[^"]*;color:${black}"`).test(sh) && new RegExp(`data-sun-eye-heading="1" style="[^"]*;color:${black}"`).test(eye)
    && count(sh, `data-shadow-strip="[^"]+" style="[^"]*;color:${black}"`) === plans && count(eye, `data-sun-eye-head="[^"]+" style="[^"]*;color:${black}"`) === 8 && /data-sun-eye-says="2"[^>]*color:#000000/.test(eye) && /data-shadow-says="2"[^>]*color:#000000/.test(sh));

  // ---- the other looks, and Kingfisher in colour: as they were ----
  for (const theme of ['flamingo', 'heron', 'canary', 'kingfisher-colour']) {
    const colour = theme === 'kingfisher-colour', name = colour ? 'kingfisher' : theme;
    const d = withEnv('KINGFISHER_3D', colour ? 'colour' : undefined, () => preview(() => renderFeasibilityDeck(site, meta, { theme: name as 'flamingo' })));
    const s2 = pageOf(d, /_shadow_compliance$/), e2 = pageOf(d, /_sun_eye_views$/), ink2 = withTemplate(templateFor('feasibility', name), () => tpl().ink);
    // (Flamingo's shade in its own palette, flamingoShade; the others' greys)
    const SF = withTemplate(templateFor('feasibility', name), () => shadeFlat()), fl = theme === 'flamingo';
    const roofInk = theme === 'canary' ? '#111111' : SHADOW_FLAT.line;
    check(`${colour ? 'kingfisher in colour (KINGFISHER_3D=colour)' : theme}: the shadow compliance and the sun eye views as they were: the frames the pale grey, the roofs and what stands in the near black and the darker grey, no slate blue, no hatch of what stands, no outline blue`,
      count(s2, `${RECT} fill="none" stroke="#c9c9c9" stroke-width="0\\.12"/></svg>`) === 8 && count(s2, `<path data-shadow-roof="1" d="[^"]+" fill="none" stroke="${roofInk}"`) === count(s2, '<path data-shadow-roof="1"') && count(s2, '<path data-shadow-roof="1"') > 0
      && count(s2, `data-shadow-ground="on_site" d="[^"]+" fill="${SF.onSite}"`) === count(s2, 'data-shadow-ground="on_site"') && new RegExp(`background:${SF.onSite};`).test(s2) && (fl ? /Peach is existing shadow\. / : /Grey is existing shadow\. /).test(s2)
      && count(e2, `${RECT} fill="none" stroke="#c9c9c9" stroke-width="0\\.12"/></svg>`) === count(e2, '<svg class="abs" data-sun-eye-view=') && e2.includes(`fill="${SF.onSite}"`) && (fl ? /Existing buildings on site are deep peach\./ : /Existing buildings on site are dark grey\./).test(e2)
      && new RegExp(`<text [^>]*font-size="2\\.3" font-weight="700" fill="${ink2}">[^<]*<tspan [^>]*fill="#6f6f6f"`).test(e2)
      && ![s2, e2].some((h) => h.includes(T) || h.includes(`stroke="${E}"`) || h.includes(`fill="${LAYER}"`) || h.includes(`stroke="${NB.ink}"`) || h.includes(`stroke="${OS.ink}"`) || /<pattern id="shadow-all-[^"]*-(?:nb|os)"|data-shadow-chip=/.test(h) || TEAL.some((c) => h.includes(c))), theme);
    // (the neighbours' shadow, the hours laid together and their keys in their greys, flat, as they were)
    const ramp2 = [...s2.matchAll(/<div style="flex:1;background:(#[0-9a-f]{6})"><\/div>/g)].map((m) => m[1]);
    check(`${colour ? 'kingfisher in colour (KINGFISHER_3D=colour)' : theme}: the neighbours' shadow, the hours laid together and their keys in their greys, flat, as they were; every id once`,
      count(s2, `data-shadow-ground="existing" d="[^"]+" fill="${SF.existing}" fill-rule="nonzero"/>`) === count(s2, 'data-shadow-ground="existing"') && count(s2, 'data-shadow-ground="existing"') > 0
      && count(s2, `<g data-shadow-layer="existing" opacity="${SHADOW_FLAT.layerAlpha}" style="mix-blend-mode:multiply"><path d="[^"]*" fill="${SF.layer}"`) === 7
      && JSON.stringify(ramp2) === JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((i) => mix('#ffffff', SF.layer, 1 - (1 - SHADOW_FLAT.layerAlpha) ** (i + 1))))
      && new RegExp(`fill="${SF.existing}"/></svg><span[^>]*>Existing neighbouring buildings</span>`).test(s2) && new RegExp(`fill="${SF.onSite}"/></svg><span[^>]*>Existing buildings on site</span>`).test(s2)
      && !/fill="url\(#shadow-all-\d+-(?:nb|os)\)"/.test(s2) && (() => { const ids2 = [...d.html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]); return new Set(ids2).size === ids2.length; })(), theme);
  }
}

// ---- every view of the page in true depth: the same ray audit as section 1, on each band's model as the page draws it ----
// (section 1's scenes alone passed while the deck's own stepped paths were drawn wrong; so every view the page draws is
// audited too, and no view may need a ring of faces broken)
{
  const seen: { band: string; view: string; eye: EyeView }[] = [];
  withTemplate(templateFor('feasibility', 'flamingo'), () => sunEyeSlide(site, s0, order, 30, 31, (band, view, eye) => seen.push({ band, view, eye })));
  const bandKeys = [...new Set(seen.map((r) => r.band))];
  check('the page in depth: each band\'s eight views handed over as drawn', bandKeys.length >= 2 && seen.length === bandKeys.length * 8
    && bandKeys.every((k) => seen.filter((r) => r.band === k).map((r) => r.view).join(',') === '0,1,2,3,4,5,6,south'), seen.map((r) => `${r.band}:${r.view}`).join(' '));
  const off = seen.flatMap(({ band, view, eye }) => {
    const res = depthAudit(eye, fitOf(eye), eye.order, (fi, X, Y) => eye.town[fi].some((j) => onPaper(eye.townFaces[j], X, Y)) || eye.cut[fi].some((j) => onPaper(eye.faces[j], X, Y)));
    return res.wrong || eye.loops ? [`${band} ${view}: ${res.wrong} points wrong, ${eye.loops} rings`] : [];
  });
  check('the page in depth: in every view of every band what the drawing shows is the nearest face, and no ring of faces is broken', off.length === 0, off.join('; '));
}

// ---- one path compared: named, not "every path" (as the shadow page and the solar analysis name it) ----
{
  const one = order.filter((e) => !e.test || e.p.sc.id === 'standsToday' || e.p.sc.id === 'withinControls');
  const page = withTemplate(templateFor('feasibility', 'flamingo'), () => sunEyeSlide(site, s0, one, 30, 31)).figureHtml;
  const says = /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(page)?.[1] ?? '';
  check('one option compared: the page names it, and says no "every option"', /^Within the controls has 2 hours or more of sun on \d+% of its facade, 9 am to 3 pm on 21 June\.$/.test(says) && !/every option|all options/i.test(says), says);
  check('one path compared: one band, two rows of four, the hours under each view', (page.match(/data-sun-eye-band="/g) ?? []).length === 1 && (page.match(/data-sun-eye-view="0-/g) ?? []).length === 8 && (page.match(/data-sun-eye-strip="/g) ?? []).length === 8);
}

// ---- the share with 2 hours or more is the solar analysis's, figure for figure ----
// A scheme of two bars and a lower link between them: the bars' walls against the link, and the link's ends, have no
// window, and the solar analysis leaves them out of the facade. The sun eye page counted them, and for this scheme
// the two pages, side by side, would have given one path two figures. (Its figures stood in a table; they are now
// written over each band, and are read there.)
{
  const e = order.find((q) => q.p.sc.id === 'withinControls')!, y0 = e.test!.ps.y;
  const xs = s0.ring.map((p) => p.x), ys = s0.ring.map((p) => p.y), X = Math.min(...xs) + 4, Y = Math.min(...ys) + 8;
  const rect = (x: number, y: number, w: number, d: number): XY[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }];
  const tier = (plate: XY[], from: number, to: number) => ({ ...y0.tiers[0], from, to, plate: [plate], envelope: [plate], windowless: undefined });
  const y: FeasibilityResult = { ...y0, storeys: 4, tiers: [tier(rect(X, Y, 28, 12), 1, 4), tier(rect(X, Y + 30, 28, 12), 1, 4), tier(rect(X + 8, Y + 12, 12, 18), 1, 2)] };
  const faces = facadeSun(y, { context: [], lat: -33.9, lon: 151.2, boundary: s0.ring, blank: s0.ring.map(() => false) });
  const { internal } = solarStrips(y, faces);
  const linked = order.map((q) => (q === e ? { ...q, test: { ...q.test!, ps: { ...q.test!.ps, y, facades: faces } } } : q));
  check('the linked bars: walls against another part, which would change the share were they counted', pc(facadeShare(y, faces, 2)) !== pc(facadeShare(y, faces, 2, internal)), `${pc(facadeShare(y, faces, 2))} ${pc(facadeShare(y, faces, 2, internal))}`);
  const { eye, solar } = withTemplate(templateFor('feasibility', 'flamingo'), () => ({ eye: sunEyeSlide(site, s0, linked, 30, 32).figureHtml, solar: solarAnalysisSlide(site, s0, linked, 31, 32).figureHtml }));
  const bands = [...eye.matchAll(/data-sun-eye-band="(\w+)" data-paths="([\w ]+)" data-day="([\d.]*)"[^>]*>([\s\S]*?)(?=<div class="abs" data-sun-eye-band=|<svg class="abs"|$)/g)].map((m) => ({ paths: m[2].split(' '), day: m[3], text: m[4].replace(/<[^>]*>/g, ' ') }));
  const keyOf = (id: string) => id.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
  const mismatched = order.filter((q) => q.test && q.p.sc.id !== 'standsToday').flatMap((q) => {
    const share = new RegExp(`data-solar-row="${q.p.sc.id}"[^>]*data-share="([\\d.]+)"`).exec(solar)?.[1];
    const band = bands.find((bd) => bd.paths.includes(keyOf(q.p.sc.id)));
    // (the figure written over the band the solar analysis's to the per cent, its four places at most half a hundredth off)
    const written = Number(/on (\d+)% of its facade/.exec(band?.text ?? '')?.[1] ?? NaN);
    return share !== undefined && band && band.day !== '' && Math.abs(Number(band.day) - Number(share)) < 1e-4 && Math.abs(written / 100 - Number(share)) <= 0.00505 ? [] : [`${q.p.sc.id}: ${band?.day} (${written}%) against ${share}`];
  });
  check('every path\'s share with 2 h or more the same on the sun eye views and the solar analysis', bands.length >= 2 && mismatched.length === 0, mismatched.join('; '));
  const lead = bands.find((bd) => bd.paths.includes('within_controls'));
  check('…the linked bars\' the share the solar analysis counts, their windowed walls alone', !!lead && Math.abs(Number(lead.day) - facadeShare(y, faces, 2, internal)) < 1e-4, JSON.stringify(lead));
  check('…and the note says so', /data-sun-eye-measure="1"[^>]*>[^<]*as the solar analysis counts it\. Blank walls, on a boundary or against another part of the building, are not counted\./.test(eye));
}

// ---- Canary, two paths that build one envelope: one volume, the roof in the first's colour, the walls in the second's ----
// (a flat fill cannot lay two inks line by line as the hatches do, so the volume's two kinds of face take the two)
{
  const from = order.find((q) => q.p.sc.id === 'affordableBonus'), to = order.find((q) => q.p.sc.id === 'envelopeToHeight');
  check('Canary twins: the deck compares the two paths made one envelope', !!from?.test && !!to?.test);
  if (from?.test && to?.test) {
    const twinned = order.map((q) => (q === to ? { ...q, test: { ...q.test!, ps: from.test!.ps } } : q));
    const { page, roofInk, roofLine, wallInk, wallLine } = withTemplate(templateFor('feasibility', 'canary'), () => ({ page: sunEyeSlide(site, s0, twinned, 30, 31).figureHtml, roofInk: pathLook('affordableBonus').fill!.toLowerCase(), roofLine: pathLook('affordableBonus').ink.toLowerCase(),
      wallInk: pathLook('envelopeToHeight').fill!.toLowerCase(), wallLine: pathLook('envelopeToHeight').ink.toLowerCase() }));
    const band = /<div class="abs" data-sun-eye-band="(\w+)" data-paths="affordable_bonus envelope_to_height"[\s\S]*?(?=<div class="abs" data-sun-eye-band=|<svg class="abs"|$)/.exec(page);
    check('Canary twins: one band for the two', !!band && band[1] === 'affordable_bonus' && !/data-sun-eye-band="envelope_to_height"/.test(page));
    const views = [...page.matchAll(/<svg class="abs" data-sun-eye-view="\d+-\w+" data-band="affordable_bonus"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
    const faces = views.flatMap((v) => [...v.matchAll(/<g data-sun-eye-path="affordable_bonus">([\s\S]*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/<path data-face="(roof|wall)" d="[^"]+" fill="(#[0-9a-f]{6})"/gi)].map((m) => ({ kind: m[1], fill: m[2].toLowerCase() }))));
    const roofs = faces.filter((f) => f.kind === 'roof'), walls = faces.filter((f) => f.kind === 'wall');
    check('Canary twins: eight views, the roofs in the first path\'s colour, the walls a darker tone of the second\'s', views.length === 8 && roofs.length > 0 && walls.length > 0 && roofInk !== wallInk
      && roofs.every((f) => f.fill === roofInk) && walls.every((f) => toned(f.fill, wallInk, wallLine, ...WALL_TONE) && !toned(f.fill, roofInk, roofLine, ...WALL_TONE) && lightness(f.fill) >= 49), `${[...new Set(roofs.map((f) => f.fill))].join(' ')} | ${[...new Set(walls.map((f) => f.fill))].join(' ')}`);
    check('Canary twins: a solid swatch each over the band, in its colour', !!band && new RegExp(`<rect data-sun-eye-key="affordable_bonus"[^>]*fill="${roofInk}"`, 'i').test(band[0]) && new RegExp(`<rect data-sun-eye-key="envelope_to_height"[^>]*fill="${wallInk}"`, 'i').test(band[0]) && !/<pattern\b/.test(band[0]));
    check('Canary twins: the page says which colour is which', /Affordable housing bonus and Envelope to the height have the same envelope, drawn once: roof in the first colour, walls in the second\./.test(page), /[^.]*have the same envelope[^.]*\./.exec(page)?.[0]);
    // (and the other styles say it as they did, their two hatches being line by line)
    const plainPage = withTemplate(templateFor('feasibility', 'flamingo'), () => sunEyeSlide(site, s0, twinned, 30, 31).figureHtml);
    check('Flamingo twins: said as before, the two hatched line by line', /Affordable housing bonus and Envelope to the height have the same envelope, drawn once\./.test(plainPage) && /sun-eye-\d+-0-h-envelope_to_height/.test(plainPage));
  }
}

// ---- Canary, the firm line round a path: its faces welded where polyclip cannot join them ----
// The line round a path is what its faces cover on the paper, joined. At 30 The Corso, Manly, at 11 am and at noon the
// sun runs along the long wall and the podium's roof is cut into slivers; polyclip cannot join the faces (it throws),
// and they came back as they were, each outlined. Dashed in the path's ink over a hatch that was a blemish; as
// Canary's firm black line it was a black bar through the wall. These are those two views' faces, as they were drawn.
{
  const MANLY: Record<string, [number, number][][]> = {
    '11 am': [
      [[25.505449546587464, 22.60400326624303], [72.8455675916114, 43.174424942339215], [72.8455675916114, 38.04389928365429], [25.505449546587464, 17.473477607558102]],
      [[72.8455675916114, 43.174424942339215], [77.09042273262256, 40.561692933105334], [77.09042273262256, 35.43116727442041], [72.8455675916114, 38.04389928365429]],
      [[47.89613118495814, 22.97690498094723], [29.39029889004813, 15.082331174162235], [29.18484113873762, 15.208791565756734], [47.6006600531519, 23.162029842310382]],
      [[76.76456331864614, 35.29215589934272], [65.12701355300462, 30.327586130694165], [76.48910418399412, 35.46380347426323]],
      [[77.09042273262256, 35.43116727442041], [76.76456331864614, 35.29215589934272], [76.48910418399412, 35.46380347426323], [76.80522745191841, 35.60670655998497]],
      [[76.80522745191841, 35.60670655998497], [65.12701355300462, 30.327586130694165], [47.89613118495814, 22.97690498094723], [47.6006600531519, 23.162029842310382], [76.6449243660829, 35.7053740031905]],
      [[76.6449243660829, 35.7053740031905], [29.18484113873762, 15.208791565756734], [25.505449546587464, 17.473477607558102], [72.8455675916114, 38.04389928365429]],
      [[32.332890028518705, 20.481431330019724], [72.84585203207072, 38.0437242089655], [72.84585203207072, 30.974999968110712], [32.332890028518705, 13.41270708916494]],
      [[72.84585203207072, 38.0437242089655], [77.0911166887839, 35.430740140533494], [77.0911166887839, 28.362015899678706], [72.84585203207072, 30.974999968110712]],
      [[32.53934124065361, 12.488262919797346], [32.332890028518705, 13.41270708916494], [72.84585203207072, 30.974999968110712], [77.0911166887839, 28.362015899678706], [35.64924457096682, 10.718318150941027]],
    ],
    '12 pm': [
      [[31.3316238686299, 18.1814411640961], [65.7879837578452, 45.938951324536916], [65.7879837578452, 40.894684494951846], [31.3316238686299, 13.137174334511034]],
      [[65.7879837578452, 45.938951324536916], [71.26560471239688, 43.95608212574184], [71.26560471239688, 38.91181529615677], [65.7879837578452, 40.894684494951846]],
      [[49.89267454383435, 22.026087043024013], [36.344688263554715, 11.322472101050952], [36.07956268294764, 11.418446129184755], [49.50964744722067, 22.167379786424227]],
      [[71.02704538690972, 38.72334100130541], [62.50727918302229, 31.992281864141578], [70.67046342675904, 38.854122096610546]],
      [[71.26560471239688, 38.91181529615677], [71.02704538690972, 38.72334100130541], [70.67046342675904, 38.854122096610546], [70.89758469903262, 39.045036553175976]],
      [[70.89758469903262, 39.045036553175976], [62.50727918302229, 31.992281864141578], [49.89267454383435, 22.026087043024013], [49.50964744722067, 22.167379786424227], [70.69072733573454, 39.119917801373134]],
      [[70.69072733573454, 39.119917801373134], [36.07956268294764, 11.418446129184755], [31.3316238686299, 13.137174334511034], [65.7879837578452, 40.894684494951846]],
      [[36.27884651029982, 17.181792360939035], [65.78835080382639, 40.89455162628921], [65.78835080382639, 33.94467288330534], [36.27884651029982, 10.231913617955165]],
      [[65.78835080382639, 40.89455162628921], [71.26650020321688, 38.91149113331682], [71.26650020321688, 31.961612390332952], [65.78835080382639, 33.94467288330534]],
      [[36.97245673691879, 9.335494374518287], [36.27884651029982, 10.231913617955165], [65.78835080382639, 33.94467288330534], [71.26650020321688, 31.961612390332952], [40.90825314018061, 8.027477124627197]],
    ],
  };
  const geom = (rg: [number, number][]) => [[[...rg, rg[0]]]];
  const areaOf = (rg: number[][]) => Math.abs(rg.reduce((t, p, i) => { const q = rg[(i + 1) % rg.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const within = (p: number[], rg: number[][]) => { let k = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if (rg[i][1] > p[1] !== rg[j][1] > p[1] && p[0] < ((rg[j][0] - rg[i][0]) * (p[1] - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) k = !k; return k; };
  for (const [hour, faces] of Object.entries(MANLY)) {
    const one = welded(faces.map(geom));
    check(`Canary's firm line: faces polyclip cannot join (Manly, ${hour}) welded into one ring, no hole`, one.length === 1 && one[0].length === 1, JSON.stringify(one.map((pg) => pg.map((rg) => rg.length))));
    const ring = one[0]?.[0]?.slice(0, -1) ?? [], sum = faces.reduce((t, rg) => t + areaOf(rg), 0), most = Math.max(...faces.map(areaOf));
    check(`…that ring round every face (${hour}), and no larger than them all`, faces.every((rg) => within([rg.reduce((t, p) => t + p[0], 0) / rg.length, rg.reduce((t, p) => t + p[1], 0) / rg.length], ring)) && areaOf(ring) > most && areaOf(ring) < sum + 1,
      `${areaOf(ring).toFixed(1)} of ${most.toFixed(1)} to ${sum.toFixed(1)}`);
  }
  // (and where polyclip joins them at once the answer is its own: two squares that overlap, and a frame of four
  // bars, whose hole is a real one and is kept)
  const sq = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const two = welded([sq(0, 0, 2, 2), sq(1, 0, 2, 2)].map(geom)), frame = welded([sq(0, 0, 6, 1), sq(0, 5, 6, 1), sq(0, 0, 1, 6), sq(5, 0, 1, 6)].map(geom));
  check('…polygons that join at once joined as they are: two squares one ring of their area, a frame keeps its hole', two.length === 1 && two[0].length === 1 && Math.abs(areaOf(two[0][0].slice(0, -1)) - 6) < 1e-9
    && frame.length === 1 && frame[0].length === 2 && Math.abs(areaOf(frame[0][0].slice(0, -1)) - 36) < 1e-9 && Math.abs(areaOf(frame[0][1].slice(0, -1)) - 16) < 1e-9, JSON.stringify([two, frame].map((g) => g.map((pg) => pg.map((rg) => rg.length)))));
}

// ---- Canary, a neighbour whose height is not recorded: its black line in a longer dash; the other styles' as it was ----
// (the town draws such a building in dashes of 0.8 and 0.6 mm; grey on grey that is quiet, in Canary's black on white
// a street of them was a page of stitches, louder than the paths: 30 The Corso, Manly, where no height is recorded)
{
  const unrecorded = { ...site, context: [...site.context, { rings: [lot(12, 14, -22, 36)], heightM: 6.2, known: false, storeys: 2 }] } as unknown as FeasibilityBundle;
  const SAID = /Existing neighbouring buildings, dashed where no height is recorded</;
  const dashesOf = (theme: string) => withTemplate(templateFor('feasibility', theme), () => { const pg = sunEyeSlide(unrecorded, s0, order, 30, 31).figureHtml; return { long: (pg.match(/stroke="#111111" stroke-width="0\.12" stroke-linejoin="round" stroke-dasharray="2,0\.8"/g) ?? []).length, short: (pg.match(/stroke-dasharray="0\.8,0\.6"/g) ?? []).length, said: SAID.test(pg) }; });
  const canary = dashesOf('canary'), flamingo = dashesOf('flamingo'), recorded = withTemplate(templateFor('feasibility', 'canary'), () => sunEyeSlide(site, s0, order, 30, 31).figureHtml);
  check('Canary: a neighbour of no recorded height in a black line of longer dashes, none of the town\'s short ones', canary.long > 0 && canary.short === 0, JSON.stringify(canary));
  check('…and its key says what the dashes are', canary.said);
  check('…Flamingo\'s in the town\'s own dashes, its key as it was', flamingo.short > 0 && flamingo.long === 0 && !flamingo.said, JSON.stringify(flamingo));
  check('…and where every height is recorded Canary\'s town has no dashed building and its key does not speak of one', !/stroke-dasharray="(?:2,0\.8|0\.8,0\.6)"/.test(recorded) && !SAID.test(recorded) && /Existing neighbouring buildings</.test(recorded));
}

// ---- as Chromium paints them: the shadow compliance and the sun eye views in Kingfisher, with no black ----
// (every ink the two pages paint, as Chromium computes it, whatever an element inherits with what it names, by the part
// of the page that holds it: a line (a stroke with a width, a rule), a fill (over white at its opacity, its own and its
// groups'), or letters. The drawing: each plan and each view, the keys' swatches, the swatches over the bands and the
// table's chips. The pages' own words: the hours under the plans and over the views, the bands' names, the keys' words,
// the table, the notes, the sentence and the page's title, number and address. Flamingo is laid out beside it, and the
// rule asked of Kingfisher is asked of it to show it would find its greys.)
{
  const dir = mkdtempSync(join(tmpdir(), 'sun-eye-'));
  const browser = await launch();
  type Paint = { part: string; kind: string; c: string; raw: string; n: number };
  const paintsOf = async (theme: string): Promise<Paint[]> => {
    const file = join(dir, `${theme}.html`);
    writeFileSync(file, preview(() => renderFeasibilityDeck(site, meta, { theme: theme as 'flamingo' })).html);
    const page = await browser.newPage();
    try {
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      await fitSlides(page);
      const seen = await page.evaluate(`(() => {
        const hex = (c) => { if (!c || c.indexOf('rgb') !== 0) return null; const v = c.slice(c.indexOf('(') + 1, c.indexOf(')')).split(',').map(Number); return v[3] === 0 ? null : { rgb: v.slice(0, 3), a: v.length > 3 ? v[3] : 1 }; };
        const toHex = (v) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
        const part = (e) => {
          const svg = e.closest('svg');
          if (e.closest('.mk')) return 'mark';
          if (e.closest('svg[data-shadow-hour]')) return 'plan';
          if (e.closest('svg[data-sun-eye-view]')) return 'view';
          if (e.closest('[data-shadow-strip]')) return svg ? 'unnamed drawing' : 'strip';
          if (e.closest('[data-sun-eye-band]')) return svg ? 'band swatch' : 'band words';
          if (e.closest('[data-sun-eye-head], [data-sun-eye-strip]')) return svg ? 'unnamed drawing' : 'head words';
          if (e.closest('[data-shadow-says], [data-sun-eye-says], [data-sun-eye-measure]')) return 'note';
          if (e.closest('[data-shadow-legend], [data-sun-eye-legend]')) return svg ? 'key swatch' : 'key words';
          // (a chip drawn as a hatch, in a little drawing of its own: Kingfisher's existing buildings)
          if (e.closest('svg[data-shadow-chip]')) return 'chip';
          if (e.closest('[data-shadow-adds]')) return svg ? 'unnamed drawing' : e.tagName === 'SPAN' && !e.textContent.trim() ? 'chip' : 'table';
          return svg ? 'unnamed drawing' : 'page';
        };
        const out = {};
        for (const sl of [...document.querySelectorAll('section.slide')].filter((x) => /_(shadow_compliance|sun_eye_views)$/.test(x.id))) {
          const page = /_shadow_compliance$/.test(sl.id) ? 'shadow' : 'eye';
          const put = (e, kind, col, alpha) => {
            if (!col) return;
            const a = col.a * alpha, raw = toHex(col.rgb), c = toHex(col.rgb.map((x) => x * a + 255 * (1 - a)));
            const k = page + '|' + part(e) + '|' + kind + '|' + (kind === 'fill' ? c : raw) + '|' + raw;
            out[k] = (out[k] || 0) + 1;
          };
          for (const e of sl.querySelectorAll('*')) {
            const cs = getComputedStyle(e);
            if (e.ownerSVGElement) {
              if (e.closest('clipPath') || ['path', 'rect', 'line', 'circle', 'ellipse', 'polygon', 'polyline', 'text', 'tspan'].indexOf(e.tagName) < 0) continue;
              let alpha = 1;
              for (let g = e; g && g !== sl; g = g.parentElement) alpha *= parseFloat(getComputedStyle(g).opacity);
              if (cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0) put(e, 'line', hex(cs.stroke), alpha * parseFloat(cs.strokeOpacity));
              // (a shape with no area paints no fill: a key's line drawn as a path, its fill left the default black)
              const flat = e.tagName !== 'text' && e.tagName !== 'tspan' && (() => { try { const b = e.getBBox(); return b.width === 0 || b.height === 0; } catch { return false; } })();
              if (cs.fill !== 'none' && e.tagName !== 'line' && !flat) put(e, e.tagName === 'text' || e.tagName === 'tspan' ? 'letters' : 'fill', hex(cs.fill), alpha * parseFloat(cs.fillOpacity));
            } else if (e.tagName !== 'svg') {
              if ([...e.childNodes].some((nd) => nd.nodeType === 3 && nd.textContent.trim())) put(e, 'letters', hex(cs.color), 1);
              for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none') put(e, 'line', hex(cs['border' + side + 'Color']), 1);
              put(e, 'fill', hex(cs.backgroundColor), 1);
            }
          }
        }
        return out;
      })()`) as Record<string, number>;
      return Object.entries(seen).map(([k, n]) => { const [pg, part, kind, c, raw] = k.split('|'); return { part: `${pg} ${part}`, kind, c, raw, n }; });
    } finally { await page.close(); }
  };
  try {
    const kf = await paintsOf('kingfisher'), fl = await paintsOf('flamingo');
    // (Flamingo's shade in its own palette, flamingoShade: the light peach Sami chose, 2026-12-13)
    const FL_SHADE = withTemplate(templateFor('feasibility', 'flamingo'), () => shadeFlat());
    const E = SHADOW_KF.edge, I = SHADOW_KF.ink, T = SHADOW_KF.stands, NB = SHADOW_KF.nb, OS = SHADOW_KF.onSiteHatch, LAYER = SHADOW_KF.layer, black = withTemplate(templateFor('feasibility', 'kingfisher'), () => tpl().ink.toLowerCase());
    const DRAWING = ['shadow plan', 'shadow key swatch', 'shadow chip', 'eye view', 'eye key swatch', 'eye band swatch'];
    const WORDS = ['shadow strip', 'shadow key words', 'shadow table', 'shadow note', 'shadow page', 'eye band words', 'eye head words', 'eye key words', 'eye note', 'eye page'];
    const some = (ps: Paint[], part: string, kind: string, c?: string) => ps.some((p) => p.part === part && p.kind === kind && (c === undefined || p.c === c));
    const sum = (ps: Paint[], part: string) => ps.filter((p) => p.part === part).reduce((t, p) => t + p.n, 0);
    // a line of the drawing a black or a grey; a fill as dark as a grey can be, as painted or as named; letters on it not
    // in its deep blue. (What stands' walls in the views apart: each its slate blue toned toward the near black as every
    // look's walls are, asked of the written page above, which this rule calls a grey turned from the sun, chroma 9.3)
    const wallOf = (p: Paint) => p.part === 'eye view' && p.kind === 'fill' && p.c === p.raw && toned(p.c, T, SHADOW_FLAT.line, 0.07, 0.23);
    const greysOf = (ps: Paint[], walls = false) => ps.filter((p) => DRAWING.includes(p.part) && (p.kind === 'line' ? isGrey(p.raw) : p.kind === 'fill' ? (darkFill(p.c) || lab(p.raw)[0] < 20) && !(walls && wallOf(p)) : p.c !== I));
    for (const [theme, ps] of [['kingfisher', kf], ['flamingo', fl]] as const) {
      check(`${theme}, as painted: both pages read, each mark in a part with a name`, [...DRAWING, ...WORDS].every((d) => ps.some((p) => p.part === d)) && !ps.some((p) => / unnamed drawing$/.test(p.part)) && sum(ps, 'shadow plan') > 150 && sum(ps, 'eye view') > 1500,
        [...DRAWING, ...WORDS, 'shadow unnamed drawing', 'eye unnamed drawing'].map((d) => `${d} ${sum(ps, d)}`).join(', '));
    }
    const greys = greysOf(kf, true);
    check('kingfisher, as painted: nothing of either drawing a black or a grey: no line of the plans, the views, the keys\' swatches, the bands\' swatches or the chips, no fill as dark as a grey (what stands\' slate walls apart), no letter but in the deep blue', greys.length === 0,
      greys.map((p) => `${p.part}: ${p.n} ${p.kind} ${p.c}${p.raw !== p.c ? ` (${p.raw})` : ''}`).join('; '));
    // (the walls let through above are what stands' alone: in the views, every one of them darker than its roof and a blue)
    const wallsSeen = kf.filter(wallOf);
    check('kingfisher, as painted: what stands\' walls in the views its slate blue toned toward the near black, a blue still, darker than its roof; the only fills of the drawing the rule above calls a dark grey',
      wallsSeen.length > 1 && wallsSeen.every((p) => hueOf(p.c) >= 210 && hueOf(p.c) <= 230 && lab(p.c)[0] >= 60 && lab(p.c)[0] < lab(T)[0]) && greysOf(kf).every((p) => wallOf(p)),
      wallsSeen.map((p) => `${p.c} ${lab(p.c)[0].toFixed(0)}`).join(' '));
    // (the key of the hours laid together under their plan: a ramp of the outline blue at the greys' shares, as Flamingo's
    // greys are at, none as dark as a black)
    const ramp = kf.filter((p) => p.part === 'shadow strip' && p.kind === 'fill'), flRamp = fl.filter((p) => p.part === 'shadow strip' && p.kind === 'fill');
    const shares = [0, 1, 2, 3, 4, 5, 6].map((i) => 1 - (1 - SHADOW_FLAT.layerAlpha) ** (i + 1));
    check('kingfisher, as painted: the hours laid together keyed in a ramp of seven blues, the outline blue at the shares Flamingo\'s greys are at, none darker than L* 55',
      ramp.length === 7 && ramp.every((p) => !tealish(p.c) && hueOf(p.c) >= 210 && hueOf(p.c) <= 230 && lab(p.c)[0] >= 55) && JSON.stringify(ramp.map((p) => p.c).sort()) === JSON.stringify(shares.map((k) => mix('#ffffff', LAYER, k)).sort())
      && JSON.stringify(flRamp.map((p) => p.c).sort()) === JSON.stringify(shares.map((k) => mix('#ffffff', FL_SHADE.layer, k)).sort()),
      ramp.map((p) => `${p.c} ${lab(p.c)[0].toFixed(0)}`).join(' '));
    check('kingfisher, as painted: the outline blue on the plans, the views and their key; the deep blue drawn and lettered in the views and the key; the slate blue in the views and their key',
      ['shadow plan', 'eye view', 'eye key swatch'].every((d) => some(kf, d, 'line', E)) && ['eye view', 'eye key swatch'].every((d) => some(kf, d, 'line', I) && some(kf, d, 'letters', I))
      && ['eye view', 'eye key swatch'].every((d) => some(kf, d, 'fill', T)));
    // (the shades as the plans, the legend and the chip paint them: the hatches' lines in their inks over white; the
    // hours laid together in the outline blue, a share of it at a time; no grey fill of what stands, nor the teal)
    check('kingfisher, as painted: the shades hatched on white on the plans and in the legend, the neighbours\' in the pale blue and what stands on the site\'s in the slate blue; the chip the slate blue hatch on white; the hours laid together in the outline blue',
      ['shadow plan', 'shadow key swatch'].every((d) => some(kf, d, 'line', NB.ink) && some(kf, d, 'line', OS.ink) && some(kf, d, 'fill', '#ffffff')) && some(kf, 'shadow chip', 'line', OS.ink) && some(kf, 'shadow chip', 'fill', '#ffffff')
      && kf.some((p) => p.part === 'shadow plan' && p.kind === 'fill' && p.raw === LAYER && p.c !== LAYER)
      && !kf.some((p) => p.part.startsWith('shadow ') && p.kind === 'fill' && [SHADOW_FLAT.existing, SHADOW_FLAT.onSite, SHADOW_FLAT.layer].includes(p.raw))
      && !kf.some((p) => TEAL.includes(p.raw) || TEAL.includes(p.c) || tealish(p.raw)),
      kf.filter((p) => ['shadow plan', 'shadow key swatch', 'shadow chip'].includes(p.part)).map((p) => `${p.part} ${p.kind} ${p.raw}`).filter((x, i, a) => a.indexOf(x) === i).join('; '));
    const words = kf.filter((p) => p.kind === 'letters' && WORDS.includes(p.part));
    check('kingfisher, as painted: the pages\' own words in the page\'s black and greys, as in every look, none in the drawing\'s blues', words.length > 0 && words.every((p) => isGrey(p.c))
      && ['shadow strip', 'shadow key words', 'shadow table', 'eye band words', 'eye head words', 'eye key words'].every((d) => some(kf, d, 'letters', black)) && some(kf, 'shadow note', 'letters', '#000000') && some(kf, 'eye note', 'letters', '#000000'),
      words.filter((p) => !isGrey(p.c)).map((p) => `${p.part}: ${p.n} in ${p.c}`).join('; '));
    // (and the rule finds Flamingo's greys: its roofs' near black, its frames' grey, what stands' dark grey, its letters in the page's black)
    const flGreys = greysOf(fl);
    check('flamingo, as painted: its two drawings as they were, in the near black and greys, which the rule asked of Kingfisher finds', some(fl, 'shadow plan', 'line', SHADOW_FLAT.line) && some(fl, 'shadow plan', 'line', '#c9c9c9') && some(fl, 'eye view', 'line', SHADOW_FLAT.line) && some(fl, 'eye view', 'fill', FL_SHADE.onSite)
      && some(fl, 'shadow plan', 'fill', FL_SHADE.existing) && some(fl, 'shadow chip', 'fill', FL_SHADE.onSite)
      && flGreys.some((p) => p.part === 'shadow plan' && p.kind === 'line') && flGreys.some((p) => p.part === 'eye view' && p.kind === 'fill') && flGreys.some((p) => p.part === 'eye view' && p.kind === 'letters')
      && !fl.some((p) => p.c === T || p.raw === E || p.raw === NB.ink || p.raw === OS.ink || TEAL.includes(p.raw)),
      flGreys.slice(0, 6).map((p) => `${p.part} ${p.kind} ${p.c}`).join('; '));
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (failures.length) {
  console.error(`${failures.length} sun eye check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('the sun eye views: every check passed');
