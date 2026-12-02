import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import session, { sessionExpiryListener } from './session';
import guest, { persistGuest } from './guest';

export function makeStore() {
  const store = configureStore({
    reducer: { [api.reducerPath]: api.reducer, session, guest },
    middleware: (gDM) => gDM().concat(api.middleware, sessionExpiryListener),
    // Batch RTK Query's low-priority updates per microtask rather than per animation frame.
    enhancers: (getDefaultEnhancers) => getDefaultEnhancers({ autoBatch: { type: 'tick' } }),
  });
  store.subscribe(() => persistGuest(store.getState().guest));
  if (Platform.OS === 'web') setupListeners(store.dispatch);
  else {
    // Phones: refetch when the app comes back to the foreground.
    setupListeners(store.dispatch, (dispatch, { onFocus, onFocusLost }) => {
      const sub = AppState.addEventListener('change', (s) => dispatch(s === 'active' ? onFocus() : onFocusLost()));
      return () => sub.remove();
    });
  }
  return store;
}

export const store = makeStore();
