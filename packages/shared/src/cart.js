import { imageForVariant } from './colors.js';

/**
 * Guest cart rules (signed-out shoppers). Only ids and quantities are trusted: the server prices
 * everything (POST /cart/quote) and display fields are a snapshot until the quote arrives.
 */
export const MAX_QTY = 20;

/** Display snapshot for a cart line, from the product + variant being viewed. */
export const cartLine = (product, variant, quantity = 1) => ({
  productId: product.id,
  variantId: variant.id,
  slug: product.slug,
  name: product.name,
  variantLabel: Object.values(variant.options || {}).join(' · '),
  price: variant.price,
  compareAtPrice: variant.compareAtPrice,
  tone: product.tone,
  image: imageForVariant(product, variant),
  stock: variant.stock,
  quantity,
});

const clamp = (n) => Math.max(1, Math.min(MAX_QTY, Number(n) || 1));

/** Pure helpers returning a new items array. */
export function addLine(items, line) {
  const existing = items.find((i) => i.variantId === line.variantId);
  if (existing) return items.map((i) => (i === existing ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + (line.quantity || 1)) } : i));
  return [...items, { ...line, quantity: Math.min(MAX_QTY, line.quantity || 1) }];
}
export const setLineQuantity = (items, variantId, quantity) => items.map((i) => (i.variantId === variantId ? { ...i, quantity: clamp(quantity) } : i));
export const removeLine = (items, variantId) => items.filter((i) => i.variantId !== variantId);

/** What the server needs from a guest cart (quote, or merge at sign-in). */
export const cartPayload = (items) => items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity }));
export const quoteBody = (items, { couponCode, shippingMethod, paymentMethod } = {}) => ({ items: cartPayload(items), couponCode, shippingMethod, paymentMethod });
export const lineCount = (items) => items.reduce((n, i) => n + i.quantity, 0);

/** Guest wishlist toggle. */
export const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** A new idempotency key for one checkout attempt (prevents double orders on double taps or retries). */
export const newCheckoutKey = () => `ck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
