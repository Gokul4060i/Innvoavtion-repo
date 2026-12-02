/** Native Razorpay SDK results map to paid / dismissed / failed; the server still verifies. */
import RazorpayCheckout from 'react-native-razorpay';
import { openRazorpay } from '../src/lib/razorpay';

const intent = { keyId: 'rzp_test_1', razorpayOrderId: 'order_1', amount: 59800, currency: 'INR', orderNumber: 'BN-1', prefill: { email: 'a@b.in' } };

test('opens the native sheet with server-provided values only', async () => {
  RazorpayCheckout.open.mockResolvedValueOnce({ razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_1', razorpay_signature: 'sig' });
  const r = await openRazorpay(intent, { storeName: 'Brightnest' });
  expect(r).toEqual({ status: 'paid', response: { razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_1', razorpay_signature: 'sig' } });
  expect(RazorpayCheckout.open).toHaveBeenCalledWith(expect.objectContaining({ key: 'rzp_test_1', order_id: 'order_1', amount: 59800, name: 'Brightnest' }));
  expect(JSON.stringify(RazorpayCheckout.open.mock.calls[0][0])).not.toMatch(/secret/i);
});

test('a user cancel is "dismissed", other errors are "failed"', async () => {
  RazorpayCheckout.open.mockRejectedValueOnce({ code: 0, description: 'Payment cancelled by user' });
  expect((await openRazorpay(intent)).status).toBe('dismissed');
  RazorpayCheckout.open.mockRejectedValueOnce({ code: 1, description: 'Card declined' });
  expect(await openRazorpay(intent)).toEqual({ status: 'failed', error: 'Card declined' });
});
