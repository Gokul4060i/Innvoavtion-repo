import { test, expect, OWNER, sessionToken, appApi } from '../support/mobile.js';

const asGoogle = (page, identity) => page.addInitScript((id) => { window.__googleIdentity = id; }, identity);

test.describe('Sign in with Google in the app', () => {
  test.skip(() => test.info().project.name !== 'android-size', 'one device size is enough');

  test('a new shopper continues with Google and gets an app session (bearer token)', async ({ page }) => {
    const email = `g.app.${Date.now()}@gmail.com`;
    await asGoogle(page, { email, name: 'Farah Khan' });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page.getByTestId('toast')).toContainText('Welcome, Farah');
    await page.goto('/account');
    await expect(page.getByTestId('account-name')).toHaveText('Hi, Farah');
    const token = await sessionToken(page);
    const me = await (await appApi(token)).get('/api/v1/users/me');
    expect((await me.json()).data).toMatchObject({ email, signInMethods: ['google'] });
  });

  test('staff accounts are refused', async ({ page }) => {
    await asGoogle(page, { email: OWNER.email, hd: 'brightnest.example' });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
    await expect(page.getByTestId('login-error')).toContainText('Staff accounts sign in with email and password.');
    expect(await sessionToken(page)).toBeNull();
  });
});
