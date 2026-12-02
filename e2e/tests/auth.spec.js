import { test, expect, outbox } from '../support/fixtures.js';

test.describe('Accounts', () => {
  test('register, sign out, sign in, wrong password', async ({ page }) => {
    const email = `e2e.register.${Date.now()}@example.com`;
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Riya Sharma');
    await page.locator('main').getByLabel('Email').fill(email);
    await page.getByLabel('Phone').fill('9876543210');
    await page.locator('main input[name=password]').fill('weak');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/Use at least \d+ characters/).first()).toBeVisible(); // client-side policy message

    await page.locator('main input[name=password]').fill('Riya2026secure');
    await page.locator('main input[name=confirmPassword]').fill('Riya2026secure');
    await page.getByLabel(/I agree to the/).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/$/); // new customers land on the home page
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Hello, Riya' })).toBeVisible();
    await expect(page.getByLabel('Full name')).toHaveValue('Riya Sharma');

    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);

    await page.locator('main input[name=email]').fill(email);
    await page.locator('main input[name=password]').fill('Riya2026wrong');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Incorrect email or password.')).toBeVisible();

    await page.locator('main input[name=password]').fill('Riya2026secure');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Registering the same email again is refused
    const again = await page.request.post('/api/v1/auth/register', { data: { name: 'Dup', email, password: 'Another2026pass' }, headers: { Origin: 'http://localhost:4174' } });
    expect(again.status()).toBe(409);
  });

  test('forgot password → emailed link → new password; old password and old sessions stop working', async ({ page, browser }) => {
    const email = `e2e.reset.${Date.now()}@example.com`;
    const res = await page.request.post('/api/v1/auth/register', { data: { name: 'Reset Me', email, password: 'Original2026pass' }, headers: { Origin: 'http://localhost:4174' } });
    expect(res.status()).toBe(201);
    // a second browser stays signed in with the old password
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.request.post('http://localhost:4174/api/v1/auth/login', { data: { email, password: 'Original2026pass' }, headers: { Origin: 'http://localhost:4174' } });
    expect((await (await otherPage.request.get('http://localhost:4174/api/v1/auth/me')).json()).data.user.email).toBe(email);

    await page.context().clearCookies();
    await page.goto('/forgot-password');
    await page.locator('main').getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/on its way|check your inbox/i).first()).toBeVisible();
    // unknown emails get the identical response (no account enumeration)
    const unknown = await page.request.post('/api/v1/auth/forgot-password', { data: { email: 'nobody.here@example.com' }, headers: { Origin: 'http://localhost:4174' } });
    expect(unknown.status()).toBe(202);

    const mail = (await outbox(email)).find((m) => m.template === 'passwordReset');
    const link = mail.text.match(/https?:\/\/\S+reset-password\?token=\S+/)[0];
    await page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
    await page.locator('main input[name=password]').fill('Renewed2026pass');
    await page.locator('main input[name=confirmPassword]').fill('Renewed2026pass');
    await page.getByRole('button', { name: /set|save|reset|update/i }).click();
    await expect(page).toHaveURL(/\/(login|account)/);

    // the link is single-use
    await page.context().clearCookies();
    const token = new URL(link).searchParams.get('token');
    const reuse = await page.request.post('/api/v1/auth/reset-password', { data: { token, password: 'Third2026password' }, headers: { Origin: 'http://localhost:4174' } });
    expect(reuse.status()).toBe(400);

    const oldPw = await page.request.post('/api/v1/auth/login', { data: { email, password: 'Original2026pass' }, headers: { Origin: 'http://localhost:4174' } });
    expect(oldPw.status()).toBe(401);
    const newPw = await page.request.post('/api/v1/auth/login', { data: { email, password: 'Renewed2026pass' }, headers: { Origin: 'http://localhost:4174' } });
    expect(newPw.status()).toBe(200);
    // the other browser's session was revoked by the reset
    expect((await (await otherPage.request.get('http://localhost:4174/api/v1/auth/me')).json()).data.user).toBeNull();
    await other.close();
  });
});
