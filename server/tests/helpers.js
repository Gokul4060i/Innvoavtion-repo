/**
 * Test harness: boots the real app against the test replica set, resets data, creates one user
 * per role, and exposes logged-in supertest agents. The Razorpay client is replaced by a stub
 * (the workspace can't reach Razorpay); signatures are computed with the same HMAC scheme
 * Razorpay uses, so verification code runs for real.
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcrypt';

export const PASSWORD = 'Passw0rd-test';

export async function boot() {
  const { connectDb } = await import('../src/config/db.js');
  const { createApp } = await import('../src/app.js');
  const models = await import('../src/models/index.js');
  const razorpay = await import('../src/services/razorpay.js');
  const email = await import('../src/services/email.js');
  if (mongoose.connection.readyState !== 1) await connectDb(process.env.MONGODB_URI);
  const app = createApp();
  const gateway = makeGatewayStub();
  razorpay.setRazorpayClient(gateway);
  return { app, models, gateway, outbox: email.outbox };
}

export async function resetDb() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

/** Seeds settings, roles, one category, products and users for every role. */
export async function seedWorld({ models }) {
  const { User, StaffRole, EmployeeProfile, Category, Product, Inventory, BusinessSettings, Address, Coupon } = models;
  await BusinessSettings.create({ key: 'business' });
  const hash = await bcrypt.hash(PASSWORD, 4);
  const roles = {
    manager: await StaffRole.create({ name: 'Store Manager', area: 'admin', permissions: ['dashboard.view', 'products.view', 'products.manage', 'orders.view', 'orders.manage', 'orders.process', 'inventory.view', 'inventory.update', 'customers.view', 'returns.manage', 'reports.view', 'audit.view', 'coupons.manage', 'reviews.moderate'] }),
    fulfil: await StaffRole.create({ name: 'Fulfilment', area: 'staff', permissions: ['tasks.view', 'orders.process', 'inventory.view'] }),
    inventory: await StaffRole.create({ name: 'Inventory', area: 'staff', permissions: ['tasks.view', 'inventory.view', 'inventory.update'] }),
    support: await StaffRole.create({ name: 'Customer Support', area: 'staff', permissions: ['tasks.view', 'returns.manage', 'support.manage'] }),
  };
  const mk = async (name, email, role, staffRole) => {
    const u = await User.create({ name, email, role, passwordHash: hash });
    if (staffRole) await EmployeeProfile.create({ user: u._id, staffRole: staffRole._id, title: name });
    return u;
  };
  const users = {
    admin: await mk('Owner', 'owner@test.dev', 'admin'),
    manager: await mk('Manager', 'manager@test.dev', 'employee', roles.manager),
    fulfil: await mk('Packer', 'packer@test.dev', 'employee', roles.fulfil),
    fulfil2: await mk('Packer Two', 'packer2@test.dev', 'employee', roles.fulfil),
    inventory: await mk('Stock Keeper', 'stock@test.dev', 'employee', roles.inventory),
    support: await mk('Helper', 'support@test.dev', 'employee', roles.support),
    alice: await mk('Alice Customer', 'alice@test.dev', 'customer'),
    bob: await mk('Bob Customer', 'bob@test.dev', 'customer'),
  };
  const cat = await Category.create({ name: 'Cloths', slug: 'cloths' });
  const product = await Product.create({
    name: 'Microfibre Bundle',
    slug: 'microfibre-bundle',
    sku: 'BN-EMB',
    category: cat._id,
    shortDescription: 'Reusable cloths',
    status: 'active',
    variants: [
      { sku: 'BN-EMB-6', options: { 'Pack size': '6 cloths' }, price: 500 },
      { sku: 'BN-EMB-12', options: { 'Pack size': '12 cloths' }, price: 900 },
    ],
  });
  for (const [i, v] of product.variants.entries()) await Inventory.create({ product: product._id, variantId: v._id, sku: v.sku, onHand: i === 0 ? 50 : 3 });
  const addresses = {};
  for (const k of ['alice', 'bob']) {
    addresses[k] = await Address.create({ user: users[k]._id, name: users[k].name, phone: '+91 98765 43210', line1: '1 Test Street', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', isDefault: true });
  }
  const coupon = await Coupon.create({ code: 'WELCOME10', description: '10% off', type: 'percent', value: 10, startsAt: new Date(Date.now() - 86400000), perCustomerLimit: 1 });
  return { roles, users, category: cat, product, v6: product.variants[0], v12: product.variants[1], addresses, coupon };
}

export async function login(app, email, password = PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export async function agents(app) {
  const out = {};
  for (const [k, email] of Object.entries({ admin: 'owner@test.dev', manager: 'manager@test.dev', fulfil: 'packer@test.dev', fulfil2: 'packer2@test.dev', inventory: 'stock@test.dev', support: 'support@test.dev', alice: 'alice@test.dev', bob: 'bob@test.dev' })) {
    out[k] = await login(app, email);
  }
  out.anon = request(app);
  return out;
}

/** Fill a customer's cart and check out. Returns the response. */
export async function checkout(agent, { variantId, productId, quantity = 1, addressId, paymentMethod = 'cod', coupon, checkoutKey }) {
  await agent.delete('/api/v1/cart');
  const add = await agent.post('/api/v1/cart/items').send({ productId: String(productId), variantId: String(variantId), quantity });
  if (add.status !== 200) return add;
  if (coupon) {
    const c = await agent.put('/api/v1/cart/coupon').send({ code: coupon });
    if (c.status !== 200) return c;
  }
  return agent.post('/api/v1/orders').send({ addressId: String(addressId), paymentMethod, shippingMethod: 'standard', ...(checkoutKey && { checkoutKey }) });
}

export const sign = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

export function makeGatewayStub() {
  let n = 0;
  const stub = {
    orders: { created: [], payments: {} },
    paymentsById: {},
    refunds: [],
    failRefund: false,
  };
  stub.orders.create = async (body) => {
    const o = { id: `order_T${++n}`, amount: body.amount, currency: body.currency, receipt: body.receipt, status: 'created' };
    stub.orders.created.push(o);
    return o;
  };
  stub.orders.fetchPayments = async (orderId) => ({ items: stub.orders.payments[orderId] || [] });
  stub.payments = {
    fetch: async (id) => stub.paymentsById[id] || { id, status: 'failed' },
    refund: async (paymentId, body) => {
      if (stub.failRefund) throw Object.assign(new Error('gateway down'), { error: { description: 'gateway down' } });
      const r = { id: `rfnd_T${++n}`, payment_id: paymentId, amount: body.amount, status: 'pending' };
      stub.refunds.push(r);
      return r;
    },
    fetchRefund: async (_paymentId, refundId) => stub.refunds.find((x) => x.id === refundId) || { id: refundId, status: 'pending' },
  };
  /** Simulate the customer paying on Razorpay's page. */
  stub.pay = (orderId, { amount, status = 'captured' } = {}) => {
    const order = stub.orders.created.find((o) => o.id === orderId);
    const p = { id: `pay_T${++n}`, order_id: orderId, amount: amount ?? order.amount, status, method: 'upi' };
    stub.paymentsById[p.id] = p;
    (stub.orders.payments[orderId] ||= []).push(p);
    return p;
  };
  return stub;
}
