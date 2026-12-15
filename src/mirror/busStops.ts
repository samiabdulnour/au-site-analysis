// The State's bus stops, kept on the server: TfNSW's complete GTFS timetable
// (every operator, regional routes too) downloaded once a week and boiled
// down to the stops a bus calls at (src/py/gtfs_bus_stops.py), so a drawing
// reads its bus stops from a file here rather than asking the Trip Planner
// for each sheet (src/fetch/tfnsw.ts reads it).
//
// The timetable is a 300 MB zip that TfNSW republishes every day on its open
// data hub, without a key; the keyed API serves the same zip, and is asked
// when the open download fails and TFNSW_API_KEY is set. The zip is deleted
// once read: what is kept is out/.mirror/bus-stops.json, about 6 MB.
//
// Run by the copier (src/mirror/daemon.ts) beside the layer copies: the first
// time whatever the hour, then again once the file is a week old, at night.

import { execFile } from 'node:child_process';
import { createWriteStream, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { inRefreshWindow } from './schedule.js';
import { MIRROR_DIR } from './store.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '..', 'py', 'gtfs_bus_stops.py');
export const BUS_STOPS_FILE = join(MIRROR_DIR, 'bus-stops.json');

/** The open data hub's download of "Timetables Complete GTFS": no key, republished daily. */
export const GTFS_OPEN_URL = process.env.GTFS_COMPLETE_URL?.trim()
  || 'https://opendata.transport.nsw.gov.au/data/dataset/d1f68d4f-b778-44df-9823-cf2fa922e47f/resource/67974f14-01bf-47b7-bfa5-c7f2f8a950ca/download/full_greater_sydney_gtfs_static_0.zip';
/** The same zip through the keyed API. */
export const GTFS_API_URL = 'https://api.transport.nsw.gov.au/v1/publictransport/timetables/complete/gtfs';

const DAY = 86_400_000;
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
/** Days between downloads. */
export const BUS_REFRESH_DAYS = num(process.env.BUS_STOPS_REFRESH_DAYS, 7);

export interface BusStopsState {
  stops?: number;
  feedDate?: string;
  builtAt?: string;
  running?: boolean;
  error?: string;
  tries?: number;
  nextAt?: number;
}
export const busState: BusStopsState = {};

/** When the kept file was written, or null when there is none. */
export function busStopsAge(): number | null {
  try { return Date.now() - statSync(BUS_STOPS_FILE).mtimeMs; } catch { return null; }
}

async function download(url: string, to: string, headers: Record<string, string> = {}): Promise<void> {
  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(45 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`${new URL(url).host} HTTP ${res.status}`);
  const part = `${to}.part`;
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(part));
  if (statSync(part).size < 50e6) { rmSync(part, { force: true }); throw new Error(`${new URL(url).host} sent ${statSync(part).size} bytes, not the timetable`); }
  renameSync(part, to);
}

function build(zip: string): Promise<{ stops: number; feedDate: string }> {
  return new Promise((resolve, reject) => {
    execFile('python3', ['-I', SCRIPT, zip, BUS_STOPS_FILE], { timeout: 30 * 60_000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      let d: any = null;
      try { d = JSON.parse(String(stdout).trim().split('\n').pop() ?? ''); } catch { /* said below */ }
      if (d && !d.error && d.status === 'built') resolve({ stops: d.stops, feedDate: d.feedDate });
      else reject(new Error(String(d?.error ?? err?.message ?? 'no answer').slice(0, 300)));
    });
  });
}

/** One download and build; what happened goes into busState. */
export async function refreshBusStops(log: (line: string) => void): Promise<void> {
  mkdirSync(MIRROR_DIR, { recursive: true });
  const zip = join(MIRROR_DIR, 'gtfs-complete.zip');
  const t0 = Date.now();
  busState.running = true;
  try {
    try { await download(GTFS_OPEN_URL, zip); }
    catch (e) {
      const key = process.env.TFNSW_API_KEY?.trim();
      if (!key) throw e;
      log(`bus stops: the open download failed (${(e as Error).message}), trying the API`);
      await download(GTFS_API_URL, zip, { Authorization: `apikey ${key}` });
    }
    const r = await build(zip);
    Object.assign(busState, { stops: r.stops, feedDate: r.feedDate, builtAt: new Date().toISOString(), tries: 0, nextAt: Date.now() + BUS_REFRESH_DAYS * DAY });
    delete busState.error;
    log(`bus stops: ${r.stops} from the timetable of ${r.feedDate}, ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) {
    busState.error = (e as Error).message.slice(0, 300);
    busState.tries = (busState.tries ?? 0) + 1;
    // two hours, then four, eight, up to a day
    busState.nextAt = Date.now() + Math.min(DAY, 2 * 3_600_000 * 2 ** (busState.tries - 1));
    log(`bus stops: not built (${busState.error})`);
  } finally {
    busState.running = false;
    rmSync(zip, { force: true });
    rmSync(`${zip}.part`, { force: true });
  }
}

/** Asked each minute by the copier: start a refresh when one is due. True when one was started. */
export function busStopsTick(now: number, log: (line: string) => void, done: () => void): boolean {
  if (busState.running || (busState.nextAt ?? 0) > now) return false;
  const age = busStopsAge();
  if (age !== null) {
    if (age < BUS_REFRESH_DAYS * DAY) { busState.nextAt = now + BUS_REFRESH_DAYS * DAY - age; return false; }
    if (!inRefreshWindow(new Date(now))) return false;
  }
  void refreshBusStops(log).finally(done);
  return true;
}
