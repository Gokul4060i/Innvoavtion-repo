/**
 * Customer session. The token is kept in secure device storage and sent as a bearer token; the user
 * object always comes from the server (GET /auth/me), never from storage.
 */
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { cartPayload } from '@brightnest/shared';
import { api } from './api';
import { tokenStore } from './tokenStore';
import { guestActions } from './guest';

const slice = createSlice({
  name: 'session',
  initialState: { token: null, user: null, status: 'loading' },
  reducers: {
    started(state, { payload }) {
      state.token = payload.token;
      state.user = payload.user;
      state.status = 'ready';
    },
    expired(state) {
      state.token = null;
      state.user = null;
      state.status = 'ready';
    },
    userUpdated(state, { payload }) {
      state.user = { ...state.user, ...payload };
    },
  },
});

export const sessionActions = slice.actions;
export default slice.reducer;

/** On launch: restore the token and ask the server who it belongs to. */
export const restoreSession = createAsyncThunk('session/restore', async (_arg, { dispatch }) => {
  const token = await tokenStore.get().catch(() => null);
  if (!token) return dispatch(sessionActions.started({ token: null, user: null }));
  // Put the token in state first so the base query sends it.
  dispatch(sessionActions.started({ token, user: null }));
  const sub = dispatch(api.endpoints.me.initiate(undefined, { forceRefetch: true, subscribe: false }));
  const res = await sub;
  if (res.data) dispatch(sessionActions.started({ token, user: res.data }));
  else if (res.error?.status === 401 || res.error?.status === 403) {
    await tokenStore.clear();
    dispatch(sessionActions.expired());
  }
  // Network error: keep the token; screens show "can't reach the server" and retry.
  return null;
});

async function finishSignIn(data, { dispatch, getState }) {
  const { token, user } = data;
  await tokenStore.set(token);
  const wishlist = getState().guest.wishlist;
  dispatch(api.util.resetApiState());
  dispatch(sessionActions.started({ token, user }));
  if (wishlist.length) await dispatch(api.endpoints.mergeWishlist.initiate(wishlist)).catch(() => {});
  dispatch(guestActions.clearAll()); // the server merged the guest cart during sign-in
  return user;
}

const rejectable = (fn) => async (arg, thunk) => {
  try {
    return await fn(arg, thunk);
  } catch (e) {
    return thunk.rejectWithValue(e);
  }
};

export const signIn = createAsyncThunk(
  'session/signIn',
  rejectable(async ({ email, password }, thunk) => {
    const cart = cartPayload(thunk.getState().guest.items);
    const data = await thunk.dispatch(api.endpoints.login.initiate({ email, password, cart })).unwrap();
    return finishSignIn(data, thunk);
  }),
);

export const register = createAsyncThunk(
  'session/register',
  rejectable(async ({ name, email, phone, password, marketingOptIn }, thunk) => {
    const cart = cartPayload(thunk.getState().guest.items);
    const data = await thunk.dispatch(api.endpoints.register.initiate({ name, email, phone, password, marketingOptIn, cart })).unwrap();
    return finishSignIn(data, thunk);
  }),
);

/** Sign in or sign up with a Google ID token (verified by the server). */
export const googleSignIn = createAsyncThunk(
  'session/google',
  rejectable(async ({ idToken }, thunk) => {
    const cart = cartPayload(thunk.getState().guest.items);
    const data = await thunk.dispatch(api.endpoints.googleSignIn.initiate({ credential: idToken, cart })).unwrap();
    return finishSignIn(data, thunk);
  }),
);

/** Password change returns a fresh token for this device (other devices are signed out). */
export const changePassword = createAsyncThunk(
  'session/changePassword',
  rejectable(async (body, { dispatch }) => {
    const data = await dispatch(api.endpoints.changePassword.initiate(body)).unwrap();
    if (data?.token) {
      await tokenStore.set(data.token);
      dispatch(sessionActions.started({ token: data.token, user: data.user }));
    }
    return data?.user;
  }),
);

/** Revokes the token on the server, then forgets it on the device. */
export const signOut = createAsyncThunk('session/signOut', async (_arg, { dispatch }) => {
  await dispatch(api.endpoints.logout.initiate()).catch(() => {});
  await tokenStore.clear();
  dispatch(sessionActions.expired());
  dispatch(api.util.resetApiState());
});

/** When the server rejects the token, forget it on the device too. */
export const sessionExpiryListener = (store) => (next) => (action) => {
  if (action.type === 'session/expired') tokenStore.clear().catch(() => {});
  return next(action);
};
