// Small maps for the slides: a projector for a panel of any size at any scale
// (north up — planning maps are never rotated), and the light base every
// panel shares: water, cadastre hairlines, roads by hierarchy, rail, stations
// and the site. The thematic layer goes on top, per panel.

import type { GeoJSONFC } from '../lib/arcgis.js';
import { shortKey } from './terse.js';
import { lonLatToMercator, mercatorScaleFactor, mercatorToLonLat, type Extent, type XY } from '../lib/geo.js';
import type { TopoRoad, RailLines, NamedPoint } from '../fetch/nswTopo.js';
import { geomRings } from '../fetch/planning.js';
import { tpl, deckLook, inkFor } from './template.js';
import { esc } from './chrome.js';
import turfUnion from '@turf/union';
import { featureCollection, polygon } from '@turf/helpers';
import { FRAME, frameOn } from './slideFrame.js';

export type Pt = [number, number];
export type Proj = (lon: number, lat: number) => Pt;

export interface Panel { center: XY; scale: number; wMm: number; hMm: number }

/** Ground extent (EPSG:3857) a panel covers — the fetch window. */
export function panelExtent(p: Panel): Extent {
  const k = mercatorScaleFactor(mercatorToLonLat(p.center).lat);
  const hw = ((p.wMm / 1000) * p.scale * k) / 2;
  const hh = ((p.hMm / 1000) * p.scale * k) / 2;
  return { xmin: p.center.x - hw, ymin: p.center.y - hh, xmax: p.center.x + hw, ymax: p.center.y + hh };
}

/** The round scales the deck's site plan is drawn at. */
const DECK_SITE_SCALES = [200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000];

/**
 * A panel centred on the site's lots (lon/lat rings) at the smallest round scale that keeps them within 55 % of the
 * panel each way: the site report's site plan, and the feasibility's first page, which takes the same crop.
 */
export function fitSitePanel(rings: number[][][], wMm: number, hMm: number): Panel {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [lon, lat] of r) { const m = lonLatToMercator({ lon, lat }); x0 = Math.min(x0, m.x); y0 = Math.min(y0, m.y); x1 = Math.max(x1, m.x); y1 = Math.max(y1, m.y); }
  const center = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const k = mercatorScaleFactor(mercatorToLonLat(center).lat);
  const wM = (x1 - x0) / k, hM = (y1 - y0) / k;
  const need = Math.max(wM / ((wMm / 1000) * 0.55), hM / ((hMm / 1000) * 0.55));
  const scale = DECK_SITE_SCALES.find((s) => s >= need) ?? DECK_SITE_SCALES[DECK_SITE_SCALES.length - 1];
  return { center, scale, wMm, hMm };
}

export function panelProjector(p: Panel): Proj {
  const e = panelExtent(p);
  const sx = p.wMm / (e.xmax - e.xmin);
  const sy = p.hMm / (e.ymax - e.ymin);
  return (lon, lat) => {
    const m = lonLatToMercator({ lon, lat });
    return [(m.x - e.xmin) * sx, (e.ymax - m.y) * sy];
  };
}

export function ringsPath(rings: number[][][], proj: Proj, close = true): string {
  let d = '';
  for (const ring of rings) {
    ring.forEach(([lon, lat], i) => {
      const [x, y] = proj(lon, lat);
      d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    });
    if (close) d += 'Z';
  }
  return d;
}

export const fcPath = (fc: GeoJSONFC, proj: Proj) =>
  fc.features.map((f) => ringsPath(geomRings(f.geometry), proj)).join('');

/** Projected area (mm²) and centroid of a ring — for deciding what gets a label. */
export function ringStats(ring: number[][], proj: Proj): { area: number; cx: number; cy: number } {
  const pts = ring.map(([lon, lat]) => proj(lon, lat));
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const f = pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
    a += f; cx += (pts[i][0] + pts[i + 1][0]) * f; cy += (pts[i][1] + pts[i + 1][1]) * f;
  }
  if (Math.abs(a) < 1e-6) return { area: 0, cx: pts[0]?.[0] ?? 0, cy: pts[0]?.[1] ?? 0 };
  return { area: Math.abs(a / 2), cx: cx / (3 * a), cy: cy / (3 * a) };
}

export interface BaseData {
  water: GeoJSONFC;
  lots: GeoJSONFC;
  roads: TopoRoad[];
  rail: RailLines;
  stations: NamedPoint[];
  siteLots: GeoJSONFC;
}

/**
 * The book's three type styles. Each is one size, one weight and one colour,
 * and nothing is set in any other: T1 display (titles, big figures), T2 caps
 * (heads, labels, folios, every word inside a map), T3 body (the rest).
 */
export const TYPE = {
  h: { size: 6.0, weight: 700, spacing: 0.9 },   // header: bold caps, widely tracked
  s: { size: 2.7, weight: 400, spacing: 0.14 },  // small: caps for labels, sentence case for keys and sources
  b: { size: 3.4, weight: 400 },                 // body
  // the map and graph labels are the small style
  t2: { size: 2.7, weight: 400, spacing: 0.14 },
} as const;

/** A small-style label inside a map: caps, haloed in white so it reads over any ground. `k` compensates a map drawn at a reduced size. */
export function t2Text(x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end' = 'start', k = 1): string {
  const t = tpl();
  const size = TYPE.t2.size / k;
  return `<text x="${x.toFixed(1)}" y="${(y + size * 0.36).toFixed(1)}" text-anchor="${anchor}" font-size="${size.toFixed(2)}" font-weight="${TYPE.t2.weight}" letter-spacing="${(TYPE.t2.spacing / k).toFixed(2)}" fill="${t.ink}">${esc(text.toUpperCase())}</text>`;
}

/** Width of a T2 label in map millimetres, for the label spacer. */
export const t2Width = (text: string, k = 1) => (text.length * TYPE.t2.size * 0.68 + 0.8) / k;

/** Railway as a track: a fine rail line crossed by short sleepers, so a yard of parallel lines reads as hatching, not noise. */
export function railSymbol(d: string, colour: string, k = 1): string {
  return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${(0.2 / k).toFixed(2)}"/>` +
    `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${(1.05 / k).toFixed(2)}" stroke-dasharray="${(0.16 / k).toFixed(2)},${(1.3 / k).toFixed(2)}"/>`;
}

/**
 * Water on a map: the template's flat blue, or, in Kingfisher (Sami 2026-12: "thinking of kingfisher in report. use
 * wobly hatch for watter rather then fills"), white crossed by wavy lines in a deeper cut of that blue, inside a line
 * of it at the shore, as its land is drawn in line. `d` is the water's path (absolute M/L/H/V/Z, as fcPath and
 * ringsPath write it, even-odd); `edge`, a flat fill's own shore line where the map draws one; `box`, the map's
 * frame, so the hatch is drawn over what can be seen alone. KINGFISHER_WATER=fill draws it flat in every map.
 */
export const waterWobbly = () => deckLook().id === 'kingfisher' && process.env.KINGFISHER_WATER !== 'fill';
/** The wavy hatch's lines, mm: their step, the wave's length and height, their weight; the shore's weight. */
export const WATER_WAVE = { step: 1.05, length: 2.6, amp: 0.32, w: 0.16, shore: 0.25 };
let waterId = 0;
export function waterPaint(d: string, box: { w: number; h: number }, edge?: { ink: string; w: number }): string {
  const t = tpl();
  if (!waterWobbly()) return `<path d="${d}" fill="${t.water}" fill-rule="evenodd"${edge ? ` stroke="${edge.ink}" stroke-width="${edge.w}" stroke-linejoin="round"` : ''}/>`;
  const ink = inkFor(t.water, 0.42), id = `water-${++waterId}`, W = WATER_WAVE;
  // the water's extent on the page, no further than the frame
  const xs: number[] = [], ys: number[] = [];
  for (const m of d.matchAll(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g)) { xs.push(+m[1]); ys.push(+m[2]); }
  const x0 = Math.max(-1, Math.min(...xs)), x1 = Math.min(box.w + 1, Math.max(...xs)), y0 = Math.max(-1, Math.min(...ys)), y1 = Math.min(box.h + 1, Math.max(...ys));
  if (!(x1 > x0 && y1 > y0)) return '';
  const lines: string[] = [];
  for (let y = y0 + W.step / 2; y <= y1 + W.amp; y += W.step) {
    let l = `M${(x0 - W.length).toFixed(2)},${y.toFixed(2)}`;
    for (let x = x0 - W.length; x < x1 + W.length; x += W.length) l += `q${(W.length / 4).toFixed(2)},${(-W.amp * 2).toFixed(2)} ${(W.length / 2).toFixed(2)},0t${(W.length / 2).toFixed(2)},0`;
    lines.push(l);
  }
  return `<g data-water="wobbly"><path d="${d}" fill="#ffffff" fill-rule="evenodd"/><clipPath id="${id}"><path d="${d}" clip-rule="evenodd"/></clipPath>`
    + `<path clip-path="url(#${id})" d="${lines.join('')}" fill="none" stroke="${ink}" stroke-width="${W.w}"/>`
    + `<path d="${d}" fill="none" fill-rule="evenodd" stroke="${ink}" stroke-width="${W.shore}" stroke-linejoin="round"/></g>`;
}
/** Water's swatch in a key, 5 by 3.6 mm: as waterPaint draws it. */
export function waterSwatch(edge?: string): string {
  const t = tpl();
  if (!waterWobbly()) return `<rect x="0" y="0.5" width="5" height="2.6" fill="${t.water}"${edge ? ` stroke="${edge}" stroke-width="0.25"` : ''}/>`;
  return waterPaint('M0,0.5L5,0.5L5,3.1L0,3.1Z', { w: 5, h: 3.6 });
}

/** The shared base under every thematic layer. */
/**
 * Kingfisher's report in line, no fills (Sami 2026-12-15: "dont use fills for kingfisher. only different colour
 * lines", "no fills for buildings. and no grey lines, rather colourfull lines"): every ground, building and area of a
 * map drawn as a line in a colour of its own on white. KINGFISHER_FILLS=on draws the fills and greys as before.
 */
export const kfNoFills = () => deckLook().id === 'kingfisher' && process.env.KINGFISHER_FILLS !== 'on';
/**
 * The colours of its maps' streets, lots and lines, the 3D town's own (axonometric.ts KF_LINE.road the kerbs, KF_TOWN
 * the lots' teal and the centres' plum, KF_CARS' blue and teal), so plan and drawing read as one town and no line is grey.
 */
export const KF_MAP = { road: '#ee8a3a', lot: '#7fbcc0', rail: '#9b4f9e', transit: '#4f6fd0', bus: '#1fa5a0', site: '#e0705a' };
/** The template a map's base and over layers draw in: Kingfisher's line colours where it draws no fills. */
const mapTpl = () => { const t = tpl(); return kfNoFills() ? { ...t, road: KF_MAP.road, rail: KF_MAP.rail, transit: KF_MAP.transit, busRoute: KF_MAP.bus } : t; };

export function baseLayers(b: BaseData, proj: Proj, p: Panel, opts: { lots?: boolean } = {}): string {
  const t = mapTpl();
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${p.wMm}" height="${p.hMm}" fill="${t.paper ?? '#ffffff'}"/>`);
  if (b.water.features.length) parts.push(waterPaint(fcPath(b.water, proj), { w: p.wMm, h: p.hMm }));
  // (black and white alone: the cadastre in a grey firm enough to read with no tint under it)
  if (opts.lots !== false && b.lots.features.length)
    parts.push(t.plain
      ? `<path d="${fcPath(b.lots, proj)}" fill="none" stroke="#7a7a7a" stroke-width="0.1"/>`
      : kfNoFills() ? `<path data-kf-lots d="${fcPath(b.lots, proj)}" fill="none" stroke="${KF_MAP.lot}" stroke-width="0.08" opacity="0.7"/>`
      : `<path d="${fcPath(b.lots, proj)}" fill="none" stroke="#b9ae99" stroke-width="0.08" opacity="0.6"/>`);
  return parts.join('\n');
}

/** Sydney Metro's own stations, which the State's station layer names as railway stations. */
const METRO_ONLY = /\b(TALLAWONG|ROUSE HILL|KELLYVILLE|BELLA VISTA|NORWEST|HILLS SHOWGROUND|CASTLE HILL|CHERRYBROOK|MACQUARIE UNIVERSITY|MACQUARIE PARK|NORTH RYDE|CROWS NEST|VICTORIA CROSS|BARANGAROO|GADIGAL|WATERLOO)\b/i;
export type StationMode = 'train' | 'metro' | 'light rail';
export const stationMode = (name: string): StationMode =>
  /LIGHT RAIL|TRAM|\bSLR\b|\bSTOP$/i.test(name) ? 'light rail' : /METRO/i.test(name) || METRO_ONLY.test(name) ? 'metro' : 'train';

/** Roads, rail, stations and the site — drawn over the theme so it stays legible. */
export function overLayers(b: BaseData, proj: Proj, p: Panel, site: SiteLayer = 'both', opts: { stations?: boolean } = {}): string {
  const t = mapTpl();
  const parts: string[] = [];
  // At least the carriageway's own width at the panel's scale, so at 1:5000 the streets read as streets and
  // one can find one's way; the fixed hairlines still hold at the small scales where that width is less.
  const carriagewayM = (h: number) => (h <= 2 ? 24 : h === 3 ? 20 : h === 4 ? 16 : h === 5 ? 14 : h === 6 ? 11 : 6);
  const hairline = (h: number) => (h <= 2 ? 0.75 : h <= 4 ? 0.5 : h <= 6 ? 0.3 : 0.16);
  const width = (h: number) => Math.round(Math.max(hairline(h), Math.min(4, (carriagewayM(h) * 1000) / p.scale)) * 20) / 20;
  const byWidth = new Map<number, string[]>();
  for (const r of b.roads) {
    const w = width(r.hierarchy);
    (byWidth.get(w) ?? byWidth.set(w, []).get(w)!).push(ringsPath([r.coords], proj, false));
  }
  // Casing then fill, so junctions read as one network rather than a pile of ends.
  // (black and white alone: the casing heavier, so every block has a contour and a hatch ends on a line)
  const casing = t.plain ? 0.4 : 0.22;
  for (const [w, ds] of [...byWidth.entries()].sort((a, b2) => b2[0] - a[0]))
    parts.push(`<path d="${ds.join('')}" fill="none" stroke="${t.road}" stroke-width="${(w + casing).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const [w, ds] of [...byWidth.entries()].sort((a, b2) => b2[0] - a[0]))
    parts.push(`<path d="${ds.join('')}" fill="none" stroke="#ffffff" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (b.rail.train.length) parts.push(railSymbol(b.rail.train.map((l) => ringsPath([l], proj, false)).join(''), t.rail));
  if (b.rail.tram.length) {
    const d = b.rail.tram.map((l) => ringsPath([l], proj, false)).join('');
    parts.push(`<path d="${d}" fill="none" stroke="${t.busRoute}" stroke-width="0.55" stroke-dasharray="2,1.2"/>`);
  }
  for (const s of opts.stations === false ? [] : b.stations) {
    const [x, y] = proj(s.lon, s.lat);
    if (x < 2 || y < 2 || x > p.wMm - 2 || y > p.hMm - 2) continue;
    const mode = stationMode(s.name);
    parts.push(`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="2" fill="#ffffff" stroke="${t.transit}" stroke-width="0.45"/>` +
      `<text text-anchor="middle" dy="1.05" font-size="3" font-weight="600" fill="${t.transit}">${mode === 'light rail' ? 'L' : mode === 'metro' ? 'M' : 'T'}</text></g>`);
  }
  if (site !== 'none') parts.push(siteMark(b, proj, site));
  return parts.join('\n');
}

/** The site's line where a drawing is black and white alone: its width on paper, mm, and its dash and dot. */
export const SITE_LINE_MM = 0.9, SITE_LINE_DASH = '2.6 0.9 0.6 0.9';
/** The site's swatch in a key's 5 × 3.6 box: a square in the site's colour, or (black and white alone) a box in the site's heavy dash-dot line. */
export const siteSwatch = (): string => {
  const t = tpl();
  return t.plain
    ? `<path d="M0.8,0.6H4.2V3H0.8Z" fill="none" stroke="${t.site}" stroke-width="0.5" stroke-dasharray="1.3 0.45 0.3 0.45" stroke-linejoin="round"/>`
    : kfNoFills() ? `<path d="M1.2,0.8H3.8V2.8H1.2Z" fill="none" stroke="${KF_MAP.site}" stroke-width="0.45" stroke-linejoin="round"/>`
    : `<path d="M1.2,0.6H3.8V3H1.2Z" fill="${t.site}"/>`;
};

/** How much of the site mark a map wants in one pass: all of it, the wash to go under its own marks, or the outline and label to go over them. */
export type SiteLayer = 'wash' | 'outline' | 'both' | 'none';

/** Where the site's label sits, above the centroid of its largest ring, in panel mm; null without a site polygon. */
export function siteLabelPoint(b: BaseData, proj: Proj): { cx: number; cy: number } | null {
  let best = { area: -1, cx: 0, cy: 0 };
  for (const f of b.siteLots.features) for (const r of geomRings(f.geometry)) {
    const s = ringStats(r, proj); if (s.area > best.area) best = s;
  }
  return best.area >= 0 ? { cx: best.cx, cy: best.cy - 2.6 } : null;
}

const outlines = new WeakMap<GeoJSONFC, number[][][]>();
/**
 * The site's boundary as one outline: its lots joined, the lines between them gone. An amalgamation of several
 * addresses is several lots, and its boundary is the one round all of them (Z. 2026-11: "there should be one thick
 * outline around the whole amalgamated site", where each lot was outlined and the site read as three). The lots'
 * corners are rounded to a centimetre first, so two that meet do meet; a gap inside the site (a sliver between two
 * lots) is not an outline. Lots that do not touch (a lane between them) keep an outline each. Lon/lat rings.
 */
export function siteOutlineRings(siteLots: GeoJSONFC): number[][][] {
  const hit = outlines.get(siteLots);
  if (hit) return hit;
  const snap = (v: number) => Math.round(v * 1e7) / 1e7;
  const lots = siteLots.features.flatMap((f) => (!f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []) as number[][][][])
    .map((rings) => rings.map((r) => { const q = r.map(([lon, lat]) => [snap(lon), snap(lat)]); const a = q[0], z = q[q.length - 1]; if (a && (a[0] !== z[0] || a[1] !== z[1])) q.push([a[0], a[1]]); return q; }).filter((r) => r.length >= 4))
    .filter((rings) => rings.length);
  let rings: number[][][] = lots.map((l) => l[0]);
  if (lots.length > 1) {
    try {
      const g = (turfUnion(featureCollection(lots.map((l) => polygon([l[0]])))) as { geometry?: { type: string; coordinates: unknown } } | null)?.geometry;
      const polys = g?.type === 'Polygon' ? [g.coordinates as number[][][]] : g?.type === 'MultiPolygon' ? (g.coordinates as number[][][][]) : [];
      // the outer ring of each piece: a hole is a gap between the lots, not a boundary of the site
      if (polys.length) rings = polys.map((p) => p[0]);
    } catch { /* the lots as they are */ }
  }
  outlines.set(siteLots, rings);
  return rings;
}

/** The site: a solid accent, no word — the red is the site throughout the book. */
export function siteMark(b: BaseData, proj: Proj, layer: SiteLayer = 'both'): string {
  if (!b.siteLots.features.length || layer === 'none') return '';
  const t = tpl();
  const d = fcPath(b.siteLots, proj);
  // the outline is one, round the whole site, however many lots it is
  const dOut = ringsPath(siteOutlineRings(b.siteLots), proj);
  const parts: string[] = [];
  // Solid where the site is a mark; at plan scales, where it is a shape with things inside, a wash and an outline.
  const areaMm2 = b.siteLots.features.reduce((a, f) => a + geomRings(f.geometry).reduce((x, r) => x + ringStats(r, proj).area, 0), 0);
  const solid = areaMm2 < 150;
  // Black and white alone (Heron's report): the site is a heavy dash-dot line and nothing is filled inside it, so
  // what the map shows of it (its lots, its buildings, a hatch over it) still reads; white under the line, so it
  // stands clear of a photograph, a hatch or a tone alike.
  if (t.plain) {
    if (layer === 'wash') return '';
    const w = SITE_LINE_MM;
    return `<path d="${dOut}" fill="none" stroke="#ffffff" stroke-width="${(w + 0.8).toFixed(2)}" stroke-linejoin="round"/>` +
      `<path data-site-line d="${dOut}" fill="none" stroke="${t.site}" stroke-width="${w}" stroke-linejoin="round" stroke-dasharray="${SITE_LINE_DASH}"/>`;
  }
  // Kingfisher in line: no wash, the site a firm line in its own coral; a site too small to be a shape a ring of it
  if (kfNoFills()) return layer === 'wash' ? '' : `<path data-kf-site d="${dOut}" fill="none" stroke="${KF_MAP.site}" stroke-width="${solid ? 0.5 : 0.7}" stroke-linejoin="round"/>`;
  if (layer !== 'outline') parts.push(`<path d="${d}" fill="${t.site}" fill-opacity="${solid ? 0.9 : 0.16}" stroke="none"/>`);
  if (layer !== 'wash') parts.push(solid ? `<path d="${d}" fill="${t.site}" stroke="${t.site}" stroke-width="0.4"/>` : `<path d="${dOut}" fill="none" stroke="${t.site}" stroke-width="0.6" stroke-linejoin="round"/>`);
  return parts.join('\n');
}

/** North point and a stepped scale bar in the panel's bottom-left corner. */
/** Where the scale bar sits: a bottom corner by default, a top one when the map's marks need the bottom. */
export type FurnitureCorner = 'left' | 'right' | 'topLeft' | 'topRight';

/**
 * The atlas's last line, mm from the A3 sheet's top (Z. 2026-11): a right page's scale bar stands on it, as the left
 * page's sources and key end on it. The deck re-exports it as Z_BASE.
 */
export const ATLAS_BASE = 284.7;
/** A right page of the atlas: the map name's white box 8 mm in from the fold, its words 2.4 mm inside that. */
const ATLAS_PAGE_W = 210, ATLAS_IN = 8, ATLAS_PAD_X = 2.4, ATLAS_PAD_Y = 1.3;
/** The north point's radius, beside the bar. */
const NORTH_R = 2.6;

function furnitureGeom(p: Panel, corner: FurnitureCorner) {
  const mmPerM = 1000 / p.scale;
  // the longest round length that keeps the bar under 40 mm: 10 m at 1:400, 200 m at 1:8000, 500 m at 1:16000
  const barM = [5000, 2000, 1000, 500, 250, 200, 100, 50, 25, 20, 10, 5, 2].find((m) => m * mmPerM <= 40) ?? 1;
  const barMm = barM * mmPerM;
  const w = barMm + 4 + 2 * NORTH_R;
  // a right page of the atlas (a full page, or the lower of two halves): every map's scale in the same place, under the
  // map name's words and in a box as white as the name's, its foot on the page's last line
  // the frame's figure (render/slideFrame.ts): flush in the figure's bottom left corner, on a white ground, its foot on
  // the figure's foot, as the figure's name stands flush in its top left
  if (frameOn() && Math.abs(p.wMm - FRAME.figW) < 1e-6 && Math.abs(p.hMm - FRAME.figH) < 1e-6) {
    const x0 = ATLAS_PAD_X, y0 = p.hMm - ATLAS_PAD_Y - 0.4;
    const ground = { x0: 0, y0: y0 - 2 * NORTH_R - ATLAS_PAD_Y, x1: x0 + w + ATLAS_PAD_X, y1: p.hMm };
    return { barM, barMm, x0, y0, ground, box: { x0: ground.x0, y0: ground.y0 - 0.5, x1: ground.x1 + 0.5, y1: ground.y1 } };
  }
  if (Math.abs(p.wMm - ATLAS_PAGE_W) < 1e-6) {
    const x0 = ATLAS_IN + ATLAS_PAD_X, y0 = p.hMm - (297 - ATLAS_BASE);
    const ground = { x0: ATLAS_IN, y0: y0 - 2 * NORTH_R - ATLAS_PAD_Y, x1: x0 + w + ATLAS_PAD_X, y1: y0 + ATLAS_PAD_Y };
    return { barM, barMm, x0, y0, ground, box: { x0: ground.x0 - 0.5, y0: ground.y0 - 0.5, x1: ground.x1 + 0.5, y1: ground.y1 + 0.5 } };
  }
  const x0 = corner === 'left' || corner === 'topLeft' ? 3 : p.wMm - barMm - 9.6;
  const y0 = corner === 'topLeft' || corner === 'topRight' ? 11.8 : p.hMm - 3.2;
  const ground = { x0: x0 - 1.6, y0: y0 - 2 * NORTH_R - 2.4, x1: x0 - 1.6 + w + 3.6, y1: y0 + 1.2 };
  return { barM, barMm, x0, y0, ground, box: { x0: x0 - 1.2, y0: y0 - 8.6, x1: x0 - 1.2 + barMm + 9, y1: y0 + 1.8 } };
}

/** The panel-space box the scale bar and north arrow occupy in a corner, so a map can keep its marks out of it. */
export function furnitureBox(p: Panel, corner: FurnitureCorner = 'left'): { x0: number; y0: number; x1: number; y1: number } {
  return furnitureGeom(p, corner).box;
}

/** Scale bar and north arrow, bottom-left unless the map asks for another corner. */
export function panelFurniture(p: Panel, corner: FurnitureCorner = 'left'): string {
  const { barM, barMm, x0, y0, ground: box } = furnitureGeom(p, corner);
  // line only, as on a drawing: the bar's first half in five alternating tenths, the rest a plain line, a tick at each end;
  // the north point a circle with one stroke from its centre to north
  const f6 = `font-size="2.117" letter-spacing="0.19" font-family="Arial, 'Liberation Sans', sans-serif" fill="#000000"`;
  const h = 0.9, yb = y0, yt = y0 - h, seg = barMm / 10;
  let d = `M${x0.toFixed(2)},${yb.toFixed(2)}V${yt.toFixed(2)}`;
  for (let i = 0; i < 5; i++) {
    const y = i % 2 ? yb : yt;
    d += `H${(x0 + (i + 1) * seg).toFixed(2)}`;
    if (i < 4) d += `V${(i % 2 ? yt : yb).toFixed(2)}`;
    void y;
  }
  d += `V${yb.toFixed(2)}H${(x0 + barMm).toFixed(2)}V${yt.toFixed(2)}`;
  const unit = barM >= 1000 ? `${barM / 1000} KM` : `${barM} M`;
  const R = NORTH_R, cx = x0 + barMm + 4 + R, cy = y0 - R;
  // the ground under it white and opaque, as under the map's name
  return `<g>
    <rect x="${box.x0.toFixed(2)}" y="${box.y0.toFixed(2)}" width="${(box.x1 - box.x0).toFixed(2)}" height="${(box.y1 - box.y0).toFixed(2)}" fill="#ffffff"/>
    <path d="${d}" fill="none" stroke="#000000" stroke-width="0.18" stroke-linejoin="miter"/>
    <text x="${x0.toFixed(2)}" y="${(yt - 1.1).toFixed(2)}" ${f6}>0</text>
    <text x="${(x0 + barMm).toFixed(2)}" y="${(yt - 1.1).toFixed(2)}" text-anchor="end" ${f6}>${unit}</text>
    <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${R}" fill="none" stroke="#000000" stroke-width="0.18"/>
    <line x1="${cx.toFixed(2)}" y1="${cy.toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy - R).toFixed(2)}" stroke="#000000" stroke-width="0.5"/>
  </g>`;
}

/** Hatch drawn as clipped lines: SVG patterns rasterise blurrily in the PDF. */
export function hatchPath(d: string, id: string, colour: string, bbox: { x0: number; y0: number; x1: number; y1: number }, step = 1.2): string {
  const h = bbox.y1 - bbox.y0;
  let lines = '';
  for (let o = bbox.x0 - h; o <= bbox.x1; o += step)
    lines += `<line x1="${o.toFixed(1)}" y1="${bbox.y1.toFixed(1)}" x2="${(o + h).toFixed(1)}" y2="${bbox.y0.toFixed(1)}"/>`;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>` +
    `<g clip-path="url(#${id})" stroke="${colour}" stroke-width="0.22" opacity="0.9">${lines}</g>` +
    `<path d="${d}" fill="none" stroke="${colour}" stroke-width="0.35"/>`;
}

/**
 * A dot grid clipped to a shape — the book's texture for the living layers
 * (parks, canopy, reach), drawn as circles for the same reason the hatch is
 * drawn as lines. Offset rows, so the grid reads as a weave rather than
 * graph paper. `step` sets the density; `r` the dot.
 */
export function dotsPath(d: string, id: string, colour: string, bbox: { x0: number; y0: number; x1: number; y1: number }, step = 1.6, r = 0.3, opacity = 0.9): string {
  let dots = '';
  let row = 0;
  for (let y = bbox.y0; y <= bbox.y1; y += step * 0.866, row++) {
    const off = row % 2 ? step / 2 : 0;
    for (let x = bbox.x0 + off; x <= bbox.x1; x += step)
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
  }
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>` +
    `<g clip-path="url(#${id})" fill="${colour}" opacity="${opacity}">${dots}</g>`;
}

/** The dot-grid legend swatch that matches dotsPath. */
export const swatchDots = (colour: string, stroke?: string) =>
  `<rect x="0" y="0.2" width="5" height="3" fill="none" stroke="${stroke ?? colour}" stroke-width="0.25"/>` +
  `<circle cx="1.2" cy="1.1" r="0.32" fill="${colour}"/><circle cx="2.8" cy="1.1" r="0.32" fill="${colour}"/><circle cx="4.4" cy="1.1" r="0.32" fill="${colour}"/>` +
  `<circle cx="2" cy="2.3" r="0.32" fill="${colour}"/><circle cx="3.6" cy="2.3" r="0.32" fill="${colour}"/>`;

export function bboxOf(rings: number[][][], proj: Proj) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of rings) for (const [lon, lat] of r) {
    const [x, y] = proj(lon, lat);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/**
 * Sutherland–Hodgman clip of a projected ring to the panel rectangle. Area
 * shares and label positions have to come from what is inside the window:
 * an infrastructure polygon that runs the length of a railway is mostly
 * elsewhere, and its centroid can be off the map altogether.
 */
export function clipToPanel(pts: Pt[], w: number, h: number): Pt[] {
  const edges: ((p: Pt) => boolean)[] = [(p) => p[0] >= 0, (p) => p[0] <= w, (p) => p[1] >= 0, (p) => p[1] <= h];
  const cross = (a: Pt, b: Pt, i: number): Pt => {
    const [x, y] = i < 2 ? [i === 0 ? 0 : w, NaN] : [NaN, i === 2 ? 0 : h];
    if (i < 2) { const t = (x - a[0]) / (b[0] - a[0] || 1e-9); return [x, a[1] + (b[1] - a[1]) * t]; }
    const t = (y - a[1]) / (b[1] - a[1] || 1e-9); return [a[0] + (b[0] - a[0]) * t, y];
  };
  let out = pts;
  for (let i = 0; i < 4 && out.length; i++) {
    const inside = edges[i];
    const input = out; out = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j], prev = input[(j + input.length - 1) % input.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cross(prev, cur, i)); out.push(cur); }
      else if (inside(prev)) out.push(cross(prev, cur, i));
    }
  }
  return out;
}

/** Area (mm²) and centroid of a lon/lat ring after clipping to the panel. */
export function clippedStats(ring: number[][], proj: Proj, p: Panel): { area: number; cx: number; cy: number } {
  const pts = clipToPanel(ring.map(([lon, lat]) => proj(lon, lat)), p.wMm, p.hMm);
  if (pts.length < 3) return { area: 0, cx: 0, cy: 0 };
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    const f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-6) return { area: 0, cx: pts[0][0], cy: pts[0][1] };
  return { area: Math.abs(a / 2), cx: cx / (3 * a), cy: cy / (3 * a) };
}

/**
 * Keeps map labels apart: candidates come sorted by importance (area), and a
 * label is dropped rather than drawn over one already placed. `wMm` is the
 * label's own width, so long names claim the room they take.
 */
export class LabelSpacer {
  private placed: { x: number; y: number; w: number; h: number }[] = [];
  /** Labels taken, which the cap counts: a label set along a road is several boxes but one label. */
  private labels = 0;
  constructor(private wMm: number, private hMm: number, private max = 60) {}
  take(x: number, y: number, w: number, h = 2.6): boolean {
    if (!this.free(x, y, w, h)) return false;
    this.placed.push({ x, y, w, h });
    this.labels++;
    return true;
  }
  /** Whether a box could be taken, without taking it: a label made of several boxes tests them all first. */
  free(x: number, y: number, w: number, h = 2.6): boolean {
    if (this.labels >= this.max) return false;
    if (x - w / 2 < 1 || x + w / 2 > this.wMm - 1 || y - h / 2 < 1 || y + h / 2 > this.hMm - 1) return false;
    for (const q of this.placed)
      if (Math.abs(q.x - x) < (q.w + w) / 2 + 0.8 && Math.abs(q.y - y) < (q.h + h) / 2 + 0.6) return false;
    return true;
  }
  /** Takes a label made of several boxes, each tested with `free` first, as one label. */
  takeAll(boxes: { x: number; y: number; w: number; h: number }[]): void {
    this.placed.push(...boxes);
    this.labels++;
  }
  /** Keeps a mark's room clear of the labels to come, without counting it as a label. */
  block(x: number, y: number, w: number, h: number): void {
    this.placed.push({ x, y, w, h });
  }
}

export interface LegendEntry { swatch: string; label: string }
/**
 * A legend as an SVG group, two columns, `rows` rows per column at most. The
 * swatch is an SVG fragment drawn in a 5 × 3 mm box at the origin.
 */
export function legendSvg(entries: LegendEntry[], widthMm: number, rows = 5, fontSize = 2.1): { svg: string; heightMm: number } {
  const lh = fontSize * 1.72;
  const cols = 2;
  const fits = entries.length <= rows * cols;
  const perCol = fits ? rows : rows - 1;
  const shown = entries.slice(0, perCol * cols);
  const colW = widthMm / cols;
  const parts: string[] = [];
  shown.forEach((e, i) => {
    const c = Math.floor(i / perCol), r = i % perCol;
    parts.push(`<g transform="translate(${(c * colW).toFixed(1)},${(r * lh).toFixed(1)})">${e.swatch}` +
      `<text x="6.5" y="${(fontSize * 1.05).toFixed(2)}" font-size="${fontSize}">${esc(shortKey(e.label))}</text></g>`);
  });
  if (!fits) {
    parts.push(`<text x="0" y="${(perCol * lh + fontSize * 1.05).toFixed(2)}" font-size="${fontSize}" fill="#555">+ ${entries.length - shown.length} more (see the deck's JSON)</text>`);
  }
  const used = (fits ? Math.min(entries.length, perCol) : perCol + 1) * lh;
  return { svg: `<g font-family="${tpl().font}" fill="${tpl().ink}">${parts.join('')}</g>`, heightMm: used };
}

export const swatchFill = (fill: string, stroke = kfNoFills() ? inkFor(fill, 0.45) : '#8a8378', dash?: string) =>
  `<rect x="0" y="0.2" width="5" height="3" fill="${fill}" stroke="${stroke}" stroke-width="0.25"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
export const swatchHatch = (colour: string) =>
  `<rect x="0" y="0.2" width="5" height="3" fill="none" stroke="${colour}" stroke-width="0.3"/>` +
  `<line x1="0" y1="3.2" x2="3" y2="0.2" stroke="${colour}" stroke-width="0.25"/><line x1="2" y1="3.2" x2="5" y2="0.2" stroke="${colour}" stroke-width="0.25"/>`;
export const swatchLine = (colour: string, width = 0.7, dash?: string) =>
  `<line x1="0" y1="1.7" x2="5" y2="1.7" stroke="${colour}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
