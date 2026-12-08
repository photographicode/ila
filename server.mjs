// Photographicode Menu — multi-tenant QR menu & table ordering platform.
// One Node process: platform site, super-admin, hotel dashboards, guest menus, hotel websites.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import os from 'node:os';
import { resetDemo, DEMO_SLUG, DEMO_STAFF, DEMO_SUPER, DEMO_PASSWORD } from './scripts/demo-data.mjs';
import { PLAN, DAY, TRIAL_MS, entitlement, reminderFor, webhookOk, checkoutOk, patchFromSubscription } from './lib/billing.mjs';
import { makeMailer } from './lib/mail.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });
const PORT = +process.env.PORT || 4000;
// Loopback by default (founder security decision, 8 Dec 2026): the Cloudflare tunnel reaches 127.0.0.1, so it still works.
// Set HOST=0.0.0.0 only for a deliberate LAN phone demo.
const HOST = process.env.HOST || '127.0.0.1';
const LAN = !/^(127\.|localhost$|::1$)/.test(HOST);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const BASE_HOST = new URL(PUBLIC_URL).hostname;
const PLAN_PRICE = { standard: PLAN.amount_paise / 100 }; // ₹999 per outlet per month: one plan, everything included (founder, 8 Dec 2026)
// ILA's own SaaS billing keys. Separate from each restaurant's guest-payment keys (hotels.settings.rp_key_*). Server-side only.
const ILA_RP = {
  key: process.env.ILA_RAZORPAY_KEY_ID || '', secret: process.env.ILA_RAZORPAY_KEY_SECRET || '',
  webhook: process.env.ILA_RAZORPAY_WEBHOOK_SECRET || '', plan: process.env.ILA_RAZORPAY_PLAN_ID || '',
  // Live keys need the founder's explicit production switch; the API base may be pointed at a local fake only in test mode.
  live: process.env.ILA_BILLING_LIVE === 'I_AUTHORISE_LIVE_BILLING',
};
ILA_RP.base = ILA_RP.key.startsWith('rzp_test_') && process.env.ILA_RAZORPAY_API_BASE ? process.env.ILA_RAZORPAY_API_BASE : 'https://api.razorpay.com';
const billingReady = () => !!(ILA_RP.key && ILA_RP.secret && ILA_RP.webhook) && (ILA_RP.key.startsWith('rzp_test_') || (ILA_RP.live && ILA_RP.key.startsWith('rzp_live_')));
const mailer = makeMailer({ env: process.env, publicUrl: PUBLIC_URL, dataDir: DATA });

const db = new DatabaseSync(path.join(DATA, 'ila.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS hotels(id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, domain TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'trial', plan TEXT NOT NULL DEFAULT 'starter', paid_until TEXT,
  theme TEXT NOT NULL DEFAULT '{}', profile TEXT NOT NULL DEFAULT '{}', settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL, name TEXT, pass TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, visible INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL, photo TEXT, veg INTEGER NOT NULL DEFAULT 0, available INTEGER NOT NULL DEFAULT 1,
  bestseller INTEGER NOT NULL DEFAULT 0, spicy INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS dtables(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  label TEXT NOT NULL, token TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS tabs(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_at TEXT NOT NULL DEFAULT (datetime('now')), closed_at TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  tab_id INTEGER NOT NULL, table_id INTEGER NOT NULL, no INTEGER NOT NULL, lines TEXT NOT NULL, note TEXT,
  subtotal INTEGER NOT NULL, tax INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  tab_id INTEGER NOT NULL, order_ids TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL,
  rp_order TEXT, rp_payment TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL, kind TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY, name TEXT, hotel TEXT, phone TEXT, city TEXT, message TEXT,
  status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
  user_id INTEGER, user_name TEXT, role TEXT, action TEXT NOT NULL, entity TEXT, entity_id INTEGER,
  before TEXT, after TEXT, ip TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  prev_hash TEXT NOT NULL DEFAULT '', hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_hotel ON orders(hotel_id, created_at);
CREATE INDEX IF NOT EXISTS orders_tab ON orders(tab_id);
CREATE INDEX IF NOT EXISTS audit_hotel ON audit(hotel_id, created_at);`);
// sandbox = hotels made by the public demo super admin; wiped every night
try { db.exec('ALTER TABLE hotels ADD COLUMN sandbox INTEGER NOT NULL DEFAULT 0'); } catch {}
db.exec("UPDATE hotels SET plan='standard' WHERE plan<>'standard'"); // one plan now
// V1 SaaS (8 Dec 2026): additive only. Times are UTC epoch milliseconds. Existing rows keep NULLs = "legacy", billed by hand.
const addCol = (t, c) => { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch (e) { if (!/duplicate column/i.test(e.message)) throw e; } };
for (const c of ['trial_started_at INTEGER', 'trial_ends_at INTEGER', 'subscription_status TEXT', "plan_code TEXT", 'current_period_start INTEGER',
  'current_period_end INTEGER', 'payment_status TEXT', 'cancel_at_period_end INTEGER NOT NULL DEFAULT 0', 'cancelled_at INTEGER',
  'rp_subscription_id TEXT', 'last_charged_at INTEGER', 'launch_locked_until INTEGER', 'billing_exempt INTEGER NOT NULL DEFAULT 0',
  'reminders_sent TEXT', 'self_signup INTEGER NOT NULL DEFAULT 0']) addCol('hotels', c);
addCol('users', 'email_verified INTEGER NOT NULL DEFAULT 1'); // pre-V1 accounts were made by an admin, so they count as verified
db.exec(`CREATE TABLE IF NOT EXISTS email_tokens(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS billing_events(event_id TEXT PRIMARY KEY, event TEXT NOT NULL, hotel_id INTEGER, subscription_id TEXT,
  received_at INTEGER NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS platform_kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS hotels_rp_sub ON hotels(rp_subscription_id) WHERE rp_subscription_id IS NOT NULL;`);

// ---------- helpers ----------
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const need = (ok, code, msg) => { if (!ok) throw new HttpError(code, msg); };
const J = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const q = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const rand = (n = 24) => crypto.randomBytes(n).toString('base64url');
const hashPw = (pw, salt = rand(12)) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
function checkPw(pw, stored) {
  const [salt, h] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), crypto.scryptSync(String(pw), salt, 32));
}
const slugify = s => str(s, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
function audit(c, action, entity, entityId = null, before = null, after = null) {
  const u = c?.user || null;
  const hotelId = (u && u.hotel_id) ? u.hotel_id : null;
  const ip = c?.user?.role === 'guest' ? null : (c?.req?.headers?.['cf-connecting-ip'] || c?.req?.socket?.remoteAddress || null);
  const userName = u ? (u.name || u.email || null) : null;
  const role = u ? (u.role || null) : null;
  const userId = u ? (u.id ?? null) : null;
  const b = before === null || before === undefined ? null : JSON.stringify(before);
  const a = after === null || after === undefined ? null : JSON.stringify(after);
  const createdAt = c?.at || q("SELECT datetime('now') d").d; // c.at: demo history backfill only
  const prev = hotelId === null
    ? q('SELECT hash FROM audit WHERE hotel_id IS NULL ORDER BY id DESC LIMIT 1')
    : q('SELECT hash FROM audit WHERE hotel_id=? ORDER BY id DESC LIMIT 1', hotelId);
  const prevHash = prev?.hash || '';
  const id = q('SELECT COALESCE(MAX(id),0)+1 n FROM audit').n;
  const payload = [prevHash, id, hotelId ?? '', userId ?? '', userName ?? '', role ?? '', action, entity ?? '', entityId ?? '', b ?? '', a ?? '', ip ?? '', createdAt].join('|');
  const hash = crypto.createHash('sha256').update(payload).digest('hex');
  run('INSERT INTO audit(id,hotel_id,user_id,user_name,role,action,entity,entity_id,before,after,ip,created_at,prev_hash,hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, hotelId, userId, userName, role, action, entity ?? null, entityId ?? null, b, a, ip, createdAt, prevHash, hash);
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function readBody(req, limit = 4e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    // raw bytes are kept for webhook signature checks, which must use the exact body
    req.on('end', () => { const raw = Buffer.concat(chunks); try { resolve({ raw, json: chunks.length ? JSON.parse(raw) : {} }); } catch { reject(new HttpError(400, 'Bad JSON')); } });
    req.on('error', reject);
  });
}

// ---------- realtime (SSE) ----------
const hubs = { hotel: new Map(), tab: new Map(), menu: new Map() }; // menu: guests' phones, told when dishes, prices or settings change
function sse(req, res, map, key) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  let set = map.get(key); if (!set) map.set(key, set = new Set());
  set.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); set.delete(res); });
}
function emit(hotelId, tabId, type) {
  const msg = `data: ${JSON.stringify({ type })}\n\n`;
  for (const r of hubs.hotel.get(hotelId) || []) r.write(msg);
  if (tabId) for (const r of hubs.tab.get(tabId) || []) r.write(msg);
  if (type === 'menu' || type === 'settings') for (const r of hubs.menu.get(hotelId) || []) r.write(msg);
}

// ---------- auth ----------
function userOf(req) {
  const t = cookies(req).sid;
  return t ? q('SELECT u.id,u.hotel_id,u.email,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', t, Date.now()) : null;
}
function startSession(res, userId) {
  const token = rand();
  run('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)', token, userId, Date.now() + 30 * 864e5);
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 86400}${PUBLIC_URL.startsWith('https') ? '; Secure' : ''}`);
}
const staff = c => { need(c.user?.hotel_id, 401, 'Login required'); return c.user; };
const front = c => { staff(c); need(c.user.role !== 'kitchen', 403, 'Kitchen login cannot handle bills'); return c.user; };
const owner = c => { staff(c); need(c.user.role === 'owner', 403, 'Owner only'); return c.user; };
const superU = c => { need(['super', 'demo_super'].includes(c.user?.role), 401, 'Super admin login required'); return c.user; };
const realSuper = c => { need(c.user?.role === 'super', 403, 'Not available in the demo super admin'); return c.user; };
// The demo super admin only ever sees and changes sandbox hotels.
const superHotel = (c, id) => { const u = superU(c); const h = hotelById(id); need(h && (u.role === 'super' || h.sandbox), 404, 'Not found'); return h; };
const failed = new Map(); // ip -> {n, t}  brute-force guard for /api/login

// ---------- domain helpers ----------
const hotelById = id => q('SELECT * FROM hotels WHERE id=?', id);
function liveHotel(slug) {
  const h = q('SELECT * FROM hotels WHERE slug=?', slug);
  need(h, 404, 'Restaurant not found');
  need(h.status !== 'suspended', 403, 'This menu is temporarily unavailable');
  return h;
}
function tableOf(h, token) {
  const t = q('SELECT * FROM dtables WHERE hotel_id=? AND token=?', h.id, str(token, 64));
  need(t, 404, 'Table not found. Please scan the QR code on your table again.');
  return t;
}
const siteUrl = h => h.domain ? `https://${h.domain}` : `${PUBLIC_URL}/h/${h.slug}`;
const menuUrl = h => h.domain ? `https://${h.domain}/menu` : `${PUBLIC_URL}/m/${h.slug}`;
const tableUrl = (h, t) => `${menuUrl(h)}?t=${t.token}`;

function publicHotel(h) {
  const s = J(h.settings);
  return {
    slug: h.slug, name: h.name, theme: J(h.theme), profile: J(h.profile), url: siteUrl(h), menuUrl: menuUrl(h),
    settings: {
      payment_mode: s.payment_mode || 'postpay', tax_pct: +s.tax_pct || 0, upi_id: s.upi_id || '', payee: s.payee || h.name,
      razorpay: !!(s.rp_key_id && s.rp_key_secret), rp_key_id: s.rp_key_id || '', cash: s.allow_cash !== false,
      demo_pay: !!s.demo_pay, accepting: s.accepting !== false && entitlement(h).entitled, ordering: h.plan !== 'menu',
    },
  };
}
function menuOf(hotelId, includeHidden = false) {
  const cats = all('SELECT * FROM categories WHERE hotel_id=? ORDER BY sort,id', hotelId);
  const items = all('SELECT * FROM items WHERE hotel_id=? ORDER BY sort,id', hotelId);
  return cats.filter(c => includeHidden || c.visible).map(c => ({ ...c, items: items.filter(i => i.category_id === c.id) }));
}

// A table visit ("tab") groups every order from one sitting until it is paid / closed.
function openTab(hotelId, tableId, create) {
  let tab = q("SELECT * FROM tabs WHERE hotel_id=? AND table_id=? AND status='open' ORDER BY id DESC", hotelId, tableId);
  if (tab && q("SELECT 1 x FROM tabs WHERE id=? AND last_at < datetime('now','-4 hours')", tab.id)) {
    run("UPDATE tabs SET status='closed', closed_at=datetime('now') WHERE id=?", tab.id); // stale sitting
    tab = null;
  }
  if (!tab && create) tab = q('SELECT * FROM tabs WHERE id=?', run('INSERT INTO tabs(hotel_id,table_id) VALUES(?,?)', hotelId, tableId).lastInsertRowid);
  return tab;
}
function tabView(tab) {
  if (!tab) return null;
  const orders = all('SELECT * FROM orders WHERE tab_id=? ORDER BY id', tab.id).map(o => ({ ...o, lines: J(o.lines) }));
  const payments = all('SELECT id,amount,method,status,order_ids,created_at FROM payments WHERE tab_id=? ORDER BY id', tab.id).map(p => ({ ...p, order_ids: J(p.order_ids) }));
  const live = orders.filter(o => o.status !== 'cancelled');
  const total = live.reduce((s, o) => s + o.total, 0);
  const paid = live.filter(o => o.paid).reduce((s, o) => s + o.total, 0);
  const claimed = new Set(payments.filter(p => p.status === 'claimed' || p.status === 'created').flatMap(p => p.order_ids));
  const due = live.filter(o => !o.paid && !claimed.has(o.id)).reduce((s, o) => s + o.total, 0);
  return { id: tab.id, status: tab.status, opened_at: tab.opened_at, table_id: tab.table_id, orders, payments, total, paid, due };
}
const touch = tabId => run("UPDATE tabs SET last_at=datetime('now') WHERE id=?", tabId);

function markPaid(pay) {
  const h = hotelById(pay.hotel_id); const s = J(h.settings);
  tx(() => {
    run("UPDATE payments SET status='paid' WHERE id=?", pay.id);
    for (const id of J(pay.order_ids)) {
      run("UPDATE orders SET paid=1, status=CASE status WHEN 'awaiting_payment' THEN 'placed' ELSE status END WHERE id=? AND hotel_id=?", id, pay.hotel_id);
    }
    const left = q("SELECT COUNT(*) n FROM orders WHERE tab_id=? AND paid=0 AND status!='cancelled'", pay.tab_id).n;
    if (!left && (s.payment_mode || 'postpay') === 'postpay') run("UPDATE tabs SET status='closed', closed_at=datetime('now') WHERE id=?", pay.tab_id);
  });
  emit(pay.hotel_id, pay.tab_id, 'paid');
}

// Orders a guest wants to pay now: one order (prepay) or everything unpaid on the tab (postpay bill).
function payable(h, body) {
  const t = tableOf(h, body.table);
  const tab = openTab(h.id, t.id, false);
  need(tab, 400, 'Nothing to pay');
  const view = tabView(tab);
  const busy = new Set(view.payments.filter(p => p.status === 'claimed' || p.status === 'created').flatMap(p => p.order_ids));
  let orders = view.orders.filter(o => !o.paid && o.status !== 'cancelled' && !busy.has(o.id));
  if (body.orderId) orders = orders.filter(o => o.id === +body.orderId);
  need(orders.length, 400, 'Nothing left to pay (a payment may be waiting for staff confirmation)');
  return { tab, orders, amount: orders.reduce((s, o) => s + o.total, 0) };
}

// ---------- router ----------
const routes = [];
const on = (method, pattern, handler) => routes.push([method, new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler]);

// ----- public: platform -----
on('POST', '/api/leads', ({ body }) => {
  need(str(body.phone) || str(body.name), 400, 'Please add your name and phone');
  const using = str(body.using, 40);
  run('INSERT INTO leads(name,hotel,phone,city,message) VALUES(?,?,?,?,?)', str(body.name, 80), str(body.hotel, 120), str(body.phone, 30), str(body.city, 60),
    (using ? `[Now using: ${using}] ` : '') + str(body.message, 1000));
  return { ok: true };
});
// Caddy on-demand TLS asks here before issuing a certificate: only domains a hotel has registered.
on('GET', '/api/tls-ok', ({ query }) => {
  need(q('SELECT 1 x FROM hotels WHERE domain=?', str(query.get('domain'), 200).toLowerCase()), 404, 'Unknown domain');
  return { ok: true };
});
on('GET', '/api/qr.svg', async ({ query, res }) => {
  const text = str(query.get('text'), 600);
  need(text, 400, 'text required');
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
  res.end(await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
});

// ----- public: guest menu -----
on('GET', '/api/public/:slug', ({ params }) => {
  const h = liveHotel(params.slug);
  return { hotel: publicHotel(h), menu: menuOf(h.id) };
});
on('GET', '/api/public/:slug/table/:token', ({ params }) => {
  const h = liveHotel(params.slug); const t = tableOf(h, params.token);
  return { table: { label: t.label }, tab: tabView(openTab(h.id, t.id, false)) };
});
on('GET', '/api/public/:slug/tab/:id', ({ params, query }) => {
  const h = liveHotel(params.slug); const t = tableOf(h, query.get('table'));
  return { tab: tabView(q('SELECT * FROM tabs WHERE id=? AND hotel_id=? AND table_id=?', +params.id, h.id, t.id)) };
});
on('GET', '/api/public/:slug/events', ({ params, query, req, res }) => {
  const h = liveHotel(params.slug); const t = tableOf(h, query.get('table'));
  const tab = q('SELECT id FROM tabs WHERE id=? AND hotel_id=? AND table_id=?', +query.get('tab'), h.id, t.id);
  need(tab, 404, 'Unknown tab');
  sse(req, res, hubs.tab, tab.id);
});
on('GET', '/api/public/:slug/menu-events', ({ params, req, res }) => sse(req, res, hubs.menu, liveHotel(params.slug).id));
on('POST', '/api/public/:slug/order', ({ params, body }) => {
  const h = liveHotel(params.slug); const s = J(h.settings);
  need(h.plan !== 'menu', 403, 'Ordering from the table is not enabled here. Please ask a waiter.');
  need(s.accepting !== false, 409, 'The kitchen is not taking orders right now. Please ask a waiter.');
  return placeOrder(h, tableOf(h, body.table), body, s.payment_mode === 'prepay');
});
// Shared by guest QR orders and waiter-tablet orders: prices always come from the DB.
function placeOrder(h, t, body, prepay) {
  const s = J(h.settings);
  need(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 60, 400, 'Your cart is empty');
  const lines = []; let sub = 0;
  for (const it of body.items) {
    const qty = Math.floor(+it.qty);
    need(qty >= 1 && qty <= 50, 400, 'Invalid quantity');
    const row = q('SELECT i.* FROM items i JOIN categories c ON c.id=i.category_id WHERE i.id=? AND i.hotel_id=? AND i.available=1 AND c.visible=1', +it.id, h.id);
    need(row, 409, 'Sorry, one of the dishes in your cart just sold out. Please review your cart.');
    lines.push({ id: row.id, name: row.name, price: row.price, qty, veg: row.veg, note: str(it.note, 120) });
    sub += row.price * qty;
  }
  const tax = Math.round(sub * (+s.tax_pct || 0) / 100);
  const out = tx(() => {
    const tab = openTab(h.id, t.id, true);
    const no = q("SELECT COUNT(*) n FROM orders WHERE hotel_id=? AND date(created_at,'localtime')=date('now','localtime')", h.id).n + 1;
    const r = run('INSERT INTO orders(hotel_id,tab_id,table_id,no,lines,note,subtotal,tax,total,status) VALUES(?,?,?,?,?,?,?,?,?,?)',
      h.id, tab.id, t.id, no, JSON.stringify(lines), str(body.note, 300), sub, tax, sub + tax, prepay ? 'awaiting_payment' : 'placed');
    touch(tab.id);
    return { orderId: Number(r.lastInsertRowid), tabId: tab.id, no, status: prepay ? 'awaiting_payment' : 'placed' };
  });
  emit(h.id, out.tabId, 'order');
  return out;
}
// Waiter tablet ("captain") order for guests who don't scan. Staff collect payment, so never prepay-blocked.
on('POST', '/api/orders', c => {
  const u = front(c); const h = hotelById(u.hotel_id);
  const t = q('SELECT * FROM dtables WHERE id=? AND hotel_id=?', +c.body.table_id, h.id);
  need(t, 404, 'Pick a table');
  return placeOrder(h, t, c.body, false);
});
on('POST', '/api/public/:slug/request', ({ params, body }) => {
  const h = liveHotel(params.slug); const t = tableOf(h, body.table);
  const kind = ['waiter', 'bill', 'water'].includes(body.kind) ? body.kind : 'waiter';
  if (!q('SELECT 1 x FROM requests WHERE hotel_id=? AND table_id=? AND kind=? AND done=0', h.id, t.id, kind)) {
    run('INSERT INTO requests(hotel_id,table_id,kind) VALUES(?,?,?)', h.id, t.id, kind);
  }
  emit(h.id, null, 'request');
  return { ok: true };
});
on('POST', '/api/public/:slug/pay', async ({ params, body, req }) => {
  const h = liveHotel(params.slug); const s = J(h.settings);
  const { tab, orders, amount } = payable(h, body);
  const ids = JSON.stringify(orders.map(o => o.id));
  const method = body.method;
  const gctx = { user: { hotel_id: h.id, id: null, name: 'Guest', role: 'guest' }, req };
  if (method === 'razorpay') {
    need(s.rp_key_id && s.rp_key_secret, 400, 'Online payment is not set up for this restaurant');
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${s.rp_key_id}:${s.rp_key_secret}`).toString('base64') },
      body: JSON.stringify({ amount, currency: 'INR', receipt: `tab${tab.id}-${Date.now()}` }),
    });
    const d = await r.json().catch(() => ({}));
    need(r.ok && d.id, 502, 'Payment gateway error: ' + (d.error?.description || r.status));
    const p = run("INSERT INTO payments(hotel_id,tab_id,order_ids,amount,method,status,rp_order) VALUES(?,?,?,?,'razorpay','created',?)", h.id, tab.id, ids, amount, d.id);
    audit(gctx, 'payment.create', 'payment', Number(p.lastInsertRowid), null, { method: 'razorpay', amount, status: 'created' });
    return { paymentId: Number(p.lastInsertRowid), key: s.rp_key_id, rpOrder: d.id, amount, name: h.name };
  }
  need(['upi', 'cash', 'demo'].includes(method), 400, 'Unknown payment method');
  if (method === 'upi') need(s.upi_id, 400, 'UPI is not set up for this restaurant');
  if (method === 'cash') need(s.allow_cash !== false, 400, 'Pay-at-counter is disabled');
  if (method === 'demo') need(s.demo_pay, 400, 'Demo payments are disabled');
  const p = run('INSERT INTO payments(hotel_id,tab_id,order_ids,amount,method,status) VALUES(?,?,?,?,?,?)', h.id, tab.id, ids, amount, method, method === 'demo' ? 'created' : 'claimed');
  const pay = q('SELECT * FROM payments WHERE id=?', p.lastInsertRowid);
  touch(tab.id);
  audit(gctx, 'payment.create', 'payment', Number(p.lastInsertRowid), null, { method, amount, status: pay.status });
  if (method === 'demo') { markPaid(pay); audit(gctx, 'payment.confirm', 'payment', pay.id, { status: pay.status }, { status: 'paid' }); return { ok: true, status: 'paid' }; }
  // UPI "I've paid" / pay at counter: kitchen can start; staff confirms the money in the dashboard.
  for (const o of orders) run("UPDATE orders SET status='placed' WHERE id=? AND status='awaiting_payment'", o.id);
  emit(h.id, tab.id, 'payment');
  return { ok: true, status: 'claimed' };
});
on('POST', '/api/public/:slug/pay/verify', ({ params, body, req }) => {
  const h = liveHotel(params.slug); const s = J(h.settings);
  const pay = q("SELECT * FROM payments WHERE id=? AND hotel_id=? AND method='razorpay'", +body.paymentId, h.id);
  need(pay, 404, 'Payment not found');
  if (pay.status === 'paid') return { ok: true };
  const expected = crypto.createHmac('sha256', s.rp_key_secret || '').update(`${pay.rp_order}|${str(body.razorpay_payment_id, 64)}`).digest('hex');
  const got = Buffer.from(str(body.razorpay_signature, 128));
  need(got.length === expected.length && crypto.timingSafeEqual(got, Buffer.from(expected)), 400, 'Payment verification failed');
  run('UPDATE payments SET rp_payment=? WHERE id=?', str(body.razorpay_payment_id, 64), pay.id);
  markPaid(pay);
  const gctx = { user: { hotel_id: h.id, id: null, name: 'Guest', role: 'guest' }, req };
  audit(gctx, 'payment.verify', 'payment', pay.id, { status: pay.status }, { status: 'paid' });
  return { ok: true };
});

// ----- auth -----
on('POST', '/api/login', ({ body, req, res }) => {
  const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress; const email = str(body.email).toLowerCase();
  const key = ip + '|' + email, f = failed.get(key), fi = failed.get(ip);
  const hot = x => x && Date.now() - x.t < 15 * 6e4;
  need(!(hot(f) && f.n >= 10) && !(hot(fi) && fi.n >= 100), 429, 'Too many attempts. Try again in 15 minutes.');
  const u = q('SELECT * FROM users WHERE email=?', str(body.email).toLowerCase());
  if (!u || !checkPw(body.password || '', u.pass)) {
    failed.set(key, { n: (hot(f) ? f.n : 0) + 1, t: Date.now() });
    failed.set(ip, { n: (hot(fi) ? fi.n : 0) + 1, t: Date.now() });
    audit({ req }, 'login.failed', 'session', null, null, { email: str(body.email).toLowerCase() });
    throw new HttpError(401, 'Wrong email or password');
  }
  failed.delete(key);
  need(u.email_verified !== 0, 403, 'Please verify your email first. We sent you a link when you signed up.');
  startSession(res, u.id);
  audit({ user: u, req }, 'login', 'session', u.id, null, null);
  return { role: u.role };
});
on('POST', '/api/logout', (c) => {
  const u = c.user;
  run('DELETE FROM sessions WHERE token=?', cookies(c.req).sid || '');
  c.res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  if (u) audit(c, 'logout', 'session', u.id, null, null);
  return { ok: true };
});
on('GET', '/api/me', ({ user }) => {
  if (!user) return { user: null }; // logged-out check: 200 so login screens log no console error
  const h = user.hotel_id && hotelById(user.hotel_id);
  const ent = h ? entitlement(h) : null;
  return { user, needs_onboarding: user.role === 'owner' && !user.hotel_id,
    hotel: h && { id: h.id, slug: h.slug, name: h.name, status: h.status, plan: h.plan, paid_until: h.paid_until, url: siteUrl(h), menuUrl: menuUrl(h),
      billing: { ...ent, reminder: reminderFor(ent) } } };
});
on('PUT', '/api/password', c => {
  need(c.user, 401, 'Login required');
  need(!DEMO_STAFF.some(d => d.email === c.user.email) && c.user.email !== DEMO_SUPER.email, 403, 'Demo logins are shared, so their password cannot be changed');
  need(str(c.body.next).length >= 8, 400, 'New password must be at least 8 characters');
  const u = q('SELECT * FROM users WHERE id=?', c.user.id);
  need(checkPw(c.body.current || '', u.pass), 400, 'Current password is wrong');
  run('UPDATE users SET pass=? WHERE id=?', hashPw(c.body.next), u.id);
  audit(c, 'password.change', 'user', u.id, null, null);
  return { ok: true };
});

// ----- hotel: settings -----
on('GET', '/api/hotel', c => {
  const u = owner(c); const h = hotelById(u.hotel_id); const s = J(h.settings);
  const { rp_key_secret, ...safe } = s;
  return { ...publicHotel(h), id: h.id, domain: h.domain || '', status: h.status, plan: h.plan, settings: { ...safe, rp_has_secret: !!rp_key_secret }, base: PUBLIC_URL };
});
// Each owner brands their own menu and website. Values are checked here, not only in the browser:
// colours must be hex, pictures must be our uploads or https, text is length-capped. Unknown keys are dropped.
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const imgUrl = v => { const s = str(v, 300); return /^\/uploads\/[\w.-]+$|^https:\/\/[^\s"'<>]+$/.test(s) ? s : ''; };
function cleanTheme(t = {}) {
  const o = {};
  if (/^[a-z]{2,20}$/.test(t.preset || '')) o.preset = t.preset;
  for (const k of ['bg', 'surface', 'text', 'muted', 'brand', 'accent']) if (HEX.test(t[k] || '')) o[k] = t[k];
  if (/^[\w ]{2,40}$/.test(t.font || '')) o.font = t.font;
  if (Number.isFinite(+t.radius) && t.radius !== '' && t.radius != null) o.radius = Math.min(Math.max(Math.round(+t.radius), 0), 32);
  if (/^[a-z]{2,20}$/.test(t.layout || '')) o.layout = t.layout;
  if (t.neu !== undefined) o.neu = !!t.neu;
  return o;
}
function cleanProfile(p = {}) {
  const o = {};
  const text = { tagline: 160, about: 2000, cuisine: 120, price_range: 10, phone: 30, whatsapp: 30, email: 120, address: 300,
    hours: 300, instagram: 200, facebook: 200, fssai: 30, gstin: 20, legal_name: 160 };
  for (const [k, n] of Object.entries(text)) if (p[k] !== undefined) o[k] = str(p[k], n);
  // links shown as buttons: https only, so a "javascript:" link can never reach a guest's phone
  for (const k of ['maps_url', 'review_url', 'website', 'map']) if (p[k] !== undefined) { const s = str(p[k], 600); o[k] = /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ''; }
  for (const k of ['logo', 'cover']) if (p[k] !== undefined) o[k] = imgUrl(p[k]);
  if (Array.isArray(p.gallery)) o.gallery = p.gallery.map(imgUrl).filter(Boolean).slice(0, 12);
  // keep any other short string fields the dashboard already stores (forward compatible), but never objects or scripts
  for (const [k, v] of Object.entries(p)) if (!(k in o) && /^[a-z_]{2,30}$/.test(k) && !/url$/.test(k) && typeof v === 'string') o[k] = str(v, 500);
  return o;
}
on('PUT', '/api/hotel', c => {
  const u = owner(c); const h = hotelById(u.hotel_id); const b = c.body;
  const before = { name: h.name, domain: h.domain, settings: J(h.settings) };
  if (b.name !== undefined) { need(str(b.name), 400, 'Name required'); run('UPDATE hotels SET name=? WHERE id=?', str(b.name, 120), h.id); }
  if (b.theme) run('UPDATE hotels SET theme=? WHERE id=?', JSON.stringify(cleanTheme(b.theme)), h.id);
  if (b.profile) run('UPDATE hotels SET profile=? WHERE id=?', JSON.stringify(cleanProfile(b.profile)), h.id);
  if (b.domain !== undefined) {
    need(h.slug !== DEMO_SLUG, 403, 'The demo restaurant cannot change its domain');
    const d = str(b.domain, 120).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || null;
    need(!d || /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d), 400, 'Domain looks wrong (example: menu.myhotel.com)');
    need(!d || !q('SELECT 1 x FROM hotels WHERE domain=? AND id!=?', d, h.id), 409, 'Domain already used by another restaurant');
    run('UPDATE hotels SET domain=? WHERE id=?', d, h.id);
  }
  if (b.settings) {
    const old = J(h.settings); const n = b.settings;
    const s = {
      ...old,
      payment_mode: n.payment_mode === 'prepay' ? 'prepay' : 'postpay',
      tax_pct: Math.min(Math.max(+n.tax_pct || 0, 0), 28),
      upi_id: str(n.upi_id, 80), payee: str(n.payee, 80),
      rp_key_id: str(n.rp_key_id, 80),
      allow_cash: n.allow_cash !== false, accepting: n.accepting !== false,
    };
    if (n.rp_key_secret) s.rp_key_secret = str(n.rp_key_secret, 120);
    if (h.slug === DEMO_SLUG) for (const k of ['upi_id', 'payee', 'rp_key_id', 'rp_key_secret']) { if (old[k] === undefined) delete s[k]; else s[k] = old[k]; } // demo logins are public: payment details stay fixed
    if (!s.rp_key_id) delete s.rp_key_secret;
    need(!s.upi_id || /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(s.upi_id), 400, 'UPI ID looks wrong (example: myhotel@okaxis)');
    run('UPDATE hotels SET settings=? WHERE id=?', JSON.stringify(s), h.id);
  }
  emit(h.id, null, 'settings');
  audit(c, 'hotel.update', 'hotel', h.id, before, { name: b.name ?? h.name, domain: b.domain ?? h.domain, settings: b.settings ? 'updated' : before.settings });
  return { ok: true };
});
on('PUT', '/api/hotel/accepting', c => { // staff can pause ordering
  const u = staff(c); const h = hotelById(u.hotel_id);
  const before = { accepting: J(h.settings).accepting !== false };
  run('UPDATE hotels SET settings=? WHERE id=?', JSON.stringify({ ...J(h.settings), accepting: !!c.body.accepting }), h.id);
  emit(h.id, null, 'settings');
  audit(c, 'hotel.accepting', 'hotel', h.id, before, { accepting: !!c.body.accepting });
  return { ok: true };
});
on('POST', '/api/upload', c => {
  const u = staff(c);
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ''));
  need(m, 400, 'Upload a PNG, JPG or WebP image');
  const buf = Buffer.from(m[2], 'base64');
  need(buf.length < 3e6, 413, 'Image too large');
  const name = `${u.hotel_id}-${rand(9)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  return { url: `/uploads/${name}` };
});

// ----- hotel: menu -----
on('GET', '/api/menu', c => menuOf(staff(c).hotel_id, true));
on('POST', '/api/categories', c => {
  const u = owner(c); need(str(c.body.name), 400, 'Name required');
  const sort = q('SELECT COALESCE(MAX(sort),0)+1 s FROM categories WHERE hotel_id=?', u.hotel_id).s;
  const r = run('INSERT INTO categories(hotel_id,name,sort) VALUES(?,?,?)', u.hotel_id, str(c.body.name, 80), sort);
  const id = Number(r.lastInsertRowid);
  audit(c, 'category.create', 'category', id, null, { name: str(c.body.name, 80) });
  emit(u.hotel_id, null, 'menu'); return { id };
});
on('PUT', '/api/categories/:id', c => {
  const u = owner(c); const b = c.body;
  const cat = q('SELECT * FROM categories WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id); need(cat, 404, 'Not found');
  const before = { name: cat.name, visible: !!cat.visible };
  run('UPDATE categories SET name=?, visible=? WHERE id=?', str(b.name ?? cat.name, 80) || cat.name, b.visible === undefined ? cat.visible : (b.visible ? 1 : 0), cat.id);
  audit(c, 'category.update', 'category', cat.id, before, { name: str(b.name ?? cat.name, 80) || cat.name, visible: b.visible === undefined ? !!cat.visible : !!b.visible });
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
on('DELETE', '/api/categories/:id', c => {
  const u = owner(c);
  const cat = q('SELECT * FROM categories WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run('DELETE FROM categories WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  audit(c, 'category.delete', 'category', +c.params.id, cat ? { name: cat.name } : null, null);
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
on('POST', '/api/categories/reorder', c => {
  const u = owner(c);
  tx(() => (c.body.ids || []).forEach((id, i) => run('UPDATE categories SET sort=? WHERE id=? AND hotel_id=?', i, +id, u.hotel_id)));
  audit(c, 'category.reorder', 'category', null, null, { ids: c.body.ids || [] });
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
function itemFields(u, b) {
  need(str(b.name), 400, 'Dish name required');
  const price = Math.round(+b.price * 100);
  need(Number.isFinite(price) && price >= 0 && price < 1e8, 400, 'Price looks wrong');
  need(q('SELECT 1 x FROM categories WHERE id=? AND hotel_id=?', +b.category_id, u.hotel_id), 400, 'Pick a category');
  const photo = b.photo ? str(b.photo, 300) : null;
  need(!photo || /^\/uploads\/[\w.-]+$|^https:\/\//.test(photo), 400, 'Bad photo URL');
  return [+b.category_id, str(b.name, 120), str(b.description, 500), price, photo, b.veg ? 1 : 0, b.available === false ? 0 : 1, b.bestseller ? 1 : 0, b.spicy ? 1 : 0];
}
on('POST', '/api/items', c => {
  const u = owner(c); const f = itemFields(u, c.body);
  const sort = q('SELECT COALESCE(MAX(sort),0)+1 s FROM items WHERE category_id=?', f[0]).s;
  const r = run('INSERT INTO items(category_id,name,description,price,photo,veg,available,bestseller,spicy,hotel_id,sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ...f, u.hotel_id, sort);
  const id = Number(r.lastInsertRowid);
  audit(c, 'item.create', 'item', id, null, { name: f[1], price: f[3], available: !!f[6] });
  emit(u.hotel_id, null, 'menu'); return { id };
});
on('PUT', '/api/items/:id', c => {
  const u = owner(c);
  const old = q('SELECT * FROM items WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  const r = run('UPDATE items SET category_id=?,name=?,description=?,price=?,photo=?,veg=?,available=?,bestseller=?,spicy=? WHERE id=? AND hotel_id=?', ...itemFields(u, c.body), +c.params.id, u.hotel_id);
  need(r.changes, 404, 'Not found');
  const nf = itemFields(u, c.body);
  audit(c, 'item.update', 'item', +c.params.id, old ? { name: old.name, price: old.price, available: !!old.available, category_id: old.category_id } : null,
    { name: nf[1], price: nf[3], available: !!nf[6], category_id: nf[0] });
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
on('PUT', '/api/items/:id/available', c => { // staff can mark sold out during service
  const u = staff(c);
  const old = q('SELECT available FROM items WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run('UPDATE items SET available=? WHERE id=? AND hotel_id=?', c.body.available ? 1 : 0, +c.params.id, u.hotel_id);
  audit(c, 'item.availability', 'item', +c.params.id, { available: old ? !!old.available : null }, { available: !!c.body.available });
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
on('DELETE', '/api/items/:id', c => {
  const u = owner(c);
  const old = q('SELECT name,price FROM items WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run('DELETE FROM items WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  audit(c, 'item.delete', 'item', +c.params.id, old ? { name: old.name, price: old.price } : null, null);
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});
on('POST', '/api/items/reorder', c => {
  const u = owner(c); const cat = +c.body.category_id;
  need(q('SELECT 1 x FROM categories WHERE id=? AND hotel_id=?', cat, u.hotel_id), 400, 'Bad category');
  tx(() => (c.body.ids || []).forEach((id, i) => run('UPDATE items SET sort=?, category_id=? WHERE id=? AND hotel_id=?', i, cat, +id, u.hotel_id)));
  audit(c, 'item.reorder', 'item', null, null, { category_id: cat, ids: c.body.ids || [] });
  emit(u.hotel_id, null, 'menu'); return { ok: true };
});

// Switch-over: rows parsed in the browser from a pasted/uploaded Petpooja / DotPe / any-POS export.
on('POST', '/api/menu/import', c => {
  const u = owner(c);
  const rows = Array.isArray(c.body.rows) ? c.body.rows.slice(0, 2000) : [];
  need(rows.length, 400, 'No dishes found to import');
  const cats = Object.fromEntries(all('SELECT id,name FROM categories WHERE hotel_id=?', u.hotel_id).map(x => [x.name.toLowerCase(), x.id]));
  let added = 0, skipped = 0;
  tx(() => {
    for (const r of rows) {
      const name = str(r.name, 120); const price = Math.round(parseFloat(String(r.price).replace(/[^\d.]/g, '')) * 100);
      if (!name || !Number.isFinite(price) || price < 0 || price >= 1e8) { skipped++; continue; }
      const cname = str(r.category, 80) || 'Menu';
      let cid = cats[cname.toLowerCase()];
      if (!cid) cid = cats[cname.toLowerCase()] = Number(run('INSERT INTO categories(hotel_id,name,sort) VALUES(?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM categories WHERE hotel_id=?))', u.hotel_id, cname, u.hotel_id).lastInsertRowid);
      run('INSERT INTO items(hotel_id,category_id,name,description,price,veg,sort) VALUES(?,?,?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM items WHERE category_id=?))',
        u.hotel_id, cid, name, str(r.description, 500), price, r.veg ? 1 : 0, cid);
      added++;
    }
  });
  emit(u.hotel_id, null, 'menu');
  audit(c, 'menu.import', 'menu', null, null, { added, skipped, rows: rows.length });
  return { added, skipped };
});
// "Your data is yours": owners can leave any time with everything. Cells starting with = + - @ are quoted to block spreadsheet formula injection.
const csv = rows => rows.map(r => r.map(v => { const s = String(v ?? ''); const f = /^[=+\-@]/.test(s); return f || /[",\n]/.test(s) ? `"${(f ? "'" : '') + s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
on('GET', '/api/export/:what', c => {
  const u = owner(c);
  let body;
  if (c.params.what === 'restaurant.json') { // everything in one file; works on expired trials too (GET is never gated)
    const h = hotelById(u.hotel_id); const { rp_key_secret, ...settings } = J(h.settings);
    const data = { exported_at: new Date().toISOString(), hotel: { name: h.name, slug: h.slug, domain: h.domain, created_at: h.created_at, theme: J(h.theme), profile: J(h.profile), settings },
      menu: menuOf(h.id, true), tables: all('SELECT label,token FROM dtables WHERE hotel_id=? ORDER BY id', h.id),
      staff: all('SELECT email,name,role FROM users WHERE hotel_id=? ORDER BY id', h.id),
      orders: all('SELECT * FROM orders WHERE hotel_id=? ORDER BY id', h.id).map(o => ({ ...o, lines: J(o.lines) })),
      payments: all('SELECT id,tab_id,order_ids,amount,method,status,rp_order,rp_payment,created_at FROM payments WHERE hotel_id=? ORDER BY id', h.id),
      audit: all('SELECT id,user_name,role,action,entity,entity_id,before,after,created_at FROM audit WHERE hotel_id=? ORDER BY id', h.id),
      billing: billingOf(h) };
    c.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${h.slug}-ila-export.json"` });
    return c.res.end(JSON.stringify(data, null, 1));
  }
  if (c.params.what === 'menu.csv') {
    body = csv([['category', 'name', 'description', 'price', 'veg', 'available'], ...menuOf(u.hotel_id, true).flatMap(cat => cat.items.map(i => [cat.name, i.name, i.description, (i.price / 100).toFixed(2), i.veg ? 'veg' : 'non-veg', i.available ? 'yes' : 'no']))]);
  } else if (c.params.what === 'orders.csv') {
    const tables = Object.fromEntries(all('SELECT id,label FROM dtables WHERE hotel_id=?', u.hotel_id).map(t => [t.id, t.label]));
    body = csv([['order_no', 'created_utc', 'table', 'items', 'subtotal', 'tax', 'total', 'status', 'paid'],
      ...all('SELECT * FROM orders WHERE hotel_id=? ORDER BY id', u.hotel_id).map(o => [o.no, o.created_at, tables[o.table_id] || '', J(o.lines).map(l => `${l.qty}x ${l.name}`).join('; '), o.subtotal / 100, o.tax / 100, o.total / 100, o.status, o.paid ? 'yes' : 'no'])]);
  } else if (c.params.what === 'transactions.csv') {
    const data = transactionsFor(u.hotel_id, { from: c.query.get('from'), to: c.query.get('to'), method: c.query.get('method'), status: c.query.get('status') });
    body = csv([['id', 'created_utc', 'table', 'orders', 'amount', 'method', 'status'],
      ...data.rows.map(r => [r.id, r.created_at, r.table || '', r.order_ids.join(';'), (r.amount / 100).toFixed(2), r.method, r.status])]);
  } else if (c.params.what === 'audit.csv') {
    const from = c.query.get('from'); const to = c.query.get('to'); const user = c.query.get('user'); const action = c.query.get('action');
    const { sql: dsql, args: dargs } = dateFilter('created_at', from, to);
    let where = 'hotel_id=?' + dsql; const args = [u.hotel_id, ...dargs];
    if (user) { where += ' AND (user_name LIKE ? OR CAST(user_id AS TEXT)=?)'; args.push('%' + user + '%', user); }
    if (action) { where += ' AND action=?'; args.push(action); }
    const rows = all(`SELECT * FROM audit WHERE ${where} ORDER BY id DESC`, ...args);
    body = csv([['id', 'created_utc', 'user', 'role', 'action', 'entity', 'entity_id', 'before', 'after', 'ip'],
      ...rows.map(r => [r.id, r.created_at, r.user_name || '', r.role || '', r.action, r.entity || '', r.entity_id ?? '', r.before || '', r.after || '', r.ip || ''])]);
  } else throw new HttpError(404, 'Not found');
  c.res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${c.params.what}"` });
  c.res.end('﻿' + body);
});

// ----- hotel: tables -----
on('GET', '/api/tables', c => {
  const u = staff(c); const h = hotelById(u.hotel_id);
  return all('SELECT * FROM dtables WHERE hotel_id=? ORDER BY id', h.id).map(t => ({ ...t, url: tableUrl(h, t) }));
});
on('POST', '/api/tables', c => {
  const u = owner(c);
  const labels = (Array.isArray(c.body.labels) ? c.body.labels : [c.body.label]).map(l => str(l, 30)).filter(Boolean).slice(0, 200);
  need(labels.length, 400, 'Table name required');
  tx(() => labels.forEach(l => run('INSERT INTO dtables(hotel_id,label,token) VALUES(?,?,?)', u.hotel_id, l, rand(9))));
  audit(c, 'table.create', 'table', null, null, { labels });
  return { ok: true };
});
on('PUT', '/api/tables/:id', c => {
  const u = owner(c); need(str(c.body.label), 400, 'Name required');
  const old = q('SELECT label FROM dtables WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run('UPDATE dtables SET label=? WHERE id=? AND hotel_id=?', str(c.body.label, 30), +c.params.id, u.hotel_id);
  audit(c, 'table.update', 'table', +c.params.id, old ? { label: old.label } : null, { label: str(c.body.label, 30) });
  return { ok: true };
});
on('DELETE', '/api/tables/:id', c => {
  const u = owner(c);
  const old = q('SELECT label FROM dtables WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run('DELETE FROM dtables WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  audit(c, 'table.delete', 'table', +c.params.id, old ? { label: old.label } : null, null);
  return { ok: true };
});

// ----- hotel: live service -----
on('GET', '/api/live', c => {
  const u = staff(c); const h = hotelById(u.hotel_id);
  const tables = Object.fromEntries(all('SELECT id,label FROM dtables WHERE hotel_id=?', h.id).map(t => [t.id, t.label]));
  const tabs = all("SELECT * FROM tabs WHERE hotel_id=? AND status='open' ORDER BY last_at DESC", h.id).map(t => ({ ...tabView(t), table: tables[t.table_id] || '?' }));
  const requests = all('SELECT * FROM requests WHERE hotel_id=? AND done=0 ORDER BY id', h.id).map(r => ({ ...r, table: tables[r.table_id] || '?' }));
  return { tabs, requests, accepting: J(h.settings).accepting !== false, payment_mode: J(h.settings).payment_mode || 'postpay' };
});
on('GET', '/api/events', c => { const u = staff(c); sse(c.req, c.res, hubs.hotel, u.hotel_id); });
const STATUSES = ['placed', 'accepted', 'ready', 'served', 'cancelled'];
on('PUT', '/api/orders/:id', c => {
  const u = staff(c); need(STATUSES.includes(c.body.status), 400, 'Bad status');
  const o = q('SELECT * FROM orders WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id); need(o, 404, 'Not found');
  run('UPDATE orders SET status=? WHERE id=?', c.body.status, o.id); touch(o.tab_id);
  audit(c, 'order.status', 'order', o.id, { status: o.status }, { status: c.body.status });
  emit(u.hotel_id, o.tab_id, 'status'); return { ok: true };
});
on('PUT', '/api/payments/:id', c => {
  const u = front(c);
  const p = q("SELECT * FROM payments WHERE id=? AND hotel_id=? AND status IN ('claimed','created')", +c.params.id, u.hotel_id); need(p, 404, 'Not found');
  if (c.body.action === 'confirm') { markPaid(p); audit(c, 'payment.confirm', 'payment', p.id, { status: p.status }, { status: 'paid' }); }
  else { run("UPDATE payments SET status='rejected' WHERE id=?", p.id); emit(u.hotel_id, p.tab_id, 'payment'); audit(c, 'payment.reject', 'payment', p.id, { status: p.status }, { status: 'rejected' }); }
  return { ok: true };
});
on('POST', '/api/tabs/:id/settle', c => { // staff takes payment at the table/counter
  const u = front(c);
  const tab = q("SELECT * FROM tabs WHERE id=? AND hotel_id=? AND status='open'", +c.params.id, u.hotel_id); need(tab, 404, 'Not found');
  const orders = all("SELECT id,total FROM orders WHERE tab_id=? AND paid=0 AND status!='cancelled'", tab.id);
  need(orders.length, 400, 'Nothing unpaid');
  run("UPDATE payments SET status='rejected' WHERE tab_id=? AND status IN ('claimed','created')", tab.id);
  const method = ['cash', 'card', 'upi'].includes(c.body.method) ? c.body.method : 'cash';
  const r = run("INSERT INTO payments(hotel_id,tab_id,order_ids,amount,method,status) VALUES(?,?,?,?,?,'claimed')", u.hotel_id, tab.id, JSON.stringify(orders.map(o => o.id)), orders.reduce((s, o) => s + o.total, 0), method);
  const pay = q('SELECT * FROM payments WHERE id=?', r.lastInsertRowid);
  const before = { status: 'open', paid: tabView(q('SELECT * FROM tabs WHERE id=?', tab.id)).paid, total: tabView(q('SELECT * FROM tabs WHERE id=?', tab.id)).total };
  markPaid(pay);
  const afterTab = q('SELECT * FROM tabs WHERE id=?', tab.id);
  audit(c, 'tab.settle', 'tab', tab.id, before, { status: afterTab.status, paid: afterTab.status === 'closed' ? 'all' : 'partial', method });
  return { ok: true };
});
on('POST', '/api/tabs/:id/close', c => {
  const u = front(c);
  const tab = q('SELECT * FROM tabs WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run("UPDATE tabs SET status='closed', closed_at=datetime('now') WHERE id=? AND hotel_id=?", +c.params.id, u.hotel_id);
  run("UPDATE requests SET done=1 WHERE hotel_id=? AND table_id=(SELECT table_id FROM tabs WHERE id=?)", u.hotel_id, +c.params.id);
  audit(c, 'tab.close', 'tab', +c.params.id, tab ? { status: tab.status } : null, { status: 'closed' });
  emit(u.hotel_id, +c.params.id, 'closed'); return { ok: true };
});
on('PUT', '/api/requests/:id', c => {
  const u = staff(c);
  run('UPDATE requests SET done=1 WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  emit(u.hotel_id, null, 'request'); return { ok: true };
});
on('GET', '/api/history', c => {
  const u = staff(c);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(c.query.get('date') || '') ? c.query.get('date') : null;
  const tables = Object.fromEntries(all('SELECT id,label FROM dtables WHERE hotel_id=?', u.hotel_id).map(t => [t.id, t.label]));
  return all(`SELECT * FROM orders WHERE hotel_id=? AND date(created_at,'localtime')=COALESCE(?,date('now','localtime')) ORDER BY id DESC`, u.hotel_id, date)
    .map(o => ({ ...o, lines: J(o.lines), table: tables[o.table_id] || '—' }));
});
on('GET', '/api/reports', c => {
  const u = owner(c); const days = Math.min(Math.max(+c.query.get('days') || 7, 1), 365);
  const since = `-${days - 1} days`; const h = u.hotel_id;
  const where = "hotel_id=? AND status NOT IN ('cancelled','awaiting_payment') AND date(created_at,'localtime')>=date('now','localtime',?)";
  const sum = q(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) gross, COALESCE(SUM(CASE WHEN paid THEN total END),0) paid FROM orders WHERE ${where}`, h, since);
  const daily = all(`SELECT date(created_at,'localtime') d, COUNT(*) orders, SUM(total) gross FROM orders WHERE ${where} GROUP BY d ORDER BY d`, h, since);
  const items = {};
  for (const o of all(`SELECT lines FROM orders WHERE ${where}`, h, since)) for (const l of J(o.lines)) {
    const it = items[l.name] ||= { name: l.name, qty: 0, gross: 0 }; it.qty += l.qty; it.gross += l.qty * l.price;
  }
  const methods = all("SELECT method, COUNT(*) n, SUM(amount) amount FROM payments WHERE hotel_id=? AND status='paid' AND date(created_at,'localtime')>=date('now','localtime',?) GROUP BY method", h, since);
  const hours = all(`SELECT strftime('%H',created_at,'localtime') hr, COUNT(*) n FROM orders WHERE ${where} GROUP BY hr ORDER BY hr`, h, since);
  return { days, ...sum, daily, top: Object.values(items).sort((a, b) => b.qty - a.qty).slice(0, 15), methods, hours };
});
// ---------- records (owner-only auditing) ----------
function dateFilter(col, from, to) {
  const f = /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? from : null;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(to || '') ? to : null;
  let sql = '';
  const args = [];
  if (f) { sql += ` AND date(${col},'localtime')>=?`; args.push(f); }
  if (t) { sql += ` AND date(${col},'localtime')<=?`; args.push(t); }
  return { sql, args };
}
function transactionsFor(hotelId, qparams) {
  const { sql: dsql, args: dargs } = dateFilter('p.created_at', qparams.from, qparams.to);
  let sql = `SELECT p.*, t.table_id, tb.label AS table_label FROM payments p
    LEFT JOIN tabs t ON t.id=p.tab_id
    LEFT JOIN dtables tb ON tb.id=t.table_id
    WHERE p.hotel_id=? ${dsql}`;
  const args = [hotelId, ...dargs];
  if (qparams.method) { sql += ' AND p.method=?'; args.push(qparams.method); }
  if (qparams.status) { sql += ' AND p.status=?'; args.push(qparams.status); }
  sql += ' ORDER BY p.id DESC';
  const rows = all(sql, ...args).map(p => {
    const ids = J(p.order_ids);
    const orders = ids.length ? all(`SELECT id,no,total,status,created_at FROM orders WHERE id IN (${ids.map(() => '?').join(',')}) AND hotel_id=?`, ...ids, hotelId) : [];
    return { id: p.id, hotel_id: p.hotel_id, tab_id: p.tab_id, table_id: p.table_id, table: p.table_label || null,
      order_ids: ids, orders, amount: p.amount, method: p.method, status: p.status, rp_order: p.rp_order, rp_payment: p.rp_payment, created_at: p.created_at };
  });
  const byMethod = {};
  const byStatus = {};
  for (const r of rows) {
    byMethod[r.method] = byMethod[r.method] || { method: r.method, count: 0, amount: 0 };
    byMethod[r.method].count++; byMethod[r.method].amount += r.amount;
    byStatus[r.status] = byStatus[r.status] || { status: r.status, count: 0, amount: 0 };
    byStatus[r.status].count++; byStatus[r.status].amount += r.amount;
  }
  return {
    transactions: rows, payments: rows, rows,
    totals: { count: rows.length, amount: rows.reduce((s, r) => s + r.amount, 0),
      byMethod: Object.values(byMethod), byStatus: Object.values(byStatus) },
  };
}
on('GET', '/api/records/transactions', c => {
  const u = owner(c);
  return transactionsFor(u.hotel_id, { from: c.query.get('from'), to: c.query.get('to'), method: c.query.get('method'), status: c.query.get('status') });
});
on('GET', '/api/records/audit', c => {
  const u = owner(c);
  const from = c.query.get('from'); const to = c.query.get('to'); const user = c.query.get('user'); const action = c.query.get('action');
  const limit = Math.min(Math.max(+c.query.get('limit') || 50, 1), 200);
  const page = Math.max(+c.query.get('page') || 1, 1);
  const offset = c.query.get('offset') !== null ? Math.max(+c.query.get('offset') || 0, 0) : (page - 1) * limit;
  const { sql: dsql, args: dargs } = dateFilter('created_at', from, to);
  let where = 'hotel_id=?' + dsql;
  const args = [u.hotel_id, ...dargs];
  if (user) { where += ' AND (user_name LIKE ? OR CAST(user_id AS TEXT)=?)'; args.push('%' + user + '%', user); }
  if (action) { where += ' AND action=?'; args.push(action); }
  const total = q(`SELECT COUNT(*) n FROM audit WHERE ${where}`, ...args).n;
  const rows = all(`SELECT * FROM audit WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, limit, offset).map(r => ({
    id: r.id, hotel_id: r.hotel_id, user_id: r.user_id, user_name: r.user_name, role: r.role, action: r.action,
    entity: r.entity, entity_id: r.entity_id, before: r.before ? safeJson(r.before) : null, after: r.after ? safeJson(r.after) : null,
    ip: r.ip, created_at: r.created_at, prev_hash: r.prev_hash, hash: r.hash,
  }));
  return { rows, audit: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), offset };
});
function safeJson(s) { try { return JSON.parse(s); } catch { return s; } }
on('GET', '/api/records/verify', c => {
  const u = owner(c);
  const rows = all('SELECT * FROM audit WHERE hotel_id=? ORDER BY id ASC', u.hotel_id);
  let prev = '';
  for (const r of rows) {
    if (r.prev_hash !== prev) return { ok: false, valid: false, brokenId: r.id };
    const b = r.before; const a = r.after;
    const payload = [r.prev_hash, r.id, r.hotel_id ?? '', r.user_id ?? '', r.user_name ?? '', r.role ?? '', r.action, r.entity ?? '', r.entity_id ?? '', b ?? '', a ?? '', r.ip ?? '', r.created_at].join('|');
    const hash = crypto.createHash('sha256').update(payload).digest('hex');
    if (hash !== r.hash) return { ok: false, valid: false, brokenId: r.id };
    prev = r.hash;
  }
  return { ok: true, valid: true };
});
on('GET', '/api/records/dayclose', c => {
  const u = owner(c); const h = u.hotel_id;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(c.query.get('date') || '') ? c.query.get('date') : null;
  const d = date || q("SELECT date('now','localtime') d").d;
  const orders = all(`SELECT * FROM orders WHERE hotel_id=? AND date(created_at,'localtime')=? ORDER BY id`, h, d);
  const live = orders.filter(o => o.status !== 'cancelled');
  const cancelled = orders.filter(o => o.status === 'cancelled');
  const gross = live.reduce((s, o) => s + o.total, 0);
  const tax = live.reduce((s, o) => s + o.tax, 0);
  const unpaid = live.filter(o => !o.paid).reduce((s, o) => s + o.total, 0);
  const payments = all(`SELECT method,status,amount FROM payments WHERE hotel_id=? AND date(created_at,'localtime')=?`, h, d);
  const paidByMethod = {};
  for (const p of payments.filter(p => p.status === 'paid')) {
    paidByMethod[p.method] = paidByMethod[p.method] || { method: p.method, count: 0, amount: 0 };
    paidByMethod[p.method].count++; paidByMethod[p.method].amount += p.amount;
  }
  const refunds = payments.filter(p => p.status === 'rejected');
  return {
    date: d,
    orders: orders.length,
    gross, tax,
    paid: live.filter(o => o.paid).reduce((s, o) => s + o.total, 0),
    unpaid, cancelled: { count: cancelled.length, amount: cancelled.reduce((s, o) => s + o.total, 0) },
    refunds: { count: refunds.length, amount: refunds.reduce((s, p) => s + p.amount, 0) },
    paidByMethod: Object.values(paidByMethod),
    ordersByStatus: orders.reduce((acc, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {}),
  };
});
// ---------- owner demo (/demo presenter page) ----------
// Auto-login and reset only for the demo hotel, and only from this PC or its Wi-Fi: requests through the public
// tunnel carry forwarding headers and are refused, so strangers on the public link cannot reset the demo.
// Reset needs the presenter token, which /api/demo/info hands out only to a browser on this PC (loopback, not via the tunnel).
// Nobody else on the hotel Wi-Fi or the public link can get it. Demo logins are public on purpose: their password is published.
const PRESENTER = rand(32);
const onThisPc = req => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '') && !req.headers['x-forwarded-for'] && !req.headers['cf-connecting-ip'];
const presenter = req => { const t = String(req.headers['x-presenter-token'] || ''); return t.length === PRESENTER.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(PRESENTER)); };
const lanIp = () => Object.values(os.networkInterfaces()).flat()
  .find(i => i && i.family === 'IPv4' && !i.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(i.address))?.address;
on('GET', '/api/demo/info', ({ req }) => {
  const h = q('SELECT id,name FROM hotels WHERE slug=?', DEMO_SLUG); need(h, 404, 'Demo hotel missing');
  const local = onThisPc(req), ip = lanIp();
  const base = LAN && local && ip && !PUBLIC_URL.startsWith('https') ? `http://${ip}:${PORT}` : PUBLIC_URL;
  return { hotel: h.name, local, presenter: local ? PRESENTER : undefined, base, table: `${base}/m/${DEMO_SLUG}?t=kayal-t5`,
    staff: [...DEMO_STAFF, DEMO_SUPER].map(({ email, role }) => ({ email, role })), password: DEMO_PASSWORD };
});
on('POST', '/api/demo/login', ({ req, res, body }) => {
  const role = ['owner', 'staff', 'kitchen', 'demo_super'].includes(body.role) ? body.role : 'owner';
  const u = role === 'demo_super' ? q('SELECT * FROM users WHERE email=?', DEMO_SUPER.email)
    : q("SELECT u.* FROM users u JOIN hotels h ON h.id=u.hotel_id WHERE h.slug=? AND u.role=? ORDER BY u.id LIMIT 1", DEMO_SLUG, role);
  need(u, 404, 'Reset the demo first');
  startSession(res, u.id);
  return { ok: true, role };
});
on('POST', '/api/demo/reset', ({ req }) => {
  need(presenter(req), 403, 'Only the presenter laptop can reset the demo');
  const out = nightlyReset();
  emit(q('SELECT id FROM hotels WHERE slug=?', DEMO_SLUG).id, null, 'settings');
  return { ok: true, ...out };
});
function nightlyReset() { // demo restaurant back to its 30-day story; sandbox hotels from the demo super admin removed
  run('DELETE FROM hotels WHERE sandbox=1');
  ensureDemoSuper();
  return resetDemo({ q, all, run, tx, hashPw, audit });
}
function ensureDemoSuper() {
  const u = q('SELECT id FROM users WHERE email=?', DEMO_SUPER.email);
  if (u) run("UPDATE users SET pass=?, role='demo_super', hotel_id=NULL, name=? WHERE id=?", hashPw(DEMO_PASSWORD), DEMO_SUPER.name, u.id);
  else run("INSERT INTO users(hotel_id,email,name,pass,role) VALUES(NULL,?,?,?,'demo_super')", DEMO_SUPER.email, DEMO_SUPER.name, hashPw(DEMO_PASSWORD));
}
let lastNight = '';
setInterval(() => { // 3 am local time, once a day
  const d = new Date(), day = d.toDateString();
  if (d.getHours() === 3 && lastNight !== day && process.env.NO_DEMO !== '1') { lastNight = day; try { nightlyReset(); } catch (e) { console.error('nightly reset', e); } }
}, 10 * 6e4).unref();
on('GET', '/api/staff', c => all('SELECT id,email,name,role FROM users WHERE hotel_id=? ORDER BY id', owner(c).hotel_id));
on('POST', '/api/staff', c => {
  const u = owner(c); const email = str(c.body.email, 120).toLowerCase();
  need(/^\S+@\S+\.\S+$/.test(email), 400, 'Valid email required');
  need(str(c.body.password).length >= 8, 400, 'Password must be at least 8 characters');
  need(!q('SELECT 1 x FROM users WHERE email=?', email), 409, 'Email already in use');
  const role = c.body.role === 'kitchen' ? 'kitchen' : 'staff'; // staff = waiter/cashier, kitchen = chef screen
  run('INSERT INTO users(hotel_id,email,name,pass,role) VALUES(?,?,?,?,?)', u.hotel_id, email, str(c.body.name, 80), hashPw(c.body.password), role);
  audit(c, 'staff.add', 'user', null, null, { email, role, name: str(c.body.name, 80) });
  return { ok: true };
});
on('DELETE', '/api/staff/:id', c => {
  const u = owner(c);
  const old = q('SELECT email,role,name FROM users WHERE id=? AND hotel_id=?', +c.params.id, u.hotel_id);
  run("DELETE FROM users WHERE id=? AND hotel_id=? AND role IN ('staff','kitchen')", +c.params.id, u.hotel_id);
  audit(c, 'staff.remove', 'user', +c.params.id, old ? { email: old.email, role: old.role, name: old.name } : null, null);
  return { ok: true };
});

// ---------- V1: self-service signup, 7-day trial, ILA subscription ----------
const hits = new Map(); // key -> {n, t}: simple fixed-window rate limits for signup and billing
function limit(key, max, ms) {
  const now = Date.now(), x = hits.get(key), fresh = !x || now - x.t >= ms;
  const n = fresh ? 1 : x.n + 1; hits.set(key, { n, t: fresh ? now : x.t });
  need(n <= max, 429, 'Too many attempts. Please try again later.');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.t > 864e5) hits.delete(k); }, 36e5).unref();
const ipOf = req => req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const inr = paise => '₹' + (paise / 100).toLocaleString('en-IN');

async function sendVerify(u) {
  const t = rand(32); // only its hash is stored; the token itself exists only in the email
  run("INSERT INTO email_tokens(hash,user_id,purpose,expires) VALUES(?,?,'verify',?)", tokenHash(t), u.id, Date.now() + DAY);
  return mailer.send({ to: u.email, subject: 'Verify your email for ILA',
    text: `Hello${u.name ? ' ' + u.name : ''},\n\nOpen this link to verify your email and set up your restaurant on ILA:\n${PUBLIC_URL}/verify-email?token=${t}\n\nThe link works for 24 hours. If you did not sign up, you can ignore this email.\n\nILA by Photographicode` });
}
on('GET', '/api/signup/status', () => ({ open: mailer.ready(), billing_online: billingReady(),
  plan: { name: PLAN.name, price: inr(PLAN.amount_paise), period: 'month', per: 'outlet', trial_days: PLAN.trial_days } }));
on('POST', '/api/signup', async ({ body, req }) => {
  need(mailer.ready(), 503, 'Self sign-up opens soon. Please leave your number in the contact form and we will set you up.');
  limit('su:' + ipOf(req), 5, 36e5);
  const email = str(body.email, 120).toLowerCase(); need(EMAIL_RE.test(email), 400, 'Enter a valid email');
  limit('sue:' + email, 3, 36e5);
  const pw = String(body.password || ''); need(pw.length >= 8 && pw.length <= 200, 400, 'Password must be at least 8 characters');
  const name = str(body.name, 80);
  const existing = q('SELECT * FROM users WHERE email=?', email);
  // Same answer either way, so the form cannot be used to find out who has an account.
  if (existing) {
    if (existing.email_verified === 0) await sendVerify(existing);
    else await mailer.send({ to: email, subject: 'You already have an ILA account', text: `Someone tried to sign up with this email. You already have an ILA account.\nLog in here: ${PUBLIC_URL}/dashboard\n` });
  } else {
    const id = Number(run("INSERT INTO users(hotel_id,email,name,pass,role,email_verified) VALUES(NULL,?,?,?,'owner',0)", email, name, hashPw(pw)).lastInsertRowid);
    audit({ req }, 'signup', 'user', id, null, { email });
    await sendVerify({ id, email, name });
  }
  return { ok: true, message: 'Check your email for a verification link.' };
});
on('POST', '/api/resend-verification', async ({ body, req }) => {
  need(mailer.ready(), 503, 'Email is not available right now');
  limit('rv:' + ipOf(req), 5, 36e5);
  const email = str(body.email, 120).toLowerCase(); limit('rve:' + email, 3, 36e5);
  const u = q('SELECT * FROM users WHERE email=?', email);
  if (u && u.email_verified === 0) await sendVerify(u);
  return { ok: true };
});
on('POST', '/api/verify-email', ({ body, req, res }) => {
  limit('ve:' + ipOf(req), 30, 36e5);
  const row = q("SELECT * FROM email_tokens WHERE hash=? AND purpose='verify'", tokenHash(str(body.token, 100)));
  need(row && !row.used && row.expires > Date.now(), 400, 'This link has expired or was already used. Log in, or ask for a new link.');
  tx(() => { run('UPDATE email_tokens SET used=1 WHERE hash=?', row.hash); run('UPDATE users SET email_verified=1 WHERE id=?', row.user_id); });
  startSession(res, row.user_id);
  const u = q('SELECT id,hotel_id,email,name,role FROM users WHERE id=?', row.user_id);
  audit({ user: u, req }, 'signup.verified', 'user', u.id, null, null);
  return { ok: true, next: u.hotel_id ? '/dashboard' : '/onboarding' };
});
// Creates the restaurant and links the owner in one transaction, and starts the 7-day trial (no card, no mandate).
on('POST', '/api/onboarding', c => {
  const u = c.user; need(u, 401, 'Please log in first');
  need(u.role === 'owner', 403, 'Only a restaurant owner account can set up a restaurant');
  need(!u.hotel_id, 409, 'Your restaurant is already set up');
  limit('ob:' + u.id, 10, 36e5);
  const b = c.body; const name = str(b.name, 120); need(name.length >= 2, 400, 'Restaurant name required');
  let base = slugify(b.slug || name).slice(0, 40).replace(/-$/, ''); if (base.length < 3) base = (base + '-menu').replace(/^-/, '');
  const tables = Math.min(Math.max(Math.floor(+b.tables) || 0, 0), 100);
  const theme = cleanTheme(b.theme || { preset: 'leaf' }); if (!theme.preset) theme.preset = 'leaf';
  const profile = cleanProfile({ phone: b.phone, address: b.city, cuisine: b.cuisine, tagline: b.tagline });
  const now = Date.now(), ends = now + TRIAL_MS;
  const out = tx(() => {
    need(!q('SELECT hotel_id FROM users WHERE id=?', u.id).hotel_id, 409, 'Your restaurant is already set up');
    let slug = base, i = 2;
    while (slug === DEMO_SLUG || q('SELECT 1 x FROM hotels WHERE slug=?', slug)) slug = `${base}-${i++}`;
    const id = Number(run(`INSERT INTO hotels(slug,name,status,plan,theme,profile,settings,sandbox,self_signup,trial_started_at,trial_ends_at,subscription_status,plan_code)
      VALUES(?,?,'trial','standard',?,?,?,0,1,?,?,'trialing',?)`, slug, name, JSON.stringify(theme), JSON.stringify(profile),
      JSON.stringify({ payment_mode: 'postpay', tax_pct: 0, allow_cash: true }), now, ends, PLAN.code).lastInsertRowid);
    run('UPDATE users SET hotel_id=? WHERE id=?', id, u.id);
    for (let n = 1; n <= tables; n++) run('INSERT INTO dtables(hotel_id,label,token) VALUES(?,?,?)', id, `T${n}`, rand(9));
    return { id, slug };
  });
  audit({ user: { ...u, hotel_id: out.id }, req: c.req }, 'hotel.signup', 'hotel', out.id, null, { name, slug: out.slug, tables, trial_ends_at: new Date(ends).toISOString() });
  return { ...out, trial_ends_at: ends };
});

// ILA's Razorpay account (never a restaurant's). Test mode unless the founder sets the live switch.
async function rzp(method, p, body) {
  need(billingReady(), 503, 'Online subscription is not switched on yet. Please contact us to subscribe.');
  const r = await fetch(ILA_RP.base + p, { method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${ILA_RP.key}:${ILA_RP.secret}`).toString('base64') } }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  need(r?.ok, 502, 'Payment provider error: ' + (d.error?.description || r?.status || 'unreachable'));
  return d;
}
async function ilaPlanId() { // create the ₹999 monthly plan once per key, then reuse it
  if (ILA_RP.plan) return ILA_RP.plan;
  const k = 'rp_plan:' + ILA_RP.key; const row = q('SELECT v FROM platform_kv WHERE k=?', k); if (row) return row.v;
  const d = await rzp('POST', '/v1/plans', { period: PLAN.period, interval: PLAN.interval, notes: { plan_code: PLAN.code },
    item: { name: PLAN.name, amount: PLAN.amount_paise, currency: PLAN.currency, description: 'ILA Restaurant, per outlet per month' } });
  run('INSERT OR REPLACE INTO platform_kv(k,v) VALUES(?,?)', k, d.id); return d.id;
}
const BILLING_COLS = new Set(['subscription_status', 'current_period_start', 'current_period_end', 'payment_status', 'last_charged_at', 'cancelled_at',
  'cancel_at_period_end', 'rp_subscription_id', 'launch_locked_until', 'status', 'billing_exempt', 'trial_ends_at']);
function setHotel(id, patch) {
  const keys = Object.keys(patch).filter(k => BILLING_COLS.has(k)); if (!keys.length) return;
  run(`UPDATE hotels SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, ...keys.map(k => patch[k] ?? null), id);
}
function billingOf(h, now = Date.now()) {
  const ent = entitlement(h, now);
  return { plan: { code: PLAN.code, name: PLAN.name, price: inr(PLAN.amount_paise), amount_paise: PLAN.amount_paise, trial_days: PLAN.trial_days },
    entitlement: ent, reminder: reminderFor(ent),
    trial: { started_at: h.trial_started_at, ends_at: h.trial_ends_at },
    subscription: { status: h.subscription_status, payment_status: h.payment_status, current_period_start: h.current_period_start,
      current_period_end: h.current_period_end, cancel_at_period_end: !!h.cancel_at_period_end, cancelled_at: h.cancelled_at, has_checkout: !!h.rp_subscription_id },
    launch_locked_until: h.launch_locked_until, online: billingReady(), mode: ILA_RP.key.startsWith('rzp_live_') ? 'live' : 'test' };
}
on('GET', '/api/billing', c => billingOf(hotelById(owner(c).hotel_id)));
on('POST', '/api/billing/subscribe', async c => {
  const u = owner(c); const h = hotelById(u.hotel_id);
  need(!h.sandbox && h.slug !== DEMO_SLUG, 403, 'The demo restaurant cannot subscribe');
  need(c.body.consent === true, 400, 'Please tick the box to agree to the monthly ₹999 charge');
  limit('sub:' + h.id, 10, 36e5);
  need(!['authenticated', 'active', 'pending'].includes(h.subscription_status) || h.cancel_at_period_end, 409, 'You already have a subscription');
  if (h.subscription_status === 'halted' && h.rp_subscription_id) { // retries ran out: stop the old mandate before setting up a new one
    await rzp('POST', `/v1/subscriptions/${encodeURIComponent(h.rp_subscription_id)}/cancel`, { cancel_at_cycle_end: false });
    setHotel(h.id, { subscription_status: 'cancelled', cancelled_at: Date.now(), cancel_at_period_end: 0 });
  }
  const now = Date.now(); const ent = entitlement(h, now);
  // First charge only when the free or already-paid time runs out, so subscribing early never shortens the trial.
  const startMs = ent.entitled && ent.until ? ent.until : 0;
  const body = { plan_id: await ilaPlanId(), total_count: 120, quantity: 1, customer_notify: true, notes: { hotel_id: String(h.id), plan_code: PLAN.code } };
  if (startMs > now + 36e5) body.start_at = Math.floor(startMs / 1000);
  if (h.rp_subscription_id && h.subscription_status === 'created') { // unfinished checkout: reuse it only if Razorpay still has it unpaid with the same first-charge date
    const old = await rzp('GET', `/v1/subscriptions/${encodeURIComponent(h.rp_subscription_id)}`).catch(() => null);
    if (old?.status === 'created' && (old.start_at || undefined) === body.start_at)
      return { key: ILA_RP.key, subscription_id: h.rp_subscription_id, amount: PLAN.amount_paise, reused: true, first_charge_at: body.start_at ? body.start_at * 1000 : now };
    if (old?.status === 'created') await rzp('POST', `/v1/subscriptions/${encodeURIComponent(h.rp_subscription_id)}/cancel`, { cancel_at_cycle_end: false }).catch(() => null);
  }
  const d = await rzp('POST', '/v1/subscriptions', body);
  setHotel(h.id, { rp_subscription_id: d.id, subscription_status: d.status || 'created', cancel_at_period_end: 0 });
  audit(c, 'billing.subscribe', 'hotel', h.id, null, { subscription_id: d.id, first_charge: body.start_at ? new Date(body.start_at * 1000).toISOString() : 'on authorisation' });
  return { key: ILA_RP.key, subscription_id: d.id, short_url: d.short_url, amount: PLAN.amount_paise, first_charge_at: body.start_at ? body.start_at * 1000 : now };
});
on('POST', '/api/billing/verify', async c => {
  const u = owner(c); const h = hotelById(u.hotel_id);
  need(h.rp_subscription_id, 400, 'No subscription checkout in progress');
  need(checkoutOk(str(c.body.razorpay_payment_id, 64), h.rp_subscription_id, str(c.body.razorpay_signature, 128), ILA_RP.secret), 400, 'Payment verification failed');
  // A browser callback is not proof of payment: ask Razorpay for the subscription and trust only its answer.
  const sub = await rzp('GET', `/v1/subscriptions/${encodeURIComponent(h.rp_subscription_id)}`);
  const patch = patchFromSubscription(h, sub, null);
  setHotel(h.id, patch);
  audit(c, 'billing.verify', 'hotel', h.id, { subscription_status: h.subscription_status }, patch);
  return { ok: true, status: sub.status, billing: billingOf(hotelById(h.id)) };
});
on('POST', '/api/billing/cancel', async c => {
  const u = owner(c); const h = hotelById(u.hotel_id);
  need(c.body.confirm === true, 400, 'Please confirm the cancellation');
  need(h.rp_subscription_id && ['created', 'authenticated', 'active', 'pending', 'halted'].includes(h.subscription_status), 400, 'There is no subscription to cancel');
  // Paying subscriptions stop at the end of the paid month (no refund, no further charge); unstarted ones stop now.
  const atEnd = ['active', 'pending'].includes(h.subscription_status);
  const d = await rzp('POST', `/v1/subscriptions/${encodeURIComponent(h.rp_subscription_id)}/cancel`, { cancel_at_cycle_end: atEnd });
  const patch = { ...patchFromSubscription(h, d, null), cancel_at_period_end: atEnd ? 1 : 0 };
  if (!atEnd) { patch.subscription_status = d.status || 'cancelled'; patch.cancelled_at = Date.now(); }
  setHotel(h.id, patch);
  audit(c, 'billing.cancel', 'hotel', h.id, { subscription_status: h.subscription_status }, { ...patch, at_period_end: atEnd });
  return { ok: true, billing: billingOf(hotelById(h.id)) };
});
// Razorpay -> ILA. Signature over the exact raw body; each event id is applied once, in the same transaction as its effect.
on('POST', '/api/billing/webhook', c => {
  need(ILA_RP.webhook, 503, 'Billing webhook not configured');
  need(webhookOk(c.raw || Buffer.alloc(0), String(c.req.headers['x-razorpay-signature'] || ''), ILA_RP.webhook), 400, 'Bad signature');
  const ev = c.body || {}; const event = str(ev.event, 60);
  const sub = ev.payload?.subscription?.entity;
  const eventId = str(c.req.headers['x-razorpay-event-id'], 100) || tokenHash(c.raw);
  return tx(() => {
    if (q('SELECT 1 x FROM billing_events WHERE event_id=?', eventId)) return { ok: true, duplicate: true };
    const h = sub?.id ? q('SELECT * FROM hotels WHERE rp_subscription_id=?', str(sub.id, 60)) : null;
    run('INSERT INTO billing_events(event_id,event,hotel_id,subscription_id,received_at,payload) VALUES(?,?,?,?,?,?)',
      eventId, event, h?.id ?? null, sub?.id ? str(sub.id, 60) : null, Date.now(), c.raw.toString('utf8').slice(0, 20000));
    if (!h || !event.startsWith('subscription.')) return { ok: true, applied: false }; // unknown or superseded subscription: kept for reconciliation only
    const patch = patchFromSubscription(h, sub, event);
    if (event === 'subscription.charged') {
      if (h.status === 'trial') patch.status = 'active';
      if (!h.launch_locked_until && q('SELECT COUNT(*) n FROM hotels WHERE launch_locked_until IS NOT NULL').n < PLAN.launch_lock_customers)
        { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + PLAN.launch_lock_months); patch.launch_locked_until = d.getTime(); } // ₹999 locked for 12 calendar months for the first 10 paying outlets
    }
    setHotel(h.id, patch);
    audit({ user: { hotel_id: h.id, id: null, name: 'Razorpay', role: 'system' }, req: c.req }, 'billing.' + event.slice(13), 'hotel', h.id,
      { subscription_status: h.subscription_status, payment_status: h.payment_status, current_period_end: h.current_period_end }, patch);
    return { ok: true, applied: true };
  });
});

// Server-side entitlement gate for every write. After the trial (and no paid period) the restaurant can still
// read and export everything, settle tables already open and use billing; new orders and paid edits stop.
const GATE_ALLOW = /^\/api\/(login|logout|password|signup|resend-verification|verify-email|onboarding|leads|billing(\/[a-z]+)?|tabs\/\d+\/(settle|close)|payments\/\d+|requests\/\d+|orders\/\d+|hotel\/accepting|demo\/[a-z]+|super\/.*)$/;
function gate(c, p) {
  const m = /^\/api\/public\/([a-z0-9-]+)\/order$/.exec(p);
  if (m) {
    const h = q('SELECT * FROM hotels WHERE slug=?', m[1]);
    need(!h || h.status === 'suspended' || entitlement(h).entitled, 402, 'This restaurant is not taking orders online right now. Please ask a waiter.');
    return;
  }
  if (!c.user?.hotel_id || GATE_ALLOW.test(p)) return;
  need(entitlement(hotelById(c.user.hotel_id)).entitled, 402, 'Your free trial has ended. Your data is safe and you can still view and export it. Subscribe from Billing to make changes and take orders again.');
}

// Trial reminder emails on days 5, 6 and 7 (in-app reminders come from /api/me and /api/billing and need no email).
async function trialReminders(now = Date.now()) {
  if (!mailer.ready()) return 0;
  let sent = 0;
  for (const h of all('SELECT * FROM hotels WHERE sandbox=0 AND trial_ends_at IS NOT NULL AND trial_ends_at>?', now)) {
    const ent = entitlement(h, now); if (ent.state !== 'trial' || ent.trial_day < 5) continue;
    const done = J(h.reminders_sent); const key = 'd' + ent.trial_day; if (done[key]) continue;
    const o = q("SELECT email,name FROM users WHERE hotel_id=? AND role='owner' ORDER BY id LIMIT 1", h.id); if (!o) continue;
    const ok = await mailer.send({ to: o.email, subject: `ILA: ${ent.days_left <= 1 ? 'your free trial ends today' : `${ent.days_left} days left in your free trial`}`,
      text: `Hello${o.name ? ' ' + o.name : ''},\n\n${h.name} is on day ${ent.trial_day} of the 7-day free trial. It ends on ${new Date(h.trial_ends_at).toUTCString()}.\n\nTo keep taking orders, subscribe for ${inr(PLAN.amount_paise)} a month per outlet: ${PUBLIC_URL}/billing\nNo commission on your orders. Cancel any time. If you do not subscribe, nothing is charged and your records stay safe and exportable.\n\nILA by Photographicode` });
    if (ok) { done[key] = now; run('UPDATE hotels SET reminders_sent=? WHERE id=?', JSON.stringify(done), h.id); sent++; }
  }
  return sent;
}
setInterval(() => trialReminders().catch(e => console.error('reminders', e)), 36e5).unref();
on('POST', '/api/super/run-reminders', async c => { realSuper(c); return { sent: await trialReminders() }; });

// ----- super admin -----
on('GET', '/api/super/overview', c => {
  const su = superU(c); const sandboxOnly = su.role === 'demo_super';
  const hotels = all(`SELECT h.id,h.slug,h.name,h.domain,h.status,h.plan,h.paid_until,h.created_at,h.settings,h.sandbox,
      h.trial_started_at,h.trial_ends_at,h.subscription_status,h.payment_status,h.plan_code,h.current_period_start,h.current_period_end,
      h.cancel_at_period_end,h.cancelled_at,h.last_charged_at,h.launch_locked_until,h.billing_exempt,h.self_signup,
      (SELECT MAX(created_at) FROM audit WHERE hotel_id=h.id) last_activity,
      (SELECT email FROM users WHERE hotel_id=h.id AND role='owner' LIMIT 1) owner,
      (SELECT COUNT(*) FROM dtables WHERE hotel_id=h.id) tables,
      (SELECT COUNT(*) FROM items WHERE hotel_id=h.id) items,
      (SELECT COUNT(*) FROM orders WHERE hotel_id=h.id AND status!='cancelled' AND created_at>=datetime('now','-30 days')) orders30,
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE hotel_id=h.id AND status!='cancelled' AND created_at>=datetime('now','-30 days')) gmv30,
      (SELECT COUNT(*) FROM orders WHERE hotel_id=h.id AND date(created_at,'localtime')=date('now','localtime')) today,
      (SELECT MAX(created_at) FROM orders WHERE hotel_id=h.id) last_order
    FROM hotels h ${sandboxOnly ? 'WHERE h.sandbox=1' : ''} ORDER BY h.id DESC`).map(({ settings, ...h }) => ({ ...h, demo_pay: !!J(settings).demo_pay, url: siteUrl(h), menu: menuUrl(h), billing: entitlement(h) }));
  const daily = all("SELECT date(created_at,'localtime') d, COUNT(*) orders, SUM(total) gross FROM orders WHERE status!='cancelled' AND created_at>=datetime('now','-30 days') GROUP BY d ORDER BY d");
  // MRR counts only outlets with a Razorpay-confirmed paid period running now
  const mrr = hotels.filter(h => h.billing.state === 'paid' && !h.billing.cancelling).length * PLAN_PRICE.standard;
  const trials = hotels.filter(h => h.trial_ends_at);
  const lifecycle = { signups: hotels.filter(h => h.self_signup).length, in_trial: trials.filter(h => h.billing.state === 'trial').length,
    expired: hotels.filter(h => h.billing.state === 'expired').length, converted: trials.filter(h => h.last_charged_at).length,
    cancelling_or_cancelled: hotels.filter(h => h.cancel_at_period_end || h.subscription_status === 'cancelled').length,
    payment_failed: hotels.filter(h => h.payment_status === 'failed').length };
  lifecycle.conversion_pct = trials.length ? Math.round(lifecycle.converted * 100 / trials.length) : 0;
  return { hotels, daily: sandboxOnly ? [] : daily, mrr, lifecycle, billing_online: billingReady(), mail_ready: mailer.ready(), sandbox: sandboxOnly,
    leads: sandboxOnly ? [] : all('SELECT * FROM leads ORDER BY id DESC LIMIT 200'), plans: PLAN_PRICE };
});
on('POST', '/api/super/hotels', c => {
  const su = superU(c); const b = c.body; const sandbox = su.role === 'demo_super' ? 1 : 0;
  need(!sandbox || q('SELECT COUNT(*) n FROM hotels WHERE sandbox=1').n < 30, 429, 'The demo is full for today. It resets every night.');
  const name = str(b.name, 120); need(name, 400, 'Restaurant name required');
  const slug = slugify(b.slug || name); need(slug.length >= 3, 400, 'Short link must be 3+ letters');
  need(!q('SELECT 1 x FROM hotels WHERE slug=?', slug), 409, 'That short link is taken');
  const email = str(b.email, 120).toLowerCase(); need(/^\S+@\S+\.\S+$/.test(email), 400, 'Owner email required');
  need(!q('SELECT 1 x FROM users WHERE email=?', email), 409, 'Email already has an account');
  const password = str(b.password) || rand(6);
  need(password.length >= 8, 400, 'Password must be at least 8 characters');
  const hid = tx(() => {
    // Real restaurants added by the admin get the same 7-day trial as self sign-ups; demo sandboxes have none.
    const now = Date.now();
    const id = Number(run(`INSERT INTO hotels(slug,name,status,plan,theme,profile,settings,sandbox,trial_started_at,trial_ends_at,subscription_status,plan_code) VALUES(?,?,?,?,?,?,?,${sandbox},?,?,?,?)`,
      slug, name, 'trial', 'standard', JSON.stringify({ preset: 'leaf' }),
      JSON.stringify({ phone: str(b.phone, 30), address: str(b.city, 120) }), JSON.stringify({ payment_mode: 'postpay', tax_pct: 0, allow_cash: true }),
      sandbox ? null : now, sandbox ? null : now + TRIAL_MS, sandbox ? null : 'trialing', PLAN.code).lastInsertRowid);
    run("INSERT INTO users(hotel_id,email,name,pass,role) VALUES(?,?,?,?,'owner')", id, email, str(b.ownerName, 80), hashPw(password));
    const n = Math.min(Math.max(Math.floor(+b.tables) || 0, 0), 100);
    for (let i = 1; i <= n; i++) run('INSERT INTO dtables(hotel_id,label,token) VALUES(?,?,?)', id, `T${i}`, rand(9));
    return id;
  });
  if (b.leadId && !sandbox) run("UPDATE leads SET status='won' WHERE id=?", +b.leadId);
  audit({ user: { ...su, hotel_id: hid }, req: c.req }, 'hotel.grant', 'hotel', hid, null, { name, slug, owner: email, tables: +b.tables || 0 });
  return { id: hid, slug, email, password };
});
on('PUT', '/api/super/hotels/:id', c => {
  const b = c.body; const h = superHotel(c, +c.params.id);
  const status = ['trial', 'active', 'suspended'].includes(b.status) ? b.status : h.status;
  const plan = 'standard';
  const paid = b.paid_until === undefined ? h.paid_until : (/^\d{4}-\d{2}-\d{2}$/.test(b.paid_until) ? b.paid_until : null);
  run('UPDATE hotels SET status=?, plan=?, paid_until=? WHERE id=?', status, plan, paid, h.id);
  if (b.demo_pay !== undefined) run('UPDATE hotels SET settings=? WHERE id=?', JSON.stringify({ ...J(h.settings), demo_pay: !!b.demo_pay }), h.id);
  // Billing overrides are for the real platform admin only: exempt (comp/offline-paid) or a one-off trial extension.
  if (c.user.role === 'super') {
    const patch = {};
    if (b.billing_exempt !== undefined) patch.billing_exempt = b.billing_exempt ? 1 : 0;
    const ext = Math.floor(+b.extend_trial_days || 0);
    if (ext) { need(ext > 0 && ext <= 30, 400, 'Extend by 1 to 30 days'); patch.trial_ends_at = Math.max(+h.trial_ends_at || 0, Date.now()) + ext * DAY; }
    if (Object.keys(patch).length) { setHotel(h.id, patch); audit({ user: { ...c.user, hotel_id: h.id }, req: c.req }, 'billing.admin', 'hotel', h.id, null, patch); }
  }
  return { ok: true };
});
on('POST', '/api/super/hotels/:id/reset-password', c => {
  superHotel(c, +c.params.id); const password = rand(6);
  const r = run("UPDATE users SET pass=? WHERE hotel_id=? AND role='owner'", hashPw(password), +c.params.id);
  need(r.changes, 404, 'No owner');
  return { password, email: q("SELECT email FROM users WHERE hotel_id=? AND role='owner'", +c.params.id).email };
});
on('POST', '/api/super/hotels/:id/login', c => { // open the hotel's dashboard for support
  superHotel(c, +c.params.id); const o = q("SELECT id FROM users WHERE hotel_id=? AND role='owner'", +c.params.id); need(o, 404, 'No owner');
  startSession(c.res, o.id); return { ok: true };
});
on('DELETE', '/api/super/hotels/:id', c => {
  superHotel(c, +c.params.id); need(c.body.confirm === 'DELETE', 400, 'Type DELETE to confirm');
  run('DELETE FROM hotels WHERE id=?', +c.params.id); return { ok: true };
});
on('PUT', '/api/super/leads/:id', c => {
  realSuper(c); run('UPDATE leads SET status=? WHERE id=?', str(c.body.status, 20), +c.params.id); return { ok: true };
});

// ---------- pages & static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain' };
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function sendStatic(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': base === UPLOADS ? 'public, max-age=31536000, immutable' : 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}
// Server-side SEO for hotel websites so Google / WhatsApp link previews work without JS.
function seo(h) {
  const p = J(h.profile); const url = siteUrl(h);
  const desc = p.tagline || p.about?.slice(0, 160) || `${h.name}: menu, timings and location`;
  const ld = { '@context': 'https://schema.org', '@type': 'Restaurant', name: h.name, url, telephone: p.phone || undefined,
    address: p.address || undefined, servesCuisine: p.cuisine || undefined, image: p.cover ? PUBLIC_URL + p.cover : undefined,
    hasMenu: menuUrl(h), priceRange: p.price_range || undefined };
  return `<title>${escHtml(h.name)}${p.cuisine ? ' · ' + escHtml(p.cuisine) : ''}</title>
<meta name="description" content="${escHtml(desc)}"><link rel="canonical" href="${escHtml(url)}">
<meta property="og:title" content="${escHtml(h.name)}"><meta property="og:description" content="${escHtml(desc)}">
${p.cover ? `<meta property="og:image" content="${escHtml(PUBLIC_URL + p.cover)}">` : ''}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
}
function sendPage(res, file, h) {
  let html = fs.readFileSync(path.join(PUB, file), 'utf8');
  if (h) html = html.replaceAll('{{SLUG}}', h.slug).replace('<!--SEO-->', file === 'hotel.html' ? seo(h) : `<title>${escHtml(h.name)} · ${file === 'bill.html' ? 'Bill' : 'Menu'}</title><meta name="robots" content="noindex">`);
  res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  res.end(html);
}
function notFound(res) { res.writeHead(404, { 'Content-Type': MIME['.html'] }); res.end('<h1>Not found</h1><p><a href="/">Home</a></p>'); }

function pages(req, res, url) {
  const p = url.pathname;
  if (p.startsWith('/assets/')) return sendStatic(res, PUB, p) || notFound(res);
  if (p.startsWith('/uploads/')) return sendStatic(res, UPLOADS, p.slice(9)) || notFound(res);
  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  // Custom domain (menu.hotel.com) or subdomain (hotel.<platform>) -> that hotel's site + menu.
  const byHost = host && host !== BASE_HOST && (q('SELECT * FROM hotels WHERE domain=?', host) ||
    (host.endsWith('.' + BASE_HOST) && q('SELECT * FROM hotels WHERE slug=?', host.slice(0, -BASE_HOST.length - 1))));
  const PAGE = { m: 'menu.html', h: 'hotel.html', b: 'bill.html', p: 'paper.html', paper: 'paper.html' };
  if (byHost) {
    if (p === '/' || p === '') return sendPage(res, 'hotel.html', byHost);
    if (p === '/menu') return sendPage(res, 'menu.html', byHost);
    if (p === '/bill') return sendPage(res, 'bill.html', byHost);
  }
  const m = /^\/(m|h|b|p)\/([a-z0-9-]+)\/?$/.exec(p);
  if (m) {
    const h = q('SELECT * FROM hotels WHERE slug=?', m[2]);
    return h ? sendPage(res, PAGE[m[1]], h) : notFound(res);
  }
  if (p === '/field' || p === '/field/') return sendPage(res, 'field.html');
  if (p.startsWith('/field/')) return sendStatic(res, path.join(ROOT, '.pages', 'field'), p.slice(7)) || notFound(res);
  if (p === '/paper') {
    const demo = q("SELECT * FROM hotels WHERE slug='kayal-kitchen'");
    return demo ? sendPage(res, 'paper.html', demo) : notFound(res);
  }
  const fixed = { '/': 'index.html', '/kochi': 'kochi.html', '/admin': 'admin.html', '/dashboard': 'dashboard.html', '/demo': 'demo.html', '/try': 'try.html',
    '/signup': 'signup.html', '/verify-email': 'signup.html', '/onboarding': 'onboarding.html', '/billing': 'billing.html' }[p];
  if (fixed) return sendPage(res, fixed);
  notFound(res);
}

const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https:", "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com",
  "frame-src 'self' https://www.google.com https://api.razorpay.com https://checkout.razorpay.com", "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // no clickjacking; own pages may frame the guest menu preview
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const https = PUBLIC_URL.startsWith('https');
  if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // Public link live: only this PC may use plain http. Anyone else (e.g. on the hotel Wi-Fi) is sent to the https address.
  if (https && !onThisPc(req) && !req.headers['x-forwarded-for'] && !req.headers['cf-connecting-ip']) {
    res.writeHead(308, { Location: PUBLIC_URL + req.url }); return res.end();
  }
  if (url.pathname === '/favicon.ico') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
    res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#222"/></svg>');
    return;
  }
  if (!url.pathname.startsWith('/api/')) return pages(req, res, url);
  try {
    for (const [method, re, handler] of routes) {
      const m = req.method === method && re.exec(url.pathname);
      if (!m) continue;
      if (method !== 'GET') need((req.headers['content-type'] || '').startsWith('application/json'), 415, 'JSON only'); // CSRF guard
      const parsed = method === 'GET' ? { raw: null, json: {} } : await readBody(req);
      const ctx = { req, res, params: m.groups || {}, query: url.searchParams, user: userOf(req), body: parsed.json, raw: parsed.raw };
      if (method !== 'GET') gate(ctx, url.pathname);
      const out = await handler(ctx);
      if (!res.headersSent) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(out ?? {})); }
      return;
    }
    throw new HttpError(404, 'Not found');
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) { res.writeHead(e.code || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e instanceof HttpError ? e.message : 'Server error' })); }
  }
});

// ---------- first-run seed ----------
if (!q("SELECT 1 x FROM users WHERE role='super'")) {
  const email = (process.env.SUPER_EMAIL || 'admin@photographicode.local').toLowerCase();
  const password = process.env.SUPER_PASSWORD || rand(9);
  run("INSERT INTO users(email,name,pass,role) VALUES(?,?,?,'super')", email, 'Platform admin', hashPw(password));
  fs.writeFileSync(path.join(DATA, 'ADMIN-LOGIN.txt'), `Super admin: ${PUBLIC_URL}/admin\nEmail: ${email}\nPassword: ${password}\n`);
  console.log(`Super admin created: ${email} (password saved in data/ADMIN-LOGIN.txt)`);
}
if (process.env.NO_DEMO !== '1' && !q("SELECT 1 x FROM hotels WHERE slug='kayal-kitchen'")) (await import('./seed.mjs')).seed({ run, q, hashPw, tx });
if (process.env.NO_DEMO !== '1') ensureDemoSuper();
// A brand-new demo hotel gets 30 days of sample history so the owner dashboard is not empty in a sales meeting.
if (process.env.NO_DEMO !== '1' && process.env.DEMO_HISTORY !== '0' && !q("SELECT 1 x FROM orders o JOIN hotels h ON h.id=o.hotel_id WHERE h.slug='kayal-kitchen'")) resetDemo({ q, all, run, tx, hashPw, audit });

server.listen(PORT, HOST, () => console.log(`Photographicode Menu on ${HOST}:${PORT}, ${PUBLIC_URL}  (admin: /admin, hotel dashboard: /dashboard)`));
