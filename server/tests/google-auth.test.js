/** "Sign in with Google" — POST /auth/google. Google's token check is replaced by a fake verifier. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { boot, resetDb, seedWorld, PASSWORD } from './helpers.js';
import { setGoogleVerifier } from '../src/services/google.js';

let ctx;
let world;
const api = (p) => `/api/v1${p}`;
const ORIGIN = 'http://localhost:5173';
const tokens = new Map(); // fake "ID tokens" → payload
let n = 0;
function googleToken(payload) {
  const t = `fake-google-id-token-${++n}-${'x'.repeat(20)}`;
  tokens.set(t, { iss: 'https://accounts.google.com', aud: 'test-web-client.apps.googleusercontent.com', email_verified: true, ...payload });
  return t;
}
const google = (credential, extra = {}) => request(ctx.app).post(api('/auth/google')).set('Origin', ORIGIN).send({ credential, ...extra });

beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
  setGoogleVerifier(async (t) => {
    const p = tokens.get(t);
    if (!p) throw new Error('Wrong number of segments in token');
    return p;
  });
});
afterAll(async () => {
  setGoogleVerifier(null);
  await mongoose.disconnect();
});
beforeEach(() => tokens.clear());

describe('Google sign-in', () => {
  it('creates a customer for a new Google user and signs them in with the session cookie', async () => {
    const res = await google(googleToken({ sub: 'g-100', email: 'Riya.Menon@gmail.com', name: 'Riya Menon' }), { cart: [{ productId: String(world.product._id), variantId: String(world.v6._id), quantity: 2 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email: 'riya.menon@gmail.com', name: 'Riya Menon', type: 'customer' });
    const cookie = res.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/bn_session=.+HttpOnly/i);
    const me = await request(ctx.app).get(api('/users/me')).set('Cookie', cookie);
    expect(me.body.data.signInMethods).toEqual(['google']);
    expect(me.body.data.googleId).toBeUndefined(); // never exposed
    const cart = await request(ctx.app).get(api('/cart')).set('Cookie', cookie);
    expect(cart.body.data.items).toHaveLength(1); // guest cart merged
  });

  it('finds a returning user by Google id, even if their Google email changed', async () => {
    await google(googleToken({ sub: 'g-200', email: 'arun@gmail.com', name: 'Arun' }));
    const res = await google(googleToken({ sub: 'g-200', email: 'arun.new@gmail.com', name: 'Arun' }));
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('arun@gmail.com');
  });

  it('links an existing password account when Google is authoritative for the email (gmail / Workspace)', async () => {
    await ctx.models.User.updateOne({ email: 'alice@test.dev' }, { email: 'alice.k@gmail.com' });
    const res = await google(googleToken({ sub: 'g-300', email: 'alice.k@gmail.com' }));
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(String(world.users.alice._id));
    const pw = await request(ctx.app).post(api('/auth/login')).set('Origin', ORIGIN).send({ email: 'alice.k@gmail.com', password: PASSWORD });
    expect(pw.status).toBe(200); // the password still works too
    const ws = await google(googleToken({ sub: 'g-301', email: 'bob@test.dev', hd: 'test.dev' })); // Workspace domain
    expect(ws.status).toBe(200);
    expect(ws.body.data.user.email).toBe('bob@test.dev');
  });

  it('does NOT link to an existing account when Google is not authoritative for the email', async () => {
    await ctx.models.User.create({ name: 'Kiran', email: 'kiran@outlook.example', role: 'customer', passwordHash: 'x' });
    const res = await google(googleToken({ sub: 'g-400', email: 'kiran@outlook.example' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('GOOGLE_LINK_REQUIRES_PASSWORD');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await ctx.models.User.findOne({ email: 'kiran@outlook.example' }).select('+googleId').lean()).googleId).toBeUndefined();
  });

  it('staff accounts can never sign in with Google', async () => {
    await ctx.models.User.updateOne({ email: 'owner@test.dev' }, { email: 'owner.store@gmail.com' });
    const res = await google(googleToken({ sub: 'g-500', email: 'owner.store@gmail.com' }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('STAFF_USE_PASSWORD');
    expect(await ctx.models.User.findOne({ email: 'owner.store@gmail.com' }).select('+googleId').lean()).toMatchObject({ role: 'admin' });
    expect((await ctx.models.User.findOne({ email: 'owner.store@gmail.com' }).select('+googleId').lean()).googleId).toBeUndefined();
  });

  it('rejects invalid tokens and unverified emails', async () => {
    expect((await google('not-a-real-google-token-at-all-xxxx')).status).toBe(401);
    const res = await google(googleToken({ sub: 'g-600', email: 'new@gmail.com', email_verified: false }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('GOOGLE_EMAIL_UNVERIFIED');
    expect((await request(ctx.app).post(api('/auth/google')).set('Origin', ORIGIN).send({})).status).toBe(400);
  });

  it('blocked customers are refused', async () => {
    await google(googleToken({ sub: 'g-700', email: 'blocked.one@gmail.com' }));
    await ctx.models.User.updateOne({ email: 'blocked.one@gmail.com' }, { status: 'blocked' });
    const res = await google(googleToken({ sub: 'g-700', email: 'blocked.one@gmail.com' }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_BLOCKED');
  });

  it('a different Google account cannot take over an email already linked to another Google id', async () => {
    await google(googleToken({ sub: 'g-800', email: 'shared@gmail.com' }));
    const res = await google(googleToken({ sub: 'g-801', email: 'shared@gmail.com' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('GOOGLE_ACCOUNT_MISMATCH');
  });

  it('a Google account with a non-Google email loses its link when the mailbox owner resets the password', async () => {
    // Someone creates an account with Google using an address Google is not authoritative for…
    await google(googleToken({ sub: 'g-900', email: 'victim@company.example' }));
    // …the real owner of the mailbox resets the password from the emailed link.
    ctx.outbox.length = 0;
    await request(ctx.app).post(api('/auth/forgot-password')).set('Origin', ORIGIN).send({ email: 'victim@company.example' });
    const token = /token=([\w-]+)/.exec(ctx.outbox.at(-1).text)[1];
    expect((await request(ctx.app).post(api('/auth/reset-password')).set('Origin', ORIGIN).send({ token, password: 'Mailbox0wner!' })).status).toBe(200);
    // The Google sign-in no longer reaches the account.
    const res = await google(googleToken({ sub: 'g-900', email: 'victim@company.example' }));
    expect(res.status).toBe(409);
  });

  it('the mobile app gets a bearer token instead of a cookie', async () => {
    const res = await request(ctx.app).post(api('/auth/google')).set('X-Brightnest-Client', 'mobile').send({ credential: googleToken({ sub: 'g-1000', email: 'phone.user@gmail.com' }) });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeTruthy();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('the public settings tell the website which Google client id to use (no secrets)', async () => {
    const res = await request(ctx.app).get(api('/settings/public'));
    expect(res.body.data.auth).toEqual({ googleClientId: 'test-web-client.apps.googleusercontent.com' });
    expect(JSON.stringify(res.body.data)).not.toMatch(/secret/i);
  });
});

describe('setting up Google sign-in and online payments from the admin', () => {
  it('the owner can set the Google client id in Settings when it is not in the environment', async () => {
    const owner = request.agent(ctx.app);
    await ctx.models.User.updateOne({ email: 'owner.store@gmail.com' }, { email: 'owner@test.dev' });
    expect((await owner.post(api('/auth/login')).set('Origin', ORIGIN).send({ email: 'owner@test.dev', password: PASSWORD })).status).toBe(200);
    const bad = await owner.put(api('/settings/auth')).set('Origin', ORIGIN).send({ googleClientId: 'not-a-client-id' });
    expect(bad.status).toBe(400);
    const okRes = await owner.put(api('/settings/auth')).set('Origin', ORIGIN).send({ googleClientId: 'from-admin.apps.googleusercontent.com' });
    expect(okRes.status).toBe(200);
    const admin = await owner.get(api('/settings'));
    expect(admin.body.data.auth).toMatchObject({ googleClientId: 'from-admin.apps.googleusercontent.com', googleClientIdFromEnv: 'test-web-client.apps.googleusercontent.com' });
    expect(admin.body.data.setup).toEqual({ googleSignIn: null, onlinePayments: null });
    // The environment value still wins for the website button.
    expect((await request(ctx.app).get(api('/settings/public'))).body.data.auth.googleClientId).toBe('test-web-client.apps.googleusercontent.com');
    const { googleAudiences } = await import('../src/services/google.js');
    expect(await googleAudiences()).toEqual(['test-web-client.apps.googleusercontent.com', 'from-admin.apps.googleusercontent.com']);
  });

  it('checkout lists UPI, cards, net banking and wallets; switching online off leaves only COD', async () => {
    const pub = async () => (await request(ctx.app).get(api('/settings/public'))).body.data;
    expect((await pub()).payment).toMatchObject({ onlineEnabled: true, onlineMethods: ['upi', 'card', 'netbanking', 'wallet'], codEnabled: true });
    await ctx.models.BusinessSettings.updateOne({ key: 'business' }, { 'payment.onlineEnabled': false });
    const off = await pub();
    expect(off.payment).toMatchObject({ onlineEnabled: false, onlineMethods: [] });
    expect(off.setup).toEqual({ googleSignIn: null, onlinePayments: 'switched_off' }); // shown outside production only
    await ctx.models.BusinessSettings.updateOne({ key: 'business' }, { 'payment.onlineEnabled': true, 'payment.onlineMethods': ['upi', 'card'] });
    expect((await pub()).payment.onlineMethods).toEqual(['upi', 'card']);
  });
});
