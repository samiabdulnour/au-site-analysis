#!/usr/bin/env bash
# Idempotent: bring up the local NSW Valhalla and wire the app to it.
#
# Run on every auto-deploy pass (from update.sh), as ensure-overpass.sh is. It
# walks the install through its states without anyone touching a terminal:
#
#   1. no container yet  -> launch setup-valhalla.sh (detached; it downloads
#                           the NSW extract, and the container then builds its
#                           tiles for a few minutes)
#   2. container present -> keep it running and on the app's docker network
#   3. it answers        -> write VALHALLA_LOCAL into /etc/site-analyst.env
#                           and signal update.sh to redeploy the app
#
# Every pass also refreshes a one-line status file that the app publishes at
# /api/version, because the host log is not reachable from anywhere else.
#
# Exit 10 means "config changed, redeploy the app". Any other non-zero is a
# real error; the app keeps asking the public server regardless.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

NAME=valhalla-nsw
PORT="${VALHALLA_PORT:-8002}"
NET="${SITE_NET:-site-net}"
ENV_FILE="${VALHALLA_ENV_FILE:-/etc/site-analyst.env}"
STATE_DIR="${VALHALLA_STATE_DIR:-/var/lib/site-analyst}"
SETUP="${VALHALLA_SETUP:-$HERE/setup-valhalla.sh}"
STATUS="$STATE_DIR/valhalla.status"
TAIL="$STATE_DIR/valhalla.tail"
ATTEMPT="$STATE_DIR/valhalla.attempt"
RECOVERED="$STATE_DIR/valhalla.recovered"
BUILT="$STATE_DIR/valhalla.built"
# When a rebuild was last launched, so the hour it is launched in launches one.
REBUILD="$STATE_DIR/valhalla.rebuild"
# OpenStreetMap changes daily and its publishers cut their extracts daily; a
# week is the Overpass's refresh too. 17:00 UTC is 03:00-04:00 in Sydney, an
# hour after the Overpass's, so the two are not rebuilding at once.
REFRESH_DAYS="${VALHALLA_REFRESH_DAYS:-7}"
REFRESH_HOUR_UTC="${VALHALLA_REFRESH_HOUR_UTC:-17}"
LOG="${VALHALLA_LOG:-/var/log/site-analyst-valhalla.log}"
# The app reaches Valhalla by container name on the shared docker network.
LOCAL_URL="http://${NAME}:8002"

mkdir -p "$STATE_DIR"
say() { echo "[$(date -Is)] valhalla: $*" | tee -a "$LOG"; }

# Short, non-sensitive status string: this is served publicly.
free_gb() { df --output=avail -BG / | tail -1 | tr -dc '0-9'; }
mem_mb() { awk '/^MemTotal:/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null || echo 0; }
free_mb() { awk '/^MemAvailable:/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null || echo 0; }
# The tile build peaks at 2.5 GB, beside the app, its browsers and the
# Overpass. It is started only with that much to spare at the moment, so it
# is the build that waits and not a drawing that is killed for it.
MIN_MB="${VALHALLA_MIN_MB:-3500}"
MIN_FREE_MB="${VALHALLA_MIN_FREE_MB:-3000}"
set_status() { printf 'disk=%sG %s\n' "$(free_gb)" "$1" > "$STATUS"; }

# Age of the built tiles, in whole days.
tiles_age_days() {
  if [ ! -f "$BUILT" ]; then echo 0; return; fi
  echo $(( ( $(date +%s) - $(stat -c %Y "$BUILT") ) / 86400 ))
}

# Why the container is unhappy: a short sanitised tail for /api/version.
# Valhalla logs no credentials.
save_tail() {
  docker logs --tail 6 "$NAME" 2>&1 | tr '\n' ' ' \
    | tr -cd '[:alnum:]:/._ ()-' | tail -c 240 > "$TAIL" 2>/dev/null || true
}

launch_setup() {
  setsid bash -c "
    if bash '$SETUP' >>'$LOG' 2>&1; then
      printf 'disk=%sG building\n' \"\$(df --output=avail -BG / | tail -1 | tr -dc '0-9')\" > '$STATUS'
    else
      printf 'disk=%sG setup-failed\n' \"\$(df --output=avail -BG / | tail -1 | tr -dc '0-9')\" > '$STATUS'
    fi" >/dev/null 2>&1 &
}

# What the last pass, or a setup it launched, left: a setup that failed says so
# there, and this pass must not paper over it.
prev=$(cat "$STATUS" 2>/dev/null || true)

# A breadcrumb at once: a status that never gets past this is a script that
# runs and dies early, which is not the same as one that never runs.
set_status "pass-start"

docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

exists=$(docker ps -a --filter "name=^/${NAME}$" --format '{{.Names}}')

# --- state 1: not installed yet -------------------------------------------
if [ -z "$exists" ]; then
  # A setup already under way (downloading the extract, before any container)
  # is left to finish; otherwise retry at most hourly.
  if [ -f "$ATTEMPT" ] && [ -z "$(find "$ATTEMPT" -mmin +60)" ]; then
    case "$prev" in
      *setup-failed*|*setup-blocked*) set_status "${prev#* }" ;;
      *) set_status "installing" ;;
    esac
    exit 0
  fi
  avail=$(free_gb)
  if [ "$avail" -lt 8 ]; then
    set_status "setup-blocked:needs-8G"
    say "cannot install: only ${avail}G free on / (needs 8G)"
    touch "$ATTEMPT"
    exit 0
  fi
  mem=$(mem_mb)
  if [ "$mem" -lt "$MIN_MB" ]; then
    set_status "setup-blocked:needs-4G-ram"
    say "cannot install: ${mem}M of memory (the tile build needs 4G on the host)"
    touch "$ATTEMPT"
    exit 0
  fi
  spare=$(free_mb)
  if [ "$spare" -lt "$MIN_FREE_MB" ]; then
    set_status "setup-blocked:needs-3G-free-ram"
    say "not installing yet: ${spare}M of memory free (the tile build needs 3G to spare); trying again in an hour"
    touch "$ATTEMPT"
    exit 0
  fi
  touch "$ATTEMPT"
  set_status "installing"
  say "no container: launching setup (downloads the NSW extract, then builds)"
  launch_setup
  exit 0
fi
rm -f "$ATTEMPT"

# --- state 2: installed: keep it up and on the network ----------------------
read -r cstate code oom < <(docker inspect \
  -f '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$NAME" 2>/dev/null || echo '? ? ?')

# Crash loop: a build that died part-way, or a download the container could
# not make. Recover once, unattended, from a fresh setup; if that does not
# take, stop and leave the evidence rather than churning for ever.
if [ "$cstate" = "restarting" ] || { [ "$cstate" = "exited" ] && [ "$code" != "0" ]; }; then
  save_tail
  set_status "ctr=$cstate exit=$code oom=$oom"
  # Once per setup configuration: a changed setup script is a new attempt,
  # an unchanged one would fail the same way.
  sig=$(sha1sum "$SETUP" 2>/dev/null | cut -c1-12)
  if [ "$(cat "$RECOVERED" 2>/dev/null)" = "$sig" ]; then
    say "still failing after a fresh setup (exit $code): not retrying until setup changes"
    exit 0
  fi
  say "crash loop (exit $code): setting up afresh, once"
  printf '%s' "$sig" > "$RECOVERED"
  rm -f "$BUILT"
  launch_setup
  exit 0
fi

if [ "$cstate" != "running" ]; then
  say "container is $cstate: starting it"
  docker start "$NAME" >/dev/null 2>&1 || true
fi
docker network connect "$NET" "$NAME" >/dev/null 2>&1 || true

# --- state 3: ready? -------------------------------------------------------
# A ten-minute walk from Campsie station, which any build of NSW holds: an
# answer with a polygon in it is routing tiles being served, where /status
# answering is only the process being up.
probe=$(curl -s --max-time 20 -G "http://127.0.0.1:${PORT}/isochrone" \
  --data-urlencode 'json={"locations":[{"lat":-33.9106,"lon":151.1031}],"costing":"pedestrian","contours":[{"time":10}],"polygons":true}' 2>/dev/null)
case "$probe" in
  *'"Polygon"'*) ;;                         # a catchment: the tiles are serving
  *) set_status "ctr=$cstate exit=$code oom=$oom"; save_tail; exit 0 ;;
esac

set_status "serving age=$(tiles_age_days)d"
# Healthy now, so make it survive reboots (setup deliberately used on-failure).
docker update --restart unless-stopped "$NAME" >/dev/null 2>&1 || true
[ -f "$BUILT" ] || touch "$BUILT"

# Scheduled rebuild: the tiles are a picture of OpenStreetMap on the day of the
# extract, so they are rebuilt from a fresh one weekly, in the small hours
# Sydney time. setup-valhalla.sh downloads first and stops this container only
# once the new extract is whole; the app asks the public server meanwhile. The
# age starts again when setup clears the old tiles, so a download that failed
# is tried again the next night.
if [ "$(tiles_age_days)" -ge "$REFRESH_DAYS" ] && [ "$(date -u +%H)" = "$REFRESH_HOUR_UTC" ] \
   && [ -z "$(find "$REBUILD" -mmin -120 2>/dev/null)" ] && [ "$(free_mb)" -ge "$MIN_FREE_MB" ]; then
  say "tiles are $(tiles_age_days)d old: rebuilding from a fresh extract"
  touch "$REBUILD"
  set_status "refreshing"
  rm -f "$RECOVERED"                # a refresh re-arms crash recovery too
  launch_setup
  exit 0
fi

if grep -q '^VALHALLA_LOCAL=' "$ENV_FILE" 2>/dev/null; then
  exit 0                                    # already wired up: nothing to do
fi
say "tiles are serving: pointing the app at $LOCAL_URL"
printf 'VALHALLA_LOCAL=%s\n' "$LOCAL_URL" >> "$ENV_FILE"
exit 10
