/** Vercel / serverless behaviour: scheduled-job endpoint, shared rate limits, environment handling. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { execFileSync } from 'node:child_process';

// Shared (MongoDB) rate-limit store, as on Vercel. Each test file has its own module graph.
process.env.RATE_LIMIT_ENABLED = 'true';
process.env.RATE_LIMIT_STORE = 'mongo';
process.env.AUTH_RATE_LIMIT_MAX = '3';

let ctx;
let world;
let request;
beforeAll(async () => {
  const h = await import('./helpers.js');
  ctx = await h.boot();
  await h.resetDb();
  world = await h.seedWorld(ctx);
  request = (await import('supertest')).default;
});
afterAll(() => mongoose.disconnect());

describe('scheduled jobs endpoint (Vercel Cron)', () => {
  const url = '/api/v1/internal/jobs/release-reservations';
  it('requires the CRON_SECRET bearer token', async () => {
    expect((await request(ctx.app).get(url)).status).toBe(401);
    expect((await request(ctx.app).get(url).set('Authorization', 'Bearer wrong-secret')).status).toBe(401);
    expect((await request(ctx.app).get('/api/v1/internal/jobs/nope').set('Authorization', 'Bearer test-cron-secret-0123456789')).status).toBe(404);
  });

  it('runs the job when authorised (GET from Vercel Cron, POST from other schedulers)', async () => {
    const order = await ctx.models.Order.create({
      number: 'BN-CRON1', user: world.users.alice._id, items: [{ variantId: world.v6._id, name: 'x', unitPrice: 500, quantity: 1, lineTotal: 500 }],
      subtotal: 500, shipping: 0, total: 500, status: 'pending', paymentMethod: 'razorpay', paymentStatus: 'pending',
      reservationExpiresAt: new Date(Date.now() - 60_000), shippingAddress: { name: 'A', phone: '1', line1: 'x', city: 'x', state: 'x', postalCode: '600001' },
    });
    const res = await request(ctx.app).get(url).set('Authorization', 'Bearer test-cron-secret-0123456789');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ job: 'release-reservations', result: 1 });
    expect((await ctx.models.Order.findById(order._id)).status).toBe('cancelled');
    const refunds = await request(ctx.app).post('/api/v1/internal/jobs/reconcile-refunds').set('Authorization', 'Bearer test-cron-secret-0123456789');
    expect(refunds.status).toBe(200);
  });
});

describe('rate limits shared across serverless instances (MongoDB store)', () => {
  it('failed logins count across two separate app instances', async () => {
    const { createApp } = await import('../src/app.js');
    const instanceA = ctx.app;
    const instanceB = createApp(); // a second "cold start": separate in-memory state
    const codes = [];
    for (let i = 0; i < 4; i++) {
      const app = i % 2 ? instanceB : instanceA;
      codes.push((await request(app).post('/api/v1/auth/login').send({ email: 'bob@test.dev', password: `wrong${i}x` })).status);
    }
    expect(codes).toEqual([401, 401, 401, 429]);
    expect(await mongoose.connection.db.collection('ratelimits').countDocuments({ _id: /^login-ip:/ })).toBeGreaterThan(0);
  });
});

describe('Vercel environment handling', () => {
  const run = (vars) => {
    const env = { PATH: process.env.PATH, MONGODB_URI: 'mongodb://x/y', JWT_SECRET: 'q'.repeat(20) + 'Zk3vLw9pR2mT8xYcN4bH', NODE_ENV: 'production', VERCEL: '1', ...vars };
    try {
      return { ok: true, out: JSON.parse(execFileSync(process.execPath, ['-e', "import('./src/config/env.js').then(({env}) => console.log(JSON.stringify(env)))"], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) };
    } catch (e) {
      return { ok: false, out: String(e.stderr || e.message) };
    }
  };

  it('Preview deployments allow their own URLs and use serverless-safe defaults', () => {
    const r = run({ VERCEL_ENV: 'preview', VERCEL_URL: 'shop-abc-acme.vercel.app', VERCEL_BRANCH_URL: 'shop-git-x-acme.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'shop.in', CRON_SECRET: 'c'.repeat(24) });
    expect(r.ok).toBe(true);
    expect(r.out.CLIENT_ORIGINS).toEqual(expect.arrayContaining(['https://shop-abc-acme.vercel.app', 'https://shop-git-x-acme.vercel.app']));
    expect(r.out).toMatchObject({ PUBLIC_ORIGIN: 'https://shop-git-x-acme.vercel.app', STORAGE_DRIVER: 'gridfs', RATE_LIMIT_STORE: 'mongo', SYNC_INDEXES: false, JOBS_ENABLED: false, TRUST_PROXY: 1, allowIndexing: false });
  });

  it('Production uses the configured domain for links and refuses unsafe settings', () => {
    const ok = run({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'shop.vercel.app', CLIENT_URL: 'https://shop.in', CRON_SECRET: 'c'.repeat(24) });
    expect(ok.out).toMatchObject({ PUBLIC_ORIGIN: 'https://shop.in', allowIndexing: true });
    expect(run({ VERCEL_ENV: 'production', CLIENT_URL: 'https://shop.in' }).out).toMatch(/CRON_SECRET/);
    expect(run({ VERCEL_ENV: 'production', CLIENT_URL: 'https://shop.in', CRON_SECRET: 'c'.repeat(24), STORAGE_DRIVER: 'local' }).out).toMatch(/cannot work on Vercel/);
    expect(run({ VERCEL_ENV: 'production', CLIENT_URL: 'https://shop.in', CRON_SECRET: 'c'.repeat(24), MAX_UPLOAD_MB: '8' }).out).toMatch(/4\.5 MB/);
  });
});
