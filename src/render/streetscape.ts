// The streetscape sheet: the site's street as two elevations on one A3
// landscape page, the site's face above and the face across the road below,
// each drawn as a viewer standing in the street sees it (so the two run
// opposite ways). A face is its orthographic elevation from Google's 3D tiles
// (src/render/elevation3d.ts) on a band of sky over a band of ground; without
// the tiles, its Street View frames, each rectified onto the face's boundary
// plane in the browser by a CSS matrix3d that is the frame's homography
// (src/fetch/streetscape.ts) and clipped to its strip and to the footpath
// below the ground line. Either way the frontages are dashed off under the
// ground and named by their addresses, the roads that come in are named
// upright in their gaps, and the site is marked in the deck's style's red.

import type { StreetscapeBundle } from '../pipeline.js';
import { shortLead, terse } from './terse.js';
import { planeToImage, frameTop, mul3, inv3, BELOW_GROUND_M, FRAME_PX, type Face, type ScapeFrame, type StreetscapePlan } from '../fetch/streetscape.js';
import { deckCss, spreadFoot, SLIDE_W, SLIDE_H, BOOKLET_FOLD_CLEAR, type Slide } from './slides.js';
import { tpl, withTemplate, templateFor } from './template.js';
import { shortStreetName, type SheetMeta } from './sheet.js';
import { esc } from './chrome.js';
import { ledgerOf, drawnAt, pageNote, sourcesWithNote } from './provenanceNote.js';
import type { ProvenanceEntry } from '../lib/provenance.js';
import { SCAPE_SKY, type Elevation } from './elevation3d.js';
import { METRES_PER_STOREY } from '../fetch/buildings.js';
import { massingInks, heightBandOf } from './atlasKit.js';
import { shade } from './axonometric.js';
import type { Contribution, FaceHeritage } from '../fetch/streetscapeHeritage.js';
import { FRAME, frameOn } from './slideFrame.js';

const MARGIN = 15;
const BAND_TOP = 44;
/** How far above the face's highest ground its band runs at most, metres: nine storeys at the boundary and the sky over them. */
const SKY_M = 30;
/** Never lower than this over the highest ground, whatever the frames reach: four storeys. */
const MIN_SKY_M = 13;
/** An elevation's band runs to its tallest building (the 98th percentile of its metres' tops), at most this over the ground. */
const SKY_3D_M = 60;
/** The sky over a face's tallest building when every building is drawn whole, metres: enough that its roof reads as its roof. */
const WHOLE_SKY_M = 8;
/** The band of ground under an elevation, metres. */
const GROUND_BAND_M = 2.4;
const GROUND_FILL = '#5f6466';
const LABEL_ROWS = 3;
const ROW_MM = 4.6;
/** From the foot of a band to its labels' first row, the rows, and the caption under them with its scale bar. */
const LABEL_GAP = 2.2;
const LABELS_H = LABEL_ROWS * ROW_MM + 2;
const CAPTION_H = 7.6;
const FACE_GAP = 7;
/** From the page's foot up to where the faces' room ends: the fine print's five lines and the footer, mm. */
const FOOT_ROOM_MM = 27;
const PX_PER_MM = 96 / 25.4;
const SEAM_MM = 0.05;
const SCALES = [200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500];
/** The label type's size and a generous width per character, mm. */
const LABEL_MM = 1.75, CHAR_MM = 1.12;

const f2 = (v: number) => v.toFixed(2);
const bearingWord = (deg: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8];
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const monthName = (ym?: string) => { const m = ym?.match(/^(\d{4})-(\d{2})/); return m ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${m[1]}` : ''; };

interface Layout { scale: number; k: number; x0: number; pageW: number; bands: { top: number; zTop: number; zBot: number; h: number }[]; frame?: boolean }

/** How the buildings over the faces are filled: a white veil, not at all, or by their contribution to their conservation area. */
export type BuildingFill = 'veil' | 'none' | 'heritage' | 'bands';
export interface StreetscapeOptions {
  overlay?: boolean; fill?: BuildingFill; scale?: number; /** Every building whole in its band, the tallest included, and the scale whatever that needs (the deck's page). */ whole?: boolean;
  /**
   * In the printed booklet: how far clear of the spread's fold, mm, the site's frontage keeps. The street is drawn at
   * the next round scale at which it still runs from margin to margin with the site past the fold; what runs off the
   * sheet is cut at its margin.
   */
  clearFold?: number;
  /** Drawn into the slides' frame (render/slideFrame.ts): the figure's box, its caption's foot on the page's last line. */
  frame?: boolean;
  /** The ledger of the run that drew it, where the streetscape's own bundle carries none (the deck's page reads the deck's). */
  ledger?: ProvenanceEntry[];
}

/**
 * The deck's windows, smallest scale first: at each round scale from 1:1000, how far the street runs either way from the
 * site to fill the page's width, the slides' and the booklet's alike. The pipeline takes the first at which the street's
 * tallest buildings stand whole (`layoutFaces` with `whole`), so a low street is drawn 390 m long at 1:1000 and a street
 * of towers longer, smaller.
 */
export function deckWindows(): { scale: number; halfM: number; overM: number }[] {
  return [1000, 1250, 1500, 2000].map((scale) => ({ scale, halfM: Math.floor(((SLIDE_W - 2 * MARGIN) * scale) / 2000) - 1, overM: Math.ceil((OVER_MM * scale) / 1000) }));
}

/** How far past each margin the deck's street is drawn, mm: room for the booklet to move the site clear of its fold
 * and still run from margin to margin (Sami, 2026-12-17: "booklet still missing on the left"). */
const OVER_MM = 50;

/** The street's length the page shows, metres: the window less what runs past the margins. */
export const shownM = (p: StreetscapePlan): number => p.s1 - p.s0 - 2 * (p.overM ?? 0);

/**
 * The largest round scale at which the window fits the sheet's width and both bands its height; or, given `scale`, that
 * scale, on a sheet as long as the window then needs (and never shorter than A3), at A3's height. With `whole`, each band
 * must hold its face's tallest building whole (its third-tallest metre of roof, so a mast or a crane is not one), with a
 * little sky over it, whatever scale that needs.
 */
export function layoutFaces(b: StreetscapeBundle, scale?: number, whole = false, clearFold?: number, frame = false): Layout {
  const p = b.plan, len = p.s1 - p.s0, shown = shownM(p);
  // in the frame, the whole page's width as in the booklet (Sami 2026-12-15: "should be full page. same as it on
  // booklet"), its bands from under the right column's lead down to the page's last line
  const pageW = scale ? Math.max(SLIDE_W, Math.ceil((shown * 1000) / scale) + 2 * MARGIN) : SLIDE_W, width = pageW - 2 * MARGIN;
  // The site's own building on a face must fit its band whole, with a little sky over it: the scale follows the size
  // of the project. Its top, from the meshes' roofs or the recorded skyline over the site's frontages.
  const siteTop = (f: Face, i: number): number => {
    const spans = f.frontages.filter((fr) => fr.site).map((fr) => [Math.min(fr.s0, fr.s1), Math.max(fr.s0, fr.s1)] as const);
    if (!spans.length) return -Infinity;
    const over = (s: number) => spans.some(([a, c]) => s >= a && s <= c);
    const zs = [...(b.elevations?.[i]?.roofs ?? []), ...(b.elevations?.[i] ? [] : f.skyline ?? [])].filter((x) => over(x.s)).map((x) => x.z);
    return zs.length ? Math.max(...zs) + 2 : -Infinity;
  };
  const wanted = p.faces.map((f, i) => {
    const e = b.elevations?.[i];
    const site = siteTop(f, i);
    if (e) {
      // as high as the face's buildings stand, and a little sky over them
      const zs = e.ground.map((g) => g.z), lo = Math.min(...zs), hi = Math.max(...zs);
      const tops = e.tops.map((x) => x.z).sort((x, y) => x - y);
      // and over its tallest building, where its roofs are measured: a narrow tower is under 2% of a long face's metres
      const roofs = (e.roofs ?? []).map((x) => x.z).sort((x, y) => y - x);
      const reach = Math.max(tops[Math.floor(tops.length * 0.98)] ?? hi + SKY_M, roofs[2] ?? -Infinity) + 2;
      // whole: the tallest building whole, a tower set back from the building line too (its third-highest metre, so a
      // mast or a crane is not one)
      const tall = [...tops].reverse()[2] ?? -Infinity;
      const zMin = Math.max(hi + MIN_SKY_M, site, whole ? Math.max(roofs[2] ?? roofs[0] ?? -Infinity, tall) + WHOLE_SKY_M : -Infinity);
      return { zTop: Math.max(zMin, Math.min(hi + SKY_3D_M, reach)), zMin, zBot: lo - GROUND_BAND_M };
    }
    const zs = f.ground.map((g) => g.z);
    const lo = zs.length ? Math.min(...zs) : 0, hi = zs.length ? Math.max(...zs) : 0;
    // the frames are cut along one line, as high as three in four of the highest of them reach, so the face's top is straight
    const own = b.frames.filter((fr) => fr.side === f.side), top = Math.max(0, ...own.map((fr) => fr.tier ?? 0));
    const tops = own.filter((fr) => (fr.tier ?? 0) === top).map((fr) => frameTop(p, fr)).filter(Number.isFinite).sort((x, y) => x - y);
    // drawn from the recorded heights: as high as the roofline, within the room the meshes get
    const sky = f.skyline?.length && !own.length ? Math.max(...f.skyline.map((x) => x.z)) + 3 : -Infinity;
    const reach = tops.length ? tops[Math.floor(tops.length / 4)] : Math.max(hi + SKY_M, sky);
    const cap = Number.isFinite(sky) ? SKY_3D_M : SKY_M;
    const zMin = Math.max(hi + MIN_SKY_M, own.length ? -Infinity : site, whole && !own.length ? sky : -Infinity);
    return { zTop: Math.max(zMin, Math.min(hi + cap, reach)), zMin, zBot: lo - BELOW_GROUND_M - 0.6 };
  });
  // (the frame's from under the lead and the address, which stand level at the top: Sami 2026-12-15, "this sits very
  // low, this section should be placed higher", "especially the first one")
  const bandTop = frame ? FRAME_SCAPE_TOP : BAND_TOP;
  const room = (frame ? FRAME.base : SLIDE_H - FOOT_ROOM_MM) - bandTop - p.faces.length * (LABEL_GAP + LABELS_H + CAPTION_H) - (p.faces.length - 1) * FACE_GAP;
  // the scale the street's length allows, at which the faces fit at their lowest (the site's building whole); then
  // each band what it must have and its share of what is left, up to what it wants
  // (in the slides' frame the street from side to side, Sami 2026-12-15: "from side to side plese": the largest round
  // scale its length fits the width at, the faces cut lower at their tops where they then want more height than there is)
  let fit = scale ?? SCALES.find((s) => (shown * 1000) / s <= width + 1e-6 && (frame || wanted.reduce((t, r) => t + ((r.zMin - r.zBot) * 1000) / s, 0) <= room)) ?? SCALES[SCALES.length - 1];
  let x0 = MARGIN + (width - len * 1000 / fit) / 2;
  // The booklet's fold runs down the sheet's middle: the site's frontages, on any face, are kept clear of it, and the
  // street still runs from margin to margin (Sami, 2026-12-15: "the section needs to be full page"). The street is
  // drawn larger, at the next round scale at which one end can sit on its margin with the site past the fold; the
  // other end runs off the sheet and is cut at its margin.
  if (clearFold !== undefined) {
    const at = p.faces.flatMap((f) => f.frontages.filter((fr) => fr.site).flatMap((fr) => [fr.s0, fr.s1])
      .map((s) => (f.sRightward ? s - p.s0 : p.s1 - s)));
    const fold = pageW / 2, k0 = 1000 / fit;
    if (at.length) {
      const lo = Math.min(...at), hi = Math.max(...at);
      const onFold = x0 + hi * k0 > fold - clearFold && x0 + lo * k0 < fold + clearFold;
      // first, at the same scale, the street moved along into what it runs past the margins: the site past the fold,
      // both ends still beyond their margins
      const covers = (x: number) => x <= MARGIN + 1e-6 && x + len * k0 >= pageW - MARGIN - 1e-6;
      const slid = [fold + clearFold - lo * k0, fold - clearFold - hi * k0].filter(covers).sort((a, c) => Math.abs(a - x0) - Math.abs(c - x0))[0];
      if (onFold && slid !== undefined) x0 = slid;
      else if (onFold) {
        // the site past the fold on the right, the street's left end on the left margin; or the mirror of that
        const kRight = lo > 0 ? (fold + clearFold - MARGIN) / lo : Infinity;
        const kLeft = len - hi > 0 ? (pageW - MARGIN - fold + clearFold) / (len - hi) : Infinity;
        const want = Math.max(k0, Math.min(kRight, kLeft));
        // but every building stays whole at its top (Sami, 2026-12-16: "make sure buildings are not cropped ... from
        // the top"): a scale at which the faces' heights do not fit is not taken, and then the street, drawn as large
        // as they allow, leaves a strip at its margin end rather than lose a roof
        const fits = (sc: number) => wanted.reduce((t, r) => t + ((r.zMin - r.zBot) * 1000) / sc, 0) <= room + 1e-9;
        const round = [...SCALES].reverse().find((sc) => 1000 / sc >= want - 1e-9 && fits(sc));
        if (round) {
          fit = round;
          const kk = 1000 / fit;
          x0 = kRight <= kLeft ? MARGIN : pageW - MARGIN - len * kk;
        } else {
          fit = SCALES.find((sc) => sc <= fit && fits(sc)) ?? fit;
          const kk = 1000 / fit;
          x0 = kRight <= kLeft ? fold + clearFold - lo * kk : fold - clearFold - hi * kk;
        }
      }
    }
  }
  const k = 1000 / fit;
  let need = wanted.map((r) => (r.zMin - r.zBot) * k);
  // drawn larger, the faces may want more height than the page has: then each is cut lower at its top
  const needSum = need.reduce((t, v) => t + v, 0);
  if (needSum > room) need = need.map((v) => (v * room) / needSum);
  const more = wanted.map((r, i) => Math.max(0, (r.zTop - r.zBot) * k - need[i]));
  const spareMm = Math.max(0, room - need.reduce((t, v) => t + v, 0)), moreSum = more.reduce((t, v) => t + v, 0);
  const share = moreSum <= spareMm ? 1 : spareMm / (moreSum || 1);
  const ranges = wanted.map((r, i) => ({ zTop: r.zBot + (need[i] + more[i] * share) / k, zBot: r.zBot }));
  // what the faces leave of the page's height goes a third above them and a third between them; in the frame none
  // above them, the first face up under the words
  const spare = Math.max(0, room - ranges.reduce((t, r) => t + (r.zTop - r.zBot) * k, 0)) / 3;
  let top = bandTop + (frame ? 0 : spare);
  const bands = ranges.map((r) => {
    const h = (r.zTop - r.zBot) * k;
    const band = { top, zTop: r.zTop, zBot: r.zBot, h };
    top += h + LABEL_GAP + LABELS_H + CAPTION_H + FACE_GAP + spare;
    return band;
  });
  return { scale: fit, k, x0, pageW, bands, frame };
}

/** The sheet's page, mm: A3, or as long as a forced scale needs. */
export function streetscapePage(b: StreetscapeBundle, opts: StreetscapeOptions = {}): { widthMm: number; heightMm: number } {
  return { widthMm: layoutFaces(b, opts.scale).pageW, heightMm: SLIDE_H };
}

/** Rows of labels, each placed in the first row it fits without touching the one before. */
class Rows {
  private spans: [number, number][][] = Array.from({ length: LABEL_ROWS }, () => []);
  take(row: number, x0: number, x1: number) { this.spans[row].push([x0, x1]); }
  place(x0: number, x1: number, from = 0): number {
    for (let r = from; r < LABEL_ROWS; r++) if (!this.spans[r].some(([a, b]) => x0 < b + 0.8 && x1 > a - 0.8)) { this.spans[r].push([x0, x1]); return r; }
    return -1;
  }
}

function faceSvg(b: StreetscapeBundle, face: Face, L: Layout, i: number, overlay = false, fill: BuildingFill = 'veil'): { html: string; svg: string } {
  const t = tpl();
  const p = b.plan, band = L.bands[i], k = L.k;
  const X = (s: number) => (face.sRightward ? L.x0 + (s - p.s0) * k : L.x0 + (p.s1 - s) * k);
  const Y = (z: number) => band.top + (band.zTop - z) * k;
  const elev = b.elevations?.[i] ?? null;
  // the ground: the elevation's own, found in its meshes (ellipsoidal heights, as its picture is), else the elevation model's
  const groundLine = elev ? elev.ground : face.ground;
  const groundAt = (s: number) => {
    const g = groundLine;
    if (!g.length) return band.zBot + 0.6 + BELOW_GROUND_M;
    let j = 0;
    for (let q = 1; q < g.length; q++) if (Math.abs(g[q].s - s) < Math.abs(g[j].s - s)) j = q;
    return g[j].z;
  };
  // the frames: rectified slices without an elevation; with one, laid on it already, and only credited here
  const own = b.frames.filter((fr) => fr.side === face.side);
  const frames = elev ? [] : own;
  const views = own.filter((fr) => fr.tier === 0);

  // the frames, each its homography from the picture to the sheet, clipped to its strip and the footpath
  // the upper frames first, so the lower ones, which hold the street, lie over them where the two overlap
  const slices = elev ? elevationHtml(elev, X, Y, band, k) : [...frames].sort((x, y) => y.tier - x.tier).map((fr) => sliceHtml(b, face, fr, X, band.top, band.zTop, groundAt, k)).join('');

  const svg: string[] = [];
  // the ground at the boundary; under an elevation, a band of ground below it
  const ground = groundLine.map((g) => `${f2(X(g.s))},${f2(Y(g.z))}`).join(' ');
  if (elev && ground) {
    const xs = groundLine.map((g) => X(g.s));
    // (black and white alone: no dark band under the street, the ground a heavy line: Z. 2026-11)
    if (!t.plain) svg.push(`<polygon points="${ground} ${f2(xs[xs.length - 1])},${f2(band.top + band.h)} ${f2(xs[0])},${f2(band.top + band.h)}" fill="${GROUND_FILL}"/>`);
  }
  if (ground) svg.push(`<polyline points="${ground}" fill="none" stroke="${t.ink}" stroke-width="${t.plain ? 0.9 : 0.3}" stroke-linejoin="round"/>`);
  const her = b.heritage?.faces.find((h) => h.side === face.side);
  // the buildings' lines over the meshes, cut at the band's top where a tower runs past it, as the meshes are
  if (overlay && elev?.roofs?.length) {
    const xa = Math.min(X(p.s0), X(p.s1)), xb = Math.max(X(p.s0), X(p.s1));
    svg.push(`<clipPath id="band-${i}"><rect x="${f2(xa - 1)}" y="${f2(band.top)}" width="${f2(xb - xa + 2)}" height="${f2(band.h + BELOW_GROUND_M * k)}"/></clipPath><g clip-path="url(#band-${i})">${buildingLines(elev.offsetM, elev.roofs, face, X, Y, groundAt, t.site, fill, her, band.top)}</g>`);
  }
  // no mesh and no frames: the buildings at their recorded heights, in the colours of their storeys, cut at the band's
  // top where a tower runs past it (the tag says how high it goes)
  else if (!elev && !own.length && face.skyline?.length) {
    const xa = Math.min(X(p.s0), X(p.s1)), xb = Math.max(X(p.s0), X(p.s1));
    svg.push(`<clipPath id="band-${i}"><rect x="${f2(xa - 1)}" y="${f2(band.top)}" width="${f2(xb - xa + 2)}" height="${f2(band.h + BELOW_GROUND_M * k)}"/></clipPath><g clip-path="url(#band-${i})">${buildingLines(0, face.skyline, face, X, Y, groundAt, t.site, 'bands', her, band.top)}</g>`);
  }
  // the conservation areas the face stands in, bracketed over its band
  if (her?.areas.length) svg.push(areaBrackets(her, X, band.top, p.s0, p.s1));
  const footY = (s: number) => (elev ? band.top + band.h : Y(groundAt(s) - BELOW_GROUND_M));

  // the roads that come in, named upright in their gaps over the ground, as the street's own signs would be
  for (const g of face.gaps) {
    if (!g.road || Math.abs(X(g.s1) - X(g.s0)) < 3) continue;
    const x = (X(g.s0) + X(g.s1)) / 2 + 0.9, y = Y(Math.max(groundAt(g.s0), groundAt(g.s1))) - 2.5;
    svg.push(`<text x="${f2(x)}" y="${f2(y)}" transform="rotate(-90 ${f2(x)} ${f2(y)})" class="rd">${esc(titleCase(g.road))}</text>`);
  }
  const labelTop = band.top + band.h + LABEL_GAP;
  const rows = new Rows();
  const labels: string[] = [];
  const site = face.hasSite ? p.site : null;
  const siteX = site ? [X(site.s0), X(site.s1)].sort((a, c) => a - c) : null;
  if (siteX) { rows.take(0, siteX[0], siteX[1]); }

  // the frontages: a dashed line at each boundary, the address at the frontage's start as the viewer reads it
  const bounds = new Set<number>();
  for (const fr of face.frontages) { bounds.add(Math.round(fr.s0 * 2) / 2); bounds.add(Math.round(fr.s1 * 2) / 2); }
  for (const g of face.gaps) { bounds.add(Math.round(g.s0 * 2) / 2); bounds.add(Math.round(g.s1 * 2) / 2); }
  const items = [
    ...face.frontages.map((fr) => ({ s0: fr.s0, s1: fr.s1, lines: fr.number ? [fr.number, `${shortStreetName(fr.street)}.`] : [], site: fr.site, road: false })),
  ].sort((a, c) => Math.min(X(a.s0), X(a.s1)) - Math.min(X(c.s0), X(c.s1)));
  const leaderTo = new Map<number, number>();
  // the baseline of the lowest label set: in the frame the caption stands just under it, not under the rows' full
  // room (the review of 2026-12-16: "caption put closer to picture")
  let lowest = labelTop + (siteX ? ROW_MM * 2 + 2.6 : 1.9);
  for (const it of items) {
    if (!it.lines.length) continue;
    const xa = Math.min(X(it.s0), X(it.s1)), xb = Math.max(X(it.s0), X(it.s1));
    const w = Math.max(...it.lines.map((l) => l.length)) * CHAR_MM + 1;
    if (it.site) {
      // under the site's marker, centred on it
      const cx = (xa + xb) / 2;
      lowest = Math.max(lowest, labelTop + ROW_MM + 1.9 + (it.lines.length - 1) * 2.05);
      labels.push(`<text x="${f2(cx)}" y="${f2(labelTop + ROW_MM + 1.9)}" text-anchor="middle" class="lb site">${it.lines.map((l, j) => `<tspan x="${f2(cx)}" dy="${j ? 2.05 : 0}">${esc(l)}</tspan>`).join('')}</text>`);
      rows.take(1, cx - w / 2, cx + w / 2);
      continue;
    }
    const x = it.road ? (xa + xb) / 2 - w / 2 + 0.5 : xa + 0.7;
    // a label the margin would cut is left out (the street runs on past the margins)
    if (x < MARGIN - 0.5 || x + w > L.pageW - MARGIN + 0.5) continue;
    let lines = it.lines, row = rows.place(x, x + w);
    // a narrow frontage among narrow frontages keeps its number alone
    if (row < 0 && lines.length > 1) { lines = lines.slice(0, 1); row = rows.place(x, x + lines[0].length * CHAR_MM + 1); }
    if (row < 0) continue;
    const y = labelTop + row * ROW_MM + 1.9;
    lowest = Math.max(lowest, y + (lines.length - 1) * 2.05);
    labels.push(`<text x="${f2(x)}" y="${f2(y)}" class="lb${it.road ? ' road' : ''}">${lines.map((l, j) => `<tspan x="${f2(x)}" dy="${j ? 2.05 : 0}">${esc(l)}</tspan>`).join('')}</text>`);
    if (!it.road) { const key = Math.round((face.sRightward ? it.s0 : it.s1) * 2) / 2; leaderTo.set(key, Math.max(leaderTo.get(key) ?? 0, y + (lines.length - 1) * 2.05 + 0.6)); }
  }
  for (const s of bounds) {
    if (s <= p.s0 + 0.5 || s >= p.s1 - 0.5) continue;
    if (siteX && site && (Math.abs(s - site.s0) < 0.6 || Math.abs(s - site.s1) < 0.6)) continue;
    const y1 = leaderTo.get(s) ?? labelTop + 1;
    svg.push(`<line x1="${f2(X(s))}" y1="${f2(footY(s))}" x2="${f2(X(s))}" y2="${f2(y1)}" stroke="#7d817f" stroke-width="0.13" stroke-dasharray="0.9,0.7"/>`);
  }

  // the site: red dashes through the band and down to its marker, an arrowed box between them
  if (site && siteX) {
    for (const x of siteX) svg.push(`<line x1="${f2(x)}" y1="${f2(band.top + 2)}" x2="${f2(x)}" y2="${f2(labelTop + ROW_MM * 2 + 2.6)}" stroke="${t.site}" stroke-width="0.4" stroke-dasharray="2.2,1.1"/>`);
    const [xa, xb] = siteX, ym = labelTop + 1.4, hh = 1.3;
    svg.push(`<path d="M${f2(xa + 0.4)},${f2(ym)} L${f2(xa + 2)},${f2(ym - hh)} H${f2(xb - 2)} L${f2(xb - 0.4)},${f2(ym)} L${f2(xb - 2)},${f2(ym + hh)} H${f2(xa + 2)} Z" fill="#ffffff" stroke="${t.ink}" stroke-width="0.18"/>`);
    svg.push(`<text x="${f2((xa + xb) / 2)}" y="${f2(ym + 0.62)}" text-anchor="middle" class="lb">SITE</text>`);
  } else if (p.site) {
    // across the road from the site: its stretch, lightly
    const xs = [X(p.site.s0), X(p.site.s1)].sort((a, c) => a - c);
    for (const x of xs) svg.push(`<line x1="${f2(x)}" y1="${f2(band.top - 0.6)}" x2="${f2(x)}" y2="${f2(band.top + band.h)}" stroke="${t.site}" stroke-width="0.25" stroke-dasharray="0.8,1.2" opacity="0.8"/>`);
    svg.push(`<text x="${f2((xs[0] + xs[1]) / 2)}" y="${f2(band.top - 1.2)}" text-anchor="middle" class="lb opp">OPPOSITE THE SITE</text>`);
  }

  // the face's caption, its imagery's credit and the scale bar, just under its lowest label, in the frame and the
  // booklet alike, so it reads with its own face and not the next (Sami, 2026-12-16)
  const capY = Math.min(labelTop + LABELS_H, lowest + 3);
  const dates = views.map((fr) => fr.date).filter((d): d is string => !!d).sort();
  const months = dates.length ? (monthName(dates[0]) === monthName(dates[dates.length - 1]) ? monthName(dates[0]) : `${monthName(dates[0])} – ${monthName(dates[dates.length - 1])}`) : 'undated';
  const tiles = `Google Photorealistic 3D Tiles · ${(b.tileCredits ?? []).slice(0, 4).join(', ')}`;
  const ai = elev && b.ai?.sides.includes(elev.side) ? ` · AI-enhanced with Artlist, ${b.ai.model}` : '';
  const credit = elev
    ? (elev.draped ? `Street View © Google · ${views.length} panoramas · ${months}, laid on ${tiles}${ai}` : `${tiles}${ai}`)
    : views.length
      ? `Street View © Google · ${views.length} panoramas · ${months}`
      : (b.framesNote ? (face.skyline?.length ? 'Buildings at their recorded heights · no Street View frames' : 'No Street View frames') : '');
  // a face is the side of the street the viewer turns to: its name and the way the viewer looks are one
  const title = `${titleCase(p.street)}, the ${bearingWord(face.facing)} side, looking ${bearingWord(face.facing)}${face.hasSite ? ' · the site’s side' : ''}`;
  const bar = scaleBar(L, L.pageW - MARGIN, capY + 2.4);
  return {
    html: `${slices}<div class="abs cap" style="left:${MARGIN}mm;top:${f2(capY)}mm;width:${L.pageW - 2 * MARGIN - 70}mm"><span class="ct">${esc(title)}</span><span class="cr">${esc(credit)}</span></div>`,
    svg: `${svg.join('')}${labels.join('')}${bar}`,
  };
}

/**
 * A frontage's roofline in steps: its metres' building tops (`z`, over ground `g`), a lone metre's spike (a chimney, a
 * mast) passed over, grouped where they stand within `tol` metres of one another, a step narrower than `minRun`
 * metres folded into the neighbour nearer its height, each at the 80th percentile of its metres. A metre standing
 * under `minH` over its ground is open (a yard, a lane) and ends a building; a building is a list of steps.
 */
export function roofSteps(pts: { s: number; z: number; g: number }[], tol = 1.2, minRun = 3, minH = 2.5): { s0: number; s1: number; z: number; g: number }[][] {
  const med = (r: { z: number }[]) => { const zs = r.map((p) => p.z).sort((a, b) => a - b); return zs[Math.floor((zs.length - 1) / 2)]; };
  const sorted = [...pts].sort((a, b) => a.s - b.s);
  const smooth = sorted.map((p, i) => ({ ...p, z: med(sorted.slice(Math.max(0, i - 1), i + 2)) }));
  const buildings: (typeof smooth)[] = [];
  let cur: typeof smooth = [];
  for (const p of smooth) {
    if (p.z - p.g < minH || (cur.length && p.s - cur[cur.length - 1].s > 1.5)) { if (cur.length) buildings.push(cur); cur = []; }
    if (p.z - p.g >= minH) cur.push(p);
  }
  if (cur.length) buildings.push(cur);
  return buildings.filter((bd) => bd.length >= 2).map((bd) => {
    const runs: (typeof smooth)[] = [];
    for (const p of bd) {
      const r = runs[runs.length - 1];
      if (r && Math.abs(p.z - med(r)) <= tol) r.push(p); else runs.push([p]);
    }
    for (let i = runs.findIndex((r) => r.length < minRun); runs.length > 1 && i >= 0; i = runs.findIndex((r) => r.length < minRun)) {
      const m = med(runs[i]), l = runs[i - 1], r = runs[i + 1];
      const j = !l ? i + 1 : !r ? i - 1 : Math.abs(med(l) - m) <= Math.abs(med(r) - m) ? i - 1 : i + 1;
      const a = Math.min(i, j);
      runs.splice(a, 2, [...runs[a], ...runs[a + 1]]);
    }
    return runs.map((r) => {
      const zs = r.map((p) => p.z).sort((a, b) => a - b);
      return { s0: r[0].s - 0.5, s1: r[r.length - 1].s + 0.5, z: zs[Math.floor((zs.length - 1) * 0.8)], g: r.reduce((t, p) => t + p.g, 0) / r.length };
    });
  });
}

/** A building's tint by its contribution to its conservation area (Sydney DCP 2012), and the outline of an LEP heritage item. */
export const CONTRIBUTION_INK: Record<Contribution, string> = { Contributing: '#c98a3a', Neutral: '#ffffff', Detracting: '#5b6b8c' };
export const ITEM_INK = '#8a2b1f';
const AREA_INK = '#5a4a3a';

/**
 * The buildings drawn over a face, gently: each frontage's building a shape over the picture (a veil of white, an
 * outline alone, or tinted by its contribution to its conservation area with the LEP's heritage items outlined and
 * named), its roofline in steps and down to the ground at its ends (the party walls at the lot lines) in a hairline,
 * floor lines at its storeys (its measured height at METRES_PER_STOREY a storey, evenly spaced) in white, and over
 * its tallest step its height over the ground and its level in AHD. The site's building in the site's red.
 */
/** Where the frame's first face starts: under the lead and the address, two lines each at the frame's subtitle. */
const FRAME_SCAPE_TOP = 52;

function buildingLines(offsetM: number, roofs: { s: number; z: number }[], face: Face, X: (s: number) => number, Y: (z: number) => number, groundAt: (s: number) => number, siteInk: string, fill: BuildingFill = 'veil', her?: FaceHeritage, bandTop?: number): string {
  const lines: string[] = [], floors: string[] = [], tags: { x: number; y: number; h: number; text: string[]; site: boolean; item?: string }[] = [];
  // each heritage item named once over the run of frontages it covers
  let lastItem = '';
  for (const fr of [...face.frontages].sort((p, q) => Math.min(p.s0, p.s1) - Math.min(q.s0, q.s1))) {
    const a = Math.min(fr.s0, fr.s1), b = Math.max(fr.s0, fr.s1);
    const h8 = fill === 'heritage' ? her?.frontages.find((x) => Math.abs(x.s0 - fr.s0) < 0.01 && Math.abs(x.s1 - fr.s1) < 0.01) : undefined;
    const itemId = h8?.item?.id ?? '', named = !!itemId && itemId !== lastItem;
    let drawn = false;
    const pts = roofs.filter((r) => r.s > a && r.s < b).map((r) => ({ s: r.s, z: r.z, g: groundAt(r.s) }));
    for (const steps of roofSteps(pts)) {
      const s0 = Math.max(a, steps[0].s0), s1 = Math.min(b, steps[steps.length - 1].s1);
      const d = [`M${f2(X(s0))},${f2(Y(groundAt(s0)))}`, `V${f2(Y(steps[0].z))}`];
      steps.forEach((st, k) => {
        d.push(`H${f2(X(k === steps.length - 1 ? s1 : st.s1))}`);
        if (k < steps.length - 1) d.push(`V${f2(Y(steps[k + 1].z))}`);
        const h = st.z - st.g, n = Math.max(1, Math.round(h / METRES_PER_STOREY));
        for (let j = 1; j < n; j++) floors.push(`M${f2(X(Math.max(s0, st.s0)))},${f2(Y(st.g + (j * h) / n))}H${f2(X(Math.min(s1, st.s1)))}`);
      });
      d.push(`V${f2(Y(groundAt(s1)))}`);
      // and back along the ground, so the building is a shape to fill
      for (let q = Math.floor(s1); q > s0; q--) d.push(`L${f2(X(q))},${f2(Y(groundAt(q)))}`);
      d.push(`L${f2(X(s0))},${f2(Y(groundAt(s0)))}Z`);
      const top = steps.reduce((m, st) => (st.z - st.g > m.z - m.g ? st : m));
      const h = top.z - top.g;
      // drawn from the recorded heights: each building a block in the colour of its storeys, as the height of buildings page and the massing colour them
      const band = fill === 'bands' ? massingInks().bands[heightBandOf(h)] : '';
      const style = fill === 'heritage'
        ? [h8?.rating ? `fill:${CONTRIBUTION_INK[h8.rating]}` : 'fill:none', fr.site ? `stroke:${siteInk}` : itemId ? `stroke:${ITEM_INK}` : ''].filter(Boolean).join(';')
        : fill === 'bands' ? (fr.site ? `fill:${siteInk};stroke:${shade(siteInk, 0.55)}` : `fill:${band};stroke:${shade(band, 0.55)}`)
        : fr.site ? `${fill === 'none' ? '' : `fill:${siteInk};`}stroke:${siteInk}` : '';
      const cls = ['bl', fill === 'veil' ? '' : fill, h8?.rating ? h8.rating.toLowerCase() : '', itemId ? 'item' : '', fr.site ? 'site' : ''].filter(Boolean).join(' ');
      lines.push(`<path d="${d.join('')}" class="${cls}"${style ? ` style="${style}"` : ''}/>`);
      tags.push({ x: (X(Math.max(s0, top.s0)) + X(Math.min(s1, top.s1))) / 2, y: Y(top.z) - 0.9, h, site: !!fr.site, ...(named && !drawn ? { item: itemId } : {}),
        text: [`${h.toFixed(1)} m · ${Math.max(1, Math.round(h / METRES_PER_STOREY))} ST`, `RL ${(top.z - offsetM).toFixed(1)}`] });
      drawn = true;
    }
    if (drawn || !itemId) lastItem = itemId;
  }
  // the heritage items first, then the tallest, each where it clears those already set
  const set: [number, number, number, number][] = [];
  const out: string[] = [];
  for (const tg of tags.sort((p, q) => Number(!!q.item) - Number(!!p.item) || q.h - p.h)) {
    const text = tg.item ? [tg.item, ...tg.text] : tg.text;
    // a building cut at the band's top keeps its tag, just inside the band
    if (bandTop != null && tg.y - 1.75 * text.length - 0.1 < bandTop + 0.6) tg.y = bandTop + 1.75 * text.length + 0.7;
    const w = Math.max(...text.map((l) => l.length)) * 0.82 + 0.6, box: [number, number, number, number] = [tg.x - w / 2, tg.y - 1.75 * text.length - 0.1, tg.x + w / 2, tg.y + 0.4];
    if (set.some((o) => box[0] < o[2] && o[0] < box[2] && box[1] < o[3] && o[1] < box[3])) continue;
    set.push(box);
    const y = tg.y - 1.75 * (text.length - 1);
    out.push(`<text x="${f2(tg.x)}" y="${f2(y)}" text-anchor="middle" class="bh${tg.site ? ' site' : ''}">${text.map((l, j) => `<tspan x="${f2(tg.x)}"${j ? ' dy="1.75"' : ''}${tg.item && !j ? ' class="hi"' : ''}>${esc(l)}</tspan>`).join('')}</text>`);
  }
  return `<g>${lines.join('')}${floors.length ? `<path d="${floors.join('')}" class="fl"/>` : ''}${out.join('')}</g>`;
}

/** The conservation areas along a face, each a bracket over the band from where it starts to where it ends, named at its start as the viewer reads; an end the window cuts has no tick. */
function areaBrackets(her: FaceHeritage, X: (s: number) => number, top: number, sMin: number, sMax: number): string {
  const y = top - 4.2, out: string[] = [];
  for (const a of her.areas) {
    const [sa, sb] = X(a.s0) <= X(a.s1) ? [a.s0, a.s1] : [a.s1, a.s0];
    const xa = X(sa), xb = X(sb), tick = (s: number) => (s <= sMin + 1 || s >= sMax - 1 ? 0 : 1);
    out.push(`<path d="M${f2(xa + 0.3)},${f2(y + tick(sa))}V${f2(y)}H${f2(xb - 0.3)}V${f2(y + tick(sb))}" class="ha"/>`);
    const full = `${a.name.toUpperCase()} CONSERVATION AREA · ${a.id}`, short = a.id;
    const text = full.length * 1.1 + 1 <= xb - xa ? full : short.length * 1.1 + 1 <= xb - xa ? short : '';
    if (text) out.push(`<text x="${f2(xa + 0.6)}" y="${f2(y - 0.7)}" class="hn">${esc(text)}</text>`);
  }
  return `<g>${out.join('')}</g>`;
}

/** An elevation in its band: the picture placed by what it spans, the band cutting it to the face's sky and ground. */
function elevationHtml(e: Elevation, X: (s: number) => number, Y: (z: number) => number, band: Layout['bands'][number], k: number): string {
  const xa = Math.min(X(e.sAtLeft), X(e.sAtRight)), w = Math.abs(X(e.sAtRight) - X(e.sAtLeft));
  return `<div class="abs elev" style="left:${f2(xa)}mm;top:${f2(band.top)}mm;width:${f2(w)}mm;height:${f2(band.h)}mm"><img src="data/${esc(e.file)}" style="left:0;top:${f2(Y(e.zTop) - band.top)}mm;width:${f2(w)}mm;height:${f2((e.zTop - e.zBottom) * k)}mm" alt=""></div>`;
}

function sliceHtml(b: StreetscapeBundle, face: Face, fr: ScapeFrame, X: (s: number) => number, top: number, zTop: number, groundAt: (s: number) => number, k: number): string {
  // a hair of overlap either side, so neighbouring frames meet without a seam of paper between them
  const sA = Math.min(fr.a, fr.b), sB = Math.max(fr.a, fr.b);
  const left = Math.min(X(sA), X(sB)) - SEAM_MM, wMm = Math.abs(X(sB) - X(sA)) + 2 * SEAM_MM;
  // the sheet's px, from the slice's corner, to the face's (s, z): s runs with the sheet or against it
  const K = k * PX_PER_MM, sgn = face.sRightward ? 1 : -1;
  const sAtLeft = face.sRightward ? sA - SEAM_MM / k : sB + SEAM_MM / k;
  const sheetToPlane = [[sgn / K, 0, sAtLeft], [0, -1 / K, zTop], [0, 0, 1]];
  let T = inv3(mul3(planeToImage(b.plan, fr), sheetToPlane));
  // the picture's middle comes out with a positive w, or the browser takes it for behind the eye
  if (T[2][0] * (FRAME_PX / 2) + T[2][1] * (FRAME_PX / 2) + T[2][2] < 0) T = T.map((r) => r.map((v) => -v));
  const n = (v: number) => Number(v.toPrecision(9));
  const m3d = [T[0][0], T[1][0], 0, T[2][0], T[0][1], T[1][1], 0, T[2][1], 0, 0, 1, 0, T[0][2], T[1][2], 0, T[2][2]].map(n).join(',');
  // the clip: the strip's top and sides, and along its foot the footpath below the ground line, right to left
  const steps = Math.max(2, Math.ceil(sB - sA));
  const foot = Array.from({ length: steps + 1 }, (_, j) => {
    const s = sA + ((sB - sA) * j) / steps;
    return { x: Math.min(wMm, Math.max(0, X(s) - left)), y: (zTop - (groundAt(s) - BELOW_GROUND_M)) * k };
  }).sort((p, q) => q.x - p.x);
  foot[0].x = wMm; foot[foot.length - 1].x = 0;
  const clip = `polygon(0mm 0mm, ${f2(wMm)}mm 0mm, ${foot.map((p) => `${f2(p.x)}mm ${f2(p.y)}mm`).join(', ')})`;
  const h = Math.max(...foot.map((p) => p.y)) + 1;
  return `<div class="abs slice" style="left:${f2(left)}mm;top:${f2(top)}mm;width:${f2(wMm)}mm;height:${f2(h)}mm;clip-path:${clip}"><img src="data/${esc(fr.file)}" style="transform:matrix3d(${m3d})" alt=""></div>`;
}

function scaleBar(L: Layout, right: number, y: number): string {
  const steps = L.scale <= 500 ? [0, 10, 20, 50] : L.scale <= 1000 ? [0, 20, 50, 100] : [0, 50, 100, 200];
  const w = steps[steps.length - 1] * L.k, x0 = right - w;
  const ticks = steps.map((s) => `<line x1="${f2(x0 + s * L.k)}" y1="${f2(y - 0.9)}" x2="${f2(x0 + s * L.k)}" y2="${f2(y + 0.9)}" stroke="#2a2e2c" stroke-width="0.15"/><text x="${f2(x0 + s * L.k)}" y="${f2(y + 3.1)}" text-anchor="middle" class="lb sb">${s}${s === steps[steps.length - 1] ? ' M' : ''}</text>`).join('');
  return `<line x1="${f2(x0)}" y1="${f2(y)}" x2="${f2(right)}" y2="${f2(y)}" stroke="#2a2e2c" stroke-width="0.25"/>${ticks}<text x="${f2(x0 - 2)}" y="${f2(y + 0.6)}" text-anchor="end" class="lb sb">1:${L.scale} AT ${L.pageW === SLIDE_W || L.frame ? 'A3' : `${L.pageW} × ${SLIDE_H} MM`}</text>`;
}

/** What the sheet says above the faces: the street's length and fall, and the site's frontage. */
export function streetscapeSentences(b: StreetscapeBundle): string[] {
  const p = b.plan, out: string[] = [];
  const g = p.faces[0]?.ground ?? [];
  const len = Math.round(shownM(p));
  if (g.length > 1) {
    const a = g[0], z = g[g.length - 1], fall = Math.abs(a.z - z.z);
    const toward = bearingWord(((a.z > z.z ? 0 : 180) + (Math.atan2(p.axis.x, p.axis.y) * 180) / Math.PI + 360) % 360);
    out.push(fall < 0.5 ? `${titleCase(p.street)} runs ${len} m here, nearly level.` : `${titleCase(p.street)} runs ${len} m here, falling ${fall.toFixed(1)} m to the ${toward}.`);
  } else out.push(`${titleCase(p.street)} runs ${len} m here.`);
  const sf = p.faces.find((f) => f.hasSite);
  if (sf && p.site) {
    const own = sf.frontages.filter((f) => f.site);
    const w = Math.round(p.site.s1 - p.site.s0);
    const others = sf.frontages.filter((f) => !f.site).length;
    out.push(`The site’s frontage is ${w} m${own.length === 1 && own[0].address ? `, ${titleCase(own[0].address)}` : ''}, among ${others} other propert${others === 1 ? 'y' : 'ies'} on its side of the window.`);
  }
  return out;
}

/** What the sheet says of the street's heritage: the conservation areas it runs through, and how its buildings are rated in them. */
export function heritageSentence(b: StreetscapeBundle): string {
  const h = b.heritage;
  if (!h) return '';
  const areas = [...new Map(h.faces.flatMap((f) => f.areas).map((a) => [a.id, a])).values()];
  const fronts = h.faces.flatMap((f) => f.frontages);
  const n = (r: Contribution) => fronts.filter((x) => x.rating === r).length;
  const items = new Set(fronts.map((x) => x.item?.id).filter(Boolean)).size;
  const where = areas.length ? `It runs through the ${areas.map((a) => `${a.name} (${a.id})`).join(', ').replace(/, ([^,]*)$/, ' and $1')} conservation area${areas.length === 1 ? '' : 's'}` : 'It runs through no conservation area';
  const rated = n('Contributing') + n('Neutral') + n('Detracting');
  return `${where}${rated ? `: of its ${rated} rated frontages, ${n('Contributing')} contribute, ${n('Neutral')} ${n('Neutral') === 1 ? 'is' : 'are'} neutral and ${n('Detracting')} detract` : ''}${items ? `; ${items} heritage item${items === 1 ? '' : 's'} of the LEP front it` : ''}.`;
}

/**
 * The sheet. `overlay` draws the buildings' lines, heights and levels over the 3D faces, filled by `fill`; `scale`
 * forces the scale, on a page as long as the street then needs.
 */
export function renderStreetscape(b: StreetscapeBundle, meta: SheetMeta, opts: StreetscapeOptions = {}): string {
  // in the deck's style: the active template, one of the maps' four (the CLI's --template)
  return withTemplate(templateFor('slides', tpl().id), () => drawStreetscape(b, meta, opts));
}

function legendSvg(x: number, y: number): string {
  const items: [string, string, string][] = [
    ['CONTRIBUTING', `fill:${CONTRIBUTION_INK.Contributing}`, 'contributing'], ['NEUTRAL', `fill:${CONTRIBUTION_INK.Neutral}`, 'neutral'], ['DETRACTING', `fill:${CONTRIBUTION_INK.Detracting}`, 'detracting'],
    ['NOT RATED', 'fill:none', ''], ['HERITAGE ITEM (LEP)', `fill:none;stroke:${ITEM_INK}`, 'item'],
  ];
  let cx = x;
  const out = items.map(([label, style, cls]) => {
    const g = `<rect x="${f2(cx)}" y="${f2(y - 2)}" width="4" height="2.6" class="bl heritage${cls ? ` ${cls}` : ''}" style="${style}"/><text x="${f2(cx + 5.2)}" y="${f2(y)}" class="lb sb">${label}</text>`;
    cx += 5.2 + label.length * CHAR_MM + 5;
    return g;
  });
  return `<text x="${f2(x)}" y="${f2(y - 3.6)}" class="lb sb">CONTRIBUTION TO THE CONSERVATION AREA (SYDNEY DCP 2012)</text>${out.join('')}`;
}

/** What a streetscape draws, whether on its own page or as a page of the deck. */
function streetscapeParts(b: StreetscapeBundle, opts: StreetscapeOptions) {
  const overlay = !!opts.overlay || opts.fill === 'heritage', fill: BuildingFill = opts.fill === 'heritage' && !b.heritage ? 'veil' : (opts.fill ?? 'veil');
  const L = layoutFaces(b, opts.scale, !!opts.whole, opts.clearFold, !!opts.frame);
  const W = L.pageW;
  const faces = b.plan.faces.map((f, i) => faceSvg(b, f, L, i, overlay, fill));
  const lined = overlay && !!b.elevations?.some((e) => e?.roofs?.length);
  // (short, the street's own first and its heritage after it: the heritage is what the page is read for)
  const lead = (terse() ? [streetscapeSentences(b)[0], heritageSentence(b)] : [...streetscapeSentences(b), heritageSentence(b)]).filter(Boolean).join(' ');
  const sources = [
    b.elevations?.some(Boolean) ? `Faces: orthographic elevations of Google’s Photorealistic 3D Tiles${b.elevations.some((e) => e?.draped) ? ', each Google Street View photograph laid on the meshes from where its camera stood, so a facade is the photograph’s and stands at its own depth; the street’s trees, and what no photograph saw clear (a roof, a wall behind a tree from every camera), keep the meshes’ own texture, and the meshes’ outlines, as photogrammetry, are soft' : ' (photogrammetry, so trees and fine detail are approximate)'}. Seen square from the street’s centreline with its near half cut away, and with what stands more than 35 m behind the boundary left out; the ground line is the elevation model’s at the boundary, set on the meshes${b.groundOffsetM !== undefined ? `, which stand ${b.groundOffsetM.toFixed(1)} m above AHD here` : ''}.` : b.frames.length ? 'Frames: Google Street View, each rectified onto its frontage’s boundary as a plane, so the street reads at one true scale; what stands in front of the boundary (trees, cars, awnings) reads larger, a building set back from it smaller, and the seams between frames are the frames’, not the street’s.' : (b.framesNote ?? ''),
    !b.elevations?.some(Boolean) && !b.frames.length && b.plan.faces.some((f) => f.skyline?.length) ? 'Faces: each building as a block at its recorded height behind its frontage (footprints and heights from Overture Maps Foundation, or 3.1 m a storey), its floor lines at 3.1 m a storey, coloured by its storeys as the height of buildings page keys them, the site’s in the site’s ink; no photographs, since Street View frames need GOOGLE_MAPS_API_KEY.' : '',
    'Frontages and addresses: NSW property and cadastre layers (NSW Spatial Services); a frontage is where a ray square to the street from its centreline first meets a property boundary.',
    lined ? `Buildings (${fill === 'heritage' ? 'the tinted shapes over the faces' : fill === 'none' ? 'the outlines over the faces' : 'the pale veils over the faces'}): each frontage’s building as the meshes stand at and behind its boundary (the street’s trees and the awnings over the footpath cut away, a garden’s trees left out), in steps where it changes by more than a metre; floor lines at ${METRES_PER_STOREY} m a storey of the measured height, evenly spaced, not surveyed; heights over the ground at the boundary and levels in AHD, to about a metre.` : '',
    b.ai ? `AI-enhanced and illustrative: ${b.ai.tiles} of ${b.ai.of} tiles of the faces redrawn by ${b.ai.model} through Artlist, each scaled back into its place, so ${b.elevations?.some((e) => e?.draped) ? 'the outlines and the photographed facades stand where they did, but the trees, the seams and what neither the photographs nor the meshes showed are the model’s' : 'the outlines stand where the meshes put them, but every facade, window and tree is the model’s, drawn on the meshes’ shapes and colours, not the buildings’ own'}; the measured drawing is STREETSCAPE.pdf.` : '',
    b.heritage ? `Heritage: conservation areas and heritage items, ${b.heritage.plan} (NSW Planning)${b.heritage.ratings ? `; contributions, ${b.heritage.ratings}` : ''}; each read 3 m behind its frontage’s boundary, a rating by the most of its length, so a corner or a deep lot can read its neighbour’s. Indicative: the plan’s own maps and schedule govern.` : '',
    `Ground: ${b.demSource ?? 'no elevation model'}, at the boundary, indicative to about a metre.`,
    `Retrieved ${b.generatedAt.slice(0, 10)}.`,
  ].filter(Boolean).join(' ');
  // what the sources line read from a local copy while a portal was down: its dagger and note (nothing, drawn live)
  const copies = pageNote(sources, ledgerOf(b) ?? opts.ledger, drawnAt(b));
  const subtitle = `${b.siteAddress} · ${titleCase(b.plan.street)}, both sides, ${Math.round(shownM(b.plan))} m · 1:${L.scale}`;
  let body = `  ${faces.map((f) => f.html).join('\n  ')}
  <svg class="over" width="${W}mm" height="${SLIDE_H}mm" viewBox="0 0 ${W} ${SLIDE_H}">${faces.map((f) => f.svg).join('')}${lined && fill === 'heritage' ? legendSvg(MARGIN, 37.5) : ''}</svg>`;
  // moved off the fold, the street is cut at the margins
  if (opts.clearFold !== undefined || b.plan.overM) body = `<div class="abs" style="left:0;top:0;width:${W}mm;height:${SLIDE_H}mm;clip-path:inset(0 ${MARGIN - 0.5}mm 0 ${MARGIN - 0.5}mm)">\n${body}\n</div>`;
  return { W, lead, sources, copies, subtitle, body };
}

/**
 * The streetscape's own rules, scoped to the page or slide that carries the class `scape`, so the deck's other pages
 * keep theirs. A face's caption sets its name on one line and its imagery's credit on the next, under it (Z. 2026-11).
 */
function scapeCss(): string {
  const t = tpl();
  return `
  .scape .slice { overflow: hidden; }
  .scape .slice img { position: absolute; left: 0; top: 0; width: ${FRAME_PX}px; height: ${FRAME_PX}px; transform-origin: 0 0; max-width: none; }
  .scape .elev { overflow: hidden; background: ${SCAPE_SKY}; }
  .scape .elev img { position: absolute; max-width: none; }
  .scape .rd { font-size: 2.3px; font-weight: 500; letter-spacing: 0.02em; fill: #2a2e2c; paint-order: stroke; stroke: ${SCAPE_SKY}; stroke-width: 0.7px; stroke-linejoin: round; }
  .scape svg.over { position: absolute; left: 0; top: 0; overflow: visible; }
  .scape .lb { font-size: ${LABEL_MM}px; font-weight: 600; letter-spacing: 0.04em; fill: #2a2e2c; }
  .scape .lb.road { fill: #6a7572; font-weight: 500; letter-spacing: 0.08em; }
  .scape .lb.site { fill: ${t.site}; }
  .scape .lb.opp { fill: ${t.site}; font-weight: 500; letter-spacing: 0.1em; paint-order: stroke; stroke: #ffffff; stroke-width: 0.5px; stroke-linejoin: round; }
  .scape .lb.sb { font-weight: 500; fill: #454f4b; }
  .scape .bl { fill: #ffffff; fill-opacity: 0.3; stroke: #2a2e2c; stroke-opacity: 0.5; stroke-width: 0.14px; stroke-linejoin: miter; }
  .scape .bl.site { fill-opacity: 0.14; stroke-opacity: 0.85; stroke-width: 0.2px; }
  .scape .bl.none { fill: none; stroke-opacity: 0.75; stroke-width: 0.16px; }
  .scape .bl.bands { fill-opacity: 1; stroke-opacity: 1; stroke-width: 0.18px; stroke-linejoin: round; }
  .scape .bl.none.site { stroke-opacity: 1; stroke-width: 0.3px; }
  .scape .bl.heritage { fill-opacity: 0.42; stroke-opacity: 0.6; }
  .scape .bl.heritage.neutral { fill-opacity: 0.5; }
  .scape .bl.heritage.item { stroke-opacity: 1; stroke-width: 0.32px; }
  .scape .bl.heritage.site { stroke-opacity: 1; stroke-width: 0.36px; }
  .scape .bh .hi { fill: ${ITEM_INK}; font-weight: 700; }
  .scape .ha { fill: none; stroke: ${AREA_INK}; stroke-width: 0.22px; }
  .scape .hn { font-size: 1.45px; font-weight: 600; letter-spacing: 0.06em; fill: ${AREA_INK}; }
  .scape .fl { fill: none; stroke: #ffffff; stroke-width: 0.14px; opacity: 0.7; }
  .scape .bh { font-size: 1.3px; font-weight: 500; letter-spacing: 0.02em; fill: #3a403d; paint-order: stroke; stroke: #ffffff; stroke-width: 0.4px; stroke-linejoin: round; }
  .scape .bh.site { fill: ${t.site}; }
  .scape .cap { font-size: 2.5mm; }
  .scape .cap .ct { display: block; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .scape .cap .cr { display: block; margin-top: 0.5mm; color: #6a7572; font-size: 2.1mm; }
  .scape .lead { font-size: 3.05mm; line-height: 1.38; font-weight: 600; color: ${t.site}; }
  .scape .src { font-size: 2.1mm; line-height: 1.3; color: #6a7572; column-count: 2; column-gap: 10mm; }`;
}

function drawStreetscape(b: StreetscapeBundle, meta: SheetMeta, opts: StreetscapeOptions): string {
  const t = tpl();
  const { W, lead, sources, copies, subtitle, body } = streetscapeParts(b, opts);
  const footerLeft = ['SITE ANALYST — STREETSCAPE', b.siteAddress, meta.client ? `for ${meta.client}` : '', meta.jobNo ? `job ${meta.jobNo}` : ''].filter(Boolean).join(' · ');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(b.siteAddress)} — STREETSCAPE</title>
<style>
${deckCss()}${W === SLIDE_W ? '' : `
  @page { size: ${W}mm ${SLIDE_H}mm; margin: 0; }
  .slide { width: ${W}mm; }`}${scapeCss()}
</style></head>
<body>
<section class="slide scape" id="streetscape">
  <div class="abs rh" style="left:${MARGIN}mm;top:10mm;width:${W - 2 * MARGIN}mm"><span>Streetscape</span><span>${esc(b.siteAddress)}</span></div>
  <div class="abs title" style="left:${MARGIN}mm;top:17.5mm;width:200mm">Streetscape</div>
  <div class="abs subtitle" style="left:${MARGIN}mm;top:26.5mm;width:200mm">${esc(subtitle)}${b.ai ? ` · <span style="color:${t.site};font-weight:600;letter-spacing:0.08em">AI-ENHANCED · ILLUSTRATIVE</span>` : ''}</div>
  <div class="abs lead" style="left:${W - MARGIN - 150}mm;top:17.5mm;width:150mm">${esc(shortLead(lead, 2, 260))}</div>
${body}
  <div class="abs src" style="left:${MARGIN}mm;bottom:12mm;width:${W - 2 * MARGIN}mm">${sourcesWithNote(sources, copies, esc)}</div>
  <div class="abs foot" data-print-check style="left:${MARGIN}mm;top:${SLIDE_H - 10}mm;width:${W - 2 * MARGIN}mm"><span>${esc(footerLeft)}</span><span>generated ${esc(b.generatedAt.slice(0, 10))}</span></div>
</section>
</body></html>`;
}

/**
 * The streetscape as a page of the overall analysis, after the character page: the faces across the spread under the
 * deck's own heading, no rule under the subtitle, the lead over the right-hand page, the sources in two columns across
 * the foot. On A3 at the scale that fits.
 */
/** The deck's streetscape page, or none: the deck takes it only where Google's 3D tiles drew a face, never as Street View frames or blocks. */
export function deckStreetscapeSlide(b: StreetscapeBundle | undefined, opts: Omit<StreetscapeOptions, 'scale'> = {}): Slide | null {
  return b?.elevations?.some(Boolean) ? streetscapeSlide(b, opts) : null;
}

export function streetscapeSlide(b: StreetscapeBundle, opts: Omit<StreetscapeOptions, 'scale'> = {}): Slide {
  if (!frameOn()) return streetscapeSlideSpread(b, opts); // the booklet's spread, as it was (render/slideFrame.ts)
  const t = tpl();
  // the deck's page: every building whole, the tallest included, at whatever scale that needs, across the whole page
  // as in the booklet (Sami 2026-12-15: "same here"), under the frame's header (Sami's template, 2026-12); the
  // subtitle and the lead on the right column over the street, the sources on the header line
  const { lead, sources, copies, subtitle, body } = streetscapeParts(b, { whole: true, frame: true, ...opts });
  // (the street's photographs in their colours whatever the style prints its others in: Z. 2026-11, "use colourful images")
  const figureHtml = `<div class="scape" data-photos="colour"><div class="abs" style="left:0;top:0;width:${SLIDE_W}mm;height:${SLIDE_H}mm">
${body}
</div></div>`;
  // (its lead under the page's title, level with the address: Sami's comments, 2026-12-15)
  return { id: '03b_streetscape', title: 'Streetscape', subtitle, textHtml: '', figureHtml, bleed: true, plain: true, accent: t.site, css: scapeCss(), narrative: lead, leadBeside: true, sources, copies };
}

/** The booklet's spread of the page above (render/slideFrame.ts): the slides' frame is not for print. */
function streetscapeSlideSpread(b: StreetscapeBundle, opts: Omit<StreetscapeOptions, 'scale'> = {}): Slide {
  const t = tpl();
  // the deck's page: every building whole, the tallest included, at whatever scale that needs
  const { lead, sources, copies, subtitle, body } = streetscapeParts(b, { whole: true, ...opts });
  // (the street's photographs in their colours whatever the style prints its others in: Z. 2026-11, "use colourful images")
  const figureHtml = `<div class="scape" data-photos="colour">
  <div class="abs lead" style="left:${SLIDE_W - MARGIN - 150}mm;top:17.5mm;width:150mm">${esc(shortLead(lead, 2, 260))}</div>
${body}
  ${spreadFoot(sources, '', copies)}
</div>`;
  return { id: '03b_streetscape', title: 'Streetscape', subtitle, textHtml: '', figureHtml, full: true, plain: true, accent: t.site, css: scapeCss(),
    // the site stands in the street's middle, on the fold; in the booklet it is moved off it (Sami, 2026-12-14)
    booklet: opts.clearFold !== undefined ? undefined : () => streetscapeSlideSpread(b, { ...opts, clearFold: BOOKLET_FOLD_CLEAR }) };
}
