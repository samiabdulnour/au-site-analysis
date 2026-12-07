// What a layer that could not be had leaves behind.
//
// A layer the sheets can be drawn without (the zoning, the aerial, the
// census) used to fail into an empty list and a WARN line at best, and at
// worst into nothing at all: the sheet came out with the layer missing and no
// word of it. During a portal's maintenance that is the sheet lying. So a
// layer that fails is recorded in the run's ledger as NOT AVAILABLE
// (src/lib/provenance.ts), which logs its WARN line and lets each sheet say so
// in its sources, and the drawing goes on without it.
//
// The essentials (the address's placement, the site's lots) are not soft:
// without them there is no drawing, and the job fails naming the portal.

import { announce, inRun, record, say } from '../lib/provenance.js';
import { UpstreamError, classify, hostOfFailure, reasonOf } from '../lib/upstreams.js';

export interface Source { sourceId: string; label: string }

const hostOf = (url?: string) => { try { return url ? new URL(url).host : undefined; } catch { return undefined; } };

/** The host a failure names, read from its reason ('portal.spatial.nsw.gov.au HTTP 503' -> 'portal.spatial.nsw.gov.au'). */
function hostIn(reason: string): string | undefined {
  const m = reason.match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,})\b/i);
  return m?.[1];
}

/**
 * The ledger's name for one part of a sheet's data, as its WARN line already
 * named it: partOf('country', 'ASDST model') is 'country:asdst-model',
 * 'ASDST model'. A part that fails is NOT AVAILABLE on its own, not the whole
 * source it shares (the census of the LGA failing is not the SA2's).
 */
export function partOf(prefix: string, what: string): Source {
  const slug = what.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { sourceId: `${prefix}:${slug}`, label: what.charAt(0).toUpperCase() + what.slice(1) };
}

/**
 * Where a line goes: inside a run, the run's own log (a fetcher's `log` often
 * defaults to nothing, and the line must still reach the job); outside one,
 * the caller's.
 */
const to = (log?: (m: string) => void) => (inRun() ? undefined : log);

/**
 * Records `source` as NOT AVAILABLE in the run's ledger and logs its WARN line. `why` is the failure, or plain words.
 * The entry names the host that failed (from `url`, the failure, or its reason), as every copy's does: the deck's
 * sources page names the portal by it, and the job page knows by it whether the portal is still down.
 */
export function notAvailable(source: Source, why: unknown, log?: (m: string) => void, url?: string): void {
  const reason = typeof why === 'string' ? why : reasonOf(why, url);
  announce({ ...source, origin: 'not-available', asOf: new Date().toISOString(), reason, host: hostOf(url) ?? hostOfFailure(why) ?? hostIn(reason) }, to(log));
}

/** Records `source` as answered live now (for a layer whose fetcher records nothing itself). */
export function answered(source: Source, url?: string, asOf = new Date().toISOString()): void {
  record({ ...source, origin: 'live', asOf, host: hostOf(url) });
}

/**
 * `work`'s value; when it fails, `fallback`, with the layer recorded NOT
 * AVAILABLE and its WARN line logged. A layer the sheet can be drawn without.
 */
export async function orNotAvailable<T>(work: Promise<T> | (() => Promise<T>), fallback: T, source: Source, log?: (m: string) => void): Promise<T> {
  try {
    return await (typeof work === 'function' ? work() : work);
  } catch (e) {
    notAvailable(source, e, log);
    return fallback;
  }
}

/**
 * A WARN line for a part of a layer that failed while the rest was drawn (one
 * of a council's two planning instruments, a walking route of four), so the
 * gap is never silent. Nothing goes in the ledger: the layer was drawn.
 */
export function warnGap(what: string, e: unknown, log: (m: string) => void = () => {}, url?: string): void {
  const reason = e instanceof UpstreamError || classify(e) !== 'bug' ? reasonOf(e, url) : String((e as Error)?.message ?? e);
  const line = `  WARN ${what} failed: ${reason}`;
  if (inRun()) say(line); else log(line);
}

/** The failure of an essential: the job stops, naming the portal and what it would not give. */
export function essentialFailed(what: string, portal: string, e: unknown): Error {
  const reason = reasonOf(e);
  return new Error(`${what} could not be had from ${portal} (${reason}), and no earlier answer is kept for this site. The portal may be under maintenance: try again later.`, { cause: e });
}
