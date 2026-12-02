import { test, expect, newCustomer, signIn, productBySlug, setStock, owner, call } from '../support/fixtures.js';

test.describe('Cart, wishlist and coupons', () => {
  test('guest cart and wishlist carry over when signing in', async ({ page }) => {
    const customer = await newCustomer('Merge');
    await page.goto('/products/lint-free-glass-and-mirror-cloths');
    await page.getByRole('button', { name: 'Save to wishlist' }).click();
    await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /Your cart/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Lint-Free Glass & Mirror Cloths')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/login?next=/cart');
    await page.locator('main input[name=email]').fill(customer.email);
    await page.locator('main input[name=password]').fill(customer.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/cart/);
    await expect(page.locator('main').getByText('Lint-Free Glass & Mirror Cloths').first()).toBeVisible();
    // the server cart now holds it
    const cart = await call(customer.api, 'GET', '/cart');
    expect(cart.items.map((l) => l.name)).toContain('Lint-Free Glass & Mirror Cloths');

    await page.goto('/wishlist');
    await expect(page.getByRole('link', { name: 'Lint-Free Glass & Mirror Cloths' })).toBeVisible();
  });

  test('quantities are capped by live stock and the server re-prices every change', async ({ page }) => {
    const product = await productBySlug('beechwood-dish-brush');
    const v = product.variants.find((x) => x.sku === 'BN-DBR-2');
    await setStock(v.id, v.sku, 3);
    const customer = await newCustomer('Qty');
    await signIn(page, customer);

    await page.goto('/products/beechwood-dish-brush');
    await page.getByRole('button', { name: 'Brush + 2 heads' }).click();
    await expect(page.getByText('Only 3 left')).toBeVisible();
    const stepper = page.getByRole('group', { name: 'Quantity' });
    await stepper.getByRole('button', { name: 'Increase quantity' }).click();
    await stepper.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(stepper.getByRole('button', { name: 'Increase quantity' })).toBeDisabled(); // 3 = stock
    await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
    await page.keyboard.press('Escape');

    await page.goto('/cart');
    const line = page.getByRole('group', { name: 'Quantity of Beechwood Dish Brush' });
    await expect(line.getByText('3')).toBeVisible();
    const subtotal = page.locator('main dl div').filter({ hasText: 'Subtotal' });
    await expect(subtotal).toContainText('₹1,797'); // 3 × 599
    await line.getByRole('button', { name: 'Decrease quantity' }).click();
    await expect(subtotal).toContainText('₹1,198');

    // Someone else buys most of the stock: the cart flags the line and checkout is blocked
    await setStock(v.id, v.sku, 1);
    await page.reload();
    await expect(page.getByText('Only 1 left — lower the quantity')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Proceed to checkout' })).toBeDisabled();
    // the API refuses to place the order even if the UI were bypassed
    const addresses = await call(customer.api, 'GET', '/addresses');
    const res = await customer.api.post('/api/v1/orders', { data: { addressId: addresses[0].id, paymentMethod: 'cod' } });
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe('INSUFFICIENT_STOCK');
    await setStock(v.id, v.sku, 40);
  });

  test('valid, invalid, expired and below-minimum coupons', async ({ page }) => {
    const customer = await newCustomer('Coupon');
    const product = await productBySlug('laundry-mesh-wash-bags'); // ₹199
    await call(customer.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 2 });
    await signIn(page, customer);
    await page.goto('/cart');
    const code = page.getByLabel('Discount code');
    const apply = page.getByRole('button', { name: 'Apply' });

    await code.fill('NOTACODE');
    await apply.click();
    await expect(page.getByText('This code is not valid.')).toBeVisible();

    const expired = `OLD${Date.now().toString().slice(-6)}`;
    await call(await owner(), 'POST', '/coupons', { code: expired, description: 'Ended', type: 'fixed', value: 50, startsAt: new Date(Date.now() - 7 * 864e5).toISOString(), endsAt: new Date(Date.now() - 864e5).toISOString(), active: true });
    await code.fill(expired);
    await apply.click();
    await expect(page.getByText('This code has expired.')).toBeVisible();

    await code.fill('DIWALI250'); // switched off by the shop
    await apply.click();
    await expect(page.getByText('This code is not valid.')).toBeVisible();

    await code.fill('BULK15');
    await apply.click();
    await expect(page.getByText(/Add items worth ₹\d+ more to use this code\./)).toBeVisible();

    await code.fill('welcome10');
    await apply.click();
    await expect(page.getByText('WELCOME10', { exact: true })).toBeVisible();
    await expect(page.locator('main dl').getByText('Discount')).toBeVisible();
    await expect(page.locator('main dl').getByText('−₹40')).toBeVisible(); // 10% of 398, rounded

    // browser-supplied discounts are ignored: the order total is the server's own calculation
    const addresses = await call(customer.api, 'GET', '/addresses');
    const placed = await call(customer.api, 'POST', '/orders', { addressId: addresses[0].id, paymentMethod: 'cod', discount: 398, total: 1, subtotal: 1 });
    expect(placed.order.subtotal).toBe(398);
    expect(placed.order.discount).toBe(40);
    // per-customer limit: the same code can't be used again
    await call(customer.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 1 });
    const again = await customer.api.put('/api/v1/cart/coupon', { data: { code: 'WELCOME10' } });
    expect((await again.json()).error.message).toBe("You've already used this code.");
  });

  test('admin-created coupon works in the store', async ({ page }) => {
    const admin = await owner();
    const code = `E2E${Date.now().toString().slice(-6)}`;
    await call(admin, 'POST', '/coupons', { code, description: 'E2E flat 50', type: 'fixed', value: 50, minOrder: 0, startsAt: new Date(Date.now() - 60000).toISOString(), active: true });
    const customer = await newCustomer('Promo');
    const product = await productBySlug('stainless-steel-polishing-cloth');
    await call(customer.api, 'POST', '/cart/items', { productId: product.id, variantId: product.variants[0].id, quantity: 1 });
    await signIn(page, customer);
    await page.goto('/cart');
    await page.getByLabel('Discount code').fill(code);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('main dl').getByText('−₹50')).toBeVisible();
  });
});
