/* Refunds from the profile, against a Stripe stood in for.
 *
 * A fetch answers what refundSite and refundSubscription ask; every refund
 * and cancel it is sent is kept. Then:
 *
 *   - an address paid 3 days ago is refunded, once, and locks again; bought
 *     again, it is not refunded a second time;
 *   - one paid twice (an extension) loses only the recent payment's days;
 *   - one paid 20 days ago is refused, and nothing is sent to Stripe;
 *   - a subscription paid 3 days ago is refunded and ended now, under either
 *     shape of invoice (payment_intent on it, or in its payments list);
 *   - one paid 20 days ago, or never paid (a trial), is refused, and so is a
 *     second refund of the subscription.
 *
 *   npx tsx test/refunds.mts
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.STRIPE_PRICE_ID = 'price_sub';
process.env.STRIPE_SITE_PRICE_ID = 'price_site';

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const answers: Record<string, unknown> = {};
const sent: { method: string; path: string; body: string; key?: string }[] = [];
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const path = String(input).replace('https://api.stripe.com/v1/', '');
  const method = init.method ?? 'GET';
  if (method !== 'GET') sent.push({ method, path, body: String(init.body ?? ''), key: (init.headers as any)?.['Idempotency-Key'] });
  if (path === 'refunds') return new Response(JSON.stringify({ id: 're_1', status: 'succeeded' }));
  if (method === 'DELETE') return new Response(JSON.stringify({ id: path.split('/')[1], status: 'canceled', customer: 'cus_1' }));
  const a = answers[path];
  return a ? new Response(JSON.stringify(a)) : new Response(JSON.stringify({ error: { message: `nothing at ${path}` } }), { status: 404 });
}) as typeof fetch;

const accounts = await import('../src/accounts.ts');
const billing = await import('../src/billing.ts');
const tmp = mkdtempSync(join(tmpdir(), 'refunds-'));
accounts.initAccounts(tmp);

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}
async function refused(p: Promise<unknown>) {
  try { await p; return false; } catch (e) { return e instanceof billing.RefundRefused; }
}

try {
  const a = await accounts.createAccount('ann@example.com', 'a long password');
  const session = (id: string, daysAgo: number) =>
    (answers[`checkout/sessions/${id}`] = { id, created: now() - daysAgo * DAY, payment_status: 'paid', payment_intent: `pi_${id}` });

  // One payment, three days ago.
  session('cs_new', 3);
  accounts.unlockSite(a, '1 New Road', 'cs_new');
  check('the address is offered for a refund', billing.siteRefundable(a.sites![0]));
  check('it is refunded', (await billing.refundSite(a, '1 New Road')) === 1);
  check('…to the payment, with a key that makes a retry harmless',
    sent.some((s) => s.path === 'refunds' && s.body.includes('payment_intent=pi_cs_new') && s.key === 'refund-cs_new'));
  check('…and the address is locked again', !accounts.siteUnlocked(a, '1 New Road'));
  check('…and not offered again', !billing.siteRefundable(a.sites![0]));
  const before = sent.length;
  check('a second press refunds nothing', await refused(billing.refundSite(a, '1 New Road')));
  check('…and sends Stripe nothing', sent.length === before);
  session('cs_again', 1);
  accounts.unlockSite(a, '1 New Road', 'cs_again');
  check('bought again, it is not offered a second refund', !billing.siteRefundable(a.sites![0]));
  check('…and one asked for is refused', await refused(billing.refundSite(a, '1 New Road')) && sent.length === before);

  // Paid twice: twenty days ago, then extended three days ago.
  session('cs_old', 20); session('cs_ext', 3);
  accounts.unlockSite(a, '2 Long Road', 'cs_old');
  accounts.unlockSite(a, '2 Long Road', 'cs_ext');
  const until = a.sites!.find((s) => s.address === '2 Long Road')!.until;
  check('an extension is refunded alone', (await billing.refundSite(a, '2 Long Road')) === 1);
  const after = a.sites!.find((s) => s.address === '2 Long Road')!;
  check('…the old payment is kept', !sent.some((s) => s.body.includes('pi_cs_old')));
  check('…its thirty days come off, the rest stays unlocked',
    Math.abs(until - after.until - 30 * DAY * 1000) < 2000 && accounts.siteUnlocked(a, '2 Long Road'));

  // Paid twenty days ago only.
  accounts.unlockSite(a, '3 Old Road', 'cs_old2');
  session('cs_old2', 20);
  const n = sent.length;
  check('a payment older than 14 days is refused', await refused(billing.refundSite(a, '3 Old Road')));
  check('…and nothing is sent', sent.length === n);
  check('…and the address stays unlocked', accounts.siteUnlocked(a, '3 Old Road'));

  // The subscription, invoice with payment_intent on it.
  accounts.updateAccount(a, { subscriptionId: 'sub_1', subscriptionStatus: 'active', stripeCustomerId: 'cus_1' });
  answers['subscriptions/sub_1'] = { id: 'sub_1', status: 'active', latest_invoice: 'in_1', customer: 'cus_1' };
  answers['invoices/in_1'] = { id: 'in_1', amount_paid: 4900, status_transitions: { paid_at: now() - 3 * DAY }, payment_intent: 'pi_sub' };
  await billing.refundSubscription(a);
  check('the subscription is refunded', sent.some((s) => s.path === 'refunds' && s.body.includes('payment_intent=pi_sub') && s.key === 'refund-in_1'));
  check('…and ended now', sent.some((s) => s.method === 'DELETE' && s.path === 'subscriptions/sub_1') && a.subscriptionStatus === 'canceled');

  // Newer invoices: the payment is in a list of its own.
  accounts.updateAccount(a, { subscriptionId: 'sub_2', subscriptionStatus: 'active' });
  answers['subscriptions/sub_2'] = { id: 'sub_2', status: 'active', latest_invoice: 'in_2' };
  answers['invoices/in_2'] = { id: 'in_2', amount_paid: 4900, status_transitions: { paid_at: now() - 2 * DAY } };
  answers['invoices/in_2?expand[]=payments'] = { id: 'in_2', payments: { data: [{ status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_new_shape' } }] } };
  await billing.refundSubscription(a);
  check('…under the newer invoice shape too', sent.some((s) => s.body.includes('payment_intent=pi_new_shape')));

  accounts.updateAccount(a, { subscriptionId: 'sub_3', subscriptionStatus: 'active' });
  answers['subscriptions/sub_3'] = { id: 'sub_3', status: 'active', latest_invoice: 'in_3' };
  answers['invoices/in_3'] = { id: 'in_3', amount_paid: 4900, status_transitions: { paid_at: now() - 20 * DAY }, payment_intent: 'pi_3' };
  check('a subscription paid 20 days ago is refused', await refused(billing.refundSubscription(a)));
  check('…and stays as it was', a.subscriptionStatus === 'active' && !sent.some((s) => s.path === 'subscriptions/sub_3'));

  answers['invoices/in_3'] = { id: 'in_3', amount_paid: 0, created: now() };
  check('a trial nobody paid for is refused', await refused(billing.refundSubscription(a)));

  // Once the account's record says the subscription was refunded, it is not again.
  answers['invoices/in_3'] = { id: 'in_3', amount_paid: 4900, status_transitions: { paid_at: now() - DAY }, payment_intent: 'pi_3' };
  accounts.requestRefund(a, { what: 'subscription', reason: '' }, 'refunded');
  const m = sent.length;
  check('the subscription is refunded once', await refused(billing.refundSubscription(a)) && sent.length === m);
} catch (e) {
  console.log(`  FAIL ${e}`);
  failures += 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failures) { console.log(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
