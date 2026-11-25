# Brief: make ila a complete working model on localhost

Project: ila — QR menu + table ordering for Kerala restaurants ("hotels"). Node 22, no framework.
Server: `server.mjs` (port 4000, SQLite at data/ila.db). Pages in `public/`. Tests: `npm test` (node --test test/).
Baseline is git commit 1 — keep diffs small and reviewable. Do NOT touch `data/`, `deploy/`, `.pages/`, `leads/`.

## Goal
Every role can complete its real job end to end in a browser at http://localhost:4000 with no dead ends:
1. Guest: scan QR (`/m/:slug?t=<table>`) -> browse menu -> add to cart -> place order -> see order status update live -> request bill / pay by UPI link.
2. Kitchen: sees new orders appear without reload, moves them new -> cooking -> ready -> served.
3. Waiter (tablet): places an order for a table, calls/clears "call waiter" requests.
4. Owner (`/dashboard`): edits menu items (name, price, veg flag, photo, available toggle), manages tables + prints QR codes, sees today's sales, closes a bill, exports CSV.
5. Super admin (`/admin`): onboards a new restaurant and its owner login.

## Work
1. Walk each flow above by reading the code paths in server.mjs + public/assets/*.js. List every broken link, 404, missing handler, or flow that stops (e.g. `/field` and `/paper` 404 although public/field.html and public/paper.html exist — route them or remove links to them).
2. Fix each one with the smallest change in the existing style. No new dependencies. No new frameworks.
3. Add one `node --test` test per flow you fixed in `test/` (follow test/flow.test.mjs style).
4. `npm test` must pass.

## Quality bar (not AI slop)
- No placeholder text, lorem ipsum, fake testimonials, fake numbers or emoji decoration.
- No new gradients, glow, or generic "SaaS hero" sections. Keep the current visual style.
- Every button does something real. Errors show a clear plain message.
- Mobile first: guest menu must work at 375px wide.

## Report
End with: list of fixes (file:line), list of new tests, `npm test` output summary, anything you could not fix.
