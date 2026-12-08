// Restaurant dashboard: live orders, menu editor, tables & QR, look, website, payments, reports, staff.
import { $, $$, esc, money, api, toast, safely, ago, clock, THEMES, FONTS, themeOf, uploadImage, parseTable } from './ui.js';

const root = $('#root');
let ME, HOTEL, view = location.hash.slice(1) || 'live';
let es = null, sound = localStorage.getItem('ila:sound') === '1', liveData = null, liveMode = localStorage.getItem('ila:livemode') || 'tables';

const NAV = [
  ['live', '', 'Live orders'], ['take', '', 'Take order'], ['history', '', 'Order history'], ['menu', '', 'Menu'], ['tables', '', 'Tables & QR'],
  ['look', '', 'Appearance', 1], ['website', '', 'Website', 1], ['payments', '', 'Payments & settings', 1],
  ['reports', '', 'Sales reports', 1], ['records', '', 'Records & audit', 1], ['account', '', 'Staff & account'],
];
const isOwner = () => ME.user.role === 'owner';
const isChef = () => ME.user.role === 'kitchen';
const allowed = n => isOwner() || (!n[3] && (!isChef() || ['live', 'menu', 'account'].includes(n[0])));
const ROLE = { owner: 'Owner', staff: 'Waiter / cashier', kitchen: 'Kitchen' };
const day = ms => new Date(+ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const planLine = b => !b ? '' : b.state === 'trial' ? `free trial, ${b.days_left} day${b.days_left === 1 ? '' : 's'} left` : b.state === 'paid' ? `paid until ${day(b.until)}${b.cancelling ? ' (cancelled)' : ''}`
  : b.state === 'expired' ? 'trial ended: ordering paused until you subscribe' : 'billed by arrangement';

// ---------- boot / login ----------
async function boot() {
  try { ME = await api('/api/me'); } catch { return loginView(); }
  if (!ME.user) return loginView();
  if (ME.needs_onboarding) { location.href = '/onboarding'; return; } // verified owner without a restaurant yet
  if (!ME.hotel) { location.href = '/admin'; return; }
  shell(); go(view); connect();
}
function loginView() {
  root.innerHTML = `<div class="login"><form id="lf">
    <a class="brandmark" href="/"><i>P</i> Photographicode</a>
    <h1>Restaurant login</h1><p class="muted small" style="margin:0">Owners and staff sign in here.</p>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary block">Sign in</button>
    <p class="muted small" style="margin:0">Demo (<span class="code">kayal1234</span>): Owner <span class="code">demo@kayal.in</span> · Waiter <span class="code">ravi@kayal.in</span> · Chef <span class="code">chef@kayal.in</span></p>
  </form></div>`;
  $('#lf').onsubmit = safely(async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    await api('/api/login', { body: { email: f.get('email'), password: f.get('password') } });
    boot();
  });
}
function shell() {
  const h = ME.hotel;
  root.innerHTML = `<div class="shell"><aside class="side">
      <a class="brandmark" href="/"><i>P</i> Photographicode</a>
      <div class="hname"><strong>${esc(h.name)}</strong>${esc(ROLE[ME.user.role] || ME.user.role)} · ${esc(ME.user.email)}</div>
      ${NAV.filter(allowed).map(([k, ic, label]) => `<a class="nav" href="#${k}" data-nav="${k}">${ic ? `<span aria-hidden="true">${ic}</span>` : ''}${label}${k === 'live' ? '<span class="count" id="liveCount" hidden></span>' : ''}</a>`).join('')}
      <div class="bottom">
        <a class="nav" href="${esc(h.menuUrl)}" target="_blank" rel="noopener">Open guest menu</a>
        <a class="nav" href="${esc(h.url)}" target="_blank" rel="noopener">Open website</a>
        ${isOwner() ? '<a class="nav" href="/billing">Billing</a><a class="nav" href="/onboarding?step=3">Print table QR sheet</a>' : ''}
        <a class="nav" href="#" id="logout"><span aria-hidden="true">↩</span>Log out</a>
      </div></aside><main class="main" id="main"></main></div>`;
  $('#logout').onclick = safely(async e => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); location.reload(); });
}
window.addEventListener('hashchange', () => go(location.hash.slice(1)));
function go(v) {
  if (!NAV.some(n => n[0] === v && allowed(n))) v = 'live';
  view = v;
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === v));
  const main = $('#main');
  main.innerHTML = '<p class="muted">Loading…</p>';
  const bill = ME.hotel.billing || {};
  const banner = bill.state === 'expired' ? `<div class="banner red">${esc(bill.reminder?.text || 'Your free trial has ended.')} <a href="/billing">Subscribe</a></div>`
    : bill.state === 'trial' ? `<div class="banner${bill.reminder?.level === 'urgent' ? ' red' : ''}">${bill.reminder ? esc(bill.reminder.text) : `Free trial, ${bill.days_left} day${bill.days_left === 1 ? '' : 's'} left. Everything is unlocked.`} <a href="/billing">Billing</a></div>`
    : bill.state === 'paid' && bill.reminder ? `<div class="banner red">${esc(bill.reminder.text)} <a href="/billing">Billing</a></div>`
    : ME.hotel.status === 'trial' ? `<div class="banner">Free trial${ME.hotel.paid_until ? ` until ${new Date(ME.hotel.paid_until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}. Everything is unlocked.</div>`
    : ME.hotel.status === 'suspended' ? '<div class="banner red">Your account is paused, so guests cannot open the menu. Please contact Photographicode support.</div>' : '';
  VIEWS[v](main).then(() => banner && main.insertAdjacentHTML('afterbegin', banner)).catch(e => { main.innerHTML = `<div class="banner red">${esc(e.message)}</div>`; });
}
const dlg = $('#dlg');
const openDlg = (title, html) => { $('#dlgBody').innerHTML = `<div class="dlg-head"><h2>${title}</h2><button class="btn ghost sm" data-x aria-label="Close">Close</button></div>${html}`; dlg.showModal(); };
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });

// ---------- realtime ----------
function connect() {
  es?.close();
  es = new EventSource('/api/events');
  es.onmessage = e => {
    const { type } = JSON.parse(e.data);
    if (['order', 'request', 'payment'].includes(type)) alertNew(type);
    if (view === 'live') renderLive();
    else refreshCount();
  };
}
let audio;
function beep() {
  if (!sound) return;
  audio ||= new AudioContext();
  [0, .18].forEach(t => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(.25, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + t + .15);
    o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .16);
  });
}
let flash;
function alertNew(type) {
  beep();
  if (document.hidden) {
    clearInterval(flash); let on = false; const base = document.title;
    flash = setInterval(() => { document.title = (on = !on) ? `New ${type}!` : base; }, 900);
    document.addEventListener('visibilitychange', () => { clearInterval(flash); document.title = base; }, { once: true });
  }
}
async function refreshCount() {
  const d = await api('/api/live').catch(() => null);
  if (d) setCount(d);
}
function setCount(d) {
  const n = d.tabs.reduce((s, t) => s + t.orders.filter(o => o.status === 'placed').length, 0) + d.requests.length + d.tabs.reduce((s, t) => s + t.payments.filter(p => p.status === 'claimed').length, 0);
  const c = $('#liveCount'); if (c) { c.hidden = !n; c.textContent = n; }
}

// ---------- views ----------
const VIEWS = {};
const top = (title, right = '') => `<div class="top"><h1>${title}</h1>${right}</div>`;
const STATUS = { awaiting_payment: ['Awaiting payment', 'amber'], placed: ['New', 'blue'], accepted: ['Preparing', 'amber'], ready: ['Ready', 'green'], served: ['Served', 'grey'], cancelled: ['Cancelled', 'red'] };
const NEXT = { placed: ['accepted', 'Accept'], accepted: ['ready', 'Mark ready'], ready: ['served', 'Served'] };

VIEWS.live = async main => {
  if (isChef()) liveMode = 'kitchen';
  main.innerHTML = top(isChef() ? 'Kitchen' : 'Live orders', `
    <label class="check" ${isChef() ? 'hidden' : ''}><span class="switch"><input type="checkbox" id="accepting"><span></span></span> Taking orders</label>
    <button class="btn sm" id="soundBtn">${sound ? 'Sound on' : 'Sound off'}</button>
    <button class="btn sm" id="modeBtn" ${isChef() ? 'hidden' : ''}>${liveMode === 'tables' ? 'Kitchen view' : 'Table view'}</button>`) + '<div id="live"></div>';
  $('#soundBtn').onclick = e => { sound = !sound; localStorage.setItem('ila:sound', sound ? '1' : '0'); e.target.textContent = sound ? 'Sound on' : 'Sound off'; beep(); };
  $('#modeBtn').onclick = () => { liveMode = liveMode === 'tables' ? 'kitchen' : 'tables'; localStorage.setItem('ila:livemode', liveMode); go('live'); };
  $('#accepting').onchange = safely(async e => { await api('/api/hotel/accepting', { method: 'PUT', body: { accepting: e.target.checked } }); toast(e.target.checked ? 'Guests can order again' : 'Ordering paused for guests'); });
  await renderLive();
};
async function renderLive() {
  const d = liveData = await api('/api/live');
  setCount(d);
  const box = $('#live'); if (!box) return;
  $('#accepting').checked = d.accepting;
  const reqs = d.requests.length ? `<div class="reqs">${d.requests.map(r => `<div class="req">${{ waiter: 'Waiter', bill: 'Bill', water: 'Water' }[r.kind] || r.kind} · ${esc(r.table)} <span class="muted small">${ago(r.created_at)}</span>
      <button class="btn sm" data-req="${r.id}">Done</button></div>`).join('')}</div>` : '';
  if (liveMode === 'kitchen') {
    const tickets = d.tabs.flatMap(t => t.orders.filter(o => ['placed', 'accepted', 'ready'].includes(o.status)).map(o => ({ ...o, table: t.table }))).sort((a, b) => a.id - b.id);
    box.innerHTML = (isChef() ? '' : reqs) + (tickets.length ? `<div class="kitchen">${tickets.map(o => `<div class="ticket${Date.now() - new Date(o.created_at.replace(' ', 'T') + 'Z') > 15 * 6e4 ? ' late' : ''}">
      <h3><span>#${o.no} · ${esc(o.table)}</span><span class="badge ${STATUS[o.status][1]}">${STATUS[o.status][0]}</span></h3>
      <span class="muted small">${clock(o.created_at)} · ${ago(o.created_at)}</span>
      <ul style="margin:0;padding-left:18px">${o.lines.map(l => `<li><strong>${l.qty} ×</strong> ${esc(l.name)}</li>`).join('')}</ul>
      ${o.note ? `<div class="ord"><span class="note">Note: ${esc(o.note)}</span></div>` : ''}
      <button class="btn primary" data-status="${o.id}" data-to="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button></div>`).join('')}</div>`
      : '<p class="empty">No dishes to cook right now.</p>');
    return;
  }
  box.innerHTML = reqs + (d.tabs.length ? `<div class="tabs">${d.tabs.map(tabCard).join('')}</div>`
    : `<p class="empty">No guests ordering right now.<br>New orders appear here instantly${sound ? ' with a sound' : ''}.</p>`);
}
function tabCard(t) {
  const claimed = t.payments.filter(p => p.status === 'claimed');
  const unpaid = t.total - t.paid;
  return `<div class="tcard"><header><h3>${esc(t.table)}</h3><span class="muted small grow">since ${clock(t.opened_at)}</span>
      <strong>${money(t.total)}</strong>${t.total && !unpaid ? '<span class="badge green">Paid</span>' : ''}</header>
    <div class="body">
      ${t.orders.slice().reverse().map(o => `<div class="ord ${o.status}">
        <div class="row"><strong>#${o.no}</strong><span class="muted small">${clock(o.created_at)}</span><span class="badge ${STATUS[o.status][1]}">${STATUS[o.status][0]}</span>
          ${o.paid ? '<span class="badge green">Paid</span>' : ''}<span class="grow"></span><strong>${money(o.total)}</strong></div>
        <ul>${o.lines.map(l => `<li>${l.qty} × ${esc(l.name)}</li>`).join('')}</ul>
        ${o.note ? `<span class="note">Note: ${esc(o.note)}</span>` : ''}
        <div class="row">${NEXT[o.status] ? `<button class="btn sm primary" data-status="${o.id}" data-to="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button>` : ''}
          ${o.status === 'awaiting_payment' ? '<span class="muted small">Guest has not paid yet</span>' : ''}
          ${['placed', 'awaiting_payment', 'accepted'].includes(o.status) ? `<button class="btn sm ghost danger" data-status="${o.id}" data-to="cancelled">Cancel</button>` : ''}</div>
      </div>`).join('')}
      ${claimed.map(p => `<div class="pay"><span>${p.method === 'upi' ? 'Guest says they paid <strong>' + money(p.amount) + '</strong> by UPI. Check your UPI app.' : 'Guest will pay <strong>' + money(p.amount) + '</strong> at the counter / to the waiter.'}</span>
        <div class="row"><button class="btn sm primary" data-pay="${p.id}" data-act="confirm">${p.method === 'upi' ? 'Received' : 'Collected'}</button><button class="btn sm" data-pay="${p.id}" data-act="reject">Not received</button></div></div>`).join('')}
    </div>
    <footer>${unpaid > 0 ? `<span class="small muted">Due ${money(unpaid)}:</span>
      <button class="btn sm" data-settle="${t.id}" data-m="cash">Cash</button><button class="btn sm" data-settle="${t.id}" data-m="card">Card</button><button class="btn sm" data-settle="${t.id}" data-m="upi">UPI</button>` : ''}
      <span class="grow"></span><button class="btn sm ghost" data-closetab="${t.id}" data-unpaid="${unpaid}">Clear table</button></footer></div>`;
}
document.addEventListener('click', safely(async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.status) {
    if (d.to === 'cancelled' && !confirm('Cancel this order?')) return;
    await api(`/api/orders/${d.status}`, { method: 'PUT', body: { status: d.to } });
  } else if (d.req) await api(`/api/requests/${d.req}`, { method: 'PUT', body: {} });
  else if (d.pay) await api(`/api/payments/${d.pay}`, { method: 'PUT', body: { action: d.act } });
  else if (d.settle) { if (!confirm(`Mark the bill paid by ${d.m.toUpperCase()}?`)) return; await api(`/api/tabs/${d.settle}/settle`, { body: { method: d.m } }); toast('Bill settled'); }
  else if (d.closetab) { if (!confirm(+d.unpaid > 0 ? `This table still owes ${money(+d.unpaid)}. Clear it anyway?` : 'Clear this table for the next guests?')) return; await api(`/api/tabs/${d.closetab}/close`, { body: {} }); }
  else return;
  if (view === 'live') renderLive();
}));

// Waiter tablet: take an order at the table for guests who don't scan the QR.
VIEWS.take = async main => {
  const [tables, menu] = await Promise.all([api('/api/tables'), api('/api/menu')]);
  const cats = menu.filter(c => c.visible).map(c => ({ ...c, items: c.items.filter(i => i.available) })).filter(c => c.items.length);
  let table = null, cart = {}, cat = cats[0]?.id;
  const item = id => cats.flatMap(c => c.items).find(i => i.id === +id);
  const draw = () => {
    const lines = Object.entries(cart).map(([id, n]) => ({ i: item(id), n }));
    const sub = lines.reduce((s, l) => s + l.i.price * l.n, 0);
    main.innerHTML = top('Take order', '<span class="muted small">For guests who prefer to order through the waiter</span>') + `
      <div class="card"><h2>1. Table</h2><div class="row">${tables.map(t => `<button class="btn ${table === t.id ? 'primary' : ''}" data-tt="${t.id}" style="min-width:84px;min-height:52px">${esc(t.label)}</button>`).join('')}</div></div>
      <div class="take" style="display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:14px;margin-top:14px">
        <div class="card"><h2>2. Dishes</h2><div class="row" style="margin-bottom:10px">${cats.map(c => `<button class="btn sm ${c.id === cat ? 'primary' : ''}" data-tc="${c.id}">${esc(c.name)}</button>`).join('')}</div>
          <div class="grid2" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">${(cats.find(c => c.id === cat)?.items || []).map(i => `<button class="btn" data-ti="${i.id}" style="min-height:72px;justify-content:space-between;text-align:left">
            <span><span class="veg${i.veg ? '' : ' non'}"></span> ${esc(i.name)}</span><strong>${money(i.price)}${cart[i.id] ? ` ×${cart[i.id]}` : ''}</strong></button>`).join('')}</div></div>
        <div class="card"><h2>3. Order ${table ? '· ' + esc(tables.find(t => t.id === table).label) : ''}</h2>
          ${lines.length ? lines.map(l => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="grow">${esc(l.i.name)}</span>
            <button class="iconbtn" data-tm="${l.i.id}" aria-label="One less">−</button><strong>${l.n}</strong><button class="iconbtn" data-ti="${l.i.id}" aria-label="One more">＋</button></div>`).join('') : '<p class="muted">Tap dishes to add.</p>'}
          <label style="margin-top:10px">Kitchen note<input id="tnote" maxlength="300" placeholder="Less spicy, no onion…"></label>
          <div class="row" style="margin-top:10px"><strong class="grow">Items ${money(sub)}</strong></div>
          <button class="btn primary block" id="tsend" style="min-height:56px;margin-top:10px" ${table && lines.length ? '' : 'disabled'}>Send to kitchen</button></div></div>`;
  };
  main.onclick = safely(async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tt) table = +d.tt; else if (d.tc) cat = +d.tc;
    else if (d.ti) cart[d.ti] = (cart[d.ti] || 0) + 1;
    else if (d.tm) { if (!--cart[d.tm]) delete cart[d.tm]; }
    else if (b.id === 'tsend') {
      b.disabled = true;
      const r = await api('/api/orders', { body: { table_id: table, note: $('#tnote').value, items: Object.entries(cart).map(([id, qty]) => ({ id: +id, qty })) } });
      toast(`Order #${r.no} sent to the kitchen`); cart = {}; table = null;
    } else return;
    draw();
  });
  draw();
};

VIEWS.history = async main => {
  const date = new Date().toLocaleDateString('en-CA');
  main.innerHTML = top('Order history', `<input type="date" id="hd" value="${date}" max="${date}" style="width:auto">`) + '<div id="hist"></div>';
  const load = safely(async () => {
    const rows = await api(`/api/history?date=${$('#hd').value}`);
    const ok = rows.filter(o => o.status !== 'cancelled');
    $('#hist').innerHTML = `<div class="kpis"><div class="kpi"><span>Orders</span><strong>${ok.length}</strong></div>
      <div class="kpi"><span>Sales</span><strong>${money(ok.reduce((s, o) => s + o.total, 0))}</strong></div>
      <div class="kpi"><span>Unpaid</span><strong>${money(ok.filter(o => !o.paid).reduce((s, o) => s + o.total, 0))}</strong></div></div>
      <div class="card scroll">${rows.length ? `<table class="t"><thead><tr><th>#</th><th>Time</th><th>Table</th><th>Items</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>
      ${rows.map(o => `<tr><td>${o.no}</td><td>${clock(o.created_at)}</td><td>${esc(o.table)}</td><td>${o.lines.map(l => `${l.qty}× ${esc(l.name)}`).join(', ')}</td>
        <td><span class="badge ${STATUS[o.status]?.[1]}">${STATUS[o.status]?.[0]}</span> ${o.paid ? '<span class="badge green">Paid</span>' : ''}</td><td class="num">${money(o.total)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">No orders on this day.</p>'}</div>`;
  });
  $('#hd').onchange = load; await load();
};

// ---------- menu editor ----------
let MENU = [];
VIEWS.menu = async main => {
  main.innerHTML = top('Menu', `<input type="search" id="msearch" placeholder="Find a dish…" style="width:200px">
    ${isOwner() ? `<button class="btn" id="importBtn">Import menu</button><a class="btn" href="/p/${esc(ME.hotel.slug)}" target="_blank" rel="noopener">Paper menu</a>
      <button class="btn" id="addCat">+ Category</button><button class="btn primary" id="addItem">+ Dish</button>` : ''}`) +
    `<p class="muted small">${isOwner() ? 'Drag ⠿ to reorder dishes or move them to another category. Switch off a dish to mark it sold out. Changes show on guests\' phones instantly.' : 'Switch off a dish to mark it sold out.'}</p><div id="mlist"></div>`;
  if (isOwner()) {
    $('#addCat').onclick = safely(async () => { const n = prompt('Category name (e.g. Starters, Biryani, Juices)'); if (!n) return; await api('/api/categories', { body: { name: n } }); await renderMenu(); });
    $('#addItem').onclick = () => itemDialog();
    $('#importBtn').onclick = importDialog;
  }
  $('#msearch').oninput = e => { const q = e.target.value.toLowerCase(); $$('.irow').forEach(r => { r.hidden = !r.textContent.toLowerCase().includes(q); }); };
  await renderMenu();
};
async function renderMenu() {
  MENU = await api('/api/menu');
  const own = isOwner();
  $('#mlist').innerHTML = MENU.length ? MENU.map((c, ci) => `<section class="mcat ${c.visible ? '' : 'hiddencat'}" data-cat="${c.id}">
    <header><h3>${esc(c.name)}</h3><span class="muted small">${c.items.length} dishes${c.visible ? '' : ' · hidden from guests'}</span><span class="grow"></span>
      ${own ? `<label class="check small" title="Show this category to guests"><span class="switch"><input type="checkbox" data-catvis="${c.id}" ${c.visible ? 'checked' : ''}><span></span></span></label>
      <button class="iconbtn" data-catmove="${c.id}" data-dir="-1" ${ci ? '' : 'disabled'} aria-label="Move category up">↑</button>
      <button class="iconbtn" data-catmove="${c.id}" data-dir="1" ${ci < MENU.length - 1 ? '' : 'disabled'} aria-label="Move category down">↓</button>
      <button class="iconbtn" data-catren="${c.id}" aria-label="Rename category">Rename</button>
      <button class="iconbtn" data-catdel="${c.id}" aria-label="Delete category">Delete</button>
      <button class="btn sm" data-additem="${c.id}">+ Dish</button>` : ''}</header>
    <div class="ilist" data-list="${c.id}">${c.items.map(i => `<div class="irow ${i.available ? '' : 'off'}" data-id="${i.id}" ${own ? 'draggable="true"' : ''}>
      ${own ? '<span class="handle" aria-hidden="true">⠿</span>' : ''}
      ${i.photo ? `<img src="${esc(i.photo)}" alt="" loading="lazy">` : `<span class="ph">${esc(i.name[0])}</span>`}
      <div class="nm"><strong><span class="veg${i.veg ? '' : ' non'}"></span>${esc(i.name)}${i.bestseller ? ' <span class="badge amber">Bestseller</span>' : ''}</strong><span>${esc(i.description)}</span></div>
      <strong>${money(i.price)}</strong>
      <label class="switch" title="${i.available ? 'Available' : 'Sold out'}"><input type="checkbox" data-avail="${i.id}" ${i.available ? 'checked' : ''} aria-label="${esc(i.name)} available"><span></span></label>
      ${own ? `<button class="iconbtn" data-imove="${i.id}" data-dir="-1" aria-label="Move up">↑</button><button class="iconbtn" data-imove="${i.id}" data-dir="1" aria-label="Move down">↓</button>
      <button class="iconbtn" data-iedit="${i.id}" aria-label="Edit">Edit</button><button class="iconbtn" data-idel="${i.id}" aria-label="Delete">Delete</button>` : ''}
    </div>`).join('') || '<p class="muted small" style="padding:10px 12px;margin:0">No dishes yet. Drag one here or add one.</p>'}</div></section>`).join('')
    : `<div class="empty">Your menu is empty.<br>${own ? 'Start by adding a category, for example "Starters".' : ''}</div>`;
  if (own) enableDrag();
}
const itemOf = id => MENU.flatMap(c => c.items).find(i => i.id === +id);
const saveOrder = list => api('/api/items/reorder', { body: { category_id: +list.dataset.list, ids: $$('.irow', list).map(r => +r.dataset.id) } });
function enableDrag() {
  let dragEl = null, from = null;
  $$('.irow[draggable]').forEach(r => {
    r.addEventListener('dragstart', e => { dragEl = r; from = r.parentElement; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.dataset.id); });
    r.addEventListener('dragend', safely(async () => {
      r.classList.remove('dragging');
      const to = r.parentElement;
      dragEl = null;
      await saveOrder(to);
      if (to !== from) await saveOrder(from);
      await renderMenu();
    }));
  });
  $$('.ilist').forEach(list => list.addEventListener('dragover', e => {
    if (!dragEl) return;
    e.preventDefault();
    const after = $$('.irow:not(.dragging)', list).find(row => e.clientY < row.getBoundingClientRect().top + row.offsetHeight / 2);
    list.querySelector('p')?.remove();
    after ? list.insertBefore(dragEl, after) : list.append(dragEl);
  }));
}
$('#root').addEventListener('change', safely(async e => {
  const d = e.target.dataset;
  if (d.avail) { await api(`/api/items/${d.avail}/available`, { method: 'PUT', body: { available: e.target.checked } }); toast(e.target.checked ? 'Back on the menu' : 'Marked sold out'); await renderMenu(); }
  if (d.catvis) { await api(`/api/categories/${d.catvis}`, { method: 'PUT', body: { visible: e.target.checked } }); await renderMenu(); }
}));
$('#root').addEventListener('click', safely(async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.additem) itemDialog(null, +d.additem);
  else if (d.iedit) itemDialog(itemOf(d.iedit));
  else if (d.idel) { if (!confirm(`Delete "${itemOf(d.idel).name}"?`)) return; await api(`/api/items/${d.idel}`, { method: 'DELETE' }); await renderMenu(); }
  else if (d.imove) {
    const row = $(`.irow[data-id="${d.imove}"]`); const sib = +d.dir < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!sib?.classList.contains('irow')) return;
    +d.dir < 0 ? sib.before(row) : sib.after(row);
    await saveOrder(row.parentElement); await renderMenu();
  } else if (d.catmove) {
    const ids = MENU.map(c => c.id); const i = ids.indexOf(+d.catmove); const j = i + +d.dir;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api('/api/categories/reorder', { body: { ids } }); await renderMenu();
  } else if (d.catren) {
    const c = MENU.find(x => x.id === +d.catren); const n = prompt('Rename category', c.name); if (!n) return;
    await api(`/api/categories/${c.id}`, { method: 'PUT', body: { name: n } }); await renderMenu();
  } else if (d.catdel) {
    const c = MENU.find(x => x.id === +d.catdel);
    if (!confirm(c.items.length ? `Delete "${c.name}" and its ${c.items.length} dishes? This cannot be undone.` : `Delete "${c.name}"?`)) return;
    await api(`/api/categories/${c.id}`, { method: 'DELETE' }); await renderMenu();
  }
}));
// ---------- switch-over: import a menu exported from Petpooja / DotPe / any POS or Excel ----------
function importDialog() {
  openDlg('Import your menu', `<p class="muted small" style="margin:0">Switching from Petpooja, DotPe, another POS or an Excel sheet? Export the menu there, then <b>copy the cells and paste here</b> (or upload the CSV). We match columns like Item / Category / Price / Description / Veg automatically.</p>
    <label class="btn sm" style="justify-self:start">Upload CSV<input type="file" accept=".csv,.tsv,.txt" class="sr" id="impFile"></label>
    <textarea id="impText" rows="8" placeholder="Category	Item	Price&#10;Starters	Beef Fry	220&#10;Mains	Fish Curry Meals	180"></textarea>
    <div id="impPrev" class="small muted"></div>
    <button class="btn primary" id="impGo" disabled>Import</button>`);
  let rows = [];
  const preview = () => {
    rows = parseTable($('#impText').value);
    $('#impGo').disabled = !rows.length;
    $('#impGo').textContent = rows.length ? `Import ${rows.length} dishes` : 'Import';
    $('#impPrev').innerHTML = rows.length ? `Found <b>${rows.length}</b> dishes in <b>${new Set(rows.map(r => r.category || 'Menu')).size}</b> categories. First rows:<br>` +
      rows.slice(0, 5).map(r => `${esc(r.category || 'Menu')} · ${esc(r.name)} · ₹${esc(r.price)}${r.veg ? ' · veg' : ''}`).join('<br>') : 'Paste your menu to see a preview.';
  };
  $('#impText').oninput = preview;
  $('#impFile').onchange = async e => { const f = e.target.files[0]; if (f) { $('#impText').value = await f.text(); preview(); } };
  $('#impGo').onclick = safely(async () => {
    const r = await api('/api/menu/import', { body: { rows } });
    dlg.close(); toast(`Imported ${r.added} dishes${r.skipped ? `, skipped ${r.skipped}` : ''}`); await renderMenu();
  });
  preview();
}

function itemDialog(item, catId) {
  if (!MENU.length) return toast('Add a category first', 'err');
  const i = item || { category_id: catId || MENU[0].id, available: 1, veg: 0 };
  let photo = i.photo || '';
  openDlg(item ? 'Edit dish' : 'New dish', `<form id="if" class="grid2" style="grid-template-columns:1fr">
    <div class="photo-pick"><span id="ppv">${photo ? `<img src="${esc(photo)}" alt="">` : '<span class="ph">No photo</span>'}</span>
      <div class="row"><label class="btn sm">${photo ? 'Change' : 'Add'} photo<input type="file" accept="image/*" id="pfile" class="sr"></label>
      <button type="button" class="btn sm ghost" id="prm" ${photo ? '' : 'hidden'}>Remove</button></div></div>
    <label>Dish name<input name="name" required maxlength="120" value="${esc(i.name || '')}"></label>
    <label>Description<textarea name="description" maxlength="500" placeholder="What makes it special, portion size, spice level…">${esc(i.description || '')}</textarea></label>
    <div class="grid2"><label>Price (₹)<input name="price" type="number" min="0" step="0.5" required value="${i.price != null ? i.price / 100 : ''}"></label>
      <label>Category<select name="category_id">${MENU.map(c => `<option value="${c.id}" ${c.id === i.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
    <div class="row" style="gap:18px">
      <label class="check"><input type="checkbox" name="veg" ${i.veg ? 'checked' : ''}> Veg</label>
      <label class="check"><input type="checkbox" name="bestseller" ${i.bestseller ? 'checked' : ''}> Bestseller</label>
      <label class="check"><input type="checkbox" name="spicy" ${i.spicy ? 'checked' : ''}> Spicy</label>
      <label class="check"><input type="checkbox" name="available" ${i.available ? 'checked' : ''}> Available now</label></div>
    <button class="btn primary">${item ? 'Save changes' : 'Add dish'}</button></form>`);
  const setPhoto = url => { photo = url; $('#ppv').innerHTML = url ? `<img src="${esc(url)}" alt="">` : '<span class="ph">No photo</span>'; $('#prm').hidden = !url; };
  $('#pfile').onchange = safely(async e => { const f = e.target.files[0]; if (!f) return; $('#ppv').innerHTML = '<span class="ph">Uploading…</span>'; setPhoto(await uploadImage(f, 1000)); });
  $('#prm').onclick = () => setPhoto('');
  $('#if').onsubmit = safely(async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = { name: f.get('name'), description: f.get('description'), price: f.get('price'), category_id: +f.get('category_id'), photo,
      veg: f.has('veg'), bestseller: f.has('bestseller'), spicy: f.has('spicy'), available: f.has('available') };
    await api(item ? `/api/items/${item.id}` : '/api/items', { method: item ? 'PUT' : 'POST', body });
    dlg.close(); toast(item ? 'Dish updated' : 'Dish added'); await renderMenu();
  });
}

// ---------- tables & QR ----------
VIEWS.tables = async main => {
  const tables = await api('/api/tables');
  main.innerHTML = top('Tables & QR codes', `<button class="btn primary" id="printQr" ${tables.length ? '' : 'disabled'}>Print QR cards</button>`) + `
    ${isOwner() ? `<div class="card"><h2>Add tables</h2><form id="tf" class="row">
      <label>How many<input name="n" type="number" min="1" max="100" value="1" style="width:90px"></label>
      <label>Name prefix<input name="prefix" value="Table " style="width:140px"></label>
      <label>Start number<input name="start" type="number" min="1" value="${tables.length + 1}" style="width:90px"></label>
      <button class="btn" style="align-self:end">Add</button></form>
      <p class="muted small" style="margin:8px 0 0">Each table gets its own QR code. Guests who scan it order straight to that table, so no waiter has to note the table number.</p></div>` : ''}
    <div class="card">${tables.length ? tables.map(t => `<div class="trow">
      <img src="/api/qr.svg?text=${encodeURIComponent(t.url)}" alt="QR for ${esc(t.label)}">
      ${isOwner() ? `<input value="${esc(t.label)}" data-tlabel="${t.id}" aria-label="Table name">` : `<strong>${esc(t.label)}</strong>`}
      <span class="code grow small">${esc(t.url)}</span>
      <a class="btn sm" href="${esc(t.url)}" target="_blank" rel="noopener">Open</a>
      ${isOwner() ? `<button class="iconbtn" data-tdel="${t.id}" aria-label="Delete table">Delete</button>` : ''}</div>`).join('') : '<p class="empty">No tables yet.</p>'}</div>`;
  $('#tf')?.addEventListener('submit', safely(async e => {
    e.preventDefault(); const f = new FormData(e.target);
    const labels = Array.from({ length: Math.min(+f.get('n'), 100) }, (_, k) => `${f.get('prefix')}${+f.get('start') + k}`.trim());
    await api('/api/tables', { body: { labels } }); go('tables');
  }));
  $$('[data-tlabel]').forEach(inp => inp.onchange = safely(async () => { await api(`/api/tables/${inp.dataset.tlabel}`, { method: 'PUT', body: { label: inp.value } }); toast('Renamed'); }));
  $$('[data-tdel]').forEach(b => b.onclick = safely(async () => { if (!confirm('Delete this table? Its printed QR will stop working.')) return; await api(`/api/tables/${b.dataset.tdel}`, { method: 'DELETE' }); go('tables'); }));
  $('#printQr').onclick = () => printCards(tables);
};
function printCards(tables) {
  const th = themeOf(HOTEL?.theme || {});
  const w = window.open('', '_blank');
  w.document.write(`<!doctype html><html><head><title>QR cards · ${esc(ME.hotel.name)}</title><style>
    body{font-family:system-ui,sans-serif;margin:0;padding:10mm;display:grid;grid-template-columns:repeat(2,1fr);gap:8mm}
    .c{border:2px solid ${th.brand};border-radius:6mm;padding:7mm;text-align:center;break-inside:avoid;page-break-inside:avoid}
    .c h1{margin:0;font-size:20pt;color:${th.brand}} .c p{margin:2mm 0;font-size:11pt;color:#444}
    .c img{width:62mm;height:62mm;margin:3mm auto;display:block} .c .t{font-size:24pt;font-weight:800;background:${th.brand};color:#fff;border-radius:3mm;padding:2mm}
    .c small{display:block;margin-top:3mm;color:#888;font-size:8pt} @media print{.no{display:none}}
    </style></head><body><button class="no" onclick="print()" style="grid-column:1/-1;padding:10px;font-size:16px">Print</button>
    ${tables.map(t => `<div class="c"><h1>${esc(ME.hotel.name)}</h1><p>Scan to see the menu &amp; order<br>മെനു കാണാനും ഓർഡർ ചെയ്യാനും സ്കാൻ ചെയ്യൂ</p>
      <img src="${location.origin}/api/qr.svg?text=${encodeURIComponent(t.url)}" alt=""><div class="t">${esc(t.label)}</div>
      <small>No app needed · Pay by UPI · Powered by Photographicode</small></div>`).join('')}</body></html>`);
  w.document.close();
}

// ---------- appearance ----------
VIEWS.look = async main => {
  HOTEL = await api('/api/hotel');
  let theme = { ...HOTEL.theme };
  const profile = { ...HOTEL.profile };
  const draw = () => {
    const th = themeOf(theme);
    main.innerHTML = top('Appearance', '<button class="btn primary" id="saveLook">Save & publish</button>') + `<div class="appearance"><div>
      <div class="card"><h2>Pick a style</h2><div class="presets">${Object.entries(THEMES).map(([k, t]) => `<button class="preset ${theme.preset === k ? 'on' : ''}" data-preset="${k}">
        <div class="sw">${[t.bg, t.brand, t.accent, t.text].map(c => `<i style="background:${c}"></i>`).join('')}</div><strong>${t.name}</strong><div class="muted small" style="font-family:'${t.font}'">${t.font}</div></button>`).join('')}</div></div>
      <div class="card"><h2>Fine-tune to match your restaurant</h2><div class="colors">
        ${[['brand', 'Main colour'], ['accent', 'Highlight'], ['bg', 'Background'], ['surface', 'Cards'], ['text', 'Text'], ['muted', 'Soft text']].map(([k, l]) =>
          `<label><input type="color" data-c="${k}" value="${th[k]}"> ${l}</label>`).join('')}</div>
        <div class="grid2" style="margin-top:12px">
          <label>Font<select id="font">${FONTS.map(f => `<option ${f === th.font ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
          <label>Corner roundness<input type="range" id="radius" min="0" max="24" value="${th.radius}"></label>
          <label class="check" style="align-self:end"><input type="checkbox" id="neu" ${th.neu ? 'checked' : ''}> Soft 3D look (neumorphism)</label>
          <label>Menu layout<select id="layout"><option value="list" ${th.layout !== 'grid' ? 'selected' : ''}>List with photos (like Swiggy)</option><option value="grid" ${th.layout === 'grid' ? 'selected' : ''}>Photo grid</option></select></label>
        </div></div>
      <div class="card"><h2>Logo & cover photo</h2><div class="grid2">
        ${['logo', 'cover'].map(k => `<div class="photo-pick">${profile[k] ? `<img src="${esc(profile[k])}" alt="">` : `<span class="ph">No ${k}</span>`}
          <div class="row"><label class="btn sm">Upload ${k}<input type="file" accept="image/*" class="sr" data-up="${k}"></label>${profile[k] ? `<button class="btn sm ghost" data-rm="${k}">Remove</button>` : ''}</div></div>`).join('')}
      </div><p class="muted small" style="margin:8px 0 0">Tip: a wide photo of your best dish or your dining room works best as the cover.</p></div>
    </div><div class="phone"><iframe id="pv" title="Guest menu preview" src="/m/${esc(ME.hotel.slug)}?preview=1"></iframe></div></div>`;
    $$('[data-preset]').forEach(b => b.onclick = () => { theme = { preset: b.dataset.preset, layout: theme.layout }; draw(); });
    $$('[data-c]').forEach(i => i.oninput = () => { theme[i.dataset.c] = i.value; });
    $('#font').onchange = e => { theme.font = e.target.value; };
    $('#radius').oninput = e => { theme.radius = +e.target.value; };
    $('#layout').onchange = e => { theme.layout = e.target.value; };
    $('#neu').onchange = e => { theme.neu = e.target.checked; };
    $$('[data-up]').forEach(i => i.onchange = safely(async () => { const f = i.files[0]; if (!f) return; toast('Uploading…'); profile[i.dataset.up] = await uploadImage(f, i.dataset.up === 'logo' ? 400 : 1600); draw(); }));
    $$('[data-rm]').forEach(b => b.onclick = () => { profile[b.dataset.rm] = ''; draw(); });
    $('#saveLook').onclick = safely(async () => {
      await api('/api/hotel', { method: 'PUT', body: { theme, profile } });
      HOTEL.theme = theme; HOTEL.profile = profile;
      $('#pv').src = $('#pv').src; toast('Saved. Guests see the new look now.');
    });
  };
  draw();
};

// ---------- website ----------
VIEWS.website = async main => {
  HOTEL = await api('/api/hotel');
  const p = HOTEL.profile;
  const f = (k, label, ph = '', type = 'text') => `<label>${label}<input name="${k}" type="${type}" value="${esc(p[k] || '')}" placeholder="${esc(ph)}"></label>`;
  main.innerHTML = top('Website', `<a class="btn" href="${esc(HOTEL.url)}" target="_blank" rel="noopener">Open website ↗</a>`) + `<form id="wf">
    <div class="card"><h2>About your restaurant</h2><div class="grid2">
      <label>Restaurant name<input name="_name" required value="${esc(HOTEL.name)}"></label>
      ${f('tagline', 'Tagline', 'Authentic Kerala seafood since 1998')}${f('cuisine', 'Cuisine', 'Kerala · Seafood · Chinese')}${f('price_range', 'Price range', '₹₹')}</div>
      <label style="margin-top:12px">Story / about<textarea name="about" rows="4" placeholder="Tell guests what makes you special">${esc(p.about || '')}</textarea></label></div>
    <div class="card"><h2>Contact & location</h2><div class="grid2">
      ${f('phone', 'Phone', '+91 98470 00000', 'tel')}${f('whatsapp', 'WhatsApp number', '919847000000')}${f('email', 'Email', '', 'email')}
      ${f('hours', 'Opening hours', 'Mon–Sun · 11 am – 11 pm')}${f('address', 'Address', 'MG Road, Ernakulam')}${f('maps_url', 'Google Maps link', 'https://maps.app.goo.gl/…', 'url')}
      ${f('instagram', 'Instagram username', 'myhotel')}${f('review_url', 'Google review link', 'https://g.page/r/…/review', 'url')}</div></div>
    <div class="card"><h2>Bill details (printed on guest bills)</h2><div class="grid2">
      ${f('legal_name', 'Registered business name', 'Kayal Foods Pvt Ltd')}${f('gstin', 'GSTIN', '32ABCDE1234F1Z5')}${f('fssai', 'FSSAI licence no.', '11320000000000')}</div>
      <p class="muted small" style="margin:8px 0 0">The Google review link is shown to guests after they pay, so you get more reviews.</p></div>
    <div class="card"><h2>Your own domain (optional)</h2>
      <label>Domain<input name="_domain" value="${esc(HOTEL.domain)}" placeholder="menu.myhotel.com"></label>
      <p class="muted small" style="margin:8px 0 0">At your domain provider (GoDaddy, Hostinger…), add a <span class="code">CNAME</span> record for this domain pointing to <span class="code">${esc(new URL(HOTEL.base).hostname)}</span>.
      Then your website opens at <span class="code">https://your-domain</span> and the menu at <span class="code">/menu</span>. Reprint table QR codes after changing the domain.</p>
      <p class="small" style="margin:8px 0 0">Add this website link to your <strong>Google Business Profile</strong> under Website and Menu so guests find you on Google Maps.</p></div>
    <div class="row" style="margin-top:14px"><button class="btn primary">Save website</button></div></form>`;
  $('#wf').onsubmit = safely(async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const { _name, _domain, ...rest } = fd;
    await api('/api/hotel', { method: 'PUT', body: { name: _name, domain: _domain, profile: { ...HOTEL.profile, ...rest } } });
    toast('Website saved'); ME = await api('/api/me'); shell(); go('website');
  });
};

// ---------- payments & settings ----------
VIEWS.payments = async main => {
  HOTEL = await api('/api/hotel');
  const s = HOTEL.settings;
  main.innerHTML = top('Payments & settings') + `<form id="pf">
    <div class="card"><h2>When do guests pay?</h2>
      <label class="check" style="align-items:flex-start"><input type="radio" name="payment_mode" value="postpay" ${s.payment_mode !== 'prepay' ? 'checked' : ''}>
        <span><strong>Eat first, pay at the end</strong><br><span class="muted small">Guests can order many times. They pay once with "Pay bill", or at the counter. Best for dine-in restaurants.</span></span></label>
      <label class="check" style="align-items:flex-start;margin-top:10px"><input type="radio" name="payment_mode" value="prepay" ${s.payment_mode === 'prepay' ? 'checked' : ''}>
        <span><strong>Pay first, then we cook</strong><br><span class="muted small">Each order must be paid before the kitchen starts. Best for cafés, food courts, quick service.</span></span></label></div>
    <div class="card"><h2>UPI (free, money goes straight to your bank)</h2><div class="grid2">
      <label>Your UPI ID<input name="upi_id" value="${esc(s.upi_id || '')}" placeholder="myhotel@okaxis"></label>
      <label>Name shown in UPI app<input name="payee" value="${esc(s.payee || '')}" placeholder="${esc(HOTEL.name)}"></label></div>
      <p class="muted small" style="margin:8px 0 0">Guests pay from GPay / PhonePe / Paytm with the amount filled in. You confirm receipt in Live orders with one tap.</p></div>
    <div class="card"><h2>Online payments with auto-confirmation (Razorpay)</h2><div class="grid2">
      <label>Razorpay Key ID<input name="rp_key_id" value="${esc(s.rp_key_id || '')}" placeholder="rzp_live_…" autocomplete="off"></label>
      <label>Razorpay Key Secret<input name="rp_key_secret" type="password" placeholder="${s.rp_has_secret ? '•••••••• saved (leave blank to keep)' : 'paste secret'}" autocomplete="new-password"></label></div>
      <p class="muted small" style="margin:8px 0 0">Optional. Payments are confirmed automatically and settle to your own Razorpay account. Razorpay charges its own fee (about 2%). Photographicode takes no commission.</p></div>
    <div class="card"><h2>Other settings</h2><div class="grid2">
      <label>GST added to bill (%)<input name="tax_pct" type="number" min="0" max="28" step="0.5" value="${s.tax_pct ?? 5}"></label></div>
      <div style="display:grid;gap:10px;margin-top:12px">
        <label class="check"><input type="checkbox" name="allow_cash" ${s.allow_cash !== false ? 'checked' : ''}> Allow "pay at counter / to waiter"</label>
        <label class="check"><input type="checkbox" name="accepting" ${s.accepting !== false ? 'checked' : ''}> Guests can order from their phone</label></div></div>
    <div class="row" style="margin-top:14px"><button class="btn primary">Save settings</button></div></form>`;
  $('#pf').onsubmit = safely(async e => {
    e.preventDefault(); const f = new FormData(e.target);
    await api('/api/hotel', { method: 'PUT', body: { settings: {
      payment_mode: f.get('payment_mode'), upi_id: f.get('upi_id'), payee: f.get('payee'), rp_key_id: f.get('rp_key_id'), rp_key_secret: f.get('rp_key_secret'),
      tax_pct: f.get('tax_pct'), allow_cash: f.has('allow_cash'), accepting: f.has('accepting') } } });
    toast('Settings saved'); go('payments');
  });
};

// ---------- reports ----------
VIEWS.reports = async main => {
  main.innerHTML = top('Sales reports', `<select id="rd" style="width:auto"><option value="1">Today</option><option value="7" selected>Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>`) + '<div id="rep"></div>';
  const load = safely(async () => {
    const r = await api(`/api/reports?days=${$('#rd').value}`);
    const max = Math.max(1, ...r.daily.map(d => d.gross));
    const hours = Array.from({ length: 24 }, (_, h) => r.hours.find(x => +x.hr === h)?.n || 0);
    const hmax = Math.max(1, ...hours);
    $('#rep').innerHTML = `<div class="kpis">
      <div class="kpi"><span>Sales</span><strong>${money(r.gross)}</strong></div><div class="kpi"><span>Orders</span><strong>${r.orders}</strong></div>
      <div class="kpi"><span>Average order</span><strong>${money(r.orders ? Math.round(r.gross / r.orders) : 0)}</strong></div>
      <div class="kpi"><span>Collected</span><strong>${money(r.paid)}</strong></div></div>
      <div class="grid2">
      <div class="card"><h2>Sales by day</h2>${r.daily.length ? `<div class="bars">${r.daily.map(d => `<div style="height:${d.gross / max * 100}%" title="${d.d}: ${money(d.gross)}, ${d.orders} orders"></div>`).join('')}</div>
        <div class="bars-x">${r.daily.map(d => `<span>${d.d.slice(8)}</span>`).join('')}</div>` : '<p class="muted">No sales yet.</p>'}</div>
      <div class="card"><h2>Busy hours</h2><div class="bars">${hours.map((n, h) => `<div style="height:${n / hmax * 100}%" title="${h}:00 · ${n} orders"></div>`).join('')}</div>
        <div class="bars-x">${hours.map((_, h) => `<span>${h % 3 ? '' : h}</span>`).join('')}</div></div></div>
      <div class="grid2" style="margin-top:14px">
      <div class="card"><h2>Top dishes</h2>${r.top.length ? `<table class="t"><thead><tr><th>Dish</th><th class="num">Qty</th><th class="num">Sales</th></tr></thead><tbody>
        ${r.top.map(t => `<tr><td>${esc(t.name)}</td><td class="num">${t.qty}</td><td class="num">${money(t.gross)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No data yet.</p>'}</div>
      <div class="card"><h2>Payments received</h2>${r.methods.length ? `<table class="t"><tbody>${r.methods.map(m => `<tr><td>${esc({ razorpay: 'Online (Razorpay)', upi: 'UPI', cash: 'Cash', card: 'Card', demo: 'Demo' }[m.method] || m.method)}</td>
        <td class="num">${m.n}</td><td class="num">${money(m.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments yet.</p>'}</div></div>`;
  });
  $('#rd').onchange = load; await load();
};

// ---------- staff & account ----------
VIEWS.account = async main => {
  const staff = isOwner() ? await api('/api/staff') : [];
  main.innerHTML = top('Staff & account') + `
    ${isOwner() ? `<div class="card"><h2>Staff logins</h2><p class="muted small">Waiters see live orders, settle bills and mark dishes sold out. Kitchen logins open straight into the chef screen: dishes to cook, oldest first, late ones (15+ min) in red. Neither can change prices or settings.</p>
      <table class="t staff"><tbody>${staff.map(u => `<tr><td>${esc(u.name || '')}</td><td>${esc(u.email)}</td><td><span class="badge">${ROLE[u.role] || u.role}</span></td>
        <td class="num">${u.role !== 'owner' ? `<button class="btn sm ghost danger" data-sdel="${u.id}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table>
      <form id="sf" class="row" style="margin-top:12px"><input name="name" placeholder="Name" style="max-width:160px"><input name="email" type="email" placeholder="Email" required style="max-width:220px">
        <input name="password" type="password" placeholder="Password (8+ chars)" minlength="8" required style="max-width:200px" autocomplete="new-password"><select name="role" style="max-width:180px"><option value="staff">Waiter / cashier</option><option value="kitchen">Kitchen (chef screen)</option></select><button class="btn">Add staff</button></form></div>` : ''}
    ${isOwner() ? `<div class="card"><h2>Your data is yours</h2><p class="muted small">Download everything any time: no lock-in, no exit fee.</p>
      <div class="row"><a class="btn" href="/api/export/menu.csv">Menu (CSV)</a><a class="btn" href="/api/export/orders.csv">All orders (CSV)</a><a class="btn" href="/api/export/restaurant.json">Everything (JSON)</a></div></div>` : ''}
    <div class="card"><h2>Change your password</h2><form id="cpf" class="row">
      <input name="current" type="password" placeholder="Current password" required style="max-width:200px" autocomplete="current-password">
      <input name="next" type="password" placeholder="New password (8+ chars)" minlength="8" required style="max-width:200px" autocomplete="new-password"><button class="btn">Update</button></form></div>
    <div class="card"><h2>Plan</h2><p>ILA Restaurant · ₹999/month per outlet · ${esc(planLine(ME.hotel.billing))}</p>
      <p class="muted small" style="margin:0">${isOwner() ? '<a href="/billing">Open Billing</a> to subscribe, cancel or download your data.' : 'The owner manages billing.'}</p></div>`;
  $('#sf')?.addEventListener('submit', safely(async e => { e.preventDefault(); await api('/api/staff', { body: Object.fromEntries(new FormData(e.target)) }); toast('Staff added'); go('account'); }));
  $$('[data-sdel]').forEach(b => b.onclick = safely(async () => { if (!confirm('Remove this staff login?')) return; await api(`/api/staff/${b.dataset.sdel}`, { method: 'DELETE' }); go('account'); }));
  $('#cpf').onsubmit = safely(async e => { e.preventDefault(); await api('/api/password', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) }); toast('Password changed'); e.target.reset(); });
};

// ---------- records (auditing) ----------
// Prices are stored in paise: show them as rupees so owners read the audit trail as they read bills.
const fmtAudit = v => typeof v !== 'object' ? String(v) : Object.entries(v).map(([k, x]) => `${k}: ${k === 'price' || k === 'amount' || k === 'total' ? money(x) : typeof x === 'object' ? JSON.stringify(x) : x}`).join(', ');
let REC_TAB = 'transactions';
VIEWS.records = async main => {
  main.innerHTML = top('Records', '') + `<div class="row" style="margin-bottom:12px;gap:8px">
    <button class="btn ${REC_TAB === 'transactions' ? 'primary' : ''}" data-rtab="transactions">Transactions</button>
    <button class="btn ${REC_TAB === 'audit' ? 'primary' : ''}" data-rtab="audit">Audit trail</button>
    <button class="btn ${REC_TAB === 'dayclose' ? 'primary' : ''}" data-rtab="dayclose">Day close</button></div>
    <div id="rec"></div>`;
  $$('[data-rtab]').forEach(b => b.onclick = () => { REC_TAB = b.dataset.rtab; go('records'); });
  const box = $('#rec');
  if (REC_TAB === 'transactions') await renderRecTransactions(box);
  else if (REC_TAB === 'audit') await renderRecAudit(box);
  else await renderRecDayclose(box);
};

async function renderRecTransactions(box) {
  const today = new Date().toLocaleDateString('en-CA');
  box.innerHTML = `<div class="card" style="margin-bottom:12px"><div class="row" style="flex-wrap:wrap;gap:8px">
    <label class="small">From<input type="date" id="rf" value="${today}" style="width:auto"></label>
    <label class="small">To<input type="date" id="rt" value="${today}" style="width:auto"></label>
    <label class="small">Method<select id="rm" style="width:auto"><option value="">All</option><option>cash</option><option>card</option><option>upi</option><option>demo</option><option>razorpay</option></select></label>
    <label class="small">Status<select id="rs" style="width:auto"><option value="">All</option><option>paid</option><option>claimed</option><option>created</option><option>rejected</option></select></label>
    <button class="btn sm" id="rload">Apply</button>
    <a class="btn sm" id="rcsv" href="/api/export/transactions.csv" target="_blank">CSV</a></div></div>
    <div id="rtotals"></div><div class="card scroll" id="rtable"></div>`;
  const load = safely(async () => {
    const params = new URLSearchParams({ from: $('#rf').value, to: $('#rt').value });
    if ($('#rm').value) params.set('method', $('#rm').value);
    if ($('#rs').value) params.set('status', $('#rs').value);
    const d = await api('/api/records/transactions?' + params);
    $('#rtotals').innerHTML = `<div class="kpis"><div class="kpi"><span>Transactions</span><strong>${d.totals.count}</strong></div>
      <div class="kpi"><span>Total</span><strong>${money(d.totals.amount)}</strong></div>
      ${d.totals.byMethod.map(m => `<div class="kpi"><span>${esc(m.method)}</span><strong>${money(m.amount)} <span class="muted small">(${m.count})</span></strong></div>`).join('')}</div>`;
    $('#rtable').innerHTML = d.rows.length ? `<table class="t"><thead><tr><th>ID</th><th>Time</th><th>Table</th><th>Orders</th><th>Method</th><th>Status</th><th class="num">Amount</th></tr></thead><tbody>
      ${d.rows.map(r => `<tr><td>${r.id}</td><td>${clock(r.created_at)}</td><td>${esc(r.table || '—')}</td><td>${r.order_ids.join(', ')}</td><td>${esc(r.method)}</td><td>${esc(r.status)}</td><td class="num">${money(r.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No transactions in this range.</p>';
    $('#rcsv').href = '/api/export/transactions.csv?' + params;
  });
  $('#rload').onclick = load; await load();
}

async function renderRecAudit(box) {
  const today = new Date().toLocaleDateString('en-CA');
  box.innerHTML = `<div class="card" style="margin-bottom:12px"><div class="row" style="flex-wrap:wrap;gap:8px">
    <label class="small">From<input type="date" id="af" value="" style="width:auto"></label>
    <label class="small">To<input type="date" id="at" value="" style="width:auto"></label>
    <label class="small">User<input type="text" id="au" placeholder="name or id" style="width:140px"></label>
    <label class="small">Action<input type="text" id="aa" placeholder="item.update" style="width:140px"></label>
    <button class="btn sm" id="aload">Apply</button>
    <a class="btn sm" id="acsv" href="/api/export/audit.csv" target="_blank">CSV</a></div></div>
    <div id="achain" class="card" style="margin-bottom:12px">Checking chain…</div>
    <div class="card scroll" id="atable"></div>
    <div class="row" style="margin-top:8px;gap:8px"><button class="btn sm" id="aprev">← Prev</button><span class="muted small" id="apage"></span><button class="btn sm" id="anext">Next →</button></div>`;
  let page = 1;
  const loadChain = safely(async () => {
    const v = await api('/api/records/verify');
    $('#achain').innerHTML = v.ok ? '<span class="badge green">Chain verified</span> <span class="muted small">Every audit row is intact.</span>'
      : '<span class="badge red">Chain broken</span> <span class="muted small">First broken row id: ' + esc(v.brokenId) + '</span>';
  });
  const load = safely(async () => {
    const params = new URLSearchParams({ page: String(page), limit: '50' });
    if ($('#af').value) params.set('from', $('#af').value);
    if ($('#at').value) params.set('to', $('#at').value);
    if ($('#au').value) params.set('user', $('#au').value);
    if ($('#aa').value) params.set('action', $('#aa').value);
    const d = await api('/api/records/audit?' + params);
    $('#apage').textContent = `Page ${d.page} of ${d.pages} (${d.total} rows)`;
    $('#atable').innerHTML = d.rows.length ? `<table class="t"><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Before → After</th></tr></thead><tbody>
      ${d.rows.map(r => `<tr><td>${clock(r.created_at)}</td><td>${esc(r.user_name || '—')}<br><span class="muted small">${esc(r.role || '')}</span></td>
        <td>${esc(r.action)}</td><td>${esc(r.entity || '')}${r.entity_id != null ? ' #' + r.entity_id : ''}</td>
        <td>${r.before == null && r.after == null ? '<span class="muted small">—</span>' : `<span class="muted small">${r.before == null ? 'new' : esc(fmtAudit(r.before))}</span> → <span class="small">${r.after == null ? 'removed' : esc(fmtAudit(r.after))}</span>`}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No audit rows in this range.</p>';
    $('#acsv').href = '/api/export/audit.csv?' + params;
  });
  $('#aload').onclick = () => { page = 1; load(); };
  $('#aprev').onclick = () => { if (page > 1) { page--; load(); } };
  $('#anext').onclick = () => { page++; load(); };
  await Promise.all([loadChain(), load()]);
}

async function renderRecDayclose(box) {
  const today = new Date().toLocaleDateString('en-CA');
  box.innerHTML = `<div class="card" style="margin-bottom:12px"><div class="row" style="gap:8px">
    <label class="small">Date<input type="date" id="dd" value="${today}" style="width:auto"></label>
    <button class="btn sm" id="dload">Load</button>
    <button class="btn sm" id="dprint">Print</button></div></div>
    <div id="drep"></div>`;
  const load = safely(async () => {
    const d = await api('/api/records/dayclose?date=' + $('#dd').value);
    $('#drep').innerHTML = `<div class="card"><h2>Z-report · ${esc(d.date)}</h2>
      <div class="kpis"><div class="kpi"><span>Orders</span><strong>${d.orders}</strong></div><div class="kpi"><span>Gross</span><strong>${money(d.gross)}</strong></div>
        <div class="kpi"><span>Tax</span><strong>${money(d.tax)}</strong></div><div class="kpi"><span>Paid</span><strong>${money(d.paid)}</strong></div>
        <div class="kpi"><span>Unpaid</span><strong>${money(d.unpaid)}</strong></div><div class="kpi"><span>Cancelled</span><strong>${d.cancelled.count} (${money(d.cancelled.amount)})</strong></div>
        <div class="kpi"><span>Refunds</span><strong>${d.refunds.count} (${money(d.refunds.amount)})</strong></div></div>
      <h3>Paid by method</h3>${d.paidByMethod.length ? `<table class="t"><tbody>${d.paidByMethod.map(m => `<tr><td>${esc(m.method)}</td><td class="num">${m.count}</td><td class="num">${money(m.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments.</p>'}</div>`;
  });
  $('#dload').onclick = load;
  $('#dprint').onclick = () => window.print();
  await load();
}

boot();
