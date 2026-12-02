import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { boot, resetDb, seedWorld, agents, checkout, login, PASSWORD } from './helpers.js';

let ctx;
let world;
let a;
beforeAll(async () => {
  ctx = await boot();
});
beforeEach(async () => {
  await resetDb();
  world = await seedWorld(ctx);
  a = await agents(ctx.app);
});
afterAll(() => mongoose.disconnect());

const api = (p) => `/api/v1${p}`;
const stockOf = async (variantId) => (await ctx.models.Inventory.findOne({ variantId }).lean()).onHand;

describe('server-side pricing', () => {
  it('ignores prices, totals and discounts sent by the browser', async () => {
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 2, price: 1 });
    const res = await a.alice.post(api('/orders')).send({ addressId: String(world.addresses.alice._id), paymentMethod: 'cod', total: 1, discount: 999, items: [{ price: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.order).toMatchObject({ subtotal: 1000, shipping: 0, codFee: 30, discount: 0, total: 1030 });
    expect(res.body.data.order.items[0].price).toBe(500);
  });

  it('snapshots prices: later catalogue edits never change a placed order', async () => {
    const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id });
    await ctx.models.Product.updateOne({ _id: world.product._id, 'variants._id': world.v6._id }, { $set: { 'variants.$.price': 9999, name: 'Renamed' } });
    const order = (await a.alice.get(api(`/orders/mine/${res.body.data.order.id}`))).body.data;
    expect(order.items[0]).toMatchObject({ price: 500, name: 'Microfibre Bundle' });
  });

  it('adds shipping below the free threshold and enforces the COD limit', async () => {
    const small = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id });
    expect(small.body.data.order).toMatchObject({ subtotal: 500, shipping: 79, codFee: 30, total: 609 });
    const big = await checkout(a.bob, { productId: world.product._id, variantId: world.v6._id, quantity: 7, addressId: world.addresses.bob._id });
    expect(big.status).toBe(422);
    expect(big.body.error.code).toBe('COD_LIMIT');
  });
});

describe('stock consistency under concurrent checkout', () => {
  it('never oversells: 3 left, 12 shoppers at once → exactly 3 orders', async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    const shoppers = [];
    for (let i = 0; i < 12; i++) {
      const u = await ctx.models.User.create({ name: `Shopper ${i}`, email: `s${i}@test.dev`, role: 'customer', passwordHash: hash });
      const addr = await ctx.models.Address.create({ user: u._id, name: u.name, phone: '+91 98765 43210', line1: 'x', city: 'x', state: 'x', postalCode: '600001' });
      const agent = await login(ctx.app, u.email);
      await agent.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v12._id), quantity: 1 });
      shoppers.push({ agent, addr });
    }
    const results = await Promise.all(shoppers.map(({ agent, addr }) => agent.post(api('/orders')).send({ addressId: String(addr._id), paymentMethod: 'cod' })));
    const ok = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(3);
    expect(rejected).toHaveLength(9);
    expect(rejected.every((r) => r.body.error.code === 'INSUFFICIENT_STOCK')).toBe(true);
    expect(await stockOf(world.v12._id)).toBe(0);
    expect(await ctx.models.Order.countDocuments()).toBe(3);
    expect(await ctx.models.StockMovement.countDocuments({ type: 'sale', variantId: world.v12._id })).toBe(3);
    // Failed checkouts left nothing behind: no orphan payments, and carts kept their items.
    expect(await ctx.models.Payment.countDocuments()).toBe(3);
  });

  it('a failed checkout rolls back every write (transaction)', async () => {
    // Line 1 is fine, line 2 exceeds stock → whole order must fail with no stock taken from line 1.
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 2 });
    await ctx.models.Cart.updateOne({ user: world.users.alice._id }, { $push: { items: { product: world.product._id, variantId: world.v12._id, quantity: 3 } } });
    await ctx.models.Inventory.updateOne({ variantId: world.v12._id }, { onHand: 2 });
    const res = await a.alice.post(api('/orders')).send({ addressId: String(world.addresses.alice._id), paymentMethod: 'cod' });
    expect(res.status).toBe(409);
    expect(await stockOf(world.v6._id)).toBe(50);
    expect(await ctx.models.Order.countDocuments()).toBe(0);
    expect((await ctx.models.Cart.findOne({ user: world.users.alice._id })).items).toHaveLength(2);
  });

  it('double-submitting the same checkout creates one order', async () => {
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    const send = () => a.alice.post(api('/orders')).send({ addressId: String(world.addresses.alice._id), paymentMethod: 'cod', checkoutKey: 'checkout-key-123' });
    const [r1, r2] = await Promise.all([send(), send()]);
    expect([r1.status, r2.status].sort()).toEqual([200, 201].sort());
    expect(r1.body.data.order.id).toBe(r2.body.data.order.id);
    expect(await ctx.models.Order.countDocuments()).toBe(1);
    expect(await stockOf(world.v6._id)).toBe(49);
  });
});

describe('coupons', () => {
  const C = (over) => ({ description: 'test', type: 'percent', value: 10, startsAt: new Date(Date.now() - 86400000), ...over });

  it('applies a valid percentage coupon and counts its use', async () => {
    const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, quantity: 2, addressId: world.addresses.alice._id, coupon: 'welcome10' });
    expect(res.status).toBe(201);
    expect(res.body.data.order).toMatchObject({ subtotal: 1000, discount: 100, couponCode: 'WELCOME10' });
    expect((await ctx.models.Coupon.findOne({ code: 'WELCOME10' })).used).toBe(1);
  });

  it('rejects expired, not-yet-active, inactive, below-minimum and unknown codes', async () => {
    await ctx.models.Coupon.create([
      C({ code: 'OLD', endsAt: new Date(Date.now() - 1000), startsAt: new Date(Date.now() - 86400000 * 3) }),
      C({ code: 'SOON', startsAt: new Date(Date.now() + 86400000) }),
      C({ code: 'OFF', active: false }),
      C({ code: 'BIG', minOrder: 5000 }),
    ]);
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    const msg = async (code) => (await a.alice.put(api('/cart/coupon')).send({ code })).body.error?.message;
    expect(await msg('OLD')).toMatch(/expired/);
    expect(await msg('SOON')).toMatch(/not active yet/);
    expect(await msg('OFF')).toMatch(/not valid/);
    expect(await msg('BIG')).toMatch(/Add items worth ₹4500/);
    expect(await msg('NOPE')).toMatch(/not valid/);
  });

  it('enforces the per-customer limit', async () => {
    expect((await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id, coupon: 'WELCOME10' })).status).toBe(201);
    const again = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id, coupon: 'WELCOME10' });
    expect(again.status).toBe(400);
    expect(again.body.error.message).toMatch(/already used/);
  });

  it('a coupon expiring between cart and checkout is re-checked at checkout', async () => {
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    expect((await a.alice.put(api('/cart/coupon')).send({ code: 'WELCOME10' })).status).toBe(200);
    await ctx.models.Coupon.updateOne({ code: 'WELCOME10' }, { endsAt: new Date(Date.now() - 1000) });
    const res = await a.alice.post(api('/orders')).send({ addressId: String(world.addresses.alice._id), paymentMethod: 'cod' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('COUPON_INVALID');
    expect(await stockOf(world.v6._id)).toBe(50);
  });

  it('a global usage limit holds under concurrency', async () => {
    await ctx.models.Coupon.create(C({ code: 'ONEONLY', usageLimit: 1, perCustomerLimit: null }));
    for (const k of ['alice', 'bob']) {
      await a[k].post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
      await a[k].put(api('/cart/coupon')).send({ code: 'ONEONLY' });
    }
    const results = await Promise.all(['alice', 'bob'].map((k) => a[k].post(api('/orders')).send({ addressId: String(world.addresses[k]._id), paymentMethod: 'cod' })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await ctx.models.Coupon.findOne({ code: 'ONEONLY' })).used).toBe(1);
  });
});

describe('tax (Settings → Tax)', () => {
  const buy = (who = 'alice') => checkout(a[who], { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses[who]._id });

  it('tax-inclusive prices (default): GST is reported inside the total, never added', async () => {
    const res = await buy();
    expect(res.status).toBe(201);
    const o = res.body.data.order;
    // ₹500 item + ₹79 shipping + ₹30 COD fee, all at 18% inclusive → 76.27 + 16.63 = 92.9
    expect(o.total).toBe(609);
    expect(o.tax).toBe(93);
    expect(o.taxInclusive).toBe(true);
    expect(o.items[0].taxRate).toBe(18);
  });

  it('a product-level rate overrides the default and is snapshotted with its HSN code', async () => {
    await ctx.models.Product.updateOne({ _id: world.product._id }, { taxRate: 5, hsn: '6307' });
    const res = await buy();
    const o = res.body.data.order;
    expect(o.total).toBe(609);
    expect(o.tax).toBe(40); // 23.81 on the item at 5% + 16.63 on shipping/COD at 18%
    expect(o.items[0]).toMatchObject({ taxRate: 5, hsn: '6307' });
    await ctx.models.Product.updateOne({ _id: world.product._id }, { taxRate: null, hsn: '' });
  });

  it('tax-exclusive prices add tax on top, and the quote matches the order', async () => {
    const put = await a.admin.put(api('/settings/tax')).send({ enabled: true, label: 'GST', pricesIncludeTax: false, defaultRate: 18, shippingRate: 18 });
    expect(put.status).toBe(200);
    const quote = await a.anon.post(api('/cart/quote')).send({ items: [{ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 }], paymentMethod: 'cod' });
    expect(quote.body.data).toMatchObject({ subtotal: 500, shipping: 79, codFee: 30, tax: 110, total: 719, taxInclusive: false });
    const res = await buy();
    expect(res.body.data.order).toMatchObject({ total: 719, tax: 110, taxInclusive: false });
  });

  it('refunds on a tax-exclusive order include the returned item’s tax', async () => {
    await a.admin.put(api('/settings/tax')).send({ enabled: true, label: 'GST', pricesIncludeTax: false, defaultRate: 18, shippingRate: 18 });
    const res = await buy('bob');
    const o = res.body.data.order;
    await ctx.models.Order.updateOne({ _id: o.id }, { status: 'delivered', paymentStatus: 'paid', $push: { timeline: { status: 'delivered', at: new Date() } } });
    const ret = await a.bob.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Not as expected' });
    const id = ret.body.data.id;
    for (const status of ['approved', 'received', 'refunded']) {
      const r = await a.manager.post(api(`/returns/${id}/status`)).send({ status });
      expect(r.status, status).toBe(200);
    }
    const saved = await ctx.models.ReturnRequest.findById(id);
    expect(saved.refundAmount).toBe(590); // ₹500 + 18% tax; shipping and COD fee are not refunded
  });

  it('turning tax off removes it from new orders', async () => {
    await a.admin.put(api('/settings/tax')).send({ enabled: false, label: 'GST', pricesIncludeTax: true, defaultRate: 18, shippingRate: 18 });
    const res = await buy();
    expect(res.body.data.order).toMatchObject({ total: 609, tax: 0 });
    await a.admin.put(api('/settings/tax')).send({ enabled: true, label: 'GST', pricesIncludeTax: true, defaultRate: 18, shippingRate: 18 });
  });
});
