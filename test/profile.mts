/* The profile, through the server: details, password and drawings.
 *
 * The server boots on throwaway directories with a finished sheet planted and
 * accounts written in beforehand, email and Stripe off. Then:
 *
 *   - /api/profile wants an account, and lists the drawings it asked for;
 *   - name and company are saved, trimmed and capped, and can be given at
 *     sign-up;
 *   - the password changes only with the current one and the new one twice,
 *     and the old browser's session dies with it;
 *   - a drawing still waiting is cancelled from the queue; one two accounts
 *     wait on goes on for the other; a finished one cannot be cancelled;
 *   - the profile says where to write (a refund is asked for there; none is
 *     made from the page);
 *   - the operator closes an account by hand: its subscription is ended
 *     (Stripe stood in for by a local server), it is signed out and cannot
 *     sign in, and the operator reopens it.
 *
 *   npx tsx test/profile.mts
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../src/accounts.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3136, STRIPE_PORT = 3137;
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'profile-'));
const webOut = join(tmp, 'web'), accountsDir = join(tmp, 'accounts');

const jobId = randomUUID();
mkdirSync(join(webOut, jobId), { recursive: true });
writeFileSync(join(webOut, jobId, 'CONTEXT_ANALYSIS.pdf'), 'stands in for a PDF');
writeFileSync(join(webOut, 'jobs.json'), JSON.stringify([{
  id: jobId, address: '1 Test Street, Sydney NSW 2000', sheet: 'context', scale: 3000,
  rotate: 'north', template: 'flamingo', status: 'done', log: [], createdAt: Date.now(), drawnBy: 'dev',
  pdf: 'CONTEXT_ANALYSIS.pdf',
}]));
const JOB = { address: '1 Test Street, Sydney NSW 2000', sheet: 'context', scale: 3000, rotate: 'north', template: 'flamingo' };

mkdirSync(accountsDir, { recursive: true });
writeFileSync(join(accountsDir, 'accounts.json'), JSON.stringify([
  { id: randomUUID(), email: 'ann@example.com', passwordHash: await hashPassword('first password'), createdAt: Date.now(),
    stripeCustomerId: 'cus_x',
    sites: [{ key: '7 bought road sydney nsw 2000', address: '7 Bought Road, Sydney NSW 2000', until: Date.now() + 27 * 86400_000, sessions: ['cs_7'] }] },
  { id: randomUUID(), email: 'bob@example.com', passwordHash: await hashPassword('bobs password'), createdAt: Date.now(),
    stripeCustomerId: 'cus_b', subscriptionId: 'sub_b', subscriptionStatus: 'active', currentPeriodEnd: Date.now() + 27 * 86400_000 },
]));

// ---- Stripe, stood in for: a subscription that can be ended ---------------------
const stripeSaw: string[] = [];
const stripeServer = createServer((req, res) => {
  const path = (req.url ?? '').replace(/^\/v1\//, '');
  if (req.method !== 'GET') stripeSaw.push(`${req.method} ${path}`);
  const answer = (body: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  req.resume();
  req.on('end', () => {
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^subscriptions\/(\w+)$/)))
      return answer({ id: m[1], status: req.method === 'DELETE' ? 'canceled' : 'active', latest_invoice: `in_${m[1]}`, customer: 'cus_b' });
    answer({ error: { message: `nothing at ${path}` } }, 404);
  });
});
stripeServer.listen(STRIPE_PORT);

const server = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src', 'server.ts')], {
  cwd: ROOT,
  env: {
    ...process.env, PORT: String(PORT), WEB_OUT_DIR: webOut, ACCOUNTS_DIR: accountsDir,
    ACCESS_CODE: 'office-code', ADMIN_CODE: 'operator-code', ALLOW_NO_AUTH: '', WORKERS: '1',
    RESEND_API_KEY: '', EMAIL_FROM: '', SMTP_HOST: '', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '',
    STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PRICE_ID: 'price_sub', STRIPE_SITE_PRICE_ID: 'price_site',
    STRIPE_WEBHOOK_SECRET: '', STRIPE_PORTAL_LOGIN_URL: '', STRIPE_API_URL: `http://127.0.0.1:${STRIPE_PORT}/v1`,
    SITE_ANALYSIS_CONTACT: 'hi@example.com', MIRROR: 'off',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (c) => { serverLog += c; });
server.stderr.on('data', (c) => { serverLog += c; });

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

function browser(from = `10.0.0.${Math.floor(Math.random() * 250) + 1}`) {
  const jar = new Map<string, string>();
  return async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, {
      redirect: 'manual',
      ...init,
      headers: {
        'X-Forwarded-For': from,
        ...(init.headers as Record<string, string>),
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      },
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
type Browser = ReturnType<typeof browser>;
const post = (b: Browser, path: string, body: unknown, headers: Record<string, string> = {}) =>
  b(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const me = async (b: Browser) => (await b('/api/me')).json();

const profile = async (b: Browser) => (await b('/api/profile')).json();

try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error(`server never answered:\n${serverLog}`);

  const nobody = browser();
  check('the profile wants an account', (await nobody('/api/profile')).status === 401);
  check('…and so does saving one', (await post(nobody, '/api/profile', { name: 'x' })).status === 401);
  check('the page itself is served', (await nobody('/profile')).status === 200);

  const ann = browser();
  check('ann signs in', (await post(ann, '/api/login', { email: 'ann@example.com', password: 'first password' })).status === 200);
  let p = await profile(ann);
  check('a new profile lists no drawings', Array.isArray(p.jobs) && p.jobs.length === 0, JSON.stringify(p));

  // ---- details
  const saved = await (await post(ann, '/api/profile', { name: '  Ann   Smith ', company: 'A'.repeat(200) })).json();
  check('name saved, spaces tidied', saved.name === 'Ann Smith', JSON.stringify(saved));
  check('company capped at 80', saved.company.length === 80);
  await post(ann, '/api/profile', { name: 'Ann Smith', company: '' });
  p = await profile(ann);
  check('an empty company is no company', p.company === '' && p.name === 'Ann Smith');

  // Given at sign-up, they are on the new account from the start; neither is needed.
  const cy = browser();
  check('a sign-up with a name and a firm',
    (await post(cy, '/api/signup', { email: 'cy@example.com', password: 'cys password', name: ' Cy  Young ', company: 'Young & Co' })).status === 201);
  const pc = await profile(cy);
  check('…has them on its profile', pc.name === 'Cy Young' && pc.company === 'Young & Co', JSON.stringify([pc.name, pc.company]));
  const dee = browser();
  check('a sign-up without them', (await post(dee, '/api/signup', { email: 'dee@example.com', password: 'dees password' })).status === 201);
  const pd = await profile(dee);
  check('…has neither', pd.name === '' && pd.company === '', JSON.stringify([pd.name, pd.company]));

  // ---- drawings
  check('a drawing reused for ann lands in her list', (await post(ann, '/api/jobs', JOB)).status === 200);
  p = await profile(ann);
  check('…ready, with its PDF', p.jobs.length === 1 && p.jobs[0].status === 'done' && p.jobs[0].pdf === true, JSON.stringify(p.jobs));
  check('…and the day it is kept to, about a week on',
    p.jobs[0].keptUntil > Date.now() + 6 * 86400_000 && p.jobs[0].keptUntil < Date.now() + 8 * 86400_000, String(p.jobs[0].keptUntil));
  check('…not unlocked, an address she has not bought', p.jobs[0].unlockedUntil === undefined);
  check('the address she bought has no drawing yet', p.sites.length === 1 && p.sites[0].jobIds.length === 0, JSON.stringify(p.sites));
  const bought = await (await post(ann, '/api/jobs', { ...JOB, address: '7 bought road, sydney nsw 2000' })).json();
  p = await profile(ann);
  check('a drawing of it says to when it is unlocked, however the address was typed',
    p.jobs.find((j: any) => j.jobId === bought.id)?.unlockedUntil === p.sites[0].until && p.sites[0].jobIds.includes(bought.id), JSON.stringify(p.sites));
  await post(ann, `/api/jobs/${bought.id}/cancel`, {});
  check('a finished drawing cannot be cancelled', (await post(ann, `/api/jobs/${jobId}/cancel`, {})).status === 409);
  check('…nor one that is not hers', (await post(ann, `/api/jobs/${randomUUID()}/cancel`, {})).status === 404);
  const kept = JSON.parse(readFileSync(join(webOut, 'jobs.json'), 'utf8')).find((j: any) => j.id === jobId);
  check('a drawing an account asked for is kept the longer while', kept?.kept === true);

  // Two new drawings with one worker: the first is drawn, the second waits.
  const first = await (await post(ann, '/api/jobs', { ...JOB, address: '2 Test Street, Sydney NSW 2000' })).json();
  const second = await (await post(ann, '/api/jobs', { ...JOB, address: '3 Test Street, Sydney NSW 2000' })).json();
  p = await profile(ann);
  const row = (id: string) => p.jobs.find((j: any) => j.jobId === id);
  check('the waiting one is listed as queued', row(second.id)?.status === 'queued', JSON.stringify(row(second.id)));

  // bob asks for the same waiting drawing: one job, two askers.
  const bob = browser();
  await post(bob, '/api/login', { email: 'bob@example.com', password: 'bobs password' });
  const joined = await (await post(bob, '/api/jobs', { ...JOB, address: '3 Test Street, Sydney NSW 2000' })).json();
  check('bob joins the same job', joined.id === second.id, JSON.stringify(joined));
  check('ann cancels it', (await post(ann, `/api/jobs/${second.id}/cancel`, {})).status === 200);
  p = await profile(ann);
  check('…it shows cancelled for her', row(second.id)?.status === 'canceled');
  const forBob = (await profile(bob)).jobs.find((j: any) => j.jobId === second.id);
  check('…and still waits for bob', forBob?.status === 'queued', JSON.stringify(forBob));
  check('bob cancels it too', (await post(bob, `/api/jobs/${second.id}/cancel`, {})).status === 200);
  const job2 = await (await ann(`/api/jobs/${second.id}`)).json();
  check('…and now it is out of the queue', job2.status === 'error' && job2.error === 'canceled', JSON.stringify(job2));

  const c1 = await post(ann, `/api/jobs/${first.id}/cancel`, {});
  const j1 = await (await ann(`/api/jobs/${first.id}`)).json();
  if (c1.status === 200) {
    for (let i = 0; i < 20; i++) {
      const s = await (await ann(`/api/jobs/${first.id}`)).json();
      if (s.status !== 'running') { Object.assign(j1, s); break; }
      await new Promise((r) => setTimeout(r, 250));
    }
    check('the one being drawn is stopped', j1.status === 'error' && j1.error === 'canceled', JSON.stringify(j1));
  } else {
    check('the one being drawn had already ended (no network here)', c1.status === 409, String(c1.status));
  }

  // ---- password
  const old = browser();
  await post(old, '/api/login', { email: 'ann@example.com', password: 'first password' });
  check('mismatched new passwords are refused',
    (await post(ann, '/api/profile/password', { current: 'first password', password: 'second password', again: 'second passwurd' })).status === 400);
  check('a wrong current password is refused',
    (await post(ann, '/api/profile/password', { current: 'not it', password: 'second password', again: 'second password' })).status === 403);
  check('too short is refused',
    (await post(ann, '/api/profile/password', { current: 'first password', password: 'short', again: 'short' })).status === 400);
  check('the password changes',
    (await post(ann, '/api/profile/password', { current: 'first password', password: 'second password', again: 'second password' })).status === 200);
  check('…this browser stays signed in', (await ann('/api/profile')).status === 200);
  check('…the other browser is signed out', (await old('/api/profile')).status === 401);
  check('…and the new password signs in',
    (await post(browser(), '/api/login', { email: 'ann@example.com', password: 'second password' })).status === 200);

  // ---- contact: where a refund is asked for; the page makes none itself
  p = await profile(ann);
  check('the profile says where to write', p.contact === 'mailto:hi@example.com', String(p.contact));
  check('…lists what is unlocked', p.sites.length === 1 && p.sites[0].address === '7 Bought Road, Sydney NSW 2000', JSON.stringify(p.sites));
  check('…and offers no refund of its own',
    p.refundable === undefined && (await post(ann, '/api/profile/refund', { what: 'site', address: '7 Bought Road, Sydney NSW 2000' })).status === 404);
  check('…so Stripe is sent nothing', stripeSaw.length === 0, stripeSaw.join(', '));

  // ---- the operator closes an account by hand, and reopens it
  const op = browser();
  check('the operator signs in', (await post(op, '/api/login', { code: 'operator-code', gate: 'admin' })).status === 200);
  check('nobody else can close an account', (await post(ann, '/api/status/account', { email: 'bob@example.com', closed: true })).status === 403);
  check('an unknown email is said so', (await post(op, '/api/status/account', { email: 'nobody@example.com', closed: true })).status === 404);
  check('the operator closes bob\'s', (await post(op, '/api/status/account', { email: 'bob@example.com', closed: true })).status === 200);
  check('…its subscription is ended, so it is not charged again', stripeSaw.includes('DELETE subscriptions/sub_b'), stripeSaw.join(', '));
  check('…its browser is signed out', (await bob('/api/profile')).status === 401);
  const shut = await post(browser(), '/api/login', { email: 'bob@example.com', password: 'bobs password' });
  check('…and it cannot sign in, and is told where to write',
    shut.status === 403 && /closed.*hi@example\.com/.test((await shut.json()).error));
  let closed = (await (await op('/api/status')).json()).closed;
  check('it is listed on the status view', closed.length === 1 && closed[0].email === 'bob@example.com' && closed[0].closedAt > 0, JSON.stringify(closed));
  check('nobody else can reopen it', (await post(ann, '/api/status/account', { email: 'bob@example.com', closed: false })).status === 403);
  check('the operator reopens it', (await post(op, '/api/status/account', { email: 'bob@example.com', closed: false })).status === 200);
  closed = (await (await op('/api/status')).json()).closed;
  check('…it signs in again, and is off the list',
    (await post(browser(), '/api/login', { email: 'bob@example.com', password: 'bobs password' })).status === 200 && closed.length === 0, JSON.stringify(closed));
} catch (e) {
  console.log(`  FAIL ${e}`);
  failures += 1;
} finally {
  server.kill();
  stripeServer.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (failures) { console.log(`\n${failures} failed\n${serverLog.slice(-3000)}`); process.exit(1); }
console.log('\nall passed');
