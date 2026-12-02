/**
 * Session state. The source of truth is the server: on start-up we ask GET /auth/me, which reads
 * the httpOnly cookie. Nothing about roles or permissions is stored in localStorage.
 */
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { api } from '@/services/api';
import { config } from '@/utils/config';
import { load, save } from '@/utils/storage';

async function call(path, { method = 'POST', body } = {}) {
  let res;
  try {
    res = await fetch(`${config.apiBaseUrl}${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw { message: "Can't reach the server. Check your connection and try again." };
  }
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw { status: res.status, message: json?.error?.message || 'Something went wrong.', details: json?.error?.details };
  return json?.data;
}

/** The guest cart and wishlist travel with sign-in so nothing is lost. */
const guestPayload = () => ({ cart: load('bn.cart', []).map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })) });

async function afterSignIn(user, dispatch) {
  dispatch(api.util.resetApiState());
  if (user?.type === 'customer') {
    save('bn.cart', []);
    const ids = load('bn.wishlist', []);
    if (ids.length) await call('/wishlist/merge/ids', { body: { ids } }).catch(() => {});
    save('bn.wishlist', []);
  }
  return user;
}

const reject = (fn) => async (arg, { rejectWithValue, dispatch }) => {
  try {
    return await fn(arg, dispatch);
  } catch (e) {
    return rejectWithValue({ message: e.message, details: e.details, status: e.status });
  }
};

export const fetchSession = createAsyncThunk('auth/fetchSession', reject(async () => (await call('/auth/me', { method: 'GET' })).user));
export const login = createAsyncThunk('auth/login', reject(async ({ email, password }, dispatch) => afterSignIn((await call('/auth/login', { body: { email, password, ...guestPayload() } })).user, dispatch)));
export const register = createAsyncThunk(
  'auth/register',
  reject(async ({ name, email, phone, password, marketingOptIn }, dispatch) => afterSignIn((await call('/auth/register', { body: { name, email, phone, password, marketingOptIn, ...guestPayload() } })).user, dispatch)),
);
/** "Sign in with Google": the ID token from Google Identity Services is verified by the server. */
export const googleSignIn = createAsyncThunk('auth/google', reject(async ({ credential }, dispatch) => afterSignIn((await call('/auth/google', { body: { credential, ...guestPayload() } })).user, dispatch)));
export const resetPassword = createAsyncThunk('auth/resetPassword', reject(async ({ token, password }, dispatch) => afterSignIn((await call('/auth/reset-password', { body: { token, password } })).user, dispatch)));
export const changePassword = createAsyncThunk('auth/changePassword', reject(async (body) => (await call('/auth/change-password', { body })).user));
export const logout = createAsyncThunk('auth/logout', async (_arg, { dispatch }) => {
  await call('/auth/logout').catch(() => {});
  dispatch(api.util.resetApiState());
});
export const requestPasswordReset = (email) => call('/auth/forgot-password', { body: { email } });

const slice = createSlice({
  name: 'auth',
  initialState: { user: null, ready: false, status: 'idle', error: null },
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
    sessionExpired(state) {
      state.user = null;
    },
  },
  extraReducers: (b) => {
    b.addCase(fetchSession.fulfilled, (s, { payload }) => {
      s.user = payload;
      s.ready = true;
    });
    b.addCase(fetchSession.rejected, (s) => {
      s.user = null;
      s.ready = true;
    });
    [login, register, googleSignIn, resetPassword, changePassword].forEach((thunk) => {
      b.addCase(thunk.pending, (s) => {
        s.status = 'loading';
        s.error = null;
      });
      b.addCase(thunk.fulfilled, (s, { payload }) => {
        s.status = 'idle';
        s.user = payload;
      });
      b.addCase(thunk.rejected, (s, { payload }) => {
        s.status = 'idle';
        s.error = payload?.message || 'Something went wrong.';
      });
    });
    b.addCase(logout.fulfilled, (s) => {
      s.user = null;
    });
  },
});

export const { clearAuthError, sessionExpired } = slice.actions;
export default slice.reducer;
export const selectUser = (s) => s.auth.user;
