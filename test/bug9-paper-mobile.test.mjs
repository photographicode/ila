import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/paper.html', import.meta.url), 'utf8');
const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
const compact = s => s.replace(/\s+/g, ' ');
const printAt = style.indexOf('@media print');
const base = compact(style.slice(0, printAt));
const print = compact(style.slice(printAt));

test('paper sheet caps its width so it fits a phone screen', () => {
  const sheet = base.match(/\.sheet \{([^}]*)\}/);
  assert.ok(sheet, '.sheet base rule exists');
  assert.match(sheet[1], /width: 210mm/);
  assert.match(sheet[1], /max-width: 100%/);
});

test('paper sheet keeps the A4 print size', () => {
  assert.match(print, /@page \{ size: A4/);
  assert.match(print, /\.sheet \{ margin: 0; box-shadow: none; \}/);
  assert.doesNotMatch(print, /width:/);
});
