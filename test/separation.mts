/* Building separation (lib/separation.ts), on made-up blocks.
 *
 * The ADG 3F-1 bands, the distance between a scheme's tiers and a building
 * near it, how it reads (clear, holding only with a blank face, short), a
 * neighbour's future, and the buildings across a street left out. Nothing
 * here asks a network.
 *
 *   npx tsx test/separation.mts
 */

import { separations, ringsDistance, facingDistance, FACING_M, ADG_SEPARATION } from '../src/lib/separation.js';
import type { XY } from '../src/lib/feasibility.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

// the site 40 × 40 m, its street along the south edge; a scheme of four storeys 6 m in, 28 × 28 m
const site = rect(0, 0, 40, 40), fronts = [true, false, false, false];
const low = [{ rings: [rect(6, 6, 34, 34)], from: 1, to: 4 }];

check('the bands: 12, 18 and 24 m, three quarters of each where a face is blank', ADG_SEPARATION.map((b) => `${b.between}/${b.blank}`).join(' ') === '12/9 18/13.5 24/18');
{
  const d = ringsDistance([rect(0, 0, 10, 10)], [rect(13, 4, 20, 8)]);
  check('distance: from edge to edge, with the two nearest points', near(d.d, 3, 1e-9) && near(d.a.x, 10, 1e-9) && near(d.b.x, 13, 1e-9), JSON.stringify(d));
  check('distance: overlapping footprints are 0 apart', ringsDistance([rect(0, 0, 10, 10)], [rect(5, 5, 15, 15)]).d === 0);
}
{
  // two storeys 14 m east of the scheme: clear of 12; 10 m: holds with a blank face (over 9); 7 m: short
  const at = (gap: number, storeys: number, futureStoreys?: number) => separations(low, [{ rings: [rect(34 + gap, 10, 34 + gap + 8, 30)], storeys, futureStoreys }], site, fronts)[0];
  check('a low neighbour 14 m off: clear', at(14, 2)?.today.status === 'clear' && at(14, 2)?.today.band.between === 12);
  check('10 m off: holds only if one face is blank', at(10, 2)?.today.status === 'blank', JSON.stringify(at(10, 2)?.today));
  check('7 m off: short', at(7, 2)?.today.status === 'short' && near(at(7, 2)!.today.distanceM, 7, 1e-9));
  check('the band they share is the lower one\'s: a tall neighbour beside a low scheme asks 12 m', at(14, 12)?.today.band.between === 12);
  check('beyond 24 m, not listed', at(25, 2) === undefined);
  // a neighbour that may rise: its future read apart
  const r = separations([{ rings: [rect(6, 6, 34, 34)], from: 1, to: 4 }, { rings: [rect(9, 9, 31, 31)], from: 5, to: 8 }],
    [{ rings: [rect(34 + 14, 10, 34 + 22, 30)], storeys: 2, futureStoreys: 8 }], site, fronts)[0];
  check('built out: a neighbour rising to eight storeys asks 18 m of the tier that shares the band', !!r && r.today.status === 'clear' && !!r.future && r.future.band.between === 18
    && near(r.future.distanceM, 17, 1e-9) && r.future.status === 'blank', JSON.stringify(r));
}
{
  // a building across the street (south of the site's frontage) is left to the street
  const across = separations(low, [{ rings: [rect(10, -20, 30, -8)], storeys: 3 }], site, fronts);
  check('across the street: left out', across.length === 0, JSON.stringify(across));
  // the same building, the south edge no street: listed, and 14 m off is clear
  const behind = separations(low, [{ rings: [rect(10, -20, 30, -8)], storeys: 3 }], site, [false, false, false, false]);
  check('the same building over a side boundary: listed', behind.length === 1 && behind[0].today.status === 'clear' && near(behind[0].today.distanceM, 14, 1e-9), JSON.stringify(behind));
}
// Z. 2026-12, of a dimension drawn from the scheme's corner to the corner of a building diagonally across: "dont
// measure building diagonal from corner to corner. its not important. only ortogonal neighbours". A separation is
// measured square to a wall of the scheme, to what of the neighbour stands in front of that wall.
{
  const own = [rect(0, 0, 20, 10)];
  // a building in front of the east wall: as near as its nearest points, the line square to the wall
  const east = facingDistance(own, [rect(26, 2, 34, 8)]);
  check('facing a wall: the distance square to it, between the two nearest points', !!east && near(east.d, 6, 1e-9) && near(east.a.x, 20, 1e-9) && near(east.b.x, 26, 1e-9) && near(east.a.y, east.b.y, 1e-9), JSON.stringify(east));
  // one diagonally across, past the wall's end both ways: corner to corner, 5 m apart on the diagonal
  const diag = [rect(23, 14, 31, 22)];
  check('corner to corner: not measured, however near', near(ringsDistance(own, diag).d, 5, 1e-9) && facingDistance(own, diag) === undefined);
  // one that stands in front of the east wall for less than a metre of it is corner to corner too; for a metre, it faces it
  const lap = (m: number) => facingDistance(own, [rect(24, 10 - m, 32, 18)]);
  check('in front of a wall for under a metre of it: corner to corner', lap(FACING_M - 0.2) === undefined && near(lap(FACING_M)?.d ?? 0, 4, 1e-9) && near(lap(0)?.d ?? -1, -1, 1e-9), `${JSON.stringify(lap(FACING_M - 0.2))} ${JSON.stringify(lap(FACING_M))}`);
  // an L round the corner: its nearest point is on the diagonal (3 m, 3 m off the corner), its arm in front of the
  // north wall 8 m off: that is the separation
  const ell: XY[] = [{ x: 23, y: 13 }, { x: 30, y: 13 }, { x: 30, y: 26 }, { x: 4, y: 26 }, { x: 4, y: 18 }, { x: 23, y: 18 }];
  const round = facingDistance(own, [ell]);
  check('a building round the corner: measured where it faces a wall, not on the diagonal', near(ringsDistance(own, [ell]).d, Math.hypot(3, 3), 1e-9) && !!round && near(round.d, 8, 1e-9) && near(round.a.y, 10, 1e-9) && near(round.b.y, 18, 1e-9) && near(round.a.x, round.b.x, 1e-9), JSON.stringify(round));
  // a neighbour a little turned from the wall it faces (5°): the least distance between the two, as it was read
  const turn = (deg: number) => { const c = Math.cos((deg * Math.PI) / 180), sn = Math.sin((deg * Math.PI) / 180); return rect(0, 0, 8, 12).map((q) => ({ x: 27 + q.x * c - q.y * sn, y: -1 + q.x * sn + q.y * c })); };
  const turned = facingDistance(own, [turn(5)]), least = ringsDistance(own, [turn(5)]);
  check('a neighbour a little turned from the wall: the least distance between the two', !!turned && near(turned.d, least.d, 1e-9) && turned.d < 7 && turned.d > 5.9, `${turned?.d} of ${least.d}`);
  // a U of two arms: a building west of it is read from the west arm's outer wall, 6 m, not from the east arm's
  // inner wall across the court and through the west arm
  const u: XY[] = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 20, y: 30 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 30 }, { x: 0, y: 30 }];
  const west = facingDistance([u], [rect(-14, 12, -6, 28)]);
  check('a scheme of two arms: read from the wall that faces the building, not through its own arm', !!west && near(west.d, 6, 1e-9) && near(west.a.x, 0, 1e-9) && near(west.b.x, -6, 1e-9), JSON.stringify(west));
  // (and one that stands in its court's mouth, north of it, faces the arms' ends and the court's back wall: the nearest)
  const mouth = facingDistance([u], [rect(8, 35, 22, 42)]);
  check('a building before its court: the nearest wall that faces it', !!mouth && near(mouth.d, 5, 1e-9) && near(mouth.a.y, 30, 1e-9), JSON.stringify(mouth));
  // and so in the list: the neighbour east of the scheme is read, the one diagonally across is not
  const rows = separations(low, [{ rings: [rect(34 + 7, 34 + 6, 34 + 15, 34 + 14)], storeys: 2 }, { rings: [rect(34 + 7, 10, 34 + 15, 30)], storeys: 2 }], site, fronts);
  check('the list: a neighbour diagonally across is left out', rows.length === 1 && rows[0].index === 1 && near(rows[0].today.distanceM, 7, 1e-9), JSON.stringify(rows.map((r) => [r.index, r.today.distanceM])));
}
{
  // the worst first: short before blank before clear
  const rows = separations(low, [
    { rings: [rect(34 + 14, 10, 34 + 20, 30)], storeys: 2 },
    { rings: [rect(-7, 10, -1, 30)], storeys: 2 },
    { rings: [rect(10, 34 + 10, 30, 34 + 16)], storeys: 2 },
  ], site, fronts);
  check('order: the shortest first', rows.map((r) => r.today.status).join(',') === 'short,blank,clear', rows.map((r) => `${r.index}:${r.today.status}`).join(','));
}

if (failures.length) {
  console.error(`${failures.length} failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('separation: all checks pass');
