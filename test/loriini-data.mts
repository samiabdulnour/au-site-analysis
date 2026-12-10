/* Loriini reads the copies (src/dataApi.ts, src/lib/loriiniLease.ts): a lease
 * Loriini's licence service signed opens /api/data, and nothing else does; a
 * layer's copy answers as src/mirror/read.ts answers the drawings; the local
 * Overpass and Valhalla are lent only for what they hold, and the buildings
 * only from the copy; a licence asks only so much. No network: the layer's
 * service, the Overpass and the Valhalla are stood in for.
 *
 *   npx tsx test/loriini-data.mts
 */

import { createServer, type Server } from 'node:http';
import { createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'loriini-data-test-'));
process.env.MIRROR_DIR = dir;
process.env.SITE_CACHE_DIR = join(dir, 'cache');
process.env.MIRROR = 'read';
process.env.OVERPASS_COVERAGE_FILE = join(dir, 'no-coverage-file');
for (const k of ['UPSTREAM_DOWN', 'OVERPASS_LOCAL', 'OVERPASS_LOCAL_BBOX', 'VALHALLA_LOCAL', 'VALHALLA_LOCAL_BBOX', 'LORIINI_DATA_PER_TEN_MINUTES', 'LORIINI_DATA_IN_FLIGHT', 'LORIINI_LEASE_PUBLIC_KEY', 'MIRROR_LAYERS']) delete process.env[k];

// The copier's list, as the test has it: one host copied from. example.test, the stand-in layer's host, is not on it.
const SEEDED = join(dir, 'layers.json');
writeFileSync(SEEDED, JSON.stringify({ layers: [{ url: 'https://copied.example/arcgis/rest/services/Roads/MapServer/0' }] }));
process.env.MIRROR_LAYERS = SEEDED;

const { checkLease, leaseFromHeader } = await import('../src/lib/loriiniLease.js');
const { seenLayers, seededHosts } = await import('../src/mirror/gate.js');
const { handleData, resetDataLimits, forgetLendable, toLocalQuery } = await import('../src/dataApi.js');
const { copyLayer } = await import('../src/mirror/harvest.js');
const { forgetCopies, openCopy, sqliteHere } = await import('../src/mirror/store.js');
const { answerLocally, boxCount } = await import('../src/mirror/read.js');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)?.slice(0, 400)}` : ''}`);
};

// ---- leases, as Loriini's own code makes them -------------------------------------
//
// Made by sun_study/licence_lease.py `make` (loriini repository) with a throwaway
// key, seed 5a…5a: not Loriini's. Given 10 December 2026, in force to the 24th.

const SEED = '5a'.repeat(32);
const PUBLIC = '0d7550754e0800a5d237eef5826035766b9b3e5a15868a940ab289958788e3b0';
const PY = {
  granted: 'AQEAAAAAKgABAgMEBQYHCAkKCwwNDg8EMgRABGYAAwABBTEuMC4wAABvJ-EZl-oyLPVxr60HCRhrpf7x7C8A4gWIaW4f_uzCEt6ftcmh0qPT3kp4hW4UG-PP1ppq-_2J_fCkZ0BdWyYF',
  noticed: 'AQEAAAAABwABAgMEBQYHCAkKCwwNDg8EMgRA__8AAQABBTEuMC4xACBBbiB1cGRhdGUgaXMgZHVlOiAxLjEg4oCUIGNhZsOpLnwLuPeet-pSvBB3avwJrV14pIT9ewGYHtPcZc07pq70D9GCLB-cz3dW8LWHEi6Rpig2YUbsIpm4pYJn5bBJpwY=',
  refused: 'AQACAAAAKgABAgMEBQYHCAkKCwwNDg8EMgQy__8AAAAAAAAYVGhlIHN1YnNjcmlwdGlvbiBsYXBzZWQu22b-zPiGagIaJ_xChU3AD9SCqjbOkT8I7rnkrW5j3JLKn2gLVJ7qeFNq9Sppk0k2A1jM3_Zmz6X_dnHaAR_jAg==',
  expired: 'AQEAAAAAKgABAgMEBQYHCAkKCwwNDg8ECwQZBCgAAwABBTEuMC4wAAC-NGCWLBukQbSHXBLZKLsRe3izSiwBvlNxtjxqxsPlrdj3G6O80ljAf7yp_HNwXRY5OnJDq0IlRyyy7EUFpy8D',
  otherKey: 'AQEAAAAAKgABAgMEBQYHCAkKCwwNDg8EMgRABGYAAwABBTEuMC4wAACaDk-BZhpVamB90xXEeJMNAPOcyqPKqRlANy5t7prdysFEv4Bos3aE5_OmJSRxS6GJZuB7b_MAVOtmBhXp-B8B',
};

const EPOCH = Date.UTC(2024, 0, 1), DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const dayNumber = (ms: number) => Math.floor((ms - EPOCH) / DAY);

/** A lease as sun_study/licence_lease.py `make` writes one, signed with SEED. */
function makeLease(o: { serial: number; given: number; until: number; granted?: boolean; reason?: number; paidTo?: number | null; seats?: number; inUse?: number; build?: string; notice?: string }): string {
  const build = Buffer.from(o.build ?? '1.0.0', 'ascii'), notice = Buffer.from(o.notice ?? '', 'utf8');
  const head = Buffer.alloc(33);
  head[0] = 1; head[1] = o.granted === false ? 0 : 1; head[2] = o.reason ?? 0;
  head.writeUInt32BE(o.serial, 3);
  for (let i = 0; i < 16; i++) head[7 + i] = i;
  head.writeUInt16BE(o.given, 23); head.writeUInt16BE(o.until, 25); head.writeUInt16BE(o.paidTo === null ? 0xffff : o.paidTo ?? o.until, 27);
  head.writeUInt16BE(o.seats ?? 3, 29); head.writeUInt16BE(o.inUse ?? 1, 31);
  const noticeLength = Buffer.alloc(2); noticeLength.writeUInt16BE(notice.length);
  const payload = Buffer.concat([head, Buffer.from([build.length]), build, noticeLength, notice]);
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(SEED, 'hex')]), format: 'der', type: 'pkcs8' });
  const body = Buffer.concat([payload, sign(null, Buffer.concat([Buffer.from('Loriini licence lease\0', 'latin1'), payload]), key)]);
  const b64 = body.toString('base64url');
  return b64 + '='.repeat((4 - (b64.length % 4)) % 4);      // Python's urlsafe_b64encode pads
}

{
  const opts = (iso: string) => ({ publicKeyHex: PUBLIC, now: at(iso) });
  const g = checkLease(PY.granted, opts('2026-12-12'));
  check('a lease Loriini keeps is believed', g.ok && g.lease.number === '0042' && g.lease.serial === 42 && g.lease.given === '2026-12-10'
    && g.lease.until === '2026-12-24' && g.lease.paidTo === '2027-01-31' && g.lease.seats === 3 && g.lease.inUse === 1 && g.lease.build === '1.0.0', g);
  check('…from the day before it was given', checkLease(PY.granted, opts('2026-12-09')).ok);
  check('…to the day after its last', checkLease(PY.granted, opts('2026-12-25')).ok);
  const late = checkLease(PY.granted, opts('2026-12-26'));
  check('…and not past it', !late.ok && /ran out on 2026-12-24/.test(late.why), late);
  const early = checkLease(PY.granted, opts('2026-12-08'));
  check('…nor two days before it was given', !early.ok && /after today/.test(early.why), early);
  const n = checkLease(PY.noticed, opts('2026-12-12'));
  check('a lease with a notice and no paid-to date reads whole', n.ok && n.lease.number === '0007' && n.lease.paidTo === null && n.lease.build === '1.0.1', n);
  const refused = checkLease(PY.refused, opts('2026-12-10'));
  check('a signed refusal opens nothing', !refused.ok && /refusal/.test(refused.why), refused);
  const expired = checkLease(PY.expired, opts('2026-12-12'));
  check('a lease that has run out opens nothing', !expired.ok && /ran out on 2026-11-15/.test(expired.why), expired);
  const other = checkLease(PY.otherKey, opts('2026-12-12'));
  check('a lease signed with another key opens nothing', !other.ok && /not given by the licence service/.test(other.why), other);
  const flipped = PY.granted.slice(0, 20) + (PY.granted[20] === 'A' ? 'B' : 'A') + PY.granted.slice(21);
  const tampered = checkLease(flipped, opts('2026-12-12'));
  check('a lease changed by one character opens nothing', !tampered.ok && /not given by the licence service/.test(tampered.why), tampered);
  check('nor does a lease cut short', !checkLease(PY.granted.slice(0, 60), opts('2026-12-12')).ok);
  check('nor text that is not base64url', !checkLease('not a lease!', opts('2026-12-12')).ok && !checkLease('A'.repeat(9000), opts('2026-12-12')).ok);
  const real = checkLease(PY.granted, { now: at('2026-12-12') });
  check("under Loriini's own key, a lease signed with a test key opens nothing", !real.ok && /not given/.test(real.why), real);
  check('this test makes a lease byte for byte as Loriini does',
    makeLease({ serial: 42, given: dayNumber(at('2026-12-10')), until: dayNumber(at('2026-12-24')), paidTo: dayNumber(at('2027-01-31')) }) === PY.granted);
  check('the header is read whatever the scheme\'s case', leaseFromHeader('loriini-lease abc_-') === 'abc_-' && leaseFromHeader('Bearer abc') === null && leaseFromHeader(undefined) === null);
}

// ---- the stand-ins ---------------------------------------------------------------

check('this Node has a SQLite with R*Tree', sqliteHere() !== null);

const LAYER = 'https://example.test/arcgis/rest/services/Lots/FeatureServer/3';
const R = 6378137;
const toMerc = (lon: number, lat: number) => ({ x: R * lon * Math.PI / 180, y: R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) });
interface Lot { id: number; name: string; zone: string; x: number; y: number }
const lots: Lot[] = [];
for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) {
  const id = lots.length + 1;
  lots.push({ id, name: `Lot ${i}/${j}`, zone: ['R2', 'R3', 'B4'][id % 3], x: 151 + i * 0.002, y: -33.9 + j * 0.002 });
}
const S = 0.001;
function matches(l: Lot, where: string): boolean {
  const w = where.trim();
  let m: RegExpMatchArray | null;
  if (!w || w === '1=1') return true;
  if ((m = w.match(/^objectid > (\d+)$/i))) return l.id > Number(m[1]);
  if ((m = w.match(/^(NAME|ZONE) (=|LIKE) '(.*)'$/i))) return String((l as any)[m[1].toLowerCase()]).toLowerCase() === m[3].toLowerCase();
  throw new Error(`the stand-in service does not read: ${w}`);
}
const realFetch = globalThis.fetch;
let serviceAsked = 0;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith('https://example.test/')) return realFetch(input as any, init);
  serviceAsked++;
  const p = new URLSearchParams(typeof init?.body === 'string' ? init.body : url.split('?')[1] ?? '');
  const reply = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  if (!url.split('?')[0].endsWith('/query')) {
    return reply({
      name: 'Lots', geometryType: 'esriGeometryPolygon', objectIdField: 'objectid', maxRecordCount: 250, capabilities: 'Query',
      fields: [{ name: 'objectid', type: 'esriFieldTypeOID' }, { name: 'NAME', type: 'esriFieldTypeString' }, { name: 'ZONE', type: 'esriFieldTypeString' }, { name: 'SHAPE', type: 'esriFieldTypeGeometry' }],
    });
  }
  const found = lots.filter((l) => matches(l, p.get('where') ?? '1=1'));
  if (p.get('returnCountOnly') === 'true') return reply({ count: found.length });
  const size = Math.min(250, Number(p.get('resultRecordCount') ?? 250));
  return reply({
    features: found.slice(0, size).map((l) => ({
      attributes: { OBJECTID: l.id, NAME: l.name, ZONE: l.zone },
      geometry: { rings: [[[l.x, l.y], [l.x, l.y + S], [l.x + S, l.y + S], [l.x + S, l.y], [l.x, l.y]]] },
    })),
  });
}) as typeof fetch;

const copied = await copyLayer(LAYER, { pauseMs: 0, indexFields: ['zone'] });
check('the stand-in layer is copied', copied.status === 'done', copied);
const askedWhileCopying = serviceAsked;

/** A small HTTP server of the test's own, answering with `handle`. */
async function serve(handle: Parameters<typeof createServer>[1]): Promise<{ server: Server; url: string }> {
  const server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as { port: number };
  return { server, url: `http://127.0.0.1:${port}` };
}

// The local Overpass: what it was last sent, and how it answers next.
let overpassSaw = '';
let overpassAnswer: { status: number; body: string; delayMs?: number } = { status: 200, body: '{"elements":[{"type":"node","id":1,"lat":-33.89,"lon":151.01}]}' };
const overpassServer = await serve((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    overpassSaw = new URLSearchParams(body).get('data') ?? '';
    setTimeout(() => { res.writeHead(overpassAnswer.status, { 'content-type': 'application/json' }); res.end(overpassAnswer.body); }, overpassAnswer.delayMs ?? 0);
  });
});

// The local Valhalla: a catchment a few hundred metres across, or a scrap.
const ring = (r: number) => Array.from({ length: 13 }, (_, i) => [151.01 + r * Math.cos(i * Math.PI / 6), -33.89 + r * Math.sin(i * Math.PI / 6)]);
let valhallaScrap = false;
let valhallaSaw: any = null;
const valhallaServer = await serve((req, res) => {
  valhallaSaw = JSON.parse(new URL(req.url ?? '/', 'http://x').searchParams.get('json') ?? 'null');
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { contour: 10 }, geometry: { type: 'Polygon', coordinates: [ring(valhallaScrap ? 0.0001 : 0.008)] } }] }));
});

// The server under test: /api/data alone.
const app = await serve(async (req, res) => {
  if (!(await handleData(req, res, new URL(req.url ?? '/', 'http://localhost')))) { res.writeHead(404); res.end('Not found'); }
});

// What it logs, kept rather than printed.
const logged: string[] = [];
const realLog = console.log, realError = console.error;
console.log = (...a: unknown[]) => { logged.push(a.join(' ')); };
console.error = (...a: unknown[]) => { logged.push(a.join(' ')); };

process.env.LORIINI_LEASE_PUBLIC_KEY = PUBLIC;
const today = dayNumber(Date.now());
const LEASE = makeLease({ serial: 42, given: today, until: today + 14 });
const auth = (lease = LEASE) => ({ Authorization: `Loriini-Lease ${lease}` });
async function ask(path: string, o: { method?: string; json?: unknown; form?: string; lease?: string | null } = {}) {
  const headers: Record<string, string> = o.lease === null ? {} : auth(o.lease ?? LEASE);
  let body: string | undefined;
  if (o.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(o.json); }
  if (o.form !== undefined) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = o.form; }
  const res = await realFetch(app.url + path, { method: o.method ?? (body === undefined ? 'GET' : 'POST'), headers, body });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, data, text, retryAfter: res.headers.get('retry-after') };
}
const layerAsk = (query: unknown, layer = LAYER) => ask('/api/data/layer', { json: { layer, query } });

try {
  // ---- the door ------------------------------------------------------------------
  {
    const none = await ask('/api/data', { lease: null });
    check('no lease, no answer', none.status === 401 && /Loriini-Lease/.test(none.data?.error), none);
    const refusal = await ask('/api/data', { lease: makeLease({ serial: 42, given: today, until: today, granted: false, reason: 2, notice: 'lapsed' }) });
    check('a refusal, no answer', refusal.status === 401 && /refusal/.test(refusal.data?.error), refusal);
    const old = await ask('/api/data', { lease: makeLease({ serial: 42, given: today - 30, until: today - 16 }) });
    check('a lease that has run out, no answer', old.status === 401 && /ran out/.test(old.data?.error), old);
    const pyOther = await ask('/api/data', { lease: PY.otherKey });
    check("a lease another key signed, no answer", pyOther.status === 401, pyOther);
    const wrong = await ask('/api/data/layer');
    check('a GET where a POST is asked is 405, and says which', wrong.status === 405 && /POST/.test(wrong.data?.error), wrong);
    const nowhere = await ask('/api/data/elsewhere');
    check('an address under /api/data that is none is 404, not a decline', nowhere.status === 404 && nowhere.data?.error && !nowhere.data?.declined, nowhere);
  }

  // ---- what there is ---------------------------------------------------------------
  {
    const c = await ask('/api/data');
    const layer = c.data?.layers?.find((l: any) => l.url === LAYER);
    check('GET /api/data lists the layer copied, with its date', c.status === 200 && c.data.version === 1 && layer?.asOf === new Date().toISOString().slice(0, 10), c.data);
    check('…and says there is no Overpass, Valhalla or buildings copy here', c.data?.overpass === false && c.data?.isochrones === false && c.data?.buildings === null, c.data);
    check('…and the limits', c.data?.limits?.features === 20_000 && c.data?.limits?.perTenMinutes === 1200, c.data?.limits);
  }

  // ---- a layer ----------------------------------------------------------------------
  {
    const a = toMerc(151.0005, -33.8995), b = toMerc(151.0065, -33.8955);
    const extent = { xmin: a.x, ymin: a.y, xmax: b.x, ymax: b.y };
    const got = await layerAsk({ kind: 'extent', extent, where: '1=1', outFields: '*' });
    const local = answerLocally(LAYER, { kind: 'extent', extent, where: '1=1', outFields: '*' }) as any;
    check('an extent is answered as the copy answers the drawings', got.status === 200 && got.data.type === 'FeatureCollection'
      && got.data.features.length === local.features.length && got.data.features.length > 0
      && JSON.stringify(got.data.features) === JSON.stringify(local.features), { n: got.data?.features?.length, local: local?.features?.length });
    check('…in longitude and latitude, dated', got.data?.features?.[0]?.geometry?.type === 'Polygon' && Math.abs(got.data.features[0].geometry.coordinates[0][0][0] - 151) < 1
      && got.data.asOf === new Date().toISOString().slice(0, 10), got.data?.features?.[0]);
    check('the index counts the box before any shape is read', boxCount(openCopy(LAYER)!, extent) >= got.data.features.length);
    const fields = await layerAsk({ kind: 'extent', extent, outFields: 'zone' });
    check('outFields and where may be left out, and fields are named as the service names them', fields.status === 200
      && fields.data.features.every((f: any) => Object.keys(f.properties).join() === 'ZONE'), fields.data?.features?.[0]);
    const gen = await layerAsk({ kind: 'extent', extent, extra: { maxAllowableOffset: 0.0001 } });
    check('maxAllowableOffset is honoured', gen.status === 200 && gen.data.features.length === got.data.features.length, gen.status);
    const unknownExtra = await layerAsk({ kind: 'extent', extent, extra: { returnZ: 'true' } });
    check('a parameter the copy does not know is declined, for the service to answer', unknownExtra.status === 404 && unknownExtra.data?.declined, unknownExtra);

    const p = toMerc(151.0025, -33.8995);
    const point = await layerAsk({ kind: 'point', point: { x: p.x, y: p.y } });
    check('a point finds the lot that holds it', point.status === 200 && point.data.features.length === 1 && point.data.features[0].properties.NAME === 'Lot 1/0', point.data);
    const multi = await layerAsk({ kind: 'multipoint', points: [[151.0025, -33.8995], [151.0045, -33.8995], [151.5, -33.5]] });
    check('points find the lots that hold any of them', multi.status === 200 && multi.data.features.length === 2, multi.data?.features?.length);
    const where = await layerAsk({ kind: 'where', where: "ZONE = 'R2'", outFields: 'NAME,ZONE' });
    check('a clause alone is answered', where.status === 200 && where.data.features.length === lots.filter((l) => l.zone === 'R2').length, where.data?.features?.length);
    const count = await layerAsk({ kind: 'count', where: "ZONE = 'B4'" });
    check('a count is answered as a count, dated', count.status === 200 && count.data.count === lots.filter((l) => l.zone === 'B4').length && typeof count.data.asOf === 'string', count.data);

    const unread = await layerAsk({ kind: 'where', where: "SOUNDEX(NAME) = 'L000'" });
    check('a clause the copy cannot read is declined', unread.status === 404 && /cannot answer/.test(unread.data?.declined), unread.data);
    const nocopy = await layerAsk({ kind: 'count', where: '1=1' }, 'https://example.test/arcgis/rest/services/Other/FeatureServer/0');
    check('a layer with no copy here is declined', nocopy.status === 404 && /no copy/.test(nocopy.data?.declined), nocopy.data);

    // Noted for the copier: a layer's address, on a host layers.json copies from. Nothing else.
    check('the copier\'s hosts are read from layers.json (MIRROR_LAYERS here)', seededHosts().has('copied.example') && !seededHosts().has('example.test'), [...seededHosts()]);
    process.env.MIRROR_LAYERS = '';
    check('…and the real layers.json copies from the NSW planning and spatial services', seededHosts().has('mapprod3.environment.nsw.gov.au') && seededHosts().has('portal.spatial.nsw.gov.au'));
    process.env.MIRROR_LAYERS = SEEDED;
    const seenBefore = new Set(seenLayers().keys());
    const wanted = 'https://copied.example/arcgis/rest/services/Roads/MapServer/4';
    const noted = await layerAsk({ kind: 'where', where: "NAME = 'x'" }, wanted);
    check('a layer with no copy, on a host copied from, is declined and noted', noted.status === 404 && /noted, to be copied/.test(noted.data?.declined), noted.data);
    check('…in seen.ndjson, where the copier reads the drawings\' layers, by itself and not its clause\'s fields',
      seenLayers().has(wanted) && seenLayers().get(wanted)!.size === 0, [...seenLayers().entries()].map(([u, w]) => [u, [...w]]));
    const viaQuery = await layerAsk({ kind: 'count', where: '1=1' }, 'https://COPIED.example/arcgis/rest/services/Roads/FeatureServer/5/query');
    check('…a layer named with its /query and its host in capitals, noted as the layer', /noted/.test(viaQuery.data?.declined) && seenLayers().has('https://copied.example/arcgis/rest/services/Roads/FeatureServer/5'), viaQuery.data);
    const again = await layerAsk({ kind: 'count', where: '1=1' }, wanted);
    check('…and noted once, however often asked', /noted/.test(again.data?.declined)
      && readFileSync(join(dir, 'seen.ndjson'), 'utf8').split('\n').filter((l) => l === JSON.stringify({ u: wanted })).length === 1);
    for (const [name, url] of [
      ['a host the copier does not copy from', 'https://example.test/arcgis/rest/services/Other/FeatureServer/0'],
      ['another host altogether', 'https://evil.example/arcgis/rest/services/Big/MapServer/0'],
      ['a service with no layer number', 'https://copied.example/arcgis/rest/services/Roads/MapServer'],
      ['a path past the layer number', 'https://copied.example/arcgis/rest/services/Roads/MapServer/4/extra'],
      ['an image service', 'https://copied.example/arcgis/rest/services/Photo/ImageServer/0'],
      ['a query string', 'https://copied.example/arcgis/rest/services/Roads/MapServer/6?token=x'],
      ['a fragment', 'https://copied.example/arcgis/rest/services/Roads/MapServer/6#x'],
      ['plain http', 'http://copied.example/arcgis/rest/services/Roads/MapServer/6'],
      ['another port', 'https://copied.example:8443/arcgis/rest/services/Roads/MapServer/6'],
      ['a name and password', 'https://me:pw@copied.example/arcgis/rest/services/Roads/MapServer/6'],
    ] as const) {
      const r = await layerAsk({ kind: 'count', where: '1=1' }, url);
      check(`${name}: declined, not noted`, r.status === 404 && /no copy/.test(r.data?.declined) && !/noted/.test(r.data?.declined), r.data);
    }
    const added = [...seenLayers().keys()].filter((u) => !seenBefore.has(u)).sort();
    check('only the two layers on the copied host were noted', JSON.stringify(added) === JSON.stringify([
      'https://copied.example/arcgis/rest/services/Roads/FeatureServer/5', wanted,
    ]), added);
    process.env.MIRROR = 'off';
    const offNote = await layerAsk({ kind: 'count', where: '1=1' }, 'https://copied.example/arcgis/rest/services/Roads/MapServer/7');
    check('with no copies kept, nothing is noted', !/noted/.test(offNote.data?.declined) && !seenLayers().has('https://copied.example/arcgis/rest/services/Roads/MapServer/7'), offNote.data);
    process.env.MIRROR = 'read';

    const withQuery = await layerAsk({ kind: 'count', where: "ZONE = 'B4'" }, `${LAYER}/query`);
    check('a layer named with its /query is the layer', withQuery.status === 200 && withQuery.data.count === count.data.count, withQuery.data);

    for (const [name, q] of [
      ['no kind', { where: '1=1' }],
      ['an extent upside down', { kind: 'extent', extent: { xmin: 2, ymin: 0, xmax: 1, ymax: 1 } }],
      ['a point without y', { kind: 'point', point: { x: 1 } }],
      ['points that are not pairs', { kind: 'multipoint', points: [[1]] }],
      ['a clause that is not text', { kind: 'where', where: 5 }],
      ['a limit that is not a whole number', { kind: 'where', where: '1=1', limit: 2.5 }],
    ] as const) {
      const r = await layerAsk(q);
      check(`a query with ${name} is a bad request`, r.status === 400 && typeof r.data?.error === 'string', r);
    }
    check('toLocalQuery keeps only what read.ts reads', JSON.stringify(toLocalQuery({ kind: 'point', point: { x: 1, y: 2, z: 3 }, junk: 1 })) === JSON.stringify({ kind: 'point', point: { x: 1, y: 2 }, outFields: '*' }));
    const notUrl = await ask('/api/data/layer', { json: { layer: 'file:///etc/passwd', query: { kind: 'count', where: '1=1' } } });
    check('a layer that is not an http(s) address is a bad request', notUrl.status === 400, notUrl);
    const notJson = await ask('/api/data/layer', { form: 'layer=x' });
    check('a body that is not JSON is a bad request', notJson.status === 400, notJson);

    // Two hundred days on, the copy is past the age a drawing reads it at; a lease in force then still opens the door.
    const realNow = Date.now;
    Date.now = () => realNow() + 200 * DAY;
    try {
      const later = makeLease({ serial: 42, given: today + 200, until: today + 214 });
      const stale = await ask('/api/data/layer', { json: { layer: LAYER, query: { kind: 'count', where: '1=1' } }, lease: later });
      check('a copy past its age is declined, saying how old', stale.status === 404 && /days old/.test(stale.data?.declined), stale.data);
      forgetLendable();
      const listing = await ask('/api/data', { lease: later });
      check('…and is not listed', listing.status === 200 && !listing.data.layers.some((l: any) => l.url === LAYER), listing.data?.layers);
    } finally { Date.now = realNow; forgetLendable(); }

    process.env.MIRROR = 'off';
    const off = await layerAsk({ kind: 'count', where: '1=1' });
    check('with no copies kept (MIRROR off), every layer is declined', off.status === 404 && /keeps no copies/.test(off.data?.declined), off.data);
    process.env.MIRROR = 'read';
    check('the layer\'s own service was never asked by /api/data, declines included', serviceAsked === askedWhileCopying, { serviceAsked, askedWhileCopying });
  }

  // ---- the Overpass -----------------------------------------------------------------
  {
    const q = (box = '-33.9,151.0,-33.88,151.02', head = '[out:json][timeout:900];') => `data=${encodeURIComponent(`${head}\nnode["natural"="tree"](${box});\nout;`)}`;
    const none = await ask('/api/data/overpass', { form: q() });
    check('no Overpass of its own: 503', none.status === 503 && /no Overpass/.test(none.data?.error), none);

    process.env.OVERPASS_LOCAL = `${overpassServer.url}/api/interpreter`;
    process.env.OVERPASS_LOCAL_BBOX = '-34.2,150.5,-33.5,151.4';
    const ok = await ask('/api/data/overpass', { form: q() });
    check('a query inside the extract is answered, verbatim', ok.status === 200 && ok.text === overpassAnswer.body, ok);
    check('…its timeout brought down to 180 s', /\[timeout:180\]/.test(overpassSaw) && !/900/.test(overpassSaw), overpassSaw);
    const outside = await ask('/api/data/overpass', { form: q('-37.9,144.9,-37.8,145.0') });
    check('a box outside the extract is declined', outside.status === 404 && /outside the extract/.test(outside.data?.declined), outside.data);
    const wide = await ask('/api/data/overpass', { form: q('-34.1,150.6,-33.6,151.3') });
    check('a box wider than lent is declined', wide.status === 404 && /degrees across/.test(wide.data?.declined), wide.data);
    const nobox = await ask('/api/data/overpass', { form: `data=${encodeURIComponent('[out:json];node(1);out;')}` });
    check('a query naming no box is declined', nobox.status === 404 && /names no box/.test(nobox.data?.declined), nobox.data);
    const xml = await ask('/api/data/overpass', { form: q(undefined, '[timeout:25];') });
    check('a query not asking for JSON is a bad request', xml.status === 400, xml);
    const empty = await ask('/api/data/overpass', { form: 'other=1' });
    check('no data= is a bad request', empty.status === 400, empty);

    overpassAnswer = { status: 200, body: '{"elements":[],"remark":"runtime error: Query timed out in \\"query\\" at line 2 after 26 seconds."}' };
    const gaveUp = await ask('/api/data/overpass', { form: q() });
    check('an answer the Overpass gave up on is declined, never lent', gaveUp.status === 404 && /gave up/.test(gaveUp.data?.declined), gaveUp.data);
    overpassAnswer = { status: 504, body: '<html>busy</html>' };
    const busy = await ask('/api/data/overpass', { form: q() });
    check('an Overpass that fails is 503', busy.status === 503, busy);
    overpassAnswer = { status: 400, body: '<p>parse error: line 2</p>' };
    const unreadable = await ask('/api/data/overpass', { form: q() });
    check('a query the Overpass cannot read is a bad request, said', unreadable.status === 400 && /parse error/.test(unreadable.data?.error), unreadable.data);
    delete process.env.OVERPASS_LOCAL_BBOX;
    overpassAnswer = { status: 200, body: '{"elements":[]}' };
    const unknown = await ask('/api/data/overpass', { form: q() });
    check('with the extract unknown, an empty answer is declined', unknown.status === 404 && /not known/.test(unknown.data?.declined), unknown.data);
    overpassAnswer = { status: 200, body: '{"elements":[{"type":"node","id":2,"lat":-33.89,"lon":151.01}]}' };
    const full = await ask('/api/data/overpass', { form: q() });
    check('…and one with something in it is lent', full.status === 200 && full.data?.elements?.length === 1, full.data);
    process.env.OVERPASS_LOCAL_BBOX = '-34.2,150.5,-33.5,151.4';
  }

  // ---- the Valhalla -----------------------------------------------------------------
  {
    const iso = (r: object) => `/api/data/isochrone?json=${encodeURIComponent(JSON.stringify(r))}`;
    const walk = { locations: [{ lat: -33.89, lon: 151.01 }], costing: 'pedestrian', contours: [{ time: 5 }, { time: 10 }], polygons: true };
    const none = await ask(iso(walk));
    check('no Valhalla of its own: 503', none.status === 503 && /no Valhalla/.test(none.data?.error), none);
    process.env.VALHALLA_LOCAL = valhallaServer.url;
    const ok = await ask(iso({ ...walk, junk: 'dropped', id: 'x' }));
    check('a walk inside the box is answered, verbatim', ok.status === 200 && ok.data?.features?.[0]?.properties?.contour === 10, ok);
    check('…and Valhalla is asked only what is lent', JSON.stringify(valhallaSaw) === JSON.stringify({ locations: [{ lat: -33.89, lon: 151.01 }], costing: 'pedestrian', contours: [{ time: 5 }, { time: 10 }], polygons: true }), valhallaSaw);
    const melbourne = await ask(iso({ ...walk, locations: [{ lat: -37.81, lon: 144.96 }] }));
    check('a place outside its box is declined', melbourne.status === 404 && /outside/.test(melbourne.data?.declined), melbourne.data);
    valhallaScrap = true;
    const scrap = await ask(iso(walk));
    check('a catchment too small to be one is declined', scrap.status === 404 && /too small/.test(scrap.data?.declined), scrap.data);
    valhallaScrap = false;
    for (const [name, r] of [
      ['a costing it does not lend', { ...walk, costing: 'truck' }],
      ['five contours', { ...walk, contours: [1, 2, 3, 4, 5].map((time) => ({ time })) }],
      ['an hour and a half', { ...walk, contours: [{ time: 90 }] }],
      ['two places', { ...walk, locations: [walk.locations[0], walk.locations[0]] }],
    ] as const) {
      const r2 = await ask(iso(r));
      check(`an isochrone with ${name} is a bad request`, r2.status === 400, r2);
    }
    const noJson = await ask('/api/data/isochrone');
    check('an isochrone with no json is a bad request', noJson.status === 400, noJson);
    const listing = await ask('/api/data');
    check('GET /api/data now says there is an Overpass and a Valhalla', listing.data?.overpass === true && listing.data?.isochrones === true, listing.data);
  }

  // ---- the buildings ----------------------------------------------------------------
  {
    const box = 'west=151.0&south=-33.9&east=151.02&north=-33.88';
    const none = await ask(`/api/data/buildings?${box}`);
    check("no copy of Overture's buildings: declined", none.status === 404 && /no copy/.test(none.data?.declined), none.data);
    const wide = await ask('/api/data/buildings?west=151&south=-34&east=151.2&north=-33.8');
    check('a box wider than lent is declined', wide.status === 404 && /degrees across/.test(wide.data?.declined), wide.data);
    for (const q of ['west=151', 'west=151.02&south=-33.9&east=151.0&north=-33.88', 'west=a&south=b&east=c&north=d']) {
      const r = await ask(`/api/data/buildings?${q}`);
      check(`buildings asked with ${q} is a bad request`, r.status === 400, r);
    }
    const ov = join(dir, 'overture');
    mkdirSync(ov, { recursive: true });
    writeFileSync(join(ov, 'buildings-2026-11-18.0.parquet'), 'not parquet');
    writeFileSync(join(ov, 'buildings.json'), JSON.stringify({ release: '2026-11-18.0', file: 'buildings-2026-11-18.0.parquet', box: [150.5, -34.2, 151.4, -33.5] }));
    const listing = await ask('/api/data');
    check('GET /api/data names the release copied', listing.data?.buildings?.release === '2026-11-18.0', listing.data);
    const outside = await ask('/api/data/buildings?west=144.9&south=-37.9&east=144.95&north=-37.85');
    check('a box outside the copy is declined, and no reader started', outside.status === 404 && /does not cover/.test(outside.data?.declined), outside.data);
    // No reader here can read it (no python3, no duckdb, or not parquet): never an answer, and never the bucket.
    const unread = await ask(`/api/data/buildings?${box}`);
    check('a copy that cannot be read is no answer: 503, or declined', unread.status === 503 || unread.status === 404, unread);
  }

  // ---- how much a licence may ask --------------------------------------------------
  {
    resetDataLimits();
    process.env.LORIINI_DATA_PER_TEN_MINUTES = '3';
    const other = makeLease({ serial: 77, given: today, until: today + 14 });
    const codes: number[] = [];
    let last: Awaited<ReturnType<typeof ask>> | null = null;
    for (let i = 0; i < 4; i++) { last = await ask('/api/data', { lease: other }); codes.push(last.status); }
    check('a licence past its count is told 429, with how long to wait', codes.join() === '200,200,200,429' && Number(last?.retryAfter) > 0 && Number(last?.retryAfter) <= 600, { codes, retry: last?.retryAfter });
    const mine = await ask('/api/data');
    check('…and another licence is not', mine.status === 200, mine);
    delete process.env.LORIINI_DATA_PER_TEN_MINUTES;

    resetDataLimits();
    process.env.LORIINI_DATA_IN_FLIGHT = '1';
    overpassAnswer = { status: 200, body: '{"elements":[{"type":"node","id":3,"lat":-33.89,"lon":151.01}]}', delayMs: 400 };
    const form = `data=${encodeURIComponent('[out:json];node(-33.9,151.0,-33.88,151.02);out;')}`;
    const both = await Promise.all([ask('/api/data/overpass', { form }), new Promise((r) => setTimeout(r, 100)).then(() => ask('/api/data/overpass', { form }))]);
    check('two at once past the limit: the second is told 429, to wait a second', both[0].status === 200 && both[1].status === 429 && both[1].retryAfter === '1', both.map((b) => [b.status, b.retryAfter]));
    const after = await ask('/api/data/overpass', { form });
    check('…and may ask again once the first is answered', after.status === 200, after);
    delete process.env.LORIINI_DATA_IN_FLIGHT;
    resetDataLimits();
  }

  // ---- what is logged ---------------------------------------------------------------
  {
    const lines = logged.filter((l) => l.startsWith('loriini data:'));
    check('each request is logged by its licence number and endpoint', lines.some((l) => /licence 0042 POST \/api\/data\/layer 200 in \d+ ms/.test(l)), lines.slice(0, 5));
    check('…a decline with its reason', lines.some((l) => /404 in \d+ ms \(there is no copy of this layer here\)/.test(l)), lines.slice(0, 5));
    check('…and nothing that names the computer', !lines.some((l) => /000102030405/.test(l)));
  }
} finally {
  console.log = realLog;
  console.error = realError;
  globalThis.fetch = realFetch;
  for (const s of [app, overpassServer, valhallaServer]) s.server.close();
  forgetCopies();       // a copy is held open; Windows will not remove an open file
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* the OS's to clear */ }
}

if (failures.length) {
  console.error(`loriini-data: ${failures.length} failed`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('loriini-data: Loriini reads the copies, with a lease, within its limits');
