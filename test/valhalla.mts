/* The server's own Valhalla is asked first, and believed only where it holds
 * the place (src/fetch/isochrones.ts).
 *
 * deploy/ensure-valhalla.sh runs a Valhalla built from the NSW extract beside
 * the app and sets VALHALLA_LOCAL once it answers. Its catchments are the
 * public server's, but it holds only NSW: asked about Melbourne it answers a
 * catchment of two hectares rather than refusing. So it is asked only about
 * points inside its box, a catchment too small to be one is not believed until
 * the public server has been asked, and whenever it is down, rebuilding or
 * refuses, the public server is asked as it always was.
 *
 * Both servers are stood in for; no network.
 *
 *   npx tsx test/valhalla.mts
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = mkdtempSync(join(tmpdir(), 'valhalla-test-'));
process.env.SITE_CACHE_DIR = DIR;
delete process.env.UPSTREAM_DOWN;
delete process.env.VALHALLA_LOCAL;
delete process.env.VALHALLA_LOCAL_BBOX;

const { fetchIsochrones, fetchRoute, asksLocal, plausibleCatchment } = await import('../src/fetch/isochrones.ts');
const { _testing } = await import('../src/lib/upstreams.ts');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };

const LOCAL = 'http://valhalla-nsw:8002';
const CAMPSIE = { lat: -33.9106, lon: 151.1031 };
const MELBOURNE = { lat: -37.8136, lon: 144.9631 };

/** A square catchment of `side` metres about a point, as Valhalla answers one, for each of `minutes`. */
const catchment = (at: { lat: number; lon: number }, minutes: number[], side: (m: number) => number) => ({
  features: minutes.map((m) => {
    const dy = side(m) / 2 / 110_540, dx = side(m) / 2 / (111_320 * Math.cos(at.lat * Math.PI / 180));
    return { properties: { contour: m }, geometry: { type: 'Polygon', coordinates: [[[at.lon - dx, at.lat - dy], [at.lon + dx, at.lat - dy], [at.lon + dx, at.lat + dy], [at.lon - dx, at.lat + dy], [at.lon - dx, at.lat - dy]]] } };
  }),
});
const real = (at: { lat: number; lon: number }, minutes = [5, 10]) => catchment(at, minutes, (m) => m * 110);   // 10 min: 121 ha
const scrap = (at: { lat: number; lon: number }, minutes = [5, 10]) => catchment(at, minutes, () => 150);       // 2 ha
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const trip = (minutes: number, km: number) => ({ trip: { summary: { time: minutes * 60, length: km }, legs: [{ shape: '' }] } });

let asked: string[] = [];
let answers: Record<string, () => Response | Promise<Response>> = {};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL) => {
  const host = new URL(String(input)).host;
  asked.push(host);
  const answer = answers[host];
  if (!answer) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  return answer();
}) as typeof fetch;
const fresh = (a: typeof answers) => { asked = []; answers = a; _testing.reset(); };
const area10 = (iso: { minutes: number; rings: [number, number][][] }[]) => iso.find((i) => i.minutes === 10)?.rings[0]?.length ?? 0;
const widest = (iso: { minutes: number; rings: [number, number][][] }[]) => { const r = iso[iso.length - 1]?.rings[0] ?? []; return r.length ? Math.round((r[1][0] - r[0][0]) * 111_320 * Math.cos(r[0][1] * Math.PI / 180)) : 0; };

try {
  // no Valhalla of the server's own: the public one, as always
  fresh({ 'valhalla1.openstreetmap.de': () => ok(real(CAMPSIE)) });
  let iso = await fetchIsochrones(CAMPSIE);
  check('with no Valhalla of its own, the public server is asked', asked.join() === 'valhalla1.openstreetmap.de' && iso.length === 2 && area10(iso) === 5, { asked, iso: iso.length });

  process.env.VALHALLA_LOCAL = `${LOCAL}/`;
  check('a point in NSW is one for the server\'s own, one outside is not', asksLocal([CAMPSIE]) && !asksLocal([MELBOURNE]) && !asksLocal([CAMPSIE, MELBOURNE]));

  // its own answers: the public server is left alone
  fresh({ 'valhalla-nsw:8002': () => ok(real(CAMPSIE)), 'valhalla1.openstreetmap.de': () => ok(scrap(CAMPSIE)) });
  iso = await fetchIsochrones(CAMPSIE);
  check('the server\'s own Valhalla is asked first, and the public one not at all', asked.join() === 'valhalla-nsw:8002' && widest(iso) === 1100, { asked, widest: widest(iso) });

  // a place it does not hold
  fresh({ 'valhalla-nsw:8002': () => ok(scrap(MELBOURNE)), 'valhalla1.openstreetmap.de': () => ok(real(MELBOURNE)) });
  iso = await fetchIsochrones(MELBOURNE);
  check('a point outside its box is not asked of it', asked.join() === 'valhalla1.openstreetmap.de' && widest(iso) === 1100, { asked, widest: widest(iso) });

  // inside the box, yet a scrap: not believed until the public server has been asked
  fresh({ 'valhalla-nsw:8002': () => ok(scrap(CAMPSIE)), 'valhalla1.openstreetmap.de': () => ok(real(CAMPSIE)) });
  iso = await fetchIsochrones(CAMPSIE);
  check('a catchment too small to be one is not believed: the public server\'s is drawn', asked.join() === 'valhalla-nsw:8002,valhalla1.openstreetmap.de' && widest(iso) === 1100, { asked, widest: widest(iso) });
  check('…the measure being half a hectare a minute', plausibleCatchment(real(CAMPSIE)) && !plausibleCatchment(scrap(CAMPSIE)) && !plausibleCatchment({ features: [] }) && !plausibleCatchment(null));

  fresh({ 'valhalla-nsw:8002': () => ok(scrap(CAMPSIE)), 'valhalla1.openstreetmap.de': () => new Response('Bad Request', { status: 400 }) });
  iso = await fetchIsochrones(CAMPSIE);
  check('…and where the public server has nothing, the small one is drawn after all', widest(iso) === 150 && asked.includes('valhalla1.openstreetmap.de'), { asked, widest: widest(iso) });

  // down or rebuilding: the public server, as before
  fresh({ 'valhalla1.openstreetmap.de': () => ok(real(CAMPSIE)) });
  iso = await fetchIsochrones(CAMPSIE);
  check('its own not answering (rebuilding, down), the public server is asked', asked.join() === 'valhalla-nsw:8002,valhalla1.openstreetmap.de' && widest(iso) === 1100, { asked, widest: widest(iso) });

  fresh({ 'valhalla-nsw:8002': () => new Response('{"error_code":171,"error":"No suitable edges near location"}', { status: 400 }), 'valhalla1.openstreetmap.de': () => ok(real(CAMPSIE)) });
  iso = await fetchIsochrones(CAMPSIE);
  check('its own refusing the point, the public server is asked', asked.join() === 'valhalla-nsw:8002,valhalla1.openstreetmap.de' && widest(iso) === 1100, { asked, widest: widest(iso) });

  // journeys go the same way
  fresh({ 'valhalla-nsw:8002': () => ok(trip(25, 17)), 'valhalla1.openstreetmap.de': () => ok(trip(27, 17)) });
  let route = await fetchRoute(CAMPSIE, { lat: -33.817, lon: 151.0034 }, 'auto');
  check('a journey inside NSW is asked of the server\'s own', asked.join() === 'valhalla-nsw:8002' && route?.minutes === 25, { asked, route });

  fresh({ 'valhalla-nsw:8002': () => ok(trip(600, 870)), 'valhalla1.openstreetmap.de': () => ok(trip(540, 878)) });
  route = await fetchRoute(CAMPSIE, MELBOURNE, 'auto');
  check('a journey with an end outside its box is the public server\'s', asked.join() === 'valhalla1.openstreetmap.de' && route?.minutes === 540, { asked, route });

  fresh({ 'valhalla-nsw:8002': () => new Response('{"error_code":442,"error":"No path could be found for input"}', { status: 400 }), 'valhalla1.openstreetmap.de': () => ok(trip(27, 17)) });
  route = await fetchRoute(CAMPSIE, { lat: -33.817, lon: 151.0034 }, 'auto');
  check('a journey its own cannot find is asked of the public server', asked.join() === 'valhalla-nsw:8002,valhalla1.openstreetmap.de' && route?.minutes === 27, { asked, route });

  fresh({ 'valhalla-nsw:8002': () => new Response('{"error_code":442}', { status: 400 }), 'valhalla1.openstreetmap.de': () => new Response('{"error_code":442}', { status: 400 }) });
  route = await fetchRoute(CAMPSIE, { lat: -33.817, lon: 151.0034 }, 'auto');
  check('a journey neither finds is none, as before', route === null, { asked, route });

  // the operator's box over NSW's
  process.env.VALHALLA_LOCAL_BBOX = '-34.1,150.8,-33.6,151.4';
  check('VALHALLA_LOCAL_BBOX narrows what it is asked about', asksLocal([CAMPSIE]) && !asksLocal([{ lat: -32.9267, lon: 151.7789 }]));
} finally {
  globalThis.fetch = realFetch;
  delete process.env.VALHALLA_LOCAL;
  delete process.env.VALHALLA_LOCAL_BBOX;
  _testing.reset();
  rmSync(DIR, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`valhalla: ${failures.length} failed`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('valhalla: the server\'s own is asked first, and only where it holds the place');
