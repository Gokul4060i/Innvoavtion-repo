/**
 * App configuration from EXPO_PUBLIC_* variables. These are compiled into the app bundle, which anyone
 * can unpack, so they hold only public values (API address, store name). Secrets stay on the server.
 * Each variable must be read as `process.env.EXPO_PUBLIC_NAME` literally so Expo can inline it.
 */
export const config = {
  apiBaseUrl: (process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/$/, ''),
  websiteUrl: (process.env.EXPO_PUBLIC_WEBSITE_URL || 'http://localhost:5173').replace(/\/$/, ''),
  storeName: process.env.EXPO_PUBLIC_STORE_NAME || 'Ownora',
  // Google sign-in (public OAuth client ids). The web client id is the token audience on Android and iOS.
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '',
  googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '',
  locale: 'en-IN',
  currency: 'INR',
};
