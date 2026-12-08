// GitHub Pages guard: site/ must never lag the marketing pages it is built from.
// Fails when a public page is newer than its published copy; fix with: node scripts/build-static.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const pairs = [
  ['public/index.html', 'site/index.html'],
  ['public/kochi.html', 'site/kochi/index.html'],
];

for (const [src, out] of pairs) {
  test(`${out} is current with ${src}`, () => {
    const from = path.join(ROOT, src);
    const to = path.join(ROOT, out);
    assert.ok(fs.existsSync(from), `${src} missing`);
    assert.ok(fs.existsSync(to), `${out} missing — run: node scripts/build-static.mjs`);
    const srcTime = fs.statSync(from).mtimeMs;
    const outTime = fs.statSync(to).mtimeMs;
    assert.ok(outTime >= srcTime, `${out} is older than ${src} — run: node scripts/build-static.mjs`);
  });
}
