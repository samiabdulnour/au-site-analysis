/* Fills as a bitmap of dots (src/render/dither.ts): Kingfisher's zone grounds on its context sheet and in its report.
 *
 * The dither keeps about its density of a shape's cells and none outside it; holes stay empty; the dots are
 * zero-length round-capped strokes, not circles or a pattern fill, so a PDF prints them as lines; Kingfisher's
 * context sheet and report lay their grounds in dots, and no other template does; a chart's bar of a dotted ground
 * is a flat tone. Nothing is fetched.
 *
 *   npx tsx test/dither.mts
 */

import { ditherD, ringsOfPath, groundDensity, ditherShape } from '../src/render/dither.js';
import { categoryFill, chartFill, fillShape } from '../src/render/atlasKit.js';
import { TEMPLATES, withTemplate, templateFor } from '../src/render/template.js';

let failures = 0;
function check(label: string, ok: boolean, detail: unknown = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  if (!ok) failures += 1;
}
const dotsOf = (d: string) => [...d.matchAll(/M(-?[\d.]+),(-?[\d.]+)h0/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);

// ---- the dither ---------------------------------------------------------------
const square = ringsOfPath('M0,0L40,0L40,40L0,40Z');
check('a path\'s rings are read back (M/L/Z, and a swatch\'s M/H/V/Z)', square.length === 1 && square[0].length === 4 && ringsOfPath('M2,0h5v6.5h-5Z')[0].length === 4);
for (const k of [0.25, 0.5, 0.62]) {
  const n = dotsOf(ditherD(square, 1, k)).length;
  check(`density ${k}: about ${k} of the 1600 cells kept`, Math.abs(n / 1600 - k) < 0.04, n);
}
const inside = dotsOf(ditherD(square, 1, 0.5));
check('every dot inside the shape', inside.every(([x, y]) => x > 0 && x < 40 && y > 0 && y < 40));
const holed = ringsOfPath('M0,0L40,0L40,40L0,40ZM10,10L30,10L30,30L10,30Z');
check('a hole stays empty (even-odd)', dotsOf(ditherD(holed, 1, 0.6)).every(([x, y]) => !(x > 10 && x < 30 && y > 10 && y < 30)));
check('…and its frame is dotted', dotsOf(ditherD(holed, 1, 0.6)).length > 300);
check('only within a box, where one is given', dotsOf(ditherD(square, 1, 0.5, { x0: 0, y0: 0, x1: 20, y1: 20 })).every(([x, y]) => x < 20 && y < 20));
check('the same grid for every shape, square to the page', inside.every(([x, y]) => Math.abs((x % 1) - 0.5) < 1e-6 && Math.abs((y % 1) - 0.5) < 1e-6));
const shape = ditherShape('M0,0L10,0L10,10L0,10Z', 0.7, 0.5, '#123456');
check('a dot is a zero-length line with a round cap, not a circle or a pattern', /stroke-linecap="round"/.test(shape) && !/<circle|<pattern| a/.test(shape) && /h0/.test(shape));
check('a pale tint\'s dots sparse, a strong one\'s denser, and both within reason', groundDensity('#e0e9f6', '#7b91b0') < groundDensity('#8fcdb0', '#8fcdb0') && groundDensity('#ffffff', '#000000') >= 0.25 && groundDensity('#000000', '#000000') <= 0.62);

// ---- the templates ------------------------------------------------------------
const kf = TEMPLATES.find((t) => t.id === 'kingfisher')!;
check('Kingfisher lays its grounds in dots; no other template does', !!kf.groundDots && TEMPLATES.filter((t) => t.id !== 'kingfisher').every((t) => !t.groundDots));
withTemplate(templateFor('slides', 'kingfisher'), () => {
  const commercial = kf.categories.find((c) => c.id === 'commercial')!, open = kf.categories.find((c) => c.id === 'openSpace')!, water = kf.categories.find((c) => c.id === 'water');
  const f = categoryFill(commercial, 'paper', 1, kf.groundDots!.deckCell);
  check('the report: a dotted ground in the family\'s strong colour on white', f.bg === '#ffffff' && f.dots?.ink === commercial.figure && (f.dots?.k ?? 0) > 0);
  check('…its line texture kept over the dots', f.kind === 'hatch');
  check('…a dot texture dropped, as dots over dots would muddy', categoryFill(open, 'paper', 1, kf.groundDots!.deckCell).kind === undefined);
  if (water) check('…water stays a flat fill', !categoryFill(water, 'paper', 1, kf.groundDots!.deckCell).dots);
  check('…not over a photograph', !categoryFill(commercial, 'aerial', 1, kf.groundDots!.deckCell).dots);
  check('…and not unless asked (the feasibility deck keeps its tints)', !categoryFill(commercial, 'paper', 1).dots);
  const bar = chartFill(f);
  check('a chart\'s bar of a dotted ground is a flat tone', !bar.dots && !bar.kind && bar.bg === commercial.figure);
  check('the map draws the dots', /data-ground-dots/.test(fillShape('M0,0L20,0L20,20L0,20Z', { x0: 0, y0: 0, x1: 20, y1: 20 }, f)));
});

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log('\ndither: grounds as dots, inside their shapes, in Kingfisher alone; all checks pass');
