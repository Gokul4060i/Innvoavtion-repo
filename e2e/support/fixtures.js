import fs from 'node:fs';
import { test as base, expect, request } from '@playwright/test';

export const WEB = 'http://localhost:4174';
export const API = 'http://localhost:4100';
export const OWNER = { email: 'owner@brightnest.example', password: 'E2eOwnerPass2026' };
export const DEMO_PASSWORD = 'E2eDemoPass2026';
export const STAFF = {
  manager: 'suresh@brightnest.example',
  packer: 'priya@brightnest.example',
  inventory: 'arjun@brightnest.example',
  support: 'meera@brightnest.example',
};

const simulator = fs.readFileSync(new URL('./razorpay-simulator.js', import.meta.url), 'utf8');
const googleSimulator = fs.readFileSync(new URL('./google-simulator.js', import.meta.url), 'utf8');
const IGNORED_CONSOLE = /Failed to load resource|fonts\.(googleapis|gstatic)|net::ERR_FAILED|ERR_BLOCKED/;

/**
 * Every page in every test:
 *  - serves the Razorpay simulator instead of checkout.razorpay.com
 *  - blocks Google Fonts (not reachable from CI; the app falls back to system fonts)
 *  - FAILS the test on any uncaught page error, console error or 5xx API response
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems = [];
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.route('https://checkout.razorpay.com/v1/checkout.js', (r) => r.fulfill({ contentType: 'application/javascript', body: simulator }));
    await page.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'application/javascript', body: googleSimulator }));
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !IGNORED_CONSOLE.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    page.on('response', (r) => {
      if (r.url().includes('/api/') && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    });
    await use(page);
    expect(problems, 'browser errors during the test').toEqual([]);
  },
});
export { expect };

/** An API client (like a second browser) signed in as `email`. Sends the Origin header the CSRF check expects. */
export async function apiAs(email, password = DEMO_PASSWORD) {
  const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Origin: WEB } });
  if (email) {
    const r = await ctx.post('/api/v1/auth/login', { data: { email, password } });
    if (!r.ok()) throw new Error(`login ${email} failed: ${r.status()} ${await r.text()}`);
  }
  return ctx;
}
export const owner = () => apiAs(OWNER.email, OWNER.password);

/** GET/POST helper that returns `data` and asserts the status. */
export async function call(ctx, method, url, body, expected = [200, 201, 202, 204]) {
  const res = await ctx.fetch(`/api/v1${url}`, { method, data: body });
  const status = res.status();
  const json = status === 204 ? null : await res.json().catch(() => null);
  if (!expected.includes(status)) throw new Error(`${method} ${url} → ${status} ${JSON.stringify(json)}`);
  return json?.data ?? json;
}

let seq = 0;
/** Registers a brand-new customer (with one saved address) so each test owns its data. */
export async function newCustomer(label = 'Shopper') {
  const stamp = `${Date.now()}${++seq}`;
  const customer = { name: `${label} ${stamp.slice(-5)}`, email: `e2e.${label.toLowerCase()}.${stamp}@example.com`, password: 'Shopper2026pass' };
  const ctx = await apiAs();
  await call(ctx, 'POST', '/auth/register', { name: customer.name, email: customer.email, password: customer.password, phone: '+91 98765 43210' });
  await call(ctx, 'POST', '/addresses', { label: 'Home', name: customer.name, phone: '+91 98765 43210', line1: '12 Lake View Road', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', isDefault: true });
  customer.api = ctx;
  return customer;
}

/** Signs the browser in without going through the form (the form itself is tested in auth.spec). */
export async function signIn(page, who) {
  const ctx = who.api || (await apiAs(who.email, who.password));
  const { cookies } = await ctx.storageState();
  await page.context().addCookies(cookies.map((c) => ({ ...c, domain: 'localhost' })));
  return ctx;
}

/** Live stock for a SKU, read through the admin inventory API. */
export async function stockOf(sku) {
  const ctx = await owner();
  const rows = await call(ctx, 'GET', `/inventory?q=${encodeURIComponent(sku)}&limit=5`);
  return rows.find((r) => r.sku === sku)?.stock;
}

/** Set a variant's stock to an exact number with an audited adjustment (as the owner). */
export async function setStock(variantId, sku, target) {
  const ctx = await owner();
  const current = await stockOf(sku);
  if (current === target) return;
  await call(ctx, 'POST', `/inventory/${variantId}/adjust`, { type: 'adjustment', quantity: target - current, note: 'e2e test setup' });
}

/** First in-stock variant of a product, via the public API. */
export async function productBySlug(slug) {
  const ctx = await apiAs();
  return (await call(ctx, 'GET', `/products/slug/${slug}`)).product;
}

/** Puts a product straight into the signed-in customer's server cart. */
export async function addToServerCart(customer, product, variant, quantity = 1) {
  await call(customer.api, 'POST', '/cart/items', { productId: product.id, variantId: variant.id, quantity });
}

export async function outbox(to) {
  const ctx = await request.newContext({ baseURL: API });
  return (await (await ctx.get(`/api/__e2e/outbox?to=${encodeURIComponent(to)}`)).json()).data;
}
