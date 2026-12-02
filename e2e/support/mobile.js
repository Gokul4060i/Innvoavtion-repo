import fs from 'node:fs';
import { test as base, expect, request } from '@playwright/test';

export const APP = 'http://localhost:8099';
export const API = 'http://localhost:4110';
export const OWNER = { email: 'owner@brightnest.example', password: 'E2eOwnerPass2026' };
export const MOBILE = { 'X-Brightnest-Client': 'mobile' };

const simulator = fs.readFileSync(new URL('./razorpay-simulator.js', import.meta.url), 'utf8');
const googleSimulator = fs.readFileSync(new URL('./google-simulator.js', import.meta.url), 'utf8');
// 4xx responses the tests trigger on purpose (wrong password, invalid coupon) log "Failed to load resource".
const IGNORED_CONSOLE = /Failed to load resource|Download the React DevTools/;

export const test = base.extend({
  page: async ({ page }, use) => {
    const problems = [];
    await page.route('https://checkout.razorpay.com/v1/checkout.js', (r) => r.fulfill({ contentType: 'application/javascript', body: simulator }));
    await page.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'application/javascript', body: googleSimulator }));
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !IGNORED_CONSOLE.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    page.on('response', (r) => {
      if (r.url().startsWith(API) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    });
    await use(page);
    expect(problems, 'errors in the app during the test').toEqual([]);
  },
});
export { expect };

/** Calls the API like the phone app does: bearer token, no cookies, no Origin. */
export async function appApi(token) {
  return request.newContext({ baseURL: API, extraHTTPHeaders: { ...MOBILE, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
}

export async function call(ctx, method, url, body, expected = [200, 201, 202, 204]) {
  const res = await ctx.fetch(`/api/v1${url}`, { method, data: body });
  const status = res.status();
  const json = status === 204 ? null : await res.json().catch(() => null);
  if (!expected.includes(status)) throw new Error(`${method} ${url} → ${status} ${JSON.stringify(json)}`);
  return json?.data ?? json;
}

let seq = 0;
/** A new customer with one saved address, created through the mobile API. */
export async function newCustomer(label = 'App') {
  const stamp = `${Date.now()}${++seq}`;
  const c = { name: `${label} ${stamp.slice(-5)}`, email: `app.${label.toLowerCase()}.${stamp}@example.com`, password: 'Shopper2026pass' };
  const anon = await appApi();
  const { token } = await call(anon, 'POST', '/auth/register', { name: c.name, email: c.email, password: c.password, phone: '+91 98765 43210' });
  c.token = token;
  c.api = await appApi(token);
  await call(c.api, 'POST', '/addresses', { label: 'Home', name: c.name, phone: '+91 98765 43210', line1: '12 Lake View Road', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', isDefault: true });
  return c;
}

export async function productBySlug(slug) {
  return (await call(await appApi(), 'GET', `/products/slug/${slug}`)).product;
}

/** Signs in through the app's own form. */
export async function signInInApp(page, email, password) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

export const sessionToken = (page) => page.evaluate(() => window.sessionStorage.getItem('bn.session'));
