// Where the local copies of the map layers live, and what one looks like.
//
// One SQLite file a layer, under out/.mirror/layers on the output volume
// (beside the OSM cache, so a deploy does not cost the copy either):
//
//   f      a row a feature: _oid, _geom (src/mirror/geom.ts) and a column for
//          every field of the layer, named as the layer names it
//   r      an R*Tree of the features' bounding boxes, in degrees
//   meta   the layer as the service describes it, and how the copy went
//
// A copy is built in <name>.build.sqlite, which can be stopped and picked up
// again, and moved to <name>.sqlite when it is whole. A finished file is never
// written to again: a refresh builds a new one beside it and replaces it in
// one rename, so a drawing reads either all of the old copy or all of the new.

import type { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Box } from './geom.js';
import type { FieldDef } from './where.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MIRROR_DIR = process.env.MIRROR_DIR?.trim() || join(ROOT, 'out', '.mirror');
const LAYERS_DIR = join(MIRROR_DIR, 'layers');
/** Overture's building footprints, as src/py/overture_copy.py keeps them. */
export const OVERTURE_DIR = join(MIRROR_DIR, 'overture');

export interface LayerMeta {
  url: string;
  name: string;
  geometryType: string | null;
  oidField: string;
  maxRecordCount: number;
  fields: FieldDef[];
  /** Whether the service compares text without regard to case; null when it could not be found out. */
  ci: boolean | null;
  /** Features in the copy, and what the service said it had when the copy started. */
  count: number;
  liveCount: number;
  startedAt: number;
  completedAt: number | null;
  /** The last object id written: where a stopped copy picks up. */
  lastOid: number;
  /** Set when only this box (degrees) was copied: the copy answers nothing outside it. */
  region: Box | null;
  /** The service's own last-edit time, where it publishes one. */
  sourceEdit: number | null;
  /**
   * How the service spells each field in a feature's attributes, by the field's
   * name in lower case: not always as its field list spells it, and a drawing
   * reads the attributes.
   */
  keys?: Record<string, string>;
  /**
   * Features the service could not send whole, kept with their line let go by
   * `offset` degrees (src/mirror/harvest.ts): the last few hundred of them.
   */
  coarse?: { oid: number; offset: number }[];
}

/** One spelling for a layer however it was written: no query string, no trailing slash, the host in lower case. */
export function layerKey(url: string): string {
  const u = new URL(url);
  return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`;
}

export function layerFile(url: string, building = false): string {
  const key = layerKey(url);
  const u = new URL(key);
  const slug = `${u.host}${u.pathname}`.replace(/\/(arcgis|server)\/rest\/services\//i, '/').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 110);
  const hash = createHash('sha1').update(key).digest('hex').slice(0, 8);
  return join(LAYERS_DIR, `${slug}-${hash}${building ? '.build' : ''}.sqlite`);
}

// node:sqlite is loaded on first use and not at import: every drawing imports
// this file through src/lib/arcgis.ts, and a Node without the module (or a
// SQLite built without R*Tree) must cost the copies, not the app.
type Sqlite = typeof import('node:sqlite');
let sqlite: Sqlite | null | undefined;

/** The SQLite this Node carries, or null when it has none that can hold a copy. */
export function sqliteHere(): Sqlite | null {
  if (sqlite === undefined) {
    try {
      const m = createRequire(import.meta.url)('node:sqlite') as Sqlite;
      const db = new m.DatabaseSync(':memory:');
      try { db.exec('CREATE VIRTUAL TABLE t USING rtree(id, minx, maxx, miny, maxy)'); } finally { db.close(); }
      sqlite = m;
    } catch { sqlite = null; }
  }
  return sqlite;
}

function openDb(file: string, readOnly = false): DatabaseSync {
  const m = sqliteHere();
  if (!m) throw new Error('this Node has no SQLite that can hold a copy');
  return new m.DatabaseSync(file, readOnly ? { readOnly: true } : {});
}

const BUILD_KEEP_MS = 5 * 86_400_000;

/** Throw away a build that is under way (and cannot be trusted, or is not wanted). */
export function discardBuild(url: string): void {
  const file = layerFile(url, true);
  for (const ext of ['', '-wal', '-shm']) rmSync(file + ext, { force: true });
}

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

function affinity(type: string): string {
  if (/OID|Integer|Date/i.test(type)) return 'INTEGER';
  if (/Single|Double/i.test(type)) return 'REAL';
  return 'TEXT';
}

/** The fields a copy keeps: every one but the geometry, which has its own column. */
export function keptFields(fields: FieldDef[]): FieldDef[] {
  const kept = fields.filter((f) => !/Geometry|Raster|Blob/i.test(f.type));
  const seen = new Set<string>();
  for (const f of kept) {
    const k = f.name.toLowerCase();
    if (seen.has(k) || k === '_oid' || k === '_geom') throw new Error(`two fields named ${f.name}`);
    seen.add(k);
  }
  return kept;
}

export interface BuildDb {
  db: DatabaseSync;
  meta: LayerMeta;
  insert(oid: number, geom: { blob: Uint8Array; box: Box } | null, values: unknown[]): void;
  saveMeta(): void;
  /** Close the build and put it in the finished copy's place. */
  finish(indexFields: string[]): void;
  close(): void;
}

function readMeta(db: DatabaseSync): LayerMeta | null {
  try {
    const row = db.prepare("SELECT v FROM meta WHERE k = 'layer'").get() as { v: string } | undefined;
    return row ? JSON.parse(row.v) : null;
  } catch { return null; }
}

/**
 * The build file for a layer: the one already under way when it is for the
 * same fields and region, a new one otherwise.
 */
export function openBuild(fresh: LayerMeta): BuildDb {
  mkdirSync(LAYERS_DIR, { recursive: true });
  const file = layerFile(fresh.url, true);
  const fields = keptFields(fresh.fields);
  let db: DatabaseSync | null = null;
  let meta: LayerMeta | null = null;
  if (existsSync(file)) {
    try {
      db = openDb(file);
      meta = readMeta(db);
      const same = meta && JSON.stringify(meta.fields) === JSON.stringify(fresh.fields)
        && JSON.stringify(meta.region) === JSON.stringify(fresh.region) && meta.oidField === fresh.oidField;
      // A build left lying for days is no longer one picture of the layer.
      const recent = meta && Date.now() - meta.startedAt < BUILD_KEEP_MS;
      if (!same || !recent) { db.close(); db = null; meta = null; }
    } catch { try { db?.close(); } catch { /* already closed */ } db = null; meta = null; }
    if (!db) for (const ext of ['', '-wal', '-shm']) rmSync(file + ext, { force: true });
  }
  if (!db) {
    db = openDb(file);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    db.exec(`CREATE TABLE f (_oid INTEGER PRIMARY KEY, _geom BLOB, ${fields.map((f) => `${q(f.name)} ${affinity(f.type)}`).join(', ')});
             CREATE VIRTUAL TABLE r USING rtree(id, minx, maxx, miny, maxy);
             CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);`);
    meta = { ...fresh, count: 0, lastOid: 0, completedAt: null };
    db.prepare("INSERT INTO meta (k, v) VALUES ('layer', ?)").run(JSON.stringify(meta));
  } else {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  }
  const handle = db;
  const m = meta!;
  const ins = handle.prepare(`INSERT OR REPLACE INTO f (_oid, _geom, ${fields.map((f) => q(f.name)).join(', ')}) VALUES (?, ?, ${fields.map(() => '?').join(', ')})`);
  const insR = handle.prepare('INSERT OR REPLACE INTO r (id, minx, maxx, miny, maxy) VALUES (?, ?, ?, ?, ?)');
  const save = handle.prepare("UPDATE meta SET v = ? WHERE k = 'layer'");
  return {
    db: handle, meta: m,
    insert(oid, geom, values) {
      ins.run(oid, geom ? geom.blob : null, ...(values as any[]));
      if (geom) insR.run(oid, geom.box.minx, geom.box.maxx, geom.box.miny, geom.box.maxy);
    },
    saveMeta() { save.run(JSON.stringify(m)); },
    finish(indexFields) {
      const names = new Map(fields.map((f) => [f.name.toLowerCase(), f.name]));
      let n = 0;
      for (const want of new Set(indexFields.map((s) => s.toLowerCase()))) {
        const name = names.get(want);
        if (!name || name.toLowerCase() === m.oidField.toLowerCase()) continue;
        // In the collation the comparisons will use, so `=` and a LIKE 'prefix%' can both walk it.
        handle.exec(`CREATE INDEX IF NOT EXISTS ix_${n++} ON f (${q(name)}${m.ci ? ' COLLATE NOCASE' : ''})`);
      }
      m.count = Number((handle.prepare('SELECT COUNT(*) AS n FROM f').get() as { n: number }).n);
      m.completedAt = Date.now();
      save.run(JSON.stringify(m));
      handle.exec('ANALYZE; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
      handle.close();
      const done = layerFile(m.url);
      renameSync(file, done);
      for (const ext of ['-wal', '-shm']) rmSync(file + ext, { force: true });
    },
    close() { try { handle.close(); } catch { /* already closed */ } },
  };
}

export interface ReadDb { db: DatabaseSync; meta: LayerMeta; fields: FieldDef[]; mtimeMs: number }

const open = new Map<string, ReadDb | null>();
const looked = new Map<string, number>();

/** The finished copy of a layer, opened for reading, or null when there is none. */
export function openCopy(url: string): ReadDb | null {
  const file = layerFile(url);
  // A refresh replaces the file; look again now and then for a newer one (and for a first one).
  const now = Date.now();
  const had = open.get(file);
  // One that is open is good for a minute; one that was not there is looked for each time, which costs a stat.
  if (had && now - (looked.get(file) ?? 0) < 60_000) return had;
  looked.set(file, now);
  let mtimeMs = 0;
  try { mtimeMs = statSync(file).mtimeMs; } catch { open.set(file, null); return null; }
  if (had && had.mtimeMs === mtimeMs) return had;
  try { had?.db.close(); } catch { /* already closed */ }
  try {
    const db = openDb(file, true);
    const meta = readMeta(db);
    if (!meta || !meta.completedAt) { db.close(); open.set(file, null); return null; }
    // LIKE follows the service: SQLite's ignores case unless told otherwise.
    db.exec(`PRAGMA case_sensitive_like = ${meta.ci ? 'OFF' : 'ON'}`);
    const copy: ReadDb = { db, meta, fields: keptFields(meta.fields), mtimeMs };
    open.set(file, copy);
    return copy;
  } catch { open.set(file, null); return null; }
}

/** Close every copy held open, so the next question looks at the files afresh. */
export function forgetCopies(): void {
  for (const c of open.values()) { try { c?.db.close(); } catch { /* already closed */ } }
  open.clear();
  looked.clear();
}

/** The finished copy's own account of itself, without keeping it open. */
export function copyMeta(url: string): LayerMeta | null {
  const file = layerFile(url);
  if (!existsSync(file)) return null;
  try {
    const db = openDb(file, true);
    try { return readMeta(db); } finally { db.close(); }
  } catch { return null; }
}

/** Every finished copy on disk, as each says of itself: the layer, its count, when it was completed. */
export function listCopies(): LayerMeta[] {
  let names: string[];
  try { names = readdirSync(LAYERS_DIR); } catch { return []; }
  const out: LayerMeta[] = [];
  for (const name of names) {
    if (!name.endsWith('.sqlite') || name.endsWith('.build.sqlite')) continue;
    try {
      const db = openDb(join(LAYERS_DIR, name), true);
      try { const m = readMeta(db); if (m?.completedAt) out.push(m); } finally { db.close(); }
    } catch { /* a file being swapped in, or not a copy */ }
  }
  return out;
}

/** How far a stopped build got, for the status page. */
export function buildProgress(url: string): { count: number; liveCount: number; name: string } | null {
  const file = layerFile(url, true);
  if (!existsSync(file)) return null;
  try {
    const db = openDb(file, true);
    try {
      const m = readMeta(db);
      return m ? { count: m.count, liveCount: m.liveCount, name: m.name } : null;
    } finally { db.close(); }
  } catch { return null; }
}

export function fileSize(url: string): number {
  let n = 0;
  for (const f of [layerFile(url), layerFile(url, true)]) {
    for (const ext of ['', '-wal']) { try { n += statSync(f + ext).size; } catch { /* not there */ } }
  }
  return n;
}
