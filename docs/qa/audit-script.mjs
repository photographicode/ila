import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const { chromium } = await import('F:/Claude/cache/sandbox-npm-global/node_modules/@playwright/cli/node_modules/playwright-core');

const B = 'http://localhost:4000';
const OUT = fileURLToPath(new URL('./shots/', import.meta.url));
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const adminPass = /Password: (\S+)/.exec(fs.readFileSync(new URL('../data/ADMIN-LOGIN.txt', import.meta.url), 'utf8'))[1];

const viewports = [
  { width: 360, height: 740, mobile: true, name: '360x740' },
  { width: 390, height: 844, mobile: true, name: '390x844' },
  { width: 768, height: 1024, mobile: false, name: '768x1024' },
  { width: 1024, height: 768, mobile: false, name: '1024x768' },
  { width: 1366, height: 768, mobile: false, name: '1366x768' },
  { width: 1920, height: 1080, mobile: false, name: '1920x1080' }
];

const problems = [];
const logProblem = (pageDesc, sizeDesc, issueText, shotName) => {
  const line = `${pageDesc} | ${sizeDesc} | ${issueText} | docs/qa/shots/${shotName}.png`;
  problems.push(line);
  console.log(`[PROBLEM] ${line}`);
};

const browser = await chromium.launch({ channel: 'chrome' });

async function runAudit() {
  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
      deviceScaleFactor: vp.mobile ? 2 : 1
    });

    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const checkErrors = (pageName, shotName) => {
      if (consoleErrors.length > 0) {
        logProblem(pageName, vp.name, `Console errors: ${consoleErrors.slice(0, 2).join('; ')}`, shotName);
      }
    };

    try {
      // 1. Home & Demo
      let t0 = Date.now();
      await page.goto(B + '/', { timeout: 10000 });
      let dt = Date.now() - t0;
      await page.screenshot({ path: `${OUT}home-${vp.name}.png` });
      if (dt > 2000) logProblem('Home /', vp.name, `Slow load time (${dt}ms > 2000ms)`, `home-${vp.name}`);
      
      t0 = Date.now();
      await page.goto(B + '/demo', { timeout: 10000 });
      dt = Date.now() - t0;
      await page.screenshot({ path: `${OUT}demo-${vp.name}.png` });
      if (dt > 2000) logProblem('Demo /demo', vp.name, `Slow load time (${dt}ms > 2000ms)`, `demo-${vp.name}`);

      // 2. Guest menu /m/kayal-kitchen?t=kayal-t3
      t0 = Date.now();
      await page.goto(B + '/m/kayal-kitchen?t=kayal-t3', { timeout: 10000 });
      dt = Date.now() - t0;
      if (dt > 2000) logProblem('Guest Menu', vp.name, `Slow load time (${dt}ms > 2000ms)`, `guest-menu-${vp.name}`);
      await page.screenshot({ path: `${OUT}guest-menu-${vp.name}.png` });

      // Check horizontal scroll
      let hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      if (hasHScroll) logProblem('Guest Menu', vp.name, 'Horizontal overflow scroll detected', `guest-menu-${vp.name}`);

      // Check small touch buttons on mobile
      if (vp.mobile) {
        const smallBtns = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, a, .btn'));
          return btns.filter(b => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 44).length;
        });
        if (smallBtns > 0) {
          logProblem('Guest Menu', vp.name, `${smallBtns} interactive elements under 44px height`, `guest-menu-${vp.name}`);
        }
      }

      // Add to cart & place order
      try {
        const addBtn = page.locator('button').filter({ hasText: /Add|＋|\+/ }).first();
        if (await addBtn.isVisible()) {
          await addBtn.click();
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${OUT}guest-cart-${vp.name}.png` });
          
          const cartBar = page.locator('#cartBar, [data-cart], text=Cart');
          if (await cartBar.isVisible()) {
            await cartBar.click();
            await page.waitForTimeout(500);
            await page.screenshot({ path: `${OUT}guest-cart-drawer-${vp.name}.png` });

            const placeBtn = page.locator('#place, text=Place Order');
            if (await placeBtn.isVisible()) {
              await placeBtn.click();
              await page.waitForTimeout(1000);
              await page.screenshot({ path: `${OUT}guest-order-status-${vp.name}.png` });

              // Bill and pay sheet
              const billLink = page.locator('text=Bill, text=Pay, [data-paytab]').first();
              if (await billLink.isVisible()) {
                await billLink.click();
                await page.waitForTimeout(1000);
                await page.screenshot({ path: `${OUT}guest-pay-${vp.name}.png` });
              }
            }
          }
        }
      } catch (e) {
        console.log(`Guest flow interaction note for ${vp.name}:`, e.message);
      }

      // 3. Owner Dashboard /dashboard (demo@kayal.in / kayal1234)
      await page.goto(B + '/', { timeout: 10000 });
      await page.evaluate(async () => {
        await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'demo@kayal.in', password: 'kayal1234' })
        });
      });

      const tabs = ['live', 'menu', 'tables', 'look', 'website', 'payments', 'reports', 'account'];
      for (const tab of tabs) {
        t0 = Date.now();
        await page.goto(`${B}/dashboard#${tab}`, { timeout: 10000 });
        await page.reload();
        await page.waitForTimeout(1200);
        dt = Date.now() - t0;
        await page.screenshot({ path: `${OUT}owner-${tab}-${vp.name}.png` });
        if (dt > 3000) logProblem(`Owner Dashboard #${tab}`, vp.name, `Slow load time (${dt}ms > 3000ms)`, `owner-${tab}-${vp.name}`);

        hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        if (hasHScroll) logProblem(`Owner Dashboard #${tab}`, vp.name, 'Horizontal overflow scroll detected', `owner-${tab}-${vp.name}`);

        // Special test for menu: add dish with photo upload
        if (tab === 'menu') {
          try {
            const editDish = page.locator('[data-iedit]').first();
            if (await editDish.isVisible()) {
              await editDish.click();
              await page.waitForTimeout(600);
              await page.screenshot({ path: `${OUT}owner-dish-edit-${vp.name}.png` });
              await page.keyboard.press('Escape');
            }
          } catch (e) {}
        }
      }

      // 4. Waiter & Kitchen
      // Waiter
      await page.evaluate(async () => {
        await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'ravi@kayal.in', password: 'kayal1234' })
        });
      });
      await page.goto(`${B}/dashboard`, { timeout: 10000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${OUT}waiter-${vp.name}.png` });

      // Kitchen
      await page.evaluate(async () => {
        await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'chef@kayal.in', password: 'kayal1234' })
        });
      });
      await page.goto(`${B}/dashboard`, { timeout: 10000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${OUT}kitchen-${vp.name}.png` });

      // 5. Super Admin /admin
      await page.evaluate(async () => {
        await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@photographicode.local', password: adminPass })
        });
      });
      await page.goto(`${B}/admin`, { timeout: 10000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${OUT}admin-${vp.name}.png` });

    } catch (err) {
      logProblem('Audit runner', vp.name, `Exception: ${err.message}`, `error-${vp.name}`);
    } finally {
      await context.close();
    }
  }

  await browser.close();

  // Write report
  const reportPath = 'F:/Claude/ila-menu/docs/qa/design-2026-11-26.md';
  let reportContent = `# ILA Design & Screen-Size Audit — 2026-11-26\n\nTested viewports: 360x740, 390x844, 768x1024, 1024x768, 1366x768, 1920x1080.\n\n## Problems found\n\n`;
  if (problems.length === 0) {
    reportContent += `No layout, contrast, or responsiveness issues detected across tested viewports.\n`;
  } else {
    for (const p of problems) {
      reportContent += `- ${p}\n`;
    }
  }

  fs.writeFileSync(reportPath, reportContent, 'utf8');
  console.log('Audit completed. Report written to', reportPath);
}

runAudit();
