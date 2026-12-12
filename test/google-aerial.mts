/* The aerial from Google's Map Tiles API with a stand-in for Google and for
 * SIX: the zoom taken for a width, the tiles set side by side and the window
 * cut out of them to the pixel, the credit the picture carries, the finest
 * zoom the imagery has, a picture too wide for one file. The order: Google
 * first and NSW Imagery for the window it does not give (said), or NSW
 * Imagery first where AERIAL_SOURCE says so, with Google behind it. Also
 * what Google's terms ask of the code: no tile is kept, and the key reaches
 * no error. No network: every request is answered here.
 *
 *   npx tsx test/google-aerial.mts
 */

import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { aerialSource, fetchGoogleAerial, forgetGoogleSession, googleAerialProbe, googleCredit, googleUsable, resolutionAt, tilesOver, zoomFor } from '../src/fetch/googleAerial.js';
import { aerialCredit, fetchAerial } from '../src/fetch/imagery.js';
import { creditGooglePhotos } from '../src/render/slides.js';
import { siteAerial } from '../src/fetch/site.js';
import { answerKey, lastAnswer } from '../src/lib/lastAnswer.js';
import { runWithLedger } from '../src/lib/provenance.js';
import { lonLatToMercator, type Extent } from '../src/lib/geo.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };

const KEY = 'AIzaTestKeyNeverReal';
/** A tile's colour says which tile it is: red its column, green its row (both mod 8, in steps of 32). */
const colourOf = (x: number, y: number) => [(x % 8) * 32 + 16, (y % 8) * 32 + 16, 128];
function tileJpeg(x: number, y: number): Uint8Array {
  const [r, g, b] = colourOf(x, y);
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return jpeg.encode({ data, width: 256, height: 256 }, 90).data;
}
/** NSW Imagery's stand-in: a picture with grain in it, so that it is as big as a whole one. */
const sixJpeg = (() => { const data = new Uint8Array(256 * 256 * 4); for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) >>> 24; return jpeg.encode({ data, width: 256, height: 256 }, 90).data; })();

interface Stand { maxZoom: number; copyright: (zoom: number) => string; session?: number; failTile?: (z: number, x: number, y: number) => boolean }
let asked: { url: string; method: string }[] = [];
function stub(s: Stand) {
  asked = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input), u = new URL(url);
    asked.push({ url, method: init?.method ?? 'GET' });
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (u.host === 'tile.googleapis.com') {
      if (u.pathname === '/v1/createSession') return s.session && s.session !== 200 ? json({ error: { message: `API key not valid: ${KEY}` } }, s.session) : json({ session: 'SESSION', expiry: String(Math.round(Date.now() / 1000) + 14 * 86_400) });
      if (u.pathname === '/tile/v1/viewport') return json({ copyright: s.copyright(Number(u.searchParams.get('zoom'))), maxZoomRects: [{ maxZoom: s.maxZoom, north: 0, south: -90, east: 180, west: 0 }] });
      const m = u.pathname.match(/^\/v1\/2dtiles\/(\d+)\/(\d+)\/(\d+)$/);
      if (m) {
        const [z, x, y] = m.slice(1).map(Number);
        if (s.failTile?.(z, x, y)) return new Response('no', { status: 404 });   // a refusal: not tried again
        return new Response(tileJpeg(x, y), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
    }
    if (u.host === 'maps.six.nsw.gov.au') return new Response(sixJpeg, { status: 200, headers: { 'content-type': 'image/jpeg' } });
    return new Response('no', { status: 404 });
  }) as typeof fetch;
}
const googleAsks = () => asked.filter((a) => a.url.includes('tile.googleapis.com'));
const tileAsks = () => asked.filter((a) => a.url.includes('/v1/2dtiles/'));

/** A window `wM` × `hM` Mercator metres about a point in Campsie. */
function windowOf(wM: number, hM: number): Extent {
  const c = lonLatToMercator({ lon: 151.1034, lat: -33.9106 });
  return { xmin: c.x - wM / 2, xmax: c.x + wM / 2, ymin: c.y - hM / 2, ymax: c.y + hM / 2 };
}
async function picture(dir: string, file: string) {
  const img = jpeg.decode(await readFile(join(dir, file)), { useTArray: true, formatAsRGBA: true });
  const at = (x: number, y: number) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];
  return { width: img.width, height: img.height, at };
}
/** Lets the requests a failed picture left in flight come home, so that they are not counted against the next case. */
const settle = () => new Promise((r) => setTimeout(r, 200));
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 14);

const real = globalThis.fetch;
const realError = console.error;
const said: string[] = [];
console.error = (...a: unknown[]) => { said.push(a.join(' ')); };
const env = { ...process.env };
const out = await mkdtemp(join(tmpdir(), 'google-aerial-'));
try {
  // ---- which service is asked first
  delete process.env.GOOGLE_MAPS_API_KEY; delete process.env.GOOGLE_MAPS_KEY_IN_HEADER; delete process.env.AERIAL_SOURCE;
  check('no key: NSW Imagery, alone', aerialSource() === 'six' && !googleUsable());
  process.env.GOOGLE_MAPS_API_KEY = KEY;
  check('a key: Google first, NSW Imagery behind it', aerialSource() === 'google' && googleUsable());
  process.env.AERIAL_SOURCE = 'six-first';
  check('AERIAL_SOURCE=six-first: NSW Imagery first, Google behind it', aerialSource() === 'six' && googleUsable());
  process.env.AERIAL_SOURCE = 'six';
  check('AERIAL_SOURCE=six: NSW Imagery alone, key or no key', aerialSource() === 'six' && !googleUsable());
  delete process.env.AERIAL_SOURCE; delete process.env.GOOGLE_MAPS_API_KEY; process.env.GOOGLE_MAPS_KEY_IN_HEADER = '1';
  check('the key added by a proxy counts as one', aerialSource() === 'google');
  delete process.env.GOOGLE_MAPS_KEY_IN_HEADER; process.env.GOOGLE_MAPS_API_KEY = KEY;
  process.env.AERIAL_SOURCE = 'six-first';

  // ---- NSW Imagery first (AERIAL_SOURCE=six-first), and Google only for the window it does not give
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus' });
    said.length = 0;
    const a = await fetchAerial(windowOf(300, 200), 900, out, 'usual');
    check('usual: NSW Imagery\'s picture, Google not asked, nothing said', a.source === 'six' && googleAsks().length === 0 && said.length === 0, `${a.source}, ${googleAsks().length} asks, ${said.join(' | ')}`);
    /** NSW Imagery refusing every window, over whatever stands in for Google now. */
    const sixDown = () => { const up = globalThis.fetch; globalThis.fetch = (async (input: string | URL, init?: RequestInit) => (String(input).includes('maps.six.nsw.gov.au') ? new Response('down', { status: 404 }) : up(input, init))) as typeof fetch; };
    sixDown();
    const b = await fetchAerial(windowOf(300, 200), 900, out, 'behind');
    check('NSW Imagery without the window: Google\'s picture, credited', b.source === 'google' && b.credit === '© Google; imagery ©2026 Airbus' && tileAsks().length > 0, `${b.source} ${b.credit}`);
    check('NSW Imagery without the window: a WARN says so', said.some((l) => /WARN Aerial: NSW Imagery did not give this window \(.*\); Google's is asked/.test(l)), said.join(' | '));
    // one service asked alone, for a caller with an order of its own
    const g = await fetchAerial(windowOf(300, 200), 900, out, 'alone', 'google');
    const sixAlone = await fetchAerial(windowOf(300, 200), 900, out, 'alone', 'six').then(() => 'answered', (e: Error) => e.message);
    check('asked alone: Google gives its own, NSW Imagery its refusal', g.source === 'google' && /aerial imagery unavailable/.test(sixAlone), sixAlone);
    // NSW Imagery alone: its refusal is the answer, and Google is not asked
    process.env.AERIAL_SOURCE = 'six';
    const before = googleAsks().length;
    const alone = await fetchAerial(windowOf(300, 200), 900, out, 'behind').then(() => 'answered', (e: Error) => e.message);
    const refusedAlone = await fetchAerial(windowOf(300, 200), 900, out, 'alone', 'google').then(() => 'answered', (e: Error) => e.message);
    check('AERIAL_SOURCE=six: NSW Imagery\'s refusal stands, Google not asked', /aerial imagery unavailable/.test(alone) && /not asked here/.test(refusedAlone) && googleAsks().length === before, `${alone} / ${refusedAlone}`);
    process.env.AERIAL_SOURCE = 'six-first';
    // neither has it: NSW Imagery's refusal is what the caller hears
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => '', failTile: () => true });
    sixDown();
    said.length = 0;
    const neither = await fetchAerial(windowOf(300, 200), 900, out, 'behind').then(() => 'answered', (e: Error) => e.message);
    await settle();
    check('neither has it: NSW Imagery\'s refusal, and both said', /aerial imagery unavailable/.test(neither) && said.some((l) => /WARN Aerial: Google did not give it either/.test(l)), `${neither} / ${said.join(' | ')}`);
  }

  // ---- the site's own aerial (site.ts): NSW Imagery at this width or a wider one, and Google only when it has none at any
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus' });
    const lines: string[] = [];
    const e = windowOf(60, 40);
    const a = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial: NSW Imagery\'s, Google not asked', a.source === 'six' && googleAsks().length === 0 && lines.length === 0, `${a.source} ${lines.join(' | ')}`);
    // NSW Imagery refuses the small window and gives one three times as wide or more: still NSW Imagery's
    const up = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input));
      if (u.host !== 'maps.six.nsw.gov.au') return up(input, init);
      const [x0, , x1] = (u.searchParams.get('bbox') ?? '').split(',').map(Number);
      return x1 - x0 < 150 ? new Response('no', { status: 404 }) : up(input, init);
    }) as typeof fetch;
    const w = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial: a wider window of NSW Imagery\'s before Google\'s', w.source === 'six' && googleAsks().length === 0 && lines.some((l) => /times as wide is shown at its middle/.test(l)), `${w.source} ${lines.join(' | ')}`);
    // NSW Imagery with no window at any width: Google's, and a WARN
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => (String(input).includes('maps.six.nsw.gov.au') ? new Response('no', { status: 404 }) : up(input, init))) as typeof fetch;
    lines.length = 0;
    const g = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial: NSW Imagery with none at any width, Google\'s over the site\'s own window', g.source === 'google' && g.tiles.every((t) => t.left >= 0 && t.left + t.width <= 1 + 1e-9) && lines.some((l) => /WARN site aerial: NSW Imagery gave no window here .*Google's is shown/.test(l)), `${g.source} ${lines.join(' | ')}`);
  }

  // ---- Google's own part, and the usual order: Google asked first
  delete process.env.AERIAL_SOURCE;
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus' });
    const lines: string[] = [];
    const e = windowOf(60, 40);
    const a = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial, the usual order: Google\'s, nothing said', a.source === 'google' && a.credit === '© Google; imagery ©2026 Airbus' && !lines.some((l) => /WARN/.test(l)), `${a.source} ${lines.join(' | ')}`);
    // Google without the window: NSW Imagery's, and a WARN
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => '', failTile: () => true });
    lines.length = 0;
    const s = await siteAerial(e, out, (m) => lines.push(m));
    await settle();
    check('site aerial, the usual order: Google with none, NSW Imagery\'s and a WARN', s.source === 'six' && lines.some((l) => /WARN site aerial: Google gave no window here/.test(l)), `${s.source} ${lines.join(' | ')}`);
    // out of the towns: Google's imagery two zooms short of a site plan's, so NSW Imagery's, said plainly
    forgetGoogleSession();
    stub({ maxZoom: 19, copyright: () => 'Imagery ©2026 CNES / Airbus' });
    lines.length = 0;
    const c = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial, the usual order: Google far coarser, NSW Imagery\'s and no WARN', c.source === 'six' && tileAsks().length === 0 && lines.some((l) => /site aerial: Google's imagery here stops at zoom 19 .*NSW Imagery's is shown/.test(l)) && !lines.some((l) => /WARN/.test(l)), `${c.source} ${lines.join(' | ')}`);
    // and NSW Imagery with no window at any width there: Google's coarse one, not blank paper
    const up = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => (String(input).includes('maps.six.nsw.gov.au') ? new Response('no', { status: 404 }) : up(input, init))) as typeof fetch;
    lines.length = 0;
    const k = await siteAerial(e, out, (m) => lines.push(m));
    check('site aerial, the usual order: far coarser and NSW Imagery with none, Google\'s coarse one', k.source === 'google' && tileAsks().every((t) => t.url.includes('/v1/2dtiles/19/')) && lines.some((l) => /Google's is shown, coarser than the page wants/.test(l)), `${k.source} ${lines.join(' | ')}`);
  }

  // ---- the zoom for a resolution, and the tiles over a window
  check('zoom: 0.30 m a pixel is 19', zoomFor(0.3, 21) === 19, String(zoomFor(0.3, 21)));
  check('zoom: 0.10 m a pixel is 21 (0.075), not 20 (0.149)', zoomFor(0.1, 21) === 21, String(zoomFor(0.1, 21)));
  check('zoom: never finer than the imagery goes', zoomFor(0.05, 20) === 20);
  {
    const e = windowOf(500, 350), g = tilesOver(e, 19);
    check('tiles: the window is its metres over the resolution', g.width === Math.round(500 / resolutionAt(19)) && Math.abs(g.height - 350 / resolutionAt(19)) <= 1, `${g.width} × ${g.height}`);
    check('tiles: the grid covers the window', g.left >= 0 && g.top >= 0 && g.left + g.width <= g.cols * 256 && g.top + g.height <= g.rows * 256 && g.left < 256 && g.top < 256);
  }

  // ---- the credit as the pages print it
  check('credit: providers after Google', googleCredit('Imagery ©2026 Airbus, Maxar Technologies') === '© Google; imagery ©2026 Airbus, Maxar Technologies', googleCredit('Imagery ©2026 Airbus, Maxar Technologies'));
  check('credit: Google named once', googleCredit('Imagery ©2026 Google, Airbus') === 'imagery ©2026 Google, Airbus');
  check('credit: none given is Google alone', googleCredit('') === '© Google');
  check('credit: the sources line', aerialCredit({ source: 'google', credit: '© Google; imagery ©2026 Airbus' }) === 'Google satellite imagery (© Google; imagery ©2026 Airbus)' && aerialCredit({ source: 'six' }) === 'NSW Imagery via SIX Maps' && aerialCredit(null) === 'NSW Imagery via SIX Maps');

  // ---- a window: stitched, cut to the pixel, credited
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus' });
    const e = windowOf(500, 350), g = tilesOver(e, 19);
    const a = await fetchGoogleAerial(e, 1600, out, 'one');
    check('window: Google\'s, credited', a.source === 'google' && a.credit === '© Google; imagery ©2026 Airbus', `${a.source} ${a.credit}`);
    check('window: one file the size of the window', a.tiles.length === 1 && a.pxWidth === g.width && a.pxHeight === g.height, `${a.tiles.length} files, ${a.pxWidth} × ${a.pxHeight}`);
    const p = await picture(out, a.tiles[0].file);
    check('window: the file is that size', p.width === g.width && p.height === g.height, `${p.width} × ${p.height}`);
    // each corner shows the tile that lies under it
    const under = (px: number, py: number) => colourOf(g.x0 + Math.floor((g.left + px) / 256), g.y0 + Math.floor((g.top + py) / 256));
    for (const [name, x, y] of [['top left', 2, 2], ['top right', g.width - 3, 2], ['bottom left', 2, g.height - 3], ['bottom right', g.width - 3, g.height - 3], ['middle', g.width >> 1, g.height >> 1]] as const) {
      check(`window: the ${name} shows the tile under it`, near(p.at(x, y), under(x, y)), `${p.at(x, y)} for ${under(x, y)}`);
    }
    check('window: every tile of the grid asked once, at zoom 19', tileAsks().length === g.cols * g.rows && tileAsks().every((t) => t.url.includes('/v1/2dtiles/19/')), `${tileAsks().length} of ${g.cols * g.rows}`);
    check('window: under the session, with the key', tileAsks().every((t) => t.url.includes('session=SESSION') && t.url.includes(`key=${KEY}`)));
    check('window: one session, asked for satellite', asked.filter((q) => q.url.includes('/v1/createSession')).length === 1 && asked.find((q) => q.url.includes('/v1/createSession'))!.method === 'POST');
    // Google's terms: no tile is kept, in a run or out of one
    check('window: no tile kept', tileAsks().every((t) => lastAnswer(answerKey(t.url)) === null));
    await runWithLedger(async () => { await fetchGoogleAerial(e, 1600, out, 'run'); });
    check('window: no tile kept inside a run either', tileAsks().every((t) => lastAnswer(answerKey(t.url)) === null));
    check('window: the session is used again', asked.filter((q) => q.url.includes('/v1/createSession')).length === 1);
  }

  // ---- the imagery stops at a coarser zoom: that zoom is taken, and its own credit
  {
    stub({ maxZoom: 18, copyright: (z) => (z > 18 ? '' : 'Imagery ©2026 CNES / Airbus') });
    const e = windowOf(500, 350);
    const a = await fetchGoogleAerial(e, 1600, out, 'coarse');
    check('coarse: the finest zoom the imagery has', tileAsks().length > 0 && tileAsks().every((t) => t.url.includes('/v1/2dtiles/18/')) && a.pxWidth === tilesOver(e, 18).width, `${a.pxWidth}`);
    check('coarse: the credit is that zoom\'s', a.credit === '© Google; imagery ©2026 CNES / Airbus', a.credit);
  }

  // ---- far coarser than the page wants (two zooms short or more): NSW Imagery is asked first, and Google's taken if it has none
  {
    stub({ maxZoom: 17, copyright: () => 'Imagery ©2026 CNES / Airbus' });
    said.length = 0;
    const a = await fetchAerial(windowOf(500, 350), 1600, out, 'far');
    check('far coarser: NSW Imagery\'s picture', a.source === 'six' && tileAsks().length === 0, `${a.source}, ${tileAsks().length} tiles`);
    check('far coarser: said plainly, not as a WARN', said.some((l) => /Aerial: Google's imagery here stops at zoom 17 .*the page wants zoom 19; NSW Imagery is asked/.test(l)) && !said.some((l) => /WARN/.test(l)), said.join(' | '));
    const sixDown = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => (String(input).includes('maps.six.nsw.gov.au') ? new Response('down', { status: 503 }) : sixDown(input, init))) as typeof fetch;
    const b = await fetchAerial(windowOf(500, 350), 1600, out, 'far');
    check('far coarser, NSW Imagery down: Google\'s coarse picture', b.source === 'google' && b.pxWidth === tilesOver(windowOf(500, 350), 17).width, `${b.source} ${b.pxWidth}`);
  }

  // ---- a picture wider than one file is cut in files that tile it
  {
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus' });
    const e = windowOf(1500, 600);
    const a = await fetchGoogleAerial(e, 5000, out, 'wide');
    const sum = a.tiles.reduce((w, t) => w + t.width, 0);
    check('wide: two files side by side', a.tiles.length === 2 && a.tiles[0].left === 0 && Math.abs(sum - 1) < 1e-9 && Math.abs(a.tiles[1].left - a.tiles[0].width) < 1e-9, JSON.stringify(a.tiles));
    const p0 = await picture(out, a.tiles[0].file), p1 = await picture(out, a.tiles[1].file);
    check('wide: the files add up to the picture', p0.width + p1.width === a.pxWidth && p0.height === a.pxHeight, `${p0.width} + ${p1.width} of ${a.pxWidth}`);
  }

  // ---- the key added by a proxy: none in the address
  {
    forgetGoogleSession();
    delete process.env.GOOGLE_MAPS_API_KEY; process.env.GOOGLE_MAPS_KEY_IN_HEADER = '1';
    stub({ maxZoom: 21, copyright: () => '' });
    const a = await fetchGoogleAerial(windowOf(200, 150), 600, out, 'header');
    check('header: no key in any address', googleAsks().length > 2 && googleAsks().every((q) => !q.url.includes('key=')));
    check('header: no credit given is Google alone', a.credit === '© Google', a.credit);
    delete process.env.GOOGLE_MAPS_KEY_IN_HEADER; process.env.GOOGLE_MAPS_API_KEY = KEY;
  }

  // ---- Google does not give a tile: NSW Imagery is asked, and it is said
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => 'Imagery ©2026 Airbus', failTile: () => true });
    said.length = 0;
    const a = await fetchAerial(windowOf(300, 200), 900, out, 'fallback');
    await settle();
    check('tile refused: NSW Imagery\'s picture', a.source === 'six' && a.tiles.length === 1 && !a.credit, `${a.source}`);
    check('tile refused: said as a WARN', said.some((l) => /WARN Aerial: Google did not give this window .*NSW Imagery is asked/.test(l)), said.join(' | '));
    check('tile refused: its sources line is NSW Imagery\'s', aerialCredit(a) === 'NSW Imagery via SIX Maps');
  }

  // ---- the key refused: the same, and the key is in no message
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => '', session: 403 });
    said.length = 0;
    const a = await fetchAerial(windowOf(300, 200), 900, out, 'refused');
    check('key refused: NSW Imagery\'s picture', a.source === 'six');
    check('key refused: no tile asked', tileAsks().length === 0);
    check('key refused: the key is in no message', said.length > 0 && said.every((l) => !l.includes(KEY)), said.join(' | '));
    check('key refused: said plainly, not as a WARN', said.some((l) => /Aerial: Google refuses the key for its satellite tiles \(Google tiles session HTTP 403/.test(l)) && !said.some((l) => /WARN/.test(l)), said.join(' | '));
    // a refused key is a setting: NSW Imagery is asked first until it is mended, and Google is left alone
    check('key refused: NSW Imagery alone while the refusal stands', aerialSource() === 'six' && !googleUsable());
    const before = googleAsks().length;
    said.length = 0;
    const again = await fetchAerial(windowOf(300, 200), 900, out, 'refused');
    check('key refused: Google not asked again', again.source === 'six' && googleAsks().length === before && before > 0 && said.length === 0, `${googleAsks().length} asks after ${before}, said ${said.join(' | ')}`);
    forgetGoogleSession();
    let thrown = '';
    try { await fetchGoogleAerial(windowOf(300, 200), 900, out, 'refused'); } catch (e) { thrown = String((e as Error).message); }
    check('key refused: nor in the error', /Google tiles session HTTP 403/.test(thrown) && !thrown.includes(KEY), thrown);
  }

  // ---- the status page's probe: a session, asked once
  {
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => '', session: 403 });
    const no = await googleAerialProbe();
    check('probe: a refused key says why, without the key', !no.ok && /HTTP 403/.test(no.why ?? '') && !(no.why ?? '').includes(KEY), no.why);
    forgetGoogleSession();
    stub({ maxZoom: 21, copyright: () => '' });
    const yes = await googleAerialProbe(), twice = await googleAerialProbe();
    check('probe: a key Google takes is serving, on one session', yes.ok && twice.ok && asked.filter((q) => q.url.includes('/v1/createSession')).length === 1 && tileAsks().length === 0);
  }

  delete process.env.AERIAL_SOURCE;

  // ---- the decks: Google's credit on every page that draws its photograph
  {
    const tile = (file: string) => ({ file, left: 0, top: 0, width: 1, height: 1 });
    const google = { tiles: [tile('context_0_0.jpg')], pxWidth: 10, pxHeight: 10, extent: windowOf(10, 10), source: 'google' as const, credit: '© Google; imagery ©2026 Airbus' };
    const six = { tiles: [tile('aerial_0_0.jpg')], pxWidth: 10, pxHeight: 10, extent: windowOf(10, 10), source: 'six' as const };
    const page = (id: string, figureHtml: string, sources?: string) => ({ id, title: id, subtitle: '', textHtml: '', figureHtml, sources });
    const slides = [
      page('on google', '<svg><image href="data/context_0_0.jpg" x="0"/></svg>', 'Sources: zoning from ePlanning.'),
      page('names it', '<svg><image href="data/context_0_0.jpg" x="0"/></svg>', 'Sources: Google satellite imagery (© Google; imagery ©2026 Airbus) for the aerial.'),
      page('on six', '<svg><image href="data/aerial_0_0.jpg" x="0"/></svg>', 'Sources: NSW cadastre.'),
      page('no photo', '<svg/>', 'Sources: ABS.'),
      page('no sources', '<svg><image href="data/context_0_0.jpg" x="0"/></svg>'),
    ];
    const b = { site: { aerial: six }, character: { aerial: google, placeViews: [] }, photos: { pair: { now: null } }, location: {} };
    creditGooglePhotos(slides as never, b as never);
    check('deck: a page on Google\'s photograph takes its credit', slides[0].sources === 'Sources: zoning from ePlanning. The photograph under the drawing: Google satellite imagery (© Google; imagery ©2026 Airbus).', slides[0].sources);
    check('deck: a page that names it is left as it is', slides[1].sources === 'Sources: Google satellite imagery (© Google; imagery ©2026 Airbus) for the aerial.');
    check('deck: a page on NSW Imagery, and one with no photograph, are left as they are', slides[2].sources === 'Sources: NSW cadastre.' && slides[3].sources === 'Sources: ABS.');
    check('deck: a page with no sources line gets one', slides[4].sources === 'The photograph under the drawing: Google satellite imagery (© Google; imagery ©2026 Airbus).', slides[4].sources);
  }

  check('the files are the pictures\' own', (await readdir(out)).every((f) => /^(site_aerial|usual|behind|alone|one|run|coarse|far|wide|header|fallback|refused)_\d_\d\.jpg$/.test(f)), (await readdir(out)).join(','));
} finally {
  globalThis.fetch = real;
  console.error = realError;
  process.env = env;
  await rm(out, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`google-aerial: ${failures.length} failed\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('google-aerial: Google first and NSW Imagery behind it; Google\'s tiles stitched and cut to the window, credited and never kept; all checks pass');
