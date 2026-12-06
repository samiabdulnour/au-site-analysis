// Is an answer the thing that was asked for, or something standing in its
// place? Checked before anything is kept.
//
// A portal under maintenance rarely says so with a status code. It answers
// 200 with a web page ("This service is undergoing maintenance"), or with
// ArcGIS JSON whose only content is an error, and Overpass answers a query it
// gave up on with valid JSON and a remark. Kept, any of these would be served
// as the copy the next time the source is down, for as long as the copy is
// kept. So nothing is written to a cache or the last-answer store until it has
// passed the check for what it should be. Each check returns null when the
// answer is good and the reason in plain words when it is not.

/** A web page where data was expected: a maintenance or error page, a login wall. */
export function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 1024).trimStart().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('<head') || head.startsWith('<body')
    || (head.startsWith('<') && /<(html|head|body|title)[\s>]/.test(head));
}

export type ImageKind = 'png' | 'jpeg' | 'tiff';

/** What kind of picture the bytes are, by their first bytes; null for anything else. */
export function imageKind(b: Uint8Array): ImageKind | null {
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 4 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a))) return 'tiff';
  return null;
}

/**
 * Bytes that should be a picture: one of `kinds` (any of the three unless
 * said) and at least `minBytes` long (100 unless said: a real tile or export
 * is never smaller, an empty or truncated one often is).
 */
export function checkImage(b: Uint8Array, opts: { kinds?: ImageKind[]; minBytes?: number } = {}): string | null {
  const kind = imageKind(b);
  if (!kind) {
    const text = new TextDecoder().decode(b.subarray(0, 512));
    if (looksLikeHtml(text)) return 'a web page, not a picture';
    if (text.trimStart().startsWith('{')) return 'JSON (an error), not a picture';
    return 'not a picture';
  }
  if (opts.kinds && !opts.kinds.includes(kind)) return `a ${kind}, not a ${opts.kinds.join(' or ')}`;
  const min = opts.minBytes ?? 100;
  if (b.length < min) return `a picture of ${b.length} bytes, too small to be whole`;
  return null;
}

/** Text that should be data: not empty, and not a web page unless one was asked for. */
export function checkText(text: string, opts: { html?: boolean } = {}): string | null {
  if (!text.trim()) return 'an empty answer';
  if (!opts.html && looksLikeHtml(text)) return 'a web page, not data';
  return null;
}

/** What an ArcGIS answer must hold to be the answer: features for a query, a count for a count, and so on. */
export type ArcgisShape = 'features' | 'count' | 'results' | 'samples' | 'any';

/** An ArcGIS REST answer, parsed: an object, no `error`, and what `shape` says it should have. */
export function checkArcgis(data: unknown, shape: ArcgisShape = 'any'): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'not an ArcGIS answer';
  const d = data as Record<string, unknown>;
  if (d.error) return `an ArcGIS error: ${JSON.stringify(d.error).slice(0, 200)}`;
  if (shape === 'features' && !Array.isArray(d.features)) return 'an ArcGIS answer without features';
  if (shape === 'count' && typeof d.count !== 'number') return 'an ArcGIS answer without a count';
  if (shape === 'results' && !Array.isArray(d.results)) return 'an ArcGIS answer without results';
  if (shape === 'samples' && !Array.isArray(d.samples)) return 'an ArcGIS answer without samples';
  return null;
}

/**
 * The remark Overpass adds to an answer it gave up on part-way ("runtime
 * error: Query timed out in "query" at line 3 after 26 seconds", "runtime
 * error: Query run out of memory"), or null. Such an answer is valid JSON
 * holding whatever was found before the server stopped: drawn, it would be a
 * map with half its buildings and no warning.
 */
export function overpassRemark(data: unknown): string | null {
  const r = (data as { remark?: unknown } | null)?.remark;
  if (typeof r !== 'string') return null;
  return /runtime error|timed out|out of memory|error|rate_limited|Dispatcher/i.test(r) ? r.trim() : null;
}

/** An Overpass answer, parsed: an object with elements, and no error remark. */
export function checkOverpass(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'not an Overpass answer';
  const remark = overpassRemark(data);
  if (remark) return `Overpass gave up: ${remark.slice(0, 160)}`;
  if (!Array.isArray((data as { elements?: unknown }).elements)) return 'an Overpass answer without elements';
  return null;
}

/**
 * A value about to be kept as JSON: something, and not an upstream's error
 * standing in for the answer (an ArcGIS `{error}`, an Overpass error remark).
 */
export function checkValue(value: unknown): string | null {
  if (value === undefined) return 'nothing';
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const err = (value as { error?: unknown }).error;
    if (err && typeof err === 'object' && ('code' in err || 'message' in err)) return `an error: ${JSON.stringify(err).slice(0, 200)}`;
    const remark = overpassRemark(value);
    if (remark) return `Overpass gave up: ${remark.slice(0, 160)}`;
  }
  return null;
}
