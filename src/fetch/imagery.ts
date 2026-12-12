// Aerial imagery. Google's satellite tiles (src/fetch/googleAerial.ts) first
// where there is a Google key, and NSW SIX Maps (public, no key) behind them:
// for the window Google does not give, and wherever there is no key. SIX
// exports the sheet extent as JPEG tiles; tiles are placed side by side in
// the HTML.
//
// What is READ off the aerial (the green, the crowns) is always NSW Imagery:
// Google's terms allow its tiles to be shown and nothing more.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Extent } from '../lib/geo.js';
import { retryFetch } from '../lib/http.js';
import { decodePng, encodeGreyPng } from '../lib/png.js';
import { localContrast, morph } from '../lib/crowns.js';
import { announce, record, say } from '../lib/provenance.js';
import { UpstreamError, classify, classifyArcgisError, classifyStatus, fallbackEligible, reasonOf, report } from '../lib/upstreams.js';
import { checkImage, looksLikeHtml } from '../lib/validate.js';
import { IMAGERY, areaCopy, areaKey, keepArea } from './areaCache.js';
import { aerialSource, fetchGoogleAerial, googleRefusal, googleUsable, GoogleTooCoarse } from './googleAerial.js';

const EXPORT = 'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export';
const MAX_PX = 4000; // stay under the service's export cap

export interface AerialTile {
  file: string;
  /** Fraction of the full extent covered by this tile. */
  left: number; top: number; width: number; height: number;
}

export interface AerialResult {
  tiles: AerialTile[]; pxWidth: number; pxHeight: number;
  /** The Web Mercator window the tiles cover, so a map at another scale can place them. */
  extent?: Extent;
  /** Whose photograph it is: Google's satellite tiles, or NSW Imagery through SIX (also when not said). */
  source?: 'google' | 'six';
  /** The credit a Google photograph must carry, as its viewport call gives it. */
  credit?: string;
}

/** The credit a page's sources line gives the photograph: Google's own where it is Google's, NSW Imagery otherwise. */
export function aerialCredit(a: Pick<AerialResult, 'source' | 'credit'> | null | undefined, six = 'NSW Imagery via SIX Maps'): string {
  return a?.source === 'google' ? `Google satellite imagery (${a.credit || '© Google'})` : six;
}

/**
 * The window's photograph. Where there is a Google key, Google's satellite
 * tiles are asked first (googleAerial.ts) and NSW Imagery stands behind them:
 * the photograph when Google does not give the window, or has it only far
 * coarser than the page wants. Without a key it is NSW Imagery's.
 * AERIAL_SOURCE=six-first turns the two round; AERIAL_SOURCE=six is NSW
 * Imagery alone. `from` asks one service only, for a caller with an order of
 * its own (site.ts siteAerial, which takes a wider window of NSW Imagery's
 * where NSW Imagery refuses a small one, before a coarse picture of Google's).
 */
export async function fetchAerial(
  extent: Extent,
  targetPxWidth: number,
  outDir: string,
  /** File name prefix, so two sheets' tiles can share one data folder. */
  prefix = 'aerial',
  /** `google-fine` is Google's only where it is near as fine as the page wants: a GoogleTooCoarse where it is not. */
  from: 'both' | 'six' | 'google' | 'google-fine' = 'both',
): Promise<AerialResult> {
  if (from === 'six') return fetchSixAerial(extent, targetPxWidth, outDir, prefix);
  if (from === 'google' || from === 'google-fine') {
    if (!googleUsable()) throw new Error('Google\'s satellite tiles are not asked here (no key, a key Google refused, or AERIAL_SOURCE=six)');
    try { return await fetchGoogleAerial(extent, targetPxWidth, outDir, prefix, { coarseOk: from === 'google' }); }
    catch (e) { sayRefusal(); throw e; }
  }
  if (aerialSource() === 'google') {
    try {
      return await fetchGoogleAerial(extent, targetPxWidth, outDir, prefix);
    } catch (e: any) {
      // Google's picture far coarser than the page wants (out of the towns): NSW Imagery is asked, and Google's
      // coarse one is taken only if NSW Imagery has none. Said plainly: neither service is down.
      if (e instanceof GoogleTooCoarse) {
        say(`  Aerial: ${e.message}; NSW Imagery is asked`);
        try { return await fetchSixAerial(extent, targetPxWidth, outDir, prefix); }
        catch (six: any) {
          say(`  Aerial: NSW Imagery did not give the window either (${String(six?.message ?? six).slice(0, 120)}); Google's is shown`);
          return fetchGoogleAerial(extent, targetPxWidth, outDir, prefix, { coarseOk: true });
        }
      }
      // A key Google refuses is a setting, said plainly (googleAerial.ts stops asking for an hour); Google not
      // answering is a service down, and a WARN, with NSW Imagery standing in for the window either way.
      if (!sayRefusal()) say(`  WARN Aerial: Google did not give this window (${String(e?.message ?? e).slice(0, 160)}); NSW Imagery is asked`);
    }
    return fetchSixAerial(extent, targetPxWidth, outDir, prefix);
  }
  try {
    return await fetchSixAerial(extent, targetPxWidth, outDir, prefix);
  } catch (e: any) {
    if (!googleUsable()) throw e;
    // NSW Imagery without the window, live or kept: a WARN, and Google's photograph for this window.
    say(`  WARN Aerial: NSW Imagery did not give this window (${reasonOf(e, EXPORT)}); Google's is asked`);
    try { return await fetchGoogleAerial(extent, targetPxWidth, outDir, prefix, { coarseOk: true }); }
    catch (g: any) {
      if (!sayRefusal()) say(`  WARN Aerial: Google did not give it either (${String(g?.message ?? g).slice(0, 160)})`);
      throw e;
    }
  }
}

/** Says, plainly, that Google refuses the key for its satellite tiles, where it has; false where it has not. */
function sayRefusal(): boolean {
  const why = googleRefusal();
  if (why) say(`  Aerial: Google refuses the key for its satellite tiles (${why.slice(0, 200)}); NSW Imagery is the photograph`);
  return why !== null;
}

/** The window from NSW Imagery through SIX Maps. */
export async function fetchSixAerial(
  extent: Extent,
  targetPxWidth: number,
  outDir: string,
  prefix = 'aerial',
): Promise<AerialResult> {
  await mkdir(outDir, { recursive: true });
  const aspect = (extent.ymax - extent.ymin) / (extent.xmax - extent.xmin);
  // Never request beyond the imagery's native resolution (~7.5cm in metro
  // NSW) — the export endpoint 500s on sub-resolution requests.
  const maxPx = Math.floor((extent.xmax - extent.xmin) / 0.09);
  const pxW = Math.min(targetPxWidth, maxPx);
  const pxH = Math.round(pxW * aspect);
  const cols = Math.ceil(pxW / MAX_PX);
  const rows = Math.ceil(pxH / MAX_PX);
  const tiles: AerialTile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = extent.xmin + ((extent.xmax - extent.xmin) * c) / cols;
      const x1 = extent.xmin + ((extent.xmax - extent.xmin) * (c + 1)) / cols;
      // row 0 is the TOP of the image
      const y1 = extent.ymax - ((extent.ymax - extent.ymin) * r) / rows;
      const y0 = extent.ymax - ((extent.ymax - extent.ymin) * (r + 1)) / rows;
      const w = Math.round(pxW / cols);
      const h = Math.round(pxH / rows);
      // The export service rejects requests above a per-area pixel ceiling
      // (it 500s rather than clamping), and the ceiling varies by suburb —
      // so step the request down until it is accepted.
      const buf = await exportTile(`${x0},${y0},${x1},${y1}`, w, h, 'jpg');
      const file = `${prefix}_${r}_${c}.jpg`;
      await writeFile(join(outDir, file), buf);
      tiles.push({ file, left: c / cols, top: r / rows, width: 1 / cols, height: 1 / rows });
    }
  }
  return { tiles, pxWidth: pxW, pxHeight: pxH, extent, source: 'six' };
}

const AERIAL = { sourceId: 'aerial', label: 'Aerial' };
const HOST = new URL(EXPORT).host;

/**
 * A failure no smaller request will mend: the service skipped, unreachable,
 * answering its maintenance page, or asking to be left alone (429). An
 * oversized request's 500 and a step's own timeout are stepped down from.
 */
function plainlyDown(e: unknown): boolean {
  const a = classify(e, { callerTimeout: true });
  if (a === 'rate-limited') return true;
  if (a !== 'unavailable') return false;
  const status = (e as UpstreamError)?.status;
  return status === undefined || status === 502 || status === 503 || status === 504;
}

/**
 * One window of NSW Imagery as a picture, its size stepped down until the
 * export accepts it. A whole picture is kept as the window's area copy (inside
 * a run), and when the export does not answer, the copy kept for the same
 * window and size stands in, recorded and logged as an area copy. Patience is
 * as it always was: three tries of two minutes, two for each smaller step.
 *
 * The breaker is told once, here: an oversized request's 500 is stepped down
 * from, not counted as the service being down; the window failing at every
 * size is, once.
 */
async function exportTile(bbox: string, w: number, h: number, format: 'jpg' | 'png24', steps = 5, label = 'aerial export'): Promise<Uint8Array> {
  const key = areaKey(EXPORT, bbox, `${w}x${h}`, format);
  const kinds = format === 'jpg' ? ['jpeg' as const] : ['png' as const];
  let rw = w, rh = h;
  let failure: unknown = null;
  let lastUrl = EXPORT;
  for (let step = 0; step < steps; step++) {
    const params = new URLSearchParams({
      bbox, bboxSR: '3857', imageSR: '3857', size: `${Math.round(rw)},${Math.round(rh)}`, format,
      ...(format === 'jpg' ? { compressionQuality: '70' } : {}), f: 'image',
    });
    const url = lastUrl = `${EXPORT}?${params}`;
    try {
      const res = await retryFetch(url, {}, { attempts: step === 0 ? 3 : 2, timeoutMs: 120_000, label, untold: true });
      if (res.ok) {
        const b = new Uint8Array(await res.arrayBuffer());
        const problem = checkImage(b, { kinds, minBytes: 1000 });
        if (!problem) {
          report(url, 'ok');
          keepArea(IMAGERY, key, b);
          record({ ...AERIAL, origin: 'live', asOf: new Date().toISOString(), host: HOST });
          return b;
        }
        const text = new TextDecoder().decode(b.subarray(0, 2048));
        const page = looksLikeHtml(text) || /not started|service is (stopped|unavailable)|temporarily unavailable/i.test(text);
        // ArcGIS says an oversized export in JSON as often as with a status: its code is the status
        let err: any = null;
        try { err = JSON.parse(text)?.error ?? null; } catch { /* not JSON */ }
        failure = page
          ? new UpstreamError(`${label} answered a web page, not a picture`, 'unavailable', `${HOST} answered a web page, not a picture`)
          : err
            ? new UpstreamError(`${label} -> ${JSON.stringify(err).slice(0, 200)}`, classifyArcgisError(err), `${HOST} ${String(err.message ?? `code ${err.code}`).slice(0, 80)}`, { status: Number(err.code) || undefined })
            : new UpstreamError(`${label} answered ${problem}`, 'unavailable', `${HOST} answered ${problem}`, { status: 500 });
      } else {
        await res.body?.cancel().catch(() => {});
        failure = new UpstreamError(`${label} HTTP ${res.status}`, classifyStatus(res.status), `${HOST} HTTP ${res.status}`, { status: res.status });
      }
    } catch (e) {
      failure = e;
    }
    if (plainlyDown(failure)) break;
    // Proved nothing about the service either way (and frees a probe it held).
    report(url, 'slow', 'aerial export stepped down');
    rw = Math.round(rw / 1.6); rh = Math.round(rh / 1.6);
    if (rw < 500) break;
  }
  const a = classify(failure, { callerTimeout: true });
  if (!(failure instanceof UpstreamError && failure.reported)) report(lastUrl, a, reasonOf(failure, lastUrl));
  const kept = fallbackEligible(a) ? areaCopy(IMAGERY, key) : null;
  if (a === 'bug') say(`  WARN Aerial: ${reasonOf(failure, lastUrl)}, a refused request: a fault to fix, not maintenance`);
  if (kept && imageKindOk(kept.value, kinds)) {
    announce({ ...AERIAL, origin: 'area-cache', asOf: kept.keptAt.toISOString(), reason: reasonOf(failure, lastUrl), host: HOST });
    return kept.value;
  }
  throw new UpstreamError('aerial imagery unavailable for this extent', a === 'ok' ? 'unavailable' : a, reasonOf(failure, lastUrl), { cause: failure, reported: true });
}

const imageKindOk = (b: Uint8Array, kinds: ('jpeg' | 'png')[]) => !checkImage(b, { kinds, minBytes: 1000 });

/** Where the aerial is green: trees, gardens and grass read from NSW Imagery itself, which no inventory misses. */
export interface VegetationMask { file: string; extent: Extent; pxWidth: number; pxHeight: number; sharePct: number; /** The mask painted with the slide's pattern (render/paintMasks.ts). */ paint?: string }

/** The aerial's green and its light and shade, pixel by pixel, for reading crowns off it (lib/crowns.ts). */
export interface VegetationPixels {
  width: number;
  height: number;
  extent: Extent;
  /** Ground metres a pixel. */
  mPerPx: number;
  /** 1 where the pixel is green: trees, gardens and grass. Opened and closed once, so single pixels drop and canopies close. */
  green: Uint8Array;
  /** The local contrast of the photograph, 0–255: a canopy's light and shade is high, a lawn's or a roof's is low. */
  contrast: Uint8Array;
  sharePct: number;
}

/**
 * The aerial over `extent` at about `mPerPx` a pixel, read for its green: a pixel is vegetation where green leads
 * red and blue and the pixel is not bright (roofs, paving and water are not). The mask is opened and closed once so
 * single pixels drop and canopies close. With it, the photograph's local contrast, which tells a canopy from a lawn.
 */
export async function fetchVegetationPixels(extent: Extent, mPerPx = 0.8, groundPerUnit = 1): Promise<VegetationPixels> {
  const wM = (extent.xmax - extent.xmin) * groundPerUnit, hM = (extent.ymax - extent.ymin) * groundPerUnit;
  const pxW = Math.min(MAX_PX, Math.round(wM / mPerPx)), pxH = Math.min(MAX_PX, Math.round(hM / mPerPx));
  // One request at its size, as before: a vegetation reading at another scale would be another reading.
  const bytes = await exportTile(`${extent.xmin},${extent.ymin},${extent.xmax},${extent.ymax}`, pxW, pxH, 'png24', 1, 'aerial for the vegetation mask');
  const img = decodePng(bytes);
  if (!img) throw new Error('vegetation mask export did not decode');
  const { width: W, height: H, data } = img;
  let m: Uint8Array = new Uint8Array(W * H);
  const lum = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const exg = 2 * g - r - b;
    m[i] = exg > 14 && g < 175 && g > r && g >= b ? 1 : 0;
    lum[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  m = morph(morph(m, W, H, 4), W, H, 3);
  let count = 0;
  for (let i = 0; i < W * H; i++) count += m[i];
  return { width: W, height: H, extent, mPerPx: wM / W, green: m, contrast: localContrast(lum, W, H), sharePct: Math.round((count / (W * H)) * 1000) / 10 };
}

/** The aerial's green over `extent` as a greyscale PNG mask in `outDir` (see fetchVegetationPixels), for the slides' painted canopy. */
export async function fetchVegetationMask(extent: Extent, outDir: string, mPerPx = 0.8, groundPerUnit = 1, file = 'vegetation_mask.png'): Promise<VegetationMask> {
  await mkdir(outDir, { recursive: true });
  const px = await fetchVegetationPixels(extent, mPerPx, groundPerUnit);
  const { width: W, height: H } = px;
  const grey = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) grey[i] = px.green[i] ? 255 : 0;
  await writeFile(join(outDir, file), encodeGreyPng(W, H, grey));
  return { file, extent, pxWidth: W, pxHeight: H, sharePct: px.sharePct };
}
