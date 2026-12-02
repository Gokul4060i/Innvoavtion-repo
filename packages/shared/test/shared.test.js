/** Run with: cd packages/shared && npm test  (zod is borrowed from client/node_modules for the schema tests) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  unwrapBody, createBaseQuery, errorMessage, fieldErrors, qs, assetUrl, CLIENT_HEADER,
  storefrontEndpoints, catalogEndpoints,
  createFormatters, discountPercent,
  createSchemas, zodFieldErrors,
  cartLine, addLine, setLineQuantity, removeLine, quoteBody, lineCount, toggleId, MAX_QTY, newCheckoutKey,
  canCancel, isReturnable, awaitingPayment, trackStepIndex, taxInfo, ORDER_GROUPS,
  razorpayOptions, verifyBody, ONLINE_METHODS,
} from '../src/index.js';

const require = createRequire(new URL('../../../client/package.json', import.meta.url));
const { z } = require('zod');
const expect = (v) => ({ toEqual: (w) => assert.deepEqual(v, w) });

test('unwrapBody turns { data, meta } into list objects', () => {
  assert.deepEqual(unwrapBody({ data: [1, 2], meta: { total: 2, page: 1 } }), { items: [1, 2], total: 2, page: 1 });
  assert.deepEqual(unwrapBody({ data: { a: 1 } }), { a: 1 });
  assert.equal(unwrapBody(undefined), null);
});

test('createBaseQuery adds bearer token and client header, unwraps, and reports 401s', async () => {
  let seen;
  const fetchBaseQuery = ({ prepareHeaders }) => async (args) => {
    const h = new Headers();
    await prepareHeaders(h, {});
    seen = h;
    return args === '/fail' ? { error: { status: 401, data: {} } } : { data: { data: { ok: true } } };
  };
  let expired = 0;
  const bq = createBaseQuery({ fetchBaseQuery, baseUrl: 'x', getToken: () => 'tok123', client: 'mobile', isSignedIn: () => true, onUnauthorized: () => (expired += 1) });
  const api = { getState: () => ({}) };
  assert.deepEqual((await bq('/ok', api)).data, { ok: true });
  assert.equal(seen.get('Authorization'), 'Bearer tok123');
  assert.equal(seen.get(CLIENT_HEADER), 'mobile');
  await bq('/fail', api);
  assert.equal(expired, 1);
});

test('createBaseQuery without a token sends no Authorization header', async () => {
  let seen;
  const fetchBaseQuery = ({ prepareHeaders }) => async () => {
    seen = await prepareHeaders(new Headers(), {});
    return { data: null };
  };
  await createBaseQuery({ fetchBaseQuery, baseUrl: 'x', getToken: () => null })('/x', { getState: () => ({}) });
  assert.equal(seen.has('Authorization'), false);
});

test('error helpers', () => {
  assert.match(errorMessage({ status: 'FETCH_ERROR' }), /reach the server/);
  assert.equal(errorMessage({ data: { error: { message: 'Nope' } } }), 'Nope');
  assert.deepEqual(fieldErrors({ data: { error: { details: [{ field: 'body.email', message: 'Bad' }] } } }), { email: 'Bad' });
  assert.equal(qs({ a: 1, b: '', c: null, d: false, e: 'x y' }), '?a=1&e=x+y');
  assert.equal(assetUrl('/uploads/a.webp', 'https://shop.in/api/v1'), 'https://shop.in/uploads/a.webp');
  assert.equal(assetUrl('/uploads/a.webp', '/api/v1'), '/uploads/a.webp');
});

test('endpoint factories build the same requests as the website', () => {
  const build = { query: (d) => ({ kind: 'query', ...d }), mutation: (d) => ({ kind: 'mutation', ...d }) };
  const e = storefrontEndpoints(build);
  assert.equal(e.getProducts.query({ q: 'glass', sort: 'featured', page: 2 }), '/products?q=glass&page=2&limit=9');
  assert.equal(e.getProduct.query({ slug: 'a b' }), '/products/slug/a%20b');
  assert.deepEqual(e.placeOrder.query({ x: 1 }), { url: '/orders', method: 'POST', body: { x: 1 } });
  assert.deepEqual(e.setCartItem.query({ variantId: 'v1', quantity: 3 }), { url: '/cart/items/v1', method: 'PATCH', body: { quantity: 3 } });
  assert.equal(e.getMyOrders.query(), '/orders/mine?limit=50');
  assert.deepEqual(e.login.query({ email: 'a' }), { url: '/auth/login', method: 'POST', body: { email: 'a' } });
  assert.ok(Object.keys(catalogEndpoints(build)).includes('getCategories'));
  for (const [name, def] of Object.entries(e)) assert.ok(['query', 'mutation'].includes(def.kind), name);
});

test('formatters use the Indian locale and rupees', () => {
  const f = createFormatters({ locale: 'en-IN', currency: 'INR' });
  assert.equal(f.formatPrice(123456), '₹1,23,456');
  assert.equal(f.formatPrice('x'), '₹0');
  assert.equal(discountPercent(80, 100), 20);
  assert.equal(discountPercent(100, 0), 0);
});

test('shared schemas validate customer forms', () => {
  const s = createSchemas({ string: z.string, object: z.object, literal: z.literal, boolean: z.boolean, number: z.number });
  assert.equal(s.loginSchema.safeParse({ email: 'a@b.in', password: 'x' }).success, true);
  const bad = s.registerSchema.safeParse({ name: '', email: 'nope', password: 'short', confirmPassword: 'x', terms: false });
  const errs = zodFieldErrors(bad);
  assert.ok(errs.name && errs.email && errs.password && errs.terms);
  assert.equal(s.addressSchema.safeParse({ name: 'A', phone: '9876543210', line1: 'x', city: 'c', state: 's', postalCode: '600001' }).success, true);
  assert.equal(zodFieldErrors(s.addressSchema.safeParse({ name: 'A', phone: '', line1: 'x', city: 'c', state: 's', postalCode: '6000' })).postalCode, 'Enter a 6-digit PIN code');
});

test('guest cart rules', () => {
  const line = cartLine({ id: 'p1', slug: 's', name: 'N', images: [{ url: '/u.webp' }] }, { id: 'v1', price: 100, options: { Size: '1L', Scent: 'Lime' }, stock: 5 });
  assert.equal(line.variantLabel, '1L · Lime');
  let items = addLine([], line);
  items = addLine(items, { ...line, quantity: 30 });
  assert.equal(items[0].quantity, MAX_QTY);
  items = setLineQuantity(items, 'v1', 0);
  assert.equal(items[0].quantity, 1);
  assert.deepEqual(quoteBody(items, { couponCode: 'X' }), { items: [{ productId: 'p1', variantId: 'v1', quantity: 1 }], couponCode: 'X', shippingMethod: undefined, paymentMethod: undefined });
  assert.equal(lineCount(items), 1);
  assert.deepEqual(removeLine(items, 'v1'), []);
  assert.deepEqual(toggleId(toggleId(['a'], 'b'), 'a'), ['b']);
  assert.notEqual(newCheckoutKey(), newCheckoutKey());
});

test('order rules match the server', () => {
  const o = (status, extra = {}) => ({ status, paymentMethod: 'cod', items: [{ quantity: 2, returnedQuantity: 0 }], ...extra });
  assert.equal(canCancel(o('pending')), true);
  assert.equal(canCancel(o('packed')), false);
  assert.equal(isReturnable(o('delivered')), true);
  assert.equal(isReturnable(o('delivered', { items: [{ quantity: 1, returnedQuantity: 1 }] })), false);
  assert.equal(awaitingPayment(o('pending', { paymentMethod: 'razorpay' })), true);
  assert.equal(trackStepIndex(o('shipped')), 3);
  assert.equal(trackStepIndex(o('cancelled')), -1);
  assert.equal(ORDER_GROUPS.active(o('packed')), true);
  assert.equal(taxInfo({ tax: { enabled: true, label: 'GST', pricesIncludeTax: false } }).note, '+ GST at checkout');
});

test('a preferred online method pre-selects that Razorpay tab', () => {
  const intent = { keyId: 'k', razorpayOrderId: 'o', amount: 1, currency: 'INR', orderNumber: 'BN-1', prefill: { email: 'a@b.in' } };
  expect(razorpayOptions(intent, { method: 'upi' }).prefill).toEqual({ email: 'a@b.in', method: 'upi' });
  expect(razorpayOptions(intent, { method: 'bogus' }).prefill).toEqual({ email: 'a@b.in' });
  expect(Object.keys(ONLINE_METHODS)).toEqual(['upi', 'card', 'netbanking', 'wallet']);
});

test('razorpay options never include a secret', () => {
  const opts = razorpayOptions({ keyId: 'rzp_test_1', razorpayOrderId: 'order_1', amount: 100, currency: 'INR', orderNumber: 'BN-1' });
  assert.deepEqual(Object.keys(opts).sort(), ['amount', 'currency', 'description', 'key', 'name', 'order_id', 'prefill', 'theme']);
  assert.deepEqual(verifyBody('o1', { razorpay_order_id: 'a', razorpay_payment_id: 'b', razorpay_signature: 'c', extra: 1 }), { orderId: 'o1', razorpay_order_id: 'a', razorpay_payment_id: 'b', razorpay_signature: 'c' });
});
