/**
 * Order lifecycle. Every multi-document change (stock + coupon + order + payment + cart) runs
 * in one MongoDB transaction, so a failure part-way through leaves nothing half-written.
 * External side effects (Razorpay calls, emails) happen only before or after the transaction.
 */
import mongoose from 'mongoose';
import { Order, Payment, Cart, Address, Coupon, CouponUsage, Task, nextNumber } from '../models/index.js';
import { withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { priceItems, getSettings } from './pricing.js';
import { changeStock } from './catalog.js';
import { razorpay, razorpayConfigured, toPaise } from './razorpay.js';
import { notify, notifyStaff } from './notify.js';
import { audit } from './audit.js';
import { startRefund } from './payments.js';
import { ApiError } from '../utils/http.js';

export const STATUS_LABEL = {
  pending: 'Order placed — awaiting payment',
  processing: 'Order confirmed — preparing',
  packed: 'Packed and ready for dispatch',
  shipped: 'Handed to courier',
  delivered: 'Delivered',
  cancelled: 'Order cancelled',
  returned: 'Returned and refunded',
};

const NEXT = { pending: ['processing', 'cancelled'], processing: ['packed', 'cancelled'], packed: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [], returned: [] };
/** Build a courier tracking link from an admin-configured https template (or null). */
export function trackingLink(template, number) {
  if (!template || !/^https:\/\//.test(template)) return null;
  return template.includes('{tracking}') ? template.split('{tracking}').join(encodeURIComponent(number)) : template;
}

export const allowedTransitions = (status) => NEXT[status] || [];

export function serializeOrder(o, { staff = false } = {}) {
  const x = typeof o.toObject === 'function' ? o.toObject() : o;
  return {
    id: String(x._id),
    number: x.number,
    customerId: String(x.user?._id || x.user),
    customerName: x.customerName,
    customerEmail: x.customerEmail,
    items: x.items.map((i) => ({
      productId: i.product ? String(i.product) : null,
      variantId: String(i.variantId),
      name: i.name,
      variantLabel: i.variantLabel,
      sku: i.sku,
      tone: i.tone,
      image: i.image,
      price: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
      taxRate: i.taxRate || 0,
      hsn: i.hsn || '',
      returnedQuantity: i.returnedQuantity || 0,
    })),
    subtotal: x.subtotal,
    shipping: x.shipping,
    codFee: x.codFee || 0,
    discount: x.discount,
    tax: x.tax || 0,
    taxLabel: x.taxLabel || 'GST',
    taxInclusive: x.taxInclusive !== false,
    chargesTaxRate: x.chargesTaxRate || 0,
    total: x.total,
    refundedAmount: x.refundedAmount || 0,
    couponCode: x.couponCode,
    status: x.status,
    paymentMethod: x.paymentMethod,
    paymentStatus: x.paymentStatus,
    shippingAddress: x.shippingAddress,
    shippingMethod: x.shippingMethod,
    notes: x.notes,
    courier: x.courier || null,
    trackingNumber: x.trackingNumber || null,
    trackingUrl: x.trackingUrl || null,
    cancelReason: x.cancelReason || null,
    reservationExpiresAt: x.status === 'pending' ? x.reservationExpiresAt : null,
    timeline: (x.timeline || []).map(({ status, label, at, by }) => ({ status, label, at, by: staff ? by : undefined })),
    placedAt: x.placedAt,
    ...(staff
      ? {
          assignedTo: x.assignedTo ? { id: String(x.assignedTo._id || x.assignedTo), name: x.assignedTo.name } : null,
          internalNotes: (x.internalNotes || []).map((n) => ({ id: String(n._id), author: n.authorName, text: n.text, at: n.at })),
        }
      : {}),
  };
}

const pushTimeline = (order, status, by) => order.timeline.push({ status, label: STATUS_LABEL[status] || status, at: new Date(), by });

/* ------------------------------------------------------------------ */
/* Checkout                                                            */
/* ------------------------------------------------------------------ */
export async function createOrder(req, { addressId, shippingMethod, paymentMethod, notes, checkoutKey }) {
  const userId = req.user.id;
  if (checkoutKey) {
    const existing = await Order.findOne({ user: userId, checkoutKey });
    if (existing) return { order: existing, payment: await Payment.findOne({ order: existing._id }), replayed: true };
  }

  const address = await Address.findOne({ _id: addressId, user: userId }).lean();
  if (!address) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a delivery address.', [{ field: 'body.addressId', message: 'Unknown address' }]);
  const cart = await Cart.findOne({ user: userId });
  if (!cart?.items.length) throw ApiError.unprocessable('Your cart is empty.', 'CART_EMPTY');
  const items = cart.items.map((i) => ({ productId: i.product, variantId: i.variantId, quantity: i.quantity }));
  const pricingOpts = { couponCode: cart.couponCode, shippingMethod, paymentMethod, userId };

  // Price once up-front (strict) so we know the amount for the payment gateway.
  const quote = await priceItems(items, { ...pricingOpts, strict: true });
  if (paymentMethod === 'razorpay' && !razorpayConfigured()) throw ApiError.unprocessable('Online payment is not configured on this store yet.', 'ONLINE_PAYMENT_UNAVAILABLE');

  const number = `BN-${await nextNumber('order', 10544)}`;
  let gatewayOrder = null;
  if (paymentMethod === 'razorpay') {
    try {
      gatewayOrder = await razorpay().orders.create({ amount: toPaise(quote.total), currency: 'INR', receipt: number, notes: { orderNumber: number, userId } });
    } catch (err) {
      // Nothing has been reserved or saved yet, so the customer can simply retry or choose COD.
      logger.warn({ err: err?.error?.description || err.message, order: number }, 'razorpay order creation failed');
      throw new ApiError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', 'Online payment is temporarily unavailable. Please try again in a minute or choose cash on delivery. You have not been charged.');
    }
  }

  let order;
  let payment;
  try {
    ({ order, payment } = await withTransaction(async (session) => {
      // Reserve stock first: when many shoppers buy the same item, conflicting transactions abort
      // (and retry) right here, before doing any other work.
      for (const line of quote.lines) {
        await changeStock({ variantId: line.variantId, delta: -line.quantity, type: 'sale', reference: number, note: `Order ${number}`, actor: null, session, product: line.product });
      }
      // Re-price inside the transaction: the snapshot below is exactly what was charged.
      const q = await priceItems(items, { ...pricingOpts, session, strict: true, stockReserved: true });
      if (q.total !== quote.total) throw ApiError.conflict('Prices changed while you were checking out. Please review your cart.', 'PRICE_CHANGED');
      if (q.coupon) {
        const upd = await Coupon.updateOne(
          { _id: q.coupon._id, active: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$used', '$usageLimit'] } }] },
          { $inc: { used: 1 } },
          { session },
        );
        if (!upd.modifiedCount) throw new ApiError(400, 'COUPON_INVALID', 'This code has reached its usage limit.');
        if (q.coupon.perCustomerLimit) {
          const limitHit = () => new ApiError(400, 'COUPON_INVALID', "You've already used this code.", [{ field: 'couponCode', message: "You've already used this code." }]);
          try {
            await CouponUsage.findOneAndUpdate(
              { coupon: q.coupon._id, user: userId, used: { $lt: q.coupon.perCustomerLimit } },
              { $inc: { used: 1 } },
              { upsert: true, session },
            );
          } catch (err) {
            // Filter didn't match because the limit is reached → the upsert collides with the unique index.
            if (err?.code === 11000) throw limitHit();
            throw err;
          }
        }
      }

      const online = paymentMethod === 'razorpay';
      const status = online ? 'pending' : 'processing';
      const [o] = await Order.create(
        [
          {
            number,
            user: userId,
            customerName: req.user.name,
            customerEmail: req.user.email,
            checkoutKey,
            items: q.lines.map((l) => ({ product: l.productId, variantId: l.variantId, name: l.name, variantLabel: l.variantLabel, sku: l.sku, tone: l.tone, image: l.image, unitPrice: l.price, quantity: l.quantity, lineTotal: l.price * l.quantity, taxRate: q.taxRates.get(String(l.variantId))?.rate ?? 0, hsn: q.taxRates.get(String(l.variantId))?.hsn || '' })),
            subtotal: q.subtotal,
            shipping: q.shipping,
            codFee: q.codFee,
            discount: q.discount,
            tax: q.tax,
            taxLabel: q.taxLabel,
            taxInclusive: q.taxInclusive,
            chargesTaxRate: q.chargesTaxRate,
            total: q.total,
            couponCode: q.couponCode,
            status,
            paymentMethod,
            paymentStatus: 'pending',
            shippingAddress: { name: address.name, phone: address.phone, line1: address.line1, line2: address.line2, city: address.city, state: address.state, postalCode: address.postalCode, country: address.country },
            shippingMethod,
            notes,
            reservationExpiresAt: online ? new Date(Date.now() + env.PAYMENT_RESERVATION_MINUTES * 60 * 1000) : undefined,
            timeline: online
              ? [{ status: 'pending', label: STATUS_LABEL.pending }]
              : [
                  { status: 'pending', label: 'Order placed — cash on delivery' },
                  { status: 'processing', label: STATUS_LABEL.processing },
                ],
          },
        ],
        { session },
      );
      const [p] = await Payment.create(
        [{ order: o._id, user: userId, provider: paymentMethod, amount: q.total, status: online ? 'created' : 'pending', providerOrderId: gatewayOrder?.id }],
        { session },
      );
      cart.items = [];
      cart.couponCode = null;
      await cart.save({ session });
      return { order: o, payment: p };
    }));
  } catch (err) {
    // Two identical submissions raced: return the order the other request created.
    if (err?.code === 11000 && checkoutKey && /checkoutKey/.test(err.message)) {
      const existing = await Order.findOne({ user: userId, checkoutKey });
      if (existing) return { order: existing, payment: await Payment.findOne({ order: existing._id }), replayed: true };
    }
    throw err;
  }

  notify(userId, { type: 'order_placed', title: `Order ${order.number} placed`, body: `Total ₹${order.total}`, link: `/account/orders/${order._id}` }, { template: 'orderPlaced', data: { order }, to: req.user.email });
  if (paymentMethod === 'cod') notifyStaff('orders.process', { type: 'order_ready', title: `New order ${order.number}`, body: 'Ready to pack (COD).', link: `/staff/orders/${order._id}` });
  return { order, payment, replayed: false };
}

export function paymentIntent(order, payment, user) {
  if (order.paymentMethod !== 'razorpay' || order.status !== 'pending' || !payment?.providerOrderId) return null;
  return {
    provider: 'razorpay',
    keyId: env.RAZORPAY_KEY_ID,
    razorpayOrderId: payment.providerOrderId,
    amount: toPaise(order.total),
    currency: 'INR',
    orderNumber: order.number,
    expiresAt: order.reservationExpiresAt,
    prefill: { name: user?.name, email: user?.email, contact: order.shippingAddress?.phone },
  };
}

/* ------------------------------------------------------------------ */
/* Status changes                                                      */
/* ------------------------------------------------------------------ */
export async function transitionOrder(req, orderId, to, extra = {}) {
  const order = await withTransaction(async (session) => {
    const o = await Order.findById(orderId, null, { session });
    if (!o) throw ApiError.notFound('Order');
    if (!allowedTransitions(o.status).includes(to)) throw ApiError.conflict(`Can't move an order from “${o.status}” to “${to}”.`, 'INVALID_TRANSITION');
    if (to === 'cancelled') throw ApiError.badRequest('Use the cancel endpoint.');
    if (to === 'processing' && o.paymentStatus !== 'paid') throw ApiError.conflict('This order is waiting for payment. It moves to processing automatically once the payment is verified.', 'PAYMENT_REQUIRED');

    if (req.user.role !== 'admin' && !req.user.permissions.has('orders.manage')) {
      // Fulfilment staff can only work on orders that are theirs (or unclaimed, which they claim).
      if (o.assignedTo && String(o.assignedTo) !== req.user.id) throw ApiError.forbidden('This order is assigned to someone else.');
      o.assignedTo = req.user.id;
    }
    if (to === 'shipped') {
      if (!extra.courier || !extra.trackingNumber) throw new ApiError(400, 'VALIDATION_ERROR', 'Courier and tracking number are required to dispatch.');
      o.courier = extra.courier;
      o.trackingNumber = extra.trackingNumber;
      const courier = (await getSettings(session)).shipping.couriers?.find((c) => c.name.toLowerCase() === extra.courier.toLowerCase());
      o.trackingUrl = trackingLink(courier?.trackingUrl, extra.trackingNumber);
    }
    if (to === 'delivered' && o.paymentMethod === 'cod') {
      o.paymentStatus = 'paid';
      await Payment.updateOne({ order: o._id }, { status: 'captured', capturedAt: new Date() }, { session });
    }
    o.status = to;
    pushTimeline(o, to, req.user.name);
    await o.save({ session });
    if (to === 'shipped') await Task.updateMany({ relatedType: 'order', relatedId: o._id, status: { $ne: 'done' } }, { status: 'done', completedAt: new Date() }, { session });
    await audit(req, { action: to === 'shipped' ? 'dispatched' : 'updated', entity: 'order', entityId: o._id, label: o.number, detail: `Status → ${to}${to === 'shipped' ? ` via ${o.courier} ${o.trackingNumber}` : ''}` }, session);
    return o;
  });

  const link = `/account/orders/${order._id}`;
  if (to === 'shipped') notify(order.user, { type: 'order_shipped', title: `${order.number} has shipped`, body: `${order.courier} · ${order.trackingNumber}`, link }, { template: 'orderShipped', data: { order } });
  if (to === 'delivered') notify(order.user, { type: 'order_delivered', title: `${order.number} was delivered`, link }, { template: 'orderDelivered', data: { order } });
  return order;
}

/**
 * Cancel: restock every line, release the coupon use, and refund if money was taken.
 * by = 'customer' | 'staff' | 'system'
 */
export async function cancelOrder(req, orderId, { reason, by }) {
  const settings = await getSettings();
  const { order, refundNeeded } = await withTransaction(async (session) => {
    const o = await Order.findById(orderId, null, { session });
    if (!o) throw ApiError.notFound('Order');
    if (by === 'customer') {
      if (String(o.user) !== req.user.id) throw ApiError.notFound('Order');
      if (!settings.returns.customerCancelStatuses.includes(o.status)) throw ApiError.conflict('This order can no longer be cancelled online. Contact us for help.', 'NOT_CANCELLABLE');
    } else if (by === 'system') {
      if (o.status !== 'pending') return { order: o, refundNeeded: false, skipped: true };
    } else if (!allowedTransitions(o.status).includes('cancelled')) {
      throw ApiError.conflict(`A ${o.status} order can't be cancelled.`, 'NOT_CANCELLABLE');
    }

    for (const it of o.items) {
      await changeStock({ variantId: it.variantId, delta: it.quantity, type: 'cancellation', reference: o.number, note: `Cancelled: ${o.number}`, actor: by === 'system' ? null : req.user, session, product: { name: it.name, variants: [] } });
    }
    if (o.couponCode) {
      const c = await Coupon.findOneAndUpdate({ code: o.couponCode, used: { $gt: 0 } }, { $inc: { used: -1 } }, { session });
      if (c) await CouponUsage.updateOne({ coupon: c._id, user: o.user, used: { $gt: 0 } }, { $inc: { used: -1 } }, { session });
    }

    const paid = o.paymentStatus === 'paid';
    o.status = 'cancelled';
    o.cancelReason = reason;
    o.paymentStatus = paid ? 'refund_pending' : 'cancelled';
    pushTimeline(o, 'cancelled', by === 'system' ? 'System' : req.user.name);
    await o.save({ session });
    if (!paid) await Payment.updateMany({ order: o._id, status: { $in: ['created', 'pending', 'failed'] } }, { status: 'cancelled' }, { session });
    await Task.updateMany({ relatedType: 'order', relatedId: o._id, status: { $ne: 'done' } }, { status: 'done', completedAt: new Date() }, { session });
    if (by !== 'customer') await audit(by === 'system' ? null : req, { action: 'cancelled', entity: 'order', entityId: o._id, label: o.number, detail: reason }, session);
    return { order: o, refundNeeded: paid };
  });

  if (order.status !== 'cancelled') return order;
  if (refundNeeded) {
    const payment = await Payment.findOne({ order: order._id, status: 'captured' });
    if (payment) await startRefund(payment, order.total - (order.refundedAmount || 0), `Order cancelled: ${reason}`);
  }
  notify(order.user, { type: 'order_cancelled', title: `${order.number} cancelled`, body: reason, link: `/account/orders/${order._id}` }, { template: 'orderCancelled', data: { order, refund: refundNeeded ? order.total : 0 } });
  return Order.findById(order._id);
}

/**
 * Release stock held by unpaid online orders whose reservation expired. Before cancelling,
 * ask Razorpay whether a payment actually went through (webhook may be delayed).
 */
export async function releaseExpiredReservations(now = new Date()) {
  const { capturePayment } = await import('./payments.js');
  const expired = await Order.find({ status: 'pending', paymentMethod: 'razorpay', reservationExpiresAt: { $lt: now } }).limit(100);
  let cancelled = 0;
  for (const o of expired) {
    try {
      const payment = await Payment.findOne({ order: o._id });
      if (razorpayConfigured() && payment?.providerOrderId) {
        const res = await razorpay().orders.fetchPayments(payment.providerOrderId);
        const captured = res?.items?.find((p) => p.status === 'captured');
        if (captured) {
          await capturePayment({ providerOrderId: payment.providerOrderId, providerPaymentId: captured.id, method: captured.method, amountPaise: captured.amount, source: 'reconciliation' });
          continue;
        }
      }
      await cancelOrder(null, o._id, { reason: 'Payment not completed in time', by: 'system' });
      cancelled += 1;
    } catch (err) {
      logger.error({ err, order: o.number }, 'reservation release failed');
    }
  }
  return cancelled;
}

export const isObjectId = (v) => mongoose.isValidObjectId(v);
