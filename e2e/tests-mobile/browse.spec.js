import { test, expect } from '../support/mobile.js';

test.describe('Browsing as a guest', () => {
  test('home → shop → search → category → product → cart, with server prices', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByText('Bestsellers')).toBeVisible();

    await page.getByRole('tab', { name: /Shop/ }).click();
    await expect(page.getByTestId('result-count')).toContainText('products');

    await page.getByTestId('search-input').fill('glass');
    await page.getByTestId('search-input').press('Enter');
    await expect(page.getByTestId('result-count')).toContainText('for “glass”');
    const results = page.locator('[data-testid^="product-"]');
    await expect(results.first()).toBeVisible();

    await page.getByRole('button', { name: 'Clear search' }).click();
    await page.getByTestId('category-kitchen-care').click();
    await expect(page.getByTestId('result-count')).toContainText(/\d+ products?/);

    await page.goto('/product/stainless-steel-polishing-cloth');
    await expect(page.getByTestId('product-name')).toHaveText('Stainless Steel Polishing Cloth');
    await expect(page.getByTestId('product-price')).toHaveText('₹299');
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await page.getByTestId('add-to-cart').click();
    await expect(page.getByTestId('toast')).toContainText('Added to cart');

    await page.goto('/cart');
    await expect(page.getByTestId('cart-summary')).toContainText('₹598'); // 2 × ₹299, priced by the server
    await page.getByTestId('coupon-input').fill('NOPE123');
    await page.getByTestId('coupon-apply').click();
    await expect(page.getByText('This code is not valid.')).toBeVisible();
    await expect(page.getByTestId('checkout-button')).toHaveText('Sign in to check out');
  });

  test('wishlist works signed out and survives a reload', async ({ page }) => {
    await page.goto('/product/stainless-steel-polishing-cloth');
    await page.getByTestId('wishlist-toggle').click();
    await page.reload();
    await page.goto('/wishlist');
    await expect(page.getByTestId('product-stainless-steel-polishing-cloth')).toBeVisible();
  });

  test('unknown products and links show friendly not-found screens', async ({ page }) => {
    await page.goto('/product/does-not-exist');
    await expect(page.getByText('Product not found')).toBeVisible();
    await page.goto('/nowhere/at/all');
    await expect(page.getByText('Page not found')).toBeVisible();
  });
});
