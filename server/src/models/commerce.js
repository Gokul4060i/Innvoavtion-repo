import mongoose from 'mongoose';
import { ORDER_STATUSES, PAYMENT_STATUSES, int } from './plugins.js';

const { Schema } = mongoose;
const ref = (model, extra = {}) => ({ type: Schema.Types.ObjectId, ref: model, ...extra });

/* ---------------- Address ---------------- */
const addressFields = {
  name: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  line1: { type: String, required: true, trim: true, maxlength: 120 },
  line2: { type: String, trim: true, maxlength: 120, default: '' },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  state: { type: String, required: true, trim: true, maxlength: 60 },
  postalCode: { type: String, required: true, match: [/^\d{6}$/, 'Enter a 6-digit PIN code'] },
  country: { type: String, default: 'India' },
};
const addressSchema = new Schema(
  { user: ref('User', { required: true }), label: { type: String, trim: true, maxlength: 30, default: 'Home' }, ...addressFields, isDefault: { type: Boolean, default: false } },
  { timestamps: true },
);
addressSchema.index({ user: 1, isDefault: -1, createdAt: -1 });
export const Address = mongoose.model('Address', addressSchema);

/* ---------------- Cart & wishlist ---------------- */
const cartSchema = new Schema(
  {
    user: ref('User', { required: true }),
    items: [
      new Schema(
        { product: ref('Product', { required: true }), variantId: { type: Schema.Types.ObjectId, required: true }, quantity: { ...int, min: 1, max: 20, required: true } },
        { _id: false, timestamps: { createdAt: 'addedAt', updatedAt: false } },
      ),
    ],
    couponCode: { type: String, uppercase: true, trim: true, default: null },
  },
  { timestamps: true },
);
cartSchema.index({ user: 1 }, { unique: true });
export const Cart = mongoose.model('Cart', cartSchema);

const wishlistSchema = new Schema({ user: ref('User', { required: true }), products: [ref('Product')] }, { timestamps: true });
wishlistSchema.index({ user: 1 }, { unique: true });
export const Wishlist = mongoose.model('Wishlist', wishlistSchema);

/* ---------------- Coupon ---------------- */
const couponSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true, minlength: 3, maxlength: 20, match: /^[A-Z0-9_-]+$/ },
    description: { type: String, required: true, maxlength: 120 },
    type: { type: String, enum: ['percent', 'fixed', 'free_shipping'], required: true },
    value: { ...int, min: 0, default: 0 },
    minOrder: { ...int, min: 0, default: 0 },
    usageLimit: { ...int, min: 1, default: null },
    perCustomerLimit: { ...int, min: 1, default: 1 },
    used: { ...int, min: 0, default: 0 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
couponSchema.index({ code: 1 }, { unique: true });
couponSchema.pre('validate', function check() {
  if (this.type === 'percent' && (this.value < 1 || this.value > 90)) this.invalidate('value', 'Percent must be between 1 and 90');
  if (this.type === 'fixed' && this.value < 1) this.invalidate('value', 'Enter an amount');
  if (this.endsAt && this.startsAt && this.endsAt < this.startsAt) this.invalidate('endsAt', 'End date must be after the start date');
});
export const Coupon = mongoose.model('Coupon', couponSchema);

/** Per-customer coupon counter. Incremented conditionally inside the checkout transaction so two
 *  simultaneous checkouts by the same customer can't both use a once-per-customer code. */
const couponUsageSchema = new Schema(
  {
    coupon: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    used: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);
couponUsageSchema.index({ coupon: 1, user: 1 }, { unique: true });
export const CouponUsage = mongoose.model('CouponUsage', couponUsageSchema);

/* ---------------- Order ---------------- */
const orderItemSchema = new Schema(
  {
    // Immutable snapshot taken at checkout — later catalogue edits never change past orders.
    product: ref('Product'),
    variantId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    variantLabel: String,
    sku: String,
    tone: String,
    image: String,
    unitPrice: { ...int, required: true, min: 0 },
    quantity: { ...int, required: true, min: 1 },
    lineTotal: { ...int, required: true },
    taxRate: { type: Number, default: 0 },
    hsn: { type: String, default: '' },
    returnedQuantity: { ...int, default: 0 },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    number: { type: String, required: true },
    user: ref('User', { required: true }),
    customerName: String,
    customerEmail: String,
    checkoutKey: { type: String, maxlength: 64 },
    items: { type: [orderItemSchema], validate: [(v) => v.length > 0, 'Order has no items'] },
    subtotal: { ...int, required: true },
    shipping: { ...int, required: true },
    codFee: { ...int, default: 0 },
    discount: { ...int, default: 0 },
    tax: { ...int, default: 0 },
    taxLabel: { type: String, default: 'GST' },
    taxInclusive: { type: Boolean, default: true },
    chargesTaxRate: { type: Number, default: 0 }, // rate applied to shipping + COD fee
    total: { ...int, required: true, min: 0 },
    couponCode: { type: String, default: null },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending' },
    paymentMethod: { type: String, enum: ['razorpay', 'cod'], required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'pending' },
    refundedAmount: { ...int, default: 0 },
    shippingAddress: { type: new Schema(addressFields, { _id: false }), required: true },
    shippingMethod: { type: String, enum: ['standard', 'express'], default: 'standard' },
    notes: { type: String, maxlength: 300, default: '' },
    courier: String,
    trackingNumber: String,
    trackingUrl: String,
    assignedTo: ref('User', { default: null }),
    reservationExpiresAt: Date,
    cancelReason: String,
    timeline: [new Schema({ status: String, label: String, at: { type: Date, default: Date.now }, by: String }, { _id: false })],
    internalNotes: [new Schema({ author: ref('User'), authorName: String, text: { type: String, maxlength: 1000 }, at: { type: Date, default: Date.now } })],
    placedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
orderSchema.index({ number: 1 }, { unique: true });
orderSchema.index({ user: 1, placedAt: -1 });
orderSchema.index({ status: 1, placedAt: -1 });
orderSchema.index({ paymentStatus: 1, placedAt: -1 });
orderSchema.index({ assignedTo: 1, status: 1 });
orderSchema.index({ user: 1, checkoutKey: 1 }, { unique: true, partialFilterExpression: { checkoutKey: { $type: 'string' } } });
orderSchema.index({ status: 1, paymentMethod: 1, reservationExpiresAt: 1 });
orderSchema.index({ placedAt: -1, _id: -1 }); // admin list default sort + date-range reports and exports
orderSchema.index({ couponCode: 1, user: 1 }, { partialFilterExpression: { couponCode: { $type: 'string' } } }); // per-customer coupon checks
export const Order = mongoose.model('Order', orderSchema);

/* ---------------- Payment ---------------- */
const paymentSchema = new Schema(
  {
    order: ref('Order', { required: true }),
    user: ref('User', { required: true }),
    provider: { type: String, enum: ['razorpay', 'cod'], required: true },
    amount: { ...int, required: true, min: 0 }, // rupees
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'pending', 'captured', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'cancelled'], default: 'created' },
    providerOrderId: String,
    providerPaymentId: String,
    method: String,
    failureReason: String,
    capturedAt: Date,
    refunds: [new Schema({ providerRefundId: String, amount: int, status: { type: String, enum: ['pending', 'processed', 'failed'] }, reason: String, at: { type: Date, default: Date.now } })],
  },
  { timestamps: true },
);
paymentSchema.index({ order: 1 });
paymentSchema.index({ providerOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ providerPaymentId: 1 }, { sparse: true });
export const Payment = mongoose.model('Payment', paymentSchema);

/** Stores processed webhook event ids so retries are idempotent. */
const webhookEventSchema = new Schema({ provider: String, eventId: { type: String, required: true }, type: String, status: { type: String, enum: ['processing', 'processed'], default: 'processing' } }, { timestamps: true });
webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
webhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 60 });
export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);

/* ---------------- Returns ---------------- */
const returnSchema = new Schema(
  {
    number: { type: String, required: true },
    order: ref('Order', { required: true }),
    orderNumber: String,
    user: ref('User', { required: true }),
    customerName: String,
    items: [new Schema({ variantId: Schema.Types.ObjectId, name: String, variantLabel: String, sku: String, tone: String, quantity: { ...int, min: 1 }, unitPrice: int }, { _id: false })],
    reason: { type: String, required: true, maxlength: 120 },
    details: { type: String, maxlength: 500, default: '' },
    resolution: { type: String, enum: ['refund', 'replacement'], default: 'refund' },
    status: { type: String, enum: ['requested', 'approved', 'rejected', 'received', 'refunded'], default: 'requested' },
    restock: { type: Boolean, default: true },
    refundAmount: { ...int, default: 0 },
    assignee: ref('User', { default: null }),
    history: [new Schema({ status: String, by: String, at: { type: Date, default: Date.now }, note: String }, { _id: false })],
  },
  { timestamps: true },
);
returnSchema.index({ number: 1 }, { unique: true });
returnSchema.index({ user: 1, createdAt: -1 });
returnSchema.index({ status: 1, assignee: 1 });
returnSchema.index({ order: 1 });
export const ReturnRequest = mongoose.model('ReturnRequest', returnSchema);

/* ---------------- Reviews ---------------- */
const reviewSchema = new Schema(
  {
    product: ref('Product', { required: true }),
    productName: String,
    user: ref('User', { required: true }),
    customerName: String,
    rating: { ...int, required: true, min: 1, max: 5 },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    body: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    verified: { type: Boolean, default: false },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  },
  { timestamps: true },
);
reviewSchema.index({ product: 1, user: 1 }, { unique: true });
reviewSchema.index({ product: 1, status: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });
reviewSchema.index({ user: 1, createdAt: -1 });
export const Review = mongoose.model('Review', reviewSchema);

/* ---------------- Counter (order / return / ticket numbers) ---------------- */
const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mongoose.model('Counter', counterSchema);
export async function nextNumber(key, start) {
  const doc = await Counter.findOneAndUpdate({ _id: key }, [{ $set: { seq: { $add: [{ $ifNull: ['$seq', start] }, 1] } } }], { upsert: true, returnDocument: 'after', updatePipeline: true });
  return doc.seq;
}
