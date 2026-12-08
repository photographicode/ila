# PHO-46 · Pricing & unit economics — path to ₹50k/month

> **Superseded on 8 Dec 2026 by V1 pricing.** One plan: ILA Restaurant, ₹999/month per outlet, 7-day free trial with no card, no commission, cancel any time. The first 10 customers keep ₹999 for 12 months. No GST is charged. Older prices below (₹299, ₹499, annual plans, pay-after-orders) are kept only as history; do not quote them. See `docs/v1/README.md`.

**Product:** Photographicode — QR menu + table ordering, UPI straight to the owner, 0% commission.
**By:** Ledger (Finance) · For: Joel / Photographicode launch · Date: 12 Nov 2026
**Status:** plan only — nothing sold, nothing priced live, nothing bought. Joel approves before any price is shown to a café.

---

## 5-line summary

1. **Price:** founding offer — first 25 cafés get month 1 free, then **₹299/month for life** (normal price **₹499/month**). Prices exclude 18% GST.
2. **Costs:** near zero — ~₹400/month India VPS, ~₹800/year .in domain, WhatsApp/SMS within free tier (most leads have no phone anyway), Joel's time is sweat equity (₹0 cash).
3. **Break-even:** ~2 paying cafés at ₹299 cover monthly hosting.
4. **₹50k/month needs ~100–170 paying cafés** depending on tier mix — the 152-café first-visits list alone gets there only at/near ₹499 (₹75,848); at ₹299 it yields ₹45,448, short by ~15 cafés.
5. **Honest take:** ₹50k/month is reachable but slow — conversion is unproven, so treat ₹50k as a 2027 target; the immediate goal is one paying café by 31 Dec 2026.

---

## 1. The offer (as published on public/index.html)

| Tier | Price | Who | Terms |
|------|-------|-----|-------|
| Founding | Month 1 free, then ₹299/month for life | First 25 cafés only | First month free; price locked for life; cannot be raised later |
| Standard | ₹499/month | Everyone else | ~₹17/day; cancel anytime; no contract |

- Free forever (no charge): Google page, promo reel, Google Maps fix, listing in Discover Kochi (1,470 places), QR menu.
- Paid: table ordering (guests order + pay by UPI from the table).
- Printed QR stands at cost (~₹60 each) — passed through, no markup.
- Prices exclude 18% GST (customer pays ₹353 / ₹589 incl. GST); we collect and remit GST.

Why ₹299 founding: matches the leave-behind and landing page; low enough that "2 extra plates a month pays for it" (the pitch on index.html). Why ₹499 standard: still under one cup of tea per table per day; keeps a wide margin over our ~₹400/month hosting cost.

---

## 2. Costs (aim: near zero)

| Item | Month 1 | Per year | Notes |
|------|---------|----------|-------|
| India VPS (1 vCPU / 1 GB / 25 GB, Bangalore or Mumbai) | ~₹400 | ~₹4,800 | Only real monthly cost; one VPS serves 50+ cafés |
| `.in` domain | ₹99–500 (year 1) | ~₹800 renewal | Buy only after first café says yes; sslip.io is free until then |
| Provider backup / snapshot (optional, after first sale) | ~₹80 | ~₹1,000 | Recommended once revenue starts |
| WhatsApp Business API | ₹0 | ₹0 | First ~1,000 service conversations/month free; café order volume is far below that |
| SMS | ₹0 | ₹0 | Not used — 1,370 of 1,555 leads have no phone listed; Joel visits in person |
| Joel's time | ₹0 (sweat equity) | ₹0 | Founder time; no cash cost |
| **Total cash out** | **~₹500–900** | **~₹5,800–6,600** | Well under one ₹499 subscription |

Sources: deploy.md (go-live plan), leads/summary.txt (no-phone count). All provider figures are indicative mid-2026 estimates — verify on provider sites before paying (per deploy.md). Nothing is signed up or bought yet.

---

## 3. Break-even

Monthly run cost ≈ ₹400–900 (VPS + domain amortized + optional backup).

- **2 cafés at ₹299 = ₹598/month** → covers hosting. Break-even is reached with the first two paying cafés.
- Every café after that is near-pure margin (our marginal cost per café is ~₹0).

So the business is profitable from café #2. The risk isn't unit economics — it's **getting cafés to sign up at all**.

---

## 4. Customers needed for ₹50k/month

| Scenario | Price | Cafés needed | Revenue |
|----------|-------|--------------|---------|
| All founding tier | ₹299 | **168** | ₹50,232 |
| All standard tier | ₹499 | **101** | ₹50,399 |
| Blended (realistic mix) | ~₹380 | **~130** | ~₹50,000 |

Where the 152-café first-visits list lands:

- All 152 at ₹299 = ₹45,448 → **short ₹4,552** (~15 more cafés at ₹299)
- All 152 at ₹499 = ₹75,848 → **exceeds ₹50k**
- Month 1: 25 founding (month 1 free = ₹0) + 76 standard at ₹499 = ₹37,924 → **short ₹12,076** (~24 more standard cafés)
- From month 2 (founding cafés start paying): 25 × ₹299 + 76 × ₹499 = ₹45,399 → still **short ₹4,601** (~15 more cafés at ₹299)

**Honest read:** the first-visits list is almost exactly the right size, but only reaches ₹50k/month if most cafés pay the standard ₹499. If most take the founding ₹299, we need the full 152 plus ~15 more from the broader 1,400+ no-website list (leads/leads.csv). The founding tier's "month 1 free" also means **zero revenue from the first 25 cafés in month 1**.

**How fast:** unknown. Joel visits 10 cafés/day (~200/month capacity), but the close rate to paid is unproven. At a 10% paid close rate (~20 paid cafés/month) it would take roughly 6–8 months to reach ~130 paying cafés; at 5% (~10/month), over a year. So ₹50k/month is a **2027 target**, not a Dec 2026 one. The firm near-term goal stays: **one paying café before 31 Dec 2026**, recurring revenue before April 2027.

---

## 5. Churn risks

| Risk | Why it happens | Mitigation |
|------|----------------|------------|
| Café stops seeing orders | Guests don't scan; owner questions ₹299 | Show order stats/sales reports; keep QR cards visible; free tier stays free so nothing is lost |
| Seasonal / small café shuts down | Kochi monsoon, low footfall, owner exits | No contract, cancel anytime — low pressure keeps goodwill; easy to win back later |
| Founding price locked for life | Can't raise ₹299 later | Only 25 founding spots; after that, ₹499 standard — cap exposure to low ARPU |
| Month-1-free delays cash | First 25 pay nothing month 1 | Treat founding cafés as marketing; expect revenue from café #26 onward |
| Aggregator habit (Swiggy/Zomato 25–35%) | Regulars keep using apps | Position as "keep the rupee" for repeat customers; savings calculator shows what's kept |
| Internet outage | Ordering needs guest data | Guests use own data; waiters fall back to paper — nothing breaks |

---

## 6. Annual plan offer (cash-flow + lock-in)

**Founding tier (₹299/month):** ₹2,999/year upfront (~2 months free vs ₹3,588). Locks the ₹299-for-life price.
**Standard tier (₹499/month):** ₹4,999/year upfront (~2 months free vs ₹5,988).

Why offer it: ₹3–5k upfront per café funds the VPS for months, reduces churn (a year committed), and gives Joel cash to cover domain/backup. Only recommend once a café has used the free page for a month and seen value — don't annualize on visit 1.

---

## 7. "Pay after first 100 orders" alternative

**How it works:** Café uses table ordering free until they process their first 100 orders; then ₹299/month (founding) or ₹499/month (standard) starts. No card, no contract upfront.

**The idea:** Remove the owner's risk entirely — they pay only once the tool has proven itself with real orders. Strong close for hesitant owners ("you don't pay until it's working").

**Our risk (be honest):** We do setup, menu typing, reel, and hosting for free, and earn nothing if the café never hits 100 orders. A café with 2 tables and 3 guests/day may never reach 100 orders in months.

**Guardrails if we offer it:**
- Cap the free window: first 100 orders **or 60 days**, whichever comes first — then subscription starts regardless.
- Limit to cafés Joel visits in person (Chottanikkara/Thrippunithura/Irumpanam/Maradu) so he can confirm real footfall first.
- Count orders from our dashboard (not self-reported) before billing starts.
- Offer only after the founding 25 spots fill, so it doesn't cannibalize paying founding cafés.

---

## 8. Bottom line

- Unit economics work from café #2 (₹299 covers ~half of ~₹600/month hosting; café #2 covers the rest).
- ₹50k/month needs ~100–170 paying cafés — within reach of the lead list, but only if enough pay standard ₹499 and conversion holds.
- It will be slow. First paying café by 31 Dec 2026 is the right goal; ₹50k/month is a 2027 target.
- Nothing is sold, priced live, or spent yet — Joel approves any price shown to a café and any spend.

---

*Plain, friendly language. 5-line summary at top. No business contact, no public posting, no spend — Joel approves everything.*
