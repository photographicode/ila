import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'public/assets/admin.js'), 'utf8');

// Dialog markup is a JS template literal: '\\' in source becomes one backslash in the DOM.
const dom = src.replaceAll('\\\\', '\\');

test('BUG-10: admin slug pattern compiles with the v flag', () => {
  const attr = /pattern="([^"]+)"/.exec(dom);
  assert.ok(attr, 'slug pattern attribute missing from admin.js');
  const p = attr[1];
  assert.doesNotThrow(() => new RegExp(p, 'v'), `${p} must compile with /v`);
  const re = new RegExp(p, 'v');
  assert.ok(re.test('kayal-kitchen'), `${p} should accept a normal slug`);
  assert.ok(re.test('cafe-123'), `${p} should accept digits and dashes`);
});

test('BUG-11: every admin form control has id/name and autocomplete', () => {
  const controls = [...dom.matchAll(/<(input|select|textarea)\b[^>]*>/gi)].map(m => m[0]);
  assert.ok(controls.length >= 10, 'expected admin form controls in admin.js');
  const missing = controls.filter(t => !/\s(id|name)\s*=/.test(t) || !/\sautocomplete\s*=/.test(t));
  assert.deepEqual(missing, [], `Controls missing id/name or autocomplete:\n${missing.join('\n')}`);
});
