// How often each layer is fetched again, and when. Apart from the copier
// (src/mirror/daemon.ts) the gate reads this too: how old a copy may be
// before a drawing stops trusting it follows from how often it is refreshed.

const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

/** Days a copy of this layer is good for before it is fetched again. */
export function refreshDays(url: string): number {
  // The planning layers change with every amendment gazetted, and an out-of-date zone is the costly one.
  if (/mapprod\d*\.environment\.nsw\.gov\.au/i.test(url)) return num(process.env.MIRROR_REFRESH_PLANNING_DAYS, 7);
  // The ground does not move: the contours are the largest layer there is and the one least in need of fetching.
  if (/Elevation_and_Depth/i.test(url)) return num(process.env.MIRROR_REFRESH_TERRAIN_DAYS, 180);
  // The sales register takes new sales every week, and a sheet lists the latest ones.
  if (/\/Valuation\/MapServer\/[0-3]$/i.test(url)) return num(process.env.MIRROR_REFRESH_SALES_DAYS, 7);
  // The 2021 statistical regions are an edition: they do not change until the next one.
  if (/geo\.abs\.gov\.au\/.*ASGS\d{4}/i.test(url)) return 180;
  return num(process.env.MIRROR_REFRESH_DAYS, 30);
}

/**
 * Days after which a copy is too old to draw from (MIRROR=read): twice its
 * refresh interval, so one missed refresh is forgiven and a copier that has
 * stopped is not, and never under MIRROR_MAX_AGE_DAYS (default 60).
 */
export function maxAgeDays(url: string): number {
  return Math.max(num(process.env.MIRROR_MAX_AGE_DAYS, 60), refreshDays(url) * 2);
}

/** Refreshes run overnight in Sydney, when the services and the site are both quiet. */
export function inRefreshWindow(at = new Date()): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23' }).format(at));
  return hour >= 20 || hour < 6;
}
