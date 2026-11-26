// Demo restaurant used by the showcase site ("Try live demo"). Created once on first run.
// Owner login: demo@kayal.in / kayal1234  ·  Guest QR links: /m/kayal-kitchen?t=kayal-t1 … t8
export function seed({ run, q, hashPw, tx }) {
  const menu = {
    'Breakfast': [
      ['Appam with Vegetable Stew', 'Lacy rice hoppers with a mild coconut-milk stew', 140, 1, 1],
      ['Puttu & Kadala Curry', 'Steamed rice cylinders with black chickpea curry', 110, 1, 0],
      ['Idiyappam & Egg Roast', 'String hoppers with spicy onion-tomato egg roast', 130, 0, 0],
    ],
    'Starters': [
      ['Kerala Beef Fry', 'Slow-roasted beef with coconut slivers and curry leaves', 220, 0, 1, 1],
      ['Kallummakkaya Fry', 'Malabar mussels tossed in spiced masala', 260, 0, 0, 1],
      ['Chemmeen Fry', 'Prawns fried with Kashmiri chilli and pepper', 320, 0, 0, 1],
      ['Banana Chips & Pazham Pori', 'Crisp chips and sweet banana fritters', 90, 1, 0],
    ],
    'Mains': [
      ['Karimeen Pollichathu', 'Pearl spot fish in masala, wrapped and roasted in banana leaf', 420, 0, 1, 1],
      ['Kerala Fish Curry Meals', 'Rice, fish curry, thoran, avial, pickle, papadam', 180, 0, 1],
      ['Malabar Chicken Biryani', 'Kaima rice, ghee, fried onions, raita', 240, 0, 1],
      ['Kappa & Meen Curry', 'Tapioca mash with fiery red fish curry', 190, 0, 0, 1],
      ['Veg Sadya (Sundays)', '18 dishes on a banana leaf with payasam', 250, 1, 0],
      ['Malabar Parotta', 'Flaky layered flatbread (per piece)', 25, 1, 0],
      ['Nadan Chicken Curry', 'Homestyle chicken in roasted coconut gravy', 200, 0, 0, 1],
    ],
    'Drinks': [
      ['Sulaimani', 'Spiced black tea with lemon', 30, 1, 0],
      ['Fresh Lime Soda', 'Sweet, salt or mixed', 60, 1, 0],
      ['Tender Coconut', 'Served chilled', 70, 1, 0],
      ['Mango Lassi', 'Alphonso mango and curd', 90, 1, 0],
    ],
    'Desserts': [
      ['Palada Payasam', 'Rice ada slow-cooked in milk and sugar', 90, 1, 1],
      ['Elaneer Pudding', 'Tender coconut pudding', 120, 1, 0],
    ],
  };
  tx(() => {
    const hid = Number(run(`INSERT INTO hotels(slug,name,status,plan,paid_until,theme,profile,settings) VALUES(?,?,?,?,date('now','+365 days'),?,?,?)`,
      'kayal-kitchen', 'Kayal Kitchen', 'active', 'pro',
      JSON.stringify({ preset: 'cloud', layout: 'list' }),
      JSON.stringify({
        tagline: 'Backwater flavours from Fort Kochi', cuisine: 'Kerala · Seafood', price_range: '₹₹',
        about: 'Family-run since 1998. Fresh catch from the Chinese nets every morning, coconut oil from our own village mill, and recipes from Ammachi\'s kitchen.',
        address: 'Princess Street, Fort Kochi, Kerala 682001', phone: '+91 98470 00000', whatsapp: '919847000000',
        hours: 'Mon–Sun · 7:30 am – 10:30 pm', instagram: 'kayalkitchen',
      }),
      JSON.stringify({ payment_mode: 'postpay', tax_pct: 5, allow_cash: true, demo_pay: true, accepting: true, upi_id: 'demo@ila', payee: 'Kayal Kitchen (demo)' }), // 'ila' is not a real UPI bank handle: no money can reach anyone
    ).lastInsertRowid);
    run("INSERT INTO users(hotel_id,email,name,pass,role) VALUES(?,?,?,?,'owner')", hid, 'demo@kayal.in', 'Demo Owner', hashPw('kayal1234'));
    for (let i = 1; i <= 8; i++) run('INSERT INTO dtables(hotel_id,label,token) VALUES(?,?,?)', hid, `Table ${i}`, `kayal-t${i}`);
    let cs = 0;
    for (const [cat, items] of Object.entries(menu)) {
      const cid = Number(run('INSERT INTO categories(hotel_id,name,sort) VALUES(?,?,?)', hid, cat, cs++).lastInsertRowid);
      items.forEach(([name, desc, price, veg, best, spicy], i) =>
        run('INSERT INTO items(hotel_id,category_id,name,description,price,veg,bestseller,spicy,sort) VALUES(?,?,?,?,?,?,?,?,?)',
          hid, cid, name, desc, price * 100, veg, best ? 1 : 0, spicy ? 1 : 0, i));
    }
  });
  if (!q("SELECT 1 x FROM leads")) run("INSERT INTO leads(name,hotel,phone,city,message) VALUES('Sample lead','Sea Breeze Cafe','+91 90000 00000','Kochi','Interested in QR ordering for 12 tables')");
}
