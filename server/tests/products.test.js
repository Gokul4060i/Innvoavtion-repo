import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents } from './helpers.js';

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
const body = (over = {}) => ({
  name: 'Glass Cloths',
  sku: 'BN-GLS',
  categoryId: String(world.category._id),
  shortDescription: 'Streak-free glass cloths',
  status: 'active',
  tone: 'slate',
  variants: [
    { sku: 'BN-GLS-4', label: '4 cloths', price: 349, stock: 20 },
    { sku: 'BN-GLS-8', label: '8 cloths', price: 649, compareAtPrice: 699, stock: 0 },
  ],
  ...over,
});

describe('product CRUD', () => {
  let id;

  it('creates a product with variants, opening stock and an audit entry', async () => {
    const res = await a.admin.post(api('/products')).send(body());
    expect(res.status).toBe(201);
    id = res.body.data.id;
    expect(res.body.data).toMatchObject({ slug: 'glass-cloths', price: 349, stock: 20 });
    expect(res.body.data.variants.map((v) => v.stock)).toEqual([20, 0]);
    expect(await ctx.models.Inventory.countDocuments({ product: id })).toBe(2);
    expect(await ctx.models.StockMovement.countDocuments({ product: id, type: 'initial' })).toBe(1);
    expect(await ctx.models.AuditLog.exists({ entity: 'product', action: 'created', entityId: id })).toBeTruthy();
  });

  it('rejects duplicate slugs, duplicate variant SKUs and unknown categories', async () => {
    expect((await a.admin.post(api('/products')).send(body({ sku: 'BN-OTHER' }))).status).toBe(409);
    const dupSku = await a.admin.post(api('/products')).send(body({ name: 'Other', sku: 'BN-OT', variants: [{ sku: 'X-1', price: 10 }, { sku: 'X-1', price: 20 }] }));
    expect(dupSku.status).toBe(400);
    const badCat = await a.admin.post(api('/products')).send(body({ name: 'Other2', sku: 'BN-OT2', categoryId: String(new mongoose.Types.ObjectId()) }));
    expect(badCat.status).toBe(400);
  });

  it('lists, searches, filters, sorts and paginates for shoppers', async () => {
    const all = await a.anon.get(api('/products?limit=1&sort=price-asc'));
    expect(all.status).toBe(200);
    expect(all.body.meta).toMatchObject({ page: 1, limit: 1, total: 2, pages: 2 });
    expect(all.body.data[0].name).toBe('Glass Cloths');
    expect((await a.anon.get(api('/products?q=streak'))).body.data.map((p) => p.name)).toEqual(['Glass Cloths']);
    expect((await a.anon.get(api('/products?category=cloths&minPrice=400'))).body.data.map((p) => p.name)).toEqual(['Microfibre Bundle']);
    const regexAttack = await a.anon.get(api('/products?q=(a%2B)%2B%24'));
    expect(regexAttack.status).toBe(200); // escaped, not executed as a regex
  });

  it('updates details but never lets the product form overwrite stock', async () => {
    const res = await a.manager.put(api(`/products/${id}`)).send(body({ variants: [{ ...body().variants[0], price: 379, stock: 9999, id: (await a.admin.get(api(`/products/admin/${id}`))).body.data.variants[0].id }] }));
    expect(res.status).toBe(200);
    expect(res.body.data.price).toBe(379);
    expect(res.body.data.variants).toHaveLength(1);
    expect(res.body.data.variants[0].stock).toBe(20);
  });

  it('soft-deletes: hidden from the store, history kept', async () => {
    expect((await a.admin.delete(api(`/products/${id}`))).status).toBe(204);
    expect((await a.anon.get(api('/products/slug/glass-cloths'))).status).toBe(404);
    const doc = await ctx.models.Product.findById(id).lean();
    expect(doc.status).toBe('archived');
    expect(doc.deletedAt).toBeTruthy();
  });

  it('draft products are invisible to shoppers', async () => {
    await a.admin.patch(api(`/products/${world.product._id}/status`)).send({ status: 'draft' });
    expect((await a.anon.get(api('/products/slug/microfibre-bundle'))).status).toBe(404);
    await a.admin.patch(api(`/products/${world.product._id}/status`)).send({ status: 'active' });
    expect((await a.anon.get(api('/products/slug/microfibre-bundle'))).status).toBe(200);
  });

  it('stock adjustments can never take stock below zero', async () => {
    const res = await a.inventory.post(api(`/inventory/${world.v12._id}/adjust`)).send({ type: 'damage', quantity: 10, note: 'Water damage' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await ctx.models.Inventory.findOne({ variantId: world.v12._id })).onHand).toBe(3);
  });

  it('the atomic stock guard alone prevents overselling (no transaction)', async () => {
    const { changeStock } = await import('../src/services/catalog.js');
    await ctx.models.Inventory.updateOne({ variantId: world.v12._id }, { onHand: 3 });
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => changeStock({ variantId: world.v12._id, delta: -1, type: 'sale', session: null, product: world.product })));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'INSUFFICIENT_STOCK')).toBe(true);
    expect((await ctx.models.Inventory.findOne({ variantId: world.v12._id })).onHand).toBe(0);
  });
});

describe('product colours', () => {
  it('saves multiple colours, shows them to shoppers and replaces them on update', async () => {
    const created = await a.admin.post(api('/products')).send(body({
      name: 'Colour Cloths', sku: 'BN-CLR',
      variants: [{ sku: 'BN-CLR-1', label: 'Single', price: 199, stock: 5 }],
      colors: [{ name: 'Midnight Black', hex: '#111111' }, { name: 'Gold', hex: '#D4AF37' }],
    }));
    expect(created.status).toBe(201);
    expect(created.body.data.colors).toEqual([{ name: 'Midnight Black', hex: '#111111' }, { name: 'Gold', hex: '#d4af37' }]);

    const shopper = await a.anon.get(api('/products/slug/colour-cloths'));
    expect(shopper.body.data.product.colors.map((c) => c.name)).toEqual(['Midnight Black', 'Gold']);

    const { id } = created.body.data;
    const updated = await a.admin.put(api(`/products/${id}`)).send(body({
      name: 'Colour Cloths', sku: 'BN-CLR', slug: 'colour-cloths',
      variants: [{ id: created.body.data.variants[0].id, sku: 'BN-CLR-1', label: 'Single', price: 199 }],
      colors: [{ name: 'Ivory', hex: '#f5f1e8' }],
    }));
    expect(updated.status).toBe(200);
    expect(updated.body.data.colors).toEqual([{ name: 'Ivory', hex: '#f5f1e8' }]);
  });

  it('defaults to no colours and rejects bad hex codes, duplicate names and more than 12', async () => {
    const plain = await a.admin.post(api('/products')).send(body({ name: 'No Colour', sku: 'BN-NOC', variants: [{ sku: 'BN-NOC-1', price: 99 }] }));
    expect(plain.status).toBe(201);
    expect(plain.body.data.colors).toEqual([]);

    const v = (sku) => [{ sku, price: 99 }];
    expect((await a.admin.post(api('/products')).send(body({ name: 'Bad Hex', sku: 'BN-BH', variants: v('BN-BH-1'), colors: [{ name: 'Red', hex: 'red' }] }))).status).toBe(400);
    expect((await a.admin.post(api('/products')).send(body({ name: 'Dup', sku: 'BN-DUP', variants: v('BN-DUP-1'), colors: [{ name: 'Gold', hex: '#d4af37' }, { name: 'gold', hex: '#e5c158' }] }))).status).toBe(400);
    const many = Array.from({ length: 13 }, (_, i) => ({ name: `C${i}`, hex: '#111111' }));
    expect((await a.admin.post(api('/products')).send(body({ name: 'Many', sku: 'BN-MNY', variants: v('BN-MNY-1'), colors: many }))).status).toBe(400);
  });
});

describe('colour variants', () => {
  const colors = [{ name: 'Gold', hex: '#d4af37' }, { name: 'Onyx', hex: '#111111' }];
  const v = (sku, options, stock = 5) => ({ sku, options, price: 499, stock });

  it('saves a variant per colour, Colour first, with its own stock', async () => {
    const res = await a.admin.post(api('/products')).send(body({
      name: 'Colour Kit', sku: 'BN-CK', colors,
      variants: [v('BN-CK-GOL', { 'Pack size': 'Kit', Colour: 'Gold' }, 4), v('BN-CK-ONX', { Colour: 'Onyx', 'Pack size': 'Kit' }, 0)],
    }));
    expect(res.status).toBe(201);
    expect(res.body.data.variants.map((x) => Object.keys(x.options))).toEqual([['Colour', 'Pack size'], ['Colour', 'Pack size']]);
    expect(res.body.data.variants.map((x) => [x.options.Colour, x.stock])).toEqual([['Gold', 4], ['Onyx', 0]]);
  });

  it('tags photos with a colour and uses the colour photo as the cart thumbnail', async () => {
    const images = [
      { url: '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-lg.webp', alt: 'Gold shirt', color: 'Gold' },
      { url: '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-lg.webp', alt: 'Onyx shirt', color: 'Onyx' },
      { url: '/uploads/cccccccccccccccccccccccccccccccc-lg.webp', alt: 'Fabric detail' },
    ];
    const res = await a.admin.post(api('/products')).send(body({
      name: 'Colour Shirt', sku: 'BN-CS', colors, images,
      variants: [v('BN-CS-GOL', { Colour: 'Gold' }), v('BN-CS-ONX', { Colour: 'Onyx' })],
    }));
    expect(res.status).toBe(201);
    expect(res.body.data.images.map((i) => i.color)).toEqual(['Gold', 'Onyx', '']);
    const onyx = res.body.data.variants.find((x) => x.options.Colour === 'Onyx');
    const quote = await a.anon.post(api('/cart/quote')).send({ items: [{ productId: res.body.data.id, variantId: onyx.id, quantity: 1 }] });
    expect(quote.status).toBe(200);
    expect(quote.body.data.items[0].image).toBe(images[1].url);

    const bad = await a.admin.post(api('/products')).send(body({ name: 'Bad Tag', sku: 'BN-BT', colors, images: [{ url: images[0].url, color: 'Purple' }], variants: [v('BN-BT-1', { Colour: 'Gold' })] }));
    expect(bad.status).toBe(400);
  });

  it('rejects unknown colours, colour on only some variants, and duplicate combinations', async () => {
    const post = (name, sku, variants) => a.admin.post(api('/products')).send(body({ name, sku, colors, variants }));
    expect((await post('Bad Colour', 'BN-BC', [v('BN-BC-1', { Colour: 'Purple' })])).status).toBe(400);
    expect((await post('Mixed', 'BN-MX', [v('BN-MX-1', { Colour: 'Gold' }), v('BN-MX-2', { 'Pack size': 'Kit' })])).status).toBe(400);
    const dup = await post('Dup Combo', 'BN-DC', [v('BN-DC-1', { Colour: 'Gold', 'Pack size': 'Kit' }), v('BN-DC-2', { Colour: 'gold', 'Pack size': 'kit' })]);
    expect(dup.status).toBe(400);
    expect(JSON.stringify(dup.body)).toMatch(/already has this colour/);
  });
});

describe('catalogue caching', () => {
  it('cached listings and product pages update as soon as stock or price changes', async () => {
    const slugUrl = '/api/v1/products/slug/microfibre-bundle';
    const stockOf6 = (body) => body.data.product.variants.find((v) => v.sku === 'BN-EMB-6').stock;
    expect(stockOf6((await a.anon.get(slugUrl)).body)).toBe(50);
    await a.anon.get('/api/v1/products?limit=10'); // warm the listing cache
    const adj = await a.inventory.post(`/api/v1/inventory/${world.v6._id}/adjust`).send({ type: 'damage', quantity: -5, note: 'Water damage in storage' });
    expect(adj.status).toBe(200);
    expect(stockOf6((await a.anon.get(slugUrl)).body)).toBe(45);
    const product = (await a.admin.get(`/api/v1/products/admin/${world.product._id}`)).body.data;
    const put = await a.admin.put(`/api/v1/products/${product.id}`).send({
      name: product.name, sku: product.sku, categoryId: product.categoryId, shortDescription: product.shortDescription, status: 'active',
      variants: product.variants.map((v) => ({ id: v.id, sku: v.sku, options: v.options, price: v.sku === 'BN-EMB-6' ? 555 : v.price })),
    });
    expect(put.status).toBe(200);
    const list = await a.anon.get('/api/v1/products?limit=10');
    expect(list.body.data.find((p) => p.slug === 'microfibre-bundle').price).toBe(555);
  });
});
