/* The State's bus stops kept on the server (src/mirror/busStops.ts,
 * src/py/gtfs_bus_stops.py, src/fetch/tfnsw.ts): a made-up GTFS zip boiled
 * down to the stops a bus calls at, and a sheet's window read from the kept
 * list without the Trip Planner. No network.
 *
 *   npx tsx test/bus-stops.mts
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bus-stops-test-'));
process.env.MIRROR_DIR = dir;
process.env.SITE_CACHE_DIR = join(dir, 'cache');
delete process.env.TFNSW_API_KEY;

const { BUS_STOPS_FILE } = await import('../src/mirror/busStops.js');
const { busStopsAvailable, fetchBusStopsTfnsw, keptBusStops } = await import('../src/fetch/tfnsw.js');
const { lonLatToMercator } = await import('../src/lib/geo.js');

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`); };

// ---- the timetable boiled down -----------------------------------------------------------

{
  // 1,200 bus stops on a grid, a train platform, a stop only rail-replacement buses call at, and a station (a parent)
  const stops = ['﻿stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station'];
  const times = ['﻿trip_id,arrival_time,departure_time,stop_id,stop_sequence'];
  for (let i = 0; i < 1200; i++) {
    stops.push(`"b${i}","","Stop ${i}","${-33.8 - (i % 40) * 0.001}","${151 + Math.floor(i / 40) * 0.001}","",""`);
    times.push(`"bus1","08:00:00","08:00:00","b${i}","${i + 1}"`);
  }
  stops.push('"p1","","Platform 1","-33.9","151.1","0","st"', '"st","","Station","-33.9","151.1","1",""', '"r1","","Trackwork stand","-33.91","151.1","",""');
  times.push('"train1","08:00:00","08:00:00","p1","1"', '"rr1","08:00:00","08:00:00","r1","1"');
  const files: Record<string, string> = {
    'routes.txt': '﻿route_id,agency_id,route_short_name,route_long_name,route_desc,route_type\n"R1","1","1","Bus","","700"\n"T1","1","T1","Train","","2"\n"RR","1","RR","Temporary buses","","714"\n',
    'trips.txt': '﻿route_id,service_id,trip_id\n"R1","s","bus1"\n"T1","s","train1"\n"RR","s","rr1"\n',
    'stop_times.txt': times.join('\n') + '\n',
    'stops.txt': stops.join('\n') + '\n',
  };
  const src = join(dir, 'src');
  execFileSync('mkdir', ['-p', src]);
  for (const [n, t] of Object.entries(files)) writeFileSync(join(src, n), t);
  const zip = join(dir, 'gtfs.zip');
  execFileSync('python3', ['-c', 'import sys,zipfile,os\nz=zipfile.ZipFile(sys.argv[1],"w")\nfor n in sys.argv[3:]: z.write(os.path.join(sys.argv[2],n),n)', zip, src, ...Object.keys(files)]);
  const out = execFileSync('python3', ['-I', join(import.meta.dirname, '..', 'src', 'py', 'gtfs_bus_stops.py'), zip, BUS_STOPS_FILE]).toString().trim().split('\n').pop()!;
  const said = JSON.parse(out);
  check('built: says so', said.status === 'built' && said.stops === 1200, out);
  const kept = JSON.parse(readFileSync(BUS_STOPS_FILE, 'utf8'));
  const ids = new Set(kept.stops.map((s: unknown[]) => s[0]));
  check('built: every stop a bus calls at', ids.has('b0') && ids.has('b1199'));
  check('built: no train platform, no station', !ids.has('p1') && !ids.has('st'));
  check('built: no stand only the trackwork buses use', !ids.has('r1'));
  check('built: stops as [id, name, lon, lat]', JSON.stringify(kept.stops.find((s: unknown[]) => s[0] === 'b0')) === JSON.stringify(['b0', 'Stop 0', 151, -33.8]));
}

// ---- a sheet's window -----------------------------------------------------------------------

{
  check('available: the kept list is enough, without a key', busStopsAvailable(undefined));
  const m = lonLatToMercator({ lon: 151.0105, lat: -33.8105 });
  const ext = { xmin: m.x - 300, ymin: m.y - 300, xmax: m.x + 300, ymax: m.y + 300 };
  const raw = keptBusStops(ext)!;
  // 300 m each way and 150 m around: about ±0.0049° of longitude and ±0.004° of latitude, a stop every 0.001°
  check('window: the stops in it and 150 m around', raw.length > 60 && raw.length < 120, String(raw.length));
  check('window: none far outside', raw.every((s) => Math.abs(s.lon - 151.0105) < 0.006 && Math.abs(s.lat + 33.8105) < 0.005));
  const drawn = await fetchBusStopsTfnsw(ext);
  // the made-up stops are about 100 m apart: none merged
  check('window: drawn without the Trip Planner', drawn.length === raw.length, `${drawn.length} vs ${raw.length}`);
  check('window: an empty corner of the State is empty, not an error', keptBusStops({ xmin: 0, ymin: -4_500_000, xmax: 100, ymax: -4_499_900 })?.length === 0);
}

// ---- too old -------------------------------------------------------------------------------------

{
  const old = new Date(Date.now() - 30 * 86_400_000);
  utimesSync(BUS_STOPS_FILE, old, old);
  check('old: a list a month old is not read', keptBusStops({ xmin: 0, ymin: 0, xmax: 1, ymax: 1 }) === null);
  check('old: and without a key there are no TfNSW stops', !busStopsAvailable(undefined));
  let threw = false;
  try { await fetchBusStopsTfnsw({ xmin: 0, ymin: 0, xmax: 1, ymax: 1 }); } catch { threw = true; }
  check('old: asking anyway is an error the sheet catches', threw);
}

if (failures.length) {
  console.error(`bus-stops: ${failures.length} failure(s)\n - ${failures.join('\n - ')}`);
  process.exit(1);
}
console.log('bus-stops: the kept list is built from the timetable and read for a window; all checks pass');
