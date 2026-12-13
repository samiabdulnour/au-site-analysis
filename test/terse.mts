/* Short text on the pages (render/terse.ts).
 *
 * Sami, 2026-12-13: "less text a better. there is a lot of explaining everywhere … its for profetionals which
 * understand the methodology". The lead is cut to two sentences, a key's label to its first words, a sources line to
 * its publishers, the credits licences ask for kept word for word. SHEET_TEXT=full sets the pages as they were.
 * Nothing here asks a network.
 *
 *   npx tsx test/terse.mts
 */

import { shortLead, shortKey, shortSources, shortNote } from '../src/render/terse.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); if (!ok) failures.push(name); };
const withFull = <T,>(run: () => T): T => { const was = process.env.SHEET_TEXT; process.env.SHEET_TEXT = 'full'; try { return run(); } finally { if (was === undefined) delete process.env.SHEET_TEXT; else process.env.SHEET_TEXT = was; } };
delete process.env.SHEET_TEXT;

const lead = 'Within the controls, the site fits a 7-storey building with 5,000 m² and an FSR of 2.20:1. The site has about 309 m² today. Redeveloping adds about 4,691 m². It needs a clause 4.6 variation.';
check('the lead: its first two sentences, a ratio and a decimal not taken for a full stop', shortLead(lead) === 'Within the controls, the site fits a 7-storey building with 5,000 m² and an FSR of 2.20:1. The site has about 309 m² today.', shortLead(lead));

const keys: [string, string][] = [
  ['Typical apartment, cut 1.2 m above the floor. Cut walls white. Furniture in the stronger colour', 'Typical apartment, cut 1.2 m above the floor'],
  ['Site boundary (digital cadastre), lengths in metres', 'Site boundary, lengths in metres'],
  ['Outer wall, openings as planned: cut top white, window glazed above a 0.9 m sill, unglazed loggia', 'Outer wall, openings as planned'],
  ['Neighbours at their heights (Overture, then OSM, then Google 3D Tiles), pale grey, outlined in gold', 'Neighbours at their heights, pale grey, outlined in gold'],
  ['Low potential: heritage, mature, small or public land', 'Low potential: heritage, mature, small or public land'],
  ['The site', 'The site'],
];
for (const [k, want] of keys) check(`a key: "${want}"`, shortKey(k) === want, shortKey(k));

const google = 'Aerial photograph: Google satellite imagery (© Google; imagery ©2026 Vexcel Imaging US, Inc.). Lot boundaries are from the NSW cadastre. Site area is not a survey. Existing buildings: footprints from Overture, then OSM; heights from Google\'s Photorealistic 3D Tiles (© Google). A feasibility study, not a design. All assumptions are on page 17. Retrieved 12 December 2026.';
const g = shortSources(google);
check('a sources line: Google\'s credit word for word', g.includes('© Google; imagery ©2026 Vexcel Imaging US, Inc.'), g);
check('…OpenStreetMap credited as its licence asks', g.includes('© OpenStreetMap contributors, ODbL'), g);
check('…the publishers once each, in the order named', g.startsWith('Sources: Google (') && g.indexOf('NSW Spatial Services') < g.indexOf('Overture Maps') && (g.match(/NSW Spatial Services/g) ?? []).length === 1, g);
check('…the method, the disclaimer and the date gone, the assumptions page pointed to', !/survey|not a design|Retrieved/.test(g) && g.endsWith('Assumptions: page 17.'), g);
check('…far shorter', g.length < google.length * 0.75, `${g.length} of ${google.length}`);
check('a census line keeps ABS\'s licence', shortSources('Sources: ABS Census 2021 (G01) for the SA2. Census night fell in the lockdowns.').includes('ABS (CC BY 4.0)'));

const views = 'The ground leaves the line clear to City (skyline, 15.0 km to the east) and Parramatta (skyline, 6.6 km to the north-west) from 28 m up; buildings in the way are not tested.';
check('a list item: cut at a clause, never inside brackets, with its full stop', shortNote(views) === 'The ground leaves the line clear to City (skyline, 15.0 km to the east) and Parramatta (skyline, 6.6 km to the north-west) from 28 m up.', shortNote(views));
check('a long lead: whole sentences within about 200 characters', shortLead('The site is at Lidcombe, in the Cumberland local government area, in what was the Central City District, of the Greater Sydney region, 15 km west of the Sydney CBD in a straight line; Parramatta CBD is 6.7 km north-west and Bradfield is 30 km west.').endsWith('straight line.'));
check('SHEET_TEXT=full: every text as it was', withFull(() => shortLead(lead) === lead && shortKey(keys[0][0]) === keys[0][0] && shortSources(google) === google));

if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nall short text checks pass');
