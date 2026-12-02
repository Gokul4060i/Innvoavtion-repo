/**
 * Pre-deployment check. Validates the environment exactly as the server will (same schema and
 * production rules) and then tests each external connection:
 *
 *   NODE_ENV=production node --env-file=.env.production scripts/check-env.js
 *
 * Exits non-zero if anything required is wrong. Secrets are never printed.
 */
import mongoose from 'mongoose';

const results = [];
const ok = (name, detail = '') => results.push(['✓', name, detail]);
const warn = (name, detail) => results.push(['!', name, detail]);
const fail = (name, detail) => results.push(['✗', name, detail]);

let env;
try {
  ({ env } = await import('../src/config/env.js'));
  ok('Environment variables', `NODE_ENV=${env.NODE_ENV}`);
} catch (err) {
  console.error('✗ Environment variables are invalid:\n', err.message);
  process.exit(1);
}

// Database
try {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  ok('MongoDB connection', `database "${mongoose.connection.db.databaseName}"`);
  if (hello.setName || hello.msg === 'isdbgrid') ok('Transactions supported', hello.setName ? `replica set ${hello.setName}` : 'sharded cluster');
  else fail('Transactions supported', 'standalone server — use Atlas or a replica set');
  const admins = await mongoose.connection.db.collection('users').countDocuments({ role: 'admin', status: 'active' });
  if (admins) ok('Admin account', `${admins} active`);
  else warn('Admin account', 'none yet — run `npm run seed` with SEED_ADMIN_* set');
  if (env.isProd) {
    const demo = await mongoose.connection.db.collection('users').countDocuments({ email: { $in: ['ananya.iyer@example.com', 'suresh@brightnest.example'] } });
    if (demo) fail('No demo data', 'demo accounts found — never use `seed --demo` on production');
    else ok('No demo data');
  }
} catch (err) {
  fail('MongoDB connection', err.message.split('\n')[0]);
}

// Razorpay
if (env.razorpayEnabled) {
  try {
    const Razorpay = (await import('razorpay')).default;
    const rz = new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
    await rz.orders.all({ count: 1 });
    ok('Razorpay keys', env.RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'LIVE mode' : 'TEST mode — no real money is collected');
    if (env.isProd && env.RAZORPAY_KEY_ID.startsWith('rzp_test_')) warn('Razorpay mode', 'production is using test keys');
  } catch (err) {
    fail('Razorpay keys', err?.error?.description || err.message);
  }
  if (env.RAZORPAY_WEBHOOK_SECRET) ok('Razorpay webhook secret', `point the webhook at ${env.API_PUBLIC_URL}/api/v1/webhooks/razorpay`);
  else (env.isProd ? fail : warn)('Razorpay webhook secret', 'missing — late/retried payments will not be confirmed');
} else {
  warn('Razorpay', 'not configured — checkout offers cash on delivery only');
}

// Email
if (env.SMTP_HOST) {
  try {
    const nodemailer = (await import('nodemailer')).default;
    await nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined }).verify();
    ok('SMTP', `${env.SMTP_HOST}:${env.SMTP_PORT} accepted the login; sending as ${env.EMAIL_FROM}`);
  } catch (err) {
    fail('SMTP', err.message);
  }
} else {
  (env.isProd ? fail : warn)('SMTP', 'not configured — password resets and staff invites will not be delivered');
}

// Google sign-in
if (env.googleEnabled) ok('Google sign-in', `enabled for ${env.GOOGLE_AUDIENCES.length} client id(s); check the JavaScript origins in Google Cloud match CLIENT_URL`);
else warn('Google sign-in', 'GOOGLE_CLIENT_ID not set — the "Sign in with Google" button is hidden');

// URLs and cookies
if (env.isProd) {
  if (env.CLIENT_ORIGINS.every((o) => o.startsWith('https://'))) ok('CLIENT_URL', env.CLIENT_ORIGINS.join(', '));
  if (!env.API_PUBLIC_URL.startsWith('https://')) warn('API_PUBLIC_URL', `${env.API_PUBLIC_URL} — should be the public https URL of the API`);
  if (env.STORAGE_DRIVER === 'local') warn('Uploads', `STORAGE_DRIVER=local — ${env.UPLOAD_DIR} must be on a persistent disk`);
  else ok('Uploads', 'stored in MongoDB (GridFS)');
  if (env.TRUST_PROXY === 0) warn('TRUST_PROXY', '0 — behind a host proxy every visitor will share one IP for rate limiting');
  if (!env.ALERT_WEBHOOK_URL) warn('Alerts', 'ALERT_WEBHOOK_URL not set — alerts go to logs only');
}

// Vercel
if (env.onVercel) {
  ok('Vercel', `${env.deployEnv} deployment; jobs via Vercel Cron (CRON_SECRET set), shared rate limits, indexes via npm run db:indexes`);
  if (process.env.NODEJS_HELPERS !== '0') warn('NODEJS_HELPERS', 'not set to 0 — add it to every Vercel environment and redeploy');
  if (env.deployEnv === 'production' && env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')) warn('Razorpay mode', 'TEST keys on Production — correct until the owner signs off docs/VERCEL.md §9');
}

await mongoose.disconnect().catch(() => {});
for (const [mark, name, detail] of results) console.log(`${mark} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter((r) => r[0] === '✗').length;
console.log(failed ? `\n${failed} problem(s) must be fixed before going live.` : '\nNo blocking problems found.');
process.exit(failed ? 1 : 0);
