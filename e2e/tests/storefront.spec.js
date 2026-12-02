import { test, expect } from '../support/fixtures.js';

const priceOf = async (card) => Number((await card.locator('.font-semibold.tabular-nums').first().innerText()).replace(/[^\d]/g, ''));

test.describe('Browsing', () => {
  test('home → shop shows the live catalogue; drafts stay hidden', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/shop');
    await expect(page.getByText(/^\d+ products$/)).toHaveText('12 products'); // 13 seeded, 1 is a draft
    await expect(page.getByRole('link', { name: 'Citric Descaler Sachets' })).toHaveCount(0);
  });

  test('search from the header', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Search products' }).fill('glass');
    await page.getByRole('searchbox', { name: 'Search products' }).press('Enter');
    await expect(page).toHaveURL(/\/shop\?q=glass/);
    await expect(page.getByRole('heading', { name: 'Results for “glass”' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Lint-Free Glass & Mirror Cloths' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search products' }).fill('zzznothing');
    await page.getByRole('searchbox', { name: 'Search products' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'No products match' })).toBeVisible();
  });

  test('filter by category and price, then sort by price', async ({ page }) => {
    await page.goto('/shop');
    const filters = page.getByRole('complementary', { name: 'Filters' });
    await filters.getByRole('button', { name: /^Brushes/ }).click();
    await expect(page).toHaveURL(/category=brushes-and-tools/);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('All products');
    const brushCount = Number((await page.getByText(/^\d+ products?$/).innerText()).split(' ')[0]);
    expect(brushCount).toBeGreaterThan(0);

    await filters.getByRole('button', { name: /^All products/ }).click();
    await filters.getByLabel('Under ₹300').click();
    await expect(filters.getByLabel('Under ₹300')).toBeChecked();
    await expect(page).toHaveURL(/maxPrice=299/);
    const cards = page.locator('article');
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) expect(await priceOf(card)).toBeLessThan(300);

    await page.getByRole('button', { name: 'Remove filter Under ₹300' }).click();
    await page.locator('#sort').selectOption('price-asc');
    await expect(page).toHaveURL(/sort=price-asc/);
    await page.waitForLoadState('networkidle'); // the previous results stay on screen while the new page loads
    await expect(cards.first()).toBeVisible();
    const prices = [];
    for (const card of (await cards.all()).slice(0, 6)) prices.push(await priceOf(card));
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('product page: variants change price and SKU; unknown product shows not found', async ({ page }) => {
    await page.goto('/products/everyday-microfibre-cloth-bundle');
    await expect(page.getByRole('heading', { level: 1, name: 'Everyday Microfibre Cloth Bundle' })).toBeVisible();
    await page.getByRole('button', { name: /^24 cloths/ }).click();
    await expect(page.getByText(/^SKU BN-EMB-24-/)).toBeVisible();
    await expect(page.getByText('₹1,599').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Specifications' }).click();
    await expect(page.getByRole('tabpanel').last()).not.toBeEmpty();

    await page.goto('/products/no-such-thing');
    await expect(page.getByRole('heading', { name: 'Product not found' })).toBeVisible();
  });
});
