// Planning layers for the OVERALL ANALYSIS slides — what the sheets do not
// carry. All NSW ePlanning / Spatial Services ArcGIS layers except the
// Planning Portal's own property API, which answers every EPI map at a
// property in one call, with legislation links, and a council housing-target
// page, which is HTML. Every fetch here is individually soft: a missing layer
// costs a row or a legend entry, never the deck.

import { getJson, queryByExtent, queryByPoint, type GeoJSONFC, type GeoJSONFeature } from '../lib/arcgis.js';
import { retryFetch } from '../lib/http.js';
import { answerKey, keepAnswer, lastAnswerText } from '../lib/lastAnswer.js';
import { announce, inRun, record, say } from '../lib/provenance.js';
import { UpstreamError, classify, classifyStatus, fallbackEligible, reasonOf, report } from '../lib/upstreams.js';
import { looksLikeHtml } from '../lib/validate.js';
import { notAvailable, partOf, warnGap, type Source } from './gaps.js';
import { extentToLonLatBbox, type Extent, type XY } from '../lib/geo.js';

const M3 = 'https://mapprod3.environment.nsw.gov.au/arcgis/rest/services';
const EPI = `${M3}/Planning/EPI_Primary_Planning_Layers/MapServer`;
const HOUSING = `${M3}/Planning/SEPP_Housing_2021/MapServer`;
const HMS = `${M3}/HMS/Heritage/MapServer`;
const PORTAL = 'https://portal.spatial.nsw.gov.au/server/rest/services';
const PP_API = 'https://api.apps1.nsw.gov.au/planning/viewersf/V1/ePlanningApi';

const EMPTY: GeoJSONFC = { type: 'FeatureCollection', features: [] };
const CURRENCY = 'EPI_NAME,AMENDMENT,PUBLISHED_DATE,COMMENCED_DATE,CURRENCY_DATE,LGA_NAME';

// ---- the four map panels ---------------------------------------------------

export const fetchZoningDetailed = (extent: Extent) =>
  queryByExtent(`${EPI}/2`, extent, `SYM_CODE,LAY_CLASS,${CURRENCY}`);

export const fetchHobDetailed = (extent: Extent) =>
  queryByExtent(`${EPI}/5`, extent, `MAX_B_H,UNITS,MAX_B_H_M,MAX_B_H_RL,LAY_CLASS,${CURRENCY}`);

export const fetchFsrDetailed = (extent: Extent) =>
  queryByExtent(`${EPI}/1`, extent, `FSR,LAY_CLASS,${CURRENCY}`);

export const fetchHeritageDetailed = (extent: Extent) =>
  queryByExtent(`${EPI}/0`, extent, `LAY_CLASS,H_ID,H_NAME,SIG,${CURRENCY}`);

/** State Heritage Register curtilages from the Heritage NSW register layer. */
export const fetchShrCurtilages = (extent: Extent) =>
  queryByExtent(`${HMS}/6`, extent, 'ITEMNAME,LISTINGNO,ADDRESS,TYPE,LISTING_DATE');

export type PolicyKind = 'tod' | 'todAccelerated' | 'todDeferred' | 'townCentre' | 'ssdSite' | 'precinct';
export interface PolicyArea { kind: PolicyKind; name: string; rings: number[][][]; source: string }

/** DPHI's precinct layer fills the land between precincts with polygons named "Not Applicable"; a name like that is the absence of a policy area, not one. */
export const isRealPolicyArea = (name: string) => !/^(not applicable|n\/?a|none|nil|null|<null>)\.?$/i.test(name.trim());

/**
 * The housing-policy maps: Transport Oriented Development areas and their
 * accelerated and deferred precincts, the Town Centres map that anchors the
 * low- and mid-rise housing policy, State significant development sites and
 * the department's planning precincts. Each layer fails on its own.
 */
export async function fetchPolicyAreas(extent: Extent, log: (m: string) => void = () => {}): Promise<PolicyArea[]> {
  const specs: { kind: PolicyKind; url: string; fields: string; name: (p: Record<string, any>) => string; source: string }[] = [
    { kind: 'tod', url: `${HOUSING}/3`, fields: 'LAY_CLASS,PRECINCT,MAP_NAME',
      name: (p) => titleCase(p.PRECINCT) || 'TOD area', source: 'SEPP (Housing) 2021 — Transport Oriented Development Sites Map' },
    { kind: 'todAccelerated', url: `${HOUSING}/4`, fields: 'LAY_CLASS,LABEL,MAP_NAME',
      name: (p) => p.LABEL || p.LAY_CLASS || 'Accelerated TOD precinct', source: 'SEPP (Housing) 2021 — Accelerated TOD Precincts Rezoning Areas Map' },
    { kind: 'todDeferred', url: `${HOUSING}/5`, fields: 'LAY_CLASS,LABEL,MAP_NAME',
      name: (p) => p.LABEL || p.LAY_CLASS || 'Deferred TOD area', source: 'SEPP (Housing) 2021 — Deferred Transport Oriented Development Areas Map' },
    { kind: 'townCentre', url: `${HOUSING}/6`, fields: 'LAY_CLASS,LABEL,LGA_NAME,MAP_NAME',
      name: (p) => p.LABEL || p.LAY_CLASS || 'Town centre', source: 'SEPP (Housing) 2021 — Town Centres Map' },
    { kind: 'ssdSite', url: `${M3}/Planning/SEPP_Planning_Systems_2021/MapServer/3`, fields: 'LAY_CLASS,MAP_NAME',
      name: (p) => p.LAY_CLASS || 'SSD site', source: 'SEPP (Planning Systems) 2021 — State Significant Development Sites Map' },
    { kind: 'precinct', url: `${M3}/Planning/DPIE_PlanningPrecincts/MapServer/4`, fields: 'LAY_NAME,LABEL,PRECINCT,CATEGORY',
      name: (p) => p.PRECINCT || p.LABEL || p.LAY_NAME || 'Planning precinct', source: 'DPHI planning precincts' },
  ];
  const out: PolicyArea[] = [];
  await Promise.all(specs.map(async (s) => {
    try {
      const fc = await queryByExtent(s.url, extent, s.fields, '1=1', {}, { source: POLICY_SOURCES[s.kind] });
      for (const f of fc.features) {
        const rings = geomRings(f.geometry);
        const name = s.name(f.properties);
        if (rings.length && isRealPolicyArea(name)) out.push({ kind: s.kind, name, rings, source: s.source });
      }
    } catch (e: any) {
      notAvailable(POLICY_SOURCES[s.kind], e, log);
    }
  }));
  return out;
}

/** The housing-policy layers as the ledger and the sheets name them. */
export const POLICY_SOURCES: Record<PolicyKind, Source> = {
  tod: { sourceId: 'policy:tod', label: 'Transport Oriented Development areas' },
  todAccelerated: { sourceId: 'policy:tod-accelerated', label: 'Accelerated TOD precincts' },
  todDeferred: { sourceId: 'policy:tod-deferred', label: 'Deferred TOD areas' },
  townCentre: { sourceId: 'policy:town-centres', label: 'Town centres' },
  ssdSite: { sourceId: 'policy:ssd-sites', label: 'State significant development sites' },
  precinct: { sourceId: 'policy:precincts', label: 'Planning precincts' },
};

/** Water bodies for the map base (harbour, rivers, lakes). */
export const fetchWaterAreas = (extent: Extent) =>
  queryByExtent(`${PORTAL}/NSW_Water_Theme/FeatureServer/6`, extent, 'hydroname,hydrotype');

/** Planning proposals on public exhibition that touch the window: rezonings in the pipeline. */
export interface PlanningProposal { layer: string; name: string; detail?: string }
export async function fetchPlanningProposals(extent: Extent, log: (m: string) => void = () => {}): Promise<PlanningProposal[]> {
  const b = extentToLonLatBbox(extent);
  const geom = JSON.stringify({ xmin: b.west, ymin: b.south, xmax: b.east, ymax: b.north, spatialReference: { wkid: 4326 } });
  const params = {
    geometry: geom, geometryType: 'esriGeometryEnvelope', sr: '4326', layers: 'all', tolerance: '0',
    mapExtent: `${b.west},${b.south},${b.east},${b.north}`, imageDisplay: '400,400,96', returnGeometry: 'false', f: 'json',
  };
  try {
    // through the core's ArcGIS path: checked to be an identify answer, kept, and stood in for during an outage
    const data = await getJson(`${M3}/ePlanning/Planning_Proposal_Public/MapServer/identify`, params, { attempts: 3, timeoutMs: 60_000, shape: 'results', source: PROPOSALS });
    const out: PlanningProposal[] = [];
    const seen = new Set<string>();
    for (const r of data.results ?? []) {
      const a = r.attributes ?? {};
      const name = String(a.EPI_NAME ?? a.MAP_NAME ?? r.layerName ?? '').trim();
      const detail = [a.LAY_CLASS, a.LABEL, a.MAP_NAME && a.MAP_NAME !== name ? a.MAP_NAME : ''].filter((x) => x && x !== '<Null>').join(' · ');
      const key = `${r.layerName}|${name}|${detail}`;
      if (!name || seen.has(key)) continue;
      seen.add(key);
      out.push({ layer: String(r.layerName ?? ''), name, detail: detail || undefined });
    }
    return out;
  } catch (e: any) {
    notAvailable(PROPOSALS, e, log);
    return [];
  }
}
const PROPOSALS: Source = { sourceId: 'planning-proposals', label: 'Planning proposals' };

// ---- what applies AT the site ---------------------------------------------

export interface PlanningContext {
  lga?: { name: string; council: string };
  suburb?: { name: string; postcode?: string };
  district?: string;
  lalc?: { local: string; regional: string };
  /** The DCPs mapped at the point; the first is the general one, the rest site- or theme-specific. */
  dcp?: { name: string; url?: string };
  dcps: { name: string; url?: string }[];
  contributions: { kind: string; name: string; detail?: string }[];
}

export async function fetchPlanningContext(point: XY, log: (m: string) => void = () => {}): Promise<PlanningContext> {
  // each layer fails on its own, recorded NOT AVAILABLE under the name the sheets give it
  const at = async (url: string, fields: string, what: string): Promise<Record<string, any>[]> => {
    try { return (await queryByPoint(url, point, fields)).features.map((f) => f.properties); }
    catch (e: any) { notAvailable(partOf('planning-context', what), e, log); return []; }
  };
  const ADMIN = `${PORTAL}/NSW_Administrative_Boundaries_Theme/FeatureServer`;
  const DC = `${M3}/ePlanning/Planning_Portal_Development_Control/MapServer`;
  const CONTRIB = `${M3}/ePlanning/Planning_Portal_Contributions/MapServer`;
  const [lga, suburb, lalc, district, dcp, sic, hpcBase, hpcBio, hpcTransport, localPlan] = await Promise.all([
    at(`${ADMIN}/8`, 'lganame,councilname', 'council area'),
    at(`${ADMIN}/2`, 'suburbname,postcode', 'suburb'),
    at(`${ADMIN}/1`, 'localcouncilname,regionalcouncilname', 'Aboriginal land council'),
    at(`${M3}/Planning/Administrative_Boundary/MapServer/1`, 'DISTRICT_NAME', 'planning district'),
    at(`${DC}/220`, 'PLAN_NAME,FILE_NAME,COUNCIL_NAME', 'development control plans'),
    at(`${CONTRIB}/218`, '*', 'special infrastructure contributions'),
    at(`${CONTRIB}/148`, '*', 'housing and productivity contribution'),
    at(`${CONTRIB}/416`, '*', 'housing and productivity contribution, biodiversity'),
    at(`${CONTRIB}/180`, '*', 'housing and productivity contribution, transport'),
    at(`${DC}/219`, '*', 'local contributions plans'),
  ]);

  // FILE_NAME is a URL for most councils and a stray character for a few. A
  // council can have several DCPs over one point (City of Sydney has a general
  // one and themed ones); the general plan — no " - " qualifier, shortest
  // name — leads.
  const seenDcp = new Set<string>();
  const dcps = dcp
    .map((r) => ({ name: String(r.PLAN_NAME ?? '').trim(), url: /^https?:\/\//i.test(String(r.FILE_NAME ?? '')) ? String(r.FILE_NAME) : undefined }))
    .filter((d) => d.name && !seenDcp.has(d.name) && seenDcp.add(d.name))
    .sort((a, b) => Number(/ - /.test(a.name)) - Number(/ - /.test(b.name)) || a.name.length - b.name.length);

  const contributions: PlanningContext['contributions'] = [];
  for (const s of sic) {
    contributions.push({
      kind: 'Special Infrastructure Contribution',
      name: String(s.SIC_AREA ?? s.ACT_NAME ?? 'SIC area'),
      detail: [s.RATE_RESIDENTIAL && `residential ${s.RATE_RESIDENTIAL}`, s.RATE_INDUSTRIAL && `industrial ${s.RATE_INDUSTRIAL}`]
        .filter(Boolean).join(', ') || undefined,
    });
  }
  const hpc = (rows: Record<string, any>[], component: string) => {
    for (const r of rows) {
      const name = String(r.RULESET_NAME ?? r.PART_NAME ?? r.Plan_Name ?? r.PLAN_NAME ?? r.LABEL ?? 'applies');
      const plan = String(r.Plan_Name ?? r.PLAN_NAME ?? '');
      contributions.push({
        kind: `Housing and Productivity Contribution — ${component}`,
        name,
        detail: plan && plan !== name ? plan : undefined,
      });
    }
  };
  hpc(hpcBase, 'base'); hpc(hpcBio, 'strategic biodiversity'); hpc(hpcTransport, 'transport project');
  for (const r of localPlan) {
    contributions.push({
      kind: 'Local contributions plan',
      name: String(r.PLAN_NAME ?? r.Plan_Name ?? 'council contributions plan'),
      detail: /^https?:\/\//i.test(String(r.FILE_NAME ?? '')) ? String(r.FILE_NAME) : undefined,
    });
  }

  return {
    lga: lga[0] ? { name: String(lga[0].lganame ?? ''), council: String(lga[0].councilname ?? '') } : undefined,
    suburb: suburb[0] ? { name: String(suburb[0].suburbname ?? ''), postcode: suburb[0].postcode ? String(suburb[0].postcode) : undefined } : undefined,
    district: district[0]?.DISTRICT_NAME ? titleCase(String(district[0].DISTRICT_NAME)) : undefined,
    lalc: lalc[0] ? { local: titleCase(String(lalc[0].localcouncilname ?? '')), regional: titleCase(String(lalc[0].regionalcouncilname ?? '')) } : undefined,
    dcp: dcps[0],
    dcps,
    contributions,
  };
}

// ---- the Planning Portal property API -------------------------------------

export interface PropertyLayerHit { id: string; layerName: string; results: Record<string, string>[] }
export interface PropertyReport {
  propId: number;
  address: string;
  /** Every EPI map that touches the property: zoning, height, FSR, heritage, local provisions, canopy… */
  epi: PropertyLayerHit[];
  /** Every SEPP and SEPP map that applies. */
  sepp: PropertyLayerHit[];
}

const PROPERTY_REPORT: Source = { sourceId: 'property-report', label: 'Planning Portal property report' };
const PP_HOST = new URL(PP_API).host;

/**
 * One request of the Planning Portal's property API. Its answer is checked,
 * kept inside a run as the request's last answer (an address's candidates, a
 * property's boundary and layers), and stood in for, labelled, when the
 * Portal does not answer.
 *
 * What the Portal's answers mean: an empty 200 is nothing found (an address
 * it has no property for), as it always was, and is neither a failure nor
 * kept. A 202 is the Portal taking the script for a bot: it is up, and
 * turning us away, so a copy may stand in but its breaker does not count it.
 * A web page where JSON was asked for is its maintenance page.
 */
async function ppJson(path: string, log?: (m: string) => void): Promise<any> {
  const url = `${PP_API}/${path}`;
  const key = answerKey(url);
  try {
    const res = await retryFetch(url, {}, { attempts: 3, timeoutMs: 45_000, label: 'planning portal api', judged: true });
    if (!res.ok) {
      throw new UpstreamError(`planning portal api HTTP ${res.status}`, classifyStatus(res.status), `${PP_HOST} HTTP ${res.status}`, { status: res.status });
    }
    const text = await res.text();
    if (res.status === 202) {
      throw new UpstreamError('planning portal api answered nothing (HTTP 202, taken for a bot)', 'rate-limited', `${PP_HOST} answered nothing (HTTP 202, taken for a bot)`, { status: 202 });
    }
    if (looksLikeHtml(text)) {
      throw new UpstreamError('planning portal api answered a web page, not data', 'unavailable', `${PP_HOST} answered a web page, not data`);
    }
    if (!text.trim()) {
      report(url, 'ok');
      record({ ...PROPERTY_REPORT, origin: 'live', asOf: new Date().toISOString(), host: PP_HOST });
      return null;
    }
    let data: any;
    try { data = JSON.parse(text); } catch (e) {
      throw new UpstreamError('planning portal api answered broken JSON', 'unavailable', `${PP_HOST} answered broken JSON`, { cause: e });
    }
    report(url, 'ok');
    if (inRun()) keepAnswer(key, text);
    record({ ...PROPERTY_REPORT, origin: 'live', asOf: new Date().toISOString(), host: PP_HOST });
    return data;
  } catch (e) {
    const a = classify(e, { callerTimeout: true });
    if (e instanceof UpstreamError) { if (!e.reported) { report(url, a, e.reason); e.reported = true; } }
    else report(url, a, reasonOf(e, url));
    if (inRun() && fallbackEligible(a)) {
      const kept = lastAnswerText(key);
      let data: any;
      try { data = kept ? JSON.parse(kept.value) : undefined; } catch { data = undefined; }
      if (kept && data !== undefined) {
        announce({ ...PROPERTY_REPORT, origin: 'last-answer', asOf: kept.keptAt.toISOString(), reason: reasonOf(e, url), host: PP_HOST });
        return data;
      }
    }
    if (a === 'bug') say(`  WARN ${PROPERTY_REPORT.label}: ${reasonOf(e, url)}, a refused request: a fault to fix, not maintenance`, inRun() ? undefined : log);
    throw e;
  }
}

/**
 * The address search matches substrings ("5 BLUE STREET" also finds "36 BLUE
 * STREET" units and the street itself), so candidates are checked against the
 * site: the first whose property boundary contains the geocoded point wins.
 */
export async function fetchPropertyReport(matchedAddress: string, center: XY, log: (m: string) => void = () => {}): Promise<PropertyReport | null> {
  try {
    const q = matchedAddress.toUpperCase().replace(/\s+/g, ' ').trim();
    const candidates: { address: string; propId: number }[] = (await ppJson(`address?a=${encodeURIComponent(q)}`, log)) ?? [];
    if (!candidates.length) { log('  planning portal api: no property for this address'); return null; }
    const exact = candidates.filter((c) => String(c.address).toUpperCase().startsWith(q));
    const ordered = [...exact, ...candidates.filter((c) => !exact.includes(c))].slice(0, 6);
    let chosen = ordered[0];
    for (const c of ordered) {
      try {
        const b = await ppJson(`boundary?id=${c.propId}&Type=property`, log);
        const rings: number[][][] = b?.[0]?.geometry?.rings ?? [];
        if (rings.some((r) => pointInRing(center.x, center.y, r))) { chosen = c; break; }
      } catch { /* try the next candidate */ }
    }
    // one of the two failing leaves the report short of it: said, never silent
    const [epi, sepp] = await Promise.all([
      ppJson(`layerintersect?type=property&id=${chosen.propId}&layers=epi`, log).catch((e) => { warnGap('Planning Portal property report, EPI layers', e, log); return []; }),
      ppJson(`layerintersect?type=property&id=${chosen.propId}&layers=sepp`, log).catch((e) => { warnGap('Planning Portal property report, SEPP layers', e, log); return []; }),
    ]);
    const norm = (rows: any): PropertyLayerHit[] => (Array.isArray(rows) ? rows : []).map((g: any) => ({
      id: String(g.id ?? ''), layerName: String(g.layerName ?? ''),
      results: (Array.isArray(g.results) ? g.results : []).map((r: any) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? '')]))),
    }));
    return { propId: Number(chosen.propId), address: String(chosen.address), epi: norm(epi), sepp: norm(sepp) };
  } catch (e: any) {
    notAvailable(PROPERTY_REPORT, e, log);
    return null;
  }
}

// ---- the council's housing target -----------------------------------------

export interface HousingTarget { homes: number; by: number; url: string }

/**
 * planning.nsw.gov.au publishes a snapshot page per council with its 5-year
 * completions target. HTML, and only the 43 councils that were given one, so
 * this is best effort: a page that is not there is simply no row.
 */
export async function fetchHousingTarget(lgaName: string, log: (m: string) => void = () => {}): Promise<HousingTarget | null> {
  const slug = lgaName.toLowerCase().replace(/\bcity of\b|\bcouncil\b|\bthe\b|\bmunicipality of\b/g, '').trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return null;
  const url = `https://www.planning.nsw.gov.au/the-planning-system/housing/housing-targets/${slug}-councils-snapshot`;
  try {
    const res = await retryFetch(url, { headers: { Accept: 'text/html' } },
      { attempts: 2, timeoutMs: 20_000, label: 'housing target' });
    // a council with no target has no page: no row, and nothing to say
    if (res.status === 404) return null;
    if (!res.ok) { warnGap('housing target', new Error(`planning.nsw.gov.au HTTP ${res.status}`), log, url); return null; }
    const text = (await res.text()).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const m = text.match(/(\d{1,3}(?:,\d{3})*)\s+New completed homes by (\d{4})/i);
    if (!m) return null;
    return { homes: Number(m[1].replace(/,/g, '')), by: Number(m[2]), url };
  } catch (e) { warnGap('housing target', e, log, url); return null; }
}

// ---- small helpers ----------------------------------------------------------

export function geomRings(geometry: GeoJSONFeature['geometry']): number[][][] {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

export function pointInRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function titleCase(s: unknown): string {
  return String(s ?? '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bOf\b/g, 'of').replace(/\bAnd\b/g, 'and');
}

export { EMPTY as EMPTY_FC };
