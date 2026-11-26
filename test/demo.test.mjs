// Owner demo: 30 days of history on first start, reset is repeatable and touches only the demo hotel,
// demo reset needs the presenter token that only this PC gets; demo logins work for anyone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4097, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-demo-'));
let srv;
const jar = {};
async function call(who, method, url, body, headers = {}) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', cookie: jar[who] || '', ...headers }, body: body && JSON.stringify(body) });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
}
before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir, SUPER_PASSWORD: 'super-secret-1' }, stdio: 'inherit' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('first start fills 30 days, owner sees sales and a verified audit trail', async () => {
  assert.equal((await call('o', 'POST', '/api/demo/login', { role: 'owner' })).status, 200);
  assert.equal((await call('w', 'POST', '/api/login', { email: 'ravi@kayal.in', password: 'kayal1234' })).status, 200);
  assert.equal((await call('k', 'POST', '/api/login', { email: 'chef@kayal.in', password: 'kayal1234' })).status, 200);
  const rep = (await call('o', 'GET', '/api/reports?days=30')).body;
  assert.ok(rep.orders > 300, `orders ${rep.orders}`);
  assert.ok(rep.daily.length >= 29);
  assert.ok(rep.methods.some(m => m.method === 'upi') && rep.methods.some(m => m.method === 'cash'));
  assert.ok((await call('o', 'GET', '/api/records/audit')).body.total > 300);
  assert.equal((await call('o', 'GET', '/api/records/verify')).body.ok, true);
});

test('reset is repeatable and leaves other hotels alone', async () => {
  await call('a', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' });
  await call('a', 'POST', '/api/super/hotels', { name: 'Other Cafe', email: 'owner@other.in', password: 'other12345', tables: 1 });
  await call('x', 'POST', '/api/login', { email: 'owner@other.in', password: 'other12345' });
  await call('x', 'PUT', '/api/hotel', { name: 'Other Cafe Renamed' }); // leaves one audit row for Other Cafe
  const mine = (await call('x', 'GET', '/api/records/audit')).body.total;
  const tok = { 'x-presenter-token': (await call('r', 'GET', '/api/demo/info')).body.presenter };
  assert.ok(tok['x-presenter-token'], 'this PC gets the presenter token');
  const a = (await call('r', 'POST', '/api/demo/reset', {}, tok)).body;
  const b = (await call('r', 'POST', '/api/demo/reset', {}, tok)).body;
  assert.equal(a.orders, b.orders);
  assert.equal(a.audit, b.audit);
  assert.equal((await call('x', 'GET', '/api/records/audit')).body.total, mine);
  // demo staff logins work after a reset
  assert.equal((await call('w', 'POST', '/api/login', { email: 'ravi@kayal.in', password: 'kayal1234' })).status, 200);
  assert.equal((await call('k', 'POST', '/api/login', { email: 'chef@kayal.in', password: 'kayal1234' })).status, 200);
});

test('public visitors can log into demo portals but never reset or get the token', async () => {
  const tunnel = { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '203.0.113.9' };
  for (const role of ['owner', 'staff', 'kitchen', 'demo_super']) assert.equal((await call('p' + role, 'POST', '/api/demo/login', { role }, tunnel)).status, 200, role);
  assert.equal((await call('p', 'POST', '/api/demo/reset', {}, tunnel)).status, 403);
  assert.equal((await call('p', 'POST', '/api/demo/reset', {}, { ...tunnel, 'x-presenter-token': 'guess' })).status, 403);
  const info = (await call('p', 'GET', '/api/demo/info', null, tunnel)).body;
  assert.equal(info.local, false); assert.equal(info.presenter, undefined);
  assert.equal((await call('l', 'POST', '/api/demo/reset')).status, 403, 'even this PC needs the token (blocks cross-site POSTs)');
});
