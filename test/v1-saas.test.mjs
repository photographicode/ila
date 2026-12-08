// V1 self-service SaaS end to end: signup, email verification, onboarding, 7-day trial, expiry, ILA Razorpay
// subscription (against a local fake of the Razorpay API, test keys only), webhooks, cancel, reactivation, isolation, export.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PORT = 4193, BASE = `http://localhost:${PORT}`;
const RP_PORT = 4192; // fake Razorpay API
const KEY = 'rzp_test_ilaFake', SECRET = 'ila-key-secret-test', WEBHOOK = 'ila-webhook-secret-test';
const DAY = 864e5;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-v1-'));
let srv, rp, db;
const jar = {};
async function call(who, method, url, body, headers = {}) {
  const r = await fetch(BASE + url, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', cookie: jar[who] || '', ...headers }, body: body && JSON.stringify(body) });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, body: json, text };
}

// Fake Razorpay: records every request and answers like the real subscriptions API.
const rpLog = []; const subs = {}; let subN = 0;
function fakeRazorpay(req, res) {
  let raw = ''; req.on('data', d => raw += d); req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null; rpLog.push({ method: req.method, url: req.url, body, auth: req.headers.authorization });
    const send = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'POST' && req.url === '/v1/plans') return send({ id: 'plan_fake999', ...body });
    if (req.method === 'POST' && req.url === '/v1/subscriptions') { const id = 'sub_fake' + (++subN); subs[id] = { id, status: 'created', ...body }; return send({ ...subs[id], short_url: 'https://rzp.io/i/' + id }); }
    let m = /^\/v1\/subscriptions\/([^/]+)$/.exec(req.url);
    if (req.method === 'GET' && m) return subs[m[1]] ? send(subs[m[1]]) : send({ error: { description: 'not found' } }, 404);
    m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(req.url);
    if (req.method === 'POST' && m) { const s = subs[m[1]]; if (!body.cancel_at_cycle_end) s.status = 'cancelled'; return send(s); }
    send({ error: { description: 'unknown' } }, 400);
  });
}
const outbox = () => { try { return fs.readFileSync(path.join(dir, 'outbox.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
const tokenFor = email => { const m = outbox().filter(x => x.to === email).map(x => /verify-email\?token=(\S+)/.exec(x.text)).filter(Boolean).pop(); return m && m[1]; };
const hotelRow = slug => db.prepare('SELECT * FROM hotels WHERE slug=?').get(slug);
const setRow = (slug, patch) => db.prepare(`UPDATE hotels SET ${Object.keys(patch).map(k => k + '=?').join(',')} WHERE slug=?`).run(...Object.values(patch), slug);
async function webhook(event, sub, eventId, secret = WEBHOOK) {
  const raw = JSON.stringify({ event, payload: { subscription: { entity: sub } } });
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const r = await fetch(BASE + '/api/billing/webhook', { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig, 'x-razorpay-event-id': eventId } });
  return { status: r.status, body: await r.json() };
}
async function signupAndVerify(who, email, name) {
  const r = await call(who, 'POST', '/api/signup', { email, password: 'correct-horse-1', name });
  assert.equal(r.status, 200);
  const v = await call(who, 'POST', '/api/verify-email', { token: tokenFor(email) });
  assert.equal(v.status, 200);
  return v.body;
}

before(async () => {
  rp = http.createServer(fakeRazorpay).listen(RP_PORT);
  srv = spawn(process.execPath, ['server.mjs'], { stdio: 'inherit', env: { ...process.env, PORT, DATA_DIR: dir, SUPER_PASSWORD: 'super-secret-1', DEMO_HISTORY: '0',
    MAIL_TRANSPORT: 'outbox', ILA_RAZORPAY_KEY_ID: KEY, ILA_RAZORPAY_KEY_SECRET: SECRET, ILA_RAZORPAY_WEBHOOK_SECRET: WEBHOOK, ILA_RAZORPAY_API_BASE: `http://127.0.0.1:${RP_PORT}` } });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  db = new DatabaseSync(path.join(dir, 'ila.db')); db.exec('PRAGMA busy_timeout=5000');
  await call('su', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' });
});
after(() => { srv.kill(); rp.close(); try { db.close(); } catch {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('signup: open with verified mail, generic answer, no session or account access before verification', async () => {
  const st = (await call('x', 'GET', '/api/signup/status')).body;
  assert.deepEqual([st.open, st.billing_online, st.plan.price, st.plan.trial_days], [true, true, '₹999', 7]);
  assert.equal((await call('a', 'POST', '/api/signup', { email: 'bad', password: 'correct-horse-1' })).status, 400);
  assert.equal((await call('a', 'POST', '/api/signup', { email: 'asha@cafe.test', password: 'short' })).status, 400);
  const r = await call('a', 'POST', '/api/signup', { email: 'Asha@Cafe.test', password: 'correct-horse-1', name: 'Asha' });
  assert.equal(r.status, 200); assert.ok(!jar.a, 'no session before the email is verified');
  assert.ok(!/token/i.test(r.text), 'the token is never in the response');
  assert.equal((await call('a', 'POST', '/api/login', { email: 'asha@cafe.test', password: 'correct-horse-1' })).status, 403, 'unverified login is refused');
  // a second signup with the same email: same answer, no second account
  const again = await call('z', 'POST', '/api/signup', { email: 'asha@cafe.test', password: 'other-password-9' });
  assert.deepEqual(again.body, r.body);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE email='asha@cafe.test'").get().n, 1);
});

test('verify: one-time token starts a session and leads to onboarding', async () => {
  const token = tokenFor('asha@cafe.test'); assert.ok(token);
  assert.equal((await call('a', 'POST', '/api/verify-email', { token: token + 'x' })).status, 400);
  const v = await call('a', 'POST', '/api/verify-email', { token });
  assert.equal(v.status, 200); assert.equal(v.body.next, '/onboarding');
  assert.equal((await call('a2', 'POST', '/api/verify-email', { token })).status, 400, 'token is single use');
  const me = (await call('a', 'GET', '/api/me')).body;
  assert.equal(me.needs_onboarding, true);
  assert.ok(!db.prepare('SELECT * FROM email_tokens').all().some(t => t.hash === token), 'only the hash is stored');
});

test('onboarding: restaurant, owner link, tables and 7-day trial in one step; slugs never collide', async () => {
  const before = Date.now();
  const r = await call('a', 'POST', '/api/onboarding', { name: 'Kayal Kitchen', city: 'Kochi', phone: '+91 90000 00000', tables: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.slug, 'kayal-kitchen-2', 'the demo slug is never reused');
  assert.ok(Math.abs(r.body.trial_ends_at - (before + 7 * DAY)) < 60e3);
  assert.equal((await call('a', 'POST', '/api/onboarding', { name: 'Again' })).status, 409);
  const h = hotelRow('kayal-kitchen-2');
  assert.deepEqual([h.sandbox, h.self_signup, h.subscription_status, h.plan_code, h.status], [0, 1, 'trialing', 'ila_restaurant_999', 'trial']);
  assert.equal(JSON.parse(h.settings).tax_pct, 0, 'no tax is added by default');
  const me = (await call('a', 'GET', '/api/me')).body;
  assert.equal(me.needs_onboarding, false);
  assert.deepEqual([me.hotel.billing.state, me.hotel.billing.days_left, me.hotel.billing.reminder], ['trial', 7, null]);
  assert.equal((await call('a', 'GET', '/api/tables')).body.length, 3);
  // a second owner with the same restaurant name gets the next free slug
  await signupAndVerify('b', 'ben@cafe.test', 'Ben');
  assert.equal((await call('b', 'POST', '/api/onboarding', { name: 'Kayal Kitchen', tables: 1 })).body.slug, 'kayal-kitchen-3');
});

test('owner branding: name, colours, cover and links are saved; unsafe values are dropped', async () => {
  const r = await call('a', 'PUT', '/api/hotel', { name: 'Asha’s Kayal Kitchen', theme: { preset: 'leaf', brand: '#a33b20', bg: 'red;}</style>' },
    profile: { tagline: 'Homely Kerala meals', cover: '/uploads/cover.webp', logo: 'javascript:alert(1)', maps_url: 'http://maps.example', review_url: 'https://g.page/r/x' } });
  assert.equal(r.status, 200);
  const pub = (await call('g', 'GET', '/api/public/kayal-kitchen-2')).body.hotel;
  assert.equal(pub.name, 'Asha’s Kayal Kitchen');
  assert.equal(pub.theme.brand, '#a33b20'); assert.equal(JSON.parse(hotelRow('kayal-kitchen-2').theme).bg, undefined, 'unsafe colour not stored');
  assert.equal(pub.profile.cover, '/uploads/cover.webp'); assert.equal(pub.profile.tagline, 'Homely Kerala meals');
  const stored = JSON.parse(hotelRow('kayal-kitchen-2').profile);
  assert.ok(!stored.logo && !pub.profile.logo, 'javascript: logo dropped'); assert.ok(!stored.maps_url && !pub.profile.maps_url, 'http link dropped'); assert.equal(pub.profile.review_url, 'https://g.page/r/x');
});

test('existing restaurant: saving its own theme and profile back changes nothing (no silent data loss)', async () => {
  await call('do', 'POST', '/api/demo/login', { role: 'owner' });
  const h1 = (await call('do', 'GET', '/api/hotel')).body;
  assert.equal((await call('do', 'PUT', '/api/hotel', { theme: h1.theme, profile: h1.profile })).status, 200);
  const h2 = (await call('do', 'GET', '/api/hotel')).body;
  assert.deepEqual(h2.theme, h1.theme); assert.deepEqual(h2.profile, h1.profile);
});

test('cover photo: owner uploads an image, saves it as the cover, guests see it', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const up = await call('a', 'POST', '/api/upload', { data: png });
  assert.equal(up.status, 200); assert.ok(up.body.url.startsWith('/uploads/'));
  const hotel = (await call('a', 'GET', '/api/hotel')).body;
  assert.equal((await call('a', 'PUT', '/api/hotel', { profile: { ...hotel.profile, cover: up.body.url } })).status, 200);
  assert.equal((await call('g', 'GET', '/api/public/kayal-kitchen-2')).body.hotel.profile.cover, up.body.url);
  const img = await fetch(BASE + up.body.url); assert.equal(img.status, 200); assert.ok(img.headers.get('content-type').startsWith('image/png'));
});

let itemId, tableTok;
test('trial: guests order, in-app and email reminders on days 5 to 7 (each sent once)', async () => {
  assert.deepEqual((await call('a', 'POST', '/api/menu/import', { rows: [{ name: 'Appam', category: 'Breakfast', price: 30, veg: true }] })).body, { added: 1, skipped: 0 });
  itemId = (await call('g', 'GET', '/api/public/kayal-kitchen-2')).body.menu.flatMap(c => c.items)[0].id;
  tableTok = (await call('a', 'GET', '/api/tables')).body[0].token;
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen-2/order', { table: tableTok, items: [{ id: itemId, qty: 1 }] })).status, 200);
  const now = Date.now();
  setRow('kayal-kitchen-2', { trial_started_at: now - 4.5 * DAY, trial_ends_at: now + 2.5 * DAY });
  const b = (await call('a', 'GET', '/api/me')).body.hotel.billing;
  assert.deepEqual([b.trial_day, b.reminder.level], [5, 'warn']);
  const sent = (await call('su', 'POST', '/api/super/run-reminders')).body.sent;
  assert.ok(sent >= 1);
  assert.equal(outbox().filter(m => m.to === 'asha@cafe.test' && /days left in your free trial/.test(m.subject)).length, 1);
  await call('su', 'POST', '/api/super/run-reminders');
  assert.equal(outbox().filter(m => m.to === 'asha@cafe.test' && /free trial/.test(m.subject)).length, 1, 'not sent twice on the same day');
});

test('expired trial: no new orders or paid edits, menu still public, data readable and exportable, nothing deleted', async () => {
  const orders = db.prepare('SELECT COUNT(*) n FROM orders WHERE hotel_id=?').get(hotelRow('kayal-kitchen-2').id).n;
  setRow('kayal-kitchen-2', { trial_ends_at: Date.now() - 1000 });
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen-2/order', { table: tableTok, items: [{ id: itemId, qty: 1 }] })).status, 402);
  const pub = await call('g', 'GET', '/api/public/kayal-kitchen-2');
  assert.equal(pub.status, 200); assert.equal(pub.body.menu.flatMap(c => c.items).length, 1);
  assert.equal(pub.body.hotel.settings.accepting, false, 'guests see the please-ask-a-waiter note before building a cart');
  assert.equal((await call('a', 'POST', '/api/menu/import', { rows: [{ name: 'Puttu', category: 'Breakfast', price: 40 }] })).status, 402);
  assert.equal((await call('a', 'PUT', '/api/hotel', { name: 'Renamed' })).status, 402);
  assert.equal((await call('a', 'GET', '/api/menu')).status, 200);
  const exp = await call('a', 'GET', '/api/export/restaurant.json');
  assert.equal(exp.status, 200); assert.equal(exp.body.hotel.slug, 'kayal-kitchen-2'); assert.equal(exp.body.orders.length, orders);
  assert.equal((await call('a', 'GET', '/api/export/orders.csv')).status, 200);
  const bill = (await call('a', 'GET', '/api/billing')).body;
  assert.deepEqual([bill.entitlement.state, bill.reminder.level, bill.online, bill.mode], ['expired', 'expired', true, 'test']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM orders WHERE hotel_id=?').get(hotelRow('kayal-kitchen-2').id).n, orders);
});

test('no auto-charge: subscribing needs explicit consent; during a trial the first charge waits for the trial end', async () => {
  assert.equal((await call('b', 'POST', '/api/billing/subscribe', {})).status, 400);
  assert.equal(rpLog.filter(r => r.url === '/v1/subscriptions').length, 0, 'nothing reaches Razorpay without consent');
  const ends = hotelRow('kayal-kitchen-3').trial_ends_at;
  const s = await call('b', 'POST', '/api/billing/subscribe', { consent: true });
  assert.equal(s.status, 200);
  assert.equal(s.body.key, KEY); assert.ok(!s.text.includes(SECRET), 'the key secret never reaches the browser');
  const sent = rpLog.find(r => r.url === '/v1/subscriptions').body;
  assert.equal(sent.start_at, Math.floor(ends / 1000), 'first charge on the day the trial ends, not before');
  assert.equal(sent.plan_id, 'plan_fake999');
  assert.equal(rpLog.find(r => r.url === '/v1/plans').body.item.amount, 99900);
  // a second click reuses the unfinished checkout instead of creating another subscription
  assert.equal((await call('b', 'POST', '/api/billing/subscribe', { consent: true })).body.reused, true);
  assert.equal(rpLog.filter(r => r.url === '/v1/subscriptions').length, 1);
  // the owner comes back after the trial ended: the old checkout promised a later first charge, so it is replaced
  const old = s.body.subscription_id; const keepEnds = hotelRow('kayal-kitchen-3').trial_ends_at;
  setRow('kayal-kitchen-3', { trial_ends_at: Date.now() - 1000 });
  const fresh = await call('b', 'POST', '/api/billing/subscribe', { consent: true });
  assert.notEqual(fresh.body.subscription_id, old); assert.equal(fresh.body.reused, undefined);
  assert.equal(rpLog.filter(r => r.url === '/v1/subscriptions').pop().body.start_at, undefined, 'charged on authorisation now');
  assert.ok(rpLog.some(r => r.url === `/v1/subscriptions/${old}/cancel`), 'the abandoned checkout is cancelled');
  setRow('kayal-kitchen-3', { trial_ends_at: keepEnds });
});

let subA;
test('authorisation: a browser success callback alone does not activate anything', async () => {
  const s = await call('a', 'POST', '/api/billing/subscribe', { consent: true });
  subA = s.body.subscription_id;
  assert.equal(rpLog.filter(r => r.url === '/v1/subscriptions').pop().body.start_at, undefined, 'expired trial: charged on authorisation');
  assert.equal((await call('a', 'POST', '/api/billing/verify', { razorpay_payment_id: 'pay_1', razorpay_signature: 'forged' })).status, 400);
  const sig = crypto.createHmac('sha256', SECRET).update(`pay_1|${subA}`).digest('hex');
  const v = await call('a', 'POST', '/api/billing/verify', { razorpay_payment_id: 'pay_1', razorpay_signature: sig });
  assert.equal(v.status, 200);
  assert.equal(v.body.billing.entitlement.state, 'expired', 'Razorpay still says created: not paid');
  assert.ok(rpLog.some(r => r.method === 'GET' && r.url === `/v1/subscriptions/${subA}`), 'the server asked Razorpay itself');
});

test('webhooks: bad signature refused; charged activates; duplicate ignored; renewal extends; failure flagged', async () => {
  const now = Math.floor(Date.now() / 1000);
  const entity = (status, start, end) => ({ id: subA, status, current_start: start, current_end: end });
  assert.equal((await webhook('subscription.charged', entity('active', now, now + 30 * 86400), 'evt_bad', 'wrong-secret')).status, 400);
  assert.equal(hotelRow('kayal-kitchen-2').current_period_end, null);
  const c1 = await webhook('subscription.charged', entity('active', now, now + 30 * 86400), 'evt_1');
  assert.deepEqual(c1.body, { ok: true, applied: true });
  let h = hotelRow('kayal-kitchen-2');
  assert.deepEqual([h.subscription_status, h.payment_status, h.status, h.current_period_end], ['active', 'paid', 'active', (now + 30 * 86400) * 1000]);
  assert.ok(h.launch_locked_until > Date.now() + 300 * DAY, 'one of the first 10: ₹999 locked for 12 months');
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen-2/order', { table: tableTok, items: [{ id: itemId, qty: 1 }] })).status, 200, 'orders work again');
  assert.equal((await call('a', 'PUT', '/api/hotel', { name: 'Asha’s Kayal Kitchen' })).status, 200);
  // the same event delivered twice changes nothing the second time
  const dup = await webhook('subscription.charged', entity('active', now, now + 30 * 86400), 'evt_1');
  assert.equal(dup.body.duplicate, true);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_events WHERE event_id='evt_1'").get().n, 1);
  // renewal moves the paid period forward
  await webhook('subscription.charged', entity('active', now + 30 * 86400, now + 60 * 86400), 'evt_2');
  assert.equal(hotelRow('kayal-kitchen-2').current_period_end, (now + 60 * 86400) * 1000);
  // renewal failure: flagged, owner keeps the paid period, in-app warning shows
  await webhook('subscription.pending', entity('pending', now + 30 * 86400, now + 60 * 86400), 'evt_3');
  h = hotelRow('kayal-kitchen-2');
  assert.deepEqual([h.payment_status, h.subscription_status], ['failed', 'pending']);
  const b = (await call('a', 'GET', '/api/billing')).body;
  assert.deepEqual([b.entitlement.state, b.reminder.level], ['paid', 'warn']);
  // events for subscriptions that belong to no restaurant are logged, never applied
  assert.deepEqual((await webhook('subscription.charged', { id: 'sub_unknown', status: 'active', current_end: now + 99 * 86400 }, 'evt_4')).body, { ok: true, applied: false });
});

test('cancel stops further charges at the end of the paid month; reactivation makes a new subscription', async () => {
  const c = await call('a', 'POST', '/api/billing/cancel', { confirm: true });
  assert.equal(c.status, 200);
  assert.deepEqual(rpLog.filter(r => r.url === `/v1/subscriptions/${subA}/cancel`).pop().body, { cancel_at_cycle_end: true });
  assert.deepEqual([c.body.billing.entitlement.state, c.body.billing.entitlement.cancelling], ['paid', true]);
  await webhook('subscription.cancelled', { id: subA, status: 'cancelled' }, 'evt_5');
  assert.ok(hotelRow('kayal-kitchen-2').cancelled_at);
  setRow('kayal-kitchen-2', { current_period_end: Date.now() - 1000 });
  assert.equal((await call('a', 'GET', '/api/billing')).body.entitlement.state, 'expired');
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen-2/order', { table: tableTok, items: [{ id: itemId, qty: 1 }] })).status, 402);
  // reactivate
  const r = await call('a', 'POST', '/api/billing/subscribe', { consent: true });
  assert.equal(r.status, 200); assert.notEqual(r.body.subscription_id, subA);
  const now = Math.floor(Date.now() / 1000);
  // a late event for the old, cancelled subscription no longer touches the restaurant
  assert.equal((await webhook('subscription.charged', { id: subA, status: 'active', current_end: now + 30 * 86400 }, 'evt_6')).body.applied, false);
  await webhook('subscription.charged', { id: r.body.subscription_id, status: 'active', current_start: now, current_end: now + 30 * 86400 }, 'evt_7');
  assert.equal((await call('a', 'GET', '/api/billing')).body.entitlement.state, 'paid');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM hotels WHERE launch_locked_until IS NOT NULL').get().n, 1, 'the launch lock is counted once per outlet');
});

test('halted after failed retries: subscribing again stops the old mandate first', async () => {
  const cur = hotelRow('kayal-kitchen-2').rp_subscription_id;
  await webhook('subscription.halted', { id: cur, status: 'halted' }, 'evt_8');
  assert.equal(hotelRow('kayal-kitchen-2').subscription_status, 'halted');
  const r = await call('a', 'POST', '/api/billing/subscribe', { consent: true });
  assert.equal(r.status, 200); assert.notEqual(r.body.subscription_id, cur);
  assert.deepEqual(rpLog.filter(x => x.url === `/v1/subscriptions/${cur}/cancel`).pop().body, { cancel_at_cycle_end: false });
});

test('tenant isolation, demo admin limits, and guest payments kept apart from ILA billing', async () => {
  const hb = hotelRow('kayal-kitchen-3');
  assert.equal((await call('b', 'POST', '/api/menu/import', { rows: [{ name: 'Dosa', category: 'Breakfast', price: 50 }] })).status, 200);
  const itemB = (await call('g', 'GET', '/api/public/kayal-kitchen-3')).body.menu.flatMap(c => c.items)[0].id;
  const tokB = (await call('b', 'GET', '/api/tables')).body[0].token;
  const idB = (await call('g', 'POST', '/api/public/kayal-kitchen-3/order', { table: tokB, items: [{ id: itemB, qty: 1 }] })).body.orderId;
  assert.ok(idB);
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen-2/order', { table: tokB, items: [{ id: itemB, qty: 1 }] })).status, 404, "B's table does not open A's menu");
  assert.ok([403, 404].includes((await call('a', 'PUT', `/api/orders/${idB}`, { status: 'ready' })).status), "owner A cannot touch B's order");
  assert.equal((await call('a', 'GET', '/api/export/restaurant.json')).body.orders.some(o => o.id === idB), false);
  assert.equal((await call('a', 'POST', '/api/super/run-reminders')).status, 403);
  // demo super admin never sees self-signup restaurants
  await call('ds', 'POST', '/api/demo/login', { role: 'demo_super' });
  const ov = (await call('ds', 'GET', '/api/super/overview')).body;
  assert.ok(!ov.hotels.some(h => h.self_signup));
  assert.equal((await call('ds', 'PUT', `/api/super/hotels/${hb.id}`, { billing_exempt: true })).status, 404);
  // guest payments: the restaurant's own Razorpay keys never mix with ILA's and never leave the server
  assert.equal((await call('b', 'PUT', '/api/hotel', { settings: { rp_key_id: 'rzp_test_guestB', rp_key_secret: 'guest-secret-B' } })).status, 200);
  const exp = (await call('b', 'GET', '/api/export/restaurant.json')).text;
  assert.ok(!exp.includes('guest-secret-B') && !exp.includes(SECRET));
  assert.ok(!(await call('g', 'GET', '/api/public/kayal-kitchen-3')).text.includes('guest-secret-B'));
  const ilaCalls = rpLog.filter(r => r.auth);
  assert.ok(ilaCalls.length && ilaCalls.every(r => r.auth === 'Basic ' + Buffer.from(`${KEY}:${SECRET}`).toString('base64')), 'subscription calls use only ILA keys');
});

test('platform admin: lifecycle numbers, exempt and trial extension; legacy restaurants keep working', async () => {
  const ov = (await call('su', 'GET', '/api/super/overview')).body;
  assert.equal(ov.mrr, 999);
  assert.ok(ov.lifecycle.signups >= 2 && ov.lifecycle.converted >= 1);
  const hb = hotelRow('kayal-kitchen-3');
  setRow('kayal-kitchen-3', { trial_ends_at: Date.now() - 1000 });
  assert.equal((await call('su', 'PUT', `/api/super/hotels/${hb.id}`, { extend_trial_days: 7 })).status, 200);
  assert.equal((await call('b', 'GET', '/api/billing')).body.entitlement.state, 'trial');
  assert.equal((await call('su', 'PUT', `/api/super/hotels/${hb.id}`, { billing_exempt: true })).status, 200);
  assert.equal((await call('b', 'GET', '/api/billing')).body.entitlement.state, 'exempt');
  // the pre-V1 restaurant has no trial fields and is untouched by the gate
  const legacy = hotelRow('kayal-kitchen');
  assert.equal(legacy.trial_ends_at, null);
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu.flatMap(c => c.items)[0];
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t4', items: [{ id: item.id, qty: 1 }] })).status, 200);
});
