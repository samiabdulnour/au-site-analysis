#!/usr/bin/env bash
# Run a LOCAL Overpass API seeded with the New South Wales extract of
# OpenStreetMap, so trees, driveways, parking zones, bus routes and street
# furniture no longer depend on the public Overpass network (which is
# regularly down), anywhere in the State.
#
#   bash deploy/setup-overpass.sh
#
# Run by deploy/ensure-overpass.sh the first time and weekly after. Downloads
# the extract (about 300 MB), then builds the database inside the container,
# unattended: twenty minutes on four cores, most of them converting the
# extract to the XML the image reads, six building. The database is 5 GB.
# What is there already keeps answering while the new extract downloads; the
# app asks the public mirrors for the time the rebuild takes.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/osm-extract.sh
. "$HERE/osm-extract.sh"

# Which extract. The whole State by default (deploy/osm-extract.sh says where
# from), which Valhalla is built from too. Its build wants memory: with the
# image's own flush size (16) it was killed at 3 GB within a minute of
# starting on the nodes; flushing to disk four times as often
# (OVERPASS_FLUSH_SIZE=4) it peaked at 1.4 GB and finished. A host with
# less than OVERPASS_NSW_MIN_MB of memory keeps to Greater Sydney (54 MB,
# BBBike), as this server did until now, and says so in its status; addresses
# outside it still work, from the public mirrors.
#
#   REGION_URL=<url of an .osm.pbf>   to build from another extract instead
#
# This image only ingests bz2-compressed OSM XML and the publishers give
# .osm.pbf, so the pbf is converted on arrival with osmium
# (OVERPASS_PLANET_PREPROCESS below). Area generation is deliberately not
# enabled: every query in src/fetch is bbox-based, none use area[…].
SYDNEY_URL=https://download.bbbike.org/osm/bbbike/Sydney/Sydney.osm.pbf
STATE_DIR="${OVERPASS_STATE_DIR:-/var/lib/site-analyst}"
NSW_MIN_MB="${OVERPASS_NSW_MIN_MB:-3500}"
mem_mb=$(awk '/^MemTotal:/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null || echo 0)
REGION_URL="${REGION_URL:-}"
why=
if [ -z "$REGION_URL" ]; then
  if [ "$mem_mb" -lt "$NSW_MIN_MB" ]; then
    why="${mem_mb}M of memory, and the whole-State build needs ${NSW_MIN_MB}M"
  # ensure-overpass.sh's mark that the whole-State build was killed for memory
  # here, good for as long as this script is the one that was tried.
  elif [ "$(cat "$STATE_DIR/overpass.nsw-too-big" 2>/dev/null)" = "$(sha1sum "${BASH_SOURCE[0]}" | cut -c1-12)" ]; then
    why="the whole-State build was killed for memory on this host"
  fi
  [ -z "$why" ] || REGION_URL="$SYDNEY_URL"
fi

# --which: only say which extract would be built, "nsw" or the URL of
# another, for ensure-overpass.sh to compare with the one serving.
if [ "${1:-}" = "--which" ]; then
  echo "${REGION_URL:-nsw}"
  exit 0
fi
[ -z "$why" ] || echo "==> keeping to Greater Sydney: $why"
# No publisher here gives a diff stream for its extract, so the database is
# refreshed by re-running this script weekly rather than updated in place.
DIFF_URL="${DIFF_URL:-}"
PORT="${OVERPASS_PORT:-12345}"
VOLUME="${OVERPASS_VOLUME:-/var/lib/overpass-nsw}"
# Where the downloaded extract waits, beside the database and not in it: init
# wants the database directory empty, and the old database must keep
# answering until the new extract is whole.
SRC="${OVERPASS_SRC:-${VOLUME}-src}"
NAME=overpass-nsw
NET="${SITE_NET:-site-net}"

echo "==> disk space check"
avail=$(df --output=avail -BG / | tail -1 | tr -dc '0-9')
if [ "$avail" -lt 12 ]; then
  echo "ERROR: need ~12GB free on / (have ${avail}GB). Free space or use a volume." >&2
  exit 1
fi

echo "==> pulling Overpass image"
docker pull wiktorn/overpass-api:latest

mkdir -p "$VOLUME" "$SRC" "$STATE_DIR"
docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

# The whole-State extract is downloaded here, from whichever publisher gives a
# whole file, and handed to the container as a file. Another extract
# (REGION_URL, or Greater Sydney on a small host) the container downloads
# itself, as it always did.
if [ -z "$REGION_URL" ]; then
  echo "==> downloading the NSW extract"
  extract=$(osm_extract_fetch "$SRC/nsw.osm.pbf") || {
    echo "ERROR: the extract could not be had from any publisher; what is running is left as it is." >&2
    exit 1
  }
  echo "    from $extract"
  planet=file:///src/nsw.osm.pbf
  memory="${OVERPASS_MEMORY:-3g}"
  flush="${OVERPASS_FLUSH_SIZE:-4}"
else
  rm -f "$SRC/nsw.osm.pbf"
  extract="$REGION_URL"
  planet="$REGION_URL"
  memory="${OVERPASS_MEMORY:-3g}"
  flush="${OVERPASS_FLUSH_SIZE:-16}"
fi

echo "==> stopping $NAME and clearing its database"
docker rm -f "$NAME" >/dev/null 2>&1 || true
# What the database being replaced covers stops being said now: until the new
# one serves, the app does not know what the local Overpass holds, and so does
# not believe an empty local answer (src/lib/http.ts).
rm -f "$STATE_DIR/overpass.coverage"
# init mode requires an empty database directory — leftovers from an
# interrupted run make every subsequent start fail the same way.
find "${VOLUME:?}" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null || true
# The age ensure-overpass.sh counts the next rebuild from starts with this one.
rm -f "$STATE_DIR/overpass.built"

echo "==> starting $NAME (builds its database from the extract; this takes a while)"
# Which extract is being built, for deploy/ensure-overpass.sh to publish its
# coverage once it serves (the app asks the local Overpass only about windows
# inside it). Said only now the old database is gone: an ensure pass that found
# the old one still answering would otherwise publish the new extract's
# coverage for it. Its coverage is dropped again for the same reason.
printf '%s\n' "$extract" > "$STATE_DIR/overpass.extract"
rm -f "$STATE_DIR/overpass.coverage"
# on-failure, not unless-stopped: a broken init must not churn indefinitely.
# ensure-overpass.sh promotes it to unless-stopped once it is serving.
diff_args=()
[ -n "$DIFF_URL" ] && diff_args=(-e OVERPASS_DIFF_URL="$DIFF_URL" -e OVERPASS_UPDATE_SLEEP=86400)

docker run -d --name "$NAME" --restart on-failure:3 \
  --network "$NET" \
  -e OVERPASS_MODE=init \
  -e OVERPASS_PLANET_URL="$planet" \
  -e OVERPASS_PLANET_PREPROCESS='mv /db/planet.osm.bz2 /db/planet.osm.pbf && osmium cat -o /db/planet.osm.bz2 /db/planet.osm.pbf' \
  -e OVERPASS_META=no \
  -e OVERPASS_FLUSH_SIZE="$flush" \
  "${diff_args[@]}" \
  -v "$VOLUME:/db" \
  -v "$SRC:/src:ro" \
  -p "127.0.0.1:${PORT}:80" \
  --memory "$memory" \
  wiktorn/overpass-api:latest

cat <<EOF

==> $NAME is initialising in the background.
    Watch progress:   docker logs -f $NAME
    It is ready when a query returns JSON:
      curl -s "http://127.0.0.1:${PORT}/api/interpreter" \\
        --data 'data=[out:json];node(-33.912,151.100,-33.910,151.104)["highway"="bus_stop"];out 2;'

    Nothing else to do: deploy/ensure-overpass.sh runs on every auto-deploy
    pass, notices the database is answering, writes

      OVERPASS_LOCAL=http://$NAME/api/interpreter

    into /etc/site-analyst.env and redeploys the app. Both containers share
    the "$NET" docker network, so the app resolves Overpass by container name.
EOF
