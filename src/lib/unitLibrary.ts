// An office's unit library: its apartment types as it draws them, read from its own unit type sheets by
// scripts/unit_library/import_units.py, for the feasibility deck to plan a typical floor with (Z. 2026-12, of the floors
// drawn as coloured slots: "are you able to create units inside using this library?").
//
// A unit is one type in metres, as its sheet draws it: x along the corridor it is entered from, y from the corridor
// to its facade. Its module (w, d) is the grid it is set out on, party wall to party wall and corridor wall to
// facade; its box is what its linework reaches, which a balcony may carry past the module. Its aspect says where it
// can stand: `single` between two neighbours, `corner` with a side open as well as its facade, `through` with the
// corridor side open too.
//
// The library is read from library/units.json (committed, so GitHub's samples and the server's image have it: Z.
// 2026-12, "i need the plans to be working now. it doesnt matter the github is public"), or from the file UNIT_LIBRARY
// names; UNIT_LIBRARY=0 plans without one. Where there is none the deck draws its floors
// as it did, each apartment a slot in the colour of its bedrooms.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type LibraryBeds = 'studio' | 'one' | 'two' | 'three' | 'four';
export interface LibraryUnit {
  /** The type's number on its sheet. */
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
  /** An adaptable type: one drawn with its adaptable layout. A typical floor is planned without it. */
  adaptable?: boolean;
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

/** How far a library unit may be pressed or drawn out to fit a plate, either way: a type flexes a tenth, no more. */
export const UNIT_FIT = { press: 0.9, draw: 1.1 };
/** How far a type is pressed or drawn out where a place on a floor has no other: further than a type flexes, and said so. */
export const UNIT_FORCE = { press: 0.78, draw: 1.3 };
/** How far short of a corridor's far side a corner type drawn round the corridor's end may stand, drawn out as far as a type flexes, metres. */
export const UNIT_SHORT_M = 0.3;

/**
 * The type a row of a given depth takes for a kind of apartment: one that stands between two neighbours (or, asked
 * for a row's free end, a corner type: one open on one side as well as its facade), the one whose reach fits the
 * depth best: the least it is drawn out and the least of the depth left over, a type that has to be pressed counted
 * three times over. None where no type of the kind fits within what a type may be pressed. The adaptable types
 * are left out (Z. 2026-12, of a floor planned with them: "dont use these adaptable units there"): they are a
 * scheme's few, placed by its design, not its typical apartment. `only` keeps the search to the types it passes;
 * `short` is how far short of the depth a type may stand, drawn out as far as it may be (any distance where not given).
 */
export function unitFor(lib: UnitLibrary, beds: LibraryBeds, depth: number, at: { aspect?: 'single' | 'corner'; fit?: { press: number; draw: number }; only?: (u: LibraryUnit) => boolean; short?: number } = {}): { unit: LibraryUnit; sy: number } | null {
  const aspect = at.aspect ?? 'single', fit = at.fit ?? UNIT_FIT;
  let best: { unit: LibraryUnit; sy: number; cost: number } | null = null;
  for (const unit of lib.units) {
    if (unit.beds !== beds || unit.aspect !== aspect || unit.adaptable || (at.only && !at.only(unit))) continue;
    // (a corner type open on both its sides is the whole end of a narrow bar, not the end of a row)
    if (aspect === 'corner' && (unit.open ?? []).length !== 1) continue;
    const reach = unitReach(unit);
    if (reach * fit.press > depth + 1e-6) continue;
    const sy = Math.min(fit.draw, depth / reach);
    if (at.short !== undefined && depth - reach * sy > at.short + 1e-6) continue;
    const cost = reach <= depth ? ((depth - reach * sy) / depth) * 3 + (sy - 1) : (reach / depth - 1) * 3;
    if (!best || cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) <= 1e-9 && unit.id < best.unit.id)) best = { unit, sy, cost };
  }
  return best && { unit: best.unit, sy: best.sy };
}
