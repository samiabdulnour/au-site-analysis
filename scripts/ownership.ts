// Who owns the block: an A3 sheet of the holdings round a site, each filled by its number of owners, from the
// author's ownership file over the NSW cadastre. The drawing is scripts/capacity_study/ownership.py; this prints it.
//
//   npm run ownership -- examples/capacity_study/70-76-riley-street-darlinghurst.ownership.json
//   npm run ownership -- <ownership.json> --out out/ownership/<slug> [--refetch]
//
// Outputs ownership.png (4961 x 3508 px, A3 at 300 dpi) and ownership.pdf (one true A3 page, vector).

import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { launch } from '../src/render/pdf.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const config = args.find((x, i) => !x.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
if (!config) { console.error('usage: npm run ownership -- <ownership.json> [--out out/ownership/<slug>] [--refetch]'); process.exit(1); }
const slug = basename(config).replace(/\.ownership\.json$|\.json$/, '');
const out = resolve(flag('--out') ?? join(HERE, '..', 'out', 'ownership', slug));
await mkdir(out, { recursive: true });

const { stdout, stderr } = await promisify(execFile)('python3', ['-I', join(HERE, 'capacity_study', 'ownership.py'), resolve(config), out,
  ...(args.includes('--refetch') ? ['--refetch'] : [])], { maxBuffer: 64 * 1024 * 1024 });
if (stderr.trim()) console.error(stderr.trim());
console.error(stdout.trim());

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 4961, height: 3508 } });
  await page.goto(pathToFileURL(join(out, 'ownership.html')).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, 'ownership.png'), type: 'png' });
  await page.pdf({ path: join(out, 'ownership.pdf'), width: '420mm', height: '297mm', printBackground: true, pageRanges: '1' });
} finally {
  await browser.close();
}
console.log(`${join(out, 'ownership.png')}\n${join(out, 'ownership.pdf')}`);
