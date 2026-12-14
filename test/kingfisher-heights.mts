/* Kingfisher's height of buildings plan in line (Sami 2026-12: "these should not be fills. but lines only. you dont
 * need to hatch. maybe make it lines like isonometry we have", then "use the colours from isonometry"): each storey
 * band a white footprint in the line the built form page's 3D town draws it in (kfBandLine of massingInks), no fill,
 * no hatch. Other looks, and KINGFISHER_HEIGHTS=fill, keep their tones. No network, no bundle.
 *
 *   npx tsx test/kingfisher-heights.mts
 */

import { bandFills } from '../src/render/slides.js';
import { withTemplate, templateFor } from '../src/render/template.js';
import { massingInks } from '../src/render/atlasKit.js';
import { shade } from '../src/render/axonometric.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`); };

withTemplate(templateFor('slides', 'kingfisher'), () => {
  const { bands } = bandFills(), M = massingInks();
  check('kingfisher: every storey band is a white footprint in a line, no pattern', bands.every((f) => f.bg === '#ffffff' && !f.kind && !!f.outline && (f.outlineW ?? 0) >= 0.25), bands);
  check('kingfisher: each line is the 3D town\'s line for that band', bands.every((f, i) => f.outline === shade(M.bands[i], 0.8)), bands.map((f, i) => [f.outline, shade(M.bands[i], 0.8)]));
  check('kingfisher: the bands stay apart', new Set(bands.map((f) => f.outline)).size >= 3, bands.map((f) => f.outline));
  process.env.KINGFISHER_HEIGHTS = 'fill';
  check('kingfisher: KINGFISHER_HEIGHTS=fill keeps the tones', bandFills().bands.every((f) => f.bg !== '#ffffff'));
  delete process.env.KINGFISHER_HEIGHTS;
});
for (const look of ['flamingo', 'canary']) withTemplate(templateFor('slides', look), () => {
  check(`${look}: storey bands stay filled`, bandFills().bands.slice(1).every((f) => !!f.bg && f.bg !== '#ffffff'), bandFills().bands);
});
// (Heron's plan is white, hatched by storeys as its 3D walls are: slides.ts storeyPlanFills)
withTemplate(templateFor('slides', 'heron'), () => {
  check('heron: storey bands hatched on white, the closer the more storeys', bandFills().bands.slice(1).every((f) => f.kind === 'hatch' && !!f.ink) && bandFills().bands.slice(1).every((f, i, a) => i === 0 || (f.step ?? 0) <= (a[i - 1].step ?? 0)), bandFills().bands);
});

if (failures.length) { console.error(`kingfisher-heights: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('kingfisher-heights: footprints in the 3D town\'s lines in Kingfisher, tones elsewhere; all checks pass');
