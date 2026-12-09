#!/usr/bin/env bash
# The two installs nobody can watch: the server's own Overpass and its own
# Valhalla, walked through their states with docker, curl and df stubbed out.
# The real deploy/ensure-*.sh and deploy/setup-*.sh run; nothing is downloaded,
# no container starts.
#
#   bash test/ensure-osm.sh
#
# What is held to:
#   - nothing installed: setup is launched, once, and the status says so
#   - built and answering: the app is pointed at it (exit 10), once
#   - a database of Greater Sydney where the whole State is wanted is rebuilt
#     at the rebuild hour, from a file downloaded BEFORE the old database is
#     touched, and its coverage is NSW's box only once the new one answers
#   - an extract that cannot be downloaded leaves what is running running
#   - a host with too little memory keeps to Greater Sydney, and one whose
#     whole-State build is killed for memory goes back to it
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin"
fail=0
ok()  { echo "  ok    $1"; }
bad() { echo "  FAIL  $1"; fail=1; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }

# docker: a container that is there when $T/ctr is, in the state that file says.
cat > "$T/bin/docker" <<EOF
#!/usr/bin/env bash
echo "\$*" >> "$T/calls"
case "\$1" in
  ps)      [ -f "$T/ctr" ] && echo present ;;
  inspect) cat "$T/ctr" 2>/dev/null || exit 1 ;;
  rm)      rm -f "$T/ctr" ;;
  run)     printf '%s\n' "\$@" > "$T/ran"; echo 'running 0 false' > "$T/ctr" ;;
  logs)    cat "$T/logs" 2>/dev/null || echo 'a line of the container log' ;;
esac
exit 0
EOF
# curl: a download is $T/download when there is one, a probe answers $T/probe.
cat > "$T/bin/curl" <<EOF
#!/usr/bin/env bash
out=
for ((i = 1; i <= \$#; i++)); do
  if [ "\${!i}" = "-o" ]; then j=\$((i + 1)); out="\${!j}"; fi
done
if [ -n "\$out" ]; then
  [ -f "$T/download" ] || exit 22
  cp "$T/download" "\$out"
  exit 0
fi
case " \$* " in *" -sfIL "*) [ -f "$T/download" ]; exit \$? ;; esac
cat "$T/probe" 2>/dev/null
exit 0
EOF
printf '#!/usr/bin/env bash\necho Avail; echo " 100G"\n' > "$T/bin/df"
chmod +x "$T/bin/docker" "$T/bin/curl" "$T/bin/df"

HOUR=$(date -u +%H)
OTHER_HOUR=$(printf '%02d' $(( (10#$HOUR + 5) % 24 )))
export PATH="$T/bin:$PATH" OSM_EXTRACT_MIN_BYTES=10

# Start a scene afresh: no container, no state, nothing downloaded.
scene() {
  rm -rf "$T/state" "$T/vol" "$T/vol-src" "$T/ctr" "$T/ran" "$T/calls" "$T/probe" "$T/download" "$T/env" "$T/logs"
  mkdir -p "$T/state"; : > "$T/env"; : > "$T/calls"
}
# A setup launched detached has finished when it has said how it went.
settled() {
  for _ in $(seq 100); do
    grep -Eq 'building|setup-failed' "$T/state/$1.status" 2>/dev/null && return 0
    sleep 0.1
  done
  return 1
}
status() { cut -d' ' -f2- "$T/state/$1.status" 2>/dev/null; }

# ---------------------------------------------------------------- valhalla --
echo "valhalla"
valhalla() {
  VALHALLA_ENV_FILE="$T/env" VALHALLA_STATE_DIR="$T/state" VALHALLA_VOLUME="$T/vol" \
  VALHALLA_LOG="$T/log" VALHALLA_MIN_MB=0 VALHALLA_MIN_FREE_MB=0 "$@" bash "$ROOT/deploy/ensure-valhalla.sh" >/dev/null 2>&1
}

scene
printf '[a stand-in for the extract]' > "$T/download"
valhalla env; rc=$?
check "nothing installed: setup is launched" '[ $rc = 0 ] && settled valhalla && [ "$(status valhalla)" = building ]'
check "the container is started from the extract it downloaded" \
  'grep -qx "$T/vol:/custom_files" "$T/ran" && [ -s "$T/vol/nsw.osm.pbf" ] && grep -q openstreetmap "$T/state/valhalla.extract"'
check "with elevation, the country's rules and the speed limits" \
  'grep -qx build_elevation=True "$T/ran" && grep -qx build_admins=True "$T/ran" && grep -qx use_default_speeds_config=True "$T/ran"'

valhalla env; rc=$?
check "building, not answering: the app is left as it is" '[ $rc = 0 ] && [ ! -s "$T/env" ] && [ "$(status valhalla)" = "ctr=running exit=0 oom=false" ]'

echo '{"features":[{"geometry":{"type":"Polygon"}}]}' > "$T/probe"
valhalla env; rc=$?
check "answering: the app is pointed at it and redeployed" \
  '[ $rc = 10 ] && [ "$(cat "$T/env")" = "VALHALLA_LOCAL=http://valhalla-nsw:8002" ] && [ "$(status valhalla)" = "serving age=0d" ]'
valhalla env; rc=$?
check "and only once" '[ $rc = 0 ] && [ "$(wc -l < "$T/env")" = 1 ]'

: > "$T/calls"
valhalla env VALHALLA_REFRESH_DAYS=0 VALHALLA_REFRESH_HOUR_UTC="$OTHER_HOUR"
check "old tiles wait for the rebuild hour" '! grep -q "^run" "$T/calls"'
rm -f "$T/download"
valhalla env VALHALLA_REFRESH_DAYS=0 VALHALLA_REFRESH_HOUR_UTC="$HOUR"; settled valhalla
check "a rebuild whose extract cannot be had leaves the tiles serving" \
  '[ "$(status valhalla)" = setup-failed ] && [ -f "$T/ctr" ] && ! grep -q "^rm " "$T/calls" && [ -s "$T/vol/nsw.osm.pbf" ]'
: > "$T/calls"
valhalla env VALHALLA_REFRESH_DAYS=0 VALHALLA_REFRESH_HOUR_UTC="$HOUR"
check "and is not launched twice in its hour" '! grep -q "^pull" "$T/calls" && [ "$(status valhalla)" = "serving age=0d" ]'

scene
valhalla env VALHALLA_MIN_MB=99999999
check "a host with too little memory is not built on, and says so" \
  '[ "$(status valhalla)" = "setup-blocked:needs-4G-ram" ] && ! grep -q "^pull" "$T/calls"'
scene
valhalla env VALHALLA_MIN_FREE_MB=99999999
check "nor one with too little of it free just now, which is tried again" \
  '[ "$(status valhalla)" = "setup-blocked:needs-3G-free-ram" ] && ! grep -q "^pull" "$T/calls"'

scene
printf '[a stand-in for the extract]' > "$T/download"
echo 'exited 137 true' > "$T/ctr"
valhalla env; settled valhalla
check "a build that died is set up afresh" 'grep -q "^run" "$T/calls"'
echo 'exited 137 true' > "$T/ctr"; : > "$T/calls"
valhalla env
check "once, and then left with its evidence" '! grep -q "^run" "$T/calls" && [ "$(status valhalla)" = "ctr=exited exit=137 oom=true" ]'

# ---------------------------------------------------------------- overpass --
echo "overpass"
overpass() {
  OVERPASS_ENV_FILE="$T/env" OVERPASS_STATE_DIR="$T/state" OVERPASS_VOLUME="$T/vol" \
  OVERPASS_LOG="$T/log" OVERPASS_NSW_MIN_MB=0 "$@" bash "$ROOT/deploy/ensure-overpass.sh" >/dev/null 2>&1
}
SYDNEY_BOX='-34.058,150.827,-33.681,151.328'
NSW_BOX=$(. "$ROOT/deploy/osm-extract.sh"; echo "$OSM_EXTRACT_NSW_BOX")

# The server as it stands: Greater Sydney built before setup recorded its
# extract, answering, the app pointed at it.
sydney_serving() {
  scene
  echo 'running 0 false' > "$T/ctr"
  echo '{"elements":[]}' > "$T/probe"
  echo 'OVERPASS_LOCAL=http://overpass-nsw/api/interpreter' > "$T/env"
  mkdir -p "$T/vol"; echo old > "$T/vol/nodes.bin"
}

sydney_serving
overpass env OVERPASS_REFRESH_HOUR_UTC="$OTHER_HOUR"; rc=$?
check "Greater Sydney serving: said, with its coverage" \
  '[ $rc = 0 ] && [ "$(status overpass)" = "serving age=0d extract=sydney" ] && [ "$(cat "$T/state/overpass.coverage")" = "$SYDNEY_BOX" ]'
check "the whole State waits for the rebuild hour" '! grep -q "^pull" "$T/calls"'

overpass env OVERPASS_REFRESH_HOUR_UTC="$HOUR"; settled overpass
check "at the hour, an extract that cannot be had leaves Sydney serving" \
  '[ "$(status overpass)" = setup-failed ] && [ -f "$T/ctr" ] && [ -f "$T/vol/nodes.bin" ] && [ "$(cat "$T/state/overpass.coverage")" = "$SYDNEY_BOX" ]'

sydney_serving
printf '[a stand-in for the extract]' > "$T/download"
overpass env OVERPASS_REFRESH_HOUR_UTC="$HOUR"; settled overpass
check "with the extract had, the whole State is built from the file, flushing early" \
  '[ "$(status overpass)" = building ] && grep -qx "OVERPASS_PLANET_URL=file:///src/nsw.osm.pbf" "$T/ran" && grep -qx "OVERPASS_FLUSH_SIZE=4" "$T/ran" && grep -qx "$T/vol-src:/src:ro" "$T/ran" && [ -s "$T/vol-src/nsw.osm.pbf" ]'
check "the old database is gone, and so is what it covered" '[ ! -e "$T/vol/nodes.bin" ] && [ ! -e "$T/state/overpass.coverage" ]'
rm -f "$T/probe"; : > "$T/calls"
overpass env OVERPASS_REFRESH_HOUR_UTC="$HOUR"
check "while it builds nothing is launched again and no coverage is said" \
  '! grep -q "^pull" "$T/calls" && [ ! -e "$T/state/overpass.coverage" ] && [ "$(status overpass)" = "ctr=running exit=0 oom=false" ]'
echo '{"elements":[]}' > "$T/probe"
overpass env OVERPASS_REFRESH_HOUR_UTC="$HOUR"; rc=$?
check "answering: the whole State, with NSW's box as its coverage" \
  '[ $rc = 0 ] && [ "$(status overpass)" = "serving age=0d extract=nsw" ] && [ "$(cat "$T/state/overpass.coverage")" = "$NSW_BOX" ] && ! grep -q "^pull" "$T/calls"'

# As it happens: docker says the shell exited 1 and was not killed, and only
# the container's log says what was.
echo 'restarting 1 false' > "$T/ctr"; : > "$T/calls"
echo '/app/bin/init_osm3s.sh: line 44:  1878 Killed   | update_database' > "$T/logs"
overpass env; settled overpass; rm -f "$T/logs"
check "a whole-State build killed for memory goes back to Greater Sydney" \
  'grep -q "bbbike/Sydney" "$T/ran" && grep -q "bbbike/Sydney" "$T/state/overpass.extract"'
echo '{"elements":[]}' > "$T/probe"; : > "$T/calls"
overpass env OVERPASS_REFRESH_HOUR_UTC="$HOUR"
check "and stays there, without trying the State again each night" \
  '[ "$(status overpass)" = "serving age=0d extract=sydney" ] && ! grep -q "^pull" "$T/calls"'

sydney_serving
printf '[a stand-in for the extract]' > "$T/download"
overpass env OVERPASS_NSW_MIN_MB=99999999 OVERPASS_REFRESH_HOUR_UTC="$HOUR"
check "a host with too little memory keeps Greater Sydney" \
  '[ "$(status overpass)" = "serving age=0d extract=sydney" ] && ! grep -q "^pull" "$T/calls"'

scene
printf '[a stand-in for the extract]' > "$T/download"
overpass env; settled overpass
check "nothing installed: the whole State is set up" \
  '[ "$(status overpass)" = building ] && grep -qx "OVERPASS_PLANET_URL=file:///src/nsw.osm.pbf" "$T/ran"'
echo '{"elements":[]}' > "$T/probe"
overpass env; rc=$?
check "answering: the app is pointed at it and redeployed" \
  '[ $rc = 10 ] && [ "$(cat "$T/env")" = "OVERPASS_LOCAL=http://overpass-nsw/api/interpreter" ]'

[ $fail = 0 ] && echo "ensure-osm: both installs walk their states, and neither takes down what answers before its replacement is whole"
exit $fail
