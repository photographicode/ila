// Builds a ready-made sample for every café on the first-visits list, for Joel to show in person:
//   site/demo/<slug>/        pitch page for the owner (their menu in a phone + live kitchen screen + offer)
//   site/demo/<slug>/menu/   the real guest menu app, running on demo-shim.js (no server needed)
//   site/demo/<slug>/qr.svg  QR to the pitch page (leave-behind cards)
//   site/field/              Joel's field app: search cafés, open pitch, WhatsApp, track visits, print cards
// Dishes and prices are placeholders by café type; the page says so. Run after build-static (it wipes site/).
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { THEMES } from '../public/assets/ui.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'site');
const ORIGIN = 'https://photographicode.github.io';
const WHATSAPP = '918075411602';
const LEADS = path.join(ROOT, 'leads', 'first-visits.csv');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inline = o => JSON.stringify(o).replace(/</g, '\\u003c'); // safe inside <script>

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(Boolean));
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || '').trim()])));
}

// ---------- sample menus by café type (prices in paise, typical small-town Ernakulam rates) ----------
const d = (name, description, rupees, veg = 1, extra = {}) => ({ name, description, price: rupees * 100, veg, ...extra });
const MENUS = {
  kerala: {
    tagline: 'Homely Kerala food, made fresh every day', cuisine: 'Kerala · Meals · Snacks', themes: ['leaf', 'spice', 'cloud'],
    cats: {
      'Breakfast': [d('Appam with Vegetable Stew', 'Soft lacy appam, coconut-milk stew · അപ്പം, സ്റ്റൂ', 90, 1, { bestseller: 1 }), d('Puttu & Kadala Curry', 'Steamed rice puttu with black chickpea curry', 70), d('Idiyappam & Egg Curry', 'String hoppers, Kerala-style egg roast curry', 90, 0), d('Porotta (2 pcs)', 'Flaky layered Kerala porotta', 30)],
      'Meals': [d('Kerala Meals (Veg)', 'Matta rice, sambar, avial, thoran, pickle, papadam', 120, 1, { bestseller: 1 }), d('Fish Curry Meals', 'Meals with red fish curry · മീൻ കറി', 170, 0), d('Chicken Biryani', 'Malabar-style, fried onions, raita and pickle', 180, 0, { bestseller: 1 }), d('Kappa & Fish Curry', 'Tapioca with spicy fish curry', 130, 0, { spicy: 1 })],
      'Fry & Roast': [d('Beef Ularthiyathu', 'Slow-roasted beef, coconut slivers, curry leaves', 160, 0, { spicy: 1, bestseller: 1 }), d('Chicken Roast', 'Kerala chicken roast with onions and pepper', 150, 0), d('Ayala Fry', 'Mackerel in red masala, shallow fried', 120, 0, { spicy: 1 }), d('Egg Roast', 'Two eggs in thick onion-tomato masala', 70, 0)],
      'Evening Snacks': [d('Pazham Pori', 'Ripe banana fritter · പഴംപൊരി', 15), d('Uzhunnu Vada', 'Crispy urad dal vada', 12), d('Parippu Vada', 'Spiced lentil fritter', 10), d('Egg Puffs', 'Flaky puff with masala egg', 20, 0)],
      'Drinks': [d('Chaya', 'Kerala milk tea', 15, 1, { bestseller: 1 }), d('Kattan Kaapi', 'Black coffee with jaggery', 15), d('Fresh Lime Juice', 'Sweet or salt', 30), d('Sulaimani', 'Spiced lemon black tea', 20)],
      'Desserts': [d('Palada Payasam', 'Rice ada in sweet milk · പായസം', 50), d('Caramel Pudding', 'House-made, chilled', 60)],
    },
  },
  cafe: {
    tagline: 'Good coffee, fresh bakes, easy evenings', cuisine: 'Café · Bakes · Shakes', themes: ['pastel', 'minimal', 'cloud'],
    cats: {
      'Coffee': [d('Filter Coffee', 'South Indian decoction, frothy and strong', 30, 1, { bestseller: 1 }), d('Cappuccino', 'Double shot, steamed milk', 110), d('Cold Coffee', 'Thick, with a scoop of ice cream', 110, 1, { bestseller: 1 }), d('Iced Americano', 'Espresso over ice', 100)],
      'Tea & Coolers': [d('Masala Chai', 'Ginger, cardamom, slow-boiled', 25), d('Sulaimani', 'Spiced lemon black tea', 20), d('Mint Lime Cooler', 'Fresh lime, mint, soda', 60), d('Avil Milk', 'Beaten rice, banana, milk, nuts', 80)],
      'Shakes': [d('Oreo Shake', 'Cookies blended with vanilla', 130, 1, { bestseller: 1 }), d('Mango Shake', 'Seasonal mango, thick', 120), d('Sharjah Shake', 'Banana, Horlicks, nuts · Kochi classic', 100)],
      'Quick Bites': [d('Chicken Puffs', 'Spicy chicken masala, flaky pastry', 25, 0), d('Veg Sandwich', 'Grilled, with mint chutney', 70), d('Grilled Chicken Sandwich', 'Pepper chicken, cheese, toasted', 120, 0, { bestseller: 1 }), d('Peri Peri Fries', 'Crispy fries, peri peri dust', 90, 1, { spicy: 1 }), d('Chicken Momos (6)', 'Steamed, with red chutney', 120, 0)],
      'Bakes & Desserts': [d('Brownie with Ice Cream', 'Warm fudge brownie, vanilla scoop', 120), d('Plum Cake Slice', 'Rich fruit cake', 40), d('Tender Coconut Pudding', 'Light, chilled · ഇളനീർ പുഡ്ഡിംഗ്', 90)],
    },
  },
  fastfood: {
    tagline: 'Shawarma, Al Faham and late-night cravings', cuisine: 'Arabian · Chinese · Fast food', themes: ['backwater', 'slate', 'minimal'],
    cats: {
      'Shawarma & Rolls': [d('Chicken Shawarma Roll', 'Kuboos, garlic toum, pickles', 100, 0, { bestseller: 1 }), d('Shawarma Plate', 'Chicken, kuboos, fries, salad, toum', 170, 0), d('Paneer Roll', 'Tikka paneer, onions, mint mayo', 100)],
      'Grill': [d('Al Faham (Quarter)', 'Charcoal-grilled, with kuboos and mayo', 180, 0, { bestseller: 1 }), d('Al Faham (Half)', 'Serves two', 340, 0), d('Kuzhimandhi (Chicken)', 'Smoky mandhi rice, quarter chicken', 220, 0, { bestseller: 1 })],
      'Burgers & Fries': [d('Crispy Chicken Burger', 'Fried fillet, lettuce, house sauce', 130, 0), d('Veg Burger', 'Crunchy veg patty, cheese', 90), d('Loaded Fries', 'Cheese, jalapeño, peri peri', 120, 1, { spicy: 1 })],
      'Chinese': [d('Chicken Fried Rice', 'Wok-tossed, egg and spring onion', 160, 0), d('Chilli Chicken (Dry)', 'Indo-Chinese, peppers and onion', 180, 0, { spicy: 1, bestseller: 1 }), d('Gobi Manchurian', 'Crispy cauliflower, tangy sauce', 140)],
      'Juices & Shakes': [d('Fresh Lime Soda', 'Sweet or salt', 50), d('Avil Milk', 'Kochi favourite', 80), d('Kulukki Sarbath', 'Shaken lime, chia, chilli', 50, 1, { bestseller: 1 })],
    },
  },
  icecream: {
    tagline: 'Scoops, sundaes and shakes', cuisine: 'Ice cream · Desserts', themes: ['pastel', 'cloud'],
    cats: {
      'Scoops': [d('Tender Coconut', 'Fresh coconut, real pieces', 70, 1, { bestseller: 1 }), d('Belgian Chocolate', 'Dark and rich', 80), d('Kesar Pista', 'Saffron, pistachio', 70)],
      'Sundaes': [d('Death by Chocolate', 'Brownie, three scoops, fudge', 180, 1, { bestseller: 1 }), d('Fruit Salad with Ice Cream', 'Seasonal fruits, vanilla', 100)],
      'Shakes': [d('Oreo Shake', 'Cookies and cream', 130), d('Sharjah Shake', 'Kochi classic', 100)],
    },
  },
};
const menuKind = l => {
  const s = `${l.name} ${l.cuisine}`.toLowerCase();
  if (l.type === 'ice_cream' || /ice ?cream|creamery|scoop/.test(s)) return 'icecream';
  if (l.type === 'fast_food' || /shawarma|mandi|mandhi|burger|pizza|fried|chicken|grill|faham|arab|chinese|bbq|barbecue|fish_and_chips|american/.test(s)) return 'fastfood';
  if (l.type === 'cafe' && !/hotel|tiffin|restaurant|meals|bhavan|thattukada/.test(s)) return 'cafe';
  return 'kerala';
};

const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 48) || 'cafe';
const phoneOf = p => { const n = String(p || '').split(/[;,/]/)[0].replace(/\D/g, ''); return n.length === 10 ? '91' + n : n.length === 12 && n.startsWith('91') ? n : ''; };

// ---------- build ----------
const leads = parseCsv(fs.readFileSync(LEADS, 'utf8').replace(/^﻿/, ''));
const seen = new Set();
const menuTpl = fs.readFileSync(path.join(ROOT, 'public', 'menu.html'), 'utf8');
for (const f of ['demo-shim.js', 'menu.js', 'menu.css', 'pitch.css', 'pitch.js']) fs.copyFileSync(path.join(ROOT, 'public', 'assets', f), path.join(OUT, 'assets', f));
const field = [];
// AI-generated sample dish photos (tools/imggen/gen.py) -> site/assets/food/<dish-slug>.jpg; dishes without one keep the letter tile.
const FOOD = path.join(ROOT, 'site-assets', 'food');
if (fs.existsSync(FOOD)) fs.cpSync(FOOD, path.join(OUT, 'assets', 'food'), { recursive: true });
const photoOf = name => {
  const f = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.jpg';
  return fs.existsSync(path.join(FOOD, f)) ? `/assets/food/${f}` : null;
};

// Fictional café for the homepage phone; not a real lead, so it stays out of the field list.
const SAMPLE = { name: 'Kayal Kitchen', area: 'Fort Kochi', type: 'restaurant', cuisine: 'regional', sample: true };
for (const l of [SAMPLE, ...leads]) {
  if (!l.name) continue;
  let slug = slugify(l.name);
  if (seen.has(slug)) slug = slugify(`${l.name} ${l.area.split(/[ /]/)[0]}`);
  for (let n = 2; seen.has(slug); n++) slug = slugify(l.name) + '-' + n;
  seen.add(slug);

  const kind = menuKind(l), M = MENUS[kind];
  const preset = M.themes[hash(slug) % M.themes.length];
  const theme = THEMES[preset];
  let id = 0;
  const menu = Object.entries(M.cats).map(([name, items], ci) => ({
    id: ci + 1, name, visible: 1, sort: ci,
    items: items.map((it, ii) => ({ id: ++id, category_id: ci + 1, photo: photoOf(it.name), available: 1, bestseller: 0, spicy: 0, sort: ii, ...it })),
  }));
  const hotel = {
    slug, name: l.name, theme: { preset, layout: 'list' }, url: '../', menuUrl: './',
    profile: { tagline: M.tagline, cuisine: M.cuisine, address: `${l.area}, Ernakulam (sample)`, hours: 'Mon–Sun · 7 am – 10 pm (sample)' },
    settings: { payment_mode: 'postpay', tax_pct: 5, upi_id: '', payee: l.name, razorpay: false, rp_key_id: '', cash: true, demo_pay: true, accepting: true, ordering: true },
  };

  const dir = path.join(OUT, 'demo', slug);
  fs.mkdirSync(path.join(dir, 'menu'), { recursive: true });
  const seo = `<title>${esc(l.name)} · Sample menu</title><meta name="robots" content="noindex">`;
  fs.writeFileSync(path.join(dir, 'menu', 'index.html'), menuTpl
    .replace('{{SLUG}}', esc(slug)).replace('<!--SEO-->', seo)
    .replace('<script type="module" src="/assets/menu.js"></script>',
      `<script>window.DEMO=${inline({ hotel, menu })}</script>\n<script src="/assets/demo-shim.js"></script>\n<script type="module" src="/assets/menu.js"></script>`));
  const pitchUrl = `${ORIGIN}/demo/${slug}/`;
  fs.writeFileSync(path.join(dir, 'qr.svg'), await QRCode.toString(pitchUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  const menuQr = await QRCode.toString(`${pitchUrl}menu/?t=demo`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  fs.writeFileSync(path.join(dir, 'index.html'), pitchPage({ l, slug, kind, theme, menuQr, dishes: menu.flatMap(c => c.items).length }));
  if (!l.sample) field.push({ slug, name: l.name, area: l.area, type: kind, phone: phoneOf(l.phone), maps: l.maps });
}

fs.mkdirSync(path.join(OUT, 'field'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'field', 'cafes.json'), JSON.stringify(field));
fs.copyFileSync(path.join(ROOT, 'public', 'field.html'), path.join(OUT, 'field', 'index.html'));

// Self-check: every demo has the shim before menu.js and a pitch page with the café name.
for (const f of field) {
  const m = fs.readFileSync(path.join(OUT, 'demo', f.slug, 'menu', 'index.html'), 'utf8');
  if (m.indexOf('demo-shim.js') < 0 || m.indexOf('demo-shim.js') > m.indexOf('/assets/menu.js')) throw new Error(`shim missing/out of order: ${f.slug}`);
  if (!fs.readFileSync(path.join(OUT, 'demo', f.slug, 'index.html'), 'utf8').includes(esc(f.name))) throw new Error(`pitch missing name: ${f.slug}`);
}
console.log(`demos built: ${field.length} cafés -> site/demo/, field app -> site/field/`);

function pitchPage({ l, slug, kind, theme, menuQr, dishes }) {
  const name = esc(l.name);
  const yes = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hi Joel, set up the Photographicode menu for ${l.name} (${l.area}). Link: ${ORIGIN}/demo/${slug}/`)}`;
  const kindWord = { kerala: 'restaurants', cafe: 'cafés', fastfood: 'shops', icecream: 'parlours' }[kind];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${name} · Your menu is ready · Photographicode</title>
<meta name="robots" content="noindex">
<meta name="description" content="A sample QR menu and ordering page prepared for ${name}.">
<meta property="og:title" content="${name}: your QR menu is ready">
<meta property="og:description" content="Scan, order from the table, pay by UPI. Prepared for ${name} by Photographicode.">
<meta name="theme-color" content="${theme.brand}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Inter:wght@400;500;600&family=Noto+Sans+Malayalam:wght@500;700&display=swap">
<link rel="stylesheet" href="/assets/pitch.css">
<style>:root{--brand:${theme.brand};--accent:${theme.accent}}</style>
</head>
<body>
<header class="bar"><a class="mark" href="/cafes/"><i>P</i>Photographicode</a><span class="for">Prepared for <b>${name}</b></span></header>
<main>
<section class="hero">
  <div class="copy">
    <p class="eyebrow">Namaskaram · ${esc(l.area)}</p>
    <h1>${name},<br><span>your menu is ready.</span></h1>
    <p class="ml" lang="ml">നിങ്ങളുടെ മെനു തയ്യാർ. ഒന്ന് സ്കാൻ ചെയ്തു നോക്കൂ.</p>
    <p class="lead">We already built it. Guests scan the QR on the table, see your dishes, order, and pay by UPI straight to your account. You keep every rupee.</p>
    <div class="scan">
      <div class="qr" role="img" aria-label="QR code that opens the sample menu">${menuQr}</div>
      <div><strong>Scan with your phone</strong><span>Open the camera and point it here. Try ordering something.</span></div>
    </div>
  </div>
  <div class="stage">
    <div class="phone"><iframe src="menu/?t=demo" title="Sample menu for ${name}"></iframe></div>
    <aside class="kitchen" aria-live="polite">
      <header><span class="dot"></span>Your kitchen screen <small>live</small></header>
      <div id="tickets"><p class="empty">Add a dish in the phone and press <b>Send to kitchen</b>. It appears here instantly, with a ring.</p></div>
    </aside>
  </div>
</section>

<section class="three">
  <article><b>01</b><h3>Found on Google</h3><p>A free page for ${name} with menu, photos, timings and a WhatsApp button. We fix your Google Maps listing too.</p></article>
  <article><b>02</b><h3>Orders reach the kitchen</h3><p>No waving for a waiter, no wrong orders. Every table order comes to your screen with a sound.</p></article>
  <article><b>03</b><h3>Money comes to you</h3><p>UPI goes straight to your bank. 0% commission. Not 3%, not 25% like the delivery apps.</p></article>
</section>

<section class="petpooja">
  <div>
    <p class="eyebrow">Using Petpooja or another billing system?</p>
    <h2>Keep it. We sit on top.</h2>
    <p>Your billing system does billing. We do the guest side: the menu people see, the order from the table, the Google page and the video. Nothing to remove, no new machine to buy. Any phone or old tablet becomes the kitchen screen.</p>
  </div>
  <ul class="vs">
    <li><span>Price published, pay monthly</span><b>Yes</b></li>
    <li><span>Commission on orders</span><b>0%</b></li>
    <li><span>Menu typed for you, live in 24 h</span><b>Yes</b></li>
    <li><span>Malayalam menu, local support</span><b>Yes</b></li>
    <li><span>Free 30-sec reel of your best dish</span><b>Yes</b></li>
  </ul>
</section>

<section class="offer">
  <div class="free">
    <p class="tag">Always free</p>
    <h2>Get found</h2>
    <ul><li>Google page for ${name}</li><li>QR menu with your dishes and photos</li><li>Google Maps listing fixed</li><li>30-second promo reel for Instagram and WhatsApp</li></ul>
  </div>
  <div class="paid">
    <p class="tag">ILA Restaurant · one plan</p>
    <h2>Table ordering</h2>
    <p class="price">₹999<small>/month per outlet</small></p>
    <p>7 days free, no card. No commission, cancel any time. The first 10 restaurants keep ₹999 for 12 months.</p>
    <a class="btn" href="${esc(yes)}" target="_blank" rel="noopener">Yes, set up ${name} →</a>
  </div>
</section>

<section class="next">
  <h2>What happens next</h2>
  <ol><li><b>Send a photo of your menu</b> on WhatsApp.</li><li><b>We type it in</b>, add your logo, colours and dish photos.</li><li><b>Live in 24 hours</b>, with printed QR cards for your tables.</li></ol>
  <p class="note">This is a sample. Dishes, prices, timings and AI-generated food photos are placeholders until you send your real menu (${dishes} sample dishes shown).</p>
</section>
</main>
<footer class="foot">Sample proposal prepared by <a href="/cafes/">Photographicode</a>, Kochi. Not affiliated with ${name}.</footer>
<a class="float" href="${esc(yes)}" target="_blank" rel="noopener">Set it up</a>
<script src="/assets/pitch.js" data-slug="${esc(slug)}"></script>
</body>
</html>`;
}
