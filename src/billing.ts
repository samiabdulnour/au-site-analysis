// Billing: the subscription is sold through Stripe Checkout and managed in
// Stripe's customer portal, so no card number ever reaches this server — it
// sends the visitor to Stripe and is told by webhook what happened there.
//
// Plain fetch against Stripe's REST API rather than its SDK, like every other
// service this server talks to. The settings, all from the environment:
//
//   STRIPE_SECRET_KEY      sk_live_… (sk_test_… while trying it out)
//   STRIPE_PRICE_ID        price_… — the recurring price the subscription sells
//   STRIPE_SITE_PRICE_ID   price_… — the one-time price one site sells for
//   STRIPE_WEBHOOK_SECRET  whsec_… — from the webhook endpoint pointed at
//                          https://<domain>/api/billing/webhook
//   STRIPE_PORTAL_LOGIN_URL  optional: the customer portal's login link,
//                          https://billing.stripe.com/p/login/… — public, not
//                          a secret. Left unset, it is read from Stripe's own
//                          portal settings once Activate link is pressed there.
//
// Each price opens its own way to pay, so either can be sold without the
// other. With neither, the pricing page says payments are not open yet and
// nothing here is called; the free side works regardless.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { accountById, accountByCustomer, updateAccount, unlockSite, type Account } from './accounts.js';
import { paymentNotice } from './terms.js';
import { paidFor, UNLOCK_DAYS } from './plans.js';

const KEY = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
const PRICE = process.env.STRIPE_PRICE_ID?.trim() ?? '';
const SITE_PRICE = process.env.STRIPE_SITE_PRICE_ID?.trim() ?? '';
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
// Where Stripe's API lives. Settable only so a test can stand a server of its
// own in Stripe's place (test/profile.mts); production leaves it alone.
const API = process.env.STRIPE_API_URL?.trim() || 'https://api.stripe.com/v1';

/** Can a visitor subscribe here? */
export const subscriptionsOpen = Boolean(KEY && PRICE);
/** Can a visitor buy one site here? */
export const sitesOpen = Boolean(KEY && SITE_PRICE);
/** Is Stripe in use at all? */
export const billingEnabled = subscriptionsOpen || sitesOpen;
export const webhookEnabled = Boolean(WEBHOOK_SECRET);

// ---- the portal's login link ---------------------------------------------------
//
// MANAGE BILLING opens the portal for an account that is signed in here. The
// login link is the other door, and the one that matters when this one is
// shut: Stripe's own page, where a subscriber gives the email address and
// signs in with a code Stripe mails, then cancels or changes the card, with
// nothing of this server running. /account sends a visitor there; the terms
// and the plans page name it; Stripe's receipts carry it once it is active.

/** The shape of a portal login link; anything else is not sent anyone to. */
export const LOGIN_LINK = /^https:\/\/billing\.stripe\.com\/p\/login\/[A-Za-z0-9_-]+$/;

const loginFromEnv = process.env.STRIPE_PORTAL_LOGIN_URL?.trim() ?? '';
if (loginFromEnv && !LOGIN_LINK.test(loginFromEnv))
  console.log('billing: STRIPE_PORTAL_LOGIN_URL is not a https://billing.stripe.com/p/login/… link, so it is not used');
let loginFromStripe = '';
let refreshing: Promise<unknown> | undefined;

/**
 * The customer portal's login link, or '' while there is none: the setting
 * if it is one, else what Stripe's default portal settings last said. Asking
 * also refreshes that, in the background, when it is older than checkBilling
 * keeps it, so a link activated in the dashboard arrives without a restart.
 */
export function portalLogin(): string {
  if (LOGIN_LINK.test(loginFromEnv)) return loginFromEnv;
  if (billingEnabled && !refreshing && (!checked || Date.now() - checked.at >= 5 * 60_000))
    refreshing = checkBilling().catch(() => {}).finally(() => { refreshing = undefined; });
  return loginFromStripe;
}

async function stripe(path: string, params?: Record<string, string>,
  opts: { method?: 'DELETE'; idempotencyKey?: string } = {}): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${API}/${path}`, {
      method: opts.method ?? (params ? 'POST' : 'GET'),
      headers: {
        Authorization: `Bearer ${KEY}`,
        ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        // A refund asked twice (a double press, a retry) is made once.
        ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
      },
      body: params ? new URLSearchParams(params) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e: any) {
    // Told apart from Stripe refusing something: here it never answered.
    throw new Error(`no answer from Stripe (${e?.cause?.code ?? e?.message ?? e})`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Stripe answered ${res.status}`);
  return body;
}

/**
 * A Checkout page for this account's subscription. The account's id rides on
 * the session and on the subscription it creates, so every event Stripe sends
 * about it afterwards can be matched to the account without trusting the email.
 */
export async function checkoutUrl(a: Account, origin: string): Promise<string> {
  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': PRICE,
    'line_items[0][quantity]': '1',
    success_url: `${origin}/pricing?subscribed=1`,
    cancel_url: `${origin}/pricing`,
    client_reference_id: a.id,
    'metadata[account_id]': a.id,
    'subscription_data[metadata][account_id]': a.id,
    allow_promotion_codes: 'true',
    // above the pay button: what is bought is a drawing of the open data as it stands
    'custom_text[submit][message]': paymentNotice(origin),
  };
  // An account that has paid before keeps its Stripe customer, so its invoices
  // and card stay in one place.
  if (a.stripeCustomerId) params.customer = a.stripeCustomerId;
  else params.customer_email = a.email;
  return String((await stripe('checkout/sessions', params)).url);
}

/**
 * A Checkout page for one site: a single payment, after which the webhook
 * unlocks the address for the account. The address rides in the metadata, as
 * the job had it, and on the payment's description, so the receipt says which
 * site it paid for — the line an office passes on to its client.
 *
 * Which ways to pay it offers is the dashboard's to say (Settings → Payment
 * methods): Stripe refuses `payment_method_types` on a Checkout Session now.
 * A card settles at once; a method that settles days later unlocks the site on
 * checkout.session.async_payment_succeeded instead (handleEvent).
 */
export async function siteCheckoutUrl(a: Account, address: string, jobId: string, origin: string): Promise<string> {
  const params: Record<string, string> = {
    mode: 'payment',
    'line_items[0][price]': SITE_PRICE,
    'line_items[0][quantity]': '1',
    // Back to the same drawing, which the page picks up and offers again clean.
    success_url: `${origin}/?job=${jobId}&paid=1`,
    cancel_url: `${origin}/?job=${jobId}`,
    client_reference_id: a.id,
    'metadata[account_id]': a.id,
    'metadata[kind]': 'site',
    'metadata[address]': address,
    'payment_intent_data[description]': `Site Analyst: ${address}`,
    // above the pay button: what is bought is a drawing of the open data as it stands
    'custom_text[submit][message]': paymentNotice(origin),
  };
  if (a.stripeCustomerId) params.customer = a.stripeCustomerId;
  else {
    params.customer_email = a.email;
    // So the account has a customer, as a subscriber's does, and its next
    // purchase keeps the card and the receipts in one place.
    params.customer_creation = 'always';
  }
  return String((await stripe('checkout/sessions', params)).url);
}

/** Stripe's own page for the card, the invoices and cancelling. */
export async function portalUrl(a: Account, origin: string): Promise<string> {
  return String((await stripe('billing_portal/sessions', {
    customer: a.stripeCustomerId ?? '',
    return_url: `${origin}/pricing`,
  })).url);
}

/**
 * Stripe signs each webhook with the endpoint's secret: `t=<unix>,v1=<hex>`,
 * an HMAC-SHA256 of `<t>.<raw body>`. Checked against the bytes as they
 * arrived — a body parsed and re-serialised would not match — and refused
 * outside five minutes, so a captured request cannot be replayed later.
 */
export function verifySignature(raw: Buffer, header: string, secret = WEBHOOK_SECRET, now = Date.now()): boolean {
  if (!secret) return false;
  const parts = header.split(',').map((p) => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
  });
  const t = parts.find(([k]) => k === 't')?.[1] ?? '';
  if (!/^\d{1,12}$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const want = createHmac('sha256', secret).update(`${t}.`).update(raw).digest();
  return parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/.test(v)
    && timingSafeEqual(Buffer.from(v, 'hex'), want));
}

// ---- checking the setup ------------------------------------------------------
//
// The keys live on the host, where nobody can see them from here, and most of
// what can be wrong with them is quiet: a test key with a live price fails only
// when someone tries to pay, and a webhook missing an event takes the money
// without ever granting the subscription. So the operator view asks Stripe what
// it has, and says what it found, a line each.

export type CheckRow = [label: string, finding: string, ok: boolean];

export const EVENTS = [
  'checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
];

/**
 * The last event that arrived signed, and the last one refused. Stripe never
 * hands the signing secret back, so an event arriving is the only proof that
 * STRIPE_WEBHOOK_SECRET is the endpoint's.
 */
export const webhookSeen: { accepted?: { at: number; type: string }; refused?: number } = {};

const minutesAgo = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? 'just now' : m === 1 ? 'a minute ago' : `${m} minutes ago`;
};

function webhookRow(): CheckRow {
  const { accepted, refused } = webhookSeen;
  if (!webhookEnabled) return ['webhook secret', 'not set: payments will not reach the accounts', false];
  if (refused && (!accepted || refused > accepted.at))
    return ['webhook secret', `an event was refused ${minutesAgo(refused)}: the secret is not this endpoint's`, false];
  if (accepted) return ['webhook secret', `matches: ${accepted.type} received ${minutesAgo(accepted.at)}`, true];
  return ['webhook secret', "set; nothing received yet — send a test event from the endpoint's page in Stripe", true];
}

let checked: { at: number; rows: CheckRow[] } | undefined;

/** What Stripe says about this server's settings. Asked at most every five minutes. */
export async function checkBilling(): Promise<CheckRow[]> {
  if (!billingEnabled)
    return [['billing', 'off — no STRIPE_SECRET_KEY, or neither STRIPE_PRICE_ID nor STRIPE_SITE_PRICE_ID', true]];
  if (checked && Date.now() - checked.at < 5 * 60_000) return [...checked.rows, webhookRow()];
  const live = /^(sk|rk)_live_/.test(KEY);
  type Answer = { v: any } | { e: Error };
  const ask = (path: string): Promise<Answer> => stripe(path).then((v) => ({ v }), (e: Error) => ({ e }));
  const none: Answer = { v: null };
  const [account, price, sitePrice, hooks, portal] = await Promise.all([
    ask('account'),
    PRICE ? ask(`prices/${encodeURIComponent(PRICE)}`) : none,
    SITE_PRICE ? ask(`prices/${encodeURIComponent(SITE_PRICE)}`) : none,
    ask('webhook_endpoints?limit=100'),
    ask('billing_portal/configurations?is_default=true&limit=1'),
  ]);
  const rows: CheckRow[] = [];

  /** A price, and whether it is the kind its way of paying needs. */
  const priceRow = (label: string, id: string, answer: Answer, recurring: boolean) => {
    if ('e' in answer) {
      rows.push([label, `${id}: ${answer.e.message}` +
        (/no such price/i.test(answer.e.message) ? ` — is it a ${live ? 'test' : 'live'}-mode price?` : ''), false]);
      return;
    }
    const p = answer.v;
    const amount = p.unit_amount == null ? 'no fixed amount'
      : `${(p.unit_amount / 100).toFixed(2)} ${String(p.currency).toUpperCase()}`;
    const n = p.recurring?.interval_count ?? 1;
    const every = p.recurring ? ` every ${n > 1 ? `${n} ${p.recurring.interval}s` : p.recurring.interval}` : ' once';
    const right = Boolean(p.recurring) === recurring;
    rows.push([label, amount + every + (p.active ? '' : ' · archived') +
      (right ? '' : recurring ? ' · one-off: a subscription needs a recurring price'
                              : ' · recurring: one site needs a one-off price'), Boolean(p.active) && right]);
  };

  if ('e' in account) {
    rows.push(['stripe account', account.e.message, false]);
  } else {
    const a = account.v;
    // The name is the thing to read: it says which of your Stripe accounts the key belongs to.
    const name = a.settings?.dashboard?.display_name || a.business_profile?.name || a.id;
    const ready = !live || Boolean(a.charges_enabled);
    rows.push(['stripe account', `${name} · ${live ? 'live' : 'test'} mode` +
      (ready ? '' : ' · cannot take payments until the account is activated'), ready]);
  }

  if (PRICE) priceRow('subscription price', PRICE, price, true);
  if (SITE_PRICE) priceRow('site price', SITE_PRICE, sitePrice, false);

  if ('e' in hooks) {
    rows.push(['webhook endpoint', hooks.e.message, false]);
  } else {
    const mine = (hooks.v.data ?? []).filter((h: any) => String(h.url).endsWith('/api/billing/webhook'));
    if (!mine.length) rows.push(['webhook endpoint', 'none points at /api/billing/webhook', false]);
    for (const h of mine) {
      const events: string[] = h.enabled_events ?? [];
      const missing = events.includes('*') ? [] : EVENTS.filter((e) => !events.includes(e));
      const on = h.status === 'enabled';
      rows.push(['webhook endpoint', String(h.url) + (on ? '' : ' · disabled') +
        (missing.length ? ` · missing ${missing.join(', ')}` : ''), on && !missing.length]);
    }
  }

  if ('e' in portal) {
    rows.push(['customer portal', portal.e.message, false]);
  } else {
    const c = portal.v.data?.[0];
    const saved = Boolean(c?.active);
    rows.push(['customer portal', saved ? 'saved' : 'not saved yet: Settings → Billing → Customer portal, then Save', saved]);
    if (saved) {
      // The portal opening is not enough: a subscriber has to find a cancel
      // button in it. At the period's end, as the terms say.
      const cancel = c.features?.subscription_cancel;
      rows.push(['portal cancelling', !cancel?.enabled
        ? 'off: subscribers cannot cancel there — Customer portal → Cancellations, on, at the end of the billing period'
        : cancel.mode === 'immediately'
          ? 'on, but immediately: the terms say a subscription runs to the end of the period paid — set it to the end of the billing period'
          : 'on, at the end of the billing period', Boolean(cancel?.enabled) && cancel.mode !== 'immediately']);
    }
    const url = c?.login_page?.enabled && LOGIN_LINK.test(String(c.login_page.url ?? '')) ? String(c.login_page.url) : '';
    loginFromStripe = url;
    const set = LOGIN_LINK.test(loginFromEnv) ? loginFromEnv : '';
    rows.push(['portal login link', set
      ? set + ' (from STRIPE_PORTAL_LOGIN_URL)' + (url && url !== set ? ` · Stripe's is ${url}` : '')
      : url || 'not activated: Customer portal → Activate link, so /account reaches it without signing in here',
      Boolean(set || url)]);
  }

  checked = { at: Date.now(), rows };
  return [...rows, webhookRow()];
}

/** A Stripe reference is an id, or the object itself when it was expanded. */
const idOf = (v: any): string | undefined =>
  typeof v === 'string' ? v : typeof v?.id === 'string' ? v.id : undefined;

function applySubscription(a: Account, sub: any) {
  const id = idOf(sub);
  // A subscription that ended must not overwrite a newer one that is paid
  // for: Stripe does not promise to deliver events in order, and an account
  // that cancelled and subscribed again has both.
  if (a.subscriptionId && id !== a.subscriptionId && paidFor(a.subscriptionStatus) && !paidFor(sub.status)) return;
  // Newer API versions moved the period end from the subscription onto its items.
  const end = Number(sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end) || 0;
  updateAccount(a, {
    subscriptionId: id ?? a.subscriptionId,
    subscriptionStatus: String(sub.status ?? ''),
    stripeCustomerId: idOf(sub.customer) ?? a.stripeCustomerId,
    currentPeriodEnd: end ? end * 1000 : undefined,
  });
}

/**
 * Bring an account up to date with what Stripe reports. Returns what was done,
 * for the log. With the key set, the subscription is read back from Stripe
 * rather than taken from the event, which may be older than one already
 * applied; without it (tests, or a webhook set up before the key) the event's
 * own copy is used.
 */
export async function handleEvent(event: any): Promise<string> {
  const o = event?.data?.object ?? {};
  switch (event?.type) {
    // The second is the same session again, days later, once a payment that
    // settles slowly has: completed arrived with it still unpaid, and unlocked
    // nothing. The session's id makes counting it twice impossible.
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const a = accountById(String(o.client_reference_id ?? o.metadata?.account_id ?? ''));
      if (!a) return 'checkout for no known account';
      if (o.mode === 'payment') {
        if (o.metadata?.kind !== 'site' || !o.metadata?.address) return `ignored a payment by ${a.id} for no site`;
        if (o.payment_status !== 'paid') return `site payment by ${a.id} not settled yet`;
        if (idOf(o.customer)) updateAccount(a, { stripeCustomerId: idOf(o.customer) });
        return unlockSite(a, String(o.metadata.address), String(o.id))
          ? `${a.id} unlocked a site` : `${a.id}'s site payment was already counted`;
      }
      updateAccount(a, {
        stripeCustomerId: idOf(o.customer) ?? a.stripeCustomerId,
        subscriptionId: idOf(o.subscription) ?? a.subscriptionId,
      });
      if (KEY && a.subscriptionId) applySubscription(a, await stripe(`subscriptions/${a.subscriptionId}`));
      return `checkout linked to ${a.id}`;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const customer = idOf(o.customer);
      const a = accountById(String(o.metadata?.account_id ?? ''))
        ?? (customer ? accountByCustomer(customer) : undefined);
      if (!a) return `${event.type} for no known account`;
      const sub = KEY && idOf(o) ? await stripe(`subscriptions/${idOf(o)}`) : o;
      applySubscription(a, sub);
      return `${a.id} is ${a.subscriptionStatus}`;
    }
    default:
      return `ignored ${String(event?.type)}`;
  }
}

// ---- refunds -------------------------------------------------------------------
//
// From the profile page, by the account itself, as a last resort: a payment
// made in the last REFUND_DAYS is refunded in full at once, and what it paid
// for goes with it — the address locks again, the subscription ends now rather
// than at the period's end. Older payments are not refunded here. Each address
// is refunded once, and the subscription once; an account's third refund flags
// it and closes it (REFUNDS_TO_CLOSE, src/server.ts), for the operator to reopen.

export const REFUND_DAYS = 14;
export const REFUNDS_TO_CLOSE = 3;
const recent = (unixSeconds: number) => Date.now() - unixSeconds * 1000 <= REFUND_DAYS * 86400_000;

/** Said to the visitor as it is: nothing was refunded. */
export class RefundRefused extends Error {}

/**
 * Refund the payments for one address made in the last REFUND_DAYS, and take
 * the days they bought off the unlock. Returns how many payments were refunded.
 */
export async function refundSite(a: Account, address: string): Promise<number> {
  const site = (a.sites ?? []).find((s) => s.address === address);
  if (!site) throw new RefundRefused('This account did not buy that address.');
  // Once for each address, however often it is bought again.
  if (site.refunded?.length) throw new RefundRefused('This address has already been refunded once.');
  const done = new Set<string>();
  let n = 0;
  for (const id of site.sessions) {
    if (done.has(id)) continue;
    const session = await stripe(`checkout/sessions/${id}`);
    if (session.payment_status !== 'paid' || !recent(Number(session.created) || 0)) continue;
    const intent = idOf(session.payment_intent);
    if (!intent) continue;
    await stripe('refunds', { payment_intent: intent, 'metadata[account_id]': a.id, 'metadata[address]': address },
      { idempotencyKey: `refund-${id}` });
    done.add(id);
    n += 1;
  }
  if (!n) throw new RefundRefused(`Only payments from the last ${REFUND_DAYS} days are refunded.`);
  site.refunded = [...done];
  // Every payment refunded: locked now. Otherwise the refunded payments' days come off.
  site.until = done.size >= site.sessions.length
    ? Date.now() - 1
    : Math.max(Date.now() - 1, site.until - n * UNLOCK_DAYS * 86400_000);
  updateAccount(a, { sites: a.sites });
  return n;
}

/** The payment intent that paid an invoice, under either API version's shape. */
async function intentOfInvoice(invoiceId: string): Promise<string | undefined> {
  const inv = await stripe(`invoices/${invoiceId}`);
  const direct = idOf(inv.payment_intent);
  if (direct) return direct;
  // Newer versions keep the payments in their own list on the invoice.
  const withPayments = await stripe(`invoices/${invoiceId}?expand[]=payments`).catch(() => undefined);
  const p = withPayments?.payments?.data?.find((x: any) => x?.status === 'paid' && x?.payment?.payment_intent)
    ?? withPayments?.payments?.data?.[0];
  return idOf(p?.payment?.payment_intent);
}

/**
 * Refund the subscription's last payment when it is under REFUND_DAYS old,
 * and end the subscription now.
 */
export async function refundSubscription(a: Account): Promise<void> {
  if (!a.subscriptionId) throw new RefundRefused('This account has no subscription.');
  if (subscriptionRefunded(a)) throw new RefundRefused('The subscription has already been refunded once.');
  const sub = await stripe(`subscriptions/${a.subscriptionId}`);
  const invoiceId = idOf(sub.latest_invoice);
  const inv = invoiceId ? await stripe(`invoices/${invoiceId}`) : undefined;
  const paidAt = Number(inv?.status_transitions?.paid_at ?? inv?.created) || 0;
  if (!inv || !(Number(inv.amount_paid) > 0)) throw new RefundRefused('Nothing has been paid on this subscription.');
  if (!recent(paidAt)) throw new RefundRefused(`Only payments from the last ${REFUND_DAYS} days are refunded.`);
  const intent = await intentOfInvoice(invoiceId!);
  if (!intent) throw new RefundRefused('Stripe shows no payment to refund. Contact us.');
  await stripe('refunds', { payment_intent: intent, 'metadata[account_id]': a.id, 'metadata[kind]': 'subscription' },
    { idempotencyKey: `refund-${invoiceId}` });
  if (sub.status !== 'canceled') {
    const ended = await stripe(`subscriptions/${a.subscriptionId}`, undefined, { method: 'DELETE' });
    applySubscription(a, ended);
  }
}

export const subscriptionRefunded = (a: Account) =>
  (a.refunds ?? []).some((r) => r.what === 'subscription' && r.status === 'refunded');

/** Whether an address is offered for a refund: never refunded, and its newest payment recent, as far as the account can tell without asking Stripe. */
export function siteRefundable(s: { until: number; sessions: string[]; refunded?: string[] }): boolean {
  if (s.refunded?.length) return false;
  return s.until - UNLOCK_DAYS * 86400_000 > Date.now() - REFUND_DAYS * 86400_000;
}

/** End a subscription now, so a closed account is not charged again. */
export async function endSubscription(a: Account): Promise<void> {
  if (!a.subscriptionId || !paidFor(a.subscriptionStatus)) return;
  applySubscription(a, await stripe(`subscriptions/${a.subscriptionId}`, undefined, { method: 'DELETE' }));
}
