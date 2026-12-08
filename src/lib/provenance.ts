// Where each layer of a drawing came from: live from its source, or from a
// copy the server kept because the source did not answer.
//
// The public portals the drawings read from go down for maintenance, and a
// sheet drawn while one is down is still worth having, as long as it says
// what it was drawn from. So every fetch that stands a copy in for a live
// answer records it here, and the sheets read the record back as their notes:
// a title-block line naming the copies and their dates, a dagger on each
// legend row drawn from one, a NOT AVAILABLE row for a layer nothing could
// supply, and a red OUT-OF-DATE COPY note when a copy is older than its
// source's limit. Nothing stale is ever shown as live.
//
// The record is a ledger per pipeline run, carried by AsyncLocalStorage so the
// fetchers deep inside a run need no extra argument:
//
//   const bundle = await runWithLedger(async () => {
//     ...fetch and compose...
//     return { ...bundle, provenance: current() };
//   }, { log });
//
// Every bundle carries the ledger as a top-level `provenance` array of
// ProvenanceEntry. An older bundle has none, and sheetNote(undefined) is the
// empty note, so it renders exactly as it did.
//
// The origins other than live:
//   local-verified a layer's local copy (src/mirror/, MIRROR=read) answered,
//                  within its shelf life and its source's limit below:
//                  recorded, but no outage note
//   local-fallback an older local copy stood in when the service failed, or
//                  one newer than the request's last answer
//   last-answer    the answer kept for the exact same request, at any age
//                  (src/lib/lastAnswer.ts, the expired entries of
//                  src/lib/cache.ts, the Overpass cache)
//   area-cache     what was kept for the area drawn (imagery, terrain, tiles)
//   held-edition   a fixed edition held on purpose (canopy 2022, census 2021):
//                  credited as an edition, no outage note
//   not-available  nothing could be had: the sheet says so

import { AsyncLocalStorage } from 'node:async_hooks';

export type Origin =
  | 'live'
  | 'held-edition'
  | 'local-verified'
  | 'local-fallback'
  | 'area-cache'
  | 'last-answer'
  | 'not-available';

export interface ProvenanceEntry {
  /** One id per layer as a sheet names it ('cadastre', 'zoning', or a layer's URL key). Entries are deduplicated on it. */
  sourceId: string;
  /** Plain words as a sheet would name the layer: 'Cadastre', 'Zoning'. */
  label: string;
  origin: Origin;
  /** ISO time the answer was fetched (live) or the copy was kept. */
  asOf: string;
  /** The dataset's own date where it states one (an EPI's currency date, an aerial's flight date). */
  sourceCurrency?: string;
  /** Why a copy stood in, in plain words: 'portal.spatial.nsw.gov.au HTTP 503', 'breaker open since 18:02', 'UPSTREAM_DOWN'. */
  reason?: string;
  /** The host that did not answer, which words the note ('NSW PORTALS' for *.nsw.gov.au). */
  host?: string;
  /** ISO time this was recorded, i.e. when the source was found wanting. Filled in by record(). */
  at?: string;
}

// ---- the ledger ------------------------------------------------------------------

interface Ledger {
  entries: Map<string, ProvenanceEntry>; parent?: Ledger; log?: (m: string) => void;
  /** The LOCAL and WARN lines this run has said, each said once however many requests met the same copy. */
  said: Set<string>;
}
const store = new AsyncLocalStorage<Ledger>();

/** Worst last: a source that was live for one query and a copy for another was drawn from a copy. */
const RANK: Record<Origin, number> = {
  live: 0, 'held-edition': 1, 'local-verified': 2, 'local-fallback': 3, 'area-cache': 4, 'last-answer': 5, 'not-available': 6,
};
/** Origins that mean live failed and a copy stood in. */
const COPIES = new Set<Origin>(['local-fallback', 'area-cache', 'last-answer']);
export const isCopy = (o: Origin): boolean => COPIES.has(o);

/**
 * Runs `fn` with a ledger of its own. `log` is the run's log callback, through
 * which LOCAL and WARN lines from deep inside the fetchers reach the job's log.
 * A run inside another (the deck's streetscape inside the deck) keeps its own
 * ledger, and everything it records is recorded in the enclosing one too.
 */
export function runWithLedger<T>(fn: () => T, opts: { log?: (m: string) => void } = {}): T {
  const parent = store.getStore();
  return store.run({ entries: new Map(), parent, log: opts.log ?? parent?.log, said: new Set() }, fn);
}

/** Inside a pipeline run? Copies are kept and served only there, where they can be labelled. */
export function inRun(): boolean { return store.getStore() !== undefined; }

/** Notes where a layer came from. A no-op outside a run, except that a cache around the fetch (watched) hears of a copy. */
export function record(entry: ProvenanceEntry): void {
  const e: ProvenanceEntry = { ...entry, at: entry.at ?? new Date().toISOString() };
  if (isCopy(e.origin) || e.origin === 'not-available') {
    for (const w of watches.getStore() ?? []) {
      if (e.origin === 'not-available') w.unkept ??= `${e.label} was not available`;
      else if (!w.copy || worse(e, w.copy)) w.copy = e;
    }
  }
  for (let l = store.getStore(); l; l = l.parent) {
    const had = l.entries.get(e.sourceId);
    if (!had || worse(e, had)) l.entries.set(e.sourceId, e);
  }
}

/**
 * Of two entries for one source, is `a` the one to own up to? Of two copies, whatever their kinds, the older: a layer
 * drawn in part from a copy a year old was drawn from an out-of-date copy, however new the copy for the rest of it.
 * Otherwise the worse origin (RANK), and of one origin the older.
 */
export function worse(a: ProvenanceEntry, b: ProvenanceEntry): boolean {
  const ta = Date.parse(a.asOf), tb = Date.parse(b.asOf);
  if (isCopy(a.origin) && isCopy(b.origin) && Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta < tb;
  if (RANK[a.origin] !== RANK[b.origin]) return RANK[a.origin] > RANK[b.origin];
  return ta < tb;       // the same origin: the older copy is the one to own up to
}

// ---- what a cached value leaned on ---------------------------------------------------
//
// A cache that keeps a fetcher's value (src/lib/cache.ts) must not keep one
// that a copy stood in for somewhere inside: written with today's date, a
// month-old last answer would come back next time as a fresh entry, recorded
// live. Nor one with a layer missing, nor an answer its fetcher could not
// vouch for (the local Overpass's empty answer about a window it may not
// hold). So the cache runs its fetcher watched, and record() and notToKeep()
// tell every watch around them. A watch is its own store, apart from the
// ledger: copies stand in outside a pipeline run too (the Overpass cache).

interface Watch { copy?: ProvenanceEntry; unkept?: string }
const watches = new AsyncLocalStorage<Watch[]>();

/** `fn`'s value, with the worst copy that stood in inside it and why it should not be kept, if so. */
export async function watched<T>(fn: () => Promise<T>): Promise<{ value: T; copy?: ProvenanceEntry; unkept?: string }> {
  const w: Watch = {};
  const value = await watches.run([...(watches.getStore() ?? []), w], fn);
  return { value, copy: w.copy, unkept: w.unkept };
}

/** Says the answer being returned is good enough to draw but not to keep: no cache around it should write it. */
export function notToKeep(reason: string): void {
  for (const w of watches.getStore() ?? []) w.unkept ??= reason;
}

/** This run's ledger, one entry per source (the worst origin each was drawn from); [] outside a run. */
export function current(): ProvenanceEntry[] {
  return [...(store.getStore()?.entries.values() ?? [])].map((e) => ({ ...e }));
}

/** A line to the run's log: `log` when given, else the run's own, else stderr (outside a run nobody else would hear it). */
export function say(line: string, log?: (m: string) => void): void {
  const to = log ?? store.getStore()?.log;
  if (to) to(line); else console.error(line);
}

/**
 * Records `entry` and says its log lines (LOCAL for a copy, WARN when that copy
 * is out of date or nothing could be had). The lines are returned as well.
 *
 * A layer is often several requests (the cadastre's lots, its site lots, its
 * neighbours), each answered from a copy kept the same day: each is recorded,
 * but a line is said once a run, so the log has one LOCAL line a layer rather
 * than one a request. A run inside another says nothing the outer run has said.
 */
export function announce(entry: ProvenanceEntry, log?: (m: string) => void): string[] {
  record(entry);
  const lines = logLines(entry);
  for (const l of lines) if (firstTime(l)) say(l, log);
  return lines;
}

/** Has this run, or a run around it, not said `line` yet? Marks it said. Outside a run every line is new. */
function firstTime(line: string): boolean {
  const run = store.getStore();
  for (let l = run; l; l = l.parent) if (l.said.has(line)) return false;
  for (let l = run; l; l = l.parent) l.said.add(line);
  return true;
}

// ---- how old a copy may be ---------------------------------------------------------

/**
 * The known sources, by the ids the fetchers record them under, with the label
 * a sheet names them by and the age past which a copy of them is OUT OF DATE.
 * The limits follow how often each source really changes: the cadastre with
 * every registered plan, the EPI maps with every LEP amendment (weekly), the
 * DA feed daily, the terrain and the 1943 photographs never.
 */
export const SOURCES: Record<string, { label: string; maxAgeDays: number }> = {
  address: { label: 'Address points', maxAgeDays: 90 },
  cadastre: { label: 'Cadastre', maxAgeDays: 45 },
  properties: { label: 'Property boundaries', maxAgeDays: 45 },
  easements: { label: 'Easements', maxAgeDays: 45 },
  'rail-corridors': { label: 'Rail corridors', maxAgeDays: 45 },
  zoning: { label: 'Zoning', maxAgeDays: 21 },
  height: { label: 'Height of buildings', maxAgeDays: 21 },
  fsr: { label: 'Floor space ratio', maxAgeDays: 21 },
  heritage: { label: 'Heritage', maxAgeDays: 21 },
  'lot-size': { label: 'Minimum lot size', maxAgeDays: 21 },
  'property-report': { label: 'Planning Portal property report', maxAgeDays: 21 },
  'planning-layers': { label: 'Planning maps', maxAgeDays: 30 },
  'planning-proposals': { label: 'Planning proposals', maxAgeDays: 7 },
  da: { label: 'Development applications', maxAgeDays: 7 },
  'major-projects': { label: 'Major projects', maxAgeDays: 14 },
  strategies: { label: 'Strategic plans', maxAgeDays: 90 },
  osm: { label: 'OpenStreetMap', maxAgeDays: 30 },
  'osm-buildings': { label: 'Buildings (OSM)', maxAgeDays: 30 },
  buildings: { label: 'Buildings', maxAgeDays: 180 },
  footways: { label: 'Footways', maxAgeDays: 180 },
  location: { label: 'Location map', maxAgeDays: 180 },
  topo: { label: 'Topographic base', maxAgeDays: 180 },
  // the topographic layers one by one, as src/fetch/nswTopo.ts records them (TOPO)
  roads: { label: 'Roads', maxAgeDays: 180 },
  railways: { label: 'Railways', maxAgeDays: 180 },
  stations: { label: 'Train stations', maxAgeDays: 180 },
  parks: { label: 'Parks', maxAgeDays: 180 },
  places: { label: 'Named places', maxAgeDays: 180 },
  complexes: { label: 'Schools, hospitals and other complexes', maxAgeDays: 180 },
  water: { label: 'Water', maxAgeDays: 180 },
  boundaries: { label: 'Administrative boundaries', maxAgeDays: 180 },
  'neighbour-addresses': { label: 'Neighbour addresses', maxAgeDays: 90 },
  policy: { label: 'Housing policy maps', maxAgeDays: 30 },
  aerial: { label: 'Aerial', maxAgeDays: 365 },
  'imagery-dates': { label: 'Imagery dates', maxAgeDays: 365 },
  'aerial-1943': { label: '1943 aerial', maxAgeDays: 36500 },
  dem: { label: 'Terrain', maxAgeDays: 3650 },
  contours: { label: 'Contours', maxAgeDays: 3650 },
  valuation: { label: 'Land values', maxAgeDays: 400 },
  sales: { label: 'Sales', maxAgeDays: 90 },
  census: { label: 'Census', maxAgeDays: 3650 },
  seifa: { label: 'SEIFA', maxAgeDays: 3650 },
  abs: { label: 'ABS', maxAgeDays: 400 },
  schools: { label: 'Schools', maxAgeDays: 120 },
  transit: { label: 'Bus stops', maxAgeDays: 90 },
  routes: { label: 'Walking and driving times', maxAgeDays: 180 },
  wikipedia: { label: 'Wikipedia', maxAgeDays: 365 },
  photos: { label: 'Street photos', maxAgeDays: 365 },
  canopy: { label: 'Tree canopy', maxAgeDays: 3650 },
  wind: { label: 'Wind', maxAgeDays: 3650 },
  tzp: { label: 'Travel zone projections', maxAgeDays: 3650 },
};

/** For a source not in the table: three months, about how often a quiet public layer is republished. */
export const DEFAULT_MAX_AGE_DAYS = 90;

/** Limits for sources recorded under a URL key rather than a name, by what the URL is. */
const MAX_AGE_BY_URL: [RegExp, number][] = [
  [/NSW_Land_Parcel_Property_Theme/i, 45],
  [/mapprod3\.environment\.nsw\.gov\.au\/.*(Planning|ePlanning)/i, 30],
  [/api\.apps1\.nsw\.gov\.au/i, 21],
  [/HistoricalImagery/i, 36500],
  [/NSW_Imagery\b/i, 365],
  [/Elevation|DEM|Contour/i, 3650],
  [/Valuation/i, 400],
  [/portal\.spatial\.nsw\.gov\.au/i, 180],
];

/**
 * How many days a copy of `sourceId` may be before it is OUT OF DATE. A part
 * of a source ('tzp:lga', 'routes:walks', 'policy:tod') keeps its source's limit.
 */
export function maxAgeDays(sourceId: string): number {
  const known = SOURCES[sourceId] ?? SOURCES[sourceId.split(':')[0]];
  if (known) return known.maxAgeDays;
  for (const [re, days] of MAX_AGE_BY_URL) if (re.test(sourceId)) return days;
  return DEFAULT_MAX_AGE_DAYS;
}

// The layers every sheet draws, recognised by their URL so a plain
// queryByExtent is recorded under the name the sheets use.
const KNOWN_LAYERS: [RegExp, string][] = [
  [/NSW_Land_Parcel_Property_Theme[^/]*\/FeatureServer\/12$/i, 'properties'],
  [/NSW_Land_Parcel_Property_Theme[^/]*\/FeatureServer\/9$/i, 'easements'],
  [/NSW_Land_Parcel_Property_Theme[^/]*\/FeatureServer\/7$/i, 'rail-corridors'],
  [/NSW_Land_Parcel_Property_Theme[^/]*\/FeatureServer\/\d+$/i, 'cadastre'],
  [/EPI_Primary_Planning_Layers\/MapServer\/0$/i, 'heritage'],
  [/EPI_Primary_Planning_Layers\/MapServer\/1$/i, 'fsr'],
  [/EPI_Primary_Planning_Layers\/MapServer\/2$/i, 'zoning'],
  [/EPI_Primary_Planning_Layers\/MapServer\/4$/i, 'lot-size'],
  [/EPI_Primary_Planning_Layers\/MapServer\/5$/i, 'height'],
  [/NSW_Elevation_and_Depth_Theme[^/]*\/FeatureServer\/2$/i, 'contours'],
  [/NSW_Geocoded_Addressing_Theme/i, 'address'],
  [/NSW_Water_Theme/i, 'water'],
  [/NSW_Administrative_Boundaries_Theme/i, 'boundaries'],
  [/NSW_Imagery_Dates/i, 'imagery-dates'],
  [/NSW_Imagery\b/i, 'aerial'],
  [/NSW_5M_Elevation/i, 'dem'],
  [/HistoricalImagery1943/i, 'aerial-1943'],
];

/**
 * The id and label a request is recorded under when its caller named none:
 * a known layer by its name ('zoning', 'Zoning'); any other by its layer URL,
 * labelled from the service's name ('Planning Portal Hazard 229').
 */
export function describeSource(url: string): { sourceId: string; label: string } {
  let u: URL;
  try { u = new URL(url); } catch { return { sourceId: url, label: url }; }
  const layer = `${u.host}${u.pathname}`.replace(/\/(query|identify|export|exportImage|getSamples)$/i, '').replace(/\/+$/, '');
  for (const [re, id] of KNOWN_LAYERS) if (re.test(layer)) return { sourceId: id, label: SOURCES[id].label };
  const m = layer.match(/\/([^/]+)\/(?:Map|Feature|Image)Server(?:\/(\d+))?/i);
  const label = m ? `${m[1].replace(/_/g, ' ')}${m[2] ? ` ${m[2]}` : ''}` : u.host;
  return { sourceId: layer, label };
}

/** The source a src/lib/cache.ts folder holds, for the folders the fetchers use. */
const CACHE_FOLDERS: Record<string, string> = {
  schools: 'schools', wikipedia: 'wikipedia', canopy: 'canopy', footways: 'footways', abs: 'abs', tzp24: 'tzp',
  kartaview: 'photos', location: 'location', majorprojects: 'major-projects', 'buildings-overture': 'buildings',
  'buildings-osm': 'osm-buildings', wind: 'wind', strategies: 'strategies', geocode: 'address', osm: 'osm',
};
export function sourceForFolder(folder: string): { sourceId: string; label: string } {
  const id = CACHE_FOLDERS[folder];
  return id ? { sourceId: id, label: SOURCES[id].label } : { sourceId: `cache:${folder}`, label: folder };
}

// ---- dates, in Sydney's time -----------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SYDNEY = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Sydney', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function parts(when: string | number | Date) {
  const p: Record<string, string> = {};
  for (const x of SYDNEY.formatToParts(new Date(when))) p[x.type] = x.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: p.hour.padStart(2, '0'), mm: p.minute.padStart(2, '0') };
}
/** '6 Dec 2026' in Sydney; without the year when `year` is false. */
export function sydneyDate(when: string | number | Date, year = true): string {
  const { y, m, d } = parts(when);
  return `${d} ${MONTHS[m - 1]}${year ? ` ${y}` : ''}`;
}
/** '2026-12-06' in Sydney, as the log lines give it. */
export function sydneyDay(when: string | number | Date): string {
  const { y, m, d } = parts(when);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
/** '18:05' in Sydney. */
export function sydneyTime(when: string | number | Date): string {
  const { hh, mm } = parts(when);
  return `${hh}:${mm}`;
}

const DAY_MS = 24 * 3600 * 1000;
const ageDays = (asOf: string, now: Date) => (now.getTime() - Date.parse(asOf)) / DAY_MS;

// ---- the log lines -------------------------------------------------------------------------

/** '  LOCAL Zoning: last answer kept 2026-12-02 (mapprod3.environment.nsw.gov.au HTTP 503)', and its kin for the other copies. */
export function localLine(label: string, origin: Origin, asOf: string, reason: string): string {
  const day = sydneyDay(asOf);
  if (origin === 'area-cache') return `  LOCAL ${label}: area copy kept ${day} (${reason})`;
  if (origin === 'local-fallback' || origin === 'local-verified') return `  LOCAL ${label}: from the server's copy of ${day} (${reason})`;
  return `  LOCAL ${label}: last answer kept ${day} (${reason})`;
}
/** '  WARN Cadastre: OUT-OF-DATE COPY, kept 2026-09-30, older than 45 days' */
export function outOfDateWarn(label: string, asOf: string, days: number): string {
  return `  WARN ${label}: OUT-OF-DATE COPY, kept ${sydneyDay(asOf)}, older than ${days} days`;
}
/** '  WARN Zoning: NOT AVAILABLE (mapprod3.environment.nsw.gov.au HTTP 503)' */
export function notAvailableWarn(label: string, reason: string): string {
  return `  WARN ${label}: NOT AVAILABLE (${reason})`;
}

/** The lines an entry is logged with: none for live or a held edition. */
export function logLines(e: ProvenanceEntry, now = new Date()): string[] {
  if (e.origin === 'not-available') return [notAvailableWarn(e.label, e.reason ?? 'no answer')];
  if (!isCopy(e.origin)) return [];
  const lines = [localLine(e.label, e.origin, e.asOf, e.reason ?? 'live did not answer')];
  const limit = maxAgeDays(e.sourceId);
  if (ageDays(e.asOf, now) > limit) lines.push(outOfDateWarn(e.label, e.asOf, limit));
  return lines;
}

// ---- what a sheet says --------------------------------------------------------------------

export interface SheetNote {
  /**
   * The title-block line, or null when nothing was drawn from a copy:
   * 'LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: CADASTRE KEPT 30 NOV 2026 · ZONING KEPT 2 DEC 2026'.
   */
  line: string | null;
  /** The red note, or null: 'OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS'. Red in every style. */
  outOfDateLine: string | null;
  /** The sourceIds and labels drawn from copies: their legend rows carry a dagger keyed to `line`. */
  dagger: Set<string>;
  /** Layers nothing could supply, each with its legend row: 'ZONING: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)'. */
  notAvailable: { sourceId: string; label: string; reason: string; line: string }[];
  /** Copies older than their source's limit. */
  outOfDate: { sourceId: string; label: string; asOf: string; maxAgeDays: number }[];
  anyOutOfDate: boolean;
  /**
   * Per source: `asAt` for a summary or feasibility row ('as at 30 Nov 2026 (local copy)', null when live),
   * `retrieved` for the slides' sources table ('6 Dec 2026', '2 Dec 2026 (last answer)', 'not available').
   */
  perSource: Record<string, { label: string; origin: Origin; asAt: string | null; retrieved: string }>;
}

const isNsw = (host?: string) => !!host && /(^|\.)nsw\.gov\.au$/i.test(host.replace(/:\d+$/, ''));
/** The host an entry is about: its own, else the first host-like word of its reason. */
function hostOf(e: ProvenanceEntry): string | undefined {
  return e.host ?? e.reason?.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i)?.[0];
}

/** Turns a ledger into what the sheets say. An empty or missing ledger is the empty note: the sheet as it always was. */
export function sheetNote(entries?: ProvenanceEntry[] | null, now = new Date()): SheetNote {
  const note: SheetNote = { line: null, outOfDateLine: null, dagger: new Set(), notAvailable: [], outOfDate: [], anyOutOfDate: false, perSource: {} };
  if (!entries?.length) return note;

  const copies = entries.filter((e) => isCopy(e.origin));
  for (const e of entries) note.perSource[e.sourceId] = { label: e.label, origin: e.origin, ...dates(e) };

  if (copies.length) {
    // One phrase per copy, labels that share a phrase run together: 'ZONING, HEIGHT KEPT 2 DEC 2026'.
    const groups = new Map<string, string[]>();
    for (const e of copies) {
      note.dagger.add(e.sourceId); note.dagger.add(e.label);
      const held = e.origin === 'local-fallback' ? 'AS HELD' : 'KEPT';
      const tail = e.sourceCurrency
        ? `CURRENT ${sydneyDate(e.sourceCurrency, parts(e.sourceCurrency).y !== parts(e.asOf).y).toUpperCase()}, ${held === 'KEPT' ? 'KEPT' : 'HELD'} ${sydneyDate(e.asOf).toUpperCase()}`
        : `${held} ${sydneyDate(e.asOf).toUpperCase()}`;
      const labels = groups.get(tail) ?? [];
      if (!labels.some((l) => l.toUpperCase() === e.label.toUpperCase())) labels.push(e.label);
      groups.set(tail, labels);
    }
    const hosts = copies.map(hostOf);
    const nsw = hosts.filter(isNsw).length;
    const who = nsw === hosts.length ? 'NSW PORTALS' : nsw ? 'NSW PORTALS AND OTHER SOURCES' : 'SOURCES';
    const when = Math.min(...copies.map((e) => Date.parse(e.at ?? '') || now.getTime()));
    note.line = `LOCAL COPIES USED, ${who} UNAVAILABLE ${sydneyDate(when).toUpperCase()} ${sydneyTime(when)}: `
      + [...groups].map(([tail, labels]) => `${labels.join(', ').toUpperCase()} ${tail}`).join(' · ');

    for (const e of copies) {
      const limit = maxAgeDays(e.sourceId);
      if (ageDays(e.asOf, now) > limit) note.outOfDate.push({ sourceId: e.sourceId, label: e.label, asOf: e.asOf, maxAgeDays: limit });
    }
    note.anyOutOfDate = note.outOfDate.length > 0;
    if (note.anyOutOfDate) {
      note.outOfDateLine = 'OUT-OF-DATE COPY: ' + note.outOfDate
        .map((o) => `${o.label.toUpperCase()} KEPT ${sydneyDate(o.asOf).toUpperCase()}, OLDER THAN ${o.maxAgeDays} DAYS`).join(' · ');
    }
  }

  for (const e of entries.filter((x) => x.origin === 'not-available')) {
    const reason = e.reason ?? 'no answer';
    const why = /UPSTREAM_DOWN/.test(reason) ? 'PORTAL DOWN'
      : /HTTP 4\d\d|refused request|invalid query/i.test(reason) ? 'REQUEST REFUSED'
        : isNsw(hostOf(e)) ? 'PORTAL DOWN' : 'SOURCE DOWN';
    note.notAvailable.push({ sourceId: e.sourceId, label: e.label, reason, line: `${e.label.toUpperCase()}: NOT AVAILABLE (${why} ${sydneyDate(e.at ?? now).toUpperCase()})` });
  }
  return note;
}

function dates(e: ProvenanceEntry): { asAt: string | null; retrieved: string } {
  const d = sydneyDate(e.asOf);
  switch (e.origin) {
    case 'live': return { asAt: null, retrieved: d };
    case 'held-edition': return { asAt: null, retrieved: `${d} (held edition)` };
    case 'last-answer': return { asAt: `as at ${d} (local copy)`, retrieved: `${d} (last answer)` };
    case 'not-available': return { asAt: 'not available', retrieved: 'not available' };
    default: return { asAt: `as at ${d} (local copy)`, retrieved: `${d} (local copy)` };
  }
}

/** A source's dates by its id or its label (any case), for a renderer that knows only one of them. */
export function forSource(note: SheetNote, idOrLabel: string): SheetNote['perSource'][string] | undefined {
  if (note.perSource[idOrLabel]) return note.perSource[idOrLabel];
  const want = idOrLabel.toLowerCase();
  return Object.values(note.perSource).find((s) => s.label.toLowerCase() === want);
}

/** Does a legend row for this source carry the dagger? */
export function hasDagger(note: SheetNote, idOrLabel: string): boolean {
  if (note.dagger.has(idOrLabel)) return true;
  const want = idOrLabel.toLowerCase();
  return [...note.dagger].some((d) => d.toLowerCase() === want);
}
