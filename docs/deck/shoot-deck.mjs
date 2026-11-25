// Real screenshots of the running app for the owner-meeting deck. Needs the server on :4000 with demo data (npm run demo:reset).
// Run: node docs/deck/shoot-deck.mjs <path-to-playwright-core>
import { pathToFileURL, fileURLToPath } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2] + '/index.mjs').href);
const B = 'http://localhost:4000', OUT = fileURLToPath(new URL('./shots/', import.meta.url));
const browser = await chromium.launch({ channel: 'chrome' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const desk = { viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1.5 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
async function page(opts, role) {
  const p = await (await browser.newContext(opts)).newPage();
  if (role) { await p.goto(B + '/demo'); await p.evaluate(r => fetch('/api/demo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: r }) }), role); }
  return p;
}
const shot = (p, name) => p.screenshot({ path: OUT + name + '.png' });

let g = await page(phone);
await g.goto(B + '/m/kayal-kitchen?t=kayal-t5'); await wait(1500); await shot(g, 'guest-menu');
await g.click('[aria-label="Add Kerala Beef Fry"]'); await g.click('[aria-label="Add Malabar Chicken Biryani"]');
await wait(300); await g.click('#cartBar'); await wait(700); await shot(g, 'guest-cart');
await g.click('#place'); await wait(1500); await shot(g, 'guest-status');

let o = await page(desk, 'owner');
for (const [hash, name] of [['live', 'owner-live'], ['reports', 'owner-reports'], ['menu', 'owner-menu']]) { await o.goto(`${B}/dashboard#${hash}`); await wait(1800); await shot(o, name); }
await o.goto(`${B}/dashboard#records`); await o.reload(); await o.waitForSelector('[data-rtab="audit"]', { timeout: 15000 }); await o.click('[data-rtab="audit"]'); await wait(1500); await shot(o, 'owner-audit');
let k = await page({ viewport: { width: 1024, height: 700 }, deviceScaleFactor: 1.5 }, 'kitchen');
await k.goto(`${B}/dashboard#live`); await wait(1800); await shot(k, 'kitchen');
let d = await page(desk); await d.goto(B + '/demo'); await wait(1500); await shot(d, 'demo-page');
await browser.close();
console.log('saved to', OUT);
