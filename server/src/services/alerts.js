/**
 * Operational alerts for things a person must look at: payment amount mismatches, webhook processing
 * failures, refund failures and server errors. Always logged at error level (so log-based alerting in
 * your host works); also posted to ALERT_WEBHOOK_URL if set. The webhook takes a JSON body with
 * `text` (Slack incoming webhook, Google Chat) and `content` (Discord), so most chat tools work as-is.
 * The same alert key is sent at most once every 10 minutes.
 */
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { keepAlive } from '../utils/background.js';

const lastSent = new Map();
const QUIET_MS = 10 * 60 * 1000;

/** `err` (optional) is logged with its stack trace but never sent to the webhook. */
export function alert(key, message, details = {}, err = undefined) {
  logger.error({ alert: key, ...details, ...(err && { err }) }, message);
  if (!env.ALERT_WEBHOOK_URL || env.isTest) return;
  const now = Date.now();
  if (now - (lastSent.get(key) || 0) < QUIET_MS) return;
  lastSent.set(key, now);
  const text = `[${env.STORE_ORIGIN}] ${message}${Object.keys(details).length ? `\n${JSON.stringify(details).slice(0, 800)}` : ''}`;
  keepAlive(fetch(env.ALERT_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(5000) }).catch((err) =>
    logger.warn({ err: err.message }, 'alert webhook failed'),
  ));
}
