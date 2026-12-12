#!/usr/bin/env bash
# Stand the site up on a FRESH server, and move it there from the old one.
#
# install-autodeploy.sh assumes a host that is already serving: Docker and
# Caddy installed, the repo at /opt/site-analyst, a container to read the
# secrets out of. A new machine has none of that, and this is what gives it
# them. Ubuntu 22.04+ or Debian 12, as root. Three steps, each safe to repeat:
#
#   1. OLD_HOST=root@<old-ip> bash bootstrap.sh
#        Installs Docker, Caddy and the auto-deployer, copies the secrets file
#        and the sheets/accounts volume from the old server, builds and starts
#        the app, and prints an https://<ip>.sslip.io address to try it at.
#        The old server is only read from; it keeps serving the real domain.
#
#   2. OLD_HOST=root@<old-ip> bash bootstrap.sh cutover
#        Stops the app on the old server (and its deployer, which would start
#        it again), copies the volume once more so nobody who signed up in
#        between is lost, and restarts the app here on the final copy. Then
#        change the domain's two A records to this server's address.
#
#   3. bash bootstrap.sh finish
#        Once DNS points here: has Caddy fetch the certificate and checks the
#        real domain answers from this machine.
#
# Going back after step 2, on the OLD server:
#   mv /etc/cron.d/site-analyst-deploy.moved /etc/cron.d/site-analyst-deploy
#   docker start site-analyst
#
# Without OLD_HOST step 1 expects /etc/site-analyst.env to be there already
# (a brand-new install: write it by hand, README "Configuration").
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/samiabdulnour/au-site-analysis.git}"
APP_DIR=/opt/site-analyst
ENV_FILE=/etc/site-analyst.env
STATE_DIR=/var/lib/site-analyst
DOMAIN="${SITE_DOMAIN:-site-analyst.com}"
CADDYFILE=/etc/caddy/Caddyfile
UPSTREAM=127.0.0.1:3100
OLD_HOST="${OLD_HOST:-}"
STEP="${1:-setup}"

say() { echo "==> $*"; }
die() { echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root"

# This machine's public IPv4: the address the default route leaves by. A cloud
# server carries it on its own interface, so no outside service has to be asked;
# where it does not (an address translated in front of the machine), PUBLIC_IP says.
my_ip() { ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1; }
IP="${PUBLIC_IP:-$(my_ip)}"
[ -n "$IP" ] || die "could not work out this server's IPv4 address; pass PUBLIC_IP=<address>"
TRY_HOST="${IP//./-}.sslip.io"

# One connection's settings for every call to the old server. accept-new: its
# key is taken on first sight and held to after that. -n: ssh must not read
# this script's own input. The old server has to let this one in: either it
# takes a password, or you came here with `ssh -A` so your own key is offered.
SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=15)
old() { ssh -n "${SSH_OPTS[@]}" "$OLD_HOST" "$@"; }

# The volume: sheets people can still download, the job index, the accounts and
# the key that signs their sessions, the OSM cache. Not --delete: a second pass
# must not remove what this server has drawn since the first.
sync_volume() {
  old "command -v rsync >/dev/null" || die "cannot reach $OLD_HOST, or it has no rsync (there: apt-get install -y rsync)"
  mkdir -p "$STATE_DIR/out"
  rsync -a --info=stats1 -e "ssh ${SSH_OPTS[*]}" "$OLD_HOST:$STATE_DIR/out/" "$STATE_DIR/out/"
}

case "$STEP" in
# ---------------------------------------------------------------------------
setup)
  say "packages (docker, caddy, git, rsync, cron)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq docker.io caddy git rsync cron curl ca-certificates >/dev/null
  systemctl enable --now docker cron caddy >/dev/null 2>&1

  # Some providers' images ship with a firewall that lets in SSH and nothing
  # else; the site would build, start, and answer nobody.
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
    say "firewall: opening 80 and 443"
    ufw allow 80/tcp >/dev/null
    ufw allow 443/tcp >/dev/null
  fi

  say "the repo at $APP_DIR"
  if [ -d "$APP_DIR/.git" ]; then
    git -C "$APP_DIR" fetch origin main --quiet
  else
    git clone --quiet --branch main "$REPO_URL" "$APP_DIR"
  fi

  if [ -n "$OLD_HOST" ]; then
    if [ ! -f "$ENV_FILE" ]; then
      say "secrets from $OLD_HOST"
      old "cat $ENV_FILE" > "$ENV_FILE.tmp" || { rm -f "$ENV_FILE.tmp"; die "could not read $ENV_FILE on $OLD_HOST"; }
      [ -s "$ENV_FILE.tmp" ] || { rm -f "$ENV_FILE.tmp"; die "$ENV_FILE on $OLD_HOST is empty"; }
      # The old server's Overpass is not this one's, nor is its Valhalla. Left
      # in, the app would ask a database that is not built yet for every OSM
      # query before falling back; ensure-overpass.sh and ensure-valhalla.sh
      # write their lines again once this server's own answer.
      grep -v -e '^OVERPASS_LOCAL=' -e '^VALHALLA_LOCAL=' "$ENV_FILE.tmp" > "$ENV_FILE" || true
      rm -f "$ENV_FILE.tmp"
      chmod 600 "$ENV_FILE"
    fi
    say "sheets, accounts and caches from $OLD_HOST (first copy)"
    sync_volume
  fi
  [ -s "$ENV_FILE" ] || die "$ENV_FILE is missing: set OLD_HOST=root@<old-ip> to copy it, or write it by hand"
  chmod 600 "$ENV_FILE"

  # An address to try the site at before the domain moves, with a real
  # certificate. Appended once; ensure-domain.sh adds the domain itself on the
  # deployer's first pass.
  if ! grep -q "$TRY_HOST" "$CADDYFILE" 2>/dev/null; then
    say "caddy: $TRY_HOST -> $UPSTREAM"
    cp -a "$CADDYFILE" "$CADDYFILE.before-bootstrap" 2>/dev/null || true
    printf '\n# --- added by deploy/bootstrap.sh ---\n%s {\n\treverse_proxy %s\n}\n' "$TRY_HOST" "$UPSTREAM" >> "$CADDYFILE"
    if caddy validate --adapter caddyfile --config "$CADDYFILE" >/dev/null 2>&1; then
      systemctl reload caddy
    else
      cp -a "$CADDYFILE.before-bootstrap" "$CADDYFILE"
      echo "WARNING: caddy refused the edit; left as it was. The app still answers on $UPSTREAM." >&2
    fi
  fi

  say "auto-deployer (every 5 minutes) and the first build — this takes a few minutes"
  chmod +x "$APP_DIR"/deploy/*.sh
  cat > /etc/cron.d/site-analyst-deploy <<'EOF'
*/5 * * * * root /opt/site-analyst/deploy/update.sh >> /var/log/site-analyst-deploy.log 2>&1
EOF
  chmod 644 /etc/cron.d/site-analyst-deploy
  "$APP_DIR/deploy/update.sh" --force >> /var/log/site-analyst-deploy.log 2>&1 || true

  if live=$(curl -sf --max-time 10 "http://$UPSTREAM/api/version"); then
    say "running: $live"
  else
    tail -20 /var/log/site-analyst-deploy.log >&2 || true
    die "the app did not answer on $UPSTREAM — the log's last lines are above"
  fi
  cat <<EOF

Try it:   https://$TRY_HOST
          (generate a sheet, sign in with an existing account, download a PDF)
The local OpenStreetMap database installs itself over the next hour or two;
/api/version says "osm":"local" when it has.

When you are happy, at a quiet hour:
  OLD_HOST=$OLD_HOST bash $APP_DIR/deploy/bootstrap.sh cutover
EOF
  ;;

# ---------------------------------------------------------------------------
cutover)
  [ -n "$OLD_HOST" ] || die "set OLD_HOST=root@<old-ip>"
  curl -sf --max-time 10 "http://$UPSTREAM/api/version" >/dev/null || die "the app is not answering here; run the setup step first"

  say "stopping the app on $OLD_HOST (its deployer first, or it starts it again)"
  old "if [ -f /etc/cron.d/site-analyst-deploy ]; then mv /etc/cron.d/site-analyst-deploy /etc/cron.d/site-analyst-deploy.moved; fi; docker stop site-analyst >/dev/null"

  say "final copy of sheets and accounts"
  sync_volume

  # Accounts and the job index are read at start, so the copy is nothing to the
  # running process until it starts again.
  say "restarting the app here on the final copy"
  docker restart site-analyst >/dev/null
  for _ in $(seq 1 30); do
    curl -sf --max-time 3 "http://$UPSTREAM/api/version" >/dev/null && break
    sleep 2
  done
  curl -sf --max-time 3 "http://$UPSTREAM/api/version" >/dev/null || die "the app did not come back; to go back, see the top of this script"

  cat <<EOF

The old server has stopped serving. Now, at the domain's registrar, change
both A records ('@' and 'www') to:

    $IP

Then, once the change has spread (the old records were cached for 30 minutes):
  bash $APP_DIR/deploy/bootstrap.sh finish
EOF
  ;;

# ---------------------------------------------------------------------------
finish)
  seen=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}')
  [ "$seen" = "$IP" ] || die "$DOMAIN still resolves to ${seen:-nothing}, not $IP — wait and run this again"

  grep -qE "^[[:space:]]*${DOMAIN//./\\.}[[:space:],{]" "$CADDYFILE" || "$APP_DIR/deploy/ensure-domain.sh"
  # Caddy has been asking for this certificate since before the name pointed
  # here and backs off for hours between tries; a restart asks again now.
  say "caddy: fetching the certificate for $DOMAIN"
  systemctl restart caddy
  for _ in $(seq 1 30); do
    if live=$(curl -sf --max-time 5 --resolve "$DOMAIN:443:$IP" "https://$DOMAIN/api/version"); then
      say "https://$DOMAIN answers from this server: $live"
      echo "Done. Keep the old server for a week before cancelling it."
      exit 0
    fi
    sleep 4
  done
  die "https://$DOMAIN did not answer from here within two minutes: journalctl -u caddy -n 50"
  ;;

*) die "unknown step '$STEP' (setup | cutover | finish)";;
esac
