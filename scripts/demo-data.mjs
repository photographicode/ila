// Owner demo: rebuilds the Kayal Kitchen demo hotel's last 30 days so the dashboard, reports and Records look like a
// real restaurant's. Touches ONLY the kayal-kitchen hotel. Seeded random, so every reset looks the same.
// Used by POST /api/demo/reset (the /demo presenter page) and `npm run demo:reset`.
export const DEMO_SLUG = 'kayal-kitchen';
export const DEMO_STAFF = [ // shown on /demo; demo-only accounts
  { email: 'demo@kayal.in', name: 'Demo Owner', role: 'owner' },
  { email: 'ravi@kayal.in', name: 'Ravi (waiter)', role: 'staff' },
  { email: 'chef@kayal.in', name: 'Chef Suma', role: 'kitchen' },
];
export const DEMO_PASSWORD = 'kayal1234';
// Public sandbox super admin: sees and grants only sandbox hotels, wiped nightly (server.mjs nightlyReset).
export const DEMO_SUPER = { email: 'admin@demo.ila', name: 'Demo super admin', role: 'demo_super' };

function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const utc = d => d.toISOString().slice(0, 19).replace('T', ' '); // SQLite datetime('now') format

export function resetDemo({ q, all, run, tx, hashPw, audit }) {
  const h = q('SELECT * FROM hotels WHERE slug=?', DEMO_SLUG);
  if (!h) throw new Error('Demo hotel missing');
  const R = rng(20261125);
  const pick = a => a[Math.floor(R() * a.length)];
  const items = all('SELECT i.*, c.name cat FROM items i JOIN categories c ON c.id=i.category_id WHERE i.hotel_id=?', h.id);
  const byCat = c => items.filter(i => i.cat === c);
  const tables = all('SELECT * FROM dtables WHERE hotel_id=? ORDER BY id', h.id);
  const users = {};
  const s = JSON.parse(h.settings || '{}');
  const taxPct = +s.tax_pct || 0;

  tx(() => {
    for (const t of ['payments', 'orders', 'tabs', 'requests', 'audit']) run(`DELETE FROM ${t} WHERE hotel_id=?`, h.id);
    run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE hotel_id=? AND role<>'owner')", h.id);
    run("DELETE FROM users WHERE hotel_id=? AND role IN ('staff','kitchen')", h.id);
    for (const u of DEMO_STAFF) {
      const ex = q('SELECT id, hotel_id FROM users WHERE email=?', u.email);
      if (ex && ex.hotel_id !== h.id) throw new Error(`${u.email} belongs to another hotel`);
      if (ex) run('UPDATE users SET pass=?, name=?, role=? WHERE id=?', hashPw(DEMO_PASSWORD), u.name, u.role, ex.id);
      else run('INSERT INTO users(hotel_id,email,name,pass,role) VALUES(?,?,?,?,?)', h.id, u.email, u.name, hashPw(DEMO_PASSWORD), u.role);
      users[u.role] = q('SELECT id,hotel_id,email,name,role FROM users WHERE email=?', u.email);
    }
    run('UPDATE items SET available=1 WHERE hotel_id=?', h.id);
    run('UPDATE hotels SET settings=? WHERE id=?', JSON.stringify({ ...s, demo_pay: true, accepting: true, upi_id: 'demo@ila', payee: 'Kayal Kitchen (demo)' }), h.id); // fake UPI handle, see seed.mjs

    const now = new Date();
    const trail = []; // written in time order at the end, so the hash chain and the audit view read chronologically
    const log = (who, at, ...rest) => trail.push([at, who, rest]);
    // A menu that is looked after: two price rises and a sold-out afternoon show in the audit trail.
    const beef = items.find(i => /beef fry/i.test(i.name)), fish = items.find(i => /fish curry meals/i.test(i.name));
    const karimeen = items.find(i => /karimeen/i.test(i.name));

    for (let back = 29; back >= 0; back--) {
      const day = new Date(now); day.setDate(now.getDate() - back); day.setHours(0, 0, 0, 0);
      const at = hr => new Date(day.getTime() + hr * 36e5);
      const sunday = day.getDay() === 0, weekend = sunday || day.getDay() === 6;
      if (at(9.1) < now) log('owner', at(9.1), 'login', 'session', users.owner.id, null, null);
      if (back === 18 && beef) log('owner', at(9.3), 'item.update', 'item', beef.id, { name: beef.name, price: beef.price - 2000 }, { name: beef.name, price: beef.price });
      if (back === 9 && fish) log('owner', at(9.4), 'item.update', 'item', fish.id, { name: fish.name, price: fish.price - 1000 }, { name: fish.name, price: fish.price });
      if (back === 4 && karimeen) {
        log('kitchen', at(13.6), 'item.availability', 'item', karimeen.id, { available: true }, { available: false });
        log('kitchen', at(18.2), 'item.availability', 'item', karimeen.id, { available: false }, { available: true });
      }
      // Service windows (local hours): breakfast, lunch rush, evening tea, dinner rush.
      const windows = [[7.6, 10.5, weekend ? 5 : 3], [12.3, 15, sunday ? 14 : weekend ? 11 : 8], [16, 18.5, 3], [19.2, 22.2, weekend ? 13 : 9]];
      const slots = [];
      for (const [a, b, n] of windows) for (let k = 0; k < n + Math.floor(R() * 3); k++) slots.push(a + R() * (b - a));
      slots.sort((x, y) => x - y);
      let no = 0;
      for (const hr of slots) {
        const opened = at(hr);
        if (opened > now) break;
        const table = pick(tables);
        const lunch = hr > 12 && hr < 15.5;
        const pool = hr < 11 ? byCat('Breakfast').concat(byCat('Drinks'))
          : sunday && lunch ? items.filter(i => /sadya/i.test(i.name)).concat(byCat('Desserts'), byCat('Drinks'))
          : items.filter(i => !/sadya/i.test(i.name) && i.cat !== 'Breakfast');
        const live = back === 0 && now - opened < 75 * 6e4; // guests still at the table
        const tab = Number(run('INSERT INTO tabs(hotel_id,table_id,status,opened_at,last_at,closed_at) VALUES(?,?,?,?,?,?)',
          h.id, table.id, live ? 'open' : 'closed', utc(opened), utc(opened), live ? null : utc(new Date(opened.getTime() + (40 + R() * 35) * 6e4))).lastInsertRowid);
        const rounds = R() < 0.25 ? 2 : 1, ids = [];
        let total = 0;
        for (let r = 0; r < rounds; r++) {
          const when = new Date(opened.getTime() + r * (18 + R() * 15) * 6e4);
          if (when > now) break;
          const lines = new Map();
          for (let k = 0; k < 1 + Math.floor(R() * 4); k++) {
            const it = pick(pool.length ? pool : items);
            const l = lines.get(it.id) || { id: it.id, name: it.name, price: it.price, qty: 0, veg: it.veg, note: '' };
            l.qty += it.price < 5000 ? 1 + Math.floor(R() * 3) : 1; lines.set(it.id, l);
          }
          const ls = [...lines.values()], sub = ls.reduce((x, l) => x + l.price * l.qty, 0), tax = Math.round(sub * taxPct / 100);
          const cancelled = !live && R() < 0.03;
          const status = cancelled ? 'cancelled' : live ? (now - when < 12 * 6e4 ? 'accepted' : 'served') : 'served';
          const id = Number(run('INSERT INTO orders(hotel_id,tab_id,table_id,no,lines,note,subtotal,tax,total,status,paid,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            h.id, tab, table.id, ++no, JSON.stringify(ls), '', sub, tax, sub + tax, status, live || cancelled ? 0 : 1, utc(when)).lastInsertRowid);
          if (cancelled) log('staff', new Date(when.getTime() + 3 * 6e4), 'order.status', 'order', id, { status: 'placed' }, { status: 'cancelled' });
          else { ids.push(id); total += sub + tax; }
        }
        if (live || !ids.length) continue;
        const paidAt = new Date(opened.getTime() + (38 + R() * 30) * 6e4);
        const method = R() < 0.66 ? 'upi' : 'cash';
        const pid = Number(run("INSERT INTO payments(hotel_id,tab_id,order_ids,amount,method,status,created_at) VALUES(?,?,?,?,?,'paid',?)",
          h.id, tab, JSON.stringify(ids), total, method, utc(paidAt)).lastInsertRowid);
        if (method === 'upi') log('staff', paidAt, 'payment.confirm', 'payment', pid, { status: 'claimed' }, { status: 'paid' });
        log('staff', paidAt, 'tab.settle', 'tab', tab, { status: 'open', total }, { status: 'closed', paid: 'all', method });
      }
    }
    trail.sort((a, b) => a[0] - b[0]);
    for (const [at, who, rest] of trail) audit({ user: users[who], at: utc(at), req: { socket: { remoteAddress: '192.168.1.20' } } }, ...rest);
  });
  return { orders: q('SELECT COUNT(*) n FROM orders WHERE hotel_id=?', h.id).n, audit: q('SELECT COUNT(*) n FROM audit WHERE hotel_id=?', h.id).n };
}
