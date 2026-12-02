/** Session handling on the device: secure token storage, bearer header, server-side expiry. */
import * as SecureStore from 'expo-secure-store';
import { makeStore as make } from '../src/lib/store';
import { api } from '../src/lib/api';
import { restoreSession, signIn, signOut } from '../src/lib/session';
import { guestActions } from '../src/lib/guest';

const json = (status, body) => Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
let calls;
const stores = [];
const makeStore = () => {
  const s = make();
  stores.push(s);
  return s;
};
afterEach(async () => {
  // stop RTK Query's cache timers, and let Redux's batched (animation-frame) notifications flush,
  // so nothing runs after the test environment is torn down
  while (stores.length) stores.pop().dispatch(api.util.resetApiState());
  await new Promise((r) => setTimeout(r, 50));
});
beforeEach(async () => {
  calls = [];
  await SecureStore.deleteItemAsync('bn.session');
  global.fetch = jest.fn((input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push(req);
    const url = new URL(req.url);
    if (url.pathname.endsWith('/auth/login')) return json(200, { data: { user: { id: 'u1', name: 'Asha Rao', type: 'customer' }, token: 'header.payload.sig', expiresInDays: 30 } });
    if (url.pathname.endsWith('/auth/me')) return req.headers.get('authorization') === 'Bearer good.token.sig' ? json(200, { data: { user: { id: 'u1', name: 'Asha Rao' } } }) : json(401, { error: { code: 'UNAUTHORIZED' } });
    if (url.pathname.endsWith('/auth/logout')) return json(204, null);
    if (url.pathname.endsWith('/wishlist/merge/ids')) return json(200, { data: { ids: ['p1'] } });
    return json(404, { error: { code: 'NOT_FOUND' } });
  });
});

test('sign-in stores the token in secure storage, sends the guest cart, and identifies as the mobile app', async () => {
  const store = makeStore();
  store.dispatch(guestActions.hydrated({ items: [{ productId: 'p1', variantId: 'v1', quantity: 2, name: 'x', price: 1 }], wishlist: ['p1'] }));
  const res = await store.dispatch(signIn({ email: 'asha@example.com', password: 'pw' }));
  expect(res.payload.name).toBe('Asha Rao');
  expect(await SecureStore.getItemAsync('bn.session')).toBe('header.payload.sig');
  const login = calls.find((r) => r.url.endsWith('/auth/login'));
  expect(login.headers.get('x-brightnest-client')).toBe('mobile');
  expect(await login.clone().json()).toMatchObject({ cart: [{ productId: 'p1', variantId: 'v1', quantity: 2 }] });
  expect(calls.some((r) => r.url.endsWith('/wishlist/merge/ids') && r.headers.get('authorization') === 'Bearer header.payload.sig')).toBe(true);
  expect(store.getState().guest.items).toEqual([]); // merged on the server
  expect(store.getState().session).toMatchObject({ token: 'header.payload.sig', status: 'ready' });
});

test('on launch a valid token is restored and checked with the server', async () => {
  await SecureStore.setItemAsync('bn.session', 'good.token.sig');
  const store = makeStore();
  await store.dispatch(restoreSession());
  expect(store.getState().session.user).toMatchObject({ name: 'Asha Rao' });
});

test('a token the server rejects is deleted from the device', async () => {
  await SecureStore.setItemAsync('bn.session', 'revoked.token.sig');
  const store = makeStore();
  await store.dispatch(restoreSession());
  expect(store.getState().session).toMatchObject({ token: null, user: null, status: 'ready' });
  expect(await SecureStore.getItemAsync('bn.session')).toBeNull();
});

test('a network error at launch keeps the token (the user is not signed out offline)', async () => {
  await SecureStore.setItemAsync('bn.session', 'good.token.sig');
  global.fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed')));
  const store = makeStore();
  await store.dispatch(restoreSession());
  expect(await SecureStore.getItemAsync('bn.session')).toBe('good.token.sig');
});

test('sign-out revokes the token on the server and forgets it on the device', async () => {
  await SecureStore.setItemAsync('bn.session', 'good.token.sig');
  const store = makeStore();
  await store.dispatch(restoreSession());
  await store.dispatch(signOut());
  const logout = calls.find((r) => r.url.endsWith('/auth/logout'));
  expect(logout.headers.get('authorization')).toBe('Bearer good.token.sig');
  expect(await SecureStore.getItemAsync('bn.session')).toBeNull();
  expect(store.getState().session.token).toBeNull();
});
