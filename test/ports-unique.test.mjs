// node --test runs test files in parallel, so each file that starts a server needs its own port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('every test file that starts a server uses a unique port', () => {
  const dir = new URL('./', import.meta.url);
  const seen = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.test.mjs'))) {
    const m = /const PORT = (\d+)/.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
    if (!m) continue;
    assert.ok(!seen[m[1]], `${f} and ${seen[m[1]]} both use port ${m[1]}`);
    seen[m[1]] = f;
  }
});
