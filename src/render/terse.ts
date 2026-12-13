/**
 * Short text on the pages (Sami, 13 Dec 2026: "less text is better … its for professionals which understand the
 * methodology … they dont have time to go through full paragraphs"). The decks keep writing their full wording, and
 * these cut it where it is set:
 *
 * - the lead (narrative): its first two sentences;
 * - a key's label: its first sentence, no brackets, cut at a comma, colon or semicolon to about 60 characters;
 * - a page's sources line: the publishers alone, each named once, with the credits licences ask for kept word for
 *   word (Google's "© Google; imagery © …", OpenStreetMap's ODbL), and a pointer to the assumptions page. The method,
 *   the caveats and the disclaimer go: the cover carries the disclaimer, the assumptions and sources pages the rest.
 *
 * SHEET_TEXT=full sets every page as it was.
 */

export const terse = () => process.env.SHEET_TEXT !== 'full';

/** Sentences: a full stop, question or exclamation mark followed by a space and a capital, a digit or a quote. */
const sentences = (text: string): string[] =>
  text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"‘'(])/).filter(Boolean);

const LEAD_MAX = 200;
/**
 * The lead: its first `n` sentences, as many as fit in about LEAD_MAX characters, one at least; a first sentence
 * longer than that cut at a clause (shortNote).
 */
export function shortLead(text: string, n = 2, max = LEAD_MAX): string {
  if (!terse() || !text) return text;
  const all = sentences(text).slice(0, n);
  let out = '';
  for (const s of all) { const next = out ? `${out} ${s}` : s; if (out && next.length > max) break; out = next; }
  return out.length > max ? shortNote(out, max) : out;
}

/**
 * A note or a list item: its first sentence; one longer than `max` cut at the last semicolon, else comma, before
 * it (the words before whole), else before a colon, and given its full stop.
 */
export function shortNote(text: string, max = 120): string {
  if (!terse() || !text) return text;
  let t = sentences(text)[0] ?? text;
  if (t.length <= max) return t;
  const head = t.slice(0, max + 1);
  // (never inside brackets: "Parramatta (skyline, 6.6 km…" cut at its comma left the bracket open)
  const open = (i: number) => (head.slice(0, i).match(/\(/g) ?? []).length > (head.slice(0, i).match(/\)/g) ?? []).length;
  const at = (re: RegExp) => [...head.matchAll(re)].map((m) => m.index!).filter((i) => i >= 25 && !open(i)).pop();
  // (else the first semicolon outside brackets past the limit: a clause whole is better than a sentence too long)
  const later = [...t.matchAll(/;\s/g)].map((m) => m.index!).find((i) => i > max && (t.slice(0, i).match(/\(/g) ?? []).length <= (t.slice(0, i).match(/\)/g) ?? []).length);
  const cut = at(/;\s/g) ?? at(/,\s/g) ?? at(/:\s/g) ?? later;
  if (cut) t = t.slice(0, cut).replace(/[\s,;:–—-]+$/, '');
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

const KEY_MAX = 60;
/** A key's label: the first sentence, without brackets, cut at a separator to about KEY_MAX characters. */
export function shortKey(label: string, max = KEY_MAX): string {
  if (!terse() || !label) return label;
  let t = sentences(label)[0] ?? label;
  t = t.replace(/\s*\([^()]*\)/g, '').replace(/\s+([,;:])/g, '$1').replace(/[.;:,]\s*$/, '').trim();
  if (t.length <= max) return t;
  // a label that names its thing before a colon: the name alone
  const colon = t.indexOf(': ');
  if (colon >= 10 && colon <= max) return t.slice(0, colon);
  // the last comma, semicolon or colon before the limit, the words before it whole
  const cut = [...t.slice(0, max + 1).matchAll(/[,;:]\s/g)].map((m) => m.index!).filter((i) => i >= 10).pop();
  return cut ? t.slice(0, cut) : t;
}

/**
 * The publishers a sources line may name, in the words the short line gives them. The first match of each is taken,
 * in the order the line names them.
 */
const PUBLISHERS: [RegExp, string][] = [
  [/Google satellite imagery\s*\((©[^)]*)\)/, 'Google ($1)'],
  [/Google(?:'s|’s)? (?:Photorealistic )?3D Tiles/, 'Google 3D Tiles (© Google)'],
  [/Google Open Buildings/, 'Google Open Buildings'],
  [/Google Street View/, 'Google Street View (© Google)'],
  [/Overture/, 'Overture Maps'],
  [/OpenStreetMap|\bOSM\b/, 'OpenStreetMap (© OpenStreetMap contributors, ODbL)'],
  [/Microsoft/, 'Microsoft'],
  [/Esri/, 'Esri Community Maps'],
  [/Mapillary/, 'Mapillary (CC BY-SA)'],
  [/KartaView/, 'KartaView (CC BY-SA)'],
  [/Valhalla/, 'Valhalla'],
  [/NSW Imagery|Historical Imagery|SIX Maps|NSW Spatial Services|NSW cadastre|digital cadastre|DFSI|elevation model|contours/, 'NSW Spatial Services'],
  [/ePlanning|Planning Portal|NSW Planning|DPHI|Department(?:'s|’s)? (?:planning|Major)|Major Projects|EPI primary|SEPP/, 'NSW Planning'],
  [/Valuer General/, 'NSW Valuer General'],
  [/Heritage NSW|State Heritage Register/, 'Heritage NSW'],
  [/DCCEEW|NPWS|National Parks and Wildlife/, 'NSW DCCEEW'],
  [/National Native Title Tribunal/, 'National Native Title Tribunal'],
  [/national heritage lists|Register of the National Estate/, 'Australian Government heritage lists'],
  [/NSW RFS|bushfire/, 'NSW RFS'],
  [/Subsidence Advisory/, 'Subsidence Advisory NSW'],
  [/ABS|Census/, 'ABS (CC BY 4.0)'],
  [/TfNSW|Transport for NSW|Travel Zone/, 'Transport for NSW'],
  [/Wikipedia/, 'Wikipedia (CC BY-SA)'],
  [/NOAA/, 'NOAA'],
  [/MERRA-2|NASA|POWER Project/, 'NASA POWER'],
  [/Geoscape/, 'Geoscape'],
  [/Government Property Index/, 'NSW Government Property Index'],
  [/Vexcel|Airbus|Maxar/, ''],
];

/**
 * A page's sources line, short: "Sources: Google (© Google; imagery ©2026 Vexcel Imaging US, Inc.), NSW Spatial
 * Services, Overture Maps." and, where the line points to the assumptions, "Assumptions: page 17." A line that names
 * no publisher is dropped, but for its pointer.
 */
export function shortSources(text: string): string {
  if (!terse() || !text) return text;
  const t = text.replace(/\s+/g, ' ');
  const found: { at: number; name: string }[] = [];
  for (const [re, name] of PUBLISHERS) {
    const m = t.match(re);
    if (!m || m.index === undefined) continue;
    const said = m[0].replace(re, name);
    if (!said || found.some((f) => f.name === said)) continue;
    found.push({ at: m.index, name: said });
  }
  // Google's photograph credit carries © Google: a 3D Tiles credit after it needs none of its own
  const names = found.sort((p, q) => p.at - q.at).map((f) => f.name)
    .map((n, _, all) => (n === 'Google 3D Tiles (© Google)' && all.some((o) => o.startsWith('Google ('))) ? 'Google 3D Tiles' : n);
  const page = t.match(/assumptions are on page (\d+)/i)?.[1];
  return [names.length ? `Sources: ${names.join(', ')}.` : '', page ? `Assumptions: page ${page}.` : ''].filter(Boolean).join(' ');
}
