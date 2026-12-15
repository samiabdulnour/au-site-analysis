/**
 * The slides' frame (Sami's SITE SLIDES A3 template, 2026-12-15), for the site report and the feasibility alike: one
 * A3 landscape page, not a spread. 13 mm margins all round. A header line across the top (the page's number, its
 * title a third in, its sources two thirds in) over a hairline; under it the figure on the left two thirds and a
 * column on the right third: the subtitle in bold caps, the lead in the page's accent, the text and tables, and the
 * key standing on the page's last line, in two columns. Millimetres from the sheet's top left.
 */
export const FRAME = {
  /** The sheet's margins, left and right. */
  left: 13, right: 407,
  /** The header's columns: the number, the title, the sources. */
  titleX: 145.3, sourcesX: 277.7,
  /** The header's hairline. */
  ruleY: 23.9,
  /** The figure's box. */
  figX: 13, figY: 36.5, figW: 261.7, figH: 247.5,
  /** The right column. */
  colX: 277.7, colW: 129.3,
  /** The right column's two halves (the key's columns, a table's label and value) and the gap between them. */
  half: 62.85, gap: 3.6,
  /** The subtitle, the lead and the flow under them: the tops of their boxes. */
  subTop: 36.1, leadTop: 59.6, flowTop: 84.6,
  /** The page's last line: the figure's foot, the key's closing rule. */
  base: 284,
} as const;

/** Where the figure's own furniture (its name, its scale) sits inside it: flush in its corners, on a white ground. */
export const FIG_W = FRAME.figW, FIG_H = FRAME.figH;

/** A drawing placed in the figure's box, `dx`, `dy` mm in from its top left. */
export const atFigure = (inner: string, dx = 0, dy = 0, extra = '') =>
  `<div class="abs"${extra} style="left:${(FRAME.figX + dx).toFixed(2)}mm;top:${(FRAME.figY + dy).toFixed(2)}mm">${inner}</div>`;
