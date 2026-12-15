/* Kingfisher's report in line, no fills and no grey lines (Sami 2026-12-15: "dont use fills for kingfisher. only
 * different colour lines", "no fills for buildings. and no grey lines, rather colourfull lines", "anywhere in
 * report"): the maps' streets, rail, lots and site in the 3D town's colours (minimap.ts KF_MAP), each building white
 * in its storeys' line (slides.ts grainPaths), an area's tint dropped for a line (lineOnly), the neutral family and the
 * charts' grid in colour. KINGFISHER_FILLS=on, and the other looks, keep their fills and greys. No network, no bundle.
 *
 *   npx tsx test/kingfisher-no-fills.mts
 */

import { grainPaths, lineOnly } from '../src/render/slides.js';
import { withTemplate, templateFor, deckFamilies } from '../src/render/template.js';
import { gridInk, categoryFill } from '../src/render/atlasKit.js';
import { baseLayers, overLayers, siteMark, kfNoFills, KF_MAP, panelProjector, type BaseData, type Panel } from '../src/render/minimap.js';
import { lonLatToMercator } from '../src/lib/geo.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`); };

const isGrey = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 16 && Math.max(r, g, b) > 10 && Math.min(r, g, b) < 250; };
const colours = (svg: string, attr: 'stroke' | 'fill') => [...svg.matchAll(new RegExp(`\\b${attr}="(#[0-9a-fA-F]{6})"`, 'g'))].map((m) => m[1].toLowerCase());

const lon = 151.0, lat = -33.8;
const sq = (d: number) => [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];
const base: BaseData = {
  water: { type: 'FeatureCollection', features: [] },
  lots: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: sq(0.0004) } }] },
  roads: [{ name: 'A ST', hierarchy: 5, coords: [[lon - 0.002, lat], [lon + 0.002, lat]] }] as BaseData['roads'],
  rail: { train: [[[lon, lat - 0.002], [lon, lat + 0.002]]], tram: [], metro: [] } as unknown as BaseData['rail'],
  stations: [],
  siteLots: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: sq(0.0002) } }] },
} as BaseData;
const p: Panel = { center: lonLatToMercator(lon, lat), scale: 2000, wMm: 210, hMm: 297 };
const proj = panelProjector(p);
const buildings = [{ rings: sq(0.0001), estimatedHeightM: 7 }, { rings: sq(0.00005), estimatedHeightM: 40 }, { rings: sq(0.00002) }];

withTemplate(templateFor('slides', 'kingfisher'), () => {
  check('kingfisher draws no fills', kfNoFills());
  const map = baseLayers(base, proj, p) + overLayers(base, proj, p, 'both');
  check('kingfisher: no grey line on the map\'s base and over layers', colours(map, 'stroke').every((c) => !isGrey(c)), colours(map, 'stroke').filter(isGrey));
  check('kingfisher: the streets in the 3D town\'s orange', map.includes(`stroke="${KF_MAP.road}"`));
  check('kingfisher: the site a line, no wash', !/fill-opacity/.test(siteMark(base, proj, 'both')) && siteMark(base, proj, 'wash') === '' && siteMark(base, proj, 'both').includes(KF_MAP.site));
  const g = grainPaths(buildings, proj, 'fill="#f2f2f2" stroke="#d6d6d6" stroke-width="0.1"');
  check('kingfisher: buildings white, no grey', colours(g, 'fill').every((c) => c === '#ffffff') && colours(g, 'stroke').every((c) => !isGrey(c)), g.slice(0, 300));
  check('kingfisher: buildings of different storeys in different lines', new Set(colours(g, 'stroke')).size === 3, colours(g, 'stroke'));
  const park = lineOnly({ bg: '#c4dcd5', outline: '#7bb0a1', outlineW: 0.2 });
  check('kingfisher: a tint becomes a line and a hatch', !park.bg && park.kind === 'hatch' && !!park.outline && (park.outlineW ?? 0) >= 0.3, park);
  check('kingfisher: an outline alone where asked', !lineOnly({ bg: '#fbe5e1', outline: '#b55746' }, null).kind);
  check('kingfisher: the neutral family is no grey', [deckFamilies().sage.solid, deckFamilies().sage.line, deckFamilies().sage.deep].every((c) => !isGrey(c)), deckFamilies().sage);
  check('kingfisher: the charts\' grid is no grey', !isGrey(gridInk()));
  const ind = categoryFill({ id: 'industrial', fill: '#c2c2bc', opacity: 1 } as never, 'paper', 1, 0.45);
  check('kingfisher: a grey zone\'s dots in colour', !!ind.dots && !isGrey(ind.dots.ink), ind);
  process.env.KINGFISHER_FILLS = 'on';
  check('kingfisher: KINGFISHER_FILLS=on keeps the grey streets and the fills', !kfNoFills() && lineOnly({ bg: '#c4dcd5' }).bg === '#c4dcd5' && grainPaths(buildings, proj, 'fill="#f2f2f2"').includes('#f2f2f2'));
  delete process.env.KINGFISHER_FILLS;
});
for (const look of ['flamingo', 'canary', 'heron']) withTemplate(templateFor('slides', look), () => {
  check(`${look}: fills kept`, !kfNoFills() && lineOnly({ bg: '#c4dcd5' }).bg === '#c4dcd5' && !siteMark(base, proj, 'both').includes(KF_MAP.site));
});

if (failures.length) { console.error(`kingfisher-no-fills: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('kingfisher-no-fills: lines only and no grey in Kingfisher, fills elsewhere; all checks pass');
