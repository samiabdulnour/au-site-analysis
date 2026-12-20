/* EDIT: a finished drawing's PDF, opened in Drawing Editor.
 *
 * The editor is another site, so the page reads the PDF itself and hands it
 * to the editor's tab (web/app.js, openInEditor). A finished sheet is planted
 * in a job index of its own and the server booted on it, with a stand-in for
 * the editor on a second port: a page that says it is ready and keeps what it
 * is handed, as the editor does. Then, in a browser: no session is offered no
 * EDIT; a free account's EDIT opens the editor's tab and hands it the very
 * file the download gives, stamped and under the download's name, addressed
 * to the editor's own origin, having been told meanwhile how much of it had
 * arrived; a PDF the server refuses closes the tab and says why on the page;
 * EDITOR_URL=off takes EDIT away; and where the editor's own address is
 * blocked, as some offices block its domain, the tab is sent on to its other
 * address and handed the file there: at once where the network refuses the
 * address outright, after the wait where it puts a page of its own in the
 * editor's place. Nothing is drawn and nothing leaves this machine.
 *
 * Needs Chromium: CHROMIUM_PATH, or the Playwright browsers.
 *
 *   CHROMIUM_NO_SANDBOX=1 npx tsx test/edit.mts
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { launch } from '../src/render/pdf.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3127, OFF_PORT = 3128, EDITOR_PORT = 3129, ELSEWHERE_PORT = 3130, BLOCKED_PORT = 3131, OFFICE_PORT = 3132;
const BASE = `http://127.0.0.1:${PORT}`, EDITOR = `http://127.0.0.1:${EDITOR_PORT}`;
const ELSEWHERE = `http://127.0.0.1:${ELSEWHERE_PORT}`, BLOCKED = `http://127.0.0.1:${BLOCKED_PORT}`;
const OFFICE = `http://127.0.0.1:${OFFICE_PORT}`;

const tmp = mkdtempSync(join(tmpdir(), 'edit-'));
const webOut = join(tmp, 'web');

// ---- the planted sheet ------------------------------------------------------
const jobId = randomUUID();
mkdirSync(join(webOut, jobId), { recursive: true });
const doc = await PDFDocument.create();
doc.addPage([2384, 1684]);
const clean = Buffer.from(await doc.save());
writeFileSync(join(webOut, jobId, 'CONTEXT_ANALYSIS.pdf'), clean);
writeFileSync(join(webOut, jobId, 'preview.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
writeFileSync(join(webOut, 'jobs.json'), JSON.stringify([{
  id: jobId, address: '1 Test Street, Sydney NSW 2000', sheet: 'context', scale: 3000,
  rotate: 'north', template: 'flamingo', status: 'done', log: [], createdAt: Date.now(),
  pdf: 'CONTEXT_ANALYSIS.pdf',
}]));

// ---- the editor, stood in for -----------------------------------------------
// What the editor's own page does with ?handoff=1: says it is ready, to
// whoever opened it, hears how much of the file has arrived, and takes the
// file it is answered with. This one keeps what arrived where the test can
// read it.
const STAND_IN = `<!doctype html><title>stand-in editor</title><script>
  window.got = null;
  window.told = [];
  addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== opener || !d) return;
    if (d.drawingEditor === 'progress') window.told.push({ from: e.origin, loaded: d.loaded, total: d.total });
    if (d.drawingEditor !== 'open') return;
    const f = d.files[0];
    const hash = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
    window.got = { from: e.origin, files: d.files.length, isFile: f instanceof File, name: f.name, type: f.type, size: f.size,
                   sha: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('') };
  });
  if (opener) opener.postMessage({ drawingEditor: 'ready' }, '*');
</script>`;
const standIn = (asked: string[]) => createServer((req, res) => {
  asked.push(req.url ?? '');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(STAND_IN);
});
const asked: string[] = [];
const editor = standIn(asked).listen(EDITOR_PORT, '127.0.0.1');
// The same editor at its other address (its github.io one).
const askedElsewhere: string[] = [];
const elsewhere = standIn(askedElsewhere).listen(ELSEWHERE_PORT, '127.0.0.1');
// The editor's own address on a network that blocks it: either the connection
// is refused, or the network answers with a page of its own, which says
// nothing to the page that opened it.
let blocking: 'refuse' | 'page' = 'refuse';
const blocked = createServer((req, res) => {
  if (blocking === 'refuse') return void req.socket.destroy();
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><title>Blocked</title><p>This site is blocked by your organisation.');
}).listen(BLOCKED_PORT, '127.0.0.1');

// ---- the servers: one that offers EDIT, one told not to ---------------------
let serverLog = '';
const boot = (port: number, editorUrl: string, elsewhereUrl = 'off'): ChildProcess => {
  const s = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), WEB_OUT_DIR: webOut, ACCOUNTS_DIR: join(tmp, `accounts-${port}`),
      ACCESS_CODE: 'office-code', ADMIN_CODE: '', ALLOW_NO_AUTH: '', EDITOR_URL: editorUrl,
      EDITOR_ELSEWHERE_URL: elsewhereUrl,
      STRIPE_SECRET_KEY: '', STRIPE_PRICE_ID: '', STRIPE_SITE_PRICE_ID: '', RESEND_API_KEY: '', SMTP_HOST: '',
      TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  s.stdout!.on('data', (c) => { serverLog += c; });
  s.stderr!.on('data', (c) => { serverLog += c; });
  return s;
};
const servers = [boot(PORT, `${EDITOR}/`, `${ELSEWHERE}/`), boot(OFF_PORT, 'off', `${ELSEWHERE}/`), boot(OFFICE_PORT, `${BLOCKED}/`, `${ELSEWHERE}/`)];
const up = async (port: number) => {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://127.0.0.1:${port}/robots.txt`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the server on ${port} never answered:\n${serverLog}`);
};

let failures = 0;
function check(label: string, ok: boolean, detail: unknown = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  if (!ok) failures += 1;
}

const browser = await launch();
try {
  await Promise.all([up(PORT), up(OFF_PORT), up(OFFICE_PORT)]);

  // ---- what the server says ---------------------------------------------------
  const anonJob = await (await fetch(`${BASE}/api/jobs/${jobId}`)).json();
  check('no session: the job names no editor, as it offers no PDF', anonJob.editor === null && anonJob.grants?.pdf === false, anonJob);
  const code = { cookie: (await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'office-code' }) })).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  const heldJob = await (await fetch(`${BASE}/api/jobs/${jobId}`, { headers: code })).json();
  check('a session that may have the PDF is told where the editor is', heldJob.editor === `${EDITOR}/`, heldJob.editor);
  check('…and where it is on a network that blocks that', heldJob.editorElsewhere === `${ELSEWHERE}/`, heldJob.editorElsewhere);
  check('no session: nor the other address', anonJob.editorElsewhere === null, anonJob.editorElsewhere);
  const offCode = { cookie: (await fetch(`http://127.0.0.1:${OFF_PORT}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'office-code' }) })).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  const offJob = await (await fetch(`http://127.0.0.1:${OFF_PORT}/api/jobs/${jobId}`, { headers: offCode })).json();
  check('EDITOR_URL=off: the same session is offered the PDF and no editor', offJob.editor === null && offJob.editorElsewhere === null && offJob.grants?.pdf === true, offJob);

  // ---- no session, in the browser ---------------------------------------------
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(`${BASE}/?job=${jobId}`);
  await guestPage.getByRole('button', { name: 'sign up free to download the pdf' }).waitFor({ timeout: 20_000 });
  check('no session: the page has no EDIT', await guestPage.getByRole('button', { name: 'edit pdf', exact: true }).count() === 0);
  await guest.close();

  // ---- a free account ---------------------------------------------------------
  const ctx = await browser.newContext();
  const signed = await ctx.request.post(`${BASE}/api/signup`, { data: { email: 'free@example.com', password: 'long enough' } });
  check('a free account is made', signed.status() === 201, signed.status());
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?job=${jobId}`);
  const edit = page.getByRole('button', { name: 'edit pdf', exact: true });
  await edit.waitFor({ timeout: 20_000 });
  check('free: EDIT PDF sits beside the download', await page.getByRole('link', { name: 'download pdf · watermarked' }).count() === 1);

  const download = await ctx.request.get(`${BASE}/api/jobs/${jobId}/pdf?download`);
  const downloaded = await download.body();
  const [tab] = await Promise.all([ctx.waitForEvent('page'), edit.click()]);
  await tab.waitForFunction(() => (window as any).got !== null, null, { timeout: 30_000 });
  const got = await tab.evaluate(() => (window as any).got);
  check('EDIT opens the editor in a new tab, saying a file is coming', asked.some((u) => u === '/?handoff=1'), asked);
  check('the editor is handed one PDF file', got.files === 1 && got.isFile && got.type === 'application/pdf', got);
  check('…from the site\'s own origin', got.from === BASE, got.from);
  check('…the file the download gives, byte for byte', got.sha === createHash('sha256').update(downloaded).digest('hex') && got.size === downloaded.length, { got: got.size, download: downloaded.length });
  check('…stamped, as a free account\'s is', !downloaded.equals(clean) && (await PDFDocument.load(downloaded, { ignoreEncryption: true })).getPageCount() === 1);
  check('the download says how long it is, for the progress to measure against', Number(download.headers()['content-length']) === downloaded.length, download.headers()['content-length']);
  const told = await tab.evaluate(() => (window as any).told) as { from: string; loaded: number; total: number }[];
  check('the editor is told how much has arrived, from the site\'s origin', told.length > 0 && told.every((t) => t.from === BASE && t.total === downloaded.length && t.loaded <= t.total), told);
  check('…ending with all of it, before the file itself', told.length > 0 && told[told.length - 1].loaded === downloaded.length && told.every((t, i) => i === 0 || t.loaded >= told[i - 1].loaded), told);
  check('…under the download\'s name', got.name === 'CONTEXT_ANALYSIS_1_TEST_STREET_SYDNEY_NSW_2000.pdf' && download.headers()['content-disposition'].includes(got.name), got.name);
  await page.waitForFunction(() => [...document.querySelectorAll('#links button')].some((b) => b.textContent === 'edit pdf' && !(b as HTMLButtonElement).disabled));
  check('EDIT is there to press again, with nothing to say', await page.locator('#error').textContent() === '');
  check('an editor that answers is not sent on to its other address', askedElsewhere.length === 0, askedElsewhere);
  await tab.close();

  // ---- a PDF the server refuses -----------------------------------------------
  // The session ends between the drawing and the press: the editor's tab is
  // not left open on nothing, and the page says what the server said.
  await ctx.clearCookies();
  const [refused] = await Promise.all([ctx.waitForEvent('page'), edit.click()]);
  await page.waitForFunction(() => document.getElementById('error')!.textContent !== '', null, { timeout: 30_000 });
  check('a refused PDF is said on the page', /account/i.test(await page.locator('#error').textContent() ?? ''), await page.locator('#error').textContent());
  await refused.waitForEvent('close', { timeout: 5000 }).catch(() => {});
  check('…and the editor\'s empty tab is closed', refused.isClosed());
  check('…with EDIT back as it was', await edit.textContent() === 'edit pdf' && !(await edit.isDisabled()));
  await ctx.close();

  // ---- an office that blocks the editor's domain --------------------------------
  // The same press, on a server whose editor is at the blocked address.
  const office = await browser.newContext();
  const officeSigned = await office.request.post(`${OFFICE}/api/signup`, { data: { email: 'office@example.com', password: 'long enough' } });
  check('office: a free account is made', officeSigned.status() === 201, officeSigned.status());
  const officePage = await office.newPage();
  await officePage.goto(`${OFFICE}/?job=${jobId}`);
  const officeEdit = officePage.getByRole('button', { name: 'edit pdf', exact: true });
  await officeEdit.waitFor({ timeout: 20_000 });
  const officeDownload = await (await office.request.get(`${OFFICE}/api/jobs/${jobId}/pdf?download`)).body();
  const officeSha = createHash('sha256').update(officeDownload).digest('hex');
  for (const how of ['refuse', 'page'] as const) {
    blocking = how;
    askedElsewhere.length = 0;
    const pressed = Date.now();
    const [sent] = await Promise.all([office.waitForEvent('page'), officeEdit.click()]);
    await sent.waitForURL((u) => u.origin === ELSEWHERE, { timeout: 30_000 }).catch(() => {});
    await sent.waitForFunction(() => (window as any).got !== null, null, { timeout: 30_000 }).catch(() => {});
    const took = Date.now() - pressed;
    const handed = sent.isClosed() ? null : await sent.evaluate(() => (window as any).got).catch(() => null);
    const label = how === 'refuse' ? 'office, the address refused' : 'office, a page of the network\'s own';
    check(`${label}: the same tab is sent on to the editor's other address, saying a file is coming`, askedElsewhere.includes('/?handoff=1'), askedElsewhere);
    check(`${label}: …and handed the download's own file there, from the site's origin`, handed?.sha === officeSha && handed?.from === OFFICE, handed);
    check(how === 'refuse' ? `${label}: …at once, not after the wait` : `${label}: …after the wait`,
      how === 'refuse' ? took < 8000 : took >= 9000, `${took} ms`);
    await officePage.waitForFunction(() => [...document.querySelectorAll('#links button')].some((b) => b.textContent === 'edit pdf' && !(b as HTMLButtonElement).disabled));
    check(`${label}: nothing to say on the page`, await officePage.locator('#error').textContent() === '', await officePage.locator('#error').textContent());
    if (!sent.isClosed()) await sent.close();
  }
  await office.close();
} finally {
  await browser.close();
  for (const s of servers) s.kill();
  editor.close(); elsewhere.close(); blocked.close();
  rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed. Server log:\n${serverLog}`);
  process.exit(1);
}
console.log('\nedit: the editor is handed the download\'s own file, and only by a session that may have it; all checks pass');
