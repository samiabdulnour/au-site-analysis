// The feasibility study: what the controls let a site hold, as a feasibility
// study first states it — the envelope the height and the Apartment Design
// Guide's separations leave, the floor area the floor space ratio caps it at,
// the apartments and the parking that floor area makes.
//
// Everything here is geometry and arithmetic on the site in local metres (x
// east, y north), so it can be tested on made-up lots with no network. The
// numbers it assumes are all in one table, DEFAULT_ASSUMPTIONS, and every one
// can be overridden from `feasibility_assumptions.json` beside the deck; the slides
// print the ones a run used.
//
// The envelope is found on a grid rather than by offsetting the polygon: a
// cell is buildable when it is inside the lot and at least each boundary's
// setback from that boundary. Offsetting each edge by its own distance is
// easy for a convex lot and wrong for an L-shaped one, where a half-plane of
// one wing's edge cuts across the other wing; the grid is right for both. The
// cell's "slack" — how much further it is from the nearest setback line than
// it needs to be — is kept, so a narrower floor plate (a tower held to its
// plate size, an apartment block held to its depth) is a threshold on the
// same field rather than another pass over the edges.

export interface XY { x: number; y: number }

/** The kinds of apartment, smallest first. */
export const UNIT_KINDS = ['studio', 'one', 'two', 'three', 'four'] as const;
export type UnitKind = typeof UNIT_KINDS[number];

/** ADG 4D-1's minimum internal areas: 35, 50, 70 and 90 m², and 12 m² more for each bedroom over three. */
export const ADG_MINIMUM: Record<UnitKind, number> = { studio: 35, one: 50, two: 70, three: 90, four: 102 };

/** The numbers a feasibility study assumes. Lengths in metres, areas in m², rates per dwelling or per m². */
export interface FeasibilityAssumptions {
  /** Floor to floor: a ground floor of shops or offices, a residential storey, an office storey. */
  groundRetailF2F: number;
  residentialF2F: number;
  commercialF2F: number;
  /** Kept under the height plane for the lift overrun, plant and parapet. */
  roofAllowance: number;
  /** In a centre: the storeys of the podium built to the street and side boundaries. */
  podiumStoreys: number;
  /** The podium's rear setback, and the tower's setback from the street above it. */
  podiumRear: number;
  towerFront: number;
  /** The front setback of an apartment building in a residential zone. */
  residentialFront: number;
  /** ADG 3F-1: separation to a side or rear boundary from habitable rooms and balconies, by height. */
  adgSide4: number;    // up to 12 m (four storeys)
  adgSide8: number;    // up to 25 m (five to eight storeys)
  adgSide9: number;    // over 25 m (nine storeys and above)
  /** Commercial towers above their podium: side and rear setback. */
  commercialTowerSide: number;
  /** ADG 2E: building depth, glass line to glass line, and the plate a residential tower is held to (GBA). */
  maxDepth: number;
  towerPlateMax: number;
  /**
   * Gross floor area as a share of the gross building area — the plate to its
   * outside face, the office template's built envelope area (BEA): walls,
   * cores and risers come out. One a use.
   */
  residentialEfficiency: number;
  commercialEfficiency: number;
  retailEfficiency: number;
  /** Net lettable (saleable) area as a share of GFA: corridors and lobbies come out. One a use. */
  nsaRatio: number;
  commercialNlaRatio: number;
  retailNlaRatio: number;
  /** The apartment mix, shares summing to 1, and the area of each (net lettable, at least ADG_MINIMUM). */
  mix: Record<UnitKind, number>;
  sizes: Record<UnitKind, number>;
  /** Car parking per dwelling and visitors per dwelling, and per m² of other floor area — the rate sets the slide states. */
  parking: Record<UnitKind, number> & { visitor: number; nonResidentialPerSqm: number; basis: string };
  /** Bicycles: per dwelling, visitors per dwelling, per m² of other floor area. */
  bicycles: { perDwelling: number; visitorPerDwelling: number; nonResidentialPerSqm: number };
  /** One motorcycle space per this many car spaces. */
  motorcycleEvery: number;
  /** A basement car space with its share of aisles and ramps, and the share of the site a basement level covers. */
  basementSqmPerSpace: number;
  basementCoverage: number;
  /** The in-fill affordable housing bonus (Housing SEPP): extra FSR and height, as fractions. */
  affordableBonus: number;
}

// The parking rates of the Guide to Traffic Generating Developments (RTA
// 2002, 5.4.3), which ADG 3J-1 makes the most a council may require within
// 800 m of a railway station or light rail stop in the Sydney metropolitan
// area: the metropolitan regional (CBD) centres' rates and the sub-regional
// centres'. Beyond 800 m the council's DCP governs; the defaults then are a
// typical DCP's, and say so. A rate for three bedrooms is the Guide's for
// three or more, so four bedrooms take it too.
export const PARKING_RATES = {
  cbd: { studio: 0.4, one: 0.4, two: 0.7, three: 1.2, four: 1.2, visitor: 1 / 7, nonResidentialPerSqm: 1 / 100, basis: 'the Guide to Traffic Generating Developments, CBD centres (ADG 3J-1, within 800 m of a station)' },
  subRegional: { studio: 0.6, one: 0.6, two: 0.9, three: 1.4, four: 1.4, visitor: 1 / 5, nonResidentialPerSqm: 1 / 100, basis: 'the Guide to Traffic Generating Developments, sub-regional centres (ADG 3J-1, within 800 m of a station)' },
  dcp: { studio: 1, one: 1, two: 1, three: 1.5, four: 1.5, visitor: 0.2, nonResidentialPerSqm: 1 / 40, basis: 'a typical council DCP (beyond 800 m of a station, the council\'s own rates apply)' },
} as const;

export const DEFAULT_ASSUMPTIONS: FeasibilityAssumptions = {
  groundRetailF2F: 4.5, residentialF2F: 3.1, commercialF2F: 3.8, roofAllowance: 1.5,
  podiumStoreys: 4, podiumRear: 6, towerFront: 3, residentialFront: 6,
  adgSide4: 6, adgSide8: 9, adgSide9: 12, commercialTowerSide: 3,
  maxDepth: 18, towerPlateMax: 750,
  // The office's feasibility template's building efficiencies, as sun-study's yield analysis keeps them.
  residentialEfficiency: 0.725, commercialEfficiency: 0.85, retailEfficiency: 0.95,
  nsaRatio: 0.85, commercialNlaRatio: 0.9, retailNlaRatio: 0.9,
  // The office's feasibility template, as sun-study's yield analysis keeps it:
  // no studios or four-bedroom flats, mostly two bedrooms, an average of 72.5 m².
  mix: { studio: 0, one: 0.2, two: 0.7, three: 0.1, four: 0 },
  sizes: { studio: 35, one: 50, two: 75, three: 100, four: 120 },
  parking: { ...PARKING_RATES.subRegional },
  bicycles: { perDwelling: 1, visitorPerDwelling: 0.1, nonResidentialPerSqm: 1 / 200 },
  motorcycleEvery: 50,
  basementSqmPerSpace: 30, basementCoverage: 0.9,
  affordableBonus: 0.3,
};

/** What the zone builds: apartments, shops under apartments, offices, or none of these. */
export type Archetype = 'residential' | 'mixed' | 'commercial' | 'none';

/**
 * The building type a zone takes for a feasibility study. Residential flat
 * buildings in R1, R3 and R4 (many R3 zones allow only multi dwelling
 * housing: the slide says so); shop-top housing in the centres and the mixed
 * use zones; offices in the commercial and productivity zones; and nothing
 * apartment-shaped anywhere else, where the slide states the controls alone.
 */
export function archetypeFor(zone: string | undefined): Archetype {
  const z = (zone ?? '').toUpperCase().trim();
  if (/^R[134]$/.test(z)) return 'residential';
  if (/^(MU1|E1|B1|B2|B4)$/.test(z)) return 'mixed';
  if (/^(E2|E3|E4|E5|B3|B5|B6|B7|IN1|IN2)$/.test(z)) return 'commercial';
  return 'none';
}

/**
 * The zones a residential flat building or shop-top housing is permitted in
 * under the Standard Instrument, where a neighbour's future is built up to
 * its height control. Low density and rural are left out: their future is a
 * house. Sun-study's future context reads the same list.
 */
export const FUTURE_ZONES = ['R1', 'R3', 'R4', 'B1', 'B2', 'B3', 'B4', 'E1', 'E2', 'MU1'];

/** What a neighbour's future is read from: its zone, the controls where it stands (the height in metres above its ground), and the land it stands on. */
export interface FutureControls { zone?: string; hobM?: number; fsr?: number; landSqm?: number }

/**
 * A neighbour's future height: its own footprint raised to the whole storeys
 * its controls allow, in a zone that permits flats. That is the storeys
 * under its height of building, and no more than its floor space ratio's
 * floor area (the land it stands on by the ratio, the land at least its
 * footprint) spread over its footprint at the study's efficiency, offices
 * in a commercial zone and apartments elsewhere. Where only one control is
 * mapped, that one; neither, no future. Never lowered — a building already
 * at or over its controls is its own future — so undefined where it would
 * not rise. A building whose height is not recorded stands at two storeys,
 * as the massing draws it.
 */
export function futureHeight(
  c: FutureControls, footprintSqm: number, standingM: number | undefined,
  a: Pick<FeasibilityAssumptions, 'residentialEfficiency' | 'commercialEfficiency'> = DEFAULT_ASSUMPTIONS, storeyM = 3.1,
): number | undefined {
  const zone = (c.zone ?? '').toUpperCase().trim();
  if (!FUTURE_ZONES.includes(zone)) return undefined;
  const byHeight = c.hobM && c.hobM > 0 ? Math.floor(c.hobM / storeyM + 1e-9) : Infinity;
  const eff = archetypeFor(zone) === 'commercial' ? a.commercialEfficiency : a.residentialEfficiency;
  const byRatio = c.fsr && c.fsr > 0 && footprintSqm > 0
    ? Math.floor((c.fsr * Math.max(c.landSqm ?? 0, footprintSqm)) / (footprintSqm * eff) + 1e-9) : Infinity;
  const allowed = Math.min(byHeight, byRatio);
  if (!Number.isFinite(allowed)) return undefined;
  const standing = standingM && standingM > 0 ? Math.max(1, Math.round(standingM / storeyM)) : 2;
  return allowed > standing ? allowed * storeyM : undefined;
}

/**
 * A building standing on the site today: its ground cover, what is known of its height and where that came from
 * (the source's measure, its storey count, or Google's 3D meshes, read where the sources had neither), and its
 * outline (lon/lat, outer ring first) for the drawings, traced from the meshes where the open sources had no
 * footprint on the lot (`traced`); a bundle from before the outlines has none.
 */
export interface ExistingBuilding { footprintSqm: number; heightM?: number; storeys?: number; heightFrom?: 'measured' | 'floors' | 'mesh'; traced?: boolean; rings?: number[][][];
  /** What the source says the building is (Overture's class and subtype, OpenStreetMap's building tag: office, apartments, retail…), where it says; it sets the floor height a height alone is divided into storeys by. */
  kind?: string }

/** The kinds a source gives a building that is not housing: its floors are an office's, not an apartment's. */
const WORKPLACE_KIND = /office|commercial|retail|shop|industrial|warehouse|hotel|school|university|college|education|hospital|medical|civic|public|church|religious|government|service|supermarket|mall|kiosk|parking|garage|transportation/i;
/**
 * The storey a height alone is divided by, metres: an office's floor for a building the source calls a workplace
 * (`WORKPLACE_KIND`), the study's apartment floor for the rest. A four-storey office reads about 16 m to its
 * roof from the meshes, which is five storeys of 3.1 m and four of 3.8.
 */
export function storeyHeightFor(kind: string | undefined, a: Pick<FeasibilityAssumptions, 'residentialF2F' | 'commercialF2F'> = DEFAULT_ASSUMPTIONS): number {
  return kind && WORKPLACE_KIND.test(kind) ? a.commercialF2F : a.residentialF2F;
}

/**
 * What stands on the site today, in one line: the buildings' count and
 * ground cover, the tallest one's storeys and height, and an indicative
 * gross building area — each footprint by its storeys — for the scenarios
 * to stand against. `known` says a height was recorded for at least one;
 * without any, no floor area is guessed. A building with a height and no
 * storey count has the height divided by its kind's floor (storeyHeightFor:
 * an office's where the source calls it one, `storeyM` otherwise), and
 * `storeyM` is that floor when every such building is housing. None of it
 * is a survey.
 */
/**
 * The storeys a standing building is read at: its source's count, or its height less a roof (the study's roof
 * allowance, `roofM`) divided by its kind's floor (storeyHeightFor), rounded, at least one; undefined where neither
 * is recorded. One reading, for the summary of what stands, the labels on the site plan, the page of what stands and
 * the path that rebuilds it: they were read apart (the summary rounding a height, the path taking a roof off it and
 * rounding down, and leaving out a building with no height), so four buildings of 1,743 m² were "rebuilt to what
 * stands" as three of 707 m². The height is the meshes' to the ridge, so a roof comes off it before its storeys are
 * counted: rounded as it was, a house of 4.9 m to its ridge read as two storeys of 3.1 m, and its neighbours of 4.3
 * and 4.5 m as one.
 */
export function standingStoreys(b: Pick<ExistingBuilding, 'storeys' | 'heightM' | 'kind'>, storeyM = 3.1, roofM = DEFAULT_ASSUMPTIONS.roofAllowance): number | undefined {
  if (b.storeys) return b.storeys;
  const floor = b.kind ? storeyHeightFor(b.kind) : storeyM;
  return b.heightM && b.heightM > 0 ? Math.max(1, Math.round((b.heightM - roofM) / floor)) : undefined;
}

export function existingSummary(list: ExistingBuilding[], storeyM = 3.1):
  { count: number; footprintSqm: number; storeys?: number; heightM?: number; gbaSqm?: number; known: boolean; storeyM: number } | undefined {
  if (!list.length) return undefined;
  const floorOf = (b: ExistingBuilding) => (b.kind ? storeyHeightFor(b.kind) : storeyM);
  const storeys = list.map((b) => standingStoreys(b, storeyM));
  const known = storeys.some((v) => v !== undefined);
  const heights = list.map((b) => b.heightM ?? (b.storeys ? b.storeys * storeyM : 0));
  const divided = list.filter((b) => !b.storeys && b.heightM && b.heightM > 0);
  return {
    count: list.length,
    footprintSqm: list.reduce((t, b) => t + b.footprintSqm, 0),
    storeys: known ? Math.max(...storeys.map((v) => v ?? 1)) : undefined,
    heightM: known ? Math.max(...heights) : undefined,
    gbaSqm: known ? list.reduce((t, b, i) => t + b.footprintSqm * (storeys[i] ?? 1), 0) : undefined,
    known,
    storeyM: divided.length ? Math.max(...divided.map(floorOf)) : storeyM,
  };
}

export type Use = 'retail' | 'residential' | 'commercial';

/** A band of storeys built to one set of setbacks. */
export interface Tier {
  name: string;
  /** Storeys, counted from 1 at the ground. */
  from: number;
  to: number;
  use: Use;
  /** Setback from the street frontages, the side boundaries and the rear. */
  front: number;
  side: number;
  rear: number;
  /** The most the setbacks leave, and the plate the study builds on it (held to a depth or a tower size). */
  envelopeSqm: number;
  plateSqm: number;
  envelope: XY[][];
  plate: XY[][];
  /** The plate's limit, when one applies: 'depth' (ADG 2E) or 'tower' (the plate size). */
  held?: 'depth' | 'tower' | 'deep';
  /** A building that stands, rebuilt on its own footprint: no setbacks of the study's. */
  existing?: boolean;
  /**
   * A building that stands, at the height it is measured at: each of its storeys this high, its height shared
   * evenly between them, in place of the study's floor to floor (storeyLevels).
   */
  storeyM?: number;
  /**
   * Per edge of the plate's outline, a face that holds no apartment's windows: a single-loaded building's gallery,
   * or the back of a double-loaded one whose apartments run through to the north. The sun study lays the
   * apartments along the other faces.
   */
  windowless?: boolean[];
}

export interface FeasibilityInput {
  /** The site's outer boundary, local metres, in order (closed or not). */
  ring: XY[];
  /** Per edge i (ring[i] → ring[i+1]): a street runs along it. */
  fronts: boolean[];
  siteAreaSqm: number;
  zone?: string;
  /** Height of building in metres above ground; the caller converts an RL limit. */
  hobM?: number;
  fsr?: number;
  assumptions?: Partial<FeasibilityAssumptions>;
  /** The building type, where a policy permits one the zone does not (the TOD's apartments in R2); the zone's own where unset. */
  archetype?: Archetype;
  /**
   * The massing as the envelope itself, one solid volume: the whole of the land inside the setbacks, to the whole of
   * the height, with no courtyard cut out of it for the ADG's building depth and no tower plate; and the floor area
   * the ratio allows spread over every storey of it, not filled from the ground up (which stops a storey short and
   * draws the volume lower than its height). An envelope holds more than its building: the floor area is the
   * ratio's, and the plan inside the volume, its depth and its apartments' light are the design's.
   */
  envelope?: boolean;
}

export type UnitCount = Record<UnitKind, number> & { total: number };

export interface FeasibilityResult {
  archetype: Archetype;
  assumptions: FeasibilityAssumptions;
  siteAreaSqm: number;
  hobM?: number;
  fsr?: number;
  /** Storeys the height of building holds, and those the study builds (fewer when the FSR runs out first). */
  storeysByHeight: number;
  storeys: number;
  /** Building height of the storeys built, to the top of the roof allowance. */
  heightM: number;
  tiers: Tier[];
  /** Floor area: what the FSR allows, what the envelope's plates hold, what is achieved, and which of the two governs. */
  gfaByFsr?: number;
  gfaCapacity: number;
  gfa: number;
  governs: 'fsr' | 'envelope' | 'height';
  gfaByUse: Record<Use, number>;
  gba: number;
  /** Storey by storey: its use, its plate and its floor area, and the tier (its index in `tiers`) it is built in. */
  floors: { storey: number; use: Use; gba: number; gfa: number; tier: number }[];
  nsa: number;
  units: UnitCount;
  averageUnitSqm: number;
  parking: { residents: number; visitors: number; nonResidential: number; total: number; motorcycles: number; bicycles: number; basementLevels: number };
  adg: {
    communalOpenSpaceSqm: number;
    deepSoil: { requiredSqm: number; minDimension: number; groundFreeSqm: number; possible: boolean };
  };
}

// ---- geometry ----------------------------------------------------------------

const open = (ring: XY[]): XY[] =>
  ring.length > 1 && ring[0].x === ring[ring.length - 1].x && ring[0].y === ring[ring.length - 1].y ? ring.slice(0, -1) : ring;

export function ringArea(ring: XY[]): number {
  const p = open(ring);
  let a = 0;
  for (let i = 0; i < p.length; i++) { const u = p[i], v = p[(i + 1) % p.length]; a += u.x * v.y - v.x * u.y; }
  return Math.abs(a / 2);
}

function inRing(x: number, y: number, p: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i].y > y !== p[j].y > y && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) inside = !inside;
  }
  return inside;
}

function segDist(x: number, y: number, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

/** The lot on a grid: each cell's distance to every edge is what the setbacks are tested against. */
interface Grid { x0: number; y0: number; nx: number; ny: number; cell: number; inside: Uint8Array; dist: Float32Array[] }

function gridOf(ring: XY[]): Grid {
  const p = open(ring);
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  // Fine enough to read a setback to a few centimetres on an ordinary lot,
  // coarse enough that a large one stays near 200 000 cells.
  const cell = Math.max(0.25, Math.sqrt((w * h) / 200_000));
  const nx = Math.max(1, Math.ceil(w / cell)), ny = Math.max(1, Math.ceil(h / cell));
  const inside = new Uint8Array(nx * ny);
  const dist = p.map(() => new Float32Array(nx * ny));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell, c = j * nx + i;
    if (!inRing(x, y, p)) continue;
    inside[c] = 1;
    for (let e = 0; e < p.length; e++) dist[e][c] = segDist(x, y, p[e], p[(e + 1) % p.length]);
  }
  return { x0, y0, nx, ny, cell, inside, dist };
}

/** Each cell's slack under a set of setbacks: how much further it stands from the nearest setback line than it must; negative outside. */
function slackOf(g: Grid, setbacks: number[]): Float32Array {
  const out = new Float32Array(g.nx * g.ny).fill(-1);
  for (let c = 0; c < out.length; c++) {
    if (!g.inside[c]) continue;
    let s = Infinity;
    for (let e = 0; e < setbacks.length; e++) s = Math.min(s, g.dist[e][c] - setbacks[e]);
    out[c] = s;
  }
  return out;
}

const cellsWhere = (slack: Float32Array, test: (s: number) => boolean): Uint8Array => {
  const m = new Uint8Array(slack.length);
  for (let c = 0; c < slack.length; c++) if (slack[c] >= 0 && test(slack[c])) m[c] = 1;
  return m;
};
const count = (m: Uint8Array) => m.reduce((n, v) => n + v, 0);
/** A set of cells in its pieces, each the cells joined to it side by side, the largest first. */
function components(g: Grid, m: Uint8Array): Uint8Array[] {
  const seen = new Uint8Array(m.length), out: Uint8Array[] = [];
  for (let c0 = 0; c0 < m.length; c0++) {
    if (!m[c0] || seen[c0]) continue;
    const part = new Uint8Array(m.length), stack = [c0];
    seen[c0] = 1;
    while (stack.length) {
      const c = stack.pop()!, i = c % g.nx, j = (c - i) / g.nx;
      part[c] = 1;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj, n = jj * g.nx + ii;
        if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.ny || seen[n] || !m[n]) continue;
        seen[n] = 1; stack.push(n);
      }
    }
    out.push(part);
  }
  return out.sort((p, q) => count(q) - count(p));
}

/**
 * The outline of a set of cells as rings: the cell edges between a set cell
 * and an unset one, chained head to tail, then straightened (Douglas–Peucker)
 * so a setback line reads as a line and not as a staircase.
 */
function outline(g: Grid, m: Uint8Array): XY[][] {
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < g.nx && j < g.ny && m[j * g.nx + i] === 1;
  // Directed edges, the set cells kept on the left; keyed by their start corner.
  const next = new Map<string, [number, number][]>();
  const add = (a: [number, number], b: [number, number]) => { const k = `${a[0]},${a[1]}`; (next.get(k) ?? next.set(k, []).get(k)!).push(b); };
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) add([i, j], [i + 1, j]);
    if (!at(i + 1, j)) add([i + 1, j], [i + 1, j + 1]);
    if (!at(i, j + 1)) add([i + 1, j + 1], [i, j + 1]);
    if (!at(i - 1, j)) add([i, j + 1], [i, j]);
  }
  const rings: XY[][] = [];
  for (const [startKey] of next) {
    while ((next.get(startKey)?.length ?? 0) > 0) {
      const pts: [number, number][] = [];
      let k = startKey;
      for (let guard = 0; guard < 1e6; guard++) {
        const list = next.get(k);
        if (!list?.length) break;
        const to = list.shift()!;
        pts.push(to);
        k = `${to[0]},${to[1]}`;
        if (k === startKey) break;
      }
      if (pts.length >= 4) rings.push(tidy(simplify(pts.map(([i, j]) => ({ x: g.x0 + i * g.cell, y: g.y0 + j * g.cell })), g.cell * 1.6), Math.max(1.25, g.cell * 2.5)));
    }
  }
  return rings.filter((r) => r.length >= 3);
}

/**
 * A traced ring tidied. The simplification keeps the ring's own first and last points, wherever the tracing began, so a
 * corner came out cut in two: two points a step apart, which a massing drew as two edges side by side, a heavy
 * broken line down the corner (Z. 2026-11, on the Lidcombe scheme: "there is a small mistake on a volume there").
 * Two neighbouring points within `tol` become the one corner their edges meet at; a point on the line between its
 * neighbours is dropped.
 */
function tidy(ring: XY[], tol: number): XY[] {
  const pts = ring.slice();
  const meet = (p: XY, a: XY, b: XY, q: XY): XY => {
    const d1 = { x: a.x - p.x, y: a.y - p.y }, d2 = { x: b.x - q.x, y: b.y - q.y }, den = d1.x * d2.y - d1.y * d2.x;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (Math.abs(den) < 1e-6 * (Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y) || 1)) return mid;
    const t = ((q.x - p.x) * d2.y - (q.y - p.y) * d2.x) / den;
    const x = { x: p.x + d1.x * t, y: p.y + d1.y * t };
    // (two edges nearly in line meet far off: the middle then)
    return Math.hypot(x.x - mid.x, x.y - mid.y) <= 2 * tol ? x : mid;
  };
  for (let guard = 0; guard < 64 && pts.length > 3; guard++) {
    const n = pts.length;
    const i = pts.findIndex((a, k) => Math.hypot(a.x - pts[(k + 1) % n].x, a.y - pts[(k + 1) % n].y) < tol);
    if (i < 0) break;
    const j = (i + 1) % n, x = meet(pts[(i - 1 + n) % n], pts[i], pts[j], pts[(j + 1) % n]);
    pts[i] = x;
    pts.splice(j, 1);
  }
  for (let guard = 0; guard < 64 && pts.length > 3; guard++) {
    const n = pts.length;
    const i = pts.findIndex((a, k) => segDist(a.x, a.y, pts[(k - 1 + n) % n], pts[(k + 1) % n]) < 0.05);
    if (i < 0) break;
    pts.splice(i, 1);
  }
  return pts;
}

function simplify(pts: XY[], tol: number): XY[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, bestD = tol;
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i].x, pts[i].y, pts[a], pts[b]); if (d > bestD) { bestD = d; best = i; } }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// ---- the study -----------------------------------------------------------------

/** Storeys under a height of building: a ground floor at its own height, the rest at the typical floor to floor, the roof allowance kept clear. */
export function storeysUnder(hobM: number, ground: number, typical: number, roof: number): number {
  const free = hobM - roof - ground;
  return free < 0 ? 0 : 1 + Math.floor(free / typical + 1e-9);
}

/**
 * The levels a study builds its storeys at, metres above the ground: the bottom and the top of storey s (counted from
 * 1). A tier of what stands at its measured height (`storeyM`) has its own, its storeys sharing that height.
 */
export function storeyLevels(y: Pick<FeasibilityResult, 'archetype' | 'assumptions'>, tier?: Pick<Tier, 'storeyM'>): { bottom: (s: number) => number; top: (s: number) => number } {
  if (tier?.storeyM) { const m = tier.storeyM; return { bottom: (s) => (s - 1) * m, top: (s) => s * m }; }
  const a = y.assumptions;
  const g = y.archetype === 'mixed' ? a.groundRetailF2F : y.archetype === 'commercial' ? a.commercialF2F : a.residentialF2F;
  const t = y.archetype === 'commercial' ? a.commercialF2F : a.residentialF2F;
  return { bottom: (s) => (s <= 1 ? 0 : g + (s - 2) * t), top: (s) => g + (s - 1) * t };
}

/** The ADG's separation to a side or rear boundary for the storeys of a tier: the tallest storey decides. */
const adgSide = (a: FeasibilityAssumptions, to: number) => (to <= 4 ? a.adgSide4 : to <= 8 ? a.adgSide8 : a.adgSide9);

/** The tiers a building of `n` storeys of this archetype rises in, with the setbacks of each. */
type TierSpec = Omit<Tier, 'envelopeSqm' | 'plateSqm' | 'envelope' | 'plate'> & { podium: boolean };

function tiersFor(arch: Archetype, n: number, a: FeasibilityAssumptions): TierSpec[] {
  const out: TierSpec[] = [];
  const band = (name: string, from: number, to: number, use: Use, front: number, side: number, rear: number, podium = false) => {
    if (to >= from) out.push({ name, from, to, use, front, side, rear, podium });
  };
  if (arch === 'residential') {
    band('Storeys 1–4', 1, Math.min(4, n), 'residential', a.residentialFront, a.adgSide4, a.adgSide4);
    band('Storeys 5–8', 5, Math.min(8, n), 'residential', a.residentialFront, a.adgSide8, a.adgSide8);
    band('Storeys 9 and up', 9, n, 'residential', a.residentialFront, a.adgSide9, a.adgSide9);
  } else if (arch === 'mixed') {
    // The ground floor's shops and the podium over them are built to the street
    // and side boundaries, the podium's apartments kept off the rear; the
    // apartments above step back by the ADG's separations, and from the street
    // by the tower setback.
    const p = Math.min(a.podiumStoreys, n);
    band('Ground floor, retail', 1, 1, 'retail', 0, 0, 0, true);
    band(p > 2 ? `Podium, storeys 2–${p}` : 'Podium, storey 2', 2, p, 'residential', 0, 0, a.podiumRear, true);
    band(`Storeys ${p + 1}–8`, p + 1, Math.min(8, n), 'residential', a.towerFront, a.adgSide8, a.adgSide8);
    band(`Storeys ${Math.max(9, p + 1)} and up`, Math.max(9, p + 1), n, 'residential', a.towerFront, a.adgSide9, a.adgSide9);
  } else if (arch === 'commercial') {
    const p = Math.min(a.podiumStoreys, n);
    band('Podium', 1, p, 'commercial', 0, 0, 0, true);
    band('Tower', p + 1, n, 'commercial', a.towerFront, a.commercialTowerSide, a.commercialTowerSide);
  }
  return out;
}

/**
 * Each boundary's kind: a street frontage, the rear (facing away from the
 * main frontage, within 45°), or a side. A lot with no frontage is all sides.
 */
export function edgeKinds(ring: XY[], fronts: boolean[]): ('front' | 'side' | 'rear')[] {
  const p = open(ring);
  let signed = 0;
  for (let i = 0; i < p.length; i++) { const u = p[i], v = p[(i + 1) % p.length]; signed += u.x * v.y - v.x * u.y; }
  const normal = (i: number) => {
    const u = p[i], v = p[(i + 1) % p.length], dx = v.x - u.x, dy = v.y - u.y, l = Math.hypot(dx, dy) || 1;
    return signed > 0 ? { x: dy / l, y: -dx / l, l } : { x: -dy / l, y: dx / l, l };
  };
  let main: { x: number; y: number; l: number } | null = null;
  p.forEach((_, i) => { if (fronts[i]) { const n = normal(i); if (!main || n.l > main.l) main = n; } });
  return p.map((_, i) => {
    if (fronts[i]) return 'front';
    if (!main) return 'side';
    const n = normal(i), m = main as { x: number; y: number };
    return n.x * -m.x + n.y * -m.y > Math.SQRT1_2 ? 'rear' : 'side';
  });
}

/** A set of parking rates with a four-bedroom rate: the one given, else the three-bedroom rate given with it. */
export function withFour<T extends { three: number; four: number }>(merged: T, given?: Partial<T>): T {
  return { ...merged, four: given?.four ?? given?.three ?? merged.four };
}

/** A building that stands on the site: its footprint (local metres), its height, and the storeys it is read at (standingStoreys) where the caller has them. */
export interface Standing { rings: XY[][]; heightM: number; storeys?: number }

/**
 * What stands, rebuilt on its own footprints to its own height: the floor
 * area a building over today's controls keeps where it is refurbished, or
 * rebuilt to the envelope it already has under a clause 4.6 variation argued
 * on that bulk (existing use rights carrying a use the zone has since
 * dropped). The zone's building type sets the uses (apartments where it takes
 * none); the storeys are the study's floor heights under each building's
 * height, and the floor space ratio is not applied.
 *
 * `measured`: what stands as it stands, not rebuilt: each building at the height it is measured at, its storeys
 * sharing it (Tier.storeyM), and the scheme's height the tallest of them, so its sun and shadow are what stands'.
 * Rebuilt, the storeys are the study's floors and a roof over them: 10.8 m for three storeys measured at 10.4 m.
 */
export function computeRetained(input: FeasibilityInput & { standing: Standing[]; measured?: boolean }): FeasibilityResult {
  const base = computeFeasibility({ ...input, hobM: undefined });
  const a = base.assumptions;
  const arch: Archetype = base.archetype === 'none' ? 'residential' : base.archetype;
  const ground = arch === 'mixed' ? a.groundRetailF2F : arch === 'commercial' ? a.commercialF2F : a.residentialF2F;
  const typical = arch === 'commercial' ? a.commercialF2F : a.residentialF2F;
  const tiers: Tier[] = [];
  let tallest = 0, highest = 0;
  for (const st of input.standing) {
    // the storeys what stands is read at, where given: the same count the summary of what stands takes, so the
    // path holds what stands and no less; the study's floors under its height where it is not
    const n = st.storeys ?? storeysUnder(st.heightM, ground, typical, a.roofAllowance);
    const plateSqm = st.rings.reduce((t, rg, i) => t + (i ? -1 : 1) * ringArea(rg), 0);
    if (!n || plateSqm < 1) continue;
    tallest = Math.max(tallest, n);
    const storeyM = input.measured && st.heightM > 0 ? st.heightM / n : undefined;
    if (storeyM) highest = Math.max(highest, st.heightM);
    const tier = (from: number, to: number, use: Use): Tier => ({ name: 'existing', from, to, use, front: 0, side: 0, rear: 0, envelopeSqm: plateSqm, plateSqm, envelope: st.rings, plate: st.rings, existing: true, ...(storeyM ? { storeyM } : {}) });
    if (arch === 'mixed') { tiers.push(tier(1, 1, 'retail')); if (n > 1) tiers.push(tier(2, n, 'residential')); }
    else tiers.push(tier(1, n, arch === 'commercial' ? 'commercial' : 'residential'));
  }
  const out = fill({ ...input, hobM: undefined, fsr: undefined }, a, arch, tiers, tallest, ground, typical);
  return input.measured && highest > 0 ? { ...out, heightM: highest } : out;
}

export function computeFeasibility(input: FeasibilityInput): FeasibilityResult {
  const a: FeasibilityAssumptions = {
    ...DEFAULT_ASSUMPTIONS, ...input.assumptions,
    mix: { ...DEFAULT_ASSUMPTIONS.mix, ...input.assumptions?.mix },
    sizes: { ...DEFAULT_ASSUMPTIONS.sizes, ...input.assumptions?.sizes },
    parking: withFour({ ...DEFAULT_ASSUMPTIONS.parking, ...input.assumptions?.parking }, input.assumptions?.parking),
    bicycles: { ...DEFAULT_ASSUMPTIONS.bicycles, ...input.assumptions?.bicycles },
  };
  const arch = input.archetype ?? archetypeFor(input.zone);
  const ring = open(input.ring);
  const A = input.siteAreaSqm;
  const ground = arch === 'mixed' ? a.groundRetailF2F : arch === 'commercial' ? a.commercialF2F : a.residentialF2F;
  const typical = arch === 'commercial' ? a.commercialF2F : a.residentialF2F;
  const storeysByHeight = input.hobM ? storeysUnder(input.hobM, ground, typical, a.roofAllowance) : 0;
  const empty: FeasibilityResult = {
    archetype: arch, assumptions: a, siteAreaSqm: A, hobM: input.hobM, fsr: input.fsr,
    storeysByHeight, storeys: 0, heightM: 0, tiers: [], gfaByFsr: input.fsr ? input.fsr * A : undefined, gfaCapacity: 0, gfa: 0,
    governs: 'height', gfaByUse: { retail: 0, residential: 0, commercial: 0 }, gba: 0, floors: [], nsa: 0,
    units: { studio: 0, one: 0, two: 0, three: 0, four: 0, total: 0 }, averageUnitSqm: 0,
    parking: { residents: 0, visitors: 0, nonResidential: 0, total: 0, motorcycles: 0, bicycles: 0, basementLevels: 0 },
    adg: { communalOpenSpaceSqm: 0.25 * A, deepSoil: { requiredSqm: 0.07 * A, minDimension: A < 650 ? 0 : A <= 1500 ? 3 : 6, groundFreeSqm: A, possible: true } },
  };
  if (arch === 'none' || !storeysByHeight || ring.length < 3) return empty;

  const g = gridOf(ring);
  const cellA = g.cell * g.cell;
  // The lot's own area on the grid, so a plate is scaled to the cadastral area rather than the grid's approximation of it.
  const scale = A / Math.max(cellA, count(g.inside) * cellA);
  const kinds = edgeKinds(ring, ring.map((_, i) => !!input.fronts[i]));
  // (each cell's distance in from the setback line of the street frontages, or of the rear, where an envelope holds it;
  // a lot with no frontage is read from its longest boundary)
  const toward = (env: Uint8Array, kd: 'front' | 'rear', back: number) => {
    const es = kinds.map((k, e) => (k === kd ? e : -1)).filter((e) => e >= 0);
    if (!es.length && kd === 'front') { let li = 0, ll = 0; ring.forEach((q, e) => { const r2 = ring[(e + 1) % ring.length], l = Math.hypot(r2.x - q.x, r2.y - q.y); if (l > ll) { ll = l; li = e; } }); es.push(li); }
    const out = new Float32Array(env.length).fill(Infinity);
    for (let c = 0; c < out.length; c++) if (env[c]) for (const e of es) out[c] = Math.min(out[c], g.dist[e][c] - back);
    return out;
  };
  const raw = tiersFor(arch, storeysByHeight, a).map(({ podium: isPodium, ...t }) => {
    const slack = slackOf(g, kinds.map((kd) => (kd === 'front' ? t.front : kd === 'rear' ? t.rear : t.side)));
    const env = cellsWhere(slack, () => true);
    const envelopeSqm = count(env) * cellA * scale;
    let plateMask = env, held: Tier['held'], split = false;
    // A residential tower is held to its plate size, centred on the envelope by
    // eroding it evenly; apartments elsewhere to the ADG's building depth.
    if (input.envelope) {
      // the envelope itself: one solid volume, nothing held
    } else if (t.use === 'residential' && t.from >= 9 && envelopeSqm > a.towerPlateMax) {
      let lo = 0, hi = 60;
      for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (count(cellsWhere(slack, (s) => s >= mid)) * cellA * scale > a.towerPlateMax) lo = mid; else hi = mid; }
      plateMask = cellsWhere(slack, (s) => s >= hi);
      held = 'tower';
    } else if (t.use === 'residential' && !isPodium) {
      let deepest = 0;
      for (let c = 0; c < slack.length; c++) if (slack[c] > deepest) deepest = slack[c];
      // Wider than one building depth across: a perimeter of the depth round a
      // courtyard. The courtyard must keep the separation the ADG asks across it
      // (twice the boundary setback); where it cannot, the wings thin to keep it.
      // Too narrow for that, the wings at their thinnest still closing on a slot narrower than the separation, there is
      // no courtyard: the tier is one whole building, its plate the envelope, deeper than the ADG's 18 m (`held:
      // 'deep'`). Z. 2026-12, on 70-76 Riley Street, Darlinghurst, its bonus storeys a ring round a slot 2 m wide that no
      // typical floor could be planned in: "please check we produce whole buildings".
      if (deepest > a.maxDepth / 2 + 0.5) {
        const sep = t.side * 2;
        if (deepest - sep / 2 < a.maxDepth / 2) held = 'deep';
        else if (t.from > 1) {
          // A courtyard building stands on the ground; none stands on a roof (Z. 2026-12: "courtyard building can be.
          // just not on the roof"). A tier over another, wide enough for a courtyard, is two whole buildings instead,
          // each a bar of the ADG's depth: one along the street, one along the rear where the separation leaves room
          // for it, at least half a depth (Z. 2026-12: "Two bars, front and back").
          const dF = toward(env, 'front', t.front), dR = toward(env, 'rear', t.rear), D = a.maxDepth;
          const bars = new Uint8Array(env.length);
          let rearThick = 0;
          for (let c = 0; c < env.length; c++) if (env[c] && dF[c] >= D + sep && Number.isFinite(dR[c])) rearThick = Math.max(rearThick, Math.min(D, dR[c]));
          for (let c = 0; c < env.length; c++) if (env[c] && (dF[c] <= D || (rearThick >= D / 2 && dF[c] >= D + sep && dR[c] <= D))) bars[c] = 1;
          plateMask = bars;
          held = 'depth';
          split = true;
        } else {
          const depth = deepest - a.maxDepth >= sep / 2 ? a.maxDepth : Math.max(a.maxDepth / 2, deepest - sep / 2);
          plateMask = cellsWhere(slack, (s) => s <= depth);
          held = 'depth';
        }
      }
    }
    return { t, env, envelopeSqm, plateMask, held, split };
  });
  // A courtyard the tier above stands over is no courtyard: the tier below is whole under it. Where an envelope is a
  // little wider than one building depth, its perimeter leaves a slot a few metres wide; the tier above, set further
  // back and no wider than a building's depth, is one solid bar, and stood over the slot: four storeys round a covered
  // shaft, its walls counted as facades with no sun (Z. 2026-11, on 6-10 Mary Street, Lidcombe: "there is a small
  // mistake on a volume there"). The plate under the bar is then deeper than the ADG's 18 m: the page says so, and
  // leaves its plan to the design (`held: 'deep'`).
  for (let i = raw.length - 2; i >= 0; i--) {
    const lo = raw[i], up = raw[i + 1];
    if (lo.held !== 'depth') continue;
    // (only a courtyard the tier above covers whole: where the tier above is a perimeter too, round a courtyard of its
    // own, the two stay as they are)
    let court = 0, open = 0;
    for (let c = 0; c < lo.env.length; c++) if (lo.env[c] && !lo.plateMask[c]) { court++; if (!up.plateMask[c]) open++; }
    if (court && open <= 0.02 * court) { lo.plateMask = lo.env; lo.held = 'deep'; }
  }
  // (two bars stand on what is below them, on its wings and not over its courtyard; and each is a tier of its own, a
  // building with its own typical floor)
  for (let i = 1; i < raw.length; i++) if (raw[i].split) { const below = raw[i - 1].plateMask; raw[i].plateMask = raw[i].plateMask.map((v, c) => (v && below[c] ? 1 : 0)); }
  // (a tower stands on what is below it, not over a courtyard nor between two bars: on what of it the tier below holds,
  // its largest piece; where that is a ring, on the street's wing alone)
  for (let i = 1; i < raw.length; i++) {
    const up = raw[i], lo = raw[i - 1];
    if (up.held !== 'tower' || (lo.held !== 'depth' && !lo.split)) continue;
    const on = (m: Uint8Array) => components(g, m.map((v, c) => (v && lo.plateMask[c] ? 1 : 0)))[0];
    let m = on(up.plateMask);
    if (!m || outline(g, m).length > 1 || count(m) < 0.6 * count(up.plateMask)) {
      const dF = toward(up.env, 'front', up.t.front), want = count(up.plateMask);
      m = on(up.env.map((v, c) => (v && dF[c] <= a.maxDepth ? 1 : 0)));
      // (no larger than its plate: the cells of the wing nearest its middle)
      if (m && count(m) > want) {
        let sx = 0, sy = 0, n = 0;
        m.forEach((v, c) => { if (v) { sx += c % g.nx; sy += Math.floor(c / g.nx); n++; } });
        const cells = [...m.keys()].filter((c) => m![c]).sort((p0, q0) => Math.hypot((p0 % g.nx) - sx / n, Math.floor(p0 / g.nx) - sy / n) - Math.hypot((q0 % g.nx) - sx / n, Math.floor(q0 / g.nx) - sy / n));
        const kept = new Uint8Array(m.length);
        for (const c of cells.slice(0, want)) kept[c] = 1;
        m = kept;
      }
    }
    if (m) up.plateMask = m;
  }
  const tiers: Tier[] = raw.flatMap(({ t, env, envelopeSqm, plateMask, held, split }) => {
    const whole = { ...t, envelopeSqm, plateSqm: count(plateMask) * cellA * scale, envelope: outline(g, env), plate: outline(g, plateMask), held };
    if (!split) return [whole];
    const parts = components(g, plateMask).filter((m) => count(m) * cellA * scale >= 40);
    if (parts.length < 2) return parts.length ? [{ ...whole, plateSqm: count(parts[0]) * cellA * scale, plate: outline(g, parts[0]) }] : [whole];
    return parts.map((m, k) => ({ ...whole, name: `${t.name}, ${k === 0 ? 'front' : 'rear'} building`, plateSqm: count(m) * cellA * scale, plate: outline(g, m) }));
  });

  return fill(input, a, arch, tiers, storeysByHeight, ground, typical);
}

/** A building of the study's own placing: its outline (local metres), its storeys, its faces without windows and its name. */
export interface Placed { ring: XY[]; storeys: number; windowless?: boolean[]; name: string; front: number; side: number; rear: number }

/**
 * A scheme of separate buildings, each placed by the caller (lib/reshape.ts lays the office's feasible footprints
 * out): each building a tier of its own from the ground to its storeys, apartments throughout, held to the height of
 * building and the floor space ratio as the envelope is.
 */
export function computeBuildings(input: FeasibilityInput & { buildings: Placed[] }): FeasibilityResult {
  const base = computeFeasibility({ ...input, hobM: undefined });
  const a = base.assumptions;
  const arch: Archetype = 'residential';
  const ground = a.residentialF2F, typical = a.residentialF2F;
  const storeysByHeight = input.hobM ? storeysUnder(input.hobM, ground, typical, a.roofAllowance) : Math.max(0, ...input.buildings.map((bd) => bd.storeys));
  const tiers: Tier[] = input.buildings.filter((bd) => bd.storeys > 0 && bd.ring.length >= 3).map((bd) => {
    const plateSqm = ringArea(bd.ring);
    return { name: bd.name, from: 1, to: Math.min(bd.storeys, storeysByHeight), use: 'residential', front: bd.front, side: bd.side, rear: bd.rear,
      envelopeSqm: plateSqm, plateSqm, envelope: [bd.ring], plate: [bd.ring], ...(bd.windowless ? { windowless: bd.windowless } : {}) };
  });
  return fill(input, a, arch, tiers, storeysByHeight, ground, typical);
}

/**
 * The floors, apartments and parking a set of tiers holds: storey by storey
 * up each tier, until the height runs out or the floor space ratio does.
 */
function fill(input: FeasibilityInput, a: FeasibilityAssumptions, arch: Archetype, tiers: Tier[], storeysByHeight: number, ground: number, typical: number): FeasibilityResult {
  const A = input.siteAreaSqm;
  const eff = (u: Use) => (u === 'residential' ? a.residentialEfficiency : u === 'retail' ? a.retailEfficiency : a.commercialEfficiency);
  const cap = input.fsr ? input.fsr * A : Infinity;
  const floors: FeasibilityResult['floors'] = [];
  let capacity = 0, total = 0;
  // An envelope's floor area is spread over every storey of it, each floor the same share of its plate, so the
  // volume stands to its height; otherwise the floors fill from the ground up until the ratio is spent.
  const whole = input.envelope ? tiers.reduce((sum, t) => sum + (t.plateSqm < 1 ? 0 : (t.to - t.from + 1) * t.plateSqm * eff(t.use)), 0) : 0;
  const share = input.envelope && whole > cap ? cap / whole : 1;
  tiers.forEach((t, tier) => {
    for (let s = t.from; s <= t.to; s++) {
      const full = t.plateSqm * eff(t.use);
      capacity += full;
      if (input.envelope) {
        if (t.plateSqm < 1) continue;
        floors.push({ storey: s, use: t.use, gba: t.plateSqm * share, gfa: full * share, tier });
        total += full * share;
        continue;
      }
      if (total >= cap - 1e-6 || t.plateSqm < 1) continue;
      const take = Math.min(full, cap - total);
      floors.push({ storey: s, use: t.use, gba: t.plateSqm * (take / full), gfa: take, tier });
      total += take;
    }
  });
  // The tallest building's storeys: tiers side by side (buildings kept on their footprints) share storey numbers.
  const storeys = floors.reduce((m, f) => Math.max(m, f.storey), 0);
  const gfaByUse: Record<Use, number> = { retail: 0, residential: 0, commercial: 0 };
  for (const f of floors) gfaByUse[f.use] += f.gfa;
  const heightM = storeys ? (storeys === 1 ? ground : ground + (storeys - 1) * typical) + a.roofAllowance : 0;
  const governs: FeasibilityResult['governs'] = Number.isFinite(cap) && capacity > cap ? 'fsr' : 'envelope';

  // Apartments: the saleable area over the mix's average size, shared out by the mix (largest remainder).
  const nsa = gfaByUse.residential * a.nsaRatio;
  const keys = UNIT_KINDS;
  const mixSum = keys.reduce((s, k) => s + a.mix[k], 0) || 1;
  const avg = keys.reduce((s, k) => s + (a.mix[k] / mixSum) * a.sizes[k], 0);
  const n = avg > 0 ? Math.floor(nsa / avg) : 0;
  const raw = keys.map((k) => (n * a.mix[k]) / mixSum);
  const units: UnitCount = { studio: 0, one: 0, two: 0, three: 0, four: 0, total: n };
  keys.forEach((k, i) => { units[k] = Math.floor(raw[i]); });
  let left = n - keys.reduce((s, k) => s + units[k], 0);
  for (const i of raw.map((v, i) => i).sort((p, q) => (raw[q] % 1) - (raw[p] % 1))) { if (left <= 0) break; units[keys[i]]++; left--; }

  const nonRes = gfaByUse.retail + gfaByUse.commercial;
  const residents = keys.reduce((s, k) => s + units[k] * a.parking[k], 0);
  const visitors = n * a.parking.visitor;
  const nonResidential = nonRes * a.parking.nonResidentialPerSqm;
  const totalCars = Math.ceil(residents) + Math.ceil(visitors) + Math.ceil(nonResidential);
  const bicycles = Math.ceil(n * a.bicycles.perDwelling) + Math.ceil(n * a.bicycles.visitorPerDwelling) + Math.ceil(nonRes * a.bicycles.nonResidentialPerSqm);
  const basementLevels = totalCars ? Math.ceil((totalCars * a.basementSqmPerSpace) / (A * a.basementCoverage)) : 0;

  // (an envelope stands on the whole of its plate, whatever share of it is floor area)
  const groundPlate = input.envelope ? tiers.filter((t) => t.from === 1).reduce((sum, t) => sum + t.plateSqm, 0) : floors.filter((f) => f.storey === 1).reduce((t, f) => t + f.gba, 0);
  const minDimension = A < 650 ? 0 : A <= 1500 ? 3 : 6;
  return {
    archetype: arch, assumptions: a, siteAreaSqm: A, hobM: input.hobM, fsr: input.fsr,
    storeysByHeight, storeys, heightM, tiers,
    gfaByFsr: Number.isFinite(cap) ? cap : undefined, gfaCapacity: capacity, gfa: total, governs: Number.isFinite(cap) ? governs : 'height',
    gfaByUse, gba: floors.reduce((s, f) => s + f.gba, 0), floors, nsa, units, averageUnitSqm: avg,
    parking: { residents: Math.ceil(residents), visitors: Math.ceil(visitors), nonResidential: Math.ceil(nonResidential), total: totalCars, motorcycles: Math.ceil(totalCars / a.motorcycleEvery), bicycles, basementLevels },
    adg: {
      communalOpenSpaceSqm: 0.25 * A,
      deepSoil: { requiredSqm: 0.07 * A, minDimension, groundFreeSqm: Math.max(0, A - groundPlate), possible: A - groundPlate >= 0.07 * A },
    },
  };
}
