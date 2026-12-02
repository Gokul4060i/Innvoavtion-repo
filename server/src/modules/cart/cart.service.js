import mongoose from 'mongoose';
import { Cart, Product } from '../../models/index.js';

export const MAX_QTY = 20;
export const MAX_LINES = 50;

export async function getOrCreateCart(userId, session) {
  return Cart.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId, items: [] } }, { upsert: true, returnDocument: 'after', session });
}

/** Merge a guest (localStorage) cart into the customer's server cart after sign-in. */
export async function mergeGuestCart(userId, items) {
  const cart = await getOrCreateCart(userId);
  const valid = items.filter((i) => mongoose.isValidObjectId(i.productId) && mongoose.isValidObjectId(i.variantId));
  const products = await Product.find({ _id: { $in: valid.map((i) => i.productId) }, status: 'active', deletedAt: null }).select('variants._id').lean();
  const variantOwner = new Map(products.flatMap((p) => p.variants.map((v) => [String(v._id), String(p._id)])));
  for (const it of valid) {
    if (variantOwner.get(String(it.variantId)) !== String(it.productId)) continue;
    const line = cart.items.find((l) => String(l.variantId) === String(it.variantId));
    if (line) line.quantity = Math.min(MAX_QTY, line.quantity + it.quantity);
    else if (cart.items.length < MAX_LINES) cart.items.push({ product: it.productId, variantId: it.variantId, quantity: Math.min(MAX_QTY, it.quantity) });
  }
  await cart.save();
  return cart;
}
