# ILA help notes for hotel staff

Short guides for owner login, adding a dish, printing a QR code, kitchen order flow, waiter tablet flow, and what to do when a page fails. Written against the current ILA screens (ILA by Photographicode). Open ILA in a browser; staff pages are under `/dashboard` at your ILA address (for example `http://localhost:4000/dashboard` on the hotel PC).

Roles: **Owner** (full access), **Waiter / cashier** (orders, requests, bills; cannot change prices or settings), **Kitchen** (chef screen only; cannot handle bills or change prices).

## Owner login

- Open `/dashboard`. If you are not signed in you see **Restaurant login** ("Owners and staff sign in here.").
- Enter **Email** and **Password**, then click **Sign in**. Owners and staff use the same screen.
- Your restaurant name, role and email show in the sidebar once you are in. A **Log out** link signs you out.
- Owners can add or remove staff logins under **Staff & account** (**Add staff**: name, email, password 8+ chars, role **Waiter / cashier** or **Kitchen (chef screen)**). The owner sets the initial password when adding the login; staff can change it under **Staff & account** → **Change your password**.
- If you land on `/admin`, your login has no restaurant attached; sign out and use your restaurant owner login, or ask Photographicode support.
- If a red banner says your account is paused, guests cannot open the menu; contact Photographicode support.
- Staff portals work on phones and tablets; keep one login per device, because one browser holds one login at a time.

## Adding an item

(Owner only. On the **Menu** screen, kitchen and waiter logins can only mark dishes sold out.)

- Sign in as owner and open **Menu**.
- A dish needs a category. If none exists, click **+ Category**, type a name (for example "Starters", "Biryani", "Juices") and confirm. Categories can be renamed, reordered, hidden from guests, or deleted; deleting a category with dishes warns you first.
- Click **+ Dish** (top right) or **+ Dish** on a category. A **New dish** dialog opens.
- Fill in: **Dish name** (required), **Description** (optional), **Price (₹)** (required; rupees in half-rupee steps), **Category**, and tick any of **Veg**, **Bestseller**, **Spicy**, **Available now**. Default: available, not veg. GST is added separately at checkout; it is not part of the dish price.
- Optional photo: **Add photo** / **Change**; **Remove** clears it. Photos are shrunk in your browser before upload. No photo shows a letter tile.
- Click **Add dish**. A **Dish added** message shows, and the dish appears in its category. Guests see changes on their phones instantly.
- Later, use **Edit** on a dish (**Edit dish** → **Save changes**), the **Available** switch to mark it sold out / bring it back, drag to reorder or move categories, or **Delete**. Sold-out dishes stay listed for staff but show **Sold out** to guests and cannot be ordered; dishes in hidden categories are not shown to guests.
- Prefer bulk? **Import menu** accepts pasted cells or a CSV with columns like Item / Category / Price / Description / Veg. There is also a **Paper menu** print-out of the live menu. (Both are extra tools; not needed to add one item.)

## Printing a QR code

- Sign in and open **Tables & QR** (**Tables & QR codes**). Each table already shows its QR code image; **Open** opens that table's guest menu.
- Need tables first? (Owner only.) Under **Add tables**: **How many**, **Name prefix** (for example "Table "), **Start number**, then **Add**. Every table gets its own QR code so guests order straight to that table. Rename a table by editing **Table name**; **Delete** warns the printed QR will stop working.
- Click **Print QR cards**. A print window opens listing one card per table (restaurant name, QR, "Scan to see the menu & order", table name). Click **Print** in that window and print on paper. (Allow pop-ups if nothing opens.)
- The QR points to your guest menu for that table (`/m/<restaurant>?t=<table code>`); no app is needed by guests. Reprint QR cards after changing your own domain in **Website**.
- Scan a printed card yourself once to check it opens your menu for that table.

## Kitchen order flow

- Kitchen staff sign in with their kitchen login; it opens straight into the **Kitchen** chef screen. (Owner/waiter can switch to **Kitchen view**.)
- New orders appear live, oldest first, no reload. A sound can play (**Sound on / Sound off**); the tab title flashes when you are on another tab. If ordering is paused, **Taking orders** controls that (owner/waiter only). Kitchen logins see only **Live orders**, **Menu** and **Staff & account**.
- Each ticket shows order number, table, time, dishes with quantity, any guest note, and status. Tickets not actioned for 15+ min are marked late in red. In prepay mode, tickets appear once payment is confirmed.
- Work each ticket in order with one button per step:
  1. **New** → click **Accept** → status becomes **Preparing**.
  2. **Preparing** → click **Mark ready** → status becomes **Ready**.
  3. **Ready** → click **Served** → order leaves the kitchen list (shown to staff as **Served**; guests see **Ready, coming to you** then **Served**).
- Nothing is printed automatically; the screen is the kitchen ticket. The kitchen screen has no cancel or bill buttons; kitchen cannot handle bills, change prices, or change settings. Ask the owner or waiter.
- Sold-out changes staff make on **Menu** reach guests instantly; kitchen can mark a dish sold out too.

## Waiter tablet flow

- Sign in as **Waiter / cashier** on a tablet. Nav: **Live orders**, **Take order**, **Order history**, **Menu**, **Tables & QR**, **Staff & account**.
- Take an order for a guest who will not scan the QR (**Take order**; "For guests who prefer to order through the waiter"):
  1. **1. Table** — tap the table.
  2. **2. Dishes** — pick a category, tap dishes, adjust quantity with − / +; optional **Kitchen note** (for example "Less spicy, no onion").
  3. **3. Order** — check the list; click **Send to kitchen** (needs a table and at least one dish). An **Order #N sent to the kitchen** message shows; the form resets. The order appears on **Kitchen** and **Live orders** instantly.
- Answer guest requests on **Live orders**: a list shows **Waiter**, **Bill** or **Water** with the table; click **Done** when handled. (Guests press **Call waiter**, **Water** or **Ask for bill**.)
- Keep orders moving on **Live orders**: **Accept** / **Mark ready** / **Served**, or **Cancel** (asks **Cancel this order?**; only placed, awaiting payment, or preparing orders can be cancelled). Sold-out: switch a dish off on **Menu**.
- Handle payments: guest-payment notices say **Guest says they paid … by UPI. Check your UPI app.** or **Guest will pay … at the counter / to the waiter.** Click **Received** / **Collected** or **Not received**. Take money yourself with **Cash** / **Card** / **UPI** (asks **Mark the bill paid by X?**). **Clear table** ends the sitting (warns if money is still due). (Waiters cannot see **Sales reports** or **Records & audit**.)

## What to do when a page fails

- Stay calm; nothing here loses work. Check you are online, then **refresh / reload** the page (pull down or reopen the address).
- Read any message shown: on staff screens a red banner at the top; an error message toast; on guest screens a plain message. Do what it says first.
- Unknown or mistyped address: you get a **Not found** page with a **Home** link; go back to `/dashboard` (staff) or rescan the QR (guests).
- Guest menu will not load: **Restaurant not found** → check the address; **This menu is temporarily unavailable** → the restaurant is paused, ask staff; any error → **Please ask a staff member for help.**
- Guest QR problems: **This table link is not valid. Please scan the QR code on your table again.** or **Table not found. Please scan the QR code on your table again.** → rescan the printed QR; if it still fails, ask staff. Without a valid table you can browse but cannot order (**To order, scan the QR code on your table.**).
- Ordering paused: **The kitchen is not taking orders from the app right now. Please call a waiter.** / **The kitchen is not taking orders right now. Please ask a waiter.** / **Ordering from the table is not enabled here. Please ask a waiter.** → call a waiter; staff check **Taking orders**.
- Order did not clearly confirm: before ordering again, open **Your table** (guests) or **Live orders** (staff) to check whether it was sent; do not resend blindly. Cart items that sold out are removed automatically.
- Payment failed: read the message; for UPI tap **I've paid by UPI** after paying; **Could not load payment page. Check your internet.** → check internet; **Nothing left to pay** / **Nothing to pay** → it may already be paid or waiting for staff confirmation; ask staff. Guests see a **Waiting for staff to confirm** notice; staff confirm with **Received** / **Collected**.
- Staff screen: if the **Restaurant login** screen appears, sign in again; if a red banner shows, reload once, then note the exact message; if it says your account is paused, contact Photographicode support. Kitchen screens cannot load bill pages by design.
- Still stuck: note what you were doing, the exact message, and whether reload/rescan fixed it; contact Photographicode support. Nothing to reset for guests; staff data is saved.
