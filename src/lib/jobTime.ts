/**
 * How long a drawing takes, for the time left that GENERATE shows (Sami 2026-12-18: "when we generate outputs, it
 * would be good to see time estimate").
 *
 * Nothing inside the pipeline knows its own fraction, so the estimate is what drawings of the same kind took here
 * lately: the median of the last few finished ones, which one slow outlier (a portal timing out) does not drag.
 * Until the server has drawn enough of a kind, a rough default stands in.
 */

import type { SheetKind } from '../render/template.js';

/** Seconds a drawing of each kind takes before the server has timed any. */
export const DEFAULT_SECONDS: Record<SheetKind, number> = {
  context: 90,
  site: 120,
  summary: 60,
  feasibility: 240,
  slides: 300,
};

/** Finished drawings the median is taken over, newest first. */
const RECENT = 15;
/** Fewer timed than this and the default still stands. */
const ENOUGH = 3;

export interface Timed {
  sheet: SheetKind;
  status: string;
  startedAt?: number;
  finishedAt?: number;
}

/** Seconds a drawing of `sheet` is expected to take, from the finished drawings in `jobs`. */
export function typicalSeconds(sheet: SheetKind, jobs: Iterable<Timed>): number {
  const took = [...jobs]
    .filter((j) => j.sheet === sheet && j.status === 'done' && j.startedAt && j.finishedAt && j.finishedAt > j.startedAt)
    .sort((a, b) => b.finishedAt! - a.finishedAt!)
    .slice(0, RECENT)
    .map((j) => (j.finishedAt! - j.startedAt!) / 1000)
    .sort((a, b) => a - b);
  if (took.length < ENOUGH) return DEFAULT_SECONDS[sheet];
  const mid = took.length >> 1;
  const median = took.length % 2 ? took[mid] : (took[mid - 1] + took[mid]) / 2;
  return Math.max(10, Math.round(median));
}
