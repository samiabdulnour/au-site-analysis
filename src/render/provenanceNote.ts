// What a drawing says about the copies it was drawn from. src/lib/provenance.ts keeps a pipeline run's ledger and
// words its note (sheetNote); this is what the sheets and the decks share to set that note down: the ledger a bundle
// carries, the dagger on a legend row or a page's sources line drawn from a copy, the red OUT-OF-DATE COPY words,
// and "as at" on a control a copy stood in for.
//
// A bundle drawn before ledgers, or one drawn wholly live, reads as the empty note everywhere here, and every
// function below hands its input back untouched for it: those drawings come out exactly as they always did.

import { isCopy, sheetNote, sydneyDate, type Origin, type ProvenanceEntry, type SheetNote } from '../lib/provenance.js';

/** The mark on a legend row or a sources line drawn from a copy, keyed to the note that names the copies. */
export const DAGGER = '†';
/** The OUT-OF-DATE COPY words, red in every style (the architect's choice): the red of the PRELIMINARY stamp. */
export const OUT_OF_DATE_RED = '#e30000';

/** The ledger a bundle carries (its top-level `provenance`), or undefined for a bundle from before ledgers. */
export function ledgerOf(b: unknown): ProvenanceEntry[] | undefined {
  const p = (b as { provenance?: unknown } | null | undefined)?.provenance;
  return Array.isArray(p) && p.length ? (p as ProvenanceEntry[]) : undefined;
}

/**
 * When the drawing was made. A copy is out of date or not against that, not against the day a bundle happens to be
 * drawn again, so a sheet recomposed next month says what it said.
 */
export function drawnAt(b: unknown): Date {
  const t = Date.parse(String((b as { generatedAt?: unknown } | null | undefined)?.generatedAt ?? ''));
  return Number.isFinite(t) ? new Date(t) : new Date();
}

/** The note a bundle's ledger makes: the empty note for a bundle with none. */
export function noteOf(b: unknown): SheetNote {
  return sheetNote(ledgerOf(b), drawnAt(b));
}

/** A source as a sheet's row knows it: its id ('zoning'), or a test on the ids of layers recorded by their URL. */
export type SourceTest = string | RegExp;

/** The walking catchments, routes and journeys, each recorded as a part of the routes ('routes:isochrones'). */
export const ROUTES: SourceTest = /^routes(:|$)/;
const passes = (idOrLabel: string, t: SourceTest) => (typeof t === 'string' ? idOrLabel.toLowerCase() === t.toLowerCase() : t.test(idOrLabel));

/** Was any of these sources drawn from a copy? */
export function fromCopy(note: SheetNote, tests: SourceTest[]): boolean {
  for (const d of note.dagger) if (tests.some((t) => passes(d, t))) return true;
  return false;
}

/**
 * A legend label's lines, already wrapped, with the dagger after the last when what the row draws came from a copy.
 * Wrapped first and marked after, so the dagger is never a word the wrap can carry onto a line of its own (a label of
 * 25 or 26 characters at the legend's 26 did that, leaving a line that held nothing but the mark).
 */
export function daggered(lines: string[], note: SheetNote, tests: SourceTest[]): string[] {
  return lines.length && fromCopy(note, tests) ? [...lines.slice(0, -1), `${lines[lines.length - 1]} ${DAGGER}`] : lines;
}

/** The note in a sheet's title block: the line naming the copies, keyed to the legend's daggers, and the red line. */
export interface CopyNote {
  line: string | null; red: string | null;
  /** A page's note only: the copies' line on its own, without the dagger or the missing layers. */
  copy?: string | null;
  /** A page's note only: the layers it could not have, each 'RELIEF: NOT AVAILABLE (PORTAL DOWN 14 DEC 2026)'. */
  missing?: string[];
}

/**
 * The title block's note for this ledger, or undefined when nothing was drawn from a copy. A sheet with no legend
 * rows to mark (the development summary, whose rows say "as at" themselves) sets it without the dagger.
 */
export function titleNote(note: SheetNote, dagger = true): CopyNote | undefined {
  if (!note.line && !note.outOfDateLine) return undefined;
  return { line: note.line ? `${dagger ? `${DAGGER} ` : ''}${note.line}` : null, red: note.outOfDateLine };
}

// ---- controls drawn from a copy ---------------------------------------------------------

/** The sources each control row of the development summary and the feasibility's table is read from. */
const CONTROL_SOURCES: [RegExp, SourceTest[]][] = [
  [/^ADDRESS$/, ['address']],
  [/^(DP|SITE AREA|FRONTAGES)$/, ['cadastre']],
  [/^GROUND LEVEL$/, ['contours', 'dem']],
  [/^LAND USE$/, ['zoning']],
  [/^BUILDING HEIGHT/, ['height']],
  [/^FLOOR SPACE RATIO/, ['fsr']],
  [/^GROSS FLOOR AREA/, ['fsr', 'cadastre']],
  [/^MIN\. LOT SIZE/, ['lot-size']],
  [/^HERITAGE$/, ['heritage']],
];

const RANK: Record<Origin, number> = {
  live: 0, 'held-edition': 1, 'local-verified': 2, 'local-fallback': 3, 'area-cache': 4, 'last-answer': 5, 'not-available': 6,
};

/** Of the sources these tests name, the one drawn from the worst origin, with its dates (undefined when all were live). */
function worstOf(note: SheetNote, tests: SourceTest[]): (SheetNote['perSource'][string] & { sourceId: string }) | undefined {
  let worst: (SheetNote['perSource'][string] & { sourceId: string }) | undefined;
  for (const [sourceId, s] of Object.entries(note.perSource)) {
    if (!isCopy(s.origin) && s.origin !== 'not-available') continue;
    if (!tests.some((t) => passes(sourceId, t) || passes(s.label, t))) continue;
    if (!worst || RANK[s.origin] > RANK[worst.origin]) worst = { ...s, sourceId };
  }
  return worst;
}

/** 'NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)': a NOT AVAILABLE legend row's words without the layer's name. */
function notAvailableWords(note: SheetNote, sourceId: string): string {
  const row = note.notAvailable.find((n) => n.sourceId === sourceId);
  return row ? row.line.replace(/^.*?:\s*(?=NOT AVAILABLE)/, '') : 'NOT AVAILABLE';
}

/**
 * The control rows with what the ledger says of them: a row read from a copy gains "as at 30 Nov 2026 (local copy)"
 * under its value; a row whose layer could not be had says NOT AVAILABLE in place of a value it never read (its "No
 * height of building control mapped" would be a claim about a map nobody saw). Only the site's rows and the LEP's,
 * the section after the project summary, are read from the portals; the rest are the study's own.
 */
export function controlsAsAt<R extends { label?: string; controls?: string[]; section?: boolean; head?: boolean }>(rows: R[], note: SheetNote): R[] {
  if (!Object.keys(note.perSource).length) return rows;
  let section = '', previous = '';
  return rows.map((r) => {
    if (r.section) { previous = section; section = r.label ?? ''; return r; }
    const read = section === 'SITE INFO' || previous === 'PROJECT SUMMARY';
    if (!read || r.head || !r.label) return r;
    const tests = CONTROL_SOURCES.find(([re]) => re.test(r.label!))?.[1];
    const worst = tests && worstOf(note, tests);
    if (!worst) return r;
    if (worst.origin === 'not-available') return { ...r, controls: [notAvailableWords(note, worst.sourceId)] };
    return worst.asAt ? { ...r, controls: [...(r.controls ?? []), worst.asAt] } : r;
  });
}

// ---- a page's sources line ----------------------------------------------------------------

/**
 * The words a page's sources line names each source by, as the decks write them. A page names its sources in
 * plain words rather than by id, so its dagger follows what its line says it read: a page whose line names NSW
 * ePlanning carries the dagger when the zoning came from a copy, and a page that names only the census does not.
 */
// The tests name the ids the fetchers record (src/fetch/*.ts, src/pipeline.ts): a layer's own ('zoning', 'roads'), a
// part of one ('routes:walks', 'policy:tod', 'location:roads'), or a layer recorded by its URL.
const PAGE_WORDS: { tests: SourceTest[]; words: RegExp }[] = [
  { tests: ['cadastre', 'properties', 'easements', 'rail-corridors', /^site-data:lot/, /NSW_Land_Parcel_Property_Theme/i], words: /cadastr|property register|\blots?\b|frontages and addresses/i },
  { tests: ['address', 'neighbour-addresses', /NSW_Geocoded_Addressing_Theme/i], words: /address|geocod/i },
  { tests: ['zoning', 'height', 'fsr', 'lot-size', 'heritage', /EPI_Primary_Planning_Layers/i], words: /ePlanning|\bLEP\b|\bEPI\b|zon(e|es|ing)\b|height of building|floor space|heritage|controls? (from|at)/i },
  { tests: ['planning-layers', 'planning-proposals', /mapprod3\.environment\.nsw\.gov\.au/i], words: /ePlanning|planning proposal|hazard|protection layers|policy maps?/i },
  { tests: ['policy', /^policy:/], words: /\bTOD\b|Transport Oriented|town.centre|State significant (development )?site|precinct maps?|policy maps?/i },
  { tests: [/^planning-context:/], words: /contributions?\b|\bthe DCP\b|local plan/i },
  { tests: ['property-report', /api\.apps1\.nsw\.gov\.au/i], words: /Planning Portal|property (report|API)/i },
  { tests: ['da'], words: /Online DA|development application/i },
  { tests: ['major-projects'], words: /Major Projects|State significant/i },
  { tests: ['strategies', /^strategies:/], words: /strategic planning|planning-regions|plans-by-region/i },
  { tests: ['topo', 'location', /^location:/, 'roads', 'railways', 'stations', 'parks', 'places', 'complexes', 'water', 'boundaries',
    /NSW_(Transport|Water|Administrative_Boundaries)_Theme|Features_of_Interest|NSW_FOI_/i], words: /NSW Spatial Services|\broads?\b|\brail\b|stations?\b|\bwater\b|administrative boundar/i },
  { tests: ['aerial', 'imagery-dates', /NSW_Imagery/i], words: /NSW Imagery|aerial|photograph under/i },
  { tests: ['aerial-1943', /HistoricalImagery/i], words: /1943/ },
  { tests: ['dem', 'contours', /Elevation/i], words: /elevation model|contours?|terrain|ground from/i },
  { tests: ['valuation', 'sales', /^people:(land-values|sales)$/, /Valuation/i], words: /Valuer General|land values?|\bsales\b/i },
  { tests: ['osm', 'osm-buildings', 'footways'], words: /OpenStreetMap|\bOSM\b|Overpass/i },
  { tests: ['buildings'], words: /Overture|footprints?/i },
  { tests: ['transit'], words: /bus stops?|Transport for NSW|TfNSW/i },
  { tests: [ROUTES, /^movement:/], words: /Valhalla|isochrones?/i },
  { tests: ['census', 'seifa', 'abs', /^people:(abs|census|population|seifa)/], words: /\bABS\b|Census|SEIFA/i },
  { tests: ['tzp', /^tzp:/, 'people:tzp24'], words: /Travel Zone Projections/i },
  { tests: ['schools', 'people:schools'], words: /schools?\b/i },
  { tests: ['native-title', 'vegetation-1750', 'asdst', /^country:/], words: /Native Title|pre-1750|ASDST|Aboriginal Places/i },
  { tests: ['wikipedia'], words: /Wikipedia/i },
  { tests: ['photos'], words: /Wikimedia|KartaView|Mapillary/i },
  { tests: ['canopy'], words: /canopy/i },
  { tests: ['wind'], words: /\bwinds?\b|NASA POWER/i },
];

/** A label as a whole word or phrase in a line: 'Wind' is not in "window", nor 'ABS' in "absent". */
const saysLabel = (text: string, label: string) =>
  new RegExp(`(^|[^A-Za-z0-9])${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9])`, 'i').test(text);

/** The ledger's copies and missing layers a sources line names, by the words it names them in. */
export function namedIn(text: string, ledger: ProvenanceEntry[] | undefined): ProvenanceEntry[] {
  if (!ledger?.length || !text) return [];
  return ledger.filter((e) => (isCopy(e.origin) || e.origin === 'not-available') && (
    PAGE_WORDS.some((g) => g.words.test(text) && g.tests.some((t) => passes(e.sourceId, t) || passes(e.label, t)))
    || saysLabel(text, e.label)));
}

/**
 * What a page's sources line adds, or undefined when it names nothing drawn from a copy or missing: its dagger, the
 * note keyed to it naming only the copies this page read (and the layers it could not have), and the red line where
 * one of them is out of date.
 */
export function pageNote(text: string, ledger: ProvenanceEntry[] | undefined, now: Date): CopyNote | undefined {
  const named = namedIn(text, ledger);
  if (!named.length) return undefined;
  const n = sheetNote(named, now);
  const line = [n.line ? `${DAGGER} ${n.line}` : '', ...n.notAvailable.map((x) => x.line)].filter(Boolean).join(' · ');
  return { line: line || null, red: n.outOfDateLine, copy: n.line || null, missing: n.notAvailable.map((x) => x.line) };
}

/**
 * A page's sources line with its note, as HTML, run on in the one paragraph (Z. 2026-12: no break in the column): the
 * layers it could not have after a comma, 'Sources: NSW Spatial Services, NSW DCCEEW, RELIEF: NOT AVAILABLE (PORTAL
 * DOWN 14 DEC 2026).', then the dagger and the copies' line; only the red line of an out-of-date copy on a line of its own.
 */
export function sourcesWithNote(text: string, n: CopyNote | undefined, esc: (s: string) => string): string {
  if (!n) return esc(text);
  const missing = n.missing ?? [];
  const copy = n.copy === undefined ? (n.line ? n.line.replace(new RegExp(`^${DAGGER}\\s*`), '') : null) : n.copy;
  const body = missing.length ? `${text.replace(/[\s.;,]+$/, '')}, ${missing.join(', ')}.` : text;
  return esc(body) + (copy ? ` ${DAGGER} ${esc(copy)}` : '') + (n.red ? `<br><span style="color:${OUT_OF_DATE_RED}">${esc(n.red)}</span>` : '');
}

// ---- the decks' sources table ----------------------------------------------------------

/** The sources each row of the site report's sources table reads, by the start of its dataset's name. */
const ROW_SOURCES: [RegExp, SourceTest[]][] = [
  [/^Land zoning map/, ['zoning']],
  [/^Height of buildings map/, ['height']],
  [/^Floor space ratio and minimum lot size/, ['fsr', 'lot-size']],
  [/^Heritage map/, ['heritage']],
  [/^Planning proposals/, ['planning-proposals']],
  [/^Housing-policy and precinct maps/, ['policy', /^policy:/]],
  [/^Development control layers/, [/^planning-context:/]],
  [/^City of Sydney open data: Sydney DCP/, ['city-of-sydney-dcp']],
  [/^State Heritage Register/, [/^deck:state-heritage-register$/]],
  [/^Features of interest/, ['complexes', 'parks', 'places', /Features_of_Interest/i]],
  [/^National Native Title Tribunal/, ['native-title', /^country:native-title/]],
  [/^State Vegetation Type Map/, ['vegetation-1750', /^country:pre-1750/]],
  [/^Aboriginal Sites Decision Support Tool/, ['asdst', /^country:asdst/]],
  [/^Heritage NSW: gazetted Aboriginal Places/, [/^country:aboriginal-places/]],
  [/^Planning Portal property report/, ['property-report', /api\.apps1\.nsw\.gov\.au/i]],
  [/^Major Projects register/, ['major-projects']],
  [/^Online DA API/, ['da']],
  [/^Planning regions layer|^Planning Portal index of local strategic/, ['strategies', /^strategies:/]],
  [/^Greater Sydney tree canopy/, ['canopy']],
  [/^Geocoded addressing theme/, ['address', 'neighbour-addresses', /NSW_Geocoded_Addressing_Theme/i]],
  [/^Land parcel and property theme: lots/, ['cadastre', 'easements', 'rail-corridors']],
  [/^Land parcel and property theme: the property register/, ['properties']],
  [/^Transport theme/, ['topo', 'roads', 'railways', 'stations', /NSW_Transport_Theme|NSW_FOI_Transport/i]],
  [/^Water theme/, ['water', /NSW_Water_Theme/i]],
  [/^Administrative boundaries/, ['boundaries', /NSW_Administrative_Boundaries_Theme/i]],
  [/^NSW 5 m elevation model/, ['dem']],
  [/^Contours$|contours$/, ['contours']],
  [/^NSW Imagery/, ['aerial', 'imagery-dates']],
  [/^Historical Imagery 1943/, ['aerial-1943']],
  [/^Valuer General/, ['valuation', 'sales']],
  [/^Transport for NSW/, ['transit', 'tzp', /^tzp:/]],
  [/^Department of Education/, ['schools']],
  [/^ABS Census/, ['census', /^people:census/]],
  [/^ABS estimated resident population/, ['abs', 'seifa', /^people:(abs|population|seifa)/]],
  [/buildings \(footprints|^OpenStreetMap buildings|^Building footprints/, ['buildings', 'osm-buildings']],
  [/^OpenStreetMap via Overpass/, ['osm', 'footways']],
  [/^Valhalla/, [ROUTES]],
  [/^Wikipedia/, ['wikipedia']],
  [/^Wikimedia Commons|^KartaView|^Mapillary/, ['photos']],
  [/^NASA POWER/, ['wind']],
];

/**
 * The sources table's rows with their retrieved dates from the ledger: a row read from a copy says when the copy was
 * kept ('30 Nov 2026 (local copy)', '2 Dec 2026 (last answer)') and one that could not be had says so, instead of the
 * deck's own day passing a copy off as read today. Rows the ledger has nothing against are handed back as they were.
 */
export function rowsRetrieved<R extends { dataset: string; retrieved: string }>(rows: R[], note: SheetNote): R[] {
  if (!Object.keys(note.perSource).length) return rows;
  return rows.map((r) => {
    const tests = ROW_SOURCES.find(([re]) => re.test(r.dataset))?.[1];
    const worst = tests && worstOf(note, tests);
    return worst ? { ...r, retrieved: worst.retrieved } : r;
  });
}

const listWords = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const hostOf = (e: ProvenanceEntry) => e.host ?? e.reason?.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i)?.[0];

/**
 * The sources page's sentence on an outage, or null when every source answered: which portals did not answer, the
 * copies that stood in with the day each was kept (and which of them is out of date), and what could not be had.
 */
export function copiesSentence(ledger: ProvenanceEntry[] | undefined, now: Date): string | null {
  const wanting = (ledger ?? []).filter((e) => isCopy(e.origin) || e.origin === 'not-available');
  if (!wanting.length) return null;
  const n = sheetNote(wanting, now);
  const old = new Set(n.outOfDate.map((o) => o.sourceId));
  const hosts = [...new Set(wanting.map(hostOf).filter((h): h is string => !!h))];
  const copies = wanting.filter((e) => isCopy(e.origin)).map((e) => {
    const limit = n.outOfDate.find((o) => o.sourceId === e.sourceId)?.maxAgeDays;
    return `${e.label} kept ${sydneyDate(e.asOf)}${old.has(e.sourceId) ? ` (an OUT-OF-DATE COPY, older than ${limit} days)` : ''}`;
  });
  const missing = wanting.filter((e) => e.origin === 'not-available').map((e) => e.label);
  const who = hosts.length ? `${listWords(hosts)} did not answer while this deck was drawn` : 'Some sources did not answer while this deck was drawn';
  return `${who}${copies.length ? `, so copies kept earlier stood in, each marked ${DAGGER} where a page reads it: ${copies.join('; ')}` : ''}`
    + `${missing.length ? `${copies.length ? '; and' : ', and'} ${listWords(missing)} ${missing.length === 1 ? 'was' : 'were'} not available` : ''}.`;
}
