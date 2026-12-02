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

describe('search engines and link previews', () => {
  it('robots.txt blocks private areas and points at the sitemap', async () => {
    const res = await a.anon.get('/robots.txt');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Disallow: /admin');
    expect(res.text).toContain('Disallow: /account');
    expect(res.text).toContain('Sitemap: http://localhost:5173/sitemap.xml');
  });

  it('the sitemap lists active products and public pages, never drafts', async () => {
    await ctx.models.Product.create({ name: 'Secret Draft', slug: 'secret-draft', sku: 'BN-SD', category: world.category._id, shortDescription: 'x', status: 'draft', variants: [{ sku: 'BN-SD-1', options: { Size: 'One' }, price: 100 }] });
    const res = await a.anon.get('/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/xml/);
    expect(res.text).toContain('<loc>http://localhost:5173/products/microfibre-bundle</loc>');
    expect(res.text).toContain('<loc>http://localhost:5173/returns</loc>');
    expect(res.text).not.toContain('secret-draft');
  });

  it('product share pages carry Open Graph, price and JSON-LD, with user text escaped', async () => {
    await ctx.models.Product.updateOne({ _id: world.product._id }, { name: 'Cloth </script><script>alert(1)</script>', images: [{ url: '/uploads/abc.webp', alt: 'x' }] });
    const res = await a.anon.get('/seo/products/microfibre-bundle');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<meta property="og:type" content="product">');
    expect(res.text).toContain('<meta property="og:image" content="http://localhost:5173/uploads/abc.webp">');
    expect(res.text).toContain('<link rel="canonical" href="http://localhost:5173/products/microfibre-bundle">');
    expect(res.text).not.toContain('<script>alert(1)</script>');
    const ld = JSON.parse(res.text.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    expect(ld).toMatchObject({ '@type': 'Product', offers: { priceCurrency: 'INR', lowPrice: 500, highPrice: 900, availability: 'https://schema.org/InStock' } });
  });

  it('unknown or draft products give a noindex 404', async () => {
    for (const slug of ['nope', 'secret-draft', '..%2Fetc']) {
      const res = await a.anon.get(`/seo/products/${slug}`);
      expect(res.status, slug).toBe(404);
      expect(res.text).toContain('noindex');
    }
  });

  it('other storefront pages get page-specific previews', async () => {
    const res = await a.anon.get('/seo/returns');
    expect(res.text).toContain('<title>Returns and refunds · Brightnest</title>');
    expect((await a.anon.get('/seo/account/orders')).text).toContain('noindex');
  });
});

describe('link-preview bots on normal URLs (Vercel rewrites keep the original path)', () => {
  it('bots get pre-rendered tags at /products/:slug and public pages; browsers fall through', async () => {
    const bot = await a.anon.get('/products/microfibre-bundle').set('User-Agent', 'WhatsApp/2.24.1 A');
    expect(bot.status).toBe(200);
    expect(bot.text).toContain('og:type" content="product"');
    expect((await a.anon.get('/returns').set('User-Agent', 'facebookexternalhit/1.1')).text).toContain('Returns and refunds');
    const browser = await a.anon.get('/products/microfibre-bundle').set('User-Agent', 'Mozilla/5.0 Chrome/130');
    expect(browser.status).toBe(404); // not served by the API: the static storefront handles it
  });

  it('the bot list matches the storefront hosting config', async () => {
    const { BOT_UA } = await import('../src/modules/seo/seo.routes.js');
    const client = await import('../../client/hosting.config.mjs');
    expect(BOT_UA).toBe(client.BOT_UA);
  });
});
