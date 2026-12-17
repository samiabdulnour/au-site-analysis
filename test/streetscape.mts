/* The streetscape's geometry on a made-up street: which property fronts each
 * stretch of either side, the gap a cross street leaves and its name, the
 * site's stretch, which way each face reads for a viewer in the street, and
 * the homography that rectifies a frame onto a face — checked by sending
 * points of the face through it and back. No network: CI never calls Google.
 *
 *   npx tsx test/streetscape.mts
 */

import { planStreetscape, planeToImage, inv3, mul3, apply3, aimAt, assignStrips, splitAddress, CAMERA_HEIGHT_M, BELOW_GROUND_M, FRAME_PX, type Property } from '../src/fetch/streetscape.js';
import type { LonLat } from '../src/lib/geo.js';
import { roofSteps, layoutFaces, deckWindows, renderStreetscape, streetscapePage, streetscapeSlide, deckStreetscapeSlide, CONTRIBUTION_INK, ITEM_INK } from '../src/render/streetscape.js';
import { SLIDE_W } from '../src/render/slides.js';
import type { StreetscapeBundle } from '../src/pipeline.js';
import { setLayout } from '../src/render/slideFrame.js';

// These are the checks of the booklet's spread, which keeps its folding layout; the slides' frame has its own
// (test/slide-frame.mts, render/slideFrame.ts).
setLayout('spread');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

// A metre grid about a Sydney point.
const O: LonLat = { lon: 151.2, lat: -33.9 };
const KX = 111_320 * Math.cos((O.lat * Math.PI) / 180), KY = 110_574;
const ll = (x: number, y: number): [number, number] => [O.lon + x / KX, O.lat + y / KY];
const rect = (x0: number, y0: number, x1: number, y1: number): number[][] => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)];

// Test Street runs north from y = −150 to 150 down x = 0, its reserve 20 m wide. Each side is a row of lots
// 10 m along it and 30 m deep, from y = −120 to 120, but for Cross Street, 12 m wide, which comes in from
// the west at y = −40…−28. The site is the two lots east of the street from y = −10 to 10.
const props: Property[] = [];
for (let y = -120; y < 120; y += 10) {
  const n = (y + 120) / 10;
  props.push({ id: `e${n}`, address: `${100 + 2 * n} TEST STREET SOMEWHERE`, housenumber: String(100 + 2 * n), rings: [rect(10, y, 40, y + 10)] });
  if (y >= -40 && y < -28) continue;
  props.push({ id: `w${n}`, address: `${101 + 2 * n} TEST STREET SOMEWHERE`, housenumber: String(101 + 2 * n), rings: [rect(-40, y, -10, y + 10)] });
}
// a lot of the cross street's own, its corner, addressed to it
props.push({ id: 'c', address: '1-3 CROSS STREET SOMEWHERE', housenumber: '1-3', rings: [rect(-40, -28, -10, -20)] });
const plan = planStreetscape({
  street: 'TEST STREET', segments: [[ll(0, -150), ll(0, 150)]], centre: O, halfLengthM: 90,
  siteRings: [rect(10, -10, 40, 10)], properties: props,
  roads: [{ name: 'TEST STREET', coords: [ll(0, -150), ll(0, 150)] }, { name: 'CROSS STREET', coords: [ll(0, -34), ll(-200, -34)] }, { name: 'DEEP TUNNEL', coords: [ll(-100, 60), ll(100, 60)], tunnel: true }],
});

check('a plan is drawn', plan !== null);
if (plan) {
  check('the window runs 90 m either way of the site', plan.s0 === -90 && plan.s1 === 90, `${plan.s0}…${plan.s1}`);
  check('two faces, the site\'s first', plan.faces.length === 2 && plan.faces[0].hasSite && !plan.faces[1].hasSite);
  const [east, west] = plan.faces;
  check('the site\'s face is the east side, seen looking east', near(east.facing, 90, 1), String(east.facing));
  // s runs north; looking east the viewer's right is south, so the east face reads against s and the west face with it
  check('the east face reads north to south, the west face south to north', !east.sRightward && west.sRightward);
  check('the building line is the boundary, 10 m off the axis', near(east.offsetM, 10, 0.2) && near(west.offsetM, 10, 0.2), `${east.offsetM} / ${west.offsetM}`);
  check('the site\'s stretch is its two lots', !!plan.site && near(plan.site.s0, -10, 1) && near(plan.site.s1, 10, 1), JSON.stringify(plan.site));
  const siteFronts = east.frontages.filter((f) => f.site);
  check('two frontages are the site\'s', siteFronts.length === 2, String(siteFronts.length));
  check('each lot is one frontage, 10 m long', east.frontages.every((f) => f.s0 < -89 || f.s1 > 89 || near(f.s1 - f.s0, 10, 1.1)), east.frontages.map((f) => (f.s1 - f.s0).toFixed(1)).join(' '));
  check('a frontage carries its number and street apart', east.frontages.some((f) => f.number === '124' && f.street === 'TEST STREET' && f.address === '124 TEST STREET'));
  check('no gap on the east side, where no road comes in', east.gaps.length === 0, JSON.stringify(east.gaps));
  const gap = west.gaps.find((g) => g.s0 < -34 && g.s1 > -34);
  check('Cross Street leaves a gap in the west side', !!gap && near(gap.s0, -40, 1) && near(gap.s1, -28, 1), JSON.stringify(west.gaps));
  check('the gap is named for the road that comes in, though it runs along the ray', gap?.road === 'CROSS STREET', gap?.road);
  check('a tunnel names no gap', !plan.faces.some((f) => f.gaps.some((g) => g.road === 'DEEP TUNNEL')));
  check('the corner lot fronts the street, addressed to its own', west.frontages.some((f) => f.address === '1-3 CROSS STREET'));
  check('the ground is left for the elevation model', east.ground.length === 0);

  // a camera in the middle of the road at s = 4, looking square at the east face
  const aim = aimAt(east, 10)!;
  check('a camera 10 m off its face looks square at it', near(aim.heading, 90, 0.1) && aim.fov === 90, JSON.stringify(aim));
  check('the picture\'s foot takes in the footpath below the ground at the boundary',
    aim.pitch - aim.fov / 2 < -(Math.atan2(CAMERA_HEIGHT_M + BELOW_GROUND_M, 10) * 180) / Math.PI, String(aim.pitch));
  check('a narrow street looks wider', aimAt(east, 5)!.fov > aim.fov && aimAt(east, 2) === null);
  const fr = { s: 4, d: 0, z: 20 + CAMERA_HEIGHT_M, heading: aim.heading, pitch: aim.pitch, fov: aim.fov, planeM: 10, side: -1 as const };
  const H = planeToImage(plan, fr);
  // the point of the face straight ahead at the camera's height is on the picture's middle column, f·tan(pitch) below its middle
  const f = FRAME_PX / 2 / Math.tan(((fr.fov / 2) * Math.PI) / 180);
  const [u, v] = apply3(H, 4, fr.z);
  check('straight ahead is the middle column', near(u, FRAME_PX / 2, 0.01), String(u));
  check('the horizon sits below the middle by the tip', near(v, FRAME_PX / 2 + f * Math.tan((fr.pitch * Math.PI) / 180), 0.01), String(v));
  // north is to the left looking east: s increasing (north) moves left in the picture
  check('north is on the left looking east', apply3(H, 8, fr.z)[0] < u);
  // a metre along the face at 10 m, at the camera's height, is f / (10 cos pitch) pixels: the tipped camera sees it nearer
  check('a metre at 10 m is the focal length over its depth', near(u - apply3(H, 5, fr.z)[0], f / (10 * Math.cos((fr.pitch * Math.PI) / 180)), 0.01));
  // and back: every point of the face comes back off the picture where it was
  const back = inv3(H);
  let worst = 0;
  for (const [s, z] of [[0, 15], [8, 30], [-3, 21], [2.5, 18.2]]) { const [uu, vv] = apply3(H, s, z); const [s2, z2] = apply3(back, uu, vv); worst = Math.max(worst, Math.hypot(s2 - s, z2 - z)); }
  check('the face comes back off the picture', worst < 1e-6, String(worst));
  const I = mul3(H, back);
  check('the homography and its inverse make the identity', I.every((r, i) => r.every((x, j) => near(x / I[2][2], i === j ? 1 : 0, 1e-9))));
}

// run on through a cross street past the window's north end: that end alone goes on, past where it crosses, on
// the same axis, so what was drawn before stands where it stood
{
  const input = {
    street: 'TEST STREET', segments: [[ll(0, -150), ll(0, 150)]] as [number, number][][], centre: O, halfLengthM: 90,
    siteRings: [rect(10, -10, 40, 10)], properties: props,
    roads: [{ name: 'TEST STREET', coords: [ll(0, -150), ll(0, 150)] }, { name: 'END STREET', coords: [ll(-200, 100), ll(200, 100)] }] as { name: string; coords: [number, number][] }[],
  };
  const before = planStreetscape(input), after = planStreetscape({ ...input, through: 'End Street' });
  check('a window runs on past the cross street at its nearer end', !!after && after.s0 === -90 && after.s1 === 140, `${after?.s0}…${after?.s1}`);
  check('on the same axis', !!before && !!after && near(after.axis.x, before.axis.x, 1e-12) && near(after.axis.y, before.axis.y, 1e-12) && near(after.at0.x, before.at0.x, 1e-9) && near(after.at0.y, before.at0.y, 1e-9));
  check('the lots past the old end are frontages too', !!after && after.faces[0].frontages.some((f) => Math.min(f.s0, f.s1) > 100));
  check('a cross street that is not there leaves the window', planStreetscape({ ...input, through: 'NOWHERE ROAD' })?.s1 === 90);
}

// strips: halfway between neighbours, no wider than a frame holds, inside the window
const strips = assignStrips([{ s: 0, halfM: 8 }, { s: 10, halfM: 8 }, { s: 40, halfM: 8 }], -5, 45);
check('neighbouring strips meet halfway', near(strips[0].b, 5, 1e-9) && near(strips[1].a, 5, 1e-9));
check('a strip ends where its frame does, past a gap in the cameras', near(strips[1].b, 18, 1e-9) && near(strips[2].a, 32, 1e-9));
check('strips stay inside the window', near(strips[0].a, -5, 1e-9) && near(strips[2].b, 45, 1e-9));

check('an address splits into its number and street', JSON.stringify(splitAddress('70-76 RILEY STREET DARLINGHURST', '70-76')) === JSON.stringify({ number: '70-76', street: 'RILEY STREET' }));
check('a suffixed number keeps its letter', splitAddress('111A RILEY STREET DARLINGHURST').number === '111A');

// a frontage's roofline in steps: metres of building tops over a flat ground at 30
{
  const at = (s: number, h: number) => ({ s, z: 30 + h, g: 30 });
  // 12 m at 10 m with a one-metre chimney, then 8 m at 16 m with a two-metre sliver at 14 m between
  const pts = [...Array.from({ length: 12 }, (_, i) => at(i + 0.5, i === 5 ? 14 : 10)), at(12.5, 14), at(13.5, 14), ...Array.from({ length: 8 }, (_, i) => at(i + 14.5, 16))];
  const [b1, ...more] = roofSteps(pts);
  check('one building, its steps', !!b1 && !more.length && b1.length === 2, JSON.stringify(roofSteps(pts)));
  check('a chimney is passed over', !!b1 && near(b1[0].z, 40, 1e-9) && near(b1[0].s0, 0, 1e-9));
  check('a sliver folds into the step nearer its height', !!b1 && near(b1[1].s0, 12, 1e-9) && near(b1[1].z, 46, 1e-9) && near(b1[1].s1, 22, 1e-9), JSON.stringify(b1));
  // an open yard between two buildings, and a low wall, split them
  const two = roofSteps([...Array.from({ length: 6 }, (_, i) => at(i + 0.5, 9)), at(6.5, 1), at(7.5, 1.2), ...Array.from({ length: 6 }, (_, i) => at(i + 8.5, 9))]);
  check('a yard parts two buildings', two.length === 2 && near(two[0][0].s1, 6, 1e-9) && near(two[1][0].s0, 8, 1e-9), JSON.stringify(two));
  check('nothing standing is no building', roofSteps([at(0.5, 1), at(1.5, 2)]).length === 0);
}

// the sheet: at a forced scale as long as the street needs, the buildings filled by their contribution to the
// conservation area that is bracketed over them
if (plan) {
  const elevation = (side: 1 | -1) => ({
    side, file: `elevation_${side > 0 ? 'l' : 'r'}.jpg`, ppm: 10, width: 1800, height: 400, sAtLeft: side > 0 ? 90 : -90, sAtRight: side > 0 ? -90 : 90, zTop: 70, zBottom: 30, offsetM: 20, draped: 0, photoShare: 0,
    ground: Array.from({ length: 181 }, (_, i) => ({ s: i - 90, z: 40 })),
    tops: Array.from({ length: 180 }, (_, i) => ({ s: i - 89.5, z: 52 })),
    // a 30 m tower over three metres of a long face of 12 m buildings
    roofs: Array.from({ length: 180 }, (_, i) => ({ s: i - 89.5, z: i >= 100 && i < 103 ? 70 : 52 })),
  });
  const ratings = ['Contributing', 'Neutral', 'Detracting'] as const;
  const heritage = {
    plan: 'Test LEP', ratings: 'Test DCP',
    faces: plan.faces.map((f) => ({
      side: f.side, areas: [{ s0: -90, s1: 30, id: 'C99', name: 'Test' }],
      frontages: f.frontages.map((fr, i) => ({ s0: fr.s0, s1: fr.s1, rating: ratings[i % 3], ...(i === 2 ? { item: { id: 'I7', name: 'Terrace' } } : {}) })),
    })),
  };
  const b = { address: 'x', siteAddress: 'X', generatedAt: '2026-01-01', plan, frames: [], warnings: [], elevations: [elevation(plan.faces[0].side), elevation(plan.faces[1].side)], heritage } as StreetscapeBundle;
  const meta = { jobNo: '', client: '', status: '', sheetNo: '', revision: '', checked: '', drawn: '', date: '', preliminary: false };
  check('the scale that fits is on A3', layoutFaces(b).pageW === SLIDE_W);
  const L = layoutFaces(b, 200);
  check('a forced scale makes the sheet as long as the street', L.scale === 200 && L.pageW === 180 * 5 + 30 && near(L.x0, 15, 1e-9), JSON.stringify({ scale: L.scale, pageW: L.pageW, x0: L.x0 }));
  check('a band rises over a narrow tower its tops would pass over', near(layoutFaces(b).bands[0].zTop, 72, 1e-9), String(layoutFaces(b).bands[0].zTop));
  // the deck's page: every building whole, the tallest included, the scale whatever that needs
  const roofsTop = (i: number) => [...(b.elevations![i]!.roofs ?? [])].map((x) => x.z).sort((x, y) => y - x)[2];
  const W = layoutFaces(b, undefined, true);
  check('with whole, each band holds its face\'s tallest building', W.bands.every((bd, i) => bd.zTop >= roofsTop(i) + 2 - 1e-9), JSON.stringify(W.bands.map((bd) => bd.zTop)));
  check('with whole, the scale is never larger than without', W.scale >= layoutFaces(b).scale);
  check('the deck\'s windows start at 1:1000 and fill the spread', deckWindows()[0].scale === 1000 && deckWindows()[0].halfM === 194 && deckWindows().every((w, i, a) => !i || w.halfM > a[i - 1].halfM));
  const her = renderStreetscape(b, meta, { fill: 'heritage', scale: 200 });
  check('the long sheet sets its own page', her.includes('@page { size: 930mm 297mm') && streetscapePage(b, { scale: 200 }).widthMm === 930);
  check('buildings are tinted by their contribution', her.includes(`fill:${CONTRIBUTION_INK.Contributing}`) && her.includes(`fill:${CONTRIBUTION_INK.Detracting}`));
  check('a heritage item is outlined and named', her.includes(`stroke:${ITEM_INK}`) && />I7</.test(her));
  check('the conservation area is bracketed and named', her.includes('TEST CONSERVATION AREA · C99'));
  check('the legend and the heritage sentence', her.includes('CONTRIBUTION TO THE CONSERVATION AREA') && her.includes('It runs through the Test (C99) conservation area'));
  const none = renderStreetscape(b, meta, { overlay: true, fill: 'none', scale: 200 });
  check('outlines alone fill nothing', none.includes('class="bl none') && !none.includes(`fill:${CONTRIBUTION_INK.Contributing}`) && !none.includes('CONTRIBUTION TO THE CONSERVATION AREA'));
  check('the A3 sheet keeps its page', !renderStreetscape(b, meta).includes('@page { size: 930mm'));
  // and as a page of the deck: across the spread under the deck's heading, its rules kept to itself
  const slide = streetscapeSlide(b, { overlay: true });
  // the deck takes the page only on Google's 3D tiles: no tiles, no page, whatever frames or rooflines there are
  check('the deck takes the page where the 3D tiles drew a face', deckStreetscapeSlide(b, { overlay: true })?.id === '03b_streetscape');
  check('without the 3D tiles the deck leaves the page out', deckStreetscapeSlide({ ...b, elevations: undefined, frames: [{} as never] }) === null && deckStreetscapeSlide({ ...b, elevations: [null, null] }) === null && deckStreetscapeSlide(undefined) === null);
  check('the deck page is a spread after the character page, no rule under its subtitle', slide.id === '03b_streetscape' && !!slide.full && !!slide.plain && slide.title === 'Streetscape' && slide.subtitle.includes('1:'));
  check('its sources run in two columns', (slide.css ?? '').includes('.scape .src') && /\.scape \.src \{[^}]*column-count: 2/.test(slide.css ?? ''));
  check('its figure carries the faces, the lead and the sources, not a page of its own', slide.figureHtml.startsWith('<div class="scape" data-photos="colour">') && slide.figureHtml.includes('class="abs elev"') && slide.figureHtml.includes('class="abs lead"') && slide.figureHtml.includes('class="zfsrc"') && !slide.figureHtml.includes('<section') && !slide.figureHtml.includes('class="abs foot"'));
  // the sources as the template's foot (Z. 2026-11): two columns, each its page's text frame, ending on the page's last line
  check('its sources stand in the spread\'s foot, 12 to 408 mm, on the last line', /class="abs zfoot" data-settle style="left:12mm;width:396mm;bottom:/.test(slide.figureHtml));
  check('its captions put the credit under the face\'s name', /\.scape \.cap \.cr \{[^}]*display: block/.test(slide.css ?? ''));
  const rules = (slide.css ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  check('its rules touch nothing but its own figure', rules.length > 10 && rules.every((l) => l.startsWith('.scape ')), rules.find((l) => !l.startsWith('.scape ')));
  check('the sheet on its own takes the same rules', renderStreetscape(b, meta).includes('<section class="slide scape" id="streetscape">'));
}

if (failures.length) {
  console.error(`streetscape: ${failures.length} failure(s)\n - ${failures.join('\n - ')}`);
  process.exit(1);
}
console.log('streetscape: all checks passed');
