/* Streets as one joined surface for the axonometric pages.
 *
 * The Corso at Manly: its streets' sweeps are a case where a boolean join of
 * them all at once fails ("Unable to complete output ring"). The surface must
 * still come out joined, not as the loose pieces (drawn so, each with a kerb of
 * its own: circles down every street, and no road colour where streets cross
 * under an even-odd fill). No network.
 *
 *   npx tsx test/carriageway.mts
 */

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { carriageways } from '../src/lib/carriageway.js';
import type { XY } from '../src/lib/geo.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };

const inRing = (p: XY, rg: XY[]) => {
  let c = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    const a = rg[i], b = rg[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
const onRoad = (polys: XY[][][], p: XY) => polys.some((rings) => rings.reduce((k, rg) => k + (inRing(p, rg) ? 1 : 0), 0) % 2 === 1);

const { roads, kerbs } = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/carriageway/manly-corso.json.gz', import.meta.url))).toString());
const cw = carriageways(roads, kerbs);

// joined: a handful of surfaces, not one per segment and corner (145 loose pieces before)
check('the streets join into a few surfaces', cw.polygons.length <= 6, `${cw.polygons.length} surfaces`);

// every street's middle lies on the road, crossings included (under even-odd, overlapping loose pieces cancel there)
let off = 0, n = 0;
for (const { axis } of cw.axes) for (let i = 1; i < axis.length; i++) for (let t = 0.1; t < 1; t += 0.2) {
  n++;
  if (!onRoad(cw.polygons, { x: axis[i - 1].x + (axis[i].x - axis[i - 1].x) * t, y: axis[i - 1].y + (axis[i].y - axis[i - 1].y) * t })) off++;
}
check('every street middle is on the road', off === 0, `${off} of ${n} points off it`);

// two crossing streets made up: one surface, the crossing filled
const cross = carriageways([
  { coords: [{ x: -50, y: 0 }, { x: 50, y: 0 }], hierarchy: 6 },
  { coords: [{ x: 0, y: -50 }, { x: 0, y: 50 }], hierarchy: 6 },
], []);
check('a crossroads is one surface', cross.polygons.length === 1, `${cross.polygons.length}`);
check('a crossroads is filled', onRoad(cross.polygons, { x: 0, y: 0 }) && onRoad(cross.polygons, { x: 2, y: 2 }));

if (failures.length) { console.error(`FAIL\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`ok: ${cw.polygons.length} surfaces, ${n} points along the streets all on the road; a crossroads filled`);
