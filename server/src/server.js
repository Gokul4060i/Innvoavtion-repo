import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';
import { runJob } from './services/jobs.js';
import { alert } from './services/alerts.js';

await connectDb(env.MONGODB_URI);
const app = createApp();
const server = app.listen(env.PORT, () => logger.info({ port: env.PORT, env: env.NODE_ENV, razorpay: env.razorpayEnabled, smtp: Boolean(env.SMTP_HOST) }, 'API listening'));

// Release stock held by online orders that were never paid. Safe to run on several instances:
// each cancellation is conditional on the order still being 'pending'.
let timer;
let refundTimer;
if (env.JOBS_ENABLED) {
  timer = setInterval(() => {
    runJob('release-reservations').catch(() => {});
  }, 60 * 1000);
  timer.unref();
  // Settle refunds whose webhook never arrived.
  refundTimer = setInterval(() => {
    runJob('reconcile-refunds').catch(() => {});
  }, 15 * 60 * 1000);
  refundTimer.unref();
}

const shutdown = (signal, code = 0) => {
  logger.info({ signal }, 'shutting down');
  clearInterval(timer);
  clearInterval(refundTimer);
  server.close(async () => {
    await disconnectDb();
    process.exit(code);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => alert('unhandled-rejection', 'Unhandled promise rejection', {}, err));
process.on('uncaughtException', (err) => {
  alert('uncaught-exception', 'Uncaught exception — restarting', {}, err);
  shutdown('uncaughtException', 1);
});
