// What a finished drawing was drawn from, as the server keeps it with the job: the local copies that stood in and the
// layers nothing could supply, read from the bundles the worker wrote, and whether the portals it waited on are still
// down. A drawing made from copies is handed to the next person who asks for it only while that is so: once the
// portals answer again, the same request draws afresh from live data.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isCopy, sheetNote, sydneyDate, worse, type Origin, type ProvenanceEntry } from '../lib/provenance.js';

/** The bundles a job's worker writes to its data folder, one or two a sheet (src/pipeline.ts). */
export const BUNDLE_FILES = ['bundle.json', 'site_bundle.json', 'summary.json', 'feasibility.json', 'slides_bundle.json', 'streetscape_bundle.json'];

const ORIGINS = new Set(Object.keys({
  live: 1, 'held-edition': 1, 'local-verified': 1, 'local-fallback': 1, 'area-cache': 1, 'last-answer': 1, 'not-available': 1,
} satisfies Record<Origin, 1>));
/** Is this a ledger entry, its dates readable? (A record read back from disk is checked before anything words it.) */
export const isEntry = (e: unknown): e is ProvenanceEntry => {
  const x = e as Record<string, unknown> | null;
  return !!x && typeof x.sourceId === 'string' && typeof x.label === 'string' && typeof x.asOf === 'string' && Number.isFinite(Date.parse(x.asOf))
    && ORIGINS.has(String(x.origin)) && (x.at === undefined || (typeof x.at === 'string' && Number.isFinite(Date.parse(x.at))));
};
/** Did this entry want for a live answer: a copy stood in, or nothing did? */
export const wanting = (e: ProvenanceEntry): boolean => isCopy(e.origin) || e.origin === 'not-available';

/**
 * The `"provenance": [...]` ledger in a bundle's JSON, found and parsed without parsing the rest: a deck's bundle runs
 * to tens of megabytes, and the server reads it in its own event loop. The last such key wins (the ledger is written
 * last); undefined when there is none or it is not a ledger.
 */
export function ledgerInJson(text: string): ProvenanceEntry[] | undefined {
  for (let at = text.lastIndexOf('"provenance"'); at >= 0; at = at ? text.lastIndexOf('"provenance"', at - 1) : -1) {
    let i = at + '"provenance"'.length;
    while (/\s/.test(text[i] ?? '')) i++;
    if (text[i] !== ':') continue;
    i++;
    while (/\s/.test(text[i] ?? '')) i++;
    if (text[i] !== '[') continue;
    // to the bracket that closes it, stepping over strings (a reason may hold a bracket)
    let depth = 0, inString = false, end = -1;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inString) { if (c === '\\') j++; else if (c === '"') inString = false; continue; }
      if (c === '"') inString = true;
      else if (c === '[' || c === '{') depth++;
      else if ((c === ']' || c === '}') && --depth === 0) { end = j; break; }
    }
    if (end < 0) continue;
    try {
      const v = JSON.parse(text.slice(i, end + 1));
      if (Array.isArray(v) && v.every(isEntry)) return v;
    } catch { /* not a ledger after all */ }
  }
  return undefined;
}

/**
 * What a job's drawing waited on, from every bundle in its folder: each source drawn from a copy or not had at all,
 * at the worst any of its bundles records, as the run's ledger keeps it (src/lib/provenance.ts worse: of two copies
 * the older, whatever their kinds). Undefined when everything was live, or the bundles carry no ledger
 * (all of them before ledgers): such a job is reused as it always was.
 */
export async function drawnFrom(outDir: string): Promise<ProvenanceEntry[] | undefined> {
  const worst = new Map<string, ProvenanceEntry>();
  for (const f of BUNDLE_FILES) {
    const text = await readFile(join(outDir, 'data', f), 'utf8').catch(() => '');
    for (const e of (text && ledgerInJson(text)) || []) {
      if (!wanting(e)) continue;
      const had = worst.get(e.sourceId);
      if (!had || worse(e, had)) worst.set(e.sourceId, e);
    }
  }
  return worst.size ? [...worst.values()] : undefined;
}

/**
 * The breakers as src/lib/upstreams.ts summary() gives them: the services whose breaker is open (`halfOpen` once its
 * ten minutes are over and no probe is out), and UPSTREAM_DOWN.
 */
export interface Upstreams { open: { service: string; halfOpen?: boolean }[]; forced: string[] }

const hostPart = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/:\d+$/, '');
/** The host an entry waited on: its own, else the first host-like word of its reason. */
const hostOf = (e: ProvenanceEntry) => e.host ?? e.reason?.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i)?.[0];

/**
 * Is every host this drawing waited on still down (its breaker open, or forced down by UPSTREAM_DOWN)? Then drawing
 * it again would only draw the same copies, and the one already drawn may be handed out. An entry with no host to
 * check counts as back: better to draw again than to hand out copies nobody can vouch are still needed. So does a
 * breaker past its ten minutes with no probe out: the next request would go live and may well find the portal back,
 * and until some request does, nothing says it is still down.
 */
export function portalsStillDown(entries: ProvenanceEntry[], up: Upstreams): boolean {
  const down = new Set([...up.open.filter((o) => !o.halfOpen).map((o) => hostPart(o.service)), ...up.forced.map(hostPart)]);
  return entries.every((e) => { const h = hostOf(e); return !!h && down.has(hostPart(h)); });
}

/** What the job page says of a drawing drawn from copies. */
export interface LocalCopies {
  copies: { label: string; kept: string; outOfDate: boolean }[];
  notAvailable: string[];
  /** Some portal it waited on answers again: drawing it again would draw from live data. */
  portalsBack: boolean;
}

export function localCopies(entries: ProvenanceEntry[], drawn: Date, up: Upstreams): LocalCopies {
  const old = new Set(sheetNote(entries, drawn).outOfDate.map((o) => o.sourceId));
  return {
    copies: entries.filter((e) => isCopy(e.origin)).map((e) => ({ label: e.label, kept: sydneyDate(e.asOf), outOfDate: old.has(e.sourceId) })),
    notAvailable: entries.filter((e) => e.origin === 'not-available').map((e) => e.label),
    portalsBack: !portalsStillDown(entries, up),
  };
}

/** A list for UPSTREAM_DOWN as an operator typed it: hosts or host/service prefixes, comma separated; null when malformed. */
export function upstreamDownList(typed: unknown): string | null {
  const list = String(typed ?? '').split(',').map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')).filter(Boolean);
  if (list.length > 12 || list.some((s) => s.length > 160 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/[a-z0-9_.~-]+)*$/i.test(s))) return null;
  return list.join(',');
}
