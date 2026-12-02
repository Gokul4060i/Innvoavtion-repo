import { alert } from '../services/alerts.js';
import mongoose from 'mongoose';
import multer from 'multer';
import { ApiError } from '../utils/http.js';
import { env } from '../config/env.js';

export function notFound(req, _res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `No route for ${req.method} ${req.originalUrl.split('?')[0]}`));
}

/** One error format for the whole API: { error: { code, message, details? } } */
 
export function errorHandler(err, req, res, _next) {
  let e = err;
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((x) => ({ field: x.path, message: x.message }));
    e = new ApiError(400, 'VALIDATION_ERROR', details[0]?.message || 'Invalid data.', details);
  } else if (err instanceof mongoose.Error.CastError) {
    e = new ApiError(400, 'BAD_ID', `Invalid ${err.path}.`);
  } else if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'value';
    e = new ApiError(409, 'DUPLICATE', `That ${field} is already in use.`, [{ field }]);
  } else if (err instanceof multer.MulterError) {
    e = new ApiError(400, 'UPLOAD_ERROR', err.code === 'LIMIT_FILE_SIZE' ? `File is larger than ${env.MAX_UPLOAD_MB} MB.` : err.message);
  } else if (err?.type === 'entity.parse.failed') {
    e = new ApiError(400, 'BAD_JSON', 'Malformed JSON body.');
  } else if (err?.type === 'entity.too.large') {
    e = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  } else if (!(err instanceof ApiError)) {
    e = new ApiError(500, 'INTERNAL', 'Something went wrong on our side. Please try again.');
  }

  if (e.status >= 500) alert('server-error', `Server error on ${req.method} ${req.originalUrl.split('?')[0]}`, { requestId: req.id, error: err?.message }, err);
  if (e.status >= 500 && process.env.TEST_DEBUG) console.error(err);
  else req.log?.debug({ code: e.code, message: e.message }, 'request rejected');

  res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } });
}
