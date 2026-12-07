// Geometry for the local copies of the map layers (src/mirror): how a shape
// is kept on disk, and the three questions the app asks of one — does it
// touch this rectangle, does it hold this point, and what is it generalised
// to a tolerance.
//
// A shape is kept as it came from the service with outSR=4326, the same
// numbers a live query returns, so a drawing made from the copy has the
// vertices a drawing made from the service has. Binary rather than JSON text:
// a third of the size, and nothing to parse to find a bounding box.
//
//   byte 0      kind: 1 point, 2 multipoint, 3 polyline, 4 polygon
//   byte 1      numbers per vertex: 2, or 3/4 where the service sends z or m
//   uint32      parts (1 for a point or a multipoint)
//   uint32 × n  vertices in each part
//   float64 …   the vertices, part after part

export type EsriGeometry =
  | { x: number; y: number; z?: number; m?: number }
  | { points: number[][] }
  | { paths: number[][][] }
  | { rings: number[][][] };

export interface Box { minx: number; miny: number; maxx: number; maxy: number }

const KIND = { point: 1, multipoint: 2, polyline: 3, polygon: 4 } as const;

/** The parts of a shape, whatever its kind: a point is one part of one vertex. */
function partsOf(g: any): { kind: number; parts: number[][][] } | null {
  if (!g || typeof g !== 'object') return null;
  if (Array.isArray(g.rings)) return { kind: KIND.polygon, parts: g.rings };
  if (Array.isArray(g.paths)) return { kind: KIND.polyline, parts: g.paths };
  if (Array.isArray(g.points)) return { kind: KIND.multipoint, parts: [g.points] };
  if (typeof g.x === 'number' && typeof g.y === 'number' && Number.isFinite(g.x) && Number.isFinite(g.y)) {
    const v = [g.x, g.y];
    if (typeof g.z === 'number') v.push(g.z);
    if (typeof g.m === 'number') v.push(g.m);
    return { kind: KIND.point, parts: [[v]] };
  }
  return null;   // an empty point comes as {"x":"NaN","y":"NaN"}; a curve as curveRings
}

/** A shape as bytes and its bounding box, or null for no shape (or one this cannot keep). */
export function encodeGeometry(g: unknown): { blob: Uint8Array; box: Box } | null {
  const p = partsOf(g);
  if (!p) return null;
  let dims = 0, total = 0;
  for (const part of p.parts) {
    if (!Array.isArray(part)) return null;
    for (const v of part) {
      if (!Array.isArray(v) || v.length < 2 || v.length > 4) return null;
      if (!dims) dims = v.length;
      else if (v.length !== dims) return null;
      for (const n of v) if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    }
    total += part.length;
  }
  if (!total) return null;
  const buf = new ArrayBuffer(2 + 4 + 4 * p.parts.length + 8 * dims * total);
  const dv = new DataView(buf);
  dv.setUint8(0, p.kind);
  dv.setUint8(1, dims);
  dv.setUint32(2, p.parts.length, true);
  let o = 6;
  for (const part of p.parts) { dv.setUint32(o, part.length, true); o += 4; }
  const box: Box = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity };
  for (const part of p.parts) {
    for (const v of part) {
      if (v[0] < box.minx) box.minx = v[0];
      if (v[0] > box.maxx) box.maxx = v[0];
      if (v[1] < box.miny) box.miny = v[1];
      if (v[1] > box.maxy) box.maxy = v[1];
      for (let k = 0; k < dims; k++) { dv.setFloat64(o, v[k], true); o += 8; }
    }
  }
  return { blob: new Uint8Array(buf), box };
}

export interface Decoded { kind: number; dims: number; parts: number[][][] }

export function decodeGeometry(blob: Uint8Array): Decoded {
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const kind = dv.getUint8(0), dims = dv.getUint8(1), n = dv.getUint32(2, true);
  const counts: number[] = [];
  let o = 6;
  for (let i = 0; i < n; i++) { counts.push(dv.getUint32(o, true)); o += 4; }
  const parts: number[][][] = [];
  for (const c of counts) {
    const part: number[][] = new Array(c);
    for (let i = 0; i < c; i++) {
      const v: number[] = new Array(dims);
      for (let k = 0; k < dims; k++) { v[k] = dv.getFloat64(o, true); o += 8; }
      part[i] = v;
    }
    parts.push(part);
  }
  return { kind, dims, parts };
}

/** The shape as the GeoJSON-shaped geometry src/lib/arcgis.ts hands on (its esriToGeoJson). */
export function toFeatureGeometry(d: Decoded): { type: string; coordinates: any } {
  if (d.kind === KIND.polygon) return { type: 'Polygon', coordinates: d.parts };
  if (d.kind === KIND.polyline) return { type: 'MultiLineString', coordinates: d.parts };
  if (d.kind === KIND.multipoint) return { type: 'MultiPoint', coordinates: d.parts[0] };
  // A point's z and m are attributes of the Esri point that esriToGeoJson does not carry.
  return { type: 'Point', coordinates: [d.parts[0][0][0], d.parts[0][0][1]] };
}

// ---- does it touch this rectangle ------------------------------------------

const inBox = (x: number, y: number, b: Box) => x >= b.minx && x <= b.maxx && y >= b.miny && y <= b.maxy;

/** Whether the segment a→b has any point in the rectangle (Liang–Barsky). */
function segmentTouchesBox(ax: number, ay: number, bx: number, by: number, b: Box): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax - b.minx) && clip(dx, b.maxx - ax) && clip(-dy, ay - b.miny) && clip(dy, b.maxy - ay);
}

/** Even-odd over every ring: inside the outline and not in a hole, whatever order the rings come in. */
export function ringsHoldPoint(rings: number[][][], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** ArcGIS's esriSpatialRelIntersects against an envelope: any point of the shape in the rectangle. */
export function touchesBox(d: Decoded, b: Box): boolean {
  if (d.kind === KIND.point || d.kind === KIND.multipoint) {
    for (const v of d.parts[0]) if (inBox(v[0], v[1], b)) return true;
    return false;
  }
  for (const part of d.parts) {
    for (let i = 0; i < part.length; i++) {
      if (inBox(part[i][0], part[i][1], b)) return true;
      if (i && segmentTouchesBox(part[i - 1][0], part[i - 1][1], part[i][0], part[i][1], b)) return true;
    }
  }
  // No edge reaches the rectangle: a polygon still touches it when it surrounds it.
  return d.kind === KIND.polygon && ringsHoldPoint(d.parts, b.minx, b.miny);
}

/** ArcGIS's esriSpatialRelIntersects against a point: on a polygon layer, the polygon holds it. */
export function holdsPoint(d: Decoded, x: number, y: number): boolean {
  return d.kind === KIND.polygon && ringsHoldPoint(d.parts, x, y);
}

// ---- generalised to a tolerance (maxAllowableOffset) -----------------------

function perpendicular2(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (!len2) return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2;
  const cross = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
  return (cross * cross) / len2;
}

/** Douglas–Peucker on an open run of vertices; the ends are kept. */
function simplifyRun(pts: number[][], tol2: number): number[][] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, most = tol2;
    for (let i = a + 1; i < b; i++) {
      const d = perpendicular2(pts[i], pts[a], pts[b]);
      if (d > most) { most = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A ring is cut at the vertex farthest from its start, so its two halves each have real ends. */
function simplifyRing(ring: number[][], tol2: number): number[][] {
  if (ring.length <= 4) return ring;
  let far = 0, most = -1;
  for (let i = 1; i < ring.length - 1; i++) {
    const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2;
    if (d > most) { most = d; far = i; }
  }
  const a = simplifyRun(ring.slice(0, far + 1), tol2);
  const b = simplifyRun(ring.slice(far), tol2);
  const out = a.concat(b.slice(1));
  return out.length >= 4 ? out : ring.length >= 4 ? [ring[0], ring[Math.floor(ring.length / 3)], ring[Math.floor((2 * ring.length) / 3)], ring[ring.length - 1]] : ring;
}

/** The shape with no vertex further than `tolerance` (in its own units, degrees here) from where it was. */
export function generalise(d: Decoded, tolerance: number): Decoded {
  if (!(tolerance > 0) || d.kind === KIND.point || d.kind === KIND.multipoint) return d;
  const tol2 = tolerance * tolerance;
  return {
    kind: d.kind, dims: d.dims,
    parts: d.parts.map((p) => (d.kind === KIND.polygon ? simplifyRing(p, tol2) : simplifyRun(p, tol2))),
  };
}

/** Web Mercator metres to longitude and latitude, as src/lib/geo.ts does it. */
export function mercatorToLonLat(x: number, y: number): [number, number] {
  const R = 6378137;
  return [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];
}
