import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const walk = (dir) => fs.readdirSync(dir, {withFileTypes: true}).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.relative(root, path.join(dir, d.name))]);
const files = walk(path.join(root, 'public'));

const decorativeEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

test('BUG-6: no decorative emoji in public/ files (ranges U+1F300-1FAFF and U+2600-27BF)', () => {
  const hits = [];
  for (const rel of files) {
    const p = path.join(root, rel);
    const content = fs.readFileSync(p, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, i) => {
      // Allow '✓' (\u2713) list ticks / icons per policy
      const cleanLine = line.replace(/\\u2713|✓/g, '');
      decorativeEmoji.lastIndex = 0;
      if (decorativeEmoji.test(cleanLine)) {
        hits.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(hits, [], `Decorative emoji remain in public/:\n${hits.join('\n')}`);
});
