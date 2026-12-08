# ILA by Photographicode — modules and URLs

One product, one codebase (`F:/Claude/ila-menu`). `server.mjs` serves the live app from `public/` on port 4000; `site/` is the static GitHub Pages build of the marketing pages, directory, field app and demos.

Base URLs: live app = `http://localhost:4000` locally, or the deployed host root (VPS/domain — see `docs/launch/deploy.md`). Static site = `https://photographicode.github.io/ila/`. Route names, slugs and database fields are unchanged.

| Module | URL | What it does | Runs on |
|---|---|---|---|
| Landing / pricing | `/` | Marketing page, pricing, WhatsApp signup | Server + static |
| Kochi directory | `/kochi` | 1,400+ café listing, claim CTA | Server + static (`/kochi/`) |
| Guest QR menu | `/m/<slug>?t=<table>` | Scan, browse, order from the table | Server |
| Hotel website | `/h/<slug>` | Public restaurant page and menu link | Server |
| Guest bill / UPI | `/b/<slug>` | Table bill and payment link | Server |
| Printable paper menu | `/p/<slug>`, `/paper` | A5 QR sheet for the table | Server |
| Owner dashboard | `/dashboard` | Menu, tables, QR, sales, Records & audit | Server |
| Super admin | `/admin` | Onboard restaurants and owner logins | Server |
| Presenter demo | `/demo` | Guided live walkthrough | Server |
| Try the portals | `/try` | Pick guest / waiter / kitchen / owner / admin | Server |
| Field app | `/field` | Visit list, WhatsApp scripts, printable kit | Server + static (`/field/`) |
| Sample café sites | `/demo/<slug>/`, `/demo/<slug>/menu/` | 152 generated demo pages | Static |
| Presentation | `docs/deck/index.html` | 11-slide deck (+ `ila-presentation.pdf`) | Files / docs |
| Docs hub | `docs/index.html` | Live links, logins, deck entry | Files / docs |

Static build: `node scripts/build-static.mjs` regenerates `site/` from `public/`. `npm run check:static` fails if `site/index.html` or `site/kochi/index.html` is older than its source in `public/`.
