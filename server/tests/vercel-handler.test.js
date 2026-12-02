/**
 * The Vercel Function wrapper (src/vercel.js) as Vercel invokes it: a plain Node (req, res) call,
 * after a vercel.json rewrite, with or without Vercel's Node helpers.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import mongoose from 'mongoose';

let handler;
let normaliseUrl;
let server;
let base;
let withHelpers = false;

// Same behaviour as @vercel/node's addHelpers (NODEJS_HELPERS not disabled): the body is read up front
// and replayed, req.query/body/cookies become own lazy properties, res gains its own json/send/status.
async function addVercelHelpers(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  // restoreBody() from @vercel/node, verbatim in behaviour.
  const replay = new PassThrough();
  const on = replay.on.bind(replay);
  const originalOn = req.on.bind(req);
  req.read = replay.read.bind(replay);
  req.on = req.addListener = (name, cb) => (name === 'data' || name === 'end' ? on(name, cb) : originalOn(name, cb));
  replay.write(body);
  replay.end();
  const lazy = (obj, prop, value) => Object.defineProperty(obj, prop, { configurable: true, enumerable: true, get: () => value, set: (v) => {
    Object.defineProperty(obj, prop, { configurable: true, enumerable: true, writable: true, value: v });
  } });
  lazy(req, 'query', { injected: 'by-helpers' });
  lazy(req, 'cookies', {});
  lazy(req, 'body', body.length ? JSON.parse(body.toString()) : undefined);
  res.status = () => res;
  res.json = () => res.end('{"from":"vercel-helpers"}');
  res.send = res.json;
}

beforeAll(async () => {
  const h = await import('./helpers.js');
  const ctx = await h.boot();
  await h.resetDb();
  await h.seedWorld(ctx);
  ({ default: handler, normaliseUrl } = await import('../src/vercel.js'));
  server = http.createServer(async (req, res) => {
    if (withHelpers) await addVercelHelpers(req, res);
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
});

describe('normaliseUrl (rewrite marker from vercel.json)', () => {
  it.each([
    ['/api/v1/products?page=2&__bn=api/v1/products', '/api/v1/products?page=2'],
    ['/api/index?page=2&__bn=api/v1/products', '/api/v1/products?page=2'],
    ['/api/index?__bn=api/v1/products&path=v1/products', '/api/v1/products'],
    ['/api/index?q=a%20b&__bn=uploads/x.webp&path=x.webp', '/uploads/x.webp?q=a+b'],
    ['/api/v1/me?__bn=admin/x&__bn=api/v1/me', '/api/v1/me'], // a browser-supplied marker can't change the path
    ['/api/index?__bn=sitemap.xml', '/sitemap.xml'],
    ['/api/index?__bn=health/ready', '/health/ready'],
    ['/api/index?__bn=products/microfibre-bundle&slug=microfibre-bundle', '/products/microfibre-bundle'],
    ['/api/index?page=1&__bn=returns&page=returns', '/returns?page=1'],
    ['/api/index?__bn=', '/'],
    ['/api/v1/products?page=3', '/api/v1/products?page=3'], // no marker: untouched
  ])('%s → %s', (input, expected) => {
    expect(normaliseUrl(input)).toBe(expected);
  });

  it('cannot be used to escape to another path prefix', () => {
    expect(normaliseUrl('/api/index?__bn=//evil.example/x')).toBe('/evil.example/x');
  });
});

describe.each([
  ['without helpers (NODEJS_HELPERS=0)', false],
  ['with Vercel helpers added', true],
])('handler %s', (_name, helpers) => {
  beforeAll(() => {
    withHelpers = helpers;
  });

  it('routes the original path whichever URL Vercel passes', async () => {
    for (const url of ['/api/v1/products?limit=1&__bn=api/v1/products', '/api/index?limit=1&__bn=api/v1/products&path=v1/products']) {
      const res = await fetch(base + url);
      expect(res.status, url).toBe(200);
      const body = await res.json();
      expect(body.data.length, url).toBe(1);
    }
    const health = await fetch(`${base}/api/index?__bn=health`);
    expect((await health.json()).status).toBe('ok');
  });

  it('serves Express responses, not the helpers’ own res.json', async () => {
    const res = await fetch(`${base}/api/index?__bn=api/v1/nope`);
    expect(res.status).toBe(404);
    expect(await res.json()).toHaveProperty('error');
  });

  it('parses JSON bodies (sign-in reaches the credential check, not validation)', async () => {
    const login = (body) => fetch(`${base}/api/index?__bn=api/v1/auth/login`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' } });
    expect((await login({})).status).toBe(400);
    expect((await login({ email: 'alice@example.com', password: 'wrong-password-1' })).status).toBe(401);
  });

  it('verifies Razorpay webhook signatures against the untouched raw body', async () => {
    const body = JSON.stringify({ event: 'payment.authorized', created_at: 1, payload: { payment: { entity: { id: 'pay_unknown', order_id: 'order_unknown', amount: 100 } } } });
    const sig = (secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');
    const send = (signature) =>
      fetch(`${base}/api/index?__bn=api/v1/webhooks/razorpay`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-razorpay-event-id': `evt_${crypto.randomUUID()}`, 'x-razorpay-signature': signature } });
    const good = await send(sig(process.env.RAZORPAY_WEBHOOK_SECRET));
    expect(good.status, await good.clone().text()).toBeLessThan(300);
    const bad = await send(sig('wrong-secret'));
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });
});
