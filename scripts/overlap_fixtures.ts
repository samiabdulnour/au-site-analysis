// Make the overlap test's fixture for a site (test/fixtures/overlap/<site>.json.gz) from a kept feasibility bundle.
//   KEEP_BUNDLE=1 npm run generate -- "<address>" --type feasibility      (once)
//   npx tsx scripts/overlap_fixtures.ts <site> out/<slug> [--themes kingfisher,flamingo,heron,canary]
// The deck is composed in each style named (Kingfisher alone where none is) with a check's sink open
// (render/audit.ts), and what every 3D drawing was given is kept, its text taken out (test/overlap/fixture.ts), with
// what the floors page drew over its town, and the solar page's small axonometries as their solids. Planned with
// no unit library and in each style's own manner (the drawing's environment unset), as CI composes it.
// The deck is composed from a copy of the bundle with nothing in it read from Google's 3D meshes
// (test/overlap/openSources.ts): the buildings and their heights the open sources' as the pipeline kept their answer
// for the bundle's window (out/.cache), a made-up height where they give none, the footprints the meshes traced
// dropped and the land they shared given back. The same bundle and the same kept answer give the same file. The fixtures are published with the code:
// test/fixtures/overlap/README.md says what is in them and whose it is.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { deserialize } from 'node:v8';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFeasibilityDeck } from '../src/render/feasibilitySheet.js';
import { feasibilityFile } from '../src/pipeline.js';
import { withAudit, DRAWING_ENV, type AuditSink, type SceneCapture, type SolarCapture } from '../src/render/audit.js';
import type { AxoScene, AxoBox } from '../src/render/axonometric.js';
import { pack, unpack, sanitizeScene, type Fixture } from '../test/overlap/fixture.js';
import { cachedSources, withoutMeshes } from '../test/overlap/openSources.js';

const argv = process.argv.slice(2);
const arg = (name: string) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] : undefined; };
const [site, dir] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!site || !dir || !/^[a-z0-9-]+$/.test(site)) { console.error('usage: npx tsx scripts/overlap_fixtures.ts <site> out/<slug> [--themes kingfisher,flamingo,heron,canary]'); process.exit(1); }
const themes = (arg('themes') ?? 'kingfisher').split(',').map((t) => t.trim()).filter(Boolean);
process.env.UNIT_LIBRARY = '0';
for (const v of [...DRAWING_ENV, 'FEASIBILITY_FLOORS_MANNER']) delete process.env[v];

const { yb: kept, meta } = deserialize(await readFile(feasibilityFile(dir, 'feasibility.bundle')));
// (nothing of the meshes: see the note above)
const { yb, tally } = kept.mesh ? withoutMeshes(kept, cachedSources(kept)) : withoutMeshes(kept, { overture: null, osm: null });
if (kept.mesh) console.log(`${site}: the meshes' contributions taken out: ${tally.sourced} buildings at the open sources' heights, ${tally.madeUp} at made-up heights (${tally.setAside} of the sources' set aside), ${tally.traced} traced footprints dropped, ${tally.landShares} neighbours' land shares worked out again without them`);
const fx: Fixture = { v: 1, site, calls: [], floors: [] };
for (const theme of themes) {
  const sink: AuditSink & { scenes: SceneCapture[]; solar: SolarCapture[] } = { drawings: [], floors: [], scenes: [], solar: [] };
  const t0 = Date.now();
  withAudit(sink, () => renderFeasibilityDeck(yb, meta, { theme }));
  for (const c of sink.scenes) fx.calls.push({ theme: c.theme, env: c.env, id: c.id, box: c.box as AxoBox, scene: sanitizeScene(c.scene as AxoScene) });
  for (const rec of sink.floors) fx.floors.push({ theme, rec });
  for (const cap of sink.solar) (fx.solar ??= []).push({ theme, cap });
  console.log(`${site} ${theme}: ${sink.scenes.length} drawings, ${sink.floors.length} floors pages, ${sink.solar.length} solar axonometries, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const buf = pack(fx);
// (read back as the test will, to be sure it reads)
if (unpack(buf).calls.length !== fx.calls.length) throw new Error('the fixture does not read back');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'overlap', `${site}.json.gz`);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, buf);
console.log(`wrote ${out}, ${(buf.length / 1024).toFixed(0)} KB`);
