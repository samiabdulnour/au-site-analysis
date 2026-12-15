// The wind of every POWER cell over New South Wales, fetched ahead of time.
//
// A wind rose (src/fetch/wind.ts) is five years of NASA POWER's hourly wind
// for the 0.5° × 0.625° cell a site is in, kept half a year. Asked for when a
// sheet is drawn, it is a minute's wait on NASA for the first site of a
// district and nothing for the rest; and a sheet drawn while NASA is down has
// no wind. So the copier (src/mirror/daemon.ts) fetches each cell of the
// State in turn and keeps it where fetchWind looks, one request at a time
// with a pause between: about 440 cells, the first round over an afternoon,
// then each cell again before its half-year is up, at night.

import { readCachedEntry } from '../lib/cache.js';
import { CELL_LAT, CELL_LON, fetchWind, windCell, windKey, WIND_FOLDER } from '../fetch/wind.js';
import type { LonLat } from '../lib/geo.js';
import { inRefreshWindow } from './schedule.js';
import type { Box } from './geom.js';

const DAY = 86_400_000;
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
/** Fetched again once this old, a month before fetchWind's half-year runs out. */
const STALE_DAYS = num(process.env.WIND_REFRESH_DAYS, 150);
/** Between two cells. */
const PAUSE_MS = num(process.env.WIND_PAUSE_MS, 5_000);

/** Every cell whose area touches the box, by its centre. */
export function windCellsOf(b: Box): LonLat[] {
  const out: LonLat[] = [];
  const lat0 = Math.ceil((b.miny - CELL_LAT / 2) / CELL_LAT), lat1 = Math.floor((b.maxy + CELL_LAT / 2) / CELL_LAT);
  const lon0 = Math.ceil((b.minx - CELL_LON / 2) / CELL_LON), lon1 = Math.floor((b.maxx + CELL_LON / 2) / CELL_LON);
  for (let i = lat0; i <= lat1; i++) for (let j = lon0; j <= lon1; j++) out.push(windCell({ lon: j * CELL_LON, lat: i * CELL_LAT }));
  return out;
}

export interface WindCellsState { cells?: number; warm?: number; running?: string; error?: string; fails?: number; nextAt?: number; lastAt?: string }
export const windState: WindCellsState = {};

/** How long ago the cell's wind for the current years was kept; null when it is not kept. */
function ageOf(cell: LonLat): number | null {
  const e = readCachedEntry(WIND_FOLDER, `${windKey(cell)}.json`);
  return e ? Date.now() - e.keptAt.getTime() : null;
}

/** Asked each minute by the copier: fetch the next cell that wants it. True when one was started. */
export function windTick(box: Box, now: number, log: (line: string) => void, done: () => void): boolean {
  if (windState.running || (windState.nextAt ?? 0) > now) return false;
  const cells = windCellsOf(box);
  const ages = cells.map(ageOf);
  windState.cells = cells.length;
  windState.warm = ages.filter((a) => a !== null && a < STALE_DAYS * DAY).length;
  // a cell never fetched, whatever the hour; one growing old, at night
  let i = ages.findIndex((a) => a === null);
  if (i < 0 && inRefreshWindow(new Date(now))) i = ages.findIndex((a) => a !== null && a >= STALE_DAYS * DAY);
  if (i < 0) { windState.nextAt = now + 3_600_000; return false; }
  const cell = cells[i];
  windState.running = `${cell.lat}, ${cell.lon}`;
  void fetchWind(cell).then(() => {
    windState.fails = 0;
    delete windState.error;
    windState.lastAt = new Date().toISOString();
    windState.nextAt = Date.now() + PAUSE_MS;
    windState.warm = (windState.warm ?? 0) + 1;
    if (windState.warm === cells.length) log(`wind: all ${cells.length} cells of the State kept`);
  }, (e) => {
    windState.fails = (windState.fails ?? 0) + 1;
    windState.error = `${cell.lat}, ${cell.lon}: ${(e as Error).message}`.slice(0, 300);
    // NASA has a bad hour now and then: half an hour, then longer, up to six
    windState.nextAt = Date.now() + Math.min(6 * 3_600_000, 30 * 60_000 * 2 ** (windState.fails - 1));
    log(`wind: ${windState.error}`);
  }).finally(() => { delete windState.running; done(); });
  return true;
}
