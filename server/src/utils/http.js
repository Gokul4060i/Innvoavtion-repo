/** Error type, async wrapper, response and pagination helpers shared by every module. */

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(message, details) { return new ApiError(400, 'BAD_REQUEST', message, details); }
  static unauthorized(message = 'Please sign in to continue.') { return new ApiError(401, 'UNAUTHENTICATED', message); }
  static forbidden(message = "You don't have permission to do that.") { return new ApiError(403, 'FORBIDDEN', message); }
  static notFound(what = 'Resource') { return new ApiError(404, 'NOT_FOUND', `${what} not found.`); }
  static conflict(message, code = 'CONFLICT') { return new ApiError(409, code, message); }
  static unprocessable(message, code = 'UNPROCESSABLE') { return new ApiError(422, code, message); }
}

/** Express 5 forwards rejected promises already; this keeps handlers explicit and typed. */
export const handler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const ok = (res, data, meta, status = 200) => res.status(status).json(meta ? { data, meta } : { data });
export const created = (res, data) => ok(res, data, undefined, 201);

/** Parse ?page & ?limit into skip/limit with sane bounds. */
export function paging(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export const pageMeta = ({ page, limit }, total) => ({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });

/** Escape user text before using it in a RegExp (prevents ReDoS / regex injection). */
export const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);

export const parseSort = (value, allowed, fallback) => {
  if (!value) return fallback;
  const desc = value.startsWith('-');
  const key = desc ? value.slice(1) : value;
  return allowed.includes(key) ? { [key]: desc ? -1 : 1 } : fallback;
};
