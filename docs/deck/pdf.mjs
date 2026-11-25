// Saves docs/deck/index.html as a one-slide-per-page PDF. Run: node docs/deck/pdf.mjs <path-to-playwright-core>
import { pathToFileURL, fileURLToPath } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2] + '/index.mjs').href);
const dir = fileURLToPath(new URL('./', import.meta.url));
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(pathToFileURL(dir + 'index.html').href, { waitUntil: 'networkidle' });
await p.emulateMedia({ media: 'print' });
await p.evaluate(() => { document.body.classList.remove('present'); document.querySelectorAll('.slide').forEach(s => s.style.transform = ''); });
await p.pdf({ path: dir + 'ila-presentation.pdf', width: '1280px', height: '720px', printBackground: true, preferCSSPageSize: true });
await b.close();
console.log('saved', dir + 'ila-presentation.pdf');
