import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Order, Payment, User } from '../../models/index.js';
import { requireCustomer, requireStaff, requirePermission, can, staffHolds } from '../../middleware/auth.js';
import { validate, idParam, objectId, paginationQuery } from '../../middleware/validate.js';
import { createOrder, paymentIntent, serializeOrder, transitionOrder, cancelOrder, allowedTransitions } from '../../services/orders.js';
import { audit } from '../../services/audit.js';
import { ApiError, handler, ok, created, paging, pageMeta, escapeRegex } from '../../utils/http.js';

const r = Router();
const statusEnum = z.enum(['pending', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned']);

/* ------------------------------ customer ------------------------------ */

/** POST /orders — checkout from the server-side cart. Body contains choices only, never prices. */
r.post(
  '/',
  requireCustomer,
  validate({
    body: z.object({
      addressId: objectId,
      shippingMethod: z.enum(['standard', 'express']).default('standard'),
      paymentMethod: z.enum(['razorpay', 'cod']),
      notes: z.string().trim().max(300).optional().default(''),
      checkoutKey: z.string().trim().min(8).max(64).regex(/^[\w-]+$/).optional(),
    }),
  }),
  handler(async (req, res) => {
    const { order, payment, replayed } = await createOrder(req, req.body);
    const body = { order: serializeOrder(order), payment: paymentIntent(order, payment, req.user), replayed };
    return replayed ? ok(res, body) : created(res, body);
  }),
);

r.get(
  '/mine',
  requireCustomer,
  validate({ query: z.object({ status: statusEnum.optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const filter = { user: req.user.id, ...(req.query.status && { status: req.query.status }) };
    const pg = paging(req.query, { defaultLimit: 20 });
    const [list, total] = await Promise.all([Order.find(filter).sort({ placedAt: -1 }).skip(pg.skip).limit(pg.limit), Order.countDocuments(filter)]);
    ok(res, list.map((o) => serializeOrder(o)), pageMeta(pg, total));
  }),
);

/** Ownership is part of the query, so another customer's id simply 404s (no IDOR, no existence leak). */
r.get(
  '/mine/:id',
  requireCustomer,
  validate({ params: idParam }),
  handler(async (req, res) => {
    const o = await Order.findOne({ _id: req.params.id, user: req.user.id });
    if (!o) throw ApiError.notFound('Order');
    const payment = await Payment.findOne({ order: o._id });
    ok(res, { ...serializeOrder(o), payment: paymentIntent(o, payment, req.user) });
  }),
);

r.post(
  '/mine/:id/cancel',
  requireCustomer,
  validate({ params: idParam, body: z.object({ reason: z.string().trim().max(200).optional() }) }),
  handler(async (req, res) => {
    const o = await cancelOrder(req, req.params.id, { reason: req.body.reason || 'Cancelled by customer', by: 'customer' });
    ok(res, serializeOrder(o));
  }),
);

/* ------------------------------ staff ------------------------------ */

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: statusEnum.optional(),
  paymentStatus: z.enum(['pending', 'paid', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'cancelled']).optional(),
  customerId: objectId.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(['placedAt', '-placedAt', 'total', '-total', 'number', '-number']).optional(),
  ...paginationQuery,
});

r.get(
  '/',
  requirePermission('orders.view'),
  validate({ query: listQuery }),
  handler(async (req, res) => {
    const q = req.query;
    const filter = {};
    if (q.status) filter.status = q.status;
    if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
    if (q.customerId) filter.user = q.customerId;
    if (q.from || q.to) filter.placedAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      filter.$or = [{ number: rx }, { customerName: rx }, { customerEmail: rx }];
    }
    const key = (q.sort || '-placedAt').replace('-', '');
    const sort = { [key]: q.sort && !q.sort.startsWith('-') ? 1 : -1, _id: -1 };
    const pg = paging(q, { defaultLimit: 20 });
    const unfiltered = Object.keys(filter).length === 0;
    const [list, total] = await Promise.all([
      Order.find(filter).sort(sort).skip(pg.skip).limit(pg.limit).populate('assignedTo', 'name').lean(),
      unfiltered ? Order.estimatedDocumentCount() : Order.countDocuments(filter),
    ]);
    ok(res, list.map((o) => serializeOrder(o, { staff: true })), pageMeta(pg, total));
  }),
);

/** Fulfilment queue: orders to pack / dispatch that are unclaimed or claimed by me. */
r.get(
  '/queue',
  requirePermission('orders.process'),
  validate({ query: z.object({ status: z.enum(['pending', 'processing', 'packed']).optional() }) }),
  handler(async (req, res) => {
    const filter = { status: req.query.status ? req.query.status : { $in: ['pending', 'processing', 'packed'] } };
    if (!can(req, 'orders.manage')) filter.$or = [{ assignedTo: null }, { assignedTo: req.user.id }];
    const list = await Order.find(filter).sort({ placedAt: 1 }).limit(200).populate('assignedTo', 'name');
    ok(res, list.map((o) => serializeOrder(o, { staff: true })));
  }),
);

/** Load an order a staff member may see: orders.view → any; orders.process → own/unclaimed queue items. */
async function staffOrder(req, id) {
  const o = await Order.findById(id).populate('assignedTo', 'name');
  if (!o) throw ApiError.notFound('Order');
  if (can(req, 'orders.view')) return o;
  const inQueue = ['pending', 'processing', 'packed', 'shipped'].includes(o.status) && (!o.assignedTo || String(o.assignedTo._id) === req.user.id);
  if (can(req, 'orders.process') && inQueue) return o;
  throw ApiError.notFound('Order');
}

r.get(
  '/:id',
  requirePermission('orders.view', 'orders.process'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const o = await staffOrder(req, req.params.id);
    const payment = await Payment.findOne({ order: o._id }).lean();
    const customer = can(req, 'customers.view') ? await User.findById(o.user).select('name email phone status createdAt').lean() : null;
    ok(res, {
      ...serializeOrder(o, { staff: true }),
      allowedTransitions: allowedTransitions(o.status),
      customer: customer && { id: String(customer._id), name: customer.name, email: customer.email, phone: customer.phone, status: customer.status },
      payment: payment && { id: String(payment._id), provider: payment.provider, status: payment.status, providerPaymentId: payment.providerPaymentId, method: payment.method, refunds: payment.refunds.map((x) => ({ amount: x.amount, status: x.status, reason: x.reason, at: x.at })) },
    });
  }),
);

r.post(
  '/:id/status',
  requirePermission('orders.manage', 'orders.process'),
  validate({
    params: idParam,
    body: z.object({ status: z.enum(['processing', 'packed', 'shipped', 'delivered']), courier: z.string().trim().max(40).optional(), trackingNumber: z.string().trim().max(40).regex(/^[\w-]*$/, 'Letters, numbers and dashes only').optional() }),
  }),
  handler(async (req, res) => {
    await staffOrder(req, req.params.id);
    const o = await transitionOrder(req, req.params.id, req.body.status, req.body);
    ok(res, serializeOrder(await o.populate('assignedTo', 'name'), { staff: true }));
  }),
);

r.post(
  '/:id/cancel',
  requirePermission('orders.manage'),
  validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3, 'Give a reason').max(200) }) }),
  handler(async (req, res) => {
    const o = await cancelOrder(req, req.params.id, { reason: req.body.reason, by: 'staff' });
    ok(res, serializeOrder(o, { staff: true }));
  }),
);

/** Assign / claim. Fulfilment staff can only claim unassigned orders for themselves. */
r.post(
  '/:id/assign',
  requirePermission('orders.manage', 'orders.process'),
  validate({ params: idParam, body: z.object({ userId: objectId.nullable() }) }),
  handler(async (req, res) => {
    const manager = can(req, 'orders.manage');
    // Process-only staff may claim an unassigned order for themselves, or release their own claim.
    if (!manager && req.body.userId !== null && req.body.userId !== req.user.id) throw ApiError.forbidden('You can only claim orders for yourself.');
    if (req.body.userId && !(await staffHolds(req.body.userId, ['orders.process', 'orders.manage']))) {
      throw ApiError.badRequest('That person is inactive or their role cannot process orders.');
    }
    const filter = { _id: req.params.id, status: { $in: ['pending', 'processing', 'packed'] } };
    if (!manager) filter.assignedTo = req.body.userId === null ? new mongoose.Types.ObjectId(req.user.id) : null;
    const o = await Order.findOneAndUpdate(filter, { assignedTo: req.body.userId ? new mongoose.Types.ObjectId(req.body.userId) : null }, { returnDocument: 'after' }).populate('assignedTo', 'name');
    if (!o) throw ApiError.conflict('This order is already assigned or can no longer be assigned.');
    await audit(req, { action: 'assigned', entity: 'order', entityId: o._id, label: o.number, detail: `Assigned to ${o.assignedTo?.name || 'nobody'}` });
    ok(res, serializeOrder(o, { staff: true }));
  }),
);

r.post(
  '/:id/notes',
  requireStaff,
  requirePermission('orders.view', 'orders.process'),
  validate({ params: idParam, body: z.object({ text: z.string().trim().min(1).max(1000) }) }),
  handler(async (req, res) => {
    await staffOrder(req, req.params.id);
    const o = await Order.findByIdAndUpdate(req.params.id, { $push: { internalNotes: { author: req.user.id, authorName: req.user.name, text: req.body.text } } }, { returnDocument: 'after' }).populate('assignedTo', 'name');
    await audit(req, { action: 'noted', entity: 'order', entityId: o._id, label: o.number, detail: req.body.text.slice(0, 120) });
    ok(res, serializeOrder(o, { staff: true }));
  }),
);

export default r;
