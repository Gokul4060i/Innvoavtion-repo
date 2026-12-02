/**
 * Wishlist: localStorage for guests, server-side for signed-in customers (merged at sign-in).
 */
import { createSlice } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { wishlistEndpoints, toggleId } from '@brightnest/shared';
import { api } from '@/services/api';
import { load } from '@/utils/storage';
import { useAuth } from '@/features/auth/permissions';

const slice = createSlice({
  name: 'wishlist',
  initialState: { ids: load('bn.wishlist', []) },
  reducers: {
    toggleWishlist(state, { payload: productId }) {
      state.ids = toggleId(state.ids, productId);
    },
    removeFromWishlist(state, { payload: productId }) {
      state.ids = state.ids.filter((id) => id !== productId);
    },
  },
  extraReducers: (b) => {
    b.addMatcher(
      (a) => ['auth/login/fulfilled', 'auth/register/fulfilled', 'auth/google/fulfilled'].includes(a.type),
      (state, { payload }) => {
        if (payload?.type === 'customer') state.ids = [];
      },
    );
  },
});

export const { toggleWishlist, removeFromWishlist } = slice.actions;
export default slice.reducer;

export const wishlistApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...wishlistEndpoints(build),
  }),
});

export function useWishlist() {
  const dispatch = useDispatch();
  const { isCustomer } = useAuth();
  const localIds = useSelector((s) => s.wishlist.ids);
  const server = wishlistApi.useGetWishlistQuery(undefined, { skip: !isCustomer });
  const [add] = wishlistApi.useAddWishlistMutation();
  const [remove] = wishlistApi.useRemoveWishlistMutation();
  const ids = isCustomer ? server.data?.ids || [] : localIds;
  return {
    ids,
    products: isCustomer ? server.data?.products : null,
    isLoading: isCustomer && server.isLoading,
    has: (id) => ids.includes(id),
    toggle(id) {
      if (!isCustomer) return dispatch(toggleWishlist(id));
      return ids.includes(id) ? remove(id) : add(id);
    },
    remove(id) {
      return isCustomer ? remove(id) : dispatch(removeFromWishlist(id));
    },
  };
}
