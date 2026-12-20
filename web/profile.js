/* The account's page (ACCOUNT in the nav): the tool's sheet, for an account.
   Down the left the account — its email, name and company, its plan — with
   SAVE, the password, billing and SIGN OUT at the foot;
   in the frame the drawings it asked for, a line each: the PDF of one that is
   done, CANCEL for one still waiting or being drawn (a wrong address), AGAIN
   for one that is gone. While any is in flight the list asks again every few
   seconds. The password opens a pop-up of its own; Contact us, in the footer,
   is how a refund is asked for. */

const $ = (id) => document.getElementById(id);

const SHEET = { slides: 'report', feasibility: 'feasibility', context: 'context', site: 'site', summary: 'summary' };
const STYLE = ['flamingo', 'kingfisher', 'heron', 'canary'];
/** The sheets with more than one PDF: slides, and the booklet to look through or to print. */
const DECKS = ['slides', 'feasibility'];
/** Lines of the frame shown before MORE. */
const PAGE = 8;

/** A day as the lines say it, 16 Jan: these are days or weeks off, so the year goes unsaid. */
const shortDay = (ms) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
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
  // To when the PDF can be downloaded again, and to when the address is unlocked.
  if (j.status === 'done' && j.keptUntil) meta.append(' · kept to ' + shortDay(j.keptUntil));
  if (j.unlockedUntil) {
    meta.append(' · ');
    meta.append(el('span', 'paid', 'unlocked to ' + shortDay(j.unlockedUntil)));
  }
  what.append(meta);
  row.append(thumb, what);

  if (j.status === 'done') {
    if (j.pdf && DECKS.includes(j.sheet)) {
      // A deck has three PDFs: PDF opens the choice of them.
      const b = el('button', 'act', 'PDF');
      b.type = 'button';
      b.addEventListener('click', () => choosePdf(j));
      row.append(b);
    } else if (j.pdf) {
      // One PDF: it downloads at once.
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

/** An address bought on its own with none of its drawings in sight: a line of its own, to draw it again. */
function siteRow(s) {
  const row = el('div', 'pd');
  const what = el('span', 'what');
  what.append(el('span', 'addr', s.address));
  const meta = el('span', 'meta');
  meta.append(el('span', 'paid', 'unlocked to ' + shortDay(s.until)));
  what.append(meta);
  const a = el('a', 'act', 'AGAIN');
  a.href = '/?address=' + encodeURIComponent(s.address);
  row.append(el('span', 'thumb'), what, a);
  return row;
}

function showJobs(list, sites = []) {
  const keep = [];
  const inSight = new Set(list.slice(0, shown).map((j) => j.jobId));
  const alone = sites.filter((s) => !s.jobIds.some((id) => inSight.has(id)));
  for (const j of list.slice(0, shown)) {
    const sig = JSON.stringify([j.status, j.queuePosition, standing(j), j.pdf, j.preview, j.keptUntil, j.unlockedUntil]);
    let r = rows.get(j.jobId);
    if (!r || r.sig !== sig) {
      r = { sig, node: jobRow(j) };
      rows.set(j.jobId, r);
    } else if (j.status === 'running') {
      r.node.querySelector('.fill').style.width = (timeFraction(j.elapsedSeconds, j.expectedSeconds) * 100).toFixed(1) + '%';
    }
    keep.push(r.node);
  }
  for (const s of alone) keep.push(siteRow(s));
  if (!list.length && !alone.length) {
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
    b.addEventListener('click', () => { shown += PAGE; showJobs(list, sites); });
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

  $('billing').hidden = !p.portal;
  // Where to write, beside the terms: an email address or an https page.
  const contact = /^(mailto:|https:\/\/)/.test(p.contact || '') ? p.contact : '';
  if (contact) $('contact').href = contact;
  $('contactLine').hidden = !contact;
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
  showJobs(p.jobs, p.sites);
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

/* ---- which PDF of a deck ---------------------------------------------------------- */

/** The report's and the feasibility's PDFs, as the tool's PRINT row has them. */
function choosePdf(j) {
  const base = '/api/jobs/' + j.jobId + '/pdf?download';
  $('pdfWhat').textContent = j.address;
  $('pdfSlides').href = base;
  $('pdfReading').href = base + '&print=reading';
  $('pdfBooklet').href = base + '&print=booklet';
  $('pdfBox').showModal();
}
// A choice made, the download starts and the sheet closes behind it.
for (const id of ['pdfSlides', 'pdfReading', 'pdfBooklet', 'pdfClose'])
  $(id).addEventListener('click', () => setTimeout(() => $('pdfBox').close(), 0));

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

load();
