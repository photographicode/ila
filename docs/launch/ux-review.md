# UX review: make claiming a free page feel effortless

> **Superseded on 8 Dec 2026 by V1 pricing.** One plan: ILA Restaurant, ₹999/month per outlet, 7-day free trial with no card, no commission, cancel any time. The first 10 customers keep ₹999 for 12 months. No GST is charged. Older prices below (₹299, ₹499, annual plans, pay-after-orders) are kept only as history; do not quote them. See `docs/v1/README.md`.

**Issue:** PHO-45 · **Pages:** `public/index.html`, `public/kochi.html` · **Author:** Nova (PM) · **Date:** 11 Nov 2026
**Positioning (Joel, 11 Nov 2026):** exposure first — free Google page + free QR menu + free 30-sec reel + Google Maps fix; paid upgrade = table ordering; founding offer first 25 cafés month 1 free then ₹299/month for life (normal ₹499).

## 5-line summary
1. The two pages still sell "QR menu & table ordering" first; the new hook is **getting found for free** — titles, meta and hero need to lead with the free page/reel/Maps fix.
2. There is no single, repeated primary action: "Claim my free page" must become the only filled brand button in nav, hero, found-band and Kochi; everything else stays outline.
3. Claiming is too indirect: the contact form is the only path and WhatsApp is disabled (`WHATSAPP = ''`). Add a live WhatsApp button + a 3-field form + a "we call within 1 working day" promise.
4. Kochi cards bury "Owner? Claim free" as a small amber text link; make it a clear button and add a "No website? Get one free" badge.
5. Fix the easy wins now (copy, lang attributes, display=swap, skip link, mobile sticky CTA, form validation); leave perf (gzip JSON, font subsetting) and full redesign to Iris/Atlas.

## Goal & primary action
- **Goal:** a café owner who lands on either page understands in <5s that they can get a free Google page + free reel, and can claim it in ≤2 taps on mobile.
- **Primary action (single):** "Claim my free page" → `/#contact` (index) or `/?hotel=<name>#contact` (Kochi).
- **Secondary actions:** see sample menu, restaurant login, browse Kochi. Never compete visually with the primary.

## Sitemap (unchanged)
- `/` index (landing) — sections: nav, hero, #found, pain, #how, modes, #features, roi/price teaser, #switch, #pricing, #faq, #contact, footer.
- `/kochi` directory — nav, header, owner band, search + chips, grid (paginated 60), footer.
- Supporting: `/m/:slug` sample menu (linked), `/h/:slug` sample site, `/dashboard` login.

## Content needs
- Real business WhatsApp number (currently empty) — Joel to provide; until then keep button hidden but form works.
- One Malayalam line in hero (already present) + lang="ml".
- Founding counter ("X of 25 spots left") — needs a number; assume "First 25" copy until Launch provides count.
- One real testimonial/case once first café is live (not yet).

## Prioritised changes

### P0 — do now (low risk, exact edits)

**1. Positioning: titles & meta (index)**
```html
<title>Photographicode — Free Google page + free 30-sec reel for Kochi cafés</title>
<meta name="description" content="Get found on Google: a free page, a free QR menu, a free 30-second promo reel shot by a broadcast editor, and a Google Maps fix. Table ordering is optional. First 25 cafés: month 1 free, then ₹299/month for life.">
<meta property="og:title" content="Photographicode — Free Google page + free 30-sec reel for Kochi cafés">
<meta property="og:description" content="Free page. Free reel. Free Maps fix. No commission. Claim yours in 30 seconds.">
```
kochi title keep; add og tags:
```html
<meta property="og:title" content="Discover Kochi — 1,400+ cafés and restaurants">
<meta property="og:description" content="Tea shops and tiny cafés Kochi hasn't found yet. Free listing for every local place.">
```

**2. Single primary CTA in nav**
Index nav replace:
```html
<a class="btn sm ghost" href="/dashboard">Restaurant login</a>
<a class="btn sm primary" href="#contact">Claim free page</a>
```
Kochi nav already has primary "Own a café? Get a free page" → change to `Claim free page`.

**3. Hero CTA order & labels**
```html
<div class="cta">
  <a class="btn primary" href="#contact">Claim my free page →</a>
  <a class="btn ghost" href="/m/kayal-kitchen?t=kayal-t3" target="_blank" rel="noopener">See a sample menu</a>
</div>
```
Add `lang="ml"` to Malayalam line:
```html
<p class="ml" lang="ml">…</p>
```

**4. Founding offer band — make the claim action primary**
```html
<div class="roi" style="margin-top:28px">
  <div><div class="big">First 25 cafés</div>
    <p class="muted" style="margin:6px 0 0">Founding offer: <strong>first month free, then ₹299/month for life</strong> for table ordering (normally ₹499). The free page and video stay free either way.</p></div>
  <a class="btn primary" href="#contact">Claim a founding spot</a>
</div>
```
(already primary; keep, but ensure only one primary in viewport — on mobile the hero primary is above, ok.)

**5. Contact section: WhatsApp + shorter form + promise**
Enable WhatsApp (Joel fills number). CSS for a sticky-friendly button row already via `.btn`. Add:
```html
<p><a class="btn accent" id="waBtn" href="#" target="_blank" rel="noopener" hidden>💬 Chat on WhatsApp</a>
   <a class="btn" href="tel:+91XXXXXXXXXX">📞 Call us</a></p>
<p class="muted small" style="margin:4px 0 12px">We reply within 1 working day and visit within a week. No card, no contract.</p>
```
Form: only phone required; add inputmode and privacy note:
```html
<form id="leadForm">
  <label>Your name<input name="name" maxlength="80" autocomplete="name"></label>
  <label>Restaurant / café name<input name="hotel" maxlength="120" autocomplete="organization"></label>
  <label>Phone / WhatsApp<input name="phone" type="tel" inputmode="tel" required maxlength="30" autocomplete="tel"></label>
  <label>City / area<input name="city" maxlength="60" placeholder="Kakkanad, Edappally, Fort Kochi…"></label>
  <label>What do you use today?<select name="using">…</select></label>
  <label>Anything we should know?<textarea name="message" maxlength="1000"></textarea></label>
  <button class="btn accent block" style="min-height:50px">Request free setup</button>
  <p class="muted small" style="margin:6px 0 0">We only use your number to call you. No spam, no sharing.</p>
</form>
```
JS: keep `WHATSAPP` empty-safe; if set, show button. Add `tel:` link with Joel's number (placeholder).

**6. Accessibility (WCAG 2.2 AA) quick fixes**
- Skip link (add as first child of body on both pages):
```html
<a class="skip" href="#main">Skip to content</a>
```
```css
.skip { position:absolute; left:-9999px; top:0; padding:8px 12px; background:var(--brand); color:#fff; z-index:100; }
.skip:focus { left:8px; top:8px; }
```
- Wrap page content in `<main id="main">` (index currently has no main).
- Add `lang="ml"` to Malayalam paragraphs (above).
- Contrast: `.contact label` colour `#cfe0d5` on brand green fails (4.45). Change to `#ffffff` or `#e8f3ec`. CSS: `.contact label { color: #e8f3ec; }`.
- Focus ring on sticky nav links already via base `:focus-visible`.

**7. Mobile sticky CTA (index)**
```css
@media (max-width:760px) {
  .mobile-cta { position:fixed; left:0; right:0; bottom:0; z-index:20; padding:10px 16px calc(10px + env(safe-area-inset-bottom)); background:color-mix(in srgb,var(--bg) 94%,transparent); backdrop-filter:blur(8px); border-top:1px solid var(--line); }
  .mobile-cta .btn { width:100%; min-height:48px; }
  body { padding-bottom:72px; }
}
```
```html
<div class="mobile-cta" hidden id="mCta"><a class="btn primary" href="#contact">Claim my free page →</a></div>
<script>if (matchMedia('(max-width:760px)').matches) document.getElementById('mCta').hidden=false;</script>
```

**8. Fonts: add display=swap (both pages)**
```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Inter:wght@400;500;600;700&family=Noto+Sans+Malayalam:wght@500&display=swap">
```
(index already has display=swap? check: yes includes `&display=swap`? The current URL ends `&display=swap` — yes. kochi URL also has `&display=swap`. Good. Keep.)

**9. Kochi: make claiming obvious**
- Owner band button: change `Claim my free page` → keep, but make full-width on mobile and larger (`min-height:50px` already).
- Card claim link → button style:
```css
.acts .claim { display:inline-flex; align-items:center; min-height:32px; padding:4px 10px; border-radius:99px; background:#e08a1e1a; color:#a35f08; font-weight:700; }
```
```js
claim.className = 'claim btn sm'; // reuse base btn
claim.style.background = '#e08a1e1a'; claim.style.color = '#a35f08'; claim.style.border = '0';
```
- Add badge on cards for places with no website (all are unclaimed): change tag to `Unclaimed`? Keep type tag but add a second line "Free page available" in muted small. Minimal: append `· free page` to meta? Better: add span:
```js
const free = document.createElement('span'); free.className='tag'; free.style.background='#e08a1e1a'; free.style.color='#a35f08'; free.textContent='Free page';
el.append(tag, h, meta, free, acts);
```
- Card title link? Make name clickable to Google Maps? Already directions link. Fine.

### P1 — needs Iris design / Atlas build (next sprint)

**10. Load speed on 3G**
- Server (Launch): enable gzip + cache headers for `/assets/*` and JSON. Atlas to add `compression` middleware or static gzip.
- Kochi JSON 171 KB: trim to needed fields (already minimal 6 keys); consider splitting by area or paginating server-side. Iris/Atlas.
- Fonts: subset Fraunces/Inter to latin; load Noto Sans Malayalam only on pages with Malayalam (index only). kochi drops Malayalam font.
- Demo iframe in hero: keep `loading="lazy"` but add `fetchpriority="low"`.

**11. Trust & proof**
- Add one line under hero proof: "Built by a Kochi team. Shot by a broadcast video editor. Money goes to your own UPI."
- Add "What happens after you claim" 3-step mini list near contact:
  1. We call within 1 working day.
  2. We visit, shoot the reel, fix your Maps listing.
  3. Your page goes live; table ordering optional later.
- Add founding counter placeholder: "12 of 25 founding spots claimed" (Launch to supply real number).

**12. Malayalam completeness**
- Add Malayalam subtitle to Kochi header? optional.
- Ensure all Malayalam strings are valid UTF-8 (they are). Audit with a native speaker (Joel) before launch.

**13. Accessibility deeper (Access)**
- Full WCAG 2.2 AA audit of both pages: landmarks, heading order, form error messaging, toast aria-live, reduced-motion, target size 24×24, focus not obscured by sticky bars.
- Add `aria-live="polite"` to `#count` (already) and toast container.

### P2 — later

**14. A/B test CTAs** ("Claim my free page" vs "Get my free page") — needs traffic first.
**15. Add real testimonial** after first paying café.
**16. Consider a dedicated `/claim` page** if form conversion < 10%.

## Acceptance criteria (this issue)
- [ ] `docs/launch/ux-review.md` exists with prioritised changes and exact copy/CSS (this file).
- [ ] Engineering implements P0 items in `public/index.html` and `public/kochi.html` after Quality review; no changes to `server.mjs` data/auth.
- [ ] Access (a11y) reviews P0 accessibility items.
- [ ] Iris confirms visual consistency of new buttons/badges.

## Owners
- Doc: Nova (done).
- Design review: Iris (UI/UX) + Muse (brand).
- Build: Atlas → Pixel (frontend) for P0; Launch for gzip/cache.
- Quality review: Probe → Access (a11y) + Lens (code review).
- Cross-team (perf gzip): Launch (DevOps) — escalate via Atlas if blocked.
