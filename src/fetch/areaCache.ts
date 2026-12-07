// The aerial photographs a drawing got, kept by the window they cover.
//
// The aerial is the heaviest thing a sheet asks for (up to 20 MB a tile) and
// SIX Maps goes down for maintenance like the rest, so each tile a pipeline
// run gets is kept here, keyed by the window and size it was asked for, and
// stands in when the export does not answer: a repeat site, or its
// neighbour's sheet over the same window, is drawn from the photograph its
// last drawing got, labelled as an area copy with the date it was kept.
//
// The store has its own cap, IMAGERY_CACHE_GB (8 unless set), apart from the
// last-answer store's CACHE_GB, so a few hundred aerials cannot push every
// portal's last answers out. The least recently used tiles go first. Nothing
// is written while the volume is short of CACHE_FLOOR_GB, nor anything that
// is not a whole picture: a maintenance page kept here would be drawn for
// ever. Kept and served only inside a pipeline run, where it can be labelled.
//
// Every job is a process of its own, and one job keeps a few tiles, so what
// says when to look at the store's size is on disk, shared by all of them: a
// mark in the store's folder holding when it was last looked at and how much
// has been written since. Any process that takes the tally past a twentieth
// of the cap, or finds the last look older than ten minutes, looks again; the
// store never runs more than about a twentieth over its cap.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { cacheRoot, writeFileAtomic } from '../lib/cache.js';
import { floorBytes, volume } from '../lib/lastAnswer.js';
import { inRun } from '../lib/provenance.js';
import { checkImage, type ImageKind } from '../lib/validate.js';

const GB = 1024 ** 3;
const dir = (folder: string) => join(cacheRoot(), folder);
const fileOf = (folder: string, key: string) => join(dir(folder), key.slice(0, 2), key);

/** The store's key for a window: sha1 of the service, window, size and format, as one string. */
export function areaKey(...parts: (string | number)[]): string {
  return createHash('sha1').update(parts.join('|')).digest('hex');
}

/** The aerial store's cap in bytes: IMAGERY_CACHE_GB gigabytes, 8 unless set. */
export function imageryCapBytes(): number {
  const v = Number(process.env.IMAGERY_CACHE_GB);
  return (process.env.IMAGERY_CACHE_GB?.trim() && Number.isFinite(v) && v > 0 ? v : 8) * GB;
}

export interface AreaStore {
  folder: string;
  cap: () => number;
  kinds: ImageKind[];
  minBytes: number;
}

/** NSW Imagery's tiles, JPEG for the sheets and PNG for the vegetation reading. */
export const IMAGERY: AreaStore = { folder: 'imagery', cap: imageryCapBytes, kinds: ['jpeg', 'png'], minBytes: 1000 };

/** Keeps a whole picture for `key`, inside a run only. Never throws: the store is optional. */
export function keepArea(store: AreaStore, key: string, bytes: Uint8Array): boolean {
  if (!inRun() || checkImage(bytes, { kinds: store.kinds, minBytes: store.minBytes })) return false;
  try {
    const v = volume();
    if (v && v.free - bytes.byteLength < floorBytes()) return false;
    mkdirSync(join(dir(store.folder), key.slice(0, 2)), { recursive: true });
    writeFileAtomic(fileOf(store.folder, key), bytes);
    if (tally(store, bytes.byteLength)) evictArea(store);
    return true;
  } catch { return false; }
}

// ---- when to look at the store's size ---------------------------------------------------------

const MARK = (store: AreaStore) => join(dir(store.folder), '.scanned');
const SCAN_EVERY_MS = 10 * 60_000;

/** The shared mark: when the store was last looked at, and the bytes written since; null when there is none. */
function readMark(store: AreaStore): { scannedAt: number; since: number } | null {
  try {
    const [at, since] = readFileSync(MARK(store), 'utf8').trim().split(/\s+/).map(Number);
    return Number.isFinite(at) && Number.isFinite(since) ? { scannedAt: at, since } : null;
  } catch { return null; }
}

function writeMark(store: AreaStore, scannedAt: number, since: number): void {
  try { writeFileAtomic(MARK(store), `${scannedAt} ${since}\n`); } catch { /* still kept: looked at by the next to write */ }
}

/**
 * Adds `bytes` to the shared tally and says whether the store is due a look:
 * never looked at, last looked at ten minutes ago, or a twentieth of the cap
 * written since. Two jobs adding at once may lose one's bytes from the tally;
 * that only puts the next look off by a tile, and the ten minutes still hold.
 */
function tally(store: AreaStore, bytes: number): boolean {
  const mark = readMark(store);
  if (!mark) return true;
  const since = mark.since + bytes;
  if (since > store.cap() / 20 || Date.now() - mark.scannedAt > SCAN_EVERY_MS) return true;
  writeMark(store, mark.scannedAt, since);
  return false;
}

/** The picture kept for `key` with when it was kept, inside a run, if it is still a whole picture; else null. */
export function areaCopy(store: AreaStore, key: string): { value: Uint8Array; keptAt: Date } | null {
  if (!inRun()) return null;
  try {
    const file = fileOf(store.folder, key);
    const st = statSync(file);
    const value = new Uint8Array(readFileSync(file));
    if (checkImage(value, { kinds: store.kinds, minBytes: store.minBytes })) return null;
    try { utimesSync(file, new Date(), st.mtime); } catch { /* read-only: it just ages out sooner */ }
    return { value, keptAt: st.mtime };
  } catch { return null; }
}

/** Brings the store under its cap (to nine tenths of it), the least recently used pictures first. */
export function evictArea(store: AreaStore, cap = store.cap()): { files: number; bytes: number; removed: number } {
  writeMark(store, Date.now(), 0);
  const files: { path: string; size: number; used: number }[] = [];
  let bytes = 0;
  try {
    for (const sub of readdirSync(dir(store.folder))) {
      if (sub.startsWith('.')) continue;
      let names: string[];
      try { names = readdirSync(join(dir(store.folder), sub)); } catch { continue; }
      for (const name of names) {
        if (name.endsWith('.tmp')) continue;
        const path = join(dir(store.folder), sub, name);
        try { const st = statSync(path); files.push({ path, size: st.size, used: st.atimeMs }); bytes += st.size; } catch { /* gone meanwhile */ }
      }
    }
  } catch { return { files: 0, bytes: 0, removed: 0 }; }
  let removed = 0;
  if (bytes > cap) {
    files.sort((a, b) => a.used - b.used);
    for (const f of files) {
      if (bytes <= cap * 0.9) break;
      try { unlinkSync(f.path); bytes -= f.size; removed++; } catch { /* another process took it */ }
    }
  }
  return { files: files.length - removed, bytes, removed };
}
