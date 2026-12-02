/**
 * RTK Query base API talking to the Express backend (/api/v1).
 * - The session is an httpOnly cookie: `credentials: 'include'`, no token handling in JS.
 * - Response unwrapping, error helpers and the storefront endpoint definitions live in
 *   @brightnest/shared (packages/shared), which the mobile app uses too.
 */
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { TAGS, createBaseQuery } from '@brightnest/shared';
import { config } from '@/utils/config';

export { TAGS, errorMessage, fieldErrors, qs } from '@brightnest/shared';

const baseQuery = createBaseQuery({
  fetchBaseQuery,
  baseUrl: config.apiBaseUrl,
  credentials: 'include',
  // Session expired or revoked server-side: drop the local session so guards redirect to sign-in.
  isSignedIn: (state) => Boolean(state.auth.user),
  onUnauthorized: (api) => api.dispatch({ type: 'auth/sessionExpired' }),
});

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: TAGS,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
