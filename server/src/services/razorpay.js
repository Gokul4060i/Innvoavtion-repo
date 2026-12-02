/**
 * Razorpay integration. Secrets never leave the server; the browser only receives the public
 * key id and a server-created order id. Signatures are verified with HMAC-SHA256 and a
 * constant-time comparison.
 */
import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { safeEqual } from './tokens.js';

let client = env.razorpayEnabled ? new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET }) : null;

/** Tests inject a stub with the same shape ({ orders: { create, fetchPayments }, payments: { fetch, refund } }). */
export const setRazorpayClient = (c) => {
  client = c;
};
export const razorpay = () => client;
export const razorpayConfigured = () => Boolean(client);

const hmac = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

/** Checkout success handler: signature = HMAC(order_id + "|" + payment_id, key_secret). */
export const verifyPaymentSignature = ({ orderId, paymentId, signature }) =>
  Boolean(env.RAZORPAY_KEY_SECRET && signature) && safeEqual(hmac(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature);

/** Webhook: signature = HMAC(raw request body, webhook_secret). Must use the raw bytes. */
export const verifyWebhookSignature = (rawBody, signature) =>
  Boolean(env.RAZORPAY_WEBHOOK_SECRET && signature) && safeEqual(hmac(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);

export const toPaise = (rupees) => Math.round(rupees * 100);
export const fromPaise = (paise) => Math.round(paise / 100);
