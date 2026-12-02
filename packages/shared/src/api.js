/**
 * API conventions shared by every client:
 * - responses are { data, meta? }; lists become { items, ...meta }
 * - errors are { error: { code, message, details } }
 * createBaseQuery() takes RTK's fetchBaseQuery from the app, so this package has no dependencies.
 */
export const TAGS = [
  'Product', 'Category', 'Order', 'Customer', 'Review', 'Employee', 'Role', 'Inventory', 'Movement', 'Coupon',
  'Content', 'Settings', 'Audit', 'Task', 'Return', 'Ticket', 'Activity', 'Address', 'Cart', 'Wishlist', 'Profile', 'Notification', 'Report',
];

/** Header the mobile apps send so the API issues a bearer token instead of a cookie. */
export const CLIENT_HEADER = 'X-Brightnest-Client';

export function unwrapBody(body) {
  if (body && typeof body === 'object' && 'data' in body) return body.meta ? { items: body.data, ...body.meta } : body.data;
  return body ?? null;
}

/**
 * Base query for RTK Query.
 *   web:    createBaseQuery({ fetchBaseQuery, baseUrl, credentials: 'include' })
 *   mobile: createBaseQuery({ fetchBaseQuery, baseUrl, getToken, client: 'mobile' })
 * onUnauthorized runs when a signed-in user's session is rejected (expired or revoked server-side).
 */
export function createBaseQuery({ fetchBaseQuery, baseUrl, credentials, getToken, client, isSignedIn, onUnauthorized }) {
  const raw = fetchBaseQuery({
    baseUrl,
    ...(credentials && { credentials }),
    prepareHeaders: async (headers, apiCtx) => {
      headers.set('Accept', 'application/json');
      if (client) headers.set(CLIENT_HEADER, client);
      const token = getToken ? await getToken(apiCtx) : null;
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    },
  });
  return async (args, api, extra) => {
    const res = await raw(args, api, extra);
    if (res.error) {
      if (res.error.status === 401 && onUnauthorized && (!isSignedIn || isSignedIn(api.getState()))) onUnauthorized(api);
      return res;
    }
    return { ...res, data: unwrapBody(res.data) };
  };
}

/** Readable message from an RTK Query / fetch error. */
export const errorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  if (!err) return fallback;
  if (err.status === 'FETCH_ERROR') return "Can't reach the server. Check your connection and try again.";
  return err.data?.error?.message || err.message || err.error || (typeof err === 'string' ? err : fallback);
};

/** Field errors keyed by field name (strips the body./query. prefix) for form libraries. */
export const fieldErrors = (err) =>
  Object.fromEntries((err?.data?.error?.details || err?.details || []).filter((d) => d.field).map((d) => [d.field.replace(/^(body|query|params)\./, ''), d.message]));

/** Build a query string from an object, skipping empty values. */
export const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

/** Absolute URL for an upload path (/uploads/x.webp) when the API lives on another origin (always, for apps). */
export function assetUrl(path, apiBaseUrl) {
  if (!path || /^(https?:|data:|blob:)/.test(path)) return path;
  const base = /^https?:\/\//.test(apiBaseUrl || '') ? new URL(apiBaseUrl).origin : '';
  return `${base}${path}`;
}
