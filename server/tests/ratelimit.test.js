import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';

// This file enables rate limiting before the app modules load (each test file has its own module graph).
process.env.RATE_LIMIT_ENABLED = 'true';
process.env.AUTH_RATE_LIMIT_MAX = '3';

let ctx;
beforeAll(async () => {
  const { boot, resetDb, seedWorld } = await import('./helpers.js');
  ctx = await boot();
  await resetDb();
  await seedWorld(ctx);
});
afterAll(() => mongoose.disconnect());

describe('authentication rate limits', () => {
  it('locks out repeated failed logins for an account with 429', async () => {
    const request = (await import('supertest')).default;
    const codes = [];
    for (let i = 0; i < 5; i++) {
      const r = await request(ctx.app).post('/api/v1/auth/login').send({ email: 'alice@test.dev', password: `wrong${i}pass` });
      codes.push(r.status);
    }
    expect(codes).toEqual([401, 401, 401, 429, 429]);
    // A different account from the same IP is not blocked by alice's lockout.
    const other = await request(ctx.app).post('/api/v1/auth/login').send({ email: 'bob@test.dev', password: 'wrong-pass1' });
    expect(other.status).toBe(401);
  });
});

describe('limits only count what they should', () => {
  it('successful logins do not use up the failed-attempt allowance', async () => {
    const request = (await import('supertest')).default;
    for (let i = 0; i < 5; i++) {
      const r = await request(ctx.app).post('/api/v1/auth/login').send({ email: 'bob@test.dev', password: 'Passw0rd-test' });
      expect(r.status).toBe(200);
    }
  });

  it('the public contact form is limited per IP', async () => {
    const request = (await import('supertest')).default;
    const body = { name: 'Spam Bot', email: 'bot@spam.dev', subject: 'Hello there', message: 'This is a message that is long enough to pass validation.' };
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await request(ctx.app).post('/api/v1/support/contact').send(body)).status);
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('limiter scope', () => {
  it('the SEO limiter only applies to SEO routes, never to the API', async () => {
    const request = (await import('supertest')).default;
    const codes = new Set();
    for (let i = 0; i < 130; i++) codes.add((await request(ctx.app).get('/api/v1/categories')).status);
    expect([...codes]).toEqual([200]); // API limit is 300/min; the 120/min SEO limit must not apply here
    let limited = 0;
    for (let i = 0; i < 125; i++) if ((await request(ctx.app).get('/robots.txt')).status === 429) limited++;
    expect(limited).toBeGreaterThan(0);
  });
});
