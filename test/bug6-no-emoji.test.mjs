import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const walk = (dir) => fs.readdirSync(dir, {withFileTypes: true}).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.relative(root, path.join(dir, d.name))]);
const textFile = /\.(html?|js|mjs|css|json|svg|txt|xml)$/i;
const files = ['public', 'site'].flatMap(dir => walk(path.join(root, dir))).filter(rel => textFile.test(rel)).concat('server.mjs');

const decorativeEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu;

test('BUG-6: regression guard covers public/, site/ and server.mjs', () => {
  for (const dir of ['public', 'site']) assert.ok(files.some(f => f.startsWith(dir + path.sep)), `${dir}/ not covered`);
  assert.ok(files.includes('server.mjs'), 'server.mjs not covered');
});

test('BUG-6: no decorative emoji in served UI files (U+1F300-1FAFF, U+2600-27BF, U+2B00-2BFF)', () => {
  const hits = [];
  for (const rel of files) {
    const lines = fs.readFileSync(path.join(root, rel), 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      // Allow '✓' (\u2713) list ticks / icons per policy
      const cleanLine = line.replace(/\\u2713|✓/g, '');
      decorativeEmoji.lastIndex = 0;
      if (decorativeEmoji.test(cleanLine)) {
        hits.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(hits, [], `Decorative emoji remain in served UI files:\n${hits.join('\n')}`);
});
