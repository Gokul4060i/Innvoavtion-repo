import { invalidate } from '../utils/cache.js';
import mongoose from 'mongoose';
import { Inventory, Category, StockMovement } from '../models/index.js';
import { ApiError } from '../utils/http.js';

const sid = (v) => (v == null ? v : String(v));
export const variantLabel = (v) => Object.values(v.options instanceof Map ? Object.fromEntries(v.options) : v.options || {}).join(' · ');

/** variantId → { onHand, lowStockThreshold } for the given products. */
export async function stockMap(productIds, session) {
  const rows = await Inventory.find({ product: { $in: productIds } }, { variantId: 1, onHand: 1, lowStockThreshold: 1 }, { session }).lean();
  return new Map(rows.map((r) => [String(r.variantId), r]));
}

export async function categoryMap() {
  const cats = await Category.find().lean();
  return new Map(cats.map((c) => [String(c._id), { id: String(c._id), name: c.name, slug: c.slug, tone: c.tone }]));
}

/** Plain JSON for a lean or hydrated product, with live stock attached. */
export function serializeProduct(p, stocks, cats, { admin = false } = {}) {
  const o = typeof p.toObject === 'function' ? p.toObject({ flattenMaps: true }) : p;
  const variants = (o.variants || [])
    .filter((v) => admin || v.active !== false)
    .map((v) => {
      const inv = stocks?.get(String(v._id));
      return {
        id: String(v._id),
        sku: v.sku,
        options: v.options instanceof Map ? Object.fromEntries(v.options) : v.options || {},
        price: v.price,
        compareAtPrice: v.compareAtPrice ?? null,
        active: v.active !== false,
        stock: inv?.onHand ?? 0,
        lowStockThreshold: inv?.lowStockThreshold ?? 15,
      };
    });
  const catId = sid(o.category?._id ?? o.category);
  return {
    id: String(o._id),
    slug: o.slug,
    name: o.name,
    sku: o.sku,
    categoryId: catId,
    category: cats?.get(catId) || null,
    shortDescription: o.shortDescription,
    description: o.description,
    status: o.status,
    tone: o.tone,
    featured: !!o.featured,
    isNew: !!o.isNewArrival,
    tags: o.tags || [],
    highlights: o.highlights || [],
    specifications: (o.specifications || []).map(({ label, value }) => ({ label, value })),
    colors: (o.colors || []).map(({ name, hex }) => ({ name, hex })),
    images: (o.images?.length ? o.images : ['stack', 'fold', 'texture', 'lifestyle'].map((kind) => ({ kind }))).map((img, i) => ({
      id: img._id ? String(img._id) : `${o._id}-${i}`,
      url: img.url || null,
      kind: img.kind || 'photo',
      color: img.color || '',
      alt: img.alt || (img.color ? `${o.name} in ${img.color}` : `${o.name} — image ${i + 1}`),
      tone: o.tone,
    })),
    variants,
    price: o.price,
    compareAtPrice: o.compareAtPrice ?? null,
    stock: variants.reduce((s, v) => s + v.stock, 0),
    rating: o.rating || 0,
    reviewCount: o.reviewCount || 0,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    seoTitle: o.seoTitle || '',
    seoDescription: o.seoDescription || '',
    ...(admin ? { deletedAt: o.deletedAt || null, taxRate: o.taxRate ?? null, hsn: o.hsn || '' } : {}),
  };
}

/**
 * Atomically change stock for one variant. The conditional filter makes overselling impossible
 * even under concurrency: the update only applies if enough stock remains.
 */
export async function changeStock({ variantId, delta, type, note, reference, actor, session, product }) {
  invalidate('catalog');
  // Clear again once the transaction finishes, so a read during the transaction can't leave stale stock cached.
  if (session && !session.bnCatalogHook) {
    session.bnCatalogHook = true;
    session.once('ended', () => invalidate('catalog'));
  }
  const filter = { variantId: new mongoose.Types.ObjectId(String(variantId)) };
  if (delta < 0) filter.onHand = { $gte: -delta };
  const inv = await Inventory.findOneAndUpdate(filter, { $inc: { onHand: delta } }, { returnDocument: 'after', session });
  if (!inv) {
    const exists = await Inventory.findOne({ variantId: filter.variantId }, null, { session }).lean();
    if (!exists) throw ApiError.notFound('Stock record');
    throw new ApiError(409, 'INSUFFICIENT_STOCK', `Only ${exists.onHand} left of ${product?.name || exists.sku}.`, [{ sku: exists.sku, available: exists.onHand }]);
  }
  const variant = product?.variants?.find((v) => String(v._id) === String(variantId));
  await StockMovement.create(
    [
      {
        product: inv.product,
        variantId: inv.variantId,
        sku: inv.sku,
        productName: product?.name,
        variantLabel: variant ? variantLabel(variant) : undefined,
        type,
        quantity: delta,
        balanceAfter: inv.onHand,
        note,
        reference,
        actor: actor?.id || null,
        actorName: actor?.name || 'System',
      },
    ],
    { session },
  );
  return inv;
}
