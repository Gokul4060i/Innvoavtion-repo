/**
 * Razorpay Checkout options, shared by the web checkout.js sheet and the native SDK
 * (react-native-razorpay), which take the same fields. Card/UPI details are entered in Razorpay's own
 * UI and never touch our apps. The server verifies the signature before an order is marked paid.
 */
/** Online methods offered at checkout. All go through Razorpay; `method` opens that tab first. */
export const ONLINE_METHODS = {
  upi: { label: 'UPI', description: 'Google Pay, PhonePe, Paytm, BHIM or any UPI app' },
  card: { label: 'Credit or debit card', description: 'Visa, Mastercard, RuPay, American Express' },
  netbanking: { label: 'Net banking', description: 'All major Indian banks' },
  wallet: { label: 'Wallets', description: 'Paytm, Mobikwik, Amazon Pay and more' },
};

export function razorpayOptions(intent, { storeName = 'Brightnest', description, color = '#1f3d36', method } = {}) {
  return {
    key: intent.keyId,
    order_id: intent.razorpayOrderId,
    amount: intent.amount,
    currency: intent.currency,
    name: storeName,
    description: description || `Order ${intent.orderNumber}`,
    // A preferred method only pre-selects Razorpay's tab; the customer can still switch inside the sheet.
    prefill: method && ONLINE_METHODS[method] ? { ...(intent.prefill || {}), method } : intent.prefill,
    theme: { color },
  };
}

/** Body for POST /payments/razorpay/verify from Razorpay's success response. */
export const verifyBody = (orderId, r) => ({
  orderId,
  razorpay_order_id: r.razorpay_order_id,
  razorpay_payment_id: r.razorpay_payment_id,
  razorpay_signature: r.razorpay_signature,
});
