#!/usr/bin/env bash
# Auto-deploy: rebuild + restart when origin/main has new commits.
# Installed by deploy/install-autodeploy.sh; runs from cron every 5 minutes.
set -euo pipefail

# --- say what this pass did, including when it died ------------------------
#
# This ran blind for six days once. An expired credential made `git fetch` fail
# on the first command, `set -e` ended the pass there, and nothing downstream
# wrote anything — so /api/version went on serving the domain and Overpass
# lines earlier passes had left behind, looking exactly like a healthy server,
# while every five minutes another identical `fatal:` went into a log on a host
# nobody had logged into for a fortnight. A deployer that cannot report its own
# death is a deployer nobody notices has died.
#
# A trap rather than a line at the end, because `set -e` exits from wherever
# the failure is and where it got to is the thing worth knowing. The timestamp
# matters as much as the text: "up-to-date" from a deployer that stopped
# running last week reads no differently from one that ran a minute ago.
STATUS_DIR=/var/lib/site-analyst
mkdir -p "$STATUS_DIR"
STAGE=start
on_exit() {
  rc=$?
  # UTC and no offset: the app strips punctuation from this before publishing
  # it, and a +00:00 would come out the other side as digits run together.
  when=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  {
    if [ "$rc" -eq 0 ]; then printf '%s %s\n' "$STAGE" "$when"
    else printf 'FAILED %s rc=%s %s\n' "$STAGE" "$rc" "$when"
    fi
  } > "$STATUS_DIR/deploy.status" 2>/dev/null || true
}
trap on_exit EXIT

cd /opt/site-analyst

FORCE=""
[ "${1:-}" = "--force" ] && FORCE=1

STAGE=fetch
git fetch origin main --quiet

# The real domain in front of the app. Idempotent, and a no-op on any host
# where Caddy is not what is answering.
STAGE=domain
if [ -f deploy/ensure-domain.sh ]; then
  chmod +x deploy/ensure-domain.sh
  deploy/ensure-domain.sh || true
fi

# Local Overpass: install it, keep it up, and switch the app over once its
# database is serving. Exit 10 = it just changed the env, so redeploy now.
STAGE=overpass
if [ -f deploy/ensure-overpass.sh ]; then
  chmod +x deploy/ensure-overpass.sh
  rc=0; deploy/ensure-overpass.sh || rc=$?
  if [ "$rc" = 10 ]; then FORCE=1; fi
fi
# Local Valhalla, the same way: the walking catchments and the journeys from
# the server's own, once its tiles are built and answering.
STAGE=valhalla
if [ -f deploy/ensure-valhalla.sh ]; then
  chmod +x deploy/ensure-valhalla.sh
  rc=0; deploy/ensure-valhalla.sh || rc=$?
  if [ "$rc" = 10 ]; then FORCE=1; fi
fi
# A container that is not there is as good a reason to deploy as a commit that
# is. Without this, one failed `docker run` leaves nothing serving and the pass
# after it makes that permanent: HEAD already matches origin/main, so it reports
# "up-to-date" and exits, and the site stays down until somebody goes looking.
STAGE=container
if ! docker inspect -f '{{.State.Running}}' site-analyst 2>/dev/null | grep -qx true; then
  echo "[$(date -Is)] container is not running — deploying regardless of origin"
  FORCE=1
fi

LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
if [ -z "$FORCE" ] && [ "$LOCAL" = "$REMOTE" ]; then
  STAGE="up-to-date ${LOCAL:0:9}"
  exit 0
fi

# Do not cut the ground out from under a running job — a sheet takes 1-3
# minutes and the queue is in memory, so replacing the container loses it.
# Wait for a quiet moment, but not forever: after ~30 minutes deploy anyway.
DEFER=/var/lib/site-analyst/deploy.deferred
if [ -z "${UPDATE_REEXEC:-}" ] && curl -sf --max-time 5 http://127.0.0.1:3100/api/version 2>/dev/null | grep -q '"busy":true'; then
  n=$(( $(cat "$DEFER" 2>/dev/null || echo 0) + 1 ))
  if [ "$n" -le 6 ]; then
    echo "$n" > "$DEFER"
    echo "[$(date -Is)] job in progress — deferring deploy (${n}/6)"
    STAGE="deferred ${n}/6"
    exit 0
  fi
  echo "[$(date -Is)] job still in progress after ${n} passes — deploying anyway"
fi
rm -f "$DEFER"

echo "[$(date -Is)] deploying ${REMOTE:0:9} (was ${LOCAL:0:9})"
WAS=$(git rev-parse HEAD:deploy/update.sh 2>/dev/null || true)
git reset --hard origin/main --quiet

# The reset has just replaced this very file, and the shell goes on running the
# copy it opened: everything below would be the OLD deployer deploying the new
# code. A setting added to the `docker run` further down then reaches nobody.
# The pass that brought MIRROR started the container without it, reported
# "deployed", and every pass after found nothing to do. So when the deployer
# itself changed, the new one takes over from here, once. It skips the wait for
# a quiet moment, which this pass has already had.
if [ -z "${UPDATE_REEXEC:-}" ] && [ "$WAS" != "$(git rev-parse HEAD:deploy/update.sh)" ]; then
  echo "[$(date -Is)] the deployer itself changed: handing over to the new one"
  STAGE="handover ${REMOTE:0:9}"
  UPDATE_REEXEC=1 exec bash "$PWD/deploy/update.sh" --force
fi

# Secrets live outside the repo.
set -a; . /etc/site-analyst.env; set +a

NET="${SITE_NET:-site-net}"
docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

# Generated sheets and the OSM disk cache live on the host, not inside the
# container. Without this every pass through here threw away both: the PDF a
# visitor was seconds from downloading, and the cached Overpass answers that
# are what keep sheets generating while Overpass is down. A deploy is not
# supposed to cost anybody their drawing.
OUT="${SITE_OUT:-/var/lib/site-analyst/out}"
mkdir -p "$OUT"

STAGE="build ${REMOTE:0:9}"
docker build -q --build-arg GIT_SHA="$REMOTE" -t site-analyst .
STAGE="run ${REMOTE:0:9}"
docker rm -f site-analyst >/dev/null 2>&1 || true
# Every comment about this command stays above it. A comment inside a
# backslash continuation parses clean under `bash -n` and then truncates the
# command at runtime: the shell takes the rest of that physical line as comment
# and ends the command at its unescaped newline. It did exactly that here, and
# what fell off the end was the operator code, the API key, both volumes and the
# image name — with `docker rm -f` already run on the line above, the next
# deploy would have taken the container away and had nothing to put back.
#
# ADMIN_CODE opens /status, and nothing else does. Unset, the ops view has no
# code that opens it. GOOGLE_MAPS_API_KEY (and its signing secret, if the
# project has one) gives slide 12 its Street View frames; unset, the slide
# reads the open frames alone. The same key gives every sheet its aerial
# photograph from Google's satellite tiles (its project needs the Map Tiles
# API), with NSW Imagery behind them. AERIAL_SOURCE=six-first asks NSW
# Imagery first instead; AERIAL_SOURCE=six is NSW Imagery alone.
#
# ACCESS_CODE is optional now that accounts are the way in; set, it is the
# office's code and carries the subscription. The STRIPE_ settings switch on
# the subscription and single sites (see src/billing.ts); unset, the free side
# works alone. SUBSCRIPTION_EMAILS gives accounts the subscription without
# charge, and the two _LABELs are what the plans page says each costs.
#
# EMAIL_FROM with either SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS (a mailbox
# of your own, Namecheap Private Email say) or RESEND_API_KEY switches on the
# two emails the server sends — the sign-up's verification link and the
# password-reset link (src/email.ts); SMTP wins when both are set. Unset,
# accounts count as verified and the reset form says it cannot send.
#
# REFUND_EMAIL is where a refund made from the profile page is reported
# (src/email.ts); unset, SITE_ANALYSIS_CONTACT when it is an email address.
# ACCOUNT_RETENTION_DAYS is how long a drawing an account asked for is kept
# (default 7; anyone else's, a day).
#
# TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY switch on the human check at
# sign-up, for a reset email, and at sign-in after a few wrong passwords
# (src/human.ts); unset, the forms work without it.
#
# WORKERS is how many sheets are drawn at once, each in its own process
# (src/worker.ts); unset, one, as the site has always run. PRINT_SLOTS bounds
# how many of them print at once, since a browser is a job's memory peak
# (default 2), and UPSTREAM_PER_HOST (default 16) or UPSTREAM_LIMITS
# ("host=n,host=n") what all of them together may ask of one outside service
# (src/lib/slots.ts). JOB_TIMEOUT_MS stops a job that has hung (default 20
# minutes). scripts/loadtest.ts says what a machine can take before raising
# WORKERS on it.
#
# UPSTREAM_DOWN (comma-separated hosts or host/service prefixes, e.g.
# "api.apps1.nsw.gov.au,mapprod3.environment.nsw.gov.au") treats those as
# down without asking them, for an announced maintenance window or a drill:
# sheets draw from the last answers kept and say so (src/lib/upstreams.ts).
# CACHE_GB caps the store of last answers (default 4, or a tenth of the disk
# if less), and nothing is kept there with less than CACHE_FLOOR_GB free
# (default 2). IMAGERY_CACHE_GB caps the aerial photographs kept by window
# apart from it (default 8; set it lower on a small disk). OVERPASS_LOCAL_BBOX
# ("south,west,north,east") says what the local Overpass's extract covers,
# over what deploy/ensure-overpass.sh publishes in /hostinfo.
# VALHALLA_LOCAL is written to the env file by deploy/ensure-valhalla.sh once
# the server's own Valhalla answers; VALHALLA_LOCAL_BBOX
# ("south,west,north,east") says what it is asked about, NSW's box unless set.
#
# SITE_ANALYSIS_CONTACT (an email or URL) is a direct contact for whoever
# operates this instance. Set, it is appended to the User-Agent every outbound
# request carries, sent as a From header, and listed first at
# /.well-known/security.txt (src/lib/http.ts, SECURITY.md); unset, the identity
# still names the tool and links the repo, and security.txt keeps its GitHub
# links.
#
# EDITOR_URL is where EDIT opens a finished PDF: Drawing Editor's own domain
# when unset; `off` takes EDIT off the page (src/server.ts).
# EDITOR_ELSEWHERE_URL is where EDIT opens it on a network that blocks that
# domain: the editor's github.io address when unset; `off` for none.
#
# MIRROR is the local copy of the map layers (src/mirror/, README "Local
# copies of the map layers"), kept on the output volume and fetched again on a
# schedule. `read`, the default here: drawings are made from the copies, where
# one exists and is not too old, and from the service otherwise. `verify`:
# every layer is copied and each answer a copy would give is held against the
# service's own, which is still what a drawing is made from. `copy`: copied,
# not compared. `off`: none of it. MIRROR_REGION ("minx,miny,maxx,maxy"
# in degrees) copies only that box, and MIRROR_MIN_FREE_GB (default 25) is the
# free disk below which copying stops.
docker run -d --name site-analyst --restart unless-stopped \
  --network "$NET" \
  -p 127.0.0.1:3100:3000 \
  -e ACCESS_CODE="${ACCESS_CODE:-}" \
  -e ADMIN_CODE="${ADMIN_CODE:-}" \
  -e STRIPE_SECRET_KEY="${STRIPE_SECRET_KEY:-}" \
  -e STRIPE_PRICE_ID="${STRIPE_PRICE_ID:-}" \
  -e STRIPE_SITE_PRICE_ID="${STRIPE_SITE_PRICE_ID:-}" \
  -e STRIPE_WEBHOOK_SECRET="${STRIPE_WEBHOOK_SECRET:-}" \
  -e SUBSCRIPTION_EMAILS="${SUBSCRIPTION_EMAILS:-}" \
  -e RESEND_API_KEY="${RESEND_API_KEY:-}" \
  -e EMAIL_FROM="${EMAIL_FROM:-}" \
  -e SMTP_HOST="${SMTP_HOST:-}" \
  -e SMTP_PORT="${SMTP_PORT:-}" \
  -e SMTP_USER="${SMTP_USER:-}" \
  -e SMTP_PASS="${SMTP_PASS:-}" \
  -e TURNSTILE_SITE_KEY="${TURNSTILE_SITE_KEY:-}" \
  -e TURNSTILE_SECRET_KEY="${TURNSTILE_SECRET_KEY:-}" \
  -e PRICE_LABEL="${PRICE_LABEL:-}" \
  -e SITE_PRICE_LABEL="${SITE_PRICE_LABEL:-}" \
  -e TFNSW_API_KEY="$TFNSW_API_KEY" \
  -e MAPILLARY_TOKEN="${MAPILLARY_TOKEN:-}" \
  -e GOOGLE_MAPS_API_KEY="${GOOGLE_MAPS_API_KEY:-}" \
  -e GOOGLE_MAPS_SIGNING_SECRET="${GOOGLE_MAPS_SIGNING_SECRET:-}" \
  -e AERIAL_SOURCE="${AERIAL_SOURCE:-}" \
  -e OVERPASS_LOCAL="${OVERPASS_LOCAL:-}" \
  -e SITE_ANALYSIS_CONTACT="${SITE_ANALYSIS_CONTACT:-}" \
  -e REFUND_EMAIL="${REFUND_EMAIL:-}" \
  -e ACCOUNT_RETENTION_DAYS="${ACCOUNT_RETENTION_DAYS:-}" \
  -e WEB_OUT_BUDGET_MB="${WEB_OUT_BUDGET_MB:-4096}" \
  -e WORKERS="${WORKERS:-1}" \
  -e PRINT_SLOTS="${PRINT_SLOTS:-}" \
  -e UPSTREAM_PER_HOST="${UPSTREAM_PER_HOST:-}" \
  -e UPSTREAM_LIMITS="${UPSTREAM_LIMITS:-}" \
  -e JOB_TIMEOUT_MS="${JOB_TIMEOUT_MS:-}" \
  -e EDITOR_URL="${EDITOR_URL:-}" \
  -e EDITOR_ELSEWHERE_URL="${EDITOR_ELSEWHERE_URL:-}" \
  -e UPSTREAM_DOWN="${UPSTREAM_DOWN:-}" \
  -e CACHE_GB="${CACHE_GB:-}" \
  -e CACHE_FLOOR_GB="${CACHE_FLOOR_GB:-}" \
  -e IMAGERY_CACHE_GB="${IMAGERY_CACHE_GB:-}" \
  -e OVERPASS_LOCAL_BBOX="${OVERPASS_LOCAL_BBOX:-}" \
  -e VALHALLA_LOCAL="${VALHALLA_LOCAL:-}" \
  -e VALHALLA_LOCAL_BBOX="${VALHALLA_LOCAL_BBOX:-}" \
  -e MIRROR="${MIRROR:-read}" \
  -e MIRROR_REGION="${MIRROR_REGION:-}" \
  -e MIRROR_MIN_FREE_GB="${MIRROR_MIN_FREE_GB:-}" \
  -e MIRROR_MAX_AGE_DAYS="${MIRROR_MAX_AGE_DAYS:-}" \
  -v /var/lib/site-analyst:/hostinfo:ro \
  -v "$OUT":/app/out \
  site-analyst >/dev/null
# Health gate: report what actually came up, rather than assuming it did.
STAGE="health ${REMOTE:0:9}"
for _ in $(seq 1 30); do
  live=$(curl -sf --max-time 3 http://127.0.0.1:3100/api/version 2>/dev/null || true)
  case "$live" in *"${REMOTE:0:9}"*) break;; esac
  sleep 2
done
case "$live" in
  *"${REMOTE:0:9}"*) echo "[$(date -Is)] healthy on ${REMOTE:0:9}"
     STAGE="deployed ${REMOTE:0:9}";;
  # The pass carries on to the prune and exits 0, so without this the status
  # would say "deployed" about a container that never answered.
  *) echo "[$(date -Is)] WARNING: ${REMOTE:0:9} did not answer /api/version within 60s"
     STAGE="unhealthy ${REMOTE:0:9}"
     docker logs --tail 20 site-analyst 2>&1 | tail -20;;
esac

docker image prune -f >/dev/null
# The layer cache grows with every deploy and `image prune` does not touch it;
# on a 40GB disk it is what eventually starves the Overpass database.
docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
echo "[$(date -Is)] deployed ${REMOTE:0:9}"
