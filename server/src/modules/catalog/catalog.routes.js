import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Product, Category, Inventory, StockMovement, Review } from '../../models/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate, idParam, objectId, requiredText, money, paginationQuery } from '../../middleware/validate.js';
import { serializeProduct, stockMap, categoryMap, variantLabel } from '../../services/catalog.js';
import { withTransaction } from '../../config/db.js';
import { colorVariantIssues, withColorFirst } from '../../services/colors.js';
import { audit } from '../../services/audit.js';
import { cached, invalidate } from '../../utils/cache.js';
import { ApiError, handler, ok, created, paging, pageMeta, escapeRegex } from '../../utils/http.js';

const tone = z.enum(['sage', 'sand', 'slate', 'clay']);
const slugStr = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and hyphens only').max(120);
const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 120);

/* =================================================================== */
/* Categories                                                           */
/* =================================================================== */
const CATALOG_TTL = 15 * 1000;

/** Any catalogue write clears cached listings and product pages. */
const clearCatalogCache = (_req, res, next) => {
  res.on('finish', () => res.statusCode < 400 && invalidate('catalog'));
  next();
};

export const categories = Router();
categories.use((req, res, next) => (req.method === 'GET' ? next() : clearCatalogCache(req, res, next)));

categories.get(
  '/',
  handler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true' && req.user?.permissions?.has('categories.manage');
    const list = await Category.find(includeInactive ? {} : { active: true }).sort({ sortOrder: 1, name: 1 }).lean();
    const counts = await Product.aggregate([{ $match: { status: 'active', deletedAt: null } }, { $group: { _id: '$category', n: { $sum: 1 } } }]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    ok(res, list.map((c) => ({ ...c, id: String(c._id), _id: undefined, __v: undefined, productCount: byId.get(String(c._id)) || 0 })));
  }),
);

const categoryBody = z.object({
  name: requiredText('Name', 60),
  slug: slugStr.or(z.literal('')).optional(),
  description: z.string().trim().max(200).optional().default(''),
  tone: tone.default('sage'),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
});

categories.post(
  '/',
  requirePermission('categories.manage'),
  validate({ body: categoryBody }),
  handler(async (req, res) => {
    const body = { ...req.body, slug: req.body.slug || slugify(req.body.name) };
    body.sortOrder ??= (await Category.countDocuments()) + 1;
    const cat = await Category.create(body);
    await audit(req, { action: 'created', entity: 'category', entityId: cat._id, label: cat.name });
    created(res, cat);
  }),
);

categories.put(
  '/:id',
  requirePermission('categories.manage'),
  validate({ params: idParam, body: categoryBody }),
  handler(async (req, res) => {
    const cat = await Category.findById(req.params.id);
    if (!cat) throw ApiError.notFound('Category');
    Object.assign(cat, { ...req.body, slug: req.body.slug || slugify(req.body.name) });
    await cat.save();
    await audit(req, { action: 'updated', entity: 'category', entityId: cat._id, label: cat.name });
    ok(res, cat);
  }),
);

categories.delete(
  '/:id',
  requirePermission('categories.manage'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const cat = await Category.findById(req.params.id);
    if (!cat) throw ApiError.notFound('Category');
    const inUse = await Product.countDocuments({ category: cat._id, deletedAt: null });
    if (inUse) throw ApiError.conflict(`Move the ${inUse} product(s) in “${cat.name}” to another category first.`, 'CATEGORY_IN_USE');
    await cat.deleteOne();
    await audit(req, { action: 'deleted', entity: 'category', entityId: cat._id, label: cat.name });
    res.status(204).end();
  }),
);

/* =================================================================== */
/* Products — storefront                                                */
/* =================================================================== */
export const products = Router();
products.use((req, res, next) => (req.method === 'GET' ? next() : clearCatalogCache(req, res, next)));

const SORTS = {
  featured: { featured: -1, rating: -1, _id: 1 },
  newest: { createdAt: -1, _id: 1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: 1 },
  rating: { rating: -1, reviewCount: -1, _id: 1 },
};

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(120).optional(),
  sort: z.enum(Object.keys(SORTS)).optional().default('featured'),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: z.enum(['true', '1', 'false', '0']).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  ids: z.string().max(25 * 60).optional(),
  featured: z.enum(['true', '1']).optional(),
  ...paginationQuery,
});

/** Shared aggregation: filters, live stock join, sort, and page in one round trip. */
async function searchProducts(match, { sort, inStock, pg }) {
  const pipeline = [
    { $match: match },
    { $lookup: { from: 'inventories', localField: '_id', foreignField: 'product', as: 'inv', pipeline: [{ $project: { variantId: 1, onHand: 1, lowStockThreshold: 1 } }] } },
    { $addFields: { stockTotal: { $sum: '$inv.onHand' } } },
  ];
  if (inStock) pipeline.push({ $match: { stockTotal: { $gt: 0 } } });
  pipeline.push({ $sort: sort }, { $facet: { items: [{ $skip: pg.skip }, { $limit: pg.limit }], total: [{ $count: 'n' }] } });
  const [result] = await Product.aggregate(pipeline);
  const cats = await categoryMap();
  const items = result.items.map((p) => serializeProduct(p, new Map(p.inv.map((i) => [String(i.variantId), i])), cats));
  return { items, total: result.total[0]?.n || 0 };
}

products.get(
  '/',
  validate({ query: listQuery }),
  handler(async (req, res) => {
    const q = req.query;
    const match = { status: 'active', deletedAt: null };
    if (q.ids) {
      const ids = q.ids.split(',').filter((x) => mongoose.isValidObjectId(x)).slice(0, 60);
      match._id = { $in: ids.map((x) => new mongoose.Types.ObjectId(x)) };
    }
    if (q.category) {
      const cat = await Category.findOne({ slug: q.category, active: true }).lean();
      if (!cat) return ok(res, [], pageMeta(paging(q, { defaultLimit: 9 }), 0));
      match.category = cat._id;
    }
    if (q.featured) match.featured = true;
    if (q.minPrice != null || q.maxPrice != null) match.price = { ...(q.minPrice != null && { $gte: q.minPrice }), ...(q.maxPrice != null && { $lte: q.maxPrice }) };
    if (q.minRating) match.rating = { $gte: q.minRating };
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      match.$or = [{ name: rx }, { shortDescription: rx }, { tags: rx }];
    }
    const pg = paging(q, { defaultLimit: 9, maxLimit: 60 });
    // Public and identical for every shopper: cache briefly. Checkout re-checks stock, so a few seconds
    // of staleness in the listing is harmless; any product or stock change clears the cache.
    const { items, total } = await cached('catalog', `list:${JSON.stringify(q)}`, CATALOG_TTL, () => searchProducts(match, { sort: SORTS[q.sort], inStock: q.inStock === 'true' || q.inStock === '1', pg }));
    ok(res, items, pageMeta(pg, total));
  }),
);

products.get(
  '/slug/:slug',
  validate({ params: z.object({ slug: slugStr }) }),
  handler(async (req, res) => {
    const body = await cached('catalog', `slug:${req.params.slug}`, CATALOG_TTL, async () => {
      const p = await Product.findOne({ slug: req.params.slug, status: 'active', deletedAt: null }).lean();
      if (!p) return null;
      const relatedDocs = await Product.find({ _id: { $ne: p._id }, status: 'active', deletedAt: null }).sort({ featured: -1, rating: -1 }).limit(12).lean();
      const related = [...relatedDocs.filter((x) => String(x.category) === String(p.category)), ...relatedDocs.filter((x) => String(x.category) !== String(p.category))].slice(0, 4);
      const [stocks, cats] = await Promise.all([stockMap([p._id, ...related.map((x) => x._id)]), categoryMap()]);
      return { product: serializeProduct(p, stocks, cats), related: related.map((x) => serializeProduct(x, stocks, cats)) };
    });
    if (!body) throw ApiError.notFound('Product');
    ok(res, body);
  }),
);

/* =================================================================== */
/* Products — admin                                                     */
/* =================================================================== */
const variantInput = z.object({
  id: objectId.optional(),
  sku: requiredText('SKU', 40),
  options: z.record(z.string().max(30), z.string().trim().max(40)).optional(),
  label: z.string().trim().max(60).optional(),
  price: money.refine((n) => n >= 1, 'Price must be at least ₹1'),
  compareAtPrice: money.nullable().optional(),
  stock: z.coerce.number().int().min(0).max(1_000_000).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional().default(true),
});

const productBodyFields = z.object({
  name: requiredText('Product name', 100),
  slug: slugStr.or(z.literal('')).optional(),
  sku: requiredText('Base SKU', 30),
  categoryId: objectId,
  shortDescription: requiredText('Short description', 200),
  description: z.string().trim().max(3000).optional().default(''),
  status: z.enum(['active', 'draft', 'archived']).default('draft'),
  tone: tone.default('sage'),
  featured: z.boolean().optional().default(false),
  isNew: z.boolean().optional().default(false),
  tags: z.array(z.string().trim().toLowerCase().max(30)).max(20).optional().default([]),
  highlights: z.array(z.string().trim().max(120)).max(10).optional().default([]),
  specifications: z.array(z.object({ label: requiredText('Label', 40), value: requiredText('Value', 120) })).max(20).optional().default([]),
  colors: z
    .array(z.object({ name: requiredText('Colour name', 30), hex: z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/, 'Use a hex colour like #D4AF37') }))
    .max(12, 'Up to 12 colours')
    .refine((list) => new Set(list.map((c) => c.name.toLowerCase())).size === list.length, 'Each colour needs a different name')
    .optional()
    .default([]),
  images: z
    .array(
      z.object({
        url: z.string().trim().max(500).regex(/^(https:\/\/|\/uploads\/)/, 'Images must be HTTPS URLs or uploaded files'),
        alt: z.string().trim().max(140).optional().default(''),
        color: z.string().trim().max(30).optional().default(''),
      }),
    )
    .max(24, 'Up to 24 images')
    .optional()
    .default([]),
  variants: z.array(variantInput).min(1, 'Add at least one variant').max(50),
  taxRate: z.coerce.number().min(0).max(40).nullable().optional().default(null),
  hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, 'HSN codes are 4, 6 or 8 digits').optional().default(''),
  seoTitle: z.string().trim().max(70).optional().default(''),
  seoDescription: z.string().trim().max(160).optional().default(''),
});
// Variants may carry a "Colour" option; it must be one of the product's colours, all-or-none, and unique per combination.
const productBody = productBodyFields.superRefine((body, ctx) => {
  const variants = body.variants.map((v) => ({ options: v.options && Object.keys(v.options).length ? v.options : { 'Pack size': v.label || 'Default' } }));
  for (const { index, message } of colorVariantIssues(body.colors, variants)) ctx.addIssue({ code: 'custom', path: ['variants', Math.max(0, index)], message });
  const names = new Set(body.colors.map((c) => c.name.toLowerCase()));
  body.images.forEach((img, i) => {
    if (img.color && !names.has(img.color.toLowerCase())) ctx.addIssue({ code: 'custom', path: ['images', i, 'color'], message: `“${img.color}” isn't in this product's colours.` });
  });
});

const adminList = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'draft', 'archived']).optional(),
  categoryId: objectId.optional(),
  sort: z.enum(['name', '-name', 'price', '-price', 'stock', '-stock', 'createdAt', '-createdAt']).optional(),
  ...paginationQuery,
});

products.get(
  '/admin/list',
  requirePermission('products.view', 'products.manage'),
  validate({ query: adminList }),
  handler(async (req, res) => {
    const q = req.query;
    const match = { deletedAt: null };
    if (q.status) match.status = q.status;
    if (q.categoryId) match.category = new mongoose.Types.ObjectId(q.categoryId);
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      match.$or = [{ name: rx }, { sku: rx }, { 'variants.sku': rx }];
    }
    const key = (q.sort || '-createdAt').replace('-', '');
    const sort = { [key === 'stock' ? 'stockTotal' : key]: q.sort?.startsWith('-') || !q.sort ? -1 : 1, _id: 1 };
    const pg = paging(q, { defaultLimit: 20 });
    const { items, total } = await searchProducts(match, { sort, pg });
    ok(res, items, pageMeta(pg, total));
  }),
);

products.get(
  '/admin/:id',
  requirePermission('products.view', 'products.manage'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const p = await Product.findOne({ _id: req.params.id, deletedAt: null });
    if (!p) throw ApiError.notFound('Product');
    const [stocks, cats] = await Promise.all([stockMap([p._id]), categoryMap()]);
    ok(res, serializeProduct(p, stocks, cats, { admin: true }));
  }),
);

function toDoc(body) {
  return {
    name: body.name,
    slug: body.slug || slugify(body.name),
    sku: body.sku,
    category: body.categoryId,
    shortDescription: body.shortDescription,
    description: body.description,
    status: body.status,
    tone: body.tone,
    featured: body.featured,
    isNewArrival: body.isNew,
    tags: [...new Set(body.tags)],
    highlights: body.highlights,
    specifications: body.specifications,
    colors: body.colors,
    images: body.images.map((i) => ({ ...i, kind: 'photo' })),
    taxRate: body.taxRate ?? null,
    hsn: body.hsn || '',
    seoTitle: body.seoTitle || '',
    seoDescription: body.seoDescription || '',
  };
}

const variantDoc = (v) => ({
  ...(v.id ? { _id: v.id } : {}),
  sku: v.sku,
  options: v.options && Object.keys(v.options).length ? withColorFirst(v.options) : { 'Pack size': v.label || 'Default' },
  price: v.price,
  // A "was" price only makes sense above the selling price; anything else (incl. 0) is dropped.
  compareAtPrice: v.compareAtPrice != null && v.compareAtPrice > v.price ? v.compareAtPrice : null,
  active: v.active,
});

async function assertCategory(id) {
  if (!(await Category.exists({ _id: id }))) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid category.', [{ field: 'body.categoryId', message: 'Unknown category' }]);
}

products.post(
  '/',
  requirePermission('products.manage'),
  validate({ body: productBody }),
  handler(async (req, res) => {
    await assertCategory(req.body.categoryId);
    const product = await withTransaction(async (session) => {
      const [p] = await Product.create([{ ...toDoc(req.body), variants: req.body.variants.map(({ id, ...v }) => variantDoc(v)) }], { session }); // eslint-disable-line no-unused-vars
      for (const [i, v] of p.variants.entries()) {
        const input = req.body.variants[i];
        await Inventory.create([{ product: p._id, variantId: v._id, sku: v.sku, onHand: input.stock || 0, lowStockThreshold: input.lowStockThreshold ?? 15 }], { session });
        if (input.stock) {
          await StockMovement.create([{ product: p._id, variantId: v._id, sku: v.sku, productName: p.name, variantLabel: variantLabel(v), type: 'initial', quantity: input.stock, balanceAfter: input.stock, actor: req.user.id, actorName: req.user.name, note: 'Opening stock' }], { session });
        }
      }
      await audit(req, { action: 'created', entity: 'product', entityId: p._id, label: p.name }, session);
      return p;
    });
    const [stocks, cats] = await Promise.all([stockMap([product._id]), categoryMap()]);
    created(res, serializeProduct(product, stocks, cats, { admin: true }));
  }),
);

products.put(
  '/:id',
  requirePermission('products.manage'),
  validate({ params: idParam, body: productBody }),
  handler(async (req, res) => {
    await assertCategory(req.body.categoryId);
    const product = await withTransaction(async (session) => {
      const p = await Product.findOne({ _id: req.params.id, deletedAt: null }, null, { session });
      if (!p) throw ApiError.notFound('Product');
      const before = { price: p.price, status: p.status };
      const existingIds = new Set(p.variants.map((v) => String(v._id)));
      const unknown = req.body.variants.find((v) => v.id && !existingIds.has(v.id));
      if (unknown) throw ApiError.badRequest('A variant id does not belong to this product.');

      Object.assign(p, toDoc(req.body));
      p.variants = req.body.variants.map(variantDoc);
      await p.save({ session });

      const keep = new Set(p.variants.map((v) => String(v._id)));
      // Variants removed from the product lose their stock record (history is kept in StockMovement).
      await Inventory.deleteMany({ product: p._id, variantId: { $nin: [...keep].map((x) => new mongoose.Types.ObjectId(x)) } }, { session });
      for (const [i, v] of p.variants.entries()) {
        const input = req.body.variants[i];
        const exists = await Inventory.findOne({ variantId: v._id }, null, { session });
        if (!exists) {
          await Inventory.create([{ product: p._id, variantId: v._id, sku: v.sku, onHand: input.stock || 0, lowStockThreshold: input.lowStockThreshold ?? 15 }], { session });
        } else {
          // Stock is never edited here — only via /inventory adjustments (audited movements).
          exists.sku = v.sku;
          if (input.lowStockThreshold != null) exists.lowStockThreshold = input.lowStockThreshold;
          await exists.save({ session });
        }
      }
      const changes = [before.price !== p.price && `price ₹${before.price}→₹${p.price}`, before.status !== p.status && `status ${before.status}→${p.status}`].filter(Boolean).join(', ');
      await audit(req, { action: 'updated', entity: 'product', entityId: p._id, label: p.name, detail: changes || 'Details saved' }, session);
      return p;
    });
    const [stocks, cats] = await Promise.all([stockMap([product._id]), categoryMap()]);
    ok(res, serializeProduct(product, stocks, cats, { admin: true }));
  }),
);

products.patch(
  '/:id/status',
  requirePermission('products.manage'),
  validate({ params: idParam, body: z.object({ status: z.enum(['active', 'draft', 'archived']) }) }),
  handler(async (req, res) => {
    const p = await Product.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, { status: req.body.status }, { returnDocument: 'after' });
    if (!p) throw ApiError.notFound('Product');
    await audit(req, { action: 'updated', entity: 'product', entityId: p._id, label: p.name, detail: `Status → ${p.status}` });
    ok(res, { id: p.id, status: p.status });
  }),
);

/** Soft delete: archived + hidden. Orders keep their snapshots; reviews stay for history. */
products.delete(
  '/:id',
  requirePermission('products.manage'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const p = await Product.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, { status: 'archived', deletedAt: new Date(), featured: false }, { returnDocument: 'after' });
    if (!p) throw ApiError.notFound('Product');
    await audit(req, { action: 'deleted', entity: 'product', entityId: p._id, label: p.name, detail: 'Archived (soft delete)' });
    res.status(204).end();
  }),
);

/** Recalculate rating summary from approved reviews. */
export async function recalcRating(productId, session) {
  const [agg] = await Review.aggregate([{ $match: { product: new mongoose.Types.ObjectId(String(productId)), status: 'approved' } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]).session(session || null);
  await Product.updateOne({ _id: productId }, { rating: agg ? Math.round(agg.avg * 10) / 10 : 0, reviewCount: agg?.n || 0 }, { session });
  invalidate('catalog');
}
