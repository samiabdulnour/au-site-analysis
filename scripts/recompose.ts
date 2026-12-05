// Re-compose a deck from a kept bundle, without fetching anything.
//   KEEP_BUNDLE=1 npm run generate -- "<address>" --type slides|feasibility|site|context      (once)
//   npx tsx scripts/recompose.ts out/<slug> [--sheet slides|feasibility|site|context] [--theme flamingo|kingfisher|heron|canary] [--only 01,03]
// The pages go beside the deck as <sheet>-<theme>.html/.pdf and a folder of PNGs of the same
// name, so several styles of one bundle can stand side by side; with no theme named, the deck's
// own files are written, as the generator writes them. The site sheet, one A1 page, is written as
// site-<theme>.html/.pdf with a PNG of it beside them. The feasibility's old name reads as the feasibility, and a
// folder kept before the rename has its bundle under the old name, which is read where there is no feasibility.bundle.
import { readFile, writeFile } from 'node:fs/promises';
import { deserialize } from 'node:v8';
import { join } from 'node:path';
import { renderSlides, SLIDE_W, SLIDE_H } from '../src/render/slides.js';
import { renderFeasibilityDeck } from '../src/render/feasibilitySheet.js';
import { printSlides, printBooklet, htmlToPdf } from '../src/render/pdf.js';
import { renderSiteSheet } from '../src/render/siteSheet.js';
import { renderSheet } from '../src/render/sheet.js';
import type { BookletSpreads } from '../src/render/booklet.js';
import { prepareRasters } from '../src/render/paintMasks.js';
import { BLEED_SCALE, COUNTRY_SCALE, sheetNameNow, feasibilityFile } from '../src/pipeline.js';
import { withTemplate, templateFor } from '../src/render/template.js';

const argv = process.argv.slice(2);
const arg = (name: string) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] : undefined; };
const outDir = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!outDir) { console.error('usage: npx tsx scripts/recompose.ts out/<slug> [--sheet slides|feasibility|site|context] [--theme id] [--only 01,03]'); process.exit(1); }
const sheet = sheetNameNow(arg('sheet') ?? 'slides');
const theme = arg('theme');
// ONLY=02,03 (or --only) keeps just those pages, printed beside the deck rather than over it
const only = (arg('only') ?? process.env.ONLY)?.split(',').map((x) => x.trim()).filter(Boolean);
const opts = { theme };

if (sheet === 'site') {
  const { sb, meta } = deserialize(await readFile(join(outDir, 'site.bundle')));
  const stem = theme ? `site-${theme}` : 'site_sheet';
  const htmlPath = join(outDir, `${stem}.html`), pdfPath = join(outDir, theme ? `${stem}.pdf` : 'SITE_ANALYSIS.pdf'), png = join(outDir, `${stem}.jpg`);
  await writeFile(htmlPath, renderSiteSheet(sb, { ...meta, sheetNo: meta.sheetNo || '' }, theme));
  await htmlToPdf(htmlPath, pdfPath, png);
  console.log(`recomposed the site sheet${theme ? ` in ${theme}` : ''}: ${pdfPath}, ${png}`);
  process.exit(0);
}

if (sheet === 'context') {
  // the context sheet, one A1 page, in a template (the default where none is named): context-<theme>.html/.pdf
  const { bundle, meta } = deserialize(await readFile(join(outDir, 'context.bundle')));
  const stem = theme ? `context-${theme}` : 'sheet';
  const htmlPath = join(outDir, `${stem}.html`), pdfPath = join(outDir, theme ? `${stem}.pdf` : 'CONTEXT_ANALYSIS.pdf'), png = join(outDir, `${stem}.jpg`);
  await writeFile(htmlPath, withTemplate(templateFor('context', theme), () => renderSheet(bundle, meta)));
  await htmlToPdf(htmlPath, pdfPath, png);
  console.log(`recomposed the context sheet${theme ? ` in ${theme}` : ''}: ${pdfPath}, ${png}`);
  process.exit(0);
}

let html: string;
let booklet: BookletSpreads | undefined;
if (sheet === 'feasibility') {
  const { yb, meta } = deserialize(await readFile(feasibilityFile(outDir, 'feasibility.bundle')));
  ({ html, booklet } = renderFeasibilityDeck(yb, meta, opts));
} else {
  const { sb, meta } = deserialize(await readFile(join(outDir, 'slides.bundle')));
  // a bundle kept before a scale change takes the current scales (its data covers the wider window)
  sb.bleedPanel = { ...sb.bleedPanel, scale: BLEED_SCALE };
  if (sb.countryPanel) sb.countryPanel = { ...sb.countryPanel, scale: COUNTRY_SCALE };
  // the painted pictures take the style's green, so they are painted under its template
  await withTemplate(templateFor('slides', theme), () => prepareRasters(sb, join(outDir, 'data'), BLEED_SCALE, COUNTRY_SCALE));
  ({ html, booklet } = renderSlides(sb, meta, opts));
}
if (only?.length) html = html.replace(/<section class="slide[^"]*" id="([^"]+)"[^>]*>[\s\S]*?<\/section>/g, (m, id: string) => (only.some((o) => id.startsWith(o)) ? m : ''));
const stem = theme ? `${sheet}-${theme}${only?.length ? '-only' : ''}` : sheet === 'feasibility' ? (only?.length ? 'feasibility_only' : 'feasibility_deck') : only?.length ? 'slides_only' : 'slides';
const pdfName = theme ? `${stem}.pdf` : sheet === 'feasibility' ? (only?.length ? 'FEASIBILITY_ONLY.pdf' : 'FEASIBILITY.pdf') : only?.length ? 'SLIDES_ONLY.pdf' : 'OVERALL_ANALYSIS.pdf';
const htmlPath = join(outDir, `${stem}.html`);
await writeFile(htmlPath, html);
const pngs = await printSlides(htmlPath, join(outDir, pdfName), join(outDir, theme ? stem : sheet === 'feasibility' ? (only?.length ? 'feasibility_only' : 'feasibility') : only?.length ? 'slides_only' : 'slides'), { widthMm: SLIDE_W, heightMm: SLIDE_H });
// the booklet beside the deck, where the whole deck was printed (a deck of some pages has no cover to fold round)
if (!only?.length) await printBooklet(join(outDir, pdfName), booklet, { widthMm: SLIDE_W, heightMm: SLIDE_H });
console.log(`recomposed ${pngs.length} ${sheet} page${pngs.length === 1 ? '' : 's'}${theme ? ` in ${theme}` : ''}: ${pngs.join(', ')}`);
