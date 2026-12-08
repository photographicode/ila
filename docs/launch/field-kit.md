# PHO-42 · Field Sales Kit — Chottanikkara + Thrippunithura

**Product:** Photographicode — QR menu + table ordering, UPI straight to the owner, 0% commission.
**Positioning (Joel, 11 Nov 2026):** Exposure first. Hook = free page on Google + free QR menu + free 30-second promo reel (shot by Joel, broadcast video editor) + Google Maps listing fix. Paid upgrade = table ordering.
**Offer:** Every café gets 7 days free (no card), then ₹999/month per outlet. The first 10 restaurants keep ₹999 for 12 months.
**Goal:** At least one PAYING café before 31 Dec 2026; recurring revenue before April 2027.
**Rules:** Do not contact any business, post publicly, spend money, or create accounts. Joel does all visits/calls.

**Source data:** `leads/first-visits.csv` — 152 scored first-visit targets (no phone on most; Joel knocks in person). Areas: Chottanikkara 48, Thrippunithura 37, Irumpanam / Seaport Rd 40, Maradu / Kundannoor 27. Joel lives in Chottanikkara, so we start there.

Demo menu for the QR leave-behind: `/m/kayal-kitchen?t=kayal-t3` (live on `PUBLIC_URL`). Printable leave-behind: `docs/launch/leave-behind.html` (A5, print at 100%, replace the QR URL with your live `PUBLIC_URL` before printing).

---

## 1. Six-week visit plan — 152 first-visits, 10 per day

**The rule:** 10 cafés per visit day, max ~15 minutes inside each. Cluster by area so Joel isn't crisscrossing Kochi. Never walk in during a rush — if it's busy, leave the A5 leave-behind and book a 10-minute slot. Chottanikkara first (Joel lives there), then Thrippunithura, Irumpanam, Maradu.

**When owners are free (Kerala café rhythm):**
- **10:00–11:30 am** — between breakfast and lunch prep. Best for tiffin houses, bakeries, tea shops.
- **2:30–4:30 pm** — the sweet spot, between lunch and the evening tea rush. Best window for almost every café/restaurant.
- **8:30–9:30 pm** — after the dinner rush. For hotels and dinner-focused restaurants only.
- **Avoid:** lunch 12:30–2:30 pm, dinner rush 7:00–10:00 pm, evening tea 6:30–8:30 pm for cafés.

**Schedule (16 visit days cover all 152; weeks 5–6 are follow-up + close).**

| Week | Dates | Visit days | Area | Cafés | Cumulative |
|------|-------|-----------|------|-------|------------|
| 1 | Wed 11 – Fri 13 Nov | V1–V3 | Chottanikkara | 10 / 10 / 10 | 30 |
| 2 | Mon 16 – Fri 20 Nov | V4–V8 | Chottanikkara 18, Thrippunithura 30 | 10 / 8 / 10 / 10 / 10 | 78 |
| 3 | Mon 23 – Fri 27 Nov | V9–V13 | Thrippunithura 7, Irumpanam 40 | 7 / 10 / 10 / 10 / 10 | 125 |
| 4 | Mon 30 Nov – Wed 2 Dec | V14–V16 | Maradu 27 | 10 / 10 / 7 | 152 |
| 5 | Mon 7 – Fri 11 Dec | — | Follow-ups + reel shoots + demos | — | — |
| 6 | Mon 14 – Thu 31 Dec | — | Follow-ups + close first paid by 31 Dec | — | — |

**Area visit order within a day:** sort each day's 10 cafés by maps coordinates so the route is one continuous loop (no backtracking). Start each day at the furthest café from home and work back toward Chottanikkara.

**Non-visit days:** shoot and edit the free reels (Joel), follow up on interested owners by phone/WhatsApp, prep demos, update the lead log (`leads/first-visits.csv` status column: `new → visited → interested → demo → closed`).

---

## 2. 30-second opening script — English + Malayalam

Lead with **free page + free reel**, not software. Mention table ordering (₹999) only near the end, as the "when you're ready" upgrade.

### English (~30 seconds)

> "Namaskaram — I'm Joel from Photographicode, a Kochi QR-menu team. Two things, both free: I'll get your café a page on Google so people searching 'cafe near me' find you, and I'll shoot a free 30-second promo reel of your best dish — yours to post on Instagram and WhatsApp. No setup fee, no commission. When you're ready, table ordering is ₹999/month. Can I show you the demo on your phone?"

### Malayalam (with Manglish reading guide)

> നമസ്കാരം. ഞാൻ കോച്ചിയിൽ നിന്നുള്ള ഫോട്ടോഗ്രാഫികോഡിൽ നിന്നാണ് വന്നത്. നിങ്ങളുടെ കഫേയ്ക്ക് ഗൂഗിളിൽ ഒരു പേജും, നിങ്ങളുടെ മികച്ച വിഭവത്തിന്റെ 30 സെക്കൻഡ് പ്രമോ റീലിയും — ഇൻസ്റ്റാഗ്രാമിലും വാട്സ്ആപ്പിലും പങ്കിടാം. ഏത് ചെലവുമില്ല, കമ്മിഷൻ ഇല്ല. മേശയിൽ ഓർഡറിന് ₹999/മാസം. നിങ്ങളുടെ ഫോണിൽ ഡെമോ കാണാംോ?
> 
> Namaskaram. Njaan Photographicode-il ninnu, Kochi-yil ninnulla QR menu team. Ningalude cafe-aykku Google-il oru page, ningalude mikacha vibhavathinte 30-second promo reel — Instagram-ilum WhatsApp-ilum pankidalam. Ethu chelavum illa, commission illa. Table order-in ₹999/masam. Ningalude phone-il demo kaanaamo?

**Note:** Joel should run the Malayalam past a Malayalam-speaking friend before the first visit and adjust phrasing — the Manglish guide is so he can read it off the phone.

---

## 3. Top 15 objections from small Kerala café owners — with honest answers

| # | Objection | Honest answer |
|---|-----------|---------------|
| 1 | "My customers are old, they won't scan a QR." | Waiters can still take orders the normal way. QR is an extra lane, not a replacement. Many keep one printed menu per table. The free Google page and reel still bring new (younger) customers. |
| 2 | "We don't have Wi-Fi / internet is bad here." | Guests use their own mobile data for the menu. Your staff can always take orders by hand if the net goes down. |
| 3 | "The Petpooja/DotPe guy already came." | We don't ask you to switch today. The page + reel are free with no contract. If you're locked in, show us your invoice — we cover free months until it ends (up to 6). |
| 4 | "I don't want another monthly bill." | The page, reel and Maps fix are free forever. Table ordering is ₹999/month only when you're ready — about ₹33 a day. 7 days free, no card. |
| 5 | "It's just a QR code; I can print one myself." | A QR code alone doesn't bring customers. We give you the Google page, the reel, the Maps fix, the menu typed in by our team, and QR cards — all free setup. |
| 6 | "My menu changes every day; too much work." | You change prices and mark sold-out from your phone in seconds. Or WhatsApp us a photo and we type it in — usually live in 1–2 days. |
| 7 | "Older guests won't use phones; waiters do it fine." | Exactly — waiters keep doing it. QR ordering is for guests who want it. You keep full control; nothing replaces your staff. |
| 8 | "What if the internet goes down during lunch?" | Guests use their own data; staff take orders by hand as usual. Nothing breaks, nothing is lost. |
| 9 | "I don't want customers paying online; I want cash." | UPI goes straight to your own account, or cash at the counter — you choose. We never hold your money. |
| 10 | "I already have a Google Maps listing / Facebook page." | Great — we'll fix it: hours, phone, photos, menu link, so "cafe near me" searchers actually see you. Plus the free reel. |
| 11 | "Who will type my menu? I don't have time." | We do. Send a photo of your current menu on WhatsApp; we type it, add your logo and colours, deliver QR cards. Usually live in 1–2 days. |
| 12 | "Is it safe? Where does the money go?" | Straight to your own UPI ID or your own Razorpay account. Photographicode never holds your money and takes no commission. |
| 13 | "Not interested / not now / call later." | Fair — no pressure. When's a better time? I'll leave the leave-behind and check back in two weeks. |
| 14 | "My brother/friend does my tech." | No problem — send them the demo link. The page and reel are free either way; no obligation. |
| 15 | "What's the catch? Why is it free?" | No catch. We want our first paying café before 31 Dec. The page, video and Maps fix stay free; we only earn if you choose table ordering at ₹999/month. |

---

## 4. One-page leave-behind (printable A5) with QR to demo menu

**File:** `docs/launch/leave-behind.html` — A5 (`@page size: A5`), print at 100% no scaling, single sheet.

Contains: brand + "free Google page + free 30-second reel" hook, the four free benefits, the price (₹999/month per outlet, 7 days free, no card), a big QR code linking to the demo menu (`/m/kayal-kitchen?t=kayal-t3`), WhatsApp CTA, and fine print (no commission, UPI to owner, first 10 restaurants on the launch price).

**Before printing:** replace the QR URL in `leave-behind.html` with your live `PUBLIC_URL` (e.g. the cloudflared tunnel domain), then print to PDF/A5 and cut to size. Carry a stack in every visit.

---

## 5. How to close the first paid customer by 31 Dec

**The ask, in order:**
1. **Visit 1:** Deliver free page + free reel pitch, leave the A5, get phone/WhatsApp number, book a 10-minute demo on *their* menu.
2. **Demo (within 3 days):** Show the demo menu on their phone, their dishes, their colours, UPI to their account. Ask: "Would this help on a busy Sunday lunch?" Get a yes/no.
3. **Trial:** Offer to set up the free page + reel + QR cards at no cost. No card, no contract.
4. **Close table ordering:** Once they see value (demo gone well, they say it'd help), mention ₹999 — but only *after* the free value is delivered and they've said the demo would help.

**When to mention ₹999:** At the end of the demo, after showing the live menu on their phone. Say: "The page, reel and QR cards are free. Table ordering — the part that lets guests order and pay from the table — is ₹999/month. 7 days free, no card. The first 10 restaurants keep ₹999 for 12 months. Want to claim a launch-price spot?" If they hesitate, keep them on the free tier and follow up in two weeks — don't lose the relationship over price.

**Closing tactics:**
- Launch-price scarcity: "The first 10 restaurants keep ₹999 for 12 months — we have [X] spots left." Update the count honestly as cafés sign up.
- One-day switch: "We type your menu in 2 minutes from a WhatsApp photo, use tablets/phones you already have, no new hardware."
- Local support: "Kochi team, Malayalam & English, WhatsApp reply within an hour, visit within a day."
- Decision by 31 Dec: aim to have the first paying café onboarded by 24 Dec so setup is live before year-end.

**Owner priority:** PHO-41 (first paying café by 31 Dec) is critical. This kit exists to serve that goal — every script, objection answer and visit slot is aimed at getting one café to pay ₹999 by 31 December 2026.
