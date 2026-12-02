/**
 * Background jobs, runnable three ways:
 *  - long-running servers: timers in server.js (JOBS_ENABLED=true)
 *  - Vercel: Vercel Cron calls GET /api/v1/internal/jobs/<name> with "Authorization: Bearer $CRON_SECRET"
 *  - Vercel (always): `opportunisticJobs` releases expired reservations at most once a minute per
 *    instance while handling normal API traffic — so the Hobby plan's once-a-day cron is enough.
 * Every job is idempotent and safe to run concurrently on several instances.
 */
import { keepAlive } from '../utils/background.js';
import { releaseExpiredReservations } from './orders.js';
import { reconcileRefunds } from './payments.js';
import { alert } from './alerts.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export const JOBS = {
  'release-reservations': () => releaseExpiredReservations(),
  'reconcile-refunds': () => reconcileRefunds(),
};

export async function runJob(name) {
  const started = Date.now();
  try {
    const result = await JOBS[name]();
    logger.info({ job: name, result, ms: Date.now() - started }, 'job finished');
    return result;
  } catch (err) {
    alert('job-failed', `Background job "${name}" failed`, {}, err);
    throw err;
  }
}

/** Run work after the response is sent where the platform supports it (Vercel), otherwise in the background. */
export function inBackground(promise) {
  return keepAlive(Promise.resolve(promise).catch((err) => logger.warn({ err: err.message }, 'background task failed')));
}

let lastRelease = 0;
const EVERY_MS = 60 * 1000;

/** Express middleware: piggy-back the reservation release on regular traffic (no timers needed). */
export function opportunisticJobs(_req, _res, next) {
  const now = Date.now();
  if (now - lastRelease >= EVERY_MS) {
    lastRelease = now;
    inBackground(runJob('release-reservations'));
  }
  next();
}

export const opportunisticEnabled = () => !env.JOBS_ENABLED && !env.isTest;
