import { hasBearer } from '../services/tokens.js';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import { MongoRateLimitStore } from './rateLimitStore.js';

/** Strip MongoDB operator keys ($...) and dotted keys from request input (NoSQL injection guard). */
function clean(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = clean(v, depth + 1);
  }
  return out;
}

export function sanitizeInput(req, _res, next) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) req.body = clean(req.body);
  // Express 5 exposes req.query as a getter; replace it with a sanitized copy.
  const q = clean({ ...req.query });
  Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true, enumerable: true });
  next();
}

/**
 * CSRF defence for cookie-authenticated requests: state-changing requests that carry an Origin
 * (all browsers send it on cross-site POST/PUT/PATCH/DELETE) must come from an allowed client origin.
 * Combined with SameSite cookies this blocks cross-site form/fetch attacks.
 */
export function originCheck(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Bearer-token requests (mobile apps) don't use cookies, so cross-site request forgery doesn't apply:
  // a browser can't attach an Authorization header cross-site without a CORS preflight, which we refuse.
  if (hasBearer(req)) return next();
  const origin = req.get('origin');
  if (origin && !env.CLIENT_ORIGINS.includes(origin.replace(/\/$/, ''))) {
    return next(ApiError.forbidden('Request origin not allowed.'));
  }
  if (!origin && req.get('sec-fetch-site') === 'cross-site') return next(ApiError.forbidden('Cross-site request blocked.'));
  return next();
}

/** Each limiter has a name so a shared (MongoDB) store keeps its counters separate. */
export const limiter = ({ name, ...opts }) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !env.RATE_LIMIT_ENABLED,
    // If the shared store is unreachable, let the request through rather than take the site down.
    passOnStoreError: true,
    handler: (_req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes and try again.' } }),
    ...(env.RATE_LIMIT_STORE === 'mongo' ? { store: new MongoRateLimitStore(name) } : {}),
    ...opts,
  });

export const apiLimiter = limiter({ name: 'api', windowMs: 60 * 1000, limit: 300 });

/** Login attempts are limited per IP + email so one account can't be brute-forced from many IPs cheaply. */
const loginEmail = (req) => String(req.body?.email || '').trim().toLowerCase().slice(0, 100);
const loginByIpAndEmail = limiter({
  name: 'login-ip',
  windowMs: 15 * 60 * 1000,
  limit: () => env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true, // only failed attempts count
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${loginEmail(req)}`,
});
/** Slows a distributed guessing attack on one account (many IPs). Failed attempts only. */
const loginByEmail = limiter({
  name: 'login-acct',
  windowMs: 60 * 60 * 1000,
  limit: () => env.AUTH_RATE_LIMIT_MAX * 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `acct:${loginEmail(req)}`,
});
export const loginLimiter = [loginByIpAndEmail, loginByEmail];
/** Public forms that create records or send email (contact form). */
export const formLimiter = limiter({ name: 'form', windowMs: 60 * 60 * 1000, limit: 10 });
export const authLimiter = limiter({ name: 'auth', windowMs: 60 * 60 * 1000, limit: () => env.AUTH_RATE_LIMIT_MAX * 2 });
