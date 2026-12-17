// The atlas kit: the five ink families of the office's palette, the
// patterns that tell categories apart inside one family, and the chart
// blocks of the feasibility template (Z. 2026-10).
//
// One family per topic, at most five in the book. Inside a family a
// category is told by its pattern — a tint, vertical lines, horizontal
// lines, dots, waves — not by a lighter or darker shade. Patterns are drawn
// as clipped vector strokes, not SVG <pattern>s, which Chromium rasterises
// blurrily in the printed PDF.

import { esc } from './chrome.js';
import { tint, mix, shadeHex, inkFor, vivid, deckFamilies, deckLook, tpl, HERON_ACCENT, FLAMINGO_INKS, type Category, type InkFamily, type InkFamilyName } from './template.js';
import { rampColours } from './terrainMap.js';
import { ditherShape, groundDensity } from './dither.js';
import { frameOn, onLayout } from './slideFrame.js';

export type Family = InkFamilyName;

/**
 * The five families, in the active style (template.ts deckFamilies()): read
 * through a proxy, so `INK.red.line` is the line of the style the page is
 * being drawn in, however early the reading was written down. A fill that
 * copies the values out (`{ ink: INK.red.line }`) holds them, so such fills
 * are made inside the page, not at the top of the module.
 */
export const INK: Record<Family, InkFamily> = new Proxy({} as Record<Family, InkFamily>, {
  get: (_t, fam: string) => new Proxy({} as InkFamily, { get: (_f, key: string) => deckFamilies()[fam as Family][key as keyof InkFamily] }),
});

/** A fill: a ground tint, an optional pattern of strokes over it, an optional outline. Sizes in map millimetres. */
export interface Fill {
  bg?: string;
  /** The ground's opacity, where it lies over a photograph; opaque where unset. */
  opacity?: number;
  /** Vertical lines, horizontal lines, dots, waves; or the context sheet's textures, a diagonal hatch (falling to the right; `rise` the other way) and a cross-hatch. */
  kind?: 'vlines' | 'hlines' | 'dots' | 'waves' | 'hatch' | 'rise' | 'cross';
  ink?: string;
  step?: number;
  w?: number;
  outline?: string;
  outlineW?: number;
  dash?: string;
  /** How overlapping parts of the shape fill: evenodd (holes) by default, nonzero to union them. */
  rule?: 'evenodd' | 'nonzero';
  /** The ground as a bitmap of dots (render/dither.ts) over `bg`: their ink, their density (0 to 1) and the grid's cell, mm. */
  dots?: { ink: string; k: number; cell: number };
}

type Box = { x0: number; y0: number; x1: number; y1: number };

/** Heron's zone hatches in the decks: black, and this fraction of the spacing its A1 site sheet draws them at. */
const MONO_HATCH_INK = '#1a1a1a', MONO_HATCH_SCALE = 0.85;

/** Every pattern drawn this much coarser than its fill says, and its strokes this much heavier: open enough at print size to tell one pattern from the next. */
export const PATTERN_SCALE = 1.7, PATTERN_WEIGHT = 1.35;

/** The strokes of a pattern over a box, scaled by k (k > 1 draws finer, for a reduced swatch). */
function strokes(f: Fill, bb: Box, k = 1): string {
  if (!f.kind || !f.ink) return '';
  const step = ((f.step ?? 0.8) * PATTERN_SCALE) / k, w = ((f.w ?? 0.18) * PATTERN_WEIGHT) / k;
  const out: string[] = [];
  if (f.kind === 'vlines') {
    for (let x = bb.x0 + step / 2; x <= bb.x1; x += step) out.push(`M${x.toFixed(2)},${bb.y0.toFixed(2)}V${bb.y1.toFixed(2)}`);
    return `<path d="${out.join('')}" stroke="${f.ink}" stroke-width="${w.toFixed(3)}" fill="none"/>`;
  }
  if (f.kind === 'hlines') {
    for (let y = bb.y0 + step / 2; y <= bb.y1; y += step) out.push(`M${bb.x0.toFixed(2)},${y.toFixed(2)}H${bb.x1.toFixed(2)}`);
    return `<path d="${out.join('')}" stroke="${f.ink}" stroke-width="${w.toFixed(3)}" fill="none"/>`;
  }
  if (f.kind === 'hatch' || f.kind === 'cross' || f.kind === 'rise') {
    // the context sheet's textures: a hatch falling to the right, crossed for the cross-hatch; or rising
    const h = bb.y1 - bb.y0;
    if (f.kind !== 'rise') for (let o = bb.x0 - h; o <= bb.x1; o += step) out.push(`M${o.toFixed(2)},${bb.y0.toFixed(2)}L${(o + h).toFixed(2)},${bb.y1.toFixed(2)}`);
    if (f.kind !== 'hatch') for (let o = bb.x0 - h; o <= bb.x1; o += step) out.push(`M${o.toFixed(2)},${bb.y1.toFixed(2)}L${(o + h).toFixed(2)},${bb.y0.toFixed(2)}`);
    return `<path d="${out.join('')}" stroke="${f.ink}" stroke-width="${w.toFixed(3)}" fill="none"/>`;
  }
  if (f.kind === 'dots') {
    let row = 0;
    for (let y = bb.y0 + step / 2; y <= bb.y1; y += step, row++)
      for (let x = bb.x0 + (row % 2 ? step : step / 2); x <= bb.x1; x += step) out.push(`M${x.toFixed(2)},${y.toFixed(2)}h0`);
    return `<path d="${out.join('')}" stroke="${f.ink}" stroke-width="${(w * 2).toFixed(3)}" stroke-linecap="round" fill="none"/>`;
  }
  // waves: a sine every step, amplitude a third of the step
  const amp = step / 3, wl = step * 2;
  for (let y = bb.y0 + step / 2; y <= bb.y1 + amp; y += step) {
    let d = `M${bb.x0.toFixed(2)},${y.toFixed(2)}`;
    for (let x = bb.x0; x < bb.x1; x += wl) d += `q${(wl / 4).toFixed(2)},${(-amp).toFixed(2)} ${(wl / 2).toFixed(2)},0t${(wl / 2).toFixed(2)},0`;
    out.push(d);
  }
  return `<path d="${out.join('')}" stroke="${f.ink}" stroke-width="${w.toFixed(3)}" fill="none"/>`;
}

/** A chart's dotted grid: grey, or in Kingfisher (no grey lines, Sami 2026-12-15) the teal of its lots (minimap.ts KF_MAP.lot). */
export const gridInk = () => (deckLook().id === 'kingfisher' && process.env.KINGFISHER_FILLS !== 'on' ? '#7fbcc0' : '#878787');
let uid = 0;
/** A shape (an SVG path `d`) filled after the kit: ground, pattern clipped to the shape, outline. */
export function fillShape(d: string, bb: Box, f: Fill, k = 1): string {
  const id = `ak${++uid}`;
  const pad = 1;
  const box = { x0: bb.x0 - pad, y0: bb.y0 - pad, x1: bb.x1 + pad, y1: bb.y1 + pad };
  const rule = f.rule ?? 'evenodd';
  return (f.bg ? `<path d="${d}" fill="${f.bg}"${f.opacity !== undefined && f.opacity < 1 ? ` fill-opacity="${f.opacity.toFixed(2)}"` : ''} fill-rule="${rule}"/>` : '') +
    (f.dots ? ditherShape(d, f.dots.cell / k, f.dots.k, f.dots.ink, box, ' data-ground-dots="1"') : '') +
    (f.kind ? `<clipPath id="${id}"><path d="${d}" clip-rule="${rule}"/></clipPath><g clip-path="url(#${id})">${strokes(f, box, k)}</g>` : '') +
    (f.outline ? `<path d="${d}" fill="none" stroke="${f.outline}" stroke-width="${((f.outlineW ?? 0.25) / k).toFixed(3)}"${f.dash ? ` stroke-dasharray="${f.dash}"` : ''} fill-rule="${rule}"/>` : '');
}

/**
 * A land-use category of the active template as a fill of the kit: its tint
 * over the paper (or, over a photograph, at its own opacity), its texture in
 * its texture ink, its contour. The deck's maps, bars and swatches then show a
 * zone as the context sheet of the same style shows it.
 */
/** Whether a colour is a grey: its channels within 6% of each other, neither white nor black. */
const isGreyInk = (hex: string): boolean => {
  const h = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) < 16 && Math.max(r, g, b) > 10 && Math.min(r, g, b) < 250;
};
export function categoryFill(c: Category, ground: 'paper' | 'aerial' = 'paper', tintScale = 1, dotCell?: number): Fill {
  // A category with a hatch of its own (Heron's, black and white): no shade, the pattern alone in black on the paper,
  // as its site sheet draws the zone, at the deck's smaller scale.
  if (c.hatch && deckLook().id === 'heron') {
    const h = c.hatch;
    const kind: Fill['kind'] = h.kind === 'dots' ? 'dots' : h.kind === 'cross' ? 'cross' : h.dir === 'up' ? 'vlines' : h.dir === 'flat' ? 'hlines' : h.dir === 'rise' ? 'rise' : 'hatch';
    return { bg: '#ffffff', kind, ink: MONO_HATCH_INK, step: h.kind === 'dots' ? 0.75 : ((h.step ?? 1.6) * MONO_HATCH_SCALE) / PATTERN_SCALE, w: h.kind === 'dots' ? 0.17 : 0.09, outline: MONO_HATCH_INK, outlineW: 0.18 };
  }
  const op = Math.min(1, c.opacity * tintScale);
  // On paper, where the caller asks (the report, for a template with groundDots): the ground as a bitmap of dots in the
  // family's strong colour on white, as the context sheet lays it; a dot texture over dots would only muddy them.
  const dotted = !!dotCell && ground === 'paper' && c.id !== 'water';
  // (Kingfisher in line, no grey: a grey family's dots, the industrial zone's, in its town's violet)
  const dotInk0 = c.figure ?? c.stroke ?? c.textureColor ?? c.fill;
  const dotInk = deckLook().id === 'kingfisher' && process.env.KINGFISHER_FILLS !== 'on' && isGreyInk(dotInk0) ? '#8a78cc' : dotInk0;
  const f: Fill = dotted ? { bg: '#ffffff', dots: { ink: dotInk, k: groundDensity(c.fill, dotInk, op), cell: dotCell! } }
    : ground === 'paper' ? { bg: tint(c.fill, op) } : { bg: c.fill, opacity: op };
  if (c.texture && !(dotted && c.texture === 'dots')) {
    f.kind = c.texture === 'dots' ? 'dots' : c.texture === 'cross' ? 'cross' : 'hatch';
    f.ink = c.textureColor ?? c.stroke ?? c.fill;
    // the context sheet's steps (1.7 mm dots, 1.6 mm hatch, 2.0 mm cross-hatch) and its 0.22 mm line, through the kit's scaling
    f.step = c.texture === 'dots' ? 0.75 : c.texture === 'cross' ? 1.18 : 0.94;
    f.w = c.texture === 'dots' ? 0.22 : 0.16;
  }
  if (c.stroke) { f.outline = c.stroke; f.outlineW = 0.3; }
  return f;
}

/** The key's swatch for a fill, in the legend's 5 × 3.6 box, drawn at the map's density (the box prints 1.54× larger). */
export function swatchOf(f: Fill): string {
  return fillShape('M0,0.4H5V3.2H0Z', { x0: 0, y0: 0.4, x1: 5, y1: 3.2 }, f, 1.54);
}

/**
 * A fill as a chart draws it: a flat tone, never a pattern (Z. 2026-11: the
 * patterns do not read at a bar's size; every chart is full fills, told apart
 * by tone). A patterned fill becomes its pattern's ink at an opacity that
 * stands for the pattern's weight, over the paper; its outline stays.
 */
export function chartFill(f: Fill): Fill {
  // a ground of dots: their ink at their density, flat
  if (f.dots) { const { dots, kind: _k, ink: _i, step: _s, w: _w, ...rest } = f; return { ...rest, bg: dots.ink, opacity: dots.k }; }
  if (!f.kind) return f;
  const { kind, ink, step: _step, w: _w, opacity: _opacity, ...rest } = f;
  // the pattern's weight as the tone, whatever the ground's own opacity was (a category of dots alone has none)
  return { ...rest, bg: ink ?? f.bg, opacity: kind === 'cross' ? 0.75 : kind === 'dots' ? 0.35 : 0.5 };
}

/** A bar in a chart, filled after the kit: as a flat tone (chartFill). */
export function barOf(x: number, y: number, w: number, h: number, f: Fill): string {
  if (w <= 0) return '';
  return fillShape(`M${x.toFixed(2)},${y.toFixed(2)}h${w.toFixed(2)}v${h.toFixed(2)}h${(-w).toFixed(2)}Z`, { x0: x, y0: y, x1: x + w, y1: y + h }, chartFill(f));
}

// ---- the template's chart blocks, flowed down the right column (277.7 → 407 mm, render/slideFrame.ts) ----

const PT = 25.4 / 72;
const S6 = 6 * PT;
const S8 = 8 * PT;
// the slides' frame, or the booklet's spread as it was (75.33 → 198 mm, the bars' column at 138.67)
let W = 129.3;             // the column
let TRACK = 66.45;         // the bars' column: the column's second half, 344.15 on the page
let SPAN = 62.76;          // its width

/** The width of a 6 pt tracked label, near enough to keep it inside the column. */
const labelW = (text: string) => text.length * 1.36 + 0.4;

/** A tick's figure: the first from its gridline, the last back from it, so neither leaves the column; the rest centred. */
const tickAnchor = (v: number, max: number): 'start' | 'middle' | 'end' => (v === 0 ? 'start' : Math.abs(v - max) < 1e-9 ? 'end' : 'middle');

/**
 * The axis a bar chart needs so that every value stands after its bar and inside the column (Z. 2026-11): the given
 * one where all fit, else the round axis that leaves each its room. A value too long for even half the bars' column
 * is left out of the reckoning; it goes inside its bar.
 */
function roomForValues(rows: { value: number; label: string }[], max: number, step: number, unit = ''): { max: number; step: number } {
  let need = max;
  for (const r of rows) {
    const room = W - TRACK - 1 - labelW(`${r.label}${unit}`);
    if (room < SPAN * 0.5 || r.value <= 0) continue;
    need = Math.max(need, (r.value * SPAN) / room);
  }
  return need > max + 1e-9 ? niceAxis(need) : { max, step };
}

const txt = (x: number, top: number, text: string, anchor: 'start' | 'middle' | 'end' = 'start') =>
  `<text x="${x.toFixed(2)}" y="${(top + 0.905 * S6).toFixed(2)}" text-anchor="${anchor}" font-size="${S6.toFixed(3)}" letter-spacing="${(0.09 * S6).toFixed(3)}" fill="#000000">${esc(text)}</text>`;

const svg = (h: number, inner: string) =>
  `<svg width="${W}mm" height="${h.toFixed(2)}mm" viewBox="0 0 ${W} ${h.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible" font-family="Arial, 'Liberation Sans', sans-serif">${inner}</svg>`;

/** A head as the template sets it: 10 pt, a hairline 6.2 mm under its top; a second head over the bars' column when given. */
export const zHead = (left: string, right?: string) =>
  `<div class="zh"><span>${esc(left)}</span>${right ? `<span style="left:${TRACK}mm">${esc(right)}</span>` : ''}</div>`;

export interface BarRow { name: string; value: number; label: string; fill: Fill }

/** The template's bar chart: names down the left, a scale over the right column, dotted gridlines, the value after each bar. */
export function zBars(rows: BarRow[], max0: number, step0: number, opts: { ref?: { value: number; label: string; ink: string } } = {}): string {
  const AXIS = 6.3, ROWS = AXIS + 3.7, ROWH = 3.95, BAR = 1.65;
  const { max, step } = roomForValues(rows, max0, step0);
  const X = (v: number) => TRACK + (Math.min(v, max) / max) * SPAN;
  const h = ROWS + rows.length * ROWH;
  const g: string[] = [];
  const gy0 = ROWS - 0.6, gy1 = ROWS + rows.length * ROWH - 0.15;
  // Each value after its bar, inside the column; only one too long to fit there at all goes inside the bar's end. Its
  // letters alone, with no white outline round them (Z. 2026-11: "don't do white outlines on texts"): a gridline or
  // the reference's line that would run through them stops short of them instead (`gaps`).
  const labels = rows.map((r, i) => {
    const top = ROWS + i * ROWH, end = X(r.value), inside = end + 1 + labelW(r.label) > W + 0.01, x0 = inside ? end - 1 - labelW(r.label) : end + 1.0;
    return { top, end, inside, x0, x1: x0 + labelW(r.label) };
  });
  const gaps = (x: number, y0: number, y1: number): string => {
    let d = '', at = y0;
    for (const lb of labels) {
      if (x < lb.x0 - 0.4 || x > lb.x1 + 0.4) continue;
      const a = lb.top - 0.1, b = lb.top + 2.6;
      if (a > at) d += `M${x.toFixed(2)},${at.toFixed(2)}V${a.toFixed(2)}`;
      at = Math.max(at, b);
    }
    return at < y1 ? `${d}M${x.toFixed(2)},${at.toFixed(2)}V${y1.toFixed(2)}` : d;
  };
  for (let v = 0; v <= max + 1e-9; v += step) {
    g.push(txt(X(v), AXIS, String(Math.round(v * 10) / 10), tickAnchor(v, max)));
    g.push(`<path d="${gaps(X(v), gy0, gy1)}" fill="none" stroke="${gridInk()}" stroke-width="0.18" stroke-linecap="round" stroke-dasharray="0 0.36"/>`);
  }
  if (opts.ref) {
    const x = X(opts.ref.value);
    g.push(`<path d="${gaps(x, gy0 - 1, gy1 + 0.6)}" fill="none" stroke="${opts.ref.ink}" stroke-width="0.3" stroke-dasharray="0.9 0.6"/>`);
  }
  rows.forEach((r, i) => {
    const { top, end, inside } = labels[i];
    g.push(txt(0, top, r.name));
    g.push(barOf(TRACK - 0.09, top + 0.6, Math.max(0, end - TRACK + 0.09), BAR, r.fill));
    g.push(txt(inside ? end - 1 : end + 1.0, top, r.label, inside ? 'end' : 'start'));
  });
  if (opts.ref) {
    const x = X(opts.ref.value);
    const lw = labelW(opts.ref.label);
    g.push(txt(x, gy1 + 1.2, opts.ref.label, x + lw / 2 > W ? 'end' : x - lw / 2 < TRACK ? 'start' : 'middle'));
  }
  return svg(h + (opts.ref ? 4 : 0), g.join(''));
}

/** An 8 pt word, tracked as the template's tables are. */
const fit8 = (text: string, room: number) => {
  const max = Math.floor(room / 1.72);
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).replace(/[\s,;:·(–-]+$/, '')}…` : text;
};
const txt8 = (x: number, top: number, text0: string, room = 61.8) => { const text = fit8(text0, room); return `<text x="${x.toFixed(2)}" y="${(top + 0.905 * S8).toFixed(2)}" font-size="${S8.toFixed(3)}" letter-spacing="${(0.06 * S8).toFixed(3)}" fill="#000000">${esc(text)}</text>`; };

/** Label and figure pairs (Sami's template, 2026-12): 8 pt, the label over the figure; two columns, the second on the column's second half. */
export function zFigures(left: [string, string][], right: [string, string][] = [], rowH = 7.4): string {
  const g: string[] = [];
  if (!frameOn()) {
    left.forEach(([l, v], i) => g.push(txt(0, 6.3 + i * rowH, l), txt(0, 8.8 + i * rowH, v)));
    right.forEach(([l, v], i) => g.push(txt(TRACK, 6.3 + i * rowH, l), txt(TRACK, 8.8 + i * rowH, v)));
    return svg(6.3 + Math.max(left.length, right.length) * rowH, g.join(''));
  }
  const r = Math.max(rowH, 8.6);
  left.forEach(([l, v], i) => g.push(txt8(0, 6.3 + i * r, l), txt8(0, 10.1 + i * r, v)));
  right.forEach(([l, v], i) => g.push(txt8(TRACK, 6.3 + i * r, l), txt8(TRACK, 10.1 + i * r, v)));
  return svg(6.3 + Math.max(left.length, right.length) * r, g.join(''));
}

/** The template's nested circles, each true to its quantity, dashed, labelled inside; drawn in the left half. */
export function zCircles(items: { value: number; label: string; sub: string; fill: Fill }[], r0 = 24): string {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const max = Math.max(1e-9, ...sorted.map((i) => i.value));
  const CX = 29.6, TOPPAD = 6.3, BOTTOM = TOPPAD + 2 * r0;
  const circ = sorted.map((it, k) => { const r = r0 * Math.sqrt(it.value / max); const cy = BOTTOM - k * 4.5 - r; return { ...it, r, cy, top: cy - r }; });
  const g: string[] = [];
  circ.forEach((c) => g.push(fillShape(`M${(CX - c.r).toFixed(2)},${c.cy.toFixed(2)}a${c.r.toFixed(2)},${c.r.toFixed(2)} 0 1,0 ${(2 * c.r).toFixed(2)},0a${c.r.toFixed(2)},${c.r.toFixed(2)} 0 1,0 ${(-2 * c.r).toFixed(2)},0Z`, { x0: CX - c.r, y0: c.cy - c.r, x1: CX + c.r, y1: c.cy + c.r }, c.fill)));
  circ.forEach((c, k) => {
    const mid = k < circ.length - 1 ? (c.top + circ[k + 1].top) / 2 : c.cy;
    g.push(txt(CX, mid - 2.3, c.label, 'middle'), txt(CX, mid + 0.2, c.sub, 'middle'));
  });
  return svg(BOTTOM + 1, g.join(''));
}

/** A round axis for a maximum: the tightest round top over the data with three to six steps (14 → 0–15, 45 → 0–50). */
export function niceAxis(maxValue: number): { max: number; step: number } {
  const v = Math.max(maxValue, 1e-9);
  let best: { max: number; step: number } | null = null;
  for (let e = Math.floor(Math.log10(v)) - 2; e <= Math.floor(Math.log10(v)) + 1; e++) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * 10 ** e;
      const n = Math.ceil(v / step - 1e-9);
      if (n < 3 || n > 6) continue;
      const max = n * step;
      if (!best || max < best.max - 1e-9 || (Math.abs(max - best.max) < 1e-9 && step > best.step)) best = { max, step };
    }
  }
  return best ?? { max: v, step: v / 4 };
}

/** The template's 6 pt word, and its column-wide SVG, for blocks drawn outside the kit. */
export const z6 = txt;
export const zSvg = svg;
export let Z_W = W;
export let Z_TRACK = TRACK;
// (the column's measures follow the layout: render/slideFrame.ts)
onLayout(() => { const fr = frameOn(); W = fr ? 129.3 : 122.67; TRACK = fr ? 66.45 : 63.34; SPAN = fr ? 62.76 : 59.24; Z_W = W; Z_TRACK = TRACK; });

/** Spans on a time axis: a document from the year it began to the year it ends (or the axis' end, open), a dashed line at today. */
export function zSpans(rows: { name: string; from: number; to?: number; fill: Fill }[], y0: number, y1: number, now?: number): string {
  const AXIS = 6.3, ROWS = AXIS + 3.7, ROWH = 3.95, BAR = 1.65;
  // the open end's arrow (1.5 mm) stays inside the column
  const X = (y: number) => TRACK + ((Math.max(y0, Math.min(y1, y)) - y0) / (y1 - y0)) * (SPAN - 1.6);
  const g: string[] = [];
  const gy0 = ROWS - 0.6, gy1 = ROWS + rows.length * ROWH - 0.15;
  const step = y1 - y0 > 30 ? 10 : 5;
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    g.push(txt(X(y), AXIS, String(y), X(y) + labelW(String(y)) / 2 > W ? 'end' : 'middle'));
    g.push(`<line x1="${X(y).toFixed(2)}" y1="${gy0.toFixed(2)}" x2="${X(y).toFixed(2)}" y2="${gy1.toFixed(2)}" stroke="${gridInk()}" stroke-width="0.18" stroke-linecap="round" stroke-dasharray="0 0.36"/>`);
  }
  rows.forEach((r, i) => {
    const top = ROWS + i * ROWH;
    g.push(txt(0, top, r.name));
    const a = X(r.from), b = X(r.to ?? y1);
    g.push(barOf(a, top + 0.6, Math.max(0.6, b - a), BAR, r.fill));
    if (r.to === undefined) g.push(`<path d="M${(b + 0.3).toFixed(2)},${(top + 0.25).toFixed(2)}l1.2,1.18l-1.2,1.18z" fill="#000000"/>`);
  });
  if (now !== undefined) {
    const x = X(now);
    g.push(`<line x1="${x.toFixed(2)}" y1="${(gy0 - 1).toFixed(2)}" x2="${x.toFixed(2)}" y2="${(gy1 + 0.6).toFixed(2)}" stroke="#000000" stroke-width="0.3" stroke-dasharray="0.9 0.6"/>`);
    g.push(txt(x, gy1 + 1.2, 'today', 'middle'));
  }
  return svg(gy1 + (now !== undefined ? 5 : 1), g.join(''));
}

/** Paired bars: the place against its benchmark on each row, the place's fill above the benchmark's, a key in the axis row. */
export function zPairs(rows: { name: string; a: number; b: number }[], max0: number, step0: number, keys: [string, string], fa: Fill, fb: Fill, unit = ' %'): string {
  const AXIS = 6.3, ROWS = AXIS + 4.6, BAR = 1.5, GAP = 0.9, ROWH = 2 * BAR + GAP + 2.6;
  const { max, step } = roomForValues(rows.flatMap((r) => [r.a, r.b]).map((v) => ({ value: v, label: fmtShort(v) })), max0, step0, unit);
  const X = (v: number) => TRACK + (Math.min(v, max) / max) * SPAN;
  const g: string[] = [];
  const gy0 = ROWS - 0.6, gy1 = ROWS + rows.length * ROWH - 2.2;
  for (let v = 0; v <= max + 1e-9; v += step) {
    g.push(txt(X(v), AXIS, String(Math.round(v * 10) / 10), tickAnchor(v, max)));
    g.push(`<line x1="${X(v).toFixed(2)}" y1="${gy0.toFixed(2)}" x2="${X(v).toFixed(2)}" y2="${gy1.toFixed(2)}" stroke="${gridInk()}" stroke-width="0.18" stroke-linecap="round" stroke-dasharray="0 0.36"/>`);
  }
  // the key, in the axis row of the names' column
  g.push(`<g transform="translate(0,${(AXIS - 0.2).toFixed(2)})">${fillShape('M0,0.4H4V2.2H0Z', { x0: 0, y0: 0.4, x1: 4, y1: 2.2 }, chartFill(fa), 1.4)}</g>`, txt(5, AXIS, keys[0]));
  const kx = 7 + labelW(keys[0]);
  g.push(`<g transform="translate(${kx.toFixed(2)},${(AXIS - 0.2).toFixed(2)})">${fillShape('M0,0.4H4V2.2H0Z', { x0: 0, y0: 0.4, x1: 4, y1: 2.2 }, chartFill(fb), 1.4)}</g>`, txt(kx + 5, AXIS, keys[1]));
  const halo = (str: string) => str.replace('<text ', '<text stroke="#ffffff" stroke-width="0.7" stroke-linejoin="round" paint-order="stroke" ');
  // a value sits beside its own bar, centred on it
  const val = (x: number, cy: number, v: number) => halo(txt(x + 1, cy - 0.905 * S6 / 2 - 0.15, `${fmtShort(v)}${unit}`));
  rows.forEach((r, i) => {
    const top = ROWS + i * ROWH;
    g.push(txt(0, top + BAR - 0.4, r.name));
    g.push(barOf(TRACK - 0.09, top, Math.max(0, X(r.a) - TRACK + 0.09), BAR, fa), val(X(r.a), top + BAR / 2, r.a));
    const tb = top + BAR + GAP;
    g.push(barOf(TRACK - 0.09, tb, Math.max(0, X(r.b) - TRACK + 0.09), BAR, fb), val(X(r.b), tb + BAR / 2, r.b));
  });
  return svg(gy1 + 1, g.join(''));
}
const fmtShort = (v: number) => (v < 1 && v > 0 ? '<1' : v < 10 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v)));

/** A time line: a series solid, its projection dashed, a dot and the figure at the last of each; the years across the whole column. */
export function zLine(series: { year: number; value: number }[], projection: { year: number; value: number }[], h = 26, fmt: (v: number) => string = (v) => String(Math.round(v))): string {
  const all = [...series, ...projection];
  if (!all.length) return '';
  const y0 = Math.min(...all.map((p) => p.year)), y1 = Math.max(...all.map((p) => p.year));
  const ax = niceAxis(Math.max(...all.map((p) => p.value)));
  const L = 8, TOP = 6, B = TOP + h;
  const X = (y: number) => L + ((y - y0) / Math.max(1, y1 - y0)) * (W - L);
  const Y = (v: number) => B - (v / ax.max) * h;
  const g: string[] = [];
  for (let v = 0; v <= ax.max + 1e-9; v += ax.step) {
    g.push(`<line x1="${L}" y1="${Y(v).toFixed(2)}" x2="${W.toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="${gridInk()}" stroke-width="0.18" stroke-linecap="round" stroke-dasharray="0 0.36"/>`);
    g.push(txt(0, Y(v) - 1.1, v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)));
  }
  const step = y1 - y0 > 40 ? 10 : 5;
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) if (X(y) < W - 6) g.push(txt(X(y), B + 1.2, String(y), 'middle'));
  const path = (pts: { year: number; value: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.year).toFixed(2)},${Y(p.value).toFixed(2)}`).join('');
  if (series.length) g.push(`<path d="${path(series)}" fill="none" stroke="#000000" stroke-width="0.35" stroke-linejoin="round"/>`);
  if (projection.length) g.push(`<path d="${path(series.length ? [series[series.length - 1], ...projection] : projection)}" fill="none" stroke="#000000" stroke-width="0.25" stroke-dasharray="0.9 0.6"/>`);
  const halo = (str: string) => str.replace('<text ', '<text stroke="#ffffff" stroke-width="0.7" paint-order="stroke" ');
  for (const pts of [series, projection]) {
    if (!pts.length) continue;
    const p = pts[pts.length - 1];
    const x = X(p.year), anchor = x > W - 8 ? 'end' : 'middle';
    // the figure over the point, the year under it
    g.push(`<circle cx="${x.toFixed(2)}" cy="${Y(p.value).toFixed(2)}" r="0.55" fill="#000000"/>`, halo(txt(x, Y(p.value) - 3.6, fmt(p.value), anchor)), halo(txt(x, Y(p.value) + 1.1, String(p.year), anchor)));
  }
  return svg(B + 4.4, g.join(''));
}

/** Heron's pre-1750 communities: nine patterns that read apart with no colour, open enough to leave the land's shape under them. */
const MONO_VEG: Pick<Fill, 'kind' | 'step' | 'w'>[] = [
  { kind: 'dots', step: 0.9, w: 0.17 }, { kind: 'hatch', step: 1.2, w: 0.09 }, { kind: 'vlines', step: 1.0, w: 0.09 },
  { kind: 'cross', step: 1.7, w: 0.09 }, { kind: 'hlines', step: 1.0, w: 0.09 }, { kind: 'rise', step: 1.2, w: 0.09 },
  { kind: 'waves', step: 1.1, w: 0.09 }, { kind: 'dots', step: 1.7, w: 0.26 }, { kind: 'hatch', step: 2.4, w: 0.16 },
];

/** The green of the aerial on slide 10: a pale ground dotted in the deep green. */
export const aerialGreenFill = (): Fill => ({ bg: INK.green.light, kind: 'dots', ink: INK.green.deep, step: 0.5, w: 0.1 });
/** The most plant communities the Country page tells apart; the rest of a rich strip stays in the hillshade. */
export const VEG_CLASSES_MAX = 9;

/**
 * The pre-1750 plant communities on slide 15, each a flat tint that says
 * something about its country: the deep green of the living family on the
 * shale (the Cumberland Plain's ironbark and turpentine forests), an olive on
 * the sandstone, a teal on the river flats, in the mangroves and the swamps,
 * an ochre on heath and scrub; a woodland a step lighter than a forest on
 * the same ground, and where two communities would share a tint the second
 * steps lighter again. The chart on the left keys them by name. Thinned a
 * little, so the hillshade shows the land through them.
 */
export function veg1750Fills(classes: { pct: string }[], technique = deckLook().technique): Fill[] {
  const G = INK.green, O = INK.orange, B = INK.blue, R = INK.red;
  // each community its own colour, from across the palette, as an ethnographic map colours its peoples; the pattern, on
  // paper, says how open it is. Heron's in greys, its one colour kept for the site.
  const hues = deckLook().id === 'heron'
    ? ['#3f3f3f', '#6a6a6a', '#8f8f8f', '#555555', '#7a7a7a', '#4a4a4a', '#9a9a9a', '#5f5f5f', '#2f2f2f']
    : [G.deep, inkFor(O.solid, 0.35), inkFor(B.deep, 0.2), R.deep, inkFor(G.solid, 0.3), inkFor(R.solid, 0.3), inkFor(B.solid, 0.35), inkFor(O.deep, 0.3), shadeHex(G.deep, 0.6)];
  const openness = (n: string) => (/woodland|grassy|open|grassland/.test(n) ? 0.42 : /forest|rainforest/.test(n) ? 0.68 : 0.55);
  return classes.map((c, i) => {
    const n = c.pct.toLowerCase();
    const hue = hues[i % hues.length];
    // Heron on paper: no colour to tell the communities by, so each a pattern of its own in one dark ink, on the bare paper
    // (each outlined, so where two patterns meet there is a line between them: Z. 2026-11, "the hatches are not readable, put there outline")
    if (deckLook().id === 'heron' && technique !== 'tone') return { ...MONO_VEG[i % MONO_VEG.length], ink: '#2b2b2b', outline: '#1a1a1a', outlineW: 0.3 };
    if (technique === 'tone') return { bg: tint(hue, openness(n)), opacity: 0.85 };
    // on paper, dots in the community's colour, the denser the closer its canopy: rainforest tightest, forest, woodland, the rest open
    const dots = /rainforest/.test(n) ? { step: 0.55, w: 0.3 } : /forest/.test(n) ? { step: 0.7, w: 0.3 } : /woodland|grassy|open|grassland/.test(n) ? { step: 0.95, w: 0.28 } : { step: 1.25, w: 0.26 };
    return { bg: tint(hue, 0.14), opacity: 0.88, kind: 'dots', ink: hue, ...dots };
  });
}

/** The palette as a heat ramp, cool to warm: the transit blue, the living green, the activity gold, the accent and its deep; for anything ordered: storeys, metres, hours. */
export function paletteRamp(): string[] {
  // Heron's ordered data in greys, light to dark: its one colour is the site's
  if (deckLook().id === 'heron') return HERON_GREYS;
  const B = INK.blue, G = INK.green, O = INK.orange, R = INK.red;
  // each step made vivid, so a pastel family (Kingfisher's) still yields a ramp that reads at hatch width; the warm step the family's most saturated tint
  const sat = (hex: string) => { const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; const mx = Math.max(...c); return mx ? (mx - Math.min(...c)) / mx : 0; };
  const warm = [O.solid, O.line, O.deep].sort((a, b) => sat(b) - sat(a))[0];
  return [vivid(B.solid, 0.5, 0.48), vivid(G.solid, 0.5, 0.42), vivid(warm, 0.65, 0.5), vivid(R.solid, 0.55, 0.45), vivid(R.deep, 0.6, 0.32)];
}

/**
 * The ground's ramp, low to high: the hypsometric tints a topographic map prints its relief in, green on the low
 * ground through a pale yellow and sand to a terracotta brown on the heights. The same in every colour style, since
 * a reader knows it from every atlas, and the site's own colour stands clear of all of it. (It was drawn from each
 * style's families, sand through pinks to violet and blue: on Canary a page of pinks under a red site, which Z.
 * asked to be done otherwise, 2026-11.) Tinted for a wash over the hillshade, darkened for contours on paper.
 * Heron's stays in greys.
 */
export const HYPSOMETRIC = ['#7fb685', '#bcd78f', '#f1e59a', '#ecc47c', '#d59a5f', '#a9683f'];
export function terrainRamp(): string[] {
  if (deckLook().id === 'heron') return ['#f2f2f2', '#dcdcdc', '#c2c2c2', '#a0a0a0', '#787878'];
  return HYPSOMETRIC;
}
/** What the key says of the ramp, low to high. */
export const terrainRampWords = () => (deckLook().id === 'heron' ? 'light on the low ground to dark on the high' : 'green on the low ground through yellow to brown on the high');

/** The height bands, keyed on the height of buildings page and coloured up the style's ramp; the massing takes the same bands. */
export const HEIGHT_BANDS: { label: string; maxM: number; fill: string }[] = [
  { label: '1–2 storeys', maxM: 7.5, fill: '#d6e7e0' },
  { label: '3–4', maxM: 14, fill: '#a8cdc2' },
  { label: '5–8', maxM: 27, fill: '#6ba998' },
  { label: '9–15', maxM: 50, fill: '#35766a' },
  { label: '16 and more', maxM: Infinity, fill: '#1f4a40' },
];
/** The band a height falls in, by index. */
export const heightBandOf = (h: number) => Math.max(0, HEIGHT_BANDS.findIndex((bd) => h <= bd.maxM));

/**
 * The massing's colours, after the poster maps of a city: the height bands up the style's ramp (the height of buildings
 * page's), a cream ground of the activity family, white streets, the parks and the trees in the living green.
 */
export function massingInks() {
  const O = INK.orange, G = INK.green, B = INK.blue;
  // Two shadow models. Glossy (Kingfisher and Flamingo): the faces lit bright and barely shaded, the roofs lighter,
  // the edges soft, and each building casting a soft shadow on the ground instead; and light with it, pastel cuts
  // of the same colours on a near-white ground. Else (Heron, Canary) the faces carry the shade, the colours full.
  const id = deckLook().id;
  const gloss = id === 'kingfisher' || id === 'flamingo', pastel = gloss, kf = id === 'kingfisher', fl = id === 'flamingo';
  const green = pastel ? tint(vivid(G.solid, 0.5, 0.5), 0.7) : vivid(G.solid, 0.5, 0.45);
  // Heron's line model: the low buildings white, a light tone only as they rise, so the drawing stays a line drawing
  const heron = id === 'heron';
  return {
    bands: heron ? rampColours(HEIGHT_BANDS.length, ['#ffffff', '#ededed', '#d2d2d2', '#aeaeae']) : rampColours(HEIGHT_BANDS.length, heightRamp()).map((c) => (pastel ? tint(c, 0.58) : c)),
    noHeight: heron ? '#ffffff' : tint(B.solid, pastel ? 0.14 : 0.22),
    // Kingfisher's town after an illustrated masterplan: the ground a warm near-white, as its pavements, the streets a
    // cool pale lilac grey with their kerbs a shade deeper and the line down them barely there, the lots faint, the
    // parks a pale sage
    // Flamingo's after an illustrator's isometric town (Z. 2026-11): the ground a yellowish cream, as its paper, the
    // streets a shade lighter
    ground: kf ? '#f1f2e8' : fl ? '#f9f5e4' : tint(O.solid, pastel ? 0.04 : 0.1),
    lot: kf ? '#dcddd0' : tint(inkFor(O.deep, 0.4), pastel ? 0.3 : 0.45),
    park: kf ? '#d9e3cb' : tint(green, pastel ? 0.45 : 0.4),
    road: kf ? '#d9d7dc' : fl ? '#fcf9ee' : '#ffffff',
    axis: kf ? '#e6e4e8' : tint(B.solid, pastel ? 0.4 : 0.55),
    tree: green, treeLight: tint(green, 0.6), trunk: inkFor(G.deep, pastel ? 0.3 : 0.12),
    /** The streets' kerbs, where the style sets them; else the caller's. */
    kerb: kf ? '#c4c1c6' : undefined as string | undefined,
    /** The glossy shadow model: lit faces, soft edges, the shadows on the ground. */
    gloss,
    /** Pastel cuts of the colours on a near-white ground. */
    pastel,
  };
}

/** The storeys' ramp, across the palette in every style, Heron's included: the height of buildings page, the massing and the built form page take it, so a city reads in many colours. */
export function heightRamp(): string[] {
  return flamingoStoreys() ?? paletteRamp();
}

/** Flamingo's shade: the options drawn for Sami (FLAMINGO_SHADE), each one ink of its site and context sheets. */
const FLAMINGO_SHADE_INKS: Record<string, string> = {
  teal: FLAMINGO_INKS.tealInk, sand: shadeHex(FLAMINGO_INKS.sandInk, 0.8), sky: FLAMINGO_INKS.windInk,
  // the lighter ones Sami asked to see ("try pink and light colours too"): the residential peaches and the shops' sand
  pink: FLAMINGO_INKS.peachInk, lightpink: FLAMINGO_INKS.peachDeep, lightsand: FLAMINGO_INKS.sandInk, lightsky: FLAMINGO_INKS.wind,
};
/**
 * The shade's ink in Flamingo, null in the other looks (whose shade stays as it was): `ink` the hours laid over one
 * another, `existing` and `onSite` the flat shade of what stands, the neighbours' and the site's own.
 */
export function flamingoShade(): { id: string; ink: string; existing: string; onSite: string } | null {
  if (deckLook().id !== 'flamingo') return null;
  const id = process.env.FLAMINGO_SHADE && FLAMINGO_SHADE_INKS[process.env.FLAMINGO_SHADE] ? process.env.FLAMINGO_SHADE : 'lightpink';
  if (process.env.FLAMINGO_SHADE === 'navy') return null;
  const ink = FLAMINGO_SHADE_INKS[id];
  return { id, ink, existing: tint(ink, 0.22), onSite: tint(ink, 0.5) };
}

/** Flamingo's storeys, low to high, in its site and context sheets' colours (FLAMINGO_STOREYS); null elsewhere. */
export function flamingoStoreys(): string[] | null {
  if (deckLook().id !== 'flamingo') return null;
  const F = FLAMINGO_INKS;
  const ramps: Record<string, string[]> = {
    zones: [F.water, F.teal, F.sand, F.peachDeep, F.navy],
    warm: [F.sand, F.peach, F.peachDeep, F.peachDeepInk, shadeHex(F.peachDeepInk, 0.66)],
    teal: [tint(F.teal, 0.3), tint(F.teal, 0.6), F.teal, F.tealInk, shadeHex(F.tealInk, 0.6)],
  };
  const want = process.env.FLAMINGO_STOREYS ?? 'zones';
  return want === 'palette' ? null : ramps[want] ?? ramps.zones;
}

/** The ramp ordered data runs up in this style: Heron's from a pale grey up to its one colour; the others across the palette. */
export function styleRamp(): string[] {
  // (Heron's report, black and white alone: up to black)
  return deckLook().id === 'heron' ? (tpl().plain ? ['#cfcfcf', '#8a8a8a', '#1a1a1a'] : ['#e6e6e6', mix('#b9b9b9', HERON_ACCENT, 0.15), HERON_ACCENT]) : paletteRamp();
}


/** Heron's greys for ordered data, light to dark: the storeys, the heights. */
const HERON_GREYS = ['#d9d9d9', '#b4b4b4', '#8d8d8d', '#646464', '#3b3b3b'];

/**
 * `n` ordered fills, low to high, as the style draws them: tones along the style's ramp, or (on paper) hatches
 * that tighten up the ramp, each in its ramp colour, the lowest a light patch and the highest cross-hatched.
 */
export function heatFills(n: number, technique = deckLook().technique, ramp = styleRamp()): Fill[] {
  const cols = rampColours(n, ramp);
  if (technique === 'tone') return cols.map((c) => ({ bg: tint(c, 0.78), outline: '#ffffff', outlineW: 0.08 }));
  return cols.map((c, i) => {
    if (i === 0) return { bg: tint(c, 0.3), outline: c, outlineW: 0.1 };
    return { bg: tint(c, 0.16), kind: i === n - 1 ? 'cross' : 'hatch', ink: c, step: 1.5 - (1.0 * (i - 1)) / Math.max(1, n - 2), w: 0.22, outline: c, outlineW: 0.1 };
  });
}

/** Up to `max` fills side by side in the key's 5 × 3.6 mm box, a strip: the ordered fills of a map read in one swatch. */
export function stripOf(fills: Fill[], max = 7): string {
  const fs = fills.length > max ? Array.from({ length: max }, (_, i) => fills[Math.round((i * (fills.length - 1)) / (max - 1))]) : fills;
  const w = 5 / Math.max(1, fs.length);
  return fs.map((f, i) => fillShape(`M${(i * w).toFixed(2)},0.3h${(w + 0.02).toFixed(2)}v3h${(-(w + 0.02)).toFixed(2)}Z`, { x0: i * w, y0: 0.3, x1: (i + 1) * w, y1: 3.3 }, { ...f, outline: undefined, opacity: 1 }, 1.6)).join('') +
    `<rect x="0" y="0.3" width="5" height="3" fill="none" stroke="${INK.sage.deep}" stroke-width="0.1"/>`;
}
