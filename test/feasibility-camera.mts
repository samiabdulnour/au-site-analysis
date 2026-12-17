/* One camera for a Feasibility booklet's 3D pages, on a made-up town.
 *
 * Z. 2026-12: "is it possible to keep camera on axonometry on the same place through the whole booklet? i dont like
 * building "jumping" as you go through pages"; and, of a massing page and its floors page, "the reason is unification
 * of both results so its narural". The booklet's camera is worked out once (bookCamera) and every 3D page of the town
 * is drawn in it: what stands today, each option's massing, each option's floors. Checked here, in the four styles:
 * one scale, one box and one place for the site on every such page; the scale said at one place in each page's name;
 * the streets' names and the north point at one place; the same trees, cars and people, a floors page leaving off
 * only what its own lettering covers; nothing of a scheme cut by the frame; and the camera's rule at its limits (a
 * small site, a plane far over the town, a stack too tall for the page). Nothing here asks a network.
 *
 *   npx tsx test/feasibility-camera.mts
 */

import { fileURLToPath } from 'node:url';
import { renderFeasibilityDeck, bookCameraOf, massingScene, feasibilityStudy, scaleWords, PAGE_W, PAGE_H, type FeasibilityBundle, type BookCamera } from '../src/render/feasibilitySheet.js';
import { withAudit, type AuditSink, type AuditItem, type AxoRecord } from '../src/render/audit.js';
import { drawAxonometric, type AxoScene } from '../src/render/axonometric.js';
import { withTemplate, templateFor } from '../src/render/template.js';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};
// (the deck with no office's unit library, whatever stands in the working directory, and in each style's own floors
// manner, whatever the shell names; the check of a library sets its own)
process.env.UNIT_LIBRARY = '0';
delete process.env.FEASIBILITY_FLOORS_MANNER;
delete process.env.FEASIBILITY_PLAN_FLOORS;
delete process.env.FEASIBILITY_CAMERA;

type XY = { x: number; y: number };
const LOOKS = ['flamingo', 'kingfisher', 'canary', 'heron'] as const;
const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };

// ---- the town: a lot on a corner, streets on three sides, a grid of buildings round it ----------------------------
const LON = 151.2, LAT = -33.9, mLon = 1 / (111320 * Math.cos((33.9 * Math.PI) / 180)), mLat = 1 / 110574;
const ll = (x: number, y: number) => [LON + x * mLon, LAT + y * mLat];
const lot = (x: number, y: number, w: number, h: number) => [ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)];
interface Made { w?: number; d?: number; zone?: string; heightM?: number; fsr?: number; existing?: boolean }
/** A made-up site `w` by `d` metres under the given controls: a bar's lot (36 by 62 m, 29 m, 2.2:1) where none is said. */
const town = ({ w = 36, d = 62, zone = 'R4', heightM = 29, fsr = 2.2, existing = true }: Made = {}): FeasibilityBundle => {
  const context: object[] = [];
  for (let i = -4; i <= 5; i++) for (let j = -3; j <= 4; j++) {
    const x = i * 52 + 6, y = j * 62 + 6, bw = 26 + (((i * 7 + j * 3) % 5) + 5) % 5 * 2, bd = 30 + (((i + j * 5) % 4) + 4) % 4 * 3;
    // (none on the site, on the streets beside it, or within a setback of it)
    if (x + bw > -18 && x < w + 14 && y + bd > -18 && y < d + 14) continue;
    if (y + bd > -14 && y < -2) continue;
    if (x + bw > -16 && x < -4) continue;
    context.push({ rings: [lot(x, y, bw, bd)], heightM: 6 + ((i * 3 + j * 5 + 40) % 6) * 3.1, known: (i + j) % 5 !== 0, storeys: 2 });
  }
  return {
    address: 'TEST', siteAddress: 'TEST', generatedAt: 't', lotDescription: '—', areaIsCadastral: true, siteAreaSqm: w * d,
    controls: { zoneCode: zone, maxHeightM: heightM, heightUnits: 'm', fsr, heritage: [] },
    siteRing: lot(0, 0, w, d), frontages: ['TEST ST', null, null, null],
    roads: [{ coords: [ll(-240, -8), ll(260, -8)], name: 'TEST STREET', hierarchy: 4 }, { coords: [ll(-10, -200), ll(-10, 260)], name: 'SIDE STREET', hierarchy: 5 }, { coords: [ll(-240, d + 54), ll(260, d + 54)], name: 'BACK LANE', hierarchy: 6 }],
    buildingsSource: 'none', policyAtSite: [], parcels: [],
    existing: existing ? [{ footprintSqm: 240, heightM: 9.2, rings: [lot(8, 10, 16, 15)] }] : [],
    context,
  } as unknown as FeasibilityBundle;
};

// ---- reading a deck -------------------------------------------------------------------------------------------------
type Deck = ReturnType<typeof renderFeasibilityDeck>;
type Scene = { id: string; box: { x: number; y: number; w: number; h: number }; scene: AxoScene };
const draw = (b: FeasibilityBundle, theme: string): { deck: Deck; sink: AuditSink; scenes: Scene[] } => {
  const sink: AuditSink = { drawings: [], floors: [], scenes: [] };
  const deck = withAudit(sink, () => renderFeasibilityDeck(b, meta, { theme }));
  return { deck, sink, scenes: (sink.scenes ?? []) as unknown as Scene[] };
};
/** The 3D drawings of the town: the massings' (what stands, each option) and the floors pages' towns; not the views from the sun, nor the solar page's. */
// (not the cover's picture, the Built form drawing of the town in its own camera: feasibilityCover, formTownPicture)
const townDrawings = (sink: AuditSink): AxoRecord[] => sink.drawings.filter((dr) => !dr.camera && !/^solar-|^sunEye|^feasibility-cover/.test(dr.id));
const isFloors = (dr: { id: string }) => /-x-town$/.test(dr.id);
/** The slides that hold a 3D drawing of the town, and what each is. */
const townSlides = (deck: Deck) => deck.slides.filter((sl) => /_stands_today$|_floors$/.test(sl.id) || /data-axo|data-exploded="1"/.test(sl.figureHtml) && /class="abs maplabel"[^>]*>(?:Indicative massing|Existing buildings on site|Typical floors)/.test(sl.figureHtml));
const nameOf = (h: string): string => /class="abs maplabel"[^>]*>([^<]*)/.exec(h)?.[1] ?? '';
const namesOf = (h: string) => [...h.matchAll(/<text data-(?:exploded|town)-street="1" data-(?:exploded|town)-lying="1" transform="(matrix\([^)]*\))"[^>]*>([^<]*)<\/text>/g)].map((m) => `${m[2]} ${m[1]}`).sort();
const northOf = (h: string) => [/<rect data-(?:exploded|town)-north-plate="1" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(h)?.slice(1).join(' ') ?? 'no plate', /<path data-(?:exploded|town)-north="1" d="([^"]*)"/.exec(h)?.[1] ?? 'no arrow'].join(' | ');
const groundOf = (it: AuditItem): XY | null => ('p' in it && it.p ? it.p : 'c' in it && it.c ? it.c : it.kind === 'fence' || it.kind === 'hedge' ? it.run?.[0] ?? it.blocks?.[0]?.rings?.[0]?.[0] ?? null : null);
const FURNITURE = ['tree', 'person', 'bike', 'vehicle', 'hill', 'fence', 'hedge', 'tuft', 'shrub'];
const furniture = (dr: AxoRecord) => dr.items.filter((it) => FURNITURE.includes(it.kind) && !it.unseen).map((it) => ({ it, at: groundOf(it) })).filter((e): e is { it: AuditItem; at: XY } => !!e.at)
  .map(({ it, at }) => ({ key: `${it.kind}@${at.x.toFixed(2)},${at.y.toFixed(2)}`, kind: it.kind, at, r: it.kind === 'tree' ? it.r : it.kind === 'vehicle' ? 4.5 : 0.6 }));
/** A ground point on a drawing's page, by its record. */
const onPage = (dr: AxoRecord, q: XY, z = 0): [number, number] => [dr.tx + (q.x * dr.r.x + q.y * dr.r.y) * dr.k, dr.ty - ((q.x * dr.d.x + q.y * dr.d.y) * dr.sinE + z * dr.cosE) * dr.k];
const same = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

// ---- the bar's booklet, in the four styles ------------------------------------------------------------------------
const bar = town();
const study = withTemplate(templateFor('feasibility', 'canary'), () => feasibilityStudy(bar));
const sxs = study.ring.map((q) => q.x), sys = study.ring.map((q) => q.y);
const siteMid = { x: (Math.min(...sxs) + Math.max(...sxs)) / 2, y: (Math.min(...sys) + Math.max(...sys)) / 2 };
let barCam: BookCamera | null = null;
for (const theme of LOOKS) {
  const { deck, sink, scenes } = draw(bar, theme), cam = bookCameraOf(bar, theme), drs = townDrawings(sink);
  barCam ??= cam;
  const massings = drs.filter((dr) => !isFloors(dr)), floors = drs.filter(isFloors), d0 = drs[0];
  check(`${theme}: the booklet has what stands, four options and their floors in 3D`, massings.length === 5 && floors.length >= 3, drs.map((dr) => dr.id).join(' '));
  // one camera: the box, the scale, where the scene's origin stands, the angle
  const fitOf = (dr: AxoRecord) => `${dr.box.x},${dr.box.y} ${dr.box.w}x${dr.box.h} k ${dr.k} at ${dr.tx},${dr.ty} d ${dr.d.x.toFixed(6)},${dr.d.y.toFixed(6)} r ${dr.r.x.toFixed(6)},${dr.r.y.toFixed(6)} e ${dr.sinE.toFixed(6)}`;
  check(`${theme}: every 3D page of the town is drawn in one camera`, drs.every((dr) => dr.fitGiven && fitOf(dr) === fitOf(d0)), [...new Set(drs.map((dr) => `${dr.id}: ${fitOf(dr)}`))].slice(0, 4).join(' | '));
  check(`${theme}: and it is the booklet's, worked out before a page is drawn`, same(d0.k, cam.k) && same(d0.tx, cam.tx) && same(d0.ty, cam.ty) && JSON.stringify(d0.box) === JSON.stringify(cam.box) && cam.scale === Math.round(1000 / cam.k),
    `drawn k ${d0.k} at ${d0.tx},${d0.ty}; camera 1:${cam.scale} k ${cam.k} at ${cam.tx},${cam.ty}`);
  check(`${theme}: the camera is the same in every style`, cam.scale === barCam.scale && same(cam.tx, barCam.tx) && same(cam.ty, barCam.ty), `1:${cam.scale} at ${cam.tx},${cam.ty}`);
  // a fixed ground point: the middle of the site's bounds, and a corner of the site (a turn would move it)
  const mids = drs.map((dr) => onPage(dr, siteMid)), corners = drs.map((dr) => onPage(dr, study.ring[0]));
  check(`${theme}: the site's middle stands at one point of every page, at the box's middle across, no lower than 70% down it`, mids.every((v) => same(v[0], mids[0][0], 0.01) && same(v[1], mids[0][1], 0.01)) && same(mids[0][0], 105, 0.01)
    && same(mids[0][0], cam.anchor.x, 0.01) && same(mids[0][1], cam.anchor.y, 0.01) && mids[0][1] <= cam.box.y + 0.7 * cam.box.h + 0.01 && corners.every((v) => same(v[0], corners[0][0], 0.01) && same(v[1], corners[0][1], 0.01)),
    `${mids[0].map((v) => v.toFixed(2)).join(', ')} mm; ${cam.why}`);
  // the scale, said second in every 3D page's name, and no other scale on any of them
  const pages = townSlides(deck), words = scaleWords(cam.scale);
  const named = pages.map((sl) => nameOf(sl.figureHtml));
  check(`${theme}: every 3D page says the one scale, second in its name`, pages.length === drs.length && named.every((n) => new RegExp(`^(?:Indicative massing|Existing buildings on site|Typical floors) · ${words} · `).test(n) && (n.match(/1:\d/g) ?? []).length === 1), named.join(' | '));
  check(`${theme}: a floors page is called exploded after its scale, where a tier is lifted`, pages.filter((sl) => /_floors$/.test(sl.id)).every((sl) => new RegExp(`^Typical floors · ${words} · (?:exploded )?isometric · a sketch, not a design$`).test(nameOf(sl.figureHtml))
    && /· exploded isometric ·/.test(nameOf(sl.figureHtml)) === /data-exploded-lift="1"/.test(sl.figureHtml)), named.filter((n) => /^Typical/.test(n)).join(' | '));
  // the lettering: the streets' names and the north point at one place on every 3D page
  const letters = pages.map((sl) => ({ id: sl.id, names: namesOf(sl.figureHtml), north: northOf(sl.figureHtml) }));
  check(`${theme}: the streets are named at the same places on every 3D page, massings and floors alike`, letters[0].names.length >= 2 && letters.every((l) => l.names.join('|') === letters[0].names.join('|'))
    && letters[0].names.length === (cam.letters?.streets.length ?? -1), letters.map((l) => `${l.id}: ${l.names.map((n) => n.split(' matrix')[0]).join(', ') || 'none'}`).join(' | '));
  check(`${theme}: the north point stands at one place on every 3D page`, !/no plate|no arrow/.test(letters[0].north) && letters.every((l) => l.north === letters[0].north), [...new Set(letters.map((l) => l.north.slice(0, 60)))].join(' || '));
  // the furniture: one town. Nothing kept clear while it is laid out; a page only leaves things off
  const town3 = scenes.filter((sc) => drs.some((dr) => dr.id === sc.id));
  check(`${theme}: no page keeps ground clear while its town is laid out`, town3.length === drs.length && town3.every((sc) => (sc.scene.keepClear ?? []).length === 0 && !sc.scene.laidOutIn), town3.filter((sc) => (sc.scene.keepClear ?? []).length).map((sc) => sc.id).join(' '));
  const held = new Map(drs.map((dr) => [dr.id, furniture(dr)])), keys = (id: string) => new Set(held.get(id)!.map((f) => f.key));
  // (what stands today keeps the trees on the site, which an option clears: off the site, the same town)
  const offSite = (id: string) => [...keys(id)].sort().join(' ');
  const optionPages = massings.filter((dr) => dr.id !== 'standing');
  check(`${theme}: every option's massing page holds the same trees, cars, people and planting at the same places`, held.get(optionPages[0].id)!.length > 20 && optionPages.every((dr) => offSite(dr.id) === offSite(optionPages[0].id)),
    optionPages.map((dr) => `${dr.id} ${keys(dr.id).size}`).join(', '));
  const inSite = (q: XY) => q.x >= Math.min(...sxs) - 0.01 && q.x <= Math.max(...sxs) + 0.01 && q.y >= Math.min(...sys) - 0.01 && q.y <= Math.max(...sys) + 0.01;
  check(`${theme}: the page of what stands holds them too, and no more than what is on the site itself`, [...keys(optionPages[0].id)].every((k) => keys('standing').has(k)) && held.get('standing')!.filter((f) => !keys(optionPages[0].id).has(f.key)).every((f) => inSite(f.at)),
    held.get('standing')!.filter((f) => !keys(optionPages[0].id).has(f.key) && !inSite(f.at)).map((f) => f.key).slice(0, 6).join(' '));
  for (const fl of floors) {
    const own = fl.id.replace(/-x-town$/, ''), mine = keys(fl.id), theirs = held.get(own)!, off = town3.find((sc) => sc.id === fl.id)?.scene.leaveOff ?? [];
    const extra = [...mine].filter((k) => !keys(own).has(k)), lacks = theirs.filter((f) => !mine.has(f.key));
    const covered = (f: { at: XY; r: number }) => off.some((c) => Math.hypot(f.at.x - c.c.x, f.at.y - c.c.y) < c.r + f.r + 1e-6);
    check(`${theme} ${own}: its floors page holds nothing its massing page does not, and lacks only what lies under its own lettering`, extra.length === 0 && lacks.every(covered) && lacks.length < theirs.length / 4,
      `${mine.size} of ${theirs.length}; more: ${extra.slice(0, 4).join(' ') || 'none'}; lacking and not under lettering: ${lacks.filter((f) => !covered(f)).map((f) => f.key).slice(0, 4).join(' ') || 'none'}`);
  }
  // the lettering's ground: where a name or the north point lies, no tree, car or person is drawn, on any page
  const cleared = cam.letters?.clear ?? [], under = (f: { at: XY; r: number }) => cleared.some((c) => Math.hypot(f.at.x - c.c.x, f.at.y - c.c.y) < c.r + f.r - 1e-6);
  const stood = drs.flatMap((dr) => held.get(dr.id)!.filter((f) => ['tree', 'person', 'bike', 'vehicle'].includes(f.kind) && under(f)).map((f) => `${dr.id} ${f.key}`));
  check(`${theme}: no tree, car or person is drawn under a street's name or the north point, on any 3D page`, cleared.length > 0 && stood.length === 0, stood.slice(0, 6).join(' ') || `${cleared.length} places cleared`);
  // nothing cut: the site and the ground round it, each tier of each floors page, its numbers, the names, the north point
  const inBox = (v: number[], pad = 0) => v[0] >= cam.box.x + pad - 1e-6 && v[0] <= cam.box.x + cam.box.w - pad + 1e-6 && v[1] >= cam.box.y + pad - 1e-6 && v[1] <= cam.box.y + cam.box.h - pad + 1e-6;
  const round = [{ x: Math.min(...sxs) - 6, y: Math.min(...sys) - 6 }, { x: Math.max(...sxs) + 6, y: Math.min(...sys) - 6 }, { x: Math.max(...sxs) + 6, y: Math.max(...sys) + 6 }, { x: Math.min(...sxs) - 6, y: Math.max(...sys) + 6 }];
  check(`${theme}: the site and six metres round it lie in the box`, round.every((q) => inBox(onPage(d0, q))), round.map((q) => onPage(d0, q).map((v) => v.toFixed(1)).join(',')).join(' '));
  const tiers = floors.flatMap((fl) => fl.items.filter((it): it is AuditItem & { kind: 'insert'; rings: XY[][]; z0: number; z1: number } => it.kind === 'insert' && !!it.rings && it.z1 != null)
    .flatMap((it) => it.rings.flat().flatMap((q) => [onPage(fl, q, it.z0), onPage(fl, q, it.z1)]).map((v) => ({ id: fl.id, v }))));
  check(`${theme}: every tier of every floors page stands whole in the box`, tiers.length > 0 && tiers.every((e) => inBox(e.v)), tiers.filter((e) => !inBox(e.v)).slice(0, 3).map((e) => `${e.id} ${e.v.map((v) => v.toFixed(1)).join(',')}`).join(' '));
  const badges = pages.flatMap((sl) => [...sl.figureHtml.matchAll(/<g data-exploded-badge="\d+"[^>]*>(?:<path [^>]*\/>)?<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)"/g)].map((m) => ({ id: sl.id, c: [Number(m[1]), Number(m[2])], r: Number(m[3]) })));
  check(`${theme}: every tier's number lies in the box`, badges.length >= floors.length && badges.every((bd) => inBox(bd.c, bd.r)), badges.filter((bd) => !inBox(bd.c, bd.r)).map((bd) => `${bd.id} ${bd.c.join(',')}`).join(' '));
  check(`${theme}: the names and the north point lie in the box`, !!cam.letters && cam.letters.streets.every((st) => inBox([st.box[0], st.box[1]]) && inBox([st.box[2], st.box[3]])) && inBox([cam.letters.north[0], cam.letters.north[1]]) && inBox([cam.letters.north[2], cam.letters.north[3]]),
    JSON.stringify(cam.letters?.north));
  // every other page of the booklet is the page it was: only the 3D pages of the town differ from the deck drawn page by page
  if (theme === 'flamingo' || theme === 'kingfisher') {
    const paged = withEnv('FEASIBILITY_CAMERA', 'page', () => draw(bar, theme));
    const body = (sl: Deck['slides'][number]) => JSON.stringify([sl.figureHtml, sl.textHtml, sl.legend, sl.sources, sl.narrative]);
    const differ = deck.slides.filter((sl, i) => body(sl) !== body(paged.deck.slides[i])).map((sl) => sl.id), town3d = pages.map((sl) => sl.id);
    check(`${theme}: with FEASIBILITY_CAMERA=page each 3D page is fitted to what it shows, as it was, and no other page of the booklet differs`, deck.slides.length === paged.deck.slides.length && differ.length === town3d.length && differ.every((id) => town3d.includes(id))
      && new Set(townDrawings(paged.sink).map((dr) => `${dr.k} ${dr.ty}`)).size > 1 && townSlides(paged.deck).every((sl) => namesOf(sl.figureHtml).length === 0 || /_floors$/.test(sl.id)),
      `differ: ${differ.join(' ')}`);
    // (and one deck drawn twice is the same deck)
    check(`${theme}: one deck drawn twice is the same, to the byte`, draw(bar, theme).deck.html === deck.html);
  }
}

// ---- the camera's rule -----------------------------------------------------------------------------------------------
{
  const cam = barCam!;
  // (the bar: the site and its massings alone would stand at a closer scale; its tallest stack, taken apart, steps the
  // booklet down the ladder until the site need stand no lower than 70% down the box, as Lidcombe's does)
  check('the bar: a tall stack steps the booklet down the ladder, the site no lower than 70% down the box', /rungs? down the ladder/.test(cam.why) && cam.scale <= 750 && cam.anchor.y <= cam.box.y + 0.7 * cam.box.h + 0.01 && Object.keys(cam.lifts).length === 0, cam.why);
  // the same camera with an office's unit library and without: a stack is measured with its tiers uncut
  const FIXTURE = fileURLToPath(new URL('./fixtures/unit-library.json', import.meta.url));
  const lib = withEnv('UNIT_LIBRARY', FIXTURE, () => bookCameraOf(bar, 'canary')), drawnLib = withEnv('UNIT_LIBRARY', FIXTURE, () => draw(bar, 'canary'));
  const libTown = townDrawings(drawnLib.sink);
  check('the camera is the same with a unit library and without, and the library\'s cut tiers stand in the box', lib.scale === cam.scale && same(lib.tx, cam.tx) && same(lib.ty, cam.ty) && JSON.stringify(lib.lifts) === JSON.stringify(cam.lifts)
    && libTown.every((dr) => same(dr.k, cam.k) && same(dr.ty, cam.ty)) && drawnLib.deck.slides.some((sl) => /data-floor-library="1"/.test(sl.figureHtml)), `1:${lib.scale} at ${lib.tx},${lib.ty} against 1:${cam.scale} at ${cam.tx},${cam.ty}`);
  // a small site: closer than the massing page's 80 m of town, by the ladder, the frame showing the site and 14 m round it
  const small = bookCameraOf(town({ w: 20, d: 25, heightM: 12, fsr: 0.9, existing: false }), 'canary');
  check('a small site is drawn closer, by the ladder: the site and 14 m round it across the frame', small.scale < 400 && [200, 250, 300, 350].includes(small.scale) && same(small.anchor.x, 105, 0.01), small.why);
  // a plane far over everything a page stands on the site (a low-density zone under a 60 m plane, a house on it and
  // the same rebuilt): not fitted, the site where its massings put it, and the note says so on every massing page
  const far = town({ zone: 'R2', heightM: 60, fsr: 0.5 }), farCam = bookCameraOf(far, 'canary'), farDeck = draw(far, 'canary');
  const notes = townSlides(farDeck.deck).map((sl) => /<span data-drawing-note[^>]*>((?:(?!<\/span><\/div>).)*)/.exec(sl.figureHtml)?.[1] ?? '');
  check('a height plane far over the massings is past the frame on every page alike, and every page says so, its metre a small m', /past the frame/.test(farCam.why) && farCam.scale <= 500 && notes.length >= 2
    && notes.every((n) => /HEIGHT OF BUILDING PLANE/i.test(n) && /OUT OF FRAME/i.test(n) && /\d<span style="text-transform:none">m<\/span>/.test(n) && !/\dm\b/.test(n)), `${farCam.why} | ${notes.map((n) => n.slice(0, 50)).join(' | ')}`);
  // (and a plane the frame holds is not said to be out of it, on any page)
  check('a height plane the frame holds is noted on no page', townSlides(draw(bar, 'canary').deck).every((sl) => !/data-drawing-note/.test(sl.figureHtml)));
  // a stack too tall for the page at 1:750: the booklet stops at 1:750 for a stack's sake, and that page's lifts are shortened until its stack stands whole
  const tall = town({ heightM: 100, fsr: 8, existing: false }), tallCam = bookCameraOf(tall, 'flamingo'), tallDeck = draw(tall, 'flamingo');
  const tallFloors = townDrawings(tallDeck.sink).filter(isFloors);
  const tops = tallFloors.flatMap((fl) => fl.items.filter((it): it is AuditItem & { kind: 'insert'; rings: XY[][]; z0: number; z1: number } => it.kind === 'insert' && !!it.rings && it.z1 != null).flatMap((it) => it.rings.flat().map((q) => onPage(fl, q, it.z1)[1])));
  check('a stack too tall for the page: the scale no smaller than 1:750 for its sake, its lifts shortened, every tier under the box\'s top', tallCam.scale === 750 && Object.values(tallCam.lifts).length >= 1 && Object.values(tallCam.lifts).every((f) => f > 0 && f < 1)
    && tops.length > 0 && Math.min(...tops) >= tallCam.box.y - 1e-6 && townDrawings(tallDeck.sink).every((dr) => same(dr.k, tallCam.k) && same(dr.ty, tallCam.ty)), `${tallCam.why} | highest ${Math.min(...tops).toFixed(1)} mm`);
  // a tower: a massing that itself needs a smaller scale has it
  const tower = bookCameraOf(town({ heightM: 200, fsr: 14, existing: false }), 'flamingo');
  check('a tower\'s massing takes the scale it needs, past 1:750', tower.scale >= 1000, tower.why);
  // floors drawn flat: no stack to make room for, the massings' pages still in one camera
  const flat = withEnv('FEASIBILITY_PLAN_FLOORS', 'flat', () => ({ cam: bookCameraOf(bar, 'canary'), drs: townDrawings(draw(bar, 'canary').sink) }));
  check('floors drawn flat: the camera is the massings\' alone, and their pages share it', /stacks uncut none/.test(flat.cam.why) && flat.cam.scale < cam.scale && flat.drs.length === 5 && flat.drs.every((dr) => same(dr.k, flat.cam.k) && same(dr.ty, flat.cam.ty)), flat.cam.why);
}

// ---- the engine's one new field ---------------------------------------------------------------------------------------
// planeByFrame is the booklet's alone: without a caller's fit it changes nothing (the report's 3D drawing, the views
// from the sun), and with one the plane is in the frame where its outline falls under the box's top.
withTemplate(templateFor('feasibility', 'canary'), () => {
  const s = feasibilityStudy(bar), scene = massingScene(bar, s, { mono: true }), box = { x: 2, y: 17, w: 206, h: 278 };
  const plain = drawAxonometric({ ...scene }, box, 't'), asked = drawAxonometric({ ...scene, planeByFrame: true }, box, 't');
  check('planeByFrame without a fit changes nothing of a drawing', plain === asked && plain.length > 1000);
  const noted = (ty: number) => { const notes: { text: string; ink: string }[] = []; drawAxonometric({ ...scene, fit: { k: 1.6667, tx: 105, ty }, planeByFrame: true, notesOut: notes }, box, 't'); return notes.map((n) => n.text).join(' '); };
  check('with a fit, the plane is in the frame where its outline falls under the box\'s top, and out of it where it does not', noted(200) === '' && /OUT OF FRAME/.test(noted(70)), `${noted(200) || 'none'} | ${noted(70) || 'none'}`);
});

if (failures.length) { console.error(`feasibility camera: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`feasibility camera: 1:${barCam!.scale}, the site's middle at ${barCam!.anchor.x.toFixed(1)}, ${barCam!.anchor.y.toFixed(1)} mm on every 3D page; all checks pass`);
