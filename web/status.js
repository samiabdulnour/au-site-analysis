/* The operator's view of what this server has been doing.

   /api/version is the public window and says only whether the thing is up.
   This one names the addresses people searched for and the reasons their
   sheets failed, so it takes the operator code and 403s for anyone else. */

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 10_000;

// ---- formatting ----------------------------------------------------------

function bytes(n) {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return n + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + units[i];
}

function duration(ms) {
  if (ms === null || ms === undefined) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return s + 's';
  return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
}

function uptime(sec) {
  if (sec < 3600) return Math.round(sec / 60) + ' min';
  if (sec < 86400) return (sec / 3600).toFixed(1) + ' h';
  return (sec / 86400).toFixed(1) + ' days';
}

/** Local clock, since whoever is reading this is looking for "just now". */
function clock(ts) {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return today ? t : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + t;
}

// ---- rendering -----------------------------------------------------------

/** The same hairline table the about page uses: a label column and a value. */
function deftable(host, rows) {
  host.innerHTML = '';
  for (const [k, v, cls] of rows) {
    const row = document.createElement('div');
    row.className = 'row';
    const kEl = document.createElement('div');
    kEl.className = 'k';
    kEl.textContent = k;
    const vEl = document.createElement('div');
    vEl.className = 'v' + (cls ? ' ' + cls : '');
    vEl.textContent = v;
    row.append(kEl, vEl);
    host.append(row);
  }
}

/* Cron runs the deployer every five minutes, so three missed passes is the
   point at which it has stopped rather than merely not run yet. */
const DEPLOY_STALE_SECONDS = 15 * 60;

/** The deployer's last pass, and whether it looks like there was one. */
function deployRow(dep) {
  if (!dep || !dep.text || dep.text === 'none')
    return ['deployer', 'no status, the deployer has not reported', 'warn'];
  const failed = /^FAILED/.test(dep.text);
  const stale = dep.ageSeconds === null || dep.ageSeconds > DEPLOY_STALE_SECONDS;
  const age = dep.ageSeconds === null ? 'age unknown' : uptime(dep.ageSeconds) + ' ago';
  // Stale is worth the same red as failed: a deployer that has stopped saying
  // anything is the case that went unnoticed for six days, and it says
  // something reassuring like "up-to-date" right up until someone checks when.
  return ['deployer', dep.text + ' · ' + age, failed || stale ? 'warn' : ''];
}

/* The local copies of the map layers (README, "Local copies of the map
   layers"): how many are held, what is being copied now, and how the copies'
   answers have compared with the services' own. */
function mirrorRows(m) {
  if (!m || m.mode === 'off') return [];
  if (m.unable) return [['map data copies', 'cannot run here: ' + m.unable, 'warn']];
  if (m.layers == null) return [['map data copies', m.mode + ' · no report yet']];
  const size = m.megabytes >= 1000 ? (m.megabytes / 1000).toFixed(1) + ' GB' : (m.megabytes || 0) + ' MB';
  const rows = [['map data copies',
    m.copied + ' of ' + m.layers + ' layers · ' + (m.features || 0).toLocaleString() + ' features · ' + size + ' · ' + m.mode
      + (m.failing ? ' · ' + m.failing + ' failing' : '') + (m.lowDisk ? ' · stopped, the disk is short' : ''),
    m.lowDisk ? 'warn' : '']];
  for (const c of m.copying || []) rows.push(['copying now', c]);
  for (const f of m.failingLayers || []) {
    rows.push(['not copying', f.layer + ' (' + f.service + ')' + (f.copied != null && f.of ? ' · ' + f.copied.toLocaleString() + ' of ' + f.of.toLocaleString() : '')
      + ' · ' + f.error + (f.nextTry ? ' · again ' + clock(f.nextTry) : ''), 'warn']);
  }
  for (const r of m.resting || []) rows.push(['resting', r.host + ' after ' + r.fails + ' failure' + (r.fails === 1 ? '' : 's')]);
  const b = m.buildings;
  if (b && (b.release || b.error || b.copying)) {
    rows.push(['buildings copy', b.release ? 'Overture ' + b.release + ' · ' + (b.rows || 0).toLocaleString() + ' footprints' : b.copying ? 'copying' : b.error, b.error ? 'warn' : '']);
  }
  const v = m.verify;
  if (v && v.checked) {
    rows.push(['copies compared', v.same + ' of ' + v.checked + ' answers the same as the service'
      + (v.reordered ? ' (' + v.reordered + ' in another order)' : '')
      + (v.liveFailed ? ' · ' + v.liveFailed + ' the service failed and a copy could have answered' : ''), v.same < v.checked ? 'warn' : '']);
  }
  return rows;
}

function renderServer(j) {
  const osm = j.osm.mode === 'local'
    ? 'local · ' + j.osm.state + (j.osm.setup && j.osm.setup !== 'none' ? ' · ' + j.osm.setup : '')
    : 'public mirrors';
  deftable($('server'), [
    ['version', j.sha.slice(0, 9)],
    ['uptime', uptime(j.uptimeSeconds)],
    deployRow(j.deploy),
    ['domain', j.domain],
    // The local database is what the site sheet's trees and driveways come
    // from, so "building" or "absent" is the difference between a full sheet
    // and a thin one, not just a slower one.
    ['openstreetmap', osm, j.osm.mode === 'local' && j.osm.state !== 'serving' ? 'warn' : ''],
    // The walking catchments and journeys: the server's own Valhalla, or the
    // public one. A sheet is the same from either; the public one is the
    // slower, and the one that is sometimes down.
    ...(j.routing ? [['routing', (j.routing.mode === 'local' ? 'local' : 'public server')
      + (j.routing.setup && j.routing.setup !== 'none' ? ' · ' + j.routing.setup : ''),
      j.routing.mode === 'local' && !/serving|refreshing/.test(j.routing.setup || '') ? 'warn' : '']] : []),
    // Whose photograph the sheets stand on and what stands behind it: Google's satellite tiles, with NSW Imagery
    // for the windows Google does not give. A key Google turns away is a setting to mend (the Map Tiles API on
    // the key's project): NSW Imagery then stands alone.
    ...(j.aerial ? [['aerial photograph', (j.aerial.source === 'google' ? 'Google' : 'NSW Imagery') + (j.aerial.state ? ' · ' + j.aerial.state : ''),
      /refused|did not answer/.test(j.aerial.state || '') ? 'warn' : '']] : []),
    ...mirrorRows(j.mirror),
    ['queue', j.queue.running + ' running, ' + j.queue.queued + ' waiting' + (j.queue.workers ? ' · ' + j.queue.workers + ' at once' : '')],
    // What the running jobs are queued behind, if anything: browsers to print
    // in, or requests to a host that is at its limit.
    ...Object.entries(j.queue.slots || {}).map(([k, v]) => [
      k.replace(/^host:/, ''), v.held + ' of ' + v.limit + (v.waiting ? ', ' + v.waiting + ' waiting' : ''), v.waiting ? 'warn' : '',
    ]),
    // Counts only: who the accounts are is Stripe's dashboard's business.
    ['accounts', j.accounts.total + ', ' + j.accounts.subscription + ' on the subscription'],
    // Refunds made from the profile page in the last 30 days.
    ...(j.refunds || []).map((r) => ['refund ' + r.status, r.email + ' · ' + (r.what === 'site' ? r.address : 'subscription') +
      ' · ' + new Date(r.at).toLocaleDateString('en-AU') + (r.reason ? ' · ' + r.reason : ''), '']),
    // What Stripe says about the server's settings, a line each: the account
    // the key belongs to, the price, the webhook, the portal, the secret.
    ...(j.billing || []).map(([k, v, ok]) => [k, v, ok ? '' : 'warn']),
  ]);
}

/* The portals the sheets read: a row for each whose breaker is open (calls to
   it fail at once, local copies stand in), and what UPSTREAM_DOWN forces down.
   All quiet is one line, so a glance tells. */
function renderUpstreams(u) {
  const rows = [];
  for (const o of (u && u.open) || []) {
    rows.push([o.service.split('/')[0], 'down since ' + clock(o.since) + (o.probing ? ', a probe is out' : Date.parse(o.until) > Date.now() ? ', next probe ' + clock(o.until) : ', the next request probes it') + (o.reason ? ' · ' + o.reason : ''), 'warn']);
  }
  const forced = (u && u.forced) || [];
  if (forced.length) rows.push(['forced down', forced.join(', '), 'warn']);
  if (!rows.length) rows.push(['all portals', 'answering, no breaker open']);
  deftable($('upstreams'), rows);
  // The field shows what is forced now, unless the operator is typing in it.
  if (document.activeElement !== $('downlist')) $('downlist').value = forced.join(', ');
}

$('drill').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('drillsaid').textContent = '';
  try {
    const r = await fetch('/api/status/upstream-down', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ down: $('downlist').value }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('drillsaid').textContent = j.error || 'not set'; return; }
    $('drillsaid').textContent = (j.upstreams.forced || []).length ? 'set: new drawings skip these' : 'cleared';
    $('downlist').blur();
    renderUpstreams(j.upstreams);
  } catch { $('drillsaid').textContent = 'not set, try again'; }
});

/* Accounts the refunds flagged: the third refund closes one, and it stays
   listed, open or closed, until nothing is said of it. */
function renderFlagged(list) {
  deftable($('flagged'), (list || []).length
    ? list.map((a) => [a.closedAt ? 'closed' : 'open', a.email + ' · ' + (a.flag || 'flagged') +
        (a.closedAt ? ' · closed ' + new Date(a.closedAt).toLocaleDateString('en-AU') : ''), a.closedAt ? 'warn' : ''])
    : [['accounts', 'none flagged']]);
}

$('acct').addEventListener('submit', async (e) => {
  e.preventDefault();
  const closed = e.submitter && e.submitter.value === 'close';
  $('acctsaid').textContent = '';
  try {
    const r = await fetch('/api/status/account', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('acctEmail').value, closed }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('acctsaid').textContent = j.error || 'not done'; return; }
    $('acctsaid').textContent = closed ? 'closed' : 'reopened';
    renderFlagged(j.flagged);
  } catch { $('acctsaid').textContent = 'not done, try again'; }
});

function renderDisk(j) {
  const d = j.disk;
  const pct = d.budgetBytes ? Math.round((d.usedBytes / d.budgetBytes) * 100) : 0;
  // Free space on the volume is the one that ends the service: the Overpass
  // database shares it, and it is the first thing to look at when sheets start
  // failing for no reason the log explains.
  const lowFree = d.freeBytes !== null && d.freeBytes < 2 * 1024 ** 3;
  deftable($('disk'), [
    ['sheets', bytes(d.usedBytes) + ' of ' + bytes(d.budgetBytes) + ' budget (' + pct + '%)',
      pct >= 90 ? 'warn' : ''],
    ['volume free', d.freeBytes === null ? '—'
      : bytes(d.freeBytes) + ' of ' + bytes(d.totalBytes), lowFree ? 'warn' : ''],
  ]);
}

function renderJobs(list) {
  const host = $('jobs');
  host.innerHTML = '';
  $('empty').hidden = list.length > 0;
  $('jobcount').textContent = list.length ? '(' + list.length + ')' : '';

  for (const j of list) {
    const row = document.createElement('div');
    row.className = 'job ' + j.status;

    const when = document.createElement('div');
    when.className = 'when';
    when.textContent = clock(j.createdAt);

    const what = document.createElement('div');
    what.className = 'what';
    const addr = document.createElement('div');
    addr.className = 'addr';
    addr.textContent = j.address;
    const spec = document.createElement('div');
    spec.className = 'spec muted';
    spec.textContent = [
      j.sheet,
      j.sheet === 'summary' ? null : j.scale ? '1:' + j.scale : 'auto scale',
      j.sheet === 'summary' ? null : j.rotate === 'auto' ? 'aligned' : 'north up',
    ].filter(Boolean).join(' · ');
    what.append(addr, spec);
    // A failure is only useful with its reason, and the reason is the whole
    // point of looking at this page.
    if (j.status === 'error' && j.error) {
      const why = document.createElement('div');
      why.className = 'why';
      why.textContent = j.error;
      what.append(why);
    }

    const meta = document.createElement('div');
    meta.className = 'meta';
    const st = document.createElement('div');
    st.className = 'st';
    st.textContent = j.status;
    const num = document.createElement('div');
    num.className = 'num muted';
    num.textContent = duration(j.durationMs) + (j.bytes ? ' · ' + bytes(j.bytes) : '') + (j.local ? ' · local copies' : '');
    meta.append(st, num);

    row.append(when, what, meta);
    host.append(row);
  }
}

// ---- polling -------------------------------------------------------------

async function refresh() {
  let r;
  try {
    r = await fetch('/api/status');
  } catch {
    return;                       // a deploy is landing; the next tick will do
  }
  if (r.status === 403 || r.status === 401) {
    $('denied').hidden = false;
    $('view').hidden = true;
    return;
  }
  if (!r.ok) return;
  let j;
  try { j = JSON.parse(await r.text()); } catch { return; }
  $('denied').hidden = true;
  $('view').hidden = false;
  renderServer(j);
  renderUpstreams(j.upstreams);
  renderFlagged(j.flagged);
  renderDisk(j);
  renderJobs(j.jobs || []);
}

refresh();
setInterval(refresh, REFRESH_MS);
