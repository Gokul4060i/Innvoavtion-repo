/**
 * Guest cart and wishlist (signed-out shoppers), persisted on the device. Only ids and quantities are
 * sent to the server, which prices everything. They are merged into the account at sign-in.
 */
import { createSlice } from '@reduxjs/toolkit';
import { addLine, setLineQuantity, removeLine, toggleId } from '@brightnest/shared';
import { loadJSON, saveJSON } from './storage';

const KEY = 'bn.guest';
const initialState = { items: [], couponCode: null, wishlist: [], hydrated: false };

const slice = createSlice({
  name: 'guest',
  initialState,
  reducers: {
    hydrated(state, { payload }) {
      return { ...initialState, ...payload, hydrated: true };
    },
    addItem(state, { payload }) {
      state.items = addLine(state.items, payload);
    },
    setQuantity(state, { payload: { variantId, quantity } }) {
      state.items = setLineQuantity(state.items, variantId, quantity);
    },
    removeItem(state, { payload: variantId }) {
      state.items = removeLine(state.items, variantId);
    },
    setCoupon(state, { payload }) {
      state.couponCode = payload;
    },
    clearCart(state) {
      state.items = [];
      state.couponCode = null;
    },
    toggleWishlist(state, { payload: id }) {
      state.wishlist = toggleId(state.wishlist, id);
    },
    clearAll(state) {
      state.items = [];
      state.couponCode = null;
      state.wishlist = [];
    },
  },
});

export const guestActions = slice.actions;
export default slice.reducer;

export const hydrateGuest = () => async (dispatch) => {
  const saved = await loadJSON(KEY, {});
  dispatch(guestActions.hydrated({ items: saved.items || [], couponCode: saved.couponCode || null, wishlist: saved.wishlist || [] }));
};

/** Save after every change once hydrated (called from the store subscription). */
let last;
export function persistGuest(state) {
  if (!state.hydrated || state === last) return;
  last = state;
  saveJSON(KEY, { items: state.items, couponCode: state.couponCode, wishlist: state.wishlist });
}
