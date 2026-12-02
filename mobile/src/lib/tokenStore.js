/**
 * Session token storage on phones: the iOS Keychain / Android Keystore via expo-secure-store.
 * The token is a server-revocable bearer token issued only to customer accounts.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'bn.session';

export const tokenStore = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
