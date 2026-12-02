import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, checkout } from './helpers.js';

let ctx;
let world;
let a;
let aliceOrder;
beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
  a = await agents(ctx.app);
  const res = await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, addressId: world.addresses.alice._id });
  aliceOrder = res.body.data.order;
});
afterAll(() => mongoose.disconnect());

const api = (p) => `/api/v1${p}`;

describe('customer data isolation (no IDOR)', () => {
  it("Bob can't see, cancel or pay for Alice's order — and can't tell it exists", async () => {
    const view = await a.bob.get(api(`/orders/mine/${aliceOrder.id}`));
    const missing = await a.bob.get(api(`/orders/mine/${new mongoose.Types.ObjectId()}`));
    expect(view.status).toBe(404);
    expect(view.body).toEqual(missing.body);
    expect((await a.bob.post(api(`/orders/mine/${aliceOrder.id}/cancel`)).send({})).status).toBe(404);
    expect((await a.bob.get(api(`/payments/razorpay/intent/${aliceOrder.id}`))).status).toBe(404);
    expect((await a.bob.post(api('/payments/razorpay/verify')).send({ orderId: aliceOrder.id, razorpay_order_id: 'x', razorpay_payment_id: 'y', razorpay_signature: 'z' })).status).toBe(404);
    expect((await ctx.models.Order.findById(aliceOrder.id)).status).toBe('processing');
  });

  it("Bob's order list contains only Bob's orders", async () => {
    const res = await a.bob.get(api('/orders/mine'));
    expect(res.body.data).toEqual([]);
  });

  it("Bob can't read, edit or delete Alice's addresses, or ship to them", async () => {
    const id = String(world.addresses.alice._id);
    expect((await a.bob.get(api('/addresses'))).body.data.map((x) => x.id)).not.toContain(id);
    const upd = await a.bob.put(api(`/addresses/${id}`)).send({ name: 'Hacker', phone: '+91 98765 43210', line1: 'x', city: 'x', state: 'x', postalCode: '600001' });
    expect(upd.status).toBe(404);
    expect((await a.bob.delete(api(`/addresses/${id}`))).status).toBe(404);
    const steal = await checkout(a.bob, { productId: world.product._id, variantId: world.v6._id, addressId: id });
    expect(steal.status).toBe(400);
    expect((await ctx.models.Address.findById(id)).name).toBe('Alice Customer');
  });

  it("Bob can't open a return on Alice's order", async () => {
    const res = await a.bob.post(api('/returns')).send({ orderId: aliceOrder.id, items: [{ variantId: String(world.v6._id), quantity: 1 }], reason: 'Not mine' });
    expect(res.status).toBe(404);
  });

  it('profile updates cannot change role, email or status (mass assignment)', async () => {
    const res = await a.bob.patch(api('/users/me')).send({ name: 'Bob B', role: 'admin', status: 'active', email: 'owner@test.dev' });
    expect(res.status).toBe(200);
    const bob = await ctx.models.User.findById(world.users.bob._id).lean();
    expect(bob).toMatchObject({ name: 'Bob B', role: 'customer', email: 'bob@test.dev' });
  });

  it('customer-facing order JSON never includes internal staff notes', async () => {
    await a.manager.post(api(`/orders/${aliceOrder.id}/notes`)).send({ text: 'Customer was rude on the phone' });
    const res = await a.alice.get(api(`/orders/mine/${aliceOrder.id}`));
    expect(JSON.stringify(res.body)).not.toContain('rude');
  });

  it("a packer can't open an order another packer has claimed", async () => {
    expect((await a.fulfil.post(api(`/orders/${aliceOrder.id}/assign`)).send({ userId: String(world.users.fulfil._id) })).status).toBe(200);
    expect((await a.fulfil2.get(api(`/orders/${aliceOrder.id}`))).status).toBe(404);
    expect((await a.fulfil2.post(api(`/orders/${aliceOrder.id}/status`)).send({ status: 'packed' })).status).toBe(404);
    expect((await a.fulfil2.post(api(`/orders/${aliceOrder.id}/assign`)).send({ userId: String(world.users.fulfil2._id) })).status).toBe(409);
  });
});
