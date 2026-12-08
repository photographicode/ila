import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/assets/app.css', import.meta.url), 'utf8');
const dashboard = fs.readFileSync(new URL('../public/assets/dashboard.js', import.meta.url), 'utf8');
const compact = s => s.replace(/\s+/g, ' ');
const boundary = css.indexOf('@media (max-width: 600px)');
const base = compact(css.slice(0, boundary));
const narrow = compact(css.slice(boundary));

test('menu controls wrap at narrow widths', () => {
  assert.match(narrow, /\.mcat > header, \.irow \{ flex-wrap: wrap; \}/);
  assert.match(narrow, /\.iconbtn \{ width: auto; min-width: 32px; padding: 0 6px; \}/);
});

test('staff table fits its card at narrow widths', () => {
  assert.match(dashboard, /<table class="t staff">/);
  assert.match(narrow, /table\.t\.staff \{ table-layout: fixed; \}/);
  assert.match(narrow, /table\.t\.staff td \{ overflow-wrap: anywhere; \}/);
  assert.match(narrow, /table\.t\.staff \.badge \{ white-space: normal; \}/);
});

test('wide layout keeps the existing table and menu layout', () => {
  assert.doesNotMatch(base, /table-layout: fixed/);
  assert.doesNotMatch(base, /\.mcat > header, \.irow \{ flex-wrap: wrap; \}/);
});

const indexHtml = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const kochiHtml = fs.readFileSync(new URL('../public/kochi.html', import.meta.url), 'utf8');

test('BUG-9: comparison table is wrapped in scroll container with box-sizing', () => {
  assert.match(indexHtml, /\.cmpwrap \{[^}]*overflow-x: auto/);
  assert.match(indexHtml, /\.cmpwrap \{[^}]*width: 100%/);
});

test('BUG-9: top bar buttons and spacer do not force width on mobile', () => {
  assert.match(indexHtml, /nav\.top \.sp \{ display: none; \}/);
  assert.match(kochiHtml, /nav\.top \.sp \{ display: none; \}/);
});

