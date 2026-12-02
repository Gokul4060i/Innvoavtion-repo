import mongoose from 'mongoose';

/** Every model serialises with `id` (string) instead of `_id`, and without `__v`. */
mongoose.plugin((schema) => {
  const transform = (_doc, ret) => {
    if (ret._id !== undefined) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    return ret;
  };
  // Respect schemas that define their own transform (User hides secrets, Product maps fields).
  if (!schema.get('toJSON')?.transform) schema.set('toJSON', { virtuals: false, versionKey: false, flattenMaps: true, transform });
  schema.set('toObject', { versionKey: false });
});

// Fail loudly on unknown query fields instead of silently matching everything.
mongoose.set('strictQuery', true);

export const TONES = ['sage', 'sand', 'slate', 'clay'];
export const ORDER_STATUSES = ['pending', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'cancelled'];
export const int = { type: Number, validate: { validator: (v) => v == null || Number.isInteger(v), message: '{PATH} must be a whole number' } };
