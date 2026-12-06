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
 * through the scene. It stands after the shadow compliance; FEASIBILITY_SUN_EYE=0
 * leaves it out and the deck else as it is. Nothing here asks a network.
 *
 *   npx tsx test/feasibility-sun-eye.mts
 */

import { renderFeasibilityDeck, feasibilityStudy, pathsOf, deckOrder, siteLonLat, storeyZ, SOLAR_TOWN, SHADOW_FLAT, TEST_NAME, PAGE_H, siteLineInk, pathLook, pathDash, type FeasibilityBundle, type ComparedId, type PathSun } from '../src/render/feasibilitySheet.js';
import { sunEyeSlide, eyeView, hides, type EyeFace } from '../src/render/feasibilitySunEye.js';
import { solarAnalysisSlide, solarStrips, facadeShare } from '../src/render/feasibilitySolar.js';
import { facadeSun, winterSun, ON_THE_HOUR } from '../src/lib/solarAccess.js';
import type { FeasibilityResult, XY } from '../src/lib/feasibility.js';
import { withTemplate, templateFor, tpl } from '../src/render/template.js';
import { INK } from '../src/render/atlasKit.js';
import { sunBands } from '../src/render/facadeElevation.js';
import { kfLine } from '../src/render/axonometric.js';

// (the deck these checks read: the floors drawn plain, whatever the shell names)
process.env.UNIT_LIBRARY = '0';
process.env.FEASIBILITY_FLOORS_MANNER = 'plain';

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

// ============================================================================================================
// 1. Depth, against a ray cast through a made-up scene
// ============================================================================================================
// A path of two blocks, the low one nearer the sun than the tall one and listed first (as a path's tiers may come:
// the path reshaped to comply has two buildings, and the farther was laid over the nearer); what stands on the site
// in the gap between them and in front of the low one; a neighbour between the sun and the path, and one behind it.
// For each point of the paper the face the drawing shows (the last painted there that the town does not cut, else the
// town) must be the nearest along the line of sight. The order the page drew in before (what stands first, then the
// path's solids as listed, the whole site laid into the town at one depth) fails it; eyeView's order must not.
{
  type Sol = { rings: XY[][]; z0: number; z1: number };
  const block = (x0: number, y0: number, x1: number, y1: number, z1: number, z0 = 0): Sol => ({ rings: [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]], z0, z1 });
  const path = [block(0, 20, 24, 30, 6), block(0, 0, 24, 14, 20)];
  const stands = [block(4, 15, 10, 19, 4), block(14, 33, 20, 37, 4)];
  const town = [block(8, 40, 20, 46, 16), block(-4, -24, 28, -12, 30)];
  const fit = { k: 1, tx: 70, ty: 70 };
  const cams = [{ azimuthDeg: 0, elevationDeg: 30 }, { azimuthDeg: 20, elevationDeg: 22 }, { azimuthDeg: 340, elevationDeg: 35 }, { azimuthDeg: 45, elevationDeg: 18 }];
  type View = ReturnType<typeof eyeView>;
  /** How far along the line of sight a face is met at a point of the paper (null where it is not): the reference, a ray. */
  const hitAt = (f: EyeFace, X: number, Y: number, v: View['v']): number | null => {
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
  /** The points where the drawing shows something farther than the nearest face there; and how often each case was met. */
  const audit = (view: View, order: number[], cut: (fi: number, X: number, Y: number) => boolean) => {
    const rank = new Map(order.map((fi, k) => [fi, k]));
    const bx = view.faces.flatMap((f) => f.paper.flat());
    const x0 = Math.min(...bx.map((q) => q.x)), x1 = Math.max(...bx.map((q) => q.x)), y0 = Math.min(...bx.map((q) => q.y)), y1 = Math.max(...bx.map((q) => q.y));
    let wrong = 0;
    const met = { townOverPath: 0, pathOverTown: 0, pathOverStands: 0, standsOverPath: 0, pathOverPath: 0 };
    const where: string[] = [];
    for (let X = x0 + 0.0137; X < x1; X += 0.23) for (let Y = y0 + 0.0119; Y < y1; Y += 0.23) {
      const hits = view.faces.map((f, i) => ({ i, s: hitAt(f, X, Y, view.v) })).filter((q): q is { i: number; s: number } => q.s !== null);
      if (!hits.length) continue;
      const ts = view.townFaces.map((f) => hitAt(f, X, Y, view.v)).filter((s): s is number => s !== null), tmin = ts.length ? Math.min(...ts) : Infinity;
      const near = hits.reduce((p, q) => (q.s < p.s ? q : p));
      const truth = Math.min(near.s, tmin);
      const shown = hits.filter((q) => !cut(q.i, X, Y)).sort((p, q) => rank.get(q.i)! - rank.get(p.i)!)[0];
      const bad = shown ? shown.s > truth + 1e-3 : tmin > near.s + 1e-3;
      if (bad) { wrong++; if (where.length < 3) where.push(`${X.toFixed(1)},${Y.toFixed(1)}`); }
      const nf = view.faces[near.i];
      if (tmin < near.s - 1e-3 && hits.some((q) => view.faces[q.i].who === 'path')) met.townOverPath++;
      if (nf.who === 'path' && tmin < Infinity && tmin > near.s + 1e-3) met.pathOverTown++;
      if (nf.who === 'path' && hits.some((q) => view.faces[q.i].who === 'stands' && q.s > near.s + 1e-3)) met.pathOverStands++;
      if (nf.who === 'stands' && hits.some((q) => view.faces[q.i].who === 'path' && q.s > near.s + 1e-3)) met.standsOverPath++;
      if (nf.who === 'path' && hits.some((q) => view.faces[q.i].who === 'path' && view.faces[q.i].solid !== nf.solid && q.s > near.s + 1e-3)) met.pathOverPath++;
    }
    return { wrong, met, where };
  };
  for (const cam of cams) {
    const name = `depth, the sun at ${cam.azimuthDeg}°, ${cam.elevationDeg}° up`;
    const view = eyeView(path, stands, town, cam, fit);
    check(`${name}: every face painted once`, view.order.length === view.faces.length && new Set(view.order).size === view.faces.length);
    // eyeView: the faces in its order, each cut where the town faces it lists stand
    const now = audit(view, view.order, (fi, X, Y) => view.town[fi].some((j) => onPaper(view.townFaces[j], X, Y)));
    check(`${name}: what the drawing shows at every point is the nearest face there`, now.wrong === 0, `${now.wrong} points wrong, at ${now.where.join(' ')}`);
    check(`${name}: the scene meets every case (a neighbour over the path, the path over the town behind, the path over what stands and what stands over it, one building of the path over the other)`,
      Object.values(now.met).every((k) => k > 0), JSON.stringify(now.met));
    // the order before: what stands first, then the path's solids as listed (by their foot, the same for both), each
    // solid's walls farther first, then its roof; the whole site at one depth in the town
    const solidOf = (f: EyeFace) => (f.who === 'stands' ? -1000 : 0) + f.solid;
    const before = view.faces.map((f, i) => ({ f, i })).sort((p, q) => solidOf(p.f) - solidOf(q.f) || (p.f.kind === q.f.kind ? q.f.far - p.f.far : p.f.kind === 'roof' ? 1 : -1)).map((q) => q.i);
    const roofs = view.faces.filter((f) => f.kind === 'roof');
    const siteDepth = roofs.reduce((t, f) => t + f.far, 0) / roofs.length;
    const townDepth = (j: number) => view.townFaces.find((g) => g.kind === 'roof' && g.solid === view.townFaces[j].solid)!.far;
    const old = audit(view, before, (_, X, Y) => view.townFaces.some((g, j) => townDepth(j) < siteDepth && onPaper(g, X, Y)));
    check(`${name}: the order the page drew in before fails the same scene`, old.wrong > 0, `${old.wrong} points wrong`);
  }
  // the sun's path behind the building: a point behind the tall block is hidden from a camera at the north, one in front
  // of everything is not, nor one over the low block that the neighbour north of it stands below
  const view = eyeView(path, stands, town, cams[0], fit), all = [...view.faces, ...view.townFaces];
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
  const look = withTemplate(templateFor('feasibility', theme), () => ({ deep: INK.blue.deep, pale: INK.blue.light, bands: sunBands().map((bd) => bd.fill), site: siteLineInk(), kf: !!kfLine(), heron: tpl().id === 'heron' }));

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
  check(t('two paths or more are compared, each in an ink of its own'), tested.length >= 2 && new Set(inkOf.values()).size === tested.length, [...inkOf].join(' '));
  check(t('the path within the controls in the deep blue, in Heron black'), inkOf.get('within_controls') === (look.heron ? '#000000' : look.deep.toLowerCase()), inkOf.get('within_controls'));
  if (look.heron) check(t('Heron\'s paths told apart by the angle of the hatch and the dashes of the line too'), new Set([...lookOf.values()].map((lk) => lk.angle)).size === tested.length && new Set([...lookOf.values()].map((lk) => lk.dash.join())).size === tested.length);
  else check(t('the hatches at 45°, the lines in one dash'), [...lookOf.values()].every((lk) => lk.angle === 45 && lk.dash.join() === '1.7,0.9'));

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
    // (as large as the spread lets them: across it from edge to edge, down it to the foot, under the heading)
    check(t('the grid: the views as large as the spread lets them, edge to edge, under the heading to the foot'), Math.min(...cells.map((c) => c.left)) < 2 && right > 418 && right <= 420 && bottom > PAGE_H - 8 && bottom <= PAGE_H
      && Math.min(...cells.map((c) => c.top)) > 58 && cells[0].w > (wide ? 48 : 100) && cells[0].h > (wide ? 40 / Math.max(1, bands.length - 2) : 48), `${cells[0].w}×${cells[0].h}, right ${right.toFixed(1)}, foot ${bottom.toFixed(1)}`);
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
    const outline = new RegExp(`data-sun-eye-outline="${lead}" d="[^"]+" fill="none" stroke="${inkOf.get(lead)}" stroke-width="0\\.3" stroke-dasharray="${pathDash(lookOf.get(lead)!.dash)}"`, 'i').test(c.svg);
    const others = tested.filter((k) => !bd.paths.includes(k)).filter((k) => c.svg.includes(`-h-${k}"`) || c.svg.includes(`data-sun-eye-outline="${k}"`));
    check(t(`view ${c.band}-${c.name}: its band's path${two ? 's' : ''} hatched in ${two ? 'their inks, line by line' : 'its ink'} over the pale fill, outlined dashed, none solid, no other path`),
      group.length > 0 && group.every((g) => g[1] === bd.key) && hatched && fills.length > 0 && bd.paths.every((k) => !fills.includes(inkOf.get(k)!)) && outline && others.length === 0, others.join(' '));
  }
  check(t('a roof in the one pale fill'), new RegExp(`<g data-sun-eye-path="${bands[0]?.key}">[\\s\\S]*?data-face="roof" d="[^"]+" fill="${look.pale}" fill-rule="evenodd"/>`, 'i').test(cells[0]?.svg ?? ''));

  // ---- what stands on the site darker, where the path does not build; the site's line ----
  {
    const standing = cells.filter((c) => c.svg.includes('<g data-sun-eye-standing="1">'));
    check(t('what stands on the site in the darker grey where the path does not build, in its band\'s views'), standing.length > 0 && standing.every((c) => new RegExp(`data-sun-eye-standing="1"><path data-face="\\w+" d="[^"]+" fill="#[0-9a-f]{6}"(?: fill-rule="evenodd")? stroke="${SHADOW_FLAT.line}"`).test(c.svg) && c.svg.includes(`fill="${SHADOW_FLAT.onSite}"`))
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
    check(t('the town in the views\' light grey, the legend\'s'), cells.every((c) => fills(c.svg).every(grey) && fills(c.svg).some((v) => v[0] >= 0xd0 && v[0] < 0xf8))
      && new RegExp(`fill="${SOLAR_TOWN}"[^>]*/>[\\s\\S]{0,400}Existing neighbouring buildings`).test(h));
  }
  // (the town of an hour the same in every band: drawn once an hour, at one fit, its names its band's)
  check(t('each hour\'s town the same in every band, at one fit'), bands.length < 2 || ['0', '3', '6', 'south'].every((nm) => {
    const towns = cells.filter((c) => c.name === nm).map((c) => c.svg.slice(c.svg.indexOf('>') + 1, c.svg.indexOf('<g data-sun-eye-site=')).replace(/<defs>(?:(?!<\/defs>)[\s\S])*?sun-eye-\d+-\w+-h-[\s\S]*?<\/defs>$/, '').replace(/sun-eye-\d+-\w+/g, 'X'));
    return towns.length === bands.length && towns.every((tw) => tw === towns[0]) && towns[0].length > 1000;
  }));

  // ---- one scale for every view from the sun, stated once; the view from the south at it or at its own, stated too ----
  {
    const scales = /The site · (?:every view at 1:([\d,]+)|the views from the sun at 1:([\d,]+), from the south at 1:([\d,]+))/.exec(h);
    const eye = Number((scales?.[1] ?? scales?.[2] ?? '0').replace(/,/g, '')), southN = Number((scales?.[1] ?? scales?.[3] ?? '0').replace(/,/g, ''));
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
    const dotWant = look.heron ? '#ffffff #1a1a1a' : `${look.bands[4]} #3a3c41`.toLowerCase();
    check(tb('the hours\' dots in the sun\'s colour, in Heron white with the black edge'), dots.length === 7 && dots.every((d) => d === dotWant), `${dots[0]} against ${dotWant}`);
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
    check(tb('the band\'s path drawn in it, in its colours'), new RegExp(`<g data-sun-eye-path="${c.key}">`).test(south) && south.includes(`fill="url(#sun-eye-${c.band}-south-h-${c.key})"`));
  }
  // (the days told apart once for the page, in the legend: the hours written in the suns, as the arc writes them)
  check(t('the sun\'s days told apart in a key of their own, once'), /data-sun-path-key="1"[\s\S]*21 June, the hours 9 am to 3 pm[\s\S]*21 June, to sunrise and sunset[\s\S]*21 March and September[\s\S]*21 December/.test(h) && (h.match(/data-sun-path-key="1"/g) ?? []).length === 1);

  // ---- the heading: the legend, the measure, what the page says; no table of figures beside it ----
  const legend = /data-sun-eye-legend="1"[\s\S]*/.exec(h)?.[0] ?? '';
  check(t('the legend: the neighbours, what stands on the site, a path, the figure in each view, the site and the scale'), /Existing neighbouring buildings/.test(legend) && /Existing structures within the site, where the path does not build/.test(legend)
    && /A path's envelope as the sun sees it, hatched in its colour, outlined dashed: each path a row, named over it/.test(legend) && /In each view, the share of the path's facade in sun at the hour/.test(legend) && /The site · /.test(legend));
  check(t('the figures written in the drawing, not in a table beside it'), !/data-sun-eye-table|<table/.test(h));
  check(t('the measure: windowed walls by area, at the hour and with 2 hours or more as the solar analysis counts it, a blank wall not counted'),
    /data-sun-eye-measure="1"[^>]*>The share of each path's windowed walls, by area, in sun on 21 June at the hour, as its views from the sun show it; and, over its row, the share with 2 hours or more between 9 am and 3 pm, as the solar analysis counts it\. A blank wall, on a boundary or against another part of the building, is not counted\./.test(h));
  {
    const twins = bands.filter((bd) => bd.paths.length > 1);
    check(t('the measure says which paths build the same envelope, drawn once'), twins.every((bd) => new RegExp(`${bd.paths.map((k) => reEsc(TEST_NAME[idOf(k)])).join('[\\s\\S]*')} build the same envelope, drawn once\\.`, 'i').test(h)));
  }
  check(t('what the page says: the path that keeps the most of its facade in sun, and the one that keeps the least'), /data-sun-eye-says="2"[^>]*>(Of the \d+ paths, [^<]+ keeps the most of its facade in sun: 2 hours or more on \d+% of it, 9 am to 3 pm on 21 June\. [^<]+ keeps the least: \d+%\.|Every path keeps 2 hours or more of sun on \d+% of its facade, 9 am to 3 pm on 21 June\.)</.test(h),
    /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(h)?.[1]);
  {
    // (the most and the least the bands' own figures)
    const says = /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(h)?.[1] ?? '';
    const days = bands.map((bd) => bd.day ?? -1), top = Math.max(...days), low = Math.min(...days);
    check(t('what the page says: its figures the bands\''), says.includes(`${pc(top)}`) && (pc(top) === pc(low) || says.includes(`keeps the least: ${pc(low)}.`)), says);
  }
  check(t('the note says that what a path hides from the sun is what it shades, each path a row of its own'), /data-sun-eye-says="1"[^>]*>[^<]*what a path hides from it is what it shades\. Each path has a row of its own/.test(h));
  check(t('the page writes no unit type codes, nor where plans come from'), !/\bUT\d|G1\.\d[A-Z]|T1\.\d[A-Z]|librar|\boffice\b/i.test(h.replace(/<[^>]*>/g, ' ')));
}

// ---- one path compared: named, not "every path" (as the shadow page and the solar analysis name it) ----
{
  const one = order.filter((e) => !e.test || e.p.sc.id === 'standsToday' || e.p.sc.id === 'withinControls');
  const page = withTemplate(templateFor('feasibility', 'flamingo'), () => sunEyeSlide(site, s0, one, 30, 31)).figureHtml;
  const says = /data-sun-eye-says="2"[^>]*>([^<]*)</.exec(page)?.[1] ?? '';
  check('one path compared: the page names it, and says no "every path"', /^Within the controls keeps 2 hours or more of sun on \d+% of its facade, 9 am to 3 pm on 21 June\.$/.test(says) && !/every path/i.test(says), says);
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
  check('…and the note says so', /data-sun-eye-measure="1"[^>]*>[^<]*as the solar analysis counts it\. A blank wall, on a boundary or against another part of the building, is not counted\./.test(eye));
}

if (failures.length) {
  console.error(`${failures.length} sun eye check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('the sun eye views: every check passed');
