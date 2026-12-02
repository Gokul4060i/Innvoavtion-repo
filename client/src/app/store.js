import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { api } from '@/services/api';
import authReducer from '@/features/auth/authSlice';
import cartReducer from '@/features/cart/cartSlice';
import wishlistReducer from '@/features/wishlist/wishlistSlice';
import toastReducer from './toastSlice';
import { save } from '@/utils/storage';

export const store = configureStore({
  reducer: {
    [api.reducerPath]: api.reducer,
    auth: authReducer,
    cart: cartReducer,
    wishlist: wishlistReducer,
    toast: toastReducer,
  },
  middleware: (getDefault) => getDefault().concat(api.middleware),
});

// Lets RTK Query refetch after the connection comes back and pause polling in background tabs.
setupListeners(store.dispatch);

// Persist cart and wishlist between visits.
let prev = {};
store.subscribe(() => {
  const { cart, wishlist } = store.getState();
  if (cart.items !== prev.cart) save('bn.cart', cart.items);
  if (wishlist.ids !== prev.wishlist) save('bn.wishlist', wishlist.ids);
  prev = { cart: cart.items, wishlist: wishlist.ids };
});
