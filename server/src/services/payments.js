/**
 * Payment state machine. Orders are only ever marked paid by the server after it has verified
 * a Razorpay signature (checkout callback or webhook) — never because the browser said so.
 * All handlers are idempotent: replaying the same callback or webhook changes nothing.
 */
import { alert } from './alerts.js';
import { Order, Payment } from '../models/index.js';
import { withTransaction } from '../config/db.js';
import { logger } from '../config/logger.js';
import { razorpay, razorpayConfigured, toPaise, fromPaise } from './razorpay.js';
import { notify, notifyStaff } from './notify.js';
import { ApiError } from '../utils/http.js';

const DONE = ['captured', 'refund_pending', 'partially_refunded', 'refunded'];

export async function capturePayment({ providerOrderId, providerPaymentId, method, amountPaise, source }) {
  const existing = await Payment.findOne({ providerOrderId });
  if (!existing) {
    logger.warn({ providerOrderId, source }, 'payment for unknown gateway order');
    return { status: 'ignored' };
  }
  if (DONE.includes(existing.status)) return { status: 'duplicate', payment: existing };
  if (amountPaise != null && amountPaise !== toPaise(existing.amount)) {
    // Never mark paid; flag for a human. Returning (not throwing) stops webhook retry loops.
    alert('payment-amount-mismatch', 'Payment amount does not match the order — check it in Razorpay before shipping.', { providerOrderId, amountPaise, expected: toPaise(existing.amount) });
    return { status: 'amount_mismatch' };
  }

  const result = await withTransaction(async (session) => {
    // Conditional update = idempotency guard even if two deliveries race.
    const payment = await Payment.findOneAndUpdate(
      { _id: existing._id, status: { $in: ['created', 'pending', 'failed', 'cancelled'] } },
      { status: 'captured', providerPaymentId, method, capturedAt: new Date(), failureReason: null },
      { returnDocument: 'after', session },
    );
    if (!payment) return { status: 'duplicate' };
    const order = await Order.findById(payment.order, null, { session });
    order.paymentStatus = 'paid';
    let lateForCancelledOrder = false;
    if (order.status === 'pending') {
      order.status = 'processing';
      order.reservationExpiresAt = undefined;
      order.timeline.push({ status: 'processing', label: 'Payment verified — preparing order', at: new Date(), by: 'System' });
    } else if (order.status === 'cancelled') {
      lateForCancelledOrder = true; // stock already released: refund automatically
    }
    await order.save({ session });
    return { status: 'captured', payment, order, lateForCancelledOrder };
  });

  if (result.status !== 'captured') return result;
  const { order, payment } = result;
  if (result.lateForCancelledOrder) {
    order.paymentStatus = 'refund_pending';
    await order.save();
    await startRefund(payment, order.total, 'Payment arrived after the order expired');
    return { status: 'refunded_late', payment };
  }
  notify(order.user, { type: 'payment_received', title: `Payment received for ${order.number}`, link: `/account/orders/${order._id}` }, { template: 'orderPaid', data: { order } });
  notifyStaff('orders.process', { type: 'order_ready', title: `New order ${order.number}`, body: 'Paid online — ready to pack.', link: `/staff/orders/${order._id}` });
  return result;
}

export async function failPayment({ providerOrderId, providerPaymentId, reason }) {
  const p = await Payment.findOneAndUpdate({ providerOrderId, status: { $in: ['created', 'pending'] } }, { status: 'failed', providerPaymentId, failureReason: reason?.slice(0, 200) }, { returnDocument: 'after' });
  if (p) await Order.updateOne({ _id: p.order, status: 'pending' }, { paymentStatus: 'failed' });
  return { status: p ? 'failed' : 'ignored' };
}

/**
 * Start a refund through the gateway (Razorpay) or record a manual one (COD).
 * Never throws: a gateway failure is recorded on the payment for an admin to retry.
 */
export async function startRefund(payment, amount, reason) {
  if (amount <= 0) return payment;
  if (payment.provider === 'cod') {
    payment.refunds.push({ amount, status: 'processed', reason: `${reason} (manual refund — record bank transfer)` });
    await settleRefunds(payment);
    return payment;
  }
  if (!razorpayConfigured() || !payment.providerPaymentId) {
    payment.refunds.push({ amount, status: 'failed', reason: `${reason} — gateway unavailable` });
    payment.status = 'refund_pending';
    await payment.save();
    return payment;
  }
  try {
    const r = await razorpay().payments.refund(payment.providerPaymentId, { amount: toPaise(amount), speed: 'normal', notes: { reason: reason.slice(0, 200) } });
    payment.refunds.push({ providerRefundId: r.id, amount: fromPaise(r.amount ?? toPaise(amount)), status: r.status === 'processed' ? 'processed' : 'pending', reason });
  } catch (err) {
    alert('refund-failed', 'A Razorpay refund failed — retry it from the order page.', { payment: String(payment._id), error: err?.error?.description || err.message });
    payment.refunds.push({ amount, status: 'failed', reason: `${reason} — ${err?.error?.description || err.message}`.slice(0, 200) });
  }
  return settleRefunds(payment);
}

/** Recompute payment + order refund status from the refund entries. */
export async function settleRefunds(payment) {
  const processed = payment.refunds.filter((r) => r.status === 'processed').reduce((s, r) => s + r.amount, 0);
  const pending = payment.refunds.some((r) => r.status === 'pending' || r.status === 'failed');
  payment.status = processed >= payment.amount ? 'refunded' : pending ? 'refund_pending' : processed > 0 ? 'partially_refunded' : payment.status;
  await payment.save();
  const order = await Order.findById(payment.order);
  if (order) {
    order.refundedAmount = processed;
    order.paymentStatus = processed >= order.total ? 'refunded' : pending ? 'refund_pending' : processed > 0 ? 'partially_refunded' : order.paymentStatus;
    await order.save();
  }
  return payment;
}

export async function refundProcessed({ providerPaymentId, providerRefundId, amountPaise }) {
  const payment = await Payment.findOne({ providerPaymentId });
  if (!payment) return { status: 'ignored' };
  const entry = payment.refunds.find((r) => r.providerRefundId === providerRefundId);
  if (entry?.status === 'processed') return { status: 'duplicate' };
  if (entry) entry.status = 'processed';
  else payment.refunds.push({ providerRefundId, amount: fromPaise(amountPaise), status: 'processed', reason: 'Refund processed (gateway)' });
  await settleRefunds(payment);
  return { status: 'processed' };
}

/**
 * Safety net for missed refund webhooks: asks Razorpay about refunds still pending after an hour
 * and settles them. Runs from the background job every 15 minutes.
 */
export async function reconcileRefunds({ olderThanMs = 60 * 60 * 1000 } = {}) {
  if (!razorpayConfigured()) return 0;
  const cutoff = new Date(Date.now() - olderThanMs);
  const payments = await Payment.find({ refunds: { $elemMatch: { status: 'pending', providerRefundId: { $exists: true }, at: { $lt: cutoff } } } }).limit(50);
  let settled = 0;
  for (const payment of payments) {
    let changed = false;
    for (const r of payment.refunds.filter((x) => x.status === 'pending' && x.providerRefundId)) {
      try {
        const g = await razorpay().payments.fetchRefund(payment.providerPaymentId, r.providerRefundId);
        if (g.status === 'processed' || g.status === 'failed') {
          r.status = g.status;
          changed = true;
          if (g.status === 'failed') alert('refund-failed', 'A Razorpay refund failed — retry it from the order page.', { payment: String(payment._id), refund: r.providerRefundId });
        }
      } catch (err) {
        logger.warn({ err: err.message, refund: r.providerRefundId }, 'refund status check failed');
      }
    }
    if (changed) {
      await settleRefunds(payment);
      settled += 1;
    }
  }
  return settled;
}

export async function retryFailedRefunds(payment) {
  const failed = payment.refunds.filter((r) => r.status === 'failed');
  if (!failed.length) throw ApiError.conflict('There is no failed refund to retry.');
  const amount = failed.reduce((s, r) => s + r.amount, 0);
  payment.refunds = payment.refunds.filter((r) => r.status !== 'failed');
  return startRefund(payment, amount, 'Refund retry');
}

