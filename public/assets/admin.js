// Platform owner console: every restaurant, usage, revenue, leads, onboarding.
import { $, $$, esc, money, api, toast, safely, ago } from './ui.js';

const root = $('#root');
let D, tab = location.hash.slice(1) || 'hotels';
const dlg = $('#dlg');
const openDlg = (title, html) => { $('#dlgBody').innerHTML = `<div class="dlg-head"><h2>${title}</h2><button class="btn ghost sm" data-x aria-label="Close">Close</button></div>${html}`; dlg.showModal(); };
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });

async function boot() {
  let me;
  try { me = await api('/api/me'); } catch { return login(); }
  if (!me.user) return login();
  if (!['super', 'demo_super'].includes(me.user.role)) return login('This account is a restaurant login. Use the platform admin account.');
  const sandbox = me.user.role === 'demo_super';
  root.innerHTML = `<div class="shell"><aside class="side"><a class="brandmark" href="/"><i>P</i> Photographicode</a>
    <div class="hname"><strong>${sandbox ? 'Demo super admin' : 'Platform admin'}</strong>${esc(me.user.email)}</div>
    <a class="nav" href="#hotels" data-nav="hotels">Restaurants</a>${sandbox ? '' : '<a class="nav" href="#leads" data-nav="leads">Leads<span class="count" id="leadCount" hidden></span></a>'}
    <div class="bottom"><a class="nav" href="#" id="logout">↩ Log out</a></div></aside><main class="main" id="main"></main></div>`;
  $('#logout').onclick = safely(async e => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); location.reload(); });
  await load();
}
function login(msg = '') {
  root.innerHTML = `<div class="login"><form id="lf"><a class="brandmark" href="/"><i>P</i> Photographicode</a><h1>Platform admin</h1>
    ${msg ? `<p class="banner red" style="margin:0">${esc(msg)}</p>` : ''}
    <label>Email<input name="email" type="email" required autocomplete="username"></label>
    <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
    <button class="btn primary block">Sign in</button>
    <p class="muted small" style="margin:0">First-run password is in <span class="code">data/ADMIN-LOGIN.txt</span>.</p></form></div>`;
  $('#lf').onsubmit = safely(async e => { e.preventDefault(); const f = new FormData(e.target); await api('/api/login', { body: Object.fromEntries(f) }); boot(); });
}
window.addEventListener('hashchange', () => { tab = location.hash.slice(1) || 'hotels'; render(); });
async function load() { D = await api('/api/super/overview'); render(); }

function render() {
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === tab));
  const newLeads = D.leads.filter(l => l.status === 'new').length;
  const lc = $('#leadCount'); if (lc) { lc.hidden = !newLeads; lc.textContent = newLeads; }
  (tab === 'leads' ? leads : hotels)($('#main'));
}

function hotels(main) {
  const H = D.hotels;
  const count = s => H.filter(h => h.status === s).length;
  const max = Math.max(1, ...D.daily.map(d => d.gross));
  main.innerHTML = (D.sandbox ? '<div class="banner">Demo super admin: you see only restaurants made in this demo. Everything here is wiped every night at 3 am.</div>' : '') + `<div class="top"><h1>Restaurants</h1><input type="search" id="hs" placeholder="Search…" autocomplete="off" style="width:200px"><button class="btn primary" id="newH">＋ New restaurant</button></div>
    <div class="kpis">
      <div class="kpi"><span>Paying now</span><strong>${H.filter(h => h.billing?.state === 'paid').length}</strong></div>
      <div class="kpi"><span>In free trial</span><strong>${D.lifecycle?.in_trial ?? count('trial')}</strong></div>
      <div class="kpi"><span>Trial ended, not paid</span><strong>${D.lifecycle?.expired ?? 0}</strong></div>
      <div class="kpi"><span>Trial conversion</span><strong>${D.lifecycle?.conversion_pct ?? 0}%</strong></div>
      <div class="kpi"><span>Cancelled / cancelling</span><strong>${D.lifecycle?.cancelling_or_cancelled ?? 0}</strong></div>
      <div class="kpi"><span>Payment failed</span><strong>${D.lifecycle?.payment_failed ?? 0}</strong></div>
      <div class="kpi"><span>Paused</span><strong>${count('suspended')}</strong></div>
      <div class="kpi"><span>MRR (your income / month)</span><strong>₹${D.mrr.toLocaleString('en-IN')}</strong></div>
      <div class="kpi"><span>Orders · last 30 days</span><strong>${H.reduce((s, h) => s + h.orders30, 0).toLocaleString('en-IN')}</strong></div>
      <div class="kpi"><span>Food sold through Photographicode · 30 days</span><strong>${money(H.reduce((s, h) => s + h.gmv30, 0))}</strong></div>
    </div>
    <div class="card"><h2>Orders across all restaurants · 30 days</h2>${D.daily.length ? `<div class="bars">${D.daily.map(d => `<div style="height:${d.gross / max * 100}%" title="${d.d}: ${d.orders} orders, ${money(d.gross)}"></div>`).join('')}</div>
      <div class="bars-x">${D.daily.map(d => `<span>${d.d.slice(8)}</span>`).join('')}</div>` : '<p class="muted">No orders yet.</p>'}</div>
    <div class="card scroll"><table class="t" id="ht"><thead><tr><th>Restaurant</th><th>Status</th><th>Billing</th><th>Paid until</th><th class="num">Today</th><th class="num">Orders 30d</th><th class="num">Sales 30d</th><th>Last order</th><th>Setup</th><th></th></tr></thead><tbody>
    ${H.map(h => {
      const due = h.paid_until && new Date(h.paid_until) < new Date(Date.now() + 5 * 864e5);
      return `<tr data-h="${h.id}"><td><strong>${esc(h.name)}</strong><br><span class="muted small">${esc(h.owner || '')}${h.domain ? ' · ' + esc(h.domain) : ''}</span></td>
      <td><select data-f="status" name="status" autocomplete="off" style="width:auto;min-height:32px">${['trial', 'active', 'suspended'].map(s => `<option ${s === h.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td class="small">${esc(h.billing?.state || '')}${h.billing?.days_left ? ` · ${h.billing.days_left}d left` : ''}<br><span class="muted">${money(D.plans.standard * 100)}/month</span></td>
      <td><input type="date" data-f="paid_until" name="paid_until" autocomplete="off" value="${esc(h.paid_until || '')}" style="width:auto;min-height:32px">${due ? ' <span class="badge red">due</span>' : ''}</td>
      <td class="num">${h.today}</td><td class="num">${h.orders30}</td><td class="num">${money(h.gmv30)}</td>
      <td>${h.last_order ? ago(h.last_order) : '<span class="muted">never</span>'}</td>
      <td class="small">${h.items} dishes · ${h.tables} tables${!h.items ? ' <span class="badge amber">menu empty</span>' : ''}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-open="${h.id}">Dashboard</button> <a class="btn sm ghost" href="${esc(h.menu)}" target="_blank" rel="noopener">Menu</a>
        <a class="btn sm ghost" href="${esc(h.url)}" target="_blank" rel="noopener">Site</a> <button class="iconbtn" data-more="${h.id}" aria-label="More">⋯</button></td></tr>`;
    }).join('')}</tbody></table></div>`;
  $('#newH').onclick = () => newHotel();
  $('#hs').oninput = e => { const q = e.target.value.toLowerCase(); $$('#ht tbody tr').forEach(r => { r.hidden = !r.textContent.toLowerCase().includes(q); }); };
  $$('#ht [data-f]').forEach(inp => inp.onchange = safely(async () => {
    const id = inp.closest('tr').dataset.h;
    await api(`/api/super/hotels/${id}`, { method: 'PUT', body: { [inp.dataset.f]: inp.value } });
    toast('Updated'); await load();
  }));
  $$('[data-open]').forEach(b => b.onclick = safely(async () => {
    if (!confirm('Open this restaurant\'s dashboard? You will be signed in as the owner in this browser (sign in to /admin again afterwards).')) return;
    await api(`/api/super/hotels/${b.dataset.open}/login`, { body: {} }); window.open('/dashboard', '_blank');
  }));
  $$('[data-more]').forEach(b => b.onclick = () => more(H.find(h => h.id === +b.dataset.more)));
}
function more(h) {
  const dt = ms => ms ? new Date(+ms).toLocaleString('en-IN') : '—';
  openDlg(esc(h.name), `<p class="muted small" style="margin:0">Joined ${esc(h.created_at.slice(0, 10))} · short link <span class="code">${esc(h.slug)}</span>${h.self_signup ? ' · self sign-up' : ''}</p>
    <table class="t small"><tbody>
      <tr><td>Billing state</td><td>${esc(h.billing?.state || '')}</td></tr><tr><td>Trial</td><td>${dt(h.trial_started_at)} to ${dt(h.trial_ends_at)}</td></tr>
      <tr><td>Subscription</td><td>${esc(h.subscription_status || '—')} · payment ${esc(h.payment_status || '—')} · ${esc(h.plan_code || '')}</td></tr>
      <tr><td>Paid period / renewal</td><td>${dt(h.current_period_start)} to ${dt(h.current_period_end)}</td></tr>
      <tr><td>Cancellation</td><td>${h.cancel_at_period_end ? 'at period end' : h.cancelled_at ? 'cancelled ' + dt(h.cancelled_at) : '—'}</td></tr>
      <tr><td>Launch price lock</td><td>${dt(h.launch_locked_until)}</td></tr><tr><td>Last activity</td><td>${esc(h.last_activity || '—')}</td></tr></tbody></table>
    ${D.sandbox ? '' : `<label class="check"><input type="checkbox" id="exempt" name="exempt" autocomplete="off" ${h.billing_exempt ? 'checked' : ''}> Billed by arrangement (no trial limits, not counted in MRR)</label>
    <button class="btn" id="ext">Extend trial by 7 days</button>`}
    <label class="check"><input type="checkbox" id="demo" name="demo" autocomplete="off" ${h.demo_pay ? 'checked' : ''}> Allow demo (test) payments on this menu</label>
    <button class="btn" id="rp">Reset owner password</button>
    <button class="btn danger" id="del">Delete restaurant and all its data…</button>`);
  $('#exempt')?.addEventListener('change', safely(async e => { await api(`/api/super/hotels/${h.id}`, { method: 'PUT', body: { billing_exempt: e.target.checked } }); toast('Saved'); await load(); }));
  $('#ext')?.addEventListener('click', safely(async () => { await api(`/api/super/hotels/${h.id}`, { method: 'PUT', body: { extend_trial_days: 7 } }); toast('Trial extended'); dlg.close(); await load(); }));
  $('#demo').onchange = safely(async e => { await api(`/api/super/hotels/${h.id}`, { method: 'PUT', body: { demo_pay: e.target.checked } }); toast('Saved'); await load(); });
  $('#rp').onclick = safely(async () => {
    if (!confirm('Generate a new password for the owner?')) return;
    const r = await api(`/api/super/hotels/${h.id}/reset-password`, { body: {} });
    $('#rp').outerHTML = `<p class="banner">New login: <span class="code">${esc(r.email)}</span> / <span class="code">${esc(r.password)}</span><br>Send it to the owner now. It will not be shown again.</p>`;
  });
  $('#del').onclick = safely(async () => {
    const c = prompt(`This permanently deletes ${h.name}, its menu, tables and order history. Type DELETE to confirm.`);
    if (c !== 'DELETE') return;
    await api(`/api/super/hotels/${h.id}`, { method: 'DELETE', body: { confirm: c } }); dlg.close(); toast('Deleted'); await load();
  });
}
function newHotel(lead = {}) {
  openDlg('New restaurant', `<form id="nf" style="display:grid;gap:12px">
    <label>Restaurant name<input name="name" required autocomplete="organization" value="${esc(lead.hotel || '')}"></label>
    <label>Short link (letters, numbers, dashes)<input name="slug" placeholder="auto from name" pattern="[a-z0-9\\-]{3,}" autocomplete="off"></label>
    <div class="grid2"><label>Owner name<input name="ownerName" autocomplete="name" value="${esc(lead.name || '')}"></label><label>Owner phone<input name="phone" autocomplete="tel" value="${esc(lead.phone || '')}"></label></div>
    <label>Owner login email<input name="email" type="email" required autocomplete="email"></label>
    <div class="grid2"><label>City<input name="city" autocomplete="address-level2" value="${esc(lead.city || '')}"></label><label>Number of tables<input name="tables" type="number" min="0" max="100" value="10" autocomplete="off"></label></div>
    <p class="muted small" style="margin:0">One plan: ${money(D.plans.standard * 100)} a month, everything included. 30 days free to start.</p>
    <input type="hidden" name="leadId" value="${esc(lead.id || '')}" autocomplete="off">
    <button class="btn primary">Create with 30-day free trial</button></form>`);
  $('#nf').onsubmit = safely(async e => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    const r = await api('/api/super/hotels', { body: form });
    const phone = String(form.phone || '').replace(/\D/g, '').replace(/^(?=\d{10}$)/, '91'); // 10-digit Indian mobile -> 91XXXXXXXXXX
    $('#dlgBody').innerHTML = `<div class="dlg-head"><h2>Restaurant created</h2><button class="btn ghost sm" data-x>Close</button></div>
      <p>Send these details to the owner on WhatsApp:</p>
      <textarea readonly rows="7" id="msg" autocomplete="off">Welcome to Photographicode!\nDashboard: ${location.origin}/dashboard\nLogin: ${r.email}\nPassword: ${r.password}\nYour menu: ${location.origin}/m/${r.slug}\nYour website: ${location.origin}/h/${r.slug}\nPlease change your password after first login.</textarea>
      <div class="row"><button class="btn primary" id="cp">Copy message</button>
        ${phone ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${phone}?text=${encodeURIComponent('')}" id="wa">Send on WhatsApp</a>` : ''}
        <button class="btn ghost" id="od">Open their dashboard</button></div>
      <p class="muted small">Next: open their dashboard, add dishes, then print table QR codes from Tables &amp; QR.</p>`;
    $('#cp').onclick = () => { navigator.clipboard.writeText($('#msg').value); toast('Copied'); };
    if ($('#wa')) $('#wa').href = `https://wa.me/${phone}?text=${encodeURIComponent($('#msg').value)}`;
    $('#od').onclick = safely(async () => { await api(`/api/super/hotels/${r.id}/login`, { method: 'POST' }); window.open('/dashboard', '_blank', 'noopener'); });
    await load();
  });
}
function leads(main) {
  main.innerHTML = `<div class="top"><h1>Leads</h1></div><p class="muted small">Restaurants that asked for a demo on the website. Call them within a day.</p>
    <div class="card scroll">${D.leads.length ? `<table class="t"><thead><tr><th>When</th><th>Name</th><th>Restaurant</th><th>Phone</th><th>City</th><th>Message</th><th>Status</th><th></th></tr></thead><tbody>
    ${D.leads.map(l => `<tr><td class="small">${ago(l.created_at)}</td><td>${esc(l.name)}</td><td>${esc(l.hotel)}</td>
      <td>${l.phone ? `<a href="https://wa.me/${esc(l.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">${esc(l.phone)}</a>` : ''}</td><td>${esc(l.city)}</td><td class="small">${esc(l.message)}</td>
      <td><select data-lead="${l.id}" name="leadStatus" autocomplete="off" style="width:auto;min-height:32px">${['new', 'contacted', 'demo done', 'won', 'lost'].map(s => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td><button class="btn sm" data-convert="${l.id}">Create restaurant</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No leads yet.</p>'}</div>`;
  $$('[data-lead]').forEach(s => s.onchange = safely(async () => { await api(`/api/super/leads/${s.dataset.lead}`, { method: 'PUT', body: { status: s.value } }); toast('Saved'); await load(); }));
  $$('[data-convert]').forEach(b => b.onclick = () => newHotel(D.leads.find(l => l.id === +b.dataset.convert)));
}

boot();
