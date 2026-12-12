/* The axonometric's trees and people in each deck style (render/axonometric.ts, render/crowns.ts).
 *
 * A crown painted: solid in the middle, clear at its corners, a cloud's edge darker than its fill, a canopy a plain
 * mass with the town's contour round it and its wood showing under it and no form squat, the same picture for the same
 * arguments, a pixel more or less to the radius as asked. Kingfisher draws canopies without shadows on its
 * masterplan's ground and lilac-grey streets, each in its own green, each picture once in the drawing however many
 * trees take it; the painted people, each picture once, and more of them than the plain look, a crowd in the park.
 * Flamingo draws an illustrator's flat town on a cream ground: flat trees in vector (a few plain shapes in its teals,
 * each once in the defs, a trunk's line and a bar on the ground to each, no picture and no shadow), its people and its
 * traffic in line, the cream of its streets with one dark line and a pale orange bar under them; the people in vector
 * at the town's own scale, their hair dark and some of their clothes in a few flat colours; a few trees left in paper;
 * flat shadows.
 * Canary and a white model keep the plain discs and slips; Heron draws a line model, white in black outline.
 * Kingfisher's 3D views are its coloured line model since 2026-12 (axonometric.ts, KF_LINE): its illustrated town,
 * checked here, is KINGFISHER_3D=colour's; its line model's trees are green rings on stems, its streets orange and
 * each vehicle in a line of its own colour (checked at the end).
 * Nothing here asks a network.
 *
 *   npx tsx test/trees.mts
 */

import { crownPicture } from '../src/render/crowns.js';
import { kfStandingKeyLine } from '../src/render/slides.js';
import { drawAxonometric, wallHatchPitch, frameReachM, LINE_FIGURE_SIZE, DUO_GROUND, duoRoof, KF_TREES, KF_TOWN, KF_PLANT, groundClear, hedgeSvg, fenceRuns, keepsLine, FRAME_READS, boxMeets, plantedKey, kfWallTint, shade, type AxoScene } from '../src/render/axonometric.js';
import { withAudit, type AuditSink, type AuditItem, type AxoRecord } from '../src/render/audit.js';
import { scatteredIn } from './overlap/scattered.js';
import { carriageways } from '../src/lib/carriageway.js';
import { withTemplate, templateFor, duoShade } from '../src/render/template.js';
import { massingInks } from '../src/render/atlasKit.js';
import { decodePng } from '../src/lib/png.js';
import type { XY } from '../src/lib/geo.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour's hue, degrees. */
const hue = ([r, g, b]: number[]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const box = (x: number, y: number, w: number, h: number): XY[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

// ---- a crown painted ----

const tones = { edge: '#2f5a3a', dark: '#5f8f63', lit: '#82aa68', high: '#c9dcae' };
for (const kind of ['cloud', 'columnar'] as const) {
  const pic = crownPicture(kind, 1, tones, 0.05, 80);
  const png = decodePng(Buffer.from(pic.uri.replace(/^data:image\/png;base64,/, ''), 'base64'))!;
  check(`${kind}: a PNG`, !!png);
  if (!png) continue;
  const { width: w, height: h, data } = png;
  const px = (x: number, y: number) => { const o = (Math.round(y) * w + Math.round(x)) * 4; return [data[o], data[o + 1], data[o + 2], data[o + 3]]; };
  // where the crown's middle falls in the picture
  const mx = (-pic.x / pic.w) * w, my = (-pic.y / pic.h) * h;
  check(`${kind}: solid in the middle`, px(mx, my)[3] === 255, JSON.stringify(px(mx, my)));
  check(`${kind}: clear at the corners`, px(0, 0)[3] === 0 && px(w - 1, h - 1)[3] === 0);
  // walking right from the middle, the last solid pixel is the outline's, darker than the fill
  let x = Math.round(mx);
  while (x + 1 < w && px(x + 1, my)[3] > 200) x++;
  const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  check(`${kind}: its edge darker than its fill`, lum(px(x, my)) < lum(px(mx, my)) - 20, `${JSON.stringify(px(x, my))} vs ${JSON.stringify(px(mx, my))}`);
  check(`${kind}: about as many pixels to the radius as asked`, Math.abs(w / pic.w - 80) < 1.5, String(w / pic.w));
  check(`${kind}: painted once`, crownPicture(kind, 1, tones, 0.05, 80) === pic);
}

// a canopy: a plain mass in one colour, the town's thin contour round it, its wood showing under it; no form squat
for (let form = 0; form < 6; form++) {
  const t = { edge: '#b06853', dark: '#9fdcc0', lit: '#79d2a9', high: '#4a4e57' };
  const pic = crownPicture('canopy', form, t, 0.02, 80);
  const png = decodePng(Buffer.from(pic.uri.replace(/^data:image\/png;base64,/, ''), 'base64'))!;
  // the solid pixels by colour (where two layers meet, their edge blends the two)
  const count = new Map<string, number>();
  let lx0 = Infinity, lx1 = -Infinity, ly0 = Infinity, ly1 = -Infinity;
  for (let i = 0; i < png.width * png.height; i++) {
    if (png.data[i * 4 + 3] !== 255) continue;
    const c = [0, 1, 2].map((k) => png.data[i * 4 + k].toString(16).padStart(2, '0')).join('');
    count.set(c, (count.get(c) ?? 0) + 1);
    if (c === '9fdcc0') { const x = i % png.width, y = Math.floor(i / png.width); lx0 = Math.min(lx0, x); lx1 = Math.max(lx1, x); ly0 = Math.min(ly0, y); ly1 = Math.max(ly1, y); }
  }
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]), solid = top.reduce((k, [, v]) => k + v, 0);
  check(`canopy ${form}: one plain colour, most of it`, top[0]?.[0] === '9fdcc0' && top[0][1] > 0.6 * solid, top.slice(0, 3).map(([c, k]) => `${c}:${k}`).join(' '));
  // (a cypress's or a conifer's wood only the stub of its short trunk)
  check(`canopy ${form}: the contour round it and its wood under it`, (count.get('4a4e57') ?? 0) > 30 && (count.get('b06853') ?? 0) > (form >= 4 ? 5 : 30), `${count.get('4a4e57')} ${count.get('b06853')}`);
  check(`canopy ${form}: not squat, as tall as it is wide or near`, ly1 - ly0 >= 0.88 * (lx1 - lx0), `${lx1 - lx0} × ${ly1 - ly0} px`);
}

// ---- in each style ----

// a site, two houses, a street and a park, forty trees
const scene = (mono = false): AxoScene => ({
  ring: box(-15, -20, 30, 40), frontNormal: { x: 0, y: -1 }, reach: 120,
  built: [{ rings: [box(-12, -17, 24, 34)], z0: 0, z1: 15, fill: '#d8d0f0', edge: '#1c1c1c', edgeW: 0.2 }],
  neighbours: [{ rings: [box(30, -20, 15, 15)], heightM: 7, fill: '#e8a07a' }, { rings: [box(-50, 10, 15, 15)], heightM: 9, fill: '#e8a07a' }],
  roads: [{ coords: [{ x: -120, y: -30 }, { x: 120, y: -30 }], hierarchy: 4, name: 'A STREET' }], kerbs: [],
  lots: [{ rings: [box(20, 20, 60, 50)], park: true }],
  trees: Array.from({ length: 40 }, (_, i) => ({ p: { x: -80 + (i % 10) * 17, y: 40 + Math.floor(i / 10) * 14 }, r: 1.2 + (i % 6) })),
  inks: { site: '#d43d33', future: '#ffffff', futureEdge: '#888888', envelope: '#333333', kerb: '#99aaaa' },
  mono,
});
/** The people the illustrated look draws, on their feet and on bicycles: placed pictures each. */
const people = (svg: string) => (svg.match(/<use href="#axo-tr-[pr]\d+"/g) ?? []).length;
const withEnv = <T,>(name: string, value: string | undefined, run: () => T): T => {
  const was = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return run(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
};
const drawLine = (style: string, mono = false) => withTemplate(templateFor('slides', style), () => ({ svg: drawAxonometric(scene(mono), { x: 0, y: 0, w: 400, h: 280 }, 'tr'), M: massingInks() }));
// (Kingfisher's illustrated town is KINGFISHER_3D=colour's now)
const draw = (style: string, mono = false) => withEnv('KINGFISHER_3D', 'colour', () => drawLine(style, mono));

/** The opaque pixels of each picture a pattern finds in a drawing: for reading what a painted figure is inked in. */
const picturesOf = (svg: string, re: RegExp) => [...svg.matchAll(re)].map((m) => decodePng(Buffer.from(m[1], 'base64'))!);
for (const style of ['flamingo', 'kingfisher']) {
  const { svg, M } = draw(style);
  const flat = style === 'flamingo';
  const pictures = svg.match(/<image id="axo-tr-t\d+" href="data:image\/png/g) ?? [];
  const placed = svg.match(/<use href="#axo-tr-t\d+"/g) ?? [];
  if (flat) {
    // Flamingo's trees: flat shapes in vector, each form in each teal once in the defs and placed at every tree
    // (a few are left in paper: the streets' cream with the figures' line round the crown, so `data-paper`)
    const all = [...svg.matchAll(/<g id="(axo-tr-f\d+)" data-flat-crown="(\w+)"( data-paper)?>(?:<path d="[^"]+" fill="none" stroke="#[0-9a-f]{6}" stroke-width="[\d.]+" stroke-linejoin="round"\/>)?<path d="[^"]+" fill="(#[0-9a-f]{6})"\/>/g)];
    const stamps = all.filter((m) => !m[3]).map((m) => [m[0], m[1], m[2], m[4]]), papers = all.filter((m) => m[3]);
    check('flamingo: a tree left in paper is the streets\' cream in the figures\' line', papers.every((m) => m[4] === '#fcf9ee' && m[0].includes('stroke="#23262c"')) && papers.length <= all.length / 2, `${papers.length} of ${all.length}`);
    const used = svg.match(/<use href="#axo-tr-f\d+"/g) ?? [];
    check('flamingo: every tree a placed flat crown', used.length === 40 && placed.length === 0 && pictures.length === 0, `${used.length} flat, ${placed.length} painted`);
    check('flamingo: each form once in the defs, fewer than the trees', stamps.length >= 4 && all.length < used.length && new Set(all.map((m) => m[1])).size === all.length, `${all.length} stamps`);
    check('flamingo: several forms among them', new Set(stamps.map((m) => m[2])).size >= 4, [...new Set(stamps.map((m) => m[2]))].join(' '));
    check('flamingo: in its teals, flat: no outline round a crown', stamps.every((m) => ['#167d7f', '#0b5f66', '#5fa59a'].includes(m[3])) && !/data-flat-crown="\w+"><path d="[^"]+" fill="#[0-9a-f]{6}" stroke=/.test(svg), [...new Set(stamps.map((m) => m[3]))].join(' '));
    // a bar on the ground at each tree's foot and a trunk's line up into its crown; a bush sits on the ground with neither
    const bars = (svg.match(/<rect data-tree-bar /g) ?? []).length, bushes = (svg.match(/data-flat-crown="bush"/g) ?? []).length;
    const trunks = (svg.match(/<\/?rect data-tree-bar [^>]*\/><line /g) ?? []).length;
    check('flamingo: a bar at each tree\'s foot and its trunk\'s line', bars === trunks && bars >= 40 - 12 && bars <= 40 && (bushes > 0 || bars === 40), `${bars} bars, ${trunks} trunks`);
  } else {
    check(`${style}: every tree a placed crown`, placed.length === 40, String(placed.length));
    check(`${style}: each crown's picture once, fewer than the trees`, pictures.length >= 2 && pictures.length < placed.length && new Set(pictures).size === pictures.length, `${pictures.length} pictures`);
  }
  check(`${style}: no plain discs left`, !svg.includes(`fill="${M.treeLight}"`));
  if (style === 'kingfisher') check('kingfisher: its streets\' centre line a ruled dashed line', svg.includes('stroke-dasharray="1.4,1.1"') && !svg.includes('data-road-dashes'));
  if (style === 'kingfisher') check('kingfisher: the masterplan\'s ground and lilac-grey streets', svg.includes('fill="#f1f2e8"') && svg.includes('fill="#d9d7dc"') && svg.includes('stroke="#c4c1c6"'));
  // Kingfisher's vehicles have bodies and wheels (a wheel and its hub to each); Flamingo's are the same drawn vehicles
  // in line alone: every part white in the one dark line, the wheels in outline, a pale patch on the road under each
  const vehicles = (svg.match(/data-vehicle="/g) ?? []).length, wheels = (svg.match(/fill="#363940"/g) ?? []).length;
  if (flat) {
    const parts = [...svg.matchAll(/<g data-vehicle="\w+">(.*?)<\/g>/g)].map((m) => m[1]);
    const fills = new Set(parts.flatMap((p2) => [...p2.matchAll(/fill="(#[0-9a-f]{6}|none)"/g)].map((m) => m[1])));
    const strokes = new Set(parts.flatMap((p2) => [...p2.matchAll(/stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1])));
    check('flamingo: its vehicles in line alone, the cream of its streets in one dark line', vehicles > 0 && wheels === 0 && [...fills].every((f) => ['#fcf9ee', '#f9dfae', 'none'].includes(f)) && strokes.size === 1 && strokes.has('#23262c'), `${vehicles} vehicles; fills ${[...fills].join(' ')}; strokes ${[...strokes].join(' ')}`);
    // the bars under its trees on the paper and the buildings' shadows in the same pale orange; none of the soft blue shadow
    check('flamingo: flat shadows, the pale orange of the bars', /<g data-cast-shadows opacity="0\.7" fill="#f9dfae">/.test(svg) && /<rect data-tree-bar [^>]*fill="#f9dfae"\/>/.test(svg));
    // the line down each street: short dashes drawn in outline and laid on the road (four corners each), in the streets'
    // cream with the figures' line, where the other styles rule a dashed line
    // (yellow on its coloured road since 2026-12; in the streets' cream on the plain ground, FLAMINGO_GROUND=plain)
    const slipsOf = (h: string, fill: string) => (new RegExp(`<path data-road-dashes d="([^"]+)" fill="${fill}" stroke="#23262c" stroke-width="0\\.05" stroke-linejoin="round"\\/>`).exec(h)?.[1] ?? '').split('Z').filter(Boolean);
    const slips = slipsOf(svg, '#f6c544'), plainSlips = slipsOf(withEnv('FLAMINGO_GROUND', 'plain', () => draw(style).svg), '#fcf9ee');
    check('flamingo: the streets\' centre line as outlined dashes laid on the road', [slips, plainSlips].every((sl) => sl.length >= 20 && sl.every((d) => d.split('L').length === 4)) && !svg.includes('stroke-dasharray="1.4,1.1"'), `${slips.length}, ${plainSlips.length} dashes`);
    check('flamingo: a cream ground, its streets a shade lighter', svg.includes('fill="#f9f5e4"') && svg.includes('fill="#fcf9ee"') && M.ground === '#f9f5e4' && M.road === '#fcf9ee');
    check('flamingo: a pale patch on the road under each vehicle', (svg.match(/data-vehicle-patch/g) ?? []).length === vehicles);
  } else check(`${style}: vehicles on wheels, two or more each`, vehicles > 0 && wheels >= 2 * vehicles, `${vehicles} vehicles, ${wheels} wheels`);
  // every crown in the style's own green: its commonest solid colour of the hue of massingInks().tree
  // (Kingfisher's soft yellow-green, for about one tree in five, as well)
  const wants = [hue(rgbOf(M.tree)), ...(style === 'kingfisher' ? [hue(rgbOf('#bccd84'))] : [])], off: string[] = [];
  for (const m of svg.matchAll(/<image id="axo-tr-t\d+" href="data:image\/png;base64,([^"]+)"/g)) {
    const png = decodePng(Buffer.from(m[1], 'base64'))!, count = new Map<string, number>();
    for (let i = 0; i < png.width * png.height; i++) if (png.data[i * 4 + 3] === 255) { const c = `${png.data[i * 4]},${png.data[i * 4 + 1]},${png.data[i * 4 + 2]}`; count.set(c, (count.get(c) ?? 0) + 1); }
    const got = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    if (!wants.some((want) => Math.abs(hue(got) - want) <= 10)) off.push(JSON.stringify(got));
  }
  check(`${style}: every crown in the style's own green (${M.tree}${style === 'kingfisher' ? ', or its yellow-green' : ''})`, off.length === 0, off.slice(0, 3).join(' '));
  const shadows = (svg.match(/<image data-shadows href="data:image\/png/g) ?? []).length;
  check(`${style}: no shadows under the ${flat ? 'flat trees' : 'canopies'}`, shadows === 0, String(shadows));
  const riders = (svg.match(/<use href="#axo-tr-r\d+"/g) ?? []).length;
  check(`${style}: the cyclists drawn as the people are, on their bicycles`, riders > 0 && !svg.includes('stroke-width="0.21" stroke-linecap="round"'), `${riders} riders`);
  if (flat) {
    // Flamingo's people in line alone and in vector: each figure once in the defs, in the cream of its streets with the
    // one dark line and a pale patch under it, no colour and no picture; placed well over life size (1.7 times)
    const figs = [...svg.matchAll(/<g id="(axo-tr-[pr]\d+)" data-line-figure="(person|rider)">(.*?)<\/g>/g)];
    const inks = new Set(figs.flatMap((m) => [...m[3].matchAll(/(?:fill|stroke)="(#[0-9a-f]{6}|none)"/g)].map((x) => x[1])));
    check('flamingo: its people in line alone, each figure once, in vector', people(svg) >= 20 && figs.filter((m) => m[2] === 'person').length >= 3 && figs.some((m) => m[2] === 'rider') && new Set(figs.map((m) => m[1])).size === figs.length && !/<image id="axo-tr-[pr]\d+"/.test(svg), `${people(svg)} people, ${figs.length} figures`);
    // in line: the streets' cream, the dark line (and the hair, filled with it), the pale bar; and the few flat colours
    // some of the clothes take, more than one of them among the people drawn
    const ACCENTS = ['#f6c544', '#ea8a3c', '#b3cdea', '#4a9d9c'];
    check('flamingo: its people in the streets\' cream and one dark line, some clothes in a few flat colours', [...inks].every((c) => ['#fcf9ee', '#23262c', '#f9dfae', 'none', ...ACCENTS].includes(c)) && ACCENTS.filter((c) => inks.has(c)).length >= 2 && inks.has('#fcf9ee'), [...inks].join(' '));
    const sizes = new Set([...svg.matchAll(/<use href="#axo-tr-[pr]\d+" transform="translate\([^)]+\) scale\((-?[\d.]+),([\d.]+)\)"/g)].map((m) => `${Math.abs(Number(m[1]))},${m[2]}`));
    // a sleeve is joined to the body at the shoulder: filled without a line of its own, the line round it an open one
    // (from the shoulder's top down the outside, round the cuff, up the inside to the armpit), so none crosses the shoulder
    const joinedSleeves = figs.filter((m) => m[2] === 'person').every((m) => /<path d="M[^"]+Z" fill="#[0-9a-f]{6}"\/><path d="M[^"Z]+" fill="none" stroke="#23262c"/.test(m[3]));
    check('flamingo: its people\'s sleeves joined to the body at the shoulder', joinedSleeves);
    check('flamingo: its people at the town\'s own scale', sizes.size === 1 && sizes.has(`${LINE_FIGURE_SIZE},${LINE_FIGURE_SIZE}`) && LINE_FIGURE_SIZE === 1, [...sizes].join(' '));
    // at that scale the line round each part is 0.04 m in the scene, so a figure a millimetre tall on paper still reads
    const pens = new Set(figs.flatMap((m) => [...m[3].matchAll(/stroke-width="([\d.]+)"/g)].map((x) => Number(x[1]))));
    check('flamingo: the figures\' line 0.04 m, the spokes finer', pens.has(0.04) && [...pens].every((w) => w <= 0.05), [...pens].join(' '));
  } else {
    const faces = svg.match(/<image id="axo-tr-p\d+" href="data:image\/png/g) ?? [];
    check(`${style}: the painted people, each picture once`, people(svg) >= 20 && faces.length >= 3 && new Set(faces).size === faces.length, `${people(svg)} people, ${faces.length} pictures`);
    // they keep their bright clothes: a good share of each picture is in colour
    const figures = picturesOf(svg, /<image id="axo-tr-[pr]\d+" href="data:image\/png;base64,([^"]+)"/g);
    let vivid = 0, opaque = 0;
    for (const png of figures) for (let i = 0; i < png.width * png.height; i++) {
      if (png.data[i * 4 + 3] !== 255) continue;
      const c = [png.data[i * 4], png.data[i * 4 + 1], png.data[i * 4 + 2]];
      opaque++;
      if (Math.max(...c) - Math.min(...c) > 60) vivid++;
    }
    check(`${style}: its people in their colours`, vivid > opaque * 0.1, `${vivid} coloured of ${opaque} pixels`);
  }
  // (a picture's base64 can spell NaN, so the pictures are left out of the search)
  const drawn = svg.replace(/data:image\/png;base64,[^"]+/g, '');
  check(`${style}: no NaN`, !drawn.includes('NaN'), drawn.slice(Math.max(0, drawn.indexOf('NaN') - 200), drawn.indexOf('NaN') + 50));
}
// No one on foot stands on a carriageway. A street drawn as two lines side by side (each way its own, 6 m apart) is
// one wide surface: a walker put 1.6 m past the kerb her own line's class gives would stand on the other line's
// lane. Each is put past the kerb as it is drawn, so every person's feet (where their picture is placed) are off the
// surface the drawing fills as road.
{
  const two: AxoScene = { ...scene(), roads: [scene().roads[0], { coords: [{ x: -120, y: -24 }, { x: 120, y: -24 }], hierarchy: 4, name: 'A STREET' }] };
  for (const style of ['flamingo', 'kingfisher']) {
    // (Flamingo's road is coloured since 2026-12, DUO_GROUND.road; the style's own road ink otherwise)
    const { out, road } = withEnv('KINGFISHER_3D', 'colour', () => withTemplate(templateFor('slides', style), () => ({ out: drawAxonometric(two, { x: 0, y: 0, w: 400, h: 280 }, 'tr'), road: style === 'flamingo' ? DUO_GROUND.road : massingInks().road })));
    const surface = new RegExp(`<path d="([^"]+)" fill="${road}" fill-rule="evenodd"`).exec(out);
    const rings = (surface?.[1] ?? '').split('Z').filter(Boolean).map((part) => part.replace(/^M/, '').split('L').map((q) => q.split(',').map(Number)));
    const inside = (x: number, y: number) => rings.reduce((k, rg) => {
      let c = false;
      for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > y) !== (rg[j][1] > y) && x < ((rg[j][0] - rg[i][0]) * (y - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) c = !c;
      return k + (c ? 1 : 0);
    }, 0) % 2 === 1;
    const feet = [...out.matchAll(/<use href="#axo-tr-p\d+" transform="translate\(([-\d.]+),([-\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const onIt = feet.filter(([x, y]) => inside(x, y)).length;
    check(`${style}: no one on foot stands on a carriageway`, rings.length >= 1 && feet.length >= 10 && onIt === 0, `${onIt} of ${feet.length} on the road, ${rings.length} rings`);
    // the cyclists do ride on it
    const riding = [...out.matchAll(/<use href="#axo-tr-r\d+" transform="translate\(([-\d.]+),([-\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    check(`${style}: the cyclists ride on it`, riding.length >= 1 && riding.every(([x, y]) => inside(x, y)), `${riding.filter(([x, y]) => inside(x, y)).length} of ${riding.length}`);
  }
}
// Z. 2026-12, with a picture of a town drawn in many colours: "is it possible to keep flamengo more colourfull? maybe
// use 2 colour shading or something". Flamingo's buildings in two colours: the wall turned to the light in the
// building's own, the wall turned from it in a deeper second colour (its hue turned toward violet), its roof a paler cut.
// FLAMINGO_3D=flat keeps the one colour shaded as before.
{
  const flamingoAt = (w: number, h: number, sc: AxoScene = scene()) => withTemplate(templateFor('slides', 'flamingo'), () => drawAxonometric(sc, { x: 0, y: 0, w, h }, 'tr'));
  const svg = flamingoAt(120, 84), face = (h: string, fill: string, edge: string) => new RegExp(`<path d="[^"]+" fill="${fill}" stroke="${edge}" stroke-width="[\\d.]+" stroke-linejoin="round"/>`).test(h);
  const second = duoShade('#d8d0f0'), nbSecond = duoShade('#e8a07a');
  check('flamingo two colours: the second colour a deeper cut of the first, its hue turned, not grey or black', second !== '#d8d0f0' && /^#[0-9a-f]{6}$/.test(second) && second !== '#000000'
    && parseInt(second.slice(1, 3), 16) < 0xd8 && parseInt(second.slice(5, 7), 16) > parseInt(second.slice(3, 5), 16), second);
  check('flamingo two colours: what is built, a wall in its colour and a wall in its second, its roof a paler cut', face(svg, '#d8d0f0', '#1c1c1c') && face(svg, second, '#1c1c1c')
    && new RegExp(`fill="${duoRoof('#d8d0f0')}" fill-rule="evenodd" stroke="#1c1c1c"`).test(svg), second);
  check('flamingo two colours: a neighbour too, in a fine dark line', face(svg, '#e8a07a', '#23262c') && face(svg, nbSecond, '#23262c') && new RegExp(`fill="${duoRoof('#e8a07a')}" fill-rule="evenodd" stroke="#23262c" stroke-width="0\\.09"`).test(svg), nbSecond);
  const flat = withEnv('FLAMINGO_3D', 'flat', () => flamingoAt(120, 84));
  check('flamingo two colours: FLAMINGO_3D=flat keeps the one colour, and the plain ground', !flat.includes(`fill="${second}"`) && !flat.includes('data-busy-ground') && !flat.includes(`fill="${DUO_GROUND.road}"`));
  // Z. 2026-12: "the ground looks very flat. is it possible to add there some context so it looks more busy? leaves,
  // hills, fences,"; "roads should have some colurs maybe"; then "this is maybe too bussy … just couple plants and
  // hills"; "maybe some animals too … like birds and squrels and cats", "but very moderate". The road a soft blue in
  // a deeper kerb on a sand footpath, its centre line yellow; on the open ground a few tufts of grass, low hills and
  // bushes; in a close view the lots' fences and a few cats, squirrels and birds, a little flock in the sky.
  check('flamingo ground: the road coloured, its kerb deeper, laid on a sand footpath', new RegExp(`fill="${DUO_GROUND.road}" fill-rule="evenodd" stroke="${DUO_GROUND.kerb}"`).test(svg)
    && new RegExp(`<path data-footpaths d="[^"]+" fill="none" stroke="${DUO_GROUND.footpath}"`).test(svg) && svg.indexOf('data-footpaths') < svg.indexOf(`fill="${DUO_GROUND.road}"`));
  const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
  const hills = count(svg, /<path data-hill /g), bushes = count(svg, /<path data-bush /g);
  check('flamingo ground: a few tufts, hills and bushes on the open ground', /<path data-tufts d="[^"]+"/.test(svg) && hills >= 1 && bushes >= 1, `${hills} hills, ${bushes} bushes`);
  // (a couple, not a covered ground: fewer than one hill or bush to every 300 mm² of the drawing, in a small frame and a large)
  const big = flamingoAt(400, 280), bigN = count(big, /<path data-(?:hill|bush) /g);
  check('flamingo ground: moderate, no more than one hill or bush to 300 mm² of the drawing', (hills + bushes) / (120 * 84) < 1 / 300 && bigN / (400 * 280) < 1 / 300, `${hills + bushes} in 120 × 84, ${bigN} in 400 × 280`);
  // nothing on the site or on the road: each hill's foot and each animal's off the site's ring and the road's surface, as drawn
  const ringsOf = (d: string) => d.split('Z').filter(Boolean).map((part) => part.replace(/^M/, '').split('L').map((q) => q.split(',').map(Number)));
  const within = (rings: number[][][], x: number, y: number) => rings.reduce((k, rg) => {
    let c = false;
    for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i][1] > y) !== (rg[j][1] > y) && x < ((rg[j][0] - rg[i][0]) * (y - rg[i][1])) / (rg[j][1] - rg[i][1]) + rg[i][0]) c = !c;
    return k + (c ? 1 : 0);
  }, 0) % 2 === 1;
  const roadRings = ringsOf(new RegExp(`<path d="([^"]+)" fill="${DUO_GROUND.road}" fill-rule="evenodd"`).exec(big)?.[1] ?? ''), siteRings = ringsOf(/<path data-site d="([^"]+)"/.exec(big)?.[1] ?? /<path d="([^"]+)" fill="#d43d33" fill-opacity/.exec(big)?.[1] ?? '');
  const hillFeet = [...big.matchAll(/<path data-(?:hill|bush) d="M([-\d.]+),([-\d.]+)C[-\d.]+,[-\d.]+ [-\d.]+,[-\d.]+ ([-\d.]+),[-\d.]+/g)].map((m) => [(Number(m[1]) + Number(m[3])) / 2, Number(m[2])]);
  const animalFeet = [...big.matchAll(/<g data-animal="(\w+)" transform="translate\(([-\d.]+),([-\d.]+)\)/g)].map((m) => [Number(m[2]), Number(m[3])]);
  const astray = [...hillFeet, ...animalFeet].filter(([x, y]) => within(roadRings, x, y) || within(siteRings, x, y));
  check('flamingo ground: nothing on the site or on the road', roadRings.length >= 1 && siteRings.length >= 1 && hillFeet.length > 10 && animalFeet.length > 3 && astray.length === 0, `${astray.length} of ${hillFeet.length + animalFeet.length}; ${roadRings.length} road, ${siteRings.length} site rings`);
  const kinds = new Set([...big.matchAll(/<g data-animal="(\w+)"/g)].map((m) => m[1]));
  check('flamingo ground: in a close view the lots\' fences, and cats, squirrels and birds, a few birds in the sky', /<path data-fences d="[^"]+"/.test(svg) && ['cat', 'squirrel', 'bird'].every((k) => kinds.has(k)) && /<path data-birds d="[^"]+"/.test(big), [...kinds].join(' '));
  const far = flamingoAt(60, 42);
  check('flamingo ground: in a view from further, no fence and no animal, the hills and the road\'s colours still', !far.includes('data-fences') && !far.includes('data-animal') && !far.includes('data-birds')
    && far.includes('data-busy-ground') && far.includes(`fill="${DUO_GROUND.road}"`));
  check('flamingo ground: very moderate, a handful of animals in a close view', animalFeet.length <= 400 * 280 * 0.0005 && count(svg, /<g data-animal=/g) <= 120 * 84 * 0.0006, `${animalFeet.length} in 400 × 280, ${count(svg, /<g data-animal=/g)} in 120 × 84`);
  const plain = withEnv('FLAMINGO_GROUND', 'plain', () => flamingoAt(120, 84));
  check('flamingo ground: FLAMINGO_GROUND=plain keeps the plain ground, its two colours still', !plain.includes('data-busy-ground') && !plain.includes('data-footpaths') && !plain.includes(`fill="${DUO_GROUND.road}"`) && plain.includes(`fill="${second}"`));
  const others = ['kingfisher', 'canary', 'heron'].map((style) => withEnv('KINGFISHER_3D', 'colour', () => withTemplate(templateFor('slides', style), () => drawAxonometric(scene(), { x: 0, y: 0, w: 120, h: 84 }, 'tr'))));
  check('flamingo ground: Flamingo\'s alone, in no other style', others.every((h) => !h.includes('data-busy-ground') && !h.includes('data-footpaths') && !h.includes(`fill="${second}"`)));
}
// more people than the plain look's footpaths hold: some walking in twos, and groups in the park
{
  const crowd = people(draw('kingfisher').svg), plain = (draw('heron').svg.match(/r="0.3" fill=/g) ?? []).length;
  check('kingfisher: a crowd, more people than the plain look draws', crowd > plain * 1.5, `${crowd} vs ${plain}`);
  // Flamingo's people are at the town's scale too, and as many
  const fl = people(draw('flamingo').svg);
  check('flamingo: a crowd as Kingfisher\'s, at the town\'s scale', fl > plain * 1.5 && Math.abs(fl - crowd) <= crowd * 0.25, `${fl} vs ${crowd}`);
}
for (const [style, mono] of [['canary', false], ['flamingo', true]] as const) {
  const { svg } = draw(style, mono);
  check(`${style}${mono ? ' white model' : ''}: plain discs, no crown pictures`, !svg.includes('<image id="axo-tr-t') && /<circle cx="[^"]+" cy="[^"]+" r="[^"]+" fill=/.test(svg));
}
// Heron's line model, after an architect's axonometric: no shade on a face, every volume white in a black outline,
// the trees white canopies in their contour (pictures, as Kingfisher's), the lawns dotted, what is built in the
// heaviest line
{
  // (its callers give every neighbour white, or a light tone by its storeys: here white, so a shaded face would show)
  // (and a lot that is no park beside the scene's park, so a garden is drawn as well as a lawn)
  const white: AxoScene = { ...scene(), neighbours: scene().neighbours.map((nb) => ({ ...nb, fill: '#ffffff' })), lots: [...scene().lots, { rings: [box(-70, 0, 30, 30)], park: false }] };
  const svg = withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(white, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  // Its buildings' outlines are sized on paper, millimetres whatever the drawing's scale: a width in the drawing times
  // its scale is the width on paper. The neighbours' 0.2 mm, what is built 0.3 mm in a 0.55 mm outline, its storeys 0.08.
  const scaleOf = (s: string) => Number(/scale\(([\d.]+)\)/.exec(s)![1]);
  const onPaper = (s: string, w: string) => Math.round(Number(w) * scaleOf(s) * 100) / 100;
  const faces = [...svg.matchAll(/<path d="M[^"]+Z" fill="(#[0-9a-f]{6})"[^>]*stroke="(#1a1a1a)" stroke-width="([\d.]+)" stroke-linejoin="round"\/>/g)].filter((m) => onPaper(svg, m[3]) === 0.2);
  check('heron line model: the neighbours white in a black outline, flat, 0.2 mm on paper', faces.length > 0 && faces.every((m) => m[1] === '#ffffff') && !svg.includes('@@pw'), `${faces.length} faces, ${[...new Set(faces.map((m) => m[1]))].join(' ')}`);
  // the outline holds its width on paper when the same town is drawn in a smaller frame, where a scaled stroke thins
  const small = withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(white, { x: 0, y: 0, w: 120, h: 84 }, 'tr'));
  const smallFaces = [...small.matchAll(/<path d="M[^"]+Z" fill="#ffffff"[^>]*stroke="#1a1a1a" stroke-width="([\d.]+)" stroke-linejoin="round"\/>/g)].filter((m) => onPaper(small, m[1]) === 0.2);
  check('heron line model: the outlines keep their width on paper at a smaller scale', scaleOf(small) < scaleOf(svg) * 0.5 && smallFaces.length > 0, `scale ${scaleOf(small)} of ${scaleOf(svg)}, ${smallFaces.length} faces`);
  check('heron line model: the trees white canopies in their contour, each picture once', svg.includes('<image id="axo-tr-t') && !/<circle cx="[^"]+" cy="[^"]+" r="[^"]+" fill="#ffffff" stroke="#1a1a1a" stroke-width="0\.1"\/>/.test(svg));
  const heavy = /fill="none" stroke="#000000" stroke-width="([\d.]+)" stroke-linejoin="round"\/>/.exec(svg);
  check('heron line model: the built in the heaviest outline, 0.55 mm on paper', !!heavy && onPaper(svg, heavy[1]) === 0.55, heavy?.[1]);
  // its walls plain: a massing is a volume, not a facade design. The storeys ruled across them, and no windows on
  // them: none drawn, and no pattern of panes.
  const windowed: AxoScene = { ...white, built: [{ ...white.built[0], windows: true, storeys: [3, 6, 9, 12] }] };
  const plain = withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(windowed, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  check('heron line model: the walls plain, the storeys ruled, no windows', !plain.includes('<pattern') && !plain.includes('data-windows')
    && [...plain.matchAll(/<line [^>]*stroke="#1a1a1a" stroke-width="([\d.]+)"\/>/g)].filter((m) => onPaper(plain, m[1]) === 0.08).length >= 8);
  // Canary marks the same building's walls with a hatch, not the pattern of small squares it had: lines at 45°
  // clipped to a wall turned from the light, in a darker cut of the wall's own colour, 0.14 mm wide on paper, 0.9 mm
  // apart on a wall turned full from the light and opening as it turns toward it; a wall turned to the light plain.
  // Flamingo and Kingfisher have no hatch on any wall. And no style a pattern fill, which the print would rasterise.
  check('wall hatch: closest full from the light, opening toward it, none on a lit wall', wallHatchPitch(-1) === 0.9 && wallHatchPitch(-0.5)! > 0.9 && wallHatchPitch(0.2)! > wallHatchPitch(-0.5)! && wallHatchPitch(0.2)! < 1.6 && wallHatchPitch(0.25) === null && wallHatchPitch(1) === null);
  {
    const col = (frontNormal: { x: number; y: number }): AxoScene => ({ ...scene(), frontNormal, built: [{ ...scene().built[0], fill: '#c04a3a', windows: true, storeys: [3, 6, 9, 12] }] });
    const hatchesOf = (out: string) => [...out.matchAll(/<clipPath id="axo-fh\d+-tr"><path d="M([^"]+)Z" clip-rule="evenodd"\/><\/clipPath><g data-face-hatch clip-path="url\(#axo-fh\d+-tr\)"><path d="([^"]+)" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"\/>/g)]
      .map((m) => { const xs = [...m[2].matchAll(/M([-\d.]+),/g)].map((x) => Number(x[1])); return { corners: m[1].split('L').length, ink: m[3], w: onPaper(out, m[4]), gap: xs.length > 1 ? (Math.abs(xs[1] - xs[0]) / Math.SQRT2) * scaleOf(out) : Infinity }; });
    const drawn = (style: string, frontNormal: { x: number; y: number }) => withTemplate(templateFor('slides', style), () => drawAxonometric(col(frontNormal), { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
    // seen from the street to its south, both the walls it shows are turned from the light (which comes from the north-west)
    const south = drawn('canary', { x: 0, y: -1 });
    const hs = hatchesOf(south), mine = hs.filter((h) => h.ink === '#60251d');     // the built's: half of #c04a3a
    check('canary: the walls hatched, not patterned with squares', !south.includes('<pattern') && !south.includes('axo-win') && hs.length >= 1 && hs.every((h) => h.corners === 4), `${hs.length} hatches`);
    check('canary: the hatch a darker cut of the wall\'s own colour, 0.14 mm wide, never black', mine.length === 2 && mine.every((h) => h.w === 0.14) && hs.every((h) => h.ink !== '#1a1a1a'), JSON.stringify(mine));
    const gaps = mine.map((h) => h.gap).sort((a, b) => a - b);
    check('canary: the wall turned further from the light the closer hatched', gaps.length === 2 && gaps[0] >= 0.9 - 0.02 && gaps[1] > gaps[0] + 0.05 && gaps[1] < 1.6, gaps.map((g) => g.toFixed(2)).join(' '));
    // seen from the north, the wall it faces is lit: left plain
    const lit = hatchesOf(drawn('canary', { x: 0, y: 1 })).filter((h) => h.ink === '#60251d').length;
    check('canary: a wall turned to the light is plain', lit < 2, String(lit));
    for (const style of ['flamingo', 'kingfisher']) {
      const out = drawn(style, { x: 0, y: -1 });
      check(`${style}: no hatch on any wall, and no pattern of squares`, !out.includes('data-face-hatch') && !out.includes('<pattern') && !out.includes('axo-win'));
      // its storeys still ruled across the walls
      check(`${style}: the storeys still ruled across the walls`, (out.match(/<line /g) ?? []).length >= 8);
    }
  }
  // No grey fills: a building given a tone (a neighbour's band of storeys, what stands on the site) is white, its
  // walls hatched as shade, lines clipped to each wall, the closer the darker its tone and closest on the wall turned
  // from the light; its roof white, and a white building has none.
  const toned: AxoScene = { ...white, built: [{ ...white.built[0], fill: '#b0b0b0' }], neighbours: [{ ...white.neighbours[0], fill: '#ededed' }, { ...white.neighbours[1], fill: '#ffffff' }] };
  const tonedSvg = withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(toned, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const hatches = [...tonedSvg.matchAll(/<clipPath id="(axo-fh\d+-tr)"><path d="M([^"]+)Z" clip-rule="evenodd"\/><\/clipPath><g data-face-hatch clip-path="url\(#axo-fh\d+-tr\)"><path d="([^"]+)" fill="none" stroke="#1a1a1a" stroke-width="([\d.]+)"\/>/g)]
    .map((m) => ({ corners: m[2].split('L').length, d: m[3], w: onPaper(tonedSvg, m[4]) }));
  // the spacing of a hatch's lines, across them: its lines run at 45°, so two neighbours' starts differ by the spacing times √2 along x
  const gap = (d: string) => { const xs = [...d.matchAll(/M([-\d.]+),/g)].map((m) => Number(m[1])); return xs.length > 1 ? (Math.abs(xs[1] - xs[0]) / Math.SQRT2) * scaleOf(tonedSvg) : Infinity; };
  const ofBuilt = hatches.filter((h) => h.w === 0.09), ofNeighbour = hatches.filter((h) => h.w === 0.06);
  check('heron line model: a toned building is white, its walls hatched (a wall has four corners), its roof not; a white one has none',
    ofBuilt.length >= 1 && ofNeighbour.length >= 1 && hatches.length === ofBuilt.length + ofNeighbour.length && hatches.every((h) => h.corners === 4) && !/fill="#(b0b0b0|ededed)"/.test(tonedSvg), `${ofBuilt.length} + ${ofNeighbour.length} of ${hatches.length}`);
  check('heron line model: the darker the tone the closer the hatch, what is built in the firmer line',
    Math.min(...ofBuilt.map((h) => gap(h.d))) < Math.min(...ofNeighbour.map((h) => gap(h.d))), `${ofBuilt.map((h) => gap(h.d).toFixed(2)).join(' ')} | ${ofNeighbour.map((h) => gap(h.d).toFixed(2)).join(' ')}`);
  // as shade: no wall closer than the tone's own spacing (0.6 mm for the darkest), and none over 1.9 times it
  check('heron line model: the hatch opens on a wall turned to the light, as shade', ofBuilt.every((h) => gap(h.d) >= 0.6 - 0.02 && gap(h.d) <= 0.6 * 1.9 + 0.02), ofBuilt.map((h) => gap(h.d).toFixed(2)).join(' '));
  // the other styles fill their tones as before: Kingfisher has no hatch at all, and Canary's is in the wall's colour, never this black
  const tonedIn = (style: string) => withTemplate(templateFor('slides', style), () => drawAxonometric(toned, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  check('heron line model: the black hatch on white walls is Heron\'s alone', !tonedIn('kingfisher').includes('data-face-hatch') && !/data-face-hatch[^>]*><path d="[^"]+" fill="none" stroke="#1a1a1a"/.test(tonedIn('canary')));
  // its massing black and white, with no colour at all: the scene as its callers give it (a red site, lilac built,
  // peach neighbours, a plane over the site) comes out in greys alone, the site a black dash-dot boundary; the same
  // scene in Kingfisher keeps its colours, so the check can fail
  const hued: AxoScene = { ...scene(), hob: { metres: 20, note: 'PLANE' }, built: [{ ...scene().built[0], windows: true, storeys: [3, 6, 9, 12] }] };
  const inksOf = (s: string) => [...new Set([...s.replace(/data:image\/png;base64,[^"]+/g, '').matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()))];
  const hasHue = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c) > 2; };
  const inHeron = (sc: AxoScene) => inksOf(withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(sc, { x: 0, y: 0, w: 400, h: 280 }, 'tr')));
  const heronInks = inHeron(hued);
  const kfInks = inksOf(withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric(hued, { x: 0, y: 0, w: 400, h: 280 }, 'tr')));
  check('heron line model: the massing has no colour at all, every ink a grey', heronInks.length > 3 && !heronInks.some(hasHue), heronInks.filter(hasHue).join(' '));
  check('heron line model: the check can tell (Kingfisher keeps its colours)', kfInks.some(hasHue));
  check('heron line model: the site a black dash-dot boundary, no tint', /<path data-site [^>]*fill="none" stroke="#1a1a1a" stroke-width="0\.4" stroke-dasharray="3,1,0\.6,1"\/>/.test(svg));
  // its compliance views (the town a white model) keep their colours: the walls' and the roofs' bands of sun hours as
  // they are given, and the site in its own colour
  const sunny: AxoScene = { ...hued, mono: true,
    built: [{ ...hued.built[0], cells: [{ ring: 0, edge: 0, t0: 0, t1: 0.5, z0: 0, z1: 3, fill: '#c0533f', flat: true }], roof: [{ pts: box(-10, -15, 5, 5), fill: '#d68a7a' }] }] };
  const sunnyInks = inHeron(sunny);
  check('heron line model: a compliance view keeps the sun hours\' colours and the site\'s', ['#c0533f', '#d68a7a', scene().inks.site].every((c) => sunnyInks.includes(c)), sunnyInks.filter(hasHue).join(' '));
  // each ground surface its own hatch: a park's lawn, a lot's garden, the carriageway, and the shade under the trees;
  // drawn as lines and dots clipped to the surface, never as a pattern fill, which prints as a picture
  const hatch = (n: string) => (svg.match(new RegExp(`<clipPath id="axo-${n}-tr">[\\s\\S]*?<g data-ground="${n}" clip-path="url\\(#axo-${n}-tr\\)"><path d="([^"]*)"[^>]*stroke="(#[0-9a-f]{6})"`)) ?? []);
  const hs = ['lawn', 'yard', 'road', 'shade'].map(hatch);
  check('heron line model: four ground hatches, each clipped to its surface', hs.every((m) => (m[1]?.length ?? 0) > 100), hs.map((m) => m[1]?.length ?? 0).join(' '));
  check('heron line model: the lawn hatched rising, the shade falling, the streets ruled flat, the gardens stippled',
    /^M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.test(hs[0][1]) && Number(/^M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(hs[0][1])![1]) > Number(/^M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(hs[0][1])![2])
    && Number(/^M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(hs[3][1])![1]) < Number(/^M[-\d.]+,([-\d.]+)L[-\d.]+,([-\d.]+)/.exec(hs[3][1])![2])
    && /^M[-\d.]+,[-\d.]+H/.test(hs[2][1]) && /^M[-\d.]+,[-\d.]+h0/.test(hs[1][1]), hs.map((m) => m[1]?.slice(0, 40)).join(' | '));
  check('heron line model: no pattern fill on the ground', !/fill="url\(#axo-(lawn|yard|road|shade)-/.test(svg));
  check('heron line model: the hatches Heron\'s alone', !draw('kingfisher').svg.includes('data-ground') && !draw('canary').svg.includes('data-ground'));
}

// ---- a drawing that fills its frame (Z.'s markup of the built form page, 2026-11: "the image should be bigger and
// cropped by the border, not like this"): the town runs to every edge of the box, where fitting all within reach
// drew a round town in the middle of the sheet with the frame's corners empty.
{
  const FRAME = 600, BOX = { x: 0, y: 30, w: 420, h: 251 };
  const reach = frameReachM(FRAME, BOX, 25);
  // a grid of houses 30 m apart to well past the reach, each its own colour so it can be found again
  const houses: { rings: XY[][]; heightM: number; fill: string; at: XY }[] = [];
  for (let gx = -30; gx <= 30; gx++) for (let gy = -30; gy <= 30; gy++) {
    if (Math.abs(gx) < 2 && Math.abs(gy) < 2) continue;
    const fill = `#${(0x400000 + (gx + 30) * 256 * 3 + (gy + 30) * 3).toString(16)}`;
    houses.push({ rings: [box(gx * 30 - 6, gy * 30 - 6, 12, 12)], heightM: 6, fill, at: { x: gx * 30, y: gy * 30 } });
  }
  const town = (frameM?: number): AxoScene => ({
    ring: box(-15, -20, 30, 40), frontNormal: { x: 0, y: -1 }, reach: frameM ? reach : 300,
    built: [{ rings: [box(-12, -17, 24, 34)], z0: 0, z1: 9, fill: '#d8d0f0', edge: '#1c1c1c', edgeW: 0.2 }],
    neighbours: houses.map(({ rings, heightM, fill }) => ({ rings, heightM, fill })), roads: [], kerbs: [], lots: [], trees: [],
    inks: { site: '#d43d33', future: '#ffffff', futureEdge: '#888888', envelope: '#333333', kerb: '#99aaaa' }, frameM,
  });
  const draw = (frameM?: number) => withTemplate(templateFor('slides', 'canary'), () => drawAxonometric(town(frameM), BOX, 'fr'));
  const fitted = draw(), filled = draw(FRAME);
  // each building drawn ends on its roof, the one path of it with a fill rule; where each lands on the page is read
  // back through the drawing's own transform
  const read = (svg: string) => {
    const [, tx, ty, k] = svg.match(/translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+)\)/)!.map(Number);
    const roofs = [...svg.matchAll(/<path d="M([-\d.]+),([-\d.]+)L[^"]*Z" fill="#[0-9a-f]{6}" fill-rule="evenodd"/g)].map((m) => [Number(m[1]) * k + tx, Number(m[2]) * k + ty]);
    const cells = new Set<string>();
    for (const [X, Y] of roofs) if (X >= BOX.x && X <= BOX.x + BOX.w && Y >= BOX.y && Y <= BOX.y + BOX.h) cells.add(`${Math.min(11, Math.floor(((X - BOX.x) / BOX.w) * 12))},${Math.min(7, Math.floor(((Y - BOX.y) / BOX.h) * 8))}`);
    return { tx, ty, k, roofs: roofs.length, cells };
  };
  const pf = read(filled), pt = read(fitted);
  const CORNERS = ['0,0', '11,0', '0,7', '11,7'];
  check('filled, the frame is 600 m of ground across the box', Math.abs(pf.k - BOX.w / FRAME) < 1e-3, String(pf.k));
  check('fitted, the town within 300 m is all that is drawn', pt.roofs > 250 && pt.roofs < 330, String(pt.roofs));
  check('fitted, the corners of the frame were empty (the page as it was)', CORNERS.every((c) => !pt.cells.has(c)), [...pt.cells].filter((c) => CORNERS.includes(c)).join(' '));
  check('filled, every part of the frame holds buildings, its four corners too', pf.cells.size === 96, `${pf.cells.size} of 96 cells; corners missing: ${CORNERS.filter((c) => !pf.cells.has(c)).join(' ')}`);
  check('filled, more of the town is drawn than the 300 m held', pf.roofs > pt.roofs * 1.15, `${pf.roofs} against ${pt.roofs}`);
  const within = houses.filter((h) => Math.hypot(h.at.x, h.at.y) <= reach).length;
  check('filled, what cannot show in the frame is left out: far fewer than all within reach', pf.roofs < within * 0.8, `${pf.roofs} of ${within}`);
  check('the reach asked for takes in the frame\'s corners', reach > Math.hypot(FRAME / 2, (FRAME * BOX.h) / BOX.w / Math.sin((35 * Math.PI) / 180) / 2));
  // a booklet's fold: the filled drawing slides so the site is clear of it, and still fills the frame
  const cleared = withTemplate(templateFor('slides', 'canary'), () => drawAxonometric(town(FRAME), { ...BOX, clear: { x: 210, margin: 22 } }, 'fr'));
  const pc = read(cleared);
  check('filled and cleared of the fold, the drawing has slid sideways at the same scale', Math.abs(pc.k - pf.k) < 1e-6 && Math.abs(pc.tx - pf.tx) > 15, `${pc.tx} against ${pf.tx}`);
}

// ---- black and white alone (Heron's site report): the trees hatched in black inside their contour
{
  const tones = { dark: '#ffffff', lit: '#ffffff', high: '#1a1a1a', edge: '#1a1a1a', wood: 0.45 };
  const plain = crownPicture('canopy', 0, tones, 0.05, 104), hatched = crownPicture('canopy', 0, { ...tones, hatch: { ink: '#1a1a1a', pitch: 0.3, width: 0.045 } }, 0.05, 104);
  const dark = (uri: string) => { const png = decodePng(new Uint8Array(Buffer.from(uri.split(',')[1], 'base64')))!; let ink = 0, solid = 0; for (let i = 0; i < png.data.length; i += 4) { if (png.data[i + 3] > 200) { solid++; if (png.data[i] < 90) ink++; } } return { ink, solid, w: png.width, h: png.height }; };
  const a = dark(plain.uri), b = dark(hatched.uri);
  check('a hatched crown is the same picture with more black in it', a.w === b.w && a.h === b.h && Math.abs(a.solid - b.solid) < a.solid * 0.02 && b.ink > a.ink * 1.5, `${a.ink}/${a.solid} against ${b.ink}/${b.solid}`);
  check('the hatch is lines, not a fill: most of the crown stays white', b.ink < b.solid * 0.5, `${b.ink} of ${b.solid}`);
  const report = withTemplate(templateFor('slides', 'heron'), () => drawAxonometric(scene(), { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const feasibilityDeck = withTemplate(templateFor('feasibility', 'heron'), () => drawAxonometric(scene(), { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const stamp = (svg: string) => svg.match(/<image id="axo-tr-t0" href="([^"]+)"/)?.[1] ?? '';
  check('Heron\'s report draws its trees hatched; its feasibility, as before, white', dark(stamp(report)).ink > dark(stamp(feasibilityDeck)).ink * 1.5, `${dark(stamp(report)).ink} against ${dark(stamp(feasibilityDeck)).ink}`);
}

// ---- a caller's own in the town: fitted to its scale, on its ground, among what stands; ground kept clear ----
{
  const at = <T,>(fn: () => T) => withTemplate(templateFor('slides', 'flamingo'), fn);
  const frame = { x: 0, y: 0, w: 400, h: 280 };
  const count = (svg: string) => ({ trees: (svg.match(/<use href="#axo-tr-[tf]\d+"/g) ?? []).length, cars: (svg.match(/<g data-vehicle="/g) ?? []).length, people: people(svg) });
  const plain = at(() => drawAxonometric(scene(), frame, 'tr'));
  // (a scene that sets none of them draws as it did)
  check('a scene with no ground kept clear draws as one that keeps none', plain === at(() => drawAxonometric({ ...scene(), keepClear: [] }, frame, 'tr')));
  // (the ground round one tree kept clear: that tree and no other leaves; all of it kept clear: none, and no vehicle or person)
  const one = scene().trees[15], base = count(plain);
  const near1 = count(at(() => drawAxonometric({ ...scene(), keepClear: [{ c: one.p, r: 1 }] }, frame, 'tr')));
  const all = count(at(() => drawAxonometric({ ...scene(), keepClear: [{ c: { x: 0, y: 0 }, r: 400 }] }, frame, 'tr')));
  check('no tree stands on ground kept clear, and the rest stand as they did', base.trees >= 10 && near1.trees < base.trees && near1.trees >= base.trees - 3 && all.trees === 0, `${base.trees} trees, ${near1.trees} with one kept clear, ${all.trees} with all`);
  check('no vehicle or person either', base.cars + base.people > 0 && all.cars === 0 && all.people === 0, `${base.cars} vehicles and ${base.people} people, ${all.cars} and ${all.people} with all kept clear`);
  // (fitted: the town at the caller's scale and place; the caller's own, in the page's millimetres, drawn through the
  // inverse of the town's transform, which cancels it exactly as printed)
  const mine = { onGround: '<path data-mine-ground d="M0,0L1,1"/>', inserts: [{ at: { x: 0, y: 0 }, svg: '<path data-mine-stand d="M0,0L1,1"/>' }] };
  const fitted = at(() => drawAxonometric({ ...scene(), fit: { k: 1.23456789, tx: 101.23456, ty: 77.98765 }, ...mine }, frame, 'tr'));
  const town = /transform="translate\((-?[\d.]+),(-?[\d.]+)\) scale\(([\d.]+)\)"/.exec(fitted), papers = [...fitted.matchAll(/<g data-axo-paper transform="scale\(([\d.e-]+)\) translate\((-?[\d.]+),(-?[\d.]+)\)">(<path data-mine-(ground|stand) )/g)];
  check('fitted, the town is at the scale and place it is given, as printed', !!town && Number(town[3]) === 1.2346 && Number(town[1]) === 101.23 && Number(town[2]) === 77.99, town?.[0] ?? 'no transform');
  check('the caller\'s own is drawn through the inverse of that transform, on the ground and among what stands', papers.length === 2 && papers.map((m) => m[5]).join(' ') === 'ground stand'
    && papers.every((m) => !!town && Math.abs(Number(m[1]) * Number(town[3]) - 1) < 1e-9 && Number(m[2]) === -Number(town[1]) && Number(m[3]) === -Number(town[2])), papers.map((m) => m[0].slice(0, 90)).join(' | '));
  // (the ground one before the first thing that stands, a tree or a person or the scheme's wall; the standing one after it)
  const gAt = fitted.indexOf('data-mine-ground'), sAt = fitted.indexOf('data-mine-stand'), body = fitted.slice(fitted.indexOf('</defs>') + 1);
  const firstUp = fitted.length - body.length + Math.min(...[body.search(/<use href="#axo-tr-/), body.search(/stroke="#1c1c1c"/)].filter((v) => v >= 0));
  check('its ground under everything that stands', gAt > 0 && sAt > gAt && gAt < firstUp && firstUp < sAt, `ground at ${gAt}, the first that stands at ${firstUp}, the caller's at ${sAt}`);
  // (without a fit there is no transform of the page's to draw them through: neither is drawn)
  const loose = at(() => drawAxonometric({ ...scene(), ...mine }, frame, 'tr')), framedOnly = at(() => drawAxonometric({ ...scene(), frameM: 60, ...mine }, frame, 'tr'));
  check('without a fit neither is drawn, in a scene framed by its reach or by a distance', !/data-mine-/.test(loose) && !/data-mine-/.test(framedOnly) && loose === plain);
  // (fitted and laid out for a larger box than it is cut to (laidOutIn), as the floors page lays its town out for the
  // page and cuts it under the page's name: below the cut each person stands where they stand in the whole box. Laid
  // out for the box it is cut to, the people along the street were dealt afresh, each one shifted. Each read with the
  // picture it places written out, not its def's name: a def is named in the order it is first drawn, so a picture
  // left out renames those after it. So read, cut at 90 mm, the people dealt for the cut stood below it as in the
  // whole box, 105 of 105; cut at 120 mm, 27 of 76 stood otherwise)
  const fit = { k: 1.6, tx: 200, ty: 150 }, cutBox = { x: 0, y: 90, w: 400, h: 190 }, deep = { x: 0, y: 120, w: 400, h: 160 };
  const whole = at(() => drawAxonometric({ ...scene(), fit }, frame, 'tr')), laid = at(() => drawAxonometric({ ...scene(), fit, laidOutIn: frame }, deep, 'tr')), dealt = at(() => drawAxonometric({ ...scene(), fit }, deep, 'tr'));
  const defOf = (h: string, id: string) => { const i = h.indexOf(` id="${id}"`), j = h.indexOf(' id="axo-', i + 4), e = h.indexOf('</defs>', i); return i < 0 ? id : h.slice(i + id.length + 6, Math.min(...[j, e].filter((v) => v > i))); };
  const below = (h: string) => [...h.matchAll(/<use href="#(axo-tr-[a-z]+\d+)" transform="translate\((-?[\d.]+),(-?[\d.]+)\)[^"]*"\/>/g)].filter((m) => fit.ty + fit.k * Number(m[3]) > deep.y + 12).map((m) => m[0].replace(m[1], defOf(h, m[1]))).sort();
  const shifted = below(whole).filter((x) => !below(dealt).includes(x)).length;
  check('laid out for the whole box and cut, what stands below the cut stands as in the whole box; laid out for the cut, it does not', below(whole).length >= 20 && below(laid).join(' ') === below(whole).join(' ') && shifted > 0
    && /<clipPath id="axo-tr"><rect x="0" y="120" width="400" height="160"\/>/.test(laid), `${below(whole).length} below the cut in the whole box, ${below(laid).length} laid out for it, ${below(dealt).length} laid out for the cut, ${shifted} of them standing otherwise`);
  // (and what the cut takes of a picture that stands across it: drawn only where at least half of what it reads by lies
  // in the frame, a tree's crown, else not at all. Laid out for the whole box and cut under the floors page's name,
  // trees stood across the cut as bare trunks and slivers of crowns (3 of 5 here). Each picture's share
  // read off the record, its card (a tree's crown, from its top to where it begins) or a vehicle's blocks on the paper)
  const sinkC: AuditSink = { drawings: [], floors: [] };
  withAudit(sinkC, () => at(() => drawAxonometric({ ...scene(), fit, laidOutIn: frame }, cutBox, 'tr')));
  // (of each picture the cut runs through, the frame's top, the share of what it reads by below it)
  const shareIn = (R: AxoRecord, it: AuditItem): number | null => {
    const P = (q: XY, z: number): [number, number] => [q.x * R.r.x + q.y * R.r.y, -((q.x * R.d.x + q.y * R.d.y) * R.sinE + z * R.cosE)];
    const f = R.frame, inF = (b: { x0: number; y0: number; x1: number; y1: number }) => Math.max(0, Math.min(b.x1, f.x1) - Math.max(b.x0, f.x0)) * Math.max(0, Math.min(b.y1, f.y1) - Math.max(b.y0, f.y0));
    let b: { x0: number; y0: number; x1: number; y1: number }, by = null as typeof b | null;
    if (it.card && it.kind !== 'insert') { const c = it.card as AuditItem['card'] & { crown?: number }, [X, Y] = P(c!.p, 0); b = { x0: X - c!.half, x1: X + c!.half, y0: Y - c!.top, y1: Y + (c!.below ?? 0) }; if (it.kind === 'tree' && c!.crown != null) by = { ...b, y1: Y - c!.crown }; }
    else if (it.kind === 'vehicle') { const qs = it.blocks.flatMap((bl) => bl.rings.flat().flatMap((q) => [P(q, bl.z0), P(q, bl.z1)])), xs = qs.map((q) => q[0]), ys = qs.map((q) => q[1]); b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; }
    else return null;
    by ??= b;
    const a = (by.x1 - by.x0) * (by.y1 - by.y0);
    return !(b.y0 < f.y0 && b.y1 > f.y0) ? null : a > 0 ? inF(by) / a : 1;
  };
  const shares = sinkC.drawings[0].items.flatMap((it) => { const sh = shareIn(sinkC.drawings[0], it); return sh == null ? [] : [{ kind: it.kind, sh }]; });
  const stubs = shares.filter((x) => x.sh < FRAME_READS);
  check('laid out for the whole box and cut, no picture the cut runs through drawn with less than half of what it reads by below it (a tree by its crown); some kept, cut',
    stubs.length === 0 && shares.length >= 1, `${shares.length} pictures across the cut, ${stubs.length} by less than half (${stubs.map((x) => `${x.kind} ${x.sh.toFixed(2)}`).slice(0, 8).join(', ')})`);
  // (and what is scattered over the ground, at every edge of the frame: laid by a grid that runs past the frame with no
  // thought of it, the frame cut what it ran through to slivers. Lidcombe's Flamingo floors page, its town cut under
  // its name, kept a hill's rim there as a green sliver, and every drawing kept slivers of tufts, bushes and shrubs at
  // its edges. Each hill, tuft, bush, animal and bird in flight of Flamingo's busy ground, each shrub and tuft of
  // Kingfisher's planting, read off the SVG with the box it takes as drawn (test/overlap/scattered.ts): none drawn with
  // less than half of that box in the frame; and some the frame does cut, kept, at its edges. Flamingo and Kingfisher,
  // in the whole box and cut under a name, and Kingfisher in a box half as large, its frame through the town)
  const strewn = ([['flamingo', fit, frame, null], ['flamingo', fit, cutBox, frame], ['kingfisher', fit, frame, null], ['kingfisher', fit, cutBox, frame], ['kingfisher', { k: 1.6, tx: 100, ty: 75 }, { x: 0, y: 0, w: 200, h: 140 }, null]] as const).map(([style, fitAt, bx, laidIn]) => {
    const sk: AuditSink = { drawings: [], floors: [] };
    const sv = withTemplate(templateFor('slides', style), () => withAudit(sk, () => drawAxonometric({ ...scene(), fit: fitAt, ...(laidIn ? { laidOutIn: laidIn } : {}) }, bx, 'tr')));
    const sc = scatteredIn(sv, sk.drawings[0].frame);
    return { style, all: sc.length, kinds: new Set(sc.map((x) => x.kind)).size, cut: sc.filter((x) => x.share < 1).length, slivers: sc.filter((x) => x.share < FRAME_READS) };
  });
  check('what is scattered on the ground drawn only where at least half of itself lies in the frame, at every edge, whole box or cut; some the frame cuts kept',
    strewn.every((x) => x.all >= 20 && x.slivers.length === 0 && x.cut >= 1) && strewn[0].kinds >= 4 && strewn[2].kinds === 2,
    strewn.map((x) => { const seen = x.slivers.filter((y) => y.share > 0); return `${x.style}: ${x.all} scattered, ${x.cut} cut by the frame, ${x.slivers.length} by less than half, ${seen.length} of them partly in it (${seen.slice(0, 4).map((y) => `${y.kind} ${y.share.toFixed(2)}`).join(', ')})`; }).join('; '));
  // (and the fences: a lot line is fenced where its foot crosses the frame anywhere along it, not only where an end of
  // it lies inside. Lidcombe's Flamingo floors page, its town cut under the page's name, lost the long fence along the
  // north side of Mills St, whose ends lie right of the page and above the cut, though it runs 140 mm through the town.
  // A lot here whose long line runs from above the cut, inside the whole box, to right of the page: below the cut its
  // fence as in the whole box)
  const sink: AuditSink = { drawings: [], floors: [] };
  withAudit(sink, () => at(() => drawAxonometric({ ...scene(), fit }, frame, 'tr')));
  const rc = sink.drawings[0], ground = ([px, py]: [number, number]): XY => { const X = (px - rc.tx) / rc.k, Y = (py - rc.ty) / rc.k, t = -Y / rc.sinE; return { x: rc.r.x * X + rc.d.x * t, y: rc.r.y * X + rc.d.y * t }; };
  const longLot = { rings: [[ground([300, 40]), ground([470, 240]), ground([520, 30])]] }, fenced = { ...scene(), fit, lots: [...scene().lots, longLot] };
  const wholeF = at(() => drawAxonometric(fenced, frame, 'tr')), laidF = at(() => drawAxonometric({ ...fenced, laidOutIn: frame }, cutBox, 'tr'));
  // (each fence's run as drawn, its top rail, middle rail and posts, where all of it lies below the cut, on the page)
  const fencesBelow = (h: string) => [...h.matchAll(/<path data-fences d="([^"]+)"/g)].flatMap((m) => m[1].split('M').filter(Boolean))
    .filter((sp) => [...sp.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].every((q) => fit.ty + fit.k * Number(q[2]) > cutBox.y + 2)).sort();
  const onLong = (h: string) => fencesBelow(h).filter((sp) => { const q = /(-?[\d.]+),(-?[\d.]+)/.exec(sp)!, x = fit.tx + fit.k * Number(q[1]); return x > 300; }).length;
  check('laid out for the whole box and cut, a lot line whose ends both lie outside the cut is fenced where it runs through it, as in the whole box', onLong(wholeF) >= 3 && fencesBelow(laidF).join(' ') === fencesBelow(wholeF).join(' '),
    `${fencesBelow(wholeF).length} fence lines below the cut in the whole box (${onLong(wholeF)} right of 300 mm), ${fencesBelow(laidF).length} laid out for it and cut (${onLong(laidF)})`);
  // (ground left off, `leaveOff`, as the floors page leaves off the ground under a separation it has moved where no line
  // runs through its figure: the town laid out as with none, each person, bicycle, vehicle and tree in its place and its
  // picture, and only what stands there left off. Kept clear instead, a walker turned off its place there gave the
  // street's far side and its riders their first places afresh: on Maroubra's floors page the 5.9 m, moved, changed
  // walkers and riders across the page. A ring round the first walker of the street's near side here: kept clear, the
  // others move; left off, it alone goes)
  const townOf = (sc: AxoScene) => { const sk: AuditSink = { drawings: [], floors: [] }; const svg = withAudit(sk, () => at(() => drawAxonometric(sc, frame, 'tr'))); return { svg, items: sk.drawings[0].items }; };
  const footOf = (it: AuditItem): { q: XY; pad: number } | null => (it.kind === 'person' || it.kind === 'bike' ? { q: it.c, pad: 0.6 } : it.kind === 'vehicle' ? { q: it.c, pad: 4.5 } : it.kind === 'tree' ? { q: it.p, pad: it.r } : null);
  const where = (items: AuditItem[]) => items.flatMap((it) => { const f = footOf(it); return f ? [{ it, f, at: `${it.kind} ${f.q.x.toFixed(2)},${f.q.y.toFixed(2)}` }] : []; });
  const pictures = (h: string) => [...h.matchAll(/<use href="#(axo-tr-[a-z]+\d+)" transform="[^"]*"\/>/g)].map((m) => m[0].replace(m[1], defOf(h, m[1]))).sort();
  const asIs = townOf({ ...scene(), fit }), firstWalker = where(asIs.items).filter((w) => w.it.kind === 'person' && w.f.q.y > -30).sort((p, q) => p.f.q.x - q.f.q.x)[0];
  const ring = { c: firstWalker?.f.q ?? { x: 0, y: 0 }, r: 1 }, under = (w: ReturnType<typeof where>[number]) => Math.hypot(w.f.q.x - ring.c.x, w.f.q.y - ring.c.y) < ring.r + w.f.pad;
  const kept = townOf({ ...scene(), fit, keepClear: [ring] }), left = townOf({ ...scene(), fit, leaveOff: [ring] });
  const stay = where(asIs.items).filter((w) => !under(w)), gone = where(asIs.items).filter(under);
  const atOf = (t: ReturnType<typeof townOf>) => where(t.items).map((w) => w.at).sort().join(' ');
  const movedKept = where(kept.items).filter((w) => !stay.some((s) => s.at === w.at)).length;
  check('ground kept clear round a walker: the town dealt afresh, others moved (the fault left off ground mends)', !!firstWalker && movedKept > 0, `${movedKept} placed otherwise`);
  const lostPics = asIs.svg === left.svg ? 0 : pictures(asIs.svg).length - pictures(left.svg).length, picsKept = pictures(left.svg).every((p0) => pictures(asIs.svg).includes(p0));
  check('ground left off round a walker: only what stands there leaves, the rest in its place and its picture',
    !!firstWalker && gone.length >= 1 && atOf(left) === stay.map((w) => w.at).sort().join(' ') && picsKept && lostPics === gone.filter((w) => w.it.kind !== 'vehicle').length,
    `${gone.length} under the ring (${gone.map((w) => w.at).join(', ')}); left off: ${where(left.items).length} of ${where(asIs.items).length} drawn, ${where(left.items).filter((w) => !stay.some((s) => s.at === w.at)).length} placed otherwise, ${lostPics} pictures fewer, the rest the same pictures: ${picsKept}`);
}
{
  // (the same, by the rule alone: a line kept where its drawn foot crosses the frame, its ends outside it or not; a
  // fence and a hedge along it; a line wholly outside the frame kept by neither)
  const P = (q: XY, z: number): [number, number] => [q.x, q.y - z], fr = { x0: 0, y0: 0, x1: 100, y1: 100 };
  const across = [{ x: -50, y: 60 }, { x: 160, y: 40 }, { x: 160, y: 300 }], outside = [{ x: -50, y: -60 }, { x: 160, y: -40 }, { x: 160, y: -300 }];
  const runsAcross = fenceRuns([across], P, () => true, box(1000, 1000, 1, 1), fr), runsOutside = fenceRuns([outside], P, () => true, box(1000, 1000, 1, 1), fr);
  const onFirst = runsAcross.filter((rn) => rn.every((q) => Math.abs(q.y - (60 - (20 * (q.x + 50)) / 210)) < 1e-6)).length;
  const hRuns: XY[][] = [], hOut: XY[][] = [];
  // (a hedge along one line in six by the line's place: the rule asked of every line of a row of lots that crosses)
  const row = Array.from({ length: 40 }, (_, i) => [{ x: -50, y: 2 * i + 1 }, { x: 160, y: 2 * i + 1.5 }, { x: 160, y: 2 * i + 1.8 }]);
  hedgeSvg(row, P, () => true, () => true, box(1000, 1000, 1, 1), fr, 1, undefined, hRuns);
  hedgeSvg(row.map((rg) => rg.map((q) => ({ x: q.x, y: q.y - 400 }))), P, () => true, () => true, box(1000, 1000, 1, 1), fr, 1, undefined, hOut);
  check('a lot line both of whose ends lie outside the frame and whose middle runs through it is fenced, and hedged; one wholly outside it is not',
    keepsLine(across[0], across[1], P, fr) && !keepsLine(outside[0], outside[1], P, fr) && onFirst >= 1 && runsOutside.length === 0 && hRuns.length >= 1 && hOut.length === 0,
    `kept ${keepsLine(across[0], across[1], P, fr)} / ${keepsLine(outside[0], outside[1], P, fr)}; fences along the crossing line ${onFirst}, outside ${runsOutside.length}; hedges across ${hRuns.length}, outside ${hOut.length}`);
}

// ---- Kingfisher's line model (Z. 2026-12: "very line like, colourfull lines there"; "make also car and road, all different colours") ----
// (its town, its trees and its ground as they were drawn before the three choices, KINGFISHER_TOWN, _TREES, _GROUND)
const kfToday = <T,>(run: () => T): T => withEnv('KINGFISHER_TOWN', 'today', () => withEnv('KINGFISHER_TREES', 'ring', () => withEnv('KINGFISHER_GROUND', 'plain', run)));
{
  const { svg } = kfToday(() => drawLine('kingfisher'));
  const rings = svg.match(/<circle [^>]+fill="#ffffff" stroke="#14a05c"/g) ?? [], stems = svg.match(/<line data-tree [^>]+stroke="#14a05c"/g) ?? [];
  check('kingfisher line: every tree a green ring on its stem, no painted crown', rings.length > 0 && rings.length === stems.length && !/<image id="axo-tr-t/.test(svg), `${rings.length} rings, ${stems.length} stems`);
  check('kingfisher line: the kerbs orange, the line down a street a pale cut of it', /stroke="#ee8a3a" stroke-width="[\d.]+" stroke-linejoin="round"\/>/.test(svg) && /stroke="#f5c194" stroke-width="0\.12" stroke-dasharray/.test(svg));
  const pens = new Set([...svg.matchAll(/<g data-vehicle="[a-z]+"><path d="[^"]+" fill="#[0-9a-f]{6}" stroke="(#[0-9a-f]{6})"/g)].map((x) => x[1]));
  check('kingfisher line: the vehicles each in a line of its own colour, several colours among them', pens.size >= 3, [...pens].join(' '));
  check('kingfisher line: no shadow under a tree or cast by a building, no width left unresolved', !/data-shadows/.test(svg) && !/<g opacity="0\.1" fill=/.test(svg) && !svg.includes('@@pw'));
  check('kingfisher today: none of the trees\' kinds or the planting, drawn the same each time', !/data-tree="\w+"|data-crown=|data-planted-ground|data-neighbour/.test(svg) && svg === kfToday(() => drawLine('kingfisher')).svg);
}
// Z. 2026-12: "maybe different trees, not sure."; "maybe add more plantary". Kingfisher's trees in line of a few kinds
// (KINGFISHER_TREES=varied, the default), each white inside in one of a few greens, on a short trunk, as large as its
// crown; its open ground planted (KINGFISHER_GROUND=planted, the default): shrubs, low hedges and tufts of grass, off
// the streets, the buildings and the site.
{
  const { svg } = drawLine('kingfisher');
  const tally = (ks: string[]) => ks.reduce((t, k) => t.set(k, (t.get(k) ?? 0) + 1), new Map<string, number>());
  const kinds = [...svg.matchAll(/ data-tree="(\w+)"/g)].map((m) => m[1]), crowns = [...svg.matchAll(/data-crown="(\w+)"[^>]* fill="(#[0-9a-f]{6})" stroke="(#[0-9a-f]{6})"/g)];
  check('kingfisher trees: a tree to each crown, of more than one kind, none a ring', kinds.length === 40 && new Set(kinds).size >= 2 && kinds.every((k) => ['broadleaf', 'columnar', 'conifer', 'palm'].includes(k)) && !/<circle [^>]+fill="#ffffff" stroke="#14a05c"/.test(svg), `${kinds.length} trees: ${[...new Set(kinds)].join(' ')}`);
  const allKinds = tally(kinds);
  check('kingfisher trees: each crown white inside, in one of its greens', crowns.length === 40 && crowns.every((m) => m[2] === '#ffffff' && KF_TREES.greens.includes(m[3])) && new Set(crowns.map((m) => m[3])).size >= 2, [...new Set(crowns.map((m) => m[3]))].join(' '));
  // (no palm away from a street's verge: the scene's trees stand 70 m and more from its one street; a street's trees,
  // 2 m off its kerb and away from the site, broadleaves, columnar trees and now and then a palm, no conifer)
  const kerbY = Math.max(...carriageways(scene().roads, []).polygons.flat(2).map((q) => q.y));
  const street = Array.from({ length: 30 }, (_, i) => ({ p: { x: (i < 15 ? -115 : 45) + (i % 15) * 5, y: kerbY + 2 }, r: 1.5 + (i % 4) }));
  const verge = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), trees: [...scene().trees, ...street] }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const vergeKinds = tally([...verge.matchAll(/ data-tree="(\w+)"/g)].map((m) => m[1]));
  check('kingfisher trees: a palm only on a street\'s verge, a conifer only off it', !kinds.includes('palm') && (vergeKinds.get('palm') ?? 0) >= 1 && (vergeKinds.get('conifer') ?? 0) === (allKinds.get('conifer') ?? 0) && new Set(vergeKinds.keys()).size >= 3, [...vergeKinds].join(' '));
  // (each tree's picture written lean, as a town draws thousands of them, about half its drawing's bytes: no number of
  // it written with a trailing zero, and a trunk, straight up on paper, a path from its foot up (M x,y V y) where it
  // was a line with both its ends written in full. The same picture. Maroubra's Kingfisher deck had grown past the 2%
  // of bytes test/overlap-decks.mts holds it to, its hidden trees drawn as broadleaves again)
  const trunks = [...verge.matchAll(/<(line|path) data-tree="(\w+)"([^>]*)\/>/g)].filter((m) => m[2] !== 'palm');
  const upright = trunks.filter((m) => { const t = /^ d="M(-?[\d.]+),(-?[\d.]+)V(-?[\d.]+)" fill="none" /.exec(m[3]); return m[1] === 'path' && !!t && +t[3] < +t[2]; }).length;
  const written = [...verge.matchAll(/<path data-(?:tree|crown)="\w+" d="([^"]*)"/g), ...verge.matchAll(/<path data-crown="(?!palm)\w+"[^>]*\/><path d="([^"]*)"/g)].map((m) => m[1]);
  const zeros = written.flatMap((dd) => dd.match(/-?\d+\.\d*0(?!\d)/g) ?? []);
  check('kingfisher trees: each picture written lean, no trailing zero and a trunk a path straight up', trunks.length >= 30 && upright === trunks.length && written.length === 3 * [...vergeKinds.values()].reduce((a, b) => a + b, 0) - (vergeKinds.get('palm') ?? 0) && zeros.length === 0,
    `${upright} of ${trunks.length} trunks a path straight up, ${zeros.length} numbers with a trailing zero (${zeros.slice(0, 4).join(' ')}) in ${written.length} paths`);
  // (a palm, a conifer or a columnar tree whose foot a building hides shows only its head over that roof, and is read
  // as growing on it: there a broadleaf. Lidcombe's floors pages drew a palm behind a neighbour as a tuft of fronds on
  // the roof's corner, and conifers' points on roofs' edges. A wall 8 m high along the street's kerb, between the verge
  // and the eye to the south-east, hides every verge tree's foot: the same trees, the verge's all broadleaves, the rest
  // as they were)
  const walled = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: [...scene().neighbours, { rings: [box(-130, kerbY - 1.5, 260, 1)], heightM: 8, fill: '#e8a07a' }], trees: [...scene().trees, ...street] }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const walledKinds = tally([...walled.matchAll(/ data-tree="(\w+)"/g)].map((m) => m[1])), sum = (t: Map<string, number>) => [...t.values()].reduce((a, b) => a + b, 0);
  check('kingfisher trees: a palm or a columnar tree with its foot hidden behind a building drawn a broadleaf', sum(walledKinds) === sum(vergeKinds) && (vergeKinds.get('palm') ?? 0) >= 1
    && !walledKinds.has('palm') && ['conifer', 'columnar'].every((k) => (walledKinds.get(k) ?? 0) === (allKinds.get(k) ?? 0)), `${[...walledKinds].join(' ')} against ${[...vergeKinds].join(' ')}`);
  // (and off the verges: a block 60 m high just in front of the scene's forty trees, between them and the eye to the
  // south-east, hides every one's foot: all broadleaves, no conifer's point or columnar tip over its roof)
  const blocked = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: [...scene().neighbours, { rings: [box(-100, 24, 240, 14)], heightM: 60, fill: '#e8a07a' }] }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const blockedKinds = tally([...blocked.matchAll(/ data-tree="(\w+)"/g)].map((m) => m[1]));
  check('kingfisher trees: a conifer or a columnar tree with its foot hidden behind a building drawn a broadleaf', sum(blockedKinds) === 40 && (allKinds.get('conifer') ?? 0) + (allKinds.get('columnar') ?? 0) >= 2
    && blockedKinds.get('broadleaf') === 40 && [...blocked.matchAll(/data-crown="(\w+)"/g)].every((m) => m[1] === 'broadleaf'), `${[...blockedKinds].join(' ')} against ${[...allKinds].join(' ')}`);
  // (the same tree the same kind in every drawing of it: drawn again, and with half the trees, the kinds by place agree)
  const half = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), trees: scene().trees.slice(0, 20) }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const halfKinds = tally([...half.matchAll(/ data-tree="(\w+)"/g)].map((m) => m[1]));
  check('kingfisher trees: the same each time, each tree\'s kind by its place, not by the trees about it', svg === drawLine('kingfisher').svg && [...halfKinds.values()].reduce((a, b) => a + b, 0) === 20
    && [...halfKinds].every(([k, n]) => n <= (allKinds.get(k) ?? 0)), `${[...halfKinds].join(' ')} of ${[...allKinds].join(' ')}`);
  // (larger crowns drawn larger: the widest crown's tree wider on paper than the smallest's)
  const extent = (g: string) => { const xs = [...g.matchAll(/([-\d.]+),[-\d.]+/g)].map((m) => Number(m[1])); return Math.max(...xs) - Math.min(...xs); };
  const broad = [...svg.matchAll(/<path data-crown="broadleaf" d="([^"]+)"/g)].map((m) => extent(m[1]));
  check('kingfisher trees: sized by the crown recorded', broad.length >= 4 && Math.max(...broad) > 1.8 * Math.min(...broad), broad.map((v) => v.toFixed(1)).join(' '));
  // the planting: off the streets, the buildings and the site, where the drawing says it stands
  const at: { x: number; y: number }[] = [];
  const planted = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), plantedAt: at }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const sc = scene(), cw = carriageways(sc.roads, sc.kerbs).polygons;
  const inRingT = (p: { x: number; y: number }, rg: { x: number; y: number }[]) => { let c = false; for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) if ((rg[i].y > p.y) !== (rg[j].y > p.y) && p.x < ((rg[j].x - rg[i].x) * (p.y - rg[i].y)) / (rg[j].y - rg[i].y) + rg[i].x) c = !c; return c; };
  const onRoad = (p: { x: number; y: number }) => cw.some((rings) => rings.filter((rg) => inRingT(p, rg)).length % 2 === 1);
  const astray = at.filter((p) => inRingT(p, sc.ring) || [...sc.neighbours.flatMap((nb) => nb.rings), ...sc.built.flatMap((b) => b.rings)].some((rg) => inRingT(p, rg)) || onRoad(p) || !groundClear(sc.ring, sc.neighbours.flatMap((nb) => nb.rings), cw)(p));
  check('kingfisher ground: shrubs and tufts of grass, in its greens, drawn white inside', /<g data-planted-ground>/.test(planted) && /<path data-plant-shrubs d="[^"]+" fill="#ffffff" stroke="#[0-9a-f]{6}"/.test(planted) && /<path data-plant-tufts d="[^"]+" fill="none" stroke="#4f9d32"/.test(planted)
    && [...planted.matchAll(/data-plant-\w+ d="[^"]+" fill="[^"]+" stroke="(#[0-9a-f]{6})"/g)].every((m) => [...KF_PLANT.greens, KF_PLANT.tuft, KF_PLANT.hedge.green].includes(m[1])));
  check('kingfisher ground: nothing planted on a street or its footpath, on a building or on the site', at.length > 20 && astray.length === 0 && cw.length > 0, `${astray.length} of ${at.length} astray`);
  // (in a close view, a low hedge along some of the lots' lines, white in its green, and keyed; framed wide, none, a
  // hedge too small there to read: a row of lots south of the street, the scene drawn 200 m and 600 m across)
  const rowLots = Array.from({ length: 12 }, (_, i) => box(-110 + (i % 6) * 16, -66 - Math.floor(i / 6) * 30, 16, 30));
  const lotted = (frameM: number) => { const hat: { x: number; y: number }[] = [];
    const svg = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), lots: [...scene().lots, ...rowLots.map((rg) => ({ rings: [rg] }))], frameM, plantedAt: hat }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
    return { svg, hat }; };
  const close = lotted(200), wide = lotted(600), hedgeAstray = close.hat.filter((p) => inRingT(p, sc.ring) || sc.neighbours.some((nb) => nb.rings.some((rg) => inRingT(p, rg))) || onRoad(p));
  check('kingfisher ground: in a close view low hedges along some lots\' lines, white in their green, off the site, the buildings and the streets, and keyed; framed wide, none',
    /<path data-plant-hedges d="[^"]+Z" fill="#ffffff" stroke="#14a05c"/.test(close.svg) && /low hedges/.test(plantedKey(close.svg)?.label ?? '') && hedgeAstray.length === 0
    && !wide.svg.includes('data-plant-hedges') && wide.svg.includes('data-plant-shrubs') && !/low hedges/.test(plantedKey(wide.svg)?.label ?? ''), `${plantedKey(close.svg)?.label} | ${hedgeAstray.length} astray`);
  // (no shrub and no tuft drawn in, behind or in front of a person, a bicycle or a vehicle as drawn, nor on a hedge: a
  // shrub planted just behind a walker on a footpath stuck out on both sides of them, the walker read as standing in a
  // bush, and one stood over a hedge's foot. Z. 2026-12: "i mean just less grass and small things people and cars are
  // ok". Each walker and rider a slip with a head; each wheel a ring; each vehicle its group; each plant its outline)
  type Bx = { x0: number; y0: number; x1: number; y1: number };
  const bxOf = (d: string): Bx => { const n = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]); return { x0: Math.min(...n.map((q) => q[0])), y0: Math.min(...n.map((q) => q[1])), x1: Math.max(...n.map((q) => q[0])), y1: Math.max(...n.map((q) => q[1])) }; };
  const meet = (a: Bx, b: Bx) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
  const standOf = (svg: string): Bx[] => [
    ...[...svg.matchAll(/<path d="([^"]+)" fill="#[0-9a-f]{6}" stroke="#[0-9a-f]{6}" stroke-width="0\.08" stroke-linejoin="round"\/><circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="0\.3"/g)].map((m) => { const b = bxOf(m[1]); return { x0: Math.min(b.x0, +m[2] - 0.3), y0: Math.min(b.y0, +m[3] - 0.3), x1: Math.max(b.x1, +m[2] + 0.3), y1: Math.max(b.y1, +m[3] + 0.3) }; }),
    ...[...svg.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="0\.34"/g)].map((m) => ({ x0: +m[1] - 0.34, y0: +m[2] - 0.34, x1: +m[1] + 0.34, y1: +m[2] + 0.34 })),
    ...[...svg.matchAll(/<g data-vehicle="\w+">([\s\S]*?)<\/g>/g)].map((m) => bxOf(m[1].replace(/ stroke-width="[^"]+"/g, '')))];
  const plantsOf = (svg: string): Bx[] => [...groundOf0(svg).matchAll(/data-plant-(?:shrubs|tufts) d="([^"]+)"/g)].flatMap((m) => m[1].split('M').filter(Boolean).map(bxOf));
  // (the planting is painted in runs among what stands, each its own group: all of them)
  const groundOf0 = (svg: string) => [...svg.matchAll(/<g data-planted-ground>([\s\S]*?)<\/g>/g)].map((m) => m[1]).join('');
  const hedgeOutlines = (svg: string) => [...svg.matchAll(/data-plant-hedges d="([^"]+)"/g)].flatMap((m) => m[1].split('Z').filter((x) => x.includes('M')).map((sub) => [...sub.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((q) => ({ x: Number(q[1]), y: Number(q[2]) }))));
  const crowded = [planted, close.svg].map((svg) => { const st = standOf(svg), pl = plantsOf(svg), hd = hedgeOutlines(svg);
    return { stands: st.length, plants: pl.length, hedges: hd.length, onFigure: pl.filter((p) => st.some((q) => meet(p, q))).length, onHedge: pl.filter((p) => hd.some((o) => boxMeets(p, o))).length }; });
  check('kingfisher ground: no shrub or tuft drawn on a person, a bicycle or a vehicle as drawn, nor on a hedge', crowded.every((c) => c.stands >= 10 && c.plants >= 20 && c.onFigure === 0 && c.onHedge === 0) && crowded[1].hedges >= 1,
    crowded.map((c) => `${c.onFigure} of ${c.plants} plants on ${c.stands} people, bicycles and vehicles, ${c.onHedge} on ${c.hedges} hedges`).join('; '));
  // (about as much as Flamingo's, and calm. Z. 2026-12, of a floors page planted with twice as many as Flamingo's and a
  // hedge on one lot line in three: "this is good. just do the enviroment little less busy", "i mean just less grass
  // and small things people and cars are ok". Counted in the planted ground alone, a tuft by its two strokes and a
  // shrub by its closed outline: by the constants about as many to the square millimetre of paper as Flamingo's tufts,
  // hills and bushes (0.9 to 1.1), the tufts, which read as busy, fewer than Flamingo's tufts and fewer than the
  // shrubs, the shrubs about Flamingo's hills and bushes; and so drawn on this scene beside Flamingo's own scatter, give
  // or take what each keeps clear of; fewer than one plant to 40 mm² of paper. A hedge on about one lot line in six)
  const groundOf = groundOf0;
  const plantsIn = (svg: string) => { const g = groundOf(svg); return { tufts: [...g.matchAll(/data-plant-tufts d="([^"]+)"/g)].reduce((n, m) => n + (m[1].match(/M/g) ?? []).length / 2, 0), shrubs: [...g.matchAll(/data-plant-shrubs d="([^"]+)"/g)].reduce((n, m) => n + (m[1].match(/Z/g) ?? []).length, 0) }; };
  const kfPlants = plantsIn(planted), plants = kfPlants.tufts + kfPlants.shrubs;
  const fl = withTemplate(templateFor('slides', 'flamingo'), () => drawAxonometric(scene(), { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const flTufts = [...fl.matchAll(/data-tufts d="([^"]+)"/g)].reduce((n, m) => n + (m[1].match(/M/g) ?? []).length / 2, 0), flPlants = flTufts + (fl.match(/data-hill /g) ?? []).length + (fl.match(/data-bush /g) ?? []).length;
  const perMm2 = (share: Record<string, number>, step: number) => Object.values(share).reduce((a, b) => a + b, 0) / step ** 2, byConstants = perMm2(KF_PLANT.share, KF_PLANT.stepMm) / perMm2(DUO_GROUND.share, DUO_GROUND.stepMm);
  const tuftsBy = (KF_PLANT.share.tuft / KF_PLANT.stepMm ** 2) / (DUO_GROUND.share.tuft / DUO_GROUND.stepMm ** 2), shrubsBy = (KF_PLANT.share.shrub / KF_PLANT.stepMm ** 2) / ((DUO_GROUND.share.hill + DUO_GROUND.share.bush) / DUO_GROUND.stepMm ** 2);
  check('kingfisher ground: about as much planting as Flamingo\'s to the square millimetre, the grass fewest, drawn so, and calm', byConstants >= 0.9 && byConstants <= 1.1 && tuftsBy < 1 && KF_PLANT.share.tuft < KF_PLANT.share.shrub && shrubsBy >= 0.9 && shrubsBy <= 1.25
    && Number.isInteger(kfPlants.tufts) && kfPlants.shrubs > 0 && kfPlants.tufts > 0 && flPlants > 0 && plants / flPlants >= 0.7 && plants / flPlants <= 1.3 && plants / (400 * 280) < 1 / 40,
    `${byConstants.toFixed(2)} by the constants (tufts ${tuftsBy.toFixed(2)} of Flamingo's tufts, shrubs ${shrubsBy.toFixed(2)} of its hills and bushes); ${plants} (${kfPlants.tufts} tufts, ${kfPlants.shrubs} shrubs) against Flamingo's ${flPlants} (${flTufts} tufts), ${(plants / flPlants).toFixed(2)}`);
  // (and drawn so, not the constant alone: of the row of lots' lines long enough for one, each counted once, those a
  // hedge is drawn along, a stretch of it standing on the line; about one in six, give or take what each keeps clear of)
  const rowLines = new Map<string, [{ x: number; y: number }, { x: number; y: number }]>();
  for (const rg of rowLots) rg.forEach((a, i) => { const b = rg[(i + 1) % rg.length]; if (Math.hypot(b.x - a.x, b.y - a.y) >= KF_PLANT.hedge.minM) rowLines.set([`${a.x},${a.y}`, `${b.x},${b.y}`].sort().join('|'), [a, b]); });
  const onLine = (p: { x: number; y: number }, [a, b]: [{ x: number; y: number }, { x: number; y: number }]) => { const L = Math.hypot(b.x - a.x, b.y - a.y), t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L ** 2; return t >= -1e-6 && t <= 1 + 1e-6 && Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / L < 1e-6; };
  const hedged = [...rowLines.values()].filter((ln) => close.hat.filter((p) => onLine(p, ln)).length >= 3).length, hedgeShare = hedged / rowLines.size;
  // (and on open ground, nothing in the way: a block of a hundred lots, each line of it a hedge or not by its place alone)
  const block = Array.from({ length: 100 }, (_, i) => box(-80 + (i % 10) * 16, -150 + Math.floor(i / 10) * 30, 16, 30)), runs: { x: number; y: number }[][] = [];
  const blockLines = new Set(block.flatMap((rg) => rg.map((a, i) => [`${a.x},${a.y}`, `${rg[(i + 1) % 4].x},${rg[(i + 1) % 4].y}`].sort().join('|')))).size;
  const openHedges = hedgeSvg(block, (q, z) => [q.x, q.y - z], () => true, () => true, box(1000, 1000, 1, 1), null, 1, undefined, runs);
  const openShare = runs.length / blockLines;
  check('kingfisher ground: a hedge along about one lot line in six, so drawn', KF_PLANT.hedge.share >= 0.15 && KF_PLANT.hedge.share <= 0.18 && openHedges.includes('data-plant-hedges') && openShare >= 0.12 && openShare <= 0.22
    && rowLines.size >= 20 && hedged >= 1 && hedgeShare <= 0.3,
    `${KF_PLANT.hedge.share} by the constant; on open ground ${runs.length} of ${blockLines} lot lines drawn with one, ${openShare.toFixed(2)}; in the close view ${hedged} of ${rowLines.size}, ${hedgeShare.toFixed(2)}`);
  check('kingfisher ground: KINGFISHER_GROUND=plain plants nothing', !withEnv('KINGFISHER_GROUND', 'plain', () => drawLine('kingfisher').svg).includes('data-planted-ground'));
  // (the town in colour where the caller gives its neighbours their colours; with none given, as it was)
  const coloured = withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: scene().neighbours.map((nb) => ({ ...nb, edge: KF_TOWN.r2 })) }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const nbGroups = [...coloured.matchAll(/<g data-neighbour="1"[^>]*>([\s\S]*?)<\/g>/g)].map((m) => m[1]);
  check('kingfisher town: a neighbour given its colour white in a line of it, none grey; given none, as it was', nbGroups.length === 2 && !/data-neighbour/.test(svg)
    && nbGroups.every((g) => g.includes(`stroke="${KF_TOWN.r2}"`) && [...g.matchAll(/ (?:fill|stroke)="(#[0-9a-f]{6})"/g)].every((x) => x[1] === '#ffffff' || x[1] === KF_TOWN.r2)), `${nbGroups.length} neighbours`);
  // (a strata scheme's line round the whole of it, solid where its height is recorded, dashed where not, as its own
  // edges are; with today's town, none)
  const strataOf = (heightM?: number) => withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: [{ rings: [box(30, -20, 15, 15)], ...(heightM ? { heightM } : {}), fill: '#e8a07a', edge: KF_TOWN.r3, ring: KF_TOWN.r4 }] }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const ringLine = (h: string) => new RegExp(`<path d="[^"]+" fill="none" stroke="${KF_TOWN.r4}" stroke-width="[\\d.]+"( stroke-dasharray="[^"]+")? stroke-linejoin="round"/>`).exec(h);
  const recorded = ringLine(strataOf(12)), unrecorded = ringLine(strataOf());
  check('kingfisher town: a strata scheme\'s line round it solid where its height is recorded, dashed where not; today none', !!recorded && !recorded[1] && !!unrecorded && !!unrecorded[1]
    && !ringLine(kfToday(() => strataOf(12))), `recorded ${recorded?.[1] ?? 'solid'}, unrecorded ${unrecorded?.[1] ?? 'solid'}`);
  // (the lot lines on the ground Kingfisher's pale cyan in the coloured town, not a grey; with today's town, as they were)
  const isGrey = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) <= 12 && Math.min(r, g, b) < 250; };
  const lotInks = (h: string) => [...h.matchAll(/<path d="[^"]+" fill="none" stroke="(#[0-9a-f]{6})" stroke-width="0\.12"\/>/g)].map((m) => m[1]);
  const lotted0 = (wrap: <T,>(run: () => T) => T) => wrap(() => withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: scene().neighbours.map((nb) => ({ ...nb, edge: KF_TOWN.r2 })), lots: [...scene().lots, { rings: [box(-60, -70, 20, 30)] }, { rings: [box(-40, -70, 20, 30)] }] }, { x: 0, y: 0, w: 400, h: 280 }, 'tr')));
  const lotsNow = lotInks(lotted0((run) => run())), lotsToday = lotInks(lotted0(kfToday));
  check('kingfisher town: the lot lines pale cyan in the coloured town, none grey; today\'s as they were', lotsNow.filter((c) => c === KF_TOWN.lot).length >= 2 && !lotsNow.some(isGrey) && !lotsToday.includes(KF_TOWN.lot) && lotsToday.length >= 2,
    `${[...new Set(lotsNow)].join(' ')} | today ${[...new Set(lotsToday)].join(' ')}`);
  // (KINGFISHER_TOWN=tint: each wall a pale tint of its line and never a grey, the centres' soft plum and the report's
  // muted storeys' lines (massingInks, a deeper cut) with the rest; drawn so, a plum neighbour's walls in its tint)
  const lightness = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).reduce((a, b) => a + b, 0);
  const tintPens = [KF_TOWN.r2, KF_TOWN.r3, KF_TOWN.r4, KF_TOWN.centre, KF_TOWN.mixed, KF_TOWN.open, KF_TOWN.other, ...withTemplate(templateFor('slides', 'kingfisher'), () => massingInks().bands).map((c) => shade(c, 0.8))];
  const greyTints = tintPens.filter((p) => isGrey(kfWallTint(p)) || lightness(kfWallTint(p)) <= lightness(p));
  const plumWalls = withEnv('KINGFISHER_TOWN', 'tint', () => withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: scene().neighbours.map((nb) => ({ ...nb, edge: KF_TOWN.centre })) }, { x: 0, y: 0, w: 400, h: 280 }, 'tr')));
  check('kingfisher town: in tint each wall a pale tint of its line, none a grey', greyTints.length === 0 && plumWalls.includes(`fill="${kfWallTint(KF_TOWN.centre)}"`) && !isGrey(kfWallTint(KF_TOWN.centre)),
    `grey or not paler: ${greyTints.map((p) => `${p} ${kfWallTint(p)}`).join(', ')}`);
  // (what is built outlined the firmer among the coloured neighbours, and the report's built form keys what stands on
  // the site in that line, as wide on the key against the drawing as its usual outline is; with today's town, the
  // usual outline on both)
  const firmOf = (h: string) => / fill="none" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)" stroke-linejoin="round"\/>/.exec(h)?.slice(1) ?? [];
  const todayAgain = kfToday(() => withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: scene().neighbours.map((nb) => ({ ...nb, edge: KF_TOWN.r2 })) }, { x: 0, y: 0, w: 400, h: 280 }, 'tr')));
  const [firmInk, firmW] = firmOf(coloured), [usualInk, usualW] = firmOf(todayAgain), keyNow = withTemplate(templateFor('slides', 'kingfisher'), kfStandingKeyLine), keyToday = kfToday(() => withTemplate(templateFor('slides', 'kingfisher'), kfStandingKeyLine));
  check('kingfisher town: the built form\'s key draws what stands on the site in the line the drawing outlines it in', firmInk === keyNow.ink && usualInk === keyToday.ink && firmInk !== usualInk
    && Math.abs(Number(firmW) / Number(usualW) - keyNow.w / keyToday.w) < 0.03, `drawn ${firmInk} ${firmW} / ${usualInk} ${usualW}; keyed ${keyNow.ink} ${keyNow.w} / ${keyToday.ink} ${keyToday.w}`);
  // (each marked as seen, with its colour, where it shows in the frame; a house hidden behind what stands nearer the
  // eye, or standing past the frame, marked unseen, for the key to leave out. The eye is to the south-east, 40° off
  // the site's front: a low house just north-west of the site's 15 m block is hidden by it, one a little west of that
  // peeks out beside it)
  const hide = (extra: AxoScene['neighbours']) => withTemplate(templateFor('slides', 'kingfisher'), () => drawAxonometric({ ...scene(), neighbours: [...scene().neighbours, ...extra].map((nb) => ({ ...nb, edge: nb.edge ?? KF_TOWN.r2 })), focusM: 14 }, { x: 0, y: 0, w: 400, h: 280 }, 'tr'));
  const marks = (h: string) => [...h.matchAll(/<g data-neighbour="1"( data-unseen="1"| data-pen="(#[0-9a-f]{6})")[^>]*>/g)].map((m) => m[2] ?? 'unseen');
  const behind = hide([{ rings: [box(-20, 19, 4, 4)], heightM: 3, fill: '#e8a07a', edge: KF_TOWN.mixed }]), past = hide([{ rings: [box(-12, 100, 10, 10)], heightM: 6, fill: '#e8a07a', edge: KF_TOWN.mixed }]), inView = hide([{ rings: [box(-30, 25, 8, 8)], heightM: 3, fill: '#e8a07a', edge: KF_TOWN.mixed }]);
  check('kingfisher town: a neighbour hidden behind what stands nearer, or past the frame, is marked unseen; one in view, seen in its colour', marks(behind).includes('unseen') && !marks(behind).includes(KF_TOWN.mixed)
    && marks(past).includes('unseen') && !marks(past).includes(KF_TOWN.mixed) && marks(inView).includes(KF_TOWN.mixed), `behind ${marks(behind).join(' ')} | past ${marks(past).join(' ')} | in view ${marks(inView).join(' ')}`);
}

if (failures.length) {
  console.error(`${failures.length} failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('trees: all checks pass');
