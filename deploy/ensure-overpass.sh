#!/usr/bin/env bash
# Idempotent: bring up the local NSW Overpass and wire the app to it.
#
# Run on every auto-deploy pass (from update.sh). It walks the install through
# its states without anyone touching a terminal:
#
#   1. no container yet  -> launch setup-overpass.sh (detached; it downloads
#                           the extract, and the database then builds inside
#                           the container, about twenty minutes)
#   2. container present -> keep it running and on the app's docker network
#   3. it answers queries-> write OVERPASS_LOCAL into /etc/site-analyst.env
#                           and signal update.sh to redeploy the app
#
# Every pass also refreshes a one-line status file that the app publishes at
# /api/version, because the host log is not reachable from anywhere else.
#
# Exit 10 means "config changed, redeploy the app". Any other non-zero is a
# real error; the app keeps working off the public mirrors regardless.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/osm-extract.sh
. "$HERE/osm-extract.sh"

NAME=overpass-nsw
PORT="${OVERPASS_PORT:-12345}"
NET="${SITE_NET:-site-net}"
ENV_FILE="${OVERPASS_ENV_FILE:-/etc/site-analyst.env}"
STATE_DIR="${OVERPASS_STATE_DIR:-/var/lib/site-analyst}"
SETUP="${OVERPASS_SETUP:-$HERE/setup-overpass.sh}"
STATUS="$STATE_DIR/overpass.status"
TAIL="$STATE_DIR/overpass.tail"
ATTEMPT="$STATE_DIR/overpass.attempt"
RECOVERED="$STATE_DIR/overpass.recovered"
BUILT="$STATE_DIR/overpass.built"
# When a rebuild was last launched, so the hour it is launched in launches one.
REBUILD="$STATE_DIR/overpass.rebuild"
# The whole-State build was killed for memory on this host (see state 2): it
# holds the signature of the setup script that was tried, and setup keeps to
# Greater Sydney while it is that script still.
TOO_BIG="$STATE_DIR/overpass.nsw-too-big"
# Which extract the database was built from (written by setup-overpass.sh),
# and the box it covers as south,west,north,east, which the app reads at
# /hostinfo/overpass.coverage: outside it the local Overpass answers an empty
# JSON that is not the truth, so the app asks the public mirrors instead.
EXTRACT="$STATE_DIR/overpass.extract"
COVERAGE="$STATE_DIR/overpass.coverage"
DEFAULT_REGION_URL=https://download.bbbike.org/osm/bbbike/Sydney/Sydney.osm.pbf
# The publishers cut their extracts daily and nothing here needs the map of
# the day: weekly. 16:00 UTC is ~02:00-03:00 in Sydney, either side of
# daylight saving.
REFRESH_DAYS="${OVERPASS_REFRESH_DAYS:-7}"
REFRESH_HOUR_UTC="${OVERPASS_REFRESH_HOUR_UTC:-16}"
VOLUME="${OVERPASS_VOLUME:-/var/lib/overpass-nsw}"
LOG="${OVERPASS_LOG:-/var/log/site-analyst-overpass.log}"
# The app reaches Overpass by container name on the shared docker network —
# publishing to the host loopback is not reachable from another container.
LOCAL_URL="http://${NAME}/api/interpreter"

mkdir -p "$STATE_DIR"
say() { echo "[$(date -Is)] overpass: $*" | tee -a "$LOG"; }

# Short, non-sensitive status string — this is served publicly.
free_gb() { df --output=avail -BG / | tail -1 | tr -dc '0-9'; }
set_status() { printf 'disk=%sG %s\n' "$(free_gb)" "$1" > "$STATUS"; }

# Which extract the database holds, in a word: the whole State, Greater
# Sydney, or another someone named. Before setup recorded its extract, it
# always built Greater Sydney.
extract_url() {
  url=$(head -n 1 "$EXTRACT" 2>/dev/null || true)
  [ -n "$url" ] || url="$DEFAULT_REGION_URL"
  printf '%s\n' "$url"
}
extract_word() {
  case "$1" in
    nsw|*[Nn]ew[-_][Ss]outh[-_][Ww]ales*) echo nsw ;;
    */osm/bbbike/Sydney/*) echo sydney ;;
    *) echo other ;;
  esac
}

# Setup, detached, with its outcome recorded so a failure is visible at
# /api/version. A setup that could not download its extract leaves what is
# running as it is, and the next pass says "serving" again over the failure,
# which is the truth of it; the log has the rest.
launch_setup() {
  setsid bash -c "
    if bash '$SETUP' >>'$LOG' 2>&1; then
      printf 'disk=%sG building\n' \"\$(df --output=avail -BG / | tail -1 | tr -dc '0-9')\" > '$STATUS'
    else
      printf 'disk=%sG setup-failed\n' \"\$(df --output=avail -BG / | tail -1 | tr -dc '0-9')\" > '$STATUS'
    fi" >/dev/null 2>&1 &
}

# Why the container is unhappy. Its log is the only place that says so, and
# the host log file is unreachable from anywhere else, so keep a short
# sanitised tail for /api/version. Overpass logs no credentials.
# Age of the built database, in whole days.
db_age_days() {
  if [ ! -f "$BUILT" ]; then echo 0; return; fi
  echo $(( ( $(date +%s) - $(stat -c %Y "$BUILT") ) / 86400 ))
}

save_tail() {
  docker logs --tail 6 "$NAME" 2>&1 | tr '\n' ' ' \
    | tr -cd '[:alnum:]:/._ ()-' | tail -c 240 > "$TAIL" 2>/dev/null || true
}

# The box an extract covers, south,west,north,east. Each extract
# setup-overpass.sh may build is listed with the bounds its publisher states
# (BBBike's Sydney page: -34.058,150.827 to -33.681,151.328). An extract not
# listed is read from the downloaded file's header with osmium, where the host
# has it; otherwise its coverage stays unknown, which is safe: the app then
# just does not believe an empty local answer.
coverage_of() {
  case "$1" in
    *[Nn]ew[-_][Ss]outh[-_][Ww]ales*) echo "$OSM_EXTRACT_NSW_BOX" ;;
    */osm/bbbike/Sydney/*) echo '-34.058,150.827,-33.681,151.328' ;;
    *)
      if command -v osmium >/dev/null 2>&1 && [ -f "$VOLUME/planet.osm.pbf" ]; then
        # header.boxes reads "(minlon,minlat,maxlon,maxlat)"
        osmium fileinfo -g header.boxes "$VOLUME/planet.osm.pbf" 2>/dev/null | head -1 \
          | tr -d '() ' | awk -F, 'NF == 4 { print $2 "," $1 "," $4 "," $3 }'
      fi ;;
  esac
}

# Publish the coverage of the extract that is serving; rewritten only when it
# changes, and removed when it cannot be known rather than left saying the
# wrong thing.
write_coverage() {
  box=$(coverage_of "$(extract_url)" || true)
  if [ -z "$box" ]; then
    rm -f "$COVERAGE"
    return 0
  fi
  if [ "$(cat "$COVERAGE" 2>/dev/null)" != "$box" ]; then
    printf '%s\n' "$box" > "$COVERAGE.tmp" && mv -f "$COVERAGE.tmp" "$COVERAGE"
    say "coverage of the local extract: $box"
  fi
}

# What the last pass, or a setup it launched, left: a setup that failed says so
# there, and a pass that only waits must not paper over it.
prev=$(cat "$STATUS" 2>/dev/null || true)

# Leave a breadcrumb immediately: if the status never advances past this, the
# script is running but dying early, which is not the same as never running.
set_status "pass-start"

docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

exists=$(docker ps -a --filter "name=^/${NAME}$" --format '{{.Names}}')

# --- state 1: not installed yet -------------------------------------------
if [ -z "$exists" ]; then
  # A setup already under way (downloading the extract, before any container)
  # is left to finish. Otherwise retry at most hourly: the usual cause is free
  # disk, which someone may fix.
  if [ -f "$ATTEMPT" ] && [ -z "$(find "$ATTEMPT" -mmin +60)" ]; then
    case "$prev" in
      *setup-failed*|*setup-blocked*) set_status "${prev#* }" ;;
      *) set_status "installing" ;;
    esac
    exit 0
  fi
  avail=$(free_gb)
  if [ "$avail" -lt 12 ]; then
    set_status "setup-blocked:needs-12G"
    say "cannot install: only ${avail}G free on / (needs 12G)"
    touch "$ATTEMPT"
    exit 0
  fi
  touch "$ATTEMPT"
  set_status "installing"
  say "no container — launching setup (downloads the extract, then builds)"
  launch_setup
  exit 0
fi
rm -f "$ATTEMPT"

# --- state 2: installed — keep it up and on the network --------------------
# Report what docker actually thinks of the container. exit=137 with oom=true
# is the kernel killing the database build for memory — the one failure mode
# that no amount of retrying fixes.
read -r cstate code oom < <(docker inspect \
  -f '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$NAME" 2>/dev/null || echo '? ? ?')

# Crash loop. The usual cause is an interrupted first init leaving a half-built
# database in the volume: init mode then fails identically on every restart.
# Recover once, unattended — wipe the volume and re-initialise. If that does
# not take, stop and leave the evidence rather than churning forever.
if [ "$cstate" = "restarting" ] || { [ "$cstate" = "exited" ] && [ "$code" != "0" ]; }; then
  save_tail
  # Retry once per setup configuration: a changed setup script is a genuinely
  # new attempt, while an unchanged one would just fail the same way.
  sig=$(sha1sum "$SETUP" 2>/dev/null | cut -c1-12)
  # The whole-State build killed for memory is the one failure a clean
  # re-init repeats exactly. Go back to Greater Sydney, which this host built
  # before, rather than leave the server with no Overpass of its own: setup
  # reads the mark and keeps to Sydney until the setup script changes.
  # Docker's own OOMKilled is of the container's first process, which here is
  # a shell: it is update_database that is killed, the shell says "Killed" in
  # the log and exits 1. So the log is read as well.
  if docker logs --tail 20 "$NAME" 2>&1 | grep -q 'Killed'; then oom=true; fi
  set_status "ctr=$cstate exit=$code oom=$oom"
  if [ "$oom" = "true" ] && [ "$(extract_word "$(extract_url)")" = "nsw" ] \
     && [ "$(cat "$TOO_BIG" 2>/dev/null)" != "$sig" ]; then
    say "the whole-State build was killed for memory — going back to Greater Sydney"
    printf '%s' "$sig" > "$TOO_BIG"
    rm -f "$RECOVERED"
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    launch_setup
    exit 0
  fi
  if [ "$(cat "$RECOVERED" 2>/dev/null)" = "$sig" ]; then
    say "still failing after a clean re-init (exit $code) — not retrying until setup changes"
    exit 0
  fi
  say "crash loop (exit $code) — wiping the half-built database, re-initialising once"
  printf '%s' "$sig" > "$RECOVERED"
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  find "${VOLUME:?}" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null || true
  launch_setup
  exit 0
fi

if [ "$cstate" != "running" ]; then
  say "container is $cstate — starting it"
  docker start "$NAME" >/dev/null 2>&1 || true
fi
docker network connect "$NET" "$NAME" >/dev/null 2>&1 || true

# --- state 3: ready? -------------------------------------------------------
probe=$(curl -s --max-time 20 "http://127.0.0.1:${PORT}/api/interpreter" \
  --data 'data=[out:json][timeout:15];node(-33.9125,151.1000,-33.9105,151.1040)["highway"="bus_stop"];out 2;' 2>/dev/null)
case "$probe" in
  \{*) ;;                                   # JSON — the database is serving
  *) set_status "ctr=$cstate exit=$code oom=$oom"; save_tail; exit 0 ;;
esac

have=$(extract_word "$(extract_url)")
set_status "serving age=$(db_age_days)d extract=$have"
# Healthy now, so make it survive reboots (setup deliberately used on-failure).
docker update --restart unless-stopped "$NAME" >/dev/null 2>&1 || true
[ -f "$BUILT" ] || touch "$BUILT"
write_coverage

# Is the extract serving the one setup would build today? It is not on the
# night after the default changed (Greater Sydney serving, the whole State
# wanted), nor after someone named another in REGION_URL.
wanted=$(bash "$SETUP" --which 2>/dev/null | head -n 1 || true)
differs=false
if [ -n "$wanted" ]; then
  want=$(extract_word "$wanted")
  if [ "$want" != "$have" ] || { [ "$want" = "other" ] && [ "$wanted" != "$(extract_url)" ]; }; then
    differs=true
  fi
fi

# Scheduled rebuild. The extract carries no diff stream, so the only way the
# data stays accurate is to rebuild it periodically, weekly; and a database of
# another extract than the one wanted is rebuilt at the same hour, without
# waiting out its week. In the small hours Sydney time: setup downloads the
# new extract first and stops this database only once the file is whole, then
# the build takes the local Overpass offline (queries fall back to the public
# mirrors meanwhile, so sheets keep generating, just slower). The age starts
# again when setup clears the old database, so a download that failed is
# tried again the next night.
if { [ "$(db_age_days)" -ge "$REFRESH_DAYS" ] || [ "$differs" = true ]; } \
   && [ "$(date -u +%H)" = "$REFRESH_HOUR_UTC" ] \
   && [ -z "$(find "$REBUILD" -mmin -120 2>/dev/null)" ]; then
  if [ "$differs" = true ]; then
    say "the database holds $have and $(extract_word "$wanted") is wanted — rebuilding"
  else
    say "extract is $(db_age_days)d old — rebuilding from a fresh download"
  fi
  touch "$REBUILD"
  set_status "refreshing"
  rm -f "$RECOVERED"                # a refresh re-arms crash recovery too
  launch_setup
  exit 0
fi

if grep -q '^OVERPASS_LOCAL=' "$ENV_FILE" 2>/dev/null; then
  exit 0                                    # already wired up — nothing to do
fi
say "database is serving — pointing the app at $LOCAL_URL"
printf 'OVERPASS_LOCAL=%s\n' "$LOCAL_URL" >> "$ENV_FILE"
exit 10
