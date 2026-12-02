import { test, expect, OWNER } from '../support/fixtures.js';

/*
 * "Sign in with Google" on the website. Google Identity Services is replaced by support/google-simulator.js
 * and the e2e server signs simulated ID tokens; the server's account rules run unchanged.
 */
const asGoogle = (page, identity) => page.addInitScript((id) => { window.__googleIdentity = id; }, identity);

test.describe('Sign in with Google', () => {
  test('a new shopper signs up with Google from the cart, keeps their guest cart, and can check out', async ({ page }) => {
    const email = `g.shopper.${Date.now()}@gmail.com`;
    await asGoogle(page, { email, name: 'Neha Pillai' });
    await page.goto('/products/stainless-steel-polishing-cloth');
    await page.getByRole('button', { name: /Add to cart/ }).click();
    await page.goto('/login?next=/checkout');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByText('Stainless Steel Polishing Cloth').first()).toBeVisible(); // guest cart merged into the new account

    const me = await page.evaluate(() => fetch('/api/v1/users/me').then((r) => r.json()));
    expect(me.data).toMatchObject({ email, name: 'Neha Pillai', signInMethods: ['google'] });
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 'bn_session')).toMatchObject({ httpOnly: true });
  });

  test('signing in again with the same Google account returns to the same account', async ({ page }) => {
    const email = `g.returning.${Date.now()}@gmail.com`;
    await asGoogle(page, { email, name: 'Returning Shopper' });
    await page.goto('/register');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page).toHaveURL(/\/$/);
    const first = await page.evaluate(() => fetch('/api/v1/users/me').then((r) => r.json()));
    await page.evaluate(() => fetch('/api/v1/auth/logout', { method: 'POST' }));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page).toHaveURL(/\/$/);
    const second = await page.evaluate(() => fetch('/api/v1/users/me').then((r) => r.json()));
    expect(second.data.id).toBe(first.data.id);
  });

  test('an existing password account with a non-Gmail address is not taken over', async ({ page }) => {
    await asGoogle(page, { email: 'ananya.iyer@example.com', name: 'Someone Else' });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page.getByRole('alert')).toContainText('Sign in with your email and password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('staff cannot use Google sign-in, even with their own email', async ({ page }) => {
    await asGoogle(page, { email: OWNER.email, name: 'Store Owner', hd: 'brightnest.example' });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page.getByRole('alert')).toContainText('Staff accounts sign in with email and password.');
    const me = await page.evaluate(() => fetch('/api/v1/auth/me').then((r) => r.json()));
    expect(me.data.user).toBeNull();
  });
});
