// End-to-end API check: boots a fresh server on a temp DB and walks the guest + staff + admin flow.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4099, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-'));
let srv;
const jar = {};
async function call(who, method, url, body) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', cookie: jar[who] || '' }, body: body && JSON.stringify(body) });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
}

before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir, SUPER_PASSWORD: 'super-secret-1', DEMO_HISTORY: '0' }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('guest orders twice, staff runs the table, guest pays, reports add up', async () => {
  const { body: m } = await call('g', 'GET', '/api/public/kayal-kitchen');
  const [a, b] = m.menu.flatMap(c => c.items);
  // a tampered price must be ignored: the server prices from the DB
  const o1 = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t2', items: [{ id: a.id, qty: 2, price: 1 }] });
  assert.equal(o1.status, 200);
  const o2 = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t2', items: [{ id: b.id, qty: 1 }] });
  assert.equal(o2.body.tabId, o1.body.tabId, 'second order joins the same table bill');

  assert.equal((await call('s', 'GET', '/api/live')).status, 401);
  assert.equal((await call('s', 'POST', '/api/login', { email: 'demo@kayal.in', password: 'kayal1234' })).status, 200);
  const live = (await call('s', 'GET', '/api/live')).body;
  const tab = live.tabs.find(t => t.id === o1.body.tabId);
  const expected = Math.round((a.price * 2) * 1.05) + Math.round(b.price * 1.05);
  assert.ok(Math.abs(tab.total - expected) <= 1, `total ${tab.total} vs ${expected}`);
  assert.equal((await call('s', 'PUT', `/api/orders/${o1.body.orderId}`, { status: 'accepted' })).status, 200);

  // a sold-out dish cannot be ordered
  await call('s', 'PUT', `/api/items/${a.id}/available`, { available: false });
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t2', items: [{ id: a.id, qty: 1 }] })).status, 409);
  await call('s', 'PUT', `/api/items/${a.id}/available`, { available: true });

  // demo pay settles and closes the tab (postpay); the demo's UPI handle demo@ila is deliberately fake
  assert.equal((await call('g', 'GET', '/api/public/kayal-kitchen')).body.hotel.settings.upi_id, 'demo@ila');
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/pay', { table: 'kayal-t2', method: 'demo' })).body.status, 'paid');
  const done = (await call('g', 'GET', `/api/public/kayal-kitchen/tab/${o1.body.tabId}?table=kayal-t2`)).body.tab;
  assert.equal(done.status, 'closed');
  assert.equal(done.paid, done.total);

  const rep = (await call('s', 'GET', '/api/reports?days=1')).body;
  assert.equal(rep.orders, 2);
  assert.equal(rep.paid, tab.total);

  // a wrong table token is rejected
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'nope', items: [{ id: a.id, qty: 1 }] })).status, 404);
});

test('UPI claim waits for staff confirmation', async () => {
  await call('s', 'PUT', '/api/hotel', { settings: { payment_mode: 'prepay', upi_id: 'kayal@okaxis', tax_pct: 5, allow_cash: true } });
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t5', items: [{ id: item.id, qty: 1 }] });
  assert.equal(o.body.status, 'awaiting_payment');
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/pay', { table: 'kayal-t5', method: 'upi', orderId: o.body.orderId })).body.status, 'claimed');
  // double claim blocked
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/pay', { table: 'kayal-t5', method: 'upi', orderId: o.body.orderId })).status, 400);
  const live = (await call('s', 'GET', '/api/live')).body;
  const t = live.tabs.find(x => x.id === o.body.tabId);
  assert.equal(t.orders[0].status, 'placed', 'kitchen can start');
  assert.equal(t.orders[0].paid, 0, 'not paid until staff confirms');
  await call('s', 'PUT', `/api/payments/${t.payments[0].id}`, { action: 'confirm' });
  const t2 = (await call('s', 'GET', '/api/live')).body.tabs.find(x => x.id === o.body.tabId);
  assert.equal(t2.orders[0].paid, 1);
  await call('s', 'PUT', '/api/hotel', { settings: { payment_mode: 'postpay', upi_id: '', tax_pct: 5, allow_cash: true } });
});

test('kitchen login can cook but not touch bills; bill page renders', async () => {
  assert.equal((await call('s', 'POST', '/api/staff', { name: 'Chef', email: 'chef@kayal.in', password: 'chef12345', role: 'kitchen' })).status, 200);
  await call('k', 'POST', '/api/login', { email: 'chef@kayal.in', password: 'chef12345' });
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t7', items: [{ id: item.id, qty: 1 }] });
  assert.equal((await call('k', 'PUT', `/api/orders/${o.body.orderId}`, { status: 'accepted' })).status, 200);
  assert.equal((await call('k', 'PUT', `/api/orders/${o.body.orderId}`, { status: 'ready' })).status, 200);
  assert.equal((await call('k', 'PUT', `/api/orders/${o.body.orderId}`, { status: 'served' })).status, 200);
  assert.equal((await call('k', 'POST', `/api/tabs/${o.body.tabId}/settle`, { method: 'cash' })).status, 403);
  assert.equal((await call('k', 'GET', '/api/hotel')).status, 403);
  const page = await fetch(`${BASE}/b/kayal-kitchen?t=kayal-t7&tab=${o.body.tabId}`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Save as PDF/);
});

test('BUG-8: handle bill URL without tab parameter (latest bill or clear message and disabled print)', async () => {
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t3', items: [{ id: item.id, qty: 1 }] });
  
  // Without tab parameter, loads latest bill for table
  const pageWithLatest = await fetch(`${BASE}/b/kayal-kitchen?t=kayal-t3`);
  assert.equal(pageWithLatest.status, 200);
  const htmlLatest = await pageWithLatest.text();
  assert.match(htmlLatest, /Sub total/);
  // Rendering reads the full /table/ body shape (t.table.label). Narrowing t to
  // tableRes.table makes every bill page render a raw TypeError instead of the bill,
  // and static matches like /Sub total/ still pass — guard the shape explicitly.
  assert.match(htmlLatest, /const t = tableRes;/);
  assert.doesNotMatch(htmlLatest, /const t = tableRes\.table;/);

  // Without tab parameter and no bill exists for table (kayal-t8 settled/closed or fresh table), shows message and disables print
  const pageNoBill = await fetch(`${BASE}/b/kayal-kitchen?t=kayal-t8`);
  assert.equal(pageNoBill.status, 200);
  const htmlNoBill = await pageNoBill.text();
  assert.match(htmlNoBill, /No bill found/);
  assert.match(htmlNoBill, /disabled/);
});

test('documented short links resolve with useful content', async () => {
  const field = await fetch(`${BASE}/field`);
  assert.equal(field.status, 200);
  assert.match(await field.text(), /<title>Field app · ILA by Photographicode<\/title>/);
  const cafes = await fetch(`${BASE}/field/cafes.json`);
  assert.equal(cafes.status, 200);
  assert.ok(Array.isArray(await cafes.json()));
  const paper = await fetch(`${BASE}/paper`);
  assert.equal(paper.status, 200);
  const html = await paper.text();
  assert.doesNotMatch(html, /\{\{SLUG\}\}/);
  assert.match(html, /<meta name="hotel" content="kayal-kitchen">/);
});

test('switch-over: parse a POS export, import it, export CSV, waiter tablet order', async () => {
  const { parseTable } = await import('../public/assets/ui.js');
  const pasted = 'Item Name\tCategory\tPrice\tVeg/Non-Veg\nPorotta\tBreads\t20\tveg\n"Chilli, Chicken"\tChinese\t₹180\tnon-veg\n\tBlank\t\t\n';
  const rows = parseTable(pasted);
  assert.deepEqual(rows.map(r => [r.name, r.category, r.veg]), [['Porotta', 'Breads', true], ['Chilli, Chicken', 'Chinese', false]]);
  assert.equal(parseTable('Starters,Beef Fry,220').length, 1, 'no-header rows: category, name, price');
  const imp = await call('s', 'POST', '/api/menu/import', { rows });
  assert.deepEqual(imp.body, { added: 2, skipped: 0 });
  const menu = (await call('s', 'GET', '/api/menu')).body;
  assert.ok(menu.find(c => c.name === 'Chinese').items.some(i => i.name === 'Chilli, Chicken' && i.price === 18000));
  const exp = await fetch(`${BASE}/api/export/menu.csv`, { headers: { cookie: jar.s } });
  assert.match(await exp.text(), /Breads,Porotta,,20\.00,veg,yes/);
  assert.equal((await fetch(`${BASE}/api/export/menu.csv`)).status, 401);
  const tables = (await call('s', 'GET', '/api/tables')).body;
  const w = await call('s', 'POST', '/api/orders', { table_id: tables[7].id, items: [{ id: menu[0].items[0].id, qty: 2 }] });
  assert.equal(w.body.status, 'placed');
  assert.equal((await call('k', 'POST', '/api/orders', { table_id: tables[7].id, items: [{ id: menu[0].items[0].id, qty: 1 }] })).status, 403, 'kitchen cannot take orders');
});

test('super admin onboards a restaurant whose owner is isolated from the demo', async () => {
  assert.equal((await call('a', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' })).status, 200);
  const c = await call('a', 'POST', '/api/super/hotels', { name: 'Sea Breeze Cafe', email: 'owner@seabreeze.in', password: 'breeze1234', tables: 3 });
  assert.equal(c.status, 200);
  const ov = (await call('a', 'GET', '/api/super/overview')).body;
  assert.ok(ov.hotels.some(h => h.slug === 'sea-breeze-cafe' && h.tables === 3));
  await call('o', 'POST', '/api/login', { email: 'owner@seabreeze.in', password: 'breeze1234' });
  const demoItem = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  await call('o', 'DELETE', `/api/items/${demoItem.id}`); // must be a no-op on another tenant
  assert.ok((await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items.some(i => i.id === demoItem.id), 'cross-tenant delete must not happen');
  assert.equal((await call('o', 'GET', '/api/super/overview')).status, 401);
  // HTTPS certificates only for domains a hotel registered
  assert.equal((await call('g', 'GET', '/api/tls-ok?domain=evil.example.com')).status, 404);
  await call('o', 'PUT', '/api/hotel', { domain: 'menu.seabreeze.in' });
  assert.equal((await call('g', 'GET', '/api/tls-ok?domain=menu.seabreeze.in')).status, 200);
  await call('a', 'PUT', `/api/super/hotels/${c.body.id}`, { status: 'suspended' });
  assert.equal((await call('g', 'GET', '/api/public/sea-breeze-cafe')).status, 403);
});

test('BUG-1: guest bill uses real hotel identity and omits fake GST/FSSAI', async () => {
  // The seeded profile must not carry fake legal IDs (Kayal Foods (Demo) / GSTIN / FSSAI).
  const pub = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.hotel;
  const p = pub.profile || {};
  assert.equal(pub.name, 'Kayal Kitchen');
  assert.equal(p.legal_name, undefined, 'profile must not carry a fake legal_name');
  assert.equal(p.gstin, undefined, 'profile must not carry a fake GSTIN');
  assert.equal(p.fssai, undefined, 'profile must not carry a fake FSSAI');

  // A paid bill on a table renders and uses the real hotel identity, not fake legal IDs.
  await call('s', 'POST', '/api/login', { email: 'demo@kayal.in', password: 'kayal1234' });
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t8', items: [{ id: item.id, qty: 1 }] });
  assert.equal(o.status, 200);
  assert.equal((await call('g', 'POST', '/api/public/kayal-kitchen/pay', { table: 'kayal-t8', method: 'demo' })).body.status, 'paid');
  const res = await fetch(`${BASE}/b/kayal-kitchen?t=kayal-t8&tab=${o.body.tabId}`, { headers: { cookie: jar.g || '' } });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Save as PDF/);
  assert.ok(!html.includes('Kayal Foods (Demo)'), 'bill must not show fake legal name');
  assert.ok(!html.includes('32AAAAA0000A1Z5'), 'bill must not show fake GSTIN');
  assert.ok(!html.includes('11300000000000'), 'bill must not show fake FSSAI');
});
