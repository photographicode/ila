// Captures screenshots of every role for docs/PLAN. Needs the server on :4000 with demo data.
// Run: node docs/shoot.mjs <path-to-playwright-core>
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2] + '/index.mjs').href : 'playwright-core');
const B = 'http://localhost:4000', OUT = fileURLToPath(new URL('./shots/', import.meta.url));
const admin = /Password: (\S+)/.exec(fs.readFileSync(new URL('../data/ADMIN-LOGIN.txt', import.meta.url), 'utf8'))[1];
const browser = await chromium.launch({ channel: 'chrome' }); // installed Google Chrome
const wait = ms => new Promise(r => setTimeout(r, ms));

async function ctx(opts, login) {
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  if (login) { await p.goto(B + '/'); await p.evaluate(async b => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), login); }
  return p;
}
const shot = (p, name, full) => p.screenshot({ path: OUT + name + '.png', fullPage: !!full });
const desk = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' };

let p = await ctx(desk); await p.goto(B + '/'); await wait(1500); await shot(p, 'site-hero');
await p.goto(B + '/h/kayal-kitchen'); await wait(1500); await shot(p, 'hotel-site');

p = await ctx(phone);
await p.goto(B + '/m/kayal-kitchen?t=kayal-t2'); await wait(1500); await shot(p, 'guest-menu');
await p.click('[aria-label="Add Kerala Beef Fry"]'); await p.click('[aria-label="Add Malabar Chicken Biryani"]');
await wait(300); await p.click('#cartBar'); await wait(700); await shot(p, 'guest-cart');
await p.click('#place'); await wait(1300); await shot(p, 'guest-table');
await p.click('[data-paytab]'); await wait(800); await shot(p, 'guest-pay');
const tabId = await p.evaluate(async () => (await (await fetch('/api/public/kayal-kitchen/table/kayal-t2')).json()).tab.id);
await p.goto(`${B}/b/kayal-kitchen?t=kayal-t2&tab=${tabId}`); await wait(1000); await shot(p, 'guest-bill');

p = await ctx({ viewport: { width: 520, height: 900 } });
await p.goto(B + '/m/kayal-kitchen?t=kayal-t2'); await wait(1200); await p.click('#tabBtn'); await wait(600); await p.click('[data-paytab]'); await wait(1200); await shot(p, 'guest-pay-upi-qr');

p = await ctx(desk); await p.goto(B + '/#switch'); await wait(1500); await p.locator('#switch').screenshot({ path: OUT + 'site-switch.png' });
await p.goto(B + '/p/kayal-kitchen'); await wait(1500); await shot(p, 'paper-menu');

p = await ctx(desk, { email: 'ravi@kayal.in', password: 'waiter1234' }); await p.goto(B + '/dashboard'); await wait(1500); await shot(p, 'waiter-live');
await p.goto(B + '/dashboard#take'); await p.reload(); await wait(1500);
await p.locator('[data-tt]').nth(6).click(); await wait(200);
for (const n of [0, 0, 1]) { await p.locator('[data-ti]').nth(n).click(); await wait(150); }
await shot(p, 'waiter-take');
p = await ctx({ viewport: { width: 1280, height: 800 } }, { email: 'chef@kayal.in', password: 'chef12345' }); await p.goto(B + '/dashboard'); await wait(1500); await shot(p, 'chef-kitchen');
p = await ctx(desk, { email: 'demo@kayal.in', password: 'kayal1234' });
for (const v of ['live', 'menu', 'tables', 'look', 'website', 'payments', 'reports', 'account']) {
  await p.goto(`${B}/dashboard#${v}`); await p.reload(); await wait(1700);
  if (v === 'reports') { await p.selectOption('#rd', '30'); await wait(900); }
  await shot(p, 'owner-' + v);
}
await p.goto(B + '/dashboard#menu'); await p.reload(); await wait(1300); await p.click('[data-iedit]'); await wait(500); await shot(p, 'owner-dish');
await p.keyboard.press('Escape'); await p.click('#importBtn'); await wait(300);
await p.fill('#impText', 'Category\tItem Name\tPrice\tVeg/Non-Veg\nChinese\tChilli Chicken\t180\tnon-veg\nChinese\tGobi Manchurian\t150\tveg\nJuices\tLime Mint Cooler\t70\tveg\nJuices\tWatermelon Juice\t80\tveg'); await wait(300);
await shot(p, 'owner-import');

p = await ctx(desk, { email: 'admin@photographicode.local', password: admin });
await p.goto(B + '/admin'); await wait(1500); await shot(p, 'admin-hotels');
await p.goto(B + '/admin#leads'); await p.reload(); await wait(1200); await shot(p, 'admin-leads');

await browser.close();
console.log('shots done ->', OUT);
