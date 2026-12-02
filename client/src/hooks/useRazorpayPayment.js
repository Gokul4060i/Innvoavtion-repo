import { useState } from 'react';
import { verifyBody } from '@brightnest/shared';
import { useVerifyPaymentMutation, useGetPaymentIntentMutation } from '@/features/orders/ordersApi';
import { payWithRazorpay } from '@/utils/razorpay';
import { errorMessage } from '@/services/api';
import { useToast } from './useToast';

/** Open Razorpay for an order and verify the result on the server. Returns the final order status. */
export function useRazorpayPayment() {
  const toast = useToast();
  const [verify] = useVerifyPaymentMutation();
  const [getIntent] = useGetPaymentIntentMutation();
  const [busy, setBusy] = useState(false);

  async function pay(orderId, intent, { method } = {}) {
    setBusy(true);
    try {
      const i = intent || (await getIntent({ id: orderId }).unwrap());
      const result = await payWithRazorpay(i, { method });
      if (result.status === 'paid') {
        const order = await verify(verifyBody(orderId, result.response)).unwrap();
        toast.success('Payment received', `Order ${order.number} is confirmed.`);
        return 'paid';
      }
      if (result.status === 'failed') toast.error('Payment failed', `${result.error}. You can try again from your order page.`);
      return result.status;
    } catch (e) {
      toast.error('Payment not completed', errorMessage(e, e?.message));
      return 'error';
    } finally {
      setBusy(false);
    }
  }
  return { pay, busy };
}
