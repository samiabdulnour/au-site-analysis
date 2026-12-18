/* The time left GENERATE shows while a drawing is made (src/lib/jobTime.ts, src/server.ts, web/app.js).
 *
 * A drawing's expected length is the median of what drawings of its kind took here lately, a default until there
 * are three; the job page carries it with how far into it the server is; and the page says the time left the way a
 * person would and fills GENERATE steadily to nine tenths, never to the end. The server is booted on a planted job
 * index and nothing is drawn; the page is opened in a browser with its job answers stubbed.
 *
 *   npx tsx test/job-time.mts
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { typicalSeconds, DEFAULT_SECONDS } from '../src/lib/jobTime.js';
import { launch } from '../src/render/pdf.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3137;
const BASE = `http://127.0.0.1:${PORT}`;

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

// ---- the expected length -----------------------------------------------------------------------
const T0 = Date.parse('2026-12-18T09:00:00Z');
const took = (sheet: any, seconds: number, i: number, status = 'done') =>
  ({ sheet, status, startedAt: T0 + i * 600_000, finishedAt: T0 + i * 600_000 + seconds * 1000 });
{
  check('nothing timed yet: the default', typicalSeconds('slides', []) === DEFAULT_SECONDS.slides);
  check('two timed are not enough', typicalSeconds('site', [took('site', 30, 0), took('site', 40, 1)]) === DEFAULT_SECONDS.site);
  check('the median of what drawings of the kind took, one slow outlier not counted against it',
    typicalSeconds('context', [took('context', 60, 0), took('context', 80, 1), took('context', 100, 2), took('context', 900, 3)]) === 90);
  check('other kinds and failed drawings are left out',
    typicalSeconds('site', [took('site', 50, 0), took('site', 70, 1), took('site', 60, 2), took('context', 999, 3), took('site', 999, 4, 'error')]) === 60);
  const many = Array.from({ length: 30 }, (_, i) => took('summary', i < 15 ? 500 : 40, i));
  check('only the recent ones count', typicalSeconds('summary', many) === 40);
}

// ---- the server, on a planted job index ----------------------------------------------------------
const tmp = mkdtempSync(join(tmpdir(), 'job-time-'));
const webOut = join(tmp, 'web'), accountsDir = join(tmp, 'accounts');
const ids = [0, 1, 2, 3].map(() => randomUUID());
const durations = [60, 80, 100, 900];
for (const id of ids) {
  mkdirSync(join(webOut, id), { recursive: true });
  writeFileSync(join(webOut, id, 'CONTEXT_ANALYSIS.pdf'), '%PDF-1.4\n%%EOF\n');
}
writeFileSync(join(webOut, 'jobs.json'), JSON.stringify(ids.map((id, i) => ({
  id, address: `${i + 1} Timed Street, Sydney NSW 2000`, sheet: 'context', scale: 3000, rotate: 'north', template: 'flamingo',
  status: 'done', log: [], createdAt: Date.now() - 3_600_000, startedAt: Date.now() - 3_000_000 + i * 1000,
  finishedAt: Date.now() - 3_000_000 + i * 1000 + durations[i] * 1000, drawnBy: 'dev', pdf: 'CONTEXT_ANALYSIS.pdf',
}))));

let server: ChildProcess | undefined;
let serverLog = '';
try {
  server = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), WEB_OUT_DIR: webOut, ACCOUNTS_DIR: accountsDir,
      ACCESS_CODE: 'office-code', ADMIN_CODE: 'operator-code', ALLOW_NO_AUTH: '',
      TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', GUEST_JOBS_PER_HOUR: '0',
      STRIPE_SECRET_KEY: '', STRIPE_PRICE_ID: '', STRIPE_WEBHOOK_SECRET: '', UPSTREAM_DOWN: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (c) => { serverLog += c; });
  server.stderr!.on('data', (c) => { serverLog += c; });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error(`server never answered:\n${serverLog}`);

  const page = await (await fetch(`${BASE}/api/jobs/${ids[0]}`)).json();
  check('the job page carries the expected length from the drawings timed here', page.expectedSeconds === 90, JSON.stringify(page));
  check('…and nothing elapsed or left for a drawing that is done', page.elapsedSeconds === 0 && page.etaSeconds === 0, JSON.stringify(page));

  // ---- the page's words and fill ---------------------------------------------------------------
  const browser = await launch();
  try {
    const tab = await browser.newPage();
    await tab.goto(BASE + '/');
    const said = await tab.evaluate(() => [300, 130, 74, 40, 14, -20].map((s) => (window as any).timeLeft(s)));
    check('the time left in words', JSON.stringify(said) === JSON.stringify(
      ['about 5 min left', 'about 2 min left', 'under a minute left', 'under a minute left', 'nearly done', 'nearly done']), JSON.stringify(said));
    const fills = await tab.evaluate(() => [0, 45, 90, 180, 9000].map((s) => (window as any).timeFraction(s, 90)));
    check('the fill: steady to nine tenths at the expected length, then slower, never full',
      fills[0] === 0 && Math.abs(fills[1] - 0.45) < 1e-9 && Math.abs(fills[2] - 0.9) < 1e-9 && fills[3] > 0.9 && fills[3] < fills[4] && fills[4] < 0.981,
      JSON.stringify(fills));

    // A drawing that is running, 50 s into an expected 170 s: GENERATE says two minutes left and counts down.
    const job = randomUUID();
    await tab.route(`**/api/jobs/${job}`, (r) => r.fulfill({ json: {
      id: job, address: '1 Running Street', status: 'running', sheet: 'context', log: [], grants: {},
      queuePosition: 0, etaMinutes: 2, expectedSeconds: 170, elapsedSeconds: 50, etaSeconds: 120 } }));
    await tab.evaluate((id) => { (window as any).startOutput('drawing'); (window as any).poll(id); }, job);
    await tab.waitForFunction(() => document.getElementById('goWord')!.textContent!.includes('left'), null, { timeout: 5000 });
    const word = await tab.textContent('#goWord');
    check('GENERATE says the time left while the drawing runs', word === 'drawing · about 2 min left', String(word));
    const width = await tab.evaluate(() => parseFloat(document.getElementById('goFill')!.style.width));
    check('…and its yellow is that far along', width > 25 && width < 29, String(width));

    // Queued behind others: the wait, in the same words (a page of its own, the running drawing's polls left behind).
    const queued = randomUUID();
    await tab.close();
    const tab2 = await browser.newPage();
    await tab2.goto(BASE + '/');
    await tab2.route(`**/api/jobs/${queued}`, (r) => r.fulfill({ json: {
      id: queued, address: '2 Waiting Street', status: 'queued', sheet: 'context', log: [], grants: {},
      queuePosition: 3, etaMinutes: 7, expectedSeconds: 90, elapsedSeconds: 0, etaSeconds: 400 } }));
    await tab2.evaluate((id) => { (window as any).startOutput('queued'); (window as any).poll(id); }, queued);
    await tab2.waitForFunction(() => document.getElementById('goWord')!.textContent!.startsWith('queued ·'), null, { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 1500));
    const waiting = await tab2.textContent('#goWord');
    check('queued, it says how many are ahead and the time left, and the clock does not overwrite it', waiting === 'queued · 2 ahead · about 7 min left', String(waiting));
  } finally {
    await browser.close();
  }
} finally {
  if (server && server.exitCode === null) {
    const gone = new Promise((r) => server!.once('exit', r));
    server.kill();
    await gone;
  }
  rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed. Server log:\n${serverLog.slice(-3000)}`);
  process.exit(1);
}
console.log('\njob-time: GENERATE says how long is left; all checks pass');
