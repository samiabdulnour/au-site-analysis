/* The plans page, and the account's place to subscribe and manage billing.

   It says which plan this browser is on and offers the one thing to do next:
   make an account, subscribe, or go to Stripe's billing page. The payment
   itself happens on Stripe's pages; this one only sends the visitor there. */

const $ = (id) => document.getElementById(id);
const mine = $('mine'), act = $('act'), err = $('error'), sites = $('sites');

function link(label, href, primary) {
  const a = document.createElement('a');
  a.className = primary ? 'btn primary' : 'btn';
  a.href = href;
  a.textContent = label;
  act.append(a);
}

/** A button that asks the server for a Stripe page and goes there. */
function toStripe(label, path, primary) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'btn primary' : 'btn';
  b.textContent = label;
  b.addEventListener('click', async () => {
    err.textContent = '';
    b.disabled = true;
    try {
      const r = await fetch(path, { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.url) return location.assign(j.url);
      err.textContent = j.error || 'something went wrong, try again';
    } catch {
      err.textContent = 'no answer from the server, try again';
    }
    b.disabled = false;
  });
  act.append(b);
}

const day = (ms) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** The headline says which plan this is. When that changes what it said, the
    new words fade in rather than replace the old in a cut; the visitor's,
    which the page is served with, stays still. */
function headline(text) {
  if (mine.textContent.replace(/\s+/g, ' ').trim() === text) return;
  mine.textContent = text;
  mine.classList.remove('swap');
  void mine.offsetWidth;   // so the animation starts again
  mine.classList.add('swap');
}

function show(j) {
  act.innerHTML = '';
  sites.hidden = true;
  // The headline the page is served with is the visitor's; the way in is
  // the one button under it, SIGN IN being in the nav.
  if (!j || !j.authed) {
    headline('A free account downloads the PDF, and buying an address ' +
      'or the subscription starts from it.');
    link('CREATE A FREE ACCOUNT', '/?signup', true);
    // A subscriber who cannot or will not sign in here still has a way to
    // the card and to cancelling: Stripe's own portal, signed into there by
    // email (/account). Only once that link is active in Stripe.
    if (j && j.billing && j.billing.portalLogin) link('MANAGE OR CANCEL A SUBSCRIPTION', '/account');
    return;
  }
  const a = j.account;
  if (j.plan === 'subscription') {
    if (!a) {
      headline('This browser holds a shared access code, which includes everything the subscription does.');
    } else if (a.status) {
      headline('Subscription, ' + a.email + (a.renewsAt ? ', paid to ' + day(a.renewsAt) : '') + '.');
    } else {
      headline('Subscription, ' + a.email + ', given without charge.');
    }
    if (a && a.portal) toStripe('MANAGE BILLING', '/api/billing/portal');
    return;
  }
  if (a.status === 'past_due' || a.status === 'unpaid') {
    headline('Free, ' + a.email + ': the last payment did not go through. ' +
      'Update the card and the subscription comes back.');
    toStripe('MANAGE BILLING', '/api/billing/portal', true);
    return;
  }
  const open = Boolean(j.billing && j.billing.subscription);
  headline('Free, ' + a.email + '.' + (open ? '' : ' Subscriptions open soon.'));
  if (open) toStripe('SUBSCRIBE', '/api/billing/checkout', true);
  if (a.portal) toStripe('MANAGE BILLING', '/api/billing/portal');
  // The sites bought one at a time, each with the day it runs out: under the
  // buttons, since a list of addresses is no headline.
  if (a.sites && a.sites.length) {
    sites.textContent = 'Unlocked: ' +
      a.sites.map((s) => s.address + ', until ' + day(s.until)).join('; ') + '.';
    sites.hidden = false;
  }
}

async function me() {
  try {
    const r = await fetch('/api/me');
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

(async () => {
  let j = await me();
  // Back from Checkout. Stripe tells this server by webhook, which can land a
  // few seconds after the visitor does, so wait for it rather than showing
  // "Free" to someone who has just paid.
  if (new URLSearchParams(location.search).has('subscribed') && j && j.plan !== 'subscription') {
    headline('Payment received. Confirming with Stripe…');
    for (let i = 0; i < 15 && j && j.plan !== 'subscription'; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      j = await me();
    }
  }
  show(j);
})();
