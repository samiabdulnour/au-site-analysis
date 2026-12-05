/**
 * Fills as a bitmap of dots: an ordered (Bayer) dither on a grid square to the page, each kept cell a round dot.
 * Kingfisher's site sheet draws its climate this way, and its context sheet and decks draw their zone grounds this
 * way (Template.groundDots).
 *
 * Each dot is a zero-length line stroked with a round cap (ditherPaint): one short line in the PDF, where a drawn
 * circle is four curves (on an A1 site sheet, 2.5 MB rather than 8.2). Dots, not a pattern fill, which Chromium
 * prints as pictures.
 */

type Pt = [number, number];

/** The 4×4 ordered (Bayer) dither: each cell's threshold, so a density of k keeps about k of the cells, evenly spread. */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Whether the dither keeps the cell (gx, gy) at density k (0 to 1). */
export const keeps = (gx: number, gy: number, k: number): boolean => (BAYER4[(gy & 3) * 4 + (gx & 3)] + 0.5) / 16 < k;

/** The rings of an SVG path written as absolute M, L and Z only (pathFromRings, ringsPath, a swatch's rect as M/H/V/Z). */
export function ringsOfPath(d: string): Pt[][] {
  const rings: Pt[][] = [];
  let ring: Pt[] = [], x = 0, y = 0;
  for (const m of d.matchAll(/([MLHVZmlhvz])([^MLHVZmlhvz]*)/g)) {
    const cmd = m[1], n = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
    if (cmd === 'M' || cmd === 'm') {
      if (ring.length > 2) rings.push(ring);
      ring = [];
    }
    if (cmd === 'Z' || cmd === 'z') { if (ring.length > 2) rings.push(ring); ring = []; continue; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'H') for (const v of n) { x = rel ? x + v : v; ring.push([x, y]); }
    else if (C === 'V') for (const v of n) { y = rel ? y + v : v; ring.push([x, y]); }
    else for (let i = 0; i + 1 < n.length; i += 2) { x = rel ? x + n[i] : n[i]; y = rel ? y + n[i + 1] : n[i + 1]; ring.push([x, y]); }
  }
  if (ring.length > 2) rings.push(ring);
  return rings;
}

/**
 * The dots of a shape (its rings, even-odd) at density k, or a density for each dot's centre: the cells of a grid of
 * `cell` mm whose centres fall inside, kept by the dither, as a path of zero-length lines for ditherPaint. Found
 * row by row (a scanline), so a whole map's grounds are quick; only within the box, where one is given.
 */
export function ditherD(rings: Pt[][], cell: number, k: number | ((x: number, y: number) => number),
  box?: { x0: number; y0: number; x1: number; y1: number }): string {
  if (!rings.length) return '';
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const [, y] of r) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (box) { y0 = Math.max(y0, box.y0); y1 = Math.min(y1, box.y1); }
  if (!(y1 > y0)) return '';
  // the rows whose centres fall between the top and the bottom
  const gy0 = Math.ceil(y0 / cell - 0.5), gy1 = Math.floor(y1 / cell - 0.5);
  if (gy1 < gy0) return '';
  // each edge filed under the rows it crosses
  const rows: number[][] = Array.from({ length: gy1 - gy0 + 1 }, () => []);
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j], [bx, by] = r[i];
      if (ay === by) continue;
      const lo = Math.max(gy0, Math.ceil(Math.min(ay, by) / cell - 0.5)), hi = Math.min(gy1, Math.ceil(Math.max(ay, by) / cell - 0.5) - 1);
      for (let gy = lo; gy <= hi; gy++) {
        const cy = (gy + 0.5) * cell;
        rows[gy - gy0].push(ax + ((cy - ay) * (bx - ax)) / (by - ay));
      }
    }
  const out: string[] = [];
  const at = typeof k === 'number' ? null : k;
  for (let gy = gy0; gy <= gy1; gy++) {
    const xs = rows[gy - gy0].sort((a, b) => a - b), cy = (gy + 0.5) * cell;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      let a = xs[i], b = xs[i + 1];
      if (box) { a = Math.max(a, box.x0); b = Math.min(b, box.x1); }
      for (let gx = Math.ceil(a / cell - 0.5); (gx + 0.5) * cell < b; gx++) {
        const cx = (gx + 0.5) * cell;
        if (keeps(gx, gy, at ? at(cx, cy) : (k as number))) out.push(`M${cx.toFixed(2)},${cy.toFixed(2)}h0`);
      }
    }
  }
  return out.join('');
}

/** How a dither's path is painted: each dot a round-capped stroke 0.9 of the cell across. */
export function ditherPaint(ink: string, cell: number): string {
  return `fill="none" stroke="${ink}" stroke-width="${(cell * 0.9).toFixed(2)}" stroke-linecap="round"`;
}

/** A dithered shape, ready to draw: its dots in the ink, or nothing where none is kept. */
export function ditherShape(d: string, cell: number, k: number, ink: string, box?: { x0: number; y0: number; x1: number; y1: number }, attrs = ''): string {
  const dots = ditherD(ringsOfPath(d), cell, k, box);
  return dots ? `<path${attrs} d="${dots}" ${ditherPaint(ink, cell)}/>` : '';
}

/**
 * How dense a zone ground's dots are, drawn in the family's strong colour: about as dark, on the whole, as the pale
 * ground tint it replaces (the tint at its strength, as a share of the way from white to the strong colour), and
 * never so sparse it stops reading as a field nor so dense it reads solid.
 */
export function groundDensity(ground: string, strong: string, strength = 1): number {
  const ch = (h: string, s: number) => (parseInt(h.slice(1), 16) >> s) & 255;
  const share = [16, 8, 0].map((s) => (255 - ch(ground, s)) / Math.max(1, 255 - ch(strong, s)));
  const k = (share.reduce((a, b) => a + b, 0) / 3) * strength;
  return Math.min(0.62, Math.max(0.25, k));
}
