/**
 * Web build of the app (used for development and automated tests only — the public website is
 * client/, which uses httpOnly cookies). Browsers have no secure enclave, so the token is kept in
 * sessionStorage: it disappears when the tab closes and is never shared with other tabs.
 */
const KEY = 'bn.session';
const store = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

export const tokenStore = {
  get: async () => store()?.getItem(KEY) ?? null,
  set: async (token) => store()?.setItem(KEY, token),
  clear: async () => store()?.removeItem(KEY),
};
