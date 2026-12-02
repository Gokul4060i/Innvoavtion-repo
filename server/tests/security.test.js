/** Regression tests for issues found in the Phase 3 security audit (see docs/SECURITY_AUDIT.md). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, checkout } from './helpers.js';

let ctx;
let world;
let a;
beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
  a = await agents(ctx.app);
});
afterAll(() => mongoose.disconnect());

const api = (p) => `/api/v1${p}`;
const codOrder = async (who = 'bob') => {
  const res = await checkout(a[who], { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses[who]._id });
  expect(res.status).toBe(201);
  return res.body.data.order;
};

describe('work assignment', () => {
  it('orders can only be assigned to staff whose role can process orders', async () => {
    const order = await codOrder();
    const toStock = await a.manager.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.inventory._id) });
    expect(toStock.status).toBe(400);
    const toCustomer = await a.manager.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.alice._id) });
    expect(toCustomer.status).toBe(400);
    const toPacker = await a.manager.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.fulfil2._id) });
    expect(toPacker.status).toBe(200);
    expect(toPacker.body.data.assignedToName || toPacker.body.data.assignedTo?.name).toBeTruthy();
  });

  it('a packer can release their own claim but not someone else’s', async () => {
    const order = await codOrder();
    expect((await a.fulfil.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.fulfil._id) })).status).toBe(200);
    expect((await a.fulfil2.post(api(`/orders/${order.id}/assign`)).send({ userId: null })).status).toBe(409);
    expect((await a.fulfil2.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.fulfil2._id) })).status).toBe(409);
    expect((await a.fulfil.post(api(`/orders/${order.id}/assign`)).send({ userId: null })).status).toBe(200);
    expect((await ctx.models.Order.findById(order.id)).assignedTo).toBeNull();
    // A packer still can't hand an order to a colleague.
    expect((await a.fulfil.post(api(`/orders/${order.id}/assign`)).send({ userId: String(world.users.fulfil2._id) })).status).toBe(403);
  });

  it('returns can only be assigned to staff who handle returns', async () => {
    const order = await codOrder('alice');
    await ctx.models.Order.updateOne({ _id: order.id }, { status: 'delivered', $push: { timeline: { status: 'delivered', at: new Date() } } });
    const ret = await a.alice.post(api('/returns')).send({ orderId: order.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Damaged in transit' });
    expect(ret.status).toBe(201);
    const id = ret.body.data.id;
    expect((await a.manager.post(api(`/returns/${id}/assign`)).send({ userId: String(world.users.fulfil._id) })).status).toBe(400);
    expect((await a.manager.post(api(`/returns/${id}/assign`)).send({ userId: String(world.users.support._id) })).status).toBe(200);
  });
});

describe('payments', () => {
  it('never accepts a Razorpay signature on its own when the gateway client is unavailable', async () => {
    const { setRazorpayClient } = await import('../src/services/razorpay.js');
    setRazorpayClient(null);
    try {
      const res = await a.alice.post(api('/payments/razorpay/verify')).send({ orderId: String(new mongoose.Types.ObjectId()), razorpay_order_id: 'order_x', razorpay_payment_id: 'pay_x', razorpay_signature: 'sig' });
      expect(res.status).toBe(503);
    } finally {
      setRazorpayClient(ctx.gateway);
    }
  });
});

describe('coupons', () => {
  it('a once-per-customer code cannot be used twice by racing two checkouts', async () => {
    await ctx.models.Order.deleteMany({ user: world.users.alice._id });
    await a.alice.delete(api('/cart'));
    await a.alice.post(api('/cart/items')).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    expect((await a.alice.put(api('/cart/coupon')).send({ code: 'WELCOME10' })).status).toBe(200);
    const body = (k) => ({ addressId: String(world.addresses.alice._id), paymentMethod: 'cod', checkoutKey: `race-key-${k}` });
    const results = await Promise.all([1, 2, 3].map((k) => a.alice.post(api('/orders')).send(body(k))));
    const used = await ctx.models.Order.countDocuments({ user: world.users.alice._id, couponCode: 'WELCOME10' });
    expect(used).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it('the per-customer counter is enforced inside the transaction on its own (second layer behind the cart lock)', async () => {
    // Simulate a use committed by a concurrent request that the pre-check could not see yet.
    await ctx.models.Coupon.create({ code: 'ONCEEACH', description: 'Once each', type: 'fixed', value: 50, startsAt: new Date(Date.now() - 86400000), perCustomerLimit: 1 });
    const coupon = await ctx.models.Coupon.findOne({ code: 'ONCEEACH' });
    await ctx.models.CouponUsage.create({ coupon: coupon._id, user: world.users.bob._id, used: 1 });
    const res = await checkout(a.bob, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.bob._id, coupon: 'ONCEEACH' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/already used/);
    expect((await ctx.models.Coupon.findById(coupon._id)).used).toBe(0); // rolled back
  });

  it('cancelling the order gives the customer their coupon use back', async () => {
    const order = await ctx.models.Order.findOne({ user: world.users.alice._id, couponCode: 'WELCOME10' });
    expect((await a.alice.post(api(`/orders/mine/${order._id}/cancel`)).send({ reason: 'Changed my mind' })).status).toBe(200);
    const usage = await ctx.models.CouponUsage.findOne({ user: world.users.alice._id });
    expect(usage.used).toBe(0);
    const again = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id, coupon: 'WELCOME10' });
    expect(again.status).toBe(201);
  });
});

describe('request handling', () => {
  it('ignores malformed X-Request-Id values instead of echoing them', async () => {
    const good = await a.anon.get(api('/categories')).set('X-Request-Id', 'abc-123');
    expect(good.headers['x-request-id']).toBe('abc-123');
    const bad = await a.anon.get(api('/categories')).set('X-Request-Id', '<script>alert(1)</script>');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
