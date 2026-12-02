/** Native Google sign-in: SDK results, then the server session (bearer token in secure storage). */
import * as SecureStore from 'expo-secure-store';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-123.apps.googleusercontent.com';
const { getGoogleIdToken } = require('../src/lib/google');
const { makeStore } = require('../src/lib/store');
const { googleSignIn } = require('../src/lib/session');
const { api } = require('../src/lib/api');

test('configures the SDK with the web client id and returns the ID token', async () => {
  GoogleSignin.signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: 'google.id.token', user: { email: 'a@gmail.com' } } });
  expect(await getGoogleIdToken()).toEqual({ status: 'success', idToken: 'google.id.token' });
  expect(GoogleSignin.configure).toHaveBeenCalledWith(expect.objectContaining({ webClientId: 'web-123.apps.googleusercontent.com' }));
  expect(GoogleSignin.signOut).toHaveBeenCalled(); // account picker every time
});

test('cancel and errors are reported, never thrown', async () => {
  GoogleSignin.signIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
  expect((await getGoogleIdToken()).status).toBe('cancelled');
  GoogleSignin.signIn.mockRejectedValueOnce({ code: 'PLAY_SERVICES_NOT_AVAILABLE' });
  expect(await getGoogleIdToken()).toMatchObject({ status: 'error', message: expect.stringMatching(/Play services/) });
  GoogleSignin.signIn.mockRejectedValueOnce(new Error('boom'));
  expect((await getGoogleIdToken()).status).toBe('error');
});

test('the ID token is exchanged for a bearer session stored in secure storage', async () => {
  const sent = [];
  global.fetch = jest.fn(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    sent.push({ url: req.url, headers: req.headers, body: await req.clone().text() });
    return new Response(JSON.stringify({ data: { user: { id: 'u9', name: 'Riya Menon', type: 'customer' }, token: 'mobile.bearer.token' } }), { status: 201, headers: { 'content-type': 'application/json' } });
  });
  const store = makeStore();
  const res = await store.dispatch(googleSignIn({ idToken: 'google.id.token' }));
  expect(res.payload.name).toBe('Riya Menon');
  expect(sent[0].url).toMatch(/\/auth\/google$/);
  expect(sent[0].headers.get('x-brightnest-client')).toBe('mobile');
  expect(JSON.parse(sent[0].body)).toMatchObject({ credential: 'google.id.token', cart: [] });
  expect(await SecureStore.getItemAsync('bn.session')).toBe('mobile.bearer.token');
  store.dispatch(api.util.resetApiState());
  await new Promise((r) => setTimeout(r, 20));
});
