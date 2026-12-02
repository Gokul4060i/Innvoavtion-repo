import mongoose from 'mongoose';
import { TONES, int } from './plugins.js';

const { Schema } = mongoose;
const slug = { type: String, required: true, trim: true, lowercase: true, maxlength: 120, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ };

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug,
    description: { type: String, trim: true, maxlength: 200, default: '' },
    tone: { type: String, enum: TONES, default: 'sage' },
    sortOrder: { ...int, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
categorySchema.index({ slug: 1 }, { unique: true });
categorySchema.index({ active: 1, sortOrder: 1 });
export const Category = mongoose.model('Category', categorySchema);

/**
 * Variants are embedded (each has its own _id and unique SKU). Stock lives in the Inventory
 * collection — one document per variant — so stock changes are single-document atomic updates.
 */
const variantSchema = new Schema({
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  options: { type: Map, of: String, default: {} },
  price: { ...int, required: true, min: 1 },
  compareAtPrice: { ...int, min: 0, default: null },
  active: { type: Boolean, default: true },
});

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug,
    sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    shortDescription: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 3000, default: '' },
    status: { type: String, enum: ['active', 'draft', 'archived'], default: 'draft' },
    tone: { type: String, enum: TONES, default: 'sage' },
    featured: { type: Boolean, default: false },
    isNewArrival: { type: Boolean, default: false },
    tags: { type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }], default: [] },
    highlights: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
    // Colours the product comes in, shown as swatches on the product page (display only; not tracked per variant/stock).
    colors: {
      type: [new Schema({ name: { type: String, required: true, trim: true, maxlength: 30 }, hex: { type: String, required: true, match: /^#[0-9a-f]{6}$/ } }, { _id: false })],
      default: [],
      validate: [(v) => v.length <= 12, 'Up to 12 colours'],
    },
    specifications: [new Schema({ label: { type: String, maxlength: 40 }, value: { type: String, maxlength: 120 } }, { _id: false })],
    images: [
      new Schema({
        url: { type: String, maxlength: 500 },
        alt: { type: String, maxlength: 140 },
        kind: { type: String, enum: ['stack', 'fold', 'texture', 'lifestyle', 'photo'], default: 'photo' },
        // Colour this photo shows ('' = all colours). The product page switches to it when that colour is picked.
        color: { type: String, trim: true, maxlength: 30, default: '' },
      }),
    ],
    variants: { type: [variantSchema], validate: [(v) => v.length > 0, 'Add at least one variant'] },
    // Denormalised for sorting/filtering; recalculated on save.
    price: { ...int, default: 0 },
    compareAtPrice: { ...int, default: null },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { ...int, default: 0 },
    deletedAt: { type: Date, default: null },
    // Tax: null = use the store's default rate (Settings → Tax). HSN code is printed on invoices.
    taxRate: { type: Number, min: 0, max: 40, default: null },
    hsn: { type: String, trim: true, maxlength: 8, default: '' },
    // Search/sharing overrides; fall back to name and short description.
    seoTitle: { type: String, trim: true, maxlength: 70, default: '' },
    seoDescription: { type: String, trim: true, maxlength: 160, default: '' },
  },
  { timestamps: true },
);
productSchema.set('toJSON', {
  flattenMaps: true,
  versionKey: false,
  transform: (_d, ret) => {
    ret.id = String(ret._id);
    delete ret._id;
    ret.isNew = !!ret.isNewArrival;
    delete ret.isNewArrival;
    (ret.variants || []).forEach((v) => {
      if (v._id) {
        v.id = String(v._id);
        delete v._id;
      }
    });
    return ret;
  },
});

productSchema.pre('validate', function setDerived() {
  const active = this.variants.filter((v) => v.active !== false);
  const list = active.length ? active : this.variants;
  if (list.length) {
    const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
    this.price = cheapest.price;
    this.compareAtPrice = cheapest.compareAtPrice ?? null;
  }
  const skus = this.variants.map((v) => v.sku);
  if (new Set(skus).size !== skus.length) this.invalidate('variants', 'Variant SKUs must be unique');
});

productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ sku: 1 }, { unique: true });
productSchema.index({ 'variants.sku': 1 }, { unique: true, sparse: true });
productSchema.index({ status: 1, category: 1, price: 1 });
productSchema.index({ status: 1, featured: -1, rating: -1 });
productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ name: 'text', shortDescription: 'text', tags: 'text' });
export const Product = mongoose.model('Product', productSchema);

const inventorySchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    sku: { type: String, required: true, uppercase: true },
    onHand: { ...int, required: true, min: [0, 'Stock cannot go below zero'], default: 0 },
    lowStockThreshold: { ...int, min: 0, default: 15 },
  },
  { timestamps: true },
);
inventorySchema.index({ variantId: 1 }, { unique: true });
inventorySchema.index({ sku: 1 }, { unique: true });
inventorySchema.index({ product: 1 });
inventorySchema.index({ onHand: 1 });
export const Inventory = mongoose.model('Inventory', inventorySchema);

const stockMovementSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    sku: String,
    productName: String,
    variantLabel: String,
    type: { type: String, enum: ['sale', 'restock', 'adjustment', 'return', 'damage', 'cancellation', 'initial'], required: true },
    quantity: { ...int, required: true },
    balanceAfter: int,
    note: { type: String, maxlength: 200, default: '' },
    reference: { type: String, maxlength: 60 },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, default: 'System' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
stockMovementSchema.index({ createdAt: -1 });
stockMovementSchema.index({ variantId: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });
export const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
