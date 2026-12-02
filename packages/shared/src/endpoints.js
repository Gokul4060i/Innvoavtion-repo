/**
 * Storefront endpoint definitions for RTK Query, shared by the website and the mobile app.
 * Each export is `(build) => ({ ...endpoints })`, for use with `api.injectEndpoints({ endpoints })`.
 * Admin/staff endpoints stay in the website (client/src/features).
 */
import { qs } from './api.js';

const orderTags = ['Order', 'Product', 'Inventory', 'Movement', 'Coupon', 'Cart', 'Report', 'Notification'];

export const productEndpoints = (build) => ({
  /** Storefront list → { items, page, pages, total, limit } */
  getProducts: build.query({
    query: ({ q, category, sort, page, pageSize = 9, minPrice, maxPrice, inStock, minRating } = {}) =>
      `/products${qs({ q, category, sort: sort === 'featured' ? '' : sort, page, limit: pageSize, minPrice, maxPrice, inStock: inStock ? 'true' : '', minRating })}`,
    providesTags: ['Product'],
  }),
  getFeaturedProducts: build.query({
    query: () => '/products?featured=1&limit=4',
    transformResponse: (r) => r.items,
    providesTags: ['Product'],
  }),
  getProduct: build.query({
    query: ({ slug }) => `/products/slug/${encodeURIComponent(slug)}`,
    providesTags: (r) => [{ type: 'Product', id: r?.product.id }, 'Product'],
  }),
  getProductsByIds: build.query({
    query: ({ ids = [] }) => `/products${qs({ ids: ids.join(','), limit: 60 })}`,
    transformResponse: (r) => r.items,
    providesTags: ['Product'],
  }),
});

export const categoryEndpoints = (build) => ({
  getCategories: build.query({
    query: ({ includeInactive } = {}) => `/categories${qs({ includeInactive: includeInactive ? 'true' : '' })}`,
    providesTags: ['Category'],
  }),
});

export const catalogEndpoints = (build) => ({ ...productEndpoints(build), ...categoryEndpoints(build) });

export const contentEndpoints = (build) => ({
  // Rarely changes and is used everywhere: keep it for the whole visit.
  getHomeContent: build.query({ query: () => '/content/home', providesTags: ['Content'], keepUnusedDataFor: 1800 }),
  getPublicSettings: build.query({ query: () => '/settings/public', providesTags: ['Settings'], keepUnusedDataFor: 1800 }),
});

export const cartEndpoints = (build) => ({
  getCart: build.query({
    query: ({ shippingMethod, paymentMethod } = {}) => `/cart?${new URLSearchParams({ ...(shippingMethod && { shippingMethod }), ...(paymentMethod && { paymentMethod }) })}`,
    providesTags: ['Cart'],
  }),
  quoteCart: build.query({ query: (body) => ({ url: '/cart/quote', method: 'POST', body }), providesTags: ['Cart'] }),
  addCartItem: build.mutation({ query: (body) => ({ url: '/cart/items', method: 'POST', body }), invalidatesTags: ['Cart'] }),
  setCartItem: build.mutation({ query: ({ variantId, quantity }) => ({ url: `/cart/items/${variantId}`, method: 'PATCH', body: { quantity } }), invalidatesTags: ['Cart'] }),
  removeCartItem: build.mutation({ query: ({ variantId }) => ({ url: `/cart/items/${variantId}`, method: 'DELETE' }), invalidatesTags: ['Cart'] }),
  clearCart: build.mutation({ query: () => ({ url: '/cart', method: 'DELETE' }), invalidatesTags: ['Cart'] }),
  applyCoupon: build.mutation({ query: (code) => ({ url: '/cart/coupon', method: 'PUT', body: { code } }), invalidatesTags: ['Cart'] }),
  removeCoupon: build.mutation({ query: () => ({ url: '/cart/coupon', method: 'DELETE' }), invalidatesTags: ['Cart'] }),
});

export const customerOrderEndpoints = (build) => ({
  placeOrder: build.mutation({ query: (body) => ({ url: '/orders', method: 'POST', body }), invalidatesTags: orderTags }),
  getMyOrders: build.query({ query: (params = {}) => `/orders/mine${qs({ limit: 50, ...params })}`, providesTags: ['Order'] }),
  getMyOrder: build.query({ query: ({ id }) => `/orders/mine/${id}`, providesTags: (r, e, { id }) => [{ type: 'Order', id }, 'Order'] }),
  cancelMyOrder: build.mutation({ query: ({ id, reason }) => ({ url: `/orders/mine/${id}/cancel`, method: 'POST', body: { reason } }), invalidatesTags: orderTags }),
  verifyPayment: build.mutation({ query: (body) => ({ url: '/payments/razorpay/verify', method: 'POST', body }), invalidatesTags: orderTags }),
  getPaymentIntent: build.mutation({ query: ({ id }) => ({ url: `/payments/razorpay/intent/${id}`, method: 'GET' }) }),
});

export const customerReturnEndpoints = (build) => ({
  getMyReturns: build.query({ query: () => '/returns/mine', providesTags: ['Return'] }),
  requestReturn: build.mutation({ query: (body) => ({ url: '/returns', method: 'POST', body }), invalidatesTags: ['Return', 'Order'] }),
});

export const accountEndpoints = (build) => ({
  getProfile: build.query({ query: () => '/users/me', providesTags: ['Profile'] }),
  getAccountSummary: build.query({ query: () => '/users/me/summary', providesTags: ['Order', 'Address'] }),
  updateProfile: build.mutation({ query: (body) => ({ url: '/users/me', method: 'PATCH', body }), invalidatesTags: ['Profile'] }),
  getAddresses: build.query({ query: () => '/addresses', providesTags: ['Address'] }),
  saveAddress: build.mutation({
    query: ({ id, ...body }) => ({ url: id ? `/addresses/${id}` : '/addresses', method: id ? 'PUT' : 'POST', body }),
    invalidatesTags: ['Address'],
  }),
  deleteAddress: build.mutation({ query: ({ id }) => ({ url: `/addresses/${id}`, method: 'DELETE' }), invalidatesTags: ['Address'] }),
  submitContact: build.mutation({ query: (body) => ({ url: '/support/contact', method: 'POST', body }), invalidatesTags: ['Ticket'] }),
  getNotifications: build.query({ query: () => '/notifications?limit=15', providesTags: ['Notification'] }),
  markNotificationsRead: build.mutation({ query: (ids) => ({ url: '/notifications/read', method: 'POST', body: ids ? { ids } : {} }), invalidatesTags: ['Notification'] }),
});

export const wishlistEndpoints = (build) => ({
  getWishlist: build.query({ query: () => '/wishlist', providesTags: ['Wishlist'] }),
  addWishlist: build.mutation({ query: (id) => ({ url: `/wishlist/${id}`, method: 'POST' }), invalidatesTags: ['Wishlist'] }),
  removeWishlist: build.mutation({ query: (id) => ({ url: `/wishlist/${id}`, method: 'DELETE' }), invalidatesTags: ['Wishlist'] }),
  mergeWishlist: build.mutation({ query: (ids) => ({ url: '/wishlist/merge/ids', method: 'POST', body: { ids } }), invalidatesTags: ['Wishlist'] }),
});

export const customerReviewEndpoints = (build) => ({
  getProductReviews: build.query({ query: ({ productId }) => `/reviews/product/${productId}`, transformResponse: (r) => ({ ...r.items, total: r.total }), providesTags: ['Review'] }),
  getMyReviews: build.query({ query: () => '/reviews/mine', providesTags: ['Review'] }),
  createReview: build.mutation({ query: (body) => ({ url: '/reviews', method: 'POST', body }), invalidatesTags: ['Review'] }),
});

/** Session endpoints. The website uses cookies; the apps add a bearer token via the base query. */
export const authEndpoints = (build) => ({
  me: build.query({ query: () => '/auth/me', transformResponse: (r) => r.user }),
  login: build.mutation({ query: (body) => ({ url: '/auth/login', method: 'POST', body }) }),
  register: build.mutation({ query: (body) => ({ url: '/auth/register', method: 'POST', body }) }),
  /** Sign in / sign up with a Google ID token (customers only). */
  googleSignIn: build.mutation({ query: (body) => ({ url: '/auth/google', method: 'POST', body }) }),
  logout: build.mutation({ query: () => ({ url: '/auth/logout', method: 'POST' }) }),
  forgotPassword: build.mutation({ query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }) }),
  changePassword: build.mutation({ query: (body) => ({ url: '/auth/change-password', method: 'POST', body }) }),
});

/** Everything a customer-facing client needs. */
export const storefrontEndpoints = (build) => ({
  ...catalogEndpoints(build),
  ...contentEndpoints(build),
  ...cartEndpoints(build),
  ...customerOrderEndpoints(build),
  ...customerReturnEndpoints(build),
  ...accountEndpoints(build),
  ...wishlistEndpoints(build),
  ...customerReviewEndpoints(build),
  ...authEndpoints(build),
});
