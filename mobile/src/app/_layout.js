import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Provider, useDispatch } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { store } from '../lib/store';
import { restoreSession } from '../lib/session';
import { hydrateGuest } from '../lib/guest';
import { ToastProvider } from '../components/Toast';
import { C, SERIF } from '../components/ui';

function Bootstrap() {
  const dispatch = useDispatch();
  useEffect(() => {
    dispatch(hydrateGuest());
    dispatch(restoreSession());
  }, [dispatch]);
  return null;
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <ToastProvider>
          <Bootstrap />
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: C.canvas },
              headerShadowVisible: false,
              headerTintColor: C.pine700,
              headerTitleStyle: { fontFamily: SERIF, color: C.ink },
              headerTransparent: false,
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: C.canvas },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
            <Stack.Screen name="product/[slug]" options={{ title: '' }} />
            <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
            <Stack.Screen name="order-confirmation/[id]" options={{ title: 'Order placed', headerBackVisible: false, gestureEnabled: false }} />
            <Stack.Screen name="orders/index" options={{ title: 'My orders' }} />
            <Stack.Screen name="orders/[id]" options={{ title: 'Order' }} />
            <Stack.Screen name="returns" options={{ title: 'Returns' }} />
            <Stack.Screen name="wishlist" options={{ title: 'Wishlist' }} />
            <Stack.Screen name="addresses" options={{ title: 'Addresses' }} />
            <Stack.Screen name="address-edit" options={{ title: 'Address', presentation: 'modal' }} />
            <Stack.Screen name="profile" options={{ title: 'Profile & security' }} />
            <Stack.Screen name="review" options={{ title: 'Write a review' }} />
            <Stack.Screen name="login" options={{ title: '', presentation: 'modal' }} />
            <Stack.Screen name="register" options={{ title: '', presentation: 'modal' }} />
            <Stack.Screen name="forgot-password" options={{ title: '', presentation: 'modal' }} />
          </Stack>
        </ToastProvider>
      </SafeAreaProvider>
    </Provider>
  );
}
