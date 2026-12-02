import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, login } from './helpers.js';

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

describe('role-based access control (enforced by the API)', () => {
  it('anonymous requests to protected APIs get 401', async () => {
    for (const path of ['/orders', '/inventory', '/employees', '/users/customers', '/cart', '/audit-log']) {
      expect((await a.anon.get(api(path))).status, path).toBe(401);
    }
  });

  it('customers cannot reach any admin or staff API', async () => {
    const checks = [
      ['get', '/orders'],
      ['get', '/inventory'],
      ['get', '/users/customers'],
      ['get', '/employees'],
      ['get', '/reports/dashboard'],
      ['get', '/audit-log'],
      ['get', '/settings'],
      ['post', '/products'],
      ['post', '/coupons'],
      ['get', '/tasks'],
    ];
    for (const [m, p] of checks) expect((await a.alice[m](api(p)).send({})).status, `${m} ${p}`).toBe(403);
  });

  it('fulfilment staff see the packing queue but not all orders, customers or stock adjustments', async () => {
    expect((await a.fulfil.get(api('/orders/queue'))).status).toBe(200);
    expect((await a.fulfil.get(api('/orders'))).status).toBe(403);
    expect((await a.fulfil.get(api('/users/customers'))).status).toBe(403);
    expect((await a.fulfil.get(api('/inventory'))).status).toBe(200);
    const adj = await a.fulfil.post(api(`/inventory/${world.v6._id}/adjust`)).send({ type: 'restock', quantity: 5, note: 'try' });
    expect(adj.status).toBe(403);
  });

  it('inventory staff can adjust stock and the change is audited', async () => {
    const res = await a.inventory.post(api(`/inventory/${world.v6._id}/adjust`)).send({ type: 'restock', quantity: 5, note: 'PO-1 delivery' });
    expect(res.status).toBe(200);
    expect(res.body.data.stock).toBe(55);
    const log = await ctx.models.AuditLog.findOne({ entity: 'inventory' }).sort({ createdAt: -1 }).lean();
    expect(log).toMatchObject({ actorName: 'Stock Keeper', action: 'adjusted' });
  });

  it('a manager in the admin area still cannot manage employees, roles or settings', async () => {
    expect((await a.manager.get(api('/orders'))).status).toBe(200);
    expect((await a.manager.post(api('/employees')).send({ name: 'X', email: 'x@test.dev', title: 'X', roleId: String(world.roles.fulfil._id) })).status).toBe(403);
    expect((await a.manager.post(api('/roles')).send({ name: 'Mine', area: 'admin', permissions: [] })).status).toBe(403);
    expect((await a.manager.put(api('/settings/payment')).send({ onlineEnabled: true, codEnabled: false, codFee: 0, codMaxOrder: 1 })).status).toBe(403);
  });

  it('admin-only permissions can never be put on an employee role (no privilege escalation)', async () => {
    const res = await a.admin.put(api(`/roles/${world.roles.manager._id}`)).send({ name: 'Store Manager', area: 'admin', permissions: ['orders.view', 'employees.manage'] });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/administrators/);
  });

  it('role changes take effect on the next request, with no re-login', async () => {
    await a.admin.put(api(`/roles/${world.roles.fulfil._id}`)).send({ name: 'Fulfilment', area: 'staff', permissions: ['tasks.view', 'orders.process', 'inventory.view', 'inventory.update'] });
    const adj = await a.fulfil.post(api(`/inventory/${world.v6._id}/adjust`)).send({ type: 'damage', quantity: 1, note: 'Torn pack' });
    expect(adj.status).toBe(200);
    await a.admin.put(api(`/roles/${world.roles.fulfil._id}`)).send({ name: 'Fulfilment', area: 'staff', permissions: ['tasks.view', 'orders.process', 'inventory.view'] });
    expect((await a.fulfil.post(api(`/inventory/${world.v6._id}/adjust`)).send({ type: 'damage', quantity: 1, note: 'Torn pack' })).status).toBe(403);
  });

  it('deactivating an employee ends their session immediately', async () => {
    const agent = await login(ctx.app, 'packer2@test.dev');
    const res = await a.admin.put(api(`/employees/${world.users.fulfil2._id}`)).send({ name: 'Packer Two', email: 'packer2@test.dev', title: 'Packer', roleId: String(world.roles.fulfil._id), status: 'inactive' });
    expect(res.status).toBe(200);
    expect((await agent.get(api('/orders/queue'))).status).toBe(401);
  });

  it('employees only see and update their own tasks', async () => {
    const t = await a.admin.post(api('/tasks')).send({ title: 'Count shelf', assigneeId: String(world.users.inventory._id), dueAt: new Date().toISOString() });
    expect(t.status).toBe(201);
    expect((await a.inventory.get(api(`/tasks/${t.body.data.id}`))).status).toBe(200);
    expect((await a.support.get(api(`/tasks/${t.body.data.id}`))).status).toBe(404);
    expect((await a.support.patch(api(`/tasks/${t.body.data.id}`)).send({ status: 'done' })).status).toBe(404);
    const mine = await a.support.get(api('/tasks'));
    expect(mine.body.data.every((x) => x.assigneeId === String(world.users.support._id))).toBe(true);
  });

  it('employee directory hides contact details from non-admins', async () => {
    const res = await a.manager.get(api('/employees'));
    expect(res.status).toBe(200);
    expect(res.body.data[0].email).toBeUndefined();
    const full = await a.admin.get(api('/employees'));
    expect(full.body.data[0].email).toBeDefined();
  });
});
