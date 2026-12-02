/**
 * Razorpay Checkout (hosted payment sheet). Card/UPI details are entered on Razorpay's own UI —
 * they never touch this app. After payment, the server verifies the signature before the order
 * is marked paid; the browser's "success" alone is never trusted.
 */
import { razorpayOptions } from '@brightnest/shared';

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let loading;

export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Razorpay failed to load')));
    s.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load the payment window. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return loading;
}

/**
 * Open the payment sheet for a server-created intent.
 * Resolves { status: 'paid', response } | { status: 'dismissed' } | { status: 'failed', error }.
 */
export async function payWithRazorpay(intent, { storeName = 'Ownora', description, method } = {}) {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    const rzp = new Razorpay({
      ...razorpayOptions(intent, { storeName, description, method }),
      handler: (response) => resolve({ status: 'paid', response }),
      modal: { ondismiss: () => resolve({ status: 'dismissed' }), confirm_close: true },
    });
    rzp.on('payment.failed', (r) => resolve({ status: 'failed', error: r?.error?.description || 'Payment failed' }));
    rzp.open();
  });
}
