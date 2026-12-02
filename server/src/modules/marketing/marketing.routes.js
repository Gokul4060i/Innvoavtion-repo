import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Coupon, Review, Order, Product, HomepageContent } from '../../models/index.js';
import { requireCustomer, requirePermission } from '../../middleware/auth.js';
import { validate, idParam, objectId, requiredText, money, paginationQuery } from '../../middleware/validate.js';
import { recalcRating } from '../catalog/catalog.routes.js';
import { audit } from '../../services/audit.js';
import { ApiError, handler, ok, created, paging, pageMeta, escapeRegex } from '../../utils/http.js';

/* =================================================================== */
/* Coupons                                                              */
/* =================================================================== */
export const coupons = Router();
coupons.use(requirePermission('coupons.manage'));

const couponBody = z.object({
  code: z.string().trim().toUpperCase().min(3, 'At least 3 characters').max(20).regex(/^[A-Z0-9_-]+$/, 'Letters, numbers, - and _ only'),
  description: requiredText('Description', 120),
  type: z.enum(['percent', 'fixed', 'free_shipping']),
  value: money.default(0),
  minOrder: money.default(0),
  usageLimit: z.coerce.number().int().min(1).nullable().optional().default(null),
  perCustomerLimit: z.coerce.number().int().min(1).nullable().optional().default(1),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional().default(null),
  active: z.boolean().default(true),
});

coupons.get('/', handler(async (_req, res) => ok(res, (await Coupon.find().sort({ createdAt: -1 })).map((c) => c.toJSON()))));

coupons.post(
  '/',
  validate({ body: couponBody }),
  handler(async (req, res) => {
    const c = await Coupon.create({ ...req.body, value: req.body.type === 'free_shipping' ? 0 : req.body.value });
    await audit(req, { action: 'created', entity: 'coupon', entityId: c._id, label: c.code });
    created(res, c);
  }),
);

coupons.put(
  '/:id',
  validate({ params: idParam, body: couponBody }),
  handler(async (req, res) => {
    const c = await Coupon.findById(req.params.id);
    if (!c) throw ApiError.notFound('Coupon');
    Object.assign(c, { ...req.body, value: req.body.type === 'free_shipping' ? 0 : req.body.value });
    await c.save();
    await audit(req, { action: 'updated', entity: 'coupon', entityId: c._id, label: c.code, detail: c.active ? 'active' : 'inactive' });
    ok(res, c);
  }),
);

coupons.delete(
  '/:id',
  validate({ params: idParam }),
  handler(async (req, res) => {
    const c = await Coupon.findByIdAndDelete(req.params.id);
    if (!c) throw ApiError.notFound('Coupon');
    await audit(req, { action: 'deleted', entity: 'coupon', entityId: c._id, label: c.code });
    res.status(204).end();
  }),
);

/* =================================================================== */
/* Reviews                                                              */
/* =================================================================== */
export const reviews = Router();

const publicReview = (r) => ({ id: String(r._id), productId: String(r.product), productName: r.productName, customerName: r.customerName, rating: r.rating, title: r.title, body: r.body, verified: r.verified, status: r.status, createdAt: r.createdAt });

reviews.get(
  '/product/:id',
  validate({ params: idParam, query: z.object(paginationQuery) }),
  handler(async (req, res) => {
    const filter = { product: req.params.id, status: 'approved' };
    const pg = paging(req.query, { defaultLimit: 50 });
    const [items, total, dist] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
      Review.countDocuments(filter),
      Review.aggregate([{ $match: { product: new mongoose.Types.ObjectId(req.params.id), status: 'approved' } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
    ]);
    // Customer names are shortened ("Ananya I.") on public pages.
    const short = (n = '') => n.split(' ').map((p, i) => (i === 0 ? p : `${p[0]}.`)).join(' ');
    ok(res, { items: items.map((r) => ({ ...publicReview(r), customerName: short(r.customerName) })), distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: dist.find((d) => d._id === star)?.n || 0 })) }, pageMeta(pg, total));
  }),
);

/** Reviews the signed-in customer wrote, plus delivered products still waiting for one. */
reviews.get(
  '/mine',
  requireCustomer,
  handler(async (req, res) => {
    const mine = await Review.find({ user: req.user.id }).sort({ createdAt: -1 }).lean();
    const reviewed = new Set(mine.map((r) => String(r.product)));
    const delivered = await Order.find({ user: req.user.id, status: { $in: ['delivered', 'returned'] } }).sort({ placedAt: -1 }).select('number items').lean();
    const pending = [];
    for (const o of delivered) {
      for (const it of o.items) {
        const pid = String(it.product);
        if (!reviewed.has(pid) && !pending.some((p) => p.productId === pid)) pending.push({ productId: pid, name: it.name, tone: it.tone, orderNumber: o.number });
      }
    }
    ok(res, { reviews: mine.map(publicReview), pending });
  }),
);

/** Eligible = the customer received this product in a delivered order. One review per product. */
reviews.post(
  '/',
  requireCustomer,
  validate({ body: z.object({ productId: objectId, rating: z.coerce.number().int().min(1, 'Choose a rating').max(5), title: requiredText('Title', 80), body: z.string().trim().min(10, 'Tell others a little more (10+ characters)').max(1000) }) }),
  handler(async (req, res) => {
    const product = await Product.findOne({ _id: req.body.productId, deletedAt: null }).lean();
    if (!product) throw ApiError.notFound('Product');
    const bought = await Order.exists({ user: req.user.id, status: { $in: ['delivered', 'returned'] }, 'items.product': product._id });
    if (!bought) throw ApiError.forbidden('You can review products once your order has been delivered.');
    if (await Review.exists({ product: product._id, user: req.user.id })) throw ApiError.conflict('You have already reviewed this product.', 'ALREADY_REVIEWED');
    const r = await Review.create({ product: product._id, productName: product.name, user: req.user.id, customerName: req.user.name, rating: req.body.rating, title: req.body.title, body: req.body.body, verified: true });
    created(res, publicReview(r));
  }),
);

reviews.get(
  '/',
  requirePermission('reviews.moderate'),
  validate({ query: z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional(), rating: z.coerce.number().int().min(1).max(5).optional(), q: z.string().trim().max(60).optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const q = req.query;
    const filter = {};
    if (q.status) filter.status = q.status;
    if (q.rating) filter.rating = q.rating;
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      filter.$or = [{ title: rx }, { body: rx }, { customerName: rx }, { productName: rx }];
    }
    const pg = paging(q, { defaultLimit: 25 });
    const [items, total, counts] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
      Review.countDocuments(filter),
      Review.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    ok(res, items.map(publicReview), { ...pageMeta(pg, total), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
  }),
);

reviews.patch(
  '/:id',
  requirePermission('reviews.moderate'),
  validate({ params: idParam, body: z.object({ status: z.enum(['approved', 'rejected', 'pending']) }) }),
  handler(async (req, res) => {
    const r = await Review.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
    if (!r) throw ApiError.notFound('Review');
    await recalcRating(r.product);
    await audit(req, { action: req.body.status, entity: 'review', entityId: r._id, label: r.title });
    ok(res, publicReview(r));
  }),
);

reviews.delete(
  '/:id',
  requirePermission('reviews.moderate'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const r = await Review.findByIdAndDelete(req.params.id);
    if (!r) throw ApiError.notFound('Review');
    await recalcRating(r.product);
    await audit(req, { action: 'deleted', entity: 'review', entityId: r._id, label: r.title });
    res.status(204).end();
  }),
);

/* =================================================================== */
/* Homepage content                                                     */
/* =================================================================== */
export const content = Router();

async function getHome() {
  return (await HomepageContent.findOne({ key: 'home' })) || HomepageContent.create({ key: 'home' });
}

content.get('/home', handler(async (_req, res) => ok(res, (await getHome()).toJSON())));

const internalHref = z.string().trim().max(200).regex(/^\/(?!\/)/, 'Use an internal link starting with /');
// Only files from POST /uploads/images, never an arbitrary URL.
const uploadedImageUrl = z.string().trim().regex(/^\/uploads\/[a-f0-9]{32}-lg\.webp$/, 'Upload the image instead of linking to it').or(z.literal('')).default('');
const imageAlt = z.string().trim().max(140).default('');
// New items carry a temporary client id; only real ones are kept.
const keepExistingId = ({ id, ...item }) => (id && /^[a-f\d]{24}$/i.test(id) ? { _id: id, ...item } : item);
content.put(
  '/home',
  requirePermission('content.manage'),
  validate({
    body: z.object({
      announcement: z.object({ enabled: z.boolean(), text: z.string().trim().max(120) }).optional(),
      hero: z
        .object({
          eyebrow: z.string().trim().max(40),
          title: requiredText('Headline', 90),
          subtitle: z.string().trim().max(200),
          ctaLabel: requiredText('Button label', 30),
          ctaHref: internalHref,
          secondaryLabel: z.string().trim().max(30),
          secondaryHref: internalHref.or(z.literal('')),
          imageUrl: uploadedImageUrl,
          imageAlt,
          imageLeftUrl: uploadedImageUrl,
          imageLeftAlt: imageAlt,
          imageRightUrl: uploadedImageUrl,
          imageRightAlt: imageAlt,
        })
        .optional(),
      banners: z
        .array(z.object({ id: z.string().max(40).optional(), title: requiredText('Title', 60), text: z.string().trim().max(140).default(''), ctaLabel: requiredText('Button label', 30), href: internalHref, tone: z.enum(['sage', 'sand', 'slate', 'clay']), active: z.boolean() }))
        .max(6)
        .optional(),
      rooms: z
        .array(z.object({ id: z.string().max(40).optional(), title: requiredText('Title', 40), description: z.string().trim().max(120).default(''), imageUrl: uploadedImageUrl, imageAlt, href: internalHref, active: z.boolean() }))
        .max(8)
        .optional(),
    }),
  }),
  handler(async (req, res) => {
    const home = await getHome();
    if (req.body.announcement) home.announcement = req.body.announcement;
    if (req.body.hero) home.hero = req.body.hero;
    if (req.body.banners) home.banners = req.body.banners.map(keepExistingId);
    if (req.body.rooms) home.rooms = req.body.rooms.map(keepExistingId);
    await home.save();
    await audit(req, { action: 'published', entity: 'content', label: 'Homepage', detail: Object.keys(req.body).join(', ') });
    ok(res, home.toJSON());
  }),
);

