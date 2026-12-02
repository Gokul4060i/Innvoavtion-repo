import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, checkout, sign } from './helpers.js';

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
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const WH_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;

async function onlineOrder(qty = 2) {
  const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, quantity: qty, addressId: world.addresses.alice._id, paymentMethod: 'razorpay' });
  expect(res.status).toBe(201);
  return res.body.data;
}
const verify = (orderId, intent, payment, signature) =>
  a.alice.post(api('/payments/razorpay/verify')).send({ orderId, razorpay_order_id: intent.razorpayOrderId, razorpay_payment_id: payment.id, razorpay_signature: signature ?? sign(KEY_SECRET, `${intent.razorpayOrderId}|${payment.id}`) });

function webhook(event, entity, eventId = `evt_${Math.random().toString(36).slice(2)}`, secret = WH_SECRET) {
  const body = JSON.stringify({ event, created_at: Math.floor(Date.now() / 1000), payload: entity });
  return a.anon.post(api('/webhooks/razorpay')).set('content-type', 'application/json').set('x-razorpay-event-id', eventId).set('x-razorpay-signature', sign(secret, body)).send(body);
}

describe('Razorpay checkout', () => {
  it('creates a server-side gateway order for the server-computed amount and reserves stock', async () => {
    const { order, payment } = await onlineOrder();
    expect(order).toMatchObject({ status: 'pending', paymentStatus: 'pending', total: 1000 });
    expect(payment).toMatchObject({ provider: 'razorpay', keyId: 'rzp_test_key', amount: 100000, currency: 'INR' });
    expect(JSON.stringify(payment)).not.toContain(KEY_SECRET);
    expect(ctx.gateway.orders.created.at(-1)).toMatchObject({ amount: 100000, receipt: order.number });
    expect((await ctx.models.Inventory.findOne({ variantId: world.v6._id })).onHand).toBe(48);
  });

  it('never marks an order paid on a bad signature (e.g. a forged "success" from the browser)', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    const res = await verify(order.id, payment, p, 'deadbeef'.repeat(8));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('pending');
  });

  it('marks paid after signature + gateway verification, and replays are harmless', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    const first = await verify(order.id, payment, p);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ status: 'processing', paymentStatus: 'paid' });
    const replay = await verify(order.id, payment, p);
    expect(replay.status).toBe(200);
    const o = await ctx.models.Order.findById(order.id);
    expect(o.timeline.filter((t) => t.status === 'processing')).toHaveLength(1);
    expect((await ctx.models.Payment.findOne({ order: order.id })).status).toBe('captured');
  });

  it('rejects a valid signature for a payment that did not capture', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId, { status: 'failed' });
    const res = await verify(order.id, payment, p);
    expect(res.status).toBe(409);
    expect((await ctx.models.Order.findById(order.id)).status).toBe('pending');
  });

  it('refuses to mark paid when the captured amount differs from the order', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId, { amount: 100 });
    const res = await verify(order.id, payment, p);
    expect(res.status).toBe(400);
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('pending');
  });
});

describe('Razorpay webhooks', () => {
  it('rejects unsigned or wrongly-signed payloads', async () => {
    const { payment } = await onlineOrder();
    const bad = await webhook('payment.captured', { payment: { entity: { id: 'pay_x', order_id: payment.razorpayOrderId, amount: 100000 } } }, 'evt1', 'wrong-secret');
    expect(bad.status).toBe(400);
    const none = await a.anon.post(api('/webhooks/razorpay')).set('content-type', 'application/json').send('{"event":"payment.captured"}');
    expect(none.status).toBe(400);
  });

  it('payment.captured marks the order paid; redelivery of the same event is a no-op', async () => {
    const { order, payment } = await onlineOrder();
    const entity = { payment: { entity: { id: 'pay_W1', order_id: payment.razorpayOrderId, amount: 100000, method: 'upi' } } };
    const r1 = await webhook('payment.captured', entity, 'evt_same');
    expect(r1.status).toBe(200);
    expect((await ctx.models.Order.findById(order.id)).status).toBe('processing');
    const r2 = await webhook('payment.captured', entity, 'evt_same');
    expect(r2.status).toBe(200);
    expect(r2.body.data.duplicate).toBe(true);
    // Same payment, different event id (Razorpay sends both order.paid and payment.captured): still once.
    const r3 = await webhook('order.paid', entity, 'evt_other');
    expect(r3.body.data.outcome).toBe('duplicate');
    expect((await ctx.models.Order.findById(order.id)).timeline.filter((t) => t.status === 'processing')).toHaveLength(1);
    expect(await ctx.models.Notification.countDocuments({ type: 'payment_received' })).toBe(1);
  });

  it('a processing failure returns 500 and the retried delivery succeeds', async () => {
    const { order, payment } = await onlineOrder();
    const entity = { payment: { entity: { id: 'pay_R1', order_id: payment.razorpayOrderId, amount: 100000 } } };
    const original = ctx.models.Order.findById;
    ctx.models.Order.findById = () => {
      throw new Error('database blip');
    };
    const fail = await webhook('payment.captured', entity, 'evt_retry');
    ctx.models.Order.findById = original;
    expect(fail.status).toBe(500);
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('pending');
    const retry = await webhook('payment.captured', entity, 'evt_retry');
    expect(retry.status).toBe(200);
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('paid');
  });

  it('payment.failed leaves the order pending so the customer can retry', async () => {
    const { order, payment } = await onlineOrder();
    await webhook('payment.failed', { payment: { entity: { id: 'pay_F1', order_id: payment.razorpayOrderId, amount: 100000, error_description: 'Bank declined' } } });
    const o = await ctx.models.Order.findById(order.id);
    expect(o).toMatchObject({ status: 'pending', paymentStatus: 'failed' });
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    expect((await verify(order.id, payment, p)).body.data.paymentStatus).toBe('paid');
  });

  it('refund.processed completes a refund started by cancellation', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    await verify(order.id, payment, p);
    const cancel = await a.alice.post(api(`/orders/mine/${order.id}/cancel`)).send({});
    expect(cancel.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending' });
    const refund = ctx.gateway.refunds.at(-1);
    expect(refund).toMatchObject({ payment_id: p.id, amount: 100000 });
    await webhook('refund.processed', { refund: { entity: { id: refund.id, payment_id: p.id, amount: 100000 } } });
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('refunded');
    expect((await ctx.models.Payment.findOne({ order: order.id })).status).toBe('refunded');
  });

  it('a refund whose webhook never arrives is settled by the reconciliation job', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    await verify(order.id, payment, p);
    await a.alice.post(api(`/orders/mine/${order.id}/cancel`)).send({});
    const { reconcileRefunds } = await import('../src/services/payments.js');
    expect(await reconcileRefunds()).toBe(0); // too recent to chase yet
    ctx.gateway.refunds.at(-1).status = 'processed'; // Razorpay finished it; the webhook was lost
    expect(await reconcileRefunds({ olderThanMs: 0 })).toBe(1);
    expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('refunded');
    expect(await reconcileRefunds({ olderThanMs: 0 })).toBe(0); // nothing left to do
  });
});

describe('reservation expiry', () => {
  it('releases stock for unpaid online orders after the window', async () => {
    const { order } = await onlineOrder(5);
    const { releaseExpiredReservations } = await import('../src/services/orders.js');
    expect(await releaseExpiredReservations(new Date())).toBe(0); // not expired yet
    expect(await releaseExpiredReservations(new Date(Date.now() + 31 * 60000))).toBe(1);
    expect((await ctx.models.Order.findById(order.id)).status).toBe('cancelled');
    expect((await ctx.models.Inventory.findOne({ variantId: world.v6._id })).onHand).toBe(50);
  });

  it('does not cancel an order whose payment went through but whose webhook is late', async () => {
    const { order, payment } = await onlineOrder();
    ctx.gateway.pay(payment.razorpayOrderId);
    const { releaseExpiredReservations } = await import('../src/services/orders.js');
    await releaseExpiredReservations(new Date(Date.now() + 31 * 60000));
    expect((await ctx.models.Order.findById(order.id))).toMatchObject({ status: 'processing', paymentStatus: 'paid' });
  });

  it('a payment that arrives after expiry is refunded automatically', async () => {
    const { order, payment } = await onlineOrder();
    const { releaseExpiredReservations } = await import('../src/services/orders.js');
    await releaseExpiredReservations(new Date(Date.now() + 31 * 60000));
    await webhook('payment.captured', { payment: { entity: { id: 'pay_LATE', order_id: payment.razorpayOrderId, amount: 100000 } } });
    const o = await ctx.models.Order.findById(order.id);
    expect(o).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending' });
    expect(ctx.gateway.refunds.at(-1)).toMatchObject({ payment_id: 'pay_LATE', amount: 100000 });
  });

  it('records a gateway refund failure for an admin to retry', async () => {
    const { order, payment } = await onlineOrder();
    await verify(order.id, payment, ctx.gateway.pay(payment.razorpayOrderId));
    ctx.gateway.failRefund = true;
    await a.manager.post(api(`/orders/${order.id}/cancel`)).send({ reason: 'Customer called' });
    ctx.gateway.failRefund = false;
    const pay = await ctx.models.Payment.findOne({ order: order.id });
    expect(pay.refunds.at(-1).status).toBe('failed');
    const retry = await a.manager.post(api(`/payments/${pay._id}/retry-refund`));
    expect(retry.status).toBe(200);
    expect((await ctx.models.Payment.findById(pay._id)).refunds.at(-1).status).toBe('pending');
  });
});

describe('payment gateway outages', () => {
  it('if Razorpay is unreachable at checkout, nothing is reserved or saved and the customer gets a clear message', async () => {
    const original = ctx.gateway.orders.create;
    ctx.gateway.orders.create = async () => { throw Object.assign(new Error('connect ETIMEDOUT'), { error: { description: 'timeout' } }); };
    try {
      const before = (await ctx.models.Inventory.findOne({ variantId: world.v6._id })).onHand;
      const ordersBefore = await ctx.models.Order.countDocuments();
      const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id, paymentMethod: 'razorpay' });
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('PAYMENT_GATEWAY_UNAVAILABLE');
      expect((await ctx.models.Inventory.findOne({ variantId: world.v6._id })).onHand).toBe(before);
      expect(await ctx.models.Order.countDocuments()).toBe(ordersBefore);
    } finally {
      ctx.gateway.orders.create = original;
    }
  });

  it('if Razorpay is unreachable during verification, the order is not marked paid', async () => {
    const { order, payment } = await onlineOrder();
    const p = ctx.gateway.pay(payment.razorpayOrderId);
    const original = ctx.gateway.payments.fetch;
    ctx.gateway.payments.fetch = async () => { throw new Error('socket hang up'); };
    try {
      const res = await verify(order.id, payment, p);
      expect(res.status).toBe(502);
      expect((await ctx.models.Order.findById(order.id)).paymentStatus).toBe('pending');
    } finally {
      ctx.gateway.payments.fetch = original;
    }
  });
});
