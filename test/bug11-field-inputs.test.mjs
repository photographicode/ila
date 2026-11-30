import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'public/field.html'), 'utf8');

test('BUG-11: every field app input/select/textarea has id or name and autocomplete', () => {
  const controls = [...src.matchAll(/<(input|select|textarea)\b[^>]*>/gi)].map(m => m[0]);
  assert.ok(controls.length >= 2, `expected field form controls in field app source, found ${controls.length}`);
  const missing = controls.filter(t => !/(?:id|name)\s*=\s*["'\s]/.test(t) || !/\bautocomplete\s*=\s*["']/.test(t));
  assert.deepEqual(missing, [], `Field controls missing id/name or autocomplete:\n${missing.join('\n')}`);
});

test('BUG-11: generated per-café field controls use unique slug-based ids', () => {
  assert.ok(src.includes('id="st-${esc(c.slug)}"'), 'generated status select must use a unique cafe slug id');
  assert.ok(src.includes('id="note-${esc(c.slug)}"'), 'generated note input must use a unique cafe slug id');
});
