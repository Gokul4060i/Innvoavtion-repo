import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { boot, resetDb, seedWorld, login, PASSWORD } from './helpers.js';

let ctx;
let world;
beforeAll(async () => {
  ctx = await boot();
  await resetDb();
  world = await seedWorld(ctx);
});
afterAll(() => mongoose.disconnect());

const api = (path) => `/api/v1${path}`;

describe('registration', () => {
  it('creates a customer, sets an httpOnly session cookie and never stores the plain password', async () => {
    const res = await request(ctx.app).post(api('/auth/register')).send({ name: 'New Person', email: 'New@Example.com', password: 'abcdef12' });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ type: 'customer', email: 'new@example.com', permissions: [] });
    const cookie = res.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/bn_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const stored = await ctx.models.User.findOne({ email: 'new@example.com' }).select('+passwordHash').lean();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored.passwordHash).not.toContain('abcdef12');
  });

  it('ignores attempts to self-assign a privileged role', async () => {
    const res = await request(ctx.app).post(api('/auth/register')).send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'abcdef12', role: 'admin', permissions: ['settings.manage'] });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('customer');
    expect(res.body.data.user.permissions).toEqual([]);
  });

  it('rejects duplicate emails and weak passwords with field-level errors', async () => {
    const dup = await request(ctx.app).post(api('/auth/register')).send({ name: 'Alice Again', email: 'alice@test.dev', password: 'abcdef12' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
    const weak = await request(ctx.app).post(api('/auth/register')).send({ name: 'Weak', email: 'weak@example.com', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    expect(weak.body.error.details[0].field).toBe('body.password');
  });
});

describe('login / session', () => {
  it('returns the same generic error for an unknown email and a wrong password', async () => {
    const unknown = await request(ctx.app).post(api('/auth/login')).send({ email: 'nobody@test.dev', password: 'whatever1' });
    const wrong = await request(ctx.app).post(api('/auth/login')).send({ email: 'alice@test.dev', password: 'wrongpass1' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error).toEqual(wrong.body.error);
  });

  it('resolves permissions from the database, not from the client', async () => {
    const agent = await login(ctx.app, 'packer@test.dev');
    const me = await agent.get(api('/auth/me'));
    expect(me.body.data.user).toMatchObject({ role: 'employee', area: 'staff', roleName: 'Fulfilment' });
    expect(me.body.data.user.permissions.sort()).toEqual(['inventory.view', 'orders.process', 'tasks.view']);
  });

  it('logout clears the cookie', async () => {
    const agent = await login(ctx.app, 'alice@test.dev');
    expect((await agent.post(api('/auth/logout'))).status).toBe(204);
    expect((await agent.get(api('/auth/me'))).body.data.user).toBeNull();
  });

  it('signing out revokes that session on the server (a copied cookie stops working), other devices stay signed in', async () => {
    const login1 = await request(ctx.app).post(api('/auth/login')).send({ email: 'alice@test.dev', password: PASSWORD });
    const stolen = login1.headers['set-cookie'][0].split(';')[0];
    const otherDevice = await login(ctx.app, 'alice@test.dev');
    expect((await request(ctx.app).get(api('/users/me')).set('Cookie', stolen)).status).toBe(200);
    expect((await request(ctx.app).post(api('/auth/logout')).set('Cookie', stolen)).status).toBe(204);
    expect((await request(ctx.app).get(api('/users/me')).set('Cookie', stolen)).status).toBe(401);
    expect((await otherDevice.get(api('/users/me'))).status).toBe(200);
  });

  it('rejects tampered or forged tokens', async () => {
    const res = await request(ctx.app).get(api('/users/me')).set('Cookie', 'bn_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.');
    expect(res.status).toBe(401);
  });

  it('blocked customers cannot sign in and their existing sessions die immediately', async () => {
    const agent = await login(ctx.app, 'bob@test.dev');
    const admin = await login(ctx.app, 'owner@test.dev');
    expect((await admin.patch(api(`/users/customers/${world.users.bob._id}/status`)).send({ status: 'blocked' })).status).toBe(200);
    expect((await agent.get(api('/users/me'))).status).toBe(401);
    const again = await request(ctx.app).post(api('/auth/login')).send({ email: 'bob@test.dev', password: PASSWORD });
    expect(again.status).toBe(403);
    await admin.patch(api(`/users/customers/${world.users.bob._id}/status`)).send({ status: 'active' });
  });
});

describe('password recovery', () => {
  it('does not reveal whether an account exists', async () => {
    const a = await request(ctx.app).post(api('/auth/forgot-password')).send({ email: 'alice@test.dev' });
    const b = await request(ctx.app).post(api('/auth/forgot-password')).send({ email: 'ghost@test.dev' });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
  });

  it('resets with the emailed single-use token and signs out other sessions', async () => {
    const old = await login(ctx.app, 'alice@test.dev');
    ctx.outbox.length = 0;
    await request(ctx.app).post(api('/auth/forgot-password')).send({ email: 'alice@test.dev' });
    const mail = ctx.outbox.find((m) => m.template === 'passwordReset');
    const token = mail.data.token;
    expect(mail.text).toContain(encodeURIComponent(token));
    const stored = await ctx.models.User.findOne({ email: 'alice@test.dev' }).select('+passwordReset.tokenHash').lean();
    expect(stored.passwordReset.tokenHash).not.toBe(token); // only the hash is stored

    const res = await request(ctx.app).post(api('/auth/reset-password')).send({ token, password: 'NewPassw0rd' });
    expect(res.status).toBe(200);
    expect((await old.get(api('/users/me'))).status).toBe(401); // old session revoked
    const reuse = await request(ctx.app).post(api('/auth/reset-password')).send({ token, password: 'Another1pass' });
    expect(reuse.status).toBe(400);
    expect((await request(ctx.app).post(api('/auth/login')).send({ email: 'alice@test.dev', password: 'NewPassw0rd' })).status).toBe(200);
  });

  it('rejects expired tokens', async () => {
    await request(ctx.app).post(api('/auth/forgot-password')).send({ email: 'packer2@test.dev' });
    const token = ctx.outbox.at(-1).data.token;
    await ctx.models.User.updateOne({ email: 'packer2@test.dev' }, { 'passwordReset.expiresAt': new Date(Date.now() - 1000) });
    const res = await request(ctx.app).post(api('/auth/reset-password')).send({ token, password: 'NewPassw0rd' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});
