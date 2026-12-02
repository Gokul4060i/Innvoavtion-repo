import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';

// Each test file has its own module graph, so this switches the driver for this file only.
process.env.STORAGE_DRIVER = 'gridfs';

let ctx;
let a;
beforeAll(async () => {
  const { boot, resetDb, seedWorld, agents } = await import('./helpers.js');
  ctx = await boot();
  await resetDb();
  await seedWorld(ctx);
  a = await agents(ctx.app);
});
afterAll(() => mongoose.disconnect());

const binary = (r, cb) => {
  const c = [];
  r.on('data', (d) => c.push(d));
  r.on('end', () => cb(null, Buffer.concat(c)));
};

describe('GridFS image storage (hosts without a persistent disk)', () => {
  it('stores uploads in MongoDB and serves them with caching headers and ETags', async () => {
    const sharp = (await import('sharp')).default;
    const img = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#d9c9a3' } }).png().toBuffer();
    const res = await a.admin.post('/api/v1/uploads/images').attach('file', img, { filename: 'p.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    const name = res.body.data.url.split('/').pop();
    expect(await mongoose.connection.db.collection('uploads.files').countDocuments({ filename: name })).toBe(1);

    const served = await a.anon.get(res.body.data.url).buffer(true).parse(binary);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toBe('public, max-age=31536000, s-maxage=31536000, immutable');
    expect((await sharp(served.body).metadata()).width).toBe(800);

    const again = await a.anon.get(res.body.data.url).set('If-None-Match', served.headers.etag);
    expect(again.status).toBe(304);
  });

  it('returns 404 for unknown or malformed names', async () => {
    expect((await a.anon.get('/uploads/0123456789abcdef0123456789abcdef-lg.webp')).status).toBe(404);
    expect((await a.anon.get('/uploads/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
  });
});
