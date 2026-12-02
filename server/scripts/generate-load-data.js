/**
 * Fills a NON-production database with synthetic volume for performance testing:
 *   node --env-file=.env scripts/generate-load-data.js --customers 5000 --products 120 --orders 50000
 * Run `npm run seed -- --demo` against the same database first. Refuses to run in production
 * or against a database whose name doesn't contain "load" or "test" (to protect real data).
 */
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { env } from '../src/config/env.js';
import { connectDb } from '../src/config/db.js';
import { Product, Inventory, User, Order, Category } from '../src/models/index.js';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? Number(process.argv[i + 1]) : def;
};
const N = { customers: arg('customers', 5000), products: arg('products', 120), orders: arg('orders', 50000) };

if (env.isProd) throw new Error('Refusing to generate load data in production.');
await connectDb(env.MONGODB_URI);
const dbName = mongoose.connection.db.databaseName;
if (!/load|test/i.test(dbName)) throw new Error(`Refusing to write synthetic data into "${dbName}". Use a database named like brightnest_load.`);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const DAY = 86400000;

const base = await Product.find({ deletedAt: null }).lean();
const cats = await Category.find().lean();
const existing = await Product.countDocuments();
const toMake = Math.max(0, N.products - existing);
console.log(`products: creating ${toMake}`);
for (let i = 0; i < toMake; i++) {
  const b = pick(base);
  const n = existing + i;
  const variants = b.variants.map((v, j) => ({ sku: `LD${n}-${j}`, options: v.options, price: v.price + (n % 7) * 10, compareAtPrice: v.compareAtPrice, active: true }));
  const p = await Product.create({ ...b, _id: undefined, name: `${b.name} ${n}`, slug: `${b.slug}-${n}`, sku: `LD${n}`, category: pick(cats)._id, status: 'active', variants, reviewCount: 0, rating: 0, images: [] });
  await Inventory.insertMany(p.variants.map((v) => ({ product: p._id, variantId: v._id, sku: v.sku, onHand: 100000 })));
}

const hash = await bcrypt.hash('LoadTest-2026', 4);
const haveCustomers = await User.countDocuments({ role: 'customer' });
const custToMake = Math.max(0, N.customers - haveCustomers);
console.log(`customers: creating ${custToMake}`);
for (let i = 0; i < custToMake; i += 1000) {
  const batch = Array.from({ length: Math.min(1000, custToMake - i) }, (_, k) => ({ name: `Load Customer ${haveCustomers + i + k}`, email: `load${haveCustomers + i + k}@example.com`, role: 'customer', passwordHash: hash, status: 'active', createdAt: new Date(Date.now() - Math.random() * 365 * DAY) }));
  await User.collection.insertMany(batch);
}

const products = await Product.find({ status: 'active' }).lean();
const customers = await User.find({ role: 'customer' }, '_id name email').lean();
const haveOrders = await Order.countDocuments();
const ordersToMake = Math.max(0, N.orders - haveOrders);
console.log(`orders: creating ${ordersToMake}`);
const statuses = ['delivered', 'delivered', 'delivered', 'shipped', 'processing', 'packed', 'cancelled', 'pending'];
for (let i = 0; i < ordersToMake; i += 2000) {
  const batch = [];
  for (let k = 0; k < Math.min(2000, ordersToMake - i); k++) {
    const c = pick(customers);
    const lines = Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => {
      const p = pick(products);
      const v = pick(p.variants);
      const q = 1 + Math.floor(Math.random() * 3);
      return { product: p._id, variantId: v._id, name: p.name, variantLabel: Object.values(v.options || {}).join(' · '), sku: v.sku, unitPrice: v.price, quantity: q, lineTotal: v.price * q, taxRate: 18 };
    });
    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const shipping = subtotal >= 999 ? 0 : 79;
    const status = pick(statuses);
    const placedAt = new Date(Date.now() - Math.random() * 365 * DAY);
    const cod = Math.random() < 0.3;
    batch.push({
      number: `LD-${haveOrders + i + k}`,
      user: c._id,
      customerName: c.name,
      customerEmail: c.email,
      items: lines,
      subtotal,
      shipping,
      codFee: cod ? 30 : 0,
      discount: 0,
      tax: Math.round((subtotal + shipping) * (18 / 118)),
      taxLabel: 'GST',
      taxInclusive: true,
      total: subtotal + shipping + (cod ? 30 : 0),
      status,
      paymentMethod: cod ? 'cod' : 'razorpay',
      paymentStatus: status === 'pending' ? 'pending' : status === 'cancelled' ? 'cancelled' : 'paid',
      shippingAddress: { name: c.name, phone: '+91 98765 43210', line1: '1 Test Street', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', country: 'India' },
      shippingMethod: 'standard',
      timeline: [{ status, label: status, at: placedAt }],
      placedAt,
      createdAt: placedAt,
      updatedAt: placedAt,
    });
  }
  await Order.collection.insertMany(batch, { ordered: false });
  process.stdout.write('.');
}
console.log('\ndone', { products: await Product.countDocuments(), customers: await User.countDocuments({ role: 'customer' }), orders: await Order.countDocuments() });
await mongoose.disconnect();
