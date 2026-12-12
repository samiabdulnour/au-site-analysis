// The site itself, for slide 11: the aerial under the site plan and its
// capture date, the lots' plan details, the cadastre's easements, the
// neighbours' house numbers, and the State government and Crown land in
// the block around it. The controls, the land values, the sales, the
// buildings and the levels come from what the other slides already fetch.

import { queryByExtent, queryByPoint, queryWhere, type GeoJSONFC } from '../lib/arcgis.js';
import { lonLatToMercator, type Extent, type LonLat } from '../lib/geo.js';
import { fetchAerial, type AerialResult } from './imagery.js';
import { aerialSource, googleRefusal, googleUsable, GoogleTooCoarse } from './googleAerial.js';
import { fetchNeighbourAddresses, NEIGHBOURS, type NeighbourAddress } from './siteData.js';
import { geomRings } from './planning.js';
import { panelExtent, type Panel } from '../render/minimap.js';
import { stateLandFeatures } from '../lib/stateLand.js';
import { notAvailable, partOf, type Source } from './gaps.js';

const PORTAL = 'https://portal.spatial.nsw.gov.au/server/rest/services';
const CADASTRE = `${PORTAL}/NSW_Land_Parcel_Property_Theme/FeatureServer`;
const IMAGERY_DATES = 'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery_Dates/MapServer/0';
const M3 = 'https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/ePlanning';
const CROWN_LAND = `${M3}/Planning_Portal_Crown_Land/MapServer/258`;
const CROWN_RESERVES = `${M3}/Planning_Portal_Crown_Land/MapServer/312`;

export interface SiteLotDetail { lotid: string; lotNumber?: string; section?: string; plan?: string; planAreaSqm?: number; stratum: boolean }
export interface Easement { type?: string; widthM?: number; rings: number[][][] }
export interface PublicParcel { label: string; kind: 'state' | 'crown' | 'reserve'; detail?: string; areaHa?: number; rings: number[][][] }

export interface SiteData {
  /** The site plan's panel: the lot fitted at a round scale. */
  sitePanel: Panel;
  /** The block panel around the site, for the sales and the public land. */
  blockPanel: Panel;
  aerial: AerialResult | null;
  imagery: { block: string; type: string; date?: string; resolutionCm?: number } | null;
  lots: SiteLotDetail[];
  easements: Easement[];
  neighbours: NeighbourAddress[];
  publicLand: PublicParcel[];
  fetchedAt: string;
}

const num = (v: unknown): number | undefined => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : undefined; };
const isoDate = (ms: unknown) => { const n = Number(ms); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString().slice(0, 10) : undefined; };

/** The capture of NSW Imagery at a point: its block, its type, its date and its resolution. */
export async function fetchImageryDate(centre: LonLat): Promise<SiteData['imagery']> {
  const fc = await queryByPoint(IMAGERY_DATES, lonLatToMercator(centre), 'BlockName,BlockType,BlockStartDate,Resolution_cm');
  const p = fc.features[0]?.properties;
  if (!p) return null;
  return { block: String(p.BlockName ?? ''), type: String(p.BlockType ?? ''), date: isoDate(p.BlockStartDate), resolutionCm: num(p.Resolution_cm) };
}

async function fetchLotDetails(siteLots: GeoJSONFC): Promise<SiteLotDetail[]> {
  const ids = [...new Set(siteLots.features.map((f) => String(f.properties?.lotidstring ?? '')).filter(Boolean))];
  if (!ids.length) return [];
  const fc = await queryWhere(`${CADASTRE}/8`, `lotidstring IN (${ids.map((i) => `'${i.replace(/'/g, "''")}'`).join(',')})`, 'lotidstring,lotnumber,sectionnumber,planlabel,planlotarea,planlotareaunits,stratumlevel');
  const seen = new Set<string>();
  const out: SiteLotDetail[] = [];
  for (const f of fc.features) {
    const p = f.properties;
    const lotid = String(p.lotidstring ?? '');
    if (!lotid || seen.has(lotid)) continue;
    seen.add(lotid);
    const area = num(p.planlotarea);
    const units = String(p.planlotareaunits ?? '').toLowerCase();
    out.push({
      lotid, lotNumber: p.lotnumber ? String(p.lotnumber) : undefined, section: p.sectionnumber ? String(p.sectionnumber) : undefined, plan: p.planlabel ? String(p.planlabel) : undefined,
      planAreaSqm: area === undefined ? undefined : /ha|hectare/.test(units) ? area * 1e4 : area,
      stratum: Number(p.stratumlevel ?? 0) !== 0,
    });
  }
  return out;
}

async function fetchEasements(panel: Panel): Promise<Easement[]> {
  const fc = await queryByExtent(`${CADASTRE}/9`, panelExtent(panel), 'easementtype,easementwidth,classsubtype');
  return fc.features.map((f) => ({ type: f.properties.easementtype != null ? String(f.properties.easementtype) : undefined, widthM: num(f.properties.easementwidth), rings: geomRings(f.geometry) })).filter((e) => e.rings.length);
}

async function fetchPublicLand(panel: Panel, log: (m: string) => void): Promise<PublicParcel[]> {
  const extent = panelExtent(panel);
  const soft = <T,>(p: Promise<T>, fallback: T, name: string): Promise<T> => p.catch((e) => { log(`  WARN ${name} failed: ${e?.message ?? e}`); return fallback; });
  const empty: GeoJSONFC = { type: 'FeatureCollection', features: [] };
  const [state, crown, reserves] = await Promise.all([
    // the Government Property Index as last published, from the file that ships with the app: its map service is withdrawn
    soft((async () => stateLandFeatures(extent))(), empty, 'State government land'),
    soft(queryByExtent(CROWN_LAND, extent, 'Area_H,DISPOSALSTATUS'), empty, 'Crown land'),
    soft(queryByExtent(CROWN_RESERVES, extent, 'reserve_name,purpose,reserve_type,reserve_no'), empty, 'Crown reserves'),
  ]);
  const out: PublicParcel[] = [];
  const lotRef = (ref: unknown, plan: unknown) => { const m = String(ref ?? '').match(/^([^/]*)\/([^/]*)\/(.+)$/); return m ? `Lot ${m[1]}${m[2] && m[2] !== '-' ? ` Sec ${m[2]}` : ''} ${m[3].replace(/^([A-Z]+)(\d)/, '$1 $2')}` : String(plan ?? 'State land'); };
  for (const f of state.features) { const rings = geomRings(f.geometry); if (rings.length) out.push({ kind: 'state', label: lotRef(f.properties.LOTREF, f.properties.PLANLABEL), detail: String(f.properties.SOURCE ?? ''), rings }); }
  for (const f of crown.features) { const rings = geomRings(f.geometry); if (rings.length) out.push({ kind: 'crown', label: 'Crown land', areaHa: num(f.properties.Area_H), rings }); }
  for (const f of reserves.features) { const rings = geomRings(f.geometry); if (rings.length) out.push({ kind: 'reserve', label: String(f.properties.reserve_name ?? `Crown reserve ${f.properties.reserve_no ?? ''}`).trim(), detail: [f.properties.reserve_type, f.properties.purpose].filter(Boolean).join(' · '), rings }); }
  return out;
}

/** How many times as wide a window is asked for when the imagery answers none as small as the site panel's. */
export const SITE_AERIAL_WIDER = [1.5, 2.5, 4];

/**
 * The site panel's aerial. Where the imagery answers no window that small, a
 * wider one about the same centre is fetched and placed so that the panel
 * shows its middle: its tiles' fractions run past 0 and 1, and the page clips
 * them to the panel. In a country town the imagery service refuses a small
 * window however coarse the picture asked for (120-122 Summer Street, Orange:
 * never at 1:200 to 1:400, some 40 to 80 m across, always at 1:500), and the
 * deck's site page for a shop-sized lot there was drawn on blank paper.
 */
export async function siteAerial(extent: Extent, dataDir: string, log: (m: string) => void = () => {}, fetch: typeof fetchAerial = fetchAerial): Promise<AerialResult> {
  // NSW Imagery's window, or a wider one of its own: its refusal of a small window is not NSW Imagery without a picture
  const six = async (): Promise<AerialResult> => {
    let first: unknown;
    try { return await fetch(extent, 2400, dataDir, 'site_aerial', 'six'); } catch (e) { first = e; }
    const cx = (extent.xmin + extent.xmax) / 2, cy = (extent.ymin + extent.ymax) / 2;
    const hw = (extent.xmax - extent.xmin) / 2, hh = (extent.ymax - extent.ymin) / 2;
    for (const k of SITE_AERIAL_WIDER) {
      try {
        const wide = await fetch({ xmin: cx - hw * k, ymin: cy - hh * k, xmax: cx + hw * k, ymax: cy + hh * k }, 2400, dataDir, 'site_aerial', 'six');
        log(`  site aerial: the imagery answers no window this small here; one ${k} times as wide is shown at its middle`);
        return { ...wide, extent, tiles: wide.tiles.map((t) => ({ ...t, left: (t.left - 0.5) * k + 0.5, top: (t.top - 0.5) * k + 0.5, width: t.width * k, height: t.height * k })) };
      } catch { /* wider still */ }
    }
    throw first;
  };
  // Google's, where its tiles may be asked for (imagery.ts): it gives a window of any size, though out of the towns a coarse one
  const google = (fine = false): Promise<AerialResult> => fetch(extent, 2400, dataDir, 'site_aerial', fine ? 'google-fine' : 'google');
  // The two in the order the other aerials take them (Google first where there is a key, unless AERIAL_SOURCE says NSW Imagery), and the
  // first one's refusal reported when neither has the picture.
  if (aerialSource() !== 'google') {
    try { return await six(); }
    catch (first) {
      if (!googleUsable()) throw first;
      let other: AerialResult;
      try { other = await google(); } catch { throw first; }
      log(`  WARN site aerial: NSW Imagery gave no window here (${reason(first)}); Google's is shown`);
      return other;
    }
  }
  try { return await google(true); }
  catch (first) {
    // Google's picture far coarser than a site plan wants (out of the towns), or its key refused: neither is a service
    // down, and it is said plainly. NSW Imagery's is the photograph, at this width or a wider one.
    const coarse = first instanceof GoogleTooCoarse;
    let other: AerialResult;
    try { other = await six(); }
    catch (second) {
      if (!coarse) throw first;
      // NSW Imagery with no window at any width: Google's coarse one is better than blank paper
      try { other = await google(); } catch { throw second; }
      log(`  site aerial: NSW Imagery gave no window here (${reason(second)}); Google's is shown, coarser than the page wants`);
      return other;
    }
    log(`  ${coarse || googleRefusal() ? '' : 'WARN '}site aerial: ${coarse ? (first as Error).message : `Google gave no window here (${reason(first)})`}; NSW Imagery's is shown`);
    return other;
  }
}
const reason = (e: unknown): string => String((e as Error)?.message ?? e).slice(0, 140);

/** The site's own data: the aerial and its date, the lots, the easements, the neighbours, the public land around. */
export async function fetchSiteData(sitePanel: Panel, blockPanel: Panel, siteLots: GeoJSONFC, centre: LonLat, dataDir: string, log: (m: string) => void = () => {}): Promise<SiteData> {
  // a part that fails is recorded NOT AVAILABLE (src/fetch/gaps.ts), which logs its WARN line
  const soft = <T,>(p: Promise<T>, fallback: T, name: string, source?: Source): Promise<T> => p.catch((e) => { notAvailable(source ?? partOf('site-data', name), e, log); return fallback; });
  const [aerial, imagery, lots, easements, neighbours, publicLand] = await Promise.all([
    soft(siteAerial(panelExtent(sitePanel), dataDir, log), null, 'site aerial', { sourceId: 'aerial', label: 'Aerial' }),
    soft(fetchImageryDate(centre), null, 'imagery date', { sourceId: 'imagery-dates', label: 'Imagery dates' }),
    soft(fetchLotDetails(siteLots), [], 'lot details'),
    soft(fetchEasements(sitePanel), [], 'easements', { sourceId: 'easements', label: 'Easements' }),
    soft(fetchNeighbourAddresses(panelExtent(sitePanel)), [], 'neighbour addresses', NEIGHBOURS),
    fetchPublicLand(blockPanel, log),
  ]);
  log(`  site: 1:${sitePanel.scale} aerial:${aerial ? `${aerial.tiles.length} tiles${aerial.source === 'google' ? ' from Google' : ''}` : 'no'}${imagery?.date ? ` (NSW Imagery ${imagery.date}, ${imagery.resolutionCm ?? '?'} cm)` : ''} lots:${lots.length} easements:${easements.length} neighbours:${neighbours.length} public-land:${publicLand.length}`);
  return { sitePanel, blockPanel, aerial, imagery, lots, easements, neighbours, publicLand, fetchedAt: new Date().toISOString() };
}
