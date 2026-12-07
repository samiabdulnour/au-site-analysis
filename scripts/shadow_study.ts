// How much shadow falls on a block, and how much of it a named group of buildings casts: an A3 sheet in the form of
// the ownership sheet (scripts/ownership.ts), the hours each part of the block spends in shadow on 21 June between
// 9 am and 3 pm, the shadow the group adds lot by lot, and the hourly shadows on a second sheet.
//
//   npm run shadow -- examples/capacity_study/70-76-riley-street-darlinghurst.shadow.json
//   npm run shadow -- <shadow.json> --out out/shadow/<slug> [--refetch]
//
// What stands is read from Google's photorealistic 3D tiles as the future context reads it (fetch/meshHeights.ts):
// the meshes over the sun's reach rendered straight down into a surface of heights a metre apart, every roof,
// parapet, plant room and tree as the meshes hold it; the ground under it from the NSW 5 m elevation model. The
// surface is written as numbers (surface.f32), never the meshes. scripts/capacity_study/shadow.py casts the sun over
// it and draws the sheets; this prints them. Needs GOOGLE_MAPS_API_KEY, or GOOGLE_MAPS_KEY_IN_HEADER=1 where a proxy
// adds the key.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { lonLatToMercator, mercatorScaleFactor } from '../src/lib/geo.js';
import { meshSurfaceOver } from '../src/fetch/meshHeights.js';
import { fetchDemGrid, demAt } from '../src/fetch/terrain.js';
import { footprintHeight, meshTiers, toLonLat, toXY, type HeightField, type LocalFrame } from '../src/lib/meshHeights.js';
import { fetchBuildings } from '../src/fetch/buildings.js';
import { sunPosition, civilToUtc } from '../src/lib/solar.js';
import { PDFDocument } from 'pdf-lib';
import { launch } from '../src/render/pdf.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const config = args.find((x, i) => !x.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
if (!config) { console.error('usage: npm run shadow -- <shadow.json> [--out out/shadow/<slug>] [--refetch]'); process.exit(1); }
const cfg = JSON.parse(await readFile(config, 'utf8'));
const own = JSON.parse(await readFile(resolve(dirname(config), cfg.ownership), 'utf8'));
const slug = basename(config).replace(/\.shadow\.json$|\.json$/, '');
const out = resolve(flag('--out') ?? join(HERE, '..', 'out', 'shadow', slug));
const log = (m: string) => console.error(m);
await mkdir(out, { recursive: true });

const [lon0, lat0] = own.anchor as [number, number];
const { west, east, south, north } = cfg.extent as { west: number; east: number; south: number; north: number };
// the window, in Web Mercator round its own centre: the surface's frame is centred on it
const kM = mercatorScaleFactor(lat0);
const cM = lonLatToMercator({ lon: lon0, lat: lat0 });
const extent = { xmin: cM.x + west * kM, xmax: cM.x + east * kM, ymin: cM.y + south * kM, ymax: cM.y + north * kM };
/** Towers are read in their steps (podium, tower) from this height, a tier every TIER_M metres (`tierM`, 3). */
const TIERS_FROM_M = 20, TIER_M: number = cfg.tierM ?? 3;

if (args.includes('--refetch') || !existsSync(join(out, 'surface.f32'))) {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim() || (process.env.GOOGLE_MAPS_KEY_IN_HEADER === '1' ? 'header' : undefined);
  if (!key) { console.error('no GOOGLE_MAPS_API_KEY (or GOOGLE_MAPS_KEY_IN_HEADER=1): the shadows need the 3D tiles'); process.exit(1); }
  log(`reading the 3D tiles over ${east - west} x ${north - south} m`);
  const surface = await meshSurfaceOver(key, extent, log);
  if (!surface) { console.error('the 3D tiles hold nothing there'); process.exit(1); }
  const { field, frame } = surface;
  log('reading the elevation model');
  const dem = await fetchDemGrid(extent, 2);
  // the ground under every cell of the surface, in the elevation model's datum (AHD); the surface's own datum is
  // the ellipsoid's tangent plane at its centre, and shadow.py sets one on the other where the ground shows
  const ground = new Float32Array(field.cols * field.rows).fill(NaN);
  if (dem) {
    for (let r = 0; r < field.rows; r++) {
      for (let col = 0; col < field.cols; col++) {
        const [lon, lat] = toLonLat(frame, field.x0 + col * field.cell, field.y0 + r * field.cell);
        const m = lonLatToMercator({ lon, lat });
        const v = demAt(dem, m.x, m.y);
        if (v !== undefined) ground[r * field.cols + col] = v;
      }
    }
  }
  await writeFile(join(out, 'surface.f32'), Buffer.from(field.z.buffer, field.z.byteOffset, field.z.byteLength));
  await writeFile(join(out, 'green.u8'), Buffer.from(field.green.buffer, field.green.byteOffset, field.green.byteLength));
  await writeFile(join(out, 'ground.f32'), Buffer.from(ground.buffer));
  await writeFile(join(out, 'surface.json'), JSON.stringify({
    x0: field.x0, y0: field.y0, cell: field.cell, cols: field.cols, rows: field.rows,
    frame, meshes: surface.meshes, errorM: surface.errorM, credits: surface.credits,
    demSource: dem?.source ?? null, fetchedAt: new Date().toISOString(),
  }));
}

// what stands, as it is mapped: every building's outline (Overture, then OpenStreetMap), its height read off the
// surface over its own outline, and a tall one's steps traced off it; written as buildings.json for shadow.py
if (args.includes('--refetch') || !existsSync(join(out, 'buildings.json'))) {
  const meta = JSON.parse(await readFile(join(out, 'surface.json'), 'utf8'));
  const z = new Float32Array(new Uint8Array(await readFile(join(out, 'surface.f32'))).buffer);
  const green = new Uint8Array(await readFile(join(out, 'green.u8')));
  const field: HeightField = { x0: meta.x0, y0: meta.y0, cell: meta.cell, cols: meta.cols, rows: meta.rows, z, green };
  const frame: LocalFrame = meta.frame;
  log('reading the mapped building outlines');
  const mapped = await fetchBuildings(extent, log);
  const buildings = [];
  let stepped = 0;
  for (const b of mapped.buildings) {
    if (b.source === 'mesh') continue;
    const rings = b.rings.map((r) => r.map(([lon, lat]) => toXY(frame, lon, lat)));
    const h = footprintHeight(field, rings);
    const tiers = h && h.heightM >= TIERS_FROM_M ? meshTiers(field, frame, rings, h, TIER_M) : [];
    if (tiers.length > 1) stepped++;
    buildings.push({ id: b.id, source: b.source, rings: b.rings, heightM: h?.heightM ?? null, roofZ: h?.roofZ ?? null, groundZ: h?.groundZ ?? null,
      tiers: tiers.length > 1 ? tiers : null, name: b.name ?? null });
  }
  await writeFile(join(out, 'buildings.json'), JSON.stringify({ source: mapped.source, release: mapped.release ?? null, note: mapped.note ?? null,
    fetchedAt: new Date().toISOString(), buildings }));
  log(`  ${buildings.length} building outlines (${mapped.source}), ${buildings.filter((b) => b.heightM).length} with a height off the tiles, ${stepped} tall ones in their steps`);
}

// the sun over the day asked, at the middle of each step, and at each whole hour for the hourly sheet
const [Y, M, D] = cfg.date as [number, number, number];
const clock = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const t0 = clock(cfg.from), t1 = clock(cfg.to), step = cfg.stepMin ?? 10;
const sunAt = (min: number) => ({ clockMin: min, ...sunPosition(lat0, lon0, civilToUtc(Y, M, D, min, cfg.utcOffset)) });
const steps = [] as ReturnType<typeof sunAt>[];
for (let m = t0 + step / 2; m < t1; m += step) steps.push(sunAt(m));
const hours = [] as ReturnType<typeof sunAt>[];
for (let m = t0; m <= t1; m += 60) hours.push(sunAt(m));
await writeFile(join(out, 'sun.json'), JSON.stringify({ stepMin: step, steps, hours }));

const { stdout, stderr } = await promisify(execFile)('python3', [join(HERE, 'capacity_study', 'shadow.py'), resolve(config), out],
  { maxBuffer: 64 * 1024 * 1024 });
if (stderr.trim()) log(stderr.trim());
log(stdout.trim());

const browser = await launch();
try {
  for (const name of ['shadow', 'shadow-hours', 'shadow-plane', 'shadow-plane-compare', 'shadow-plane-proposal']) {
    const html = join(out, `${name}.html`);
    if (!existsSync(html)) continue;
    const page = await browser.newPage({ viewport: { width: 4961, height: 3508 } });
    await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(out, `${name}.png`), type: 'png' });
    await page.pdf({ path: join(out, `${name}.pdf`), width: '420mm', height: '297mm', printBackground: true, pageRanges: '1' });
    await page.close();
  }
} finally {
  await browser.close();
}
// the panel, where the shadow file asks for one: the hours at a page frame's own size, to be placed on another sheet
if (existsSync(join(out, 'shadow-hours-panel.json'))) {
  const { widthMm, heightMm } = JSON.parse(await readFile(join(out, 'shadow-hours-panel.json'), 'utf8'));
  const b = await launch();
  try {
    const page = await b.newPage({ viewport: { width: Math.round((widthMm / 25.4) * 300), height: Math.round((heightMm / 25.4) * 300) } });
    await page.goto(pathToFileURL(join(out, 'shadow-hours-panel.html')).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(out, 'shadow-hours-panel.png'), type: 'png' });
    await page.pdf({ path: join(out, 'shadow-hours-panel.pdf'), width: `${widthMm}mm`, height: `${heightMm}mm`, printBackground: true, pageRanges: '1' });
  } finally {
    await b.close();
  }
}

// the two sheets bound as one A3 document
const bound = await PDFDocument.create();
for (const name of ['shadow', 'shadow-hours', 'shadow-plane', 'shadow-plane-compare', 'shadow-plane-proposal']) {
  if (!existsSync(join(out, `${name}.pdf`))) continue;
  const doc = await PDFDocument.load(await readFile(join(out, `${name}.pdf`)));
  for (const p of await bound.copyPages(doc, doc.getPageIndices())) bound.addPage(p);
}
await writeFile(join(out, 'shadow-study.pdf'), await bound.save());
console.log([join(out, 'shadow-study.pdf'), ...['shadow', 'shadow-hours', 'shadow-plane', 'shadow-plane-compare', 'shadow-plane-proposal'].map((n) => join(out, `${n}.png`)).filter((p) => existsSync(p))].join('\n'));

// further planes (`planes`, by name, each as `plane` is): read over the same surface, buildings and sun, each in a
// folder of its own under the output (out/<name>/shadow-plane.pdf and shadow-plane-compare.pdf, bound as
// shadow-plane-study.pdf)
for (const [name, pl] of Object.entries((cfg.planes ?? {}) as Record<string, unknown>)) {
  const dir = join(out, name);
  await mkdir(dir, { recursive: true });
  for (const f of ['surface.json', 'surface.f32', 'green.u8', 'ground.f32', 'buildings.json', 'sun.json', 'data']) {
    if (existsSync(join(out, f)) && !existsSync(join(dir, f))) await symlink(join(out, f), join(dir, f));
  }
  await writeFile(join(dir, 'config.json'), JSON.stringify({ ...cfg, plane: pl, planes: undefined, ownership: resolve(dirname(config), cfg.ownership) }));
  log(`the plane "${name}"`);
  const r = await promisify(execFile)('python3', [join(HERE, 'capacity_study', 'shadow.py'), join(dir, 'config.json'), dir], { maxBuffer: 64 * 1024 * 1024 });
  if (r.stderr.trim()) log(r.stderr.trim());
  const b = await launch();
  const study = await PDFDocument.create();
  try {
    for (const sheet of ['shadow-plane', 'shadow-plane-compare', 'shadow-plane-proposal']) {
      if (!existsSync(join(dir, `${sheet}.html`))) continue;
      const page = await b.newPage({ viewport: { width: 4961, height: 3508 } });
      await page.goto(pathToFileURL(join(dir, `${sheet}.html`)).href, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `${sheet}.png`), type: 'png' });
      await page.pdf({ path: join(dir, `${sheet}.pdf`), width: '420mm', height: '297mm', printBackground: true, pageRanges: '1' });
      await page.close();
      const doc = await PDFDocument.load(await readFile(join(dir, `${sheet}.pdf`)));
      for (const p of await study.copyPages(doc, doc.getPageIndices())) study.addPage(p);
    }
  } finally {
    await b.close();
  }
  await writeFile(join(dir, 'shadow-plane-study.pdf'), await study.save());
  console.log(join(dir, 'shadow-plane-study.pdf'));
}
