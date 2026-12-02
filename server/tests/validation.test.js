import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { boot, resetDb, seedWorld, agents } from './helpers.js';

let ctx;
let a;
let world;
beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
  a = await agents(ctx.app);
});
afterAll(() => mongoose.disconnect());

const api = (p) => `/api/v1${p}`;
// Smallest valid PNG (1×1 transparent pixel).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

describe('consistent error responses', () => {
  it('validation errors list each failing field', async () => {
    const res = await a.admin.post(api('/coupons')).send({ code: 'x', type: 'percent' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['body.code', 'body.description', 'body.startsAt']));
  });

  it('malformed JSON → 400 BAD_JSON', async () => {
    const res = await a.anon.post(api('/auth/login')).set('content-type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });

  it('invalid ids → 400, unknown routes → 404, oversized bodies → 413', async () => {
    expect((await a.admin.get(api('/orders/not-an-id'))).status).toBe(400);
    const nf = await a.anon.get(api('/nope'));
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('ROUTE_NOT_FOUND');
    const big = await a.anon.post(api('/support/contact')).send({ message: 'x'.repeat(200 * 1024) });
    expect(big.status).toBe(413);
  });

  it('business-rule violations return 409/422 with a stable code', async () => {
    const res = await a.admin.delete(api(`/categories/${world.category._id}`));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_IN_USE');
  });

  it('internal errors never leak stack traces or messages', async () => {
    const original = ctx.models.Coupon.find;
    ctx.models.Coupon.find = () => {
      throw new Error('secret connection string mongodb://user:pass@host');
    };
    const res = await a.admin.get(api('/coupons'));
    ctx.models.Coupon.find = original;
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/mongodb|secret|stack/);
    expect(res.body.error.code).toBe('INTERNAL');
  });
});

describe('input sanitisation & request security', () => {
  it('NoSQL operator injection in login is neutralised', async () => {
    const res = await a.anon.post(api('/auth/login')).send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });

  it('operator keys are stripped from nested bodies', async () => {
    const res = await a.alice.patch(api('/users/me')).send({ name: 'Alice', $set: { role: 'admin' }, 'role.x': 1 });
    expect(res.status).toBe(200);
    expect((await ctx.models.User.findById(world.users.alice._id)).role).toBe('customer');
  });

  it('cross-site state-changing requests are refused (CSRF)', async () => {
    const res = await a.alice.patch(api('/users/me')).set('Origin', 'https://evil.example').send({ name: 'Pwned' });
    expect(res.status).toBe(403);
    const okOrigin = await a.alice.patch(api('/users/me')).set('Origin', 'http://localhost:5173').send({ name: 'Alice' });
    expect(okOrigin.status).toBe(200);
  });

  it('sets security headers and no-store on API responses', async () => {
    const res = await a.anon.get(api('/products'));
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS allows only the configured client origin with credentials', async () => {
    const good = await a.anon.options(api('/products')).set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'GET');
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
    const bad = await a.anon.options(api('/products')).set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('image upload', () => {
  const photo = async (w = 2400, h = 1600) =>
    (await import('sharp')).default({ create: { width: w, height: h, channels: 3, background: '#7aa08e' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'TestCam' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '13/1 4/1 0/1' } })
      .toBuffer();

  it('re-encodes uploads to resized WebP (large + thumbnail), strips metadata and uses random names', async () => {
    const res = await a.admin.post(api('/uploads/images')).attach('file', await photo(), { filename: '../../evil name.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    expect(res.body.data.url).toMatch(/^\/uploads\/[a-f0-9]{32}-lg\.webp$/);
    expect(res.body.data.thumbUrl).toBe(res.body.data.url.replace('-lg.webp', '-sm.webp'));
    expect(res.body.data).toMatchObject({ width: 1600, height: 1067, type: 'image/webp' });
    const sharp = (await import('sharp')).default;
    const served = await a.anon.get(res.body.data.url).buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toMatch(/immutable/);
    const meta = await sharp(served.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    const thumb = await a.anon.get(res.body.data.thumbUrl).buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect((await sharp(thumb.body).metadata()).width).toBe(600);
  });

  it('rejects files whose bytes are not an image, whatever their name or MIME type', async () => {
    const res = await a.admin.post(api('/uploads/images')).attach('file', Buffer.from('<svg onload=alert(1)>'), { filename: 'x.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE');
    const svg = await a.admin.post(api('/uploads/images')).attach('file', Buffer.from('<svg/>'), { filename: 'x.svg', contentType: 'image/svg+xml' });
    expect(svg.status).toBe(400);
    // Valid PNG header followed by garbage: passes the magic-number check but can't be decoded.
    const broken = Buffer.concat([PNG.subarray(0, 16), Buffer.alloc(200, 7)]);
    expect((await a.admin.post(api('/uploads/images')).attach('file', broken, { filename: 'b.png', contentType: 'image/png' })).status).toBe(400);
  });

  it('rejects tiny images, oversized files and users without permission', async () => {
    const tiny = await a.admin.post(api('/uploads/images')).attach('file', PNG, { filename: 't.png', contentType: 'image/png' });
    expect(tiny.status).toBe(400);
    expect(tiny.body.error.code).toBe('IMAGE_TOO_SMALL');
    const big = Buffer.concat([await photo(), Buffer.alloc(3 * 1024 * 1024)]);
    expect((await a.admin.post(api('/uploads/images')).attach('file', big, { filename: 'big.jpg', contentType: 'image/jpeg' })).status).toBe(400);
    expect((await a.alice.post(api('/uploads/images')).attach('file', await photo(400, 400), { filename: 'a.jpg', contentType: 'image/jpeg' })).status).toBe(403);
  });

  it('refuses decompression bombs (huge pixel dimensions in a small file)', async () => {
    const sharp = (await import('sharp')).default;
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#000' } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    const res = await a.admin.post(api('/uploads/images')).attach('file', bomb, { filename: 'bomb.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/too large/);
  });
});

describe('health checks', () => {
  it('liveness and readiness endpoints report status without auth', async () => {
    const live = await a.anon.get('/health');
    expect(live.body).toMatchObject({ status: 'ok', db: 'up' });
    const ready = await a.anon.get('/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('ready');
  });
});
