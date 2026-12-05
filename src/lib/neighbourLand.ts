// The land round a site, as a feasibility study reads it: each property near it with what a buyer asks first.
// Who holds it (a single title, a strata scheme, council or State land), how many dwellings stand on it (the
// register's unit addresses: a strata scheme's lots, or flats in one ownership), whether the capacity study gives it
// development potential and why not, and what the land is worth: the Valuer General's latest land value (the land
// alone, no building) and the last sale on the register, where there is one. None of it is a valuation or a title
// search; the sheets say so.

import type { CapacityKind, CapacityResult } from './capacity.js';
import { lowReason } from './capacity.js';
import { lonLatToMercator, mercatorScaleFactor } from './geo.js';

/** How far from the site the land is read, metres: what a path's plan takes in round it. */
export const LAND_REACH_M = 130;

export interface LandParcel {
  propid: number;
  /** The address without a unit, as the register writes it. */
  address: string;
  /** lon/lat rings of the property. */
  rings: number[][][];
  areaSqm: number;
  kind: CapacityKind;
  strata: boolean;
  /** The dwellings (or shops) on it: a strata scheme's lots, the flats on a single title, or one. */
  units: number;
  /** The owners to deal with: a strata scheme's lots, else one. */
  owners: number;
  mark: 'tick' | 'cross';
  mature: boolean;
  /** Why its potential is low, where it is. */
  reason?: string;
  heritageItem?: string;
  isSite: boolean;
  /** How far its nearest corner is from the site's, metres; 0 for the site and a property that touches it. */
  distanceM: number;
  /** The Valuer General's latest land value: the land alone. */
  landValue?: { value: number; year: number };
  /** The last whole-property sale on the register (a strata scheme: none; its lots sell one by one). */
  lastSale?: { price: number; date: string };
  /** A strata scheme's lots sold in the register's window: how many, and their median price. */
  unitSales?: { count: number; median: number };
}

export interface LandSale { price: number; date: string; strata: boolean; lon: number; lat: number; properties?: number }

const inRing = (x: number, y: number, rg: number[][]) => {
  let inside = false;
  for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
    const [xi, yi] = rg[i], [xj, yj] = rg[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inRings = (x: number, y: number, rings: number[][][]) => rings.filter((rg) => inRing(x, y, rg)).length % 2 === 1;

/**
 * The properties within `reachM` of the site, nearest first, each with its units, its owners, its potential, its land
 * value (by the register's property id) and its sales (those whose point falls on it).
 */
export function landParcels(capacity: CapacityResult, siteRings: number[][][], reachM: number,
  values: Map<number, { value: number; year: number }> = new Map(), sales: LandSale[] = []): LandParcel[] {
  const sitePts = siteRings.flat().map(([lon, lat]) => lonLatToMercator({ lon, lat }));
  if (!sitePts.length) return [];
  const k = mercatorScaleFactor(siteRings[0][0][1]);
  const dist = (ringsM: number[][][]) => {
    let d = Infinity;
    for (const rg of ringsM) for (const [x, y] of rg) for (const q of sitePts) d = Math.min(d, Math.hypot(x - q.x, y - q.y) / k);
    return d;
  };
  const out: LandParcel[] = [];
  for (const p of capacity.properties) {
    const d = p.isSite ? 0 : dist(p.ringsM);
    if (d > reachM) continue;
    const on = sales.filter((sl) => inRings(sl.lon, sl.lat, p.rings) && sl.price > 0);
    const whole = on.filter((sl) => !sl.strata && (sl.properties ?? 1) <= 1).sort((a, b) => b.date.localeCompare(a.date))[0];
    const lots = on.filter((sl) => sl.strata).map((sl) => sl.price).sort((a, b) => a - b);
    const units = Math.max(1, p.strata ? p.units : p.flats || 1);
    const v = values.get(p.propid);
    const reason = lowReason(p, capacity.options);
    out.push({
      propid: p.propid, address: p.base, rings: p.rings, areaSqm: Math.round(p.areaM2), kind: p.kind, strata: p.strata, units, owners: p.strata ? Math.max(1, p.units) : 1,
      mark: p.mark === 'cross' ? 'cross' : 'tick', mature: p.mature, ...(reason ? { reason } : {}), ...(p.heritageItem ? { heritageItem: p.heritageItem } : {}), isSite: p.isSite, distanceM: Math.round(d < 1.5 ? 0 : d),
      ...(v ? { landValue: { value: v.value, year: v.year } } : {}),
      ...(whole && !p.strata ? { lastSale: { price: whole.price, date: whole.date } } : {}),
      ...(p.strata && lots.length ? { unitSales: { count: lots.length, median: lots[Math.floor(lots.length / 2)] } } : {}),
    });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}
