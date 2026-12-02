import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TRACK_STEPS, trackStepIndex, canCancel, isReturnable, awaitingPayment, PAYMENT_TEXT, ORDER_STATUS_LABELS, paymentMethodLabel, RETURN_REASONS, errorMessage } from '@brightnest/shared';
import { useGetMyOrderQuery, useCancelMyOrderMutation, useRequestReturnMutation } from '../../lib/api';
import { usePayment } from '../../lib/usePayment';
import { formatPrice, formatDateTime } from '../../lib/format';
import { Screen, Text, Button, Card, Badge, Loading, ErrorState, EmptyState, Notice, ProductImage, Row, Divider, Choice, Stepper, Field, C } from '../../components/ui';
import { CartSummary } from '../../components/CartSummary';
import { RequireAuth } from '../../components/RequireAuth';
import { useToast } from '../../components/Toast';

function Tracking({ order }) {
  if (order.status === 'cancelled') return <Text variant="soft">This order was cancelled{order.cancelReason ? ` — ${order.cancelReason}` : ''}.</Text>;
  const idx = trackStepIndex(order);
  return (
    <View accessibilityLabel={`Order progress: ${TRACK_STEPS[Math.max(0, idx)].label}`}>
      {TRACK_STEPS.map((s, i) => (
        <Row key={s.status} style={{ marginBottom: 6 }}>
          <Ionicons name={i <= idx ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={i <= idx ? C.pine600 : C.lineStrong} />
          <Text style={{ color: i <= idx ? C.ink : C.inkMuted, fontWeight: i === idx ? '600' : '400' }}>{s.label}</Text>
        </Row>
      ))}
    </View>
  );
}

function ReturnForm({ order, onDone }) {
  const toast = useToast();
  const [request, { isLoading }] = useRequestReturnMutation();
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState('refund');
  const [details, setDetails] = useState('');
  const [error, setError] = useState(null);
  async function submit() {
    const items = Object.entries(qty).filter(([, n]) => n > 0).map(([variantId, quantity]) => ({ variantId, quantity }));
    if (!items.length) return setError('Choose at least one item.');
    if (!reason) return setError('Choose a reason.');
    try {
      await request({ orderId: order.id, items, reason, resolution, details: details.trim() }).unwrap();
      toast.success("Return requested — we'll review it within one working day");
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <Card style={{ marginTop: 12 }} testID="return-form">
      <Text variant="h3" style={{ marginBottom: 8 }}>Request a return</Text>
      {order.items.map((it) => {
        const max = it.quantity - (it.returnedQuantity || 0);
        if (max <= 0) return null;
        return (
          <Row key={it.variantId} style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ flex: 1 }} numberOfLines={2}>{it.name} <Text variant="muted">({it.variantLabel})</Text></Text>
            <Stepper value={qty[it.variantId] || 0} min={0} max={max} onChange={(n) => setQty((q) => ({ ...q, [it.variantId]: n }))} label={`Return quantity of ${it.name}`} />
          </Row>
        );
      })}
      <Text variant="label" style={{ marginTop: 8 }}>Reason</Text>
      {RETURN_REASONS.map((r) => <Choice key={r} selected={reason === r} onPress={() => setReason(r)} title={r} />)}
      <Text variant="label">Resolution</Text>
      <Row style={{ marginBottom: 8 }}>
        <Choice selected={resolution === 'refund'} onPress={() => setResolution('refund')} title="Refund" />
        <Choice selected={resolution === 'replacement'} onPress={() => setResolution('replacement')} title="Replacement" />
      </Row>
      <Field label="Details (optional)" value={details} onChangeText={setDetails} multiline maxLength={500} />
      {!!error && <Notice tone="danger">{error}</Notice>}
      <Button title="Submit request" onPress={submit} loading={isLoading} />
    </Card>
  );
}

function OrderDetail() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { data: o, isLoading, isError, error, refetch } = useGetMyOrderQuery({ id });
  const [cancel, { isLoading: cancelling }] = useCancelMyOrderMutation();
  const payment = usePayment();
  const [confirming, setConfirming] = useState(false);
  const [returning, setReturning] = useState(false);

  if (isLoading) return <Loading />;
  if (isError) return error?.status === 404 ? <EmptyState title="Order not found" action={<Button title="Back to orders" onPress={() => router.replace('/orders')} />} /> : <ErrorState onRetry={refetch} />;
  const a = o.shippingAddress;
  const unpaid = awaitingPayment(o);

  return (
    <Screen testID="order-screen">
      <Stack.Screen options={{ title: o.number }} />
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <Text variant="muted">Placed {formatDateTime(o.placedAt)}</Text>
        <Badge status={o.status} label={ORDER_STATUS_LABELS[o.status]} />
      </Row>
      {unpaid && (
        <>
          {o.reservationExpiresAt && <Notice tone="warning">Complete payment by {formatDateTime(o.reservationExpiresAt)} to keep this order. After that it is cancelled automatically and nothing is charged.</Notice>}
          {payment.error && <Notice tone="danger">{payment.error}</Notice>}
          <Button title={`Pay ${formatPrice(o.total)}`} icon="card-outline" loading={payment.busy} onPress={async () => { const s = await payment.pay(o.id); if (s === 'paid') toast.success('Payment received'); refetch(); }} style={{ marginBottom: 12 }} />
        </>
      )}

      <Card style={{ marginBottom: 12 }}>
        <Tracking order={o} />
        {!!o.trackingNumber && (
          <View style={{ marginTop: 8 }}>
            <Text variant="soft">{o.courier} · {o.trackingNumber}</Text>
            {!!o.trackingUrl && <Button title="Track shipment" variant="secondary" size="sm" icon="open-outline" style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={() => Linking.openURL(o.trackingUrl)} />}
          </View>
        )}
        <Divider />
        {[...o.timeline].reverse().slice(0, 4).map((e, i) => (
          <View key={i} style={{ marginBottom: 6 }}>
            <Text variant={i === 0 ? 'strong' : 'soft'}>{e.label}</Text>
            <Text variant="muted">{formatDateTime(e.at)}</Text>
          </View>
        ))}
      </Card>

      <Card style={{ marginBottom: 12 }}>
        {o.items.map((it) => (
          <Row key={it.variantId} style={{ marginBottom: 10 }}>
            <View style={{ width: 52 }}><ProductImage src={it.image} tone={it.tone} rounded={8} /></View>
            <View style={{ flex: 1 }}>
              <Text variant="strong" numberOfLines={2}>{it.name}</Text>
              <Text variant="muted">{it.variantLabel} · Qty {it.quantity}{it.returnedQuantity ? ` · ${it.returnedQuantity} returned` : ''}</Text>
              {o.status === 'delivered' && it.productId && <Button title="Write a review" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => router.push(`/review?productId=${it.productId}&name=${encodeURIComponent(it.name)}`)} />}
            </View>
            <Text>{formatPrice(it.price * it.quantity)}</Text>
          </Row>
        ))}
        <Divider />
        <CartSummary quote={o} />
        {o.refundedAmount > 0 && <Text variant="soft" style={{ marginTop: 4 }}>Refunded {formatPrice(o.refundedAmount)}</Text>}
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Text variant="muted">Delivery address</Text>
        <Text>{a.name}{'\n'}{a.line1}{a.line2 ? `, ${a.line2}` : ''}{'\n'}{a.city}, {a.state} {a.postalCode}</Text>
        <Text variant="muted" style={{ marginTop: 10 }}>Payment</Text>
        <Text>{paymentMethodLabel(o.paymentMethod)} · {PAYMENT_TEXT[o.paymentStatus] || o.paymentStatus}</Text>
      </Card>

      {canCancel(o) &&
        (confirming ? (
          <Card>
            <Text style={{ marginBottom: 10 }}>Cancel order {o.number}? {o.paymentStatus === 'paid' ? 'Your payment will be refunded to the original method.' : 'Nothing will be charged.'}</Text>
            <Row>
              <Button title="Keep order" variant="outline" style={{ flex: 1 }} onPress={() => setConfirming(false)} />
              <Button
                title="Cancel order"
                variant="danger"
                style={{ flex: 1 }}
                loading={cancelling}
                testID="confirm-cancel"
                onPress={async () => {
                  try {
                    await cancel({ id: o.id }).unwrap();
                    toast.success('Order cancelled');
                    setConfirming(false);
                  } catch (e) {
                    toast.error(errorMessage(e));
                  }
                }}
              />
            </Row>
          </Card>
        ) : (
          <Button title="Cancel order" variant="outline" onPress={() => setConfirming(true)} testID="cancel-order" />
        ))}
      {isReturnable(o) && !returning && <Button title="Request a return" variant="outline" icon="return-down-back-outline" onPress={() => setReturning(true)} testID="request-return" />}
      {returning && <ReturnForm order={o} onDone={() => { setReturning(false); refetch(); }} />}
    </Screen>
  );
}

export default function OrderScreen() {
  return (
    <RequireAuth>
      <OrderDetail />
    </RequireAuth>
  );
}
