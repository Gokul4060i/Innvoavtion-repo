import { defineConfig, devices } from '@playwright/test';

/**
 * The customer app (mobile/) tested through its web build on a phone-sized browser.
 * The app calls the real API cross-origin with a bearer token (no cookies), like the Android/iOS
 * builds; Razorpay Checkout is the same simulator the website tests use. Native-only parts
 * (secure storage, the native Razorpay SDK) are covered by jest tests in mobile/ and by the
 * device checklist in docs/MOBILE.md.
 */
const API_PORT = 4110;
const WEB_PORT = 8099;

export default defineConfig({
  testDir: './tests-mobile',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report-mobile' }]],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-IN', timezoneId: 'Asia/Kolkata' },
  projects: [
    { name: 'android-size', use: { ...devices['Pixel 7'] } },
    { name: 'iphone-size', use: { ...devices['iPhone 14'], browserName: 'chromium' }, testMatch: /browse/ },
  ],
  webServer: [
    {
      command: 'node scripts/e2e-server.js',
      cwd: '../server',
      url: `http://localhost:${API_PORT}/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { PORT: String(API_PORT), CLIENT_URL: `http://localhost:${WEB_PORT}` },
      stdout: 'pipe',
    },
    {
      command: `npx expo export --platform web --output-dir dist-web-e2e && node ../e2e/support/static-server.mjs dist-web-e2e ${WEB_PORT} http://localhost:${API_PORT}`,
      cwd: '../mobile',
      url: `http://localhost:${WEB_PORT}`,
      timeout: 600_000,
      reuseExistingServer: false,
      env: { EXPO_PUBLIC_API_BASE_URL: `http://localhost:${API_PORT}/api/v1`, EXPO_PUBLIC_WEBSITE_URL: 'http://localhost:4174', EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'e2e-google-client.apps.googleusercontent.com', EXPO_OFFLINE: '1', CI: '1' },
    },
  ],
});
