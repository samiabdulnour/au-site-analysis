// An office's unit library: its apartment types as it draws them, read from its own unit type sheets by
// scripts/unit_library/import_units.py, for the yield deck to plan a typical floor with (Z. 2026-12, of the floors
// drawn as coloured slots: "are you able to create units inside using this library?").
//
// A unit is one type in metres, as its sheet draws it: x along the corridor it is entered from, y from the corridor
// to its facade. Its module (w, d) is the grid it is set out on, party wall to party wall and corridor wall to
// facade; its box is what its linework reaches, which a balcony may carry past the module. Its aspect says where it
// can stand: `single` between two neighbours, `corner` with a side open as well as its facade, `through` with the
// corridor side open too.
//
// The library is the office's work, not this repository's: it is read from library/units.json (ignored by git), or
// from the file UNIT_LIBRARY names; UNIT_LIBRARY=0 plans without one. Where there is none the deck draws its floors
// as it did, each apartment a slot in the colour of its bedrooms.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type LibraryBeds = 'studio' | 'one' | 'two' | 'three' | 'four';
export interface LibraryUnit {
  /** The type's number on its sheet, e.g. UT2.2A. */
  id: string;
  beds: LibraryBeds;
  /** Its interior and external areas as its sheet states them, m². */
  inner: number;
  outer: number;
  /** Its module: along the corridor, and from the corridor to the facade, metres. */
  w: number;
  d: number;
  /** What its linework reaches: [x0, y0, x1, y1] in the module's metres. */
  box: [number, number, number, number];
  aspect: 'single' | 'corner' | 'through';
  /** A corner unit's open side or sides. */
  open?: ('left' | 'right')[];
  /** SVG paths in the module's metres: its walls (to fill), its doors and windows, its fixtures and joinery, its loose furniture (to stroke). */
  walls: string;
  lines: string;
  fit: string;
  fur: string;
}
export interface UnitLibrary { source: string; units: LibraryUnit[] }

/** The file a library is read from where UNIT_LIBRARY names none, from the working directory. */
export const UNIT_LIBRARY_FILE = 'library/units.json';

let read: { key: string; lib: UnitLibrary | null } | undefined;
/** The unit library, or null where there is none (or UNIT_LIBRARY=0 says to plan without it). */
export function unitLibrary(): UnitLibrary | null {
  const named = process.env.UNIT_LIBRARY;
  const key = named ?? '';
  if (read && read.key === key) return read.lib;
  let lib: UnitLibrary | null = null;
  if (named !== '0' && named !== 'off') {
    const path = resolve(named || UNIT_LIBRARY_FILE);
    if (existsSync(path)) {
      try {
        const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<UnitLibrary>;
        // (a unit is drawn into the page as it is read: its number and its paths are held to what a number and a path are)
        const drawn = (d: unknown): d is string => typeof d === 'string' && /^[MLCZ0-9 ,.\-]*$/.test(d);
        const units = (raw.units ?? []).filter((u): u is LibraryUnit => !!u && typeof u.id === 'string' && /^[\w.\- ]{1,24}$/.test(u.id) && u.w > 0 && u.d > 0
          && Array.isArray(u.box) && u.box.length === 4 && u.box.every((v) => Number.isFinite(v)) && drawn(u.walls) && drawn(u.lines) && drawn(u.fit) && drawn(u.fur));
        if (units.length) lib = { source: String(raw.source ?? ''), units };
      } catch { lib = null; }
    }
  }
  read = { key, lib };
  return lib;
}

/** How far a unit reaches from the corridor wall it is entered through: its module, or its balcony past it. */
export const unitReach = (u: LibraryUnit): number => Math.max(u.d, u.box[3]);

/** How far a library unit may be pressed or drawn out to fit a plate, either way: a type flexes a little, no more. */
export const UNIT_FIT = { press: 0.9, draw: 1.06 };

/**
 * The type a row of a given depth takes for a kind of apartment: one that stands between two neighbours, the one
 * whose reach fits the depth best: the least of the depth left over, a type that has to be pressed counted three
 * times over. None where no type of the kind fits within what a type may be pressed.
 */
export function unitFor(lib: UnitLibrary, beds: LibraryBeds, depth: number): { unit: LibraryUnit; sy: number } | null {
  let best: { unit: LibraryUnit; sy: number; cost: number } | null = null;
  for (const unit of lib.units) {
    if (unit.beds !== beds || unit.aspect !== 'single') continue;
    const reach = unitReach(unit);
    if (reach * UNIT_FIT.press > depth + 1e-6) continue;
    const sy = Math.min(UNIT_FIT.draw, depth / reach);
    const cost = reach <= depth ? (depth - reach * sy) / depth : (reach / depth - 1) * 3;
    if (!best || cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) <= 1e-9 && unit.id < best.unit.id)) best = { unit, sy, cost };
  }
  return best && { unit: best.unit, sy: best.sy };
}
