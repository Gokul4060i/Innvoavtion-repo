/**
 * Authentication + authorization. Identity comes only from the signed, httpOnly session cookie (website)
 * or, for the customer mobile apps, a signed bearer token with its own audience;
 * role and permissions are re-read from the database on every request, so a role change,
 * block or deactivation takes effect immediately and nothing stored in the browser is trusted.
 */
import { User, EmployeeProfile, RevokedSession } from '../models/index.js';
import { ALL_PERMISSIONS } from '../config/permissions.js';
import { SESSION_COOKIE, verifySession, clearSessionCookie, hasBearer, bearerToken, MOBILE_AUDIENCE } from '../services/tokens.js';
import { ApiError } from '../utils/http.js';

/** Build the request principal from a user document. Returns null if the account can't act. */
export async function resolveUser(user) {
  if (!user || user.status !== 'active') return null;
  let permissions = [];
  let area = null;
  let roleName = user.role === 'admin' ? 'Owner' : user.role === 'customer' ? 'Customer' : null;
  let title = null;
  if (user.role === 'admin') {
    permissions = ALL_PERMISSIONS;
    area = 'admin';
  } else if (user.role === 'employee') {
    const profile = await EmployeeProfile.findOne({ user: user._id }).populate('staffRole').lean();
    if (!profile?.staffRole) return null;
    permissions = profile.staffRole.permissions;
    area = profile.staffRole.area;
    roleName = profile.staffRole.name;
    title = profile.title;
  }
  return {
    id: String(user._id),
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    area,
    roleName,
    title,
    permissions: new Set(permissions),
  };
}

/** True if `userId` is an active admin, or an active employee whose role grants any of `perms`. */
export async function staffHolds(userId, perms) {
  const user = await User.findOne({ _id: userId, role: { $in: ['admin', 'employee'] }, status: 'active' }).lean();
  const principal = await resolveUser(user);
  return Boolean(principal && perms.some((p) => principal.permissions.has(p)));
}

export async function loadUser(req, res, next) {
  req.user = null;
  // A request that carries a bearer token is authenticated by that token ONLY; cookies are ignored,
  // so a forged Authorization header can never ride on a browser's ambient session.
  const mobile = hasBearer(req);
  req.authMethod = mobile ? 'bearer' : 'cookie';
  const token = mobile ? bearerToken(req) : req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const claims = verifySession(token, mobile ? MOBILE_AUDIENCE : undefined);
  const [user, revoked] = claims?.sub
    ? await Promise.all([User.findById(claims.sub).select('+tokenVersion').lean(), claims.sid ? RevokedSession.exists({ sid: claims.sid }) : null])
    : [null, null];
  let principal = user && !revoked && user.tokenVersion === claims.tv ? await resolveUser(user) : null;
  // Mobile tokens are only ever issued to customers; refuse anything else defensively.
  if (mobile && principal && principal.role !== 'customer') principal = null;
  if (!principal) {
    if (!mobile) clearSessionCookie(res);
    return next();
  }
  req.user = principal;
  return next();
}

export const toSessionJson = (u) =>
  u && {
    id: u.id,
    type: u.role === 'customer' ? 'customer' : 'staff',
    role: u.role,
    name: u.name,
    email: u.email,
    area: u.area,
    roleName: u.roleName,
    title: u.title,
    employeeId: u.role === 'customer' ? undefined : u.id,
    permissions: [...u.permissions],
  };

export function requireAuth(req, _res, next) {
  return req.user ? next() : next(ApiError.unauthorized());
}

export function requireCustomer(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  return req.user.role === 'customer' ? next() : next(ApiError.forbidden('This action is only available to customer accounts.'));
}

export function requireStaff(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  return req.user.role === 'customer' ? next(ApiError.forbidden()) : next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  return req.user.role === 'admin' ? next() : next(ApiError.forbidden('Only administrators can do this.'));
}

/** Passes if the user holds ANY of the listed permissions. */
export const requirePermission =
  (...perms) =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (req.user.role === 'customer') return next(ApiError.forbidden());
    return perms.some((p) => req.user.permissions.has(p)) ? next() : next(ApiError.forbidden());
  };

export const can = (req, perm) => Boolean(req.user?.permissions?.has(perm));
