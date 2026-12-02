import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Inventory, Product, StockMovement } from '../../models/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate, objectId, paginationQuery } from '../../middleware/validate.js';
import { changeStock, variantLabel } from '../../services/catalog.js';
import { withTransaction } from '../../config/db.js';
import { audit } from '../../services/audit.js';
import { ApiError, handler, ok, paging, pageMeta, escapeRegex } from '../../utils/http.js';

const r = Router();

/** GET /inventory — one row per SKU with level (ok | low | out). */
r.get(
  '/',
  requirePermission('inventory.view'),
  validate({
    query: z.object({
      q: z.string().trim().max(100).optional(),
      level: z.enum(['ok', 'low', 'out']).optional(),
      categoryId: objectId.optional(),
      sort: z.enum(['stock', '-stock', 'sku', '-sku', 'product', '-product']).optional(),
      ...paginationQuery,
    }),
  }),
  handler(async (req, res) => {
    const q = req.query;
    const pg = paging(q, { defaultLimit: 25, maxLimit: 100 });
    const productMatch = { 'p.deletedAt': null };
    if (q.categoryId) productMatch['p.category'] = new mongoose.Types.ObjectId(q.categoryId);
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      productMatch.$or = [{ sku: rx }, { 'p.name': rx }];
    }
    const levelMatch =
      q.level === 'out' ? { onHand: 0 } : q.level === 'low' ? { onHand: { $gt: 0 }, $expr: { $lte: ['$onHand', '$lowStockThreshold'] } } : q.level === 'ok' ? { $expr: { $gt: ['$onHand', '$lowStockThreshold'] } } : {};
    const dir = q.sort?.startsWith('-') ? -1 : 1;
    const key = { stock: 'onHand', sku: 'sku', product: 'p.name' }[(q.sort || 'stock').replace('-', '')];
    const sort = { [key]: dir, _id: 1 };
    const [result] = await Inventory.aggregate([
      { $match: levelMatch },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'p' } },
      { $unwind: '$p' },
      { $match: productMatch },
      { $sort: sort },
      { $facet: { items: [{ $skip: pg.skip }, { $limit: pg.limit }], total: [{ $count: 'n' }], summary: [{ $group: { _id: null, units: { $sum: '$onHand' }, out: { $sum: { $cond: [{ $eq: ['$onHand', 0] }, 1, 0] } }, low: { $sum: { $cond: [{ $and: [{ $gt: ['$onHand', 0] }, { $lte: ['$onHand', '$lowStockThreshold'] }] }, 1, 0] } } } }] } },
    ]);
    const items = result.items.map((i) => {
      const v = i.p.variants.find((x) => String(x._id) === String(i.variantId));
      return {
        id: String(i.variantId),
        productId: String(i.product),
        productName: i.p.name,
        productStatus: i.p.status,
        categoryId: String(i.p.category),
        tone: i.p.tone,
        variantLabel: v ? variantLabel(v) : '',
        sku: i.sku,
        stock: i.onHand,
        lowStockThreshold: i.lowStockThreshold,
        price: v?.price,
        level: i.onHand === 0 ? 'out' : i.onHand <= i.lowStockThreshold ? 'low' : 'ok',
      };
    });
    ok(res, items, { ...pageMeta(pg, result.total[0]?.n || 0), summary: result.summary[0] ? { units: result.summary[0].units, out: result.summary[0].out, low: result.summary[0].low } : { units: 0, out: 0, low: 0 } });
  }),
);

/** POST /inventory/:variantId/adjust — audited, atomic, never below zero. */
r.post(
  '/:variantId/adjust',
  requirePermission('inventory.update'),
  validate({
    params: z.object({ variantId: objectId }),
    body: z.object({
      type: z.enum(['restock', 'adjustment', 'damage', 'return']),
      quantity: z.coerce.number().int('Whole numbers only').min(-100000).max(100000).refine((n) => n !== 0, 'Quantity cannot be zero'),
      note: z.string().trim().min(3, 'Add a short reason for the audit trail').max(200),
    }),
  }),
  handler(async (req, res) => {
    const { type, quantity, note } = req.body;
    const delta = type === 'restock' || type === 'return' ? Math.abs(quantity) : type === 'damage' ? -Math.abs(quantity) : quantity;
    const inv = await withTransaction(async (session) => {
      const product = await Product.findOne({ 'variants._id': req.params.variantId }, null, { session }).lean();
      if (!product) throw ApiError.notFound('SKU');
      const updated = await changeStock({ variantId: req.params.variantId, delta, type, note, actor: req.user, session, product });
      await audit(req, { action: 'adjusted', entity: 'inventory', entityId: updated.variantId, label: updated.sku, detail: `Stock ${delta > 0 ? '+' : ''}${delta} (${type}) — ${note}` }, session);
      return updated;
    });
    ok(res, { variantId: String(inv.variantId), sku: inv.sku, stock: inv.onHand });
  }),
);

r.patch(
  '/:variantId/threshold',
  requirePermission('inventory.update'),
  validate({ params: z.object({ variantId: objectId }), body: z.object({ lowStockThreshold: z.coerce.number().int().min(0).max(100000) }) }),
  handler(async (req, res) => {
    const inv = await Inventory.findOneAndUpdate({ variantId: req.params.variantId }, { lowStockThreshold: req.body.lowStockThreshold }, { returnDocument: 'after' });
    if (!inv) throw ApiError.notFound('SKU');
    await audit(req, { action: 'updated', entity: 'inventory', entityId: inv.variantId, label: inv.sku, detail: `Low-stock threshold → ${inv.lowStockThreshold}` });
    ok(res, { variantId: String(inv.variantId), lowStockThreshold: inv.lowStockThreshold });
  }),
);

r.get(
  '/movements',
  requirePermission('inventory.view'),
  validate({ query: z.object({ q: z.string().trim().max(100).optional(), type: z.enum(['sale', 'restock', 'adjustment', 'return', 'damage', 'cancellation', 'initial']).optional(), variantId: objectId.optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const q = req.query;
    const filter = {};
    if (q.type) filter.type = q.type;
    if (q.variantId) filter.variantId = q.variantId;
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      filter.$or = [{ sku: rx }, { productName: rx }, { note: rx }, { actorName: rx }, { reference: rx }];
    }
    const pg = paging(q, { defaultLimit: 25 });
    const [items, total] = await Promise.all([StockMovement.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(), StockMovement.countDocuments(filter)]);
    ok(
      res,
      items.map((m) => ({ id: String(m._id), productId: String(m.product), productName: m.productName, variantId: String(m.variantId), variantLabel: m.variantLabel, sku: m.sku, type: m.type, quantity: m.quantity, balanceAfter: m.balanceAfter, note: m.note, reference: m.reference, actor: m.actorName, at: m.createdAt })),
      pageMeta(pg, total),
    );
  }),
);

export default r;
