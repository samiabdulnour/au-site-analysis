// Adds to a feasibility bundle made before them what the first page's site plan draws beyond what the bundle held
// (render/feasibilitySheet.ts sitePlanFigure): the photograph of the plan's window at the imagery's own resolution and
// its capture, and the ground at each corner of the boundary read off the contours. The tiles go into the folder's
// data/, beside the massing's photograph.
//
//   npx tsx scripts/patch_feasibility_site_aerial.ts out/<slug>
//
// Read as the feasibility run reads them (src/pipeline.ts fetchSitePlanAerial, cornerLevels): the contours over the
// same window, so the corners agree with the bundle's range of them (groundRL), which is said. What does not answer is
// left as it was, and said. A folder kept before the rename has the bundle as yield.bundle; that is read, and patched
// in place, where there is no feasibility.bundle.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { feasibilityFile, fetchSitePlanAerial, cornerLevels } from '../src/pipeline.js';
import { fetchContours } from '../src/fetch/siteData.js';
import { lonLatToMercator, mercatorScaleFactor, mercatorToLonLat } from '../src/lib/geo.js';

const outDir = process.argv[2];
if (!outDir) { console.error('usage: npx tsx scripts/patch_feasibility_site_aerial.ts out/<slug>'); process.exit(1); }
const bundleFile = feasibilityFile(outDir, 'feasibility.bundle');
const y = deserialize(await readFile(bundleFile));
const ring: number[][] = y.yb.siteRing;
if (!ring?.length) { console.error('the bundle holds no site boundary'); process.exit(1); }
const log = (m: string) => console.log(m);

const { siteAerial, siteImagery } = await fetchSitePlanAerial(ring, join(outDir, 'data'), log);
if (siteAerial) y.yb.siteAerial = siteAerial;
if (siteImagery) y.yb.siteImagery = siteImagery;

// the contours over the window the run reads them over: the site's reach and the massing's 260 m round it
const ringM = ring.map(([lon, lat]) => lonLatToMercator({ lon, lat }));
const cx = ringM.reduce((t, p) => t + p.x, 0) / ringM.length, cy = ringM.reduce((t, p) => t + p.y, 0) / ringM.length;
const k = mercatorScaleFactor(mercatorToLonLat({ x: cx, y: cy }).lat);
const reach = (Math.max(...ringM.map((p) => Math.hypot(p.x - cx, p.y - cy))) / k + 260) * k;
const contours = await fetchContours({ xmin: cx - reach, ymin: cy - reach, xmax: cx + reach, ymax: cy + reach }, log)
  .catch((e) => { log(`  WARN contours failed: ${e?.message ?? e}`); return null; });
const corners = contours ? cornerLevels(ring, contours) : undefined;
if (corners) y.yb.cornerRLs = corners;
const g = y.yb.groundRL as { min: number; max: number } | undefined;
log(`  corner levels: ${corners ? `${corners.at.length} of ${ring.length - 1} corners, RL ${Math.min(...corners.at.map((c) => c.rl)).toFixed(2)} to ${Math.max(...corners.at.map((c) => c.rl)).toFixed(2)}, ${corners.source} at ${corners.intervalM} m`
  : 'none read'}${g ? `; the bundle's range RL ${g.min.toFixed(2)} to ${g.max.toFixed(2)}` : ''}`);

if (!siteAerial && !siteImagery && !corners) { console.error('nothing answered: the bundle is left as it was'); process.exit(1); }
await writeFile(bundleFile, serialize(y));
console.log(`the site plan's photograph${siteAerial ? '' : ' (none)'}, its capture${siteImagery ? '' : ' (none)'} and the corner levels${corners ? '' : ' (none)'}: written to ${bundleFile}`);
