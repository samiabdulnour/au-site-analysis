/* The account's page (ACCOUNT in the nav): the tool's sheet, for an account.
   Down the left the account — its email, name and company, its plan — with
   SAVE, the password, billing and SIGN OUT at the foot;
   in the frame the drawings it asked for, a line each: the PDF of one that is
   done, CANCEL for one still waiting or being drawn (a wrong address), AGAIN
   for one that is gone. While any is in flight the list asks again every few
   seconds. The password and the refund, a last resort, each open a pop-up of
   their own. */

const $ = (id) => document.getElementById(id);

const SHEET = { slides: 'report', feasibility: 'feasibility', context: 'context', site: 'site', summary: 'summary' };
const STYLE = ['flamingo', 'kingfisher', 'heron', 'canary'];
/** Lines of the frame shown before MORE. */
const PAGE = 8;

const day = (ms) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (ms) => {
  const d = new Date(ms);
  const date = d.getFullYear() === new Date().getFullYear()
    ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : day(ms);
  return date + ', ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
};

async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong, try again.'), { status: r.status });
  return j;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The note under the column, as the tool has it: what was done, or what went wrong. */
function say(text, wrong) {
  $('note').textContent = wrong ? '' : text || '';
  $('error').textContent = wrong ? text || '' : '';
  $('out').hidden = !text;
}

/* ---- drawings ------------------------------------------------------------ */

/** As the tool's GENERATE fills: nine tenths over the time expected, then creeping. */
function timeFraction(seconds, expected) {
  const t = seconds / Math.max(10, expected || 120);
  return t < 1 ? 0.9 * t : 0.9 + 0.08 * (1 - Math.exp(-(t - 1) * 2));
}
function timeLeft(seconds) {
  if (seconds >= 75) return 'about ' + Math.round(seconds / 60) + ' min left';
  if (seconds >= 15) return 'under a minute left';
  return 'nearly done';
}

/** How a drawing stands, when that is not simply "done". */
function standing(j) {
  switch (j.status) {
    case 'queued': return j.queuePosition > 1 ? 'queued, ' + (j.queuePosition - 1) + ' ahead' : 'queued, next';
    case 'running': return 'drawing, ' + timeLeft(j.etaSeconds);
    case 'done': return '';
    case 'error': return 'failed';
    case 'canceled': return 'cancelled';
    default: return 'expired';
  }
}

function jobRow(j) {
  const inFlight = j.status === 'queued' || j.status === 'running';
  const row = el('div', 'pd ' + j.status);
  if (j.status === 'running') {
    const fill = el('span', 'fill');
    fill.style.width = (timeFraction(j.elapsedSeconds, j.expectedSeconds) * 100).toFixed(1) + '%';
    row.append(fill);
  }
  // The picture and the address open the drawing in the tool, where its other files are.
  const opens = j.status === 'done' || inFlight;
  const thumb = el(opens ? 'a' : 'span', 'thumb');
  const what = el(opens ? 'a' : 'span', 'what');
  if (opens) {
    thumb.href = what.href = '/?job=' + j.jobId;
    thumb.tabIndex = -1;
    thumb.setAttribute('aria-hidden', 'true');
  }
  if (j.status === 'done' && j.preview) {
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = '/api/jobs/' + j.jobId + '/preview';
    thumb.append(img);
  }
  what.append(el('span', 'addr', j.address));
  const meta = el('span', 'meta');
  const kind = [SHEET[j.sheet] || j.sheet];
  if (STYLE.includes(j.template)) kind.push(j.template);
  kind.push(when(j.at));
  meta.append(kind.join(' · '));
  const how = standing(j);
  if (how) {
    meta.append(' · ');
    meta.append(el('span', j.status === 'error' ? 'bad' : '', how));
  }
  what.append(meta);
  row.append(thumb, what);

  if (j.status === 'done') {
    if (j.pdf) {
      const a = el('a', 'act', 'PDF');
      a.href = '/api/jobs/' + j.jobId + '/pdf?download';
      a.setAttribute('download', '');
      row.append(a);
    }
  } else if (inFlight) {
    const b = el('button', 'act', 'CANCEL');
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await api('/api/jobs/' + j.jobId + '/cancel', {});
        say('');
      } catch (e) {
        say(e.message, true);
      }
      await load();
    });
    row.append(b);
  } else {
    // The same drawing again, from the tool, with its address filled in.
    const a = el('a', 'act', 'AGAIN');
    a.href = '/?address=' + encodeURIComponent(j.address);
    row.append(a);
  }
  return row;
}

// A line is drawn afresh only when what it says has changed, so the pictures
// stay put while the list asks again.
const rows = new Map();
let shown = PAGE;

function showJobs(list) {
  const keep = [];
  for (const j of list.slice(0, shown)) {
    const sig = JSON.stringify([j.status, j.queuePosition, standing(j), j.pdf, j.preview]);
    let r = rows.get(j.jobId);
    if (!r || r.sig !== sig) {
      r = { sig, node: jobRow(j) };
      rows.set(j.jobId, r);
    } else if (j.status === 'running') {
      r.node.querySelector('.fill').style.width = (timeFraction(j.elapsedSeconds, j.expectedSeconds) * 100).toFixed(1) + '%';
    }
    keep.push(r.node);
  }
  if (!list.length) {
    const row = el('div', 'pd');
    row.append(el('span', 'thumb'));
    const what = el('span', 'what');
    what.append(el('span', 'addr', 'No drawings yet.'));
    row.append(what);
    const a = el('a', 'act primary', 'GENERATE');
    a.href = '/?generate';
    row.append(a);
    keep.push(row);
  }
  if (list.length > shown) {
    const more = el('div', 'pd more');
    const b = el('button', 'act', 'MORE');
    b.type = 'button';
    b.addEventListener('click', () => { shown += PAGE; showJobs(list); });
    more.append(b);
    keep.push(more);
  }
  $('jobs').replaceChildren(...keep);
}

/* ---- the account ----------------------------------------------------------- */

let profile = null;

async function toStripe(path) {
  say('');
  try {
    const j = await api(path, {});
    if (j.url) return location.assign(j.url);
  } catch (e) {
    say(e.message, true);
  }
}

const owing = (p) => p.status === 'past_due' || p.status === 'unpaid';

function showPlan(p) {
  const on = p.plan === 'subscription' ? 'subscription' : 'free';
  const pick = (value) => {
    if (value === on) return;
    if (value === 'subscription') {
      if (owing(p) && p.portal) return toStripe('/api/billing/portal');
      if (p.subscriptionsOpen) return toStripe('/api/billing/checkout');
      return say('Subscriptions open soon.');
    }
    // Back to free is cancelling, which is done on Stripe's page.
    if (p.portal) return toStripe('/api/billing/portal');
    say('This subscription was given without charge.');
  };
  $('planOpts').replaceChildren(...['free', 'subscription'].map((value) => {
    const b = el('button', 'cell', value);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(value === on));
    b.addEventListener('click', () => pick(value));
    return b;
  }));

  let note = '';
  if (on === 'subscription') {
    note = !p.status ? 'Subscription given without charge.'
      : p.status === 'trialing' ? 'On trial' + (p.renewsAt ? ' to ' + day(p.renewsAt) : '') + '.'
      : p.renewsAt ? 'Subscription paid to ' + day(p.renewsAt) + '.' : '';
  } else if (owing(p)) {
    note = 'The last payment did not go through. Update the card in MANAGE BILLING and the subscription comes back.';
  }
  $('planNote').textContent = [note, p.verified ? '' : 'Your email is not verified yet.'].filter(Boolean).join('\n');
}

// A name being typed is not overwritten by the list asking again.
const dirty = { name: false, company: false };
for (const id of ['name', 'company']) $(id).addEventListener('input', () => { dirty[id] = true; });

function showAccount(p) {
  profile = p;
  $('email').value = $('pwUser').value = p.email;
  if (!dirty.name) $('name').value = p.name;
  if (!dirty.company) $('company').value = p.company;

  showPlan(p);

  const now = Date.now();
  const live = p.sites.filter((s) => s.until > now);
  $('sitesRow').hidden = !live.length;
  $('siteList').replaceChildren(...live.map((s) => {
    const row = el('div', 'row');
    row.append(el('div', 'k', 'to ' + new Date(s.until).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })));
    row.append(el('div', 'v', s.address));
    return row;
  }));

  $('billing').hidden = !p.portal;
  $('refundOpen').hidden = !p.refundable.length;
}

$('billing').addEventListener('click', () => toStripe('/api/billing/portal'));

// The way out: the nav has ACCOUNT where SIGN OUT was. The cookie is
// HttpOnly, so only the server can clear it.
$('leave').addEventListener('click', async () => {
  $('leave').disabled = true;
  try { await fetch('/api/logout', { method: 'POST' }); } catch { /* offline: ask anyway */ }
  try { localStorage.setItem('sa:authed', ''); localStorage.setItem('sa:account', ''); } catch { /* private mode */ }
  location.replace('/');
});

/* ---- loading, and again while something is in flight -------------------------- */

let timer = 0;
async function load() {
  clearTimeout(timer);
  let p;
  try {
    p = await api('/api/profile');
  } catch (e) {
    if (e.status === 401) {
      $('who').hidden = false;
      $('signedOut').hidden = false;
      $('me').hidden = true;
      return;
    }
    timer = setTimeout(load, 10_000);
    return;
  }
  $('who').hidden = true;
  $('signedOut').hidden = true;
  $('me').hidden = false;
  showAccount(p);
  showJobs(p.jobs);
  if (p.jobs.some((j) => j.status === 'queued' || j.status === 'running')) timer = setTimeout(load, 5000);
}

/* ---- SAVE: the name and company ---------------------------------------------- */

$('me').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('');
  $('save').disabled = true;
  try {
    await api('/api/profile', { name: $('name').value, company: $('company').value });
    dirty.name = dirty.company = false;
    say('Saved.');
  } catch (err) {
    say(err.message, true);
  }
  $('save').disabled = false;
});

/* ---- the pop-ups ----------------------------------------------------------------- */

// A press on the veil around a sheet closes it, as Escape does.
for (const pop of document.querySelectorAll('dialog.pop'))
  pop.addEventListener('click', (e) => { if (e.target === pop) pop.close(); });

/* ---- the password's pop-up ------------------------------------------------------- */

const pwBox = $('passwordBox');

$('passwordOpen').addEventListener('click', () => {
  $('password').reset();
  $('pwUser').value = profile ? profile.email : '';
  $('passwordMsg').textContent = '';
  $('passwordAsk').hidden = false;
  $('passwordSaid').hidden = true;
  $('passwordGo').hidden = false;
  $('passwordGo').disabled = false;
  pwBox.showModal();
});
$('passwordClose').addEventListener('click', () => pwBox.close());

$('password').addEventListener('submit', async (e) => {
  e.preventDefault();
  const said = (text) => { $('passwordMsg').textContent = text; };
  said('');
  const current = $('current').value, next = $('newpw').value, again = $('again').value;
  if (next !== again) return said('The two new passwords do not match.');
  $('passwordGo').disabled = true;
  try {
    await api('/api/profile/password', { current, password: next, again });
    $('password').reset();
    $('passwordSaid').textContent = 'Password changed. Other browsers are signed out.';
    $('passwordSaid').hidden = false;
    $('passwordAsk').hidden = true;
    $('passwordGo').hidden = true;
  } catch (err) {
    said(err.message);
    $('passwordGo').disabled = false;
  }
});

/* ---- the refund's pop-up ------------------------------------------------------- */

const box = $('refundBox');
let refundPick = '';
let closedByRefund = false;

function refundOptions() {
  const items = profile.refundable.map((r) => [r.what + '|' + (r.address || ''), r.label]);
  if (items.length === 1) refundPick = items[0][0];
  $('refundOpts').replaceChildren(...items.map(([value, label]) => {
    const b = el('button', 'cell', label);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-pressed', String(value === refundPick));
    b.addEventListener('click', () => { refundPick = value; refundOptions(); });
    return b;
  }));
}

$('refundOpen').addEventListener('click', () => {
  if (!profile) return;
  refundPick = '';
  refundOptions();
  $('refundWhy').value = '';
  $('refundMsg').textContent = '';
  $('refundAsk').hidden = false;
  $('refundSaid').hidden = true;
  $('refundGo').hidden = false;
  $('refundGo').disabled = false;
  const last = profile.refundsMade + 1 >= profile.refundsToClose;
  $('refundRules').textContent = 'A last resort. Payments from the last ' + profile.refundDays +
    ' days, once for each address; the address locks again.\n' +
    (last ? 'This is your third refund: the account closes with it.' : 'A third refund closes the account.');
  box.showModal();
});

$('refundClose').addEventListener('click', () => box.close());
box.addEventListener('close', () => {
  // The third refund closed the account: this page has nobody to show.
  if (closedByRefund) {
    try { localStorage.setItem('sa:authed', ''); localStorage.setItem('sa:account', ''); } catch { /* private mode */ }
    return location.assign('/');
  }
  load();
});

$('refund').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('refundMsg').textContent = '';
  if (!refundPick) { $('refundMsg').textContent = 'Choose what to refund.'; return; }
  const cut = refundPick.indexOf('|');
  $('refundGo').disabled = true;
  try {
    const j = await api('/api/profile/refund', {
      what: refundPick.slice(0, cut), address: refundPick.slice(cut + 1), reason: $('refundWhy').value,
    });
    closedByRefund = Boolean(j.closed);
    $('refundSaid').textContent = j.message;
    $('refundSaid').hidden = false;
    $('refundAsk').hidden = true;
    $('refundGo').hidden = true;
  } catch (err) {
    $('refundMsg').textContent = err.message;
    $('refundGo').disabled = false;
  }
});

load();
