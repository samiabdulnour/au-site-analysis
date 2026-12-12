// Aerial imagery from Google: the Map Tiles API's satellite tiles, stitched to
// the window a sheet asks for.
//
// Asked first where GOOGLE_MAPS_API_KEY is set (src/fetch/imagery.ts), with
// NSW Imagery through SIX behind it: the photograph when Google does not give
// a window, or has it only far coarser than the page wants. AERIAL_SOURCE=
// six-first turns the two round, and AERIAL_SOURCE=six leaves Google out.
// The key's project needs the Map Tiles API, which the streetscape's 3D
// tiles use already.
//
// The tiles are Web Mercator, as the sheets' windows are, so nothing is
// warped: the zoom nearest the resolution asked for is taken (never finer
// than the imagery itself goes there, which the viewport call says, with the
// credit the picture must carry), the tiles over the window are fetched and
// set side by side, and the window is cut out of them to the pixel.
//
// What Google's terms ask (Map Tiles API policies):
//   - the tiles are for showing a map. Nothing is read off them: the canopy
//     and the crowns are still read from NSW Imagery (fetchVegetationPixels);
//   - no keeping: a picture goes into the one drawing's own folder and never
//     into the area store or the kept answers, and the session is this
//     process's own;
//   - the credit the viewport call returns is carried on the result, and the
//     pages print it with "Google".

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import type { Extent } from '../lib/geo.js';
import { fetchBytes, retryFetch } from '../lib/http.js';
import { record } from '../lib/provenance.js';
import type { AerialResult, AerialTile } from './imagery.js';

const API = 'https://tile.googleapis.com';
const HOST = new URL(API).host;
/** Half the width of the Web Mercator world, metres. */
const ORIGIN = 20037508.342789244;
const TILE_PX = 256;
/** The finest zoom asked for, whatever the viewport says: a tile is 7 cm a pixel there, finer than the imagery is flown. */
const MAX_ZOOM = 21;
/** The most tiles one picture may take; a window that wants more is taken a zoom coarser. */
const MAX_TILES = 600;
/** A picture's file is cut at this many pixels a side, as the SIX export's are. */
const MAX_FILE_PX = 4000;
const PARALLEL = 8;
/** Google's imagery this many zooms short of the one the page wants (four times as coarse) is too coarse to take first. */
const TOO_COARSE = 2;

/** Google has the window, but only far coarser than the page wants it. */
export class GoogleTooCoarse extends Error {
  constructor(readonly zoom: number, readonly wanted: number) {
    super(`Google's imagery here stops at zoom ${zoom} (${resolutionAt(zoom).toFixed(2)} m a pixel), and the page wants zoom ${wanted}`);
  }
}

/** The key, `header` where a proxy in front of this process adds it (as for the 3D tiles), or none. */
export function googleTilesKey(): string | null {
  if (process.env.GOOGLE_MAPS_KEY_IN_HEADER?.trim() === '1') return 'header';
  return process.env.GOOGLE_MAPS_API_KEY?.trim() || null;
}

/**
 * Which service the aerials are asked of first. Google, where there is a key
 * Google takes: at a site plan's scale its photograph is the sharper and the
 * newer in the towns. NSW Imagery where there is none, and where
 * AERIAL_SOURCE=six-first (NSW Imagery, Google behind it) or AERIAL_SOURCE=six
 * (NSW Imagery alone) says so.
 */
export function aerialSource(): 'google' | 'six' {
  return process.env.AERIAL_SOURCE?.trim().toLowerCase() !== 'six-first' && googleUsable() ? 'google' : 'six';
}

/**
 * Whether Google's tiles may be asked for at all: a key, not one Google has
 * refused for these tiles within the hour, and not AERIAL_SOURCE=six, which
 * says NSW Imagery alone.
 */
export function googleUsable(): boolean {
  if (process.env.AERIAL_SOURCE?.trim().toLowerCase() === 'six') return false;
  if (refusal && Date.now() - refusal.at < REFUSAL_MS) return false;
  return googleTilesKey() !== null;
}

const REFUSAL_MS = 3_600_000;
/** Google's refusal of the key for the satellite tiles (not valid, or its project without the Map Tiles API), and when. */
let refusal: { at: number; why: string } | null = null;
/** Why Google last refused the key, while that refusal stands; null when it has not, or an hour has passed. */
export const googleRefusal = (): string | null => (refusal && Date.now() - refusal.at < REFUSAL_MS ? refusal.why : null);

const withKey = (url: string, key: string): string => (key === 'header' ? url : `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`);
/** The key never reaches a log or an error. */
const scrub = (m: string, key: string): string => (key === 'header' ? m : m.split(key).join('…'));

let session: { token: string; expires: number; key: string } | null = null;

/** The session the satellite tiles are asked under: one for the process, renewed an hour before it ends. */
async function sessionFor(key: string): Promise<string> {
  if (session && session.key === key && Date.now() < session.expires - 3_600_000) return session.token;
  const res = await retryFetch(withKey(`${API}/v1/createSession`, key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mapType: 'satellite', language: 'en-AU', region: 'AU', imageFormat: 'jpeg' }),
  }, { attempts: 3, timeoutMs: 30_000, label: 'Google tiles session' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let said = '';
    try { said = String(JSON.parse(text)?.error?.message ?? ''); } catch { /* not JSON */ }
    const why = scrub(`Google tiles session HTTP ${res.status}${said ? `: ${said.slice(0, 160)}` : ''}`, key);
    // the key itself turned away: a setting to mend in Google's console, not an outage to wait out
    if (res.status === 400 || res.status === 401 || res.status === 403) refusal = { at: Date.now(), why };
    throw new Error(why);
  }
  const j = await res.json() as { session?: string; expiry?: string };
  if (!j.session) throw new Error('Google tiles session: no session in the answer');
  session = { token: j.session, expires: (Number(j.expiry) || Date.now() / 1000 + 86_400) * 1000, key };
  return j.session;
}

/** Forget the session and any refusal (a test's, or one Google has ended). */
export function forgetGoogleSession(): void { session = null; refusal = null; }

/**
 * Whether Google gives this process its satellite tiles: a session asked for
 * (the one the pictures use, so asked once), for the status page.
 */
export async function googleAerialProbe(): Promise<{ ok: boolean; why?: string }> {
  const key = googleTilesKey();
  if (!key) return { ok: false, why: 'no key' };
  if (googleRefusal()) return { ok: false, why: googleRefusal()! };
  try { await sessionFor(key); return { ok: true }; } catch (e: any) { return { ok: false, why: scrub(String(e?.message ?? e), key) }; }
}

const lonOf = (x: number) => (x / ORIGIN) * 180;
const latOf = (y: number) => (Math.atan(Math.sinh((y / ORIGIN) * Math.PI)) * 180) / Math.PI;
/** Mercator metres a pixel at a zoom. */
export const resolutionAt = (z: number): number => (2 * ORIGIN) / (TILE_PX * 2 ** z);

/** The zoom whose resolution is nearest the one asked for (in ratio), no finer than `maxZoom`. */
export function zoomFor(mPerPx: number, maxZoom: number): number {
  const exact = Math.log2((2 * ORIGIN) / TILE_PX / mPerPx);
  return Math.max(0, Math.min(maxZoom, Math.round(exact)));
}

/**
 * The credit a picture of the window at `zoom` must carry, and the finest zoom
 * the imagery has there. The credit is the zoom's own (whose photograph it is
 * changes with it, and past the finest zoom there is none); the finest zoom
 * is the same whatever zoom is asked.
 */
async function viewport(extent: Extent, zoom: number, key: string, token: string): Promise<{ credit: string; maxZoom: number }> {
  const q = new URLSearchParams({
    session: token, zoom: String(zoom),
    north: latOf(extent.ymax).toFixed(6), south: latOf(extent.ymin).toFixed(6), west: lonOf(extent.xmin).toFixed(6), east: lonOf(extent.xmax).toFixed(6),
  });
  const res = await retryFetch(withKey(`${API}/tile/v1/viewport?${q}`, key), {}, { attempts: 3, timeoutMs: 30_000, label: 'Google tiles viewport' });
  if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new Error(`Google tiles viewport HTTP ${res.status}`); }
  const j = await res.json() as { copyright?: string; maxZoomRects?: { maxZoom: number }[] };
  const zooms = (j.maxZoomRects ?? []).map((r) => Number(r.maxZoom)).filter(Number.isFinite);
  return { credit: String(j.copyright ?? '').trim(), maxZoom: zooms.length ? Math.max(...zooms) : 19 };
}

/** The tiles over a window at a zoom, and where the window sits in their pixels. */
export function tilesOver(extent: Extent, z: number): { x0: number; y0: number; cols: number; rows: number; left: number; top: number; width: number; height: number } {
  const res = resolutionAt(z);
  const pxLeft = (extent.xmin + ORIGIN) / res, pxRight = (extent.xmax + ORIGIN) / res;
  const pxTop = (ORIGIN - extent.ymax) / res, pxBottom = (ORIGIN - extent.ymin) / res;
  const width = Math.max(1, Math.round(pxRight - pxLeft)), height = Math.max(1, Math.round(pxBottom - pxTop));
  const left = Math.round(pxLeft), top = Math.round(pxTop);
  const x0 = Math.floor(left / TILE_PX), y0 = Math.floor(top / TILE_PX);
  const x1 = Math.floor((left + width - 1) / TILE_PX), y1 = Math.floor((top + height - 1) / TILE_PX);
  return { x0, y0, cols: x1 - x0 + 1, rows: y1 - y0 + 1, left: left - x0 * TILE_PX, top: top - y0 * TILE_PX, width, height };
}

/**
 * The window as Google's satellite imagery shows it, written to `outDir` as
 * `<prefix>_<row>_<col>.jpg`. Throws when Google has no key here, refuses, or
 * does not answer with every tile: the caller asks NSW Imagery then.
 */
export async function fetchGoogleAerial(extent: Extent, targetPxWidth: number, outDir: string, prefix = 'aerial', opts: { coarseOk?: boolean } = {}): Promise<AerialResult> {
  const key = googleTilesKey();
  if (!key) throw new Error('no Google key (GOOGLE_MAPS_API_KEY)');
  await mkdir(outDir, { recursive: true });
  try {
    const token = await sessionFor(key);
    const wanted = zoomFor((extent.xmax - extent.xmin) / Math.max(1, targetPxWidth), MAX_ZOOM);
    const first = await viewport(extent, wanted, key, token);
    let z = Math.min(wanted, first.maxZoom);
    // Far from the towns Google's imagery stops several zooms short of a site plan's scale, where NSW Imagery may
    // not: the caller asks NSW Imagery first there, and comes back for this picture only if it has none either.
    if (!opts.coarseOk && wanted - z >= TOO_COARSE) throw new GoogleTooCoarse(z, wanted);
    let grid = tilesOver(extent, z);
    while (grid.cols * grid.rows > MAX_TILES && z > 0) grid = tilesOver(extent, --z);
    const credit = z === wanted ? first.credit : (await viewport(extent, z, key, token)).credit;

    // every tile, decoded, into one picture of the grid; then the window cut out of it
    const W = grid.cols * TILE_PX;
    const rgba = new Uint8Array(W * grid.rows * TILE_PX * 4);
    const jobs: { c: number; r: number }[] = [];
    for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) jobs.push({ c, r });
    let next = 0;
    // one tile not had and the picture is not had: the other workers stop at their next tile, rather than ask for the rest
    let stopped = false;
    const worker = async () => {
      while (next < jobs.length && !stopped) {
        const { c, r } = jobs[next++];
        const url = withKey(`${API}/v1/2dtiles/${z}/${grid.x0 + c}/${grid.y0 + r}?session=${encodeURIComponent(token)}`, key);
        // a whole picture or nothing; never kept (no `source`), as Google's terms ask
        const bytes = await fetchBytes(url, { attempts: 3, timeoutMs: 30_000, label: 'Google satellite tile', expect: 'jpeg', minBytes: 200 });
        const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
        if (img.width !== TILE_PX || img.height !== TILE_PX) throw new Error(`Google satellite tile is ${img.width} × ${img.height}, not ${TILE_PX} square`);
        for (let y = 0; y < TILE_PX; y++) rgba.set(img.data.subarray(y * TILE_PX * 4, (y + 1) * TILE_PX * 4), ((r * TILE_PX + y) * W + c * TILE_PX) * 4);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, () => worker().catch((e) => { stopped = true; throw e; })));

    const cols = Math.ceil(grid.width / MAX_FILE_PX), rows = Math.ceil(grid.height / MAX_FILE_PX);
    const tiles: AerialTile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px0 = Math.round((grid.width * c) / cols), px1 = Math.round((grid.width * (c + 1)) / cols);
        const py0 = Math.round((grid.height * r) / rows), py1 = Math.round((grid.height * (r + 1)) / rows);
        const w = px1 - px0, h = py1 - py0;
        const cut = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
          const from = ((grid.top + py0 + y) * W + grid.left + px0) * 4;
          cut.set(rgba.subarray(from, from + w * 4), y * w * 4);
        }
        const file = `${prefix}_${r}_${c}.jpg`;
        await writeFile(join(outDir, file), jpeg.encode({ data: cut, width: w, height: h }, 82).data);
        tiles.push({ file, left: px0 / grid.width, top: py0 / grid.height, width: w / grid.width, height: h / grid.height });
      }
    }
    record({ sourceId: 'aerial', label: 'Aerial', origin: 'live', asOf: new Date().toISOString(), host: HOST });
    return { tiles, pxWidth: grid.width, pxHeight: grid.height, extent, source: 'google', credit: googleCredit(credit) };
  } catch (e: any) {
    if (e instanceof GoogleTooCoarse) throw e;
    // A session Google has ended fails every tile under it: the next picture asks for a new one.
    session = null;
    throw new Error(scrub(String(e?.message ?? e), key), { cause: e });
  }
}

/** The credit as the pages print it: Google first, then whose imagery it is ("© Google; imagery ©2026 Airbus, Maxar Technologies"). */
export function googleCredit(copyright: string): string {
  const rest = copyright.replace(/^\s*(imagery|map data)\s*/i, '').trim();
  if (!rest) return '© Google';
  return /google/i.test(rest) ? `imagery ${rest}` : `© Google; imagery ${rest}`;
}
