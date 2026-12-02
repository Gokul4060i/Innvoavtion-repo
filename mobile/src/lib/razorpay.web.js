/** Web build of the app (development/testing): Razorpay's hosted checkout.js sheet, as on the website. */
import { razorpayOptions } from '@brightnest/shared';

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let loading;

function loadRazorpay() {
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

export async function openRazorpay(intent, { storeName, method } = {}) {
  try {
    const Razorpay = await loadRazorpay();
    return await new Promise((resolve) => {
      const rzp = new Razorpay({
        ...razorpayOptions(intent, { storeName, method }),
        handler: (response) => resolve({ status: 'paid', response }),
        modal: { ondismiss: () => resolve({ status: 'dismissed' }) },
      });
      rzp.on('payment.failed', (r) => resolve({ status: 'failed', error: r?.error?.description || 'Payment failed' }));
      rzp.open();
    });
  } catch (e) {
    return { status: 'failed', error: e.message };
  }
}
