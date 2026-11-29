// Login screens ask /api/me first. Logged out must be a quiet 200 (no red 401 in the browser console),
// and private data must still need a login.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4094, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-me-'));
let srv;

before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'inherit' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('logged-out /api/me returns 200 with no user, and private routes still return 401', async () => {
  const r = await fetch(BASE + '/api/me');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { user: null });
  assert.equal((await fetch(BASE + '/api/menu')).status, 401);
});

test('logged-in /api/me still returns the user and hotel', async () => {
  const r = await fetch(BASE + '/api/demo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"role":"owner"}' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(BASE + '/api/me', { headers: { cookie } })).json();
  assert.equal(me.user.role, 'owner');
  assert.equal(me.hotel.slug, 'kayal-kitchen');
});
