import { useState } from 'react';
import { verifyBody, errorMessage } from '@brightnest/shared';
import { api } from './api';
import { openRazorpay } from './razorpay';
import { config } from './config';

/** Open Razorpay for an order, then let the server verify the result. Resolves 'paid' | 'dismissed' | 'failed'. */
export function usePayment() {
  const [verify] = api.useVerifyPaymentMutation();
  const [getIntent] = api.useGetPaymentIntentMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function pay(orderId, intent, { method } = {}) {
    setBusy(true);
    setError(null);
    try {
      const i = intent || (await getIntent({ id: orderId }).unwrap());
      const result = await openRazorpay(i, { storeName: config.storeName, method });
      if (result.status === 'paid') {
        await verify(verifyBody(orderId, result.response)).unwrap();
        return 'paid';
      }
      if (result.status === 'failed') setError(result.error);
      return result.status;
    } catch (e) {
      setError(errorMessage(e));
      return 'failed';
    } finally {
      setBusy(false);
    }
  }
  return { pay, busy, error };
}
