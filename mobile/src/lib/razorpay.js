/**
 * Razorpay on phones: the official native SDK (react-native-razorpay). It needs a development or store
 * build (npx expo prebuild / EAS Build); it is not available in Expo Go. Card and UPI details are entered
 * in Razorpay's own screens. The result is only a claim: the server verifies the signature.
 */
import RazorpayCheckout from 'react-native-razorpay';
import { razorpayOptions } from '@brightnest/shared';

export async function openRazorpay(intent, { storeName, method } = {}) {
  if (!RazorpayCheckout?.open) return { status: 'failed', error: 'Online payment needs the full app build (not Expo Go).' };
  try {
    const response = await RazorpayCheckout.open(razorpayOptions(intent, { storeName, method }));
    return { status: 'paid', response };
  } catch (e) {
    const description = String(e?.description || e?.error?.description || e?.message || '');
    // The SDK reports a user cancel as an error; treat it as "dismissed" (nothing was charged).
    if (/cancel/i.test(description) || e?.code === 0 || e?.code === 2) return { status: 'dismissed' };
    return { status: 'failed', error: description || 'Payment failed' };
  }
}
