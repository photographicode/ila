# Go-live plan: put ila-menu on a real link

Owner: Atlas (CTO) · Written: 11 Nov 2026 · Reviewed (PHO-48, Launch): 12 Nov 2026 · Status: **plan only — nothing signed up, nothing deployed, nothing bought.** Joel approves first.

## 5-line summary

1. **Pick a small VPS in Mumbai or Bangalore (about â‚¹350â€“450/month).** It is the only option that is cheap, fast in Kerala, and keeps the SQLite database safe.
2. **You can start free today with no domain:** the setup script gives a working `https://<ip>.sslip.io` link with a padlock.
3. **Buy a short `.in` domain (about â‚¹100â€“800 for year 1)** when the first cafÃ© says yes. Example: `ilamenu.in`.
4. **Deploy is one command from your PC** (`deploy\deploy.ps1`). It installs HTTPS, a firewall, auto-restart and nightly backups.
5. **Skip Render / Railway / Fly free tiers** for this app â€” they sleep, lose the database, or are not really free.

---

## What the app needs (why this matters)

- `server.mjs` is **one Node process** with a **SQLite file** (`ila.db`) and a folder of **uploaded photos**. Both must live on a disk that survives restarts. (`deploy/setup.sh` installs Node 24.)
- Live orders to the kitchen use **Server-Sent Events** (a long-open connection). So we need an always-on server, not "serverless" (Vercel/Netlify functions will not work).
- It must not **sleep**. A guest scanning a QR at a table cannot wait 30â€“50 seconds for a cold start.
- It must be close to Kerala. A server in India answers in ~20â€“40 ms; Europe/US is 150â€“250 ms on every tap.

## The options compared

Prices are approximate (knowledge as of mid-2026) and **not live-verified in this review**. **Check the current price on each provider site before you pay** â€” plans/pricing change often. Provider tiers/availability (esp. Oracle Always Free capacity) also vary by account/region.

| Option | Cost | Always on? | Keeps SQLite safe? | India region? | Verdict |
|---|---|---|---|---|---|
| **Small VPS in India** (DigitalOcean Bangalore, AWS Lightsail Mumbai, Hostinger KVM India, Vultr Mumbai/Bangalore) | ~$4â€“6 â‰ˆ **â‚¹350â€“500/mo** | Yes | Yes (normal disk) | Yes | **Recommended** |
| **Oracle Cloud Always Free** (Mumbai/Hyderabad) | â‚¹0 | Yes | Yes | Yes | Good **backup plan**. Needs a card for checks; sign-up often fails; free servers in a busy region can be hard to get; Oracle can stop "idle" free servers. Do not bet the first paying cafÃ© on it. |
| **Fly.io** | No free tier for new accounts; ~$3â€“5/mo with a volume | Yes (if set) | Yes (volume) | Yes (Mumbai `bom`) | Works, but needs a Dockerfile + Fly CLI and a card. More moving parts than a VPS for the same money. |
| **Render** | Free tier | **No** â€” sleeps after 15 min idle | **No** â€” free disk is wiped on every restart/deploy. Disk costs $7+/mo extra on a paid plan | Singapore | **Not suitable** |
| **Railway** | One-time trial credit, then ~$5/mo + usage | Yes | Yes (volume) | Singapore | Works, but not cheaper than a VPS and further away. |
| **Vercel / Netlify** | Free | â€” | No | â€” | Static pages only. Cannot run this server. |

**Decision:** a ~â‚¹400/month India VPS, 1 vCPU / 1 GB RAM / 25 GB disk, **Ubuntu 24.04**. That is enough for 50+ cafÃ©s. First-month cost is less than one â‚¹499 subscription â€” the first paying cafÃ© covers it.

If a â‚¹0 start is a must: try Oracle Always Free (Ampere ARM, Mumbai) once. If the sign-up or server creation fails, do not keep trying â€” go to the VPS.

## HTTPS (padlock)

Already built in. `deploy/setup.sh` installs **Caddy**, which gets free Let's Encrypt certificates and renews them by itself.

- **No domain yet:** the script uses `<ip-with-dashes>.sslip.io` (for example `https://13-200-10-5.sslip.io`). Free, works on every phone, good enough for the first visits.
- **With a domain:** run deploy again with `-Domain`. Caddy gets the new certificate in seconds.
- **CafÃ©'s own domain** (later, for paid cafÃ©s): the cafÃ© points its domain to our server IP and Caddy issues a certificate only if the app confirms the domain belongs to that cafÃ© (`/api/tls-ok`). Nothing extra to set up.

## Domain

Short, easy to say out loud in a cafÃ©, easy to type.

- Ideas to check (I have **not** checked if they are free): `ilamenu.in`, `ila.cafe`, `ilamenu.com`, `menu-ila.in`, `ila.co.in`.
- `.in` is the best value and looks local. First year is often â‚¹99â€“â‚¹500 on offer; renewal is about â‚¹700â€“900/year. `.com` is about â‚¹900â€“1,200/year.
- Avoid `.menu` / `.cafe` / `.restaurant` unless the price is low â€” renewals can be â‚¹2,000â€“4,000/year.
- Where: any well-known registrar (Cloudflare Registrar sells at cost but does not sell `.in`; GoDaddy, Namecheap, Hostinger, BigRock all sell `.in`). **Turn on auto-renew and WHOIS privacy.** Use your own email so the domain is always yours.
- DNS: add **one A record** â€” `@` â†’ server IP â€” and **one A record** `www` â†’ server IP. Nothing else.

## Backups

Already built in: every night at 03:15 the server saves a safe copy of the database and photos to `/var/backups/photographicode/` and keeps 14 days.

That copy is on the **same server**. If the server is deleted, the backups go too. So also:

1. **Turn on the provider's weekly snapshot/backup** (DigitalOcean ~20% extra â‰ˆ â‚¹80/mo; Lightsail snapshots are a few rupees). Recommended once the first cafÃ© pays.
2. **Pull a copy to your PC once a week** (one command). In PowerShell from `F:\Claude\ila-menu` (use `-User ubuntu` on Lightsail/Oracle):
   ``powershell
   powershell -File deploy\pull-backup.ps1 -Ip <IP>
   ``n   (Script: `deploy/pull-backup.ps1` — copies `/var/backups/photographicode` to `%USERPROFILE%\Documents\ila-backups\<YYYY-MM-DD>` via `scp`.) Manual equivalent:
   ```powershell
   scp -i $env:USERPROFILE\.ssh\photographicode_ed25519 -r root@<IP>:/var/backups/photographicode "$env:USERPROFILE\Documents\ila-backups\$(Get-Date -Format yyyy-MM-dd)"
   ```
3. **Test a restore once** before the first paying cafÃ©: copy a `db-YYYY-MM-DD.db` to your PC, rename it `ila.db`, put it in `F:\Claude\ila-menu\data\`, run `node server.mjs`, check the menus are there.

## Step by step for Joel (about 30 minutes)

Do these only after you approve the cost.

**A. One time on your PC â€” make an SSH key** (the deploy script uses it)
```powershell
ssh-keygen -t ed25519 -f $env:USERPROFILE\.ssh\photographicode_ed25519 -N '""'
Get-Content $env:USERPROFILE\.ssh\photographicode_ed25519.pub
```
Copy the line it prints. That is your **public** key. Never share the file without `.pub`.

**B. Create the server** (on the provider's website)
1. Region: **Bangalore** or **Mumbai**.
2. Image: **Ubuntu 24.04 LTS**.
3. Size: smallest with **1 GB RAM** (â‰ˆ $4â€“6/mo).
4. Authentication: **SSH key** â†’ paste the line from step A.
5. Create. Write down the **public IPv4 address** (for example `13.200.10.5`).
   - Lightsail: also open ports 80 and 443 in the instance "Networking" tab. Oracle: add ingress rules for 80 and 443 in the VCN security list.
   - Lightsail/Oracle default user is `ubuntu`, not `root` â†’ add `-User ubuntu` below.

**C. Deploy from your PC** (in `F:\Claude\ila-menu`)
```powershell
powershell -File deploy\deploy.ps1 -Ip 13.200.10.5
```
First run takes 2â€“4 minutes. At the end it prints the link (`https://13-200-10-5.sslip.io`) and the **super-admin login**. Save the login in your password manager, sign in, change the password.

**D. Check it on your phone (mobile data, not Wi-Fi)**
- Open the link â†’ padlock shows â†’ landing page loads.
- Open `/kochi.html` â†’ directory loads.
- Open the demo menu, place a test order, see it arrive on the kitchen screen.

**E. Add the domain (when bought)**
1. At the registrar, add A records `@` and `www` â†’ server IP. Wait 5â€“30 min.
2. Run: `powershell -File deploy\deploy.ps1 -Ip 13.200.10.5 -Domain ilamenu.in`
3. Open `https://ilamenu.in` on your phone. **Print QR codes only after this step** â€” QR codes printed with the sslip.io link would need reprinting.

**F. Updates later**
Same command as step C/E. It uploads the new code and restarts. The database and photos are not touched (they live in `/var/lib/photographicode`, outside the app folder).

## Known gaps / follow-ups (Engineering will handle)

- ~~The deploy script does not yet copy backups off the server.~~ Added `deploy/pull-backup.ps1` (copies `/var/backups/photographicode` to your PC via `scp`) so step 2 above is one command. See Known gaps re: verifying it against your target host/key.
- Before real money flows: set `SUPER_PASSWORD` instead of the random one, and run a short security check of the live link (Shield).
- The service and folders are named `photographicode` on the server. That is fine; guests never see it.

## Cost summary

| Item | Month 1 | Per year |
|---|---|---|
| India VPS (1 GB) | ~â‚¹400 | ~â‚¹4,800 |
| `.in` domain | â‚¹99â€“500 (one time, year 1) | ~â‚¹800 renewal |
| Provider backup (optional, after first sale) | ~â‚¹80 | ~â‚¹1,000 |
| **Total** | **â‰ˆ â‚¹500â€“900** | **â‰ˆ â‚¹5,800â€“6,600** |

Break-even: **two** cafÃ©s at â‚¹299/month.


## PHO-48 review notes (Launch, 12 Nov 2026)

- **Steps A–F vs scripts (static):** `deploy/deploy.ps1` packs `server.mjs seed.mjs package.json package-lock.json public deploy`, uploads to `/tmp/photographicode.tgz`, extracts to `/opt/photographicode`, runs `deploy/setup.sh` as sudo — matches doc. `setup.sh` targets Ubuntu 22.04/24.04 (doc states 24.04; compatible), installs Node 24 if <24, Caddy, ufw (22/80/443), systemd service `photographicode` (PORT=4000, `PUBLIC_URL=https://$DOMAIN`, `DATA_DIR=/var/lib/photographicode`), nightly cron 03:15 to `/var/backups/photographicode` (14-day retention), Caddy on-demand TLS via `GET /api/tls-ok` (endpoint exists in `server.mjs`). **Not executed on a fresh VPS in this run** (no sign-up/deploy/buy per issue); requires real VPS to confirm end-to-end.
- **Users/ports:** Lightsail/Oracle default `ubuntu` noted in doc and deploy supports `-User ubuntu`. Providers may require opening 80/443 in cloud firewall/security list (doc notes Lightsail networking tab + Oracle VCN ingress) in addition to ufw.
- **Prices/availability:** VPS/registrar figures in doc are indicative (mid-2026) and can change; Oracle Always Free availability/sign-up constraints correctly caveated. **Cannot fully confirm current live pricing without external purchase flow** — treat table as estimate, verify on provider sites before paying.
- **Backups/restore:** Server-side nightly backup path and 14-day retention match `setup.sh`. Restore drill in doc (`db-YYYY-MM-DD.db` → `data/ila.db`, run `node server.mjs`) is plausible for local verification given `DATA_DIR` default `./data`; recommend testing on a copy first. `deploy/pull-backup.ps1` added for off-server copy (see Backups).
- **Small fix:** clarified backup pull step to use `deploy/pull-backup.ps1`.


