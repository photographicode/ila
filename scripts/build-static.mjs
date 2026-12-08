// Builds the public marketing site (landing + /kochi directory) as plain static files for GitHub Pages.
// The real app (ordering, dashboards) still needs server.mjs; on Pages, signups go to WhatsApp instead of /api/leads.
// Run: node scripts/build-static.mjs  ->  ../site/
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'site');
const WHATSAPP = '918075411602'; // Joel's business WhatsApp


fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'kochi'), { recursive: true });
for (const f of ['base.css', 'ui.js', 'kochi-places.json']) fs.copyFileSync(path.join(PUB, 'assets', f), path.join(OUT, 'assets', f));
fs.copyFileSync(path.join(ROOT, 'site-assets', 'demo-menu.png'), path.join(OUT, 'assets', 'demo-menu.png'));

const must = (html, from, to) => {
  if (!html.includes(from)) throw new Error(`build-static: expected text not found: ${from.slice(0, 60)}`);
  return html.replaceAll(from, to);
};

let index = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
// No server on Pages: the phone runs the in-browser demo of the fictional Kayal Kitchen (built by build-demos.mjs).
index = must(index, '<iframe src="/m/kayal-kitchen?t=kayal-t3" title="Demo menu: Kayal Kitchen" loading="lazy"></iframe>',
  '<iframe src="/demo/kayal-kitchen/menu/?t=demo" title="Demo menu: Kayal Kitchen" loading="lazy"></iframe>');
index = index.replace(/<a([^>]*)href="\/m\/kayal-kitchen[^"]*"/g, '<a$1href="/demo/kayal-kitchen/menu/?t=demo"');
index = index.replace(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?<\/a>/g, '');
index = index.replace(/<a[^>]*href="\/h\/kayal-kitchen"[^>]*>[\s\S]*?<\/a>/g, '');
index = must(index, "const WHATSAPP = '';", `const WHATSAPP = '${WHATSAPP}';`);
// No server on Pages: self sign-up is not available there, so every trial button goes to the contact form.
index = must(index, "fetch('/api/signup/status')", 'Promise.reject()');
index = index.replace(/href="\/signup"/g, 'href="#contact"').replace('action="/signup"', 'action="#contact"');
// No server on Pages: hand the form details to WhatsApp so nothing is lost.
index = must(index, "await api('/api/leads', { body: Object.fromEntries(new FormData(e.target)) });",
  `const d = Object.fromEntries(new FormData(e.target));
    const text = ['Hi, I want a free page for my restaurant.', 'Name: ' + d.name, 'Restaurant: ' + (d.hotel || '-'), 'Phone: ' + d.phone,
      'Uses today: ' + (d.using || 'Paper / nothing'), 'Area: ' + (d.city || '-'), d.message ? 'Note: ' + d.message : ''].filter(Boolean).join('\\n');
    window.open('https://wa.me/${WHATSAPP}?text=' + encodeURIComponent(text), '_blank', 'noopener');`);
index = must(index, 'We will call you within one working day.', 'WhatsApp opened with your details. Press send and we will call you within one working day.');
index = must(index, 'Request free setup</button>', 'Send on WhatsApp</button>');
fs.writeFileSync(path.join(OUT, 'index.html'), index);

fs.copyFileSync(path.join(PUB, 'kochi.html'), path.join(OUT, 'kochi', 'index.html'));
fs.writeFileSync(path.join(OUT, '404.html'), '<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font:16px system-ui;padding:40px">Page not found. <a href="/">Home</a> · <a href="/kochi/">Discover Kochi</a></p>');
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://photographicode.github.io/sitemap.xml\n');
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://photographicode.github.io/</loc></url><url><loc>https://photographicode.github.io/kochi/</loc></url></urlset>\n`);

// Self-check: nothing on the static site may still point at server-only routes.
for (const f of ['index.html', 'kochi/index.html']) {
  const html = fs.readFileSync(path.join(OUT, f), 'utf8');
  const bad = html.match(/(href|src)="\/(m|h|b|p|dashboard|admin|api|signup|onboarding|billing|verify-email)\b[^"]*"|\/api\//g);
  if (bad) throw new Error(`${f} still links to server routes: ${bad.join(', ')}`);
}
console.log('site/ built:', fs.readdirSync(OUT).join(', '));

// Per-café sample pages + field app (needs site/ from above).
await import('./build-demos.mjs');
