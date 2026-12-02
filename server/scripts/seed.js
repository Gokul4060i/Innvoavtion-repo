/**
 * Seed the database.
 *
 *   npm run seed                 # settings, roles, catalogue, coupons, homepage + first admin
 *   npm run seed -- --demo       # also demo staff, customers and orders (for local testing only)
 *   npm run seed -- --reset      # DROP all collections first (refuses in production)
 *
 * Credentials come from the environment — nothing is hard-coded:
 *   SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD   (required; password must meet the policy)
 *   SEED_DEMO_PASSWORD                      (required with --demo; shared by demo accounts)
 */
import fs from 'node:fs';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { env } from '../src/config/env.js';
import { connectDb, disconnectDb, syncIndexes } from '../src/config/db.js';
import {
  User, StaffRole, EmployeeProfile, Category, Product, Inventory, StockMovement, Coupon, HomepageContent, BusinessSettings, Address, Order, Payment, Review, Counter, Task, SupportTicket,
} from '../src/models/index.js';
import { recalcRating } from '../src/modules/catalog/catalog.routes.js';

const args = new Set(process.argv.slice(2));
const data = JSON.parse(fs.readFileSync(new URL('./data/catalog.json', import.meta.url)));
const DAY = 86400000;
const log = (...m) => console.log('•', ...m);

const policy = (pw) => typeof pw === 'string' && pw.length >= 10 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
function requireSecret(name) {
  const v = process.env[name];
  if (!policy(v)) {
    console.error(`\n${name} must be set to a password of at least 10 characters with letters and numbers.\n`);
    process.exit(1);
  }
  return v;
}

export const DEFAULT_ROLES = [
  { name: 'Store Manager', area: 'admin', description: 'Runs day-to-day operations. Cannot change employees, roles or settings.', permissions: ['dashboard.view', 'products.view', 'products.manage', 'categories.manage', 'content.manage', 'orders.view', 'orders.manage', 'orders.process', 'inventory.view', 'inventory.update', 'customers.view', 'returns.manage', 'support.manage', 'reviews.moderate', 'coupons.manage', 'reports.view', 'audit.view', 'tasks.view'] },
  { name: 'Fulfilment', area: 'staff', description: 'Packs and dispatches orders.', permissions: ['tasks.view', 'orders.process', 'inventory.view'] },
  { name: 'Inventory', area: 'staff', description: 'Receives stock and keeps counts accurate.', permissions: ['tasks.view', 'inventory.view', 'inventory.update', 'products.view'] },
  { name: 'Customer Support', area: 'staff', description: 'Handles returns and customer tickets.', permissions: ['tasks.view', 'returns.manage', 'support.manage'] },
];

async function seedBase() {
  await BusinessSettings.updateOne(
    { key: 'business' },
    {
      $setOnInsert: {
        key: 'business',
        business: { storeName: 'Brightnest', legalName: 'Brightnest Home Essentials', email: 'hello@brightnest.example', phone: '+91 98765 43210', address: 'Update in Settings → Business', lowStockThreshold: 15 },
        shipping: { freeShippingThreshold: 999, flatRate: 79, expressRate: 149, processingDays: 2, zones: [{ name: 'South India', etaDays: '2–4', enabled: true }, { name: 'Rest of India', etaDays: '4–7', enabled: true }, { name: 'North-East & islands', etaDays: '6–10', enabled: false }] },
      },
    },
    { upsert: true },
  );
  await HomepageContent.updateOne({ key: 'home' }, { $setOnInsert: { key: 'home', ...data.homeContent } }, { upsert: true });
  for (const r of DEFAULT_ROLES) await StaffRole.updateOne({ name: r.name }, { $setOnInsert: r }, { upsert: true });
  log('settings, homepage content and staff roles');

  const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!email) {
    console.error('\nSEED_ADMIN_EMAIL is required.\n');
    process.exit(1);
  }
  if (await User.exists({ email })) log(`admin ${email} already exists — password unchanged`);
  else {
    const password = requireSecret('SEED_ADMIN_PASSWORD');
    await User.create({ name: process.env.SEED_ADMIN_NAME || 'Store Owner', email, role: 'admin', passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS) });
    log(`admin ${email} created`);
  }
}

async function seedCatalog() {
  if (await Product.estimatedDocumentCount()) return log('catalogue already present — skipped');
  const catIds = {};
  for (const c of data.categories) {
    const { key, ...rest } = c;
    catIds[key] = (await Category.create(rest))._id;
  }
  let units = 0;
  for (const p of data.products) {
    const { key, categoryKey, isNew, variants, ...rest } = p; // eslint-disable-line no-unused-vars
    const prod = await Product.create({ ...rest, category: catIds[categoryKey], isNewArrival: isNew, status: p.status || 'active', variants: variants.map(({ stock, ...v }) => v) }); // eslint-disable-line no-unused-vars
    for (const [i, v] of prod.variants.entries()) {
      const stock = variants[i].stock;
      units += stock;
      await Inventory.create({ product: prod._id, variantId: v._id, sku: v.sku, onHand: stock, lowStockThreshold: 15 });
      if (stock) await StockMovement.create({ product: prod._id, variantId: v._id, sku: v.sku, productName: prod.name, variantLabel: Object.values(variants[i].options).join(' · '), type: 'initial', quantity: stock, balanceAfter: stock, note: 'Opening stock (seed)' });
    }
  }
  const now = Date.now();
  for (const c of data.coupons) {
    await Coupon.create({ ...c, startsAt: new Date(now - 30 * DAY), endsAt: c.code === 'DIWALI250' ? new Date(now - 2 * DAY) : c.code === 'BULK15' ? null : new Date(now + 90 * DAY) });
  }
  log(`${data.categories.length} categories, ${data.products.length} products (${units} units), ${data.coupons.length} coupons`);
}

/** Demo people + realistic order history for local development. Never run in production. */
async function seedDemo() {
  if (env.isProd) throw new Error('Refusing to create demo accounts in production.');
  if (await User.exists({ email: 'ananya.iyer@example.com' })) return log('demo data already present — skipped');
  const pw = await bcrypt.hash(requireSecret('SEED_DEMO_PASSWORD'), env.BCRYPT_ROUNDS);
  const roles = Object.fromEntries((await StaffRole.find().lean()).map((r) => [r.name, r._id]));
  const staff = [
    ['Suresh Menon', 'suresh@brightnest.example', 'Store Manager', 'Store Manager'],
    ['Priya Nair', 'priya@brightnest.example', 'Fulfilment', 'Fulfilment Lead'],
    ['Arjun Das', 'arjun@brightnest.example', 'Inventory', 'Inventory Associate'],
    ['Meera Thomas', 'meera@brightnest.example', 'Customer Support', 'Customer Support'],
  ];
  const staffUsers = {};
  for (const [name, email, role, title] of staff) {
    const u = await User.create({ name, email, role: 'employee', passwordHash: pw });
    await EmployeeProfile.create({ user: u._id, staffRole: roles[role], title });
    staffUsers[role] = u;
  }

  const names = ['Ananya Iyer', 'Rohan Kapoor', 'Sneha Pillai', 'Vikram Rao', 'Fatima Sheikh', 'Joseph Mathew', 'Lakshmi Krishnan', 'Aditya Verma', 'Neha Joshi', 'Deepa Varghese'];
  const cities = [['Chennai', 'Tamil Nadu', '600020'], ['Bengaluru', 'Karnataka', '560038'], ['Kochi', 'Kerala', '682020'], ['Mumbai', 'Maharashtra', '400050'], ['Hyderabad', 'Telangana', '500034']];
  const customers = [];
  for (const [i, name] of names.entries()) {
    const [first, last] = name.toLowerCase().split(' ');
    const u = await User.create({ name, email: `${first}.${last}@example.com`, role: 'customer', passwordHash: pw, phone: `+91 98${String(10000000 + i * 7919).slice(0, 8)}`, createdAt: new Date(Date.now() - (200 - i * 15) * DAY) });
    const [city, state, postalCode] = cities[i % cities.length];
    const addr = await Address.create({ user: u._id, label: 'Home', name, phone: u.phone, line1: `${12 + i * 7}, Temple Street`, city, state, postalCode, isDefault: true });
    customers.push({ u, addr });
  }

  // Orders: deterministic spread over 60 days. Stock is decremented to match.
  const products = await Product.find({ status: 'active' }).lean();
  let seq = 10480;
  const pick = (arr, n) => arr[n % arr.length];
  const orders = [];
  for (let i = 0; i < 36; i++) {
    const { u, addr } = customers[i % customers.length];
    const age = Math.floor((i * 61) / 36);
    const placedAt = new Date(Date.now() - age * DAY - (i % 9) * 3600000);
    const p = i % 3 === 0 ? products[0] : pick(products, i * 5);
    const v = pick(p.variants, i);
    const qty = 1 + (i % 2);
    const inv = await Inventory.findOneAndUpdate({ variantId: v._id, onHand: { $gte: qty } }, { $inc: { onHand: -qty } }, { returnDocument: 'after' });
    if (!inv) continue;
    const subtotal = v.price * qty;
    const shipping = subtotal >= 999 ? 0 : 79;
    const status = age <= 1 ? 'processing' : age <= 3 ? pick(['packed', 'shipped'], i) : i % 11 === 0 ? 'cancelled' : 'delivered';
    const cod = i % 4 === 0;
    const flow = ['pending', 'processing', 'packed', 'shipped', 'delivered'];
    const reached = status === 'cancelled' ? ['pending', 'cancelled'] : flow.slice(cod ? 0 : 0, flow.indexOf(status) + 1);
    const timeline = reached.map((s, k) => ({ status: s, label: { pending: 'Order placed', processing: 'Order confirmed — preparing', packed: 'Packed and ready for dispatch', shipped: 'Handed to courier', delivered: 'Delivered', cancelled: 'Order cancelled' }[s], at: new Date(placedAt.getTime() + k * 26 * 3600000) }));
    const paid = status !== 'cancelled' && (!cod || status === 'delivered');
    const order = await Order.create({
      number: `BN-${++seq}`,
      user: u._id,
      customerName: u.name,
      customerEmail: u.email,
      items: [{ product: p._id, variantId: v._id, name: p.name, variantLabel: Object.values(v.options).join(' · '), sku: v.sku, tone: p.tone, unitPrice: v.price, quantity: qty, lineTotal: subtotal }],
      subtotal,
      shipping,
      codFee: cod ? 30 : 0,
      discount: 0,
      total: subtotal + shipping + (cod ? 30 : 0),
      status,
      paymentMethod: cod ? 'cod' : 'razorpay',
      paymentStatus: status === 'cancelled' ? 'cancelled' : paid ? 'paid' : 'pending',
      shippingAddress: { name: addr.name, phone: addr.phone, line1: addr.line1, line2: '', city: addr.city, state: addr.state, postalCode: addr.postalCode },
      courier: ['shipped', 'delivered'].includes(status) ? 'Delhivery' : undefined,
      trackingNumber: ['shipped', 'delivered'].includes(status) ? `DLV${70000000 + i * 1031}IN` : undefined,
      assignedTo: status === 'packed' ? staffUsers.Fulfilment._id : null,
      timeline,
      placedAt,
      createdAt: placedAt,
    });
    if (status === 'cancelled') await Inventory.updateOne({ variantId: v._id }, { $inc: { onHand: qty } });
    else await StockMovement.create({ product: p._id, variantId: v._id, sku: v.sku, productName: p.name, type: 'sale', quantity: -qty, balanceAfter: inv.onHand, reference: order.number, note: `Order ${order.number} (seed)`, createdAt: placedAt });
    await Payment.create({ order: order._id, user: u._id, provider: cod ? 'cod' : 'razorpay', amount: order.total, status: status === 'cancelled' ? 'cancelled' : paid ? 'captured' : 'pending', providerOrderId: cod ? undefined : `order_seed${i}`, providerPaymentId: cod || !paid ? undefined : `pay_seed${i}`, capturedAt: paid ? placedAt : undefined });
    orders.push(order);
  }
  await Counter.updateOne({ _id: 'order' }, { seq }, { upsert: true });

  const bodies = [
    ['Replaced paper towels completely', 'We used to go through a roll every two days. Months in, these still look new after weekly washes.', 5],
    ['Brilliant on glass', 'No streaks on the balcony doors with just water. Did not expect that at all.', 5],
    ['Good, but wash separately', 'Works great. Took a while to learn not to wash them with towels — lint sticks.', 4],
    ['Thick and absorbent', 'Much denser than supermarket cloths and wrings out well.', 4],
    ['Decent value', 'Slightly pricier than I hoped but they clearly last.', 3],
  ];
  const reviewed = new Set();
  for (const [k, o] of orders.filter((x) => x.status === 'delivered').entries()) {
    const key = `${o.user}:${o.items[0].product}`;
    if (reviewed.has(key)) continue;
    reviewed.add(key);
    const [title, body, rating] = bodies[k % bodies.length];
    await Review.create({ product: o.items[0].product, productName: o.items[0].name, user: o.user, customerName: o.customerName, rating, title, body, verified: true, status: k % 6 === 5 ? 'pending' : 'approved' });
  }
  for (const p of products) await recalcRating(p._id);

  await Task.create([
    { title: 'Receive inbound: 500 microfibre cloths (Sage)', description: 'Supplier PO-2291. Count and record as a restock.', type: 'restock', assignee: staffUsers.Inventory._id, priority: 'high', dueAt: new Date(Date.now() + DAY) },
    { title: 'Cycle count: Kitchen Care shelf', type: 'stock_count', assignee: staffUsers.Inventory._id, dueAt: new Date(Date.now() + 2 * DAY) },
    { title: 'Pack today’s confirmed orders', type: 'pack_order', assignee: staffUsers.Fulfilment._id, priority: 'high', dueAt: new Date(Date.now() + 0.5 * DAY) },
  ]);
  await SupportTicket.create({ number: 'SUP-3100', name: customers[1].u.name, email: customers[1].u.email, customer: customers[1].u._id, subject: 'Can I change my delivery address?', priority: 'high', messages: [{ from: 'customer', author: customers[1].u.name, text: 'I moved last week — can you send my order to my new flat instead?' }] });
  await Counter.updateOne({ _id: 'ticket' }, { seq: 3100 }, { upsert: true });
  log(`demo: ${staff.length} staff, ${customers.length} customers, ${orders.length} orders, ${reviewed.size} reviews`);
  log('demo sign-ins use SEED_DEMO_PASSWORD — e.g. ananya.iyer@example.com, suresh@brightnest.example, priya@brightnest.example');
}

try {
  await connectDb(env.MONGODB_URI);
  await syncIndexes(); // always, even where SYNC_INDEXES=false (Vercel)
  if (args.has('--reset')) {
    if (env.isProd) throw new Error('--reset is disabled in production.');
    for (const c of await mongoose.connection.db.collections()) await c.deleteMany({});
    log('all collections emptied');
  }
  await seedBase();
  await seedCatalog();
  if (args.has('--demo')) await seedDemo();
  log('done');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
