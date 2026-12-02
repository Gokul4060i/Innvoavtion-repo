import mongoose from 'mongoose';
import { TONES, int } from './plugins.js';

const { Schema } = mongoose;

/* ---------------- Notifications (in-app) ---------------- */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, maxlength: 40 },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, maxlength: 400, default: '' },
    link: { type: String, maxlength: 200, default: '' },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 });
export const Notification = mongoose.model('Notification', notificationSchema);

/* ---------------- Homepage content (singleton) ---------------- */
const bannerSchema = new Schema({
  title: { type: String, required: true, maxlength: 60 },
  text: { type: String, maxlength: 140, default: '' },
  ctaLabel: { type: String, required: true, maxlength: 30 },
  href: { type: String, required: true, maxlength: 200, match: /^\// },
  tone: { type: String, enum: TONES, default: 'sage' },
  active: { type: Boolean, default: true },
});
const roomSchema = new Schema({
  title: { type: String, required: true, maxlength: 40 },
  description: { type: String, maxlength: 120, default: '' },
  imageUrl: { type: String, maxlength: 200, default: '', match: /^(\/uploads\/.*)?$/ }, // empty: the storefront shows an illustration
  imageAlt: { type: String, maxlength: 140, default: '' },
  href: { type: String, required: true, maxlength: 200, match: /^\// },
  active: { type: Boolean, default: true },
});
const homepageSchema = new Schema(
  {
    key: { type: String, default: 'home' },
    announcement: { enabled: { type: Boolean, default: true }, text: { type: String, maxlength: 120, default: '' } },
    hero: {
      eyebrow: { type: String, maxlength: 40, default: '' },
      title: { type: String, maxlength: 90, default: '' },
      subtitle: { type: String, maxlength: 200, default: '' },
      ctaLabel: { type: String, maxlength: 30, default: 'Shop now' },
      ctaHref: { type: String, maxlength: 200, default: '/shop', match: /^\// },
      secondaryLabel: { type: String, maxlength: 30, default: '' },
      secondaryHref: { type: String, maxlength: 200, default: '', match: /^(\/.*)?$/ },
      // Front card, then the two back cards. An empty URL means the storefront shows its illustration.
      imageUrl: { type: String, maxlength: 200, default: '', match: /^(\/uploads\/.*)?$/ },
      imageAlt: { type: String, maxlength: 140, default: '' },
      imageLeftUrl: { type: String, maxlength: 200, default: '', match: /^(\/uploads\/.*)?$/ },
      imageLeftAlt: { type: String, maxlength: 140, default: '' },
      imageRightUrl: { type: String, maxlength: 200, default: '', match: /^(\/uploads\/.*)?$/ },
      imageRightAlt: { type: String, maxlength: 140, default: '' },
    },
    banners: [bannerSchema],
    rooms: [roomSchema], // "Shop by room", in display order. Empty: the storefront lists categories instead.
    benefits: [new Schema({ icon: String, title: { type: String, maxlength: 40 }, text: { type: String, maxlength: 80 } }, { _id: false })],
    testimonials: [new Schema({ name: String, city: String, text: { type: String, maxlength: 300 }, rating: { ...int, min: 1, max: 5 } })],
  },
  { timestamps: true },
);
homepageSchema.index({ key: 1 }, { unique: true });
export const HomepageContent = mongoose.model('HomepageContent', homepageSchema);

/* ---------------- Business settings (singleton) ---------------- */
const settingsSchema = new Schema(
  {
    key: { type: String, default: 'business' },
    business: {
      storeName: { type: String, maxlength: 60, default: 'Brightnest' },
      legalName: { type: String, maxlength: 120, default: '' },
      gstin: { type: String, maxlength: 15, default: '' },
      email: { type: String, maxlength: 254, default: '' },
      phone: { type: String, maxlength: 20, default: '' },
      address: { type: String, maxlength: 200, default: '' },
      state: { type: String, maxlength: 60, default: '' }, // place of supply: decides CGST+SGST vs IGST
      // Shown on Contact/Terms (Consumer Protection (E-Commerce) Rules, 2020: grievance officer details).
      grievanceName: { type: String, maxlength: 80, default: '' },
      grievanceEmail: { type: String, maxlength: 254, default: '' },
      lowStockThreshold: { ...int, min: 0, default: 15 },
    },
    shipping: {
      freeShippingThreshold: { ...int, min: 0, default: 999 },
      flatRate: { ...int, min: 0, default: 79 },
      expressRate: { ...int, min: 0, default: 149 },
      processingDays: { ...int, min: 0, max: 14, default: 2 },
      zones: [new Schema({ name: String, etaDays: String, enabled: { type: Boolean, default: true } })],
      // Couriers offered at dispatch. trackingUrl is an https:// link; {tracking} is replaced by the
      // tracking number. Leave it empty and customers see the number with a copy button instead.
      couriers: {
        type: [new Schema({ name: { type: String, maxlength: 40 }, trackingUrl: { type: String, maxlength: 300, default: '' } }, { _id: false })],
        default: () => [
          { name: 'Delhivery', trackingUrl: '' },
          { name: 'Blue Dart', trackingUrl: '' },
          { name: 'DTDC', trackingUrl: '' },
          { name: 'India Post', trackingUrl: '' },
          { name: 'Ekart', trackingUrl: '' },
          { name: 'Shiprocket', trackingUrl: '' },
        ],
      },
    },
    payment: {
      onlineEnabled: { type: Boolean, default: true },
      codEnabled: { type: Boolean, default: true },
      codFee: { ...int, min: 0, default: 30 },
      codMaxOrder: { ...int, min: 0, default: 3000 },
      // Online methods listed at checkout (all handled by Razorpay Checkout).
      onlineMethods: { type: [{ type: String, enum: ['upi', 'card', 'netbanking', 'wallet'] }], default: ['upi', 'card', 'netbanking', 'wallet'] },
    },
    // Sign-in options. The Google OAuth *client id* is a public identifier (no secret), so the owner may
    // set it here instead of in the server environment.
    auth: {
      googleClientId: { type: String, trim: true, maxlength: 120, default: '' },
    },
    tax: {
      enabled: { type: Boolean, default: true },
      label: { type: String, maxlength: 20, default: 'GST' },
      pricesIncludeTax: { type: Boolean, default: true }, // Indian retail prices are normally tax-inclusive
      defaultRate: { type: Number, min: 0, max: 40, default: 18 },
      shippingRate: { type: Number, min: 0, max: 40, default: 18 }, // applied to shipping and COD fee
    },
    returns: {
      windowDays: { ...int, min: 0, max: 90, default: 30 },
      customerCancelStatuses: { type: [String], default: ['pending', 'processing'] },
    },
  },
  { timestamps: true },
);
settingsSchema.index({ key: 1 }, { unique: true });
export const BusinessSettings = mongoose.model('BusinessSettings', settingsSchema);

/* ---------------- Audit log (append-only) ---------------- */
const auditSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, default: 'System' },
    actorRole: String,
    action: { type: String, required: true, maxlength: 40 },
    entity: { type: String, required: true, maxlength: 40 },
    entityId: String,
    entityLabel: { type: String, maxlength: 140 },
    detail: { type: String, maxlength: 400 },
    ip: String,
    userAgent: { type: String, maxlength: 200 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ createdAt: -1 });
auditSchema.index({ actor: 1, createdAt: -1 });
auditSchema.index({ entity: 1, createdAt: -1 });
const immutable = function blockMutation() {
  throw new Error('Audit log entries are immutable');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'].forEach((op) => auditSchema.pre(op, immutable));
export const AuditLog = mongoose.model('AuditLog', auditSchema);

/** Sessions ended with "Sign out": their token is refused until it would have expired anyway. */
const revokedSessionSchema = new Schema({ sid: { type: String, required: true }, expiresAt: { type: Date, required: true } });
revokedSessionSchema.index({ sid: 1 }, { unique: true });
revokedSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RevokedSession = mongoose.model('RevokedSession', revokedSessionSchema);
