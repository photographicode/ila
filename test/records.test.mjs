// Records (owner auditing): audit rows for money and price changes, owner-only access, tamper detection, tenant isolation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4098, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-rec-'));
let srv;
const jar = {};
async function call(who, method, url, body) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', cookie: jar[who] || '' }, body: body && JSON.stringify(body) });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
}

before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir, SUPER_PASSWORD: 'super-secret-1', DEMO_HISTORY: '0' }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  await call('o', 'POST', '/api/login', { email: 'demo@kayal.in', password: 'kayal1234' });
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('price change and bill close are recorded with before and after', async () => {
  const item = (await call('o', 'GET', '/api/menu')).body[0].items[0];
  const put = await call('o', 'PUT', `/api/items/${item.id}`, { ...item, price: item.price / 100 + 10 });
  assert.equal(put.status, 200);
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t4', items: [{ id: item.id, qty: 1 }] });
  assert.equal((await call('o', 'POST', `/api/tabs/${o.body.tabId}/settle`, { method: 'cash' })).status, 200);

  const rows = (await call('o', 'GET', '/api/records/audit?limit=200')).body.rows;
  const price = rows.find(r => r.action === 'item.update' && r.entity_id === item.id);
  assert.ok(price, 'price change audited');
  assert.equal(price.before.price, item.price);
  assert.equal(price.after.price, item.price + 1000);
  assert.ok(rows.some(r => r.action === 'tab.settle' && r.entity_id === o.body.tabId), 'bill close audited');

  const tx = (await call('o', 'GET', '/api/records/transactions')).body;
  assert.ok(tx.rows.some(r => r.tab_id === o.body.tabId && r.method === 'cash' && r.status === 'paid'));
  const day = (await call('o', 'GET', '/api/records/dayclose')).body;
  assert.ok(day.paidByMethod.some(m => m.method === 'cash' && m.amount >= item.price + 1000));
  assert.equal((await call('o', 'GET', '/api/records/verify')).body.ok, true);
});

test('waiter and kitchen cannot open records', async () => {
  await call('o', 'POST', '/api/staff', { name: 'Waiter', email: 'w@kayal.in', password: 'waiter1234', role: 'staff' });
  await call('w', 'POST', '/api/login', { email: 'w@kayal.in', password: 'waiter1234' });
  for (const p of ['transactions', 'audit', 'verify', 'dayclose']) assert.equal((await call('w', 'GET', `/api/records/${p}`)).status, 403, p);
  assert.equal((await call('anon', 'GET', '/api/records/audit')).status, 401);
});

test('another hotel never sees Kayal records', async () => {
  await call('a', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' });
  await call('a', 'POST', '/api/super/hotels', { name: 'Other Cafe', email: 'owner@other.in', password: 'other12345', tables: 1 });
  await call('x', 'POST', '/api/login', { email: 'owner@other.in', password: 'other12345' });
  const rows = (await call('x', 'GET', '/api/records/audit?limit=200')).body.rows;
  assert.ok(rows.every(r => r.user_name !== 'Demo Owner' && r.hotel_id !== 1));
  assert.equal((await call('x', 'GET', '/api/records/transactions')).body.rows.length, 0);
});

test('editing an old audit row breaks the chain', async () => {
  const db = new DatabaseSync(path.join(dir, 'ila.db'));
  const hid = db.prepare("SELECT id FROM hotels WHERE slug='kayal-kitchen'").get().id;
  const row = db.prepare('SELECT id FROM audit WHERE hotel_id=? ORDER BY id LIMIT 1').get(hid);
  db.prepare("UPDATE audit SET after='{\"price\":1}' WHERE id=?").run(row.id);
  db.close();
  const v = (await call('o', 'GET', '/api/records/verify')).body;
  assert.equal(v.ok, false);
  assert.equal(v.brokenId, row.id);
});
