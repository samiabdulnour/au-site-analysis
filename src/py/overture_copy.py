#!/usr/bin/env python3
"""A local copy of Overture's building footprints for one box, kept current.

    python3 overture_copy.py <dir> <west> <south> <east> <north>

overture_buildings.py reads a sheet's window straight from Overture's bucket:
the footers of a few hundred files in Oregon for every sheet, eight seconds
on a good day, and nothing at all on the day a release is withdrawn or the
bucket has a bad hour. This writes every building of the newest release that
touches the box into <dir>/buildings-<release>.parquet, sorted so a window
reads a few row groups, and <dir>/buildings.json beside it saying which
release and which box. Run again it does nothing until Overture publishes a
newer release, then writes that and removes the old file.

Prints one JSON object: {"release", "status": "current" | "copied", "rows",
"bytes", "seconds"}, or {"error": ...} with a non-zero exit.
"""
import glob
import json
import os
import re
import shutil
import sys
import time
import urllib.request
from urllib.parse import urlparse

try:
    import duckdb
except ImportError:
    print(json.dumps({"error": "duckdb is not installed"}))
    sys.exit(2)

if len(sys.argv) < 6:
    print(json.dumps({"error": "usage: overture_copy.py dir west south east north"}))
    sys.exit(1)

out_dir = sys.argv[1]
west, south, east, north = (float(v) for v in sys.argv[2:6])
box = [west, south, east, north]
os.makedirs(out_dir, exist_ok=True)
side = os.path.join(out_dir, "buildings.json")


def latest_release():
    url = "https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/"
    with urllib.request.urlopen(url, timeout=30) as r:
        names = re.findall(r"<Prefix>release/([^<]+)/</Prefix>", r.read().decode("utf-8", "replace"))
    if not names:
        raise RuntimeError("the bucket lists no release")
    return sorted(names)[-1]


try:
    release = os.environ.get("OVERTURE_RELEASE") or latest_release()
except Exception as e:
    print(json.dumps({"error": f"release listing failed: {str(e)[:200]}"}))
    sys.exit(3)
if not re.fullmatch(r"[0-9A-Za-z._-]+", release):
    print(json.dumps({"error": "a release name that is not one"}))
    sys.exit(3)

target = os.path.join(out_dir, f"buildings-{release}.parquet")
try:
    with open(side) as f:
        have = json.load(f)
except Exception:
    have = None
if have and have.get("release") == release and have.get("box") == box and os.path.exists(target):
    print(json.dumps({"release": release, "status": "current", "rows": have.get("rows"), "bytes": os.path.getsize(target)}))
    sys.exit(0)

# What a copy that was cut short left behind: its part-written file and whatever it had spilled to disk.
shutil.rmtree(os.path.join(out_dir, "tmp"), ignore_errors=True)
for stale in glob.glob(os.path.join(out_dir, "*.tmp")):
    try:
        os.remove(stale)
    except OSError:
        pass

proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
proxy_url = urlparse(proxy) if proxy else None
suffix = f"release/{release}/theme=buildings/type=building/*"
tmp = target + ".tmp"
# Sorted west to east in strips, south to north within one: a window then touches a few row groups.
copy = f"""
    COPY (
      SELECT id, height, num_floors, class, subtype, names.primary AS name,
             bbox.xmin AS xmin, bbox.xmax AS xmax, bbox.ymin AS ymin, bbox.ymax AS ymax, geometry
      FROM read_parquet('{{path}}', hive_partitioning=1)
      WHERE bbox.xmin <= {east} AND bbox.xmax >= {west} AND bbox.ymin <= {north} AND bbox.ymax >= {south}
      ORDER BY floor(bbox.xmin * 50), bbox.ymin
    ) TO '{tmp}' (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 20000)
    """


def connect():
    con = duckdb.connect()
    # Small and patient: this runs beside the sheets, not instead of them.
    con.execute(f"SET memory_limit='1500MB'; SET threads=2; SET preserve_insertion_order=false; SET temp_directory='{os.path.join(out_dir, 'tmp')}';")
    return con


def copy_s3():
    con = connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2'; SET s3_access_key_id=''; SET s3_secret_access_key='';")
    if proxy_url:
        con.execute(f"SET http_proxy='{proxy_url.hostname}:{proxy_url.port}';")
        if proxy_url.username:
            con.execute(f"SET http_proxy_username='{proxy_url.username}'; SET http_proxy_password='{proxy_url.password}';")
    con.execute(copy.format(path=f"s3://overturemaps-us-west-2/{suffix}"))
    return con


def copy_azure():
    for var in ("SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "AWS_CA_BUNDLE"):
        if os.environ.get(var) and not os.environ.get("CURL_CA_BUNDLE"):
            os.environ["CURL_CA_BUNDLE"] = os.environ[var]
    con = connect()
    con.execute("INSTALL azure; LOAD azure; INSTALL spatial; LOAD spatial;")
    con.execute("SET azure_transport_option_type='curl';")
    if proxy_url:
        con.execute(f"SET azure_http_proxy='http://{proxy_url.hostname}:{proxy_url.port}';")
        if proxy_url.username:
            con.execute(f"SET azure_proxy_user_name='{proxy_url.username}'; SET azure_proxy_password='{proxy_url.password}';")
    con.execute("SET azure_storage_connection_string='DefaultEndpointsProtocol=https;AccountName=overturemapswestus2;EndpointSuffix=core.windows.net';")
    con.execute(copy.format(path=f"az://{suffix}"))
    return con


started = time.time()
con = None
attempts = [("s3", copy_s3), ("s3", copy_s3), ("azure", copy_azure)]
for i, (label, attempt) in enumerate(attempts):
    try:
        con = attempt()
        break
    except Exception as e:
        try:
            os.remove(tmp)
        except OSError:
            pass
        if i == len(attempts) - 1:
            print(json.dumps({"error": f"copy failed: {str(e).splitlines()[0][:200]}"}))
            sys.exit(4)
        print(f"overture {label} copy failed ({str(e).splitlines()[0][:120]}); trying {attempts[i + 1][0]}", file=sys.stderr)

rows = con.execute(f"SELECT count(*) FROM read_parquet('{tmp}')").fetchone()[0]
con.close()
# A release with nothing in the box is a failed read, not an empty state.
if not rows:
    os.remove(tmp)
    print(json.dumps({"error": "the copy came out empty"}))
    sys.exit(5)
os.replace(tmp, target)
with open(side + ".tmp", "w") as f:
    json.dump({"release": release, "box": box, "rows": rows, "file": os.path.basename(target), "copiedAt": int(time.time() * 1000)}, f)
os.replace(side + ".tmp", side)
for old in glob.glob(os.path.join(out_dir, "buildings-*.parquet*")):
    if os.path.abspath(old) != os.path.abspath(target):
        try:
            os.remove(old)
        except OSError:
            pass
print(json.dumps({"release": release, "status": "copied", "rows": rows, "bytes": os.path.getsize(target), "seconds": round(time.time() - started)}))
