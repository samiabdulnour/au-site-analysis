/**
 * The overlap fixtures (test/fixtures/overlap/<site>.json.gz): the 3D drawings of a site's feasibility deck as their
 * own inputs, captured as each drawAxonometric call was made (render/audit.ts, `scenes`), and what the floors page drew
 * over its town; so the test draws them again from the very same scenes with no bundle, no network and no unit library.
 *
 * Only geometry and inks are kept: the footprints and their heights, the camera and the fit, the trees, the lots, the
 * streets' lines and kerbs, the tiers set in the town as the solids they are. No text: the streets lose their names,
 * the height plane's note is a plain one, the ground's street names (`onGround`) go, and each tier the floors page sets
 * in the town is drawn as its own outline (`insertSvg`) in place of its floors. The coordinates are local metres about
 * the site. And the solar page's small axonometries, each option's tiers as their solids, with the view and the fit.
 *
 * A scene shares most of itself with the deck's other scenes (the town is the same on every page), so the file is a
 * pool of the values met more than once, each written once and referred to by its place (`{"$": n}`), gzipped.
 */
import { gzipSync, gunzipSync } from 'node:zlib';
import type { XY } from '../../src/lib/geo.js';
import { TURN_DEG, ELEV_DEG, drawAxonometric, type AxoScene, type AxoBox } from '../../src/render/axonometric.js';
import { withAudit, DRAWING_ENV, type AuditSink, type AxoRecord, type FloorsRecord, type SolarCapture } from '../../src/render/audit.js';
import { withTemplate, templateFor } from '../../src/render/template.js';
import { floorNoteCuts } from '../../src/render/feasibilitySheet.js';
import { clipFailures, refusedShapes, type Ordered } from '../../src/render/occlusion.js';

export interface FixtureCall { theme: string; env: Record<string, string>; id: string; box: AxoBox; scene: AxoScene }
/** The solar page's small axonometries: each option's tiers as the solids they are, its view and its fit (render/feasibilitySolar.ts, solarStanding). */
export interface Fixture { v: 1; site: string; calls: FixtureCall[]; floors: { theme: string; rec: FloorsRecord }[]; solar?: { theme: string; cap: SolarCapture }[] }

/** A scene with its text taken out (see the module's note). */
export function sanitizeScene(scene: AxoScene): AxoScene {
  const out: AxoScene = { ...scene, roads: scene.roads.map(({ coords, hierarchy }) => ({ coords, hierarchy })) };
  if (out.hob) out.hob = { metres: out.hob.metres, note: 'HEIGHT PLANE ABOVE THE FRAME' };
  delete out.onGround;
  if (out.inserts) out.inserts = out.inserts.map((ins) => ({ ...ins, svg: '' }));
  return out;
}

/**
 * A tier set in the town, drawn plainly where its floors were: each face of its solid, white in a grey line, on the page
 * as the scene's fit puts it. Each face its own path, the farthest first and the top last, so the solid is white
 * through: drawn as one path, a near face and the far face behind it wound opposite ways, so where they overlapped
 * the path was not filled and what stood behind the tier showed through its sides (Lidcombe, Flamingo's floors pages).
 */
export function insertSvg(ins: NonNullable<AxoScene['inserts']>[number], scene: AxoScene): string {
  if (!ins.solid || !scene.fit || scene.camera) return '';
  // (the massing's own camera: off the front normal, turned TURN_DEG, looking ELEV_DEG down; axonometric.ts)
  const TURN = (TURN_DEG * Math.PI) / 180, ELEV = (ELEV_DEG * Math.PI) / 180, n = scene.frontNormal;
  const cam = { x: n.x * Math.cos(TURN) - n.y * Math.sin(TURN), y: n.x * Math.sin(TURN) + n.y * Math.cos(TURN) };
  const d = { x: -cam.x, y: -cam.y }, r = { x: d.y, y: -d.x }, sinE = Math.sin(ELEV), cosE = Math.cos(ELEV), { k, tx, ty } = scene.fit;
  const P = (p: XY, z: number) => `${((p.x * r.x + p.y * r.y) * k + tx).toFixed(2)},${(-((p.x * d.x + p.y * d.y) * sinE + z * cosE) * k + ty).toFixed(2)}`;
  const { rings, z0, z1 } = ins.solid, sides: { far: number; d: string }[] = [];
  for (const rg of rings) rg.forEach((a, i) => { const b = rg[(i + 1) % rg.length]; sides.push({ far: ((a.x + b.x) * d.x + (a.y + b.y) * d.y) / 2, d: `M${P(a, z0)}L${P(b, z0)}L${P(b, z1)}L${P(a, z1)}Z` }); });
  const faces = [...sides.sort((p, q) => q.far - p.far).map((f) => f.d), rings.map((rg) => `M${rg.map((p) => P(p, z1)).join('L')}Z`).join('')];
  const pen = `fill="#ffffff" stroke="#8a8a8a" stroke-width="${(ins.penMm ?? 0.3).toFixed(2)}" stroke-linejoin="round"`;
  return `<g data-exploded-tier="1">${faces.map((f) => `<path d="${f}" ${pen}/>`).join('')}</g>`;
}
const MIN_SHARED = 40;
/** The fixture, its repeated values pooled, as gzipped JSON. */
export function pack(fx: Fixture): Buffer {
  const pool: unknown[] = [], index = new Map<string, number>();
  const share = (x: unknown) => {
    const s = JSON.stringify(x);
    if (s.length < MIN_SHARED) return x;
    let i = index.get(s);
    if (i === undefined) { i = pool.length; pool.push(x); index.set(s, i); }
    return { $: i };
  };
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return share(v.map(walk));
    if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [key, x] of Object.entries(v)) if (x !== undefined) o[key] = walk(x); return share(o); }
    return v;
  };
  const top = walk(fx);
  return gzipSync(JSON.stringify({ pool, top }), { level: 9 });
}
/** The fixture again: every value referred to is a fresh copy where it is used, so a drawing that adds to a list of its scene adds to its own. */
export function unpack(buf: Buffer): Fixture {
  const { pool, top } = JSON.parse(gunzipSync(buf).toString('utf8')) as { pool: unknown[]; top: unknown };
  const isRef = (v: unknown): v is { $: number } => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v as { $?: unknown }).$ === 'number';
  const res = (v: unknown): unknown => {
    if (isRef(v)) return res(pool[v.$]);
    if (Array.isArray(v)) return v.map(res);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([key, x]) => [key, res(x)]));
    return v;
  };
  return res(top) as Fixture;
}

/**
 * A fixture's drawing drawn again as the deck drew it: in its style, in the environment it was drawn in, each tier the
 * floors page set in the town drawn plainly (`insertSvg`), with a check's sink open (or none: `sink` false, as a
 * deck is drawn, and no record). Its SVG, and its record.
 */
export function drawCall(call: FixtureCall, ord?: Ordered[], o: { sink?: boolean } = {}): { svg: string; rec: AxoRecord } {
  const saved = DRAWING_ENV.map((v) => [v, process.env[v]] as const);
  for (const v of DRAWING_ENV) delete process.env[v];
  Object.assign(process.env, call.env);
  try {
    const scene = ord ? { ...call.scene, occlusionOut: ord } : call.scene;
    for (const ins of scene.inserts ?? []) ins.svg = insertSvg(ins, scene);
    const sink: AuditSink = { drawings: [], floors: [] };
    const svg = withTemplate(templateFor('feasibility', call.theme), () => (o.sink === false ? drawAxonometric(scene, call.box, call.id) : withAudit(sink, () => drawAxonometric(scene, call.box, call.id))));
    return { svg, rec: sink.drawings[0] };
  } finally {
    for (const [v, x] of saved) if (x === undefined) delete process.env[v]; else process.env[v] = x;
  }
}
/**
 * The fixture's floors page record over the town a drawing is, if it is one. Given the town's order as drawn again
 * (`ord`, drawCall's), its lines' cuts are made again against it as the floors page makes them (floorNoteCuts), so a
 * check reads the cuts today's code makes; where they lie and where the figures are set is as the page set them.
 */
export function floorsOf(fx: Fixture, call: FixtureCall, ord?: Ordered): FloorsRecord | null {
  const rec = fx.floors.find((f) => f.theme === call.theme && `${f.rec.id}-town` === call.id)?.rec ?? null;
  if (!rec || !ord) return rec;
  const lines = rec.notes.flatMap((nt) => (nt.kind === 'line' ? [nt] : []));
  const failed0 = clipFailures(), refused0 = refusedShapes(), clips = floorNoteCuts(lines, ord, rec);
  return { ...rec, clipFailures: clipFailures() - failed0, refused: refusedShapes() - refused0, notes: rec.notes.map((nt) => { if (nt.kind !== 'line') return nt; const { clip: _was, ...rest } = nt, clip = clips.get(nt.piece); return clip ? { ...rest, clip } : rest; }) };
}
