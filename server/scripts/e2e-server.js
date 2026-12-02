/**
 * End-to-end test server. NEVER run this in production — it refuses to.
 *
 * Boots the real API against a throwaway in-memory MongoDB replica set, seeds the demo catalogue
 * with `scripts/seed.js --demo`, and swaps the Razorpay client for a local simulator (this
 * workspace and CI can't reach Razorpay). Payment signatures are produced with the same
 * HMAC-SHA256 scheme Razorpay uses, so the real verification code runs unchanged.
 *
 * Extra test-only routes live under /api/__e2e (mounted on a wrapper app, not inside the API):
 *   GET  /api/__e2e/outbox?to=email        emails "sent" (captured, not delivered)
 *   POST /api/__e2e/razorpay/pay           { razorpayOrderId, outcome: 'success' | 'failed' }
 *   POST /api/__e2e/razorpay/webhook-body  { event, razorpayOrderId, paymentId } → { body, signature }
 *   POST /api/__e2e/jobs/release-expired   run the reservation-expiry job now
 *   POST /api/__e2e/orders/:number/deliver mark an order delivered (to test returns and reviews)
 *   POST /api/__e2e/google/credential      { email, name?, sub?, email_verified?, hd? } → simulated Google ID token
 *
 *   PORT (default 4100), MONGOMS_SYSTEM_BINARY (optional path to a local mongod)
 */
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

if (process.env.NODE_ENV === 'production') {
  console.error('e2e-server refuses to run with NODE_ENV=production');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4100);
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });

export const E2E_ENV = {
  NODE_ENV: 'test',
  PORT: String(PORT),
  MONGODB_URI: replSet.getUri('brightnest_e2e'),
  JWT_SECRET: 'e2e-only-jwt-secret-0123456789abcdef0123456789',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:4174',
  BCRYPT_ROUNDS: '4',
  RATE_LIMIT_ENABLED: 'false',
  RAZORPAY_KEY_ID: 'rzp_test_e2e',
  GOOGLE_CLIENT_ID: 'e2e-google-client.apps.googleusercontent.com',
  RAZORPAY_KEY_SECRET: 'e2e_key_secret',
  RAZORPAY_WEBHOOK_SECRET: 'e2e_webhook_secret',
  JOBS_ENABLED: 'false',
  UPLOAD_DIR: path.join(here, '../tests/.uploads-e2e'),
  LOG_LEVEL: process.env.LOG_LEVEL || 'warn',
  SEED_ADMIN_NAME: 'Store Owner',
  SEED_ADMIN_EMAIL: 'owner@brightnest.example',
  SEED_ADMIN_PASSWORD: 'E2eOwnerPass2026',
  SEED_DEMO_PASSWORD: 'E2eDemoPass2026',
};
Object.assign(process.env, E2E_ENV);

// Async on purpose: a blocking spawnSync would stop this process from draining mongod's output and deadlock.
const seedCode = await new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(here, 'seed.js'), '--demo'], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.on('data', (d) => process.env.E2E_VERBOSE && process.stdout.write(d));
  child.on('exit', resolve);
});
if (seedCode !== 0) {
  console.error('seed failed');
  await replSet.stop();
  process.exit(1);
}

const { default: express } = await import('express');
const { connectDb } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const razorpay = await import('../src/services/razorpay.js');
const google = await import('../src/services/google.js');
const { outbox } = await import('../src/services/email.js');
const { releaseExpiredReservations } = await import('../src/services/orders.js');
const { Order } = await import('../src/models/index.js');

await connectDb(process.env.MONGODB_URI);

/* ---------------- Razorpay simulator (same shape as the official SDK) ---------------- */
let n = 0;
const gw = { orders: new Map(), payments: new Map(), refunds: [] };
razorpay.setRazorpayClient({
  orders: {
    create: async (body) => {
      const o = { id: `order_E2E${Date.now()}${++n}`, amount: body.amount, currency: body.currency, receipt: body.receipt, status: 'created', payments: [] };
      gw.orders.set(o.id, o);
      return o;
    },
    fetchPayments: async (id) => ({ items: gw.orders.get(id)?.payments || [] }),
  },
  payments: {
    fetch: async (id) => gw.payments.get(id) || { id, status: 'failed' },
    refund: async (paymentId, body) => {
      const r = { id: `rfnd_E2E${++n}`, payment_id: paymentId, amount: body.amount, status: 'pending' };
      gw.refunds.push(r);
      return r;
    },
  },
});
const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('hex');

/* ---------------- Google sign-in simulator ----------------
 * Stands in for Google's ID tokens: "<base64url payload>.<hmac>". The real route code (lookup by
 * Google id, linking rules, staff refusal, sessions) runs unchanged; only the signature check differs. */
const GOOGLE_SECRET = 'e2e-google-signing-secret';
google.setGoogleVerifier(async (token) => {
  const [body, sig] = String(token).split('.');
  if (!body || sig !== hmac(GOOGLE_SECRET, body)) throw new Error('invalid signature');
  const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (p.aud !== E2E_ENV.GOOGLE_CLIENT_ID) throw new Error('wrong audience');
  return p;
});

const e2e = express.Router();
e2e.use(express.json());
e2e.get('/outbox', (req, res) => res.json({ data: outbox.filter((m) => !req.query.to || m.to === req.query.to).map(({ to, template, subject, text }) => ({ to, template, subject, text })) }));
e2e.post('/razorpay/pay', (req, res) => {
  const order = gw.orders.get(req.body.razorpayOrderId);
  if (!order) return res.status(404).json({ error: { message: 'unknown gateway order' } });
  const failed = req.body.outcome === 'failed';
  const p = { id: `pay_E2E${++n}`, order_id: order.id, amount: order.amount, status: failed ? 'failed' : 'captured', method: 'upi', error_description: failed ? 'Payment declined by bank (simulated)' : undefined };
  gw.payments.set(p.id, p);
  order.payments.push(p);
  if (failed) return res.json({ data: { failed: true, paymentId: p.id, error: { description: p.error_description } } });
  res.json({ data: { razorpay_order_id: order.id, razorpay_payment_id: p.id, razorpay_signature: hmac(E2E_ENV.RAZORPAY_KEY_SECRET, `${order.id}|${p.id}`) } });
});
e2e.post('/razorpay/webhook-body', (req, res) => {
  const p = gw.payments.get(req.body.paymentId);
  const body = JSON.stringify({ entity: 'event', event: req.body.event, created_at: Math.floor(Date.now() / 1000), payload: { payment: { entity: p } } });
  res.json({ data: { body, signature: hmac(E2E_ENV.RAZORPAY_WEBHOOK_SECRET, body), eventId: `evt_E2E${++n}` } });
});
e2e.post('/google/credential', (req, res) => {
  const { email, name = 'Google User', sub = `g-${crypto.createHash('sha256').update(String(email)).digest('hex').slice(0, 16)}`, email_verified = true, hd, aud = E2E_ENV.GOOGLE_CLIENT_ID } = req.body;
  const body = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud, sub, email, name, email_verified, ...(hd && { hd }), exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  res.json({ data: { credential: `${body}.${hmac(GOOGLE_SECRET, body)}` } });
});
e2e.post('/jobs/release-expired', async (_req, res) => {
  await Order.updateMany({ status: 'pending', reservationExpiresAt: { $ne: null } }, { reservationExpiresAt: new Date(Date.now() - 1000) });
  res.json({ data: await releaseExpiredReservations() });
});
e2e.post('/orders/:number/deliver', async (req, res) => {
  const o = await Order.findOne({ number: req.params.number });
  if (!o) return res.status(404).end();
  o.status = 'delivered';
  if (o.paymentMethod === 'cod') o.paymentStatus = 'paid';
  o.timeline.push({ status: 'delivered', label: 'Delivered', at: new Date() });
  await o.save();
  res.json({ data: { ok: true } });
});

const app = express();
app.use('/api/__e2e', e2e);
app.use(createApp());
const server = app.listen(PORT, () => console.log(`e2e API on http://localhost:${PORT} (db ${E2E_ENV.MONGODB_URI})`));

const stop = async () => {
  server.close();
  await replSet.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
