/* The profile: an account's drawings, its details, its password, its plan and
   its refunds. Every drawing it asked for is listed with how it stands; one
   still waiting or being drawn can be cancelled (a wrong address), one done
   opened or downloaded. While any is in flight the list asks again every few
   seconds. */

const $ = (id) => document.getElementById(id);

const SHEET = { slides: 'REPORT', feasibility: 'FEASIBILITY', context: 'CONTEXT', site: 'SITE', summary: 'SUMMARY' };
const STYLE = ['flamingo', 'kingfisher', 'heron', 'canary'];

const day = (ms) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (ms) => {
  const d = new Date(ms);
  const date = d.getFullYear() === new Date().getFullYear()
    ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : day(ms);
  return date + ', ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
};
const mins = (s) => Math.max(1, Math.ceil(s / 60)) + ' min';

async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'something went wrong, try again'), { status: r.status });
  return j;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function say(id, text, ok) {
  const e = $(id);
  e.textContent = text || '';
  e.classList.toggle('ok', Boolean(ok));
}

/* ---- drawings ------------------------------------------------------------ */

function statusWord(j) {
  switch (j.status) {
    case 'queued': return j.queuePosition > 1 ? `queued, ${j.queuePosition}th` : 'queued, next';
    case 'running': return 'drawing, ' + mins(j.etaSeconds) + ' left';
    case 'done': return 'ready';
    case 'error': return 'failed';
    case 'canceled': return 'cancelled';
    default: return 'expired';
  }
}

function jobRow(j) {
  const row = el('div', 'pjob ' + j.status);
  row.append(el('div', 'when', when(j.at)));
  const what = el('div', 'what');
  what.append(el('div', '', j.address));
  const kind = [SHEET[j.sheet] || j.sheet.toUpperCase()];
  if (STYLE.includes(j.template)) kind.push(j.template.toUpperCase());
  what.append(el('div', 'muted', kind.join(' · ')));
  row.append(what);
  row.append(el('div', 'st', statusWord(j)));

  const acts = el('div', 'acts');
  const link = (label, href, download) => {
    const a = el('a', 'btn', label);
    a.href = href;
    if (download) a.setAttribute('download', '');
    acts.append(a);
  };
  if (j.status === 'done') {
    link('OPEN', '/?job=' + j.jobId);
    if (j.pdf) link('PDF', `/api/jobs/${j.jobId}/pdf?download`, true);
    if (j.cad) link('CAD', `/api/jobs/${j.jobId}/cad`, true);
    if (j.data) link('DATA', `/api/jobs/${j.jobId}/data`, true);
  }
  if (j.status === 'queued' || j.status === 'running') {
    link('OPEN', '/?job=' + j.jobId);
    const b = el('button', 'btn cancel', 'CANCEL');
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await api(`/api/jobs/${j.jobId}/cancel`, {});
        await load();
      } catch (e) {
        b.disabled = false;
        b.textContent = e.message.toUpperCase();
      }
    });
    acts.append(b);
  }
  if (j.status === 'gone' || j.status === 'error' || j.status === 'canceled') {
    // The same drawing again, from the tool, with its address filled in.
    link('AGAIN', '/?address=' + encodeURIComponent(j.address));
  }
  if (acts.childElementCount) row.append(acts);
  return row;
}

function showJobs(list) {
  const box = $('jobs');
  box.replaceChildren(...list.map(jobRow));
  $('noJobs').hidden = list.length > 0;
}

/* ---- the account ----------------------------------------------------------- */

function planText(p) {
  if (p.plan === 'subscription') {
    if (p.status === 'trialing') return 'Subscription, trial' + (p.renewsAt ? ' to ' + day(p.renewsAt) : '');
    if (p.status) return 'Subscription' + (p.renewsAt ? ', renews ' + day(p.renewsAt) : '');
    return 'Subscription, given without charge';
  }
  if (p.status === 'past_due' || p.status === 'unpaid') return 'Free: the last payment did not go through';
  if (p.status === 'canceled') return 'Free: the subscription ended';
  return 'Free';
}

function toStripe(label, path, primary) {
  const b = el('button', primary ? 'btn primary' : 'btn', label);
  b.type = 'button';
  b.addEventListener('click', async () => {
    say('billingMsg', '');
    b.disabled = true;
    try {
      const j = await api(path, {});
      if (j.url) return location.assign(j.url);
    } catch (e) {
      say('billingMsg', e.message);
    }
    b.disabled = false;
  });
  $('billing').append(b);
}

function showAccount(p) {
  $('who').textContent = p.name || p.email;
  $('email').textContent = p.email + (p.verified ? '' : ' (not verified)');
  $('pwUser').value = p.email;
  // Not over what is being typed when the list refreshes.
  if (document.activeElement !== $('name')) $('name').value = p.name;
  if (document.activeElement !== $('company')) $('company').value = p.company;
  $('newpw').minLength = p.passwordMin;

  $('plan').textContent = planText(p);
  const now = Date.now();
  $('sitesRow').hidden = !p.sites.length;
  $('siteList').textContent = p.sites
    .map((s) => s.address + (s.until > now ? ', to ' + day(s.until) : ', ended'))
    .join('; ');
  $('billing').replaceChildren();
  if (p.plan !== 'subscription' && p.subscriptionsOpen && !['past_due', 'unpaid'].includes(p.status))
    toStripe('SUBSCRIBE', '/api/billing/checkout', true);
  if (p.portal) toStripe(p.plan === 'subscription' ? 'MANAGE OR CANCEL' : 'MANAGE BILLING', '/api/billing/portal',
    ['past_due', 'unpaid'].includes(p.status));

  // Refunds: payments from the last refundDays, refunded at once.
  $('refundBox').hidden = !p.refundable.length && !p.refunds.length;
  $('refundDays').textContent = 'Payments from the last ' + p.refundDays + ' days.';
  const sel = $('refundWhat');
  const keep = sel.value;
  sel.replaceChildren(...p.refundable
    .map((r) => {
      const o = el('option', '', r.label);
      o.value = r.what + '|' + (r.address || '');
      return o;
    }));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  $('refund').hidden = !sel.options.length;
  const rows = p.refunds.map((r) => {
    const row = el('div', 'row');
    row.append(el('div', 'k', r.status));
    row.append(el('div', 'v', (r.what === 'site' ? r.address : 'Subscription') + ', ' + day(r.at)));
    return row;
  });
  $('refunds').replaceChildren(...rows);
  $('refunds').hidden = !rows.length;
}

/* ---- loading, and again while something is in flight -------------------------- */

let timer = 0;
async function load() {
  clearTimeout(timer);
  let p;
  try {
    p = await api('/api/profile');
  } catch (e) {
    if (e.status === 401) {
      $('who').textContent = 'Sign in to see your profile.';
      $('out').hidden = false;
      $('me').hidden = true;
      return;
    }
    timer = setTimeout(load, 10_000);
    return;
  }
  $('out').hidden = true;
  $('me').hidden = false;
  showAccount(p);
  showJobs(p.jobs);
  if (p.jobs.some((j) => j.status === 'queued' || j.status === 'running')) timer = setTimeout(load, 5000);
}

$('details').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('detailsMsg', '');
  try {
    const j = await api('/api/profile', { name: $('name').value, company: $('company').value });
    $('who').textContent = j.name || $('email').textContent;
    say('detailsMsg', 'Saved.', true);
  } catch (err) {
    say('detailsMsg', err.message);
  }
});

$('password').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('passwordMsg', '');
  if ($('newpw').value !== $('again').value) return say('passwordMsg', 'The two new passwords do not match.');
  try {
    await api('/api/profile/password', { current: $('current').value, password: $('newpw').value, again: $('again').value });
    $('password').reset();
    say('passwordMsg', 'Changed. Other browsers are signed out.', true);
  } catch (err) {
    say('passwordMsg', err.message);
  }
});

// Money moves on the second press: the first asks for it.
const refundGo = $('refund').querySelector('button');
const unarm = () => { refundGo.textContent = 'REFUND'; refundGo.classList.remove('primary'); delete refundGo.dataset.armed; };
$('refundWhat').addEventListener('change', unarm);
$('refund').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('refundMsg', '');
  if (!refundGo.dataset.armed) {
    refundGo.dataset.armed = '1';
    refundGo.textContent = 'CONFIRM REFUND';
    refundGo.classList.add('primary');
    return;
  }
  unarm();
  refundGo.disabled = true;
  const v = $('refundWhat').value, cut = v.indexOf('|');
  const what = v.slice(0, cut), address = v.slice(cut + 1);
  try {
    const j = await api('/api/profile/refund', { what, address, reason: $('refundWhy').value });
    $('refundWhy').value = '';
    say('refundMsg', j.message, true);
    await load();
  } catch (err) {
    say('refundMsg', err.message);
  }
  refundGo.disabled = false;
});

load();
