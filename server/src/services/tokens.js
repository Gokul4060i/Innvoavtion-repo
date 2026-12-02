import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const SESSION_COOKIE = 'bn_session';
const ISSUER = 'brightnest-api';
const AUDIENCE = 'brightnest-web';
/** Bearer tokens for the mobile apps use their own audience, so they can't be replayed as a web cookie (or vice versa). */
export const MOBILE_AUDIENCE = 'brightnest-mobile';
/** Mobile apps identify themselves with this request header to receive a bearer token instead of a cookie. */
export const CLIENT_HEADER = 'x-brightnest-client';

/** JWT carries only the user id and token version — never role or permissions. */
export function signSession(user, { audience = AUDIENCE, days = env.JWT_EXPIRES_IN_DAYS } = {}) {
  // sid identifies this sign-in so that signing out can revoke just this device's session.
  return jwt.sign({ tv: user.tokenVersion ?? 0, sid: crypto.randomBytes(12).toString('base64url') }, env.JWT_SECRET, {
    subject: String(user._id),
    expiresIn: `${days}d`,
    issuer: ISSUER,
    audience,
    algorithm: 'HS256',
  });
}

export function verifySession(token, audience = AUDIENCE) {
  if (!token) return null;
  try {
    return jwt.verify(token, env.JWT_SECRET, { issuer: ISSUER, audience, algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

/** Bearer token from "Authorization: Bearer <token>", or null. */
export function bearerToken(req) {
  const m = /^Bearer\s+([A-Za-z0-9._-]{20,2048})$/.exec(req.get?.('authorization') || req.headers?.authorization || '');
  return m ? m[1] : null;
}
export const hasBearer = (req) => /^Bearer\s/i.test(req.get?.('authorization') || req.headers?.authorization || '');

export const signMobileToken = (user) => signSession(user, { audience: MOBILE_AUDIENCE, days: env.MOBILE_SESSION_DAYS });

/** Claims of whichever credential this request carries: a bearer token (mobile) or the session cookie (web). */
export function requestClaims(req) {
  if (hasBearer(req)) return verifySession(bearerToken(req), MOBILE_AUDIENCE);
  return verifySession(req.cookies?.[SESSION_COOKIE]);
}

export const cookieOptions = () => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAMESITE,
  domain: env.COOKIE_DOMAIN || undefined,
  path: '/',
  maxAge: env.JWT_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
});

export function setSessionCookie(res, user) {
  res.cookie(SESSION_COOKIE, signSession(user), cookieOptions());
}

export function clearSessionCookie(res) {
  const { maxAge, ...opts } = cookieOptions(); // eslint-disable-line no-unused-vars
  res.clearCookie(SESSION_COOKIE, opts);
}

/** Random single-use token; only its SHA-256 hash is stored. */
export function createResetToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}
export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
