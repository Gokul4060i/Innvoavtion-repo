/**
 * Work that finishes after the response has been sent (emails, notifications, alert webhooks).
 * On Vercel an instance can be suspended as soon as the response ends, so such promises are
 * registered with waitUntil() to keep the function alive until they settle. Elsewhere waitUntil is
 * a no-op and the promise simply runs on the long-lived process.
 */
import { waitUntil } from '@vercel/functions';

export function keepAlive(promise) {
  const p = Promise.resolve(promise);
  try {
    waitUntil(p);
  } catch {
    /* outside a Vercel request context */
  }
  return p;
}
