/* The feasibility's old name, still read wherever something from before the rename can arrive, and never written.
 *
 * The helpers (src/pipeline.ts): the old sheet name is the feasibility, a bundle or an assumptions file kept under
 * the old name is read where the new one is absent, and the log says which. The scripts: their usage says the
 * feasibility alone, and the land patch reads a bundle kept under the old name. Then the server, booted on a planted
 * job index from before the rename (a deck kept as the old sheet, its PDF and its PNGs under the old names) and a
 * batch of it: both read as the feasibility; the deck's booklet finds its cover; the PDF, the booklet, the CSV and
 * the batch's zip download as FEASIBILITY_…; a request by the old name is the feasibility, and is handed the
 * feasibility already drawn; a request now is never handed the deck drawn before, here or after a restart; and a
 * sample picture asked for by its old name is the feasibility's. Nothing is drawn, and nothing leaves this machine.
 *
 *   npx tsx test/feasibility-old-name.mts
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serialize } from 'node:v8';
import { PDFDocument } from 'pdf-lib';
import { sheetNameNow, feasibilityFile, readAssumptions } from '../src/pipeline.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3134;
const BASE = `http://127.0.0.1:${PORT}`;

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

const tmp = mkdtempSync(join(tmpdir(), 'feasibility-old-name-'));

// ---- the helpers ------------------------------------------------------------
check('the old sheet name is the feasibility', sheetNameNow('yield') === 'feasibility');
check('…and every other name is itself', sheetNameNow('feasibility') === 'feasibility' && sheetNameNow('slides') === 'slides' && sheetNameNow(undefined) === undefined);

const folder = (name: string) => { const d = join(tmp, name); mkdirSync(d, { recursive: true }); return d; };
const none = folder('none'), before = folder('before'), both = folder('both');
writeFileSync(join(before, 'yield.bundle'), 'old');
writeFileSync(join(both, 'yield.bundle'), 'old');
writeFileSync(join(both, 'feasibility.bundle'), 'new');
check('a bundle: the new name where there is none at all', feasibilityFile(none, 'feasibility.bundle') === join(none, 'feasibility.bundle'));
check('…the old name where only it is there', feasibilityFile(before, 'feasibility.bundle') === join(before, 'yield.bundle'));
check('…and the new one where both are', feasibilityFile(both, 'feasibility.bundle') === join(both, 'feasibility.bundle'));

const said: string[] = [];
const log = (m: string) => said.push(m);
check('assumptions: none beside the output, the defaults, and nothing said', await readAssumptions(none, log) === undefined && said.length === 0, said.join(' | '));
writeFileSync(join(before, 'yield_assumptions.json'), JSON.stringify({ roofAllowance: 1.5 }));
const old = await readAssumptions(before, log);
check('assumptions edited before the rename are read where there is no feasibility_assumptions.json',
  (old as { roofAllowance?: number } | undefined)?.roofAllowance === 1.5, JSON.stringify(old));
check('…and the log names the file they came from', /assumptions from yield_assumptions\.json/.test(said.join('\n')), said.join(' | '));
said.length = 0;
writeFileSync(join(both, 'yield_assumptions.json'), JSON.stringify({ roofAllowance: 1.5 }));
writeFileSync(join(both, 'feasibility_assumptions.json'), JSON.stringify({ roofAllowance: 2 }));
const now = await readAssumptions(both, log);
check('with both, feasibility_assumptions.json is the one read, and said',
  (now as { roofAllowance?: number } | undefined)?.roofAllowance === 2 && said.join('\n') === '  assumptions from feasibility_assumptions.json', said.join(' | '));

// ---- the scripts ------------------------------------------------------------
const tsx = (args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', ...args], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
for (const [script, args] of [['src/cli.ts', []], ['src/samples.ts', []], ['scripts/recompose.ts', []], ['scripts/patch_feasibility_land.ts', []]] as [string, string[]][]) {
  const r = tsx([script, ...args]);
  check(`${script}: its usage says the feasibility, and not the old name`, r.status === 1 && /usage:.*feasibility/.test(r.stderr) && !/yield/i.test(r.stderr), r.stderr.slice(-300));
}
// The land patch on a folder kept before the rename: it reads yield.bundle, then wants the report's bundle beside it,
// which this folder has not, so it stops there, before anything is fetched.
const patchDir = folder('patch');
writeFileSync(join(patchDir, 'yield.bundle'), serialize({ yb: {}, meta: {} }));
const patched = tsx(['scripts/patch_feasibility_land.ts', patchDir]);
check('the land patch reads a bundle kept under the old name', patched.status !== 0 && /slides\.bundle/.test(patched.stderr) && !/feasibility\.bundle/.test(patched.stderr), patched.stderr.slice(-300));

// ---- the server, on a job index from before the rename ------------------------
const webOut = join(tmp, 'web'), accountsDir = join(tmp, 'accounts');
const OLD_ADDRESS = '5 Old Street, Sydney NSW 2000', NEW_ADDRESS = '7 New Street, Sydney NSW 2000';
const OLD_SLUG = '5_OLD_STREET_SYDNEY_NSW_2000';
const oldId = randomUUID(), newId = randomUUID(), batchId = randomUUID();

// The deck kept before the rename: a cover and three spreads, A3 landscape, its PNGs in the old name's folder.
const deck = await PDFDocument.create();
for (let i = 0; i < 4; i++) deck.addPage([1191, 842]);
const deckPdf = Buffer.from(await deck.save());
mkdirSync(join(webOut, oldId, 'yield'), { recursive: true });
writeFileSync(join(webOut, oldId, 'PLANNING_YIELD.pdf'), deckPdf);
writeFileSync(join(webOut, oldId, 'PLANNING_YIELD.csv'), 'a,b\n1,2\n');
writeFileSync(join(webOut, oldId, 'yield', '00_cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
// A feasibility drawn since, at another address.
mkdirSync(join(webOut, newId), { recursive: true });
writeFileSync(join(webOut, newId, 'FEASIBILITY.pdf'), deckPdf);

const row = (id: string, address: string, sheet: string, pdf: string, data?: string) => ({
  id, address, sheet, scale: 3000, rotate: 'north', template: 'flamingo', status: 'done', log: [], createdAt: Date.now(), pdf, ...(data ? { data } : {}),
});
writeFileSync(join(webOut, 'jobs.json'), JSON.stringify([
  row(oldId, OLD_ADDRESS, 'yield', 'PLANNING_YIELD.pdf', 'PLANNING_YIELD.csv'),
  row(newId, NEW_ADDRESS, 'feasibility', 'FEASIBILITY.pdf'),
]));
writeFileSync(join(webOut, 'batches.json'), JSON.stringify([
  { id: batchId, createdAt: Date.now(), sheet: 'yield', entries: [{ address: OLD_ADDRESS, jobId: oldId }] },
]));

let server: ChildProcess | undefined;
let serverLog = '';
async function boot() {
  server = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), WEB_OUT_DIR: webOut, ACCOUNTS_DIR: accountsDir,
      ACCESS_CODE: 'office-code', ADMIN_CODE: 'operator-code', ALLOW_NO_AUTH: '',
      // No human check, and no sheets for guests: a request not handed a sheet already drawn is refused, never drawn.
      TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', GUEST_JOBS_PER_HOUR: '0',
      STRIPE_SECRET_KEY: '', STRIPE_PRICE_ID: '', STRIPE_WEBHOOK_SECRET: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (c) => { serverLog += c; });
  server.stderr!.on('data', (c) => { serverLog += c; });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server never answered:\n${serverLog}`);
}
async function halt() {
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server!.once('exit', r));
  server.kill();
  await gone;
}

/** A browser of its own: keeps the cookies it is given. */
function browser() {
  const jar = new Map<string, string>();
  return async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const v = pair.slice(i + 1);
      if (v) jar.set(pair.slice(0, i), v); else jar.delete(pair.slice(0, i));
    }
    return res;
  };
}
const post = (b: ReturnType<typeof browser>, path: string, body: unknown) =>
  b(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ask = (b: ReturnType<typeof browser>, address: string, sheet: string) => post(b, '/api/jobs', { address, sheet, template: 'flamingo' });

try {
  await boot();
  const anon = browser();

  const oldJob = await (await anon(`/api/jobs/${oldId}`)).json();
  check('a job kept as the old sheet reads as the feasibility', oldJob.sheet === 'feasibility', JSON.stringify(oldJob.sheet));
  const oldBatch = await (await anon(`/api/batches/${batchId}`)).json();
  check('…and so does a batch kept so', oldBatch.sheet === 'feasibility' && oldBatch.entries?.[0]?.status === 'done', JSON.stringify(oldBatch));

  const byOldName = await ask(anon, NEW_ADDRESS, 'yield');
  const byOldBody = await byOldName.json();
  check('a request by the old name is the feasibility: it is handed the feasibility already drawn',
    byOldName.status === 200 && byOldBody.reused === true && byOldBody.id === newId, `${byOldName.status} ${JSON.stringify(byOldBody)}`);
  const batchByOld = await post(anon, '/api/batches', { addresses: [NEW_ADDRESS], sheet: 'yield', template: 'flamingo' });
  const batchByOldBody = await batchByOld.json();
  const batchByOldView = batchByOld.status === 202 ? await (await anon(`/api/batches/${batchByOldBody.id}`)).json() : {};
  check('…as is a batch by the old name, with nothing to draw', batchByOld.status === 202 && batchByOldBody.queued === 0
    && batchByOldView.sheet === 'feasibility' && batchByOldView.entries?.[0]?.jobId === newId, `${batchByOld.status} ${JSON.stringify(batchByOldBody)} ${JSON.stringify(batchByOldView)}`);

  for (const sheet of ['feasibility', 'yield']) {
    const r = await ask(anon, OLD_ADDRESS, sheet);
    const body = await r.json();
    check(`a request now (as ${sheet}) is not handed the deck drawn before the rename, whose pages say the old name`,
      body.id !== oldId && r.status === 429, `${r.status} ${JSON.stringify(body)}`);
  }

  const sample = await anon('/samples/result-yield-1-flamingo.jpg');
  const sampleBytes = Buffer.from(await sample.arrayBuffer());
  check('a sample picture asked for by its old name is the feasibility\'s',
    sample.status === 200 && sampleBytes.equals(readFileSync(join(ROOT, 'web', 'samples', 'result-feasibility-1-flamingo.jpg'))), String(sample.status));

  // The office's code carries the subscription: the PDF as drawn, the booklet and the files.
  const office = browser();
  check('the office code signs in', (await post(office, '/api/login', { code: 'office-code' })).ok);
  const pdf = await office(`/api/jobs/${oldId}/pdf?download`);
  check('the deck from before downloads as FEASIBILITY_…pdf', pdf.status === 200
    && pdf.headers.get('content-disposition') === `attachment; filename="FEASIBILITY_${OLD_SLUG}.pdf"`, `${pdf.status} ${pdf.headers.get('content-disposition')}`);
  await pdf.arrayBuffer();
  const booklet = await office(`/api/jobs/${oldId}/pdf?download&print=booklet`);
  const bookletBody = Buffer.from(await booklet.arrayBuffer());
  check('…and its booklet as FEASIBILITY_…_BOOKLET_PRINT.pdf (the print, Sami 2026-12-15: two downloads)', booklet.status === 200
    && booklet.headers.get('content-disposition') === `attachment; filename="FEASIBILITY_${OLD_SLUG}_BOOKLET_PRINT.pdf"`, `${booklet.status} ${booklet.headers.get('content-disposition')}`);
  // A cover and three spreads fold into eight pages, four sides; taken for a deck with no cover, twelve pages, six.
  const sides = booklet.status === 200 ? (await PDFDocument.load(bookletBody)).getPageCount() : -1;
  check('…folded round the cover it finds in the old name\'s folder', sides === 4, `${sides} sides`);
  const data = await office(`/api/jobs/${oldId}/data`);
  check('its CSV downloads as FEASIBILITY_…csv', data.status === 200
    && data.headers.get('content-disposition') === `attachment; filename="FEASIBILITY_${OLD_SLUG}.csv"`, `${data.status} ${data.headers.get('content-disposition')}`);
  await data.arrayBuffer();
  const zip = await office(`/api/batches/${batchId}/zip`);
  const zipBody = Buffer.from(await zip.arrayBuffer());
  check('the batch from before zips it as FEASIBILITY_…pdf', zip.status === 200 && zipBody.includes(`FEASIBILITY_${OLD_SLUG}.pdf`), String(zip.status));

  // The index as the server keeps it now: the sheet under its new name, the deck's own file under its old one.
  const kept = JSON.parse(readFileSync(join(webOut, 'jobs.json'), 'utf8')).find((r: { id: string }) => r.id === oldId);
  check('the index keeps the old job as the feasibility, its PDF\'s name as it was', kept?.sheet === 'feasibility' && kept?.pdf === 'PLANNING_YIELD.pdf', JSON.stringify(kept));

  // After a restart, reading that index back, the deck from before is still not handed to a request now.
  await halt();
  await boot();
  const again = await ask(browser(), OLD_ADDRESS, 'feasibility');
  const againBody = await again.json();
  check('…and after a restart a request now is still not handed the deck from before', againBody.id !== oldId && again.status === 429, `${again.status} ${JSON.stringify(againBody)}`);
  const stillThere = await (await browser()(`/api/jobs/${oldId}`)).json();
  check('…which is still there to download, as the feasibility', stillThere.status === 'done' && stillThere.sheet === 'feasibility', JSON.stringify(stillThere));
} finally {
  await halt();
  rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed. Server log:\n${serverLog}`);
  process.exit(1);
}
console.log('\nfeasibility-old-name: the old name is read wherever it can still arrive; all checks pass');
