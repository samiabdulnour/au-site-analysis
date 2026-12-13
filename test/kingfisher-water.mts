/* Kingfisher's water in line (Sami 2026-12: "thinking of kingfisher in report. use wobly hatch for watter rather then
 * fills"): waterPaint (src/render/minimap.ts) draws water white under wavy lines and a shore line in Kingfisher, and
 * flat in every other look or with KINGFISHER_WATER=fill. No network, no bundle.
 *
 *   npx tsx test/kingfisher-water.mts
 */

import { waterPaint, waterSwatch } from '../src/render/minimap.js';
import { withTemplate, templateFor, tpl } from '../src/render/template.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`); };
const river = 'M10,10L90,30L90,40L10,20Z';

withTemplate(templateFor('slides', 'kingfisher'), () => {
  const w = waterPaint(river, { w: 100, h: 60 });
  check('kingfisher: water is white under a wavy hatch, clipped to it, with a shore line', /data-water="wobbly"/.test(w) && /fill="#ffffff"/.test(w) && /clip-path="url\(#water-\d+\)"/.test(w) && /q[\d.]+,-[\d.]+ [\d.]+,0t/.test(w) && !w.includes(`fill="${tpl().water}"`), w);
  check('kingfisher: the key draws it so too', /data-water="wobbly"/.test(waterSwatch()));
  check('kingfisher: nothing off the frame is hatched', waterPaint('M200,200L300,200L300,300Z', { w: 100, h: 60 }) === '');
  process.env.KINGFISHER_WATER = 'fill';
  check('kingfisher: KINGFISHER_WATER=fill draws it flat as before', waterPaint(river, { w: 100, h: 60 }) === `<path d="${river}" fill="${tpl().water}" fill-rule="evenodd"/>`);
  delete process.env.KINGFISHER_WATER;
});
for (const look of ['flamingo', 'heron', 'canary']) withTemplate(templateFor('slides', look), () => {
  check(`${look}: water flat as before`, waterPaint(river, { w: 100, h: 60 }, { ink: '#123456', w: 0.25 }) === `<path d="${river}" fill="${tpl().water}" fill-rule="evenodd" stroke="#123456" stroke-width="0.25" stroke-linejoin="round"/>`);
});

if (failures.length) { console.error(`kingfisher-water: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('kingfisher-water: wavy hatch in Kingfisher, flat elsewhere; all checks pass');
