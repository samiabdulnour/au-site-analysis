#!/usr/bin/env bash
# A LOCAL Valhalla for the walking catchments and the journeys, built from the
# NSW extract of OpenStreetMap, so they no longer depend on the public server
# (one machine in Germany, shared by everyone, with a fair-use limit).
#
#   bash deploy/setup-valhalla.sh
#
# Run by deploy/ensure-valhalla.sh the first time and weekly after, never by
# hand on a server with no shell. It downloads the extract (about 300 MB) and
# starts the container, which builds its routing tiles (three minutes on four
# cores, 2.5 GB of memory at its peak) and then serves them on the app's
# docker network. The first build also downloads the elevation tiles for the
# State (2.8 GB, kept for the builds after).
#
# The build is the public server's in the three things that change an answer:
#   - elevation: a walk is shorter uphill. Without it Newcastle's ten minutes
#     were 116 ha where the public server draws 100.
#   - the country's rules (build_admins): which side is driven on, and where
#     walking is allowed.
#   - the default speed limits (OpenStreetMapSpeeds) for roads that carry
#     none: without them Campsie to Parramatta was 17 minutes by car, with
#     them 25, and the public server says 27.
# Time zones are left out: nothing asked here depends on the hour.
#
# What is there already keeps answering while the new extract downloads. It is
# stopped only once the new file is whole, and the app asks the public server
# for the minutes the rebuild takes (src/fetch/isochrones.ts).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/osm-extract.sh
. "$HERE/osm-extract.sh"

NAME=valhalla-nsw
IMAGE="${VALHALLA_IMAGE:-ghcr.io/valhalla/valhalla-scripted:latest}"
PORT="${VALHALLA_PORT:-8002}"
VOLUME="${VALHALLA_VOLUME:-/var/lib/valhalla-nsw}"
NET="${SITE_NET:-site-net}"
STATE_DIR="${VALHALLA_STATE_DIR:-/var/lib/site-analyst}"
SPEEDS_URL="${VALHALLA_SPEEDS_URL:-https://raw.githubusercontent.com/OpenStreetMapSpeeds/schema/master/default_speeds.json}"

echo "==> disk space check"
avail=$(df --output=avail -BG / | tail -1 | tr -dc '0-9')
if [ "$avail" -lt 8 ]; then
  echo "ERROR: need ~8GB free on / (have ${avail}GB)." >&2
  exit 1
fi

echo "==> pulling the Valhalla image"
docker pull "$IMAGE"

mkdir -p "$VOLUME" "$STATE_DIR"
docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

echo "==> downloading the NSW extract"
from=$(osm_extract_fetch "$VOLUME/nsw.osm.pbf.new") || {
  echo "ERROR: the extract could not be had from any publisher; what is running is left as it is." >&2
  exit 1
}
echo "    from $from"

# The speed limits a road without one is taken to have, by country. A small
# file from GitHub; without it the build goes on with Valhalla's own guesses
# by road class, which make every drive too quick, so it is said.
speeds=True
if [ ! -s "$VOLUME/default_speeds.json" ]; then
  if curl -sfL --retry 3 --max-time 120 -o "$VOLUME/default_speeds.json.part" "$SPEEDS_URL" \
     && [ "$(head -c 1 "$VOLUME/default_speeds.json.part")" = "[" ]; then
    mv -f "$VOLUME/default_speeds.json.part" "$VOLUME/default_speeds.json"
  else
    rm -f "$VOLUME/default_speeds.json.part"
    speeds=False
    echo "WARNING: the default speed limits could not be had; drive times will be too short."
  fi
fi

echo "==> stopping $NAME and clearing the tiles of the old extract"
docker rm -f "$NAME" >/dev/null 2>&1 || true
# Everything built from the old extract. The elevation tiles and the speed
# limits are not: the ground has not moved, and they are the slow download.
rm -rf "${VOLUME:?}/valhalla_tiles" "$VOLUME/valhalla_tiles.tar" "$VOLUME/file_hashes.txt" \
       "$VOLUME/admins.sqlite" "$VOLUME/valhalla.json"
rm -f "$VOLUME"/*.osm.pbf
mv -f "$VOLUME/nsw.osm.pbf.new" "$VOLUME/nsw.osm.pbf"
printf '%s\n' "$from" > "$STATE_DIR/valhalla.extract"
# The age ensure-valhalla.sh counts the next rebuild from starts with this one.
rm -f "$STATE_DIR/valhalla.built"

echo "==> starting $NAME (builds its tiles, then serves)"
# on-failure, not unless-stopped: a broken build must not churn indefinitely.
# ensure-valhalla.sh promotes it to unless-stopped once it is serving.
docker run -d --name "$NAME" --restart on-failure:3 \
  --network "$NET" \
  -e build_admins=True \
  -e build_time_zones=False \
  -e build_elevation=True \
  -e use_default_speeds_config="$speeds" \
  -e build_tar=True \
  -e serve_tiles=True \
  -e server_threads=2 \
  -v "$VOLUME:/custom_files" \
  -p "127.0.0.1:${PORT}:8002" \
  --memory 4g \
  "$IMAGE"

cat <<EOF

==> $NAME is building in the background.
    Watch progress:   docker logs -f $NAME
    It is ready when it answers:
      curl -s "http://127.0.0.1:${PORT}/status"

    Nothing else to do: deploy/ensure-valhalla.sh runs on every auto-deploy
    pass, notices it is answering, writes

      VALHALLA_LOCAL=http://$NAME:8002

    into /etc/site-analyst.env and redeploys the app. Both containers share
    the "$NET" docker network, so the app resolves Valhalla by container name.
EOF
