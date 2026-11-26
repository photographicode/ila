// Security checks from the PHO-105 review (hotel public Wi-Fi threat model).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4096, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-sec-'));
let srv;
const jar = {};
async function call(who, method, url, body, headers = {}) {
  const r = await fetch(BASE + url, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', cookie: jar[who] || '', ...headers }, body: body && JSON.stringify(body) });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) };
}
before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir, SUPER_PASSWORD: 'super-secret-1', DEMO_HISTORY: '0' }, stdio: 'inherit' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('anti-clickjacking, CSP and other security headers on pages and API', async () => {
  for (const p of ['/', '/dashboard', '/api/demo/info']) {
    const r = await fetch(BASE + p);
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN', p);
    assert.match(r.headers.get('content-security-policy') || '', /frame-ancestors 'self'/, p);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
  }
});

test('login lockout is per email, so one guest on shared Wi-Fi cannot lock out everyone', async () => {
  for (let i = 0; i < 10; i++) await call('x', 'POST', '/api/login', { email: 'demo@kayal.in', password: 'wrong-' + i });
  assert.equal((await call('x', 'POST', '/api/login', { email: 'demo@kayal.in', password: 'kayal1234' })).status, 429, 'that account is locked for this IP');
  assert.equal((await call('y', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' })).status, 200, 'other accounts from the same IP still work');
});

test('demo restaurant: public logins cannot redirect payments, change domain or passwords', async () => {
  await call('o', 'POST', '/api/demo/login', { role: 'owner' });
  const before = (await call('o', 'GET', '/api/hotel')).body.settings.upi_id || '';
  assert.equal((await call('o', 'PUT', '/api/hotel', { settings: { upi_id: 'attacker@okaxis', payee: 'Attacker', tax_pct: 5 } })).status, 200);
  assert.equal((await call('g', 'GET', '/api/public/kayal-kitchen')).body.hotel.settings.upi_id, before, 'UPI ID unchanged');
  assert.equal((await call('o', 'PUT', '/api/hotel', { domain: 'evil.example.com' })).status, 403);
  assert.equal((await call('o', 'PUT', '/api/password', { current: 'kayal1234', next: 'locked-out-1' })).status, 403);
});

test('demo super admin sees and changes only sandbox hotels, never leads or real hotels', async () => {
  await call('s', 'POST', '/api/demo/login', { role: 'demo_super' });
  const ov = (await call('s', 'GET', '/api/super/overview')).body;
  assert.ok(ov.sandbox); assert.equal(ov.leads.length, 0);
  assert.ok(!ov.hotels.some(h => h.slug === 'kayal-kitchen'));
  const made = await call('s', 'POST', '/api/super/hotels', { name: 'Sandbox Cafe', email: 'owner@sandbox.test', password: 'sandbox123', tables: 2 });
  assert.equal(made.status, 200);
  assert.ok((await call('s', 'GET', '/api/super/overview')).body.hotels.some(h => h.id === made.body.id && h.plan === 'standard'));
  await call('a', 'POST', '/api/login', { email: 'admin@photographicode.local', password: 'super-secret-1' });
  const real = (await call('a', 'GET', '/api/super/overview')).body.hotels.find(h => h.slug === 'kayal-kitchen');
  assert.equal((await call('s', 'PUT', `/api/super/hotels/${real.id}`, { status: 'suspended' })).status, 404);
  assert.equal((await call('s', 'DELETE', `/api/super/hotels/${real.id}`, { confirm: 'DELETE' })).status, 404);
  assert.equal((await call('s', 'POST', `/api/super/hotels/${real.id}/login`)).status, 404);
  assert.equal((await call('s', 'PUT', '/api/super/leads/1', { status: 'won' })).status, 403);
  assert.ok((await call('a', 'GET', '/api/super/overview')).body.hotels.some(h => h.id === made.body.id), 'real super admin sees sandbox hotels too');
});

test('guest IP addresses are not kept in the audit trail', async () => {
  const item = (await call('g', 'GET', '/api/public/kayal-kitchen')).body.menu[0].items[0];
  const o = await call('g', 'POST', '/api/public/kayal-kitchen/order', { table: 'kayal-t6', items: [{ id: item.id, qty: 1 }] });
  await call('g', 'POST', '/api/public/kayal-kitchen/pay', { table: 'kayal-t6', tab: o.body.tabId, method: 'demo' });
  const rows = (await call('o', 'GET', '/api/records/audit?limit=200')).body.rows.filter(r => r.role === 'guest');
  assert.ok(rows.length > 0);
  assert.ok(rows.every(r => r.ip === null));
});

test('guests get live menu updates when the owner changes a dish', async () => {
  const ctl = new AbortController();
  const r = await fetch(BASE + '/api/public/kayal-kitchen/menu-events', { signal: ctl.signal });
  const reader = r.body.getReader();
  await reader.read(); // retry line
  const item = (await call('o', 'GET', '/api/menu')).body[0].items[0];
  await call('o', 'PUT', `/api/items/${item.id}/available`, { available: false });
  const { value } = await reader.read();
  assert.match(new TextDecoder().decode(value), /"type":"menu"/);
  ctl.abort();
  await call('o', 'PUT', `/api/items/${item.id}/available`, { available: true });
});
