// Adds the land round the site (lib/neighbourLand.ts) to a feasibility bundle made before it, from the report's bundle
// beside it: the capacity study's layers and the sales it read, and the Valuer General's land values, fetched now.
//
//   npx tsx scripts/patch_feasibility_land.ts out/<slug>
//
// A folder kept before the rename has the bundle as yield.bundle; that is read, and patched in place, where there is
// no feasibility.bundle.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { classifyCapacity } from '../src/lib/capacity.js';
import { landParcels, LAND_REACH_M } from '../src/lib/neighbourLand.js';
import { fetchLandValuesByPropid } from '../src/fetch/valuation.js';
import { feasibilityFile } from '../src/pipeline.js';

const outDir = process.argv[2];
if (!outDir) { console.error('usage: npx tsx scripts/patch_feasibility_land.ts out/<slug>'); process.exit(1); }
const bundleFile = feasibilityFile(outDir, 'feasibility.bundle');
const y = deserialize(await readFile(bundleFile));
const { sb } = deserialize(await readFile(join(outDir, 'slides.bundle')));
const data = sb.capacity?.data;
if (!data) { console.error('the report bundle holds no capacity study'); process.exit(1); }
const ringsOf = (g: any): number[][][] => (g?.type === 'Polygon' ? g.coordinates : g?.type === 'MultiPolygon' ? g.coordinates.flat() : []);
const siteRings: number[][][] = sb.siteLots.features.flatMap((f: any) => ringsOf(f.geometry));
const capacity = classifyCapacity({
  centre: sb.geocode.center, siteRings, properties: data.properties, lots: data.lots, heritage: sb.heritage,
  publicLand: [...data.stateLand, ...data.councilLand], facilities: data.facilities, register: data.register, applications: [],
  overrides: sb.capacity.overrides ?? {}, options: { narrowSite: 0 },
});
const near = landParcels(capacity, siteRings, LAND_REACH_M);
const values = await fetchLandValuesByPropid(near.map((p) => p.propid));
const land = landParcels(capacity, siteRings, LAND_REACH_M, values, sb.people?.sales ?? []);
y.yb.land = land;
await writeFile(bundleFile, serialize(y));
console.log(`the land round the site: ${land.length} properties within ${LAND_REACH_M} m, ${values.size} with a land value; written to ${bundleFile}`);
const money = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)} M` : `$${Math.round(v / 1000)} K`);
for (const p of land.slice(0, 14)) {
  console.log(`  ${p.address} · ${p.distanceM} m · ${p.areaSqm} m2 · ${p.strata ? `strata ${p.units}` : `${p.units} unit(s)`} · ${p.mark}${p.reason ? ` (${p.reason})` : ''} · LV ${p.landValue ? `${money(p.landValue.value)} ${p.landValue.year}` : 'none'}${p.lastSale ? ` · sold ${money(p.lastSale.price)} ${p.lastSale.date}` : ''}${p.unitSales ? ` · ${p.unitSales.count} unit sales, median ${money(p.unitSales.median)}` : ''}`);
}
