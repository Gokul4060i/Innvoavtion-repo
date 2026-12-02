import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents, checkout } from './helpers.js';

let ctx;
let world;
let a;
const today = new Date().toISOString().slice(0, 10);
const range = `from=${today}&to=${today}`;
beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
  a = await agents(ctx.app);
  await checkout(a.alice, { productId: world.product._id, variantId: world.v6._id, quantity: 2, addressId: world.addresses.alice._id, coupon: 'WELCOME10' });
  await checkout(a.bob, { productId: world.product._id, variantId: world.v12._id, addressId: world.addresses.bob._id });
});
afterAll(() => mongoose.disconnect());

const api = (p) => `/api/v1${p}`;

describe('business reports', () => {
  it('product performance counts units, revenue and stock per variant', async () => {
    const res = await a.manager.get(api(`/reports/products?${range}`));
    expect(res.status).toBe(200);
    const rows = res.body.data.items;
    expect(rows.find((r) => r.sku === 'BN-EMB-6')).toMatchObject({ units: 2, orders: 1, revenue: 1000, stock: 48 });
    expect(rows.find((r) => r.sku === 'BN-EMB-12')).toMatchObject({ units: 1, revenue: 900, stock: 2 });
  });

  it('sales report totals units and revenue by product, category and payment method', async () => {
    const res = await a.manager.get(api(`/reports/sales?${range}`));
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({ orders: 2, units: 3 });
    expect(res.body.data.byCategory).toEqual([{ name: 'Cloths', revenue: 1900 }]);
    expect(res.body.data.byProduct[0]).toMatchObject({ name: 'Microfibre Bundle', units: 3, revenue: 1900 });
    expect(res.body.data.byPayment[0].method).toBe('Cash on delivery');
  });

  it('coupon performance shows orders, customers and discount given', async () => {
    const res = await a.manager.get(api(`/reports/coupons?${range}`));
    expect(res.body.data.find((c) => c.code === 'WELCOME10')).toMatchObject({ orders: 1, customers: 1, discount: 100 });
  });

  it('exports CSV files with formula injection neutralised', async () => {
    await ctx.models.Product.updateOne({ _id: world.product._id }, { name: '=HYPERLINK("http://evil")' });
    const csv = await a.manager.get(api(`/reports/products?${range}&format=csv`));
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.split('\n')[0]).toContain('Units sold');
    expect(csv.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    for (const path of ['/reports/inventory.csv', `/reports/coupons?${range}&format=csv`, `/reports/orders.csv?${range}`]) {
      const r = await a.admin.get(api(path));
      expect(r.status, path).toBe(200);
      expect(r.headers['content-disposition']).toMatch(/attachment; filename=".+\.csv"/);
    }
  });

  it('customer exports need customers.manage and are written to the audit log', async () => {
    expect((await a.manager.get(api('/reports/customers.csv'))).status).toBe(403);
    expect((await a.fulfil.get(api(`/reports/products?${range}`))).status).toBe(403);
    expect((await a.alice.get(api('/reports/inventory.csv'))).status).toBe(403);
    const res = await a.admin.get(api('/reports/customers.csv'));
    expect(res.status).toBe(200);
    expect(res.text).toContain('alice@test.dev');
    expect(await ctx.models.AuditLog.exists({ action: 'exported', entity: 'customer' })).toBeTruthy();
  });
});
