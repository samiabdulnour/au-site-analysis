// Accounts: an email, a password, and which side of the site they are on.
//
// One JSON file on the host volume beside the job index, written whole and
// moved into place — the same as jobs.json, for the same reason: a deploy
// landing mid-write must not lose every account to save one. A few thousand
// accounts are a few hundred kilobytes; past that, this is the module to move
// onto a database, and nothing outside it reads the file.
//
// Stripe is the record of who has paid. What is kept here is a copy, brought
// up to date by the webhook (src/billing.ts), so this file going missing
// would cost accounts their passwords but not their subscriptions.

import { randomUUID, randomBytes, scrypt, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { planOf, siteKey, UNLOCK_DAYS } from './plans.js';

export interface Account {
  id: string;
  /** Trimmed and lower-cased: the one spelling an address is matched by. */
  email: string;
  passwordHash: string;
  createdAt: number;
  stripeCustomerId?: string;
  subscriptionId?: string;
  /** Stripe's word for it: active, trialing, past_due, canceled… */
  subscriptionStatus?: string;
  /** When the period paid for ends, ms since the epoch. */
  currentPeriodEnd?: number;
  /** Sites bought one at a time. */
  sites?: SiteUnlock[];
  /**
   * When the address clicked its verification link, ms since the epoch.
   * 0 means asked and not yet clicked; absent means the account is from
   * before verification existed, which counts as verified (isVerified) —
   * shipping the feature must not lock out everyone already signed up.
   */
  emailVerified?: number;
  /** SHA-256 of the verification link's token, while one is out. */
  verifyTokenHash?: string;
  verifyTokenExp?: number;
  /** SHA-256 of the password-reset link's token, while one is out. */
  resetTokenHash?: string;
  resetTokenExp?: number;
  /** The terms of use in force when the account was made (TERMS_VERSION), and when; absent on accounts from before the terms. */
  termsVersion?: string;
  termsAcceptedAt?: number;
  /** The profile's own words, both optional: shown on the profile page only. */
  name?: string;
  company?: string;
  /** The drawings this account asked for, newest first, capped (HISTORY_MAX). */
  history?: HistoryEntry[];
  /** Refunds made from the profile page. */
  refunds?: RefundRequest[];
  /** Why the operator should look at this account ("three refunds"); kept when it is reopened. */
  flag?: string;
  /** Closed: no session, no sign-in, until the operator reopens it on /status. */
  closedAt?: number;
}

export interface HistoryEntry {
  jobId: string;
  address: string;
  sheet: string;
  template: string;
  at: number;
  /** When this account cancelled it, ms since the epoch. */
  canceledAt?: number;
}

export interface RefundRequest {
  id: string;
  /** What was paid for: the subscription, or one address. */
  what: 'subscription' | 'site';
  address?: string;
  reason: string;
  at: number;
  status: 'requested' | 'refunded' | 'declined';
}

export const HISTORY_MAX = 200;

/** A drawing asked for: first in the list, once per job. */
export function rememberJob(a: Account, e: Omit<HistoryEntry, 'at'>) {
  const rest = (a.history ?? []).filter((h) => h.jobId !== e.jobId);
  a.history = [{ ...e, at: Date.now() }, ...rest].slice(0, HISTORY_MAX);
  save();
}

/** Refunds from the last 30 days, newest first, for the operator's status view. */
export function recentRefunds(): (RefundRequest & { email: string })[] {
  const out: (RefundRequest & { email: string })[] = [];
  for (const a of accounts.values())
    for (const r of a.refunds ?? []) if (r.at > Date.now() - 30 * 86400_000) out.push({ ...r, email: a.email });
  return out.sort((x, y) => y.at - x.at);
}

/** Refunds that went through, which is what the limit counts. */
export const refundsMade = (a: Account) => (a.refunds ?? []).filter((r) => r.status === 'refunded').length;

/** Close an account: every session of it ends at once (accountFromCookie), and it cannot sign in. */
export function closeAccount(a: Account, flag?: string) {
  updateAccount(a, { closedAt: Date.now(), ...(flag ? { flag } : {}) });
}
/** Open again. A flag the refunds raised stays for the operator to see; the operator's own closing leaves none. */
export const CLOSED_BY_HAND = 'closed by the operator';
export function reopenAccount(a: Account) {
  updateAccount(a, { closedAt: undefined, ...(a.flag === CLOSED_BY_HAND ? { flag: undefined } : {}) });
}
/** Accounts flagged or closed, newest first, for the operator's status view. */
export function flaggedAccounts(): { email: string; flag: string; closedAt: number | null; refunds: number }[] {
  return [...accounts.values()]
    .filter((a) => a.flag || a.closedAt)
    .map((a) => ({ email: a.email, flag: a.flag ?? '', closedAt: a.closedAt ?? null, refunds: refundsMade(a) }))
    .sort((x, y) => (y.closedAt ?? 0) - (x.closedAt ?? 0));
}

export function requestRefund(a: Account, r: Omit<RefundRequest, 'id' | 'at' | 'status'>,
  status: RefundRequest['status'] = 'requested'): RefundRequest {
  const req: RefundRequest = { ...r, id: randomUUID(), at: Date.now(), status };
  a.refunds = [req, ...(a.refunds ?? [])].slice(0, 50);
  save();
  return req;
}

export interface SiteUnlock {
  /** siteKey(address): what a job's address is matched against. */
  key: string;
  /** As it was when bought, for the account's own list. */
  address: string;
  until: number;
  /** The Checkout sessions that paid for it, so a webhook delivered twice extends nothing. */
  sessions: string[];
  /** Those of them refunded from the profile. */
  refunded?: string[];
}

let file = '';
let secret = '';
const accounts = new Map<string, Account>();

/**
 * Load the accounts and the key sessions are signed with. The key comes from
 * SESSION_SECRET when it is set, and is otherwise made once and kept beside
 * the accounts — it has to survive a deploy, and the auto-deployer lands one
 * whenever main moves, so a key made fresh at every boot would sign everybody
 * out every few minutes.
 */
export function initAccounts(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  file = join(dir, 'accounts.json');
  loadPending(join(dir, 'pending.json'));
  secret = process.env.SESSION_SECRET?.trim() ?? '';
  if (!secret) {
    const keyFile = join(dir, 'session.secret');
    if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
    secret = readFileSync(keyFile, 'utf8').trim();
  }
  let rows: unknown;
  try { rows = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
  if (!Array.isArray(rows)) return;
  for (const r of rows as Account[]) {
    if (r && typeof r.id === 'string' && typeof r.email === 'string' && typeof r.passwordHash === 'string')
      accounts.set(r.id, r);
  }
}

function save() {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify([...accounts.values()]), { mode: 0o600 });
  renameSync(tmp, file);
}

export const normaliseEmail = (e: unknown) => String(e ?? '').trim().toLowerCase();
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const PASSWORD_MIN = 8;

export function accountById(id: string): Account | undefined { return accounts.get(id); }
export function accountByEmail(email: string): Account | undefined {
  const e = normaliseEmail(email);
  for (const a of accounts.values()) if (a.email === e) return a;
  return undefined;
}
export function accountByCustomer(customerId: string): Account | undefined {
  for (const a of accounts.values()) if (a.stripeCustomerId === customerId) return a;
  return undefined;
}

/** For the status view: how many accounts there are, and how many are on each side. */
export function accountCounts(): { total: number; subscription: number } {
  const all = [...accounts.values()];
  return { total: all.length, subscription: all.filter((a) => planOf(a) === 'subscription').length };
}

export function updateAccount(a: Account, patch: Partial<Omit<Account, 'id' | 'email'>>) {
  Object.assign(a, patch);
  save();
}

/**
 * A site paid for: unlocked for UNLOCK_DAYS from now, or from when it would
 * have run out if it is still unlocked. False when this payment was already
 * counted.
 */
export function unlockSite(a: Account, address: string, session: string): boolean {
  const sites = a.sites ?? [];
  if (sites.some((s) => s.sessions.includes(session))) return false;
  const key = siteKey(address);
  let site = sites.find((s) => s.key === key);
  if (!site) sites.push(site = { key, address, until: 0, sessions: [] });
  site.until = Math.max(site.until, Date.now()) + UNLOCK_DAYS * 86400_000;
  site.sessions.push(session);
  a.sites = sites;
  save();
  return true;
}

export const unlockedSites = (a: Account) => (a.sites ?? []).filter((s) => s.until > Date.now());
export const siteUnlocked = (a: Account, address: string) =>
  unlockedSites(a).some((s) => s.key === siteKey(address));

// ---- passwords -------------------------------------------------------------
//
// scrypt from node:crypto, so no dependency, and asynchronous: a hash takes
// tens of milliseconds, and the synchronous form would hold the event loop —
// every visitor's progress polling — for each one.

const N = 16384, R = 8, P = 1, KEYLEN = 64;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  // The parameters travel with the hash, so they can be raised later without
  // locking out every account hashed before.
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await derive(password, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));
  return got.length === want.length && timingSafeEqual(got, want);
}

// Checked against when the email matches no account, so a wrong address takes
// as long to refuse as a wrong password and the timing does not say which
// emails have accounts.
let decoy: Promise<string> | undefined;

export async function createAccount(email: string, password: string, termsVersion?: string): Promise<Account> {
  const account: Account = {
    id: randomUUID(),
    email: normaliseEmail(email),
    passwordHash: await hashPassword(password),
    createdAt: Date.now(),
    ...(termsVersion ? { termsVersion, termsAcceptedAt: Date.now() } : {}),
  };
  // Checked after the hash, not before: the hash yields the event loop, and a
  // second sign-up for the same address could have landed in the meantime.
  if (accountByEmail(account.email)) throw new Error('exists');
  accounts.set(account.id, account);
  save();
  return account;
}

export async function signIn(email: string, password: string): Promise<Account | undefined> {
  const a = accountByEmail(email);
  if (!a) {
    decoy ??= hashPassword('not a password anybody has');
    await passwordMatches(password, await decoy);
    return undefined;
  }
  return (await passwordMatches(password, a.passwordHash)) ? a : undefined;
}

// ---- emailed links: verification and password reset -------------------------
//
// Both features are one emailed link each. The account keeps only the SHA-256
// of the token in the link, so this file — and any backup of it — never holds
// anything that opens an account; the email is the secret's only copy. Lookup
// walks the accounts the way accountByEmail does: the same few thousand rows,
// and the same module to move onto a database when that stops being fine.

export const VERIFY_DAYS = 7;
export const RESET_MINUTES = 60;

const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');

/** Verified: the address clicked its link, or the account predates asking. */
export const isVerified = (a: Account) => a.emailVerified !== 0;

/** A fresh verification link's token; whatever was emailed before stops working. */
export function issueVerification(a: Account): string {
  const token = randomBytes(32).toString('hex');
  updateAccount(a, {
    emailVerified: 0,
    verifyTokenHash: tokenHash(token),
    verifyTokenExp: Date.now() + VERIFY_DAYS * 86400_000,
  });
  return token;
}

export function confirmEmail(a: Account) {
  updateAccount(a, { emailVerified: Date.now(), verifyTokenHash: undefined, verifyTokenExp: undefined });
}

/** A fresh reset link's token. Issuing one touches nothing — only using it does. */
export function issueReset(a: Account): string {
  const token = randomBytes(32).toString('hex');
  updateAccount(a, {
    resetTokenHash: tokenHash(token),
    resetTokenExp: Date.now() + RESET_MINUTES * 60_000,
  });
  return token;
}

function byToken(token: string, kind: 'verify' | 'reset'): Account | undefined {
  if (!/^[0-9a-f]{64}$/.test(token)) return undefined;
  const want = Buffer.from(tokenHash(token));
  for (const a of accounts.values()) {
    const hash = kind === 'verify' ? a.verifyTokenHash : a.resetTokenHash;
    const exp = kind === 'verify' ? a.verifyTokenExp : a.resetTokenExp;
    if (!hash || !exp || exp < Date.now()) continue;
    const got = Buffer.from(hash);
    if (got.length === want.length && timingSafeEqual(got, want)) return a;
  }
  return undefined;
}

export const accountByVerifyToken = (token: string) => byToken(token, 'verify');
export const accountByResetToken = (token: string) => byToken(token, 'reset');

/**
 * The reset link used: the new password in, the link spent. Every session
 * signed over the old hash dies with it (the cookie's signature covers its
 * tail), which is the point — whoever asked for the reset wants the browsers
 * holding the old password out. The link arriving back also proves the
 * address receives this account's mail, which is everything verification
 * asks, so an unverified account that resets its password is verified by it.
 */
export async function resetPassword(a: Account, password: string) {
  const passwordHash = await hashPassword(password);
  updateAccount(a, {
    passwordHash,
    resetTokenHash: undefined, resetTokenExp: undefined,
    emailVerified: a.emailVerified === 0 ? Date.now() : a.emailVerified,
    verifyTokenHash: undefined, verifyTokenExp: undefined,
  });
}

/**
 * A password changed from the profile, the current one given first. Like a
 * reset it signs out every other browser (the cookie covers the hash's tail);
 * the caller hands this one a fresh cookie.
 */
export async function changePassword(a: Account, current: string, next: string): Promise<boolean> {
  if (!(await passwordMatches(current, a.passwordHash))) return false;
  updateAccount(a, { passwordHash: await hashPassword(next) });
  return true;
}

// ---- sign-ups waiting on their email -----------------------------------------
//
// With email on, a sign-up is not an account until its mailbox answers: the
// address and the password's hash wait here, beside the accounts, under the
// SHA-256 of the token the emailed link carries, and the click makes the
// account. An address somebody typed but does not hold never becomes one, so
// it cannot be squatted, claimed for a listed subscription, or counted.
//
// In a file of its own, written whole like accounts.json, because the auto-
// deployer restarts the server whenever main moves and a link emailed a
// minute before must still work. Capped, so a flood of sign-ups for made-up
// addresses has a ceiling on disk as well as in the mail it may send.

export const SIGNUP_HOURS = 24;
const PENDING_MAX = 5000;

interface PendingSignup {
  email: string; passwordHash: string; tokenHash: string; exp: number;
  /** The terms in force at the form, and when: the account takes them on the click. */
  termsVersion?: string; termsAcceptedAt?: number;
}

let pendingFile = '';
/** By email: a second sign-up for the same address replaces the first, and its link. */
const pending = new Map<string, PendingSignup>();

function loadPending(path: string) {
  pendingFile = path;
  let rows: unknown;
  try { rows = JSON.parse(readFileSync(path, 'utf8')); } catch { return; }
  if (!Array.isArray(rows)) return;
  for (const r of rows as PendingSignup[]) {
    if (r && typeof r.email === 'string' && typeof r.tokenHash === 'string' && r.exp > Date.now())
      pending.set(r.email, r);
  }
}

function savePending() {
  for (const [email, p] of pending) if (p.exp <= Date.now()) pending.delete(email);
  const tmp = `${pendingFile}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify([...pending.values()]), { mode: 0o600 });
  renameSync(tmp, pendingFile);
}

/**
 * A sign-up waiting on its link; the token for the link, or undefined when
 * the waiting list is full. The password arrives already hashed, so the caller
 * can spend the same time on an address that has an account.
 */
export function startSignup(email: string, passwordHash: string, termsVersion?: string): string | undefined {
  const e = normaliseEmail(email);
  if (!pending.has(e) && pending.size >= PENDING_MAX) {
    savePending();                                   // prunes the expired first
    if (pending.size >= PENDING_MAX) return undefined;
  }
  const token = randomBytes(32).toString('hex');
  pending.set(e, {
    email: e, passwordHash, tokenHash: tokenHash(token), exp: Date.now() + SIGNUP_HOURS * 3600_000,
    ...(termsVersion ? { termsVersion, termsAcceptedAt: Date.now() } : {}),
  });
  savePending();
  return token;
}

/** The link's email never left: take its sign-up back off the list. */
export function dropSignup(email: string, token: string) {
  const p = pending.get(normaliseEmail(email));
  if (p && p.tokenHash === tokenHash(token)) { pending.delete(p.email); savePending(); }
}

/**
 * The emailed link used: the account made, verified, with the password typed
 * at sign-up. Where an account already holds the address it is that account
 * that is answered for, and one never verified takes this password — the
 * mailbox has just proved it, which nobody who signed up with it before did.
 */
export async function finishSignup(token: string): Promise<Account | undefined> {
  if (!/^[0-9a-f]{64}$/.test(token)) return undefined;
  const want = Buffer.from(tokenHash(token));
  let found: PendingSignup | undefined;
  for (const p of pending.values()) {
    const got = Buffer.from(p.tokenHash);
    if (p.exp > Date.now() && got.length === want.length && timingSafeEqual(got, want)) { found = p; break; }
  }
  if (!found) return undefined;
  pending.delete(found.email);
  savePending();
  // The agreement as it was given at the form, so the record says when.
  const terms = found.termsVersion ? { termsVersion: found.termsVersion, termsAcceptedAt: found.termsAcceptedAt } : {};
  const existing = accountByEmail(found.email);
  if (existing) {
    if (!isVerified(existing)) {
      updateAccount(existing, {
        passwordHash: found.passwordHash, emailVerified: Date.now(),
        verifyTokenHash: undefined, verifyTokenExp: undefined, ...terms,
      });
    }
    return existing;
  }
  const account: Account = {
    id: randomUUID(), email: found.email, passwordHash: found.passwordHash,
    createdAt: Date.now(), emailVerified: Date.now(), ...terms,
  };
  accounts.set(account.id, account);
  save();
  return account;
}

// ---- sessions --------------------------------------------------------------
//
// The cookie names the account and when it expires, and is signed. The
// signature also covers the tail of the password hash, so changing a password
// signs out every browser that held the old one without a session table.

export const ACCOUNT_COOKIE = 'sa_account';
export const SESSION_DAYS = 30;

const sign = (body: string, a: Account) =>
  createHmac('sha256', secret).update(`${body}.${a.passwordHash.slice(-16)}`).digest('hex');

export function sessionCookieValue(a: Account): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const body = `${a.id}.${exp}`;
  return `${body}.${sign(body, a)}`;
}

export function accountFromCookie(header: string | undefined): Account | undefined {
  const m = (header ?? '').match(/(?:^|;\s*)sa_account=([0-9a-f-]{36})\.(\d{1,12})\.([0-9a-f]{64})/);
  if (!m || Number(m[2]) * 1000 < Date.now()) return undefined;
  const a = accounts.get(m[1]);
  // A closed account holds no session, whatever cookie its browsers still carry.
  if (!a || a.closedAt) return undefined;
  const want = Buffer.from(sign(`${m[1]}.${m[2]}`, a));
  const got = Buffer.from(m[3]);
  return got.length === want.length && timingSafeEqual(got, want) ? a : undefined;
}
