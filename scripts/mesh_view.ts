// A look at Google's photorealistic 3D tiles over one spot, to see what they hold there: the meshes at their finest
// over a square round a point, drawn in perspective from a camera the caller places, with outlines laid on them
// (a lot, a building as the author has it), and the height the meshes stand over the ground across a box.
//
//   npx tsx scripts/mesh_view.ts view.json out.png
//
// view.json: { "centre": [lon, lat], "halfM": 70, "errorM": 1, "camera": { "from": [e, n, up], "to": [e, n, up],
//   "fov": 35 }, "size": [1600, 1100], "outlines": [{ "ring": [[lon, lat], ...], "z0": 0, "z1": 18.6,
//   "colour": "#e00000" }], "heightsBox": { "ring": [[lon, lat], ...] } } — e, n, up in metres from the centre, up
//   over its ground. Needs GOOGLE_MAPS_API_KEY or GOOGLE_MAPS_KEY_IN_HEADER=1 (with NODE_USE_ENV_PROXY=1 behind a proxy).
// The meshes are never written: what is kept is the picture and a few numbers, as Google's terms ask.

import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fetchStreetTiles, enuFrame } from '../src/fetch/tiles3d.js';
import { renderSurface } from '../src/render/elevation3d.js';
import { launch } from '../src/render/pdf.js';

const [specPath, outPng] = process.argv.slice(2);
const spec = JSON.parse(await readFile(specPath, 'utf8'));
const key = process.env.GOOGLE_MAPS_API_KEY?.trim() || (process.env.GOOGLE_MAPS_KEY_IN_HEADER === '1' ? 'header' : undefined);
if (!key) throw new Error('no GOOGLE_MAPS_API_KEY');
const [lon0, lat0] = spec.centre as [number, number];
const centre = { lon: lon0, lat: lat0 };
const frame = enuFrame(centre);
const half = spec.halfM ?? 70;
const log = (m: string) => console.error(m);
const got = await fetchStreetTiles(key, centre, { at0: [0, 0], axis: [1, 0], s: [-half, half], d: [-half, half], z: [-100, 400] }, spec.errorM ?? 1, log, { maxTiles: 600 });
log(`meshes: ${got.tiles.length}, finest ${got.finestErrorM.toFixed(2)} m, credits ${got.credits.join(', ')}`);
const enu = (lon: number, lat: number) => { const p = frame.toEnu(ecefOf(lon, lat)); return [p[0], p[1]] as [number, number]; };
function ecefOf(lon: number, lat: number) {
  const a = 6378137, e2 = 6.69437999014e-3, l = (lon * Math.PI) / 180, p = (lat * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  return [N * Math.cos(p) * Math.cos(l), N * Math.cos(p) * Math.sin(l), N * (1 - e2) * Math.sin(p)] as [number, number, number];
}

// the surface at half a metre over the square, for the heights
const field = await renderSurface(got.tiles, frame.matrix, { x0: -half, y0: -half, x1: half, y1: half }, 0.5, log);
const zAt = (x: number, y: number) => { const c = Math.round((x - field.x0) / field.cell), r = Math.round((y - field.y0) / field.cell); return c >= 0 && r >= 0 && c < field.cols && r < field.rows ? field.z[r * field.cols + c] : NaN; };
const zs = Array.from(field.z).filter(Number.isFinite).sort((a, b) => a - b);
const groundZ = spec.groundZ ?? zs[Math.floor(zs.length * 0.1)];
let stats: any = null;
if (spec.heightsBox) {
  const ring = (spec.heightsBox.ring as [number, number][]).map(([lo, la]) => enu(lo, la));
  const inside = (x: number, y: number) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const hs: number[] = [];
  for (let y = -half; y <= half; y += 0.5) for (let x = -half; x <= half; x += 0.5) if (inside(x, y)) { const z = zAt(x, y); if (Number.isFinite(z)) hs.push(z - groundZ); }
  hs.sort((a, b) => a - b);
  const q = (f: number) => hs[Math.min(hs.length - 1, Math.floor(hs.length * f))];
  stats = { cells: hs.length, p10: q(0.1), p50: q(0.5), p90: q(0.9), max: hs[hs.length - 1] };
}

// the picture
const three = dirname(dirname(createRequire(import.meta.url).resolve('three')));
const byId = new Map(got.tiles.map((t) => [t.id, t]));
const outlines = (spec.outlines ?? []).map((o: any) => ({ ...o, ring: (o.ring as [number, number][]).map(([lo, la]) => enu(lo, la)) }));
const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
window.draw = async (job) => {
  const [W, H] = job.size;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H); renderer.setPixelRatio(1); document.body.appendChild(renderer.domElement);
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/'))
    .setKTX2Loader(new KTX2Loader().setTranscoderPath('/three/examples/jsm/libs/basis/').detectSupport(renderer));
  const enu = new THREE.Matrix4().fromArray(job.enu), yUp = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xffffff);
  for (const t of job.tiles) {
    const g = await loader.parseAsync(await (await fetch('/tile/' + t.id + '.glb')).arrayBuffer(), '');
    g.scene.matrixAutoUpdate = false;
    g.scene.matrix.copy(enu).multiply(new THREE.Matrix4().fromArray(t.transform)).multiply(yUp);
    scene.add(g.scene);
  }
  scene.traverse((o) => { if (o.isMesh) { const map = o.material.map ?? null; if (map) { map.colorSpace = THREE.SRGBColorSpace; } o.material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }); } });
  for (const o of job.outlines) {
    const c = new THREE.Color(o.colour || '#e00000');
    const mat = new THREE.LineBasicMaterial({ color: c, depthTest: false });
    const ring = o.ring.concat([o.ring[0]]);
    for (const z of [o.z0, o.z1]) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring.map(([x, y]) => new THREE.Vector3(x, y, job.groundZ + z))), mat));
    if (o.z1 > o.z0) for (const [x, y] of o.ring) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y, job.groundZ + o.z0), new THREE.Vector3(x, y, job.groundZ + o.z1)]), mat));
  }
  const cam = new THREE.PerspectiveCamera(job.camera.fov || 35, W / H, 1, 5000);
  cam.up.set(0, 0, 1);
  cam.position.set(job.camera.from[0], job.camera.from[1], job.groundZ + job.camera.from[2]);
  cam.lookAt(job.camera.to[0], job.camera.to[1], job.groundZ + job.camera.to[2]);
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};
window.ready = true;
</script>`;
const browser = await launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']);
try {
  const page = await browser.newPage();
  await page.route('http://render.local/**', async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
    const tile = path.match(/^\/tile\/(\d+)\.glb$/);
    if (tile) { const t = byId.get(Number(tile[1])); return t ? route.fulfill({ contentType: 'model/gltf-binary', body: Buffer.from(t.bytes) }) : route.fulfill({ status: 404 }); }
    if (path.startsWith('/three/') && !path.includes('..')) {
      try { const body = await readFile(join(three, path.slice('/three/'.length))); return route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', body }); }
      catch { return route.fulfill({ status: 404 }); }
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('http://render.local/', { waitUntil: 'load' });
  await page.waitForFunction(() => (window as any).ready, null, { timeout: 60_000 });
  const url = await page.evaluate((job) => (window as any).draw(job), {
    size: spec.size ?? [1600, 1100], enu: frame.matrix, tiles: got.tiles.map((t) => ({ id: t.id, transform: t.transform })),
    outlines, camera: spec.camera, groundZ,
  }) as string;
  await writeFile(outPng, Buffer.from(url.split(',')[1], 'base64'));
} finally {
  await browser.close();
}
console.log(JSON.stringify({ meshes: got.tiles.length, finestErrorM: got.finestErrorM, groundZ, heights: stats, credits: got.credits }));
