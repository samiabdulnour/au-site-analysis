// The last good answer to each request, kept to stand in when the source is
// down.
//
// Every validated answer a pipeline run gets from a portal is written here,
// keyed by the request itself (its URL and body), and kept whatever its age:
// a repeat address during a portal's maintenance then draws from the answers
// its last drawing got, each layer labelled with the date its answer was kept
// (src/lib/provenance.ts). Kept means the file's modification time; its access
// time is set on each use, so when the store passes its size cap the answers
// used least recently go first. The cap is CACHE_GB; unless set, 4 GB or a
// tenth of the volume, whichever is less (the old server's disk is mostly its
// Overpass database). And nothing is written while the volume has less than
// CACHE_FLOOR_GB free (2 unless set): a copy is never worth filling the disk.
//
// Only answers got inside a pipeline run are kept, and only there are they
// served: a test's stand-in answer, given outside a run, must never become a
// portal's "last answer" for a real drawing. The caller validates before
// keeping (src/lib/validate.ts): a maintenance page kept here would be served
// for ever.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, statfsSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cacheRoot, writeFileAtomic } from './cache.js';

const dir = () => join(cacheRoot(), 'last-answer');
const fileOf = (key: string) => join(dir(), key.slice(0, 2), key);

/** The store's key for a request: sha1 of its URL and, for a post, its body. */
export function answerKey(url: string, body?: string | null): string {
  return createHash('sha1').update(url).update('\n').update(body ?? '').digest('hex');
}

const GB = 1024 ** 3;
const setting = (name: string): number | null => {
  const v = Number(process.env[name]);
  return process.env[name]?.trim() && Number.isFinite(v) && v >= 0 ? v : null;
};

/** The size and free space of the volume the store is on (the nearest folder that exists), or null when it cannot be told. */
export function volume(): { size: number; free: number } | null {
  for (let d = dir(), i = 0; i < 64; d = dirname(d), i++) {
    try { const s = statfsSync(d); return { size: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { /* not there yet: its parent */ }
    if (dirname(d) === d) break;
  }
  return null;
}

/** The size cap in bytes: CACHE_GB gigabytes; unless set, 4 or a tenth of the volume, whichever is less. */
export function capBytes(): number {
  const gb = setting('CACHE_GB');
  if (gb) return gb * GB;
  const v = volume();
  return Math.min(4 * GB, v ? v.size / 10 : 4 * GB);
}

/** The free space below which nothing is written: CACHE_FLOOR_GB gigabytes, 2 unless set. */
export function floorBytes(): number {
  return (setting('CACHE_FLOOR_GB') ?? 2) * GB;
}

let writtenSinceScan = 0;

/** Keeps a validated answer for `key`, replacing the one before. Never throws: the store is optional. */
export function keepAnswer(key: string, value: string | Uint8Array): void {
  try {
    const size = typeof value === 'string' ? Buffer.byteLength(value) : value.byteLength;
    const v = volume();
    if (v && v.free - size < floorBytes()) return;       // the disk is nearly full: the answer goes unkept
    const file = fileOf(key);
    mkdirSync(join(dir(), key.slice(0, 2)), { recursive: true });
    writeFileAtomic(file, value);
    writtenSinceScan += size;
    maybeEvict();
  } catch { /* an unwritable volume is a store with nothing in it */ }
}

/** The last answer kept for `key`, at any age, with when it was kept; null when there is none. */
export function lastAnswer(key: string): { value: Buffer; keptAt: Date } | null {
  try {
    const file = fileOf(key);
    const st = statSync(file);
    const value = readFileSync(file);
    try { utimesSync(file, new Date(), st.mtime); } catch { /* used, but read-only: it just ages out sooner */ }
    return { value, keptAt: st.mtime };
  } catch { return null; }
}

/** The same, as text. */
export function lastAnswerText(key: string): { value: string; keptAt: Date } | null {
  const a = lastAnswer(key);
  return a ? { value: a.value.toString('utf8'), keptAt: a.keptAt } : null;
}

// ---- keeping it under its cap -------------------------------------------------------------

const MARK = () => join(dir(), '.scanned');
const SCAN_EVERY_MS = 10 * 60_000;

/**
 * Looks at the store's size now and then, not on every write: every job is a
 * process of its own, so a shared mark says when anyone last looked, and a
 * process that has itself written a twentieth of the cap looks again.
 */
function maybeEvict(): void {
  let due = writtenSinceScan > capBytes() / 20;
  if (!due) {
    try { due = Date.now() - statSync(MARK()).mtimeMs > SCAN_EVERY_MS; } catch { due = true; }
  }
  if (due) evict();
}

/** Brings the store under `cap` (to nine tenths of it), the least recently used answers first. */
export function evict(cap = capBytes()): { files: number; bytes: number; removed: number } {
  writtenSinceScan = 0;
  try { writeFileSync(MARK(), ''); } catch { /* still scan */ }
  const files: { path: string; size: number; used: number }[] = [];
  let bytes = 0;
  try {
    for (const sub of readdirSync(dir())) {
      if (sub.startsWith('.')) continue;
      let names: string[];
      try { names = readdirSync(join(dir(), sub)); } catch { continue; }
      for (const name of names) {
        if (name.endsWith('.tmp')) continue;
        const path = join(dir(), sub, name);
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
