/* The local copies of the map layers (src/mirror/): a layer copied page by
 * page from a service, kept in a file, and asked the five questions the app
 * asks of the service itself, with the same answers. The service is stood in
 * for; no network.
 *
 *   npx tsx test/mirror.mts
 */

import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
process.env.MIRROR_DIR = dir;
process.env.SITE_CACHE_DIR = join(dir, 'cache');     // the kept answers, away from out/.cache
delete process.env.MIRROR;
delete process.env.UPSTREAM_DOWN;

const { decodeGeometry, encodeGeometry, generalise, holdsPoint, toFeatureGeometry, touchesBox } = await import('../src/mirror/geom.js');
const { translateWhere, Unsupported, wordsOf } = await import('../src/mirror/where.js');
const { copyLayer } = await import('../src/mirror/harvest.js');
const { copyMeta, forgetCopies, layerFile, sqliteHere } = await import('../src/mirror/store.js');
const { answerLocally, forbidScans } = await import('../src/mirror/read.js');
const { difference, seenLayers } = await import('../src/mirror/gate.js');
const { inRefreshWindow, maxAgeDays, refreshDays } = await import('../src/mirror/schedule.js');
const { countByExtent, countWhere, queryByExtent, queryByGeometry, queryByPoint, queryWhere } = await import('../src/lib/arcgis.js');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)?.slice(0, 400)}` : ''}`); };

check('this Node has a SQLite with R*Tree', sqliteHere() !== null);

// ---- shapes -----------------------------------------------------------------

{
  const square = { rings: [[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] };
  const e = encodeGeometry(square)!;
  const d = decodeGeometry(e.blob);
  check('a polygon comes back as it went in', JSON.stringify(toFeatureGeometry(d)) === JSON.stringify({ type: 'Polygon', coordinates: square.rings }), toFeatureGeometry(d));
  check('its box is its extent', e.box.minx <= 0 && e.box.maxx >= 10 && e.box.miny <= 0 && e.box.maxy >= 10, e.box);
  check('a point in the polygon is held', holdsPoint(d, 2, 2));
  check('a point in its hole is not', !holdsPoint(d, 5, 5));
  check('a point outside is not', !holdsPoint(d, 12, 2));
  check('a box wholly inside the polygon touches it', touchesBox(d, { minx: 1, miny: 1, maxx: 2, maxy: 2 }));
  check('a box wholly inside its hole does not', !touchesBox(d, { minx: 4.5, miny: 4.5, maxx: 5.5, maxy: 5.5 }));
  check('a box that only crosses an edge touches it', touchesBox(d, { minx: 9, miny: 9, maxx: 20, maxy: 20 }));
  check('a box off to one side does not', !touchesBox(d, { minx: 11, miny: 0, maxx: 12, maxy: 10 }));

  const line = decodeGeometry(encodeGeometry({ paths: [[[0, 0], [10, 10]]] })!.blob);
  check('a line crossing a box touches it', touchesBox(line, { minx: 4, miny: 4, maxx: 6, maxy: 6 }));
  check('a line whose box overlaps but which misses does not', !touchesBox(line, { minx: 7, miny: 1, maxx: 9, maxy: 3 }));
  check('a line comes back as paths', JSON.stringify(toFeatureGeometry(line)) === JSON.stringify({ type: 'MultiLineString', coordinates: [[[0, 0], [10, 10]]] }));

  const pt = decodeGeometry(encodeGeometry({ x: 3, y: 4 })!.blob);
  check('a point comes back as a point', JSON.stringify(toFeatureGeometry(pt)) === JSON.stringify({ type: 'Point', coordinates: [3, 4] }));
  check('a feature with no shape encodes to nothing', encodeGeometry(null as any) === null && encodeGeometry({} as any) === null);

  const wiggle = decodeGeometry(encodeGeometry({ paths: [[[0, 0], [1, 0.001], [2, -0.001], [3, 0.001], [4, 0]]] })!.blob);
  const straight = toFeatureGeometry(generalise(wiggle, 0.01)) as any;
  check('generalising drops what is within the tolerance', straight.coordinates[0].length === 2, straight);
  const ring = decodeGeometry(encodeGeometry({ rings: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]] })!.blob);
  const kept = toFeatureGeometry(generalise(ring, 5)) as any;
  check('and never takes a ring below a closed triangle', kept.coordinates[0].length >= 4 && JSON.stringify(kept.coordinates[0][0]) === JSON.stringify(kept.coordinates[0].at(-1)), kept);
}

// ---- clauses ----------------------------------------------------------------

{
  const fields = [{ name: 'OBJECTID', type: 'esriFieldTypeOID' }, { name: 'NAME', type: 'esriFieldTypeString' }, { name: 'ZONE', type: 'esriFieldTypeString' }, { name: 'AREA', type: 'esriFieldTypeDouble' }, { name: 'EDITED', type: 'esriFieldTypeDate' }];
  const t = (w: string, ci = false) => translateWhere(w, fields, ci);
  const refuses = (w: string) => { try { t(w); return false; } catch (e) { return e instanceof Unsupported; } };

  const a = t("zone IN ('R2','R3') AND area >= 450.5");
  check('fields are found whatever their case, values are bound', a.sql.includes('"ZONE"') && a.sql.includes('"AREA"') && !a.sql.includes('R2') && JSON.stringify(a.params) === JSON.stringify(['R2', 'R3', 450.5]), a);
  check('and the clause says which fields it names', a.fields.sort().join() === 'AREA,ZONE' && a.text === true, a);
  check("a quote doubled inside a value is one quote", t("NAME = 'O''Brien'").params[0] === "O'Brien");
  check('IS NOT NULL and OR are read', /IS NOT NULL/.test(t('NAME IS NOT NULL OR AREA IS NULL').sql));
  check('a number compared is not text', t('AREA < 5 AND OBJECTID <> 3').text === false);
  check('a service that ignores case gets a collation that does', /COLLATE NOCASE/.test(t("NAME = 'x'", true).sql) && !/COLLATE/.test(t("NAME = 'x'", false).sql));
  check('an unknown field is refused', refuses("NOPE = 1"));
  check('a date field is refused', refuses("EDITED > 5"));
  check('a function it does not know is refused', refuses("SUBSTRING(NAME,1,2) = 'ab'"));
  check('a second statement is refused', refuses("1=1; DROP TABLE f"));
  check('a subquery is refused', refuses("OBJECTID IN (SELECT 1)"));
  check('a comment is refused', refuses("NAME = 'a' -- x"));
  check('the words of a clause are its fields, not its values', wordsOf("zone IN ('R2') AND area > 3").map((w) => w.toLowerCase()).sort().join() === 'area,zone', wordsOf("zone IN ('R2') AND area > 3"));
}

// ---- a service to copy ---------------------------------------------------------
//
// 900 squares of a thousandth of a degree, two thousandths apart, in a 30 by
// 30 grid from 151, -33.9. The field list says `objectid`; the attributes
// come keyed OBJECTID, as one real service's do.

const LAYER = 'https://example.test/arcgis/rest/services/Lots/FeatureServer/3';
const R = 6378137;
const toLon = (x: number) => (x / R) * 180 / Math.PI;
const toLat = (y: number) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI;
const toMerc = (lon: number, lat: number) => ({ x: R * lon * Math.PI / 180, y: R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) });

interface Lot { id: number; name: string; zone: string; area: number; x: number; y: number }
const lots: Lot[] = [];
for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) {
  const id = lots.length + 1;
  lots.push({ id, name: `Lot ${i}/${j}`, zone: ['R2', 'R3', 'B4'][id % 3], area: 400 + id, x: 151 + i * 0.002, y: -33.9 + j * 0.002 });
}
const S = 0.001;
const ringOf = (l: Lot) => [[[l.x, l.y], [l.x, l.y + S], [l.x + S, l.y + S], [l.x + S, l.y], [l.x, l.y]]];
let areaBump = 0;           // added to every area: a layer edited at its source since it was copied
const attrs = (l: Lot) => ({ OBJECTID: l.id, NAME: l.name, ZONE: l.zone, AREA: l.area + areaBump, EDITED: 1700000000000 + l.id });

let caseBlind = true;       // how the stand-in compares text
let requests = 0;
let failNext = 0;           // answer this many requests with a 502 first
let dropPages = false;      // a service that hands back short pages and says nothing

function matches(l: Lot, where: string): boolean {
  const w = where.trim();
  if (!w || w === '1=1') return true;
  let m: RegExpMatchArray | null;
  const same = (a: string, b: string) => (caseBlind ? a.toLowerCase() === b.toLowerCase() : a === b);
  if ((m = w.match(/^objectid > (\d+)$/i))) return l.id > Number(m[1]);
  if ((m = w.match(/^(NAME|ZONE) (=|LIKE) '(.*)'$/i))) return same(String((l as any)[m[1].toLowerCase()]), m[3]);
  if ((m = w.match(/^ZONE IN \((.*)\)$/i))) return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).some((z) => same(l.zone, z));
  if ((m = w.match(/^AREA >= (\d+)$/i))) return l.area >= Number(m[1]);
  throw new Error(`the stand-in service does not read: ${w}`);
}

function inPlace(l: Lot, p: URLSearchParams): boolean {
  const g = p.get('geometry');
  if (!g) return true;
  const geo = JSON.parse(g);
  const sr = p.get('inSR') ?? String(geo.spatialReference?.wkid ?? 4326);
  const lon = (x: number) => (sr === '3857' ? toLon(x) : x), lat = (y: number) => (sr === '3857' ? toLat(y) : y);
  const hit = (x: number, y: number) => x >= l.x && x <= l.x + S && y >= l.y && y <= l.y + S;
  if (geo.points) return geo.points.some((pt: number[]) => hit(lon(pt[0]), lat(pt[1])));
  if (geo.x !== undefined) return hit(lon(geo.x), lat(geo.y));
  return lon(geo.xmax) >= l.x && lon(geo.xmin) <= l.x + S && lat(geo.ymax) >= l.y && lat(geo.ymin) <= l.y + S;
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  requests++;
  const url = String(input);
  const body = typeof init?.body === 'string' ? init.body : '';
  const p = new URLSearchParams(body || url.split('?')[1] || '');
  const reply = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (failNext > 0) { failNext--; return reply({}, 502); }
  if (!url.split('?')[0].endsWith('/query')) {
    return reply({
      name: 'Lots', geometryType: 'esriGeometryPolygon', objectIdField: 'objectid', maxRecordCount: 250, capabilities: 'Query',
      fields: [{ name: 'objectid', type: 'esriFieldTypeOID' }, { name: 'NAME', type: 'esriFieldTypeString' }, { name: 'ZONE', type: 'esriFieldTypeString' },
        { name: 'AREA', type: 'esriFieldTypeDouble' }, { name: 'EDITED', type: 'esriFieldTypeDate' }, { name: 'SHAPE', type: 'esriFieldTypeGeometry' }],
    });
  }
  let found = lots.filter((l) => matches(l, p.get('where') ?? '1=1') && inPlace(l, p));
  if (p.get('returnCountOnly') === 'true') return reply({ count: found.length });
  const offset = Number(p.get('resultOffset') ?? 0);
  const size = Math.min(250, Number(p.get('resultRecordCount') ?? 250));
  const page = found.slice(offset, offset + (dropPages ? Math.min(size, 100) : size));
  const want = (p.get('outFields') ?? '*').split(',').map((s) => s.trim().toLowerCase());
  const tolerance = Number(p.get('maxAllowableOffset') ?? 0);
  return reply({
    exceededTransferLimit: !dropPages && offset + page.length < found.length,
    features: page.map((l) => {
      const a = attrs(l) as Record<string, unknown>;
      return {
        attributes: want.includes('*') ? a : Object.fromEntries(Object.entries(a).filter(([k]) => want.includes(k.toLowerCase()))),
        // a square has nothing to lose to generalising, which is what lets the two answers be compared whole
        geometry: p.get('returnGeometry') === 'false' ? undefined : tolerance >= 0 ? { rings: ringOf(l) } : null,
      };
    }),
  });
}) as typeof fetch;

// ---- the copy -----------------------------------------------------------------

// stopped part way, then picked up
let pagesSeen = 0;
const part = await copyLayer(LAYER, { pauseMs: 0, shouldStop: () => pagesSeen++ >= 2 });
check('a copy asked to stop stops, and says how far it got', part.status === 'stopped' && part.count === 500, part);
check('and nothing is called a copy yet', answerLocally(LAYER, { kind: 'count', where: '1=1' }) === null && !existsSync(layerFile(LAYER)));

failNext = 1;   // a bad moment at the service: asked again, in smaller pages
const before = requests;
const done = await copyLayer(LAYER, { pauseMs: 0, indexFields: ['zone', 'name'] });
check('picked up, it finishes with every feature', done.status === 'done' && done.count === 900, done);
check('without asking again for what it had', requests - before < 14, requests - before);
const meta = copyMeta(LAYER)!;
check('the copy knows the layer', meta.count === 900 && meta.oidField === 'objectid' && meta.geometryType === 'esriGeometryPolygon' && meta.region === null && Boolean(meta.completedAt), meta);
check('and that the service compares text without regard to case', meta.ci === true, meta.ci);
check('and how the service spells its attributes', meta.keys?.objectid === 'OBJECTID', meta.keys);

// ---- the same questions, the same answers ----------------------------------------

const centre = toMerc(151.0305, -33.8695);       // inside the square at i=15, j=15
const around = (h: number) => ({ xmin: centre.x - h, ymin: centre.y - h, xmax: centre.x + h, ymax: centre.y + h });
const sameAs = async (name: string, live: () => Promise<any>, local: any, generalised = false) => {
  const fromService = await live();
  check(`${name}: the copy answers`, local !== null);
  if (local === null) return;
  check(`${name}: as the service does`, difference(fromService, local, generalised) === '', difference(fromService, local, generalised));
  check(`${name}: and it is not an empty answer`, typeof fromService === 'number' ? fromService > 0 : fromService.features.length > 0);
};

await sameAs('a rectangle', () => queryByExtent(LAYER, around(600)), answerLocally(LAYER, { kind: 'extent', extent: around(600), where: '1=1', outFields: '*' }));
await sameAs('a rectangle over more than a page', () => queryByExtent(LAYER, around(3000), 'NAME,ZONE'), answerLocally(LAYER, { kind: 'extent', extent: around(3000), where: '1=1', outFields: 'NAME,ZONE' }));
await sameAs('a rectangle with a clause', () => queryByExtent(LAYER, around(1500), 'name', "ZONE IN ('R2','b4')"), answerLocally(LAYER, { kind: 'extent', extent: around(1500), where: "ZONE IN ('R2','b4')", outFields: 'name' }));
await sameAs('a generalised rectangle', () => queryByExtent(LAYER, around(600), '*', '1=1', { maxAllowableOffset: '0.00001' }), answerLocally(LAYER, { kind: 'extent', extent: around(600), where: '1=1', outFields: '*', extra: { maxAllowableOffset: '0.00001' } }), true);
await sameAs('a point', () => queryByPoint(LAYER, centre, 'NAME'), answerLocally(LAYER, { kind: 'point', point: centre, outFields: 'NAME' }));
const pts = [[151.0005, -33.8995], [151.0305, -33.8695], [151.0015, -33.8995]];
await sameAs('several points', () => queryByGeometry(LAYER, { points: pts, spatialReference: { wkid: 4326 } }, 'esriGeometryMultipoint', 'NAME,AREA'), answerLocally(LAYER, { kind: 'multipoint', points: pts, outFields: 'NAME,AREA' }));
await sameAs('a clause alone', () => queryWhere(LAYER, "NAME = 'lot 3/4'", '*'), answerLocally(LAYER, { kind: 'where', where: "NAME = 'lot 3/4'", outFields: '*' }));
await sameAs('a clause that finds more than a page, cut where the service cuts it', () => queryWhere(LAYER, "ZONE = 'R2'", 'NAME'), answerLocally(LAYER, { kind: 'where', where: "ZONE = 'R2'", outFields: 'NAME' }));
await sameAs('a count', () => countWhere(LAYER, 'AREA >= 1000'), answerLocally(LAYER, { kind: 'count', where: 'AREA >= 1000' }));
await sameAs('a count in a rectangle', () => countByExtent(LAYER, around(1500)), answerLocally(LAYER, { kind: 'extentCount', extent: around(1500), where: '1=1' }));
await sameAs('a count in a rectangle with a clause', () => countByExtent(LAYER, around(3000), "ZONE = 'R2'"), answerLocally(LAYER, { kind: 'extentCount', extent: around(3000), where: "ZONE = 'R2'" }));
await sameAs('a point without its shape', () => queryByPoint(LAYER, centre, 'NAME', { noGeometry: true }), answerLocally(LAYER, { kind: 'point', point: centre, outFields: 'NAME', noGeometry: true }));

const one = answerLocally(LAYER, { kind: 'point', point: centre, outFields: '*' }) as any;
check('the attributes are keyed as the service keys them', one?.features.length === 1 && one.features[0].properties.OBJECTID === 466 && !('objectid' in one.features[0].properties), one?.features[0]?.properties);
check('a point between the squares finds nothing', (answerLocally(LAYER, { kind: 'point', point: toMerc(151.0315, -33.8695), outFields: '*' }) as any)?.features.length === 0);

// what the copy leaves to the service
check('a field the layer does not have is the service\'s to answer', answerLocally(LAYER, { kind: 'where', where: '1=1', outFields: 'NOPE' }) === null);
check('so is a clause it cannot read', answerLocally(LAYER, { kind: 'count', where: "UPPER(NAME) || 'x' = 'y'" }) === null);
check('so is a parameter it does not know', answerLocally(LAYER, { kind: 'extent', extent: around(600), where: '1=1', outFields: '*', extra: { returnCentroid: 'true' } }) === null);
check('so is a layer with no copy', answerLocally('https://example.test/arcgis/rest/services/Other/FeatureServer/0', { kind: 'count', where: '1=1' }) === null);

// ---- the setting ---------------------------------------------------------------

process.env.MIRROR = 'read';
let n = requests;
const fromCopy = await queryByExtent(LAYER, around(600));
check('with MIRROR=read a drawing is made from the copy, and the service is not asked', requests === n && fromCopy.features.length > 0, { asked: requests - n, n: fromCopy.features.length });
n = requests;
await queryWhere(LAYER, '1=1', 'NOPE').catch(() => null);
check('and what the copy cannot answer still goes to the service', requests > n);

process.env.MIRROR = 'verify';
n = requests;
const checked = await queryByPoint(LAYER, centre, 'NAME');
check('with MIRROR=verify the service is asked as ever', requests === n + 1 && checked.features.length === 1);
const verifyLines = existsSync(join(dir, 'verify.ndjson')) ? readFileSync(join(dir, 'verify.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
check('and the copy\'s answer is held against it', verifyLines.length === 1 && verifyLines[0].same === true && verifyLines[0].kind === 'point', verifyLines);

process.env.MIRROR = 'copy';
n = requests;
const OTHER = 'https://example.test/arcgis/rest/services/Other/FeatureServer/0';
await queryByExtent(OTHER, around(600), '*', "ZONE IN ('R2')");
const seen = seenLayers();
check('with MIRROR=copy the service answers, and the layer is noted for copying', requests > n && seen.has(OTHER) && seen.has(LAYER), [...seen.keys()]);
check('with the field it was searched on', seen.get(OTHER)?.has('zone') === true, [...(seen.get(OTHER) ?? [])]);

delete process.env.MIRROR;
n = requests;
await queryByExtent(LAYER, around(600));
check('with MIRROR unset nothing here is in the way', requests === n + 1);

// ---- a service that compares text with regard to case ------------------------------

caseBlind = false;
rmSync(layerFile(LAYER));
await copyLayer(LAYER, { pauseMs: 0 });
check('a service that minds case is copied as one that does', copyMeta(LAYER)?.ci === false, copyMeta(LAYER)?.ci);
forgetCopies();   // a copy is kept open for a minute; this one was replaced under it
check('and its copy then minds case too', answerLocally(LAYER, { kind: 'count', where: "ZONE = 'r2'" }) === 0 && answerLocally(LAYER, { kind: 'count', where: "ZONE = 'R2'" }) === 300,
  [answerLocally(LAYER, { kind: 'count', where: "ZONE = 'r2'" }), answerLocally(LAYER, { kind: 'count', where: "ZONE = 'R2'" })]);
check('in LIKE as in =', answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'lot 3/%'" }) === 0 && answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'Lot 3/%'" }) === 30,
  [answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'lot 3/%'" }), answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'Lot 3/%'" })]);

// ---- a copy of one box ------------------------------------------------------------

const BOXED = 'https://example.test/arcgis/rest/services/Boxed/FeatureServer/3';
const box = { minx: 151.0195, miny: -33.8805, maxx: 151.0405, maxy: -33.8595 };
const boxed = await copyLayer(BOXED, { pauseMs: 0, region: box });
check('a copy of one box holds what touches the box', boxed.status === 'done' && boxed.count === 121, boxed);
check('it answers inside the box', (answerLocally(BOXED, { kind: 'extent', extent: around(300), where: '1=1', outFields: 'NAME' }) as any)?.features.length > 0);
check('and not outside it', answerLocally(BOXED, { kind: 'extent', extent: around(5000), where: '1=1', outFields: 'NAME' }) === null);
check('nor a clause without a place, which only a whole copy can', answerLocally(BOXED, { kind: 'count', where: '1=1' }) === null && answerLocally(BOXED, { kind: 'where', where: '1=1', outFields: '*' }) === null);

// ---- a service that drops pages ------------------------------------------------------

const SHORT = 'https://example.test/arcgis/rest/services/Short/FeatureServer/3';
dropPages = true;
// the stand-in pages by offset for the app and by object id for the copier, so short pages cost the copier nothing:
const short = await copyLayer(SHORT, { pauseMs: 0 });
check('short pages are followed by object id to the end', short.status === 'done' && short.count === 900, short);
dropPages = false;

// ---- the web server's own process ---------------------------------------------------------

rmSync(layerFile(LAYER));
await copyLayer(LAYER, { pauseMs: 0, indexFields: ['name'] });
forgetCopies();
check('a clause no index serves is read off the whole table', answerLocally(LAYER, { kind: 'count', where: "NAME LIKE '%/7'" }) === 30, answerLocally(LAYER, { kind: 'count', where: "NAME LIKE '%/7'" }));
forbidScans(100);
check('but not where that is forbidden, on a copy of any size', answerLocally(LAYER, { kind: 'count', where: "NAME LIKE '%/7'" }) === null && answerLocally(LAYER, { kind: 'where', where: "NAME LIKE '%/7'", outFields: 'NAME' }) === null);
check('a clause its index serves is still answered', answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'Lot 7/%'" }) === 30 && answerLocally(LAYER, { kind: 'count', where: "NAME = 'Lot 7/7'" }) === 1,
  [answerLocally(LAYER, { kind: 'count', where: "NAME LIKE 'Lot 7/%'" }), answerLocally(LAYER, { kind: 'count', where: "NAME = 'Lot 7/7'" })]);
check('and so is a place, which the spatial index serves', (answerLocally(LAYER, { kind: 'extent', extent: around(600), where: "NAME LIKE '%5'", outFields: 'NAME' }) as any)?.features.length > 0);
forbidScans(Infinity);

// ---- when ----------------------------------------------------------------------------

const ZONES = 'https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/2';
const CONTOURS = 'https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Elevation_and_Depth_Theme/FeatureServer/2';
check('planning layers are fetched again weekly, the contours half-yearly, the rest monthly',
  refreshDays(ZONES) === 7 && refreshDays(CONTOURS) === 180
  && refreshDays('https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8') === 30);
check('a copy is drawn from until it has missed a refresh, and for two months at least', maxAgeDays(ZONES) === 60 && maxAgeDays(CONTOURS) === 360);
check('refreshes wait for the Sydney night', inRefreshWindow(new Date('2026-07-01T12:00:00Z')) && !inRefreshWindow(new Date('2026-07-01T02:00:00Z')));

// ---- what a drawing made from a copy says ---------------------------------------------
//
// With MIRROR=read the run's ledger (src/lib/provenance.ts) is told whatever
// answered: a copy within its shelf life is 'local-verified', said nowhere as
// an outage; an older one standing in for a service that failed is
// 'local-fallback', a copy, said in a LOCAL line with its date; a query the
// service refused is not covered over by any copy.
{
  const { runWithLedger, current } = await import('../src/lib/provenance.js');
  const said: string[] = [];
  const log = (m: string) => said.push(m);
  const source = { sourceId: 'lots', label: 'Lots' };
  process.env.MIRROR = 'read';

  const fresh = await runWithLedger(async () => { await queryByExtent(LAYER, around(600), '*', '1=1', {}, { source }); return current(); }, { log });
  check('a copy within its shelf life is in the ledger as the server\'s copy, not as live',
    fresh.length === 1 && fresh[0].sourceId === 'lots' && fresh[0].origin === 'local-verified' && fresh[0].asOf === new Date(copyMeta(LAYER)!.completedAt!).toISOString(), fresh);
  check('and is said as no outage', said.length === 0, said);

  // the copy grown old, and the service failing
  const realNow = Date.now;
  Date.now = () => realNow() + 400 * 86_400_000;
  try {
    failNext = 1;
    const old = await runWithLedger(async () => {
      const fc = await queryByExtent(LAYER, around(600), '*', '1=1', {}, { source, attempts: 1 });
      return { n: fc.features.length, ledger: current() };
    }, { log });
    check('an old copy stands in when the service fails', old.n > 0, old);
    check('and is in the ledger as a copy, with the day it was made',
      old.ledger.length === 1 && old.ledger[0].origin === 'local-fallback' && old.ledger[0].asOf === new Date(copyMeta(LAYER)!.completedAt!).toISOString() && /HTTP 502/.test(old.ledger[0].reason ?? ''), old.ledger);
    check('and said in a LOCAL line', said.some((l) => /LOCAL Lots: from the server's copy of/.test(l)), said);

    // a refused query: a fault in the query, which no copy hides
    const before = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { code: 400, message: 'Invalid query' } }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    let threw = false;
    const refused = await runWithLedger(async () => {
      try { await queryByExtent(LAYER, around(600), '*', '1=1', {}, { source, attempts: 1 }); } catch { threw = true; }
      return current();
    }, { log });
    globalThis.fetch = before;
    check('a query the service refused is not answered from an old copy', threw && !refused.some((e) => e.origin === 'local-fallback'), refused);
  } finally { Date.now = realNow; }
  delete process.env.MIRROR;
}

// ---- which copy stands in, and dated how ----------------------------------------------------
//
// Under MIRROR=read a copy is read first only while it is within both its own
// shelf life and its source's limit in the ledger (zoning 21 days); past either
// the service is asked, and should it fail the copy stands in as a copy, said
// with its date, and in red past the source's limit. When both the answer kept
// for the request and the copy could stand in, the newer does. A copy's date is
// the date of the copy that answered, though a refresh replaced it meanwhile.
// Under MIRROR=verify a kept answer standing in for the service is not the
// service's answer: it is counted as the service failing and is not held
// against the copy, and the drawing is made from it as before.
{
  const { runWithLedger, current, sheetNote } = await import('../src/lib/provenance.js');
  const { _testing } = await import('../src/lib/upstreams.js');
  _testing.reset();
  const DAY = 86_400_000;
  const run = async <T,>(fn: () => Promise<T>) => {
    const said: string[] = [];
    const r = await runWithLedger(async () => ({ value: await fn(), ledger: current() }), { log: (m) => said.push(m) });
    return { ...r, said };
  };
  /** A layer of its own, copied now. */
  const layer = async (name: string) => {
    const url = `https://example.test/arcgis/rest/services/${name}/FeatureServer/3`;
    await copyLayer(url, { pauseMs: 0 });
    forgetCopies();
    return url;
  };
  /** The copy of `url` as if completed `days` ago; its date. */
  const ageCopy = (url: string, days: number) => {
    const db = new (sqliteHere()!.DatabaseSync)(layerFile(url));
    const m = JSON.parse((db.prepare("SELECT v FROM meta WHERE k = 'layer'").get() as { v: string }).v);
    m.completedAt = Date.now() - days * DAY;
    db.prepare("UPDATE meta SET v = ? WHERE k = 'layer'").run(JSON.stringify(m));
    db.close();
    forgetCopies();
    return new Date(m.completedAt).toISOString();
  };
  /** Every answer kept so far, as if kept at `at`. */
  const keptOn = (at: number) => {
    const root = join(dir, 'cache', 'last-answer');
    for (const sub of readdirSync(root)) {
      if (sub.startsWith('.')) continue;
      for (const f of readdirSync(join(root, sub))) utimesSync(join(root, sub, f), new Date(at), new Date(at));
    }
  };
  const local = (label: string) => (l: string) => l.startsWith(`  LOCAL ${label}: from the server's copy of `);

  try {
    // past the source's limit, within its shelf life
    const ZONED = await layer('Zoned');
    const zoning = { sourceId: 'zoning', label: 'Zoning' };
    const zonedOn = ageCopy(ZONED, 30);
    process.env.MIRROR = 'read';
    let n = requests;
    failNext = 1;
    const failed = await run(() => queryByExtent(ZONED, around(600), '*', '1=1', {}, { source: zoning, attempts: 1 }));
    const asked = requests - n;
    failNext = 0;
    check('a copy past its source\'s limit (zoning, 21 days) is not read first, though within its shelf life: the service is asked', asked > 0, { asked, ledger: failed.ledger });
    check('…and when the service fails the copy stands in as a copy, with its date',
      failed.value.features.length > 0 && failed.ledger.length === 1 && failed.ledger[0].origin === 'local-fallback' && failed.ledger[0].asOf === zonedOn, failed.ledger);
    check('…said in a LOCAL line and a WARN, and in red on the sheet',
      failed.said.some(local('Zoning')) && failed.said.some((l) => /^ {2}WARN Zoning: OUT-OF-DATE COPY, kept \S+, older than 21 days$/.test(l))
      && /^OUT-OF-DATE COPY: ZONING KEPT .*, OLDER THAN 21 DAYS$/.test(sheetNote(failed.ledger).outOfDateLine ?? ''), { said: failed.said, red: sheetNote(failed.ledger).outOfDateLine });
    n = requests;
    const up = await run(() => queryByExtent(ZONED, around(700), '*', '1=1', {}, { source: zoning, attempts: 1 }));
    check('…and with the service up, the drawing is made from it, live', requests === n + 1 && up.ledger[0]?.origin === 'live' && up.said.length === 0, { asked: requests - n, ledger: up.ledger });
    delete process.env.MIRROR;

    // the newer of the kept answer and the copy
    const ADDRESSED = await layer('Addressed');
    const address = { sourceId: 'address', label: 'Address points' };     // 90 days in the ledger
    const asked7 = () => queryByExtent(ADDRESSED, around(600), '*', '1=1', {}, { source: address, attempts: 1 });
    const first = await run(asked7);                                      // live, and its answer kept
    const addressedOn = ageCopy(ADDRESSED, 61);                           // past its 60 days' shelf life, within the source's 90
    keptOn(Date.now() - 300 * DAY);
    process.env.MIRROR = 'read';
    failNext = 1;
    const newerCopy = await run(asked7);
    check('when the service fails, a copy newer than the answer kept for the request stands in, not the kept answer',
      first.ledger[0]?.origin === 'live' && newerCopy.ledger.length === 1 && newerCopy.ledger[0].origin === 'local-fallback' && newerCopy.ledger[0].asOf === addressedOn
      && newerCopy.value.features.length === first.value.features.length, newerCopy.ledger);
    check('…said with its date, and no WARN: it is within the source\'s limit', newerCopy.said.some(local('Address points')) && !newerCopy.said.some((l) => /WARN/.test(l)), newerCopy.said);
    keptOn(Date.now() - 10 * DAY);
    failNext = 1;
    const newerKept = await run(asked7);
    check('…and a kept answer newer than the copy stands in before it', newerKept.ledger[0]?.origin === 'last-answer' && newerKept.value.features.length === first.value.features.length, newerKept.ledger);
    failNext = 0;
    delete process.env.MIRROR;

    // MIRROR=verify, a kept answer standing in for the service
    const VERIFIED = await layer('Verified');
    const lotsSource = { sourceId: 'lots', label: 'Lots' };
    const asked5 = () => queryByExtent(VERIFIED, around(600), '*', '1=1', {}, { source: lotsSource, attempts: 1 });
    const lines = () => readFileSync(join(dir, 'verify.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.layer === VERIFIED);
    process.env.MIRROR = 'verify';
    const answered = await run(asked5);
    check('MIRROR=verify: the service answers and the copy is held against it', answered.ledger[0]?.origin === 'live' && lines().length === 1 && lines()[0].same === true, lines());
    keptOn(Date.now() - 300 * DAY);                                       // older than the copy, too
    failNext = 1;
    const stoodIn = await run(asked5);
    failNext = 0;
    const last = lines().at(-1);
    check('a kept answer standing in for the service is counted as the service failing, and not compared with the copy',
      lines().length === 2 && last?.liveFailed === true && last.n === -1, lines());
    check('…and the drawing is made from the kept answer, as before', stoodIn.ledger[0]?.origin === 'last-answer' && stoodIn.value.features.length === answered.value.features.length, stoodIn.ledger);
    delete process.env.MIRROR;

    // a refresh lands while the old copy is held open
    const REDONE = await layer('Redone');
    const cadastre = { sourceId: 'cadastre', label: 'Cadastre' };          // 45 days
    const redoneOn = ageCopy(REDONE, 400);
    process.env.MIRROR = 'read';
    failNext = 1;
    const held = await run(() => queryByExtent(REDONE, around(600), '*', '1=1', {}, { source: cadastre, attempts: 1 }));
    check('an old copy stands in, dated as it is', held.ledger[0]?.origin === 'local-fallback' && held.ledger[0].asOf === redoneOn, held.ledger);
    areaBump = 10_000;
    await copyLayer(REDONE, { pauseMs: 0 });                              // the copier's refresh, within the minute
    areaBump = 0;
    const refreshedOn = new Date(copyMeta(REDONE)!.completedAt!).toISOString();
    failNext = 1;
    const meanwhile = await run(() => queryByExtent(REDONE, around(700), '*', '1=1', {}, { source: cadastre, attempts: 1 }));
    failNext = 0;
    const areas = meanwhile.value.features.map((f: any) => f.properties.AREA as number);
    const answeredBy = !areas.length ? 'nothing' : areas.every((a) => a < 10_000) ? 'old' : areas.every((a) => a >= 10_000) ? 'new' : 'both';
    const datedAs = meanwhile.ledger[0]?.asOf === redoneOn ? 'old' : meanwhile.ledger[0]?.asOf === refreshedOn ? 'new' : meanwhile.ledger[0]?.asOf;
    check('a copy\'s date is that of the copy that answered, though a refresh replaced it meanwhile',
      meanwhile.ledger[0]?.origin === 'local-fallback' && (answeredBy === 'old' || answeredBy === 'new') && datedAs === answeredBy, { answeredBy, datedAs, ledger: meanwhile.ledger });
    check('…and an old copy that answered keeps its red note', answeredBy !== 'old' || sheetNote(meanwhile.ledger).anyOutOfDate, sheetNote(meanwhile.ledger).outOfDate);

    // and so a copy within its limits, read first
    const HELD = await layer('Held');
    const heldOn = ageCopy(HELD, 5);                                      // within its shelf life and the cadastre's 45 days
    const read = await run(() => queryByExtent(HELD, around(600), '*', '1=1', {}, { source: cadastre, attempts: 1 }));
    check('a copy within its limits is read first, dated as it is', read.ledger[0]?.origin === 'local-verified' && read.ledger[0].asOf === heldOn, read.ledger);
    areaBump = 10_000;
    await copyLayer(HELD, { pauseMs: 0 });                                // the copier's refresh, within the minute
    areaBump = 0;
    const heldNewOn = new Date(copyMeta(HELD)!.completedAt!).toISOString();
    const readAgain = await run(() => queryByExtent(HELD, around(700), '*', '1=1', {}, { source: cadastre, attempts: 1 }));
    const heldAreas = readAgain.value.features.map((f: any) => f.properties.AREA as number);
    const heldBy = !heldAreas.length ? 'nothing' : heldAreas.every((a) => a < 10_000) ? 'old' : heldAreas.every((a) => a >= 10_000) ? 'new' : 'both';
    const heldAs = readAgain.ledger[0]?.asOf === heldOn ? 'old' : readAgain.ledger[0]?.asOf === heldNewOn ? 'new' : readAgain.ledger[0]?.asOf;
    check('…and read first again after a refresh, its date is that of the copy that answered',
      readAgain.ledger[0]?.origin === 'local-verified' && (heldBy === 'old' || heldBy === 'new') && heldAs === heldBy, { answeredBy: heldBy, datedAs: heldAs, ledger: readAgain.ledger });
  } finally { failNext = 0; areaBump = 0; delete process.env.MIRROR; }
}

// ---- the copier beside the drawings' breaker ---------------------------------------------------
//
// The copier is background work. What it meets at a service is never told to
// the breaker the drawings share (src/lib/upstreams.ts): not a page too heavy,
// which it steps down from, not ArcGIS JSON saying the service is stopped,
// which is a failure to it and never an answer, and not an answer either. It
// still keeps off a service that breaker or UPSTREAM_DOWN calls down: it asks
// nothing there, and its copy stops where it is, to be picked up later.
{
  const { BREAKER, _testing, admit, summary } = await import('../src/lib/upstreams.js');
  const { liveCount } = await import('../src/mirror/harvest.js');
  const HEAVY = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/0';
  const PAGED = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/1';
  const drawing = () => queryWhere(HEAVY, '1=1', '*', undefined, { attempts: 1 }).then(() => 'answered', (e: Error) => e.message);
  const before = globalThis.fetch;
  let service: 'up' | 'not started' | '503' = 'up';
  let heavyOver = 20, pageMax = 1000, sent = 0;
  let onCount: ((where: string) => void) | null = null;
  let tooHeavy = 0, sendsWithin = 0;
  const offsets: string[] = [];
  const reply = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  const forty = Array.from({ length: 40 }, (_, i) => ({ attributes: { OBJECTID: i + 1, NAME: `Parcel ${i + 1}` }, geometry: { rings: [[[150 + i * 0.01, -33], [150 + i * 0.01, -32.99], [150.005 + i * 0.01, -32.99], [150 + i * 0.01, -33]]] } }));
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    sent++;
    const url = String(input);
    const p = new URLSearchParams((typeof init?.body === 'string' ? init.body : '') || url.split('?')[1] || '');
    if (service === 'not started') return reply({ error: { code: 500, message: 'Service Land/FeatureServer not started', details: [] } });
    if (service === '503') return new Response('', { status: 503 });
    if (!url.split('?')[0].endsWith('/query')) {
      return reply({ name: 'Land', geometryType: 'esriGeometryPolygon', objectIdField: 'OBJECTID', maxRecordCount: pageMax, capabilities: 'Query',
        fields: [{ name: 'OBJECTID', type: 'esriFieldTypeOID' }, { name: 'NAME', type: 'esriFieldTypeString' }] });
    }
    if (p.get('returnCountOnly') === 'true') { onCount?.(p.get('where') ?? ''); return reply({ count: 40 }); }
    const size = Number(p.get('resultRecordCount') ?? pageMax);
    if (size > heavyOver) return new Response('Error performing query operation', { status: 500 });     // a page too heavy for it
    const after = Number((p.get('where') ?? '').match(/>\s*(\d+)/)?.[1] ?? 0);
    const page = forty.filter((f) => f.attributes.OBJECTID > after).slice(0, size);
    // one feature it cannot send whole, as the planning service says so: in a 200
    const offset = p.get('maxAllowableOffset');
    if (offset) offsets.push(`${offset} x${size}`);
    if (page.some((f) => f.attributes.OBJECTID === tooHeavy) && (!offset || Number(offset) < sendsWithin)) {
      return reply({ error: { code: 500, message: 'Error performing query operation', details: [] } });
    }
    return reply({ features: page });
  }) as typeof fetch;

  try {
    _testing.reset();
    let t = Date.parse('2026-12-07T09:00:00Z');
    _testing.setClock(() => t);

    // pages too heavy: stepped down from, never counted
    const heavy = await copyLayer(HEAVY, { pauseMs: 0 }).catch((e: Error) => e);
    check('the copier steps down from pages too heavy for the service and finishes', !(heavy instanceof Error) && heavy.status === 'done' && heavy.count === 40, heavy instanceof Error ? heavy.message : heavy);
    check('…and its failed pages never open the drawings\' breaker', summary().open.length === 0 && (await admit(`${HEAVY}/query`)).live, summary().open);

    // ArcGIS JSON saying the service is stopped, to a copier that comes along once the breaker is half-open
    _testing.reset(); _testing.setClock(() => t);
    service = 'not started';
    for (let i = 0; i < 3; i++) await drawing();
    const opened = summary().open.length;
    t += BREAKER.openMs;                                                   // half-open: the next drawing's request is the probe
    const stopped = await liveCount(HEAVY).then((c) => c, (e: Error) => e);
    check('"service not started" in a 200 is a failure to the copier', opened === 1 && stopped instanceof Error && /not started/.test(stopped.message), String(stopped));
    check('…and the breaker is not told: still open, its probe left for a drawing', summary().open.length === 1 && (await admit(`${HEAVY}/query`)).probe === true, summary().open);

    // an answer the copier had does not start the drawings' count again
    _testing.reset(); _testing.setClock(() => t);
    service = '503';
    await drawing(); await drawing();
    service = 'up';
    const counted = await liveCount(HEAVY).catch((e: Error) => e);
    service = '503';
    await drawing();
    check('two drawings failing, the copier answered, a third drawing failing: the breaker opens', counted === 40 && summary().open.length === 1, { counted: String(counted), open: summary().open });

    // a service called down is not asked, and the copy stops to be picked up later
    _testing.reset(); _testing.setClock(() => t);
    for (let i = 0; i < 3; i++) await drawing();
    service = 'up';
    sent = 0;
    const whileOpen = await copyLayer(HEAVY, { pauseMs: 0 }).catch((e: Error) => e);
    check('with the breaker open the copier asks nothing, and stops', sent === 0 && !(whileOpen instanceof Error) && whileOpen.status === 'down' && /breaker open/.test(whileOpen.reason),
      { sent, result: whileOpen instanceof Error ? whileOpen.message : whileOpen });
    _testing.reset(); _testing.setClock(() => t);
    process.env.UPSTREAM_DOWN = 'heavy.example.test';
    sent = 0;
    const forced = await copyLayer(HEAVY, { pauseMs: 0 }).catch((e: Error) => e);
    check('…and with UPSTREAM_DOWN naming its host', sent === 0 && !(forced instanceof Error) && forced.status === 'down' && forced.reason === 'UPSTREAM_DOWN', forced instanceof Error ? forced.message : forced);
    delete process.env.UPSTREAM_DOWN;

    // called down part way: the copy stops where it got to, nothing stepped down, and is picked up after it
    heavyOver = Infinity; pageMax = 15;
    let pages = 0;
    const steps: string[] = [];
    const partWay = await copyLayer(PAGED, { pauseMs: 0, log: (l) => steps.push(l), onProgress: () => { if (++pages === 1) process.env.UPSTREAM_DOWN = 'heavy.example.test'; } }).catch((e: Error) => e);
    delete process.env.UPSTREAM_DOWN;
    check('UPSTREAM_DOWN set part way through a copy stops it after the page it had', !(partWay instanceof Error) && partWay.status === 'down' && pages === 1, partWay instanceof Error ? partWay.message : partWay);
    check('…a page not asked being no page too heavy: nothing stepped down from', !steps.some((l) => /page failed|at a time/.test(l)), steps);
    sent = 0;
    const rest = await copyLayer(PAGED, { pauseMs: 0 }).catch((e: Error) => e);
    check('…and cleared, the copy is picked up after it and finishes', !(rest instanceof Error) && rest.status === 'done' && rest.count === 40 && copyMeta(PAGED)?.count === 40,
      rest instanceof Error ? rest.message : rest);

    // called down at the end, just before the copy asks the service how it compares text (set as the last count is answered)
    const ENDED = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/2';
    let counts = 0;
    onCount = (where) => { if (where === '1=1' && ++counts === 2) process.env.UPSTREAM_DOWN = 'heavy.example.test'; };
    const atEnd = await copyLayer(ENDED, { pauseMs: 0 }).catch((e: Error) => e);
    onCount = null;
    delete process.env.UPSTREAM_DOWN;
    check('called down as the copy is about to ask how the service compares text, it stops, not finished without knowing',
      !(atEnd instanceof Error) && atEnd.status === 'down' && !copyMeta(ENDED)?.completedAt, { result: atEnd instanceof Error ? atEnd.message : atEnd, ci: copyMeta(ENDED)?.ci });
    const ended = await copyLayer(ENDED, { pauseMs: 0 }).catch((e: Error) => e);
    check('…and picked up once cleared, it is finished, knowing', !(ended instanceof Error) && ended.status === 'done' && copyMeta(ENDED)?.ci === true,
      { result: ended instanceof Error ? ended.message : ended, ci: copyMeta(ENDED)?.ci });

    // One feature the service cannot send whole. The planning service has them: a council
    // area's watercourses as one feature, 500 however it is asked, sent only with its line let
    // go a little. The layer is copied with that feature so kept, and which feature is kept too.
    const { buildProgress: soFar } = await import('../src/mirror/store.js');
    const WHOLE = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/3';
    pageMax = 3; tooHeavy = 7; sendsWithin = 0.000001;
    const said: string[] = [];
    const within = await copyLayer(WHOLE, { pauseMs: 0, retryPauseMs: 0, log: (l) => said.push(l) }).catch((e: Error) => e);
    check('a feature the service cannot send whole is asked for with its line let go a tenth of a metre, and the layer is copied',
      !(within instanceof Error) && within.status === 'done' && within.count === 40, within instanceof Error ? within.message : within);
    check('…that one feature alone, and no further than it took', offsets.join() === '0.000001 x1', offsets);
    check('…and the copy keeps which feature, and by how much', JSON.stringify(copyMeta(WHOLE)?.coarse) === JSON.stringify([{ oid: 7, offset: 0.000001 }]), copyMeta(WHOLE)?.coarse);
    check('…having said so', said.some((l) => /object 7 kept within 0\.000001/.test(l)), said);

    const METRE = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/4';
    offsets.length = 0; sendsWithin = 0.00001;
    const metre = await copyLayer(METRE, { pauseMs: 0, retryPauseMs: 0 }).catch((e: Error) => e);
    check('one it will not send within a tenth of a metre is asked for within a metre',
      !(metre instanceof Error) && metre.status === 'done' && offsets.join() === '0.000001 x1,0.00001 x1' && copyMeta(METRE)?.coarse?.[0]?.offset === 0.00001,
      { result: metre instanceof Error ? metre.message : metre, offsets, coarse: copyMeta(METRE)?.coarse });

    const NEVER = 'https://heavy.example.test/arcgis/rest/services/Land/FeatureServer/5';
    offsets.length = 0; sendsWithin = Infinity;
    const never = await copyLayer(NEVER, { pauseMs: 0, retryPauseMs: 0 }).catch((e: Error) => e);
    check('one it will not send at all fails the copy, which leaves no feature out and keeps what it had',
      never instanceof Error && /Error performing query operation/.test(never.message) && soFar(NEVER)?.count === 6 && !copyMeta(NEVER)?.completedAt,
      { result: never instanceof Error ? never.message : never, kept: soFar(NEVER), offsets });
    tooHeavy = 0;
  } finally {
    globalThis.fetch = before;
    onCount = null;
    delete process.env.UPSTREAM_DOWN;
    _testing.reset();
  }
}

// ---- the copier's turns on a host --------------------------------------------------------------
//
// The breaker and UPSTREAM_DOWN are per service, and a host serves many; the
// copier (src/mirror/daemon.ts) takes its turns a host at a time. A layer whose
// service is called down is not asked and is no failure of it: it waits ten
// minutes, a breaker's while, counting nothing, and the copier goes on meanwhile
// with the host's other services, which may well be up. So whether it was
// called down before its size was known, part way through its copy, or as a
// refresh looked at its source.
{
  process.env.MIRROR_MIN_FREE_GB = '0.000001';      // the copier's own check of the disk, whatever room this machine has
  process.env.MIRROR_PAUSE_MS = '1';
  const { _testing: copier } = await import('../src/mirror/daemon.js');
  const { _testing: breakers } = await import('../src/lib/upstreams.js');
  const { buildProgress } = await import('../src/mirror/store.js');
  const HOST = 'copier.example.test';
  const DOWN = `https://${HOST}/arcgis/rest/services/Down/FeatureServer/0`;
  const UP = `https://${HOST}/arcgis/rest/services/Up/FeatureServer/0`;
  const list = new Map([DOWN, UP].map((url) => [url, { url, search: new Set<string>() }]));
  const MIN = 60_000, DAY = 86_400_000;
  const asked: Record<string, number> = { Down: 0, Up: 0 };
  let onFirstPage: ((service: string) => void) | null = null;
  let brokenAfter = 15;
  const reply = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const forty = Array.from({ length: 40 }, (_, i) => ({ attributes: { OBJECTID: i + 1, NAME: `Parcel ${i + 1}` }, geometry: { rings: [[[150 + i * 0.01, -33], [150 + i * 0.01, -32.99], [150.005 + i * 0.01, -32.99], [150 + i * 0.01, -33]]] } }));
  const before = globalThis.fetch, log = console.log, realNow = Date.now;
  const said: string[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const service = /services\/(\w+)\//.exec(url)![1];
    asked[service]++;
    const p = new URLSearchParams((typeof init?.body === 'string' ? init.body : '') || url.split('?')[1] || '');
    if (!url.split('?')[0].endsWith('/query')) {
      return reply({ name: service, geometryType: 'esriGeometryPolygon', objectIdField: 'OBJECTID', maxRecordCount: 15, capabilities: 'Query', editingInfo: { lastEditDate: 1_700_000_000_000 },
        fields: [{ name: 'OBJECTID', type: 'esriFieldTypeOID' }, { name: 'NAME', type: 'esriFieldTypeString' }] });
    }
    if (p.get('returnCountOnly') === 'true') return reply({ count: 40 });
    const after = Number((p.get('where') ?? '').match(/>\s*(\d+)/)?.[1] ?? 0);
    if (service === 'Broken' && after >= brokenAfter) return reply({ error: { code: 500, message: 'Error performing query operation', details: [] } });
    if (after === 0) onFirstPage?.(service);
    return reply({ features: forty.filter((f) => f.attributes.OBJECTID > after).slice(0, Number(p.get('resultRecordCount') ?? 15)) });
  }) as typeof fetch;
  console.log = (...a: unknown[]) => { said.push(a.join(' ')); };
  /** The copier's turns on the host, one after another, until nothing there is due. */
  const turns = async () => {
    for (let n = 0; n < 10; n++) {
      const t = copier.turn(HOST, list, Date.now());
      if (!t) return;
      await t.done;
    }
  };
  const waits = (url: string) => { const s = copier.stateOf(url); return !s.tries && !s.error && !s.unsized && (s.nextTryAt ?? 0) > Date.now() + 9 * MIN && (s.nextTryAt ?? 0) <= Date.now() + 10 * MIN; };
  const state = (url: string) => ({ ...copier.stateOf(url), resting: [...copier.resting.keys()] });

  try {
    breakers.reset();
    // before its size is known
    process.env.UPSTREAM_DOWN = `${HOST}/arcgis/rest/services/Down`;
    await turns();
    check('a service called down is not asked, and the copier goes on with the host\'s other services meanwhile',
      asked.Down === 0 && copyMeta(UP)?.count === 40 && !copier.resting.has(HOST), { asked, up: copyMeta(UP)?.count ?? null, ...state(DOWN) });
    check('…and the layer not asked is no failure of it: nothing counted, and it is tried again ten minutes on', waits(DOWN), state(DOWN));

    // part way through its copy
    delete process.env.UPSTREAM_DOWN;
    Date.now = () => realNow() + 11 * MIN;
    onFirstPage = (service) => { if (service === 'Down') { process.env.UPSTREAM_DOWN = `${HOST}/arcgis/rest/services/Down`; onFirstPage = null; } };
    await turns();
    check('called down part way through its copy, the layer keeps the page it had, and is no failure of it either',
      buildProgress(DOWN)?.count === 15 && !copyMeta(DOWN)?.completedAt && waits(DOWN) && !copier.resting.has(HOST), { build: buildProgress(DOWN), ...state(DOWN) });
    delete process.env.UPSTREAM_DOWN;
    Date.now = () => realNow() + 22 * MIN;
    await turns();
    check('…and once its service is back, the copy is picked up where it stopped and finished',
      copyMeta(DOWN)?.count === 40 && said.some((l) => /Down\/FeatureServer\/0: picking up after object 15 /.test(l)) && !copier.stateOf(DOWN).down, { count: copyMeta(DOWN)?.count ?? null, said: said.slice(-4) });

    // a refresh, its look at the source refused
    let night = realNow() + 31 * DAY;
    while (!inRefreshWindow(new Date(night))) night += 3_600_000;
    Date.now = () => night;
    process.env.UPSTREAM_DOWN = `${HOST}/arcgis/rest/services/Up`;
    const n = asked.Down;
    await turns();
    check('a refresh whose service is called down is no failure of its layer, and the host\'s other services are refreshed meanwhile',
      waits(UP) && copier.stateOf(DOWN).checkedAt === night && asked.Down > n && !copier.resting.has(HOST), { up: state(UP), down: copier.stateOf(DOWN) });
    delete process.env.UPSTREAM_DOWN;

    // A layer that will not copy is named, with why and how far it got: "3 failing" alone
    // sends somebody to the log of a host nobody logs into. And a try that got further than
    // the one before is no reason to wait longer for the next.
    const BHOST = 'broken.example.test';
    const BROKEN = `https://${BHOST}/arcgis/rest/services/Broken/FeatureServer/0`;
    const blist = new Map([[BROKEN, { url: BROKEN, search: new Set<string>() }]]);
    const tryIt = async () => { for (let i = 0; i < 4; i++) { const t = copier.turn(BHOST, blist, Date.now()); if (!t) return; await t.done; } };
    const named = () => copier.failing().filter((f) => f.service.startsWith('Broken/'));
    await tryIt();
    const first = named();
    check('a layer that will not copy is named in the copier\'s account, with why and how far it got',
      first.length === 1 && first[0].layer === 'Broken' && /Error performing query operation/.test(first[0].error ?? '') && first[0].copied === 15 && first[0].of === 40 && first[0].tries === 1 && Boolean(first[0].nextTry), first);
    brokenAfter = 30;
    night += 35 * MIN;
    await tryIt();
    const second = named();
    check('a try that got further than the last does not lengthen the wait for the next', second[0]?.copied === 30 && second[0]?.tries === 1, second);
    night += 35 * MIN;
    await tryIt();
    const third = named();
    check('…and one that got no further does', third[0]?.copied === 30 && third[0]?.tries === 2, third);
  } finally {
    globalThis.fetch = before;
    console.log = log;
    Date.now = realNow;
    delete process.env.UPSTREAM_DOWN;
    breakers.reset();
  }
}

globalThis.fetch = realFetch;
rmSync(dir, { recursive: true, force: true });

if (failures.length) {
  console.error(`mirror: ${failures.length} failed`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('mirror: the copy answers as the service does');
