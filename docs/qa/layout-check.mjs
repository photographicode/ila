// Automated layout check of every portal at phone, tablet and laptop widths: sideways scroll, small tap targets,
// console errors. Needs the server on :4000 with demo data. Run: node docs/qa/layout-check.mjs <path-to-playwright-core>
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2] + '/index.mjs').href);
const B = process.env.BASE || 'http://localhost:4000';
const SIZES = [[360, 740], [768, 1024], [1366, 768]];
const PAGES = [
  ['guest menu', null, '/m/kayal-kitchen?t=kayal-t3'], ['home', null, '/'], ['try', null, '/try'], ['demo', null, '/demo'], ['kochi', null, '/kochi'],
  ['owner live', 'owner', '/dashboard#live'], ['owner take', 'owner', '/dashboard#take'], ['owner history', 'owner', '/dashboard#history'],
  ['owner menu', 'owner', '/dashboard#menu'], ['owner tables', 'owner', '/dashboard#tables'], ['owner look', 'owner', '/dashboard#look'],
  ['owner website', 'owner', '/dashboard#website'], ['owner payments', 'owner', '/dashboard#payments'], ['owner reports', 'owner', '/dashboard#reports'],
  ['owner records', 'owner', '/dashboard#records'], ['owner account', 'owner', '/dashboard#account'],
  ['waiter live', 'staff', '/dashboard#live'], ['kitchen live', 'kitchen', '/dashboard#live'], ['super admin', 'demo_super', '/admin'],
];
const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];
for (const [w, h] of SIZES) {
  const ctxs = {};
  for (const [name, role, url] of PAGES) {
    if (!ctxs[role]) {
      ctxs[role] = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 });
      if (role) { const p = await ctxs[role].newPage(); await p.goto(B + '/try'); await p.evaluate(r => fetch('/api/demo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: r }) }), role); await p.close(); }
    }
    const p = await ctxs[role].newPage();
    const errors = [];
    p.on('console', m => { if (m.type() === 'error' && !/401|favicon/.test(m.text())) errors.push(m.text().slice(0, 120)); });
    p.on('pageerror', e => errors.push(String(e).slice(0, 120)));
    await p.goto(B + url, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(800);
    const r = await p.evaluate(phone => {
      const over = document.documentElement.scrollWidth - innerWidth;
      const wide = over > 1 ? [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed')
        .filter(e => !e.closest('.scroll, .cmpwrap, table, .chips, [style*="overflow"]')).slice(0, 3).map(e => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`) : [];
      const small = phone ? [...document.querySelectorAll('button, a.btn, [role=button], input[type=checkbox], select')]
        .filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && b.height < 36 && getComputedStyle(e).visibility !== 'hidden'; })
        .slice(0, 4).map(e => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 24)) : [];
      return { over, wide, small };
    }, w < 500);
    if (r.over > 1) problems.push(`${w}px ${name}: page scrolls sideways by ${r.over}px (${r.wide.join(', ')})`);
    if (r.small.length) problems.push(`${w}px ${name}: small tap targets: ${r.small.join(' | ')}`);
    for (const e of errors) problems.push(`${w}px ${name}: console error: ${e}`);
    await p.close();
  }
  for (const c of Object.values(ctxs)) await c.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'No layout problems found.');
