import { defineConfig, devices } from '@playwright/test';

/**
 * Runs the production build of the web app (vite preview) against the real API booted by
 * server/scripts/e2e-server.js on a throwaway database. Nothing here touches your real data.
 */
const API_PORT = 4100;
const WEB_PORT = 4174;
const WEB = `http://localhost:${WEB_PORT}`;
const API = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // one shared database; specs create their own customers to stay independent
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }], ['json', { outputFile: 'report/results.json' }]],
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } }, testIgnore: /responsive/ },
    { name: 'responsive', use: { ...devices['Desktop Chrome'] }, testMatch: /responsive/ },
  ],
  webServer: [
    {
      command: 'node scripts/e2e-server.js',
      cwd: '../server',
      url: `${API}/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { PORT: String(API_PORT), CLIENT_URL: WEB },
      stdout: 'pipe',
    },
    {
      command: `npm run build && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: '../client',
      url: WEB,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { VITE_DEV_API_TARGET: API, VITE_API_BASE_URL: '/api/v1' },
    },
  ],
});
