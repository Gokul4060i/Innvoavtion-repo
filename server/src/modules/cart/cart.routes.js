import { Router } from 'express';
import { z } from 'zod';
import { Product, Wishlist, Address } from '../../models/index.js';
import { requireCustomer } from '../../middleware/auth.js';
import { validate, objectId, idParam, requiredText, phone } from '../../middleware/validate.js';
import { priceItems, publicQuote, checkCoupon } from '../../services/pricing.js';
import { serializeProduct, stockMap, categoryMap } from '../../services/catalog.js';
import { getOrCreateCart, mergeGuestCart, MAX_QTY, MAX_LINES } from './cart.service.js';
import { ApiError, handler, ok, created } from '../../utils/http.js';

/* =================================================================== */
/* Cart                                                                 */
/* =================================================================== */
export const cart = Router();

const quoteParams = z.object({ shippingMethod: z.enum(['standard', 'express']).optional(), paymentMethod: z.enum(['razorpay', 'cod']).optional() });

/** POST /cart/quote — stateless pricing for guest carts (prices come from the DB, not the client). */
cart.post(
  '/quote',
  validate({
    body: quoteParams.extend({
      items: z.array(z.object({ productId: objectId, variantId: objectId, quantity: z.coerce.number().int().min(1).max(MAX_QTY) })).max(MAX_LINES),
      couponCode: z.string().trim().max(20).nullable().optional(),
    }),
  }),
  handler(async (req, res) => {
    const q = await priceItems(req.body.items, { ...req.body, userId: req.user?.role === 'customer' ? req.user.id : undefined });
    ok(res, publicQuote(q));
  }),
);

cart.use(requireCustomer);

async function cartResponse(req, res, extra = {}) {
  const c = await getOrCreateCart(req.user.id);
  const q = await priceItems(
    c.items.map((i) => ({ productId: i.product, variantId: i.variantId, quantity: i.quantity })),
    { couponCode: c.couponCode, userId: req.user.id, shippingMethod: req.query.shippingMethod, paymentMethod: req.query.paymentMethod },
  );
  return ok(res, { ...publicQuote(q), couponCode: c.couponCode, ...extra });
}

cart.get('/', validate({ query: quoteParams }), handler(cartResponse));

cart.post(
  '/items',
  validate({ body: z.object({ productId: objectId, variantId: objectId, quantity: z.coerce.number().int().min(1).max(MAX_QTY).default(1) }) }),
  handler(async (req, res) => {
    const { productId, variantId, quantity } = req.body;
    const p = await Product.findOne({ _id: productId, 'variants._id': variantId, status: 'active', deletedAt: null }).select('_id').lean();
    if (!p) throw ApiError.notFound('Product');
    const c = await getOrCreateCart(req.user.id);
    const line = c.items.find((l) => String(l.variantId) === variantId);
    if (line) line.quantity = Math.min(MAX_QTY, line.quantity + quantity);
    else {
      if (c.items.length >= MAX_LINES) throw ApiError.unprocessable('Your cart is full.');
      c.items.push({ product: productId, variantId, quantity });
    }
    await c.save();
    return cartResponse(req, res);
  }),
);

cart.patch(
  '/items/:variantId',
  validate({ params: z.object({ variantId: objectId }), body: z.object({ quantity: z.coerce.number().int().min(1).max(MAX_QTY) }) }),
  handler(async (req, res) => {
    const c = await getOrCreateCart(req.user.id);
    const line = c.items.find((l) => String(l.variantId) === req.params.variantId);
    if (!line) throw ApiError.notFound('Cart item');
    line.quantity = req.body.quantity;
    await c.save();
    return cartResponse(req, res);
  }),
);

cart.delete(
  '/items/:variantId',
  validate({ params: z.object({ variantId: objectId }) }),
  handler(async (req, res) => {
    const c = await getOrCreateCart(req.user.id);
    c.items = c.items.filter((l) => String(l.variantId) !== req.params.variantId);
    await c.save();
    return cartResponse(req, res);
  }),
);

cart.delete(
  '/',
  handler(async (req, res) => {
    const c = await getOrCreateCart(req.user.id);
    c.items = [];
    c.couponCode = null;
    await c.save();
    return cartResponse(req, res);
  }),
);

cart.post(
  '/merge',
  validate({ body: z.object({ items: z.array(z.object({ productId: objectId, variantId: objectId, quantity: z.coerce.number().int().min(1).max(MAX_QTY) })).max(MAX_LINES) }) }),
  handler(async (req, res) => {
    await mergeGuestCart(req.user.id, req.body.items);
    return cartResponse(req, res);
  }),
);

/** Apply a coupon — validated now and again at checkout (it may expire in between). */
cart.put(
  '/coupon',
  validate({ body: z.object({ code: z.string().trim().min(1, 'Enter a code').max(20) }) }),
  handler(async (req, res) => {
    const c = await getOrCreateCart(req.user.id);
    const q = await priceItems(c.items.map((i) => ({ productId: i.product, variantId: i.variantId, quantity: i.quantity })), { userId: req.user.id });
    const { coupon, discount } = await checkCoupon(req.body.code, q.subtotal, req.user.id);
    c.couponCode = coupon.code;
    await c.save();
    return cartResponse(req, res, { appliedCoupon: { code: coupon.code, description: coupon.description, discount } });
  }),
);

cart.delete(
  '/coupon',
  handler(async (req, res) => {
    const c = await getOrCreateCart(req.user.id);
    c.couponCode = null;
    await c.save();
    return cartResponse(req, res);
  }),
);

/* =================================================================== */
/* Wishlist                                                             */
/* =================================================================== */
export const wishlist = Router();
wishlist.use(requireCustomer);

async function wishlistResponse(req, res) {
  const w = await Wishlist.findOne({ user: req.user.id }).lean();
  const ids = w?.products || [];
  const products = await Product.find({ _id: { $in: ids }, deletedAt: null, status: 'active' }).lean();
  const [stocks, cats] = await Promise.all([stockMap(products.map((p) => p._id)), categoryMap()]);
  ok(res, { ids: ids.map(String), products: products.map((p) => serializeProduct(p, stocks, cats)) });
}

wishlist.get('/', handler(wishlistResponse));

wishlist.post(
  '/:id',
  validate({ params: idParam }),
  handler(async (req, res) => {
    if (!(await Product.exists({ _id: req.params.id, deletedAt: null }))) throw ApiError.notFound('Product');
    await Wishlist.updateOne({ user: req.user.id }, { $addToSet: { products: req.params.id } }, { upsert: true });
    return wishlistResponse(req, res);
  }),
);

wishlist.delete(
  '/:id',
  validate({ params: idParam }),
  handler(async (req, res) => {
    await Wishlist.updateOne({ user: req.user.id }, { $pull: { products: req.params.id } });
    return wishlistResponse(req, res);
  }),
);

wishlist.post(
  '/merge/ids',
  validate({ body: z.object({ ids: z.array(objectId).max(100) }) }),
  handler(async (req, res) => {
    const valid = await Product.find({ _id: { $in: req.body.ids }, deletedAt: null }).distinct('_id');
    await Wishlist.updateOne({ user: req.user.id }, { $addToSet: { products: { $each: valid } } }, { upsert: true });
    return wishlistResponse(req, res);
  }),
);

/* =================================================================== */
/* Addresses — every query is scoped to req.user (no IDOR)              */
/* =================================================================== */
export const addresses = Router();
addresses.use(requireCustomer);

const addressBody = z.object({
  label: z.string().trim().max(30).optional().default('Home'),
  name: requiredText('Full name', 80),
  phone: phone.refine((v) => v.length > 0, 'Phone is required for delivery updates'),
  line1: requiredText('Address line 1', 120),
  line2: z.string().trim().max(120).optional().default(''),
  city: requiredText('City', 60),
  state: requiredText('State', 60),
  postalCode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code'),
  isDefault: z.boolean().optional().default(false),
});

const listAddresses = async (userId) => (await Address.find({ user: userId }).sort({ isDefault: -1, createdAt: 1 })).map((a) => a.toJSON());

addresses.get('/', handler(async (req, res) => ok(res, await listAddresses(req.user.id))));

addresses.post(
  '/',
  validate({ body: addressBody }),
  handler(async (req, res) => {
    const count = await Address.countDocuments({ user: req.user.id });
    if (count >= 10) throw ApiError.unprocessable('You can save up to 10 addresses.');
    const isDefault = req.body.isDefault || count === 0;
    if (isDefault) await Address.updateMany({ user: req.user.id }, { isDefault: false });
    await Address.create({ ...req.body, isDefault, user: req.user.id });
    created(res, await listAddresses(req.user.id));
  }),
);

addresses.put(
  '/:id',
  validate({ params: idParam, body: addressBody }),
  handler(async (req, res) => {
    const a = await Address.findOne({ _id: req.params.id, user: req.user.id });
    if (!a) throw ApiError.notFound('Address');
    if (req.body.isDefault) await Address.updateMany({ user: req.user.id, _id: { $ne: a._id } }, { isDefault: false });
    Object.assign(a, { ...req.body, isDefault: req.body.isDefault || a.isDefault });
    await a.save();
    ok(res, await listAddresses(req.user.id));
  }),
);

addresses.delete(
  '/:id',
  validate({ params: idParam }),
  handler(async (req, res) => {
    const a = await Address.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!a) throw ApiError.notFound('Address');
    if (a.isDefault) {
      const next = await Address.findOne({ user: req.user.id }).sort({ createdAt: 1 });
      if (next) await Address.updateOne({ _id: next._id }, { isDefault: true });
    }
    ok(res, await listAddresses(req.user.id));
  }),
);
