/**
 * Server-side pricing. Every number the customer pays is computed here from the database —
 * prices, discounts, shipping and totals sent by the browser are never trusted.
 */
import mongoose from 'mongoose';
import { Product, Coupon, Order, BusinessSettings } from '../models/index.js';
import { stockMap, variantLabel } from './catalog.js';
import { ApiError } from '../utils/http.js';
import { imageForVariant } from './colors.js';

export async function getSettings(session) {
  let s = await BusinessSettings.findOne({ key: 'business' }, null, { session });
  if (!s) [s] = await BusinessSettings.create([{ key: 'business' }], { session });
  return s;
}

const couponError = (message) => new ApiError(400, 'COUPON_INVALID', message, [{ field: 'couponCode', message }]);

/** Validate a coupon for this subtotal/customer. Throws COUPON_INVALID with a customer-friendly message. */
export async function checkCoupon(code, subtotal, userId, session) {
  const coupon = await Coupon.findOne({ code: String(code).trim().toUpperCase() }, null, { session }).lean();
  const now = new Date();
  if (!coupon || !coupon.active) throw couponError('This code is not valid.');
  if (coupon.startsAt && coupon.startsAt > now) throw couponError('This code is not active yet.');
  if (coupon.endsAt && coupon.endsAt < now) throw couponError('This code has expired.');
  if (coupon.usageLimit != null && coupon.used >= coupon.usageLimit) throw couponError('This code has reached its usage limit.');
  if (subtotal < (coupon.minOrder || 0)) throw couponError(`Add items worth ₹${coupon.minOrder - subtotal} more to use this code.`);
  if (userId && coupon.perCustomerLimit) {
    const usedByMe = await Order.countDocuments({ user: userId, couponCode: coupon.code, status: { $ne: 'cancelled' } }, { session });
    if (usedByMe >= coupon.perCustomerLimit) throw couponError("You've already used this code.");
  }
  const discount = coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.type === 'fixed' ? Math.min(coupon.value, subtotal) : 0;
  return { coupon, discount, freeShipping: coupon.type === 'free_shipping' };
}

/**
 * Tax on a priced cart. Discounts are spread across lines in proportion to their value; shipping and
 * the COD fee are taxed at `shippingRate`. Inclusive mode reports the tax already inside the prices;
 * exclusive mode adds it on top. Money is whole rupees, so the order's tax is rounded once.
 */
export function computeTax(lines, { subtotal, discount, shipping, codFee, tax }) {
  const t = tax || {};
  const inclusive = t.pricesIncludeTax !== false;
  const rates = new Map();
  if (t.enabled === false) return { tax: 0, label: t.label || 'GST', inclusive, rates, chargesRate: 0 };
  const part = (amount, rate) => (inclusive ? amount - amount / (1 + rate / 100) : (amount * rate) / 100);
  let sum = 0;
  for (const l of lines) {
    const rate = l.product?.taxRate ?? t.defaultRate ?? 0;
    rates.set(String(l.variantId), { rate, hsn: l.product?.hsn || '' });
    const gross = l.price * l.quantity;
    const net = subtotal ? gross - (Math.min(discount, subtotal) * gross) / subtotal : gross;
    sum += part(net, rate);
  }
  const chargesRate = t.shippingRate ?? t.defaultRate ?? 0;
  sum += part(shipping + codFee, chargesRate);
  return { tax: Math.round(sum), label: t.label || 'GST', inclusive, rates, chargesRate };
}

/**
 * Price a list of { productId, variantId, quantity }.
 * strict=false (cart view): unavailable lines are flagged, not thrown.
 * strict=true (checkout): any problem throws so no order is created from stale data.
 */
/**
 * stockReserved=true: the caller has already decremented stock for these lines in this transaction
 * (checkout), so availability isn't re-checked against the reduced numbers.
 */
export async function priceItems(items, { couponCode, shippingMethod = 'standard', paymentMethod, userId, session, strict = false, stockReserved = false } = {}) {
  const ids = [...new Set(items.map((i) => String(i.productId)).filter((x) => mongoose.isValidObjectId(x)))];
  const products = await Product.find({ _id: { $in: ids } }, null, { session }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const stocks = await stockMap(ids, session);
  const settings = await getSettings(session);

  const lines = [];
  for (const it of items) {
    const p = byId.get(String(it.productId));
    const v = p?.variants.find((x) => String(x._id) === String(it.variantId));
    const stock = stocks.get(String(it.variantId))?.onHand ?? 0;
    let issue = null;
    if (!p || p.status !== 'active' || p.deletedAt || !v || v.active === false) issue = 'unavailable';
    else if (!stockReserved && stock < it.quantity) issue = stock === 0 ? 'out_of_stock' : 'insufficient_stock';
    if (issue && strict) {
      throw new ApiError(409, issue === 'unavailable' ? 'ITEM_UNAVAILABLE' : 'INSUFFICIENT_STOCK', issue === 'unavailable' ? `${p?.name || 'An item'} is no longer available.` : `Only ${stock} left of ${p.name} (${variantLabel(v)}).`, [{ variantId: String(it.variantId), available: stock }]);
    }
    lines.push({
      productId: String(it.productId),
      variantId: String(it.variantId),
      quantity: it.quantity,
      slug: p?.slug,
      name: p?.name || 'Unavailable item',
      variantLabel: v ? variantLabel(v) : '',
      sku: v?.sku,
      tone: p?.tone,
      image: imageForVariant(p, v),
      price: v?.price ?? 0,
      compareAtPrice: v?.compareAtPrice ?? null,
      stock,
      issue,
      product: p,
    });
  }

  const priced = lines.filter((l) => !l.issue);
  const subtotal = priced.reduce((s, l) => s + l.price * l.quantity, 0);
  let discount = 0;
  let freeShipping = false;
  let coupon = null;
  let couponErrorMessage = null;
  if (couponCode && subtotal > 0) {
    try {
      ({ coupon, discount, freeShipping } = await checkCoupon(couponCode, subtotal, userId, session));
    } catch (e) {
      if (strict) throw e;
      couponErrorMessage = e.message;
    }
  }
  const sh = settings.shipping;
  let shipping = shippingMethod === 'express' ? sh.expressRate : subtotal >= sh.freeShippingThreshold || subtotal === 0 ? 0 : sh.flatRate;
  if (freeShipping) shipping = 0;
  const pay = settings.payment;
  const codFee = paymentMethod === 'cod' ? pay.codFee : 0;
  const taxInfo = computeTax(priced, { subtotal, discount, shipping, codFee, tax: settings.tax });
  const total = Math.max(0, subtotal - discount) + shipping + codFee + (taxInfo.inclusive ? 0 : taxInfo.tax);

  if (strict && paymentMethod === 'cod') {
    if (!pay.codEnabled) throw new ApiError(422, 'COD_UNAVAILABLE', 'Cash on delivery is not available right now.');
    if (total > pay.codMaxOrder) throw new ApiError(422, 'COD_LIMIT', `Cash on delivery is available for orders up to ₹${pay.codMaxOrder}.`);
  }
  if (strict && paymentMethod === 'razorpay' && !pay.onlineEnabled) throw new ApiError(422, 'ONLINE_PAYMENT_UNAVAILABLE', 'Online payment is not available right now.');

  return {
    lines,
    subtotal,
    discount,
    shipping,
    codFee,
    tax: taxInfo.tax,
    taxLabel: taxInfo.label,
    taxInclusive: taxInfo.inclusive,
    taxRates: taxInfo.rates,
    chargesTaxRate: taxInfo.chargesRate,
    total,
    coupon,
    couponCode: coupon?.code || null,
    couponError: couponErrorMessage,
    codAvailable: pay.codEnabled && total - codFee + pay.codFee <= pay.codMaxOrder,
  };
}

export const publicLine = ({ product, ...l }) => l; // eslint-disable-line no-unused-vars
export const publicQuote = (q) => ({
  items: q.lines.map(publicLine),
  subtotal: q.subtotal,
  discount: q.discount,
  shipping: q.shipping,
  codFee: q.codFee,
  tax: q.tax,
  taxLabel: q.taxLabel,
  taxInclusive: q.taxInclusive,
  total: q.total,
  couponCode: q.couponCode,
  couponError: q.couponError,
  codAvailable: q.codAvailable,
  hasIssues: q.lines.some((l) => l.issue),
});
