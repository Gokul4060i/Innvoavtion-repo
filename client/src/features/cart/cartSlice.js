/**
 * Guest cart (signed-out shoppers) kept in localStorage, plus the cart drawer state.
 * Signed-in customers use the server cart instead (see useCart). Only ids and quantities are
 * trusted; display fields are a snapshot that the server quote replaces as soon as it loads.
 */
import { createSlice } from '@reduxjs/toolkit';
import { addLine, setLineQuantity, removeLine } from '@brightnest/shared';
import { load } from '@/utils/storage';

const slice = createSlice({
  name: 'cart',
  initialState: { items: load('bn.cart', []), couponCode: null, drawerOpen: false },
  reducers: {
    addGuestItem(state, { payload }) {
      state.items = addLine(state.items, payload);
    },
    setGuestQuantity(state, { payload: { variantId, quantity } }) {
      state.items = setLineQuantity(state.items, variantId, quantity);
    },
    removeGuestItem(state, { payload: variantId }) {
      state.items = removeLine(state.items, variantId);
    },
    clearGuestCart(state) {
      state.items = [];
      state.couponCode = null;
    },
    setGuestCoupon(state, { payload }) {
      state.couponCode = payload;
    },
    setCartDrawer(state, { payload }) {
      state.drawerOpen = payload;
    },
  },
  extraReducers: (b) => {
    // Sign-in sends the guest cart to the server, which merges it; the local copy is emptied.
    b.addMatcher(
      (a) => ['auth/login/fulfilled', 'auth/register/fulfilled', 'auth/google/fulfilled'].includes(a.type),
      (state, { payload }) => {
        if (payload?.type === 'customer') {
          state.items = [];
          state.couponCode = null;
        }
      },
    );
  },
});

export const { addGuestItem, setGuestQuantity, removeGuestItem, clearGuestCart, setGuestCoupon, setCartDrawer } = slice.actions;
export default slice.reducer;
