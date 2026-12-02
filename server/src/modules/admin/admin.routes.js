import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, Order, Review, Address, AuditLog, Notification, Inventory, ReturnRequest, Product, Coupon, Category } from '../../models/index.js';
import { requireAuth, requireCustomer, requirePermission } from '../../middleware/auth.js';
import { validate, idParam, objectId, phone, requiredText, email, paginationQuery } from '../../middleware/validate.js';
import { getSettings } from '../../services/pricing.js';
import { razorpayConfigured } from '../../services/razorpay.js';
import { env } from '../../config/env.js';
import { googleWebClientId } from '../../services/google.js';
import { audit } from '../../services/audit.js';
import { ApiError, handler, ok, paging, pageMeta, escapeRegex } from '../../utils/http.js';
import { cached } from '../../utils/cache.js';
import { ORDER_STATUSES } from '../../models/plugins.js';

/* =================================================================== */
/* Users — self-service profile + customer management                   */
/* =================================================================== */
export const users = Router();

users.get(
  '/me',
  requireAuth,
  handler(async (req, res) => {
    const u = await User.findById(req.user.id).select('+passwordHash +googleId');
    // How this account can sign in (so the UI can explain "signed in with Google" / offer a password).
    ok(res, { ...u.toJSON(), signInMethods: [...(u.passwordHash ? ['password'] : []), ...(u.googleId ? ['google'] : [])] });
  }),
);

users.patch(
  '/me',
  requireAuth,
  validate({ body: z.object({ name: requiredText('Name', 80), phone: phone.optional().default(''), marketingOptIn: z.boolean().optional() }) }),
  handler(async (req, res) => {
    // Only these fields are writable — role, status and email can't be changed here.
    const u = await User.findByIdAndUpdate(req.user.id, { name: req.body.name, phone: req.body.phone, ...(req.body.marketingOptIn != null && { marketingOptIn: req.body.marketingOptIn }) }, { returnDocument: 'after', runValidators: true });
    ok(res, u.toJSON());
  }),
);

users.get(
  '/me/summary',
  requireCustomer,
  handler(async (req, res) => {
    const uid = new mongoose.Types.ObjectId(req.user.id);
    const [orders, active, addresses] = await Promise.all([
      Order.countDocuments({ user: uid }),
      Order.find({ user: uid, status: { $in: ['pending', 'processing', 'packed', 'shipped'] } }).sort({ placedAt: -1 }).limit(1).lean(),
      Address.countDocuments({ user: uid }),
    ]);
    ok(res, { orders, activeOrder: active[0] ? { id: String(active[0]._id), number: active[0].number, status: active[0].status, total: active[0].total, placedAt: active[0].placedAt } : null, activeCount: await Order.countDocuments({ user: uid, status: { $in: ['pending', 'processing', 'packed', 'shipped'] } }), addresses });
  }),
);

const customerStats = [
  { $lookup: { from: 'orders', localField: '_id', foreignField: 'user', as: 'o', pipeline: [{ $project: { total: 1, status: 1, placedAt: 1 } }] } },
  {
    $addFields: {
      orderCount: { $size: '$o' },
      totalSpent: { $sum: { $map: { input: { $filter: { input: '$o', cond: { $not: { $in: ['$$this.status', ['cancelled', 'returned', 'pending']] } } } }, in: '$$this.total' } } },
      lastOrderAt: { $max: '$o.placedAt' },
    },
  },
  { $project: { o: 0, passwordHash: 0, tokenVersion: 0, passwordReset: 0, __v: 0 } },
];

users.get(
  '/customers',
  requirePermission('customers.view'),
  validate({ query: z.object({ q: z.string().trim().max(100).optional(), status: z.enum(['active', 'blocked']).optional(), marketing: z.enum(['yes', 'no']).optional(), sort: z.enum(['name', '-name', 'createdAt', '-createdAt', 'totalSpent', '-totalSpent', 'orderCount', '-orderCount', 'lastOrderAt', '-lastOrderAt']).optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const q = req.query;
    const match = { role: 'customer' };
    if (q.status) match.status = q.status;
    if (q.marketing) match.marketingOptIn = q.marketing === 'yes';
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      match.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }
    const key = (q.sort || '-createdAt').replace('-', '');
    const pg = paging(q, { defaultLimit: 20 });
    const [result] = await User.aggregate([{ $match: match }, ...customerStats, { $sort: { [key]: q.sort?.startsWith('-') || !q.sort ? -1 : 1, _id: 1 } }, { $facet: { items: [{ $skip: pg.skip }, { $limit: pg.limit }], total: [{ $count: 'n' }] } }]);
    ok(res, result.items.map(({ _id, ...c }) => ({ id: String(_id), ...c })), pageMeta(pg, result.total[0]?.n || 0));
  }),
);

users.get(
  '/customers/:id',
  requirePermission('customers.view'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const id = new mongoose.Types.ObjectId(req.params.id);
    const [c] = await User.aggregate([{ $match: { _id: id, role: 'customer' } }, ...customerStats]);
    if (!c) throw ApiError.notFound('Customer');
    const [orders, reviews, addresses] = await Promise.all([
      Order.find({ user: id }).sort({ placedAt: -1 }).limit(50).select('number status total placedAt paymentStatus').lean(),
      Review.find({ user: id }).sort({ createdAt: -1 }).limit(50).lean(),
      Address.find({ user: id }).lean(),
    ]);
    const { _id, ...rest } = c;
    ok(res, {
      id: String(_id),
      ...rest,
      orders: orders.map((o) => ({ id: String(o._id), number: o.number, status: o.status, total: o.total, placedAt: o.placedAt, paymentStatus: o.paymentStatus })),
      reviews: reviews.map((r) => ({ id: String(r._id), productName: r.productName, rating: r.rating, title: r.title, status: r.status })),
      addresses: addresses.map((a) => ({ id: String(a._id), label: a.label, line1: a.line1, city: a.city, state: a.state, postalCode: a.postalCode, isDefault: a.isDefault })),
    });
  }),
);

users.patch(
  '/customers/:id/status',
  requirePermission('customers.manage'),
  validate({ params: idParam, body: z.object({ status: z.enum(['active', 'blocked']) }) }),
  handler(async (req, res) => {
    const u = await User.findOneAndUpdate({ _id: req.params.id, role: 'customer' }, { status: req.body.status, ...(req.body.status === 'blocked' && { $inc: { tokenVersion: 1 } }) }, { returnDocument: 'after' });
    if (!u) throw ApiError.notFound('Customer');
    await audit(req, { action: req.body.status === 'blocked' ? 'blocked' : 'unblocked', entity: 'customer', entityId: u._id, label: u.name });
    ok(res, { id: u.id, status: u.status });
  }),
);

/* =================================================================== */
/* Notifications (own only)                                             */
/* =================================================================== */
export const notifications = Router();
notifications.use(requireAuth);

notifications.get(
  '/',
  validate({ query: z.object({ unread: z.enum(['true', 'false']).optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const filter = { user: req.user.id, ...(req.query.unread === 'true' && { readAt: null }) };
    const pg = paging(req.query, { defaultLimit: 20, maxLimit: 50 });
    const [items, total, unread] = await Promise.all([Notification.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(), Notification.countDocuments(filter), Notification.countDocuments({ user: req.user.id, readAt: null })]);
    ok(res, items.map(({ _id, user, __v, ...n }) => ({ id: String(_id), ...n })), { ...pageMeta(pg, total), unread }); // eslint-disable-line no-unused-vars
  }),
);

notifications.post(
  '/read',
  validate({ body: z.object({ ids: z.array(objectId).max(100).optional() }) }),
  handler(async (req, res) => {
    const filter = { user: req.user.id, readAt: null, ...(req.body.ids && { _id: { $in: req.body.ids } }) };
    const r = await Notification.updateMany(filter, { readAt: new Date() });
    ok(res, { updated: r.modifiedCount });
  }),
);

/* =================================================================== */
/* Settings                                                             */
/* =================================================================== */
export const settings = Router();

/** Public subset used by the storefront & checkout (no secrets). */
/**
 * What still needs setting up before customers see Google sign-in and online payments.
 * Shown to the owner in the admin, and on the storefront only outside production (never to real customers).
 */
async function setupStatus(s) {
  return {
    googleSignIn: (await googleWebClientId()) ? null : 'not_configured',
    onlinePayments: !razorpayConfigured() ? 'keys_missing' : !s.payment.onlineEnabled ? 'switched_off' : null,
  };
}

settings.get(
  '/public',
  handler(async (_req, res) => {
    const s = await getSettings();
    const onlineEnabled = s.payment.onlineEnabled && razorpayConfigured();
    ok(res, {
      storeName: s.business.storeName,
      supportEmail: s.business.email,
      supportPhone: s.business.phone,
      // Printed on tax invoices (public business information).
      business: { legalName: s.business.legalName, gstin: s.business.gstin, address: s.business.address, state: s.business.state || '', grievanceName: s.business.grievanceName || '', grievanceEmail: s.business.grievanceEmail || '' },
      shipping: { freeShippingThreshold: s.shipping.freeShippingThreshold, flatRate: s.shipping.flatRate, expressRate: s.shipping.expressRate, processingDays: s.shipping.processingDays, couriers: (s.shipping.couriers || []).map((c) => c.name), zones: (s.shipping.zones || []).filter((z) => z.enabled).map((z) => ({ name: z.name, etaDays: z.etaDays })) },
      payment: {
        onlineEnabled,
        // UPI, cards, net banking, wallets: all through Razorpay Checkout, listed separately at checkout.
        onlineMethods: onlineEnabled ? (s.payment.onlineMethods?.length ? s.payment.onlineMethods : ['upi', 'card', 'netbanking', 'wallet']) : [],
        razorpayKeyId: razorpayConfigured() ? env.RAZORPAY_KEY_ID : null,
        codEnabled: s.payment.codEnabled,
        codFee: s.payment.codFee,
        codMaxOrder: s.payment.codMaxOrder,
      },
      returns: { windowDays: s.returns.windowDays },
      tax: { enabled: s.tax?.enabled !== false, label: s.tax?.label || 'GST', pricesIncludeTax: s.tax?.pricesIncludeTax !== false },
      // Public OAuth client id for the website's "Sign in with Google" button (null = button hidden).
      auth: { googleClientId: await googleWebClientId() },
      setup: env.isProd ? null : await setupStatus(s),
    });
  }),
);

settings.get(
  '/',
  requirePermission('settings.manage'),
  handler(async (_req, res) => {
    const s = (await getSettings()).toJSON();
    ok(res, { ...s, setup: await setupStatus(s), auth: { ...s.auth, googleClientIdFromEnv: env.GOOGLE_CLIENT_ID || null }, payment: { ...s.payment, provider: razorpayConfigured() ? `Razorpay (${env.RAZORPAY_KEY_ID?.startsWith('rzp_test') ? 'test mode' : 'live'})` : 'Not connected — set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET', webhookConfigured: Boolean(env.RAZORPAY_WEBHOOK_SECRET) }, email: { configured: Boolean(env.SMTP_HOST) } });
  }),
);

const sections = {
  business: z.object({ storeName: requiredText('Store name', 60), legalName: requiredText('Legal name', 120), gstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d])?$/, 'Enter a valid 15-character GSTIN'), email, phone, address: requiredText('Address', 200), state: z.string().trim().max(60).optional().default(''), grievanceName: z.string().trim().max(80).optional().default(''), grievanceEmail: z.union([z.literal(''), email]).optional().default(''), lowStockThreshold: z.coerce.number().int().min(0).max(100000) }),
  shipping: z.object({
    freeShippingThreshold: z.coerce.number().int().min(0).optional(),
    flatRate: z.coerce.number().int().min(0).optional(),
    expressRate: z.coerce.number().int().min(0).optional(),
    processingDays: z.coerce.number().int().min(0).max(14).optional(),
    zones: z.array(z.object({ id: z.string().optional(), name: requiredText('Zone', 40), etaDays: z.string().max(10), enabled: z.boolean() })).max(20).optional(),
    couriers: z
      .array(z.object({ name: requiredText('Courier', 40), trackingUrl: z.string().trim().max(300).regex(/^(https:\/\/\S+)?$/, 'Use a full https:// link (put {tracking} where the number goes)').optional().default('') }))
      .min(1, 'Keep at least one courier')
      .max(20)
      .optional(),
  }),
  payment: z.object({
    onlineEnabled: z.boolean(),
    onlineMethods: z.array(z.enum(['upi', 'card', 'netbanking', 'wallet'])).min(1, 'Keep at least one online method').optional(),
    codEnabled: z.boolean(),
    codFee: z.coerce.number().int().min(0),
    codMaxOrder: z.coerce.number().int().min(0),
  }),
  auth: z.object({
    googleClientId: z.union([z.literal(''), z.string().trim().regex(/^[\w-]+\.apps\.googleusercontent\.com$/, 'Paste the Web client ID, e.g. 1234-abc.apps.googleusercontent.com')]),
  }),
  returns: z.object({ windowDays: z.coerce.number().int().min(0).max(90) }),
  tax: z.object({
    enabled: z.boolean(),
    label: requiredText('Tax label', 20),
    pricesIncludeTax: z.boolean(),
    defaultRate: z.coerce.number().min(0).max(40),
    shippingRate: z.coerce.number().min(0).max(40),
  }),
};

settings.put(
  '/:section',
  requirePermission('settings.manage'),
  validate({ params: z.object({ section: z.enum(Object.keys(sections)) }) }),
  handler(async (req, res) => {
    const parsed = sections[req.params.section].safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'VALIDATION_ERROR', parsed.error.issues[0].message, parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    const s = await getSettings();
    const values = { ...parsed.data };
    if (values.zones) values.zones = values.zones.map(({ id, ...z2 }) => (id && /^[a-f\d]{24}$/i.test(id) ? { _id: id, ...z2 } : z2));
    s[req.params.section] = { ...s.toObject()[req.params.section], ...values };
    await s.save();
    await audit(req, { action: 'updated', entity: 'settings', label: req.params.section, detail: Object.keys(parsed.data).join(', ') });
    ok(res, s.toJSON());
  }),
);

/* =================================================================== */
/* Audit log (read-only)                                                */
/* =================================================================== */
export const auditLog = Router();
auditLog.get(
  '/',
  requirePermission('audit.view'),
  validate({ query: z.object({ q: z.string().trim().max(100).optional(), entity: z.string().max(40).optional(), actorId: objectId.optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const q = req.query;
    const filter = {};
    if (q.entity) filter.entity = q.entity;
    if (q.actorId) filter.actor = q.actorId;
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      filter.$or = [{ actorName: rx }, { entityLabel: rx }, { detail: rx }, { action: rx }];
    }
    const pg = paging(q, { defaultLimit: 25 });
    const [items, total, entities] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(), AuditLog.countDocuments(filter), AuditLog.distinct('entity')]);
    ok(res, items.map((a) => ({ id: String(a._id), actor: a.actorName, actorId: a.actor ? String(a.actor) : null, actorRole: a.actorRole, action: a.action, entity: a.entity, entityId: a.entityId, entityLabel: a.entityLabel, detail: a.detail, ip: a.ip, at: a.createdAt })), { ...pageMeta(pg, total), entities });
  }),
);

/* =================================================================== */
/* Reports                                                              */
/* =================================================================== */
export const reports = Router();
const DAY = 86400000;
const startOfDay = (d) => {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
};
const counted = { status: { $nin: ['cancelled', 'pending'] } };

async function series(from, to) {
  const days = Math.max(1, Math.round((to - from) / DAY));
  const unit = days > 90 ? 'week' : 'day';
  const rows = await Order.aggregate([
    { $match: { placedAt: { $gte: from, $lte: to } } },
    { $group: { _id: { $dateTrunc: { date: '$placedAt', unit, timezone: 'Asia/Kolkata' } }, orders: { $sum: 1 }, revenue: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, '$total'] } } } },
    { $sort: { _id: 1 } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id.toISOString().slice(0, 10), r]));
  const out = [];
  for (let t = startOfDay(from).getTime(); t <= to.getTime(); t += unit === 'week' ? 7 * DAY : DAY) {
    const key = new Date(t).toISOString().slice(0, 10);
    const hit = byDay.get(key) || rows.find((r) => Math.abs(r._id.getTime() - t) < DAY);
    out.push({ date: new Date(t).toISOString(), revenue: hit?.revenue || 0, orders: hit?.orders || 0 });
  }
  return out;
}

reports.get(
  '/dashboard',
  requirePermission('dashboard.view'),
  validate({ query: z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d)).default(30) }) }),
  handler(async (req, res) => {
    // Expensive aggregates over all orders: cache for 30 s per range (dashboards poll and many staff open it).
    ok(res, await cached('dashboard', String(req.query.days), 30 * 1000, () => dashboardData(req.query.days)));
  }),
);

async function dashboardData(days) {
  const now = new Date();
  const from = new Date(now.getTime() - days * DAY);
  const prevFrom = new Date(from.getTime() - days * DAY);
  const kpi = async (a, b) => (await Order.aggregate([{ $match: { placedAt: { $gte: a, $lt: b } } }, { $group: { _id: null, orders: { $sum: 1 }, paidOrders: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, 1] } }, revenue: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, '$total'] } } } }]))[0] || { orders: 0, revenue: 0, paidOrders: 0 };
  const change = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const [cur, prev, customers, newCustomers, inv, statusCounts, recent, top, pendingReviews, openReturns, lowStock] = await Promise.all([
    kpi(from, now),
    kpi(prevFrom, from),
    User.countDocuments({ role: 'customer' }),
    User.countDocuments({ role: 'customer', createdAt: { $gte: from } }),
    Inventory.aggregate([{ $group: { _id: null, units: { $sum: '$onHand' }, out: { $sum: { $cond: [{ $eq: ['$onHand', 0] }, 1, 0] } }, low: { $sum: { $cond: [{ $and: [{ $gt: ['$onHand', 0] }, { $lte: ['$onHand', '$lowStockThreshold'] }] }, 1, 0] } } } }]),
    // One indexed count per status instead of grouping the whole collection.
    Promise.all(ORDER_STATUSES.map(async (s) => ({ _id: s, count: await Order.countDocuments({ status: s }) }))),
    Order.find().sort({ placedAt: -1 }).limit(6).lean(),
    Order.aggregate([{ $match: { placedAt: { $gte: from }, ...counted } }, { $unwind: '$items' }, { $group: { _id: '$items.product', name: { $first: '$items.name' }, units: { $sum: '$items.quantity' }, revenue: { $sum: '$items.lineTotal' } } }, { $sort: { revenue: -1 } }, { $limit: 5 }]),
    Review.countDocuments({ status: 'pending' }),
    ReturnRequest.countDocuments({ status: { $in: ['requested', 'approved', 'received'] } }),
    Inventory.aggregate([{ $match: { $expr: { $lte: ['$onHand', '$lowStockThreshold'] } } }, { $sort: { onHand: 1 } }, { $limit: 6 }, { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'p' } }, { $unwind: '$p' }, { $match: { 'p.deletedAt': null } }]),
  ]);
  const i = inv[0] || { units: 0, low: 0, out: 0 };
  return {
    kpis: {
      revenue: { value: cur.revenue, change: change(cur.revenue, prev.revenue) },
      orders: { value: cur.orders, change: change(cur.orders, prev.orders) },
      aov: { value: cur.paidOrders ? Math.round(cur.revenue / cur.paidOrders) : 0, change: null },
      customers: { value: customers, newInRange: newCustomers },
      inventory: { units: i.units, low: i.low, out: i.out },
    },
    series: await series(from, now),
    topProducts: top.map((t) => ({ name: t.name, units: t.units, revenue: t.revenue })),
    statusCounts: ['pending', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'].map((s) => ({ status: s, count: statusCounts.find((x) => x._id === s)?.count || 0 })),
    recentOrders: recent.map((o) => ({ id: String(o._id), number: o.number, customerName: o.customerName, status: o.status, total: o.total, placedAt: o.placedAt })),
    lowStock: lowStock.map((l) => ({ id: String(l.variantId), sku: l.sku, productName: l.p.name, label: Object.values(l.p.variants.find((v) => String(v._id) === String(l.variantId))?.options || {}).join(' · '), stock: l.onHand })),
    pendingReviews,
    openReturns,
  };
}

const rangeQuery = z.object({ from: z.coerce.date(), to: z.coerce.date() }).refine((r) => r.from <= r.to, 'Start must be before end').refine((r) => r.to - r.from <= 366 * DAY, 'Choose a range of a year or less');

reports.get(
  '/sales',
  requirePermission('reports.view'),
  validate({ query: rangeQuery }),
  handler(async (req, res) => {
    const from = startOfDay(req.query.from);
    const to = new Date(startOfDay(req.query.to).getTime() + DAY - 1);
    const match = { placedAt: { $gte: from, $lte: to } };
    const [summary] = await Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          revenue: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, '$total'] } },
          discounts: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, '$discount'] } },
          shipping: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'pending']] }, 0, '$shipping'] } },
          refunded: { $sum: '$refundedAmount' },
        },
      },
    ]);
    const [byProduct, byPayment] = await Promise.all([
      Order.aggregate([{ $match: { ...match, ...counted } }, { $unwind: '$items' }, { $group: { _id: '$items.product', name: { $first: '$items.name' }, units: { $sum: '$items.quantity' }, revenue: { $sum: '$items.lineTotal' } } }, { $sort: { revenue: -1 } }]),
      Order.aggregate([{ $match: { ...match, ...counted } }, { $group: { _id: '$paymentMethod', revenue: { $sum: '$total' } } }]),
    ]);
    // Category totals from the per-product totals (one small lookup instead of one per order line).
    const [prods, cats] = await Promise.all([Product.find({ _id: { $in: byProduct.map((p) => p._id).filter(Boolean) } }, 'category').lean(), Category.find({}, 'name').lean()]);
    const catOf = new Map(prods.map((p) => [String(p._id), String(p.category)]));
    const catName = new Map(cats.map((c) => [String(c._id), c.name]));
    const catTotals = new Map();
    for (const p of byProduct) {
      const name = catName.get(catOf.get(String(p._id))) || 'Other';
      catTotals.set(name, (catTotals.get(name) || 0) + p.revenue);
    }
    const byCategory = [...catTotals].map(([_id, revenue]) => ({ _id, revenue })).sort((a, b) => b.revenue - a.revenue);
    const units = [{ n: byProduct.reduce((s, p) => s + p.units, 0) }];
    const s = summary || { orders: 0, cancelled: 0, revenue: 0, discounts: 0, shipping: 0, refunded: 0 };
    ok(res, {
      summary: { revenue: s.revenue, orders: s.orders, cancelled: s.cancelled, discounts: s.discounts, shipping: s.shipping, refunded: s.refunded, units: units[0]?.n || 0 },
      series: await series(from, to),
      byProduct: byProduct.map((p) => ({ name: p.name, units: p.units, revenue: p.revenue })),
      byCategory: byCategory.map((c) => ({ name: c._id, revenue: c.revenue })),
      byPayment: byPayment.map((p) => ({ method: p._id === 'cod' ? 'Cash on delivery' : 'Online (Razorpay)', revenue: p.revenue })),
    });
  }),
);

/** CSV cell: quote when needed and neutralise spreadsheet formula injection (=, +, -, @ …). */
const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function sendCsv(res, filename, header, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')}\n`);
}
const rangeOf = (q) => ({ from: startOfDay(q.from), to: new Date(startOfDay(q.to).getTime() + DAY - 1) });
const day = (d) => d.toISOString().slice(0, 10);
const reportQuery = rangeQuery.and(z.object({ format: z.enum(['json', 'csv']).optional().default('json') }));

/** Product performance: units, revenue, orders, returns and current stock per variant, incl. products that didn't sell. */
reports.get(
  '/products',
  requirePermission('reports.view'),
  validate({ query: reportQuery }),
  handler(async (req, res) => {
    const { from, to } = rangeOf(req.query);
    const [sold, products, stock] = await Promise.all([
      Order.aggregate([
        { $match: { placedAt: { $gte: from, $lte: to }, ...counted } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.variantId',
            product: { $first: '$items.product' },
            name: { $first: '$items.name' },
            variantLabel: { $first: '$items.variantLabel' },
            sku: { $first: '$items.sku' },
            units: { $sum: '$items.quantity' },
            returned: { $sum: { $ifNull: ['$items.returnedQuantity', 0] } },
            revenue: { $sum: '$items.lineTotal' },
            orders: { $sum: 1 },
          },
        },
      ]),
      Product.find({ deletedAt: null }, 'name variants status').lean(),
      Inventory.find({}, 'variantId onHand').lean(),
    ]);
    const onHand = new Map(stock.map((x) => [String(x.variantId), x.onHand]));
    const byVariant = new Map(sold.map((r) => [String(r._id), r]));
    const rows = [];
    for (const p of products) {
      for (const v of p.variants) {
        const r = byVariant.get(String(v._id));
        byVariant.delete(String(v._id));
        rows.push({ productId: String(p._id), name: p.name, variant: Object.values(v.options || {}).join(' · '), sku: v.sku, status: p.status, units: r?.units || 0, orders: r?.orders || 0, revenue: r?.revenue || 0, returned: r?.returned || 0, stock: onHand.get(String(v._id)) ?? 0 });
      }
    }
    // Variants sold in range that have since been removed from the catalogue.
    for (const r of byVariant.values()) rows.push({ productId: r.product ? String(r.product) : null, name: r.name, variant: r.variantLabel, sku: r.sku, status: 'removed', units: r.units, orders: r.orders, revenue: r.revenue, returned: r.returned, stock: 0 });
    for (const r of rows) r.returnRate = r.units ? Math.round((r.returned / r.units) * 1000) / 10 : 0;
    rows.sort((x, y) => y.revenue - x.revenue || x.name.localeCompare(y.name));
    if (req.query.format === 'csv') {
      return sendCsv(res, `products_${day(from)}_${day(to)}.csv`, ['Product', 'Variant', 'SKU', 'Status', 'Units sold', 'Orders', 'Revenue (INR)', 'Units returned', 'Return rate %', 'Stock now'], rows.map((r) => [r.name, r.variant, r.sku, r.status, r.units, r.orders, r.revenue, r.returned, r.returnRate, r.stock]));
    }
    return ok(res, { items: rows, notSelling: rows.filter((r) => r.status === 'active' && r.units === 0).length });
  }),
);

/** Coupon / campaign performance in range. */
reports.get(
  '/coupons',
  requirePermission('reports.view', 'coupons.manage'),
  validate({ query: reportQuery }),
  handler(async (req, res) => {
    const { from, to } = rangeOf(req.query);
    const [usage, coupons] = await Promise.all([
      Order.aggregate([
        { $match: { placedAt: { $gte: from, $lte: to }, couponCode: { $ne: null }, ...counted } },
        { $group: { _id: '$couponCode', orders: { $sum: 1 }, discount: { $sum: '$discount' }, revenue: { $sum: '$total' }, customers: { $addToSet: '$user' } } },
      ]),
      Coupon.find({}, 'code description type value active used usageLimit endsAt').lean(),
    ]);
    const byCode = new Map(usage.map((u) => [u._id, u]));
    const rows = coupons.map((c) => {
      const u = byCode.get(c.code);
      return { code: c.code, description: c.description, type: c.type, active: c.active, endsAt: c.endsAt, usedAllTime: c.used, usageLimit: c.usageLimit, orders: u?.orders || 0, customers: u?.customers.length || 0, discount: u?.discount || 0, revenue: u?.revenue || 0, avgOrder: u?.orders ? Math.round(u.revenue / u.orders) : 0 };
    });
    rows.sort((x, y) => y.revenue - x.revenue);
    if (req.query.format === 'csv') {
      return sendCsv(res, `coupons_${day(from)}_${day(to)}.csv`, ['Code', 'Description', 'Type', 'Active', 'Orders', 'Customers', 'Discount given (INR)', 'Revenue (INR)', 'Average order (INR)', 'Used all time', 'Usage limit'], rows.map((r) => [r.code, r.description, r.type, r.active ? 'yes' : 'no', r.orders, r.customers, r.discount, r.revenue, r.avgOrder, r.usedAllTime, r.usageLimit ?? 'unlimited']));
    }
    return ok(res, rows);
  }),
);

/** Inventory snapshot CSV. */
reports.get(
  '/inventory.csv',
  requirePermission('inventory.view'),
  handler(async (_req, res) => {
    const [inv, products] = await Promise.all([Inventory.find().lean(), Product.find({ deletedAt: null }, 'name variants').lean()]);
    const variants = new Map(products.flatMap((p) => p.variants.map((v) => [String(v._id), { product: p.name, label: Object.values(v.options || {}).join(' · '), price: v.price }])));
    const rows = inv.filter((i) => variants.has(String(i.variantId))).map((i) => {
      const v = variants.get(String(i.variantId));
      return [v.product, v.label, i.sku, i.onHand, i.lowStockThreshold, i.onHand === 0 ? 'out' : i.onHand <= i.lowStockThreshold ? 'low' : 'ok', v.price, v.price * i.onHand];
    });
    sendCsv(res, `inventory_${day(new Date())}.csv`, ['Product', 'Variant', 'SKU', 'On hand', 'Low-stock threshold', 'Level', 'Price (INR)', 'Stock value at price (INR)'], rows);
  }),
);

/** Customer list CSV (personal data: admins and staff with customers.manage only; audited). */
reports.get(
  '/customers.csv',
  requirePermission('customers.manage'),
  handler(async (req, res) => {
    const rows = await User.aggregate([{ $match: { role: 'customer' } }, ...customerStats, { $sort: { createdAt: 1 } }]);
    await audit(req, { action: 'exported', entity: 'customer', label: 'Customer list CSV', detail: `${rows.length} customers` });
    sendCsv(res, `customers_${day(new Date())}.csv`, ['Name', 'Email', 'Phone', 'Status', 'Marketing opt-in', 'Joined', 'Orders', 'Total spent (INR)', 'Last order'], rows.map((c) => [c.name, c.email, c.phone, c.status, c.marketingOptIn ? 'yes' : 'no', day(c.createdAt), c.orderCount ?? 0, c.totalSpent ?? 0, c.lastOrderAt ? day(c.lastOrderAt) : '']));
  }),
);

/** Streams a CSV of orders in range — works for any size without loading all rows in memory. */
reports.get(
  '/orders.csv',
  requirePermission('reports.view'),
  validate({ query: rangeQuery }),
  handler(async (req, res) => {
    const from = startOfDay(req.query.from);
    const to = new Date(startOfDay(req.query.to).getTime() + DAY - 1);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="orders_${req.query.from.toISOString().slice(0, 10)}_${req.query.to.toISOString().slice(0, 10)}.csv"`);
    res.write('Order,Placed,Customer,Email,Status,Payment method,Payment status,Items,Subtotal,Discount,Shipping,COD fee,Tax,Tax included,Total,Refunded,Coupon,Courier,Tracking\n');
    const cursor = Order.find({ placedAt: { $gte: from, $lte: to } }).sort({ placedAt: 1 }).lean().cursor();
    for await (const o of cursor) {
      res.write(`${[o.number, o.placedAt.toISOString(), o.customerName, o.customerEmail, o.status, o.paymentMethod, o.paymentStatus, o.items.reduce((n, i) => n + i.quantity, 0), o.subtotal, o.discount, o.shipping, o.codFee || 0, o.tax || 0, o.taxInclusive === false ? 'no' : 'yes', o.total, o.refundedAmount || 0, o.couponCode, o.courier, o.trackingNumber].map(csvCell).join(',')}\n`);
    }
    res.end();
  }),
);

