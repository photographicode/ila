// ILA's own SaaS plan: entitlement and Razorpay subscription state. Pure functions only (no DB, no network),
// so the trial boundaries and webhook transitions are unit-tested directly.
// This is NOT the guest-payment Razorpay code in server.mjs: that one takes money for restaurants from their guests.
import crypto from 'node:crypto';

export const PLAN = Object.freeze({
  code: 'ila_restaurant_999',
  name: 'ILA Restaurant',
  amount_paise: 99900, // ₹999 per outlet per month. Taxes only as legally applicable (none collected today).
  currency: 'INR',
  period: 'monthly',
  interval: 1,
  trial_days: 7,
  launch_lock_customers: 10, // first 10 paying outlets keep ₹999 for 12 months
  launch_lock_months: 12,
});
export const DAY = 864e5;
export const TRIAL_MS = PLAN.trial_days * DAY;

// Who may create orders and change the restaurant right now. Times are UTC epoch ms.
// Rows made before V1 (no trial, no subscription) stay as they were: the founder decides their billing by hand.
export function entitlement(h, now = Date.now()) {
  if (!h) return { state: 'none', entitled: false };
  if (h.sandbox) return { state: 'demo', entitled: true };
  if (h.status === 'suspended') return { state: 'suspended', entitled: false };
  if (h.billing_exempt) return { state: 'exempt', entitled: true };
  const periodEnd = +h.current_period_end || 0;
  // current_period_end is only ever written from a Razorpay subscription entity (webhook or server fetch), never from the browser
  if (periodEnd > now) {
    return { state: 'paid', entitled: true, until: periodEnd, payment_status: h.payment_status || null,
      cancelling: !!h.cancel_at_period_end || h.subscription_status === 'cancelled' };
  }
  const trialEnd = +h.trial_ends_at || 0;
  if (trialEnd) {
    if (now < trialEnd) {
      const started = +h.trial_started_at || trialEnd - TRIAL_MS;
      return { state: 'trial', entitled: true, until: trialEnd, days_left: Math.ceil((trialEnd - now) / DAY),
        trial_day: Math.min(PLAN.trial_days, Math.floor((now - started) / DAY) + 1) };
    }
    return { state: 'expired', entitled: false, ended: Math.max(trialEnd, periodEnd), was_paid: periodEnd > 0 };
  }
  if (periodEnd) return { state: 'expired', entitled: false, ended: periodEnd, was_paid: true };
  return { state: 'legacy', entitled: true };
}

// In-app reminder on trial days 5, 6 and 7, and once expired. Works without email.
export function reminderFor(ent) {
  if (ent.state === 'trial' && ent.trial_day >= 5) {
    const d = ent.days_left;
    return { level: d <= 1 ? 'urgent' : 'warn', trial_day: ent.trial_day,
      text: d <= 1 ? 'Your free trial ends within a day. Subscribe to keep taking orders.' : `Your free trial ends in ${d} days. Subscribe any time to keep taking orders.` };
  }
  if (ent.state === 'expired' && ent.was_paid) return { level: 'expired', text: 'Your subscription has ended. Your menu is still visible and your records are safe. Subscribe to take orders again.' };
  if (ent.state === 'expired') return { level: 'expired', text: 'Your free trial has ended. Your menu is still visible and your records are safe. Subscribe to take orders again.' };
  if (ent.state === 'paid' && ent.payment_status === 'failed') return { level: 'warn', text: 'Your last subscription payment failed. Razorpay will retry; update your payment method to avoid interruption.' };
  return null;
}

export const hmacHex = (secret, data) => crypto.createHmac('sha256', String(secret)).update(data).digest('hex');
export function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
// Razorpay webhooks: HMAC-SHA256 of the exact raw body with the webhook secret.
export const webhookOk = (raw, signature, secret) => !!secret && safeEqualHex(hmacHex(secret, raw), signature);
// Checkout callback for subscriptions: payment_id + "|" + subscription_id (ours, from the DB), keyed with the API key secret.
export const checkoutOk = (paymentId, subscriptionId, signature, keySecret) =>
  !!keySecret && safeEqualHex(hmacHex(keySecret, `${paymentId}|${subscriptionId}`), signature);

// Hotel columns to update for one Razorpay subscription entity (from a webhook or a server-side fetch).
// Periods only move forward, so a late or replayed event cannot shorten a paid period.
export function patchFromSubscription(h, sub, event = null, now = Date.now()) {
  const p = {};
  if (sub?.status) p.subscription_status = sub.status;
  const ce = (+sub?.current_end || 0) * 1000, cs = (+sub?.current_start || 0) * 1000;
  // Paid time comes only from a charge: a charged webhook, or a fetched subscription that is active and has been paid.
  const charged = event === 'subscription.charged' || (!event && sub?.status === 'active' && +sub?.paid_count >= 1);
  if (charged && ce && ce > (+h.current_period_end || 0)) { p.current_period_end = ce; if (cs) p.current_period_start = cs; }
  switch (event) {
    case 'subscription.authenticated': p.payment_status = 'authorised'; break;
    case 'subscription.charged': p.payment_status = 'paid'; p.last_charged_at = now; break;
    case 'subscription.pending': case 'subscription.halted': p.payment_status = 'failed'; break;
    case 'subscription.cancelled': p.cancelled_at = now; p.cancel_at_period_end = 0; break;
    default: break;
  }
  return p;
}
