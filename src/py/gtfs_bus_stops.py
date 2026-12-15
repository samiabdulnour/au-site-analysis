"""The bus stops of New South Wales, out of TfNSW's complete GTFS timetable.

    python3 gtfs_bus_stops.py <gtfs.zip> <out.json>

Reads the zip as it is, a file at a time and a row at a time (stop_times.txt
alone is some 430 MB unzipped), and writes every stop a bus calls at:

    {"feedDate": "2026-12-15", "builtAt": "...", "stops": [[id, name, lon, lat], ...]}

A stop is a bus stop when a trip of a bus route stops there: route_type 3, or
the extended types 700 to 799, less 714, the buses that stand in for trains
during trackwork, whose stands are only there on the weekends of a closure.

The last line printed is a JSON summary for the caller (src/mirror/busStops.ts).
"""

import csv
import io
import json
import os
import sys
import time
import zipfile


def rows(z, name):
    with z.open(name) as raw:
        # utf-8-sig: TfNSW's files start with a byte-order mark
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))


def is_bus(route_type):
    try:
        t = int(route_type)
    except ValueError:
        return False
    return t == 3 or (700 <= t <= 799 and t != 714)


def main():
    src, out = sys.argv[1], sys.argv[2]
    t0 = time.time()
    with zipfile.ZipFile(src) as z:
        names = set(z.namelist())
        for need in ("routes.txt", "trips.txt", "stop_times.txt", "stops.txt"):
            if need not in names:
                raise SystemExit(json.dumps({"error": f"{need} is not in the zip"}))
        info = z.getinfo("stops.txt")
        feed_date = "%04d-%02d-%02d" % info.date_time[:3]
        routes = {r["route_id"] for r in rows(z, "routes.txt") if is_bus(r.get("route_type", ""))}
        trips = {r["trip_id"] for r in rows(z, "trips.txt") if r["route_id"] in routes}
        called = set()
        with z.open("stop_times.txt") as raw:
            reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
            head = next(reader)
            ti, si = head.index("trip_id"), head.index("stop_id")
            for r in reader:
                if r[ti] in trips:
                    called.add(r[si])
        stops = []
        for r in rows(z, "stops.txt"):
            if r["stop_id"] not in called or r.get("location_type", "") not in ("", "0"):
                continue
            try:
                lon, lat = float(r["stop_lon"]), float(r["stop_lat"])
            except ValueError:
                continue
            stops.append([r["stop_id"], r["stop_name"].strip(), round(lon, 7), round(lat, 7)])
    if len(stops) < 1000:
        raise SystemExit(json.dumps({"error": f"only {len(stops)} bus stops found: not the whole State's timetable"}))
    stops.sort(key=lambda s: s[0])
    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"feedDate": feed_date, "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                   "source": "TfNSW Timetables Complete GTFS", "stops": stops}, f, separators=(",", ":"))
    os.replace(tmp, out)
    print(json.dumps({"status": "built", "stops": len(stops), "routes": len(routes), "trips": len(trips),
                      "feedDate": feed_date, "seconds": round(time.time() - t0)}))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # said to the caller as one line, as overture_copy.py does
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)
