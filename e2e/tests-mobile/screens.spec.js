/** Screenshots of the main screens at phone size (saved to report-mobile/screens/) for visual review. */
import { test, expect, newCustomer, productBySlug, call, signInInApp } from '../support/mobile.js';

test.skip(() => test.info().project.name !== 'android-size', 'one device size is enough');

test('capture key screens', async ({ page }) => {
  const shot = (name) => page.screenshot({ path: `report-mobile/screens/${name}.png`, fullPage: false });
  await page.goto('/');
  await expect(page.getByText('Bestsellers')).toBeVisible();
  await page.waitForTimeout(600);
  await shot('01-home');
  await page.getByRole('tab', { name: /Shop/ }).click();
  await expect(page.getByTestId('result-count')).toBeVisible();
  await page.waitForTimeout(600);
  await shot('02-shop');
  await page.goto('/product/everyday-microfibre-cloth-bundle');
  await expect(page.getByTestId('product-name')).toBeVisible();
  await page.waitForTimeout(800);
  await shot('03-product');
  await page.goto('/login');
  await expect(page.getByTestId('login-screen')).toBeVisible();
  await shot('09-login');
  const c = await newCustomer('Shots');
  const p = await productBySlug('stainless-steel-polishing-cloth');
  await call(c.api, 'POST', '/cart/items', { productId: p.id, variantId: p.variants[0].id, quantity: 2 });
  await signInInApp(page, c.email, c.password);
  await expect(page.getByTestId('toast')).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByTestId('cart-summary')).toBeVisible();
  await shot('04-cart');
  await page.goto('/checkout');
  await expect(page.getByTestId('checkout-screen')).toBeVisible();
  await shot('05-checkout');
  await page.getByTestId('pay-cod').click();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('confirmation-title')).toBeVisible();
  await shot('06-confirmation');
  await page.getByTestId('view-order').click();
  await expect(page.getByTestId('order-screen')).toBeVisible();
  await shot('07-order');
  await page.goto('/account');
  await expect(page.getByTestId('account-name')).toBeVisible();
  await shot('08-account');
});
