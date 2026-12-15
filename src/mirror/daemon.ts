// The planned fetching: one process beside the server that keeps a local copy
// of every map layer the app reads (src/mirror/harvest.ts copies one).
//
// What it copies is a list: the layers named in layers.json, which is what a
// run of every sheet type asked for when this was written, and every layer a
// drawing has asked for since (src/mirror/gate.ts notes them). So a layer the
// app starts reading tomorrow is copied tomorrow, without anyone adding it.
//
// When:
//   a layer with no copy    now, whatever the hour, smallest first, so the
//                           many small layers are not queued behind the lots
//   a layer with a copy     again once the copy is as old as schedule.ts
//                           allows (planning layers a week, the contours half
//                           a year, the rest a month), and only between eight
//                           at night and six in the morning Sydney time
//   a layer that failed     again after half an hour, then two hours, eight,
//                           and so on up to three days
//   a service called down   (its breaker open for the drawings, or UPSTREAM_DOWN)
//                           not asked, and no failure of the layer: its copy
//                           stops where it is and is picked up ten minutes on,
//                           and the host's other services are copied meanwhile
//
// One layer is copied at a time on each service, one request in flight, with
// a pause between pages, through the same per-host count the drawings use
// (src/lib/slots.ts): the copier never takes more of a service than one
// patient reader would. Nothing is copied while the disk has less than
// MIRROR_MIN_FREE_GB free, which is the room the OSM database's weekly rebuild
// needs.
//
// It says what it is doing in out/.mirror/state.json, which the server
// publishes (/api/version in brief, /api/status in full), since nobody has a
// shell on the host to go and look.

import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, statfsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from '../lib/cache.js';
import { LAYER_ADDRESS, layersFile, mirrorMode, REORDERED, seenLayers } from './gate.js';
import { inRefreshWindow, refreshDays } from './schedule.js';
import type { Box } from './geom.js';
import { keptBack } from '../lib/upstreams.js';
import { copyLayer, describeLayer, liveCount } from './harvest.js';
import { busState, busStopsTick } from './busStops.js';
import { windState, windTick } from './windCells.js';
import { buildProgress, copyMeta, fileSize, layerKey, MIRROR_DIR, OVERTURE_DIR, sqliteHere } from './store.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const STATE = join(MIRROR_DIR, 'state.json');
const VERIFY = join(MIRROR_DIR, 'verify.ndjson');

const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
const MIN_FREE_GB = num(process.env.MIRROR_MIN_FREE_GB, 25);
const MAX_FEATURES = num(process.env.MIRROR_MAX_FEATURES, 12_000_000);
const PAUSE_MS = num(process.env.MIRROR_PAUSE_MS, 250);
const DAY = 86_400_000;

/** MIRROR_REGION="minx,miny,maxx,maxy" in degrees copies only that box: for a small disk, or to try this out. */
function regionFromEnv(): Box | null {
  const p = (process.env.MIRROR_REGION ?? '').split(',').map((s) => Number(s.trim()));
  if (p.length !== 4 || p.some((n) => !Number.isFinite(n)) || p[0] >= p[2] || p[1] >= p[3]) return null;
  return { minx: p[0], miny: p[1], maxx: p[2], maxy: p[3] };
}
const REGION = regionFromEnv();

// ---- the list ----------------------------------------------------------------

interface Entry { url: string; search: Set<string> }

function registry(): Map<string, Entry> {
  const out = new Map<string, Entry>();
  const add = (url: string, search: Iterable<string> = []) => {
    let key: string;
    try { key = layerKey(url); } catch { return; }
    if (!LAYER_ADDRESS.test(key)) return;
    const e = out.get(key) ?? { url: key, search: new Set<string>() };
    for (const s of search) e.search.add(String(s).toLowerCase());
    out.set(key, e);
  };
  try {
    const seed = JSON.parse(readFileSync(layersFile(), 'utf8'));
    for (const l of seed.layers ?? []) add(l.url, l.search ?? []);
  } catch (e) { log(`layers.json could not be read: ${(e as Error).message}`); }
  for (const [url, words] of seenLayers()) add(url, words);
  return out;
}

// ---- what is known of each layer ------------------------------------------------

interface LayerState {
  name?: string;
  /** The finished copy. */
  count?: number; completedAt?: number; bytes?: number; sourceEdit?: number | null; whole?: boolean;
  /** How many of its features the service could not send whole, and are kept slightly simplified. */
  coarse?: number;
  /** Looked at and found unchanged at its source, so not fetched again. */
  checkedAt?: number;
  /** The service's own count, as last heard. */
  liveCount?: number;
  /** Its count was asked for and not had: it is copied after those whose size is known. */
  unsized?: boolean;
  tries?: number; error?: string; nextTryAt?: number; skipped?: string;
  /** Not asked when last its turn: its service was called down, and why. Tried again at nextTryAt, nothing counted. */
  down?: string;
}

const layers = new Map<string, LayerState>();
const active = new Map<string, { name: string; count: number; of: number; since: number }>();
const busyHosts = new Set<string>();
/** A service that has just failed is left alone a while, longer each time, whichever of its layers was being read. */
const resting = new Map<string, { until: number; fails: number }>();
function hostFailed(host: string): void {
  const fails = (resting.get(host)?.fails ?? 0) + 1;
  resting.set(host, { fails, until: Date.now() + Math.min(60, 2 ** fails) * 60_000 });
}
/**
 * A layer whose service is called down (its breaker open for the drawings, or
 * UPSTREAM_DOWN) was not asked, and that is no failure of it: it is left ten
 * minutes, a breaker's while, counting nothing. The host is not rested. The
 * breaker and the switch are per service, and the host's other services,
 * which may well be up, are copied meanwhile.
 */
function calledDown(url: string, s: LayerState, reason: string): void {
  s.nextTryAt = Date.now() + 10 * 60_000;
  if (s.down !== reason) log(`${s.name || url}: not asked, its service called down (${reason}); again ${new Date(s.nextTryAt).toISOString()}`);
  s.down = reason;
}
let stopping = false;
let lowDisk = false;
const startedAt = Date.now();

function log(line: string): void { console.log(`[mirror] ${line}`); }

function stateOf(url: string): LayerState {
  let s = layers.get(url);
  if (!s) layers.set(url, (s = {}));
  return s;
}

/** What the finished copy on disk says of itself. */
function readCopy(url: string): void {
  const s = stateOf(url);
  const m = copyMeta(url);
  if (m?.completedAt) {
    s.name = m.name; s.count = m.count; s.completedAt = m.completedAt; s.sourceEdit = m.sourceEdit; s.liveCount = m.liveCount;
    // Features the service could not send whole, kept slightly simplified.
    if (m.coarse?.length) s.coarse = m.coarse.length; else delete s.coarse;
    // A copy of another box than the one asked for now is not the copy wanted.
    s.whole = JSON.stringify(m.region ?? null) === JSON.stringify(REGION);
    s.bytes = fileSize(url);
  } else { delete s.count; delete s.completedAt; delete s.bytes; s.whole = false; }
}

function freeBytes(): number | null {
  try { const f = statfsSync(MIRROR_DIR); return Number(f.bavail) * Number(f.bsize); } catch { return null; }
}

function checkDisk(): boolean {
  const free = freeBytes();
  const low = free !== null && free < MIN_FREE_GB * 1e9;
  if (low !== lowDisk) log(low ? `under ${MIN_FREE_GB} GB free: copying stops until there is room` : 'room on the disk again');
  lowDisk = low;
  return low;
}

// ---- what the comparisons found (verify mode) -----------------------------------

let verifyAt = 0, verifyWas: object | undefined;
function verifySummary(): object | undefined {
  // The file runs to megabytes; read it now and then, not at every report.
  if (Date.now() - verifyAt < 5 * 60_000) return verifyWas;
  verifyAt = Date.now();
  return (verifyWas = readVerify());
}

function readVerify(): object | undefined {
  let text: string;
  try { text = readFileSync(VERIFY, 'utf8'); } catch { return undefined; }
  let checked = 0, same = 0, reordered = 0, liveMs = 0, copyMs = 0, liveFailed = 0;
  const differing = new Map<string, { layer: string; kind: string; times: number; diff: string; t: string }>();
  const byLayer = new Map<string, { checked: number; same: number }>();
  for (const line of text.split('\n')) {
    if (!line) continue;
    let d: any;
    try { d = JSON.parse(line); } catch { continue; }
    // The service failed and the copy had an answer: counted, not compared.
    if (d.liveFailed) { liveFailed++; continue; }
    checked++; liveMs += d.liveMs ?? 0; copyMs += d.copyMs ?? 0;
    const l = byLayer.get(d.layer) ?? { checked: 0, same: 0 };
    l.checked++;
    if (d.same) { same++; l.same++; }
    // A service promises no order for a clause without one: the same features in another order is the same answer.
    else if (d.diff === REORDERED) { reordered++; same++; l.same++; }
    else {
      const k = `${d.layer}|${d.kind}`;
      const had = differing.get(k);
      differing.set(k, { layer: d.layer, kind: d.kind, times: (had?.times ?? 0) + 1, diff: String(d.diff ?? '').slice(0, 300), t: d.t });
    }
    byLayer.set(d.layer, l);
  }
  return {
    checked, same, reordered, liveFailed, layersChecked: byLayer.size, layersAllSame: [...byLayer.values()].filter((l) => l.same === l.checked).length,
    liveSeconds: Math.round(liveMs / 1000), copySeconds: Math.round(copyMs / 1000),
    differing: [...differing.values()].sort((a, b) => b.times - a.times).slice(0, 40),
  };
}

// ---- saying so -------------------------------------------------------------------

/** The layers that will not copy: which, why, how far each got and when it is tried again. */
function failingOf(all: [string, LayerState][]) {
  return all.filter(([, s]) => s.error).map(([url, s]) => {
    const service = url.split('/services/')[1] || url;
    const build = buildProgress(url);       // a layer never yet copied has its name only here
    return {
      layer: s.name || build?.name || service, service, error: s.error, tries: s.tries,
      copied: build?.count, of: s.liveCount, nextTry: s.nextTryAt ? new Date(s.nextTryAt).toISOString() : undefined,
    };
  });
}

let lastWrite = 0;
function writeState(force = false): void {
  const now = Date.now();
  if (!force && now - lastWrite < 15_000) return;
  lastWrite = now;
  // Only what is on the list now: a layer the app no longer reads is not part of the account.
  const all = [...layers.entries()].filter(([url]) => known.has(url));
  const copied = all.filter(([, s]) => s.completedAt && s.whole);
  try {
    mkdirSync(MIRROR_DIR, { recursive: true });
    writeFileAtomic(STATE, JSON.stringify({
      updatedAt: now, startedAt, mode: mirrorMode(), region: REGION, lowDisk, freeBytes: freeBytes(),
      layers: all.length,
      copied: copied.length,
      features: copied.reduce((n, [, s]) => n + (s.count ?? 0), 0),
      bytes: copied.reduce((n, [, s]) => n + (s.bytes ?? 0), 0),
      failing: all.filter(([, s]) => s.error).length,
      // Which, and why: the count alone sends somebody to the log of a host nobody logs into.
      failingLayers: failingOf(all),
      skipped: all.filter(([, s]) => s.skipped).length,
      oldestDays: copied.length ? Math.round(Math.max(...copied.map(([, s]) => now - s.completedAt!)) / DAY * 10) / 10 : null,
      copying: [...active.entries()].map(([url, a]) => ({ url, ...a })),
      sizing: [...sizing],
      resting: [...resting.entries()].filter(([, r]) => r.until > now).map(([host, r]) => ({ host, until: new Date(r.until).toISOString(), fails: r.fails })),
      verify: verifySummary(),
      buildings: { release: overture.release, rows: overture.rows, bytes: overture.bytes, error: overture.error, copying: overture.running || undefined,
        checkedAt: overture.checkedAt ? new Date(overture.checkedAt).toISOString() : undefined },
      busStops: { stops: busState.stops, feedDate: busState.feedDate, builtAt: busState.builtAt, error: busState.error, building: busState.running || undefined },
      wind: { cells: windState.cells, warm: windState.warm, fetching: windState.running, error: windState.error, lastAt: windState.lastAt },
      detail: Object.fromEntries(all.sort((a, b) => a[0].localeCompare(b[0]))),
    }));
  } catch (e) { log(`state not written: ${(e as Error).message}`); }
}

// ---- choosing ---------------------------------------------------------------------

const hostOf = (url: string) => new URL(url).host;

/**
 * The next thing to do on `host`, or null when nothing there is due: a layer
 * to copy, or one whose size is not known yet to ask the size of (one request),
 * so that the copying can go smallest first.
 */
function pick(host: string, list: Map<string, Entry>, now: number): { e: Entry; sizeOnly?: boolean } | null {
  const first: { e: Entry; rank: number }[] = [];
  const again: { e: Entry; age: number }[] = [];
  const night = inRefreshWindow(new Date(now));
  for (const e of list.values()) {
    if (hostOf(e.url) !== host || active.has(e.url)) continue;
    const s = stateOf(e.url);
    if (s.nextTryAt && s.nextTryAt > now) continue;
    if (!s.completedAt || !s.whole) {
      // One already under way before one not begun; then the smaller first.
      if (buildProgress(e.url)) first.push({ e, rank: -1 });
      else if (s.liveCount === undefined && !s.unsized) return { e, sizeOnly: true };
      else first.push({ e, rank: s.liveCount ?? Number.MAX_SAFE_INTEGER });
    } else if (night) {
      const age = now - Math.max(s.completedAt, s.checkedAt ?? 0);
      if (age >= refreshDays(e.url) * DAY) again.push({ e, age });
    }
  }
  if (first.length) return { e: first.sort((a, b) => a.rank - b.rank)[0].e };
  if (again.length) return { e: again.sort((a, b) => b.age - a.age)[0].e };
  return null;
}

const sizing = new Set<string>();

async function sizeOne(e: Entry): Promise<void> {
  const s = stateOf(e.url);
  sizing.add(hostOf(e.url));
  try { s.liveCount = await liveCount(e.url, '1=1', REGION); delete s.down; resting.delete(hostOf(e.url)); }
  catch (err) {
    const down = keptBack(err);
    if (down) calledDown(e.url, s, down);
    else { delete s.down; s.unsized = true; hostFailed(hostOf(e.url)); }
  }
  finally { sizing.delete(hostOf(e.url)); }
}

async function copyOne(e: Entry): Promise<void> {
  const s = stateOf(e.url);
  const refreshing = Boolean(s.completedAt && s.whole);
  const had = buildProgress(e.url)?.count ?? 0;
  active.set(e.url, { name: s.name ?? '', count: had, of: s.liveCount ?? 0, since: Date.now() });
  try {
    // A source that publishes when it was last edited, and has not been since the copy: nothing to fetch.
    if (refreshing && s.sourceEdit && Date.now() - s.completedAt! < 50 * DAY) {
      const d = await describeLayer(e.url, REGION);
      if (d.sourceEdit === s.sourceEdit) {
        s.checkedAt = Date.now();
        delete s.error; delete s.down; s.tries = 0; delete s.nextTryAt;
        log(`${d.name}: unchanged at its source since the copy`);
        return;
      }
    }
    const t0 = Date.now();
    const r = await copyLayer(e.url, {
      region: REGION, indexFields: [...e.search], maxFeatures: MAX_FEATURES, pauseMs: PAUSE_MS, retryPauseMs: PAUSE_MS * 20,
      shouldStop: () => stopping || lowDisk,
      onProgress: (count, of) => {
        const a = active.get(e.url);
        if (a) { a.count = count; a.of = of; }
        s.liveCount = of;
        if (count % 50_000 < 2000) checkDisk();
        writeState();
      },
      log: (line) => log(`${s.name || e.url}: ${line}`),
    });
    if (r.status === 'down') { calledDown(e.url, s, r.reason); return; }
    delete s.down;
    resting.delete(hostOf(e.url));
    if (r.status === 'done') {
      readCopy(e.url);
      delete s.error; delete s.skipped; delete s.nextTryAt; delete s.checkedAt; s.tries = 0;
      log(`${s.name || e.url}: ${refreshing ? 'refreshed' : 'copied'}, ${r.count} features, ${((s.bytes ?? 0) / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
    } else if (r.status === 'skipped') {
      s.skipped = r.reason;
      s.nextTryAt = Date.now() + 30 * DAY;
      log(`${e.url}: left alone, ${r.reason}`);
    } else {
      s.liveCount = r.liveCount;
      if (lowDisk) s.nextTryAt = Date.now() + 6 * 3_600_000;
    }
  } catch (err) {
    // The refresh's look at the source, not asked: the service is called down.
    const down = keptBack(err);
    if (down) { calledDown(e.url, s, down); return; }
    delete s.down;
    // A try that got further than the last is picked up again soon, not hours on: a heavy layer
    // on a service that drops one request in fifty is copied in a few such tries, each a step.
    if ((buildProgress(e.url)?.count ?? 0) > had) s.tries = 0;
    s.tries = (s.tries ?? 0) + 1;
    s.error = String((err as Error).message ?? err).slice(0, 300);
    s.nextTryAt = Date.now() + Math.min(3 * DAY, 30 * 60_000 * 4 ** (s.tries - 1));
    hostFailed(hostOf(e.url));
    log(`${s.name || e.url}: failed (${s.error}), again ${new Date(s.nextTryAt).toISOString()}`);
  } finally {
    active.delete(e.url);
    writeState(true);
  }
}

// ---- the buildings -------------------------------------------------------------------
//
// Overture's footprints are not a map layer but files in a bucket, a new
// release of them every month or so. src/py/overture_copy.py copies the
// newest release's buildings for the state into one file and does nothing
// when it already has that release; it is asked once at start and then once
// a night.

const OVERTURE_SCRIPT = join(HERE, '..', 'py', 'overture_copy.py');
/** New South Wales, with the ACT inside it. */
const STATE_BOX: Box = { minx: 140.9, miny: -37.6, maxx: 153.7, maxy: -28.1 };
const overture: { release?: string; rows?: number; bytes?: number; checkedAt?: number; error?: string; running?: boolean; nextAt?: number } = {};

let overtureChild: ReturnType<typeof execFile> | null = null;

function overtureTick(now: number): void {
  if (overture.running || lowDisk || (overture.nextAt ?? 0) > now) return;
  // Asked once already: after that, at night.
  if (overture.checkedAt && !inRefreshWindow(new Date(now))) return;
  overture.running = true;
  const b = REGION ?? STATE_BOX;
  overtureChild = execFile('python3', [OVERTURE_SCRIPT, OVERTURE_DIR, String(b.minx), String(b.miny), String(b.maxx), String(b.maxy)],
    { timeout: 3 * 3_600_000, maxBuffer: 1024 * 1024, env: process.env }, (err, stdout) => {
      overture.running = false;
      overtureChild = null;
      if (stopping) return;
      let d: any = null;
      try { d = JSON.parse(String(stdout).trim().split('\n').pop() ?? ''); } catch { /* said below */ }
      if (d && !d.error) {
        if (d.status === 'copied') log(`buildings: Overture ${d.release} copied, ${d.rows} footprints, ${(d.bytes / 1e6).toFixed(0)} MB, ${d.seconds} s`);
        Object.assign(overture, { release: d.release, rows: d.rows, bytes: d.bytes, checkedAt: Date.now(), nextAt: Date.now() + 20 * 3_600_000 });
        delete overture.error;
      } else {
        overture.error = String(d?.error ?? (err as Error | null)?.message ?? 'no answer').slice(0, 300);
        overture.checkedAt = Date.now();
        // duckdb not installed is not going to change tonight; anything else may have by the hour after next.
        overture.nextAt = Date.now() + (/not installed/.test(overture.error) ? DAY : 2 * 3_600_000);
        log(`buildings: not copied (${overture.error})`);
      }
      writeState(true);
    });
}

let known = new Set<string>();

/** The next thing done on `host`, under way; null when the host is busy or resting, or nothing there is due. */
function turn(host: string, list: Map<string, Entry>, now: number): { done: Promise<void>; sizeOnly: boolean } | null {
  if (busyHosts.has(host) || (resting.get(host)?.until ?? 0) > now) return null;
  const next = pick(host, list, now);
  if (!next) return null;
  busyHosts.add(host);
  const done = (next.sizeOnly ? sizeOne(next.e) : copyOne(next.e)).finally(() => { busyHosts.delete(host); });
  return { done, sizeOnly: Boolean(next.sizeOnly) };
}

/** The next cell's wind, when one is due; each one done asks for the next a few seconds on, so a round is not a minute a cell. */
function windNext(): void {
  if (stopping || lowDisk) return;
  windTick(REGION ?? STATE_BOX, Date.now(), log, () => { writeState(true); setTimeout(windNext, 5_100).unref(); });
}

function tick(): void {
  if (stopping) return;
  const list = registry();
  for (const url of list.keys()) if (!known.has(url)) readCopy(url);
  known = new Set(list.keys());
  if (!checkDisk()) {
    const now = Date.now();
    for (const host of new Set([...list.keys()].map(hostOf))) {
      const t = turn(host, list, now);
      if (t) void t.done.finally(() => setTimeout(tick, t.sizeOnly ? 100 : 1000));
    }
    overtureTick(now);
    // the State's bus stops (weekly) and the wind of each of its cells, beside the layers
    busStopsTick(now, log, () => writeState(true));
    windNext();
  }
  writeState();
}

// ---- running ----------------------------------------------------------------------

function stop(): void {
  if (stopping) return;
  stopping = true;
  overtureChild?.kill();
  // A copy under way saves where it is after its page; nothing waits longer than that.
  setTimeout(() => process.exit(0), 8000).unref();
  const wait = setInterval(() => { if (!active.size) { clearInterval(wait); process.exit(0); } }, 200);
}

function main(): void {
  if (!sqliteHere()) {
    log('this Node has no SQLite with R*Tree: nothing can be copied here');
    try { mkdirSync(MIRROR_DIR, { recursive: true }); writeFileAtomic(STATE, JSON.stringify({ updatedAt: Date.now(), mode: mirrorMode(), unable: 'no SQLite with R*Tree in this Node' })); } catch { /* said above */ }
    process.exit(78);
  }
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  // The server that started this has gone: so does this.
  process.on('disconnect', stop);
  mkdirSync(MIRROR_DIR, { recursive: true });
  try { statSync(MIRROR_DIR); } catch (e) { log(`no ${MIRROR_DIR}: ${(e as Error).message}`); process.exit(78); }
  log(`keeping copies in ${MIRROR_DIR}${REGION ? `, of ${JSON.stringify(REGION)} only` : ''}`);
  // What the last run knew that the files do not say: sizes, failures and when to try again.
  // A deploy starts this afresh several times a day, and none of that should be asked for again.
  try {
    const was = JSON.parse(readFileSync(STATE, 'utf8'));
    if (JSON.stringify(was.region ?? null) === JSON.stringify(REGION)) {
      for (const [url, d] of Object.entries<LayerState>(was.detail ?? {})) {
        layers.set(url, { liveCount: d.liveCount, unsized: d.unsized, tries: d.tries, error: d.error, nextTryAt: d.nextTryAt, skipped: d.skipped, checkedAt: d.checkedAt, down: d.down });
      }
    }
  } catch { /* a first run */ }
  tick();
  setInterval(tick, 60_000);
}

/** For the tests: the copier's turns on a host one at a time, and what it knows of each layer and host. */
export const _testing = { turn, stateOf, resting, failing: () => failingOf([...layers.entries()]) };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
