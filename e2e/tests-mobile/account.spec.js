import fs from 'node:fs';
import { test, expect, API, OWNER, newCustomer, productBySlug, call, appApi, signInInApp, sessionToken } from '../support/mobile.js';

const SLUG = 'stainless-steel-polishing-cloth'; // ₹299

async function addToCartInApp(page, qty = 1) {
  await page.goto(`/product/${SLUG}`);
  for (let i = 1; i < qty; i += 1) await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('toast')).toContainText('Added to cart');
}

test.describe('Signed-in customer (bearer token, no cookies)', () => {
  test('register in the app: guest cart is merged, token is stored per-tab, API calls carry the bearer token', async ({ page, context }) => {
    await addToCartInApp(page, 2);
    const authHeaders = [];
    page.on('request', (r) => {
      if (r.url().startsWith(`${API}/api/v1/cart`)) authHeaders.push(r.headers().authorization || null);
    });

    await page.goto('/register?next=/cart');
    const email = `app.register.${Date.now()}@example.com`;
    await page.getByTestId('register-name').fill('Kavya Raman');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-password').fill('weak');
    await page.getByTestId('register-confirm').fill('weak');
    await page.getByTestId('register-submit').click();
    await expect(page.getByText('Use at least 8 characters')).toBeVisible();
    await expect(page.getByText('Please accept the terms to continue')).toBeVisible();

    await page.getByTestId('register-password').fill('Kavya2026pass');
    await page.getByTestId('register-confirm').fill('Kavya2026pass');
    await page.getByTestId('register-terms').click();
    await page.getByTestId('register-submit').click();
    await expect(page.getByTestId('toast')).toContainText('Account created');

    await page.goto('/cart');
    await expect(page.getByTestId('cart-summary')).toContainText('₹598'); // the guest cart now lives on the server
    await expect(page.getByTestId('checkout-button')).toHaveText('Checkout');

    const token = await sessionToken(page);
    expect(token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(await page.evaluate(() => JSON.stringify(window.localStorage))).not.toContain(token); // never in localStorage
    expect((await context.cookies(API)).length).toBe(0); // no session cookie for the API
    expect(authHeaders.some((h) => h === `Bearer ${token}`)).toBe(true);
  });

  test('cash-on-delivery checkout with a new address, then cancel the order', async ({ page }) => {
    const c = await newCustomer('Cod');
    const product = await productBySlug(SLUG);
    await call(c.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 1 });
    await signInInApp(page, c.email, c.password);
    await expect(page.getByTestId('toast')).toContainText('Welcome back');

    await page.goto('/checkout');
    await page.getByTestId('checkout-add-address').click();
    await page.getByTestId('address-name').fill('Office Desk');
    await page.getByTestId('address-phone').fill('+91 91234 56789');
    await page.getByTestId('address-line1').fill('4th Floor, Tidel Park');
    await page.getByTestId('address-city').fill('Chennai');
    await page.getByTestId('address-state').fill('Tamil Nadu');
    await page.getByTestId('address-pin').fill('6001');
    await page.getByTestId('address-save').click();
    await expect(page.getByText('Enter a 6-digit PIN code')).toBeVisible();
    await page.getByTestId('address-pin').fill('600113');
    await page.getByTestId('address-save').click();
    await expect(page.getByTestId('checkout-screen')).toBeVisible();
    // the address added from checkout is selected automatically
    await expect(page.getByRole('radio').filter({ hasText: 'Office Desk, 4th Floor' })).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('pay-cod').click();
    await expect(page.getByTestId('cart-summary')).toContainText('Cash on delivery fee');
    await page.getByTestId('place-order').click();
    await expect(page.getByTestId('confirmation-title')).toHaveText('Thank you!');
    const number = await page.getByTestId('order-number').textContent();

    const orders = await call(c.api, 'GET', '/orders/mine');
    const order = orders.find((o) => o.number === number);
    expect(order).toMatchObject({ paymentMethod: 'cod', status: 'processing', total: 299 + 30 + 79 });
    expect(order.shippingAddress.line1).toBe('4th Floor, Tidel Park');

    await page.getByTestId('view-order').click();
    await page.getByTestId('cancel-order').click();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('toast')).toContainText('Order cancelled');
    await expect(page.getByText('This order was cancelled', { exact: false })).toBeVisible();
    expect((await call(c.api, 'GET', `/orders/mine/${order.id}`)).status).toBe('cancelled');
  });

  test('online payment through Razorpay Checkout is confirmed only after server verification', async ({ page }) => {
    const c = await newCustomer('Online');
    const product = await productBySlug(SLUG);
    await call(c.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 2 });
    await signInInApp(page, c.email, c.password);
    await expect(page.getByTestId('toast')).toContainText('Welcome back');

    await page.goto('/checkout');
    await expect(page.getByTestId('pay-upi')).toHaveAttribute('aria-checked', 'true'); // UPI is offered first
    await page.getByTestId('place-order').click();
    const rzp = page.getByRole('dialog', { name: 'Razorpay test checkout' });
    await expect(rzp).toBeVisible();
    await expect(rzp.getByTestId('rzp-amount')).toHaveText('Amount: 67700 INR'); // ₹598 + ₹79 shipping, in paise, set by the server
    await rzp.getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page.getByTestId('confirmation-title')).toHaveText('Thank you!');

    const [order] = await call(c.api, 'GET', '/orders/mine');
    expect(order).toMatchObject({ paymentMethod: 'razorpay', paymentStatus: 'paid', total: 677 });
  });

  test('UPI, card, net banking and wallets are offered; the chosen one opens first in Razorpay', async ({ page }) => {
    const c = await newCustomer('Methods');
    const product = await productBySlug(SLUG);
    await call(c.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 1 });
    await signInInApp(page, c.email, c.password);
    await expect(page.getByTestId('toast')).toContainText('Welcome back');
    await page.goto('/checkout');
    for (const m of ['upi', 'card', 'netbanking', 'wallet', 'cod']) await expect(page.getByTestId(`pay-${m}`)).toBeVisible();
    await page.getByTestId('pay-netbanking').click();
    await page.getByTestId('place-order').click();
    const rzp = page.getByRole('dialog', { name: 'Razorpay test checkout' });
    await expect(rzp.getByTestId('rzp-method')).toHaveText('Method: netbanking');
    await rzp.getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page.getByTestId('confirmation-title')).toHaveText('Thank you!');
  });

  test('a dismissed payment leaves the order unpaid and payable later', async ({ page }) => {
    const c = await newCustomer('Retry');
    const product = await productBySlug(SLUG);
    await call(c.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 1 });
    await signInInApp(page, c.email, c.password);
    await expect(page.getByTestId('toast')).toContainText('Welcome back');
    await page.goto('/checkout');
    await page.getByTestId('place-order').click();
    await page.getByRole('dialog', { name: 'Razorpay test checkout' }).getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('confirmation-title')).toHaveText('Almost there');
    let [order] = await call(c.api, 'GET', '/orders/mine');
    expect(order.paymentStatus).toBe('pending');

    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('dialog', { name: 'Razorpay test checkout' }).getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page.getByTestId('confirmation-title')).toHaveText('Thank you!');
    [order] = await call(c.api, 'GET', '/orders/mine');
    expect(order.paymentStatus).toBe('paid');
  });
});

test.describe('Security', () => {
  test('staff accounts cannot sign in to the shopping app', async ({ page }) => {
    await signInInApp(page, OWNER.email, OWNER.password);
    await expect(page.getByTestId('login-error')).toContainText('Staff accounts sign in on the website');
    expect(await sessionToken(page)).toBeNull();
  });

  test('wrong password shows a generic error', async ({ page }) => {
    await signInInApp(page, 'ananya.iyer@example.com', 'not-the-password-1');
    await expect(page.getByTestId('login-error')).toContainText('Incorrect email or password.');
  });

  test('signing out revokes the token on the server', async ({ page }) => {
    const c = await newCustomer('Signout');
    await signInInApp(page, c.email, c.password);
    await expect(page.getByTestId('toast')).toContainText('Welcome back');
    const token = await sessionToken(page);
    expect((await (await appApi(token)).get('/api/v1/orders/mine')).status()).toBe(200);
    await page.goto('/account');
    await page.getByTestId('sign-out').click();
    await expect(page.getByTestId('account-sign-in')).toBeVisible();
    expect(await sessionToken(page)).toBeNull();
    expect((await (await appApi(token)).get('/api/v1/orders/mine')).status()).toBe(401);
  });

  test('account screens send signed-out users to sign in and back', async ({ page }) => {
    const c = await newCustomer('Guard');
    await page.goto('/orders');
    await expect(page.getByTestId('login-screen')).toBeVisible();
    await page.getByTestId('login-email').fill(c.email);
    await page.getByTestId('login-password').fill(c.password);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('orders-screen')).toBeVisible();
  });

  test('the app bundle contains no secrets and only the public API address', async () => {
    // Every JavaScript file of the exported app (entry + lazily loaded route chunks).
    const dir = new URL('../../mobile/dist-web-e2e/_expo/static/js/web/', import.meta.url);
    const js = fs.readdirSync(dir).map((f) => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(js).toContain(`${API}/api/v1`);
    for (const secret of ['e2e_key_secret', 'e2e_webhook_secret', 'e2e-only-jwt-secret', 'mongodb://', 'rzp_live_']) expect(js.includes(secret), secret).toBe(false);
  });
});
