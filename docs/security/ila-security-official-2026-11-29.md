# ILA security and safety review (official) – 29 Nov 2026

Owner: Sentinel (Security lead). Issue: PHO-131. Parent: PHO-124.
Scope: public Wi-Fi threat model, login and sessions, demo staff logins (PHO-96), UPI and bill links, data in `data/ila.db`.
Method: line-by-line read of `server.mjs` (1057 lines), `scripts/demo-data.mjs`, `seed.mjs`, `public/hotel.html`, `public/assets/menu.js`, and the client escaping helpers. No code changed. `data/` was not opened (so the database was not changed). The data findings come from the schema and from the code that writes each table.

Assumptions:
- Production runs behind a Cloudflare tunnel with an `https` `PUBLIC_URL`. Sales demos run on the laptop with an `http` LAN address on hotel Wi-Fi.
- The demo password is public on purpose (it is shown by `/api/demo/info`). We do not count that alone as a finding.

## Status of the 26 Nov review

| 26 Nov item | Status now | Evidence |
|---|---|---|
| Critical: demo reset/login trusted LAN IPs | **Fixed for reset.** Reset needs a presenter token that only loopback can get. Login is now open to everyone on purpose (see F2). | server.mjs:815-817, 824, 835-836 |
| High: `sid` cookie has no `Secure` flag on http | **Partly fixed.** `Secure` is set only when `PUBLIC_URL` is https. LAN demo mode is still plain http. | server.mjs:139, 823 |
| High: no anti-framing headers | **Fixed.** `X-Frame-Options: SAMEORIGIN` and CSP `frame-ancestors 'self'`. | server.mjs:1006, 1011 |
| Medium: login rate limit by IP only | **Partly fixed.** The limit now uses IP+email (10) and IP (100). New bypass: see F3. | server.mjs:374-377 |
| Medium: no HSTS | **Fixed when https.** | server.mjs:1015 |
| Medium: no CSP | **Fixed, but weak.** `script-src` allows `'unsafe-inline'` (see F1). | server.mjs:1004 |
| Medium: audit hash chain can be rewritten by anyone with DB access | **Still open.** No change. | server.mjs:91-99 |
| Low: DPDP notice for guest data | **Not accurate.** Orders do not store guest names or phone numbers. The personal data is in `leads` (prospect names and phones) and in staff emails and IPs. A notice and a retention rule are still necessary for `leads`. | server.mjs:43-46, 52-53, 241 |

## New findings, ranked by real risk

### F1 – High: anyone on the internet can put a script link on the public demo menu
- `/api/demo/login` gives a demo **owner** session to anyone, with no check (server.mjs:827-833). The public tunnel can reach it.
- An owner can save any value in `profile` with no URL check (server.mjs:424). This includes `review_url` and `maps_url`.
- These values go into `href` with HTML escaping only. The scheme is not checked (hotel.html:59, 67-68; menu.js:207). So a `javascript:` URL gets through.
- CSP allows `'unsafe-inline'` scripts (server.mjs:1004). Thus CSP does not stop `javascript:` URLs.
- The guest menu `/m/kayal-kitchen` has the same origin as `/dashboard` and `/admin` (server.mjs:988-1000). If a signed-in owner or super admin clicks "Review us" or "Directions", the script could call `/api/*` with their session. Sales staff open this page in front of prospects.
- Some uncertainty: the links use `target="_blank" rel="noopener"`, and this can stop the script in some browsers. Shield must test this in Chrome and Android WebView. Until the test is done, treat it as exploitable.
- Not in the 26 Nov review.

### F2 – High: the public demo can be damaged, and the nightly reset does not repair it
- Anyone can be the demo owner (F1). The owner can delete dishes, categories and tables, rename the restaurant, and change the profile and theme (server.mjs:419-424, 489-495, 536-542, 623-629).
- `resetDemo` repairs only orders, payments, tabs, requests, audit, staff and payment settings (demo-data.mjs:32-42). It does not repair items, categories, tables, profile, theme or name. So damage stays until someone fixes it by hand. This includes deleting the `kayal-t5` table that the presenter link uses (server.mjs:824).
- Uploads: the demo owner (and staff and kitchen) can upload 3 MB images with no limit on how many (server.mjs:460-468). Uploads are never deleted, so the disk can fill. Menu import takes 2000 rows for each call (server.mjs:554).
- Business risk: a prospect sees offensive or broken content during a sales meeting.
- Not in the 26 Nov review.

### F3 – High: the login rate limit can be bypassed with a forged header
- The client IP comes from the `cf-connecting-ip` header, which the client can send (server.mjs:374; also audit IPs at server.mjs:84).
- The server listens on `0.0.0.0:4000` (server.mjs:1056). Anyone on the same Wi-Fi can connect directly, without Cloudflare, and send a new forged IP with each request. Then there is no limit on password guesses for any owner, staff or super admin.
- The default super admin email is easy to guess: `admin@photographicode.local` (server.mjs:1045).
- The same forged header also puts false IPs in the audit trail.
- Not in the 26 Nov review. The 26 Nov fix (IP+email) does not stop this.

### F4 – Medium: in prepay mode a guest can get food without paying
- When a guest taps UPI "I've paid" or "pay at counter", the order moves from `awaiting_payment` to `placed`. This happens before staff confirm that the money arrived (server.mjs:347, 353).
- So prepay gives no protection. The kitchen starts cooking because of an unverified claim. Staff can reject it later (server.mjs:652), but the food is already made.
- The UPI link is made in the browser from server data (menu.js:216). The amount comes from the server bill, so the guest cannot change the price. This part is safe.
- Not in the 26 Nov review.

### F5 – Medium: one table QR code works without limit, from anywhere, forever
- The table token is the only key a guest needs. It never changes (server.mjs:158-161, 612). Anyone who has a photo of the QR code can order, call the waiter or claim a payment from far away.
- `/order`, `/request`, `/pay` and `/api/leads` have no rate limit (server.mjs:238, 277, 315, 324). Each order can have 60 lines × 50 quantity (server.mjs:286-290). A prank sender can flood the kitchen screen.
- Real tokens have 72 bits of random data (server.mjs:612), so nobody can guess them. The demo tokens `kayal-t1..8` are easy to guess (seed.mjs:49). That is acceptable for the demo only.
- Not in the 26 Nov review.

### F6 – Medium: Razorpay check uses an empty key after the owner removes the keys
- When the owner removes `rp_key_id`, the secret is deleted (server.mjs:444). After that, a `created` Razorpay payment is checked with an HMAC that has an empty key (server.mjs:362). Anyone can calculate that HMAC, so a guest can mark a pending online payment as paid.
- The risk is narrow (it needs a pending payment and a key change at the same time), but the fix costs one line.
- Not in the 26 Nov review.

### F7 – Medium: secrets in the database and the data folder are stored as plain text
- Each hotel's Razorpay `rp_key_secret` is stored as plain text in `hotels.settings` (server.mjs:442). Anyone who gets a copy of `ila.db` or a backup can take payments as that hotel.
- The super admin password is written as plain text to `data/ADMIN-LOGIN.txt`, and the file is never removed (server.mjs:1048).
- `data/` is git-ignored (`.gitignore`), and `/uploads/` cannot reach files outside `data/uploads` (server.mjs:947-948). So these files are not on the web. The risk is a stolen laptop or a leaked backup.
- Not in the 26 Nov review.

### F8 – Medium: sessions are not revoked, and super admin actions are not logged
- A session lasts 30 days and cannot be ended from another device (server.mjs:138).
- A password change does not end other sessions (server.mjs:408). A super admin password reset does not end them either (server.mjs:925). A stolen cookie stays valid after the owner changes the password.
- Super admin "log in as owner", status/paid changes and hotel delete are not written to the audit trail (server.mjs:914-935). Support access to a hotel's dashboard leaves no record.
- Not in the 26 Nov review.

### F9 – Low: other points
- LAN demo mode sends the presenter to `http://<lan-ip>:4000` (server.mjs:823). Real owner logins on that address are plain text on hotel Wi-Fi. This is covered by the 26 Nov `Secure` item. Rule: only use demo logins on LAN.
- A device on the LAN can skip the http→https redirect if it sends `X-Forwarded-For` (server.mjs:1017). This only affects the attacker's own traffic. Low.
- The number of SSE connections has no limit (server.mjs:116-123, 276), so many connections could use up server memory.
- `/api/qr.svg` makes a QR code for any text on our domain (server.mjs:250-255). Someone could use it for phishing.
- A dish photo can link to any `https://` image (server.mjs:508). The image host then sees guest IPs.
- `demo_super` can create sandbox owners with any email until the nightly wipe (server.mjs:892-898). A real person's email can be held for up to one day.

## What is already good (checked)
- Every hotel query is limited by `hotel_id` from the session. No cross-tenant read or write was found in the staff or owner routes.
- Prices and totals always come from the database, not from the client (server.mjs:283-296).
- Passwords use scrypt with a salt and a timing-safe compare (server.mjs:74-78).
- CSRF: every write must be JSON, and the cookie is `SameSite=Lax` (server.mjs:1030, 139).
- Static file paths cannot escape their folder (server.mjs:946-948).
- CSV export blocks formula injection (server.mjs:575).
- Demo payment details stay fixed for demo owners (server.mjs:443), and demo passwords cannot be changed (server.mjs:404).
- Guest IPs are not stored in the audit trail (server.mjs:84).

## Fixes to hand to Atlas (small diffs, no new dependencies)
1. **F1:** In `PUT /api/hotel`, accept only `https:` for profile URL fields (`review_url`, `maps_url`, `cover`, `logo`). In the client, also check the scheme before writing any `href`.
2. **F2:** Give the demo owner session read-only access to menu, tables and profile (or block deletes and uploads for the demo slug). Make `resetDemo` restore the menu, tables, profile, theme and name from `seed.mjs`. Limit the uploads for each hotel and delete the demo uploads at reset.
3. **F3:** Read `cf-connecting-ip` only when the socket is loopback (the tunnel). Otherwise use `remoteAddress`. Do the same for audit IPs. Also think about binding to `127.0.0.1` when the server is not in LAN demo mode.
4. **F4:** In prepay mode, keep orders in `awaiting_payment` until staff confirm the payment. Or show a clear "unverified" label to the kitchen.
5. **F5:** Add a small in-memory rate limit for each table and each IP on `/order`, `/request`, `/pay` and `/api/leads`. Let owners regenerate a table token.
6. **F6:** In `/pay/verify`, return an error if `rp_key_secret` is empty.
7. **F8:** On a password change or reset, delete the user's other sessions. Write super admin actions to the audit trail.
8. **F7 (later):** Encrypt `rp_key_secret` with a key from an environment variable. Delete `ADMIN-LOGIN.txt` after the first sign-in.

Not for Atlas (needs a board or lawyer decision): a DPDP privacy notice and a retention period for `leads` data. Lex's team must write these before a public launch.

## Sign-off
- Launch gate: **not approved** for public launch until F1, F2 and F3 are fixed and Shield has tested them again. The demo can still be used in person on the presenter laptop.
