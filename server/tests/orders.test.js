import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, checkout } from './helpers.js';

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
const stock = async () => (await ctx.models.Inventory.findOne({ variantId: world.v6._id })).onHand;
const place = async (opts = {}) => (await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, quantity: 2, addressId: world.addresses.alice._id, ...opts })).body.data.order;

async function deliver(orderId) {
  for (const [status, extra] of [['packed'], ['shipped', { courier: 'Delhivery', trackingNumber: 'DLV123' }], ['delivered']]) {
    const r = await a.fulfil.post(api(`/orders/${orderId}/status`)).send({ status, ...extra });
    expect(r.status, `${status}: ${JSON.stringify(r.body)}`).toBe(200);
  }
}

describe('fulfilment workflow', () => {
  it('packer claims, packs, dispatches (tracking required) and delivers; COD is marked paid on delivery', async () => {
    const o = await place();
    const noTracking = await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'packed' });
    expect(noTracking.status).toBe(200);
    expect(noTracking.body.data.assignedTo.name).toBe('Packer');
    const ship = await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'shipped' });
    expect(ship.status).toBe(400);
    await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'shipped', courier: 'Delhivery', trackingNumber: 'DLV1' });
    const done = await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'delivered' });
    expect(done.body.data).toMatchObject({ status: 'delivered', paymentStatus: 'paid' });
    const track = await a.alice.get(api(`/orders/mine/${o.id}`));
    expect(track.body.data.timeline.map((t) => t.status)).toEqual(['pending', 'processing', 'packed', 'shipped', 'delivered']);
    expect(track.body.data.trackingNumber).toBe('DLV1');
  });

  it('dispatch stores a courier tracking link built from Settings and emails it; unknown templates give no link', async () => {
    const put = await a.admin.put(api('/settings/shipping')).send({ couriers: [{ name: 'Delhivery', trackingUrl: 'https://track.example.in/awb/{tracking}' }, { name: 'Local Runner', trackingUrl: '' }] });
    expect(put.status).toBe(200);
    expect((await a.admin.put(api('/settings/shipping')).send({ couriers: [{ name: 'Bad', trackingUrl: 'javascript:alert(1)' }] })).status).toBe(400);
    const o = await place();
    await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'packed' });
    ctx.outbox.length = 0;
    expect((await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'shipped', courier: 'Delhivery', trackingNumber: 'AB-12_3' })).status).toBe(200);
    const mine = await a.alice.get(api(`/orders/mine/${o.id}`));
    expect(mine.body.data.trackingUrl).toBe('https://track.example.in/awb/AB-12_3');
    // Emails go out after the response (notifications run in the background), so wait for it.
    const mail = await vi.waitFor(() => {
      const m = ctx.outbox.find((x) => x.template === 'orderShipped');
      if (!m) throw new Error('email not sent yet');
      return m;
    });
    expect(mail.text).toContain('https://track.example.in/awb/AB-12_3');
    const o2 = await place();
    await a.fulfil.post(api(`/orders/${o2.id}/status`)).send({ status: 'packed' });
    await a.fulfil.post(api(`/orders/${o2.id}/status`)).send({ status: 'shipped', courier: 'Local Runner', trackingNumber: 'LR9' });
    expect((await a.alice.get(api(`/orders/mine/${o2.id}`))).body.data.trackingUrl).toBeNull();
  });

  it('customers get an order confirmation email with the order number and total', async () => {
    ctx.outbox.length = 0;
    const o = await place();
    await new Promise((r) => setTimeout(r, 50)); // notifications are fire-and-forget
    // Emails go out after the response (notifications run in the background), so wait for it.
    const mail = await vi.waitFor(() => {
      const m = ctx.outbox.find((x) => x.template === 'orderPlaced');
      if (!m) throw new Error('email not sent yet');
      return m;
    });
    expect(mail.to).toBe('alice@test.dev');
    expect(mail.subject).toContain(o.number);
    expect(mail.text).toContain(`₹${o.total.toLocaleString('en-IN')}`);
  });

  it('rejects impossible transitions', async () => {
    const o = await place();
    const res = await a.manager.post(api(`/orders/${o.id}/status`)).send({ status: 'delivered' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('unpaid online orders cannot be pushed to processing by hand', async () => {
    const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id, paymentMethod: 'razorpay' });
    const r = await a.manager.post(api(`/orders/${res.body.data.order.id}/status`)).send({ status: 'processing' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PAYMENT_REQUIRED');
  });
});

describe('cancellation rules', () => {
  it('customers can cancel before packing; stock and coupon use are restored', async () => {
    const o = await place({ coupon: 'WELCOME10' });
    expect(await stock()).toBe(48);
    const res = await a.alice.post(api(`/orders/mine/${o.id}/cancel`)).send({ reason: 'Ordered by mistake' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'cancelled' });
    expect(await stock()).toBe(50);
    expect((await ctx.models.Coupon.findOne({ code: 'WELCOME10' })).used).toBe(0);
    expect(await ctx.models.StockMovement.countDocuments({ type: 'cancellation' })).toBe(1);
  });

  it('customers cannot cancel once packed; staff can until dispatch', async () => {
    const o = await place();
    await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'packed' });
    expect((await a.alice.post(api(`/orders/mine/${o.id}/cancel`)).send({})).status).toBe(409);
    expect((await a.fulfil.post(api(`/orders/${o.id}/cancel`)).send({ reason: 'x' })).status).toBe(403);
    expect((await a.manager.post(api(`/orders/${o.id}/cancel`)).send({ reason: 'Customer request' })).status).toBe(200);
    expect(await stock()).toBe(50);
  });

  it('shipped orders cannot be cancelled', async () => {
    const o = await place();
    await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'packed' });
    await a.fulfil.post(api(`/orders/${o.id}/status`)).send({ status: 'shipped', courier: 'Delhivery', trackingNumber: 'X1' });
    expect((await a.manager.post(api(`/orders/${o.id}/cancel`)).send({ reason: 'Too late' })).status).toBe(409);
  });

  it('cancelling twice does not restock twice', async () => {
    const o = await place();
    await a.alice.post(api(`/orders/mine/${o.id}/cancel`)).send({});
    expect((await a.alice.post(api(`/orders/mine/${o.id}/cancel`)).send({})).status).toBe(409);
    expect(await stock()).toBe(50);
  });
});

describe('returns', () => {
  it('only delivered orders inside the window can be returned, up to the purchased quantity', async () => {
    const o = await place();
    const early = await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Changed my mind' });
    expect(early.status).toBe(422);
    await deliver(o.id);
    const tooMany = await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 3 }], reason: 'Damaged' });
    expect(tooMany.status).toBe(422);
    expect((await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 2 }], reason: 'Damaged' })).status).toBe(201);
    const dup = await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Damaged' });
    expect(dup.status).toBe(422);
  });

  it('closes after the return window', async () => {
    const o = await place();
    await deliver(o.id);
    await ctx.models.Order.updateOne({ _id: o.id }, { $set: { 'timeline.$[t].at': new Date(Date.now() - 31 * 86400000) } }, { arrayFilters: [{ 't.status': 'delivered' }] });
    const res = await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Late' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('RETURN_WINDOW_CLOSED');
  });

  it('receive restocks; refund deducts the coupon share and marks the order returned', async () => {
    const o = await place({ coupon: 'WELCOME10' }); // 2 × 500, 10% off → total 900 + 30 COD fee
    await deliver(o.id);
    const r = (await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 2 }], reason: 'Damaged' })).body.data;
    expect((await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'approved' })).status).toBe(403); // must claim first
    expect((await a.support.post(api(`/returns/${r.id}/assign`)).send({ userId: String(world.users.support._id) })).status).toBe(200);
    expect((await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'refunded' })).status).toBe(409); // must receive first
    await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'approved' });
    const before = await stock();
    await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'received' });
    expect(await stock()).toBe(before + 2);
    const refunded = await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'refunded' });
    expect(refunded.body.data.refundAmount).toBe(900);
    const order = await ctx.models.Order.findById(o.id);
    expect(order.status).toBe('returned');
    expect(order.refundedAmount).toBe(900); // COD refunds are recorded as manual transfers
  });

  it('support staff only see returns that are theirs or unassigned', async () => {
    const o = await place();
    await deliver(o.id);
    const r = (await a.alice.post(api('/returns')).send({ orderId: o.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Damaged' })).body.data;
    await a.manager.post(api(`/returns/${r.id}/assign`)).send({ userId: String(world.users.manager._id) });
    const list = await a.support.get(api('/returns'));
    expect(list.body.data.map((x) => x.id)).not.toContain(r.id);
    expect((await a.support.post(api(`/returns/${r.id}/status`)).send({ status: 'approved' })).status).toBe(403);
  });
});

describe('reviews', () => {
  it('only customers with a delivered order can review, once per product', async () => {
    const early = await a.alice.post(api('/reviews')).send({ productId: String(world.product._id), rating: 5, title: 'Great', body: 'Really good cloths overall.' });
    expect(early.status).toBe(403);
    const o = await place();
    await deliver(o.id);
    const ok = await a.alice.post(api('/reviews')).send({ productId: String(world.product._id), rating: 5, title: 'Great', body: 'Really good cloths overall.' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.status).toBe('pending');
    expect((await a.alice.post(api('/reviews')).send({ productId: String(world.product._id), rating: 4, title: 'Again', body: 'Trying a second review.' })).status).toBe(409);
    await a.manager.patch(api(`/reviews/${ok.body.data.id}`)).send({ status: 'approved' });
    expect((await ctx.models.Product.findById(world.product._id))).toMatchObject({ rating: 5, reviewCount: 1 });
  });
});
