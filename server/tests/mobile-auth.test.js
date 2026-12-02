/** Bearer-token sessions for the customer mobile apps (X-Brightnest-Client: mobile). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { boot, resetDb, seedWorld, PASSWORD } from './helpers.js';

let ctx;
let world;
const api = (p) => `/api/v1${p}`;
const MOBILE = { 'X-Brightnest-Client': 'mobile' };

async function mobileLogin(email, password = PASSWORD) {
  return request(ctx.app).post(api('/auth/login')).set(MOBILE).send({ email, password });
}
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
});
afterAll(() => mongoose.disconnect());

describe('mobile sign-in', () => {
  it('returns a bearer token and sets no cookie', async () => {
    const res = await mobileLogin('alice@test.dev');
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email: 'alice@test.dev', type: 'customer' });
    expect(res.body.data.token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(res.body.data.expiresInDays).toBe(30);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(jwt.decode(res.body.data.token)).toMatchObject({ aud: 'brightnest-mobile' });
  });

  it('the token authenticates API calls, with no Origin header and no cookie', async () => {
    const { token } = (await mobileLogin('alice@test.dev')).body.data;
    const me = await request(ctx.app).get(api('/auth/me')).set(bearer(token));
    expect(me.body.data.user.email).toBe('alice@test.dev');
    // state-changing request without Origin (native apps send none): allowed for bearer requests
    const add = await request(ctx.app).post(api('/cart/items')).set(bearer(token)).send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    expect(add.status).toBe(200);
  });

  it('staff accounts cannot get a mobile token', async () => {
    for (const email of ['owner@test.dev', 'packer@test.dev']) {
      const res = await mobileLogin(email);
      expect(res.status, email).toBe(403);
      expect(res.body.error.code).toBe('STAFF_USE_WEBSITE');
      expect(res.body.data).toBeUndefined();
    }
  });

  it('registration from the app returns a token for the new customer', async () => {
    const res = await request(ctx.app).post(api('/auth/register')).set(MOBILE).send({ name: 'Meera', email: 'meera@test.dev', password: 'Str0ngPassw0rd!', cart: [{ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 2 }] });
    expect(res.status).toBe(201);
    const cart = await request(ctx.app).get(api('/cart')).set(bearer(res.body.data.token));
    expect(cart.body.data.items).toHaveLength(1); // guest cart merged
  });
});

describe('token security', () => {
  it('logout revokes only that token', async () => {
    const a = (await mobileLogin('bob@test.dev')).body.data.token;
    const b = (await mobileLogin('bob@test.dev')).body.data.token;
    expect((await request(ctx.app).post(api('/auth/logout')).set(bearer(a))).status).toBe(204);
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(a))).status).toBe(401);
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(b))).status).toBe(200);
  });

  it('a web session cookie token is not accepted as a bearer token, and vice versa', async () => {
    const web = await request(ctx.app).post(api('/auth/login')).set('Origin', 'http://localhost:5173').send({ email: 'alice@test.dev', password: PASSWORD });
    const cookieToken = /bn_session=([^;]+)/.exec(web.headers['set-cookie'].join(';'))[1];
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(cookieToken))).status).toBe(401);
    const mobileToken = (await mobileLogin('alice@test.dev')).body.data.token;
    expect((await request(ctx.app).get(api('/orders/mine')).set('Cookie', `bn_session=${mobileToken}`)).status).toBe(401);
  });

  it('when a bearer header is present, cookies are ignored (no CSRF via a forged header)', async () => {
    const web = await request(ctx.app).post(api('/auth/login')).set('Origin', 'http://localhost:5173').send({ email: 'alice@test.dev', password: PASSWORD });
    const cookie = web.headers['set-cookie'].join(';');
    const res = await request(ctx.app).post(api('/cart/items')).set('Cookie', cookie).set('Authorization', 'Bearer not-a-valid-token-at-all-xxxxxxxx').set('Origin', 'https://evil.example').send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    expect(res.status).toBe(401);
  });

  it('cookie requests from foreign origins are still refused', async () => {
    const web = await request(ctx.app).post(api('/auth/login')).set('Origin', 'http://localhost:5173').send({ email: 'alice@test.dev', password: PASSWORD });
    const res = await request(ctx.app).post(api('/cart/items')).set('Cookie', web.headers['set-cookie'].join(';')).set('Origin', 'https://evil.example').send({ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 1 });
    expect(res.status).toBe(403);
  });

  it('password change from another device invalidates existing mobile tokens', async () => {
    const t = (await mobileLogin('alice@test.dev')).body.data.token;
    const changed = await request(ctx.app).post(api('/auth/change-password')).set(bearer(t)).send({ currentPassword: PASSWORD, newPassword: 'An0ther-Passw0rd' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.token).toBeTruthy(); // this device gets a fresh token
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(t))).status).toBe(401);
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(changed.body.data.token))).status).toBe(200);
  });

  it('a customer who is blocked loses access immediately', async () => {
    const t = (await mobileLogin('bob@test.dev')).body.data.token;
    await ctx.models.User.updateOne({ email: 'bob@test.dev' }, { status: 'blocked' });
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(t))).status).toBe(401);
    await ctx.models.User.updateOne({ email: 'bob@test.dev' }, { status: 'active' });
  });

  it('a forged token signed with another key is rejected', async () => {
    const forged = jwt.sign({ tv: 0, sid: 'x' }, 'some-other-secret-0123456789abcdef', { subject: String(world.users.alice._id), audience: 'brightnest-mobile', issuer: 'brightnest-api' });
    expect((await request(ctx.app).get(api('/orders/mine')).set(bearer(forged))).status).toBe(401);
  });
});
