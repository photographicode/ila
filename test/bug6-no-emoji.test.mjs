import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = [
  'public/menu.html',
  'public/dashboard.html',
  'public/admin.html',
  'public/bill.html',
  'public/assets/menu.js',
  'public/assets/dashboard.js',
  'public/assets/admin.js',
  'public/assets/menu.css',
  'public/assets/app.css',
];

const decorativeEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu;

test('BUG-6: no decorative emoji in guest menu, dashboard and admin UI files', () => {
  const hits = [];
  for (const rel of files) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      decorativeEmoji.lastIndex = 0;
      if (decorativeEmoji.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, [], `Decorative emoji remain:\n${hits.join('\n')}`);
});
