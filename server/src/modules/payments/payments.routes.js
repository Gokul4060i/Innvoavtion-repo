import { alert } from '../../services/alerts.js';
import express, { Router } from 'express';
import { z } from 'zod';
import { Order, Payment, WebhookEvent } from '../../models/index.js';
import { requireCustomer, requirePermission } from '../../middleware/auth.js';
import { validate, idParam, objectId } from '../../middleware/validate.js';
import { verifyPaymentSignature, verifyWebhookSignature, razorpay, razorpayConfigured } from '../../services/razorpay.js';
import { capturePayment, failPayment, refundProcessed, retryFailedRefunds } from '../../services/payments.js';
import { paymentIntent, serializeOrder } from '../../services/orders.js';
import { audit } from '../../services/audit.js';
import { logger } from '../../config/logger.js';
import { ApiError, handler, ok } from '../../utils/http.js';

const r = Router();

/**
 * POST /payments/razorpay/verify — called by the browser after Razorpay Checkout succeeds.
 * We verify the HMAC signature with our secret and the amount against our own record.
 */
r.post(
  '/razorpay/verify',
  requireCustomer,
  validate({
    body: z.object({
      orderId: objectId,
      razorpay_order_id: z.string().trim().min(1).max(64),
      razorpay_payment_id: z.string().trim().min(1).max(64),
      razorpay_signature: z.string().trim().min(1).max(256),
    }),
  }),
  handler(async (req, res) => {
    // Without a gateway client we can't confirm capture or amount, so never accept a payment on signature alone.
    if (!razorpayConfigured()) throw new ApiError(503, 'ONLINE_PAYMENT_UNAVAILABLE', 'Online payments are not available right now.');
    const order = await Order.findOne({ _id: req.body.orderId, user: req.user.id });
    if (!order) throw ApiError.notFound('Order');
    const payment = await Payment.findOne({ order: order._id, providerOrderId: req.body.razorpay_order_id });
    if (!payment) throw new ApiError(400, 'PAYMENT_MISMATCH', 'This payment does not belong to the order.');
    const valid = verifyPaymentSignature({ orderId: req.body.razorpay_order_id, paymentId: req.body.razorpay_payment_id, signature: req.body.razorpay_signature });
    if (!valid) {
      logger.warn({ order: order.number }, 'invalid razorpay signature');
      throw new ApiError(400, 'INVALID_SIGNATURE', 'We could not verify this payment. If money was deducted it will be confirmed or refunded automatically.');
    }
    // Cross-check with Razorpay: the signature proves authenticity, the fetch confirms capture + amount.
    let gp;
    try {
      gp = await razorpay().payments.fetch(req.body.razorpay_payment_id);
    } catch (err) {
      // The webhook (or the reservation job) will still confirm the payment once Razorpay answers.
      logger.warn({ err: err?.error?.description || err.message, order: order.number }, 'razorpay payment lookup failed');
      throw new ApiError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', "We couldn't confirm your payment with Razorpay just now. If money was taken, your order will update automatically within a few minutes.");
    }
    if (gp.order_id !== req.body.razorpay_order_id) throw new ApiError(400, 'PAYMENT_MISMATCH', 'Payment does not match this order.');
    if (!['captured', 'authorized'].includes(gp.status)) throw new ApiError(409, 'PAYMENT_NOT_CAPTURED', 'The payment has not completed yet. We will update your order once it does.');
    const amountPaise = gp.amount;
    const method = gp.method;
    const result = await capturePayment({ providerOrderId: req.body.razorpay_order_id, providerPaymentId: req.body.razorpay_payment_id, method, amountPaise, source: 'checkout' });
    if (result.status === 'amount_mismatch') throw new ApiError(400, 'AMOUNT_MISMATCH', 'Payment amount does not match the order. Our team has been alerted.');
    ok(res, serializeOrder(await Order.findById(order._id)));
  }),
);

/** Re-open Razorpay Checkout for an unpaid order that is still reserved. */
r.get(
  '/razorpay/intent/:id',
  requireCustomer,
  validate({ params: idParam }),
  handler(async (req, res) => {
    const order = await Order.findOne({ _id: req.params.id, user: req.user.id });
    if (!order) throw ApiError.notFound('Order');
    const intent = paymentIntent(order, await Payment.findOne({ order: order._id }), req.user);
    if (!intent) throw ApiError.conflict('This order is not awaiting online payment.');
    ok(res, intent);
  }),
);

/** Admin: retry a refund that the gateway rejected. */
r.post(
  '/:id/retry-refund',
  requirePermission('orders.manage'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const payment = await Payment.findById(req.params.id);
    if (!payment) throw ApiError.notFound('Payment');
    const p = await retryFailedRefunds(payment);
    await audit(req, { action: 'refund_retry', entity: 'payment', entityId: p._id, detail: `Status ${p.status}` });
    ok(res, { id: String(p._id), status: p.status });
  }),
);

export default r;

/**
 * Webhook router — mounted BEFORE the JSON body parser because the signature covers the raw bytes.
 * Idempotency: each event id is stored with a unique index; redeliveries return 200 without
 * reprocessing. If processing fails the record is removed and we answer 500 so Razorpay retries.
 */
export const webhook = Router();
webhook.post(
  '/razorpay',
  express.raw({ type: 'application/json', limit: '256kb' }),
  handler(async (req, res) => {
    // The signature covers the exact bytes Razorpay sent. express.raw gives us a Buffer; a string is
    // accepted too (some hosts hand over the body that way). A pre-parsed object can't be verified —
    // on Vercel that means NODEJS_HELPERS=0 is missing from the build environment.
    const raw = Buffer.isBuffer(req.body) ? req.body : typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.from('');
    if (!raw.length && req.body && typeof req.body === 'object') {
      alert('webhook-body', 'Webhook body arrived pre-parsed, so its signature cannot be checked. On Vercel set NODEJS_HELPERS=0 and redeploy.');
      return res.status(500).json({ error: { code: 'WEBHOOK_BODY_UNAVAILABLE', message: 'Raw body unavailable.' } });
    }
    if (!verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) {
      logger.warn('razorpay webhook with invalid signature');
      return res.status(400).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature.' } });
    }
    let event;
    try {
      event = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed payload.' } });
    }
    const eventId = req.get('x-razorpay-event-id') || `${event.event}:${event.payload?.payment?.entity?.id || event.payload?.refund?.entity?.id}:${event.created_at}`;

    try {
      await WebhookEvent.create({ provider: 'razorpay', eventId, type: event.event });
    } catch (err) {
      if (err?.code === 11000) {
        const prior = await WebhookEvent.findOne({ provider: 'razorpay', eventId }).lean();
        if (prior?.status === 'processed') return res.status(200).json({ data: { duplicate: true } });
        return res.status(409).json({ error: { code: 'IN_PROGRESS', message: 'Event is being processed.' } });
      }
      throw err;
    }

    try {
      const pay = event.payload?.payment?.entity;
      const refund = event.payload?.refund?.entity;
      let outcome = { status: 'ignored' };
      switch (event.event) {
        case 'payment.captured':
        case 'order.paid':
          outcome = await capturePayment({ providerOrderId: pay.order_id, providerPaymentId: pay.id, method: pay.method, amountPaise: pay.amount, source: 'webhook' });
          break;
        case 'payment.failed':
          outcome = await failPayment({ providerOrderId: pay.order_id, providerPaymentId: pay.id, reason: pay.error_description });
          break;
        case 'refund.processed':
          outcome = await refundProcessed({ providerPaymentId: refund.payment_id, providerRefundId: refund.id, amountPaise: refund.amount });
          break;
        default:
          break;
      }
      await WebhookEvent.updateOne({ provider: 'razorpay', eventId }, { status: 'processed' });
      logger.info({ event: event.event, eventId, outcome: outcome.status }, 'razorpay webhook processed');
      return res.status(200).json({ data: { received: true, outcome: outcome.status } });
    } catch (err) {
      await WebhookEvent.deleteOne({ provider: 'razorpay', eventId });
      alert('webhook-failed', 'Razorpay webhook processing failed; Razorpay will retry it. Repeated alerts need attention.', { eventId, error: err.message });
      return res.status(500).json({ error: { code: 'WEBHOOK_FAILED', message: 'Processing failed; retry.' } });
    }
  }),
);
