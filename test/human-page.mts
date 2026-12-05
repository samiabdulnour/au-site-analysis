/* The human check on the page, when it goes wrong where nobody can see.
 *
 * The widget is invisible unless Cloudflare needs a click, so a check that
 * hands over a stale token, fails in silence, or was never drawn because the
 * page still thought it held a session left the server saying "confirm you are
 * human" over a page with nothing on it to confirm with (web/app.js,
 * humanCheck). Here the server is booted with Cloudflare's siteverify stood
 * in for, and the page is opened in a browser with Cloudflare's script stood
 * in for too: a widget that does as each case tells it. Then GENERATE,
 * pressed once: a stale token is tried again with a fresh one and nothing is
 * said of it; a session that has lapsed is found out, the widget drawn and the
 * request sent again; a check asking for a click holds the request until the
 * box is ticked; and a check that never answers ends with the server's words
 * beside a widget in the open. The account form's widget comes into the open
 * the same way. The ceiling on guests' sheets is 0, so a token that passes
 * meets it and nothing is ever drawn. Nothing leaves this machine.
 *
 * Needs Chromium: CHROMIUM_PATH, or the Playwright browsers.
 *
 *   CHROMIUM_NO_SANDBOX=1 npx tsx test/human-page.mts
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import { launch } from '../src/render/pdf.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3136, CF_PORT = 3137;
const BASE = `http://127.0.0.1:${PORT}`;
const SITE_KEY = 'site-key-for-tests', SECRET = 'secret-for-tests', GOOD = 'good-token';
const ADDRESS = '26-30 Campsie St, Campsie NSW 2194';

const tmp = mkdtempSync(join(tmpdir(), 'human-page-'));

// ---- Cloudflare's siteverify, stood in for ------------------------------------
const cf = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const f = new URLSearchParams(body);
    const success = f.get('secret') === SECRET && f.get('response') === GOOD;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(success ? { success } : { success, 'error-codes': ['timeout-or-duplicate'] }));
  });
});
cf.listen(CF_PORT);

// ---- Cloudflare's script, stood in for ----------------------------------------
// window.tsPlan is what each check in turn does, the last one for good:
// 'pass' hands over a good token, 'stale' one siteverify refuses, 'ask' wants
// its box ticked, 'dead' fails in silence. window.tsDrawn keeps how each
// widget was asked to appear.
const STAND_IN = `
window.tsDrawn = [];
window.turnstile = (() => {
  const widgets = [];
  function begin(w) {
    w.box.textContent = '';
    const plan = window.tsPlan;
    const what = plan.length > 1 ? plan.shift() : plan[0];
    setTimeout(() => {
      if (w.gone) return;
      if (what === 'pass') w.o.callback('${GOOD}');
      else if (what === 'stale') w.o.callback('a-token-gone-stale');
      else if (what === 'dead') w.o['error-callback']('300030');
      else if (what === 'ask') {
        const tick = document.createElement('button');
        tick.type = 'button'; tick.id = 'tick'; tick.textContent = 'Verify you are human';
        tick.onclick = () => { w.box.textContent = ''; w.o['after-interactive-callback'](); w.o.callback('${GOOD}'); };
        w.box.append(tick);
        w.o['before-interactive-callback']();
      }
    }, 20);
  }
  return {
    render(box, o) { const w = { box, o }; widgets.push(w); window.tsDrawn.push(o.appearance); begin(w); return widgets.length - 1; },
    reset(id) { begin(widgets[id]); },
    remove(id) { widgets[id].gone = true; widgets[id].box.textContent = ''; },
  };
})();`;

// ---- the server ---------------------------------------------------------------
const server = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
  cwd: ROOT,
  env: {
    ...process.env, PORT: String(PORT), WEB_OUT_DIR: join(tmp, 'web'), ACCOUNTS_DIR: join(tmp, 'accounts'),
    ACCESS_CODE: 'office-code', ADMIN_CODE: '', ALLOW_NO_AUTH: '',
    TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: SECRET,
    TURNSTILE_VERIFY_URL: `http://127.0.0.1:${CF_PORT}/siteverify`,
    RESEND_API_KEY: '', SMTP_HOST: '', STRIPE_SECRET_KEY: '', STRIPE_PRICE_ID: '', STRIPE_WEBHOOK_SECRET: '',
    GUEST_JOBS_PER_HOUR: '0',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (c) => { serverLog += c; });
server.stderr.on('data', (c) => { serverLog += c; });

let failures = 0;
function check(label: string, ok: boolean, detail: unknown = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  if (!ok) failures += 1;
}

/** The tool, opened in a browser of its own, its checks doing as `plan` says. */
async function open(browser: Browser, plan: string[], signIn = false) {
  const ctx = await browser.newContext();
  if (signIn) await ctx.request.post(`${BASE}/api/login`, { data: { code: 'office-code' } });
  const page = await ctx.newPage();
  const sent: { human: string; status: number }[] = [];
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/jobs') && r.request().method() === 'POST')
      sent.push({ human: r.request().postDataJSON().human, status: r.status() });
  });
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: STAND_IN }));
  await page.addInitScript((p) => { (window as any).tsPlan = p; }, plan);
  await page.clock.install();
  await page.goto(`${BASE}/?generate`);
  await page.locator('#address').waitFor();
  // Put there, not typed: typing would ask for suggestions.
  await page.evaluate((a) => { (document.getElementById('address') as HTMLInputElement).value = a; }, ADDRESS);
  return { ctx, page, sent };
}
const said = (page: Page) => page.evaluate(() => ({
  error: document.getElementById('error')!.textContent ?? '',
  note: document.getElementById('note')!.textContent ?? '',
  frame: document.getElementById('genHumanBar')!.className,
  hidden: (document.getElementById('genHumanBar') as HTMLElement).hidden,
  drawn: (window as any).tsDrawn ?? [],
  go: document.getElementById('goWord')!.textContent,
}));
const CEILING = /sign up free to carry on/;

const browser = await launch();
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error(`server never answered:\n${serverLog}`);

  // ---- the check passes in silence ------------------------------------------------
  {
    const { ctx, page, sent } = await open(browser, ['pass']);
    await page.waitForFunction(() => (window as any).tsDrawn?.length === 1);
    const before = await said(page);
    check('a visitor\'s widget is drawn out of sight', !before.hidden && /\bquiet\b/.test(before.frame) && before.drawn[0] === 'interaction-only', before);
    await page.locator('#go').click();
    await page.waitForFunction(() => document.getElementById('error')!.textContent);
    const s = await said(page);
    check('a good token goes with GENERATE and passes', sent.length === 1 && sent[0].human === GOOD && CEILING.test(s.error), { sent, s });
    check('…with the widget still out of sight', /\bquiet\b/.test(s.frame) && s.drawn.length === 1, s);
    await ctx.close();
  }

  // ---- a token gone stale ---------------------------------------------------------
  {
    const { ctx, page, sent } = await open(browser, ['stale', 'pass']);
    await page.waitForFunction(() => (window as any).tsDrawn?.length === 1);
    await page.locator('#go').click();
    await page.waitForFunction(() => document.getElementById('error')!.textContent);
    const s = await said(page);
    check('a stale token is refused, and the page sends again with a fresh one',
      sent.length === 2 && sent[0].status === 403 && sent[1].human === GOOD && sent[1].status === 429, sent);
    check('…saying nothing of the first refusal', CEILING.test(s.error) && !/human/i.test(s.error + s.note), s);
    check('…and the widget is in the open from then on', !/\bquiet\b/.test(s.frame) && s.drawn.at(-1) === 'always', s);
    check('the log says why the token was refused', /human check: Cloudflare refused the token from \S+ \(timeout-or-duplicate\)/.test(serverLog), serverLog.slice(-300));
    await ctx.close();
  }

  // ---- a session that lapsed while the page stood open -----------------------------
  {
    const { ctx, page, sent } = await open(browser, ['pass'], true);
    await page.waitForFunction(() => document.getElementById('signIn')!.hidden);
    const before = await said(page);
    check('signed in, there is no widget at all', before.hidden && before.drawn.length === 0, before);
    await ctx.clearCookies();
    await page.locator('#go').click();
    await page.waitForFunction(() => document.getElementById('error')!.textContent);
    const s = await said(page);
    check('the session gone, the first GENERATE is refused for want of a token', sent[0]?.human === '' && sent[0]?.status === 403, sent);
    check('…the page finds it is a visitor now, draws the widget and sends again',
      sent.length === 2 && sent[1].human === GOOD && CEILING.test(s.error) && !s.hidden && s.drawn.join() === 'always', { sent, s });
    check('…and the nav offers SIGN IN again', await page.evaluate(() => !document.getElementById('signIn')!.hidden));
    check('the log says no token came', /human check: no token from /.test(serverLog), serverLog.slice(-300));
    await ctx.close();
  }

  // ---- Cloudflare asks for a click ---------------------------------------------------
  {
    const { ctx, page, sent } = await open(browser, ['ask']);
    await page.locator('#tick').waitFor();
    check('asked for a click, the frame appears', !/\bquiet\b/.test((await said(page)).frame));
    await page.locator('#go').click();
    await page.waitForFunction(() => document.getElementById('note')!.textContent);
    const waiting = await said(page);
    check('GENERATE pressed first: nothing is sent, and the page says what it waits for',
      sent.length === 0 && /Confirm you are human, above GENERATE/.test(waiting.note), { sent, waiting });
    await page.evaluate(() => { (window as any).tsPlan = ['pass']; });
    await page.locator('#tick').click();
    await page.waitForFunction(() => document.getElementById('error')!.textContent);
    const s = await said(page);
    check('the box ticked, the request goes by itself', sent.length === 1 && sent[0].human === GOOD && CEILING.test(s.error), { sent, s });
    await ctx.close();
  }

  // ---- a check that never answers ------------------------------------------------------
  {
    const { ctx, page, sent } = await open(browser, ['dead']);
    await page.waitForFunction(() => (window as any).tsDrawn?.length === 1);
    await page.locator('#go').click();
    // Two waits for a silent check, each cut short by moving the page's clock.
    for (let i = 0; i < 20 && !(await said(page)).error; i++) {
      await page.clock.fastForward(16_000);
      await page.waitForTimeout(250);
    }
    const s = await said(page);
    check('a check that never answers: the server\'s refusal is shown at last', /Confirm you are human, then press GENERATE again/.test(s.error), s);
    check('…after one try of the page\'s own', sent.length === 2 && sent.every((x) => x.human === '' && x.status === 403), sent);
    check('…beside a widget in the open, to confirm with', !s.hidden && !/\bquiet\b/.test(s.frame) && s.drawn.at(-1) === 'always', s);
    check('…and GENERATE is there to press again', s.go === 'GENERATE', s);
    await ctx.close();
  }

  // ---- the account form: the same widget, the same way out --------------------------------
  {
    const { ctx, page } = await open(browser, ['stale', 'pass']);
    await page.goto(`${BASE}/?signup`);
    await page.locator('#email').fill('gail@example.com');
    await page.locator('#code').fill('gail\'s password');
    await page.waitForFunction(() => (window as any).tsDrawn?.length === 1);
    await page.locator('#authGo').click();
    await page.waitForFunction(() => document.getElementById('authError')!.textContent);
    const frame = () => page.evaluate(() => ({
      error: document.getElementById('authError')!.textContent,
      frame: document.getElementById('humanBar')!.className,
      drawn: (window as any).tsDrawn,
    }));
    const refused = await frame();
    check('sign-up with a stale token is refused, and the widget comes into the open',
      /Confirm you are human, then sign up again/.test(refused.error ?? '') && !/\bquiet\b/.test(refused.frame) && refused.drawn.at(-1) === 'always', refused);
    await page.locator('#authGo').click();
    await page.locator('#address').waitFor({ state: 'visible' });
    check('…and pressed again, with a fresh token, the account is made',
      (await (await ctx.request.get(`${BASE}/api/me`)).json()).account?.email === 'gail@example.com');
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
  cf.close();
  rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed. Server log:\n${serverLog}`);
  process.exit(1);
}
console.log('\nall checks passed');
