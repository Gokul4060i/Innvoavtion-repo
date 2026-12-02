import { Router } from 'express';
import { z } from 'zod';
import { Order, Payment, ReturnRequest, nextNumber } from '../../models/index.js';
import { requireCustomer, requirePermission, can, staffHolds } from '../../middleware/auth.js';
import { validate, idParam, objectId, paginationQuery } from '../../middleware/validate.js';
import { getSettings } from '../../services/pricing.js';
import { changeStock } from '../../services/catalog.js';
import { startRefund } from '../../services/payments.js';
import { withTransaction } from '../../config/db.js';
import { notify } from '../../services/notify.js';
import { audit } from '../../services/audit.js';
import { ApiError, handler, ok, created, paging, pageMeta, escapeRegex } from '../../utils/http.js';

const r = Router();
export const RETURN_NEXT = { requested: ['approved', 'rejected'], approved: ['received', 'rejected'], received: ['refunded'], refunded: [], rejected: [] };

const serialize = (x, staff = false) => ({
  id: String(x._id),
  number: x.number,
  orderId: String(x.order?._id || x.order),
  orderNumber: x.orderNumber,
  customerId: String(x.user?._id || x.user),
  customerName: x.customerName,
  items: x.items.map((i) => ({ variantId: String(i.variantId), name: i.name, variantLabel: i.variantLabel, sku: i.sku, tone: i.tone, quantity: i.quantity, price: i.unitPrice })),
  reason: x.reason,
  details: x.details,
  resolution: x.resolution,
  status: x.status,
  refundAmount: x.refundAmount,
  createdAt: x.createdAt,
  ...(staff ? { assigneeId: x.assignee ? String(x.assignee._id || x.assignee) : null, assigneeName: x.assignee?.name || null, restock: x.restock, history: x.history } : {}),
});

/* ------------------------------ customer ------------------------------ */
r.get(
  '/mine',
  requireCustomer,
  handler(async (req, res) => {
    const list = await ReturnRequest.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(100).lean();
    ok(res, list.map((x) => serialize(x)));
  }),
);

/**
 * Eligibility: own order, delivered, inside the return window, and quantity not exceeding
 * what was bought minus what is already returned or in an open return.
 */
r.post(
  '/',
  requireCustomer,
  validate({
    body: z.object({
      orderId: objectId,
      items: z.array(z.object({ variantId: objectId, quantity: z.coerce.number().int().min(1).max(20) })).min(1).max(20),
      reason: z.string().trim().min(3, 'Choose a reason').max(120),
      details: z.string().trim().max(500).optional().default(''),
      resolution: z.enum(['refund', 'replacement']).default('refund'),
    }),
  }),
  handler(async (req, res) => {
    const settings = await getSettings();
    const order = await Order.findOne({ _id: req.body.orderId, user: req.user.id });
    if (!order) throw ApiError.notFound('Order');
    if (order.status !== 'delivered') throw ApiError.unprocessable('Only delivered orders can be returned.', 'NOT_RETURNABLE');
    const deliveredAt = [...order.timeline].reverse().find((t) => t.status === 'delivered')?.at || order.updatedAt;
    if (Date.now() - new Date(deliveredAt).getTime() > settings.returns.windowDays * 86400000) {
      throw ApiError.unprocessable(`The ${settings.returns.windowDays}-day return window for this order has closed.`, 'RETURN_WINDOW_CLOSED');
    }
    const open = await ReturnRequest.find({ order: order._id, status: { $in: ['requested', 'approved', 'received'] } }).lean();
    const items = req.body.items.map((it) => {
      const line = order.items.find((l) => String(l.variantId) === it.variantId);
      if (!line) throw ApiError.badRequest('That item is not part of this order.');
      const pending = open.flatMap((x) => x.items).filter((x) => String(x.variantId) === it.variantId).reduce((s, x) => s + x.quantity, 0);
      const available = line.quantity - (line.returnedQuantity || 0) - pending;
      if (it.quantity > available) throw ApiError.unprocessable(available > 0 ? `You can return up to ${available} of ${line.name}.` : `${line.name} already has a return in progress.`, 'RETURN_QUANTITY');
      return { variantId: line.variantId, name: line.name, variantLabel: line.variantLabel, sku: line.sku, tone: line.tone, quantity: it.quantity, unitPrice: line.unitPrice };
    });
    const ret = await ReturnRequest.create({
      number: `RT-${await nextNumber('return', 2039)}`,
      order: order._id,
      orderNumber: order.number,
      user: req.user.id,
      customerName: req.user.name,
      items,
      reason: req.body.reason,
      details: req.body.details,
      resolution: req.body.resolution,
      history: [{ status: 'requested', by: req.user.name }],
    });
    created(res, serialize(ret));
  }),
);

/* ------------------------------ staff ------------------------------ */
const managerOf = (req) => can(req, 'orders.manage');

r.get(
  '/',
  requirePermission('returns.manage', 'orders.manage'),
  validate({ query: z.object({ status: z.enum(Object.keys(RETURN_NEXT)).optional(), scope: z.enum(['mine', 'unassigned', 'open', 'closed', 'all']).optional(), q: z.string().trim().max(60).optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const q = req.query;
    const filter = {};
    if (q.status) filter.status = q.status;
    if (q.scope === 'open') filter.status = { $in: ['requested', 'approved', 'received'] };
    if (q.scope === 'closed') filter.status = { $in: ['refunded', 'rejected'] };
    if (q.scope === 'mine') filter.assignee = req.user.id;
    if (q.scope === 'unassigned') filter.assignee = null;
    // Employees without orders.manage only see returns assigned to them or still unassigned.
    if (!managerOf(req)) filter.$and = [{ $or: [{ assignee: req.user.id }, { assignee: null }] }];
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      (filter.$and ||= []).push({ $or: [{ number: rx }, { orderNumber: rx }, { customerName: rx }] });
    }
    const pg = paging(q, { defaultLimit: 25 });
    const [list, total] = await Promise.all([ReturnRequest.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).populate('assignee', 'name').lean(), ReturnRequest.countDocuments(filter)]);
    ok(res, list.map((x) => serialize(x, true)), pageMeta(pg, total));
  }),
);

r.post(
  '/:id/assign',
  requirePermission('returns.manage', 'orders.manage'),
  validate({ params: idParam, body: z.object({ userId: objectId.nullable() }) }),
  handler(async (req, res) => {
    const manager = managerOf(req);
    if (!manager && req.body.userId !== null && req.body.userId !== req.user.id) throw ApiError.forbidden('You can only claim returns for yourself.');
    if (req.body.userId && !(await staffHolds(req.body.userId, ['returns.manage', 'orders.manage']))) {
      throw ApiError.badRequest('That person is inactive or their role cannot handle returns.');
    }
    const filter = { _id: req.params.id, status: { $in: ['requested', 'approved', 'received'] } };
    if (!manager) filter.assignee = req.body.userId === null ? req.user.id : null;
    const x = await ReturnRequest.findOneAndUpdate(filter, { assignee: req.body.userId }, { returnDocument: 'after' }).populate('assignee', 'name');
    if (!x) throw ApiError.conflict('This return is already assigned or closed.');
    await audit(req, { action: 'assigned', entity: 'return', entityId: x._id, label: x.number, detail: `Assigned to ${x.assignee?.name || 'nobody'}` });
    ok(res, serialize(x, true));
  }),
);

/**
 * Status changes. received → restocks resellable items. refunded → refunds the item value
 * minus its share of any order discount (gateway refund for online payments; recorded for COD).
 */
r.post(
  '/:id/status',
  requirePermission('returns.manage', 'orders.manage'),
  validate({ params: idParam, body: z.object({ status: z.enum(['approved', 'rejected', 'received', 'refunded']), restock: z.boolean().optional(), note: z.string().trim().max(200).optional() }) }),
  handler(async (req, res) => {
    const { ret, refund } = await withTransaction(async (session) => {
      const x = await ReturnRequest.findById(req.params.id, null, { session });
      if (!x) throw ApiError.notFound('Return');
      if (!managerOf(req) && String(x.assignee) !== req.user.id) throw ApiError.forbidden('Claim this return before working on it.');
      if (!RETURN_NEXT[x.status].includes(req.body.status)) throw ApiError.conflict(`Can't move a return from “${x.status}” to “${req.body.status}”.`, 'INVALID_TRANSITION');
      const order = await Order.findById(x.order, null, { session });
      let refundInfo = null;

      if (req.body.status === 'received') {
        x.restock = req.body.restock ?? true;
        for (const it of x.items) {
          const line = order.items.find((l) => String(l.variantId) === String(it.variantId));
          line.returnedQuantity = (line.returnedQuantity || 0) + it.quantity;
          if (x.restock) await changeStock({ variantId: it.variantId, delta: it.quantity, type: 'return', reference: x.number, note: `Return ${x.number}`, actor: req.user, session, product: { name: it.name, variants: [] } }).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
        }
      }
      if (req.body.status === 'refunded') {
        const gross = x.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
        const discountShare = order.subtotal ? Math.round((order.discount * gross) / order.subtotal) : 0;
        // Tax-exclusive orders charged tax on top, so the refund returns that item's tax as well.
        const taxShare = order.taxInclusive === false
          ? Math.round(x.items.reduce((s, i) => {
              const line = order.items.find((l) => String(l.variantId) === String(i.variantId));
              const net = i.unitPrice * i.quantity * (order.subtotal ? 1 - order.discount / order.subtotal : 1);
              return s + (net * (line?.taxRate || 0)) / 100;
            }, 0))
          : 0;
        x.refundAmount = Math.max(0, Math.min(gross - discountShare + taxShare, order.total - (order.refundedAmount || 0)));
        refundInfo = { orderId: order._id, amount: x.refundAmount };
        const fullyReturned = order.items.every((l) => (l.returnedQuantity || 0) >= l.quantity);
        if (fullyReturned) {
          order.status = 'returned';
          order.timeline.push({ status: 'returned', label: 'Returned and refunded', at: new Date(), by: req.user.name });
        }
      }
      await order.save({ session });
      x.status = req.body.status;
      x.history.push({ status: x.status, by: req.user.name, note: req.body.note });
      if (!x.assignee) x.assignee = req.user.id;
      await x.save({ session });
      await audit(req, { action: req.body.status, entity: 'return', entityId: x._id, label: x.number, detail: `Return → ${x.status}${refundInfo ? ` (₹${refundInfo.amount})` : ''}` }, session);
      return { ret: x, refund: refundInfo };
    });

    if (refund?.amount > 0) {
      const payment = await Payment.findOne({ order: refund.orderId, status: { $in: ['captured', 'partially_refunded', 'refund_pending'] } });
      if (payment) await startRefund(payment, refund.amount, `Return ${ret.number}`);
    }
    notify(ret.user, { type: 'return_update', title: `Return ${ret.number}: ${ret.status}`, link: '/account/returns' }, { template: 'returnUpdate', data: { ret } });
    ok(res, serialize(await ret.populate('assignee', 'name'), true));
  }),
);

export default r;
