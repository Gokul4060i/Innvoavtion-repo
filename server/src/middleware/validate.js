import { z } from 'zod';
import mongoose from 'mongoose';
import { ApiError } from '../utils/http.js';

/**
 * Validate req.body / req.query / req.params with Zod. Parsed (and stripped) values replace the
 * originals, so handlers only ever see known, typed fields.
 */
export const validate = (schemas) => (req, _res, next) => {
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message }));
      return next(new ApiError(400, 'VALIDATION_ERROR', details[0]?.message || 'Invalid request.', details));
    }
    Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true, enumerable: true });
  }
  return next();
};

/* Reusable field schemas */
export const objectId = z.string().refine((v) => mongoose.isValidObjectId(v) && /^[a-f\d]{24}$/i.test(v), 'Invalid id');
export const idParam = z.object({ id: objectId });
export const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address');
export const phone = z.string().trim().regex(/^(\+?\d[\d\s-]{8,14}\d)?$/, 'Enter a valid phone number');
export const text = (max, min = 0) => z.string().trim().min(min).max(max);
export const requiredText = (label, max = 120) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
export const money = z.coerce.number().int('Use whole rupees').min(0).max(10_000_000);
export const paginationQuery = { page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional() };
export const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');
