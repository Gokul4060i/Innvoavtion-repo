import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, PackageX, Clock } from 'lucide-react';
import { Button, Card, Skeleton, EmptyState, ProductImage } from '@/components/ui';
import { useGetMyOrderQuery, paymentMethodLabel } from '@/features/orders/ordersApi';
import { useRazorpayPayment } from '@/hooks/useRazorpayPayment';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatPrice, formatDateTime } from '@/utils/format';
import { track } from '@/services/analytics';

export default function OrderConfirmationPage() {
  useDocumentTitle('Order placed');
  const { id } = useParams();
  const { data: order, isLoading, isError, refetch } = useGetMyOrderQuery({ id });
  const razorpay = useRazorpayPayment();
  useEffect(() => {
    if (!order || order.status === 'cancelled' || (order.paymentMethod === 'razorpay' && order.paymentStatus !== 'paid')) return;
    const key = `bn_tracked_${order.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* storage blocked: may double count on reload */
    }
    track('purchase', order);
  }, [order]);

  if (isLoading) return <div className="container-page max-w-2xl py-16"><Skeleton className="h-80 w-full" /></div>;
  if (isError || !order) {
    return (
      <div className="container-page py-16">
        <EmptyState icon={PackageX} title="Order not found" action={<Button to="/account/orders">Your orders</Button>} className="card" />
      </div>
    );
  }

  const awaitingPayment = order.status === 'pending' && order.paymentMethod === 'razorpay';
  const a = order.shippingAddress;
  return (
    <div className="container-page max-w-2xl py-12 sm:py-16">
      <div className="text-center">
        {awaitingPayment ? <Clock className="mx-auto h-12 w-12 text-warning" aria-hidden /> : <CheckCircle2 className="mx-auto h-12 w-12 text-success-fg" aria-hidden />}
        <h1 className="display mt-4 text-3xl font-medium">{awaitingPayment ? 'Almost there — complete your payment' : 'Thank you — order confirmed'}</h1>
        <p className="mt-2 text-ink-soft">Order <strong className="text-ink">{order.number}</strong> · confirmation sent to {order.customerEmail}</p>
      </div>

      {awaitingPayment && (
        <Card className="mt-8 flex flex-col items-center gap-3 p-5 text-center">
          <p className="text-sm text-ink-soft">
            Your items are reserved{order.reservationExpiresAt ? ` until ${formatDateTime(order.reservationExpiresAt)}` : ''}. If payment isn't completed by then, the order is cancelled automatically and nothing is charged.
          </p>
          <Button loading={razorpay.busy} onClick={async () => { await razorpay.pay(order.id); refetch(); }}>Pay {formatPrice(order.total)}</Button>
        </Card>
      )}

      <Card className="mt-6 divide-y divide-line">
        <ul className="space-y-3 p-5">
          {order.items.map((it) => (
            <li key={it.variantId} className="flex items-center gap-3 text-sm">
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage src={it.image} tone={it.tone} label={it.name} /></span>
              <span className="min-w-0 flex-1"><span className="block">{it.name}</span><span className="text-xs text-ink-muted">{it.variantLabel} × {it.quantity}</span></span>
              <span className="tabular-nums">{formatPrice(it.price * it.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 p-5 text-sm">
          <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-soft">Shipping ({order.shippingMethod})</dt><dd>{order.shipping ? formatPrice(order.shipping) : 'Free'}</dd></div>
          {order.codFee > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Cash on delivery fee</dt><dd>{formatPrice(order.codFee)}</dd></div>}
          {order.discount > 0 && <div className="flex justify-between text-success-fg"><dt>Discount ({order.couponCode})</dt><dd>−{formatPrice(order.discount)}</dd></div>}
          {order.tax > 0 && !order.taxInclusive && <div className="flex justify-between"><dt className="text-ink-soft">{order.taxLabel}</dt><dd>{formatPrice(order.tax)}</dd></div>}
          <div className="flex justify-between pt-2 text-base font-semibold"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
          {order.tax > 0 && order.taxInclusive && <p className="text-right text-xs text-ink-muted">Includes {formatPrice(order.tax)} {order.taxLabel}</p>}
        </dl>
        <div className="grid grid-cols-1 gap-4 p-5 text-sm sm:grid-cols-2">
          <div><p className="font-medium">Delivering to</p><p className="mt-1 text-ink-soft">{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}</p></div>
          <div><p className="font-medium">Payment</p><p className="mt-1 text-ink-soft">{paymentMethodLabel(order.paymentMethod)} · {order.paymentStatus === 'paid' ? 'paid' : order.paymentMethod === 'cod' ? 'pay on delivery' : 'awaiting payment'}</p></div>
        </div>
      </Card>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button variant="outline" to={`/account/orders/${order.id}`}>Track this order</Button>
        <Button to="/shop">Continue shopping</Button>
      </div>
    </div>
  );
}
