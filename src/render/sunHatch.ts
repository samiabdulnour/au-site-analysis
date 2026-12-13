// Kingfisher's hours of sun, drawn as hatches.
//
// Z. 2026-12, of the Feasibility booklet's solar analysis: "on the other hand. the solar analysis - hours of sun on
// facade for kingfisher should be done more like heatmap hatches, not colours". Kingfisher is the line look: white
// paper and coloured lines. Its solar page was its one page of flat colour blocks, the seven bands of hours each a
// colour (facadeElevation.ts, sunBands). In Kingfisher's line look each band is a hatch instead, the same seven bands
// at the same hours, read as a heat map:
//
// - two inks, so the hours the Apartment Design Guide asks are seen at a glance: short of them Kingfisher's deep blue
//   (its site line's and its dimensions', axonometric.ts KF_LINE.deep), with them its terracotta (template.ts
//   F2.terracotta, the red of its palette); and the two lean opposite ways, the blue down to the right, the
//   terracotta up to the right, so a band's side is told with no colour at all;
// - the denser and heavier the hatch, the further from the hours asked: the terracotta thickens with the sun, to a
//   mesh for five hours and over; the blue thickens as the sun fails, to a mesh for none. The scale has two ends, as
//   the colours it replaces had (navy for no sun, the darkest of them, paling to the hours asked; then warming to
//   red): a single rise, the hatch denser with every hour from none to five, was weighed and not taken. No sun would
//   be its lightest hatch, next to the white of a blank wall, where it is the cell the page most needs seen; and
//   seven steps of one rise cannot be told apart in a cell of 1 to 3 mm (pitches a quarter apart read alike; even
//   0.92 against 0.58 mm did, two lines each, in an axonometry's cell of 1.1 mm), where three or four steps of each
//   ink can. Z. saw the page drawn so, blue under the hours asked and terracotta with them, each denser away from
//   them, and kept it: "kingfisher looks ok." No sun at all is the heaviest blue on the page, never blank paper: a
//   blank cell is a blank wall (no windows, not counted), left white and keyed so;
// - the single hatches step wide: the one next to the open hatch is half as wide again in its line and nearly twice
//   as close, three times the ink. In the smallest cell (a wall cell of an axonometry at 1:2 000, about 1.1 mm by
//   1.27 mm) the open hatch shows one or two lines and the next three, the dense one four or five; and where a
//   leaning cell cuts the next to two, it is told from the open one by its weight;
// - the two ends differ in their lines, not in their ink alone: no sun a fine close mesh, five hours and over a
//   bold wider one, so that a grey print keeps them apart;
// - a mesh is its ink's leaning lines and a second set square to them (30° from the page's level), never the same
//   lean mirrored. Two sets at 60° either way repeat together along the page's level every 0.58 of a pitch: drawn
//   one over the other by a PDF viewer at a screen's zoom (about 100 pixels to the inch, a pixel then being that
//   repeat) the field broke into light and dark stripes a few millimetres wide. Sets square to each other at 60° and
//   30° repeat together along no line of pixels and stay even at every zoom (test/feasibility-solar.mts draws them
//   as a viewer does and measures it);
// - every hatch is lines on one lattice of the page, in millimetres (SunHatchSet: a line where its distance from the
//   page's corner, across the hatch, is a whole number of pitches), so neighbouring cells of a band join into one
//   even field, in the strips, in the axonometries and across both; no pitch under 0.35 mm, which a page 2384 pixels
//   wide still holds (2 pixels), so a dense hatch settles into an even tone there and does not shimmer;
// - the leaning lines at 60° from the page's level: the axonometries' walls run at about 30° and stand upright, and
//   an option's own swatch is hatched at 45° and dashed, so a band's leaning lines lie along none of them;
// - drawn as lines cut to their cells (a clip path), never as an SVG pattern: Chromium prints a pattern as a coarse
//   picture, which blurs when the PDF is zoomed;
// - the line between two cells fine and pale, in the cell's own ink at half strength under its hatch: a black or a
//   blue grid over the hatches made graph paper of the page, and a blue one turned the terracotta fields mauve.
//
// The hatches are the Feasibility booklet's, in Kingfisher: the shared table of bands is as it was, so every other
// look and the site report draw as they did.

import { KF_LINE, kfLine } from './axonometric.js';
import { TEMPLATES, tint, shadeHex, deckLook, FLAMINGO_INKS } from './template.js';
import { sunBands } from './facadeElevation.js';

/** A box in a drawing's millimetres. */
export interface HatchBox { x0: number; y0: number; x1: number; y1: number }
/** One set of parallel lines: the way they lean, degrees up from the page's left-to-right; their pitch and their width, millimetres. */
export interface SunHatchSet { angle: number; pitch: number; width: number }
/** A band's hatch: its ink and its sets of lines, one set, or two for a mesh. */
export interface SunHatch { ink: string; sets: SunHatchSet[]; label: string }

/** Whether this render draws the hours of sun as hatches: Kingfisher's line look. */
export const sunHatched = (): boolean => kfLine() || flamingoSolar() === 'hatch';
/**
 * Flamingo's hours of sun, as Sami is shown them (FLAMINGO_SOLAR; Sami 2026-12-13: "maybe make it hatch. not sure
 * about white squares on facade"): `colour`, its colours in cells parted by white; `plain`, its colours with the
 * cells parted by a darker tone of each, no white; `overlay`, that with a hatch over it as Heron's greys have;
 * `hatch`, hatches on white as Kingfisher's, in Flamingo's navy short of the hours asked and its terracotta with them.
 * Null in the other looks.
 */
export const flamingoSolar = (): string | null => (deckLook().id === 'flamingo' ? process.env.FLAMINGO_SOLAR ?? 'overlay' : null);
/** A cell's parting line where Flamingo's cells are not parted by white: a darker tone of its colour. */
export const cellParting = (fill: string): string | null => (flamingoSolar() === 'plain' || flamingoSolar() === 'overlay' ? shadeHex(fill, 0.86) : null);

const KINGFISHER = TEMPLATES.find((t) => t.id === 'kingfisher')!;
/** The two inks: short of the hours asked, and with them. */
export const SUN_HATCH_INK = { cool: KF_LINE.deep, warm: KINGFISHER.siteMark!.ink };
/**
 * The drawing round the hatches, with no black in it. Z. 2026-12, of the page in its hatches: "kingfisher looks ok.
 * try to do drawing without black entirely". The hatches were Kingfisher's inks and everything round them the page's
 * black and greys: each wall's frame, the ground lines and corner ticks, the axonometries' edges, the dots, arrows,
 * rings and north points, and the drawing's own letters. They are inks of Kingfisher's line look now, as its other
 * drawings are (its floors: "for kingfisher use a bit thicker lines and no black. every line there should follow the
 * pallete", floorManner.ts; its town in coloured line, axonometric.ts KF_LINE), none made for this page:
 * - `frame`, what is built: a wall's outline in a strip, each step's, and the edges of an axonometry's walls and
 *   roofs, in the blue the line look outlines what is built in (KF_LINE.outline). Tried on Lidcombe's page beside
 *   the deep blue, the paler blue of a built edge, the firm blue and each field's own ink: the deep blue is the cool
 *   hatch's own, so a frame in it is one more line of a blue field, and over the ends of a terracotta hatch it turns
 *   all but black at the size of the preview; a frame in each field's own ink makes a tile of each wall and loses the
 *   corner between two walls of one ink; the outline blue is neither hatch's ink, lighter than both, and frames a
 *   field without being read as part of it. `wide`: its lines a quarter wider than the black's were, the paler ink
 *   to carry (0.1 mm of it is under a pixel of the preview). In a strip each wall's hatches stop a hair short of
 *   its frame, so the pale line is seen between two walls of one hatch too (SUN_JOINT_MM);
 * - `ink`, what is measured and said on the drawing: a strip's ground line and the ticks at its corners, the dot and
 *   arrow where it starts, a number's ring, the north point, and the drawing's letters (the way each wall looks, a
 *   number, N, a cell's hours where they are written), in the deep blue of the line look's site line and
 *   dimensions (KF_LINE.deep), 9 to 1 on white. `small`, `more` and `head`, the letters that were greys (a wall's
 *   share and a courtyard's word; the mark of a strip that goes on; the view and the scales over the columns), in
 *   it too, told from the rest by their size: the line look's lighter blues are under 4.5 to 1 on white, too faint
 *   for letters this small, but its firm blue, which is too near the deep blue to be told from it.
 * The page's own words stay the page's black, as in every look: its title, address, sentence and notes, each
 * row's name, storeys and page, the figures over each strip, the Apartment Design Guide's column and the keys' words.
 */
export const SUN_LINE = { frame: KF_LINE.outline, wide: 1.25, ink: KF_LINE.deep, small: KF_LINE.deep, more: KF_LINE.deep, head: KF_LINE.deep };
/**
 * Between a wall's hatches and its frame in a strip, a hair of white paper: this much inside the wall, all round it,
 * millimetres. The frames' blue is paler than both hatches (SUN_LINE.frame), and drawn straight on them it was lost
 * between two walls of one hatch: on Maroubra's page the walls with no sun that stand side by side (south, east, a
 * short return, east) read as one blue block at the size of the preview, where the black line had cut each wall
 * off. A darker line is no answer, the deep blue being that hatch's own ink; so the hatch stops short of the line
 * and the line stands in white on any field. Tried at a quarter, three tenths, three eighths and half a millimetre:
 * at a quarter the white each side of the line is under a pixel of the 2384 px preview, and a corner showed or not
 * by where it fell on the pixels; at three tenths it is a pixel and every corner is seen; at three eighths and a
 * half each wall is a tile in a gutter and a narrow wall loses much of its hatch. It is under the closest hatch's
 * pitch, so a wall loses less than a line of its hatch at each side; and inside the wall only, none of it laid on
 * the next wall or on its frame.
 */
export const SUN_JOINT_MM = 0.3;
/** No pitch under this, millimetres: what a page 2384 pixels wide still holds. */
export const SUN_HATCH_MIN_PITCH = 0.35;

/** How the lines lean: up to the right with the hours asked, down to the right short of them. */
const UP = 60, DOWN = -60;
/** The single hatches run from open, next to the hours asked, by a middling one where an ink has three, to dense. */
const OPEN = { pitch: 0.92, width: 0.09 }, MID = { pitch: 0.52, width: 0.15 }, DENSE = { pitch: 0.36, width: 0.16 };
/**
 * The end of each ink is a mesh, its leaning lines and a second set square to them: fine and close for no sun, bold
 * and wider for five hours and over, so the two ends differ in their lines and not in their ink alone.
 */
const MESH = { cool: { pitch: 0.4, width: 0.16 }, warm: { pitch: 0.52, width: 0.21 } };

/** The band an hour count falls in, 0 to 6: facadeElevation.ts bandOf's, by its place. */
export function sunBandIndex(h: number): number {
  const bands = sunBands();
  if (h <= 1e-9) return 0;
  const i = bands.slice(1).findIndex((b) => h < b.upTo - 1e-9);
  return i < 0 ? bands.length - 1 : i + 1;
}

/** The first band whose every cell has `hours` of sun or more: 2–3 h for the Apartment Design Guide's two hours. */
export function warmFrom(hours: number): number {
  const bands = sunBands();
  // (a band starts where the one before it ends; none ends at no hours)
  const i = bands.findIndex((_, k) => k > 0 && bands[k - 1].upTo >= hours - 1e-9);
  return i < 0 ? bands.length - 1 : Math.max(1, i);
}

/**
 * The seven hatches, in the bands' order (none, under 1 h, 1–2 h, 2–3 h, 3–4 h, 4–5 h, 5 h and over), for a page
 * that asks `hours` of sun: the bands short of them in the blue, leaning down; those with them in the terracotta,
 * leaning up; in each ink the band next to the hours asked the most open, the next denser and heavier, and the last
 * (none; five hours and over) a mesh, its leaning lines and a second set square to them.
 */
export function sunHatches(hours = 2): SunHatch[] {
  const labels = sunBands().map((b) => b.label), n = labels.length, from = warmFrom(hours);
  // (the k-th of `of` single hatches, open to dense by way of the middling one: between two of the three, each pitch
  // the same share of the one before)
  const step = (k: number, of: number) => {
    const t = of > 1 ? k / (of - 1) : 0, [a, b, u] = t <= 0.5 ? [OPEN, MID, t * 2] : [MID, DENSE, t * 2 - 1];
    return { pitch: Math.round(a.pitch * (b.pitch / a.pitch) ** u * 100) / 100, width: Math.round((a.width + (b.width - a.width) * u) * 100) / 100 };
  };
  return labels.map((label, i) => {
    const inks = flamingoSolar() === 'hatch' ? { cool: FLAMINGO_INKS.navy, warm: FLAMINGO_INKS.peachDeepInk } : SUN_HATCH_INK;
    const sunny = i >= from, ink = sunny ? inks.warm : inks.cool, lean = sunny ? UP : DOWN;
    // (the second set of a mesh square to its leaning lines: 30° from the page's level, the other way)
    if (i === 0 || i === n - 1) { const m = sunny ? MESH.warm : MESH.cool; return { ink, label, sets: [{ angle: lean, ...m }, { angle: lean - Math.sign(lean) * 90, ...m }] }; }
    // (how far from the hours asked, and how many single hatches its ink has)
    const k = sunny ? i - from : from - 1 - i, of = sunny ? n - 1 - from : from - 1;
    return { ink, label, sets: [{ angle: lean, ...step(k, of) }] };
  });
}

/**
 * Heron's hours of sun: its greys (facadeElevation.ts HERON_GREY) with a hatch over them. Sami 2026-12, of the page in
 * greys alone: "its not ideal. not visible enough. can you introduce some hatch?". Seven greys side by side were too
 * near to tell apart in a cell, so each band but the two ends carries a fine hatch as well as its grey:
 * - no sun is the darkest grey, plain; five hours and over the palest, plain;
 * - short of the Apartment Design Guide's two hours (under 1 h, 1–2 h) white lines leaning down to the right on dark
 *   greys; with them (2–3 h, 3–4 h, 4–5 h) black lines leaning up to the right on pale greys, so the side of the two
 *   hours is told by the lean and the ink at a glance, as Kingfisher's are;
 * - each band reads lighter than the one before, hatch and grey together: the white lines thicken with the sun (open
 *   under 1 h, close at 1–2 h), the black lines thin with it (close at 2–3 h, open at 4–5 h).
 * Lines on the page's lattice, cut to their cells (hatchField), as Kingfisher's.
 */
export function heronSunHatches(hours = 2, dark = TEMPLATES.find((t) => t.id === 'heron')!.ink): SunHatch[] {
  const labels = sunBands().map((b) => b.label), n = labels.length, from = warmFrom(hours);
  const white = ['#ffffff'], black = dark;
  // (the single hatches on each side, from the band next to the two hours outwards)
  const cool = [{ pitch: 0.55, width: 0.13 }, { pitch: 0.95, width: 0.1 }], warm = [{ pitch: 0.55, width: 0.12 }, { pitch: 0.78, width: 0.1 }, { pitch: 1.05, width: 0.08 }];
  return labels.map((label, i) => {
    if (i === 0 || i === n - 1) return { ink: i === 0 ? white[0] : black, label, sets: [] };
    const sunny = i >= from, k = sunny ? i - from : from - 1 - i, list = sunny ? warm : cool;
    return { ink: sunny ? black : white[0], label, sets: [{ angle: sunny ? UP : DOWN, ...list[Math.min(k, list.length - 1)] }] };
  });
}
/** The hatches drawn over the hours' colours, where a look draws both: Heron's; none elsewhere. */
export const sunOverlay = (hours = 2): SunHatch[] => (deckLook().id === 'heron' && !kfLine() ? heronSunHatches(hours) : flamingoSolar() === 'overlay' ? heronSunHatches(hours, FLAMINGO_INKS.navy) : []);

/** The fine line between cells: the cell's own ink at half strength, so a field keeps its one hue. */
export const sunGridInk = (band: SunHatch): string => tint(band.ink, 0.5);
/** That line's width in the strips and in the axonometries, millimetres. */
export const SUN_GRID_MM = { strip: 0.06, axo: 0.04 };

const n3 = (v: number) => (Math.round(v * 1000) / 1000).toString();

/**
 * A set's lines across a box, as a path: each line of the page's lattice that crosses the box, from edge to edge. The
 * box is in the drawing's own millimetres; `origin` is where the drawing's corner stands on the page, so two drawings
 * on a page share the lattice.
 */
export function hatchLinesD(set: SunHatchSet, box: HatchBox, origin = { x: 0, y: 0 }): string {
  const a = (set.angle * Math.PI) / 180;
  // (the line's way, y down the page; and across it)
  const d = { x: Math.cos(a), y: -Math.sin(a) }, n = { x: Math.sin(a), y: Math.cos(a) };
  const cs = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => (x + origin.x) * n.x + (y + origin.y) * n.y);
  const lo = Math.ceil(Math.min(...cs) / set.pitch - 1e-9), hi = Math.floor(Math.max(...cs) / set.pitch + 1e-9);
  const out: string[] = [];
  for (let k = lo; k <= hi; k++) {
    // (the line's foot from the page's corner, in the drawing's millimetres; cut to the box along its way)
    const px = k * set.pitch * n.x - origin.x, py = k * set.pitch * n.y - origin.y;
    let t0 = -Infinity, t1 = Infinity;
    for (const [p, dd, a0, a1] of [[px, d.x, box.x0, box.x1], [py, d.y, box.y0, box.y1]] as const) {
      if (Math.abs(dd) < 1e-12) { if (p < a0 - 1e-9 || p > a1 + 1e-9) { t0 = 1; t1 = 0; } continue; }
      const u = (a0 - p) / dd, v = (a1 - p) / dd;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    if (t1 - t0 < 1e-6) continue;
    out.push(`M${n3(px + d.x * t0)},${n3(py + d.y * t0)}L${n3(px + d.x * t1)},${n3(py + d.y * t1)}`);
  }
  return out.join('');
}

/**
 * A band's hatch over a field: its lines across the field's box, cut to the field (`clipD`, a path of the cells it
 * covers, in the drawing's millimetres; a shape drawn inside a cell is a gap in the hatch there, as for a figure).
 * `id` names its clip path, one on the page.
 */
export function hatchField(scale: SunHatch[], band: number, clipD: string, box: HatchBox, id: string, origin = { x: 0, y: 0 }): string {
  const h = scale[band];
  if (!h || !clipD || !h.sets.length) return '';
  const lines = h.sets.map((s) => `<path data-hatch-set="${s.angle}/${s.pitch}/${s.width}" d="${hatchLinesD(s, box, origin)}" fill="none" stroke="${h.ink}" stroke-width="${s.width}"/>`).join('');
  return `<clipPath id="${id}"><path d="${clipD}" clip-rule="evenodd"/></clipPath><g data-sun-hatch="${band}" clip-path="url(#${id})">${lines}</g>`;
}

/** The key's width and height, millimetres: its swatches and, under them, which ink is which side of the hours asked. */
export const SUN_HATCH_KEY_W = 122, SUN_HATCH_KEY_H = 7;
/**
 * The key to the hatches: a row of swatches as sunBandKey's is, each a box of its band's hatch, finely outlined, with
 * its hours; and under the row a fine rule in each ink, from its first swatch to its last, saying which side of the
 * hours asked it is and which way its hatches run.
 */
export function sunHatchKey(x: number, y: number, hours = 2, id = 'sun-key'): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const scale = sunHatches(hours), from = warmFrom(hours), W = 4.6, H = 3;
  // (each swatch as far along as the words before it need, the two inks a little apart)
  const wide = (label: string) => W + 1 + label.length * 1.3, GAP = 3, APART = 2.5;
  const at: number[] = [];
  scale.reduce((x0, b, i) => { const xi = x0 + (i === from ? APART : 0); at.push(xi); return xi + wide(b.label) + GAP; }, x);
  const swatches = scale.map((b, i) => {
    const x0 = at[i], box = { x0, y0: y, x1: x0 + W, y1: y + H };
    const d = `M${n3(box.x0)},${n3(box.y0)}H${n3(box.x1)}V${n3(box.y1)}H${n3(box.x0)}Z`;
    return `<g data-sun-key-band="${i}">${hatchField(scale, i, d, box, `${id}-${i}`)}<path d="${d}" fill="none" stroke="${b.ink}" stroke-width="0.1"/><text x="${(x0 + W + 1).toFixed(2)}" y="${(y + 2.4).toFixed(2)}" font-size="2.2">${esc(b.label)}</text></g>`;
  }).join('');
  // (each side's rule under its swatches and their words, a tick up at each end; its words under its start, in
  // full where they end before the next side starts. The hours they say are where the inks turn, the end of a band:
  // the hours asked, but for a rule between two bands, 2.5 hours, whose band of 2–3 h is drawn short of it)
  const turn = sunBands()[from - 1].upTo, hWord = `${turn % 1 ? turn.toFixed(1) : turn} h`;
  const side = (name: string, i0: number, i1: number, ink: string, words: string, more: string) => {
    const x0 = at[i0], x1 = at[i1] + wide(scale[i1].label), ry = y + H + 1, room = (i1 + 1 < scale.length ? at[i1 + 1] - 1.5 : x + SUN_HATCH_KEY_W) - x0;
    const said = (words + more).length * 1.35 <= room ? words + more : words;
    return `<g data-sun-key-side="${name}"><path d="M${n3(x0)},${n3(ry - 0.5)}V${n3(ry)}H${n3(x1)}V${n3(ry - 0.5)}" fill="none" stroke="${ink}" stroke-width="0.2"/><text x="${x0.toFixed(2)}" y="${(ry + 2.2).toFixed(2)}" font-size="1.9" letter-spacing="0.15">${esc(said)}</text></g>`;
  };
  return swatches + side('short', 0, from - 1, scale[0].ink, `UNDER ${hWord}`, ': DENSER HATCH, LESS SUN') + side('sun', from, scale.length - 1, scale[scale.length - 1].ink, `${hWord} OR MORE`, ': DENSER HATCH, MORE SUN');
}
