/**
 * The slides' frame (Sami's SITE SLIDES A3 template, 2026-12-15), for the site report and the feasibility alike: one
 * A3 landscape page, not a spread. 13 mm margins all round. A header line across the top (the page's number, its
 * title a third in, its sources two thirds in) over a hairline; under it the figure on the left two thirds and a
 * column on the right third: the subtitle in bold caps, the lead in the page's accent, the text and tables, and the
 * key standing on the page's last line, in two columns. Millimetres from the sheet's top left.
 *
 * The frame is for the slides alone (print mode SLIDES, Sami 2026-12-15: "not really print purpose"). The booklet
 * keeps the spread it folds: two A4 pages, the words on the left and the drawing on the right, the fold at 210 mm.
 * A deck is drawn in one layout at a time (`withLayout`); `FRAME` holds the measures of the one being drawn, the
 * spread's where its numbers are the same thing (the figure is the right page, the column the left page's).
 */
export type Layout = 'frame' | 'spread';

const FRAME_MM = {
  /** The sheet's margins, left and right. */
  left: 13, right: 407,
  /** The header's columns: the number, the title, the sources. */
  titleX: 145.3, sourcesX: 277.7,
  /** The header's hairline. */
  ruleY: 23.9,
  /** The figure's box. */
  figX: 13, figY: 36.5, figW: 259.7, figH: 247.5,
  /** How far in from the figure's corner its name stands: flush. */
  labelIn: 0,
  /** The right column. */
  colX: 277.7, colW: 129.3,
  /** The right column's two halves (the key's columns, a table's label and value) and the gap between them. */
  half: 62.85, gap: 3.6,
  /** The subtitle, the lead and the flow under them: the tops of their boxes. */
  subTop: 36.1, leadTop: 59.6, flowTop: 84.6,
  /** The page's last line: the figure's foot, the key's closing rule. */
  base: 284,
};
type FrameMm = typeof FRAME_MM;
/** The frame's figure box, mm: the fetch windows read every page's layers over it as well as the booklet's A4 page. */
export const FRAME_FIGURE_MM = { w: FRAME_MM.figW, h: FRAME_MM.figH };
/** The booklet's spread in the same terms: the right page the figure, the left page's column the column. */
const SPREAD_MM: FrameMm = {
  left: 12, right: 198, titleX: 75.3, sourcesX: 12, ruleY: 20,
  figX: 210, figY: 0, figW: 210, figH: 297, labelIn: 8,
  colX: 75.33, colW: 122.67, half: 59.24, gap: 4.1,
  subTop: 23.8, leadTop: 43.9, flowTop: 44, base: 288,
};

/**
 * The frame's wide pages, drawn as the booklet draws them (Sami 2026-12-15 of the Feasibility's shadow, sun eye and
 * solar pages: "same as on booklet"): the drawing from margin to margin under a band of words, the subtitle and the
 * lead in the title's column, the keys and tables in the number's and the sources' columns. Frame only.
 */
export const WIDE = {
  /** The subtitle's top and the lead's, under the header's hairline. */
  subTop: FRAME_MM.ruleY + 3.8, leadTop: FRAME_MM.ruleY + 16.1,
  /** The number's column and the title's: as wide as the sources' column, a gap short of the next. */
  noteW: FRAME_MM.titleX - FRAME_MM.gap - FRAME_MM.left, textW: FRAME_MM.sourcesX - FRAME_MM.gap - FRAME_MM.titleX,
  /**
   * Where the drawing starts, under the lead and the subtitle, and the room it leaves at the page's foot for the key,
   * two rows across four columns (Sami 2026-12-15, the shadow page's scheme: "good. apply this scheme").
   */
  top: 46, keyRoom: 15,
};

/** The measures of the layout being drawn (the frame's unless a deck is drawn in another). */
export const FRAME: FrameMm = { ...FRAME_MM };
let current: Layout = 'frame';
const hooks: ((frame: boolean) => void)[] = [];
/** Whether the deck being drawn is in the slides' frame (else the booklet's spread). */
export const frameOn = (): boolean => current === 'frame';
/** A module's own measures, set again whenever the layout changes (called once now). */
export function onLayout(fn: (frame: boolean) => void): void { hooks.push(fn); fn(frameOn()); }
function apply(l: Layout) { current = l; Object.assign(FRAME, l === 'frame' ? FRAME_MM : SPREAD_MM); for (const h of hooks) h(l === 'frame'); }
/**
 * `fn` drawn in layout `l`, the layout before put back after. Drawing a deck is synchronous (its HTML is made before
 * anything is printed), so the swap cannot reach another render running beside it.
 */
export function withLayout<T>(l: Layout, fn: () => T): T {
  const was = current;
  if (was === l) return fn();
  apply(l);
  try { return fn(); } finally { apply(was); }
}

/** Every deck from now on drawn in layout `l` (the tests of the booklet's spread set it; the server never does). */
export function setLayout(l: Layout): void { if (l !== current) apply(l); }

/** A drawing placed in the figure's box, `dx`, `dy` mm in from its top left. */
export const atFigure = (inner: string, dx = 0, dy = 0, extra = '') =>
  `<div class="abs"${extra} style="left:${(FRAME.figX + dx).toFixed(2)}mm;top:${(FRAME.figY + dy).toFixed(2)}mm">${inner}</div>`;
