/** Order and payment rules shown to customers. The server enforces them; these only drive the UI. */
export const ORDER_STATUSES = ['pending', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'cancelled'];
export const RETURN_NEXT = { requested: ['approved', 'rejected'], approved: ['received', 'rejected'], received: ['refunded'], refunded: [], rejected: [] };

export const paymentMethodLabel = (m) => (m === 'cod' ? 'Cash on delivery' : m === 'razorpay' ? 'Online (Razorpay)' : m);

export const PAYMENT_TEXT = {
  pending: 'Awaiting payment',
  paid: 'Paid',
  failed: 'Payment failed — you can retry',
  refund_pending: 'Refund in progress (5–7 working days)',
  partially_refunded: 'Partly refunded',
  refunded: 'Refunded',
  cancelled: 'Not charged',
};

export const ORDER_STATUS_LABELS = {
  pending: 'Pending',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

export const ORDER_GROUPS = {
  all: () => true,
  active: (o) => ['pending', 'processing', 'packed', 'shipped'].includes(o.status),
  delivered: (o) => o.status === 'delivered',
  cancelled: (o) => ['cancelled', 'returned'].includes(o.status),
};

export const TRACK_STEPS = [
  { status: 'pending', label: 'Placed' },
  { status: 'processing', label: 'Confirmed' },
  { status: 'packed', label: 'Packed' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'delivered', label: 'Delivered' },
];

/** Index of the last completed tracking step, or -1 for a cancelled order. */
export const trackStepIndex = (o) => (o.status === 'cancelled' ? -1 : o.status === 'returned' ? TRACK_STEPS.length - 1 : TRACK_STEPS.findIndex((s) => s.status === o.status));

export const canCancel = (o) => ['pending', 'processing'].includes(o.status);
export const awaitingPayment = (o) => o.status === 'pending' && o.paymentMethod === 'razorpay';
export const isReturnable = (o) => o.status === 'delivered' && o.items.some((i) => i.quantity > (i.returnedQuantity || 0));
export const itemCount = (o) => o.items.reduce((n, i) => n + i.quantity, 0);

export const RETURN_REASONS = ['Item damaged in transit', 'Received wrong item or colour', 'Not as described', 'Quality not as expected', 'Changed my mind'];

/** "Inclusive of GST" / "+ GST at checkout" from public settings. */
export function taxInfo(settings) {
  const t = settings?.tax || { enabled: true, label: 'GST', pricesIncludeTax: true };
  const note = !t.enabled ? '' : t.pricesIncludeTax ? `Inclusive of ${t.label}` : `+ ${t.label} at checkout`;
  return { enabled: t.enabled, label: t.label, inclusive: t.pricesIncludeTax, note };
}
