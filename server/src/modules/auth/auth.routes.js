import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { User, RevokedSession } from '../../models/index.js';
import { env } from '../../config/env.js';
import { validate, email, password, phone, requiredText } from '../../middleware/validate.js';
import { resolveUser, requireAuth, toSessionJson } from '../../middleware/auth.js';
import { loginLimiter, authLimiter } from '../../middleware/security.js';
import { setSessionCookie, clearSessionCookie, createResetToken, hashToken, requestClaims, signMobileToken, hasBearer, CLIENT_HEADER } from '../../services/tokens.js';
import { sendEmail } from '../../services/email.js';
import { audit } from '../../services/audit.js';
import { mergeGuestCart } from '../cart/cart.service.js';
import { verifyGoogleIdToken, isAuthoritativeEmail, googleConfigured } from '../../services/google.js';
import { logger } from '../../config/logger.js';
import { ApiError, handler, ok } from '../../utils/http.js';

const r = Router();

// A real bcrypt hash used to equalise timing when the email doesn't exist (prevents account enumeration).
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 10);

const guestCart = z
  .array(z.object({ productId: z.string().max(24), variantId: z.string().max(24), quantity: z.coerce.number().int().min(1).max(20) }))
  .max(50)
  .optional();

/** The customer mobile apps send "X-Brightnest-Client: mobile" and get a bearer token instead of a cookie. */
const wantsMobileToken = (req) => String(req.get(CLIENT_HEADER) || '').toLowerCase() === 'mobile' || hasBearer(req);

/** Staff accounts must use the website: their powers are too broad for a token kept on a phone. */
function assertMobileAllowed(req, user) {
  if (wantsMobileToken(req) && user.role !== 'customer') {
    throw new ApiError(403, 'STAFF_USE_WEBSITE', 'Staff accounts sign in on the website, not in the shopping app.');
  }
}

async function sessionResponse(req, res, userDoc, status = 200) {
  req.user = await resolveUser(userDoc);
  if (wantsMobileToken(req)) {
    assertMobileAllowed(req, userDoc);
    const token = signMobileToken(userDoc);
    return res.status(status).json({ data: { user: toSessionJson(req.user), token, expiresInDays: env.MOBILE_SESSION_DAYS } });
  }
  setSessionCookie(res, userDoc);
  return res.status(status).json({ data: { user: toSessionJson(req.user) } });
}

/** POST /auth/register — customers only. Role is never taken from the request. */
r.post(
  '/register',
  authLimiter,
  validate({
    body: z.object({
      name: requiredText('Name', 80),
      email,
      phone: phone.optional().default(''),
      password,
      marketingOptIn: z.boolean().optional().default(false),
      cart: guestCart,
    }),
  }),
  handler(async (req, res) => {
    const { name, email: mail, phone: tel, password: pw, marketingOptIn, cart } = req.body;
    if (await User.exists({ email: mail })) throw ApiError.conflict('An account with this email already exists. Try signing in.', 'EMAIL_TAKEN');
    const user = await User.create({ name, email: mail, phone: tel, marketingOptIn, role: 'customer', passwordHash: await bcrypt.hash(pw, env.BCRYPT_ROUNDS), lastLoginAt: new Date() });
    if (cart?.length) await mergeGuestCart(user._id, cart);
    return sessionResponse(req, res, user, 201);
  }),
);

/** POST /auth/login — same generic error for unknown email and wrong password. */
r.post(
  '/login',
  loginLimiter,
  validate({ body: z.object({ email, password: z.string().min(1, 'Password is required').max(128), cart: guestCart }) }),
  handler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email }).select('+passwordHash +tokenVersion');
    const valid = await bcrypt.compare(req.body.password, user?.passwordHash || DUMMY_HASH);
    if (!user || !user.passwordHash || !valid) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    if (user.status === 'blocked') throw new ApiError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Please contact support.');
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_INACTIVE', 'This account is not active.');
    assertMobileAllowed(req, user);
    user.lastLoginAt = new Date();
    await user.save();
    if (user.role === 'customer' && req.body.cart?.length) await mergeGuestCart(user._id, req.body.cart);
    if (user.role !== 'customer') await audit({ ...req, user: { id: user._id, name: user.name, role: user.role } }, { action: 'signed_in', entity: 'session', entityId: user._id, label: user.email });
    return sessionResponse(req, res, user);
  }),
);

/**
 * POST /auth/google — sign in (or sign up) with a Google ID token. Customers only.
 *  1. The token is verified by Google's public keys and must be issued to one of our client ids.
 *  2. A returning Google user is found by Google's stable id (`sub`), never by email alone.
 *  3. A new Google user whose email already has an account is linked to it only when Google is
 *     authoritative for that email (gmail.com / Workspace). Otherwise they must use their password.
 *  4. Otherwise a new customer account is created (no password; one can be set via "forgot password").
 */
r.post(
  '/google',
  authLimiter,
  validate({ body: z.object({ credential: z.string().min(20).max(4096), cart: guestCart }) }),
  handler(async (req, res) => {
    if (!(await googleConfigured())) throw new ApiError(404, 'GOOGLE_DISABLED', 'Google sign-in is not available.');
    let p;
    try {
      p = await verifyGoogleIdToken(req.body.credential);
    } catch (err) {
      logger.warn({ err: err.message }, 'google id token rejected');
      throw new ApiError(401, 'INVALID_GOOGLE_TOKEN', 'Google sign-in failed. Please try again.');
    }
    if (!p?.sub || !p.email) throw new ApiError(401, 'INVALID_GOOGLE_TOKEN', 'Google sign-in failed. Please try again.');
    if (!p.email_verified) throw new ApiError(403, 'GOOGLE_EMAIL_UNVERIFIED', 'Your Google account email is not verified. Verify it with Google, or register with email and password.');
    const email = String(p.email).trim().toLowerCase();
    const authoritative = isAuthoritativeEmail(p);
    const select = '+googleId +googleEmailAuthoritative +tokenVersion';

    let user = await User.findOne({ googleId: p.sub }).select(select);
    let created = false;
    if (!user) {
      const existing = await User.findOne({ email }).select(select);
      if (existing) {
        if (existing.role !== 'customer') throw new ApiError(403, 'STAFF_USE_PASSWORD', 'Staff accounts sign in with email and password.');
        if (existing.googleId) throw new ApiError(409, 'GOOGLE_ACCOUNT_MISMATCH', 'This email is linked to a different Google account. Sign in with that Google account or your password.');
        if (!authoritative) throw new ApiError(409, 'GOOGLE_LINK_REQUIRES_PASSWORD', 'An account with this email already exists. Sign in with your email and password.');
        existing.googleId = p.sub;
        existing.googleEmailAuthoritative = true;
        user = existing;
      } else {
        const name = String(p.name || email.split('@')[0]).trim().slice(0, 80) || 'Customer';
        user = new User({ name, email, role: 'customer', googleId: p.sub, googleEmailAuthoritative: authoritative });
        created = true;
      }
    }
    if (user.role !== 'customer') throw new ApiError(403, 'STAFF_USE_PASSWORD', 'Staff accounts sign in with email and password.');
    if (user.status === 'blocked') throw new ApiError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Please contact support.');
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_INACTIVE', 'This account is not active.');
    user.lastLoginAt = new Date();
    await user.save();
    if (req.body.cart?.length) await mergeGuestCart(user._id, req.body.cart);
    return sessionResponse(req, res, user, created ? 201 : 200);
  }),
);

/** Ends this device's session: the token is revoked server-side, not just removed from the browser or phone. */
r.post(
  '/logout',
  handler(async (req, res) => {
    const claims = requestClaims(req); // bearer token (mobile) or session cookie (web)
    if (claims?.sid) {
      await RevokedSession.updateOne({ sid: claims.sid }, { $setOnInsert: { sid: claims.sid, expiresAt: new Date(claims.exp * 1000) } }, { upsert: true });
    }
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

/** Revoke every session for this account (bumps tokenVersion). */
r.post(
  '/logout-all',
  requireAuth,
  handler(async (req, res) => {
    await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } });
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

r.get('/me', (req, res) => ok(res, { user: toSessionJson(req.user) }));

/** Always responds 202 so the endpoint can't be used to discover which emails have accounts. */
r.post(
  '/forgot-password',
  authLimiter,
  validate({ body: z.object({ email }) }),
  handler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email, status: { $in: ['active', 'invited'] } });
    if (user) {
      const { token, tokenHash } = createResetToken();
      user.passwordReset = { tokenHash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) };
      await user.save();
      sendEmail(user.email, 'passwordReset', { name: user.name, token });
    }
    res.status(202).json({ data: { message: 'If an account exists for that email, a reset link is on its way.' } });
  }),
);

r.post(
  '/reset-password',
  authLimiter,
  validate({ body: z.object({ token: z.string().min(20).max(200), password }) }),
  handler(async (req, res) => {
    const user = await User.findOne({ 'passwordReset.tokenHash': hashToken(req.body.token) }).select('+passwordReset.tokenHash +passwordReset.expiresAt +tokenVersion +googleId +googleEmailAuthoritative');
    if (!user || !user.passwordReset?.expiresAt || user.passwordReset.expiresAt < new Date()) {
      throw new ApiError(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired. Request a new one.');
    }
    if (user.status === 'blocked') throw new ApiError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked.');
    assertMobileAllowed(req, user);
    user.passwordHash = await bcrypt.hash(req.body.password, env.BCRYPT_ROUNDS);
    user.passwordReset = { tokenHash: undefined, expiresAt: undefined };
    user.tokenVersion += 1; // sign out everywhere else
    // Whoever proves control of the mailbox owns the account. A Google link made with an address
    // Google isn't authoritative for could belong to someone else, so it is removed.
    if (user.googleId && !user.googleEmailAuthoritative) user.googleId = undefined;
    if (user.status === 'invited') user.status = 'active';
    await user.save();
    return sessionResponse(req, res, user);
  }),
);

r.post(
  '/change-password',
  requireAuth,
  validate({ body: z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }) }),
  handler(async (req, res) => {
    const user = await User.findById(req.user.id).select('+passwordHash +tokenVersion');
    if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash || DUMMY_HASH))) {
      throw new ApiError(400, 'INVALID_CREDENTIALS', 'Your current password is incorrect.', [{ field: 'body.currentPassword', message: 'Incorrect password' }]);
    }
    user.passwordHash = await bcrypt.hash(req.body.newPassword, env.BCRYPT_ROUNDS);
    user.tokenVersion += 1;
    await user.save();
    return sessionResponse(req, res, user);
  }),
);

export default r;
