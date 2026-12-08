// V1 billing rules as pure functions: trial boundaries, paid periods, reminders, signatures, webhook patches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, DAY, TRIAL_MS, entitlement, reminderFor, hmacHex, webhookOk, checkoutOk, patchFromSubscription } from '../lib/billing.mjs';

const T0 = Date.UTC(2026, 11, 1, 6, 30); // trial starts 1 Dec 2026 06:30 UTC
const trial = { status: 'trial', trial_started_at: T0, trial_ends_at: T0 + TRIAL_MS };

test('one plan: ₹999 per outlet per month, 7-day trial, first 10 locked for 12 months', () => {
  assert.equal(PLAN.amount_paise, 99900);
  assert.equal(PLAN.period, 'monthly');
  assert.equal(PLAN.trial_days, 7);
  assert.equal(PLAN.launch_lock_customers, 10);
  assert.equal(PLAN.launch_lock_months, 12);
});

test('trial boundaries: entitled until the last millisecond, expired exactly at trial_ends_at', () => {
  assert.deepEqual([entitlement(trial, T0).state, entitlement(trial, T0).trial_day, entitlement(trial, T0).days_left], ['trial', 1, 7]);
  assert.equal(entitlement(trial, T0 + 4 * DAY).trial_day, 5);
  assert.equal(entitlement(trial, T0 + 6 * DAY).trial_day, 7);
  const last = entitlement(trial, T0 + TRIAL_MS - 1);
  assert.equal(last.state, 'trial'); assert.equal(last.entitled, true); assert.equal(last.days_left, 1);
  const end = entitlement(trial, T0 + TRIAL_MS);
  assert.equal(end.state, 'expired'); assert.equal(end.entitled, false);
});

test('paid period wins over an expired trial, and ends exactly at current_period_end', () => {
  const end = T0 + 40 * DAY;
  const h = { ...trial, current_period_start: T0 + 7 * DAY, current_period_end: end, subscription_status: 'active' };
  assert.equal(entitlement(h, end - 1).state, 'paid');
  assert.equal(entitlement(h, end).state, 'expired');
  assert.equal(entitlement({ ...h, cancel_at_period_end: 1 }, end - 1).cancelling, true);
});

test('legacy rows (no trial fields), exempt, demo and suspended hotels', () => {
  assert.deepEqual(entitlement({ status: 'active' }, T0), { state: 'legacy', entitled: true });
  assert.equal(entitlement({ ...trial, billing_exempt: 1 }, T0 + 30 * DAY).state, 'exempt');
  assert.equal(entitlement({ ...trial, sandbox: 1 }, T0 + 30 * DAY).state, 'demo');
  assert.equal(entitlement({ ...trial, status: 'suspended' }, T0).entitled, false);
});

test('in-app reminders on days 5, 6 and 7, after expiry, and after a failed payment', () => {
  assert.equal(reminderFor(entitlement(trial, T0 + 3 * DAY)), null);
  assert.equal(reminderFor(entitlement(trial, T0 + 4 * DAY)).level, 'warn');
  assert.equal(reminderFor(entitlement(trial, T0 + 5 * DAY)).level, 'warn');
  assert.equal(reminderFor(entitlement(trial, T0 + 6.5 * DAY)).level, 'urgent');
  assert.equal(reminderFor(entitlement(trial, T0 + 8 * DAY)).level, 'expired');
  const failing = { ...trial, current_period_end: T0 + 40 * DAY, payment_status: 'failed' };
  assert.equal(reminderFor(entitlement(failing, T0 + 20 * DAY)).level, 'warn');
});

test('signatures: webhook HMAC over the raw body, checkout HMAC over payment|subscription', () => {
  const raw = Buffer.from('{"event":"subscription.charged"}');
  assert.equal(webhookOk(raw, hmacHex('whsec', raw), 'whsec'), true);
  assert.equal(webhookOk(raw, hmacHex('other', raw), 'whsec'), false);
  assert.equal(webhookOk(Buffer.from(raw.toString() + ' '), hmacHex('whsec', raw), 'whsec'), false, 'any change to the body fails');
  assert.equal(webhookOk(raw, '', 'whsec'), false);
  assert.equal(webhookOk(raw, hmacHex('', raw), ''), false, 'no secret configured never passes');
  assert.equal(checkoutOk('pay_1', 'sub_1', hmacHex('ks', 'pay_1|sub_1'), 'ks'), true);
  assert.equal(checkoutOk('pay_1', 'sub_2', hmacHex('ks', 'pay_1|sub_1'), 'ks'), false);
});

test('webhook patches: periods only move forward; events set payment state', () => {
  const s = Date.UTC(2026, 11, 8) / 1000, e = Date.UTC(2027, 0, 8) / 1000;
  const h = { current_period_end: 0 };
  const charged = patchFromSubscription(h, { status: 'active', current_start: s, current_end: e }, 'subscription.charged', 5);
  assert.deepEqual(charged, { subscription_status: 'active', current_period_end: e * 1000, current_period_start: s * 1000, payment_status: 'paid', last_charged_at: 5 });
  const stale = patchFromSubscription({ current_period_end: e * 1000 + 1 }, { status: 'active', current_start: s, current_end: e }, 'subscription.charged', 5);
  assert.equal(stale.current_period_end, undefined, 'an older event never moves the period back');
  assert.equal(patchFromSubscription(h, { status: 'pending' }, 'subscription.pending').payment_status, 'failed');
  assert.equal(patchFromSubscription(h, { status: 'halted' }, 'subscription.halted').payment_status, 'failed');
  assert.equal(patchFromSubscription(h, { status: 'authenticated' }, 'subscription.authenticated').payment_status, 'authorised');
  const c = patchFromSubscription(h, { status: 'cancelled' }, 'subscription.cancelled', 9);
  assert.deepEqual([c.cancelled_at, c.cancel_at_period_end], [9, 0]);
});

test('only a charge grants paid time: authorised, pending or unpaid payloads never extend access', () => {
  const e = Date.UTC(2027, 0, 8) / 1000;
  for (const [sub, ev] of [[{ status: 'authenticated', current_end: e }, 'subscription.authenticated'], [{ status: 'pending', current_end: e }, 'subscription.pending'],
    [{ status: 'halted', current_end: e }, 'subscription.halted'], [{ status: 'active', current_end: e }, 'subscription.activated'], [{ status: 'active', current_end: e, paid_count: 0 }, null], [{ status: 'authenticated', current_end: e, paid_count: 1 }, null]])
    assert.equal(patchFromSubscription({}, sub, ev).current_period_end, undefined, JSON.stringify([sub, ev]));
  assert.equal(patchFromSubscription({}, { status: 'active', current_end: e, paid_count: 1 }, null).current_period_end, e * 1000, 'a fetched, paid, active subscription counts');
});

test('a lapsed paid plan says the subscription ended, not the trial', () => {
  const h = { ...trial, current_period_end: T0 + 40 * DAY };
  const ent = entitlement(h, T0 + 41 * DAY);
  assert.deepEqual([ent.state, ent.was_paid], ['expired', true]);
  assert.match(reminderFor(ent).text, /subscription has ended/);
  assert.match(reminderFor(entitlement(trial, T0 + 8 * DAY)).text, /free trial has ended/);
});
