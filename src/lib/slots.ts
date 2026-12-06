// Counted slots: how many of one kind of thing may happen at once, across
// every job the server is running, not just inside one of them.
//
// With jobs in their own processes (src/worker.ts), a limit kept in a module
// is a limit per job — ten workers would each allow their own sixteen requests
// to the NSW planning server, and their own Chromium. So a worker asks the
// server for a slot over the IPC channel it was forked with, and the server
// keeps the one count for everybody. A process with no parent channel (the
// CLI, a test, the server itself) keeps the count locally, which for a single
// process is the same thing.
//
// Two kinds of slot are used:
//
//   chromium      one printing browser (src/render/pdf.ts). The memory peak of
//                 a job is its browser, so this is what bounds the peak of ten
//                 jobs printing at once. PRINT_SLOTS, default 2.
//   host:<name>   one request in flight to that host (src/lib/http.ts), so the
//                 free services this tool is a guest of see a bounded number
//                 of requests however many jobs run. UPSTREAM_PER_HOST,
//                 default 16; UPSTREAM_LIMITS="host=n,host=n" for one host.
//                 The local Overpass and anything else on this machine or its
//                 private network is ours and not counted.
//
// A slot a crashed worker held is given back when the worker exits, so one
// bad job cannot slowly starve the rest.
//
// The same channel carries other state that must be one for every job, not
// one per job: a worker can ask the server a question of a named kind and get
// an answer (askServer), or tell it something (tellServer), and the server
// answers each kind with the handler registered for it (serveKind). The
// circuit breakers of src/lib/upstreams.ts are shared this way, so a portal
// that one job found down is skipped by every job.

import type { ChildProcess } from 'node:child_process';

type Release = () => void;

interface Pool { held: number; waiting: (() => void)[] }
const pools = new Map<string, Pool>();

function positive(v: string | undefined, def: number): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : def;
}

/** Hosts that are ours: this machine, the Docker network's names, a private address. */
function isLocalHost(host: string): boolean {
  const h = host.replace(/:\d+$/, '').toLowerCase();
  if (h === 'localhost' || !h.includes('.')) return true;    // overpass-nsw, other container names
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
  const local = process.env.OVERPASS_LOCAL?.trim();
  if (local) {
    try { if (new URL(local).hostname.toLowerCase() === h) return true; } catch { /* not a URL */ }
  }
  return false;
}

function hostLimits(): Map<string, number> {
  const m = new Map<string, number>();
  for (const part of (process.env.UPSTREAM_LIMITS ?? '').split(',')) {
    const [host, n] = part.split('=').map((s) => s?.trim());
    if (host && n) m.set(host.toLowerCase(), positive(n, 1));
  }
  return m;
}

/** How many of `key` may be held at once; Infinity for what is not limited. */
export function slotLimit(key: string): number {
  if (key === 'chromium') return positive(process.env.PRINT_SLOTS, 2);
  if (key.startsWith('host:')) {
    const host = key.slice(5).toLowerCase();
    if (isLocalHost(host)) return Infinity;
    return hostLimits().get(host) ?? positive(process.env.UPSTREAM_PER_HOST, 16);
  }
  return Infinity;
}

/** Waits for a slot in this process's own count. The release is safe to call twice. */
function acquireLocal(key: string): Promise<Release> {
  const limit = slotLimit(key);
  if (limit === Infinity) return Promise.resolve(() => {});
  let pool = pools.get(key);
  if (!pool) pools.set(key, (pool = { held: 0, waiting: [] }));
  const p = pool;
  const granted = (): Release => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = p.waiting.shift();
      if (next) next();               // handed straight on: held stays the same
      else p.held -= 1;
    };
  };
  if (p.held < limit) {
    p.held += 1;
    return Promise.resolve(granted());
  }
  return new Promise((resolve) => p.waiting.push(() => resolve(granted())));
}

// ---- the worker's side: ask the server --------------------------------------

interface SlotMsg { slot: 'acquire' | 'release' | 'grant'; id: number; key?: string }
const isSlotMsg = (m: any): m is SlotMsg => m && typeof m === 'object' && typeof m.slot === 'string';

let nextId = 1;
const pending = new Map<number, () => void>();
let listening = false;

function acquireRemote(key: string): Promise<Release> {
  if (slotLimit(key) === Infinity) return Promise.resolve(() => {});
  if (!listening) {
    listening = true;
    process.on('message', (m) => {
      if (isSlotMsg(m) && m.slot === 'grant') { pending.get(m.id)?.(); pending.delete(m.id); }
    });
  }
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, () => {
      let done = false;
      resolve(() => {
        if (done) return;
        done = true;
        if (process.connected) process.send!({ slot: 'release', id } satisfies SlotMsg);
      });
    });
    process.send!({ slot: 'acquire', id, key } satisfies SlotMsg);
  });
}

/** Waits for a slot of `key`; call the returned function to give it back. */
export function acquire(key: string): Promise<Release> {
  return process.send && process.connected ? acquireRemote(key) : acquireLocal(key);
}

/** `fn` while holding a slot of `key`. */
export async function withSlot<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const release = await acquire(key);
  try { return await fn(); } finally { release(); }
}

/** The slot for a request to `url`'s host. */
export function hostKey(url: string): string {
  try { return `host:${new URL(url).host}`; } catch { return 'host:?'; }
}

// ---- other kinds of question, over the same channel -----------------------------

interface AskMsg { ask: string; id: number; body: unknown }
interface AnswerMsg { answer: string; id: number; body: unknown }
interface TellMsg { tell: string; body: unknown }
const isAskMsg = (m: any): m is AskMsg => m && typeof m === 'object' && typeof m.ask === 'string' && typeof m.id === 'number';
const isAnswerMsg = (m: any): m is AnswerMsg => m && typeof m === 'object' && typeof m.answer === 'string' && typeof m.id === 'number';
const isTellMsg = (m: any): m is TellMsg => m && typeof m === 'object' && typeof m.tell === 'string';

type Handler = (body: any, child: ChildProcess) => unknown;
const handlers = new Map<string, Handler>();
const exitHooks = new Set<(child: ChildProcess) => void>();

/** The server's answer to a worker's question of `kind` (and what it does with a worker's news of that kind). */
export function serveKind(kind: string, handler: Handler): void { handlers.set(kind, handler); }
/** Called with each worker that exits, however it exits: whatever it held is given back. */
export function onWorkerExit(hook: (child: ChildProcess) => void): void { exitHooks.add(hook); }

/** Does this process have a server to ask? */
export const hasServer = (): boolean => !!process.send && process.connected;

let nextAsk = 1;
const asking = new Map<number, (body: unknown) => void>();
let hearing = false;
function hearAnswers() {
  if (hearing) return;
  hearing = true;
  process.on('message', (m) => {
    if (isAnswerMsg(m)) { asking.get(m.id)?.(m.body); asking.delete(m.id); }
  });
}

/**
 * Asks the server a question of `kind`. Undefined when there is no server,
 * it does not know the kind, or it has not answered within `timeoutMs`: the
 * caller then decides on its own, as a process with no server always does.
 */
export function askServer(kind: string, body: unknown, timeoutMs = 2000): Promise<unknown> {
  if (!hasServer()) return Promise.resolve(undefined);
  hearAnswers();
  const id = nextAsk++;
  return new Promise((resolve) => {
    const t = setTimeout(() => { asking.delete(id); resolve(undefined); }, timeoutMs);
    t.unref();
    asking.set(id, (b) => { clearTimeout(t); resolve(b); });
    const failed = () => { clearTimeout(t); asking.delete(id); resolve(undefined); };
    try { process.send!({ ask: kind, id, body } satisfies AskMsg, undefined, undefined, (err) => { if (err) failed(); }); } catch { failed(); }
  });
}

/** Tells the server something of `kind`, without waiting. False when there is no server to tell. */
export function tellServer(kind: string, body: unknown): boolean {
  if (!hasServer()) return false;
  try { process.send!({ tell: kind, body } satisfies TellMsg, undefined, undefined, () => {}); return true; } catch { return false; }
}

// ---- the server's side: answer a worker ---------------------------------------

/**
 * Grants `child`'s slot requests from this process's count, and gives back
 * whatever it still holds when it exits, however it exits. Its questions and
 * news of other kinds go to the handlers registered with serveKind.
 */
export function serveSlots(child: ChildProcess): void {
  const held = new Map<number, Release>();
  let gone = false;
  child.on('message', (m) => {
    if (isAskMsg(m)) {
      // An unknown kind is answered too (with nothing), so the worker decides
      // at once rather than after its timeout.
      // A handler that throws, even before it returns, answers nothing rather
      // than taking the server, and every job in it, down.
      const handler = handlers.get(m.ask);
      void new Promise((resolve) => resolve(handler ? handler(m.body, child) : undefined)).then(
        (body) => { if (!gone && child.connected) child.send({ answer: m.ask, id: m.id, body } satisfies AnswerMsg, () => {}); },
        () => { if (!gone && child.connected) child.send({ answer: m.ask, id: m.id, body: undefined } satisfies AnswerMsg, () => {}); },
      );
      return;
    }
    if (isTellMsg(m)) { try { handlers.get(m.tell)?.(m.body, child); } catch { /* news, not a question */ } return; }
    if (!isSlotMsg(m)) return;
    if (m.slot === 'acquire' && m.key) {
      void acquireLocal(m.key).then((release) => {
        // Asked for, then died before it was granted: straight back.
        if (gone) { release(); return; }
        held.set(m.id, release);
        child.send({ slot: 'grant', id: m.id } satisfies SlotMsg, (err) => { if (err) { held.delete(m.id); release(); } });
      });
    } else if (m.slot === 'release') {
      held.get(m.id)?.();
      held.delete(m.id);
    }
  });
  child.once('exit', () => {
    gone = true;
    for (const release of held.values()) release();
    held.clear();
    for (const hook of exitHooks) { try { hook(child); } catch { /* the rest still run */ } }
  });
}

/** What is held and waiting right now, for the status view. */
export function slotState(): Record<string, { held: number; waiting: number; limit: number }> {
  const out: Record<string, { held: number; waiting: number; limit: number }> = {};
  for (const [key, p] of pools) {
    if (p.held || p.waiting.length) out[key] = { held: p.held, waiting: p.waiting.length, limit: slotLimit(key) };
  }
  return out;
}
