import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.js'],
    fileParallelism: false, // one MongoDB replica set shared by all files
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-only-jwt-secret-0123456789abcdef0123',
      CLIENT_URL: 'http://localhost:5173',
      BCRYPT_ROUNDS: '4',
      RATE_LIMIT_ENABLED: 'false',
      RAZORPAY_KEY_ID: 'rzp_test_key',
      RAZORPAY_KEY_SECRET: 'rzp_test_secret',
      RAZORPAY_WEBHOOK_SECRET: 'rzp_test_webhook_secret',
      JOBS_ENABLED: 'false',
      CRON_SECRET: 'test-cron-secret-0123456789',
      GOOGLE_CLIENT_ID: 'test-web-client.apps.googleusercontent.com',
      UPLOAD_DIR: './tests/.uploads',
    },
  },
});
