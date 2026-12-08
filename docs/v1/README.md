# ILA V1: self-service sign-up, 7-day trial and ILA subscription

Branch `v1-saas`, prepared 8 December 2026. Nothing here is deployed. The live server and its database were not touched.

## The offer (the only price anywhere)

- **ILA Restaurant: ₹999 per outlet per month.**
- 7-day free trial. No card is needed to start.
- No commission on orders. Cancel any time.
- The first 10 paying outlets keep ₹999 for 12 months (`launch_locked_until`).
- No GST is collected and no GST invoices are issued. The code adds no tax to the subscription. New restaurants start with `tax_pct = 0` on guest bills.

## What a new restaurant owner does

1. `/signup`: enter name, email and password. ILA sends a verification link. The answer is the same whether or not the email already has an account.
2. `/verify-email?token=…`: the link works once, for 24 hours. Only a SHA-256 hash of the token is stored. Opening the link logs the owner in.
3. `/onboarding`: a five-step wizard (restaurant, look, menu, table QR codes, test order).
   - Step 1 creates the restaurant, links the owner, adds the tables and starts the 7-day trial, all in one database transaction.
   - Slugs never collide. The demo slug `kayal-kitchen` is never reused (`-2`, `-3`, …).
   - Step 2 sets the name, tagline, style preset, main colour, logo and cover photo. The same settings stay editable later under Appearance and Website.
4. `/dashboard`: the banner shows trial days left. On days 5–7 it shows a reminder. After the trial ends it shows the expired notice.
5. `/billing`: shows status and dates, and offers Subscribe (consent checkbox required), Cancel, and export of all data.

## Trial and expiry rules (server-enforced)

`lib/billing.mjs` holds `entitlement(hotel, now)`. It is a pure function, and all times are UTC epoch milliseconds.

| State | When | Effect |
| --- | --- | --- |
| `trial` | `now < trial_ends_at` | Everything works |
| `paid` | `now < current_period_end` (only ever set from Razorpay data) | Everything works |
| `expired` | Neither of the above | Read-only, see below |
| `exempt` | Super admin ticked "Billed by arrangement" | Everything works, not counted in MRR |
| `legacy` | Pre-V1 restaurant with no trial fields | Everything works; the founder decides its billing |
| `demo` | Sandbox restaurants | Everything works |

When a restaurant is expired:

- The public menu stays readable. Guests see "Please call a waiter" and cannot send orders (HTTP 402).
- Owners and staff can still log in, read everything, and export JSON or CSV. They can also settle open tables, update existing orders, pause ordering, and use Billing.
- Every other write returns HTTP 402 with a renewal message.
- Nothing is deleted.

Reminders:

- In-app reminders show on days 5, 6 and 7 and after expiry. They need no email.
- When mail is configured, reminder emails go out once per day (5, 6, 7). They run hourly, or on demand through `POST /api/super/run-reminders`.

## Email setup (required before sign-up opens)

Sign-up stays closed, and the landing page sends people to the contact form, until mail works.

```
MAIL_TRANSPORT=resend
RESEND_API_KEY=re_...          # from resend.com, after verifying the sending domain
MAIL_FROM="ILA <hello@your-verified-domain>"
PUBLIC_URL=https://your-domain  # used in the verification link
```

`MAIL_TRANSPORT=outbox` writes emails to `DATA_DIR/outbox.jsonl`. It is for local work and tests only, and it is refused when `PUBLIC_URL` is https. Email bodies and tokens are never logged.

## ILA billing setup (Razorpay, ILA's own account)

This is separate from each restaurant's own guest-payment keys, which stay in that restaurant's settings and never mix with ILA's.

```
ILA_RAZORPAY_KEY_ID=rzp_test_...
ILA_RAZORPAY_KEY_SECRET=...
ILA_RAZORPAY_WEBHOOK_SECRET=...      # set the same value on the Razorpay webhook
ILA_RAZORPAY_PLAN_ID=plan_...        # optional; otherwise the ₹999 monthly plan is created once and remembered
```

- Put these in the server environment only. Never put them in the repository, in browser code or in logs. Only the key id is sent to the browser, because Razorpay Checkout needs it.
- Webhook URL: `https://your-domain/api/billing/webhook`.
- Webhook events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.updated`.
- Without all three values, Billing says online subscription is not switched on yet and offers a phone or contact route.

How payment is trusted:

- A browser success callback is never treated as proof of payment. `/api/billing/verify` checks the checkout signature, then fetches the subscription from Razorpay itself.
- Paid time comes only from a charge: a signed `subscription.charged` webhook (HMAC over the raw body), or a subscription fetched from Razorpay that is `active` with `paid_count` of at least 1. An authorised, pending or halted subscription never adds paid days.
- An unfinished checkout is reused only if Razorpay still has it unpaid with the same first-charge date. Otherwise it is cancelled and a new one is made.
- Each webhook event id is applied once.
- Events for an old or unknown subscription are logged in `billing_events` but never applied.

No surprise charges:

- Subscribing needs a ticked consent box that states ₹999 every month until cancelled.
- During a trial, the Razorpay subscription's `start_at` is set to the trial end, so the first charge happens only after the free days. The owner authorises the mandate up front, knowing this.
- Nobody is ever charged on day 8 without that authorisation.

Cancel and reactivation:

- Cancelling an active subscription stops it at the end of the paid month (`cancel_at_cycle_end`), with no further charge.
- An unstarted subscription stops immediately.
- Reactivation creates a new subscription, because Razorpay cannot reopen a cancelled one.

### Live billing switch

Test keys (`rzp_test_`) are the default. Live keys are refused unless the founder also sets:

```
ILA_BILLING_LIVE=I_AUTHORISE_LIVE_BILLING
```

Only the founder may set this, after testing the whole flow in Razorpay test mode. `ILA_RAZORPAY_API_BASE` (used by the automated tests to point at a fake Razorpay) works only with test keys.

## Database migration

The migration is additive only: new nullable columns on `hotels`, `users.email_verified` (default 1, so existing accounts keep working), and the new tables `email_tokens`, `billing_events` and `platform_kv`. It runs automatically when the server starts.

- It was tested on a copy of the 8 Dec backup. The one real restaurant and its 1,099 orders were kept. Existing users stayed verified. `kayal-kitchen` became `legacy` (no trial, keeps working).
- Backup made before any change: `F:\Claude\ila-backups\ila-2026-12-08-pre-v1.db` (`VACUUM INTO`).

## Launch steps (founder)

1. Review the branch and merge it. Nothing is committed yet.
2. Take a fresh backup: `sqlite3 data/ila.db "VACUUM INTO 'ila-YYYY-MM-DD.db'"`, or copy the file while the server is stopped.
3. Set the mail variables, restart, and sign up once with your own email to check the link arrives.
4. Set the Razorpay **test** variables and add the webhook in the Razorpay test dashboard. Do one full run: subscribe with a test card or UPI, see the `subscription.charged` webhook, then cancel.
5. Decide billing for existing restaurants. They stay `legacy` until you set trial dates or tick "Billed by arrangement" in Platform admin.
6. Only after step 4 passes, and only if you decide to: set live keys and `ILA_BILLING_LIVE=I_AUTHORISE_LIVE_BILLING`.

## Known limits

- When a renewal fails (`pending`), the owner keeps access until the paid period ends, then becomes `expired`. There are no extra grace days.
- A lapsed paid plan shows the same "trial ended" wording as an expired trial.
- A `halted` subscription must be cancelled before the owner can subscribe again.
- Reminder emails go only to self-sign-up restaurants. Restaurants created by the platform admin get in-app reminders only.
- Razorpay may make a small authorisation debit when the mandate is set up. The Billing page does not mention it.
- Razorpay test mode itself was not exercised, because no test keys were available. The flows were tested against a local fake of the Razorpay API (`test/v1-saas.test.mjs`).
- The landing-page photographs are hotlinked from Wikimedia Commons and the WordPress Photo Directory, with credits in the footer.
- The Malayalam UI and full role-screen redesigns are not part of V1.
