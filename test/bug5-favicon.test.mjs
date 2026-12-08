import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4095, BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ila-favicon-'));
let srv;

before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'inherit' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

test('BUG-5: GET /favicon.ico returns 200 and valid icon content', async () => {
  const r = await fetch(BASE + '/favicon.ico');
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.length > 0);
});
