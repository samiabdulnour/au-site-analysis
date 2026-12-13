/* Two renders with different templates must not see each other's.
 *
 * The active template was a module-level global until recently, safe only
 * because the server renders one sheet at a time. Two concurrent renders would
 * not have thrown: the second's setTemplate would have changed the palette out
 * from under the first, and out would have come a sheet in the wrong house
 * style — silently, and only when two jobs overlapped.
 *
 * This used to prove itself by running the same interleaving through the old
 * mechanism and requiring it to leak. That is no longer expressible: only one
 * template is registered now, so setTemplate cannot produce two different
 * actives to trample each other with, and the demonstration would pass
 * vacuously.
 *
 * So the guarantee is made a different way. The two templates are fixtures
 * carrying ids no registered template has, and the test first proves those ids
 * are distinguishable from the ambient default. If withTemplate ever stops
 * isolating, tpl() falls back to that default — which is neither fixture — and
 * every read is caught.
 *
 *   npx tsx test/template-isolation.mts
 */

import { TEMPLATES, withTemplate, tpl, themeFor, templateFor, siteTheme, HERON_MONO } from '../src/render/template.js';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Two templates that differ only in the one thing being observed. Built from a
// real one so every field a renderer might touch is present.
const A = { ...TEMPLATES[0], id: 'fixture-a' };
const B = { ...TEMPLATES[0], id: 'fixture-b' };

/** Stands in for a render: reads the active template repeatedly, across awaits. */
async function render(expect: string, seen: string[]) {
  for (let i = 0; i < 4; i++) {
    await nap(10);
    const got = tpl().id;
    if (got !== expect) seen.push(`wanted ${expect}, saw ${got}`);
  }
}

// The fixtures must be detectable. Outside any withTemplate, tpl() is whatever
// the process-wide fallback holds — and if that already matched a fixture id,
// the isolation check below could pass without isolating anything.
const ambient = tpl().id;
if (ambient === A.id || ambient === B.id) {
  console.error(`FAIL: the ambient template is "${ambient}", which a fixture also uses — this test would prove nothing`);
  process.exit(1);
}

// Interleaved, each keeps its own across every await it makes.
const seen: string[] = [];
await Promise.all([
  withTemplate(A, () => render(A.id, seen)),
  (async () => { await nap(5); return withTemplate(B, () => render(B.id, seen)); })(),
]);

console.log(`  ambient template outside any context: ${ambient}`);
console.log(`  withTemplate — ${seen.length} contamination(s), expected none`);
for (const l of seen.slice(0, 5)) console.log(`      ${l}`);

if (seen.length) {
  console.error("FAIL: concurrent renders saw each other's template");
  process.exit(1);
}
console.log('  ok — two concurrent renders each kept their own template');

// Each kind of sheet keeps only a style of its own kind: the context sheet a
// template, the site sheet a site theme, the summary and the deck none — so a
// context template sent with a site job can never reach the site sheet.
const styleChecks: [string, boolean][] = [
  ['context keeps its template', themeFor('context', 'heron') === 'heron'],
  ['context: unknown → default template', themeFor('context', 'dove') === 'flamingo'],
  ['context: Conure, its former name, → Canary', themeFor('context', 'conure') === 'canary'],
  ['site: a context-only name → Heron', themeFor('site', 'flamingo-2') === 'heron'],
  ['site: Heron draws on Heron, in black and white and its one colour', templateFor('site', 'heron') === HERON_MONO && HERON_MONO.id === 'heron'],
  ['site: Dove and Cardinal, its former names, → Heron', themeFor('site', 'dove') === 'heron' && themeFor('site', 'cardinal') === 'heron'],
  ['site: Kookaburra, its former name, → Kingfisher', themeFor('site', 'kookaburra') === 'kingfisher'],
  ['site: Kingfisher draws on Kingfisher, Flamingo on Flamingo', templateFor('site', 'kingfisher') === 'kingfisher' && templateFor('site', 'flamingo') === 'flamingo'],
  ['summary has no theme', themeFor('summary', 'conure') === ''],
  ['feasibility and slides take the four styles', themeFor('feasibility', 'heron') === 'heron' && themeFor('slides', 'canary') === 'canary' && templateFor('slides', 'kingfisher') === 'kingfisher'],
  ['feasibility and slides: unknown or none → the default', themeFor('feasibility', '') === 'flamingo' && themeFor('slides', 'dove') === 'flamingo'],
  ['feasibility and slides: a former name resolves as the context sheet\'s', themeFor('slides', 'conure') === 'canary'],
  ['slides drawn in the style named', templateFor('slides', 'kingfisher') === 'kingfisher'],
  // Kingfisher's site sheet has a site colour of its own, a red terracotta: the boundary, the lot's tint and what
  // stands on the lot; the context sheet keeps its magenta, and Flamingo's site sheet, built on Kingfisher's, its coral
  ['site: Kingfisher\'s site in its terracotta, the lot palely tinted and its building white, hatched in it inside a fine line of it', (() => { const k = siteTheme('kingfisher').look; return k.site === '#c8553a' && k.siteFigure === k.site && k.siteFigureStyle === 'hatch' && (k.siteFigureContour ?? 9) <= 1 && k.siteTint?.fill === k.site && (k.siteTint?.opacity ?? 1) < 0.2; })()],
  ['site: Kingfisher in fine lines: white buildings in a fine line of their family, a fine boundary, Kingfisher\'s own climate marks', (() => { const k = siteTheme('kingfisher').look; return k.buildings === 'white' && k.buildingEdge <= 0.8 && !!k.buildingHatch && !!k.buildingEdgeVivid && (k.bitmap ?? 0) > 0 && !!k.bitmapDots && (() => { const c = TEMPLATES.find((t) => t.id === 'kingfisher')!; return k.marks!.windBand === c.busRoute && k.marks!.view === c.walk10 && k.marks!.sunBand.every((x) => x === c.rail || x === c.streetInk); })() && (k.siteWidth ?? 9) < 1 && k.sun === 'band' && k.wind === 'band' && k.views === 'band'; })()],
  ['site: Flamingo keeps its heavy hatched outlines', (() => { const f = siteTheme('flamingo').look; return f.buildingEdge === 1.5 && !!f.buildingHatch && f.siteWidth === undefined && !f.buildingEdgeVivid && f.bitmap === undefined && f.bitmapDots === undefined && f.noisePen === '#3f6fc2' && f.noise === 'drawn' && f.siteFigureStyle === undefined; })()],
  // the context sheet marks the site in the same terracotta, as the site sheet draws it: the lot a pale tint of it in a
  // white contour (the building on it takes the full colour); the decks keep the pale salmon, and no other template
  // marks its site otherwise than in its own colour
  ['context: Kingfisher marks the site as its site sheet does: the terracotta, the lot a pale tint of it in a white contour, a fine boundary, the building hatched', (() => { const k = TEMPLATES.find((t) => t.id === 'kingfisher')!, l = siteTheme('kingfisher').look; return k.siteMark?.ink === l.site && k.siteMark.opacity > 0 && k.siteMark.opacity <= 0.2 && k.siteMark.contour > 0 && k.siteMark.figure === 'hatch' && l.siteFigureStyle === 'hatch' && (k.siteMark.line ?? 9) === l.siteWidth && k.site === '#f0bcac'; })()],
  ['context: the other templates mark the site in their own colour', TEMPLATES.filter((t) => t.id !== 'kingfisher').every((t) => t.siteMark === undefined)],
  ['site: Flamingo keeps its own site colour, its template\'s tint and its own way with the building', (() => { const f = siteTheme('flamingo').look; return f.site !== '#c8553a' && f.siteFigure === undefined && f.siteFigureStyle === undefined && f.siteTint === undefined; })()],
];
const badStyle = styleChecks.filter(([, ok]) => !ok);
if (badStyle.length) {
  console.error('FAIL: ' + badStyle.map(([n]) => n).join('; '));
  process.exit(1);
}
console.log('  ok — each sheet keeps only a style of its own kind');
