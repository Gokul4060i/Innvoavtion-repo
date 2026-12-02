/**
 * RTK Query API for the app: the same storefront endpoints as the website (packages/shared), with a
 * bearer token instead of a cookie. Hooks are generated from the shared endpoint names.
 */
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { TAGS, createBaseQuery, storefrontEndpoints } from '@brightnest/shared';
import { config } from './config';

export const api = createApi({
  reducerPath: 'api',
  baseQuery: createBaseQuery({
    fetchBaseQuery,
    baseUrl: config.apiBaseUrl,
    client: 'mobile',
    getToken: ({ getState }) => getState().session.token,
    isSignedIn: (state) => Boolean(state.session.token),
    // Token expired or revoked on the server (signed out elsewhere, password changed, account blocked).
    onUnauthorized: (apiCtx) => apiCtx.dispatch({ type: 'session/expired' }),
  }),
  tagTypes: TAGS,
  refetchOnReconnect: true,
  refetchOnFocus: true,
  endpoints: storefrontEndpoints,
});

export const {
  useGetProductsQuery,
  useGetFeaturedProductsQuery,
  useGetProductQuery,
  useGetProductsByIdsQuery,
  useGetCategoriesQuery,
  useGetHomeContentQuery,
  useGetPublicSettingsQuery,
  useGetCartQuery,
  useQuoteCartQuery,
  useAddCartItemMutation,
  useSetCartItemMutation,
  useRemoveCartItemMutation,
  useClearCartMutation,
  useApplyCouponMutation,
  useRemoveCouponMutation,
  usePlaceOrderMutation,
  useGetMyOrdersQuery,
  useGetMyOrderQuery,
  useCancelMyOrderMutation,
  useVerifyPaymentMutation,
  useGetPaymentIntentMutation,
  useGetMyReturnsQuery,
  useRequestReturnMutation,
  useGetProfileQuery,
  useUpdateProfileMutation,
  useGetAddressesQuery,
  useSaveAddressMutation,
  useDeleteAddressMutation,
  useGetWishlistQuery,
  useAddWishlistMutation,
  useRemoveWishlistMutation,
  useGetProductReviewsQuery,
  useCreateReviewMutation,
  useForgotPasswordMutation,
  useChangePasswordMutation,
  useGetNotificationsQuery,
} = api;

/**
 * Infinite-scroll product list for the shop tab: one cache entry per search/category/sort, with each
 * new page appended to it (the website pages instead, so this endpoint is app-only).
 */
export const feedApi = api.injectEndpoints({
  endpoints: (build) => ({
    getProductFeed: build.query({
      // Same request as the shared getProducts endpoint.
      query: (args) => storefrontEndpoints({ query: (d) => d, mutation: (d) => d }).getProducts.query(args),
      serializeQueryArgs: ({ queryArgs: { page, ...rest } }) => JSON.stringify(rest),
      merge: (cache, incoming) => {
        if (incoming.page === 1) return incoming;
        const seen = new Set(cache.items.map((p) => p.id));
        return { ...incoming, items: [...cache.items, ...incoming.items.filter((p) => !seen.has(p.id))] };
      },
      forceRefetch: ({ currentArg, previousArg }) => currentArg?.page !== previousArg?.page,
      providesTags: ['Product'],
    }),
  }),
});
export const { useGetProductFeedQuery } = feedApi;
